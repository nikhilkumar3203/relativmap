import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { withMockDom } from './helpers/mock-dom.mjs';
import {
  VIEWPORT_MODES,
  EXPERIMENT_FORMAT_VERSION,
  getTierBadge,
  sanitizeExperimentParams,
  createLayerManager,
  createParameterScheduler,
  createExperimentController,
  createTimelineController,
  compareExperimentScenarios,
  compareMultipleScenarios,
  createExperimentStateManager,
  createSandboxChallengeEngine,
} from '../core/interaction-engine.js';
import { mountAdaptiveWorkspace } from '../ui/adaptive-workspace.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

test('Stage 1 Core Interaction Engine: LayerManager exclusions, prerequisites, opacity, and L1-L5 legends', () => {
  const mgr = createLayerManager([
    {
      id: 'base',
      label: 'WGS84 Ellipsoid',
      tier: 'EXACT_MODEL',
      dataSource: 'IAG/WGS84',
      defaultActive: true,
    },
    {
      id: 'geoid',
      label: 'EGM96 Geoid (deg<=4)',
      tier: 'WEAK_FIELD_APPROX',
      dataSource: 'NASA/NIMA EGM96',
      exclusiveGroup: 'gravity-field',
      opacityAdjustable: true,
      defaultOpacity: 0.75,
    },
    {
      id: 'somigliana',
      label: 'Somigliana Normal Gravity g(phi)',
      tier: 'EXACT_MODEL',
      dataSource: 'Somigliana 1929',
      exclusiveGroup: 'gravity-field',
    },
    {
      id: 'sat-tracks',
      label: 'Orbital Satellite Ground Tracks',
      tier: 'NUMERICAL_SIM',
      dataSource: 'Vallado SGP4 / Kepler',
      requires: ['base'],
      opacityAdjustable: true,
    },
  ]);

  assert.deepEqual(mgr.getActiveIds(), ['base']);
  assert.equal(getTierBadge('EXACT_MODEL'), 'L1 EXACT');
  assert.equal(getTierBadge('EDUCATIONAL_VISUAL'), 'L5 ILLUSTRATIVE');

  // Mutual exclusion in same group + opacity setting
  const res1 = mgr.setActive('geoid', true);
  assert.equal(res1.changed, true);
  assert.equal(mgr.isActive('geoid'), true);
  assert.equal(mgr.getOpacity('geoid'), 0.75);
  assert.equal(mgr.setOpacity('geoid', 0.45), true);
  assert.equal(mgr.getOpacity('geoid'), 0.45);
  // Non-opacity-adjustable layers ignore opacity writes
  assert.equal(mgr.setOpacity('base', 0.2), false);

  const compat = mgr.checkCompatibility('somigliana');
  assert.equal(compat.compatible, false);
  assert.deepEqual(compat.conflicts, ['geoid']);

  const res2 = mgr.setActive('somigliana', true);
  assert.equal(mgr.isActive('somigliana'), true);
  assert.equal(mgr.isActive('geoid'), false);
  assert.deepEqual(res2.deactivated, ['geoid']);
  assert.ok(res2.warnings.length >= 1);

  // Prerequisites auto-activate and cascade off when base removed
  mgr.setActive('base', false);
  mgr.setActive('sat-tracks', true);
  assert.equal(mgr.isActive('base'), true);
  assert.equal(mgr.isActive('sat-tracks'), true);

  const res3 = mgr.setActive('base', false);
  assert.equal(mgr.isActive('base'), false);
  assert.equal(mgr.isActive('sat-tracks'), false);
  assert.ok(res3.deactivated.includes('sat-tracks'));

  // Legend & snapshot restore (including opacity and legacy array snapshots)
  const legend = mgr.getLegend();
  assert.equal(legend.length, 4);
  assert.equal(legend[1].badge, 'L3 WEAK-FIELD');
  assert.equal(legend[1].opacityAdjustable, true);

  mgr.setActive('geoid', true);
  mgr.setOpacity('geoid', 0.6);
  const snap = mgr.serialize();
  mgr.setActive('somigliana', true);
  mgr.restore(snap);
  assert.equal(mgr.isActive('geoid'), true);
  assert.equal(mgr.getOpacity('geoid'), 0.6);
  mgr.restore(['base']);
  assert.deepEqual(mgr.getActiveIds(), ['base']);
});

