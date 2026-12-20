// Run: node src/features/dreamwalker/navigation.test.ts
// Regression guard for the prompt remount loop (the Allow/Deny prompt flickering and re-mounting):
//  1. presentation set from inside a mounted screen made iOS re-wrap it (push -> modal) and remount it;
//  2. an inline options object re-ran setOptions on every render (the prompt re-renders every second).
// So: presentation lives where the route is registered, and screens pass a stable options object.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..', '..', '..');
const dir = join(root, 'app', 'dreamwalker');
const layout = readFileSync(join(root, 'app', '_layout.tsx'), 'utf8');

for (const f of readdirSync(dir).filter((n) => n.endsWith('.tsx'))) {
  const src = readFileSync(join(dir, f), 'utf8');
  assert.ok(!/presentation\s*:/.test(src), `${f}: set presentation in app/_layout.tsx, not inside the screen`);
  for (const m of src.matchAll(/<Stack\.Screen\s+options=\{(.)/g)) {
    assert.notEqual(m[1], '{', `${f}: pass a stable options object (module constant or useMemo), not an inline literal`);
  }
}

const reg = (name: string) => new RegExp(`name="${name}"[^>]*presentation:\\s*'([a-zA-Z]+)'`).exec(layout)?.[1];
assert.equal(reg('dreamwalker/confirm'), 'modal');
assert.equal(reg('dreamwalker/voice'), 'fullScreenModal');

console.log('dreamwalker navigation: ok');
