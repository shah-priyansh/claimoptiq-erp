// Common IRDAI Part-C ("Request for Cashless Hospitalisation") fields that are
// NOT already a Claim column. Values are stored in Claim.preAuth as a flat
// { key: value } map and rendered on every pre-auth form template.
//
// Fields the claim already has (patient name/mobile/address, doctor, policy no,
// corporate/employee ID, client ID, diagnosis, surgery, treatment type, date of
// admit, insurer/TPA, hospital details) are reused directly — see values.js.
//
// Field types (drive the claim-form input): text, textarea, date (YYYY-MM-DD),
// time (HH:MM), number, money, select (options), multi (options -> array),
// yesno ('yes' | 'no'), monthYear (YYYY-MM).

const opts = (...pairs) => pairs.map(([value, label]) => ({ value, label }));

const PREAUTH_SECTIONS = [
  {
    id: 'patient',
    title: 'Patient Details',
    fields: [
      { key: 'gender', label: 'Gender', type: 'select', options: opts(['male', 'Male'], ['female', 'Female'], ['third', 'Third Gender']) },
      { key: 'dob', label: 'Date of Birth', type: 'date' },
      { key: 'ageYears', label: 'Age (Years)', type: 'number', hint: 'Auto from DOB if blank' },
      { key: 'ageMonths', label: 'Age (Months)', type: 'number' },
      { key: 'relativeContact', label: 'Attending Relative Contact', type: 'text' },
      { key: 'email', label: 'Patient / Insured Email', type: 'text' },
      { key: 'occupation', label: 'Occupation', type: 'text' },
      { key: 'hasOtherInsurance', label: 'Any Other Mediclaim / Health Insurance?', type: 'yesno' },
      { key: 'otherInsurer', label: 'Other Insurer Name', type: 'text', showIf: { hasOtherInsurance: 'yes' } },
      { key: 'otherInsuranceDetails', label: 'Other Insurance Details', type: 'text', showIf: { hasOtherInsurance: 'yes' } },
      { key: 'hasFamilyPhysician', label: 'Has a Family Physician?', type: 'yesno' },
      { key: 'familyPhysicianName', label: 'Family Physician Name', type: 'text', showIf: { hasFamilyPhysician: 'yes' } },
      { key: 'familyPhysicianContact', label: 'Family Physician Contact', type: 'text', showIf: { hasFamilyPhysician: 'yes' } },
    ],
  },
  {
    id: 'medical',
    title: 'Treating Doctor / Medical Details',
    fields: [
      { key: 'doctorContact', label: 'Treating Doctor Contact', type: 'text', hint: "Defaults to the doctor's phone" },
      { key: 'doctorQualification', label: 'Doctor Qualification', type: 'text' },
      { key: 'doctorRegNo', label: 'Doctor Registration No. (with State Code)', type: 'text' },
      { key: 'complaints', label: 'Nature of Illness / Presenting Complaints', type: 'textarea' },
      { key: 'clinicalFindings', label: 'Relevant Clinical Findings', type: 'textarea' },
      { key: 'ailmentDays', label: 'Duration of Present Ailment (Days)', type: 'number' },
      { key: 'firstConsultDate', label: 'Date of First Consultation', type: 'date' },
      { key: 'pastHistory', label: 'Past History of Present Ailment', type: 'text' },
      { key: 'icd10', label: 'ICD-10 Code', type: 'text' },
      {
        key: 'lineOfTreatment', label: 'Proposed Line of Treatment', type: 'multi', hint: 'Defaults from Treatment Type',
        options: opts(['medical', 'Medical Management'], ['surgical', 'Surgical Management'], ['intensive', 'Intensive Care'], ['investigation', 'Investigation'], ['nonAllopathic', 'Non-Allopathic']),
      },
      { key: 'investigationDetails', label: 'Investigation / Medical Management Details', type: 'text' },
      { key: 'drugRoute', label: 'Route of Drug Administration', type: 'select', options: opts(['iv', 'IV'], ['oral', 'Oral'], ['other', 'Other']) },
      { key: 'icd10Pcs', label: 'ICD-10 PCS Code (Surgery)', type: 'text' },
      { key: 'otherTreatment', label: 'Other Treatment Details', type: 'text' },
      { key: 'injuryCause', label: 'How Did Injury Occur', type: 'text' },
    ],
  },
  {
    id: 'accident',
    title: 'Accident / Maternity',
    collapsed: true,
    fields: [
      { key: 'isRta', label: 'Is it RTA?', type: 'yesno' },
      { key: 'injuryDate', label: 'Date of Injury', type: 'date' },
      { key: 'reportedToPolice', label: 'Reported to Police?', type: 'yesno' },
      { key: 'firNo', label: 'FIR No.', type: 'text' },
      { key: 'substanceAbuse', label: 'Due to Substance Abuse / Alcohol?', type: 'yesno' },
      { key: 'substanceTest', label: 'Test Conducted?', type: 'yesno' },
      { key: 'matG', label: 'Maternity G (Gravida)', type: 'text' },
      { key: 'matP', label: 'Maternity P (Para)', type: 'text' },
      { key: 'matL', label: 'Maternity L (Living)', type: 'text' },
      { key: 'matA', label: 'Maternity A (Abortion)', type: 'text' },
      { key: 'expectedDelivery', label: 'Expected Date of Delivery', type: 'date' },
    ],
  },
  {
    id: 'admission',
    title: 'Admission Details',
    fields: [
      { key: 'admitTime', label: 'Time of Admission', type: 'time' },
      { key: 'admissionType', label: 'Hospitalisation Event', type: 'select', options: opts(['emergency', 'Emergency'], ['planned', 'Planned']) },
      { key: 'expectedStayDays', label: 'Expected Days of Stay', type: 'number' },
      { key: 'icuDays', label: 'Days in ICU', type: 'number' },
      { key: 'roomType', label: 'Room Type', type: 'text' },
    ],
  },
  {
    id: 'chronic',
    title: 'Past History of Chronic Illness (since month/year)',
    collapsed: true,
    fields: [
      { key: 'chronicDiabetes', label: 'Diabetes', type: 'monthYear' },
      { key: 'chronicHeart', label: 'Heart Disease', type: 'monthYear' },
      { key: 'chronicHypertension', label: 'Hypertension', type: 'monthYear' },
      { key: 'chronicHyperlipidemia', label: 'Hyperlipidemias', type: 'monthYear' },
      { key: 'chronicOsteoarthritis', label: 'Osteoarthritis', type: 'monthYear' },
      { key: 'chronicAsthma', label: 'Asthma / COPD / Bronchitis', type: 'monthYear' },
      { key: 'chronicCancer', label: 'Cancer', type: 'monthYear' },
      { key: 'chronicAlcohol', label: 'Alcohol / Drug Abuse', type: 'monthYear' },
      { key: 'chronicHiv', label: 'HIV / STD Related', type: 'monthYear' },
      { key: 'chronicOther', label: 'Any Other Ailment (details)', type: 'text' },
    ],
  },
  {
    id: 'cost',
    title: 'Estimated Cost (Rs.)',
    fields: [
      { key: 'costRoom', label: 'Per Day Room Rent + Nursing + Diet', type: 'money' },
      { key: 'costInvestigation', label: 'Investigation + Diagnostics', type: 'money' },
      { key: 'costIcu', label: 'ICU Charges', type: 'money' },
      { key: 'costOt', label: 'OT Charges', type: 'money' },
      { key: 'costProfessional', label: 'Professional Fees (Surgeon + Anesthetist + Consultation)', type: 'money' },
      { key: 'costMedicines', label: 'Medicines + Consumables + Implants', type: 'money' },
      { key: 'costOther', label: 'Other Hospital Expenses', type: 'money' },
      { key: 'costPackage', label: 'All-Inclusive Package Charges', type: 'money' },
      { key: 'costTotal', label: 'Sum Total Expected Cost', type: 'money', hint: 'Auto: room rent × stay days + other heads' },
    ],
  },
];

