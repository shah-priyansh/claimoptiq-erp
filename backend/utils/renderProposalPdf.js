const PDFDocument = require('pdfkit');
const { formatIndianInt, ordinalDay, formatProposalDate, buildProposalSchedule } = require('./proposalRates');
const { DEFAULT_PROPOSAL_TEMPLATE } = require('./proposalDefaults');

const COLORS = {
  crimson: '#9e1c20',
  crimsonBright: '#be2026',
  navy: '#1c355e',
  navyDark: '#16294b',
  blue: '#2b5c9e',
  tableBlue: '#3b6ea5',
  ink: '#111827',
  body: '#1f2937',
  muted: '#4b5563',
  rule: '#6b7280',
  lightRule: '#d1d5db',
};

// Draws the First Care Consultancy shield + cradling hands + FC monogram.
// Works both at header scale (scale ~0.58) and centered page watermark scale.
const drawFccEmblem = (doc, cx, cy, size, opacity = 1) => {
  const s = size / 100; // normalized to 100x100 unit box centered at (0,0)
  doc.save();
  doc.translate(cx, cy);
  doc.scale(s);
  if (opacity < 1) {
    doc.fillOpacity(opacity);
    doc.strokeOpacity(opacity);
  }

  // Outer cradling hands (left & right arcs)
  doc.lineWidth(3.2).strokeColor(COLORS.navy);
  // Left hand outer curve
  doc.moveTo(-6, 44)
    .bezierCurveTo(-36, 36, -46, 12, -44, -18)
    .bezierCurveTo(-40, -10, -34, 4, -26, 18)
    .bezierCurveTo(-20, 28, -12, 36, -4, 42)
    .fillColor(COLORS.navy).fill();

  // Right hand outer curve
  doc.moveTo(6, 44)
    .bezierCurveTo(36, 36, 46, 12, 44, -18)
    .bezierCurveTo(40, -10, 34, 4, 26, 18)
    .bezierCurveTo(20, 28, 12, 36, 4, 42)
    .fillColor(COLORS.navy).fill();

  // Inner crimson hand fingers accent
  doc.moveTo(-10, 36)
    .bezierCurveTo(-30, 24, -36, 6, -34, -14)
    .bezierCurveTo(-30, -4, -24, 12, -14, 26)
    .fillColor(COLORS.crimson).fill();

  doc.moveTo(10, 36)
    .bezierCurveTo(30, 24, 36, 6, 34, -14)
    .bezierCurveTo(30, -4, 24, 12, 14, 26)
    .fillColor(COLORS.crimson).fill();

  // Central shield
  doc.moveTo(0, -28)
    .lineTo(26, -16)
    .bezierCurveTo(26, 8, 16, 24, 0, 34)
    .bezierCurveTo(-16, 24, -26, 8, -26, -16)
    .closePath()
    .lineWidth(3)
    .fillAndStroke('#ffffff', COLORS.navy);

  // Inner crimson shield border
  doc.moveTo(0, -22)
    .lineTo(20, -12)
    .bezierCurveTo(20, 6, 12, 19, 0, 27)
    .bezierCurveTo(-12, 19, -20, 6, -20, -12)
    .closePath()
    .fillColor(COLORS.crimson).fill();

  // White inner shield face for FC letters
  doc.moveTo(0, -17)
    .lineTo(15, -9)
    .bezierCurveTo(15, 5, 9, 15, 0, 21)
    .bezierCurveTo(-9, 15, -15, 5, -15, -9)
    .closePath()
    .fillColor('#ffffff').fill();

  // Top roof / clinic arch above shield
  doc.moveTo(-16, -32)
    .lineTo(0, -45)
    .lineTo(16, -32)
    .lineWidth(3.2)
    .strokeColor(COLORS.crimson)
    .stroke();
  doc.circle(-4, -34, 2.3).fillColor(COLORS.navy).fill();
  doc.circle(4, -34, 2.3).fillColor(COLORS.navy).fill();

  // Bold "FC" inside shield
  doc.fillColor(COLORS.crimson)
    .font('Helvetica-Bold')
    .fontSize(15)
    .text('F', -12, -9, { width: 12, align: 'center', lineBreak: false });
  doc.fillColor(COLORS.navy)
    .font('Helvetica-Bold')
    .fontSize(15)
    .text('C', -1, -6, { width: 12, align: 'center', lineBreak: false });

  doc.restore();
};

