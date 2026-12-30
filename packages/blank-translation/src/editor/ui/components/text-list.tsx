// The text list, in the place and the look of the machine list of glimse (MIT, github.com/Smintfy/glimse,
// packages/glimse/src/components/machine-list.tsx).
import type { ReactNode } from 'react';
import type { Status, TextEntry } from '../data';
import { needsPerson, shownText } from '../data';
import { InfoIcon } from './icons';
import { Empty, moveRowFocus, Scroller } from './kit';

/** The word on the tag of a row. A text that needs nobody has no tag. */
const TAGS: Record<Exclude<Status, 'accepted'>, string> = {
  broken: 'fix',
  review: 'review',
  missing: 'missing',
};

interface TextListProps {
  entries: ReadonlyArray<TextEntry>;
  onOpen: (key: string) => void;
}

/** Each text of the page, in the order of the page. A text that needs nobody is muted, and the others have a tag. */
export function TextList({ entries, onOpen }: TextListProps): ReactNode {
  if (entries.length === 0) {
    return (
      <div className="page">
        <Empty icon={<InfoIcon />} title="No texts on this page">
          Texts in a <code>{'<T>'}</code> show here.
        </Empty>
      </div>
    );
  }

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: the rows are buttons; the arrow keys move between them.
    <div className="page" onKeyDown={(event) => moveRowFocus(event, '[data-row]')}>
      <Scroller>
        <ul className="list">
          {entries.map((entry) => (
            <li key={entry.key}>
              <TextRow entry={entry} onOpen={onOpen} />
            </li>
          ))}
        </ul>
      </Scroller>
    </div>
  );
}

function TextRow({ entry, onOpen }: { entry: TextEntry; onOpen: (key: string) => void }) {
  const check = needsPerson(entry);

  return (
    <button
      type="button"
      className="row"
      data-row="text"
      data-text={entry.key}
      data-check={check || undefined}
      onClick={() => onOpen(entry.key)}
    >
      <span className="name" data-part="row-name" data-full="">
        {shownText(entry)}
      </span>
      {entry.status !== 'accepted' && (
        <span className="tag row-end" data-part="tag" data-status={entry.status}>
          {TAGS[entry.status]}
        </span>
      )}
    </button>
  );
}
