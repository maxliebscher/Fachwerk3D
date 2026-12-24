// Ridge turret: a clad shaft with sound openings, square with an eight-sided spire or octagonal with a flared cone.
/** o: { at, size, height, spire, shape, material, cross, base } `base` is the ridge height, `cross: false` ends in a plain ball and spike. */
export function buildTurret(bag, o, rnd) {
  if (o.shape === 'octagon') return octagon(bag, o, rnd);
  const { at, size, height, spire, material: clad, base } = o, h = size / 2, foot = base - h * o.slope - .45, top = base + height, sill = base + height * .34, head = base + height * .86, half = Math.min(.26, h * .5);
  const sides = [(u, v, d) => [at + u, v, h + d], (u, v, d) => [at + h + d, v, -u], (u, v, d) => [at - u, v, -h - d], (u, v, d) => [at - h - d, v, u]];
  const quad = (f, key, u0, v0, u1, v1, d, tint) => bag.face(key, [f(u0, v0, d), f(u1, v0, d), f(u1, v1, d), f(u0, v1, d)], [[u0, v0], [u1, v0], [u1, v1], [u0, v1]], tint);
  for (const f of sides) {
    for (const [a, b, c, d] of [[-h, foot, h, sill], [-h, sill, -half, head], [half, sill, h, head], [-h, head, h, top]]) {
      if (clad === 'boards') { const n = Math.max(1, Math.round((c - a) / .19)); for (let i = 0; i < n; i++) bag.face('boards', [f(a + (c - a) * i / n, b, 0), f(a + (c - a) * (i + 1) / n, b, 0), f(a + (c - a) * (i + 1) / n, d, 0), f(a + (c - a) * i / n, d, 0)], [[b, a + i], [b, a + i + .2], [d, a + i + .2], [d, a + i]], .75 + rnd() * .3); }
      else if (clad === 'plaster') quad(f, 'infill', a, b, c, d, 0, 1);
      else for (let v = b; v < d - .01; v += .22) quad(f, 'slate', a, v, c, Math.min(d, v + .22), 0, .86 + rnd() * .2);
    }
    quad(f, 'dark', -half - .14, sill - .14, half + .14, head + .14, -.13, 1); for (const k of [-1, 1]) quad(f, clad === 'boards' ? 'timber' : 'slate', k * h - .05, foot, k * h + .05, top, .02, .8);
    for (let v = sill + .05; v < head - .06; v += .16) bag.face('boards', [f(-half, v, .01), f(half, v, .01), f(half, v + .15, -.12), f(-half, v + .15, -.12)], [[0, 0], [0, 1], [.15, 1], [.15, 0]], .8);
    for (const u of [-half, half]) quad(f, 'timber', u - .05, sill - .05, u + .05, head + .05, .025, .9);
    quad(f, 'timber', -half - .05, sill - .1, half + .05, sill, .035, .9);
  }
  // square eaves turning into an octagon, then the spire
  const e = h + .2, r8 = e * .74, ring = (r, y) => Array.from({ length: 8 }, (_, i) => { const a = (i + .5) * Math.PI / 4; return [at + Math.sin(a) * r / Math.cos(Math.PI / 8), y, Math.cos(a) * r / Math.cos(Math.PI / 8)]; });
  const corner = i => (Math.floor(i / 2) * 2 + 1) * Math.PI / 4, square = Array.from({ length: 8 }, (_, i) => { return [at + Math.sign(Math.sin(corner(i))) * e, top - .1, Math.sign(Math.cos(corner(i))) * e]; });
  const low = ring(r8, top + spire * .2), tip = top + spire;
  bag.face('boards', [square[6], square[4], square[2], square[0]], [[0, 0], [2, 0], [2, 2], [0, 2]], .5);
  const rows = 14;
  for (let i = 0; i < 8; i++) {
    const j = (i + 1) % 8; bag.face('slate', [square[i], square[j], low[j], low[i]], [[0, 0], [e * 2, 0], [e * 1.6, spire * .2], [e * .4, spire * .2]], .85 + rnd() * .12);
    for (let k = 0; k < rows; k++) { const m = (p, t) => [at + (p[0] - at) * (1 - t), p[1] + (tip - p[1]) * t, p[2] * (1 - t)], a = k / rows, b = (k + 1) / rows; bag.face('slate', [m(low[i], a), m(low[j], a), m(low[j], b), m(low[i], b)], [[0, a * spire], [r8 * .8 * (1 - a), a * spire], [r8 * .8 * (1 - b), b * spire], [0, b * spire]], .85 + rnd() * .2); }
  }
  return finial(bag, at, tip, o.cross !== false);
}

