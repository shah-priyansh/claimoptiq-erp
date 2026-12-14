import React, { useEffect, useState } from 'react';
import { HiOutlineX, HiOutlinePlus, HiOutlineTrash, HiOutlineDownload } from 'react-icons/hi';
import { toast } from 'react-toastify';
import DateInput from '../../components/ui/DateInput';
import SearchableSelect from '../../components/ui/SearchableSelect';
import AmountInput from '../../components/AmountInput';
import { getHospitalFinalBillAPI, saveHospitalFinalBillAPI, getRoomTypeValuesAPI, getBillParticularsValuesAPI, getBillDescriptionValuesAPI, getBillRemarksValuesAPI, getHospitalFinalBillPdfURL, getNextHospitalBillNumberAPI, updateClaimAPI } from '../../services/api';
import { formatCurrency, formatINRWords, round2 } from '../../utils/format';
import { BILL_CATEGORIES, billItemCategory, inferBillCategory } from '../../utils/finalBillCategories';

const todayIso = () => new Date().toISOString().slice(0, 10);
// `autoCategory`: the category follows the particulars text until the
// operator picks one by hand.
const blankItem = () => ({ category: 'other', autoCategory: true, itemDate: '', particulars: '', description: '', rate: 0, qtyRaw: '1' });
const blankPayment = () => ({ date: todayIso(), voucherNo: '', type: 'Receipt', mode: 'Cash', amount: 0 });
const PAYMENT_TYPES = { cashless: 'Cashless', cashless_anywhere: 'Cashless', reimbursement: 'Reimbursement' };
const PAYMENT_MODES = ['Cash', 'Card', 'UPI', 'Cheque', 'NEFT / RTGS'];

// Same rule as the backend (parseLineQty): a value with "%" computes that
// percent of Rate, otherwise it's a plain multiplier. Mirrored here purely
// for live totals while the operator types — the server recomputes on save.
const parseQty = (raw) => {
  const s = String(raw ?? '1').trim();
  const isPercent = s.includes('%');
  const n = parseFloat(s.replace('%', ''));
  const value = Number.isFinite(n) ? n : (isPercent ? 0 : 1);
  return { isPercent, value };
};
const lineAmount = (rate, qtyRaw) => {
  const { isPercent, value } = parseQty(qtyRaw);
  const r = Number(rate) || 0;
  return round2(isPercent ? (r * value) / 100 : r * value);
};

const labelCls = 'block text-[11px] font-semibold text-gray-400 uppercase tracking-wider mb-1.5';
const inputCls = 'w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:ring-2 focus:ring-primary-500 focus:border-primary-500 bg-white transition-colors';
const roInputCls = `${inputCls} bg-gray-50 text-gray-600`;
const smallInputCls = 'px-2 py-1 border border-gray-200 rounded-lg text-sm text-right focus:ring-2 focus:ring-primary-500 focus:border-primary-500';

// New-bill defaults, pre-filled from the claim where the IPD format allows.
const emptyForm = (claim) => ({
  billDate: todayIso(), billTime: '', billType: 'final', invoiceNo: '', uhid: '',
  opdNo: '', indoorNo: '', roomType: '', roomNo: '',
  patientDob: '', patientAge: '', gender: '',
  billedTo: '', refDoctor: '', procedureName: claim?.surgeryName || '',
  paymentType: PAYMENT_TYPES[claim?.claimType] || '', claimAuthNo: claim?.ccnNo || '',
  dateOfAdmit: (claim?.dateOfAdmit || '').slice(0, 10) || '', admitTime: '',
  dateOfDischarge: (claim?.dateOfDischarge || '').slice(0, 10) || '', dischargeTime: '',
  discountIsPercent: false, discountValue: 0, gstPercent: 0, advancePaid: 0,
  payments: [], dietNote: true, remarks: '', items: [blankItem()],
});

