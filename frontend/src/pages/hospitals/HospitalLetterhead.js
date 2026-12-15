import React, { useRef, useState } from 'react';
import { toast } from 'react-toastify';
import {
  uploadHospitalLetterheadAPI, deleteHospitalLetterheadAPI,
  setHospitalLetterheadMarginsAPI, previewHospitalLetterhead,
} from '../../services/api';

// Letterhead printed on this hospital's final bills. Bills are always A4: a
// PDF or a letterpad scan / photo (PNG / JPG) is fitted to the A4 page as its
// background, with the bill kept clear of its header / footer by the two
// margins below (common defaults suit most letterheads); a wide PNG / JPG
// header strip is drawn as the top band of every page instead. Saved
// straight away (separately from the hospital form's Save button).
const HospitalLetterhead = ({ hospitalId, initial }) => {
  const [lh, setLh] = useState({
    letterheadFile: initial?.letterheadFile || '',
    letterheadName: initial?.letterheadName || '',
    letterheadTopMm: initial?.letterheadTopMm ?? 40,
    letterheadBottomMm: initial?.letterheadBottomMm ?? 30,
  });
  const [busy, setBusy] = useState(false);
  const fileRef = useRef(null);

  if (!hospitalId) {
    return <p className="text-xs text-gray-400">Save the hospital first, then upload its letterhead.</p>;
  }

  const upload = async (file) => {
    if (!file) return;
    setBusy(true);
    try {
      const { data } = await uploadHospitalLetterheadAPI(hospitalId, file);
      setLh(data);
      toast.success('Letterhead uploaded');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to upload letterhead');
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const remove = async () => {
    if (!window.confirm('Remove this letterhead? Final bills will print the plain hospital header.')) return;
    setBusy(true);
    try {
      const { data } = await deleteHospitalLetterheadAPI(hospitalId);
      setLh(data);
      toast.success('Letterhead removed');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to remove letterhead');
    } finally {
      setBusy(false);
    }
  };

  const saveMargins = async (patch) => {
    const next = { ...lh, ...patch };
    setLh(next);
    try {
      const { data } = await setHospitalLetterheadMarginsAPI(hospitalId, {
        letterheadTopMm: next.letterheadTopMm, letterheadBottomMm: next.letterheadBottomMm,
      });
      setLh(data);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to save margins');
    }
  };

  const view = () => previewHospitalLetterhead(hospitalId).catch((err) => toast.error(err.message || 'Failed to open letterhead'));

  const mmInput = (key, label) => (
    <label className="flex items-center gap-2 text-xs text-gray-600">
      {label}
      <input type="number" min="0" max="120" defaultValue={lh[key]} key={`${key}-${lh[key]}`}
        onBlur={(e) => { const v = parseInt(e.target.value, 10); if (Number.isFinite(v) && v !== lh[key]) saveMargins({ [key]: v }); }}
        className="w-16 px-2 py-1 border border-gray-300 rounded-lg text-sm" />
      mm
    </label>
  );

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        {lh.letterheadFile ? (
          <>
            <span className="text-sm text-gray-700 truncate max-w-[16rem]" title={lh.letterheadName}>{lh.letterheadName || 'Letterhead'}</span>
            <button type="button" onClick={view} className="text-sm text-primary-600 hover:text-primary-700 font-medium">View</button>
            <button type="button" disabled={busy} onClick={() => fileRef.current?.click()} className="text-sm text-primary-600 hover:text-primary-700 font-medium disabled:opacity-50">Replace</button>
            <button type="button" disabled={busy} onClick={remove} className="text-sm text-red-500 hover:text-red-600 font-medium disabled:opacity-50">Remove</button>
          </>
        ) : (
          <button type="button" disabled={busy} onClick={() => fileRef.current?.click()}
            className="px-3 py-1.5 text-sm border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-50 disabled:opacity-50">
            {busy ? 'Uploading…' : 'Upload letterhead'}
          </button>
        )}
        <input ref={fileRef} type="file" accept=".png,.jpg,.jpeg,.pdf" className="hidden" onChange={(e) => upload(e.target.files?.[0])} />
      </div>
      {lh.letterheadFile && (
        <div className="flex flex-wrap gap-4">
          {mmInput('letterheadTopMm', 'Header space')}
          {mmInput('letterheadBottomMm', 'Footer space')}
        </div>
      )}
      <p className="text-xs text-gray-400">
        Upload the hospital's letterpad as a PDF or a scan / photo (PNG / JPG) of any size — final bills are always printed on A4 with the letterpad fitted to the page. The header / footer space defaults (40 / 30 mm) suit most letterpads; increase them only if the bill overlaps the letterpad's header or footer. A wide header strip prints as the top band instead. No letterhead prints the hospital logo, name and contacts.
      </p>
    </div>
  );
};

export default HospitalLetterhead;