test('Stage 1 Core Interaction Engine: ParameterScheduler decouples visual ticks from debounced heavy physics', () => {
  let visuals = 0;
  let computes = 0;
  let lastComputed = null;
  let queuedTimer = null;

  const sched = createParameterScheduler({
    debounceMs: 60,
    onVisualUpdate: () => {
      visuals += 1;
    },
    onCompute: (p) => {
      computes += 1;
      lastComputed = p;
    },
    scheduleTimeout: (fn) => {
      queuedTimer = fn;
      return 1;
    },
    cancelTimeout: () => {
      queuedTimer = null;
    },
    scheduleFrame: null,
    cancelFrame: null,
  });

  sched.schedule({ altitudeKm: 100 });
  sched.schedule({ altitudeKm: 200 });
  sched.schedule({ altitudeKm: 400 });

  assert.equal(visuals, 3);
  assert.equal(computes, 0);
  assert.equal(typeof queuedTimer, 'function');

  queuedTimer();
  assert.equal(computes, 1);
  assert.deepEqual(lastComputed, { altitudeKm: 400 });

  sched.schedule({ altitudeKm: 800 });
  sched.flush();
  assert.equal(computes, 2);
  assert.deepEqual(lastComputed, { altitudeKm: 800 });

  sched.destroy();
  sched.schedule({ altitudeKm: 900 });
  assert.equal(sched.getStats().destroyed, true);
  assert.equal(computes, 2);
});

test('Stage 1 Core Interaction Engine: ExperimentController, TimelineController, Comparison, State & Challenges', () => {
  let savedCount = 0;
  const ctrl = createExperimentController({
    initialTime: 0,
    minTime: 0,
    maxTime: 10,
    stepSize: 2,
    initialSpeed: 1,
    onSave: () => {
      savedCount += 1;
    },
  });

  assert.equal(ctrl.getState().status, 'idle');
  ctrl.start();
  assert.equal(ctrl.getState().status, 'running');
  ctrl.advanceRealTime(1500);
  assert.equal(ctrl.getState().simTime, 3);
  assert.equal(ctrl.getState().realElapsedMs, 1500);
  ctrl.pause();
  ctrl.setSpeed(5);
  ctrl.stepForward(1);
  assert.equal(ctrl.getState().simTime, 5);
  ctrl.stepBackward(1);
  assert.equal(ctrl.getState().simTime, 3);
  ctrl.replay();
  assert.equal(ctrl.getState().simTime, 0);
  assert.equal(ctrl.getState().status, 'running');
  const savedSnap = ctrl.saveScenario({ tag: 'test' });
  assert.equal(savedSnap.formatVersion, EXPERIMENT_FORMAT_VERSION);
  assert.equal(savedCount, 1);
  ctrl.reset();
  assert.equal(ctrl.getState().status, 'idle');
  assert.equal(ctrl.getState().simTime, 0);

  // Timeline separation of sim time & real elapsed time
  const tl = createTimelineController({ min: 0, max: 24, step: 1, initial: 12, unit: 'h' });
  tl.stepForward(2);
  assert.equal(tl.getState().value, 14);
  assert.equal(tl.getState().label, '14 h');
  tl.play();
  tl.tick(2, 1);
  assert.equal(tl.getState().simTime, 16);
  assert.equal(tl.getState().realElapsedMs, 2000);

  // Two-scenario and multi-scenario comparisons
  const diff = compareExperimentScenarios(
    { label: 'Sea Level', params: { alt: 0 }, metrics: { rate: { value: 10, unit: 'ns/d', label: 'Rate' } } },
    { label: 'Everest', params: { alt: 8848.86 }, metrics: { rate: { value: 92, unit: 'ns/d', label: 'Rate' } } },
  );
  assert.equal(diff.metrics[0].delta, 82);
  assert.equal(diff.paramDiffs[0].numericDelta, 8848.86);

  const multi = compareMultipleScenarios([
    { label: 'A', metrics: { gamma: { value: 1, unit: '' } } },
    { label: 'B', metrics: { gamma: { value: 2, unit: '' } } },
    { label: 'C', metrics: { gamma: { value: 5, unit: '' } } },
  ]);
  assert.equal(multi.labels.length, 3);
  assert.equal(multi.rows[0].values[2].deltaFromBase, 4);

  // Versioned state manager + oversized typed-array sanitization + v0 migration
  const clean = sanitizeExperimentParams({
    alt: 8848,
    hugeFloatArray: new Float64Array(1024),
    okArr: [1, 2, 3],
    cb: () => 42,
  });
  assert.equal('hugeFloatArray' in clean, false);
  assert.equal('cb' in clean, false);
  assert.deepEqual(clean.okArr, [1, 2, 3]);

  const mgr = createExperimentStateManager({
    workspace: 'atlas',
    presets: [{ id: 'sea', label: 'Sea Level', params: { alt: 0 }, tier: 'EXACT_MODEL' }],
  });
  const migrated = mgr.loadConfig({ name: 'Legacy V0', state: { alt: 1200 } });
  assert.equal(migrated.formatVersion, EXPERIMENT_FORMAT_VERSION);
  assert.equal(migrated.label, 'Legacy V0');
  assert.equal(migrated.params.alt, 1200);

  mgr.captureComparison('A', 'Low', { params: { alt: 0 }, metrics: { shift: { value: 0, unit: 'ns/d' } } });
  mgr.captureComparison('B', 'High', { params: { alt: 8849 }, metrics: { shift: { value: 84, unit: 'ns/d' } } });
  assert.equal(mgr.getComparison().diff.metrics[0].delta, 84);

  // Challenge engine (predict-first without arcade scoring)
  const ch = createSandboxChallengeEngine([
    {
      id: 'clock-alt',
      title: 'Altitude Clock',
      prompt: 'Higher clock ticks faster or slower?',
      hypotheses: [{ id: 'faster', label: 'Faster' }],
      tier: 'WEAK_FIELD_APPROX',
      evaluate: (pred, actual) => ({
        matched: pred === 'faster' && actual.deltaNs > 0,
        summary: 'Gravitational blueshift makes higher clocks tick faster.',
      }),
    },
  ]);
  ch.submitPrediction('faster');
  const res = ch.evaluate({ deltaNs: 84 });
  assert.equal(res.matched, true);
});

