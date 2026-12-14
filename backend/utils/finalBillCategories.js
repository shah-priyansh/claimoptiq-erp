// IPD final bill item categories. Every bill item belongs to one category:
// Part A (summary) prints one row per category in this order with the
// category's total; Part B (detail break-up) prints a table per GROUP with
// the items of its categories. Mirrored in frontend/src/utils/finalBillCategories.js.
const CATEGORIES = [
  { key: 'room', label: 'Room Charges With Nursing', group: 'room' },
  { key: 'package', label: 'Hospital / Package Charges', group: 'surgical' },
  { key: 'doctor', label: 'Doctor Visit / Professional Fees', group: 'doctor' },
  { key: 'emergency', label: 'Emergency Visit Charges', group: 'doctor' },
  { key: 'surgical', label: 'Surgical Charges (Surgeon / OT / Anaesthesia)', group: 'surgical' },
  { key: 'procedure', label: 'Procedure Charges', group: 'procedure' },
  { key: 'pathology', label: 'Pathology / Laboratory', group: 'pathology' },
  { key: 'radiology', label: 'Radiology (X-Ray / MRI / USG / CT)', group: 'radiology' },
  { key: 'pharmacy', label: 'Pharmacy / Medicine Charges', group: 'pharmacy' },
  { key: 'implant', label: 'Implant Charges', group: 'implant' },
  { key: 'preop', label: 'Pre-Operative Fitness', group: 'doctor' },
  { key: 'physio', label: 'Physiotherapy / Dietician', group: 'procedure' },
  { key: 'registration', label: 'Registration Charge', group: 'additional' },
  { key: 'additional', label: 'Additional Charges (Linen, Air Bed, Monitor, etc.)', group: 'additional' },
  { key: 'service', label: 'Service Charge', group: 'additional' },
  { key: 'other', label: 'Other Charges', group: 'additional' },
];

const GROUPS = [
  { key: 'room', label: 'ROOM CHARGES' },
  { key: 'doctor', label: 'DOCTOR VISIT / PROFESSIONAL FEES' },
  { key: 'surgical', label: 'SURGICAL / OPERATION / PACKAGE CHARGES' },
  { key: 'procedure', label: 'PROCEDURE CHARGES' },
  { key: 'pathology', label: 'PATHOLOGY / LABORATORY' },
  { key: 'radiology', label: 'RADIOLOGY' },
  { key: 'pharmacy', label: 'PHARMACY / MEDICINE' },
  { key: 'implant', label: 'IMPLANT CHARGES' },
  { key: 'additional', label: 'ADDITIONAL CHARGES' },
];

const CATEGORY_KEYS = new Set(CATEGORIES.map((c) => c.key));

// Best guess for items saved before categories existed (or left blank):
// first keyword rule that matches the particulars text wins.
const RULES = [
  ['implant', /implant|stent|mesh|plate|screw|lens|iol\b/],
  ['pharmacy', /pharmac|medicine|drug|injection|consumable|tablet/],
  ['pathology', /patholog|laborator|\blab\b|blood|urine|cbc|culture|test/],
  ['radiology', /radiolog|x-?ray|mri|\bct\b|usg|sonograph|ultrasound|echo|ecg|doppler/],
  ['preop', /pre-?op|fitness/],
  ['physio', /physio|dietic|dietit/],
  ['emergency', /emergency|casualty/],
  ['registration', /registration/],
  ['service', /service charge/],
  ['room', /room|bed charge|nursing|icu|ward/],
  ['package', /package/],
  ['surgical', /surgeon|surgery|surgical|operation|\bot\b|theatre|anaesth|anesth/],
  ['procedure', /procedure|dressing|debridement|nebuli|glucometer|rbs|cannula/],
  ['doctor', /doctor|consult|visit|professional|\bdr\.?\b/],
  ['additional', /linen|air bed|monitor|oxygen|attendant/],
];

const inferCategory = (particulars) => {
  const text = String(particulars || '').toLowerCase();
  const hit = RULES.find(([, re]) => re.test(text));
  return hit ? hit[0] : 'other';
};

// The item's category, inferring one when unset / unknown.
const itemCategory = (item) => (CATEGORY_KEYS.has(item?.category) ? item.category : inferCategory(item?.particulars));

module.exports = { CATEGORIES, GROUPS, CATEGORY_KEYS, inferCategory, itemCategory };
