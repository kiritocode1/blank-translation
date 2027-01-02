import { NextConfig } from "next";
import { BuildTranslation } from "./build.js";
export type NextPluginOptions = {
    readonly directory?: string;
    readonly request?: string;
    readonly root?: string;
    readonly translate?: false | BuildTranslation;
    readonly editor?: boolean;
};
type ConfigFunction = (phase: string, context: {
  defaultConfig: NextConfig;
}) => NextConfig | Promise<NextConfig>;
export declare function withBlankTranslation(config?: NextConfig, options?: NextPluginOptions): NextConfig;
export declare function withBlankTranslation(config: ConfigFunction, options?: NextPluginOptions): ConfigFunction;
export {};