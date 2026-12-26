// ───────── sound: public-domain field and foley recordings, placed around you in space ─────────
let AC = null, master, musicG, noiseBuf, sfx, muff, echo, SMP = null, LOOP = {}, sndState = 'off';
function audioOn() {
  if (AC) { AC.state === 'suspended' && AC.resume(); return; }
  try {
    AC = new (window.AudioContext || window.webkitAudioContext)(); master = AC.createGain(); master.gain.value = set.vol; const comp = AC.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 4; master.connect(comp); comp.connect(AC.destination); musicG = AC.createGain(); musicG.gain.value = set.mus * .5; musicG.connect(master);
    noiseBuf = AC.createBuffer(1, AC.sampleRate * 2, AC.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    // everything in the world passes one filter (water closes it) and feeds a stone echo that opens underground
    sfx = AC.createGain(); muff = AC.createBiquadFilter(); muff.type = 'lowpass'; muff.frequency.value = 19000; muff.Q.value = .4; sfx.connect(muff); muff.connect(master); echo = AC.createGain(); echo.gain.value = 0; const cv_ = AC.createConvolver(), n = AC.sampleRate * 2.2 | 0, ir = AC.createBuffer(2, n, AC.sampleRate);
    for (let c = 0; c < 2; c++) { const q = ir.getChannelData(c); let lp = 0; for (let i = 0; i < n; i++) { const t = i / n, k = .5 * (1 - t) + .06; lp += ((Math.random() * 2 - 1) - lp) * k; q[i] = lp * exp(-t * 6.2) * (i < 700 ? i / 700 : 1); } for (const [ms_, a] of [[23, .5], [41, .38], [67, .3], [98, .2]]) q[(ms_ + c * 5) * AC.sampleRate / 1000 | 0] += a; }
    cv_.buffer = ir; muff.connect(echo); echo.connect(cv_); cv_.connect(master); nextPad = AC.currentTime + 2; loadSounds();
  } catch (e) { AC = null; }
}
async function loadSounds() {
  if (sndState !== 'off') return; sndState = 'loading';
  try {
    const j = window.__sounds || await (await fetch('sounds.json')).json(), out = {}, dec = async s => { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < u.length; i++) u[i] = b.charCodeAt(i); return AC.decodeAudioData(u.buffer); };
    SMP = out; for (const k in j) { if (k === 'about') continue; const r = await Promise.all(j[k].map(s => dec(s).catch(() => null))); out[k] = r.filter(Boolean); if (!out[k].length) delete out[k]; }
    if (out.leaf) out['~rustle'] = [rustle(out.leaf)]; for (const k of ['wind', 'rustle', 'woods', 'crickets', 'stream', 'falls', 'fire', 'under', 'boil']) if (out['~' + k]) startLoop(k); sndState = 'ready';
  } catch (e) { sndState = 'failed'; }
}
function rustle(src) { // many overlapping handfuls of real leaves make one endless canopy
  const sr = AC.sampleRate, n = sr * 9, b = AC.createBuffer(2, n, sr); for (let i = 0; i < 90; i++) { const s = src[i % src.length].getChannelData(0), at = Math.random() * n | 0, v = .10 + Math.random() * .17, p = Math.random(), r = .7 + Math.random() * .5, m = min(n, s.length / r | 0); for (let c = 0; c < 2; c++) { const o = b.getChannelData(c), k = v * (c ? p : 1 - p); for (let q = 0; q < m; q++) o[(at + q) % n] += s[q * r | 0] * k * min(1, q / 2000, (m - q) / 4000); } } return b;
}
function seamless(b) { const n = b.length, c = min(b.sampleRate * .7 | 0, n >> 2), o = AC.createBuffer(1, n - c, b.sampleRate), s = b.getChannelData(0), d = o.getChannelData(0); for (let i = 0; i < n - c; i++) { const f = i < c ? i / c : 1; d[i] = s[i] * sqrt(f) + (i < c ? s[n - c + i] * sqrt(1 - f) : 0); } return o; }
function startLoop(k) { const b = SMP['~' + k][0], s = AC.createBufferSource(), v = AC.createGain(); s.buffer = k === 'rustle' ? b : seamless(b); s.loop = true; v.gain.value = 0; s.connect(v); v.connect(sfx); s.start(0, Math.random() * s.buffer.duration); LOOP[k] = { s, v, now: 0 }; }
const lastPick = {};
// play one recording. o: v volume, r speed, at [x,y,z], d delay; false when it is not loaded
function play(k, o = {}) {
  if (!AC || !SMP) return false; const L = SMP[k]; if (!L) return false; let v = o.v ?? 1, pan = 0, far = 0; if (o.at) { const dx = o.at[0] - pl.x, dy = o.at[1] - pl.y - 1, dz = o.at[2] - pl.z, d = hypot(dx, dy, dz); v *= clamp(1 - d / (o.R || 32), 0, 1) ** 1.6; pan = clamp((dx * g.right[0] + dz * g.right[2]) / max(d, 1.5), -1, 1) * .8; far = d; } if (v < .006) return true;
  let i = Math.random() * L.length | 0; if (L.length > 1 && i === lastPick[k]) i = (i + 1) % L.length; lastPick[k] = i; const t = AC.currentTime + (o.d || 0), s = AC.createBufferSource(), q = AC.createGain(); s.buffer = L[i]; s.playbackRate.value = (o.r || 1) * (1 + (Math.random() - .5) * (o.w ?? .14)); q.gain.value = v * (.88 + Math.random() * .24); let e = s;
  if (far > 9) { const f = AC.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 16000 * exp(-far / 22) + 700; e.connect(f); e = f; } e.connect(q); e = q; if (pan && AC.createStereoPanner) { const p = AC.createStereoPanner(); p.pan.value = pan; e.connect(p); e = p; } e.connect(sfx); s.start(t); if (o.len) { q.gain.setValueAtTime(q.gain.value, t + o.len * .7); q.gain.linearRampToValueAtTime(0, t + o.len); s.stop(t + o.len); } return true;
}
function tone(f, dur, vol, type = 'sine', to = 0, when = 0, out = null) { if (!AC) return; const t = AC.currentTime + when, o = AC.createOscillator(), v = AC.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur); v.gain.setValueAtTime(0, t); v.gain.linearRampToValueAtTime(vol, t + min(.02, dur * .2)); v.gain.exponentialRampToValueAtTime(.0008, t + dur); o.connect(v); v.connect(out || master); o.start(t); o.stop(t + dur + .02); }
function thud(f, q, dur, vol, type = 'bandpass', bend = 1) { if (!AC) return; const t = AC.currentTime, s = AC.createBufferSource(), b = AC.createBiquadFilter(), v = AC.createGain(); s.buffer = noiseBuf; b.type = type; b.frequency.setValueAtTime(f, t); b.frequency.exponentialRampToValueAtTime(max(40, f * bend), t + dur); b.Q.value = q; v.gain.setValueAtTime(vol, t); v.gain.exponentialRampToValueAtTime(.001, t + dur); s.connect(b); b.connect(v); v.connect(sfx); s.start(t, Math.random()); s.stop(t + dur); }
// what each material sounds like: [step, dig, break, place]
const MAT = { stone: ['stepstone', 'mine', 'mine', 'mine'], dirt: ['stepdirt', 'dig', 'dig', 'soft'], grass: ['stepgrass', 'dig', 'dig', 'soft'], wood: ['stepwood', 'chop', 'plank', 'wood'], glass: ['tink', 'tink', 'smash', 'tink'], powder: ['stepsnow', 'stepsnow', 'dig', 'stepsnow'], leaf: ['leaf', 'leaf', 'leaf', 'leaf'], metal: ['metal', 'metal', 'metal', 'metal'] }, MATK = new Map();
const matOf = b => { let m = MATK.get(b); if (!m) { const q = BL[b]; m = q.kind === 2 || q.kind === 3 && q.snd === 'grass' ? 'leaf' : ['sand', 'rosesand', 'snow', 'ash', 'shingle'].includes(q.key) ? 'powder' : ['brightb', 'moonb', 'cart', 'rail', 'railz'].includes(q.key) ? 'metal' : q.snd; MATK.set(b, m); } return m; };
function hitSnd(b, k = 1, at) {
  const m = matOf(b), T = MAT[m] || MAT.stone, lf = m === 'leaf'; let ok;
  if (k < .5) ok = play(T[0], { v: lf ? .16 : m === 'glass' || m === 'metal' ? .16 : .34, at }); else if (k < .75) ok = play(T[1], { v: lf ? .3 : .42, r: 1.06, at }); else if (k < 1) ok = play(T[0], { v: .8, r: .86, at }) && play('thump', { v: .25, r: .8, at });
  else if (k < 1.3) ok = play(T[3], { v: lf ? .4 : .55, r: .94, at }); else { ok = play(T[2], { v: lf ? .55 : .8, r: m === 'stone' ? .74 : .9, at }); if (m === 'stone') play('stepstone', { v: .5, r: .7, d: .05, at }); if (m === 'dirt' || m === 'grass') play('soft', { v: .4, r: .8, at }); if (m === 'wood') play('twig', { v: .3, r: .8, at }); }
  if (!ok) thud(900, 1, .1, .2 * k);
}
let nextPad = 0;
function music() { // slow generative chords over an open scale
  if (!AC || AC.currentTime < nextPad || set.mus <= 0) return; const dp_ = inDeep(pl.z), root = dp_ ? 73.4 : g.night > .5 ? 98 : 130.8, sc = dp_ ? [0, 1, 5, 7, 8, 12] : g.night > .5 ? [0, 3, 7, 10, 14, 15] : [0, 2, 7, 9, 14, 16], base = root * [1, 1, 1.125, .75][floor(Math.random() * 4)];
  for (let i = 0; i < 3; i++) { const f = base * 2 ** (sc[floor(Math.random() * sc.length)] / 12), t = AC.currentTime + i * .7, o = AC.createOscillator(), o2 = AC.createOscillator(), v = AC.createGain(), b = AC.createBiquadFilter(); b.type = 'lowpass'; b.frequency.value = 700; o.type = 'triangle'; o.frequency.value = f; o2.type = 'sine'; o2.frequency.value = f * 2.003; v.gain.setValueAtTime(0, t); v.gain.linearRampToValueAtTime(.09, t + 2.6); v.gain.linearRampToValueAtTime(0, t + 8.5); o.connect(b); o2.connect(b); b.connect(v); v.connect(musicG); o.start(t); o2.start(t); o.stop(t + 9); o2.stop(t + 9); }
  const n = floor(Math.random() * 5); for (let i = 0; i < n; i++) tone(base * 4 * 2 ** (sc[floor(Math.random() * 5)] / 12), 2.6, .035, 'sine', 0, 1.5 + i * (.35 + Math.random() * .5), musicG); nextPad = AC.currentTime + 7 + Math.random() * 6;
}
// ── the air around you ──
const AM = { t: 0, leaves: 0, water: 0, sea: 0, fire: 0, lava: 0, open: 1, fall: 0, next: {}, wasWet: false, stroke: 0 };
const gustNow = t => clamp(.32 + .3 * sin(t * .23) + .22 * sin(t * .61 + 1.7) + .16 * sin(t * 1.37 + .6), 0, 1); // the same gusts bend the trees
function senseAir() { // a few random probes tell what stands nearby
  const px = floor(pl.x), py = floor(pl.y) + 1, pz = floor(pl.z); let lf = 0, wa = 0, run_ = 0; for (let i = 0; i < 34; i++) { const b = getB(px + (Math.random() * 19 | 0) - 9, py + (Math.random() * 12 | 0) - 2, pz + (Math.random() * 19 | 0) - 9); if (KIND[b] === 2) lf++; } for (let i = 0; i < 22; i++) { const x = px + (Math.random() * 31 | 0) - 15, z = pz + (Math.random() * 31 | 0) - 15; if (getB(x, SEA, z) === B.water) wa++; const b = getB(px + (Math.random() * 11 | 0) - 5, py + (Math.random() * 7 | 0) - 3, pz + (Math.random() * 11 | 0) - 5); if (WLEV[b] && b !== B.water) run_++; }
  AM.leaves = lerp(AM.leaves, min(1, lf / 7), .3); AM.water = lerp(AM.water, min(1, run_ / 4), .4); AM.sea = lerp(AM.sea, abs(py - SEA) < 14 ? min(1, wa / 12) : 0, .3); let f = 0, l = 0; for (const q of lamps) { if (q.b !== B.stoveon && KIND[q.b] !== 8) continue; const k = clamp(1 - hypot(q.x - pl.x, q.y - pl.y, q.z - pl.z) / 13, 0, 1); if (q.b === B.stoveon) f = max(f, k); else l = max(l, k); } AM.fire = f; AM.lava = l; let w = 0; for (const q of fallsNear()) w = max(w, clamp(1 - hypot(q.x - pl.x, clamp(pl.y, q.y0, q.y1) - pl.y, q.z - pl.z) / 44, 0, 1) ** 2 * (q.hot ? 0 : 1)); AM.fall = w;
}
const every = (k, a, b) => { if (!(AM.next[k] > g.t)) { const first = AM.next[k] === undefined; AM.next[k] = g.t + a + Math.random() * (b - a); return !first; } return false; };
const around = (r, up = 3) => { const a = Math.random() * 6.28; return [pl.x + cos(a) * r, pl.y + up, pl.z + sin(a) * r]; };
function ambience(dt) {
  g.gust = gustNow(g.t); if (!AC || !LOOP.wind) return; if ((AM.t -= dt) < 0) { AM.t = .25; if (mode !== 'panel') senseAir(); }
  const on = mode === 'title' ? .5 : 1, s = getL(...g.cam.map(floor)) & 15; AM.open = lerp(AM.open, s / 15, min(1, dt * 1.5)); const O = AM.open, U = g.under ? 1 : 0, G_ = g.gust, high = clamp((pl.y - 50) / 60, 0, 1), day = g.day * O, bi = column(floor(pl.x), floor(pl.z)).bio, green = ![4, 7, 8, 9, 10].includes(bi);
  if (!LOOP.rain && noiseBuf) { const s = AC.createBufferSource(), b = AC.createBiquadFilter(), v = AC.createGain(); s.buffer = noiseBuf; s.loop = true; b.type = 'bandpass'; b.frequency.value = 2600; b.Q.value = .35; v.gain.value = 0; s.connect(b); b.connect(v); v.connect(sfx); s.start(); LOOP.rain = { s, v, now: 0 }; }
  const want = { rain: WX.rain * (.03 + O * .13) * (WX.k > 1 ? 1.25 : 1), wind: inDeep(pl.z) ? .07 + G_ * .05 : O * (.05 + G_ * .16 + high * (.2 + G_ * .4)), rustle: O * AM.leaves * (.05 + G_ * G_ * 1.15), woods: day * (1 - g.night) * (green ? .10 + AM.leaves * .34 : 0) * (1 - high), crickets: O * g.night * (green ? .22 : 0) * (1 - high), stream: max(AM.water * .5, gush * .35), falls: AM.fall * 1.1, fire: max(AM.fire * .8, inDeep(pl.z) ? .16 : 0), under: U * .8, boil: AM.lava * .5 };
  for (const k in LOOP) { const l = LOOP[k], w = k === 'under' ? want[k] : want[k] * (U ? .3 : 1); l.now = lerp(l.now, w * on, min(1, dt * (k === 'under' ? 6 : 1.8))); l.v.gain.value = l.now < .002 ? 0 : l.now; }
  if (LOOP.boil) LOOP.boil.s.playbackRate.value = .5; muff.frequency.value = lerp(muff.frequency.value, U ? 620 : 19000, min(1, dt * 7)); echo.gain.value = lerp(echo.gain.value, U ? .25 : clamp(1 - O * 1.6, 0, 1) * .5, min(1, dt * 2)); if (mode !== 'play') return;
  if (AM.sea > .2 && O > .4 && every('sea', 2.6, 4.6)) play('~wave' + (Math.random() * 3 | 0), { v: .6 * AM.sea, w: .2 }); if (AM.leaves > .12 && O > .3 && G_ > .55 && every('lf', .5, 1.6)) play('leaf', { v: .5 * G_, at: around(6, 4), r: .85 });
  if (inDeep(pl.z) && every('deep', 9, 26)) play('roar', { v: .16, r: .32, at: around(30, 6), R: 60 }); if (O < .3 && pl.y < 60 && !inDeep(pl.z) && every('drip', 2.5, 9)) play('drip', { v: .7, at: around(8), w: .5 }); if (day > .5 && green && !raining() && every('bird', 6, 17)) play('bird', { v: .45, at: around(17, 8), R: 40 }); if (g.night > .7 && O > .5 && green) { if (every('owl', 22, 60)) play('owl', { v: .5, at: around(24, 8), R: 46 }); if (every('wolf', 70, 190)) play('wolf', { v: .35, at: around(34, 4), R: 60, r: .95 }); }
  if (day > .4 && (bi === 9 || AM.sea > .7) && every('gull', 9, 26)) play('gull', { v: .4, at: around(18, 12), R: 42 }); if (bi === 5 && O > .4 && every('frog', 1.5, 6)) play('frog', { v: .4, at: around(11, 0) }); if (AM.lava > .1 && every('blip', .8, 3)) play('bub', { v: .5 * AM.lava, r: .4, at: around(4, 0) });
  // your own body in the water
  const wet = !pl.ride && inWater(pl.x, pl.y + .3, pl.z), sp = hypot(pl.vx, pl.vy * .7, pl.vz); if (wet !== AM.wasWet) { AM.wasWet = wet; if (wet) play(pl.vy < -6 ? 'bigsplash' : 'splash', { v: clamp(.3 - pl.vy * .06, .3, 1) }); else play('drip', { v: .5 }), play('swim', { v: .3 }); }
  if (wet && sp > .7) { AM.stroke += dt * (.7 + sp * .32); if (AM.stroke > 1) { AM.stroke = 0; if (U) { play('swim', { v: .5, r: .62 }); play('bub', { v: .35 }); } else play(pl.ground ? 'splash' : 'swim', { v: pl.ground ? .3 : .55, r: .9 }); } } if (U && every('air', 1.6, 4)) play('bub', { v: .5, r: .8 });
  if (pl.glide && every('air2', .5, .9)) play('cloth', { v: .3 });
}
const oarSnd = back => { play('swim', { v: .5, r: back ? .74 : .82 }); play('creak', { v: .16, r: .7, d: .05 }); play('splash', { v: .22, r: .9, d: .1 }); play('drip', { v: .4, d: .55, r: 1.2 }); };
