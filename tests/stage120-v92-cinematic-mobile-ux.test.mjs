import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import { createCamera3D } from '../render/camera3d.js';

const ROOT_DIR = join(dirname(fileURLToPath(import.meta.url)), '..');

test('Stage 11 CSS motion tokens, GPU-composited transitions, reduced-motion & mobile safe-area polish', () => {
  const tokens = readFileSync(join(ROOT_DIR, 'css/tokens.css'), 'utf8');
  const layout = readFileSync(join(ROOT_DIR, 'css/layout.css'), 'utf8');

  // 1. Semantic motion tokens & reduced-motion override
  assert.ok(tokens.includes('--motion-scale: 1;'));
  assert.ok(tokens.includes('--ease-out:'));
  assert.ok(tokens.includes('--dur-dialog:'));
  assert.ok(tokens.includes('prefers-reduced-motion: reduce'));
  assert.ok(layout.includes('transition-duration: 0.01ms !important;'));
  assert.ok(layout.includes('animation-duration: 0.01ms !important;'));

  // 2. Smooth GPU-composited dialog & lightbox entry animations
  assert.ok(layout.includes('@keyframes rm-fade-rise'));
  assert.ok(layout.includes('@keyframes rm-fade-in'));
  assert.ok(layout.includes('animation: rm-fade-rise var(--dur-dialog)'));
  assert.ok(layout.includes('.tf-media-lightbox[open]'));

  // 3. Mobile tap targets, safe-area inset & overscroll containment
  assert.ok(layout.includes('.manual-header .btn'));
  assert.ok(layout.includes('calc(14px + env(safe-area-inset-bottom, 0px))'));
  assert.ok(layout.includes('overscroll-behavior: contain;'));
  assert.ok(layout.includes('-webkit-overflow-scrolling: touch;'));
  assert.ok(layout.includes('scroll-snap-type: x proximity;'));
  assert.ok(layout.includes('height: min(94dvh, 880px);'));

  // 4. Stale 40-body copy eliminated across runtime UI, help catalog & manual
  for (const rel of ['ui/timeflow-view.js', 'core/learning/help-catalog-cosmos-ver.js', 'ui/manual-content.js']) {
    const txt = readFileSync(join(ROOT_DIR, rel), 'utf8');
    assert.equal(txt.includes('40-body'), false, `Found stale "40-body" in ${rel}`);
    assert.ok(txt.includes('49-body'), `Expected updated "49-body" in ${rel}`);
  }
});

test('Stage 11 camera smooth glide eases monotonically and instant mode snaps cleanly', () => {
  const cam = createCamera3D({ presetId: 'solar-overview' });
  const startDist = cam.state.distance;

  cam.flyToPreset('earth-moon', { durationMs: 360, nowMs: 1000 });
  cam.stepTransition(1000);
  const d0 = cam.state.distance;
  cam.stepTransition(1180);
  const dMid = cam.state.distance;
  cam.stepTransition(1360);
  const dEnd = cam.state.distance;

  assert.ok(Math.abs(d0 - startDist) < 1e-12, 'Transition starts cleanly at previous pose');
  assert.ok(dMid !== d0 && dMid !== dEnd, 'Mid-flight interpolation progresses smoothly');
  assert.ok(dEnd < dMid && dMid < d0, 'Camera distance eases monotonically into closer target');
  assert.equal(cam.isAnimating(), false, 'Transition clears cleanly upon arrival');

  // Instant jump (used when prefers-reduced-motion is active) completes with zero residual glide
  cam.flyToPreset('solar-overview', { durationMs: 0, nowMs: 2000 });
  assert.equal(cam.isAnimating(), false);
  assert.ok(cam.state.distance > dEnd);
});
