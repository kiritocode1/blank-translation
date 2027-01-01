// Adapted from glimse (MIT, github.com/Smintfy/glimse, packages/glimse/src/components/overlay.tsx): the same
// toolbar, panels, pick and side panel, with the machines of glimse replaced by the texts of the page.

import type { CSSProperties, ReactNode } from 'react';
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import type { TextEntry } from '../data';
import { needsPerson, useEditorState, usePageTexts, useSavesElsewhere } from '../data';
import { useInputKind } from '../hooks/use-input-kind';
import { useIsomorphicLayoutEffect } from '../hooks/use-isomorphic-layout-effect';
import { useLatest } from '../hooks/use-latest';
import { useLayoutPosition } from '../hooks/use-layout-position';
import { usePresence } from '../hooks/use-presence';
import { useSystemTheme } from '../hooks/use-system-theme';
import { useToolbarDrag } from '../hooks/use-toolbar-drag';
import { useTooltips } from '../hooks/use-tooltips';
import type { EditorProps } from '../types';
import type { PanelAnchor } from '../utils/beside';
import type { OverlayHost } from '../utils/host';
import type { Control, PanelPage, PickShell, Shell, Tab } from '../utils/model';
import { isPick, NEXT_SHELL, panelOf, pickToolShell, showsBeside } from '../utils/model';
import type { FreeSpot, Placement } from '../utils/position';
import { isPosition, isSlot, layoutOf } from '../utils/position';
import type { Settings, SettingsStore } from '../utils/settings';
import { resolvePlacement } from '../utils/settings';
import {
  eventOrigin,
  formatShortcut,
  isHTMLElement,
  isShortcutText,
  isTyping,
  matchesShortcut,
  parseShortcut,
} from '../utils/shortcut';
import { anchorOf, Beside } from './beside';
import { InfoIcon } from './icons';
import { Empty } from './kit';
import { ListHeader, Panel, SettingsHeader, ShortcutsHeader, TextHeader } from './panel';
import { PickLayer } from './pick-layer';
import { SettingsPage, ShortcutsPage } from './settings-page';
import { TextList } from './text-list';
import { TextPage } from './text-page';
import { TipProvider } from './tip';
import { Toolbar } from './toolbar';

interface OverlayProps extends EditorProps {
  host: OverlayHost;
  settings: SettingsStore;
  locale: string;
  sourceLocale: string;
}

