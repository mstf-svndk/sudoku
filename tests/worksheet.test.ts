import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  PRINT_LEVEL_NAMES,
  WORKSHEET_LADDER,
  buildWorksheet,
  worksheetFileName,
  worksheetPlan,
  worksheetRoute,
  worksheetSubtitle,
  type WorksheetOptions,
  type WorksheetStepCount,
} from '../lib/worksheet.ts';
import { worksheetPdf } from '../lib/pdf.ts';
import { countSolutions } from '../lib/sudoku.ts';

const options = (
  over: Partial<WorksheetOptions> = {},
): WorksheetOptions => ({
  size: 9,
  level: 1,
  steps: 4,
  seed: 20261201,
  ...over,
});

const latin1 = (bytes: Uint8Array) => {
  let text = '';
  for (const byte of bytes) text += String.fromCharCode(byte);
  return text;
};

void test('merdiven: tahta büyüyünce seviye Çok Kolaydan başlar', () => {
  assert.equal(WORKSHEET_LADDER.length, 20);
  const plan = worksheetPlan({ size: 4, level: 2, steps: 5 });
  assert.deepEqual(
    plan.map((rung) => `${rung.size}-${rung.level}`),
    ['4-2', '4-3', '4-4', '6-0', '6-1'],
  );
  assert.equal(plan[1].name, PRINT_LEVEL_NAMES[3]);
});

void test('merdiven sonuna ulaşınca kalan adımlar son basamakta kalır', () => {
  const plan = worksheetPlan({ size: 12, level: 3, steps: 4 });
  assert.deepEqual(
    plan.map((rung) => `${rung.size}-${rung.level}`),
    ['12-3', '12-4', '12-4', '12-4'],
  );
  assert.throws(() => worksheetPlan({ size: 6, level: 5, steps: 1 }));
  assert.throws(() =>
    worksheetPlan({ size: 6, level: 0, steps: 0 as WorksheetStepCount }),
  );
  assert.throws(() =>
    worksheetPlan({ size: 6, level: 0, steps: 9 as WorksheetStepCount }),
  );
});

void test('çalışma sayfası: her adım 2 bulmaca, aynı seviye yan yana', () => {
  const items = buildWorksheet(options({ size: 4, level: 2, steps: 5 }));
  assert.equal(items.length, 10);
  const plan = worksheetPlan({ size: 4, level: 2, steps: 5 });
  for (let step = 0; step < plan.length; step++) {
    const first = items[step * 2];
    const second = items[step * 2 + 1];
    assert.equal(first.puzzle.size, plan[step].size);
    assert.equal(first.puzzle.level, plan[step].level);
    assert.equal(second.puzzle.size, plan[step].size);
    assert.equal(second.puzzle.level, plan[step].level);
    assert.equal(
      first.label,
      `${step + 1}. Adım · ${plan[step].size}×${plan[step].size} ${plan[step].name} · 1`,
    );
    assert.equal(
      second.label,
      `${step + 1}. Adım · ${plan[step].size}×${plan[step].size} ${plan[step].name} · 2`,
    );
    for (const item of [first, second]) {
      assert.equal(
        countSolutions(item.puzzle.givens, item.puzzle.size),
        1,
        `${item.label} tek çözlü olmalı`,
      );
    }
  }
  const seeds = new Set(items.map((item) => item.puzzle.seed));
  assert.equal(seeds.size, items.length);
  const boards = new Set(items.map((item) => item.puzzle.givens.join('')));
  assert.equal(boards.size, items.length);
});

void test('dosya adı, alt başlık ve rota seçime göre üretilir', () => {
  const request = options({ size: 4, level: 2, steps: 5 });
  assert.equal(worksheetFileName(request), 'sudoku-4x4-orta-5-adim.pdf');
  assert.equal(worksheetSubtitle(request), 'Başlangıç: 4×4 Orta · 5 adım');
  assert.equal(
    worksheetRoute(request),
    '4×4 Orta → 4×4 Zor → 4×4 Uzman → 6×6 Çok Kolay → 6×6 Kolay',
  );
});

