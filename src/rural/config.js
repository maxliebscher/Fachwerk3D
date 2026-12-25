// Farm buildings use the house configuration: floors, gables, plinth, timber and plaster settings keep their
// names and units. Footprint and openings are in metres because these buildings follow measured plans.
import { M_PER_VPX, TIMBER_PRESETS, normalizeConfig } from '../core/params.js';
import { farmPresets } from './presets.js';

export const farmKinds = Object.keys(farmPresets);
const FLOOR = 1.15, STYLES = { skelett: 'none', k_streben: 'long', hessenmann: 'man', andreaskreuz: 'cross', leer: 'plain' };
const WALLS = ['plaster', 'brick', 'stone', 'boards'], SHAPES = ['sattel', 'krueppel', 'pult'];
const SIDES = ['front', 'right', 'back', 'left'], OPENINGS = ['window', 'door', 'gate', 'hatch'];
const LIMITS = { length: [2, 32], width: [2, 18], bay: [.7, 3], rails: [0, 3], thick: [6, 18], sockelH: [0, 140], foundation: [0, 6], roofOverhang: [0, 105], verge: [0, .8], hip: [.05, .7], sag: [0, .3], crook: [0, 1], seed: [0, 4294967295] };
const COLOURS = ['customTimberColor', 'plasterColor', 'stoneColor', 'brickColor', 'boardColor', 'winShutterColor', 'frameColor'];

const isRecord = v => v !== null && typeof v === 'object' && [Object.prototype, null].includes(Object.getPrototypeOf(v));
const within = (v, [a, b], name) => { const n = Number(v); if (!['string', 'number'].includes(typeof v) || String(v).trim() === '' || !Number.isFinite(n)) throw new TypeError(`${name} must be a finite number or numeric string.`); if (n < a || n > b) throw new RangeError(`${name} must be between ${a} and ${b}.`); return n; };
const pick = (v, list, name) => { if (!list.includes(v)) throw new RangeError(`${name} must be one of ${list.join(', ')}.`); };

