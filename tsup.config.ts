import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/index.ts'],
  format: ['esm', 'cjs'],
  dts: false,
  minify: true,
  sourcemap: false,
  clean: true,
  target: 'es2020',
  treeshake: true,
  // keep the model tables as raw UTF-8 instead of \uXXXX escapes (≈ 2.5× smaller before gzip)
  esbuildOptions(o) {
    o.charset = 'utf8';
  },
});
