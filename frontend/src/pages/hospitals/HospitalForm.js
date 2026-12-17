import React, { useState, useEffect } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { createHospitalAPI, updateHospitalAPI, getHospitalAPI, getHospitalsAPI, getInsuranceAPI, getBillingServiceNamesAPI, getReferencesAPI, getTPAAPI } from '../../services/api';
import { toast } from 'react-toastify';
import { HiOutlinePlus, HiOutlineTrash, HiOutlineUserCircle, HiOutlineDocumentDuplicate } from 'react-icons/hi';
import { isValidEmail, isValidPhone, isValidPincode, onPhoneInput, inputCls } from '../../utils/validators';
import { formatINR } from '../../utils/format';
import AmountInput from '../../components/AmountInput';
import SearchableSelect from '../../components/ui/SearchableSelect';
import { useAuth } from '../../context/AuthContext';
import Loader from '../../components/ui/Loader';
import HospitalLetterhead from './HospitalLetterhead';
import HospitalImageUpload from './HospitalImageUpload';

const BILLING_TYPE_OPTIONS = [
  { value: 'fixed_monthly',  label: 'Fixed Monthly' },
  { value: 'per_claim_slab', label: 'Per Claim Slab' },
  { value: 'fixed_onetime',  label: 'Fixed One-Time' },
  { value: 'percentage',     label: 'Percentage' },
];

const OVER_LIMIT_OPTIONS = [
  { value: 'per_claim',      label: 'Fixed One-Time' },
  { value: 'percentage',     label: 'Percentage' },
  { value: 'per_claim_slab', label: 'Per Claim Slab' },
];

const CALC_BASIS_OPTIONS = [
  { value: 'hospital_final_bill', label: 'Hospital Final Bill' },
  { value: 'final_approval',      label: 'Final Approval Amount' },
  { value: 'settlement_amount',   label: 'Settlement Amount (Before TDS)' },
];

const emptyDoctor = { name: '', specialization: '', phone: '', email: '' };
const emptySlab = { rangeStart: 0, rangeEnd: 0, price: 0 };

// Client-only key so React can track a rate version across add/delete/select
// before (and regardless of whether) it ever gets a server `id`.
let versionKeySeq = 0;
const makeVersionKey = () => `rv_${Date.now()}_${versionKeySeq++}`;

const createBaseVersion = () => ({
  _key: makeVersionKey(),
  id: undefined,
  effectiveFromMonth: null, // base version — applies to all months before the earliest dated version
  note: '',
  billingServices: [],
});

// `effectiveFromMonth` round-trips from the API as either `null` (base) or an
// ISO datetime string like "2026-11-01T00:00:00.000Z". Pull the "YYYY-MM"
// out with a plain string match (never `new Date(...)`) so a <input
// type="month"> never shifts near a month/timezone boundary.
const toMonthInputValue = (effectiveFromMonth) => {
  if (!effectiveFromMonth) return '';
  const match = String(effectiveFromMonth).match(/^(\d{4})-(\d{2})/);
  return match ? `${match[1]}-${match[2]}` : '';
};

// "2026-11" (from <input type="month">) -> "2026-11-01". A plain date-only
// string like this parses as UTC midnight on the backend (see
// normalizeEffectiveFromMonth in hospitalController.js) — never construct a
// local `new Date(...)` here, that's the known timezone bug this avoids.
const monthInputToDateOnly = (monthValue) => (monthValue ? `${monthValue}-01` : null);

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const formatMonthLabel = (effectiveFromMonth) => {
  const monthStr = toMonthInputValue(effectiveFromMonth);
  if (!monthStr) return '';
  const [y, m] = monthStr.split('-');
  return `${MONTH_NAMES[parseInt(m, 10) - 1] || m} ${y}`;
};

// Default "apply from" month for a newly added rate change: next calendar
// month from today. Reads local y/m fields only (no ISO-string timezone
// shift) and hands off to monthInputToDateOnly for the actual payload string.
const defaultNextMonthDateOnly = () => {
  const now = new Date();
  let year = now.getFullYear();
  let month = now.getMonth() + 2; // getMonth() is 0-indexed current month; +2 = next month, 1-indexed
  if (month > 12) { month -= 12; year += 1; }
  return `${year}-${String(month).padStart(2, '0')}-01`;
};

const emptyService = {
  serviceName: '',
  billingType: 'fixed_monthly',
  fixedAmount: 0,
  claimLimit: 0,
  overLimitBehavior: 'per_claim',
  overLimitPerClaimAmount: 0,
  overLimitInsuranceWise: false,
  overLimitInsurerIds: [],
  overLimitTpaIds: [],
  calculationBasis: 'none',
  percentageRate: 0,
  slabMode: 'slab_wise',
  slabRangeStart: 0,
  slabIncrementRange: 0,
  slabIncrementPrice: 0,
  slabs: [],
  isActive: true,
};

