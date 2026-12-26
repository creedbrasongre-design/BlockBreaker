// ───────── game state ─────────
const DAY = 960, g = { eye: [0, 60, 0], look: [0, 0, 1], cam: [0, 60, 0], fwd: [0, 0, -1], right: [1, 0, 0], up: [0, 1, 0], fov: 1.25, t: 0, sun: [0, 1, 0], key: [0, 1, 0], keyCol: [1, 1, 1], night: 0, day: 1, under: false, mist: .004, lights: [], hurt: 0, flash: 0, gain: 1, snap: true };
const pl = { x: 0, y: 60, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, pitch: 0, ground: false, fly: false, hp: 10, air: 10, bob: 0, stepD: 0, swing: 0, safe: 0, sx: 0, sy: 0, sz: 0, lastHit: 0 };
const set = { quality: 'Auto', fov: 74, sens: 1, vol: .7, mus: .5, hop: false, view: 0 };
let mode = 'title', build = false, tod = .055, inv = {}, hot = [], sel = 0, kindled = {}, seed = 7, target = null, mine = 0, mineKey = '', ents = [], parts = [], beams = [], started = false;
const keys = {}, inp = { mx: 0, mz: 0, jump: false, mine: false, use: false, tap: null };
const eye = 1.62, HW = .3, TALL = 1.8;
const cnt = id => build && (!isI(id) || (id >= 259 && id < 263) || id > 335) ? 99 : inv[id] || 0;
function give(id, n = 1) { if (!id) return; inv[id] = (inv[id] || 0) + n; if (inv[id] <= 0) delete inv[id]; if (n > 0 && (!isI(id) || INHAND.has(id)) && !hot.includes(id)) { const i = hot.findIndex(h => !h); if (i >= 0 && i < 9) hot[i] = id; } if (n > 0 && WEAR[id] && !wornIn(WEAR[id])) gear[WEAR[id]] = +id; if (!build) { hot = hot.map(h => h && !inv[h] ? 0 : h); tidyGear(); } uiDirty = true; }
let uiDirty = true;

// ───────── sky clock ─────────
function sunClock() {
  const a = tod < .62 ? tod / .62 * PI : PI + (tod - .62) / .38 * PI, s = norm3([cos(a), sin(a) * .88, sin(a) * .42 + .1]); g.sun = s; const el = s[1]; g.day = sstep(-.06, .03, el); g.night = 1 - sstep(-.16, .02, el);
  const am = d => 1 / (max(d, 0) + .15 * Math.pow(max(Math.asin(clamp(d, 0, 1)) * 57.3, 0) + 3.885, -1.253));
  if (el > -.03) { const m = am(el), T = [.0464 + .0066 + .008, .108 + .0066 + .022, .265 + .0066 + .001], k = 10 * sstep(-.03, .05, el); g.key = el < .035 ? norm3([s[0], .035, s[2]]) : s; g.keyCol = T.map((t, i) => k * exp(-t * m) * [1.0, .96, .92][i]); }
  else { const n = s.map(v => -v), k = .30 * sstep(-.03, -.22, el); g.key = norm3([n[0], max(n[1], .06), n[2]]); g.keyCol = [.52 * k, .70 * k, 1 * k]; }
  if (WX.v) { const k = 1 - .93 * WX.v; g.keyCol = g.keyCol.map(v => v * k); } const h = tod * 24; g.mist = .0016 + .0075 * Math.exp(-(((tod < .5 ? tod : tod - 1) - .03) ** 2) / .0028) + .004 * Math.exp(-((tod - .6) ** 2) / .003) + .003 * g.night + .003 * WX.v;
}

// ───────── bodies and collision ─────────
function hits(x, y, z, hw, h) { for (let a = floor(x - hw); a <= floor(x + hw - 1e-6); a++) for (let b = floor(y); b <= floor(y + h - 1e-6); b++) for (let c = floor(z - hw); c <= floor(z + hw - 1e-6); c++) if (SOLID[getB(a, b, c)]) return true; return false; }
function moveBody(e, dx, dy, dz, hw, h, hop) {
  const n = ceil(max(abs(dx), abs(dy), abs(dz)) / .4) || 1; dx /= n; dy /= n; dz /= n; e.wall = false;
  for (let i = 0; i < n; i++) {
    if (dy) { if (!hits(e.x, e.y + dy, e.z, hw, h)) { e.y += dy; e.ground = false; } else { if (dy < 0) { const y = floor(e.y + dy) + 1; if (!hits(e.x, y, e.z, hw, h) && y <= e.y + 1e-4) e.y = y; e.ground = true; } e.vy = 0; dy = 0; } }
    for (const [k, d] of [['x', dx], ['z', dz]]) { if (!d) continue; const X = k === 'x' ? e.x + d : e.x, Z = k === 'z' ? e.z + d : e.z; if (!hits(X, e.y, Z, hw, h)) { e.x = X; e.z = Z; } else { e.wall = true; if (hop && e.ground && !(e !== pl && BL[getB(floor(X + Math.sign(d) * hw * (k === 'x' ? 1 : 0)), floor(e.y), floor(Z + Math.sign(d) * hw * (k === 'z' ? 1 : 0)))].link) && !hits(e.x, e.y + 1.05, e.z, hw, h) && !hits(X, e.y + 1.05, Z, hw, h)) { e.vy = 8.1; e.ground = false; } } }
  }
}
function ray(o, d, R) {
  let x = floor(o[0]), y = floor(o[1]), z = floor(o[2]), px = x, py = y, pz = z; const s = d.map(Math.sign), iv = d.map(v => 1 / max(abs(v), 1e-7)), t = [0, 1, 2].map(i => ((s[i] > 0 ? floor(o[i]) + 1 - o[i] : o[i] - floor(o[i]))) * iv[i]); let dist = 0;
  for (let i = 0; i < 80; i++) { const b = getB(x, y, z); if (b && KIND[b] !== 4 && KIND[b] !== 8) return { x, y, z, px, py, pz, b, d: dist }; px = x; py = y; pz = z; const m = t[0] < t[1] ? (t[0] < t[2] ? 0 : 2) : t[1] < t[2] ? 1 : 2; dist = t[m]; if (dist > R) return null; t[m] += iv[m]; if (m === 0) x += s[0]; else if (m === 1) y += s[1]; else z += s[2]; }
  return null;
}

// ───────── drawing little models out of boxes ─────────
function bx(p, yaw, off, size, rx, col, em = 0, side = -1, topL = side, tint = 0, cut = 0, piv = 0, rz = 0) {
  const c = cos(yaw), s = sin(yaw), a = cos(rx), b = sin(rx), e = cos(rz), f = sin(rz); // R = Ry·Rx·Rz
  const R = [[c * e + s * b * f, -c * f + s * b * e, s * a], [a * f, a * e, -b], [-s * e + c * b * f, s * f + c * b * e, c * a]];
  const o = [c * off[0] + s * off[2], off[1], -s * off[0] + c * off[2]], m = new Float32Array(12);
  for (let i = 0; i < 3; i++) { m[i * 4] = R[i][0] * size[0]; m[i * 4 + 1] = R[i][1] * size[1]; m[i * 4 + 2] = R[i][2] * size[2]; m[i * 4 + 3] = p[i] - g.cam[i] + o[i] + R[i][1] * piv; }
  box(m, col, em, side, topL, tint, cut);
}
const sq = c => c.map(v => v * v); // authored in display colour
const TINTC = [.30, .62, .10];

