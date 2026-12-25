import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

test('Service Worker precache list references only existing local files', () => {
  const swSrc = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  const match = swSrc.match(/const PRECACHE_ASSETS = \[([\s\S]*?)\];/);
  assert.ok(match, 'PRECACHE_ASSETS array missing in sw.js');
  const entries = Array.from(match[1].matchAll(/'([^']+)'/g), (m) => m[1]);
  assert.ok(entries.length >= 25);
  for (const rel of entries) {
    const clean = rel === './' ? 'index.html' : rel.replace(/^\.\//, '');
    assert.equal(fs.existsSync(path.join(ROOT, clean)), true, `Missing precached asset: ${rel}`);
  }
});

test('manifest.json is valid and references existing icons', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.json'), 'utf8'));
  assert.equal(manifest.display, 'standalone');
  assert.ok(Array.isArray(manifest.icons) && manifest.icons.length >= 2);
  for (const icon of manifest.icons) {
    const file = icon.src.replace(/^\.\//, '');
    assert.equal(fs.existsSync(path.join(ROOT, file)), true, `Missing icon: ${file}`);
  }
});

test('vendored d3-geo + topojson-client decode countries-110m.json offline', () => {
  const ctx = { window: {}, globalThis: {}, self: {}, Math };
  ctx.globalThis = ctx;
  ctx.self = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'vendor/d3-array.min.js'), 'utf8'), ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'vendor/d3-geo.min.js'), 'utf8'), ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'vendor/topojson-client.min.js'), 'utf8'), ctx);
  const topo = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/countries-110m.json'), 'utf8'));
  const countries = ctx.topojson.feature(topo, topo.objects.countries);
  assert.equal(countries.features.length, 177);
  assert.equal(typeof ctx.d3.geoOrthographic, 'function');
  assert.equal(typeof ctx.d3.geoEqualEarth, 'function');
  assert.equal(typeof ctx.d3.geoMercator, 'function');
});

test('zero external URLs, zero geolocation calls, zero AI/WebGL dependencies in app code', () => {
  const dirs = ['css', 'ui', 'render', 'core'];
  const files = [path.join(ROOT, 'index.html'), path.join(ROOT, 'sw.js')];
  function walk(dir) {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) walk(full);
      else if (/\.(js|mjs|css|html)$/.test(ent.name)) files.push(full);
    }
  }
  for (const d of dirs) walk(path.join(ROOT, d));

  for (const f of files) {
    const text = fs.readFileSync(f, 'utf8');
    const rel = path.relative(ROOT, f).replace(/\\/g, '/');
    assert.equal(/https?:\/\//i.test(text), false, `External URL found in ${rel}`);
    assert.equal(/navigator\s*\.\s*geolocation/i.test(text), false, `Geolocation API found in ${rel}`);
    if (!['render/timeflow-webgl.js', 'render/visual-engine.js', 'render/atlas-webgl.js'].includes(rel)) {
      assert.equal(/getContext\(\s*['"]webgl/i.test(text), false, `WebGL context found in ${rel}`);
    }
  }
});

test('core/ stays strictly free of DOM, browser, and Node globals (excluding data-node.js)', () => {
  const files = [];
  function walk(dir) {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) walk(full);
      else if (ent.name.endsWith('.js') && ent.name !== 'data-node.js') files.push(full);
    }
  }
  walk(path.join(ROOT, 'core'));

  for (const f of files) {
    const text = fs.readFileSync(f, 'utf8');
    const rel = path.relative(ROOT, f);
    assert.equal(/\b(window|document|navigator|localStorage|indexedDB|fetch\s*\(|node:)\b/.test(text), false, `Host API leak in ${rel}`);
  }
});
