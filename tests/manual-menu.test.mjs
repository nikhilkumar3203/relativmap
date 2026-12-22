import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WORKSPACES } from '../core/bus.js';
import {
  MANUAL_CHAPTERS,
  MANUAL_MISCONCEPTIONS,
  MANUAL_REPRESENTATIONS,
  MANUAL_VERSION,
} from '../ui/manual-content.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

test('MANUAL_CHAPTERS schema is valid and covers all 5 workspaces plus Start, Tiers, and Offline', () => {
  assert.match(MANUAL_VERSION, /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/);
  assert.ok(MANUAL_CHAPTERS.length >= 8);

  const ids = new Set();
  for (const ch of MANUAL_CHAPTERS) {
    assert.ok(ch.id && !ids.has(ch.id), `Duplicate or missing chapter id: ${ch.id}`);
    ids.add(ch.id);
    assert.ok(ch.label.trim().length > 0);
    assert.ok(ch.title.trim().length > 0);
    assert.ok(Array.isArray(ch.guidePoints) && ch.guidePoints.length >= 1, `${ch.id} needs inline guidePoints`);
    if (ch.workspace !== null) {
      assert.ok(WORKSPACES.includes(ch.workspace), `Invalid workspace jump target: ${ch.workspace}`);
    }
    if (!ch.showLiveTiers) {
      assert.ok(Array.isArray(ch.sections) && ch.sections.length >= 1, `${ch.id} needs sections`);
      for (const sec of ch.sections) {
        assert.ok(sec.heading.trim().length > 0);
        assert.ok(Array.isArray(sec.items) && sec.items.length >= 1);
        for (const it of sec.items) {
          assert.ok(it.term.trim().length > 0);
          assert.ok(it.detail.trim().length > 0);
        }
      }
    }
  }

  for (const req of ['start', ...WORKSPACES, 'tiers', 'offline']) {
    assert.ok(ids.has(req), `Missing required manual chapter: ${req}`);
  }
  assert.equal(MANUAL_REPRESENTATIONS.length, 4);
  assert.ok(MANUAL_MISCONCEPTIONS.length >= 4);
});

test('User Manual documents every major RelativMap feature and caveat', () => {
  const fullText = JSON.stringify({ MANUAL_CHAPTERS, MANUAL_REPRESENTATIONS, MANUAL_MISCONCEPTIONS });
  const requiredTerms = [
    'Tissot',
    '50m',
    'GPS',
    'Geoid',
    'Terrell',
    'Rapidity',
    'Flamm',
    'Hafele',
    'Muon',
    'Lensing',
    'Eclipse 1919',
    'Beloborodov',
    'Brachistochrone',
    '1080×1920',
    'Minkowski',
    'Shapiro',
    'Moon',
    'IndexedDB',
    'Home',
    'MEASUREMENT',
    'OPTICAL',
    'HYPOTHETICAL',
  ];
  for (const term of requiredTerms) {
    assert.ok(fullText.includes(term), `Manual missing documentation for: ${term}`);
  }
});

test('index.html and sw.js wire up User Manual menu and precache all manual assets', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(html.includes('id="manual-open-btn"'), 'Topbar manual trigger button missing');
  assert.ok(html.includes('id="manual-dialog"'), 'Manual dialog missing');
  assert.ok(html.includes('id="manual-search"'), 'Manual search input missing');
  assert.ok(html.includes('id="manual-nav"'), 'Manual chapter nav missing');

  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  assert.ok(sw.includes("'./ui/manual-content.js'"), 'sw.js missing manual-content.js');
  assert.ok(sw.includes("'./ui/manual-view.js'"), 'sw.js missing manual-view.js');
  assert.match(sw, /const CACHE_VERSION = 'relativmap-v\d+\.\d+\.\d+-[a-z0-9-]+';/, 'sw.js CACHE_VERSION invalid');
});
