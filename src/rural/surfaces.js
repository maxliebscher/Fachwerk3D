// Height fields and tones for timber, rubble, lime plaster and their fine grain. Everything is computed, tiles in both
// directions and is measured in metres, so relief is physical: `height` is in metres, slopes follow from the tile size.
import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, SRGBColorSpace } from 'three';
import { random } from './bag.js';

const smooth = t => t * t * (3 - 2 * t), clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v, step = (a, b, v) => smooth(clamp((v - a) / (b - a)));
const wrap = (i, n) => ((i % n) + n) % n;

/** Value noise in 0..1 with its own number of cells per direction. */
function noise(seed, cx, cy = cx) {
  const r = random(seed), g = Float32Array.from({ length: cx * cy }, r);
  return (x, y) => { x *= cx; y *= cy; const i = Math.floor(x), j = Math.floor(y), u = smooth(x - i), v = smooth(y - j), i0 = wrap(i, cx), i1 = i0 + 1 === cx ? 0 : i0 + 1, j0 = wrap(j, cy) * cx, j1 = wrap(j + 1, cy) * cx, a = g[j0 + i0], b = g[j0 + i1], c = g[j1 + i0], d = g[j1 + i1]; return (a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v; };
}
function fractal(seed, cx, cy, octaves) { const n = Array.from({ length: octaves }, (_, i) => noise(seed + i * 17, cx << i, cy << i)), k = 1 / (1 - .5 ** octaves); return (x, y) => { let s = 0; for (let i = 0; i < octaves; i++) s += n[i](x, y) * .5 ** (i + 1); return s * k; }; }

/** The same noise for every texel of a map at once, much faster than asking point by point. */
function field(seed, cx, cy, octaves, w, h) {
  const out = new Float32Array(w * h), k = 1 / (1 - .5 ** octaves), left = new Uint32Array(w), right = new Uint32Array(w), mix = new Float32Array(w);
  for (let o = 0; o < octaves; o++) {
    const nx = cx << o, ny = cy << o, r = random(seed + o * 17), g = Float32Array.from({ length: nx * ny }, r), amp = k * .5 ** (o + 1), row = new Float32Array(nx);
    for (let x = 0; x < w; x++) { const q = (x + .5) / w * nx, i = Math.floor(q); left[x] = i; right[x] = (i + 1) % nx; mix[x] = smooth(q - i); }
    for (let y = 0, i = 0; y < h; y++) {
      const q = (y + .5) / h * ny, j = Math.floor(q), v = smooth(q - j), a = j * nx, b = (j + 1) % ny * nx; for (let x = 0; x < nx; x++) row[x] = g[a + x] + (g[b + x] - g[a + x]) * v;
      for (let x = 0; x < w; x++, i++) { const p = row[left[x]]; out[i] += amp * (p + (row[right[x]] - p) * mix[x]); }
    }
  }
  return out;
}

const linear = v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4, encoded = v => v <= .0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - .055, toByte = Uint8Array.from({ length: 4096 }, (_, i) => Math.round(255 * encoded(i / 4095)));

function texture(data, w, h, srgb) { const t = new DataTexture(data, w, h); t.wrapS = t.wrapT = RepeatWrapping; t.generateMipmaps = true; t.minFilter = LinearMipmapLinearFilter; t.magFilter = LinearFilter; t.anisotropy = 8; if (srgb) t.colorSpace = SRGBColorSpace; t.needsUpdate = true; return t; }

/**
 * Colour and normal map of one tile. sample(x, y, i, out) fills out with [height in metres, r, g, b]. `mean` is the average linear
 * colour the finished map must have, so a redrawn surface keeps the brightness of its building. Alpha holds the height, 0 to 1.
 */
function tile({ size: [w, h], scale: [sx, sy], mean, relief = 1, sample }) {
  const n = w * h, height = new Float32Array(n), rgb = new Float32Array(n * 3), map = new Uint8Array(n * 4), nor = new Uint8Array(n * 4), out = [0, 0, 0, 0], sum = [0, 0, 0]; let lo = Infinity, hi = -Infinity;
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) { sample((x + .5) / w, (y + .5) / h, i, out); height[i] = out[0]; if (out[0] < lo) lo = out[0]; if (out[0] > hi) hi = out[0]; for (let c = 0; c < 3; c++) sum[c] += rgb[i * 3 + c] = linear(clamp(out[c + 1])); }
  const gain = mean.map((m, c) => m * n / sum[c]), dx = relief * w / sx / 2, dy = relief * h / sy / 2;
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) {
    for (let c = 0; c < 3; c++) map[i * 4 + c] = toByte[Math.min(4095, rgb[i * 3 + c] * gain[c] * 4095 + .5 | 0)];
    map[i * 4 + 3] = 255 * (height[i] - lo) / (hi - lo);
    const u = (height[y * w + wrap(x - 1, w)] - height[y * w + wrap(x + 1, w)]) * dx, v = (height[wrap(y - 1, h) * w + x] - height[wrap(y + 1, h) * w + x]) * dy, l = 127.5 / Math.hypot(u, v, 1);
    nor[i * 4] = 128 + u * l; nor[i * 4 + 1] = 128 + v * l; nor[i * 4 + 2] = 127.5 + l; nor[i * 4 + 3] = 255;
  }
  return { map: texture(map, w, h, true), normalMap: texture(nor, w, h, false), scale: [sx, sy], range: hi - lo };
}

