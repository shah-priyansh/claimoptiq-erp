// Stamps a claim's pre-auth values onto an insurer/TPA's blank cashless form.
// Nearly every form is a flat (non-fillable) PDF, so each template lists
// absolute placements. Coordinates are in PDF points with a TOP-LEFT origin
// (as reported by `pdftotext -bbox`); `p` is the 0-based page index.
//
// Placement kinds:
//   text  { k, p, x, y, w, size?, lines?, lh?, fmt? }   y = text baseline
//   tick  { k, p, box: [x, top, w, h], eq | has | present }
//          ticks when value === eq, array includes `has`, or (present) any value
//   any placement may add clear: [x, top, w, h] to white out grey placeholder
//   text (e.g. "DD/MM/YYYY") before drawing.
//   cells { k, p, cells: { x, top, h, pitch, n } | [...segments], fmt?, align? }
//          one character per printed box; an array of segments continues the
//          value onto the next row. Values longer than all boxes fall back to
//          shrunk plain text across the first segment.
//
// The hospital's sign & stamp image (Hospital.signStampFile) goes into each
// of the form's hospital seal spots, listed per template in ./seals.js.
const fs = require('fs');
const path = require('path');
const { PDFDocument, PDFDict, PDFName, StandardFonts, BlendMode, rgb } = require('pdf-lib');
const { buildPreAuthValues } = require('./values');
const SEALS = require('./seals');

const INK = rgb(0.05, 0.1, 0.4);
const DEFAULT_SIZE = 9;
const MIN_SIZE = 5;

const pad2 = (n) => String(n).padStart(2, '0');
const ymdParts = (s) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s || ''));
  return m ? { y: m[1], m: m[2], d: m[3] } : null;
};

// Value formatters, referenced by name from template placements.
const FORMATS = {
  dmy: (v) => { const p = ymdParts(v); return p ? `${p.d}/${p.m}/${p.y}` : ''; },
  dmyDigits: (v) => { const p = ymdParts(v); return p ? `${p.d}${p.m}${p.y}` : ''; },
  // Two-digit-year date boxes (D D M M Y Y).
  dmyShortDigits: (v) => { const p = ymdParts(v); return p ? `${p.d}${p.m}${p.y.slice(2)}` : ''; },
  hhmm: (v) => String(v || '').replace(/[^\d]/g, '').slice(0, 4),
  // Phone numbers etc. in one-digit boxes (drops spaces / dashes).
  digits: (v) => String(v || '').replace(/[^\d]/g, ''),
  // Single parts, for forms that print _DD_ _MM_ _YYYY_ / _HH_ _MM_ as separate blanks.
  dd: (v) => (ymdParts(v)?.d || ''),
  mm: (v) => (ymdParts(v)?.m || ''),
  yyyy: (v) => (ymdParts(v)?.y || ''),
  hh: (v) => (/^(\d{1,2}):/.exec(String(v || ''))?.[1] || ''),
  min: (v) => (/:(\d{2})/.exec(String(v || ''))?.[1] || ''),
  // "YYYY-MM" month-year (chronic illness since) -> "MM/YYYY" or "MMYY".
  my: (v) => { const m = /^(\d{4})-(\d{2})/.exec(String(v || '')); return m ? `${m[2]}/${m[1]}` : String(v || ''); },
  mmyy: (v) => { const m = /^(\d{4})-(\d{2})/.exec(String(v || '')); return m ? `${m[2]}${m[1].slice(2)}` : ''; },
  myDigits: (v) => { const m = /^(\d{4})-(\d{2})/.exec(String(v || '')); return m ? `${m[2]}${m[1]}` : ''; },
  money: (v) => {
    const n = Number(String(v || '').replace(/[^\d.]/g, ''));
    return n ? Math.round(n).toLocaleString('en-IN') : '';
  },
  moneyDigits: (v) => {
    const n = Number(String(v || '').replace(/[^\d.]/g, ''));
    return n ? String(Math.round(n)) : '';
  },
  // Age as YY MM DD boxes (days unknown -> 00).
  ageYymmdd: (_, vals) => (vals.ageYears ? `${pad2(Math.min(+vals.ageYears, 99))}${pad2(+vals.ageMonths || 0)}00` : ''),
  // Duration in days as YY MM DD boxes.
  daysYymmdd: (v) => {
    const d = Number(v);
    if (!d) return '';
    return `${pad2(Math.min(Math.floor(d / 365), 99))}${pad2(Math.floor((d % 365) / 30))}${pad2(d % 365 % 30)}`;
  },
  age: (_, vals) => (vals.ageYears ? `${vals.ageYears} Y${vals.ageMonths ? ` ${vals.ageMonths} M` : ''}` : ''),
  ageSex: (_, vals) => {
    const sex = { male: 'M', female: 'F', third: 'TG' }[vals.gender] || '';
    return [vals.ageYears ? `${vals.ageYears} Y` : '', sex].filter(Boolean).join(' / ');
  },
  // Maternity G / P / L / A as one line, for forms without separate blanks.
  gpla: (_, vals) => (['matG', 'matP', 'matL', 'matA'].some((k) => vals[k])
    ? ['G', 'P', 'L', 'A'].map((l) => `${l}${vals[`mat${l}`] || '-'}`).join(' ')
    : ''),
  yesNo: (v) => (v === 'yes' ? 'YES' : v === 'no' ? 'NO' : ''),
  lower: (v) => String(v || '').toLowerCase(),
  // Pre-printed form text that only needs the option label, e.g. drug route.
  label: (v, _, pl) => (pl.labels && pl.labels[v]) || String(v || ''),
};

