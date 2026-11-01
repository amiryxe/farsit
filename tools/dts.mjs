// Point dist/index.d.ts and .d.cts at the emitted declaration tree.
import { writeFileSync } from 'node:fs';
const stub = "export * from './types/index.js';\n";
writeFileSync('dist/index.d.ts', stub);
writeFileSync('dist/index.d.cts', stub);
