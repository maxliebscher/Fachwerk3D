// Light path for farm buildings. It looks right from three metres away and makes no claim about joinery:
// timbers meet at their axes, there are no joints, and only an open gate shows an interior.
import { Box3, Group, Mesh } from 'three';
import { createBag, random } from './bag.js';
import { buildWall } from './wall.js';
import { buildRoof } from './roof.js';
import { buildTurret } from './turret.js';
import { createRuralMaterials } from './finish.js';
import { ruralPresets } from './presets.js';

export { createRuralMaterials };
export const ruralKinds = Object.keys(ruralPresets);

const SIDES = ['front', 'right', 'back', 'left'];
const PATTERNS = ['none', 'long', 'man', 'cross'], CLADS = ['timber', 'boards', 'stone', 'plaster'], FILLS = ['infill', 'brick'], KINDS = ['window', 'door', 'gate', 'hatch'], DETAILS = ['near', 'mid', 'far'];
const LIMITS = { length: [2, 32], width: [2, 18], pitch: [15, 65], bay: [.8, 3], rails: [0, 3], timber: [.12, .32], eaves: [0, 1.2], verge: [0, .8], hip: [0, .7], sag: [0, .3], plinth: [0, 1.6], foundation: [0, 6] };

/** Merges a preset with your values and rejects anything the generator cannot draw cleanly. */
export function planRural(kind, options = {}) {
  const preset = ruralPresets[kind]; if (!preset) throw new RangeError(`Unknown kind "${kind}". Use ${ruralKinds.join(', ')}.`);
  const p = { ...structuredClone(preset), ...structuredClone(options), kind };
  for (const [k, [a, b]] of Object.entries(LIMITS)) if (!(p[k] >= a && p[k] <= b)) throw new RangeError(`${k} must be between ${a} and ${b}.`);
  const pick = (v, list, name) => { if (!list.includes(v)) throw new RangeError(`${name} must be one of ${list.join(', ')}.`); };
  pick(p.fill, FILLS, 'fill'); pick(p.detail, DETAILS, 'detail');
  if (!Array.isArray(p.storeys) || !p.storeys.length || p.storeys.length > 3) throw new RangeError('storeys needs one to three entries.');
  let grow = 0;
  p.storeys = p.storeys.map((s, i) => { const q = { height: 2.5, jetty: 0, wall: 'timber', braces: p.braces, ...s }; if (!(q.height >= 1.8 && q.height <= 6)) throw new RangeError(`storeys[${i}].height must be between 1.8 and 6.`); if (!(q.jetty >= 0 && q.jetty <= .4)) throw new RangeError(`storeys[${i}].jetty must be between 0 and 0.4.`); pick(q.wall, CLADS, `storeys[${i}].wall`); pick(q.braces, PATTERNS, `storeys[${i}].braces`); grow += q.jetty; q.grow = grow; return q; });
  const tan = Math.tan(p.pitch * Math.PI / 180), halfTop = p.width / 2 + grow;
  p.openings = p.openings.map((o, i) => {
    const q = { side: 'front', storey: 0, at: 0, width: .8, height: 1.1, sill: .95, kind: 'window', ...o }, name = `openings[${i}]`; pick(q.side, SIDES, `${name}.side`); pick(q.kind, KINDS, `${name}.kind`);
    const gable = q.storey === 'gable'; if (!gable && !p.storeys[q.storey]) throw new RangeError(`${name}.storey does not exist.`);
    if (gable && (q.side === 'front' || q.side === 'back')) throw new RangeError(`${name} needs a gable side.`);
    const span = (q.side === 'front' || q.side === 'back' ? p.length : p.width) / 2 + (gable ? grow : p.storeys[q.storey].grow), edge = Math.abs(q.at) + q.width / 2;
    const room = gable ? (halfTop - edge) * tan : p.storeys[q.storey].height;
    if (edge > span - p.timber || q.sill < 0 || q.sill + q.height > room - .1) throw new RangeError(`${name} does not fit inside its wall.`);
    return q;
  });
  p.openings.forEach((a, i) => p.openings.forEach((b, j) => { if (j > i && a.side === b.side && a.storey === b.storey && Math.abs(a.at - b.at) < (a.width + b.width) / 2 && a.sill < b.sill + b.height && b.sill < a.sill + a.height) throw new RangeError(`openings[${i}] and openings[${j}] overlap.`); }));
  if (p.turret) {
    p.turret = { at: 0, size: 1.7, height: 2.2, spire: 3.6, clad: 'slate', ...p.turret }; const t = p.turret; pick(t.clad, ['slate', 'boards'], 'turret.clad');
    if (!(t.size >= 1 && t.size <= 3.5 && t.height >= 1 && t.height <= 5 && t.spire >= 1 && t.spire <= 9) || Math.abs(t.at) + t.size / 2 > p.length / 2) throw new RangeError('turret does not fit on the ridge.');
  }
  p.eavesHeight = p.plinth + p.storeys.reduce((s, q) => s + q.height, 0); p.ridgeHeight = p.eavesHeight + .16 + halfTop * tan;
  return p;
}

