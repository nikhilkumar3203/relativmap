/**
 * render/shaders/atmos-shell.js
 * Lightweight Volumetric Atmospheric Limb & Solar Corona Halo Shaders (Stage 4 / v5.6.0).
 * Additive screen-facing/back-face rim pass active on Balanced & High tiers, disabled on Performance tier.
 */

export const ATMOS_VS = `
  attribute vec3 aPos;
  attribute vec3 aNormal;
  uniform vec3 uBodyPos;
  uniform float uShellRadius;
  uniform vec3 uCamPos;
  uniform vec3 uRight;
  uniform vec3 uUp;
  uniform vec3 uForward;
  uniform vec2 uProjScale;
  uniform vec2 uDepthParams;
  uniform vec2 uCenterOffset;
  varying vec3 vWorldNormal;
  varying vec3 vViewDir;
  void main() {
    vec3 rotPos = aPos;
    vec3 pScene = uBodyPos + uShellRadius * rotPos;
    vec3 rel = pScene - uCamPos;
    float xCam = dot(rel, uRight);
    float yCam = dot(rel, uUp);
    float zCam = dot(rel, uForward);
    float n = uDepthParams.x;
    float f = uDepthParams.y;
    gl_Position = vec4(
      uProjScale.x * xCam + uCenterOffset.x * zCam,
      uProjScale.y * yCam + uCenterOffset.y * zCam,
      ((f + n) * zCam - 2.0 * f * n) / (f - n),
      zCam
    );
    vWorldNormal = normalize(aNormal);
    vViewDir = normalize(-rel);
  }
`;

export const ATMOS_FS = `
  precision mediump float;
  varying vec3 vWorldNormal;
  varying vec3 vViewDir;
  uniform vec3 uLightDir;
  uniform vec3 uAtmColor;
  uniform float uIntensity;
  uniform float uIsCorona;
  void main() {
    vec3 N = normalize(vWorldNormal);
    vec3 V = normalize(vViewDir);
    float ndv = abs(dot(N, V));
    float limb;
    float dayMask = 1.0;
    if (uIsCorona > 0.5) {
      limb = pow(max(0.0001, 1.0 - ndv), 2.2) * smoothstep(0.0, 0.55, ndv);
    } else {
      vec3 L = length(uLightDir) > 0.0001 ? normalize(uLightDir) : vec3(1.0, 0.0, 0.0);
      float ndl = dot(N, L);
      dayMask = smoothstep(-0.28, 0.35, ndl);
      limb = pow(max(0.0001, 1.0 - ndv), 3.1) * (0.12 + 0.88 * dayMask);
    }
    float alpha = clamp(limb * uIntensity, 0.0, 0.65);
    if (alpha < 0.006) discard;
    gl_FragColor = vec4(uAtmColor * alpha, alpha);
  }
`;
