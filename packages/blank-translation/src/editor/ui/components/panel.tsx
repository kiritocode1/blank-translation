// Adapted from glimse (MIT, github.com/Smintfy/glimse, packages/glimse/src/components/panel.tsx).
import type { ReactNode, Ref } from 'react';
import type { TextEntry } from '../data';
import { shownText } from '../data';
import { useFullText } from '../hooks/use-full-text';
import type { PanelPage } from '../utils/model';
import { BackIcon, CloseIcon } from './icons';
import { Count } from './kit';
import { Hinted } from './tip';

interface PanelProps {
  /** Only the panel that shows has the id. The toolbar points to it, and focus goes into it. */
  id: string | undefined;
  panelRef: Ref<HTMLElement>;
  page: PanelPage['kind'];
  /** The panel is in its exit transition. */
  closing: boolean;
  /** The content of the header: a title, and the parts after it. */
  header: ReactNode;
  children: ReactNode;
}

export function Panel(props: PanelProps): ReactNode {
  const { full, handlers } = useFullText();

  return (
    // Focus lands on the panel only as a fallback, and the controls inside show where it is.
    <section
      ref={props.panelRef}
      id={props.id}
      className="panel"
      data-page={props.page}
      data-closing={props.closing || undefined}
      aria-label="Translation editor"
      tabIndex={-1}
      {...handlers}
    >
      <header className="header">{props.header}</header>
      {props.children}
      {full && (
        // The row has the whole name already, so a screen reader does not get the tip.
        <span
          className="full-text"
          role="tooltip"
          aria-hidden="true"
          data-part="full-text"
          data-under={full.under || undefined}
          style={{ left: full.left, top: full.top, maxWidth: full.maxWidth }}
        >
          {full.text}
        </span>
      )}
    </section>
  );
}

/** The header of the text list: the number of texts that need a person, and the language at the far end. */
export function ListHeader({
  toCheck,
  language,
}: {
  toCheck: number;
  language: string;
}): ReactNode {
  return (
    <div className="heading">
      <h2 className="title">Texts</h2>
      {toCheck > 0 && (
        <Count value={toCheck} label={toCheck === 1 ? 'text to check' : 'texts to check'} />
      )}
      <span className="path" data-part="language">
        <bdi>{language}</bdi>
      </span>
    </div>
  );
}

export function SettingsHeader(): ReactNode {
  return <h2 className="title">Settings</h2>;
}

interface BackButtonProps {
  /** The value of `data-tip`. The two panels can show together while one closes, so each has its own. */
  target: string;
  /** The name of the page that Back goes to. */
  label: string;
  onBack: () => void;
}

function BackButton({ target, label, onBack }: BackButtonProps) {
  return (
    <Hinted target={target} label={label} side="below" align="start">
      <button type="button" className="icon-button" onClick={onBack} aria-label="Back">
        <BackIcon />
      </button>
    </Hinted>
  );
}

export function ShortcutsHeader({ onBack }: { onBack: () => void }): ReactNode {
  return (
    <>
      <BackButton target="back-to-settings" label="Settings" onBack={onBack} />
      <div className="heading">
        <h2 className="title">Keyboard shortcuts</h2>
      </div>
    </>
  );
}

interface TextHeaderProps {
  entry: TextEntry;
  onBack: () => void;
  /** Undefined for the panel at the toolbar, which the toolbar closes. */
  onClose: (() => void) | undefined;
}

/** The header of a text page: Back, the words of the text on the page, and Close for a panel beside the text. */
export function TextHeader({ entry, onBack, onClose }: TextHeaderProps): ReactNode {
  return (
    <>
      <BackButton target="back" label="Texts" onBack={onBack} />
      <div className="heading">
        <h2 className="title" data-full="">
          {shownText(entry)}
        </h2>
      </div>
      {onClose && (
        <Hinted target="close" label="Close" side="below" align="end">
          <button
            type="button"
            className="icon-button"
            onClick={onClose}
            aria-label="Close"
            data-part="close"
          >
            <CloseIcon />
          </button>
        </Hinted>
      )}
    </>
  );
}
