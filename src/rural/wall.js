// One timber-framed wall field, drawn in wall coordinates: u to the right, v up, seen from outside.
import { cut } from './bag.js';

const PROUD = .028, DEPTH = .11;
/** Timber faces with u from here on show growth rings: the cut end of a beam. */
export const END = -1000;

/** `frame` maps (u, v, out) to local space. `limits` are half planes [a, b, c] that clip a gable field, `shift` starts the
 * surface pattern further along, so it runs on around the corners. */
export function createField(bag, frame, limits = [], shift = 0) {
  const clip = poly => limits.reduce((p, [a, b, c]) => p.length ? cut(p, a, b, c) : p, poly);
  const along = (u, v) => [u + shift, v];
  function plate(key, poly, out, tint, uvOf = along, edgeOf) {
    const p = clip(poly); if (p.length > 2) bag.face(key, p.map(([u, v]) => frame(u, v, out)), p.map(q => uvOf(...q)), tint, edgeOf && p.map(q => edgeOf(...q)));
  }
  function slab(key, poly, out, depth, tint, uvOf = along, { skip = '', ends = false } = {}) {
    const p = clip(poly); if (p.length < 3) return;
    bag.face(key, p.map(([u, v]) => frame(u, v, out)), p.map(q => uvOf(...q)), tint);
    if (bag.full) { const r = [...p].reverse(); bag.face(key, r.map(([u, v]) => frame(u, v, out - depth)), r.map(q => uvOf(...q)), tint * .9); }
    for (let i = 0; i < p.length; i++) {
      if (skip.includes(i)) continue;
      const a = p[i], b = p[(i + 1) % p.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l < 1e-4) continue;
      bag.face(key, [frame(...a, out - depth), frame(...b, out - depth), frame(...b, out), frame(...a, out)], ends && i % 2 ? [[END, 0], [END + l, 0], [END + l, depth], [END, depth]] : [[0, 0], [l, 0], [l, depth], [0, depth]], tint);
    }
  }
  function beam(u0, v0, u1, v1, w, tint = 1, out = PROUD, key = 'timber') {
    const l = Math.hypot(u1 - u0, v1 - v0); if (l < .02) return;
    const du = (u1 - u0) / l, dv = (v1 - v0) / l, h = w / 2, s = (u0 * 7.3 + v0 * 3.1) % 5;
    slab(key, [[u0 + dv * h, v0 - du * h], [u1 + dv * h, v1 - du * h], [u1 - dv * h, v1 + du * h], [u0 - dv * h, v0 + du * h]],
      out, DEPTH, tint, (u, v) => [(u - u0) * du + (v - v0) * dv + s, (v - v0) * du - (u - u0) * dv + s], { ends: key === 'timber' });
  }
  /** A beam that was never quite straight: four lengths follow a shallow bow, `bow` metres off the axis at its middle. */
  function bent(u0, v0, u1, v1, w, tint, out = PROUD, bow = 0) {
    const l = Math.hypot(u1 - u0, v1 - v0); if (Math.abs(bow) < .004 || l < .7) return beam(u0, v0, u1, v1, w, tint, out);
    const du = (u1 - u0) / l, dv = (v1 - v0) / l, s = (u0 * 7.3 + v0 * 3.1) % 5, n = 5, half = t => w / 2 * (1 + .1 * Math.sin(t * 5 + s * 9)), mid = t => { const b = bow * (Math.sin(Math.PI * t) + .3 * Math.sin(Math.PI * 2 * t + s)); return [u0 + (u1 - u0) * t - dv * b, v0 + (v1 - v0) * t + du * b]; };
    const uv = (u, v) => [(u - u0) * du + (v - v0) * dv + s, (v - v0) * du - (u - u0) * dv + s];
    for (let i = 0; i < n; i++) {
      const a = i / n, b = (i + 1) / n, p = mid(a), q = mid(b), h = half(a), k = half(b);
      slab('timber', [[p[0] + dv * h, p[1] - du * h], [q[0] + dv * k, q[1] - du * k], [q[0] - dv * k, q[1] + du * k], [p[0] - dv * h, p[1] + du * h]], out, DEPTH, tint, uv, { ends: true, skip: (i ? '3' : '') + (i < n - 1 ? '1' : '') });
    }
  }
  /** A brace runs on past both ends and is cut off along the timbers it meets, `planes` being half planes a * u + b * v <= c in the wall. */
  function brace(u0, v0, u1, v1, w, tint, out, planes) {
    const l = Math.hypot(u1 - u0, v1 - v0); if (l < .02) return;
    const du = (u1 - u0) / l, dv = (v1 - v0) / l, h = w / 2, x = w * 1.4, s = (u0 * 7.3 + v0 * 3.1) % 5, a = [u0 - du * x, v0 - dv * x], b = [u1 + du * x, v1 + dv * x];
    const p = planes.reduce((q, [i, j, k]) => q.length ? cut(q, i, j, k) : q, [[a[0] + dv * h, a[1] - du * h], [b[0] + dv * h, b[1] - du * h], [b[0] - dv * h, b[1] + du * h], [a[0] - dv * h, a[1] + du * h]]);
    slab('timber', p, out, DEPTH, tint, (u, v) => [(u - u0) * du + (v - v0) * dv + s, (v - v0) * du - (u - u0) * dv + s]);
  }
  return { plate, slab, beam, bent, brace };
}

