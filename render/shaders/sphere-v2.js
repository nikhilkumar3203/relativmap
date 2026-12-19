/**
 * render/shaders/sphere-v2.js
 * Modular GLSL ES 1.00 Shaders for TIMEFLOW Hybrid WebGL 2 / WebGL 1 Renderer (Stage 4 / v5.6.0):
 *  - Space backdrop, Spectral Starfield & Lines
 *  - SPHERE_V2_VS / SPHERE_V2_FS: Analytic Mutual Eclipse Shadows (up to 4 occluders + coppery lunar eclipse),
 *    Ring-on-Planet Shadows, Ocean Specular Glint, 2-Octave Close-Up Procedural Micro-Detail & Crater Relief,
 *    Multi-Material Spacecraft Palette, and Solar Perihelion Thermal Glow
 *  - RING_VS / RING_FS: Translucent Saturn/Uranus/Jupiter/Neptune rings & comet comae
 */

export const BG_VS = `
  attribute vec2 aPos;
  varying vec2 vUv;
  void main() {
    vUv = aPos * 0.5 + 0.5;
    gl_Position = vec4(aPos, 0.999, 1.0);
  }
`;

export const BG_FS = `
  precision mediump float;
  varying vec2 vUv;
  void main() {
    float d = length((vUv - vec2(0.5, 0.55)) * vec2(1.0, 0.85));
    float t = clamp(d / 0.85, 0.0, 1.0);
    vec3 innerCol = vec3(0.055, 0.090, 0.157);
    vec3 outerCol = vec3(0.024, 0.035, 0.059);
    gl_FragColor = vec4(mix(innerCol, outerCol, t), 1.0);
  }
`;

export const STAR_VS = `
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
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    float xc = dot(aDir, uRight);
    float yc = dot(aDir, uUp);
    float zc = dot(aDir, uForward);
    if (zc <= 0.08) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      gl_PointSize = 0.0;
      vAlpha = 0.0;
      return;
    }
    gl_Position = vec4(uProjScale.x * xc / zc + uCenterOffset.x, uProjScale.y * yc / zc + uCenterOffset.y, 0.995, 1.0);
    gl_PointSize = clamp(aSize * uDpr, 1.0, 6.0);
    vColor = aColor;
    vAlpha = aAlpha;
  }
`;

export const STAR_FS = `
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

export const LINE_VS = `
  attribute vec3 aDir;
  uniform vec3 uRight;
  uniform vec3 uUp;
  uniform vec3 uForward;
  uniform vec2 uProjScale;
  uniform vec2 uCenterOffset;
  void main() {
    float xc = dot(aDir, uRight);
    float yc = dot(aDir, uUp);
    float zc = max(0.05, dot(aDir, uForward));
    gl_Position = vec4(uProjScale.x * xc / zc + uCenterOffset.x, uProjScale.y * yc / zc + uCenterOffset.y, 0.994, 1.0);
  }
`;

export const LINE_FS = `
  precision mediump float;
  uniform vec4 uColor;
  void main() {
    gl_FragColor = uColor;
  }
`;

export const SPHERE_V2_VS = `
  attribute vec3 aPos;
  attribute vec3 aNormal;
  attribute vec2 aUv;
  uniform vec3 uBodyPos;
  uniform float uBodyRadius;
  uniform mat3 uBodyRot;
  uniform vec3 uShapeScale;
  uniform float uShapeRough;
  uniform vec3 uCamPos;
  uniform vec3 uRight;
  uniform vec3 uUp;
  uniform vec3 uForward;
  uniform vec2 uProjScale;
  uniform vec2 uDepthParams;
  uniform vec2 uCenterOffset;
  varying vec3 vWorldNormal;
  varying vec3 vViewDir;
  varying vec2 vUv;
  varying vec3 vLocalPos;
  void main() {
    float ripple = 1.0 + uShapeRough * (sin(aPos.x * 5.2 + aPos.y * 4.1) * cos(aPos.z * 6.3));
    vec3 shapedPos = aPos * uShapeScale * ripple;
    vec3 shapedNrm = normalize(aNormal / max(vec3(0.25), uShapeScale));
    vec3 rotPos = uBodyRot * shapedPos;
    vec3 rotNrm = normalize(uBodyRot * shapedNrm);
    vec3 pScene = uBodyPos + uBodyRadius * rotPos;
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
    vWorldNormal = rotNrm;
    vViewDir = normalize(-rel);
    vUv = aUv;
    vLocalPos = aPos;
  }