// ───────── creatures ─────────
const ld = (x, y, z) => { const l = getL(floor(x), floor(y), floor(z)); return { b: max(l >> 12, l >> 8 & 15, l >> 4 & 15), s: l & 15 }; };
function groundAt(x, z, y0 = H - 2) { let y = y0; while (y > 1 && !SOLID[getB(x, y, z)]) y--; return y; }
let spawnT = 0;
let bornAt = 0;
const mk = (k, x, y, z, o) => Object.assign({ k, x, y, z, vx: 0, vy: 0, vz: 0, yaw: Math.random() * 6, want: Math.random() * 6, t: Math.random() * 9, think: 0, walk: 0, born: g.t, hurtT: 0 }, o);
const turn = (a, b, k) => { let d = (b - a) % (2 * PI); if (d > PI) d -= 2 * PI; if (d < -PI) d += 2 * PI; return a + d * min(1, k); };
function burst(x, y, z, col, n, sp = 2.4, em = 0, sz = .09, life = .9, grav = 14) { for (let i = 0; i < n && parts.length < 700; i++) parts.push({ x: x + (Math.random() - .5) * .7, y: y + (Math.random() - .5) * .7, z: z + (Math.random() - .5) * .7, vx: (Math.random() - .5) * sp, vy: Math.random() * sp * .9, vz: (Math.random() - .5) * sp, c: col.map(v => v * (.75 + Math.random() * .45)), em, s: sz * (.5 + Math.random()), l: life * (.5 + Math.random() * .7), g: grav, t: 0 }); }
function dropItem(id, x, y, z) { ents.push(mk('item', x, y, z, { id, w: .12, h: .24, vx: (Math.random() - .5) * 2, vy: 2.6, vz: (Math.random() - .5) * 2 })); }
function updEnts(dt) {
  for (const e of ents) {
    e.t += dt; e.think -= dt; e.hurtT = max(0, e.hurtT - dt); if (e.net) { puppet(e, dt); continue; } tg = nearest(e); const dx = tg.x - e.x, dz = tg.z - e.z, dy = tg.y + 1 - e.y, d = hypot(dx, dz);
    if (e.k !== 'folk' && d > 74 || e.y < -5 || !ready(floor(e.x) >> 4, floor(e.z) >> 4)) { if (e.k !== 'boat' && e.k !== 'cart') e.dead = e.k !== 'item' || d > 74; continue; }
    if (pl.ride === e && e.k === 'pony') { if (e.hp <= 0) { e.dead = true; pl.ride = null; beastDie(e); } continue; } if (moreMind(e, dt)) continue;
    if (e.k === 'moth') {
      if (e.think < 0) { e.think = 1 + Math.random() * 2; e.want = Math.random() * 6.28; e.up = (Math.random() - .45) * 1.2; const lamp = g.lights.find(l => !l.moth && !l.held && hypot(l.x - e.x, l.y - e.y, l.z - e.z) < 14); if (lamp) { e.want = Math.atan2(lamp.x - e.x, lamp.z - e.z) + (Math.random() - .5) * 1.6; e.up = clamp(lamp.y + .8 - e.y, -1, 1); } }
      e.yaw = turn(e.yaw, e.want, dt * 2.5); const gy = getB(floor(e.x), floor(e.y - 1.4), floor(e.z)); const sp = 1.5; moveBody(e, sin(e.yaw) * sp * dt, (e.up + (gy ? .9 : 0) + sin(e.t * 5) * .4) * dt, cos(e.yaw) * sp * dt, .15, .3); if (e.wall) e.want += 2; if (g.day > .7 && ld(e.x, e.y, e.z).s > 10 && e.t > 12) e.dead = true; continue;
    }
    if (otherMind(e, dt, dx, dy, dz, d)) continue; if (e.k === 'brinecoil' || e.k === 'veilray' || e.k === 'ashwing' || e.k === 'rimeling' || e.k === 'emberjelly' || e.k === 'magmaw') { foeMind(e, dt, dx, dy, dz, d); continue; }
    const wet = inWater(e.x, e.y + .3, e.z); if (tilted() && e.k === 'item' && !wet) { const q = frameNow()[1]; e.fell = (e.fell || 0) + dt; if (e.fell < 1.1) { e.vx += q[0] * 24 * dt; e.vy += q[1] * 24 * dt; e.vz += q[2] * 24 * dt; } else e.vx = e.vy = e.vz = 0; } else e.vy -= (wet ? 4 : 24) * dt; if (wet) e.vy = max(e.vy, -1) + 12 * dt;
    if (e.k === 'item') { const w = hypot(dx, dy - .6, dz); if (e.t - 0 > 0 && g.t - e.born > .5 && w < 2.6 && pl.hp > 0) { const k = 9 * dt / max(w, .2); e.x += dx * k; e.y += (dy - .5) * k; e.z += dz * k; e.vy = 0; if (w < .7) { e.dead = true; give(e.id); play('cloth', { v: .4, r: 1.5 }) || tone(520, .1, .06, 'triangle', 900); } continue; } e.vx *= 1 - 3 * dt; e.vz *= 1 - 3 * dt; moveBody(e, e.vx * dt, e.vy * dt, e.vz * dt, .12, .24); if (g.t - e.born > 180) e.dead = true; continue; }
    let sp = 0;
    if (e.k === 'moss') { if (e.think < 0) { e.think = 2 + Math.random() * 5; e.go = Math.random() < .55; e.want = Math.random() * 6.28; } if (e.scare > 0) { e.scare -= dt; e.go = true; } sp = e.go ? (e.scare > 0 ? 2.6 : .75) : 0; e.yaw = turn(e.yaw, e.want, dt * 1.6); }
    if (e.k in BEASTS) sp = beastMind(e, dt, dx, dz, d); if (e.k === 'folk') { sp = folkMind(e, dt, dx, dz, d); if (e.dead) continue; } if (e.k === 'puff') sp = e.go && !e.ground ? (e.scare ? 4.4 : 1.7) : 0;
    if (isFoe(e)) { sp = foeMind(e, dt, dx, dy, dz, d); if (sp === null) continue; }
    e.vx = lerp(e.vx, sin(e.yaw) * sp, min(1, dt * 6)); e.vz = lerp(e.vz, cos(e.yaw) * sp, min(1, dt * 6)); if (e.knock) { e.vx += e.knock[0]; e.vz += e.knock[1]; e.vy = 5; e.knock = 0; }
    moveBody(e, e.vx * dt, e.vy * dt, e.vz * dt, e.w, e.h, true); if (e.wall && e.ground && e.k === 'moss') e.want += dt * 3; e.walk += hypot(e.vx, e.vz) * dt;
    if (e.hp <= 0) { e.dead = true; if (isFoe(e)) endFoe(e); else if (e.k in BEASTS) beastDie(e); else burst(e.x, e.y + .5, e.z, [.4, .5, .25], 16); }
  }
  tg = pl; if (NET.on) for (const e of ents) if (e.dead && e.id && e.k !== 'item' && !e.net) netOp(['x', e.id, e.hp <= 0 ? 1 : 0]); ents = ents.filter(e => !e.dead);
  for (const p of parts) { p.t += dt; if (TL.d && p.g > 0) { const q = frameNow()[1]; p.vx += q[0] * p.g * dt; p.vy += q[1] * p.g * dt; p.vz += q[2] * p.g * dt; } else p.vy -= p.g * dt; const nx = p.x + p.vx * dt, ny = p.y + p.vy * dt, nz = p.z + p.vz * dt; if (p.g > 0 && SOLID[getB(floor(nx), floor(ny), floor(nz))]) { p.vx *= .5; p.vz *= .5; p.vy = 0; } else { p.x = nx; p.y = ny; p.z = nz; } } parts = parts.filter(p => p.t < p.l);
  // drifting life: fireflies by night, falling leaves by day
  if (parts.length < 260 && Math.random() < dt * (24 + (g.gust || 0) * 46)) { const x = pl.x + (Math.random() - .5) * 38, z = pl.z + (Math.random() - .5) * 38, y = pl.y + Math.random() * 11 - 1, b = getB(floor(x), floor(y), floor(z)); if (KIND[b] === 2 && !getB(floor(x), floor(y) - 1, floor(z))) parts.push({ x, y: y - 1, z, vx: .3 + (g.gust || 0) * 3.4, vy: -.7, vz: .2 + (g.gust || 0) * 1.5, c: b === B.leaf ? [.24, .42, .08] : sq(BL[b].avg), em: 0, s: .09, l: 7, g: .02, t: 0, leaf: 1 }); else if (!b && g.night > .5 && y < pl.y + 5 && ld(x, y, z).s > 7) parts.push({ x, y, z, vx: (Math.random() - .5) * .7, vy: .1, vz: (Math.random() - .5) * .7, c: [.75, 1, .25], em: 1, s: .045, l: 5, g: 0, t: 0, fly: 1 }); }
}
function drawEnts() {
  for (const e of ents) {
    const p = [e.x, e.y, e.z], hb = e.hurtT > 0 ? .5 : 0; if (hypot(e.x - g.cam[0], e.z - g.cam[2]) > 60 && e.k !== 'boat') continue; if (drawMore(e, p)) continue; if (drawWild(e, p, hb)) continue; if (e.k in BEASTS) { drawBeast(e, p, hb); continue; } if (e.k === 'folk') { drawFolk(e, p); continue; } const sw = sin(e.walk * 7), C = c => { const q = sq(c); return [min(1, q[0] + hb), q[1] * (1 - hb), q[2] * (1 - hb)]; };
    if (e.k === 'moss') { const sh = C([.42, .40, .34]), sk = C([.62, .66, .44]), y = e.yaw, br = sin(e.t * 1.4) * .012;
      for (const [a, b, s] of [[-.3, .36, 1], [.3, .36, -1], [-.3, -.36, -1], [.3, -.36, 1]]) bx(p, y, [a, .3, b], [.2, .34, .22], sw * s * .5, sk, 0, -1, -1, 0, 0, -.15);
      bx(p, y, [0, .47 + br, 0], [.86, .36, 1.12], 0, sh, 0, LAYERS.moss, LAYERS.moss); bx(p, y, [0, .72 + br, -.02], [.66, .2, .84], 0, C(TINTC), 0, LAYERS.turf, LAYERS.turf, 1); bx(p, y, [.1, .98, .1], [.36, .36, .01], 0, [1, 1, 1], 0, LAYERS.bell, LAYERS.bell, 0, 1); bx(p, y, [-.16, .95, -.22], [.01, .34, .34], 0, [1, 1, 1], 0, LAYERS.moonp, LAYERS.moonp, 0, 1);
      const nod = e.go ? 0 : max(0, sin(e.t * .7)) * .3; bx(p, y, [0, .52 - nod * .6, .72], [.34, .3, .36], nod, sk); for (const s of [-1, 1]) { bx(p, y, [s * .175, .58 - nod * .6, .78], [.02, .08, .08], 0, [.01, .01, .02]); bx(p, y, [s * .188, .6 - nod * .6, .795], [.01, .03, .03], 0, [1, 1, 1]); } bx(p, y, [0, .42, -.66], [.12, .12, .24], .5, sk); }
    else if (e.k === 'moth') { const c = [[1, .72, .3], [.35, .85, 1], [1, .45, .8]][e.hue], f = sin(e.t * 17) * .9; bx(p, e.yaw, [0, .15, 0], [.07, .08, .26], 0, [.5, .42, .36], .2, -1, -1, -1); for (const s of [-1, 1]) { bx(p, e.yaw, [s * (.03 + .13 * cos(f)), .17 + .13 * sin(f), .02], [.27, .015, .26], 0, c, .55, -1, -1, -1, 0, 0, s * f); bx(p, e.yaw, [s * (.03 + .09 * cos(f)), .16 + .09 * sin(f), -.16], [.18, .015, .16], 0, c, .4, -1, -1, -1, 0, 0, s * f); } }
    else if (e.k === 'item') { const y = e.t * 1.7, q = [e.x, e.y + .2 + sin(e.t * 2.4) * .06, e.z]; itemBox(q, y, e.id, .26); }
  }
  for (const p of parts) { const f = p.t / p.l, s = p.s * (p.leaf ? 1 : p.fly ? sin(f * PI) * (.6 + .4 * sin(p.t * 5 + p.x)) : 1 - f * .7); if (s < .004) continue; const m = new Float32Array(12); if (p.leaf) return bxLeaf(p, s), drawRest(parts.indexOf(p) + 1); m[0] = m[5] = m[10] = s; m[3] = p.x - g.cam[0]; m[7] = p.y - g.cam[1]; m[11] = p.z - g.cam[2]; box(m, p.c, p.em, -1, -1, -1); }
}
function bxLeaf(p, s) { bx([p.x + sin(p.t * 2 + p.z) * .4, p.y, p.z], p.t * 2, [0, 0, 0], [s, .01, s * 1.4], sin(p.t * 3 + p.x) * .9, p.c, 0, -1, -1, -1); }
function drawRest(i) { for (; i < parts.length; i++) { const p = parts[i], f = p.t / p.l, s = p.s * (p.leaf ? 1 : p.fly ? sin(f * PI) * (.6 + .4 * sin(p.t * 5 + p.x)) : 1 - f * .7); if (s < .004) continue; if (p.leaf) { bxLeaf(p, s); continue; } const m = new Float32Array(12); m[0] = m[5] = m[10] = s; m[3] = p.x - g.cam[0]; m[7] = p.y - g.cam[1]; m[11] = p.z - g.cam[2]; box(m, p.c, p.em, -1, -1, -1); } }
function itemBox(q, y, id, s) { if (isI(id)) { const c = ITEMC[id] || [1, .3, .04]; bx(q, y, [0, 0, 0], [s * .5, s * .8, s * .5], .4, c, id === 103 ? .8 : 0); return; } const b = BL[id]; if (b.kind === 3) bx(q, y, [0, 0, 0], [s * 1.3, s * 1.3, .012], 0, TINTC, 0, b.ls, b.ls, b.tint ? 1 : 0, 1); else bx(q, y, [0, 0, 0], b.kind === 6 ? [s * .6, s * .8, s * .6] : [s, s, s], 0, b.tint ? TINTC : [1, 1, 1], 0, b.ls, b.lt, b.tint ? 1 : 0, b.kind === 2 ? 1 : 0); }

