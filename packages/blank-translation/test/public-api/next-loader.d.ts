export type LoaderOptions = {
    readonly directory: string;
  readonly missingRequestFile?: string;
};
type LoaderContext = {
  readonly resourcePath: string;
  readonly rootContext?: string;
  getOptions(): LoaderOptions;
  addDependency(path: string): void;
  callback(error: Error | null, code?: string, map?: object): void;
  emitWarning?(warning: Error): void;
};
export default function loader(this: LoaderContext, code: string): void;
export {};