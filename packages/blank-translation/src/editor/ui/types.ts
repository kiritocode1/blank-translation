/** A corner of the page, or the center of one of its edges. */
export type Position =
  | 'top-left'
  | 'top-center'
  | 'top-right'
  | 'center-left'
  | 'center-right'
  | 'bottom-left'
  | 'bottom-center'
  | 'bottom-right';

export interface EditorProps {
  /** Place of the toolbar and the panel until the user moves them. Defaults to `'bottom-right'`. */
  position?: Position;
  /** Toggles the toolbar from anywhere, such as `'alt+t'` (the default); `false` turns it off. */
  shortcut?: string | false;
}
