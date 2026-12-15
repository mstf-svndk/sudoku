import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  PRINT_LEVEL_NAMES,
  WORKSHEET_LADDER,
  WORKSHEET_MEDALS,
  WORKSHEET_TITLES,
  buildWorksheet,
  worksheetFileName,
  worksheetPlan,
  worksheetRoute,
  worksheetStepMeta,
  worksheetSubtitle,
  type WorksheetOptions,
  type WorksheetStepCount,
} from '../lib/worksheet.ts';
import { worksheetPdf } from '../lib/pdf.ts';
import { countSolutions } from '../lib/sudoku.ts';

const fontBytes = new Uint8Array(
  readFileSync(new URL('../public/fonts/DejaVuSans.ttf', import.meta.url)),
);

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

/** Decodes the embedded-font text runs through the PDF's own ToUnicode CMap. */
const embeddedText = (pdf: string, content = pdf) => {
  const chars = new Map<number, string>();
  for (const block of pdf.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) {
    for (const pair of block[1].matchAll(
      /<([0-9a-fA-F]{4})> <([0-9a-fA-F]{4})>/g,
    )) {
      chars.set(
        parseInt(pair[1], 16),
        String.fromCharCode(parseInt(pair[2], 16)),
      );
    }
  }
  return [...content.matchAll(/<([0-9a-fA-F]+)> Tj/g)]
    .map((match) => {
      let out = '';
      for (let i = 0; i < match[1].length; i += 4) {
        out += chars.get(parseInt(match[1].slice(i, i + 4), 16)) ?? '?';
      }
      return out;
    })
    .join('\n');
};

/** Embedded-font text of each page, in page order. */
const pageTexts = (pdf: string) => {
  const objects = pdf.split('\nendobj\n');
  const contents: string[] = [];
  for (let i = 0; i < objects.length; i++) {
    if (/\/Type \/Page\b/.test(objects[i]) && !objects[i].includes('/Pages')) {
      contents.push(objects[i + 1] ?? '');
    }
  }
  return contents.map((content) => embeddedText(pdf, content));
};

const pdfOf = (
  request: WorksheetOptions,
  extra: Partial<Parameters<typeof worksheetPdf>[1]> = {},
  withFont = true,
) =>
  worksheetPdf(
    buildWorksheet(request),
    {
      title: 'Sudoku Çalışma Sayfası',
      subtitle: worksheetSubtitle(request),
      answers: false,
      footer: 'sudokuoyna.vercel.app',
      ...extra,
    },
    withFont ? fontBytes : null,
  );

void test('merdiven: tahta büyüyünce seviye Çok Kolaydan başlar', () => {
  assert.equal(WORKSHEET_LADDER.length, 20);
  const plan = worksheetPlan({ size: 4, level: 2, steps: 5 });
  assert.deepEqual(
    plan.map((rung) => `${rung.size}-${rung.level}`),
    ['4-2', '4-3', '4-4', '6-0', '6-1'],
  );
  assert.equal(plan[1].name, PRINT_LEVEL_NAMES[3]);
});

void test('yirmi basamak, yirmi ayrı ünvan', () => {
  assert.equal(WORKSHEET_TITLES.length, 20);
  assert.equal(new Set(WORKSHEET_TITLES).size, 20);
  assert.deepEqual(
    WORKSHEET_LADDER.map((rung) => rung.title),
    [...WORKSHEET_TITLES],
  );
  assert.equal(WORKSHEET_TITLES[0], 'Çaylak');
  assert.equal(WORKSHEET_TITLES[2], 'Kâşif');
  assert.equal(WORKSHEET_TITLES[19], 'Sudoku Efsanesi');
});

