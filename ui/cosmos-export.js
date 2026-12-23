/**
 * Context-aware 1080x1920 vertical PNG card spec builder for all 5 Cosmos sub-tabs.
 * Replaces the legacy single generic "Expanding Universe" card in ui/cosmos-view.js.
 */

function fmtGly(g) {
  if (!Number.isFinite(g)) return 'Unbounded';
  if (g < 0.001) return `${(g * 1e6).toFixed(1)} kly`;
  if (g < 0.01) return `${(g * 1e3).toFixed(2)} Mly`;
  return `${g.toFixed(3)} Gly`;
}

export function buildCosmosCardSpec({
  activeSub = 'expansion',
  presetObj,
  z = 1.0,
  hub = null,
  dist = null,
  hor = null,
  milestone = null,
  msHub = null,
  msHor = null,
  cmp = null,
}) {
  const zLbl = z >= 100 ? z.toFixed(1) : z.toFixed(2);
  const src = `RelativMap Cosmos · ${presetObj?.sourceRef || 'FLRW'}`;

  if (activeSub === 'distances' && dist) {
    return {
      title: `FLRW Distance Suite (z = ${zLbl})`,
      subtitle: `${presetObj.modelName} · D_L = (1+z)² D_A`,
      tierLabel: 'NUMERICAL',
      tierColor: '#38BDF8',
      rows: [
        { label: 'Comoving Proper D_C', value: fmtGly(dist.comovingDistance_Gly), color: '#2DD4BF' },
        { label: 'Angular-Diameter D_A', value: fmtGly(dist.angularDiameterDistance_Gly), color: '#38BDF8' },
        { label: 'Luminosity Distance D_L', value: fmtGly(dist.luminosityDistance_Gly), color: '#F59E0B' },
        { label: 'Light-Travel c·t_L', value: fmtGly(dist.lightTravelDistance_Gly), color: '#E6EDF5' },
      ],
      footerNote: `Etherington ratio = ${dist.etheringtonRatio.toFixed(6)}. D_A turns around near z ≈ 1.59 because early galaxies emitted light much closer to us.`,
      sourceText: src,
      filename: `relativmap-cosmos-distances-z${z.toFixed(2)}.png`,
    };
  }

  if (activeSub === 'horizons' && hor) {
    return {
      title: `Observable Horizons (z = ${zLbl})`,
      subtitle: `${presetObj.modelName} · Observable ≠ Entire Universe`,
      tierLabel: 'NUMERICAL',
      tierColor: '#F43F5E',
      rows: [
        { label: 'Particle Horizon D_ph', value: hor.hasFiniteParticleHorizon ? fmtGly(hor.properParticleHorizon_Gly) : 'Unbounded (∞)', color: '#2DD4BF' },
        { label: 'Event Horizon D_eh', value: hor.hasFiniteEventHorizon ? fmtGly(hor.properEventHorizon_Gly) : 'Unbounded (∞)', color: '#F43F5E' },
        { label: 'Hubble Sphere R_H', value: fmtGly(hor.hubbleRadius_Gly), color: '#F59E0B' },
        { label: 'Cosmic Age t(z)', value: hor.ageAtZ_Gyr !== null ? `${hor.ageAtZ_Gyr.toFixed(3)} Gyr` : 'Infinite past', color: '#E6EDF5' },
      ],
      footerNote: 'Particle & Event Horizons are causal boundaries; the Hubble Sphere (v_rec = c) is NOT a horizon.',
      sourceText: src,
      filename: `relativmap-cosmos-horizons-z${z.toFixed(2)}.png`,
    };
  }

  if (activeSub === 'timeline' && milestone && msHub && msHor) {
    return {
      title: milestone.name.split(' (')[0],
      subtitle: `${presetObj.modelName} · [${milestone.classification.toUpperCase()}]`,
      tierLabel: milestone.classification.includes('observational') ? 'OBSERVED/MODEL' : 'MODEL',
      tierColor: '#2DD4BF',
      rows: [
        { label: 'Cosmic Age t', value: msHor.ageAtZ_Gyr !== null ? `${msHor.ageAtZ_Gyr < 0.01 ? `${(msHor.ageAtZ_Gyr * 1e6).toFixed(1)} kyr` : `${msHor.ageAtZ_Gyr.toFixed(3)} Gyr`}` : 'Unbounded', color: '#2DD4BF' },
        { label: 'Redshift / Scale a', value: `z=${milestone.redshift >= 1000 ? milestone.redshift.toExponential(1) : milestone.redshift} · a=${msHStr(msHub.a)}`, color: '#38BDF8' },
        { label: 'CMB Temp T(z)', value: msHub.Tcmb_K >= 1000 ? `${msHub.Tcmb_K.toExponential(2)} K` : `${msHub.Tcmb_K.toFixed(2)} K`, color: '#F59E0B' },
        { label: 'Hubble Sphere R_H', value: fmtGly(msHor.hubbleRadius_Gly), color: '#E6EDF5' },
      ],
      footerNote: milestone.summary,
      sourceText: `RelativMap Cosmos · ${milestone.sourceRef}`,
      filename: `relativmap-cosmos-epoch-${milestone.id}.png`,
    };
  }

  if (activeSub === 'compare' && cmp?.modelA?.valid && cmp?.modelB?.valid) {
    const a = cmp.modelA;
    const b = cmp.modelB;
    return {
      title: 'FLRW Cosmology Comparison',
      subtitle: `${a.params.modelName.split(' (')[0]} vs ${b.params.modelName.split(' (')[0]}`,
      tierLabel: 'NUMERICAL',
      tierColor: '#A855F7',
      rows: [
        { label: 'Hubble H0 (A vs B)', value: `${a.params.H0_km_s_Mpc.toFixed(1)} vs ${b.params.H0_km_s_Mpc.toFixed(1)}`, color: '#F59E0B' },
        { label: 'Age t0 (A vs B)', value: `${a.hor.presentAge_Gyr?.toFixed(2) ?? '∞'} vs ${b.hor.presentAge_Gyr?.toFixed(2) ?? '∞'} Gyr`, color: '#2DD4BF' },
        { label: `D_C(z=${zLbl}) Delta`, value: `${cmp.deltas.dcDiff_Gly >= 0 ? '+' : ''}${cmp.deltas.dcDiff_Gly.toFixed(3)} Gly`, color: '#38BDF8' },
        { label: 'Geometry (Model A)', value: `${a.params.geometry.toUpperCase()} (Ωk=${a.params.omegaK.toFixed(3)})`, color: '#E6EDF5' },
      ],
      footerNote: 'Solves Friedmann constraint independently for both models with adaptive G7-K15 quadrature.',
      sourceText: src,
      filename: `relativmap-cosmos-compare-z${z.toFixed(2)}.png`,
    };
  }

  return {
    title: `Expanding Universe (z = ${zLbl})`,
    subtitle: `${presetObj.modelName} · H0 = ${presetObj.H0_km_s_Mpc} km/s/Mpc`,
    tierLabel: 'NUMERICAL',
    tierColor: '#38BDF8',
    rows: [
      { label: 'Proper Distance Today', value: dist ? fmtGly(dist.comovingDistance_Gly) : '—', color: '#2DD4BF' },
      { label: 'Lookback / Light Time', value: dist ? `${dist.lookbackTime_Gyr.toFixed(3)} Gyr` : '—', color: '#E6EDF5' },
      { label: 'Luminosity Distance D_L', value: dist ? `${dist.luminosityDistance_Mpc.toFixed(0)} Mpc` : '—', color: '#F59E0B' },
      { label: 'Recession Rate v_rec', value: dist ? `${dist.recessionVelocityNow_overC.toFixed(3)} c` : '—', color: dist && dist.recessionVelocityNow_overC > 1 ? '#F43F5E' : '#38BDF8' },
    ],
    footerNote: `Scale factor a=${hub ? hub.a.toFixed(4) : '—'} (${(1 + z).toFixed(2)}x stretch). Expansion has no center; not an explosion into pre-existing space.`,
    sourceText: src,
    filename: `relativmap-cosmos-z${z.toFixed(2)}.png`,
  };
}

function msHStr(a) {
  return a < 1e-3 ? a.toExponential(2) : a.toFixed(4);
}
