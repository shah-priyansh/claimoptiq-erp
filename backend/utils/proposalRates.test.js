const assert = require('node:assert/strict');
const { test } = require('node:test');
const {
  formatIndianInt,
  formatIndianMoney,
  ordinalDay,
  formatProposalDate,
  formatSlabRange,
  buildProposalSchedule,
} = require('./proposalRates');

test('Indian number and ordinal formatting', () => {
  assert.equal(formatIndianInt(100000), '1,00,000');
  assert.equal(formatIndianInt(25000), '25,000');
  assert.equal(formatIndianMoney(1500), '1,500.00');
  assert.equal(ordinalDay(1), '1st');
  assert.equal(ordinalDay(2), '2nd');
  assert.equal(ordinalDay(3), '3rd');
  assert.equal(ordinalDay(7), '7th');
  assert.equal(ordinalDay(11), '11th');
  assert.equal(formatProposalDate('2026-07-07'), '07-07-2026');
  assert.equal(formatSlabRange(0, 50000), '00000 - 50,000');
  assert.equal(formatSlabRange(50001, 100000), '50,001 - 1,00,000');
  assert.equal(formatSlabRange(100001, 0), 'Above 1,00,001');
});

test('buildProposalSchedule maps hospital rate versions and billing services into PDF rows + slabs', () => {
  const hospital = {
    id: 'h1',
    name: 'Happy Vision Hospital',
    rateVersions: [
      {
        id: 'rv-base',
        effectiveFromMonth: null,
        billingServices: [
          {
            id: 's1',
            serviceName: 'GIC Empanelment with Insurance Company (Private / PSU Company)',
            billingType: 'fixed_onetime',
            fixedAmount: 25000,
            overLimitInsuranceWise: true,
            isActive: true,
          },
          {
            id: 's2',
            serviceName: 'NABH ACCREDITATION',
            billingType: 'fixed_onetime',
            fixedAmount: 120000,
            overLimitInsuranceWise: false,
            isActive: true,
          },
          {
            id: 's3',
            serviceName: 'TPA Desk',
            billingType: 'per_claim_slab',
            calculationBasis: 'hospital_final_bill',
            slabMode: 'both',
            slabIncrementRange: 50000,
            slabIncrementPrice: 500,
            isActive: true,
            slabs: [
              { rangeStart: 0, rangeEnd: 50000, price: 1500, order: 0 },
              { rangeStart: 50001, rangeEnd: 100000, price: 2000, order: 1 },
            ],
          },
        ],
      },
      {
        id: 'rv-2027',
        effectiveFromMonth: new Date('2027-01-01T00:00:00Z'),
        billingServices: [
          {
            id: 's4',
            serviceName: 'TPA Desk',
            billingType: 'fixed_monthly',
            fixedAmount: 35000,
            claimLimit: 30,
            overLimitBehavior: 'per_claim',
            overLimitPerClaimAmount: 1200,
            isActive: true,
          },
        ],
      },
    ],
  };

  // Base rate (date before 2027-01)
  const baseOut = buildProposalSchedule(hospital, {
    proposalDate: '2026-07-07',
    empanelmentApplicationFee: 100000,
  });
  assert.equal(baseOut.resolvedRateVersionId, 'rv-base');
  assert.equal(baseOut.activities.length, 3);
  assert.equal(baseOut.activities[0].rateText, 'Rs. 25,000/- (Per Company).');
  assert.equal(baseOut.activities[0].rateSubText, '*Rs. 1,00,000/- one time application charges extra.');
  assert.equal(baseOut.activities[1].subtitle, '(Excluding NABH Certificate fees and Physical/ Virtual audit fees.)');
  assert.equal(baseOut.activities[1].rateText, '1,20,000/-');
  assert.equal(baseOut.activities[2].rateText, '(Per File) as per below.');
  assert.equal(baseOut.slabTables.length, 1);
  assert.equal(baseOut.slabTables[0].basisHeader, 'HOSPITAL BILLING AMT. (RS.)');
  assert.equal(baseOut.slabTables[0].rows.length, 2);
  assert.equal(
    baseOut.slabTables[0].incrementalNote,
    'For every addition of 50,000/-, an automatic addition of 500/- will be made after reaching 1,00,000/-.'
  );

  // Explicit dated rate version
  const futureOut = buildProposalSchedule(hospital, {
    rateVersionId: 'rv-2027',
    empanelmentApplicationFee: 0,
  });
  assert.equal(futureOut.resolvedRateVersionId, 'rv-2027');
  assert.equal(futureOut.activities.length, 1);
  assert.equal(futureOut.activities[0].rateText, 'Rs. 35,000/- Per Month');
  assert.equal(futureOut.activities[0].rateSubText, 'Up to 30 claims/month. Beyond limit: Rs. 1,200/- (Per Claim).');
  assert.equal(futureOut.slabTables.length, 0);
});
