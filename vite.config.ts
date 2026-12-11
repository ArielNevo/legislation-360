/// <reference types="vitest" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import type { Plugin } from 'vite';

// Content-Security-Policy for the static build (GitHub Pages cannot send headers, so it is a meta tag).
// Same-origin only: no third-party scripts, fonts, frames or connections. Not applied in dev (HMR needs
// inline scripts) nor to the Apps Script build (HtmlService inlines the bundle and sandboxes it itself).
const CSP = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; media-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'";
const csp = (): Plugin => ({
  name: 'l360-csp',
  apply: 'build',
  transformIndexHtml: (html) => (process.env.VITE_RUNTIME === 'gas' ? html : html.replace('<head>', `<head>\n    <meta http-equiv="Content-Security-Policy" content="${CSP}" />\n    <meta name="referrer" content="no-referrer" />`)),
});

// BASE_PATH is set by the Pages workflow to "/<repo-name>/".
export default defineConfig({
  base: process.env.BASE_PATH ?? '/',
  plugins: [react(), csp()],
  // Apps Script (pilot) serves one HTML file: no lazy chunks there.
  build: process.env.VITE_RUNTIME === 'gas' ? { rolldownOptions: { output: { codeSplitting: false } } } : undefined,
  test: { globals: true, environment: 'jsdom' },
});
