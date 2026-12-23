import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadDataBundleFromDisk } from '../core/data-node.js';
import { createRelativEngine } from '../core/engine.js';
import { parseWorkspaceBackup } from '../core/workspace-backup.js';
import { createRunsStore } from '../ui/storage-idb.js';
import { createInspectorController, createToastController } from '../ui/badges.js';
import { mountVerifyView } from '../ui/verify-view.js';
import { createTimeflowHybridRenderer, GRAPHICS_TIERS } from '../render/timeflow-webgl.js';
import { withMockDom } from './helpers/mock-dom.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

test('Stage 5 Reliability: storage-idb waits for tx.oncomplete, handles QuotaExceededError & onversionchange', async () => {
  const prevIdb = globalThis.indexedDB;
  let dbClosed = false;
  let txCompleteHook = null;
  let simulateQuotaAbort = false;

  const storeData = new Map();
  globalThis.indexedDB = {
    open() {
      const req = { onupgradeneeded: null, onsuccess: null, onerror: null, onblocked: null, result: null };
      queueMicrotask(() => {
        const mockDb = {
          objectStoreNames: { contains: () => true },
          onversionchange: null,
          close() { dbClosed = true; },
          transaction() {
            const tx = {
              error: null,
              oncomplete: null,
              onabort: null,
              onerror: null,
              objectStore() {
                return {
                  put(item) {
                    const putReq = { onsuccess: null, onerror: null, result: item.id, error: null };
                    queueMicrotask(() => {
                      if (simulateQuotaAbort) {
                        const qErr = new Error('Quota reached');
                        qErr.name = 'QuotaExceededError';
                        tx.error = qErr;
                        tx.onabort?.();
                      } else {
                        storeData.set(item.id, item);
                        putReq.onsuccess?.();
                        txCompleteHook = () => tx.oncomplete?.();
                      }
                    });
                    return putReq;
                  },
                  getAll() {
                    const getReq = { onsuccess: null, onerror: null, result: Array.from(storeData.values()), error: null };
                    queueMicrotask(() => {
                      getReq.onsuccess?.();
                      tx.oncomplete?.();
                    });
                    return getReq;
                  },
                };
              },
            };
            return tx;
          },
        };
        req.result = mockDb;
        req.onsuccess?.();
        mockDb.onversionchange?.();
      });
      return req;
    },
  };

  try {
    const store = await createRunsStore();
    assert.equal(store.backend, 'indexeddb');
    assert.equal(dbClosed, true, 'onversionchange closes handle cleanly');

    let resolvedEarly = false;
    const savePromise = store.save({ id: 'run-1', title: 'Test' }).then((val) => {
      resolvedEarly = true;
      return val;
    });
    await new Promise((r) => setTimeout(r, 15));
    assert.equal(resolvedEarly, false, 'runTx must NOT resolve before tx.oncomplete commits');

    txCompleteHook?.();
    const res = await savePromise;
    assert.equal(res.id, 'run-1');

    simulateQuotaAbort = true;
    await assert.rejects(
      () => store.save({ id: 'run-quota', title: 'Huge' }),
      (err) => err.name === 'QuotaExceededError' && err.message.includes('storage quota exceeded'),
    );
  } finally {
    globalThis.indexedDB = prevIdb;
  }
});

test('Stage 5 Reliability: parseWorkspaceBackup & Verify restore sanitize corrupt items without crashing', async () => {
  const engine = createRelativEngine(loadDataBundleFromDisk());
  const mixedPayload = JSON.stringify({
    schemaVersion: '2.0.0',
    appVersion: '6.6.0',
    gazetteer: JSON.parse(engine.gazetteer.exportJson()),
    runs: [{ id: 'valid-run', title: 'Ok' }, { broken: true }],
    datasets: [{ datasetId: 'ds-1', name: 'Valid Pack' }, { missingKey: true }],
    timeflowPacks: [
      { packId: 'pk-1', name: 'Good', bodies: [{ id: 'nea-1', name: 'NEA', elements: { a_AU: 1, e: 0.1 } }] },
      { packId: 'pk-bad', bodies: [] },
    ],
    timeflowBookmarks: [
      { id: 'bm-1', title: 'Good BM', jdTdb: 2451545.0 },
      { id: 'bm-nan', jdTdb: 'not-a-number' },
    ],
  });

  const parsed = parseWorkspaceBackup(mixedPayload);
  assert.equal(parsed.runs.length, 1);
  assert.equal(parsed.datasets.length, 1);
  assert.equal(parsed.timeflowPacks.length, 1);
  assert.equal(parsed.timeflowBookmarks.length, 1);
  assert.deepEqual(parsed.skippedEntries, { runs: 1, datasets: 1, timeflowPacks: 1, timeflowBookmarks: 1 });

  await withMockDom({ rootDir: ROOT }, async ({ document }) => {
    const toastLog = [];
    const toast = (m) => toastLog.push(m);
    const dlg = document.createElement('dialog');
    dlg.append(document.createElement('h2'), document.createElement('div'), document.createElement('button'));
    const inspector = createInspectorController(dlg, dlg.children[0], dlg.children[1], dlg.children[2], engine.accuracy);
    const panel = document.createElement('section');
    document.body.appendChild(panel);

    const view = mountVerifyView(panel, {
      engine,
      inspector,
      toast,
      runsStore: await createRunsStore(),
      onGazetteerChange() {},
      onRunsChange() {},
      onOpenManual() {},
      exportDialog: null,
      deferInitialAudit: true,
    });
    view.onShow();
    const fileIn = panel.querySelector('#ver-backup-file');
    fileIn.files = [{ async text() { return mixedPayload; } }];
    await fileIn.dispatchEvent({ type: 'change' });
    await new Promise((r) => setTimeout(r, 35));
    assert.ok(toastLog.some((m) => m.includes('4 skipped')), `Expected toast to summarize skipped corrupt entries: ${toastLog.join(' | ')}`);
    view.destroy();
  });
});