/** Keeps the fields of a farm building, fills them from the preset and drops everything else. */
export function createFarmConfig(input) {
  if (!isRecord(input)) throw new TypeError('config must be a plain object.');
  const { kind } = input, preset = farmPresets[kind];
  if (!preset) throw new RangeError(`Unknown kind "${kind}". Use house, ${farmKinds.join(', ')}.`);
  const house = normalizeConfig({}), out = { kind };
  const base = { ledges: [], frames: [], tiles: 'courses', crook: 0, ...structuredClone(preset), timberPreset: house.timberPreset, customTimberColor: TIMBER_PRESETS.default, plasterColor: house.plasterColor, stoneColor: house.stoneColor, brickColor: '#a5563d', boardColor: '#8a7862', winShutterColor: '#59664f', frameColor: '#e8e4d8', three: { roofTileColor: house.three.roofTileColor } };
  for (const [key, sample] of Object.entries(base)) {
    const v = input[key]; if (v === undefined) { out[key] = sample; continue; }
    if (Array.isArray(sample)) { if (!Array.isArray(v) || !v.every(isRecord)) throw new TypeError(`config.${key} must be an array of objects.`); out[key] = structuredClone(v); }
    else if (isRecord(sample)) { if (!isRecord(v)) throw new TypeError(`config.${key} must be a plain object.`); out[key] = { ...sample, ...structuredClone(v) }; }
    else if (key === 'turret') { if (v !== null && !isRecord(v)) throw new TypeError('config.turret must be a plain object or null.'); out[key] = structuredClone(v); }
    else if (typeof sample === 'boolean' && typeof v !== 'boolean') throw new TypeError(`config.${key} must be a boolean.`);
    else out[key] = v;
  }
  out.three = { roofTileColor: out.three.roofTileColor };
  for (const [key, range] of Object.entries(LIMITS)) out[key] = within(out[key], range, key);
  for (const key of COLOURS) if (!/^#[a-f0-9]{6}$/i.test(out[key])) throw new TypeError(`${key} must be a six-digit hex color.`);
  if (out.timberPreset !== 'custom') pick(out.timberPreset, Object.keys(TIMBER_PRESETS), 'timberPreset');
  if (!out.floors.length || out.floors.length > 3) throw new RangeError('floors needs one to three entries.');
  out.floors = out.floors.map((f, i) => { const q = { style: 'skelett', material: 'plaster', height: '2.1', overhang: '0', ...f }; pick(q.style, Object.keys(STYLES), `floors[${i}].style`); pick(q.material, WALLS, `floors[${i}].material`); within(q.height, [1.5, 5.3], `floors[${i}].height`); within(q.overhang, [0, 35], `floors[${i}].overhang`); if (q.joists !== undefined) within(q.joists, [0, .35], `floors[${i}].joists`); for (const [side, mat] of Object.entries(q.clad ?? {})) { pick(side, SIDES, `floors[${i}].clad side`); pick(mat, WALLS, `floors[${i}].clad.${side}`); } return q; });
  pick(out.tiles, ['courses', 'modelled'], 'tiles');
  out.gables = [0, 1].map(i => { const q = { shape: 'sattel', mat: 'plaster', pitch: '1.2', ...(out.gables[Math.min(i, out.gables.length - 1)] ?? {}) }; pick(q.shape, SHAPES, `gables[${i}].shape`); pick(q.mat, WALLS, `gables[${i}].mat`); within(q.pitch, [.27, 2.1], `gables[${i}].pitch`); if (q.joists !== undefined) within(q.joists, [0, .35], `gables[${i}].joists`); return q; });
  if (out.gables[0].shape === 'pult' || out.gables[1].shape === 'pult') { out.gables[0].shape = out.gables[1].shape = 'pult'; if (out.turret) throw new RangeError('A pent roof carries no turret.'); }
  for (const [side, mat] of Object.entries(out.clad)) { pick(side, SIDES, 'clad side'); pick(mat, WALLS, `clad.${side}`); }
  return out;
}

/** Turns the configuration into metres and rejects openings that cannot be drawn cleanly. */
export function planFarm(input) {
  const c = createFarmConfig(input), tan = Number(c.gables[0].pitch), timber = c.thick * 1.5 * M_PER_VPX;
  const p = { kind: c.kind, seed: c.seed, length: c.length, width: c.width, bay: c.bay, rails: c.rails, timber, plinth: c.sockel ? c.sockelH * M_PER_VPX : 0, foundation: c.foundation, eaves: c.roofOverhang * M_PER_VPX, verge: c.verge, sag: c.sag, hip: c.gables[0].shape === 'krueppel' ? c.hip : 0, pent: c.gables[0].shape === 'pult', pitch: Math.atan(tan), clad: c.clad, gables: c.gables.map(g => g.mat), gableJoists: c.gables.map(g => Number(g.joists ?? 0)), crook: c.crook, tiles: c.tiles, chimneys: c.chimneys, fullFrame: c.fullFrame };
  let grow = 0;
  p.storeys = c.floors.map(f => { grow += Number(f.overhang) * M_PER_VPX; return { height: Number(f.height) * FLOOR, jetty: Number(f.overhang) * M_PER_VPX, grow, wall: f.material, clad: f.clad ?? {}, joists: Number(f.joists ?? 0), braces: STYLES[f.style] }; });
  const half = p.width / 2 + grow, spanOf = side => side === 'front' || side === 'back' ? p.length : p.width;
  p.openings = c.openings.map((o, i) => {
    const q = { side: 'front', storey: 0, at: 0, width: .8, height: 1.1, sill: .95, kind: 'window', ...o }, name = `openings[${i}]`; pick(q.side, SIDES, `${name}.side`); pick(q.kind, OPENINGS, `${name}.kind`); if (Array.isArray(q.open) && (q.kind !== 'gate' || q.open.length !== 2 || !q.open.every(v => v >= 0 && v <= 1))) throw new RangeError(`${name}.open takes two values from 0 to 1, for a gate only.`); if (q.steps !== undefined) pick(q.steps, ['front', 'left', 'right'], `${name}.steps`);
    for (const k of ['at', 'width', 'height', 'sill']) if (!Number.isFinite(q[k])) throw new TypeError(`${name}.${k} must be a finite number.`);
    if (q.shape !== undefined) pick(q.shape, ['diamond', 'arch'], `${name}.shape`);
    if (q.parapet !== undefined) pick(q.parapet, ['cross'], `${name}.parapet`);
    if (q.bars !== undefined) pick(q.bars, ['cross'], `${name}.bars`); if (q.finish !== undefined) pick(q.finish, ['trim', 'timber', 'metal', 'paint'], `${name}.finish`); if (q.casing !== undefined) within(q.casing, [0, .2], `${name}.casing`);
    const gable = q.storey === 'gable'; if (!gable && !p.storeys[q.storey]) throw new RangeError(`${name}.storey does not exist.`);
    if (gable && (q.side === 'front' || q.side === 'back')) throw new RangeError(`${name} needs a gable side.`);
    const span = spanOf(q.side) / 2 + (gable ? grow : p.storeys[q.storey].grow), edge = Math.abs(q.at) + q.width / 2, room = gable ? (p.pent ? half + (q.side === 'right' ? q.at : -q.at) - q.width / 2 : half - edge) * tan : p.storeys[q.storey].height;
    if (q.width < .2 || q.height < .2 || edge > span - timber || q.sill < 0 || q.sill + q.height > room - .1) throw new RangeError(`${name} does not fit inside its wall.`);
    return q;
  });
  p.openings.forEach((a, i) => p.openings.forEach((b, j) => { if (j > i && a.side === b.side && a.storey === b.storey && Math.abs(a.at - b.at) < (a.width + b.width) / 2 && a.sill < b.sill + b.height && b.sill < a.sill + a.height) throw new RangeError(`openings[${i}] and openings[${j}] overlap.`); }));
  p.canopies = c.canopies.map((o, i) => { const q = { side: 'front', at: 0, width: 3, depth: 1.1, y: 3, pitch: .62, ...o }; pick(q.side, SIDES, `canopies[${i}].side`); if (q.cover !== undefined) pick(q.cover, ['tiles', 'boards'], `canopies[${i}].cover`); if (!(q.width > .3 && q.depth > .2 && q.depth <= 3 && q.y > 1.5 && q.pitch >= .1 && q.pitch <= 2) || Math.abs(q.at) + q.width / 2 > spanOf(q.side) / 2 + .6) throw new RangeError(`canopies[${i}] does not fit its wall.`); return q; });
  p.frames = c.frames.map((o, i) => {
    const name = `frames[${i}]`, q = { side: 'front', storey: 0, posts: [], rails: [], braces: [], ...o }, all = v => Array.isArray(v) ? v.every(Number.isFinite) : Number.isFinite(v); pick(q.side, SIDES, `${name}.side`);
    if (q.storey !== 'gable' && !p.storeys[q.storey]) throw new RangeError(`${name}.storey does not exist.`);
    if (![q.posts, q.rails, q.braces].every(l => Array.isArray(l) && l.every(all)) || !q.braces.every(b => b.length === 4) || ![...q.posts, ...q.rails].every(v => !Array.isArray(v) || v.length === 3)) throw new TypeError(`${name} needs numbers in metres.`);
    const reach = spanOf(q.side) / 2 + (q.storey === 'gable' ? grow : p.storeys[q.storey].grow) + .01; if ([...q.posts.map(v => Array.isArray(v) ? v[0] : v), ...q.braces.flatMap(b => [b[0], b[2]])].some(u => Math.abs(u) > reach)) throw new RangeError(`${name} does not fit its wall.`);
    if (q.below) { pick(q.below.wall, WALLS.slice(0, 3), `${name}.below.wall`); if (!Number.isFinite(q.below.v)) throw new TypeError(`${name}.below.v must be a finite number.`); }
    return q;
  });
  p.ledges = c.ledges.map((o, i) => { const q = { side: 'right', ...o }; pick(q.side, SIDES, `ledges[${i}].side`); if (!Number.isFinite(q.y)) throw new TypeError(`ledges[${i}].y must be a finite number.`); return q; });
  p.turret = c.turret && { at: 0, size: 1.7, height: 2.2, spire: 3.6, shape: 'square', material: 'slate', cross: true, ...c.turret };
  if (p.turret) { const t = p.turret; pick(t.material, ['slate', 'boards', 'plaster'], 'turret.material'); pick(t.shape, ['square', 'octagon'], 'turret.shape'); if (!(t.size >= 1 && t.size <= 3.5 && t.height >= 1 && t.height <= 5 && t.spire >= 1 && t.spire <= 9) || Math.abs(t.at) + t.size / 2 > p.length / 2) throw new RangeError('turret does not fit on the ridge.'); }
  p.eavesHeight = p.plinth + p.storeys.reduce((s, q) => s + q.height, 0); p.ridgeHeight = p.eavesHeight + .16 + half * tan * (p.pent ? 2 : 1);
  let y = p.plinth;
  const levels = p.storeys.map((s, floorIdx) => { const level = { floorIdx, wallY: y, floorY: y, width: p.length + 2 * s.grow, depth: p.width + 2 * s.grow }; y += s.height; return level; });
  const dimensions = { cols: Math.max(1, Math.round(p.length / p.bay)), depthBays: Math.max(1, Math.round(p.width / p.bay)), bayW: p.bay, timber, width: p.length, depth: p.width, sockelH: p.plinth, floors: p.storeys.map(s => ({ h: s.height, overhang: s.jetty, joistGap: 0 })) };
  return { config: c, dimensions, levels, changes: [], issues: [], farm: p };
}

/** Finish colours of a configuration, by material key. */
export const farmColours = c => ({ timber: c.timberPreset === 'custom' ? c.customTimberColor : TIMBER_PRESETS[c.timberPreset], infill: c.plasterColor, stone: c.stoneColor, brick: c.brickColor, boards: c.boardColor, roof: c.three.roofTileColor, paint: c.winShutterColor, trim: c.frameColor });
