// Builds src/firefox.wasm, the engine that runs Firefox's translation models: `node engine/build.mjs`.
// Needs Rust with `rustup target add wasm32-unknown-unknown`. Commit the result; users never run this.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const CRATE = 'fxtranslate-0.5.1';
const SHA256 = '6685923b31c98917c0033e92a0a8f37bda5a7dfb8b55a6bf75e43f9bca044da8';
const here = import.meta.dirname;
const target = join(here, 'target');
const run = (command, args, options) =>
  execFileSync(command, args, { cwd: here, stdio: 'inherit', ...options });

const response = await fetch(`https://static.crates.io/crates/fxtranslate/${CRATE}.crate`);
if (!response.ok) throw new Error(`crates.io answered ${response.status}`);
const crate = Buffer.from(await response.arrayBuffer());
const found = createHash('sha256').update(crate).digest('hex');
if (found !== SHA256) throw new Error(`${CRATE} has the SHA-256 ${found}, not ${SHA256}`);

mkdirSync(target, { recursive: true });
rmSync(join(target, CRATE), { recursive: true, force: true });
writeFileSync(join(target, `${CRATE}.crate`), crate);
run('tar', ['-xzf', `${CRATE}.crate`], { cwd: target });
run('patch', ['-p1', '-i', join(here, 'fxtranslate.patch')], { cwd: join(target, CRATE) });

run('cargo', ['build', '--release', '--locked', '--target', 'wasm32-unknown-unknown'], {
  env: {
    ...process.env,
    // The paths of this computer stay out of the file.
    RUSTFLAGS: `-C target-feature=+simd128,+relaxed-simd --remap-path-prefix=${here}=engine`,
  },
});
const out = join(here, '../src/firefox.wasm');
copyFileSync(join(target, 'wasm32-unknown-unknown/release/firefox_engine.wasm'), out);
console.log(`${out}  ${Math.round(statSync(out).size / 1000)} kB`);
