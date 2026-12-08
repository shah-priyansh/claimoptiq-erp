import React, { useState } from 'react';
import { HiOutlineX, HiOutlinePlus, HiOutlineRefresh } from 'react-icons/hi';
import { toast } from 'react-toastify';
import { getAutoReminderPreviewAPI } from '../../services/api';

const parseDays = (v) => [...new Set(String(v || '')
  .split(/[,\s]+/)
  .filter((x) => /^[+-]?\d{1,3}$/.test(x))
  .map(Number))]
  .sort((a, b) => a - b);

export const offsetLabel = (d) => {
  if (d === 0) return 'On the due date';
  const n = Math.abs(d);
  return `${n} day${n === 1 ? '' : 's'} ${d < 0 ? 'before' : 'after'} due date`;
};

const fmtDate = (d) => (d ? new Date(d).toLocaleDateString('en-GB') : '-');

// Settings → Payment Reminder → automatic WhatsApp reminders. Values live in
// the parent form (saved with "Save Settings"); the schedule runs server-side
// (backend/services/autoReminder.js).
const AutoReminderSection = ({ form, setForm, inputCls }) => {
  const days = parseDays(form.wa_auto_reminder_days);
  const enabled = String(form.wa_auto_reminder_enabled) === 'true';
  const [count, setCount] = useState('1');
  const [when, setWhen] = useState('after');
  const [preview, setPreview] = useState(null);
  const [loadingPreview, setLoadingPreview] = useState(false);

  const setDays = (list) => setForm((f) => ({ ...f, wa_auto_reminder_days: list.join(',') }));

  const addDay = () => {
    const n = Math.abs(parseInt(count, 10));
    if (when !== 'on' && (!Number.isFinite(n) || n < 1 || n > 365)) {
      toast.error('Enter a number of days between 1 and 365');
      return;
    }
    const d = when === 'on' ? 0 : when === 'before' ? -n : n;
    if (days.includes(d)) { toast.info('Already in the schedule'); return; }
    setDays([...days, d].sort((a, b) => a - b));
  };

  const loadPreview = async () => {
    setLoadingPreview(true);
    try {
      const { data } = await getAutoReminderPreviewAPI();
      setPreview(data);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to load today\'s list');
    } finally {
      setLoadingPreview(false);
    }
  };

  return (
    <div className="bg-white rounded-xl border border-gray-200 p-6 max-w-3xl">
      <div className="flex items-start justify-between gap-4 mb-1">
        <h2 className="text-base font-semibold text-gray-700">Automatic WhatsApp Reminders</h2>
        <button
          type="button"
          role="switch"
          aria-checked={enabled}
          onClick={() => setForm((f) => ({ ...f, wa_auto_reminder_enabled: enabled ? 'false' : 'true' }))}
          className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${enabled ? 'bg-green-500' : 'bg-gray-300'}`}
        >
          <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${enabled ? 'translate-x-6' : 'translate-x-1'}`} />
        </button>
      </div>
      <p className="text-xs text-gray-500 mb-4">
        Sends the approved <code>fcc_payment_reminder</code> WhatsApp template with the PDF statement to the hospital,
        at the time below, on each day in the schedule (counted from every unpaid invoice's due date).
        A hospital gets at most one reminder a day listing all its open invoices. Hospitals with
        "Auto WhatsApp reminders" turned off (Hospital → Edit) are skipped.
      </p>

      <div className={`grid grid-cols-1 sm:grid-cols-[180px_1fr] gap-4 ${enabled ? '' : 'opacity-60'}`}>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Send time (IST)</label>
          <input
            type="time"
            value={form.wa_auto_reminder_time || '10:00'}
            onChange={(e) => setForm((f) => ({ ...f, wa_auto_reminder_time: e.target.value }))}
            className={inputCls}
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Send on</label>
          <div className="flex flex-wrap gap-1.5 mb-2 min-h-[30px]">
            {days.length === 0 && <span className="text-xs text-gray-400 py-1.5">No days yet. Add at least one.</span>}
            {days.map((d) => (
              <span key={d} className={`inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded-full ${
                d < 0 ? 'bg-blue-50 text-blue-700' : d === 0 ? 'bg-amber-50 text-amber-700' : 'bg-red-50 text-red-700'
              }`}>
                {offsetLabel(d)}
                <button type="button" onClick={() => setDays(days.filter((x) => x !== d))} className="hover:opacity-70" title="Remove">
                  <HiOutlineX className="w-3.5 h-3.5" />
                </button>
              </span>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {when !== 'on' && (
              <input
                type="number" min={1} max={365}
                value={count}
                onChange={(e) => setCount(e.target.value)}
                className="w-20 px-2 py-1.5 border border-gray-300 rounded-lg text-sm"
              />
            )}
            <select value={when} onChange={(e) => setWhen(e.target.value)}
              className="px-2 py-1.5 border border-gray-300 rounded-lg text-sm bg-white">
              <option value="before">days before due date</option>
              <option value="on">on the due date</option>
              <option value="after">days after due date</option>
            </select>
            <button type="button" onClick={addDay}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-sm text-primary-700 border border-primary-200 rounded-lg hover:bg-primary-50">
              <HiOutlinePlus className="w-4 h-4" /> Add
            </button>
          </div>
        </div>
      </div>

      <div className="mt-5 pt-4 border-t border-gray-100">
        <div className="flex items-center justify-between gap-3 mb-2">
          <h3 className="text-sm font-semibold text-gray-700">Today's reminders</h3>
          <button type="button" onClick={loadPreview} disabled={loadingPreview}
            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs text-gray-600 border border-gray-200 rounded-lg hover:bg-gray-50 disabled:opacity-50">
            <HiOutlineRefresh className={`w-3.5 h-3.5 ${loadingPreview ? 'animate-spin' : ''}`} /> {preview ? 'Refresh' : 'Show list'}
          </button>
        </div>
        <p className="text-xs text-gray-400 mb-2">Uses the saved schedule, so save first. Nothing is sent from here.</p>
        {preview && (
          <div className="text-xs">
            {!preview.configured && (
              <p className="text-amber-700 bg-amber-50 rounded-lg px-3 py-2 mb-2">WhatsApp API is not set up on the server, so nothing will be sent.</p>
            )}
            {!preview.enabled && (
              <p className="text-amber-700 bg-amber-50 rounded-lg px-3 py-2 mb-2">Automatic reminders are off (saved setting).</p>
            )}
            <p className="text-gray-500 mb-2">
              {fmtDate(preview.date)} · last run: {preview.lastRun ? fmtDate(preview.lastRun) : 'never'} · {preview.due.length} hospital{preview.due.length === 1 ? '' : 's'} due today
            </p>
            {preview.due.length > 0 && (
              <div className="border border-gray-100 rounded-lg divide-y divide-gray-100">
                {preview.due.map((g) => (
                  <div key={`${g.name}-${g.phone}`} className="px-3 py-2 flex items-start justify-between gap-3">
                    <div>
                      <div className="font-medium text-gray-700">{g.name || '-'}</div>
                      <div className="text-gray-500">
                        {g.triggers.map((t) => `${t.invoiceNumber || 'Draft'} (${offsetLabel(t.offset).toLowerCase()})`).join(', ')}
                      </div>
                    </div>
                    <span className={g.phone ? 'text-gray-600' : 'text-red-600'}>{g.phone || 'No phone'}</span>
                  </div>
                ))}
              </div>
            )}
            {preview.sentToday?.length > 0 && (
              <p className="text-gray-500 mt-2">
                Already sent today: {preview.sentToday.filter((m) => m.status !== 'failed').length} · failed: {preview.sentToday.filter((m) => m.status === 'failed').length}
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

// Automatic settlement message: one switch. Sent from the claim save
// (backend/services/autoSettlement.js).
export const AutoSettlementSection = ({ form, setForm }) => {
  const enabled = String(form.wa_auto_settlement_enabled) === 'true';
  return (
    <div className="bg-white rounded-xl border border-gray-200 p-6 max-w-3xl">
      <div className="flex items-start justify-between gap-4 mb-1">
        <h2 className="text-base font-semibold text-gray-700">Automatic Settlement Message</h2>
        <button
          type="button"
          role="switch"
          aria-checked={enabled}
          onClick={() => setForm((f) => ({ ...f, wa_auto_settlement_enabled: enabled ? 'false' : 'true' }))}
          className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${enabled ? 'bg-green-500' : 'bg-gray-300'}`}
        >
          <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${enabled ? 'translate-x-6' : 'translate-x-1'}`} />
        </button>
      </div>
      <p className="text-xs text-gray-500">
        When a claim is marked <b>Settled</b>, the hospital gets the <code>fcc_claim_settlement</code> WhatsApp message
        with the settlement letter (files under "Settlement proof") attached as a PDF. If the letter is uploaded after the
        status is saved, it goes out as soon as the letter is uploaded. Each claim is sent once. Hospitals with
        "Auto settlement WhatsApp" turned off (Hospital → Edit) are skipped.
      </p>
    </div>
  );
};

export default AutoReminderSection;
