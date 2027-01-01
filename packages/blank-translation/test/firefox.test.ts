import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import { firefoxPair } from '../src/firefox.ts';
import { localModel } from '../src/local.ts';
import type { Model } from '../src/model.ts';
import { defaultCacheDir } from '../src/transformers.ts';
import { ask } from './sentences.ts';

test.each([
  ['en', 'de', 'en-de'],
  ['en-US', 'pt-BR', 'en-pt'],
  ['en', 'zh-CN', 'en-zh'],
  ['en', 'zh-TW', 'en-zh_hant'],
  ['en', 'fil', 'en-tl'],
  ['de', 'en-GB', 'de-en'],
  ['en', 'sr', 'en-sr'],
  // The Serbian model writes Cyrillic.
  ['en', 'sr-Latn', undefined],
  ['de', 'fr', undefined],
])('from %s to %s is the model %s', (from, to, pair) => {
  expect(firefoxPair(from, to)).toBe(pair);
});

describe('the download', () => {
  let server: Server;
  let host = '';
  let cacheDir = '';
  let reply: (path: string) => { status: number; body: Buffer };
  const asked: string[] = [];
  beforeAll(async () => {
    server = createServer((request, response) => {
      asked.push(request.url ?? '');
      const { status, body } = reply(request.url ?? '');
      response.writeHead(status).end(body);
    });
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    host = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
  });
  afterAll(() => void server.close());
  beforeEach(async () => {
    asked.length = 0;
    cacheDir = await mkdtemp(join(tmpdir(), 'bt-firefox-'));
  });
  afterEach(() => rm(cacheDir, { recursive: true, force: true }));
  const turnOff = (model: Model) =>
    ask(model, { from: 'en', to: 'de', messages: [{ id: 'a', source: 'Turn off' }] });

  test('refuses a file with other content, keeps nothing of it, and tries again next time', async () => {
    const body = gzipSync('not the model');
    reply = () => ({ status: 200, body });
    const notices: string[] = [];
    const model = localModel({ host, cacheDir, onNotice: (line) => notices.push(line) });
    const found = createHash('sha256').update('not the model').digest('hex');
    await expect(turnOff(model)).rejects.toThrow(`its SHA-256 is ${found}`);
    expect(await readdir(join(cacheDir, 'firefox/en-de'))).toEqual([]);
    expect(notices).toEqual([expect.stringMatching(/Downloading the en-de model, \d+ MB/)]);
    const before = asked.length;
    await expect(turnOff(model)).rejects.toThrow('SHA-256');
    expect(asked.length).toBeGreaterThan(before);
  });

  test('says which address failed', async () => {
    reply = () => ({ status: 404, body: Buffer.from('') });
    await expect(turnOff(localModel({ host, cacheDir, onNotice: () => {} }))).rejects.toThrow(
      /the Firefox model en-de could not be loaded: http:\/\/127\.0\.0\.1:\d+\/en-de\.\w+\.gz answered 404/,
    );
  });

  test('a language without a model says what to use, and asks for nothing', async () => {
    const model = localModel({ host, cacheDir, onNotice: () => {} });
    await expect(
      ask(model, { from: 'en', to: 'cy', messages: [{ id: 'a', source: 'Turn off' }] }),
    ).rejects.toThrow("localModel({ engine: 'nllb' })");
    expect(asked).toEqual([]);
  });
});

// Runs only on a computer that has the model, because CI downloads none.
describe.skipIf(!existsSync(join(defaultCacheDir(), 'firefox/en-de')))('the engine', () => {
  const translate = async (source: string) =>
    (await ask(localModel(), { from: 'en', to: 'de', messages: [{ id: 'a', source }] })).a;

  test('keeps characters that the model has no word for', async () => {
    expect(await translate('Your payment of $1,250.00 is due.')).toMatch(/\$|USD/);
    expect(await translate('Party 🎉')).toContain('🎉');
  });

  test('lets a stop through between two sentences', async () => {
    const stop = new AbortController();
    const messages = Array.from({ length: 200 }, (_, i) => ({
      id: `m${i}`,
      source: `The invoice ${i} was sent this morning.`,
    }));
    setTimeout(() => stop.abort(), 50);
    await expect(
      ask(localModel(), { from: 'en', to: 'de', messages, signal: stop.signal }),
    ).rejects.toThrow();
  });
});

vi.setConfig({ testTimeout: 20_000 });
