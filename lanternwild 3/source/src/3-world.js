// ───────── world: a wrapped 384×160×384 window that slides with the player ─────────
const W = 384, H = 160, SL = 24, WW = W * W, SEA = 38;
const blk = new Uint8Array(WW * H), lit = new Uint16Array(WW * H), tintMap = new Uint8Array(WW * 4);
const slots = Array.from({ length: SL * SL }, (_, i) => ({ i, cx: 1e9, cz: 1e9, st: 0, light: false, occ: false, tint: false, dirty: false, mesh: null, top: 0, bot: 0, lamps: [] }));
const mw = v => { v %= W; return v < 0 ? v + W : v; }, ms = v => { v %= SL; return v < 0 ? v + SL : v; };
const slotAt = (cx, cz) => slots[ms(cx) + ms(cz) * SL];
const ready = (cx, cz) => { const s = slotAt(cx, cz); return s.st > 0 && s.cx === cx && s.cz === cz; };
const idx = (x, y, z) => mw(x) + mw(z) * W + y * WW;
function getB(x, y, z) { if (y < 0) return B.floor; if (y >= H) return 0; if (!ready(x >> 4, z >> 4)) return B.floor; return blk[idx(x, y, z)]; }
function getL(x, y, z) { if (y >= H) return 15; if (y < 0 || !ready(x >> 4, z >> 4)) return 0; return lit[idx(x, y, z)]; }
const edits = new Map(); // chunk key → Map(local index → block)
const ckey = (cx, cz) => cx + ',' + cz;

// ── terrain shape ──
// Worlds saved before the ranges existed keep their old land around everything the player touched; mountains rise only beyond it.
// Each kind of new land has its own list of places it must leave alone: K1 guards against mountains, K2 against the ocean, newer biomes and mines.
const guard = () => { let pts = []; const c = new Map(); const at = (gx, gz) => { const key = gx * 65536 + gz; let v = c.get(key); if (v === undefined) { let d = 1e9; for (const k of pts) d = min(d, hypot(k[0] - gx * 32, k[1] - gz * 32)); v = sstep(200, 460, d); if (c.size > 60000) c.clear(); c.set(key, v); } return v; };
  return { get pts() { return pts; }, set(p) { pts = p; c.clear(); structure.m.clear(); placeC.clear(); }, w(x, z) { if (!pts.length) return 1; const a = x / 32, b = z / 32, i = floor(a), j = floor(b); return lerp(lerp(at(i, j), at(i + 1, j), a - i), lerp(at(i, j + 1), at(i + 1, j + 1), a - i), b - j); } }; };