// ───────── player ─────────
const heldLight = () => { for (const id of [hot[sel], offId()]) if (id && !isI(id) && EMIT[id] && cnt(id)) return BL[id]; return null; };
function hurtPlayer(n, dx = 0, dz = 0) { if (build || mode !== 'play' || g.t - pl.lastHit < .5) return; if (dx || dz) { n *= DF().dmg; if (!n) return; n = max(1, round(shield(n))); } pl.hp -= n; pl.lastHit = g.t; g.hurt = 1; const d = hypot(dx, dz) || 1; pl.vx += dx / d * 7; pl.vz += dz / d * 7; if (dx || dz) pl.vy = 4; play('thump', { v: .9, r: .8 }) || thud(260, 1, .25, .7, 'lowpass', .4); uiDirty = true; if (pl.hp <= 0) die(); }
function die() { mode = 'dead'; document.exitPointerLock && document.exitPointerLock(); showPanel('dead'); }
function respawn() { const k = Object.values(kindled).pop(); const p = k ? [k[0] + 2.5, k[1] - 1, k[2] + 2.5] : [pl.sx, pl.sy, pl.sz]; Object.assign(pl, { x: p[0], y: p[1], z: p[2], vx: 0, vy: 0, vz: 0, hp: 10, air: 10, safe: 0 }); food = max(food, 5); ents = ents.filter(e => !isFoe(e)); pl.ride = null; g.snap = true; g.hurt = 0; bornAt = g.t; uiDirty = true; }
function updPlayer(dt) {
  if (tilted() || curled()) return tiltPlayer(dt); if (pl.ride) return pl.ride.k === 'boat' ? rideBoat(dt) : rideOther(dt);
  const f = [sin(pl.yaw), cos(pl.yaw)], free = mode === 'play'; let mx = 0, mz = 0;
  if (free) { mx = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0) + inp.mx; mz = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0) + inp.mz; } const ml = hypot(mx, mz); if (ml > 1) { mx /= ml; mz /= ml; }
  const jump = free && (keys.Space || inp.jump), down = free && (keys.KeyC || keys.ControlLeft), run = keys.ShiftLeft || keys.ShiftRight || inp.run || (ml > .92 && inp.touch);
  const wet = inWater(pl.x, pl.y + .4, pl.z), glide = !wet && !pl.fly && !pl.ground && inv[260] && pl.vy < -1 && free && (keys.Space || inp.jump); pl.glide = glide; pl.sub = inWater(...g.eye);
  let sp = pl.fly ? (run ? 22 : 11) : wet ? 3.4 : down ? 2 : run && mz > 0 && (build || food > 1) ? 6.6 : 4.5; if (wornIn('feet') === 113 && !pl.fly && !wet) sp *= 1.1; if (fx.speed > 0 && !wet) sp *= 1.4; if (pl.slow > 0) { pl.slow -= dt; sp *= .5; } const climb = !pl.fly && (isLadder(getB(floor(pl.x), floor(pl.y + .2), floor(pl.z))) || isLadder(getB(floor(pl.x), floor(pl.y + 1), floor(pl.z)))); const wx = (f[0] * mz - f[1] * mx) * sp, wz = (f[1] * mz + f[0] * mx) * sp, ac = min(1, dt * (pl.fly ? 6 : pl.ground ? 12 : wet ? 5 : 3.2)); pl.vx = lerp(pl.vx, wx, ac); pl.vz = lerp(pl.vz, wz, ac);
  if (pl.fly) pl.vy = lerp(pl.vy, ((jump ? 1 : 0) - (down ? 1 : 0)) * (run ? 16 : 9), min(1, dt * 8));
  else if (wet) { pl.vy = lerp(pl.vy, jump ? 4.2 : down ? -3.5 : -1.1, min(1, dt * 5)); if (jump && pl.wall) pl.vy = 6; }
  else if (climb) { pl.vy = jump || mz > .3 ? 3.4 : down ? 0 : -2.2; }
  else if (glide) { pl.vy = lerp(pl.vy, -2.1, min(1, dt * 6)); pl.vx = lerp(pl.vx, f[0] * 9.5, min(1, dt * 1.6)); pl.vz = lerp(pl.vz, f[1] * 9.5, min(1, dt * 1.6)); }
  else { pl.vy -= 25 * dt; if (jump && pl.ground) { pl.vy = fx.leap > 0 ? 11.6 : 8.2; pl.ground = false; } }
  const fall = pl.vy, was = pl.ground; let mxd = pl.vx * dt, mzd = pl.vz * dt;
  if (down && pl.ground && !pl.fly) { if (!hits(pl.x + mxd, pl.y - .6, pl.z, HW, .5)) mxd = 0; if (!hits(pl.x + mxd, pl.y - .6, pl.z + mzd, HW, .5)) mzd = 0; }
  pl.ground = false; if (!ready(floor(pl.x) >> 4, floor(pl.z) >> 4)) return; const x0_ = pl.x, z0_ = pl.z; moveBody(pl, mxd, pl.vy * dt, mzd, HW, TALL, set.hop && ml > .3 && !wet); if (pl.y > H + 12) pl.y = H + 12;
  if (pl.ground && !was && fall < -3 && !down && getB(floor(pl.x), floor(pl.y - .2), floor(pl.z)) === B.bounce) { pl.vy = min(17, max(9, -fall * .92)); pl.ground = false; play('squish', { v: .7, r: .8 }); play('soft', { v: .6, r: 1.3 }); burst(pl.x, pl.y + .1, pl.z, [1, .5, .3], 8, 2, .2, .07); }
  if (pl.ground && !was) { if (fall < -13 && !wet) { const f_ = wornIn('feet'), k_ = ({ 113: 0, 315: .7, 316: .55, 317: .4 }[f_] ?? 1) * (1 - ch(f_, 'feather') * .28) * (fx.leap > 0 ? .3 : 1) * (pl.soft ? 0 : 1); if (f_) wear(f_, 6); hurtPlayer(floor((-fall - 11) / 2 * k_)); } if (fall < -4) { const u = getB(floor(pl.x), floor(pl.y - .2), floor(pl.z)); if (u) hitSnd(u, .8); pl.dip = min(.22, -fall * .014); } if (pl.fly && down) pl.fly = false; }
  pl.dip = lerp(pl.dip || 0, 0, min(1, dt * 9)); pl.hs = lerp(pl.hs || 0, hypot(pl.x - x0_, pl.z - z0_) / max(dt, .001), min(1, dt * 25)); const hs = min(pl.hs, hypot(pl.vx, pl.vz)); if (pl.ground && hs > .6) { pl.bob += hs * dt * 1.75; stepBody(dt, hs); }
  pl.amp = lerp(pl.amp || 0, pl.ground && hs > .6 ? min(1, hs / 5) : 0, min(1, dt * 7)); pl.crouch = lerp(pl.crouch || 0, down && !pl.fly && !wet ? .28 : 0, min(1, dt * 12));
  vitals(dt, free);
}
function vitals(dt, free) {
  if (!build && free) { if (pl.sub && !(fx.gill > 0)) { pl.air -= dt; if (pl.air < 0) { pl.air = 1.4; hurtPlayer(1); } uiDirty = true; } else if (pl.air < 10) { pl.air = min(10, pl.air + dt * 5); uiDirty = true; } if (g.t - pl.lastHit > 6 && pl.hp < 10 && food > 3) { pl.regen = (pl.regen || 0) + dt; if (pl.regen > 2) { pl.regen = 0; pl.hp++; food -= .12; uiDirty = true; } } if (getB(floor(pl.x), floor(pl.y - .1), floor(pl.z)) === B.magma && !(fx.fire > 0)) hurtPlayer(2); }
}
function breakBlock(t) {
  const b = t.b, own = placedBy(t.x, t.y, t.z); if (b === B.well) delete wells[wellKey(t.x, t.y, t.z)]; if (b === B.trunk) { const e_ = edits.get(ckey(t.x >> 4, t.z >> 4)); lostBlock.own = e_ && e_.has((t.x & 15) | (t.z & 15) << 4 | t.y << 8); } setBlock(t.x, t.y, t.z, 0); if (b === B.bell_) dropBell(t.x, t.y, t.z); lostBlock(b, t.x, t.y, t.z); hitSnd(b, 1.5); burst(t.x + .5, t.y + .5, t.z + .5, BL[b].kind === 2 || b === B.grass ? (BL[b].tint ? [.22, .40, .08] : sq(BL[b].avg)) : sq(BL[b].avg), 16, 3, EMIT[b] ? .6 : 0);
  if (!build && BL[b].drop && !(BL[b].kind === 2 && Math.random() < .55)) dropItem(BL[b].drop, t.x + .5, t.y + .4, t.z + .5);
  const up = getB(t.x, t.y + 1, t.z); if (KIND[up] === 3 || KIND[up] === 6) { setBlock(t.x, t.y + 1, t.z, 0); if (!build && BL[up].drop) dropItem(BL[up].drop, t.x + .5, t.y + 1.3, t.z + .5); } wakeNear(t.x, t.y, t.z); lavaWake(idx(t.x, t.y, t.z)); caveBreak(t.x, t.y, t.z); onBroke(b, t.x, t.y, t.z, own);
}
const seep = []; let seepT = 0;
// ───────── tide bells: hold back the sea, and drain any sealed room ─────────
const BELL_R = 6.5, ROOM = 6000; let bells = {}, bellT = 0;
const bellKey = (x, y, z) => x + ',' + y + ',' + z, heldDry = (x, y, z) => { for (const k in bells) { const b = bells[k]; if (hypot(b.x - x, b.y - y, b.z - z) < BELL_R) return true; } return false; };
const SIX = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
const seenB = new Uint8Array(WW * H), roomQ = new Int32Array(ROOM + 8);
// water connected to the bell without crossing a wall. rad limits the search; without it the result is null once the space proves open
function reach(b, rad) {
  let n = 1, open = false; const X0 = mw(b.x), Z0 = mw(b.z), off = (v, o) => (v - o + W * 1.5) % W - W / 2, wet = []; roomQ[0] = X0 + Z0 * W + b.y * WW; seenB[roomQ[0]] = 1;
  scan: for (let q = 0; q < n; q++) {
    const i = roomQ[q], y = i / WW | 0, r0 = i - y * WW, z = r0 / W | 0, x = r0 - z * W; if (WLEV[blk[i]]) wet.push([b.x + off(x, X0), y, b.z + off(z, Z0)]);
    for (let d = 0; d < 6; d++) { const j = step(i, x, z, y, d); if (j < 0) { if (rad) continue; open = true; break scan; } if (seenB[j] || SOLID[blk[j]]) continue; if (rad && hypot(off(x, X0) + DX[d], y + DY[d] - b.y, off(z, Z0) + DZ[d]) >= rad) continue; if (n >= ROOM) { open = true; break scan; } seenB[j] = 1; roomQ[n++] = j; }
  }
  for (let q = 0; q < n; q++) seenB[roomQ[q]] = 0; return open && !rad ? null : wet;
}
function bellScan(b) {
  const room = reach(b, 0), wet = room || reach(b, BELL_R), D = c => hypot(c[0] - b.x, c[1] - b.y, c[2] - b.z); b.seen = changes;
  b.sealed = !!room; b.work = wet.sort(room ? (p, q) => p[1] - q[1] || D(q) - D(p) : (p, q) => D(q) - D(p)); return wet.length; // taken from the end: rooms empty from the top down, pockets grow outward
}
function runBells(dt) {
  bellT -= dt; if (bellT > 0) return; bellT = .12; let left = 40;
  for (const k in bells) {
    const b = bells[k], d = hypot(b.x - pl.x, b.z - pl.z); if (d > 48 || !ready(b.x >> 4, b.z >> 4)) continue; if (getB(b.x, b.y, b.z) !== B.bell_) { delete bells[k]; continue; }
    if (!b.work || !b.work.length) { if (g.t < (b.next || 0) || b.seen === changes) continue; b.next = g.t + 1.5; if (!bellScan(b)) continue; }
    let last = null; while (left > 0 && b.work.length) { const c = b.work.pop(); if (!WLEV[getB(...c)]) continue; setBlock(c[0], c[1], c[2], 0); left--; last = c; if (Math.random() < .12) burst(c[0] + .5, c[1] + .5, c[2] + .5, [.55, .85, .9], 1, 1, .1, .07, 1.3, -3); }
    if (last) b.seen = -1; if (last && Math.random() < .4) play('bub', { v: .8, at: [b.x, b.y, b.z], R: 24, w: .5 });
  }
}
function ringBell(x, y, z) { const b = bells[bellKey(x, y, z)] = { x, y, z }, n = bellScan(b); [0, 7, 12].forEach((s, i) => tone(392 * 2 ** (s / 12), 1.8, .07, 'sine', 0, i * .09)); toast(!n ? 'The tide bell is quiet: there is no water around it.' : b.sealed ? 'This room is sealed. The tide bell is draining all of it.' : 'The tide bell is holding back the sea. Wall in a bigger space and it will drain that too.'); }
function dropBell(x, y, z) { // the sea returns, but only where nothing walls it off
  delete bells[bellKey(x, y, z)]; const R = 8, zone = [x, y, z, R]; for (let a = -R; a <= R; a++) for (let b = -R; b <= R; b++) for (let c = -R; c <= R; c++) if (hypot(a, b, c) < R && getB(x + a, y + b, z + c) === 0 && SIX.some(d => d[1] >= 0 && getB(x + a + d[0], y + b + d[1], z + c + d[2]) === B.water)) seep.push([x + a, y + b, z + c, 0, zone]);
}
function flow(dt) { seepT -= dt; if (seepT > 0 || !seep.length) return; seepT = .12; const n = seep.splice(0, seep.length > 60 ? 40 : 12); for (const [x, y, z, k, zone] of n) { if (k > 90 || (KIND[getB(x, y, z)] !== 0 && (KIND[getB(x, y, z)] !== 4 || getB(x, y, z) === B.water)) || heldDry(x, y, z) || (zone && hypot(x - zone[0], y - zone[1], z - zone[2]) >= zone[3])) continue; if ([[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, 1, 0]].some(d => getB(x + d[0], y + d[1], z + d[2]) === B.water) && y <= SEA) { setBlock(x, y, z, B.water); for (const d of [[0, -1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]]) seep.push([x + d[0], y + d[1], z + d[2], k + (zone || d[1] ? 0 : 12), zone]); } } }
function hitEnt(o, d, R) { let best = null, bd = R; for (const e of ents) { if (e.k !== 'boat' && e.k !== 'folk' && e.k !== 'cart' && TAME.has(e.k)) continue; if (pl.ride === e) continue; const c = [e.x - o[0], e.y + e.h / 2 - o[1], e.z - o[2]], t = dot3(c, d); if (t < 0 || t > bd) continue; const q = [c[0] - d[0] * t, c[1] - d[1] * t, c[2] - d[2] * t]; if (hypot(q[0], q[2]) < e.w + .25 && abs(q[1]) < e.h / 2 + .15) { best = e; bd = t; } } return best; }
let actT = 0;
function aim() { return inp.tap ? inp.tap : g.look; }
function act(dt) {
  if (mode !== 'play') { target = null; mine = 0; return; } const d = aim(), R = build ? 7 : 5; target = ray(g.eye, d, R); actT -= dt; pl.swing = max(0, pl.swing - dt * 3.6); const e = hitEnt(g.eye, d, target ? min(target.d, 3.8) : 3.8);
  if (inp.mine) {
    if (NET.frozen && target && !e) { if (actT <= 0) { actT = 2.5; toast('The host has set this world to look, not touch.'); } mine = 0; }
    else if (e) { if (actT <= 0) { actT = .4; pl.swing = 1; pl.struck = g.t + .4; if (e.k === 'folk') { murmur(e, 1); play('cloth', { v: .5 }); toast(`${e.name} steps back. Villagers cannot be harmed.`); } else hurtFoe(e, e.k === 'boat' || e.k === 'cart' ? 1.7 : (wear(blow()[0]), blow()[1]), d); } mine = 0; }
    else if (target && target.b === B.well && inDeep(target.z)) { mine = 0; if (actT <= 0) { actT = 2.5; toast('This emberwell is rooted in the rock. It is your way home.'); } }
    else if (target && target.b !== B.floor && BL[target.b].hard < 1e8) {
      const k = target.x + ',' + target.y + ',' + target.z; if (k !== mineKey) { mineKey = k; mine = 0; } if (build) { if (actT <= 0) { actT = .19; pl.swing = 1; breakBlock(target); } }
      else { const dw = digWith(target.b), sp = dw.sp; if (dw.id && toolId !== dw.id) { toolId = dw.id; } if (dw.id && toolT < 1) { toolT = 1.6; drawTool(); } mine += dt * sp / BL[target.b].hard; if (pl.swing <= 0) { pl.swing = 1; hitSnd(target.b, .7); burst(target.px + .5 + (target.x - target.px) * .45, target.py + .5 + (target.y - target.py) * .45, target.pz + .5 + (target.z - target.pz) * .45, sq(BL[target.b].avg), 3, 1.6); } if (mine >= 1) { mine = 0; mineKey = ''; if (dw.id && BL[target.b].hard >= .3) wear(dw.id); breakBlock(target); } }
    } else mine = 0;
  } else { mine = 0; mineKey = ''; }
  if (inp.use && actT <= 0) { actT = .22; useHands(e); }
  // selection frame and cracks
  if (target) { const t = target, c = [t.x + .5, t.y + .5, t.z + .5], w = .014, L = 1.006; for (const a of [-1, 1]) for (const b of [-1, 1]) { bx(c, 0, [a * L / 2, b * L / 2, 0], [w, w, L], 0, [.01, .01, .012], 0, -1, -1, -1); bx(c, 0, [a * L / 2, 0, b * L / 2], [w, L, w], 0, [.01, .01, .012], 0, -1, -1, -1); bx(c, 0, [0, a * L / 2, b * L / 2], [L, w, w], 0, [.01, .01, .012], 0, -1, -1, -1); } if (mine > .08) { const l = LAYERS['crack' + (mine < .4 ? 1 : mine < .7 ? 2 : 3)]; bx(c, 0, [0, 0, 0], [1.004, 1.004, 1.004], 0, [1, 1, 1], 0, l, l, -1, 1); } }
}
function use_(e) {
  if (e && ['boat', 'cart', 'pony'].includes(e.k) && tilted() && (e.k !== 'pony' || e.tame > 1)) return toast('You cannot ride while gravity pulls that way.');
  if (pl.ride) { if (hot[sel] === 262 || hot[sel] === 261 || hot[sel] === 267) useWild(hot[sel]); else if (FOOD[hot[sel]]) eat(hot[sel]); return; } if (e && e.k === 'boat') { if (e.net && e.held) return toast('Someone is already in that boat.'); claim(e); pl.ride = e; pl.yaw = e.yaw; pl.fly = false; hitSnd(B.plank, 1.1); play('creak', { v: .3, r: .8 }); toast('Row with the movement keys. Jump or crouch to get out.'); return; }
  if (e && e.k === 'cart') { if (e.net && e.held) return toast('Someone is already in that cart.'); claim(e); pl.ride = e; pl.fly = false; hitSnd(B.cart, 1.1); return; } if (target && !e && hot[sel] === B.cart && cnt(B.cart) && isRail(target.b)) return putCart(target);
  if (e && e.k === 'folk') return meetFolk(e); if (e && e.k in BEASTS && !(isI(hot[sel]) && [259, 261, 262, 267].includes(hot[sel]))) return void feedBeast(e); if (e && e.k === 'moss') { claim(e); pl.swing = 1; burst(e.x, e.y + 1.1, e.z, [1, .35, .3], 6, 1, .5, .08, 1.2, -1); play('cow', { v: .35, r: .55, at: [e.x, e.y, e.z] }); if (!(e.pet > g.t)) { e.pet = g.t + 40; dropItem(Math.random() < .5 ? B.bell : B.moonp, e.x, e.y + 1.1, e.z); } return; }
  if (!target || isI(hot[sel])) { if (target && !keys.KeyC && target.b !== B.way && interact(target)) return; if (isI(hot[sel]) && !(target && target.b === B.way)) return useItem(hot[sel]); } if (!target) return; const t = target;
  if (t.b === B.way) return kindle(t); if (!keys.KeyC && interact(t)) return;
  let id = hot[sel]; if (!id || isI(id) || !cnt(id)) return; if (inDeep(t.z) && (id === B.w8 || id === B.springon || id === B.spring || id === B.water)) { play('hiss', { v: .6 }); return toast('Water boils away the moment it leaves your hands down here.'); } const own = id; const rep = t.b === B.grass, x = rep ? t.x : t.px, y = rep ? t.y : t.py, z = rep ? t.z : t.pz, was = getB(x, y, z); if (was && KIND[was] !== 4 && KIND[was] !== 3 && KIND[was] !== 8) return; if (id === B.w8 && was === B.water) return; id = shape(id, x, y, z, t); if (!id) return; const wasL = WLEV[was]; if (was === B.water && !isOcean(idx(x, y, z))) closeOff(idx(x, y, z)); const moved = [B.water, B.fallw].includes(getB(x, y, z)) ? 0 : wasL;
  if (SOLID[id] && NET.on && inFriend(x, y, z)) return; if (SOLID[id] && inMe(x, y, z)) return; if (SAPB[id] && !DIRT.has(getB(x, y - 1, z))) return toast('Saplings grow in dirt. Plant this one in turf, loam or peat.'); if ((KIND[id] === 3 && id !== B.vine || FLAT.has(id)) && !SOLID[getB(x, y - 1, z)]) return; if (id === B.lily && !WLEV[getB(x, y - 1, z)] && !SOLID[getB(x, y - 1, z)]) return;
  if (setBlock(x, y, z, id)) { if (CONN[id]) setTimeout(() => spark(x, y, z), 0); if (isDoor(id)) setBlock(x, y + 1, z, id); if (moved && id !== B.w8) displace(idx(x, y, z), moved, KIND[id] === 3); if (id === B.w8 && moved) displace(idx(x, y, z), moved, false); if (id === B.springon) springs[K3(x, y, z)] = [x, y, z]; if (id === B.bush) plots[K3(x, y, z)] = [x, y, z, clock, 'bush']; if (SAPB[id]) { plots[K3(x, y, z)] = [x, y, z, 0, 'sap', clock]; sapTell(x, y, z); } wakeAt(x, y, z); lavaWake(idx(x, y, z)); if (id === B.w8) pourAt(x, y, z); if (id === B.bell_) ringBell(x, y, z); if (id === B.well) { wells[wellKey(x, y, z)] = [x, y, z]; toast(inDeep(z) ? 'Use the emberwell to climb back to the open sky.' : 'Use the emberwell to drop into the Underglow. Bring food, armour and a good pick.'); } pl.swing = 1; hitSnd(id, 1.1); if (EMIT[id]) tone(620, .5, .05, 'sine', 930); if (!build) give(own, -1); uiDirty = true; }
}
function kindle(t) {
  if (NET.frozen) return toast('Only the host can kindle waylights while the world is closed to building.');
  const n = build ? 3 : inv[103] || 0; if (n < 3) { toast(`This waylight needs 3 ember shards. You have ${n}. Look for glowing seams in caves and low cliffs.`); tone(160, .4, .1, 'triangle', 120); return; }
  if (!build) give(103, -3); setBlock(t.x, t.y, t.z, B.waylit); kindled[t.x + ',' + t.z] = [t.x, t.y, t.z]; g.flash = .55; pl.hp = 10; [0, 4, 7, 12, 16, 19].forEach((s, i) => tone(196 * 2 ** (s / 12), 3.4, .1, 'triangle', 0, i * .13)); thud(200, .7, 1.6, .7, 'lowpass', 4); burst(t.x + .5, t.y + 1, t.z + .5, [1, .8, .4], 70, 9, 1, .13, 2.2, 3); for (const e of ents) if (isFoe(e) && !e.net) { endFoe(e, true); }
  const k = Object.keys(kindled).length; toast(k < 7 ? `Waylight kindled, ${k} of 7. Nothing hunts near its light.` : k === 7 ? 'All seven waylights burn. The wild is yours, and every night has a road through it.' : `Another waylight kindled: ${k} in all.`); uiDirty = true; save();
}

