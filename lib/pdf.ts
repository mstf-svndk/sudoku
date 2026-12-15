import { boxShape, symbol, type Puzzle } from './sudoku.ts';

/**
 * Tiny vector PDF writer for printable worksheets.
 * Only the built-in Helvetica faces (WinAnsiEncoding) are used, so nothing
 * needs to be embedded and the file stays a few kilobytes per page.
 */

export type SheetPuzzle = { puzzle: Puzzle; label: string };

export type WorksheetPdfOptions = {
  /** Top-left header. */
  title: string;
  /** Top-right header, e.g. "9×9 · Kolay Sudoku". */
  subtitle: string;
  /** Print the solved grids on extra pages. */
  answers: boolean;
  /** Bottom-left footer. */
  footer: string;
};

const PAGE_W = 595.28;
const PAGE_H = 841.89;
const MARGIN = 44;
const HEADER_TOP = PAGE_H - 40;
const HEADER_RULE = HEADER_TOP - 16;
const GAP = 16;

const num = (value: number) => {
  const rounded = Math.round(value * 100) / 100;
  return Object.is(rounded, -0) ? '0' : String(rounded);
};

/**
 * Windows-1252 covers Latin-1 (byte === code point) but not ş, ğ, ı, İ, so
 * those are transliterated. Keep worksheet copy free of them where possible.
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

class Sheet {
  private ops: string[] = [];

  line(x1: number, y1: number, x2: number, y2: number, width = 0.5) {
    this.ops.push(`${num(width)} w ${num(x1)} ${num(y1)} m ${num(x2)} ${num(y2)} l S`);
  }

  box(x: number, y: number, width: number, height: number, lineWidth = 0.6) {
    this.ops.push(
      `${num(lineWidth)} w ${num(x)} ${num(y)} ${num(width)} ${num(height)} re S`,
    );
  }

  text(
    value: string,
    x: number,
    y: number,
    {
      size = 10,
      bold = false,
      align = 'left' as 'left' | 'center' | 'right',
      shade = 0,
    } = {},
  ) {
    const normalized = normalize(value);
    const width = textWidth(normalized, size);
    const left =
      align === 'center' ? x - width / 2 : align === 'right' ? x - width : x;
    this.ops.push(
      `BT /${bold ? 'F2' : 'F1'} ${num(size)} Tf ${num(shade)} g ${num(left)} ${num(y)} Td (${escapePdf(normalized)}) Tj ET`,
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

function chunk<T>(items: T[], size: number) {
  const rows: T[][] = [];
  for (let i = 0; i < items.length; i += size) rows.push(items.slice(i, i + size));
  return rows;
}

function drawPage(
  items: SheetPuzzle[],
  options: WorksheetPdfOptions,
  pageNumber: number,
  pageCount: number,
  solved: boolean,
) {
  const sheet = new Sheet();
  const top = HEADER_TOP;
  sheet.text(options.title, MARGIN, top, { size: 11, bold: true, shade: 0.2 });
  sheet.text(options.subtitle, PAGE_W - MARGIN, top, {
    size: 9,
    align: 'right',
    shade: 0.45,
  });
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

  sheet.text(options.footer, MARGIN, MARGIN - 12, { size: 8, shade: 0.5 });
  sheet.text(`Sayfa ${pageNumber} / ${pageCount}`, PAGE_W - MARGIN, MARGIN - 12, {
    size: 8,
    align: 'right',
    shade: 0.5,
  });
  return sheet.content;
}

function assemble(pages: string[]): Uint8Array {
  const objects: string[] = [];
  const pageIds = pages.map((_, index) => 5 + index * 2);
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

  pages.forEach((content, index) => {
    const pageId = pageIds[index];
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${num(PAGE_W)} ${num(PAGE_H)}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${pageId + 1} 0 R >>`,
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

export function worksheetPdf(
  items: SheetPuzzle[],
  options: WorksheetPdfOptions,
): Uint8Array {
  if (!items.length) throw new Error('Yazdırılacak bulmaca yok.');
  const rows = chunk(items, 2);
  const pageCount = options.answers ? rows.length * 2 : rows.length;
  const pages: string[] = [];
  let pageNumber = 1;
  rows.forEach((row) => {
    pages.push(drawPage(row, options, pageNumber, pageCount, false));
    pageNumber += 1;
    // Cevaplar hemen kendi bulmaca sayfasının arkasına gelir; arkalı önlü
    // yazdırınca her sayfanın arkası kendi cevap anahtarı olur.
    if (options.answers) {
      pages.push(drawPage(row, options, pageNumber, pageCount, true));
      pageNumber += 1;
    }
  });
  return assemble(pages);
}