export function Overlay(props: OverlayProps): ReactNode {
  const { host, locale, sourceLocale } = props;
  const isSource = locale === sourceLocale;
  const defaultPosition = isPosition(props.position) ? props.position : 'bottom-right';
  const shortcut = useShortcut(props.shortcut);
  const panelId = useId();

  const { loaded, reload } = useEditorState(locale, isSource);
  useSavesElsewhere(reload);
  const state = loaded.kind === 'ready' ? loaded.state : undefined;
  const entries = usePageTexts(state, reload);
  const toCheck = entries.filter(needsPerson).length;
  const byMarker = useMemo(
    () => new Map(entries.map((entry) => [entry.marker, entry] as const)),
    [entries],
  );

  const [settings, update] = useStoredSettings(props.settings);
  const [unstored, setUnstored] = useState<Unstored | undefined>();
  const shell = shellOf(settings.open ?? false, settings, unstored);
  const panel = panelOf(shell);
  const rootRef = useRef<HTMLDivElement>(null);
  const placement = resolvePlacement(settings, defaultPosition);
  const position = useLayoutPosition(rootRef, placement);
  const moveTo = (next: Placement): void =>
    update({ position: next, positionDefault: defaultPosition });
  const pick = settings.pick ?? 'beside';
  const theme = settings.theme ?? 'system';
  const systemTheme = useSystemTheme();

  const [textKey, setTextKey] = useState<string>();
  const [tab, setTab] = useState<Tab>('translation');
  // The text that an approval opened, whose first field takes focus.
  const advanced = useRef<string | undefined>(undefined);

  // A panel compares the page with the page that it keeps for its exit, so the page keeps its identity until it changes.
  // After a reload, the stored text opens at its first place on the page.
  const opened =
    textKey === undefined
      ? entries.find((entry) => entry.text.id === settings.text)
      : entries.find((entry) => entry.key === textKey);
  const textsPage = useMemo<PanelPage>(
    () => (opened ? { kind: 'text', entry: opened, tab } : { kind: 'texts' }),
    [opened, tab],
  );

  const [anchor, setAnchor] = useState<PanelAnchor>();
  const anchored = anchor !== undefined && showsBeside(shell, textsPage, anchor.key);

  if (anchor !== undefined && !anchored) {
    setAnchor(undefined);
  }

  const [settingsKind, setSettingsKind] = useState<'settings' | 'shortcuts'>('settings');
  const settingsPage: PanelPage = { kind: settingsKind };
  const page = panel === 'settings' ? settingsPage : textsPage;

  const tips = useTooltips();
  useInputKind(rootRef);

  const drag = useToolbarDrag({ rootRef, placement, onMove: moveTo });

  const textsPresence = usePresence(panel === 'texts' && !anchored && !drag.moving, textsPage);
  const settingsPresence = usePresence(panel === 'settings' && !drag.moving, settingsKind);
  const { onPanel, focusWithPage } = usePanelFocus(panelId, host, page);

  function openText(key: string): void {
    focusWithPage();
    setTab('translation');
    setTextKey(key);
    update({ text: entries.find((entry) => entry.key === key)?.text.id });
  }

  function back(): void {
    focusWithPage();
    setTextKey(undefined);
    update({ text: undefined });
  }

  function showSettingsPage(kind: 'settings' | 'shortcuts'): void {
    focusWithPage();
    setSettingsKind(kind);
  }

  function press(control: Exclude<Control, 'pick'>, from: Origin = control): void {
    go(NEXT_SHELL[shell][control], from);
  }

  // A pick is not stored, so a reload during a pick shows the shell that it started from.
  function go(next: Shell, from: Origin, patch?: Settings): void {
    const shows = panelOf(next) !== undefined;

    if (shows !== (panel !== undefined)) {
      onPanel(shows, from);
    } else {
      focusWithPage();
    }

    if (isPick(next)) {
      setUnstored(next);

      if (patch) {
        update(patch);
      }

      return;
    }

    setUnstored(next === 'settings' ? 'settings' : undefined);
    update({ open: next !== 'tile', panel: next === 'toolbar' ? false : undefined, ...patch });
  }

  function pickText(entry: TextEntry, nodes: () => ReadonlyArray<Element>): void {
    setTab('translation');
    setTextKey(entry.key);

    // The same text again keeps its anchor, so its panel does not close and open again.
    if (!(anchored && anchor.key === entry.key)) {
      setAnchor(pick === 'beside' ? anchorOf(rootRef.current, entry.key, nodes) : undefined);
    }

    go('picked', 'pick', { text: entry.text.id });
    onPanel(true, 'pick');
  }

  // After an approval the next text to check opens, in page order, at the same place: beside its text or at the toolbar.
  // The next text is chosen before the texts load again: the dev server can reload the page when the locale file changes,
  // and the stored id opens the next text after that reload too.
  const afterSave = useCallback(
    async (approved: boolean, from: TextEntry) => {
      // Every place of the approved text is approved with it, so none of them is next.
      const order = entries.filter((entry) => entry.text.id !== from.text.id && needsPerson(entry));
      const after = entries.indexOf(from);
      const next = approved
        ? (order.find((entry) => entries.indexOf(entry) > after) ?? order[0])
        : undefined;

      if (approved) {
        update({ text: next?.text.id });
      }

      await reload();

      if (!approved) {
        return;
      }

      if (!next) {
        setTextKey(undefined);

        return;
      }

      next.marker.parentElement?.scrollIntoView({ block: 'center' });
      setTab('translation');
      advanced.current = next.key;
      setTextKey(next.key);

      if (anchor !== undefined) {
        setAnchor(anchorOf(rootRef.current, next.key, () => [next.marker]));
      }
    },
    // update writes the settings and keeps no state of its own.
    [entries, reload, anchor],
  );

  const closeSidePanel = (): void => go('toolbar', 'texts');

  const toggle = useLatest(() => press('corner', 'shortcut'));
  useEffect(() => {
    if (!shortcut) {
      return;
    }

    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.defaultPrevented || event.repeat || event.isComposing) {
        return;
      }

      if (!matchesShortcut(shortcut.parsed, event) || isTyping(eventOrigin(event))) {
        return;
      }

      event.preventDefault();
      toggle.current();
    };

    window.addEventListener('keydown', onKeyDown);

    return () => window.removeEventListener('keydown', onKeyDown);
  }, [shortcut, toggle]);

  function textsBody(page: PanelPage): ReactNode {
    if (isSource) {
      return (
        <div className="page">
          <Empty icon={<InfoIcon />} title={`${languageName(locale)} is the source language`}>
            Switch the app to a translation to edit it.
          </Empty>
        </div>
      );
    }

    // Nothing while the texts load, so the list does not flash "No texts" during the reload after a save.
    if (loaded.kind === 'loading') {
      return <div className="page" />;
    }

    if (loaded.kind === 'off') {
      return (
        <div className="page">
          <Empty icon={<InfoIcon />} title="The editor is not running">
            {loaded.message}
          </Empty>
        </div>
      );
    }

    if (page.kind === 'text' && state && state.locale === locale) {
      return (
        <TextPage
          key={page.entry.key}
          entry={page.entry}
          state={state}
          locale={locale}
          tab={page.tab}
          onTab={setTab}
          onSaved={(approved) => void afterSave(approved, page.entry)}
          focusField={advanced.current === page.entry.key}
        />
      );
    }

    return <TextList entries={entries} onOpen={openText} />;
  }

  function pageView(page: PanelPage, onClose: (() => void) | undefined): PageView {
    switch (page.kind) {
      case 'texts':
        return {
          header: <ListHeader toCheck={toCheck} language={languageName(locale)} />,
          body: textsBody(page),
        };
      case 'text':
        return {
          header: <TextHeader entry={page.entry} onBack={back} onClose={onClose} />,
          body: textsBody(page),
        };
      case 'settings':
        return {
          header: <SettingsHeader />,
          body: (
            <SettingsPage
              placement={placement}
              onPosition={moveTo}
              onDock={drag.redock}
              pick={pick}
              onPick={(next) => update({ pick: next })}
              theme={theme}
              onTheme={(next) => update({ theme: next })}
              onShortcuts={() => showSettingsPage('shortcuts')}
            />
          ),
        };
      case 'shortcuts':
        return {
          header: <ShortcutsHeader onBack={() => showSettingsPage('settings')} />,
          body: <ShortcutsPage shortcutLabel={shortcut?.label} />,
        };
    }
  }

  function renderPanel(
    page: PanelPage,
    { ref, closing }: Pick<ReturnType<typeof usePresence>, 'ref' | 'closing'>,
    onClose?: () => void,
  ): ReactNode {
    const view = pageView(page, onClose);

    return (
      <Panel
        id={closing ? undefined : panelId}
        panelRef={ref}
        page={page.kind}
        closing={closing}
        header={view.header}
      >
        {view.body}
      </Panel>
    );
  }

  return (
    <div
      ref={rootRef}
      className="root"
      data-position={position}
      data-bar={layoutOf(position).bar}
      data-dock={isSlot(placement) ? undefined : 'free'}
      data-theme={theme === 'system' ? systemTheme : theme}
      data-tips={tips.instant ? 'instant' : undefined}
      style={isSlot(placement) ? undefined : freeOffsets(placement)}
      {...tips.handlers}
    >
      {isPick(shell) && (
        <PickLayer
          host={host}
          find={(marker) => byMarker.get(marker)}
          onPick={pickText}
          onEnd={(end) => go(NEXT_SHELL[shell][end], 'pick')}
        />
      )}
      <TipProvider value={tips.shown}>
        <div className="stack">
          <Toolbar
            shell={shell}
            position={position}
            previews={toCheck}
            idle={isSource}
            shortcutLabel={shortcut?.label}
            panelId={panel ? panelId : undefined}
            dragging={drag.dragging}
            moving={drag.moving}
            handlers={drag.handlers}
            onPress={press}
            onPick={shell === 'tile' ? undefined : () => go(pickToolShell(shell, anchored), 'pick')}
          />
          <div className="panels">
            {textsPresence.shown && renderPanel(textsPresence.shown, textsPresence)}
            {settingsPresence.shown &&
              renderPanel({ kind: settingsPresence.shown }, settingsPresence)}
          </div>
        </div>
        <Beside
          anchor={anchored ? anchor : undefined}
          page={textsPage}
          render={(shown, presence) => renderPanel(shown, presence, closeSidePanel)}
        />
      </TipProvider>
    </div>
  );
}

