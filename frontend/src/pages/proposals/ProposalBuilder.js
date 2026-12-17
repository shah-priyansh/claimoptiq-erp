import React, { useState, useEffect, useCallback, useMemo } from 'react';
import ReactDOM from 'react-dom';
import { useParams, useSearchParams, useNavigate } from 'react-router-dom';
import { toast } from 'react-toastify';
import {
  HiOutlineDocumentDownload,
  HiOutlineEye,
  HiOutlinePlus,
  HiOutlineTrash,
  HiOutlineRefresh,
  HiOutlineSave,
  HiOutlineCog,
  HiOutlineOfficeBuilding,
  HiOutlineArrowLeft,
  HiOutlineX,
  HiOutlineExternalLink,
} from 'react-icons/hi';
import {
  getHospitalsAPI,
  getProposalDefaultsAPI,
  updateProposalDefaultsAPI,
  getHospitalProposalAPI,
  saveHospitalProposalAPI,
  generateProposalPdfAPI,
} from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import SearchableSelect from '../../components/ui/SearchableSelect';
import AmountInput from '../../components/AmountInput';
import Loader from '../../components/ui/Loader';
import {
  BILLING_TYPE_OPTIONS,
  CALC_BASIS_OPTIONS,
  OVER_LIMIT_OPTIONS,
  PRESET_ACTIVITIES,
  computeActivityPreview,
  formatIndianInt,
  ordinalDay,
} from './proposalUtils';

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const formatMonthChip = (effectiveFromMonth) => {
  if (!effectiveFromMonth) return 'Current rate (base)';
  const m = String(effectiveFromMonth).match(/^(\d{4})-(\d{2})/);
  if (!m) return 'Rate change';
  return `From ${MONTH_NAMES[parseInt(m[2], 10) - 1] || m[2]} ${m[1]}`;
};

const todayYmd = () => {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

const formatDisplayDate = (ymd) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(ymd || '');
  return m ? `${m[3]}-${m[2]}-${m[1]}` : ymd || '-';
};

