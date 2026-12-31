/**
 * RelativMap TIMEFLOW 5.2 — Pure Object Profiles & Scientific Inspector Engine (DOM-free).
 * Computes 7 structured, provenance-tagged scientific inspection sections for every
 * Solar System body, moon, dwarf planet, asteroid, comet, or spacecraft in Float64:
 *   1. Overview & Hierarchy
 *   2. Physical & Rotational Properties
 *   3. Orbital Mechanics & Live Conic Geometry
 *   4. Interior Structure, Atmosphere & Rings/Systems
 *   5. Light-Time, Solar Flux & Orbital Relativistic Clocks
 *   6. Discovery, Exploration & Ephemeris Validity Limits
 *   7. Deterministic SVG Scientific Diagram Specification (interior + orbit)
 */

import { ACCURACY_TIERS, REPRESENTATIONS, deepFreeze, createScienceResult } from '../accuracy.js';
import { PhysicsValidationError } from '../errors.js';

const PI = Math.PI;
const DEG2RAD = PI / 180;
const RAD2DEG = 180 / PI;
const EARTH_MASS_KG = 5.9722e24;
const EARTH_RADIUS_M = 6371000;
const EARTH_GRAVITY_MS2 = 9.80665;
const AU_SOLAR_IRRADIANCE_WM2 = 1361; // TSI at 1 AU (IAU/SORCE nominal)

export const COMPARISON_PRESETS = Object.freeze([
  Object.freeze({ id: 'earth-mars', label: 'Earth vs Mars', idA: 'earth', idB: 'mars' }),
  Object.freeze({ id: 'sun-earth', label: 'Sun vs Earth', idA: 'sun', idB: 'earth' }),
  Object.freeze({ id: 'jup-sat', label: 'Jupiter vs Saturn', idA: 'jupiter', idB: 'saturn' }),
  Object.freeze({ id: 'earth-moon', label: 'Earth vs Moon', idA: 'earth', idB: 'moon' }),
  Object.freeze({ id: 'sat-titan', label: 'Saturn vs Titan', idA: 'saturn', idB: 'titan' }),
  Object.freeze({ id: 'halley-oum', label: "Halley vs 'Oumuamua", idA: 'halley', idB: 'oumuamua' }),
  Object.freeze({ id: 'iss-bennu', label: 'ISS vs Bennu', idA: 'iss', idB: 'bennu' }),
  Object.freeze({ id: 'ryugu-bennu', label: 'Ryugu vs Bennu', idA: 'ryugu', idB: 'bennu' }),
  Object.freeze({ id: 'voyager1-2', label: 'Voyager 1 vs 2', idA: 'voyager-1', idB: 'voyager-2' }),
  Object.freeze({ id: 'jupiter-juno', label: 'Jupiter vs Juno', idA: 'jupiter', idB: 'juno' }),
  Object.freeze({ id: 'saturn-cassini', label: 'Saturn vs Cassini', idA: 'saturn', idB: 'cassini' }),
  Object.freeze({ id: 'earth-parker', label: 'Earth vs Parker', idA: 'earth', idB: 'parker-solar-probe' }),
  Object.freeze({ id: 'halley-halebopp', label: 'Halley vs Hale-Bopp', idA: 'halley', idB: 'hale-bopp' }),
]);