const rect = (u0, v0, u1, v1) => [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];

/**
 * Framing, infill and openings of one storey or gable.
 * o: { len, y0, y1, bay, rails, braces, openings, fill, timber, jitter, rnd, clad, gable }
 */
export function buildWall(bag, frame, o) {
  const { len, y1, rnd } = o, grid = o.grid, f = createField(bag, frame, o.limits, o.shift);
  const part = o.gable ? 'rafters' : 'frame', before = bag.use(part);          // a gable triangle stands and falls with the roof frame
  const crook = o.crook ?? 0, sway = l => crook ? (rnd() - .5) * 2 * crook * Math.min(.05, l * .02) : 0, beam = (a, b, c, d, w, t, out) => f.bent(a, b, c, d, w, t, out, sway(Math.hypot(c - a, d - b)));
  const w = o.timber, wob = () => 1 + (rnd() - .5) * .22, shade = () => .86 + rnd() * .28;
  const floor = o.y0, y0 = floor + (o.joists ?? 0);               // joist heads lie between the plate below and the sill of this storey
  const all = o.openings.map(q => ({ ...q, u0: len / 2 + q.at - q.width / 2, u1: len / 2 + q.at + q.width / 2, v0: floor + q.sill, v1: floor + q.sill + q.height })), holes = all.filter(h => h.shape !== 'diamond');
  if (o.clad === 'boards') { bag.use('infill'); boards(f, holes, o); for (const v of o.ledges ?? []) if (v >= y0 - .01 && v < y1 - .01) ledge(f, holes, v, o); bag.use(part); }
  else if (o.clad === 'plain') infill(f, holes, [0, len], [y0, y1], o, () => 1, bag);
  else {
    const posts = [0, len]; const near = u => posts.some(p => Math.abs(p - u) < .42);
    for (const h of holes) posts.push(h.u0 - w / 2, h.u1 + w / 2);
    if (o.centrePost && !grid && !holes.some(h => h.u0 < len / 2 + .1 && h.u1 > len / 2 - .1) && !near(len / 2)) posts.push(len / 2);
    const n = Math.max(1, Math.round(len / o.bay));
    if (grid) { for (const u of grid.posts) if (!Array.isArray(u) && !posts.some(q => Math.abs(q - u - len / 2) < .17) && !holes.some(h => u + len / 2 > h.u0 - .1 && u + len / 2 < h.u1 + .1)) posts.push(u + len / 2); }
    else for (let i = 1; i < n; i++) { const u = i * len / n; if (!near(u) && !holes.some(h => u > h.u0 - .3 && u < h.u1 + .3)) posts.push(u); }
    posts.sort((a, b) => a - b);
    const levels = grid ? grid.rails.filter(v => !Array.isArray(v)).map(v => floor + v).filter(v => v > y0 + w && v < y1 - w).sort((a, b) => a - b) : []; if (!grid) for (let i = 1; i <= o.rails; i++) levels.push(y0 + (y1 - y0) * i / (o.rails + 1));
    infill(f, holes, posts, [y0, ...levels, y1], o, () => .95 + rnd() * .08, bag);
    let from = 0; for (const h of holes.filter(h => h.v0 < y0 + .05).sort((a, b) => a.u0 - b.u0)) { beam(from, y0 + w / 2, h.u0, y0 + w / 2, w, shade()); from = h.u1; } beam(from, y0 + w / 2, len, y0 + w / 2, w, shade());
    if (!o.gable) beam(0, y1 - w / 2, len, y1 - w / 2, w, shade());
    const jamb = u => o.gable && holes.find(h => Math.abs(u - h.u0 + w / 2) < .01 || Math.abs(u - h.u1 - w / 2) < .01), under = v => Math.max(y0 + w, ...levels.filter(q => q < v)), over = v => Math.min(y1, ...levels.filter(q => q > v));
    posts.forEach((u, i) => { const h = jamb(u); if (h) return beam(u, under(h.v0), u, over(h.v1), w * .8, shade()); const e = i === 0 ? w / 2 : i === posts.length - 1 ? -w / 2 : 0; beam(u + e, y0 + w, u + e, o.gable ? y1 : y1 - w, w * (e ? 1.15 : Math.max(wob(), holes.some(h => Math.abs(u - h.u0 + w / 2) < .01 || Math.abs(u - h.u1 - w / 2) < .01) ? 1 : 0)), shade()); });
    const free = (a, b) => !holes.some(h => h.u1 > a + .05 && h.u0 < b - .05);
    for (let i = 1; i < posts.length; i++) {
      const a = posts[i - 1], b = posts[i], hole = holes.find(h => h.u0 > a - .1 && h.u1 < b + .1);
      if (hole && grid) for (const v of levels) if (v > hole.v1 + w * 1.6 || v < hole.v0 - w * 1.6) beam(a, v, b, v, w * .82 * wob(), shade());
      if (hole) { if (hole.v0 > y0 + w + .2) beam(a, hole.v0 - w * .4, b, hole.v0 - w * .4, w * .8, shade()); if (hole.parapet === 'cross') { const p = y0 + w, q = hole.v0 - w * .8, k = w * .55; if (q - p > .25) for (const [c, d] of [[p, q], [q, p]]) beam(hole.u0 + .02, c, hole.u1 - .02, d, k, shade(), PROUD + .004); } const gap = y1 - w - hole.v1, q = gap < w * 1.3 && !o.gable ? Math.max(gap, .02) : w * .8; beam(a, hole.v1 + q / 2, b, hole.v1 + q / 2, q, shade()); }
      else for (const v of levels) beam(a, v, b, v, w * .82 * wob(), shade());
    }
    if (o.joists) {
      f.plate(o.fill, rect(0, floor, len, y0), 0); const heads = new Set(posts.map(u => Math.min(len - w / 2, Math.max(w / 2, u)))); let last = 0;
      for (const u of [...heads].sort((a, b) => a - b)) { if (u - last > 1.15) heads.add((u + last) / 2); last = u; }
      for (const u of heads) f.slab('timber', rect(u - .085, floor, u + .085, y0), .05 + rnd() * .03, DEPTH + .05, shade(), (a, b) => [END + a - u + .085, b - floor]);
    }
    // no brace ends in the open: it is cut along the sill, the plate and the post or rail it meets
    const brace = (a, b, c, d) => {
      const low = y0 + w, high = y1 - (o.gable ? 0 : w), planes = [[-1, 0, -w], [1, 0, len - w], [0, -1, -low], [0, 1, high]];
      for (const [u, v, p] of [[a, b, c], [c, d, a]]) {
        const post = posts.find((q, i) => i && i < posts.length - 1 && Math.abs(q - u) < w * .7); if (post !== undefined) { const k = Math.sign(p - u) || 1; planes.push([-k, 0, -k * post]); continue; }
        const rail = levels.find(q => Math.abs(q - v) < w * .5); if (rail !== undefined) { const k = Math.sign((v === b ? d : b) - v) || 1; planes.push([0, -k, -k * rail]); }
      }
      f.brace(a, b, c, d, w * .86 * wob(), shade(), PROUD + .004, planes);
    };
    if (grid) {
      for (const q of grid.posts) if (Array.isArray(q)) beam(q[0] + len / 2, floor + q[1], q[0] + len / 2, floor + q[2], w * wob(), shade());
      for (const q of grid.rails) if (Array.isArray(q)) beam(q[1] + len / 2, floor + q[0], q[2] + len / 2, floor + q[0], w * .82 * wob(), shade());
      for (const [a, b, c, d] of grid.braces) brace(a + len / 2, floor + b, c + len / 2, floor + d);
    } else for (const b of braceLines(o.braces, posts, y0 + w, y1 - (o.gable ? 0 : w), free)) brace(...b);
  }
  bag.use('openings'); for (const h of all) opening(f, h, o); bag.use(before);
}

