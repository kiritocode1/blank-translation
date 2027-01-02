import { MessageTranslator } from "./model.js";
export type OpenCodeOptions = {
    readonly command?: string;
};
export declare function opencode(model?: `${string}/${string}`, { command }?: OpenCodeOptions): MessageTranslator;