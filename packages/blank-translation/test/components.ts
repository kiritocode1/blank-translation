import type { FunctionComponent } from 'react';
import * as jsx from 'react/jsx-runtime';
import { transformWithOxc } from 'vite';

/** Compiles code that puts a list of components in `A`, and gives it the names in `scope` instead of its imports. */
export async function components(
  code: string,
  scope: object,
): Promise<FunctionComponent<object>[]> {
  const { code: js } = await transformWithOxc(code, 'app.tsx', { jsx: { runtime: 'automatic' } });
  const names = ['_jsx', '_jsxs', '_Fragment', ...Object.keys(scope)];
  const script = `${js.replace(/^import .*$/gm, '')}; return A;`;
  return new Function(...names, script)(jsx.jsx, jsx.jsxs, jsx.Fragment, ...Object.values(scope));
}
