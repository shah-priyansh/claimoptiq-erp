import React, { useEffect, useRef, useState } from 'react';
import ReactDOM from 'react-dom';
import { toast } from 'react-toastify';
import { HiOutlineX, HiOutlineUpload, HiOutlineEye, HiOutlineTrash, HiOutlineDocumentText } from 'react-icons/hi';
import {
  getPreAuthTemplateOptionsAPI, uploadMasterPreAuthFormAPI, deleteMasterPreAuthFormAPI,
  setMasterPreAuthTemplateAPI, previewMasterPreAuthForm,
} from '../../services/api';

// Cashless pre-auth form per insurer / TPA master, shown on the Insurance and
// TPA pages. `base` is the API prefix ('/insurance' or '/tpa'); each row
// carries a server-computed `preAuthForm` summary (see preAuthFormController).

// Table cell: what a claim on this master will get.
export const PreAuthFormBadge = ({ form, onClick }) => {
  const f = form || {};
  const hasForm = f.templateId || f.uploadName;
  const badge = f.templateId
    ? <span className="inline-flex px-2 py-0.5 rounded-full text-[11px] font-semibold bg-green-50 text-green-700 border border-green-200">Pre-fill ready</span>
    : f.uploadName
      ? <span className="inline-flex px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-700 border border-amber-200">Blank only</span>
      : <span className="text-sm text-gray-400">-</span>;
  return (
    <button type="button" onClick={onClick} disabled={!onClick}
      className="text-left disabled:cursor-default group">
      {badge}
      {hasForm && (
        <div className="text-[11px] text-gray-500 mt-0.5 max-w-[180px] truncate group-hover:text-primary-600"
          title={f.uploadName || 'Built-in form'}>
          {f.uploadName || 'Built-in form'}
        </div>
      )}
    </button>
  );
};

export const PreAuthFormModal = ({ open, base, item, canEdit, onClose, onChanged }) => {
  const [options, setOptions] = useState([]);
  const [form, setForm] = useState(item?.preAuthForm || {});
  const [busy, setBusy] = useState('');
  const fileRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    setForm(item?.preAuthForm || {});
    getPreAuthTemplateOptionsAPI(base).then(({ data }) => setOptions(data || [])).catch(() => setOptions([]));
  }, [open, base, item]);

  if (!open || !item) return null;

  const apply = (next) => { setForm(next); onChanged?.(item._id, next); };

  const run = async (key, fn) => {
    setBusy(key);
    try { await fn(); } catch (e) { toast.error(e.response?.data?.message || e.message || 'Failed'); }
    finally { setBusy(''); }
  };

  const handleFile = (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    run('upload', async () => {
      const { data } = await uploadMasterPreAuthFormAPI(base, item._id, file);
      apply(data.preAuthForm);
      if (data.warning) toast.warn(data.warning, { autoClose: 8000 });
      else toast.success('Pre-auth form uploaded');
    });
  };

  const handleRemove = () => run('remove', async () => {
    const { data } = await deleteMasterPreAuthFormAPI(base, item._id);
    apply(data.preAuthForm);
    toast.success('Uploaded form removed');
  });

  const mappingValue = form.disabled ? 'none' : form.auto ? '' : form.templateId;
  const handleMapping = (value) => run('mapping', async () => {
    const { data } = await setMasterPreAuthTemplateAPI(base, item._id, value);
    apply(data.preAuthForm);
    toast.success('Pre-fill mapping saved');
  });

  const hasForm = form.templateId || form.uploadName;

  return ReactDOM.createPortal(
    <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl w-full max-w-lg shadow-2xl">
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
          <div className="min-w-0">
            <h3 className="text-base font-semibold text-gray-900">Cashless Pre-Auth Form</h3>
            <p className="text-xs text-gray-500 truncate">{item.name}</p>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-400"><HiOutlineX className="w-5 h-5" /></button>
        </div>

        <div className="p-5 space-y-5">
          <div className="flex items-start gap-3 p-3 rounded-xl border border-gray-200 bg-gray-50">
            <div className="bg-red-50 rounded-lg p-2 flex-shrink-0">
              <HiOutlineDocumentText className="w-6 h-6 text-red-400" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-gray-800 truncate">
                {form.uploadName || (form.templateId ? 'Built-in form' : 'No form uploaded')}
              </p>
              <p className="text-xs text-gray-500 mt-0.5">
                {form.templateId
                  ? `Claims get this form pre-filled (${form.templateLabel}).`
                  : form.uploadName
                    ? 'No pre-fill mapping yet — claims get this blank form.'
                    : 'Upload the blank PDF this company asks for.'}
              </p>
            </div>
            {hasForm && (
              <button type="button"
                onClick={() => previewMasterPreAuthForm(base, item._id).catch(e => toast.error(e.message || 'Failed to open'))}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-primary-700 hover:bg-primary-50 rounded-lg flex-shrink-0">
                <HiOutlineEye className="w-4 h-4" /> View
              </button>
            )}
          </div>

          {canEdit && (
            <div className="flex flex-wrap items-center gap-2">
              <input ref={fileRef} type="file" accept=".pdf,application/pdf" className="hidden" onChange={handleFile} />
              <button type="button" onClick={() => fileRef.current?.click()} disabled={!!busy}
                className="inline-flex items-center gap-2 bg-primary-600 hover:bg-primary-700 disabled:opacity-50 text-white px-4 py-2 rounded-lg text-sm font-medium">
                <HiOutlineUpload className="w-4 h-4" />
                {busy === 'upload' ? 'Uploading…' : form.uploadName ? 'Replace PDF' : 'Upload PDF'}
              </button>
              {form.uploadName && (
                <button type="button" onClick={handleRemove} disabled={!!busy}
                  className="inline-flex items-center gap-2 border border-gray-300 text-gray-700 hover:bg-red-50 hover:text-red-600 hover:border-red-200 disabled:opacity-50 px-4 py-2 rounded-lg text-sm font-medium">
                  <HiOutlineTrash className="w-4 h-4" /> {busy === 'remove' ? 'Removing…' : 'Remove upload'}
                </button>
              )}
              <span className="text-xs text-gray-400">PDF only, max 20 MB</span>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-gray-600 mb-1">Pre-fill mapping</label>
            <select value={mappingValue} onChange={e => handleMapping(e.target.value)} disabled={!canEdit || !!busy}
              className="w-full px-3 py-2.5 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-primary-500 focus:border-primary-500 disabled:bg-gray-50">
              <option value="">Auto-detect by name{form.auto && form.templateLabel ? ` (${form.templateLabel})` : ''}</option>
              {options.map(o => <option key={o.id} value={o.id}>{o.label}</option>)}
              <option value="none">No pre-fill (blank form only)</option>
            </select>
            <p className="text-xs text-gray-400 mt-1">
              Which field layout to stamp claim data onto. An uploaded PDF is only pre-filled when its layout matches the mapping; otherwise the built-in copy is used.
            </p>
          </div>
        </div>

        <div className="flex justify-end px-5 py-3 bg-gray-50 border-t border-gray-100 rounded-b-2xl">
          <button onClick={onClose} className="px-4 py-2 text-sm font-medium text-gray-700 border border-gray-300 bg-white rounded-lg hover:bg-gray-100">Done</button>
        </div>
      </div>
    </div>,
    document.body,
  );
};
