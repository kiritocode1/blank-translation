// Adapted from glimse (MIT, github.com/Smintfy/glimse, packages/glimse/src/utils/model.ts): the shells of the
// toolbar and the pages of the panel, with machines replaced by the texts of the page.

import type { TextEntry } from '../data';

/** The shells of the open toolbar with no pick. A pick starts from one of them. */
type OpenShell = 'toolbar' | 'panel' | 'settings';

/**
 * A pick with no text yet remembers the shell that it started from, and goes back to it when it ends with no text.
 * `picked` is a pick that opened a text. It goes on, and the texts panel shows the picked page.
 */
export type PickShell = `pick:${OpenShell}` | 'picked';

/**
 * What the overlay shows. `tile` is the closed overlay. `toolbar` is the toolbar with no panel.
 * `panel` is the toolbar with the texts panel, on the text list or on a text page. `settings` is the toolbar with the settings panel.
 * A pick shows a layer that frames a text, over the app. `picked` also shows the texts panel, beside the picked text or at the toolbar.
 * A side panel stays in `panel` after the pick stops. Its close button goes to `toolbar`.
 */
export type Shell = 'tile' | OpenShell | PickShell;

/** A control of the toolbar that changes what the overlay shows. The shortcut does what the corner button does. */
export type Control = 'corner' | 'texts' | 'settings' | 'pick';

/** How a pick ends when the Pick tool does not end it: Esc, or a click on the layer that hits no text. */
export type PickEnd = 'escape' | 'miss';

type ShellTable = { tile: Record<Exclude<Control, 'pick'>, Shell> } & Record<
  OpenShell,
  Record<Control, Shell>
> &
  Record<PickShell, Record<Control | PickEnd, Shell>>;

/** What each control, and each end of a pick, leads to. */
export const NEXT_SHELL: ShellTable = {
  tile: { corner: 'panel', texts: 'panel', settings: 'settings' },
  toolbar: { corner: 'tile', texts: 'panel', settings: 'settings', pick: 'pick:toolbar' },
  panel: { corner: 'tile', texts: 'toolbar', settings: 'settings', pick: 'pick:panel' },
  settings: { corner: 'tile', texts: 'panel', settings: 'toolbar', pick: 'pick:settings' },
  'pick:toolbar': {
    corner: 'tile',
    texts: 'panel',
    settings: 'settings',
    pick: 'toolbar',
    miss: 'toolbar',
    escape: 'toolbar',
  },
  'pick:panel': {
    corner: 'tile',
    texts: 'panel',
    settings: 'settings',
    pick: 'panel',
    miss: 'panel',
    escape: 'panel',
  },
  'pick:settings': {
    corner: 'tile',
    texts: 'panel',
    settings: 'settings',
    pick: 'settings',
    miss: 'settings',
    escape: 'settings',
  },
  picked: {
    corner: 'tile',
    texts: 'panel',
    settings: 'settings',
    pick: 'panel',
    miss: 'panel',
    escape: 'toolbar',
  },
};

/** What the Pick tool leads to. `beside` is true while a side panel shows. */
export function pickToolShell(shell: Exclude<Shell, 'tile'>, beside: boolean): Shell {
  return beside && shell === 'panel' ? 'picked' : NEXT_SHELL[shell].pick;
}

/** Whether the texts panel shows beside the text of the last pick. `anchorKey` is the key of the picked text. */
export function showsBeside(shell: Shell, page: PanelPage, anchorKey: string): boolean {
  return (
    (shell === 'picked' || shell === 'panel') &&
    page.kind === 'text' &&
    page.entry.key === anchorKey
  );
}

export function isPick(shell: Shell): shell is PickShell {
  return shell === 'picked' || shell.startsWith('pick:');
}

/** The overlay has two panels. `texts` shows the text list and the text pages. */
export type PanelKind = 'texts' | 'settings';

export function panelOf(shell: Shell): PanelKind | undefined {
  if (shell === 'panel' || shell === 'picked') {
    return 'texts';
  }

  return shell === 'settings' ? 'settings' : undefined;
}

/** A text page shows one of these at a time. */
export type Tab = 'translation' | 'source';

export type PanelPage =
  | { kind: 'texts' }
  | { kind: 'text'; entry: TextEntry; tab: Tab }
  | { kind: 'settings' }
  | { kind: 'shortcuts' };
