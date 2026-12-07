import React, { useEffect, useState } from 'react';
import { getPreAuthTemplateAPI } from '../../services/api';
import DateInput from '../../components/ui/DateInput';
import { HiOutlineChevronDown, HiOutlineDocumentText, HiOutlineExclamation } from 'react-icons/hi';

// Cashless pre-auth (IRDAI Part-C) details captured on the claim. The common
// field catalogue and the form-specific extras both come from the server
// (GET /claims/preauth-template), which also says which form applies: the
// TPA's form when a TPA is selected, otherwise the insurance company's.
// Values are kept in one flat object (Claim.preAuth).

const fieldCls = 'w-full px-3 py-2.5 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-primary-500 focus:border-primary-500';
const pillCls = (active) =>
  `px-3 py-1.5 rounded-lg text-sm font-medium border transition-all ${
    active
      ? 'bg-primary-600 border-primary-600 text-white'
      : 'bg-white border-gray-200 text-gray-600 hover:border-gray-300 hover:bg-gray-50'
  }`;

const YES_NO = [{ value: 'yes', label: 'Yes' }, { value: 'no', label: 'No' }];
const COST_KEYS = ['costRoom', 'costInvestigation', 'costIcu', 'costOt', 'costProfessional', 'costMedicines', 'costOther', 'costPackage'];

// Mirrors the server default (utils/preauth/values.js): room rent per day x stay.
const autoTotal = (v) => {
  const stay = Math.max(Number(v.expectedStayDays) || 1, 1);
  return COST_KEYS.reduce((s, k) => s + (Number(v[k]) || 0) * (k === 'costRoom' ? stay : 1), 0);
};

const FieldInput = ({ field, value, onChange, placeholder }) => {
  const set = (v) => onChange(field.key, v);
  switch (field.type) {
    case 'textarea':
      return <textarea value={value || ''} onChange={e => set(e.target.value)} rows={2} className={`${fieldCls} resize-y`} />;
    case 'date':
      return <DateInput type="date" value={value || ''} onChange={e => set(e.target.value)} />;
    case 'monthYear':
      return <DateInput type="month" value={value || ''} onChange={e => set(e.target.value)} />;
    case 'time':
      return <input type="time" value={value || ''} onChange={e => set(e.target.value)} className={fieldCls} />;
    case 'number':
    case 'money':
      return (
        <input value={value || ''} inputMode="numeric" placeholder={placeholder}
          onChange={e => set(e.target.value.replace(/\D/g, '').slice(0, 9))} className={fieldCls} />
      );
    case 'select':
    case 'yesno':
      return (
        <div className="flex flex-wrap gap-2">
          {(field.type === 'yesno' ? YES_NO : field.options).map(o => (
            // Clicking the active option clears it — these are all optional.
            <button key={o.value} type="button" onClick={() => set(value === o.value ? '' : o.value)}
              className={pillCls(value === o.value)}>
              {o.label}
            </button>
          ))}
        </div>
      );
    case 'multi': {
      const arr = Array.isArray(value) ? value : [];
      return (
        <div className="flex flex-wrap gap-x-4 gap-y-2 mt-1">
          {field.options.map(o => (
            <label key={o.value} className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={arr.includes(o.value)}
                onChange={e => set(e.target.checked ? [...arr, o.value] : arr.filter(x => x !== o.value))}
                className="rounded border-gray-300 text-primary-600 focus:ring-primary-500 w-4 h-4" />
              <span className="text-sm text-gray-700">{o.label}</span>
            </label>
          ))}
        </div>
      );
    }
    default:
      return <input value={value || ''} onChange={e => set(e.target.value)} className={fieldCls} />;
  }
};

const wide = (f) => f.type === 'textarea' || f.type === 'multi';

