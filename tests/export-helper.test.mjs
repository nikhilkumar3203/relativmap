import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { detectExportCapabilities, exportBlobFile, triggerDelayedDownload } from '../ui/export-helper.js';
import { createGazetteerStore } from '../core/gazetteer.js';
import { MANUAL_VERSION } from '../ui/manual-content.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

test('detectExportCapabilities identifies browser, Web Share, and Capacitor modes', () => {
  const plain = detectExportCapabilities({}, {});
  assert.equal(plain.isCapacitorNative, false);
  assert.equal(plain.hasCapacitorShareFs, false);
  assert.equal(plain.hasWebShareFiles, false);

  const webShare = detectExportCapabilities({}, { share: () => {}, canShare: () => true });
  assert.equal(webShare.isCapacitorNative, false);
  assert.equal(webShare.hasWebShareFiles, typeof File === 'function');

  const capBare = detectExportCapabilities({ Capacitor: { isNativePlatform: () => true, Plugins: {} } }, {});
  assert.equal(capBare.isCapacitorNative, true);
  assert.equal(capBare.hasCapacitorShareFs, false);

  const capFull = detectExportCapabilities(
    {
      Capacitor: {
        isNativePlatform: () => true,
        Plugins: { Filesystem: { writeFile: async () => ({}) }, Share: { share: async () => ({}) } },
      },
    },
    {},
  );
  assert.equal(capFull.isCapacitorNative, true);
  assert.equal(capFull.hasCapacitorShareFs, true);
});

test('exportBlobFile uses Capacitor Filesystem + Share when installed', async () => {
  let wrote = null;
  let shared = null;
  const win = {
    Capacitor: {
      isNativePlatform: () => true,
      Plugins: {
        Filesystem: {
          writeFile: async (args) => {
            wrote = args;
            return { uri: 'file:///cache/card.png' };
          },
        },
        Share: {
          share: async (args) => {
            shared = args;
          },
        },
      },
    },
  };
  const blob = new Blob(['hello'], { type: 'text/plain' });
  const res = await exportBlobFile({ blob, filename: 'test.txt', title: 'Test', win, nav: {} });
  assert.equal(res.method, 'capacitor-share');
  assert.equal(wrote.path, 'test.txt');
  assert.equal(wrote.directory, 'CACHE');
  assert.equal(wrote.data, Buffer.from('hello').toString('base64'));
  assert.equal(shared.url, 'file:///cache/card.png');
});

test('exportBlobFile handles Web Share cancel and falls back to preview in plugin-less APK', async () => {
  const blob = new Blob(['{}'], { type: 'application/json' });
  const abortNav = {
    canShare: () => true,
    share: async () => {
      const err = new Error('cancelled');
      err.name = 'AbortError';
      throw err;
    },
  };
  const cancelled = await exportBlobFile({
    blob,
    filename: 'runs.json',
    mimeType: 'application/json',
    preferShare: true,
    nav: abortNav,
    win: {},
  });
  assert.equal(cancelled.method, 'cancelled');

  let previewed = null;
  const apkRes = await exportBlobFile({
    blob,
    filename: 'runs.json',
    mimeType: 'application/json',
    textContent: '{}',
    win: { Capacitor: { isNativePlatform: () => true, Plugins: {} } },
    nav: {},
    onPreview: (p) => { previewed = p; },
  });
  assert.equal(apkRes.method, 'preview');
  assert.equal(previewed.filename, 'runs.json');
  assert.equal(previewed.textContent, '{}');
});

test('triggerDelayedDownload attaches anchor, clicks, removes, and delays revokeObjectURL', async () => {
  let appended = false;
  let clicked = false;
  let removed = false;
  let revokedUrl = null;
  const fakeAnchor = {
    href: '',
    download: '',
    style: {},
    click() { clicked = true; },
    remove() { removed = true; },
  };
  const fakeDoc = {
    createElement: () => fakeAnchor,
    body: { appendChild: (el) => { appended = el === fakeAnchor; } },
  };
  const fakeUrlApi = {
    createObjectURL: () => 'blob:mock-url',
    revokeObjectURL: (u) => { revokedUrl = u; },
  };
  triggerDelayedDownload({
    blob: new Blob(['ok']),
    filename: 'ok.txt',
    doc: fakeDoc,
    urlApi: fakeUrlApi,
    delayMs: 15,
  });
  assert.equal(appended, true);
  assert.equal(clicked, true);
  assert.equal(removed, true);
  assert.equal(revokedUrl, null, 'Object URL must NOT be revoked synchronously');
  await new Promise((r) => setTimeout(r, 40));
  assert.equal(revokedUrl, 'blob:mock-url');
});

test('gazetteer store recovers cleanly from corrupted localStorage JSON', () => {
  const gazData = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/gazetteer.json'), 'utf8'));
  const badAdapter = { get: () => '{corrupt-json', set: () => {} };
  const store = createGazetteerStore(gazData, badAdapter);
  assert.equal(store.list().length, gazData.entries.length);
  assert.equal(store.getHomeCity().id, gazData.defaultHomeCityId);
});

test('version parity, export-dialog markup, and Service Worker precache entry', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.equal(pkg.version, MANUAL_VERSION);

  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(html.includes('id="export-dialog"'), 'Missing export-dialog in index.html');
  assert.ok(html.includes(`v${pkg.version}`), 'index.html manual version badge out of sync with package.json');

  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  assert.ok(sw.includes("'./ui/export-helper.js'"), 'sw.js missing export-helper.js');
  assert.match(sw, /const CACHE_VERSION = 'relativmap-v\d+\.\d+\.\d+-[a-z0-9-]+';/, 'sw.js CACHE_VERSION invalid');
});
