import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

test('Stage 6 UX: Mobile touch targets (>=40px on primary controls), focus-visible ring & reduced-motion support', () => {
  const css = fs.readFileSync(path.join(ROOT, 'css/layout.css'), 'utf8');

  const checkBlock = (selector, minVal) => {
    const idx = css.indexOf(selector);
    assert.ok(idx >= 0, `Missing CSS rule for ${selector}`);
    const block = css.slice(idx, idx + 320);
    const m = block.match(/min-height:\s*(\d+)px/);
    assert.ok(m, `Missing pixel min-height in ${selector}`);
    assert.ok(Number(m[1]) >= minVal, `${selector} min-height ${m[1]}px < ${minVal}px`);
  };

  checkBlock('.manual-trigger-btn {', 40);
  checkBlock('.icon-btn {', 42);
  checkBlock('.pill-btn {', 42);
  checkBlock('.btn-sm {', 40);
  checkBlock('.subtab-btn {', 42);
  checkBlock('.tf-ff-btn {', 40);
  checkBlock('.eq-details summary {', 40);
  checkBlock('.ver-why-drawer summary {', 40);

  assert.ok(css.includes(':focus-visible'), 'Keyboard focus-visible outline must exist');
  assert.ok(css.includes('prefers-reduced-motion'), 'Reduced-motion accessibility rule must be preserved');
  assert.ok(css.includes('body.clean-ui .guide-points'), 'Clean Recording guide-points toggle must be preserved');
});

test('Stage 6 UX: All 8 workspace views include rich inline .guide-points cards above controls', () => {
  const views = [
    'ui/atlas-view.js',
    'ui/velocity-view.js',
    'ui/gravity-view.js',
    'ui/transit-view.js',
    'ui/cosmos-view.js',
    'ui/observatory-view.js',
    'ui/timeflow-view.js',
    'ui/verify-view.js',
  ];
  for (const rel of views) {
    const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    const matches = src.match(/class="guide-points"/g) ?? [];
    assert.ok(matches.length >= 8, `${rel} should expose rich inline .guide-points guidance (found ${matches.length})`);
  }
});
