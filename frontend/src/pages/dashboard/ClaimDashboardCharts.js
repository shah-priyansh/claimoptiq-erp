import React, { useState } from 'react';

// Formats INR into compact Indian units: ₹2.8 Cr, ₹67.98 L, ₹50,067, ₹0
export const formatCompactINR = (val) => {
  const n = Number(val) || 0;
  const abs = Math.abs(n);
  const sign = n < 0 ? '-' : '';
  if (abs >= 1e7) {
    const cr = +(abs / 1e7).toFixed(2);
    return `${sign}₹${cr} Cr`;
  }
  if (abs >= 1e5) {
    const l = +(abs / 1e5).toFixed(2);
    return `${sign}₹${l} L`;
  }
  return `${sign}₹${Math.round(abs).toLocaleString('en-IN')}`;
};

export const formatFullINR = (val) =>
  '₹' + Math.round(Number(val) || 0).toLocaleString('en-IN');

// Clean ClaimOptiq white card with crisp header bar matching the rest of the ERP.
export const SectionCard = ({ title, subtitle, right, children, className = '' }) => (
  <div className={`bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden ${className}`}>
    <div className="px-5 py-3.5 border-b border-gray-100 flex flex-wrap items-center justify-between gap-2">
      <div className="flex items-center gap-2.5 min-w-0">
        <span className="w-1 h-4 rounded-full bg-primary-600 flex-shrink-0" />
        <h2 className="text-sm font-semibold text-gray-800 tracking-tight truncate">{title}</h2>
      </div>
      <div className="flex items-center gap-3">
        {subtitle && <span className="text-xs text-gray-400 hidden sm:inline">{subtitle}</span>}
        {right}
      </div>
    </div>
    <div className="p-5">{children}</div>
  </div>
);

// Subtle area sparkline tucked into KPI cards.
export const Sparkline = ({ values = [], stroke = '#2563eb', fill = '#dbeafe' }) => {
  const pts = values.length >= 2 ? values : [0, ...(values.length ? values : [0])];
  const max = Math.max(1, ...pts);
  const min = Math.min(0, ...pts);
  const span = Math.max(1, max - min);
  const w = 96;
  const h = 26;
  const coords = pts.map((v, i) => {
    const x = (i / (pts.length - 1)) * w;
    const y = h - ((v - min) / span) * (h - 4) - 2;
    return [x, y];
  });
  const linePath = coords.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const areaPath = `${linePath} L${w},${h} L0,${h} Z`;
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="w-24 h-6 flex-shrink-0 overflow-visible">
      <path d={areaPath} fill={fill} opacity="0.65" />
      <path d={linePath} fill="none" stroke={stroke} strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
};

// Circular gauge for Money Flow Collection Rate (uses ClaimOptiq primary-600).
export const CollectionDonut = ({ percent = 0 }) => {
  const pct = Math.max(0, Math.min(100, Number(percent) || 0));
  const r = 34;
  const c = 2 * Math.PI * r;
  const dash = (pct / 100) * c;
  return (
    <div className="flex flex-col items-center justify-center flex-shrink-0">
      <div className="relative w-24 h-24">
        <svg viewBox="0 0 88 88" className="w-full h-full -rotate-90">
          <circle cx="44" cy="44" r={r} fill="none" stroke="#f1f5f9" strokeWidth="9" />
          <circle
            cx="44"
            cy="44"
            r={r}
            fill="none"
            stroke="#2563eb"
            strokeWidth="9"
            strokeLinecap="round"
            strokeDasharray={`${dash} ${c}`}
          />
        </svg>
        <div className="absolute inset-0 flex items-center justify-center">
          <span className="text-xl font-bold text-gray-900 tabular-nums">{pct}%</span>
        </div>
      </div>
      <span className="text-[10px] font-semibold tracking-wider uppercase text-gray-400 mt-1.5">
        Collection Rate
      </span>
    </div>
  );
};

const DONUT_PALETTE = [
  '#2563eb', '#16a34a', '#ef4444', '#f59e0b', '#6366f1',
  '#14b8a6', '#ec4899', '#64748b', '#8b5cf6', '#0ea5e9',
];

const STATUS_HEX_MAP = {
  green: '#16a34a',
  teal: '#0d9488',
  red: '#dc2626',
  blue: '#2563eb',
  orange: '#ea580c',
  pink: '#db2777',
  indigo: '#4f46e5',
  purple: '#9333ea',
  yellow: '#eab308',
  gray: '#6b7280',
};