/** Patterns are drawn as whole figures, so a panel with a window never gets half a brace. */
function braceLines(pattern, posts, v0, v1, free) {
  const out = [], n = posts.length, h = v1 - v0;
  const lean = (corner, inner, top) => { const run = Math.min(Math.abs(inner - corner) - .1, h * .75); if (run < .35) return; const s = Math.sign(inner - corner); out.push([corner + s * run, v0, corner + s * .08, v0 + h * top]); };
  if (!pattern || pattern === 'none' || n < 3) return out;
  const panel = i => [posts[i], posts[i + 1]];
  if (pattern === 'long' || pattern === 'man') {
    if (free(...panel(0))) lean(posts[0], posts[1], pattern === 'man' ? .68 : .97);
    if (free(...panel(n - 2))) lean(posts[n - 1], posts[n - 2], pattern === 'man' ? .68 : .97);
  }
  if (pattern === 'man') for (let i = 1; i < n - 1; i++) {        // long foot braces and short head braces on inner posts
    if (!free(...panel(i - 1)) || !free(...panel(i)) || i % 2 === 0 && n > 5) continue;
    for (const s of [-1, 1]) { const side = s < 0 ? posts[i] - posts[i - 1] : posts[i + 1] - posts[i], r = Math.min(side - .12, h * .5), q = Math.min(side - .12, .42); out.push([posts[i] + s * r, v0, posts[i] + s * .06, v0 + h * .66], [posts[i] + s * q, v1, posts[i] + s * .06, v1 - h * .22]); }
  }
  if (pattern === 'cross') for (let i = 0; i < n - 1; i += 2) if (free(...panel(i))) { const [a, b] = panel(i); out.push([a + .08, v0, b - .08, v1], [b - .08, v0, a + .08, v1]); }
  return out;
}

