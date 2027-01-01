import type { Translate } from '../../src/react/client.ts';

// Checked by `tsc`, not run. Each @ts-expect-error is a mistake that only a user saw before.

declare const t: Translate;
declare const text: string;

t('Search files');
t(`Search files`);
t('Search in {folder}', { folder: 'Inbox' });
t('{a} of { b }', { a: 1, b: 2 });
t("It's {name}", { name: 'Ada' });
// @ts-expect-error the value is missing
t('Search in {folder}');
// @ts-expect-error another name
t('Search in {folder}', { foldr: 'Inbox' });
// @ts-expect-error a value that the text does not show
t('Search in {folder}', { folder: 'Inbox', count: 1 });
// @ts-expect-error the text has no variable
t('Search files', { folder: 'Inbox' });

// Plurals, select and what is inside their cases.
t('{count, plural, one {# file} other {# files}}', { count: 2 });
// @ts-expect-error a plural counts a number
t('{count, plural, one {# file} other {# files}}', { count: '2' });
t('{role, select, admin {Admin} other {Member}} since {year}', { role: 'admin', year: 2020 });
// @ts-expect-error "Admin" is the text of a case, not a variable
t('{role, select, admin {Admin} other {Member}}', { role: 'admin', Admin: 'x', Member: 'y' });
t('{n, plural, one {{who} has # file} other {{who} has # files in {folder}}}.', {
  n: 1,
  who: 'Ada',
  folder: 'Inbox',
});
t('{role, select, admin {{n, plural, one {# key} other {# keys}}} other {none}} for {who}', {
  role: 'admin',
  n: 1,
  who: 'Ada',
});
t('{place, selectordinal, one {#st} two {#nd} few {#rd} other {#th}}', { place: 1 });
// Quoted text: the bundler plugin reads it, and the types accept any value.
t("Write '{'name'}' for {what}", { what: 'a variable' });

// @ts-expect-error the text is not fixed
t(text);
// @ts-expect-error a part of the text changes
t(`Hello ${text}`);
// @ts-expect-error the same with a number
t(`Row ${text.length} of {total}`, { total: 2 });
// @ts-expect-error the plugin cannot follow t into this function, so its texts would stay untranslated
const lost: (source: string) => string = t;
declare function Row(props: { readonly t: (source: string) => string }): void;
// @ts-expect-error the same through a prop
Row({ t });
declare function GoodRow(props: { readonly t: Translate }): void;
GoodRow({ t });
// A stand-in for a test of your own component.
const fake: Translate = (source: string, ..._values: unknown[]) => source;

export { fake, lost };
