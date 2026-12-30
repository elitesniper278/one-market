import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const root = process.cwd();
const jsDir = path.join(root, 'public', 'js');
const htmlDir = path.join(root, 'public');
const failures = [];
for (const file of fs.readdirSync(jsDir).filter(x => x.endsWith('.js'))) {
  const full = path.join(jsDir, file);
  const result = spawnSync(process.execPath, ['--check', full], { encoding: 'utf8' });
  if (result.status !== 0) failures.push(`${file}: ${result.stderr || result.stdout}`);
}
for (const file of fs.readdirSync(htmlDir).filter(x => x.endsWith('.html'))) {
  const html = fs.readFileSync(path.join(htmlDir, file), 'utf8');
  const ids = [...html.matchAll(/\bid\s*=\s*["']([^"']+)["']/gi)].map(m => m[1]);
  const duplicates = ids.filter((id, i) => ids.indexOf(id) !== i);
  if (duplicates.length) failures.push(`${file}: duplicate IDs: ${[...new Set(duplicates)].join(', ')}`);
  for (const match of html.matchAll(/<script\b[^>]*\bsrc=["']([^"']+)["'][^>]*>/gi)) {
    const src = match[1];
    if (src.startsWith('/') && !fs.existsSync(path.join(root, 'public', src.slice(1)))) failures.push(`${file}: missing local script ${src}`);
  }
}
const paymentSource = fs.readFileSync(path.join(root, 'src', 'routes', 'payments.ts'), 'utf8');
if (/Number\(attempt\.expectedAmountMinor\)/.test(paymentSource)) failures.push('payments.ts: unsafe BigInt-to-Number amount conversion remains');
const journeyScript = path.join(root, 'scripts', 'smoke-journeys.mjs');
if (fs.existsSync(journeyScript)) {
  const result = spawnSync(process.execPath, ['--check', journeyScript], { encoding: 'utf8' });
  if (result.status !== 0) failures.push(`smoke-journeys.mjs: ${result.stderr || result.stdout}`);
}
for (const name of ['smoke-journeys.mjs','seed-e2e.mjs']) {
  const script = path.join(root, 'scripts', name);
  if (fs.existsSync(script)) {
    const result = spawnSync(process.execPath, ['--check', script], { encoding: 'utf8' });
    if (result.status !== 0) failures.push(`${name}: ${result.stderr || result.stdout}`);
  }
}
if (failures.length) { console.error(failures.join('\n')); process.exit(1); }
console.log('Source checks passed: browser JavaScript syntax, duplicate HTML IDs, local script references and payment precision guard.');