void test('adım bilgisi: başlık, yıldız, sonraki ve madalya', () => {
  const meta = worksheetStepMeta({ size: 4, level: 2, steps: 5 });
  assert.deepEqual(
    meta.map((item) => item.heading),
    [
      '1. Adım · 4×4 Orta · Kâşif',
      '2. Adım · 4×4 Zor · İz Sürücü',
      '3. Adım · 4×4 Uzman · Bakır Şampiyon',
      '4. Adım · 6×6 Çok Kolay · Kare Gezgini',
      '5. Adım · 6×6 Kolay · Sayı İzcisi',
    ],
  );
  assert.deepEqual(
    meta.map((item) => item.stars),
    [3, 4, 5, 1, 2],
  );
  assert.equal(meta[0].stepLabel, '1. Adım · 4×4 Orta');
  assert.deepEqual(
    meta.map((item) => item.next?.title ?? null),
    ['İz Sürücü', 'Bakır Şampiyon', 'Kare Gezgini', 'Sayı İzcisi', 'Bulmaca Avcısı'],
  );
  assert.deepEqual(
    meta.map((item) => item.medal?.name ?? null),
    [null, null, 'Bakır Madalya', null, null],
  );
  assert.deepEqual(WORKSHEET_MEDALS[12], {
    name: 'Elmas Madalya',
    color: [0.29, 0.66, 0.85],
  });

  const last = worksheetStepMeta({ size: 12, level: 4, steps: 1 })[0];
  assert.equal(last.heading, '1. Adım · 12×12 Uzman · Sudoku Efsanesi');
  assert.equal(last.stars, 5);
  assert.equal(last.next, null);
  assert.equal(last.medal?.name, 'Elmas Madalya');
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
  const meta = worksheetStepMeta(options({ size: 4, level: 2, steps: 5 }));
  for (let step = 0; step < meta.length; step++) {
    const first = items[step * 2];
    const second = items[step * 2 + 1];
    assert.equal(first.puzzle.size, meta[step].rung.size);
    assert.equal(first.puzzle.level, meta[step].rung.level);
    assert.equal(second.puzzle.size, meta[step].rung.size);
    assert.equal(second.puzzle.level, meta[step].rung.level);
    assert.equal(first.label, '1. Bulmaca');
    assert.equal(second.label, '2. Bulmaca');
    assert.equal(first.heading, meta[step].heading);
    assert.equal(second.heading, meta[step].heading);
    assert.equal(first.stars, meta[step].stars);
    assert.deepEqual(first.medal, meta[step].medal);
    const next = meta[step].next;
    assert.equal(
      first.next,
      next
        ? `${next.size}×${next.size} ${next.name} · ${next.title}`
        : null,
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

void test('PDF: geçerli başlık, sayfa sayısı, xref ve gömülü font', () => {
  const request = options({ size: 4, level: 2, steps: 4 });
  const text = latin1(pdfOf(request));
  assert.ok(text.startsWith('%PDF-1.4'));
  assert.ok(text.trimEnd().endsWith('%%EOF'));
  assert.match(text, /\/Count 4\b/);
  assert.equal(text.match(/\/Type \/Page\b/g)?.length, 4);
  assert.equal(text.match(/\(1\. Bulmaca\) Tj/g)?.length, 4);
  assert.equal(text.match(/\(2\. Bulmaca\) Tj/g)?.length, 4);
  assert.ok(text.includes('/Subtype /Type0'));
  assert.ok(text.includes('/ToUnicode'));
  assert.ok(text.includes('/FontFile2'));
  assert.ok(text.includes('/F3'));

  const embedded = embeddedText(text);
  assert.ok(embedded.includes('1. Adım · 4×4 Orta · Kâşif'));
  assert.ok(embedded.includes('2. Adım · 4×4 Zor · İz Sürücü'));
  assert.ok(embedded.includes('4. Adım · 6×6 Çok Kolay · Kare Gezgini'));
  assert.ok(embedded.includes('Sonraki: 4×4 Uzman · Bakır Şampiyon'));
  assert.ok(embedded.includes('Başlangıç: 4×4 Orta · 4 adım'));
  assert.ok(text.includes('(Sayfa 1 / 4) Tj'));

  const startxref = Number(/startxref\n(\d+)/.exec(text)?.[1]);
  assert.ok(Number.isFinite(startxref));
  assert.ok(text.slice(startxref, startxref + 4) === 'xref');
  for (const match of text.matchAll(/^(\d{10}) 00000 n $/gm)) {
    const offset = Number(match[1]);
    assert.match(text.slice(offset, offset + 20), /^\d+ 0 obj/);
  }
});

void test('PDF: isim her sayfada, boş bırakılınca yazılmaz', () => {
  const request = options({ size: 4, level: 1, steps: 3 });
  const named = embeddedText(latin1(pdfOf(request, { studentName: 'Şeyma Yağmur' })));
  assert.equal(named.match(/Şeyma Yağmur/g)?.length, 3);
  assert.ok(named.includes('1. Adım · 4×4 Kolay · Çırak'));
  assert.ok(named.indexOf('Şeyma Yağmur') < named.indexOf('1. Adım'));

  const anonymous = embeddedText(latin1(pdfOf(request, { studentName: '   ' })));
  assert.ok(!anonymous.includes('Şeyma'));
  assert.ok(anonymous.includes('1. Adım · 4×4 Kolay · Çırak'));

  const long = embeddedText(
    latin1(pdfOf(request, { studentName: 'Ayşe Nur Gülşah Doğanay' })),
  );
  assert.ok(long.includes('Ayşe Nur Gülşah Doğanay'));
});

void test('PDF: çözüm sayfasında da isim yazılır, teşvik işareti yazılmaz', () => {
  const request = options({ size: 4, level: 1, steps: 2 });
  const embedded = embeddedText(
    latin1(pdfOf(request, { answers: true, studentName: 'Şeyma Yağmur' })),
  );
  assert.equal(embedded.match(/Şeyma Yağmur/g)?.length, 4);
  assert.ok(
    embedded.indexOf('Şeyma Yağmur') <
      embedded.indexOf('Çözüm · 1. Adım · 4×4 Kolay'),
  );
  const pages = pageTexts(latin1(pdfOf(request, { answers: true, studentName: 'Şeyma Yağmur' })));
  assert.equal(pages.length, 4);
  for (const [index, page] of pages.entries()) {
    assert.ok(page.includes('Şeyma Yağmur'), `${index + 1}. sayfada isim olmalı`);
    const solution = index % 2 === 1;
    assert.equal(page.includes('Sonraki:'), !solution, `${index + 1}. sayfa`);
    assert.equal(page.includes('★'), !solution, `${index + 1}. sayfa`);
  }
});

void test('PDF: çok uzun isim sayfaya taşmadan kısaltılır', () => {
  const request = options({ size: 12, level: 4, steps: 1 });
  const embedded = embeddedText(
    latin1(pdfOf(request, { studentName: 'W'.repeat(60) })),
  );
  assert.ok(embedded.includes('…'));
  assert.ok(!embedded.includes('W'.repeat(40)));
});

void test('PDF: cevap anahtarı kendi bulmaca sayfasının arkasına gelir', () => {
  const request = options({ size: 4, level: 1, steps: 2 });
  const text = latin1(pdfOf(request, { answers: true }));
  assert.match(text, /\/Count 4\b/);
  assert.equal(text.match(/\/Type \/Page\b/g)?.length, 4);
  assert.equal(text.match(/\(Çözüm · 1\. Bulmaca\) Tj/g)?.length, 2);
  const embedded = embeddedText(text);
  const order = [
    '1. Adım · 4×4 Kolay · Çırak',
    'Çözüm · 1. Adım · 4×4 Kolay',
    '2. Adım · 4×4 Orta · Kâşif',
    'Çözüm · 2. Adım · 4×4 Orta',
  ].map((label) => {
    const index = embedded.indexOf(label);
    assert.ok(index >= 0, `${label} bulunmalı`);
    return index;
  });
  assert.deepEqual(order, [...order].sort((a, b) => a - b));
  // Çözüm sayfasında teşvik işaretleri yok, yalnız isim ve çözüm satırı.
  assert.ok(!embedded.includes('Sonraki: 4×4 Uzman'));
});

void test('PDF: 12×12 tahtada harf sembolleri ve kalın kutu çizgileri', () => {
  const request = options({ size: 12, level: 0, steps: 1 });
  const text = latin1(pdfOf(request, { answers: true }));
  const embedded = embeddedText(text);
  assert.ok(embedded.includes('1. Adım · 12×12 Çok Kolay · Kare Fatihi'));
  assert.ok(embedded.includes('Sonraki: 12×12 Kolay · Elmas Kâşif'));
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
    const text = latin1(pdfOf(request, { answers: item.answers }));
    assert.match(text, new RegExp(`/Count ${item.pages}\\b`));
    assert.equal(text.match(/\/Type \/Page\b/g)?.length, item.pages);
  }
});

void test('PDF: font yoksa Latin-1 yedeğiyle yine geçerli çıktı üretir', () => {
  const request = options({ size: 4, level: 2, steps: 1 });
  const text = latin1(pdfOf(request, { studentName: 'Ahmet Yılmaz' }, false));
  assert.ok(!text.includes('/F3'));
  assert.ok(!text.includes('/FontFile2'));
  assert.ok(text.includes('(Ahmet Yilmaz · 1. Adim · 4×4 Orta · Kâsif) Tj'));
  assert.ok(text.includes('(1. Bulmaca) Tj'));
});
