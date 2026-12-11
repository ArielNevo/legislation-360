/// <reference types="vitest" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// BASE_PATH is set by the Pages workflow to "/<repo-name>/".
export default defineConfig({
  base: process.env.BASE_PATH ?? '/',
  plugins: [react()],
  // Apps Script (pilot) serves one HTML file: no lazy chunks there.
  build: process.env.VITE_RUNTIME === 'gas' ? { rolldownOptions: { output: { codeSplitting: false } } } : undefined,
  test: { globals: true, environment: 'jsdom' },
});
