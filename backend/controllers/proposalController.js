const prisma = require('../config/prisma');
const { DEFAULT_PROPOSAL_TEMPLATE } = require('../utils/proposalDefaults');
const { buildProposalSchedule } = require('../utils/proposalRates');
const renderProposalPdf = require('../utils/renderProposalPdf');
const { getUserHospitalId } = require('../utils/hospitalScope');

const DEFAULTS_KEY = 'proposal_defaults';
const hospitalConfigKey = (hospitalId) => `proposal_hospital:${hospitalId}`;

const ensureInternalAccess = (req, res) => {
  if (getUserHospitalId(req.user) || req.user?.referenceId) {
    res.status(403).json({ message: 'Access denied for hospital or reference accounts' });
    return false;
  }
  return true;
};

const safeParseJson = (str, fallback = null) => {
  if (!str) return fallback;
  try {
    return JSON.parse(str);
  } catch {
    return fallback;
  }
};

const getProposalTemplate = async () => {
  const row = await prisma.siteSetting.findUnique({ where: { key: DEFAULTS_KEY } });
  const saved = safeParseJson(row?.value, {});
  return { ...DEFAULT_PROPOSAL_TEMPLATE, ...(saved || {}) };
};

exports.getDefaults = async (req, res) => {
  if (!ensureInternalAccess(req, res)) return;
  try {
    const [template, activeHospitals] = await Promise.all([
      getProposalTemplate(),
      prisma.hospital.findMany({
        where: { isActive: true },
        select: { id: true, name: true, city: true, state: true },
        orderBy: { name: 'asc' },
      }),
    ]);
    res.json({
      template,
      activeSystemHospitals: activeHospitals,
    });
  } catch (err) {
    res.status(500).json({ message: 'Failed to load proposal defaults', error: err.message });
  }
};

exports.updateDefaults = async (req, res) => {
  if (!ensureInternalAccess(req, res)) return;
  if (req.user?.role?.slug !== 'super_admin') {
    return res.status(403).json({ message: 'Only Super Admin can update global proposal defaults' });
  }
  try {
    const current = await getProposalTemplate();
    const allowedKeys = Object.keys(DEFAULT_PROPOSAL_TEMPLATE);
    const next = { ...current };
    for (const k of allowedKeys) {
      if (req.body[k] !== undefined) next[k] = req.body[k];
    }
    await prisma.siteSetting.upsert({
      where: { key: DEFAULTS_KEY },
      update: { value: JSON.stringify(next) },
      create: { key: DEFAULTS_KEY, value: JSON.stringify(next) },
    });
    res.json({ message: 'Proposal defaults saved', template: next });
  } catch (err) {
    res.status(500).json({ message: 'Failed to save proposal defaults', error: err.message });
  }
};

exports.getHospitalProposal = async (req, res) => {
  if (!ensureInternalAccess(req, res)) return;
  try {
    const { hospitalId } = req.params;
    const { rateVersionId = null, date = null } = req.query;

    const [hospital, template, savedRow] = await Promise.all([
      prisma.hospital.findUnique({
        where: { id: hospitalId },
        include: {
          rateVersions: {
            include: { billingServices: { include: { slabs: { orderBy: { order: 'asc' } } } } },
            orderBy: { effectiveFromMonth: 'asc' },
          },
          billingServices: { include: { slabs: { orderBy: { order: 'asc' } } } },
        },
      }),
      getProposalTemplate(),
      prisma.siteSetting.findUnique({ where: { key: hospitalConfigKey(hospitalId) } }),
    ]);

    if (!hospital) return res.status(404).json({ message: 'Hospital not found' });

    const savedConfig = safeParseJson(savedRow?.value, null);
    const appFee = savedConfig?.empanelmentApplicationFee ?? template.empanelmentApplicationFee;

    const schedule = buildProposalSchedule(hospital, {
      rateVersionId: rateVersionId || null,
      proposalDate: date || null,
      empanelmentApplicationFee: appFee,
    });

    const addressParts = [hospital.address, hospital.city, hospital.state, hospital.pincode]
      .map((s) => (s || '').trim())
      .filter(Boolean);

    res.json({
      hospital: {
        id: hospital.id,
        name: hospital.name,
        invoiceName: hospital.invoiceName,
        address: hospital.address,
        city: hospital.city,
        state: hospital.state,
        pincode: hospital.pincode,
        addressLine: addressParts.join(', '),
        phone: hospital.phone,
        email: hospital.email,
        rateVersions: (hospital.rateVersions || []).map((v) => ({
          id: v.id,
          effectiveFromMonth: v.effectiveFromMonth,
          note: v.note,
          serviceCount: (v.billingServices || []).filter((s) => s.isActive !== false).length,
        })),
      },
      resolvedRateVersionId: schedule.resolvedRateVersionId,
      activities: schedule.activities,
      hasEmpanelmentActivity: schedule.hasEmpanelmentActivity,
      hasTpaActivity: schedule.hasTpaActivity,
      savedConfig,
      template,
    });
  } catch (err) {
    res.status(500).json({ message: 'Failed to load hospital proposal', error: err.message });
  }
};

