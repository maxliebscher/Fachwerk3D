// Farm buildings: the light construction behind `kind`. It looks right from three metres away and makes no claim
// about joinery: timbers meet at their axes, there are no joints, and only an open gate shows an interior.
import { Box3, Group, Mesh } from 'three';
import { createBag, random } from './bag.js';
import { buildWall } from './wall.js';
import { buildCanopy, buildRoof } from './roof.js';
import { buildTurret } from './turret.js';
import { createFinishes } from './finish.js';
import { farmColours, farmKinds, planFarm } from './config.js';

export { farmKinds };
const SIDES = ['front', 'right', 'back', 'left'], DETAILS = ['near', 'mid', 'far'];

/** Finishes for one palette. Share the result between buildings with the same colours. */
export const createFarmMaterials = (config = { kind: 'farmhouse' }) => createFinishes(farmColours(planFarm(config).config));

/** Plain geometry as { part: { material: BufferGeometry } }, for hosts that merge or instance buildings themselves. */
export function createFarmGeometry(input, { detail = 'near' } = {}) {
  if (!DETAILS.includes(detail)) throw new RangeError(`detail must be one of ${DETAILS.join(', ')}.`);
  const plan = input?.farm ? input : planFarm(input), p = plan.farm, bag = createBag(), rnd = random(p.seed); bag.full = p.fullFrame && detail !== 'far';
  const frameFor = (side, hx, hz) => ({ front: (u, v, o) => [u - hx, v, hz + o], back: (u, v, o) => [hx - u, v, -hz - o], right: (u, v, o) => [hx + o, v, hz - u], left: (u, v, o) => [-hx - o, v, u - hz] })[side];
  const L = p.length / 2, W = p.width / 2, last = p.storeys.at(-1).grow, tan = Math.tan(p.pitch);
  bag.use('plinth'); plinth(bag, L + .05, W + .05, -p.foundation, p.plinth); bag.use('frame');
  let y = p.plinth; const drift = random(p.seed + 77)() * 9;       // two houses never show the same patch of plaster
  const wall = (side, storey, y0, y1, grow, extra) => {
    const hx = L + grow, hz = W + grow, len = 2 * (side === 'front' || side === 'back' ? hx : hz), frame = frameFor(side, hx, hz), s = extra.wall, shift = drift + { front: 0, right: 2 * hx, back: 2 * (hx + hz), left: 4 * hx + 2 * hz }[side];
    buildWall(bag, frame, { bag, frame, shift, len, y0, y1, rnd, bay: p.bay, rails: p.rails, ledges: p.ledges.filter(l => l.side === side).map(l => l.y), braces: extra.braces, crook: p.crook, grid: p.frames.find(q => q.side === side && q.storey === storey), timber: p.timber, detail, fill: s === 'plaster' ? 'infill' : s, clad: s === 'boards' ? 'boards' : s === 'stone' || extra.braces === 'plain' ? 'plain' : 'timber', openings: p.openings.filter(o => o.side === side && o.storey === storey), ...extra });
  };
  p.storeys.forEach((s, i) => {
    for (const side of SIDES) wall(side, i, y, y + s.height, s.grow, { wall: s.clad[side] ?? p.clad?.[side] ?? s.wall, braces: s.braces, joists: i ? s.joists : 0 });
    if (bag.full) joists(bag, L + s.grow, W + s.grow, y + s.height, p.bay);
    if (s.jetty) { const g = s.grow; bag.face('timber', [[-L - g, y, -W - g], [L + g, y, -W - g], [L + g, y, W + g], [-L - g, y, W + g]], [[0, 0], [p.length, 0], [p.length, p.width], [0, p.width]], .6); }
    y += s.height;
  });
  const hw = W + last, rise = hw * tan * (p.pent ? 2 : 1), hipY = y + .16 + rise * (1 - p.hip) - .05;
  for (const [side, clad] of [['right', p.gables[0]], ['left', p.gables[1]]]) {
    const top = p.hip ? hipY : y + rise + .05, both = [[-tan, 1, y + .05], [tan, 1, y + .05 + 2 * hw * tan]], lim = p.pent ? [both[side === 'right' ? 0 : 1]] : both; if (p.hip) lim.push([0, 1, hipY]);
    wall(side, 'gable', y, top, last, { wall: clad, braces: 'none', joists: p.gableJoists[side === 'right' ? 0 : 1], gable: true, limits: lim, centrePost: true, rails: Math.max(1, Math.round((top - y) / 1.35) - 1) });
  }
  if (p.pent) wall('back', 'gable', y, y + rise + .05, last, { wall: p.clad.back ?? p.gables[0], braces: 'none', gable: true, rails: Math.max(1, Math.round(rise / 1.35) - 1) });   // the high wall below the upper edge
  buildRoof(bag, { length: p.length + 2 * last, width: 2 * hw, base: y + .16, pitch: p.pitch, eaves: p.eaves, verge: p.verge, hip: p.hip, pent: p.pent, sag: p.sag, course: .33, lap: .035, modelled: p.tiles === 'modelled' && detail === 'near', detail, rnd });
  for (const c of p.canopies) { const long = c.side === 'front' || c.side === 'back'; buildCanopy(bag, frameFor(c.side, L, W), { ...c, u: (long ? L : W) + c.at, modelled: p.tiles === 'modelled' && detail === 'near' }, rnd); }
  bag.use('turret'); if (p.turret) buildTurret(bag, { ...p.turret, base: y + .16 + rise - p.sag * .6, slope: tan }, rnd);
  bag.use('chimney');
  for (const c of p.chimneys) { const z = c.offset ?? 0, r = .27, foot = bag.full ? 0 : y + (p.pent ? (hw - z) * tan : rise - Math.abs(z) * tan) - .8, top = y + .16 + rise + (c.height ?? .9); bag.box('brick', [c.at - r, foot, z - r], [c.at + r, top, z + r], .9); bag.box('brick', [c.at - r - .05, top, z - r - .05], [c.at + r + .05, top + .14, z + r + .05], .8); bag.box('dark', [c.at - r + .1, top + .14, z - r + .1], [c.at + r - .1, top + .145, z + r - .1]); }
  bag.use('plinth');
  for (const o of p.openings) if (o.kind === 'door' && o.storey === 0 && p.plinth > .12 && o.sill < .05) steps(bag, frameFor(o.side, L, W), (o.side === 'front' || o.side === 'back' ? L : W) + o.at, o.width, p.plinth, o.steps);
  for (const o of p.openings) if (o.kind === 'gate' && o.storey === 0 && p.plinth > .05) ramp(bag, frameFor(o.side, L, W), (o.side === 'front' || o.side === 'back' ? L : W) + o.at, o.width / 2 + .3, p.plinth);
  bag.use('hall'); { const g = p.openings.find(o => o.kind === 'gate' && [o.open].flat().some(Boolean) && (o.side === 'front' || o.side === 'back')); if (g) hall(bag, L - .14, W - .14, p.plinth, y, (g.side === 'front' ? 1 : -1) * g.at, g.width, g.side === 'front' ? 1 : -1, rnd, detail); }
  return { plan, geometries: bag.geometries() };
}

