import assert from 'node:assert/strict';
import test from 'node:test';
import { createRuralGeometry, planRural, ruralKinds } from 'fachwerk3d/rural';

const BUDGET = { near: 26000, mid: 24000, far: 16000 };

for (const kind of ruralKinds) test(`${kind} builds closed, finite and within budget`, () => {
  const { plan, geometries } = createRuralGeometry(kind, { seed: 7 });
  let triangles = 0, high = -Infinity;
  for (const [key, g] of Object.entries(geometries)) {
    for (const name of ['position', 'normal', 'uv', 'color']) assert.ok(g.attributes[name].array.every(Number.isFinite), `${key}.${name}`);
    triangles += g.index.count / 3; const p = g.attributes.position;
    if (key === 'roof') for (let i = 0; i < p.count; i++) high = Math.max(high, p.getY(i));
  }
  assert.ok(triangles < BUDGET.near, `${triangles} triangles`);
  assert.ok(Math.abs(high - plan.ridgeHeight) < .25 + plan.sag, 'roof reaches its ridge');
  // roof covers the plan: total projected area is at least the footprint
  const g = geometries.roof, p = g.attributes.position, n = g.attributes.normal; let area = 0;
  for (let i = 0; i < g.index.count; i += 3) { const [a, b, c] = [0, 1, 2].map(k => g.index.array[i + k]); if (n.getY(a) > .1) area += Math.abs((p.getX(b) - p.getX(a)) * (p.getZ(c) - p.getZ(a)) - (p.getX(c) - p.getX(a)) * (p.getZ(b) - p.getZ(a))) / 2; }
  assert.ok(area > plan.length * plan.width, 'roof covers the footprint');
  const again = createRuralGeometry(kind, { seed: 7 }).geometries;
  assert.deepEqual(again.timber?.attributes.position.array ?? [], geometries.timber?.attributes.position.array ?? []);
});

test('openings must fit their wall and presets stay untouched', () => {
  assert.throws(() => planRural('farmhouse', { openings: [{ kind: 'window', at: 9 }] }), /does not fit/);
  assert.throws(() => planRural('farmhouse', { openings: [{ at: 0 }, { at: .3 }] }), /overlap/);
  assert.throws(() => planRural('farmhouse', { pitch: 80 }), RangeError);
  assert.throws(() => planRural('castle'), RangeError);
  planRural('farmhouse').openings.length = 0; assert.ok(planRural('farmhouse').openings.length);
});