const K1 = guard(), K2 = guard(), KN = guard(), KM = guard(); // KM: lava pools and the four deeper ores
// KN guards against the third wave: chosen biomes, towns, falls
// ── how a world is mixed. Every biome is 0 none, 1 rare, 2 normal or 3 often ──
const BIOMES = ['Meadow', 'Amber grove', 'Pine highland', 'Duskwood', 'Rose dunes', 'Glimmer marsh', 'Blossom vale', 'Cinder waste', 'Aurora tundra', 0, 'Painted canyon', 'Greatfern jungle', 'Cap hollow', 'Parasol savanna', 'Pillar peaks', 'Heather moor', 'Salt mirror', 'Cane terraces', 'Fossil steppe', 'Hexstone heights', 'Cascade range', 'Volcanic range', 'Ribbon fields', 'Rowan weald', 'Palm lagoon', 'Crystal barrens'], NBIO = 26, GENW = [0, .28, 1, 4.5];
const BIOTXT = ['Green hills, elms and flowers', 'Golden autumn trees and ambernuts', 'Cold hills of silver pines', 'Dark woods with glowing pods', 'Pink desert with spire plants', 'Shallow swamp, reeds and hanging moss', 'Pink blossom trees', 'Ash, charred trees and lava', 'Snow and ice under northern lights', 'The deep sea', 'Striped red cliffs', 'Tall dense jungle', 'Giant mushrooms', 'Grassland with flat-topped trees', 'Thin stone towers', 'Purple heather and standing stones', 'Flat white salt with thin water', 'Stepped pools and cane groves', 'Dry grass and giant bones', 'Six-sided stone steps', 'Tall mountains full of waterfalls and pools', 'Volcanoes, craters and lava falls', 'Stripes of flowers, few trees', 'Red and gold forest', 'Warm shallows, sand and palms', 'Purple crystal towers'], LANDTXT = { sea: ['Oceans', 'Deep water between the lands'], peaks: ['Mountain ranges', 'Long chains of high peaks'], towns: ['Towns', 'Villagers who buy and sell'] };
const newGen = () => ({ b: BIOMES.map(n => n ? 2 : 0), sea: 2, peaks: 2, towns: 2 }); let gen = newGen(), genT = null;
const setGen = q => { gen = { ...newGen(), ...q, b: newGen().b.map((v, i) => q && q.b && q.b[i] !== undefined ? q.b[i] : v) }; genT = gen.b.map((v, i) => i < genN ? GENW[v] : 0); if (!genT.some(v => v)) genT[0] = 1; genT.sum = genT.reduce((a, b) => a + b, 0); siteM.clear(); siteQ.k = null; structure.m.clear(); placeC.clear(); };
const ZS = 300, siteM = new Map(), siteQ = { k: null, l: [] }, BW = new Float32Array(NBIO), pins = new Map(); let genN = NBIO; // the land is divided into wandering patches, one biome each
function siteAt(i, j) { const k = i * 65536 + j; let q = siteM.get(k); if (!q) { if (!genT) setGen(gen); let r = hash(i, 401, j) * genT.sum, b = 0; if (pins.has(k)) b = pins.get(k); else for (let n = 0; n < NBIO; n++) { if (!genT[n]) continue; b = n; if ((r -= genT[n]) < 0) break; } if (siteM.size > 9000) siteM.clear(); siteM.set(k, q = { x: (i + .14 + hash(i, 402, j) * .72) * ZS, z: (j + .14 + hash(i, 403, j) * .72) * ZS, b, d: 0 }); } return q; }
function zone(x, z, d) { // fills BW with how much each biome counts here, returns the strongest
  const X = x + d * 80 + n2(x / 85 + 5, z / 85) * 34, Z = z + n2(x / 85, z / 85 - 31) * 34 + n2(x / 17, z / 17) * 5, i = floor(X / ZS), j = floor(Z / ZS), k = i * 65536 + j; if (siteQ.k !== k) { siteQ.k = k; siteQ.l = []; for (let b = -1; b < 2; b++) for (let a = -1; a < 2; a++) siteQ.l.push(siteAt(i + a, j + b)); }
  let m = 1e9, best = 0, sum = 0; for (const q of siteQ.l) { q.d = hypot(q.x - X, q.z - Z); if (q.d < m) { m = q.d; best = q.b; } } BW.fill(0); for (const q of siteQ.l) { let w = 1 - (q.d - m) / 52; if (w > 0) { w *= w; BW[q.b] += w; sum += w; } } for (let n = 0; n < NBIO; n++) BW[n] /= sum; return best;
}
// Patches near anywhere you have been are pinned to the biome they already are, so the mix can change mid-game and only unseen land follows it.
function pinAround(pts, rad = 175) { for (const [x, z] of pts) if (!inDeep(z)) for (let j = floor((z - rad) / ZS) - 1; j <= floor((z + rad) / ZS) + 1; j++) for (let i = floor((x - rad) / ZS) - 1; i <= floor((x + rad) / ZS) + 1; i++) { const k = i * 65536 + j; if (!pins.has(k)) pins.set(k, siteAt(i, j).b); } siteM.clear(); siteQ.k = null; }
function landOf(b, h, x, z, c, d) { // the shape of each biome's ground
  const hi = max(0, c); switch (b) {
    case 2: return h + 9; case 4: return SEA + 6 + abs(n2(x / 30, z / 50)) * 13 + hi * 16; case 5: return SEA + .7 + n2(x / 12, z / 12) * 3.6; case 6: return SEA + 8 + hi * 22 + d * 7; case 7: { const s = 1 - abs(n2(x / 24, z / 24)); return SEA + 9 + hi * 24 + d * 9 + s ** 7 * 26; } case 8: return SEA + 8 + hi * 18 + d * 6;
    case 10: { const m = n2(x / 74 + 9, z / 74 - 20) + d * .24, q = n2(x / 160 - 40, z / 160); return SEA + 4 + hi * 8 + sstep(-.02, .05, m) * 15 + sstep(.13, .19, m) * (12 + q * 8) + sstep(.27, .32, m) * 10 + n2(x / 14, z / 14) * 1.6; }
    case 11: return SEA + 6 + hi * 24 + abs(n2(x / 34, z / 34)) * 12 + d * 6; case 12: return SEA + 6 + hi * 12 + d * 12 + abs(n2(x / 26, z / 26)) * 6; case 13: return SEA + 7 + hi * 10 + d * 4;
    case 14: { const q = n2(x / 21 + 60, z / 21 - 7) + n2(x / 7, z / 7) * .07, t = sstep(.17, .25, q); return SEA + 3 + d * 5 + t * (30 + n2(x / 60, z / 60 + 33) * 26 + q * 22) + sstep(.05, .16, q) * 5; } case 15: return SEA + 11 + hi * 18 + d * 15;
    case 16: return SEA + 4 + max(0, n2(x / 70 + 8, z / 70) - .34) * 34; case 17: { const q = (6 + hi * 26 + abs(n2(x / 62, z / 62 + 5)) * 26 + d * 2) / 4, f = q - floor(q); return SEA + 1 + (floor(q) + sstep(.84, 1, f)) * 4; } case 18: return SEA + 8 + hi * 14 + d * 7;
    case 19: { const i = floor(x / 5), j = floor(z / 5); let m = 1e9, a = 0, b_ = 0; for (let v = -1; v < 2; v++) for (let u = -1; u < 2; u++) { const px = (i + u + .15 + hash(i + u, 411, j + v) * .7) * 5, pz = (j + v + .15 + hash(i + u, 412, j + v) * .7) * 5, q = (px - x) ** 2 + (pz - z) ** 2; if (q < m) { m = q; a = px; b_ = pz; } } return SEA + 9 + hi * 24 + n2(a / 58 + 3, b_ / 58) * 17 + n2(a / 19, b_ / 19) * 6 + hash(floor(a * 3), 413, floor(b_ * 3)) * 4; }
    case 20: { let p = 1 - abs(n2(x / 82 + 21, z / 82 - 8)); p *= p; const q = 1 - abs(n2(x / 34 - 5, z / 34 + 17)), v = 12 + p * 66 + q * q * p * 26 + hi * 14 + n2(x / 15, z / 15) * 3, s = 13, f = v / s - floor(v / s); return SEA + 2 + lerp(v, (floor(v / s) + sstep(.55, .8, f)) * s, .82); } // high steps with cliffs between them for water to fall from
    case 21: { const v = volcAt(x, z), s = 1 - abs(n2(x / 27, z / 27)), b_ = SEA + 9 + hi * 16 + d * 7 + s ** 7 * 9; return v ? max(b_, v.top(x, z, b_)) : b_; }
    case 22: return SEA + 7 + hi * 6 + n2(x / 70 + 4, z / 70) * 8 + d; case 23: return SEA + 8 + hi * 20 + d * 11 + abs(n2(x / 38, z / 38 - 9)) * 7; case 24: return SEA - 3.2 + n2(x / 33 + 12, z / 33) * 11 + n2(x / 11, z / 11) * 1.6 + max(0, n2(x / 92, z / 92 + 7)) * 9;
    case 25: { const q = abs(n2(x / 24 + 31, z / 24)); return SEA + 8 + hi * 15 + d * 9 + (q < .05 ? -4 * (1 - q / .05) : 0) + sstep(.3, .42, n2(x / 52, z / 52 - 40)) * 13; } }
  return h;
}
// volcanoes stand on a loose grid; each is a cone with an open crater
const volcM = new Map(); function volcAt(x, z) {
  const S = 150, a = floor(x / S), b = floor(z / S), k = a + ',' + b + ',' + SEED; let l = volcM.get(k); if (!l) { l = []; for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) { const u = a + i, v = b + j; if (hash(u, 851, v) > .86) continue; const H_ = 40 + hash(u, 854, v) * 42, r0 = 6 + hash(u, 855, v) * 4; l.push({ x: floor((u + .25 + hash(u, 852, v) * .5) * S), z: floor((v + .25 + hash(u, 853, v) * .5) * S), H: H_, r0, R: 40 + H_ * .62, rim: SEA + 10 + H_, top(X, Z, base) { const e = hypot(X - this.x, Z - this.z) + n2(X / 17, Z / 17) * 5, a_ = Math.atan2(Z - this.z, X - this.x), w = n2(a_ * 1.6 + this.x, 3) * 6; if (e > this.R) return 0; if (e < this.r0) return this.rim - 7 - (e < this.r0 - 2 ? 2 : 0); const t = 1 - (e - this.r0) / (this.R - this.r0); return base * (1 - t) + this.rim * t - sin(t * PI) * this.H * .2 + w * sin(t * PI) + (1 - abs(n2(X / 9, Z / 9))) * 3 * sin(t * PI); } }); } if (volcM.size > 400) volcM.clear(); volcM.set(k, l); }
  let q = null, m = 1e9; for (const v of l) { const e = hypot(v.x - x, v.z - z); if (e < m) { m = e; q = v; } } return q;
}
const DEEPC = c => { c.h = 150; c.rg = c.k2 = c.oc = c.k3 = c.mtn = c.br = c.t = c.w = 0; c.m[0] = c.m[1] = c.m[2] = c.m[3] = c.m[4] = 0; return c; };
const COL = { k2: 1, oc: 0, m: [0, 0, 0, 0, 0], k3: 0, w3: BW, rg: 0, h: 0, t: 0, w: 0, mtn: 0, br: 0, bio: 0 };
function column(x, z) {
  if (inDeep(z)) { COL.bio = deepAt(x, z).b; return DEEPC(COL); }
  const c = fbm(x / 380 + 3.1, z / 380 - 7.7, 3), m = n2(x / 290 - 41.3, z / 290 + 12.9), d = fbm(x / 46, z / 46 + 90, 3);
  const t = n2(x / 410 + 77.1, z / 410 + 31.7) + d * .08, w = n2(x / 370 - 19.3, z / 370 - 63.1) + d * .08;
  const k3 = KN.w(x, z), mtn = sstep(.02, .5, m + c * .35) * (gen.peaks ? 1 : 1 - k3 * .7);
  let r = 1 - abs(n2(x / 105 + 9.4, z / 105 - 3.3)); r = r * r * .72 + (1 - abs(n2(x / 44, z / 44 + 8))) * .28;
  let h = SEA + 6 + c * 34 + d * (6 + mtn * 10) + mtn * r * 50;
  const tm = sstep(.1, .35, n2(x / 170 + 55, z / 170 + 21)) * (1 - mtn * .5); // stepped cliffs
  if (tm > 0) { const s = 8, q = h / s, f = q - floor(q); h = lerp(h, (floor(q) + sstep(.62, .92, f)) * s, tm); }
  const rv = abs(n2(x / 230 + 120.5, z / 230 - 44.5) + d * .05), rk = 1 - sstep(.022, .1, rv); // rivers
  // ranges: long chains that follow the winding zero-line of a broad noise, broken into massifs by a second one
  let rg = 0; const wx = x + d * 60, wz = z + n2(x / 150, z / 150 + 40) * 50, ln = abs(n2(wx / 560 + 31.7, wz / 560 - 12.4)), gate = sstep(-.12, .2, n2(x / 700 - 8.3, z / 700 + 51.9) + k3 * [-3, -.26, 0, .4][gen.peaks]);
  if (ln < .24 && gate > 0) rg = (1 - sstep(.006, .24, ln)) * gate * K1.w(x, z);
  if (rk > 0 && h > SEA - 4) h = lerp(h, min(h, SEA - 4 + rv * 40), rk * (1 - mtn * .6) * (1 - sstep(.1, .45, rg)));
  if (rg > 0) { let p = 1 - abs(n2(x / 84 - 17, z / 84 + 6)); p = p * p; const q = 1 - abs(n2(x / 31 + 3, z / 31 - 44)), s = 1 - abs(n2(x / 13 + 70, z / 13)); h = max(h, lerp(h, SEA + 8, sstep(0, .25, rg))) + rg * rg * (18 + 62 * p) + rg * sstep(.2, .7, rg) * (q * q * 22 + s * 6 - 6); }
  // the great ocean, and five climates layered over the old four
  const k2 = K2.w(x, z), M = COL.m; let oc = 0; M[0] = M[1] = M[2] = M[3] = M[4] = 0;
  if (k2 > 0) {
    oc = sstep(.1, .27, n2(x / 980 + 13.3, z / 980 - 27.9) + d * .05 + k3 * [-3, -.14, 0, .2][gen.sea]) * k2;
    if (oc > 0) { const isl = sstep(.36, .56, n2(x / 130 - 9, z / 130 + 77)), fl = 12 + d * 11 + abs(n2(x / 64, z / 64 + 9)) * 14 + abs(n2(x / 19, z / 19 - 5)) * 4; h = lerp(h, lerp(fl, SEA + 5 + d * 9, isl), oc); rg *= 1 - oc; }
    const lim = k2 * (1 - k3) * sstep(.4, .12, rg) * sstep(.35, .05, oc);
    if (lim > 0) {
      const a1 = n2(x / 460 - 71.7, z / 460 + 15.2) + d * .06, hot = sstep(.08, .16, t) * sstep(.04, -.05, w) * lim, fire = sstep(.06, .15, a1);
      M[0] = hot * (1 - fire); M[3] = hot * fire; M[1] = sstep(.08, .17, w) * sstep(.02, -.07, a1) * lim; M[2] = sstep(-.12, -.04, t) * sstep(.2, .1, t) * sstep(.2, .1, w) * sstep(.05, .13, a1) * lim; M[4] = sstep(-.17, -.25, t) * sstep(-.05, .04, a1) * lim;
      if (M[0]) h = lerp(h, SEA + 6 + abs(n2(x / 30, z / 50 + a1 * 6)) * 13 + max(0, c) * 16, M[0] * .88); if (M[1]) h = lerp(h, SEA + .7 + n2(x / 12, z / 12) * 3.6, M[1]); if (M[3]) { const s = 1 - abs(n2(x / 24, z / 24)); h += M[3] * (s ** 7 * 26 - 1); } if (M[4]) h = lerp(h, SEA + 8 + max(0, c) * 18 + d * 6, M[4] * .75); if (M[2]) h = lerp(h, SEA + 8 + max(0, c) * 22 + d * 7, M[2] * .55);
    }
  }
  let zb = 0; COL.k3 = k3; if (k3 > 0) { zb = zone(x, z, d); const l3 = k3 * sstep(.45, .14, rg) * sstep(.35, .05, oc); if (l3 > 0) { let s = 0; for (let i = 0; i < NBIO; i++) if (BW[i] > 0) s += BW[i] * landOf(i, h, x, z, c, d); h = lerp(h, s, l3); if (rk > 0 && h > SEA - 4) h = lerp(h, min(h, SEA - 4 + rv * 40), rk * l3); } }
  COL.k2 = k2; COL.oc = oc;
  COL.h = clamp(round(h > 128 ? 128 + (h - 128) * .7 : h), 6, H - 12); COL.rg = rg; COL.t = t; COL.w = w; COL.mtn = mtn; COL.br = n2(x / 60 + 200, z / 60);
  COL.bio = t < -.2 || COL.h > 72 ? 2 : w > .2 ? 3 : t > .08 ? 1 : 0; // 0 meadow 1 amber grove 2 pine highland 3 duskwood
  if (k3 > .5) COL.bio = COL.h > 76 && ![7, 10, 14, 19, 20, 21, 25].includes(zb) ? 2 : zb; if (oc > .5 && COL.h < SEA - 2) COL.bio = 9; else for (let i = 0; i < 5; i++) if (M[i] > .5 && (COL.h <= 74 || i === 3)) COL.bio = 4 + i; // 4 rose dunes 5 glimmer marsh 6 blossom vale 7 cinder waste 8 aurora tundra 9 deep ocean
  return COL;
}
const TINTS = [[.42, .76, .20], [.80, .70, .20], [.31, .60, .36], [.17, .58, .52], [.82, .62, .28], [.38, .64, .18], [.55, .86, .34], [.44, .34, .28], [.52, .80, .76], [.42, .76, .20], [.80, .56, .26], [.24, .80, .16], [.50, .36, .70], [.94, .78, .20], [.44, .80, .34], [.52, .62, .32], [.80, .84, .66], [.42, .88, .22], [.92, .68, .24], [.18, .76, .60], [.30, .74, .38], [.46, .40, .26], [.46, .86, .28], [.78, .58, .24], [.52, .90, .34], [.62, .52, .86]], TREES = [.22, .5, .42, .62, .2, .46, .8, .26, .24, 0, .13, 1.3, .5, .17, .6, .1, .1, 1.15, .2, .2, .17, .14, .05, .95, .34, .4], CRD = [0, 0, 0, 0, 16, 6, 6, 6, 6, 16, 80, 5, 5, 5, 90, 5, 6, 5, 7, 60, 90, 90, 5, 5, 7, 14];
const REG = 112;
function structure(rx, rz) { // one waylight per region, sometimes a cottage
  const mk_ = rx + ',' + rz + ',' + SEED, got = structure.m.get(mk_); if (got) return got; let x, z;
  for (let k = 0; k < 9; k++) { x = rx * REG + 16 + floor(hash(rx, 5 + k * 7, rz) * (REG - 32)); z = rz * REG + 16 + floor(hash(rx, 6 + k * 7, rz) * (REG - 32)); const c = column(x, z); if (c.h > SEA + 1 && c.h < 68) break; }
  const o = { x, z, h: max(column(x, z).h, SEA + 1) }; structure.m.set(mk_, o); return o;
}
structure.m = new Map();
const cottageAt = (rx, rz) => { const x = rx * 80 + 14 + floor(hash(rx, 15, rz) * 52), z = rz * 80 + 14 + floor(hash(rx, 16, rz) * 52); const c = column(x, z); return hash(rx, 17, rz) < .62 && c.h > SEA + 1 && c.h < 66 ? { x, z, h: c.h, k: hash(rx, 18, rz) } : null; };

