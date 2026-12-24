// Gable, half-hipped and pent roofs with tile courses that overlap like the real thing.
import { cut } from './bag.js';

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
  const { length: L, width: W, base, eaves: E, verge: V, rnd } = o, t = Math.tan(o.pitch), cos = Math.cos(o.pitch), rise = W / 2 * t, ridge = base + rise;
  const X = L / 2 + V, S = (W / 2 + E) / cos, eaveY = base - E * t, dip = x => -o.sag * Math.cos(Math.min(1, Math.abs(x) / X) * Math.PI / 2) ** 2;
  const hipDrop = rise * o.hip, hipT = Math.tan(Math.min(1.1, o.pitch * 1.08)), hipIn = hipDrop / hipT, sHip = (hipDrop > 0 ? (ridge - hipDrop - eaveY) / Math.sin(o.pitch) : S);
  const main = hipDrop > .05 ? [[-X, 0], [X, 0], [X, sHip], [X - hipIn - V * .4, S], [-X + hipIn + V * .4, S], [-X, sHip]] : [[-X, 0], [X, 0], [X, S], [-X, S]];
  for (const side of [1, -1]) {
    const place = (a, s, l) => { const x = a * side, h = s * Math.sin(o.pitch) + l * cos; return [x, eaveY + h + dip(x), side * (W / 2 + E - s * cos + l * Math.sin(o.pitch))]; };
    tilePlane(bag, main, place, o);
    // fascia, verge boards and rafter feet
    for (let k = 0; k < 6; k++) { const a = -X + 2 * X * k / 6, b = -X + 2 * X * (k + 1) / 6; bag.face('timber', [place(a, 0, -.13), place(b, 0, -.13), place(b, 0, -.004), place(a, 0, -.004)], [[a, 0], [b, 0], [b, .13], [a, .13]], .8); }
    for (const e of [-1, 1]) { const q = [place(e * X, 0, -.17), place(e * X, sHip, -.17), place(e * X, sHip, .015), place(e * X, 0, .015)], uv = [[0, 0], [sHip, 0], [sHip, .18], [0, .18]]; bag.face('timber', e > 0 ? q : [...q].reverse(), e > 0 ? uv : [...uv].reverse(), .85); }
    if (o.detail === 'near') { const n = Math.round(L / .95); for (let i = 0; i <= n; i++) { const a = -L / 2 + .1 + (L - .2) * i / n, p = [[a - .06, .05], [a + .06, .05], [a + .06, E / cos + .1], [a - .06, E / cos + .1]], lo = p.map(q => place(...q, -.27)), hi = p.map(q => place(...q, -.13)); bag.face('timber', [...lo].reverse(), p, .8); for (const [i0, i1] of [[0, 1], [1, 2], [3, 0]]) bag.face('timber', [lo[i0], lo[i1], hi[i1], hi[i0]], [[0, 0], [.4, 0], [.4, .14], [0, .14]], .8); } }
  }
  const end = X - (hipDrop > .05 ? hipIn + V * .4 : 0);
  if (hipDrop > .05) for (const side of [1, -1]) {
    const y0 = eaveY + sHip * Math.sin(o.pitch), z0 = W / 2 + E - sHip * cos, run = X - end, sl = Math.hypot(run, ridge - y0);
    const place = (a, s, l) => [side * (X - s / sl * run + l * (ridge - y0) / sl), y0 + s / sl * (ridge - y0) + l * run / sl + dip(X - s / sl * run), -side * a];
    tilePlane(bag, [[-z0, 0], [z0, 0], [0, sl]], place, o);
  }
  // ridge tiles
  const n = Math.max(1, Math.round(2 * end / (o.detail === 'far' ? 3 : .38))), r = .12;
  for (let i = 0; i < n; i++) {
    const a = -end + 2 * end * i / n, b = -end + 2 * end * (i + 1) / n + .03, ya = ridge + dip(a), yb = ridge + dip(b), k = .9 + rnd() * .16, arc = [[r * 1.15, -.1], [r * .72, .045], [0, .095], [-r * .72, .045], [-r * 1.15, -.1]];
    for (let j = 0; j < 4; j++) { const [z0, y0] = arc[j], [z1, y1] = arc[j + 1]; bag.face('roof', [[a, ya + y0, z0], [b, yb + y0 + .015, z0], [b, yb + y1 + .015, z1], [a, ya + y1, z1]], [[a, j * .1], [b, j * .1], [b, j * .1 + .1], [a, j * .1 + .1]], k * .95); }
  }
  return ridge;
}
