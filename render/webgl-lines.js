/**
 * Batched Depth-Tested WebGL 3D Ribbon & Orbit Line Engine (GLSL ES 1.00).
 * Replaces flat Layer-2 Canvas 2D orbit/trail/comet-tail strokes so orbital arcs
 * pass cleanly behind and in front of 3D WebGL planets within stratified depth bins,
 * while extruding crisp anti-aliased variable-width ribbons on Android GPUs where gl.lineWidth == 1.
 */

const STRIDE_FLOATS = 13; // aPosA(3), aPosB(3), aCorner(2), aColor(4), aHalfWidth(1)

const RIBBON_VS = `
  attribute vec3 aPosA;
  attribute vec3 aPosB;
  attribute vec2 aCorner;
  attribute vec4 aColor;
  attribute float aHalfWidth;
  uniform vec3 uCamPos;
  uniform vec3 uRight;
  uniform vec3 uUp;
  uniform vec3 uForward;
  uniform vec2 uProjScale;
  uniform vec2 uDepthParams;
  uniform vec2 uViewportPx;
  uniform vec2 uCenterOffset;
  varying vec4 vColor;
  varying float vEdge;

  vec3 toCam(vec3 p) {
    vec3 rel = p - uCamPos;
    return vec3(dot(rel, uRight), dot(rel, uUp), dot(rel, uForward));
  }

  void main() {
    float n = uDepthParams.x;
    float f = uDepthParams.y;
    vec3 c0 = toCam(aPosA);
    vec3 c1 = toCam(aPosB);
    float zClip = n * 1.002;
    if (c0.z <= zClip && c1.z <= zClip) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      vColor = vec4(0.0);
      vEdge = 0.0;
      return;
    }
    if (c0.z < zClip) {
      float t = clamp((zClip - c0.z) / max(1e-12, c1.z - c0.z), 0.0, 1.0);
      c0 = mix(c0, c1, t);
    } else if (c1.z < zClip) {
      float t = clamp((zClip - c1.z) / max(1e-12, c0.z - c1.z), 0.0, 1.0);
      c1 = mix(c1, c0, t);
    }

    vec2 p0Ndc = vec2(uProjScale.x * c0.x / c0.z, uProjScale.y * c0.y / c0.z);
    vec2 p1Ndc = vec2(uProjScale.x * c1.x / c1.z, uProjScale.y * c1.y / c1.z);
    vec2 segPx = (p1Ndc - p0Ndc) * (0.5 * uViewportPx);
    float lenPx = length(segPx);
    vec2 dirPx = lenPx > 0.001 ? (segPx / lenPx) : vec2(1.0, 0.0);
    vec2 perpPx = vec2(-dirPx.y, dirPx.x);
    vec2 offNdc = perpPx * (aCorner.x * aHalfWidth * 2.0 / max(vec2(1.0), uViewportPx));

    vec3 cPt = mix(c0, c1, aCorner.y);
    float depthZ = ((f + n) * cPt.z - 2.0 * f * n) / max(1e-9, f - n);
    vec2 centerNdc = mix(p0Ndc, p1Ndc, aCorner.y) + offNdc + uCenterOffset;
    gl_Position = vec4(centerNdc * cPt.z, depthZ, cPt.z);
    vColor = aColor;
    vEdge = aCorner.x;
  }
`;

const RIBBON_FS = `
  precision mediump float;
  varying vec4 vColor;
  varying float vEdge;
  void main() {
    float edgeAlpha = 1.0 - smoothstep(0.38, 1.0, abs(vEdge));
    float a = vColor.a * edgeAlpha;
    if (a < 0.006) discard;
    gl_FragColor = vec4(vColor.rgb, a);
  }
`;