`;

export const SPHERE_V2_FS = `
  #ifdef GL_FRAGMENT_PRECISION_HIGH
  precision highp float;
  #else
  precision mediump float;
  #endif

  varying vec3 vWorldNormal;
  varying vec3 vViewDir;
  varying vec2 vUv;
  varying vec3 vLocalPos;

  uniform vec3 uBaseColor;
  uniform vec3 uLightDir;
  uniform float uIsSun;
  uniform float uHasTexture;
  uniform sampler2D uTex;
  uniform float uHasClouds;
  uniform sampler2D uCloudTex;
  uniform float uCloudOffset;
  uniform float uHasNight;
  uniform sampler2D uNightTex;
  uniform float uGasBandMode;
  uniform float uAtmGlow;
  uniform vec3 uAtmColor;
  uniform float uSunRedGiant;

  // Stage 4 Immersion + Mutual Eclipse Uniforms
  uniform float uDetailStrength;
  uniform float uOceanGlint;
  uniform float uCraterRelief;
  uniform float uCraftMode;
  uniform float uCraftHeatGlow;
  uniform int uOccCount;
  uniform vec4 uOccPosPen[4];
  uniform vec4 uOccUmbra[4];
  uniform float uHasRingShadow;
  uniform vec2 uRingShadowRadii;
  uniform vec3 uRingNormal;

  float hash31(vec3 p) {
    vec3 q = fract(p * 0.1031);
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
  }

  float valueNoise3(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    vec3 u = f * f * (3.0 - 2.0 * f);
    float n000 = hash31(i + vec3(0.0, 0.0, 0.0));
    float n100 = hash31(i + vec3(1.0, 0.0, 0.0));
    float n010 = hash31(i + vec3(0.0, 1.0, 0.0));
    float n110 = hash31(i + vec3(1.0, 1.0, 0.0));
    float n001 = hash31(i + vec3(0.0, 0.0, 1.0));
    float n101 = hash31(i + vec3(1.0, 0.0, 1.0));
    float n011 = hash31(i + vec3(0.0, 1.0, 1.0));
    float n111 = hash31(i + vec3(1.0, 1.0, 1.0));
    float nx0 = mix(mix(n000, n100, u.x), mix(n010, n110, u.x), u.y);
    float nx1 = mix(mix(n001, n101, u.x), mix(n011, n111, u.x), u.y);
    return mix(nx0, nx1, u.z);
  }

  // Fast 2-octave value fBm (safe on mobile Adreno/Mali GPUs)
  float fbm2(vec3 p) {
    return 0.65 * valueNoise3(p) + 0.35 * valueNoise3(p * 2.13 + vec3(4.1, 1.7, 2.9));
  }

  vec3 resolveCraftMaterial(float uCode, vec3 surfN, vec3 L, vec3 V) {
    vec3 base;
    float specPow = 24.0;
    float specStr = 0.25;
    if (uCode < 0.18) {
      // Photovoltaic Solar Wing Blue + cell grid sheen
      base = vec3(0.10, 0.25, 0.56);
      specPow = 42.0;
      specStr = 0.55;
    } else if (uCode < 0.36) {
      // Aerospace aluminum / titanium bus & truss
      base = vec3(0.80, 0.84, 0.89);
      specStr = 0.35;
    } else if (uCode < 0.55) {
      // Gold Kapton multi-layer insulation / JWST Beryllium-Gold Mirror
      base = vec3(0.95, 0.74, 0.20);
      specPow = 38.0;
      specStr = 0.62;
    } else if (uCode < 0.74) {
      // Thermal carbon shield / optical barrel + Parker perihelion thermal glow
      base = mix(vec3(0.15, 0.18, 0.23), vec3(0.98, 0.45, 0.14), clamp(uCraftHeatGlow, 0.0, 1.0));
      specPow = 18.0;
      specStr = 0.22;
    } else if (uCode < 0.90) {
      // Matte white high-gain antenna dish & radiators
      base = vec3(0.95, 0.96, 0.98);
      specStr = 0.28;
    } else {
      // JWST Silver-Violet Kapton sunshield layers
      base = vec3(0.68, 0.66, 0.82);
      specPow = 34.0;
      specStr = 0.48;
    }
    vec3 H = normalize(L + V);
    float ndl = max(0.0, dot(surfN, L));
    float spec = pow(max(0.0001, dot(surfN, H)), specPow) * specStr * (0.2 + 0.8 * ndl);
    return base * (0.22 + 0.78 * ndl) + vec3(spec) + vec3(0.32, 0.10, 0.02) * step(0.55, uCode) * step(uCode, 0.74) * uCraftHeatGlow;
  }

  void main() {
    vec3 N = normalize(vWorldNormal);
    vec3 V = normalize(vViewDir);
    if (uIsSun > 0.5) {
      float ndv = clamp(dot(N, V), 0.0, 1.0);
      vec3 coreCol = uHasTexture > 0.5
        ? texture2D(uTex, vUv).rgb
        : mix(vec3(0.99, 0.72, 0.08), vec3(1.0, 0.97, 0.84), pow(max(0.0001, ndv), 0.55));
      if (uSunRedGiant > 0.5) {
        coreCol = mix(coreCol, vec3(0.92, 0.34, 0.08), 0.68);
      }
      if (uDetailStrength > 0.02) {
        float gran = fbm2(vLocalPos * 28.0) - 0.5;
        coreCol *= (1.0 + gran * 0.22 * uDetailStrength);
      }
      float limbDark = 0.58 + 0.42 * pow(max(0.0001, ndv), 0.45);
      gl_FragColor = vec4(coreCol * limbDark * 1.08, 1.0);
      return;
    }

    float lenL = length(uLightDir);
    vec3 L = lenL > 0.0001 ? (uLightDir / lenL) : vec3(1.0, 0.0, 0.0);

    if (uCraftMode > 0.5) {
      gl_FragColor = vec4(resolveCraftMaterial(vUv.x, N, L, V), 1.0);
      return;
    }

    float ndl = dot(N, L);
    float dayDot = max(0.0, ndl);
    float twilight = smoothstep(-0.14, 0.08, ndl);
    float baseDiff = 0.038 + 0.092 * twilight + 0.870 * pow(max(0.0001, dayDot), 0.90);

    vec3 albedo;
    if (uHasTexture > 0.5) {
      albedo = texture2D(uTex, vUv).rgb;
    } else if (uGasBandMode > 0.5) {
      float lat = vLocalPos.z;
      float band = 0.5 + 0.5 * sin(lat * 26.0 + sin(vUv.x * 12.566) * 0.35);
      albedo = mix(uBaseColor * 0.76, min(vec3(1.0), uBaseColor * 1.22 + vec3(0.08)), band);
    } else {
      albedo = uBaseColor;
    }

    // Close-up 2-octave micro-detail & crater terminator relief (Balanced/High close-ups only)
    float detailBump = 0.0;
    if (uDetailStrength > 0.01) {
      float n1 = fbm2(vLocalPos * 42.0) - 0.5;
      float n2 = fbm2(vLocalPos * 128.0) - 0.5;
      float relief = n1 * 0.65 + n2 * 0.35;
      albedo *= (1.0 + relief * 0.16 * uDetailStrength);
      detailBump = relief * uCraterRelief * uDetailStrength;
    }

    float effDiff = clamp(baseDiff + detailBump * 0.28 * (0.25 + 0.75 * twilight), 0.02, 1.05);

    // Analytic Mutual Eclipse & Transit Shadows (Sun -> Occ -> Surface P = N)
    float shadowFactor = 1.0;
    vec3 shadowTint = vec3(1.0);
    if (uOccCount > 0 && ndl > -0.12) {
      for (int i = 0; i < 4; i++) {
        if (i >= uOccCount) break;
        vec4 op = uOccPosPen[i];
        vec4 om = uOccUmbra[i];
        vec3 toOcc = op.xyz - N;
        float along = dot(toOcc, L);
        if (along > 0.0 && om.w > 0.5) {
          vec3 perpV = toOcc - along * L;
          float dPerp = length(perpV);
          float penR = max(0.001, op.w);
          float umbR = om.x;
          float penFade = smoothstep(umbR * 0.96, penR * 1.02, dPerp);
          float umbCore = umbR > 0.0005 ? smoothstep(0.0, umbR, dPerp) : 1.0;
          float occShad = mix(0.06, mix(0.32, 1.0, penFade), umbCore);
          if (occShad < shadowFactor) {
            shadowFactor = occShad;
            if (om.y > 0.5 && dPerp < penR) {
              // Earth atmospheric Rayleigh refraction tints total lunar eclipse coppery red
              float redMix = (1.0 - penFade) * 0.85;
              shadowTint = mix(vec3(1.0), vec3(0.68, 0.21, 0.08), redMix);
            }
          }
        }
      }
    }

    // Analytic Ring-on-Planet Shadow (Saturn / Uranus equatorial rings)
    if (uHasRingShadow > 0.5 && ndl > 0.0) {
      float denom = dot(L, uRingNormal);
      if (abs(denom) > 0.008) {
        float tHit = -dot(N, uRingNormal) / denom;
        if (tHit > 0.0) {
          float rHit = length(N + tHit * L);
          if (rHit >= uRingShadowRadii.x && rHit <= uRingShadowRadii.y) {
            float rU = clamp((rHit - uRingShadowRadii.x) / max(0.01, uRingShadowRadii.y - uRingShadowRadii.x), 0.0, 1.0);
            float cassini = smoothstep(0.025, 0.065, abs(rU - 0.61));
            float density = (0.35 + 0.45 * sin(rU * 3.14159)) * cassini;
            shadowFactor = min(shadowFactor, 1.0 - 0.68 * density);
          }
        }
      }
    }

    vec3 lit = albedo * (effDiff * shadowFactor) * shadowTint;

    // Ocean specular solar glint on un-clouded liquid oceans (Earth / Titan)
    float cloudMask = 0.0;
    if (uHasClouds > 0.5) {
      vec2 cUv = vec2(fract(vUv.x + uCloudOffset), vUv.y);
      cloudMask = clamp(texture2D(uCloudTex, cUv).r, 0.0, 1.0);
    }
    if (uOceanGlint > 0.01 && ndl > 0.02 && shadowFactor > 0.25) {
      float isOcean = smoothstep(0.04, 0.16, albedo.b - max(albedo.r * 1.08, albedo.g * 0.92));
      if (isOcean > 0.02) {
        vec3 H = normalize(L + V);
        float gl = pow(max(0.0001, dot(N, H)), 44.0) * isOcean * (1.0 - cloudMask * 0.85) * shadowFactor * uOceanGlint;
        lit += vec3(0.92, 0.96, 1.0) * gl * 0.58;
      }
    }

    if (uHasNight > 0.5) {
      float nightMask = smoothstep(0.06, -0.25, ndl);
      lit += texture2D(uNightTex, vUv).rgb * nightMask * 0.88;
    }

    if (uHasClouds > 0.5) {
      lit = mix(lit, vec3(0.97, 0.98, 1.0) * (effDiff * shadowFactor) * shadowTint, clamp(cloudMask * 0.72, 0.0, 0.78));
    }

    if (uAtmGlow > 0.01) {
      float rimTerm = max(0.0001, 1.0 - clamp(dot(N, V), 0.0, 1.0));
      float fresnel = pow(rimTerm, 2.8);
      float sunSide = smoothstep(-0.22, 0.35, ndl);
      lit += uAtmColor * fresnel * (0.14 + 0.86 * sunSide) * shadowFactor * uAtmGlow;
    }

    gl_FragColor = vec4(lit, 1.0);
  }
