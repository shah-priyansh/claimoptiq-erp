import React, { useState, useEffect, useCallback } from 'react';
import Loader from '../../components/ui/Loader';
import { computeSalaryAPI, getSalaryRecordsAPI, getMySalaryAPI, updateSalaryRecordAPI, getOtSettingsAPI } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { toast } from 'react-toastify';
import { formatCurrency } from '../../utils/format';
import { HiOutlinePlus, HiOutlineTrash, HiOutlineDocumentDownload, HiOutlineLockClosed, HiChevronDown, HiOutlineInformationCircle } from 'react-icons/hi';
import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

const NativeSelect = ({ value, onChange, children }) => (
  <div className="relative inline-flex items-center">
    <select
      value={value}
      onChange={onChange}
      className="appearance-none bg-none pl-3 pr-8 py-2 border border-gray-300 rounded-lg text-sm bg-white text-gray-700 focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-primary-500 cursor-pointer"
    >
      {children}
    </select>
    <HiChevronDown className="pointer-events-none absolute right-2.5 w-4 h-4 text-gray-400" />
  </div>
);

const fmtMin = (m) => { const h = Math.floor(m / 60); const mn = m % 60; return `${h}h ${String(mn).padStart(2, '0')}m`; };
// Signed h/m, safe for negatives (net balance can go either way).
const fmtSigned = (m) => { const a = Math.abs(m); return `${m < 0 ? '−' : '+'}${Math.floor(a / 60)}h ${String(a % 60).padStart(2, '0')}m`; };

const countSundays = (year, monthIdx0) => {
  const days = new Date(year, monthIdx0 + 1, 0).getDate();
  let count = 0;
  for (let d = 1; d <= days; d++) {
    if (new Date(year, monthIdx0, d).getDay() === 0) count++;
  }
  return count;
};

const sundaysInRecord = (r) => {
  const d = new Date(r.month);
  return countSundays(d.getUTCFullYear(), d.getUTCMonth());
};

const DEFAULT_OT_MULTS = { dailyMultiplier: 1.5, sundayMultiplier: 2.0, holidayMultiplier: 2.0 };

const computeBreakdown = (r, otMults = DEFAULT_OT_MULTS) => {
  const basicPerDay = r.basicSalary / r.calendarDays;
  // Basic is paid on PAID days (Sundays/holidays always paid; only working-day
  // absences dock). Fall back to presentDays for legacy records without paidDays.
  const paidDays = r.paidDays != null ? r.paidDays : r.presentDays;
  const earnedBasic = basicPerDay * paidDays;
  const hourlyRate = r.basicSalary / (r.calendarDays * r.employee.standardHours);
  const dailyOtAmt = (r.dailyOtMinutes / 60) * hourlyRate * otMults.dailyMultiplier;
  const sundayOtAmt = (r.sundayOtMinutes / 60) * hourlyRate * otMults.sundayMultiplier;
  const holidayOtAmt = (r.holidayOtMinutes / 60) * hourlyRate * otMults.holidayMultiplier;
  const fixedAllow = r.employee.allowances.reduce((s, a) => s + a.amount, 0);
  const extraAllow = (r.extraAllowances || []).reduce((s, a) => s + parseFloat(a.amount || 0), 0);
  const shortAmt = ((r.shortMinutes || 0) / 60) * hourlyRate;
  return { earnedBasic, dailyOtAmt, sundayOtAmt, holidayOtAmt, fixedAllow, extraAllow, shortAmt, totalOt: dailyOtAmt + sundayOtAmt + holidayOtAmt };
};

const fmtMult = (n) => `×${Number(n).toFixed(1)}`;

// absentDays from the API counts every docked day, unpaid leave included —
// split it so an approved unpaid leave isn't shown as a plain absence.
const LeaveBadges = ({ r }) => {
  const unpaid = r.unpaidLeaveDays || 0;
  const paid = r.paidLeaveDays || 0;
  const absent = Math.max(0, (r.absentDays || 0) - unpaid);
  const cls = 'inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-semibold border';
  return (
    <>
      {absent > 0 && (
        <span className={`${cls} bg-red-100 border-red-300 text-red-800`} title={`${absent} working day(s) absent without leave — basic docked`}>
          {absent} Absent
        </span>
      )}
      {unpaid > 0 && (
        <span className={`${cls} bg-rose-50 border-rose-300 text-rose-700`} title={`${unpaid} approved unpaid leave day(s) — basic docked`}>
          {unpaid} Unpaid Leave
        </span>
      )}
      {paid > 0 && (
        <span className={`${cls} bg-emerald-50 border-emerald-300 text-emerald-700`} title={`${paid} approved paid leave / off-swap day(s) — paid`}>
          {paid} Paid Leave
        </span>
      )}
    </>
  );
};

// Final OT = gross OT minus weekday short hours; the amount only drops when
// the admin opted to deduct short hours for this record.
const finalOt = (r, bd) => {
  const gross = (r.dailyOtMinutes || 0) + (r.sundayOtMinutes || 0) + (r.holidayOtMinutes || 0);
  const short = r.shortMinutes || 0;
  const deducted = !!r.shortHoursDeducted && short > 0;
  return { gross, short, net: gross - short, amount: bd.totalOt - (deducted ? bd.shortAmt : 0), deducted };
};

