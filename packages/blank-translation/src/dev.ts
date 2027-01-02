import { execFileSync, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { request as httpRequest, type IncomingMessage, type ServerResponse } from 'node:http';
import type { Socket } from 'node:net';
import { fileURLToPath } from 'node:url';

import { EDITOR_PATH } from './editor-path.ts';
import { findSetupFile } from './setup-file.ts';

export { EDITOR_PATH };

export type EditorOptions = {
  /** Set to false to turn the in-app editor off. Default: on in development. */
  readonly editor?: boolean;
};

const running = new Map<string, Promise<string | null>>();

/**
 * Starts `blank-translation edit` for the app in `root`, once per process, and resolves to the address
 * that requests go to, with the token in the path. Resolves to null when the app has no setup file
 * or the editor cannot start: the app runs as before, only without the editor.
 */
export function startEditor(
  root: string,
  log: (line: string) => void,
  command?: readonly string[],
): Promise<string | null> {
  let started = running.get(root);
  if (!started) {
    started = launch(root, log, command);
    running.set(root, started);
  }
  return started;
}

function launch(
  root: string,
  log: (line: string) => void,
  command?: readonly string[],
  fixed?: { readonly port: number; readonly token: string },
) {
  const [program = process.execPath, ...args] = command ?? [
    process.execPath,
    fileURLToPath(new URL('./cli.js', import.meta.url)),
    'edit',
    '--attached',
    '--port',
    String(fixed?.port ?? 0),
  ];
  // The app's own port and portless name would otherwise reach the editor.
  const { PORT: _port, PORTLESS_URL: _url, ...rest } = process.env;
  const env = fixed ? { ...rest, [TOKEN_ENV]: fixed.token } : rest;
  return new Promise<string | null>((resolve) => {
    const child = spawn(program, args, { cwd: root, env, stdio: ['pipe', 'pipe', 'pipe'] });
    let output = '';
    let done = false;
    const finish = (target: string | null) => {
      if (done) return;
      done = true;
      resolve(target);
    };
    child.stdout.setEncoding('utf8').on('data', (text: string) => {
      output += text;
      const found = /Editor: (http:\/\/[^/\s]+)\/#token=(\S+)/.exec(output);
      if (found) finish(`${found[1]}/${found[2]}`);
    });
    child.stderr.setEncoding('utf8').on('data', (text: string) => {
      output += text;
    });
    child.on('error', () => finish(null));
    child.on('close', (code) => {
      // Exit code 2 is a setup problem, such as no translation.ts yet. That is not worth a warning.
      if (!done && code !== 2) {
        const reason = output.trim().split('\n').at(-1) ?? `exit code ${code}`;
        log(`blank-translation  the editor did not start: ${reason}`);
      }
      finish(null);
    });
    // It must not keep this process running, such as a script that starts and closes a Vite server.
    child.unref();
    for (const pipe of child.stdio) (pipe as Partial<Socket> | null)?.unref?.();
    // The child stops when this process ends, because its input closes.
    process.once('exit', () => child.kill());
  });
}

/** 127.0.0.0/8 and ::1, also written as an IPv4 address in IPv6. */
export function isLoopback(address: string): boolean {
  const plain = address.replace(/^::ffff:/i, '');
  return plain === '::1' || plain === 'localhost' || /^127\.\d+\.\d+\.\d+$/.test(plain);
}

/** The editor's token, when the plugin chose it. The editor takes it instead of making one. */
export const TOKEN_ENV = 'BLANK_TRANSLATION_EDITOR_TOKEN';
/** Where the page finds the editor in Next.js: http://127.0.0.1:<port>/<token>. */
export const URL_ENV = 'BLANK_TRANSLATION_EDITOR_URL';

/**
 * Starts the editor for a Next.js app and returns its address at once, because next.config gives it to
 * the page through `env`, which cannot wait. A Next.js rewrite would let any machine on the network
 * reach the editor, and it does not say who is asking. The editor listens on 127.0.0.1 only, so
 * another machine cannot connect, and the page in your browser calls it directly.
 */
export function startEditorForNext(root: string, log: (line: string) => void): string | null {
  // next.config loads more than once, also in child processes. All of them share the first editor.
  const known = process.env[URL_ENV];
  if (known) return known;
  if (!findSetupFile(root)) return null;
  const port = freePort();
  const token = randomBytes(24).toString('base64url');
  const url = `http://127.0.0.1:${port}/${token}`;
  process.env[URL_ENV] = url;
  running.set(root, launch(root, log, undefined, { port, token }));
  return url;
}

/** A free port on 127.0.0.1, found by a short Node process, so that the answer is synchronous. */
function freePort(): number {
  const script =
    "const s=require('node:net').createServer().listen(0,'127.0.0.1',()=>{process.stdout.write(String(s.address().port));s.close()})";
  return Number(execFileSync(process.execPath, ['-e', script], { encoding: 'utf8' }));
}

/** For the Vite dev server: passes `/__blank-translation/...` on to the editor. */
export function forward(target: string, request: IncomingMessage, response: ServerResponse): void {
  const path = (request.url ?? '/').slice(EDITOR_PATH.length) || '/';
  // The editor refuses any address that is not this computer, so it must see the caller's.
  const caller = request.socket.remoteAddress ?? '';
  const earlier = request.headers['x-forwarded-for'];
  const headers = {
    ...request.headers,
    'x-forwarded-for': earlier ? `${earlier}, ${caller}` : caller,
  };
  const outgoing = httpRequest(
    `${target}${path}`,
    { method: request.method, headers },
    (answer) => {
      response.writeHead(answer.statusCode ?? 502, answer.headers);
      answer.pipe(response);
    },
  );
  outgoing.on('error', () => {
    response.writeHead(502, { 'content-type': 'application/json' });
    response.end(JSON.stringify({ message: 'The editor stopped. Restart the dev server.' }));
  });
  request.pipe(outgoing);
}
