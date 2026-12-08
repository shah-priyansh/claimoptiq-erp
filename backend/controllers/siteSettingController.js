const prisma = require('../config/prisma');

const DEFAULTS = {
  login_stat_claims:    '4300+',
  login_stat_hospitals: '50+',
  login_title:          'ClaimOptiq',
  login_subtitle:       'AI ERP Suite',
  login_tagline:        'AI-Powered Healthcare Business Operating System by First Care Consultancy',
  login_disclaimer:     'First Care Consultancy is not registered and not regulated by the Insurance Regulatory and Development Authority of India and doesn\'t have any tie up with insurance companies and Third party administrators.',

  // Scrolling announcement / news ticker shown on the Dashboard and the
  // Document Upload page. Empty string hides the bar entirely.
  announcement_text:    '',

  // Invoice template (PDF branding) — editable from Settings → Invoice Template
  invoice_company_name:           'First Care Consultancy',
  invoice_company_address:        'G-13, Nishal Center, Near Nishal Circle, Pal RTO, Surat -395009',
  invoice_company_phone:          '9376467973',
  invoice_company_email:          'firstcareconsultancy.surat@gmail.com',
  invoice_company_website:        'http://firstcareconsultancy.in',
  invoice_logo_url:               '',
  invoice_terms:                  'Payment should be settled before 7th date of Every Month.\nYou Can Pay Payment by Cash /UPI/Internet banking etc.\nThanks for doing business with us!',
  invoice_bank_name:              'HDFC BANK, NANPURA',
  invoice_bank_account_no:        '50200112657030',
  invoice_bank_ifsc:              'HDFC0001026',
  invoice_bank_account_holder:    'FIRST CARE CONSULTANCY',
  invoice_upi_id:                 '',
  invoice_authorized_signatory:   'First Care Consultancy',
  // Platform-wide default GST rate (per-hospital GST override was removed
  // 2026-06-16). Stored as a string ('18' / '0' / '12') and parsed at use-site.
  invoice_default_gst_rate:       '0',
  // Platform-wide invoice number prefix — appears as PREFIX/YYYY-YY/0001 on
  // issued invoices. Replaces the previous per-hospital invoicePrefix field.
  invoice_number_prefix:          'FCC',
  // Platform-wide default TDS — points at a TdsRate master row id. The
  // per-hospital tdsRate / tdsRateId columns were retired 2026-06-16; this
  // is now the single fallback when an invoice doesn't carry an override.
  invoice_default_tds_rate_id:    '',
  // Comma-separated list of column keys for the Claims Summary table that
  // gets appended after the invoice on page 2. Operator-configurable from
  // the Invoices page settings button. See utils/invoiceSummaryFields.js.
  invoice_summary_columns:        'patientName,doctorName,insuranceCompany,ccnNo,tpa,dateOfDischarge,finalApprovalDate,tpaFee',
  // Comma-separated list of column keys for the on-screen Claims Report table
  // (Reports page). Independent from invoice_summary_columns so the report
  // table and the invoice PDF summary can show different fields. Deliberately
  // NOT prefixed `invoice_` so getInvoiceTemplate() never picks it up.
  report_table_columns:           'patientName,hospital,claimType,hospitalFinalBill,finalApprovalAmount,settlementAmount,tds,bankTransferAmount,status',
  // Comma-separated column keys for the Reports page PDF/Excel EXPORT (the
  // "Select Export Fields" picker). Server-stored so the operator's choice syncs
  // across devices. Empty default on purpose — no hardcoded default column set;
  // the export uses whatever the operator last saved.
  report_export_columns:          '',
  // WhatsApp-style payment reminder text — editable from Settings → Payment
  // Reminder. Placeholders are substituted client-side (see
  // frontend/src/utils/invoice.js buildPartyReminderMessage) when the operator
  // opens "Copy Reminder" on an overdue invoice; nothing is sent server-side,
  // the operator pastes the copied text into WhatsApp themselves. Always lists
  // EVERY open invoice for that invoice's party (not just the one clicked), so
  // a hospital with several pending invoices gets one reminder with a
  // party-wise total instead of one message per invoice.
  // Automatic WhatsApp payment reminders (fcc_payment_reminder template, see
  // services/autoReminder.js). Off by default. time = HH:MM in IST; days =
  // comma-separated offsets from each invoice's due date (-1 = one day before,
  // 0 = on the due date, 3 = three days after). Hospitals with
  // waReminderEnabled = false are skipped.
  wa_auto_reminder_enabled: 'false',
  wa_auto_reminder_time:    '10:00',
  wa_auto_reminder_days:    '-1,3,5',
  // Automatic WhatsApp settlement message (fcc_claim_settlement, settlement
  // letter attached), sent from the claim save — see services/autoSettlement.js.
  wa_auto_settlement_enabled: 'false',
  invoice_reminder_message:
    'Dear {{hospitalName}} Team,\n\nThis is a gentle reminder that the following invoices remain outstanding for payment:\n\n{{invoiceListBlock}}\n\nThe total outstanding balance is {{totalOutstanding}}.\n\nWe kindly request that you process this payment at your earliest convenience. If the payment has already been sent, please disregard this message or share the transaction details with us so we can update our records.\n\nThank you for your prompt attention to this matter.\n\nSincerely,\n\n{{companyName}}\n📞 {{companyPhone}}',
};

