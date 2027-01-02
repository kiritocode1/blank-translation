import { showSaved } from 'blank-translation/react/marker';
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { EDITOR_PATH } from '../../editor-path.ts';
import { markersOn } from './utils/owner';

// The texts of the page and what the editor server knows about each one. The server is `blank-translation edit`,
// which the Vite and Next.js plugins start with the dev server.

export type Issue = { severity: 'review' | 'reject'; code: string; detail: string };
export type Case = { key: string; label: string; source: string; value: string };
export type Fields =
  | { kind: 'text'; value: string }
  | { kind: 'choice'; name: string; choice: string; cases: Array<Case> };

export interface Text {
  id: string;
  source: string;
  context?: string;
  places: Array<string>;
  elements: Array<{ id: number; name: string; label: string }>;
  state: 'accepted' | 'review' | 'missing';
  issues: Array<Issue>;
  fields: Fields;
}

export interface State {
  sourceLocale: string;
  locale: string;
  direction: 'ltr' | 'rtl';
  texts: Array<Text>;
}

/** What a person has to do with a text: nothing, look at it, write it, or fix it. */
export type Status = 'accepted' | 'review' | 'missing' | 'broken';

/** One place on the page that shows a text. One text can show in two places, so each place has its own key. */
export interface TextEntry {
  key: string;
  marker: Element;
  text: Text;
  status: Status;
}

export const statusOf = (text: Text): Status =>
  text.issues.some((issue) => issue.severity === 'reject') ? 'broken' : text.state;

export const needsPerson = (entry: TextEntry): boolean => entry.status !== 'accepted';

export const ISSUES: Record<string, string> = {
  malformed: 'The format is broken',
  'no-words': 'No words',
  untranslated: 'Still the source text',
  unchanged: 'Same as the source',
  'wrong-script': 'Letters from another script',
  commentary: 'Reads like a note',
  'context-leaked': 'Context copied in',
  repetition: 'Words repeat',
  'too-long': 'Much longer than the source',
  'value-lost': 'A link, address or number changed',
  'name-lost': 'A name or code changed',
  'meaning-lost': 'The meaning may have changed',
  'term-missing': 'A glossary word is missing',
  'date-order': "A date in the source's order",
  'no-context': 'Translated without context',
  'choice-lost': 'A plural or select is missing',
  'case-missing': 'A case is missing',
  'case-unknown': 'A case this language lacks',
  'variable-lost': 'A variable is missing',
  'variable-unknown': 'A variable the source lacks',
  'variable-repeated': 'A variable repeats',
  'tag-lost': 'An element is missing',
  'tag-unknown': 'An element the source lacks',
  'tag-emptied': 'An element lost its words',
  'tag-split': 'An element is split',
  'tag-moved': 'An element moved',
};

/** The issue that a person must see first: one that blocks approval, else the first one. */
export function firstIssue(text: Text): Issue | undefined {
  return text.issues.find((issue) => issue.severity === 'reject') ?? text.issues[0];
}

/** A short word for a status, for the tag of a row and the name over a picked text. */
export function statusLabel(entry: TextEntry): string {
  switch (entry.status) {
    case 'accepted':
      return 'approved';
    case 'missing':
      return 'not translated';
    case 'review':
      return 'to review';
    case 'broken': {
      const issue = firstIssue(entry.text);

      return issue ? (ISSUES[issue.code] ?? issue.code).toLowerCase() : 'broken';
    }
  }
}

// In Next.js the plugin puts the editor's address here, and the page calls 127.0.0.1 directly. In
// Vite the dev server answers on the app's own address, at EDITOR_PATH.
declare const process: { readonly env: Readonly<Record<string, string | undefined>> };

function editorBase(): string {
  try {
    return process.env.BLANK_TRANSLATION_EDITOR_URL || EDITOR_PATH;
  } catch {
    return EDITOR_PATH;
  }
}

/** In Next.js the page gets a changed translation by itself. In Vite it keeps the words it loaded. */
const keepsLoadedWords = (): boolean => editorBase() === EDITOR_PATH;

type SavedWords = { locale: string; text: string; message: string };

// The other tabs of the app in this browser. One channel for the page, because a channel does not hear itself.
let tabs: BroadcastChannel | undefined;
const otherTabs = (): BroadcastChannel => {
  tabs ??= new BroadcastChannel('blank-translation-editor');

  return tabs;
};

/** Shows the words of a save on this page and in the other tabs, where the page does not load them itself. */
export function shareSaved(words: SavedWords): void {
  if (!keepsLoadedWords()) {
    return;
  }

  showSaved(words, words.message);
  otherTabs().postMessage(words);
}

/** Shows what another tab saved, and loads the texts again. */
export function useSavesElsewhere(reload: () => Promise<void>): void {
  useEffect(() => {
    if (!keepsLoadedWords()) {
      return;
    }

    const channel = otherTabs();
    const onMessage = ({ data }: MessageEvent<SavedWords>): void => {
      showSaved(data, data.message);
      void reload();
    };
    channel.addEventListener('message', onMessage);

    return () => channel.removeEventListener('message', onMessage);
  }, [reload]);
}

export interface Answer<T> {
  ok: boolean;
  status: number;
  data: T & { message?: string };
}

