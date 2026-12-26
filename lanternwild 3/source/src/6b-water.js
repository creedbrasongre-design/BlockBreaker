// ───────── flowing water ─────────
// The sea (B.water) is a full, endless block. Everything that runs out of it is a real amount: 1 to 8 eighths of a block,
// never created or lost on the way. It falls, runs toward the nearest drop, levels out, and if nothing full feeds it,
// soaks into natural ground and gathers in the nearest lower basin.
const wetSet = new Set(), rest = new Map(), LAT = [0, 1, 4, 5]; let watT = 0, soakT = 0, gush = 0, spots = new Map();
const PERM = new Uint8Array(256); for (const k of ['turf', 'loam', 'slate', 'sand', 'snow', 'basalt', 'cinder', 'ember', 'moss']) PERM[B[k]] = 1; // built floors are watertight
const at3 = i => { const y = i / WW | 0, r = i - y * WW, z = r / W | 0, x = r - z * W, s = slots[(x >> 4) + (z >> 4) * SL]; return [s.cx * 16 + (x & 15), y, s.cz * 16 + (z & 15)]; };
const nbr = (i, d) => { const y = i / WW | 0, r = i - y * WW, z = r / W | 0; return step(i, r - z * W, z, y, d); };
let sprT = 0, bellN = 0, wt = 0, rush = 0, strT = 0; const srcT = new Map(); // when water in a cell last came from the sea
const carry = (i, j) => { const t = srcT.get(i); if (t !== undefined && t > (srcT.get(j) ?? -9)) srcT.set(j, t); };
function canFill(j) { if (j < 0) return false; const k = KIND[blk[j]]; if (k !== 0 && k !== 3 && k !== 4) return false; if (bellN) { const c = at3(j); if (heldDry(c[0], c[1], c[2])) return false; } return true; }
const lev = j => WLEV[blk[j]];
function wake(i) { wetSet.add(i); rest.delete(i); for (let d = 0; d < 6; d++) { const j = nbr(i, d); if (j >= 0 && WLEV[blk[j]]) { wetSet.add(j); rest.delete(j); } } }
function wakeAt(x, y, z) { if (ready(x >> 4, z >> 4) && y >= 0 && y < H) wake(idx(x, y, z)); }
function wakeNear(x, y, z) { // a new opening calls to any water within reach of it
  wakeAt(x, y, z); for (let a = -8; a < 9; a++) for (let b = -8; b < 9; b++) for (let c = 0; c < 3; c++) { if (!ready((x + a) >> 4, (z + b) >> 4) || y + c >= H) continue; const i = idx(x + a, y + c, z + b), v = blk[i]; if (WLEV[v] && v !== B.water) { wetSet.add(i); rest.delete(i); } }
}
function putW(j, L, F_) {
  if (NET.frozen && !NET.put) return;
  const c = at3(j), o = blk[j]; if (KIND[o] === 3) { setBlock(c[0], c[1], c[2], 0); if (!build && BL[o].drop) dropItem(BL[o].drop, c[0] + .5, c[1] + .5, c[2] + .5); }
  const b = F_ || WID[L]; if (blk[j] === b) return; blk[j] = b; changes++; const cx = c[0] >> 4, cz = c[2] >> 4, lx = c[0] & 15, lz = c[2] & 15, k = ckey(cx, cz), s = slotAt(cx, cz);
  if (!edits.has(k)) edits.set(k, new Map()); edits.get(k).set(lx | lz << 4 | c[1] << 8, b); if (NET.on && !NET.put) netNote(...c); if (L && c[1] + 1 > s.top) s.top = min(H - 1, c[1] + 1);
  const mark = (a, e) => { if (ready(cx + a, cz + e)) { const q = slotAt(cx + a, cz + e); q.wet = q.wet || g.t + .001; } }; const ax = lx === 0 ? -1 : lx === 15 ? 1 : 0, az = lz === 0 ? -1 : lz === 15 ? 1 : 0; mark(0, 0); if (ax) mark(ax, 0); if (az) mark(0, az); if (ax && az) mark(ax, az); wake(j);
}
const FW = B.fallw, falls = j => { const u = nbr(j, 3); return canFill(u) && (blk[u] === B.water || blk[u] === FW || lev(u) < 8); };
// ── falling water: an unbroken stream (B.fallw) hangs from its source to wherever it lands. The stream itself holds no
// counted water; what goes in at the top comes out at the foot. Cut the source and it falls away from the top down. ──
const tops = new Set(), feet = new Map();
const stream_ = j => { putW(j, 8, FW); srcT.set(j, max(srcT.get(j) ?? -9, wt)); };
function held(i) { const a = nbr(i, 2); if (a >= 0 && (WLEV[blk[a]] || blk[a] === B.head || blk[a] === B.springon)) return 2; for (const d of LAT) { const j = nbr(i, d); if (j < 0 || blk[j] === B.water || blk[j] === B.head || blk[j] === B.springon) return 2; } return wt - (srcT.get(i) ?? -99) < 1.7 ? 1 : 0; }
function footOf(j) { let u = nbr(j, 3); while (u >= 0 && blk[u] === FW) { j = u; u = nbr(j, 3); } return j; }
function pourInto(j, m) { // returns how much came out at the foot
  const top = j; j = footOf(j); srcT.set(top, wt); srcT.set(j, wt); const g = nbr(j, 3);
  if (canFill(g)) { if (blk[g] === B.water) return m; const c = min(m, 8 - lev(g)); if (c > 0) { putW(g, lev(g) + c); srcT.set(g, wt); return c; } }
  let left = m; for (let n = 0; n < 4 && left > 0; n++) { let b = -1, bv = 8; for (const d of LAT) { const k = nbr(j, d); if (!canFill(k) || blk[k] === FW) continue; if (blk[k] === B.water) return m; if (lev(k) < bv) { bv = lev(k); b = k; } } if (b < 0) break; const c = min(left, 8 - bv, max(1, ceil(m / 2))); putW(b, bv + c); srcT.set(b, wt); left -= c; }
  if (left === m && canFill(j)) { let a = nbr(j, 2); if (a >= 0 && blk[a] === FW) { putW(j, min(8, m)); srcT.set(j, wt); return min(8, m); } } return m - left;
}
function sourceOf(j) { let a = nbr(j, 2), n = 0; while (a >= 0 && blk[a] === FW && n++ < H) { j = a; a = nbr(j, 2); } for (const d of [2, ...LAT]) { const k = nbr(j, d); if (k < 0) continue; if (blk[k] === B.head || blk[k] === B.springon) return 1; if (blk[k] === B.water) return isOcean(k) && !springFed ? 2 : 1; } return 0; }
function roomy(j, cap) { // has the water at the foot already spread as far as this source keeps it?
  const q = [], seen = new Set([j]); for (const d of [3, ...LAT]) { const k = nbr(j, d); if (k >= 0 && lev(k) && blk[k] !== FW) { seen.add(k); q.push(k); } } for (let n = 0; n < q.length; n++) { if (blk[q[n]] === B.water) continue; if (q.length > cap) return false; for (const d of [0, 1, 4, 5, 3]) { const k = nbr(q[n], d); if (k >= 0 && !seen.has(k) && lev(k) && blk[k] !== FW) { seen.add(k); q.push(k); } } } return true;
}
function runStreams() { // streams that lost their source fall away; streams with one keep the pool at their foot supplied
  for (const i of tops) { if (blk[i] !== FW) { tops.delete(i); continue; } const h = held(i); if (h === 2) tops.delete(i); else if (!h) { tops.delete(i); putW(i, 0); } }
  for (const [j, f] of feet) { if (blk[j] !== FW || footOf(j) !== j) { feet.delete(j); continue; } if (f.t > wt) continue; f.t = wt + .9; const c = at3(j); if (!ready(c[0] >> 4, c[2] >> 4)) { feet.delete(j); continue; } const g = nbr(j, 3); if (g >= 0 && blk[g] === B.water) { f.on = 0; continue; } f.on = sourceOf(j); if (!f.on) { feet.delete(j); continue; } if (!roomy(j, f.on === 2 ? 1500 : 160)) f.on = 0; }
  for (const [j, f] of feet) if (f.on && blk[j] === FW) pourInto(j, f.on === 2 ? 8 : 2);
}
// first step toward the closest place to fall, within seven blocks along the floor
const fq = new Int32Array(260), fd = new Int8Array(260);
function findDrop(i) {
  let n = 0; const seen = new Set([i]); for (const d of LAT) { const j = nbr(i, d); if (canFill(j) && blk[j] !== B.water && (lev(j) < 8 || blk[j] === FW)) { if (falls(j)) return d; if (blk[j] === FW) continue; seen.add(j); fq[n] = j; fd[n++] = d; } }
  let end = n, depth = 1; for (let q = 0; q < n && depth < 7; q++) { if (q === end) { end = n; depth++; } for (const d of LAT) { const j = nbr(fq[q], d); if (seen.has(j) || !canFill(j) || blk[j] === B.water || (lev(j) === 8 && !(blk[j] === FW && falls(j)))) continue; if (falls(j)) return fd[q]; seen.add(j); if (n < 256) { fq[n] = j; fd[n++] = fd[q]; } } }
  return -1;
}
// levelling: first step toward shallower water in the same sheet, so pools end up flat
function findLow(i, L) {
  let n = 0; const seen = new Set([i]); for (const d of LAT) { const j = nbr(i, d); if (canFill(j) && blk[j] !== B.water && lev(j) < L) { seen.add(j); fq[n] = j; fd[n++] = d; if (lev(j) < L - 1) return d; } }
  for (let q = 0; q < n; q++) for (const d of LAT) { const j = nbr(fq[q], d); if (seen.has(j) || !canFill(j) || blk[j] === B.water) continue; if (lev(j) < L - 1) return fd[q]; seen.add(j); if (n < 250) { fq[n] = j; fd[n++] = fd[q]; } } return -1;
}
let sheets = new Map(); // a sheet level with the sea's own surface keeps its tapering edge; anything lower fills
function seaSheet(i) { const hit = sheets.get(i); if (hit !== undefined) return hit; const seen = new Set([i]), q = [i]; let sea = false; for (let n = 0; n < q.length && n < 260 && !sea; n++) for (const d of LAT) { const j = nbr(q[n], d); if (j < 0 || seen.has(j)) continue; if (blk[j] === B.springon || (blk[j] === B.water && !lev(nbr(j, 2)))) { sea = true; break; } if (blk[j] === B.water) break; if (lev(j)) { seen.add(j); q.push(j); } } for (const j of q) sheets.set(j, sea); return sea; }
// The open sea never runs low. Any body small enough to be closed off is a fixed amount of water that can only be moved.
const oceans = new Map(), CLOSED = 6000;
function isOcean(i) {
  const hit = oceans.get(i); if (hit && hit[0] > wt) { springFed = hit[1]; return true; } poolN2 = 0; springFed = false; let sea = false; seenO.add(i); poolO[poolN2++] = i;
  for (let q = 0; q < poolN2 && !sea; q++) for (let d = 0; d < 6; d++) { const j = nbr(poolO[q], d); if (j < 0) { if (d !== 2 && d !== 3) { sea = true; break; } continue; } if (blk[j] === B.head) { sea = springFed = true; break; } if (blk[j] !== B.water || seenO.has(j)) continue; if (poolN2 >= CLOSED) { sea = true; break; } seenO.add(j); poolO[poolN2++] = j; }
  seenO.clear(); if (sea) { if (oceans.size > 500) oceans.clear(); oceans.set(i, [wt + 4, springFed]); } return sea;
}
const seenO = new Set(), poolO = new Int32Array(CLOSED + 4); let poolN2 = 0, springFed = false; // a high pool with a spring stone in it never runs dry
function closeOff(i) { // after isOcean said no: the whole body becomes countable water
  const n = poolN2, tops = []; for (let q = 0; q < n; q++) { const c = poolO[q]; if (blk[c] === B.water) putW(c, 8); if (lit[c + WW] & 15) tops.push(c + WW); } for (const c of tops) if (blk[c] !== B.water) pushQ(c); flood();
}
// find room for an amount of water around a cell; `into` lets the cell itself take some
function displace(i, units, into) {
  bellN = Object.keys(bells).length; const q = [i], seen = new Set(q); for (let n = 0; n < q.length && n < 1500 && units > 0; n++) { const c = q[n]; if (n || into) { if (blk[c] === B.water) return; const L = lev(c), f = min(8 - L, units); if (f > 0) { putW(c, L + f); units -= f; } } for (const d of [0, 1, 4, 5, 3, 2]) { const j = nbr(c, d); if (!seen.has(j) && canFill(j)) { seen.add(j); q.push(j); } } }
}
const mouth = i => { if (canFill(nbr(i, 3)) && blk[nbr(i, 3)] !== B.water && lev(nbr(i, 3)) < 8) return true; for (const d of LAT) { const j = nbr(i, d); if (canFill(j) && blk[j] !== B.water && lev(j) < 8) return true; } return false; };
function mendFall(f, i) { // the pool at the head of a natural fall fills itself again from its spring stone
  const [dx, dz] = f.d; for (let u = 1; u <= 5; u++) for (let p = -f.w; p <= f.w; p++) { const x = f.hd[0] + dx * u + dz * p, z = f.hd[2] + dz * u + dx * p, y = f.y1; if (!ready(x >> 4, z >> 4)) continue; const j = idx(x, y, z); if (blk[j] === B.water || blk[j] === FW || !canFill(j) || canFill(j - WW) && blk[j - WW] !== B.water) continue; let by = u === 1 && !p; for (const e of LAT) { const k = nbr(j, e); if (k >= 0 && blk[k] === B.water) by = true; } if (!by) continue; if (KIND[blk[j]] === 3) putW(j, 1); setBlock(x, y, z, B.water); wake(j); }
}
function runSprings() { for (const f of fallsNear()) if (!f.hot) { const D = f; if (hypot(D.x - pl.x, D.z - pl.z) < 90) for (const q of headsOf(D)) { const i = idx(...q); if (blk[i] !== B.head) continue; mendFall(D, i); } } for (const k in springs) { const [x, y, z] = springs[k]; if (!ready(x >> 4, z >> 4)) continue; const i = idx(x, y, z); if (blk[i] !== B.springon) continue; for (const d of [2, 0, 1, 4, 5]) { const j = nbr(i, d); if (canFill(j) && blk[j] !== B.water && lev(j) < 7) { putW(j, 7); srcT.set(j, wt); } } } }
function flowCell(i) { // true when anything moved
  const b = blk[i]; let L = WLEV[b]; if (!L) return false; const u = nbr(i, 3);
  if (b === B.water && !mouth(i)) return false; if (b === B.water && !isOcean(i)) { closeOff(i); return true; }
  if (b === B.water) { // the sea feeds every opening beside or beneath it
    if (springFed && !roomy(i, 120)) return false; /* a spring keeps a stream running, not a flood */
    let gave = false; if (canFill(u) && blk[u] !== B.water && lev(u) < 8) { const f = nbr(u, 3); if (f >= 0 && (!canFill(f) || blk[f] === B.water)) { const c = at3(u); if (KIND[blk[u]] === 3) putW(u, 1); setBlock(c[0], c[1], c[2], B.water); wake(u); } else stream_(u); gave = true; }
    for (const d of LAT) { const j = nbr(i, d); if (!canFill(j) || blk[j] === B.water) continue; let n = 0; for (const e of LAT) { const k = nbr(j, e); if (k >= 0 && blk[k] === B.water) n++; } const f = nbr(j, 3); if (n > 1 && f >= 0 && (!canFill(f) || blk[f] === B.water)) { const c = at3(j); if (KIND[blk[j]] === 3) putW(j, 1); setBlock(c[0], c[1], c[2], B.water); wake(j); gave = true; } else if (lev(j) < 8 && falls(j)) { stream_(j); gave = true; } else { const T = lev(nbr(i, 2)) ? 8 : 7; if (lev(j) < T) { putW(j, T); srcT.set(j, wt); gave = true; } } } // below the surface the sea presses in and fills to the roof
    if (gave) wetSet.add(i); return gave;
  }
  if (b === FW) { // part of a stream
    const h = held(i); if (!h) { tops.delete(i); putW(i, 0); return true; } if (h === 1) tops.add(i); if (canFill(u) && !lev(u)) { putW(u, 8, FW); srcT.set(u, srcT.get(i) ?? wt); return true; } if (u < 0 || blk[u] !== FW) { if (!feet.has(i)) feet.set(i, { t: 0, on: 0 }); } return false;
  }
  if (canFill(u) && blk[u] === FW) { const m = pourInto(u, L); if (m === L) { if (lev(nbr(i, 2)) || falls(u)) { stream_(i); tops.add(i); } else putW(i, 0); return true; } if (m) { putW(i, L - m); return true; } }
  else if (canFill(u) && lev(u) < 8 && (falls(u) || blk[nbr(i, 2)] === FW)) { const m = min(L, 8 - lev(u)); putW(u, lev(u) + m); carry(i, u); if (m === L) { stream_(i); tops.add(i); } else putW(i, L - m); return true; } // it leaves a stream behind it
  else if (canFill(u)) { if (blk[u] === B.water) { if (blk[nbr(i, 2)] === FW) stream_(i); else putW(i, 0); return true; } const m = min(L, 8 - lev(u)); if (m > 0) { const v = lev(u); putW(i, L - m); putW(u, v + m); carry(i, u); return true; } }
  const d = findDrop(i); if (d >= 0) { const j = nbr(i, d), v = lev(j); if (blk[j] === FW) { const m = pourInto(j, L); if (m) { putW(i, L - m); if (held(j) < 2) tops.add(j); return true; } } else if (v <= L) { const f = min(8 - v, max(1, ceil(L * .6))); putW(i, L - f); putW(j, v + f); carry(i, j); return true; } }
  let best = -1, bv = L - 1; for (const e of LAT) { const j = nbr(i, e); if (canFill(j) && blk[j] !== B.water && lev(j) < bv) { bv = lev(j); best = j; } }
  if (best >= 0) { const f = max(1, (L - bv) >> 1); putW(i, L - f); putW(best, bv + f); carry(i, best); return true; }
  if (L > 1 && !seaSheet(i)) { const e = findLow(i, L); if (e >= 0) { const j = nbr(i, e), v = lev(j); putW(i, L - 1); putW(j, v + 1); carry(i, j); return true; } }
  return false;
}
// water you set down yourself is yours: it still falls, spreads and finds its level, but the ground never drinks it
const pours = new Set(), pourKey = (x, y, z) => (x >> 3) + ',' + (y >> 3) + ',' + (z >> 3); function pourAt(x, y, z) { const f = groundAt(x, z, y); for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (let v = y + 8; v > f - 14; v -= 8) pours.add(pourKey(x + a * 8, v, z + b * 8)); if (pours.size > 1200) { const it = pours.values(); while (pours.size > 1000) pours.delete(it.next().value); } }
const basins = new Set(); // low ground where soaked water has gathered
// Is this body of water joined to a source? Contact with the sea or a wellspring counts, so does water that left one moments ago, and a pool deep enough to hold nearly a full block keeps itself.
const poolQ = new Int32Array(40000); let poolN = 0;
function isFed(i) {
  if (seenB[i]) return seenB[i] === 2; const from = poolN; let fed = false; seenB[i] = 3; poolQ[poolN++] = i;
  for (let q = from; q < poolN; q++) { const c = poolQ[q]; if (lev(c) > 5) fed = true; if (pours.size && !fed && (q === from || !(q & 7)) && pours.has(pourKey(...at3(c)))) fed = true; if (wt - (srcT.get(c) ?? -99) < 5) fed = true; for (let d = 0; d < 6; d++) { const j = nbr(c, d); if (j >= 0 && (blk[j] === B.springon || blk[j] === B.head)) fed = true; if (j < 0 || seenB[j] || !WLEV[blk[j]]) continue; if (blk[j] === B.water) { fed = true; continue; } if (poolN >= 39990) { fed = true; break; } seenB[j] = 3; poolQ[poolN++] = j; } if (poolN >= 39990) break; }
  if (fed) for (let q = from; q < poolN; q++) seenB[poolQ[q]] = 2; return fed;
}
// When a changed piece of the world loads, everything the player dug or flooded there is put under the water rules again.
function settle(s) { if (s.calm) return; s.calm = true; const ed = edits.get(ckey(s.cx, s.cz)); if (!ed) return; const x0 = ms(s.cx) * 16, z0 = ms(s.cz) * 16; for (const [k, b] of ed) if (b === 0 || KIND[b] > 2) wake(x0 + (k & 15) + (z0 + (k >> 4 & 15)) * W + (k >> 8) * WW); rush = max(rush, 1800); }
const RINGS = []; for (let a = -24; a <= 24; a++) for (let b = -24; b <= 24; b++) { const d = hypot(a, b); if (d <= 24) RINGS.push([a, b, d]); } RINGS.sort((a, b) => a[2] - b[2]);
function lowSpot(i) { // nearest lower ground (nearby hollows win over deep caves), followed downhill to the bottom of its basin
  const [x, y, z] = at3(i), key = (x >> 2) + ',' + y + ',' + (z >> 2), hit = spots.get(key); if (hit && hit.t > wt) return hit.j; let best = -1, bs = 1e9;
  for (const [a, b, d] of RINGS) { if (d >= bs) break; if (!ready((x + a) >> 4, (z + b) >> 4)) continue; for (let v = y - 1; v > max(0, y - 14); v--) { const j = idx(x + a, v, z + b), s = d + (y - v) * 2; if (s >= bs) break; if (!canFill(j) || (lev(j) === 8 && canFill(j + WW))) continue; const f = blk[j - WW]; if (!(PERM[f] || lev(j - WW) === 8)) { if (!canFill(j - WW)) break; continue; } bs = s; best = j; break; } }
  if (best >= 0) for (let n = 0; n < 70; n++) { const u = nbr(best, 3); if (canFill(u) && lev(u) < 8) { best = u; continue; } const d = findDrop(best); if (d < 0) break; best = nbr(best, d); }
  if (spots.size > 300) spots.clear(); spots.set(key, { j: best, t: wt + 4 }); return best;
}
function soak() { // water without a source soaks away to the nearest low ground, then dries up for good
  let soaked = 0, dried = 0, tries = 0; poolN = 0;
  for (const [i, t] of rest) {
    if (dried > 110 || tries++ > 900) break; if (wt - t < 1.3) continue; const L = lev(i); rest.delete(i); if (!L || blk[i] === B.water || blk[i] === FW || isFed(i)) continue;
    const up = nbr(i, 2), u = nbr(i, 3); if (up >= 0 && lev(up)) { rest.set(i, wt - .6); continue; } // from the surface down
    let j = -1; if (soaked < 14 && L < 8 && u >= 0 && PERM[blk[u]] && !basins.has(at3(i).join())) { j = lowSpot(i); while (j >= 0 && lev(j) === 8 && blk[j] !== B.water) j = nbr(j, 2); if (j >= 0 && (!canFill(j) || (j / WW | 0) >= (i / WW | 0))) j = -1; }
    putW(i, L - 1); dried++; if (j >= 0) { soaked++; if (blk[j] !== B.water) { putW(j, lev(j) + 1); basins.add(at3(j).join()); } }
  }
  for (let q = 0; q < poolN; q++) seenB[poolQ[q]] = 0;
}
function waterStep() {
  wt += .1; soakT -= .1; if ((sprT -= .1) <= 0) { sprT = .4; runSprings(); } if ((strT -= .1) <= 0) { strT = .2; runStreams(); } if (wetSet.size) {
    sheets.clear(); const t0 = performance.now(), list = [...wetSet].sort((a, b) => a - b); // lowest first, so falling columns keep together
    for (let n = 0; n < list.length; n++) { const i = list[n]; if (n > 1400 || (n & 15) === 15 && performance.now() - t0 > 5) break; wetSet.delete(i); if (!lev(i)) continue; if (flowCell(i)) { if (lev(i)) wetSet.add(i); const c = n % 9 || rush ? null : at3(i); if (c && hypot(c[0] - pl.x, c[1] - pl.y, c[2] - pl.z) < 15) gush = min(1, gush + .25); } else if (blk[i] !== B.water) rest.set(i, wt); }
  }
  if (soakT <= 0 && rest.size) { soakT = .35; soak(); if (srcT.size > 4000) for (const [k, t] of srcT) if (wt - t > 6) srcT.delete(k); }
}
// Nothing is ever left hanging: a slow sweep keeps passing over all the water around you and wakes any of it that has somewhere to go.
let swP = 0; function sweepWater() {
  const R_ = 40, S = R_ * 2, x0 = floor(pl.x) - R_, z0 = floor(pl.z) - R_, lo = max(1, floor(pl.y) - 44), hi = min(H - 2, floor(pl.y) + 60); for (let n = 0; n < 260; n++, swP = (swP + 1) % (S * S)) {
    const x = x0 + swP % S, z = z0 + (swP / S | 0); if (!ready(x >> 4, z >> 4)) continue; const s = slotAt(x >> 4, z >> 4); for (let y = lo, i = idx(x, lo, z); y <= hi; y++, i += WW) { const b = blk[i], L = WLEV[b]; if (!L || wetSet.has(i)) continue; const u = i - WW; if (canFill(u) && lev(u) < 8 && blk[u] !== B.water) { wetSet.add(i); continue; } if (s.calm && b !== B.water && b !== FW) continue; if (b === B.water ? mouth(i) : b === FW ? !held(i) || !feet.has(i) && blk[u] !== FW : L > 1 && LAT.some(d => { const j = nbr(i, d); return canFill(j) && blk[j] !== B.water && (blk[j] === FW ? falls(j) : lev(j) < L - 1); })) wetSet.add(i); }
  }
}
function runWater(dt) {
  bellN = Object.keys(bells).length; watT -= dt; if (!wetSet.size && !rest.size) rush = 0;
  if (rush > 0) { const t0 = performance.now(); while (rush > 0 && performance.now() - t0 < 5 && (wetSet.size || rest.size)) { rush--; waterStep(); } watT = .1; } // a freshly loaded place catches up on minutes of flow at once
  else if (watT <= 0) { watT = .1; if (mode === 'play') sweepWater(); waterStep(); }
  if (gush > .3 && Math.random() < dt * 1.5) play('pour', { v: .3 * gush, w: .4 }); gush = max(0, gush - dt * .8);
}
// how high the water stands inside a cell, and whether a point is under it
function inWater(x, y, z) { const X = floor(x), Y = floor(y), Z = floor(z), L = WLEV[getB(X, Y, Z)]; return L > 0 && (WLEV[getB(X, Y + 1, Z)] > 0 || y - Y < L / 8 * .9); }
