// Collects flat faces per material. Everything is plain arrays, so planning and tests run without a canvas.
import { BufferAttribute, BufferGeometry } from 'three';

export function random(seed) {
  let a = (seed >>> 0) + 0x6d2b79f5 | 0;
  return () => { a = a + 0x6d2b79f5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}

const FREE = [0, 0, 0, 0];

export function createBag() {
  const parts = new Map(); let group = 'frame';
  const part = key => { const id = `${group}/${key}`; let p = parts.get(id); if (!p) parts.set(id, p = { position: [], normal: [], uv: [], color: [], index: [] }); return p; };
  /**
   * Convex polygon, counter-clockwise from outside. `uv` holds one [u, v] pair per point, `tint` scales the finish.
   * Plaster also carries `edge`: how close each point is to the timber on the left, right, below and above (1 touches, 0 is 0.3 m away).
   */
  function face(key, points, uv, tint = 1, edge) {
    if (points.length < 3) return;
    const p = part(key), n = points.length, base = p.position.length / 3;
    let nx = 0, ny = 0, nz = 0;                                   // Newell normal tolerates slivers
    for (let i = 0; i < n; i++) { const a = points[i], b = points[(i + 1) % n]; nx += (a[1] - b[1]) * (a[2] + b[2]); ny += (a[2] - b[2]) * (a[0] + b[0]); nz += (a[0] - b[0]) * (a[1] + b[1]); }
    const l = Math.hypot(nx, ny, nz); if (l < 1e-7) return;
    const c = Array.isArray(tint) ? tint : [tint, tint, tint];
    for (let i = 0; i < n; i++) { p.position.push(...points[i]); p.normal.push(nx / l, ny / l, nz / l); p.uv.push(uv[i][0], uv[i][1]); p.color.push(...c); if (key === 'infill') (p.edge ??= []).push(...edge?.[i] ?? FREE); }
    for (let i = 2; i < n; i++) p.index.push(base, base + i - 1, base + i);
  }
  /** Ready-made mesh with its own normals: flat arrays of points, normals and uv pairs, plus triangle indices from 0. */
  function mesh(key, position, normal, uv, index, tint = 1) {
    const p = part(key), base = p.position.length / 3, c = Array.isArray(tint) ? tint : [tint, tint, tint];
    for (let i = 0; i < position.length; i++) { p.position.push(position[i]); p.normal.push(normal[i]); p.color.push(c[i % 3]); }
    for (const v of uv) p.uv.push(v); for (const i of index) p.index.push(base + i);
  }
  /** Axis-aligned box; `skip` lists faces to leave out: x X y Y z Z (lower case is the negative side), `upright` turns the grain. */
  function box(key, [x0, y0, z0], [x1, y1, z1], tint = 1, skip = '', upright = false) {
    const w = x1 - x0, h = y1 - y0, d = z1 - z0, r = (a, b) => upright ? [[0, 0], [0, a], [b, a], [b, 0]] : [[0, 0], [a, 0], [a, b], [0, b]];
    if (!skip.includes('Z')) face(key, [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], r(w, h), tint);
    if (!skip.includes('z')) face(key, [[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], r(w, h), tint);
    if (!skip.includes('X')) face(key, [[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], r(d, h), tint);
    if (!skip.includes('x')) face(key, [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], r(d, h), tint);
    if (!skip.includes('Y')) face(key, [[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]], r(w, d), tint);
    if (!skip.includes('y')) face(key, [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], r(w, d), tint);
  }
  /** Following faces belong to this building part: roof, rafters, frame, infill, openings, plinth, chimney or turret. */
  function use(name) { const before = group; group = name; return before; }
  function geometries() {
    const out = {};
    for (const [id, p] of parts) {
      const [name, key] = id.split('/');
      const g = new BufferGeometry();
      g.setAttribute('position', new BufferAttribute(new Float32Array(p.position), 3));
      g.setAttribute('normal', new BufferAttribute(new Float32Array(p.normal), 3));
      g.setAttribute('uv', new BufferAttribute(new Float32Array(p.uv), 2));
      g.setAttribute('color', new BufferAttribute(new Float32Array(p.color), 3));
      if (p.edge) g.setAttribute('edge', new BufferAttribute(new Float32Array(p.edge), 4));
      g.setIndex(new BufferAttribute(p.position.length / 3 > 65535 ? new Uint32Array(p.index) : new Uint16Array(p.index), 1));
      (out[name] ??= {})[key] = g;
    }
    return out;
  }
  return { face, mesh, box, use, geometries, full: false };
}

/** Sutherland-Hodgman: keep the part of a convex 2D polygon where a*u + b*v <= c. */
export function cut(poly, a, b, c) {
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i], q = poly[(i + 1) % poly.length], dp = a * p[0] + b * p[1] - c, dq = a * q[0] + b * q[1] - c;
    if (dp <= 0) out.push(p);
    if (dp < 0 !== dq < 0 && dp !== dq) { const t = dp / (dp - dq); if (t > 0 && t < 1) out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); }
  }
  return out;
}
