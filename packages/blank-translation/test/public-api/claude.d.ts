import { MessageTranslator } from "./model.js";
export type ClaudeModel = 'haiku' | 'sonnet' | 'opus' | (string & {});
export type ClaudeEffort = 'low' | 'medium' | 'high' | 'xhigh' | 'max';
export type ClaudeApiOptions = {
    readonly effort?: ClaudeEffort;
};
export declare function claudeApi(model?: ClaudeModel, { effort }?: ClaudeApiOptions): MessageTranslator;
export type ClaudeCodeOptions = {
    readonly effort?: ClaudeEffort;
    readonly command?: string;
};
export declare function claudeCode(model?: ClaudeModel, { effort, command }?: ClaudeCodeOptions): MessageTranslator;