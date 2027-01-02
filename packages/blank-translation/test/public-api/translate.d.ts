import { Issue, ReadyModel, SourceMessage, Terms } from "./model.js";
export type TranslateResult = {
  readonly id: string;
  readonly status: 'accepted' | 'review';
  readonly target: string;
  readonly issues: readonly Issue[];
  readonly attempts: number;
} | {
  readonly id: string;
  readonly status: 'failed';
  readonly reason: string;
  readonly issues: readonly Issue[];
  readonly attempts: number;
};
export type TranslateOptions = {
    readonly models: readonly ReadyModel[];
    readonly laterModel?: boolean;
  readonly from: string;
  readonly to: string;
  readonly messages: readonly SourceMessage[];
  readonly instructions?: string;
    readonly terms?: Terms;
    readonly onBatch?: (results: readonly TranslateResult[]) => void | Promise<void>;
    readonly meaning?: MeaningCheck;
};
export type MeaningCheck = (translations: readonly {
  readonly source: string;
  readonly target: string;
  readonly to: string;
}[]) => Promise<readonly (string | undefined)[]>;