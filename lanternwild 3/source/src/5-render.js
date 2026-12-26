// ───────── renderer ─────────
const cv = $('view');
const gl = cv.getContext('webgl2', { antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance', preserveDrawingBuffer: false });
const QUAL = {
  Low: { px: .9e6, ring: 5, sm: 1024, soft: 0, vol: 12, volDiv: 3, cloud: 8, ssr: 0, lights: 3, trace: 0, aniso: 2 },
  Medium: { px: 1.5e6, ring: 7, sm: 1536, soft: 0, vol: 14, volDiv: 2, cloud: 10, ssr: 18, lights: 5, trace: 1, aniso: 4 },
  High: { px: 2.3e6, ring: 9, sm: 2048, soft: 1, vol: 18, volDiv: 2, cloud: 15, ssr: 22, lights: 6, trace: 1, aniso: 8 },
  Ultra: { px: 3.7e6, ring: 10, sm: 3072, soft: 1, vol: 30, volDiv: 2, cloud: 24, ssr: 44, lights: 10, trace: 1, aniso: 16 }
};
// how far the world is drawn, in 16-block steps; Auto follows the lighting quality
const VIEWS = [['Auto', 0], ['Short', 4], ['Medium', 6], ['Far', 8], ['Farthest', 10]];
function applyView() { const R = set.view || q_.ring; if (R === ringOrder.R) return; setRing(R); RE.stale = true; for (const s of slots) if (s.st && max(abs(s.cx * 16 + 8 - pl.x), abs(s.cz * 16 + 8 - pl.z)) > (R + 2) * 16) { if (s.mesh) freeMesh(s); s.st = 0; s.cx = 1e9; s.lamps = []; } }
let G = null, quality = 'High', q_ = QUAL.High, resScale = .72, RW = 0, RH = 0;
const PR = {}, F = {}, TU = {}; // programs, frame uniforms, texture → target
const vaoEmpty = gl && gl.createVertexArray();
function prog(name, vs, fs) {
  const p = gl.createProgram();
  for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); gl.attachShader(p, h); p['s' + t] = h; }
  gl.linkProgram(p); PR[name] = { p, name };
}
function finishProg(o) {
  const p = o.p; if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(o.name + ': ' + (gl.getProgramInfoLog(p) || '') + gl.getAttachedShaders(p).map(s => gl.getShaderInfoLog(s)).join('\n'));
  o.u = []; o.loc = {}; gl.useProgram(p); let unit = 0;
  for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) {
    const a = gl.getActiveUniform(p, i), name = a.name.replace('[0]', ''), loc = gl.getUniformLocation(p, a.name), T = a.type; o.loc[name] = loc;
    const smp = { [gl.SAMPLER_2D]: gl.TEXTURE_2D, [gl.SAMPLER_3D]: gl.TEXTURE_3D, [gl.SAMPLER_2D_ARRAY]: gl.TEXTURE_2D_ARRAY, [gl.SAMPLER_2D_ARRAY_SHADOW]: gl.TEXTURE_2D_ARRAY }[T];
    if (smp) { gl.uniform1i(loc, unit); const U = unit++; o.u.push([name, v => { gl.activeTexture(gl.TEXTURE0 + U); gl.bindTexture(smp, v.t || v); gl.bindSampler(U, v.s || null); }]); }
    else o.u.push([name, { [gl.FLOAT]: v => gl.uniform1f(loc, v), [gl.FLOAT_VEC2]: v => gl.uniform2fv(loc, v), [gl.FLOAT_VEC3]: v => gl.uniform3fv(loc, v), [gl.FLOAT_VEC4]: v => gl.uniform4fv(loc, v), [gl.FLOAT_MAT4]: v => gl.uniformMatrix4fv(loc, false, v), [gl.INT]: v => gl.uniform1i(loc, v) }[T]]);
  }
}
function use(name, extra) { const o = PR[name]; gl.useProgram(o.p); for (const [n, f] of o.u) { const v = extra && n in extra ? extra[n] : F[n]; if (v !== undefined && v !== null) f(v); } return o.loc; }
function tex2(w, h, i, f, t, o = {}) {
  const x = gl.createTexture(); gl.activeTexture(gl.TEXTURE15); gl.bindTexture(gl.TEXTURE_2D, x); gl.texImage2D(gl.TEXTURE_2D, 0, i, w, h, 0, f, t, o.data || null);
  const fl = o.near ? gl.NEAREST : gl.LINEAR, wr = o.rep ? gl.REPEAT : gl.CLAMP_TO_EDGE; gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, o.mip ? gl.LINEAR_MIPMAP_LINEAR : fl); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, fl);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wr); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, o.repS ? gl.CLAMP_TO_EDGE : wr); if (o.repS) gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT); return x;
}
function fbo(cols, depth, w, h) { const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); cols.forEach((c, i) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, c, 0)); if (depth) gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depth, 0); if (cols.length) gl.drawBuffers(cols.map((_, i) => gl.COLOR_ATTACHMENT0 + i)); return { f, w, h, t: cols[0] }; }
const bindF = o => { gl.bindFramebuffer(gl.FRAMEBUFFER, o ? o.f : null); gl.viewport(0, 0, o ? o.w : cv.width, o ? o.h : cv.height); };
const quad = () => { gl.bindVertexArray(vaoEmpty); gl.drawArrays(gl.TRIANGLES, 0, 3); };
const pass = (name, target, extra) => { bindF(target); use(name, extra); quad(); };
let ibo, ibN = 0, boxVAO, boxInst, BOX = new Float32Array(20 * 4096), boxN = 0, volBuf, litBuf;
const hdrI = () => [gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT];