test('Stage 1 Adaptive Workspace UI mounts scroll-safe sticky dock, drawers, opacity slider & cleanup in MockDOM', async () => {
  await withMockDom({ rootDir: ROOT }, async ({ document }) => {
    const panel = document.createElement('section');
    panel.className = 'workspace-panel active';
    const subtabs = document.createElement('div');
    subtabs.className = 'subtab-row';
    const vp = document.createElement('div');
    vp.className = 'canvas-stage';
    const ctrl = document.createElement('div');
    ctrl.innerHTML = '<div class="card">Controls Card</div>';

    const layers = createLayerManager([
      {
        id: 'egm96',
        label: 'EGM96 Geoid',
        tier: 'WEAK_FIELD_APPROX',
        dataSource: 'NASA/NIMA deg<=4',
        defaultActive: true,
        opacityAdjustable: true,
        defaultOpacity: 0.7,
      },
      {
        id: 'somigliana',
        label: 'Somigliana g(phi)',
        tier: 'EXACT_MODEL',
        exclusiveGroup: 'field',
        defaultActive: false,
      },
    ]);
    const exp = createExperimentStateManager({
      workspace: 'atlas',
      presets: [{ id: 'p1', label: 'Preset 1', params: { alt: 400 } }],
    });
    const tl = createTimelineController({ min: 0, max: 24, step: 1, initial: 6, unit: 'UTC' });

    let modeLog = [];
    const ui = mountAdaptiveWorkspace(panel, {
      workspace: 'atlas',
      title: 'Atlas',
      viewportEl: vp,
      controlsEl: ctrl,
      subtabsEl: subtabs,
      layerManager: layers,
      experimentManager: exp,
      timelineController: tl,
      onModeChange: (m) => modeLog.push(m),
      onCaptureScenario: (slot) => ({ label: `Capture ${slot}`, params: { x: 1 }, metrics: { m: { value: slot === 'A' ? 10 : 25, unit: 'ns/d' } } }),
    });

    assert.ok(panel.classList.contains('rm-has-adaptive'));
    assert.ok(ui.shell.classList.contains('rm-mode-normal'));
    assert.equal(ui.stageSlot.contains(vp), true);
    assert.equal(ui.controlsBody.contains(ctrl), true);
    assert.equal(ui.dock.querySelector('.rm-drawer-host').style.display, 'none');

    // Switch modes including Scroll (unpinned) & Fullscreen (delegated to dock matching mock-dom)
    const unpinBtn = ui.dock.querySelector('[data-vmode="unpinned"]');
    ui.dock.dispatchEvent({ type: 'click', target: unpinBtn });
    assert.equal(ui.getMode(), VIEWPORT_MODES.UNPINNED);
    assert.equal(panel.classList.contains('rm-unpinned'), true);
    assert.deepEqual(modeLog, ['unpinned']);

    ui.setMode(VIEWPORT_MODES.COMPACT);
    assert.equal(panel.classList.contains('rm-unpinned'), false);
    assert.ok(ui.shell.classList.contains('rm-mode-compact'));

    // Collapse / Expand controls sheet
    assert.equal(ui.toggleControls(), true);
    assert.equal(ui.controlsBody.style.display, 'none');
    assert.equal(ui.toggleControls(), false);
    assert.equal(ui.controlsBody.style.display, '');

    // Layers drawer + opacity slider sync
    ui.dock.dispatchEvent({ type: 'click', target: ui.dock.querySelector('[data-tb="layers"]') });
    assert.equal(ui.dock.querySelector('.rm-drawer-host').style.display, '');
    const opSlider = ui.dock.querySelector('[data-layer-opacity="egm96"]');
    assert.ok(opSlider);
    opSlider.value = '0.35';
    ui.dock.dispatchEvent({ type: 'input', target: opSlider });
    assert.equal(layers.getOpacity('egm96'), 0.35);

    // Insight drawer renders WHY, assumptions & uncertainty
    ui.setInsight({
      title: 'Clock Rate',
      tier: 'WEAK_FIELD_APPROX',
      equation: 'df/f = g*dH/c^2',
      metrics: [{ label: 'Offset', value: '+84.2', unit: 'ns/d' }],
      assumptions: 'Weak field |dPhi|/c^2 << 1',
      uncertainty: '~0.1%',
      why: 'Higher altitude sits at higher gravitational potential.',
    });
    ui.dock.dispatchEvent({ type: 'click', target: ui.dock.querySelector('[data-tb="insight"]') });
    const insightTxt = ui.dock.querySelector('[data-drawer="insight"]').textContent;
    assert.ok(insightTxt.includes('df/f = g*dH/c^2'));
    assert.ok(insightTxt.includes('Assumptions:'));
    assert.ok(insightTxt.includes('WHY:'));

    // Compare A vs B capture flow
    ui.dock.dispatchEvent({ type: 'click', target: ui.dock.querySelector('[data-tb="compare"]') });
    ui.dock.dispatchEvent({ type: 'click', target: ui.dock.querySelector('[data-compare-capture="A"]') });
    ui.dock.dispatchEvent({ type: 'click', target: ui.dock.querySelector('[data-compare-capture="B"]') });
    const compareTxt = ui.dock.querySelector('[data-drawer="compare"]').textContent;
    assert.ok(compareTxt.includes('10'));
    assert.ok(compareTxt.includes('25'));
    assert.ok(compareTxt.includes('+15'));

    // Presets apply & Save Current
    ui.dock.dispatchEvent({ type: 'click', target: ui.dock.querySelector('[data-tb="presets"]') });
    ui.dock.dispatchEvent({ type: 'click', target: ui.dock.querySelector('[data-save-current]') });
    assert.equal(exp.listSaved().length, 1);

    // Clean teardown
    ui.destroy();
    assert.equal(panel.classList.contains('rm-has-adaptive'), false);
  });
});

