#!/usr/bin/env node
import { existsSync } from 'node:fs';
import type { Socket } from 'node:net';
import { Effect } from 'effect';
import { type Command, parseCommand, type Values } from './args.ts';
import { check, find, translate } from './commands.ts';
import { edit } from './edit.ts';
import { SetupProblem } from './errors.ts';
import { init } from './init.ts';
import { review } from './review.ts';
import { runCommand } from './run.ts';
import { diskLayer, SetupLoader } from './services.ts';
import { SETUP_MODELS } from './setup-model.ts';
import { wrap } from './wrap.ts';

/** The command as one Effect program, with the setup loaded first for every command except init. */
function program(command: Command, values: Values, path: string | undefined) {
  const root = process.cwd();
  const dryRun = values['dry-run'] === true;
  if (command === 'init') {
    const model = SETUP_MODELS.find((name) => name === values.model);
    if (values.model !== undefined && !model) {
      return Effect.fail(
        new SetupProblem({
          message: `--model must be one of ${SETUP_MODELS.join(', ')}, not "${values.model}"`,
        }),
      );
    }
    return init({
      root,
      sourceLocale: values.source ?? 'en',
      locales: values.locale ?? [],
      ...(model ? { model } : {}),
      dryRun,
    });
  }
  return Effect.gen(function* () {
    for (const file of ['.env.local', '.env']) if (existsSync(file)) process.loadEnvFile(file);
    const config = yield* (yield* SetupLoader).load(root, values.config);
    const input = {
      root,
      config,
      dryRun,
      ...(values.locale ? { locales: values.locale } : {}),
      ...(values.prune ? { prune: true } : {}),
      ...(values['local-only'] ? { localOnly: true } : {}),
    };
    if (values.attached) {
      // The process that started it keeps its input open, and closes it on exit, also on a crash.
      // Only as an event: on Windows, process.kill would end it at once, and the lock would stay.
      process.stdin.on('end', () => process.emit('SIGTERM', 'SIGTERM'));
      process.stdin.resume();
      // Waiting for that does not keep a finished command running.
      (process.stdin as Partial<Socket>).unref?.();
    }
    if (command === 'translate') {
      const given = values['time-limit'];
      const timeLimit = given === undefined ? undefined : Number(given);
      if (timeLimit !== undefined && !(Number.isFinite(timeLimit) && timeLimit > 0)) {
        return yield* new SetupProblem({
          message: `--time-limit must be a number of seconds above 0, not "${given}"`,
        });
      }
      return yield* translate({ ...input, ...(timeLimit === undefined ? {} : { timeLimit }) }).pipe(
        Effect.onInterrupt(() =>
          Effect.sync(() =>
            console.log(
              'Stopped. The translations saved so far are kept. Run translate again to continue.',
            ),
          ),
        ),
      );
    }
    if (command === 'find') return yield* find(path === undefined ? input : { ...input, path });
    if (command === 'wrap') {
      return yield* wrap({
        ...input,
        ...(path === undefined ? {} : { path }),
        ...(values.force ? { force: true } : {}),
      });
    }
    if (command === 'check') return yield* check(input);
    if (command === 'edit') {
      // PORT is how tools such as portless give a server its port.
      const given = values.port ?? process.env.PORT;
      const port = given === undefined ? undefined : Number(given);
      if (port !== undefined && !(Number.isInteger(port) && port >= 0 && port < 65536)) {
        return yield* new SetupProblem({
          message: `--port must be a number from 0 to 65535, not "${given}"`,
        });
      }
      return yield* edit({ ...input, ...(port === undefined ? {} : { port }) });
    }
    return yield* review({
      ...input,
      ...(values.accept ? { accept: values.accept } : {}),
      ...(values.reject ? { reject: values.reject } : {}),
    });
  });
}

const parsed = parseCommand(process.argv.slice(2));
if (parsed.kind === 'answer') {
  (parsed.stderr ? console.error : console.log)(parsed.text);
  process.exitCode = parsed.code;
} else {
  runCommand(
    program(parsed.command, parsed.values, parsed.path).pipe(Effect.provide(diskLayer(null))),
  ).then((code) => {
    process.exitCode = code;
  });
}
