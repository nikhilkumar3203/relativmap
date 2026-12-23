/**
 * Shared 1080x1920 vertical PNG card spec builder across all 4 Atlas sub-tabs
 * (Explorer, Coordinates, Geodesy & Gravity, and 3D Distance / Orbits).
 */

export function buildAtlasCardSpec({
  activeSub = 'explorer',
  layer = 'light',
  origin,
  dest,
  vincenty,
  cmp3D,
  gps,
  gpsDays = 1,
  hShift,
  rotA = 0,
  coordProfile,
  geodesyState,
  activeOrbit,
  c_ms = 299792458,
}) {
  if (activeSub === 'coords' && coordProfile) {
    return {
      title: `WGS84 Frame: ${origin?.name || 'Site'}`,
      subtitle: 'Geodetic plumb-line latitude (φ), Geocentric spherical angle (ψ) & ECEF XYZ',
      tierLabel: 'EXACT',
      tierColor: '#2DD4BF',
      rows: [
        { label: 'Geodetic (φ, λ)', value: `${coordProfile.latDeg.toFixed(4)}°, ${coordProfile.lonDeg.toFixed(4)}°`, color: '#E6EDF5' },
        { label: 'Geocentric ψ & Offset', value: `${coordProfile.geocentricLatDeg.toFixed(4)}° (-${coordProfile.geodeticMinusGeocentricArcmin.toFixed(2)}′)`, color: '#38BDF8' },
        { label: 'Geocentric Radius r', value: `${(coordProfile.geocentricRadius_m / 1000).toFixed(3)} km`, color: '#2DD4BF' },
        { label: 'Oblate Spin Speed', value: `${coordProfile.oblateSpinSpeed_ms.toFixed(2)} m/s`, color: '#F59E0B' },
      ],
      footerNote: `${coordProfile.latDms.formatted} · ${coordProfile.lonDms.formatted} (h=${coordProfile.height_m.toFixed(0)} m).`,
      sourceText: 'RelativMap · NIMA TR8350.2 WGS84 Ellipsoid',
      filename: `relativmap-coords-${origin?.id || 'site'}.png`,
    };
  }

  if (activeSub === 'geodesy' && geodesyState) {
    return {
      title: `Earth Geodesy @ φ = ${geodesyState.latDeg.toFixed(1)}°`,
      subtitle: 'Oblate WGS84 gravity, geopotential W0 cancelation & flattening offset',
      tierLabel: 'EXACT',
      tierColor: '#2DD4BF',
      rows: [
        { label: 'Somigliana Gravity g(φ,h)', value: `${geodesyState.localG_ms2.toFixed(5)} m/s²`, color: '#F59E0B' },
        { label: 'Clock Slope / 100 m', value: `+${geodesyState.clockSensitivityPer100m_nsDay.toFixed(4)} ns/d`, color: '#2DD4BF' },
        { label: 'Geodetic − Geocentric', value: `${geodesyState.offsetArcmin.toFixed(3)} arcmin`, color: '#38BDF8' },
        { label: 'Flattening (a − b)', value: '21.385 km (1/298.257)', color: '#E6EDF5' },
      ],
      footerNote: 'Sea-level clocks across Equator and Poles match because oblate potential offsets spin slowing on geoid W0.',
      sourceText: 'RelativMap · WGS84 / Somigliana (1929) / IAG W0',
      filename: 'relativmap-geodesy.png',
    };
  }

  if (activeSub === 'compare' && cmp3D && origin && dest) {
    return {
      title: `3D Spatial Compare: ${origin.name} ↔ ${dest.name}`,
      subtitle: 'WGS84 ellipsoid geodesic vs Spherical Haversine vs 3D Euclidean ECEF chord',
      tierLabel: cmp3D.usedSphericalFallback ? 'WEAK-FIELD' : 'EXACT',
      tierColor: cmp3D.usedSphericalFallback ? '#F59E0B' : '#2DD4BF',
      rows: [
        { label: 'WGS84 Surface Geodesic', value: `${(cmp3D.surfaceGeodesic_m / 1000).toFixed(2)} km`, color: '#2DD4BF' },
        { label: 'Exact 3D ECEF Chord', value: `${(cmp3D.euclidean3D_m / 1000).toFixed(2)} km`, color: '#38BDF8' },
        { label: 'Ellipsoid vs Sphere Delta', value: `${cmp3D.ellipsoidDelta_m >= 0 ? '+' : ''}${(cmp3D.ellipsoidDelta_m / 1000).toFixed(2)} km`, color: '#F59E0B' },
        { label: activeOrbit ? `${activeOrbit.name} Light` : 'Max Interior Depth', value: activeOrbit ? `${(cmp3D.geodesicLight_s * 1000).toFixed(2)} ms surf` : `${(cmp3D.midpointDepthBelowEllipsoid_m / 1000).toFixed(0)} km`, color: '#E6EDF5' },
      ],
      footerNote: `Δφ=${cmp3D.deltaLatDeg.toFixed(2)}°, Δλ=${cmp3D.deltaLonDeg.toFixed(2)}°, Δh=${cmp3D.deltaHeight_m.toFixed(0)} m, Az ${cmp3D.forwardAzimuthDeg.toFixed(1)}°.`,
      sourceText: 'RelativMap · Vincenty (1975) + WGS84 ECEF',
      filename: `relativmap-compare-${origin.id}.png`,
    };
  }

  if (layer === 'gps' && gps) {
    const driftKm = (gps.netUsPerDay * 1e-6 * c_ms * gpsDays) / 1000;
    return {
      title: `GPS Needs Einstein at ${origin?.name || 'Origin'}`,
      subtitle: 'Without GR+SR clock tuning, GPS range error grows by 11.56 km every day',
      tierLabel: 'WEAK-FIELD',
      tierColor: '#F59E0B',
      rows: [
        { label: 'GR Altitude Gain', value: `+${gps.grUsPerDay.toFixed(3)} us/d`, color: '#F59E0B' },
        { label: 'SR Orbital Slowdown', value: `${gps.srUsPerDay.toFixed(3)} us/d`, color: '#38BDF8' },
        { label: 'Net Satellite Drift', value: `+${gps.netUsPerDay.toFixed(3)} us/d`, color: '#2DD4BF' },
        { label: `${gpsDays}-Day Uncorrected Error`, value: `${driftKm.toFixed(2)} km`, color: '#F43F5E' },
      ],
      footerNote: 'Factory offset -4.4647e-10 cancels +38.575 us/d against the rotating WGS84/IAG W0 geoid.',
      sourceText: 'RelativMap · Ashby (2003) · IS-GPS-200 / IAG 2015 W0',
      filename: `relativmap-gps-${origin?.id || 'site'}.png`,
    };
  }

  if (layer === 'height' && hShift) {
    return {
      title: `Height Clock Delta: ${origin?.name || 'A'} ↔ ${dest?.name || 'B'}`,
      subtitle: `Gravitational time speedup between ${origin?.elevation_m ?? 0} m and ${dest?.elevation_m ?? 0} m`,
      tierLabel: 'WEAK-FIELD',
      tierColor: '#F59E0B',
      rows: [
        { label: 'Elevation Difference', value: `${hShift.deltaH_m >= 0 ? '+' : ''}${hShift.deltaH_m.toFixed(2)} m`, color: '#E6EDF5' },
        { label: 'Clock Rate (B vs A)', value: `${hShift.nsPerDay >= 0 ? '+' : ''}${hShift.nsPerDay.toFixed(3)} ns/d`, color: '#F59E0B' },
        { label: 'Annual Drift', value: `${hShift.nsPerYear >= 0 ? '+' : ''}${hShift.nsPerYear.toFixed(1)} ns/yr`, color: '#2DD4BF' },
        { label: `Earth Spin @ ${origin?.name || 'Origin'}`, value: `${rotA.toFixed(1)} m/s`, color: '#38BDF8' },
      ],
      footerNote: 'Sea-level clocks on Earth’s rotating geoid (W0) stay synchronized across latitudes.',
      sourceText: 'RelativMap · Weak-field g*dh/c^2 · WGS84 Somigliana',
      filename: `relativmap-height-${origin?.id || 'site'}.png`,
    };
  }

  const surfDistKm = (vincenty?.distance_m ?? cmp3D?.surfaceGeodesic_m ?? 0) / 1000;
  const lightMs = ((vincenty?.distance_m ?? cmp3D?.surfaceGeodesic_m ?? 0) / c_ms) * 1000;
  const fiberMs = lightMs / 0.67;
  const chordKm = (cmp3D?.euclidean3D_m ?? 0) / 1000;
  return {
    title: `WGS84 Corridor: ${origin?.name || 'A'} ↔ ${dest?.name || 'B'}`,
    subtitle: 'True WGS84 surface geodesic light/fiber delay vs 3D interior ECEF chord',
    tierLabel: vincenty?.usedSphericalFallback ? 'WEAK-FIELD' : 'EXACT',
    tierColor: vincenty?.usedSphericalFallback ? '#F59E0B' : '#2DD4BF',
    rows: [
      { label: 'WGS84 Geodesic Arc', value: `${surfDistKm.toFixed(2)} km`, color: '#E6EDF5' },
      { label: 'Vacuum Light (WGS84)', value: `${lightMs.toFixed(3)} ms`, color: '#2DD4BF' },
      { label: 'Silica Fiber (~0.67c)', value: `${fiberMs.toFixed(2)} ms`, color: '#38BDF8' },
      { label: '3D ECEF Tunnel Chord', value: `${chordKm.toFixed(2)} km`, color: '#F43F5E' },
    ],
    footerNote: `Sphere delta: ${(vincenty?.ellipsoidDelta_m ?? 0) >= 0 ? '+' : ''}${((vincenty?.ellipsoidDelta_m ?? 0) / 1000).toFixed(2)} km. Fiber excludes routers & slack.`,
    sourceText: 'RelativMap · WGS84 Vincenty (1975) & ECEF 3D',
    filename: `relativmap-atlas-${origin?.id || 'site'}.png`,
  };
}
