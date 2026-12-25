// Gable, half-hipped and pent roofs with tile courses that overlap like the real thing.
import { cut } from './bag.js';
import { END } from './wall.js';

/** Lays courses on a convex roof plane. `poly` is [a, s] pairs: a along the eaves, s up the slope. */
function tilePlane(bag, poly, place, o) {
  const top = Math.max(...poly.map(p => p[1])), low = Math.min(...poly.map(p => p[1])), c = o.course, n = Math.ceil((top - low) / c - .02);
  const left = Math.min(...poly.map(p => p[0])), right = Math.max(...poly.map(p => p[0])), m = Math.max(1, Math.round((right - left) / 1.6));
  for (let i = 0; i < n; i++) {
    const s0 = low + i * c, s1 = Math.min(top, s0 + c * 1.02), band = cut(cut(poly, 0, 1, s1), 0, -1, -s0); if (band.length < 3) continue;
    const row = .93 + o.rnd() * .12;
    for (let k = 0; k < m; k++) {
      const a0 = left + (right - left) * k / m, a1 = left + (right - left) * (k + 1) / m, q = cut(cut(band, 1, 0, a1), -1, 0, -a0); if (q.length < 3) continue;
      const lift = s => o.lap * (1 - (s - s0) / c), tint = row * (.95 + o.rnd() * .1) * (i < 2 ? .92 : 1), uv = q.map(([a, s]) => [a, s]);
      bag.face('roof', q.map(([a, s]) => place(a, s, lift(s))), uv, tint);
      if (o.detail === 'far') continue;
      const e = q.filter(p => p[1] < s0 + .002); if (e.length === 2) { const [p, r] = e[0][0] < e[1][0] ? e : [e[1], e[0]]; bag.face('roof', [place(p[0], s0, -.004), place(r[0], s0, -.004), place(r[0], s0, o.lap), place(p[0], s0, o.lap)], [[p[0], s0 - .03], [r[0], s0 - .03], [r[0], s0], [p[0], s0]], tint * .72); }
    }
  }
  if (poly.length > 2) bag.face('boards', [...poly].reverse().map(([a, s]) => place(a, s, -.13)), [...poly].reverse().map(([a, s]) => [a, s]), .5);
}

