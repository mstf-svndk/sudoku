import type { SheetMedal, SheetPuzzle } from './pdf.ts';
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
  /** Encouragement title printed on the worksheet page. */
  title: string;
};

/**
 * Twenty titles, one for each rung of the ladder: five difficulties per
 * board size, grouped into copper, silver, gold and diamond leagues.
 */
export const WORKSHEET_TITLES = [
  'Çaylak',
  'Çırak',
  'Kâşif',
  'İz Sürücü',
  'Bakır Şampiyon',
  'Kare Gezgini',
  'Sayı İzcisi',
  'Bulmaca Avcısı',
  'Mantık Ustası',
  'Gümüş Şampiyon',
  'Dokuz Gözcüsü',
  'Satır Sihirbazı',
  'Altın Kâşif',
  'Sayı Avcısı',
  'Altın Şampiyon',
  'Kare Fatihi',
  'Elmas Kâşif',
  'Sudoku Büyücüsü',
  'Efsane Ustası',
  'Sudoku Efsanesi',
] as const;

/** Medal awarded on the last rung of each board size. */
export const WORKSHEET_MEDALS: Record<Size, SheetMedal> = {
  4: { name: 'Bakır Madalya', color: [0.72, 0.45, 0.2] },
  6: { name: 'Gümüş Madalya', color: [0.6, 0.63, 0.66] },
  9: { name: 'Altın Madalya', color: [0.85, 0.65, 0.13] },
  12: { name: 'Elmas Madalya', color: [0.29, 0.66, 0.85] },
};

/**
 * Difficulty ladder from easiest to hardest. When the board grows, the
 * difficulty resets to "Çok Kolay": a larger grid is a new challenge.
 */
export const WORKSHEET_LADDER: LadderRung[] = SIZES.flatMap((size, sizeIndex) =>
  PRINT_LEVEL_NAMES.map((name, level) => ({
    size,
    level,
    name,
    title:
      WORKSHEET_TITLES[sizeIndex * PRINT_LEVEL_NAMES.length + level] ?? name,
  })),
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

export type WorksheetStepMeta = {
  step: number;
  rung: LadderRung;
  /** Plain step line without the title, e.g. "1. Adım · 4×4 Orta". */
  stepLabel: string;
  /** Full heading, e.g. "1. Adım · 4×4 Orta · Kâşif". */
  heading: string;
  /** Filled stars, 1 to 5, equal to difficulty + 1. */
  stars: number;
  /** Next rung on the whole ladder, even past the requested steps. */
  next: LadderRung | null;
  /** Only set on the last rung of a board size. */
  medal: SheetMedal | null;
};

export function worksheetStepMeta(options: WorksheetOptions): WorksheetStepMeta[] {
  return worksheetPlan(options).map((rung, step) => {
    const index = WORKSHEET_LADDER.indexOf(rung);
    const next =
      index >= 0 && index + 1 < WORKSHEET_LADDER.length
        ? WORKSHEET_LADDER[index + 1]
        : null;
    const stepLabel = `${step + 1}. Adım · ${rung.size}×${rung.size} ${rung.name}`;
    return {
      step: step + 1,
      rung,
      stepLabel,
      heading: `${stepLabel} · ${rung.title}`,
      stars: rung.level + 1,
      next,
      medal:
        rung.level === PRINT_LEVEL_NAMES.length - 1
          ? WORKSHEET_MEDALS[rung.size]
          : null,
    };
  });
}

export function buildWorksheet(options: WorksheetOptions): SheetPuzzle[] {
  const base = (options.seed ?? Math.floor(Math.random() * 0xffffffff)) >>> 0;
  const items: SheetPuzzle[] = [];
  worksheetStepMeta(options).forEach((meta) => {
    const nextLabel = meta.next
      ? `${meta.next.size}×${meta.next.size} ${meta.next.name} · ${meta.next.title}`
      : null;
    for (let index = 0; index < PUZZLES_PER_STEP; index++) {
      const seed = (base + items.length * 2654435761) >>> 0;
      items.push({
        puzzle: generatePuzzle(meta.rung.size, meta.rung.level, seed),
        label: `${index + 1}. Bulmaca`,
        stepLabel: meta.stepLabel,
        heading: meta.heading,
        stars: meta.stars,
        next: nextLabel,
        medal: meta.medal,
      });
    }
  });
  return items;
}

export function worksheetFileName(options: WorksheetOptions) {
  return `sudoku-${options.size}x${options.size}-${FILE_SLUGS[options.level]}-${options.steps}-adim.pdf`;
}

export function worksheetAnswersFileName(options: WorksheetOptions) {
  return worksheetFileName(options).replace(/\.pdf$/, '-cevaplar.pdf');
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