// Public — no auth (login page fields). Invoice template fields are also returned because rendering uses them
// but they're not sensitive — bank details on outgoing invoices are visible to the customer anyway.
//
// Settings change infrequently but this endpoint is polled by nearly every
// page load (login banner + reports summary-column list + PDF template).
// 5-minute cache with mutation-triggered invalidation collapses the WAN
// roundtrip cost across concurrent page loads.
let _publicSettingsCache = null;
let _publicSettingsExpiry = 0;
const PUBLIC_SETTINGS_TTL = 5 * 60 * 1000;
const bustPublicSettingsCache = () => {
  _publicSettingsCache = null;
  _publicSettingsExpiry = 0;
};

exports.getPublicSettings = async (req, res) => {
  try {
    if (_publicSettingsCache && Date.now() < _publicSettingsExpiry) {
      return res.json(_publicSettingsCache);
    }
    const rows = await prisma.siteSetting.findMany({
      where: { key: { in: Object.keys(DEFAULTS) } },
    });
    const result = { ...DEFAULTS };
    rows.forEach(r => { result[r.key] = r.value; });
    _publicSettingsCache = result;
    _publicSettingsExpiry = Date.now() + PUBLIC_SETTINGS_TTL;
    res.json(result);
  } catch {
    res.json(DEFAULTS);
  }
};

// Superadmin only
exports.updateSettings = async (req, res) => {
  try {
    const allowed = Object.keys(DEFAULTS);
    const updates = Object.entries(req.body).filter(([k]) => allowed.includes(k));
    await Promise.all(
      updates.map(([key, value]) =>
        prisma.siteSetting.upsert({
          where: { key },
          update: { value: String(value) },
          create: { key, value: String(value) },
        })
      )
    );
    bustPublicSettingsCache();
    res.json({ message: 'Settings saved' });
  } catch (err) {
    res.status(500).json({ message: 'Failed to save settings', error: err.message });
  }
};

// Multer middleware sets req.file. Saves the relative URL to invoice_logo_url and returns it.
exports.uploadInvoiceLogo = async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ message: 'No file uploaded' });
    const url = `/uploads/${req.file.filename}`;
    await prisma.siteSetting.upsert({
      where: { key: 'invoice_logo_url' },
      update: { value: url },
      create: { key: 'invoice_logo_url', value: url },
    });
    bustPublicSettingsCache();
    res.json({ message: 'Logo uploaded', invoice_logo_url: url });
  } catch (err) {
    res.status(500).json({ message: 'Failed to upload logo', error: err.message });
  }
};

// Helper for invoice rendering — returns the invoice template subset with
// defaults applied. Bank fields are pulled from the default `BankAccount`
// row (single source of truth) and overlay any stale legacy site_settings
// values, so the PDF always shows the currently-default bank.
exports.getInvoiceTemplate = async () => {
  const keys = Object.keys(DEFAULTS).filter((k) => k.startsWith('invoice_'));
  const [rows, defaultBank] = await Promise.all([
    prisma.siteSetting.findMany({ where: { key: { in: keys } } }),
    prisma.bankAccount.findFirst({ where: { isDefault: true } }),
  ]);
  const out = {};
  for (const k of keys) out[k] = DEFAULTS[k];
  for (const r of rows) out[r.key] = r.value;
  if (defaultBank) {
    out.invoice_bank_name = defaultBank.bankName || out.invoice_bank_name;
    out.invoice_bank_account_holder = defaultBank.accountHolder || out.invoice_bank_account_holder;
    out.invoice_bank_account_no = defaultBank.accountNumber || out.invoice_bank_account_no;
    out.invoice_bank_ifsc = defaultBank.ifsc || out.invoice_bank_ifsc;
    out.invoice_upi_id = defaultBank.upiId || out.invoice_upi_id;
  }
  return out;
};