/** o: { length, width, base, pitch, eaves, verge, hip, sag, course, lap, detail, rnd } ridge along x. Returns ridge height. */
export function buildRoof(bag, o) {
  bag.use('roof');
  const { length: L, width: W, base, eaves: E, verge: V, rnd } = o, t = Math.tan(o.pitch), cos = Math.cos(o.pitch), rise = W / 2 * t * (o.pent ? 2 : 1), ridge = base + rise;
  const X = L / 2 + V, S = (o.pent ? W + E + V : W / 2 + E) / cos, eaveY = base - E * t, dip = x => -o.sag * Math.cos(Math.min(1, Math.abs(x) / X) * Math.PI / 2) ** 2;
  const hipDrop = rise * o.hip, hipT = Math.tan(Math.min(1.1, o.pitch * 1.08)), hipIn = hipDrop / hipT, sHip = (hipDrop > 0 ? (ridge - hipDrop - eaveY) / Math.sin(o.pitch) : S);
  const main = hipDrop > .05 ? [[-X, 0], [X, 0], [X, sHip], [X - hipIn - V * .4, S], [-X + hipIn + V * .4, S], [-X, sHip]] : [[-X, 0], [X, 0], [X, S], [-X, S]];
  for (const side of o.pent ? [1] : [1, -1]) {
    const place = (a, s, l) => { const x = a * side, h = s * Math.sin(o.pitch) + l * cos; return [x, eaveY + h + dip(x), side * (W / 2 + E - s * cos + l * Math.sin(o.pitch))]; };
    tilePlane(bag, main, place, o);
    // fascia, verge boards and rafter feet
    for (let k = 0; k < 6; k++) { const a = -X + 2 * X * k / 6, b = -X + 2 * X * (k + 1) / 6; bag.face('timber', [place(a, 0, -.13), place(b, 0, -.13), place(b, 0, -.004), place(a, 0, -.004)], [[a, 0], [b, 0], [b, .13], [a, .13]], .8); }
    for (const e of [-1, 1]) { const q = [place(e * X, 0, -.17), place(e * X, sHip, -.17), place(e * X, sHip, .015), place(e * X, 0, .015)], uv = [[0, 0], [sHip, 0], [sHip, .18], [0, .18]]; bag.face('timber', e > 0 ? q : [...q].reverse(), e > 0 ? uv : [...uv].reverse(), .85); }
    bag.use('rafters');
    if (o.detail === 'near') { const n = Math.round(L / .95); for (let i = 0; i <= n; i++) { const a = -L / 2 + .1 + (L - .2) * i / n, p = [[a - .06, .05], [a + .06, .05], [a + .06, E / cos + .1], [a - .06, E / cos + .1]], lo = p.map(q => place(...q, -.27)), hi = p.map(q => place(...q, -.13)); bag.face('timber', [...lo].reverse(), p, .8); for (const [i0, i1] of [[0, 1], [1, 2], [3, 0]]) bag.face('timber', [lo[i0], lo[i1], hi[i1], hi[i0]], i0 ? [[0, 0], [.4, 0], [.4, .14], [0, .14]] : [[END, 0], [END + .12, 0], [END + .12, .14], [END, .14]], .8); } }
    bag.use('roof');
  }
  const end = X - (hipDrop > .05 ? hipIn + V * .4 : 0);
  if (hipDrop > .05) for (const side of [1, -1]) {
    const y0 = eaveY + sHip * Math.sin(o.pitch), z0 = W / 2 + E - sHip * cos, run = X - end, sl = Math.hypot(run, ridge - y0);
    const place = (a, s, l) => [side * (X - s / sl * run + l * (ridge - y0) / sl), y0 + s / sl * (ridge - y0) + l * run / sl + dip(X - s / sl * run), -side * a];
    tilePlane(bag, [[-z0, 0], [z0, 0], [0, sl]], place, o);
  }
  if (o.pent) {                                                  // upper edge: a board and one course of capping tiles
    const n = o.detail === 'far' ? 4 : Math.max(1, Math.round(2 * X / .38)), up = -(W / 2 + V);
    for (let i = 0; i < n; i++) { const a = -X + 2 * X * i / n, b = -X + 2 * X * (i + 1) / n, ya = eaveY + S * Math.sin(o.pitch) + dip(a), yb = eaveY + S * Math.sin(o.pitch) + dip(b), k = .9 + rnd() * .16, run = .24 * cos, drop = .24 * Math.sin(o.pitch);
      bag.face('roof', [[a, ya - drop + .06, up + run], [b, yb - drop + .06, up + run], [b, yb + .06, up - .03], [a, ya + .06, up - .03]], [[a, 0], [b, 0], [b, .2], [a, .2]], k); bag.face('roof', [[a, ya - drop + .02, up + run], [b, yb - drop + .02, up + run], [b, yb - drop + .06, up + run], [a, ya - drop + .06, up + run]], [[a, 0], [b, 0], [b, .04], [a, .04]], k * .7);
      bag.face('timber', [[b, yb - .2, up - .02], [a, ya - .2, up - .02], [a, ya + .06, up - .03], [b, yb + .06, up - .03]], [[b, 0], [a, 0], [a, .26], [b, .26]], .85); }
    if (bag.full) skeleton(bag, o, { base, ridge, W, L, X, S, cos, dip, hipIn: 0, hipDrop: 0 });
    bag.use('frame'); return ridge;
  }
  // ridge tiles
  const n = Math.max(1, Math.round(2 * end / (o.detail === 'far' ? 3 : .38))), r = .12;
  for (let i = 0; i < n; i++) {
    const a = -end + 2 * end * i / n, b = -end + 2 * end * (i + 1) / n + .03, ya = ridge + dip(a), yb = ridge + dip(b), k = .9 + rnd() * .16, arc = [[r * 1.15, -.1], [r * .72, .045], [0, .095], [-r * .72, .045], [-r * 1.15, -.1]];
    for (let j = 0; j < 4; j++) { const [z0, y0] = arc[j], [z1, y1] = arc[j + 1]; bag.face('roof', [[a, ya + y0, z0], [b, yb + y0 + .015, z0], [b, yb + y1 + .015, z1], [a, ya + y1, z1]], [[a, j * .1], [b, j * .1], [b, j * .1 + .1], [a, j * .1 + .1]], k * .95); }
  }
  if (bag.full) skeleton(bag, o, { base, ridge, W, L, X, S, cos, dip, hipIn: hipDrop > .05 ? hipIn : 0, hipDrop });
  bag.use('frame');
  return ridge;
}

