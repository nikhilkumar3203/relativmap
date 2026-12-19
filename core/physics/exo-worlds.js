/**
 * RelativMap TIMEFLOW Stage 8 (v6.0.0) Alien Worlds, Exoplanet N-Body Systems,
 * Circumbinary Twin Suns, Roche-Limit Tidal Disruption Rings & Shareable Scenario Capsules.
 * Pure, DOM-free ES module composing astrophysics & nbody without duplicating physical constants.
 */

import { ACCURACY_TIERS, REPRESENTATIONS, deepFreeze, createScienceResult } from '../accuracy.js';
import { assertFinite, assertPositive, assertRange, PhysicsValidationError } from '../errors.js';

export const CAPSULE_SCHEMA_VERSION = 'relativmap-capsule-v1';

export const EXO_SYSTEM_TEMPLATES = deepFreeze([
  {
    id: 'trappist-1',
    name: 'TRAPPIST-1 (7 Resonant Worlds · M8V)',
    subtitle: 'Ultra-cool red dwarf with 7 Earth-sized worlds (b–h) crammed inside 0.062 AU',
    defaultDt_s: 1800,
    recommendedSpeed: 3600,
    defaultFocusId: 'trappist-1-e',
    scaleModeHint: 'enhanced',
  },
  {
    id: 'kepler-186',
    name: 'Kepler-186 (5 Worlds · M1V Temperate Edge)',
    subtitle: 'Five terrestrial worlds orbiting an M1 red dwarf out to Kepler-186f in the HZ',
    defaultDt_s: 3600,
    recommendedSpeed: 86400,
    defaultFocusId: 'kepler-186-f',
    scaleModeHint: 'enhanced',
  },
  {
    id: 'circumbinary-twin',
    name: 'Circumbinary Twin Suns (Kepler-16-Class)',
    subtitle: 'Close K + M binary pair (0.69 + 0.20 M☉) orbited by two temperate Tatooine-class planets',
    defaultDt_s: 14400,
    recommendedSpeed: 604800,
    defaultFocusId: 'cb-temperate-b',
    scaleModeHint: 'enhanced',
  },
  {
    id: 'pulsar-planets',
    name: 'PSR B1257+12 (Millisecond Pulsar System)',
    subtitle: 'Extreme 1.4 M☉ dead neutron star orbited by Poltergeist inside a harsh ionizing wind',
    defaultDt_s: 7200,
    recommendedSpeed: 86400,
    defaultFocusId: 'psr-b1257-12-c',
    scaleModeHint: 'enhanced',
  },
]);

function colorFromTeff(teff_K) {
  if (teff_K >= 10000) return '#9BB8FF';
  if (teff_K >= 7000) return '#DCE8FF';
  if (teff_K >= 5400) return '#FFF3D1';
  if (teff_K >= 4000) return '#FFB870';
  return '#FF6F52';
}

function spectralClassFromTeff(teff_K) {
  if (teff_K >= 28000) return 'O';
  if (teff_K >= 10000) return 'B';
  if (teff_K >= 7500) return 'A';
  if (teff_K >= 6000) return 'F';
  if (teff_K >= 5200) return 'G';
  if (teff_K >= 3700) return 'K';
  return 'M';
}

function utf8ToBase64(str) {
  if (typeof Buffer !== 'undefined') return Buffer.from(str, 'utf8').toString('base64');
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 1) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

