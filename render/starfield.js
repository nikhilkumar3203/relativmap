/**
 * Pure J2000 Ecliptic Spectral Starfield, Milky Way Band & Constellation Asterisms (zero DOM).
 * Shared identically by WebGL 2/1 and Canvas 2D fallback renderers for visual continuity.
 */

const DEG2RAD = Math.PI / 180;
const EPS_J2000_RAD = 23.4392911 * DEG2RAD;
const COS_EPS = Math.cos(EPS_J2000_RAD);
const SIN_EPS = Math.sin(EPS_J2000_RAD);

// IAU J2000 Galactic coordinate rotation basis in Equatorial ICRS
const NGP_RA = 192.8594813 * DEG2RAD;
const NGP_DEC = 27.1282512 * DEG2RAD;
const L_NCP = 122.9319186 * DEG2RAD;

const SPECTRAL_RGB = Object.freeze({
  O: [0.62, 0.76, 1.0],
  B: [0.74, 0.84, 1.0],
  A: [0.90, 0.94, 1.0],
  F: [0.99, 0.98, 0.94],
  G: [1.0, 0.95, 0.84],
  K: [1.0, 0.82, 0.62],
  M: [1.0, 0.67, 0.48],
});

/**
 * Convert ICRS Equatorial J2000 (RA hours, Dec deg) -> Ecliptic J2000 unit vector.
 */
export function equatorialToEclipticDir(ra_hr, dec_deg) {
  const ra = (ra_hr * 15) * DEG2RAD;
  const dec = dec_deg * DEG2RAD;
  const xEq = Math.cos(dec) * Math.cos(ra);
  const yEq = Math.cos(dec) * Math.sin(ra);
  const zEq = Math.sin(dec);
  return [
    xEq,
    COS_EPS * yEq + SIN_EPS * zEq,
    -SIN_EPS * yEq + COS_EPS * zEq,
  ];
}

/**
 * Convert Galactic (l_rad, b_rad) -> Ecliptic J2000 unit vector.
 */
export function galacticToEclipticDir(l_rad, b_rad) {
  const sb = Math.sin(b_rad);
  const cb = Math.cos(b_rad);
  const sdl = Math.sin(L_NCP - l_rad);
  const cdl = Math.cos(L_NCP - l_rad);
  const sDec = sb * Math.sin(NGP_DEC) + cb * Math.cos(NGP_DEC) * cdl;
  const dec = Math.asin(Math.max(-1, Math.min(1, sDec)));
  const yRa = cb * sdl;
  const xRa = sb * Math.cos(NGP_DEC) - cb * Math.sin(NGP_DEC) * cdl;
  const ra = NGP_RA + Math.atan2(yRa, xRa);
  const xEq = Math.cos(dec) * Math.cos(ra);
  const yEq = Math.cos(dec) * Math.sin(ra);
  const zEq = Math.sin(dec);
  return [
    xEq,
    COS_EPS * yEq + SIN_EPS * zEq,
    -SIN_EPS * yEq + COS_EPS * zEq,
  ];
}