export function parseRgbaString(input, fallback = [0.22, 0.74, 0.97, 0.65]) {
  if (Array.isArray(input)) {
    return [
      Number(input[0] ?? fallback[0]),
      Number(input[1] ?? fallback[1]),
      Number(input[2] ?? fallback[2]),
      Number(input[3] ?? fallback[3]),
    ];
  }
  const s = String(input || '').trim();
  if (s.startsWith('#')) {
    const h = s.slice(1);
    if (h.length === 6 || h.length === 8) {
      const r = parseInt(h.slice(0, 2), 16) / 255;
      const g = parseInt(h.slice(2, 4), 16) / 255;
      const b = parseInt(h.slice(4, 6), 16) / 255;
      const a = h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1.0;
      if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b) && Number.isFinite(a)) {
        return [r, g, b, a];
      }
    }
  }
  const m = s.match(/^rgba?\(([^)]+)\)$/i);
  if (m) {
    const parts = m[1].split(',').map((v) => Number.parseFloat(v.trim()));
    if (parts.length >= 3 && parts.slice(0, 3).every(Number.isFinite)) {
      return [
        parts[0] / 255,
        parts[1] / 255,
        parts[2] / 255,
        parts.length >= 4 && Number.isFinite(parts[3]) ? parts[3] : 1.0,
      ];
    }
  }
  return [...fallback];
}

/**
 * Pure CPU Float64 segment clipper against camera-forward depth interval [minZ, maxZ].
 * Guarantees zero seam overlap and exact depth precision across stratified WebGL bins.
 */
export function clipSegmentToDepthRange(ax, ay, az, bx, by, bz, camPos, fwd, minZ, maxZ) {
  const za = (ax - camPos[0]) * fwd[0] + (ay - camPos[1]) * fwd[1] + (az - camPos[2]) * fwd[2];
  const zb = (bx - camPos[0]) * fwd[0] + (by - camPos[1]) * fwd[1] + (bz - camPos[2]) * fwd[2];
  if ((za < minZ && zb < minZ) || (za > maxZ && zb > maxZ)) return null;

  let t0 = 0;
  let t1 = 1;
  const dz = zb - za;
  if (Math.abs(dz) > 1e-12) {
    const ta = (minZ - za) / dz;
    const tb = (maxZ - za) / dz;
    const tMin = Math.min(ta, tb);
    const tMax = Math.max(ta, tb);
    t0 = Math.max(0, tMin);
    t1 = Math.min(1, tMax);
    if (t1 <= t0) return null;
  }

  return [
    ax + (bx - ax) * t0,
    ay + (by - ay) * t0,
    az + (bz - az) * t0,
    ax + (bx - ax) * t1,
    ay + (by - ay) * t1,
    az + (bz - bz ? 0 : (bz - az) * t1), // exact endpoint below
  ];
}

function clipSegmentExact(a, b, camPos, fwd, minZ, maxZ) {
  const ax = a[0], ay = a[1], az = a[2];
  const bx = b[0], by = b[1], bz = b[2];
  const za = (ax - camPos[0]) * fwd[0] + (ay - camPos[1]) * fwd[1] + (az - camPos[2]) * fwd[2];
  const zb = (bx - camPos[0]) * fwd[0] + (by - camPos[1]) * fwd[1] + (bz - camPos[2]) * fwd[2];
  if ((za < minZ && zb < minZ) || (za > maxZ && zb > maxZ)) return null;

  let t0 = 0;
  let t1 = 1;
  const dz = zb - za;
  if (Math.abs(dz) > 1e-12) {
    const ta = (minZ - za) / dz;
    const tb = (maxZ - za) / dz;
    t0 = Math.max(0, Math.min(ta, tb));
    t1 = Math.min(1, Math.max(ta, tb));
    if (t1 <= t0 + 1e-7) return null;
  }

  return [
    ax + (bx - ax) * t0,
    ay + (by - ay) * t0,
    az + (bz - az) * t0,
    ax + (bx - ax) * t1,
    ay + (by - ay) * t1,
    az + (bz - az) * t1,
  ];
}

