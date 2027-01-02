import { ReactElement, ReactNode } from "react";
import { MessageNode } from "./message.js";
type Values = Readonly<Record<string, unknown>>;
export type DraftOf = {
  readonly locale: string;
  readonly text: string;
  readonly owner: string;
};
export declare function showDraft({ locale, text, owner }: DraftOf, message: string | undefined): void;
export declare function showSaved({ locale, text }: Omit<DraftOf, 'owner'>, message: string): void;
export declare const draftOf: (locale: string, text: string) => readonly MessageNode[] | undefined;
export type TextMarkerProps = {
    readonly textKey: string | undefined;
  readonly source: string;
    readonly locale: string;
  readonly values: Values;
  readonly elements: readonly (ReactElement | null)[];
  readonly children?: ReactNode;
};
export declare function TextMarker({ textKey, source, locale, values, elements, children }: TextMarkerProps): ReactElement;
export {};