const shoreC = new Int16Array(256), hx = new Int16Array(256), rgc = new Float32Array(256), k2c = new Float32Array(256), cavA = new Float32Array(25 * (H / 4 + 1)), cavB = new Float32Array(25 * (H / 4 + 1)), cavC = new Float32Array(25 * (H / 4 + 1)), brc = new Float32Array(256), bio = new Uint8Array(256);
function genChunk(cx, cz, keep) {
  const s = slotAt(cx, cz), X0 = cx * 16, Z0 = cz * 16, bx = mw(X0), bz = mw(Z0), base = bx + bz * W;
  s.cx = cx; s.cz = cz; s.st = 0; if (!keep) { s.conn = null; s.deep = 0; } s.mesh && !keep && freeMesh(s); s.lamps = [];
  if (inDeep(Z0)) return genDeep(s, cx, cz, X0, Z0, bx, bz, base);
  for (let k = 0, i = 0; k <= H / 4; k++) for (let j = 0; j < 5; j++) for (let a = 0; a < 5; a++, i++) {
    const x = X0 + a * 4, y = k * 4, z = Z0 + j * 4;
    cavA[i] = n3(x / 38, y / 24, z / 38); cavB[i] = n3(x / 38 + 60, y / 24 + 9, z / 38 - 33); cavC[i] = n3(x / 56 - 20, y / 30, z / 56 + 70);
  }
  let top = SEA; const k4 = KM.w(X0 + 8, Z0 + 8) > .999;
  for (let z = 0; z < 16; z++) for (let x = 0; x < 16; x++) {
    const c = column(X0 + x, Z0 + z), i = x + z * 16; hx[i] = c.h; bio[i] = c.bio; brc[i] = c.br; rgc[i] = c.rg; if (c.h > top) top = c.h;
    const T = [0, 0, 0], we = [1, sstep(.0, .16, c.t), sstep(-.12, -.28, c.t), sstep(.12, .28, c.w)]; let col = TINTS[0];
    for (let k = 1; k < 4; k++) col = mix3(col, TINTS[k], we[k]); for (let k = 0; k < 5; k++) if (c.m[k] > 0) col = mix3(col, TINTS[4 + k], c.m[k]); if (c.k3 > 0) { const m = [0, 0, 0]; for (let b = 0; b < NBIO; b++) if (BW[b]) for (let k = 0; k < 3; k++) m[k] += TINTS[b][k] * BW[b]; col = mix3(col, m, c.k3); } k2c[i] = c.k2;
    const v = .9 + fbm((X0 + x) / 19, (Z0 + z) / 19, 2) * .5, q = (base + x + z * W) * 4;
    for (let k = 0; k < 3; k++) tintMap[q + k] = clamp(col[k] * v, 0, 1) * 255; tintMap[q + 3] = 255;
  }
  shoreC.fill(99); { let lo = 99; for (let i = 0; i < 256; i++) lo = min(lo, hx[i]); if (lo <= SEA + 6) for (let z = 0; z < 16; z++) for (let x = 0; x < 16; x++) { const i = x + z * 16, q = (a, b) => a < 0 || b < 0 || a > 15 || b > 15 ? column(X0 + a, Z0 + b).h : hx[a + b * 16]; if (hx[i] < SEA + 12) shoreC[i] = min(q(x - 1, z), q(x + 1, z), q(x, z - 1), q(x, z + 1)); } } // caves never open straight into the sea
  for (let y = 0; y < H; y++) {
    const gy = y / 4, ky = floor(gy), fy = gy - ky;
    for (let z = 0; z < 16; z++) for (let x = 0; x < 16; x++) {
      const i = base + x + z * W + y * WW, c = x + z * 16, h = hx[c]; let b = 0;
      if (y <= h) {
        const dep = h - y, bi = bio[c], beach = h <= SEA + 1;
        if (y === 0) b = B.floor;
        else if (bi > 3 && dep < CRD[bi]) b = crust(bi, dep, h, X0 + x, Z0 + z, y);
        else if (dep === 0) b = beach ? B.sand : rgc[c] > .15 && h > 56 && max(abs(h - hx[x ? c - 1 : c + 1]), abs(h - hx[z ? c - 16 : c + 16])) > 2 ? B.slate : h > 76 + rgc[c] * 16 + hash(X0 + x, 1, Z0 + z) * 5 ? B.snow : h > 68 + rgc[c] * 6 && hash(X0 + x, 2, Z0 + z) < .5 ? B.slate : B.turf;
        else if (dep < 4) b = beach ? B.sand : h > 72 ? B.slate : B.loam;
        else b = y < 14 + hash(X0 + x, y, Z0 + z) * 4 ? B.basalt : B.slate;
        // caves
        if (y > 1 && !(bi === 9 && dep < 9) && !(y <= SEA && y > shoreC[c]) && (dep > 6 || (h > SEA + 2 && brc[c] > .28))) {
          const kx = x >> 2, kz = z >> 2, fx = (x & 3) / 4, fz = (z & 3) / 4, o = kx + kz * 5 + ky * 25;
          const tri = A => lerp(lerp(lerp(A[o], A[o + 1], fx), lerp(A[o + 5], A[o + 6], fx), fz), lerp(lerp(A[o + 25], A[o + 26], fx), lerp(A[o + 30], A[o + 31], fx), fz), fy);
          const a = tri(cavA), e = tri(cavB);
          if (a * a + e * e < .011 || (y < 34 && tri(cavC) > .34)) b = y < 7 ? B.magma : 0;
        }
        if (b === B.slate || b === B.basalt) {
          const r = hash((X0 + x) >> 1, (y >> 1) + 900, (Z0 + z) >> 1);
          if (r < .013) b = B.cinder; else if (k2c[c] > .5 && r < .0265) b = r < .0195 ? (y < 80 ? B.brightore : b) : r < .024 ? (y < 34 ? B.moonore : b) : y < 24 ? B.verdore : b; else if (k4 && r >= .03 && r < .053) b = r < .036 ? (y < 30 || bi === 7 ? B.brimore : b) : r < .041 ? (y < 62 ? B.starore : b) : r < .0436 ? (y < 22 ? B.heartore : b) : y > 57 ? B.skyore : b; else if (r > .9915 && (y < 44 || (rgc[c] > .4 && r > .9955))) b = B.ember; else if (dep > 0 && dep < 9 && h > 40 && r > .94 && r < .97) b = B.moss;
        }
      } else if (y <= SEA) b = B.water;
      blk[i] = b;
    }
  }
  const put = (x, y, z, b, soft) => { x -= X0; z -= Z0; if (x < 0 || z < 0 || x > 15 || z > 15 || y < 1 || y >= H - 1) return; const i = base + x + z * W + y * WW; if (soft && blk[i] !== 0) return; blk[i] = b; if (y > top) top = y; };
  // cave life
  for (let z = 0; z < 16; z++) for (let x = 0; x < 16; x++) {
    const h = hx[x + z * 16], q = base + x + z * W;
    for (let y = 3; y < h - 6; y++) if (blk[q + y * WW] === 0 && OPQ[blk[q + (y - 1) * WW]]) {
      const r = hash(X0 + x, y, Z0 + z), zone = n3((X0 + x) / 30, y / 20, (Z0 + z) / 30);
      if (blk[q + (y - 1) * WW] === B.magma) continue;
      if (zone > .12 && r < .06) blk[q + y * WW] = B.crystal; else if (zone < -.12 && r < .075) blk[q + y * WW] = B.cap;
    }
  }
  // structures
  s.aqua = null; const near = (o, r) => o && o.x > X0 - r && o.x < X0 + 15 + r && o.z > Z0 - r && o.z < Z0 + 15 + r;
  const spots = [];
  const hAt = (x, z) => hx[x - X0 + (z - Z0) * 16], tw = []; for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) { const t = townAt(floor(X0 / TR) + i, floor(Z0 / TR) + j); if (near(t, 46)) { tw.push(t); buildTown(t, X0, Z0, put, hAt); } }
  const inTown = (o, r = 50) => o && tw.some(t => hypot(t.x - o.x, t.z - o.z) < r);
  for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) {
    const fl = fallAt(floor(X0 / 72) + i, floor(Z0 / 72) + j); if (near(fl, 12)) { spots.push([fl.x + fl.d[0] * 3, fl.z + fl.d[1] * 3, 7]); buildFall(fl, put, X0, Z0, hAt); }
    const ca = casAt(floor(X0 / 44) + i, floor(Z0 / 44) + j); if (near(ca, 12)) { spots.push([ca.x + ca.d[0] * 3, ca.z + ca.d[1] * 3, 7]); buildFall(ca, put, X0, Z0, hAt); }
    const ta = tarnAt(floor(X0 / 52) + i, floor(Z0 / 52) + j); if (near(ta, 10)) { spots.push([ta.x, ta.z, ta.r + 3]); buildTarn(ta, put, X0, Z0, hAt); }
    if (!i && !j) { const v = volcAt(X0 + 8, Z0 + 8); if (v && near(v, v.r0 + 4)) buildCrater(v, put, X0, Z0, hAt); }
    const lp = poolAt(floor(X0 / 88) + i, floor(Z0 / 88) + j); if (near(lp, 10) && !inTown(lp, 42)) { spots.push([lp.x, lp.z, 9]); buildPool(lp, put, X0, Z0, hAt); }
    const mn = mineAt(floor(X0 / 128) + i, floor(Z0 / 128) + j); if (near(mn, 62) && !inTown(mn, 44)) { if (near(mn, 8)) spots.push([mn.x, mn.z, 8]); buildMine(mn, X0, Z0, (x, y, z, b, f) => { if (f === 2) { const X = x - X0, Z = z - Z0; if (X < 0 || Z < 0 || X > 15 || Z > 15) return; const o = blk[base + X + Z * W + y * WW]; if (OPQ[o] && o !== B.magma) return; } put(x, y, z, b); }, hAt); }
    const ru = ruinAt(floor(X0 / 150) + i, floor(Z0 / 150) + j); if (near(ru, 8)) buildRuin(ru, put);
    const hq = hoardAt(floor(X0 / HR) + i, floor(Z0 / HR) + j); if (near(hq, 12)) { spots.push([hq.x, hq.z, 11]); buildHoard(hq, put, X0, Z0, hAt); }
    const a = structure(floor(X0 / REG) + i, floor(Z0 / REG) + j); if (near(a, 12)) { spots.push([a.x, a.z, 7]); buildWaylight(a, put); }
    const c = cottageAt(floor(X0 / 80) + i, floor(Z0 / 80) + j); if (near(c, 12) && !inTown(c) && !(abs(c.x - a.x) < 16 && abs(c.z - a.z) < 16)) { spots.push([c.x, c.z, 7]); buildCottage(c, put); }
  }
  const taken = (x, z) => spots.some(p => abs(p[0] - x) < p[2] && abs(p[1] - z) < p[2]) || tw.some(t => townClear(t, x, z));
  // trees
  for (let gz = floor((Z0 - 5) / 6); gz <= floor((Z0 + 20) / 6); gz++) for (let gx = floor((X0 - 5) / 6); gx <= floor((X0 + 20) / 6); gx++) {
    const r = hash(gx, 31, gz), x = gx * 6 + floor(hash(gx, 32, gz) * 5), z = gz * 6 + floor(hash(gx, 33, gz) * 5), c = column(x, z);
    const dens = TREES[c.bio] * (.45 + sstep(-.3, .3, n2(x / 40 + 5, z / 40 - 5)) * 1.1);
    if (r > dens || c.h <= SEA + (c.bio === 5 ? -2 : 1) || (c.h > 77 + c.rg * 20 && ![14, 20, 21, 25].includes(c.bio)) || c.br > .24 || taken(x, z)) continue;
    if (c.bio > 3) growWild(x, c.h, z, c.bio, hash(gx, 34, gz), put); else growTree(x, c.h, z, c.bio, hash(gx, 34, gz), put);
  }
  // ground cover and wild food
  for (let z = 0; z < 16; z++) for (let x = 0; x < 16; x++) {
    const h = hx[x + z * 16], q = base + x + z * W, r3 = hash(X0 + x, 47, Z0 + z); if (k2c[x + z * 16] > .5) { const v = cover(bio[x + z * 16], h, X0 + x, Z0 + z, r3, blk[q + h * WW], s, x, z); if (v) { const yy = max(h, SEA) + 1; if (v > 0 && !blk[q + yy * WW]) { blk[q + yy * WW] = v; top = max(top, yy); } if (bio[x + z * 16] > 3) continue; } if (bio[x + z * 16] === 9) continue; } if (blk[q + h * WW] === B.sand && h === SEA + 1 && !blk[q + (h + 1) * WW] && r3 < .035) { blk[q + (h + 1) * WW] = B.reed; top = max(top, h + 1); } if (blk[q + h * WW] !== B.turf || blk[q + (h + 1) * WW]) continue;
    const r = hash(X0 + x, 41, Z0 + z), pt = n2((X0 + x) / 14, (Z0 + z) / 14), bi = bio[x + z * 16]; let b = 0;
    if (r < .2 + pt * .35) b = B.grass; else if (r > .975 - max(0, pt) * .08) b = bi === 3 ? (r * 997 % 1 > .5 ? B.cap : B.moonp) : bi === 2 ? B.moonp : r * 997 % 1 > .85 ? B.moonp : B.bell;
    const r2 = hash(X0 + x, 43, Z0 + z); if (bi < 2 && r2 < .0055) b = B.bushr; else if (bi === 0 && r2 > .985 && pt > -.1) b = B.wild; else if (bi === 2 && r3 < .011) b = B.frost; else if (bi < 2 && r3 < .0045) b = B.honey; else if (bi < 2 && r3 < .009) b = B.root; else if (bi === 0 && r3 < .013) b = B.crisp;
    if (b) { blk[q + (h + 1) * WW] = b; if (h + 1 > top) top = h + 1; }
  }
  top = carveDelves(s, X0, Z0, base, top);
  const ed = edits.get(ckey(cx, cz));
  if (ed) for (let [k, b] of ed) { const x = k & 15, z = k >> 4 & 15, y = k >> 8; if (b === B.water && blk[base + x + z * W + y * WW] !== B.water) { b = B.w8; ed.set(k, b); } // only the natural sea is a source: water that merely ran here must prove it is still fed
    blk[base + x + z * W + y * WW] = b; if (y > top) top = y; }
  s.top = min(H - 1, top + 1); s.st = 1; s.calm = !ed; s.light = s.occ = s.tint = true; s.dirty = true;
  lightChunk(s, base);
}
const REEF = (x, z) => n2(x / 46 + 7, z / 46 - 3);
function crust(bi, dep, h, x, z, y) { // the top few blocks of the newer lands
  const r = hash(x, y, z);
  if (bi === 4) return dep < 4 ? B.rosesand : B.sunstone; if (bi === 5) return dep === 0 ? (h <= SEA ? B.peat : B.turf) : B.peat; if (bi === 6) return dep === 0 ? (h <= SEA + 1 ? B.sand : B.turf) : B.loam;
  if (bi === 7) return dep < 3 ? (dep === 0 && r < .012 && h > SEA + 1 ? B.magma : h > SEA + 16 && dep ? B.basalt : B.ash) : B.basalt; if (bi === 8) return dep === 0 ? (n2(x / 17, z / 17) > .3 ? B.glacier : B.snow) : dep < 3 ? B.snow : B.loam;
  if (bi === 10) { const w = y + n2(x / 40, z / 40) * 5 + r * .7, k = ((floor(w) % 13) + 13) % 13; return dep === 0 && h < SEA + 9 ? B.rosesand : k < 5 ? B.redrock : k < 7 ? B.sunstone : k < 8 ? B.palerock : k < 11 ? B.redrock : B.sunstone; }
  if (bi === 14) return dep === 0 ? (h <= SEA + 1 ? B.sand : B.turf) : dep < 3 && h < SEA + 14 ? B.loam : r < .07 ? B.moss : B.karst; if (bi === 12) return dep === 0 ? (h <= SEA + 1 ? B.sand : B.mycel) : B.loam; if (bi === 16) return dep < 3 ? (h > SEA + 6 && r < .1 ? B.palerock : B.salt) : B.palerock; if (bi === 18 && (dep > 2 || r < .07)) return B.palerock; if (bi === 19) return dep === 0 && h > SEA + 1 && n2(x / 11, z / 11) > -.12 ? B.turf : B.hex;
  if (bi === 20) return dep === 0 ? (h > 118 + r * 8 ? B.snow : n2(x / 13, z / 13) > .34 ? B.moss : B.turf) : dep === 1 && r < .5 ? B.loam : n2(x / 9 + y / 7, z / 9) > .3 ? B.moss : B.slate;
  if (bi === 21) { const v = abs(n2(x / 19 + 8, z / 19)) < .035 + (h > SEA + 34 ? .02 : 0); return dep === 0 ? (v && h > SEA + 14 ? B.magma : h < SEA + 15 ? (r < .8 ? B.ash : B.basalt) : r < .06 ? B.nightglass : B.basalt) : dep < 3 && h < SEA + 15 ? B.ash : v && dep < 3 ? B.magma : r < .03 ? B.nightglass : B.basalt; }
  if (bi === 24) return dep < 5 ? (dep === 0 && h > SEA + 4 && n2(x / 15, z / 15) > -.1 ? B.turf : dep === 0 && h < SEA - 3 && REEF(x, z) > .02 && r < .42 ? [B.coralr, B.coralv, B.coralo, B.polyp][floor(r * 9.5) % 4] : B.sand) : B.sunstone;
  if (bi === 25) { const q = n2(x / 16 + 3, z / 16); return dep === 0 && q > .44 ? B.geode : dep < 5 ? (q > .4 && r < .4 ? B.geode : r < .16 ? B.salt : B.marble) : r < .05 ? B.geode : B.nightglass; }
  if (bi > 10) return dep === 0 ? (h <= SEA + 1 ? B.sand : B.turf) : bi === 15 && dep > 1 ? B.peat : B.loam;
  const f = REEF(x, z); if (dep === 0 && f > .12 && h > 9) return r < .16 ? B.coralr : r < .3 ? B.coralv : r < .44 ? B.coralo : r < .485 ? B.polyp : B.sand; return dep < 3 ? (f < -.2 ? B.shingle : B.sand) : dep < 5 ? B.sunstone : y < 14 ? B.basalt : B.slate;
}
function cover(bi, h, x, z, r, g_, s, lx, lz) { // flowers, reeds and everything that grows under the sea
  const p = n2(x / 14, z / 14); if (h < SEA - 2) { const q = hash(x, 71, z), f = REEF(x, z), d = SEA - h, A = s.aqua || (s.aqua = []), add = (y, l) => A.push(lx, y, lz, l); if ((bi === 9 || bi === 24) && f > .1) { if (q < .34) add(h + 1, 2 + floor(q * 100) % 3); } else if (q < .05 + max(0, p) * .22 && d > 5) { const n = 2 + floor(hash(x, 72, z) * min(d - 2, 15)); for (let i = 1; i <= n; i++) add(h + i, 0); } else if (q < .38) add(h + 1, 1); return 0; }
  if (bi === 5 && h <= SEA) return r < .13 ? B.lily : -1; if (h <= SEA) return 0;
  if (bi === 4) return r < .02 ? B.shrub : r < .024 ? B.spirefr : -1; if (bi === 5) return r < .05 ? B.glimreed : r < .42 ? B.grass : r < .435 ? B.honey : r < .45 ? B.reed : -1;
  if (bi === 6) { const k = r * 9.7 % 1; return r < .34 + p * .35 ? (k < .3 ? B.pearlbud : k < .52 ? B.skybell : k < .72 ? B.coralbloom : k < .82 ? B.bell : B.grass) : r > .992 ? B.bushr : r > .984 ? B.crisp : -1; }
  if (bi === 7) return g_ === B.ash && r < .018 ? B.emberbloom : -1; if (bi === 8) return r < .0018 ? B.aurite : r < .02 ? B.frost : -1;
  if (bi === 10) return g_ === B.rosesand ? (r < .025 ? B.shrub : r < .03 ? B.spirefr : -1) : r < .008 ? B.shrub : -1; if (bi === 12) return g_ !== B.mycel ? -1 : r < .05 ? B.tealcap : r < .09 ? B.cap : r < .115 ? B.honey : r < .13 ? B.moonp : r < .16 ? B.fern : -1;
  if (bi === 20 && g_ === B.turf) { const k = r * 9.7 % 1; return r < .3 + p * .3 ? (k < .66 ? B.grass : k < .78 ? B.fern : k < .9 ? B.skybell : B.frost) : -1; } if (bi === 20) return -1; if (bi === 21) return g_ === B.ash && r < .03 ? B.emberbloom : g_ === B.basalt && r < .004 ? B.amberc : -1;
  if (bi === 22 && g_ === B.turf) { const w = (x + z * .35 + n2(x / 40, z / 40) * 26) / 7, i = ((floor(w) % 6) + 6) % 6, e = w - floor(w); return e < .14 ? (r < .3 ? B.grass : -1) : r < .93 ? [B.coralbloom, B.bell, B.skybell, B.pearlbud, B.orchid, B.moonp][i] : -1; }
  if (bi === 23 && g_ === B.turf) { const k = r * 9.7 % 1; return r < .3 + p * .3 ? (k < .45 ? B.grass : k < .72 ? B.fern : k < .84 ? B.honey : k < .93 ? B.bell : B.root) : r > .992 ? B.bushr : -1; }
  if (bi === 24) return g_ === B.turf ? (r < .34 ? (r * 9.7 % 1 < .6 ? B.grass : r * 9.7 % 1 < .8 ? B.orchid : B.fern) : -1) : g_ === B.sand && h <= SEA + 2 ? (r < .02 ? B.reed : -1) : -1; if (bi === 25) return r < .022 ? B.crystal : r < .036 ? B.aurite : r < .046 ? B.amberc : g_ === B.geode && r < .12 ? B.crystal : -1;
  if (bi === 16) return g_ !== B.salt ? -1 : r < .012 ? B.saltcrys : h <= SEA + 4 && n2(x / 27, z / 27) > -.02 ? B.w1 : -1; if (bi === 17 && g_ === B.turf) { const k = r * 9.7 % 1, q = n2(x / 21 + 7, z / 21); return q < -.2 && q > -.6 ? B.w1 : r < .36 ? (k < .7 ? B.grass : k < .82 ? B.wild : k < .9 ? B.orchid : B.fern) : -1; }
  if (bi === 18 && g_ === B.turf) return r < .4 + p * .5 ? B.grass : r > .985 ? B.shrub : r > .975 ? B.root : -1; if (bi === 19) return g_ === B.turf ? (r < .34 ? B.grass : r < .37 ? B.frost : r < .39 ? B.skybell : -1) : -1;
  if (g_ === B.turf && bi > 10) { const k = r * 9.7 % 1; if (bi === 11) return r < .34 + p * .3 ? (k < .5 ? B.fern : k < .62 ? B.orchid : k < .66 ? B.crisp : k < .69 ? B.root : B.grass) : r > .99 ? B.bushr : -1; if (bi === 13) return r < .62 + p * .4 ? (k < .93 ? B.grass : k < .96 ? B.wild : k < .98 ? B.root : B.bell) : -1; if (bi === 14) return r < .3 + p * .3 ? (k < .7 ? B.grass : k < .84 ? B.pearlbud : k < .92 ? B.skybell : B.frost) : -1; return r < .5 + p * .5 ? (k < .66 ? B.heather : k < .92 ? B.grass : k < .96 ? B.frost : B.skybell) : -1; }
  if (bi < 2 && g_ === B.turf && p > .22 && r < .16) return r < .06 ? B.skybell : r < .11 ? B.coralbloom : B.pearlbud; return 0;
}
function growTree(x, h, z, bi, r, put) {
  const y = h + 1, R = (a, b, c) => hash(x + a, y + b, z + c);
  if (bi === 2) { const n = 8 + floor(r * 6); for (let i = 0; i < n; i++) put(x, y + i, z, B.pinelog); for (let i = 2; i <= n + 1; i++) { const k = (n + 1 - i) / n, rad = i > n ? 0 : ((i & 1) ? 1 : .55) * (.8 + k * 3.1); for (let a = -4; a <= 4; a++) for (let b = -4; b <= 4; b++) if (hypot(a, b) <= rad + R(a, i, b) * .5 - .1) put(x + a, y + i, z + b, B.pine, true); } return; }
  if (bi === 3 && r < .22) { const n = 5 + floor(r * 18); for (let i = 0; i < n; i++) put(x, y + i, z, B.stem); for (let a = -3; a <= 3; a++) for (let b = -3; b <= 3; b++) { const d = hypot(a, b); if (d < 2.4) put(x + a, y + n, z + b, B.bigcap, true); if (d >= 2.2 && d < 3.5) put(x + a, y + n - 1, z + b, B.bigcap, true); } return; }
  if (bi === 3) { const n = 8 + floor(r * 5); for (let i = 0; i < n; i++) put(x, y + i, z, B.dusklog); for (let a = -4; a <= 4; a++) for (let b = -4; b <= 4; b++) for (let c = -1; c < 3; c++) { const d = hypot(a, b) + abs(c) * 1.1; if (d < 4 + R(a, c, b) * .8 - (c < 0 ? .2 : 0) && !(c < 0 && hypot(a, b) < 2.4)) put(x + a, y + n + c, z + b, B.dusk, true); } for (let i = 0; i < 3; i++) { const a = round(cos(i * 2.1 + r * 9) * 3), b = round(sin(i * 2.1 + r * 9) * 3); if (R(a, 77, b) < .55) put(x + a, y + n - 2, z + b, B.pod, true); } return; }
  const big = r > .7, n = (big ? 7 : 4) + floor(r * 3), lf = bi === 1 ? (hash(x, 3, z) < .3 ? B.red : B.gold) : hash(x, 3, z) < .06 ? B.gold : B.leaf, rad = big ? 3.6 : 2.6;
  for (let i = 0; i < n; i++) put(x, y + i, z, B.log);
  if (big) for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (R(a, 5, b) < .6) put(x + a, y, z + b, B.log);
  const cy = y + n; for (let a = -4; a <= 4; a++) for (let b = -4; b <= 4; b++) for (let c = -3; c <= 4; c++) { const d = hypot(a, b, c * 1.25); if (d < rad + (R(a, c, b) - .5) * .95) put(x + a, cy + c, z + b, lf, true); }
  if (bi === 1) for (const [a, b] of [[2, 0], [-1, 2], [0, -2]]) if (R(a, 9, b) < .42) for (let c = -3; c < 1; c++) if (hypot(a, b, c * 1.25) < rad + (R(a, c, b) - .5) * .95) { put(x + a, cy + c - 1, z + b, B.pear, true); break; }
}
function buildWaylight({ x, z, h }, put) {
  for (let a = -5; a <= 5; a++) for (let b = -5; b <= 5; b++) {
    const d = hypot(a, b); if (d > 5.4) continue; for (let y = 1; y < 12; y++) put(x + a, h + y, z + b, 0);
    for (let y = h; y > h - 7; y--) put(x + a, y, z + b, d > 4.5 ? B.moss : B.brick); put(x + a, h, z + b, d > 4.4 ? B.moss : d > 3 ? B.paver : B.brick);
  }
  for (const [a, b] of [[3, 3], [-3, 3], [3, -3], [-3, -3]]) { const n = 3 + floor(hash(x + a, 8, z + b) * 4); for (let y = 1; y <= n; y++) put(x + a, h + y, z + b, y % 3 ? B.brick : B.moss); if (n > 4) put(x + a, h + n + 1, z + b, B.crystal); }
  for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) put(x + a, h + 1, z + b, B.brick);
  put(x, h + 2, z, B.brick); put(x, h + 3, z, B.way);
}
function buildCottage({ x, z, h, k }, put) {
  const wall = k < .5 ? B.plank : B.clay, fr = k < .5 ? B.log : B.brick;
  for (let a = -5; a <= 5; a++) for (let b = -5; b <= 5; b++) {
    if (abs(a) < 5 && abs(b) < 5) for (let y = 1; y < 11; y++) put(x + a, h + y, z + b, 0);
    const inn = abs(a) <= 4 && abs(b) <= 3; if (!inn) { if (b > 3 && abs(a) < 2) put(x + a, h, z + b, B.paver); continue; }
    for (let y = h; y > h - 7; y--) put(x + a, y, z + b, y === h ? B.plank : B.brick);
    const cor = abs(a) === 4 && abs(b) === 3, edge = abs(a) === 4 || abs(b) === 3;
    if (edge) for (let y = 1; y < 5; y++) { const win = !cor && (y === 2 || y === 3) && ((abs(a) === 4 && abs(b) < 2) || (abs(b) === 3 && abs(a) === 2)), door = b === 3 && a === 0 && y < 3; put(x + a, h + y, z + b, cor ? fr : door ? 0 : win ? (k > .75 ? B.ggold : B.glass) : wall); }
  }
  for (let i = 0; i < 5; i++) for (let a = -5; a <= 5; a++) { put(x + a, h + 5 + i, z - 4 + i, B.tile); put(x + a, h + 5 + i, z + 4 - i, B.tile); if (abs(a) === 4) for (let b = -3 + i; b <= 3 - i; b++) put(x + a, h + 5 + i, z + b, wall); }
  put(x, h + 6, z, B.lwarm); put(x, h + 7, z, B.log); put(x, h + 8, z, B.log); put(x + 3, h + 1, z - 2, B.lantern); put(x - 3, h + 1, z - 2, B.duskplank); put(x - 2, h + 1, z - 2, B.duskplank);
  for (const a of [-2, 2]) { put(x + a, h + 1, z + 5, fr); put(x + a, h + 2, z + 5, fr); put(x + a, h + 3, z + 5, B.lantern); }
}