// Read-only salary breakdown shown inside an expanded row — shared by the
// admin view and the employee self-view so both see identical detail.
const SalaryDetailBody = ({ r, otMults, canEdit, onUpdate }) => {
  const bd = computeBreakdown(r, otMults);
  const [savingShort, setSavingShort] = useState(false);
  const canToggleShort = canEdit && !r.isFinalized && typeof onUpdate === 'function';
  const shortDeducted = !!r.shortHoursDeducted;

  const toggleShortDeducted = async (val) => {
    if (val === shortDeducted) return;
    setSavingShort(true);
    try {
      const { data } = await updateSalaryRecordAPI(r.id, { shortHoursDeducted: val });
      onUpdate(data);
      toast.success(val ? 'Short hours will be deducted from pay' : 'Short hours are tracking-only again');
    } catch { toast.error('Failed to update'); }
    finally { setSavingShort(false); }
  };

  return (
    <>
      {/* Salary breakdown */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs mb-4">
        <div><span className="text-gray-500">Basic Salary:</span> <span className="font-semibold">{formatCurrency(r.basicSalary)}</span></div>
        <div><span className="text-gray-500">Calendar Days:</span> <span className="font-semibold">{r.calendarDays}</span></div>
        <div><span className="text-gray-500">Per Day Rate:</span> <span className="font-semibold">{formatCurrency(r.basicSalary / r.calendarDays)}</span></div>
        <div><span className="text-gray-500">Earned Basic:</span> <span className="font-semibold">{formatCurrency(bd.earnedBasic)}</span></div>
        <div><span className="text-gray-500">Fixed Allow:</span> <span className="font-semibold">{formatCurrency(bd.fixedAllow)}</span></div>
        <div><span className="text-gray-500">Extra Allow:</span> <span className="font-semibold">{formatCurrency(bd.extraAllow)}</span></div>
        <div><span className="text-gray-500">Hourly Rate:</span> <span className="font-semibold">{formatCurrency(r.basicSalary / (r.calendarDays * r.employee.standardHours))}</span></div>
        <div><span className="text-gray-500">OT Total:</span> <span className="font-semibold text-green-600">{formatCurrency(bd.totalOt)}</span></div>
      </div>

      <div className="flex flex-col">
      {/* Overtime detail panel — shows if worked extra/sunday/holiday and at what rate */}
      <div className="bg-white border border-gray-200 rounded-lg p-3">
        <div className="flex items-center justify-between mb-2">
          <p className="text-xs font-semibold text-gray-700 uppercase tracking-wide">Overtime Detail</p>
          {bd.totalOt > 0
            ? <span className="text-[10px] text-green-700 bg-green-50 border border-green-200 px-2 py-0.5 rounded-full font-semibold">{formatCurrency(bd.totalOt)} earned</span>
            : <span className="text-[10px] text-gray-500 bg-gray-50 border border-gray-200 px-2 py-0.5 rounded-full font-medium">No OT this month</span>}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <div className={`rounded-md px-3 py-2 border ${r.dailyOtMinutes > 0 ? 'bg-yellow-50 border-yellow-200' : 'bg-gray-50 border-gray-200'}`}>
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-gray-700">Daily OT</span>
              <span className="text-[10px] text-gray-500 font-medium">{fmtMult(otMults.dailyMultiplier)}</span>
            </div>
            <div className="text-[11px] text-gray-500 mt-1">
              {r.dailyOtMinutes > 0 ? <><span className="text-gray-700 font-semibold">{fmtMin(r.dailyOtMinutes)}</span> on weekdays</> : <span className="italic">Not worked</span>}
            </div>
            <div className="text-sm font-bold text-gray-800 mt-0.5">{formatCurrency(bd.dailyOtAmt)}</div>
          </div>
          <div className={`rounded-md px-3 py-2 border ${r.sundayOtMinutes > 0 ? 'bg-purple-50 border-purple-200' : 'bg-gray-50 border-gray-200'}`}>
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-gray-700">Sunday OT</span>
              <span className="text-[10px] text-gray-500 font-medium">{fmtMult(otMults.sundayMultiplier)}</span>
            </div>
            <div className="text-[11px] text-gray-500 mt-1">
              {r.sundayOtMinutes > 0 ? <><span className="text-gray-700 font-semibold">{fmtMin(r.sundayOtMinutes)}</span> on Sundays</> : <span className="italic">Not worked</span>}
            </div>
            <div className="text-sm font-bold text-gray-800 mt-0.5">{formatCurrency(bd.sundayOtAmt)}</div>
          </div>
          <div className={`rounded-md px-3 py-2 border ${r.holidayOtMinutes > 0 ? 'bg-orange-50 border-orange-200' : 'bg-gray-50 border-gray-200'}`}>
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-gray-700">Holiday OT</span>
              <span className="text-[10px] text-gray-500 font-medium">{fmtMult(otMults.holidayMultiplier)}</span>
            </div>
            <div className="text-[11px] text-gray-500 mt-1">
              {r.holidayOtMinutes > 0 ? <><span className="text-gray-700 font-semibold">{fmtMin(r.holidayOtMinutes)}</span> on holidays</> : <span className="italic">Not worked</span>}
            </div>
            <div className="text-sm font-bold text-gray-800 mt-0.5">{formatCurrency(bd.holidayOtAmt)}</div>
          </div>
        </div>
      </div>

      {/* Hours summary — Gross OT vs weekday short hours, and the net balance.
          Tracking only: pay is on Gross OT above; short hours are shown so the
          admin can decide whether to offset them (Sunday/holiday OT often pays a
          higher rate than a weekday shortfall would claw back). */}
      {(() => {
        const grossOt = (r.dailyOtMinutes || 0) + (r.sundayOtMinutes || 0) + (r.holidayOtMinutes || 0);
        const shortMin = r.shortMinutes || 0;
        const net = grossOt - shortMin;
        return (
          <div className="bg-white border border-gray-200 rounded-lg p-3 mb-3 order-first">
            <div className="flex items-center justify-between mb-2 flex-wrap gap-2">
              <p className="text-xs font-semibold text-gray-700 uppercase tracking-wide">Hours Summary</p>
              {canToggleShort ? (
                <div className="flex items-center gap-2">
                  <span className="text-[11px] text-gray-600">Deduct short hours from pay?</span>
                  <div className="inline-flex rounded-full border border-gray-300 overflow-hidden">
                    <button
                      type="button"
                      disabled={savingShort}
                      onClick={() => toggleShortDeducted(true)}
                      className={`px-2.5 py-0.5 text-[10px] font-semibold transition-colors disabled:opacity-50 ${shortDeducted ? 'bg-red-600 text-white' : 'bg-white text-gray-500 hover:bg-gray-50'}`}
                    >
                      Yes
                    </button>
                    <button
                      type="button"
                      disabled={savingShort}
                      onClick={() => toggleShortDeducted(false)}
                      className={`px-2.5 py-0.5 text-[10px] font-semibold border-l border-gray-300 transition-colors disabled:opacity-50 ${!shortDeducted ? 'bg-gray-700 text-white' : 'bg-white text-gray-500 hover:bg-gray-50'}`}
                    >
                      No
                    </button>
                  </div>
                </div>
              ) : (
                <span className={`text-[10px] px-2 py-0.5 rounded-full font-medium border ${shortDeducted ? 'text-red-700 bg-red-50 border-red-200' : 'text-gray-500 bg-gray-50 border-gray-200'}`}>
                  {shortDeducted ? 'deducted from pay' : 'tracking · not deducted from pay'}
                </span>
              )}
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div className="rounded-md px-3 py-2 border bg-green-50 border-green-200">
                <div className="text-[11px] font-semibold text-gray-700">Gross OT</div>
                <div className="text-sm font-bold text-green-700 mt-0.5">{fmtMin(grossOt)}</div>
                <div className="text-[10px] text-gray-500 mt-0.5">Daily + Sunday + Holiday</div>
              </div>
              <div className={`rounded-md px-3 py-2 border ${shortMin > 0 ? 'bg-red-50 border-red-200' : 'bg-gray-50 border-gray-200'}`}>
                <div className="text-[11px] font-semibold text-gray-700">Short Hours</div>
                <div className={`text-sm font-bold mt-0.5 ${shortMin > 0 ? 'text-red-600' : 'text-gray-700'}`}>{shortMin > 0 ? `−${fmtMin(shortMin)}` : fmtMin(0)}</div>
                <div className="text-[10px] text-gray-500 mt-0.5">Weekday shortfall vs {r.employee.standardHours}h</div>
                {shortDeducted && shortMin > 0 && (
                  <div className="text-[10px] text-red-600 font-semibold mt-0.5">−{formatCurrency(bd.shortAmt)} deducted</div>
                )}
              </div>
              <div className="rounded-md px-3 py-2 border bg-gray-50 border-gray-300">
                <div className="text-[11px] font-semibold text-gray-700">Final OT (Net)</div>
                <div className={`text-sm font-bold mt-0.5 ${net < 0 ? 'text-red-600' : 'text-green-700'}`}>{fmtSigned(net)}</div>
                <div className="text-[10px] text-gray-500 mt-0.5">Gross OT − Short Hours</div>
              </div>
            </div>
          </div>
        );
      })()}
      </div>
    </>
  );
};

const ExtraAllowanceEditor = ({ record, onUpdate }) => {
  const [items, setItems] = useState(record.extraAllowances || []);
  const [saving, setSaving] = useState(false);
  const add = () => setItems(i => [...i, { name: '', amount: '' }]);
  const remove = (idx) => setItems(i => i.filter((_, j) => j !== idx));
  const set = (idx, k, v) => setItems(i => i.map((a, j) => j === idx ? { ...a, [k]: v } : a));

  const save = async () => {
    setSaving(true);
    try {
      const { data } = await updateSalaryRecordAPI(record.id, { extraAllowances: items });
      toast.success('Allowances saved');
      onUpdate(data);
    } catch { toast.error('Failed to save'); }
    finally { setSaving(false); }
  };

  return (
    <div className="space-y-2 mt-2">
      {items.map((a, i) => (
        <div key={i} className="flex gap-2 items-center">
          <input placeholder="Name (e.g. Bonus)" value={a.name} onChange={e => set(i, 'name', e.target.value)}
            className="flex-1 px-2 py-1 border border-gray-300 rounded text-xs focus:ring-1 focus:ring-primary-500" />
          <input placeholder="₹" type="number" step="0.01" value={a.amount} onChange={e => set(i, 'amount', e.target.value)}
            className="w-24 px-2 py-1 border border-gray-300 rounded text-xs focus:ring-1 focus:ring-primary-500" />
          <button onClick={() => remove(i)} className="text-red-400 hover:text-red-600"><HiOutlineTrash className="w-3.5 h-3.5" /></button>
        </div>
      ))}
      <div className="flex gap-2 mt-1">
        <button onClick={add} className="text-xs text-primary-600 hover:text-primary-700 font-medium">+ Add</button>
        <button onClick={save} disabled={saving}
          className="text-xs text-white bg-primary-600 hover:bg-primary-700 px-3 py-1 rounded font-medium disabled:opacity-50">
          {saving ? 'Saving...' : 'Save'}
        </button>
      </div>
    </div>
  );
};

const SalaryRow = ({ r, canEdit, onUpdate, onFinalize, otMults }) => {
  const [expanded, setExpanded] = useState(false);
  const [changing, setChanging] = useState(false);
  const bd = computeBreakdown(r, otMults);

  const handleStatusChange = async (newValue) => {
    setChanging(true);
    try {
      await onFinalize(r.id, newValue);
    } finally {
      setChanging(false);
    }
  };

  const hasAnyOt = r.dailyOtMinutes > 0 || r.sundayOtMinutes > 0 || r.holidayOtMinutes > 0;
  const fo = finalOt(r, bd);

  return (
    <>
      <tr
        className={`text-sm cursor-pointer transition-colors ${expanded ? 'bg-blue-50/40' : 'hover:bg-gray-50'}`}
        onClick={() => setExpanded(e => !e)}
      >
        <td className="py-3 px-4 align-middle">
          <div className="flex items-center gap-2">
            <HiChevronDown className={`w-3.5 h-3.5 text-gray-400 transition-transform ${expanded ? 'rotate-180' : ''}`} />
            <span className="font-semibold text-primary-600">{r.employee.empNumber}</span>
          </div>
        </td>
        <td className="py-3 px-4 align-middle font-medium text-gray-800">{r.employee.name}</td>
        <td className="py-3 px-4 align-middle">
          <div className="text-gray-700 font-medium tabular-nums" title="Paid days (Sundays & holidays always paid) / calendar days">
            {r.paidDays != null ? r.paidDays : r.presentDays}<span className="text-gray-400">/{r.calendarDays}</span>
          </div>
          <div className="flex flex-wrap gap-1 mt-1">
            <LeaveBadges r={r} />
            <span
              className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-semibold border ${
                r.sundayPresentDays > 0
                  ? 'bg-purple-100 border-purple-300 text-purple-800'
                  : 'bg-purple-50 border-purple-200 text-purple-600'
              }`}
              title={`${sundaysInRecord(r)} Sunday(s) in month — ${r.sundayPresentDays || 0} worked`}
            >
              {r.sundayPresentDays > 0 ? `${r.sundayPresentDays}/` : ''}{sundaysInRecord(r)} Sun
            </span>
            {(r.holidayCount > 0 || r.holidayPresentDays > 0) && (
              <span
                className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-semibold border ${
                  r.holidayPresentDays > 0
                    ? 'bg-orange-100 border-orange-300 text-orange-800'
                    : 'bg-orange-50 border-orange-200 text-orange-600'
                }`}
                title={`${r.holidayCount || 0} Holiday(s) in month — ${r.holidayPresentDays || 0} worked`}
              >
                {r.holidayPresentDays > 0 ? `${r.holidayPresentDays}/` : ''}{r.holidayCount || 0} Hol
              </span>
            )}
          </div>
        </td>
        <td className="py-3 px-4 align-middle text-gray-700 tabular-nums">{formatCurrency(bd.earnedBasic)}</td>
        <td className="py-3 px-4 align-middle text-gray-700 tabular-nums">{formatCurrency(bd.fixedAllow + bd.extraAllow)}</td>
        <td className="py-3 px-4 align-middle">
          {(hasAnyOt || fo.short > 0) && (
            <div className="mb-1" title="Final OT = Gross OT − weekday short hours">
              <span className={`text-sm font-bold tabular-nums ${fo.net < 0 ? 'text-red-600' : 'text-green-700'}`}>{fmtSigned(fo.net)}</span>
              <span className="ml-1 text-[10px] font-semibold text-gray-500 uppercase">Final</span>
              {fo.short > 0 && (
                <div className="text-[10px] text-gray-500 tabular-nums">{fmtMin(fo.gross)} OT − {fmtMin(fo.short)} short</div>
              )}
            </div>
          )}
          {hasAnyOt ? (
            <div className="flex flex-wrap gap-1">
              {r.dailyOtMinutes > 0 && (
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-yellow-50 border border-yellow-200 text-[10px] font-semibold text-yellow-800">
                  <span className="w-1 h-1 rounded-full bg-yellow-500" />{fmtMin(r.dailyOtMinutes)} <span className="text-yellow-600/70 font-normal">Daily</span>
                </span>
              )}
              {r.sundayOtMinutes > 0 && (
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-purple-50 border border-purple-200 text-[10px] font-semibold text-purple-800">
                  <span className="w-1 h-1 rounded-full bg-purple-500" />{fmtMin(r.sundayOtMinutes)} <span className="text-purple-600/70 font-normal">Sun</span>
                </span>
              )}
              {r.holidayOtMinutes > 0 && (
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-orange-50 border border-orange-200 text-[10px] font-semibold text-orange-800">
                  <span className="w-1 h-1 rounded-full bg-orange-500" />{fmtMin(r.holidayOtMinutes)} <span className="text-orange-600/70 font-normal">Hol</span>
                </span>
              )}
            </div>
          ) : (
            <span className="text-[11px] text-gray-400 italic">No OT</span>
          )}
        </td>
        <td className={`py-3 px-4 align-middle tabular-nums ${hasAnyOt || fo.deducted ? 'font-semibold' : 'text-gray-400'} ${fo.amount < 0 ? 'text-red-600' : 'text-green-700'}`}>
          {hasAnyOt || fo.deducted ? (
            <>
              {formatCurrency(fo.amount)}
              {fo.deducted && (
                <div className="text-[10px] font-normal text-gray-500">{formatCurrency(bd.totalOt)} − {formatCurrency(bd.shortAmt)} short</div>
              )}
            </>
          ) : '—'}
        </td>
        <td className="py-3 px-4 align-middle">
          <span className="font-bold text-gray-900 tabular-nums">{formatCurrency(r.totalAmount)}</span>
        </td>
        <td className="py-3 px-4 align-middle">
          {changing
            ? <span className="inline-flex text-[10px] text-gray-500 bg-gray-100 px-2 py-0.5 rounded-full font-semibold animate-pulse">Updating…</span>
            : r.isFinalized
              ? <span className="inline-flex items-center gap-1 text-[10px] text-green-700 font-semibold bg-green-100 px-2 py-0.5 rounded-full"><HiOutlineLockClosed className="w-3 h-3" />Finalized</span>
              : <span className="inline-flex text-[10px] text-yellow-800 bg-yellow-100 px-2 py-0.5 rounded-full font-semibold">Draft</span>}
        </td>
        <td className="py-3 px-4 align-middle text-right">
          {canEdit && (
            r.isFinalized ? (
              <button
                onClick={e => { e.stopPropagation(); handleStatusChange(false); }}
                disabled={changing}
                className="text-xs bg-white border border-yellow-400 text-yellow-700 hover:bg-yellow-50 px-2.5 py-1 rounded-md font-semibold disabled:opacity-50 transition-colors"
              >
                {changing ? 'Updating…' : 'Revert'}
              </button>
            ) : (
              <button
                onClick={e => { e.stopPropagation(); handleStatusChange(true); }}
                disabled={changing}
                className="text-xs bg-green-600 hover:bg-green-700 text-white px-3 py-1 rounded-md font-semibold disabled:opacity-50 transition-colors shadow-sm"
              >
                {changing ? 'Updating…' : 'Finalize'}
              </button>
            )
          )}
        </td>
      </tr>
      {expanded && (
        <tr className="bg-blue-50/40">
          <td colSpan={10} className="px-6 py-4">
            <div className="mb-3">
              <SalaryDetailBody r={r} otMults={otMults} canEdit={canEdit} onUpdate={onUpdate} />
            </div>

            {canEdit && !r.isFinalized && (
              <div>
                <p className="text-xs font-semibold text-gray-600 mb-1">Extra / Variable Allowances</p>
                <ExtraAllowanceEditor record={r} onUpdate={onUpdate} />
              </div>
            )}
            {r.extraAllowances?.length > 0 && r.isFinalized && (
              <div>
                <p className="text-xs font-semibold text-gray-600 mb-1">Extra Allowances</p>
                {r.extraAllowances.map((a, i) => (
                  <div key={i} className="text-xs text-gray-600">{a.name}: {formatCurrency(a.amount)}</div>
                ))}
              </div>
            )}
          </td>
        </tr>
      )}
    </>
  );
};