exports.saveHospitalProposal = async (req, res) => {
  if (!ensureInternalAccess(req, res)) return;
  try {
    const { hospitalId } = req.params;
    const exists = await prisma.hospital.findUnique({ where: { id: hospitalId }, select: { id: true } });
    if (!exists) return res.status(404).json({ message: 'Hospital not found' });

    const payload = {
      hospitalName: req.body.hospitalName || '',
      hospitalAddressLine: req.body.hospitalAddressLine || '',
      showHospitalAddress: Boolean(req.body.showHospitalAddress),
      empanelmentApplicationFee: Number(req.body.empanelmentApplicationFee ?? 100000),
      empanelmentPaymentDays: Number(req.body.empanelmentPaymentDays ?? 2),
      monthlyDueDay: Number(req.body.monthlyDueDay ?? 7),
      retractionChargePercent: Number(req.body.retractionChargePercent ?? 50),
      lateFeePercent: Number(req.body.lateFeePercent ?? 2),
      additionalPaymentNote: req.body.additionalPaymentNote || '',
      includeEmpanelmentTerms: req.body.includeEmpanelmentTerms,
      includeTpaTerms: req.body.includeTpaTerms,
      includeVentures: req.body.includeVentures !== false,
      ventures: Array.isArray(req.body.ventures) ? req.body.ventures : undefined,
      extraActivities: Array.isArray(req.body.extraActivities) ? req.body.extraActivities : undefined,
      customActivitiesOverride: Array.isArray(req.body.customActivitiesOverride) ? req.body.customActivitiesOverride : null,
      signatoryName: req.body.signatoryName || '',
      signatoryTitle: req.body.signatoryTitle || '',
      signatoryPhone: req.body.signatoryPhone || '',
      updatedAt: new Date().toISOString(),
    };

    await prisma.siteSetting.upsert({
      where: { key: hospitalConfigKey(hospitalId) },
      update: { value: JSON.stringify(payload) },
      create: { key: hospitalConfigKey(hospitalId), value: JSON.stringify(payload) },
    });

    res.json({ message: 'Hospital proposal settings saved', savedConfig: payload });
  } catch (err) {
    res.status(500).json({ message: 'Failed to save hospital proposal settings', error: err.message });
  }
};

exports.generateProposalPdf = async (req, res) => {
  if (!ensureInternalAccess(req, res)) return;
  try {
    const template = await getProposalTemplate();
    const body = req.body || {};

    let hospital = null;
    if (body.hospitalId) {
      hospital = await prisma.hospital.findUnique({
        where: { id: body.hospitalId },
        include: {
          rateVersions: {
            include: { billingServices: { include: { slabs: { orderBy: { order: 'asc' } } } } },
            orderBy: { effectiveFromMonth: 'asc' },
          },
          billingServices: { include: { slabs: { orderBy: { order: 'asc' } } } },
        },
      });
      if (!hospital) return res.status(404).json({ message: 'Hospital not found' });
    }

    const hospitalName = (body.hospitalName || hospital?.name || 'Hospital').trim();
    const addressParts = hospital
      ? [hospital.address, hospital.city, hospital.state, hospital.pincode].map((s) => (s || '').trim()).filter(Boolean)
      : [];

    const pdfPayload = {
      ...body,
      hospital,
      hospitalName,
      hospitalAddressLine: body.hospitalAddressLine || addressParts.join(', '),
      template: { ...template, ...(body.template || {}) },
    };

    const buf = await renderProposalPdf(pdfPayload);
    const safeName = hospitalName.replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_|_$/g, '') || 'Hospital';
    const disposition = req.query.download === '1' ? 'attachment' : 'inline';

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `${disposition}; filename="PROPOSAL_${safeName}.pdf"`);
    res.send(buf);
  } catch (err) {
    res.status(500).json({ message: 'Failed to generate proposal PDF', error: err.message });
  }
};