export const statusDotHex = (color, idx = 0) =>
  STATUS_HEX_MAP[color] || DONUT_PALETTE[idx % DONUT_PALETTE.length];

// Donut chart + interactive status legend.
export const ClaimStatusDonut = ({ items = [], total = 0, onSelectStatus }) => {
  const [hovered, setHovered] = useState(null);
  const nonZero = items.filter((i) => i.count > 0);
  const r = 46;
  const c = 2 * Math.PI * r;
  const sum = nonZero.reduce((acc, i) => acc + i.count, 0) || 1;
  let offset = 0;

  return (
    <div className="flex flex-col sm:flex-row items-center gap-6">
      <div className="relative w-40 h-40 flex-shrink-0">
        <svg viewBox="0 0 120 120" className="w-full h-full -rotate-90">
          <circle cx="60" cy="60" r={r} fill="none" stroke="#f3f4f6" strokeWidth="16" />
          {nonZero.map((item, idx) => {
            const len = (item.count / sum) * c;
            const segOffset = offset;
            offset += len;
            const hex = statusDotHex(item.color, idx);
            const isActive = hovered?.slug === item.slug && hovered?.label === item.label;
            return (
              <circle
                key={`${item.slug || 'unset'}-${idx}`}
                cx="60"
                cy="60"
                r={r}
                fill="none"
                stroke={hex}
                strokeWidth={isActive ? 19 : 16}
                strokeDasharray={`${Math.max(0, len - 0.8)} ${c}`}
                strokeDashoffset={-segOffset}
                className="cursor-pointer transition-all duration-150"
                onMouseEnter={() => setHovered(item)}
                onMouseLeave={() => setHovered(null)}
                onClick={() => onSelectStatus?.(item)}
              />
            );
          })}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none text-center px-2">
          <span className="text-2xl font-bold text-gray-900 tabular-nums leading-none">
            {hovered ? hovered.count : total}
          </span>
          <span className="text-[11px] text-gray-400 mt-1 truncate max-w-[78px]">
            {hovered ? hovered.label : 'claims'}
          </span>
        </div>
      </div>

      <div className="flex-1 w-full max-h-56 overflow-y-auto pr-1 space-y-1">
        {nonZero.length === 0 ? (
          <p className="text-xs text-gray-400 py-6 text-center">No status records in this view.</p>
        ) : (
          nonZero.map((item, idx) => {
            const hex = statusDotHex(item.color, idx);
            return (
              <button
                key={`${item.slug || 'unset'}-${idx}`}
                type="button"
                onMouseEnter={() => setHovered(item)}
                onMouseLeave={() => setHovered(null)}
                onClick={() => onSelectStatus?.(item)}
                className="w-full flex items-center justify-between gap-2 text-left text-xs py-1.5 px-2 rounded-lg hover:bg-gray-50 transition-colors"
              >
                <span className="flex items-center gap-2 min-w-0">
                  <span className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ backgroundColor: hex }} />
                  <span className="text-gray-700 font-medium truncate">{item.label}</span>
                </span>
                <span className="flex items-center gap-1.5 flex-shrink-0 tabular-nums">
                  <span className="font-semibold text-gray-900">{item.count}</span>
                  <span className="text-gray-400">({item.pct}%)</span>
                </span>
              </button>
            );
          })
        )}
      </div>
    </div>
  );
};