// Standard 14 fonts only encode WinAnsi; map common typography and drop the rest.
const toWinAnsi = (s) => String(s)
  .replace(/[‘’]/g, "'").replace(/[“”]/g, '"')
  .replace(/[–—]/g, '-').replace(/…/g, '...')
  .replace(/[\r\n\t]+/g, ' ')
  .replace(/[^\x20-\x7E\xA0-\xFF]/g, '');

const resolve = (pl, vals) => {
  const raw = vals[pl.k];
  let s = pl.fmt ? FORMATS[pl.fmt](raw, vals, pl) : raw;
  if (Array.isArray(s)) s = s.join(', ');
  s = toWinAnsi(s == null ? '' : s).trim();
  // Forms ask for BLOCK LETTERS; emails stay as typed.
  return pl.upper === false || pl.fmt === 'lower' ? s : s.toUpperCase();
};

// PDF y of the page's top edge. Template coordinates are measured from the
// top of the MediaBox, which doesn't always start at y = 0 (e.g. Narayana's
// starts at 9.33).
const pageTop = (page) => { const mb = page.getMediaBox(); return mb.y + mb.height; };

const wrap = (font, text, size, width) => {
  const words = text.split(/\s+/);
  const lines = [];
  let cur = '';
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (font.widthOfTextAtSize(next, size) <= width || !cur) cur = next;
    else { lines.push(cur); cur = w; }
  }
  if (cur) lines.push(cur);
  return lines;
};

const drawText = (page, font, pl, text) => {
  const H = pageTop(page);
  const maxLines = pl.lines || 1;
  const lh = pl.lh || 11;
  let size = pl.size || DEFAULT_SIZE;
  let lines = [text];
  if (pl.w) {
    // Shrink until the text fits in the allowed lines (or hits the floor).
    for (; size >= MIN_SIZE; size -= 0.5) {
      lines = maxLines > 1 ? wrap(font, text, size, pl.w) : [text];
      if (lines.length <= maxLines && lines.every((l) => font.widthOfTextAtSize(l, size) <= pl.w)) break;
    }
    size = Math.max(size, MIN_SIZE);
    lines = lines.slice(0, maxLines);
  }
  lines.forEach((line, i) => {
    page.drawText(line, { x: pl.x, y: H - pl.y - i * lh, size, font, color: INK });
  });
};

const whiteOut = (page, [x, top, w, h]) => {
  page.drawRectangle({ x, y: pageTop(page) - top - h, width: w, height: h, color: rgb(1, 1, 1) });
};

const drawTick = (page, [x, top, w, h]) => {
  const H = pageTop(page);
  const cx = x + w / 2, cy = H - top - h / 2;
  const s = Math.min(w, h) * 0.32;
  const opts = { thickness: 1.4, color: INK };
  page.drawLine({ start: { x: cx - s, y: cy }, end: { x: cx - s * 0.3, y: cy - s * 0.8 }, ...opts });
  page.drawLine({ start: { x: cx - s * 0.3, y: cy - s * 0.8 }, end: { x: cx + s * 1.1, y: cy + s }, ...opts });
};