const HospitalForm = () => {
  const navigate = useNavigate();
  const { id } = useParams();
  const isEdit = Boolean(id);
  const { user } = useAuth();
  // Billing services (pricing rules) are super-admin only — staff editing a
  // hospital shouldn't see or manage the pricing config. Existing billing
  // services still round-trip through form state so a staff save doesn't
  // wipe them (hospital PUT recreates from the request body).
  const isSuperAdmin = user?.role?.slug === 'super_admin';

  const [form, setForm] = useState(() => ({
    name: '', invoiceName: '', contact: '', email: '', phone: '', address: '',
    city: '', state: '', pincode: '', rohiniId: '', referenceBy: '', referenceId: '',
    parentHospitalId: '',
    hospitalBillStartNo: '',
    isActive: true,
    isDirect: false,
    waReminderEnabled: true,
    waSettlementEnabled: true,
    doctors: [],
    // New hospital: seed exactly one base (current-rate) version. Existing
    // hospitals replace this in the getHospitalAPI load below.
    rateVersions: [createBaseVersion()],
    // Dated reference changes: from `effectiveFromMonth` ("YYYY-MM") the
    // hospital's claims count under this reference; earlier months keep the
    // previous one. The Reference By field above is the reference before
    // the first change.
    referenceVersions: [],
  }));
  // Which rate version's billingServices the per-service editor below is
  // currently showing/editing. Tracked by client-only `_key`, not array
  // index, so delete/select stay correct regardless of ordering.
  const [selectedVersionKey, setSelectedVersionKey] = useState(() => form.rateVersions[0]._key);
  // All hospitals (active), used to populate + guard the parent-hospital picker.
  const [hospitals, setHospitals] = useState([]);
  const [errors, setErrors] = useState({});
  const [loading, setLoading] = useState(false);
  const [fetchLoading, setFetchLoading] = useState(isEdit);
  const [insurers, setInsurers] = useState([]);
  const [tpas, setTpas] = useState([]);
  const [serviceNames, setServiceNames] = useState([]);
  const [references, setReferences] = useState([]);
  const [dropdownDataLoading, setDropdownDataLoading] = useState(true);
  const [insurerSearch, setInsurerSearch] = useState('');
  const [insurerDropdownOpen, setInsurerDropdownOpen] = useState(null);
  const [tpaSearch, setTpaSearch] = useState('');
  const [tpaDropdownOpen, setTpaDropdownOpen] = useState(null);

  useEffect(() => {
    Promise.all([
      getInsuranceAPI(),
      getBillingServiceNamesAPI(),
      getReferencesAPI({ active: 'true' }),
      getTPAAPI(),
      getHospitalsAPI({ all: 'true', active: 'true' }),
    ]).then(([ins, svc, refs, tpaRes, hosps]) => {
      setInsurers((ins.data || []).filter(i => i.isActive !== false));
      setServiceNames(svc.data || []);
      setReferences(refs.data || []);
      setTpas((tpaRes.data || []).filter(t => t.isActive !== false));
      setHospitals(Array.isArray(hosps.data) ? hosps.data : (hosps.data?.hospitals || []));
    }).catch(() => {}).finally(() => setDropdownDataLoading(false));
    if (isEdit) {
      getHospitalAPI(id).then(({ data }) => {
        const rawVersions = Array.isArray(data.rateVersions) ? data.rateVersions : [];
        let rateVersions = rawVersions.map((v) => ({
          _key: v.id ? String(v.id) : makeVersionKey(),
          id: v.id,
          effectiveFromMonth: v.effectiveFromMonth || null,
          note: v.note || '',
          billingServices: Array.isArray(v.billingServices) ? v.billingServices : [],
        }));
        if (rateVersions.length === 0) {
          // Legacy/defensive fallback — no rateVersions on the payload at
          // all, use the flat billingServices mirror as the base version.
          rateVersions = [{
            ...createBaseVersion(),
            billingServices: Array.isArray(data.billingServices) ? data.billingServices : [],
          }];
        } else if (!rateVersions.some((v) => v.effectiveFromMonth === null)) {
          // Defensive — backend always includes a base version, but don't
          // leave the form without one if that ever isn't true.
          rateVersions = [createBaseVersion(), ...rateVersions];
        }
        setForm({
          ...data,
          invoiceName: data.invoiceName || '',
          rohiniId: data.rohiniId || '',
          referenceId: data.referenceId || data.reference?._id || '',
          parentHospitalId: data.parentHospitalId || '',
          isActive: data.isActive !== false,
          isDirect: !!data.isDirect,
          waReminderEnabled: data.waReminderEnabled !== false,
          waSettlementEnabled: data.waSettlementEnabled !== false,
          rateVersions,
          referenceVersions: (data.referenceVersions || []).map((v) => ({
            _key: v.id ? String(v.id) : makeVersionKey(),
            effectiveFromMonth: toMonthInputValue(v.effectiveFromMonth),
            referenceId: v.referenceId || '',
            referenceBy: v.referenceBy || '',
          })),
        });
        const base = rateVersions.find((v) => v.effectiveFromMonth === null) || rateVersions[0];
        setSelectedVersionKey(base._key);
      }).catch(() => {
        toast.error('Hospital not found');
        navigate('/hospitals');
      }).finally(() => setFetchLoading(false));
    }
  }, [id, isEdit, navigate]);

  const handleChange = (e) => {
    setForm({ ...form, [e.target.name]: e.target.value });
    setErrors(prev => ({ ...prev, [e.target.name]: '' }));
  };

  // All billing-service editing below operates on the SELECTED rate
  // version's billingServices only — other versions are untouched.
  const updateSelectedVersionServices = (updater) => {
    setForm((f) => ({
      ...f,
      rateVersions: f.rateVersions.map((v) =>
        v._key === selectedVersionKey ? { ...v, billingServices: updater(v.billingServices) } : v
      ),
    }));
  };

  const handleServiceChange = (idx, field, value) => {
    updateSelectedVersionServices((services) => {
      const next = [...services];
      next[idx] = { ...next[idx], [field]: value };
      return next;
    });
  };

  const addSlab = (svcIdx) => {
    updateSelectedVersionServices((services) => {
      const next = [...services];
      next[svcIdx] = { ...next[svcIdx], slabs: [...(next[svcIdx].slabs || []), { ...emptySlab }] };
      return next;
    });
  };

  const removeSlab = (svcIdx, slabIdx) => {
    updateSelectedVersionServices((services) => {
      const next = [...services];
      next[svcIdx] = { ...next[svcIdx], slabs: next[svcIdx].slabs.filter((_, i) => i !== slabIdx) };
      return next;
    });
  };

  const handleSlabChange = (svcIdx, slabIdx, field, value) => {
    updateSelectedVersionServices((services) => {
      const next = [...services];
      const slabs = [...(next[svcIdx].slabs || [])];
      slabs[slabIdx] = { ...slabs[slabIdx], [field]: value };
      next[svcIdx] = { ...next[svcIdx], slabs };
      return next;
    });
  };

  const addService = () => {
    updateSelectedVersionServices((services) => [...services, { ...emptyService }]);
  };

  const removeService = (idx) => {
    updateSelectedVersionServices((services) => services.filter((_, i) => i !== idx));
  };

  const toggleInsurer = (svcIdx, insurerId) => {
    updateSelectedVersionServices((services) => {
      const next = [...services];
      const current = next[svcIdx].overLimitInsurerIds || [];
      const updated = current.includes(insurerId) ? current.filter(id => id !== insurerId) : [...current, insurerId];
      next[svcIdx] = { ...next[svcIdx], overLimitInsurerIds: updated };
      return next;
    });
  };

  const selectAllInsurers = (svcIdx, ids) => {
    updateSelectedVersionServices((services) => {
      const next = [...services];
      const current = next[svcIdx].overLimitInsurerIds || [];
      const allSelected = ids.every(id => current.includes(id));
      const updated = allSelected
        ? current.filter(id => !ids.includes(id))
        : [...new Set([...current, ...ids])];
      next[svcIdx] = { ...next[svcIdx], overLimitInsurerIds: updated };
      return next;
    });
  };

  const toggleTpa = (svcIdx, tpaId) => {
    updateSelectedVersionServices((services) => {
      const next = [...services];
      const current = next[svcIdx].overLimitTpaIds || [];
      const updated = current.includes(tpaId) ? current.filter(id => id !== tpaId) : [...current, tpaId];
      next[svcIdx] = { ...next[svcIdx], overLimitTpaIds: updated };
      return next;
    });
  };

  const selectAllTpas = (svcIdx, ids) => {
    updateSelectedVersionServices((services) => {
      const next = [...services];
      const current = next[svcIdx].overLimitTpaIds || [];
      const allSelected = ids.every(id => current.includes(id));
      const updated = allSelected
        ? current.filter(id => !ids.includes(id))
        : [...new Set([...current, ...ids])];
      next[svcIdx] = { ...next[svcIdx], overLimitTpaIds: updated };
      return next;
    });
  };

  // --- Rate version switcher: select / add / delete / retitle a version ---

  const handleSelectVersion = (key) => setSelectedVersionKey(key);

  const handleAddRateChange = () => {
    const source = form.rateVersions.find((v) => v._key === selectedVersionKey) || form.rateVersions[0];
    const newVersion = {
      _key: makeVersionKey(),
      id: undefined,
      effectiveFromMonth: defaultNextMonthDateOnly(),
      note: '',
      // Deep copy so editing the new version never mutates the source version.
      billingServices: JSON.parse(JSON.stringify(source.billingServices || [])),
    };
    setForm((f) => ({ ...f, rateVersions: [...f.rateVersions, newVersion] }));
    setSelectedVersionKey(newVersion._key);
  };

  const handleVersionMonthChange = (monthValue) => {
    const effectiveFromMonth = monthInputToDateOnly(monthValue);
    setForm((f) => ({
      ...f,
      rateVersions: f.rateVersions.map((v) => (v._key === selectedVersionKey ? { ...v, effectiveFromMonth } : v)),
    }));
  };

  const handleDeleteVersion = (key) => {
    const version = form.rateVersions.find((v) => v._key === key);
    if (!version || version.effectiveFromMonth === null) return; // base is not deletable
    if (!window.confirm(`Delete the rate version effective ${formatMonthLabel(version.effectiveFromMonth)}? This cannot be undone.`)) return;
    const remaining = form.rateVersions.filter((v) => v._key !== key);
    setForm((f) => ({ ...f, rateVersions: f.rateVersions.filter((v) => v._key !== key) }));
    if (selectedVersionKey === key) {
      const base = remaining.find((v) => v.effectiveFromMonth === null) || remaining[0];
      setSelectedVersionKey(base._key);
    }
  };

  const addDoctor = () => {
    setForm(f => ({ ...f, doctors: [...f.doctors, { ...emptyDoctor }] }));
  };

  const removeDoctor = (idx) => {
    setForm(f => ({ ...f, doctors: f.doctors.filter((_, i) => i !== idx) }));
  };

  const handleDoctorChange = (idx, field, value) => {
    const doctors = [...form.doctors];
    doctors[idx] = { ...doctors[idx], [field]: value };
    setForm({ ...form, doctors });
    // clear doctor-level error
    setErrors(prev => ({ ...prev, [`doctor_${idx}_${field}`]: '' }));
  };

  const handleDoctorPhone = (idx, value) => {
    handleDoctorChange(idx, 'phone', onPhoneInput(value));
  };

  const validate = () => {
    const e = {};
    if (!form.name.trim()) e.name = 'Hospital name is required';
    if (form.email && !isValidEmail(form.email)) e.email = 'Enter a valid email address';
    if (form.phone && !isValidPhone(form.phone)) e.phone = 'Enter a valid 10-digit Indian mobile number (starts with 6-9)';
    if (form.pincode && !isValidPincode(form.pincode)) e.pincode = 'Enter a valid 6-digit Indian pincode';
    form.doctors.forEach((d, i) => {
      if (!d.name.trim()) e[`doctor_${i}_name`] = 'Doctor name is required';
      if (d.phone && !isValidPhone(d.phone)) e[`doctor_${i}_phone`] = 'Enter a valid 10-digit mobile number';
      if (d.email && !isValidEmail(d.email)) e[`doctor_${i}_email`] = 'Enter a valid email address';
    });
    const refMonths = new Set();
    form.referenceVersions.forEach((v, i) => {
      if (!v.effectiveFromMonth) e[`refVersion_${i}`] = 'Pick the month this reference applies from';
      else if (refMonths.has(v.effectiveFromMonth)) e[`refVersion_${i}`] = 'Another change already uses this month';
      refMonths.add(v.effectiveFromMonth);
    });
    return e;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const e_ = validate();
    if (Object.keys(e_).length) { setErrors(e_); return; }
    setLoading(true);
    try {
      // Strip the client-only `_key` and send a plain rateVersions array;
      // the backend recreates every version from scratch on save (it doesn't
      // match on `id`), so `id` is included only where present for clarity
      // but isn't required.
      const rateVersions = form.rateVersions.map((v) => ({
        ...(v.id ? { id: v.id } : {}),
        effectiveFromMonth: v.effectiveFromMonth,
        note: v.note || '',
        billingServices: v.billingServices,
      }));
      const referenceVersions = form.referenceVersions.map((v) => ({
        effectiveFromMonth: monthInputToDateOnly(v.effectiveFromMonth),
        referenceId: v.referenceId || null,
        referenceBy: v.referenceBy || '',
      }));
      const payload = { ...form, rateVersions, referenceVersions };
      delete payload.billingServices; // stray legacy flat mirror from the getOne load — rateVersions is the source of truth now
      if (isEdit) {
        await updateHospitalAPI(id, payload);
        toast.success('Hospital updated');
      } else {
        await createHospitalAPI(payload);
        toast.success('Hospital created');
      }
      navigate('/hospitals');
    } catch (error) {
      toast.error(error.response?.data?.message || 'Failed to save hospital');
    } finally {
      setLoading(false);
    }
  };

  if (fetchLoading) return (
    <div>
      <Loader label="Loading hospital data…" className="py-32" />
    </div>
  );

  return (
    <div>
      <form onSubmit={handleSubmit}>
        {/* Basic Info */}
        <div className="bg-white rounded-xl border border-gray-200 p-6 mb-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-semibold text-gray-800">Basic Information</h2>
            <div className="flex items-center gap-5">
              <label className="inline-flex items-center gap-2 cursor-pointer select-none" title="Show a Direct label wherever this hospital appears">
                <span className="text-sm font-medium text-gray-700">Direct Hospital</span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={form.isDirect}
                  onClick={() => setForm(f => ({ ...f, isDirect: !f.isDirect }))}
                  className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${form.isDirect ? 'bg-indigo-500' : 'bg-gray-300'}`}
                >
                  <span className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${form.isDirect ? 'translate-x-5' : 'translate-x-0.5'}`} />
                </button>
                {form.isDirect && <span className="text-xs font-semibold text-indigo-700">Direct</span>}
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer select-none"
                title="Automatic WhatsApp settlement message with the settlement letter (switch in Settings → Payment Reminder)">
                <span className="text-sm font-medium text-gray-700">Auto settlement WhatsApp</span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={form.waSettlementEnabled}
                  onClick={() => setForm(f => ({ ...f, waSettlementEnabled: !f.waSettlementEnabled }))}
                  className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${form.waSettlementEnabled ? 'bg-green-500' : 'bg-gray-300'}`}
                >
                  <span className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${form.waSettlementEnabled ? 'translate-x-5' : 'translate-x-0.5'}`} />
                </button>
                <span className={`text-xs font-semibold ${form.waSettlementEnabled ? 'text-green-700' : 'text-gray-500'}`}>
                  {form.waSettlementEnabled ? 'On' : 'Off'}
                </span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer select-none"
                title="Automatic WhatsApp payment reminders (schedule in Settings → Payment Reminder)">
                <span className="text-sm font-medium text-gray-700">Auto WhatsApp reminders</span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={form.waReminderEnabled}
                  onClick={() => setForm(f => ({ ...f, waReminderEnabled: !f.waReminderEnabled }))}
                  className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${form.waReminderEnabled ? 'bg-green-500' : 'bg-gray-300'}`}
                >
                  <span className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${form.waReminderEnabled ? 'translate-x-5' : 'translate-x-0.5'}`} />
                </button>
                <span className={`text-xs font-semibold ${form.waReminderEnabled ? 'text-green-700' : 'text-gray-500'}`}>
                  {form.waReminderEnabled ? 'On' : 'Off'}
                </span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                <span className="text-sm font-medium text-gray-700">Status</span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={form.isActive}
                  onClick={() => setForm(f => ({ ...f, isActive: !f.isActive }))}
                  className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${form.isActive ? 'bg-green-500' : 'bg-gray-300'}`}
                >
                  <span className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${form.isActive ? 'translate-x-5' : 'translate-x-0.5'}`} />
                </button>
                <span className={`text-xs font-semibold ${form.isActive ? 'text-green-700' : 'text-gray-500'}`}>
                  {form.isActive ? 'Active' : 'Inactive'}
                </span>
              </label>
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="md:col-span-2">
              <label className="block text-sm font-medium text-gray-700 mb-1">Hospital Name *</label>
              <input name="name" value={form.name} onChange={handleChange} required
                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-primary-500 focus:border-primary-500" />
            </div>
            <div className="md:col-span-2">
              <label className="block text-sm font-medium text-gray-700 mb-1">Invoice Name <span className="text-gray-400 font-normal">(Legal Name as per bank)</span></label>
              <input name="invoiceName" value={form.invoiceName} onChange={handleChange}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-primary-500 focus:border-primary-500"
                placeholder="Leave blank to use the hospital name" />
              <p className="text-xs text-gray-400 mt-1">Used on generated invoices (Bill To) when it differs from the hospital/brand name. The hospital name above stays unchanged everywhere else.</p>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Contact Person</label>
              <input name="contact" value={form.contact} onChange={handleChange}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-primary-500 focus:border-primary-500" />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Phone <span className="text-gray-400 font-normal">(10 digits)</span></label>
              <input name="phone" value={form.phone}
                onChange={(e) => { setErrors(p => ({...p, phone:''})); setForm(f => ({...f, phone: onPhoneInput(e.target.value)})); }}
                inputMode="numeric" maxLength={10}
                className={inputCls(!!errors.phone)} placeholder="e.g. 9876543210" />
              {form.phone && <p className="text-xs text-gray-400 mt-1">{form.phone.length}/10 digits</p>}
              {errors.phone && <p className="text-xs text-red-500 mt-1">{errors.phone}</p>}
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Email</label>
              <input name="email" type="email" value={form.email} onChange={handleChange}
                className={inputCls(!!errors.email)} placeholder="hospital@example.com" />
              {errors.email && <p className="text-xs text-red-500 mt-1">{errors.email}</p>}
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Reference By</label>
              {references.length > 0 ? (
                <>
                  <SearchableSelect
                    value={form.referenceId || ''}
                    onChange={(id) => {
                      const ref = references.find((r) => r._id === id);
                      setForm((f) => ({ ...f, referenceId: id, referenceBy: ref ? ref.name : '' }));
                    }}
                    placeholder="Select reference"
                    searchPlaceholder="Search references..."
                    noneLabel="— No reference —"
                    allowClear
                    options={references.map((r) => {
                      // Per-service commissions are the source of truth going forward;
                      // the top-level r.commissionRate is a legacy field that can go
                      // stale once per-service rows are edited. Prefer the per-service
                      // config, and only fall back to the legacy rate when no per-service
                      // rows exist. Otherwise a stale legacy rate would mask the real
                      // (varying) per-service data — e.g. showing "(7%)" against a
                      // reference whose per-service rows are actually 5%/10%.
                      const svcs = r.applicableServices || [];
                      let suffix = '';
                      if (svcs.length === 0) {
                        if (r.commissionRate > 0) suffix = ` (${r.commissionRate}%)`;
                      } else {
                        const allPct = svcs.every((s) => s.commissionType === 'percentage');
                        const uniform = svcs.every((s) => s.commissionValue === svcs[0].commissionValue);
                        if (allPct && uniform && svcs[0].commissionValue > 0) {
                          suffix = ` (${svcs[0].commissionValue}%)`;
                        } else {
                          suffix = ` (${svcs.length} service${svcs.length === 1 ? '' : 's'})`;
                        }
                      }
                      return { value: r._id, label: `${r.name}${suffix}` };
                    })}
                  />
                  {!form.referenceId && form.referenceBy && (
                    <p className="text-xs text-gray-400 mt-1">Legacy text: "{form.referenceBy}" (saved as-is until you pick a reference)</p>
                  )}
                </>
              ) : (
                <input name="referenceBy" value={form.referenceBy} onChange={handleChange}
                  placeholder="Free text (create a Reference master to enable dropdown)"
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-primary-500 focus:border-primary-500" />
              )}
            </div>
            {references.length > 0 && (
              <div className="md:col-span-2 rounded-lg border border-gray-200 p-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-medium text-gray-700">Reference changes</p>
                    <p className="text-xs text-gray-500">Claims from the chosen month onward count under the new reference; earlier claims stay with the previous one.</p>
                  </div>
                  <button type="button"
                    onClick={() => setForm((f) => ({
                      ...f,
                      referenceVersions: [...f.referenceVersions, {
                        _key: makeVersionKey(),
                        effectiveFromMonth: toMonthInputValue(defaultNextMonthDateOnly()),
                        referenceId: '',
                        referenceBy: '',
                      }],
                    }))}
                    className="shrink-0 text-sm text-primary-600 hover:text-primary-700 font-medium">
                    + Change reference
                  </button>
                </div>
                {form.referenceVersions.length > 0 && (
                  <div className="mt-3 space-y-2">
                    {form.referenceVersions.map((v, i) => {
                      const update = (patch) => setForm((f) => ({
                        ...f,
                        referenceVersions: f.referenceVersions.map((x) => (x._key === v._key ? { ...x, ...patch } : x)),
                      }));
                      return (
                        <div key={v._key}>
                          <div className="grid grid-cols-1 sm:grid-cols-[10rem_1fr_auto] gap-2 items-center">
                            <input type="month" value={v.effectiveFromMonth}
                              onChange={(e) => update({ effectiveFromMonth: e.target.value })}
                              aria-label="Apply from month"
                              className={inputCls(!!errors[`refVersion_${i}`])} />
                            <SearchableSelect
                              value={v.referenceId || ''}
                              onChange={(refId) => {
                                const ref = references.find((r) => r._id === refId);
                                update({ referenceId: refId, referenceBy: ref ? ref.name : '' });
                              }}
                              placeholder="Select new reference"
                              searchPlaceholder="Search references..."
                              noneLabel="— No reference —"
                              allowClear
                              options={references.map((r) => ({ value: r._id, label: r.name }))}
                            />
                            <button type="button"
                              onClick={() => setForm((f) => ({ ...f, referenceVersions: f.referenceVersions.filter((x) => x._key !== v._key) }))}
                              className="text-sm text-red-500 hover:text-red-600 justify-self-start">
                              Remove
                            </button>
                          </div>
                          {errors[`refVersion_${i}`] && <p className="text-xs text-red-500 mt-1">{errors[`refVersion_${i}`]}</p>}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
            {isSuperAdmin && (() => {
              // A hospital with its own branches can't itself become a branch.
              // Candidate parents = active hospitals other than self that aren't
              // already branches (one-level hierarchy).
              const currentHasBranches = isEdit && hospitals.some((h) => h.parentHospitalId === id);
              const options = hospitals
                .filter((h) => h._id !== id && !h.parentHospitalId)
                .map((h) => ({ value: h._id, label: h.name }));
              return (
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Parent Hospital</label>
                  {currentHasBranches ? (
                    <p className="text-xs text-gray-500 py-2">This hospital has its own branches, so it can't be made a branch of another hospital.</p>
                  ) : (
                    <>
                      <SearchableSelect
                        value={form.parentHospitalId || ''}
                        onChange={(pid) => setForm((f) => ({ ...f, parentHospitalId: pid || '' }))}
                        placeholder="Select parent hospital"
                        searchPlaceholder="Search hospitals..."
                        noneLabel="— None (standalone hospital) —"
                        allowClear
                        options={options}
                      />
                      <p className="text-xs text-gray-400 mt-1">Optional. Makes this a branch — its claims can be billed on the parent's consolidated invoice.</p>
                    </>
                  )}
                </div>
              );
            })()}
            <div className="md:col-span-2">
              <label className="block text-sm font-medium text-gray-700 mb-1">Address</label>
              <input name="address" value={form.address} onChange={handleChange}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-primary-500 focus:border-primary-500" />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">City</label>
              <input name="city" value={form.city} onChange={handleChange}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-primary-500 focus:border-primary-500" />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">State</label>
              <input name="state" value={form.state} onChange={handleChange}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-primary-500 focus:border-primary-500" />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Pincode <span className="text-gray-400 font-normal">(6 digits)</span></label>
              <input name="pincode" value={form.pincode}
                onChange={(e) => { setErrors(p=>({...p,pincode:''})); setForm(f=>({...f,pincode:e.target.value.replace(/\D/g,'').slice(0,6)})); }}
                inputMode="numeric" maxLength={6}
                className={inputCls(!!errors.pincode)} placeholder="e.g. 395001" />
              {errors.pincode && <p className="text-xs text-red-500 mt-1">{errors.pincode}</p>}
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Rohini ID <span className="text-gray-400 font-normal">(printed on pre-auth forms)</span></label>
              <input name="rohiniId" value={form.rohiniId} onChange={handleChange}
                placeholder="e.g. 8900080123456"
                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-primary-500 focus:border-primary-500" />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Final Bill Number Start</label>
              <input name="hospitalBillStartNo" value={form.hospitalBillStartNo}
                onChange={(e) => setForm(f => ({ ...f, hospitalBillStartNo: e.target.value.replace(/\D/g, '') }))}
                inputMode="numeric" placeholder="e.g. 000"
                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-primary-500 focus:border-primary-500" />
              <p className="text-xs text-gray-400 mt-1">
                Starting number for this hospital's auto-generated Final Bill numbers — digit count sets the padding, e.g. "000" → 001, 002 … 010, 011…
              </p>
            </div>
            <div className="md:col-span-2">
              <label className="block text-sm font-medium text-gray-700 mb-1">Final Bill Letterhead</label>
              <HospitalLetterhead hospitalId={isEdit ? id : null} initial={form} />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Hospital Logo</label>
              <HospitalImageUpload hospitalId={isEdit ? id : null} kind="logo" initial={form}
                hint="Printed at the top of final bills when no letterhead is uploaded." />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Hospital Sign &amp; Stamp</label>
              <HospitalImageUpload hospitalId={isEdit ? id : null} kind="sign-stamp" initial={form}
                hint="Printed in the hospital seal spots on pre-auth forms and above the authorised signatory on final bills. Crop it close to the stamp." />
            </div>
          </div>
        </div>

        {/* Doctors */}
        <div className="bg-white rounded-xl border border-gray-200 p-6 mb-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-lg font-semibold text-gray-800">Doctors</h2>
              <p className="text-xs text-gray-400 mt-0.5">Panel doctors associated with this hospital</p>
            </div>
            <button type="button" onClick={addDoctor}
              className="flex items-center gap-1.5 text-sm text-primary-600 hover:text-primary-700 font-medium border border-primary-200 hover:bg-primary-50 px-3 py-1.5 rounded-lg transition-colors">
              <HiOutlinePlus className="w-4 h-4" /> Add Doctor
            </button>
          </div>

          {form.doctors.length === 0 ? (
            <div className="border-2 border-dashed border-gray-200 rounded-xl py-8 text-center">
              <HiOutlineUserCircle className="w-10 h-10 text-gray-300 mx-auto mb-2" />
              <p className="text-sm text-gray-400">No doctors added yet</p>
              <button type="button" onClick={addDoctor}
                className="mt-3 text-sm text-primary-600 hover:text-primary-700 font-medium">
                + Add first doctor
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {form.doctors.map((doc, idx) => (
                <div key={idx} className="border border-gray-200 rounded-xl p-4 bg-gray-50/50">
                  <div className="flex items-center justify-between mb-3">
                    <div className="flex items-center gap-2">
                      <div className="w-7 h-7 rounded-full bg-primary-100 text-primary-700 flex items-center justify-center text-xs font-bold">
                        {idx + 1}
                      </div>
                      <span className="text-sm font-semibold text-gray-700">
                        {doc.name || `Doctor #${idx + 1}`}
                      </span>
                    </div>
                    <button type="button" onClick={() => removeDoctor(idx)}
                      className="p-1.5 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors">
                      <HiOutlineTrash className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-gray-600 mb-1">Doctor Name *</label>
                      <input
                        value={doc.name}
                        onChange={(e) => handleDoctorChange(idx, 'name', e.target.value)}
                        placeholder="e.g. Dr. Rajesh Patel"
                        className={inputCls(!!errors[`doctor_${idx}_name`])}
                      />
                      {errors[`doctor_${idx}_name`] && (
                        <p className="text-xs text-red-500 mt-1">{errors[`doctor_${idx}_name`]}</p>
                      )}
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-gray-600 mb-1">Specialization</label>
                      <input
                        value={doc.specialization}
                        onChange={(e) => handleDoctorChange(idx, 'specialization', e.target.value)}
                        placeholder="e.g. Cardiologist, Orthopaedic"
                        className={inputCls(false)}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-gray-600 mb-1">Mobile <span className="text-gray-400 font-normal">(10 digits)</span></label>
                      <input
                        value={doc.phone}
                        onChange={(e) => handleDoctorPhone(idx, e.target.value)}
                        inputMode="numeric"
                        maxLength={10}
                        placeholder="e.g. 9876543210"
                        className={inputCls(!!errors[`doctor_${idx}_phone`])}
                      />
                      {doc.phone && <p className="text-xs text-gray-400 mt-0.5">{doc.phone.length}/10 digits</p>}
                      {errors[`doctor_${idx}_phone`] && (
                        <p className="text-xs text-red-500 mt-1">{errors[`doctor_${idx}_phone`]}</p>
                      )}
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-gray-600 mb-1">Email</label>
                      <input
                        type="email"
                        value={doc.email}
                        onChange={(e) => handleDoctorChange(idx, 'email', e.target.value)}
                        placeholder="doctor@example.com"
                        className={inputCls(!!errors[`doctor_${idx}_email`])}
                      />
                      {errors[`doctor_${idx}_email`] && (
                        <p className="text-xs text-red-500 mt-1">{errors[`doctor_${idx}_email`]}</p>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Billing Services — super admin only */}
        {isSuperAdmin && (() => {
          const selectedVersion = form.rateVersions.find((v) => v._key === selectedVersionKey) || form.rateVersions[0];
          const billingServices = selectedVersion.billingServices || [];
          const base = form.rateVersions.find((v) => v.effectiveFromMonth === null);
          const datedVersions = form.rateVersions
            .filter((v) => v.effectiveFromMonth !== null)
            .slice()
            .sort((a, b) => toMonthInputValue(a.effectiveFromMonth).localeCompare(toMonthInputValue(b.effectiveFromMonth)));
          const chips = base ? [base, ...datedVersions] : datedVersions;
          return (
        <div className="bg-white rounded-xl border border-gray-200 p-6 mb-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-lg font-semibold text-gray-800">Billing Services</h2>
              <p className="text-xs text-gray-400 mt-0.5">Configure pricing and billing rules for this hospital</p>
            </div>
            <button type="button" onClick={addService}
              className="flex items-center gap-1.5 text-sm text-primary-600 hover:text-primary-700 font-medium border border-primary-200 hover:bg-primary-50 px-3 py-1.5 rounded-lg transition-colors">
              <HiOutlinePlus className="w-4 h-4" /> Add Service
            </button>
          </div>

          {/* Rate version switcher */}
          <div className="flex items-center gap-2 flex-wrap mb-2 pb-4 border-b border-gray-100">
            {chips.map((v) => {
              const isBase = v.effectiveFromMonth === null;
              const isSelected = v._key === selectedVersionKey;
              return (
                <button
                  key={v._key}
                  type="button"
                  onClick={() => handleSelectVersion(v._key)}
                  className={`flex items-center gap-1.5 pl-3 pr-2 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
                    isSelected ? 'bg-primary-600 text-white border-primary-600' : 'bg-white text-gray-600 border-gray-300 hover:bg-gray-50'
                  }`}
                >
                  {isBase ? 'Current rate (base)' : (formatMonthLabel(v.effectiveFromMonth) || 'New version')}
                  {!isBase && (
                    <span
                      role="button"
                      tabIndex={0}
                      title="Delete this rate version"
                      onClick={(e) => { e.stopPropagation(); handleDeleteVersion(v._key); }}
                      className={`p-0.5 rounded-full ${isSelected ? 'text-white/70 hover:text-white hover:bg-white/10' : 'text-gray-400 hover:text-red-500 hover:bg-red-50'}`}
                    >
                      <HiOutlineTrash className="w-3 h-3" />
                    </span>
                  )}
                </button>
              );
            })}
            <button type="button" onClick={handleAddRateChange}
              className="flex items-center gap-1 text-xs text-primary-600 hover:text-primary-700 font-semibold border border-primary-200 hover:bg-primary-50 pl-2.5 pr-3 py-1.5 rounded-full transition-colors">
              <HiOutlinePlus className="w-3.5 h-3.5" /> Add rate change
            </button>
          </div>

          {/* Apply-from-month control for the selected dated version */}
          {selectedVersion.effectiveFromMonth === null ? (
            <p className="text-xs text-gray-400 mb-4">This is the current/base rate — it applies to all months before the earliest dated version above.</p>
          ) : (
            <div className="flex items-center gap-3 mb-4">
              <label className="text-xs font-medium text-gray-600">Apply from month</label>
              <input
                type="month"
                value={toMonthInputValue(selectedVersion.effectiveFromMonth)}
                onChange={(e) => handleVersionMonthChange(e.target.value)}
                className="px-3 py-1.5 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-primary-500 focus:border-primary-500"
              />
              <span className="text-xs text-gray-400">Services below apply from this month onward, until a newer version takes over.</span>
            </div>
          )}

          {billingServices.length === 0 && (
            <div className="border-2 border-dashed border-gray-200 rounded-xl py-10 text-center">
              <p className="text-sm text-gray-400">No billing services configured for this rate version.</p>
              <button type="button" onClick={addService}
                className="mt-2 text-sm text-primary-600 hover:text-primary-700 font-medium">+ Add first service</button>
            </div>
          )}

          {billingServices.map((svc, idx) => {
            const showSlabs = svc.billingType === 'per_claim_slab' ||
              (svc.billingType === 'fixed_monthly' && svc.overLimitBehavior === 'per_claim_slab');
            const svcSlabs = svc.slabs || [];
            return (
              <div key={idx} className="border border-gray-200 rounded-xl shadow-sm mb-4">
                {/* Card header */}
                <div className="flex items-center justify-between px-4 py-2.5 bg-gray-50 border-b border-gray-200 rounded-t-xl">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="w-6 h-6 rounded-full bg-primary-600 text-white text-xs font-bold flex items-center justify-center flex-shrink-0">
                      {idx + 1}
                    </span>
                    <span className="text-sm font-semibold text-gray-800 truncate">
                      {svc.serviceName || `Service #${idx + 1}`}
                    </span>
                    <span className="text-xs bg-white border border-gray-200 text-gray-500 px-2 py-0.5 rounded-full flex-shrink-0">
                      {svc.billingType === 'fixed_monthly' ? 'Fixed Monthly' :
                       svc.billingType === 'per_claim_slab' ? 'Per Claim Slab' :
                       svc.billingType === 'fixed_onetime' ? 'Fixed One-Time' : 'Percentage'}
                    </span>
                  </div>
                  <button type="button" onClick={() => removeService(idx)}
                    className="ml-3 p-1.5 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors flex-shrink-0">
                    <HiOutlineTrash className="w-4 h-4" />
                  </button>
                </div>

                <div className="px-4 py-3">
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3">

                  {/* Service Name — spans 2 cols */}
                  <div className="col-span-2">
                    <label className="block text-xs font-medium text-gray-500 mb-1">Service Name</label>
                    <SearchableSelect
                      options={serviceNames.map(s => ({ value: s.name, label: s.name }))}
                      value={svc.serviceName}
                      onChange={(val) => handleServiceChange(idx, 'serviceName', val)}
                      placeholder="— Select Service —"
                      searchPlaceholder="Search services..."
                      isLoading={dropdownDataLoading}
                      allowClear
                    />
                  </div>

                  {/* Billing Type */}
                  <div>
                    <label className="block text-xs font-medium text-gray-500 mb-1">Billing Type</label>
                    <SearchableSelect
                      options={BILLING_TYPE_OPTIONS}
                      value={svc.billingType}
                      onChange={(val) => handleServiceChange(idx, 'billingType', val)}
                      placeholder="Select type"
                    />
                  </div>

                  {/* Fixed Monthly: Fixed Amount (col 4) */}
                  {svc.billingType === 'fixed_monthly' && (
                    <div>
                      <label className="block text-xs font-medium text-gray-500 mb-1">Fixed Amount (Rs)</label>
                      <AmountInput value={svc.fixedAmount} onChange={(v) => handleServiceChange(idx, 'fixedAmount', v)}
                        className="w-full px-3 py-1.5 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-primary-500 focus:border-primary-500" />
                    </div>
                  )}

                  {/* Fixed Monthly: Row 2 — Claim Limit | When Exceeded | Per Claim + Ins Wise OR % fields */}
                  {svc.billingType === 'fixed_monthly' && (
                    <>
                      <div>
                        <label className="block text-xs font-medium text-gray-500 mb-1">Claim Limit <span className="text-gray-400">(0 = ∞)</span></label>
                        <AmountInput value={svc.claimLimit} onChange={(v) => handleServiceChange(idx, 'claimLimit', v)}
                          className="w-full px-3 py-1.5 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-primary-500 focus:border-primary-500" />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-gray-500 mb-1">When Exceeded</label>
                        <SearchableSelect
                          options={OVER_LIMIT_OPTIONS}
                          value={svc.overLimitBehavior}
                          onChange={(val) => handleServiceChange(idx, 'overLimitBehavior', val)}
                          placeholder="Select behavior"
                        />
                      </div>

                      {svc.overLimitBehavior === 'per_claim' && (
                        <>
                          <div>
                            <label className="block text-xs font-medium text-gray-500 mb-1">Per Claim (Rs)</label>
                            <AmountInput value={svc.overLimitPerClaimAmount} onChange={(v) => handleServiceChange(idx, 'overLimitPerClaimAmount', v)}
                              className="w-full px-3 py-1.5 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-primary-500 focus:border-primary-500" />
                          </div>
                          <div className="flex items-center gap-2 pt-5">
                            <input type="checkbox" id={`ins-wise-${idx}`}
                              checked={Boolean(svc.overLimitInsuranceWise)}
                              onChange={(e) => handleServiceChange(idx, 'overLimitInsuranceWise', e.target.checked)}
                              className="w-4 h-4 rounded text-primary-600 border-gray-300 focus:ring-primary-500 cursor-pointer" />
                            <label htmlFor={`ins-wise-${idx}`} className="text-xs font-medium text-gray-600 cursor-pointer select-none">Insurance Wise</label>
                          </div>
                        </>
                      )}

                      {svc.overLimitBehavior === 'percentage' && (
                        <>
                          <div>
                            <label className="block text-xs font-medium text-gray-500 mb-1">Calc Basis</label>
                            <SearchableSelect
                              options={CALC_BASIS_OPTIONS}
                              value={svc.calculationBasis}
                              onChange={(val) => handleServiceChange(idx, 'calculationBasis', val)}
                              placeholder="Select basis"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-medium text-gray-500 mb-1">Rate (%)</label>
                            <input type="number" step="0.01" min="0" max="100" value={svc.percentageRate}
                              onChange={(e) => handleServiceChange(idx, 'percentageRate', Number(e.target.value))}
                              placeholder="e.g. 2.5"
                              className="w-full px-3 py-1.5 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-primary-500 focus:border-primary-500" />
                          </div>
                        </>
                      )}
                    </>
                  )}

                  {/* Fixed Monthly + per_claim + Insurance Wise: horizontal panel */}
                  {svc.billingType === 'fixed_monthly' && svc.overLimitBehavior === 'per_claim' && svc.overLimitInsuranceWise && (() => {
                    const selectedIds = svc.overLimitInsurerIds || [];
                    const selectedTpaIds = svc.overLimitTpaIds || [];
                    const olKey = `ol-${idx}`;
                    const olTpaKey = `ol-tpa-${idx}`;
                    const filtered = insurers.filter(i =>
                      (i.name || '').toLowerCase().includes((insurerDropdownOpen === olKey ? insurerSearch : '').toLowerCase())
                    );
                    const filteredIds = filtered.map(i => i.id || i._id);
                    const allSelected = filteredIds.length > 0 && filteredIds.every(id => selectedIds.includes(id));
                    const filteredTpas = tpas.filter(t =>
                      (t.name || '').toLowerCase().includes((tpaDropdownOpen === olTpaKey ? tpaSearch : '').toLowerCase())
                    );
                    const filteredTpaIds = filteredTpas.map(t => t.id || t._id);
                    const allTpasSelected = filteredTpaIds.length > 0 && filteredTpaIds.every(id => selectedTpaIds.includes(id));
                    const totalCount = selectedIds.length + selectedTpaIds.length;
                    return (
                      <div className="col-span-2 md:col-span-4">
                        <div className="bg-primary-50/60 border border-primary-100 rounded-xl p-3 space-y-3">
                          {/* Insurance Companies */}
                          <div>
                            <div className="flex items-center gap-3 flex-wrap">
                              <span className="text-xs font-medium text-primary-700 flex-shrink-0">Insurance Companies</span>
                              {selectedIds.length > 0 && (
                                <span className="text-xs bg-primary-600 text-white px-2 py-0.5 rounded-full font-medium flex-shrink-0">{selectedIds.length} selected</span>
                              )}
                              {selectedIds.map(id => {
                                const ins = insurers.find(i => (i.id || i._id) === id);
                                return (
                                  <span key={id} className="inline-flex items-center gap-1 bg-white border border-primary-200 text-primary-700 text-xs font-medium px-2 py-0.5 rounded-full">
                                    {ins?.name || id}
                                    <button type="button" onClick={() => toggleInsurer(idx, id)} className="ml-0.5 text-primary-400 hover:text-primary-700 leading-none">&times;</button>
                                  </span>
                                );
                              })}
                            </div>
                            <div className="mt-2">
                              <div className="relative">
                                <input type="text" placeholder="Search insurance company..."
                                  value={insurerDropdownOpen === olKey ? insurerSearch : ''}
                                  onFocus={() => { setInsurerDropdownOpen(olKey); setInsurerSearch(''); }}
                                  onChange={(e) => setInsurerSearch(e.target.value)}
                                  onBlur={() => setTimeout(() => setInsurerDropdownOpen(null), 150)}
                                  className="w-full px-3 py-1.5 bg-white border border-primary-200 rounded-lg text-sm focus:ring-2 focus:ring-primary-500 focus:border-primary-500 placeholder-gray-400" />
                                {insurerDropdownOpen === olKey && (
                                  <div className="absolute top-full mt-1 left-0 right-0 z-30 bg-white border border-gray-200 rounded-xl shadow-xl max-h-48 overflow-y-auto">
                                    {filtered.length === 0 ? <p className="text-xs text-gray-400 px-4 py-3">No results</p> : (
                                      <>
                                        <button type="button" onMouseDown={(e) => { e.preventDefault(); selectAllInsurers(idx, filteredIds); }}
                                          className="w-full text-left px-4 py-2 text-sm flex items-center gap-2.5 border-b border-gray-100 bg-gray-50 hover:bg-primary-50 text-primary-700 font-semibold transition-colors">
                                          <span className={`w-4 h-4 rounded border-2 flex-shrink-0 flex items-center justify-center text-xs ${allSelected ? 'bg-primary-600 border-primary-600 text-white' : 'border-gray-300 bg-white'}`}>{allSelected && '✓'}</span>
                                          {allSelected ? 'Deselect All' : 'Select All'}
                                        </button>
                                        {filtered.map(ins => {
                                          const insId = ins.id || ins._id;
                                          const isSelected = selectedIds.includes(insId);
                                          return (
                                            <button key={insId} type="button" onMouseDown={(e) => { e.preventDefault(); toggleInsurer(idx, insId); }}
                                              className={`w-full text-left px-4 py-2 text-sm flex items-center gap-2.5 transition-colors ${isSelected ? 'bg-primary-50 text-primary-700 font-medium' : 'text-gray-700 hover:bg-gray-50'}`}>
                                              <span className={`w-4 h-4 rounded border-2 flex-shrink-0 flex items-center justify-center text-xs ${isSelected ? 'bg-primary-600 border-primary-600 text-white' : 'border-gray-300 bg-white'}`}>{isSelected && '✓'}</span>
                                              {ins.name}
                                            </button>
                                          );
                                        })}
                                      </>
                                    )}
                                  </div>
                                )}
                              </div>
                            </div>
                          </div>
                          {/* TPAs */}
                          <div className="border-t border-primary-100 pt-3">
                            <div className="flex items-center gap-3 flex-wrap">
                              <span className="text-xs font-medium text-primary-700 flex-shrink-0">TPAs</span>
                              {selectedTpaIds.length > 0 && (
                                <span className="text-xs bg-primary-600 text-white px-2 py-0.5 rounded-full font-medium flex-shrink-0">{selectedTpaIds.length} selected</span>
                              )}
                              {selectedTpaIds.map(id => {
                                const tpa = tpas.find(t => (t.id || t._id) === id);
                                return (
                                  <span key={id} className="inline-flex items-center gap-1 bg-white border border-primary-200 text-primary-700 text-xs font-medium px-2 py-0.5 rounded-full">
                                    {tpa?.name || id}
                                    <button type="button" onClick={() => toggleTpa(idx, id)} className="ml-0.5 text-primary-400 hover:text-primary-700 leading-none">&times;</button>
                                  </span>
                                );
                              })}
                            </div>
                            <div className="flex gap-2 mt-2">
                              <div className="relative flex-1">
                                <input type="text" placeholder="Search TPA..."
                                  value={tpaDropdownOpen === olTpaKey ? tpaSearch : ''}
                                  onFocus={() => { setTpaDropdownOpen(olTpaKey); setTpaSearch(''); }}
                                  onChange={(e) => setTpaSearch(e.target.value)}
                                  onBlur={() => setTimeout(() => setTpaDropdownOpen(null), 150)}
                                  className="w-full px-3 py-1.5 bg-white border border-primary-200 rounded-lg text-sm focus:ring-2 focus:ring-primary-500 focus:border-primary-500 placeholder-gray-400" />
                                {tpaDropdownOpen === olTpaKey && (
                                  <div className="absolute top-full mt-1 left-0 right-0 z-30 bg-white border border-gray-200 rounded-xl shadow-xl max-h-48 overflow-y-auto">
                                    {filteredTpas.length === 0 ? <p className="text-xs text-gray-400 px-4 py-3">No results</p> : (
                                      <>
                                        <button type="button" onMouseDown={(e) => { e.preventDefault(); selectAllTpas(idx, filteredTpaIds); }}
                                          className="w-full text-left px-4 py-2 text-sm flex items-center gap-2.5 border-b border-gray-100 bg-gray-50 hover:bg-primary-50 text-primary-700 font-semibold transition-colors">
                                          <span className={`w-4 h-4 rounded border-2 flex-shrink-0 flex items-center justify-center text-xs ${allTpasSelected ? 'bg-primary-600 border-primary-600 text-white' : 'border-gray-300 bg-white'}`}>{allTpasSelected && '✓'}</span>
                                          {allTpasSelected ? 'Deselect All' : 'Select All'}
                                        </button>
                                        {filteredTpas.map(tpa => {
                                          const tpaId = tpa.id || tpa._id;
                                          const isSelected = selectedTpaIds.includes(tpaId);
                                          return (
                                            <button key={tpaId} type="button" onMouseDown={(e) => { e.preventDefault(); toggleTpa(idx, tpaId); }}
                                              className={`w-full text-left px-4 py-2 text-sm flex items-center gap-2.5 transition-colors ${isSelected ? 'bg-primary-50 text-primary-700 font-medium' : 'text-gray-700 hover:bg-gray-50'}`}>
                                              <span className={`w-4 h-4 rounded border-2 flex-shrink-0 flex items-center justify-center text-xs ${isSelected ? 'bg-primary-600 border-primary-600 text-white' : 'border-gray-300 bg-white'}`}>{isSelected && '✓'}</span>
                                              {tpa.name}
                                            </button>
                                          );
                                        })}
                                      </>
                                    )}
                                  </div>
                                )}
                              </div>
                              {totalCount > 0 && (
                                <div className="bg-white border border-primary-200 rounded-lg px-3 py-1.5 flex items-center gap-3 whitespace-nowrap flex-shrink-0">
                                  <span className="text-xs text-gray-500">{totalCount} × Rs {formatINR(svc.overLimitPerClaimAmount || 0)}</span>
                                  <span className="text-sm font-bold text-primary-700">Rs {formatINR(totalCount * (svc.overLimitPerClaimAmount || 0))}</span>
                                </div>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })()}

                  {/* Fixed One-Time */}
                  {svc.billingType === 'fixed_onetime' && (() => {
                    const selectedIds = svc.overLimitInsurerIds || [];
                    const selectedTpaIds = svc.overLimitTpaIds || [];
                    const isInsWise = Boolean(svc.overLimitInsuranceWise);
                    const filtered = insurers.filter(i =>
                      (i.name || '').toLowerCase().includes((insurerDropdownOpen === idx ? insurerSearch : '').toLowerCase())
                    );
                    const filteredIds = filtered.map(i => i.id || i._id);
                    const allSelected = filteredIds.length > 0 && filteredIds.every(id => selectedIds.includes(id));
                    const tpaKey = `bt-tpa-${idx}`;
                    const filteredTpas = tpas.filter(t =>
                      (t.name || '').toLowerCase().includes((tpaDropdownOpen === tpaKey ? tpaSearch : '').toLowerCase())
                    );
                    const filteredTpaIds = filteredTpas.map(t => t.id || t._id);
                    const allTpasSelected = filteredTpaIds.length > 0 && filteredTpaIds.every(id => selectedTpaIds.includes(id));
                    const totalCount = selectedIds.length + selectedTpaIds.length;
                    return (
                      <>
                        <div>
                          <label className="block text-xs font-medium text-gray-500 mb-1">{isInsWise ? 'Per Company (Rs)' : 'Fixed Amount (Rs)'}</label>
                          <AmountInput value={svc.fixedAmount} onChange={(v) => handleServiceChange(idx, 'fixedAmount', v)}
                            className="w-full px-3 py-1.5 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-primary-500 focus:border-primary-500" />
                        </div>
                        <div className="flex items-center gap-2 pt-5">
                          <input type="checkbox" id={`ins-wise-bt-${idx}`} checked={isInsWise}
                            onChange={(e) => {
                              updateSelectedVersionServices((services) => {
                                const next = [...services];
                                next[idx] = {
                                  ...next[idx],
                                  overLimitInsuranceWise: e.target.checked,
                                  overLimitInsurerIds: e.target.checked ? (next[idx].overLimitInsurerIds || []) : [],
                                  overLimitTpaIds: e.target.checked ? (next[idx].overLimitTpaIds || []) : [],
                                };
                                return next;
                              });
                            }}
                            className="w-4 h-4 rounded text-primary-600 border-gray-300 focus:ring-primary-500 cursor-pointer" />
                          <label htmlFor={`ins-wise-bt-${idx}`} className="text-xs font-medium text-gray-600 cursor-pointer select-none">Insurance Wise</label>
                        </div>

                        {isInsWise && (
                          <div className="col-span-2 md:col-span-4">
                            <div className="bg-primary-50/60 border border-primary-100 rounded-xl p-3 space-y-3">
                              {/* Insurance Companies */}
                              <div>
                                <div className="flex items-center gap-3 flex-wrap mb-2">
                                  <span className="text-xs font-medium text-primary-700 flex-shrink-0">Insurance Companies</span>
                                  {selectedIds.length > 0 && (
                                    <span className="text-xs bg-primary-600 text-white px-2 py-0.5 rounded-full font-medium flex-shrink-0">{selectedIds.length} selected</span>
                                  )}
                                  {selectedIds.map(id => {
                                    const ins = insurers.find(i => (i.id || i._id) === id);
                                    return (
                                      <span key={id} className="inline-flex items-center gap-1 bg-white border border-primary-200 text-primary-700 text-xs font-medium px-2 py-0.5 rounded-full">
                                        {ins?.name || id}
                                        <button type="button" onClick={() => toggleInsurer(idx, id)} className="ml-0.5 text-primary-400 hover:text-primary-700 leading-none">&times;</button>
                                      </span>
                                    );
                                  })}
                                </div>
                                <div className="relative">
                                  <input type="text" placeholder="Search insurance company..."
                                    value={insurerDropdownOpen === idx ? insurerSearch : ''}
                                    onFocus={() => { setInsurerDropdownOpen(idx); setInsurerSearch(''); }}
                                    onChange={(e) => setInsurerSearch(e.target.value)}
                                    onBlur={() => setTimeout(() => setInsurerDropdownOpen(null), 150)}
                                    className="w-full px-3 py-1.5 bg-white border border-primary-200 rounded-lg text-sm focus:ring-2 focus:ring-primary-500 focus:border-primary-500 placeholder-gray-400" />
                                  {insurerDropdownOpen === idx && (
                                    <div className="absolute top-full mt-1 left-0 right-0 z-30 bg-white border border-gray-200 rounded-xl shadow-xl max-h-48 overflow-y-auto">
                                      {filtered.length === 0 ? <p className="text-xs text-gray-400 px-4 py-3">No results</p> : (
                                        <>
                                          <button type="button" onMouseDown={(e) => { e.preventDefault(); selectAllInsurers(idx, filteredIds); }}
                                            className="w-full text-left px-4 py-2 text-sm flex items-center gap-2.5 border-b border-gray-100 bg-gray-50 hover:bg-primary-50 text-primary-700 font-semibold transition-colors">
                                            <span className={`w-4 h-4 rounded border-2 flex-shrink-0 flex items-center justify-center text-xs ${allSelected ? 'bg-primary-600 border-primary-600 text-white' : 'border-gray-300 bg-white'}`}>{allSelected && '✓'}</span>
                                            {allSelected ? 'Deselect All' : 'Select All'}
                                          </button>
                                          {filtered.map(ins => {
                                            const insId = ins.id || ins._id;
                                            const isSelected = selectedIds.includes(insId);
                                            return (
                                              <button key={insId} type="button" onMouseDown={(e) => { e.preventDefault(); toggleInsurer(idx, insId); }}
                                                className={`w-full text-left px-4 py-2 text-sm flex items-center gap-2.5 transition-colors ${isSelected ? 'bg-primary-50 text-primary-700 font-medium' : 'text-gray-700 hover:bg-gray-50'}`}>
                                                <span className={`w-4 h-4 rounded border-2 flex-shrink-0 flex items-center justify-center text-xs ${isSelected ? 'bg-primary-600 border-primary-600 text-white' : 'border-gray-300 bg-white'}`}>{isSelected && '✓'}</span>
                                                {ins.name}
                                              </button>
                                            );
                                          })}
                                        </>
                                      )}
                                    </div>
                                  )}
                                </div>
                              </div>
                              {/* TPAs */}
                              <div className="border-t border-primary-100 pt-3">
                                <div className="flex items-center gap-3 flex-wrap mb-2">
                                  <span className="text-xs font-medium text-primary-700 flex-shrink-0">TPAs</span>
                                  {selectedTpaIds.length > 0 && (
                                    <span className="text-xs bg-primary-600 text-white px-2 py-0.5 rounded-full font-medium flex-shrink-0">{selectedTpaIds.length} selected</span>
                                  )}
                                  {selectedTpaIds.map(id => {
                                    const tpa = tpas.find(t => (t.id || t._id) === id);
                                    return (
                                      <span key={id} className="inline-flex items-center gap-1 bg-white border border-primary-200 text-primary-700 text-xs font-medium px-2 py-0.5 rounded-full">
                                        {tpa?.name || id}
                                        <button type="button" onClick={() => toggleTpa(idx, id)} className="ml-0.5 text-primary-400 hover:text-primary-700 leading-none">&times;</button>
                                      </span>
                                    );
                                  })}
                                </div>
                                <div className="flex gap-2">
                                  <div className="relative flex-1">
                                    <input type="text" placeholder="Search TPA..."
                                      value={tpaDropdownOpen === tpaKey ? tpaSearch : ''}
                                      onFocus={() => { setTpaDropdownOpen(tpaKey); setTpaSearch(''); }}
                                      onChange={(e) => setTpaSearch(e.target.value)}
                                      onBlur={() => setTimeout(() => setTpaDropdownOpen(null), 150)}
                                      className="w-full px-3 py-1.5 bg-white border border-primary-200 rounded-lg text-sm focus:ring-2 focus:ring-primary-500 focus:border-primary-500 placeholder-gray-400" />
                                    {tpaDropdownOpen === tpaKey && (
                                      <div className="absolute top-full mt-1 left-0 right-0 z-30 bg-white border border-gray-200 rounded-xl shadow-xl max-h-48 overflow-y-auto">
                                        {filteredTpas.length === 0 ? <p className="text-xs text-gray-400 px-4 py-3">No results</p> : (
                                          <>
                                            <button type="button" onMouseDown={(e) => { e.preventDefault(); selectAllTpas(idx, filteredTpaIds); }}
                                              className="w-full text-left px-4 py-2 text-sm flex items-center gap-2.5 border-b border-gray-100 bg-gray-50 hover:bg-primary-50 text-primary-700 font-semibold transition-colors">
                                              <span className={`w-4 h-4 rounded border-2 flex-shrink-0 flex items-center justify-center text-xs ${allTpasSelected ? 'bg-primary-600 border-primary-600 text-white' : 'border-gray-300 bg-white'}`}>{allTpasSelected && '✓'}</span>
                                              {allTpasSelected ? 'Deselect All' : 'Select All'}
                                            </button>
                                            {filteredTpas.map(tpa => {
                                              const tpaId = tpa.id || tpa._id;
                                              const isSelected = selectedTpaIds.includes(tpaId);
                                              return (
                                                <button key={tpaId} type="button" onMouseDown={(e) => { e.preventDefault(); toggleTpa(idx, tpaId); }}
                                                  className={`w-full text-left px-4 py-2 text-sm flex items-center gap-2.5 transition-colors ${isSelected ? 'bg-primary-50 text-primary-700 font-medium' : 'text-gray-700 hover:bg-gray-50'}`}>
                                                  <span className={`w-4 h-4 rounded border-2 flex-shrink-0 flex items-center justify-center text-xs ${isSelected ? 'bg-primary-600 border-primary-600 text-white' : 'border-gray-300 bg-white'}`}>{isSelected && '✓'}</span>
                                                  {tpa.name}
                                                </button>
                                              );
                                            })}
                                          </>
                                        )}
                                      </div>
                                    )}
                                  </div>
                                  {totalCount > 0 && (
                                    <div className="bg-white border border-primary-200 rounded-lg px-3 py-1.5 flex items-center gap-3 whitespace-nowrap flex-shrink-0">
                                      <span className="text-xs text-gray-500">{totalCount} × Rs {formatINR(svc.fixedAmount || 0)}</span>
                                      <span className="text-sm font-bold text-primary-700">Rs {formatINR(totalCount * (svc.fixedAmount || 0))}</span>
                                    </div>
                                  )}
                                </div>
                              </div>
                            </div>
                          </div>
                        )}
                      </>
                    );
                  })()}

                  {/* Percentage standalone */}
                  {svc.billingType === 'percentage' && (
                    <>
                      <div>
                        <label className="block text-xs font-medium text-gray-500 mb-1">Calc Basis</label>
                        <SearchableSelect
                          options={CALC_BASIS_OPTIONS}
                          value={svc.calculationBasis}
                          onChange={(val) => handleServiceChange(idx, 'calculationBasis', val)}
                          placeholder="Select basis"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-gray-500 mb-1">Rate (%)</label>
                        <input type="number" step="0.01" min="0" max="100" value={svc.percentageRate}
                          onChange={(e) => handleServiceChange(idx, 'percentageRate', Number(e.target.value))}
                          placeholder="e.g. 2.5"
                          className="w-full px-3 py-1.5 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-primary-500 focus:border-primary-500" />
                      </div>
                    </>
                  )}

                  {/* Slab: Calculation Basis */}
                  {showSlabs && (
                    <div>
                      <label className="block text-xs font-medium text-gray-500 mb-1">Calc Basis</label>
                      <SearchableSelect
                        options={CALC_BASIS_OPTIONS}
                        value={svc.calculationBasis}
                        onChange={(val) => handleServiceChange(idx, 'calculationBasis', val)}
                        placeholder="Select basis"
                      />
                    </div>
                  )}
                </div>

                {/* Slab section — Slab Wise or Incremental */}
                {showSlabs && (
                  <div className="mt-3 bg-gray-50/70 border border-gray-200 rounded-xl p-3">
                    {/* Mode toggle */}
                    {(() => {
                      const slabMode = (svc.slabMode === 'both') ? 'both' : 'slab_wise';
                      const showSlabTable = true;
                      const showIncremental = slabMode === 'both';
                      return (
                        <>
                          <div className="flex items-center justify-between mb-3">
                            <span className="text-xs font-semibold text-gray-600 uppercase tracking-wide">Slab Configuration</span>
                            <div className="flex rounded-lg border border-gray-200 overflow-hidden text-xs font-medium">
                              {[
                                { value: 'slab_wise', label: 'Slab Wise' },
                                { value: 'both', label: 'Both' },
                              ].map((opt, i) => (
                                <button
                                  key={opt.value}
                                  type="button"
                                  onClick={() => handleServiceChange(idx, 'slabMode', opt.value)}
                                  className={`px-3 py-1.5 transition-colors ${i > 0 ? 'border-l border-gray-200' : ''} ${
                                    slabMode === opt.value
                                      ? 'bg-primary-600 text-white'
                                      : 'bg-white text-gray-600 hover:bg-gray-50'
                                  }`}
                                >
                                  {opt.label}
                                </button>
                              ))}
                            </div>
                          </div>

                          {showSlabTable && (
                            <div className={showIncremental ? 'mb-4' : ''}>
                              <div className="flex items-center justify-between mb-2">
                                <span className="text-xs text-gray-500 font-medium">Slab Tiers</span>
                                <button type="button" onClick={() => addSlab(idx)}
                                  className="flex items-center gap-1 text-xs text-primary-600 hover:text-primary-700 font-medium border border-primary-200 hover:bg-primary-50 px-2.5 py-1 rounded-lg transition-colors">
                                  <HiOutlinePlus className="w-3 h-3" /> Add Tier
                                </button>
                              </div>
                              {svcSlabs.length === 0 ? (
                                <p className="text-xs text-gray-400 text-center py-3 border border-dashed border-gray-200 rounded-lg">
                                  No slab tiers defined. Click "+ Add Tier" to add one.
                                </p>
                              ) : (
                                <div className="space-y-2">
                                  <div className="grid grid-cols-[1fr_1fr_1fr_2rem] gap-2 px-1">
                                    <span className="text-xs font-medium text-gray-500">From (Rs)</span>
                                    <span className="text-xs font-medium text-gray-500">To (Rs)</span>
                                    <span className="text-xs font-medium text-gray-500">Price (Rs)</span>
                                    <span></span>
                                  </div>
                                  {svcSlabs.map((slab, slabIdx) => (
                                    <div key={slabIdx} className="grid grid-cols-[1fr_1fr_1fr_2rem] gap-2 items-center">
                                      <AmountInput value={slab.rangeStart} onChange={(v) => handleSlabChange(idx, slabIdx, 'rangeStart', v)} placeholder="0"
                                        className="w-full px-2.5 py-1.5 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-primary-500 focus:border-primary-500" />
                                      <AmountInput value={slab.rangeEnd} onChange={(v) => handleSlabChange(idx, slabIdx, 'rangeEnd', v)} placeholder="50,000"
                                        className="w-full px-2.5 py-1.5 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-primary-500 focus:border-primary-500" />
                                      <AmountInput value={slab.price} onChange={(v) => handleSlabChange(idx, slabIdx, 'price', v)} placeholder="2,000"
                                        className="w-full px-2.5 py-1.5 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-primary-500 focus:border-primary-500" />
                                      <button type="button" onClick={() => removeSlab(idx, slabIdx)}
                                        className="flex items-center justify-center p-1 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors">
                                        <HiOutlineTrash className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          )}

                          {showIncremental && (
                            <div>
                              {showSlabTable && <div className="border-t border-gray-100 pt-4 mb-2"><span className="text-xs text-gray-500 font-medium">Incremental Rule</span></div>}
                              <p className="text-xs text-gray-400 mb-2">e.g. Starting from Rs 0 → every Rs 50,000 → charge Rs 500</p>
                              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                                <div>
                                  <label className="block text-xs font-medium text-gray-600 mb-1">Starting From (Rs)</label>
                                  <AmountInput value={svc.slabRangeStart || 0} onChange={(v) => handleServiceChange(idx, 'slabRangeStart', v)} placeholder="0"
                                    className="w-full px-2.5 py-1.5 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-primary-500 focus:border-primary-500" />
                                </div>
                                <div>
                                  <label className="block text-xs font-medium text-gray-600 mb-1">Every (Rs)</label>
                                  <AmountInput value={svc.slabIncrementRange || 0} onChange={(v) => handleServiceChange(idx, 'slabIncrementRange', v)} placeholder="50,000"
                                    className="w-full px-2.5 py-1.5 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-primary-500 focus:border-primary-500" />
                                </div>
                                <div>
                                  <label className="block text-xs font-medium text-gray-600 mb-1">Charge (Rs)</label>
                                  <AmountInput value={svc.slabIncrementPrice || 0} onChange={(v) => handleServiceChange(idx, 'slabIncrementPrice', v)} placeholder="500"
                                    className="w-full px-2.5 py-1.5 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-primary-500 focus:border-primary-500" />
                                </div>
                              </div>
                              {(svc.slabIncrementRange > 0 && svc.slabIncrementPrice > 0) && (
                                <div className="mt-2 bg-primary-50 border border-primary-100 rounded-lg px-4 py-2.5">
                                  <p className="text-xs text-gray-600">
                                    For every <span className="font-semibold text-primary-700">Rs {formatINR(svc.slabIncrementRange)}</span> above <span className="font-semibold text-primary-700">Rs {formatINR(svc.slabRangeStart || 0)}</span>, charge <span className="font-semibold text-primary-700">Rs {formatINR(svc.slabIncrementPrice)}</span>
                                  </p>
                                </div>
                              )}
                            </div>
                          )}
                        </>
                      );
                    })()}
                  </div>
                )}
                </div>
              </div>
            );
          })}
        </div>
          );
        })()}

        {/* Actions */}
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-3">
            <button type="submit" disabled={loading}
              className="bg-primary-600 hover:bg-primary-700 text-white px-6 py-2.5 rounded-lg text-sm font-medium transition-colors disabled:opacity-50">
              {loading ? 'Saving...' : isEdit ? 'Update Hospital' : 'Create Hospital'}
            </button>
            <button type="button" onClick={() => navigate('/hospitals')}
              className="bg-white border border-gray-300 text-gray-700 px-6 py-2.5 rounded-lg text-sm font-medium hover:bg-gray-50">
              Cancel
            </button>
          </div>
          {isEdit && (
            <button type="button" onClick={() => navigate(`/hospitals/${id}/proposal`)}
              className="inline-flex items-center gap-2 bg-indigo-50 border border-indigo-200 text-indigo-700 hover:bg-indigo-100 px-4 py-2.5 rounded-lg text-sm font-medium transition-colors">
              <HiOutlineDocumentDuplicate className="w-4 h-4" /> Generate Proposal
            </button>
          )}
        </div>
      </form>
    </div>
  );
};

export default HospitalForm;
