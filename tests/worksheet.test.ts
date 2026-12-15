import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  PRINT_LEVEL_NAMES,
  WORKSHEET_LADDER,
  WORKSHEET_MEDALS,
  WORKSHEET_TITLES,
  buildWorksheet,
  worksheetAnswersFileName,
  worksheetFileName,
  worksheetPlan,
  worksheetRoute,
  worksheetStepMeta,
  worksheetSubtitle,
  type WorksheetOptions,
  type WorksheetStepCount,
} from '../lib/worksheet.ts';
import { worksheetDocuments, type WorksheetPdfOptions } from '../lib/pdf.ts';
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

const docsOf = (
  request: WorksheetOptions,
  extra: Partial<WorksheetPdfOptions> = {},
  withFont = true,
) =>
  worksheetDocuments(
    buildWorksheet(request),
    {
      title: 'Sudoku Çalışma Sayfası',
      subtitle: worksheetSubtitle(request),
      footer: 'sudokuoyna.vercel.app',
      ...extra,
    },
    withFont ? fontBytes : null,
  );

const questionsText = (
  request: WorksheetOptions,
  extra: Partial<WorksheetPdfOptions> = {},
  withFont = true,
) => latin1(docsOf(request, extra, withFont).questions);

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
      next ? `${next.size}×${next.size} ${next.name} · ${next.title}` : null,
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

void test('dosya adı, cevap dosyası, alt başlık ve rota seçime göre üretilir', () => {
  const request = options({ size: 4, level: 2, steps: 5 });
  assert.equal(worksheetFileName(request), 'sudoku-4x4-orta-5-adim.pdf');
  assert.equal(
    worksheetAnswersFileName(request),
    'sudoku-4x4-orta-5-adim-cevaplar.pdf',
  );
  assert.equal(worksheetSubtitle(request), 'Başlangıç: 4×4 Orta · 5 adım');
  assert.equal(
    worksheetRoute(request),
    '4×4 Orta → 4×4 Zor → 4×4 Uzman → 6×6 Çok Kolay → 6×6 Kolay',
  );
});

