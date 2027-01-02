import { Plugin } from "vite";
import { BuildTranslation } from "./build.js";
export type VitePluginOptions = {
    readonly directory?: string;
    readonly translate?: false | BuildTranslation;
    readonly editor?: boolean;
};
export declare function blankTranslation({ directory: given, translate, editor }?: VitePluginOptions): Plugin;