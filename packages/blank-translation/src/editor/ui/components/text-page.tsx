// A text page, in the place and the look of the machine page of glimse (MIT, github.com/Smintfy/glimse,
// packages/glimse/src/components/machine-page.tsx): tabs over a body, notes in the body, and a footer.

import { showDraft, showSaved } from 'blank-translation/react/marker';
import type { ReactNode } from 'react';
import { Fragment, useEffect, useId, useMemo, useRef, useState } from 'react';
import type { Case, Issue, State, TextEntry } from '../data';
import { ISSUES, keepsLoadedWords, request } from '../data';
import type { Tab } from '../utils/model';
import { isApple } from '../utils/shortcut';
import { InfoIcon, WarnIcon } from './icons';
import { Note, Scroller } from './kit';
import { Tabs } from './tabs';

interface TextPageProps {
  entry: TextEntry;
  state: State;
  locale: string;
  tab: Tab;
  onTab: (tab: Tab) => void;
  /** After a save. The overlay loads the texts again, and after an approval it opens the next text to check. */
  onSaved: (approved: boolean) => void;
  /** The first field takes focus when the page opens, as after an approval opened it, so ⌘↵ goes on. */
  focusField: boolean;
}

type SaveAnswer = { target: string; issues: Array<Issue>; state: string };

