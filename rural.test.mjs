import assert from 'node:assert/strict';
import test from 'node:test';
import { buildHouse, createHouseConfig, planHouse } from 'fachwerk3d';
import { createFarmGeometry, farmKinds } from 'fachwerk3d/rural';

const BUDGET = 26000, each = (geometries, fn) => { for (const [part, g] of Object.entries(geometries)) for (const [key, geometry] of Object.entries(g)) fn(part, key, geometry); };

for (const kind of farmKinds) test(`${kind} builds closed, finite and within budget`, () => {
  const { plan, geometries } = createFarmGeometry({ kind, seed: 7 }), p = plan.farm;
  let triangles = 0;
  each(geometries, (part, key, g) => { for (const name of ['position', 'normal', 'uv', 'color']) assert.ok(g.attributes[name].array.every(Number.isFinite), `${part}/${key}.${name}`); triangles += g.index.count / 3; });
  assert.ok(triangles < BUDGET, `${triangles} triangles`);
  assert.ok(geometries.infill.infill.attributes.edge.array.every(Number.isFinite) && geometries.infill.infill.attributes.edge.array.some(v => v > .99), 'plaster knows its timbers');
  const g = geometries.roof.roof, q = g.attributes.position, n = g.attributes.normal; let area = 0, high = -Infinity;
  for (let i = 0; i < q.count; i++) high = Math.max(high, q.getY(i));
  assert.ok(Math.abs(high - p.ridgeHeight) < .25 + p.sag, 'roof reaches its ridge');
  for (let i = 0; i < g.index.count; i += 3) { const [a, b, c] = [0, 1, 2].map(k => g.index.array[i + k]); if (n.getY(a) > .1) area += Math.abs((q.getX(b) - q.getX(a)) * (q.getZ(c) - q.getZ(a)) - (q.getX(c) - q.getX(a)) * (q.getZ(b) - q.getZ(a))) / 2; }
  assert.ok(area > p.length * p.width, 'roof covers the footprint');
  assert.deepEqual(createFarmGeometry({ kind, seed: 7 }).geometries.frame.timber.attributes.position.array, geometries.frame.timber.attributes.position.array);
});

test('farm kinds share the house entry points and come apart in parts', () => {
  const config = createHouseConfig({ kind: 'barn', timberPreset: 'red', length: 11, fullFrame: true, unknown: 1 });
  assert.equal(config.length, 11); assert.ok(!('unknown' in config));
  assert.deepEqual(createHouseConfig(config), config);
  assert.equal(planHouse(config).dimensions.width, 11);
  const barn = buildHouse(config), parts = barn.group.children.map(g => g.name);
  for (const part of ['roof', 'laths', 'rafters', 'frame', 'infill', 'openings', 'plinth']) assert.ok(parts.includes(part), part);
  assert.equal(barn.mode, 'preview'); barn.setTimberColor('#893a2c'); barn.setTimberColor(null); barn.dispose(); barn.dispose();
  assert.ok(!('kind' in createHouseConfig()));
});

test('arched openings and a turret without a cross', () => {
  const make = more => createFarmGeometry({ kind: 'church', ...more }).geometries, count = g => { let n = 0; for (const part of Object.values(g)) for (const q of Object.values(part)) { assert.ok(q.attributes.position.array.every(Number.isFinite)); n += q.index.count; } return n; };
  const openings = shape => ({ openings: [{ kind: 'window', at: 0, width: .7, height: 1.4, sill: 1, ...(shape && { shape }) }] });
  assert.ok(count(make(openings('arch'))) > count(make(openings())));
  assert.throws(() => planHouse({ kind: 'church', ...openings('star') }), RangeError);
  const turret = { size: 1.8, height: 2, spire: 3 }; assert.ok(count(make({ turret: { ...turret, cross: false } })) < count(make({ turret })));
});

test('rafters sink with a sagging roof', () => {
  const top = sag => { const q = createFarmGeometry({ kind: 'barn', sag, fullFrame: true }).geometries.rafters.timber.attributes.position; let mid = -Infinity, end = -Infinity; for (let i = 0; i < q.count; i++) { const x = Math.abs(q.getX(i)); if (x < 1.2) mid = Math.max(mid, q.getY(i)); if (x > 6) end = Math.max(end, q.getY(i)); } return end - mid; };
  assert.ok(top(.2) - top(0) > .12);
});

test('ledges run across boarded walls only', () => {
  const count = more => createFarmGeometry({ kind: 'barn', ...more }).geometries.infill.boards?.index.count ?? 0, ledges = [{ side: 'right', y: 2 }];
  assert.ok(count({ clad: { right: 'boards' }, ledges }) > count({ clad: { right: 'boards' } })); assert.equal(count({ clad: { right: 'plaster' }, ledges }), count({ clad: { right: 'plaster' } }));
  assert.throws(() => planHouse({ kind: 'barn', ledges: [{ side: 'top', y: 2 }] }), RangeError);
});

test('a cross fills the panel below a window', () => {
  const make = more => createFarmGeometry({ kind: 'church', openings: [{ kind: 'window', at: 0, width: .9, height: 1.4, sill: 1.2, ...more }] }).geometries.frame.timber;
  assert.ok(make({ parapet: 'cross' }).index.count > make().index.count); assert.ok(make({ parapet: 'cross' }).attributes.position.array.every(Number.isFinite));
  assert.throws(() => planHouse({ kind: 'church', openings: [{ kind: 'window', at: 0, parapet: 'star' }] }), RangeError);
});

