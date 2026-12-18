/**
 * Numerical Schwarzschild Binet geodesic orbit integrator (RK4, pure DOM-free).
 * Integrates dimensionless u(phi) = r_s / r:
 *   d^2u/dphi^2 + u = 1 / (2 * ell^2) + (3/2) * u^2
 * Conserves orbital energy E = (u')^2 + u^2 - u/ell^2 - u^3.
 */

import { ACCURACY_TIERS, REPRESENTATIONS, createScienceResult } from '../accuracy.js';
import { assertPositive, assertRange } from '../errors.js';

export function createOrbitsModule() {
  function integrateSchwarzschildOrbit({
    ellTilde = 4.2,
    eccentricity = 0.25,
    orbits = 3.5,
    dPhi = 0.01,
    includeGR = true,
  } = {}) {
    assertRange(ellTilde, 1.2, 100, 'ellTilde');
    assertRange(eccentricity, 0, 0.75, 'eccentricity');
    assertRange(orbits, 0.5, 10, 'orbits');
    assertPositive(dPhi, 'dPhi');

    const inv2Ell2 = 1 / (2 * ellTilde * ellTilde);
    const invEll2 = 1 / (ellTilde * ellTilde);
    const grFactor = includeGR ? 1.5 : 0;

    const deriv = (u, du) => [du, inv2Ell2 - u + grFactor * u * u];
    const energy = (u, du) => du * du + u * u - u * invEll2 - (includeGR ? u * u * u : 0);

    // Start at periapsis u0 = (1 + e) / (2 * ell^2), du/dphi = 0
    let u = (1 + eccentricity) * inv2Ell2;
    let du = 0;
    let phi = 0;
    const E0 = energy(u, du);
    let maxEnergyDrift = 0;

    const maxSteps = Math.ceil((orbits * 2 * Math.PI) / dPhi);
    const stride = Math.max(1, Math.floor(maxSteps / 700));
    const points = [{ x: (1 / u), y: 0, phi: 0, rOverRs: 1 / u }];

    let prevDu = 0;
    let firstPerihelionPhi = null;
    let escaped = false;
    let plunged = false;

    for (let step = 1; step <= maxSteps; step++) {
      const [k1u, k1v] = deriv(u, du);
      const [k2u, k2v] = deriv(u + 0.5 * dPhi * k1u, du + 0.5 * dPhi * k1v);
      const [k3u, k3v] = deriv(u + 0.5 * dPhi * k2u, du + 0.5 * dPhi * k2v);
      const [k4u, k4v] = deriv(u + dPhi * k3u, du + dPhi * k3v);

      u += (dPhi / 6) * (k1u + 2 * k2u + 2 * k3u + k4u);
      du += (dPhi / 6) * (k1v + 2 * k2v + 2 * k3v + k4v);
      phi += dPhi;

      if (!Number.isFinite(u) || u >= 1.0) {
        plunged = true;
        break;
      }
      if (u <= 1e-6) {
        escaped = true;
        break;
      }

      const drift = Math.abs(energy(u, du) - E0);
      if (drift > maxEnergyDrift) maxEnergyDrift = drift;

      if (firstPerihelionPhi === null && step > 20 && prevDu > 0 && du <= 0) {
        const f = prevDu / (prevDu - du);
        firstPerihelionPhi = phi - dPhi + f * dPhi;
      }
      prevDu = du;

      if (step % stride === 0 || step === maxSteps) {
        const r = 1 / u;
        points.push({ x: r * Math.cos(phi), y: r * Math.sin(phi), phi, rOverRs: r });
      }
    }

    const measuredShift_rad = firstPerihelionPhi !== null ? firstPerihelionPhi - 2 * Math.PI : 0;
    const weakField1PN_rad = includeGR ? (1.5 * Math.PI) / (ellTilde * ellTilde) : 0;

    return createScienceResult({
      value: {
        points,
        measuredShift_deg: (measuredShift_rad * 180) / Math.PI,
        weakField1PN_deg: (weakField1PN_rad * 180) / Math.PI,
        maxEnergyDrift,
        plunged,
        escaped,
        ellTilde,
        eccentricity,
        includeGR,
      },
      unit: 'deg',
      tier: ACCURACY_TIERS.NUMERICAL_SIM,
      model: includeGR ? 'gr-schwarzschild-binet-rk4' : 'newton-kepler-binet-rk4',
      validRange: 'Timelike test-particle orbit around static Schwarzschild mass (units of r_s)',
      approximationNote: `Fixed-step RK4 integration (dPhi=${dPhi} rad). Shows strong-field precession beyond 1PN formula 3*pi/(2*ell^2).`,
      sourceRef: 'Schwarzschild geodesic Binet equation (1916)',
      representation: REPRESENTATIONS.GEOMETRIC,
    });
  }

  return Object.freeze({ integrateSchwarzschildOrbit });
}