function infill(f, holes, us, vs, o, tone, bag) {
  const before = bag.use(o.clad === 'plain' && o.fill === 'stone' ? 'plinth' : 'infill');
  const uu = [...new Set([...us, ...holes.flatMap(h => [h.u0, h.u1])])].sort((a, b) => a - b), vv = [...new Set([...vs, ...holes.flatMap(h => [h.v0, h.v1])])].sort((a, b) => a - b);
  const rims = timbers(holes, us, vs, o);
  for (let i = 1; i < uu.length; i++) for (let j = 1; j < vv.length; j++) {
    const u = (uu[i] + uu[i - 1]) / 2, v = (vv[j] + vv[j - 1]) / 2; if (uu[i] - uu[i - 1] < 1e-4 || vv[j] - vv[j - 1] < 1e-4) continue;
    if (!holes.some(h => u > h.u0 && u < h.u1 && v > h.v0 && v < h.v1)) { const low = o.grid?.below, key = low && v < o.y0 + low.v ? low.wall === 'plaster' ? 'infill' : low.wall : o.fill; f.plate(key, rect(uu[i - 1], vv[j - 1], uu[i], vv[j]), 0, tone(), undefined, o.clad === 'plain' ? undefined : rims(u, v)); }
  }
  bag.use(before);
}

