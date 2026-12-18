import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  getDashboardAPI,
  getReportDashboardAPI,
  getHospitalsAPI,
  getInsuranceAPI,
} from '../../services/api';
import { formatINR } from '../reports/reportUtils';
import { formatDate } from '../../utils/format';
import { useAuth } from '../../context/AuthContext';
import {
  HiOutlineDocumentText,
  HiOutlineCheckCircle,
  HiOutlineOfficeBuilding,
  HiOutlineCurrencyRupee,
  HiOutlineTrendingUp,
  HiOutlineTrendingDown,
  HiOutlineCash,
  HiOutlineReceiptTax,
  HiOutlineUpload,
  HiChevronRight,
  HiChevronDown,
  HiOutlineRefresh,
  HiOutlineFolder,
  HiOutlineClock,
  HiOutlineCog,
  HiX,
  HiOutlineEye,
  HiOutlineEyeOff,
  HiArrowNarrowRight,
} from 'react-icons/hi';
import { statusCardStyle } from '../claimstatus/ClaimStatusMaster';
import Loader from '../../components/ui/Loader';
import SearchableSelect from '../../components/ui/SearchableSelect';
import {
  formatCompactINR,
  formatFullINR,
  SectionCard,
  Sparkline,
  CollectionDonut,
  ClaimStatusDonut,
  MonthlyTrendChart,
} from './ClaimDashboardCharts';

const toYmd = (d) => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

const getPresetDates = (preset) => {
  const now = new Date();
  if (preset === 'this_month') {
    const start = new Date(now.getFullYear(), now.getMonth(), 1);
    const end = new Date(now.getFullYear(), now.getMonth() + 1, 0);
    return { dateFrom: toYmd(start), dateTo: toYmd(end) };
  }
  if (preset === 'last_30') {
    const start = new Date(now);
    start.setDate(start.getDate() - 30);
    return { dateFrom: toYmd(start), dateTo: toYmd(now) };
  }
  if (preset === 'this_fy') {
    const fyStartYear = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
    return { dateFrom: `${fyStartYear}-04-01`, dateTo: `${fyStartYear + 1}-03-31` };
  }
  return { dateFrom: '', dateTo: '' };
};

