// Blank cashless pre-auth forms shipped with the app (assets/preauth-forms/
// library/), one per insurer / TPA. scripts/attachPreAuthForms.js links each
// to the master(s) whose name matches, by storing "library/<file>" in
// preAuthFormFile — the same field an operator's upload uses, so replacing it
// from the TPA / Insurance page simply overrides the shipped copy.
//
// FHPL, Medi Assist and TATA AIG aren't listed: they have built-in pre-fill
// templates (templates/) that already supply their form.
// Left out on purpose: CKYC forms and the GIPSA PPN network declaration (not
// pre-auth forms; GIPSA is appended for PSU insurers — see templates/gipsa.js).
// sbi-general.pdf: the supplied copy had another hospital's ID, name, email
// and Rohini ID hidden under white boxes; that text was stripped out.
const LIBRARY = [
  // ── TPAs ──
  // "Genius TPA" in the supplied set is the same Genins India TPA form.
  { kind: 'tpa', file: 'genins-india.pdf', name: 'Genins-India-preauth-form.pdf', match: /genins|genius/i },
  { kind: 'tpa', file: 'good-health.pdf', name: 'Good-Health-preauth-form.pdf', match: /good\s*health/i },
  // Health Assist Insurance TPA = formerly Safeway Insurance TPA.
  { kind: 'tpa', file: 'health-assist.pdf', name: 'Health-Assist-preauth-form.pdf', match: /health\s*assist|safeway/i },
  { kind: 'tpa', file: 'volo.pdf', name: 'volo-preauth-form.pdf', match: /\bvolo\b/i },
  { kind: 'tpa', file: 'ericson.pdf', name: 'ERICSON TPA FORM.pdf', match: /ericson/i },
  { kind: 'tpa', file: 'heritage.pdf', name: 'Heritage Pre Authorisation Form.pdf', match: /heritage/i },
  { kind: 'tpa', file: 'health-india.pdf', name: 'health india cashles.pdf', match: /health\s*india/i },
  { kind: 'tpa', file: 'health-insurance-tpa.pdf', name: 'HEALTH INSURANCE TPA.pdf', match: /health\s*insurance\s*tpa\s*of\s*india|\bhitpa\b/i },
  { kind: 'tpa', file: 'md-india.pdf', name: 'md india tpa.pdf', match: /\bmd\s*india/i },
  { kind: 'tpa', file: 'raksha.pdf', name: 'RAKSHA TPA.pdf', match: /raksha/i },
  { kind: 'tpa', file: 'paramount.pdf', name: 'PARAMOUNT.pdf', match: /paramount/i },
  { kind: 'tpa', file: 'medsave.pdf', name: 'medsave-preauth-form.pdf', match: /med\s*save/i },
  { kind: 'tpa', file: 'vidal.pdf', name: 'VIDAL TPA PreAuthNew.pdf', match: /vidal/i },
  { kind: 'tpa', file: 'park.pdf', name: 'Park-TPA-preauth-form.pdf', match: /\bpark\b/i },
  { kind: 'tpa', file: 'akna.pdf', name: 'akna-preauth-form.pdf', match: /akna/i },
  { kind: 'tpa', file: 'link-k.pdf', name: 'link-kpreauth-form.pdf', match: /link\s*-?\s*k\b/i },
  // ── Insurance companies ──
  { kind: 'insurer', file: 'aditya-birla.pdf', name: 'ADITYA BIRLA CLAIM.pdf', match: /aditya\s*birla/i },
  { kind: 'insurer', file: 'acko.pdf', name: 'Acko Preauth Form.pdf', match: /\backo\b/i },
  { kind: 'insurer', file: 'bajaj.pdf', name: 'BAJAJ cashless_request_form.pdf', match: /bajaj/i },
  { kind: 'insurer', file: 'care.pdf', name: 'care-(health-insurance-product)---pre-authorization-form.pdf', match: /\bcare\s*health|religare/i },
  { kind: 'insurer', file: 'chola.pdf', name: 'CHOLA Pre-Auth-Form.pdf', match: /chola/i },
  { kind: 'insurer', file: 'generali-central.pdf', name: 'generali-central-claim-form.pdf', match: /generali/i },
  { kind: 'insurer', file: 'galaxy.pdf', name: 'GHI Preauthorization Claim Form-18 Oc.pdf', match: /galaxy/i },
  { kind: 'insurer', file: 'go-digit.pdf', name: 'GO_DIGIT_GENERAL_INSURANCE_CASHLESS_FORM.pdf', match: /\bdigit\b/i },
  // L&T General Insurance merged into HDFC ERGO.
  { kind: 'insurer', file: 'hdfc-ergo.pdf', name: 'PRE_AUT_1 hdfc ergo.pdf', match: /hdfc|l\s*&\s*t\s*general/i },
  { kind: 'insurer', file: 'icici-lombard.pdf', name: 'ICICI LOMBARD-pre-authorisation-form.pdf', match: /icici\s*lombard/i },
  { kind: 'insurer', file: 'iffco-tokio.pdf', name: 'IFFCO TOKIO GEN INS.pdf', match: /iffco/i },
  { kind: 'insurer', file: 'indusind.pdf', name: 'IndusInd Preauthorization health claim form.pdf', match: /indusind|reliance\s*general/i },
  { kind: 'insurer', file: 'liberty.pdf', name: 'LIBARTY GEN INS Cashless Preauthorization Request Form.pdf', match: /liberty/i },
  { kind: 'insurer', file: 'magma.pdf', name: 'MAGMA Pre-authorization Form (Part C) - OneHealth.pdf', match: /magma/i },
  { kind: 'insurer', file: 'manipal-cigna.pdf', name: 'MANIPAL CIGNA Request for Cashless Hospitalisation Form.pdf', match: /manipal|cigna/i },
  { kind: 'insurer', file: 'narayana.pdf', name: 'NARAYANA Cashless_Claim_form.pdf', match: /narayana/i },
  // DHFL General Insurance is now Navi General.
  { kind: 'insurer', file: 'navi.pdf', name: 'navi-general-claim-preauth-form.pdf', match: /\bnavi\b|\bdhfl\b/i },
  { kind: 'insurer', file: 'niva-bupa.pdf', name: 'NIVA BUPA pre-auth-claim-form.pdf', match: /bupa/i },
  { kind: 'insurer', file: 'raheja-qbe.pdf', name: 'RAHEJA QBE Cashless_Hospitalisation_Form.pdf', match: /raheja|\bqbe\b/i },
  { kind: 'insurer', file: 'royal-sundaram.pdf', name: 'royal-sundaram-claim-preauth-form.pdf', match: /royal\s*sundaram/i },
  { kind: 'insurer', file: 'sbi-general.pdf', name: 'SBI GEN FORM C.pdf', match: /\bsbi\s*general/i },
  { kind: 'insurer', file: 'shriram.pdf', name: 'SHRIRAM GEN CASHLESS HOSPITALISATION CLAIM FORM.pdf', match: /shriram/i },
  { kind: 'insurer', file: 'star-health.pdf', name: 'star health Cashless Hospitalsation form.pdf', match: /\bstar\s*health/i },
  { kind: 'insurer', file: 'universal-sompo.pdf', name: 'PRE AUTH -cashless-request-form-UNIVERSAL SOMPO.pdf', match: /sompo/i },
  { kind: 'insurer', file: 'zurich-kotak.pdf', name: 'ZURICH KOTAK health-insurance-claim-form-part-c.pdf', match: /kotak|zurich/i },
  { kind: 'insurer', file: 'zuno.pdf', name: 'zuno-preauth-form.pdf', match: /zuno|edelweiss/i },
];

module.exports = { LIBRARY };