// ───────── lights that cast traced shadows ─────────
const DIRECT = new Set(['lantern', 'lwarm', 'lblue', 'lrose', 'lgreen', 'pod', 'crystal', 'waylit', 'ember', 'moonp', 'cap', 'bell_', 'lpearl', 'polyp', 'emberbloom', 'aurite', 'lstar', 'torch', 'heartb', 'kilnl', 'runes', 'kettle', 'leveron'].map(k => B[k])); let reliefs = [], lampT = 0, lamps = [];
function gatherLights() {
  if (--lampT <= 0) { lampT = 10; lamps = []; reliefs = []; eyes = []; const cx = floor(g.cam[0] / 16), cz = floor(g.cam[2] / 16); for (let z = -3; z < 4; z++) for (let x = -3; x < 4; x++) if (ready(cx + x, cz + z)) for (const l of slotAt(cx + x, cz + z).lamps) if (l.b === B.relief) reliefs.push(l); else if (l.b === B.eye) eyes.push(l); else if (DIRECT.has(l.b)) lamps.push(l); }
  const c = g.cam, out = []; for (const l of lamps) { l.d = hypot(l.x - c[0], l.y - c[1], l.z - c[2]) - max(0, dot3(norm3([l.x - c[0], l.y - c[1], l.z - c[2]]), g.fwd)) * 6; if (l.d < 44) out.push(l); } for (const e of ents) if (e.k === 'moth') { const d = hypot(e.x - c[0], e.y - c[1], e.z - c[2]); if (d < 24) out.push({ x: e.x, y: e.y + .2, z: e.z, d: d + 6, moth: 1, em: [[7, 4, 1], [1, 5, 7], [7, 2, 5]][e.hue] }); }
  if (NET.on) for (const r of NET.ps.values()) for (const id of [r.main, r.off]) if (r.here && id && !isI(id) && EMIT[id] && !r.dead) { const d = hypot(r.x - c[0], r.y + 1 - c[1], r.z - c[2]), s = id === r.main ? 1 : -1; if (d < 40) out.push({ x: r.x - cos(r.yaw) * .4 * s + sin(r.yaw) * .55, y: r.y + 1.05, z: r.z + sin(r.yaw) * .4 * s + cos(r.yaw) * .55, d: d - 4, moth: 1, em: BL[id].em }); }
  out.sort((a, b) => a.d - b.d); const N = q_.lights, res = [], h = heldLight(), hN = h ? N - 1 : N, cut = out[hN] ? out[hN].d : 44;
  if (h) { const k = 1.8, p = g.eye, s = h.id === hot[sel] ? 1 : -1, o_ = outside() ? .5 : .25, q = [-cos(pl.yaw), sin(pl.yaw)]; res.push({ x: p[0] + q[0] * .28 * s + sin(pl.yaw) * o_, y: p[1] - (outside() ? .45 : .12), z: p[2] + q[1] * .28 * s + cos(pl.yaw) * o_, r: 15, held: 1, c: h.em.map(v => (v / 15) ** 1.35 * k) }); }
  for (const l of out.slice(0, hN)) { const em = l.em || BL[l.b].em, big = l.b === B.waylit ? 2.4 : 1, fl = l.b === B.lantern ? .92 + .08 * sin(g.t * 9 + l.x * 7) * sin(g.t * 5.3 + l.z) : 1, k = sstep(cut, cut * .72, l.d) * 2 * fl * big; res.push({ x: l.x, y: l.y, z: l.z, moth: l.moth, r: big > 1 ? 22 : 4 + max(...em) * .62, c: em.map(v => (v / 15) ** 1.7 * k) }); }
  g.lights = res;
}
function drawBeams() {
  for (const [x, y, z] of Object.values(kindled)) { const d = hypot(x - pl.x, z - pl.z); if (d > 1000) continue; const s = min(1, 420 / d); const k = min(1, ringOrder.R * 9 / d); bx([lerp(g.cam[0], x + .5, k), y + 100, lerp(g.cam[2], z + .5, k)], g.t * .3, [0, 0, 0], [.2 * k * (1 + d * .008), 198, .2 * k * (1 + d * .008)], 0, [1, .78, .42], 1, -1, -1, -1); for (let i = 0; i < 6; i++) { const a = g.t * .7 + i * 1.047; bx([x + .5 + cos(a) * 1.7, y + 1.4 + sin(g.t + i) * .3, z + .5 + sin(a) * 1.7], a, [0, 0, 0], [.14, .3, .14], .5, [1, .7, .3], .9, -1, -1, -1); } }
}
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
function drawWing(pl) { { const q = [pl.x, pl.y + 2.35, pl.z], y = pl.yaw, L = LAYERS.petal; for (const s of [-1, 1]) { bx(q, y, [s * .85, .05, .1], [1.7, .05, 1.1], .06, [1, .45, .66], 0, -1, -1, -1, 0, 0, s * -.16); bx(q, y, [s * .5, -.35, .2], [.05, .75, .05], 0, [.36, .2, .1], 0, -1, -1, -1, 0, 0, s * .5); } bx(q, y, [0, .1, .1], [.12, .1, 1.3], .06, [.36, .2, .1], 0, -1, -1, -1); } }
function drawHand() {
  if (pl.glide) drawWing(pl);
  if (mode !== 'play' || hideHud || outside()) return; const o = offId(); if (o && !(inp.mine && target && HEAD[digWith(target.b).id] && cv.clientWidth < 700)) drawFist(o, -1); drawFist(hot[sel], 1);
}
function drawFist(id, sd) {
  const b = pl.bob, a = calm ? 0 : pl.amp || 0, sw = sd < 0 ? 0 : sin((1 - pl.swing) * PI) * (pl.swing > 0 ? 1 : 0), R = g.right, U = g.up, D = g.fwd, asp = clamp(cv.clientWidth / cv.clientHeight, .5, 1.8), sx = .155 + .10 * (asp - .5), o = [(sx + cos(b) * .008 * a - sw * .05) * sd, -.185 - abs(sin(b)) * .008 * a + sw * .03, .36 + sw * .08];
  const put = (off, size, rot, col, em, s, t, tint, cut) => { if (sd < 0) { off = [-off[0], off[1], off[2]]; rot = [rot[0], -rot[1]]; } const c = cos(rot[1]), s1 = sin(rot[1]), e = cos(rot[0] - sw * .9), f = sin(rot[0] - sw * .9); const X = [c, 0, -s1], Y = [s1 * f, e, c * f], Z = [s1 * e, -f, c * e], m = new Float32Array(12), w = v => [R[0] * v[0] + U[0] * v[1] - D[0] * v[2], R[1] * v[0] + U[1] * v[1] - D[1] * v[2], R[2] * v[0] + U[2] * v[1] - D[2] * v[2]]; const x = w(X), y = w(Y), z = w(Z), p = w([o[0] + X[0] * off[0] + Y[0] * off[1] + Z[0] * off[2], o[1] + X[1] * off[0] + Y[1] * off[1] + Z[1] * off[2], -o[2] + X[2] * off[0] + Y[2] * off[1] + Z[2] * off[2]]); for (let i = 0; i < 3; i++) { m[i * 4] = x[i] * size[0]; m[i * 4 + 1] = y[i] * size[1]; m[i * 4 + 2] = z[i] * size[2]; m[i * 4 + 3] = p[i]; } box(m, col, em, s, t, tint || -1, cut || 0); };
  const glove = [.62, .30, .10]; const hd = sd > 0 && inp.mine && !build && !(id && !isI(id) && BL[id].em) && target && digWith(target.b); if (hd && hd.id) { const hc = HEAD[hd.id], em = hd.id === 101 ? .5 : 0; put([0, .02, 0], [.016, .24, .016], [-.5, .5], [.16, .06, .03], 0, -1, -1); if (hd.k === 'pick') put([0, .13, .0], [.022, .026, .17], [-.5, .5], hc, em, -1, -1); else if (hd.k === 'axe') put([0, .115, -.045], [.02, .075, .075], [-.5, .5], hc, em, -1, -1); else put([0, .165, 0], [.062, .085, .014], [-.5, .5], hc, em, -1, -1); put([0, -.08, .01], [.05, .05, .05], [-.5, .5], glove, 0, -1, -1); return; }
  if (isI(id) && cnt(id)) { put([0, 0, 0], id === 110 || id === 111 ? [.075, .085, .075] : [.07, .05, .07], [.2, .5], ITEMC[id], 0, -1, -1); if (id === 111) put([0, .036, 0], [.062, .016, .062], [.2, .5], [.2, .75, .9], .1, -1, -1); put([.02, -.055, .02], [.05, .046, .062], [.3, .3], glove, 0, -1, -1); }
  else if (id && !isI(id) && cnt(id)) { const q = BL[id]; if (q.kind === 6) { const M = [.03, .025, .025], r = [.06 + sin(pl.bob) * .05 * a, .5]; put([0, -.012, 0], [.05, .066, .05], r, [1, 1, 1], 0, q.ls, q.ls); put([0, -.05, 0], [.058, .01, .058], r, M, 0, -1, -1); put([0, .026, 0], [.058, .01, .058], r, M, 0, -1, -1); put([0, .037, 0], [.034, .013, .034], r, M, 0, -1, -1); for (const s of [-1, 1]) put([s * .02, .06, 0], [.005, .036, .005], r, M, 0, -1, -1); put([0, .08, 0], [.045, .006, .006], r, M, 0, -1, -1); } else if (q.kind === 3) { put([0, .02, 0], [.15, .15, .002], [0, .35], q.tint ? TINTC : [1, 1, 1], 0, q.ls, q.ls, q.tint ? 1 : 0, 1); put([0, -.07, 0], [.045, .045, .05], [0, .35], glove, 0, -1, -1); } else { put([0, 0, 0], [.105, .105, .105], [.12, .62], q.tint ? TINTC : [1, 1, 1], 0, q.ls, q.lt, q.tint ? 1 : 0, q.kind === 2 ? 1 : 0); } }
  else if (sd > 0) { put([.01, -.03, 0], [.05, .046, .062], [.3, .3], [.62, .30, .10], 0, -1, -1); put([-.022, -.018, .006], [.018, .022, .034], [.3, .3], [.62, .30, .10], 0, -1, -1); put([.01, -.034, .066], [.058, .054, .07], [.3, .3], [.05, .21, .20], 0, -1, -1); }
}

