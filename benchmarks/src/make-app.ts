import { mkdir, rm, symlink, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Writes an app for timing the command: `files` source files, of which every fourth has five messages.
 * Its model answers at once with the source text, so the time measured is the command's own.
 *
 *   node src/make-app.ts <folder> [files]
 */
export async function makeApp(folder: string, files: number): Promise<number> {
  await rm(join(folder, 'src'), { recursive: true, force: true });
  await rm(join(folder, 'locales'), { recursive: true, force: true });
  await mkdir(join(folder, 'node_modules'), { recursive: true });
  const library = resolve(
    dirname(fileURLToPath(import.meta.url)),
    '../../packages/blank-translation',
  );
  await symlink(library, join(folder, 'node_modules/blank-translation')).catch(
    (error: NodeJS.ErrnoException) => {
      if (error.code !== 'EEXIST') throw error;
    },
  );
  await writeFile(join(folder, 'package.json'), '{ "name": "timing-app", "type": "module" }\n');
  await writeFile(join(folder, 'translation.ts'), SETUP);
  let messages = 0;
  for (let i = 0; i < files; i++) {
    const path = join(folder, 'src', `part-${i % 40}`, `view-${i}.tsx`);
    await mkdir(dirname(path), { recursive: true });
    const translated = i % 4 === 0;
    if (translated) messages += 5;
    await writeFile(path, view(i, translated));
  }
  return messages;
}

const SETUP = `import { blankTranslation } from 'blank-translation';

const inGerman = (text, to) => text.replace('Invoice', 'Rechnung ' + to);
const model = process.env.ONE_BY_ONE
  ? { reads: 'sentences', runsOn: 'computer', translate: async (sentences, { to }) => sentences.map((s) => inGerman(s, to)) }
  : async ({ to, messages }) => Object.fromEntries(messages.map((m) => [m.id, inGerman(m.source, to)]));

export const bt = blankTranslation({ sourceLocale: 'en', locales: ['en', 'de', 'fr', 'es'], model });
`;

/** A component of a usual size, about 90 lines, so that parsing costs what it does in an app. */
function view(i: number, translated: boolean): string {
  const text = (words: string) => (translated ? `<T>${words}</T>` : `<span>${words}</span>`);
  const rows = Array.from(
    { length: 12 },
    (
      _,
      row,
    ) => `        <li key="${row}" className={styles.row} onClick={() => setOpen(open === ${row} ? null : ${row})}>
          <Icon name="item-${row}" size={16} />
          <span className={open === ${row} ? styles.active : styles.idle}>{items[${row}]?.label ?? '—'}</span>
        </li>`,
  ).join('\n');
  return `import { useMemo, useState } from 'react';
${translated ? "import { Plural, T } from 'blank-translation/react';\n" : ''}import { Icon } from '../icon';
import styles from './view.module.css';

type Item = { readonly id: string; readonly label: string; readonly total: number };
type Props = { readonly items: readonly Item[]; readonly name: string; readonly count: number };

export function View${i}({ items, name, count }: Props) {
  const [open, setOpen] = useState<number | null>(null);
  const total = useMemo(() => items.reduce((sum, item) => sum + item.total, 0), [items]);
  return (
    <section className={styles.view} data-count={count} data-total={total}>
      <h2>${text(`Invoice list number ${i} of the year`)}</h2>
      <p>${text(`Invoice ${i} was sent to <b>{name}</b> this morning.`)}</p>
      <p>${text(`Invoice {count} in group ${i} waits for your approval.`)}</p>
      <p>${text(`Invoice page ${i}: read <a href="/help">the guide</a> before you start.`)}</p>
      <p>${text(`Invoice archive ${i} keeps every document for ten years.`)}</p>
      <ul>
${rows}
      </ul>
    </section>
  );
}
`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [folder, files = '2000'] = process.argv.slice(2);
  if (!folder) throw new Error('Usage: node src/make-app.ts <folder> [files]');
  console.log(`${await makeApp(resolve(folder), Number(files))} messages in ${files} files`);
}