function base64ToUtf8(b64) {
  if (typeof Buffer !== 'undefined') return Buffer.from(b64, 'base64').toString('utf8');
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

export function createExoWorldsModule(constants = {}, deps = {}) {
  const { astrophysics, nbody } = deps;
  if (!astrophysics || !nbody) {
    throw new PhysicsValidationError('MISSING_DEPENDENCY', 'exoWorlds requires astrophysics and nbody modules');
  }

  const gmSun = constants.GM_sun?.value ?? 1.32712440018e20;
  const rSun = constants.R_sun?.value ?? 695700000;
  const gmEarth = constants.GM_earth?.value ?? 3.986004418e14;
  const rEarth = constants.R_earth_mean?.value ?? 6371000;
  const auM = constants.AU?.value ?? 149597870700;

  function buildPlanetStateFromOrbital({ id, name, a_au, e = 0, mass_mearth = 1, radius_rearth = 1, muHost_m3s2, phaseRad = 0, inclRad = 0, colorHex = '#38BDF8', teq_K = null }) {
    const aM = Math.max(0.004, a_au) * auM;
    const rPeri = aM * (1 - Math.max(0, Math.min(0.6, e)));
    const vPeri = Math.sqrt(muHost_m3s2 * (2 / rPeri - 1 / aM));
    const cp = Math.cos(phaseRad);
    const sp = Math.sin(phaseRad);
    const ci = Math.cos(inclRad);
    const si = Math.sin(inclRad);
    return {
      id,
      name,
      kind: 'planet',
      radius_m: (radius_rearth || 1) * rEarth,
      gm_m3s2: (mass_mearth || 1) * gmEarth,
      colorHex,
      isArtificial: false,
      parentId: 'sun',
      rVec: [rPeri * cp, rPeri * sp * ci, rPeri * sp * si],
      vVec: [-vPeri * sp, vPeri * cp * ci, vPeri * cp * si],
      teq_K,
    };
  }

  /**
   * Build self-consistent N-body initial states for an iconic exoplanet star system (catalog-sourced!).
   */
  function buildExoSystem(templateId = 'trappist-1') {
    const tpl = EXO_SYSTEM_TEMPLATES.find((t) => t.id === templateId) ?? EXO_SYSTEM_TEMPLATES[0];
    const bodies = [];
    let starTeff = 2566;
    let starMassSolar = 0.0898;
    let starRadiusSolar = 0.1192;
    let luminositySolar = 0.00055;
    let tier = ACCURACY_TIERS.NUMERICAL_SIM;
    let sourceRef = 'NASA Exoplanet Archive / Agol et al. (2021)';

    if (tpl.id === 'trappist-1') {
      const starMeta = astrophysics.getStar?.('trappist-1');
      const planets = astrophysics.exoplanets.filter((p) => p.hostStarId === 'trappist-1');
      starMassSolar = starMeta?.mass_solar ?? 0.0898;
      starRadiusSolar = starMeta?.radius_solar ?? 0.1192;
      starTeff = starMeta?.teff_K ?? 2566;
      luminositySolar = astrophysics.stefanBoltzmannLuminosity({ radius_solar: starRadiusSolar, teff_K: starTeff }).value.luminosity_solar;
      const muHost = starMassSolar * gmSun;

      bodies.push({
        id: 'sun',
        name: starMeta?.name ?? 'TRAPPIST-1',
        kind: 'star',
        radius_m: starRadiusSolar * rSun,
        gm_m3s2: muHost,
        colorHex: colorFromTeff(starTeff),
        isArtificial: false,
        parentId: null,
        rVec: [0, 0, 0],
        vVec: [0, 0, 0],
      });

      const palette = ['#F97316', '#FBBF24', '#34D399', '#38BDF8', '#2DD4BF', '#A78BFA', '#94A3B8'];
      planets.forEach((pl, idx) => {
        bodies.push(buildPlanetStateFromOrbital({
          id: pl.id,
          name: pl.name,
          a_au: pl.semiMajorAxis_au,
          e: pl.eccentricity ?? 0.005,
          mass_mearth: pl.planetMass_mearth ?? 1.0,
          radius_rearth: pl.planetRadius_rearth ?? 1.0,
          muHost_m3s2: muHost,
          phaseRad: idx * 0.92,
          inclRad: (idx % 3 - 1) * 0.004,
          colorHex: palette[idx % palette.length],
          teq_K: pl.teq_K_nominal ?? null,
        }));
      });
    } else if (tpl.id === 'kepler-186') {
      const planets = astrophysics.exoplanets.filter((p) => p.hostName === 'Kepler-186');
      const refP = planets[0];
      starMassSolar = refP?.hostMass_solar ?? 0.544;
      starRadiusSolar = refP?.hostRadius_solar ?? 0.523;
      starTeff = refP?.hostTeff_K ?? 3755;
      luminositySolar = astrophysics.stefanBoltzmannLuminosity({ radius_solar: starRadiusSolar, teff_K: starTeff }).value.luminosity_solar;
      const muHost = starMassSolar * gmSun;

      bodies.push({
        id: 'sun',
        name: 'Kepler-186',
        kind: 'star',
        radius_m: starRadiusSolar * rSun,
        gm_m3s2: muHost,
        colorHex: colorFromTeff(starTeff),
        isArtificial: false,
        parentId: null,
        rVec: [0, 0, 0],
        vVec: [0, 0, 0],
      });

      const palette = ['#FB7185', '#FBBF24', '#F59E0B', '#60A5FA', '#34D399'];
      planets.forEach((pl, idx) => {
        bodies.push(buildPlanetStateFromOrbital({
          id: pl.id,
          name: pl.name,
          a_au: pl.semiMajorAxis_au,
          e: pl.eccentricity ?? 0,
          mass_mearth: pl.planetMass_mearth ?? Math.pow(pl.planetRadius_rearth || 1.1, 3.0),
          radius_rearth: pl.planetRadius_rearth ?? 1.1,
          muHost_m3s2: muHost,
          phaseRad: idx * 1.15,
          inclRad: (idx % 2) * 0.008,
          colorHex: palette[idx % palette.length],
          teq_K: pl.teq_K_nominal ?? null,
        }));
      });
      sourceRef = 'Quintana et al. (2014) Science 344';
    } else if (tpl.id === 'circumbinary-twin') {
      tier = ACCURACY_TIERS.HYPOTHETICAL;
      sourceRef = 'Kepler-16b Circumbinary Stability Analogue';
      const m1S = 0.69;
      const m2S = 0.20;
      const mTotS = m1S + m2S;
      const mu1 = m1S * gmSun;
      const mu2 = m2S * gmSun;
      const muTot = mu1 + mu2;
      const sepM = 0.224 * auM;
      const r1 = (m2S / mTotS) * sepM;
      const r2 = (m1S / mTotS) * sepM;
      const vRel = Math.sqrt(muTot / sepM);
      const v1 = (m2S / mTotS) * vRel;
      const v2 = (m1S / mTotS) * vRel;
      starMassSolar = mTotS;
      starRadiusSolar = 0.65;
      starTeff = 4450;
      luminositySolar = 0.16;

      bodies.push(
        {
          id: 'sun',
          name: 'Binary Primary A (K5V)',
          kind: 'star',
          radius_m: 0.65 * rSun,
          gm_m3s2: mu1,
          colorHex: '#FFB870',
          isArtificial: false,
          parentId: null,
          rVec: [-r1, 0, 0],
          vVec: [0, -v1, 0],
        },
        {
          id: 'companion-star',
          name: 'Binary Companion B (M4V)',
          kind: 'star',
          radius_m: 0.23 * rSun,
          gm_m3s2: mu2,
          colorHex: '#FF6B4A',
          isArtificial: false,
          parentId: null,
          rVec: [r2, 0, 0],
          vVec: [0, v2, 0],
        },
        buildPlanetStateFromOrbital({
          id: 'cb-temperate-b',
          name: 'Kepler-16 Analogue b',
          a_au: 0.705,
          e: 0.01,
          mass_mearth: 105,
          radius_rearth: 8.4,
          muHost_m3s2: muTot,
          phaseRad: 0.5,
          inclRad: 0.005,
          colorHex: '#FBBF24',
          teq_K: 210,
        }),
        buildPlanetStateFromOrbital({
          id: 'cb-outer-c',
          name: 'Tatooine Temperate c',
          a_au: 1.18,
          e: 0.02,
          mass_mearth: 1.4,
          radius_rearth: 1.15,
          muHost_m3s2: muTot,
          phaseRad: 2.3,
          inclRad: 0.01,
          colorHex: '#38BDF8',
          teq_K: 162,
        }),
      );
    } else {
      const pulsarP = astrophysics.getExoplanet?.('psr-b1257-12-c');
      starMassSolar = pulsarP?.hostMass_solar ?? 1.4;
      starRadiusSolar = 12000 / rSun; // ~12 km neutron star (visual display scaled by camera bounds)
      starTeff = 500000;
      luminositySolar = 0.05;
      const muHost = starMassSolar * gmSun;
      bodies.push({
        id: 'sun',
        name: 'PSR B1257+12 (Neutron Pulsar)',
        kind: 'star',
        radius_m: 12000,
        gm_m3s2: muHost,
        colorHex: '#93C5FD',
        isArtificial: false,
        parentId: null,
        rVec: [0, 0, 0],
        vVec: [0, 0, 0],
      });
      bodies.push(buildPlanetStateFromOrbital({
        id: 'psr-b1257-12-b',
        name: 'Draugr (PSR b)',
        a_au: 0.19,
        e: 0,
        mass_mearth: 0.02,
        radius_rearth: 0.35,
        muHost_m3s2: muHost,
        phaseRad: 0.2,
        colorHex: '#94A3B8',
      }));
      bodies.push(buildPlanetStateFromOrbital({
        id: 'psr-b1257-12-c',
        name: pulsarP?.name ?? 'Poltergeist (PSR c)',
        a_au: pulsarP?.semiMajorAxis_au ?? 0.36,
        e: pulsarP?.eccentricity ?? 0.0186,
        mass_mearth: pulsarP?.planetMass_mearth ?? 4.3,
        radius_rearth: 1.7,
        muHost_m3s2: muHost,
        phaseRad: 1.9,
        colorHex: '#38BDF8',
      }));
      bodies.push(buildPlanetStateFromOrbital({
        id: 'psr-b1257-12-d',
        name: 'Phobetor (PSR d)',
        a_au: 0.46,
        e: 0.0252,
        mass_mearth: 3.9,
        radius_rearth: 1.6,
        muHost_m3s2: muHost,
        phaseRad: 4.1,
        colorHex: '#A78BFA',
      }));
      sourceRef = 'Wolszczan & Frail (1992); Konacki & Wolszczan (2003)';
    }

    const sqrtL = Math.sqrt(Math.max(1e-6, luminositySolar));
    const hzInner_AU = 0.95 * sqrtL;
    const hzOuter_AU = 1.67 * sqrtL;

    return createScienceResult({
      value: {
        templateId: tpl.id,
        name: tpl.name,
        subtitle: tpl.subtitle,
        starMassSolar,
        starRadiusSolar,
        starTeff_K: starTeff,
        luminositySolar,
        hzInner_AU,
        hzOuter_AU,
        defaultDt_s: tpl.defaultDt_s,
        recommendedSpeed: tpl.recommendedSpeed,
        defaultFocusId: tpl.defaultFocusId,
        bodies,
      },
      unit: 'AU',
      tier,
      scientificLevel: tier === ACCURACY_TIERS.HYPOTHETICAL ? 5 : 4,
      model: `exo-system-${tpl.id}`,
      validRange: `Self-consistent Newtonian N-body exoplanet system (${tpl.name})`,
      approximationNote: tpl.id === 'circumbinary-twin'
        ? 'HYPOTHETICAL twin-star N-body system illustrating stable P-type circumbinary orbits.'
        : 'Initializes Keplerian state vectors from published star masses & semi-major axes using GM = M_star * GM_sun.',
      sourceRef,
      representation: REPRESENTATIONS.MODEL,
    });
  }

  /**
   * Custom Star Builder: generates a self-consistent hypothetical main-sequence star + N-body worlds.
   */
  function buildCustomStarSystem({
    starName = 'Nova Prime',
    mass_solar = 1.0,
    planetCount = 4,
  } = {}) {
    assertRange(mass_solar, 0.08, 5.0, 'mass_solar', 'OUT_OF_RANGE');
    const pCount = Math.max(1, Math.min(6, Math.trunc(Number(planetCount) || 4)));

    const lSolar = mass_solar < 0.43
      ? 0.23 * Math.pow(mass_solar, 2.3)
      : mass_solar < 2.0
        ? Math.pow(mass_solar, 4.0)
        : 1.4 * Math.pow(mass_solar, 3.5);
    const rSolar = mass_solar < 1.0 ? Math.pow(mass_solar, 0.8) : Math.pow(mass_solar, 0.65);
    const teff_K = Math.max(2300, Math.min(18000, 5772 * Math.pow(lSolar / (rSolar * rSolar), 0.25)));
    const sb = astrophysics.stefanBoltzmannLuminosity({ radius_solar: rSolar, teff_K }).value;
    const sqrtL = Math.sqrt(Math.max(1e-6, sb.luminosity_solar));
    const hzInner_AU = 0.95 * sqrtL;
    const hzOuter_AU = 1.67 * sqrtL;
    const muHost = mass_solar * gmSun;

    const bodies = [{
      id: 'sun',
      name: `${String(starName).trim().slice(0, 40) || 'Custom Star'} (${spectralClassFromTeff(teff_K)}-type)`,
      kind: 'star',
      radius_m: rSolar * rSun,
      gm_m3s2: muHost,
      colorHex: sb.colorHex,
      isArtificial: false,
      parentId: null,
      rVec: [0, 0, 0],
      vVec: [0, 0, 0],
    }];

    const palette = ['#F97316', '#34D399', '#38BDF8', '#A78BFA', '#FBBF24', '#94A3B8'];
    for (let i = 0; i < pCount; i += 1) {
      // Planet 2 sits dead inside conservative Habitable Zone!
      const mult = [0.42, 1.25, 2.15, 3.6, 5.8, 8.9][i] ?? (1.5 * (i + 1));
      const a_au = Math.max(0.015, mult * sqrtL);
      const isGas = i >= 3;
      bodies.push(buildPlanetStateFromOrbital({
        id: `custom-planet-${i + 1}`,
        name: `${bodies[0].name.split(' ')[0]} ${String.fromCharCode(98 + i)}`,
        a_au,
        e: 0.015 + i * 0.008,
        mass_mearth: isGas ? 90 + i * 40 : 0.7 + i * 0.5,
        radius_rearth: isGas ? 7.5 + i : 0.9 + i * 0.25,
        muHost_m3s2: muHost,
        phaseRad: i * 1.12,
        inclRad: (i % 2 === 0 ? 1 : -1) * 0.006,
        colorHex: palette[i % palette.length],
        teq_K: Math.round(255 * Math.pow(sb.luminosity_solar, 0.25) / Math.sqrt(a_au)),
      }));
    }

    const innerPeriodS = (2 * Math.PI * Math.sqrt(Math.pow(bodies[1].rVec[0], 3) / muHost));
    const dt_s = Math.max(900, Math.min(43200, Math.round(innerPeriodS / 120)));

    return createScienceResult({
      value: {
        templateId: 'star-builder',
        name: `${bodies[0].name} System`,
        subtitle: `${mass_solar.toFixed(2)} M☉ · T_eff ${Math.round(teff_K)} K · HZ ${hzInner_AU.toFixed(2)}–${hzOuter_AU.toFixed(2)} AU`,
        starMassSolar: mass_solar,
        starRadiusSolar: rSolar,
        starTeff_K: teff_K,
        luminositySolar: sb.luminosity_solar,
        spectralClass: spectralClassFromTeff(teff_K),
        hzInner_AU,
        hzOuter_AU,
        defaultDt_s: dt_s,
        recommendedSpeed: Math.max(3600, dt_s * 8),
        defaultFocusId: bodies[Math.min(2, bodies.length - 1)].id,
        bodies,
      },
      unit: 'AU',
      tier: ACCURACY_TIERS.HYPOTHETICAL,
      scientificLevel: 5,
      model: 'custom-star-builder-nbody',
      validRange: '0.08 <= M_star <= 5.0 M☉ scaling relations for hypothetical exo-architectures',
      approximationNote: 'HYPOTHETICAL star builder using main-sequence mass-luminosity/radius power laws.',
      sourceRef: 'Stefan-Boltzmann Law; Kopparapu et al. (2013)',
      representation: REPRESENTATIONS.MODEL,
    });
  }

  /**
   * Compute Classical Rigid & Fluid Roche Limits:
   *   d_rigid = 1.26 * R_M * (rho_M / rho_m)^(1/3)
   *   d_fluid = 2.44 * R_M * (rho_M / rho_m)^(1/3)
   */
  function evaluateRocheLimit({
    hostGM_m3s2 = gmEarth,
    hostRadius_m = rEarth,
    satelliteGM_m3s2 = 4.9048695e12,
    satelliteRadius_m = 1737400,
    currentDist_m = null,
    hostName = 'Primary',
    satelliteName = 'Body',
  } = {}) {
    assertPositive(hostGM_m3s2, 'hostGM_m3s2');
    assertPositive(hostRadius_m, 'hostRadius_m');
    assertPositive(satelliteRadius_m, 'satelliteRadius_m');
    const effSatGm = Math.max(1e6, Number(satelliteGM_m3s2) || (1.33 * Math.PI * 6.6743e-11 * 2000 * Math.pow(satelliteRadius_m, 3)));
    const rhoHost = hostGM_m3s2 / Math.pow(hostRadius_m, 3); // proportional to true density (3/(4*pi*G)) cancels in ratio!
    const rhoSat = effSatGm / Math.pow(satelliteRadius_m, 3);
    const ratioCbrt = Math.cbrt(Math.max(1e-6, rhoHost / Math.max(1e-18, rhoSat)));

    const rigidRoche_m = 1.26 * hostRadius_m * ratioCbrt;
    const fluidRoche_m = 2.44 * hostRadius_m * ratioCbrt;
    const dCur = currentDist_m !== null ? Number(currentDist_m) : null;
    const insideFluid = dCur !== null && dCur < fluidRoche_m;
    const insideRigid = dCur !== null && dCur < rigidRoche_m;

    return createScienceResult({
      value: {
        hostName,
        satelliteName,
        rigidRoche_m,
        rigidRoche_km: rigidRoche_m / 1000,
        rigidRoche_hostR: rigidRoche_m / hostRadius_m,
        fluidRoche_m,
        fluidRoche_km: fluidRoche_m / 1000,
        fluidRoche_hostR: fluidRoche_m / hostRadius_m,
        densityRatio: rhoHost / rhoSat,
        currentDist_m: dCur,
        currentDist_km: dCur !== null ? dCur / 1000 : null,
        insideFluidRoche: insideFluid,
        insideRigidRoche: insideRigid,
        tidalStatus: insideRigid
          ? 'RIGID TIDAL SHATTERING'
          : insideFluid
            ? 'FLUID ROCHE DISRUPTION (Debris Ring Forming)'
            : 'Intact Outside Roche Limit',
        debrisRingOuter_m: Math.max(hostRadius_m * 1.25, fluidRoche_m),
      },
      unit: 'm',
      tier: ACCURACY_TIERS.WEAK_FIELD_APPROX,
      scientificLevel: 2,
      model: 'roche-limit-tidal-disruption',
      validRange: 'Uniform-density spherical fluid (2.44) & rigid (1.26) tidal limits',
      approximationNote: 'Uses exact density ratio M_host/R_host^3 vs M_sat/R_sat^3; real tensile strength and spin shift breakup threshold modestly.',
      sourceRef: 'Roche (1849); Murray & Dermott, Solar System Dynamics Ch. 4',
      representation: REPRESENTATIONS.CALCULATION,
    });
  }

  /**
   * Scan active N-body simulation for bodies breaching Fluid/Rigid Roche limits or making surface impact contact.
   */
  function scanNBodyRocheAndImpacts(sim) {
    if (!sim || !sim.n) return { rocheEvents: [], impactFlashes: [] };
    const rocheEvents = [];
    const impactFlashes = [];
    const G = constants.G?.value ?? 6.6743e-11;

    for (let j = 0; j < sim.n; j += 1) {
      const mj = sim.meta[j];
      const gmj = sim.gm[j];
      const rHost = Math.max(1000, mj?.radius_m || 1e6);
      if (!(gmj > 0) || mj.kind === 'star') continue;

      const j3 = j * 3;
      const checkCandidate = (id, name, px, py, pz, vx, vy, vz, gmSat, rSat) => {
        const dx = px - sim.pos[j3];
        const dy = py - sim.pos[j3 + 1];
        const dz = pz - sim.pos[j3 + 2];
        const dist = Math.hypot(dx, dy, dz);
        if (dist > rHost * 4.5) return; // fast broad-phase cull
        const roche = evaluateRocheLimit({
          hostGM_m3s2: gmj,
          hostRadius_m: rHost,
          satelliteGM_m3s2: gmSat,
          satelliteRadius_m: Math.max(500, rSat),
          currentDist_m: dist,
          hostName: mj.name,
          satelliteName: name,
        }).value;

        if (dist <= (rHost + rSat) * 1.05) {
          const rvx = vx - sim.vel[j3];
          const rvy = vy - sim.vel[j3 + 1];
          const rvz = vz - sim.vel[j3 + 2];
          const vRel = Math.hypot(rvx, rvy, rvz);
          const mSatKg = gmSat > 0 ? gmSat / G : 1e12;
          const mHostKg = gmj / G;
          const muKg = (mSatKg * mHostKg) / (mSatKg + mHostKg);
          impactFlashes.push({
            id: `imp-${mj.id}-${id}`,
            hostId: mj.id,
            impactorId: id,
            title: `Surface Impact: ${name} -> ${mj.name}`,
            posHelio_m: [px, py, pz],
            relSpeed_kms: vRel / 1000,
            energy_J: 0.5 * muKg * vRel * vRel,
          });
        } else if (roche.insideFluidRoche) {
          rocheEvents.push({
            hostId: mj.id,
            satelliteId: id,
            hostPos_m: [sim.pos[j3], sim.pos[j3 + 1], sim.pos[j3 + 2]],
            satellitePos_m: [px, py, pz],
            ringInner_m: rHost * 1.18,
            ringOuter_m: Math.min(rHost * 3.2, roche.fluidRoche_m),
            insideRigid: roche.insideRigidRoche,
            title: `${name} inside ${mj.name} Roche Limit (${(dist / rHost).toFixed(2)} R)`,
            tidalStatus: roche.tidalStatus,
          });
        }
      };

      for (let i = 0; i < sim.n; i += 1) {
        if (i === j) continue;
        const mi = sim.meta[i];
        if (sim.gm[i] >= gmj) continue; // only smaller body disrupted by larger host
        const i3 = i * 3;
        checkCandidate(mi.id, mi.name, sim.pos[i3], sim.pos[i3 + 1], sim.pos[i3 + 2], sim.vel[i3], sim.vel[i3 + 1], sim.vel[i3 + 2], sim.gm[i], mi.radius_m || 1e5);
      }
    }

    return { rocheEvents, impactFlashes };
  }

  /**
   * Export an offline Shareable Scenario Capsule (RMCAP1:<base64> + JSON metadata).
   */
  function exportScenarioCapsule({
    title = 'RelativMap Scenario',
    notes = '',
    epochJD = 2451545.0,
    simMode = 'ephemeris',
    exoSystemId = null,
    scaleMode = 'enhanced',
    frameMode = 'inertial',
    beta = 0,
    blackHolePresetId = null,
    bodies = null,
  } = {}) {
    assertFinite(epochJD, 'epochJD');
    const cleanBodies = Array.isArray(bodies)
      ? bodies.slice(0, 32).map((b) => ({
        id: String(b.id),
        name: String(b.name ?? b.id).slice(0, 64),
        kind: String(b.kind ?? 'planet'),
        radius_m: Number(b.radius_m) || 1e6,
        gm_m3s2: Number(b.gm_m3s2) || 0,
        colorHex: String(b.colorHex ?? '#38BDF8'),
        rVec: Array.isArray(b.rVec) ? b.rVec.map(Number) : [0, 0, 0],
        vVec: Array.isArray(b.vVec) ? b.vVec.map(Number) : [0, 0, 0],
      }))
      : null;

    const payload = {
      schemaVersion: CAPSULE_SCHEMA_VERSION,
      title: String(title).trim().slice(0, 120) || 'RelativMap Scenario',
      notes: String(notes).trim().slice(0, 320),
      epochJD,
      simMode: String(simMode),
      exoSystemId: exoSystemId ? String(exoSystemId) : null,
      scaleMode: String(scaleMode),
      frameMode: String(frameMode),
      beta: Math.max(0, Math.min(0.995, Number(beta) || 0)),
      blackHolePresetId: blackHolePresetId ? String(blackHolePresetId) : null,
      bodies: cleanBodies,
      createdAt: new Date().toISOString(),
    };
    const json = JSON.stringify(payload);
    const shareCode = `RMCAP1:${utf8ToBase64(json)}`;
    return { payload, json, shareCode };
  }

  /**
   * Parse & validate an imported Scenario Capsule (`RMCAP1:...` share code or raw JSON string).
   */
  function parseScenarioCapsule(input) {
    if (typeof input !== 'string' || !input.trim()) {
      throw new PhysicsValidationError('EMPTY_CAPSULE', 'Scenario capsule string cannot be empty');
    }
    const raw = input.trim();
    let jsonStr = raw;
    if (raw.startsWith('RMCAP1:')) {
      const b64Part = raw.slice(7);
      if (!/^[A-Za-z0-9+/=]+$/.test(b64Part)) {
        throw new PhysicsValidationError('INVALID_CAPSULE_CODE', 'Malformed RMCAP1 share code encoding');
      }
      try {
        jsonStr = base64ToUtf8(b64Part);
      } catch {
        throw new PhysicsValidationError('INVALID_CAPSULE_CODE', 'Malformed RMCAP1 share code encoding');
      }
    }
    let parsed;
    try {
      parsed = JSON.parse(jsonStr);
    } catch {
      throw new PhysicsValidationError('INVALID_CAPSULE_JSON', 'Scenario capsule contains invalid JSON');
    }
    if (!parsed || typeof parsed !== 'object' || parsed.schemaVersion !== CAPSULE_SCHEMA_VERSION) {
      throw new PhysicsValidationError('UNSUPPORTED_CAPSULE_VERSION', 'Expected relativmap-capsule-v1 schema');
    }
    assertFinite(parsed.epochJD, 'epochJD');
    if (parsed.bodies !== null && parsed.bodies !== undefined) {
      if (!Array.isArray(parsed.bodies) || parsed.bodies.length > 32) {
        throw new PhysicsValidationError('INVALID_CAPSULE_BODIES', 'Capsule bodies array invalid or exceeds 32 cap');
      }
      for (const b of parsed.bodies) {
        if (!Array.isArray(b.rVec) || b.rVec.length !== 3 || !b.rVec.every(Number.isFinite)) {
          throw new PhysicsValidationError('INVALID_CAPSULE_VEC', `Invalid rVec in body ${b.id}`);
        }
        if (!Array.isArray(b.vVec) || b.vVec.length !== 3 || !b.vVec.every(Number.isFinite)) {
          throw new PhysicsValidationError('INVALID_CAPSULE_VEC', `Invalid vVec in body ${b.id}`);
        }
      }
    }
    return parsed;
  }

  return Object.freeze({
    systemTemplates: EXO_SYSTEM_TEMPLATES,
    buildExoSystem,
    buildCustomStarSystem,
    evaluateRocheLimit,
    scanNBodyRocheAndImpacts,
    exportScenarioCapsule,
    parseScenarioCapsule,
  });
}
