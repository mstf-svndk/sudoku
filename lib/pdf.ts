import { boxShape, symbol, type Puzzle } from './sudoku.ts';

/**
 * Tiny vector PDF writer for printable worksheets.
 *
 * Latin-1 copy (mark, grid symbols, labels, footer) uses the built-in
 * Helvetica faces, so those lines stay a few bytes each. Student names,
 * titles, stars and hints need Turkish letters (ş, ğ, ı, İ, â) that
 * WinAnsiEncoding cannot address, so an optional embedded TrueType subset
 * (DejaVu Sans) is used through a Type0/Identity-H font.
 */

export type SheetMedal = { name: string; color: [number, number, number] };

export type SheetPuzzle = {
  puzzle: Puzzle;
  label: string;
  /** Plain step line without the title, e.g. "1. Adım · 4×4 Orta". */
  stepLabel?: string;
  /** Page heading with the title, e.g. "1. Adım · 4×4 Orta · Kâşif". */
  heading?: string;
  /** Filled stars (1-5); the rest are printed empty. */
  stars?: number;
  /** Next rung on the ladder; null when the ladder is complete. */
  next?: string | null;
  medal?: SheetMedal | null;
};

export type WorksheetPdfOptions = {
  /** Top-left header. */
  title: string;
  /** Printed at the bottom next to the footer, e.g. "Başlangıç: 9×9 · Kolay". */
  subtitle: string;
  /** Printed at the bottom-left footer. */
  footer: string;
  /**
   * One entry per printed copy. Each name gets the full question set, one
   * after another; empty means a single unnamed copy. At most ten are used.
   */
  studentNames?: string[];
  /** Build the answer key as its own PDF (never appended to the questions). */
  answers?: boolean;
};

export type WorksheetDocuments = {
  questions: Uint8Array;
  answers: Uint8Array | null;
};

const PAGE_W = 595.28;
const PAGE_H = 841.89;
const MARGIN = 44;
const HEADER_TOP = PAGE_H - 30;
const BAND_BASELINE = HEADER_TOP - 22;
const NEXT_BASELINE = BAND_BASELINE - 11;
const HEADER_RULE = NEXT_BASELINE - 7;
const GAP = 16;
const NAME_LIMIT = 40;
const MAX_NAMES = 10;

const num = (value: number) => {
  const rounded = Math.round(value * 100) / 100;
  return Object.is(rounded, -0) ? '0' : String(rounded);
};

/**
 * Windows-1252 covers Latin-1 (byte === code point) but not ş, ğ, ı, İ, so
 * those are transliterated when no embedded font is supplied. Keep built-in
 * (F1/F2) copy free of them where possible.
 */
const TRANSLITERATE: Record<string, string> = {
  'İ': 'I',
  'ı': 'i',
  'ş': 's',
  'Ş': 'S',
  'ğ': 'g',
  'Ğ': 'G',
  '–': '-',
  '—': '-',
  '’': "'",
  '“': '"',
  '”': '"',
  '…': '...',
  '✦': '*',
  '★': '*',
  '☆': '.',
  '→': '>',
};

/** Text as Windows-1252 bytes (one char per byte), before PDF escaping. */
function normalize(text: string) {
  let out = '';
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0x3f;
    if (code < 0x100) out += char;
    else out += TRANSLITERATE[char] ?? '?';
  }
  return out;
}

const escapePdf = (text: string) =>
  text.replace(/[\\()]/g, (char) => `\\${char}`);

const DIGIT_WIDTH = 556;
const UPPER_WIDTH: Record<string, number> = {
  A: 667,
  B: 667,
  C: 722,
  D: 722,
  E: 667,
  F: 611,
  G: 778,
  H: 722,
  I: 278,
  J: 500,
  K: 667,
  L: 556,
  M: 833,
  N: 722,
  O: 778,
  P: 667,
  Q: 778,
  R: 722,
  S: 667,
  T: 611,
  U: 722,
  V: 667,
  W: 944,
  X: 667,
  Y: 667,
  Z: 611,
};

/** Latin-1 letters used in Turkish labels (Helvetica advance widths). */
const LATIN_WIDTH: Record<string, number> = {
  'Ç': 722,
  'ç': 500,
  'Ö': 778,
  'ö': 556,
  'Ü': 722,
  'ü': 556,
  '·': 333,
  '×': 584,
  '°': 400,
  '"': 354,
  "'": 191,
  '!': 278,
  '?': 556,
  '(': 333,
  ')': 333,
};