const drawCells = (page, font, pl, text) => {
  const H = pageTop(page);
  const segs = Array.isArray(pl.cells) ? pl.cells : [pl.cells];
  const capacity = segs.reduce((n, s) => n + s.n, 0);
  if (text.length > capacity) {
    // Too long for the boxes — blank out the first row's dividers and print
    // it as one line of (shrunk) text across the whole row instead.
    const s0 = segs[0];
    const rowW = s0.pitch * (s0.n - 1) + (s0.cw || s0.pitch);
    whiteOut(page, [s0.x + 0.8, s0.top + 0.8, rowW - 1.6, s0.h - 1.6]);
    // Cap the size to the box height so small boxes don't spill into the row above.
    const size = Math.min(pl.size || DEFAULT_SIZE, s0.h * 0.78);
    drawText(page, font, { x: s0.x + 2, y: s0.top + s0.h - (s0.h - size * 0.7) / 2, w: rowW - 4, size }, text);
    return;
  }
  let chars = text.split('');
  if (pl.align === 'right') chars = Array(capacity - chars.length).fill(' ').concat(chars);
  // A row may set its own size (tiny cells); otherwise fit the box height.
  const size = segs[0].size || Math.min(pl.size || DEFAULT_SIZE, segs[0].h - 2);
  let i = 0;
  for (const s of segs) {
    const cellW = s.cw || s.pitch;
    for (let c = 0; c < s.n; c++, i++) {
      const cx = s.x + c * s.pitch;
      // Hide grey placeholder letters (D D M M Y Y ...) printed in the boxes.
      whiteOut(page, [cx + 1, s.top + 1, cellW - 2, s.h - 2]);
      const ch = chars[i];
      if (!ch || ch === ' ') continue;
      const cw = font.widthOfTextAtSize(ch, size);
      page.drawText(ch, {
        x: cx + (cellW - cw) / 2,
        y: H - s.top - s.h + (s.h - size * 0.7) / 2,
        size, font, color: INK,
      });
    }
  }
};

// Embeds the hospital's sign & stamp (PNG / JPG under uploads/), or null.
const embedSignStamp = async (doc, rel) => {
  if (!rel) return null;
  const file = path.join(__dirname, '..', '..', 'uploads', rel);
  if (!fs.existsSync(file)) return null;
  try {
    const bytes = fs.readFileSync(file);
    return /\.png$/i.test(rel) ? await doc.embedPng(bytes) : await doc.embedJpg(bytes);
  } catch {
    return null;
  }
};

// Fits the stamp inside [x, top, w, h], centred. Multiply blending lets the
// form's lines and text show through the scan's white paper.
const drawSeal = (page, img, [x, top, w, h]) => {
  const scale = Math.min(w / img.width, h / img.height);
  const dw = img.width * scale;
  const dh = img.height * scale;
  page.drawImage(img, {
    x: x + (w - dw) / 2,
    y: pageTop(page) - top - h + (h - dh) / 2,
    width: dw,
    height: dh,
    blendMode: BlendMode.Multiply,
  });
};

// `pdfBytes` is the blank form to stamp — the template's built-in copy or the
// master's uploaded one (only when its layout matches; see layoutMatches).
const renderPreAuthPdf = async (claim, template, pdfBytes) => {
  const base = buildPreAuthValues(claim);
  const vals = template.derive ? { ...base, ...template.derive(base) } : base;
  const doc = await PDFDocument.load(pdfBytes, { ignoreEncryption: true });
  // Some supplied PDFs carry leftover fill-in fields (e.g. a stray "0" in a
  // total); viewers draw those above page content, over the stamped values.
  // Drop the form dictionary and each page's widget annotations directly
  // (pdf-lib's removeField throws on widgets without appearance streams).
  doc.catalog.delete(PDFName.of('AcroForm'));
  for (const pg of doc.getPages()) {
    const annots = pg.node.Annots();
    if (!annots) continue;
    const keep = annots.asArray().filter((ref) => {
      const a = doc.context.lookup(ref);
      return !(a instanceof PDFDict) || a.get(PDFName.of('Subtype')) !== PDFName.of('Widget');
    });
    if (keep.length === annots.size()) continue;
    if (keep.length) pg.node.set(PDFName.of('Annots'), doc.context.obj(keep));
    else pg.node.delete(PDFName.of('Annots'));
  }
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const pages = doc.getPages();

  for (const pl of template.placements) {
    const page = pages[pl.p];
    if (!page) continue;
    if (pl.box) {
      const raw = vals[pl.k];
      const on = pl.present ? !!raw
        : pl.has !== undefined ? Array.isArray(raw) && raw.includes(pl.has)
          : raw === pl.eq;
      if (on) drawTick(page, pl.box);
      continue;
    }
    const text = resolve(pl, vals);
    if (!text) continue;
    if (pl.clear) whiteOut(page, pl.clear);
    if (pl.cells) drawCells(page, font, pl, text);
    else drawText(page, font, pl, text);
  }

  const seals = SEALS[template.id] || [];
  const stamp = seals.length ? await embedSignStamp(doc, claim.hospital?.signStampFile) : null;
  if (stamp) {
    for (const { p, box } of seals) if (pages[p]) drawSeal(pages[p], stamp, box);
  }

  return Buffer.from(await doc.save());
};

module.exports = renderPreAuthPdf;
module.exports.FORMATS = FORMATS;
