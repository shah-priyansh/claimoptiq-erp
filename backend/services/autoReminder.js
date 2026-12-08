// Scheduled WhatsApp payment reminders.
//
// Settings → Payment Reminder (super admin):
//   wa_auto_reminder_enabled  'true' | 'false'
//   wa_auto_reminder_time     'HH:MM' in IST, e.g. '10:00'
//   wa_auto_reminder_days     offsets from the due date, e.g. '-1,3,5'
//                             (-1 = a day before, 0 = on the due date, 3 = 3 days after)
//
// Every 5 minutes the job checks whether today's run is due (IST time has
// passed the configured time and it hasn't run today). Catching up this way
// means a server that was asleep or restarting at 10:00 still sends when it
// comes back the same day. Each run finds unpaid invoices whose due date + an
// offset is today, skips hospitals with waReminderEnabled = false, and sends
// ONE fcc_payment_reminder per party (it lists all their open invoices). The
// dedupe key (party + date) makes a repeat run, or a second server
// instance, a no-op.

const cron = require('node-cron');
const prisma = require('../config/prisma');
const wa = require('./whatsapp');

const TZ = 'Asia/Kolkata';
const IST_OFFSET_MS = 330 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const LAST_RUN_KEY = 'wa_auto_reminder_last_run';
const KEYS = ['wa_auto_reminder_enabled', 'wa_auto_reminder_time', 'wa_auto_reminder_days', LAST_RUN_KEY];

// ── IST date helpers (server may run in UTC) ──
const istParts = (now = new Date()) => {
  const ist = new Date(now.getTime() + IST_OFFSET_MS);
  return {
    date: ist.toISOString().slice(0, 10), // YYYY-MM-DD
    minutes: ist.getUTCHours() * 60 + ist.getUTCMinutes(),
  };
};
// UTC instant of 00:00 IST on the given YYYY-MM-DD.
const istMidnight = (ymd) => new Date(Date.parse(`${ymd}T00:00:00Z`) - IST_OFFSET_MS);
const addDays = (ymd, n) => new Date(Date.parse(`${ymd}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);

const parseTime = (v) => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(v || '').trim());
  if (!m) return 10 * 60;
  return Math.min(23, Number(m[1])) * 60 + Math.min(59, Number(m[2]));
};
const parseDays = (v) => [...new Set(String(v || '')
  .split(/[,\s]+/)
  .map((x) => x.trim())
  .filter((x) => /^[+-]?\d{1,3}$/.test(x))
  .map(Number))]
  .sort((a, b) => a - b);

const loadSettings = async () => {
  const rows = await prisma.siteSetting.findMany({ where: { key: { in: KEYS } } });
  const map = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  return {
    enabled: String(map.wa_auto_reminder_enabled ?? 'false') === 'true',
    time: parseTime(map.wa_auto_reminder_time ?? '10:00'),
    days: parseDays(map.wa_auto_reminder_days ?? '-1,3,5'),
    lastRun: map[LAST_RUN_KEY] || '',
  };
};

// Invoices that hit a reminder offset today, grouped one entry per party.
const findDue = async ({ days, today }) => {
  const groups = new Map();
  for (const offset of days) {
    // due date + offset = today  →  due date = today - offset
    const dueDay = addDays(today, -offset);
    const from = istMidnight(dueDay);
    const to = new Date(from.getTime() + DAY_MS);
    const invoices = await prisma.invoice.findMany({
      where: {
        status: { in: ['issued', 'partially_paid'] },
        amountPending: { gt: 0 },
        dueDate: { gte: from, lt: to },
        hospital: { is: { waReminderEnabled: true, isActive: true } },
      },
      select: {
        id: true, invoiceNumber: true, partyId: true, amountPending: true, dueDate: true,
        hospital: { select: { id: true, name: true, phone: true } },
        party: { select: { name: true, phone: true } },
      },
      orderBy: { dueDate: 'asc' },
    });
    for (const inv of invoices) {
      const key = inv.partyId || `invoice-${inv.id}`;
      if (!groups.has(key)) {
        groups.set(key, {
          key,
          invoiceId: inv.id,
          name: inv.hospital?.name || inv.party?.name || '',
          phone: inv.party?.phone || inv.hospital?.phone || '',
          triggers: [],
        });
      }
      groups.get(key).triggers.push({ invoiceNumber: inv.invoiceNumber, offset, dueDate: inv.dueDate });
    }
  }
  return [...groups.values()];
};

/**
 * Runs today's reminders. dryRun = list what would be sent, send nothing.
 * Returns { date, days, results: [{ name, phone, triggers, status, message }] }.
 */
const runAutoReminders = async ({ dryRun = false, now = new Date(), settings } = {}) => {
  const s = settings || await loadSettings();
  const today = istParts(now).date;
  const groups = await findDue({ days: s.days, today });
  if (dryRun) {
    return { date: today, days: s.days, results: groups.map((g) => ({ ...g, status: 'would_send' })) };
  }
  // Lazy require — the controller pulls in PDF renderers etc.
  const { deliver } = require('../controllers/whatsappController');
  const results = [];
  for (const g of groups) {
    try {
      const out = await deliver({
        kind: 'reminder',
        id: g.invoiceId,
        trigger: 'auto',
        dedupeKey: `auto-reminder:${g.key}:${today}`,
      });
      results.push({ ...g, status: out.ok ? 'sent' : out.skipped ? 'skipped' : 'failed', message: out.message });
    } catch (err) {
      results.push({ ...g, status: 'failed', message: err.message });
    }
  }
  const sent = results.filter((r) => r.status === 'sent').length;
  const failed = results.filter((r) => r.status === 'failed').length;
  console.log(`[wa-reminder] ${today}: ${sent} sent, ${failed} failed, ${results.length - sent - failed} skipped`);
  return { date: today, days: s.days, results };
};

let running = false;
// One cron tick: run today's batch once, after the configured IST time.
const tick = async (now = new Date()) => {
  if (running) return null;
  running = true;
  try {
    const s = await loadSettings();
    if (!s.enabled || !s.days.length || !wa.isConfigured()) return null;
    const { date, minutes } = istParts(now);
    if (minutes < s.time || s.lastRun === date) return null;
    // Mark first so a crash mid-run doesn't resend the successful ones next
    // tick (dedupe would skip them anyway, but this keeps it to one pass).
    await prisma.siteSetting.upsert({
      where: { key: LAST_RUN_KEY },
      update: { value: date },
      create: { key: LAST_RUN_KEY, value: date },
    });
    return await runAutoReminders({ now, settings: s });
  } catch (err) {
    console.error('[wa-reminder] run failed:', err.message);
    return null;
  } finally {
    running = false;
  }
};

let task = null;
const init = () => {
  if (task) return;
  task = cron.schedule('*/5 * * * *', () => { tick(); }, { timezone: TZ });
  console.log('[wa-reminder] scheduler armed (checks every 5 min, IST)');
};

module.exports = {
  init, tick, runAutoReminders, loadSettings,
  _internal: { istParts, istMidnight, addDays, parseDays, parseTime, findDue },
};