// Grouped vertical bar chart comparing Billed (primary-600) vs Received (green-600) by month.
export const MonthlyTrendChart = ({ rows = [] }) => {
  const [hoverIdx, setHoverIdx] = useState(null);
  const [showAll, setShowAll] = useState(false);

  if (!rows.length) {
    return <p className="text-xs text-gray-400 py-14 text-center">No monthly trend data in this view.</p>;
  }

  const visibleRows = (!showAll && rows.length > 12) ? rows.slice(-12) : rows;
  const maxVal = Math.max(1, ...visibleRows.flatMap((r) => [r.billed || 0, r.received || 0]));
  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((f) => maxVal * f);

  const H = 195;
  const TOP_PAD = 14;
  const BAR_AREA_H = H - TOP_PAD;
  const leftPad = 52;
  const groupW = visibleRows.length <= 12 ? 52 : 48;
  const barW = visibleRows.length <= 12 ? 15 : 13;
  const svgW = Math.max(540, leftPad + visibleRows.length * groupW + 16);
  const svgH = H + 30;

  return (
    <div>
      {rows.length > 12 && (
        <div className="flex items-center justify-between gap-2 mb-3">
          <span className="text-[11px] text-gray-400">
            Showing {showAll ? `all ${rows.length} months (scroll horizontally)` : `last 12 of ${rows.length} months`}
          </span>
          <div className="inline-flex rounded-lg border border-gray-200 overflow-hidden text-[11px] font-semibold">
            <button
              type="button"
              onClick={() => { setShowAll(false); setHoverIdx(null); }}
              className={`px-2.5 py-1 transition-colors ${!showAll ? 'bg-primary-600 text-white' : 'bg-white text-gray-600 hover:bg-gray-50'}`}
            >
              Last 12M
            </button>
            <button
              type="button"
              onClick={() => { setShowAll(true); setHoverIdx(null); }}
              className={`px-2.5 py-1 border-l border-gray-200 transition-colors ${showAll ? 'bg-primary-600 text-white' : 'bg-white text-gray-600 hover:bg-gray-50'}`}
            >
              All ({rows.length})
            </button>
          </div>
        </div>
      )}

      <div className="overflow-x-auto pb-1">
        <svg width={svgW} height={svgH} className="block">
          {yTicks.map((tick, idx) => {
            const y = TOP_PAD + BAR_AREA_H - (tick / maxVal) * BAR_AREA_H;
            return (
              <g key={idx}>
                <line x1={leftPad} y1={y} x2={svgW - 10} y2={y} stroke="#f1f5f9" strokeWidth="1" />
                <text x={leftPad - 8} y={y + 3.5} textAnchor="end" fontSize="10.5" fill="#9ca3af">
                  {tick === 0 ? '0' : formatCompactINR(tick).replace('₹', '')}
                </text>
              </g>
            );
          })}

          {visibleRows.map((r, i) => {
            const gx = leftPad + i * groupW + 8;
            const billedH = ((r.billed || 0) / maxVal) * BAR_AREA_H;
            const recvH = ((r.received || 0) / maxVal) * BAR_AREA_H;
            const isHovered = hoverIdx === i;
            return (
              <g
                key={r.key || i}
                onMouseEnter={() => setHoverIdx(i)}
                onMouseLeave={() => setHoverIdx(null)}
                className="cursor-pointer"
              >
                {isHovered && (
                  <rect x={gx - 4} y={TOP_PAD} width={barW * 2 + 12} height={BAR_AREA_H} fill="#f8fafc" rx="4" />
                )}
                <rect
                  x={gx}
                  y={TOP_PAD + BAR_AREA_H - billedH}
                  width={barW}
                  height={Math.max(billedH > 0 ? 3 : 0, billedH)}
                  rx="3"
                  fill="#2563eb"
                  opacity={isHovered ? 1 : 0.88}
                />
                <rect
                  x={gx + barW + 4}
                  y={TOP_PAD + BAR_AREA_H - recvH}
                  width={barW}
                  height={Math.max(recvH > 0 ? 3 : 0, recvH)}
                  rx="3"
                  fill="#16a34a"
                  opacity={isHovered ? 1 : 0.88}
                />
                <text x={gx + barW + 2} y={H + 18} textAnchor="middle" fontSize="10.5" fill="#6b7280">
                  {r.label}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 mt-3 text-xs text-gray-600">
        <div className="flex items-center gap-5">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-primary-500" /> Billed
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-green-600" /> Received
          </span>
        </div>
        {hoverIdx !== null && visibleRows[hoverIdx] && (
          <div className="px-3 py-1 rounded-lg bg-gray-900 text-white text-xs inline-flex flex-wrap items-center gap-3">
            <span className="font-semibold">{visibleRows[hoverIdx].label}</span>
            <span>Billed: <strong className="text-blue-300">{formatFullINR(visibleRows[hoverIdx].billed)}</strong></span>
            <span>Received: <strong className="text-green-300">{formatFullINR(visibleRows[hoverIdx].received)}</strong></span>
            <span className="text-gray-300">({visibleRows[hoverIdx].count} claims)</span>
          </div>
        )}
      </div>
    </div>
  );
};