function octagon(bag, o, rnd) {
  const { at, size, height, spire, material, base } = o, R = size / 2 / Math.cos(Math.PI / 8), foot = base - size / 2 * o.slope - .4, top = base + height, sill = top - height * .42, head = top - height * .1;
  const key = material === 'plaster' ? 'infill' : material, w = 2 * R * Math.sin(Math.PI / 8), half = w * .26, r = size / 2;
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4, c = Math.cos(a), s = Math.sin(a), f = (u, v, d = 0) => [at + s * (r + d) + c * u, v, c * (r + d) - s * u];
    const quad = (k, u0, v0, u1, v1, d, tint) => bag.face(k, [f(u0, v0, d), f(u1, v0, d), f(u1, v1, d), f(u0, v1, d)], [[u0 + i, v0], [u1 + i, v0], [u1 + i, v1], [u0 + i, v1]], tint);
    const skin = (u0, v0, u1, v1) => { if (key === 'infill') return quad(key, u0, v0, u1, v1, 0, 1); for (let v = v0; v < v1 - .01; v += .22) quad(key, u0, v, u1, Math.min(v1, v + .22), 0, .86 + rnd() * .2); };
    skin(-w / 2, foot, w / 2, sill); skin(-w / 2, sill, -half, head); skin(half, sill, w / 2, head); skin(-w / 2, head, w / 2, top);
    quad('dark', -half - .05, sill - .05, half + .05, head + .05, -.1, 1);
    for (const u of [-half, half]) quad('timber', u - .035, sill - .035, u + .035, head + .035, .02, .9); for (const v of [sill, head]) quad('timber', -half - .035, v - .035, half + .035, v + .035, .024, .9);
  }
  // the spire swings out at its foot
  const n = 16, rows = 12, tip = top + spire, radius = t => (r + .28) * (1 - t) * (.52 + .48 * (1 - t) ** 2.2) + .03 * t, at2 = (i, t) => { const a = i * 2 * Math.PI / n; return [at + Math.sin(a) * radius(t), top - .06 + (spire + .06) * t, Math.cos(a) * radius(t)]; };
  for (let k = 0; k < rows; k++) for (let i = 0; i < n; i++) { const a = k / rows, b = (k + 1) / rows, u = .4; bag.face('slate', [at2(i, a), at2(i + 1, a), at2(i + 1, b), at2(i, b)], [[i * u, a * spire], [(i + 1) * u, a * spire], [(i + 1) * u, b * spire], [i * u, b * spire]], .9 + rnd() * .16); }
  bag.face('boards', Array.from({ length: n }, (_, i) => at2(n - i, 0)), Array.from({ length: n }, (_, i) => [Math.cos(i), Math.sin(i)]), .5);
  return finial(bag, at, tip, o.cross !== false);
}

function finial(bag, at, tip, cross) {
  const top = tip + (cross ? 1.15 : .55);
  bag.box('metal', [at - .025, tip - .15, -.025], [at + .025, top, .025]);
  const b = .13, oct = Array.from({ length: 8 }, (_, i) => [Math.cos(i * Math.PI / 4), Math.sin(i * Math.PI / 4)]);
  for (let k = 0; k < 4; k++) { const y0 = -Math.cos(k * Math.PI / 4) * b, y1 = -Math.cos((k + 1) * Math.PI / 4) * b, r0 = Math.sin(k * Math.PI / 4) * b, r1 = Math.sin((k + 1) * Math.PI / 4) * b; for (let i = 0; i < 8; i++) { const p = oct[i], q = oct[(i + 1) % 8]; bag.face('metal', [[at + q[0] * r0, tip + .1 + y0, q[1] * r0], [at + p[0] * r0, tip + .1 + y0, p[1] * r0], [at + p[0] * r1, tip + .1 + y1, p[1] * r1], [at + q[0] * r1, tip + .1 + y1, q[1] * r1]], [[0, 0], [1, 0], [1, 1], [0, 1]], 1.3); } }
  if (cross) bag.box('metal', [at - .02, tip + .72, -.3], [at + .02, tip + .77, .3]);
  return top;
}
