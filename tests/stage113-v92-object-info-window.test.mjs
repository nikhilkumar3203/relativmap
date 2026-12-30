import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { loadDataBundleFromDisk } from '../core/data-node.js';
import { createRelativEngine } from '../core/engine.js';
import { createObjectInfoModal } from '../ui/timeflow-info-dialog.js';
import { mountTimeflowView } from '../ui/timeflow-view.js';
import { withMockDom, MockElement } from './helpers/mock-dom.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

test('Stage 4A: Premium Object Info Window hero gallery, layer switcher, scale disclosure & mission cross-links', async () => {
  await withMockDom({ rootDir: ROOT }, async ({ document }) => {
    const engine = createRelativEngine(loadDataBundleFromDisk());
    const origGetCtx = MockElement.prototype.getContext;
    MockElement.prototype.getContext = function patched(kind, opts) {
      return kind === '2d' ? origGetCtx.call(this, kind, opts) : null;
    };

    const tfEl = document.createElement('section');
    document.body.appendChild(tfEl);
    let view = null;
    try {
      view = mountTimeflowView(tfEl, {
        engine,
        inspector: { openScienceResult() {}, makeBadgeButton: () => document.createElement('button') },
        toast() {},
        exportDialog: { async exportFile() {}, open() {} },
      });
      view.onShow();

      // Open Saturn Overview -> REAL_PHOTO hero + Hero/Surface/Ring switcher + scale honesty + Cassini link
      view.openObjectInfo('saturn', 'overview');
      const dlg = document.getElementById('tf-info-dialog');
      assert.ok(dlg, '#tf-info-dialog mounted');
      assert.ok(dlg.querySelector('#tf-info-gallery .guide-points'), 'Gallery includes inline guide points');
      assert.ok(dlg.querySelector('.tf-info-explore-block .guide-points'), 'Explore Further includes inline guide points');
      assert.equal(dlg.querySelector('.rm-media-frame').getAttribute('data-media-kind'), 'REAL_PHOTO');
      assert.ok(dlg.querySelector('.rm-media-img').getAttribute('src').includes('saturn-hero.webp'));
      assert.ok(dlg.textContent.includes('3D view not to scale'));

      const layerBtns = dlg.querySelectorAll('[data-tfinfo-gallery]');
      assert.ok(layerBtns.length >= 3, 'Saturn exposes Hero Image, Global Surface Map & Ring Optical Profile');
      dlg.querySelector('[data-tfinfo-gallery="saturn-ring"]').click();
      assert.ok(dlg.querySelector('.rm-media-img').getAttribute('src').includes('saturn-ring.webp'));

      // Jump from Saturn Related Objects straight to retired Cassini (amber warn chip + NASA ILLUSTRATION)
      const cassBtn = dlg.querySelector('[data-tfinfo-jump="cassini"]');
      assert.ok(cassBtn, 'Saturn links directly to Cassini');
      cassBtn.click();
      assert.equal(view.getInfoDialogState().activeBodyId, 'cassini');
      assert.equal(dlg.querySelector('.rm-media-frame').getAttribute('data-media-kind'), 'ILLUSTRATION');
      assert.ok(dlg.querySelector('.tf-info-status-chip.warn'), 'Retired Cassini shows amber warn mission chip');
      assert.ok(dlg.textContent.includes('Retired'));

      // Sun shows FALSE_COLOR_DATA hero + Observatory Star cross-workspace button
      view.openObjectInfo('sun', 'overview');
      assert.equal(dlg.querySelector('.rm-media-frame').getAttribute('data-media-kind'), 'FALSE_COLOR_DATA');
      assert.ok(dlg.querySelector('#tf-info-explore-observatory'), 'Sun exposes Observatory Star View launcher');

      // Un-imaged Ryugu displays honest ILLUSTRATION SVG fallback with zero broken <img>
      view.openObjectInfo('ryugu', 'overview');
      assert.equal(dlg.querySelector('.rm-media-frame').getAttribute('data-media-fallback'), '1');
      assert.equal(dlg.querySelector('.rm-media-img'), null);
      assert.equal(dlg.querySelector('#tf-info-media-zoom-btn'), null);

      // Completed Artemis I shows amber warn chip
      view.openObjectInfo('artemis-1', 'overview');
      assert.ok(dlg.querySelector('.tf-info-status-chip.warn'));
      assert.ok(dlg.textContent.includes('Completed'));

      view.closeObjectInfo();
    } finally {
      view?.destroy?.();
      MockElement.prototype.getContext = origGetCtx;
    }
  });
});

