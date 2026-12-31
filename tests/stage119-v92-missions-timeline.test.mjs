import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import { loadDataBundleFromDisk } from '../core/data-node.js';
import { createRelativEngine } from '../core/engine.js';
import {
  DISCOVERY_TIMELINE_MILESTONES,
  buildSpacecraftMissionCards,
  filterSpacecraftMissions,
  buildSmallBodyCards,
  filterSmallBodies,
  filterTimelineMilestones,
} from '../core/physics/timeflow-missions.js';
import { DISCOVERY_TABS } from '../ui/timeflow-discovery-dialog.js';
import { mountTimeflowView } from '../ui/timeflow-view.js';
import { withMockDom, MockElement } from './helpers/mock-dom.mjs';

const ROOT_DIR = join(dirname(fileURLToPath(import.meta.url)), '..');

test('Stage 10 pure mission/small-body/timeline engine: counts, honesty guards, chronology & offline purity', () => {
  const bundle = loadDataBundleFromDisk();
  const engine = createRelativEngine(bundle);
  const bodies = engine.ephemeris.listBodies();
  const bodyIds = new Set(bodies.map((b) => b.id));
  const profilesMap = engine.timeflowProfiles.getProfilesMap();

  // 1. Spacecraft mission cards (10 total: 8 active, 2 historical retired/completed)
  const missions = buildSpacecraftMissionCards(bodies, profilesMap);
  assert.equal(missions.length, 10);
  const active = filterSpacecraftMissions(missions, { statusFilter: 'active' });
  const historical = filterSpacecraftMissions(missions, { statusFilter: 'historical' });
  assert.equal(active.length, 8);
  assert.equal(historical.length, 2);
  assert.deepEqual(
    historical.map((m) => m.id).sort(),
    ['artemis-1', 'cassini'],
    'Cassini and Artemis I must be flagged historical/retired',
  );
  assert.ok(filterSpacecraftMissions(missions, { regimeFilter: 'interstellar' }).length === 3);
  assert.ok(filterSpacecraftMissions(missions, { query: 'osiris' }).length === 0);
  assert.ok(filterSpacecraftMissions(missions, { query: 'jwst' }).length === 1);

  // 2. Small-body cards (8 asteroids + 5 comets = 13; unmeasured masses stay null)
  const smallBodies = buildSmallBodyCards(bodies, profilesMap);
  assert.equal(smallBodies.length, 13);
  assert.equal(filterSmallBodies(smallBodies, { kindFilter: 'asteroid' }).length, 8);
  assert.equal(filterSmallBodies(smallBodies, { kindFilter: 'comet' }).length, 5);
  const interstellar = filterSmallBodies(smallBodies, { kindFilter: 'interstellar' });
  assert.deepEqual(interstellar.map((s) => s.id), ['oumuamua']);
  assert.equal(smallBodies.find((s) => s.id === 'hale-bopp').mass_kg, null);
  assert.equal(smallBodies.find((s) => s.id === 'oumuamua').mass_kg, null);
  assert.equal(smallBodies.find((s) => s.id === 'neowise').mass_kg, null);

  // 3. Discovery timeline strictly chronological 1705 -> 2029 & references valid catalog bodies
  assert.ok(DISCOVERY_TIMELINE_MILESTONES.length >= 25);
  for (let i = 0; i < DISCOVERY_TIMELINE_MILESTONES.length; i += 1) {
    const ms = DISCOVERY_TIMELINE_MILESTONES[i];
    assert.ok(bodyIds.has(ms.bodyId), `Milestone ${ms.id} bodyId "${ms.bodyId}" missing from catalog`);
    if (i > 0) {
      assert.ok(ms.year >= DISCOVERY_TIMELINE_MILESTONES[i - 1].year, `Out-of-order milestone ${ms.id}`);
    }
  }
  assert.equal(filterTimelineMilestones(DISCOVERY_TIMELINE_MILESTONES, { era: 'upcoming' }).length, 1);
  assert.equal(filterTimelineMilestones(DISCOVERY_TIMELINE_MILESTONES, { era: 'upcoming' })[0].bodyId, 'apophis');

  // 4. Discovery tabs include all 6 modes; existing 3 stay intact first
  assert.deepEqual(
    DISCOVERY_TABS.map((t) => t.id),
    ['tours', 'distance', 'whatif', 'missions', 'small-bodies', 'timeline'],
  );

  // 5. Purity & SW precache guards
  const src = readFileSync(join(ROOT_DIR, 'core/physics/timeflow-missions.js'), 'utf8');
  assert.equal(/https?:\/\//i.test(src), false, 'Zero external URLs in timeflow-missions.js');
  for (const banned of ['window.', 'document.', 'navigator.', 'localStorage', 'indexedDB', 'fetch(']) {
    assert.equal(src.includes(banned), false, `Forbidden browser reference "${banned}" in core module`);
  }
  assert.ok(readFileSync(join(ROOT_DIR, 'sw.js'), 'utf8').includes('./core/physics/timeflow-missions.js'));
});

test('Stage 10 UI integration: Spacecraft Missions, Asteroids/Comets & Discovery Timeline tabs work inside TIMEFLOW', async () => {
  await withMockDom({ rootDir: ROOT_DIR }, async ({ document }) => {
    const bundle = loadDataBundleFromDisk();
    const engine = createRelativEngine(bundle);

    const origGetCtx = MockElement.prototype.getContext;
    MockElement.prototype.getContext = function patchedGetContext(kind, opts) {
      if (kind === '2d') return origGetCtx.call(this, kind, opts);
      return null;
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

      // Open Discovery Labs -> Spacecraft Missions tab
      view.openDiscoveryLabs({ tab: 'missions' });
      const dlg = document.getElementById('tf-discovery-dialog');
      assert.ok(dlg);
      assert.equal(view.getDiscoveryState().activeTab, 'missions');
      assert.ok(dlg.querySelector('#tf-missions-list'), 'Missions list renders');
      assert.ok(dlg.querySelector('.tf-mission-toolbar .guide-points'), 'Inline guide-points present above mission filters');
      assert.equal(dlg.querySelectorAll('[data-mission-id]').length, 10);

      // Filter Retired/Done -> Cassini + Artemis I only
      dlg.querySelector('[data-tfms-status="historical"]').click();
      assert.equal(dlg.querySelectorAll('[data-mission-id]').length, 2);
      const cassiniCard = dlg.querySelector('[data-mission-id="cassini"]');
      assert.ok(cassiniCard && cassiniCard.innerHTML.includes('HISTORICAL'));
      assert.ok(cassiniCard.innerHTML.includes('RETIRED 2017-09-15'));

      // Focus Cassini in 3D closes dialog & focuses Saturn/Cassini
      cassiniCard.querySelector('[data-tfdisc-focus="cassini"]').click();
      assert.equal(view.getDiscoveryState().isOpen, false);
      assert.equal(view.getCameraState().focusId, 'cassini');

      // Small Bodies tab: check Bennu photo vs Ryugu fallback + Interstellar filter
      view.openDiscoveryLabs({ tab: 'small-bodies' });
      assert.equal(dlg.querySelectorAll('[data-smallbody-id]').length, 13);
      const ryuguFrame = dlg.querySelector('[data-smallbody-id="ryugu"] .rm-media-frame');
      const bennuFrame = dlg.querySelector('[data-smallbody-id="bennu"] .rm-media-frame');
      assert.equal(ryuguFrame.getAttribute('data-media-fallback'), '1', 'Ryugu uses honest ILLUSTRATION fallback');
      assert.ok(bennuFrame.getAttribute('data-media-id')?.includes('bennu'), 'Bennu uses bundled NASA image');

      dlg.querySelector('[data-tfsb-filter="interstellar"]').click();
      assert.equal(dlg.querySelectorAll('[data-smallbody-id]').length, 1);
      assert.ok(dlg.querySelector('[data-smallbody-id="oumuamua"]'));

      // Discovery Timeline tab: filter 2029 Flyby -> Jump to Epoch focuses Apophis
      view.openDiscoveryLabs({ tab: 'timeline' });
      assert.ok(dlg.querySelectorAll('[data-milestone-id]').length >= 25);
      dlg.querySelector('[data-tftl-era="upcoming"]').click();
      assert.equal(dlg.querySelectorAll('[data-milestone-id]').length, 1);
      dlg.querySelector('[data-tfdisc-epoch]').click();
      assert.equal(view.getDiscoveryState().isOpen, false);
      assert.equal(view.getCameraState().focusId, 'apophis');
    } finally {
      view?.destroy?.();
      MockElement.prototype.getContext = origGetCtx;
    }
  });
});
