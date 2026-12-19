/**
 * Symplectic & 1PN Post-Newtonian N-Body Gravitation Engine (pure, DOM-free).
 * Operates on preallocated Float64Array coordinate/velocity pools inside SI units (m, m/s, m^3/s^2).
 * Integrators:
 *  - 'yoshida4': 4th-order symmetric symplectic composition (3 force loops/step, time-reversible, zero secular drift).
 *  - 'verlet':   2nd-order symplectic Velocity Verlet Kick-Drift-Kick (1 force loop/step, time-reversible).
 *  - 'rk4':      Classical non-symplectic Runge-Kutta 4 (for drift contrast).
 *  - 'rk45':     Adaptive Dormand-Prince 5(4) for close planetary encounters / eccentric comets.
 */

import { ACCURACY_TIERS, REPRESENTATIONS, deepFreeze, createScienceResult } from '../accuracy.js';
import { assertFinite, assertNonNegative, assertPositive, PhysicsValidationError } from '../errors.js';

export const MAX_NBODY_BODIES = 32;

export const SANDBOX_SPAWN_TEMPLATES = deepFreeze([
  { id: 'asteroid', label: 'Asteroid', kind: 'asteroid', radius_m: 1.5e5, gm_m3s2: 6.0e10, colorHex: '#94A3B8', note: 'Sub-planet minor body' },
  { id: 'moon', label: 'Moon-Size', kind: 'moon', radius_m: 1.737e6, gm_m3s2: 4.9028e12, colorHex: '#CBD5E1', note: '1.0 M_Moon lunar mass' },
  { id: 'earth-like', label: 'Earth-Like', kind: 'planet', radius_m: 6.371e6, gm_m3s2: 3.9860044e14, colorHex: '#38BDF8', note: '1.0 M_Earth terrestrial body' },
  { id: 'gas-giant', label: 'Super-Jupiter', kind: 'planet', radius_m: 7.149e7, gm_m3s2: 3.800595e17, colorHex: '#F59E0B', note: '3.0 M_Jupiter strong perturber' },
  { id: 'brown-dwarf', label: 'Brown Dwarf', kind: 'planet', radius_m: 7.2e7, gm_m3s2: 1.900298e18, colorHex: '#F43F5E', note: '15 M_Jupiter substellar object' },
  { id: 'mini-star', label: 'Red Dwarf 0.15 M☉', kind: 'star', radius_m: 1.3e8, gm_m3s2: 1.990677e19, colorHex: '#FB7185', note: '0.15 M_Sun companion star' },
]);

// Yoshida (1990) 4th-order symplectic composition constants
const CBRT2 = Math.cbrt(2);
const YOS_W1 = 1 / (2 - CBRT2);
const YOS_W0 = -CBRT2 / (2 - CBRT2);
const YOS_C = [0.5 * YOS_W1, 0.5 * (YOS_W0 + YOS_W1), 0.5 * (YOS_W0 + YOS_W1), 0.5 * YOS_W1];
const YOS_D = [YOS_W1, YOS_W0, YOS_W1];

// Dormand-Prince RK45 Butcher tableau
const DP_A = [
  [],
  [1 / 5],
  [3 / 40, 9 / 40],
  [44 / 45, -56 / 15, 32 / 9],
  [19372 / 6561, -25360 / 2187, 64448 / 6561, -212 / 729],
  [9017 / 3168, -355 / 33, 46732 / 5247, 49 / 176, -5103 / 18656],
  [35 / 384, 0, 500 / 1113, 125 / 192, -2187 / 6784, 11 / 84],
];
const DP_E = [71 / 57600, 0, -71 / 16695, 71 / 1920, -17253 / 339200, 22 / 525, -1 / 40];

export const NBODY_PRESETS = deepFreeze([
  {
    id: 'sun-earth-moon',
    name: 'Sun – Earth – Moon (3-Body)',
    bodyIds: ['sun', 'earth', 'moon'],
    defaultDt_s: 1800, // 30 min resolves 27.3 d Moon orbit (~1300 steps/orbit)
    scaleModeHint: 'enhanced',
    viewPresetHint: 'solar-overview',
    hypothetical: false,
    note: 'Coupled solar tidal perturbations on the Earth-Moon binary integrated with 30-min symplectic sub-steps.',
  },
  {
    id: 'inner-solar-1pn',
    name: 'Inner Solar System + 1PN GR',
    bodyIds: ['sun', 'mercury', 'venus', 'earth', 'mars'],
    defaultDt_s: 21600, // 6 hours (~352 steps per Mercury orbit; keeps Yoshida-4 < 1e-9 even across eccentric perihelion)
    scaleModeHint: 'enhanced',
    viewPresetHint: 'solar-overview',
    default1PN: true,
    hypothetical: false,
    note: 'Mercury through Mars under mutual Newtonian gravity plus optional 1PN solar GR precession (+42.98"/century).',
  },
  {
    id: 'giant-planets-5-2',
    name: 'Outer Giants (Jupiter–Saturn 5:2)',
    bodyIds: ['sun', 'jupiter', 'saturn', 'uranus', 'neptune'],
    defaultDt_s: 86400 * 3, // 3 days (~1440 steps per Jupiter orbit)
    scaleModeHint: 'enhanced',
    viewPresetHint: 'outer-system',
    hypothetical: false,
    note: 'Shows the Great Inequality 5:2 gravitational coupling and Sun SSB wobble around the barycenter.',
  },
  {
    id: 'galilean-resonance',
    name: 'Jovian Galilean Moons (1:2:4 Laplace)',
    bodyIds: ['jupiter', 'io', 'europa', 'ganymede', 'callisto'],
    defaultDt_s: 900, // 15 min resolves 1.77 d Io orbit (~170 steps/orbit)
    scaleModeHint: 'local',
    viewPresetHint: 'jovian-system',
    focusId: 'jupiter',
    hypothetical: false,
    note: 'Io, Europa, and Ganymede exchange resonant tidal torques in a 4:2:1 mean-motion lock.',
  },
  {
    id: 'sandbox-eccentric-jupiter',
    name: 'Sandbox: Eccentric 3× Jupiter',
    bodyIds: ['sun', 'mercury', 'earth', 'mars', 'jupiter'],
    defaultDt_s: 43200,
    scaleModeHint: 'enhanced',
    viewPresetHint: 'solar-overview',
    hypothetical: true,
    overrides: { jupiter: { massMult: 3.0, speedMult: 0.72 } },
    note: 'Hypothetical heavy eccentric Jupiter scattering inner terrestrial orbits cleanly separated from catalog predictions.',
  },
  {
    id: 'apophis-2029',
    name: 'Apophis April 2029 Flyby Deflection Lab',
    bodyIds: ['sun', 'earth', 'moon', 'apophis'],
    defaultEpochJD: 2462236.5,
    earlyEpochJD: 2461875.5,
    defaultDt_s: 300,
    scaleModeHint: 'local',
    viewPresetHint: 'closeup-selected',
    focusId: 'apophis',
    hypothetical: false,
    note: 'Sun + Earth + Moon + (99942) Apophis integrated across the April 2029 flyby encounter; test 1 cm/s vs 1 m/s deflections and compare 4-day vs 1-year early leverage.',
  },
]);

function readConst(constants, key, fallback) {
  const entry = constants?.[key];
  if (entry && typeof entry === 'object' && Number.isFinite(entry.value)) return entry.value;
  if (typeof entry === 'number' && Number.isFinite(entry)) return entry;
  return fallback;
}

function normalizeSplitLocal(jdInt, dayFrac = 0) {
  const wholeFromInt = Math.floor(jdInt);
  let frac = dayFrac + (jdInt - wholeFromInt);
  const extra = Math.floor(frac);
  let whole = wholeFromInt + extra;
  frac -= extra;
  if (frac >= 1.0) {
    whole += 1;
    frac = 0;
  } else if (frac < 0) {
    whole -= 1;
    frac += 1;
  }
  return { jdInt: whole, dayFrac: frac === 0 ? 0 : frac };
}

function toSplitLocal(jdOrSplit = 2451545.0) {
  if (jdOrSplit && typeof jdOrSplit === 'object' && 'jdInt' in jdOrSplit) {
    assertFinite(jdOrSplit.jdInt, 'splitEpoch.jdInt');
    assertFinite(jdOrSplit.dayFrac ?? 0, 'splitEpoch.dayFrac');
    return normalizeSplitLocal(jdOrSplit.jdInt, jdOrSplit.dayFrac ?? 0);
  }
  assertFinite(jdOrSplit, 'jdTdb');
  return normalizeSplitLocal(Math.floor(jdOrSplit), jdOrSplit - Math.floor(jdOrSplit));
}

function advanceSplitLocal(split, deltaSec, dayS) {
  const wholeDays = Math.trunc(deltaSec / dayS);
  const remSec = deltaSec - wholeDays * dayS;
  return normalizeSplitLocal(split.jdInt + wholeDays, split.dayFrac + remSec / dayS);
}