/** Rubble base. Courses count down from the top and run on around the corners, so no stone is cut at an edge. */
function plinth(bag, x, z, y0, y1) {
  const around = 4 * (x + z), k = Math.max(1, Math.round(around / 5.7)) * 5.7 / around, c = [[-x, z], [x, z], [x, -z], [-x, -z]]; let run = 0;
  c.forEach((a, i) => { const b = c[(i + 1) % 4], u0 = run * k, u1 = (run += Math.hypot(b[0] - a[0], b[1] - a[1])) * k; bag.face('stone', [[a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]]], [[u0, y0 - y1], [u1, y0 - y1], [u1, 0], [u0, 0]], .92); });
  bag.face('stone', [[-x, y1, z], [x, y1, z], [x, y1, -z], [-x, y1, -z]], [[-x, -z], [x, -z], [x, z], [-x, z]], .92);
}

/** Each step is one dressed slab, a little worn from its neighbour. */
function steps(bag, frame, u, width, height, way) {
  const n = Math.max(1, Math.round(height / .19)), r = height / n;
  if (way === 'left' || way === 'right') {                     // a narrow landing before the door, the steps run along the wall
    const s = way === 'right' ? 1 : -1, deep = .62, half = width / 2 + .12;
    for (let i = 0; i < n; i++) { const a = frame(u - s * half, 0, .02), b = frame(u + s * (half + (n - 1 - i) * .3), 0, deep - (i === n - 1 ? 0 : .03)); bag.box('slab', [Math.min(a[0], b[0]), i * r - .5, Math.min(a[2], b[2])], [Math.max(a[0], b[0]), (i + 1) * r - (i === n - 1 ? .02 : 0), Math.max(a[2], b[2])], [1.06, .94, 1][i % 3]); }
    return;
  }
  for (let i = 0; i < n; i++) { const a = frame(u - width / 2 - .15, 0, .02), b = frame(u + width / 2 + .15, 0, (n - i) * .3 + .05); bag.box('slab', [Math.min(a[0], b[0]), i * r - .5, Math.min(a[2], b[2])], [Math.max(a[0], b[0]), (i + 1) * r - (i === n - 1 ? .02 : 0), Math.max(a[2], b[2])], [1.06, .94, 1][i % 3]); }
}