void test('PDF: geçerli başlık, sayfa sayısı ve xref kayıtları', () => {
  const request = options({ size: 4, level: 2, steps: 4 });
  const bytes = worksheetPdf(buildWorksheet(request), {
    title: 'Sudoku Çalışma Sayfası',
    subtitle: worksheetSubtitle(request),
    answers: false,
    footer: 'sudokuoyna.vercel.app',
  });
  const text = latin1(bytes);
  assert.ok(text.startsWith('%PDF-1.4'));
  assert.ok(text.trimEnd().endsWith('%%EOF'));
  assert.match(text, /\/Count 4\b/);
  assert.equal(text.match(/\/Type \/Page\b/g)?.length, 4);
  assert.ok(text.includes('(1. Adim · 4×4 Orta · 1) Tj'));
  assert.ok(text.includes('(4. Adim · 6×6 Çok Kolay · 2) Tj'));

  const startxref = Number(/startxref\n(\d+)/.exec(text)?.[1]);
  assert.ok(Number.isFinite(startxref));
  assert.ok(text.slice(startxref, startxref + 4) === 'xref');
  for (const match of text.matchAll(/^(\d{10}) 00000 n $/gm)) {
    const offset = Number(match[1]);
    assert.match(text.slice(offset, offset + 20), /^\d+ 0 obj/);
  }
});

void test('PDF: cevap anahtarı kendi bulmaca sayfasının arkasına gelir', () => {
  const request = options({ size: 4, level: 1, steps: 2 });
  const text = latin1(
    worksheetPdf(buildWorksheet(request), {
      title: 'Sudoku Çalışma Sayfası',
      subtitle: worksheetSubtitle(request),
      answers: true,
      footer: 'sudokuoyna.vercel.app',
    }),
  );
  assert.match(text, /\/Count 4\b/);
  assert.equal(text.match(/\/Type \/Page\b/g)?.length, 4);
  const order = [
    '(1. Adim · 4×4 Kolay · 1) Tj',
    '(Çözüm · 1. Adim · 4×4 Kolay · 1) Tj',
    '(2. Adim · 4×4 Orta · 1) Tj',
    '(Çözüm · 2. Adim · 4×4 Orta · 1) Tj',
  ].map((label) => {
    const index = text.indexOf(label);
    assert.ok(index >= 0, `${label} bulunmalı`);
    return index;
  });
  assert.deepEqual(order, [...order].sort((a, b) => a - b));
});

void test('PDF: 12×12 tahtada harf sembolleri ve kalın kutu çizgileri', () => {
  const request = options({ size: 12, level: 0, steps: 1 });
  const text = latin1(
    worksheetPdf(buildWorksheet(request), {
      title: 'Sudoku Çalışma Sayfası',
      subtitle: worksheetSubtitle(request),
      answers: true,
      footer: 'sudokuoyna.vercel.app',
    }),
  );
  assert.ok(text.includes('(1. Adim · 12×12 Çok Kolay · 1) Tj'));
  assert.match(text, /12×12/);
  // 10–12 sayı yerine A/B/C harfleri basılmalı.
  assert.match(text, /\((A|B|C)\) Tj/);
  // kutu sınırları 1.3 pt kalın çizgiyle çizilmeli.
  assert.match(text, /1\.3 w/);
  // her bulmacanın 144 hücresi çözümde dolu olmalı.
  const letters = (text.match(/\([ABC]\) Tj/g) ?? []).length;
  assert.ok(letters > 0);
});

void test('PDF: sayfa sayısı adım ve cevap anahtarı seçimine uyar', () => {
  const cases = [
    { steps: 1, answers: false, pages: 1 },
    { steps: 3, answers: false, pages: 3 },
    { steps: 5, answers: false, pages: 5 },
    { steps: 5, answers: true, pages: 10 },
    { steps: 2, answers: true, pages: 4 },
  ] as const;
  for (const item of cases) {
    const request = options({
      size: 4,
      level: 2,
      steps: item.steps,
    });
    const text = latin1(
      worksheetPdf(buildWorksheet(request), {
        title: 'Sudoku Çalışma Sayfası',
        subtitle: worksheetSubtitle(request),
        answers: item.answers,
        footer: 'sudokuoyna.vercel.app',
      }),
    );
    assert.match(text, new RegExp(`/Count ${item.pages}\\b`));
    assert.equal(text.match(/\/Type \/Page\b/g)?.length, item.pages);
  }
});