function charWidth(char: string) {
  if (char >= '0' && char <= '9') return DIGIT_WIDTH;
  if (UPPER_WIDTH[char]) return UPPER_WIDTH[char];
  if (char === ' ') return 278;
  if ('ilj'.includes(char)) return 222;
  if ('mw'.includes(char)) return 833;
  if ('frt'.includes(char)) return 311;
  if (char >= 'a' && char <= 'z') return 528;
  if (char === '.' || char === ',' || char === ':') return 278;
  if (char === '-' || char === '/') return 333;
  return LATIN_WIDTH[char] ?? 500;
}

function textWidth(value: string, size: number) {
  let units = 0;
  for (let i = 0; i < value.length; i++) units += charWidth(value[i]);
  return units * (size / 1000);
}

/* ------------------------------------------------------------------ */
/* Embedded TrueType subset (BMP cmap format 4)                        */
/* ------------------------------------------------------------------ */

export type PdfFont = {
  baseName: string;
  bytes: Uint8Array;
  unitsPerEm: number;
  ascent: number;
  descent: number;
  capHeight: number;
  bbox: [number, number, number, number];
  numGlyphs: number;
  /** Advance width per glyph id, in font units. */
  advances: number[];
  /** Unicode code point -> glyph id. */
  cmap: Map<number, number>;
  /** Glyph id -> first Unicode code point that maps to it. */
  gidToChar: Map<number, number>;
};

const viewOf = (bytes: Uint8Array) =>
  new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

function fontTables(view: DataView) {
  const count = view.getUint16(4);
  const tables = new Map<string, number>();
  for (let i = 0; i < count; i++) {
    const p = 12 + i * 16;
    const tag = String.fromCharCode(
      view.getUint8(p),
      view.getUint8(p + 1),
      view.getUint8(p + 2),
      view.getUint8(p + 3),
    );
    tables.set(tag, view.getUint32(p + 8));
  }
  return tables;
}

function parseCmap(view: DataView, base: number) {
  const cmap = new Map<number, number>();
  const count = view.getUint16(base + 2);
  let sub = -1;
  for (let i = 0; i < count; i++) {
    const p = base + 4 + i * 8;
    const platform = view.getUint16(p);
    const encoding = view.getUint16(p + 2);
    const offset = base + view.getUint32(p + 4);
    if (view.getUint16(offset) !== 4) continue;
    // Windows Unicode BMP (3,1) is preferred; Unicode (0,x) is a fallback.
    if (platform === 3 && encoding === 1) {
      sub = offset;
      break;
    }
    if (platform === 0 && sub < 0) sub = offset;
  }
  if (sub < 0) throw new Error('Fontta Unicode cmap tablosu bulunamadı.');
  const segCount = view.getUint16(sub + 6) / 2;
  const endCodes = sub + 14;
  const startCodes = endCodes + segCount * 2 + 2;
  const idDeltas = startCodes + segCount * 2;
  const idRangeOffsets = idDeltas + segCount * 2;
  for (let i = 0; i < segCount; i++) {
    const end = view.getUint16(endCodes + i * 2);
    const start = view.getUint16(startCodes + i * 2);
    const delta = view.getUint16(idDeltas + i * 2);
    const rangeOffset = view.getUint16(idRangeOffsets + i * 2);
    for (let code = start; code <= end && code !== 0xffff; code++) {
      let gid: number;
      if (rangeOffset === 0) {
        gid = (code + delta) & 0xffff;
      } else {
        const address =
          idRangeOffsets + i * 2 + rangeOffset + (code - start) * 2;
        gid = view.getUint16(address);
        if (gid !== 0) gid = (gid + delta) & 0xffff;
      }
      if (gid !== 0) cmap.set(code, gid);
    }
  }
  return cmap;
}