// Chronic-illness keys in the order every Part-C form lists them.
const CHRONIC_KEYS = PREAUTH_SECTIONS.find((s) => s.id === 'chronic').fields
  .map((f) => f.key).filter((k) => k !== 'chronicOther');

const COST_KEYS = ['costRoom', 'costInvestigation', 'costIcu', 'costOt', 'costProfessional', 'costMedicines', 'costOther', 'costPackage'];

const KEY_RE = /^[A-Za-z][A-Za-z0-9_]{0,63}$/;
const MAX_LEN = 2000;

// Keeps only well-formed keys with string / string[] values and drops blanks.
// Keys aren't whitelisted against the catalogue: each form template adds its
// own extraFields, and a claim keeps its answers if its insurer/TPA changes.
const sanitizePreAuth = (raw) => {
  const out = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [key, val] of Object.entries(raw)) {
    if (!KEY_RE.test(key)) continue;
    if (Array.isArray(val)) {
      const arr = val.filter((v) => typeof v === 'string' && v.trim()).map((v) => v.trim().slice(0, 64));
      if (arr.length) out[key] = arr.slice(0, 20);
    } else if (typeof val === 'string' || typeof val === 'number') {
      const s = String(val).trim().slice(0, MAX_LEN);
      if (s) out[key] = s;
    }
  }
  return out;
};

module.exports = { PREAUTH_SECTIONS, CHRONIC_KEYS, COST_KEYS, sanitizePreAuth };
