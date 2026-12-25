// Procedural finishes for farm buildings: small tiling height fields turned into colour and normal maps.
import { DataTexture, LinearMipmapLinearFilter, MeshStandardMaterial, RepeatWrapping, SRGBColorSpace, Color, DoubleSide, Vector2 } from 'three';
import { random } from './bag.js';
import { closeUp } from './closeup.js';
import { grain, surfaces } from './surfaces.js';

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
  // hollow tiles: one S-shaped roll per 0.24 m; the courses themselves are geometry
  roof: () => { const cols = 8, rows = 8, r = random(5), tone = Array.from({ length: cols * rows }, r), g = fbm(51, 6, 5), l = noise(61, 24); return [512, 10, (x, y) => { const u = x * cols, i = Math.floor(u) % cols, j = Math.floor(y * rows) % rows, t = u % 1, p = t < .62 ? Math.sin(t / .62 * Math.PI) * -.55 : Math.sin((t - .62) / .38 * Math.PI) * .75, n = g(x, y), k = tone[j * cols + i], m = Math.max(0, Math.min(1, (l(x, y) * .75 + n * .25 - .52) / .3)), moss = m * m * .19, seam = t < .03 || t > .985 ? .3 : 0, s = .62 + k * .26 + n * .2 + p * .1 - seam; return [p + n * .22, s - moss * .8, s * (.98 + (k - .5) * .1) - moss * .2, s * (.96 + (k - .5) * .12) - moss * .6]; }, [cols * .24, rows * .33]]; },
  // one fired clay skin for tiles that are modelled one by one: sandy, sooty in patches, with a little lichen
  tile: () => { const g = fbm(53, 9, 5), fine = noise(57, 120), l = noise(63, 22), soot = fbm(67, 4, 3); return [512, 3, (x, y) => { const n = g(x, y), f = fine(x, y), k = soot(x, y), m = Math.max(0, Math.min(1, (l(x, y) * .7 + n * .3 - .6) / .16)), s = .56 + n * .34 + (f - .5) * .16 - Math.max(0, k - .52) * .7; return [n * .5 + f * .25 + m * .2, s + m * .1, s * .985 + m * .11, s * .97 + m * .06]; }, [1.4, 1.4]]; },
  // loose hay: stalks lying every which way, darker between them
  hay: () => { const N = 512, r = random(91), h = new Float32Array(N * N), t = new Float32Array(N * N).fill(.45); for (let i = 0; i < 5200; i++) { let x = r() * N, y = r() * N, a = (r() - .5) * 1.9 + (r() < .25 ? 1.3 : 0); const n = 30 + r() * 80, b = (r() - .5) * .02, z = i / 5200, c = .6 + r() * .5; for (let k = 0; k < n; k++) { x += Math.cos(a); y += Math.sin(a); a += b; const q = (Math.floor(y) & N - 1) * N + (Math.floor(x) & N - 1); h[q] = z; t[q] = c * (.55 + .45 * z); } } return [N, 5, (x, y) => { const q = Math.floor(y * N) * N + Math.floor(x * N), v = t[q]; return [h[q], v, v * .97, v * .9]; }, [1.1, 1.1]]; },
  slate: () => { const g = fbm(83, 8), r = random(4), cols = 8, rows = 10, tone = Array.from({ length: 80 }, r); return [256, 6, (x, y) => { let best = 0, id = 0; for (let k = 1; k >= 0; k--) { const j = Math.floor(y * rows) + k, u = x * cols + (((j % rows) + rows) % 2) * .5, i = Math.floor(u), a = u - i - .5, b = y * rows - j + (k ? 1 : 0); const inside = k ? b > 1 - .42 + a * a * 1.6 : true; if (inside) { best = k ? 1.1 - (1 - b) * .2 : .5; id = ((j % rows + rows) % rows) * cols + i % cols; if (k) break; } } const n = g(x, y); return [best + n * .3, .6 + tone[id % 80] * .3 + n * .2]; }, [cols * .2, rows * .16]]; },
  brick: () => { const g = fbm(71, 12), r = random(8), tone = Array.from({ length: 96 }, r); return [256, 7, (x, y) => { const j = Math.floor(y * 12), u = x * 4 + (j % 2) * .5, i = Math.floor(u) % 4, a = u % 1, b = y * 12 % 1, e = a < .05 || b < .14, n = g(x, y), s = .62 + tone[j * 8 + i] * .3 + n * .15; return e ? [0, .82, .8, .74] : [.7 + n * .3, s, s * .94, s * .9]; }, [1, .9]]; }
};
const looks = {
  timber: ['#5a4334', .86], infill: ['#e9e2d0', .95, 'plaster'], brick: ['#a5563d', .92, 'brick'], stone: ['#a39a88', .95, 'stone'], roof: ['#8a5442', .95, 'roof'], tile: ['#8a5442', .93, 'tile'], mortar: ['#b9b0a0', 1, 'plaster'], hay: ['#a2957a', 1, 'hay'], boards: ['#8a7862', .93, 'boards'],
  trim: ['#e8e4d8', .7, null], paint: ['#59664f', .8, 'timber'], glass: ['#1d2529', .12, null], dark: ['#0d0b0a', 1, null], metal: ['#2b2a29', .5, null], slate: ['#59606a', .72, 'slate'], slab: ['#8d8577', .95, 'plaster'], earth: ['#6d5b45', 1, 'plaster']
};
const cache = new Map();
function texture(name) { if (!name) return {}; if (!cache.has(name)) { if (name === 'grain') cache.set(name, grain()); else if (surfaces[name]) cache.set(name, surfaces[name]()); else { const [size, k, f, scale] = recipes[name](); cache.set(name, { ...maps(size, k, f), scale }); } } return cache.get(name); }

/** One standard material per finish key, repainted by `colors`. Relief and grain that only matter up close are patched in. */
export function createFinishes(colors = {}) {
  const out = {}, fine = texture('grain').clone(); fine.needsUpdate = true;
  for (const [key, [color, roughness, tex = key]] of Object.entries(looks)) {
    const t = texture(tex), clone = q => { if (!q) return null; const c = q.clone(); c.repeat = new Vector2(1 / t.scale[0], 1 / t.scale[1]); c.needsUpdate = true; return c; };
    out[key] = new MeshStandardMaterial({ name: `farm-${key}`, color: new Color(colors[key] ?? (key === 'tile' ? colors.roof : undefined) ?? color), roughness, metalness: key === 'metal' ? .6 : 0, vertexColors: true, map: clone(t.map), normalMap: clone(t.normalMap), side: key === 'boards' || key === 'timber' ? DoubleSide : 0 });
    closeUp(out[key], key, t, fine);
  }
  out.dispose = () => { for (const m of Object.values(out)) if (m.isMaterial) { m.map?.dispose(); m.normalMap?.dispose(); m.dispose(); } fine.dispose(); };
  return out;
}