export function TextPage({
  entry,
  state,
  locale,
  tab,
  onTab,
  onSaved,
  focusField,
}: TextPageProps): ReactNode {
  const baseId = useId();
  const { text } = entry;
  const choice = text.fields.kind === 'choice';
  // The same fields keep the same cases, so the draft goes to the page only when a value changes.
  const cases: Array<Case> = useMemo(
    () =>
      text.fields.kind === 'choice'
        ? text.fields.cases
        : [{ key: '', label: 'Translation', source: text.source, value: text.fields.value }],
    [text.fields, text.source],
  );

  const [values, setValues] = useState(() => cases.map((field) => field.value));
  const [issues, setIssues] = useState(text.issues);
  const [status, setStatus] = useState('');
  const [saving, setSaving] = useState(false);
  const areas = useRef<Array<HTMLTextAreaElement | null>>([]);
  const lastArea = useRef(0);
  const run = useRef(0);

  // An approval disables the fields while it saves, so the focus falls to the page. The next text takes it back.
  useEffect(() => {
    if (focusField) {
      areas.current[0]?.focus();
    }
    // Only when the page opens.
  }, []);

  // The page of the same place stays when the texts load again, so the issues follow the saved text.
  useEffect(() => setIssues(text.issues), [text.issues]);

  const edited = (next = values) =>
    text.fields.kind === 'text'
      ? { id: text.id, target: next[0] ?? '' }
      : {
          id: text.id,
          cases: Object.fromEntries(cases.map((field, index) => [field.key, next[index] ?? ''])),
        };

  // While the page is open, the app shows the draft where the text appears, in every place of it, so a
  // person sees whether the words fit. An empty draft shows the translation, and closing puts it back.
  useEffect(() => {
    const message =
      text.fields.kind === 'text'
        ? (values[0] ?? '')
        : values.every((value) => value === '')
          ? ''
          : `{${text.fields.name}, ${text.fields.choice}, ${cases.map((field, index) => `${field.key} {${values[index] ?? ''}}`).join(' ')}}`;
    showDraft({ locale, text: text.id, owner: baseId }, message === '' ? undefined : message);
  }, [values, text.id, text.fields, cases, locale, baseId]);
  useEffect(
    () => () => showDraft({ locale, text: text.id, owner: baseId }, undefined),
    [locale, text.id, baseId],
  );

  // The checks run 250ms after the last key, and only the newest answer shows.
  useEffect(() => {
    if (values.every((value, index) => value === cases[index]?.value)) {
      return;
    }

    const mine = ++run.current;
    const timer = window.setTimeout(async () => {
      const answer = await request<{ issues: Array<Issue> }>(
        `check?locale=${encodeURIComponent(locale)}`,
        edited(),
      );

      if (mine === run.current && answer.ok) {
        setIssues(answer.data.issues);
      }
    }, 250);

    return () => window.clearTimeout(timer);
    // The check follows the values only.
  }, [values]);

  async function save(approve: boolean): Promise<void> {
    run.current++;
    setSaving(true);
    setStatus('');
    const answer = await request<SaveAnswer>(`save?locale=${encodeURIComponent(locale)}`, {
      ...edited(),
      approve,
    });
    setSaving(false);

    if (answer.status === 422) {
      setIssues(answer.data.issues);
      setStatus('Fix the marked problems first.');

      return;
    }

    if (!answer.ok) {
      setStatus(answer.data.message ?? 'Not saved.');

      return;
    }

    // A text that waits for review shows its source, as it will after a reload.
    if (keepsLoadedWords()) {
      showSaved({ locale, text: text.id }, approve ? answer.data.target : text.source);
    }

    setStatus(approve ? 'Approved.' : 'Saved for later.');
    onSaved(approve);
  }

  function insert(id: number, empty: boolean): void {
    const index = lastArea.current;
    const area = areas.current[index];

    if (!area) {
      return;
    }

    const { selectionStart: start, selectionEnd: end, value } = area;
    const inner = value.slice(start, end);
    const opening = `<x${id}>`;
    const piece = empty ? `<x${id}/>` : `${opening}${inner}</x${id}>`;
    const next = values.map((old, at) =>
      at === index ? value.slice(0, start) + piece + value.slice(end) : old,
    );
    setValues(next);
    const caret = !empty && !inner ? start + opening.length : start + piece.length;
    requestAnimationFrame(() => {
      area.focus();
      area.setSelectionRange(caret, caret);
    });
  }

  const blocking = issues.filter((issue) => issue.severity === 'reject').length;

  return (
    <div className="page">
      <Tabs tab={tab} baseId={baseId} issues={issues.length} onSelect={onTab} />
      <div
        className="tab-body"
        role="tabpanel"
        id={`${baseId}-translation`}
        aria-labelledby={`${baseId}-translation-tab`}
        hidden={tab !== 'translation'}
      >
        <Scroller>
          <div className="fields">
            {text.elements.length > 0 && (
              <div className="elements" role="toolbar" aria-label="Elements">
                {text.elements.map((element) => {
                  const empty = new RegExp(`<x${element.id}\\s*/>`).test(text.source);

                  return (
                    <button
                      key={element.id}
                      type="button"
                      className="element"
                      aria-label={
                        empty
                          ? `Insert x${element.id}, the ${element.label}`
                          : `Wrap the selected words in x${element.id}, the ${element.label}`
                      }
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => insert(element.id, empty)}
                    >
                      <span className="chip" data-tag={element.id % 6} aria-hidden="true">
                        x{element.id}
                      </span>
                      <span aria-hidden="true">{element.label}</span>
                    </button>
                  );
                })}
              </div>
            )}
            {cases.map((field, index) => (
              <div className="field" key={field.key || 'text'}>
                <label className="field-label" htmlFor={`${baseId}-field-${index}`}>
                  {choice ? field.label : 'Translation'}
                </label>
                {choice && (
                  <p className="field-source" lang={state.sourceLocale}>
                    <Chips text={field.source} />
                  </p>
                )}
                <div className="editor">
                  <div className="backdrop" aria-hidden="true" dir={state.direction}>
                    <Chips text={values[index] ?? ''} />{' '}
                  </div>
                  <textarea
                    ref={(area) => {
                      areas.current[index] = area;
                    }}
                    id={`${baseId}-field-${index}`}
                    rows={1}
                    lang={locale}
                    dir={state.direction}
                    spellCheck
                    value={values[index] ?? ''}
                    disabled={saving}
                    onFocus={() => {
                      lastArea.current = index;
                    }}
                    onChange={(event) =>
                      setValues(values.map((old, at) => (at === index ? event.target.value : old)))
                    }
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
                        event.preventDefault();
                        void save(true);
                      }
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
          {issues.length > 0 && (
            <div className="notes" data-part="issues">
              {issues.map((issue, index) => (
                <Note
                  key={`${issue.code}-${index}`}
                  tone={issue.severity === 'reject' ? 'danger' : 'warn'}
                  icon={<WarnIcon />}
                  part="issue"
                >
                  {ISSUES[issue.code] ?? issue.code}: {issue.detail}
                </Note>
              ))}
            </div>
          )}
        </Scroller>
        <footer className="footer actions">
          <span className="status" role="status">
            {status}
          </span>
          <button
            type="button"
            className="footer-row"
            disabled={saving}
            onClick={() => void save(false)}
          >
            Later
          </button>
          <button
            type="button"
            className="footer-row"
            data-part="approve"
            disabled={saving || blocking > 0}
            onClick={() => void save(true)}
          >
            Approve
            <kbd className="keycap">{isApple() ? '⌘↵' : 'Ctrl ↵'}</kbd>
          </button>
        </footer>
      </div>
      <div
        className="tab-body"
        role="tabpanel"
        id={`${baseId}-source`}
        aria-labelledby={`${baseId}-source-tab`}
        hidden={tab !== 'source'}
      >
        <Scroller>
          <div className="well source" lang={state.sourceLocale}>
            <Chips text={text.source} />
          </div>
          {text.context && (
            <div className="notes">
              <Note icon={<InfoIcon />} part="context">
                {text.context}
              </Note>
            </div>
          )}
          {text.places.length > 0 && (
            <>
              <h3 className="children-title">In the code</h3>
              <ul className="places">
                {text.places.map((place) => (
                  <li key={place} className="place">
                    <code>{place}</code>
                  </li>
                ))}
              </ul>
            </>
          )}
        </Scroller>
      </div>
    </div>
  );
}

/** The message with its tags and variables as chips. React escapes the text, so a translation cannot add markup. */
function Chips({ text }: { text: string }): ReactNode {
  const parts: Array<ReactNode> = [];
  let last = 0;

  for (const match of text.matchAll(/<\/?x(\d+)\s*\/?>|\{[\p{L}_][\p{L}\p{N}_.-]*\}|#/gu)) {
    parts.push(text.slice(last, match.index));
    parts.push(
      <mark
        key={match.index}
        className="chip"
        data-tag={match[1] === undefined ? undefined : Number(match[1]) % 6}
      >
        {match[0]}
      </mark>,
    );
    last = match.index + match[0].length;
  }

  parts.push(text.slice(last));

  return <Fragment>{parts}</Fragment>;
}