const FieldGrid = ({ fields, values, onChange }) => (
  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
    {fields
      .filter(f => !f.showIf || Object.entries(f.showIf).every(([k, v]) => values[k] === v))
      .map(f => (
        <div key={f.key} className={wide(f) ? 'md:col-span-2 lg:col-span-3' : ''}>
          <label className="block text-sm font-medium text-gray-700 mb-1">
            {f.label}
            {f.hint && <span className="text-gray-400 font-normal"> ({f.hint})</span>}
          </label>
          <FieldInput field={f} value={values[f.key]} onChange={onChange}
            placeholder={f.key === 'costTotal' && autoTotal(values) ? String(autoTotal(values)) : undefined} />
        </div>
      ))}
  </div>
);

// `embedded` drops the card chrome when rendered inside another card.
// `actions` renders beside the form badge (e.g. view / download buttons).
const PreAuthFields = ({ insuranceCompany, tpa, value, onChange, embedded = false, actions = null }) => {
  const [info, setInfo] = useState(null);
  const [open, setOpen] = useState({});

  useEffect(() => {
    let cancelled = false;
    getPreAuthTemplateAPI({ insuranceCompany: insuranceCompany || undefined, tpa: tpa || undefined })
      .then(({ data }) => {
        if (cancelled) return;
        setInfo(data);
        setOpen(o => (Object.keys(o).length ? o : Object.fromEntries(data.sections.map(s => [s.id, !s.collapsed]))));
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [insuranceCompany, tpa]);

  if (!info) return null;
  const values = value || {};
  const set = (key, v) => onChange({ ...values, [key]: v });
  const { template } = info;

  return (
    <div className={embedded ? 'mt-5 pt-5 border-t border-gray-100' : 'bg-white rounded-xl border border-gray-200 p-5 mb-5'}>
      <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
        <div>
          <h2 className="text-base font-semibold text-gray-800">Cashless Pre-Auth Form Details</h2>
          <p className="text-xs text-gray-400 mt-0.5">
            Used to pre-fill the pre-auth form. Patient, policy, doctor, diagnosis and admission date are taken from above.
          </p>
        </div>
        {template ? (
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-primary-700 bg-primary-50 border border-primary-100 px-2.5 py-1 rounded-full">
            <HiOutlineDocumentText className="w-3.5 h-3.5" />
            Form: {template.label}
          </span>
        ) : (
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-full">
            <HiOutlineExclamation className="w-3.5 h-3.5" />
            {info.tpaRequired
              ? `${info.payerName} works only through a TPA — select the TPA`
              : info.blankOnly
                ? `${info.payerName}: blank form only (no pre-fill yet)`
                : info.payerName ? `No pre-auth form set up for ${info.payerName} yet` : 'Select an insurance company / TPA'}
          </span>
        )}
      </div>
      {info.gipsa && !info.tpaRequired && (
        <p className="text-xs text-gray-500 mb-4 -mt-2">
          PSU insurer — the GIPSA network declaration page is attached after the pre-auth form, pre-filled.
        </p>
      )}

      {actions && (template || info.blankOnly) && (
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4 px-3 py-2.5 rounded-lg bg-gray-50 border border-gray-100">
          <p className="text-xs text-gray-500">The form uses this claim's <strong>saved</strong> details — save changes first, then view or download.</p>
          {actions}
        </div>
      )}

      {template?.extraFields?.length > 0 && (
        <div className="mb-5 rounded-lg border border-primary-100 bg-primary-50/40 p-4">
          <h3 className="text-sm font-semibold text-gray-800 mb-3">{template.label} — form-specific fields</h3>
          <FieldGrid fields={template.extraFields} values={values} onChange={set} />
        </div>
      )}

      <div className="divide-y divide-gray-100">
        {info.sections.map(s => (
          <div key={s.id} className="py-3 first:pt-0 last:pb-0">
            <button type="button" onClick={() => setOpen(o => ({ ...o, [s.id]: !o[s.id] }))}
              className="w-full flex items-center justify-between text-left py-1">
              <span className="text-sm font-semibold text-gray-700">{s.title}</span>
              <HiOutlineChevronDown className={`w-4 h-4 text-gray-400 transition-transform ${open[s.id] ? 'rotate-180' : ''}`} />
            </button>
            {open[s.id] && (
              <div className="pt-3">
                <FieldGrid fields={s.fields} values={values} onChange={set} />
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
};

export default PreAuthFields;
