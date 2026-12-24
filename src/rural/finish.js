// Procedural finishes for farm buildings: small tiling height fields turned into colour and normal maps.
import { DataTexture, LinearMipmapLinearFilter, MeshStandardMaterial, RepeatWrapping, SRGBColorSpace, Color, DoubleSide, Vector2 } from 'three';
import { random } from './bag.js';

function noise(seed, cells) {
  const r = random(seed), g = Float32Array.from({ length: cells * cells }, r), s = t => t * t * (3 - 2 * t), m = i => ((i % cells) + cells) % cells;
  return (x, y) => { x *= cells; y *= cells; const i = Math.floor(x), j = Math.floor(y), u = s(x - i), v = s(y - j), a = g[m(j) * cells + m(i)], b = g[m(j) * cells + m(i + 1)], c = g[m(j + 1) * cells + m(i)], d = g[m(j + 1) * cells + m(i + 1)]; return (a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v; };
}
const fbm = (seed, cells, oct = 4) => { const n = Array.from({ length: oct }, (_, i) => noise(seed + i * 17, cells << i)); return (x, y) => n.reduce((s, f, i) => s + f(x, y) * .5 ** (i + 1), 0); };

/** sample(x, y) in 0..1 returns [height, shade] or [height, r, g, b] */
function maps(size, strength, sample) {
  const h = new Float32Array(size * size), map = new Uint8Array(size * size * 4), nor = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { const i = y * size + x, s = sample((x + .5) / size, (y + .5) / size); h[i] = s[0]; for (let c = 0; c < 3; c++) map[i * 4 + c] = Math.max(0, Math.min(255, 255 * (s.length > 2 ? s[c + 1] : s[1]))); map[i * 4 + 3] = 255; }
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { const i = y * size + x, a = h[y * size + (x + 1) % size] - h[y * size + (x + size - 1) % size], b = h[((y + 1) % size) * size + x] - h[((y + size - 1) % size) * size + x], u = -a * strength, v = -b * strength, l = Math.hypot(u, v, 1); nor[i * 4] = 127.5 + 127.5 * u / l; nor[i * 4 + 1] = 127.5 + 127.5 * v / l; nor[i * 4 + 2] = 127.5 + 127.5 / l; nor[i * 4 + 3] = 255; }
  const tex = (d, srgb) => { const t = new DataTexture(d, size, size); t.wrapS = t.wrapT = RepeatWrapping; t.generateMipmaps = true; t.minFilter = LinearMipmapLinearFilter; t.magFilter = 1006; t.anisotropy = 8; if (srgb) t.colorSpace = SRGBColorSpace; t.needsUpdate = true; return t; };
  return { map: tex(map, true), normalMap: tex(nor, false) };
}

const recipes = {
  timber: () => { const g = fbm(3, 4), k = noise(9, 64); return [256, 3, (x, y) => { const w = g(x, y), l = Math.sin((y * 9 + w * .7) * Math.PI * 2) * .5 + .5, c = k(x * .12, y) > .8 ? .35 : 0; return [l * .5 + w * .5 - c, .66 + l * .2 + w * .24 - c * .6]; }, [1.4, .7]]; },
  boards: () => { const g = fbm(31, 4), k = noise(5, 128), e = noise(67, 128); return [512, 4, (x, y) => { const w = g(x, y), l = Math.sin((y * 26 + w * .5) * Math.PI * 2) * .5 + .5, t = e(x * .0625, y), c = k(x * .0625, y) > .8 ? .4 : 0; return [l * .3 + t * .5 + w * .2 - c, .6 + l * .08 + t * .2 + w * .3 - c * .45]; }, [1.6, .8]]; },
  plaster: () => { const a = fbm(11, 6, 5), b = fbm(23, 2, 3); return [256, 3.5, (x, y) => { const n = a(x, y), s = b(x, y); return [n, .8 + n * .12 + s * .14]; }, [2.6, 2.6]]; },
  stone: () => {
    const rnd = random(77), rows = 7, pts = []; for (let j = 0; j < rows; j++) { const n = 4 + Math.floor(rnd() * 3); for (let i = 0; i < n; i++) pts.push([(i + .5 + (rnd() - .5) * .35 + j * .37) / n % 1, (j + .5 + (rnd() - .5) * .3) / rows, rnd(), rnd()]); }
    const g = fbm(41, 8), m = (a, b) => { const d = Math.abs(a - b); return Math.min(d, 1 - d); };
    return [512, 9, (x, y) => { let a = 9, b = 9, q; const wx = x + (g(x, y) - .5) * .02, wy = y + (g(y, x) - .5) * .02; for (const p of pts) { const d = Math.hypot(m(wx, p[0]) * .8, m(wy, p[1]) * 1.35); if (d < a) { b = a; a = d; q = p; } else if (d < b) b = d; } const e = Math.min(1, (b - a) / .028), n = g(x, y), s = e < .45 ? .6 + n * .2 : .5 + q[2] * .34 + n * .2, r = q[3]; return [Math.min(1, e) * .8 + n * .4, s * (e < .45 ? 1 : 1 + (r - .4) * .16), s * (e < .45 ? .96 : .97), s * (e < .45 ? .88 : 1 - (r - .4) * .22)]; }, [1.9, 1.9]];
  },
  // hollow tiles: one S-shaped roll per 0.24 m; the courses themselves are geometry
  roof: () => { const cols = 8, rows = 8, r = random(5), tone = Array.from({ length: cols * rows }, r), g = fbm(51, 6, 5), l = noise(61, 24); return [512, 10, (x, y) => { const u = x * cols, i = Math.floor(u) % cols, j = Math.floor(y * rows) % rows, t = u % 1, p = t < .62 ? Math.sin(t / .62 * Math.PI) * -.55 : Math.sin((t - .62) / .38 * Math.PI) * .75, n = g(x, y), k = tone[j * cols + i], moss = l(x, y) > .74 ? .12 : 0, seam = t < .03 || t > .985 ? .3 : 0, s = .62 + k * .26 + n * .2 + p * .1 - seam; return [p + n * .22, s - moss * .8, s * (.98 + (k - .5) * .1) - moss * .2, s * (.96 + (k - .5) * .12) - moss * .6]; }, [cols * .24, rows * .33]]; },
  slate: () => { const g = fbm(83, 8), r = random(4), cols = 8, rows = 10, tone = Array.from({ length: 80 }, r); return [256, 6, (x, y) => { let best = 0, id = 0; for (let k = 1; k >= 0; k--) { const j = Math.floor(y * rows) + k, u = x * cols + (((j % rows) + rows) % 2) * .5, i = Math.floor(u), a = u - i - .5, b = y * rows - j + (k ? 1 : 0); const inside = k ? b > 1 - .42 + a * a * 1.6 : true; if (inside) { best = k ? 1.1 - (1 - b) * .2 : .5; id = ((j % rows + rows) % rows) * cols + i % cols; if (k) break; } } const n = g(x, y); return [best + n * .3, .6 + tone[id % 80] * .3 + n * .2]; }, [cols * .2, rows * .16]]; },
  brick: () => { const g = fbm(71, 12), r = random(8), tone = Array.from({ length: 96 }, r); return [256, 7, (x, y) => { const j = Math.floor(y * 12), u = x * 4 + (j % 2) * .5, i = Math.floor(u) % 4, a = u % 1, b = y * 12 % 1, e = a < .05 || b < .14, n = g(x, y), s = .62 + tone[j * 8 + i] * .3 + n * .15; return e ? [0, .82, .8, .74] : [.7 + n * .3, s, s * .94, s * .9]; }, [1, .9]]; }
};
const looks = {
  timber: ['#5a4334', .86], infill: ['#e9e2d0', .95, 'plaster'], brick: ['#a5563d', .92, 'brick'], stone: ['#a39a88', .95, 'stone'], roof: ['#8a5442', .95, 'roof'], boards: ['#8a7862', .93, 'boards'],
  trim: ['#e8e4d8', .7, null], paint: ['#59664f', .8, 'timber'], glass: ['#1d2529', .12, null], dark: ['#0d0b0a', 1, null], metal: ['#2b2a29', .5, null], slate: ['#59606a', .72, 'slate'], earth: ['#6d5b45', 1, 'plaster']
};
const cache = new Map();
function texture(name) { if (!name) return {}; if (!cache.has(name)) { const [size, k, f, scale] = recipes[name](); cache.set(name, { ...maps(size, k, f), scale }); } return cache.get(name); }

/** One standard material per finish key, repainted by `colors`. */
export function createFinishes(colors = {}) {
  const out = {};
  for (const [key, [color, roughness, tex = key]] of Object.entries(looks)) {
    const t = texture(tex), clone = q => { if (!q) return null; const c = q.clone(); c.repeat = new Vector2(1 / t.scale[0], 1 / t.scale[1]); c.needsUpdate = true; return c; };
    out[key] = new MeshStandardMaterial({ name: `farm-${key}`, color: new Color(colors[key] ?? color), roughness, metalness: key === 'metal' ? .6 : 0, vertexColors: true, map: clone(t.map), normalMap: clone(t.normalMap), side: key === 'boards' || key === 'timber' ? DoubleSide : 0 });
  }
  out.dispose = () => { for (const m of Object.values(out)) if (m.isMaterial) { m.map?.dispose(); m.normalMap?.dispose(); m.dispose(); } };
  return out;
}
