// Effective-dated hospital references — the reference counterpart of rate
// versions (see rateVersions.js). A hospital's own referenceId / referenceBy
// is its "base" reference; each HospitalReferenceVersion switches the
// hospital to another reference for claims (and invoices) whose billing
// month is on or after effectiveFromMonth. Earlier claims keep counting
// under the reference that was in effect for their month.
//
// A reference is matched by its master id OR its name (case-insensitive),
// the same way hospitalScope matches hospitals, because only some hospitals
// carry the referenceId FK and the rest only the free-text referenceBy.
const prisma = require('../config/prisma');
const { monthKeyNum } = require('./rateVersions');

const IST_OFFSET_MS = (5 * 60 + 30) * 60 * 1000;

// Lower bound for `Claim.month >= …` in SQL. effectiveFromMonth is stored as
// UTC midnight on the 1st, but imported claims store `month` as IST midnight
// (the prior UTC day, 18:30) — so compare against IST midnight of the 1st,
// which sits below both encodings of the same month and above the previous
// month's. Same reasoning as monthKeyNum.
const monthStartBound = (effectiveFromMonth) => new Date(new Date(effectiveFromMonth).getTime() - IST_OFFSET_MS);

const norm = (s) => String(s || '').trim().toLowerCase();

// Does a base / version entry ({ referenceId, referenceBy }) point at `ref`
// ({ id, name })?
const refMatches = (entry, ref) => {
  if (!entry || !ref) return false;
  if (ref.id && entry.referenceId === ref.id) return true;
  return !!ref.name && !!norm(entry.referenceBy) && norm(entry.referenceBy) === norm(ref.name);
};

// The reference in effect for `hospital` in `month`. `hospital` needs its
// base referenceId / referenceBy (and `reference` when included) plus
// `referenceVersions` (any order). Returns the base when there are no
// versions, or the month is before the first one.
const effectiveReference = (hospital, month) => {
  const base = {
    referenceId: hospital?.referenceId || null,
    referenceBy: hospital?.referenceBy || '',
    reference: hospital?.reference || null,
  };
  const versions = hospital?.referenceVersions || [];
  if (!versions.length || month == null) return base;
  const key = monthKeyNum(new Date(month));
  let best = null;
  for (const v of versions) {
    const vKey = monthKeyNum(new Date(v.effectiveFromMonth));
    if (vKey <= key && (!best || vKey > monthKeyNum(new Date(best.effectiveFromMonth)))) best = v;
  }
  if (!best) return base;
  return { referenceId: best.referenceId || null, referenceBy: best.referenceBy || '', reference: best.reference || null };
};

// Pure: per-hospital claim conditions for every stretch of months during
// which `ref` is the hospital's reference. `hospitals` carry base reference
// fields + referenceVersions sorted by effectiveFromMonth ascending.
const buildReferenceClaimConditions = (hospitals, ref) => {
  const always = [];
  const windows = [];
  for (const h of hospitals) {
    const versions = h.referenceVersions || [];
    if (!versions.length) {
      if (refMatches(h, ref)) always.push(h.id);
      continue;
    }
    const stretches = [{ from: null, entry: h }, ...versions.map((v) => ({ from: v.effectiveFromMonth, entry: v }))];
    stretches.forEach((s, i) => {
      if (!refMatches(s.entry, ref)) return;
      const to = stretches[i + 1]?.from;
      const month = {};
      if (s.from) month.gte = monthStartBound(s.from);
      if (to) month.lt = monthStartBound(to);
      windows.push(Object.keys(month).length ? { hospitalId: h.id, month } : { hospitalId: h.id });
    });
  }
  const conditions = [...windows];
  if (always.length) conditions.unshift({ hospitalId: { in: always } });
  return conditions;
};

// Hospitals that have EVER been under `ref` (base or any version), with the
// fields buildReferenceClaimConditions needs.
const loadReferenceHospitals = (ref) => {
  const byName = ref.name ? [{ referenceBy: { equals: ref.name, mode: 'insensitive' } }] : [];
  const match = [...(ref.id ? [{ referenceId: ref.id }] : []), ...byName];
  if (!match.length) return Promise.resolve([]);
  return prisma.hospital.findMany({
    where: { OR: [...match, { referenceVersions: { some: { OR: match } } }] },
    select: {
      id: true, referenceId: true, referenceBy: true,
      referenceVersions: {
        select: { effectiveFromMonth: true, referenceId: true, referenceBy: true },
        orderBy: { effectiveFromMonth: 'asc' },
      },
    },
  });
};

// Prisma `where` fragment: claims that count under `ref` ({ id?, name? }).
// Never matches direct-patient claims (they have no hospital).
const referenceClaimWhere = async (ref) => {
  const conditions = buildReferenceClaimConditions(await loadReferenceHospitals(ref), ref);
  return { isDirectPatient: false, OR: conditions.length ? conditions : [{ hospitalId: { in: [] } }] };
};

// Adds a where fragment to an existing Prisma where via AND (never clobbers
// an OR the caller already set, e.g. search).
const andWhere = (where, fragment) => {
  where.AND = [...(Array.isArray(where.AND) ? where.AND : where.AND ? [where.AND] : []), fragment];
  return where;
};

// Rewrites `claim.hospital.referenceBy` on each claim to the reference in
// effect for that claim's month, so lists / detail / exports show the
// reference the claim actually counts under. One query for all versions.
const applyEffectiveReferenceBy = async (claims) => {
  const list = (Array.isArray(claims) ? claims : [claims]).filter((c) => c?.hospital && c.hospitalId);
  if (!list.length) return claims;
  const versions = await prisma.hospitalReferenceVersion.findMany({
    where: { hospitalId: { in: [...new Set(list.map((c) => c.hospitalId))] } },
    select: { hospitalId: true, effectiveFromMonth: true, referenceId: true, referenceBy: true },
  });
  if (!versions.length) return claims;
  const byHospital = new Map();
  for (const v of versions) byHospital.set(v.hospitalId, [...(byHospital.get(v.hospitalId) || []), v]);
  for (const c of list) {
    const vs = byHospital.get(c.hospitalId);
    if (!vs) continue;
    const eff = effectiveReference({ referenceBy: c.hospital.referenceBy, referenceVersions: vs }, c.month);
    c.hospital = { ...c.hospital, referenceBy: eff.referenceBy };
  }
  return claims;
};

module.exports = {
  monthStartBound,
  refMatches,
  effectiveReference,
  buildReferenceClaimConditions,
  loadReferenceHospitals,
  referenceClaimWhere,
  andWhere,
  applyEffectiveReferenceBy,
};