function initGL() {
  if (!gl) throw new Error('nogl'); if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) throw new Error('nogl');
  gl.getExtension('OES_texture_float_linear'); const pv = gl.getExtension('WEBGL_provoking_vertex'); if (pv) pv.provokingVertexWEBGL(pv.FIRST_VERTEX_CONVENTION_WEBGL); // Apple graphics otherwise rebuild every index list
  const E = (n, v, f) => prog(n, v, f);
  E('chunk', SH.chunkV, SH.chunkF); E('shad', SH.shadV, SH.shadF); E('box', SH.boxV, SH.boxF); E('boxS', SH.boxSV, SH.boxSF); E('water', SH.waterV, SH.waterF);
  for (const n of ['sky', 'cloud', 'light', 'vol', 'volBlur', 'cblur', 'down', 'up', 'expo', 'comp', 'fxaa']) E(n, SH.quad, SH[n]);
}
function initGL2() {
  for (const k in PR) finishProg(PR[k]);
  // block textures
  const arr = (data, ifmt) => { const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE15); gl.bindTexture(gl.TEXTURE_2D_ARRAY, t); gl.texStorage3D(gl.TEXTURE_2D_ARRAY, Math.log2(TS) + 1, ifmt, TS, TS, LAY.length); for (let l = 0, n = TS * TS * 4; l < LAY.length; l++) gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, l, TS, TS, 1, gl.RGBA, gl.UNSIGNED_BYTE, data.subarray(l * n, l * n + n)); gl.generateMipmap(gl.TEXTURE_2D_ARRAY); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.NEAREST); return t; };
  F.uTex = arr(TEXA, gl.SRGB8_ALPHA8); F.uNrm = arr(TEXN, gl.RGBA8);
  // light + occupancy volumes
  const v3 = (i, f, t) => { const x = gl.createTexture(); gl.activeTexture(gl.TEXTURE15); gl.bindTexture(gl.TEXTURE_3D, x); gl.texStorage3D(gl.TEXTURE_3D, 1, i, W, W, H); for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_3D, p, gl.LINEAR); gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_T, gl.REPEAT); gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE); return x; };
  F.uVol = v3(gl.RGBA4); F.uOcc = v3(gl.R8); F.uTint = tex2(W, W, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, { rep: 1 });
  // tiling noise
  const N = 256, nd = new Uint8Array(N * N * 4), pn = (x, y, c, s) => { const fx = x / N * c, fy = y / N * c, X = floor(fx), Y = floor(fy), g = (i, j) => { const h = th(((X + i) % c + c) % c, ((Y + j) % c + c) % c, s) * 6.2832; return cos(h) * (fx - X - i) + sin(h) * (fy - Y - j); }, u = fade(fx - X), v = fade(fy - Y); return lerp(lerp(g(0, 0), g(1, 0), u), lerp(g(0, 1), g(1, 1), u), v); };
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const k = (y * N + x) * 4; for (let ch = 0; ch < 3; ch++) { let s = 0, a = .62, c = [4, 6, 10][ch]; for (let o = 0; o < 4; o++) { s += pn(x, y, c, 400 + ch * 10 + o) * a; a *= .5; c *= 2; } nd[k + ch] = clamp(.5 + s * .95, 0, 1) * 255; } nd[k + 3] = 255; }
  F.uNoise = tex2(N, N, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, { rep: 1, data: nd });
  // sky lookup
  const [hi, hf, ht] = hdrI(); const st = tex2(256, 128, hi, hf, ht, { repS: 1, mip: 1 }); gl.generateMipmap(gl.TEXTURE_2D); TU.sky = fbo([st], null, 256, 128); F.uSky = st;
  TU.ex = [0, 1].map(() => fbo([tex2(1, 1, hi, hf, ht, { near: 1 })], null, 1, 1)); for (const e of TU.ex) { bindF(e); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); }
  // boxes
  boxVAO = gl.createVertexArray(); gl.bindVertexArray(boxVAO); const v = []; const fc = [[[1, 0, 0], [.5, -.5, .5], [0, 0, -1]], [[-1, 0, 0], [-.5, -.5, -.5], [0, 0, 1]], [[0, 1, 0], [-.5, .5, .5], [1, 0, 0]], [[0, -1, 0], [-.5, -.5, -.5], [1, 0, 0]], [[0, 0, 1], [-.5, -.5, .5], [1, 0, 0]], [[0, 0, -1], [.5, -.5, -.5], [-1, 0, 0]]];
  for (const [n, o, u] of fc) { const w = cross3(n, u); for (const [a, b] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) v.push(o[0] + u[0] * a + w[0] * b, o[1] + u[1] * a + w[1] * b, o[2] + u[2] * a + w[2] * b, ...n, a, 1 - b); }
  const vb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STATIC_DRAW); [[0, 3, 0], [1, 3, 12], [2, 2, 24]].forEach(([l, n, o]) => { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, n, gl.FLOAT, false, 32, o); });
  boxInst = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, boxInst); gl.bufferData(gl.ARRAY_BUFFER, BOX.byteLength, gl.DYNAMIC_DRAW); for (let i = 0; i < 5; i++) { gl.enableVertexAttribArray(3 + i); gl.vertexAttribPointer(3 + i, 4, gl.FLOAT, false, 80, i * 16); gl.vertexAttribDivisor(3 + i, 1); }
  gl.bindVertexArray(null); ibo = gl.createBuffer(); growIndex(60000);
}
function growIndex(q) { ibN = q; const a = new Uint32Array(q * 6); for (let i = 0; i < q; i++) { const v = i * 4, k = i * 6; a[k] = v; a[k + 1] = v + 1; a[k + 2] = v + 2; a[k + 3] = v; a[k + 4] = v + 2; a[k + 5] = v + 3; } gl.bindVertexArray(null); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, a, gl.STATIC_DRAW); }
function newVBO() { const vao = gl.createVertexArray(), b = gl.createBuffer(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.SHORT, false, 12, 0); gl.enableVertexAttribArray(1); gl.vertexAttribIPointer(1, 2, gl.UNSIGNED_BYTE, 12, 6); gl.enableVertexAttribArray(2); gl.vertexAttribIPointer(2, 4, gl.UNSIGNED_BYTE, 12, 8); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo); gl.bindVertexArray(null); return { vao, b }; }
function uploadMesh(s) {
  let n = 0; s.rng = []; for (const b of BUF) { s.rng.push(n, n + b.n); n += b.n; } if (!gl) return; if (n / 4 > ibN) growIndex(ceilPow(n / 4)); if (!s.mesh) s.mesh = newVBO();
  gl.bindBuffer(gl.ARRAY_BUFFER, s.mesh.b); gl.bufferData(gl.ARRAY_BUFFER, n * 12, gl.STATIC_DRAW); BUF.forEach((b, i) => { if (b.n) gl.bufferSubData(gl.ARRAY_BUFFER, s.rng[i * 2] * 12, b.c, 0, b.n * 12); }); if (s.st === 2) shadowStale = 1; // an edit: near shadows must follow at once
}
function uploadWater(s) { s.wn = WBUF.n; if (!gl || (!s.wn && !s.wm)) return; if (s.wn / 4 > ibN) growIndex(ceilPow(s.wn / 4)); if (!s.wm) s.wm = newVBO(); gl.bindBuffer(gl.ARRAY_BUFFER, s.wm.b); gl.bufferData(gl.ARRAY_BUFFER, WBUF.c.subarray(0, s.wn * 12), gl.DYNAMIC_DRAW); }
const ceilPow = n => { let p = 1024; while (p < n) p *= 2; return p; };
function freeMesh(s) { gl.deleteVertexArray(s.mesh.vao); gl.deleteBuffer(s.mesh.b); s.mesh = null; if (s.wm) { gl.deleteVertexArray(s.wm.vao); gl.deleteBuffer(s.wm.b); s.wm = null; s.wn = 0; } }
function uploadVolumes(limit) {
  let n = 0; gl.activeTexture(gl.TEXTURE15);
  for (const s of slots) {
    if (!s.light || !s.st) continue; if (n++ > limit) break; s.light = false; const x = (s.i % SL) * 16, z = floor(s.i / SL) * 16;
    gl.bindTexture(gl.TEXTURE_3D, F.uVol); litBuf = litBuf || new Uint16Array(256 * H); for (let y = 0, k = 0; y < H; y++) for (let c = 0; c < 16; c++, k += 16) { const o = x + (z + c) * W + y * WW; for (let a = 0; a < 16; a++) litBuf[k + a] = lit[o + a]; } // only this column is handed over: Safari would otherwise copy the whole 47 MB of light for every one
    gl.texSubImage3D(gl.TEXTURE_3D, 0, x, z, 0, 16, 16, H, gl.RGBA, gl.UNSIGNED_SHORT_4_4_4_4, litBuf);
    if (s.occ) { s.occ = false; volBuf = volBuf || new Uint8Array(256 * H); for (let y = 0, k = 0; y < H; y++) for (let c = 0; c < 16; c++) { const o = x + (z + c) * W + y * WW; for (let a = 0; a < 16; a++) { const b = blk[o + a]; volBuf[k++] = OPQ[b] && !EMIT[b] ? 0 : 255; } } gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.bindTexture(gl.TEXTURE_3D, F.uOcc); gl.texSubImage3D(gl.TEXTURE_3D, 0, x, z, 0, 16, 16, H, gl.RED, gl.UNSIGNED_BYTE, volBuf); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); }
    if (s.tint) { s.tint = false; const t = new Uint8Array(1024); for (let c = 0; c < 16; c++) t.set(tintMap.subarray((x + (z + c) * W) * 4, (x + 16 + (z + c) * W) * 4), c * 64); gl.bindTexture(gl.TEXTURE_2D, F.uTint); gl.texSubImage2D(gl.TEXTURE_2D, 0, x, z, 16, 16, gl.RGBA, gl.UNSIGNED_BYTE, t); }
  }
}
let old = [];
function resize(force) {
  const dpr = min(window.devicePixelRatio || 1, 2), w = max(2, round(cv.clientWidth * dpr)), h = max(2, round(cv.clientHeight * dpr)); let k = resScale * min(1, sqrt(q_.px / (w * h))); const rw = max(2, round(w * k)), rh = max(2, round(h * k));
  if (cv.width !== rw || cv.height !== rh) { cv.width = rw; cv.height = rh; } if (!force && rw === RW && rh === RH) return; RW = rw; RH = rh;
  for (const x of old) x.f ? (gl.deleteFramebuffer(x.f)) : gl.deleteTexture(x); old = []; const K = t => (old.push(t), t), [hi, hf, ht] = hdrI();
  const u8 = () => K(tex2(rw, rh, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, { near: 1 })), hdr = (a, b) => K(tex2(a, b, hi, hf, ht)), dep = () => K(tex2(rw, rh, gl.DEPTH_COMPONENT24, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, { near: 1 }));
  F.g0 = u8(); F.g1 = u8(); F.g2 = u8(); TU.dA = dep(); TU.dB = dep(); TU.g = K(fbo([F.g0, F.g1, F.g2], TU.dA, rw, rh)); TU.dBf = K(fbo([], TU.dB, rw, rh));
  TU.hA = hdr(rw, rh); TU.hB = hdr(rw, rh); TU.l = K(fbo([TU.hA], null, rw, rh)); TU.lb = K(fbo([TU.hB], null, rw, rh)); TU.w = K(fbo([TU.hA], TU.dA, rw, rh));
  const vw = max(1, ceil(rw / q_.volDiv)), vh = max(1, ceil(rh / q_.volDiv)); TU.v0 = K(fbo([hdr(vw, vh)], null, vw, vh)); TU.v1 = K(fbo([hdr(vw, vh)], null, vw, vh)); const cw = ceil(rw / 4), ch = ceil(rh / 4); TU.c = K(fbo([hdr(cw, ch)], null, cw, ch)); TU.c2 = K(fbo([hdr(cw, ch)], null, cw, ch));
  TU.b = []; let a = rw, b = rh; for (let i = 0; i < 7 && min(a, b) > 8; i++) { a = ceil(a / 2); b = ceil(b / 2); TU.b.push(K(fbo([hdr(a, b)], null, a, b))); } TU.ldr = K(fbo([K(tex2(rw, rh, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE))], null, rw, rh)); TU.reset = true;
}
const ceil = Math.ceil;
let smTex, smF = [], smS1, smS2, shadowStale = 3, smFrame = 0;
function setQuality(n) {
  quality = n; q_ = QUAL[n]; applyView(); if (!gl) return; const s = q_.sm;
  if (smTex) { gl.deleteTexture(smTex); smF.forEach(f => gl.deleteFramebuffer(f.f)); } smTex = gl.createTexture(); gl.activeTexture(gl.TEXTURE15); gl.bindTexture(gl.TEXTURE_2D_ARRAY, smTex); gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.DEPTH_COMPONENT24, s, s, 3);
  smF = [0, 1, 2].map(i => { const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, smTex, 0, i); gl.drawBuffers([gl.NONE]); gl.clear(gl.DEPTH_BUFFER_BIT); return { f, w: s, h: s }; });
  if (!smS1) { const mk = c => { const m = gl.createSampler(); for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.samplerParameteri(m, p, c ? gl.LINEAR : gl.NEAREST); for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.samplerParameteri(m, p, gl.CLAMP_TO_EDGE); if (c) { gl.samplerParameteri(m, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE); gl.samplerParameteri(m, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL); } return m; }; smS1 = mk(1); smS2 = mk(0); }
  F.uShadow = { t: smTex, s: smS1 }; F.uShadowRaw = { t: smTex, s: smS2 }; F.uSMR = s; F.uSoft = q_.soft; F.uSMW = [34, 100, 330]; smM.fill(null); smCam.fill(null); smFrame = 0;
  const an = gl.getExtension('EXT_texture_filter_anisotropic'); if (an) for (const t of [F.uTex, F.uNrm]) { gl.activeTexture(gl.TEXTURE15); gl.bindTexture(gl.TEXTURE_2D_ARRAY, t); gl.texParameterf(gl.TEXTURE_2D_ARRAY, an.TEXTURE_MAX_ANISOTROPY_EXT, min(q_.aniso, gl.getParameter(an.MAX_TEXTURE_MAX_ANISOTROPY_EXT))); }
  resize(true);
}
// queue one box: m = 3×4 row-major transform relative to camera
function box(m, col, em = 0, side = -1, topL = side, tint = 0, cut = 0) { if (boxN >= 4096) return; BOX.set(m, boxN * 20); BOX.set([col[0], col[1], col[2], em, side, topL, tint, cut], boxN * 20 + 12); boxN++; }

