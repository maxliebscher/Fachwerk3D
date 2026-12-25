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
    buildWall(bag, frame, { bag, frame, shift, len, y0, y1, rnd, bay: p.bay, rails: p.rails, ledges: p.ledges.filter(l => l.side === side).map(l => l.y), braces: extra.braces, timber: p.timber, detail, fill: s === 'plaster' ? 'infill' : s, clad: s === 'boards' ? 'boards' : s === 'stone' || extra.braces === 'plain' ? 'plain' : 'timber', openings: p.openings.filter(o => o.side === side && o.storey === storey), ...extra });
  };
  p.storeys.forEach((s, i) => {
    for (const side of SIDES) wall(side, i, y, y + s.height, s.grow, { wall: s.clad[side] ?? p.clad?.[side] ?? s.wall, braces: s.braces });
    if (bag.full) joists(bag, L + s.grow, W + s.grow, y + s.height, p.bay);
    if (s.jetty) { const g = s.grow; bag.face('timber', [[-L - g, y, -W - g], [L + g, y, -W - g], [L + g, y, W + g], [-L - g, y, W + g]], [[0, 0], [p.length, 0], [p.length, p.width], [0, p.width]], .6); }
    y += s.height;
  });
  const hw = W + last, rise = hw * tan * (p.pent ? 2 : 1), hipY = y + .16 + rise * (1 - p.hip) - .05;
  for (const [side, clad] of [['right', p.gables[0]], ['left', p.gables[1]]]) {
    const top = p.hip ? hipY : y + rise + .05, both = [[-tan, 1, y + .05], [tan, 1, y + .05 + 2 * hw * tan]], lim = p.pent ? [both[side === 'right' ? 0 : 1]] : both; if (p.hip) lim.push([0, 1, hipY]);
    wall(side, 'gable', y, top, last, { wall: clad, braces: 'none', gable: true, limits: lim, centrePost: true, rails: Math.max(1, Math.round((top - y) / 1.35) - 1) });
  }
  if (p.pent) wall('back', 'gable', y, y + rise + .05, last, { wall: p.clad.back ?? p.gables[0], braces: 'none', gable: true, rails: Math.max(1, Math.round(rise / 1.35) - 1) });   // the high wall below the upper edge
  buildRoof(bag, { length: p.length + 2 * last, width: 2 * hw, base: y + .16, pitch: p.pitch, eaves: p.eaves, verge: p.verge, hip: p.hip, pent: p.pent, sag: p.sag, course: .33, lap: .035, detail, rnd });
  for (const c of p.canopies) { const long = c.side === 'front' || c.side === 'back'; buildCanopy(bag, frameFor(c.side, L, W), { ...c, u: (long ? L : W) + c.at }, rnd); }
  bag.use('turret'); if (p.turret) buildTurret(bag, { ...p.turret, base: y + .16 + rise - p.sag * .6, slope: tan }, rnd);
  bag.use('chimney');
  for (const c of p.chimneys) { const z = c.offset ?? 0, r = .27, foot = bag.full ? 0 : y + (p.pent ? (hw - z) * tan : rise - Math.abs(z) * tan) - .8, top = y + .16 + rise + (c.height ?? .9); bag.box('brick', [c.at - r, foot, z - r], [c.at + r, top, z + r], .9); bag.box('brick', [c.at - r - .05, top, z - r - .05], [c.at + r + .05, top + .14, z + r + .05], .8); bag.box('dark', [c.at - r + .1, top + .14, z - r + .1], [c.at + r - .1, top + .145, z + r - .1]); }
  bag.use('plinth');
  for (const o of p.openings) if (o.kind === 'door' && o.storey === 0 && p.plinth > .12 && o.sill < .05) steps(bag, frameFor(o.side, L, W), (o.side === 'front' || o.side === 'back' ? L : W) + o.at, o.width, p.plinth);
  for (const o of p.openings) if (o.kind === 'gate' && o.storey === 0 && p.plinth > .05) ramp(bag, frameFor(o.side, L, W), (o.side === 'front' || o.side === 'back' ? L : W) + o.at, o.width / 2 + .3, p.plinth);
  bag.use('hall'); if (p.openings.some(o => o.kind === 'gate' && o.open)) hall(bag, L - .14, W - .14, p.plinth, y);
  return { plan, geometries: bag.geometries() };
}

/** Rubble base. Courses count down from the top and run on around the corners, so no stone is cut at an edge. */
function plinth(bag, x, z, y0, y1) {
  const around = 4 * (x + z), k = Math.max(1, Math.round(around / 1.9)) * 1.9 / around, c = [[-x, z], [x, z], [x, -z], [-x, -z]]; let run = 0;
  c.forEach((a, i) => { const b = c[(i + 1) % 4], u0 = run * k, u1 = (run += Math.hypot(b[0] - a[0], b[1] - a[1])) * k; bag.face('stone', [[a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]]], [[u0, y0 - y1], [u1, y0 - y1], [u1, 0], [u0, 0]], .92); });
  bag.face('stone', [[-x, y1, z], [x, y1, z], [x, y1, -z], [-x, y1, -z]], [[-x, -z], [x, -z], [x, z], [-x, z]], .92);
}

/** Each step is one dressed slab, a little worn from its neighbour. */
function steps(bag, frame, u, width, height) {
  const n = Math.max(1, Math.round(height / .19)), r = height / n;
  for (let i = 0; i < n; i++) { const a = frame(u - width / 2 - .15, 0, .02), b = frame(u + width / 2 + .15, 0, (n - i) * .3 + .05); bag.box('slab', [Math.min(a[0], b[0]), i * r - .5, Math.min(a[2], b[2])], [Math.max(a[0], b[0]), (i + 1) * r - (i === n - 1 ? .02 : 0), Math.max(a[2], b[2])], [1.06, .94, 1][i % 3]); }
}

/** Earth ramp up to a gate, wide enough for a cart. */
function ramp(bag, frame, u, half, height) {
  const run = Math.max(1.6, height * 5), q = (du, v, o) => frame(u + du, v, o), a = q(-half, height - .02, .02), b = q(half, height - .02, .02), c = q(half + .4, -.12, run), d = q(-half - .4, -.12, run), e = q(-half - .5, -.4, .02), f = q(half + .5, -.4, .02);
  bag.face('earth', [d, c, b, a], [[0, 0], [2 * half, 0], [2 * half, run], [0, run]], .95); bag.face('earth', [d, a, e], [[0, 0], [run, .5], [run, 0]], .85); bag.face('earth', [c, f, b], [[0, 0], [run, 0], [run, .5]], .85);
}

/** Dim inner shell behind an open gate: boarded walls, earth floor and a few posts. */
function hall(bag, x, z, y0, y1) {
  const w = (a, b) => bag.face('boards', [[...a.slice(0, 1), y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]]], [[0, 0], [0, 4], [3, 4], [3, 0]], .38);
  w([x, z], [-x, z]); w([-x, z], [-x, -z]); w([-x, -z], [x, -z]); w([x, -z], [x, z]);
  bag.face('boards', [[-x, y1, -z], [x, y1, -z], [x, y1, z], [-x, y1, z]], [[-x, -z], [x, -z], [x, z], [-x, z]], .3);
  bag.face('earth', [[-x, y0 + .02, z], [x, y0 + .02, z], [x, y0 + .02, -z], [-x, y0 + .02, -z]], [[-x, z], [x, z], [x, -z], [-x, -z]], .7);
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
