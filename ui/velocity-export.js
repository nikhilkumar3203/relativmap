/**
 * Context-aware 1080x1920 vertical PNG card spec builder for all Velocity 6.0 labs.
 * Fixes the legacy gap where Minkowski Boost exported the generic Ruler-Frame card.
 */

export function buildVelocityCardSpec({
  activeSubTab = 'motion',
  motionMode = 'MEASUREMENT',
  spacetimeMode = 'boost',
  engine,
  eta = 0,
  baseline = { label: 'Baseline', length_m: 1000 },
  mass_kg = 1,
  walkSpeed_ms = 1.4,
  andromedaShift_days = 0,
  sgrShift_hr = 0,
  causalInfo = null,
  lightClockInfo = null,
  restWavelength_nm = 532,
  beamAngleDeg = 90,
  frameLabel = 'Lab Frame',
  boostSign = 1,
  pinCount = 0,
  collisionInfo = null,
  collisionFrame = 'lab',
}) {
  const safeEta = Math.max(0, Math.min(15, eta || 0));
  const c = engine.constants.c.value;
  const gammaVal = engine.sr.gammaFromRapidity(safeEta).value;
  const gamma = gammaVal.gamma;
  const beta = engine.sr.betaFromRapidity(safeEta).value.beta;
  const distOpts = { auM: engine.constants.AU.value, lyM: engine.constants.ly.value };
  const speedText = engine.units.formatBetaFromRapidity(safeEta);

  if (activeSubTab === 'spacetime' && spacetimeMode === 'andromeda') {
    return {
      title: 'The Andromeda Paradox',
      subtitle: `Strolling at ${walkSpeed_ms >= 0 ? '+' : ''}${walkSpeed_ms.toFixed(1)} m/s tilts simultaneous "now" across 2.537 Mly`,
      tierLabel: 'EXACT',
      tierColor: '#2DD4BF',
      rows: [
        { label: 'Walking Velocity', value: `${walkSpeed_ms >= 0 ? '+' : ''}${walkSpeed_ms.toFixed(1)} m/s`, color: '#E6EDF5' },
        { label: 'Andromeda "Now" Shift', value: `${andromedaShift_days >= 0 ? '+' : ''}${andromedaShift_days.toFixed(3)} days`, color: '#2DD4BF' },
        { label: 'Opposite Passersby Gap', value: `${(Math.abs(andromedaShift_days) * 2).toFixed(3)} days`, color: '#F43F5E' },
        { label: 'Sgr A* (26.7 kly) Shift', value: `${sgrShift_hr >= 0 ? '+' : ''}${sgrShift_hr.toFixed(2)} hr`, color: '#38BDF8' },
      ],
      footerNote: 'Flat Minkowski slice t = (v/c^2)*D. No causal signal travels faster than light (2.537 Myr).',
      sourceText: 'RelativMap · Penrose (1989) / Flat SR Lorentz Boost',
      filename: 'relativmap-andromeda-paradox.png',
    };
  }

  if (activeSubTab === 'spacetime') {
    const signedEta = boostSign * safeEta;
    const bg = engine.sr.minkowskiBoostGrid(signedEta).value;
    const cls = causalInfo?.classification ?? 'TIMELIKE';
    return {
      title: 'Minkowski Boost & Causality',
      subtitle: `Primed axes (x', ct') scissor ±${bg.axisTiltDeg.toFixed(1)}° around 45° light cone (${pinCount} pinned)`,
      tierLabel: 'EXACT',
      tierColor: '#38BDF8',
      rows: [
        { label: 'Boost Speed / γ', value: `${boostSign < 0 ? '-' : '+'}${speedText} · γ=${gamma >= 1e4 ? gamma.toExponential(2) : gamma.toFixed(3)}`, color: '#38BDF8' },
        { label: 'Interval Class (s²)', value: cls, color: cls === 'TIMELIKE' ? '#2DD4BF' : cls === 'SPACELIKE' ? '#F43F5E' : '#38BDF8' },
        { label: 'Scissors Opening Angle', value: `${bg.scissorsAngleDeg.toFixed(1)}°`, color: '#F59E0B' },
        { label: 'Boosted Δt′', value: causalInfo ? `${(causalInfo.dtPrime_s * 1000).toFixed(2)} ms` : '—', color: causalInfo?.orderReversed ? '#F43F5E' : '#E6EDF5' },
      ],
      footerNote: 'Flat 1+1D Minkowski invariance (c*dt)^2 - dx^2 = const. Spacelike order reverses above beta = c|dt|/|dx|.',
      sourceText: 'RelativMap · Minkowski (1908) / SI 2019',
      filename: 'relativmap-minkowski-boost.png',
    };
  }

  if (activeSubTab === 'lightclock') {
    const h = lightClockInfo?.height_m ?? 1;
    const lc = lightClockInfo ?? engine.sr.lightClockProfile({ height_m: h, beta }).value;
    return {
      title: 'Relativistic Light Clock Lab',
      subtitle: `Mirror height L = ${engine.units.formatDistance(h, distOpts)} at ${speedText}`,
      tierLabel: 'EXACT',
      tierColor: '#2DD4BF',
      rows: [
        { label: 'Proper Tick Δτ₀ (Rest)', value: engine.units.formatDuration(lc.tau0_s), color: '#2DD4BF' },
        { label: 'Coordinate Tick Δt = γΔτ₀', value: engine.units.formatDuration(lc.coordTick_s), color: '#38BDF8' },
        { label: 'Half-Bounce Diagonal Path', value: `${lc.diagLeg_m >= 1e4 ? lc.diagLeg_m.toExponential(2) : lc.diagLeg_m.toFixed(3)} m`, color: '#E6EDF5' },
        { label: 'Lorentz Factor (γ)', value: gamma >= 1e4 ? gamma.toExponential(3) : gamma.toFixed(4), color: '#F59E0B' },
      ],
      footerNote: 'Invariance (c*dt/2)^2 - (v*dt/2)^2 = L^2 forces moving light clocks to tick slower by 1/gamma.',
      sourceText: 'RelativMap · Einstein (1905) / Flat SR Vacuum',
      filename: 'relativmap-light-clock.png',
    };
  }

  if (activeSubTab === 'doppler') {
    const ang = engine.sr.dopplerAtAngle({ eta: safeEta, thetaEmitDeg: beamAngleDeg, restWavelength_nm }).value;
    const beam = engine.sr.aberrationAndBeaming(beamAngleDeg, Math.min(0.999999999, beta)).value;
    return {
      title: 'Relativistic Doppler & Beaming',
      subtitle: `Rest ${restWavelength_nm} nm at ${speedText}, θ_emit=${Math.round(beamAngleDeg)}° → θ_obs=${ang.observedAngleDeg.toFixed(1)}°`,
      tierLabel: 'OPTICAL',
      tierColor: '#2DD4BF',
      rows: [
        { label: `Observed λ(θ_emit=${Math.round(beamAngleDeg)}°)`, value: `${ang.observedWavelength_nm.toFixed(1)} nm (${ang.observedBand})`, color: ang.observedColorHex },
        { label: 'Source θ_emit=90° (Blueshift)', value: `${ang.source90Wavelength_nm.toFixed(1)} nm`, color: '#38BDF8' },
        { label: 'Observer θ_obs=90° (Redshift)', value: `${ang.obs90Wavelength_nm.toFixed(1)} nm`, color: '#F59E0B' },
        { label: 'Headlight Cone (1/γ)', value: `${beam.headlightConeDeg.toFixed(2)}° · δ⁴=${beam.beamingBolometric >= 1e3 ? beam.beamingBolometric.toExponential(1) : beam.beamingBolometric.toFixed(2)}×`, color: '#2DD4BF' },
      ],
      footerNote: 'Source θ_emit=90° blueshifts by γ; observer θ_obs=90° redshifts by γ (pure time dilation).',
      sourceText: 'RelativMap · Ives–Stilwell (1938) / Rybicki & Lightman',
      filename: 'relativmap-doppler-beaming.png',
    };
  }

  if (activeSubTab === 'collisions') {
    if (collisionInfo) {
      const f = collisionFrame === 'com' ? collisionInfo.comFrame : collisionInfo.labFrame;
      return {
        title: collisionInfo.elasticity === 0 ? 'Inelastic Sticky Collision' : 'Elastic Relativistic Bounce',
        subtitle: `1+1D ${collisionFrame === 'com' ? 'COM Frame (p=0)' : 'Lab Frame'} · mA=${collisionInfo.mA_kg} kg, mB=${collisionInfo.mB_kg} kg`,
        tierLabel: 'EXACT',
        tierColor: collisionInfo.deltaMass_kg > 1e-6 ? '#F59E0B' : '#2DD4BF',
        rows: [
          { label: 'Invariant Mass M_inv', value: `${collisionInfo.mInv_kg.toFixed(4)} kg`, color: '#2DD4BF' },
          { label: 'Mass Created (ΔM = Q/c²)', value: collisionInfo.deltaMass_kg > 1e-9 ? `+${collisionInfo.deltaMass_kg.toFixed(4)} kg` : '0 kg', color: '#F59E0B' },
          { label: 'COM Boost β_COM', value: `${collisionInfo.betaCom >= 0 ? '+' : ''}${collisionInfo.betaCom.toFixed(4)}c`, color: '#38BDF8' },
          { label: 'Total Energy E', value: `${f.before.totalEnergy_J.toExponential(3)} J`, color: '#E6EDF5' },
        ],
        footerNote: 'Exact rapidity-space conservation: E, p, and M_inv invariant across frames. 1+1D point particles.',
        sourceText: 'RelativMap · Taylor & Wheeler Spacetime Physics',
        filename: 'relativmap-collisions.png',
      };
    }
    const p = engine.sr.momentumFromRapidity(safeEta, mass_kg).value;
    const E = gamma * mass_kg * c * c;
    return {
      title: 'Relativistic 4-Momentum',
      subtitle: `${mass_kg} kg mass at ${speedText}`,
      tierLabel: 'EXACT',
      tierColor: '#38BDF8',
      rows: [
        { label: 'Total Energy (E = γmc²)', value: `${E.toExponential(3)} J`, color: '#2DD4BF' },
        { label: 'Momentum (p = sinh η · mc)', value: p === 0 ? '0 kg·m/s' : `${p.toExponential(3)} kg·m/s`, color: '#38BDF8' },
        { label: 'Kinetic Energy (K)', value: `${(gammaVal.gammaMinusOne * mass_kg * c * c).toExponential(3)} J`, color: '#F59E0B' },
        { label: 'Invariant Rest Mass', value: `${mass_kg} kg`, color: '#E6EDF5' },
      ],
      footerNote: 'Satisfies E^2 - (pc)^2 = (mc^2)^2 across all inertial frames.',
      sourceText: 'RelativMap · Special Relativity 4-Momentum',
      filename: 'relativmap-collisions.png',
    };
  }

  const keJ = gammaVal.gammaMinusOne * mass_kg * c * c;
  const isOpt = motionMode === 'OPTICAL';
  return {
    title: isOpt ? 'Terrell–Penrose Camera View' : 'Special Relativity Lab',
    subtitle: `${baseline.label} · ${frameLabel} at ${speedText}`,
    tierLabel: isOpt ? 'OPTICAL' : 'MEASUREMENT',
    tierColor: '#2DD4BF',
    rows: [
      { label: 'Lorentz Factor (γ)', value: gamma >= 1e4 ? gamma.toExponential(3) : gamma.toFixed(4), color: '#38BDF8' },
      { label: 'Contracted Length (L)', value: engine.units.formatDistance(baseline.length_m / gamma, distOpts), color: '#2DD4BF' },
      { label: '1 hr Proper Time → Rest', value: engine.units.formatDuration(gamma * 3600), color: '#E6EDF5' },
      { label: `Kinetic Energy (${mass_kg} kg)`, value: keJ === 0 ? '0 J' : `${keJ.toExponential(2)} J`, color: '#F59E0B' },
    ],
    footerNote: isOpt
      ? `OPTICAL camera rotation = ${(Math.asin(Math.min(0.985, beta)) * (180 / Math.PI)).toFixed(1)} deg (clamped β<=0.985); NOT Lorentz ruler contraction.`
      : 'Equal-time ruler contraction L0/gamma (symmetric between Lab & Ship frames; NOT camera appearance).',
    sourceText: 'RelativMap · Terrell (1959) / Penrose (1959) / SI 2019',
    filename: 'relativmap-velocity.png',
  };
}
