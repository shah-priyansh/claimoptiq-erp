const PDFDocument = require('pdfkit');
const QRCode = require('qrcode');
const https = require('https');
const http = require('http');
const fs = require('fs');
const path = require('path');
const amountInWords = require('./amountInWords');
const { round2 } = require('./money');
const { parseSelected, resolveColumns } = require('./invoiceSummaryFields');

const UPLOADS_DIR = path.join(__dirname, '..', 'uploads');

// Tailwind primary palette (matches frontend theme)
const COLORS = {
  primary500: '#2563eb',
  primary600: '#1d4ed8',
  primary50:  '#eff6ff',
  primary100: '#dbeafe',
  ink:        '#111827',
  body:       '#374151',
  muted:      '#6b7280',
  faint:      '#9ca3af',
  border:     '#e5e7eb',
  alt:        '#f9fafb',
  red:        '#dc2626',
  green:      '#16a34a',
};

const formatINR = (n) => {
  const v = round2(Number(n) || 0);
  const sign = v < 0 ? '- ' : '';
  return sign + 'Rs. ' + Math.abs(v).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
};

const formatDate = (d) => {
  if (!d) return '-';
  const dt = new Date(d);
  return dt.toLocaleDateString('en-IN', { day: '2-digit', month: '2-digit', year: 'numeric' }).replace(/\//g, '-');
};

const fetchBuffer = (url) =>
  new Promise((resolve) => {
    if (!url || typeof url !== 'string') return resolve(null);
    if (url.startsWith('/uploads/')) {
      const filename = path.basename(url);
      const abs = path.join(UPLOADS_DIR, filename);
      fs.readFile(abs, (err, data) => resolve(err ? null : data));
      return;
    }
    const lib = url.startsWith('https') ? https : http;
    const req = lib.get(url, (res) => {
      if (res.statusCode !== 200) { res.resume(); return resolve(null); }
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve(Buffer.concat(chunks)));
      res.on('error', () => resolve(null));
    });
    req.on('error', () => resolve(null));
    req.setTimeout(2500, () => { req.destroy(); resolve(null); });
  });

// "TPA Desk — RAJESH PATEL (CCN 0001)" → "TPA Desk"
// Tolerant of em-dash and ascii hyphen with surrounding spaces.
const baseServiceName = (description, fallback) => {
  if (!description) return fallback;
  const parts = description.split(/\s+[—-]\s+/);
  return (parts[0] || description).trim() || fallback;
};

