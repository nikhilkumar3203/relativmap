/**
 * Stages a clean standalone web bundle (default: ./www) containing ONLY
 * runtime offline assets listed in sw.js + optional data/countries-50m.json.
 * Excludes tests/, tools/, .github/, docs, and core/data-node.js.
 * Usage: node tools/prepare-web.mjs [outputDir]
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = path.resolve(process.argv[2] ?? path.join(ROOT, 'www'));

const EXTRA_ASSETS = ['sw.js', 'data/countries-50m.json'];

function readPrecacheList() {
  const swSrc = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  const match = swSrc.match(/const PRECACHE_ASSETS = \[([\s\S]*?)\];/);
  if (!match) throw new Error('PRECACHE_ASSETS not found in sw.js');
  return Array.from(match[1].matchAll(/'([^']+)'/g), (m) => m[1])
    .filter((p) => p !== './')
    .map((p) => p.replace(/^\.\//, ''));
}

function stage() {
  const files = Array.from(new Set([...readPrecacheList(), ...EXTRA_ASSETS]));
  fs.rmSync(OUT_DIR, { recursive: true, force: true });
  fs.mkdirSync(OUT_DIR, { recursive: true });

  let totalBytes = 0;
  for (const rel of files) {
    const src = path.join(ROOT, rel);
    if (!fs.existsSync(src)) {
      throw new Error(`Missing runtime asset: ${rel}`);
    }
    const dst = path.join(OUT_DIR, rel);
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.copyFileSync(src, dst);
    totalBytes += fs.statSync(dst).size;
  }

  // Write .nojekyll so GitHub Pages serves all files without Jekyll filtering
  fs.writeFileSync(path.join(OUT_DIR, '.nojekyll'), '');
  console.log(`Staged ${files.length} files (${(totalBytes / 1024).toFixed(1)} KB raw) -> ${OUT_DIR}`);
}

stage();