// ───────── coloured light: red, green, blue and sky flood through the world together ─────────
const QM = (1 << 20) - 1, Q = new Int32Array(QM + 1); let qh = 0, qt = 0;
const RQ = []; const pushQ = i => { Q[qt] = i; qt = qt + 1 & QM; };
const DX = [1, -1, 0, 0, 0, 0], DY = [0, 0, 1, -1, 0, 0], DZ = [0, 0, 0, 0, 1, -1];
// neighbour index or −1 when it would leave the loaded area
function step(i, x, z, y, d) {
  switch (d) {
    case 0: if ((x & 15) === 15) { if (!link(x, z, 1, 0)) return -1; return x === W - 1 ? i - W + 1 : i + 1; } return i + 1;
    case 1: if ((x & 15) === 0) { if (!link(x, z, -1, 0)) return -1; return x === 0 ? i + W - 1 : i - 1; } return i - 1;
    case 2: return y < H - 1 ? i + WW : -1;
    case 3: return y > 0 ? i - WW : -1;
    case 4: if ((z & 15) === 15) { if (!link(x, z, 0, 1)) return -1; return z === W - 1 ? i - WW + W : i + W; } return i + W;
    default: if ((z & 15) === 0) { if (!link(x, z, 0, -1)) return -1; return z === 0 ? i + WW - W : i - W; } return i - W;
  }
}
function link(x, z, dx, dz) { const s = slots[(x >> 4) + (z >> 4) * SL]; return ready(s.cx + dx, s.cz + dz); }
function markLight(i) { slots[((i % W) >> 4) + ((((i / W) | 0) % W) >> 4) * SL].light = true; }
function flood() {
  while (qh !== qt) {
    const i = Q[qh]; qh = qh + 1 & QM; const L = lit[i]; if (!L) continue;
    const y = i / WW | 0, r0 = i - y * WW, z = r0 / W | 0, x = r0 - z * W, r = L >> 12, g = L >> 8 & 15, b = L >> 4 & 15, s = L & 15;
    for (let d = 0; d < 6; d++) {
      const j = step(i, x, z, y, d); if (j < 0) continue; const t = blk[j]; if (OPQ[t]) continue; const o = lit[j];
      let a = r - AR[t], c = g - AG[t], e = b - AB[t], f = d === 3 && s === 15 && FREE[t] ? 15 : s - AS[t], ch = 0;
      const o1 = o >> 12, o2 = o >> 8 & 15, o3 = o >> 4 & 15, o4 = o & 15;
      if (a > o1) ch = 1; else a = o1; if (c > o2) ch = 1; else c = o2; if (e > o3) ch = 1; else e = o3; if (f > o4) ch = 1; else f = o4;
      if (ch) { lit[j] = a << 12 | c << 8 | e << 4 | f; pushQ(j); if ((d < 2 || d > 3)) markLight(j); }
    }
    slots[(x >> 4) + (z >> 4) * SL].light = true;
  }
}
function unlight(i0) {
  RQ.length = 0; RQ.push(i0, lit[i0]); lit[i0] = 0; markLight(i0);
  for (let n = 0; n < RQ.length; n += 2) {
    const i = RQ[n], old = RQ[n + 1], y = i / WW | 0, r0 = i - y * WW, z = r0 / W | 0, x = r0 - z * W;
    for (let d = 0; d < 6; d++) {
      const j = step(i, x, z, y, d); if (j < 0) continue; const nl = lit[j]; if (!nl) continue; let keep = nl, rem = 0;
      for (let sh = 0; sh < 16; sh += 4) { const oc = old >> sh & 15, nc = nl >> sh & 15; if (nc && oc && (nc < oc || (sh === 0 && d === 3 && nc === 15 && oc === 15))) { rem |= nc << sh; keep &= ~(15 << sh); } }
      if (rem) {
        const e = EMIT[blk[j]]; let k = keep; if (e) { k = 0; for (let sh = 0; sh < 16; sh += 4) k |= max(keep >> sh & 15, e >> sh & 15) << sh; pushQ(j); }
        lit[j] = k; RQ.push(j, rem); markLight(j);
      }
      if (keep) pushQ(j);
    }
  }
}
const shy = new Int16Array(18 * 18);
function lightChunk(s, base) {
  for (let y = 0; y < H; y++) for (let z = 0; z < 16; z++) { const o = base + z * W + y * WW; lit.fill(0, o, o + 16); }
  for (let z = 0; z < 16; z++) for (let x = 0; x < 16; x++) { const q = base + x + z * W; let y = H - 1; while (y >= 0 && FREE[blk[q + y * WW]]) { lit[q + y * WW] = 15; y--; } shy[x + 1 + (z + 1) * 18] = y + 1; }
  for (let i = 0; i < 18; i++) { shy[i] = shy[18]; shy[i * 18] = 0; shy[i] = 0; shy[17 * 18 + i] = 0; shy[i * 18 + 17] = 0; }
  for (let z = 0; z < 16; z++) for (let x = 0; x < 16; x++) {
    const q = base + x + z * W, k = x + 1 + (z + 1) * 18, y0 = shy[k], y1 = max(y0 + 1, shy[k - 1], shy[k + 1], shy[k - 18], shy[k + 18], x === 0 || x === 15 || z === 0 || z === 15 ? s.top + 1 : 0);
    for (let y = y0; y < y1 && y < H; y++) pushQ(q + y * WW);
    for (let y = 1; y <= s.top; y++) { const e = EMIT[blk[q + y * WW]]; if (e) { lit[q + y * WW] = e | (lit[q + y * WW] & 15); pushQ(q + y * WW); } }
  }
  // pull light in from neighbours that are already lit
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    if (!ready(s.cx + dx, s.cz + dz)) continue; const n = slotAt(s.cx + dx, s.cz + dz), nx = ms(n.cx) * 16, nz = ms(n.cz) * 16, ty = min(H, max(s.top, n.top) + 2);
    for (let k = 0; k < 16; k++) { const x = nx + (dx === 1 ? 0 : dx === -1 ? 15 : k), z = nz + (dz === 1 ? 0 : dz === -1 ? 15 : k); for (let y = 0; y < ty; y++) { const i = x + z * W + y * WW; if (lit[i]) pushQ(i); } }
  }
  flood();
}
let changes = 0; // lets the tide bells rest until something moves
function setBlock(x, y, z, b, keep) {
  if (y < 1 || y >= H - 1 || !ready(x >> 4, z >> 4)) return false;
  const i = idx(x, y, z), o = blk[i]; if (o === b || NET.frozen && !NET.put && !netTouch(o, b)) return false; blk[i] = b; changes++;
  const cx = x >> 4, cz = z >> 4, lx = x & 15, lz = z & 15, s = slotAt(cx, cz);
  if (!keep) { const k = ckey(cx, cz); if (!edits.has(k)) edits.set(k, new Map()); edits.get(k).set(lx | lz << 4 | y << 8, b); if (NET.on && !NET.put) netNote(x, y, z); }
  if (y + 1 > s.top) s.top = min(H - 1, y + 1);
  if (lit[i]) unlight(i); if (EMIT[b]) { lit[i] = EMIT[b]; pushQ(i); }
  if (!OPQ[b]) { const X = mw(x), Z = mw(z); if (y === H - 2) lit[i] |= 15; for (let d = 0; d < 6; d++) { const j = step(i, X, Z, y, d); if (j >= 0 && lit[j]) pushQ(j); } }
  flood(); s.occ = s.light = s.dirty = true;
  const nb = (a, c) => { if (ready(cx + a, cz + c)) slotAt(cx + a, cz + c).dirty = true; };
  if (lx === 0) nb(-1, 0); if (lx === 15) nb(1, 0); if (lz === 0) nb(0, -1); if (lz === 15) nb(0, 1);
  return true;
}

