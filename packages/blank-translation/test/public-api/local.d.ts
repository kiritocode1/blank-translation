import { SentenceModel } from "./model.js";
import { MeaningCheck } from "./translate.js";
type LabseMeaningOptions = {
    readonly cacheDir?: string;
    readonly onNotice?: (message: string) => void;
};
export declare function labseMeaning(options?: LabseMeaningOptions): MeaningCheck;
export type LocalModelOptions = {
    readonly engine?: 'firefox' | 'nllb' | 'opus-mt';
    readonly cacheDir?: string;
    readonly host?: string;
    readonly languages?: Readonly<Record<string, string>>;
    readonly onNotice?: (message: string) => void;
};
export declare function hasRoomToUnpack(total?: number, limit?: number): boolean;
export declare function localModel(options?: LocalModelOptions): SentenceModel;
export declare function bySentence(text: string, locale: string, translateOne: (sentence: string) => Promise<string>): Promise<string>;
export declare function nllbCode(locale: string, extra?: Readonly<Record<string, string>>): string | undefined;
export type { LabseMeaningOptions };