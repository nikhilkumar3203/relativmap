/**
 * Shared context-aware 1080x1920 vertical PNG card spec builder for Transit
 * (Voyages, Twin Lab, and Shapiro/Ping modes).
 */

export function buildTransitVoyageCardSpec({ voyage, accelG, engine }) {
  const v = voyage;
  const distOpts = { auM: engine.constants.AU.value, lyM: engine.constants.ly.value };
  return {
    title: v.mode === 'cruise'
      ? `${v.cruiseBeta.toFixed(2)}c Cruise to ${v.dest.name}`
      : `${accelG.toFixed(2)}g Voyage to ${v.dest.name}`,
    subtitle: v.mode === 'cruise'
      ? 'Inertial constant-speed SR flight vs vacuum light travel time'
      : v.mode === 'three-phase'
        ? '3-phase accel → coast → brake vs vacuum light travel time'
        : 'Flip-and-burn constant proper acceleration vs vacuum light travel time',
    tierLabel: engine.accuracy.ACCURACY_TIER_META[v.primaryRes.tier].label,
    tierColor: engine.accuracy.ACCURACY_TIER_META[v.primaryRes.tier].colorHex,
    rows: [
      { label: 'Earth Calendar Time', value: engine.units.formatDuration(v.coordTime_s), color: '#E6EDF5' },
      { label: 'Ship Cabin Time (Proper)', value: engine.units.formatDuration(v.properTime_s), color: '#2DD4BF' },
      {
        label: v.mode === 'cruise' ? 'Contracted Distance' : 'Peak Speed (Midpoint)',
        value: v.mode === 'cruise'
          ? engine.units.formatDistance(v.contractedDistance_m, distOpts)
          : engine.units.formatBetaFromRapidity(v.peakRapidity),
        color: '#38BDF8',
      },
      { label: 'Peak Energy / kg (K)', value: `${(v.eq.value.tonnesTNT / 1e6).toExponential(2)} Mt TNT`, color: '#F59E0B' },
    ],
    footerNote: `Light alone takes ${engine.units.formatDuration(v.light.value)}. Omits propellant mass structure, dust drag, and cosmic expansion.`,
    sourceText: `RelativMap · ${v.dest.source || 'Catalog'} · ${v.primaryRes.model}`,
    filename: `relativmap-${v.dest.id}.png`,
  };
}

export function buildTransitTwinCardSpec({ twinDistLy, beta, betaIn = beta, earthYr, shipYr, jumpYr, gamma }) {
  const asym = Math.abs(betaIn - beta) > 1e-4;
  return {
    title: asym
      ? `Twin Paradox: ${twinDistLy.toFixed(1)} ly (${beta.toFixed(2)}c / ${betaIn.toFixed(2)}c)`
      : `Twin Paradox: ${twinDistLy.toFixed(1)} ly @ ${beta.toFixed(3)}c`,
    subtitle: 'Turnaround switches inertial frames and ages Earth vs Ship asymmetrically',
    tierLabel: 'EXACT',
    tierColor: '#2DD4BF',
    rows: [
      { label: 'Earth Calendar Time', value: `${earthYr.toFixed(3)} yr`, color: '#E6EDF5' },
      { label: 'Ship Cabin Time (Proper)', value: `${shipYr.toFixed(3)} yr`, color: '#2DD4BF' },
      { label: 'Final Age Gap', value: `${(earthYr - shipYr).toFixed(3)} yr`, color: '#38BDF8' },
      { label: 'Now-Slice Jump', value: `+${jumpYr.toFixed(2)} yr`, color: '#F59E0B' },
    ],
    footerNote: `Lorentz gamma = ${gamma.toFixed(4)}. Proper time equals Minkowski worldline length.`,
    sourceText: 'RelativMap · Flat Minkowski SR',
    filename: 'relativmap-twin-paradox.png',
  };
}

export function buildTransitPingCardSpec({ pingMode, marsPhaseDeg, target, engine }) {
  const AU_M = engine.constants.AU.value;
  if (pingMode === 'moon') {
    const lt = engine.journeys.lightTravelTime(384400000).value;
    return {
      title: 'Moon Radio Lag: Wait 2.56 Seconds',
      subtitle: 'Exact finite light-speed round-trip delay at 384,400 km',
      tierLabel: 'EXACT',
      tierColor: '#2DD4BF',
      rows: [
        { label: 'Mean Earth–Moon Distance', value: '384,400 km', color: '#E6EDF5' },
        { label: 'One-Way Light Travel', value: `${lt.toFixed(3)} s`, color: '#2DD4BF' },
        { label: 'Round-Trip Radio Echo', value: `${(lt * 2).toFixed(3)} s`, color: '#38BDF8' },
        { label: 'Signal Speed', value: '299,792.458 km/s', color: '#F59E0B' },
      ],
      footerNote: 'Every Apollo voice exchange carried this built-in 2.56-second pause.',
      sourceText: 'RelativMap · NASA Earth Fact Sheet / SI 2019',
      filename: 'relativmap-moon-ping.png',
    };
  }
  if (pingMode === 'ladder' && target) {
    const lt = engine.journeys.lightTravelTime(target.distance_m).value;
    return {
      title: `Radio Lag: ${target.name}`,
      subtitle: 'Finite speed of light communication delay across deep space',
      tierLabel: 'EXACT',
      tierColor: '#2DD4BF',
      rows: [
        { label: 'Signal Distance', value: engine.units.formatDistance(target.distance_m, { auM: AU_M, lyM: engine.constants.ly.value }), color: '#E6EDF5' },
        { label: 'One-Way Command Lag', value: engine.units.formatDuration(lt), color: '#2DD4BF' },
        { label: 'Round-Trip Reply Wait', value: engine.units.formatDuration(lt * 2), color: '#38BDF8' },
        { label: 'Speed of Light c', value: '299,792,458 m/s', color: '#F59E0B' },
      ],
      footerNote: 'Even at c, live Mission Control joysticks become impossible beyond Earth orbit.',
      sourceText: `RelativMap · ${target.source}`,
      filename: `relativmap-lag-${target.id}.png`,
    };
  }
  const mars = engine.gr.marsConjunctionState({ phaseDeg: marsPhaseDeg }).value;
  return {
    title: `Mars Conjunction (${marsPhaseDeg.toFixed(1)} deg)`,
    subtitle: 'Shapiro gravitational time delay bends radio clocks near the Sun',
    tierLabel: 'WEAK-FIELD',
    tierColor: '#F59E0B',
    rows: [
      { label: 'Earth–Mars Distance', value: `${mars.dist_AU.toFixed(3)} AU`, color: '#E6EDF5' },
      { label: '1-Way Light Time', value: `${(mars.lightOneWay_s / 60).toFixed(2)} min`, color: '#2DD4BF' },
      { label: 'Impact Parameter b', value: `${mars.bOverRsun.toFixed(2)} R_sun`, color: '#38BDF8' },
      {
        label: 'Shapiro GR Round-Trip',
        value: mars.shapiroRoundTrip_s !== null
          ? `+${(mars.shapiroRoundTrip_s * 1e6).toFixed(1)} us`
          : mars.passesSolarSide
            ? 'SOLAR BLACKOUT'
            : 'Same side (N/A)',
        color: '#F59E0B',
      },
    ],
    footerNote: 'Grazing signals near the solar limb pick up ~200+ us of extra spacetime delay.',
    sourceText: 'RelativMap · Shapiro (1964) / Viking & Cassini Tests',
    filename: 'relativmap-shapiro-mars.png',
  };
}