/** Distance to the visible edges of the timbers around (u, v), as a function that gives `edge` for any point of that panel. */
function timbers(holes, us, vs, o) {
  const w = o.timber, reach = .3, near = d => 1 - d / reach, last = us.length - 1, half = i => i === 0 || i === last ? w * 1.07 : w * .5;
  return (u, v) => {
    const own = holes.filter(h => u > h.u0 - w && u < h.u1 + w), bars = own.length ? own.flatMap(h => [[h.v0, w * .8, 0], [h.v1, 0, w * .8]]) : vs.slice(1, -1).map(q => [q, w * .41, w * .41]);
    bars.push([vs[0], 0, w]); if (!o.gable) bars.push([vs.at(-1), w, 0]);
    const at = us.map((q, i) => [q, i]), l = at.filter(q => q[0] < u).at(-1), r = at.find(q => q[0] > u), b = bars.filter(q => q[0] < v).sort((a, c) => c[0] - a[0])[0], t = bars.filter(q => q[0] > v).sort((a, c) => a[0] - c[0])[0];
    return (x, y) => [l ? near(x - l[0] - half(l[1])) : -9, r ? near(r[0] - half(r[1]) - x) : -9, b ? near(y - b[0] - b[2]) : -9, t ? near(t[0] - t[1] - y) : -9];
  };
}

function boards(f, holes, o) {
  const { rnd, len, y0, y1 } = o; f.plate('dark', rect(0, y0, len, y1), -.09);
  for (let u = 0; u < len - .01;) {
    const w = Math.min(.17 + rnd() * .1, len - u), a = u + .006, b = u + w - .006, out = .008 + rnd() * .014, t = .72 + rnd() * .42, k = rnd() * 9;
    let runs = [[y0 - .04 - rnd() * .05, y1]];
    for (const h of holes) if (h.u1 > a && h.u0 < b) runs = runs.flatMap(([p, q]) => [[p, Math.min(q, h.v0)], [Math.max(p, h.v1), q]].filter(r => r[1] - r[0] > .03));
    for (const [p, q] of runs) f.slab('boards', rect(a, p, b, q), out, .03, t, (x, y) => [y + k, x + k]);
    for (const h of holes) if (h.u1 > a && h.u0 < b) for (const [p, q] of [[a, h.u0], [h.u1, b]]) if (q - p > .004) f.slab('boards', rect(p, h.v0, q, h.v1), out, .03, t, (x, y) => [y + k, x + k]);   // what is left of a board beside an opening
    u += w;
  }
}

/** Weatherboard across a boarded wall: covers the joint between two lengths of boards and throws the rain off. */
function ledge(f, holes, v, o) {
  let runs = [[0, o.len]]; for (const h of holes) if (h.v0 - .06 < v + .1 && h.v1 > v) runs = runs.flatMap(([p, q]) => [[p, Math.min(q, h.u0 - .04)], [Math.max(p, h.u1 + .04), q]].filter(r => r[1] - r[0] > .05));
  for (const [p, q] of runs) { f.slab('boards', rect(p, v, q, v + .045), .17, .17, 2.1); f.slab('boards', rect(p, v + .045, q, v + .15), .1, .1, 1.7); }
}

