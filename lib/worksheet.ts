import type { SheetPuzzle } from './pdf.ts';
import { SIZES, generatePuzzle, type Size } from './sudoku.ts';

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

/** Two puzzles of the same rung sit on one page, one above the other. */
export const PUZZLES_PER_STEP = 2;

export const WORKSHEET_STEPS = [1, 2, 3, 4, 5, 6, 7, 8] as const;
export type WorksheetStepCount = (typeof WORKSHEET_STEPS)[number];

export type LadderRung = {
  size: Size;
  level: number;
  name: string;
};

/**
 * Difficulty ladder from easiest to hardest. When the board grows, the
 * difficulty resets to "Çok Kolay": a larger grid is a new challenge.
 */
export const WORKSHEET_LADDER: LadderRung[] = SIZES.flatMap((size) =>
  PRINT_LEVEL_NAMES.map((name, level) => ({ size, level, name })),
);

export type WorksheetOptions = {
  /** Starting board size. */
  size: Size;
  /** Starting difficulty (0-4). */
  level: number;
  /** How many rungs to climb; each rung becomes one page with two puzzles. */
  steps: WorksheetStepCount;
  seed?: number;
};

const FILE_SLUGS = ['cok-kolay', 'kolay', 'orta', 'zor', 'uzman'];

export function worksheetPlan(options: WorksheetOptions): LadderRung[] {
  const start = WORKSHEET_LADDER.findIndex(
    (rung) => rung.size === options.size && rung.level === options.level,
  );
  if (
    start < 0 ||
    !Number.isInteger(options.steps) ||
    options.steps < 1 ||
    options.steps > WORKSHEET_STEPS.length
  )
    throw new Error('Geçersiz bulmaca ayarı.');
  return Array.from({ length: options.steps }, (_, step) => {
    const index = Math.min(start + step, WORKSHEET_LADDER.length - 1);
    return WORKSHEET_LADDER[index];
  });
}

export function buildWorksheet(options: WorksheetOptions): SheetPuzzle[] {
  const base = (options.seed ?? Math.floor(Math.random() * 0xffffffff)) >>> 0;
  const items: SheetPuzzle[] = [];
  worksheetPlan(options).forEach((rung, step) => {
    for (let index = 0; index < PUZZLES_PER_STEP; index++) {
      const seed = (base + items.length * 2654435761) >>> 0;
      items.push({
        puzzle: generatePuzzle(rung.size, rung.level, seed),
        label: `${step + 1}. Adım · ${rung.size}×${rung.size} ${rung.name} · ${index + 1}`,
      });
    }
  });
  return items;
}

export function worksheetFileName(options: WorksheetOptions) {
  return `sudoku-${options.size}x${options.size}-${FILE_SLUGS[options.level]}-${options.steps}-adim.pdf`;
}

export function worksheetSubtitle(options: WorksheetOptions) {
  const name = PRINT_LEVEL_NAMES[options.level];
  return `Başlangıç: ${options.size}×${options.size} ${name} · ${options.steps} adım`;
}

/** Human-readable route for the download dialog, e.g. "4×4 Orta → 4×4 Zor". */
export function worksheetRoute(options: WorksheetOptions) {
  return worksheetPlan(options)
    .map((rung) => `${rung.size}×${rung.size} ${rung.name}`)
    .join(' → ');
}
