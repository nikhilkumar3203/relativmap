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

    return {
      n,
      meta,
      gm,
      pos,
      vel,
      properDiff_s,
      scratch,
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
    const { n, pos, vel, gm, scratch, softening_m, include1PN, centralIndex } = sim;
    const acc = scratch.acc;
    const halfH = 0.5 * h;
    for (let i = 0; i < n * 3; i += 1) {
      vel[i] += halfH * acc[i];
      pos[i] += h * vel[i];
    }
    const minPair = computeAccelerationsInto(n, pos, vel, gm, acc, { softening_m, include1PN, centralIndex });
    for (let i = 0; i < n * 3; i += 1) {
      vel[i] += halfH * acc[i];
    }
    return minPair;
  }

  function stepYoshida4(sim, h) {
    const { n, pos, vel, gm, scratch, softening_m, include1PN, centralIndex } = sim;
    const acc = scratch.acc;
    const len = n * 3;
    let minPair = sim.minPair_m;

    for (let i = 0; i < len; i += 1) pos[i] += YOS_C[0] * h * vel[i];
    for (let s = 0; s < 3; s += 1) {
      minPair = computeAccelerationsInto(n, pos, vel, gm, acc, { softening_m, include1PN, centralIndex });
      const dH = YOS_D[s] * h;
      const cNext = YOS_C[s + 1] * h;
      for (let i = 0; i < len; i += 1) {
        vel[i] += dH * acc[i];
        pos[i] += cNext * vel[i];
      }
    }
    // Refresh acc at final state so callers/switches see up-to-date acceleration
    minPair = computeAccelerationsInto(n, pos, vel, gm, acc, { softening_m, include1PN, centralIndex });
    return minPair;
  }

  function stepRK4(sim, h) {
    const { n, pos, vel, gm, scratch, softening_m, include1PN, centralIndex } = sim;
    const { k1r, k1v, k2r, k2v, k3r, k3v, k4r, k4v, tmpR, tmpV, acc } = scratch;
    const len = n * 3;

    computeAccelerationsInto(n, pos, vel, gm, k1v, { softening_m, include1PN, centralIndex });
    for (let i = 0; i < len; i += 1) {
      k1r[i] = vel[i];
      tmpR[i] = pos[i] + 0.5 * h * k1r[i];
      tmpV[i] = vel[i] + 0.5 * h * k1v[i];
    }

    computeAccelerationsInto(n, tmpR, tmpV, gm, k2v, { softening_m, include1PN, centralIndex });
    for (let i = 0; i < len; i += 1) {
      k2r[i] = tmpV[i];
      tmpR[i] = pos[i] + 0.5 * h * k2r[i];
      tmpV[i] = vel[i] + 0.5 * h * k2v[i];
    }

    computeAccelerationsInto(n, tmpR, tmpV, gm, k3v, { softening_m, include1PN, centralIndex });
    for (let i = 0; i < len; i += 1) {
      k3r[i] = tmpV[i];
      tmpR[i] = pos[i] + h * k3r[i];
      tmpV[i] = vel[i] + h * k3v[i];
    }

    const minPair = computeAccelerationsInto(n, tmpR, tmpV, gm, k4v, { softening_m, include1PN, centralIndex });
    for (let i = 0; i < len; i += 1) {
      k4r[i] = tmpV[i];
      pos[i] += (h / 6) * (k1r[i] + 2 * k2r[i] + 2 * k3r[i] + k4r[i]);
      vel[i] += (h / 6) * (k1v[i] + 2 * k2v[i] + 2 * k3v[i] + k4v[i]);
    }
    computeAccelerationsInto(n, pos, vel, gm, acc, { softening_m, include1PN, centralIndex });
    return minPair;
  }

  function stepRK45Adaptive(sim, targetDt_s, relTol = 1e-10) {
    const { n, pos, vel, gm, scratch, softening_m, include1PN, centralIndex } = sim;
    const { k1r, k1v, k2r, k2v, k3r, k3v, k4r, k4v, k5r, k5v, k6r, k6v, k7r, k7v, tmpR, tmpV } = scratch;
    const len = n * 3;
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

      const stage = (aRow, krOut, kvOut) => {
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
        return computeAccelerationsInto(n, tmpR, tmpV, gm, kvOut, { softening_m, include1PN, centralIndex });
      };

      stage(DP_A[1], k2r, k2v);
      stage(DP_A[2], k3r, k3v);
      stage(DP_A[3], k4r, k4v);
      stage(DP_A[4], k5r, k5v);
      stage(DP_A[5], k6r, k6v);
      const mp = stage(DP_A[6], k7r, k7v);

      let maxErr = 0;
      for (let i = 0; i < len; i += 1) {
        const errR = Math.abs(h * (DP_E[0] * k1r[i] + DP_E[2] * k3r[i] + DP_E[3] * k4r[i] + DP_E[4] * k5r[i] + DP_E[5] * k6r[i] + DP_E[6] * k7r[i]));
        const errV = Math.abs(h * (DP_E[0] * k1v[i] + DP_E[2] * k3v[i] + DP_E[3] * k4v[i] + DP_E[4] * k5v[i] + DP_E[5] * k6v[i] + DP_E[6] * k7v[i]));
        const scaleR = Math.max(1e6, Math.abs(pos[i]));
        const scaleV = Math.max(1.0, Math.abs(vel[i]));
        maxErr = Math.max(maxErr, errR / (relTol * scaleR), errV / (relTol * scaleV));
      }

      if (maxErr <= 1.0 || Math.abs(h) <= 1.0) {
        for (let i = 0; i < len; i += 1) {
          pos[i] += h * (DP_A[6][0] * k1r[i] + DP_A[6][2] * k3r[i] + DP_A[6][3] * k4r[i] + DP_A[6][4] * k5r[i] + DP_A[6][5] * k6r[i]);
          vel[i] += h * (DP_A[6][0] * k1v[i] + DP_A[6][2] * k3v[i] + DP_A[6][3] * k4v[i] + DP_A[6][4] * k5v[i] + DP_A[6][5] * k6v[i]);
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

  /**
   * Advance simulation cleanly by signed `deltaSim_s` (positive or negative) using fixed/capped sub-steps.
   * Integrates time-reversible weak-field proper-time differential d(tau - t) cleanly across sub-steps.
   */
  function stepSimulation(sim, deltaSim_s, { maxSubsteps = 240 } = {}) {
    assertFinite(deltaSim_s, 'deltaSim_s');
    if (deltaSim_s === 0) {
      return { substepsUsed: 0, requestedDeltaSim_s: 0, actualAdvanced_s: 0, achievedRatio: 1, throttled: false };
    }

    const dir = Math.sign(deltaSim_s);
    const absDt = Math.abs(deltaSim_s);
    const subH = Math.min(sim.dt_s, absDt);
    let nSteps = Math.max(1, Math.round(absDt / subH));
    let actualSubH = absDt / nSteps;
    let throttled = false;

    if (nSteps > maxSubsteps) {
      nSteps = maxSubsteps;
      actualSubH = sim.dt_s;
      throttled = true;
    }

    const signedH = dir * actualSubH;
    let minPair = sim.minPair_m;
    const rate0 = sim.scratch.tauRate0;
    const rate1 = sim.scratch.tauRate1;
    for (let s = 0; s < nSteps; s += 1) {
      computeProperRateInto(sim.n, sim.pos, sim.vel, sim.gm, sim.softening_m, rate0);
      if (sim.integrator === 'verlet') minPair = stepVerlet(sim, signedH);
      else if (sim.integrator === 'rk4') minPair = stepRK4(sim, signedH);
      else if (sim.integrator === 'rk45') minPair = stepRK45Adaptive(sim, signedH);
      else minPair = stepYoshida4(sim, signedH);
      computeProperRateInto(sim.n, sim.pos, sim.vel, sim.gm, sim.softening_m, rate1);
      for (let i = 0; i < sim.n; i += 1) {
        sim.properDiff_s[i] += 0.5 * (rate0[i] + rate1[i]) * signedH;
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

  function mutateBodyState(sim, bodyId, { massMult = null, speedMult = null } = {}) {
    const idx = sim.meta.findIndex((m) => m.id === bodyId);
    if (idx < 0) throw new PhysicsValidationError('UNKNOWN_BODY', `Body "${bodyId}" not in active N-body system`);
    if (massMult !== null) {
      assertPositive(massMult, 'massMult');
      sim.gm[idx] *= massMult;
      sim.meta[idx].gm_m3s2 = sim.gm[idx];
    }
    if (speedMult !== null) {
      assertFinite(speedMult, 'speedMult');
      const i3 = idx * 3;
      sim.vel[i3] *= speedMult;
      sim.vel[i3 + 1] *= speedMult;
      sim.vel[i3 + 2] *= speedMult;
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
        bodyCount: sim.n,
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
    return {
      n: sim.n,
      meta: sim.meta.map((m) => ({ ...m })),
      gm: new Float64Array(sim.gm),
      pos: new Float64Array(sim.pos),
      vel: new Float64Array(sim.vel),
      properDiff_s: new Float64Array(sim.properDiff_s ?? new Float64Array(sim.n)),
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

  return Object.freeze({
    presets: NBODY_PRESETS,
    maxBodies: MAX_NBODY_BODIES,
    createSimulation,
    createSimulationFromPreset,
    stepSimulation,
    addHypotheticalBody,
    mutateBodyState,
    getSnapshot,
    exportStateMirror,
    importStateMirror,
    predictTrajectories,
    computeConservedQuantities,
  });
}
