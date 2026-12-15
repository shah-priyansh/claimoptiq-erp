import React, { useRef, useState } from 'react';
import { toast } from 'react-toastify';
import { uploadHospitalImageAPI, deleteHospitalImageAPI, previewHospitalImage } from '../../services/api';

// The hospital's logo or sign & stamp image (PNG / JPG). Saved straight away
// (separately from the hospital form's Save button), like the letterhead.
const KINDS = {
  logo: { file: 'logoFile', name: 'logoName', label: 'logo' },
  'sign-stamp': { file: 'signStampFile', name: 'signStampName', label: 'sign & stamp' },
};

const HospitalImageUpload = ({ hospitalId, kind, initial, hint }) => {
  const k = KINDS[kind];
  const [img, setImg] = useState({ file: initial?.[k.file] || '', name: initial?.[k.name] || '' });
  const [busy, setBusy] = useState(false);
  const fileRef = useRef(null);

  if (!hospitalId) {
    return <p className="text-xs text-gray-400">Save the hospital first, then upload its {k.label}.</p>;
  }

  const fromResponse = (data) => setImg({ file: data[k.file] || '', name: data[k.name] || '' });

  const upload = async (file) => {
    if (!file) return;
    setBusy(true);
    try {
      const { data } = await uploadHospitalImageAPI(hospitalId, kind, file);
      fromResponse(data);
      toast.success(`Hospital ${k.label} uploaded`);
    } catch (err) {
      toast.error(err.response?.data?.message || `Failed to upload ${k.label}`);
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const remove = async () => {
    if (!window.confirm(`Remove this hospital's ${k.label}?`)) return;
    setBusy(true);
    try {
      const { data } = await deleteHospitalImageAPI(hospitalId, kind);
      fromResponse(data);
      toast.success(`Hospital ${k.label} removed`);
    } catch (err) {
      toast.error(err.response?.data?.message || `Failed to remove ${k.label}`);
    } finally {
      setBusy(false);
    }
  };

  const view = () => previewHospitalImage(hospitalId, kind).catch((err) => toast.error(err.message || `Failed to open ${k.label}`));

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        {img.file ? (
          <>
            <span className="text-sm text-gray-700 truncate max-w-[12rem]" title={img.name}>{img.name || k.label}</span>
            <button type="button" onClick={view} className="text-sm text-primary-600 hover:text-primary-700 font-medium">View</button>
            <button type="button" disabled={busy} onClick={() => fileRef.current?.click()} className="text-sm text-primary-600 hover:text-primary-700 font-medium disabled:opacity-50">Replace</button>
            <button type="button" disabled={busy} onClick={remove} className="text-sm text-red-500 hover:text-red-600 font-medium disabled:opacity-50">Remove</button>
          </>
        ) : (
          <button type="button" disabled={busy} onClick={() => fileRef.current?.click()}
            className="px-3 py-1.5 text-sm border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-50 disabled:opacity-50">
            {busy ? 'Uploading…' : `Upload ${k.label}`}
          </button>
        )}
        <input ref={fileRef} type="file" accept=".png,.jpg,.jpeg" className="hidden" onChange={(e) => upload(e.target.files?.[0])} />
      </div>
      {hint && <p className="text-xs text-gray-400">{hint}</p>}
    </div>
  );
};

export default HospitalImageUpload;
