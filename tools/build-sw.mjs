/*
 * Rebuilds the file list and VERSION in sw.js, so offline mode always has every app file and
 * browsers pick up changes. Run after adding, removing or editing app files:  npm run build-sw
 * (npm start runs it for you.) VERSION is a hash of the files, so it only changes when they do.
 */
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SW = path.join(ROOT, 'sw.js');

function walk(dir) {
  return readdirSync(path.join(ROOT, dir)).sort().flatMap((n) => {
    if (n.startsWith('.')) return [];
    const rel = dir + '/' + n;
    return statSync(path.join(ROOT, rel)).isDirectory() ? walk(rel) : [rel];
  });
}

const files = readdirSync(ROOT).filter((n) => /\.(html|webmanifest)$/.test(n)).sort()
  .concat(walk('css'), walk('js'), walk('icons'));

const hash = createHash('sha256');
for (const f of files) hash.update(f).update(readFileSync(path.join(ROOT, f)));
const version = 'fitbite-' + hash.digest('hex').slice(0, 10);

const src = readFileSync(SW, 'utf8');
const list = "const SHELL = [\n  './',\n" + files.map((f) => "  '" + f + "'").join(',\n') + '\n];';
const out = src
  .replace(/const VERSION = '[^']*';/, "const VERSION = '" + version + "';")
  .replace(/const SHELL = \[[\s\S]*?\];/, list);
if (out !== src) {
  writeFileSync(SW, out);
  console.log('sw.js updated: ' + files.length + ' files, version ' + version);
} else {
  console.log('sw.js is up to date (' + version + ').');
}