interface PageView {
  header: ReactNode;
  body: ReactNode;
}

function languageName(locale: string): string {
  try {
    return new Intl.DisplayNames(['en'], { type: 'language' }).of(locale) ?? locale;
  } catch {
    return locale;
  }
}

type FreeOffsets = CSSProperties &
  Partial<Record<'--free-x' | '--free-top' | '--free-bottom', string>>;

/** The offsets of a free spot from the two edges of its corner, for the CSS of a free stack. */
function freeOffsets({ corner, x, y }: FreeSpot): FreeOffsets {
  const fromEdge =
    layoutOf(corner).vertical === 'top'
      ? { '--free-top': `${y}px` }
      : { '--free-bottom': `${y}px` };

  return { '--free-x': `${x}px`, ...fromEdge };
}

/** The part of the shell that is not stored: the settings page, and a pick. */
type Unstored = 'settings' | PickShell;

function shellOf(open: boolean, settings: Settings, unstored: Unstored | undefined): Shell {
  if (!open) {
    return 'tile';
  }

  if (unstored !== undefined && unstored !== 'settings') {
    return unstored;
  }

  if (settings.panel === false) {
    return 'toolbar';
  }

  return unstored === 'settings' ? 'settings' : 'panel';
}

/** The panel settings. They are read once, and written only when the user changes something. */
function useStoredSettings(store: SettingsStore) {
  const [settings, setSettings] = useState(() => store.read());
  const initialSettings = useRef(settings);
  useEffect(() => {
    if (settings !== initialSettings.current) {
      store.write(settings);
    }
  }, [settings, store]);
  const update = (patch: Settings) => setSettings((current) => ({ ...current, ...patch }));

  return [settings, update] as const;
}