const smCam = [null, null, null], smM = [null, null, null], smAt = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
function fitCascade(i, L) {
  const w = F.uSMW[i], tx = w / q_.sm, up = abs(L[1]) > .97 ? [1, 0, 0] : [0, 1, 0], r = norm3(cross3(up, L)), u = cross3(L, r); const fw = G.fwd, push = w * [.3, .3, .2][i]; const c = [G.cam[0] + fw[0] * push, G.cam[1] + fw[1] * push * .5, G.cam[2] + fw[2] * push];
  const a = Math.round(dot3(c, r) / tx) * tx, b = Math.round(dot3(c, u) / tx) * tx, z = dot3(c, L); const o = [r[0] * a + u[0] * b + L[0] * z, r[1] * a + u[1] * b + L[1] * z, r[2] * a + u[2] * b + L[2] * z]; smAt[i] = o; smM[i] = { r, u, L, w };
}
function cascadeMat(i) { // cascade matrix for camera-relative positions; depth spans 400 blocks
  const { r, u, L, w } = smM[i], o = smAt[i], d = [G.cam[0] - o[0], G.cam[1] - o[1], G.cam[2] - o[2]], s = 2 / w, z = -2 / 400;
  return new Float32Array([r[0] * s, u[0] * s, L[0] * z, 0, r[1] * s, u[1] * s, L[1] * z, 0, r[2] * s, u[2] * s, L[2] * z, 0, dot3(d, r) * s, dot3(d, u) * s, dot3(d, L) * z, 1]);
}
function drawWater(list, loc, cam) { for (const s of list) if (s.wn) { gl.uniform3f(loc.uOff, s.cx * 16 - cam[0], -cam[1], s.cz * 16 - cam[2]); gl.bindVertexArray(s.wm.vao); gl.drawElements(gl.TRIANGLES, s.wn / 4 * 6, gl.UNSIGNED_INT, 0); } }
function drawChunks(list, loc, range, cam) { for (const s of list) { const a = s.rng[range * 2], b = s.rng[range * 2 + 1]; if (b <= a) continue; gl.uniform3f(loc.uOff, s.cx * 16 - cam[0], -cam[1], s.cz * 16 - cam[2]); gl.bindVertexArray(s.mesh.vao); gl.drawElements(gl.TRIANGLES, (b - a) / 4 * 6, gl.UNSIGNED_INT, a / 4 * 24); } }

