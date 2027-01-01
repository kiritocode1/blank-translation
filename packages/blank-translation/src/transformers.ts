import { homedir } from 'node:os';
import { join } from 'node:path';
import { BlankTranslationError } from './errors.ts';

export type Transformers = typeof import('@huggingface/transformers');

/** Loads `@huggingface/transformers`, which local models and the meaning check need, on first use. */
export async function importTransformers(): Promise<Transformers> {
  try {
    return await import('@huggingface/transformers');
  } catch {
    throw new BlankTranslationError(
      'missing-dependency',
      'Local models and the meaning check need @huggingface/transformers. Install it: npm install -D @huggingface/transformers',
    );
  }
}

/** `blank-translation/models` in the user's cache folder, where downloaded models are kept. */
export function defaultCacheDir(): string {
  const base =
    process.env.XDG_CACHE_HOME ??
    (process.platform === 'win32'
      ? (process.env.LOCALAPPDATA ?? join(homedir(), 'AppData', 'Local'))
      : process.platform === 'darwin'
        ? join(homedir(), 'Library', 'Caches')
        : join(homedir(), '.cache'));
  return join(base, 'blank-translation', 'models');
}