export function createNBodyModule(constants = {}, ephemerisModule = null) {
  const G = readConst(constants, 'G', 6.6743e-11);
  const c = readConst(constants, 'c', 299792458);
  const c2 = c * c;
  const auM = readConst(constants, 'AU', 149597870700);
  const dayS = readConst(constants, 'day_s', 86400);
  const gmSun = readConst(constants, 'GM_sun', 1.32712440018e20);
  const MAX_TEST_PARTICLES = 128;

  /**
   * Compute Newtonian + optional 1PN accelerations on massless test particles
   * sourced only by the N massive bodies (O(N * P), zero mutual particle forces).
   */
  function computeTestParticleAccInto(
    mCount,
    mPos,
    mVel,
    mGm,
    tpCount,
    tpPos,
    tpVel,
    tpAccOut,
    { softening_m = 0, include1PN = false, centralIndex = 0 } = {},
  ) {
    if (!tpCount || tpCount <= 0) return;
    tpAccOut.fill(0, 0, tpCount * 3);
    const eps2 = softening_m * softening_m;

    for (let p = 0; p < tpCount; p += 1) {
      const p3 = p * 3;
      const px = tpPos[p3];
      const py = tpPos[p3 + 1];
      const pz = tpPos[p3 + 2];
      let ax = 0;
      let ay = 0;
      let az = 0;

      for (let j = 0; j < mCount; j += 1) {
        const gmj = mGm[j];
        if (gmj <= 0) continue;
        const j3 = j * 3;
        const dx = mPos[j3] - px;
        const dy = mPos[j3 + 1] - py;
        const dz = mPos[j3 + 2] - pz;
        const r2 = dx * dx + dy * dy + dz * dz + eps2;
        const invR = 1 / Math.sqrt(r2);
        const f = gmj * invR * invR * invR;
        ax += dx * f;
        ay += dy * f;
        az += dz * f;
      }

      if (include1PN && centralIndex >= 0 && centralIndex < mCount && mGm[centralIndex] > 0) {
        const s3 = centralIndex * 3;
        const muCent = mGm[centralIndex];
        const rx = px - mPos[s3];
        const ry = py - mPos[s3 + 1];
        const rz = pz - mPos[s3 + 2];
        const vx = tpVel[p3] - mVel[s3];
        const vy = tpVel[p3 + 1] - mVel[s3 + 1];
        const vz = tpVel[p3 + 2] - mVel[s3 + 2];
        const r2 = rx * rx + ry * ry + rz * rz + eps2;
        const r = Math.sqrt(r2);
        const v2 = vx * vx + vy * vy + vz * vz;
        const rDotV = rx * vx + ry * vy + rz * vz;
        const fac = muCent / (c2 * r2 * r);
        const radialCoeff = (4 * muCent) / r - v2;
        const velCoeff = 4 * rDotV;
        ax += fac * (radialCoeff * rx + velCoeff * vx);
        ay += fac * (radialCoeff * ry + velCoeff * vy);
        az += fac * (radialCoeff * rz + velCoeff * vz);
      }

      tpAccOut[p3] = ax;
      tpAccOut[p3 + 1] = ay;
      tpAccOut[p3 + 2] = az;
    }
  }

  function computeTestParticleProperRateInto(mCount, mPos, mGm, tpCount, tpPos, tpVel, softening_m, outRate) {
    if (!tpCount || tpCount <= 0) return;
    const eps2 = softening_m * softening_m;
    outRate.fill(0, 0, tpCount);
    for (let p = 0; p < tpCount; p += 1) {
      const p3 = p * 3;
      const vx = tpVel[p3];
      const vy = tpVel[p3 + 1];
      const vz = tpVel[p3 + 2];
      const v2 = vx * vx + vy * vy + vz * vz;
      let phi = 0;
      for (let j = 0; j < mCount; j += 1) {
        if (mGm[j] <= 0) continue;
        const j3 = j * 3;
        const dx = mPos[j3] - tpPos[p3];
        const dy = mPos[j3 + 1] - tpPos[p3 + 1];
        const dz = mPos[j3 + 2] - tpPos[p3 + 2];
        const r = Math.sqrt(dx * dx + dy * dy + dz * dz + eps2);
        if (r > 0) phi += mGm[j] / r;
      }
      outRate[p] = -(phi + 0.5 * v2) / c2;
    }
  }

  function createTpScratch(cap = MAX_TEST_PARTICLES) {
    const len3 = cap * 3;
    return {
      acc: new Float64Array(len3),
      k1r: new Float64Array(len3),
      k1v: new Float64Array(len3),
      k2r: new Float64Array(len3),
      k2v: new Float64Array(len3),
      k3r: new Float64Array(len3),
      k3v: new Float64Array(len3),
      k4r: new Float64Array(len3),
      k4v: new Float64Array(len3),
      k5r: new Float64Array(len3),
      k5v: new Float64Array(len3),
      k6r: new Float64Array(len3),
      k6v: new Float64Array(len3),
      k7r: new Float64Array(len3),
      k7v: new Float64Array(len3),
      tmpR: new Float64Array(len3),
      tmpV: new Float64Array(len3),
      tauRate0: new Float64Array(cap),
      tauRate1: new Float64Array(cap),
    };
  }

  /**
   * Compute pairwise Newtonian gravitational + optional 1PN Solar General Relativistic accelerations
   * in pure Float64Arrays without allocations.
   */
  function computeAccelerationsInto(
    n,
    pos,
    vel,
    gm,
    accOut,
    { softening_m = 0, include1PN = false, centralIndex = 0 } = {},
  ) {
    accOut.fill(0, 0, n * 3);
    const eps2 = softening_m * softening_m;
    let minPairSq = Infinity;

    for (let i = 0; i < n; i += 1) {
      const i3 = i * 3;
      const xi = pos[i3];
      const yi = pos[i3 + 1];
      const zi = pos[i3 + 2];
      const gmi = gm[i];

      for (let j = i + 1; j < n; j += 1) {
        const j3 = j * 3;
        const dx = pos[j3] - xi;
        const dy = pos[j3 + 1] - yi;
        const dz = pos[j3 + 2] - zi;
        const r2 = dx * dx + dy * dy + dz * dz + eps2;
        if (r2 < minPairSq) minPairSq = r2;
        const invR = 1 / Math.sqrt(r2);
        const invR3 = invR * invR * invR;

        const gmiInvR3 = gmi * invR3;
        const gmjInvR3 = gm[j] * invR3;

        accOut[i3] += dx * gmjInvR3;
        accOut[i3 + 1] += dy * gmjInvR3;
        accOut[i3 + 2] += dz * gmjInvR3;

        accOut[j3] -= dx * gmiInvR3;
        accOut[j3 + 1] -= dy * gmiInvR3;
        accOut[j3 + 2] -= dz * gmiInvR3;
      }
    }

    // Optional Einstein-Infeld-Hoffmann 1PN acceleration due to dominant central mass (Sun)
    if (include1PN && centralIndex >= 0 && centralIndex < n && gm[centralIndex] > 0) {
      const s3 = centralIndex * 3;
      const muCent = gm[centralIndex];
      for (let i = 0; i < n; i += 1) {
        if (i === centralIndex) continue;
        const i3 = i * 3;
        const rx = pos[i3] - pos[s3];
        const ry = pos[i3 + 1] - pos[s3 + 1];
        const rz = pos[i3 + 2] - pos[s3 + 2];
        const vx = vel[i3] - vel[s3];
        const vy = vel[i3 + 1] - vel[s3 + 1];
        const vz = vel[i3 + 2] - vel[s3 + 2];

        const r2 = rx * rx + ry * ry + rz * rz + eps2;
        const r = Math.sqrt(r2);
        const v2 = vx * vx + vy * vy + vz * vz;
        const rDotV = rx * vx + ry * vy + rz * vz;

        const fac = muCent / (c2 * r2 * r);
        const radialCoeff = (4 * muCent) / r - v2;
        const velCoeff = 4 * rDotV;

        const axPN = fac * (radialCoeff * rx + velCoeff * vx);
        const ayPN = fac * (radialCoeff * ry + velCoeff * vy);
        const azPN = fac * (radialCoeff * rz + velCoeff * vz);

        accOut[i3] += axPN;
        accOut[i3 + 1] += ayPN;
        accOut[i3 + 2] += azPN;
      }
    }

    return Math.sqrt(minPairSq);
  }

  /**
   * Compute total energy E = K + U and angular momentum L around origin in Float64 precision.
   * Since GM_i = G * m_i, multiplying G*E yields cleaner scaling E_G = sum(0.5*GM_i*v^2) - sum(GM_i*GM_j/r_ij),
   * and converting by 1/G recovers SI Joules exact to Float64 precision.
   */
  function computeConservedQuantities(pos, vel, gm, n, softening_m = 0) {
    let kinScaled = 0;
    let potScaled = 0;
    let lxScaled = 0;
    let lyScaled = 0;
    let lzScaled = 0;
    const eps2 = softening_m * softening_m;

    for (let i = 0; i < n; i += 1) {
      const i3 = i * 3;
      const gmi = gm[i];
      const rx = pos[i3];
      const ry = pos[i3 + 1];
      const rz = pos[i3 + 2];
      const vx = vel[i3];
      const vy = vel[i3 + 1];
      const vz = vel[i3 + 2];

      kinScaled += 0.5 * gmi * (vx * vx + vy * vy + vz * vz);
      lxScaled += gmi * (ry * vz - rz * vy);
      lyScaled += gmi * (rz * vx - rx * vz);
      lzScaled += gmi * (rx * vy - ry * vx);

      for (let j = i + 1; j < n; j += 1) {
        const j3 = j * 3;
        const dx = pos[j3] - rx;
        const dy = pos[j3 + 1] - ry;
        const dz = pos[j3 + 2] - rz;
        const r = Math.sqrt(dx * dx + dy * dy + dz * dz + eps2);
        if (r > 0) potScaled -= (gmi * gm[j]) / r;
      }
    }

    return {
      totalEnergy_J: (kinScaled + potScaled) / G,
      kinetic_J: kinScaled / G,
      potential_J: potScaled / G,
      angularMomentum: [lxScaled / G, lyScaled / G, lzScaled / G],
      angularMomentumMag: Math.hypot(lxScaled, lyScaled, lzScaled) / G,
    };
  }

  /**
   * Initialize an N-body simulation state from an array of body descriptors:
   * [{ id, name, kind, radius_m, gm_m3s2, colorHex, isArtificial?, rVec, vVec }]
   */
  function createSimulation({
    bodies = [],
    jdTdb = 2460676.5,
    integrator = 'yoshida4',
    dt_s = 43200,
    include1PN = false,
    softening_m = 0,
    isHypothetical = false,
    centerBarycenter = true,
    centralIndex = 0,
  } = {}) {
    if (!Array.isArray(bodies) || bodies.length < 2) {
      throw new PhysicsValidationError('TOO_FEW_BODIES', 'N-body simulation requires at least 2 bodies');
    }
    if (bodies.length > MAX_NBODY_BODIES) {
      throw new PhysicsValidationError('TOO_MANY_BODIES', `N-body cap is ${MAX_NBODY_BODIES} bodies for mobile budget`);
    }
    if (!['yoshida4', 'verlet', 'rk45', 'rk4'].includes(integrator)) {
      throw new PhysicsValidationError('INVALID_INTEGRATOR', `Unsupported integrator "${integrator}"`);
    }
    assertPositive(dt_s, 'dt_s');
    assertNonNegative(softening_m, 'softening_m');
    const splitEpoch = toSplitLocal(jdTdb);
    const jdScalar = splitEpoch.jdInt + splitEpoch.dayFrac;

    const n = bodies.length;
    const pos = new Float64Array(n * 3);
    const vel = new Float64Array(n * 3);
    const gm = new Float64Array(n);
    const properDiff_s = new Float64Array(n);
    const meta = bodies.map((b, i) => {
      assertNonNegative(b.gm_m3s2 ?? 0, `bodies[${i}].gm_m3s2`);
      gm[i] = b.gm_m3s2 ?? 0;
      pos[i * 3] = b.rVec[0];
      pos[i * 3 + 1] = b.rVec[1];
      pos[i * 3 + 2] = b.rVec[2];
      vel[i * 3] = b.vVec[0];
      vel[i * 3 + 1] = b.vVec[1];
      vel[i * 3 + 2] = b.vVec[2];
      return {
        id: String(b.id),
        name: String(b.name ?? b.id),
        kind: String(b.kind ?? 'planet'),
        radius_m: Number(b.radius_m ?? 1e6),
        gm_m3s2: gm[i],
        colorHex: String(b.colorHex ?? '#38BDF8'),
        isArtificial: Boolean(b.isArtificial),
        parentId: b.parentId ?? null,
      };
    });

    if (centerBarycenter) {
      let totMu = 0;
      let cmx = 0;
      let cmy = 0;
      let cmz = 0;
      let vmx = 0;
      let vmy = 0;
      let vmz = 0;
      for (let i = 0; i < n; i += 1) {
        const gmi = gm[i];
        totMu += gmi;
        cmx += gmi * pos[i * 3];
        cmy += gmi * pos[i * 3 + 1];
        cmz += gmi * pos[i * 3 + 2];
        vmx += gmi * vel[i * 3];
        vmy += gmi * vel[i * 3 + 1];
        vmz += gmi * vel[i * 3 + 2];
      }
      if (totMu > 0) {
        cmx /= totMu;
        cmy /= totMu;
        cmz /= totMu;
        vmx /= totMu;
        vmy /= totMu;
        vmz /= totMu;
        for (let i = 0; i < n; i += 1) {
          pos[i * 3] -= cmx;
          pos[i * 3 + 1] -= cmy;
          pos[i * 3 + 2] -= cmz;
          vel[i * 3] -= vmx;
          vel[i * 3 + 1] -= vmy;
          vel[i * 3 + 2] -= vmz;
        }
      }
    }

    const len3 = n * 3;
    const scratch = {
      acc: new Float64Array(len3),
      k1r: new Float64Array(len3),
      k1v: new Float64Array(len3),
      k2r: new Float64Array(len3),
      k2v: new Float64Array(len3),
      k3r: new Float64Array(len3),
      k3v: new Float64Array(len3),
      k4r: new Float64Array(len3),
      k4v: new Float64Array(len3),
      k5r: new Float64Array(len3),
      k5v: new Float64Array(len3),
      k6r: new Float64Array(len3),
      k6v: new Float64Array(len3),
      k7r: new Float64Array(len3),
      k7v: new Float64Array(len3),
      tmpR: new Float64Array(len3),
      tmpV: new Float64Array(len3),
      tauRate0: new Float64Array(n),
      tauRate1: new Float64Array(n),
    };

    const initialConserved = computeConservedQuantities(pos, vel, gm, n, softening_m);
    const minPair0 = computeAccelerationsInto(n, pos, vel, gm, scratch.acc, { softening_m, include1PN, centralIndex });

    const sim = {
      n,
      meta,
      gm,
      pos,
      vel,
      properDiff_s,
      scratch,
      tpCount: 0,
      tpMax: MAX_TEST_PARTICLES,
      tpMeta: [],
      tpPos: new Float64Array(MAX_TEST_PARTICLES * 3),
      tpVel: new Float64Array(MAX_TEST_PARTICLES * 3),
      tpProperDiff_s: new Float64Array(MAX_TEST_PARTICLES),
      tpScratch: createTpScratch(MAX_TEST_PARTICLES),
      splitEpoch,
      jdTdb: jdScalar,
      elapsedSim_s: 0,
      stepCount: 0,
      integrator,
      dt_s,
      include1PN: Boolean(include1PN),
      softening_m,
      isHypothetical: Boolean(isHypothetical),
      centralIndex,
      E0_J: initialConserved.totalEnergy_J,
      L0_mag: initialConserved.angularMomentumMag,
      minPair_m: minPair0,
      maxEnergyDriftRel: 0,
    };
    return sim;
  }

  function createSimulationFromPreset(presetId = 'inner-solar-1pn', jdTdb = 2451545.0, overrides = {}) {
    if (!ephemerisModule) {
      throw new PhysicsValidationError('MISSING_DEPENDENCY', 'ephemerisModule required to initialize N-body preset');
    }
    const splitEpoch = toSplitLocal(jdTdb);
    const preset = NBODY_PRESETS.find((p) => p.id === presetId) ?? NBODY_PRESETS[1];
    const ephemSnap = ephemerisModule.getAllStatesAtEpoch(splitEpoch, { frameOrigin: 'helio' }).value;

    const bodies = preset.bodyIds.map((id) => {
      const cat = ephemerisModule.getBody(id);
      const st = ephemSnap.bodies[id];
      const ov = { ...(preset.overrides?.[id] ?? {}), ...(overrides.bodyOverrides?.[id] ?? {}) };
      const massMult = ov.massMult ?? 1;
      const speedMult = ov.speedMult ?? 1;
      return {
        id: cat.id,
        name: cat.name,
        kind: cat.kind,
        radius_m: cat.radius_m,
        gm_m3s2: cat.gm_m3s2 * massMult,
        colorHex: cat.colorHex,
        isArtificial: Boolean(cat.isArtificial),
        parentId: cat.parentId,
        rVec: [...st.rVec],
        vVec: [st.vVec[0] * speedMult, st.vVec[1] * speedMult, st.vVec[2] * speedMult],
      };
    });

    const sim = createSimulation({
      bodies,
      jdTdb: splitEpoch,
      integrator: overrides.integrator ?? 'yoshida4',
      dt_s: overrides.dt_s ?? preset.defaultDt_s,
      include1PN: overrides.include1PN ?? Boolean(preset.default1PN),
      softening_m: overrides.softening_m ?? 0,
      isHypothetical: Boolean(preset.hypothetical || overrides.isHypothetical),
      centralIndex: 0,
    });
    sim.presetId = preset.id;
    sim.presetName = preset.name;
    sim.presetNote = preset.note;
    return sim;
  }

  function stepVerlet(sim, h) {
    const { n, pos, vel, gm, scratch, softening_m, include1PN, centralIndex, tpCount = 0, tpPos, tpVel, tpScratch } = sim;
    const acc = scratch.acc;
    const tpLen = tpCount * 3;
    const tpAcc = tpScratch?.acc;
    const halfH = 0.5 * h;
    for (let i = 0; i < n * 3; i += 1) {
      vel[i] += halfH * acc[i];
      pos[i] += h * vel[i];
    }
    for (let i = 0; i < tpLen; i += 1) {
      tpVel[i] += halfH * tpAcc[i];
      tpPos[i] += h * tpVel[i];
    }
    const minPair = computeAccelerationsInto(n, pos, vel, gm, acc, { softening_m, include1PN, centralIndex });
    if (tpCount > 0) {
      computeTestParticleAccInto(n, pos, vel, gm, tpCount, tpPos, tpVel, tpAcc, { softening_m, include1PN, centralIndex });
    }
    for (let i = 0; i < n * 3; i += 1) {
      vel[i] += halfH * acc[i];
    }
    for (let i = 0; i < tpLen; i += 1) {
      tpVel[i] += halfH * tpAcc[i];
    }
    return minPair;
  }

  function stepYoshida4(sim, h) {
    const { n, pos, vel, gm, scratch, softening_m, include1PN, centralIndex, tpCount = 0, tpPos, tpVel, tpScratch } = sim;
    const acc = scratch.acc;
    const tpAcc = tpScratch?.acc;
    const len = n * 3;
    const tpLen = tpCount * 3;
    let minPair = sim.minPair_m;

    for (let i = 0; i < len; i += 1) pos[i] += YOS_C[0] * h * vel[i];
    for (let i = 0; i < tpLen; i += 1) tpPos[i] += YOS_C[0] * h * tpVel[i];
    for (let s = 0; s < 3; s += 1) {
      minPair = computeAccelerationsInto(n, pos, vel, gm, acc, { softening_m, include1PN, centralIndex });
      if (tpCount > 0) {
        computeTestParticleAccInto(n, pos, vel, gm, tpCount, tpPos, tpVel, tpAcc, { softening_m, include1PN, centralIndex });
      }
      const dH = YOS_D[s] * h;
      const cNext = YOS_C[s + 1] * h;
      for (let i = 0; i < len; i += 1) {
        vel[i] += dH * acc[i];
        pos[i] += cNext * vel[i];
      }
      for (let i = 0; i < tpLen; i += 1) {
        tpVel[i] += dH * tpAcc[i];
        tpPos[i] += cNext * tpVel[i];
      }
    }
    // Refresh acc at final state so callers/switches see up-to-date acceleration
    minPair = computeAccelerationsInto(n, pos, vel, gm, acc, { softening_m, include1PN, centralIndex });
    if (tpCount > 0) {
      computeTestParticleAccInto(n, pos, vel, gm, tpCount, tpPos, tpVel, tpAcc, { softening_m, include1PN, centralIndex });
    }
    return minPair;
  }

  function stepRK4(sim, h) {
    const { n, pos, vel, gm, scratch, softening_m, include1PN, centralIndex, tpCount = 0, tpPos, tpVel, tpScratch } = sim;
    const { k1r, k1v, k2r, k2v, k3r, k3v, k4r, k4v, tmpR, tmpV, acc } = scratch;
    const len = n * 3;
    const tpLen = tpCount * 3;

    computeAccelerationsInto(n, pos, vel, gm, k1v, { softening_m, include1PN, centralIndex });
    for (let i = 0; i < len; i += 1) {
      k1r[i] = vel[i];
      tmpR[i] = pos[i] + 0.5 * h * k1r[i];
      tmpV[i] = vel[i] + 0.5 * h * k1v[i];
    }
    if (tpCount > 0) {
      computeTestParticleAccInto(n, pos, vel, gm, tpCount, tpPos, tpVel, tpScratch.k1v, { softening_m, include1PN, centralIndex });
      for (let i = 0; i < tpLen; i += 1) {
        tpScratch.k1r[i] = tpVel[i];
        tpScratch.tmpR[i] = tpPos[i] + 0.5 * h * tpScratch.k1r[i];
        tpScratch.tmpV[i] = tpVel[i] + 0.5 * h * tpScratch.k1v[i];
      }
    }

    computeAccelerationsInto(n, tmpR, tmpV, gm, k2v, { softening_m, include1PN, centralIndex });
    if (tpCount > 0) {
      computeTestParticleAccInto(n, tmpR, tmpV, gm, tpCount, tpScratch.tmpR, tpScratch.tmpV, tpScratch.k2v, { softening_m, include1PN, centralIndex });
      for (let i = 0; i < tpLen; i += 1) {
        tpScratch.k2r[i] = tpScratch.tmpV[i];
        tpScratch.tmpR[i] = tpPos[i] + 0.5 * h * tpScratch.k2r[i];
        tpScratch.tmpV[i] = tpVel[i] + 0.5 * h * tpScratch.k2v[i];
      }
    }
    for (let i = 0; i < len; i += 1) {
      k2r[i] = tmpV[i];
      tmpR[i] = pos[i] + 0.5 * h * k2r[i];
      tmpV[i] = vel[i] + 0.5 * h * k2v[i];
    }

    computeAccelerationsInto(n, tmpR, tmpV, gm, k3v, { softening_m, include1PN, centralIndex });
    if (tpCount > 0) {
      computeTestParticleAccInto(n, tmpR, tmpV, gm, tpCount, tpScratch.tmpR, tpScratch.tmpV, tpScratch.k3v, { softening_m, include1PN, centralIndex });
      for (let i = 0; i < tpLen; i += 1) {
        tpScratch.k3r[i] = tpScratch.tmpV[i];
        tpScratch.tmpR[i] = tpPos[i] + h * tpScratch.k3r[i];
        tpScratch.tmpV[i] = tpVel[i] + h * tpScratch.k3v[i];
      }
    }
    for (let i = 0; i < len; i += 1) {
      k3r[i] = tmpV[i];
      tmpR[i] = pos[i] + h * k3r[i];
      tmpV[i] = vel[i] + h * k3v[i];
    }

    const minPair = computeAccelerationsInto(n, tmpR, tmpV, gm, k4v, { softening_m, include1PN, centralIndex });
    if (tpCount > 0) {
      computeTestParticleAccInto(n, tmpR, tmpV, gm, tpCount, tpScratch.tmpR, tpScratch.tmpV, tpScratch.k4v, { softening_m, include1PN, centralIndex });
      for (let i = 0; i < tpLen; i += 1) {
        tpScratch.k4r[i] = tpScratch.tmpV[i];
        tpPos[i] += (h / 6) * (tpScratch.k1r[i] + 2 * tpScratch.k2r[i] + 2 * tpScratch.k3r[i] + tpScratch.k4r[i]);
        tpVel[i] += (h / 6) * (tpScratch.k1v[i] + 2 * tpScratch.k2v[i] + 2 * tpScratch.k3v[i] + tpScratch.k4v[i]);
      }
    }
    for (let i = 0; i < len; i += 1) {
      k4r[i] = tmpV[i];
      pos[i] += (h / 6) * (k1r[i] + 2 * k2r[i] + 2 * k3r[i] + k4r[i]);
      vel[i] += (h / 6) * (k1v[i] + 2 * k2v[i] + 2 * k3v[i] + k4v[i]);
    }
    computeAccelerationsInto(n, pos, vel, gm, acc, { softening_m, include1PN, centralIndex });
    if (tpCount > 0) {
      computeTestParticleAccInto(n, pos, vel, gm, tpCount, tpPos, tpVel, tpScratch.acc, { softening_m, include1PN, centralIndex });
    }
    return minPair;
  }

  function stepRK45Adaptive(sim, targetDt_s, relTol = 1e-10) {
    const { n, pos, vel, gm, scratch, softening_m, include1PN, centralIndex, tpCount = 0, tpPos, tpVel, tpScratch } = sim;
    const { k1r, k1v, k2r, k2v, k3r, k3v, k4r, k4v, k5r, k5v, k6r, k6v, k7r, k7v, tmpR, tmpV } = scratch;
    const len = n * 3;
    const tpLen = tpCount * 3;
    let remaining = targetDt_s;
    let minPair = sim.minPair_m;
    let h = targetDt_s;
    const dir = Math.sign(targetDt_s) || 1;
    let guard = 0;

    while (Math.abs(remaining) > 1e-9 && guard < 120) {
      guard += 1;
      if (Math.abs(h) > Math.abs(remaining)) h = remaining;

      computeAccelerationsInto(n, pos, vel, gm, k1v, { softening_m, include1PN, centralIndex });
      for (let i = 0; i < len; i += 1) k1r[i] = vel[i];
      if (tpCount > 0) {
        computeTestParticleAccInto(n, pos, vel, gm, tpCount, tpPos, tpVel, tpScratch.k1v, { softening_m, include1PN, centralIndex });
        for (let i = 0; i < tpLen; i += 1) tpScratch.k1r[i] = tpVel[i];
      }

      const stage = (aRow, krOut, kvOut, tpKrOut, tpKvOut) => {
        for (let i = 0; i < len; i += 1) {
          let dr = 0;
          let dv = 0;
          if (aRow[0]) { dr += aRow[0] * k1r[i]; dv += aRow[0] * k1v[i]; }
          if (aRow[1]) { dr += aRow[1] * k2r[i]; dv += aRow[1] * k2v[i]; }
          if (aRow[2]) { dr += aRow[2] * k3r[i]; dv += aRow[2] * k3v[i]; }
          if (aRow[3]) { dr += aRow[3] * k4r[i]; dv += aRow[3] * k4v[i]; }
          if (aRow[4]) { dr += aRow[4] * k5r[i]; dv += aRow[4] * k5v[i]; }
          if (aRow[5]) { dr += aRow[5] * k6r[i]; dv += aRow[5] * k6v[i]; }
          tmpR[i] = pos[i] + h * dr;
          tmpV[i] = vel[i] + h * dv;
          krOut[i] = tmpV[i];
        }
        if (tpCount > 0) {
          for (let i = 0; i < tpLen; i += 1) {
            let dr = 0;
            let dv = 0;
            if (aRow[0]) { dr += aRow[0] * tpScratch.k1r[i]; dv += aRow[0] * tpScratch.k1v[i]; }
            if (aRow[1]) { dr += aRow[1] * tpScratch.k2r[i]; dv += aRow[1] * tpScratch.k2v[i]; }
            if (aRow[2]) { dr += aRow[2] * tpScratch.k3r[i]; dv += aRow[2] * tpScratch.k3v[i]; }
            if (aRow[3]) { dr += aRow[3] * tpScratch.k4r[i]; dv += aRow[3] * tpScratch.k4v[i]; }
            if (aRow[4]) { dr += aRow[4] * tpScratch.k5r[i]; dv += aRow[4] * tpScratch.k5v[i]; }
            if (aRow[5]) { dr += aRow[5] * tpScratch.k6r[i]; dv += aRow[5] * tpScratch.k6v[i]; }
            tpScratch.tmpR[i] = tpPos[i] + h * dr;
            tpScratch.tmpV[i] = tpVel[i] + h * dv;
            tpKrOut[i] = tpScratch.tmpV[i];
          }
          computeTestParticleAccInto(n, tmpR, tmpV, gm, tpCount, tpScratch.tmpR, tpScratch.tmpV, tpKvOut, { softening_m, include1PN, centralIndex });
        }
        return computeAccelerationsInto(n, tmpR, tmpV, gm, kvOut, { softening_m, include1PN, centralIndex });
      };

      stage(DP_A[1], k2r, k2v, tpScratch?.k2r, tpScratch?.k2v);
      stage(DP_A[2], k3r, k3v, tpScratch?.k3r, tpScratch?.k3v);
      stage(DP_A[3], k4r, k4v, tpScratch?.k4r, tpScratch?.k4v);
      stage(DP_A[4], k5r, k5v, tpScratch?.k5r, tpScratch?.k5v);
      stage(DP_A[5], k6r, k6v, tpScratch?.k6r, tpScratch?.k6v);
      const mp = stage(DP_A[6], k7r, k7v, tpScratch?.k7r, tpScratch?.k7v);

      let maxErr = 0;
      for (let i = 0; i < len; i += 1) {
        const errR = Math.abs(h * (DP_E[0] * k1r[i] + DP_E[2] * k3r[i] + DP_E[3] * k4r[i] + DP_E[4] * k5r[i] + DP_E[5] * k6r[i] + DP_E[6] * k7r[i]));
        const errV = Math.abs(h * (DP_E[0] * k1v[i] + DP_E[2] * k3v[i] + DP_E[3] * k4v[i] + DP_E[4] * k5v[i] + DP_E[5] * k6v[i] + DP_E[6] * k7v[i]));
        const scaleR = Math.max(1e6, Math.abs(pos[i]));
        const scaleV = Math.max(1.0, Math.abs(vel[i]));
        maxErr = Math.max(maxErr, errR / (relTol * scaleR), errV / (relTol * scaleV));
      }
      for (let i = 0; i < tpLen; i += 1) {
        const errR = Math.abs(h * (DP_E[0] * tpScratch.k1r[i] + DP_E[2] * tpScratch.k3r[i] + DP_E[3] * tpScratch.k4r[i] + DP_E[4] * tpScratch.k5r[i] + DP_E[5] * tpScratch.k6r[i] + DP_E[6] * tpScratch.k7r[i]));
        const errV = Math.abs(h * (DP_E[0] * tpScratch.k1v[i] + DP_E[2] * tpScratch.k3v[i] + DP_E[3] * tpScratch.k4v[i] + DP_E[4] * tpScratch.k5v[i] + DP_E[5] * tpScratch.k6v[i] + DP_E[6] * tpScratch.k7v[i]));
        const scaleR = Math.max(1e6, Math.abs(tpPos[i]));
        const scaleV = Math.max(1.0, Math.abs(tpVel[i]));
        maxErr = Math.max(maxErr, errR / (relTol * scaleR), errV / (relTol * scaleV));
      }

      if (maxErr <= 1.0 || Math.abs(h) <= 1.0) {
        for (let i = 0; i < len; i += 1) {
          pos[i] += h * (DP_A[6][0] * k1r[i] + DP_A[6][2] * k3r[i] + DP_A[6][3] * k4r[i] + DP_A[6][4] * k5r[i] + DP_A[6][5] * k6r[i]);
          vel[i] += h * (DP_A[6][0] * k1v[i] + DP_A[6][2] * k3v[i] + DP_A[6][3] * k4v[i] + DP_A[6][4] * k5v[i] + DP_A[6][5] * k6v[i]);
        }
        for (let i = 0; i < tpLen; i += 1) {
          tpPos[i] += h * (DP_A[6][0] * tpScratch.k1r[i] + DP_A[6][2] * tpScratch.k3r[i] + DP_A[6][3] * tpScratch.k4r[i] + DP_A[6][4] * tpScratch.k5r[i] + DP_A[6][5] * tpScratch.k6r[i]);
          tpVel[i] += h * (DP_A[6][0] * tpScratch.k1v[i] + DP_A[6][2] * tpScratch.k3v[i] + DP_A[6][3] * tpScratch.k4v[i] + DP_A[6][4] * tpScratch.k5v[i] + DP_A[6][5] * tpScratch.k6v[i]);
        }
        remaining -= h;
        if (mp < minPair) minPair = mp;
        const fac = maxErr > 0 ? Math.min(2.5, 0.9 * Math.pow(maxErr, -0.2)) : 2.0;
        h = dir * Math.max(1.0, Math.abs(h) * fac);
      } else {
        const fac = Math.max(0.2, 0.9 * Math.pow(maxErr, -0.2));
        h = dir * Math.max(1.0, Math.abs(h) * fac);
      }
    }

    computeAccelerationsInto(n, pos, vel, gm, scratch.acc, { softening_m, include1PN, centralIndex });
    if (tpCount > 0) {
      computeTestParticleAccInto(n, pos, vel, gm, tpCount, tpPos, tpVel, tpScratch.acc, { softening_m, include1PN, centralIndex });
    }
    return minPair;
  }

  function computeProperRateInto(n, pos, vel, gm, softening_m, outRate) {
    const eps2 = softening_m * softening_m;
    outRate.fill(0, 0, n);
    for (let i = 0; i < n; i += 1) {
      const i3 = i * 3;
      const vx = vel[i3];
      const vy = vel[i3 + 1];
      const vz = vel[i3 + 2];
      const v2 = vx * vx + vy * vy + vz * vz;
      let phi = 0;
      for (let j = 0; j < n; j += 1) {
        if (j === i || gm[j] <= 0) continue;
        const j3 = j * 3;
        const dx = pos[j3] - pos[i3];
        const dy = pos[j3 + 1] - pos[i3 + 1];
        const dz = pos[j3 + 2] - pos[i3 + 2];
        const r = Math.sqrt(dx * dx + dy * dy + dz * dz + eps2);
        if (r > 0) phi += gm[j] / r;
      }
      outRate[i] = -(phi + 0.5 * v2) / c2;
    }
  }

  function computeSafeTestParticleDt(sim) {
    const tpCount = sim.tpCount ?? 0;
    if (tpCount <= 0) return { dtCap_s: sim.dt_s, periapsisStepdown: false };
    let minDyn = sim.dt_s;
    const eps2 = (sim.softening_m ?? 0) * (sim.softening_m ?? 0);
    for (let p = 0; p < tpCount; p += 1) {
      const p3 = p * 3;
      const px = sim.tpPos[p3];
      const py = sim.tpPos[p3 + 1];
      const pz = sim.tpPos[p3 + 2];
      for (let j = 0; j < sim.n; j += 1) {
        const gmj = sim.gm[j];
        if (gmj <= 0) continue;
        const j3 = j * 3;
        const dx = sim.pos[j3] - px;
        const dy = sim.pos[j3 + 1] - py;
        const dz = sim.pos[j3 + 2] - pz;
        const r2 = dx * dx + dy * dy + dz * dz + eps2;
        const r = Math.sqrt(r2);
        const tDyn = 0.06 * Math.sqrt((r2 * r) / gmj);
        if (tDyn < minDyn) minDyn = tDyn;
      }
    }
    const clamped = Math.max(15, Math.min(sim.dt_s, minDyn));
    return { dtCap_s: clamped, periapsisStepdown: clamped < sim.dt_s * 0.95 };
  }

  /**
   * Advance simulation cleanly by signed `deltaSim_s` (positive or negative) using fixed/capped sub-steps.
   * Integrates time-reversible weak-field proper-time differential d(tau - t) cleanly across sub-steps.
   */
  function stepSimulation(sim, deltaSim_s, { maxSubsteps = 240 } = {}) {
    assertFinite(deltaSim_s, 'deltaSim_s');
    if (deltaSim_s === 0) {
      return { substepsUsed: 0, requestedDeltaSim_s: 0, actualAdvanced_s: 0, achievedRatio: 1, throttled: false, periapsisStepdown: false };
    }

    const dir = Math.sign(deltaSim_s);
    const absDt = Math.abs(deltaSim_s);
    const { dtCap_s, periapsisStepdown } = computeSafeTestParticleDt(sim);
    const subH = Math.min(dtCap_s, absDt);
    let nSteps = Math.max(1, Math.round(absDt / subH));
    let actualSubH = absDt / nSteps;
    let throttled = false;

    if (nSteps > maxSubsteps) {
      nSteps = maxSubsteps;
      actualSubH = dtCap_s;
      throttled = true;
    }

    const signedH = dir * actualSubH;
    let minPair = sim.minPair_m;
    const rate0 = sim.scratch.tauRate0;
    const rate1 = sim.scratch.tauRate1;
    const tpCount = sim.tpCount ?? 0;
    const tpRate0 = sim.tpScratch?.tauRate0;
    const tpRate1 = sim.tpScratch?.tauRate1;
    for (let s = 0; s < nSteps; s += 1) {
      computeProperRateInto(sim.n, sim.pos, sim.vel, sim.gm, sim.softening_m, rate0);
      if (tpCount > 0) computeTestParticleProperRateInto(sim.n, sim.pos, sim.gm, tpCount, sim.tpPos, sim.tpVel, sim.softening_m, tpRate0);
      if (sim.integrator === 'verlet') minPair = stepVerlet(sim, signedH);
      else if (sim.integrator === 'rk4') minPair = stepRK4(sim, signedH);
      else if (sim.integrator === 'rk45') minPair = stepRK45Adaptive(sim, signedH);
      else minPair = stepYoshida4(sim, signedH);
      computeProperRateInto(sim.n, sim.pos, sim.vel, sim.gm, sim.softening_m, rate1);
      for (let i = 0; i < sim.n; i += 1) {
        sim.properDiff_s[i] += 0.5 * (rate0[i] + rate1[i]) * signedH;
      }
      if (tpCount > 0) {
        computeTestParticleProperRateInto(sim.n, sim.pos, sim.gm, tpCount, sim.tpPos, sim.tpVel, sim.softening_m, tpRate1);
        for (let p = 0; p < tpCount; p += 1) {
          sim.tpProperDiff_s[p] += 0.5 * (tpRate0[p] + tpRate1[p]) * signedH;
        }
      }
    }

    const actualAdvanced = signedH * nSteps;
    sim.elapsedSim_s += actualAdvanced;
    sim.splitEpoch = advanceSplitLocal(sim.splitEpoch ?? toSplitLocal(sim.jdTdb), actualAdvanced, dayS);
    sim.jdTdb = sim.splitEpoch.jdInt + sim.splitEpoch.dayFrac;
    sim.stepCount += nSteps;
    sim.minPair_m = minPair;

    return {
      substepsUsed: nSteps,
      requestedDeltaSim_s: deltaSim_s,
      actualAdvanced_s: actualAdvanced,
      achievedRatio: deltaSim_s !== 0 ? Math.abs(actualAdvanced / deltaSim_s) : 1,
      throttled,
      periapsisStepdown,
    };
  }

  function addHypotheticalBody(sim, { id, name, kind = 'planet', radius_m = 6.37e6, gm_m3s2 = 3.986e14, colorHex = '#F43F5E', rVec, vVec }) {
    if (sim.n >= MAX_NBODY_BODIES) {
      throw new PhysicsValidationError('TOO_MANY_BODIES', `N-body cap (${MAX_NBODY_BODIES}) reached`);
    }
    const nextN = sim.n + 1;
    const pos = new Float64Array(nextN * 3);
    const vel = new Float64Array(nextN * 3);
    const gm = new Float64Array(nextN);
    const properDiff_s = new Float64Array(nextN);
    pos.set(sim.pos);
    vel.set(sim.vel);
    gm.set(sim.gm);
    if (sim.properDiff_s) properDiff_s.set(sim.properDiff_s);

    const i = sim.n;
    pos[i * 3] = rVec[0];
    pos[i * 3 + 1] = rVec[1];
    pos[i * 3 + 2] = rVec[2];
    vel[i * 3] = vVec[0];
    vel[i * 3 + 1] = vVec[1];
    vel[i * 3 + 2] = vVec[2];
    gm[i] = gm_m3s2;

    const len3 = nextN * 3;
    sim.n = nextN;
    sim.pos = pos;
    sim.vel = vel;
    sim.gm = gm;
    sim.properDiff_s = properDiff_s;
    sim.meta.push({ id, name, kind, radius_m, gm_m3s2, colorHex, isArtificial: false, parentId: 'sun' });
    sim.scratch = {
      acc: new Float64Array(len3),
      k1r: new Float64Array(len3),
      k1v: new Float64Array(len3),
      k2r: new Float64Array(len3),
      k2v: new Float64Array(len3),
      k3r: new Float64Array(len3),
      k3v: new Float64Array(len3),
      k4r: new Float64Array(len3),
      k4v: new Float64Array(len3),
      k5r: new Float64Array(len3),
      k5v: new Float64Array(len3),
      k6r: new Float64Array(len3),
      k6v: new Float64Array(len3),
      k7r: new Float64Array(len3),
      k7v: new Float64Array(len3),
      tmpR: new Float64Array(len3),
      tmpV: new Float64Array(len3),
      tauRate0: new Float64Array(nextN),
      tauRate1: new Float64Array(nextN),
    };
    sim.isHypothetical = true;
    sim.E0_J = computeConservedQuantities(pos, vel, gm, nextN, sim.softening_m).totalEnergy_J;
    sim.L0_mag = computeConservedQuantities(pos, vel, gm, nextN, sim.softening_m).angularMomentumMag;
    computeAccelerationsInto(nextN, pos, vel, gm, sim.scratch.acc, { softening_m: sim.softening_m, include1PN: sim.include1PN, centralIndex: sim.centralIndex });
    return sim;
  }

  function mutateBodyState(sim, bodyId, { massMult = null, speedMult = null, deltaV_ms = null, deltaVPrograde_ms = null } = {}) {
    const idx = sim.meta.findIndex((m) => m.id === bodyId);
    if (idx < 0) throw new PhysicsValidationError('UNKNOWN_BODY', `Body "${bodyId}" not in active N-body system`);
    const i3 = idx * 3;
    if (massMult !== null) {
      assertPositive(massMult, 'massMult');
      sim.gm[idx] *= massMult;
      sim.meta[idx].gm_m3s2 = sim.gm[idx];
    }
    if (speedMult !== null) {
      assertFinite(speedMult, 'speedMult');
      sim.vel[i3] *= speedMult;
      sim.vel[i3 + 1] *= speedMult;
      sim.vel[i3 + 2] *= speedMult;
    }
    if (Array.isArray(deltaV_ms) && deltaV_ms.length === 3) {
      for (let k = 0; k < 3; k += 1) {
        assertFinite(deltaV_ms[k], `deltaV_ms[${k}]`);
        sim.vel[i3 + k] += deltaV_ms[k];
      }
    }
    if (deltaVPrograde_ms !== null && deltaVPrograde_ms !== 0) {
      assertFinite(deltaVPrograde_ms, 'deltaVPrograde_ms');
      const ci3 = (sim.centralIndex ?? 0) * 3;
      const useRel = sim.centralIndex >= 0 && idx !== sim.centralIndex;
      const vx = sim.vel[i3] - (useRel ? sim.vel[ci3] : 0);
      const vy = sim.vel[i3 + 1] - (useRel ? sim.vel[ci3 + 1] : 0);
      const vz = sim.vel[i3 + 2] - (useRel ? sim.vel[ci3 + 2] : 0);
      const spd = Math.hypot(vx, vy, vz);
      if (spd > 1e-9) {
        sim.vel[i3] += (vx / spd) * deltaVPrograde_ms;
        sim.vel[i3 + 1] += (vy / spd) * deltaVPrograde_ms;
        sim.vel[i3 + 2] += (vz / spd) * deltaVPrograde_ms;
      }
    }
    sim.isHypothetical = true;
    const cons = computeConservedQuantities(sim.pos, sim.vel, sim.gm, sim.n, sim.softening_m);
    sim.E0_J = cons.totalEnergy_J;
    sim.L0_mag = cons.angularMomentumMag;
    computeAccelerationsInto(sim.n, sim.pos, sim.vel, sim.gm, sim.scratch.acc, { softening_m: sim.softening_m, include1PN: sim.include1PN, centralIndex: sim.centralIndex });
    return sim;
  }

  /**
   * Build read-only snapshot matching ephemeris.getAllStatesAtEpoch().value schema + live conservation telemetry.
   */
  function getSnapshot(sim, { frameOrigin = 'helio' } = {}) {
    const cons = computeConservedQuantities(sim.pos, sim.vel, sim.gm, sim.n, sim.softening_m);
    const energyDriftRel = Math.abs(sim.E0_J) > 0 ? Math.abs(cons.totalEnergy_J - sim.E0_J) / Math.abs(sim.E0_J) : 0;
    const angularMomDriftRel = sim.L0_mag > 0 ? Math.abs(cons.angularMomentumMag - sim.L0_mag) / sim.L0_mag : 0;
    if (energyDriftRel > sim.maxEnergyDriftRel) sim.maxEnergyDriftRel = energyDriftRel;

    const s3 = sim.centralIndex * 3;
    const originPos = frameOrigin === 'helio' ? [sim.pos[s3], sim.pos[s3 + 1], sim.pos[s3 + 2]] : [0, 0, 0];
    const originVel = frameOrigin === 'helio' ? [sim.vel[s3], sim.vel[s3 + 1], sim.vel[s3 + 2]] : [0, 0, 0];

    const bodies = {};
    for (let i = 0; i < sim.n; i += 1) {
      const m = sim.meta[i];
      const i3 = i * 3;
      const rx = sim.pos[i3] - originPos[0];
      const ry = sim.pos[i3 + 1] - originPos[1];
      const rz = sim.pos[i3 + 2] - originPos[2];
      const vx = sim.vel[i3] - originVel[0];
      const vy = sim.vel[i3 + 1] - originVel[1];
      const vz = sim.vel[i3 + 2] - originVel[2];
      const distHelio = Math.hypot(sim.pos[i3] - sim.pos[s3], sim.pos[i3 + 1] - sim.pos[s3 + 1], sim.pos[i3 + 2] - sim.pos[s3 + 2]);
      const spd = Math.hypot(vx, vy, vz);
      bodies[m.id] = {
        id: m.id,
        name: m.name,
        kind: m.kind,
        radius_m: m.radius_m,
        colorHex: m.colorHex,
        gm_m3s2: m.gm_m3s2,
        parentId: m.parentId ?? 'sun',
        propagator: sim.integrator,
        sourceRef: sim.isHypothetical ? 'Sandbox Hypothetical N-Body' : `N-Body ${sim.integrator}`,
        isArtificial: m.isArtificial,
        rVec: [rx, ry, rz],
        vVec: [vx, vy, vz],
        speed_ms: spd,
        speed_kms: spd / 1000,
        heliocentricDist_m: distHelio,
        heliocentricDist_AU: distHelio / auM,
        properTimeDiff_s: sim.properDiff_s?.[i] ?? 0,
        properTime_s: sim.elapsedSim_s + (sim.properDiff_s?.[i] ?? 0),
        outOfFitSpan: false,
        validityNote: sim.isHypothetical
          ? `HYPOTHETICAL N-body sandbox (${sim.integrator}, dt=${sim.dt_s} s, dE/E=${energyDriftRel.toExponential(2)}).`
          : `Live ${sim.integrator}${sim.include1PN ? ' + 1PN GR' : ''} integration (step=${sim.dt_s} s, dE/E0=${energyDriftRel.toExponential(2)}).`,
      };
    }

    const tpCount = sim.tpCount ?? 0;
    const tpIds = [];
    for (let p = 0; p < tpCount; p += 1) {
      const m = sim.tpMeta[p];
      if (!m) continue;
      tpIds.push(m.id);
      const p3 = p * 3;
      const rx = sim.tpPos[p3] - originPos[0];
      const ry = sim.tpPos[p3 + 1] - originPos[1];
      const rz = sim.tpPos[p3 + 2] - originPos[2];
      const vx = sim.tpVel[p3] - originVel[0];
      const vy = sim.tpVel[p3 + 1] - originVel[1];
      const vz = sim.tpVel[p3 + 2] - originVel[2];
      const distHelio = Math.hypot(sim.tpPos[p3] - sim.pos[s3], sim.tpPos[p3 + 1] - sim.pos[s3 + 1], sim.tpPos[p3 + 2] - sim.pos[s3 + 2]);
      const spd = Math.hypot(vx, vy, vz);
      bodies[m.id] = {
        id: m.id,
        name: m.name,
        kind: m.kind ?? 'spacecraft',
        radius_m: m.radius_m ?? 25,
        colorHex: m.colorHex ?? '#22D3EE',
        gm_m3s2: 0,
        parentId: m.parentId ?? 'sun',
        propagator: sim.integrator,
        sourceRef: m.isTorchship ? 'Relativistic Torchship Test Craft' : 'Massless N-Body Test Craft',
        isArtificial: true,
        isTestParticle: true,
        isTorchship: Boolean(m.isTorchship),
        burnLock: m.burnLock ?? 'prograde',
        totalDvUsed_ms: m.totalDvUsed_ms ?? 0,
        rVec: [rx, ry, rz],
        vVec: [vx, vy, vz],
        speed_ms: spd,
        speed_kms: spd / 1000,
        heliocentricDist_m: distHelio,
        heliocentricDist_AU: distHelio / auM,
        properTimeDiff_s: sim.tpProperDiff_s?.[p] ?? 0,
        properTime_s: sim.elapsedSim_s + (sim.tpProperDiff_s?.[p] ?? 0),
        outOfFitSpan: false,
        validityNote: `Massless test craft integrated by ${sim.integrator} (Δv used ${((m.totalDvUsed_ms ?? 0) / 1000).toFixed(3)} km/s).`,
      };
    }

    const tier = sim.isHypothetical ? ACCURACY_TIERS.HYPOTHETICAL : ACCURACY_TIERS.NUMERICAL_SIM;
    const sunBaryR = Math.hypot(sim.pos[s3], sim.pos[s3 + 1], sim.pos[s3 + 2]);

    return createScienceResult({
      value: {
        splitEpoch: sim.splitEpoch ? { jdInt: sim.splitEpoch.jdInt, dayFrac: sim.splitEpoch.dayFrac } : toSplitLocal(sim.jdTdb),
        jdTdb: sim.jdTdb,
        elapsedSim_s: sim.elapsedSim_s,
        stepCount: sim.stepCount,
        integrator: sim.integrator,
        dt_s: sim.dt_s,
        include1PN: sim.include1PN,
        isHypothetical: sim.isHypothetical,
        frame: 'HEJ2000',
        frameOrigin,
        bodyCount: sim.n + tpCount,
        massiveCount: sim.n,
        testParticleCount: tpCount,
        testParticleIds: tpIds,
        ssbSunOffset_m: sunBaryR,
        ssbSunOffset_rSun: sunBaryR / (constants.R_sun?.value ?? 695700000),
        energyDriftRel,
        maxEnergyDriftRel: sim.maxEnergyDriftRel,
        angularMomDriftRel,
        minPair_AU: sim.minPair_m / auM,
        bodies,
      },
      unit: 'm',
      tier,
      scientificLevel: sim.isHypothetical ? 5 : 4,
      model: sim.isHypothetical ? 'nbody-sandbox-hypothetical' : sim.include1PN ? 'nbody-symplectic-1pn-gr' : 'nbody-symplectic',
      validRange: `Self-consistent gravitational N-body (${sim.integrator}, dt=${sim.dt_s} s); reversibility ${sim.integrator === 'rk45' ? 'adaptive/approximate' : 'symplectic exact'}`,
      approximationNote: sim.isHypothetical
        ? 'Hypothetical modified-parameter gravitational simulation — not an astronomical prediction.'
        : `Direct pairwise ${sim.integrator} N-body solver (${sim.include1PN ? 'Newtonian + 1PN solar GR' : 'pure Newtonian'}). Monitor dE/E0 and angular momentum drift.`,
      sourceRef: 'Yoshida (1990) Phys. Lett. A 150; Hairer, Lubich & Wanner; EIH 1PN',
      representation: REPRESENTATIONS.MEASUREMENT,
    });
  }

  function exportStateMirror(sim) {
    const tpCount = sim.tpCount ?? 0;
    return {
      n: sim.n,
      meta: sim.meta.map((m) => ({ ...m })),
      gm: new Float64Array(sim.gm),
      pos: new Float64Array(sim.pos),
      vel: new Float64Array(sim.vel),
      properDiff_s: new Float64Array(sim.properDiff_s ?? new Float64Array(sim.n)),
      tpCount,
      tpMeta: (sim.tpMeta ?? []).slice(0, tpCount).map((m) => ({ ...m })),
      tpPos: new Float64Array((sim.tpPos ?? new Float64Array(0)).subarray(0, tpCount * 3)),
      tpVel: new Float64Array((sim.tpVel ?? new Float64Array(0)).subarray(0, tpCount * 3)),
      tpProperDiff_s: new Float64Array((sim.tpProperDiff_s ?? new Float64Array(0)).subarray(0, tpCount)),
      splitEpoch: sim.splitEpoch ? { jdInt: sim.splitEpoch.jdInt, dayFrac: sim.splitEpoch.dayFrac } : toSplitLocal(sim.jdTdb),
      jdTdb: sim.jdTdb,
      elapsedSim_s: sim.elapsedSim_s,
      stepCount: sim.stepCount,
      integrator: sim.integrator,
      dt_s: sim.dt_s,
      include1PN: sim.include1PN,
      softening_m: sim.softening_m,
      isHypothetical: sim.isHypothetical,
      centralIndex: sim.centralIndex,
      E0_J: sim.E0_J,
      L0_mag: sim.L0_mag,
      minPair_m: sim.minPair_m,
      maxEnergyDriftRel: sim.maxEnergyDriftRel,
      presetId: sim.presetId ?? null,
      presetName: sim.presetName ?? null,
    };
  }

  function importStateMirror(mirror) {
    const bodies = mirror.meta.map((m, i) => ({
      ...m,
      gm_m3s2: mirror.gm[i],
      rVec: [mirror.pos[i * 3], mirror.pos[i * 3 + 1], mirror.pos[i * 3 + 2]],
      vVec: [mirror.vel[i * 3], mirror.vel[i * 3 + 1], mirror.vel[i * 3 + 2]],
    }));
    const sim = createSimulation({
      bodies,
      jdTdb: mirror.splitEpoch ?? mirror.jdTdb,
      integrator: mirror.integrator,
      dt_s: mirror.dt_s,
      include1PN: mirror.include1PN,
      softening_m: mirror.softening_m ?? 0,
      isHypothetical: mirror.isHypothetical,
      centerBarycenter: false,
      centralIndex: mirror.centralIndex ?? 0,
    });
    if (mirror.properDiff_s) sim.properDiff_s.set(mirror.properDiff_s);
    const tpCount = Math.min(MAX_TEST_PARTICLES, mirror.tpCount ?? 0);
    sim.tpCount = tpCount;
    sim.tpMeta = (mirror.tpMeta ?? []).slice(0, tpCount).map((m) => ({ ...m }));
    if (tpCount > 0) {
      if (mirror.tpPos) sim.tpPos.set(mirror.tpPos.subarray(0, tpCount * 3));
      if (mirror.tpVel) sim.tpVel.set(mirror.tpVel.subarray(0, tpCount * 3));
      if (mirror.tpProperDiff_s) sim.tpProperDiff_s.set(mirror.tpProperDiff_s.subarray(0, tpCount));
      computeTestParticleAccInto(sim.n, sim.pos, sim.vel, sim.gm, tpCount, sim.tpPos, sim.tpVel, sim.tpScratch.acc, {
        softening_m: sim.softening_m,
        include1PN: sim.include1PN,
        centralIndex: sim.centralIndex,
      });
    }
    sim.elapsedSim_s = mirror.elapsedSim_s;
    sim.stepCount = mirror.stepCount;
    sim.E0_J = mirror.E0_J;
    sim.L0_mag = mirror.L0_mag;
    sim.minPair_m = mirror.minPair_m;
    sim.maxEnergyDriftRel = mirror.maxEnergyDriftRel;
    sim.presetId = mirror.presetId ?? null;
    sim.presetName = mirror.presetName ?? null;
    return sim;
  }

  /**
   * Compute forward (or signed reverse) predicted N-body trajectories on a zero-side-effect clone.
   * Safe for mobile interactive Sandbox perturbations: caps total substeps strictly to avoid UI stalls.
   */
  function predictTrajectories(sim, { horizon_s = null, samples = 44, frameOrigin = 'helio', maxTotalSubsteps = 440 } = {}) {
    if (!sim || !sim.n) return {};
    let hor = Number.isFinite(horizon_s) && horizon_s !== 0 ? horizon_s : null;
    if (hor === null) {
      if (sim.presetId === 'galilean-resonance' || sim.presetId === 'earth-moon' || sim.presetId === 'galilean-124') hor = 28 * 86400;
      else if (sim.presetId === 'apophis-2029') hor = 8 * 86400;
      else if (sim.presetId === 'giant-planets-5-2' || sim.presetId === 'jupiter-saturn-52' || sim.presetId === 'trojans-l4l5') hor = 12 * 365.25 * 86400;
      else hor = 1.2 * 365.25 * 86400;
    }
    const nSamples = Math.max(8, Math.min(72, Math.trunc(samples)));
    const perSampleMax = Math.max(4, Math.floor(maxTotalSubsteps / nSamples));
    const dtPerSample = hor / nSamples;

    const clone = importStateMirror(exportStateMirror(sim));
    const paths = {};
    for (let i = 0; i < clone.n; i += 1) {
      paths[clone.meta[i].id] = [];
    }

    const recordFrame = () => {
      const ci = clone.centralIndex ?? 0;
      const cx = frameOrigin === 'helio' && clone.meta[ci] ? clone.pos[ci * 3] : 0;
      const cy = frameOrigin === 'helio' && clone.meta[ci] ? clone.pos[ci * 3 + 1] : 0;
      const cz = frameOrigin === 'helio' && clone.meta[ci] ? clone.pos[ci * 3 + 2] : 0;
      for (let i = 0; i < clone.n; i += 1) {
        paths[clone.meta[i].id].push([
          clone.pos[i * 3] - cx,
          clone.pos[i * 3 + 1] - cy,
          clone.pos[i * 3 + 2] - cz,
        ]);
      }
    };

    recordFrame();
    let throttled = false;
    for (let s = 0; s < nSamples; s += 1) {
      const stInfo = stepSimulation(clone, dtPerSample, { maxSubsteps: perSampleMax });
      if (stInfo.throttled) throttled = true;
      recordFrame();
    }

    return {
      horizon_s: hor,
      samples: nSamples,
      frameOrigin,
      throttled,
      paths,
    };
  }

  /**
   * Predict close-approach separation between two bodies in the active N-body system.
   */
  function predictCloseApproach(sim, idA = 'earth', idB = 'apophis', { horizon_s = 8 * 86400, samples = 240, maxSubsteps = null } = {}) {
    if (!sim || !sim.n) return null;
    const idxA = sim.meta.findIndex((m) => m.id === idA);
    const idxB = sim.meta.findIndex((m) => m.id === idB);
    if (idxA < 0 || idxB < 0) return null;

    const clone = importStateMirror(exportStateMirror(sim));
    const baseDt = Math.max(60, Number(clone.dt_s) || 300);
    const nSamples = Math.max(8, Math.min(800, Math.trunc(samples)));
    const dtPerSample = horizon_s / nSamples;

    let bestDist_m = Infinity;
    let bestEpochJD = clone.jdTdb;
    let bestRelSpeed_ms = 0;

    const pairDistOf = (sm) => {
      const a3 = idxA * 3;
      const b3 = idxB * 3;
      return Math.hypot(sm.pos[b3] - sm.pos[a3], sm.pos[b3 + 1] - sm.pos[a3 + 1], sm.pos[b3 + 2] - sm.pos[a3 + 2]);
    };

    const recordMin = (sm) => {
      const a3 = idxA * 3;
      const b3 = idxB * 3;
      const d = pairDistOf(sm);
      if (d < bestDist_m) {
        bestDist_m = d;
        bestEpochJD = sm.jdTdb;
        bestRelSpeed_ms = Math.hypot(
          sm.vel[b3] - sm.vel[a3],
          sm.vel[b3 + 1] - sm.vel[a3 + 1],
          sm.vel[b3 + 2] - sm.vel[a3 + 2],
        );
      }
      return d;
    };

    recordMin(clone);
    const closeThreshold = 0.025 * auM;
    let preWindowMirror = exportStateMirror(clone);
    let lastStepMirror = preWindowMirror;

    for (let s = 1; s <= nSamples; s += 1) {
      const stepStartMirror = exportStateMirror(clone);
      const curD = pairDistOf(clone);
      clone.dt_s = (Math.abs(horizon_s) > 30 * 86400 && curD > closeThreshold)
        ? Math.max(baseDt, 1800)
        : baseDt;
      const perSampleNeed = Math.ceil(Math.abs(dtPerSample) / clone.dt_s) + 4;
      const perSampleCap = maxSubsteps ? Math.max(perSampleNeed, Math.ceil(maxSubsteps / nSamples)) : Math.max(200, perSampleNeed);
      const prevBest = bestDist_m;
      stepSimulation(clone, dtPerSample, { maxSubsteps: perSampleCap });
      if (recordMin(clone) < prevBest) {
        preWindowMirror = lastStepMirror;
      }
      lastStepMirror = stepStartMirror;
    }

    // Refine true sub-interval perigee across [bestSampleIdx - 1, bestSampleIdx + 1]
    if (Math.abs(dtPerSample) > 3600) {
      const refineClone = importStateMirror(preWindowMirror);
      refineClone.dt_s = baseDt;
      const fineN = 64;
      const fineDt = (2 * dtPerSample) / fineN;
      const fineCap = Math.max(100, Math.ceil(Math.abs(fineDt) / baseDt) + 4);
      for (let f = 0; f <= fineN; f += 1) {
        recordMin(refineClone);
        if (f < fineN) stepSimulation(refineClone, fineDt, { maxSubsteps: fineCap });
      }
    }

    return {
      idA,
      idB,
      minDist_m: bestDist_m,
      minDist_km: bestDist_m / 1000,
      minDist_AU: bestDist_m / auM,
      epochJD: bestEpochJD,
      relativeSpeed_ms: bestRelSpeed_ms,
    };
  }

  /**
   * Fast 2-body Kepler conic preview (for <0.1 ms 60 FPS finger-drag Slingshot trajectory arc).
   */
  function computeSlingshotConicPreview({
    gmCentral_m3s2 = gmSun,
    centralPos_AU = [0, 0, 0],
    pos_AU,
    vel_ms,
    bodyRadiusSum_m = 6.96e8,
    samples = 48,
  } = {}) {
    const rx0 = ((pos_AU?.[0] ?? 1) - (centralPos_AU?.[0] ?? 0)) * auM;
    const ry0 = ((pos_AU?.[1] ?? 0) - (centralPos_AU?.[1] ?? 0)) * auM;
    const rz0 = ((pos_AU?.[2] ?? 0) - (centralPos_AU?.[2] ?? 0)) * auM;
    const r0 = Math.max(1e6, Math.hypot(rx0, ry0, rz0));
    const vx0 = vel_ms?.[0] ?? 0;
    const vy0 = vel_ms?.[1] ?? 0;
    const vz0 = vel_ms?.[2] ?? 0;
    const v2 = vx0 * vx0 + vy0 * vy0 + vz0 * vz0;

    const mu = Math.max(1e6, Number(gmCentral_m3s2) || gmSun);
    const eps = 0.5 * v2 - mu / r0;
    const hx = ry0 * vz0 - rz0 * vy0;
    const hy = rz0 * vx0 - rx0 * vz0;
    const hz = rx0 * vy0 - ry0 * vx0;
    const rDotV = rx0 * vx0 + ry0 * vy0 + rz0 * vz0;

    const ex = ((vy0 * hz - vz0 * hy) / mu) - (rx0 / r0);
    const ey = ((vz0 * hx - vx0 * hz) / mu) - (ry0 / r0);
    const ez = ((vx0 * hy - vy0 * hx) / mu) - (rz0 / r0);
    const e = Math.hypot(ex, ey, ez);

    const a_m = Math.abs(eps) > 1e-6 ? -mu / (2 * eps) : Infinity;
    const peri_m = eps < -1e-6 ? a_m * (1 - e) : (hx * hx + hy * hy + hz * hz) / (mu * (1 + Math.max(0, e)));
    const apo_m = eps < -1e-6 ? a_m * (1 + e) : Infinity;
    const vEsc = Math.sqrt((2 * mu) / r0);

    let regime = 'bound';
    if (eps >= 0) regime = 'escape';
    else if (peri_m <= bodyRadiusSum_m * 1.15 && rDotV < 0) regime = 'impact';

    // Integrate smooth preview arc via 2-body Velocity Verlet (<0.05 ms)
    const T_est = eps < -1e-6
      ? Math.min(20 * 365.25 * 86400, 2 * Math.PI * Math.sqrt(Math.pow(Math.max(1e7, a_m), 3) / mu))
      : Math.min(6 * 365.25 * 86400, (4 * r0) / Math.max(1000, Math.sqrt(v2) + 5000));
    const nPts = Math.max(16, Math.min(72, Math.trunc(samples)));
    const subSteps = 3;
    const h = T_est / (nPts * subSteps);

    let x = rx0, y = ry0, z = rz0;
    let vx = vx0, vy = vy0, vz = vz0;
    const cx = centralPos_AU?.[0] ?? 0;
    const cy = centralPos_AU?.[1] ?? 0;
    const cz = centralPos_AU?.[2] ?? 0;
    const pointsAU = [[cx + x / auM, cy + y / auM, cz + z / auM]];

    const accelAt = (px, py, pz) => {
      const d2 = px * px + py * py + pz * pz + 1e14;
      const d = Math.sqrt(d2);
      const s = -mu / (d2 * d);
      return [px * s, py * s, pz * s];
    };
    let [ax, ay, az] = accelAt(x, y, z);
    let stopped = false;

    for (let s = 0; s < nPts; s += 1) {
      for (let k = 0; k < subSteps; k += 1) {
        vx += 0.5 * h * ax;
        vy += 0.5 * h * ay;
        vz += 0.5 * h * az;
        x += h * vx;
        y += h * vy;
        z += h * vz;
        [ax, ay, az] = accelAt(x, y, z);
        vx += 0.5 * h * ax;
        vy += 0.5 * h * ay;
        vz += 0.5 * h * az;
        if (Math.hypot(x, y, z) <= bodyRadiusSum_m) {
          regime = 'impact';
          stopped = true;
          break;
        }
      }
      pointsAU.push([cx + x / auM, cy + y / auM, cz + z / auM]);
      if (stopped) break;
    }

    return {
      regime,
      eccentricity: e,
      speed_kms: Math.sqrt(v2) / 1000,
      escapeSpeed_kms: vEsc / 1000,
      periapsis_AU: peri_m / auM,
      apoapsis_AU: Number.isFinite(apo_m) ? apo_m / auM : Infinity,
      pointsAU,
    };
  }

  function findDominantAttractorIndex(sim, px, py, pz, preferredId = null) {
    if (preferredId && preferredId !== 'auto') {
      const idx = sim.meta.findIndex((m) => m.id === preferredId);
      if (idx >= 0 && sim.gm[idx] > 0) return idx;
    }
    let bestIdx = sim.centralIndex ?? 0;
    let bestPull = -1;
    const eps2 = (sim.softening_m ?? 0) * (sim.softening_m ?? 0);
    for (let j = 0; j < sim.n; j += 1) {
      const gmj = sim.gm[j];
      if (gmj <= 0) continue;
      const j3 = j * 3;
      const dx = sim.pos[j3] - px;
      const dy = sim.pos[j3 + 1] - py;
      const dz = sim.pos[j3 + 2] - pz;
      const r2 = dx * dx + dy * dy + dz * dz + eps2 + 1;
      const pull = gmj / r2;
      if (pull > bestPull) {
        bestPull = pull;
        bestIdx = j;
      }
    }
    return bestIdx;
  }

  /**
   * Launch (or replace by id) a massless test spacecraft/particle into active N-body simulation.
   */
  function launchTestCraft(sim, {
    id = 'craft-1',
    name = 'RelativProbe-1',
    rVec,
    vVec,
    radius_m = 25,
    colorHex = '#22D3EE',
    parentId = 'sun',
    isTorchship = false,
    burnLock = 'prograde',
    frameOrigin = 'helio',
  } = {}) {
    if (!sim) throw new PhysicsValidationError('MISSING_SIM', 'Active N-body simulation required');
    if (!Array.isArray(rVec) || rVec.length !== 3 || !Array.isArray(vVec) || vVec.length !== 3) {
      throw new PhysicsValidationError('INVALID_STATE_VEC', 'rVec and vVec must be 3-component arrays');
    }
    for (let k = 0; k < 3; k += 1) {
      assertFinite(rVec[k], `rVec[${k}]`);
      assertFinite(vVec[k], `vVec[${k}]`);
    }

    const s3 = (sim.centralIndex ?? 0) * 3;
    const offPos = frameOrigin === 'helio' && sim.n > 0 ? [sim.pos[s3], sim.pos[s3 + 1], sim.pos[s3 + 2]] : [0, 0, 0];
    const offVel = frameOrigin === 'helio' && sim.n > 0 ? [sim.vel[s3], sim.vel[s3 + 1], sim.vel[s3 + 2]] : [0, 0, 0];

    const existingIdx = (sim.tpMeta ?? []).findIndex((m) => m.id === id);
    let slot = existingIdx;
    if (slot < 0) {
      if ((sim.tpCount ?? 0) >= (sim.tpMax ?? MAX_TEST_PARTICLES)) {
        throw new PhysicsValidationError('TOO_MANY_TEST_PARTICLES', `Test-particle cap (${MAX_TEST_PARTICLES}) reached`);
      }
      slot = sim.tpCount;
      sim.tpCount += 1;
    }

    const p3 = slot * 3;
    sim.tpPos[p3] = rVec[0] + offPos[0];
    sim.tpPos[p3 + 1] = rVec[1] + offPos[1];
    sim.tpPos[p3 + 2] = rVec[2] + offPos[2];
    sim.tpVel[p3] = vVec[0] + offVel[0];
    sim.tpVel[p3 + 1] = vVec[1] + offVel[1];
    sim.tpVel[p3 + 2] = vVec[2] + offVel[2];
    sim.tpProperDiff_s[slot] = 0;
    sim.tpMeta[slot] = {
      id: String(id),
      name: String(name),
      kind: 'spacecraft',
      radius_m: Number(radius_m) || 25,
      gm_m3s2: 0,
      colorHex: String(colorHex || '#22D3EE'),
      isArtificial: true,
      parentId: parentId || 'sun',
      isTorchship: Boolean(isTorchship),
      burnLock: String(burnLock || 'prograde'),
      totalDvUsed_ms: 0,
    };

    sim.isHypothetical = true;
    computeTestParticleAccInto(sim.n, sim.pos, sim.vel, sim.gm, sim.tpCount, sim.tpPos, sim.tpVel, sim.tpScratch.acc, {
      softening_m: sim.softening_m,
      include1PN: sim.include1PN,
      centralIndex: sim.centralIndex,
    });
    return sim.tpMeta[slot];
  }

  function removeTestCraft(sim, craftId) {
    if (!sim || !sim.tpCount) return false;
    const idx = sim.tpMeta.findIndex((m) => m.id === craftId);
    if (idx < 0) return false;
    const last = sim.tpCount - 1;
    if (idx !== last) {
      sim.tpPos.set(sim.tpPos.subarray(last * 3, last * 3 + 3), idx * 3);
      sim.tpVel.set(sim.tpVel.subarray(last * 3, last * 3 + 3), idx * 3);
      sim.tpProperDiff_s[idx] = sim.tpProperDiff_s[last];
      sim.tpMeta[idx] = sim.tpMeta[last];
    }
    sim.tpMeta.length = last;
    sim.tpCount = last;
    computeTestParticleAccInto(sim.n, sim.pos, sim.vel, sim.gm, sim.tpCount, sim.tpPos, sim.tpVel, sim.tpScratch.acc, {
      softening_m: sim.softening_m,
      include1PN: sim.include1PN,
      centralIndex: sim.centralIndex,
    });
    return true;
  }

  /**
   * Apply an impulsive Δv burn in orbital RTN / Prograde-Normal axes to a test particle or non-central body.
   */
  function applyCraftBurn(sim, craftId, { mode = 'prograde', dv_ms = 0, dVec_ms = null, centralBodyId = null } = {}) {
    if (!sim) throw new PhysicsValidationError('MISSING_SIM', 'Active N-body simulation required');
    const tpIdx = (sim.tpMeta ?? []).findIndex((m) => m.id === craftId);
    const isTp = tpIdx >= 0;
    const mIdx = isTp ? -1 : sim.meta.findIndex((m) => m.id === craftId);
    if (!isTp && mIdx < 0) {
      throw new PhysicsValidationError('UNKNOWN_BODY', `Craft or body "${craftId}" not active in simulation`);
    }

    const posArr = isTp ? sim.tpPos : sim.pos;
    const velArr = isTp ? sim.tpVel : sim.vel;
    const p3 = (isTp ? tpIdx : mIdx) * 3;
    const cIdx = findDominantAttractorIndex(sim, posArr[p3], posArr[p3 + 1], posArr[p3 + 2], centralBodyId);
    const c3 = cIdx * 3;

    let dvx = 0;
    let dvy = 0;
    let dvz = 0;

    if (mode === 'vector' && Array.isArray(dVec_ms) && dVec_ms.length === 3) {
      assertFinite(dVec_ms[0], 'dVec_ms[0]');
      assertFinite(dVec_ms[1], 'dVec_ms[1]');
      assertFinite(dVec_ms[2], 'dVec_ms[2]');
      dvx = dVec_ms[0];
      dvy = dVec_ms[1];
      dvz = dVec_ms[2];
    } else {
      assertFinite(dv_ms, 'dv_ms');
      const rx = posArr[p3] - sim.pos[c3];
      const ry = posArr[p3 + 1] - sim.pos[c3 + 1];
      const rz = posArr[p3 + 2] - sim.pos[c3 + 2];
      const vx = velArr[p3] - sim.vel[c3];
      const vy = velArr[p3 + 1] - sim.vel[c3 + 1];
      const vz = velArr[p3 + 2] - sim.vel[c3 + 2];
      const rMag = Math.hypot(rx, ry, rz) || 1;
      const vMag = Math.hypot(vx, vy, vz) || 1;
      const hx = ry * vz - rz * vy;
      const hy = rz * vx - rx * vz;
      const hz = rx * vy - ry * vx;
      const hMag = Math.hypot(hx, hy, hz) || 1;

      let ux = vx / vMag;
      let uy = vy / vMag;
      let uz = vz / vMag;
      if (mode === 'retrograde') {
        ux = -ux; uy = -uy; uz = -uz;
      } else if (mode === 'radial-out') {
        ux = rx / rMag; uy = ry / rMag; uz = rz / rMag;
      } else if (mode === 'radial-in') {
        ux = -rx / rMag; uy = -ry / rMag; uz = -rz / rMag;
      } else if (mode === 'normal') {
        ux = hx / hMag; uy = hy / hMag; uz = hz / hMag;
      } else if (mode === 'anti-normal') {
        ux = -hx / hMag; uy = -hy / hMag; uz = -hz / hMag;
      }
      dvx = ux * dv_ms;
      dvy = uy * dv_ms;
      dvz = uz * dv_ms;
    }

    velArr[p3] += dvx;
    velArr[p3 + 1] += dvy;
    velArr[p3 + 2] += dvz;
    const dvUsed = Math.hypot(dvx, dvy, dvz);
    if (isTp) {
      sim.tpMeta[tpIdx].burnLock = String(mode);
      sim.tpMeta[tpIdx].totalDvUsed_ms = (sim.tpMeta[tpIdx].totalDvUsed_ms ?? 0) + dvUsed;
      computeTestParticleAccInto(sim.n, sim.pos, sim.vel, sim.gm, sim.tpCount, sim.tpPos, sim.tpVel, sim.tpScratch.acc, {
        softening_m: sim.softening_m,
        include1PN: sim.include1PN,
        centralIndex: sim.centralIndex,
      });
    } else {
      const cons = computeConservedQuantities(sim.pos, sim.vel, sim.gm, sim.n, sim.softening_m);
      sim.E0_J = cons.totalEnergy_J;
      sim.L0_mag = cons.angularMomentumMag;
      computeAccelerationsInto(sim.n, sim.pos, sim.vel, sim.gm, sim.scratch.acc, {
        softening_m: sim.softening_m,
        include1PN: sim.include1PN,
        centralIndex: sim.centralIndex,
      });
    }

    sim.isHypothetical = true;
    const newSpd = Math.hypot(velArr[p3] - sim.vel[c3], velArr[p3 + 1] - sim.vel[c3 + 1], velArr[p3 + 2] - sim.vel[c3 + 2]);
    return {
      craftId,
      mode,
      dominantBodyId: sim.meta[cIdx]?.id ?? 'sun',
      appliedDv_ms: [dvx, dvy, dvz],
      appliedMag_ms: dvUsed,
      totalDvUsed_ms: isTp ? sim.tpMeta[tpIdx].totalDvUsed_ms : dvUsed,
      newSpeed_ms: newSpd,
    };
  }

  /**
   * Compute live 2-body osculating orbit ellipse/hyperbola + Apoapsis/Periapsis/Closest Approach markers.
   */
  function computeCraftConicMarkers(sim, craftId, { centralBodyId = null, targetBodyId = null, frameOrigin = 'helio', samples = 64 } = {}) {
    if (!sim || !sim.n) return null;
    const tpIdx = (sim.tpMeta ?? []).findIndex((m) => m.id === craftId);
    const mIdx = tpIdx >= 0 ? -1 : sim.meta.findIndex((m) => m.id === craftId);
    if (tpIdx < 0 && mIdx < 0) return null;

    const posArr = tpIdx >= 0 ? sim.tpPos : sim.pos;
    const velArr = tpIdx >= 0 ? sim.tpVel : sim.vel;
    const p3 = (tpIdx >= 0 ? tpIdx : mIdx) * 3;
    const cIdx = findDominantAttractorIndex(sim, posArr[p3], posArr[p3 + 1], posArr[p3 + 2], centralBodyId);
    const c3 = cIdx * 3;
    const mu = sim.gm[cIdx];
    if (!(mu > 0)) return null;

    const rx = posArr[p3] - sim.pos[c3];
    const ry = posArr[p3 + 1] - sim.pos[c3 + 1];
    const rz = posArr[p3 + 2] - sim.pos[c3 + 2];
    const vx = velArr[p3] - sim.vel[c3];
    const vy = velArr[p3 + 1] - sim.vel[c3 + 1];
    const vz = velArr[p3 + 2] - sim.vel[c3 + 2];

    const r = Math.hypot(rx, ry, rz);
    const v2 = vx * vx + vy * vy + vz * vz;
    if (r <= 1e-6) return null;

    const hx = ry * vz - rz * vy;
    const hy = rz * vx - rx * vz;
    const hz = rx * vy - ry * vx;
    const hMag = Math.hypot(hx, hy, hz);
    const rDotV = rx * vx + ry * vy + rz * vz;

    // Eccentricity vector: eVec = ((v^2 - mu/r)*r - (r.v)*v) / mu
    const coeffR = v2 - mu / r;
    const ex = (coeffR * rx - rDotV * vx) / mu;
    const ey = (coeffR * ry - rDotV * vy) / mu;
    const ez = (coeffR * rz - rDotV * vz) / mu;
    const e = Math.hypot(ex, ey, ez);

    const specEnergy = 0.5 * v2 - mu / r;
    const a_m = Math.abs(specEnergy) > 1e-12 ? -mu / (2 * specEnergy) : Infinity;
    const pParam_m = (hMag * hMag) / mu;
    const isBound = e < 0.9999 && specEnergy < 0 && Number.isFinite(a_m) && a_m > 0;
    const periapsis_m = e > 1e-9 ? pParam_m / (1 + e) : r;
    const apoapsis_m = isBound ? a_m * (1 + e) : null;
    const period_s = isBound ? 2 * Math.PI * Math.sqrt((a_m * a_m * a_m) / mu) : null;

    // Basis in orbital plane: P_hat along eVec (or current r_hat when circular), Q_hat = h_hat x P_hat
    let px = e > 1e-7 ? ex / e : rx / r;
    let py = e > 1e-7 ? ey / e : ry / r;
    let pz = e > 1e-7 ? ez / e : rz / r;
    const hNorm = hMag > 1e-9 ? hMag : 1;
    const hnx = hx / hNorm;
    const hny = hy / hNorm;
    const hnz = hz / hNorm;
    let qx = hny * pz - hnz * py;
    let qy = hnz * px - hnx * pz;
    let qz = hnx * py - hny * px;
    const qMag = Math.hypot(qx, qy, qz) || 1;
    qx /= qMag; qy /= qMag; qz /= qMag;

    const s3 = (sim.centralIndex ?? 0) * 3;
    const fOff = frameOrigin === 'helio' ? [sim.pos[s3], sim.pos[s3 + 1], sim.pos[s3 + 2]] : [0, 0, 0];
    const centerInFrame = [sim.pos[c3] - fOff[0], sim.pos[c3 + 1] - fOff[1], sim.pos[c3 + 2] - fOff[2]];

    const periapsisPos_m = [
      centerInFrame[0] + px * periapsis_m,
      centerInFrame[1] + py * periapsis_m,
      centerInFrame[2] + pz * periapsis_m,
    ];
    const apoapsisPos_m = apoapsis_m !== null
      ? [
        centerInFrame[0] - px * apoapsis_m,
        centerInFrame[1] - py * apoapsis_m,
        centerInFrame[2] - pz * apoapsis_m,
      ]
      : null;

    const nPts = Math.max(16, Math.min(128, Math.trunc(samples)));
    const maxNu = isBound ? Math.PI * 2 : Math.min(Math.PI * 0.88, Math.acos(Math.max(-0.98, -1 / Math.max(1.02, e))));
    const predictedPoints_m = [];
    for (let k = 0; k <= nPts; k += 1) {
      const nu = isBound ? (k / nPts) * Math.PI * 2 : -maxNu + (k / nPts) * (2 * maxNu);
      const denom = 1 + e * Math.cos(nu);
      if (denom <= 1e-4) continue;
      const rNu = Math.min(45 * auM, pParam_m / denom);
      const cosN = Math.cos(nu);
      const sinN = Math.sin(nu);
      predictedPoints_m.push([
        centerInFrame[0] + rNu * (cosN * px + sinN * qx),
        centerInFrame[1] + rNu * (cosN * py + sinN * qy),
        centerInFrame[2] + rNu * (cosN * pz + sinN * qz),
      ]);
    }

    let closestApproach = null;
    if (targetBodyId) {
      const tIdx = sim.meta.findIndex((m) => m.id === targetBodyId);
      if (tIdx >= 0) {
        const t3 = tIdx * 3;
        const tPos = [sim.pos[t3] - fOff[0], sim.pos[t3 + 1] - fOff[1], sim.pos[t3 + 2] - fOff[2]];
        let bestD = Infinity;
        let bestPt = null;
        for (const pt of predictedPoints_m) {
          const d = Math.hypot(pt[0] - tPos[0], pt[1] - tPos[1], pt[2] - tPos[2]);
          if (d < bestD) {
            bestD = d;
            bestPt = pt;
          }
        }
        if (bestPt) {
          closestApproach = {
            targetId: targetBodyId,
            minDist_m: bestD,
            minDist_km: bestD / 1000,
            minDist_AU: bestD / auM,
            point_m: bestPt,
          };
        }
      }
    }

    return {
      craftId,
      dominantBodyId: sim.meta[cIdx]?.id ?? 'sun',
      dominantBodyName: sim.meta[cIdx]?.name ?? 'Sun',
      isBound,
      a_m,
      e,
      period_s,
      periapsis_m,
      apoapsis_m,
      periapsis_AU: periapsis_m / auM,
      apoapsis_AU: apoapsis_m !== null ? apoapsis_m / auM : null,
      periapsisPos_m,
      apoapsisPos_m,
      predictedPoints_m,
      closestApproach,
    };
  }

  return Object.freeze({
    presets: NBODY_PRESETS,
    spawnTemplates: SANDBOX_SPAWN_TEMPLATES,
    maxBodies: MAX_NBODY_BODIES,
    maxTestParticles: MAX_TEST_PARTICLES,
    createSimulation,
    createSimulationFromPreset,
    stepSimulation,
    addHypotheticalBody,
    mutateBodyState,
    launchTestCraft,
    removeTestCraft,
    applyCraftBurn,
    computeCraftConicMarkers,
    getSnapshot,
    exportStateMirror,
    importStateMirror,
    predictTrajectories,
    predictCloseApproach,
    computeSlingshotConicPreview,
    computeConservedQuantities,
  });
}