// 36 brightest astronomical navigation stars (Yale Bright Star / Hipparcos J2000 coordinates)
export const BRIGHT_NAVIGATION_STARS = Object.freeze([
  { id: 'sirius', name: 'Sirius', ra_hr: 6.7525, dec_deg: -16.7161, vMag: -1.46, sp: 'A' },
  { id: 'canopus', name: 'Canopus', ra_hr: 6.3992, dec_deg: -52.6957, vMag: -0.74, sp: 'A' },
  { id: 'rigil-kentaurus', name: 'Alpha Centauri', ra_hr: 14.6601, dec_deg: -60.834, vMag: -0.27, sp: 'G' },
  { id: 'arcturus', name: 'Arcturus', ra_hr: 14.261, dec_deg: 19.1824, vMag: -0.05, sp: 'K' },
  { id: 'vega', name: 'Vega', ra_hr: 18.6156, dec_deg: 38.7837, vMag: 0.03, sp: 'A' },
  { id: 'capella', name: 'Capella', ra_hr: 5.2782, dec_deg: 45.998, vMag: 0.08, sp: 'G' },
  { id: 'rigel', name: 'Rigel', ra_hr: 5.2423, dec_deg: -8.2016, vMag: 0.13, sp: 'B' },
  { id: 'procyon', name: 'Procyon', ra_hr: 7.655, dec_deg: 5.225, vMag: 0.34, sp: 'F' },
  { id: 'achernar', name: 'Achernar', ra_hr: 1.6286, dec_deg: -57.2368, vMag: 0.46, sp: 'B' },
  { id: 'betelgeuse', name: 'Betelgeuse', ra_hr: 5.9195, dec_deg: 7.4071, vMag: 0.5, sp: 'M' },
  { id: 'hadar', name: 'Hadar', ra_hr: 14.0637, dec_deg: -60.373, vMag: 0.61, sp: 'B' },
  { id: 'altair', name: 'Altair', ra_hr: 19.8464, dec_deg: 8.8683, vMag: 0.76, sp: 'A' },
  { id: 'acrux', name: 'Acrux', ra_hr: 12.4433, dec_deg: -63.0991, vMag: 0.77, sp: 'B' },
  { id: 'aldebaran', name: 'Aldebaran', ra_hr: 4.5987, dec_deg: 16.5093, vMag: 0.86, sp: 'K' },
  { id: 'spica', name: 'Spica', ra_hr: 13.4199, dec_deg: -11.1613, vMag: 0.97, sp: 'B' },
  { id: 'antares', name: 'Antares', ra_hr: 16.4901, dec_deg: -26.432, vMag: 0.96, sp: 'M' },
  { id: 'pollux', name: 'Pollux', ra_hr: 7.7553, dec_deg: 28.0262, vMag: 1.14, sp: 'K' },
  { id: 'fomalhaut', name: 'Fomalhaut', ra_hr: 22.9608, dec_deg: -29.6222, vMag: 1.16, sp: 'A' },
  { id: 'deneb', name: 'Deneb', ra_hr: 20.6905, dec_deg: 45.2803, vMag: 1.25, sp: 'A' },
  { id: 'mimosa', name: 'Mimosa', ra_hr: 12.7953, dec_deg: -59.6888, vMag: 1.25, sp: 'B' },
  { id: 'regulus', name: 'Regulus', ra_hr: 10.1395, dec_deg: 11.9672, vMag: 1.35, sp: 'B' },
  { id: 'adhara', name: 'Adhara', ra_hr: 6.9771, dec_deg: -28.9721, vMag: 1.5, sp: 'B' },
  { id: 'castor', name: 'Castor', ra_hr: 7.5767, dec_deg: 31.8883, vMag: 1.58, sp: 'A' },
  { id: 'bellatrix', name: 'Bellatrix', ra_hr: 5.4188, dec_deg: 6.3497, vMag: 1.64, sp: 'B' },
  { id: 'elnath', name: 'Elnath', ra_hr: 5.4382, dec_deg: 28.6075, vMag: 1.65, sp: 'B' },
  { id: 'alnilam', name: 'Alnilam', ra_hr: 5.6036, dec_deg: -1.2019, vMag: 1.69, sp: 'B' },
  { id: 'alioth', name: 'Alioth', ra_hr: 12.9005, dec_deg: 55.9598, vMag: 1.77, sp: 'A' },
  { id: 'dubhe', name: 'Dubhe', ra_hr: 11.0621, dec_deg: 61.751, vMag: 1.79, sp: 'K' },
  { id: 'polaris', name: 'Polaris', ra_hr: 2.5303, dec_deg: 89.2641, vMag: 1.98, sp: 'F' },
  { id: 'mintaka', name: 'Mintaka', ra_hr: 5.5334, dec_deg: -0.2991, vMag: 2.23, sp: 'O' },
  { id: 'alnitak', name: 'Alnitak', ra_hr: 5.6793, dec_deg: -1.9426, vMag: 1.77, sp: 'O' },
  { id: 'saiph', name: 'Saiph', ra_hr: 5.7959, dec_deg: -9.6696, vMag: 2.09, sp: 'B' },
  { id: 'schedar', name: 'Schedar', ra_hr: 0.6751, dec_deg: 56.5373, vMag: 2.23, sp: 'K' },
  { id: 'caph', name: 'Caph', ra_hr: 0.1529, dec_deg: 59.1498, vMag: 2.27, sp: 'F' },
  { id: 'sadr', name: 'Sadr', ra_hr: 20.3705, dec_deg: 40.2567, vMag: 2.2, sp: 'F' },
  { id: 'albireo', name: 'Albireo', ra_hr: 19.512, dec_deg: 27.9597, vMag: 3.08, sp: 'K' },
]);