function safeFinite(v) {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

function safeRatio(a, b) {
  if (typeof a !== 'number' || typeof b !== 'number') return null;
  if (!Number.isFinite(a) || !Number.isFinite(b) || Math.abs(b) <= 1e-300) return null;
  const r = a / b;
  return Number.isFinite(r) ? r : null;
}

function safeDiff(a, b) {
  if (typeof a !== 'number' || typeof b !== 'number') return null;
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  const d = a - b;
  return Number.isFinite(d) ? d : null;
}

function formatTleElements(tle) {
  if (!tle?.line2) return null;
  const line2 = String(tle.line2);
  const inc = parseFloat(line2.slice(8, 16));
  const eccStr = line2.slice(26, 33).trim();
  const ecc = eccStr ? parseFloat(`0.${eccStr}`) : null;
  const nRevDay = parseFloat(line2.slice(52, 63));
  return {
    inclination_deg: Number.isFinite(inc) ? inc : null,
    eccentricity: Number.isFinite(ecc) ? ecc : null,
    meanMotion_revPerDay: Number.isFinite(nRevDay) ? nRevDay : null,
    period_min: Number.isFinite(nRevDay) && nRevDay > 0 ? 1440 / nRevDay : null,
    period_days: Number.isFinite(nRevDay) && nRevDay > 0 ? 1 / nRevDay : null,
    noradId: tle.noradId ?? null,
    epochJD: safeFinite(tle.epochJD),
  };
}

export function createTimeflowProfilesModule(
  constants,
  timeflowCatalog = {},
  timeflowProfilesData = {},
  deps = {},
) {
  const { time = null, ephemeris = null, gr = null } = deps;
  const auM = constants?.AU?.value ?? 149597870700;
  const cMs = constants?.c?.value ?? 299792458;
  const c2 = cMs * cMs;
  const gConst = constants?.G?.value ?? 6.6743e-11;
  const gmSun = constants?.GM_sun?.value ?? 1.3271244e20;
  const gmEarth = constants?.GM_earth?.value ?? 3.986004418e14;
  const rSunM = constants?.R_sun?.value ?? 695700000;
  const dayS = constants?.day_s?.value ?? 86400;

  const catalogBodies = Array.isArray(timeflowCatalog?.bodies) ? timeflowCatalog.bodies : [];
  const profileMap = timeflowProfilesData?.profiles ?? {};

  function getCatalogBody(bodyId) {
    return ephemeris?.getBody?.(bodyId) ?? catalogBodies.find((b) => b.id === bodyId) ?? null;
  }

  function hasProfile(bodyId) {
    return Boolean(profileMap[bodyId]);
  }

  function listProfileIds() {
    return Object.keys(profileMap);
  }

  function buildObjectProfile(
    bodyId,
    {
      snapshot = null,
      refId = 'earth',
      tdbSplit = null,
      simMode = 'ephemeris',
      customMeta = null,
      epochAgeDays = null,
    } = {},
  ) {
    const meta = customMeta ?? getCatalogBody(bodyId);
    if (!meta) {
      throw new PhysicsValidationError('UNKNOWN_BODY', `Unknown TIMEFLOW object id: ${String(bodyId)}`, {
        field: 'bodyId',
        value: bodyId,
      });
    }

    const curated = profileMap[bodyId] ?? {};
    const kind = meta.kind ?? curated.category ?? 'planet';
    const bodiesMap = snapshot?.bodies ?? {};
    const state = bodiesMap[bodyId] ?? null;
    const earthState = bodiesMap.earth ?? null;
    const refState = bodiesMap[refId] ?? bodiesMap.sun ?? null;
    const sunState = bodiesMap.sun ?? null;
    const hostId = meta.parentId ?? null;
    const hostMeta = hostId ? getCatalogBody(hostId) : null;
    const refMeta = getCatalogBody(refId) ?? (refId === 'sun' ? getCatalogBody('sun') : null);

    // Child moons/satellites in catalog (filtered to active simulation bodies when a live snapshot exists)
    const hasActiveBodyFilter = Boolean(snapshot?.bodies && Object.keys(bodiesMap).length > 0);
    const allMetaBodies = ephemeris?.listBodies?.() ?? catalogBodies;
    const childBodies = allMetaBodies
      .filter((b) => b.parentId === bodyId && (!hasActiveBodyFilter || Boolean(bodiesMap[b.id])))
      .map((b) => ({ id: b.id, name: b.name, kind: b.kind, colorHex: b.colorHex ?? '#94A3B8' }));

    // 1. Physical properties (strict Float64 derived + curated where observed; explicit null never overridden by placeholder GM)
    const radius_m = safeFinite(meta.radius_m) ?? 0;
    const radius_km = radius_m / 1000;
    const radius_earth = radius_m > 0 ? radius_m / EARTH_RADIUS_M : null;
    const rawGm_m3s2 = safeFinite(state?.gm_m3s2 ?? meta.gm_m3s2) ?? 0;
    const hasCuratedMassKey = Object.prototype.hasOwnProperty.call(curated, 'mass_kg');
    const isMutatedSandbox = simMode === 'sandbox' || Boolean(snapshot?.isHypothetical);
    const derivedMass_kg = !meta.isArtificial && rawGm_m3s2 > 0 ? rawGm_m3s2 / gConst : null;
    const mass_kg = isMutatedSandbox
      ? (derivedMass_kg ?? safeFinite(curated.mass_kg))
      : hasCuratedMassKey
        ? safeFinite(curated.mass_kg)
        : derivedMass_kg;
    const mass_earth = mass_kg !== null ? mass_kg / EARTH_MASS_KG : null;
    const gm_m3s2 = mass_kg !== null ? (isMutatedSandbox && rawGm_m3s2 > 0 ? rawGm_m3s2 : mass_kg * gConst) : 0;

    const volume_m3 = radius_m > 0 && !meta.isArtificial ? (4 / 3) * PI * radius_m * radius_m * radius_m : null;
    const computedDensity_kgm3 = mass_kg !== null && volume_m3 && volume_m3 > 0 ? mass_kg / volume_m3 : null;
    const hasCuratedDensityKey = Object.prototype.hasOwnProperty.call(curated, 'meanDensity_kgm3');
    const meanDensity_kgm3 = !isMutatedSandbox && hasCuratedDensityKey
      ? safeFinite(curated.meanDensity_kgm3)
      : safeFinite(curated.meanDensity_kgm3) ??
        (computedDensity_kgm3 !== null && computedDensity_kgm3 < 25000 ? computedDensity_kgm3 : null);

    const surfaceGravity_ms2 =
      !meta.isArtificial && gm_m3s2 > 0 && radius_m > 0 ? gm_m3s2 / (radius_m * radius_m) : null;
    const surfaceGravity_g = surfaceGravity_ms2 !== null ? surfaceGravity_ms2 / EARTH_GRAVITY_MS2 : null;
    const escapeVelocity_kms =
      !meta.isArtificial && gm_m3s2 > 0 && radius_m > 0 ? Math.sqrt((2 * gm_m3s2) / radius_m) / 1000 : null;

    let schwarzschildRadius_m = null;
    let surfacePotentialRatio = null;
    if (gm_m3s2 > 0 && !meta.isArtificial) {
      schwarzschildRadius_m = gr?.schwarzschildRadiusFromGM
        ? gr.schwarzschildRadiusFromGM(gm_m3s2).value
        : (2 * gm_m3s2) / c2;
      if (radius_m > schwarzschildRadius_m) {
        const phi = gm_m3s2 / (c2 * radius_m);
        surfacePotentialRatio = Number.isFinite(phi) ? phi : null;
      }
    }

    // 2. Orbital Dynamics & Conic Geometry
    const centralMu = hostMeta && hostMeta.id !== 'sun' && hostMeta.gm_m3s2 > 0 ? hostMeta.gm_m3s2 : gmSun;
    const tleParsed = formatTleElements(meta.tle);

    let semiMajor_AU = safeFinite(meta.elements?.a_AU);
    let semiMajor_km = safeFinite(meta.elements?.a_km);
    if (semiMajor_km !== null && semiMajor_AU === null) {
      semiMajor_AU = semiMajor_km / (auM / 1000);
    } else if (semiMajor_AU !== null && semiMajor_km === null) {
      semiMajor_km = semiMajor_AU * (auM / 1000);
    } else if (tleParsed?.meanMotion_revPerDay) {
      const nRadS = (tleParsed.meanMotion_revPerDay * 2 * PI) / dayS;
      const aM = Math.cbrt(gmEarth / (nRadS * nRadS));
      semiMajor_km = aM / 1000;
      semiMajor_AU = aM / auM;
    } else if (bodyId === 'moon') {
      semiMajor_km = 384399;
      semiMajor_AU = 384399000 / auM;
    }

    const eccentricity =
      safeFinite(meta.elements?.e) ??
      tleParsed?.eccentricity ??
      (bodyId === 'moon' ? 0.0549 : null);
    const inclination_deg =
      safeFinite(meta.elements?.i_deg) ??
      tleParsed?.inclination_deg ??
      (bodyId === 'moon' ? 5.145 : null);

    let orbitalPeriod_days = safeFinite(meta.elements?.period_days) ?? tleParsed?.period_days ?? null;
    if (orbitalPeriod_days === null && bodyId === 'moon') {
      orbitalPeriod_days = 27.321661;
    } else if (orbitalPeriod_days === null && semiMajor_AU !== null && semiMajor_AU > 0 && eccentricity !== null && eccentricity < 1) {
      const aM = semiMajor_AU * auM;
      orbitalPeriod_days = (2 * PI * Math.sqrt((aM * aM * aM) / centralMu)) / dayS;
    }

    let periapsis_AU = null;
    let apoapsis_AU = null;
    let hyperbolicVinf_kms = null;
    const isHyperbolic = eccentricity !== null && eccentricity >= 1;
    if (semiMajor_AU !== null && eccentricity !== null) {
      if (isHyperbolic) {
        const absA = Math.abs(semiMajor_AU);
        periapsis_AU = absA * (eccentricity - 1);
        hyperbolicVinf_kms = Math.sqrt(centralMu / (absA * auM)) / 1000;
      } else {
        periapsis_AU = semiMajor_AU * (1 - eccentricity);
        apoapsis_AU = semiMajor_AU * (1 + eccentricity);
      }
    }

    // Live orbital state at current snapshot
    const helioDist_AU = safeFinite(state?.heliocentricDist_AU);
    const helioDist_m = helioDist_AU !== null ? helioDist_AU * auM : null;
    const speed_kms = safeFinite(state?.speed_kms);
    const speed_ms = speed_kms !== null ? speed_kms * 1000 : null;
    const relDist_km = state?.rRel_m ? Math.hypot(state.rRel_m[0], state.rRel_m[1], state.rRel_m[2]) / 1000 : null;
    const relSpeed_kms = state?.vRel_m ? Math.hypot(state.vRel_m[0], state.vRel_m[1], state.vRel_m[2]) / 1000 : null;

    let liveSpecificEnergy_MJkg = null;
    let liveCircularSpeed_kms = null;
    let liveEscapeSpeed_kms = null;
    if (bodyId !== 'sun' && helioDist_m !== null && helioDist_m > 1000 && speed_ms !== null) {
      if (hostMeta && hostMeta.id !== 'sun' && relDist_km !== null && relDist_km > 0.1 && relSpeed_kms !== null) {
        const rM = relDist_km * 1000;
        const vM = relSpeed_kms * 1000;
        liveCircularSpeed_kms = Math.sqrt(centralMu / rM) / 1000;
        liveEscapeSpeed_kms = Math.sqrt((2 * centralMu) / rM) / 1000;
        liveSpecificEnergy_MJkg = (0.5 * vM * vM - centralMu / rM) / 1e6;
      } else {
        liveCircularSpeed_kms = Math.sqrt(gmSun / helioDist_m) / 1000;
        liveEscapeSpeed_kms = Math.sqrt((2 * gmSun) / helioDist_m) / 1000;
        liveSpecificEnergy_MJkg = (0.5 * speed_ms * speed_ms - gmSun / helioDist_m) / 1e6;
      }
    }

    // 3. Light-Time, Solar Flux & Relativistic Clock Effects
    let distToEarth_AU = null;
    let distToEarth_km = null;
    let oneWayLightEarth_s = null;
    if (state?.rVec && earthState?.rVec) {
      const dx = state.rVec[0] - earthState.rVec[0];
      const dy = state.rVec[1] - earthState.rVec[1];
      const dz = state.rVec[2] - earthState.rVec[2];
      const dm = Math.hypot(dx, dy, dz);
      distToEarth_km = dm / 1000;
      distToEarth_AU = dm / auM;
      oneWayLightEarth_s = dm / cMs;
    }

    let distToRef_AU = null;
    let distToRef_km = null;
    let oneWayLightRef_s = null;
    if (state?.rVec && refState?.rVec) {
      const dx = state.rVec[0] - refState.rVec[0];
      const dy = state.rVec[1] - refState.rVec[1];
      const dz = state.rVec[2] - refState.rVec[2];
      const dm = Math.hypot(dx, dy, dz);
      distToRef_km = dm / 1000;
      distToRef_AU = dm / auM;
      oneWayLightRef_s = dm / cMs;
    }

    const solarIrradiance_Wm2 =
      bodyId !== 'sun' && helioDist_AU !== null && helioDist_AU > 1e-4
        ? AU_SOLAR_IRRADIANCE_WM2 / (helioDist_AU * helioDist_AU)
        : null;
    const sunAngularDiam_arcmin =
      bodyId !== 'sun' && helioDist_m !== null && helioDist_m > rSunM
        ? 2 * Math.asin(Math.min(1, rSunM / helioDist_m)) * RAD2DEG * 60
        : null;

    // Instantaneous TCB/Helio proper time rate dtau/dt - 1 = -(Phi_sun + v^2/2)/c^2
    let orbitalClockOffset_usPerDay = null;
    if (bodyId !== 'sun' && helioDist_m !== null && helioDist_m > rSunM && speed_ms !== null) {
      const phiSun = gmSun / helioDist_m;
      const frac = -(phiSun + 0.5 * speed_ms * speed_ms) / c2;
      orbitalClockOffset_usPerDay = frac * dayS * 1e6;
    } else if (bodyId === 'sun' && gm_m3s2 > 0 && radius_m > 0) {
      const phiSurf = gm_m3s2 / radius_m;
      orbitalClockOffset_usPerDay = -(phiSurf / c2) * dayS * 1e6;
    }

    // 4. Epoch & Accuracy Tier Synthesis
    const tier =
      simMode === 'sandbox' || snapshot?.isHypothetical
        ? ACCURACY_TIERS.HYPOTHETICAL
        : meta.qualityTag === 'EDUCATIONAL_APPROX'
          ? ACCURACY_TIERS.EDUCATIONAL_VISUAL
          : ACCURACY_TIERS.WEAK_FIELD_APPROX;

    const qualityTag = simMode === 'sandbox' || snapshot?.isHypothetical
      ? 'HYPOTHETICAL_MODEL'
      : meta.qualityTag ?? 'CATALOG_REPORTED';

    // 5. Category SVG Schematic Parameters
    const diagramKind =
      kind === 'star'
        ? 'star'
        : meta.ringOuterRadius_m > 0
          ? 'ringed-giant'
          : kind === 'planet'
            ? (['jupiter', 'saturn', 'uranus', 'neptune'].includes(bodyId) ? 'planet-giant' : 'planet-terrestrial')
            : kind === 'moon'
              ? 'moon'
              : kind === 'comet'
                ? 'comet'
                : kind === 'spacecraft'
                  ? 'spacecraft'
                  : 'dwarf-asteroid';

    const interiorLayers = Array.isArray(curated.interiorLayers) && curated.interiorLayers.length > 0
      ? curated.interiorLayers
      : [[meta.isArtificial ? 'Spacecraft Structure' : 'Primary Body Interior', meta.colorHex ?? '#38BDF8', 1.0]];

    const conv = tdbSplit && time?.convertFromTdb ? time.convertFromTdb(tdbSplit) : null;

    return createScienceResult({
      value: {
        bodyId,
        name: meta.name,
        kind,
        colorHex: meta.colorHex ?? '#38BDF8',
        isArtificial: Boolean(meta.isArtificial),
        qualityTag,
        epochLabel: conv ? `${conv.utcOrUt1.scaleLabel} ${conv.utcOrUt1.iso.slice(0, 19)}` : null,
        jdTdb: safeFinite(snapshot?.jdTdb),
        simMode,

        // Section 1: Overview
        overview: {
          classification: curated.classification ?? `${kind.toUpperCase()} (${meta.propagator ?? simMode})`,
          summary: curated.summary ?? `${meta.name} tracked via ${meta.propagator ?? simMode}.`,
          scientificHighlight: curated.scientificHighlight ?? meta.validityNote ?? 'Catalog astronomical target.',
          visualCue: curated.visualCue ?? 'Rendered with catalog spectral coloration and heliocentric sunlight.',
          hostId,
          hostName: hostMeta?.name ?? null,
          childBodies,
          confirmedMoonsTotal: safeFinite(curated.moonsCountConfirmed),
          spectralClass: curated.spectralClass ?? curated.stellarData?.spectralType ?? null,
        },

        // Section 2: Physical Properties
        physicalProperties: {
          radius_km: safeFinite(radius_km),
          radius_earth: safeFinite(radius_earth),
          mass_kg: safeFinite(mass_kg),
          mass_earth: safeFinite(mass_earth),
          meanDensity_kgm3: safeFinite(meanDensity_kgm3),
          surfaceGravity_ms2: safeFinite(surfaceGravity_ms2),
          surfaceGravity_g: safeFinite(surfaceGravity_g),
          escapeVelocity_kms: safeFinite(escapeVelocity_kms),
          schwarzschildRadius_m: safeFinite(schwarzschildRadius_m),
          surfacePotentialRatio: safeFinite(surfacePotentialRatio),
          rotationPeriod_hr: safeFinite(curated.rotationPeriod_hr),
          axialTilt_deg: safeFinite(meta.axialTilt_deg) ?? safeFinite(curated.axialTilt_deg),
          albedo: safeFinite(curated.albedo),
          temperatureK: curated.temperatureK ?? null,
          triaxialAxes_km: Array.isArray(curated.triaxialAxes_km) ? curated.triaxialAxes_km : null,
          stellarData: curated.stellarData ?? null,
        },

        // Section 3: Orbital Mechanics & Trajectory
        orbitalDynamics: {
          propagator: meta.propagator ?? simMode,
          parentName: hostMeta?.name ?? 'Sun',
          isHyperbolic,
          semiMajor_AU: safeFinite(semiMajor_AU),
          semiMajor_km: safeFinite(semiMajor_km),
          eccentricity: safeFinite(eccentricity),
          inclination_deg: safeFinite(inclination_deg),
          periapsis_AU: safeFinite(periapsis_AU),
          apoapsis_AU: safeFinite(apoapsis_AU),
          orbitalPeriod_days: safeFinite(orbitalPeriod_days),
          hyperbolicVinf_kms: safeFinite(hyperbolicVinf_kms),
          helioDist_AU: safeFinite(helioDist_AU),
          speed_kms: safeFinite(speed_kms),
          relDist_km: safeFinite(relDist_km),
          relSpeed_kms: safeFinite(relSpeed_kms),
          liveCircularSpeed_kms: safeFinite(liveCircularSpeed_kms),
          liveEscapeSpeed_kms: safeFinite(liveEscapeSpeed_kms),
          liveSpecificEnergy_MJkg: safeFinite(liveSpecificEnergy_MJkg),
          tidalLocking: curated.tidalLocking ?? null,
          resonanceRole: curated.resonanceRole ?? null,
          hazardOrFamily: curated.hazardOrFamily ?? null,
          tleInfo: tleParsed,
          l2ApproxKm: safeFinite(meta.elements?.l2Offset_AU) !== null ? meta.elements.l2Offset_AU * (auM / 1000) : null,
        },

        // Section 4: Structure, Atmosphere, Rings & Subsystems
        structureComposition: {
          interiorLayers,
          atmosphere: Array.isArray(curated.atmosphere) ? curated.atmosphere : [],
          ringSystem: curated.ringSystem ?? (meta.ringOuterRadius_m > 0
            ? `Ring radii ${(meta.ringInnerRadius_m / meta.radius_m).toFixed(2)}–${(meta.ringOuterRadius_m / meta.radius_m).toFixed(2)} R`
            : null),
          cometDetail: curated.cometDetail ?? null,
          spacecraftDetail: curated.spacecraftDetail ?? null,
        },

        // Section 5: Light-Time, Radiation & Orbital Relativity
        timeRelativity: {
          refId,
          refName: refMeta?.name ?? refId,
          distToRef_AU: safeFinite(distToRef_AU),
          distToRef_km: safeFinite(distToRef_km),
          oneWayLightRef_s: safeFinite(oneWayLightRef_s),
          distToEarth_AU: safeFinite(distToEarth_AU),
          distToEarth_km: safeFinite(distToEarth_km),
          oneWayLightEarth_s: safeFinite(oneWayLightEarth_s),
          oneWayLightSun_s: helioDist_m !== null ? helioDist_m / cMs : null,
          solarIrradiance_Wm2: safeFinite(solarIrradiance_Wm2),
          sunAngularDiam_arcmin: safeFinite(sunAngularDiam_arcmin),
          orbitalClockOffset_usPerDay: safeFinite(orbitalClockOffset_usPerDay),
        },

        // Section 6: Discovery, Exploration & Model Limits
        discoveryExploration: {
          discovery: curated.discovery ?? 'Observational catalog entry.',
          explorationMissions: Array.isArray(curated.explorationMissions) ? curated.explorationMissions : [],
          sources: Array.isArray(curated.sources) ? curated.sources : [meta.sourceRef ?? 'Catalog entry'],
          validityStatus: state?.validityStatus ?? null,
          validityWarning: state?.validityWarning ?? meta.validityNote ?? null,
          epochAgeDays: safeFinite(epochAgeDays),
          ephemerisCaution: curated.spacecraftDetail?.ephemerisCaution ?? meta.validityNote ?? null,
          unknownFieldsNotice:
            'Fields shown as "Not firmly constrained" indicate quantities intentionally left unmeasured rather than guessed.',
        },

        // Section 7: Deterministic Diagram Spec
        diagramSpec: {
          diagramKind,
          colorHex: meta.colorHex ?? '#38BDF8',
          axialTilt_deg: safeFinite(meta.axialTilt_deg) ?? safeFinite(curated.axialTilt_deg) ?? 0,
          hasRings: Boolean(meta.ringOuterRadius_m > 0),
          ringRatioOut: meta.ringOuterRadius_m > 0 && radius_m > 0 ? meta.ringOuterRadius_m / radius_m : 0,
          ringRatioIn: meta.ringInnerRadius_m > 0 && radius_m > 0 ? meta.ringInnerRadius_m / radius_m : 0,
          interiorLayers,
          eccentricity: safeFinite(eccentricity) ?? 0,
          isHyperbolic,
          inclination_deg: safeFinite(inclination_deg) ?? 0,
          triaxialAxes_km: Array.isArray(curated.triaxialAxes_km) ? curated.triaxialAxes_km : null,
        },
      },
      unit: 'SI / AU / km / s / K',
      tier,
      exaggerationFactor: tier === ACCURACY_TIERS.EDUCATIONAL_VISUAL ? 1 : null,
      scientificLevel: simMode === 'sandbox' ? 5 : 2,
      model: 'timeflow-object-info-profile',
      validRange: meta.validityNote ?? meta.sourceRef ?? 'Catalog reference & dynamic ephemeris state',
      approximationNote:
        'Combines live ephemeris/N-body Float64 states and exact Newtonian/GR formulas with curated NASA/JPL/ESA physical baselines; missing measurements stay explicit.',
      sourceRef: Array.isArray(curated.sources) && curated.sources.length > 0
        ? curated.sources.join(' · ')
        : (meta.sourceRef ?? 'NASA/JPL Horizons'),
      representation: REPRESENTATIONS.MEASUREMENT,
    });
  }

  function compareObjectProfiles(
    idA,
    idB,
    { snapshot = null, tdbSplit = null, simMode = 'ephemeris', customMetaA = null, customMetaB = null } = {},
  ) {
    const resA = buildObjectProfile(idA, { snapshot, refId: idB, tdbSplit, simMode, customMeta: customMetaA });
    const resB = buildObjectProfile(idB, { snapshot, refId: idA, tdbSplit, simMode, customMeta: customMetaB });
    const pA = resA.value;
    const pB = resB.value;
    const phA = pA.physicalProperties;
    const phB = pB.physicalProperties;
    const obA = pA.orbitalDynamics;
    const obB = pB.orbitalDynamics;
    const rlA = pA.timeRelativity;
    const rlB = pB.timeRelativity;

    const rRatio = safeRatio(phA.radius_km, phB.radius_km);
    const areaRatio = rRatio !== null && Number.isFinite(rRatio * rRatio) ? rRatio * rRatio : null;
    const volRatio = rRatio !== null && Number.isFinite(rRatio * rRatio * rRatio) ? rRatio * rRatio * rRatio : null;
    const rotPeriodA = safeFinite(phA.rotationPeriod_hr) !== null ? Math.abs(phA.rotationPeriod_hr) : null;
    const rotPeriodB = safeFinite(phB.rotationPeriod_hr) !== null ? Math.abs(phB.rotationPeriod_hr) : null;

    // Live 3D geometric separation, relative speed vector & line-of-sight closing rate
    const stA = snapshot?.bodies?.[idA] ?? null;
    const stB = snapshot?.bodies?.[idB] ?? null;
    let separation_km = null;
    let separation_AU = null;
    let oneWayLight_s = null;
    let roundTripLight_s = null;
    let relSpeedVector_kms = null;
    let radialRate_kms = null;
    let radialStatus = 'Unavailable';

    if (stA?.rVec && stB?.rVec) {
      const dx = stA.rVec[0] - stB.rVec[0];
      const dy = stA.rVec[1] - stB.rVec[1];
      const dz = stA.rVec[2] - stB.rVec[2];
      const dm = Math.hypot(dx, dy, dz);
      separation_km = dm / 1000;
      separation_AU = dm / auM;
      oneWayLight_s = dm / cMs;
      roundTripLight_s = (2 * dm) / cMs;

      if (stA.vVec && stB.vVec) {
        const dvx = stA.vVec[0] - stB.vVec[0];
        const dvy = stA.vVec[1] - stB.vVec[1];
        const dvz = stA.vVec[2] - stB.vVec[2];
        relSpeedVector_kms = Math.hypot(dvx, dvy, dvz) / 1000;
        if (dm > 1e-3) {
          radialRate_kms = (dx * dvx + dy * dvy + dz * dvz) / (dm * 1000);
          radialStatus = Math.abs(radialRate_kms) < 0.005
            ? 'Roughly stationary radially'
            : radialRate_kms < 0
              ? 'Approaching'
              : 'Receding';
        } else {
          radialRate_kms = 0;
          radialStatus = 'Identical position';
        }
      }
    }

    // Visual normalization for linear AND log size plots across 7 orders of magnitude
    const radA = safeFinite(phA.radius_km) ?? 0;
    const radB = safeFinite(phB.radius_km) ?? 0;
    const maxR = Math.max(radA, radB, 1e-9);
    const linearFracA = radA / maxR;
    const linearFracB = radB / maxR;
    const logRef = Math.log10(Math.max(1e6, maxR * 1000)) - Math.log10(1) + 0.5;
    const logFracA = radA > 0 ? Math.max(0.06, Math.min(1, (Math.log10(radA * 1000) + 0.5) / Math.max(1, logRef))) : 0.04;
    const logFracB = radB > 0 ? Math.max(0.06, Math.min(1, (Math.log10(radB * 1000) + 0.5) / Math.max(1, logRef))) : 0.04;

    const tier =
      simMode === 'sandbox' || snapshot?.isHypothetical || pA.qualityTag === 'HYPOTHETICAL_MODEL' || pB.qualityTag === 'HYPOTHETICAL_MODEL'
        ? ACCURACY_TIERS.HYPOTHETICAL
        : resA.tier === ACCURACY_TIERS.EDUCATIONAL_VISUAL || resB.tier === ACCURACY_TIERS.EDUCATIONAL_VISUAL
          ? ACCURACY_TIERS.EDUCATIONAL_VISUAL
          : ACCURACY_TIERS.WEAK_FIELD_APPROX;

    return createScienceResult({
      value: {
        idA,
        idB,
        sameBody: idA === idB,
        epochLabel: pA.epochLabel,
        simMode,
        profileA: pA,
        profileB: pB,
        ratiosAtoB: {
          radius: safeFinite(rRatio),
          surfaceArea: safeFinite(areaRatio),
          volume: safeFinite(volRatio),
          mass: safeRatio(phA.mass_kg, phB.mass_kg),
          density: safeRatio(phA.meanDensity_kgm3, phB.meanDensity_kgm3),
          surfaceGravity: safeRatio(phA.surfaceGravity_ms2, phB.surfaceGravity_ms2),
          escapeSpeed: safeRatio(phA.escapeVelocity_kms, phB.escapeVelocity_kms),
          rotationPeriod: safeRatio(rotPeriodA, rotPeriodB),
          semiMajorAxis: safeRatio(obA.semiMajor_AU, obB.semiMajor_AU),
          orbitalPeriod: safeRatio(obA.orbitalPeriod_days, obB.orbitalPeriod_days),
          helioDistance: safeRatio(obA.helioDist_AU, obB.helioDist_AU),
          orbitalSpeed: safeRatio(obA.speed_kms, obB.speed_kms),
          solarIrradiance: safeRatio(rlA.solarIrradiance_Wm2, rlB.solarIrradiance_Wm2),
        },
        deltasAminusB: {
          axialTilt_deg: safeDiff(phA.axialTilt_deg, phB.axialTilt_deg),
          eccentricity: safeDiff(obA.eccentricity, obB.eccentricity),
          inclination_deg: safeDiff(obA.inclination_deg, obB.inclination_deg),
          orbitalSpeed_kms: safeDiff(obA.speed_kms, obB.speed_kms),
          clockOffset_usPerDay: safeDiff(rlA.orbitalClockOffset_usPerDay, rlB.orbitalClockOffset_usPerDay),
        },
        liveGeometry: {
          separation_km: safeFinite(separation_km),
          separation_AU: safeFinite(separation_AU),
          oneWayLight_s: safeFinite(oneWayLight_s),
          roundTripLight_s: safeFinite(roundTripLight_s),
          relSpeedVector_kms: safeFinite(relSpeedVector_kms),
          radialRate_kms: safeFinite(radialRate_kms),
          radialStatus,
        },
        scaleGraphicSpec: {
          linearFracA: safeFinite(linearFracA) ?? 1,
          linearFracB: safeFinite(linearFracB) ?? 1,
          logFracA: safeFinite(logFracA) ?? 0.5,
          logFracB: safeFinite(logFracB) ?? 0.5,
          colorA: pA.colorHex,
          colorB: pB.colorHex,
          extremeRatio: rRatio !== null && (rRatio > 80 || rRatio < 1 / 80),
        },
      },
      unit: 'Ratios / SI / AU / km/s / us/day',
      tier,
      exaggerationFactor: tier === ACCURACY_TIERS.EDUCATIONAL_VISUAL ? 1 : null,
      scientificLevel: simMode === 'sandbox' ? 5 : 2,
      model: 'timeflow-cross-object-comparison',
      validRange: 'Cross-category comparison across ephemeris/N-body/sandbox states & curated baseline data',
      approximationNote:
        'Computes exact Euclidean 3D vector separation, radial rate, light-lag, gravity/escape ratios, and discloses extreme sub-pixel linear size disparities honestly.',
      sourceRef: 'RelativMap TIMEFLOW Profiles + JPL/IAU Ephemerides',
      representation: REPRESENTATIONS.MEASUREMENT,
    });
  }

  return Object.freeze({
    hasProfile,
    listProfileIds,
    getRawProfile: (bodyId) => profileMap[bodyId] ?? null,
    getProfilesMap: () => profileMap,
    buildObjectProfile,
    compareObjectProfiles,
  });
}