/** What showed or hid the panel: a control of the toolbar, or the shortcut. */
type Origin = Control | 'shortcut';

/** Moves focus into the panel when it shows, and back to where it came from when it hides, as glimse does. */
function usePanelFocus(panelId: string, host: OverlayHost, page: PanelPage) {
  const returnFocus = useRef<HTMLElement | null>(null);
  const moveFocus = useRef<{ from: PanelPage | undefined } | null>(null);
  const shownPanel = () => host.shadow.getElementById(panelId);

  useIsomorphicLayoutEffect(() => {
    const request = moveFocus.current;
    moveFocus.current = null;
    const panel = request && shownPanel();

    if (panel) {
      focusTarget(panel, page, request.from).focus();
    }
  });

  function onPanel(next: boolean, from: Origin): void {
    if (next) {
      const active = document.activeElement;
      const outside = isHTMLElement(active) && active !== host.host;
      returnFocus.current = from === 'shortcut' && outside ? active : null;
      moveFocus.current = { from: undefined };

      return;
    }

    if (shownPanel()?.contains(host.shadow.activeElement)) {
      const closes = from === 'corner' || from === 'shortcut';
      const back = closes ? returnFocus.current : null;

      if (back?.isConnected) {
        back.focus();
      } else {
        host.shadow
          .querySelector<HTMLElement>(`[data-tool="${closes ? 'corner' : from}"]`)
          ?.focus();
      }
    }

    returnFocus.current = null;
  }

  function focusWithPage(): void {
    if (shownPanel()?.contains(host.shadow.activeElement)) {
      moveFocus.current = { from: page };
    }
  }

  return { onPanel, focusWithPage };
}

function focusTarget(
  panel: HTMLElement,
  page: PanelPage,
  from: PanelPage | undefined,
): HTMLElement {
  switch (page.kind) {
    case 'text':
      // The first field takes focus, so a person can type at once.
      return (
        panel.querySelector<HTMLElement>('textarea') ??
        panel.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]') ??
        panel
      );
    case 'settings': {
      const cameFrom =
        from?.kind === 'shortcuts'
          ? panel.querySelector<HTMLElement>('[data-part="shortcuts"]')
          : null;

      return cameFrom ?? panel;
    }

    case 'shortcuts':
      return panel;
    case 'texts': {
      const rows = [...panel.querySelectorAll<HTMLElement>('[data-row]')];
      const cameFrom =
        from?.kind === 'text' ? rows.find((row) => row.dataset.text === from.entry.key) : undefined;

      return cameFrom ?? rows.find((row) => row.dataset.check !== undefined) ?? rows[0] ?? panel;
    }
  }
}

function useShortcut(value: string | false | undefined) {
  const source = value === undefined ? 'alt+t' : value;

  return useMemo(() => {
    if (source === false) {
      return undefined;
    }

    const parsed = isShortcutText(source) ? parseShortcut(source) : undefined;

    return parsed ? { parsed, label: formatShortcut(parsed) } : undefined;
  }, [source]);
}