/** Rafter pairs with collars, and laths on top, so the roof still reads once its tiles are gone. */
function skeleton(bag, o, r) {
  const n = Math.max(2, Math.round(r.L / 1.05)), t = Math.tan(o.pitch), nz = Math.sin(o.pitch), ny = r.cos, half = .065;          // everything sinks with the sagging tiles above
  const stick = (key, a, b, up, w, h, tint) => {                 // beam between two points; `up` is its depth direction
    const d = b.map((v, i) => v - a[i]), l = Math.hypot(...d), e = d.map(v => v / l), s = [e[1] * up[2] - e[2] * up[1], e[2] * up[0] - e[0] * up[2], e[0] * up[1] - e[1] * up[0]];
    const c = (p, i, j) => p.map((v, k) => v + s[k] * w * i + up[k] * h * j), q = p => [c(p, -1, -1), c(p, 1, -1), c(p, 1, 1), c(p, -1, 1)], A = q(a), B = q(b);
    for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; bag.face(key, [A[j], A[i], B[i], B[j]], [[0, 0], [0, .13], [l, .13], [l, 0]], tint); }
    bag.face(key, A, [[0, 0], [.1, 0], [.1, .1], [0, .1]], tint); bag.face(key, [...B].reverse(), [[0, 0], [.1, 0], [.1, .1], [0, .1]], tint);
  };
  bag.use('rafters');
  if (o.pent) for (let i = 0; i <= n; i++) { const x = -r.L / 2 + .12 + (r.L - .24) * i / n, d = r.dip(x); stick('timber', [x, r.base - .19 + d, r.W / 2], [x, r.ridge - .19 - .14 * t + d, -r.W / 2 + .14], [0, ny, nz], half, .08, .8 + o.rnd() * .2); }
  else for (let i = 0; i <= n; i++) {
    const x = -r.L / 2 + .12 + (r.L - .24) * i / n, cap = Math.max(0, r.hipIn - (r.L / 2 - Math.abs(x))) / Math.max(.01, r.hipIn) * r.hipDrop, y = r.ridge - cap, d = r.dip(x);
    for (const s of [-1, 1]) stick('timber', [x, r.base - .19 + d, s * r.W / 2], [x, y - .19 + d, s * (r.ridge - y) / t], [0, ny, s * nz], half, .08, .8 + o.rnd() * .2);
    const c = r.base + (r.ridge - r.base) * .52; if (y > c + .3) stick('timber', [x, c + d, -(r.ridge - c) / t + .1], [x, c + d, (r.ridge - c) / t - .1], [0, 1, 0], half, .08, .85);
  }
  bag.use('laths');
  for (let s = .1; s < r.S - .1; s += .33) for (const side of o.pent ? [1] : [-1, 1]) {
    const y = o.pent ? r.base - o.eaves * t + s * nz : r.ridge - (r.S - s) * nz, z = o.pent ? r.W / 2 + o.eaves - s * ny : side * (r.S - s) * ny, cut = Math.max(0, y - (r.ridge - r.hipDrop)) / Math.max(.01, r.hipDrop) * r.hipIn, x = r.X - cut - .04;
    if (x > .2) { const tint = .9 + o.rnd() * .2, k = o.sag > .02 ? 4 : 1; for (let i = 0; i < k; i++) { const a = -x + 2 * x * i / k, b = -x + 2 * x * (i + 1) / k; stick('boards', [a, y - .1 + r.dip(a), z], [b, y - .1 + r.dip(b), z], [0, ny, side * nz], .025, .015, tint); } }
  }
}

