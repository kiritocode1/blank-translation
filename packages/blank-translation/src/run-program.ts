import { spawn } from 'node:child_process';
import { BlankTranslationError } from './errors.ts';

export type Program = {
  readonly command: string;
  readonly args: readonly string[];
  /** Goes to the program's input, where no other user of the computer can read it. */
  readonly input?: string;
  readonly cwd: string;
  /** Variables that the program gets besides the ones of this process. */
  readonly env?: Readonly<Record<string, string>>;
  /** Variables of this process that the program must not get. */
  readonly without?: readonly string[];
  /** What to say when the program is not installed. */
  readonly missing: string;
  readonly signal: AbortSignal | undefined;
};

export type Ended = {
  readonly stdout: string;
  readonly stderr: string;
  readonly code: number | null;
};

/** Runs a program of this computer to its end. Rejects when it cannot start, and when `signal` stops it. */
export function runProgram(program: Program): Promise<Ended> {
  const { command, args, input = '', cwd, without = [], missing, signal } = program;
  const env = { ...process.env, ...program.env };
  for (const name of without) delete env[name];
  return new Promise((resolve, reject) => {
    const child = spawn(command, [...args], {
      cwd,
      env,
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
      ...(signal ? { signal } : {}),
    });
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8').on('data', (text: string) => {
      stdout += text;
    });
    child.stderr.setEncoding('utf8').on('data', (text: string) => {
      stderr += text;
    });
    child.on('error', (error: NodeJS.ErrnoException) =>
      reject(
        error.code === 'ENOENT'
          ? new BlankTranslationError(
              'missing-dependency',
              // Node cannot start the .cmd file that npm installs there.
              missing +
                (process.platform === 'win32'
                  ? '. On Windows, use its own installer, not npm.'
                  : ''),
            )
          : error,
      ),
    );
    child.on('close', (code) => resolve({ stdout, stderr, code }));
    // A program that ends early closes its input. Its exit code says why.
    child.stdin.on('error', () => {});
    child.stdin.end(input);
  });
}