export const CONSTELLATION_DEFS = Object.freeze([
  {
    id: 'orion',
    name: 'Orion',
    segments: [
      [[5.9195, 7.4071], [5.4188, 6.3497]],
      [[5.4188, 6.3497], [5.5334, -0.2991]],
      [[5.9195, 7.4071], [5.6793, -1.9426]],
      [[5.5334, -0.2991], [5.6036, -1.2019]],
      [[5.6036, -1.2019], [5.6793, -1.9426]],
      [[5.5334, -0.2991], [5.2423, -8.2016]],
      [[5.6793, -1.9426], [5.7959, -9.6696]],
      [[5.2423, -8.2016], [5.7959, -9.6696]],
    ],
  },
  {
    id: 'ursa-major',
    name: 'Ursa Major',
    segments: [
      [[11.0621, 61.751], [11.0307, 56.3824]],
      [[11.0307, 56.3824], [11.8972, 53.6948]],
      [[11.8972, 53.6948], [12.257, 57.0326]],
      [[12.257, 57.0326], [11.0621, 61.751]],
      [[12.257, 57.0326], [12.9005, 55.9598]],
      [[12.9005, 55.9598], [13.3988, 54.9254]],
      [[13.3988, 54.9254], [13.7923, 49.3133]],
    ],
  },
  {
    id: 'cassiopeia',
    name: 'Cassiopeia',
    segments: [
      [[0.1529, 59.1498], [0.6751, 56.5373]],
      [[0.6751, 56.5373], [0.9451, 60.7167]],
      [[0.9451, 60.7167], [1.4303, 60.2353]],
      [[1.4303, 60.2353], [1.9066, 63.6701]],
    ],
  },
  {
    id: 'cygnus',
    name: 'Cygnus',
    segments: [
      [[20.6905, 45.2803], [20.3705, 40.2567]],
      [[20.3705, 40.2567], [19.512, 27.9597]],
      [[19.7496, 45.1308], [20.3705, 40.2567]],
      [[20.3705, 40.2567], [20.7702, 33.9703]],
    ],
  },
  {
    id: 'scorpius',
    name: 'Scorpius',
    segments: [
      [[16.0906, -19.8055], [16.0056, -22.6217]],
      [[16.0056, -22.6217], [15.9809, -26.1141]],
      [[16.0056, -22.6217], [16.4901, -26.432]],
      [[16.4901, -26.432], [16.8365, -34.2932]],
      [[16.8365, -34.2932], [17.622, -37.1038]],
    ],
  },
  {
    id: 'crux',
    name: 'Crux',
    segments: [
      [[12.5194, -57.1132], [12.4433, -63.0991]],
      [[12.2525, -58.7489], [12.7953, -59.6888]],
    ],
  },
]);

/**
 * Create packed deterministic starfield + Milky Way galactic band + constellation geometry.
 */
