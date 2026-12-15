// Renders the Hospital Final Bill as a printable A4 PDF in the IPD bill
// format (NEW IPD_Bill_Format.docx): hospital letterhead, bill / patient /
// admission / payer detail boxes, Part A summary (one row per category),
// Part B detail break-up (items grouped by category group), payment
// details, amount in words, signatures and terms.
//
// Every bill is A4. Letterhead (Hospital.letterheadFile, under uploads/):
//   PDF       — its first page, whatever its size, is fitted to A4 as the
//               background of every page.
//   PNG / JPG — a letterpad page (scan / photo, any resolution) is fitted to
//               A4 the same way; only a wide header strip (wider than tall)
//               is drawn as the top band instead.
//   With a full-page letterhead the bill keeps clear of its header / footer
//   by letterheadTopMm / letterheadBottomMm (common defaults 40 / 30 mm).
//   none      — a plain text header with the hospital's logo (if uploaded),
//               name and contacts.
// The hospital's sign & stamp image (Hospital.signStampFile) is printed above
// the Authorised Signatory line.
const fs = require('fs');
const path = require('path');
const PDFKit = require('pdfkit');
const { PDFDocument } = require('pdf-lib');
const amountInWords = require('./amountInWords');
const { round2 } = require('./money');
const { CATEGORIES, GROUPS, itemCategory } = require('./finalBillCategories');

const MM = 72 / 25.4;
const C = {
  ink: '#111827',
  body: '#374151',
  muted: '#6b7280',
  line: '#9ca3af',
  head: '#f3f4f6',
  band: '#e5e7eb',
};

const money = (n) => round2(Number(n) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// DD/MM/YYYY.
const formatDate = (d) => {
  if (!d) return '';
  const dt = new Date(d);
  if (Number.isNaN(dt.getTime())) return '';
  return dt.toLocaleDateString('en-IN', { day: '2-digit', month: '2-digit', year: 'numeric' });
};
// "YYYY-MM-DD" (payment rows) -> DD/MM/YYYY without a timezone shift.
const formatIsoDate = (s) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || '');
  return m ? `${m[3]}/${m[2]}/${m[1]}` : '';
};
const formatTime = (hhmm) => (/^([01]\d|2[0-3]):[0-5]\d$/.test(hhmm || '') ? hhmm : '');
const formatDateTime = (d, hhmm) => [formatDate(d), formatTime(hhmm)].filter(Boolean).join(' | ');

const totalDays = (admit, discharge) => {
  if (!admit || !discharge) return '';
  const days = Math.round((new Date(discharge) - new Date(admit)) / 86400000) + 1;
  return days > 0 ? String(days) : '';
};

// Opens a PNG / JPG under uploads/ for pdfkit, or null if missing / unreadable.
const openUpload = (doc, rel) => {
  if (!rel || !['.png', '.jpg', '.jpeg'].includes(path.extname(rel).toLowerCase())) return null;
  const file = path.join(__dirname, '..', 'uploads', rel);
  if (!fs.existsSync(file)) return null;
  try {
    return doc.openImage(file);
  } catch {
    return null;
  }
};
// Multiply blending: a scanned stamp's white paper drops out over the
// letterhead / lines underneath instead of printing as a white box.
const useMultiply = (doc) => {
  if (!doc._multiplyGs) {
    doc._multiplyGs = doc.ref({ Type: 'ExtGState', BM: 'Multiply' });
    doc._multiplyGs.end();
  }
  doc.page.ext_gstates.GsMultiply = doc._multiplyGs;
  doc.addContent('/GsMultiply gs');
};
// Fits `img` inside a w x h box (never upscaled past 2x), centred; returns the drawn size.
const drawFitted = (doc, img, x, top, w, h, { align = 'center', valign = 'center', multiply = false } = {}) => {
  const scale = Math.min(w / img.width, h / img.height, 2);
  const dw = img.width * scale;
  const dh = img.height * scale;
  const dx = align === 'left' ? x : x + (w - dw) / 2;
  const dy = valign === 'bottom' ? top + h - dh : top + (h - dh) / 2;
  doc.save();
  if (multiply) useMultiply(doc);
  doc.image(img, dx, dy, { width: dw, height: dh });
  doc.restore();
  return { w: dw, h: dh };
};

