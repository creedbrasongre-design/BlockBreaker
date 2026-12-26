// ───────── maths ─────────
const { PI, sin, cos, abs, min, max, floor, sqrt, hypot, exp, round } = Math;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, v) => { v = clamp((v - a) / (b - a), 0, 1); return v * v * (3 - 2 * v); };
const $ = id => document.getElementById(id);
const norm3 = v => { const l = hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

const M4 = {
  mul(a, b) {
    const o = new Float32Array(16);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++)
      o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    return o;
  },
  persp(fov, asp, n, f) {
    const t = 1 / Math.tan(fov / 2);
    return new Float32Array([t / asp, 0, 0, 0, 0, t, 0, 0, 0, 0, (f + n) / (n - f), -1, 0, 0, 2 * f * n / (n - f), 0]);
  },
  // view rotation only (the renderer is camera-relative)
  view(r, u, b) { return new Float32Array([r[0], u[0], b[0], 0, r[1], u[1], b[1], 0, r[2], u[2], b[2], 0, 0, 0, 0, 1]); },
  ortho(w, n, f) { return new Float32Array([2 / w, 0, 0, 0, 0, 2 / w, 0, 0, 0, 0, -2 / (f - n), 0, 0, 0, -(f + n) / (f - n), 1]); },
  inv(m) {
    const o = new Float32Array(16), [a, b, c, d, e, f, g, h, i, j, k, l, p, n, q, r] = m;
    const A = a * f - b * e, B = a * g - c * e, C = a * h - d * e, D = b * g - c * f, E = b * h - d * f, F = c * h - d * g,
      G = i * n - j * p, H = i * q - k * p, I = i * r - l * p, J = j * q - k * n, K = j * r - l * n, L = k * r - l * q;
    const t = 1 / (A * L - B * K + C * J + D * I - E * H + F * G);
    o[0] = (f * L - g * K + h * J) * t; o[1] = (c * K - b * L - d * J) * t; o[2] = (n * F - q * E + r * D) * t; o[3] = (k * E - j * F - l * D) * t;
    o[4] = (g * I - e * L - h * H) * t; o[5] = (a * L - c * I + d * H) * t; o[6] = (q * C - p * F - r * B) * t; o[7] = (i * F - k * C + l * B) * t;
    o[8] = (e * K - f * I + h * G) * t; o[9] = (b * I - a * K - d * G) * t; o[10] = (p * E - n * C + r * A) * t; o[11] = (j * C - i * E - l * A) * t;
    o[12] = (f * H - e * J - g * G) * t; o[13] = (a * J - b * H + c * G) * t; o[14] = (n * B - p * D - q * A) * t; o[15] = (i * D - j * B + k * A) * t;
    return o;
  }
};

// ───────── seeded noise ─────────
const P = new Uint8Array(512), GX = [1, -1, 1, -1, 1.4, -1.4, 0, 0], GY = [1, 1, -1, -1, 0, 0, 1.4, -1.4];
let SEED = -1;
function seedNoise(s) {
  SEED = s | 0; let a = s >>> 0;
  const rnd = () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const p = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) { const j = floor(rnd() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; }
  for (let i = 0; i < 512; i++) P[i] = p[i & 255];
}
const fade = t => t * t * t * (t * (t * 6 - 15) + 10);
function n2(x, y) {
  let X = floor(x), Y = floor(y); x -= X; y -= Y; X &= 255; Y &= 255;
  const u = fade(x), v = fade(y), a = P[X] + Y, b = P[X + 1] + Y;
  const g = (h, x, y) => GX[h & 7] * x + GY[h & 7] * y;
  return lerp(lerp(g(P[a], x, y), g(P[b], x - 1, y), u), lerp(g(P[a + 1], x, y - 1), g(P[b + 1], x - 1, y - 1), u), v);
}
function g3(h, x, y, z) { h &= 15; const u = h < 8 ? x : y, v = h < 4 ? y : h === 12 || h === 14 ? x : z; return (h & 1 ? -u : u) + (h & 2 ? -v : v); }
function n3(x, y, z) {
  let X = floor(x), Y = floor(y), Z = floor(z); x -= X; y -= Y; z -= Z; X &= 255; Y &= 255; Z &= 255;
  const u = fade(x), v = fade(y), w = fade(z), A = P[X] + Y, AA = P[A] + Z, AB = P[A + 1] + Z, B = P[X + 1] + Y, BA = P[B] + Z, BB = P[B + 1] + Z;
  return lerp(lerp(lerp(g3(P[AA], x, y, z), g3(P[BA], x - 1, y, z), u), lerp(g3(P[AB], x, y - 1, z), g3(P[BB], x - 1, y - 1, z), u), v),
    lerp(lerp(g3(P[AA + 1], x, y, z - 1), g3(P[BA + 1], x - 1, y, z - 1), u), lerp(g3(P[AB + 1], x, y - 1, z - 1), g3(P[BB + 1], x - 1, y - 1, z - 1), u), v), w);
}
const fbm = (x, y, o) => { let s = 0, a = .5; for (let i = 0; i < o; i++) { s += a * n2(x, y); x = x * 2.03 + 17; y = y * 2.03 - 9; a *= .5; } return s; };
function hash(x, y, z) {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647) ^ Math.imul(SEED, 1274126177);
  h = Math.imul(h ^ h >>> 13, 1274126177); h = Math.imul(h ^ h >>> 15, 2246822519); return ((h ^ h >>> 16) >>> 0) / 4294967296;
}

