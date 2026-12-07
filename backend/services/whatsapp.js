// WhatsApp Cloud API (Meta Graph API) client.
//
// Config (all from env):
//   WHATSAPP_TOKEN             permanent System User access token
//   WHATSAPP_PHONE_NUMBER_ID   the business number's Phone Number ID
//   WHATSAPP_APP_SECRET        Meta app secret, used to check webhook signatures
//   WHATSAPP_VERIFY_TOKEN      any string; must match the one typed in the Meta dashboard
//   WHATSAPP_API_VERSION       Graph API version (default v23.0)
//   WHATSAPP_REMINDER_TEMPLATE approved template name (default payment_reminder_v2:
//                              DOCUMENT header + 5 body variables)
//   WHATSAPP_REMINDER_LANG     template language code (default en)
const crypto = require('crypto');

const cfg = () => ({
  token: process.env.WHATSAPP_TOKEN || '',
  phoneNumberId: process.env.WHATSAPP_PHONE_NUMBER_ID || '',
  appSecret: process.env.WHATSAPP_APP_SECRET || '',
  verifyToken: process.env.WHATSAPP_VERIFY_TOKEN || '',
  version: process.env.WHATSAPP_API_VERSION || 'v23.0',
  reminderTemplate: process.env.WHATSAPP_REMINDER_TEMPLATE || 'payment_reminder_v2',
  reminderLang: process.env.WHATSAPP_REMINDER_LANG || 'en',
});

const isConfigured = () => {
  const c = cfg();
  return !!(c.token && c.phoneNumberId);
};

// Normalise to WhatsApp's digits-only international format. Bare 10-digit
// numbers are treated as Indian mobiles (91 prefix); a leading 0 is dropped.
const normalizePhone = (raw) => {
  let digits = String(raw || '').replace(/\D/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
  if (digits.length === 10) digits = `91${digits}`;
  return digits.length >= 11 && digits.length <= 15 ? digits : '';
};

// Template parameters may not contain newlines, tabs or more than 4
// consecutive spaces — Meta rejects the send otherwise.
const cleanParam = (v) => String(v ?? '').replace(/[\r\n\t]+/g, ' ').replace(/ {4,}/g, '   ').trim() || '-';

class WhatsAppError extends Error {
  constructor(message, status, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

const graphError = (res, data) => {
  const err = data.error || {};
  const msg = err.error_data?.details || err.message || `WhatsApp API error (HTTP ${res.status})`;
  return new WhatsAppError(msg, res.status, err);
};

// Uploads a file to WhatsApp's media store and returns its media id
// (valid for 30 days), for use in a template's document header.
const uploadMedia = async (buffer, filename, mimeType = 'application/pdf') => {
  const c = cfg();
  if (!isConfigured()) throw new WhatsAppError('WhatsApp is not configured on the server', 503);
  const form = new FormData();
  form.append('messaging_product', 'whatsapp');
  form.append('type', mimeType);
  form.append('file', new Blob([buffer], { type: mimeType }), filename);
  const res = await fetch(`https://graph.facebook.com/${c.version}/${c.phoneNumberId}/media`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${c.token}` },
    body: form,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.id) throw graphError(res, data);
  return data.id;
};

// `document` (optional): { id, filename } — fills a template's DOCUMENT header.
const sendTemplate = async ({ to, name, lang, params = [], document }) => {
  const c = cfg();
  if (!isConfigured()) throw new WhatsAppError('WhatsApp is not configured on the server', 503);
  const components = [];
  if (document) {
    components.push({
      type: 'header',
      parameters: [{ type: 'document', document: { id: document.id, filename: document.filename } }],
    });
  }
  if (params.length) {
    components.push({ type: 'body', parameters: params.map((p) => ({ type: 'text', text: cleanParam(p) })) });
  }
  const body = {
    messaging_product: 'whatsapp',
    to,
    type: 'template',
    template: { name, language: { code: lang }, components },
  };
  const res = await fetch(`https://graph.facebook.com/${c.version}/${c.phoneNumberId}/messages`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${c.token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw graphError(res, data);
  return data.messages?.[0]?.id || null;
};

// X-Hub-Signature-256 = "sha256=" + HMAC-SHA256(rawBody, appSecret).
// Without an app secret configured, signatures can't be checked; we accept
// but warn once so local testing still works.
let _warnedNoSecret = false;
const verifySignature = (rawBody, header) => {
  const { appSecret } = cfg();
  if (!appSecret) {
    if (!_warnedNoSecret) {
      console.warn('[whatsapp] WHATSAPP_APP_SECRET not set — webhook signatures are NOT verified');
      _warnedNoSecret = true;
    }
    return true;
  }
  if (!rawBody || !header || !header.startsWith('sha256=')) return false;
  const expected = crypto.createHmac('sha256', appSecret).update(rawBody).digest('hex');
  const given = header.slice(7);
  if (given.length !== expected.length) return false;
  return crypto.timingSafeEqual(Buffer.from(given, 'hex'), Buffer.from(expected, 'hex'));
};

module.exports = { cfg, isConfigured, normalizePhone, cleanParam, uploadMedia, sendTemplate, verifySignature, WhatsAppError };
