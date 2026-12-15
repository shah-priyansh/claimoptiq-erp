// Hospital seal spots on each built-in pre-auth form, keyed by template id:
// where the hospital's sign & stamp image is printed (see renderPreAuthPdf).
// `p` is the 0-based page; `box` is [x, top, w, h] in PDF points from the
// page's top-left, the same convention as the template placements. Most are
// the form's ruled "Hospital Seal" box; where a form has only a caption, the
// box sits in the free space beside or above it. The image is fitted inside
// the box and drawn with multiply blending, so it may touch printed text.
// Forms sharing a layout (FHPL / Medsave, AKNA / Ericson / Park, Link-K /
// Vidal, Health India / Paramount) share their spots.
const FHPL = [{ p: 2, box: [66, 692, 120, 52] }, { p: 3, box: [135, 722, 120, 50] }];
const AKNA = [{ p: 3, box: [65, 248, 151, 48] }, { p: 5, box: [66, 226, 120, 50] }];
const LINK_K = [{ p: 2, box: [58, 687, 176, 46] }, { p: 3, box: [107, 690, 120, 40] }];
const HEALTH_INDIA = [{ p: 3, box: [86, 190, 160, 62] }, { p: 4, box: [125, 664, 130, 42] }];

module.exports = {
  fhpl: FHPL,
  medsave: FHPL,
  akna: AKNA,
  ericson: AKNA,
  park: AKNA,
  link_k: LINK_K,
  vidal: LINK_K,
  health_india: HEALTH_INDIA,
  paramount: HEALTH_INDIA,
  acko: [{ p: 3, box: [62, 286, 120, 48] }, { p: 4, box: [135, 336, 110, 48] }],
  aditya_birla: [{ p: 2, box: [45, 279, 153, 48] }, { p: 3, box: [37, 199, 120, 52] }],
  bajaj: [{ p: 1, box: [58, 393, 200, 41] }],
  care: [{ p: 2, box: [20, 128, 165, 42] }, { p: 2, box: [24, 623, 157, 28] }],
  chola: [{ p: 0, box: [223, 933, 154, 28] }, { p: 1, box: [134, 627, 143, 62] }],
  galaxy: [{ p: 1, box: [43, 727, 118, 46] }, { p: 2, box: [165, 648, 120, 46] }],
  generali: [{ p: 1, box: [410, 258, 110, 40] }, { p: 1, box: [125, 656, 120, 34] }],
  genins: [{ p: 2, box: [103, 478, 118, 36] }, { p: 3, box: [175, 668, 130, 34] }],
  go_digit: [{ p: 2, box: [36, 432, 207, 72] }, { p: 3, box: [30, 514, 120, 52] }],
  good_health: [{ p: 2, box: [110, 769, 168, 46] }, { p: 3, box: [110, 746, 168, 46] }],
  hdfc_ergo: [{ p: 1, box: [40, 101, 150, 38] }, { p: 1, box: [37, 573, 155, 40] }],
  health_assist: [{ p: 0, box: [168, 737, 123, 34] }, { p: 1, box: [125, 560, 150, 40] }],
  heritage: [{ p: 3, box: [72, 208, 203, 82] }, { p: 5, box: [100, 185, 130, 56] }],
  hitpa: [{ p: 2, box: [46, 707, 210, 75] }, { p: 3, box: [120, 752, 120, 32] }],
  icici_lombard: [{ p: 2, box: [45, 135, 140, 44] }],
  iffco_tokio: [{ p: 1, box: [231, 63, 106, 28] }, { p: 1, box: [50, 252, 100, 30] }],
  indusind: [{ p: 2, box: [420, 578, 130, 44] }],
  liberty: [{ p: 1, box: [57, 174, 142, 36] }, { p: 2, box: [51, 673, 120, 52] }],
  magma: [{ p: 2, box: [40, 448, 141, 54] }, { p: 3, box: [40, 480, 141, 54] }],
  manipal_cigna: [{ p: 1, box: [105, 448, 180, 42] }, { p: 2, box: [102, 316, 172, 60] }],
  md_india: [{ p: 3, box: [66, 230, 198, 72] }, { p: 5, box: [150, 214, 140, 50] }],
  medi_assist: [{ p: 1, box: [80, 688, 212, 38] }],
  narayana: [{ p: 2, box: [77, 399, 207, 36] }],
  navi: [{ p: 0, box: [278, 882, 187, 32] }, { p: 1, box: [180, 376, 145, 34] }],
  niva_bupa: [{ p: 1, box: [160, 757, 105, 32] }, { p: 2, box: [96, 657, 108, 32] }],
  raheja_qbe: [{ p: 2, box: [32, 682, 163, 82] }, { p: 4, box: [39, 94, 120, 52] }],
  raksha: [{ p: 3, box: [114, 228, 108, 48] }, { p: 5, box: [228, 247, 120, 44] }],
  royal_sundaram: [{ p: 1, box: [470, 692, 120, 48] }, { p: 2, box: [30, 469, 138, 46] }],
  sbi_general: [{ p: 2, box: [93, 470, 160, 36] }],
  shriram: [{ p: 2, box: [74, 337, 152, 52] }, { p: 3, box: [46, 348, 180, 52] }],
  star_health: [{ p: 3, box: [121, 290, 183, 72] }, { p: 5, box: [118, 465, 110, 51] }],
  tata_aig: [{ p: 2, box: [22, 124, 172, 32] }, { p: 2, box: [22, 679, 170, 30] }],
  universal_sompo: [{ p: 1, box: [54, 402, 118, 42] }, { p: 2, box: [114, 307, 142, 28] }],
  volo: [{ p: 3, box: [69, 243, 146, 58] }, { p: 5, box: [150, 250, 120, 44] }],
  zuno: [{ p: 1, box: [311, 495, 115, 44] }, { p: 2, box: [240, 699, 115, 42] }],
  zurich_kotak: [{ p: 1, box: [74, 753, 115, 38] }, { p: 2, box: [74, 586, 115, 38] }],
  gipsa: [{ p: 0, box: [300, 630, 150, 60] }],
};
