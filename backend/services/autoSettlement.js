// Automatic WhatsApp settlement message (fcc_claim_settlement, settlement
// letter attached). No background job: it fires straight from the claim save.
//   • status changes to "settled" (single or bulk), and
//   • a file is uploaded under "Settlement proof" on a settled claim
//     (the Settlement tab saves the status first, then uploads the letter).
// Sent once per claim (dedupe key), only when Settings → "Automatic Settlement
// Message" is on and the hospital's "Auto settlement WhatsApp" switch is on.

const prisma = require('../config/prisma');
const wa = require('./whatsapp');

const SETTLED = ['settled', 'billed'];

const sendIfReady = async (claimId) => {
  const setting = await prisma.siteSetting.findUnique({ where: { key: 'wa_auto_settlement_enabled' } });
  if (setting?.value !== 'true' || !wa.isConfigured()) return null;

  const claim = await prisma.claim.findUnique({
    where: { id: claimId },
    select: {
      status: true, isDirectPatient: true,
      hospital: { select: { waSettlementEnabled: true, isActive: true } },
    },
  });
  if (!claim || claim.isDirectPatient || !SETTLED.includes(claim.status)) return null;
  if (!claim.hospital?.waSettlementEnabled || !claim.hospital.isActive) return null;
  const letters = await prisma.claimDocument.count({ where: { claimId, category: 'settlement_proof' } });
  if (!letters) return null; // the letter upload will trigger it

  const { deliver } = require('../controllers/whatsappController');
  const out = await deliver({ kind: 'settlement', id: claimId, trigger: 'auto', dedupeKey: `auto-settlement:${claimId}` });
  if (!out.skipped) console.log(`[wa-settlement] claim ${claimId}: ${out.ok ? 'sent' : `failed (${out.message})`}`);
  return out;
};

// Fire-and-forget: never delays or fails the claim save.
const trigger = (claimIds) => {
  for (const id of [].concat(claimIds)) {
    sendIfReady(id).catch((err) => console.error(`[wa-settlement] claim ${id}:`, err.message));
  }
};

module.exports = { trigger, sendIfReady };
