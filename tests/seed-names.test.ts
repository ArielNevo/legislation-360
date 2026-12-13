import { expect, it } from 'vitest';
import { buildSeed } from '../src/seed/seed';

it('demo people have distinct names (no two roles share a name in the role switcher)', () => {
  const names = buildSeed().people.map((p) => p.name);
  expect(new Set(names).size).toBe(names.length);
});
