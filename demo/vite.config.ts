import { defineConfig } from 'vite';

// GitHub Pages serves the demo at https://amiryxe.github.io/farsit/; dev stays at /.
export default defineConfig(({ command, isPreview }) => ({
  base: command === 'build' || isPreview ? '/farsit/' : '/',
}));
