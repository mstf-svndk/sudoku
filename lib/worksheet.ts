import type { SheetPuzzle } from './pdf.ts';
import { generatePuzzle, type Size } from './sudoku.ts';

/**
 * Printable worksheets use their own level names: the built-in PDF fonts only
 * cover Windows-1252, so level 0 is "Çok Kolay" instead of "İlk adım".
 */
export const PRINT_LEVEL_NAMES = [
  'Çok Kolay',
  'Kolay',
  'Orta',
  'Zor',
  'Uzman',
] as const;

export const WORKSHEET_COUNTS = [2, 4, 6, 8] as const;
export type WorksheetCount = (typeof WORKSHEET_COUNTS)[number];

export type WorksheetOptions = {
  size: Size;
  level: number;
  /** Two puzzles from every difficulty instead of one difficulty. */
  mixed: boolean;
  count: WorksheetCount;
  seed?: number;
};

export const MIXED_COUNT = PRINT_LEVEL_NAMES.length * 2;

const FILE_SLUGS = ['cok-kolay', 'kolay', 'orta', 'zor', 'uzman'];

export function buildWorksheet(options: WorksheetOptions): SheetPuzzle[] {
  const base = (options.seed ?? Math.floor(Math.random() * 0xffffffff)) >>> 0;
  const items: SheetPuzzle[] = [];
  const levels = options.mixed
    ? PRINT_LEVEL_NAMES.map((_, index) => index)
    : [options.level];
  const perLevel = options.mixed ? 2 : options.count;

  for (const level of levels) {
    for (let index = 0; index < perLevel; index++) {
      const seed = (base + items.length * 2654435761) >>> 0;
      items.push({
        puzzle: generatePuzzle(options.size, level, seed),
        label: `${PRINT_LEVEL_NAMES[level]} Sudoku ${index + 1}`,
      });
    }
  }
  return items;
}

export function worksheetFileName(options: WorksheetOptions) {
  const name = options.mixed ? 'karisik' : FILE_SLUGS[options.level];
  const count = options.mixed ? MIXED_COUNT : options.count;
  return `sudoku-${name}-${options.size}x${options.size}-${count}-bulmaca.pdf`;
}

export function worksheetSubtitle(options: WorksheetOptions) {
  const board = `${options.size}×${options.size}`;
  return options.mixed
    ? `${board} · her seviyeden`
    : `${board} · ${PRINT_LEVEL_NAMES[options.level]} Sudoku`;
}
