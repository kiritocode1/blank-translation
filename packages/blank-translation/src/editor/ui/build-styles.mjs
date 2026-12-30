// Writes styles.css into styles.generated.ts as a string, so every bundler gets the CSS with no CSS pipeline.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const css = readFileSync(join(import.meta.dirname, 'styles.css'), 'utf8');
writeFileSync(
  join(import.meta.dirname, 'styles.generated.ts'),
  `// Generated from styles.css by build-styles.mjs. Do not edit.\nconst css: string = ${JSON.stringify(css)};\n\nexport function overlayStyles(): string {\n  return css;\n}\n`,
);