const ProposalBuilder = () => {
  const { id: routeHospitalId } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const { roleSlug } = useAuth();
  const isSuperAdmin = roleSlug === 'super_admin';

  const initialHospitalId = routeHospitalId || searchParams.get('hospitalId') || '';

  const [loading, setLoading] = useState(true);
  const [hospitalLoading, setHospitalLoading] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [savingHospital, setSavingHospital] = useState(false);
  const [savingDefaults, setSavingDefaults] = useState(false);

  const [hospitals, setHospitals] = useState([]);
  const [selectedHospitalId, setSelectedHospitalId] = useState(initialHospitalId);
  const [hospitalMeta, setHospitalMeta] = useState(null);
  const [selectedRateVersionId, setSelectedRateVersionId] = useState('');
  const [activeSystemHospitals, setActiveSystemHospitals] = useState([]);
  const [templateDefaults, setTemplateDefaults] = useState(null);

  // Proposal state
  const [proposalDate, setProposalDate] = useState(todayYmd);
  const [hospitalName, setHospitalName] = useState('');
  const [hospitalAddressLine, setHospitalAddressLine] = useState('');
  const [showHospitalAddress, setShowHospitalAddress] = useState(false);
  const [activities, setActivities] = useState([
    PRESET_ACTIVITIES.gic(),
    PRESET_ACTIVITIES.nabh(),
    PRESET_ACTIVITIES.tpa(),
  ]);
  const [empanelmentApplicationFee, setEmpanelmentApplicationFee] = useState(100000);
  const [empanelmentPaymentDays, setEmpanelmentPaymentDays] = useState(2);
  const [monthlyDueDay, setMonthlyDueDay] = useState(7);
  const [retractionChargePercent, setRetractionChargePercent] = useState(50);
  const [lateFeePercent, setLateFeePercent] = useState(2);
  const [additionalPaymentNote, setAdditionalPaymentNote] = useState('');
  const [includeEmpanelmentTerms, setIncludeEmpanelmentTerms] = useState(true);
  const [includeTpaTerms, setIncludeTpaTerms] = useState(true);

  const [includeVentures, setIncludeVentures] = useState(true);
  const [venturesText, setVenturesText] = useState('');
  const [venturesExpanded, setVenturesExpanded] = useState(false);

  const [signatoryName, setSignatoryName] = useState('Mr. Fenil Panwala');
  const [signatoryTitle, setSignatoryTitle] = useState('Founder & CEO');
  const [signatoryCompany, setSignatoryCompany] = useState('First Care Consultancy');
  const [signatoryPhone, setSignatoryPhone] = useState('+91 93764 67973');

  // Modals
  const [previewPdfUrl, setPreviewPdfUrl] = useState('');
  const [defaultsModalOpen, setDefaultsModalOpen] = useState(false);
  const [defaultsDraft, setDefaultsDraft] = useState(null);

  // Clean up blob preview URL on unmount / change
  useEffect(() => {
    return () => {
      if (previewPdfUrl) URL.revokeObjectURL(previewPdfUrl);
    };
  }, [previewPdfUrl]);

  const applyDefaultsToForm = useCallback((tpl) => {
    if (!tpl) return;
    setEmpanelmentApplicationFee(tpl.empanelmentApplicationFee ?? 100000);
    setEmpanelmentPaymentDays(tpl.empanelmentPaymentDays ?? 2);
    setMonthlyDueDay(tpl.monthlyDueDay ?? 7);
    setRetractionChargePercent(tpl.retractionChargePercent ?? 50);
    setLateFeePercent(tpl.lateFeePercent ?? 2);
    setVenturesText((tpl.ventures || []).join('\n'));
    setSignatoryName(tpl.signatoryName || 'Mr. Fenil Panwala');
    setSignatoryTitle(tpl.signatoryTitle || 'Founder & CEO');
    setSignatoryCompany(tpl.signatoryCompany || 'First Care Consultancy');
    setSignatoryPhone(tpl.signatoryPhone || '+91 93764 67973');
  }, []);

  const loadHospitalData = useCallback(async (hospId, rateVersionId = '', dateOverride = null) => {
    if (!hospId) {
      setHospitalMeta(null);
      setSelectedRateVersionId('');
      return;
    }
    setHospitalLoading(true);
    try {
      const params = {};
      if (rateVersionId) params.rateVersionId = rateVersionId;
      if (dateOverride) params.date = dateOverride;
      const { data } = await getHospitalProposalAPI(hospId, params);
      const { hospital, resolvedRateVersionId, activities: liveActs, savedConfig, template } = data;

      setHospitalMeta(hospital);
      setSelectedRateVersionId(resolvedRateVersionId || '');

      const tpl = template || templateDefaults || {};
      setHospitalName(savedConfig?.hospitalName || hospital.name || '');
      setHospitalAddressLine(savedConfig?.hospitalAddressLine || hospital.addressLine || '');
      setShowHospitalAddress(Boolean(savedConfig?.showHospitalAddress));

      setEmpanelmentApplicationFee(
        savedConfig?.empanelmentApplicationFee !== undefined
          ? savedConfig.empanelmentApplicationFee
          : (tpl.empanelmentApplicationFee ?? 100000)
      );
      setEmpanelmentPaymentDays(savedConfig?.empanelmentPaymentDays ?? tpl.empanelmentPaymentDays ?? 2);
      setMonthlyDueDay(savedConfig?.monthlyDueDay ?? tpl.monthlyDueDay ?? 7);
      setRetractionChargePercent(savedConfig?.retractionChargePercent ?? tpl.retractionChargePercent ?? 50);
      setLateFeePercent(savedConfig?.lateFeePercent ?? tpl.lateFeePercent ?? 2);
      setAdditionalPaymentNote(savedConfig?.additionalPaymentNote || '');

      // Always populate from the hospital's live billing services for the chosen
      // rate version (plus any saved extra activities), so hospital rate changes
      // always flow into the proposal automatically.
      const baseActs = Array.isArray(liveActs) ? liveActs : [];
      const extraActs = Array.isArray(savedConfig?.extraActivities) ? savedConfig.extraActivities : [];
      const mergedActs = [...baseActs, ...extraActs];
      setActivities(mergedActs);

      const hasEmp = mergedActs.some((a) => a.isEmpanelment || /empanel|gic|cashless tie/i.test(a.serviceName || ''));
      const hasTpa = mergedActs.some((a) => /tpa/i.test(a.serviceName || '') || a.billingType === 'per_claim_slab' || a.billingType === 'fixed_monthly');
      setIncludeEmpanelmentTerms(
        savedConfig?.includeEmpanelmentTerms !== undefined ? Boolean(savedConfig.includeEmpanelmentTerms) : hasEmp
      );
      setIncludeTpaTerms(
        savedConfig?.includeTpaTerms !== undefined ? Boolean(savedConfig.includeTpaTerms) : (hasTpa || mergedActs.length === 0)
      );

      setIncludeVentures(savedConfig?.includeVentures !== undefined ? Boolean(savedConfig.includeVentures) : true);
      if (Array.isArray(savedConfig?.ventures)) {
        setVenturesText(savedConfig.ventures.join('\n'));
      } else {
        setVenturesText((tpl.ventures || []).join('\n'));
      }

      setSignatoryName(savedConfig?.signatoryName || tpl.signatoryName || 'Mr. Fenil Panwala');
      setSignatoryTitle(savedConfig?.signatoryTitle || tpl.signatoryTitle || 'Founder & CEO');
      setSignatoryCompany(tpl.signatoryCompany || 'First Care Consultancy');
      setSignatoryPhone(savedConfig?.signatoryPhone || tpl.signatoryPhone || '+91 93764 67973');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to load hospital rates');
    } finally {
      setHospitalLoading(false);
    }
  }, [templateDefaults]);

  useEffect(() => {
    let active = true;
    Promise.all([
      getHospitalsAPI({ all: 'true', active: 'true' }),
      getProposalDefaultsAPI(),
    ])
      .then(([hospRes, defRes]) => {
        if (!active) return;
        const hospList = Array.isArray(hospRes.data) ? hospRes.data : (hospRes.data?.hospitals || []);
        setHospitals(hospList);
        const tpl = defRes.data?.template || {};
        setTemplateDefaults(tpl);
        setActiveSystemHospitals(defRes.data?.activeSystemHospitals || []);
        applyDefaultsToForm(tpl);
        if (initialHospitalId) {
          loadHospitalData(initialHospitalId, '', proposalDate);
        }
      })
      .catch(() => {
        toast.error('Failed to initialize Proposal Builder');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSelectHospital = (hospId) => {
    setSelectedHospitalId(hospId || '');
    if (!routeHospitalId) {
      if (hospId) setSearchParams({ hospitalId: hospId });
      else setSearchParams({});
    }
    if (hospId) {
      loadHospitalData(hospId, '', proposalDate);
    } else {
      setHospitalMeta(null);
      setSelectedRateVersionId('');
      setHospitalName('');
      setHospitalAddressLine('');
      setShowHospitalAddress(false);
      setActivities([PRESET_ACTIVITIES.gic(), PRESET_ACTIVITIES.nabh(), PRESET_ACTIVITIES.tpa()]);
      setIncludeEmpanelmentTerms(true);
      setIncludeTpaTerms(true);
      if (templateDefaults) applyDefaultsToForm(templateDefaults);
    }
  };

  const handleRateVersionChange = (rvId) => {
    setSelectedRateVersionId(rvId);
    if (selectedHospitalId) {
      loadHospitalData(selectedHospitalId, rvId, proposalDate);
    }
  };

  const handleResetToHospitalRates = () => {
    if (!selectedHospitalId) return;
    loadHospitalData(selectedHospitalId, selectedRateVersionId, proposalDate);
    toast.info('Synced latest rates from hospital master');
  };

  // Activity editing helpers
  const addActivity = (presetKey) => {
    const item = PRESET_ACTIVITIES[presetKey] ? PRESET_ACTIVITIES[presetKey]() : PRESET_ACTIVITIES.custom();
    setActivities((prev) => [...prev, item]);
    if (presetKey === 'gic') setIncludeEmpanelmentTerms(true);
    if (presetKey === 'tpa') setIncludeTpaTerms(true);
  };

  const removeActivity = (idx) => {
    setActivities((prev) => prev.filter((_, i) => i !== idx));
  };

  const updateActivity = (idx, patch) => {
    setActivities((prev) => prev.map((a, i) => (i === idx ? { ...a, ...patch } : a)));
  };

  const addSlab = (actIdx) => {
    setActivities((prev) => prev.map((a, i) => {
      if (i !== actIdx) return a;
      const slabs = a.slabs || [];
      const lastEnd = slabs.length ? (Number(slabs[slabs.length - 1].rangeEnd) || 0) : 0;
      const nextStart = lastEnd > 0 ? lastEnd + 1 : 0;
      const nextEnd = nextStart === 0 ? 50000 : nextStart + 49999;
      return { ...a, slabs: [...slabs, { rangeStart: nextStart, rangeEnd: nextEnd, price: 2000 }] };
    }));
  };

  const updateSlab = (actIdx, slabIdx, field, val) => {
    setActivities((prev) => prev.map((a, i) => {
      if (i !== actIdx) return a;
      const slabs = (a.slabs || []).map((s, si) => (si === slabIdx ? { ...s, [field]: val } : s));
      return { ...a, slabs };
    }));
  };

  const removeSlab = (actIdx, slabIdx) => {
    setActivities((prev) => prev.map((a, i) => {
      if (i !== actIdx) return a;
      return { ...a, slabs: (a.slabs || []).filter((_, si) => si !== slabIdx) };
    }));
  };

  const venturesList = useMemo(
    () => venturesText.split('\n').map((s) => s.trim()).filter(Boolean),
    [venturesText]
  );

  const buildPayload = () => ({
    hospitalId: selectedHospitalId || undefined,
    rateVersionId: selectedRateVersionId || undefined,
    proposalDate,
    hospitalName: hospitalName.trim() || 'HOSPITAL NAME',
    hospitalAddressLine: hospitalAddressLine.trim(),
    showHospitalAddress,
    activities,
    empanelmentApplicationFee: Number(empanelmentApplicationFee) || 0,
    empanelmentPaymentDays: Number(empanelmentPaymentDays) || 2,
    monthlyDueDay: Number(monthlyDueDay) || 7,
    retractionChargePercent: Number(retractionChargePercent) || 50,
    lateFeePercent: Number(lateFeePercent) || 2,
    additionalPaymentNote: additionalPaymentNote.trim(),
    includeEmpanelmentTerms,
    includeTpaTerms,
    includeVentures,
    ventures: venturesList,
    signatoryName: signatoryName.trim(),
    signatoryTitle: signatoryTitle.trim(),
    signatoryCompany: signatoryCompany.trim(),
    signatoryPhone: signatoryPhone.trim(),
  });

  const handleSaveHospitalConfig = async () => {
    if (!selectedHospitalId) return;
    setSavingHospital(true);
    try {
      // Split activities that did not come directly from hospital master (`!a.id`)
      // as `extraActivities` so live hospital rates continue to auto-update while
      // proposal-only rows (like GIC Empanelment / NABH if not in billing master) persist.
      const extraActivities = activities.filter((a) => !a.id);
      await saveHospitalProposalAPI(selectedHospitalId, {
        ...buildPayload(),
        extraActivities,
      });
      toast.success('Proposal preferences saved for this hospital');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to save hospital proposal settings');
    } finally {
      setSavingHospital(false);
    }
  };

  const handlePreviewPdf = async () => {
    if (!hospitalName.trim()) {
      toast.error('Enter a Hospital Name before generating the proposal');
      return;
    }
    setGenerating(true);
    try {
      const { data } = await generateProposalPdfAPI(buildPayload(), false);
      if (previewPdfUrl) URL.revokeObjectURL(previewPdfUrl);
      const url = URL.createObjectURL(data);
      setPreviewPdfUrl(url);
    } catch (err) {
      toast.error('Failed to generate proposal PDF');
    } finally {
      setGenerating(false);
    }
  };

  const handleDownloadPdf = async () => {
    if (!hospitalName.trim()) {
      toast.error('Enter a Hospital Name before downloading the proposal');
      return;
    }
    setGenerating(true);
    try {
      const { data } = await generateProposalPdfAPI(buildPayload(), true);
      const url = URL.createObjectURL(data);
      const a = document.createElement('a');
      const safeName = (hospitalName.trim() || 'Hospital').replace(/[^a-zA-Z0-9]+/g, '_');
      a.href = url;
      a.download = `PROPOSAL_${safeName}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      toast.success('Proposal PDF downloaded');
    } catch {
      toast.error('Failed to download proposal PDF');
    } finally {
      setGenerating(false);
    }
  };

  const applyVenturesSource = (mode) => {
    const defaultList = templateDefaults?.ventures || [];
    const sysList = activeSystemHospitals.map((h) => h.city ? `${h.name} (${h.city})` : h.name);
    if (mode === 'default') {
      setVenturesText(defaultList.join('\n'));
    } else if (mode === 'system') {
      if (!sysList.length) return toast.info('No active hospitals found in system');
      setVenturesText(sysList.join('\n'));
    } else if (mode === 'merge') {
      const seen = new Set(defaultList.map((x) => x.toLowerCase()));
      const merged = [...defaultList];
      activeSystemHospitals.forEach((h) => {
        if (!seen.has((h.name || '').toLowerCase())) {
          seen.add((h.name || '').toLowerCase());
          merged.push(h.city ? `${h.name} (${h.city})` : h.name);
        }
      });
      setVenturesText(merged.join('\n'));
    }
  };

  const openDefaultsModal = () => {
    setDefaultsDraft({ ...(templateDefaults || {}) });
    setDefaultsModalOpen(true);
  };

  const saveGlobalDefaults = async () => {
    if (!defaultsDraft) return;
    setSavingDefaults(true);
    try {
      const { data } = await updateProposalDefaultsAPI(defaultsDraft);
      setTemplateDefaults(data.template);
      setDefaultsModalOpen(false);
      toast.success('Global proposal template defaults saved');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to save template defaults');
    } finally {
      setSavingDefaults(false);
    }
  };

  const previewItems = useMemo(
    () => activities.map((act) => ({ act, preview: computeActivityPreview(act, empanelmentApplicationFee) })),
    [activities, empanelmentApplicationFee]
  );
  const previewSlabTables = useMemo(
    () => previewItems.map((p) => p.preview.slabTable).filter(Boolean),
    [previewItems]
  );

  if (loading) return <Loader label="Loading Proposal Builder…" className="py-20" />;

  const inputCls = 'w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-primary-500 focus:border-primary-500 bg-white';

  return (
    <div className="space-y-6">
      {/* Top Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-center gap-3">
          {routeHospitalId && (
            <button
              type="button"
              onClick={() => navigate('/hospitals')}
              className="p-2 rounded-lg border border-gray-200 bg-white text-gray-600 hover:bg-gray-50"
              title="Back to Hospitals"
            >
              <HiOutlineArrowLeft className="w-4 h-4" />
            </button>
          )}
          <div>
            <h1 className="text-xl font-bold text-gray-900">Hospital Proposal Generator</h1>
            <p className="text-xs text-gray-500 mt-0.5">
              Select a hospital to auto-load its rates, slabs, and payment terms into the 7-page First Care Consultancy proposal PDF.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {isSuperAdmin && (
            <button
              type="button"
              onClick={openDefaultsModal}
              className="inline-flex items-center gap-1.5 px-3 py-2 bg-white border border-gray-300 text-gray-700 hover:bg-gray-50 rounded-lg text-sm font-medium"
            >
              <HiOutlineCog className="w-4 h-4" /> Template Defaults
            </button>
          )}
          {selectedHospitalId && (
            <button
              type="button"
              onClick={handleSaveHospitalConfig}
              disabled={savingHospital}
              className="inline-flex items-center gap-1.5 px-3 py-2 bg-white border border-primary-300 text-primary-700 hover:bg-primary-50 rounded-lg text-sm font-medium disabled:opacity-50"
            >
              <HiOutlineSave className="w-4 h-4" /> {savingHospital ? 'Saving…' : 'Save for Hospital'}
            </button>
          )}
          <button
            type="button"
            onClick={handlePreviewPdf}
            disabled={generating}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-white border border-primary-600 text-primary-700 hover:bg-primary-50 rounded-lg text-sm font-medium disabled:opacity-50"
          >
            <HiOutlineEye className="w-4 h-4" /> {generating ? 'Generating…' : 'Preview PDF'}
          </button>
          <button
            type="button"
            onClick={handleDownloadPdf}
            disabled={generating}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-primary-600 hover:bg-primary-700 text-white rounded-lg text-sm font-medium disabled:opacity-50"
          >
            <HiOutlineDocumentDownload className="w-4 h-4" /> Download PDF
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left/Main Form Column */}
        <div className="xl:col-span-7 space-y-5">

          {/* 1. Hospital & Header */}
          <div className="bg-white rounded-xl border border-gray-200 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <HiOutlineOfficeBuilding className="w-5 h-5 text-primary-600" />
                <h2 className="text-base font-semibold text-gray-800">Hospital &amp; Proposal Header</h2>
              </div>
              {selectedHospitalId && (
                <button
                  type="button"
                  onClick={handleResetToHospitalRates}
                  disabled={hospitalLoading}
                  className="inline-flex items-center gap-1 text-xs font-medium text-primary-600 hover:text-primary-700"
                >
                  <HiOutlineRefresh className={`w-3.5 h-3.5 ${hospitalLoading ? 'animate-spin' : ''}`} />
                  Sync Hospital Rates
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Select Hospital (auto-loads rates)</label>
                <SearchableSelect
                  value={selectedHospitalId}
                  onChange={handleSelectHospital}
                  placeholder="— Custom / Prospective Hospital —"
                  searchPlaceholder="Search hospital..."
                  noneLabel="— Custom / Prospective Hospital —"
                  allowClear
                  options={hospitals.map((h) => ({ value: h._id || h.id, label: h.name }))}
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Proposal Date</label>
                <input
                  type="date"
                  value={proposalDate}
                  onChange={(e) => setProposalDate(e.target.value)}
                  className={inputCls}
                />
              </div>

              {hospitalMeta?.rateVersions?.length > 0 && (
                <div className="md:col-span-2">
                  <label className="block text-xs font-medium text-gray-600 mb-1.5">Hospital Rate Version</label>
                  <div className="flex flex-wrap gap-2">
                    {hospitalMeta.rateVersions.map((rv) => (
                      <button
                        key={rv.id}
                        type="button"
                        onClick={() => handleRateVersionChange(rv.id)}
                        className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
                          selectedRateVersionId === rv.id
                            ? 'bg-primary-600 text-white border-primary-600'
                            : 'bg-white text-gray-600 border-gray-300 hover:bg-gray-50'
                        }`}
                      >
                        {formatMonthChip(rv.effectiveFromMonth)} ({rv.serviceCount} svc{rv.serviceCount === 1 ? '' : 's'})
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-gray-600 mb-1">
                  Proposal Addressed To (&ldquo;To, …&rdquo;) *
                </label>
                <input
                  value={hospitalName}
                  onChange={(e) => setHospitalName(e.target.value)}
                  placeholder="e.g. HAPPY VISION HOSPITAL"
                  className={inputCls}
                />
              </div>

              <div className="md:col-span-2 flex flex-col gap-2">
                <label className="inline-flex items-center gap-2 text-xs font-medium text-gray-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showHospitalAddress}
                    onChange={(e) => setShowHospitalAddress(e.target.checked)}
                    className="w-4 h-4 rounded text-primary-600 border-gray-300"
                  />
                  Show hospital address below recipient name
                </label>
                {showHospitalAddress && (
                  <input
                    value={hospitalAddressLine}
                    onChange={(e) => setHospitalAddressLine(e.target.value)}
                    placeholder="Hospital address, city, state"
                    className={inputCls}
                  />
                )}
              </div>
            </div>
          </div>

          {/* 2. Schedule of Project Activities (Rates) */}
          <div className="bg-white rounded-xl border border-gray-200 p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-gray-800">Schedule of Project Activities</h2>
                <p className="text-xs text-gray-400">
                  Loaded from the hospital&apos;s billing services. Edit or add activities below as needed for this proposal.
                </p>
              </div>
            </div>

            {/* Quick add buttons */}
            <div className="flex flex-wrap gap-2 pb-2 border-b border-gray-100">
              <button type="button" onClick={() => addActivity('gic')}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-primary-200 text-primary-700 hover:bg-primary-50">
                <HiOutlinePlus className="w-3.5 h-3.5" /> GIC Empanelment
              </button>
              <button type="button" onClick={() => addActivity('nabh')}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-primary-200 text-primary-700 hover:bg-primary-50">
                <HiOutlinePlus className="w-3.5 h-3.5" /> NABH Accreditation
              </button>
              <button type="button" onClick={() => addActivity('tpa')}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-primary-200 text-primary-700 hover:bg-primary-50">
                <HiOutlinePlus className="w-3.5 h-3.5" /> TPA Desk (Slabs)
              </button>
              <button type="button" onClick={() => addActivity('custom')}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-gray-200 text-gray-700 hover:bg-gray-50">
                <HiOutlinePlus className="w-3.5 h-3.5" /> Custom Activity
              </button>
            </div>

            {hospitalLoading ? (
              <Loader label="Loading hospital rates…" className="py-8" />
            ) : activities.length === 0 ? (
              <div className="border-2 border-dashed border-gray-200 rounded-xl py-8 text-center text-sm text-gray-400">
                This hospital has no active billing services yet. Use the quick-add buttons above to add proposal activities.
              </div>
            ) : (
              <div className="space-y-4">
                {activities.map((act, idx) => {
                  const preview = computeActivityPreview(act, empanelmentApplicationFee);
                  const showSlabs = act.billingType === 'per_claim_slab' ||
                    (act.billingType === 'fixed_monthly' && act.overLimitBehavior === 'per_claim_slab');
                  return (
                    <div key={idx} className="border border-gray-200 rounded-xl overflow-hidden">
                      <div className="flex items-center justify-between px-4 py-2.5 bg-gray-50 border-b border-gray-200">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="w-6 h-6 rounded-full bg-primary-600 text-white text-xs font-bold flex items-center justify-center flex-shrink-0">
                            {idx + 1}
                          </span>
                          <span className="text-sm font-semibold text-gray-800 truncate">
                            {act.serviceName || `Activity #${idx + 1}`}
                          </span>
                          {act.id ? (
                            <span className="text-[10px] px-2 py-0.5 rounded-full bg-green-50 text-green-700 border border-green-200 font-medium flex-shrink-0">
                              From Hospital Master
                            </span>
                          ) : (
                            <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200 font-medium flex-shrink-0">
                              Proposal Custom
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => removeActivity(idx)}
                          className="p-1 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-lg"
                          title="Remove activity"
                        >
                          <HiOutlineTrash className="w-4 h-4" />
                        </button>
                      </div>

                      <div className="p-4 space-y-3">
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                          <div className="md:col-span-2">
                            <label className="block text-xs font-medium text-gray-500 mb-1">Project Activity Name</label>
                            <input
                              value={act.serviceName || ''}
                              onChange={(e) => updateActivity(idx, { serviceName: e.target.value })}
                              placeholder="e.g. TPA Desk / GIC Empanelment"
                              className={inputCls}
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-medium text-gray-500 mb-1">Billing Type</label>
                            <SearchableSelect
                              options={BILLING_TYPE_OPTIONS}
                              value={act.billingType}
                              onChange={(val) => updateActivity(idx, { billingType: val })}
                            />
                          </div>
                          <div className="md:col-span-3">
                            <label className="block text-xs font-medium text-gray-500 mb-1">
                              Activity Subtitle <span className="text-gray-400 font-normal">(optional — printed below activity name)</span>
                            </label>
                            <input
                              value={act.subtitle || ''}
                              onChange={(e) => updateActivity(idx, { subtitle: e.target.value, _customSubtitleCleared: e.target.value === '' })}
                              placeholder="e.g. (Excluding NABH Certificate fees and Physical/ Virtual audit fees.)"
                              className={inputCls}
                            />
                          </div>

                          {/* Fixed One-Time */}
                          {act.billingType === 'fixed_onetime' && (
                            <>
                              <div>
                                <label className="block text-xs font-medium text-gray-500 mb-1">
                                  {act.overLimitInsuranceWise ? 'Per Company Rate (Rs)' : 'Fixed Amount (Rs)'}
                                </label>
                                <AmountInput
                                  value={act.fixedAmount}
                                  onChange={(v) => updateActivity(idx, { fixedAmount: v })}
                                  className={inputCls}
                                />
                              </div>
                              <div className="flex items-center gap-4 pt-5 md:col-span-2 flex-wrap">
                                <label className="inline-flex items-center gap-2 text-xs font-medium text-gray-700 cursor-pointer">
                                  <input
                                    type="checkbox"
                                    checked={Boolean(act.overLimitInsuranceWise)}
                                    onChange={(e) => updateActivity(idx, { overLimitInsuranceWise: e.target.checked })}
                                    className="w-4 h-4 rounded text-primary-600 border-gray-300"
                                  />
                                  Per Company (Insurance Wise)
                                </label>
                                {act.overLimitInsuranceWise && (
                                  <label className="inline-flex items-center gap-2 text-xs font-medium text-gray-700 cursor-pointer">
                                    <input
                                      type="checkbox"
                                      checked={act.includeApplicationFeeNote !== false && (act.isEmpanelment || /empanel|gic|cashless/i.test(act.serviceName || ''))}
                                      onChange={(e) => updateActivity(idx, { includeApplicationFeeNote: e.target.checked, isEmpanelment: e.target.checked })}
                                      className="w-4 h-4 rounded text-primary-600 border-gray-300"
                                    />
                                    Show Application Fee Note (*extra)
                                  </label>
                                )}
                              </div>
                            </>
                          )}

                          {/* Fixed Monthly */}
                          {act.billingType === 'fixed_monthly' && (
                            <>
                              <div>
                                <label className="block text-xs font-medium text-gray-500 mb-1">Monthly Amount (Rs)</label>
                                <AmountInput
                                  value={act.fixedAmount}
                                  onChange={(v) => updateActivity(idx, { fixedAmount: v })}
                                  className={inputCls}
                                />
                              </div>
                              <div>
                                <label className="block text-xs font-medium text-gray-500 mb-1">Claim Limit (0 = ∞)</label>
                                <AmountInput
                                  value={act.claimLimit}
                                  onChange={(v) => updateActivity(idx, { claimLimit: v })}
                                  className={inputCls}
                                />
                              </div>
                              <div>
                                <label className="block text-xs font-medium text-gray-500 mb-1">When Exceeded</label>
                                <SearchableSelect
                                  options={OVER_LIMIT_OPTIONS}
                                  value={act.overLimitBehavior || 'per_claim'}
                                  onChange={(val) => updateActivity(idx, { overLimitBehavior: val })}
                                />
                              </div>
                              {act.claimLimit > 0 && act.overLimitBehavior === 'per_claim' && (
                                <div>
                                  <label className="block text-xs font-medium text-gray-500 mb-1">Beyond Limit Per Claim (Rs)</label>
                                  <AmountInput
                                    value={act.overLimitPerClaimAmount}
                                    onChange={(v) => updateActivity(idx, { overLimitPerClaimAmount: v })}
                                    className={inputCls}
                                  />
                                </div>
                              )}
                              {act.claimLimit > 0 && act.overLimitBehavior === 'percentage' && (
                                <>
                                  <div>
                                    <label className="block text-xs font-medium text-gray-500 mb-1">Calc Basis</label>
                                    <SearchableSelect
                                      options={CALC_BASIS_OPTIONS}
                                      value={act.calculationBasis || 'hospital_final_bill'}
                                      onChange={(val) => updateActivity(idx, { calculationBasis: val })}
                                    />
                                  </div>
                                  <div>
                                    <label className="block text-xs font-medium text-gray-500 mb-1">Rate (%)</label>
                                    <input
                                      type="number"
                                      step="0.01"
                                      value={act.percentageRate || 0}
                                      onChange={(e) => updateActivity(idx, { percentageRate: Number(e.target.value) })}
                                      className={inputCls}
                                    />
                                  </div>
                                </>
                              )}
                            </>
                          )}

                          {/* Percentage */}
                          {act.billingType === 'percentage' && (
                            <>
                              <div>
                                <label className="block text-xs font-medium text-gray-500 mb-1">Calc Basis</label>
                                <SearchableSelect
                                  options={CALC_BASIS_OPTIONS}
                                  value={act.calculationBasis || 'hospital_final_bill'}
                                  onChange={(val) => updateActivity(idx, { calculationBasis: val })}
                                />
                              </div>
                              <div>
                                <label className="block text-xs font-medium text-gray-500 mb-1">Rate (%)</label>
                                <input
                                  type="number"
                                  step="0.01"
                                  value={act.percentageRate || 0}
                                  onChange={(e) => updateActivity(idx, { percentageRate: Number(e.target.value) })}
                                  className={inputCls}
                                />
                              </div>
                            </>
                          )}

                          {/* Per Claim Slab calc basis */}
                          {showSlabs && (
                            <div>
                              <label className="block text-xs font-medium text-gray-500 mb-1">Slab Calc Basis</label>
                              <SearchableSelect
                                options={CALC_BASIS_OPTIONS}
                                value={act.calculationBasis || 'hospital_final_bill'}
                                onChange={(val) => updateActivity(idx, { calculationBasis: val })}
                              />
                            </div>
                          )}
                        </div>

                        {/* Slab Editor */}
                        {showSlabs && (
                          <div className="bg-gray-50 border border-gray-200 rounded-xl p-3 space-y-3">
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-semibold text-gray-600 uppercase">Slab Tiers</span>
                              <div className="flex items-center gap-2">
                                <div className="flex rounded-lg border border-gray-200 overflow-hidden text-xs font-medium">
                                  {[
                                    { value: 'slab_wise', label: 'Slab Wise' },
                                    { value: 'both', label: 'Slabs + Incremental' },
                                  ].map((opt, i) => (
                                    <button
                                      key={opt.value}
                                      type="button"
                                      onClick={() => updateActivity(idx, { slabMode: opt.value })}
                                      className={`px-2.5 py-1 ${i > 0 ? 'border-l border-gray-200' : ''} ${
                                        (act.slabMode === 'both' ? 'both' : 'slab_wise') === opt.value
                                          ? 'bg-primary-600 text-white'
                                          : 'bg-white text-gray-600 hover:bg-gray-50'
                                      }`}
                                    >
                                      {opt.label}
                                    </button>
                                  ))}
                                </div>
                                <button
                                  type="button"
                                  onClick={() => addSlab(idx)}
                                  className="inline-flex items-center gap-1 text-xs font-medium text-primary-600 border border-primary-200 bg-white hover:bg-primary-50 px-2.5 py-1 rounded-lg"
                                >
                                  <HiOutlinePlus className="w-3 h-3" /> Add Tier
                                </button>
                              </div>
                            </div>

                            {(act.slabs || []).length > 0 && (
                              <div className="space-y-1.5">
                                <div className="grid grid-cols-[1fr_1fr_1fr_2rem] gap-2 text-[11px] font-medium text-gray-500 px-1">
                                  <span>From (Rs)</span>
                                  <span>To (Rs, 0 = Above)</span>
                                  <span>Charges Per File (Rs)</span>
                                  <span></span>
                                </div>
                                {(act.slabs || []).map((slab, sIdx) => (
                                  <div key={sIdx} className="grid grid-cols-[1fr_1fr_1fr_2rem] gap-2 items-center">
                                    <AmountInput value={slab.rangeStart} onChange={(v) => updateSlab(idx, sIdx, 'rangeStart', v)} className={inputCls} />
                                    <AmountInput value={slab.rangeEnd} onChange={(v) => updateSlab(idx, sIdx, 'rangeEnd', v)} className={inputCls} />
                                    <AmountInput value={slab.price} onChange={(v) => updateSlab(idx, sIdx, 'price', v)} className={inputCls} />
                                    <button type="button" onClick={() => removeSlab(idx, sIdx)} className="p-1 text-gray-400 hover:text-red-500">
                                      <HiOutlineTrash className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                ))}
                              </div>
                            )}

                            {act.slabMode === 'both' && (
                              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t border-gray-200">
                                <div>
                                  <label className="block text-xs font-medium text-gray-600 mb-1">For Every Addition Of (Rs)</label>
                                  <AmountInput
                                    value={act.slabIncrementRange}
                                    onChange={(v) => updateActivity(idx, { slabIncrementRange: v })}
                                    className={inputCls}
                                  />
                                </div>
                                <div>
                                  <label className="block text-xs font-medium text-gray-600 mb-1">Automatic Addition Charge (Rs)</label>
                                  <AmountInput
                                    value={act.slabIncrementPrice}
                                    onChange={(v) => updateActivity(idx, { slabIncrementPrice: v })}
                                    className={inputCls}
                                  />
                                </div>
                              </div>
                            )}
                          </div>
                        )}

                        {/* Computed Rate Display Line */}
                        <div className="flex items-center justify-between bg-blue-50/60 border border-blue-100 rounded-lg px-3 py-2 text-xs">
                          <span className="text-blue-700 font-medium">PDF Rate Column:</span>
                          <span className="text-gray-800 font-semibold text-right">
                            {preview.rateText} {preview.rateSubText ? `· ${preview.rateSubText}` : ''}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* 3. Payment Terms & Conditions */}
          <div className="bg-white rounded-xl border border-gray-200 p-5 space-y-4">
            <h2 className="text-base font-semibold text-gray-800">Payment Terms &amp; Conditions</h2>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="md:col-span-2 flex flex-wrap gap-6">
                <label className="inline-flex items-center gap-2 text-sm font-medium text-gray-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeEmpanelmentTerms}
                    onChange={(e) => setIncludeEmpanelmentTerms(e.target.checked)}
                    className="w-4 h-4 rounded text-primary-600 border-gray-300"
                  />
                  Include Hospital Empanelment Terms
                </label>
                <label className="inline-flex items-center gap-2 text-sm font-medium text-gray-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeTpaTerms}
                    onChange={(e) => setIncludeTpaTerms(e.target.checked)}
                    className="w-4 h-4 rounded text-primary-600 border-gray-300"
                  />
                  Include TPA Desk Services Terms
                </label>
              </div>

              {includeEmpanelmentTerms && (
                <>
                  <div>
                    <label className="block text-xs font-medium text-gray-600 mb-1">
                      One-Time Empanelment Application Fee (Rs)
                    </label>
                    <AmountInput
                      value={empanelmentApplicationFee}
                      onChange={(v) => setEmpanelmentApplicationFee(v)}
                      className={inputCls}
                    />
                    <p className="text-[11px] text-gray-400 mt-1">Updates both Schedule asterisk note &amp; Terms page.</p>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-gray-600 mb-1">
                      Empanelment Invoice Due (Working Days)
                    </label>
                    <input
                      type="number"
                      min="1"
                      max="60"
                      value={empanelmentPaymentDays}
                      onChange={(e) => setEmpanelmentPaymentDays(Number(e.target.value))}
                      className={inputCls}
                    />
                  </div>
                </>
              )}

              {includeTpaTerms && (
                <>
                  <div>
                    <label className="block text-xs font-medium text-gray-600 mb-1">
                      Monthly Billing Due Day (of following month)
                    </label>
                    <input
                      type="number"
                      min="1"
                      max="28"
                      value={monthlyDueDay}
                      onChange={(e) => setMonthlyDueDay(Number(e.target.value))}
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-gray-600 mb-1">
                      Claim Retraction Charge (%)
                    </label>
                    <input
                      type="number"
                      min="0"
                      max="100"
                      value={retractionChargePercent}
                      onChange={(e) => setRetractionChargePercent(Number(e.target.value))}
                      className={inputCls}
                    />
                  </div>
                </>
              )}

              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">
                  Late Payment Charge (% per month)
                </label>
                <input
                  type="number"
                  min="0"
                  max="100"
                  step="0.5"
                  value={lateFeePercent}
                  onChange={(e) => setLateFeePercent(Number(e.target.value))}
                  className={inputCls}
                />
              </div>

              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-gray-600 mb-1">
                  Additional Payment / GST Note <span className="text-gray-400 font-normal">(optional)</span>
                </label>
                <textarea
                  rows={2}
                  value={additionalPaymentNote}
                  onChange={(e) => setAdditionalPaymentNote(e.target.value)}
                  placeholder="e.g. GST @ 18% will be applicable extra as per government norms."
                  className={`${inputCls} resize-none`}
                />
              </div>
            </div>
          </div>

          {/* 4. Successful Ventures & Signatory */}
          <div className="bg-white rounded-xl border border-gray-200 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-gray-800">Successful Ventures &amp; Contact Signatory</h2>
              <label className="inline-flex items-center gap-2 text-xs font-medium text-gray-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeVentures}
                  onChange={(e) => setIncludeVentures(e.target.checked)}
                  className="w-4 h-4 rounded text-primary-600 border-gray-300"
                />
                Include Ventures Pages ({venturesList.length})
              </label>
            </div>

            {includeVentures && (
              <div className="border border-gray-200 rounded-xl p-3 bg-gray-50/50 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap gap-2">
                    <button type="button" onClick={() => applyVenturesSource('default')}
                      className="px-2.5 py-1 bg-white border border-gray-300 rounded-lg text-xs font-medium text-gray-700 hover:bg-gray-50">
                      Default 74 Hospitals
                    </button>
                    <button type="button" onClick={() => applyVenturesSource('system')}
                      className="px-2.5 py-1 bg-white border border-primary-200 rounded-lg text-xs font-medium text-primary-700 hover:bg-primary-50">
                      Sync Active System Hospitals ({activeSystemHospitals.length})
                    </button>
                    <button type="button" onClick={() => applyVenturesSource('merge')}
                      className="px-2.5 py-1 bg-white border border-gray-300 rounded-lg text-xs font-medium text-gray-700 hover:bg-gray-50">
                      Merge Both
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => setVenturesExpanded((v) => !v)}
                    className="text-xs font-medium text-primary-600 hover:underline"
                  >
                    {venturesExpanded ? 'Hide List' : `Edit List (${venturesList.length})`}
                  </button>
                </div>
                {venturesExpanded && (
                  <textarea
                    rows={8}
                    value={venturesText}
                    onChange={(e) => setVenturesText(e.target.value)}
                    placeholder="One hospital name per line..."
                    className={`${inputCls} font-mono text-xs`}
                  />
                )}
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Contact Name</label>
                <input value={signatoryName} onChange={(e) => setSignatoryName(e.target.value)} className={inputCls} />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Designation</label>
                <input value={signatoryTitle} onChange={(e) => setSignatoryTitle(e.target.value)} className={inputCls} />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Company</label>
                <input value={signatoryCompany} onChange={(e) => setSignatoryCompany(e.target.value)} className={inputCls} />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Contact Phone</label>
                <input value={signatoryPhone} onChange={(e) => setSignatoryPhone(e.target.value)} className={inputCls} />
              </div>
            </div>
          </div>
        </div>

        {/* Right Sticky Live Summary Column */}
        <div className="xl:col-span-5 xl:sticky xl:top-20 space-y-4">
          <div className="bg-white rounded-xl border border-gray-200 overflow-hidden shadow-sm">
            <div className="h-1.5 bg-gradient-to-r from-red-700 via-red-700 to-blue-900" />
            <div className="p-5 space-y-4">
              <div className="flex items-start justify-between gap-2 border-b border-gray-100 pb-3">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-gray-400">Live Proposal Summary</p>
                  <p className="text-sm font-bold text-blue-800 mt-1">
                    To, {(hospitalName || 'HOSPITAL NAME').toUpperCase()}.
                  </p>
                  {showHospitalAddress && hospitalAddressLine && (
                    <p className="text-xs text-gray-500 mt-0.5">{hospitalAddressLine}</p>
                  )}
                </div>
                <span className="text-xs font-semibold text-blue-800 whitespace-nowrap">
                  Date:- {formatDisplayDate(proposalDate)}
                </span>
              </div>

              {/* Schedule Preview Table */}
              <div>
                <h3 className="text-xs font-bold text-blue-800 text-center uppercase tracking-wide mb-2">
                  Schedule of Project Activities
                </h3>
                <div className="border border-gray-700 rounded overflow-hidden text-xs">
                  <div className="grid grid-cols-[58%_42%] border-b border-gray-700 bg-gray-50 font-semibold text-blue-800 text-center">
                    <div className="p-2 border-r border-gray-700">Project Activity</div>
                    <div className="p-2">Rate</div>
                  </div>
                  {previewItems.length === 0 ? (
                    <div className="p-4 text-center text-gray-400">No activities selected</div>
                  ) : (
                    previewItems.map(({ act, preview }, idx) => (
                      <div key={idx} className="grid grid-cols-[58%_42%] border-b last:border-b-0 border-gray-700 text-center">
                        <div className="p-2.5 border-r border-gray-700 flex flex-col justify-center">
                          <span className="font-bold text-gray-900">{act.serviceName || 'Service'}</span>
                          {act.subtitle && <span className="text-[11px] font-semibold text-gray-700 mt-0.5">{act.subtitle}</span>}
                        </div>
                        <div className="p-2.5 flex flex-col justify-center">
                          <span className="font-bold text-gray-900">{preview.rateText}</span>
                          {preview.rateSubText && (
                            <span className="text-[11px] font-semibold text-gray-800 mt-0.5 underline">{preview.rateSubText}</span>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>

              {/* Slab Preview Tables */}
              {previewSlabTables.map((st, idx) => (
                <div key={idx} className="space-y-2">
                  {previewSlabTables.length > 1 && (
                    <p className="text-xs font-bold text-blue-800 text-center">{st.serviceName}</p>
                  )}
                  <div className="border border-blue-700 rounded overflow-hidden text-[11px]">
                    <div className="grid grid-cols-[44px_1fr_1fr] border-b border-blue-700 text-blue-800 font-semibold text-center bg-blue-50/40">
                      <div className="p-1.5 border-r border-blue-700">S.NO.</div>
                      <div className="p-1.5 border-r border-blue-700">{st.basisHeader}</div>
                      <div className="p-1.5">OUR CHARGES (RS.) PER FILE</div>
                    </div>
                    {st.rows.map((r, rIdx) => (
                      <div key={rIdx} className="grid grid-cols-[44px_1fr_1fr] border-b last:border-b-0 border-blue-700 text-center">
                        <div className="p-1.5 border-r border-blue-700">{r.sno}</div>
                        <div className="p-1.5 border-r border-blue-700 font-bold">{r.rangeLabel}</div>
                        <div className="p-1.5 font-bold">{r.priceLabel}</div>
                      </div>
                    ))}
                  </div>
                  {st.incrementalNote && (
                    <p className="text-[11px] text-center font-semibold text-blue-800">
                      {st.incrementalNote}
                    </p>
                  )}
                </div>
              ))}

              {/* Terms Quick Summary */}
              <div className="bg-gray-50 border border-gray-200 rounded-lg p-3 text-xs space-y-1 text-gray-600">
                <p className="font-semibold text-gray-800">Payment Terms Summary</p>
                {includeEmpanelmentTerms && (
                  <p>
                    • Empanelment App Fee: <span className="font-semibold text-gray-900">
                      {empanelmentApplicationFee > 0 ? `Rs. ${formatIndianInt(empanelmentApplicationFee)}/-` : 'Waived'}
                    </span> · Invoice due in <span className="font-semibold text-gray-900">{empanelmentPaymentDays} working days</span>
                  </p>
                )}
                {includeTpaTerms && (
                  <p>
                    • TPA Monthly Due: <span className="font-semibold text-gray-900">{ordinalDay(monthlyDueDay)} of following month</span> · Retraction: <span className="font-semibold text-gray-900">{retractionChargePercent}%</span>
                  </p>
                )}
                <p>• Late Payment Charge: <span className="font-semibold text-gray-900">{lateFeePercent}% per month</span></p>
                <p>• Successful Ventures: <span className="font-semibold text-gray-900">{includeVentures ? `${venturesList.length} hospitals` : 'Excluded'}</span></p>
              </div>

              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  onClick={handlePreviewPdf}
                  disabled={generating}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2.5 border border-primary-600 text-primary-700 hover:bg-primary-50 rounded-lg text-sm font-semibold disabled:opacity-50"
                >
                  <HiOutlineEye className="w-4 h-4" /> Preview PDF
                </button>
                <button
                  type="button"
                  onClick={handleDownloadPdf}
                  disabled={generating}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2.5 bg-primary-600 hover:bg-primary-700 text-white rounded-lg text-sm font-semibold disabled:opacity-50"
                >
                  <HiOutlineDocumentDownload className="w-4 h-4" /> Download PDF
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Embedded PDF Preview Modal */}
      {previewPdfUrl && ReactDOM.createPortal(
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-5xl h-[90vh] flex flex-col overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3 border-b border-gray-200">
              <div>
                <h3 className="text-sm font-bold text-gray-900">Proposal Preview — {hospitalName || 'Hospital'}</h3>
                <p className="text-xs text-gray-400">7-page First Care Consultancy Proposal PDF</p>
              </div>
              <div className="flex items-center gap-2">
                <a
                  href={previewPdfUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-gray-300 rounded-lg text-xs font-medium text-gray-700 hover:bg-gray-50"
                >
                  <HiOutlineExternalLink className="w-4 h-4" /> Open in Tab
                </a>
                <button
                  type="button"
                  onClick={handleDownloadPdf}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-primary-600 text-white rounded-lg text-xs font-semibold hover:bg-primary-700"
                >
                  <HiOutlineDocumentDownload className="w-4 h-4" /> Download
                </button>
                <button
                  type="button"
                  onClick={() => { URL.revokeObjectURL(previewPdfUrl); setPreviewPdfUrl(''); }}
                  className="p-1.5 text-gray-500 hover:text-gray-800 rounded-lg hover:bg-gray-100"
                >
                  <HiOutlineX className="w-5 h-5" />
                </button>
              </div>
            </div>
            <iframe title="Proposal PDF Preview" src={previewPdfUrl} className="flex-1 w-full bg-gray-100" />
          </div>
        </div>,
        document.body
      )}

      {/* Global Template Defaults Modal (Super Admin) */}
      {defaultsModalOpen && defaultsDraft && ReactDOM.createPortal(
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200">
              <div>
                <h3 className="text-base font-bold text-gray-900">Proposal Template Defaults</h3>
                <p className="text-xs text-gray-400">Company profile, letterhead contact details, and default terms across all hospital proposals.</p>
              </div>
              <button type="button" onClick={() => setDefaultsModalOpen(false)} className="p-1 text-gray-400 hover:text-gray-700">
                <HiOutlineX className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-6 space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-gray-600 mb-1">Brand Part 1 (Red)</label>
                  <input value={defaultsDraft.companyBrandFirst || ''} onChange={(e) => setDefaultsDraft((d) => ({ ...d, companyBrandFirst: e.target.value }))} className={inputCls} />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-600 mb-1">Brand Part 2 (Navy)</label>
                  <input value={defaultsDraft.companyBrandSecond || ''} onChange={(e) => setDefaultsDraft((d) => ({ ...d, companyBrandSecond: e.target.value }))} className={inputCls} />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-600 mb-1">Subtitle</label>
                  <input value={defaultsDraft.companySubtitle || ''} onChange={(e) => setDefaultsDraft((d) => ({ ...d, companySubtitle: e.target.value }))} className={inputCls} />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-600 mb-1">Tagline</label>
                  <input value={defaultsDraft.companyTagline || ''} onChange={(e) => setDefaultsDraft((d) => ({ ...d, companyTagline: e.target.value }))} className={inputCls} />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-600 mb-1">Address Line 1</label>
                  <input value={defaultsDraft.companyAddressLine1 || ''} onChange={(e) => setDefaultsDraft((d) => ({ ...d, companyAddressLine1: e.target.value }))} className={inputCls} />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-600 mb-1">Address Line 2</label>
                  <input value={defaultsDraft.companyAddressLine2 || ''} onChange={(e) => setDefaultsDraft((d) => ({ ...d, companyAddressLine2: e.target.value }))} className={inputCls} />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-600 mb-1">Email</label>
                  <input value={defaultsDraft.companyEmail || ''} onChange={(e) => setDefaultsDraft((d) => ({ ...d, companyEmail: e.target.value }))} className={inputCls} />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-600 mb-1">Website</label>
                  <input value={defaultsDraft.companyWebsite || ''} onChange={(e) => setDefaultsDraft((d) => ({ ...d, companyWebsite: e.target.value }))} className={inputCls} />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-600 mb-1">Phone</label>
                  <input value={defaultsDraft.companyPhone || ''} onChange={(e) => setDefaultsDraft((d) => ({ ...d, companyPhone: e.target.value }))} className={inputCls} />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-xs font-medium text-gray-600 mb-1">Established</label>
                    <input value={defaultsDraft.established || ''} onChange={(e) => setDefaultsDraft((d) => ({ ...d, established: e.target.value }))} className={inputCls} />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-gray-600 mb-1">Location</label>
                    <input value={defaultsDraft.location || ''} onChange={(e) => setDefaultsDraft((d) => ({ ...d, location: e.target.value }))} className={inputCls} />
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">About Us</label>
                <textarea rows={3} value={defaultsDraft.aboutUs || ''} onChange={(e) => setDefaultsDraft((d) => ({ ...d, aboutUs: e.target.value }))} className={`${inputCls} resize-none`} />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Our Vision</label>
                <textarea rows={2} value={defaultsDraft.ourVision || ''} onChange={(e) => setDefaultsDraft((d) => ({ ...d, ourVision: e.target.value }))} className={`${inputCls} resize-none`} />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Our Mission</label>
                <textarea rows={2} value={defaultsDraft.ourMission || ''} onChange={(e) => setDefaultsDraft((d) => ({ ...d, ourMission: e.target.value }))} className={`${inputCls} resize-none`} />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Our Team</label>
                <textarea rows={3} value={defaultsDraft.ourTeam || ''} onChange={(e) => setDefaultsDraft((d) => ({ ...d, ourTeam: e.target.value }))} className={`${inputCls} resize-none`} />
              </div>
            </div>
            <div className="flex justify-end gap-2 px-6 py-4 border-t border-gray-200 bg-gray-50">
              <button type="button" onClick={() => setDefaultsModalOpen(false)}
                className="px-4 py-2 border border-gray-300 bg-white rounded-lg text-sm font-medium text-gray-700 hover:bg-gray-50">
                Cancel
              </button>
              <button type="button" onClick={saveGlobalDefaults} disabled={savingDefaults}
                className="px-4 py-2 bg-primary-600 text-white rounded-lg text-sm font-semibold hover:bg-primary-700 disabled:opacity-50">
                {savingDefaults ? 'Saving…' : 'Save Defaults'}
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
};

export default ProposalBuilder;
