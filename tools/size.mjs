// Bundle-size check: fails if the minified ESM bundle exceeds the gzip budget.
import { readFileSync } from 'node:fs';
import { gzipSync, brotliCompressSync } from 'node:zlib';
const BUDGET = 150 * 1024;
const buf = readFileSync('dist/index.js');
const gz = gzipSync(buf, { level: 9 }).length, br = brotliCompressSync(buf).length;
console.log(`dist/index.js  ${(buf.length / 1024).toFixed(1)} KB · gzip ${(gz / 1024).toFixed(1)} KB · brotli ${(br / 1024).toFixed(1)} KB (budget ${BUDGET / 1024} KB gz)`);
if (gz > BUDGET) { console.error('over budget'); process.exit(1); }
