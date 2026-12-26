// ───────── what can be seen: the world is cut into 16-block rooms, and sight is followed from room to room through open air ─────────
// Rooms it never reaches are not drawn, and the unlit parts of them are not even built.
const NBD = H >> 4, visP = new Uint8Array(P2 * (H + 2)), stk = new Int32Array(4100), OPPO = [1, 0, 3, 2, 5, 4], bandO = new Uint8Array(H + 4);
function connOf(s) { // for each room: which of its six sides lead to which
  const C = new Uint8Array(NBD * 6); let skyB = 0, lo = H; for (let z = 0; z < 16; z++) for (let x = 0; x < 16; x++) { let y = s.top, p = 1 + x + (z + 1) * PADW; while (y > 0 && !OPQ[pad[p + (y + 1) * P2]]) y--; if (y < lo) lo = y; } s.lo = lo; s.ring = true; for (let y = lo & ~15; y <= lo && s.ring; y++) for (let k = 0; k < 16; k++) { const p = (y + 1) * P2; if (!OPQ[pad[p + 1 + k + PADW]] || !OPQ[pad[p + 1 + k + 16 * PADW]] || !OPQ[pad[p + 1 + (k + 1) * PADW]] || !OPQ[pad[p + 16 + (k + 1) * PADW]]) { s.ring = false; break; } } // is the rim solid just under the lowest ground?
  for (let b = 0; b < NBD; b++) {
    const y0 = b * 16; if (y0 > s.top) { C.fill(63, b * 6, b * 6 + 6); skyB |= 1 << b; continue; } let n = 0, lit_ = false; const y1 = min(y0 + 16, s.top + 1);
    for (let y = y0; y < y1; y++) for (let z = 0; z < 16; z++) { let p = 1 + (z + 1) * PADW + (y + 1) * P2; for (let x = 0; x < 16; x++, p++) { const o = OPQ[pad[p]]; visP[p] = o; n += o; if (!o && sky[p]) lit_ = true; } }
    if (y1 < y0 + 16) lit_ = true; if (lit_) skyB |= 1 << b; if (n === 0) { C.fill(63, b * 6, b * 6 + 6); continue; } if (n === 4096) continue;
    if (y1 < y0 + 16) { C.fill(63, b * 6, b * 6 + 6); continue; } // the open air above the ground joins everything
    for (let y = y0; y < y1; y++) for (let z = 0; z < 16; z++) for (let x = 0; x < 16; x++) { const p0 = 1 + x + (z + 1) * PADW + (y + 1) * P2; if (visP[p0]) continue; let m = 0, q = 1; stk[0] = x | z << 4 | (y - y0) << 8; visP[p0] = 1; while (q) { const v = stk[--q], a = v & 15, c = v >> 4 & 15, e = v >> 8, p = 1 + a + (c + 1) * PADW + (e + y0 + 1) * P2; if (a === 15) m |= 1; else if (!visP[p + 1]) { visP[p + 1] = 1; stk[q++] = v + 1; } if (a === 0) m |= 2; else if (!visP[p - 1]) { visP[p - 1] = 1; stk[q++] = v - 1; } if (e === 15) m |= 4; else if (!visP[p + P2]) { visP[p + P2] = 1; stk[q++] = v + 256; } if (e === 0) m |= 8; else if (!visP[p - P2]) { visP[p - P2] = 1; stk[q++] = v - 256; } if (c === 15) m |= 16; else if (!visP[p + PADW]) { visP[p + PADW] = 1; stk[q++] = v + 16; } if (c === 0) m |= 32; else if (!visP[p - PADW]) { visP[p - PADW] = 1; stk[q++] = v - 16; } } if (m) for (let f = 0; f < 6; f++) if (m >> f & 1) C[b * 6 + f] |= m; }
  }
  const old = s.conn; let same = !!old; if (old) for (let i = 0; i < C.length; i++) if (old[i] !== C[i]) { same = false; break; } s.conn = C; s.skyB = skyB; if (!same) RE.stale = true; return !same;
}
const RE = { stale: true, key: '', sky: true, outside: true }, rQ = new Int32Array(60000), rV = new Uint8Array(27 * 27 * NBD), rD = new Uint8Array(27 * 27 * NBD * 6); // sight never doubles back: a path that has gone east cannot also go west
function camExit(x, y, z) { // the sides of the room you stand in that you can actually look out through
  if (y < 0 || y >= H || !ready(x >> 4, z >> 4) || OPQ[getB(x, y, z)]) return 63; const X = x & ~15, Y = y & ~15, Z = z & ~15, base = idx(X, Y, Z); let m = 0, q = 1; const seen = new Uint8Array(4096), i0 = (x & 15) | (z & 15) << 4 | (y & 15) << 8; stk[0] = i0; seen[i0] = 1;
  while (q) { const v = stk[--q], a = v & 15, c = v >> 4 & 15, e = v >> 8, go = (o, d) => { if (!seen[v + o]) { seen[v + o] = 1; if (!OPQ[blk[base + (v + o & 15) + (v + o >> 4 & 15) * W + (v + o >> 8) * WW]]) stk[q++] = v + o; } }; a === 15 ? m |= 1 : go(1); a === 0 ? m |= 2 : go(-1); e === 15 ? m |= 4 : go(256); e === 0 ? m |= 8 : go(-256); c === 15 ? m |= 16 : go(16); c === 0 ? m |= 32 : go(-16); } return m;
}
function reachNow() {
  const x = floor(g.cam[0]), y = floor(g.cam[1]), z = floor(g.cam[2]), cx = x >> 4, cz = z >> 4, R = min(12, (ringOrder.R || 6) + 1), D = 27, cb_ = clamp(y >> 4, 0, NBD - 1); for (const s of slots) { s.see = RE.all ? 1023 : 0; s.thru = 0; } rV.fill(0); RE.stale = false; RE.sky = false; RE.n = 0; let h = 0, t = 0;
  const visit = (i, j, b, f, went) => { if (max(abs(i), abs(j)) > R) return; const k = i + 13 + (j + 13) * D + b * D * D; const q = k * 6 + f; if (rV[k] >> f & 1 && (rD[q] & ~went) === 0) return; const s = slotAt(cx + i, cz + j); if (!s.conn || s.st !== 2 || s.cx !== cx + i || s.cz !== cz + j) { if (!b || b > 3) RE.sky = true; return; } if (!(s.see >> b & 1)) { s.see |= 1 << b; RE.n++; } if (!s.conn[b * 6 + f]) return; s.thru |= 1 << b; went &= rV[k] >> f & 1 ? rD[q] : 63; rD[q] = went; if (!rV[k] && s.skyB >> b & 1) RE.sky = true; rV[k] |= 1 << f; if (t < 59990) { rQ[t++] = k; rQ[t++] = s.conn[b * 6 + f] & ~(1 << f) | went << 6; } };
  const s0 = slotAt(cx, cz); if (s0.cx === cx && s0.cz === cz && y >= 0) { s0.see |= 1 << cb_; if (!s0.conn || s0.skyB >> cb_ & 1) RE.sky = true; } rV[13 + 13 * D + cb_ * D * D] = 0; rQ[t++] = 13 + 13 * D + cb_ * D * D; rQ[t++] = y >= H ? 63 : camExit(x, y, z); let went = 0;
  while (h < t) { const k = rQ[h++], v = rQ[h++], m = v & 63, b = k / (D * D) | 0, r = k - b * D * D, j = (r / D | 0) - 13, i = r % D - 13; went = v >> 6; for (let f = 0; f < 6; f++) if (m >> f & 1 && !(went >> OPPO[f] & 1)) { const B_ = b + DY[f]; if (B_ < 0 || B_ >= NBD) continue; visit(i + DX[f], j + DZ[f], B_, OPPO[f], went | 1 << f); } }
}
const wantDeep = s => { if (RE.all) return s.deepHas || 0; const d = hypot(s.cx * 16 + 8 - g.cam[0], s.cz * 16 + 8 - g.cam[2]); return d > ringOrder.R * 15.4 + 12 ? 0 : s.see & (s.deepHas || 0); };
function tendSight(px, pz) { // build what has come into view, throw away what has long been out of it
  const c = g.cam, k = floor(c[0] / 16) + ',' + floor(c[1] / 16) + ',' + floor(c[2] / 16); RE.outside = (getL(...c.map(floor)) & 15) > 12; if (k !== RE.key) { RE.key = k; RE.stale = true; } if (RE.stale || frameN % 45 === 0) reachNow(); let old = null;
  const todo = [], t0 = performance.now(), dark = (getL(...c.map(floor)) & 15) < 3;
  for (const s of slots) { if (s.st !== 2 || !s.mesh) continue; const w = wantDeep(s); if (w & ~s.deep) { s.far = hypot(s.cx * 16 + 8 - px, s.cz * 16 + 8 - pz); todo.push(s); } if (s.deep & ~w) { if (!s.idle) s.idle = g.t; else if (g.t - s.idle > 14 && (!old || s.idle < old.idle)) old = s; } else s.idle = 0; }
  todo.sort((a, b) => a.far - b.far); let n = 0; for (const s of todo) { if (s.far > 20 && (performance.now() - t0 > (RE.outside ? 2 : 9))) break; s.deep |= wantDeep(s); meshChunk(s); n++; } // underground the walls ahead matter most, so they are built at once, nearest first
  if (!n && old && frameN % 12 === 0) { old.deep = wantDeep(old); old.idle = 0; meshChunk(old); }
  g.void = inDeep(c[2]) ? 0 : dark && todo.length > n ? 1 : c[1] < column(floor(c[0]), floor(c[2])).h - 4 ? (dark ? .6 : .5) : 0; // whatever is not built yet is darkness, never sky
}
// land hidden behind nearer hills is skipped too: a ring of angles remembers how high the ground already reaches
const HZ = new Float32Array(256);
function hideBehind(list, cam) {
  if (RE.all) return list; HZ.fill(-9); const K = 256 / (2 * PI); return list.filter(s => { const x = s.cx * 16 + 8 - cam[0], z = s.cz * 16 + 8 - cam[2], d = s.d; if (d < 20) return true; const a = Math.atan2(z, x) + 2 * PI, o = Math.asin(min(1, 11.6 / d)), top = s.top + 3 - cam[1], sl = top > 0 ? top / (d - 11.6) : top / (d + 11.6); let show = false; for (let i = floor((a - o) * K), e = floor((a + o) * K); i <= e; i++) if (HZ[i & 255] < sl) { show = true; break; }
    const q = Math.asin(min(1, 6 / d)), low = !s.ring || s.thru & (1 << (s.lo >> 4)) - 1 ? -9 : (s.lo - 1 - cam[1]) / d; /* a hill with a passage your sight can enter hides nothing */ for (let i = ceil((a - q) * K), e = floor((a + q) * K) - 1; i <= e; i++) if (HZ[i & 255] < low) HZ[i & 255] = low; return show; });
}