// ───────── saving: as many worlds as this browser will hold ─────────
const SAVE = 'lanternwild-1', INDEX = 'lanternwild-worlds'; let cur = null, fullT = -99, dayN = 1;
// Some browsers refuse storage to a file opened from disk. There, worlds live in memory and are kept by downloading the game.
let keeps = true; try { localStorage.setItem('lanternwild-t', '1'); keeps = localStorage.getItem('lanternwild-t') === '1'; localStorage.removeItem('lanternwild-t'); } catch (e) { let n = 0; try { n = localStorage.length; } catch (q) { } keeps = n > 0; }
const mem = new Map(), LS = { get(k) { if (!keeps) return mem.has(k) ? mem.get(k) : null; try { return localStorage.getItem(k); } catch (e) { return null; } }, set(k, v) { if (!keeps) { mem.set(k, v); return true; } try { localStorage.setItem(k, v); return true; } catch (e) { return false; } }, del(k) { mem.delete(k); try { localStorage.removeItem(k); } catch (e) { } } };
function worlds() { // the list of saved worlds, newest first; a world from before the list existed joins it untouched
  let l = []; try { l = JSON.parse(LS.get(INDEX)) || []; } catch (e) { } l = l.filter(w => w && w.key); if (!l.some(w => w.key === SAVE) && LS.get(SAVE)) { const s = readKey(SAVE); if (s) { l.push({ key: SAVE, name: 'First world', t: 1, build: s.build, diff: (s.life || {}).diff ?? 2, kin: Object.keys(s.kindled || {}).length, day: 1 }); LS.set(INDEX, JSON.stringify(l)); } } return l.sort((a, b) => b.t - a.t);
}
function putIndex(w) { const l = worlds().filter(q => q.key !== w.key); l.push(w); return LS.set(INDEX, JSON.stringify(l)); }
function dropWorld(key) { LS.del(key); LS.set(INDEX, JSON.stringify(worlds().filter(w => w.key !== key))); }
const readKey = k => { try { const s = JSON.parse(LS.get(k)); return s && s.v === 1 ? s : null; } catch (e) { return null; } };
// every changed block is two characters, so a world takes about a fifth of the room it used to
const packEd = m => { let s = ''; for (const [k, b] of m) s += String.fromCharCode(k + 256, b + 256); return s; }, openEd = s => { const m = new Map(); for (let i = 0; i < s.length; i += 2) m.set(s.charCodeAt(i) - 256, s.charCodeAt(i + 1) - 256); return m; };
function pack() { const e2 = {}; for (const [k, m] of edits) if (m.size) e2[k] = packEd(m); return { v: 1, seed, bio: inDeep(pl.z) ? 21 : column(floor(pl.x), floor(pl.z)).bio, who: cur && { key: cur.key, name: cur.name }, land: { keep: K1.pts, keep2: K2.pts, keep3: KN.pts, keep4: KM.pts, keep5: KC.pts, keep6: KD.pts }, gv: 3, gear, pins: [...pins].flat(), worn, rules, seen: packSeen(), mark, gen, build, tod, dayN, inv, hot, sel, kindled, more: packMore(), bells: Object.values(bells).map(b => [b.x, b.y, b.z]), basins: [...basins].slice(-800), pours: [...pours].slice(-900), delves: packDelves(), herd: herdSave(), towns: seenTowns, life: { food, clock, stash, plots, springs, tunes, wells, pailV, diff, boats: wildSave() }, ed: {}, e2, p: [pl.x, pl.y, pl.z, pl.yaw, pl.pitch, pl.hp, pl.sx, pl.sy, pl.sz], fly: pl.fly }; }
function save() {
  if (NET.guest) return netKeep(); if (!started || !cur) return false; Object.assign(cur, { t: Date.now(), build, diff, day: dayN, kin: Object.keys(kindled).length }); const s = JSON.stringify(pack()); cur.size = s.length; const ok = LS.set(cur.key, s) && putIndex(cur); if (!ok && g.t - fullT > 90) { fullT = g.t; toast('This browser has no room left to save. Delete an old world from the title screen to make space.'); } return ok;
}
function setMix(b) { // change how often each biome turns up from here on; everything near where you have been stays as it is
  const pts = seenPts().filter(p => !inDeep(p[1])); pts.push([pl.x, pl.z]); pinAround(pts); for (const s of slots) if (s.st && ready(s.cx, s.cz)) pinAround([[s.cx * 16 + 8, s.cz * 16 + 8]], 90); setGen({ ...gen, b: b.slice() }); placeC.clear(); townsC.k = nearC.k = CV.mk = ''; drawCompass.c = null; save(); toast('The land ahead is mixed anew. Walk past the edge of your chart to find it.');
}
const readSave = () => { const w = worlds()[0]; return w ? readKey(w.key) : null; };
function wipeWorld(s) { seed = s; seedNoise(s); setGen(gen); for (const q of slots) { q.st = 0; q.cx = 1e9; q.conn = null; if (q.mesh) freeMesh(q); q.lamps = []; } ents = []; parts = []; edits.clear(); wetSet.clear(); rest.clear(); spots.clear(); srcT.clear(); tops.clear(); feet.clear(); oceans.clear(); pours.clear(); lavS.clear(); reQ = []; trod.clear(); delves = []; herd = []; seenTowns = {}; lastTown = null; trader = null; RE.stale = true; pins.clear(); siteM.clear(); siteQ.k = null; worn = {}; mark = null; openSeen(null); }
const OLDB = { 251: B.lantern, 252: B.basalt, 253: 0 }, OLDI = { 251: B.lantern, 252: B.basalt, 320: 112, 322: 113, 325: 297, 326: 290, 330: 287, 331: 290, 332: 297 }, oldItem = i => i >= 251 && i < 254 || i >= 320 && i < 336; // blocks and things from the one version that had mods, and what each becomes
function dropMods(s) { if (!s.mods) return;
  for (const k in s.e2 || {}) s.e2[k] = s.e2[k].replace(/[^][^]/g, p => { const b = OLDB[p.charCodeAt(1) - 256]; return b === undefined ? p : p[0] + String.fromCharCode(b + 256); });
  for (const bag of [s.inv, ...Object.values((s.life || {}).stash || {})]) if (bag) for (const k of Object.keys(bag)) if (oldItem(+k)) { const n = bag[k], to = OLDI[k]; delete bag[k]; if (to && n > 0) bag[to] = (bag[to] || 0) + n; }
  if (s.worn) for (const k of Object.keys(s.worn)) if (oldItem(+k)) delete s.worn[k]; if (s.hot) s.hot = s.hot.map(i => oldItem(i) ? OLDI[i] || 0 : i); if (s.gear) for (const k in s.gear) if (oldItem(s.gear[k])) s.gear[k] = OLDI[s.gear[k]] || 0; delete s.mods; delete s.ms;
}
function unpack(s) {
  dropMods(s);
  genN = s.gv >= 3 ? NBIO : s.gv === 2 ? 20 : 16; setGen(s.gen); wipeWorld(s.seed); if (s.pins) for (let i = 0; i < s.pins.length; i += 2) pins.set(s.pins[i], s.pins[i + 1]); worn = s.worn || {}; rules = { cook: 0, frag: 0, ...s.rules }; mark = s.mark || null; openSeen(s.seen); const ks = Object.keys(s.e2 || s.ed); { const seen = new Set(), pts = []; for (const k of ks) { const [a, b] = k.split(',').map(Number), q = (a >> 2) + ',' + (b >> 2); if (!seen.has(q)) { seen.add(q); pts.push([(a >> 2) * 64 + 32, (b >> 2) * 64 + 32]); } } pts.push([s.p[0], s.p[2]], [s.p[6], s.p[8]]); const L = s.land || {}; K1.set(s.land ? L.keep : pts); K2.set(L.keep2 || pts); KN.set(L.keep3 || pts); KM.set(L.keep4 || pts); KC.set(L.keep5 || pts); KD.set(L.keep6 || pts.filter(p => inDeep(p[1]))); sgM.clear(); if (genN < NBIO) { const old = genN; if (old === 20) pinAround(seenPts()); if (old < 20) for (const [x, z] of pts) for (let j = -5; j < 6; j++) for (let i = -5; i < 6; i++) if (i * i + j * j < 28) seeChunk((x >> 4) + i, (z >> 4) + j); pinAround(pts); genN = NBIO; setGen(gen); } if (s.want) setTimeout(() => setMix(s.want), 0); }
  if (s.e2) for (const k of ks) edits.set(k, openEd(s.e2[k])); else for (const k of ks) { const m = new Map(), a = s.ed[k]; for (let i = 0; i < a.length; i += 2) m.set(a[i], a[i + 1]); edits.set(k, m); }
  build = s.build; openMore(s.more); tod = s.tod; dayN = s.dayN || 1; inv = s.inv; hot = s.hot; sel = s.sel; kindled = s.kindled; delves = openDelves(s.delves); herd = s.herd || []; seenTowns = s.towns || {}; for (const k of s.pours || []) pours.add(k); { const l = s.life || {}; food = l.food ?? 10; clock = l.clock || 0; stash = l.stash || {}; plots = l.plots || {}; springs = l.springs || {}; tunes = l.tunes || {}; wells = {}; for (const k in l.wells || {}) { const w = l.wells[k]; if (Array.isArray(w) && w.length === 3 && w.every(Number.isInteger)) wells[k] = w; } pailV = l.pailV || 8; diff = l.diff ?? 2; farBoats = (l.boats || []).map(b => ({ x: b[0], y: b[1], z: b[2], yaw: b[3], c: b[4] ? 1 : 0 })); pl.ride = null; zoom = 1; } basins.clear(); for (const k of s.basins || []) basins.add(k); bells = {}; for (const [x, y, z] of s.bells || []) bells[bellKey(x, y, z)] = { x, y, z }; const p = s.p;[pl.x, pl.y, pl.z, pl.yaw, pl.pitch, pl.hp, pl.sx, pl.sy, pl.sz] = p; if (pl.hp <= 0) pl.hp = 10; pl.fly = s.fly; pl.vx = pl.vy = pl.vz = 0; me.yaw = pl.yaw; g.snap = true; uiDirty = true; gear = { head: 0, body: 0, legs: 0, feet: 0, off: 0, ...s.gear }; if (s.gear) tidyGear(); else dressUp();
}
const view = { a: 0 }; // where the nearest range stands, for the title scene
function newWorld(s) { // look for a bright shore with trees and a waylight nearby
  const mix = JSON.stringify(gen); if (SEED !== s || edits.size || delves.length || K1.pts.length || K2.pts.length || KN.pts.length || KM.pts.length || KC.pts.length || KD.pts.length || pins.size || newWorld.mix !== mix) { wipeWorld(s); K1.set([]); K2.set([]); KN.set([]); KM.set([]); KC.set([]); KD.set([]); } else { openSeen(null); worn = {}; mark = null; ents = []; parts = []; herd = []; seenTowns = {}; } newWorld.mix = mix; dayN = 1; // the title world carries straight into play
  openMore(null); kindled = {}; gear = { head: 0, body: 0, legs: 0, feet: 0, off: 0 }; me.yaw = pl.yaw; food = 10; clock = 0; stash = {}; plots = {}; springs = {}; tunes = {}; wells = {}; pailV = 8; farBoats = []; pl.ride = null; zoom = 1; bells = {}; seep.length = 0; wetSet.clear(); rest.clear(); spots.clear(); srcT.clear(); tops.clear(); feet.clear(); oceans.clear(); basins.clear(); let w = null, wv = -1; for (let i = -3; i < 4; i++) for (let j = -3; j < 4; j++) { const q = structure(i, j), c = column(q.x, q.z), v = ({ 0: 5, 6: 6, 1: 7, 3: 3, 2: 2, 11: 5, 13: 6, 15: 5, 12: 4, 10: 3, 14: 3, 16: 3, 17: 6, 18: 4, 19: 4, 20: 5, 21: 1, 22: 7, 23: 7, 24: 6, 25: 4 }[c.bio] || 0) + ((gen.b[c.bio] || 0) > 2 ? 7 : 0) - hypot(i, j) * .7 - (c.h <= SEA + 1 ? 9 : 0); if (!w || v > wv) { w = q; wv = v; } } let best = null, bs = -1e9; for (let i = 0; i < 500; i++) { const a = i * 2.4, r = 14 + i * .16, x = floor(w.x + cos(a) * r), z = floor(w.z + sin(a) * r), c = column(x, z); const h = c.h, bi = c.bio; if (h <= SEA + 1 || h > 64) continue; let sc = -abs(h - SEA - 6) * .35 - abs(r - 34) * .06 + (bi === 1 ? 3 : 0); for (const [p, q] of [[12, 0], [0, 12], [-12, 0], [0, -12]]) { const y = column(x + p, z + q).h; if (y <= SEA) sc += 2.4; if (y > h + 9) sc -= 2; } if (sc > bs) { bs = sc; best = [x, h, z]; } } best = best || [w.x + 7, w.h, w.z + 7];
  let hi = 0, face = Math.atan2(w.x - best[0], w.z - best[2]); view.a = face; for (let i = 0; i < 40; i++) for (const r of [45, 70, 95]) { const a = i * PI / 20, h = column(best[0] + sin(a) * r, best[2] + cos(a) * r).h * (1.15 - r / 1500); if (h > hi) { hi = h; if (h > 56) view.a = a; } }
  Object.assign(pl, { x: best[0] + .5, y: best[1] + 1.02, z: best[2] + .5, vx: 0, vy: 0, vz: 0, hp: 10, air: 10, fly: false, pitch: -.03, yaw: Math.atan2(w.x - best[0], w.z - best[2]) }); pl.sx = pl.x; pl.sy = pl.y; pl.sz = pl.z; g.snap = true; return w;
}
