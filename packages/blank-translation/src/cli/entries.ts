import type { LocaleEntry } from '../locales.ts';

export type Entries = Readonly<Record<string, LocaleEntry>>;

/** A change to a locale file as a plain function: what the caller wants to know, and the new entries. */
export type Edit<Answer = void> = (entries: Entries) => readonly [answer: Answer, entries: Entries];

/** Adds entries. An entry that is already in the file always wins. */
export const add =
  (added: Entries): Edit =>
  (entries) => [undefined, { ...added, ...entries }];

/**
 * Replaces entries, for a person's edit, which wins over what is in the file. Fields that a team added
 * to an entry, such as a note, stay.
 */
export const set =
  (changed: Entries): Edit =>
  (entries) => {
    const next = { ...entries };
    for (const [id, entry] of Object.entries(changed)) next[id] = { ...entries[id], ...entry };
    return [undefined, next];
  };

export const remove =
  (ids: readonly string[]): Edit =>
  (entries) => {
    const next = { ...entries };
    for (const id of ids) delete next[id];
    return [undefined, next];
  };

/**
 * Approves and deletes entries, but only those that still have the source, target and state that the
 * caller checked. A person can edit the file while a command runs. Answers with the keys it left alone.
 */
export const decide =
  (accepted: Entries, rejected: Entries): Edit<readonly string[]> =>
  (entries) => {
    const next = { ...entries };
    const changed: string[] = [];
    const same = (id: string, checked: LocaleEntry) => {
      const now = Object.hasOwn(entries, id) ? entries[id] : undefined;
      return (
        now?.source === checked.source &&
        now.target === checked.target &&
        now.state === checked.state
      );
    };
    for (const [id, checked] of Object.entries(accepted)) {
      if (same(id, checked)) next[id] = { ...entries[id], ...checked, state: 'accepted' };
      else changed.push(id);
    }
    for (const [id, checked] of Object.entries(rejected)) {
      if (same(id, checked)) delete next[id];
      else changed.push(id);
    }
    return [changed, next];
  };

/** Each entry as it is printed in the file. A change keeps the other entries, so only new ones are printed. */
const printed = new WeakMap<LocaleEntry, string>();

function printEntry(entry: LocaleEntry): string {
  let text = printed.get(entry);
  if (text === undefined) {
    // A line break inside a string is written as \\n, so these are only the ones between fields.
    text = JSON.stringify(entry, null, 2).replaceAll('\n', '\n  ');
    printed.set(entry, text);
  }
  return text;
}

/** The content of a locale file. Sorted by key, so that two branches rarely touch the same line. */
export function printEntries(entries: Entries): string {
  const lines = Object.entries(entries)
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([id, entry]) => `  ${JSON.stringify(id)}: ${printEntry(entry)}`);
  return lines.length ? `{\n${lines.join(',\n')}\n}\n` : '{}\n';
}