export function parsePdfFont(bytes: Uint8Array): PdfFont {
  const view = viewOf(bytes);
  const tables = fontTables(view);
  const offsetOf = (tag: string) => {
    const offset = tables.get(tag);
    if (offset === undefined) throw new Error(`Font tablosu yok: ${tag}`);
    return offset;
  };
  const head = offsetOf('head');
  const hhea = offsetOf('hhea');
  const maxp = offsetOf('maxp');
  const hmtx = offsetOf('hmtx');
  const unitsPerEm = view.getUint16(head + 18);
  const bbox: [number, number, number, number] = [
    view.getInt16(head + 36),
    view.getInt16(head + 38),
    view.getInt16(head + 40),
    view.getInt16(head + 42),
  ];
  const numberOfHMetrics = view.getUint16(hhea + 34);
  const numGlyphs = view.getUint16(maxp + 4);
  const advances: number[] = [];
  for (let gid = 0; gid < numGlyphs; gid++) {
    advances.push(
      view.getUint16(hmtx + Math.min(gid, numberOfHMetrics - 1) * 4),
    );
  }
  const cmap = parseCmap(view, offsetOf('cmap'));
  const gidToChar = new Map<number, number>();
  for (const [char, gid] of [...cmap].sort((a, b) => a[0] - b[0])) {
    if (!gidToChar.has(gid)) gidToChar.set(gid, char);
  }
  return {
    baseName: 'DejaVuSans',
    bytes,
    unitsPerEm,
    ascent: view.getInt16(hhea + 4),
    descent: view.getInt16(hhea + 6),
    // DejaVu Sans capital height is 1493/2048 em; the subset has no OS/2 value.
    capHeight: Math.round(unitsPerEm * 0.729),
    bbox,
    numGlyphs,
    advances,
    cmap,
    gidToChar,
  };
}

function glyphOf(font: PdfFont, char: string) {
  const code = char.codePointAt(0) ?? 0;
  return font.cmap.get(code) ?? font.cmap.get(0x3f) ?? 0;
}

function glyphTextWidth(font: PdfFont, value: string, size: number) {
  let units = 0;
  for (const char of value) units += font.advances[glyphOf(font, char)] ?? 0;
  return (units * size) / font.unitsPerEm;
}

function truncateGlyphText(
  font: PdfFont,
  value: string,
  size: number,
  maxWidth: number,
) {
  let text = value;
  while (
    text.length > 1 &&
    glyphTextWidth(font, `${text}…`, size) > maxWidth
  )
    text = text.slice(0, -1);
  return `${text.trimEnd()}…`;
}

function fitPlainText(value: string, baseSize: number, maxWidth: number) {
  let size = baseSize;
  let text = normalize(value);
  while (size > 8 && textWidth(text, size) > maxWidth) size -= 0.5;
  if (textWidth(text, size) > maxWidth) {
    while (text.length > 1 && textWidth(`${text}...`, size) > maxWidth)
      text = text.slice(0, -1);
    text = `${text.trimEnd()}...`;
  }
  return { text, size };
}

function fitGlyphName(
  font: PdfFont,
  value: string,
  baseSize: number,
  maxWidth: number,
) {
  let size = baseSize;
  while (size > 8 && glyphTextWidth(font, value, size) > maxWidth) size -= 0.5;
  const text =
    glyphTextWidth(font, value, size) > maxWidth
      ? truncateGlyphText(font, value, size, maxWidth)
      : value;
  return { text, size };
}

function buildToUnicode(font: PdfFont) {
  const entries = [...font.gidToChar.entries()]
    .filter(([gid]) => gid > 0)
    .sort((a, b) => a[0] - b[0]);
  const blocks: string[] = [];
  for (let i = 0; i < entries.length; i += 100) {
    const slice = entries.slice(i, i + 100);
    blocks.push(
      `${slice.length} beginbfchar\n` +
        slice
          .map(
            ([gid, char]) =>
              `<${gid.toString(16).padStart(4, '0')}> <${char.toString(16).padStart(4, '0')}>`,
          )
          .join('\n') +
        '\nendbfchar',
    );
  }
  return [
    '/CIDInit /ProcSet findresource begin',
    '12 dict begin',
    'begincmap',
    '/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def',
    '/CMapName /Adobe-Identity-UCS def',
    '/CMapType 2 def',
    '1 begincodespacerange',
    '<0000> <FFFF>',
    'endcodespacerange',
    ...blocks,
    'endcmap',
    'CMapName currentdict /CMap defineresource pop',
    'end',
    'end',
  ].join('\n');
}