const renderInvoicePdf = async (invoice, hospital, template = {}, opts = {}) => {
  const { claimsById = new Map() } = opts;
  const upiId = template.invoice_upi_id || '';
  const upiPayload = upiId
    ? `upi://pay?pa=${encodeURIComponent(upiId)}&pn=${encodeURIComponent(template.invoice_company_name || '')}&am=${round2(invoice.amountPending || invoice.grandTotal || 0)}&cu=INR`
    : null;
  const [logoBuf, qrDataUrl] = await Promise.all([
    template.invoice_logo_url ? fetchBuffer(template.invoice_logo_url) : Promise.resolve(null),
    upiPayload ? QRCode.toDataURL(upiPayload, { margin: 0, width: 110 }) : Promise.resolve(null),
  ]);

  return new Promise((resolve, reject) => {
    try {
      const doc = new PDFDocument({ size: 'A4', margin: 0 });
      const chunks = [];
      doc.on('data', (c) => chunks.push(c));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      const W = doc.page.width;       // 595
      const H = doc.page.height;      // 842
      const PAD = 32;
      const RIGHT = W - PAD;
      let y = PAD;

      // ===== Top accent bar =====
      doc.rect(0, 0, W, 5).fill(COLORS.primary600);

      // ===== Header: logo + company info on left, invoice meta on right =====
      y = 36;
      const logoBoxX = PAD;
      const logoBoxY = y;
      const logoBoxW = 80;
      const logoBoxH = 80;
      if (logoBuf) {
        try {
          doc.image(logoBuf, logoBoxX, logoBoxY, { fit: [logoBoxW, logoBoxH], align: 'center', valign: 'center' });
        } catch { /* ignore */ }
      } else {
        // Fallback monogram pill
        doc.roundedRect(logoBoxX, logoBoxY, logoBoxW, logoBoxH, 8).fillAndStroke(COLORS.primary500, COLORS.primary500);
        const initials = (template.invoice_company_name || 'FCC')
          .split(/\s+/).map((w) => w[0]).join('').slice(0, 3).toUpperCase();
        doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(26)
          .text(initials, logoBoxX, logoBoxY + 26, { width: logoBoxW, align: 'center' });
      }

      // Company info next to the logo
      const companyX = logoBoxX + logoBoxW + 18;
      const companyW = (W / 2) - companyX + 30;
      doc.fillColor(COLORS.ink).font('Helvetica-Bold').fontSize(14)
        .text(template.invoice_company_name || 'Company', companyX, logoBoxY + 4, { width: companyW });
      doc.fillColor(COLORS.muted).font('Helvetica').fontSize(8.5);
      let cy = doc.y + 6;
      const addrLines = [
        template.invoice_company_address,
        template.invoice_company_phone ? `Phone: ${template.invoice_company_phone}` : '',
        template.invoice_company_email,
        template.invoice_company_website,
      ].filter(Boolean);
      addrLines.forEach((line) => {
        doc.text(line, companyX, cy, { width: companyW });
        cy = doc.y + 2;
      });

      // ===== TAX INVOICE block on the right =====
      const tiX = W / 2 + 40;
      const tiW = RIGHT - tiX;
      doc.fillColor(COLORS.primary600).font('Helvetica-Bold').fontSize(26)
        .text('TAX INVOICE', tiX, logoBoxY - 4, { width: tiW, align: 'right' });

      const invoiceMeta = [
        ['Invoice No.', invoice.invoiceNumber || `Draft-${(invoice.id || '').slice(0, 8)}`],
        ['Date', formatDate(invoice.invoiceDate || invoice.issuedAt || invoice.createdAt)],
        ['Due', invoice.dueDate ? formatDate(invoice.dueDate) : null],
      ].filter(([, v]) => v);
      let metaY = logoBoxY + 36;
      const metaRowH = 14;
      invoiceMeta.forEach(([label, value]) => {
        doc.fillColor(COLORS.muted).font('Helvetica').fontSize(8.5)
          .text(label, tiX, metaY + 1, { width: tiW / 2 - 6, align: 'right' });
        doc.fillColor(COLORS.ink).font('Helvetica-Bold').fontSize(10)
          .text(value, tiX + tiW / 2 - 6, metaY, { width: tiW / 2 + 6, align: 'right' });
        metaY += metaRowH;
      });

      y = Math.max(logoBoxY + logoBoxH, metaY) + 22;

      // ===== Bill To card =====
      // For direct-patient invoices the linked "hospital" is the referring
      // hospital, not the billing recipient — bill the patient. If the invoice
      // groups multiple direct-patient claims under one reference hospital,
      // collapse to "Multiple patients (Ref: <Hospital>)".
      // `hospital` is null for imported party / direct-patient bills that have no
      // hospital — bill the party name stored on the invoice.
      // Bill the hospital's legal/bank name when set (brand name differs from
      // the bank account's legal entity); fall back to the brand name, then the
      // imported party name. See Hospital.invoiceName.
      let billName = hospital?.invoiceName || hospital?.name || invoice.partyName || '-';
      let billAddrPieces = [
        hospital?.address,
        [hospital?.city, hospital?.state, hospital?.pincode].filter(Boolean).join(', '),
        hospital?.phone ? `Phone: ${hospital.phone}` : '',
      ].filter(Boolean);
      if (invoice.isDirectPatient) {
        // Prefer claims referenced by line items (issued invoices carry
        // claimId on each line). Fall back to every claim in the passed map
        // — preview payloads don't set per-line claimId, so this is the only
        // signal we have.
        let patientClaims = (invoice.lineItems || [])
          .filter((l) => l.lineType === 'claim_tpa_desk' && l.claimId)
          .map((l) => claimsById.get(l.claimId))
          .filter(Boolean);
        if (!patientClaims.length && claimsById && claimsById.size) {
          patientClaims = [...claimsById.values()];
        }
        const uniqPatients = [...new Map(patientClaims.map((c) => [c.patientName || c.id, c])).values()];
        if (uniqPatients.length === 1) {
          const p = uniqPatients[0];
          billName = p.patientName || 'Direct Patient';
          billAddrPieces = [
            p.patientAddress,
            p.patientMobile ? `Phone: ${p.patientMobile}` : '',
            hospital?.name ? `Referred by: ${hospital.name}` : '',
          ].filter(Boolean);
        } else if (uniqPatients.length > 1) {
          billName = `Direct Patients (${uniqPatients.length})`;
          billAddrPieces = [
            hospital?.name ? `Referred by: ${hospital.name}` : '',
          ].filter(Boolean);
        }
      }

      const cardPad = 16;
      const billCardW = W - 2 * PAD;
      const billContentW = billCardW - 2 * cardPad;

      // Pre-measure the content so the card hugs it instead of leaving dead space.
      const nameH = doc.font('Helvetica-Bold').fontSize(13)
        .heightOfString(billName, { width: billContentW });
      doc.font('Helvetica').fontSize(8.5);
      const addrH = billAddrPieces.reduce(
        (acc, line) => acc + doc.heightOfString(line, { width: billContentW }) + 2,
        0,
      );
      // 8 (BILL TO label) + 3 gap + nameH + 4 gap + addrH + cardPad top/bottom
      const billH = Math.max(72, cardPad + 8 + 3 + nameH + 4 + addrH + cardPad);

      doc.lineWidth(1).strokeColor(COLORS.border);
      doc.roundedRect(PAD, y, billCardW, billH, 6).fillAndStroke(COLORS.alt, COLORS.border);

      doc.fillColor(COLORS.faint).font('Helvetica-Bold').fontSize(8)
        .text('BILL TO', PAD + cardPad, y + cardPad - 2, { characterSpacing: 1 });
      doc.fillColor(COLORS.ink).font('Helvetica-Bold').fontSize(13)
        .text(billName, PAD + cardPad, y + cardPad + 11, { width: billContentW });

      doc.fillColor(COLORS.muted).font('Helvetica').fontSize(8.5);
      let bly = doc.y + 4;
      billAddrPieces.forEach((line) => {
        doc.text(line, PAD + cardPad, bly, { width: billContentW });
        bly = doc.y + 2;
      });

      y += billH + 20;

      // ===== Line items table =====
      // Cleaner: no full blue header — instead a thin underline + light alt rows.
      // Rate/Amount widened to comfortably fit "Rs. 99,99,999.00" (up to lakhs)
      // at fontSize 9.5 Helvetica-Bold without wrapping onto a second line.
      const tableCols = [
        { key: 'sr',    label: '#',          x: PAD,       w: 26,  align: 'center' },
        { key: 'name',  label: 'Description', x: PAD + 26,  w: 240, align: 'left'  },
        { key: 'qty',   label: 'Qty',        x: PAD + 266, w: 40,  align: 'right' },
        { key: 'rate',  label: 'Rate',       x: PAD + 306, w: 110, align: 'right' },
        { key: 'amt',   label: 'Amount',     x: PAD + 416, w: RIGHT - (PAD + 416), align: 'right' },
      ];

      const thH = 26;
      doc.rect(PAD, y, W - 2 * PAD, thH).fill(COLORS.primary50);
      doc.fillColor(COLORS.primary600).font('Helvetica-Bold').fontSize(9);
      tableCols.forEach((c) => doc.text(c.label.toUpperCase(), c.x + 6, y + 9, { width: c.w - 12, align: c.align, characterSpacing: 0.5 }));
      y += thH;
      doc.lineWidth(0.5).strokeColor(COLORS.border)
        .moveTo(PAD, y).lineTo(RIGHT, y).stroke();

      // Group claim_tpa_desk + service_percentage by service so big imports stay compact.
      const allLines = invoice.lineItems || [];
      const groupableTypes = new Set(['claim_tpa_desk', 'service_percentage']);
      const buckets = new Map();
      const standalone = [];
      for (const line of allLines) {
        if (!groupableTypes.has(line.lineType)) {
          standalone.push(line);
          continue;
        }
        const key = line.billingServiceNameId || line.lineType;
        const label = baseServiceName(line.description, line.lineType.replace('_', ' '));
        const cur = buckets.get(key) || { name: label, count: 0, amount: 0 };
        cur.count += 1;
        cur.amount += Number(line.amount) || 0;
        buckets.set(key, cur);
      }

      const bodyRows = [
        ...Array.from(buckets.values()).map((b) => ({
          name: b.count > 1 ? `${b.name} (${b.count} claims)` : b.name,
          qty:  String(b.count),
          rate: formatINR(b.amount / Math.max(b.count, 1)),
          amount: b.amount,
        })),
        ...standalone.map((line) => ({
          name: line.description,
          qty:  '1',
          rate: formatINR(line.amount),
          amount: Number(line.amount) || 0,
        })),
      ];

      // Row height was previously a hard-coded 26pt — long descriptions
      // ("HOSPITAL DOCUMENTS PROCESS CHARGES — One-time" etc.) wrap to a
      // second line and got clipped by the next row's zebra band. Now each
      // row measures the wrapped height of the Description column (the only
      // wrap-prone column at these widths) and sizes itself to fit, with
      // 9pt top + 9pt bottom padding.
      const ROW_MIN_H = 26;
      const ROW_V_PAD = 18;
      const nameCol = tableCols.find((c) => c.key === 'name');
      let srNo = 1;
      bodyRows.forEach((row, i) => {
        // Measure Description at the same bold 9.5pt Helvetica it's rendered
        // in so the wrap points match exactly.
        doc.font('Helvetica-Bold').fontSize(9.5);
        const nameH = doc.heightOfString(String(row.name || ''), {
          width: nameCol.w - 12,
          align: nameCol.align,
        });
        const rowH = Math.max(ROW_MIN_H, nameH + ROW_V_PAD);

        if (y + rowH > 700) { doc.addPage(); y = PAD; }
        if (i % 2 === 1) {
          doc.rect(PAD, y, W - 2 * PAD, rowH).fill(COLORS.alt);
        }
        const data = {
          sr:   String(srNo++),
          name: row.name,
          qty:  row.qty,
          rate: row.rate,
          amt:  formatINR(row.amount),
        };
        tableCols.forEach((c) => {
          const isAmt = c.key === 'amt';
          const isName = c.key === 'name';
          doc.fillColor(COLORS.ink)
            .font(isName || isAmt ? 'Helvetica-Bold' : 'Helvetica')
            .fontSize(9.5)
            .text(data[c.key], c.x + 6, y + 9, { width: c.w - 12, align: c.align });
        });
        y += rowH;
      });

      // Subtotal line (just gross above the totals card)
      doc.lineWidth(0.5).strokeColor(COLORS.border)
        .moveTo(PAD, y).lineTo(RIGHT, y).stroke();
      y += 22;

      // ===== Two columns: left = words/terms/bank ; right = totals card =====
      const colsBottomW = (W - 2 * PAD - 14) / 2;
      const leftStart = y;
      const rightColXBottom = PAD + colsBottomW + 14;

      // Compute the totals numbers up-front so the left-column "Amount in
      // Words" card can show the Balance Payable (what the customer actually
      // owes) instead of the Sub Total.
      const gross = Number(invoice.gross) || 0;
      const discount = Number(invoice.discount) || 0;
      const tdsAmt = Number(invoice.tdsAmount) || 0;
      const gstAmt = Number(invoice.gstAmount) || 0;
      // When taxInclusive, `gross` already includes GST — the taxable base is
      // (gross - discount) minus the GST backed out of it, not the full
      // (gross - discount) itself (that would double-count GST below).
      const taxable = invoice.taxInclusive
        ? Math.max(0, gross - discount - gstAmt)
        : Math.max(0, gross - discount);
      const netTotal = Number(invoice.netTotal) || (taxable + gstAmt - tdsAmt);
      const amountPaid = Number(invoice.amountPaid) || 0;
      const roundOff = Number(invoice.roundOff) || 0;
      // Earlier unpaid bills of the hospital, supplied by the caller so the
      // Balance Payable is the running total owed up to this bill.
      const previousBalance = opts.previousPending != null
        ? Number(opts.previousPending) || 0
        : Number(invoice.previousBalance) || 0;
      const currentBalance = netTotal + roundOff - amountPaid + previousBalance;

      // ----- LEFT column (top): Amount-in-words card → Terms card -----
      let leftY = leftStart;

      // Amount in words — primary-accented card with a left stripe. Shows the
      // Balance Payable so the printed words match the final amount the
      // hospital needs to remit.
      const wordsText = amountInWords(currentBalance);
      const wordsTextW = colsBottomW - 22;
      const wordsTextH = doc.font('Helvetica-Bold').fontSize(11)
        .heightOfString(wordsText, { width: wordsTextW });
      const wordsCardH = Math.max(48, 14 + wordsTextH + 12);
      doc.roundedRect(PAD, leftY, colsBottomW, wordsCardH, 8)
        .fillAndStroke(COLORS.primary50, COLORS.primary100);
      doc.rect(PAD, leftY, 3, wordsCardH).fill(COLORS.primary600);
      doc.fillColor(COLORS.primary600).font('Helvetica-Bold').fontSize(7)
        .text('BALANCE PAYABLE IN WORDS', PAD + 12, leftY + 8,
          { width: wordsTextW, characterSpacing: 1 });
      doc.fillColor(COLORS.ink).font('Helvetica-Bold').fontSize(11)
        .text(wordsText, PAD + 12, leftY + 20, { width: wordsTextW });
      leftY += wordsCardH + 12;

      // Terms — soft card with primary section header
      if (template.invoice_terms) {
        const termsLines = template.invoice_terms.split('\n').filter((s) => s.trim());
        doc.font('Helvetica').fontSize(8.5);
        const termTextW = colsBottomW - 24;
        const termsBodyH = termsLines.reduce(
          (acc, line) => acc + doc.heightOfString(`•  ${line.trim()}`, { width: termTextW, lineGap: 3 }) + 4,
          0,
        );
        const termsCardH = 22 + termsBodyH + 8;
        doc.roundedRect(PAD, leftY, colsBottomW, termsCardH, 8)
          .fillAndStroke(COLORS.alt, COLORS.border);
        doc.fillColor(COLORS.primary600).font('Helvetica-Bold').fontSize(7)
          .text('TERMS & CONDITIONS', PAD + 12, leftY + 8,
            { width: termTextW, characterSpacing: 1 });
        let termY = leftY + 22;
        doc.font('Helvetica').fontSize(8.5).fillColor(COLORS.body);
        termsLines.forEach((line) => {
          doc.text(`•  ${line.trim()}`, PAD + 12, termY, { width: termTextW, lineGap: 3 });
          termY = doc.y + 4;
        });
        leftY += termsCardH;
      }

      // ----- RIGHT column: totals card -----
      const totalsCardX = rightColXBottom;
      const totalsCardW = colsBottomW;
      const totalsStartY = leftStart;
      let rightY = totalsStartY;

      // Row engine. Each row paints its own background (zebra / band) so the
      // card reads as a single composed block. Band height is computed from
      // the measured label height so labels that wrap ("Invoice Value
      // (Including GST)" in narrow cards) expand the row instead of colliding
      // with the row above/below.
      const ROW_H = 22;
      const BAND_H = 28;
      const drawRow = (label, value, opts = {}) => {
        const { bold, valueColor, faint, band } = opts;
        const labelW = totalsCardW / 2;
        const valueW = totalsCardW / 2 - 14;
        // Measure at the same font we'll render with so wrap points match.
        doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(band ? 10.5 : 9);
        const labelH = doc.heightOfString(label, { width: labelW });
        const baseH = band ? BAND_H : ROW_H;
        const h = Math.max(baseH, labelH + (band ? 14 : 12));

        if (band) {
          doc.rect(totalsCardX, rightY, totalsCardW, h).fill(band);
        }
        const labelY = rightY + (h - labelH) / 2;
        // Value stays on one line (numbers never wrap at these widths), so it
        // gets its own single-line vertical centering.
        const valueLineH = band ? 12 : 10;
        const valueY = rightY + (h - valueLineH) / 2;

        doc.font(bold ? 'Helvetica-Bold' : 'Helvetica')
          .fontSize(band ? 10.5 : 9)
          .fillColor(faint ? COLORS.muted : COLORS.ink)
          .text(label, totalsCardX + 14, labelY, { width: labelW, align: 'left' });
        doc.font(bold ? 'Helvetica-Bold' : 'Helvetica')
          .fontSize(band ? 11 : 9)
          .fillColor(valueColor || COLORS.ink)
          .text(value, totalsCardX + totalsCardW / 2, valueY, { width: valueW, align: 'right', lineBreak: false });
        rightY += h;
      };
      const drawDivider = () => {
        doc.lineWidth(0.5).strokeColor(COLORS.border)
          .moveTo(totalsCardX + 14, rightY).lineTo(totalsCardX + totalsCardW - 14, rightY).stroke();
      };

      // Flow (values that resolve to zero are omitted, per the request):
      //   Sub Total
      //   Discount              (only if > 0)
      //   GST (X%)              (only if > 0)
      //   Invoice Value (Including GST)   ← highlighted band, only if GST > 0
      //   TDS @ X%              (only if > 0)
      //   Round Off             (only if != 0)
      //   Net Payable Amount    ← highlighted band, always
      //   Received              (only if > 0)
      //   Previous Balance      (only if > 0)
      //   Balance Payable       ← highlighted band, always (red if owed, green if credit)
      const invoiceValueWithGst = taxable + gstAmt;
      const netPayable = netTotal + roundOff;

      drawRow('Sub Total', formatINR(gross), { faint: true });
      if (discount) {
        drawRow('Discount', `- ${formatINR(discount)}`, { faint: true, valueColor: COLORS.green });
      }
      if (gstAmt) {
        drawRow(`GST (${invoice.gstRate}%)`, formatINR(gstAmt), { faint: true });
        drawRow('Invoice Value (Including GST)', formatINR(invoiceValueWithGst),
          { bold: true, band: COLORS.primary50, valueColor: COLORS.primary600 });
      }
      if (tdsAmt) {
        const section = invoice.tdsSection ? ` (${invoice.tdsSection})` : '';
        drawRow(`TDS @ ${invoice.tdsRate}%${section}`, `- ${formatINR(tdsAmt)}`, { faint: true, valueColor: COLORS.red });
      }
      if (roundOff) drawRow('Round Off', formatINR(roundOff), { faint: true });

      drawRow('Net Payable Amount', formatINR(netPayable),
        { bold: true, band: COLORS.primary50, valueColor: COLORS.primary600 });

      // Payment-status section: only rendered when there's actually something
      // to show. A divider precedes it so the payable block visually detaches
      // from the charges above.
      if (amountPaid || previousBalance) {
        drawDivider();
        if (amountPaid) drawRow('Received', formatINR(amountPaid), { faint: true, valueColor: COLORS.green });
        if (previousBalance) drawRow('Previous Balance', formatINR(previousBalance), { faint: true });
      }

      const balanceBg = currentBalance > 0 ? '#fef2f2' : '#f0fdf4'; // soft red / green
      const balanceFg = currentBalance > 0 ? COLORS.red : COLORS.green;
      drawRow('Balance Payable', formatINR(currentBalance), { bold: true, band: balanceBg, valueColor: balanceFg });

      // Frame the totals card after we know its height (drawn on top so the
      // bands stay clipped to the rounded corners visually).
      doc.lineWidth(1).strokeColor(COLORS.border)
        .roundedRect(totalsCardX, totalsStartY, totalsCardW, rightY - totalsStartY, 8).stroke();

      // ===== Bottom block: Bank Details (left) + Signatory (right) =====
      // Flows naturally just below the taller of {terms, totals card} with a
      // small clearance, but is clamped so it never crashes into the footer.
      const footerY = H - 24;
      const footerRuleY = footerY - 8;
      const bankCardH = 118;
      // Comfortable clearance below the taller of {terms, totals} so the
      // "BANK DETAILS" label has breathing room above the card.
      const bottomBlockTop = Math.min(
        Math.max(leftY, rightY) + 30,
        footerRuleY - 12 - bankCardH,
      );

      // Section label header above the card (left)
      doc.fillColor(COLORS.primary600).font('Helvetica-Bold').fontSize(8)
        .text('BANK DETAILS', PAD, bottomBlockTop - 14, { characterSpacing: 1 });

      doc.lineWidth(1).strokeColor(COLORS.border);
      doc.roundedRect(PAD, bottomBlockTop, colsBottomW, bankCardH, 8)
        .fillAndStroke(COLORS.alt, COLORS.border);

      // QR panel — white left strip with a "SCAN TO PAY" header and a UPI
      // wallet caption underneath. Slightly tighter than before so the bank
      // text area gets more room (avoids HOLDER name wrapping).
      const qrSize = 78;
      const qrPanelW = qrSize + 16;
      const qrPanelX = PAD;
      doc.roundedRect(qrPanelX, bottomBlockTop, qrPanelW, bankCardH, 8).fill('#ffffff');
      doc.lineWidth(1).strokeColor(COLORS.border)
        .roundedRect(PAD, bottomBlockTop, colsBottomW, bankCardH, 8).stroke();
      doc.lineWidth(0.5).strokeColor(COLORS.border)
        .moveTo(qrPanelX + qrPanelW, bottomBlockTop + 6)
        .lineTo(qrPanelX + qrPanelW, bottomBlockTop + bankCardH - 6).stroke();

      doc.fillColor(COLORS.primary600).font('Helvetica-Bold').fontSize(7)
        .text('SCAN TO PAY', qrPanelX, bottomBlockTop + 8, { width: qrPanelW, align: 'center', characterSpacing: 1 });

      const qrX = qrPanelX + (qrPanelW - qrSize) / 2;
      const qrY = bottomBlockTop + 20;
      if (qrDataUrl) {
        const base64 = qrDataUrl.split(',')[1];
        try { doc.image(Buffer.from(base64, 'base64'), qrX, qrY, { width: qrSize, height: qrSize }); }
        catch { /* skip */ }
      } else {
        doc.lineWidth(0.5).strokeColor(COLORS.border)
          .roundedRect(qrX, qrY, qrSize, qrSize, 4).stroke();
        doc.font('Helvetica-Oblique').fontSize(7).fillColor(COLORS.faint)
          .text('UPI not\nconfigured', qrX, qrY + 28, { width: qrSize, align: 'center' });
      }
      doc.fillColor(COLORS.faint).font('Helvetica').fontSize(6)
        .text('UPI · GPay · PhonePe', qrPanelX, bottomBlockTop + bankCardH - 10,
          { width: qrPanelW, align: 'center', characterSpacing: 0.3 });

      // Bank fields on the right side of the card — wider gutter so the
      // holder/IFSC values stay on one line.
      const bankTextX = qrPanelX + qrPanelW + 12;
      const bankTextW = PAD + colsBottomW - bankTextX - 10;
      const bankLines = [
        ['BANK',     template.invoice_bank_name],
        ['A/C NO.',  template.invoice_bank_account_no],
        ['IFSC',     template.invoice_bank_ifsc],
        ['HOLDER',   template.invoice_bank_account_holder],
      ].filter(([, v]) => v);
      const bankFieldH = 21;
      const bankBlockH = bankLines.length * bankFieldH;
      let bankRowY = bottomBlockTop + (bankCardH - bankBlockH) / 2;
      bankLines.forEach(([label, val]) => {
        doc.font('Helvetica').fontSize(6.5).fillColor(COLORS.faint)
          .text(label, bankTextX, bankRowY, { width: bankTextW, characterSpacing: 0.8 });
        doc.font('Helvetica-Bold').fontSize(9).fillColor(COLORS.ink)
          .text(val, bankTextX, bankRowY + 9, { width: bankTextW, lineBreak: false, ellipsis: true });
        bankRowY += bankFieldH;
      });

      // ----- Signatory block (right column, same baseline as bank card) -----
      // Subtle dotted box around the signing area so it doesn't read as
      // accidental whitespace.
      const sigW = totalsCardW;
      const sigX = totalsCardX;
      doc.lineWidth(0.6).strokeColor(COLORS.border).dash(2, { space: 3 })
        .roundedRect(sigX, bottomBlockTop, sigW, bankCardH, 8).stroke();
      doc.undash();
      doc.fillColor(COLORS.muted).font('Helvetica').fontSize(9)
        .text(`for ${template.invoice_company_name || 'Company'}`, sigX + 10, bottomBlockTop + 8,
          { width: sigW - 20, align: 'center' });
      const sigLineY = bottomBlockTop + bankCardH - 22;
      doc.lineWidth(0.8).strokeColor(COLORS.faint)
        .moveTo(sigX + 24, sigLineY).lineTo(sigX + sigW - 24, sigLineY).stroke();
      doc.fillColor(COLORS.ink).font('Helvetica-Bold').fontSize(10)
        .text('Authorized Signatory', sigX + 10, sigLineY + 4, { width: sigW - 20, align: 'center' });

      // ===== Footer =====
      doc.lineWidth(0.5).strokeColor(COLORS.border)
        .moveTo(PAD, footerY - 8).lineTo(RIGHT, footerY - 8).stroke();
      doc.fillColor(COLORS.faint).font('Helvetica-Oblique').fontSize(7.5)
        .text(
          'This is a computer-generated invoice. No signature required when issued through the FCC ERP.',
          PAD, footerY - 4, { width: W - 2 * PAD, align: 'center' },
        );

      // ===== Page 2: Claims Summary (portrait, so it prints upright on A4 —
      // a landscape page came out rotated when printed / saved via a printer) =====
      const claimLines = (invoice.lineItems || []).filter((l) => l.lineType === 'claim_tpa_desk' && l.claimId);
      if (claimLines.length) {
        // Columns are operator-configurable via Settings → invoice_summary_columns.
        const selectedKeys = parseSelected(template.invoice_summary_columns);
        const pickedFields = resolveColumns(selectedKeys);
        // Preserve operator ordering.
        const orderedFields = selectedKeys
          .map((k) => pickedFields.find((f) => f.key === k))
          .filter(Boolean);
        const safeFields = orderedFields.length
          ? orderedFields
          : resolveColumns(['patientName', 'doctorName', 'insuranceCompany', 'ccnNo', 'tpa', 'dateOfDischarge', 'finalApprovalDate', 'tpaFee']);

        // Portrait A4 → 595 × 842.
        doc.addPage({ size: 'A4', margin: 0 });
        const LW = doc.page.width;
        const LH = doc.page.height;
        const LPAD = 28;
        const LRIGHT = LW - LPAD;

        const tableX = LPAD;
        const tableW = LW - 2 * LPAD;
        const srW = 26;
        const remainingW = tableW - srW;
        const totalFlex = safeFields.reduce((s, f) => s + (Number(f.flex) || 1), 0) || 1;

        // Amount and date/month columns hold single-line values that read badly
        // when wrapped or shrunk, so they get a minimum width that fits their
        // widest value; the text columns share what's left by flex. If even
        // that can't fit (very many columns), fall back to plain flex widths.
        const fieldWidths = (() => {
          const isFixed = (f) => f.isAmount || f.align === 'center';
          const minW = {};
          safeFields.forEach((f) => {
            if (!isFixed(f)) return;
            let widest = 0;
            claimLines.forEach((line) => {
              const claim = claimsById.get(line.claimId);
              let text;
              if (f.key === 'tpaFee') text = formatINR(line.amount);
              else if (claim && typeof f.get === 'function') {
                const raw = f.get(claim);
                text = f.isAmount ? formatINR(Number(raw) || 0) : String(raw ?? '-');
              } else text = '-';
              doc.font(f.key === 'tpaFee' ? 'Helvetica-Bold' : 'Helvetica').fontSize(7.5);
              widest = Math.max(widest, doc.widthOfString(text));
            });
            minW[f.key] = Math.ceil(widest) + 10;
          });
          const fixedTotal = Object.values(minW).reduce((a, b) => a + b, 0);
          const flexFields = safeFields.filter((f) => !isFixed(f));
          const flexSum = flexFields.reduce((a, f) => a + (Number(f.flex) || 1), 0) || 1;
          const left = remainingW - fixedTotal;
          if (left < flexFields.length * 50) {
            return safeFields.map((f) => Math.floor((remainingW * (Number(f.flex) || 1)) / totalFlex));
          }
          return safeFields.map((f) => (isFixed(f) ? minW[f.key] : Math.floor((left * (Number(f.flex) || 1)) / flexSum)));
        })();

        const buildCols = (xStart) => {
          const cols = [{ key: '__sr', label: '#', x: xStart, w: srW, align: 'center', isAmount: false }];
          let cx = xStart + srW;
          safeFields.forEach((f, idx) => {
            const w = fieldWidths[idx];
            cols.push({ key: f.key, label: f.label, x: cx, w, align: f.align || 'left', isAmount: !!f.isAmount, field: f });
            cx += w;
          });
          // Stretch the final column to the right edge to absorb any rounding gap.
          const last = cols[cols.length - 1];
          last.w = (tableX + tableW) - last.x;
          // Never hand pdfkit a width it can't wrap into (it loops forever).
          cols.forEach((c) => { c.w = Math.max(c.w, 14); });
          return cols;
        };

        // Shrink font size until text fits — used for amounts in the totals
        // band so big numbers never wrap or get truncated.
        const shrinkToFit = (text, maxWidth, fontName, baseSize, minSize) => {
          let size = baseSize;
          doc.font(fontName).fontSize(size);
          while (size > minSize && doc.widthOfString(String(text)) > maxWidth) {
            size -= 0.25;
            doc.fontSize(size);
          }
          return size;
        };

        // Header band — measure wrapped header text per column so multi-word
        // labels (e.g. "FINAL APPROVAL AMOUNT") stay on screen instead of
        // being cut off with an ellipsis.
        const drawHeaderBand = (cy) => {
          const cols = buildCols(tableX);
          const headerFont = 'Helvetica-Bold';
          const headerSize = 6.5;
          let maxH = 16;
          cols.forEach((c) => {
            doc.font(headerFont).fontSize(headerSize);
            const h = doc.heightOfString(c.label.toUpperCase(), {
              width: c.w - 8,
              characterSpacing: 0.2,
              align: c.align,
            });
            if (h > maxH) maxH = h;
          });
          const bandH = Math.max(26, Math.ceil(maxH) + 10);
          doc.rect(tableX, cy, tableW, bandH).fill(COLORS.primary50);
          doc.fillColor(COLORS.primary600);
          const textY = cy + (bandH - maxH) / 2;
          cols.forEach((c) => {
            doc.font(headerFont).fontSize(headerSize)
              .text(c.label.toUpperCase(), c.x + 4, textY, {
                width: c.w - 8,
                align: c.align,
                characterSpacing: 0.2,
              });
          });
          return { cols, nextY: cy + bandH };
        };

        // Top accent
        doc.rect(0, 0, LW, 6).fill(COLORS.primary600);
        let cy = 22;

        // Header line
        doc.fillColor(COLORS.ink).font('Helvetica-Bold').fontSize(16)
          .text('Claims Summary', LPAD, cy);
        const monthLbl = invoice.month
          ? new Date(invoice.month).toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' })
          : '';
        doc.fillColor(COLORS.muted).font('Helvetica').fontSize(9)
          .text(
            `Invoice ${invoice.invoiceNumber || 'Draft'}${monthLbl ? '  ·  ' + monthLbl : ''}  ·  ${claimLines.length} claim${claimLines.length === 1 ? '' : 's'}`,
            LPAD, cy, { width: LW - 2 * LPAD, align: 'right' },
          );
        cy += 30;

        let header = drawHeaderBand(cy);
        let cols = header.cols;
        cy = header.nextY;

        const sumRowH = 20;
        const CELL_SIZE = 7.5;
        const totals = {};
        safeFields.forEach((f) => { if (f.isAmount) totals[f.key] = 0; });

        // Description fallback so rows still show patient / CCN if the underlying
        // claim record was deleted (line items keep claimId as a string but the
        // FK isn't enforced — line.description always has "TPA Desk — NAME (CCN xxx)").
        const parseDescription = (desc) => {
          if (!desc) return { patient: '', ccn: '' };
          const m = desc.match(/[—-]\s*(.+?)\s*(?:\(CCN\s*(.+?)\))?$/);
          return { patient: (m?.[1] || desc).trim(), ccn: (m?.[2] || '').trim() };
        };

        claimLines.forEach((line, i) => {
          const claim = claimsById.get(line.claimId);
          const fallback = claim ? null : parseDescription(line.description);

          // Pre-compute the rendered text + font for each cell so we can
          // measure the wrapped height before drawing the row.
          const cellData = cols.map((c) => {
            let text;
            let isAmountCell = false;
            let amountValue = 0;
            if (c.key === '__sr') {
              text = String(i + 1);
            } else if (c.key === 'tpaFee') {
              text = formatINR(line.amount);
              isAmountCell = true;
              amountValue = Number(line.amount) || 0;
            } else {
              const f = c.field;
              let raw;
              if (claim && f && typeof f.get === 'function') {
                raw = f.get(claim);
              } else if (!claim && fallback && c.key === 'patientName') {
                raw = fallback.patient || '-';
              } else if (!claim && fallback && c.key === 'ccnNo') {
                raw = fallback.ccn || '-';
              } else {
                raw = '-';
              }
              if (f && f.isAmount) {
                const num = Number(raw) || 0;
                text = formatINR(num);
                isAmountCell = true;
                amountValue = num;
              } else {
                text = (raw === '' || raw == null) ? '-' : String(raw);
              }
            }
            const bold = c.key === 'patientName' || c.key === 'tpaFee';
            const fontName = bold ? 'Helvetica-Bold' : 'Helvetica';
            return { col: c, text, fontName, isAmountCell, amountValue };
          });

          // Measure the row height — text cells wrap to as many lines as the
          // column allows; amount cells stay on a single line and shrink to
          // fit so currency never wraps awkwardly.
          let rowTextH = 11;
          cellData.forEach((cell) => {
            if (cell.isAmountCell || cell.col.key === '__sr') return;
            doc.font(cell.fontName).fontSize(CELL_SIZE);
            const h = doc.heightOfString(cell.text, {
              width: cell.col.w - 8,
              align: cell.col.align,
            });
            if (h > rowTextH) rowTextH = h;
          });
          const rowH = Math.max(sumRowH, Math.ceil(rowTextH) + 10);

          // Leave room for the bottom rule + totals band (~ 50px) before
          // page-breaking. Account for the variable row height.
          if (cy + rowH > LH - 70) {
            doc.addPage({ size: 'A4', margin: 0 });
            doc.rect(0, 0, LW, 6).fill(COLORS.primary600);
            cy = LPAD;
            header = drawHeaderBand(cy);
            cols = header.cols;
            cy = header.nextY;
          }
          if (i % 2 === 1) doc.rect(tableX, cy, tableW, rowH).fill(COLORS.alt);

          cellData.forEach((cell) => {
            const c = cell.col;
            if (cell.isAmountCell) {
              totals[c.key] = (totals[c.key] || 0) + cell.amountValue;
              const size = shrinkToFit(cell.text, c.w - 8, cell.fontName, CELL_SIZE, 5);
              doc.fillColor(COLORS.ink)
                .font(cell.fontName)
                .fontSize(size)
                .text(cell.text, c.x + 4, cy + (rowH - size) / 2, {
                  width: c.w - 8,
                  align: c.align,
                  lineBreak: false,
                });
            } else {
              doc.fillColor(COLORS.ink)
                .font(cell.fontName)
                .fontSize(CELL_SIZE)
                .text(cell.text, c.x + 4, cy + 5, {
                  width: c.w - 8,
                  align: c.align,
                });
            }
          });

          cy += rowH;
        });

        // Bottom rule
        doc.lineWidth(0.5).strokeColor(COLORS.border)
          .moveTo(tableX, cy).lineTo(tableX + tableW, cy).stroke();
        cy += 8;

        // Totals band — sums every amount column.
        if (cy > LH - 36) {
          doc.addPage({ size: 'A4', margin: 0 });
          doc.rect(0, 0, LW, 6).fill(COLORS.primary600);
          cy = LPAD;
        }
        doc.rect(tableX, cy, tableW, 28).fill(COLORS.primary600);
        doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(11)
          .text(`Total — ${claimLines.length} claim${claimLines.length === 1 ? '' : 's'}`, tableX + 12, cy + 9, { lineBreak: false });
        cols.forEach((c) => {
          if (c.isAmount && totals[c.key] != null) {
            const txt = formatINR(totals[c.key]);
            const size = shrinkToFit(txt, c.w - 8, 'Helvetica-Bold', 10.5, 7);
            doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(size)
              .text(txt, c.x + 4, cy + 9 + (10.5 - size) / 2, {
                width: c.w - 8,
                align: 'right',
                lineBreak: false,
              });
          }
        });
        // Keep LRIGHT referenced for symmetry / future use.
        void LRIGHT;
      }

      doc.end();
    } catch (e) {
      reject(e);
    }
  });
};

module.exports = renderInvoicePdf;
// Shared with renderStatementPdf so both documents look alike.
module.exports.COLORS = COLORS;
module.exports.formatINR = formatINR;
module.exports.formatDate = formatDate;
module.exports.fetchBuffer = fetchBuffer;