/** Small pent roof over a gate or door. `at` maps (u, v, out) to local space. */
export function buildCanopy(bag, at, o, rnd) {
  const before = bag.use('roof'), n = Math.max(2, Math.round(o.depth * (o.pitch > .7 ? Math.hypot(1, o.pitch) : 1.15) / .33)), drop = o.depth * (o.pitch ?? .62), p = (u, t, l = 0) => at(o.u + u, o.y - drop * t + l, .02 + o.depth * t), h = o.width / 2;
  for (let i = 0; i < n; i++) { const a = i / n, b = (i + 1) / n; bag.face('roof', [p(-h, b, .05), p(h, b, .05), p(h, a, .015), p(-h, a, .015)], [[-h, 1 - b], [h, 1 - b], [h, 1 - a], [-h, 1 - a]], .9 + rnd() * .14); bag.face('roof', [p(-h, b, 0), p(h, b, 0), p(h, b, .05), p(-h, b, .05)], [[-h, 0], [h, 0], [h, .05], [-h, .05]], .7); }
  bag.face('boards', [p(-h, 0, -.05), p(h, 0, -.05), p(h, 1, -.05), p(-h, 1, -.05)], [[0, 0], [0, o.width], [1, o.width], [1, 0]], .55);
  for (const s of [-1, 1]) { const q = [p(s * h, 0, -.07), p(s * h, 1, -.07), p(s * h, 1, .06), p(s * h, 0, .06)], uv = [[0, 0], [1, 0], [1, .13], [0, .13]]; bag.face('timber', s < 0 ? q : [...q].reverse(), s < 0 ? uv : [...uv].reverse(), .85); }
  bag.use('frame');
  // two struts beside the opening carry a rail under the lower edge
  for (const u of [-h + .18, h - .18]) { const d = .05, a = (s, v, w) => at(o.u + u + s * d, v, w), top = o.y - drop * .85 - .1, foot = o.y - drop - .42, w = o.depth * .85, end = [[foot, .02], [foot + .17, .02], [top, w], [top - .13, w]], L = Math.hypot(w, top - foot);
    for (const s of [-1, 1]) { const q = end.map(([v, z]) => a(s, v, z)); bag.face('timber', s < 0 ? q : [...q].reverse(), s < 0 ? [[0, 0], [0, .13], [L, .13], [L, 0]] : [[L, 0], [L, .13], [0, .13], [0, 0]], .85); }
    for (const [i, j] of [[0, 3], [2, 1]]) bag.face('timber', [a(-1, ...end[i]), a(-1, ...end[j]), a(1, ...end[j]), a(1, ...end[i])], [[0, 0], [L, 0], [L, .1], [0, .1]], .7); }
  { const y = o.y - drop * .85 - .1, z = o.depth * .85, r = (u, v, w) => at(o.u + u, y + v, z + w), e = h - .04, W2 = 2 * e; for (const f of [[[-e, -.05, .05], [e, -.05, .05], [e, .05, .05], [-e, .05, .05]], [[e, -.05, -.05], [-e, -.05, -.05], [-e, .05, -.05], [e, .05, -.05]], [[-e, -.05, -.05], [e, -.05, -.05], [e, -.05, .05], [-e, -.05, .05]]]) bag.face('timber', f.map(q => r(...q)), [[0, 0], [W2, 0], [W2, .1], [0, .1]], .85);
    for (const s of [-1, 1]) { const q = [[s * e, -.05, -s * .05], [s * e, -.05, s * .05], [s * e, .05, s * .05], [s * e, .05, -s * .05]].map(k => r(...k)); bag.face('timber', [...q].reverse(), [[0, 0], [.1, 0], [.1, .1], [0, .1]], .8); } }
  bag.use(before);
}