/** Sawn or hewn wood, grain along x: fibres that flow around knots, and drying cracks that taper out along the grain. */
function wood({ seed, scale, size, mean, knots, cracks, hairs, depth, contrast }) {
  const [w, h] = size, [sx, sy] = scale, r = random(seed), split = new Float32Array(w * h), bend = field(seed + 1, 5, 9, 1, w, h), sway = noise(seed + 2, 9, 40), ragged = noise(seed + 3, 160, 24);
  const eyes = Array.from({ length: knots }, () => [r(), r(), .006 + r() * r() * .012]);
  const crack = (length, width, strong) => {
    const x0 = Math.floor(r() * w), y0 = r() * h, n = Math.round(length / sx * w), lane = r(), tilt = (r() - .5) * .03 * h;
    for (let i = 0; i < n; i++) {
      const t = i / n, x = (x0 + i) % w, half = width / 2 / sy * h * Math.min(1, t * 5, (1 - t) * 2.2) * (.55 + .8 * ragged(x / w, lane)), y = y0 + (sway(x / w, lane) - .5) * .012 / sy * h + tilt * t;
      for (let j = Math.floor(y - half - 1); j <= y + half + 1; j++) { const d = Math.abs(j + .5 - y), v = strong * clamp(half + .5 - d) * (half > 1 ? 1 - .45 * (d / half) ** 2 : 1), k = wrap(j, h) * w + x; if (v > split[k]) split[k] = v; }
    }
  };
  for (let i = 0; i < cracks; i++) crack(.25 + r() * .85, .0014 + r() * r() * .0032, .75 + r() * .25);
  for (let i = 0; i < hairs; i++) crack(.06 + r() * .4, .0007, .3 + r() * .45);
  const broad = field(seed + 5, 2, Math.round(sy / .1), 2, w, h), growth = fractal(seed + 6, 2, 5, 2), fibre = noise(seed + 7, 5, Math.round(sy / .009)), fine = noise(seed + 8, 12, Math.round(sy / .0038)), thread = noise(seed + 9, 40, Math.round(sy / .0018));
  return tile({ size, scale, mean, sample(x, y, i, out) {
    let q = y + (bend[i] - .5) * .02 / sy, core = 0, halo = 0;
    for (const [kx, ky, kr] of eyes) {
      let ax = x - kx, ay = y - ky; ax = (ax - Math.round(ax)) * sx; ay = (ay - Math.round(ay)) * sy; if (Math.abs(ax) > .16 || Math.abs(ay) > .09) continue;
      const g = Math.exp(-((ax / (kr * 3.2)) ** 2)), a = Math.abs(ay); q -= Math.sign(ay) * g * kr * Math.exp(-a / (kr * 2.4)) * (1 - Math.exp(-a / (kr * .5))) / sy;
      const d = Math.hypot(ax * .8, ay) / kr; core = Math.max(core, 1 - step(.72, 1, d + (thread(x, y) - .5) * .2)); halo = Math.max(halo, Math.exp(-((d / 1.7) ** 4)) * (.5 + .5 * Math.cos(d * 14)));
    }
    const k = wrap(Math.floor(q * h), h) * w + i % w, s = split[k], ring = Math.sin((q * sy / .021 + growth(x, q) * 5) * Math.PI * 2) * .5 + .5, f = fibre(x, q), g = fine(x, q), e = thread(x, q), b = broad[i];
    const tone = contrast * ((ring - .5) * .08 + (f - .5) * .18 + (g - .5) * .22 + (e - .5) * .2 + (b - .5) * .3) - core * .2 - halo * .1;
    const v = (.8 + tone) * (1 - s * .72);
    out[0] = depth * ((f - .5) * .0007 + (g - .5) * .00055 + (e - .5) * .0003 + ring * .0003 - core * .0005 - s * .0034); out[1] = v; out[2] = v * (1 - .02 * core); out[3] = v * (1 - .05 * core);
  } });
}

