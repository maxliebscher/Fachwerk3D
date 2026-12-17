import * as T from "three";

//#region ../src/three/visibleJoinery.js
const roles = new Map(Object.entries({
	gefach: 1,
	einschub: 2,
	fuellholz: 3,
	strebe: 4,
	riegel: 5,
	bruestungsriegel: 5,
	sturzriegel: 5,
	fensterstaender: 6,
	fenster: 7,
	konsole: 7,
	staender: 8,
	giebelstaender: 8,
	eckstaender: 9,
	knagge: 9,
	raehm: 10,
	schwelle: 10,
	saumschwelle: 10,
	deckenbalken: 11,
	stichbalken: 11,
	gratstichbalken: 12,
	ortgang: 13
}));
const planeTolerance = 6e-6;
const cross = (a, b, c) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
const area = (p) => p.length > 2 ? Math.abs(p.slice(2).reduce((sum, c, i) => sum + cross(p[0], p[i + 1], c), 0)) : 0;
function subtract(poly, clip) {
	const outside = [];
	let rest = poly;
	for (let i = 0; i < 3; i++) {
		const a = clip[i], b = clip[(i + 1) % 3], keep = [], cut = [];
		for (let j = 0; j < rest.length; j++) {
			const v = rest[j], w = rest[(j + 1) % rest.length];
			const l = cross(a, b, v), r = cross(a, b, w);
			(l >= 0 ? keep : cut).push(v);
			if (l >= 0 !== r >= 0) {
				const t = l / (l - r);
				const point = {
					x: v.x + t * (w.x - v.x),
					y: v.y + t * (w.y - v.y),
					u: v.u + t * (w.u - v.u),
					v: v.v + t * (w.v - v.v)
				};
				keep.push(point);
				cut.push(point);
			}
		}
		if (area(keep) < 1e-11) return null;
		if (area(cut) > 1e-11) outside.push(cut);
		rest = keep;
	}
	return outside;
}
function partitionGeometry(source, cuts) {
	const out = new T.BufferGeometry(), indices = source.index;
	const ids = (i) => indices ? indices.getX(i) : i;
	const count = indices?.count ?? source.attributes.position.count;
	const pieces = [];
	for (let i = 0; i < count; i += 3) {
		const tri = cuts.get(i);
		if (!tri) {
			pieces.push([ids(i)], [ids(i + 1)], [ids(i + 2)]);
			continue;
		}
		const a = ids(i), b = ids(i + 1), c = ids(i + 2);
		for (const part of tri) for (let k = 2; k < part.length; k++) {
			const x = part[0], y = part[k - 1], z = part[k];
			if (Math.abs(cross(x, y, z)) < 1e-11) continue;
			for (const { u, v } of [
				x,
				y,
				z
			]) pieces.push([
				a,
				b,
				c,
				u,
				v
			]);
		}
	}
	const positions = source.attributes.position;
	const point = (p, [a, b, c, u, v]) => {
		p.fromBufferAttribute(positions, a);
		if (b !== void 0) for (let k = 0; k < 3; k++) {
			const s = p.getComponent(k);
			p.setComponent(k, Math.fround(s + (positions.getComponent(b, k) - s) * u + (positions.getComponent(c, k) - s) * v));
		}
		return p;
	};
	const tri = new T.Triangle();
	let end = 0;
	for (let i = 0; i < pieces.length; i += 3) {
		point(tri.a, pieces[i]);
		point(tri.b, pieces[i + 1]);
		point(tri.c, pieces[i + 2]);
		if (tri.getArea() === 0) continue;
		for (let k = 0; k < 3; k++) pieces[end++] = pieces[i + k];
	}
	pieces.length = end;
	for (const [name, attribute] of Object.entries(source.attributes)) {
		const size = attribute.itemSize, attr = new T.Float32BufferAttribute(pieces.length * size, size);
		for (let j = 0; j < pieces.length; j++) {
			const [a, b, c, u, v] = pieces[j];
			for (let k = 0; k < size; k++) {
				const start = attribute.getComponent(a, k);
				attr.setComponent(j, k, b === void 0 ? start : start + (attribute.getComponent(b, k) - start) * u + (attribute.getComponent(c, k) - start) * v);
			}
		}
		out.setAttribute(name, attr);
	}
	return out;
}
function visibleJoinery(root, { includeHidden = false } = {}) {
	root.updateMatrixWorld(true);
	const bins = /* @__PURE__ */ new Map(), parts = [], replacements = [];
	root[includeHidden ? "traverse" : "traverseVisible"]((m) => {
		if (!includeHidden && m.material?.visible === false) return;
		if (!m.isMesh || m.material?.side === T.BackSide || !roles.has(m.userData.kind) || m.userData.doorMovable || !m.material?.isMaterial || m.isInstancedMesh || m.isSkinnedMesh) return;
		const g = m.geometry;
		if (!g.attributes.position || g.drawRange.start !== 0 || g.drawRange.count < (g.index?.count ?? g.attributes.position.count)) return;
		if (Object.keys(g.morphAttributes).length || Object.keys(g.attributes).some((k) => ![
			"position",
			"normal",
			"uv",
			"color"
		].includes(k))) return;
		parts.push(m);
	});
	parts.sort((a, b) => roles.get(b.userData.kind) - roles.get(a.userData.kind));
	const n = new T.Vector3(), e = new T.Vector3();
	for (const mesh of parts) {
		const g = mesh.geometry, idx = g.index, pos = g.attributes.position;
		const p = Array.from({ length: pos.count }, (_, i) => new T.Vector3().fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld));
		const at = (i) => p[idx ? idx.getX(i) : i];
		const cuts = /* @__PURE__ */ new Map(), covers = /* @__PURE__ */ new Set(), orientation = Math.sign(mesh.matrixWorld.determinant());
		for (let i = 0, count = idx?.count ?? pos.count; i < count; i += 3) {
			const a = at(i), b = at(i + 1), c = at(i + 2);
			n.subVectors(b, a).cross(e.subVectors(c, a));
			if (n.lengthSq() < 1e-20) continue;
			n.normalize();
			const axis = Math.abs(n.x) > Math.abs(n.y) ? Math.abs(n.x) > Math.abs(n.z) ? 0 : 2 : Math.abs(n.y) > Math.abs(n.z) ? 1 : 2;
			const sign = Math.sign(n.getComponent(axis));
			n.multiplyScalar(sign);
			const h = n.dot(a), slot = Math.round(h * 100);
			const key = [
				Math.round(n.x * 100),
				Math.round(n.y * 100),
				Math.round(n.z * 100)
			].join("/") + "/";
			const x = (axis + 1) % 3, y = (axis + 2) % 3;
			const project = (pt, u, v) => ({
				x: pt.getComponent(x),
				y: pt.getComponent(y),
				u,
				v
			});
			const poly = [
				project(a, 0, 0),
				project(b, 1, 0),
				project(c, 0, 1)
			];
			const left = Math.min(...poly.map((v) => v.x)), right = Math.max(...poly.map((v) => v.x));
			const low = Math.min(...poly.map((v) => v.y)), high = Math.max(...poly.map((v) => v.y));
			const facing = mesh.material.side === T.DoubleSide ? 0 : sign * orientation;
			let pieces = [poly];
			for (let j = slot - 1; j <= slot + 1 && pieces.length; j++) {
				const candidates = bins.get(key + j);
				if (!candidates) continue;
				for (const q of candidates) {
					if (q.mesh === mesh || q.facing * facing < 0 || left >= q.right - planeTolerance || right <= q.left + planeTolerance || low >= q.high - planeTolerance || high <= q.low + planeTolerance) continue;
					if (Math.abs(q.n.dot(a) - q.h) > planeTolerance || Math.abs(q.n.dot(b) - q.h) > planeTolerance || Math.abs(q.n.dot(c) - q.h) > planeTolerance) continue;
					const next = [];
					for (const piece of pieces) {
						const result = subtract(piece, q.clip);
						if (result === null) next.push(piece);
						else {
							covers.add(q.mesh);
							next.push(...result);
						}
					}
					pieces = next;
					if (!pieces.length) break;
				}
			}
			if (pieces.length !== 1 || pieces[0] !== poly) cuts.set(i, pieces);
			if (!pieces.length) continue;
			if (!bins.has(key + slot)) bins.set(key + slot, []);
			bins.get(key + slot).push({
				mesh,
				n: n.clone(),
				h,
				left,
				right,
				low,
				high,
				facing,
				clip: cross(...poly) > 0 ? poly : [
					poly[0],
					poly[2],
					poly[1]
				]
			});
		}
		if (cuts.size) replacements.push({
			mesh,
			source: g,
			surface: partitionGeometry(g, cuts),
			covers: [...covers]
		});
	}
	return replacements;
}

//#endregion
export { visibleJoinery };