const AdminSalaryView = ({ canEdit }) => {
  const now = new Date();
  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(false);
  const [computing, setComputing] = useState(false);
  const [selMonth, setSelMonth] = useState(now.getMonth() + 1);
  const [selYear, setSelYear] = useState(now.getFullYear());
  const [otMults, setOtMults] = useState(DEFAULT_OT_MULTS);
  const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await getSalaryRecordsAPI({ month: selMonth, year: selYear });
      setRecords(data);
    } catch { toast.error('Failed to load salary records'); }
    finally { setLoading(false); }
  }, [selMonth, selYear]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    getOtSettingsAPI()
      .then(({ data }) => setOtMults({
        dailyMultiplier: data.dailyMultiplier,
        sundayMultiplier: data.sundayMultiplier,
        holidayMultiplier: data.holidayMultiplier,
      }))
      .catch(() => {});
  }, []);

  const handleCompute = async () => {
    setComputing(true);
    try {
      await computeSalaryAPI({ month: selMonth, year: selYear });
      toast.success('Salary computed');
      load();
    } catch { toast.error('Failed to compute salary'); }
    finally { setComputing(false); }
  };

  const handleFinalize = async (id, isFinalized) => {
    try {
      const { data } = await updateSalaryRecordAPI(id, { isFinalized });
      setRecords(prev => prev.map(r => r.id === id ? data : r));
      toast.success(isFinalized ? 'Salary finalized' : 'Reverted to draft');
    } catch { toast.error(isFinalized ? 'Failed to finalize' : 'Failed to revert to draft'); }
  };

  const handleUpdate = (updated) => {
    setRecords(prev => prev.map(r => r.id === updated.id ? updated : r));
  };

  const exportExcel = () => {
    const monthLabel = `${months[selMonth - 1]} ${selYear}`;
    const wb = XLSX.utils.book_new();
    const headers = ['EMP No', 'Name', 'Basic Salary', 'Calendar Days', 'Sundays', 'Present Days', 'Paid Days', 'Absent Days', 'Paid Leave', 'Unpaid Leave', 'Earned Basic',
      'Fixed Allow', 'Extra Allow', 'Daily OT Min', 'Sunday OT Min', 'Holiday OT Min', 'OT Amount', 'Total Salary', 'Status'];

    const r2 = (v) => Math.round(v * 100) / 100;
    const rows = records.map(r => {
      const bd = computeBreakdown(r, otMults);
      const paidDays = r.paidDays != null ? r.paidDays : r.presentDays;
      return [r.employee.empNumber, r.employee.name, r2(r.basicSalary), r.calendarDays, sundaysInRecord(r), r.presentDays,
        paidDays, Math.max(0, (r.absentDays || 0) - (r.unpaidLeaveDays || 0)), r.paidLeaveDays || 0, r.unpaidLeaveDays || 0,
        r2(bd.earnedBasic), r2(bd.fixedAllow), r2(bd.extraAllow), r.dailyOtMinutes, r.sundayOtMinutes, r.holidayOtMinutes,
        r2(bd.totalOt), r2(r.totalAmount), r.isFinalized ? 'Finalized' : 'Draft'];
    });

    // Totals row — sum numeric columns, blank for non-numeric
    const tot = records.reduce((acc, r) => {
      const bd = computeBreakdown(r, otMults);
      acc.earnedBasic   += bd.earnedBasic;
      acc.fixedAllow    += bd.fixedAllow;
      acc.extraAllow    += bd.extraAllow;
      acc.dailyOtMin    += r.dailyOtMinutes;
      acc.sundayOtMin   += r.sundayOtMinutes;
      acc.holidayOtMin  += r.holidayOtMinutes;
      acc.totalOt       += bd.totalOt;
      acc.totalAmount   += r.totalAmount;
      return acc;
    }, { earnedBasic: 0, fixedAllow: 0, extraAllow: 0, dailyOtMin: 0, sundayOtMin: 0, holidayOtMin: 0, totalOt: 0, totalAmount: 0 });

    const totalsRow = ['', 'TOTAL', '', '', '', '', '', '', '', '',
      Math.round(tot.earnedBasic * 100) / 100,
      Math.round(tot.fixedAllow * 100) / 100,
      Math.round(tot.extraAllow * 100) / 100,
      tot.dailyOtMin, tot.sundayOtMin, tot.holidayOtMin,
      Math.round(tot.totalOt * 100) / 100,
      Math.round(tot.totalAmount * 100) / 100,
      ''];

    const ws = XLSX.utils.aoa_to_sheet([headers, ...rows, [], totalsRow]);
    ws['!cols'] = headers.map((_, i) => ({ wch: i < 2 ? 18 : 14 }));
    XLSX.utils.book_append_sheet(wb, ws, monthLabel);
    XLSX.writeFile(wb, `salary_${months[selMonth-1]}_${selYear}.xlsx`);
  };

  const exportPDF = () => {
    const monthLabel = `${months[selMonth - 1]} ${selYear}`;
    const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
    doc.setFontSize(13); doc.setFont('helvetica', 'bold');
    doc.text(`Staff Salary — ${monthLabel}`, 14, 14);
    doc.setFontSize(8); doc.setFont('helvetica', 'normal');
    doc.text(`Generated: ${new Date().toLocaleDateString('en-IN')} | ${records.length} employee(s)`, 14, 20);

    const tot = records.reduce((acc, r) => {
      const bd = computeBreakdown(r, otMults);
      acc.earnedBasic  += bd.earnedBasic;
      acc.allowances   += bd.fixedAllow + bd.extraAllow;
      acc.totalOt      += bd.totalOt;
      acc.totalAmount  += r.totalAmount;
      return acc;
    }, { earnedBasic: 0, allowances: 0, totalOt: 0, totalAmount: 0 });

    autoTable(doc, {
      startY: 25,
      head: [['EMP', 'Name', 'Days', 'Sundays', 'Earned Basic', 'Allowances', 'Daily OT', 'Sun OT', 'Hol OT', 'OT Amt', 'Total', 'Status']],
      body: records.map(r => {
        const bd = computeBreakdown(r, otMults);
        return [r.employee.empNumber, r.employee.name, `${r.paidDays != null ? r.paidDays : r.presentDays}/${r.calendarDays}`,
          sundaysInRecord(r),
          formatCurrency(bd.earnedBasic), formatCurrency(bd.fixedAllow + bd.extraAllow),
          fmtMin(r.dailyOtMinutes), fmtMin(r.sundayOtMinutes), fmtMin(r.holidayOtMinutes),
          formatCurrency(bd.totalOt), formatCurrency(r.totalAmount), r.isFinalized ? 'Final' : 'Draft'];
      }),
      foot: [[
        '', `TOTAL (${records.length})`, '', '',
        formatCurrency(tot.earnedBasic),
        formatCurrency(tot.allowances),
        '', '', '',
        formatCurrency(tot.totalOt),
        formatCurrency(tot.totalAmount),
        '',
      ]],
      headStyles: { fillColor: [37, 99, 235], textColor: [255, 255, 255], fontStyle: 'bold', fontSize: 7 },
      bodyStyles: { fontSize: 7 },
      footStyles: { fillColor: [30, 64, 175], textColor: [255, 255, 255], fontStyle: 'bold', fontSize: 7 },
      showFoot: 'lastPage',
      theme: 'grid',
      margin: { left: 14, right: 14 },
    });
    doc.save(`salary_${months[selMonth-1]}_${selYear}.pdf`);
  };

  const total = records.reduce((s, r) => s + r.totalAmount, 0);
  const otTotals = records.reduce((acc, r) => {
    acc.daily   += r.dailyOtMinutes   || 0;
    acc.sunday  += r.sundayOtMinutes  || 0;
    acc.holiday += r.holidayOtMinutes || 0;
    if (r.sundayOtMinutes > 0)  acc.sundayWorkers  += 1;
    if (r.holidayOtMinutes > 0) acc.holidayWorkers += 1;
    if (r.dailyOtMinutes > 0)   acc.dailyWorkers   += 1;
    return acc;
  }, { daily: 0, sunday: 0, holiday: 0, dailyWorkers: 0, sundayWorkers: 0, holidayWorkers: 0 });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <NativeSelect value={selMonth} onChange={e => setSelMonth(Number(e.target.value))}>
          {months.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
        </NativeSelect>
        <NativeSelect value={selYear} onChange={e => setSelYear(Number(e.target.value))}>
          {[now.getFullYear() - 1, now.getFullYear(), now.getFullYear() + 1].map(y => <option key={y} value={y}>{y}</option>)}
        </NativeSelect>
        {canEdit && (
          <button onClick={handleCompute} disabled={computing}
            className="px-4 py-2 bg-primary-600 hover:bg-primary-700 text-white rounded-lg text-sm font-medium disabled:opacity-50">
            {computing ? 'Computing...' : 'Compute Salary'}
          </button>
        )}
        {records.length > 0 && (
          <>
            <button onClick={exportExcel} className="flex items-center gap-1 px-3 py-2 bg-green-600 hover:bg-green-700 text-white rounded-lg text-sm font-medium">
              <HiOutlineDocumentDownload className="w-4 h-4" /> XLS
            </button>
            <button onClick={exportPDF} className="flex items-center gap-1 px-3 py-2 bg-red-500 hover:bg-red-600 text-white rounded-lg text-sm font-medium">
              <HiOutlineDocumentDownload className="w-4 h-4" /> PDF
            </button>
          </>
        )}
      </div>

      {records.length > 0 && (
        <>
          <div className="bg-white rounded-xl border border-gray-200 p-4 flex flex-wrap gap-6">
            <div><p className="text-xs text-gray-400 font-semibold uppercase">Employees</p><p className="text-xl font-bold text-gray-800">{records.length}</p></div>
            <div><p className="text-xs text-gray-400 font-semibold uppercase">Total Payroll</p><p className="text-xl font-bold text-primary-600">{formatCurrency(total)}</p></div>
            <div><p className="text-xs text-gray-400 font-semibold uppercase">Finalized</p><p className="text-xl font-bold text-green-600">{records.filter(r => r.isFinalized).length}/{records.length}</p></div>
            <div className="border-l border-gray-200 pl-6">
              <p className="text-xs text-gray-400 font-semibold uppercase">Daily OT <span className="text-gray-400 font-medium">{fmtMult(otMults.dailyMultiplier)}</span></p>
              <p className="text-xl font-bold text-yellow-700">{fmtMin(otTotals.daily)}</p>
              <p className="text-[10px] text-gray-500">{otTotals.dailyWorkers} employee(s)</p>
            </div>
            <div>
              <p className="text-xs text-gray-400 font-semibold uppercase">Sunday OT <span className="text-gray-400 font-medium">{fmtMult(otMults.sundayMultiplier)}</span></p>
              <p className="text-xl font-bold text-purple-700">{fmtMin(otTotals.sunday)}</p>
              <p className="text-[10px] text-gray-500">{otTotals.sundayWorkers} employee(s)</p>
            </div>
            <div>
              <p className="text-xs text-gray-400 font-semibold uppercase">Holiday OT <span className="text-gray-400 font-medium">{fmtMult(otMults.holidayMultiplier)}</span></p>
              <p className="text-xl font-bold text-orange-700">{fmtMin(otTotals.holiday)}</p>
              <p className="text-[10px] text-gray-500">{otTotals.holidayWorkers} employee(s)</p>
            </div>
          </div>
          <div className="bg-blue-50 border border-blue-200 rounded-lg px-4 py-2.5 text-xs text-blue-900 flex items-start gap-2">
            <HiOutlineInformationCircle className="w-4 h-4 mt-0.5 flex-shrink-0 text-blue-600" />
            <div>
              <span className="font-semibold">Sundays</span> and <span className="font-semibold">holidays</span> are always paid — only working-day
              absences (a weekday with no attendance) reduce the basic. Worked minutes on Sundays/holidays count fully as OT;
              other weekdays count only hours beyond the standard duty. After changing attendance, holidays or OT multipliers, click
              <span className="font-semibold"> "Compute Salary"</span> to refresh draft records.
            </div>
          </div>
        </>
      )}

      <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="bg-gray-50 border-b border-gray-200">
              <tr>
                {['EMP No','Name','Days / Sundays','Earned Basic','Allowances','OT Hours','OT Amount','Total','Status',''].map(h => (
                  <th key={h} className="text-left py-3 px-4 text-xs font-semibold text-gray-500 uppercase whitespace-nowrap">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {loading ? (
                <tr><td colSpan={10} className="py-10"><Loader label="Loading…" /></td></tr>
              ) : records.length === 0 ? (
                <tr><td colSpan={10} className="py-10 text-center text-gray-400">Click "Compute Salary" to generate records</td></tr>
              ) : records.map(r => (
                <SalaryRow key={r.id} r={r} canEdit={canEdit} onUpdate={handleUpdate} onFinalize={handleFinalize} otMults={otMults} />
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

const MySalaryRow = ({ r, otMults }) => {
  const [expanded, setExpanded] = useState(false);
  const bd = computeBreakdown(r, otMults);
  const m = new Date(r.month);
  const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];

  return (
    <>
      <tr
        className={`cursor-pointer transition-colors ${expanded ? 'bg-blue-50/40' : 'hover:bg-gray-50'}`}
        onClick={() => setExpanded(e => !e)}
      >
        <td className="py-3 px-4 font-medium text-gray-800">
          <div className="flex items-center gap-2">
            <HiChevronDown className={`w-3.5 h-3.5 text-gray-400 transition-transform ${expanded ? 'rotate-180' : ''}`} />
            <span>{months[m.getMonth()]} {m.getFullYear()}</span>
          </div>
        </td>
        <td className="py-3 px-4 text-gray-600">
          <div className="tabular-nums" title="Paid days (Sundays & holidays always paid) / calendar days">
            {r.paidDays != null ? r.paidDays : r.presentDays}<span className="text-gray-400">/{r.calendarDays}</span>
          </div>
          <div className="flex flex-wrap gap-1 mt-1">
            <LeaveBadges r={r} />
            <span className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold border ${r.sundayPresentDays > 0 ? 'bg-purple-100 border-purple-300 text-purple-800' : 'bg-purple-50 border-purple-200 text-purple-600'}`}>
              {r.sundayPresentDays > 0 ? `${r.sundayPresentDays}/` : ''}{sundaysInRecord(r)} Sun
            </span>
            {(r.holidayCount > 0 || r.holidayPresentDays > 0) && (
              <span className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold border ${r.holidayPresentDays > 0 ? 'bg-orange-100 border-orange-300 text-orange-800' : 'bg-orange-50 border-orange-200 text-orange-600'}`}>
                {r.holidayPresentDays > 0 ? `${r.holidayPresentDays}/` : ''}{r.holidayCount || 0} Hol
              </span>
            )}
          </div>
        </td>
        <td className="py-3 px-4 text-gray-600">{formatCurrency(bd.earnedBasic)}</td>
        <td className="py-3 px-4 text-gray-600">{formatCurrency(bd.fixedAllow + bd.extraAllow)}</td>
        <td className="py-3 px-4 text-gray-600">{formatCurrency(finalOt(r, bd).amount)}</td>
        <td className="py-3 px-4 font-bold text-gray-900">{formatCurrency(r.totalAmount)}</td>
      </tr>
      {expanded && (
        <tr className="bg-blue-50/40">
          <td colSpan={6} className="px-6 py-4">
            <SalaryDetailBody r={r} otMults={otMults} />
            {r.extraAllowances?.length > 0 && (
              <div className="mt-3">
                <p className="text-xs font-semibold text-gray-600 mb-1">Extra Allowances</p>
                {r.extraAllowances.map((a, i) => (
                  <div key={i} className="text-xs text-gray-600">{a.name}: {formatCurrency(a.amount)}</div>
                ))}
              </div>
            )}
          </td>
        </tr>
      )}
    </>
  );
};

const MySalaryView = () => {
  const [records, setRecords] = useState([]);
  // 'loading' → fetching · 'loaded' → data (may be empty) · 'unlinked' → no
  // employee record tied to this account (404) · 'error' → server failure.
  const [state, setState] = useState('loading');
  const [otMults, setOtMults] = useState(DEFAULT_OT_MULTS);

  useEffect(() => {
    getMySalaryAPI()
      .then(r => { setRecords(r.data); setState('loaded'); })
      .catch(err => {
        // A staff account with no linked employee is an expected setup gap, not
        // a failure — show guidance instead of a misleading error toast.
        if (err.response?.status === 404) { setState('unlinked'); }
        else { setState('error'); toast.error('Failed to load salary'); }
      });
    getOtSettingsAPI()
      .then(({ data }) => setOtMults({
        dailyMultiplier: data.dailyMultiplier,
        sundayMultiplier: data.sundayMultiplier,
        holidayMultiplier: data.holidayMultiplier,
      }))
      .catch(() => {});
  }, []);

  return (
    <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 border-b border-gray-200">
            <tr>
              {['Month','Days / Sundays','Basic Earned','Allowances','OT Amount','Total'].map(h => (
                <th key={h} className="text-left py-3 px-4 text-xs font-semibold text-gray-500 uppercase">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {state === 'loading' ? (
              <tr><td colSpan={6} className="py-8"><Loader label="Loading…" /></td></tr>
            ) : state === 'unlinked' ? (
              <tr><td colSpan={6} className="py-10 text-center text-gray-500">
                <p className="font-medium text-gray-600">Your account isn’t linked to an employee record yet.</p>
                <p className="text-xs text-gray-400 mt-1">Please ask your administrator to link your account under Staff → Employees.</p>
              </td></tr>
            ) : state === 'error' ? (
              <tr><td colSpan={6} className="py-10 text-center text-gray-400">Couldn’t load your salary. Please try again later.</td></tr>
            ) : records.length === 0 ? (
              <tr><td colSpan={6} className="py-10 text-center text-gray-500">
                <p className="font-medium text-gray-600">No salary generated yet</p>
                <p className="text-xs text-gray-400 mt-1">Your salary will appear here once payroll is processed for a month you’ve worked.</p>
              </td></tr>
            ) : records.map(r => (
              <MySalaryRow key={r.id} r={r} otMults={otMults} />
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

const SalaryTab = ({ isAdmin, canEdit }) => {
  return isAdmin ? <AdminSalaryView canEdit={canEdit} /> : <MySalaryView />;
};

export default SalaryTab;
