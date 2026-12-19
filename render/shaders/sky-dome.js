/**
 * render/shaders/sky-dome.js
 * GLSL ES 1.00 Shaders for Surface Sky-Dome Atmospheric Scattering & Horizon Skirt (Stage 5 / v5.7.0).
 * Upper dome blends Rayleigh/Mie twilight & daytime sky above stars/Sun with smooth solar elevation curve.
 * Ground skirt masks stars/planets cleanly beneath local 0-deg horizon with representative terrain shading.
 */

export const SKY_DOME_VS = `
  attribute vec3 aLocalDir;
  attribute vec2 aUv;
  uniform vec3 uEast;
  uniform vec3 uNorth;
  uniform vec3 uUp;
  uniform vec3 uRight;
  uniform vec3 uCamUp;
  uniform vec3 uForward;
  uniform vec2 uProjScale;
  uniform vec2 uCenterOffset;
  varying vec3 vWorldDir;
  varying vec2 vUv;
  void main() {
    vec3 wDir = normalize(aLocalDir.x * uEast + aLocalDir.y * uNorth + aLocalDir.z * uUp);
    float xc = dot(wDir, uRight);
    float yc = dot(wDir, uCamUp);
    float zc = dot(wDir, uForward);
    float safeZ = max(0.02, zc);
    gl_Position = vec4(
      uProjScale.x * xc / safeZ + uCenterOffset.x,
      uProjScale.y * yc / safeZ + uCenterOffset.y,
      zc <= 0.02 ? 2.0 : 0.996,
      1.0
    );
    vWorldDir = wDir;
    vUv = aUv;
  }
`;

export const SKY_DOME_FS = `
  precision mediump float;
  varying vec3 vWorldDir;
  varying vec2 vUv;
  uniform float uIsGround;
  uniform vec3 uUp;
  uniform vec3 uSunDir;
  uniform vec3 uZenithDay;
  uniform vec3 uHorizonDay;
  uniform vec3 uTwilightGlow;
  uniform vec3 uZenithNight;
  uniform vec3 uGroundColor;
  uniform float uHazeDensity;
  void main() {
    vec3 D = normalize(vWorldDir);
    vec3 U = normalize(uUp);
    vec3 S = length(uSunDir) > 0.0001 ? normalize(uSunDir) : vec3(0.0, 0.0, 1.0);
    float sunAlt = dot(S, U);
    float dayMix = smoothstep(-0.18, 0.24, sunAlt);
    float twilightMix = exp(-pow((sunAlt + 0.02) / 0.14, 2.0));

    if (uIsGround > 0.5) {
      float ridge = 0.02 * sin(vUv.x * 37.7) + 0.012 * cos(vUv.x * 88.0);
      float depthShade = clamp(0.45 + 0.55 * (1.0 - vUv.y), 0.25, 1.0);
      float sunLit = 0.16 + 0.84 * max(0.0, sunAlt + 0.15);
      vec3 gCol = uGroundColor * sunLit * depthShade + vec3(0.02, 0.03, 0.04) * (1.0 - dayMix);
      gCol += uTwilightGlow * twilightMix * 0.12 * (1.0 - vUv.y);
      gl_FragColor = vec4(gCol + ridge * 0.04, 1.0);
      return;
    }

    float altFrac = clamp(dot(D, U), 0.0, 1.0);
    float horizBlend = pow(max(0.0001, 1.0 - altFrac), 2.1);
    vec3 daySky = mix(uZenithDay, uHorizonDay, horizBlend);
    vec3 nightSky = mix(uZenithNight, uZenithNight * 1.45, horizBlend);
    vec3 skyCol = mix(nightSky, daySky, dayMix);

    // Directional solar scattering / sunset aureole near Sun azimuth
    float sunAlign = max(0.0, dot(D, S));
    skyCol += uTwilightGlow * twilightMix * (0.28 * horizBlend + 0.65 * pow(sunAlign, 4.0) * (0.35 + 0.65 * horizBlend));
    float alpha = uHazeDensity > 0.01
      ? clamp((0.18 + 0.78 * dayMix + 0.45 * twilightMix * horizBlend) * uHazeDensity, 0.0, 0.92)
      : 0.0;
    if (alpha < 0.01) discard;
    gl_FragColor = vec4(skyCol, alpha);
  }
`;
