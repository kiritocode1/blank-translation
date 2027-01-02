import { CheckInput, CheckResult, Issue, IssueCode, MessageModel, MessageTranslator, Model, ModelMessage, ModelRequest, SentenceModel, SentenceTranslator, SourceMessage, Terms, Verdict, checkTranslation } from "./model.js";
import { MeaningCheck, TranslateOptions, TranslateResult } from "./translate.js";
import { AppLocale, AppLocales, LocaleEntry, LocaleFile, Locales, Translations, defineLocales } from "./locales.js";
import { ChoiceKind, MessageNode, parseMessage } from "./message.js";
type Config<Locale extends string> = {
    readonly sourceLocale: NoInfer<Locale>;
    readonly locales: readonly Locale[];
    readonly model: Model | readonly Model[];
    readonly instructions?: string;
    readonly terms?: Readonly<Record<string, Readonly<Partial<Record<NoInfer<Locale>, string | readonly string[]>>>>>;
    readonly directory?: string;
    readonly include?: readonly string[];
    readonly concurrency?: number;
    readonly meaning?: MeaningCheck;
};
type BlankTranslation<Locale extends string> = {
  readonly sourceLocale: Locale;
  readonly locales: readonly Locale[];
  readonly directory: string;
  readonly include: readonly string[];
  readonly model: Model | readonly Model[];
  readonly instructions?: string;
  readonly concurrency?: number;
  readonly terms?: Config<Locale>['terms'];
  readonly meaning?: MeaningCheck;
    translateMessages(input: {
    readonly to: Locale;
    readonly messages: readonly SourceMessage[];
    readonly onBatch?: TranslateOptions['onBatch'];
  }): Promise<TranslateResult[]>;
};
export declare function blankTranslation<const Locale extends string>(config: Config<Locale>): BlankTranslation<Locale>;
type ErrorCode = 'invalid-config' | 'invalid-message' | 'missing-dependency' | 'missing-locales' | 'missing-plugin' | 'missing-request-file' | 'model-unavailable' | 'unsupported-locale' | 'untranslatable';
export declare class BlankTranslationError extends Error {
  readonly name = "BlankTranslationError";
  readonly code: ErrorCode;
  constructor(code: ErrorCode, message: string);
}
export { type AppLocale, type AppLocales, type BlankTranslation, type CheckInput, type CheckResult, type ChoiceKind, type Config, type ErrorCode, type Issue, type IssueCode, type LocaleEntry, type LocaleFile, type Locales, type MeaningCheck, type MessageModel, type MessageNode, type MessageTranslator, type Model, type ModelMessage, type ModelRequest, type SentenceModel, type SentenceTranslator, type SourceMessage, type Terms, type TranslateResult, type Translations, type Verdict, checkTranslation, defineLocales, parseMessage };