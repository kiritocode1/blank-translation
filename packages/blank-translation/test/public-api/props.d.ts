import { ReactElement, ReactNode } from "react";
export type TProps = {
  readonly children: ReactNode;
    readonly context?: string;
};
type Text = string | ReactElement;
export type PluralProps = {
  readonly value: number;
  readonly zero?: Text;
  readonly one?: Text;
  readonly two?: Text;
  readonly few?: Text;
  readonly many?: Text;
  readonly other: Text;
};
export type SelectProps = {
  readonly value: string | boolean | null | undefined;
  readonly other: Text;
  readonly [option: string]: Text | boolean | null | undefined;
};
export {};