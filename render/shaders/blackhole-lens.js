/**
 * render/shaders/blackhole-lens.js
 * Lightweight GLSL ES 1.00 Shaders for TIMEFLOW Stage 7 (v5.9.0) Playable Relativity & Black Hole Lab:
 *  - STAR_REL_VS / STAR_REL_FS: Exact vertex-level Special Relativistic stellar aberration & Doppler tinting
 *  - BH_LENS_VS / BH_LENS_FS: Single-pass analytic Schwarzschild black-hole shadow, Einstein ring & Doppler accretion glow (no heavy raymarch FBOs)
 */

export const STAR_REL_VS = `
  attribute vec3 aDir;
  attribute vec3 aColor;
  attribute float aSize;
  attribute float aAlpha;
  uniform vec3 uRight;
  uniform vec3 uUp;
  uniform vec3 uForward;
  uniform vec2 uProjScale;
  uniform vec2 uCenterOffset;
  uniform float uDpr;
  uniform float uRelBeta;
  uniform float uRelGamma;
  uniform vec3 uRelHeading;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    vec3 dir = aDir;
    vec3 tintCol = aColor;
    float alphaMod = aAlpha;

    if (uRelBeta > 0.0001) {
      float mu = clamp(dot(aDir, uRelHeading), -1.0, 1.0);
      float denom = max(0.0001, 1.0 + uRelBeta * mu);
      float muPrime = (mu + uRelBeta) / denom;
      vec3 perp = aDir - mu * uRelHeading;
      dir = normalize(muPrime * uRelHeading + perp / (uRelGamma * denom));

      // Relativistic Doppler frequency factor D = gamma * (1 + beta * mu)
      float dFac = uRelGamma * denom;
      float shift = clamp((dFac - 1.0) * 0.55, -0.85, 0.95);
      vec3 blueShift = vec3(0.42, 0.85, 1.0);
      vec3 redShift = vec3(1.0, 0.34, 0.22);
      tintCol = shift >= 0.0 ? mix(aColor, blueShift, shift) : mix(aColor, redShift, -shift);
      alphaMod = clamp(aAlpha * pow(clamp(dFac, 0.2, 2.4), 0.75), 0.04, 1.0);
    }

    float xc = dot(dir, uRight);
    float yc = dot(dir, uUp);
    float zc = dot(dir, uForward);
    if (zc <= 0.08) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      gl_PointSize = 0.0;
      vAlpha = 0.0;
      return;
    }
    gl_Position = vec4(uProjScale.x * xc / zc + uCenterOffset.x, uProjScale.y * yc / zc + uCenterOffset.y, 0.995, 1.0);
    gl_PointSize = clamp(aSize * uDpr, 1.0, 6.0);
    vColor = tintCol;
    vAlpha = alphaMod;
  }
`;

export const STAR_REL_FS = `
  precision mediump float;
  varying vec3 vColor;
  varying float vAlpha;
  uniform float uSoftGlow;
  void main() {
    if (vAlpha <= 0.001) discard;
    vec2 p = gl_PointCoord - vec2(0.5);
    float d2 = dot(p, p);
    if (d2 > 0.25) discard;
    float falloff = uSoftGlow > 0.5 ? exp(-d2 * 10.0) : smoothstep(0.25, 0.04, d2);
    gl_FragColor = vec4(vColor, vAlpha * falloff);
  }
`;

export const BH_LENS_VS = `
  attribute vec2 aCorner;
  uniform vec2 uBhCenterNdc;
  uniform vec2 uBhRadiusNdc;
  varying vec2 vLocal;
  void main() {
    vLocal = aCorner;
    vec2 pos = uBhCenterNdc + aCorner * uBhRadiusNdc;
    gl_Position = vec4(pos, 0.15, 1.0);
  }
`;

export const BH_LENS_FS = `
  #ifdef GL_FRAGMENT_PRECISION_HIGH
  precision highp float;
  #else
  precision mediump float;
  #endif

  varying vec2 vLocal;
  uniform float uSpin;
  uniform float uTimeSec;

  void main() {
    float r = length(vLocal);
    if (r > 1.0) discard;

    // Asymmetric Doppler beaming factor from Kerr orbital flow (bright left/approaching limb)
    float angle = atan(vLocal.y, vLocal.x);
    float dopplerBeam = clamp(1.0 + (0.35 + 0.45 * uSpin) * (-vLocal.x / max(0.08, r)), 0.35, 1.85);

    // Inner event horizon shadow sphere (r < 0.24 local quad radius -> pitch black shadow)
    if (r < 0.235) {
      float edgeSoft = smoothstep(0.215, 0.235, r);
      vec3 photonEdge = vec3(1.0, 0.72, 0.28) * edgeSoft * 0.45 * dopplerBeam;
      gl_FragColor = vec4(photonEdge, 1.0);
      return;
    }

    // Photon ring (critical curve at ~2.6*r_g -> normalized ~0.27) + thin Einstein lens arc
    float photonRing = exp(-pow((r - 0.265) / 0.022, 2.0)) * (1.25 * dopplerBeam);
    float einsteinHalo = exp(-pow((r - 0.46) / 0.085, 2.0)) * 0.42;

    // Inclined relativistic accretion disk ribbon + gravitational lensed over/under arc
    float swirl = 0.75 + 0.25 * sin(angle * 3.0 - uTimeSec * 1.4 + 4.0 / max(0.24, r));
    float diskEquatorial = exp(-pow(vLocal.y * 4.4, 2.0)) * smoothstep(0.22, 0.34, r) * (1.0 - smoothstep(0.55, 0.96, r));
    float lensedArc = exp(-pow((r - 0.31) / 0.036, 2.0)) * (0.4 + 0.6 * abs(vLocal.y / max(0.08, r)));

    vec3 hotInner = vec3(0.95, 0.97, 1.0);
    vec3 goldMid = vec3(1.0, 0.68, 0.22);
    vec3 deepRed = vec3(0.75, 0.22, 0.08);
    vec3 einsteinCyan = vec3(0.35, 0.82, 1.0);

    vec3 diskCol = mix(deepRed, goldMid, clamp(dopplerBeam * 0.65, 0.0, 1.0));
    diskCol = mix(diskCol, hotInner, smoothstep(1.1, 1.8, dopplerBeam) * 0.6);

    vec3 col = photonRing * mix(goldMid, hotInner, 0.5)
             + (diskEquatorial * swirl * dopplerBeam * 1.15 + lensedArc * 0.55 * dopplerBeam) * diskCol
             + einsteinHalo * einsteinCyan;

    float alpha = clamp(photonRing + diskEquatorial * 0.85 + lensedArc * 0.6 + einsteinHalo * 0.5, 0.0, 0.96);
    gl_FragColor = vec4(col, alpha);
  }
`;