test('Stage 1 CSS Scroll-Safety Guarantee & sw.js precache parity', () => {
  const css = fs.readFileSync(path.join(ROOT, 'css/layout.css'), 'utf8');

  // Verify `.workspace-panel.rm-has-adaptive` does NOT trap touch scrolling with `overflow: hidden`
  const panelRuleIdx = css.indexOf('.workspace-panel.rm-has-adaptive {');
  assert.ok(panelRuleIdx >= 0, 'Missing .workspace-panel.rm-has-adaptive rule');
  const panelRuleEnd = css.indexOf('}', panelRuleIdx);
  const panelRule = css.slice(panelRuleIdx, panelRuleEnd + 1);
  assert.equal(/overflow\s*:\s*hidden/.test(panelRule), false, '.workspace-panel.rm-has-adaptive MUST NEVER use overflow: hidden');
  assert.equal(/(?:^|[;\s{])height\s*:\s*100%/.test(panelRule), false, '.workspace-panel.rm-has-adaptive MUST NOT lock height: 100%');

  const dockIdx = css.indexOf('.rm-viewport-dock {');
  assert.ok(dockIdx >= 0);
  const dockRule = css.slice(dockIdx, dockIdx + 280);
  assert.ok(/position\s*:\s*sticky/.test(dockRule), '.rm-viewport-dock should use scroll-safe position: sticky');

  // Toolbar touch targets >= 40px & single-row horizontal scroll strip
  const tbIdx = css.indexOf('.rm-viewport-toolbar {');
  assert.ok(tbIdx >= 0);
  assert.ok(/flex-wrap\s*:\s*nowrap/.test(css.slice(tbIdx, tbIdx + 260)));

  const btnIdx = css.indexOf('.rm-tb-btn,');
  assert.ok(btnIdx >= 0);
  assert.ok(/min-height\s*:\s*40px/.test(css.slice(btnIdx, btnIdx + 260)));

  // sw.js precache checks
  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  assert.ok(sw.includes("'./core/interaction-engine.js'"));
  assert.ok(sw.includes("'./ui/adaptive-workspace.js'"));
});
