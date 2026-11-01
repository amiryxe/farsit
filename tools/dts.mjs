// Point dist/index.d.ts and .d.cts at the emitted declaration tree, and give its relative
// imports explicit .js extensions so the types resolve under moduleResolution node16/nodenext.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]));
for (const f of walk('dist/types').filter((f) => f.endsWith('.d.ts'))) {
  const s = readFileSync(f, 'utf8').replace(/(from\s+|import\()(['"])(\.{1,2}\/[^'"]+?)(?<!\.js)\2/g, '$1$2$3.js$2');
  writeFileSync(f, s);
}
const stub = "export * from './types/index.js';\n";
writeFileSync('dist/index.d.ts', stub);
writeFileSync('dist/index.d.cts', stub);