export function createWebGLLineBatcher(gl, { compileProgramFn, maxSegments = 5200 } = {}) {
  const prog = compileProgramFn(gl, RIBBON_VS, RIBBON_FS);
  const vbo = gl.createBuffer();
  const maxVerts = maxSegments * 6;
  const data = new Float32Array(maxVerts * STRIDE_FLOATS);

  const locA = gl.getAttribLocation(prog, 'aPosA');
  const locB = gl.getAttribLocation(prog, 'aPosB');
  const locCorner = gl.getAttribLocation(prog, 'aCorner');
  const locColor = gl.getAttribLocation(prog, 'aColor');
  const locHalfW = gl.getAttribLocation(prog, 'aHalfWidth');

  const uCamPos = gl.getUniformLocation(prog, 'uCamPos');
  const uRight = gl.getUniformLocation(prog, 'uRight');
  const uUp = gl.getUniformLocation(prog, 'uUp');
  const uForward = gl.getUniformLocation(prog, 'uForward');
  const uProjScale = gl.getUniformLocation(prog, 'uProjScale');
  const uDepthParams = gl.getUniformLocation(prog, 'uDepthParams');
  const uViewportPx = gl.getUniformLocation(prog, 'uViewportPx');
  const uCenterOffset = gl.getUniformLocation(prog, 'uCenterOffset');

  const dynamicUsage = gl.DYNAMIC_DRAW ?? gl.STATIC_DRAW ?? 0x88E4;
  const glArrayBuf = gl.ARRAY_BUFFER ?? 34962;
  const glFloat = gl.FLOAT ?? 5126;
  const glTriangles = gl.TRIANGLES ?? 4;

  let lastDrawStats = { segmentsDrawn: 0, verticesDrawn: 0, drawCalls: 0 };

  function pushVertex(outIdx, ax, ay, az, bx, by, bz, cx, cy, r, g, b, a, hw) {
    const o = outIdx * STRIDE_FLOATS;
    data[o] = ax;
    data[o + 1] = ay;
    data[o + 2] = az;
    data[o + 3] = bx;
    data[o + 4] = by;
    data[o + 5] = bz;
    data[o + 6] = cx;
    data[o + 7] = cy;
    data[o + 8] = r;
    data[o + 9] = g;
    data[o + 10] = b;
    data[o + 11] = a;
    data[o + 12] = hw;
  }

  function renderBin({
    polylines = [],
    camPos,
    basis,
    projX,
    projY,
    nearZ,
    farZ,
    clipMinZ,
    clipMaxZ,
    viewportW,
    viewportH,
    centerOffset = [0, 0],
    dpr = 1,
  }) {
    if (!polylines.length) return 0;
    let vertCount = 0;
    let segCount = 0;
    const minClip = Math.max(nearZ * 1.001, clipMinZ);

    for (let p = 0; p < polylines.length && segCount < maxSegments; p += 1) {
      const poly = polylines[p];
      const pts = poly.points;
      if (!pts || pts.length < 2) continue;
      const rgba = poly.rgba ?? parseRgbaString(poly.color);
      const fadeStart = poly.fadeStartAlpha ?? rgba[3];
      const fadeEnd = poly.fadeEndAlpha ?? rgba[3];
      const dashed = Boolean(poly.dashed);
      const hwPx = Math.max(0.75, (poly.widthPx ?? 1.2) * 0.65) * dpr;
      const endHwPx = poly.endWidthPx !== undefined ? Math.max(0.75, poly.endWidthPx * 0.65) * dpr : hwPx;
      const nSegs = pts.length - 1;

      for (let i = 0; i < nSegs && segCount < maxSegments; i += 1) {
        if (dashed && (i % 2 === 1)) continue;
        const clipped = clipSegmentExact(pts[i], pts[i + 1], camPos, basis.forward, minClip, clipMaxZ);
        if (!clipped) continue;

        const tFrac = nSegs > 1 ? i / (nSegs - 1) : 1;
        const alpha = fadeStart + (fadeEnd - fadeStart) * tFrac;
        const w = hwPx + (endHwPx - hwPx) * tFrac;
        const [ax, ay, az, bx, by, bz] = clipped;
        const [r, g, bCol] = rgba;

        // 2 triangles forming 1 screen-space anti-aliased extruded ribbon quad
        pushVertex(vertCount++, ax, ay, az, bx, by, bz, -1, 0, r, g, bCol, alpha, w);
        pushVertex(vertCount++, ax, ay, az, bx, by, bz, 1, 0, r, g, bCol, alpha, w);
        pushVertex(vertCount++, ax, ay, az, bx, by, bz, -1, 1, r, g, bCol, alpha, w);
        pushVertex(vertCount++, ax, ay, az, bx, by, bz, 1, 0, r, g, bCol, alpha, w);
        pushVertex(vertCount++, ax, ay, az, bx, by, bz, 1, 1, r, g, bCol, alpha, w);
        pushVertex(vertCount++, ax, ay, az, bx, by, bz, -1, 1, r, g, bCol, alpha, w);
        segCount += 1;
      }
    }

    if (vertCount === 0) return 0;

    gl.useProgram(prog);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.depthMask(false);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

    gl.uniform3fv(uCamPos, camPos);
    gl.uniform3fv(uRight, basis.right);
    gl.uniform3fv(uUp, basis.up);
    gl.uniform3fv(uForward, basis.forward);
    gl.uniform2f(uProjScale, projX, projY);
    gl.uniform2f(uDepthParams, nearZ, farZ);
    gl.uniform2f(uViewportPx, Math.max(1, viewportW * dpr), Math.max(1, viewportH * dpr));
    if (uCenterOffset) gl.uniform2f(uCenterOffset, centerOffset[0] ?? 0, centerOffset[1] ?? 0);

    const strideBytes = STRIDE_FLOATS * 4;
    gl.bindBuffer(glArrayBuf, vbo);
    gl.bufferData(glArrayBuf, data.subarray(0, vertCount * STRIDE_FLOATS), dynamicUsage);

    gl.enableVertexAttribArray(locA);
    gl.vertexAttribPointer(locA, 3, glFloat, false, strideBytes, 0);
    gl.enableVertexAttribArray(locB);
    gl.vertexAttribPointer(locB, 3, glFloat, false, strideBytes, 12);
    gl.enableVertexAttribArray(locCorner);
    gl.vertexAttribPointer(locCorner, 2, glFloat, false, strideBytes, 24);
    gl.enableVertexAttribArray(locColor);
    gl.vertexAttribPointer(locColor, 4, glFloat, false, strideBytes, 32);
    gl.enableVertexAttribArray(locHalfW);
    gl.vertexAttribPointer(locHalfW, 1, glFloat, false, strideBytes, 48);

    gl.drawArrays(glTriangles, 0, vertCount);

    gl.disableVertexAttribArray(locA);
    gl.disableVertexAttribArray(locB);
    gl.disableVertexAttribArray(locCorner);
    gl.disableVertexAttribArray(locColor);
    gl.disableVertexAttribArray(locHalfW);
    gl.depthMask(true);

    lastDrawStats.segmentsDrawn += segCount;
    lastDrawStats.verticesDrawn += vertCount;
    lastDrawStats.drawCalls += 1;
    return segCount;
  }

  function resetFrameStats() {
    lastDrawStats = { segmentsDrawn: 0, verticesDrawn: 0, drawCalls: 0 };
  }

  function getStats() {
    return { ...lastDrawStats };
  }

  function dispose() {
    gl.deleteBuffer(vbo);
    gl.deleteProgram(prog);
  }

  return {
    prog,
    vbo,
    renderBin,
    resetFrameStats,
    getStats,
    dispose,
  };
}