// ───────── greedy meshing: one sweep sorts faces into solid, leaves, detail, deep (unlit cave) and glass ─────────
const mkBuf = () => { const o = { cap: 4096, n: 0 }; o.b = new ArrayBuffer(o.cap * 12); o.s = new Int16Array(o.b); o.c = new Uint8Array(o.b); return o; };
const BUF = [mkBuf(), mkBuf(), mkBuf(), mkBuf(), mkBuf()], WBUF = mkBuf(); let cb = BUF[0];
function vert(x, y, z, l, n, u, v, f) {
  if (cb.n >= cb.cap) { cb.cap *= 2; const nb = new ArrayBuffer(cb.cap * 12); new Uint8Array(nb).set(cb.c); cb.b = nb; cb.s = new Int16Array(nb); cb.c = new Uint8Array(nb); }
  const a = cb.n * 6, b = cb.n * 12, s = cb.s, c = cb.c; s[a] = x; s[a + 1] = y >> 1; s[a + 2] = z; c[b + 6] = l; c[b + 7] = n; c[b + 8] = u; c[b + 9] = v; c[b + 10] = f; c[b + 11] = 0; cb.n++;
}
// flags: 1 explicit uv · 2 plant sway · 4 biome tint · 8 leaf sway · 16 foliage · 32 water · 64 glass · 128 water behind glass / running water
const mask = new Uint16Array(H * 16), PADW = 18, P2 = PADW * PADW, pad = new Uint8Array(P2 * (H + 2)), sky = new Uint8Array(P2 * (H + 2)), XM = new Int32Array(18), QP = [0, 0, 0]; let padWet = false;
function fillPad(s) {
  const X0 = ms(s.cx) * 16, Z0 = ms(s.cz) * 16, top = s.top; padWet = false; s.wB = 0; for (let x = 0; x < 18; x++) XM[x] = mw(X0 + x - 1);
  for (let y = 0; y <= top + 1; y++) for (let z = 0; z < 18; z++) { const zz = mw(Z0 + z - 1) * W + min(y, H - 1) * WW; let o = z * PADW + (y + 1) * P2; for (let x = 0; x < 18; x++, o++) { const i = zz + XM[x], b = y < H ? blk[i] : 0; pad[o] = b; sky[o] = lit[i] & 15; if (WLEV[b]) { padWet = true; s.wB |= 1 << (min(y, H - 1) >> 4); } } }
  pad.fill(B.floor, 0, P2);
}
const ST = [1, P2, PADW];
function quadAt(d, sg, plane, i, j, w, h, lay, f, dipTop) { // one merged face
  const u = (d + 1) % 3, v = (d + 2) % 3, n = d * 2 + sg; QP[d] = plane;
  for (let k = 0; k < 4; k++) { const c = sg ? 3 - k : k; QP[u] = (c === 1 || c === 2 ? i + w : i) * 256; QP[v] = (c > 1 ? j + h : j) * 256; let y = QP[1]; if (dipTop && d !== 1 && y === (d === 0 ? i + w : j + h) * 256) y -= 26; vert(QP[0], y, QP[2], lay, n, 0, 0, f); }
}
let dHas = 0;
function sweep(top, water) {
  const N0 = [16, top + 1, 16], O = 1 + PADW + P2;
  for (let d = 0; d < 3; d++) {
    const u = (d + 1) % 3, v = (d + 2) % 3, nu = N0[u], nv = N0[v], su = ST[u], sv = ST[v];
    for (let sg = 0; sg < 2; sg++) { const off = sg ? -ST[d] : ST[d]; for (let k = 0; k < N0[d]; k++) {
      let any = 0, t = 0; const p0 = O + k * ST[d];
      for (let j = 0; j < nv; j++) { let p = p0 + j * sv; for (let i = 0; i < nu; i++, p += su, t++) {
        const b = pad[p]; let m = 0; if (b) { const kd = KIND[b];
          if (water) { if (b === B.water) { const n = pad[p + off]; if (!WLEV[n] && !OPQ[n] && KIND[n] !== 5) m = d !== 1 && !WLEV[pad[p + P2]] ? b | 256 : b; } }
          else if (kd === 1) { const n = pad[p + off]; if (!OPQ[n]) { if (sky[p + off]) m = b; else { const yy = (p + off) / P2 | 0; dHas |= 1 << (yy - 1 >> 4); m = bandO[yy] ? b | 1024 : 0; } } }
          else if (kd === 2) { const n = pad[p + off]; if (!OPQ[n] && n !== b) m = b; }
          else if (kd === 5) { const n = pad[p + off]; if (!OPQ[n] && n !== b) m = WLEV[pad[p - off]] ? b | 512 : b; } }
        mask[t] = m; any |= m; } }
      if (!any) continue;
      for (let j = 0; j < nv; j++) for (let i = 0; i < nu;) {
        const r = j * nu, m = mask[i + r]; if (!m) { i++; continue; } let w = 1, h = 1; while (i + w < nu && mask[i + w + r] === m) w++;
        grow: for (; j + h < nv; h++) { const q = i + (j + h) * nu; for (let a = 0; a < w; a++) if (mask[q + a] !== m) break grow; }
        if (m & 256) { w = 1; h = 1; } for (let a = 0; a < h; a++) { const q = i + (j + a) * nu; mask.fill(0, q, q + w); }
        const bl = BL[m & 255], kd = bl.kind, lay = d === 1 ? (sg ? bl.lb : bl.lt) : bl.ls; if (!water) cb = BUF[kd === 1 ? (m & 1024 ? 3 : 0) : kd === 2 ? 1 : 4];
        quadAt(d, sg, (k + (sg ? 0 : 1)) * 256 - (water && d === 1 && !sg ? 26 : 0), i, j, w, h, lay, (bl.tint ? 4 : 0) | (kd === 2 ? 24 : 0) | (kd === 4 ? 32 : 0) | (kd === 5 ? 64 : 0) | (m & 512 ? 128 : 0), m & 256); i += w;
      }
    } }
  }
}
function meshWater(s, have) { // running water only redraws itself, never the land around it
  if (!have) fillPad(s); s.wet = 0; WBUF.n = 0; cb = WBUF; if (padWet) { sweep(min(s.top, H - 2), true); for (let y = 1; y <= s.top; y++) for (let z = 0, o = 1 + PADW + (y + 1) * P2; z < 16; z++, o += 2) for (let x = 0; x < 16; x++, o++) if (WLEV[pad[o]] && pad[o] !== B.water) wedge(x, y, z, o); }
  uploadWater(s);
}
function meshChunk(s) {
  fillPad(s); const top = s.top; for (const b of BUF) b.n = 0; s.lamps = []; if (connOf(s) && s.st === 2 && hypot(s.cx * 16 + 8 - g.cam[0], s.cz * 16 + 8 - g.cam[2]) < 40) reachNow(); s.deep = (s.deep || 0) | (s.st === 2 && s.dirty ? wantDeep(s) : 0); if (s.st !== 2) s.deep = 0; for (let y = 0; y < H + 2; y++) bandO[y] = s.deep >> (max(0, y - 1) >> 4) & 1; dHas = 0; sweep(top, false); cb = BUF[2];
  for (let y = 1; y <= top; y++) for (let z = 0, p = 1 + PADW + (y + 1) * P2; z < 16; z++, p += 2) for (let x = 0; x < 16; x++, p++) {
    const b = pad[p]; if (!b) continue; const kd = KIND[b], e = EMIT[b]; if (!e && kd !== 2 && kd !== 3 && kd < 6) continue; if (!bandO[y + 1] && !sky[p] && !(OPQ[b] && (sky[p + 1] || sky[p - 1] || sky[p + P2] || sky[p + PADW] || sky[p - PADW]))) { dHas |= 1 << (y >> 4); continue; }
    if (e && s.lamps.length < 260 && !(OPQ[pad[p + 1]] && OPQ[pad[p - 1]] && OPQ[pad[p + P2]] && OPQ[pad[p - P2]] && OPQ[pad[p + PADW]] && OPQ[pad[p - PADW]])) s.lamps.push({ x: s.cx * 16 + x + .5, y: y + (b === B.lantern ? .27 : .5), z: s.cz * 16 + z + .5, b });
    if (kd !== 2 && kd !== 3 && kd < 6) continue; const bl = BL[b], t = bl.tint ? 4 : 0, X = x * 256, Y = y * 256, Z = z * 256, wx = s.cx * 16 + x, wz = s.cz * 16 + z;
    if (kd === 3) {
      const still = b === B.crystal, crop = bl.crop, jx = still || crop ? 0 : (hash(wx, 51, wz) - .5) * 110, jz = still || crop ? 0 : (hash(wx, 52, wz) - .5) * 110, hh = b === B.grass ? 200 + hash(wx, 53, wz) * 90 : still || crop ? 250 : bl.tall || 215, r = crop ? 122 : bl.tall ? 124 : 104, f = 1 | (still ? 0 : 2) | t | 16, a0 = hash(wx, 54, wz) * 1.4, nq = b === B.grass || crop ? 3 : 2;
      for (let k = 0; k < nq; k++) { const an = a0 + k * (nq > 2 ? 1.05 : 1.57), dx = cos(an) * r, dz = sin(an) * r, cx = X + 128 + jx, cz = Z + 128 + jz; vert(cx - dx, Y, cz - dz, bl.ls, 6, 0, 16, f); vert(cx + dx, Y, cz + dz, bl.ls, 6, 16, 16, f); vert(cx + dx, Y + hh, cz + dz, bl.ls, 6, 16, 0, f); vert(cx - dx, Y + hh, cz - dz, bl.ls, 6, 0, 0, f); }
    } else if (kd === 8) { cb = BUF[sky[p] ? 0 : 3]; lavaBody(X, Y, Z, p); cb = BUF[2]; } else if (kd === 2) {
      if (KIND[pad[p + 1]] === 2 && KIND[pad[p - 1]] === 2 && KIND[pad[p + P2]] === 2 && KIND[pad[p + PADW]] === 2 && KIND[pad[p - PADW]] === 2) continue;
      const a0 = hash(wx, y, wz) * 3, f = 1 | t | 8 | 16; // loose tufts break up the cube outline
      for (let k = 0; k < 2; k++) { const an = a0 + k * 1.57, dx = cos(an) * 190, dz = sin(an) * 190, cx = X + 128, cz = Z + 128, tl = (hash(wx, y + 7, wz) - .5) * 120; vert(cx - dx, Y - 46 + tl, cz - dz, bl.ls, 6, 0, 16, f); vert(cx + dx, Y - 46 - tl, cz + dz, bl.ls, 6, 16, 16, f); vert(cx + dx, Y + 300 - tl, cz + dz, bl.ls, 6, 16, 0, f); vert(cx - dx, Y + 300 + tl, cz - dz, bl.ls, 6, 0, 0, f); }
    } else if (kd === 6) { boxModel(X, Y, Z, 80, 0, 80, 176, 130, 176, bl.ls); boxModel(X, Y, Z, 98, 130, 98, 158, 152, 158, LAYERS.iron); boxModel(X, Y, Z, 120, 152, 120, 136, 190, 136, LAYERS.iron); }
    else for (const q of bl.link === 2 ? fenceOf(p) : bl.wire ? wireOf(p, bl) : bl.mdl) boxModel(X, Y, Z, q[0], q[1], q[2], q[3], q[4], q[5], LAYERS[q[6]]);
  }
  if (s.aqua) for (let i = 0; i < s.aqua.length; i += 4) { const x = s.aqua[i], y = s.aqua[i + 1], z = s.aqua[i + 2], k = s.aqua[i + 3]; if (y >= H || !WLEV[pad[x + 1 + (z + 1) * PADW + (y + 1) * P2]]) continue; const l = LAYERS[['kelp', 'seagrass', 'fanr', 'fano', 'fanv'][k]], a0 = k ? hash(x, y, z) * 1.5 : .6, X = x * 256 + 128, Y = y * 256, Z = z * 256 + 128, f = k ? 1 | 2 | 16 : 1 | 16; for (let q = 0; q < 2; q++) { const dx = cos(a0 + q * 1.57) * 118, dz = sin(a0 + q * 1.57) * 118; vert(X - dx, Y, Z - dz, l, 6, 0, 16, f); vert(X + dx, Y, Z + dz, l, 6, 16, 16, f); vert(X + dx, Y + 256, Z + dz, l, 6, 16, 0, f); vert(X - dx, Y + 256, Z - dz, l, 6, 0, 0, f); } }
  s.deepHas = dHas; s.dirty = false; uploadMesh(s); meshWater(s, true); s.st = 2;
}
// running water: each corner takes the mean height of the four cells that meet there, so the surface slopes
function cornerH(o) { let s = 0, n = 0; for (const k of [o, o - 1, o - PADW, o - PADW - 1]) { const b = pad[k]; if (WLEV[b]) { if (WLEV[pad[k + P2]]) return 256; if (b === B.water) return 230; s += WLEV[b] / 8 * 230; n++; } } if (!n) return 0; for (const k of [o, o - 1, o - PADW, o - PADW - 1]) if (KIND[pad[k]] === 0) n += .6; return max(9, round(s / n)); }
function wedge(x, y, z, o) {
  const h00 = cornerH(o), h10 = cornerH(o + 1), h01 = cornerH(o + PADW), h11 = cornerH(o + PADW + 1), X = x * 256, Y = y * 256, Z = z * 256, E = X + 256, S = Z + 256, l = LAYERS.water, f = 32 | 128, V = (a, b, c, n) => vert(a, b, c, l, n, 0, 0, f), out = b => !OPQ[b] && !WLEV[b] && KIND[b] !== 5;
  if (!WLEV[pad[o + P2]] ) { V(X, Y + h01, S, 2); V(E, Y + h11, S, 2); V(E, Y + h10, Z, 2); V(X, Y + h00, Z, 2); }
  if (out(pad[o - P2])) { V(X, Y, Z, 3); V(E, Y, Z, 3); V(E, Y, S, 3); V(X, Y, S, 3); }
  if (out(pad[o + 1])) { V(E, Y, S, 0); V(E, Y, Z, 0); V(E, Y + h10, Z, 0); V(E, Y + h11, S, 0); } if (out(pad[o - 1])) { V(X, Y, Z, 1); V(X, Y, S, 1); V(X, Y + h01, S, 1); V(X, Y + h00, Z, 1); }
  if (out(pad[o + PADW])) { V(X, Y, S, 4); V(E, Y, S, 4); V(E, Y + h11, S, 4); V(X, Y + h01, S, 4); } if (out(pad[o - PADW])) { V(E, Y, Z, 5); V(X, Y, Z, 5); V(X, Y + h00, Z, 5); V(E, Y + h10, Z, 5); }
}
function wireOf(p, bl) { const t = bl.s, m = [bl.mdl[0]], w = b => b === B.wire || b === B.wireon; for (const [d, i] of [[1, 0], [-1, 1], [PADW, 2], [-PADW, 3]]) { const q = p + d, up = w(pad[q + P2]); if (!(CONN[pad[q]] || up || w(pad[q - P2]))) continue; m.push([[150, 0, 112, 256, 12, 144, t], [0, 0, 112, 106, 12, 144, t], [112, 0, 150, 144, 12, 256, t], [112, 0, 0, 144, 12, 106, t]][i]); if (up) m.push([[246, 0, 112, 256, 256, 144, t], [0, 0, 112, 10, 256, 144, t], [112, 0, 246, 144, 256, 256, t], [112, 0, 0, 144, 256, 10, t]][i]); } if (CONN[pad[p + P2]] === 2 || CONN[pad[p + P2]] === 1) m.push([112, 0, 112, 144, 256, 144, t]); return m; }
const joins = b => OPQ[b] || BL[b].link, POST = [96, 0, 96, 160, 256, 160, 'pole'];
function fenceOf(p) { // rails run only toward something they can meet
  const m = [POST]; for (const [d, a, b] of [[1, 160, 256], [-1, 0, 96]]) { if (joins(pad[p + d])) m.push([a, 96, 112, b, 140, 144, 'pole'], [a, 192, 112, b, 236, 144, 'pole']); if (joins(pad[p + d * PADW])) m.push([112, 96, a, 144, 140, b, 'pole'], [112, 192, a, 144, 236, b, 'pole']); } return m;
}
function lavaBody(X, Y, Z, o) {
  const ch = q => { let s = 0, n = 0; for (const k of [q, q - 1, q - PADW, q - PADW - 1]) { const b = pad[k], L = LLEV[b]; if (L) { if (LLEV[pad[k + P2]]) return 256; if (b === B.lava) return 226; s += L / 8 * 226; n++; } } return n ? max(14, round(s / n)) : 0; }, a = ch(o), b = ch(o + 1), c = ch(o + PADW), d = ch(o + PADW + 1), E = X + 256, S = Z + 256, l = LAYERS.lava, V = (x, y, z, n) => vert(x, y, z, l, n, 0, 0, 0), out = q => !OPQ[pad[q]] && !LLEV[pad[q]];
  if (!LLEV[pad[o + P2]]) { V(X, Y + c, S, 2); V(E, Y + d, S, 2); V(E, Y + b, Z, 2); V(X, Y + a, Z, 2); } if (out(o - P2)) { V(X, Y, Z, 3); V(E, Y, Z, 3); V(E, Y, S, 3); V(X, Y, S, 3); }
  if (out(o + 1)) { V(E, Y, S, 0); V(E, Y, Z, 0); V(E, Y + b, Z, 0); V(E, Y + d, S, 0); } if (out(o - 1)) { V(X, Y, Z, 1); V(X, Y, S, 1); V(X, Y + c, S, 1); V(X, Y + a, Z, 1); } if (out(o + PADW)) { V(X, Y, S, 4); V(E, Y, S, 4); V(E, Y + d, S, 4); V(X, Y + c, S, 4); } if (out(o - PADW)) { V(E, Y, Z, 5); V(X, Y, Z, 5); V(X, Y + a, Z, 5); V(E, Y + b, Z, 5); }
}
function boxModel(X, Y, Z, x0, y0, z0, x1, y1, z1, l) {
  const F = [[[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], [[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]], [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]]], UV = [[0, 16], [16, 16], [16, 0], [0, 0]];
  F.forEach((q, n) => q.forEach((p, i) => vert(X + p[0], Y + p[1], Z + p[2], l, n, UV[i][0], UV[i][1], 1)));
}

