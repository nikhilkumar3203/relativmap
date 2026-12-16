import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

test('capacitor.config.json is valid and hardened offline (no cleartext, no mixed content)', () => {
  const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'capacitor.config.json'), 'utf8'));
  assert.equal(cfg.webDir, 'www');
  assert.equal(cfg.server.androidScheme, 'https');
  assert.equal(cfg.server.cleartext, false);
  assert.equal(cfg.android.allowMixedContent, false);
});

test('optional countries-50m.json decodes offline into 241 regions', () => {
  const ctx = { window: {}, globalThis: {}, self: {}, Math };
  ctx.globalThis = ctx;
  ctx.self = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'vendor/topojson-client.min.js'), 'utf8'), ctx);
  const topo = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/countries-50m.json'), 'utf8'));
  const countries = ctx.topojson.feature(topo, topo.objects.countries);
  assert.equal(countries.features.length, 241);
});

test('tools/prepare-web.mjs stages clean runtime bundle without tests or Node-only loader', () => {
  const tmpOut = fs.mkdtempSync(path.join(os.tmpdir(), 'relativmap-stage-'));
  try {
    execFileSync(process.execPath, [path.join(ROOT, 'tools/prepare-web.mjs'), tmpOut], { stdio: 'pipe' });
    assert.equal(fs.existsSync(path.join(tmpOut, 'index.html')), true);
    assert.equal(fs.existsSync(path.join(tmpOut, 'sw.js')), true);
    assert.equal(fs.existsSync(path.join(tmpOut, 'data/countries-110m.json')), true);
    assert.equal(fs.existsSync(path.join(tmpOut, 'data/countries-50m.json')), true);
    assert.equal(fs.existsSync(path.join(tmpOut, '.nojekyll')), true);
    assert.equal(fs.existsSync(path.join(tmpOut, 'tests')), false);
    assert.equal(fs.existsSync(path.join(tmpOut, 'tools')), false);
    assert.equal(fs.existsSync(path.join(tmpOut, 'core/data-node.js')), false);
    assert.equal(fs.existsSync(path.join(tmpOut, 'node_modules')), false);
  } finally {
    fs.rmSync(tmpOut, { recursive: true, force: true });
  }
});

test('GitHub Actions workflows exist and contain zero hardcoded secrets', () => {
  for (const wf of ['test.yml', 'pages.yml', 'build-apk.yml']) {
    const src = fs.readFileSync(path.join(ROOT, '.github/workflows', wf), 'utf8');
    assert.ok(src.includes('node --test'), `${wf} should run node --test`);
    assert.equal(/ghp_[A-Za-z0-9]{20,}|AIza[0-9A-Za-z\-_]{20,}/.test(src), false, `Potential secret in ${wf}`);
  }
});
