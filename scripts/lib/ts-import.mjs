// Import a TypeScript module from a Node script by bundling it on the fly with rolldown (already a dev dependency).
import { rolldown } from 'rolldown';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export async function tsImport(path) {
  const bundle = await rolldown({ input: resolve(path), platform: 'node', logLevel: 'silent' });
  const { output } = await bundle.generate({ format: 'esm' });
  const file = join(mkdtempSync(join(tmpdir(), 'l360-')), 'mod.mjs');
  writeFileSync(file, output[0].code);
  return import(pathToFileURL(file).href);
}
