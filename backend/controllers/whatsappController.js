const prisma = require('../config/prisma');
const wa = require('../services/whatsapp');

const inr = (n) => `₹${(Number(n) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const invoiceLabel = (inv) => inv.invoiceNumber || `Draft-${String(inv.id).slice(0, 8)}`;
const counterpartyName = (inv) => inv?.hospital?.name || inv?.party?.name || inv?.partyName || '';

const MAX_LISTED = 10;

// Loads the invoice plus every other still-owed invoice of the same party and
// turns them into the four-variable payment_reminder template body:
//   {{1}} party name   {{2}} invoice list   {{3}} total   {{4}} company + phone
const buildReminder = async (invoiceId) => {
  const invoice = await prisma.invoice.findUnique({
    where: { id: invoiceId },
    include: {
      hospital: { select: { name: true, phone: true } },
      party: { select: { id: true, name: true, phone: true } },
    },
  });
  if (!invoice) return null;

  let open = [];
  if (invoice.partyId) {
    open = await prisma.invoice.findMany({
      where: { partyId: invoice.partyId, status: { in: ['issued', 'partially_paid'] }, amountPending: { gt: 0 } },
      select: { id: true, invoiceNumber: true, amountPending: true, invoiceDate: true },
      orderBy: [{ invoiceDate: 'asc' }, { createdAt: 'asc' }],
    });
  }
  if (!open.length) open = [invoice];

  const total = open.reduce((s, i) => s + (Number(i.amountPending) || 0), 0);
  const listed = open.slice(0, MAX_LISTED).map((i) => `${invoiceLabel(i)} (${inr(i.amountPending)})`);
  if (open.length > MAX_LISTED) listed.push(`and ${open.length - MAX_LISTED} more`);

  const settings = await prisma.siteSetting.findMany({
    where: { key: { in: ['invoice_company_name', 'invoice_company_phone'] } },
  });
  const s = Object.fromEntries(settings.map((r) => [r.key, r.value]));
  const company = s.invoice_company_name || 'First Care Consultancy';
  const companyPhone = s.invoice_company_phone || '';

  const params = [
    counterpartyName(invoice) || 'Sir/Madam',
    listed.join(', '),
    inr(total),
    companyPhone ? `${company} (${companyPhone})` : company,
  ];
  return {
    invoice,
    params,
    invoiceCount: open.length,
    total,
    defaultPhone: invoice.party?.phone || invoice.hospital?.phone || '',
  };
};

// GET /api/whatsapp/reminder/:invoiceId — what would be sent, plus recent sends.
exports.previewReminder = async (req, res) => {
  try {
    const r = await buildReminder(req.params.invoiceId);
    if (!r) return res.status(404).json({ message: 'Invoice not found' });
    const history = await prisma.whatsAppMessage.findMany({
      where: r.invoice.partyId ? { partyId: r.invoice.partyId } : { invoiceId: r.invoice.id },
      orderBy: { createdAt: 'desc' },
      take: 5,
      select: { id: true, phone: true, status: true, error: true, createdAt: true, direction: true },
    });
    const c = wa.cfg();
    res.json({
      configured: wa.isConfigured(),
      template: c.reminderTemplate,
      params: r.params,
      invoiceCount: r.invoiceCount,
      phone: r.defaultPhone,
      history,
    });
  } catch (err) {
    console.error('[whatsapp] preview failed:', err);
    res.status(500).json({ message: 'Failed to build reminder' });
  }
};

// POST /api/whatsapp/reminder/:invoiceId  { phone }
exports.sendReminder = async (req, res) => {
  try {
    const r = await buildReminder(req.params.invoiceId);
    if (!r) return res.status(404).json({ message: 'Invoice not found' });
    const to = wa.normalizePhone(req.body?.phone || r.defaultPhone);
    if (!to) return res.status(400).json({ message: 'Enter a valid WhatsApp mobile number' });

    const c = wa.cfg();
    const base = {
      phone: to,
      partyId: r.invoice.partyId || null,
      invoiceId: r.invoice.id,
      template: c.reminderTemplate,
      body: r.params.join(' | '),
      sentById: req.user?.id || null,
    };
    let waMessageId;
    try {
      waMessageId = await wa.sendTemplate({ to, name: c.reminderTemplate, lang: c.reminderLang, params: r.params });
    } catch (err) {
      await prisma.whatsAppMessage.create({ data: { ...base, status: 'failed', error: err.message } });
      return res.status(err.status === 503 ? 503 : 502).json({ message: err.message });
    }
    const msg = await prisma.whatsAppMessage.create({ data: { ...base, waMessageId, status: 'accepted' } });
    res.json({ message: 'Reminder sent on WhatsApp', id: msg.id, waMessageId, phone: to });
  } catch (err) {
    console.error('[whatsapp] send failed:', err);
    res.status(500).json({ message: 'Failed to send WhatsApp reminder' });
  }
};

// GET /api/whatsapp/webhook — Meta's one-time subscription check.
exports.verifyWebhook = (req, res) => {
  const mode = req.query['hub.mode'];
  const token = req.query['hub.verify_token'];
  const challenge = req.query['hub.challenge'];
  const { verifyToken } = wa.cfg();
  if (mode === 'subscribe' && verifyToken && token === verifyToken) {
    return res.status(200).type('text/plain').send(String(challenge ?? ''));
  }
  return res.sendStatus(403);
};

// Statuses only ever move forward; a late "sent" must not overwrite "read".
const RANK = { pending: 0, accepted: 1, sent: 2, delivered: 3, read: 4, failed: 5 };

// POST /api/whatsapp/webhook — message status updates and incoming messages.
exports.receiveWebhook = async (req, res) => {
  if (!wa.verifySignature(req.rawBody, req.get('x-hub-signature-256'))) {
    return res.sendStatus(401);
  }
  // Acknowledge immediately; Meta retries anything that isn't a fast 200.
  res.sendStatus(200);

  try {
    for (const entry of req.body?.entry || []) {
      for (const change of entry.changes || []) {
        const value = change.value || {};
        for (const st of value.statuses || []) {
          const existing = await prisma.whatsAppMessage.findUnique({ where: { waMessageId: st.id } });
          if (!existing) continue;
          if ((RANK[st.status] ?? 0) <= (RANK[existing.status] ?? 0)) continue;
          const error = (st.errors || []).map((e) => e.error_data?.details || e.title || e.message).filter(Boolean).join('; ');
          await prisma.whatsAppMessage.update({
            where: { id: existing.id },
            data: { status: st.status, ...(error ? { error } : {}) },
          });
        }
        for (const m of value.messages || []) {
          const body = m.text?.body || m.button?.text || m.interactive?.button_reply?.title || `[${m.type}]`;
          await prisma.whatsAppMessage.upsert({
            where: { waMessageId: m.id },
            update: {},
            create: { waMessageId: m.id, direction: 'in', phone: m.from, body, status: 'received' },
          });
        }
      }
    }
  } catch (err) {
    console.error('[whatsapp] webhook processing failed:', err);
  }
};
