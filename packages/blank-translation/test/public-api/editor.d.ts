import { ReactNode } from "react";
type Position = 'top-left' | 'top-center' | 'top-right' | 'center-left' | 'center-right' | 'bottom-left' | 'bottom-center' | 'bottom-right';
interface EditorProps {
    position?: Position;
    shortcut?: string | false;
}
export declare function TranslationEditor(props: EditorProps): ReactNode;
export type { EditorProps, Position };