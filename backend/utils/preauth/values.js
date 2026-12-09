// Flattens a claim (with hospital, doctors, insurer, TPA) plus its stored
// Claim.preAuth answers into the single { key: value } map that form
// templates place onto the PDF. Existing claim columns are reused here so the
// operator never types the same thing twice; pre-auth answers win when set.
const { COST_KEYS } = require('./fields');

const str = (v) => (v == null ? '' : String(v).trim());

// "YYYY-MM-DD" (local calendar date) from a Date or date-ish string.
const toYmd = (d) => {
  if (!d) return '';
  if (typeof d === 'string' && /^\d{4}-\d{2}-\d{2}/.test(d)) return d.slice(0, 10);
  const dt = new Date(d);
  if (Number.isNaN(dt.getTime())) return '';
  return dt.toISOString().slice(0, 10);
};

// Whole years + leftover months between two YYYY-MM-DD dates.
const ageBetween = (dobYmd, onYmd) => {
  if (!dobYmd || !onYmd) return null;
  const [y1, m1, d1] = dobYmd.split('-').map(Number);
  const [y2, m2, d2] = onYmd.split('-').map(Number);
  let months = (y2 - y1) * 12 + (m2 - m1) - (d2 < d1 ? 1 : 0);
  if (months < 0) return null;
  return { years: Math.floor(months / 12), months: months % 12 };
};

// "Ravi Kumar Shah" -> first "Ravi", middle "Kumar", last "Shah".
const splitName = (full) => {
  const parts = str(full).split(/\s+/).filter(Boolean);
  if (parts.length <= 1) return { first: parts[0] || '', middle: '', last: '' };
  return { first: parts[0], middle: parts.slice(1, -1).join(' '), last: parts[parts.length - 1] };
};

const buildPreAuthValues = (claim) => {
  const pa = claim.preAuth && typeof claim.preAuth === 'object' ? claim.preAuth : {};
  const h = claim.hospital || {};
  const insurerName = str(claim.insuranceCompany?.name);
  const tpaName = str(claim.tpa?.name);
  const doctor = (h.doctors || []).find((d) => str(d.name).toLowerCase() === str(claim.doctorName).toLowerCase());
  const name = splitName(claim.patientName);
  const admitDate = toYmd(claim.dateOfAdmit);

  const v = {
    insurerName,
    tpaName,
    payerName: tpaName || insurerName,
    payerPhone: str(claim.tpa?.mobile) || str(claim.insuranceCompany?.mobile),
    hospitalName: str(h.name),
    hospitalAddress: [h.address, h.city, h.state, h.pincode].map(str).filter(Boolean).join(', '),
    hospitalCity: str(h.city),
    hospitalState: str(h.state),
    hospitalPincode: str(h.pincode),
    hospitalEmail: str(h.email),
    hospitalPhone: str(h.phone),
    rohiniId: str(h.rohiniId),
    patientName: str(claim.patientName),
    patientFirst: name.first,
    patientMiddle: name.middle,
    patientLast: name.last,
    patientMobile: str(claim.patientMobile),
    patientAddress: str(claim.patientAddress),
    policyNo: str(claim.policyNo),
    policyType: claim.policyType === 'corporate' ? 'corporate' : 'retail',
    corporateName: claim.policyType === 'corporate' ? str(claim.corporateName) : '',
    employeeId: claim.policyType === 'corporate' ? str(claim.employeeId) : '',
    insuredCardId: str(claim.clientId),
    doctorName: str(claim.doctorName),
    diagnosis: str(claim.diagnosis),
    surgeryName: str(claim.surgeryName),
    admitDate,
    ...pa,
  };

  v.policyAndCorporate = [v.policyNo, v.corporateName].filter(Boolean).join(' / ');
  if (!v.doctorContact) v.doctorContact = str(doctor?.phone);

  if (!Array.isArray(v.lineOfTreatment) || !v.lineOfTreatment.length) {
    const t = str(claim.treatmentType).toLowerCase();
    v.lineOfTreatment = t === 'surgical' ? ['surgical'] : t === 'medical' ? ['medical'] : [];
  }

  if (!v.ageYears && v.dob) {
    const age = ageBetween(toYmd(v.dob), admitDate || toYmd(new Date()));
    if (age) { v.ageYears = String(age.years); v.ageMonths = v.ageMonths || String(age.months); }
  }

  // Room rent is per day, so it counts once per expected day of stay.
  if (!v.costTotal) {
    const stay = Math.max(Number(v.expectedStayDays) || 1, 1);
    const sum = COST_KEYS.reduce((s, k) => s + (Number(v[k]) || 0) * (k === 'costRoom' ? stay : 1), 0);
    if (sum > 0) v.costTotal = String(sum);
  }

  return v;
};

module.exports = { buildPreAuthValues, splitName };