/** Field and quarry stone laid by hand in rough courses, 5.7 m long before anything repeats, with lime mortar raked back behind the faces. */
function rubble() {
  const T = 1.9, N = 1024, X = T * 3, M = N * 3, r = random(77), px = N / T, inside = new Float32Array(M * N).fill(-1), owner = new Int16Array(M * N).fill(-1), stones = [];
  const share = (total, a, b) => { const list = []; let s = 0; while (s < total - a * .6) { const q = a + r() * (b - a); list.push(q); s += q; } return list.map(q => q * total / s); };
  const wobble = field(301, 27, 5, 1, M, N), edge = field(302, 102, 34, 3, M, N), rows = share(T, .1, .21); let y = 0;
  const lay = (x0, y0, x1, y1) => { const j = () => (r() - .5) * Math.min(.034, (y1 - y0) * .2), g = .0045 + r() * .003; stones.push({ box: [x0, y0, x1, y1], quad: [[x0 + g + Math.abs(j()) * .4, y0 + g + j()], [x1 - g - Math.abs(j()) * .4, y0 + g + j()], [x1 - g + j() * .5, y1 - g + j()], [x0 + g + j() * .5, y1 - g + j()]], round: .012 + r() * .02, kind: r(), tone: r(), hue: r(), tilt: [(r() - .5) * .07, (r() - .5) * .09], out: r() * .005, lane: r() }); };
  for (const h of rows) {
    let x = r() * .3; const start = x;
    for (const w of share(X, Math.max(.11, h * .8), Math.min(.44, h * 2.9))) {
      if (h > .16 && r() < .3) { const m = h * (.38 + r() * .24); lay(x, y, x + w, y + m); if (w > .26 && r() < .6) { const q = w * (.4 + r() * .2); lay(x, y + m, x + q, y + h); lay(x + q, y + m, x + w, y + h); } else lay(x, y + m, x + w, y + h); }
      else lay(x, y, x + w, y + h);
      x += w;
    }
    if (Math.abs(x - start - X) > 1e-6) throw Error('course does not close'); y += h;
  }
  const soft = (a, b, k) => { const h = Math.max(0, k - Math.abs(a - b)); return Math.min(a, b) - h * h / (4 * k); };
  stones.forEach((s, id) => {
    const [x0, y0, x1, y1] = s.box, m = .03, sides = s.quad.map(([ax, ay], i) => { const [bx, by] = s.quad[(i + 1) % 4], l = Math.hypot(bx - ax, by - ay); return [-(by - ay) / l, (bx - ax) / l, -(-(by - ay) * ax + (bx - ax) * ay) / l]; });
    for (let j = Math.floor((y0 - m) * px); j <= (y1 + m) * px; j++) for (let i = Math.floor((x0 - m) * px); i <= (x1 + m) * px; i++) {
      const k = wrap(j, N) * M + wrap(i, M), qx = (i + .5) / px, qy = (j + .5) / px + (wobble[k] - .5) * .034, d = sides.map(([a, b, c]) => a * qx + b * qy + c);
      const e = soft(soft(d[0], d[2], s.round), soft(d[1], d[3], s.round), s.round) + (edge[k] - .5) * .016; if (e > inside[k]) { inside[k] = e; owner[k] = id; }
    }
  });
  const grain = field(310, 180, 60, 4, M, N), lumps = field(320, 42, 14, 4, M, N), layers = noise(330, 30, 150), cloud = field(340, 18, 6, 3, M, N), pits = field(350, 900, 300, 1, M, N);
  // buff and brown sandstone, greywacke, a little slate
  const kinds = [[.4, .74, .665, .555], [.58, .665, .585, .49], [.86, .645, .63, .585], [1, .535, .53, .51]];
  return tile({ size: [M, N], scale: [X, T], mean: [.502, .457, .44], sample(x, y, i, out) {
    const d = inside[i], s = stones[owner[i]], g = grain[i], l = lumps[i], p = pits[i], c = cloud[i];
    const mortar = -.0125 + (l - .5) * .008 + (g - .5) * .004 + (p - .5) * .0008, over = step(-.001, .0035, d + (g - .5) * .004);
    let top = mortar, R = 0, G = 0, B = 0;
    if (s) {
      const rx = x * X - s.box[0], ry = y * T - s.box[1], tx = rx - Math.round((rx - .2) / X) * X, ty = ry - Math.round((ry - .1) / T) * T, kind = kinds.find(k => s.kind <= k[0]), slate = kind === kinds[3] ? 1 : kind === kinds[2] ? .35 : .12, lay = layers(x + s.lane, y + (l - .5) * .008), t = clamp(d / .017), crown = Math.sqrt(1 - (1 - t) ** 2);
      top = -.013 + crown * (.012 + s.out) + ((tx - .1) * s.tilt[0] + (ty - .07) * s.tilt[1]) * t + (l - .5) * .007 * t + (g - .5) * .0028 + (lay - .5) * .0022 * slate + (p - .5) * .0007;
      const v = (.86 + s.tone * .28) * (1 + (g - .5) * .3 + (l - .5) * .26 + (lay - .5) * .2 * slate + (c - .5) * .16 + (p - .5) * .1) * (.78 + .22 * crown), warm = (s.hue - .5) * .06;
      R = kind[1] * v * (1 + warm); G = kind[2] * v; B = kind[3] * v * (1 - warm);
    }
    const m = .72 * (1 + (g - .5) * .26 + (l - .5) * .2 + (p - .5) * .1) * (.7 + .3 * step(.0, -.007, d)), h = mortar + (top - mortar) * over;
    out[0] = h; out[1] = m + (R - m) * over; out[2] = m * .955 + (G - m * .955) * over; out[3] = m * .865 + (B - m * .865) * over;
  } });
}

