import test from 'node:test';
import assert from 'node:assert/strict';

import { loadDataBundleFromDisk } from '../core/data-node.js';
import { createRelativEngine } from '../core/engine.js';
import { getPlanetMoonSystemData } from '../ui/moon-system-explorer.js';
import { createToastController } from '../ui/badges.js';
import { mountTimeflowView } from '../ui/timeflow-view.js';
import { withMockDom, MockElement } from './helpers/mock-dom.mjs';

function makeFixedMemStorage() {
  const m = new Map();
  return { get: (k) => (m.has(k) ? m.get(k) : null), set: (k, v) => m.set(k, String(v)) };
}

test('Stage 5.3-3: Ephemeris propagates Earth, Mars, Jupiter, Saturn & Neptune moons accurately (40 bodies)', () => {
  const bundle = loadDataBundleFromDisk();
  const engine = createRelativEngine(bundle);
  const catalog = engine.ephemeris.listBodies();
  assert.equal(catalog.length, 40);

  const ep = engine.time.createSplitEpoch(2451545.0);
  const snap = engine.ephemeris.getAllStatesAtEpoch(ep).value;
  assert.equal(snap.bodyCount, 40);

  const expectedCounts = {
    earth: ['moon'],
    mars: ['phobos', 'deimos'],
    jupiter: ['io', 'europa', 'ganymede', 'callisto'],
    saturn: ['enceladus', 'rhea', 'titan', 'iapetus'],
    neptune: ['triton'],
  };

  for (const [planetId, moonIds] of Object.entries(expectedCounts)) {
    const sys = getPlanetMoonSystemData(planetId, catalog, snap);
    assert.equal(sys.hasData, true);
    assert.deepEqual(
      sys.moons.map((m) => m.id).sort(),
      [...moonIds].sort(),
      `Expected exact moon set for ${planetId}`,
    );
    for (const m of sys.moons) {
      assert.ok(m.liveDist_km > 0 && Number.isFinite(m.liveDist_km), `Finite parent separation for ${m.id}`);
      assert.ok(m.period_days > 0, `Positive orbital period for ${m.id}`);
      assert.ok(m.radius_km > 0, `Positive radius for ${m.id}`);
      if (m.a_km && m.eccentricity !== null) {
        const tol = m.a_km * (m.eccentricity + 0.05);
        assert.ok(
          Math.abs(m.liveDist_km - m.a_km) <= tol,
          `${m.id} live distance ${m.liveDist_km.toFixed(0)} km should match a=${m.a_km} km`,
        );
      }
      if (['phobos', 'deimos', 'rhea', 'iapetus'].includes(m.id)) {
        assert.equal(m.hasPhotoTexture, false, `${m.id} must honestly report Procedural fallback (no photo map)`);
      }
    }
  }

  // Honest missing-data handling for Venus (zero bundled moons)
  const venusSys = getPlanetMoonSystemData('venus', catalog, snap);
  assert.equal(venusSys.hasData, false);
  assert.equal(venusSys.moons.length, 0);
});

test('Stage 5.3-3: Mounted Moon System Explorer enters Mars/Saturn, travels to Phobos/Titan & returns to parent', async () => {
  await withMockDom({}, async ({ document: doc }) => {
    const bundle = loadDataBundleFromDisk();
    const engine = createRelativEngine(bundle);
    const root = new MockElement('div');
    doc.body.appendChild(root);

    const toast = createToastController(new MockElement('div'));
    const view = mountTimeflowView(root, { engine, inspector: { makeBadgeButton: () => new MockElement('button'), openScienceResult() {} }, toast, storageAdapter: makeFixedMemStorage() });
    view.onShow();

    const moonPanel = root.querySelector('#tf-moon-explorer-panel');
    assert.ok(moonPanel, 'Moon System Explorer panel must mount');

    // Open Mars system via quick chip
    const marsChip = moonPanel.querySelector('[data-moonsys="mars"]');
    assert.ok(marsChip, 'Mars moon system chip must exist');
    marsChip.click();
    assert.equal(view.getMoonExplorer().getActivePlanetId(), 'mars');
    assert.equal(view.getMoonExplorer().isOpen(), true);
    assert.ok(moonPanel.querySelector('[data-mooncard="phobos"]'), 'Phobos card rendered');
    assert.ok(moonPanel.querySelector('[data-mooncard="deimos"]'), 'Deimos card rendered');

    // Launch continuous travel to Phobos
    moonPanel.querySelector('[data-moonact="travel"][data-moonid="phobos"]').click();
    assert.equal(view.getNavigationState().isTraveling, true);
    assert.equal(view.getNavigationState().targetId, 'phobos');

    // Drive a step then return to parent Mars via explorer button
    view.stepExploration(0.05);
    const returnBtn = moonPanel.querySelector('#tf-moon-return-parent');
    assert.ok(returnBtn, 'Return to Mars button appears when inspecting a Martian moon');
    returnBtn.click();
    assert.equal(view.getRenderer().camera.state.focusId, 'mars');

    // Check Saturn includes Rhea, Titan, Enceladus & Iapetus
    moonPanel.querySelector('[data-moonsys="saturn"]').click();
    for (const id of ['enceladus', 'rhea', 'titan', 'iapetus']) {
      assert.ok(moonPanel.querySelector(`[data-mooncard="${id}"]`), `Saturn moon card ${id} rendered`);
    }

    // Check empty-moon planet honesty (Venus) via catalog selection sync
    const bodySel = root.querySelector('#tf-body-select');
    bodySel.value = 'venus';
    bodySel.dispatchEvent({ type: 'change' });
    assert.match(moonPanel.textContent, /No Bundled Moons/i);

    view.destroy();
  });
});
