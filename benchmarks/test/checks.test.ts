import { describe, expect, it } from 'vitest';
import { avoid, digits, keep, term } from '../src/case.ts';
import { missingNumbers, runChecks } from '../src/checks.ts';

describe('missingNumbers', () => {
  it.each([
    ['30 days', '٣٠ يومًا'],
    ['a fee of 1.5%', 'eine Gebühr von 1,5 %'],
    ['up to 1000 users', 'jusqu’à 1 000 utilisateurs'],
    ['10117 Berlin', '10\u202f117 Berlin'],
    ['IBAN DE89 3704 0044', 'IBAN DE89370400 44'],
    ['{count} files and 3 folders', '3 Ordner und {count} Dateien'],
    ['It expires in 10 minutes.', '十分钟后失效'],
    ['within 14 days', '十四日以内'],
    ['after 30 days', '三十天后'],
    ['since 2025', '二〇二五年以来'],
    ['under Article 6', '根据第六条'],
  ])('finds every number of %j in %j', (source, target) => {
    expect(missingNumbers(source, target)).toEqual([]);
  });

  it('reports a changed or dropped number', () => {
    expect(missingNumbers('Pay 30 days after 1.5% interest', 'Zahlen nach 3 Tagen')).toEqual([
      '30',
      '1.5',
    ]);
  });

  it('keeps a decimal apart from a whole number', () => {
    expect(missingNumbers('a fee of 1.5%', 'eine Gebühr von 15 %')).toEqual(['1.5']);
  });

  it('reads a CJK numeral as a number only before a counter or after 第', () => {
    // The 一 of 一般 (general) is not the 1 of "(1)".
    expect(missingNumbers('Article 6(1)', '第6条一般规定')).toEqual(['1']);
  });

  it('counts a number twice when it appears twice', () => {
    expect(missingNumbers('5 of 5', '5 von')).toEqual(['5']);
  });

  it('ignores numbers inside message syntax', () => {
    expect(missingNumbers('{n, plural, =0 {none} other {#}}', 'keine')).toEqual([]);
  });
});

describe('runChecks', () => {
  const gdpr = term('gdpr', { de: ['DSGVO'], fr: ['RGPD'] });
  const save = avoid('save as store', { de: ['speichern'] });

  it('passes keep only for the exact text', () => {
    const iban = keep('DE89 3704 0044');
    expect(runChecks([iban], '', 'IBAN DE89 3704 0044', 'de')).toEqual([
      { check: 'keep DE89 3704 0044', pass: true },
    ]);
    expect(runChecks([iban], '', 'IBAN DE8937040044', 'de')[0]?.pass).toBe(false);
  });

  it('fails keep when the text is part of a longer word', () => {
    const command = keep('npm install');
    const email = keep('finance@acme.example');
    expect(runChecks([command], '', 'npm installieren', 'de')[0]?.pass).toBe(false);
    expect(runChecks([command], '', 'Führen Sie „npm install“ aus.', 'de')[0]?.pass).toBe(true);
    expect(runChecks([command], '', 'npm installを実行します', 'ja')[0]?.pass).toBe(true);
    expect(runChecks([keep('F2')], '', 'F2를 누르세요', 'ko')[0]?.pass).toBe(true);
    expect(runChecks([keep('F2')], '', 'ファンクションキーF2を押す', 'ja')[0]?.pass).toBe(true);
    expect(runChecks([email], '', 'confinance@acme.example', 'ar')[0]?.pass).toBe(false);
    expect(runChecks([email], '', '(finance@acme.example).', 'ar')[0]?.pass).toBe(true);
  });

  it('matches a whole-word term only as a whole word', () => {
    const book = term('book (noun)', { de: ['Buch'], ja: ['本'] }, { whole: true });
    expect(runChecks([book], '', 'Buchen', 'de')[0]?.pass).toBe(false);
    expect(runChecks([book], '', 'Buch', 'de')[0]?.pass).toBe(true);
    expect(runChecks([book], '', '本のカテゴリ', 'ja')[0]?.pass).toBe(true);
  });

  it('compares terms without case', () => {
    expect(runChecks([gdpr], '', 'gemäß der dsgvo', 'de')).toEqual([
      { check: 'term gdpr', pass: true },
    ]);
    expect(runChecks([gdpr], '', 'gemäß der Verordnung', 'de')[0]?.pass).toBe(false);
  });

  it('fails avoid when a listed word is present', () => {
    expect(runChecks([save], '', 'Jetzt Speichern', 'de')).toEqual([
      { check: 'avoid save as store', pass: false },
    ]);
  });

  it('skips a term or avoid without words for the language', () => {
    expect(runChecks([gdpr, save], '', 'anything', 'ja')).toEqual([]);
  });

  it('names the lost numbers', () => {
    expect(runChecks([digits], 'net 30 days', 'netto 60 Tage', 'de')).toEqual([
      { check: 'digits (lost 30)', pass: false },
    ]);
  });
});