/** Lime plaster: long flat trowel strokes, small hollows and a slightly cloudy limewash. */
function plaster() {
  const N = 1024, all = (seed, cx, cy, octaves) => field(seed, cx, cy, octaves, N, N), a = noise(11, 7, 26), b = noise(12, 24, 6), pick = all(13, 4, 4, 2), bend = all(14, 5, 5, 2), sway = all(16, 5, 5, 2), rough = all(15, 30, 30, 4), cloud = all(23, 3, 3, 4), wash = all(24, 60, 9, 1), pock = all(25, 210, 210, 1);
  return tile({ size: [N, N], scale: [2.6, 2.6], mean: [.794, .794, .794], sample(x, y, i, out) {
    const u = x + (bend[i] - .5) * .12, v = y + (sway[i] - .5) * .12, k = step(.38, .62, pick[i]), s = k === 0 ? a(u, v) : k === 1 ? b(u, v) : a(u, v) * (1 - k) + b(u, v) * k, n = rough[i], hole = step(.9, .985, pock[i]), c = cloud[i];
    out[0] = s * .0032 + n * .0022 - hole * .0009; const t = .86 + (n - .5) * .08 + (s - .5) * .05 + (c - .5) * .16 + (wash[i] - .5) * .03 - hole * .1;
    out[1] = t; out[2] = t - (.5 - c) * .012; out[3] = t - (.5 - c) * .04;
  } });
}

/** Shared fine grain, 0.32 m wide: slopes of sand grains in RG, their height in B, a net of hairline cracks in A. */
export function grain() {
  const N = 512, h = new Float32Array(N * N), data = new Uint8Array(N * N * 4), r = random(91), all = (seed, cells, octaves) => field(seed, cells, cells, octaves, N, N), f = [all(92, 180, 1), all(93, 90, 1), all(94, 34, 1)], cells = 7, wx = all(95, 10, 4), wy = all(96, 10, 4), gap = all(97, 9, 1);
  const seeds = Array.from({ length: cells * cells }, (_, i) => [(i % cells + .1 + r() * .8) / cells, (Math.floor(i / cells) + .1 + r() * .8) / cells]);
  for (let y = 0, i = 0; y < N; y++) for (let x = 0; x < N; x++, i++) {
    const u = (x + .5) / N, v = (y + .5) / N; h[i] = f[0][i] * .55 + f[1][i] * .3 + f[2][i] * .15;
    const qx = u + (wx[i] - .5) * .11, qy = v + (wy[i] - .5) * .11, ci = Math.floor(qx * cells), cj = Math.floor(qy * cells); let d1 = 9, d2 = 9;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const p = seeds[wrap(cj + b, cells) * cells + wrap(ci + a, cells)], ex = qx - p[0], ey = qy - p[1], d = Math.hypot(ex - Math.round(ex), ey - Math.round(ey)); if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d; }
    data[i * 4 + 3] = 255 * (1 - clamp((d2 - d1) * N / 2.4)) * step(.42, .62, gap[i]);
  }
  for (let y = 0, i = 0; y < N; y++) for (let x = 0; x < N; x++, i++) { data[i * 4] = clamp(127.5 + 230 * (h[y * N + wrap(x - 1, N)] - h[y * N + wrap(x + 1, N)]), 0, 255); data[i * 4 + 1] = clamp(127.5 + 230 * (h[wrap(y - 1, N) * N + x] - h[wrap(y + 1, N) * N + x]), 0, 255); data[i * 4 + 2] = 255 * h[i]; }
  const t = texture(data, N, N, false); t.anisotropy = 2; return t;
}

export const surfaces = {
  timber: () => wood({ seed: 3, scale: [2.8, .7], size: [1024, 1024], mean: [.685, .685, .685], knots: 9, cracks: 34, hairs: 90, depth: 1.25, contrast: 1.3 }),
  boards: () => wood({ seed: 31, scale: [3.2, .8], size: [1024, 1024], mean: [.72, .72, .72], knots: 13, cracks: 12, hairs: 80, depth: .8, contrast: 1.15 }),
  stone: rubble, plaster
};
