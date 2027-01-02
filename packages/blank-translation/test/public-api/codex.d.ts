import { MessageTranslator } from "./model.js";
export type CodexModel = 'luna' | 'sol' | 'astra' | (string & {});
export type CodexEffort = 'low' | 'medium' | 'high' | 'xhigh' | 'max';
export type CodexOptions = {
    readonly effort?: CodexEffort;
    readonly command?: string;
};
export declare function codex(model?: CodexModel, { effort, command }?: CodexOptions): MessageTranslator;