/* ------------------------------------------------------------------ */
/* Page drawing                                                        */
/* ------------------------------------------------------------------ */

type TextOptions = {
  size?: number;
  bold?: boolean;
  align?: 'left' | 'center' | 'right';
  shade?: number;
  color?: [number, number, number];
  font?: PdfFont;
};

const rgb = (color: [number, number, number]) =>
  `${num(color[0])} ${num(color[1])} ${num(color[2])}`;

class Sheet {
  private ops: string[] = [];

  line(x1: number, y1: number, x2: number, y2: number, width = 0.5) {
    this.ops.push(
      `0 G ${num(width)} w ${num(x1)} ${num(y1)} m ${num(x2)} ${num(y2)} l S`,
    );
  }

  box(x: number, y: number, width: number, height: number, lineWidth = 0.6) {
    this.ops.push(
      `0 G ${num(lineWidth)} w ${num(x)} ${num(y)} ${num(width)} ${num(height)} re S`,
    );
  }

  disc(
    cx: number,
    cy: number,
    radius: number,
    fill: [number, number, number],
    stroke: [number, number, number],
    width = 0.6,
  ) {
    const k = 0.5523 * radius;
    this.ops.push(
      [
        `${num(width)} w`,
        `${rgb(stroke)} RG`,
        `${rgb(fill)} rg`,
        `${num(cx + radius)} ${num(cy)} m`,
        `${num(cx + radius)} ${num(cy + k)} ${num(cx + k)} ${num(cy + radius)} ${num(cx)} ${num(cy + radius)} c`,
        `${num(cx - k)} ${num(cy + radius)} ${num(cx - radius)} ${num(cy + k)} ${num(cx - radius)} ${num(cy)} c`,
        `${num(cx - radius)} ${num(cy - k)} ${num(cx - k)} ${num(cy - radius)} ${num(cx)} ${num(cy - radius)} c`,
        `${num(cx + k)} ${num(cy - radius)} ${num(cx + radius)} ${num(cy - k)} ${num(cx + radius)} ${num(cy)} c`,
        'h B',
      ].join(' '),
    );
  }

  polygon(points: [number, number][], fill: [number, number, number]) {
    const [first, ...rest] = points;
    this.ops.push(
      [
        `${rgb(fill)} rg`,
        `${num(first[0])} ${num(first[1])} m`,
        ...rest.map(([px, py]) => `${num(px)} ${num(py)} l`),
        'h f',
      ].join(' '),
    );
  }

  text(value: string, x: number, y: number, options: TextOptions = {}) {
    const {
      size = 10,
      bold = false,
      align = 'left' as 'left' | 'center' | 'right',
      shade = 0,
      color,
      font,
    } = options;
    if (font) {
      const hex = Array.from(value)
        .map((char) => glyphOf(font, char).toString(16).padStart(4, '0'))
        .join('');
      const width = glyphTextWidth(font, value, size);
      const left =
        align === 'center' ? x - width / 2 : align === 'right' ? x - width : x;
      const fill = color ? `${rgb(color)} rg` : `${num(shade)} g`;
      this.ops.push(
        `BT /F3 ${num(size)} Tf ${fill} ${num(left)} ${num(y)} Td <${hex}> Tj ET`,
      );
      return;
    }
    const normalized = normalize(value);
    const width = textWidth(normalized, size);
    const left =
      align === 'center' ? x - width / 2 : align === 'right' ? x - width : x;
    const fill = color ? `${rgb(color)} rg` : `${num(shade)} g`;
    this.ops.push(
      `BT /${bold ? 'F2' : 'F1'} ${num(size)} Tf ${fill} ${num(left)} ${num(y)} Td (${escapePdf(normalized)}) Tj ET`,
    );
  }

  get content() {
    return this.ops.join('\n');
  }
}