export function createStarfieldCatalog({ fieldCount = 2600, milkyWayBandCount = 420 } = {}) {
  const starCount = BRIGHT_NAVIGATION_STARS.length + fieldCount;
  const dirs = new Float32Array(starCount * 3);
  const colors = new Float32Array(starCount * 3);
  const sizes = new Float32Array(starCount);
  const alphas = new Float32Array(starCount);

  const brightStars = [];
  let idx = 0;

  // 1. Authoritative bright navigation stars
  for (const s of BRIGHT_NAVIGATION_STARS) {
    const dir = equatorialToEclipticDir(s.ra_hr, s.dec_deg);
    const rgb = SPECTRAL_RGB[s.sp] ?? SPECTRAL_RGB.A;
    const magClamped = Math.max(-1.5, Math.min(3.5, s.vMag));
    const lum = Math.max(0.45, Math.min(1.0, 0.96 - (magClamped + 1.5) * 0.1));
    const px = Math.max(1.8, Math.min(3.6, 3.3 - (magClamped + 1.5) * 0.3));
    dirs[idx * 3] = dir[0];
    dirs[idx * 3 + 1] = dir[1];
    dirs[idx * 3 + 2] = dir[2];
    colors[idx * 3] = rgb[0];
    colors[idx * 3 + 1] = rgb[1];
    colors[idx * 3 + 2] = rgb[2];
    sizes[idx] = px;
    alphas[idx] = lum;
    brightStars.push({ ...s, dir, rgb, alpha: lum, size: px });
    idx += 1;
  }

  // 2. Deterministic spectral field stars (galactic-plane weighted distribution + isotropic halo)
  let seed = 73910423;
  const rnd = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const spKeys = ['M', 'M', 'K', 'K', 'K', 'G', 'G', 'F', 'F', 'A', 'A', 'B', 'O'];

  for (let i = 0; i < fieldCount; i += 1) {
    let dir;
    const inBand = rnd() < 0.42;
    if (inBand) {
      // Concentrated near Galactic Plane (|b| mostly < 18 deg)
      const l = rnd() * Math.PI * 2;
      const g1 = (rnd() + rnd() + rnd() - 1.5) * 0.32;
      const b = Math.max(-1.4, Math.min(1.4, g1));
      dir = galacticToEclipticDir(l, b);
    } else {
      const ra = rnd() * Math.PI * 2;
      const z = rnd() * 2 - 1;
      const rxy = Math.sqrt(Math.max(0, 1 - z * z));
      const dec = Math.asin(z);
      const xEq = rxy * Math.cos(ra);
      const yEq = rxy * Math.sin(ra);
      const zEq = Math.sin(dec);
      dir = [
        xEq,
        COS_EPS * yEq + SIN_EPS * zEq,
        -SIN_EPS * yEq + COS_EPS * zEq,
      ];
    }

    const sp = spKeys[Math.floor(rnd() * spKeys.length)];
    const rgb = SPECTRAL_RGB[sp];
    const brightRoll = rnd();
    const alpha = inBand ? 0.24 + brightRoll * 0.62 : 0.16 + brightRoll * 0.56;
    const size = brightRoll > 0.93 ? 2.1 : brightRoll > 0.72 ? 1.45 : 1.05;

    dirs[idx * 3] = dir[0];
    dirs[idx * 3 + 1] = dir[1];
    dirs[idx * 3 + 2] = dir[2];
    colors[idx * 3] = rgb[0];
    colors[idx * 3 + 1] = rgb[1];
    colors[idx * 3 + 2] = rgb[2];
    sizes[idx] = size;
    alphas[idx] = alpha;
    idx += 1;
  }

  // 3. Soft Milky Way nebulous band nodes aligned cleanly to Galactic Plane
  const mwDirs = new Float32Array(milkyWayBandCount * 3);
  const mwColors = new Float32Array(milkyWayBandCount * 3);
  const mwAlphas = new Float32Array(milkyWayBandCount);
  const mwSizes = new Float32Array(milkyWayBandCount);
  for (let i = 0; i < milkyWayBandCount; i += 1) {
    const l = rnd() * Math.PI * 2;
    const b = (rnd() + rnd() - 1.0) * 0.21;
    const d = galacticToEclipticDir(l, b);
    // Slightly denser, warmer dust clouds toward Galactic Center (l ~ 0)
    const centerBoost = 0.5 + 0.5 * Math.cos(l);
    mwDirs[i * 3] = d[0];
    mwDirs[i * 3 + 1] = d[1];
    mwDirs[i * 3 + 2] = d[2];
    mwColors[i * 3] = 0.45 + 0.2 * centerBoost;
    mwColors[i * 3 + 1] = 0.58 + 0.14 * centerBoost;
    mwColors[i * 3 + 2] = 0.88 - 0.08 * centerBoost;
    mwAlphas[i] = 0.025 + 0.045 * centerBoost;
    mwSizes[i] = 16 + rnd() * 20;
  }

  // 4. Constellation stick vectors in J2000 Ecliptic
  const constellations = CONSTELLATION_DEFS.map((c) => ({
    id: c.id,
    name: c.name,
    segments: c.segments.map(([a, b]) => [
      equatorialToEclipticDir(a[0], a[1]),
      equatorialToEclipticDir(b[0], b[1]),
    ]),
  }));

  return Object.freeze({
    starCount,
    dirs,
    colors,
    sizes,
    alphas,
    milkyWayBandCount,
    mwDirs,
    mwColors,
    mwAlphas,
    mwSizes,
    brightStars,
    constellations,
  });
}
