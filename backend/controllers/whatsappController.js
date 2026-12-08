const prisma = require('../config/prisma');
const wa = require('../services/whatsapp');
const { TEMPLATES, renderBody } = require('../services/whatsappTemplates');
const { getInvoiceTemplate } = require('./siteSettingController');
const { checkPermission } = require('../middleware/auth');
const { getUserHospitalScope } = require('../utils/hospitalScope');
const { resolveFileStream } = require('../services/fileRetrieval');
const renderStatementPdf = require('../utils/renderStatementPdf');
const renderSettlementReportPdf = require('../utils/renderSettlementReportPdf');
const amountInWords = require('../utils/amountInWords');

// ── formatting (template text already says "Rs", so amounts are bare) ──
const amt = (n) => (Number(n) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const pad2 = (n) => String(n).padStart(2, '0');
const dmy = (d) => {
  if (!d) return '-';
  const x = new Date(d);
  if (Number.isNaN(x.getTime())) return '-';
  return `${pad2(x.getDate())}/${pad2(x.getMonth() + 1)}/${x.getFullYear()}`;
};
const safeName = (s, fallback) =>
  String(s || fallback).replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || fallback;
const invoiceLabel = (inv) => inv.invoiceNumber || `Draft-${String(inv.id).slice(0, 8)}`;
const counterpartyName = (inv) => inv?.hospital?.name || inv?.party?.name || inv?.partyName || '';

class SendError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

const streamToBuffer = (stream) => new Promise((resolve, reject) => {
  const chunks = [];
  stream.on('data', (c) => chunks.push(c));
  stream.on('end', () => resolve(Buffer.concat(chunks)));
  stream.on('error', reject);
});

// ────────────────────────── payment reminder ──────────────────────────
const MAX_LISTED = 10;
const OPEN_INVOICE_FIELDS = {
  id: true, invoiceNumber: true, invoiceDate: true, issuedAt: true, createdAt: true,
  dueDate: true, grandTotal: true, amountPaid: true, amountPending: true,
};

const loadInvoice = (id) => prisma.invoice.findUnique({
  where: { id },
  include: {
    hospital: { select: { id: true, name: true, phone: true } },
    party: { select: { id: true, name: true, phone: true } },
  },
});

const buildReminder = async (invoiceId) => {
  const invoice = await loadInvoice(invoiceId);
  if (!invoice) return null;

  // Every still-owed invoice of the same party, so one message covers them all.
  let open = [];
  if (invoice.partyId) {
    open = await prisma.invoice.findMany({
      where: { partyId: invoice.partyId, status: { in: ['issued', 'partially_paid'] }, amountPending: { gt: 0 } },
      select: OPEN_INVOICE_FIELDS,
      orderBy: [{ invoiceDate: 'asc' }, { createdAt: 'asc' }],
    });
  }
  if (!open.length) open = [invoice];

  const total = open.reduce((s, i) => s + (Number(i.amountPending) || 0), 0);
  const listed = open.slice(0, MAX_LISTED).map((i) =>
    `▪️ ${invoiceLabel(i)} | ${dmy(i.invoiceDate || i.issuedAt || i.createdAt)} | Rs ${amt(i.amountPending)}`);
  if (open.length > MAX_LISTED) listed.push(`▪️ +${open.length - MAX_LISTED} more (see attached statement)`);

  const partyName = counterpartyName(invoice) || 'Sir/Madam';
  return {
    params: [partyName, listed.join('   '), amt(total)],
    phone: invoice.party?.phone || invoice.hospital?.phone || '',
    summary: `${open.length} open invoice${open.length === 1 ? '' : 's'} · total Rs ${amt(total)}`,
    links: { partyId: invoice.partyId || null, invoiceId: invoice.id, hospitalId: invoice.hospitalId || null },
    historyWhere: invoice.partyId ? { partyId: invoice.partyId, kind: 'reminder' } : { invoiceId: invoice.id, kind: 'reminder' },
    document: async () => ({
      buf: await renderStatementPdf({ partyName, invoices: open, template: await getInvoiceTemplate() }),
      filename: `Statement-${safeName(partyName, 'party')}.pdf`,
    }),
  };
};

// ────────────────────────── invoice generated ──────────────────────────
const buildInvoice = async (invoiceId) => {
  const invoice = await loadInvoice(invoiceId);
  if (!invoice) return null;
  const partyName = counterpartyName(invoice) || 'Sir/Madam';
  const warning = invoice.status === 'draft' ? 'This invoice is still a draft. Issue it before sending.' : '';
  return {
    params: [
      partyName,
      invoiceLabel(invoice),
      dmy(invoice.invoiceDate || invoice.issuedAt || invoice.createdAt),
      amt(invoice.grandTotal),
      dmy(invoice.dueDate),
    ],
    phone: invoice.party?.phone || invoice.hospital?.phone || '',
    summary: `Invoice ${invoiceLabel(invoice)} · Rs ${amt(invoice.grandTotal)}`,
    warning,
    blocked: invoice.status === 'draft' || invoice.status === 'void',
    links: { partyId: invoice.partyId || null, invoiceId: invoice.id, hospitalId: invoice.hospitalId || null },
    historyWhere: { invoiceId: invoice.id, kind: 'invoice' },
    document: async () => {
      // Lazy require: invoiceController is large and pulls in this module's deps.
      const { buildInvoicePdf } = require('./invoiceController');
      const r = await buildInvoicePdf(invoice.id);
      if (!r) throw new SendError(404, 'Invoice not found');
      return { buf: r.buf, filename: r.filename.endsWith('.pdf') ? r.filename : `${r.filename}.pdf` };
    },
  };
};

// ────────────────────────── claim settlement ──────────────────────────
const SETTLED = ['settled', 'billed'];
const LETTER_CATEGORY = 'settlement_proof';

// Every file uploaded under "Settlement proof" merged into one PDF (images get
// a page each), since the template's header takes a single document.
const buildSettlementLetter = async (claimId) => {
  const { PDFDocument } = require('pdf-lib');
  const docs = await prisma.claimDocument.findMany({
    where: { claimId, category: LETTER_CATEGORY },
    orderBy: { uploadedAt: 'asc' },
  });
  const out = await PDFDocument.create();
  for (const d of docs) {
    const name = String(d.originalName || d.fileName || '').toLowerCase();
    const type = String(d.fileType || '').toLowerCase();
    const isPdf = type.includes('pdf') || name.endsWith('.pdf');
    const isJpg = type.includes('jpeg') || type.includes('jpg') || /\.jpe?g$/.test(name);
    const isPng = type.includes('png') || name.endsWith('.png');
    if (!isPdf && !isJpg && !isPng) continue;
    const { stream, close } = await resolveFileStream(d, 'claim_document');
    let buf;
    try { buf = await streamToBuffer(stream); } finally { close?.(); }
    if (isPdf) {
      const src = await PDFDocument.load(buf, { ignoreEncryption: true });
      (await out.copyPages(src, src.getPageIndices())).forEach((pg) => out.addPage(pg));
    } else {
      const img = isPng ? await out.embedPng(buf) : await out.embedJpg(buf);
      const page = out.addPage([595.28, 841.89]);
      const scale = Math.min(555 / img.width, 800 / img.height, 1);
      const w = img.width * scale;
      const h = img.height * scale;
      page.drawImage(img, { x: (595.28 - w) / 2, y: (841.89 - h) / 2, width: w, height: h });
    }
  }
  return out.getPageCount() ? Buffer.from(await out.save()) : null;
};

const buildSettlement = async (claimId) => {
  const claim = await prisma.claim.findUnique({
    where: { id: claimId },
    include: {
      hospital: { select: { id: true, name: true, phone: true } },
      insuranceCompany: { select: { name: true } },
      tpa: { select: { name: true } },
    },
  });
  if (!claim) return null;
  const letterCount = await prisma.claimDocument.count({ where: { claimId, category: LETTER_CATEGORY } });
  const settled = SETTLED.includes(claim.status);
  let warning = '';
  if (!settled) warning = 'This claim is not marked settled yet.';
  else if (!letterCount) warning = 'Upload the settlement letter under "Settlement proof" first.';

  const payer = [claim.insuranceCompany?.name, claim.tpa?.name].filter(Boolean).join(' / ') || '-';
  return {
    params: [
      claim.hospital?.name || claim.patientName,
      claim.patientName,
      claim.ccnNo || '-',
      payer,
      dmy(claim.settlementDate),
      amt(claim.finalApprovalAmount),
      amt(claim.settlementAmount),
      amountInWords(claim.settlementAmount),
      amt(claim.settlementAmountDeduction),
      amt(claim.mouDiscountOnSettlement),
      amt(claim.tds),
      amt(claim.bankTransferAmount),
      amountInWords(claim.bankTransferAmount),
      claim.neftNo || '-',
    ],
    phone: claim.hospital?.phone || claim.patientMobile || '',
    summary: `${claim.patientName} · bank transfer Rs ${amt(claim.bankTransferAmount)}`,
    warning,
    blocked: !settled || !letterCount,
    links: { claimId: claim.id, hospitalId: claim.hospitalId || null },
    historyWhere: { claimId: claim.id, kind: 'settlement' },
    document: async () => {
      const buf = await buildSettlementLetter(claim.id);
      if (!buf) throw new SendError(400, 'No PDF or image found under "Settlement proof" for this claim');
      return { buf, filename: `Settlement-Letter-${safeName(claim.patientName, 'claim')}.pdf` };
    },
  };
};

// ────────────────────────── monthly settlement report ──────────────────────────
const REJECTED_QUERIED = ['claim_rejected', 'query'];

// month = "YYYY-MM" (defaults to the previous month). Claims are picked by
// their business month, same as invoicing.
const monthRange = (month) => {
  const now = new Date();
  const m = /^(\d{4})-(\d{2})$/.exec(String(month || ''));
  const y = m ? Number(m[1]) : (now.getMonth() === 0 ? now.getFullYear() - 1 : now.getFullYear());
  const mo = m ? Number(m[2]) - 1 : (now.getMonth() + 11) % 12;
  return { from: new Date(y, mo, 1), to: new Date(y, mo + 1, 0, 23, 59, 59, 999), key: `${y}-${pad2(mo + 1)}` };
};

const summariseClaims = (claims) => {
  const s = { total: claims.length, settled: 0, pending: 0, rejectedQueried: 0, claimedAmount: 0, settledAmount: 0, deductions: 0, pendingAmount: 0 };
  for (const c of claims) {
    s.claimedAmount += Number(c.hospitalFinalBill) || 0;
    if (SETTLED.includes(c.status)) {
      s.settled += 1;
      s.settledAmount += Number(c.settlementAmount) || 0;
      s.deductions += (Number(c.deduction) || 0) + (Number(c.settlementAmountDeduction) || 0);
    } else if (REJECTED_QUERIED.includes(c.status)) {
      s.rejectedQueried += 1;
    } else {
      s.pending += 1;
      s.pendingAmount += Number(c.finalApprovalAmount) || Number(c.hospitalFinalBill) || 0;
    }
  }
  return s;
};

const buildReport = async (hospitalId, query = {}) => {
  const hospital = await prisma.hospital.findUnique({ where: { id: hospitalId }, select: { id: true, name: true, phone: true } });
  if (!hospital) return null;
  const { from, to, key } = monthRange(query.month);
  const [claims, statuses] = await Promise.all([
    prisma.claim.findMany({
      where: { hospitalId, month: { gte: from, lte: to } },
      include: { insuranceCompany: { select: { name: true } }, tpa: { select: { name: true } } },
      orderBy: [{ dateOfAdmit: 'asc' }, { srNo: 'asc' }],
    }),
    prisma.claimStatus.findMany({ select: { slug: true, label: true } }),
  ]);
  const labels = new Map(statuses.map((st) => [st.slug, st.label]));
  const sum = summariseClaims(claims);
  return {
    params: [
      hospital.name, dmy(from), dmy(to),
      String(sum.total), String(sum.settled), String(sum.pending), String(sum.rejectedQueried),
      amt(sum.claimedAmount), amt(sum.settledAmount), amt(sum.deductions), amt(sum.pendingAmount),
    ],
    phone: hospital.phone || '',
    summary: `${sum.total} claim${sum.total === 1 ? '' : 's'} in ${key}`,
    warning: sum.total ? '' : 'No claims for this hospital in the selected month.',
    blocked: !sum.total,
    month: key,
    links: { hospitalId: hospital.id },
    historyWhere: { hospitalId: hospital.id, kind: 'report' },
    document: async () => ({
      buf: await renderSettlementReportPdf({
        hospitalName: hospital.name,
        from, to,
        summary: sum,
        template: await getInvoiceTemplate(),
        rows: claims.map((c) => ({
          ...c,
          payer: [c.insuranceCompany?.name, c.tpa?.name].filter(Boolean).join(' / '),
          statusLabel: labels.get(c.status) || c.status,
        })),
      }),
      filename: `Settlement-Report-${safeName(hospital.name, 'hospital')}-${key}.pdf`,
    }),
  };
};

// kind → builder + who may use it.
const KINDS = {
  reminder:   { build: buildReminder,   perm: ['invoices', 'view'] },
  invoice:    { build: buildInvoice,    perm: ['invoices', 'view'] },
  settlement: { build: buildSettlement, perm: ['claims', 'view'] },
  report:     { build: buildReport,     perm: ['claims', 'view'] },
};

// Route guard: known kind, module permission, and office users only — the
// messages go out from FCC's number, so hospital / reference logins can't send.
exports.guard = async (req, res, next) => {
  const kind = KINDS[req.params.kind];
  if (!kind) return res.status(404).json({ message: 'Unknown WhatsApp message type' });
  try {
    if (await getUserHospitalScope(req.user)) {
      return res.status(403).json({ message: 'Only FCC office users can send WhatsApp messages' });
    }
  } catch (err) {
    return res.status(500).json({ message: 'Failed to check access' });
  }
  return checkPermission(...kind.perm)(req, res, next);
};

const load = async (req) => {
  const r = await KINDS[req.params.kind].build(req.params.id, req.query);
  if (!r) throw new SendError(404, 'Record not found');
  return r;
};

const fail = (res, err, what) => {
  if (err instanceof SendError) return res.status(err.status).json({ message: err.message });
  console.error(`[whatsapp] ${what} failed:`, err);
  return res.status(500).json({ message: `Failed to ${what}` });
};

// GET /api/whatsapp/:kind/:id/document.pdf — the PDF that gets attached.
exports.documentPdf = async (req, res) => {
  try {
    const { buf, filename } = await (await load(req)).document();
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${filename.replace(/[^\x20-\x7e]|"/g, '_')}"`);
    res.send(buf);
  } catch (err) {
    fail(res, err, 'build the PDF');
  }
};

// GET /api/whatsapp/:kind/:id — what would be sent, plus recent sends.
exports.preview = async (req, res) => {
  try {
    const r = await load(req);
    const t = TEMPLATES[req.params.kind];
    const history = await prisma.whatsAppMessage.findMany({
      where: r.historyWhere,
      orderBy: { createdAt: 'desc' },
      take: 5,
      select: { id: true, phone: true, status: true, error: true, createdAt: true, direction: true, trigger: true },
    });
    res.json({
      configured: wa.isConfigured(),
      kind: req.params.kind,
      label: t.label,
      template: t.name,
      params: r.params,
      text: renderBody(req.params.kind, r.params),
      summary: r.summary,
      warning: r.warning || '',
      blocked: !!r.blocked,
      month: r.month,
      phone: r.phone,
      history,
    });
  } catch (err) {
    fail(res, err, 'build the message');
  }
};

// Builds and sends one template message with its PDF, logging it to
// whatsapp_messages. Shared by the manual send endpoint and the scheduled
// payment reminders (services/autoReminder.js). With a dedupeKey the log row is
// claimed BEFORE sending, so a second run for the same key is skipped.
// Returns { ok, skipped?, status, message, waMessageId?, phone? }.
const deliver = async ({ kind, id, query = {}, phone, userId = null, trigger = 'manual', dedupeKey = null }) => {
  const r = await KINDS[kind].build(id, query);
  if (!r) return { ok: false, status: 404, message: 'Record not found' };
  if (r.blocked) return { ok: false, status: 400, message: r.warning || 'This message cannot be sent yet' };
  const to = wa.normalizePhone(phone || r.phone);
  const t = TEMPLATES[kind];
  const base = {
    ...r.links,
    kind,
    trigger,
    phone: to || String(phone || r.phone || ''),
    template: t.name,
    body: r.params.join(' | '),
    sentById: userId,
  };

  let row = null;
  if (dedupeKey) {
    try {
      row = await prisma.whatsAppMessage.create({ data: { ...base, dedupeKey, status: 'pending' } });
    } catch (err) {
      if (err.code === 'P2002') return { ok: false, skipped: true, status: 409, message: 'Already sent' };
      throw err;
    }
  }
  const record = (data) => (row
    ? prisma.whatsAppMessage.update({ where: { id: row.id }, data })
    : prisma.whatsAppMessage.create({ data: { ...base, ...data } }));

  if (!to) {
    if (row) await record({ status: 'failed', error: 'No valid WhatsApp number' });
    return { ok: false, status: 400, message: 'Enter a valid WhatsApp mobile number' };
  }
  try {
    const { buf, filename } = await r.document();
    const mediaId = await wa.uploadMedia(buf, filename);
    const waMessageId = await wa.sendTemplate({
      to, name: t.name, lang: wa.cfg().lang, params: r.params,
      document: { id: mediaId, filename },
    });
    const msg = await record({ waMessageId, status: 'accepted' });
    return { ok: true, status: 200, message: `${t.label} sent on WhatsApp`, id: msg.id, waMessageId, phone: to };
  } catch (err) {
    if (err instanceof SendError) {
      if (row) await record({ status: 'failed', error: err.message });
      return { ok: false, status: err.status, message: err.message };
    }
    await record({ status: 'failed', error: err.message });
    return { ok: false, status: err.status === 503 ? 503 : 502, message: err.message };
  }
};
exports.deliver = deliver;

// POST /api/whatsapp/:kind/:id  { phone }   (?month=YYYY-MM for report)
exports.send = async (req, res) => {
  try {
    const out = await deliver({
      kind: req.params.kind, id: req.params.id, query: req.query,
      phone: req.body?.phone, userId: req.user?.id || null,
    });
    if (!out.ok) return res.status(out.status).json({ message: out.message });
    res.json({ message: out.message, id: out.id, waMessageId: out.waMessageId, phone: out.phone });
  } catch (err) {
    fail(res, err, 'send on WhatsApp');
  }
};

// GET /api/whatsapp/auto-reminders/preview — who today's scheduled run would
// remind (dry run, nothing is sent), plus the current schedule.
exports.autoReminderPreview = async (req, res) => {
  try {
    const auto = require('../services/autoReminder');
    const settings = await auto.loadSettings();
    const out = await auto.runAutoReminders({ dryRun: true, settings });
    const sentToday = await prisma.whatsAppMessage.findMany({
      where: { trigger: 'auto', dedupeKey: { endsWith: `:${out.date}` } },
      select: { id: true, phone: true, status: true, error: true, createdAt: true, invoiceId: true },
      orderBy: { createdAt: 'desc' },
    });
    res.json({
      configured: wa.isConfigured(),
      enabled: settings.enabled,
      lastRun: settings.lastRun,
      date: out.date,
      days: out.days,
      due: out.results.map((r) => ({ name: r.name, phone: r.phone, triggers: r.triggers })),
      sentToday,
    });
  } catch (err) {
    fail(res, err, 'load the reminder schedule');
  }
};

// Exposed for tests.
exports._internal = { KINDS, summariseClaims, monthRange, dmy, amt };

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