// Tiny crisp vector icons for the top-right contact block
const drawContactIcon = (doc, type, x, y) => {
  doc.save();
  doc.fillColor(COLORS.navy).strokeColor(COLORS.navy);
  doc.circle(x, y, 4.8).fill(COLORS.navy);
  doc.fillColor('#ffffff').strokeColor('#ffffff').lineWidth(0.9);
  if (type === 'pin') {
    doc.circle(x, y - 0.8, 1.5).fill('#ffffff');
    doc.moveTo(x - 1.5, y - 0.2).lineTo(x, y + 2.4).lineTo(x + 1.5, y - 0.2).fill('#ffffff');
  } else if (type === 'mail') {
    doc.rect(x - 2.6, y - 1.7, 5.2, 3.4).stroke('#ffffff');
    doc.moveTo(x - 2.6, y - 1.7).lineTo(x, y + 0.3).lineTo(x + 2.6, y - 1.7).stroke('#ffffff');
  } else if (type === 'globe') {
    doc.circle(x, y, 2.6).stroke('#ffffff');
    doc.moveTo(x - 2.6, y).lineTo(x + 2.6, y).stroke('#ffffff');
    doc.moveTo(x, y - 2.6).lineTo(x, y + 2.6).stroke('#ffffff');
  } else if (type === 'phone') {
    doc.moveTo(x - 1.6, y - 1.8)
      .bezierCurveTo(x - 2.2, y - 0.5, x + 0.4, y + 2.1, x + 1.8, y + 1.5)
      .lineWidth(1.5).stroke('#ffffff');
  }
  doc.restore();
};

const drawHeaderFooterAndWatermark = (doc, tpl, logoBuf = null) => {
  const W = doc.page.width;
  const H = doc.page.height;

  // 1. Background watermark (centered)
  drawFccEmblem(doc, W / 2, H / 2 + 18, 250, 0.08);

  // 2. Top-left brand block
  const logoX = 52;
  const logoY = 46;
  if (logoBuf) {
    try {
      doc.image(logoBuf, 24, 14, { fit: [64, 64], align: 'center', valign: 'center' });
    } catch {
      drawFccEmblem(doc, logoX, logoY, 64, 1);
    }
  } else {
    drawFccEmblem(doc, logoX, logoY, 64, 1);
  }

  const brandX = 94;
  doc.fillColor(COLORS.crimson).font('Helvetica-Bold').fontSize(17.5)
    .text(tpl.companyBrandFirst || 'First Care', brandX, 22, { lineBreak: false });
  doc.fillColor(COLORS.navy).font('Helvetica-Bold').fontSize(17.5)
    .text(tpl.companyBrandSecond || 'Consultancy', brandX, 41, { lineBreak: false });

  doc.moveTo(brandX, 62).lineTo(brandX + 130, 62).lineWidth(0.75).strokeColor(COLORS.navy).stroke();
  doc.fillColor(COLORS.navy).font('Helvetica').fontSize(7.8)
    .text(tpl.companySubtitle || 'Healthcare & Claims Specialists', brandX, 66, { lineBreak: false });

  doc.fillColor(COLORS.navy).font('Helvetica-Bold').fontSize(8)
    .text(tpl.companyTagline || 'Helping Hospitals Grow With Better Care', 24, 86, { lineBreak: false });

  // 3. Top-right contact block
  const iconX = 385;
  const textX = 395;
  const textW = W - textX - 24;
  doc.fillColor(COLORS.body).font('Helvetica').fontSize(8.2);

  drawContactIcon(doc, 'pin', iconX, 29);
  doc.text(tpl.companyAddressLine1 || '', textX, 25, { width: textW });
  if (tpl.companyAddressLine2) {
    doc.text(tpl.companyAddressLine2, textX, 36, { width: textW });
  }

  drawContactIcon(doc, 'mail', iconX, 53);
  doc.text(tpl.companyEmail || '', textX, 49, { width: textW });

  drawContactIcon(doc, 'globe', iconX, 66);
  doc.text(tpl.companyWebsite || '', textX, 62, { width: textW });

  drawContactIcon(doc, 'phone', iconX, 79);
  doc.text(tpl.companyPhone || '', textX, 75, { width: textW });

  // 4. Dual-color horizontal header rule
  const ruleY = 104;
  doc.rect(0, ruleY, W * 0.44, 2.5).fill(COLORS.crimson);
  doc.rect(W * 0.44, ruleY, W * 0.56, 2.5).fill(COLORS.navy);

  // 5. Curved wave footer at bottom
  doc.save();
  // Soft red accent swoosh on bottom-left
  doc.moveTo(0, H - 56)
    .bezierCurveTo(60, H - 22, 165, H - 10, 260, H)
    .lineTo(0, H)
    .closePath()
    .fillColor(COLORS.crimsonBright)
    .fillOpacity(0.85)
    .fill();

  doc.moveTo(0, H - 46)
    .bezierCurveTo(55, H - 18, 145, H - 6, 225, H)
    .lineTo(0, H)
    .closePath()
    .fillColor(COLORS.crimson)
    .fillOpacity(1)
    .fill();

  // Deep navy sweeping wave from bottom-center-left up to right edge
  doc.moveTo(155, H)
    .bezierCurveTo(320, H - 4, 465, H - 24, W, H - 66)
    .lineTo(W, H)
    .closePath()
    .fillColor(COLORS.navy)
    .fillOpacity(1)
    .fill();
  doc.restore();
};

