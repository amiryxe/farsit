import { defineConfig } from 'vite';

// GitHub Pages serves the demo at https://amiryxe.github.io/farsit/; dev stays at /.
export default defineConfig(({ command, isPreview }) => ({
  publicDir: '../assets', // logo, favicons, og.png served at the site root
  base: command === 'build' || isPreview ? '/farsit/' : '/',
}));