/** Earth ramp up to a gate, wide enough for a cart. */
function ramp(bag, frame, u, half, height) {
  const run = Math.max(1.6, height * 5), q = (du, v, o) => frame(u + du, v, o), a = q(-half, height - .02, .02), b = q(half, height - .02, .02), c = q(half + .4, -.12, run), d = q(-half - .4, -.12, run), e = q(-half - .5, -.4, .02), f = q(half + .5, -.4, .02);
  bag.face('earth', [d, c, b, a], [[0, 0], [2 * half, 0], [2 * half, run], [0, run]], .95); bag.face('earth', [d, a, e], [[0, 0], [run, .5], [run, 0]], .85); bag.face('earth', [c, f, b], [[0, 0], [run, 0], [run, .5]], .85);
}

/** What an open gate shows: a threshing floor between posts and boarded bays full of hay, with a ladder up to it. `front` is the gate side in z. */
function hall(bag, x, z, y0, y1, at, width, front, rnd, detail) {
  const w = (a, b) => bag.face('boards', [[a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]]], [[0, 0], [0, 4], [3, 4], [3, 0]], .42);
  const edges = [at - width / 2 - .12, at + width / 2 + .12], gap = (from, to) => { const [p, q] = from < to ? edges : [edges[1], edges[0]]; w([from, front * z], [p, front * z]); w([q, front * z], [to, front * z]); };
  if (front > 0) { gap(x, -x); w([-x, -z], [x, -z]); } else { w([x, z], [-x, z]); gap(-x, x); }
  w([-x, z], [-x, -z]); w([x, -z], [x, z]);
  bag.face('boards', [[-x, y1, -z], [x, y1, -z], [x, y1, z], [-x, y1, z]], [[-x, -z], [x, -z], [x, z], [-x, z]], .3);
  bag.face('earth', [[-x, y0 + .02, z], [x, y0 + .02, z], [x, y0 + .02, -z], [-x, y0 + .02, -z]], [[-x, z], [x, z], [x, -z], [-x, -z]], .8);
  if (detail === 'far') return;
  const n = Math.max(2, Math.round(2 * z / 2.4)), head = Math.min(y1 - .1, y0 + 3.9), tone = () => .75 + rnd() * .2;
  edges.forEach((e, i) => {
    const s = i ? 1 : -1, room = x - s * e; if (room < .5) return;
    for (let k = 0; k <= n; k++) { const c = -z + .14 + (2 * z - .28) * k / n; bag.box('timber', [e - .09, y0, c - .09], [e + .09, y1, c + .09], tone(), '', true); }
    bag.box('timber', [e - .08, head - .2, -z], [e + .08, head, z], tone());
    for (let k = 0; k < 5; k++) bag.box('boards', [e + s * .1 - .014, y0 + .06 + k * .25, -z + .05], [e + s * .1 + .014, y0 + .295 + k * .25, z - .05], .7 + rnd() * .4);
    mow(bag, e + s * .13, s * x, z - .1, y0, 2.1 + rnd() * .5, Math.min(1.1, y1 - y0 - 2.7), rnd);
  });
  for (let k = 0; k <= n; k++) { const c = -z + .14 + (2 * z - .28) * k / n; bag.box('timber', [edges[0], y1 - .24, c - .08], [edges[1], y1 - .04, c + .08], tone()); }
  const s = x - edges[1] > x + edges[0] ? 1 : -1, foot = (s > 0 ? edges[1] : edges[0]) - s * .95, c = -front * z * .25, lean = (yy) => foot + s * yy * .3;   // ladder
  for (const d of [-.2, .2]) for (let k = 0; k < 6; k++) { const a = k * .5, b = a + .5, q = lean(a), t = lean(b), h = .03, zc = c + d; bag.face('timber', [[q - h, y0 + a, zc + h], [q + h, y0 + a, zc + h], [t + h, y0 + b, zc + h], [t - h, y0 + b, zc + h]], [[0, 0], [0, .06], [.5, .06], [.5, 0]], 1.1); bag.face('timber', [[q + h, y0 + a, zc - h], [q - h, y0 + a, zc - h], [t - h, y0 + b, zc - h], [t + h, y0 + b, zc - h]], [[0, 0], [0, .06], [.5, .06], [.5, 0]], 1); const o = s > 0 ? -h : h, side = [[q + o, y0 + a, zc - h], [q + o, y0 + a, zc + h], [t + o, y0 + b, zc + h], [t + o, y0 + b, zc - h]]; bag.face('timber', s > 0 ? side : side.reverse(), [[0, 0], [0, .06], [.5, .06], [.5, 0]], 1.1); }
  for (let k = 1; k < 10; k++) { const q = lean(k * .3); bag.box('timber', [q - .017, y0 + k * .3 - .017, c - .2], [q + .017, y0 + k * .3 + .017, c + .2], 1.2); }
}