function drawGrid(
  sheet: Sheet,
  puzzle: Puzzle,
  values: number[],
  left: number,
  top: number,
  side: number,
) {
  const size = puzzle.size;
  const [rows, cols] = boxShape(size);
  const cell = side / size;

  for (let i = 0; i <= size; i++) {
    const axis = left + i * cell;
    const line = top - i * cell;
    const thickCol = i % cols === 0;
    const thickRow = i % rows === 0;
    sheet.line(left, line, left + side, line, thickRow ? 1.3 : 0.45);
    sheet.line(axis, top, axis, top - side, thickCol ? 1.3 : 0.45);
  }
  sheet.box(left, top - side, side, side, 1.6);

  const fontSize = Math.min(cell * 0.56, 26);
  for (let i = 0; i < size * size; i++) {
    const value = values[i];
    if (!value) continue;
    const row = Math.floor(i / size);
    const col = i % size;
    const centreX = left + col * cell + cell / 2;
    const centreY = top - row * cell - cell / 2 - fontSize * 0.34;
    sheet.text(symbol(value), centreX, centreY, {
      size: fontSize,
      bold: true,
      align: 'center',
      shade: 0.12,
    });
  }
}

function drawMedal(
  sheet: Sheet,
  cx: number,
  baseline: number,
  medal: SheetMedal,
  board: string,
  font: PdfFont,
) {
  const dark = (factor: number): [number, number, number] => [
    medal.color[0] * factor,
    medal.color[1] * factor,
    medal.color[2] * factor,
  ];
  sheet.polygon(
    [
      [cx - 6.5, baseline + 12],
      [cx - 2.9, baseline + 12],
      [cx - 1.0, baseline + 4.5],
      [cx - 3.4, baseline + 4.5],
    ],
    dark(0.58),
  );
  sheet.polygon(
    [
      [cx + 2.9, baseline + 12],
      [cx + 6.5, baseline + 12],
      [cx + 3.4, baseline + 4.5],
      [cx + 1.0, baseline + 4.5],
    ],
    dark(0.74),
  );
  sheet.disc(cx, baseline + 3.2, 6.5, medal.color, [0.1, 0.1, 0.1], 0.6);
  sheet.text(board, cx, baseline + 1.4, {
    font,
    size: 4.6,
    align: 'center',
    color: [1, 1, 1],
  });
}

function cleanName(value?: string) {
  return (value ?? '').replace(/\s+/g, ' ').trim().slice(0, NAME_LIMIT);
}

function cleanStudentNames(value?: string[]) {
  return (value ?? [])
    .map((name) => cleanName(name))
    .filter(Boolean)
    .slice(0, MAX_NAMES);
}

function chunk<T>(items: T[], size: number) {
  const rows: T[][] = [];
  for (let i = 0; i < items.length; i += size) rows.push(items.slice(i, i + size));
  return rows;
}

function drawPuzzleBand(
  sheet: Sheet,
  item: SheetPuzzle,
  name: string,
  font: PdfFont | null,
) {
  let textX = MARGIN;
  if (item.medal && font) {
    drawMedal(
      sheet,
      MARGIN + 7,
      BAND_BASELINE,
      item.medal,
      `${item.puzzle.size}×${item.puzzle.size}`,
      font,
    );
    textX = MARGIN + 21;
  }
  const heading = item.heading ?? item.label;
  const stars = Math.max(0, Math.min(5, item.stars ?? 0));

  if (!font) {
    const plain = [name, heading].filter(Boolean).join(' · ');
    const fitted = fitPlainText(plain, 12, PAGE_W - MARGIN - textX);
    sheet.text(fitted.text, textX, BAND_BASELINE, {
      size: fitted.size,
      bold: true,
      shade: 0.15,
    });
  } else {
    const textSize = 12;
    const nameSize = 13;
    const starSize = 11.5;
    const separator = ' · ';
    const separatorSize = 11.5;
    const starText = stars > 0 ? '★'.repeat(stars) + '☆'.repeat(5 - stars) : '';
    const starsWidth = starText
      ? glyphTextWidth(font, starText, starSize) + 1.2 + 7
      : 0;
    const separatorWidth = name
      ? glyphTextWidth(font, separator, separatorSize)
      : 0;
    const headingWidth = glyphTextWidth(font, heading, textSize);
    const nameMax =
      PAGE_W - MARGIN - textX - separatorWidth - headingWidth - starsWidth;

    let x = textX;
    if (name) {
      const fitted = fitGlyphName(font, name, nameSize, Math.max(36, nameMax));
      sheet.text(fitted.text, x, BAND_BASELINE + 0.4, {
        font,
        size: fitted.size,
        shade: 0.05,
      });
      x += glyphTextWidth(font, fitted.text, fitted.size);
      sheet.text(separator, x, BAND_BASELINE, {
        font,
        size: separatorSize,
        shade: 0.5,
      });
      x += separatorWidth;
    }
    sheet.text(heading, x, BAND_BASELINE, { font, size: textSize, shade: 0.18 });
    x += headingWidth + 7;
    if (stars > 0) {
      const filled = '★'.repeat(stars);
      const empty = '☆'.repeat(5 - stars);
      if (filled) {
        sheet.text(filled, x, BAND_BASELINE, {
          font,
          size: starSize,
          shade: 0.15,
        });
        x += glyphTextWidth(font, filled, starSize) + 1.2;
      }
      if (empty) {
        sheet.text(empty, x, BAND_BASELINE, {
          font,
          size: starSize,
          shade: 0.55,
        });
      }
    }
  }

  if (item.next !== undefined) {
    const hint = item.next ? `Sonraki: ${item.next}` : 'Merdivendeki son basamak';
    sheet.text(hint, PAGE_W - MARGIN, NEXT_BASELINE, {
      size: 8.5,
      align: 'right',
      shade: 0.45,
      font: font ?? undefined,
    });
  }
}

