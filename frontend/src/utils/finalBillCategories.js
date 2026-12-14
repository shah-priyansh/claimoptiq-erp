// IPD final bill item categories — mirror of backend/utils/finalBillCategories.js.
// Part A of the bill prints one row per category; Part B groups items by it.
export const BILL_CATEGORIES = [
  { key: 'room', label: 'Room Charges With Nursing' },
  { key: 'package', label: 'Hospital / Package Charges' },
  { key: 'doctor', label: 'Doctor Visit / Professional Fees' },
  { key: 'emergency', label: 'Emergency Visit Charges' },
  { key: 'surgical', label: 'Surgical Charges (Surgeon / OT / Anaesthesia)' },
  { key: 'procedure', label: 'Procedure Charges' },
  { key: 'pathology', label: 'Pathology / Laboratory' },
  { key: 'radiology', label: 'Radiology (X-Ray / MRI / USG / CT)' },
  { key: 'pharmacy', label: 'Pharmacy / Medicine Charges' },
  { key: 'implant', label: 'Implant Charges' },
  { key: 'preop', label: 'Pre-Operative Fitness' },
  { key: 'physio', label: 'Physiotherapy / Dietician' },
  { key: 'registration', label: 'Registration Charge' },
  { key: 'additional', label: 'Additional Charges (Linen, Air Bed, Monitor, etc.)' },
  { key: 'service', label: 'Service Charge' },
  { key: 'other', label: 'Other Charges' },
];

const KEYS = new Set(BILL_CATEGORIES.map((c) => c.key));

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

// Guess a category from the particulars text (same rules as the server).
export const inferBillCategory = (particulars) => {
  const text = String(particulars || '').toLowerCase();
  const hit = RULES.find(([, re]) => re.test(text));
  return hit ? hit[0] : 'other';
};

export const billItemCategory = (item) => (KEYS.has(item?.category) ? item.category : inferBillCategory(item?.particulars));