// ───────── streaming ─────────
let ringOrder = [];
function setRing(R) { ringOrder = []; for (let z = -R - 1; z <= R + 1; z++) for (let x = -R - 1; x <= R + 1; x++) ringOrder.push([x, z, hypot(x, z)]); ringOrder.sort((a, b) => a[2] - b[2]); ringOrder.R = R; }
function stream(px, pz, ms_) { // returns share of chunks ready
  const t0 = performance.now(), cx = floor(px / 16), cz = floor(pz / 16), R = ringOrder.R; let need = 0, have = 0;
  for (const s of slots) if (s.dirty && s.st === 2) { meshChunk(s); }
  for (let n = 0; n < 1; n++) { let o = null; for (const s of slots) if (s.wet && s.st === 2 && (!o || s.wet < o.wet)) o = s; if (o) meshWater(o); } // moving water redraws the longest-waiting pieces first
  for (const [x, z] of ringOrder) {
    const X = cx + x, Z = cz + z, inner = max(abs(x), abs(z)) <= R; if (inner) need++;
    if (ready(X, Z) && slotAt(X, Z).st === 2) { if (inner) have++; continue; }
    if (performance.now() - t0 > ms_) continue;
    if (!ready(X, Z)) genChunk(X, Z);
    if (!inner) continue; let ok = true;
    for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) if (!ready(X + i, Z + j)) { if (performance.now() - t0 > ms_) ok = false; else genChunk(X + i, Z + j); }
    if (!ok || performance.now() - t0 > ms_) continue; settle(slotAt(X, Z)); meshChunk(slotAt(X, Z)); have++;
  }
  tendSight(px, pz); return have / need;
}