const Section = ({ title, children }) => (
  <div>
    <p className="text-xs font-semibold text-gray-600 uppercase tracking-wider mb-2">{title}</p>
    <div className="grid grid-cols-1 md:grid-cols-3 gap-x-4 gap-y-3">{children}</div>
  </div>
);
const Field = ({ label, children }) => (
  <div>
    <label className={labelCls}>{label}</label>
    {children}
  </div>
);

const HospitalFinalBillModal = ({ open, claim, onClose, onSaved }) => {
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [existingBillNo, setExistingBillNo] = useState('');
  const [nextBillPreview, setNextBillPreview] = useState('');
  const [roomTypeValues, setRoomTypeValues] = useState([]);
  const [particularsValues, setParticularsValues] = useState([]);
  const [descriptionValues, setDescriptionValues] = useState([]);
  const [remarksValues, setRemarksValues] = useState([]);
  const [form, setForm] = useState(null);

  useEffect(() => {
    if (!open || !claim?._id) return;
    let cancelled = false;
    setLoading(true);
    setNextBillPreview('');
    getRoomTypeValuesAPI().then(({ data }) => { if (!cancelled) setRoomTypeValues(data || []); }).catch(() => {});
    getBillParticularsValuesAPI().then(({ data }) => { if (!cancelled) setParticularsValues(data || []); }).catch(() => {});
    getBillDescriptionValuesAPI().then(({ data }) => { if (!cancelled) setDescriptionValues(data || []); }).catch(() => {});
    getBillRemarksValuesAPI().then(({ data }) => { if (!cancelled) setRemarksValues(data || []); }).catch(() => {});
    getHospitalFinalBillAPI(claim._id)
      .then(({ data }) => {
        if (cancelled) return;
        setExistingBillNo(data.billNoFormatted || '');
        const base = emptyForm(claim);
        setForm({
          ...base,
          billDate: (data.billDate || '').slice(0, 10) || todayIso(),
          billTime: data.billTime || '',
          billType: data.billType === 'estimate' ? 'estimate' : 'final',
          invoiceNo: data.invoiceNo || '',
          uhid: data.uhid || '',
          opdNo: data.opdNo || '',
          indoorNo: data.indoorNo || '',
          roomType: data.roomType || '',
          roomNo: data.roomNo || '',
          patientDob: (data.patientDob || '').slice(0, 10) || '',
          patientAge: data.patientAge != null ? String(data.patientAge) : '',
          gender: data.gender || '',
          billedTo: data.billedTo || '',
          refDoctor: data.refDoctor || '',
          procedureName: data.procedureName || base.procedureName,
          paymentType: data.paymentType || base.paymentType,
          claimAuthNo: data.claimAuthNo || base.claimAuthNo,
          admitTime: data.admitTime || '',
          dischargeTime: data.dischargeTime || '',
          discountIsPercent: !!data.discountIsPercent,
          // Bills saved before % discounts only have the Rs amount.
          discountValue: data.discountIsPercent ? (data.discountValue || 0) : (data.discountValue || data.discount || 0),
          gstPercent: data.gstPercent || 0,
          advancePaid: data.advancePaid || 0,
          payments: Array.isArray(data.payments) ? data.payments : [],
          dietNote: data.dietNote !== false,
          remarks: data.remarks || '',
          items: (data.items || []).length
            ? data.items.map(it => ({
              category: billItemCategory(it),
              autoCategory: !it.category,
              itemDate: (it.itemDate || '').slice(0, 10),
              particulars: it.particulars,
              description: it.description || '',
              rate: it.rate,
              qtyRaw: it.qtyRaw,
            }))
            : [blankItem()],
        });
      })
      .catch((err) => {
        if (cancelled) return;
        if (err.response?.status === 404) {
          setExistingBillNo('');
          setForm(emptyForm(claim));
          getNextHospitalBillNumberAPI(claim._id)
            .then(({ data }) => { if (!cancelled) setNextBillPreview(data.billNoFormatted || ''); })
            .catch(() => {});
        } else {
          toast.error(err.response?.data?.message || 'Failed to load Hospital Final Bill');
        }
      })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, claim?._id]);

  if (!open) return null;
  // Keep the same modal shell mounted through the load — swapping it for a
  // differently-sized "Loading…" box and back caused a jarring blink. An
  // overlay + safe fallback data (never rendered, since the overlay blocks
  // interaction) keeps size/position stable instead.
  const ready = !loading && !!form;
  const f = form || emptyForm(claim);

  const setField = (key, value) => setForm(prev => ({ ...prev, [key]: value }));
  const setItem = (idx, patch) => setForm(prev => ({
    ...prev, items: prev.items.map((it, i) => (i === idx ? { ...it, ...patch } : it)),
  }));
  const setParticulars = (idx, value) => setForm(prev => ({
    ...prev,
    items: prev.items.map((it, i) => (i !== idx ? it : {
      ...it, particulars: value, ...(it.autoCategory ? { category: inferBillCategory(value) } : {}),
    })),
  }));
  const addItem = () => setForm(prev => ({ ...prev, items: [...prev.items, blankItem()] }));
  const removeItem = (idx) => setForm(prev => ({ ...prev, items: prev.items.filter((_, i) => i !== idx) }));
  const setPayment = (idx, patch) => setForm(prev => ({
    ...prev, payments: prev.payments.map((p, i) => (i === idx ? { ...p, ...patch } : p)),
  }));
  const addPayment = () => setForm(prev => ({ ...prev, payments: [...prev.payments, blankPayment()] }));
  const removePayment = (idx) => setForm(prev => ({ ...prev, payments: prev.payments.filter((_, i) => i !== idx) }));

  // Totals, same chain as the server: gross -> less MOU discount -> add GST
  // -> net bill -> less advance -> payable -> less payments -> outstanding.
  const grossAmount = round2(f.items.reduce((s, it) => s + lineAmount(it.rate, it.qtyRaw), 0));
  const discountValue = Number(f.discountValue) || 0;
  const discount = round2(f.discountIsPercent ? (grossAmount * discountValue) / 100 : discountValue);
  const gstAmount = round2(((grossAmount - discount) * (Number(f.gstPercent) || 0)) / 100);
  const netAmount = round2(grossAmount - discount + gstAmount);
  const payable = round2(netAmount - (Number(f.advancePaid) || 0));
  const received = round2(f.payments.reduce((s, p) => s + (Number(p.amount) || 0), 0));
  const outstanding = round2(payable - received);
  const wordsText = netAmount > 0 ? `Rupees ${formatINRWords(netAmount)} Only` : 'Zero Rupees Only';

  const submit = async () => {
    const items = form.items
      .map(({ autoCategory, ...it }) => ({ ...it, particulars: (it.particulars || '').trim(), description: (it.description || '').trim(), itemDate: it.itemDate || null }))
      .filter(it => it.particulars);
    if (!items.length) { toast.error('Add at least one bill item'); return; }
    setSaving(true);
    try {
      await Promise.all([
        saveHospitalFinalBillAPI(claim._id, {
          billDate: form.billDate,
          billTime: form.billTime,
          billType: form.billType,
          invoiceNo: form.invoiceNo,
          uhid: form.uhid,
          opdNo: form.opdNo,
          indoorNo: form.indoorNo,
          roomType: form.roomType,
          roomNo: form.roomNo,
          patientDob: form.patientDob || null,
          patientAge: form.patientAge === '' ? null : form.patientAge,
          gender: form.gender,
          billedTo: form.billedTo,
          refDoctor: form.refDoctor,
          procedureName: form.procedureName,
          paymentType: form.paymentType,
          claimAuthNo: form.claimAuthNo,
          admitTime: form.admitTime,
          dischargeTime: form.dischargeTime,
          discountIsPercent: form.discountIsPercent,
          discountValue,
          gstPercent: Number(form.gstPercent) || 0,
          advancePaid: Number(form.advancePaid) || 0,
          payments: form.payments,
          dietNote: form.dietNote,
          remarks: (form.remarks || '').trim(),
          items,
        }),
        updateClaimAPI(claim._id, {
          dateOfAdmit: form.dateOfAdmit || null,
          dateOfDischarge: form.dateOfDischarge || null,
        }),
      ]);
      toast.success('Hospital Final Bill saved');
      await onSaved?.();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to save Hospital Final Bill');
    } finally {
      setSaving(false);
    }
  };

  const text = (key, placeholder) => (
    <input value={f[key]} onChange={e => setField(key, e.target.value)} placeholder={placeholder} className={inputCls} />
  );
  const dateTime = (dateKey, timeKey) => (
    <div className="flex items-center gap-1.5">
      <div className="flex-1 min-w-0">
        <DateInput type="date" value={f[dateKey]} onChange={e => setField(dateKey, e.target.value)} className={inputCls} />
      </div>
      <input type="time" value={f[timeKey]} onChange={e => setField(timeKey, e.target.value)} className={`${inputCls} !w-28 flex-shrink-0`} />
    </div>
  );
  const totalRow = (label, value, strong) => (
    <div className={`flex items-center justify-between text-sm ${strong ? 'pt-2 border-t border-gray-100' : ''}`}>
      <span className={strong ? 'font-semibold text-gray-800' : 'text-gray-500'}>{label}</span>
      <span className={strong ? 'font-bold text-primary-700' : 'font-semibold text-gray-800'}>{value}</span>
    </div>
  );

  return (
    <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4">
      <div className="relative bg-white w-full max-w-6xl rounded-2xl shadow-xl max-h-[92vh] flex flex-col">
        {!ready && (
          <div className="absolute inset-0 bg-white/80 flex items-center justify-center rounded-2xl z-10">
            <div className="flex items-center gap-2 text-sm text-gray-500">
              <span className="w-4 h-4 border-2 border-primary-400 border-t-transparent rounded-full animate-spin" />
              Loading…
            </div>
          </div>
        )}
        <div className="flex items-center justify-between p-5 border-b border-gray-100 flex-shrink-0">
          <div>
            <h3 className="text-lg font-semibold text-gray-800">Hospital Final Bill</h3>
            <p className="text-xs text-gray-400 mt-0.5">{claim.hospital?.name} · {claim.patientName}</p>
          </div>
          <div className="flex items-center gap-2">
            {existingBillNo && (
              <a href={getHospitalFinalBillPdfURL(claim._id)} target="_blank" rel="noreferrer"
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-primary-600 border border-primary-200 rounded-lg hover:bg-primary-50">
                <HiOutlineDownload className="w-3.5 h-3.5" /> PDF
              </a>
            )}
            <button onClick={onClose} className="p-1 rounded hover:bg-gray-100">
              <HiOutlineX className="w-5 h-5 text-gray-500" />
            </button>
          </div>
        </div>

        <div className="p-5 space-y-6 overflow-y-auto">
          <Section title="Bill Details">
            <Field label="IPD Bill No.">
              <div className={roInputCls}>{existingBillNo || (nextBillPreview ? `${nextBillPreview} (assigned on save)` : '—')}</div>
            </Field>
            <Field label="Bill Date & Time">{dateTime('billDate', 'billTime')}</Field>
            <Field label="Bill Type">
              <select value={f.billType} onChange={e => setField('billType', e.target.value)} className={inputCls}>
                <option value="final">Final</option>
                <option value="estimate">Estimate</option>
              </select>
            </Field>
            <Field label="Invoice / Receipt No.">{text('invoiceNo')}</Field>
            <Field label="UHID / Patient ID">{text('uhid')}</Field>
            <Field label="IPD / Indoor No.">{text('indoorNo')}</Field>
            <Field label="OPD No.">{text('opdNo')}</Field>
          </Section>

          <Section title="Patient Information">
            <Field label="Patient Name"><div className={roInputCls}>{claim.patientName || '—'}</div></Field>
            <Field label="Age">
              <input type="number" min="0" value={f.patientAge} onChange={e => setField('patientAge', e.target.value)} className={inputCls} />
            </Field>
            <Field label="Sex">
              <select value={f.gender} onChange={e => setField('gender', e.target.value)} className={inputCls}>
                <option value="">— Select —</option>
                <option value="Male">Male</option>
                <option value="Female">Female</option>
                <option value="Other">Other</option>
              </select>
            </Field>
            <Field label="Date of Birth (optional)">
              {/* Plain native input, not the shared DateInput — DateInput
                  force-opens the picker on any click in the field, which was
                  committing "today" from a stray click on this optional field. */}
              <div className="relative">
                <input type="date" value={f.patientDob} onChange={e => setField('patientDob', e.target.value)} className={inputCls} />
                {f.patientDob && (
                  <button type="button" onClick={() => setField('patientDob', '')} title="Clear"
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded hover:bg-gray-100 text-gray-400 hover:text-gray-600">
                    <HiOutlineX className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </Field>
            <Field label="Mobile No."><div className={roInputCls}>{claim.patientMobile || '—'}</div></Field>
            <Field label="Billed To">{text('billedTo', claim.tpa?.name || claim.insuranceCompany?.name || 'Patient / TPA')}</Field>
          </Section>

          <Section title="Admission Details">
            <Field label="Date & Time of Admission">{dateTime('dateOfAdmit', 'admitTime')}</Field>
            <Field label="Date & Time of Discharge">{dateTime('dateOfDischarge', 'dischargeTime')}</Field>
            <Field label="Room Type">
              <SearchableSelect
                value={f.roomType}
                onChange={v => setField('roomType', v)}
                options={roomTypeValues.map(v => ({ value: v, label: v }))}
                placeholder="Select or type a room type"
                searchPlaceholder="Search or add room type..."
                allowCustom
                allowClear
              />
            </Field>
            <Field label="Room No.">{text('roomNo')}</Field>
            <Field label="Treating Doctor"><div className={roInputCls}>{claim.doctorName || '—'}</div></Field>
            <Field label="Ref. Doctor">{text('refDoctor')}</Field>
            <Field label="Diagnosis"><div className={roInputCls}>{claim.diagnosis || '—'}</div></Field>
            <Field label="Procedure Name">{text('procedureName')}</Field>
          </Section>

          <Section title="Payer / Insurance Details">
            <Field label="Payment Type">
              <SearchableSelect
                value={f.paymentType}
                onChange={v => setField('paymentType', v)}
                options={['Cashless', 'Reimbursement', 'Cash', 'Corporate Credit'].map(v => ({ value: v, label: v }))}
                placeholder="Select payment type"
                allowCustom
                allowClear
              />
            </Field>
            <Field label="TPA Name"><div className={roInputCls}>{claim.tpa?.name || '—'}</div></Field>
            <Field label="Insurance Co."><div className={roInputCls}>{claim.insuranceCompany?.name || '—'}</div></Field>
            <Field label="Policy No. / Card No."><div className={roInputCls}>{claim.policyNo || '—'}</div></Field>
            <Field label="Claim / Auth. No.">{text('claimAuthNo')}</Field>
            <Field label="Corporate / Company"><div className={roInputCls}>{claim.corporateName || '—'}</div></Field>
          </Section>

          {/* Line items — Part B prints them grouped by category, Part A sums each category. */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <p className="text-xs font-semibold text-gray-600 uppercase tracking-wider">Bill Items</p>
              <button type="button" onClick={addItem}
                className="flex items-center gap-1 text-xs font-semibold text-primary-600 hover:text-primary-700">
                <HiOutlinePlus className="w-3.5 h-3.5" /> Add Row
              </button>
            </div>
            <div className="border border-gray-200 rounded-lg overflow-x-auto">
              <div className="min-w-[980px]">
                <div className="grid grid-cols-[170px_130px_minmax(0,1.3fr)_minmax(0,1fr)_80px_100px_110px_32px] gap-2 bg-gray-50 px-3 py-2 text-[10px] font-semibold text-gray-400 uppercase tracking-wider">
                  <span>Category</span><span>Date</span><span>Particulars / Doctor</span><span>Description</span><span>Qty / %</span><span>Rate (₹)</span><span className="text-right">Amount</span><span />
                </div>
                {f.items.map((it, idx) => (
                  <div key={idx} className="grid grid-cols-[170px_130px_minmax(0,1.3fr)_minmax(0,1fr)_80px_100px_110px_32px] gap-2 px-3 py-2 border-t border-gray-100 items-center">
                    <select value={it.category} onChange={e => setItem(idx, { category: e.target.value, autoCategory: false })} className={`${inputCls} !px-2`}>
                      {BILL_CATEGORIES.map(c => <option key={c.key} value={c.key}>{c.label}</option>)}
                    </select>
                    <input type="date" value={it.itemDate} onChange={e => setItem(idx, { itemDate: e.target.value })} className={`${inputCls} !px-2`} />
                    <SearchableSelect
                      value={it.particulars}
                      onChange={v => setParticulars(idx, v)}
                      options={particularsValues.map(v => ({ value: v, label: v }))}
                      placeholder="e.g. Room Charges With Nursing"
                      searchPlaceholder="Search or add particulars..."
                      allowCustom
                    />
                    <SearchableSelect
                      value={it.description}
                      onChange={v => setItem(idx, { description: v })}
                      options={descriptionValues.map(v => ({ value: v, label: v }))}
                      placeholder="Optional"
                      searchPlaceholder="Search or add description..."
                      allowCustom
                      allowClear
                    />
                    <input value={it.qtyRaw} onChange={e => setItem(idx, { qtyRaw: e.target.value })}
                      placeholder='2 or 50%' className={inputCls} />
                    <AmountInput value={it.rate} allowDecimal showWords={false}
                      onChange={v => setItem(idx, { rate: v })} className={inputCls} />
                    <div className="text-sm text-right font-semibold text-gray-700 px-1">
                      {formatCurrency(lineAmount(it.rate, it.qtyRaw))}
                    </div>
                    <button type="button" onClick={() => removeItem(idx)}
                      disabled={f.items.length === 1}
                      className="p-1.5 rounded hover:bg-red-50 text-gray-400 hover:text-red-500 disabled:opacity-30 disabled:hover:bg-transparent">
                      <HiOutlineTrash className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Payments received */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <p className="text-xs font-semibold text-gray-600 uppercase tracking-wider">Payment Details</p>
              <button type="button" onClick={addPayment}
                className="flex items-center gap-1 text-xs font-semibold text-primary-600 hover:text-primary-700">
                <HiOutlinePlus className="w-3.5 h-3.5" /> Add Payment
              </button>
            </div>
            {f.payments.length === 0 ? (
              <p className="text-xs text-gray-400">No payments recorded.</p>
            ) : (
              <div className="border border-gray-200 rounded-lg overflow-x-auto">
                <div className="min-w-[720px]">
                  <div className="grid grid-cols-[140px_1fr_1fr_150px_120px_32px] gap-2 bg-gray-50 px-3 py-2 text-[10px] font-semibold text-gray-400 uppercase tracking-wider">
                    <span>Voucher Date</span><span>Voucher No.</span><span>Type</span><span>Payment Mode</span><span className="text-right">Amount</span><span />
                  </div>
                  {f.payments.map((p, idx) => (
                    <div key={idx} className="grid grid-cols-[140px_1fr_1fr_150px_120px_32px] gap-2 px-3 py-2 border-t border-gray-100 items-center">
                      <input type="date" value={p.date} onChange={e => setPayment(idx, { date: e.target.value })} className={`${inputCls} !px-2`} />
                      <input value={p.voucherNo} onChange={e => setPayment(idx, { voucherNo: e.target.value })} className={inputCls} />
                      <input value={p.type} onChange={e => setPayment(idx, { type: e.target.value })} placeholder="Receipt / Advance / Refund" className={inputCls} />
                      <select value={p.mode} onChange={e => setPayment(idx, { mode: e.target.value })} className={inputCls}>
                        {PAYMENT_MODES.map(m => <option key={m} value={m}>{m}</option>)}
                      </select>
                      <AmountInput value={p.amount} allowDecimal showWords={false} onChange={v => setPayment(idx, { amount: v })} className={`${inputCls} text-right`} />
                      <button type="button" onClick={() => removePayment(idx)} className="p-1.5 rounded hover:bg-red-50 text-gray-400 hover:text-red-500">
                        <HiOutlineTrash className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Totals */}
          <div className="flex justify-end">
            <div className="w-full max-w-sm space-y-2">
              {totalRow('Gross Total Amount', formatCurrency(grossAmount))}
              <div className="flex items-center justify-between text-sm gap-3">
                <label className="text-gray-500">Less: MOU Discount</label>
                <div className="flex items-center gap-1.5">
                  <select value={f.discountIsPercent ? 'pct' : 'rs'} onChange={e => setField('discountIsPercent', e.target.value === 'pct')}
                    className="px-1.5 py-1 border border-gray-200 rounded-lg text-sm">
                    <option value="rs">₹</option>
                    <option value="pct">%</option>
                  </select>
                  <AmountInput value={f.discountValue} allowDecimal showWords={false}
                    onChange={v => setField('discountValue', v)} className={`w-28 ${smallInputCls}`} />
                </div>
              </div>
              {f.discountIsPercent && discount > 0 && totalRow('Discount amount', `- ${formatCurrency(discount)}`)}
              <div className="flex items-center justify-between text-sm gap-3">
                <label className="text-gray-500">Add: Tax / GST (%)</label>
                <input type="number" min="0" step="0.01" value={f.gstPercent} onChange={e => setField('gstPercent', e.target.value)}
                  className={`w-28 ${smallInputCls}`} />
              </div>
              {gstAmount > 0 && totalRow('GST amount', formatCurrency(gstAmount))}
              {totalRow('Net Bill Amount', formatCurrency(netAmount), true)}
              <div className="flex items-center justify-between text-sm gap-3">
                <label className="text-gray-500">Less: Advance / Deposit Paid</label>
                <AmountInput value={f.advancePaid} allowDecimal showWords={false}
                  onChange={v => setField('advancePaid', v)} className={`w-28 ${smallInputCls}`} />
              </div>
              {totalRow('Net Patient Payable', formatCurrency(payable))}
              {totalRow('Outstanding Amount', formatCurrency(outstanding), true)}
            </div>
          </div>

          <div className="bg-gray-50 border border-gray-100 rounded-lg p-3">
            <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-wider mb-1">Net Bill Amount In Words</p>
            <p className="text-sm font-semibold text-gray-700">{wordsText}</p>
          </div>

          <div>
            <label className={labelCls}>Remarks / Discount Note</label>
            <SearchableSelect
              value={f.remarks}
              onChange={v => setField('remarks', v)}
              options={remarksValues.map(v => ({ value: v, label: v }))}
              placeholder="e.g. Discount as per MOU"
              searchPlaceholder="Search or add remarks..."
              allowCustom
              allowClear
            />
            <label className="flex items-center gap-2 mt-3 text-sm text-gray-600">
              <input type="checkbox" checked={f.dietNote} onChange={e => setField('dietNote', e.target.checked)} />
              Print "Diet charges are not included in this bill"
            </label>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 px-5 py-4 border-t border-gray-100 bg-gray-50 rounded-b-2xl flex-shrink-0">
          <button onClick={onClose} className="px-4 py-2 text-sm border border-gray-300 rounded-lg text-gray-600 hover:bg-white font-medium">
            Cancel
          </button>
          <button onClick={submit} disabled={saving}
            className="px-4 py-2 text-sm bg-primary-600 hover:bg-primary-700 disabled:opacity-50 text-white rounded-lg font-medium shadow-sm">
            {saving ? 'Saving…' : 'Save Bill'}
          </button>
        </div>
      </div>
    </div>
  );
};

export default HospitalFinalBillModal;
