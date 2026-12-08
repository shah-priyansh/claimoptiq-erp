// "Claim Settlement Report" PDF: one hospital, one period, one row per claim.
// Attached to the fcc_settlement_report WhatsApp template (DOCUMENT header).
const PDFDocument = require('pdfkit');
const { COLORS, formatINR, formatDate, fetchBuffer } = require('./renderInvoicePdf');

/**
 * @param {object} args
 * @param {string} args.hospitalName
 * @param {Date}   args.from
 * @param {Date}   args.to
 * @param {Array}  args.rows     claims with { patientName, ccnNo, payer, dateOfAdmit, statusLabel,
 *                               hospitalFinalBill, finalApprovalAmount, settlementAmount, bankTransferAmount, settlementDate }
 * @param {object} args.summary  output of summariseClaims() in whatsappController
 * @param {object} args.template getInvoiceTemplate() output
 * @returns {Promise<Buffer>}
 */
const renderSettlementReportPdf = async ({ hospitalName, from, to, rows, summary, template = {} }) => {
  const logoBuf = template.invoice_logo_url ? await fetchBuffer(template.invoice_logo_url) : null;

  return new Promise((resolve, reject) => {
    try {
      const doc = new PDFDocument({
        size: 'A4', layout: 'landscape', margin: 0, bufferPages: true,
        info: { Title: `Claim Settlement Report - ${hospitalName}` },
      });
      const chunks = [];
      doc.on('data', (c) => chunks.push(c));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      const W = doc.page.width;
      const H = doc.page.height;
      const PAD = 28;
      const RIGHT = W - PAD;
      const CONTENT_W = RIGHT - PAD;
      const company = template.invoice_company_name || 'First Care Consultancy';
      const newPage = () => { doc.addPage({ size: 'A4', layout: 'landscape', margin: 0 }); return PAD; };

      // ===== Header =====
      doc.rect(0, 0, W, 5).fill(COLORS.primary600);
      const top = 26;
      const LOGO = 52;
      if (logoBuf) {
        try { doc.image(logoBuf, PAD, top, { fit: [LOGO, LOGO], align: 'center', valign: 'center' }); } catch { /* ignore */ }
      } else {
        doc.roundedRect(PAD, top, LOGO, LOGO, 8).fill(COLORS.primary500);
        const initials = company.split(/\s+/).map((w) => w[0]).join('').slice(0, 3).toUpperCase();
        doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(17).text(initials, PAD, top + 17, { width: LOGO, align: 'center' });
      }
      const cX = PAD + LOGO + 12;
      doc.fillColor(COLORS.ink).font('Helvetica-Bold').fontSize(13).text(company, cX, top + 2, { width: 330 });
      doc.fillColor(COLORS.muted).font('Helvetica').fontSize(8.5);
      [template.invoice_company_address,
        template.invoice_company_phone ? `Phone: ${template.invoice_company_phone}` : '',
        template.invoice_company_email].filter(Boolean)
        .forEach((line) => doc.text(line, cX, doc.y + 2, { width: 330 }));
      const headerBottom = Math.max(doc.y, top + LOGO);

      const tX = W / 2;
      const tW = RIGHT - tX;
      doc.fillColor(COLORS.primary600).font('Helvetica-Bold').fontSize(19)
        .text('CLAIM SETTLEMENT REPORT', tX, top, { width: tW, align: 'right' });
      doc.fillColor(COLORS.ink).font('Helvetica-Bold').fontSize(11)
        .text(hospitalName || '-', tX, doc.y + 4, { width: tW, align: 'right' });
      doc.fillColor(COLORS.muted).font('Helvetica').fontSize(8.5)
        .text(`Period: ${formatDate(from)} to ${formatDate(to)}`, tX, doc.y + 3, { width: tW, align: 'right' });

      let y = Math.max(headerBottom, doc.y) + 14;

      // ===== Summary tiles =====
      const tiles = [
        ['Total Claims', String(summary.total)],
        ['Settled', String(summary.settled)],
        ['Pending', String(summary.pending)],
        ['Rejected / Queried', String(summary.rejectedQueried)],
        ['Claimed Amount', formatINR(summary.claimedAmount)],
        ['Settled Amount', formatINR(summary.settledAmount)],
        ['Deductions', formatINR(summary.deductions)],
        ['Pending Amount', formatINR(summary.pendingAmount)],
      ];
      const GAP = 8;
      const tileW = (CONTENT_W - GAP * 3) / 4;
      const tileH = 40;
      tiles.forEach(([label, value], i) => {
        const tx = PAD + (i % 4) * (tileW + GAP);
        const ty = y + Math.floor(i / 4) * (tileH + GAP);
        doc.roundedRect(tx, ty, tileW, tileH, 6).fillAndStroke(COLORS.primary50, COLORS.primary100);
        doc.fillColor(COLORS.primary600).font('Helvetica-Bold').fontSize(7)
          .text(label.toUpperCase(), tx + 10, ty + 8, { width: tileW - 20, characterSpacing: 0.6 });
        doc.fillColor(COLORS.ink).font('Helvetica-Bold').fontSize(12)
          .text(value, tx + 10, ty + 20, { width: tileW - 20 });
      });
      y += tileH * 2 + GAP + 16;

      // ===== Claim-wise table =====
      const cols = [
        { key: 'n',     label: '#',              w: 24,  align: 'center' },
        { key: 'name',  label: 'Patient',        w: 104, align: 'left' },
        { key: 'ccn',   label: 'Claim No.',      w: 86,  align: 'left' },
        { key: 'payer', label: 'Insurer / TPA',  w: 100, align: 'left' },
        { key: 'admit', label: 'Admit',          w: 56,  align: 'left' },
        { key: 'stat',  label: 'Status',         w: 92,  align: 'left' },
        { key: 'bill',  label: 'Claimed',        w: 66,  align: 'right' },
        { key: 'appr',  label: 'Approved',       w: 66,  align: 'right' },
        { key: 'sett',  label: 'Settled',        w: 66,  align: 'right' },
        { key: 'bank',  label: 'Bank Transfer',  w: 70,  align: 'right' },
        { key: 'sdate', label: 'Settled On',     w: CONTENT_W - 730, align: 'left' },
      ];
      const ROW_H = 19;
      const FOOTER_RESERVE = 34;
      const drawHeader = () => {
        doc.rect(PAD, y, CONTENT_W, ROW_H).fill(COLORS.primary600);
        let x = PAD;
        doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(7.5);
        cols.forEach((c) => {
          doc.text(c.label, x + 4, y + 6, { width: c.w - 8, align: c.align, lineBreak: false });
          x += c.w;
        });
        y += ROW_H;
      };
      drawHeader();

      if (!rows.length) {
        doc.fillColor(COLORS.muted).font('Helvetica').fontSize(9)
          .text('No claims in this period.', PAD, y + 8, { width: CONTENT_W, align: 'center' });
        y += 28;
      }
      rows.forEach((c, i) => {
        if (y + ROW_H > H - FOOTER_RESERVE) { y = newPage(); drawHeader(); }
        if (i % 2 === 1) doc.rect(PAD, y, CONTENT_W, ROW_H).fill(COLORS.alt);
        const money = (v) => (Number(v) ? formatINR(v) : '-');
        const row = {
          n: String(i + 1),
          name: c.patientName || '-',
          ccn: c.ccnNo || '-',
          payer: c.payer || '-',
          admit: c.dateOfAdmit ? formatDate(c.dateOfAdmit) : '-',
          stat: c.statusLabel || c.status || '-',
          bill: money(c.hospitalFinalBill),
          appr: money(c.finalApprovalAmount),
          sett: money(c.settlementAmount),
          bank: money(c.bankTransferAmount),
          sdate: c.settlementDate ? formatDate(c.settlementDate) : '-',
        };
        let x = PAD;
        cols.forEach((col) => {
          const strong = col.key === 'name' || col.key === 'bank';
          doc.fillColor(strong ? COLORS.ink : COLORS.body).font(strong ? 'Helvetica-Bold' : 'Helvetica').fontSize(7.8)
            .text(row[col.key], x + 4, y + 6, { width: col.w - 8, align: col.align, lineBreak: false, ellipsis: true });
          x += col.w;
        });
        doc.moveTo(PAD, y + ROW_H).lineTo(RIGHT, y + ROW_H).lineWidth(0.5).strokeColor(COLORS.border).stroke();
        y += ROW_H;
      });

      // Totals row
      if (y + 24 > H - FOOTER_RESERVE) { y = newPage(); }
      doc.rect(PAD, y, CONTENT_W, 22).fill(COLORS.primary100);
      const sumOf = (k) => rows.reduce((s, r) => s + (Number(r[k]) || 0), 0);
      const totals = { bill: sumOf('hospitalFinalBill'), appr: sumOf('finalApprovalAmount'), sett: sumOf('settlementAmount'), bank: sumOf('bankTransferAmount') };
      let x = PAD;
      cols.forEach((col) => {
        let text = '';
        if (col.key === 'name') text = 'Total';
        if (totals[col.key] !== undefined) text = formatINR(totals[col.key]);
        if (text) {
          doc.fillColor(COLORS.ink).font('Helvetica-Bold').fontSize(7.8)
            .text(text, x + 4, y + 7, { width: col.w - 8, align: col.align, lineBreak: false });
        }
        x += col.w;
      });

      // Footer on every page
      const range = doc.bufferedPageRange();
      for (let p = range.start; p < range.start + range.count; p += 1) {
        doc.switchToPage(p);
        doc.fillColor(COLORS.faint).font('Helvetica').fontSize(7.5)
          .text(`${company} · Claim settlement report · Page ${p - range.start + 1} of ${range.count}`,
            PAD, H - 20, { width: CONTENT_W, align: 'center', lineBreak: false });
      }
      doc.end();
    } catch (err) {
      reject(err);
    }
  });
};

module.exports = renderSettlementReportPdf;
