/**
 * RelativMap Offline-First Service Worker (cache-first, zero external requests).
 * Bump CACHE_VERSION whenever static files change so clients update cleanly.
 */

const CACHE_VERSION = 'relativmap-v9.2.0-release';

const PRECACHE_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './TEXTURE_ATTRIBUTION.md',
  './ATLAS_DATA_ATTRIBUTION.md',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './css/tokens.css',
  './css/layout.css',
  './vendor/d3-array.min.js',
  './vendor/d3-geo.min.js',
  './vendor/topojson-client.min.js',
  './data/constants.json',
  './data/gazetteer.json',
  './data/benchmarks.json',
  './data/cosmic-bodies.json',
  './data/cosmology-presets.json',
  './data/observatory-catalog.json',
  './data/timeflow-catalog.json',
  './data/timeflow-profiles.json',
  './data/assets-manifest.json',
  './data/countries-110m.json',
  './data/textures/manifest.json',
  './data/textures/sun.webp',
  './data/textures/mercury.webp',
  './data/textures/venus.webp',
  './data/textures/venus-radar.webp',
  './data/textures/earth.webp',
  './data/textures/earth-clouds.webp',
  './data/textures/earth-night.webp',
  './data/textures/moon.webp',
  './data/textures/mars.webp',
  './data/textures/jupiter.webp',
  './data/textures/saturn.webp',
  './data/textures/saturn-ring.webp',
  './data/textures/uranus.webp',
  './data/textures/neptune.webp',
  './data/textures/io.webp',
  './data/textures/europa.webp',
  './data/textures/ganymede.webp',
  './data/textures/callisto.webp',
  './data/textures/titan.webp',
  './data/textures/pluto.webp',
  './data/textures/ceres.webp',
  './core/errors.js',
  './core/provenance.js',
  './core/accuracy.js',
  './core/units.js',
  './core/bus.js',
  './core/interaction-engine.js',
  './core/gravity-handoff.js',
  './core/velocity-handoff.js',
  './core/observatory-handoff.js',
  './core/cosmos-handoff.js',
  './core/transit-handoff.js',
  './core/gazetteer.js',
  './core/benchmarks.js',
  './core/engine.js',
  './core/physics/sr.js',
  './core/physics/gr.js',
  './core/physics/journeys.js',
  './core/physics/terrell.js',
  './core/physics/lensing.js',
  './core/physics/orbits.js',
  './core/physics/cosmology.js',
  './core/physics/astrophysics.js',
  './core/time/timescale.js',
  './core/time/live-clock.js',
  './core/physics/frames.js',
  './core/physics/kepler.js',
  './core/physics/sgp4.js',
  './core/physics/ephemeris.js',
  './core/physics/trails.js',
  './core/physics/nbody.js',
  './core/physics/timeflow-analysis.js',
  './core/physics/timeflow-profiles.js',
  './core/physics/cosmic-scale-ladder.js',
  './core/physics/timeflow-discovery.js',
  './core/physics/timeflow-missions.js',
  './core/physics/challenges.js',
  './core/physics/formulas.js',
  './core/workspace-backup.js',
  './core/diagnostics.js',
  './core/geo/geodesics.js',
  './core/geo/atlas-gazetteer-db.js',
  './core/geo/adaptive-labels.js',
  './core/geo/atlas-challenges.js',
  './core/sandbox-challenges.js',
  './core/learning/learning-preferences.js',
  './core/learning/help-catalog-earth-rel.js',
  './core/learning/help-catalog-cosmos-ver.js',
  './core/learning/help-catalog.js',
  './core/learning/discovery-catalog.js',
  './core/learning/tutorial-specs.js',
  './core/learning/help-registry.js',
  './core/assets/asset-registry.js',
  './core/celestial-index.js',
  './core/atlas-handoff.js',
  './core/verify-handoff.js',
  './core/verify/units.js',
  './core/verify/validator.js',
  './render/projections.js',
  './render/globe-canvas.js',
  './render/atlas-webgl.js',
  './render/geodesy-canvas.js',
  './render/verify-canvas.js',
  './render/velocity-canvas.js',
  './render/light-clock-canvas.js',
  './render/doppler-canvas.js',
  './render/collision-canvas.js',
  './render/boost-canvas.js',
  './render/andromeda-canvas.js',
  './render/terrell-canvas.js',
  './render/spacetime-canvas.js',
  './render/gravity-clocks-canvas.js',
  './render/muon-canvas.js',
  './render/minkowski-canvas.js',
  './render/solar-canvas.js',
  './render/voyage-canvas.js',
  './render/optics-canvas.js',
  './render/cosmos-canvas.js',
  './render/observatory-canvas.js',
  './render/exo-detection-canvas.js',
  './render/camera3d.js',
  './render/starfield.js',
  './render/texture-manager.js',
  './render/timeflow-webgl.js',
  './render/visual-engine.js',
  './render/timeflow-canvas.js',
  './render/exploration-camera.js',
  './render/exploration-navigation.js',
  './render/tutorial-canvas.js',
  './render/card-exporter.js',
  './ui/badges.js',
  './ui/media-card.js',
  './ui/adaptive-workspace.js',
  './ui/help-ui.js',
  './ui/tutorial-engine.js',
  './ui/discover-view.js',
  './ui/workspace-learning-wiring.js',
  './ui/export-helper.js',
  './ui/storage-idb.js',
  './ui/atlas-export.js',
  './ui/atlas-view.js',
  './ui/velocity-view.js',
  './ui/velocity-export.js',
  './ui/gravity-export.js',
  './ui/gravity-view.js',
  './ui/transit-view.js',
  './ui/cosmos-export.js',
  './ui/transit-export.js',
  './ui/cosmos-view.js',
  './ui/observatory-export.js',
  './ui/observatory-view.js',
  './ui/timeflow-context-menu.js',
  './ui/timeflow-info-dialog.js',
  './ui/timeflow-compare-dialog.js',
  './ui/timeflow-explorer.js',
  './ui/timeflow-discovery-dialog.js',
  './ui/exploration-controls.js',
  './ui/exploration-hud.js',
  './ui/moon-system-explorer.js',
  './ui/timeflow-view.js',
  './ui/verify-export.js',
  './ui/verify-view.js',
  './ui/manual-content.js',
  './ui/manual-view.js',
  './workers/timeflow-worker.js',
  './ui/app.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_VERSION).then((cache) => cache.addAll(PRECACHE_ASSETS)).then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_VERSION && k !== `${CACHE_VERSION}-media`).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Bundled large media (data/media/, lazy textures, countries-50m.json) caches lazily on first read
  // so initial PWA install stays compact and fast while APK assets ship locally on disk.
  const isLazyMedia =
    url.pathname.includes('/data/media/') ||
    url.pathname.includes('/data/textures/') ||
    url.pathname.endsWith('/data/countries-50m.json') ||
    url.pathname.endsWith('/data/atlas-countries.json') ||
    url.pathname.endsWith('/data/atlas-cities.json') ||
    url.pathname.endsWith('/data/atlas-jharkhand.json');
  const cacheName = isLazyMedia ? `${CACHE_VERSION}-media` : CACHE_VERSION;

  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached;
      return caches.match(request, { ignoreSearch: true }).then((altCached) => {
        if (altCached) return altCached;
        return fetch(request)
          .then((response) => {
            if (!response || response.status !== 200 || response.type !== 'basic') {
              return response;
            }
            const clone = response.clone();
            caches.open(cacheName).then((cache) => cache.put(request, clone));
            return response;
          })
          .catch(() => new Response('Offline — asset not cached yet.', { status: 503, statusText: 'Offline' }));
      });
    }),
  );
});
