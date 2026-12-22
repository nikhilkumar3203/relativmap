/**
 * Pure vertical 1080x1920 PNG card specification builder for Gravity & Spacetime Lab.
 * Extracted from ui/gravity-view.js in Stage B and updated to fix:
 *  - Kerr outer horizon r_+ and observer radius r_m tidal readout when spinChi > 0
 *  - Hafele-Keating multi-leg title/filename/band label
 *  - Clock Lab scenario metadata (Earth, Active Body, Neutron Star, Black Hole)
 */

export function buildGravityCardSpec({
  activeSub,
  engine,
  SCALE_COMPARISONS,
  getActiveSpacetimeBody,
  radiusSliderVal,
  spinChi,
  spacetimeVisualMode,
  hkMode,
  hkLegs,
  hkDirection,
  hkLatitude_deg,
  hkAltitude_m,
  hkAirspeed_ms,
  computeHkResult,
  muonHeight_m,
  muonBeta,
  muonTau0_s = 2.2e-6,
  lensSrcX,
  lensSrcY,
  lensMassMult = 1.0,
  eclipseProbeB = 1.15,
  eclipseExag = 600,
  orbitEll,
  orbitEcc,
  cachedGrOrb = null,
  getLadderExportData,
}) {
  const dOpts = { auM: engine.constants.AU.value, lyM: engine.constants.ly.value };

  if (activeSub === 'spacetime') {
    const b = getActiveSpacetimeBody();
    const rs_m = engine.gr.schwarzschildRadiusFromGM(b.gm_m3s2).value;
    const rRatio = 1.01 * Math.pow(100 / 1.01, radiusSliderVal / 1000);
    const r_m = rRatio * rs_m;
    const kerr = engine.gr.kerrBlackHoleProfile(b.gm_m3s2, spinChi).value;
    const evalR = spinChi > 0 ? Math.max(r_m, kerr.rPlus_m) : r_m;
    const clk = engine.gr.schwarzschildClockRate(Math.max(rs_m * 1.0001, r_m), rs_m).value;
    const tideAtR = engine.gr.tidalAccelerationAtRadius(b.gm_m3s2, evalR, 2.0).value;
    const isSolid = Boolean(b.radius_m && b.radius_m > rs_m);

    return {
      title: b.name,
      subtitle: `${isSolid ? 'Compact/Solid Body' : spinChi > 0 ? `Kerr spin chi=${spinChi.toFixed(3)}` : 'Static Schwarzschild'} at ${rRatio.toFixed(2)} r_s`,
      tierLabel: spacetimeVisualMode === 'shadow' ? 'HYPOTHETICAL' : 'EXACT',
      tierColor: spacetimeVisualMode === 'shadow' ? '#F43F5E' : '#2DD4BF',
      rows: [
        {
          label: isSolid ? 'Physical Surface R' : spinChi > 0 ? 'Kerr Outer Horizon r_+' : 'Event Horizon (r_s)',
          value: engine.units.formatDistance(isSolid ? b.radius_m : kerr.rPlus_m, dOpts),
          color: '#F43F5E',
        },
        {
          label: isSolid ? 'Schwarzschild r_s' : 'Prograde ISCO',
          value: engine.units.formatDistance(isSolid ? rs_m : kerr.progradeIsco_m, dOpts),
          color: '#38BDF8',
        },
        {
          label: 'Static Rate d_tau/dt_inf',
          value: spinChi > 0 ? `${clk.dtauOverDt.toFixed(5)} (Schwarz. ref)` : clk.dtauOverDt.toFixed(5),
          color: '#2DD4BF',
        },
        {
          label: `2 m Tidal Pull @ ${rRatio.toFixed(2)} r_s`,
          value: `${tideAtR.accelDiff_g.toExponential(2)} g`,
          color: '#F59E0B',
        },
      ],
      footerNote: SCALE_COMPARISONS[b.id] ?? (isSolid ? 'Physical surface sits outside r_s (not a black hole).' : 'Custom/imported relativistic gravity profile.'),
      sourceText: 'RelativMap · Schwarzschild / Kerr (1963) / Bardeen et al. (1972)',
      filename: `relativmap-${b.id}.png`,
    };
  }

  if (activeSub === 'hk') {
    const { lapTime_s, grNs, srNs, netNs, isMulti, effDir } = computeHkResult();
    const titleDir = isMulti ? `MULTI-LEG (${hkLegs.length})` : hkDirection.toUpperCase();
    const obsBand = isMulti
      ? (effDir === 'east' ? '-59 ± 10 ns (East ref)' : effDir === 'west' ? '+273 ± 7 ns (West ref)' : 'Zero Sagnac bias')
      : (hkDirection === 'east' ? '-59 ± 10 ns' : hkDirection === 'west' ? '+273 ± 7 ns' : 'No Sagnac bias');
    return {
      title: `Hafele–Keating (${titleDir})`,
      subtitle: isMulti
        ? `${hkLegs.length}-leg custom flight plan (${(lapTime_s / 3600).toFixed(1)} hr total)`
        : `${hkLatitude_deg > 0 ? `${hkLatitude_deg}°N track` : 'Equatorial lap'} at ${(hkAltitude_m / 1000).toFixed(1)} km & ${hkAirspeed_ms} m/s (${(lapTime_s / 3600).toFixed(1)} hr)`,
      tierLabel: 'WEAK-FIELD',
      tierColor: '#F59E0B',
      rows: [
        { label: 'GR Altitude Gain', value: `+${grNs.toFixed(1)} ns`, color: '#F59E0B' },
        { label: 'SR Velocity Shift', value: `${srNs >= 0 ? '+' : ''}${srNs.toFixed(1)} ns`, color: '#38BDF8' },
        { label: isMulti ? 'Cumulative Net Offset' : hkLatitude_deg > 0 ? `Net @ ${hkLatitude_deg}°N` : 'Net Idealized Offset', value: `${netNs >= 0 ? '+' : ''}${netNs.toFixed(1)} ns`, color: netNs < 0 ? '#F43F5E' : '#2DD4BF' },
        { label: '1971 Observed Band', value: obsBand, color: '#E6EDF5' },
      ],
      footerNote: 'Eastward loses to Earth spin; Westward & Polar gain against ground clocks.',
      sourceText: 'RelativMap · Hafele & Keating (1972)',
      filename: `relativmap-hk-${isMulti ? 'multileg' : hkDirection}.png`,
    };
  }

  if (activeSub === 'muons') {
    const res = engine.sr.muonSurvival(muonHeight_m, muonBeta, muonTau0_s).value;
    return {
      title: 'Cosmic-Ray Muons Prove Relativity',
      subtitle: `${Math.round(muonHeight_m)} m drop at ${muonBeta.toFixed(3)}c (τ₀=${(muonTau0_s * 1e6).toFixed(2)} us, γ=${res.gamma.toFixed(2)})`,
      tierLabel: 'EXACT',
      tierColor: '#2DD4BF',
      rows: [
        { label: 'Classical Survival (No SR)', value: res.classicalSurvivalFraction < 1e-4 ? `${(res.classicalSurvivalFraction * 100).toExponential(2)}%` : `${(res.classicalSurvivalFraction * 100).toFixed(2)}%`, color: '#F43F5E' },
        { label: 'Relativistic Survival', value: `${(res.relativisticSurvivalFraction * 100).toFixed(2)}%`, color: '#2DD4BF' },
        { label: 'Classical Mean Range', value: `${res.classicalMeanRange_m.toFixed(1)} m`, color: '#9FB0C4' },
        { label: 'Relativistic Mean Range', value: `${res.relativisticMeanRange_m.toFixed(1)} m`, color: '#38BDF8' },
      ],
      footerNote: 'Frisch & Smith (1963): 563/hr on Mt. Washington -> 412/hr at sea level (~27 expected classically).',
      sourceText: 'RelativMap · Frisch & Smith (1963)',
      filename: 'relativmap-muons.png',
    };
  }

  if (activeSub === 'lensing') {
    const thetaE = Math.sqrt(Math.max(0.05, lensMassMult));
    const u = Math.hypot(lensSrcX, lensSrcY) / thetaE;
    const res = engine.lensing.pointMassImages(u, thetaE).value;
    return {
      title: 'Gravitational Lensing & Einstein Rings',
      subtitle: `Point-mass thin lens (${lensMassMult.toFixed(2)}x mass) at offset u = ${u.toFixed(3)} theta_E`,
      tierLabel: 'WEAK-FIELD',
      tierColor: '#F59E0B',
      rows: [
        { label: 'Source Alignment (u)', value: `${u.toFixed(3)} theta_E`, color: '#38BDF8' },
        { label: 'Primary Image (theta+)', value: `${res.thetaPlus.toFixed(3)} theta_E0`, color: '#2DD4BF' },
        { label: 'Secondary Image (theta-)', value: `${res.thetaMinus.toFixed(3)} theta_E0`, color: '#F59E0B' },
        { label: 'Total Magnification', value: res.totalMagnification >= 999 ? '>>100x*' : `${res.totalMagnification.toFixed(2)}x`, color: '#E6EDF5' },
      ],
      footerNote: 'Aligning background source behind the mass (u -> 0) stretches images into a symmetric Einstein Ring.',
      sourceText: 'RelativMap · Weak-Field Thin-Lens Equation',
      filename: 'relativmap-lensing.png',
    };
  }

  if (activeSub === 'eclipse') {
    const rSun = engine.constants.R_sun.value;
    const defl = engine.gr.solarLightDeflection(eclipseProbeB * rSun).value;
    return {
      title: 'Eddington 1919 Solar Eclipse Test',
      subtitle: `Probe star at b = ${eclipseProbeB.toFixed(2)} R_sun — GR is double Newton`,
      tierLabel: 'WEAK-FIELD',
      tierColor: '#F59E0B',
      rows: [
        { label: 'GR Deflection @ b', value: `${defl.deflection_arcsec.toFixed(4)}"`, color: '#2DD4BF' },
        { label: 'Newtonian Half @ b', value: `${defl.newtonian_arcsec.toFixed(4)}"`, color: '#38BDF8' },
        { label: 'Ratio (GR / Newton)', value: '2.000x', color: '#F59E0B' },
        { label: 'Vector Magnification', value: `${eclipseExag}x`, color: '#E6EDF5' },
      ],
      footerNote: `On-screen arrows are magnified ${eclipseExag}x (${eclipseExag <= 10 ? 'near true scale — shift < 1 px!' : 'true 1.7512" limb shift is ~1/550 of Sun radius'}).`,
      sourceText: 'RelativMap · Dyson/Eddington/Davidson (1919) / IAU 2015',
      filename: 'relativmap-eclipse-1919.png',
    };
  }

  if (activeSub === 'orbits') {
    const grOrb = (cachedGrOrb ?? engine.orbits.integrateSchwarzschildOrbit({ ellTilde: orbitEll, eccentricity: orbitEcc, orbits: 4, dPhi: 0.015, includeGR: true })).value;
    const rsNS = engine.gr.schwarzschildRadiusFromGM(1.4 * engine.constants.GM_sun.value).value;
    const vis = engine.lensing.neutronStarSurfaceVisibility(10000, rsNS).value;
    return {
      title: 'Strong-Field Orbits & Sky Bending',
      subtitle: `Schwarzschild RK4 geodesic (l_tilde = ${orbitEll.toFixed(1)}, e = ${orbitEcc.toFixed(2)})`,
      tierLabel: 'NUMERICAL',
      tierColor: '#38BDF8',
      rows: [
        { label: 'RK4 Precession / Orbit', value: grOrb.plunged ? 'PLUNGED' : `${grOrb.measuredShift_deg.toFixed(2)} deg`, color: '#F59E0B' },
        { label: 'Integrator |Delta E|', value: grOrb.maxEnergyDrift.toExponential(2), color: '#2DD4BF' },
        { label: '1.4 M_sun NS Visibility', value: `${(vis.visibleFraction * 100).toFixed(1)}% (vs 50%)`, color: '#38BDF8' },
        { label: 'NS Max Viewing Angle', value: `${vis.psiMax_deg.toFixed(1)} deg`, color: '#E6EDF5' },
      ],
      footerNote: 'General relativity closes Mercury by +42.98"/century and lets you see past a neutron star horizon.',
      sourceText: 'RelativMap · Binet RK4 Geodesic / Beloborodov (2002)',
      filename: 'relativmap-orbits-ns.png',
    };
  }

  return getLadderExportData();
}