test('a pent roof falls to the front and closes over the high wall', () => {
  const { plan, geometries } = createFarmGeometry({ kind: 'shed', width: 2.6, fullFrame: true, gables: [{ shape: 'pult', pitch: '1' }], openings: [], floors: [{ height: '2.2', clad: { right: 'boards' } }] }), p = plan.farm, q = geometries.roof.roof.attributes.position;
  let front = Infinity, back = -Infinity, deep = Infinity; for (let i = 0; i < q.count; i++) { if (q.getZ(i) > 1.4) front = Math.min(front, q.getY(i)); if (q.getZ(i) < -1.3) back = Math.max(back, q.getY(i)); deep = Math.min(deep, q.getZ(i)); }
  assert.ok(front < p.eavesHeight + .1 && back > p.ridgeHeight - .1 && deep < -p.width / 2); assert.ok(geometries.laths.boards.index.count && geometries.infill.boards);
  each(geometries, (part, key, g) => assert.ok(g.attributes.position.array.every(Number.isFinite), `${part}/${key}`));
  assert.throws(() => planHouse({ kind: 'church', gables: [{ shape: 'pult' }] }), RangeError);
});

test('openings must fit their wall and presets stay untouched', () => {
  const plan = more => planHouse({ kind: 'farmhouse', ...more });
  assert.throws(() => plan({ openings: [{ kind: 'window', at: 9 }] }), /does not fit/);
  assert.throws(() => plan({ openings: [{ at: 0 }, { at: .3 }] }), /overlap/);
  assert.throws(() => plan({ gables: [{ pitch: 9 }] }), RangeError);
  assert.throws(() => planHouse({ kind: 'castle' }), RangeError);
  plan().config.openings.length = 0; assert.ok(plan().config.openings.length);
});

test('measured frames, joist heads and modelled tiles', () => {
  const base = { kind: 'farmhouse', seed: 3, openings: [], floors: [{ height: '2.2' }, { height: '2.1', joists: .18 }] }, make = more => createFarmGeometry({ ...base, ...more }).geometries, tris = g => g.index.count / 3;
  const near = (g, u) => { const q = g.frame.timber.attributes.position; for (let i = 0; i < q.count; i++) if (q.getZ(i) > 4.2 && q.getY(i) > .7 && q.getY(i) < 2 && Math.abs(q.getX(i) - u) < .14) return true; return false; };
  const framed = make({ frames: [{ side: 'front', storey: 0, posts: [-1.3, 2.7], rails: [], braces: [] }], crook: 1 }); assert.ok(near(framed, -1.3) && near(framed, 2.7) && !near(framed, .7));
  const tiled = make({ tiles: 'modelled' }); each(tiled, (part, key, g) => assert.ok(g.attributes.position.array.every(Number.isFinite) && g.attributes.normal.array.every(Number.isFinite), `${part}/${key}`));
  assert.ok(tiled.roof.tile && tris(tiled.roof.tile) < 150000);
  assert.throws(() => planHouse({ ...base, frames: [{ side: 'front', posts: [20] }] }), RangeError); assert.throws(() => planHouse({ ...base, frames: [{ side: 'front', rails: ['a'] }] }), TypeError);
});

test('an open gate shows the threshing floor, a closed one costs nothing', () => {
  const hall = open => createFarmGeometry({ kind: 'barn', openings: [{ kind: 'gate', at: -.8, width: 3.5, height: 3.4, sill: 0, open }] }).geometries.hall;
  assert.ok(hall(.6).hay.index.count && hall(.6).timber); assert.ok(!hall(0)); assert.ok(!hall([0, 0])); assert.ok(hall([0, .9]).hay.index.count); assert.throws(() => hall([0]), RangeError);
});

test('steps may run along the wall instead of into the yard', () => {
  const box = steps => { const g = createFarmGeometry({ kind: 'farmhouse', sockelH: '60', openings: [{ kind: 'door', at: 1, width: 1.1, height: 2, sill: 0, ...(steps && { steps }) }] }).geometries, q = Object.values(g).flatMap(p => p.slab ? [p.slab.attributes.position] : []); let z = -9, x0 = 99, x1 = -99; for (const p of q) for (let i = 0; i < p.count; i++) { z = Math.max(z, p.getZ(i)); x0 = Math.min(x0, p.getX(i)); x1 = Math.max(x1, p.getX(i)); } return { z, x0, x1 }; };
  const front = box(), left = box('left'), right = box('right'); assert.ok(front.z - left.z > .4 && left.x0 < front.x0 - .4 && right.x1 > front.x1 + .4);
  assert.throws(() => planHouse({ kind: 'farmhouse', openings: [{ kind: 'door', at: 1, width: 1.1, height: 2, sill: 0, steps: 'up' }] }), RangeError);
});

test('braces are cut along the timbers they meet', () => {
  const lowest = style => { const g = createFarmGeometry({ kind: 'farmhouse', sockelH: '40', openings: [], crook: 0, floors: [{ height: '2.3', style }] }).geometries.frame.timber; return { tris: g.index.count, y: g.attributes.position }; };
  const plain = lowest('skelett'); for (const style of ['hessenmann', 'k_streben']) { const g = lowest(style); assert.ok(g.tris > plain.tris); let a = 9, b = 9; for (let i = 0; i < g.y.count; i++) a = Math.min(a, g.y.getY(i)); for (let i = 0; i < plain.y.count; i++) b = Math.min(b, plain.y.getY(i)); assert.ok(Math.abs(a - b) < .02, 'no brace hangs below the sill'); }
});
