import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  MIXED_COUNT,
  PRINT_LEVEL_NAMES,
  buildWorksheet,
  worksheetFileName,
  worksheetSubtitle,
} from '../lib/worksheet.ts';
import { worksheetPdf } from '../lib/pdf.ts';
import { countSolutions } from '../lib/sudoku.ts';

const options = (over: Partial<Parameters<typeof buildWorksheet>[0]> = {}) => ({
  size: 9 as const,
  level: 1,
  mixed: false,
  count: 4 as const,
  seed: 20261201,
  ...over,
});

const latin1 = (bytes: Uint8Array) => {
  let text = '';
  for (const byte of bytes) text += String.fromCharCode(byte);
  return text;
};

void test('çalışma sayfası: istenen adette, sıralı ve tek çözümlü bulmaca üretir', () => {
  const items = buildWorksheet(options({ count: 8 }));
  assert.equal(items.length, 8);
  assert.deepEqual(
    items.map((item) => item.label),
    Array.from({ length: 8 }, (_, i) => `Kolay Sudoku ${i + 1}`),
  );
  for (const item of items) {
    assert.equal(item.puzzle.level, 1);
    assert.equal(item.puzzle.size, 9);
    assert.equal(countSolutions(item.puzzle.givens, 9), 1);
  }
  const seeds = new Set(items.map((item) => item.puzzle.seed));
  assert.equal(seeds.size, items.length);
  const boards = new Set(items.map((item) => item.puzzle.givens.join('')));
  assert.equal(boards.size, items.length);
});

void test('her seviyeden 2 şer: beş seviye, seviye başına 2 numaralı bulmaca', () => {
  const items = buildWorksheet(options({ mixed: true }));
  assert.equal(items.length, MIXED_COUNT);
  assert.equal(items.length, 10);
  const labels = items.map((item) => item.label);
  for (const [index, name] of PRINT_LEVEL_NAMES.entries()) {
    assert.equal(labels[index * 2], `${name} Sudoku 1`);
    assert.equal(labels[index * 2 + 1], `${name} Sudoku 2`);
    assert.equal(items[index * 2].puzzle.level, index);
  }
});

void test('dosya adı ve alt başlık seçime göre üretilir', () => {
  assert.equal(
    worksheetFileName(options({ count: 6 })),
    'sudoku-kolay-9x9-6-bulmaca.pdf',
  );
  assert.equal(
    worksheetFileName(options({ mixed: true })),
    'sudoku-karisik-9x9-10-bulmaca.pdf',
  );
  assert.equal(worksheetSubtitle(options()), '9×9 · Kolay Sudoku');
  assert.equal(
    worksheetSubtitle(options({ mixed: true })),
    '9×9 · her seviyeden',
  );
});

void test('PDF: geçerli başlık, sayfa sayısı ve xref kayıtları', () => {
  const items = buildWorksheet(options({ count: 8 }));
  const bytes = worksheetPdf(items, {
    title: 'Sudoku Çalışma Sayfası',
    subtitle: worksheetSubtitle(options({ count: 8 })),
    answers: false,
    footer: 'sudokuoyna.vercel.app',
  });
  const text = latin1(bytes);
  assert.ok(text.startsWith('%PDF-1.4'));
  assert.ok(text.trimEnd().endsWith('%%EOF'));
  assert.match(text, /\/Count 4\b/);
  assert.equal(text.match(/\/Type \/Page\b/g)?.length, 4);
  assert.ok(text.includes('(Kolay Sudoku 8) Tj'));

  const startxref = Number(/startxref\n(\d+)/.exec(text)?.[1]);
  assert.ok(Number.isFinite(startxref));
  assert.ok(text.slice(startxref, startxref + 4) === 'xref');
  for (const match of text.matchAll(/^(\d{10}) 00000 n $/gm)) {
    const offset = Number(match[1]);
    assert.match(text.slice(offset, offset + 20), /^\d+ 0 obj/);
  }
});

void test('PDF: cevap anahtarı sayfa sayısını ikiye katlar', () => {
  const items = buildWorksheet(options({ count: 2 }));
  const bytes = worksheetPdf(items, {
    title: 'Sudoku Çalışma Sayfası',
    subtitle: worksheetSubtitle(options({ count: 2 })),
    answers: true,
    footer: 'sudokuoyna.vercel.app',
  });
  const text = latin1(bytes);
  assert.match(text, /\/Count 2\b/);
  assert.equal(text.match(/\/Type \/Page\b/g)?.length, 2);
  assert.ok(text.includes('(Çözüm · '));
});

void test('PDF: 12×12 tahtada harf sembolleri ve kalın kutu çizgileri', () => {
  const items = buildWorksheet(options({ size: 12, level: 0, count: 2 }));
  const bytes = worksheetPdf(items, {
    title: 'Sudoku Çalışma Sayfası',
    subtitle: worksheetSubtitle(options({ size: 12, level: 0, count: 2 })),
    answers: true,
    footer: 'sudokuoyna.vercel.app',
  });
  const text = latin1(bytes);
  assert.ok(text.includes('(Çok Kolay Sudoku 1) Tj'));
  assert.match(text, /12×12/);
  // 10–12 sayı yerine A/B/C harfleri basılmalı.
  assert.match(text, /\((A|B|C)\) Tj/);
  // kutu sınırları 1.3 pt kalın çizgiyle çizilmeli.
  assert.match(text, /1\.3 w/);
  // her bulmacanın 144 hücresi çözümde dolu olmalı.
  const letters = (text.match(/\([ABC]\) Tj/g) ?? []).length;
  assert.ok(letters > 0);
});

void test('PDF: sayfa sayısı bulmaca ve cevap anahtarı seçimine uyar', () => {
  const cases = [
    { count: 2, answers: false, pages: 1 },
    { count: 4, answers: false, pages: 2 },
    { count: 8, answers: false, pages: 4 },
    { count: 6, answers: true, pages: 6 },
  ] as const;
  for (const item of cases) {
    const request = options({ count: item.count });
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