function drawSolutionBand(sheet: Sheet, item: SheetPuzzle, font: PdfFont | null) {
  const label = `Çözüm · ${item.stepLabel ?? item.label}`;
  if (!font) {
    const fitted = fitPlainText(label, 11.5, PAGE_W - MARGIN * 2);
    sheet.text(fitted.text, MARGIN, BAND_BASELINE, {
      size: fitted.size,
      bold: true,
      shade: 0.4,
    });
    return;
  }
  sheet.text(label, MARGIN, BAND_BASELINE, { font, size: 11.5, shade: 0.45 });
}

function drawPage(
  items: SheetPuzzle[],
  options: WorksheetPdfOptions,
  pageNumber: number,
  pageCount: number,
  solved: boolean,
  font: PdfFont | null,
  studentName = '',
) {
  const sheet = new Sheet();
  const first = items[0];
  const name = cleanName(studentName);

  sheet.text(options.title, MARGIN, HEADER_TOP, {
    size: 10.5,
    bold: true,
    shade: 0.25,
  });
  if (solved) drawSolutionBand(sheet, first, font);
  else drawPuzzleBand(sheet, first, name, font);
  sheet.line(MARGIN, HEADER_RULE, PAGE_W - MARGIN, HEADER_RULE, 0.7);

  const slotsTop = HEADER_RULE - 8;
  const slotsBottom = MARGIN + 24;
  const slotHeight = (slotsTop - slotsBottom - GAP) / 2;
  const side = Math.min(slotHeight - 30, PAGE_W - MARGIN * 2 - 20);

  items.forEach((item, index) => {
    const slotTop = slotsTop - index * (slotHeight + GAP);
    const label = solved ? `Çözüm · ${item.label}` : item.label;
    sheet.text(label, PAGE_W / 2, slotTop - 13, {
      size: 12.5,
      bold: true,
      align: 'center',
      shade: 0.15,
    });
    const gridTop = slotTop - 22;
    drawGrid(
      sheet,
      item.puzzle,
      solved ? item.puzzle.solution : item.puzzle.givens,
      (PAGE_W - side) / 2,
      gridTop,
      side,
    );
  });

  sheet.text(`${options.footer} · ${options.subtitle}`, MARGIN, MARGIN - 12, {
    size: 8,
    shade: 0.5,
    font: font ?? undefined,
  });
  sheet.text(`Sayfa ${pageNumber} / ${pageCount}`, PAGE_W - MARGIN, MARGIN - 12, {
    size: 8,
    align: 'right',
    shade: 0.5,
  });
  return sheet.content;
}

function binaryString(bytes: Uint8Array) {
  let out = '';
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    out += String.fromCharCode(...bytes.subarray(i, i + step));
  }
  return out;
}