const renderProposalPdf = async (payload = {}, opts = {}) => {
  const tpl = { ...DEFAULT_PROPOSAL_TEMPLATE, ...(payload.template || {}) };
  const logoBuf = opts.logoBuf || null;

  const hospitalName = (payload.hospitalName || 'HOSPITAL NAME').trim();
  const hospitalAddressLine = (payload.hospitalAddressLine || '').trim();
  const showHospitalAddress = Boolean(payload.showHospitalAddress && hospitalAddressLine);
  const proposalDateStr = formatProposalDate(payload.proposalDate);

  const empanelmentApplicationFee = Number(payload.empanelmentApplicationFee ?? tpl.empanelmentApplicationFee ?? 100000);
  const empanelmentPaymentDays = Math.max(1, parseInt(payload.empanelmentPaymentDays ?? tpl.empanelmentPaymentDays ?? 2, 10) || 2);
  const monthlyDueDay = Math.max(1, Math.min(31, parseInt(payload.monthlyDueDay ?? tpl.monthlyDueDay ?? 7, 10) || 7));
  const retractionChargePercent = Number(payload.retractionChargePercent ?? tpl.retractionChargePercent ?? 50);
  const lateFeePercent = Number(payload.lateFeePercent ?? tpl.lateFeePercent ?? 2);
  const additionalPaymentNote = (payload.additionalPaymentNote || '').trim();

  const schedule = buildProposalSchedule(
    payload.hospital || { billingServices: payload.activities || [] },
    {
      rateVersionId: payload.rateVersionId || null,
      proposalDate: payload.proposalDate || null,
      empanelmentApplicationFee,
      customActivities: Array.isArray(payload.activities) ? payload.activities : null,
    }
  );

  const includeEmpanelmentTerms = payload.includeEmpanelmentTerms !== undefined
    ? Boolean(payload.includeEmpanelmentTerms)
    : (schedule.hasEmpanelmentActivity || empanelmentApplicationFee > 0);
  const includeTpaTerms = payload.includeTpaTerms !== undefined
    ? Boolean(payload.includeTpaTerms)
    : (schedule.hasTpaActivity || schedule.activities.length === 0);

  const includeVentures = payload.includeVentures !== false;
  const ventures = Array.isArray(payload.ventures) ? payload.ventures.filter((v) => String(v || '').trim()) : tpl.ventures;

  const signatoryName = (payload.signatoryName || tpl.signatoryName || 'Mr. Fenil Panwala').trim();
  const signatoryTitle = (payload.signatoryTitle || tpl.signatoryTitle || 'Founder & CEO').trim();
  const signatoryCompany = (payload.signatoryCompany || tpl.signatoryCompany || 'First Care Consultancy').trim();
  const signatoryPhone = (payload.signatoryPhone || tpl.signatoryPhone || tpl.companyPhone || '+91 93764 67973').trim();

  return new Promise((resolve, reject) => {
    try {
      const doc = new PDFDocument({
        size: 'A4',
        margin: 0,
        bufferPages: true,
        info: {
          Title: `Proposal - ${hospitalName}`,
          Author: signatoryCompany,
        },
      });
      const chunks = [];
      doc.on('data', (c) => chunks.push(c));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      const W = doc.page.width;   // 595.28
      const H = doc.page.height;  // 841.89
      const PAD = 42;
      const RIGHT = W - PAD;
      const CW = RIGHT - PAD;
      const CONTENT_TOP = 122;
      const LIMIT_Y = H - 80;

      let y = CONTENT_TOP;

      const startNewPage = () => {
        doc.addPage({ size: 'A4', margin: 0 });
        drawHeaderFooterAndWatermark(doc, tpl, logoBuf);
        y = CONTENT_TOP;
      };

      const ensureSpace = (neededHeight) => {
        if (y + neededHeight > LIMIT_Y) {
          startNewPage();
          return true;
        }
        return false;
      };

      const drawRule = (gapTop = 8, gapBottom = 10) => {
        y += gapTop;
        doc.moveTo(PAD, y).lineTo(RIGHT, y).lineWidth(0.6).strokeColor(COLORS.rule).stroke();
        y += gapBottom;
      };

      const drawSectionHeading = (title) => {
        doc.fillColor(COLORS.blue).font('Helvetica-Bold').fontSize(11)
          .text(title, PAD, y, { width: CW });
        y = doc.y + 5;
      };

      const drawCenteredBannerTitle = (title) => {
        doc.fillColor(COLORS.blue).font('Helvetica-Bold').fontSize(14.5);
        const tw = doc.widthOfString(title);
        const centerX = W / 2;
        const textStartX = centerX - tw / 2;
        const textEndX = centerX + tw / 2;
        doc.text(title, PAD, y, { width: CW, align: 'center' });
        const lineY = y + 20;
        if (textStartX - PAD > 24) {
          doc.moveTo(PAD + 20, lineY).lineTo(textStartX - 10, lineY).lineWidth(0.7).strokeColor(COLORS.blue).stroke();
          doc.moveTo(textEndX + 10, lineY).lineTo(RIGHT - 20, lineY).lineWidth(0.7).strokeColor(COLORS.blue).stroke();
        }
        y = doc.y + 12;
      };

      // Draw page 1 header/watermark/footer
      drawHeaderFooterAndWatermark(doc, tpl, logoBuf);

      // ================================================================
      // PAGE 1: Date, Recipient, Company Profile, About Us, Services, Vision
      // ================================================================
      doc.fillColor(COLORS.blue).font('Helvetica-Bold').fontSize(10)
        .text(`Date:- ${proposalDateStr}`, PAD, y, { width: CW, align: 'right' });
      y = doc.y + 4;

      doc.fillColor(COLORS.blue).font('Helvetica-Bold').fontSize(10.5)
        .text('To,', PAD, y, { width: CW });
      y = doc.y + 10;

      const displayHospital = hospitalName.endsWith('.') ? hospitalName.toUpperCase() : `${hospitalName.toUpperCase()}.`;
      doc.fillColor(COLORS.blue).font('Helvetica-Bold').fontSize(11)
        .text(displayHospital, PAD, y, { width: CW });
      y = doc.y;
      if (showHospitalAddress) {
        doc.fillColor(COLORS.muted).font('Helvetica').fontSize(9.5)
          .text(hospitalAddressLine, PAD, y + 3, { width: CW });
        y = doc.y;
      }
      drawRule(10, 12);

      drawSectionHeading(`${tpl.companyBrandFirst} ${tpl.companyBrandSecond}`.trim());
      doc.font('Helvetica-Bold').fontSize(10).fillColor(COLORS.ink).text('Established: ', PAD, y, { continued: true });
      doc.font('Helvetica').text(tpl.established || '2021');
      y = doc.y + 2;
      doc.font('Helvetica-Bold').fontSize(10).fillColor(COLORS.ink).text('Location: ', PAD, y, { continued: true });
      doc.font('Helvetica').text(tpl.location || 'Surat, Gujarat');
      y = doc.y;
      drawRule(12, 12);

      drawSectionHeading('About Us');
      doc.fillColor(COLORS.body).font('Helvetica').fontSize(10)
        .text(tpl.aboutUs, PAD, y, { width: CW, lineGap: 2.2, align: 'left' });
      y = doc.y;
      drawRule(12, 12);

      drawSectionHeading('Our Services');
      const bulletIndent = PAD + 16;
      const textIndent = PAD + 28;
      const bulletTextW = RIGHT - textIndent;
      (tpl.ourServices || []).forEach((item) => {
        ensureSpace(26);
        doc.circle(bulletIndent + 2, y + 5.5, 2).fillColor(COLORS.ink).fill();
        doc.fillColor(COLORS.ink).font('Helvetica-Bold').fontSize(9.8)
          .text(`${item.title}: `, textIndent, y, { width: bulletTextW, continued: true, lineGap: 1.8 });
        doc.fillColor(COLORS.body).font('Helvetica')
          .text(item.description, { width: bulletTextW, lineGap: 1.8 });
        y = doc.y + 3;
      });
      drawRule(10, 12);

      ensureSpace(64);
      drawSectionHeading('Our Vision');
      doc.fillColor(COLORS.body).font('Helvetica').fontSize(10)
        .text(tpl.ourVision, PAD, y, { width: CW, lineGap: 2.2 });

      // ================================================================
      // PAGE 2: Mission, Team, Schedule of Project Activities + Slab Tables
      // ================================================================
      startNewPage();

      drawSectionHeading('Our Mission');
      doc.fillColor(COLORS.body).font('Helvetica').fontSize(10)
        .text(tpl.ourMission, PAD, y, { width: CW, lineGap: 2.2 });
      y = doc.y;
      drawRule(12, 12);

      drawSectionHeading('Our Team');
      doc.fillColor(COLORS.body).font('Helvetica').fontSize(10)
        .text(tpl.ourTeam, PAD, y, { width: CW, lineGap: 2.2 });
      y = doc.y;
      drawRule(12, 14);

      drawCenteredBannerTitle('Schedule of Project Activities');

      // Main Project Activity | Rate table
      const col1W = Math.round(CW * 0.58);
      const col2W = CW - col1W;

      const drawMainTableHeader = () => {
        const headerH = 34;
        doc.rect(PAD, y, col1W, headerH).lineWidth(0.9).strokeColor(COLORS.body).stroke();
        doc.rect(PAD + col1W, y, col2W, headerH).lineWidth(0.9).strokeColor(COLORS.body).stroke();
        doc.fillColor(COLORS.blue).font('Helvetica').fontSize(10.5)
          .text('Project Activity', PAD + 8, y + 11, { width: col1W - 16, align: 'center' });
        doc.text('Rate', PAD + col1W + 8, y + 11, { width: col2W - 16, align: 'center' });
        y += headerH;
      };

      ensureSpace(70);
      drawMainTableHeader();

      if (schedule.activities.length === 0) {
        const emptyH = 40;
        doc.rect(PAD, y, CW, emptyH).lineWidth(0.9).strokeColor(COLORS.body).stroke();
        doc.fillColor(COLORS.muted).font('Helvetica').fontSize(9.5)
          .text('No project activities configured for this hospital yet.', PAD + 10, y + 14, { width: CW - 20, align: 'center' });
        y += emptyH;
      } else {
        schedule.activities.forEach((act) => {
          doc.font('Helvetica-Bold').fontSize(10);
          const nameH = doc.heightOfString(act.serviceName, { width: col1W - 20, align: 'center' });
          const subH = act.subtitle
            ? doc.heightOfString(act.subtitle, { width: col1W - 20, align: 'center' }) + 3
            : 0;
          const leftContentH = nameH + subH;

          const rateH = doc.heightOfString(act.rateText || '-', { width: col2W - 20, align: 'center' });
          const rateSubH = act.rateSubText
            ? doc.heightOfString(act.rateSubText, { width: col2W - 20, align: 'center' }) + 4
            : 0;
          const rightContentH = rateH + rateSubH;

          const rowH = Math.max(42, Math.max(leftContentH, rightContentH) + 18);
          if (ensureSpace(rowH)) {
            drawMainTableHeader();
          }

          doc.rect(PAD, y, col1W, rowH).lineWidth(0.9).strokeColor(COLORS.body).stroke();
          doc.rect(PAD + col1W, y, col2W, rowH).lineWidth(0.9).strokeColor(COLORS.body).stroke();

          // Left cell vertically centered
          const leftStartY = y + (rowH - leftContentH) / 2;
          doc.fillColor(COLORS.ink).font('Helvetica-Bold').fontSize(10)
            .text(act.serviceName, PAD + 10, leftStartY, { width: col1W - 20, align: 'center' });
          if (act.subtitle) {
            doc.fillColor(COLORS.ink).font('Helvetica-Bold').fontSize(9.2)
              .text(act.subtitle, PAD + 10, leftStartY + nameH + 3, { width: col1W - 20, align: 'center' });
          }

          // Right cell vertically centered
          const rightStartY = y + (rowH - rightContentH) / 2;
          doc.fillColor(COLORS.ink).font('Helvetica-Bold').fontSize(10)
            .text(act.rateText || '-', PAD + col1W + 10, rightStartY, {
              width: col2W - 20,
              align: 'center',
              underline: act.billingType === 'fixed_onetime' && act.overLimitInsuranceWise,
            });
          if (act.rateSubText) {
            doc.fillColor(COLORS.ink).font('Helvetica-Bold').fontSize(9.5)
              .text(act.rateSubText, PAD + col1W + 10, rightStartY + rateH + 4, {
                width: col2W - 20,
                align: 'center',
                underline: act.rateSubText.startsWith('*'),
              });
          }

          y += rowH;
        });
      }

      y += 16;

      // Render Slab Sub-Tables
      schedule.slabTables.forEach((st, stIdx) => {
        if (schedule.slabTables.length > 1) {
          ensureSpace(26);
          doc.fillColor(COLORS.blue).font('Helvetica-Bold').fontSize(10)
            .text(`${st.serviceName} — Slab Rate Schedule`, PAD, y, { width: CW, align: 'center' });
          y = doc.y + 6;
        }

        const sCol1 = 56;
        const sCol2 = 174;
        const sCol3 = 160;
        const slabW = sCol1 + sCol2 + sCol3;
        const slabX = (W - slabW) / 2;
        const sRowH = 22;

        const drawSlabHeader = () => {
          doc.rect(slabX, y, sCol1, sRowH).lineWidth(0.8).strokeColor(COLORS.tableBlue).stroke();
          doc.rect(slabX + sCol1, y, sCol2, sRowH).lineWidth(0.8).strokeColor(COLORS.tableBlue).stroke();
          doc.rect(slabX + sCol1 + sCol2, y, sCol3, sRowH).lineWidth(0.8).strokeColor(COLORS.tableBlue).stroke();

          doc.fillColor(COLORS.blue).font('Helvetica').fontSize(8.8);
          doc.text('S.NO.', slabX + 4, y + 6.5, { width: sCol1 - 8, align: 'center' });
          doc.text(st.basisHeader, slabX + sCol1 + 4, y + 6.5, { width: sCol2 - 8, align: 'center' });
          doc.text('OUR CHARGES (RS.) PER FILE', slabX + sCol1 + sCol2 + 4, y + 6.5, { width: sCol3 - 8, align: 'center' });
          y += sRowH;
        };

        ensureSpace(sRowH * 2 + 10);
        drawSlabHeader();

        st.rows.forEach((row) => {
          if (ensureSpace(sRowH)) {
            drawSlabHeader();
          }
          doc.rect(slabX, y, sCol1, sRowH).lineWidth(0.8).strokeColor(COLORS.tableBlue).stroke();
          doc.rect(slabX + sCol1, y, sCol2, sRowH).lineWidth(0.8).strokeColor(COLORS.tableBlue).stroke();
          doc.rect(slabX + sCol1 + sCol2, y, sCol3, sRowH).lineWidth(0.8).strokeColor(COLORS.tableBlue).stroke();

          doc.fillColor(COLORS.ink).font('Helvetica').fontSize(9.5)
            .text(row.sno, slabX + 4, y + 6, { width: sCol1 - 8, align: 'center' });
          doc.font('Helvetica-Bold')
            .text(row.rangeLabel, slabX + sCol1 + 4, y + 6, { width: sCol2 - 8, align: 'center' });
          doc.text(row.priceLabel, slabX + sCol1 + sCol2 + 4, y + 6, { width: sCol3 - 8, align: 'center' });
          y += sRowH;
        });

        if (st.incrementalNote) {
          y += 12;
          ensureSpace(46);
          doc.fillColor(COLORS.blue).font('Helvetica').fontSize(10.5)
            .text('Please take note of the following:', PAD, y, { width: CW, align: 'center' });
          y = doc.y + 8;
          doc.fillColor(COLORS.blue).font('Helvetica-Bold').fontSize(10.5)
            .text(st.incrementalNote, PAD + 20, y, { width: CW - 40, align: 'center', lineGap: 2 });
          y = doc.y;
        }

        if (stIdx < schedule.slabTables.length - 1) {
          y += 14;
        }
      });

      // ================================================================
      // PAGE 3: Payment Terms & Conditions
      // ================================================================
      startNewPage();

      doc.fillColor(COLORS.blue).font('Helvetica-Bold').fontSize(11.5)
        .text('Payment Terms & Conditions', PAD, y, { width: CW });
      y = doc.y + 12;

      let secNum = 1;

      const drawBulletBoldLead = (lead, rest, boldPhrase = '') => {
        ensureSpace(34);
        const bx = PAD + 18;
        const tx = PAD + 30;
        const tw = RIGHT - tx;
        doc.circle(bx, y + 5.5, 2).fillColor(COLORS.ink).fill();
        if (lead) {
          doc.fillColor(COLORS.ink).font('Helvetica-Bold').fontSize(10)
            .text(lead, tx, y, { width: tw });
          y = doc.y + 3;
        }
        if (boldPhrase && rest.includes(boldPhrase)) {
          const [before, after] = rest.split(boldPhrase);
          doc.fillColor(COLORS.body).font('Helvetica').fontSize(10)
            .text(before, tx, y, { width: tw, continued: true, lineGap: 2 });
          doc.font('Helvetica-Bold').text(boldPhrase, { continued: true, lineGap: 2 });
          doc.font('Helvetica').text(after, { width: tw, lineGap: 2 });
        } else {
          doc.fillColor(COLORS.body).font('Helvetica').fontSize(10)
            .text(rest, tx, y, { width: tw, lineGap: 2 });
        }
        y = doc.y + 6;
      };

      if (includeEmpanelmentTerms) {
        ensureSpace(120);
        doc.fillColor(COLORS.blue).font('Helvetica-Bold').fontSize(11)
          .text(`${secNum++}.  Hospital Empanelment`, PAD, y, { width: CW });
        y = doc.y + 8;

        // Empanelment Application Service Charge
        ensureSpace(64);
        doc.circle(PAD + 18, y + 5.5, 2).fillColor(COLORS.ink).fill();
        doc.fillColor(COLORS.ink).font('Helvetica-Bold').fontSize(10)
          .text('Empanelment Application Service Charge:', PAD + 30, y, { width: RIGHT - PAD - 30 });
        y = doc.y + 3;
        if (empanelmentApplicationFee > 0) {
          const feeStr = `Rs. ${formatIndianInt(empanelmentApplicationFee)}/-`;
          doc.fillColor(COLORS.body).font('Helvetica').fontSize(10)
            .text(
              `A one-time non-refundable application fee of ${feeStr} will be applicable. This covers documentation, coordination, and processing support.`,
              PAD + 30,
              y,
              { width: RIGHT - PAD - 30, lineGap: 2 }
            );
          y = doc.y + 3;
          doc.fillColor(COLORS.ink).font('Helvetica-Oblique').fontSize(9.8)
            .text('Note: ', PAD + 30, y, { width: RIGHT - PAD - 30, continued: true, lineGap: 2 });
          doc.font('Helvetica').fillColor(COLORS.body)
            .text('All individual empanelment tie-up charges with insurance companies/TPAs shall be charged separately as per mutually agreed rates.', { lineGap: 2 });
          y = doc.y + 8;
        } else {
          doc.fillColor(COLORS.body).font('Helvetica').fontSize(10)
            .text(
              'One-time application charges are waived. All individual empanelment tie-up charges with insurance companies/TPAs shall be charged separately as per mutually agreed rates.',
              PAD + 30,
              y,
              { width: RIGHT - PAD - 30, lineGap: 2 }
            );
          y = doc.y + 8;
        }

        drawBulletBoldLead(
          'Empanelment Charges:',
          `Upon successful empanelment and issuance of the official welcome letter from the respective insurance company/TPA, per-company service charges will be invoiced separately as per the agreed rate structure. Payment must be made within ${empanelmentPaymentDays} working ${empanelmentPaymentDays === 1 ? 'day' : 'days'} from the date of invoice.`
        );
        drawRule(6, 12);
      }

      if (includeTpaTerms) {
        ensureSpace(110);
        doc.fillColor(COLORS.blue).font('Helvetica-Bold').fontSize(11)
          .text(`${secNum++}.  TPA Desk Services`, PAD, y, { width: CW });
        y = doc.y + 8;

        drawBulletBoldLead(
          'Monthly Billing:',
          `A consolidated invoice for all processed claims will be generated on a monthly basis. Payment must be cleared on or before the ${ordinalDay(monthlyDueDay)} day of the following month to ensure uninterrupted services.`
        );

        drawBulletBoldLead(
          'Claim Retraction Charges:',
          `In case any claim is withdrawn after submission (whether by the hospital or insurance company/TPA), ${retractionChargePercent}% of the applicable service charges will be levied per claim.`
        );
        drawRule(6, 12);
      }

      ensureSpace(90);
      doc.fillColor(COLORS.blue).font('Helvetica-Bold').fontSize(11)
        .text(`${secNum++}.  Delay & Default Clause:`, PAD, y, { width: CW });
      y = doc.y + 8;

      drawBulletBoldLead(
        '',
        'Any delay in payment beyond the due date may result in temporary suspension of services until outstanding dues are cleared.',
        'temporary suspension of services'
      );

      drawBulletBoldLead(
        '',
        `A late payment charge of ${lateFeePercent}% per month may be applicable on overdue amounts.`,
        `${lateFeePercent}% per month`
      );

      if (additionalPaymentNote) {
        ensureSpace(45);
        y += 4;
        doc.fillColor(COLORS.ink).font('Helvetica-Bold').fontSize(10)
          .text('Additional Terms:', PAD, y, { width: CW });
        y = doc.y + 3;
        doc.fillColor(COLORS.body).font('Helvetica').fontSize(9.8)
          .text(additionalPaymentNote, PAD, y, { width: CW, lineGap: 2 });
        y = doc.y;
      }

      drawRule(8, 10);

      // ================================================================
      // PAGE 4: Important Notes + Operational Requirements
      // ================================================================
      startNewPage();

      doc.fillColor(COLORS.blue).font('Helvetica-Bold').fontSize(11)
        .text(`${secNum++}.  Important Notes`, PAD, y, { width: CW });
      y = doc.y + 10;

      (tpl.importantNotes || []).forEach((note, idx) => {
        ensureSpace(34);
        const numX = PAD + 14;
        const tx = PAD + 30;
        const tw = RIGHT - tx;
        doc.fillColor(COLORS.ink).font('Helvetica').fontSize(10)
          .text(`${idx + 1}.`, numX, y);
        doc.font('Helvetica-Bold').text(`${note.title}: `, tx, y, { width: tw, continued: true, lineGap: 2 });
        doc.fillColor(COLORS.body).font('Helvetica').text(note.description, { width: tw, lineGap: 2 });
        y = doc.y + 6;
      });

      drawRule(10, 14);

      ensureSpace(110);
      doc.fillColor(COLORS.blue).font('Helvetica-Bold').fontSize(11)
        .text(`${secNum++}.  Operational Requirements & Responsibility Clause`, PAD, y, { width: CW });
      y = doc.y + 10;

      (tpl.operationalRequirements || []).forEach((reqText) => {
        ensureSpace(32);
        const bx = PAD + 18;
        const tx = PAD + 30;
        const tw = RIGHT - tx;
        doc.circle(bx, y + 5.5, 2).fillColor(COLORS.ink).fill();
        doc.fillColor(COLORS.body).font('Helvetica').fontSize(10)
          .text(reqText, tx, y, { width: tw, lineGap: 2 });
        y = doc.y + 6;
      });

      // ================================================================
      // PAGES 5+: Our Successful Ventures + Contact Block
      // ================================================================
      if (includeVentures && ventures.length > 0) {
        startNewPage();

        drawCenteredBannerTitle(tpl.venturesHeading || 'Our Successful Ventures');

        doc.fillColor(COLORS.ink).font('Helvetica').fontSize(10.5)
          .text(tpl.venturesIntro || 'A summary of our most recent and exciting projects can be found below:', PAD, y, { width: CW, align: 'center' });
        y = doc.y + 12;

        doc.fillColor(COLORS.ink).font('Helvetica-Bold').fontSize(10.5)
          .text(tpl.venturesSubheading || '(Insurance Companies Tie-up / TPA Desk / NABH / Govt. Yojana Tie-up)', PAD, y, {
            width: CW,
            align: 'center',
            underline: true,
          });
        y = doc.y + 12;

        const vCol1 = 68;
        const vCol2 = CW - vCol1;
        const vRowH = 20;

        const drawVenturesHeader = () => {
          doc.rect(PAD, y, vCol1, vRowH + 2).lineWidth(0.9).strokeColor(COLORS.ink).stroke();
          doc.rect(PAD + vCol1, y, vCol2, vRowH + 2).lineWidth(0.9).strokeColor(COLORS.ink).stroke();
          doc.fillColor(COLORS.ink).font('Helvetica-Bold').fontSize(10)
            .text('Sr.No', PAD + 4, y + 5.5, { width: vCol1 - 8, align: 'center', underline: true });
          doc.text('Hospital Name', PAD + vCol1 + 8, y + 5.5, { width: vCol2 - 16, align: 'center', underline: true });
          y += vRowH + 2;
        };

        ensureSpace(vRowH * 2);
        drawVenturesHeader();

        ventures.forEach((vName, idx) => {
          const cleanName = String(vName || '').trim();
          doc.font('Helvetica').fontSize(9.8);
          const textH = doc.heightOfString(cleanName, { width: vCol2 - 16, align: 'center' });
          const rowH = Math.max(vRowH, textH + 8);
          if (ensureSpace(rowH)) {
            drawVenturesHeader();
          }
          doc.rect(PAD, y, vCol1, rowH).lineWidth(0.8).strokeColor(COLORS.ink).stroke();
          doc.rect(PAD + vCol1, y, vCol2, rowH).lineWidth(0.8).strokeColor(COLORS.ink).stroke();
          doc.fillColor(COLORS.ink).font('Helvetica').fontSize(9.8)
            .text(String(idx + 1), PAD + 4, y + (rowH - 10) / 2, { width: vCol1 - 8, align: 'center' });
          doc.text(cleanName, PAD + vCol1 + 8, y + (rowH - textH) / 2, { width: vCol2 - 16, align: 'center' });
          y += rowH;
        });

        y += 24;
      } else {
        y += 24;
      }

      // Signatory / Contact Block
      ensureSpace(110);
      doc.fillColor(COLORS.ink).font('Helvetica-Bold').fontSize(10.5)
        .text('For further assistance or inquiries, please feel free to contact:', PAD, y, { width: CW });
      y = doc.y + 16;

      doc.fillColor(COLORS.ink).font('Helvetica-Bold').fontSize(10.5)
        .text(signatoryName, PAD, y, { width: CW });
      y = doc.y + 2;
      doc.text(signatoryTitle, PAD, y, { width: CW });
      y = doc.y + 2;
      doc.text(signatoryCompany, PAD, y, { width: CW });
      y = doc.y + 5;

      // Red phone icon + phone number
      doc.save();
      doc.circle(PAD + 7, y + 6, 6.2).fillColor(COLORS.crimsonBright).fill();
      doc.moveTo(PAD + 4.5, y + 3.5)
        .bezierCurveTo(PAD + 3.7, y + 5.8, PAD + 7.2, y + 9.3, PAD + 9.5, y + 8.4)
        .lineWidth(1.9).strokeColor('#ffffff').stroke();
      doc.restore();
      doc.fillColor(COLORS.ink).font('Helvetica-Bold').fontSize(10.5)
        .text(signatoryPhone, PAD + 18, y + 1, { width: CW - 18 });

      doc.end();
    } catch (err) {
      reject(err);
    }
  });
};

module.exports = renderProposalPdf;
