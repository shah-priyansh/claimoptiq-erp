// Phase 2.6 — Reports.
//
// Read-only aggregations across the data shipped in 2.1–2.5.
// Every endpoint returns the same normalized shape:
//   { filters, totals, rows: [{ key, label, value, ...extras }] }
// so the UI can render any of them with a single table + chart component.

const prisma = require('../config/prisma');
const { effectiveReference } = require('../utils/referenceVersions');
const { getJournalNetByAccount, journalKey } = require('../services/journalBalances');
const { computeCommissionRows } = require('../utils/referenceCommissionFlow');
const { loanTotals } = require('./loanController');
const { round2 } = require('../utils/money');

const ACTIVE_INVOICE_STATUSES = ['issued', 'partially_paid', 'paid'];

const parseDate = (input) => {
  if (!input) return null;
  const d = new Date(input);
  return isNaN(d.getTime()) ? null : d;
};

const monthStart = (d) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));
const monthKey = (d) => `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
const monthLabel = (d) => d.toLocaleString('en-IN', { month: 'short', year: 'numeric', timeZone: 'UTC' });

// Resolve a date range with sane defaults (last 6 months → today).
const resolveRange = (query) => {
  let from = parseDate(query.from);
  let to = parseDate(query.to);
  const now = new Date();
  if (!to) to = now;
  if (!from) {
    from = new Date(now);
    from.setUTCMonth(from.getUTCMonth() - 5);
    from = monthStart(from);
  }
  // Make `to` inclusive of the entire day.
  const toInclusive = new Date(to);
  toInclusive.setUTCHours(23, 59, 59, 999);
  return { from, to: toInclusive, filtersOut: { from: from.toISOString(), to: toInclusive.toISOString() } };
};

const sum = (rows, key) => rows.reduce((acc, r) => acc + (Number(r[key]) || 0), 0);

// === SALES =================================================================
// Reads issued/partially_paid/paid invoices in the range; groups by month,
// hospital, or service (via lineItems).
exports.sales = async (req, res) => {
  try {
    const { from, to, filtersOut } = resolveRange(req.query);
    const groupBy = ['month', 'hospital', 'service'].includes(req.query.groupBy) ? req.query.groupBy : 'month';
    const hospitalFilter = req.query.hospitalId ? { hospitalId: req.query.hospitalId } : {};

    const invoices = await prisma.invoice.findMany({
      where: {
        status: { in: ACTIVE_INVOICE_STATUSES },
        // Sales belong to the month the bill was made (invoiceDate), not when it
        // was issued in the system — a July claim billed in Aug is an Aug sale.
        invoiceDate: { gte: from, lte: to },
        ...hospitalFilter,
      },
      select: {
        id: true, hospitalId: true, invoiceDate: true, netTotal: true, amountPaid: true,
        hospital: { select: { id: true, name: true } },
        lineItems: groupBy === 'service'
          ? { select: { lineType: true, amount: true, billingServiceNameId: true, billingServiceName: { select: { id: true, name: true } } } }
          : false,
      },
    });

    const rowsMap = new Map();
    if (groupBy === 'month') {
      for (const inv of invoices) {
        const m = monthStart(inv.invoiceDate);
        const key = monthKey(m);
        const cur = rowsMap.get(key) || { key, label: monthLabel(m), value: 0, paid: 0, invoiceCount: 0 };
        cur.value += inv.netTotal || 0;
        cur.paid += inv.amountPaid || 0;
        cur.invoiceCount += 1;
        rowsMap.set(key, cur);
      }
    } else if (groupBy === 'hospital') {
      for (const inv of invoices) {
        const key = inv.hospitalId;
        const cur = rowsMap.get(key) || { key, label: inv.hospital?.name || '—', value: 0, paid: 0, invoiceCount: 0 };
        cur.value += inv.netTotal || 0;
        cur.paid += inv.amountPaid || 0;
        cur.invoiceCount += 1;
        rowsMap.set(key, cur);
      }
    } else {
      // service: aggregate line items by billingServiceNameId (and fall back to lineType for naming when missing)
      for (const inv of invoices) {
        // Need to fetch lineItems separately if not included
        const lineItems = inv.lineItems || [];
        for (const li of lineItems) {
          const key = li.billingServiceNameId || `__type:${li.lineType}`;
          const name = li.billingServiceName?.name || (li.lineType === 'adjustment' ? 'Adjustments' : li.lineType);
          const cur = rowsMap.get(key) || { key, label: name, value: 0, lineCount: 0 };
          cur.value += li.amount || 0;
          cur.lineCount += 1;
          rowsMap.set(key, cur);
        }
      }
    }

    const rows = Array.from(rowsMap.values())
      .map((r) => ({ ...r, value: round2(r.value), paid: r.paid !== undefined ? round2(r.paid) : undefined }))
      .sort((a, b) => groupBy === 'month' ? a.key.localeCompare(b.key) : b.value - a.value);

    res.json({
      filters: { ...filtersOut, groupBy, hospitalId: req.query.hospitalId || null },
      totals: {
        sales: sum(rows, 'value'),
        paid: round2(invoices.reduce((a, i) => a + (i.amountPaid || 0), 0)),
        invoiceCount: invoices.length,
        rowCount: rows.length,
      },
      rows,
    });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// === EXPENSES ==============================================================
exports.expenses = async (req, res) => {
  try {
    const { from, to, filtersOut } = resolveRange(req.query);
    const groupBy = ['month', 'category'].includes(req.query.groupBy) ? req.query.groupBy : 'category';
    const categoryFilter = req.query.categoryId ? { categoryId: req.query.categoryId } : {};

    const expenses = await prisma.expense.findMany({
      where: {
        date: { gte: from, lte: to },
        ...categoryFilter,
      },
      select: {
        id: true, date: true, amount: true, categoryId: true,
        category: { select: { id: true, label: true, slug: true } },
      },
    });

    const rowsMap = new Map();
    if (groupBy === 'month') {
      for (const e of expenses) {
        const m = monthStart(e.date);
        const key = monthKey(m);
        const cur = rowsMap.get(key) || { key, label: monthLabel(m), value: 0, count: 0 };
        cur.value += e.amount || 0;
        cur.count += 1;
        rowsMap.set(key, cur);
      }
    } else {
      for (const e of expenses) {
        const key = e.categoryId;
        const cur = rowsMap.get(key) || { key, label: e.category?.label || '—', slug: e.category?.slug, value: 0, count: 0 };
        cur.value += e.amount || 0;
        cur.count += 1;
        rowsMap.set(key, cur);
      }
    }

    const rows = Array.from(rowsMap.values())
      .map((r) => ({ ...r, value: round2(r.value) }))
      .sort((a, b) => groupBy === 'month' ? a.key.localeCompare(b.key) : b.value - a.value);

    res.json({
      filters: { ...filtersOut, groupBy, categoryId: req.query.categoryId || null },
      totals: { expense: sum(rows, 'value'), expenseCount: expenses.length, rowCount: rows.length },
      rows,
    });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// === PROFIT ================================================================
// profit(month) = sales(invoice.netTotal issued in month) - expenses(date in month).
exports.profit = async (req, res) => {
  try {
    const { from, to, filtersOut } = resolveRange(req.query);
    const [invoices, expenses] = await Promise.all([
      prisma.invoice.findMany({
        where: { status: { in: ACTIVE_INVOICE_STATUSES }, invoiceDate: { gte: from, lte: to } },
        select: { invoiceDate: true, netTotal: true },
      }),
      // P&L profit excludes capital / fixed-asset spend (not real expenses).
      prisma.expense.findMany({
        where: { date: { gte: from, lte: to }, category: { nature: 'expense' } },
        select: { date: true, amount: true },
      }),
    ]);

    const byMonth = new Map();
    const bump = (date, field, val) => {
      const m = monthStart(date);
      const key = monthKey(m);
      const cur = byMonth.get(key) || { key, label: monthLabel(m), sales: 0, expense: 0 };
      cur[field] += val;
      byMonth.set(key, cur);
    };
    for (const inv of invoices) bump(inv.invoiceDate, 'sales', inv.netTotal || 0);
    for (const e of expenses) bump(e.date, 'expense', e.amount || 0);

    const rows = Array.from(byMonth.values())
      .map((r) => ({
        key: r.key,
        label: r.label,
        sales: round2(r.sales),
        expense: round2(r.expense),
        value: round2(r.sales - r.expense),
      }))
      .sort((a, b) => a.key.localeCompare(b.key));

    res.json({
      filters: filtersOut,
      totals: {
        sales: sum(rows, 'sales'),
        expense: sum(rows, 'expense'),
        profit: sum(rows, 'value'),
        rowCount: rows.length,
      },
      rows,
    });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// === REFERENCES ============================================================
// businessGiven = Σ invoice.netTotal where hospital.referenceId = ref AND invoice active in range.
// commissionExpected = the commission the reference actually earns, replayed
//   from its per-service config (percentage/fixed/per_claim/one_time) over each
//   in-range invoice's line items — the same engine that books the live
//   Reference Commission ledger. References with no per-service config fall back
//   to the legacy flat `commissionRate` × businessGiven.
// commissionRate (displayed) = effective blended rate = commissionExpected ÷
//   businessGiven for per-service references, or the flat rate for legacy ones.
// commissionPaid = Σ expense.amount where category=reference_commission AND referenceId = ref AND in range.
// commissionPending = commissionExpected − commissionPaid, surfaced as advisory.
exports.references = async (req, res) => {
  try {
    const { from, to, filtersOut } = resolveRange(req.query);
    const refFilter = req.query.referenceId ? { id: req.query.referenceId } : {};

    // Pull references WITH their per-service commission config. The flat
    // `commissionRate` column is legacy and only used as a fallback below.
    const references = await prisma.reference.findMany({
      where: { ...refFilter },
      select: {
        id: true, name: true, commissionRate: true, isActive: true,
        applicableServices: {
          select: {
            id: true, billingServiceNameId: true, commissionType: true, commissionValue: true,
            billingServiceName: { select: { name: true } },
          },
        },
      },
    });
    const refById = new Map(references.map((r) => [r.id, r]));
    const refIds = references.map((r) => r.id);

    // Hospitals feeding each reference. Only reference-linked hospitals
    // matter (direct-patient invoices have no hospital and so no reference).
    // A hospital's reference can change from a given month, so each invoice
    // is credited to the reference in effect for its month (see
    // referenceVersions.js) — hence the versions alongside the base link.
    const hospitals = refIds.length
      ? await prisma.hospital.findMany({
        where: { OR: [{ referenceId: { in: refIds } }, { referenceVersions: { some: { referenceId: { in: refIds } } } }] },
        select: { id: true, referenceId: true, referenceVersions: { select: { effectiveFromMonth: true, referenceId: true } } },
      })
      : [];
    const hospById = new Map(hospitals.map((h) => [h.id, h]));
    const hospitalIds = hospitals.map((h) => h.id);

    // Load the in-range invoices for those hospitals WITH line items, so we can
    // both sum business given AND replay the commission engine per invoice.
    // Business given is a sales figure → count by bill date (invoiceDate).
    const invoices = hospitalIds.length ? await prisma.invoice.findMany({
      where: { status: { in: ACTIVE_INVOICE_STATUSES }, invoiceDate: { gte: from, lte: to }, hospitalId: { in: hospitalIds } },
      select: {
        id: true, hospitalId: true, netTotal: true, month: true,
        lineItems: { select: { id: true, lineType: true, billingServiceNameId: true, amount: true, description: true } },
      },
      // Stable order so a one_time fee is attributed to the earliest invoice.
      orderBy: [{ invoiceDate: 'asc' }, { createdAt: 'asc' }],
    }) : [];

    const businessByRef = new Map();
    const expectedByRef = new Map();
    // Per reference, track which one_time services have already been billed in
    // this range so the flat one-time fee isn't re-charged per invoice (mirrors
    // the engine's cross-invoice dedup, scoped to the report window).
    const onetimeUsedByRef = new Map();

    // Name-match support. MANUAL / unlinked invoice lines carry no
    // billingServiceNameId, so the id-based commission engine skips them and the
    // report showed Rs 0 even when the reference has percentage configs. Here we
    // also credit such lines by matching their description to a percentage
    // config's service name — tokenised + singularised so e.g. the line
    // "TPA DESK SERVICES - CASHLESS FILE" matches the config "TPA DESK SERVICE - CASHLESS".
    const normTokens = (s) => new Set(
      String(s || '').toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(Boolean).map((w) => w.replace(/s$/, '')),
    );
    const pctConfigByRef = new Map();
    for (const ref of references) {
      const pct = (ref.applicableServices || [])
        .filter((s) => (s.commissionType || 'percentage') === 'percentage')
        .map((s) => ({ tokens: normTokens(s.billingServiceName?.name), value: Number(s.commissionValue) || 0 }))
        .filter((e) => e.tokens.size > 0);
      pctConfigByRef.set(ref.id, pct);
    }
    const nameMatchByRef = new Map();

    for (const inv of invoices) {
      const refId = effectiveReference(hospById.get(inv.hospitalId), inv.month).referenceId;
      if (!refId || !refById.has(refId)) continue;
      businessByRef.set(refId, (businessByRef.get(refId) || 0) + (inv.netTotal || 0));

      const reference = refById.get(refId);
      if (!reference || !(reference.applicableServices || []).length) continue;

      let used = onetimeUsedByRef.get(refId);
      if (!used) { used = new Set(); onetimeUsedByRef.set(refId, used); }
      // Force isActive: this advisory report values an inactive reference's
      // historical business too (the live engine skips inactive references).
      const { rows: commissionRows } = computeCommissionRows(inv, { ...reference, isActive: true }, used);
      let earned = 0;
      for (const row of commissionRows) {
        earned += row.amount;
        const ot = /:one_time:(.+)$/.exec(row.dedupeKey);
        if (ot) {
          const entry = reference.applicableServices.find((e) => e.id === ot[1]);
          if (entry) used.add(entry.billingServiceNameId);
        }
      }
      expectedByRef.set(refId, (expectedByRef.get(refId) || 0) + earned);

      // Credit MANUAL / unlinked lines (no billingServiceNameId) the id-based
      // engine skipped, by name-matching their description to a percentage config.
      const pctCfg = pctConfigByRef.get(refId) || [];
      if (pctCfg.length) {
        for (const line of (inv.lineItems || [])) {
          if (line.billingServiceNameId) continue; // already handled by the engine
          const amt = Number(line.amount) || 0;
          if (amt <= 0) continue;
          const lineTokens = normTokens(line.description);
          if (!lineTokens.size) continue;
          // Most specific config whose service-name tokens are all present in the line.
          let best = null;
          for (const cfg of pctCfg) {
            let subset = true;
            for (const t of cfg.tokens) { if (!lineTokens.has(t)) { subset = false; break; } }
            if (subset && (!best || cfg.tokens.size > best.tokens.size)) best = cfg;
          }
          if (best) nameMatchByRef.set(refId, (nameMatchByRef.get(refId) || 0) + (amt * best.value) / 100);
        }
      }
    }

    // Commission paid: sum expenses in reference_commission category grouped by referenceId
    const commissionCat = await prisma.expenseCategory.findUnique({ where: { slug: 'reference_commission' } });
    const paidRows = commissionCat ? await prisma.expense.groupBy({
      by: ['referenceId'],
      where: {
        categoryId: commissionCat.id,
        date: { gte: from, lte: to },
        referenceId: { not: null },
      },
      _sum: { amount: true },
    }) : [];
    const paidByRef = new Map(paidRows.map((r) => [r.referenceId, r._sum.amount || 0]));

    const rows = references.map((ref) => {
      const business = round2(businessByRef.get(ref.id) || 0);
      const paid = round2(paidByRef.get(ref.id) || 0);
      // Per-service commission = id-matched engine + name-matched manual lines.
      // Fall back to the legacy flat rate only when that yields nothing (no
      // service config, or lines that match no configured service).
      const perService = round2((expectedByRef.get(ref.id) || 0) + (nameMatchByRef.get(ref.id) || 0));
      const flatExpected = round2(business * (Number(ref.commissionRate) || 0) / 100);
      const expected = perService > 0 ? perService : flatExpected;
      // Effective blended rate (1-decimal) shown in the Rate column.
      const rate = business > 0
        ? Math.round((expected / business) * 1000) / 10
        : (Number(ref.commissionRate) || 0);
      const pending = expected - paid;
      return {
        key: ref.id,
        label: ref.name,
        commissionRate: rate,
        isActive: ref.isActive,
        businessGiven: business,
        commissionExpected: expected,
        commissionPaid: paid,
        commissionPending: pending,
        value: business,
      };
    }).filter((r) => r.businessGiven > 0 || r.commissionPaid > 0)
      .sort((a, b) => b.businessGiven - a.businessGiven);

    res.json({
      filters: { ...filtersOut, referenceId: req.query.referenceId || null },
      totals: {
        businessGiven: sum(rows, 'businessGiven'),
        commissionExpected: sum(rows, 'commissionExpected'),
        commissionPaid: sum(rows, 'commissionPaid'),
        commissionPending: sum(rows, 'commissionPending'),
        rowCount: rows.length,
      },
      rows,
    });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// === CASH/BANK =============================================================
// Grouped by day, month, or mode.
exports.cashBank = async (req, res) => {
  try {
    const { from, to, filtersOut } = resolveRange(req.query);
    const groupBy = ['day', 'month', 'mode'].includes(req.query.groupBy) ? req.query.groupBy : 'month';
    const modeFilter = req.query.mode ? { mode: req.query.mode } : {};

    const entries = await prisma.cashBankEntry.findMany({
      where: { date: { gte: from, lte: to }, ...modeFilter },
      select: { date: true, direction: true, mode: true, amount: true },
      orderBy: { date: 'asc' },
    });

    const bucketKey = (d) => {
      if (groupBy === 'day') return d.toISOString().slice(0, 10);
      if (groupBy === 'month') return monthKey(monthStart(d));
      return null; // mode grouping ignores date
    };
    const bucketLabel = (d, key) => {
      if (groupBy === 'day') return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
      if (groupBy === 'month') return monthLabel(monthStart(d));
      return key;
    };

    const rowsMap = new Map();
    if (groupBy === 'mode') {
      for (const e of entries) {
        const key = e.mode;
        const cur = rowsMap.get(key) || { key, label: e.mode.toUpperCase(), in: 0, out: 0 };
        cur[e.direction] += e.amount || 0;
        rowsMap.set(key, cur);
      }
    } else {
      for (const e of entries) {
        const key = bucketKey(e.date);
        const cur = rowsMap.get(key) || { key, label: bucketLabel(e.date, key), in: 0, out: 0 };
        cur[e.direction] += e.amount || 0;
        rowsMap.set(key, cur);
      }
    }

    const rows = Array.from(rowsMap.values())
      .map((r) => ({ ...r, in: round2(r.in), out: round2(r.out), value: round2(r.in - r.out) }))
      .sort((a, b) => groupBy === 'mode' ? b.value - a.value : a.key.localeCompare(b.key));

    res.json({
      filters: { ...filtersOut, groupBy, mode: req.query.mode || null },
      totals: {
        in: sum(rows, 'in'),
        out: sum(rows, 'out'),
        net: sum(rows, 'value'),
        rowCount: rows.length,
      },
      rows,
    });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// === TAXES & DISCOUNTS ====================================================
// Consolidated tax & discount summary across the [from, to] window.
//
// Sourced from invoices (sales side): Discount given, TDS deducted at source
// (Receivable), Output GST collected (Payable). Expense-side counterparts
// (TDS Payable on vendor payments, Input GST on purchases) are not modeled
// on Expense yet, so they're returned as zero with a `notTracked: true` hint
// so the UI can flag them.
exports.taxesDiscount = async (req, res) => {
  try {
    const { from, to, filtersOut } = resolveRange(req.query);

    const invoices = await prisma.invoice.findMany({
      where: { status: { in: ACTIVE_INVOICE_STATUSES }, invoiceDate: { gte: from, lte: to } },
      select: {
        id: true, hospitalId: true, invoiceDate: true,
        discount: true, gstAmount: true, gstRate: true,
        tdsAmount: true, tdsRate: true, tdsName: true, tdsSection: true,
        netTotal: true, gross: true,
        hospital: { select: { id: true, name: true } },
      },
    });

    // Generic monthly / per-hospital / per-bucket grouper. Reads `fieldFn(inv)`
    // for the value so the same body handles discount, tds, gst.
    const groupAll = (fieldFn, extraKeyFn) => {
      const byMonth = new Map();
      const byHospital = new Map();
      const byBucket = extraKeyFn ? new Map() : null;
      let total = 0;
      let count = 0;
      for (const inv of invoices) {
        const v = fieldFn(inv) || 0;
        if (!v) continue;
        total += v;
        count += 1;
        const m = monthStart(inv.invoiceDate);
        const mk = monthKey(m);
        const mCur = byMonth.get(mk) || { key: mk, label: monthLabel(m), value: 0, count: 0 };
        mCur.value += v; mCur.count += 1; byMonth.set(mk, mCur);
        const hCur = byHospital.get(inv.hospitalId) || { key: inv.hospitalId, label: inv.hospital?.name || '—', value: 0, count: 0 };
        hCur.value += v; hCur.count += 1; byHospital.set(inv.hospitalId, hCur);
        if (extraKeyFn) {
          const ek = extraKeyFn(inv);
          if (ek) {
            const bCur = byBucket.get(ek.key) || { key: ek.key, label: ek.label, value: 0, count: 0, ...ek.extra };
            bCur.value += v; bCur.count += 1; byBucket.set(ek.key, bCur);
          }
        }
      }
      const finalize = (m, sortKey) => Array.from(m.values())
        .map((r) => ({ ...r, value: round2(r.value) }))
        .sort((a, b) => sortKey === 'month' ? a.key.localeCompare(b.key) : b.value - a.value);
      return {
        total: round2(total),
        count,
        byMonth: finalize(byMonth, 'month'),
        byHospital: finalize(byHospital),
        ...(byBucket ? { byBucket: finalize(byBucket) } : {}),
      };
    };

    const discount = groupAll((i) => i.discount);
    const tdsReceivable = groupAll(
      (i) => i.tdsAmount,
      (i) => {
        const label = i.tdsSection || i.tdsName || (i.tdsRate ? `${i.tdsRate}%` : 'Unspecified');
        const key = `${i.tdsSection || ''}|${i.tdsName || ''}|${i.tdsRate || 0}`;
        return { key, label, extra: { section: i.tdsSection || '', name: i.tdsName || '', rate: i.tdsRate || 0 } };
      },
    );
    const gstPayable = groupAll(
      (i) => i.gstAmount,
      (i) => {
        const rate = i.gstRate || 0;
        return { key: `rate:${rate}`, label: `${rate}% GST`, extra: { rate } };
      },
    );

    res.json({
      filters: filtersOut,
      discount,
      tdsReceivable,
      gstPayable,
      tdsPayable: { total: 0, count: 0, byMonth: [], byHospital: [], notTracked: true,
        note: 'TDS deducted while paying vendors is not tracked on Expense yet. Add a tdsAmount field on Expense to populate this.' },
      gstReceivable: { total: 0, count: 0, byMonth: [], byHospital: [], notTracked: true,
        note: 'Input GST on purchases is not tracked on Expense yet. Add a gstAmount field on Expense to populate this.' },
    });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// === BALANCE SHEET =========================================================
// As-on snapshot of assets and liabilities for the given date.
//
// Assets are derived from on-hand cash balances (cash/upi by mode + bank
// balances broken down per BankAccount), outstanding invoice receivables
// (Sundry Debtors by hospital), and the TDS withheld on issued invoices
// (treated as a receivable from the income tax dept).
//
// Liabilities side has the GST collected on issued invoices (Output GST
// payable), and the equity bucket: Retained Earnings = lifetime income −
// lifetime expenses up to `asOn`. The remaining gap to make Assets =
// Liabilities + Equity is reported as "Owner's Capital" (opening capital
// + adjustments not tracked in the system).
exports.balanceSheet = async (req, res) => {
  try {
    // Date semantics:
    //   to / asOn  - the snapshot date everything is measured up to (defaults to today)
    //   from       - optional period start. When set, Retained Earnings is scoped to
    //                [from, to]; lifetime profit before `from` rolls into Owner's Capital
    //                (matches the Tally "01-Apr → 30-Jun" balance-sheet convention).
    const to = parseDate(req.query.to) || parseDate(req.query.asOn) || new Date();
    to.setUTCHours(23, 59, 59, 999);
    const from = parseDate(req.query.from);
    if (from) from.setUTCHours(0, 0, 0, 0);

    const periodInvoiceWhere = from
      ? { status: { in: ACTIVE_INVOICE_STATUSES }, issuedAt: { gte: from, lte: to } }
      : { status: { in: ACTIVE_INVOICE_STATUSES }, issuedAt: { lte: to } };
    // Only true P&L expenses hit Retained Earnings — capital / fixed-asset spend
    // is handled on the asset/equity side (Phase 3b), not as a loss.
    const periodExpenseWhere = from
      ? { date: { gte: from, lte: to }, category: { nature: 'expense' } }
      : { date: { lte: to }, category: { nature: 'expense' } };

    const [
      bankAccounts,
      cashAgg,
      contraTo,
      contraFrom,
      openInvoices,
      issuedAgg,
      expenseAgg,
      periodIncomeAgg,
      periodExpenseAgg,
      fixedAssetExpenseAgg,
      coaAccounts,
    ] = await Promise.all([
      prisma.bankAccount.findMany({
        where: { isActive: true },
        select: { id: true, bankName: true, isDefault: true, order: true },
        orderBy: [{ isDefault: 'desc' }, { order: 'asc' }],
      }),
      prisma.cashBankEntry.groupBy({
        by: ['mode', 'direction', 'bankAccountId'],
        where: { date: { lte: to } },
        _sum: { amount: true },
      }),
      prisma.accountEntry.groupBy({
        where: { entryType: 'contra', date: { lte: to } },
        by: ['toMode'],
        _sum: { amount: true },
      }),
      prisma.accountEntry.groupBy({
        where: { entryType: 'contra', date: { lte: to } },
        by: ['fromMode'],
        _sum: { amount: true },
      }),
      // Issued invoices up to `to` — the receivable side (always lifetime-up-to-`to`)
      prisma.invoice.findMany({
        where: {
          status: { in: ACTIVE_INVOICE_STATUSES },
          issuedAt: { lte: to },
        },
        select: {
          hospitalId: true, grandTotal: true, amountPaid: true, partyName: true, status: true,
          hospital: { select: { id: true, name: true } },
        },
      }),
      // Lifetime tax pools (GST / TDS) up to `to`
      prisma.invoice.aggregate({
        where: { status: { in: ACTIVE_INVOICE_STATUSES }, issuedAt: { lte: to } },
        _sum: { netTotal: true, gstAmount: true, tdsAmount: true },
      }),
      prisma.expense.aggregate({
        where: { date: { lte: to }, category: { nature: 'expense' } },
        _sum: { amount: true },
      }),
      // Period totals — drive Retained Earnings when `from` is set.
      prisma.invoice.aggregate({
        where: periodInvoiceWhere,
        _sum: { netTotal: true },
      }),
      prisma.expense.aggregate({
        where: periodExpenseWhere,
        _sum: { amount: true },
      }),
      // Fixed-asset spend (up to `to`) → capitalised as a Fixed Assets asset.
      prisma.expense.aggregate({
        where: { date: { lte: to }, category: { nature: 'fixed_asset' } },
        _sum: { amount: true },
      }),
      // Chart-of-Accounts rows (fixed asset / capital / loan / other) with opening balances.
      prisma.account.findMany({ where: { isActive: true }, select: { id: true, name: true, group: true, openingBalance: true } }),
    ]);

    // --- Cash balance per mode + per bank account ---
    // 'cash' / 'upi' are single buckets (no per-account split). 'bank' is split
    // by bankAccountId from CashBankEntry. Contras adjust at the mode level
    // only (AccountEntry has no bankAccountId), so bank-side contras are
    // attributed to the default bank account.
    const cashBucket = { cash: 0, upi: 0 };
    const bankByAccount = new Map(); // bankAccountId -> running balance
    let bankNullBucket = 0;          // bank entries with no bankAccountId
    for (const row of cashAgg) {
      const sign = row.direction === 'in' ? 1 : -1;
      const amt = sign * (row._sum.amount || 0);
      if (row.mode === 'bank') {
        if (row.bankAccountId) {
          bankByAccount.set(row.bankAccountId, (bankByAccount.get(row.bankAccountId) || 0) + amt);
        } else {
          bankNullBucket += amt;
        }
      } else if (row.mode === 'cash' || row.mode === 'upi') {
        cashBucket[row.mode] += amt;
      }
    }

    let bankContraNet = 0;
    for (const row of contraTo) {
      if (!row.toMode) continue;
      const amt = row._sum.amount || 0;
      if (row.toMode === 'bank') bankContraNet += amt;
      else if (row.toMode === 'cash' || row.toMode === 'upi') cashBucket[row.toMode] += amt;
    }
    for (const row of contraFrom) {
      if (!row.fromMode) continue;
      const amt = row._sum.amount || 0;
      if (row.fromMode === 'bank') bankContraNet -= amt;
      else if (row.fromMode === 'cash' || row.fromMode === 'upi') cashBucket[row.fromMode] -= amt;
    }

    const defaultBank = bankAccounts.find((b) => b.isDefault) || bankAccounts[0];
    const unallocatedBank = bankNullBucket + bankContraNet;
    if (defaultBank && unallocatedBank) {
      bankByAccount.set(defaultBank.id, (bankByAccount.get(defaultBank.id) || 0) + unallocatedBank);
    }

    const bankRows = bankAccounts
      .map((ba) => ({ key: ba.id, label: ba.bankName, value: round2(bankByAccount.get(ba.id) || 0) }))
      .filter((r) => r.value !== 0);
    const bankTotal = bankRows.reduce((a, r) => a + r.value, 0);
    const cashTotal = round2(cashBucket.cash);
    const upiTotal = round2(cashBucket.upi);

    // --- Sundry Debtors (per hospital, outstanding > 0) ---
    // Direct-patient invoices have no hospital; their debtor is the free-text
    // `partyName`. Group those per party (keyed distinctly from hospitals) so
    // they show a real name instead of collapsing into a single blank row.
    const debtorMap = new Map();
    for (const inv of openInvoices) {
      // Fully-paid invoices are settled — not receivables. Skipping them keeps
      // an over-paid invoice (amountPaid > grandTotal) from posting a negative
      // debtor that would make this total disagree with the dashboard's
      // "Receivables" (which counts only issued / partially_paid invoices).
      if (inv.status === 'paid') continue;
      const due = (inv.grandTotal || 0) - (inv.amountPaid || 0);
      if (Math.abs(due) < 0.5) continue;
      const isDirect = !inv.hospitalId;
      const key = isDirect ? `party:${inv.partyName || ''}` : inv.hospitalId;
      const label = inv.hospital?.name || inv.partyName || '—';
      const cur = debtorMap.get(key) || { key, label, value: 0 };
      cur.value += due;
      debtorMap.set(key, cur);
    }
    const debtorRows = Array.from(debtorMap.values())
      .map((r) => ({ ...r, value: round2(r.value) }))
      .filter((r) => r.value !== 0)
      .sort((a, b) => b.value - a.value);
    const debtorsTotal = debtorRows.reduce((a, r) => a + r.value, 0);

    // --- Loan module: outstanding principal is a receivable (given) or a
    // payable (taken); realised interest flows through the P&L. ---
    const loanAgg = await loanTotals();

    // --- Tax pools ---
    const tdsReceivable = round2(issuedAgg._sum.tdsAmount || 0);
    const gstPayable = round2(issuedAgg._sum.gstAmount || 0);

    // --- Equity ---
    // Retained Earnings is scoped to the [from, to] window when `from` is set;
    // otherwise it's lifetime-up-to-`to`. Either way, Owner's Capital absorbs
    // the remainder so the sheet balances by construction.
    const periodIncome = periodIncomeAgg._sum.netTotal || 0;
    const periodExpense = periodExpenseAgg._sum.amount || 0;
    // Loan interest realised on paid EMIs: income on loans we gave, expense on
    // loans we took. Keeps the sheet balanced against the net cash the interest
    // portion of each EMI moved.
    const retainedEarnings = round2(periodIncome - periodExpense + loanAgg.interestIncome - loanAgg.interestExpense);

    // --- Chart-of-Accounts lines (Phase 3b) ---
    // Fixed Assets = capitalised fixed-asset spend + fixed-asset account openings.
    // Loans / explicit Capital come from Account rows grouped by their side.
    const fixedAssetPurchases = round2(fixedAssetExpenseAgg._sum.amount || 0);
    const acctByGroup = { assets: 0, liabilities: 0, equity: 0 };
    const acctItems = { assets: [], liabilities: [], equity: [] };
    for (const a of coaAccounts) {
      const v = round2(a.openingBalance || 0);
      const grp = ['assets', 'liabilities', 'equity'].includes(a.group) ? a.group : 'assets';
      acctByGroup[grp] += v;
      if (v !== 0) acctItems[grp].push({ key: a.id, label: a.name, value: v });
    }
    const fixedAssetsTotal = fixedAssetPurchases + acctByGroup.assets;
    const loansTotal = acctByGroup.liabilities;
    const explicitCapital = acctByGroup.equity;
    const fixedAssetItems = [
      ...acctItems.assets,
      ...(fixedAssetPurchases !== 0 ? [{ key: 'fa_purchases', label: 'Fixed asset purchases', value: fixedAssetPurchases }] : []),
    ];

    const loansPayable = loansTotal + loanAgg.payable; // CoA loan accounts + loan-module 'taken'
    const totalAssets = bankTotal + cashTotal + upiTotal + debtorsTotal + tdsReceivable + fixedAssetsTotal + loanAgg.receivable;
    const knownLiabilities = gstPayable + retainedEarnings + loansPayable + explicitCapital;
    const ownersCapital = totalAssets - knownLiabilities;
    const totalLiabilities = ownersCapital + retainedEarnings + explicitCapital + gstPayable + loansPayable;

    res.json({
      filters: {
        from: from ? from.toISOString() : null,
        to: to.toISOString(),
        asOn: to.toISOString(),
      },
      assets: {
        sundryDebtors: { label: 'Sundry Debtors', total: debtorsTotal, items: debtorRows },
        bankAccounts:  { label: 'Bank Accounts',  total: bankTotal,    items: bankRows },
        cashAccount:   { label: 'Cash in Hand',   total: cashTotal,    items: cashTotal !== 0 ? [{ key: 'cash', label: 'Cash', value: cashTotal }] : [] },
        upiAccount:    { label: 'UPI',            total: upiTotal,     items: upiTotal !== 0 ? [{ key: 'upi', label: 'UPI', value: upiTotal }] : [] },
        tdsReceivable: { label: 'TDS Receivable', total: tdsReceivable, items: tdsReceivable !== 0 ? [{ key: 'tds', label: 'TDS deducted on invoices', value: tdsReceivable }] : [] },
        loansReceivable: { label: 'Loans Receivable', total: loanAgg.receivable, items: loanAgg.receivable !== 0 ? [{ key: 'loans_recv', label: 'Loans given (outstanding)', value: loanAgg.receivable }] : [] },
        fixedAssets:   { label: 'Fixed Assets', total: fixedAssetsTotal, items: fixedAssetItems },
      },
      liabilities: {
        capitalAccount: {
          label: 'Capital Account',
          ownersCapital,
          retainedEarnings,
          explicitCapital,
          capitalItems: acctItems.equity,
          periodIncome: round2(periodIncome),
          periodExpense: round2(periodExpense),
          lifetimeIncome: round2(issuedAgg._sum.netTotal || 0),
          lifetimeExpense: round2(expenseAgg._sum.amount || 0),
          total: ownersCapital + retainedEarnings + explicitCapital,
        },
        loans: {
          label: 'Loans', total: loansPayable,
          items: [
            ...acctItems.liabilities,
            ...(loanAgg.payable !== 0 ? [{ key: 'loans_pay', label: 'Loans taken (outstanding)', value: loanAgg.payable }] : []),
          ],
        },
        outwardDutiesTaxes: {
          label: 'Outward Duties & Taxes',
          total: gstPayable,
          items: gstPayable !== 0 ? [{ key: 'gst_out', label: 'Output GST', value: gstPayable }] : [],
        },
      },
      totals: {
        assets: totalAssets,
        liabilities: totalLiabilities,
      },
    });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// === DASHBOARD =============================================================
// Summary tiles: this month's sales, expense, profit, cash balance, top hospital, top reference.
exports.dashboard = async (req, res) => {
  try {
    const now = new Date();
    const mStart = monthStart(now);
    const mEnd = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
    const mEndInclusive = new Date(mEnd.getTime() - 1);

    const [
      monthInvoices,
      monthExpenses,
      cashAgg,
      contraTo,
      contraFrom,
      topHospitalRow,
      topRefCommissionRow,
      paidThisMonthAgg,
      pendingTotalAgg,
      jnet,
      expenseBillAgg,
      expensePaidAgg,
    ] = await Promise.all([
      prisma.invoice.findMany({
        // Sales counted by bill date (invoiceDate), not issue date.
        where: { status: { in: ACTIVE_INVOICE_STATUSES }, invoiceDate: { gte: mStart, lte: mEndInclusive } },
        select: { netTotal: true, hospitalId: true, partyName: true, invoiceDate: true, hospital: { select: { id: true, name: true } } },
      }),
      // Dashboard month profit excludes capital / fixed-asset spend.
      prisma.expense.findMany({
        where: { date: { gte: mStart, lte: mEndInclusive }, category: { nature: 'expense' } },
        select: { amount: true, categoryId: true, date: true, category: { select: { label: true, slug: true } } },
      }),
      prisma.cashBankEntry.groupBy({ by: ['mode', 'direction'], _sum: { amount: true } }),
      prisma.accountEntry.groupBy({ where: { entryType: 'contra' }, by: ['toMode'], _sum: { amount: true } }),
      prisma.accountEntry.groupBy({ where: { entryType: 'contra' }, by: ['fromMode'], _sum: { amount: true } }),
      prisma.invoice.groupBy({
        by: ['hospitalId'],
        where: { status: { in: ACTIVE_INVOICE_STATUSES }, invoiceDate: { gte: mStart, lte: mEndInclusive }, hospitalId: { not: null } },
        _sum: { netTotal: true },
        orderBy: { _sum: { netTotal: 'desc' } },
        take: 1,
      }),
      // Top reference by commission paid (this month)
      (async () => {
        const cat = await prisma.expenseCategory.findUnique({ where: { slug: 'reference_commission' } });
        if (!cat) return [];
        return prisma.expense.groupBy({
          by: ['referenceId'],
          where: { categoryId: cat.id, date: { gte: mStart, lte: mEndInclusive }, referenceId: { not: null } },
          _sum: { amount: true },
          orderBy: { _sum: { amount: 'desc' } },
          take: 1,
        });
      })(),
      prisma.cashBankEntry.aggregate({
        where: { direction: 'in', date: { gte: mStart, lte: mEndInclusive } },
        _sum: { amount: true },
      }),
      prisma.invoice.aggregate({
        where: { status: { in: ['issued', 'partially_paid'] } },
        _sum: { amountPending: true },
      }),
      // General/contra/ledger journal entries' net effect on cash & bank.
      getJournalNetByAccount(prisma),
      // Payables = Σ net payable on all expense bills (see payableOf) minus
      // the payments recorded against them. Allocations are capped at the
      // pending amount, so netting in aggregate matches the per-bill sum.
      prisma.expense.aggregate({
        _sum: { amount: true, discount: true, gstAmount: true, roundOff: true, tdsAmount: true },
      }),
      prisma.cashBankEntry.groupBy({
        by: ['direction'],
        where: { expenseId: { not: null } },
        _sum: { amount: true },
      }),
    ]);

    const sales = monthInvoices.reduce((a, i) => a + (i.netTotal || 0), 0);
    const expense = monthExpenses.reduce((a, e) => a + (e.amount || 0), 0);
    const profit = sales - expense;

    const eb = expenseBillAgg._sum;
    const expenseBillTotal = (eb.amount || 0) - (eb.discount || 0) + (eb.gstAmount || 0) + (eb.roundOff || 0) - (eb.tdsAmount || 0);
    const expensePaidTotal = expensePaidAgg.reduce(
      (s, r) => s + (r.direction === 'in' ? -1 : 1) * (r._sum.amount || 0), 0);

    // Record lists behind the Sales / Expenses tiles — power the dashboard's
    // click-through breakdown. Capped so the payload stays small.
    const salesList = monthInvoices
      .map((i) => ({ label: i.hospital?.name || i.partyName || 'Invoice', date: i.invoiceDate, amount: round2(i.netTotal || 0) }))
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 50);
    const expenseList = monthExpenses
      .map((e) => ({ label: e.category?.label || 'Expense', date: e.date, amount: round2(e.amount || 0) }))
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 50);

    const cashByMode = { cash: 0, bank: 0, upi: 0 };
    for (const row of cashAgg) {
      const sign = row.direction === 'in' ? 1 : -1;
      cashByMode[row.mode] = (cashByMode[row.mode] || 0) + sign * (row._sum.amount || 0);
    }
    for (const row of contraTo) if (row.toMode) cashByMode[row.toMode] += row._sum.amount || 0;
    for (const row of contraFrom) if (row.fromMode) cashByMode[row.fromMode] -= row._sum.amount || 0;
    // Fold journal (general/contra/ledger) entries into cash/bank so this Total
    // matches the Cash/Bank page: Total = income − expenses − general entries.
    cashByMode.cash += jnet.get(journalKey('cash', null)) || 0;
    for (const [key, val] of jnet) if (key.startsWith('bank:')) cashByMode.bank += val;
    const cashTotal = cashByMode.cash + cashByMode.bank + cashByMode.upi;

    let topHospital = null;
    if (topHospitalRow.length) {
      const h = await prisma.hospital.findUnique({ where: { id: topHospitalRow[0].hospitalId }, select: { id: true, name: true } });
      topHospital = h ? { id: h.id, name: h.name, value: round2(topHospitalRow[0]._sum.netTotal || 0) } : null;
    }
    let topReference = null;
    if (topRefCommissionRow.length) {
      const r = await prisma.reference.findUnique({ where: { id: topRefCommissionRow[0].referenceId }, select: { id: true, name: true } });
      topReference = r ? { id: r.id, name: r.name, value: round2(topRefCommissionRow[0]._sum.amount || 0) } : null;
    }

    res.json({
      filters: { month: monthKey(mStart), monthLabel: monthLabel(mStart) },
      thisMonth: {
        sales: round2(sales),
        expense: round2(expense),
        profit: round2(profit),
        invoiceCount: monthInvoices.length,
        expenseCount: monthExpenses.length,
        salesList,
        expenseList,
      },
      cashBank: {
        cash: round2(cashByMode.cash),
        bank: round2(cashByMode.bank),
        upi:  round2(cashByMode.upi),
        total: round2(cashTotal),
        paymentsReceivedThisMonth: round2(paidThisMonthAgg._sum.amount || 0),
      },
      receivables: {
        outstandingTotal: round2(pendingTotalAgg._sum.amountPending || 0),
      },
      payables: {
        outstandingTotal: round2(Math.max(0, expenseBillTotal - expensePaidTotal)),
      },
      topHospital,
      topReference,
    });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};