const formatAsOf = (iso) => {
  const d = iso ? new Date(iso) : new Date();
  if (Number.isNaN(d.getTime())) return '';
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${dd}-${mm}-${yyyy} ${hh}:${min}`;
};

// Maps pipeline stage keys to ClaimOptiq's statusCardStyle color keys so the
// pipeline uses the exact same pastel + left-stripe palette as Status Breakdown.
const CASHLESS_STAGE_COLORS = {
  under_process: 'blue',
  query_hospital: 'yellow',
  initial_awaited: 'purple',
  initial_done: 'teal',
  final_awaited: 'indigo',
  final_approval: 'green',
  rejected: 'red',
};

const REIMB_STAGE_COLORS = {
  docs_pending: 'orange',
  file_submitted: 'teal',
  under_process: 'blue',
  query_received: 'yellow',
  approved: 'indigo',
  settled: 'green',
  rejected: 'red',
};

const JOURNEY_BAR_COLORS = [
  'bg-primary-500',
  'bg-blue-500',
  'bg-indigo-500',
  'bg-teal-500',
  'bg-green-600',
];

const CLAIM_TYPE_OPTIONS = [
  { value: '', label: 'All claims' },
  { value: 'cashless', label: 'Cashless' },
  { value: 'cashless_anywhere', label: 'Cashless Anywhere' },
  { value: 'reimbursement', label: 'Reimbursement' },
  { value: 'grievance', label: 'Grievance' },
];

const StatCard = ({ title, value, icon: Icon, color, subtitle, valueClassName = 'text-gray-900', onClick }) => {
  const clickable = typeof onClick === 'function';
  const Wrap = clickable ? 'button' : 'div';
  const len = String(value).length;
  const valueSizeClass = len > 16 ? 'text-lg' : len > 13 ? 'text-xl' : len > 10 ? 'text-2xl' : 'text-3xl';
  return (
    <Wrap
      {...(clickable ? { onClick, type: 'button' } : {})}
      className={`block text-left w-full bg-white rounded-2xl border border-gray-100 shadow-sm p-5 hover:shadow-md hover:-translate-y-0.5 transition-all duration-200 ${clickable ? 'cursor-pointer hover:border-primary-200 focus:outline-none focus:ring-2 focus:ring-primary-200' : ''}`}
    >
      <div className="flex items-start justify-between gap-3">
        <p className="flex-1 min-w-0 text-xs font-semibold text-gray-500 uppercase tracking-wider leading-tight pt-1">{title}</p>
        <div className={`w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 ${color}`}>
          <Icon className="w-5 h-5" />
        </div>
      </div>
      <p className={`${valueSizeClass} font-bold mt-2 tabular-nums leading-none truncate ${valueClassName}`} title={String(value)}>{value}</p>
      {subtitle && <p className="text-xs text-gray-400 mt-2 leading-tight">{subtitle}</p>}
    </Wrap>
  );
};

const DetailModal = ({ detail, onClose, onNavigate }) => {
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  if (!detail) return null;
  const { title, value, valueClassName, icon: Icon, color, rows = [], list, note, link, emptyText, countLabel } = detail;
  const isList = Array.isArray(list);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-gray-900/50 backdrop-blur-sm p-4 animate-[fadeIn_0.15s_ease-out]"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl shadow-2xl ring-1 ring-black/5 w-full max-w-lg flex flex-col max-h-[85vh] overflow-hidden animate-[modalIn_0.18s_ease-out]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 px-5 pt-5 pb-4 border-b border-gray-100">
          <div className="flex items-center gap-3 min-w-0">
            {Icon && (
              <div className={`w-11 h-11 rounded-2xl flex items-center justify-center flex-shrink-0 ${color}`}>
                <Icon className="w-5 h-5" />
              </div>
            )}
            <div className="min-w-0">
              <p className="text-[11px] font-semibold text-gray-400 uppercase tracking-wider truncate">{title}</p>
              <p className={`text-2xl font-bold tabular-nums leading-tight ${valueClassName || 'text-gray-900'}`}>{value}</p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-400 flex-shrink-0 transition-colors">
            <HiX className="w-5 h-5" />
          </button>
        </div>

        {isList && list.length > 0 && (
          <div className="flex items-center justify-between px-5 py-2.5 bg-gray-50/70 border-b border-gray-100">
            <span className="text-xs font-semibold text-gray-500">{countLabel || `${list.length} items`}</span>
            <span className="text-[11px] font-medium text-gray-400 uppercase tracking-wide">Highest first</span>
          </div>
        )}

        <div className="px-5 py-1 overflow-y-auto">
          {isList ? (
            list.length > 0 ? (
              <ul className="divide-y divide-gray-100">
                {list.map((it, i) => (
                  <li key={it.id || i} className="flex items-center gap-4 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-gray-800 truncate">{it.label || '—'}</p>
                      {(it.sub || it.date) && (
                        <p className="text-xs text-gray-400 truncate mt-0.5">
                          {[it.sub, it.date ? formatDate(it.date) : null].filter(Boolean).join(' · ')}
                        </p>
                      )}
                    </div>
                    <span className="text-sm font-semibold text-gray-900 tabular-nums flex-shrink-0">{formatINR(it.amount || 0)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-gray-400 py-8 text-center">{emptyText || 'No records this month.'}</p>
            )
          ) : rows.length > 0 ? (
            <div className="divide-y divide-gray-100">
              {rows.map((r, i) => (
                <div key={i} className="flex items-center justify-between gap-4 py-3">
                  <span className="flex items-center gap-2 text-sm text-gray-600 min-w-0">
                    {r.dot && <span className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ backgroundColor: r.dot }} />}
                    <span className="truncate">{r.label}</span>
                  </span>
                  <span className={`text-sm tabular-nums flex-shrink-0 ${r.strong ? 'font-bold' : 'font-semibold'} ${r.valueClassName || 'text-gray-800'}`}>{r.value}</span>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-gray-400 py-8 text-center">No further breakdown available.</p>
          )}
          {note && <p className="text-xs text-gray-400 mt-3 mb-2">{note}</p>}
        </div>

        {link && (
          <div className="px-5 py-4 border-t border-gray-100">
            <button
              type="button"
              onClick={() => onNavigate(link.to)}
              className="w-full flex items-center justify-center gap-1.5 px-4 py-2.5 text-sm bg-primary-600 hover:bg-primary-700 text-white rounded-xl font-semibold transition-colors"
            >
              {link.label}
              <HiChevronRight className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

const SectionLabel = ({ children, action }) => (
  <div className="flex items-center justify-between gap-3 mb-3">
    <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider">{children}</p>
    {action}
  </div>
);

const MASKED = '₹ ••••••';
const FINANCE_CACHE_KEY = 'dashboard_finance';
const CACHE_TTL = 60 * 1000;

const readCache = (key) => {
  try {
    const cached = sessionStorage.getItem(key);
    if (cached) {
      const { data, ts } = JSON.parse(cached);
      if (Date.now() - ts < CACHE_TTL) return data;
    }
  } catch {}
  return null;
};

const Dashboard = () => {
  const { roleSlug, canViewModule, user } = useAuth();
  const navigate = useNavigate();

  const isHospitalUser = !!user?.hospital;
  const isSuperAdmin = roleSlug === 'super_admin';

  const [filters, setFilters] = useState({
    preset: 'all_time',
    dateFrom: '',
    dateTo: '',
    hospital: '',
    insurance: '',
    claimType: '',
  });

  const [stats, setStats] = useState(null);
  const [finance, setFinance] = useState(() => readCache(FINANCE_CACHE_KEY));
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [hospitals, setHospitals] = useState([]);
  const [insurers, setInsurers] = useState([]);

  const [breakdownTab, setBreakdownTab] = useState('byHospital');
  const [breakdownSort, setBreakdownSort] = useState({ field: 'billed', dir: 'desc' });

  const [adminOpen, setAdminOpen] = useState(false);
  const [showFinance, setShowFinance] = useState(false);
  const [openKey, setOpenKey] = useState(null);

  const fetchDashboard = useCallback(async (f, forceRefresh = false) => {
    if (forceRefresh) setRefreshing(true);
    else setLoading((prev) => (stats ? prev : true));

    try {
      const params = {};
      if (f.dateFrom) params.dateFrom = f.dateFrom;
      if (f.dateTo) params.dateTo = f.dateTo;
      if (f.hospital) params.hospital = f.hospital;
      if (f.insurance) params.insurance = f.insurance;
      if (f.claimType) params.claimType = f.claimType;
      if (forceRefresh) params.refresh = '1';
      const { data } = await getDashboardAPI(params);
      setStats(data);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    fetchDashboard(filters);
  }, [filters, fetchDashboard]);

  useEffect(() => {
    if (!isHospitalUser) {
      getHospitalsAPI({ all: 'true', active: 'true' })
        .then(({ data }) => setHospitals(Array.isArray(data) ? data : (data?.hospitals || [])))
        .catch(() => {});
    }
    getInsuranceAPI()
      .then(({ data }) => setInsurers((data || []).filter((i) => i.isActive !== false)))
      .catch(() => {});
  }, [isHospitalUser]);

  useEffect(() => {
    if (!isSuperAdmin) return;
    getReportDashboardAPI()
      .then((res) => {
        setFinance(res.data);
        try {
          sessionStorage.setItem(FINANCE_CACHE_KEY, JSON.stringify({ data: res.data, ts: Date.now() }));
        } catch {}
      })
      .catch(() => {});
  }, [isSuperAdmin]);

  const applyPreset = (preset) => {
    const { dateFrom, dateTo } = getPresetDates(preset);
    setFilters((f) => ({ ...f, preset, dateFrom, dateTo }));
  };

  const drillToClaims = (extra = {}) => {
    const q = new URLSearchParams();
    if (filters.hospital) q.set('hospital', filters.hospital);
    if (filters.insurance) q.set('insurance', filters.insurance);
    if (filters.dateFrom) q.set('dateFrom', filters.dateFrom);
    if (filters.dateTo) q.set('dateTo', filters.dateTo);
    if (filters.claimType && !extra.claimType) q.set('claimType', filters.claimType);
    Object.entries(extra).forEach(([k, v]) => {
      if (v) q.set(k, v);
    });
    const qs = q.toString();
    navigate(qs ? `/claims?${qs}` : '/claims');
  };

  const analytics = stats?.analytics || {};
  const counts = analytics.counts || {};
  const pipelines = analytics.pipelines || {
    cashless: { total: 0, stages: [], stageNotSet: 0, otherStatus: 0 },
    reimbursement: { total: 0, stages: [], stageNotSet: 0, otherStatus: 0 },
  };
  const fileTrackers = analytics.fileTrackers || {};
  const kpis = analytics.kpis || {};
  const moneyFlow = analytics.moneyFlow || {};
  const claimJourney = analytics.claimJourney || [];
  const claimStatusDonut = analytics.claimStatusDonut || [];
  const needsAttention = analytics.needsAttention || [];
  const breakdown = useMemo(
    () => analytics.breakdown || { byHospital: [], byInsurance: [], byTpa: [] },
    [analytics.breakdown]
  );
  const monthlyTrend = analytics.monthlyTrend || [];
  const topOutstanding = analytics.topOutstanding || [];

  const activeBreakdownRows = useMemo(() => {
    const raw = breakdown[breakdownTab] || [];
    const { field, dir } = breakdownSort;
    return [...raw].sort((a, b) => {
      const av = field === 'name' ? String(a.name || '') : (Number(a[field]) || 0);
      const bv = field === 'name' ? String(b.name || '') : (Number(b[field]) || 0);
      if (typeof av === 'string') {
        return dir === 'asc' ? av.localeCompare(bv) : bv.localeCompare(av);
      }
      return dir === 'asc' ? av - bv : bv - av;
    });
  }, [breakdown, breakdownTab, breakdownSort]);

  const breakdownTotals = useMemo(() => {
    return activeBreakdownRows.reduce(
      (acc, r) => ({
        claims: acc.claims + (r.claims || 0),
        billed: acc.billed + (r.billed || 0),
        approved: acc.approved + (r.approved || 0),
        received: acc.received + (r.received || 0),
        tds: acc.tds + (r.tds || 0),
        outstanding: acc.outstanding + (r.outstanding || 0),
        paid: acc.paid + (r.paid || 0),
      }),
      { claims: 0, billed: 0, approved: 0, received: 0, tds: 0, outstanding: 0, paid: 0 }
    );
  }, [activeBreakdownRows]);

  const toggleSort = (field) => {
    setBreakdownSort((s) =>
      s.field === field ? { field, dir: s.dir === 'desc' ? 'asc' : 'desc' } : { field, dir: 'desc' }
    );
  };

  if (loading && !stats) {
    return <Loader label="Loading Claim Dashboard…" className="h-64" />;
  }

  const ms = stats?.monthlyStats || {};
  const fin = finance?.thisMonth || {};
  const profitVal = fin.profit || 0;
  const monthLabel = new Date().toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
  const statusRows = (stats?.statusBreakdown || [])
    .filter((s) => s.count > 0)
    .map((s) => ({ label: s.label, value: s.count, dot: statusCardStyle(s.color).bar }));

  const settledN = (ms.settledList || []).length;
  const salesN = (fin.salesList || []).length;
  const expenseN = (fin.expenseList || []).length;

  const D = {
    totalClaims: {
      title: 'Total Claims', value: stats?.total || 0,
      icon: HiOutlineDocumentText, color: 'bg-primary-100 text-primary-600',
      rows: statusRows, note: 'Breakdown by current status',
      link: { to: '/claims', label: 'View all claims' },
    },
    hospitals: {
      title: 'Total Hospitals', value: stats?.hospitalCount || 0,
      icon: HiOutlineOfficeBuilding, color: 'bg-indigo-100 text-indigo-600',
      rows: [
        { label: 'Active', value: stats?.hospitalActive || 0, valueClassName: 'text-green-600' },
        { label: 'Inactive', value: stats?.hospitalInactive || 0, valueClassName: 'text-gray-500' },
      ],
      link: { to: '/hospitals', label: 'Manage hospitals' },
    },
    settlements: {
      title: 'Monthly Settlements', value: formatINR(ms.totalApprovalAmount || 0),
      icon: HiOutlineCurrencyRupee, color: 'bg-teal-100 text-teal-600',
      list: ms.settledList || [], emptyText: 'No claims settled this month.',
      countLabel: `${settledN} claim${settledN === 1 ? '' : 's'} settled`,
      note: `Counted by settlement date · ${monthLabel}`,
      link: { to: '/reports/claim-settlement', label: 'View settlement report' },
    },
    revenue: {
      title: 'Monthly Revenue', value: formatINR(fin.sales || 0),
      icon: HiOutlineTrendingUp, color: 'bg-green-100 text-green-600',
      list: fin.salesList || [], emptyText: 'No invoices this month.',
      countLabel: `${salesN} invoice${salesN === 1 ? '' : 's'}`,
      note: `Invoice sales · ${monthLabel}`,
      link: { to: '/reports/sales', label: 'View sales report' },
    },
    expenses: {
      title: 'Expenses', value: formatINR(fin.expense || 0),
      icon: HiOutlineCash, color: 'bg-amber-100 text-amber-600',
      list: fin.expenseList || [], emptyText: 'No expenses this month.',
      countLabel: `${expenseN} ${expenseN === 1 ? 'entry' : 'entries'}`,
      note: monthLabel,
      link: { to: '/reports/expenses', label: 'View expenses report' },
    },
    profit: {
      title: 'Profit', value: formatINR(profitVal),
      valueClassName: profitVal >= 0 ? 'text-green-600' : 'text-red-600',
      icon: profitVal >= 0 ? HiOutlineTrendingUp : HiOutlineTrendingDown,
      color: profitVal >= 0 ? 'bg-green-100 text-green-600' : 'bg-red-100 text-red-600',
      rows: [
        { label: 'Sales', value: formatINR(fin.sales || 0) },
        { label: 'Expenses', value: `− ${formatINR(fin.expense || 0)}` },
        { label: 'Profit', value: formatINR(profitVal), strong: true, valueClassName: profitVal >= 0 ? 'text-green-600' : 'text-red-600' },
      ],
      note: `Sales − Expenses · ${monthLabel}`,
      link: { to: '/reports/profit', label: 'View profit report' },
    },
    receivables: {
      title: 'Total Receivables', value: formatINR(finance?.receivables?.outstandingTotal || 0),
      icon: HiOutlineReceiptTax, color: 'bg-blue-100 text-blue-600',
      rows: [{ label: 'Outstanding total', value: formatINR(finance?.receivables?.outstandingTotal || 0) }],
      note: 'Unpaid & partially-paid invoices',
      link: { to: '/invoices', label: 'View invoices' },
    },
    payables: {
      title: 'Total Payables', value: formatINR(finance?.payables?.outstandingTotal || 0),
      icon: HiOutlineCash, color: 'bg-rose-100 text-rose-600',
      rows: [{ label: 'Outstanding total', value: formatINR(finance?.payables?.outstandingTotal || 0) }],
      note: 'Unpaid & partially-paid expense bills',
      link: { to: '/reports/expenses', label: 'View expenses report' },
    },
  };

  const finCard = (key, value, subtitle) => ({
    value: showFinance ? value : MASKED,
    subtitle: showFinance ? subtitle : 'Hidden',
    onClick: showFinance ? () => setOpenKey(key) : undefined,
  });

  const cashlessViewCount = (counts.cashless || 0) + (counts.cashlessAnywhere || 0);
  const reimbViewCount = (counts.reimbursement || 0) + (counts.grievance || 0);
  const maxBreakdownBilled = Math.max(1, ...activeBreakdownRows.map((r) => r.billed || 0));

  return (
    <div className="space-y-6">

      {/* Upload CTA for Hospital Users */}
      {canViewModule('document_submissions') && user?.hospital && (
        <button
          onClick={() => navigate('/documents/upload')}
          className="w-full bg-gradient-to-r from-primary-600 to-primary-500 rounded-2xl p-5 flex items-center justify-between text-white hover:from-primary-700 hover:to-primary-600 shadow-md shadow-primary-200 hover:shadow-lg hover:-translate-y-0.5 transition-all duration-200"
        >
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 bg-white/20 rounded-xl flex items-center justify-center flex-shrink-0">
              <HiOutlineUpload className="w-6 h-6" />
            </div>
            <div className="text-left">
              <p className="font-semibold text-base">Upload Documents</p>
              <p className="text-sm text-primary-100 mt-0.5">Send patient documents for a claim</p>
            </div>
          </div>
          <div className="w-8 h-8 bg-white/20 rounded-lg flex items-center justify-center flex-shrink-0">
            <HiChevronRight className="w-5 h-5" />
          </div>
        </button>
      )}

      {/* Filter Card + Live Summary Line */}
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Claim Overview</p>
          <p className="text-xs text-gray-400">
            Data as of <span className="font-medium text-gray-600">{formatAsOf(analytics.generatedAt)}</span> ·{' '}
            <span className="font-semibold text-gray-700">{counts.total || 0}</span> claims ({cashlessViewCount} cashless, {reimbViewCount} reimbursement)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {[
            { id: 'all_time', label: 'All time' },
            { id: 'this_month', label: 'This month' },
            { id: 'last_30', label: 'Last 30 days' },
            { id: 'this_fy', label: 'This FY (Apr-Mar)' },
          ].map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => applyPreset(p.id)}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                filters.preset === p.id
                  ? 'bg-primary-600 text-white border-primary-600 shadow-sm shadow-primary-200'
                  : 'bg-white text-gray-600 border-gray-200 hover:bg-primary-50 hover:text-primary-700 hover:border-primary-200'
              }`}
            >
              {p.label}
            </button>
          ))}

          <input
            type="date"
            value={filters.dateFrom}
            onChange={(e) => setFilters((f) => ({ ...f, preset: 'custom', dateFrom: e.target.value }))}
            aria-label="From date"
            className="px-3 py-1.5 border border-gray-200 rounded-lg text-xs text-gray-700 bg-white focus:ring-2 focus:ring-primary-500 focus:border-primary-500"
          />
          <input
            type="date"
            value={filters.dateTo}
            onChange={(e) => setFilters((f) => ({ ...f, preset: 'custom', dateTo: e.target.value }))}
            aria-label="To date"
            className="px-3 py-1.5 border border-gray-200 rounded-lg text-xs text-gray-700 bg-white focus:ring-2 focus:ring-primary-500 focus:border-primary-500"
          />

          {!isHospitalUser && (
            <div className="w-48">
              <SearchableSelect
                value={filters.hospital}
                onChange={(val) => setFilters((f) => ({ ...f, hospital: val || '' }))}
                options={hospitals.map((h) => ({ value: h._id || h.id, label: h.name }))}
                placeholder="All hospitals"
                searchPlaceholder="Search hospitals..."
                noneLabel="All hospitals"
                allowClear
              />
            </div>
          )}

          <div className="w-52">
            <SearchableSelect
              value={filters.insurance}
              onChange={(val) => setFilters((f) => ({ ...f, insurance: val || '' }))}
              options={insurers.map((i) => ({ value: i._id || i.id, label: i.name }))}
              placeholder="All insurance companies"
              searchPlaceholder="Search insurance..."
              noneLabel="All insurance companies"
              allowClear
            />
          </div>

          <div className="w-40">
            <select
              value={filters.claimType}
              onChange={(e) => setFilters((f) => ({ ...f, claimType: e.target.value }))}
              className="w-full px-3 py-2 border border-gray-200 rounded-lg text-xs font-medium text-gray-700 bg-white focus:ring-2 focus:ring-primary-500 focus:border-primary-500"
            >
              {CLAIM_TYPE_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={() => fetchDashboard(filters, true)}
            disabled={refreshing}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-primary-600 hover:bg-primary-700 text-white text-xs font-semibold shadow-sm shadow-primary-200 transition-colors disabled:opacity-60"
          >
            <HiOutlineRefresh className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {/* Live Claim Pipeline */}
      <SectionCard title="Live Claim Pipeline" subtitle="Latest stages · click any box to view">
        <div className="space-y-5">
          {/* Cashless Pipeline */}
          <div>
            <div className="flex items-center justify-between mb-2.5">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-gray-500">Cashless Claims</span>
              <span className="text-[11px] font-semibold uppercase tracking-wider text-gray-500 tabular-nums">
                {pipelines.cashless.total} Claims
              </span>
            </div>
            <div className="overflow-x-auto pb-1">
              <div className="flex items-stretch gap-1.5 min-w-[780px]">
                {pipelines.cashless.stages.map((st, idx) => {
                  const c = statusCardStyle(CASHLESS_STAGE_COLORS[st.key] || 'gray');
                  return (
                    <React.Fragment key={st.key}>
                      <button
                        type="button"
                        onClick={() => drillToClaims({
                          claimType: 'cashless,cashless_anywhere',
                          status: st.statuses.join(','),
                          viewLabel: `Cashless · ${st.label}`,
                        })}
                        style={{ backgroundColor: c.bg }}
                        className="relative flex-1 min-w-[100px] rounded-xl border border-transparent hover:shadow-sm hover:scale-[1.02] active:scale-100 transition-all duration-150 px-3 py-3 text-center overflow-hidden"
                      >
                        <div className="absolute left-0 top-0 bottom-0 w-1" style={{ backgroundColor: c.bar }} />
                        <p className="text-xl font-bold tabular-nums leading-none" style={{ color: c.num }}>{st.count}</p>
                        <p className="text-[10px] font-semibold uppercase tracking-wide mt-2 leading-tight" style={{ color: c.text }}>{st.label}</p>
                        {st.amount > 0 && (
                          <p className="text-[10px] font-semibold mt-1 opacity-80 tabular-nums" style={{ color: c.num }}>{formatCompactINR(st.amount)}</p>
                        )}
                      </button>
                      {idx < pipelines.cashless.stages.length - 1 && (
                        <div className="flex items-center text-gray-300 flex-shrink-0">
                          <HiArrowNarrowRight className="w-3.5 h-3.5" />
                        </div>
                      )}
                    </React.Fragment>
                  );
                })}
              </div>
            </div>
            <div className="flex flex-wrap gap-2 mt-2.5">
              <span className="px-2.5 py-0.5 rounded-full text-[11px] bg-gray-100 text-gray-600 font-medium">
                Stage not set: <strong className="text-gray-800">{pipelines.cashless.stageNotSet}</strong>
              </span>
              <span className="px-2.5 py-0.5 rounded-full text-[11px] bg-gray-100 text-gray-600 font-medium">
                Other / old status: <strong className="text-gray-800">{pipelines.cashless.otherStatus}</strong>
              </span>
            </div>
          </div>

          {/* Reimbursement Pipeline */}
          <div className="pt-4 border-t border-gray-100">
            <div className="flex items-center justify-between mb-2.5">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-gray-500">Reimbursement Claims</span>
              <span className="text-[11px] font-semibold uppercase tracking-wider text-gray-500 tabular-nums">
                {pipelines.reimbursement.total} Claims
              </span>
            </div>
            <div className="overflow-x-auto pb-1">
              <div className="flex items-stretch gap-1.5 min-w-[780px]">
                {pipelines.reimbursement.stages.map((st, idx) => {
                  const c = statusCardStyle(REIMB_STAGE_COLORS[st.key] || 'gray');
                  return (
                    <React.Fragment key={st.key}>
                      <button
                        type="button"
                        onClick={() => drillToClaims({
                          claimType: 'reimbursement,grievance',
                          status: st.statuses.join(','),
                          viewLabel: `Reimbursement · ${st.label}`,
                        })}
                        style={{ backgroundColor: c.bg }}
                        className="relative flex-1 min-w-[100px] rounded-xl border border-transparent hover:shadow-sm hover:scale-[1.02] active:scale-100 transition-all duration-150 px-3 py-3 text-center overflow-hidden"
                      >
                        <div className="absolute left-0 top-0 bottom-0 w-1" style={{ backgroundColor: c.bar }} />
                        <p className="text-xl font-bold tabular-nums leading-none" style={{ color: c.num }}>{st.count}</p>
                        <p className="text-[10px] font-semibold uppercase tracking-wide mt-2 leading-tight" style={{ color: c.text }}>{st.label}</p>
                        {st.amount > 0 && (
                          <p className="text-[10px] font-semibold mt-1 opacity-80 tabular-nums" style={{ color: c.num }}>{formatCompactINR(st.amount)}</p>
                        )}
                      </button>
                      {idx < pipelines.reimbursement.stages.length - 1 && (
                        <div className="flex items-center text-gray-300 flex-shrink-0">
                          <HiArrowNarrowRight className="w-3.5 h-3.5" />
                        </div>
                      )}
                    </React.Fragment>
                  );
                })}
              </div>
            </div>
            <div className="flex flex-wrap gap-2 mt-2.5">
              <span className="px-2.5 py-0.5 rounded-full text-[11px] bg-gray-100 text-gray-600 font-medium">
                Stage not set: <strong className="text-gray-800">{pipelines.reimbursement.stageNotSet}</strong>
              </span>
              <span className="px-2.5 py-0.5 rounded-full text-[11px] bg-gray-100 text-gray-600 font-medium">
                Other / old status: <strong className="text-gray-800">{pipelines.reimbursement.otherStatus}</strong>
              </span>
              <span className="px-2.5 py-0.5 rounded-full text-[11px] bg-primary-50 text-primary-700 font-medium">
                Paid claims are counted in both Approved and Settled
              </span>
            </div>
          </div>
        </div>
      </SectionCard>

      {/* File Trackers */}
      <SectionCard title="File Trackers" subtitle="Need attention · click to view">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <button
            type="button"
            onClick={() => drillToClaims({
              dashboardFilter: 'final_approval_file_pending',
              viewLabel: 'Final approval done - hospital file NOT received',
            })}
            className="relative overflow-hidden flex items-center gap-4 p-4 rounded-xl bg-rose-50/70 border border-rose-200/80 hover:shadow-sm hover:border-rose-300 transition-all text-left"
          >
            <div className="absolute left-0 top-0 bottom-0 w-1.5 bg-rose-500" />
            <span className="text-3xl font-bold text-rose-700 tabular-nums pl-2 flex-shrink-0">
              {fileTrackers.finalApprovalFileNotReceived || 0}
            </span>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-gray-800">Final approval done - hospital file NOT received</p>
              <p className="text-[11px] text-gray-500 mt-0.5">
                Cashless claims at &ldquo;Final Approval&rdquo; whose file has not come from the hospital
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => drillToClaims({
              dashboardFilter: 'file_not_submitted',
              viewLabel: 'File received - NOT submitted to the insurance company',
            })}
            className="relative overflow-hidden flex items-center gap-4 p-4 rounded-xl bg-amber-50/70 border border-amber-200/80 hover:shadow-sm hover:border-amber-300 transition-all text-left"
          >
            <div className="absolute left-0 top-0 bottom-0 w-1.5 bg-amber-500" />
            <span className="text-3xl font-bold text-amber-700 tabular-nums pl-2 flex-shrink-0">
              {fileTrackers.fileReceivedNotSubmitted || 0}
            </span>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-gray-800">File received - NOT submitted to the insurance company</p>
              <p className="text-[11px] text-gray-500 mt-0.5">
                Neither a courier submit date nor an online submit date is entered
              </p>
            </div>
          </button>
        </div>
      </SectionCard>

      {/* 6 KPI Stat Cards (ClaimOptiq white card style) */}
      <div>
        <SectionLabel>Claim Summary</SectionLabel>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
          <button
            type="button"
            onClick={() => drillToClaims({ viewLabel: 'All claims in view' })}
            className="text-left bg-white rounded-2xl border border-gray-100 shadow-sm p-4 hover:shadow-md hover:border-primary-200 hover:-translate-y-0.5 transition-all duration-200"
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-gray-500 pt-0.5">Total Claims</span>
              <span className="w-8 h-8 rounded-xl bg-primary-100 text-primary-600 flex items-center justify-center flex-shrink-0">
                <HiOutlineFolder className="w-4 h-4" />
              </span>
            </div>
            <p className="text-2xl font-bold text-gray-900 tabular-nums mt-2">{kpis.totalClaims || 0}</p>
            <div className="flex items-end justify-between gap-2 mt-1.5">
              <span className="text-xs text-gray-400">{kpis.billedClaims || 0} billed</span>
              <Sparkline values={monthlyTrend.slice(-12).map((m) => m.count)} stroke="#2563eb" fill="#dbeafe" />
            </div>
          </button>

          <button
            type="button"
            onClick={() => drillToClaims({ dashboardFilter: 'journey_billed', viewLabel: 'Billed claims' })}
            className="text-left bg-white rounded-2xl border border-gray-100 shadow-sm p-4 hover:shadow-md hover:border-primary-200 hover:-translate-y-0.5 transition-all duration-200"
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-gray-500 pt-0.5">Hospital Bill</span>
              <span className="w-8 h-8 rounded-xl bg-indigo-100 text-indigo-600 flex items-center justify-center flex-shrink-0">
                <HiOutlineDocumentText className="w-4 h-4" />
              </span>
            </div>
            <p className="text-2xl font-bold text-gray-900 tabular-nums mt-2">{formatCompactINR(kpis.hospitalBill)}</p>
            <div className="flex items-end justify-between gap-2 mt-1.5">
              <span className="text-xs text-gray-400 truncate">MOU disc {formatCompactINR(kpis.mouDiscount)}</span>
              <Sparkline values={monthlyTrend.slice(-12).map((m) => m.billed)} stroke="#4f46e5" fill="#e0e7ff" />
            </div>
          </button>

          <button
            type="button"
            onClick={() => drillToClaims({ dashboardFilter: 'journey_approved', viewLabel: 'Approved claims' })}
            className="text-left bg-white rounded-2xl border border-gray-100 shadow-sm p-4 hover:shadow-md hover:border-primary-200 hover:-translate-y-0.5 transition-all duration-200"
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-gray-500 leading-tight pt-0.5">Approved Amount</span>
              <span className="w-8 h-8 rounded-xl bg-teal-100 text-teal-600 flex items-center justify-center flex-shrink-0">
                <HiOutlineCheckCircle className="w-4 h-4" />
              </span>
            </div>
            <p className="text-2xl font-bold text-gray-900 tabular-nums mt-2">{formatCompactINR(kpis.approvedAmount)}</p>
            <p className="text-xs text-gray-400 mt-2">{kpis.approvedClaims || 0} claims approved</p>
          </button>

          <button
            type="button"
            onClick={() => drillToClaims({ dashboardFilter: 'journey_paid', viewLabel: 'Paid / Received claims' })}
            className="text-left bg-white rounded-2xl border border-gray-100 shadow-sm p-4 hover:shadow-md hover:border-primary-200 hover:-translate-y-0.5 transition-all duration-200"
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-gray-500 leading-tight pt-0.5">Received (Bank + TDS)</span>
              <span className="w-8 h-8 rounded-xl bg-green-100 text-green-600 flex items-center justify-center flex-shrink-0">
                <HiOutlineOfficeBuilding className="w-4 h-4" />
              </span>
            </div>
            <p className="text-2xl font-bold text-green-600 tabular-nums mt-2">{formatCompactINR(kpis.receivedTotal)}</p>
            <div className="flex items-end justify-between gap-2 mt-1.5">
              <span className="text-xs text-gray-400 truncate">
                Bank {formatCompactINR(kpis.receivedBank)} | TDS {formatCompactINR(kpis.receivedTds)}
              </span>
              <Sparkline values={monthlyTrend.slice(-12).map((m) => m.received)} stroke="#16a34a" fill="#dcfce7" />
            </div>
          </button>

          <button
            type="button"
            onClick={() => drillToClaims({ dashboardFilter: 'approved_payment_pending', viewLabel: 'Outstanding claims' })}
            className="text-left bg-white rounded-2xl border border-gray-100 shadow-sm p-4 hover:shadow-md hover:border-primary-200 hover:-translate-y-0.5 transition-all duration-200"
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-gray-500 pt-0.5">Outstanding</span>
              <span className="w-8 h-8 rounded-xl bg-rose-100 text-rose-600 flex items-center justify-center flex-shrink-0">
                <HiOutlineClock className="w-4 h-4" />
              </span>
            </div>
            <p className="text-2xl font-bold text-rose-600 tabular-nums mt-2">{formatCompactINR(kpis.outstanding)}</p>
            <p className="text-xs text-gray-400 mt-2">amount still to receive</p>
          </button>

          <button
            type="button"
            onClick={() => drillToClaims({ dashboardFilter: 'journey_paid', viewLabel: 'Paid claims' })}
            className="text-left bg-white rounded-2xl border border-gray-100 shadow-sm p-4 hover:shadow-md hover:border-primary-200 hover:-translate-y-0.5 transition-all duration-200"
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-gray-500 pt-0.5">Payment Done</span>
              <span className="w-8 h-8 rounded-xl bg-amber-100 text-amber-600 flex items-center justify-center flex-shrink-0">
                <HiOutlineCash className="w-4 h-4" />
              </span>
            </div>
            <p className="text-2xl font-bold text-gray-900 tabular-nums mt-2">{kpis.paymentDonePercent || 0}%</p>
            <p className="text-xs text-gray-400 mt-2">{kpis.paidClaims || 0} of {kpis.totalClaims || 0} claims</p>
          </button>
        </div>
      </div>

      {/* Money Flow */}
      <SectionCard title="Money Flow" subtitle="Where the billed amount stands today">
        <div className="flex flex-col md:flex-row items-center gap-6">
          <div className="flex-1 w-full space-y-4">
            <div className="w-full h-6 rounded-full overflow-hidden bg-gray-100 flex text-[11px] font-semibold text-white">
              {(moneyFlow.receivedPct || 0) > 0 && (
                <div
                  className="bg-green-600 flex items-center justify-center px-2 truncate"
                  style={{ width: `${Math.max(4, moneyFlow.receivedPct)}%` }}
                >
                  {moneyFlow.receivedPct >= 7 ? `${moneyFlow.receivedPct}%` : ''}
                </div>
              )}
              {(moneyFlow.outstandingPct || 0) > 0 && (
                <div
                  className="bg-rose-500 flex items-center justify-center px-2 truncate"
                  style={{ width: `${Math.max(4, moneyFlow.outstandingPct)}%` }}
                >
                  {moneyFlow.outstandingPct >= 7 ? `${moneyFlow.outstandingPct}%` : ''}
                </div>
              )}
              <div className="flex-1 bg-gray-300" />
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              <div>
                <div className="flex items-center gap-1.5 text-xs text-gray-500">
                  <span className="w-2.5 h-2.5 rounded-full bg-green-600" /> Received
                </div>
                <p className="text-base font-bold text-gray-900 mt-0.5 tabular-nums">{formatCompactINR(moneyFlow.received)}</p>
              </div>
              <div>
                <div className="flex items-center gap-1.5 text-xs text-gray-500">
                  <span className="w-2.5 h-2.5 rounded-full bg-rose-500" /> Outstanding
                </div>
                <p className="text-base font-bold text-gray-900 mt-0.5 tabular-nums">{formatCompactINR(moneyFlow.outstanding)}</p>
              </div>
              <div>
                <div className="flex items-center gap-1.5 text-xs text-gray-500">
                  <span className="w-2.5 h-2.5 rounded-full bg-gray-400" /> MOU / patient share / other
                </div>
                <p className="text-base font-bold text-gray-900 mt-0.5 tabular-nums">{formatCompactINR(moneyFlow.other)}</p>
              </div>
              <div>
                <p className="text-xs text-gray-500">Total billed</p>
                <p className="text-base font-bold text-gray-900 mt-0.5 tabular-nums">{formatCompactINR(moneyFlow.totalBilled)}</p>
              </div>
            </div>
          </div>

          <CollectionDonut percent={moneyFlow.collectionRatePct || 0} />
        </div>
      </SectionCard>

      {/* Claim Journey & Claim Status */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <SectionCard title="Claim Journey" subtitle="From Pre-Auth to payment">
          <div className="space-y-3.5">
            {claimJourney.map((step, i) => (
              <button
                key={step.key}
                type="button"
                onClick={() => drillToClaims(step.query ? { dashboardFilter: step.query.split('=')[1], viewLabel: `Journey · ${step.label}` } : { viewLabel: 'All claims' })}
                className="w-full flex items-center gap-3 group text-left"
              >
                <span className="w-20 text-xs font-medium text-gray-600 flex-shrink-0">{step.label}</span>
                <div className="flex-1 h-7 bg-gray-100 rounded-lg overflow-hidden relative">
                  <div
                    className={`h-full rounded-lg ${JOURNEY_BAR_COLORS[i % JOURNEY_BAR_COLORS.length]} flex items-center px-2.5 transition-all duration-300 group-hover:brightness-105`}
                    style={{ width: `${Math.max(step.count > 0 ? 8 : 0, step.pct)}%` }}
                  >
                    {step.count > 0 && (
                      <span className="text-xs font-bold text-white tabular-nums">{step.count}</span>
                    )}
                  </div>
                </div>
                <span className="w-10 text-right text-xs font-semibold text-gray-500 tabular-nums">{step.pct}%</span>
              </button>
            ))}
          </div>
        </SectionCard>

        <SectionCard title="Claim Status" subtitle="By claim status">
          <ClaimStatusDonut
            items={claimStatusDonut}
            total={counts.total || 0}
            onSelectStatus={(item) => drillToClaims({
              ...(item.slug ? { status: item.slug } : {}),
              viewLabel: `Status · ${item.label}`,
            })}
          />
        </SectionCard>
      </div>

      {/* Needs Attention */}
      <SectionCard title="Needs Attention" subtitle="Click a row to view those claims">
        <div className="divide-y divide-gray-100 -my-2">
          {needsAttention.map((item) => {
            const [qKey, qVal] = (item.query || '').split('=');
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => drillToClaims({
                  ...(qKey && qVal ? { [qKey]: qVal } : {}),
                  viewLabel: item.label,
                })}
                className="w-full flex items-center justify-between gap-3 py-3 px-2 rounded-lg hover:bg-primary-50/40 transition-colors text-left"
              >
                <span className="flex items-center gap-3 min-w-0">
                  <span className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ backgroundColor: item.dot }} />
                  <span className="text-xs sm:text-sm font-medium text-gray-700 truncate">{item.label}</span>
                </span>
                <span className="flex items-center gap-2 flex-shrink-0">
                  <span className="text-sm font-bold text-gray-900 tabular-nums">{item.count}</span>
                  <HiChevronRight className="w-4 h-4 text-gray-400" />
                </span>
              </button>
            );
          })}
        </div>
      </SectionCard>

      {/* Performance Breakdown */}
      <SectionCard
        title="Performance Breakdown"
        subtitle="Billed, approved, received & outstanding"
        right={
          <div className="flex items-center gap-1.5">
            {[
              { id: 'byHospital', label: 'By Hospital' },
              { id: 'byInsurance', label: 'By Insurance' },
              { id: 'byTpa', label: 'By TPA' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setBreakdownTab(tab.id)}
                className={`px-3 py-1 rounded-lg text-xs font-semibold border transition-colors ${
                  breakdownTab === tab.id
                    ? 'bg-primary-600 text-white border-primary-600'
                    : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        }
      >
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-4 text-[11px] text-gray-500">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-green-500" /> Received (Bank + TDS)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-rose-400" /> Outstanding
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-gray-300" /> Other (MOU / patient share)
            </span>
          </div>

          <div className="max-h-72 overflow-y-auto pr-2 space-y-2">
            {activeBreakdownRows.slice(0, 15).map((r, idx) => {
              const totalW = maxBreakdownBilled > 0 ? (r.billed / maxBreakdownBilled) * 100 : 0;
              const recPct = r.billed > 0 ? (r.received / r.billed) * 100 : 0;
              const outPct = r.billed > 0 ? (r.outstanding / r.billed) * 100 : 0;
              return (
                <div key={r.id || idx} className="grid grid-cols-[150px_1fr_76px] sm:grid-cols-[200px_1fr_84px] items-center gap-3 text-xs">
                  <span className="font-medium text-gray-700 truncate" title={r.name}>{r.name}</span>
                  <div className="h-4 bg-gray-50 rounded-md overflow-hidden">
                    <div
                      className="h-full rounded-md bg-gray-200 overflow-hidden flex"
                      style={{ width: `${Math.max(r.billed > 0 ? 2 : 0, totalW)}%` }}
                    >
                      {recPct > 0 && <div className="h-full bg-green-500/80" style={{ width: `${recPct}%` }} />}
                      {outPct > 0 && <div className="h-full bg-rose-400/80" style={{ width: `${outPct}%` }} />}
                    </div>
                  </div>
                  <span className="text-right font-semibold text-gray-600 tabular-nums">{formatCompactINR(r.billed)}</span>
                </div>
              );
            })}
            {activeBreakdownRows.length === 0 && (
              <p className="text-xs text-gray-400 py-6 text-center">No breakdown records found.</p>
            )}
          </div>

          <div className="border border-gray-200 rounded-xl overflow-hidden">
            <div className="max-h-96 overflow-auto">
              <table className="w-full text-xs">
                <thead className="bg-gray-50 sticky top-0 z-10 border-b border-gray-200">
                  <tr>
                    {[
                      { field: 'name', label: 'Name', align: 'left' },
                      { field: 'claims', label: 'Claims', align: 'right' },
                      { field: 'billed', label: 'Billed', align: 'right' },
                      { field: 'approved', label: 'Approved', align: 'right' },
                      { field: 'received', label: 'Received', align: 'right' },
                      { field: 'tds', label: 'TDS', align: 'right' },
                      { field: 'outstanding', label: 'Outstanding', align: 'right' },
                      { field: 'paid', label: 'Paid', align: 'right' },
                    ].map((col) => {
                      const active = breakdownSort.field === col.field;
                      return (
                        <th
                          key={col.field}
                          onClick={() => toggleSort(col.field)}
                          className={`py-2.5 px-3 font-semibold uppercase tracking-wider cursor-pointer select-none whitespace-nowrap text-${col.align} hover:bg-gray-100 ${
                            active ? 'text-primary-700' : 'text-gray-500'
                          }`}
                        >
                          {col.label} {active ? (breakdownSort.dir === 'desc' ? '▼' : '▲') : ''}
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {activeBreakdownRows.map((r, idx) => (
                    <tr
                      key={r.id || idx}
                      onClick={() => {
                        if (breakdownTab === 'byHospital' && r.id && r.id !== '__direct__') {
                          drillToClaims({ hospital: r.id, viewLabel: r.name });
                        } else if (breakdownTab === 'byInsurance' && r.id) {
                          drillToClaims({ insurance: r.id, viewLabel: r.name });
                        }
                      }}
                      className={`hover:bg-gray-50 ${
                        (breakdownTab === 'byHospital' && r.id && r.id !== '__direct__') || (breakdownTab === 'byInsurance' && r.id)
                          ? 'cursor-pointer'
                          : ''
                      }`}
                    >
                      <td className="py-2.5 px-3 font-medium text-gray-800 whitespace-nowrap">{r.name}</td>
                      <td className="py-2.5 px-3 text-right tabular-nums text-gray-700">{r.claims}</td>
                      <td className="py-2.5 px-3 text-right tabular-nums text-gray-800">{formatFullINR(r.billed)}</td>
                      <td className="py-2.5 px-3 text-right tabular-nums text-gray-800">{formatFullINR(r.approved)}</td>
                      <td className="py-2.5 px-3 text-right tabular-nums text-gray-800">{formatFullINR(r.received)}</td>
                      <td className="py-2.5 px-3 text-right tabular-nums text-gray-800">{formatFullINR(r.tds)}</td>
                      <td className={`py-2.5 px-3 text-right tabular-nums font-semibold ${r.outstanding > 0 ? 'text-rose-600' : 'text-green-600'}`}>
                        {formatFullINR(r.outstanding)}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums text-gray-700">{r.paid}/{r.claims}</td>
                    </tr>
                  ))}
                </tbody>
                {activeBreakdownRows.length > 0 && (
                  <tfoot className="bg-gray-50 sticky bottom-0 border-t border-gray-200 font-bold text-gray-900">
                    <tr>
                      <td className="py-2.5 px-3">Total</td>
                      <td className="py-2.5 px-3 text-right tabular-nums">{breakdownTotals.claims}</td>
                      <td className="py-2.5 px-3 text-right tabular-nums">{formatFullINR(breakdownTotals.billed)}</td>
                      <td className="py-2.5 px-3 text-right tabular-nums">{formatFullINR(breakdownTotals.approved)}</td>
                      <td className="py-2.5 px-3 text-right tabular-nums">{formatFullINR(breakdownTotals.received)}</td>
                      <td className="py-2.5 px-3 text-right tabular-nums">{formatFullINR(breakdownTotals.tds)}</td>
                      <td className="py-2.5 px-3 text-right tabular-nums text-rose-600">{formatFullINR(breakdownTotals.outstanding)}</td>
                      <td className="py-2.5 px-3 text-right tabular-nums">{breakdownTotals.paid}/{breakdownTotals.claims}</td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </div>
        </div>
      </SectionCard>

      {/* Monthly Trend & Top 10 Outstanding */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <SectionCard title="Monthly Trend" subtitle="Billed vs received">
          <MonthlyTrendChart rows={monthlyTrend} />
        </SectionCard>

        <SectionCard title="Top 10 Outstanding" subtitle="Unpaid claims">
          <div className="max-h-72 overflow-y-auto border border-gray-100 rounded-xl">
            <table className="w-full text-xs">
              <thead className="bg-gray-50 sticky top-0 border-b border-gray-200 text-gray-500">
                <tr>
                  <th className="py-2 px-3 text-left font-semibold uppercase">#</th>
                  <th className="py-2 px-3 text-left font-semibold uppercase">Patient</th>
                  <th className="py-2 px-3 text-left font-semibold uppercase">Hospital</th>
                  <th className="py-2 px-3 text-left font-semibold uppercase">Insurance</th>
                  <th className="py-2 px-3 text-right font-semibold uppercase">Outstanding</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {topOutstanding.length === 0 ? (
                  <tr><td colSpan={5} className="py-8 text-center text-gray-400">No unpaid claims in this view.</td></tr>
                ) : (
                  topOutstanding.map((row, idx) => (
                    <tr
                      key={row.id}
                      onClick={() => navigate(`/claims/${row.id}`)}
                      className="hover:bg-gray-50 cursor-pointer"
                    >
                      <td className="py-2.5 px-3 text-gray-500">{idx + 1}</td>
                      <td className="py-2.5 px-3 font-medium text-gray-800">{row.patientName}</td>
                      <td className="py-2.5 px-3 text-gray-600">{row.hospitalName}</td>
                      <td className="py-2.5 px-3 text-gray-600">{row.insuranceName}</td>
                      <td className="py-2.5 px-3 text-right font-bold text-rose-600 tabular-nums whitespace-nowrap">
                        {formatFullINR(row.outstanding)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </SectionCard>
      </div>

      {/* Collapsible Account / Admin Section */}
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
        <button
          type="button"
          onClick={() => setAdminOpen((v) => !v)}
          className="w-full px-5 py-3.5 flex items-center justify-between text-left hover:bg-gray-50 transition-colors"
        >
          <span className="inline-flex items-center gap-2 text-sm font-semibold text-gray-700">
            {adminOpen ? <HiChevronDown className="w-4 h-4 text-gray-500" /> : <HiChevronRight className="w-4 h-4 text-gray-500" />}
            <HiOutlineCog className="w-4 h-4 text-gray-500" />
            Account / Admin
          </span>
          <span className="text-xs text-gray-400">{adminOpen ? 'Collapse' : 'Financial overview, hospitals & status grid'}</span>
        </button>

        {adminOpen && (
          <div className="p-5 pt-2 border-t border-gray-100 space-y-6">
            {!isHospitalUser && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <StatCard
                  title="Total Claims"
                  value={stats?.total || 0}
                  icon={HiOutlineDocumentText}
                  color="bg-primary-100 text-primary-600"
                  onClick={() => setOpenKey('totalClaims')}
                />
                <StatCard
                  title="Total Hospitals"
                  value={stats?.hospitalCount || 0}
                  icon={HiOutlineOfficeBuilding}
                  color="bg-indigo-100 text-indigo-600"
                  onClick={() => setOpenKey('hospitals')}
                  subtitle={
                    (stats?.hospitalActive > 0 || stats?.hospitalInactive > 0) ? (
                      <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        {stats?.hospitalActive > 0 && <span className="text-green-600 font-semibold">{stats.hospitalActive} Active</span>}
                        {stats?.hospitalActive > 0 && stats?.hospitalInactive > 0 && <span className="text-gray-300">·</span>}
                        {stats?.hospitalInactive > 0 && <span className="text-gray-500 font-semibold">{stats.hospitalInactive} Inactive</span>}
                      </span>
                    ) : null
                  }
                />
                <StatCard
                  title="Monthly Settlements"
                  value={formatINR(stats?.monthlyStats?.totalApprovalAmount || 0)}
                  icon={HiOutlineCurrencyRupee}
                  color="bg-teal-100 text-teal-600"
                  subtitle={`${stats?.monthlyStats?.count || 0} claim${stats?.monthlyStats?.count !== 1 ? 's' : ''} settled this month`}
                  onClick={() => setOpenKey('settlements')}
                />
              </div>
            )}

            {isSuperAdmin && (
              <div>
                <SectionLabel
                  action={
                    <button
                      type="button"
                      onClick={() => setShowFinance((v) => !v)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-gray-200 bg-white text-gray-600 hover:bg-gray-50 hover:text-gray-800 transition-colors"
                    >
                      {showFinance ? <HiOutlineEyeOff className="w-4 h-4" /> : <HiOutlineEye className="w-4 h-4" />}
                      {showFinance ? 'Hide' : 'Show'}
                    </button>
                  }
                >
                  Financial Overview
                </SectionLabel>
                <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4">
                  <StatCard
                    title="Monthly Revenue"
                    icon={HiOutlineTrendingUp}
                    color="bg-green-100 text-green-600"
                    {...finCard('revenue', formatINR(fin.sales || 0), `${fin.invoiceCount || 0} invoice${fin.invoiceCount === 1 ? '' : 's'} this month`)}
                  />
                  <StatCard
                    title="Monthly Expenses"
                    icon={HiOutlineCash}
                    color="bg-amber-100 text-amber-600"
                    {...finCard('expenses', formatINR(fin.expense || 0), `${fin.expenseCount || 0} ${fin.expenseCount === 1 ? 'entry' : 'entries'} this month`)}
                  />
                  <StatCard
                    title="Monthly Profit"
                    icon={!showFinance || profitVal >= 0 ? HiOutlineTrendingUp : HiOutlineTrendingDown}
                    color={!showFinance || profitVal >= 0 ? 'bg-green-100 text-green-600' : 'bg-red-100 text-red-600'}
                    valueClassName={!showFinance ? 'text-gray-900' : profitVal >= 0 ? 'text-green-600' : 'text-red-600'}
                    {...finCard('profit', formatINR(profitVal), 'Sales − Expenses this month')}
                  />
                  <StatCard
                    title="Total Receivables"
                    icon={HiOutlineReceiptTax}
                    color="bg-blue-100 text-blue-600"
                    {...finCard('receivables', formatINR(finance?.receivables?.outstandingTotal || 0), 'Outstanding from hospitals')}
                  />
                  <StatCard
                    title="Total Payables"
                    icon={HiOutlineCash}
                    color="bg-rose-100 text-rose-600"
                    {...finCard('payables', formatINR(finance?.payables?.outstandingTotal || 0), 'Outstanding to vendors')}
                  />
                </div>
              </div>
            )}

            {stats?.statusBreakdown?.length > 0 && (
              <div>
                <SectionLabel>Status Breakdown</SectionLabel>
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3">
                  {stats.statusBreakdown.filter((item) => item.count > 0).map((item) => {
                    const c = statusCardStyle(item.color);
                    return (
                      <button
                        key={item.slug}
                        onClick={() => drillToClaims({ status: item.slug, viewLabel: item.label })}
                        className="relative overflow-hidden rounded-xl border border-transparent hover:shadow-sm transition-all text-left p-4"
                        style={{ backgroundColor: c.bg }}
                      >
                        <div className="absolute left-0 top-0 bottom-0 w-1.5" style={{ backgroundColor: c.bar }} />
                        <p className="text-2xl font-bold tabular-nums mb-1 pl-3" style={{ color: c.num }}>{item.count}</p>
                        <p className="text-xs font-semibold leading-tight pl-3 capitalize" style={{ color: c.text }}>{item.label}</p>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      <DetailModal
        detail={openKey ? D[openKey] : null}
        onClose={() => setOpenKey(null)}
        onNavigate={(to) => { setOpenKey(null); navigate(to); }}
      />
    </div>
  );
};

export default Dashboard;