const DETAIL = 74, stat = { tris: 0, chunks: 0 };
function render(g, dt) {
  G = g; resize(); uploadVolumes(g.snap ? 999 : 48); const cam = g.cam, all = slots.filter(s => s.mesh && s.st === 2);
  // camera
  const proj = M4.persp(g.fov, RW / RH, .05, 1700), vw = M4.view(g.right, g.up, g.fwd.map(v => -v)), VP = M4.mul(proj, vw); F.uVP = VP; F.uIVP = M4.inv(VP); F.uDeep = inDeep(cam[2]) ? 1 : 0; F.uAirL = AIRN[0]; F.uAirH = AIRN[1]; F.uCam = F.uDeep ? [cam[0], cam[1], cam[2] - DEEPZ] : cam; F.uRes = [RW, RH]; F.uTime = g.t % 3600; F.uDist = ringOrder.R * 16;
  F.uSunDir = g.sun; F.uKeyDir = g.key; F.uKeyCol = F.uDeep ? [0, 0, 0] : g.keyCol; F.uNight = g.night; F.uDay = g.day; F.uUnder = g.under ? 1 : 0; F.uRain = F.uDeep ? 0 : WX.v; F.uWet = WX.wet; F.uEye = WX.eye; F.uFall = [WX.rain, WX.snow]; F.uWave = calm ? 0 : 1; F.uMist = g.mist;
  // frustum planes (camera relative)
  const pl = []; for (const [c, s] of [[0, 1], [0, -1], [1, 1], [1, -1], [2, 1]]) pl.push([VP[3] + s * VP[c], VP[7] + s * VP[4 + c], VP[11] + s * VP[8 + c], VP[15] + s * VP[12 + c]]);
  g.shut = F.uDeep && smM[0] || !RE.sky && smM[0] && !g.snap && cam[1] < H; const near_ = all.filter(s => { if (!s.see && !g.snap) return false; const x0 = s.cx * 16 - cam[0] - 1, z0 = s.cz * 16 - cam[2] - 1, y0 = -cam[1], x1 = x0 + 18, z1 = z0 + 18, y1 = s.top + 2 - cam[1]; for (const p of pl) if (p[0] * (p[0] > 0 ? x1 : x0) + p[1] * (p[1] > 0 ? y1 : y0) + p[2] * (p[2] > 0 ? z1 : z0) + p[3] < 0) return false; s.d = hypot(x0 + 9, z0 + 9); return s.d < F.uDist + 24; }).sort((a, b) => a.d - b.d);
  const vis = RE.outside && !g.snap ? hideBehind(near_, cam) : near_, deep = vis, near = vis.filter(s => s.d < DETAIL), seen_ = 0; stat.hid = all.length - vis.length;
  stat.chunks = vis.length; stat.tris = vis.reduce((n, s) => n + (s.rng[3] + (s.d < DETAIL ? s.rng[5] - s.rng[4] : 0) + s.rng[7] - s.rng[6] + s.rng[9] - s.rng[8] + s.wn) / 2, 0);
  gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LESS); gl.depthMask(true);
  gl.bindBuffer(gl.ARRAY_BUFFER, boxInst); if (boxN) gl.bufferSubData(gl.ARRAY_BUFFER, 0, BOX, 0, boxN * 20);
  const boxes = () => { if (boxN) { gl.bindVertexArray(boxVAO); gl.drawArraysInstanced(gl.TRIANGLES, 0, 36, boxN); } };
  // 1 · shadow cascades (the far ones refresh in turns)
  smFrame++;
  for (let i = 0; i < (g.shut ? 0 : 3); i++) {
    const mv = smCam[i] ? hypot(cam[0] - smCam[i][0], cam[1] - smCam[i][1], cam[2] - smCam[i][2]) : 99, tn_ = smCam[i] ? g.fwd[0] * smCam[i][3] + g.fwd[2] * smCam[i][4] : -1;
    const due = !smM[i] || smFrame - smCam[i][5] >= [2, 9, 34][i] * (lean ? 2 : 1) || (i < 2 && shadowStale) || mv > [1.2, 4, 14][i] || (tn_ < .8 && smFrame - smCam[i][5] > [0, 1, 4][i]); // far shadows are kept until they would visibly drift
    if (!due) continue; smCam[i] = [...cam, g.fwd[0], g.fwd[2], smFrame]; fitCascade(i, g.key); const M = cascadeMat(i), w = F.uSMW[i] / 2; bindF(smF[i]); gl.clear(gl.DEPTH_BUFFER_BIT);
    const { r, u } = smM[i], o = smAt[i]; const L = all.filter(s => { const c = [s.cx * 16 + 8 - o[0], s.top / 2 - o[1], s.cz * 16 + 8 - o[2]], hy = s.top / 2; return abs(dot3(c, r)) < w + 8 * (abs(r[0]) + abs(r[2])) + hy * abs(r[1]) && abs(dot3(c, u)) < w + 8 * (abs(u[0]) + abs(u[2])) + hy * abs(u[1]); });
    gl.enable(gl.CULL_FACE); let loc = use('shad', { uLVP: M, uCut: 0 }); drawChunks(L, loc, 0, cam); gl.disable(gl.CULL_FACE); gl.uniform1i(loc.uCut, 1); drawChunks(L, loc, 1, cam); if (!i) drawChunks(L, loc, 2, cam); if (i < 2 && boxN) { use('boxS', { uLVP: M }); boxes(); }
  } shadowStale = 0;
  const sm = new Float32Array(48); for (let i = 0; i < 3; i++) sm.set(cascadeMat(i), i * 16); F.uSM = sm;
  // 2 · geometry buffer
  bindF(TU.g); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.enable(gl.CULL_FACE); let loc = use('chunk', { uCut: 0 }); drawChunks(vis, loc, 0, cam); drawChunks(deep, loc, 3, cam); loc = use('chunk', { uCut: 0 }); gl.disable(gl.CULL_FACE); gl.uniform1i(loc.uCut, 1); drawChunks(vis, loc, 1, cam); drawChunks(near, loc, 2, cam); if (boxN) { use('box'); boxes(); }
  gl.disable(gl.DEPTH_TEST);
  // 3 · sky, clouds, lighting
  if ((smFrame % 4 === 1 && !g.shut) || TU.reset) { pass('sky', TU.sky); gl.activeTexture(gl.TEXTURE15); gl.bindTexture(gl.TEXTURE_2D, F.uSky); gl.generateMipmap(gl.TEXTURE_2D); }
  F.uDepth = TU.dA; F.uGust = g.gust || 0; F.uVoid = g.void || 0; if (!g.shut) { pass('cloud', TU.c, { uSteps: q_.cloud }); pass('cblur', TU.c2, { uIn: TU.c.t }); } F.uCloud = TU.c2.t;
  const lp = new Float32Array(40), lc = new Float32Array(30), ls = g.lights.slice(0, q_.lights); ls.forEach((l, i) => { lp.set([l.x - cam[0], l.y - cam[1], l.z - cam[2], l.r], i * 4); lc.set(l.c, i * 3); }); F.uLP = lp; F.uLC = lc; F.uLN = ls.length; F.uTrace = q_.trace; F.uBase = .8;
  pass('light', TU.l);
  // 4 · water and glass read a copy of the lit scene
  const wet = vis.filter(s => (s.wn && (s.wB & s.see || g.snap)) || s.rng[9] > s.rng[8]).reverse();
  for (const R of [0, 1]) { if (!wet.some(s => R ? s.rng[9] > s.rng[8] : s.wn)) continue; gl.bindFramebuffer(gl.READ_FRAMEBUFFER, TU.l.f); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, TU.lb.f); gl.blitFramebuffer(0, 0, RW, RH, 0, 0, RW, RH, gl.COLOR_BUFFER_BIT, gl.NEAREST); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, TU.g.f); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, TU.dBf.f); gl.blitFramebuffer(0, 0, RW, RH, 0, 0, RW, RH, gl.DEPTH_BUFFER_BIT, gl.NEAREST); bindF(TU.w); gl.enable(gl.DEPTH_TEST); loc = use('water', { uHdr: TU.hB, uDepth: TU.dB, uSSR: q_.ssr }); R ? drawChunks(wet, loc, 4, cam) : drawWater(wet, loc, cam); gl.disable(gl.DEPTH_TEST); }
  // 5 · air, bloom, exposure, tone
  F.uDepth = TU.dA; pass('vol', TU.v0, { uSteps: lean ? round(q_.vol * .6) : q_.vol }); pass('volBlur', TU.v1, { uIn: TU.v0.t }); F.uVolT = TU.v1.t;
  let src = TU.hA; TU.b.forEach((b, i) => { pass('down', b, { uIn: src, uFirst: i ? 0 : 1 }); src = b.t; });
  const e = TU.ex; pass('expo', e[1], { uIn: TU.b[min(3, TU.b.length - 1)].t, uPrev: e[0].t, uDt: TU.reset || g.snap ? -1 : dt }); e.reverse(); TU.reset = false; g.snap = false;
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.blendColor(0, 0, 0, .8); gl.blendFunc(gl.CONSTANT_ALPHA, gl.ONE_MINUS_CONSTANT_ALPHA); for (let i = TU.b.length - 1; i > 0; i--) { gl.blendColor(0, 0, 0, .62); pass('up', TU.b[i - 1], { uIn: TU.b[i].t }); } gl.disable(gl.BLEND);
  pass('comp', TU.ldr, { uHdr: TU.hA, uBloom: TU.b[0].t, uExp: e[0].t, uHurt: g.hurt, uFlash: g.flash, uGain: g.gain }); pass('fxaa', null, { uIn: TU.ldr.t }); boxN = 0;
}