export async function request<T>(path: string, body?: unknown): Promise<Answer<T>> {
  try {
    const response = await fetch(`${editorBase()}/api/${path}`, {
      method: body ? 'POST' : 'GET',
      headers: body ? { 'content-type': 'application/json' } : {},
      body: body ? JSON.stringify(body) : null,
    });
    // SAFETY: the editor server answers with this shape. Something else that answers, such as a proxy with an
    // HTML page, is not JSON, and then the answer is not ok.
    const json: unknown = await response.json().catch(() => null);
    const data = (json ?? {}) as T & { message?: string };

    return { ok: response.ok && json !== null, status: response.status, data };
  } catch {
    // SAFETY: the message is the only field a failed request has.
    return {
      ok: false,
      status: 0,
      data: { message: 'The editor is not running. Restart the dev server.' } as T & {
        message?: string;
      },
    };
  }
}

/** The texts of the language from the server. `off` holds why it has none. */
export type Loaded =
  { kind: 'loading' } | { kind: 'off'; message: string } | { kind: 'ready'; state: State };

export function useEditorState(
  locale: string,
  isSource: boolean,
): { loaded: Loaded; reload: () => Promise<void> } {
  // The texts keep the language they were loaded for. After the app changes its language, the texts of
  // the old one must never show or be saved under the new one, so they count as loading until the new
  // ones arrive. Only the newest request for the current language may set them.
  const [held, setHeld] = useState<{ locale: string; loaded: Loaded }>({
    locale,
    loaded: { kind: 'loading' },
  });
  const latest = useRef(0);
  const current = useRef(locale);

  useEffect(() => {
    current.current = locale;
  }, [locale]);

  const reload = useCallback(async (): Promise<void> => {
    if (isSource) {
      return;
    }

    const mine = ++latest.current;
    const answer = await request<State>(`state?locale=${encodeURIComponent(locale)}`);

    if (mine !== latest.current || locale !== current.current) {
      return;
    }

    setHeld({
      locale,
      loaded: answer.ok
        ? { kind: 'ready', state: answer.data }
        : { kind: 'off', message: answer.data.message ?? 'The editor is not running.' },
    });
  }, [locale, isSource]);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { loaded: held.locale === locale ? held.loaded : { kind: 'loading' }, reload };
}

// Each marker keeps its key while it stays on the page, so a panel stays on the same place of a text.
const keys = new WeakMap<Element, string>();
let nextKey = 0;

function keyOf(marker: Element): string {
  let key = keys.get(marker);

  if (key === undefined) {
    key = `t${nextKey++}`;
    keys.set(marker, key);
  }

  return key;
}

/** Changes of the page that can add, remove or change a text. */
function subscribePage(onChange: () => void): () => void {
  let frame = 0;
  const observer = new MutationObserver((records) => {
    if (
      records.every(
        (record) =>
          record.target instanceof Element &&
          record.target.closest('[data-blank-translation-editor]'),
      )
    ) {
      return;
    }

    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(onChange);
  });
  observer.observe(document.body, {
    childList: true,
    subtree: true,
    characterData: true,
    attributes: true,
    attributeFilter: ['data-bt-source', 'data-bt-id'],
  });

  return () => {
    cancelAnimationFrame(frame);
    observer.disconnect();
  };
}

/** The markers of the page as one string, so the snapshot changes only when they change. */
let markerList: Array<Element> = [];
let markerSignature = '';

function pageSnapshot(): Array<Element> {
  const markers = markersOn(document);
  const signature = markers
    .map((marker) => `${keyOf(marker)}:${marker.getAttribute('data-bt-id') ?? ''}`)
    .join(',');

  if (signature !== markerSignature) {
    markerSignature = signature;
    markerList = markers;
  }

  return markerList;
}

const noMarkers = (): Array<Element> => [];

/** The texts on the page, in the order of the document, with what the server knows about each one. */
export function usePageTexts(state: State | undefined, onUnknown: () => void): Array<TextEntry> {
  const markers = useSyncExternalStore(subscribePage, pageSnapshot, noMarkers);
  // The same markers and state give the same entries, so a page that holds an entry keeps its identity across renders.
  const [entries, unknown] = useMemo(() => entriesOf(markers, state), [markers, state]);

  // A text added while the page runs, through a hot reload, is not in the state yet. Ask again, at most once a second.
  useEffect(() => {
    if (!unknown) {
      return;
    }

    const timer = window.setTimeout(onUnknown, 1000);

    return () => window.clearTimeout(timer);
  }, [unknown, onUnknown]);

  return entries;
}

function entriesOf(
  markers: ReadonlyArray<Element>,
  state: State | undefined,
): [Array<TextEntry>, boolean] {
  if (!state) {
    return [[], false];
  }

  // By key first: one source can be two texts with different contexts.
  const byId = new Map(state.texts.map((text) => [text.id, text]));
  const bySource = new Map(state.texts.map((text) => [text.source, text]));
  const entries: Array<TextEntry> = [];
  let unknown = false;

  for (const marker of markers) {
    const id = marker.getAttribute('data-bt-id');
    const text = id ? byId.get(id) : bySource.get(marker.getAttribute('data-bt-source') ?? '');

    if (text) {
      entries.push({ key: keyOf(marker), marker, text, status: statusOf(text) });
    } else {
      unknown = true;
    }
  }

  return [entries, unknown];
}

/** The words that the page shows for a text now, which are the source while it has no approved translation. */
export function shownText(entry: TextEntry): string {
  return entry.marker.textContent?.replace(/\s+/g, ' ').trim() || entry.text.source;
}
