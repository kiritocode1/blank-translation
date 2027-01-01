// Web APIs that every runtime of the app code has (browsers, Node, Workers), but that the bare es2023 library
// in tsconfig.runtime.json does not declare. Only that check reads this file. It is not published.
interface AbortSignal {
  readonly aborted: boolean;
}
declare function setTimeout(run: () => void, milliseconds: number): unknown;
declare function clearTimeout(timer: unknown): void;