/** Windows, doors, gates and hatches share one reveal. */
function opening(f, h, o) {
  const back = -.1, { u0, u1, v0, v1 } = h, W = u1 - u0, H = v1 - v0, { rnd } = o;
  const g = .0015, reveal = (key, d) => { const q = rect(u0 + g, v0 + g, u1 - g, v1 - g), deep = createReveal(q, d); for (const [p, uv] of deep) f.raw(key, p, uv); };
  f.raw = (key, p, uv, t = 1) => o.bag.face(key, p.map(q => o.frame(...q)), uv, t);
  const bar = (a, b, c, d, out, key = 'trim', t = 1, depth = .035) => f.slab(key, rect(a, b, c, d), out, depth, t, d - b > c - a ? (u, v) => [v, u] : undefined);
  // mitred frame: four faces and the four edges towards the opening
  const ring = (a, b, c, d, e, out, depth, key = 'trim', t = 1, open = false) => {
    const P = rect(a, b, c, d), Q = rect(a + e, b + (open ? 0 : e), c - e, d - e);
    for (let i = open ? 1 : 0; i < 4; i++) { const j = (i + 1) % 4, l = Math.hypot(P[j][0] - P[i][0], P[j][1] - P[i][1]), s = i * .37 + a; f.raw(key, [[...P[i], out], [...P[j], out], [...Q[j], out], [...Q[i], out]], [[s, 0], [s + l, 0], [s + l - e, e], [s + e, e]], t * (i % 2 ? 1 : .97)); f.raw(key, [[...Q[i], out], [...Q[j], out], [...Q[j], out - depth], [...Q[i], out - depth]], [[s, e], [s + l, e], [s + l, e + depth], [s, e + depth]], t * .9); }
  };
  // panes carry their own 0 to 1 coordinates, the whole number in u tells one window from the next
  const pane = (a, b, c, d, out) => { const r = rnd(), id = Math.floor(r * 97) * 2; f.plate('glass', rect(a, b, c, d), out, .8 + r * .4, (u, v) => [id + .002 + .996 * (u - a) / (c - a), (v - b) / (d - b)]); };
  // forged strap hinge, narrowing to its tip
  const strap = (v, l, out) => { const a = u0 + .035; f.slab('metal', [[a, v - .019], [a + l * .85, v - .011], [a + l, v], [a + l * .85, v + .011], [a, v + .019]], out, .007, 1); };
  if (h.shape === 'diamond') {                                   // a dark lozenge set into a panel, no jambs
    const c = [(u0 + u1) / 2, (v0 + v1) / 2], lozenge = s => [[c[0], c[1] - H / 2 * s], [c[0] + W / 2 * s, c[1]], [c[0], c[1] + H / 2 * s], [c[0] - W / 2 * s, c[1]]];
    f.plate('timber', lozenge(1), .03); f.plate('dark', lozenge(.84), .034);
  } else if (h.kind === 'window') {
    const T = h.finish ?? 'trim';
    reveal(T, back); pane(u0, v0, u1, v1, back + .008);
    const e = .037, k = .029, m = .021, mid = (u0 + u1) / 2, far = o.detail === 'far', leaves = W > .62 ? 2 : 1, rows = H > .95 ? 3 : 2;
    // frame, then the casements a step behind it, then the glazing bars, then the glass
    ring(u0, v0, u1, v1, e, -.018, far ? .074 : .024, T);
    if (h.casing) { const c = h.casing; ring(u0 - c, v0 - c, u1 + c, v1 + c, c + .002, .046, .07, T, 1.02); for (const [p, q, r, t] of [[u0 - c, v0 - c, u0 - c, v1 + c], [u1 + c, v1 + c, u1 + c, v0 - c], [u0 - c, v1 + c, u1 + c, v1 + c]]) f.raw(T, [[p, q, 0], [p, q, .046], [r, t, .046], [r, t, 0]], [[0, 0], [.05, 0], [.05, 1], [0, 1]], .9); }
    for (let i = 0; i < leaves; i++) {
      const a = leaves === 2 && i ? mid : u0 + e - .004, b = leaves === 2 && !i ? mid : u1 - e + .004, c = v0 + e - .004, d = v1 - e + .004; if (far) { if (i) f.plate(T, rect(mid - k, c, mid + k, d), -.04); continue; }
      ring(a, c, b, d, k, -.04, .052, T, .97);
      const cross = h.bars === 'cross'; for (let r = 1; r < (cross ? 2 : rows); r++) { const y = c + k + (d - c - 2 * k) * (cross ? .69 : r / rows); f.slab(T, rect(a + k, y - m / 2, b - k, y + m / 2 + (cross ? .03 : 0)), cross ? -.042 : -.056, .036, 1, undefined, { skip: '13' }); }
    }
    if (leaves === 2 && !far) f.slab(T, rect(mid - .014, v0 + e, mid + .014, v1 - e), -.03, .012, 1.02, (u, v) => [v, u], { skip: '02' });
    // the sill falls outwards and throws the rain clear of the wall
    { const c = h.casing ?? 0, a = u0 - .05 - c, b = u1 + .05 + c, top = v0 + .012 - c, low = v0 - .014 - c, foot = v0 - .05 - c, z = .068 + (c ? .03 : 0), q = (key, p, t) => f.raw(T, p, [[0, 0], [b - a, 0], [b - a, .09], [0, .09]], t);
      q(T, [[a, low, z], [b, low, z], [b, top, -.03], [a, top, -.03]], .97); q(T, [[a, foot, z], [b, foot, z], [b, low, z], [a, low, z]], .94); q(T, [[a, foot, -.01], [b, foot, -.01], [b, foot, z], [a, foot, z]], .8);
      q(T, [[a, foot, -.01], [a, foot, z], [a, low, z], [a, top, -.01]], .9); q(T, [[b, foot, z], [b, foot, -.01], [b, top, -.01], [b, low, z]], .9); }
    if (h.shutters && o.detail !== 'far') for (const s of [-1, 1]) {
      const sw = W * .5, a = s < 0 ? u0 - sw - .03 : u1 + .03; bar(a, v0, a + sw, v1, .062, 'paint', .92 + rnd() * .16, .03);
      for (const y of [.18, .78]) bar(a + .04, v0 + H * y, a + sw - .04, v0 + H * y + .07, .078, 'paint', .82, .016);
    }
  } else if (h.kind === 'door' || h.kind === 'hatch') {
    reveal('timber', back); const skin = h.kind === 'hatch' || h.plain ? 'boards' : 'paint', n = Math.max(2, Math.round(W / .19)), ajar = h.kind === 'door' && h.open ? .5 : 0;                // `open` swings one of two leaves inwards
    const lite = h.kind === 'door' && h.light ? .34 : 0, top = v1 - lite;
    for (let i = Math.round(n * ajar); i < n; i++) f.slab(skin, rect(u0 + W * i / n + .0045, v0 + .02, u0 + W * (i + 1) / n - .0045, top), -.045 + rnd() * .005, .03, .9 + rnd() * .16, (u, v) => [v, u]);
    f.plate('dark', rect(u0, v0, u1, top), back + .02);
    if (lite) { pane(u0, top, u1, v1, back + .02); bar(u0, top, u1, top + .06, -.012, 'timber', 1, .07); if (o.detail !== 'far') bar((u0 + u1) / 2 - .013, top + .06, (u0 + u1) / 2 + .013, v1 - .05, -.05, 'timber'); }
    if (o.detail !== 'far') {
      ring(u0, v0, u1, v1, .05, -.016, .035, 'timber', .95, true);
      for (const y of [.2, .8]) { const v = v0 + (top - v0) * y; f.slab(skin, rect(u0 + .055 + W * ajar, v, u1 - .055, v + .1), -.022, .02, .82, (a, b) => [a + y * 5, b + y]); if (!ajar) strap(v + .05, W * .62, -.014); }
      if (h.kind === 'door') {                                   // thumb latch: plate, grip and a short bar into the frame
        const a = u1 - .15, v = v0 + 1; f.plate('metal', [[a - .018, v - .1], [a + .018, v - .1], [a + .024, v], [a + .018, v + .09], [a - .018, v + .09], [a - .024, v]], -.037, 1.25);
        f.slab('metal', rect(a - .008, v - .075, a + .008, v + .045), .008, .012, 1, undefined, {}); for (const y of [-.075, .033]) f.slab('metal', rect(a - .008, v + y, a + .008, v + y + .012), .004, .045, 1); f.slab('metal', rect(a - .03, v + .06, u1 - .02, v + .074), -.008, .03, 1.1);
      }
    }
  } else if (h.kind === 'gate') {
    reveal('timber', back); const open = Array.isArray(h.open) ? h.open : [h.open ?? 0, h.open ?? 0];
    for (const s of [-1, 1]) leaf(f, h, s, open[s < 0 ? 0 : 1], o);
  }
  if (h.shape === 'arch') arch(f, h, o);
}

