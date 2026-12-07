// "Statement of Outstanding" PDF — one row per open invoice for a party,
// with a grand total and the company's bank / UPI details. Attached to the
// WhatsApp payment reminder (payment_reminder_v2 has a DOCUMENT header).
const PDFDocument = require('pdfkit');
const QRCode = require('qrcode');
const { round2 } = require('./money');
const { COLORS, formatINR, formatDate, fetchBuffer } = require('./renderInvoicePdf');

const DAY = 24 * 60 * 60 * 1000;

const daysOverdue = (dueDate, asOf) => {
  if (!dueDate) return null;
  const d = Math.floor((asOf - new Date(dueDate)) / DAY);
  return d > 0 ? d : 0;
};

/**
 * @param {object}   args
 * @param {string}   args.partyName
 * @param {Array}    args.invoices  [{ invoiceNumber, id, invoiceDate, issuedAt, createdAt, dueDate, grandTotal, amountPaid, amountPending }]
 * @param {object}   args.template  getInvoiceTemplate() output (company, bank, logo, UPI)
 * @param {Date}     [args.asOf]
 * @returns {Promise<Buffer>}
 */
const renderStatementPdf = async ({ partyName, invoices, template = {}, asOf = new Date() }) => {
  const total = round2(invoices.reduce((s, i) => s + (Number(i.amountPending) || 0), 0));
  const upiId = template.invoice_upi_id || '';
  const upiPayload = upiId && total > 0
    ? `upi://pay?pa=${encodeURIComponent(upiId)}&pn=${encodeURIComponent(template.invoice_company_name || '')}&am=${total}&cu=INR`
    : null;
  const [logoBuf, qrDataUrl] = await Promise.all([
    template.invoice_logo_url ? fetchBuffer(template.invoice_logo_url) : Promise.resolve(null),
    upiPayload ? QRCode.toDataURL(upiPayload, { margin: 0, width: 110 }) : Promise.resolve(null),
  ]);

  return new Promise((resolve, reject) => {
    try {
      const doc = new PDFDocument({ size: 'A4', margin: 0, bufferPages: true, info: { Title: `Statement - ${partyName}` } });
      const chunks = [];
      doc.on('data', (c) => chunks.push(c));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      const W = doc.page.width;
      const H = doc.page.height;
      const PAD = 32;
      const RIGHT = W - PAD;
      const CONTENT_W = RIGHT - PAD;
      const company = template.invoice_company_name || 'First Care Consultancy';

      // ===== Header =====
      doc.rect(0, 0, W, 5).fill(COLORS.primary600);
      const top = 36;
      const LOGO = 64;
      if (logoBuf) {
        try { doc.image(logoBuf, PAD, top, { fit: [LOGO, LOGO], align: 'center', valign: 'center' }); } catch { /* ignore */ }
      } else {
        doc.roundedRect(PAD, top, LOGO, LOGO, 8).fill(COLORS.primary500);
        const initials = company.split(/\s+/).map((w) => w[0]).join('').slice(0, 3).toUpperCase();
        doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(20).text(initials, PAD, top + 21, { width: LOGO, align: 'center' });
      }
      const cX = PAD + LOGO + 14;
      const cW = W / 2 - cX + 30;
      doc.fillColor(COLORS.ink).font('Helvetica-Bold').fontSize(13).text(company, cX, top + 2, { width: cW });
      doc.fillColor(COLORS.muted).font('Helvetica').fontSize(8.5);
      [template.invoice_company_address,
        template.invoice_company_phone ? `Phone: ${template.invoice_company_phone}` : '',
        template.invoice_company_email].filter(Boolean)
        .forEach((line) => doc.text(line, cX, doc.y + 2, { width: cW }));
      const headerBottom = Math.max(doc.y, top + LOGO);

      const tX = W / 2 + 20;
      const tW = RIGHT - tX;
      doc.fillColor(COLORS.primary600).font('Helvetica-Bold').fontSize(20)
        .text('STATEMENT OF', tX, top - 2, { width: tW, align: 'right' })
        .text('OUTSTANDING', tX, doc.y, { width: tW, align: 'right' });
      doc.fillColor(COLORS.muted).font('Helvetica').fontSize(8.5)
        .text(`As on ${formatDate(asOf)}`, tX, doc.y + 4, { width: tW, align: 'right' });

      let y = Math.max(headerBottom, doc.y) + 18;

      // ===== To / summary card =====
      const cardH = 58;
      doc.roundedRect(PAD, y, CONTENT_W, cardH, 8).fillAndStroke(COLORS.primary50, COLORS.primary100);
      doc.fillColor(COLORS.primary600).font('Helvetica-Bold').fontSize(7)
        .text('STATEMENT FOR', PAD + 14, y + 10, { characterSpacing: 1 });
      doc.fillColor(COLORS.ink).font('Helvetica-Bold').fontSize(13)
        .text(partyName || '-', PAD + 14, y + 22, { width: CONTENT_W / 2 });
      doc.fillColor(COLORS.primary600).font('Helvetica-Bold').fontSize(7)
        .text('TOTAL OUTSTANDING', PAD + CONTENT_W / 2, y + 10, { width: CONTENT_W / 2 - 14, align: 'right', characterSpacing: 1 });
      doc.fillColor(COLORS.red).font('Helvetica-Bold').fontSize(16)
        .text(formatINR(total), PAD + CONTENT_W / 2, y + 22, { width: CONTENT_W / 2 - 14, align: 'right' });
      doc.fillColor(COLORS.muted).font('Helvetica').fontSize(8)
        .text(`${invoices.length} open invoice${invoices.length === 1 ? '' : 's'}`, PAD + CONTENT_W / 2, y + 42, { width: CONTENT_W / 2 - 14, align: 'right' });
      y += cardH + 16;

      // ===== Table =====
      const cols = [
        { key: 'n',    label: '#',            w: 24,  align: 'center' },
        { key: 'no',   label: 'Invoice No.',  w: 78,  align: 'left' },
        { key: 'date', label: 'Invoice Date', w: 66,  align: 'left' },
        { key: 'due',  label: 'Due Date',     w: 66,  align: 'left' },
        { key: 'od',   label: 'Overdue',      w: 50,  align: 'right' },
        { key: 'amt',  label: 'Amount',       w: 80,  align: 'right' },
        { key: 'paid', label: 'Paid',         w: 72,  align: 'right' },
        { key: 'pend', label: 'Pending',      w: 95,  align: 'right' },
      ];
      const ROW_H = 20;
      const drawHeader = () => {
        doc.rect(PAD, y, CONTENT_W, ROW_H).fill(COLORS.primary600);
        let x = PAD;
        doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(8);
        cols.forEach((c) => {
          doc.text(c.label, x + 5, y + 6, { width: c.w - 10, align: c.align });
          x += c.w;
        });
        y += ROW_H;
      };
      drawHeader();

      const FOOTER_RESERVE = 40;
      invoices.forEach((inv, i) => {
        if (y + ROW_H > H - FOOTER_RESERVE) {
          doc.addPage({ size: 'A4', margin: 0 });
          y = PAD;
          drawHeader();
        }
        if (i % 2 === 1) doc.rect(PAD, y, CONTENT_W, ROW_H).fill(COLORS.alt);
        const od = daysOverdue(inv.dueDate, asOf);
        const row = {
          n: String(i + 1),
          no: inv.invoiceNumber || `Draft-${String(inv.id || '').slice(0, 8)}`,
          date: formatDate(inv.invoiceDate || inv.issuedAt || inv.createdAt),
          due: inv.dueDate ? formatDate(inv.dueDate) : '-',
          od: od === null ? '-' : od > 0 ? `${od} days` : 'Not due',
          amt: formatINR(inv.grandTotal),
          paid: formatINR(inv.amountPaid),
          pend: formatINR(inv.amountPending),
        };
        let x = PAD;
        cols.forEach((c) => {
          const strong = c.key === 'no' || c.key === 'pend';
          const color = c.key === 'od' && od > 0 ? COLORS.red : strong ? COLORS.ink : COLORS.body;
          doc.fillColor(color).font(strong ? 'Helvetica-Bold' : 'Helvetica').fontSize(8.5)
            .text(row[c.key], x + 5, y + 6, { width: c.w - 10, align: c.align, lineBreak: false, ellipsis: true });
          x += c.w;
        });
        doc.moveTo(PAD, y + ROW_H).lineTo(RIGHT, y + ROW_H).lineWidth(0.5).strokeColor(COLORS.border).stroke();
        y += ROW_H;
      });

      // Total row
      if (y + 28 > H - FOOTER_RESERVE) { doc.addPage({ size: 'A4', margin: 0 }); y = PAD; }
      doc.rect(PAD, y, CONTENT_W, 26).fill(COLORS.primary100);
      doc.fillColor(COLORS.ink).font('Helvetica-Bold').fontSize(10)
        .text('Total Outstanding', PAD + 10, y + 8, { width: CONTENT_W / 2 })
        .text(formatINR(total), PAD, y + 8, { width: CONTENT_W - 10, align: 'right' });
      y += 26 + 18;

      // ===== Payment details =====
      const bank = [
        ['Account Name', template.invoice_bank_account_holder],
        ['Bank', template.invoice_bank_name],
        ['Account No.', template.invoice_bank_account_no],
        ['IFSC', template.invoice_bank_ifsc],
        ['UPI', upiId],
      ].filter(([, v]) => v);
      if (bank.length) {
        const qrSize = qrDataUrl ? 90 : 0;
        const boxH = Math.max(24 + bank.length * 14, qrSize + 20);
        if (y + boxH > H - FOOTER_RESERVE) { doc.addPage({ size: 'A4', margin: 0 }); y = PAD; }
        doc.roundedRect(PAD, y, CONTENT_W, boxH, 8).fillAndStroke(COLORS.alt, COLORS.border);
        doc.fillColor(COLORS.primary600).font('Helvetica-Bold').fontSize(7)
          .text('PAYMENT DETAILS', PAD + 12, y + 9, { characterSpacing: 1 });
        let by = y + 24;
        bank.forEach(([k, v]) => {
          doc.fillColor(COLORS.muted).font('Helvetica').fontSize(8.5).text(k, PAD + 12, by, { width: 90 });
          doc.fillColor(COLORS.ink).font('Helvetica-Bold').fontSize(8.5).text(v, PAD + 104, by, { width: 260 });
          by += 14;
        });
        if (qrDataUrl) {
          doc.image(qrDataUrl, RIGHT - qrSize - 12, y + 10, { width: qrSize });
          doc.fillColor(COLORS.muted).font('Helvetica').fontSize(7)
            .text('Scan to pay via UPI', RIGHT - qrSize - 22, y + 12 + qrSize, { width: qrSize + 20, align: 'center' });
        }
        y += boxH + 14;
      }

      if (y + 30 > H - FOOTER_RESERVE) { doc.addPage({ size: 'A4', margin: 0 }); y = PAD; }
      doc.fillColor(COLORS.muted).font('Helvetica').fontSize(8.5)
        .text('If you have already made this payment, please share the transaction details so we can update our records. Thank you.',
          PAD, y, { width: CONTENT_W });

      // Footer on every page
      const range = doc.bufferedPageRange();
      for (let p = range.start; p < range.start + range.count; p += 1) {
        doc.switchToPage(p);
        doc.fillColor(COLORS.faint).font('Helvetica').fontSize(7.5)
          .text(`${company} · Statement of outstanding · Page ${p - range.start + 1} of ${range.count}`,
            PAD, H - 24, { width: CONTENT_W, align: 'center', lineBreak: false });
      }
      doc.end();
    } catch (err) {
      reject(err);
    }
  });
};

module.exports = renderStatementPdf;