/** Loose hay between a partition and the outer wall: a lumpy face that bulges over the boards and climbs towards the back. */
function mow(bag, near, far, z, y0, low, rise, rnd) {
  const m = 14, n = 26, s = Math.sign(far - near), q = Array.from({ length: 64 }, rnd), lump = (a, b) => { const i = Math.floor(a), j = Math.floor(b), u = a - i, v = b - j, g = (x, y) => q[(x * 7 + y * 13 + 640) % 64], e = t => t * t * (3 - 2 * t); return (g(i, j) * (1 - e(u)) + g(i + 1, j) * e(u)) * (1 - e(v)) + (g(i, j + 1) * (1 - e(u)) + g(i + 1, j + 1) * e(u)) * e(v); };
  const point = (i, j) => { const t = i / m, c = -z + 2 * z * j / n, up = Math.min(1, t * 2.4), over = Math.max(0, t * 2.4 - 1) / 1.4, b = lump(i * .55, j * .5) * .6 + lump(i * 1.3 + 9, j * 1.2) * .3 + lump(i * 2.7, j * 2.6 + 5) * .1; return [near + s * (-.14 * Math.sin(Math.PI * up) + (Math.abs(far - near)) * over ** 1.3 - .3 * (b - .5) * (1 - over)), y0 + .9 + low * .55 * up + rise * over ** .7 + (b - .5) * .7 * up, c]; };
  const pos = [], nor = [], uv = [], index = [];
  for (let i = 0; i <= m; i++) for (let j = 0; j <= n; j++) { const a = point(i, j), b = point(i + .1, j), c = point(i, j + .1), u = b.map((v, k) => v - a[k]), v = c.map((w, k) => w - a[k]); let N = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; const l = Math.hypot(...N) || 1, d = -s * N[0] + N[1] < 0 ? -1 : 1; pos.push(...a); nor.push(...N.map(w => d * w / l)); uv.push(a[2], i * .2); }
  for (let i = 0; i < m; i++) for (let j = 0; j < n; j++) { const a = i * (n + 1) + j, b = a + n + 1; s > 0 ? index.push(a, a + 1, b + 1, a, b + 1, b) : index.push(a, b + 1, a + 1, a, b, b + 1); }
  bag.mesh('hay', pos, nor, uv, index, .9);
}

/** Tie beams under each ceiling, only seen once the infill is out. */
function joists(bag, x, z, y, bay) {
  const n = Math.max(1, Math.round(2 * x / bay));
  for (let i = 0; i <= n; i++) { const c = -x + .12 + (2 * x - .24) * i / n; bag.box('timber', [c - .09, y - .21, -z + .02], [c + .09, y - .01, z - .02], .82); }
}

/** One group per building part and one mesh per finish, so covering, infill and frame can be taken away step by step. */
export function buildFarm(input, { detail = 'near', materials } = {}) {
  const { plan, geometries } = createFarmGeometry(input, { detail }), mats = materials ?? createFinishes(farmColours(plan.config)), group = new Group(), timber = mats.timber.color.getHex();
  group.name = plan.config.kind; let triangles = 0, meshes = 0, disposed = false;
  for (const [part, finishes] of Object.entries(geometries)) {
    const g = new Group(); g.name = part; group.add(g);
    for (const [key, geometry] of Object.entries(finishes)) { const m = new Mesh(geometry, mats[key]); m.name = `${part}-${key}`; m.castShadow = key !== 'glass'; m.receiveShadow = true; g.add(m); triangles += geometry.index.count / 3; meshes++; }
  }
  return {
    group, plan, bounds: new Box3().setFromObject(group), mode: 'preview', exportable: false, issues: [],
    stats: { sourceMeshes: meshes, meshes, triangles, materials: new Set(Object.values(geometries).flatMap(Object.keys)).size, resurfacedMeshes: 0 },
    setTimberColor(hex = null) {
      if (disposed) throw Error('This house has been disposed.');
      if (hex !== null && (typeof hex !== 'string' || !/^#[a-f0-9]{6}$/i.test(hex))) throw TypeError('Expected a six-digit hex timber color or null.');
      mats.timber.color.set(hex ?? timber);
    },
    dispose() { if (disposed) return; disposed = true; group.traverse(o => o.geometry?.dispose()); if (!materials) mats.dispose(); group.removeFromParent(); }
  };
}
