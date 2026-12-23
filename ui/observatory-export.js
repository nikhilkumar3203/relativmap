/**
 * Context-aware 1080x1920 vertical PNG card spec builder for all 6 Observatory science labs.
 * Replaces the legacy Stars-only inline export in ui/observatory-view.js.
 */

function fmtSci(val, unit = '') {
  if (!Number.isFinite(val)) return 'N/A';
  if (val >= 1e4 || (val > 0 && val < 1e-3)) return `${val.toExponential(2)}${unit ? ` ${unit}` : ''}`;
  return `${val.toFixed(val >= 100 ? 1 : 3)}${unit ? ` ${unit}` : ''}`;
}

export function buildObservatoryCardSpec({
  activeSub = 'stars',
  engine,
  star = null,
  evoTrack = null,
  evoStageIdx = 0,
  planet = null,
  bondAlbedo = 0.3,
  galaxy = null,
  cosmoModelId = 'planck-2018',
  obsAppearance = null,
  obsApertureLabel = 'HST 2.4 m',
  extreme = null,
  extremeData = null,
  mmEvent = null,
  mmPhoton = null,
}) {
  if (activeSub === 'evolution' && evoTrack) {
    const st = evoTrack.stages[evoStageIdx] ?? evoTrack.stages[0];
    return {
      title: `Stellar Evolution (${evoTrack.initialMass_solar.toFixed(2)} M☉)`,
      subtitle: `Stage ${evoStageIdx + 1}/${evoTrack.stages.length}: ${st.phase}`,
      tierLabel: 'L5 DEMO',
      tierColor: '#F59E0B',
      rows: [
        { label: 'Active Phase', value: st.phase.split(' (')[0], color: '#2DD4BF' },
        { label: 'Duration Scale', value: st.ageLabel, color: '#E6EDF5' },
        { label: 'Approx. Radius / Temp', value: `${fmtSci(st.rSolar, 'R☉')} · ${Math.round(st.teff_K)} K`, color: '#38BDF8' },
        { label: 'Final End Remnant', value: evoTrack.remnant.split(' (')[0], color: '#F59E0B' },
      ],
      footerNote: 'Simplified isolated solar-metallicity pathway — NOT a 1D Henyey stellar-evolution solver.',
      sourceText: 'RelativMap Observatory · Kalirai et al. (2008); Woosley et al. (2002)',
      filename: `relativmap-evolution-${evoTrack.initialMass_solar.toFixed(2)}msun.png`,
    };
  }

  if (activeSub === 'exoplanets' && planet) {
    const isPulsar = planet.insolation_earth === null || planet.discoveryMethod === 'Pulsar Timing';
    const kep = engine.astrophysics.keplerianExoplanetMetrics({
      starMass_solar: planet.hostMass_solar,
      starRadius_solar: planet.hostRadius_solar,
      starTeff_K: planet.hostTeff_K,
      semiMajorAxis_au: planet.semiMajorAxis_au,
      planetRadius_rearth: planet.planetRadius_rearth,
      planetMass_mearth: planet.planetMass_mearth,
      bondAlbedo,
      isPulsarHost: isPulsar,
    }).value;
    const radTxt = planet.planetRadius_rearth !== null ? `${planet.planetRadius_rearth.toFixed(2)} R⊕` : 'Unmeasured';
    const massTxt = planet.planetMass_mearth !== null ? `${planet.planetMass_mearth.toFixed(2)} M⊕` : 'Unmeasured';
    return {
      title: planet.name,
      subtitle: `Confirmed · ${planet.discoveryMethod} (${planet.discoveryYear}) · ${planet.hostName}`,
      tierLabel: isPulsar ? 'CATALOG' : 'EXACT/MODEL',
      tierColor: '#2DD4BF',
      rows: [
        { label: 'Radius / Mass', value: `${radTxt} · ${massTxt}`, color: '#2DD4BF' },
        { label: 'Period / Semi-Major Axis', value: `${planet.period_days.toFixed(2)} d · ${planet.semiMajorAxis_au.toFixed(3)} AU`, color: '#38BDF8' },
        { label: 'Insolation / T_eq', value: isPulsar ? 'N/A — Pulsar wind' : `${kep.insolation_earth.toFixed(2)} S⊕ · ${Math.round(kep.teq_K)} K`, color: '#F59E0B' },
        { label: 'Transit Depth', value: kep.transitDepth_ppm !== null ? `${Math.round(kep.transitDepth_ppm).toLocaleString('en-US')} ppm` : 'N/A (Non-transiting)', color: '#E6EDF5' },
      ],
      footerNote: isPulsar
        ? 'Orbits a millisecond pulsar — main-sequence blackbody equilibrium temperature does NOT apply.'
        : `Zero-greenhouse equilibrium T_eq at A_B=${bondAlbedo.toFixed(2)} — NOT a habitability claim.`,
      sourceText: `RelativMap Observatory · ${planet.sourceRef}`,
      filename: `relativmap-exoplanet-${planet.id}.png`,
    };
  }

  if (activeSub === 'galaxies' && galaxy) {
    const isCosmo = galaxy.redshift > 0.005;
    const duality = obsAppearance ? (obsAppearance.dL_pc / obsAppearance.dA_pc).toFixed(2) : '1.00';
    return {
      title: galaxy.name,
      subtitle: `${galaxy.morphology} · z=${galaxy.redshift} · ${obsApertureLabel}`,
      tierLabel: isCosmo ? 'FLRW' : 'CATALOG',
      tierColor: '#A855F7',
      rows: [
        { label: 'Physical Diameter', value: `${galaxy.diameter_kpc.toFixed(1)} kpc`, color: '#2DD4BF' },
        { label: 'Distance Duality D_L/D_A', value: `${duality}× (${isCosmo ? cosmoModelId : 'Local'})`, color: '#A855F7' },
        { label: 'Redshift Regime', value: galaxy.redshift < 0 ? 'Local Blueshift (Gravity)' : isCosmo ? 'Cosmological Expansion' : 'Local Frame', color: '#38BDF8' },
        { label: 'Resolution Verdict', value: obsAppearance?.isResolvedByAperture ? 'DIFFRACTION RESOLVED' : 'UNRESOLVED POINT', color: obsAppearance?.isResolvedByAperture ? '#2DD4BF' : '#F59E0B' },
      ],
      footerNote: 'Class schematic only — NOT an actual telescope image. Vacuum diffraction omits atmospheric seeing.',
      sourceText: `RelativMap Observatory · ${galaxy.sourceRef}`,
      filename: `relativmap-galaxy-${galaxy.id}.png`,
    };
  }

  if (activeSub === 'extremes' && extreme) {
    const isBH = extreme.radius_km === null;
    return {
      title: extreme.name,
      subtitle: `${extreme.category.toUpperCase()} · ${extreme.mass_solar >= 1e4 ? extreme.mass_solar.toExponential(2) : extreme.mass_solar} M☉`,
      tierLabel: isBH ? 'KERR GR' : 'EXACT/GR',
      tierColor: '#F59E0B',
      rows: isBH && extremeData
        ? [
            { label: 'Outer Horizon r_+', value: `${(extremeData.rPlus_m / 1000).toExponential(2)} km`, color: '#EF4444' },
            { label: 'Kerr Spin χ = a*', value: `${extremeData.spinChi.toFixed(3)}`, color: '#A855F7' },
            { label: 'Horizon Tide (2 m)', value: `${extremeData.horizonTidal_g.toExponential(2)} g`, color: extremeData.spaghettifiesOutsideHorizon ? '#F59E0B' : '#2DD4BF' },
            { label: 'Verdict', value: extremeData.spaghettifiesOutsideHorizon ? 'Spaghettifies >10g outside' : 'Gentle horizon crossing', color: '#E6EDF5' },
          ]
        : [
            { label: 'Surface Radius R', value: `${extreme.radius_km} km`, color: '#38BDF8' },
            { label: 'Compactness r_s / R', value: extremeData ? extremeData.compactness.toFixed(4) : '—', color: '#EF4444' },
            { label: 'Surface Redshift z', value: extremeData ? extremeData.gravRedshiftZ.toFixed(4) : '—', color: '#2DD4BF' },
            { label: 'Magnetic Field B', value: extreme.bField_T ? `${extreme.bField_T.toExponential(1)} T` : 'Weak / Unmodeled', color: '#A855F7' },
          ],
      footerNote: extreme.note,
      sourceText: `RelativMap Observatory · ${extreme.sourceRef}`,
      filename: `relativmap-extreme-${extreme.id}.png`,
    };
  }

  if (activeSub === 'multimessenger' && mmEvent) {
    const chKeys = ['gw', 'neutrino', 'gamma', 'xray', 'uv', 'optical', 'infrared', 'radio'];
    const detected = chKeys.filter((k) => mmEvent.channels?.[k]?.observed).length;
    return {
      title: mmEvent.name.split('(')[0].trim(),
      subtitle: `${mmEvent.epoch} · ${mmEvent.hostGalaxy} · ${detected}/8 channels`,
      tierLabel: 'OBSERVED',
      tierColor: '#EC4899',
      rows: [
        { label: 'Channels Detected', value: `${detected} / 8 (explicit non-detections)`, color: '#2DD4BF' },
        { label: 'GW / Neutrino', value: `${mmEvent.channels?.gw?.observed ? 'YES' : 'NO'} / ${mmEvent.channels?.neutrino?.observed ? 'YES' : 'NO'}`, color: '#38BDF8' },
        { label: 'Gamma / Optical', value: `${mmEvent.channels?.gamma?.observed ? 'YES' : 'NO'} / ${mmEvent.channels?.optical?.observed ? 'YES' : 'NO'}`, color: '#F59E0B' },
        { label: 'Sample Photon Lab', value: mmPhoton ? `${mmPhoton.energy_eV.toExponential(2)} eV (${mmPhoton.channel})` : '—', color: '#E6EDF5' },
      ],
      footerNote: mmEvent.summary,
      sourceText: `RelativMap Observatory · ${mmEvent.sourceRef}`,
      filename: `relativmap-mm-${mmEvent.id}.png`,
    };
  }

  const s = star ?? engine.astrophysics.stars[0];
  const sb = engine.astrophysics.stefanBoltzmannLuminosity({ radius_solar: s.radius_solar, teff_K: s.teff_K }).value;
  const gr = engine.astrophysics.stellarSurfaceGravityAndDensity({ mass_solar: s.mass_solar, radius_solar: s.radius_solar }).value;
  return {
    title: `${s.name} (${s.spectralClass})`,
    subtitle: `${s.luminosityClass} · ${s.catalogId}`,
    tierLabel: 'CATALOG',
    tierColor: '#38BDF8',
    rows: [
      { label: 'Mass / Radius', value: `${s.mass_solar} M☉ · ${s.radius_solar} R☉`, color: '#2DD4BF' },
      { label: 'Surface Temp / Wien Peak', value: `${s.teff_K} K · ${Math.round(sb.wienPeak_nm)} nm`, color: '#E6EDF5' },
      { label: 'Luminosity (Stefan-Boltzmann)', value: fmtSci(sb.luminosity_solar, 'L☉'), color: '#F59E0B' },
      { label: 'Gravity log g / Density', value: `${gr.logG_cgs.toFixed(2)} dex · ${fmtSci(gr.meanDensity_g_cm3, 'g/cm³')}`, color: '#38BDF8' },
    ],
    footerNote: s.note,
    sourceText: `RelativMap Observatory · ${s.sourceRef}`,
    filename: `relativmap-star-${s.id}.png`,
  };
}