/** Rounds the head of an opening: wall fills the upper corners, a dressed surround frames the whole. */
function arch(f, h, o) {
  const { u0, u1, v0, v1 } = h, r = (u1 - u0) / 2, c = (u0 + u1) / 2, spring = Math.max(v0, v1 - r), rise = v1 - spring, n = o.detail === 'far' ? 6 : 12, w = .13, out = .022, tint = 1.3;
  const at = (i, d = 0) => { const a = Math.PI * (1 - i / n); return [c + Math.cos(a) * (r + d), spring + Math.sin(a) * (rise + d)]; };
  for (let i = 0; i < n; i++) {
    const p = at(i), q = at(i + 1), a = at(i, w), b = at(i + 1, w);
    f.plate(o.fill, [p, q, [q[0], v1], [p[0], v1]], 0); f.plate(o.fill, [p, q, b, a], out, tint * (i % 2 ? 1 : .92));
    f.raw(o.fill, [[...q, out], [...p, out], [...p, -.1], [...q, -.1]], [[0, 0], [.1, 0], [.1, .1], [0, .1]], .7);
  }
  for (const [a, b] of [[u0 - w, u0], [u1, u1 + w]]) f.plate(o.fill, rect(a, v0, b, spring), out, tint);
}

function createReveal([a, b, c, d], back) {
  const uv = [[0, 0], [1, 0], [1, .1], [0, .1]], side = (p, q) => [[[...p, 0], [...q, 0], [...q, back], [...p, back]], uv];
  return [side(a, b), side(b, c), side(c, d), side(d, a)];
}

