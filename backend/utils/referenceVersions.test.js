// Standalone test for effective-dated hospital references.
// Run: node backend/utils/referenceVersions.test.js
const { effectiveReference, buildReferenceClaimConditions, monthStartBound, refMatches } = require('./referenceVersions');

let failures = 0;
const eq = (name, got, want) => {
  const ok = got === want;
  if (!ok) failures++;
  console.log(`${ok ? '✔' : '✘ FAIL'}  ${name}: got ${got}, want ${want}`);
};
const eqJson = (name, got, want) => eq(name, JSON.stringify(got), JSON.stringify(want));

const DEC = new Date('2026-12-01T00:00:00Z'); // stored effectiveFromMonth
const MAR = new Date('2027-03-01T00:00:00Z');
const hospital = {
  id: 'h1', referenceId: 'A', referenceBy: 'Ref A',
  referenceVersions: [
    { effectiveFromMonth: DEC, referenceId: 'B', referenceBy: 'Ref B' },
    { effectiveFromMonth: MAR, referenceId: 'A', referenceBy: 'Ref A' },
  ],
};

// ── effectiveReference ──
eq('no month → base', effectiveReference(hospital, null).referenceId, 'A');
eq('Nov 2026 (UTC 1st) → base A', effectiveReference(hospital, new Date('2026-11-01T00:00:00Z')).referenceId, 'A');
eq('Dec 2026 (UTC 1st) → B', effectiveReference(hospital, new Date('2026-12-01T00:00:00Z')).referenceId, 'B');
// Imported claims store month as IST midnight = prior UTC day 18:30.
eq('Dec 2026 (IST-midnight import) → B', effectiveReference(hospital, new Date('2026-11-30T18:30:00Z')).referenceId, 'B');
eq('Nov 2026 (IST-midnight import) → A', effectiveReference(hospital, new Date('2026-10-31T18:30:00Z')).referenceId, 'A');
eq('Feb 2027 → B', effectiveReference(hospital, new Date('2027-02-01T00:00:00Z')).referenceId, 'B');
eq('Mar 2027 → back to A', effectiveReference(hospital, new Date('2027-03-01T00:00:00Z')).referenceId, 'A');
eq('versions in any order', effectiveReference({ ...hospital, referenceVersions: [...hospital.referenceVersions].reverse() }, new Date('2027-01-01T00:00:00Z')).referenceId, 'B');
eq('no versions → base', effectiveReference({ referenceId: 'A', referenceBy: 'Ref A' }, DEC).referenceId, 'A');

// ── refMatches (id or case-insensitive name) ──
eq('match by id', refMatches({ referenceId: 'B' }, { id: 'B' }), true);
eq('match by name, any case', refMatches({ referenceBy: 'REF b ' }, { id: 'X', name: 'Ref B' }), true);
eq('blank name never matches', refMatches({ referenceBy: '' }, { name: '' }), false);

// ── monthStartBound sits between the two encodings of a month and the prior month ──
const bound = monthStartBound(DEC).getTime();
eq('Dec UTC-1st ≥ bound', new Date('2026-12-01T00:00:00Z').getTime() >= bound, true);
eq('Dec IST-midnight ≥ bound', new Date('2026-11-30T18:30:00Z').getTime() >= bound, true);
eq('Nov UTC-1st < bound', new Date('2026-11-01T00:00:00Z').getTime() < bound, true);

// ── buildReferenceClaimConditions ──
const plain = { id: 'h2', referenceId: 'B', referenceBy: 'Ref B', referenceVersions: [] };
const condsB = buildReferenceClaimConditions([hospital, plain], { id: 'B', name: 'Ref B' });
eqJson('B: plain hospital always + h1 Dec–Feb window', condsB, [
  { hospitalId: { in: ['h2'] } },
  { hospitalId: 'h1', month: { gte: monthStartBound(DEC), lt: monthStartBound(MAR) } },
]);
const condsA = buildReferenceClaimConditions([hospital], { id: 'A', name: 'Ref A' });
eqJson('A: h1 before Dec + from Mar', condsA, [
  { hospitalId: 'h1', month: { lt: monthStartBound(DEC) } },
  { hospitalId: 'h1', month: { gte: monthStartBound(MAR) } },
]);
eqJson('unrelated reference → no conditions', buildReferenceClaimConditions([hospital], { id: 'Z', name: 'Ref Z' }), []);

console.log(failures ? `\n${failures} FAILED` : '\nall passed');
process.exit(failures ? 1 : 0);