const PAYMENT_TYPES = { cashless: 'Cashless', cashless_anywhere: 'Cashless', reimbursement: 'Reimbursement' };

const letterheadKind = (hospital) => {
  const rel = hospital?.letterheadFile;
  if (!rel) return null;
  const file = path.join(__dirname, '..', 'uploads', rel);
  if (!fs.existsSync(file)) return null;
  const ext = path.extname(file).toLowerCase();
  if (ext === '.pdf') return { type: 'pdf', file };
  if (['.png', '.jpg', '.jpeg'].includes(ext)) return { type: 'image', file };
  return null;
};

// Lays the bill out with pdfkit. `letterhead` decides the top band / margins.
const layoutBill = (claim, bill, hospital, letterhead) => new Promise((resolve, reject) => {
  try {
    const doc = new PDFKit({ size: 'A4', margin: 0, bufferPages: true });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const W = doc.page.width;
    const H = doc.page.height;
    const PAD = 28;
    const RIGHT = W - PAD;
    const CW = W - 2 * PAD;

    // ── Top of every page: letterhead image, or (first page only) a text header ──
    let image = null;
    if (letterhead?.type === 'image') {
      try {
        image = doc.openImage(letterhead.file);
      } catch {
        image = null;
      }
    }
    // Anything but a wide header strip is a whole letterpad page.
    const fullPageImage = !!image && image.height >= image.width;
    const isPageHead = letterhead?.type === 'pdf' || fullPageImage;
    const topMargin = isPageHead ? Math.max(20, (hospital.letterheadTopMm || 0) * MM) : 24;
    const footerY = isPageHead ? H - Math.max(14, (hospital.letterheadBottomMm || 0) * MM) - 12 : H - 20;
    const LIMIT = footerY - 8;
    const logo = image || letterhead?.type === 'pdf' ? null : openUpload(doc, hospital?.logoFile);
    const signStamp = openUpload(doc, hospital?.signStampFile);

    const imageBand = () => {
      const maxW = W - 24;
      const maxH = 150;
      const scale = Math.min(maxW / image.width, maxH / image.height);
      const w = image.width * scale;
      const h = image.height * scale;
      doc.image(image, (W - w) / 2, 10, { width: w, height: h });
      return 10 + h + 8;
    };
    const textHeader = () => {
      let y = 24;
      // Logo on the left; the text stays centred on the page, clear of it.
      const LOGO_W = 96;
      const LOGO_H = 56;
      const tx = logo ? PAD + LOGO_W + 8 : PAD;
      const tw = logo ? CW - 2 * (LOGO_W + 8) : CW;
      const logoH = logo ? drawFitted(doc, logo, PAD, y, LOGO_W, LOGO_H, { align: 'left', multiply: true }).h : 0;
      doc.fillColor(C.ink).font('Helvetica-Bold').fontSize(16)
        .text((hospital?.name || 'Hospital').toUpperCase(), tx, y, { width: tw, align: 'center' });
      y = doc.y + 3;
      // Addresses often already contain city / state — don't repeat them.
      const addr = hospital?.address || '';
      const extra = [hospital?.city, hospital?.state, hospital?.pincode]
        .filter((p) => p && !addr.toLowerCase().includes(String(p).toLowerCase())).join(', ');
      const addrLine = [addr, extra].filter(Boolean).join(', ');
      doc.fillColor(C.body).font('Helvetica').fontSize(8.5);
      if (addrLine) { doc.text(`Address: ${addrLine}`, tx, y, { width: tw, align: 'center' }); y = doc.y + 2; }
      const contacts = [hospital?.phone && `Mo. No: ${hospital.phone}`, hospital?.email && `Email: ${hospital.email}`].filter(Boolean).join('     ');
      if (contacts) { doc.text(contacts, tx, y, { width: tw, align: 'center' }); y = doc.y + 2; }
      y = Math.max(y, 24 + logoH) + 6;
      doc.lineWidth(1).strokeColor(C.ink).moveTo(PAD, y).lineTo(RIGHT, y).stroke();
      return y + 8;
    };
    const pageTop = (first) => {
      if (fullPageImage) {
        doc.image(image, 0, 0, { width: W, height: H });
        return topMargin;
      }
      if (image) return imageBand();
      if (letterhead?.type === 'pdf') return topMargin;
      return first ? textHeader() : 24;
    };

    let y = pageTop(true);
    const newPage = () => { doc.addPage(); y = pageTop(false); };
    const ensure = (h) => { if (y + h > LIMIT) newPage(); };

    // ── Title ──
    const title = bill.billType === 'estimate' ? 'IPD ESTIMATE BILL' : 'IPD FINAL BILL';
    doc.rect(PAD, y, CW, 20).fill(C.band);
    doc.fillColor(C.ink).font('Helvetica-Bold').fontSize(12)
      .text(title, PAD, y + 5, { width: CW, align: 'center', characterSpacing: 1 });
    y += 26;

    // ── Detail boxes (two per row) ──
    const BOX_W = (CW - 8) / 2;
    const LABEL_W = 92;
    const cellText = (v) => (v === null || v === undefined || v === '' ? '' : String(v));
    const boxHeight = (rows) => 16 + rows.reduce((s, [label, value]) => {
      doc.font('Helvetica-Bold').fontSize(7.5);
      const lh = doc.heightOfString(label, { width: LABEL_W - 6 });
      doc.font('Helvetica').fontSize(8);
      const vh = doc.heightOfString(cellText(value) || ' ', { width: BOX_W - LABEL_W - 8 });
      return s + Math.max(14, lh + 5, vh + 5);
    }, 0);
    const drawBox = (x, top, heading, rows, height) => {
      doc.rect(x, top, BOX_W, 14).fill(C.head);
      doc.fillColor(C.ink).font('Helvetica-Bold').fontSize(8).text(heading, x + 5, top + 4, { width: BOX_W - 10 });
      let ry = top + 16;
      rows.forEach(([label, value]) => {
        doc.font('Helvetica-Bold').fontSize(7.5);
        const lh = doc.heightOfString(label, { width: LABEL_W - 6 });
        doc.font('Helvetica').fontSize(8);
        const vh = doc.heightOfString(cellText(value) || ' ', { width: BOX_W - LABEL_W - 8 });
        const rh = Math.max(14, lh + 5, vh + 5);
        doc.fillColor(C.muted).font('Helvetica-Bold').fontSize(7.5).text(label, x + 5, ry + 3, { width: LABEL_W - 6 });
        doc.fillColor(C.ink).font('Helvetica').fontSize(8).text(cellText(value), x + LABEL_W, ry + 3, { width: BOX_W - LABEL_W - 8 });
        ry += rh;
        if (ry < top + height - 1) {
          doc.lineWidth(0.3).strokeColor(C.band).moveTo(x, ry).lineTo(x + BOX_W, ry).stroke();
        }
      });
      doc.lineWidth(0.6).strokeColor(C.line).rect(x, top, BOX_W, height).stroke();
    };
    const boxPair = (left, right) => {
      const h = Math.max(boxHeight(left[1]), boxHeight(right[1]));
      ensure(h + 6);
      drawBox(PAD, y, left[0], left[1], h);
      drawBox(PAD + BOX_W + 8, y, right[0], right[1], h);
      y += h + 6;
    };

    const ageSex = [bill.patientAge != null ? `${bill.patientAge} Yrs` : '', bill.gender].filter(Boolean).join(' / ');
    const roomTypeNo = [bill.roomType, bill.roomNo].filter(Boolean).join(' / ');
    boxPair(
      ['BILL DETAILS', [
        ['IPD Bill No.', bill.billNoFormatted],
        ['Bill Date & Time', formatDateTime(bill.billDate, bill.billTime)],
        ['Invoice / Receipt No.', bill.invoiceNo],
        ['Bill Type', bill.billType === 'estimate' ? 'Estimate' : 'Final'],
        ['UHID / Patient ID', bill.uhid],
        ['IPD / Indoor No.', bill.indoorNo],
        ...(bill.opdNo ? [['OPD No.', bill.opdNo]] : []),
      ]],
      ['PATIENT INFORMATION', [
        ['Patient Name', claim.patientName],
        ['Age / Sex', ageSex],
        ['Date of Birth', formatDate(bill.patientDob)],
        ['Mobile No.', claim.patientMobile],
        ['Address', claim.patientAddress],
        ['Billed To', bill.billedTo || claim.tpa?.name || claim.insuranceCompany?.name || ''],
      ]],
    );
    boxPair(
      ['ADMISSION DETAILS', [
        ['Date & Time of Admission', formatDateTime(claim.dateOfAdmit, bill.admitTime)],
        ['Date & Time of Discharge', formatDateTime(claim.dateOfDischarge, bill.dischargeTime)],
        ['Total Days', totalDays(claim.dateOfAdmit, claim.dateOfDischarge)],
        ['Room Type / Room No.', roomTypeNo],
        ['Treating Doctor', claim.doctorName],
        ['Ref. Doctor', bill.refDoctor],
        ['Diagnosis', claim.diagnosis],
        ['Procedure Name', bill.procedureName || claim.surgeryName],
      ]],
      ['PAYER / INSURANCE DETAILS', [
        ['Payment Type', bill.paymentType || PAYMENT_TYPES[claim.claimType] || ''],
        ['TPA Name', claim.tpa?.name],
        ['Insurance Co.', claim.insuranceCompany?.name],
        ['Policy No. / Card No.', claim.policyNo],
        ['Claim / Auth. No.', bill.claimAuthNo || claim.ccnNo],
        ['Corporate / Company', claim.corporateName],
      ]],
    );

    // ── Generic bordered table row ──
    const drawRow = (cols, values, opts = {}) => {
      const { bold, fill, size = 8 } = opts;
      const font = bold ? 'Helvetica-Bold' : 'Helvetica';
      doc.font(font).fontSize(size);
      const h = Math.max(15, ...cols.map((c, i) => doc.heightOfString(String(values[i] ?? ''), { width: c.w - 8 }) + 6));
      ensure(h);
      if (fill) doc.rect(PAD, y, CW, h).fill(fill);
      cols.forEach((c, i) => {
        doc.fillColor(C.ink).font(font).fontSize(size)
          .text(String(values[i] ?? ''), c.x + 4, y + 4, { width: c.w - 8, align: c.align || 'left' });
      });
      doc.lineWidth(0.5).strokeColor(C.line);
      doc.rect(PAD, y, CW, h).stroke();
      cols.slice(1).forEach((c) => { if (!c.noLeftLine) doc.moveTo(c.x, y).lineTo(c.x, y + h).stroke(); });
      y += h;
    };
    // Keeps a heading with at least its first few rows.
    const sectionTitle = (text) => {
      ensure(90);
      y += 6;
      doc.fillColor(C.ink).font('Helvetica-Bold').fontSize(9.5).text(text, PAD, y, { width: CW });
      y = doc.y + 3;
    };
    const makeCols = (specs) => {
      let x = PAD;
      const fixed = specs.reduce((s, c) => s + (c.w || 0), 0);
      return specs.map((c) => {
        const col = { ...c, x, w: c.w || CW - fixed };
        x += col.w;
        return col;
      });
    };

    // ── Part A: summary ──
    const items = bill.items || [];
    const byCategory = new Map();
    items.forEach((it) => {
      const k = itemCategory(it);
      byCategory.set(k, round2((byCategory.get(k) || 0) + (Number(it.amount) || 0)));
    });
    sectionTitle('PART A: SUMMARY BILL');
    const aCols = makeCols([{ w: 34, align: 'center' }, {}, { w: 120, align: 'right' }]);
    drawRow(aCols, ['No.', 'Particulars', 'Net Amount (INR)'], { bold: true, fill: C.head });
    CATEGORIES.forEach((c, i) => {
      const amt = byCategory.get(c.key);
      drawRow(aCols, [String(i + 1), c.label, amt ? money(amt) : '-']);
    });
    // Totals: label spans the No. + Particulars columns.
    const tCols = makeCols([{ align: 'right' }, { w: 120, align: 'right' }]);
    const paymentsTotal = round2((Array.isArray(bill.payments) ? bill.payments : []).reduce((s, p) => s + (Number(p.amount) || 0), 0));
    const payable = round2((bill.finalAmount || 0) - (bill.advancePaid || 0));
    const discountLabel = bill.discountIsPercent
      ? `Less: MOU Discount (${bill.discountValue}%)`
      : 'Less: MOU Discount (Rs)';
    drawRow(tCols, ['Gross Total Amount', money(bill.totalAmount)], { bold: true });
    drawRow(tCols, [discountLabel, bill.discount ? money(bill.discount) : '-']);
    drawRow(tCols, [`Add: Tax / GST${bill.gstPercent ? ` (${bill.gstPercent}%)` : ''}`, bill.gstAmount ? money(bill.gstAmount) : '-']);
    drawRow(tCols, ['Net Bill Amount', money(bill.finalAmount)], { bold: true, fill: C.head });
    drawRow(tCols, ['Less: Advance / Deposit Paid', bill.advancePaid ? money(bill.advancePaid) : '-']);
    drawRow(tCols, ['Net Patient Payable Amount', money(payable)], { bold: true });
    drawRow(tCols, ['Outstanding Amount', money(round2(payable - paymentsTotal))], { bold: true });

    // ── Part B: detail break-up (groups that have items) ──
    const bCols = makeCols([
      { w: 28, align: 'center' }, { w: 62, align: 'center' }, {},
      { w: 48, align: 'right' }, { w: 72, align: 'right' }, { w: 82, align: 'right' },
    ]);
    const groups = GROUPS
      .map((g) => ({ ...g, items: items.filter((it) => CATEGORIES.find((c) => c.key === itemCategory(it))?.group === g.key) }))
      .filter((g) => g.items.length);
    if (groups.length) sectionTitle('PART B: DETAIL BREAK-UP OF THE BILL');
    groups.forEach((g) => {
      ensure(15 * 3);
      drawRow([{ x: PAD, w: CW }], [g.label], { bold: true, fill: C.band });
      drawRow(bCols, ['No.', 'Date', 'Particulars / Doctor', 'Qty / %', 'Rate', 'Amount'], { bold: true, fill: C.head, size: 7.5 });
      g.items.forEach((it, i) => {
        const qty = it.qtyIsPercent ? `${it.qtyValue}%` : String(it.qtyValue ?? it.qtyRaw ?? '');
        const name = it.description ? `${it.particulars}\n${it.description}` : it.particulars;
        drawRow(bCols, [String(i + 1), formatDate(it.itemDate), name, qty, money(it.rate), money(it.amount)]);
      });
      const total = round2(g.items.reduce((s, it) => s + (Number(it.amount) || 0), 0));
      drawRow(tCols, ['Group Total', money(total)], { bold: true });
    });

    // ── Payment details ──
    const payments = Array.isArray(bill.payments) ? bill.payments : [];
    if (payments.length) {
      sectionTitle('PAYMENT DETAILS');
      const pCols = makeCols([{ w: 72, align: 'center' }, { w: 100 }, {}, { w: 130 }, { w: 90, align: 'right' }]);
      drawRow(pCols, ['Voucher Date', 'Voucher No.', 'Type', 'Payment Mode', 'Amount'], { bold: true, fill: C.head, size: 7.5 });
      payments.forEach((p) => drawRow(pCols, [formatIsoDate(p.date), p.voucherNo, p.type, p.mode, money(p.amount)]));
      drawRow(tCols, ['Total Received', money(paymentsTotal)], { bold: true });
    }

    // ── Amount in words, remarks, diet note ──
    const para = (text, opts = {}) => {
      doc.font(opts.bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(opts.size || 8.5);
      const h = doc.heightOfString(text, { width: CW });
      ensure(h + 6);
      doc.fillColor(opts.color || C.ink).text(text, PAD, y, { width: CW });
      y = doc.y + (opts.gap ?? 5);
    };
    y += 8;
    para(`Amount in Words (Rupees): ${amountInWords(bill.finalAmount)}`, { bold: true });
    if (bill.remarks) para(`Remarks / Discount Note: ${bill.remarks}`);
    if (bill.dietNote) para('* Diet charges are not included in this bill.', { size: 8, color: C.body });

    // ── Signatures (hospital sign & stamp above the authorised signatory) ──
    y += 6;
    const sigLine = signStamp ? 84 : 38;
    ensure(sigLine + 24);
    const sigW = CW / 3;
    const clerk = bill.createdBy?.name ? `Billing Clerk (Entry By: ${bill.createdBy.name})` : 'Billing Clerk (Entry By)';
    ['Patient / Attendant Signature', clerk, 'Authorised Signatory (Hospital Seal)'].forEach((label, i) => {
      const x = PAD + i * sigW;
      if (i === 2 && signStamp) drawFitted(doc, signStamp, x + 10, y, sigW - 20, sigLine - 2, { valign: 'bottom', multiply: true });
      doc.lineWidth(0.6).strokeColor(C.line).moveTo(x + 10, y + sigLine).lineTo(x + sigW - 10, y + sigLine).stroke();
      doc.fillColor(C.body).font('Helvetica').fontSize(7.5).text(label, x + 6, y + sigLine + 4, { width: sigW - 12, align: 'center' });
    });
    y += sigLine + 24;

    // ── Terms & conditions ──
    const terms = [
      '1. This is a computer-generated final bill and requires no physical signature (if applicable).',
      '2. Subject to audit and correction of computational or typographical errors.',
      '3. Insurance / TPA liability depends on policy coverage; the hospital is not liable for claim settlement revisions by the insurer.',
      '4. Any unauthorised alteration of this bill renders it void.',
    ];
    ensure(60);
    para('TERMS & CONDITIONS', { bold: true, size: 8.5, gap: 3 });
    terms.forEach((t) => para(t, { size: 7.5, color: C.body, gap: 2 }));

    // ── Footer on every page ──
    const range = doc.bufferedPageRange();
    for (let i = 0; i < range.count; i++) {
      doc.switchToPage(i);
      doc.fillColor(C.muted).font('Helvetica').fontSize(7.5)
        .text(`IPD Bill No. ${bill.billNoFormatted || ''}`, PAD, footerY, { width: CW / 2, lineBreak: false })
        .text(`Page ${i + 1} of ${range.count}`, PAD + CW / 2, footerY, { width: CW / 2, align: 'right', lineBreak: false });
    }
    doc.end();
  } catch (e) {
    reject(e);
  }
});

// Puts the hospital's PDF letterhead (first page, scaled to A4) under every
// page of the laid-out bill.
const underlayPdfLetterhead = async (billBuf, letterheadFile) => {
  const out = await PDFDocument.create();
  const head = await PDFDocument.load(fs.readFileSync(letterheadFile), { ignoreEncryption: true });
  const [headPage] = await out.embedPdf(head, [0]);
  const billDoc = await PDFDocument.load(billBuf);
  const billPages = await out.embedPdf(billDoc, billDoc.getPageIndices());
  for (const bp of billPages) {
    const { width, height } = bp;
    const page = out.addPage([width, height]);
    page.drawPage(headPage, { x: 0, y: 0, width, height });
    page.drawPage(bp, { x: 0, y: 0, width, height });
  }
  return Buffer.from(await out.save());
};

const renderHospitalFinalBillPdf = async (claim, bill, hospital) => {
  const letterhead = letterheadKind(hospital);
  if (letterhead?.type !== 'pdf') return layoutBill(claim, bill, hospital, letterhead);
  try {
    const laidOut = await layoutBill(claim, bill, hospital, letterhead);
    return await underlayPdfLetterhead(laidOut, letterhead.file);
  } catch {
    // Unreadable letterhead PDF — fall back to the plain text header.
    return layoutBill(claim, bill, hospital, null);
  }
};

module.exports = renderHospitalFinalBillPdf;