/** One gate leaf, hinged at the jamb and swung outwards by `open` (0 to 1). */
function leaf(f, h, s, open, o) {
  const W = (h.u1 - h.u0) / 2, hinge = s < 0 ? h.u0 : h.u1, H = h.v1 - h.v0, ang = open * 1.85, c = Math.cos(ang), q = Math.sin(ang), n = Math.max(3, Math.round(W / .21)), { rnd } = o;
  const at = (t, v, e) => [hinge - s * (t * c + e * q * -1), h.v0 + v, .0 + t * q + e * c * 1 - .05 * (1 - open)];
  const boardPlate = (t0, t1, v0, v1, e, th, tint, key = 'boards', rise = 0) => {
    const F = [[t0, v0], [t1, v0 + rise], [t1, v1 + rise], [t0, v1]], front = F.map(p => at(...p, e)), rear = F.map(p => at(...p, e - th)), uv = F.map(([t, v]) => [v + hinge, t]);
    const flip = s > 0; const push = (p, u) => f.raw(key, flip ? [...p].reverse() : p, flip ? [...u].reverse() : u, tint);
    push(front, uv); push([...rear].reverse(), [...uv].reverse());
    for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; push([rear[i], rear[j], front[j], front[i]], [[0, 0], [1, 0], [1, .03], [0, .03]]); }
  };
  for (let i = 0; i < n; i++) boardPlate(W * i / n + .005, W * (i + 1) / n - .005, .04, H - .03, 0, .03, .74 + rnd() * .36);
  if (o.detail === 'far') return;
  for (const y of [.13, .8]) boardPlate(.04, W - .06, H * y, H * y + .13, .026, .026, .7);
  if (h.braced) boardPlate(.1, W - .12, H * .13 + .13, H * .13 + .27, .026, .026, .72, 'boards', H * .67 - .27);
  for (const y of [.13, .8]) boardPlate(0, W * .7, H * y + .045, H * y + .085, .034, .008, 1, 'metal');
}
