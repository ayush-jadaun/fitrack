#!/usr/bin/env node
// Runs every src/**/*.test.ts with Node's type stripping, one at a time. Add a test file and it's picked up.
import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

const files = [];
const walk = (dir) => {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p);
    else if (name.endsWith('.test.ts')) files.push(p);
  }
};
walk('src');
files.sort();
let failed = 0;
for (const f of files) {
  const r = spawnSync(process.execPath, ['--no-warnings', f], { stdio: 'inherit' });
  if (r.status !== 0) { failed++; console.error(`FAILED: ${f}`); }
}
console.log(`${files.length - failed}/${files.length} test files passed`);
process.exit(failed ? 1 : 0);