test('Stage 5 Reliability: WebGL context loss falls back to Canvas2D and recovers cleanly on restore', async () => {
  const engine = createRelativEngine(loadDataBundleFromDisk());
  await withMockDom({ rootDir: ROOT }, async ({ document }) => {
    const wrap = document.createElement('div');
    wrap.getBoundingClientRect = () => ({ width: 360, height: 520, left: 0, top: 0 });
    const glCanvas = document.createElement('canvas');
    const overlayCanvas = document.createElement('canvas');
    const listeners = new Map();
    const origAdd = glCanvas.addEventListener.bind(glCanvas);
    const origRem = glCanvas.removeEventListener.bind(glCanvas);
    glCanvas.addEventListener = (t, fn, opt) => {
      if (!listeners.has(t)) listeners.set(t, []);
      listeners.get(t).push(fn);
      origAdd(t, fn, opt);
    };
    glCanvas.removeEventListener = origRem;
    const mockGl = {
      VERTEX_SHADER: 0x8b31, FRAGMENT_SHADER: 0x8b30, COMPILE_STATUS: 0x8b81, LINK_STATUS: 0x8b82,
      ARRAY_BUFFER: 0x8892, ELEMENT_ARRAY_BUFFER: 0x8893, STATIC_DRAW: 0x88e4,
      COLOR_BUFFER_BIT: 0x4000, DEPTH_BUFFER_BIT: 0x0100, DEPTH_TEST: 0x0b71, LEQUAL: 0x0203,
      BLEND: 0x0be2, SRC_ALPHA: 0x0302, ONE: 1, ONE_MINUS_SRC_ALPHA: 0x0303,
      POINTS: 0, LINES: 1, TRIANGLES: 4, TRIANGLE_STRIP: 5, FLOAT: 0x1406, UNSIGNED_SHORT: 0x1403,
      TEXTURE_2D: 0x0de1, TEXTURE0: 0x84c0, TEXTURE1: 0x84c1, TEXTURE2: 0x84c2,
      createShader: () => ({}), shaderSource() {}, compileShader() {}, getShaderParameter: () => true, deleteShader() {},
      createProgram: () => ({}), attachShader() {}, linkProgram() {}, getProgramParameter: () => true, deleteProgram() {},
      createBuffer: () => ({}), deleteBuffer() {}, bindBuffer() {}, bufferData() {},
      createVertexArray: () => ({}), deleteVertexArray() {}, bindVertexArray() {},
      getAttribLocation: () => 0, getUniformLocation: () => ({}),
      viewport() {}, clearColor() {}, clearDepth() {}, clear() {}, disable() {}, enable() {},
      depthMask() {}, depthFunc() {}, blendFunc() {}, useProgram() {},
      enableVertexAttribArray() {}, disableVertexAttribArray() {}, vertexAttribPointer() {},
      drawArrays() {}, drawElements() {},
      uniform1f() {}, uniform1i() {}, uniform2f() {}, uniform3f() {}, uniform3fv() {}, uniform4f() {}, uniformMatrix3fv() {},
      activeTexture() {}, bindTexture() {},
    };
    const origGetCtx = glCanvas.getContext.bind(glCanvas);
    glCanvas.getContext = (type) => (type === 'webgl2' || type === 'webgl' ? mockGl : origGetCtx(type));
    wrap.append(glCanvas, overlayCanvas);
    document.body.appendChild(wrap);

    const renderer = createTimeflowHybridRenderer({ glCanvas, overlayCanvas }, engine, { initialTier: GRAPHICS_TIERS.STANDARD });
    assert.equal(renderer.getDiagnostics().api, 'webgl2');
    assert.equal(renderer.getDiagnostics().contextLost, false);

    let prevented = false;
    for (const fn of listeners.get('webglcontextlost') ?? []) {
      fn({ preventDefault() { prevented = true; } });
    }
    assert.equal(prevented, true);
    assert.equal(renderer.getDiagnostics().contextLost, true);
    assert.equal(renderer.getDiagnostics().api, 'canvas2d');

    for (const fn of listeners.get('webglcontextrestored') ?? []) fn({});
    assert.equal(renderer.getDiagnostics().contextLost, false);
    assert.equal(renderer.getDiagnostics().api, 'webgl2');
    renderer.destroy();
  });
});

test('Stage 5 Reliability: Extreme valid & invalid domain inputs never crash pure core evaluators', () => {
  const engine = createRelativEngine(loadDataBundleFromDisk());
  assert.throws(() => engine.gr.schwarzschildClockRate(10, 1.3271244e20), { name: 'PhysicsValidationError' });
  assert.throws(() => engine.sr.lorentzFactor(1.0), { name: 'PhysicsValidationError' });
  assert.throws(() => engine.cosmology.cosmologicalDistances(NaN), { name: 'PhysicsValidationError' });
  assert.throws(() => engine.geo.estimateGeoidUndulation({ lat: 95, lon: 0 }), { name: 'PhysicsValidationError' });

  const highEta = engine.sr.gammaFromRapidity(14);
  assert.ok(Number.isFinite(highEta.value.gamma));
  assert.ok(Number.isFinite(engine.verify.analyzeNumericalAccuracy({ fnId: 'acosh-one-plus', testX: 1e-16 }).value.point.safe));
});