/** Plain geometry per finish, for hosts that merge or instance buildings themselves. */
export function createRuralGeometry(kind, options) {
  const p = kind?.storeys ? kind : planRural(kind, options), bag = createBag(), rnd = random(p.seed);
  const frameFor = (side, hx, hz) => ({ front: (u, v, o) => [u - hx, v, hz + o], back: (u, v, o) => [hx - u, v, -hz - o], right: (u, v, o) => [hx + o, v, hz - u], left: (u, v, o) => [-hx - o, v, u - hz] })[side];
  const L = p.length / 2, W = p.width / 2, last = p.storeys.at(-1).grow, tan = Math.tan(p.pitch * Math.PI / 180);
  bag.box('stone', [-L - .05, -p.foundation, -W - .05], [L + .05, p.plinth, W + .05], .92);
  let y = p.plinth;
  const wall = (side, storey, y0, y1, grow, extra) => {
    const hx = L + grow, hz = W + grow, len = 2 * (side === 'front' || side === 'back' ? hx : hz), frame = frameFor(side, hx, hz), s = extra.wall;
    buildWall(bag, frame, { bag, frame, len, y0, y1, rnd, bay: p.bay, rails: p.rails, braces: extra.braces, timber: p.timber, detail: p.detail, fill: s === 'stone' ? 'stone' : s === 'plaster' ? 'infill' : p.fill, clad: s === 'boards' ? 'boards' : s === 'timber' ? 'timber' : 'plain', openings: p.openings.filter(o => o.side === side && o.storey === storey), ...extra });
  };
  p.storeys.forEach((s, i) => {
    for (const side of SIDES) wall(side, i, y, y + s.height, s.grow, { wall: p.clad?.[side] ?? s.wall, braces: s.braces });
    if (s.jetty) { const g = s.grow; bag.face('timber', [[-L - g, y, -W - g], [L + g, y, -W - g], [L + g, y, W + g], [-L - g, y, W + g]], [[0, 0], [p.length, 0], [p.length, p.width], [0, p.width]], .6); }
    y += s.height;
  });
  const hw = W + last, rise = hw * tan, hipY = y + .16 + rise * (1 - p.hip) - .05;
  for (const [side, clad] of [['right', p.gables?.right], ['left', p.gables?.left]]) {
    const top = p.hip ? hipY : y + rise + .05, lim = [[-tan, 1, y + .05], [tan, 1, y + .05 + 2 * hw * tan]]; if (p.hip) lim.push([0, 1, hipY]);
    wall(side, 'gable', y, top, last, { wall: clad ?? 'timber', braces: 'none', gable: true, limits: lim, centrePost: true, rails: Math.max(1, Math.round((top - y) / 1.35) - 1) });
  }
  buildRoof(bag, { length: p.length + 2 * last, width: 2 * hw, base: y + .16, pitch: p.pitch * Math.PI / 180, eaves: p.eaves, verge: p.verge, hip: p.hip, sag: p.sag, course: .33, lap: .035, detail: p.detail, rnd });
  if (p.turret) buildTurret(bag, { ...p.turret, base: y + .16 + rise - p.sag * .6, slope: tan }, rnd);
  for (const c of p.chimneys) { const z = c.offset ?? 0, r = .27, foot = y + rise - Math.abs(z) * tan - .8, top = y + .16 + rise + (c.height ?? .9); bag.box('brick', [c.at - r, foot, z - r], [c.at + r, top, z + r], .9); bag.box('brick', [c.at - r - .05, top, z - r - .05], [c.at + r + .05, top + .14, z + r + .05], .8); bag.box('dark', [c.at - r + .1, top + .14, z - r + .1], [c.at + r - .1, top + .145, z + r - .1]); }
  for (const o of p.openings) if (o.kind === 'door' && o.storey === 0 && p.plinth > .12 && o.sill < .05) steps(bag, frameFor(o.side, L, W), (o.side === 'front' || o.side === 'back' ? L : W) + o.at, o.width, p.plinth);
  for (const o of p.openings) if (o.kind === 'gate' && o.storey === 0 && p.plinth > .05) ramp(bag, frameFor(o.side, L, W), (o.side === 'front' || o.side === 'back' ? L : W) + o.at, o.width / 2 + .3, p.plinth);
  if (p.openings.some(o => o.kind === 'gate' && o.open)) hall(bag, L - .14, W - .14, p.plinth, y);
  return { plan: p, geometries: bag.geometries() };
}

function steps(bag, frame, u, width, height) {
  const n = Math.max(1, Math.round(height / .19)), r = height / n;
  for (let i = 0; i < n; i++) { const a = frame(u - width / 2 - .15, 0, .02), b = frame(u + width / 2 + .15, 0, (n - i) * .3 + .05); bag.box('stone', [Math.min(a[0], b[0]), i * r - .5, Math.min(a[2], b[2])], [Math.max(a[0], b[0]), (i + 1) * r - (i === n - 1 ? .02 : 0), Math.max(a[2], b[2])], 1.05); }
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

/** A ready Three.js group. Pass shared `materials` when you build more than one. */
export function createRural(kind, options = {}, { materials } = {}) {
  const { plan, geometries } = createRuralGeometry(kind, options), own = materials ? null : createRuralMaterials(plan.colors), mats = materials ?? own, group = new Group();
  group.name = `rural-${plan.kind}`; let triangles = 0;
  for (const [key, g] of Object.entries(geometries)) { const m = new Mesh(g, mats[key]); m.name = key; m.castShadow = key !== 'glass'; m.receiveShadow = true; group.add(m); triangles += g.index.count / 3; }
  return { group, plan, bounds: new Box3().setFromObject(group), stats: { meshes: group.children.length, triangles }, dispose() { for (const m of group.children) m.geometry.dispose(); own?.dispose(); group.removeFromParent(); } };
}