test('Stage 4B: Fullscreen Lightbox opens/closes cleanly & cleans up on parent dialog close', async () => {
  await withMockDom({ rootDir: ROOT }, async ({ document }) => {
    const engine = createRelativEngine(loadDataBundleFromDisk());
    const origGetCtx = MockElement.prototype.getContext;
    MockElement.prototype.getContext = function patched(kind, opts) {
      return kind === '2d' ? origGetCtx.call(this, kind, opts) : null;
    };

    const tfEl = document.createElement('section');
    document.body.appendChild(tfEl);
    let view = null;
    try {
      view = mountTimeflowView(tfEl, {
        engine,
        inspector: { openScienceResult() {}, makeBadgeButton: () => document.createElement('button') },
        toast() {},
        exportDialog: { async exportFile() {}, open() {} },
      });
      view.onShow();
      view.openObjectInfo('jwst', 'overview');
      const dlg = document.getElementById('tf-info-dialog');
      dlg.querySelector('#tf-info-media-zoom-btn').click();

      const lb = document.getElementById('tf-media-lightbox');
      assert.ok(lb, 'Fullscreen lightbox dialog created');
      assert.ok(lb.querySelector('.tf-lightbox-img').getAttribute('src').includes('jwst-hero.webp'));
      assert.ok(lb.textContent.includes('U.S. Public Domain'));
      assert.ok(lb.textContent.includes('960 × 838 px'));

      lb.querySelector('#tf-lightbox-close-btn').click();
      assert.equal(document.getElementById('tf-media-lightbox'), null, 'Close button removes lightbox');

      // Closing parent dialog while lightbox is open cleans up lightbox too
      dlg.querySelector('#tf-info-media-zoom-btn').click();
      assert.ok(document.getElementById('tf-media-lightbox'));
      view.closeObjectInfo();
      assert.equal(document.getElementById('tf-media-lightbox'), null);
    } finally {
      view?.destroy?.();
      MockElement.prototype.getContext = origGetCtx;
    }
  });
});

test('Stage 4C: Reusable createObjectInfoModal serves Observatory deep-space entries & offline purity', async () => {
  await withMockDom({ rootDir: ROOT }, async ({ document }) => {
    const engine = createRelativEngine(loadDataBundleFromDisk());
    const explored = [];
    const modal = createObjectInfoModal({
      hostDocument: document,
      assetRegistry: engine.assetRegistry,
      celestialIndex: engine.celestialIndex,
      onExplore: (ws, rec) => explored.push({ ws, id: rec.id }),
    });
    try {
      assert.equal(modal.open('andromeda-m31'), true);
      const dlg = modal.getElement();
      assert.equal(dlg.querySelector('.rm-media-frame').getAttribute('data-media-kind'), 'FALSE_COLOR_DATA');
      assert.ok(dlg.querySelector('.rm-media-img').getAttribute('src').includes('andromeda-m31-hero.webp'));

      assert.equal(modal.open('sirius-a'), true);
      assert.equal(dlg.querySelector('.rm-media-frame').getAttribute('data-media-fallback'), '1');
      assert.ok(dlg.textContent.includes('A1V'));
      const sbBtn = dlg.querySelector('[data-objcard-jump="sirius-b"]');
      assert.ok(sbBtn, 'Sirius A links to companion Sirius B');
      sbBtn.click();
      assert.equal(modal.getActiveObjectId(), 'sirius-b');

      dlg.querySelector('[data-objcard-ws="observatory"]').click();
      assert.deepEqual(explored, [{ ws: 'observatory', id: 'sirius-b' }]);
      assert.equal(modal.isOpen(), false);
    } finally {
      modal?.destroy?.();
    }
  });

  // Zero external URLs in modified UI & CSS files
  for (const rel of ['ui/timeflow-info-dialog.js', 'ui/media-card.js', 'css/layout.css']) {
    const txt = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    assert.equal(/https?:\/\//i.test(txt), false, `Found external URL in ${rel}`);
  }
});