// ───────── blocks ─────────
// kind: 0 air 1 solid 2 leaves 3 plant (crossed quads) 4 water 5 glass 6 lantern model
const BL = [], B = {}, isI = id => (id >= 100 && id < 128) || id >= 256; // is this number a carried item rather than a block?
function def(key, name, o) { const id = BL.length; B[key] = id; BL.push(Object.assign({ id, key, name, kind: 1, hard: .8, snd: 'stone', em: 0, drop: id }, o)); }
def('air', 'Air', { kind: 0 });
def('turf', 'Meadow turf', { t: 'turf', s: 'turfside', b: 'loam', hard: .5, snd: 'grass', tint: 1 });
def('loam', 'Loam', { s: 'loam', hard: .45, snd: 'dirt' });
def('slate', 'Slate', { s: 'slate', hard: 1.5 });
def('sand', 'Shell sand', { s: 'sand', hard: .4, snd: 'dirt' });
def('water', 'Water', { kind: 4, s: 'water', hard: 99 });
def('log', 'Amberwood trunk', { t: 'logtop', s: 'log', b: 'logtop', hard: 1, snd: 'wood' });
def('leaf', 'Elm leaves', { kind: 2, s: 'leaf', hard: .2, snd: 'grass', tint: 1 });
def('gold', 'Amber leaves', { kind: 2, s: 'gold', hard: .2, snd: 'grass' });
def('red', 'Rowan leaves', { kind: 2, s: 'red', hard: .2, snd: 'grass' });
def('pinelog', 'Silverpine trunk', { t: 'pinetop', s: 'pinelog', b: 'pinetop', hard: 1, snd: 'wood' });
def('pine', 'Silverpine needles', { kind: 2, s: 'pine', hard: .2, snd: 'grass' });
def('dusklog', 'Duskwood trunk', { t: 'dusktop', s: 'dusklog', b: 'dusktop', hard: 1, snd: 'wood' });
def('dusk', 'Duskwood leaves', { kind: 2, s: 'dusk', hard: .2, snd: 'grass' });
def('snow', 'Snow', { s: 'snow', hard: .35, snd: 'dirt' });
def('basalt', 'Basalt', { s: 'basalt', hard: 2 });
def('cinder', 'Cinder seam', { s: 'cinder', hard: 1.7 });
def('ember', 'Ember seam', { s: 'ember', hard: 2, em: [10, 6, 2] });
def('magma', 'Magma crust', { s: 'magma', hard: 1.6, em: [15, 9, 4] });
def('moss', 'Mossy slate', { s: 'moss', hard: 1.5 });
def('floor', 'Worldroot', { s: 'basalt', hard: 1e9 });
def('grass', 'Tall grass', { kind: 3, s: 'grass', hard: .05, snd: 'grass', tint: 1 });
def('bell', 'Sunbell', { kind: 3, s: 'bell', hard: .05, snd: 'grass' });
def('moonp', 'Moonpetal', { kind: 3, s: 'moonp', hard: .05, snd: 'grass', em: [3, 6, 9] });
def('cap', 'Glowcaps', { kind: 3, s: 'cap', hard: .05, snd: 'grass', em: [11, 6, 13] });
def('crystal', 'Azure crystal', { kind: 3, s: 'crystal', hard: .6, snd: 'glass', em: [5, 11, 15] });
def('pod', 'Lumen pod', { s: 'pod', hard: .3, snd: 'glass', em: [6, 14, 12] });
def('stem', 'Giant cap stem', { s: 'stem', hard: .5, snd: 'wood' });
def('bigcap', 'Giant glowcap', { s: 'bigcap', hard: .5, snd: 'grass', em: [8, 4, 10] });
def('plank', 'Amberwood planks', { s: 'plank', hard: .8, snd: 'wood' });
def('duskplank', 'Duskwood planks', { s: 'duskplank', hard: .8, snd: 'wood' });
def('brick', 'Slate bricks', { s: 'brick', hard: 1.5 });
def('clay', 'Rust bricks', { s: 'clay', hard: 1.5 });
def('tile', 'Teal roof tiles', { s: 'tile', hard: 1.2 });
def('paver', 'Round pavers', { s: 'paver', hard: 1.3 });
def('ice', 'Blue ice', { s: 'ice', hard: .6, snd: 'glass' });
def('glass', 'Clear glass', { kind: 5, s: 'glass', hard: .3, snd: 'glass' });
def('gred', 'Rose glass', { kind: 5, s: 'gred', hard: .3, snd: 'glass' });
def('gblue', 'Azure glass', { kind: 5, s: 'gblue', hard: .3, snd: 'glass' });
def('ggold', 'Honey glass', { kind: 5, s: 'ggold', hard: .3, snd: 'glass' });
def('lantern', 'Lantern', { kind: 6, s: 'lantern', hard: .15, snd: 'glass', em: [15, 12, 8] });
def('lwarm', 'Hearth lamp', { s: 'lwarm', hard: .4, snd: 'glass', em: [15, 13, 9] });
def('lblue', 'Tide lamp', { s: 'lblue', hard: .4, snd: 'glass', em: [5, 10, 15] });
def('lrose', 'Rose lamp', { s: 'lrose', hard: .4, snd: 'glass', em: [15, 6, 10] });
def('lgreen', 'Fern lamp', { s: 'lgreen', hard: .4, snd: 'glass', em: [7, 15, 8] });
def('way', 'Dormant waylight', { s: 'way', hard: 1e9 });
def('waylit', 'Kindled waylight', { s: 'waylit', hard: 1e9, em: [15, 15, 12] });
def('bell_', 'Tide bell', { s: 'tidebell', hard: .6, snd: 'glass', em: [5, 13, 14] }); // keep new blocks last: saved worlds store these numbers
for (let i = 1; i < 8; i++) def('w' + i, 'Water', { kind: 4, s: 'water', hard: 99, snd: 'dirt' });
def('w8', 'Water', { kind: 4, s: 'water', hard: 99, snd: 'dirt' });
// blocks you can use. kind 7 is a small model made of boxes: [x0,y0,z0,x1,y1,z1,texture] in 1/256ths
const MD = (key, name, sol, mdl, o) => def(key, name, Object.assign({ kind: 7, sol, mdl, s: mdl[0][6], hard: .5, snd: 'wood' }, o));
MD('door', 'Timber door', 1, [[0, 0, 104, 256, 256, 152, 'door']]); MD('dooro', 'Timber door', 0, [[0, 0, 0, 44, 256, 256, 'door']]); MD('doorz', 'Timber door', 1, [[104, 0, 0, 152, 256, 256, 'door']]); MD('doorzo', 'Timber door', 0, [[0, 0, 0, 256, 256, 44, 'door']]);
MD('ladder', 'Rope ladder', 0, [[232, 0, 16, 250, 256, 240, 'rope']]); MD('ladder1', 'Rope ladder', 0, [[6, 0, 16, 24, 256, 240, 'rope']]); MD('ladder2', 'Rope ladder', 0, [[16, 0, 232, 240, 256, 250, 'rope']]); MD('ladder3', 'Rope ladder', 0, [[16, 0, 6, 240, 256, 24, 'rope']]);
MD('trunk', 'Keepsake trunk', 1, [[14, 0, 34, 242, 150, 222, 'trunk'], [8, 150, 28, 248, 206, 228, 'trunklid']]); MD('bed', 'Bedroll', 0, [[20, 0, 0, 236, 40, 256, 'quilt'], [36, 40, 10, 220, 74, 76, 'pillow']]);
MD('table', "Tinker's table", 1, [[0, 196, 0, 256, 250, 256, 'bench'], [20, 0, 20, 64, 196, 64, 'pole'], [192, 0, 20, 236, 196, 64, 'pole'], [20, 0, 192, 64, 196, 236, 'pole'], [192, 0, 192, 236, 196, 236, 'pole'], [40, 250, 50, 110, 276, 150, 'iron']]);
def('stove', 'Hearth stove', { t: 'stovetop', s: 'stove', b: 'brick', hard: 1.2 }); def('stoveon', 'Hearth stove', { t: 'stovetop', s: 'stovelit', b: 'brick', hard: 1.2, em: [13, 9, 4] });
def('lantern_0', 'Lantern', { kind: 6, s: 'lampoff', hard: .15, snd: 'glass' }); for (const [k, n] of [['lwarm', 'Hearth lamp'], ['lblue', 'Tide lamp'], ['lrose', 'Rose lamp'], ['lgreen', 'Fern lamp']]) def(k + '_0', n, { s: 'lampoff', hard: .4, snd: 'glass' });
def('planter', 'Planter box', { t: 'soil', s: 'planter', b: 'plank', hard: .5, snd: 'wood' }); for (let i = 0; i < 3; i++) def('crop' + i, 'Goldgrain', { kind: 3, s: 'crop' + i, hard: .05, snd: 'grass', crop: 1 });
def('bush', 'Dewberry bush', { kind: 3, s: 'bush', hard: .2, snd: 'grass', tall: 236 }); def('bushr', 'Dewberry bush', { kind: 3, s: 'bushr', hard: .2, snd: 'grass', tall: 236 }); def('wild', 'Wild goldgrain', { kind: 3, s: 'crop2', hard: .05, snd: 'grass', tall: 240 });
def('chime', 'Song chime', { s: 'chime', hard: .5, snd: 'glass' }); def('bounce', 'Bouncecap', { t: 'bounce', s: 'bounceside', b: 'stem', hard: .3, snd: 'grass' }); def('spring', 'Wellspring', { t: 'spring', s: 'brick', b: 'brick', hard: 1 }); def('springon', 'Wellspring', { t: 'springon', s: 'moss', b: 'brick', hard: 1, em: [2, 6, 8] });
// wild food, all of it good raw
for (const [k, n, t] of [['root', 'Sunroot', 200], ['pear', 'Emberpear', 250], ['frost', 'Frostberry', 190], ['honey', 'Honeycaps', 0], ['crisp', 'Crispleaf', 170], ['reed', 'Reedheart', 300]]) { def(k, n, { kind: 3, s: k, hard: .05, snd: 'grass', tall: t }); BL[B[k]].hid = 0; }
for (const [a, b] of [['dooro', 'door'], ['doorz', 'door'], ['doorzo', 'door'], ['ladder1', 'ladder'], ['ladder2', 'ladder'], ['ladder3', 'ladder'], ['stoveon', 'stove'], ['lantern_0', 'lantern'], ['lwarm_0', 'lwarm'], ['lblue_0', 'lblue'], ['lrose_0', 'lrose'], ['lgreen_0', 'lgreen'], ['bushr', 'bush'], ['springon', 'spring'], ['crop0', 'crop0'], ['crop1', 'crop0'], ['crop2', 'crop0'], ['wild', 'crop0']]) { BL[B[a]].drop = B[b]; BL[B[a]].hid = 1; } for (const k of ['crop0', 'crop1', 'crop2', 'wild', 'root', 'pear', 'frost', 'honey', 'crisp', 'reed']) BL[B[k]].drop = 0; if (BL.length > 100) throw new Error('block numbers reached the item range');
// ── second wave of blocks. Numbers 100–127 and 256 up belong to carried items, so these live from 128 ──
while (BL.length < 128) BL.push({ id: BL.length, key: '_' + BL.length, name: '', kind: 0, hid: 1, hard: 1, snd: 'stone', em: 0, drop: 0 });
def('rosesand', 'Rose sand', { s: 'rosesand', hard: .4, snd: 'dirt' }); def('sunstone', 'Banded sunstone', { s: 'sunstone', hard: 1.1 }); def('sunbrick', 'Sunstone bricks', { s: 'sunbrick', hard: 1.3 });
def('spire', 'Spire stalk', { t: 'spiretop', s: 'spire', b: 'spiretop', hard: .6, snd: 'wood' }); def('spirefr', 'Spirefruit', { kind: 3, s: 'spirefr', hard: .05, snd: 'grass', tall: 200, drop: 0 }); def('shrub', 'Dune shrub', { kind: 3, s: 'shrub', hard: .05, snd: 'grass', tall: 180 });
def('petallog', 'Blossom trunk', { t: 'petaltop', s: 'petallog', b: 'petaltop', hard: 1, snd: 'wood' }); def('petal', 'Blossom petals', { kind: 2, s: 'petal', hard: .2, snd: 'grass' }); def('petalplank', 'Blossom planks', { s: 'petalplank', hard: .8, snd: 'wood' });
def('skybell', 'Skybell', { kind: 3, s: 'skybell', hard: .05, snd: 'grass' }); def('coralbloom', 'Coralbloom', { kind: 3, s: 'coralbloom', hard: .05, snd: 'grass' }); def('pearlbud', 'Pearlbud', { kind: 3, s: 'pearlbud', hard: .05, snd: 'grass' });
def('mirelog', 'Mirewood trunk', { t: 'miretop', s: 'mirelog', b: 'miretop', hard: 1, snd: 'wood' }); def('mire', 'Mirewood leaves', { kind: 2, s: 'mire', hard: .2, snd: 'grass' }); def('peat', 'Peat', { s: 'peat', hard: .5, snd: 'dirt' });
MD('lily', 'Lily raft', 0, [[14, -22, 14, 242, -14, 242, 'lily']], { hard: .05, snd: 'grass' }); def('glimreed', 'Glimmer reed', { kind: 3, s: 'glimreed', hard: .05, snd: 'grass', tall: 330, em: [4, 9, 5] }); def('vine', 'Hanging moss', { kind: 3, s: 'vine', hard: .05, snd: 'grass', tall: 256 });
def('ash', 'Ash', { s: 'ash', hard: .4, snd: 'dirt' }); def('charlog', 'Charwood', { t: 'chartop', s: 'charlog', b: 'chartop', hard: .8, snd: 'wood' }); def('emberbloom', 'Emberbloom', { kind: 3, s: 'emberbloom', hard: .05, snd: 'grass', em: [12, 6, 2] });
def('glacier', 'Glacier ice', { s: 'glacier', hard: .9, snd: 'glass' }); def('aurite', 'Aurora crystal', { kind: 3, s: 'aurite', hard: .6, snd: 'glass', em: [4, 11, 7] });
def('coralr', 'Rose coral', { s: 'coralr', hard: .5 }); def('coralv', 'Violet coral', { s: 'coralv', hard: .5 }); def('coralo', 'Sun coral', { s: 'coralo', hard: .5 }); def('polyp', 'Glow polyps', { s: 'polyp', hard: .4, em: [6, 14, 13] }); def('shingle', 'Shingle', { s: 'shingle', hard: .6, snd: 'dirt' });
def('brightore', 'Brightcopper ore', { s: 'brightore', hard: 1.7 }); def('moonore', 'Moonsilver ore', { s: 'moonore', hard: 2.2 }); def('verdore', 'Verdite ore', { s: 'verdore', hard: 2.4, em: [2, 7, 4] });
def('brightb', 'Brightcopper block', { s: 'brightb', hard: 1.8, snd: 'glass' }); def('moonb', 'Moonsilver block', { s: 'moonb', hard: 2, snd: 'glass' }); def('verdb', 'Verdite block', { s: 'verdb', hard: 1.8, snd: 'glass', em: [4, 12, 7] });
def('timber', 'Mine timber', { s: 'timber', hard: .9, snd: 'wood' }); MD('rail', 'Cart rail', 0, [[0, 0, 0, 256, 14, 256, 'railx']], { hard: .3 }); MD('railz', 'Cart rail', 0, [[0, 0, 0, 256, 14, 256, 'railz']], { hard: .3 });
MD('fence', 'Timber fence', 1, [[104, 0, 104, 152, 256, 152, 'pole'], [0, 90, 116, 256, 130, 140, 'pole'], [0, 190, 116, 256, 230, 140, 'pole'], [116, 90, 0, 140, 130, 256, 'pole'], [116, 190, 0, 140, 230, 256, 'pole']], { s: 'fencei' });
MD('cart', 'Ore cart', 1, [[30, 40, 16, 226, 170, 240, 'cartm'], [44, 170, 30, 212, 190, 226, 'brightore'], [36, 10, 30, 60, 58, 70, 'iron'], [196, 10, 30, 220, 58, 70, 'iron'], [36, 10, 186, 60, 58, 226, 'iron'], [196, 10, 186, 220, 58, 226, 'iron']], { hard: .8 });
def('lpearl', 'Pearl lamp', { s: 'lpearl', hard: .4, snd: 'glass', em: [14, 14, 15] }); def('lpearl_0', 'Pearl lamp', { s: 'lampoff', hard: .4, snd: 'glass' });
for (const [k, n] of [['pcoral', 'Coral plaster'], ['psun', 'Sun plaster'], ['psky', 'Sky plaster'], ['pleaf', 'Leaf plaster'], ['pplum', 'Plum plaster'], ['pchalk', 'Chalk plaster']]) def(k, n, { s: k, hard: .7 });
def('mosaic', 'Harbour mosaic', { s: 'mosaic', hard: 1 }); def('gviolet', 'Violet glass', { kind: 5, s: 'gviolet', hard: .3, snd: 'glass' }); def('ggreen', 'Fern glass', { kind: 5, s: 'ggreen', hard: .3, snd: 'glass' });
def('tales', 'Tale shelf', { t: 'plank', s: 'tales', b: 'plank', hard: .7, snd: 'wood' }); def('bale', 'Goldgrain bale', { t: 'baletop', s: 'bale', b: 'baletop', hard: .4, snd: 'grass' }); def('thatch', 'Thatch', { s: 'thatch', hard: .4, snd: 'grass' });
MD('pot', 'Potted pearlbud', 0, [[80, 0, 80, 176, 90, 176, 'pclay'], [96, 86, 96, 160, 96, 160, 'soilm'], [60, 90, 126, 196, 236, 130, 'pearlbud'], [126, 90, 60, 130, 236, 196, 'pearlbud']], { hard: .2, snd: 'glass' });
// ── third wave: canyon, jungle, hollow, savanna, pillars and moor; lava; mines, towns and herds; what caves are made of ──
def('redrock', 'Redrock', { s: 'redrock', hard: 1.2 }); def('palerock', 'Cream rock', { s: 'palerock', hard: 1.2 }); def('karst', 'Pillar stone', { s: 'karst', hard: 1.4 });
def('mycel', 'Hollow turf', { t: 'mycelt', s: 'mycels', b: 'loam', hard: .5, snd: 'grass' }); def('capred', 'Scarlet cap', { s: 'capred', hard: .5, snd: 'grass' }); def('capteal', 'Lagoon cap', { s: 'capteal', hard: .5, snd: 'grass', em: [2, 9, 9] }); def('tealcap', 'Lagoon buttons', { kind: 3, s: 'tealcap', hard: .05, snd: 'grass', em: [2, 9, 8] });
def('junglelog', 'Greatfern trunk', { t: 'jungletop', s: 'junglelog', b: 'jungletop', hard: 1, snd: 'wood' }); def('jungle', 'Greatfern leaves', { kind: 2, s: 'jungle', hard: .2, snd: 'grass' }); def('fern', 'Broad fern', { kind: 3, s: 'fern', hard: .05, snd: 'grass', tall: 250 }); def('orchid', 'Fire orchid', { kind: 3, s: 'orchid', hard: .05, snd: 'grass' });
def('sunlog', 'Parasol trunk', { t: 'suntop', s: 'sunlog', b: 'suntop', hard: 1, snd: 'wood' }); def('sunleaf', 'Parasol leaves', { kind: 2, s: 'sunleaf', hard: .2, snd: 'grass' }); def('heather', 'Heather', { kind: 3, s: 'heather', hard: .05, snd: 'grass', tall: 190 });
def('lava', 'Lava', { kind: 8, s: 'lava', hard: 99, em: [15, 8, 2], lv: 8 }); def('lavaf', 'Lava', { kind: 8, s: 'lava', hard: 99, em: [15, 8, 2], lv: 7 }); def('lava6', 'Lava', { kind: 8, s: 'lava', hard: 99, em: [14, 7, 2], lv: 6 }); def('lava4', 'Lava', { kind: 8, s: 'lava', hard: 99, em: [13, 6, 1], lv: 4 }); def('lava2', 'Lava', { kind: 8, s: 'lava', hard: 99, em: [12, 5, 1], lv: 2 });
def('nightglass', 'Nightglass', { s: 'nightglass', hard: 3.4, snd: 'glass' }); def('head', 'Spring stone', { t: 'springon', s: 'moss', hard: 1.5, em: [1, 3, 4] }); def('fallw', 'Water', { kind: 4, s: 'water', hard: 99, snd: 'dirt' });
def('board', 'Old mine boards', { s: 'board', hard: .8, snd: 'wood' }); const GT = (a, b) => a ? [[0, 0, 108, 36, 256, 148, 'pole'], [220, 0, 108, 256, 256, 148, 'pole'], [36, 70, 116, 220, 108, 140, 'pole'], [36, 180, 116, 220, 218, 140, 'pole'], [110, 70, 114, 146, 218, 142, 'pole']] : [[0, 0, 108, 36, 256, 148, 'pole'], [220, 0, 108, 256, 256, 148, 'pole'], [8, 70, 148, 32, 108, 256, 'pole'], [8, 180, 148, 32, 218, 256, 'pole'], [224, 70, 148, 248, 108, 256, 'pole'], [224, 180, 148, 248, 218, 256, 'pole']], TZ = m => m.map(q => [q[2], q[1], q[0], q[5], q[4], q[3], q[6]]);
MD('gate', 'Field gate', 1, GT(1), { s: 'fencei', link: 1 }); MD('gateo', 'Field gate', 0, GT(0), { s: 'fencei', link: 1 }); MD('gatez', 'Field gate', 1, TZ(GT(1)), { s: 'fencei', link: 1 }); MD('gatezo', 'Field gate', 0, TZ(GT(0)), { s: 'fencei', link: 1 }); BL[B.fence].link = 2;
def('awnr', 'Coral awning', { s: 'awnr', hard: .3, snd: 'grass' }); def('awnb', 'Sea awning', { s: 'awnb', hard: .3, snd: 'grass' }); def('wool', 'Wool', { s: 'wool', hard: .3, snd: 'grass' }); def('path', 'Trodden path', { t: 'path', s: 'loam', hard: .5, snd: 'dirt' });
def('geode', 'Violet geode', { s: 'geode', hard: 1.2, snd: 'glass', em: [7, 3, 12] }); def('stalag', 'Stalagmite', { kind: 3, s: 'stalag', hard: .5, tall: 256 }); def('stalac', 'Stalactite', { kind: 3, s: 'stalac', hard: .5, tall: 256 }); def('glowroot', 'Glowroot', { kind: 3, s: 'glowroot', hard: .05, snd: 'grass', tall: 256, em: [3, 11, 7] }); def('amberc', 'Amber crystal', { kind: 3, s: 'amberc', hard: .6, snd: 'glass', em: [14, 8, 2] }); def('marble', 'Cave marble', { s: 'marble', hard: 1.3 });
for (const [a, b] of [['gateo', 'gate'], ['gatez', 'gate'], ['gatezo', 'gate'], ['mycel', 'loam'], ['head', 'spring'], ['path', 'loam'], ['lava', 'air'], ['lavaf', 'air'], ['lava6', 'air'], ['lava4', 'air'], ['lava2', 'air'], ['fallw', 'air']]) { BL[B[a]].drop = B[b]; if (!['mycel', 'path', 'lava'].includes(a)) BL[B[a]].hid = 1; }
// ── fourth wave: deeper ores, salt pans, cane terraces, the fossil steppe and hexstone; things made from them ──
def('heartore', 'Heartstone ore', { s: 'heartore', hard: 2.6, em: [7, 1, 2] }); def('skyore', 'Skysteel ore', { s: 'skyore', hard: 2.8 }); def('starore', 'Starglass ore', { s: 'starore', hard: 1.8, em: [2, 4, 6] }); def('brimore', 'Brimstone ore', { s: 'brimore', hard: 1.6, em: [4, 3, 0] });
def('salt', 'Salt crust', { s: 'salt', hard: .7 }); def('saltcrys', 'Salt spire', { kind: 3, s: 'saltcrys', hard: .4, snd: 'glass', tall: 200 }); def('saltbrick', 'Salt brick', { s: 'saltbrick', hard: 1.2 }); def('cane', 'Lantern cane', { kind: 3, s: 'cane', hard: .25, snd: 'wood', tall: 256 }); def('canetop', 'Cane leaves', { kind: 3, s: 'canetop', hard: .05, snd: 'grass', tall: 256 }); def('caneplank', 'Cane planks', { s: 'caneplank', hard: .8, snd: 'wood' });
def('bone', 'Fossil bone', { t: 'bonetop', s: 'bone', b: 'bonetop', hard: 1.1 }); def('hex', 'Hexstone', { t: 'hextop', s: 'hex', b: 'hextop', hard: 1.5 }); def('hexbrick', 'Polished hexstone', { s: 'hextop', hard: 1.4 }); def('starpane', 'Starglass pane', { kind: 5, s: 'starpane', hard: .4, snd: 'glass', em: [4, 6, 9] }); def('lstar', 'Star lamp', { s: 'lstar', hard: .4, snd: 'glass', em: [15, 15, 15] });
def('skyb', 'Skysteel block', { s: 'skyb', hard: 2.4 }); def('heartb', 'Heartstone block', { s: 'heartb', hard: 2, em: [11, 2, 5] }); def('torch', 'Brimstone torch', { kind: 3, s: 'torch', hard: .05, snd: 'wood', tall: 200, em: [14, 9, 3] }); MD('relief', 'Relief table', 1, [[0, 200, 0, 256, 232, 256, 'parch'], [16, 0, 16, 48, 200, 48, 'pole'], [208, 0, 16, 240, 200, 48, 'pole'], [16, 0, 208, 48, 200, 240, 'pole'], [208, 0, 208, 240, 200, 240, 'pole'], [16, 150, 16, 240, 200, 240, 'pole']], { hard: .6, em: [4, 5, 6] });
for (const [a, b] of [['railz', 'rail'], ['lpearl_0', 'lpearl']]) { BL[B[a]].drop = B[b]; BL[B[a]].hid = 1; } BL[B.verdore].drop = 258; BL[B.heartore].drop = 285; BL[B.starore].drop = 286; BL[B.brimore].drop = 288; BL[B.saltcrys].drop = 289; BL[B.canetop].drop = 0; // ── fifth wave: saplings ──
const SAPS = [['sapelm', 'Elm sapling', 0, 'leaf', 0x4f9a3a], ['sapamber', 'Amber sapling', 1, 'gold', 0xe0a030], ['sappine', 'Silverpine sapling', 2, 'pine', 0x4a8a68], ['sapdusk', 'Duskwood sapling', 3, 'dusk', 0x3a8a96], ['sapmire', 'Mirewood sapling', 5, 'mire', 0x7a9a3a], ['sappetal', 'Blossom sapling', 6, 'petal', 0xff9ac0], ['sapfern', 'Greatfern sapling', 11, 'jungle', 0x2aa04a], ['sapsun', 'Parasol sapling', 13, 'sunleaf', 0xd8c040]]; for (const [k, n] of SAPS) def(k, n, { kind: 3, s: k, hard: .05, snd: 'grass', tall: 230 });
// ── sixth wave: the Underglow ──
def('umbral', 'Gloomrock', { s: 'umbral', hard: 1.4 }); def('kilnb', 'Kilnbrick', { s: 'kilnb', hard: 1.8 }); def('kilnc', 'Carved kilnbrick', { s: 'kilnc', hard: 1.8 }); def('kilnl', 'Kiln lamp', { s: 'kilnl', hard: .5, snd: 'glass', em: [15, 9, 3] }); def('well', 'Emberwell', { t: 'well', s: 'kilnc', b: 'kilnb', hard: 1.6, em: [12, 5, 9] });
// ── seventh wave: sparkwork, charms and draughts. 91–99 had never been given to anything ──
const put9 = (id, key, name, o) => { B[key] = id; BL[id] = Object.assign({ id, key, name, kind: 1, hard: .5, snd: 'stone', em: 0, drop: id }, o); }, md9 = (id, key, name, sol, mdl, o) => put9(id, key, name, Object.assign({ kind: 7, sol, mdl, s: mdl[0][6] }, o));
md9(91, 'lever', 'Spark lever', 0, [[76, 0, 76, 180, 34, 180, 'iron'], [114, 30, 64, 142, 150, 92, 'pole'], [106, 140, 56, 150, 180, 100, 'wire']], { hard: .2, snd: 'wood' }); md9(92, 'leveron', 'Spark lever', 0, [[76, 0, 76, 180, 34, 180, 'iron'], [114, 30, 164, 142, 150, 192, 'pole'], [106, 140, 156, 150, 180, 200, 'wireon']], { hard: .2, snd: 'wood', em: [5, 2, 3], drop: 91, hid: 1 });
md9(93, 'wire', 'Glowwire', 0, [[100, 0, 100, 156, 14, 156, 'wire']], { hard: .1, wire: 1 }); md9(94, 'wireon', 'Glowwire', 0, [[100, 0, 100, 156, 14, 156, 'wireon']], { hard: .1, wire: 1, em: [7, 1, 4], drop: 93, hid: 1 });
md9(95, 'plate', 'Step plate', 0, [[20, 0, 20, 236, 22, 236, 'slate']], { hard: .3 }); md9(96, 'plateon', 'Step plate', 0, [[20, 0, 20, 236, 8, 236, 'slate']], { hard: .3, drop: 95, hid: 1 });
put9(97, 'lifter', 'Lifter', { t: 'liftt', s: 'lifts', b: 'lifts', hard: 1 }); md9(98, 'lifthead', 'Lifter', 1, [[96, 0, 96, 160, 204, 160, 'iron'], [0, 200, 0, 256, 256, 256, 'liftt']], { hard: 1, drop: 0, hid: 1 }); put9(99, 'keg', 'Blast keg', { t: 'kegt', s: 'kegs', b: 'kegt', hard: .4, snd: 'wood' });
MD('runes', 'Charm table', 1, [[0, 0, 0, 256, 60, 256, 'nightglass'], [40, 60, 40, 216, 150, 216, 'nightglass'], [0, 150, 0, 256, 190, 256, 'quilt'], [60, 190, 70, 196, 206, 186, 'parch'], [200, 190, 24, 232, 250, 56, 'waylit']], { hard: 1.4, snd: 'stone', em: [6, 5, 10] }); MD('kettle', 'Draught kettle', 1, [[36, 56, 36, 220, 200, 220, 'brightb'], [24, 190, 24, 232, 214, 232, 'brightore'], [44, 214, 44, 212, 218, 212, 'springon'], [36, 0, 36, 68, 60, 68, 'iron'], [188, 0, 36, 220, 60, 68, 'iron'], [36, 0, 188, 68, 60, 220, 'iron'], [188, 0, 188, 220, 60, 220, 'iron'], [84, 0, 84, 172, 30, 172, 'ember']], { hard: 1, em: [8, 6, 3] }); def('eye', 'Dusk eye', { t: 'eyet', s: 'plank', b: 'plank', hard: .5, snd: 'wood', em: [1, 1, 2] });
const CONN = new Uint8Array(256); for (const k of ['lever', 'leveron', 'wire', 'wireon', 'plate', 'plateon', 'eye']) CONN[B[k]] = 1; for (const k of ['lifter', 'keg', 'chime', 'door', 'dooro', 'doorz', 'doorzo', 'gate', 'gateo', 'gatez', 'gatezo', 'lantern', 'lwarm', 'lblue', 'lrose', 'lgreen', 'lpearl', 'lantern_0', 'lwarm_0', 'lblue_0', 'lrose_0', 'lgreen_0', 'lpearl_0']) CONN[B[k]] = 2; for (const k of ['rail', 'railz']) CONN[B[k]] = 3; // 1 gives or carries a spark, 2 answers to one, 3 only wants to be reached
if (BL.length > 256) throw new Error('too many blocks');
const WID = [0, B.w1, B.w2, B.w3, B.w4, B.w5, B.w6, B.w7, B.w8], WLEV = new Uint8Array(256); WID.forEach((b, i) => WLEV[b] = i); WLEV[B.water] = 8; WLEV[B.fallw] = 8; const LLEV = new Uint8Array(256); for (const b of BL) if (b.lv) LLEV[b.id] = b.lv;
// carried items (never placed)
const ITEMS = {
  100: { name: 'Slate pick', desc: 'Mines twice as fast' }, 101: { name: 'Ember pick', desc: 'Mines four times as fast' },
  102: { name: 'Ember blade', desc: 'Strikes three times harder' }, 103: { name: 'Ember shard', desc: 'Three of these kindle a waylight' }, 104: { name: 'Cinder', desc: 'Fuel for lanterns' },
  105: { name: 'Dewberries', desc: 'A quick bite' }, 106: { name: 'Goldgrain', desc: 'Plant it in a planter box, or bake it' }, 107: { name: 'Hearth loaf', desc: 'A filling meal' }, 108: { name: 'Glowcap stew', desc: 'Filling, and mends you a little' }, 109: { name: 'Dewberry tart', desc: 'The best meal in the wild' },
  110: { name: 'Pail', desc: 'Scoops up a block of water' }, 111: { name: 'Pail of water', desc: 'Pours out what it holds' }, 112: { name: 'Moss cloak', desc: 'Softens every blow. Stilters take you for a bush' }, 113: { name: 'Lightfoot boots', desc: 'No harm from falls, and a quicker stride' },
  114: { name: 'Sunroot', desc: 'Sweet and crunchy raw, better roasted' }, 115: { name: 'Emberpear', desc: 'A juicy fruit, eaten raw' }, 116: { name: 'Frostberries', desc: 'Cold highland berries, eaten raw' }, 117: { name: 'Honeycaps', desc: 'A mild mushroom, safe raw' }, 118: { name: 'Crispleaf', desc: 'A handful of fresh leaves' }, 119: { name: 'Reedheart', desc: 'The tender middle of a shore reed' }, 120: { name: 'Ambernuts', desc: 'Shaken from amber and rowan leaves' },
  121: { name: 'Roast sunroot', desc: 'Hot, sweet and filling' }, 122: { name: 'Trail mix', desc: 'Nuts and berries, no fire needed' }, 123: { name: 'Wild salad', desc: 'Fresh and filling, no fire needed' }, 124: { name: 'Toasted ambernuts', desc: 'Warm and rich' },
  256: { name: 'Brightcopper bar', desc: 'Smelted at a hearth stove' }, 257: { name: 'Moonsilver bar', desc: 'Smelted at a hearth stove' }, 258: { name: 'Verdite', desc: 'A green gem from the deep' }, 259: { name: 'Rowboat', desc: 'Place it on water and use it to climb in' }, 260: { name: 'Petal glider', desc: 'Hold jump while falling to glide' }, 261: { name: 'Cinder sling', desc: 'Hurls a cinder at whatever you point at' }, 262: { name: 'Fishing line', desc: 'Cast at water, then pull when the float dips' },
  263: { name: 'Glimmerfin', desc: 'Fresh fish, edible raw' }, 264: { name: 'Grilled glimmerfin', desc: 'Crisp and filling' }, 265: { name: 'Moonsilver pick', desc: 'Mines seven times as fast' }, 266: { name: 'Brightcopper mail', desc: 'Turns aside part of every blow. Wickwards let you pass' }, 267: { name: 'Spyglass', desc: 'Use it to look far away' }, 268: { name: 'Moonsilver blade', desc: 'Strikes five times harder' }, 269: { name: 'Harbour chowder', desc: 'Fish and sunroot, very filling' }, 270: { name: 'Spirefruit', desc: 'Juicy desert fruit, eaten raw' }, 271: { name: 'Gloomsilk', desc: 'Tough thread left behind by night creatures' },
  272: { name: 'Wick penny', desc: 'Town money. Villagers buy and sell with it' }, 273: { name: 'Raw mutton', desc: 'Edible raw, far better roasted' }, 274: { name: 'Roast mutton', desc: 'Rich and filling' }, 275: { name: 'Raw pork', desc: 'Edible raw, far better roasted' }, 276: { name: 'Roast pork', desc: 'Crisp and filling' }, 277: { name: 'Raw beef', desc: 'Edible raw, far better roasted' }, 278: { name: 'Roast beef', desc: 'The most filling roast' }, 279: { name: 'Raw fowl', desc: 'Edible raw, far better roasted' }, 280: { name: 'Roast fowl', desc: 'Light and golden' },
  281: { name: 'Egg', desc: 'Laid by hens and ducks' }, 282: { name: 'Fried egg', desc: 'A warm bite' }, 283: { name: "Herder's stew", desc: 'Meat, roots and grain, keeps you going all day' }, 284: { name: 'Pail of lava', desc: 'Pours out a slow, burning pool' },
  285: { name: 'Heartstone', desc: 'A warm red gem from the deepest rock' }, 286: { name: 'Starglass shard', desc: 'Holds a little light of its own' }, 287: { name: 'Skysteel bar', desc: 'Smelted from ore found high in the mountains' }, 288: { name: 'Brimstone', desc: 'Burns at a touch. Found near lava and deep down' }, 289: { name: 'Rock salt', desc: 'Keeps and seasons food' },
  290: { name: 'Skysteel pick', desc: 'Cuts stone ten times as fast' }, 291: { name: 'Slate axe', desc: 'Fells wood twice as fast' }, 292: { name: 'Brightcopper axe', desc: 'Fells wood four times as fast' }, 293: { name: 'Moonsilver axe', desc: 'Fells wood seven times as fast' }, 294: { name: 'Slate shovel', desc: 'Digs earth twice as fast' }, 295: { name: 'Brightcopper shovel', desc: 'Digs earth four times as fast' }, 296: { name: 'Moonsilver shovel', desc: 'Digs earth seven times as fast' },
  297: { name: 'Skysteel blade', desc: 'Strikes seven times harder' }, 298: { name: 'Skysteel mail', desc: 'Turns aside most of every blow. Slagcrabs keep away' }, 299: { name: 'Heart charm', desc: 'Slowly mends you, until its glow is spent' }, 300: { name: 'Whetstone', desc: 'Use it to mend your most worn tool or outfit' }, 301: { name: 'Woollen coat', desc: 'Takes the edge off every blow' }, 302: { name: 'Fire pot', desc: 'Throw it. It bursts into flame' },
  303: { name: 'Flatbread', desc: 'Goldgrain baked on hot stone' }, 304: { name: 'Salted roast', desc: 'Meat that will carry you all day' }, 305: { name: 'Brightcopper pick', desc: 'Cuts stone three times as fast' },
  306: { name: 'Woollen hood', desc: 'Worn on the head. Warm, and better than nothing' }, 307: { name: 'Brightcopper helm', desc: 'Worn on the head. Turns aside some of every blow. Wickwards let you pass' }, 308: { name: 'Moonsilver helm', desc: 'Worn on the head. Light and strong. Ashwings leave you alone' }, 309: { name: 'Skysteel helm', desc: 'Worn on the head. The strongest helm. Slagcrabs keep away' }, 310: { name: 'Moonsilver plate', desc: 'Worn on the body. Turns aside a good part of every blow. Ashwings leave you alone' },
  311: { name: 'Woollen trousers', desc: 'Worn on the legs. Soft, with a little padding' }, 312: { name: 'Brightcopper greaves', desc: 'Worn on the legs. Turns aside some of every blow. Wickwards let you pass' }, 313: { name: 'Moonsilver greaves', desc: 'Worn on the legs. Light and strong. Ashwings leave you alone' }, 314: { name: 'Skysteel greaves', desc: 'Worn on the legs. The strongest leg armour. Slagcrabs keep away' }, 315: { name: 'Brightcopper boots', desc: 'Worn on the feet. Softens hard landings. Wickwards let you pass' }, 316: { name: 'Moonsilver boots', desc: 'Worn on the feet. Softens hard landings more. Ashwings leave you alone' }, 317: { name: 'Skysteel boots', desc: 'Worn on the feet. The strongest boots. Slagcrabs keep away' },
  318: { name: 'Kiln crown', desc: 'Worn on the head. Taken from a kiln keeper. Stronger than skysteel, and wickwards respect it' }, 319: { name: 'Wellheart', desc: 'Beats like something alive. An emberwell cannot be made without one' }
};
BL[B.ember].drop = 103; BL[B.cinder].drop = 104; BL[B.grass].drop = 0; BL[B.turf].drop = B.loam; BL[B.glass].drop = B.glass;
const nameOf = id => isI(id) ? ITEMS[id].name : BL[id].name;
const NB = BL.length;
const KIND = new Uint8Array(256), OPQ = new Uint8Array(256), EMIT = new Uint16Array(256), FREE = new Uint8Array(256), SOLID = new Uint8Array(256);
const AR = new Uint8Array(256), AG = new Uint8Array(256), AB = new Uint8Array(256), AS = new Uint8Array(256);
for (const b of BL) {
  const i = b.id, k = b.kind; KIND[i] = k; OPQ[i] = k === 1 ? 1 : 0; SOLID[i] = k === 1 || k === 2 || k === 5 || (k === 7 && b.sol) ? 1 : 0;
  if (b.em) EMIT[i] = b.em[0] << 12 | b.em[1] << 8 | b.em[2] << 4;
  const a = k === 1 ? 15 : k === 2 ? 2 : 1; AR[i] = AG[i] = AB[i] = AS[i] = a; FREE[i] = k === 0 || k === 3 || k === 5 || k === 6 || k === 7 ? 1 : 0;
}
// tinted glass filters coloured light as it passes through
AG[B.gred] = 6; AB[B.gred] = 5; AR[B.gblue] = 7; AG[B.gblue] = 3; AB[B.ggold] = 8; AG[B.ggold] = 2; AG[B.gviolet] = 7; AR[B.gviolet] = 2; AR[B.ggreen] = 7; AB[B.ggreen] = 5; AR[B.water] = 2;
for (let i = 1; i < 9; i++) FREE[WID[i]] = 1; FREE[B.fallw] = 1; // running water is thin enough to leave light alone, so it can move cheaply
const NET = { on: false, put: 0, frozen: false, lead: true, guest: false, ps: new Map() }; // playing together (7b-online.js); alone, none of it does anything
