import * as THREE from "three";

//#region ../src/gen/solidProbe.js
const cache = /* @__PURE__ */ new WeakMap();
function topology(geometry) {
	const p = geometry.attributes.position, idx = geometry.index;
	if (!p) return {
		closed: false,
		triangles: []
	};
	const old = cache.get(geometry);
	if (old && old.position === p && old.index === idx && old.pv === p.version && old.iv === (idx?.version ?? 0)) return old;
	const edges = /* @__PURE__ */ new Map(), triangles = [];
	const key = (v) => [
		v.x,
		v.y,
		v.z
	].map((n) => Math.round(n * 1e7)).join(",");
	for (let i = 0, n = idx ? idx.count : p.count; i + 2 < n; i += 3) {
		const t = new THREE.Triangle();
		[
			t.a,
			t.b,
			t.c
		].forEach((v, j) => v.fromBufferAttribute(p, idx ? idx.getX(i + j) : i + j));
		if (t.getArea() < 1e-12) continue;
		const keys = [
			key(t.a),
			key(t.b),
			key(t.c)
		];
		for (let j = 0; j < 3; j++) {
			const a = keys[j], b = keys[(j + 1) % 3], e = a < b ? `${a}|${b}` : `${b}|${a}`;
			edges.set(e, (edges.get(e) || 0) + 1);
		}
		triangles.push(t);
	}
	const value = {
		closed: edges.size > 0 && [...edges.values()].every((n) => n === 2),
		triangles,
		position: p,
		index: idx,
		pv: p.version,
		iv: idx?.version ?? 0
	};
	cache.set(geometry, value);
	return value;
}
function pointInsideClosedMesh(mesh, worldPoint) {
	if (Math.abs(mesh.matrixWorld.determinant()) < 1e-12) return false;
	const local = worldPoint.clone().applyMatrix4(mesh.matrixWorld.clone().invert());
	if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
	if (!mesh.geometry.boundingBox.containsPoint(local)) return false;
	const data = topology(mesh.geometry);
	if (!data.closed) return false;
	const ray = new THREE.Ray(local, new THREE.Vector3(1, .371390676, .21783012).normalize()), hit = new THREE.Vector3(), distances = [];
	for (const t of data.triangles) if (ray.intersectTriangle(t.a, t.b, t.c, false, hit)) distances.push(hit.distanceTo(local));
	distances.sort((a, b) => a - b);
	let crossings = 0, last = -Infinity;
	for (const distance of distances) if (distance - last > 1e-7) {
		crossings++;
		last = distance;
	}
	return crossings % 2 === 1;
}

//#endregion
export { pointInsideClosedMesh };