function assemble(pages: string[], font: PdfFont | null): Uint8Array {
  const objects: string[] = [];
  // 1 catalog, 2 pages, 3 F1, 4 F2, then (with a font) 5 F3, 6 CID font,
  // 7 descriptor, 8 ToUnicode, 9 FontFile2; page objects follow.
  const firstPageId = font ? 10 : 5;
  const pageIds = pages.map((_, index) => firstPageId + index * 2);
  objects.push('<< /Type /Catalog /Pages 2 0 R >>');
  objects.push(
    `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pages.length} >>`,
  );
  objects.push(
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
  );
  objects.push(
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
  );
  if (font) {
    const scale = 1000 / font.unitsPerEm;
    const widths = [...font.gidToChar.keys()]
      .concat(0)
      .sort((a, b) => a - b)
      .map((gid) => `${gid} [${Math.round(font.advances[gid] * scale)}]`)
      .join(' ');
    objects.push(
      `<< /Type /Font /Subtype /Type0 /BaseFont /${font.baseName} /Encoding /Identity-H /DescendantFonts [6 0 R] /ToUnicode 8 0 R >>`,
    );
    objects.push(
      `<< /Type /Font /Subtype /CIDFontType2 /BaseFont /${font.baseName} /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor 7 0 R /DW 1000 /W [${widths}] /CIDToGIDMap /Identity >>`,
    );
    objects.push(
      [
        '<< /Type /FontDescriptor',
        `/FontName /${font.baseName}`,
        '/Flags 32',
        `/FontBBox [${font.bbox.map((value) => Math.round(value * scale)).join(' ')}]`,
        '/ItalicAngle 0',
        `/Ascent ${Math.round(font.ascent * scale)}`,
        `/Descent ${Math.round(font.descent * scale)}`,
        `/CapHeight ${Math.round(font.capHeight * scale)}`,
        '/StemV 80',
        '/FontFile2 9 0 R >>',
      ].join(' '),
    );
    const cmap = buildToUnicode(font);
    objects.push(`<< /Length ${cmap.length} >>\nstream\n${cmap}\nendstream`);
    const ttf = binaryString(font.bytes);
    objects.push(
      `<< /Length ${ttf.length} /Length1 ${ttf.length} >>\nstream\n${ttf}\nendstream`,
    );
  }

  pages.forEach((content, index) => {
    const pageId = pageIds[index];
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${num(PAGE_W)} ${num(PAGE_H)}] /Resources << /Font << /F1 3 0 R /F2 4 0 R${font ? ' /F3 5 0 R' : ''} >> >> /Contents ${pageId + 1} 0 R >>`,
    );
    objects.push(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
  });

  let file = '%PDF-1.4\n';
  const offsets: number[] = [];
  objects.forEach((body, index) => {
    offsets.push(file.length);
    file += `${index + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xrefStart = file.length;
  file += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets)
    file += `${offset.toString().padStart(10, '0')} 00000 n \n`;
  file += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;

  const bytes = new Uint8Array(file.length);
  for (let i = 0; i < file.length; i++) bytes[i] = file.charCodeAt(i) & 0xff;
  return bytes;
}

export function worksheetDocuments(
  items: SheetPuzzle[],
  options: WorksheetPdfOptions,
  fontBytes?: Uint8Array | null,
): WorksheetDocuments {
  if (!items.length) throw new Error('Yazdırılacak bulmaca yok.');
  let font: PdfFont | null = null;
  if (fontBytes?.length) {
    try {
      font = parsePdfFont(fontBytes);
    } catch {
      // Bozuk ya da yarım inmiş font: Latin-1 yedeğiyle devam et.
      font = null;
    }
  }
  const rows = chunk(items, 2);
  const names = cleanStudentNames(options.studentNames);
  const copies = names.length > 0 ? names : [''];

  // Her isim için tüm adımlar baştan basılır: Ayşe'nin 5 sayfası, Ali'nin 5
  // sayfası, sonra sıradaki isim.
  const questionPages: string[] = [];
  const questionCount = rows.length * copies.length;
  let pageNumber = 1;
  for (const name of copies) {
    for (const row of rows) {
      questionPages.push(
        drawPage(row, options, pageNumber, questionCount, false, font, name),
      );
      pageNumber += 1;
    }
  }

  // Cevap anahtarı ayrı bir dosyadır: tek kopya, isimsiz, her adım bir sayfa.
  let answers: Uint8Array | null = null;
  if (options.answers) {
    const answerPages = rows.map((row, index) =>
      drawPage(row, options, index + 1, rows.length, true, font),
    );
    answers = assemble(answerPages, font);
  }

  return { questions: assemble(questionPages, font), answers };
}