void test('PDF: soru dosyası geçerli, xref sağlam, font gömülü, cevap yok', () => {
  const request = options({ size: 4, level: 2, steps: 4 });
  const text = questionsText(request, { answers: true });
  assert.ok(text.startsWith('%PDF-1.4'));
  assert.ok(text.trimEnd().endsWith('%%EOF'));
  assert.match(text, /\/Count 4\b/);
  assert.equal(text.match(/\/Type \/Page\b/g)?.length, 4);
  assert.equal(text.match(/\(1\. Bulmaca\) Tj/g)?.length, 4);
  assert.equal(text.match(/\(2\. Bulmaca\) Tj/g)?.length, 4);
  assert.ok(!text.includes('Çözüm'));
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

void test('cevap anahtarı ayrı PDF: adım sırası, isimsiz, teşvik işareti yok', () => {
  const request = options({ size: 4, level: 1, steps: 2 });
  const docs = docsOf(request, { answers: true });
  assert.ok(docs.answers);
  const text = latin1(docs.answers);
  assert.match(text, /\/Count 2\b/);
  assert.equal(text.match(/\/Type \/Page\b/g)?.length, 2);
  assert.equal(text.match(/\(Çözüm · 1\. Bulmaca\) Tj/g)?.length, 2);
  assert.equal(text.match(/\(Çözüm · 2\. Bulmaca\) Tj/g)?.length, 2);
  assert.ok(text.includes('(Sayfa 1 / 2) Tj'));
  assert.ok(text.includes('(Sayfa 2 / 2) Tj'));

  const embedded = embeddedText(text);
  const order = [
    'Çözüm · 1. Adım · 4×4 Kolay',
    'Çözüm · 2. Adım · 4×4 Orta',
  ].map((label) => {
    const index = embedded.indexOf(label);
    assert.ok(index >= 0, `${label} bulunmalı`);
    return index;
  });
  assert.deepEqual(order, [...order].sort((a, b) => a - b));
  assert.ok(!embedded.includes('Sonraki:'));
  assert.ok(!embedded.includes('★'));
  assert.ok(!embedded.includes('Kâşif'));
  assert.ok(embedded.includes('Başlangıç: 4×4 Kolay · 2 adım'));

  assert.equal(docsOf(request, { answers: false }).answers, null);
});

void test('PDF: isim her sayfada, boş bırakılınca yazılmaz', () => {
  const request = options({ size: 4, level: 1, steps: 3 });
  const named = embeddedText(
    questionsText(request, { studentNames: ['Şeyma Yağmur'] }),
  );
  assert.equal(named.match(/Şeyma Yağmur/g)?.length, 3);
  assert.ok(named.includes('1. Adım · 4×4 Kolay · Çırak'));
  assert.ok(named.indexOf('Şeyma Yağmur') < named.indexOf('1. Adım'));

  const anonymous = embeddedText(
    questionsText(request, { studentNames: ['   ', ''] }),
  );
  assert.ok(!anonymous.includes('Şeyma'));
  assert.ok(anonymous.includes('1. Adım · 4×4 Kolay · Çırak'));

  const long = embeddedText(
    questionsText(request, { studentNames: ['Ayşe Nur Gülşah Doğanay'] }),
  );
  assert.ok(long.includes('Ayşe Nur Gülşah Doğanay'));
});

void test('çoklu isim: her isme tam set, isim isim arka arkaya', () => {
  const request = options({ size: 4, level: 1, steps: 2 });
  const extra: Partial<WorksheetPdfOptions> = {
    studentNames: ['Ayşe Yılmaz', 'Ali Kaya'],
    answers: true,
  };
  const docs = docsOf(request, extra);
  const pages = pageTexts(latin1(docs.questions));
  assert.equal(pages.length, 4);
  assert.ok(pages[0].includes('Ayşe Yılmaz') && pages[0].includes('1. Adım · 4×4 Kolay'));
  assert.ok(pages[1].includes('Ayşe Yılmaz') && pages[1].includes('2. Adım · 4×4 Orta'));
  assert.ok(pages[2].includes('Ali Kaya') && pages[2].includes('1. Adım · 4×4 Kolay'));
  assert.ok(pages[3].includes('Ali Kaya') && pages[3].includes('2. Adım · 4×4 Orta'));
  assert.ok(!pages[0].includes('Ali Kaya'));
  assert.ok(latin1(docs.questions).includes('(Sayfa 4 / 4) Tj'));

  // Cevap anahtarı tek kopya, isimsiz: isim sayısından bağımsız.
  const answers = latin1(docs.answers!);
  assert.match(answers, /\/Count 2\b/);
  assert.ok(answers.includes('(Sayfa 2 / 2) Tj'));
  assert.ok(!answers.includes('Ayşe'));
  assert.ok(!answers.includes('Ali Kaya'));
  const answerPages = pageTexts(answers);
  assert.ok(answerPages[0].includes('Çözüm · 1. Adım · 4×4 Kolay'));
  assert.ok(answerPages[1].includes('Çözüm · 2. Adım · 4×4 Orta'));
});

void test('çoklu isim: en fazla 10 isim, fazlası yok sayılır', () => {
  const request = options({ size: 4, level: 1, steps: 1 });
  const many = Array.from({ length: 12 }, (_, index) => `Öğrenci ${index + 1}`);
  const text = questionsText(request, { studentNames: many });
  const embedded = embeddedText(text);
  assert.equal(embedded.match(/Öğrenci \d+/g)?.length, 10);
  assert.ok(embedded.includes('Öğrenci 10'));
  assert.ok(!embedded.includes('Öğrenci 11'));
  assert.equal(text.match(/\/Type \/Page\b/g)?.length, 10);
  assert.ok(text.includes('(Sayfa 10 / 10) Tj'));

  // İsimlerin başındaki/sonundaki boşluklar kırpılır, boş satırlar atlanır.
  const trimmed = embeddedText(
    questionsText(request, {
      studentNames: ['  Ali   Kaya  ', '', '  ', 'Zeynep  Demir'],
    }),
  );
  assert.ok(trimmed.includes('Ali Kaya'));
  assert.ok(trimmed.includes('Zeynep Demir'));
  assert.equal(trimmed.match(/Ali Kaya/g)?.length, 1);
});

void test('PDF: çok uzun isim sayfaya taşmadan kısaltılır', () => {
  const request = options({ size: 12, level: 4, steps: 1 });
  const embedded = embeddedText(
    questionsText(request, { studentNames: ['W'.repeat(60)] }),
  );
  assert.ok(embedded.includes('…'));
  assert.ok(!embedded.includes('W'.repeat(40)));
});

void test('PDF: 12×12 tahtada harf sembolleri ve kalın kutu çizgileri', () => {
  const request = options({ size: 12, level: 0, steps: 1 });
  const text = questionsText(request);
  const embedded = embeddedText(text);
  assert.ok(embedded.includes('1. Adım · 12×12 Çok Kolay · Kare Fatihi'));
  assert.ok(embedded.includes('Sonraki: 12×12 Kolay · Elmas Kâşif'));
  // 10–12 sayı yerine A/B/C harfleri basılmalı.
  assert.match(text, /\((A|B|C)\) Tj/);
  // kutu sınırları 1.3 pt kalın çizgiyle çizilmeli.
  assert.match(text, /1\.3 w/);
  const letters = (text.match(/\([ABC]\) Tj/g) ?? []).length;
  assert.ok(letters > 0);

  const docs = docsOf(request, { answers: true });
  const answerText = latin1(docs.answers!);
  assert.ok(answerText.includes('(Çözüm · 1. Bulmaca) Tj'));
  assert.match(answerText, /\((A|B|C)\) Tj/);
  assert.ok(embeddedText(answerText).includes('Çözüm · 1. Adım · 12×12 Çok Kolay'));
});

void test('PDF: sayfa sayısı adım ve isim sayısına uyar', () => {
  const cases = [
    { steps: 1, names: 0, pages: 1 },
    { steps: 3, names: 0, pages: 3 },
    { steps: 5, names: 0, pages: 5 },
    { steps: 5, names: 1, pages: 5 },
    { steps: 5, names: 2, pages: 10 },
    { steps: 4, names: 3, pages: 12 },
  ] as const;
  for (const item of cases) {
    const request = options({ size: 4, level: 2, steps: item.steps });
    const names = Array.from(
      { length: item.names },
      (_, index) => `Öğrenci ${index + 1}`,
    );
    const docs = docsOf(request, { studentNames: names, answers: true });
    const text = latin1(docs.questions);
    assert.match(text, new RegExp(`/Count ${item.pages}\\b`));
    assert.equal(text.match(/\/Type \/Page\b/g)?.length, item.pages);
    const answers = latin1(docs.answers!);
    assert.match(answers, new RegExp(`/Count ${item.steps}\\b`));
  }
});

void test('PDF: font yoksa ya da bozuksa Latin-1 yedeğiyle geçerli çıktı', () => {
  const request = options({ size: 4, level: 2, steps: 1 });
  const text = questionsText(
    request,
    { studentNames: ['Ahmet Yılmaz'], answers: true },
    false,
  );
  assert.ok(!text.includes('/F3'));
  assert.ok(!text.includes('/FontFile2'));
  assert.ok(text.includes('(Ahmet Yilmaz · 1. Adim · 4×4 Orta · Kâsif) Tj'));
  assert.ok(text.includes('(1. Bulmaca) Tj'));

  const broken = worksheetDocuments(
    buildWorksheet(request),
    {
      title: 'Sudoku Çalışma Sayfası',
      subtitle: worksheetSubtitle(request),
      footer: 'sudokuoyna.vercel.app',
      studentNames: ['Ahmet Yılmaz'],
      answers: true,
    },
    new Uint8Array([1, 2, 3, 4]),
  );
  const brokenText = latin1(broken.questions);
  assert.ok(!brokenText.includes('/F3'));
  assert.ok(brokenText.includes('(Ahmet Yilmaz · 1. Adim · 4×4 Orta · Kâsif) Tj'));
  assert.ok(broken.answers);
});