`;

export const RING_VS = `
  attribute vec3 aPos;
  attribute vec2 aUv;
  uniform vec3 uBodyPos;
  uniform float uBodyRadius;
  uniform mat3 uBodyRot;
  uniform vec2 uRingRadii;
  uniform vec3 uCamPos;
  uniform vec3 uRight;
  uniform vec3 uUp;
  uniform vec3 uForward;
  uniform vec2 uProjScale;
  uniform vec2 uDepthParams;
  uniform vec2 uCenterOffset;
  varying vec2 vUv;
  varying vec3 vLocalRingPos;
  void main() {
    float baseLen = max(0.001, length(aPos.xy));
    vec2 radialUnit = aPos.xy / baseLen;
    float rRatio = mix(uRingRadii.x, uRingRadii.y, aUv.x);
    vec3 scaledPos = vec3(radialUnit * rRatio, aPos.z);
    vec3 rotPos = uBodyRot * scaledPos;
    vec3 pScene = uBodyPos + uBodyRadius * rotPos;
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
    vUv = aUv;
    vLocalRingPos = rotPos;
  }
`;

export const RING_FS = `
  precision mediump float;
  varying vec2 vUv;
  varying vec3 vLocalRingPos;
  uniform vec3 uRingColor;
  uniform vec3 uLightDir;
  uniform float uHasTexture;
  uniform sampler2D uRingTex;
  uniform float uShadowRadiusRatio;
  uniform float uRingOpacity;
  uniform float uIsCometTail;
  void main() {
    vec3 col;
    float alpha;
    if (uIsCometTail > 0.5) {
      float radial = 1.0 - clamp(vUv.x, 0.0, 1.0);
      col = uRingColor;
      alpha = radial * radial * uRingOpacity;
      if (alpha < 0.008) discard;
      gl_FragColor = vec4(col, alpha);
      return;
    }
    if (uHasTexture > 0.5) {
      vec4 t = texture2D(uRingTex, vec2(vUv.x, 0.5));
      col = t.rgb;
      alpha = t.a * uRingOpacity;
    } else {
      float cassini = smoothstep(0.02, 0.06, abs(vUv.x - 0.61));
      float fade = sin(clamp(vUv.x, 0.0, 1.0) * 3.14159);
      col = uRingColor * (0.85 + 0.15 * sin(vUv.x * 48.0));
      alpha = (0.35 + 0.35 * fade) * cassini * uRingOpacity;
    }
    if (alpha < 0.008) discard;

    float lenL = length(uLightDir);
    vec3 L = lenL > 0.0001 ? (uLightDir / lenL) : vec3(1.0, 0.0, 0.0);
    float along = dot(vLocalRingPos, L);
    float shadow = 1.0;
    if (along < 0.0) {
      vec3 perp = vLocalRingPos - along * L;
      float dPerp = length(perp);
      shadow = smoothstep(uShadowRadiusRatio * 0.96, uShadowRadiusRatio * 1.04, dPerp);
      shadow = mix(0.16, 1.0, shadow);
    }
    gl_FragColor = vec4(col * shadow, alpha);
  }
`;
