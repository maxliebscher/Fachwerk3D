import { machinedOrthogonalStock } from "./machinedStock.js";
import * as THREE from "three";

//#region ../src/gen/stairFootSeats.js
const cleanZero = (value) => Object.is(value, -0) ? 0 : value;
const pointKey = (point) => point.map((value) => cleanZero(value)).join(",");
const edgeKey = (a, b) => a < b ? `${a}|${b}` : `${b}|${a}`;
function readVertex(geometry, index, attributes, plane) {
	const p = geometry.attributes.position;
	const position = [
		p.getX(index),
		p.getY(index),
		p.getZ(index)
	];
	const id = `v:${pointKey(position)}`;
	const values = {};
	for (const [name, attribute] of attributes) {
		const start = index * attribute.itemSize;
		values[name] = Array.from(attribute.array.slice(start, start + attribute.itemSize));
	}
	const distance = plane[0] * position[0] + plane[1] * position[1] + plane[2] * position[2] + plane[3];
	return {
		id,
		position,
		values,
		distance,
		onPlane: distance === 0
	};
}
function interpolateAttributes(a, b, t, attributes) {
	const values = {};
	for (const [name] of attributes) values[name] = a.values[name].map((value, component) => value + (b.values[name][component] - value) * t);
	return values;
}
function triangleIsDegenerate(a, b, c) {
	const ab = new THREE.Vector3(...b.position).sub(new THREE.Vector3(...a.position));
	const ac = new THREE.Vector3(...c.position).sub(new THREE.Vector3(...a.position));
	return ab.cross(ac).lengthSq() === 0;
}
function capMaterialIndex(normal) {
	const axes = [
		Math.abs(normal[0]),
		Math.abs(normal[1]),
		Math.abs(normal[2])
	];
	const axis = axes.indexOf(Math.max(...axes));
	return axis * 2 + (normal[axis] < 0 ? 1 : 0);
}
function ringNormal(ring) {
	const normal = [
		0,
		0,
		0
	];
	for (let i = 0; i < ring.length; i++) {
		const a = ring[i].position, b = ring[(i + 1) % ring.length].position;
		normal[0] += a[1] * b[2] - a[2] * b[1];
		normal[1] += a[2] * b[0] - a[0] * b[2];
		normal[2] += a[0] * b[1] - a[1] * b[0];
	}
	return normal;
}
function capCenter(ring, attributes, capNormal) {
	const position = [
		0,
		0,
		0
	];
	for (const vertex of ring) for (let axis = 0; axis < 3; axis++) position[axis] += vertex.position[axis] / ring.length;
	const values = {};
	for (const [name, attribute] of attributes) if (name === "normal" && attribute.itemSize === 3) values[name] = [...capNormal];
	else if (name === "uv" && attribute.itemSize === 2) values[name] = [position[0], position[2]];
	else {
		const average = Array(attribute.itemSize).fill(0);
		for (const vertex of ring) for (let component = 0; component < attribute.itemSize; component++) average[component] += vertex.values[name][component] / ring.length;
		values[name] = average;
	}
	return {
		id: `center:${pointKey(position)}`,
		position,
		values,
		distance: 0,
		onPlane: true
	};
}
function orderedCapRing(points, edges) {
	const adjacency = new Map([...points.keys()].map((id) => [id, /* @__PURE__ */ new Set()]));
	for (const [a, b] of edges.values()) {
		adjacency.get(a.id)?.add(b.id);
		adjacency.get(b.id)?.add(a.id);
	}
	const invalid = [...adjacency].map(([id, neighbors]) => ({
		id,
		degree: neighbors.size
	})).filter((entry) => entry.degree !== 2);
	if (invalid.length) throw new Error(`Stair foot cut cap is not a single cycle: ${JSON.stringify(invalid)}`);
	const start = [...points.keys()].sort()[0];
	const ring = [points.get(start)];
	let previous = null, current = start;
	while (true) {
		const next = [...adjacency.get(current)].sort().find((id) => id !== previous);
		if (next === start) break;
		if (ring.some((vertex) => vertex.id === next)) throw new Error("Stair foot cut cap boundary revisits a vertex");
		ring.push(points.get(next));
		previous = current;
		current = next;
		if (ring.length > points.size) throw new Error("Stair foot cut cap boundary did not close");
	}
	if (ring.length !== points.size) throw new Error(`Stair foot cut has ${points.size - ring.length} boundary vertex/vertices outside its cap loop`);
	if (ring.length < 3) throw new Error("Stair foot cut cap has fewer than three boundary vertices");
	return ring;
}
function clipStairWangeBelowWorldY(mesh, floorTopWorldY) {
	if (!mesh?.isMesh || mesh.geometry?.type !== "BoxGeometry") throw new Error("Stair foot clipping requires the actual BoxGeometry mesh");
	if (!Number.isFinite(floorTopWorldY)) throw new Error("Invalid stair floor top");
	if (mesh.geometry.morphAttributes && Object.keys(mesh.geometry.morphAttributes).length) throw new Error("Stair foot clipping does not support morph attributes");
	mesh.updateWorldMatrix(true, false);
	const source = mesh.geometry;
	const position = source.attributes.position;
	const attributes = Object.entries(source.attributes);
	if (!position || position.itemSize !== 3 || attributes.some(([, attribute]) => attribute.isInterleavedBufferAttribute || attribute.normalized || !(attribute.array instanceof Float32Array))) throw new Error("Stair foot clipping requires ordinary Float32 box attributes");
	const e = mesh.matrixWorld.elements;
	const plane = [
		e[1],
		e[5],
		e[9],
		e[13] - floorTopWorldY
	];
	const vertexCache = /* @__PURE__ */ new Map();
	const intersectionPositions = /* @__PURE__ */ new Map();
	const original = (index) => {
		if (!vertexCache.has(index)) vertexCache.set(index, readVertex(source, index, attributes, plane));
		return vertexCache.get(index);
	};
	const crossing = (a, b) => {
		if (a.distance === 0) return {
			...a,
			onPlane: true
		};
		if (b.distance === 0) return {
			...b,
			onPlane: true
		};
		const key = edgeKey(a.id, b.id);
		const t = a.distance / (a.distance - b.distance);
		if (!intersectionPositions.has(key)) intersectionPositions.set(key, a.position.map((value, axis) => value + (b.position[axis] - value) * t));
		return {
			id: `e:${key}`,
			position: intersectionPositions.get(key),
			values: interpolateAttributes(a, b, t, attributes),
			distance: 0,
			onPlane: true
		};
	};
	const index = source.index;
	const indexCount = index ? index.count : position.count;
	const drawStart = source.drawRange.start ?? 0;
	const drawCount = Number.isFinite(source.drawRange.count) ? source.drawRange.count : indexCount - drawStart;
	const drawEnd = Math.min(indexCount, drawStart + drawCount);
	const groups = source.groups.length ? source.groups : [{
		start: drawStart,
		count: drawCount,
		materialIndex: 0
	}];
	if (drawStart !== 0 || drawCount !== indexCount || indexCount % 3) throw new Error("Stair foot source draw range must cover every triangle");
	const coverage = new Uint8Array(indexCount / 3);
	for (const group of groups) {
		if (!Number.isInteger(group.start) || !Number.isInteger(group.count) || group.start < 0 || group.count < 0 || group.start + group.count > indexCount || group.start % 3 || group.count % 3) throw new Error("Invalid stair foot source group range");
		for (let cursor = group.start; cursor < group.start + group.count; cursor += 3) if (coverage[cursor / 3]++) throw new Error("Stair foot source groups overlap");
	}
	if (coverage.some((count) => count !== 1)) throw new Error("Stair foot source groups omit triangles");
	const triangles = [];
	const boundaryPoints = /* @__PURE__ */ new Map();
	const boundaryEdges = /* @__PURE__ */ new Map();
	let hasAbove = false, hasBelow = false;
	for (const group of groups) {
		const first = Math.max(drawStart, group.start), end = Math.min(drawEnd, group.start + group.count);
		if (first % 3 || end % 3) throw new Error("Stair foot source groups do not align with triangle boundaries");
		for (let cursor = first; cursor + 2 < end; cursor += 3) {
			const vertices = [
				0,
				1,
				2
			].map((offset) => original(index ? index.getX(cursor + offset) : cursor + offset));
			vertices.forEach((vertex) => {
				if (vertex.distance < 0) hasBelow = true;
				else hasAbove = true;
			});
			const polygon = [];
			let previous = vertices.at(-1), previousInside = previous.distance >= 0;
			for (const current of vertices) {
				const currentInside = current.distance >= 0;
				if (previousInside && currentInside) polygon.push(current);
				else if (previousInside && !currentInside) polygon.push(crossing(previous, current));
				else if (!previousInside && currentInside) polygon.push(crossing(previous, current), current);
				previous = current;
				previousInside = currentInside;
			}
			const cleanPolygon = [];
			for (const vertex of polygon) if (!cleanPolygon.length || cleanPolygon.at(-1).id !== vertex.id) cleanPolygon.push(vertex);
			if (cleanPolygon.length > 1 && cleanPolygon[0].id === cleanPolygon.at(-1).id) cleanPolygon.pop();
			if (cleanPolygon.length >= 3) for (let i = 1; i + 1 < cleanPolygon.length; i++) {
				const tri = [
					cleanPolygon[0],
					cleanPolygon[i],
					cleanPolygon[i + 1]
				];
				if (!triangleIsDegenerate(...tri)) triangles.push({
					vertices: tri,
					materialIndex: group.materialIndex ?? 0
				});
			}
			for (let i = 0; i < cleanPolygon.length; i++) {
				const a = cleanPolygon[i], b = cleanPolygon[(i + 1) % cleanPolygon.length];
				if (!a.onPlane || !b.onPlane || a.id === b.id) continue;
				boundaryPoints.set(a.id, a);
				boundaryPoints.set(b.id, b);
				boundaryEdges.set(edgeKey(a.id, b.id), [a, b]);
			}
		}
	}
	if (!hasBelow || !hasAbove) throw new Error(`Stair foot plane does not cross the stringer (below=${hasBelow}, above=${hasAbove})`);
	let ring = orderedCapRing(boundaryPoints, boundaryEdges);
	const capNormal = [
		-plane[0],
		-plane[1],
		-plane[2]
	];
	const normalLength = Math.hypot(...capNormal);
	if (!(normalLength > 0)) throw new Error("Stair foot plane has no normal");
	for (let axis = 0; axis < 3; axis++) capNormal[axis] /= normalLength;
	const orientation = ringNormal(ring).reduce((sum, value, axis) => sum + value * capNormal[axis], 0);
	if (orientation === 0) throw new Error("Stair foot cap boundary has zero projected area");
	if (orientation < 0) ring = [...ring].reverse();
	const center = capCenter(ring, attributes, capNormal);
	const capIndex = capMaterialIndex(capNormal);
	const capVertex = (vertex) => ({
		...vertex,
		values: {
			...vertex.values,
			...source.attributes.normal ? { normal: [...capNormal] } : {},
			...source.attributes.uv ? { uv: [vertex.position[0], vertex.position[2]] } : {}
		}
	});
	for (let i = 0; i < ring.length; i++) {
		const tri = [
			center,
			capVertex(ring[i]),
			capVertex(ring[(i + 1) % ring.length])
		];
		if (triangleIsDegenerate(...tri)) throw new Error(`Stair foot cap contains a degenerate fan triangle at boundary edge ${i}`);
		triangles.push({
			vertices: tri,
			materialIndex: capIndex
		});
	}
	if (!triangles.length) throw new Error("Stair foot clipping removed the entire stringer");
	const result = new THREE.BufferGeometry();
	result.name = source.name;
	result.userData = structuredClone(source.userData ?? {});
	for (const [name, attribute] of attributes) {
		const values = [];
		for (const triangle of triangles) for (const vertex of triangle.vertices) values.push(...name === "position" ? vertex.position : vertex.values[name]);
		result.setAttribute(name, new THREE.BufferAttribute(new Float32Array(values), attribute.itemSize, false));
	}
	let start = 0, activeMaterial = triangles[0].materialIndex;
	for (let i = 0; i < triangles.length; i++) if (triangles[i].materialIndex !== activeMaterial) {
		result.addGroup(start, i * 3 - start, activeMaterial);
		start = i * 3;
		activeMaterial = triangles[i].materialIndex;
	}
	result.addGroup(start, triangles.length * 3 - start, activeMaterial);
	result.computeBoundingBox();
	result.computeBoundingSphere();
	return {
		geometry: result,
		sourceTriangleCount: indexCount / 3,
		resultTriangleCount: triangles.length,
		cutBoundaryVertexCount: ring.length,
		cutBoundarySegmentCount: boundaryEdges.size,
		sharedIntersectionCount: intersectionPositions.size,
		capLoopLocal: ring.map((vertex) => vertex.position.map(Math.fround)),
		capCenterLocal: center.position.map(Math.fround),
		localPlane: [...plane],
		worldY: floorTopWorldY
	};
}
const stairEndPlans = /* @__PURE__ */ new WeakMap();
const stairEndCompiles = /* @__PURE__ */ new WeakMap();
const installedStairFlights = /* @__PURE__ */ new WeakMap();
const installedReturnStairs = /* @__PURE__ */ new WeakMap();
function stairWorldPoints(mesh) {
	mesh.updateWorldMatrix(true, false, true);
	const p = mesh.geometry?.attributes?.position;
	if (!p || p.itemSize !== 3) throw Error("Stair source has no actual position payload");
	return Array.from({ length: p.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(p, i).applyMatrix4(mesh.matrixWorld));
}
function stairBox(mesh) {
	const points = stairWorldPoints(mesh), levels = [
		0,
		1,
		2
	].map((k) => [...new Set(points.map((p) => p.getComponent(k)))].sort((a, b) => a - b));
	if (levels.some((a) => a.length !== 2) || new Set(points.map((p) => p.toArray().join(","))).size !== 8) throw Error("The stair end receiver must be an actual cardinal eight-corner source " + mesh.name);
	return {
		min: levels.map((a) => a[0]),
		max: levels.map((a) => a[1])
	};
}
function stairSourceSignature(mesh) {
	return JSON.stringify({
		geometry: mesh.geometry.uuid,
		attributes: Object.entries(mesh.geometry.attributes).map(([key, a]) => [
			key,
			a.itemSize,
			a.normalized,
			Array.from(a.array)
		]),
		index: mesh.geometry.index ? Array.from(mesh.geometry.index.array) : null,
		groups: mesh.geometry.groups,
		matrix: mesh.matrixWorld.toArray(),
		data: mesh.userData,
		material: Array.isArray(mesh.material) ? mesh.material.map((m) => m.uuid) : mesh.material.uuid
	});
}
function stairTriangles(mesh) {
	const p = stairWorldPoints(mesh), ix = mesh.geometry.index, rows = [];
	for (let i = 0; i < (ix?.count ?? p.length); i += 3) {
		const points = [
			0,
			1,
			2
		].map((k) => p[ix ? ix.getX(i + k) : i + k]), normal = new THREE.Vector3().subVectors(points[1], points[0]).cross(new THREE.Vector3().subVectors(points[2], points[0]));
		if (normal.lengthSq()) rows.push({
			ordinal: i / 3,
			points,
			normal: normal.normalize()
		});
	}
	return rows;
}
function stairHull(points) {
	const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]), sorted = [...new Map(points.map((p) => [p.join(","), p])).values()].sort((a, b) => a[0] - b[0] || a[1] - b[1]), half = (rows) => {
		const h = [];
		for (const p of rows) {
			while (h.length > 1 && cross(h.at(-2), h.at(-1), p) <= 0) h.pop();
			h.push(p);
		}
		return h;
	};
	return [...half(sorted).slice(0, -1), ...half([...sorted].reverse()).slice(0, -1)];
}
function stairClip(poly, axis, value, sign) {
	const out = [];
	for (let i = 0; i < poly.length; i++) {
		const a = poly[(i + poly.length - 1) % poly.length], b = poly[i], da = (a[axis] - value) * sign, db = (b[axis] - value) * sign;
		if (da >= 0 !== db >= 0) {
			const t = da / (da - db), p = a.map((v, k) => v + t * (b[k] - v));
			p[axis] = value;
			out.push(p);
		}
		if (db >= 0) out.push(b);
	}
	return out;
}
function stairSectionAtY(poly, y) {
	const zs = [];
	for (let i = 0; i < poly.length; i++) {
		const a = poly[i], b = poly[(i + 1) % poly.length];
		if (a[1] === y) zs.push(a[0]);
		if (a[1] < y && b[1] > y || a[1] > y && b[1] < y) zs.push(a[0] + (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]));
	}
	if (!zs.length) return null;
	return [Math.min(...zs), Math.max(...zs)];
}
function stairPrism(box, origin) {
	const lo = box.min.map((v, k) => v - origin[k]), hi = box.max.map((v, k) => v - origin[k]);
	return {
		outline: [
			[lo[0], lo[2]],
			[hi[0], lo[2]],
			[hi[0], hi[2]],
			[lo[0], hi[2]]
		],
		bottom: lo[1],
		top: hi[1]
	};
}
function stairBoxVolume(box) {
	return box.max.reduce((v, p, i) => v * (p - box.min[i]), 1);
}
function stairStockLedger(partition, originalSourceM3 = 0) {
	return {
		sourceModel: "explicit-local-Float32-orthogonal-source-grid",
		originalSourceM3,
		authoredSourceM3: partition.sourceVolume,
		plannedKeptM3: partition.retainedVolume,
		plannedRemovedM3: partition.removedVolume,
		sourceBalanceErrorM3: Math.abs(partition.sourceVolume - partition.retainedVolume - partition.removedVolume),
		sourceEvolutionDeltaM3: partition.sourceVolume - originalSourceM3,
		originalMaterialExactParityClaim: false
	};
}
function stairClosedBody(mesh) {
	const p = mesh.geometry.attributes.position, ix = mesh.geometry.index, count = (ix?.count ?? p.count) / 3, parents = Array.from({ length: count }, (_, i) => i), edges = /* @__PURE__ */ new Map();
	let volume = 0, zeroFaces = 0;
	const root = (i) => {
		while (parents[i] !== i) {
			parents[i] = parents[parents[i]];
			i = parents[i];
		}
		return i;
	};
	for (let i = 0; i < count; i++) {
		const v = [
			0,
			1,
			2
		].map((k) => new THREE.Vector3().fromBufferAttribute(p, ix ? ix.getX(i * 3 + k) : i * 3 + k));
		if (!v[1].clone().sub(v[0]).cross(v[2].clone().sub(v[0])).lengthSq()) zeroFaces++;
		volume += v[0].dot(v[1].clone().cross(v[2])) / 6;
		for (let k = 0; k < 3; k++) {
			const a = v[k].toArray().map(cleanZero).join(","), b = v[(k + 1) % 3].toArray().map(cleanZero).join(","), key = [a, b].sort().join("|"), edge = edges.get(key) ?? {
				count: 0,
				direction: 0,
				first: i
			};
			edge.count++;
			edge.direction += a < b ? 1 : -1;
			if (edge.count === 2) parents[root(i)] = root(edge.first);
			edges.set(key, edge);
		}
	}
	const invalidEdges = [...edges.values()].filter((e) => e.count !== 2 || e.direction !== 0).length, components = new Set(parents.map((_, i) => root(i))).size, signedVolumeM3 = volume * mesh.matrixWorld.determinant();
	return {
		closed: count > 0 && !invalidEdges,
		components,
		invalidEdges,
		zeroFaces,
		signedVolumeM3,
		passed: count > 0 && !invalidEdges && !zeroFaces && components === 1 && signedVolumeM3 > 0
	};
}
function stairHeadNotchedProfile(poly, z, y) {
	const segments = [], same = (a, b) => a[0] === b[0] && a[1] === b[1];
	for (let i = 0; i < poly.length; i++) {
		const a = poly[i], b = poly[(i + 1) % poly.length], ts = [0, 1];
		for (const [axis, value] of [[0, z], [1, y]]) if (b[axis] !== a[axis]) {
			const t = (value - a[axis]) / (b[axis] - a[axis]);
			if (t > 0 && t < 1) ts.push(t);
		}
		ts.sort((a, b) => a - b);
		const points = ts.map((t) => {
			if (t === 0) return a.slice();
			if (t === 1) return b.slice();
			const p = a.map((v, k) => v + t * (b[k] - v));
			for (const [axis, value] of [[0, z], [1, y]]) if (b[axis] !== a[axis] && t === (value - a[axis]) / (b[axis] - a[axis])) p[axis] = value;
			return p;
		});
		for (let k = 0; k + 1 < points.length; k++) {
			const p = points[k], q = points[k + 1], m = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
			if ((m[0] >= z || m[1] >= y) && !same(p, q)) segments.push([p, q]);
		}
	}
	const gaps = segments.flatMap((s, i) => same(s[1], segments[(i + 1) % segments.length][0]) ? [] : [i]);
	if (!gaps.length) return poly.map((p) => p.slice());
	if (gaps.length !== 1) throw Error("Stair head notch does not form one finite external profile cut");
	const first = (gaps[0] + 1) % segments.length, out = [];
	for (let k = 0; k < segments.length; k++) {
		const [a, b] = segments[(first + k) % segments.length];
		if (!out.length) out.push(a);
		out.push(b);
	}
	const corner = [z, y];
	if (poly.every((a, i) => {
		const b = poly[(i + 1) % poly.length];
		return (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (z - a[0]) >= 0;
	})) out.push(corner);
	return out.filter((p, i) => !same(p, out[(i + 1) % out.length]));
}
function stairStringerHousingGeometry(row, origin, side) {
	const profile = row.headNotch ? stairHeadNotchedProfile(row.profileWorldZY, row.headNotch.z1, row.headNotch.y1) : row.profileWorldZY, holes = row.treadSeats.map((s) => [
		[s.pocket.min[2], s.pocket.min[1]],
		[s.pocket.max[2], s.pocket.min[1]],
		[s.pocket.max[2], s.pocket.max[1]],
		[s.pocket.min[2], s.pocket.max[1]]
	]), positions = [];
	if (row.headNotch) {
		for (const h of holes) for (const p of h) if (!row.profileWorldZY.every((a, i) => {
			const b = row.profileWorldZY[(i + 1) % row.profileWorldZY.length];
			return (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) > 0;
		}) || p[0] < row.headNotch.z1 && p[1] < row.headNotch.y1) throw Error("A finite stair housing reaches an external stringer boundary");
	}
	const triangle = (a, b, c) => positions.push(...[
		a,
		b,
		c
	].flatMap((p) => p.map((v, k) => v - origin[k]))), point = (x, p) => [
		x,
		p[1],
		p[0]
	], cap = (x, outline, cutouts, sign) => {
		const contour = outline.map((p) => new THREE.Vector2(...p)), hs = cutouts.map((h) => h.slice().reverse().map((p) => new THREE.Vector2(...p))), flat = [...outline, ...cutouts.flatMap((h) => h.slice().reverse())], triangles = THREE.ShapeUtils.triangulateShape(contour, hs);
		if (!triangles.length) throw Error("Stair profile cap has no finite triangulation");
		for (const ids of triangles) {
			const p = ids.map((i) => point(x, flat[i]));
			if (sign > 0) p.reverse();
			triangle(...p);
		}
	}, walls = (outline, x0, x1, inward = false) => {
		for (let i = 0; i < outline.length; i++) {
			const a = outline[i], b = outline[(i + 1) % outline.length], p = [
				point(x0, a),
				point(x1, a),
				point(x1, b),
				point(x0, b)
			];
			if (inward) p.reverse();
			triangle(p[0], p[1], p[2]);
			triangle(p[0], p[2], p[3]);
		}
	};
	const [x0, x1] = row.xRangeM, opening = side === 0 ? x1 : x0;
	cap(side === 0 ? x0 : x1, profile, [], side === 0 ? -1 : 1);
	cap(opening, profile, holes, side === 0 ? 1 : -1);
	walls(profile, x0, x1);
	for (let i = 0; i < holes.length; i++) {
		const pocket = row.treadSeats[i].pocket, back = side === 0 ? pocket.min[0] : pocket.max[0];
		cap(back, holes[i], [], side === 0 ? 1 : -1);
		walls(holes[i], Math.min(opening, back), Math.max(opening, back), true);
	}
	const geometry = new THREE.BufferGeometry();
	geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
	geometry.computeBoundingBox();
	geometry.computeBoundingSphere();
	const area = (poly) => Math.abs(poly.reduce((s, a, i) => {
		const b = poly[(i + 1) % poly.length];
		return s + a[0] * b[1] - a[1] * b[0];
	}, 0) / 2);
	return {
		geometry,
		volume: area(profile) * (x1 - x0) - row.treadSeats.reduce((s, r) => s + (r.pocket.max[0] - r.pocket.min[0]) * (r.pocket.max[1] - r.pocket.min[1]) * (r.pocket.max[2] - r.pocket.min[2]), 0),
		profileVertexCount: profile.length,
		blindHousingCount: holes.length,
		positiveSourceFacesDiscarded: false
	};
}
function stairMappedGeometry(geometry, source, matrix, grain) {
	const g = geometry.index ? geometry.toNonIndexed() : geometry.clone(), p = g.attributes.position, normals = [], uv = [], sourceRows = source ? stairTriangles(source).map((row) => ({
		...row,
		uv: row.points.map((_, k) => {
			const index = source.geometry.index?.getX(row.ordinal * 3 + k) ?? row.ordinal * 3 + k, a = source.geometry.attributes.uv;
			return new THREE.Vector2(a.getX(index), a.getY(index));
		})
	})) : [], axis = new THREE.Vector3(...grain).normalize(), anchor = source?.userData.a ? new THREE.Vector3(...source.userData.a) : new THREE.Vector3().setFromMatrixPosition(matrix);
	for (let i = 0; i < p.count; i += 3) {
		const local = [
			0,
			1,
			2
		].map((k) => new THREE.Vector3().fromBufferAttribute(p, i + k)), world = local.map((v) => v.clone().applyMatrix4(matrix)), normal = world[1].clone().sub(world[0]).cross(world[2].clone().sub(world[0])).normalize();
		if (!normal.lengthSq()) throw Error("Stair end output contains a zero-area face");
		const inherited = sourceRows.find((row) => row.normal.dot(normal) > .999999 && world.every((v) => Math.abs(v.clone().sub(row.points[0]).dot(row.normal)) < 1e-7)), u = axis.clone().addScaledVector(normal, -axis.dot(normal));
		if (u.lengthSq() < 1e-12) u.set(1, 0, 0).addScaledVector(normal, -normal.x);
		if (u.lengthSq() < 1e-12) u.set(0, 0, 1).addScaledVector(normal, -normal.z);
		u.normalize();
		const v = new THREE.Vector3().crossVectors(normal, u).normalize(), localNormal = local[1].clone().sub(local[0]).cross(local[2].clone().sub(local[0])).normalize();
		for (const point of world) {
			normals.push(...localNormal.toArray());
			if (inherited) {
				const bary = new THREE.Triangle(...inherited.points).getBarycoord(point, new THREE.Vector3());
				uv.push(inherited.uv[0].x * bary.x + inherited.uv[1].x * bary.y + inherited.uv[2].x * bary.z, inherited.uv[0].y * bary.x + inherited.uv[1].y * bary.y + inherited.uv[2].y * bary.z);
			} else {
				const d = point.clone().sub(anchor);
				uv.push(d.dot(u), d.dot(v));
			}
		}
	}
	g.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
	g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
	g.clearGroups();
	g.computeBoundingBox();
	g.computeBoundingSphere();
	return g;
}
function planReturnStairStringer(source, { atMiddleFoot, seatY, headerZ0, headerZ1, middleEdgeZ, lowerY, upperEdgeZ, lowerBearingEndZ, headReceiver, extensionM = .12 }) {
	if (!source?.isMesh || source.geometry.type !== "BoxGeometry" || typeof atMiddleFoot !== "boolean" || ![
		seatY,
		headerZ0,
		headerZ1,
		middleEdgeZ,
		lowerY,
		upperEdgeZ,
		extensionM
	].every(Number.isFinite) || headerZ0 >= middleEdgeZ || middleEdgeZ >= headerZ1 || middleEdgeZ >= upperEdgeZ || extensionM <= 0 || lowerBearingEndZ !== void 0 && !Number.isFinite(lowerBearingEndZ)) throw Error("A return-stair stringer needs its actual rectangular stock and finite middle support planes");
	const world = source.matrixWorld;
	source.updateWorldMatrix(true, false, true);
	const local = new THREE.Box3().setFromBufferAttribute(source.geometry.attributes.position), span = local.getSize(new THREE.Vector3());
	if (!(span.x > 0 && span.y > 0 && span.z > 0)) throw Error("Return-stair stringer stock is empty");
	const xBounds = new THREE.Box3().setFromObject(source, true);
	let profile = stairHull([atMiddleFoot ? local.min.x - extensionM / new THREE.Vector3().setFromMatrixColumn(world, 0).length() : local.min.x, local.max.x].flatMap((x) => [local.min.y, local.max.y].map((y) => new THREE.Vector3(x, y, (local.min.z + local.max.z) / 2).applyMatrix4(world))).map((p) => [p.z, p.y]));
	if (atMiddleFoot) {
		profile = stairClip(profile, 1, seatY, 1);
		profile = stairClip(profile, 0, upperEdgeZ, -1);
		if (headReceiver) profile = stairHeadNotchedProfile(profile.map(([z, y]) => [-z, y]).reverse(), -headReceiver.front, headReceiver.seatY).map(([z, y]) => [-z, y]).reverse();
	} else {
		if (profile.some((point) => point[0] < headerZ0)) throw Error("Return-stair head extends beyond its middle receiver");
		if (lowerBearingEndZ !== void 0) profile = stairHull([
			...profile,
			[lowerBearingEndZ, lowerY],
			[lowerBearingEndZ, lowerY + .03]
		]);
		profile = stairHeadNotchedProfile(profile, headerZ1, seatY);
		profile = stairClip(profile, 1, lowerY, 1);
	}
	profile = stairClip(profile, 0, middleEdgeZ, 1);
	profile = profile.filter((point, i) => {
		const next = profile[(i + 1) % profile.length];
		return point[0] !== next[0] || point[1] !== next[1];
	});
	if (profile.length < 3 || !(xBounds.max.x > xBounds.min.x)) throw Error("Return-stair stringer lacks a positive fitted profile");
	const origin = [
		xBounds.min.x,
		seatY,
		middleEdgeZ
	], matrixWorld = new THREE.Matrix4().makeTranslation(...origin);
	return {
		source,
		profileWorldZY: profile,
		xRangeM: [xBounds.min.x, xBounds.max.x],
		origin,
		matrixWorld,
		treadSeats: []
	};
}
function buildReturnStairHeadReceiver(kit, { floorIdx, upperY, upperFloor, hole, topTread, stringers }) {
	kit.group.updateMatrixWorld(true);
	const edge = hole.z1, candidates = kit.group.children.filter((mesh) => {
		const d = mesh.userData;
		return mesh.isMesh && d.kind === "wechsel" && d.joist === true && d.ceilingOf === floorIdx && d.a && d.b && d.a[0] === d.b[0] && d.a[1] === d.b[1];
	}).map((mesh) => ({
		mesh,
		stock: stairBox(mesh)
	}));
	const crossesEdge = ({ stock }) => stock.min[2] < edge && stock.max[2] > edge, left = candidates.filter((row) => crossesEdge(row) && Math.abs(row.stock.max[0] - hole.x0) < 1e-6), right = candidates.filter((row) => crossesEdge(row) && Math.abs(row.stock.min[0] - hole.x1) < 1e-6);
	if (left.length !== 1 || right.length !== 1) return null;
	const ends = [left[0], right[0]], inside = [left[0].stock.max[0], right[0].stock.min[0]], floorBottom = Math.min(new THREE.Box3().setFromObject(upperFloor, true).min.y, ...ends.map((row) => row.stock.max[1])), bottom = Math.max(...ends.map((row) => row.stock.min[1])), endY = (floorBottom + bottom) / 2, seatY = floorBottom - .08, thickness = Math.min(...ends.map((row) => row.stock.max[0] - row.stock.min[0])), front = edge - thickness, entry = .04025, fit = 25e-5, tread = stairBox(topTread), xMin = inside[0] - entry, xMax = inside[1] + entry;
	if (Math.abs(upperY - tread.max[1]) > 1e-6 || Math.abs(upperY - floorBottom - .035) > 1e-6 || seatY - bottom < .04 || thickness - entry - fit < .04 || ends.some(({ stock }) => stock.min[2] > front - fit || stock.max[2] < edge + fit)) return null;
	const stringerBoxes = stringers.map((source) => new THREE.Box3().setFromObject(source, true)), blank = {
		min: [
			xMin,
			bottom,
			front
		],
		max: [
			xMax,
			floorBottom,
			edge
		]
	}, reliefs = [
		{
			min: [
				xMin,
				bottom,
				front
			],
			max: [
				inside[0],
				endY,
				edge
			]
		},
		{
			min: [
				inside[1],
				bottom,
				front
			],
			max: [
				xMax,
				endY,
				edge
			]
		},
		{
			min: [
				tread.min[0],
				tread.min[1],
				front
			],
			max: [
				tread.max[0],
				floorBottom + .001,
				edge
			]
		},
		...stringerBoxes.map((box) => ({
			min: [
				box.min.x - fit,
				seatY,
				front
			],
			max: [
				box.max.x + fit,
				floorBottom + .001,
				edge
			]
		}))
	], origin = [
		(inside[0] + inside[1]) / 2,
		floorBottom,
		edge
	], pose = new THREE.Matrix4().makeTranslation(...origin);
	const cutStock = (stock, tools, source, grain) => {
		const { geometry } = machinedOrthogonalStock(stairPrism(stock, origin), tools.map((tool) => stairPrism(tool, origin)));
		try {
			return stairMappedGeometry(geometry, source, pose, grain);
		} finally {
			geometry.dispose();
		}
	};
	const header = new THREE.Mesh(cutStock(blank, reliefs, null, [
		1,
		0,
		0
	]), ends[0].mesh.material), replacements = [];
	try {
		for (const [i, { mesh, stock }] of ends.entries()) {
			const geometry = cutStock(stock, [{
				min: [
					i === 0 ? xMin - fit : stock.min[0],
					endY,
					front - fit
				],
				max: [
					i === 0 ? stock.max[0] : xMax + fit,
					floorBottom + .001,
					edge + fit
				]
			}], mesh, [
				0,
				0,
				1
			]);
			geometry.applyMatrix4(mesh.matrixWorld.clone().invert().multiply(pose));
			replacements.push({
				mesh,
				geometry
			});
		}
	} catch (error) {
		header.geometry.dispose();
		for (const replacement of replacements) replacement.geometry.dispose();
		throw error;
	}
	const centerY = (bottom + floorBottom) / 2, centerZ = (front + edge) / 2;
	header.position.fromArray(origin);
	kit.add(header, {
		kind: "wechsel",
		label: "Kopfwechsel der zweiläufigen Treppe",
		returnStair: true,
		floorIdx,
		ceilingOf: floorIdx,
		joist: true,
		a: [
			xMin,
			centerY,
			centerZ
		],
		b: [
			xMax,
			centerY,
			centerZ
		]
	});
	for (const { mesh, geometry } of replacements) {
		mesh.geometry = geometry;
		delete mesh.userData.beamWorldUvSource;
	}
	return {
		front,
		seatY,
		header,
		sideTrimmers: ends.map((row) => row.mesh)
	};
}
function returnStairTreadSeat(row, box, side) {
	const tenonDepth = .0095, fit = 25e-5, height = .02, margin = .005;
	const { profileWorldZY, xRangeM } = row, y0 = box.min[1], y1 = y0 + height + fit;
	const ranges = [
		y0,
		y1,
		...profileWorldZY.filter((p) => p[1] > y0 && p[1] < y1).map((p) => p[1])
	].map((y) => stairSectionAtY(profileWorldZY, y)), z0 = Math.max(box.min[2], ...ranges.map((r) => r?.[0] ?? Infinity)) + margin, z1 = Math.min(box.max[2], ...ranges.map((r) => r?.[1] ?? -Infinity)) - margin;
	const left = side === 0, inner = left ? xRangeM[1] : xRangeM[0], edge = box[left ? "min" : "max"][0];
	if (z1 - z0 < .04 || xRangeM[1] - xRangeM[0] - tenonDepth - fit < .04 || Math.abs(inner - edge) > 1e-6) return null;
	return {
		neck: {
			min: [
				left ? inner - tenonDepth : edge,
				y0,
				z0
			],
			max: [
				left ? edge : inner + tenonDepth,
				y0 + height,
				z1
			]
		},
		pocket: {
			min: [
				left ? inner - tenonDepth - fit : inner,
				y0,
				z0 - fit
			],
			max: [
				left ? inner : inner + tenonDepth + fit,
				y1,
				z1 + fit
			]
		}
	};
}
function compileReturnStairFlight(stringers, treads, options) {
	if (stringers.length !== 2 || treads.length < 2) throw Error("A return-stair flight needs two stringers and its actual treads");
	const rows = stringers.map((source) => planReturnStairStringer(source, options)).sort((a, b) => a.xRangeM[0] - b.xRangeM[0]);
	const treadPlans = treads.map((source) => {
		const box = stairBox(source);
		return {
			source,
			box,
			seats: rows.map((row, side) => returnStairTreadSeat(row, box, side))
		};
	});
	const housed = treadPlans.every((plan) => plan.seats.every(Boolean)), fits = [];
	try {
		if (housed) for (const { source, box, seats } of treadPlans) {
			const origin = [
				(box.min[0] + box.max[0]) / 2,
				box.min[1],
				(box.min[2] + box.max[2]) / 2
			], matrixWorld = new THREE.Matrix4().makeTranslation(...origin), stock = machinedOrthogonalStock([stairPrism(box, origin), ...seats.map((seat) => stairPrism(seat.neck, origin))]);
			try {
				fits.push({
					source,
					matrixWorld,
					geometry: stairMappedGeometry(stock.geometry, source, matrixWorld, [
						1,
						0,
						0
					])
				});
			} finally {
				stock.geometry.dispose();
			}
		}
		for (const [side, row] of rows.entries()) {
			const { source, origin, matrixWorld, xRangeM, profileWorldZY } = row;
			if (!housed) {
				fits.push({
					source,
					...emitStairSideProfile(source, profileWorldZY, new THREE.Vector3(...origin), matrixWorld, xRangeM[1] - xRangeM[0])
				});
				continue;
			}
			row.treadSeats = treadPlans.map((plan) => plan.seats[side]);
			const stock = stairStringerHousingGeometry(row, origin, side), grain = new THREE.Vector3().setFromMatrixColumn(source.matrixWorld, 0).toArray();
			try {
				fits.push({
					source,
					matrixWorld,
					geometry: stairMappedGeometry(stock.geometry, source, matrixWorld, grain)
				});
			} finally {
				stock.geometry.dispose();
			}
		}
		return {
			fits,
			housed
		};
	} catch (error) {
		for (const fit of fits) fit.geometry.dispose();
		throw error;
	}
}
function compileReturnStairChairBrace(source, { postSideZ, purlinBottomY, direction }) {
	if (!source?.isMesh || ![postSideZ, purlinBottomY].every(Number.isFinite) || ![-1, 1].includes(direction)) throw Error("The roof-chair brace needs its post flank and actual purlin underside");
	const points = stairWorldPoints(source), bounds = new THREE.Box3().setFromPoints(points);
	let profile = stairHull(points.map((point) => [point.z, point.y]));
	profile = stairClip(stairClip(profile, 0, postSideZ, direction), 1, purlinBottomY, -1);
	if (profile.length < 3 || !(bounds.max.x > bounds.min.x)) throw Error("A return-stair chair brace has no finite installed stock");
	const origin = new THREE.Vector3(bounds.min.x, purlinBottomY, postSideZ), pose = new THREE.Matrix4().makeTranslation(...origin.toArray());
	return emitStairSideProfile(source, profile, origin, pose, bounds.max.x - bounds.min.x);
}
function emitStairSideProfile(source, profile, origin, pose, width) {
	const outline = new THREE.Shape(profile.map(([z, y]) => new THREE.Vector2(origin.z - z, y - origin.y)));
	const geometry = new THREE.ExtrudeGeometry(outline, {
		depth: width,
		bevelEnabled: false
	});
	geometry.applyMatrix4(new THREE.Matrix4().set(0, 0, 1, 0, 0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 0, 1));
	const grain = new THREE.Vector3().setFromMatrixColumn(source.matrixWorld, 0).toArray();
	try {
		return {
			geometry: stairMappedGeometry(geometry, source, pose, grain),
			matrixWorld: pose
		};
	} finally {
		geometry.dispose();
	}
}
function planStairFlightEndSeats({ root, stringers, treads, lowerFloor, upperFloor, sideTrimmers } = {}) {
	if (!root?.isGroup || !Array.isArray(stringers) || stringers.length !== 2 || !Array.isArray(treads) || !treads.length || !lowerFloor?.isMesh || !upperFloor?.isMesh || !Array.isArray(sideTrimmers) || sideTrimmers.length !== 2) throw Error("Stair end plan needs the complete actual two-stringer flight, walking floors and two longitudinal trimmers");
	root.updateMatrixWorld(true);
	const sources = [
		...stringers,
		...treads,
		lowerFloor,
		upperFloor,
		...sideTrimmers
	];
	if (new Set(sources).size !== sources.length || sources.some((m) => !m.isMesh || !m.parent || Array.isArray(m.material))) throw Error("Stair end sources must be unique attached actual single-material actors");
	const bounds = sideTrimmers.map(stairBox), left = bounds[0].min[0] < bounds[1].min[0] ? 0 : 1, right = 1 - left, top = Math.min(bounds[0].max[1], bounds[1].max[1]), bottom = Math.max(bounds[0].min[1], bounds[1].min[1]), upperRows = stairTriangles(upperFloor), lowerRows = stairTriangles(lowerFloor), lowerTop = Math.max(...lowerRows.filter((r) => r.normal.y > .999999).flatMap((r) => r.points.map((p) => p.y))), upperBottom = Math.min(...upperRows.filter((r) => r.normal.y < -.999999).flatMap((r) => r.points.map((p) => p.y))), upperTop = Math.max(...upperRows.filter((r) => r.normal.y > .999999).flatMap((r) => r.points.map((p) => p.y)));
	if (![
		top,
		bottom,
		lowerTop,
		upperBottom,
		upperTop
	].every(Number.isFinite) || Math.abs(top - upperBottom) > 1e-6 || top - bottom < .16) throw Error("Stair head trimmers do not share the real upper-floor underside and a finite full timber section");
	const ordered = stringers.slice().sort((a, b) => a.userData.a[0] - b.userData.a[0]), xCenters = ordered.map((m) => m.userData.a[0]);
	if (ordered.some((m) => !(m.userData.b[2] < m.userData.a[2] && m.userData.b[1] > m.userData.a[1]))) throw Error("This stair end rule requires the existing actual ascending-minus-Z flight");
	const headZ = upperRows.filter((r) => r.normal.z > .999999 && Math.min(...r.points.map((p) => p.x)) <= xCenters[0] && Math.max(...r.points.map((p) => p.x)) >= xCenters[0]).map((r) => r.points[0].z).sort((a, b) => Math.abs(a - ordered[0].userData.b[2]) - Math.abs(b - ordered[0].userData.b[2]))[0];
	if (!Number.isFinite(headZ)) throw Error("No actual finite upper-floor opening end face owns this stair head");
	const entryM = .04025, headRunM = .06, headSeatDepthM = .08, tenonM = .0095, sideFitM = 25e-5, treadTenonHeightM = .02, headerDepthM = Math.min(...bounds.map((b) => b.max[0] - b.min[0])), clearX = [bounds[left].max[0], bounds[right].min[0]], origin = [
		(clearX[0] + clearX[1]) / 2,
		upperBottom,
		headZ
	], headerBox = {
		min: [
			clearX[0] - entryM,
			bottom,
			headZ - headerDepthM
		],
		max: [
			clearX[1] + entryM,
			upperBottom,
			headZ
		]
	}, headerEndSeatY = (bottom + upperBottom) / 2, headSeatY = upperBottom - headSeatDepthM;
	for (const b of bounds) if (b.min[2] > headerBox.min[2] || b.max[2] < headZ || b.max[0] - b.min[0] - entryM < .04 || headerEndSeatY - bottom < .04) throw Error("Actual longitudinal trimmer cannot retain the required finite head-header end seat and 40 mm timber");
	const stringerRows = ordered.map((source) => {
		const world = stairWorldPoints(source), local = new THREE.Box3().setFromBufferAttribute(source.geometry.attributes.position), e = source.matrixWorld.elements, width = (local.max.z - local.min.z) * Math.hypot(e[8], e[9], e[10]), xs = [source.userData.a[0] - width / 2, source.userData.a[0] + width / 2], maximumTransverseSourceAuthoringShiftM = Math.max(...world.map((p) => Math.min(Math.abs(p.x - xs[0]), Math.abs(p.x - xs[1]))));
		if (source.userData.a[0] !== source.userData.b[0] || maximumTransverseSourceAuthoringShiftM > 1e-12 || width < .05 - 1e-9) throw Error("Actual stair stringer is not the bound constant transverse source");
		const profileSource = [local.min.x, local.max.x].flatMap((x) => [local.min.y, local.max.y].map((y) => new THREE.Vector3(x, y, (local.min.z + local.max.z) / 2).applyMatrix4(source.matrixWorld))), foot = clipStairWangeBelowWorldY(source, lowerTop);
		try {
			let profile = stairClip(stairHull(profileSource.map((p) => [p.z, p.y])), 1, foot.worldY, 1);
			profile = stairClip(stairClip(profile, 1, upperBottom, -1), 0, headZ - headRunM, 1);
			if (profile.length < 3) throw Error("Stair stringer end profile is empty");
			const footRange = stairSectionAtY(profile, foot.worldY);
			if (!footRange || footRange[1] - footRange[0] < .04) throw Error("A main stringer foot needs a finite complete 40 mm floor seat");
			const neckAt = stairSectionAtY(profile, headSeatY);
			if (!neckAt || neckAt[0] > headZ - headRunM || neckAt[1] < headZ || upperBottom - headSeatY < .04) throw Error("The full finite stair head neck does not fit its actual source profile");
			return {
				source,
				xRangeM: xs,
				maximumTransverseSourceAuthoringShiftM,
				profileWorldZY: profile,
				headNotch: {
					z0: headZ - headRunM,
					z1: headZ,
					y0: lowerTop,
					y1: headSeatY
				},
				footPlan: {
					worldY: foot.worldY,
					sourceTriangleCount: foot.sourceTriangleCount,
					seatRunM: footRange[1] - footRange[0],
					expectedAreaM2: width * (footRange[1] - footRange[0])
				},
				treadSeats: []
			};
		} finally {
			foot.geometry.dispose();
		}
	});
	const sortedTreads = treads.slice().sort((a, b) => stairBox(a).max[1] - stairBox(b).max[1]), treadRows = [];
	for (let i = 0; i < sortedTreads.length; i++) {
		const source = sortedTreads[i], box = stairBox(source), terminal = i === sortedTreads.length - 1, necks = [];
		if (terminal && Math.abs(box.max[1] - upperTop) > 1e-6) throw Error("Terminal tread does not meet the actual upper walking plane");
		if (!terminal) for (let side = 0; side < 2; side++) {
			const s = stringerRows[side], a = stairSectionAtY(s.profileWorldZY, box.min[1]), b = stairSectionAtY(s.profileWorldZY, box.min[1] + treadTenonHeightM), z0 = Math.max(box.min[2], a?.[0] ?? Infinity, b?.[0] ?? Infinity) + .005, z1 = Math.min(box.max[2], a?.[1] ?? -Infinity, b?.[1] ?? -Infinity) - .005;
			if (!(z1 - z0 >= .04) || s.xRangeM[1] - s.xRangeM[0] - tenonM - sideFitM < .04) throw Error("A tread lacks a finite 40 mm side-seat footprint or remaining stringer web");
			const inner = side === 0 ? s.xRangeM[1] : s.xRangeM[0], neck = {
				min: [
					side === 0 ? inner - tenonM : inner,
					box.min[1],
					z0
				],
				max: [
					side === 0 ? inner : inner + tenonM,
					box.min[1] + treadTenonHeightM,
					z1
				]
			}, pocket = {
				min: [
					side === 0 ? inner - tenonM - sideFitM : inner,
					box.min[1],
					z0 - sideFitM
				],
				max: [
					side === 0 ? inner : inner + tenonM + sideFitM,
					box.min[1] + treadTenonHeightM + sideFitM,
					z1 + sideFitM
				]
			};
			necks.push(neck);
			s.treadSeats.push({
				tread: source,
				pocket,
				neck,
				expectedAreaM2: tenonM * (z1 - z0)
			});
		}
		treadRows.push({
			source,
			box,
			terminal,
			necks
		});
	}
	const terminal = treadRows.at(-1), ledgeBox = {
		min: [
			terminal.box.min[0],
			bottom,
			headZ
		],
		max: [
			terminal.box.max[0],
			terminal.box.min[1],
			Math.min(terminal.box.max[2], headZ + headRunM)
		]
	};
	if (ledgeBox.max[2] - ledgeBox.min[2] < .04 || ledgeBox.max[1] - bottom < .04) throw Error("The terminal tread has no finite shared header ledge");
	const plan = {
		schema: "actual-source-stair-foot-head-and-tread-seats-v1",
		floorIdx: ordered[0].userData.floorIdx,
		originWorld: origin,
		lowerWalkingY: lowerTop,
		upperWalkingY: upperTop,
		upperFloorBottomY: upperBottom,
		headerBox,
		ledgeBox,
		headerEndSeatY,
		headSeatY,
		headZ,
		entryM,
		headRunM,
		treadTenonDepthM: tenonM,
		treadTenonHeightM,
		treadHousingLongitudinalMarginM: .005,
		sideFitM,
		minimumStringerWebM: .04,
		minimumSeatRunM: .04,
		capacityApproved: false,
		sourceEvolution: "One explicit new head-header blank; original walking surfaces and visible tread/riser grid stay unchanged. Treads gain integral side tongues; stringers and actual side trimmers receive the same finite pockets."
	};
	stairEndPlans.set(plan, {
		root,
		sources,
		signatures: sources.map(stairSourceSignature),
		stringerRows,
		treadRows,
		bounds,
		sideTrimmers,
		lowerFloor,
		upperFloor
	});
	return plan;
}
function compileStairFlightEndSeats(plan) {
	const b = stairEndPlans.get(plan);
	if (!b || b.sources.some((s, i) => stairSourceSignature(s) !== b.signatures[i])) throw Error("Stair end plan lost its bound actual source payloads");
	const origin = plan.originWorld, matrix = new THREE.Matrix4().makeTranslation(...origin), group = new THREE.Group(), replacements = [], seats = [], ledgers = [], headerCuts = [], rows = [], created = [];
	const own = (source, geometry, pose, role, ledger) => {
		const g = stairMappedGeometry(geometry, source, pose, source?.userData.a ? new THREE.Vector3(...source.userData.b).sub(new THREE.Vector3(...source.userData.a)).toArray() : [
			1,
			0,
			0
		]);
		geometry.dispose();
		created.push(g);
		const mesh = new THREE.Mesh(g, source?.material ?? b.stringerRows[0].source.material);
		mesh.name = (source?.name || source?.uuid || "stair-head-header") + "-seated";
		mesh.userData = {
			...source ? structuredClone(source.userData) : {
				kind: "wechsel",
				label: "Treppen-Kopfwechsel",
				floorIdx: plan.floorIdx,
				ceilingOf: plan.floorIdx
			},
			stairEndSeatRole: role
		};
		mesh.matrixAutoUpdate = false;
		mesh.matrix.copy(pose);
		group.add(mesh);
		if (source) replacements.push({
			source,
			mesh
		});
		rows.push({
			source,
			mesh,
			role
		});
		ledgers.push({
			sourceUuid: source?.uuid ?? null,
			role,
			...ledger
		});
		return mesh;
	};
	try {
		for (const r of b.stringerRows) headerCuts.push({
			min: [
				r.xRangeM[0] - plan.sideFitM,
				plan.headSeatY,
				plan.headZ - plan.headRunM
			],
			max: [
				r.xRangeM[1] + plan.sideFitM,
				plan.upperFloorBottomY,
				plan.headZ
			]
		});
		const hs = plan.headerBox;
		headerCuts.push({
			min: hs.min.slice(),
			max: [
				b.bounds[0].min[0] < b.bounds[1].min[0] ? b.bounds[0].max[0] : b.bounds[1].max[0],
				plan.headerEndSeatY,
				hs.max[2]
			]
		}, {
			min: [
				b.bounds[0].min[0] > b.bounds[1].min[0] ? b.bounds[0].min[0] : b.bounds[1].min[0],
				hs.min[1],
				hs.min[2]
			],
			max: [
				hs.max[0],
				plan.headerEndSeatY,
				hs.max[2]
			]
		});
		const headerResult = machinedOrthogonalStock([stairPrism(hs, origin), stairPrism(plan.ledgeBox, origin)], headerCuts.map((c) => stairPrism(c, origin))), header = own(null, headerResult.geometry, matrix, "head-header", stairStockLedger(headerResult.materialPartition));
		header.material = b.sideTrimmers[0].material;
		Object.assign(header.userData, {
			joist: true,
			a: [
				hs.min[0],
				(hs.min[1] + hs.max[1]) / 2,
				(hs.min[2] + hs.max[2]) / 2
			],
			b: [
				hs.max[0],
				(hs.min[1] + hs.max[1]) / 2,
				(hs.min[2] + hs.max[2]) / 2
			],
			stairHeaderSourcePlan: plan
		});
		for (let i = 0; i < 2; i++) {
			const source = b.sideTrimmers[i], box = b.bounds[i], left = (box.min[0] + box.max[0]) / 2 < origin[0], cut = {
				min: [
					left ? plan.headerBox.min[0] : box.min[0],
					plan.headerEndSeatY,
					plan.headerBox.min[2] - plan.sideFitM
				],
				max: [
					left ? box.max[0] : plan.headerBox.max[0],
					plan.upperFloorBottomY,
					plan.headZ + plan.sideFitM
				]
			}, result = machinedOrthogonalStock(stairPrism(box, origin), [stairPrism(cut, origin)]), mesh = own(source, result.geometry, matrix, "side-trimmer", stairStockLedger(result.materialPartition, stairBoxVolume(box)));
			seats.push({
				first: header,
				second: mesh,
				role: "header-end",
				expectedAreaM2: plan.entryM * (plan.headZ - plan.headerBox.min[2]),
				normal: [
					0,
					-1,
					0
				]
			});
		}
		for (const [side, r] of b.stringerRows.entries()) {
			const result = stairStringerHousingGeometry(r, origin, side), size = new THREE.Box3().setFromBufferAttribute(r.source.geometry.attributes.position).getSize(new THREE.Vector3()), originalBlankM3 = size.x * size.y * size.z * Math.abs(r.source.matrixWorld.determinant()), mesh = own(r.source, result.geometry, matrix, "stringer", {
				originalBlankM3,
				plannedKeptM3: result.volume,
				plannedRemovedM3: originalBlankM3 - result.volume,
				additionalSourceM3: 0,
				profileVertexCount: result.profileVertexCount,
				blindHousingCount: result.blindHousingCount,
				maximumTransverseSourceAuthoringShiftM: r.maximumTransverseSourceAuthoringShiftM,
				originalMaterialExactParityClaim: false
			});
			r.output = mesh;
			seats.push({
				first: mesh,
				second: b.lowerFloor,
				role: "stringer-foot",
				normal: [
					0,
					-1,
					0
				],
				expectedAreaM2: r.footPlan.expectedAreaM2
			}, {
				first: mesh,
				second: header,
				role: "stringer-head",
				normal: [
					0,
					-1,
					0
				],
				expectedAreaM2: (r.xRangeM[1] - r.xRangeM[0]) * plan.headRunM
			});
		}
		for (const r of b.treadRows) {
			let mesh = r.source;
			if (r.necks.length) {
				const result = machinedOrthogonalStock([stairPrism(r.box, origin), ...r.necks.map((n) => stairPrism(n, origin))]);
				mesh = own(r.source, result.geometry, matrix, "tread-with-integral-side-tongues", stairStockLedger(result.materialPartition, stairBoxVolume(r.box)));
			}
			if (r.terminal) seats.push({
				first: mesh,
				second: header,
				role: "terminal-tread-on-header",
				normal: [
					0,
					-1,
					0
				],
				expectedAreaM2: (plan.ledgeBox.max[0] - plan.ledgeBox.min[0]) * (plan.ledgeBox.max[2] - plan.ledgeBox.min[2])
			});
			else for (const s of b.stringerRows) {
				const seat = s.treadSeats.find((v) => v.tread === r.source);
				seats.push({
					first: mesh,
					second: s.output,
					role: "tread-side-housing",
					normal: [
						0,
						-1,
						0
					],
					expectedAreaM2: seat.expectedAreaM2
				});
			}
		}
		group.updateMatrixWorld(true);
		const result = {
			schema: "compiled-actual-source-stair-end-and-tread-seats-v1",
			plan,
			group,
			replacements,
			header,
			seats,
			ledgers,
			sourcePreserved: b.sources.every((s, i) => stairSourceSignature(s) === b.signatures[i]),
			originalWalkingSurfacesUnchanged: true,
			originalGuardSourcesUntouched: true,
			wholeAssemblyApproved: false,
			capacityApproved: false,
			dispose() {
				for (const g of created) g.dispose();
			}
		};
		stairEndCompiles.set(result, {
			binding: b,
			meshes: group.children.slice(),
			signatures: group.children.map(stairSourceSignature)
		});
		return result;
	} catch (error) {
		for (const g of created) g.dispose();
		throw error;
	}
}
function applyStairFlightEndSeats(root, result) {
	const c = stairEndCompiles.get(result), b = stairEndPlans.get(result?.plan);
	if (!c || c.binding !== b || b.root !== root || b.sources.some((m, i) => m.parent !== root || stairSourceSignature(m) !== b.signatures[i]) || c.meshes.some((m, i) => m !== result.group.children[i] || stairSourceSignature(m) !== c.signatures[i])) throw Error("Stair sourcebirth requires its untouched bound source and output roster");
	const map = /* @__PURE__ */ new Map(), backups = [], created = [];
	let header;
	try {
		for (const { source, mesh } of result.replacements) {
			const geometry = mesh.geometry.clone(), old = {
				source,
				geometry: source.geometry,
				matrix: source.matrix.clone(),
				auto: source.matrixAutoUpdate,
				position: source.position.clone(),
				quaternion: source.quaternion.clone(),
				scale: source.scale.clone(),
				data: source.userData
			};
			created.push(geometry);
			backups.push(old);
			if (mesh.userData.stairEndSeatRole === "side-trimmer") geometry.applyMatrix4(source.matrixWorld.clone().invert().multiply(mesh.matrixWorld));
			else {
				source.matrixAutoUpdate = false;
				source.matrix.copy(root.matrixWorld.clone().invert().multiply(mesh.matrixWorld));
				source.matrix.decompose(source.position, source.quaternion, source.scale);
			}
			source.geometry = geometry;
			source.matrixWorldNeedsUpdate = true;
			source.userData = {
				...old.data,
				stairEndSeatRole: mesh.userData.stairEndSeatRole,
				stairEndSeatSourceEvolution: {
					schema: "source-authored-stair-seat-member-v1",
					floorIdx: result.plan.floorIdx,
					role: mesh.userData.stairEndSeatRole,
					originalSourceWasReplaced: true,
					originalMaterialExactParityClaim: false
				}
			};
			map.set(mesh, source);
		}
		header = new THREE.Mesh(result.header.geometry.clone(), result.header.material);
		created.push(header.geometry);
		header.name = "stair-head-header-floor-" + result.plan.floorIdx;
		header.userData = { ...result.header.userData };
		header.matrixAutoUpdate = false;
		header.matrix.copy(root.matrixWorld.clone().invert().multiply(result.header.matrixWorld));
		header.matrix.decompose(header.position, header.quaternion, header.scale);
		header.castShadow = true;
		header.receiveShadow = true;
		root.add(header);
		map.set(result.header, header);
		root.updateMatrixWorld(true);
		const current = {
			plan: result.plan,
			header,
			replacements: result.replacements.map((r) => ({
				source: r.source,
				mesh: map.get(r.mesh)
			})),
			seats: result.seats.map((s) => ({
				...s,
				first: map.get(s.first) ?? s.first,
				second: map.get(s.second) ?? s.second
			})),
			group: root
		};
		if ([...current.replacements.map((r) => r.mesh), header].map(stairClosedBody).some((r) => !r.passed)) throw Error("Installed stair source has an invalid actual closed body");
		const flights = installedStairFlights.get(root) ?? [];
		if (flights.some((r) => r.current.plan.floorIdx === result.plan.floorIdx)) throw Error("A stair flight was already source-authored");
		flights.push({
			current,
			binding: b
		});
		installedStairFlights.set(root, flights);
		return {
			schema: "source-authored-main-stair-flight-v1",
			floorIdx: result.plan.floorIdx,
			header,
			replacements: current.replacements,
			addedHeadHeaderSourceM3: result.ledgers.find((r) => r.role === "head-header").authoredSourceM3,
			addedTreadTongueSourceM3: b.treadRows.reduce((sum, row) => sum + row.necks.reduce((v, neck) => v + stairBoxVolume(neck), 0), 0),
			passed: false,
			actualEndAuditRequired: true,
			capacityApproved: false
		};
	} catch (error) {
		header?.removeFromParent();
		for (const old of backups) {
			old.source.geometry = old.geometry;
			old.source.matrix.copy(old.matrix);
			old.source.matrixAutoUpdate = old.auto;
			old.source.position.copy(old.position);
			old.source.quaternion.copy(old.quaternion);
			old.source.scale.copy(old.scale);
			old.source.userData = old.data;
			old.source.matrixWorldNeedsUpdate = true;
		}
		for (const geometry of created) geometry.dispose();
		root.updateMatrixWorld(true);
		throw error;
	}
}
function bindReturnStairSeats(root, { floorIdx, flightCount, lowerFloor, landing, middleHeaders, head, runs }) {
	const binding = installedReturnStairs.get(root) ?? {
		flightCount,
		flights: []
	};
	if (binding.flightCount !== flightCount || binding.flights.some((row) => row.floorIdx === floorIdx)) throw Error("The return stair floor already has its bearing sources");
	const seats = [], add = (first, second, role, minimumArea) => seats.push({
		first,
		second,
		role,
		minimumArea
	});
	for (const [header, ...posts] of middleHeaders) {
		add(landing, header, "landing-on-header", .2);
		for (const post of posts) {
			add(header, post, "landing-header-on-post", .0119);
			add(post, lowerFloor, "landing-post-foot", .0119);
		}
	}
	const middle = middleHeaders[0][0];
	for (const [i, { stringers, treads }] of runs.entries()) for (const stringer of stringers) {
		add(stringer, i === 0 ? lowerFloor : head.header, i === 0 ? "stringer-foot" : "stringer-head", .002);
		add(stringer, middle, "stringer-on-landing-header", .002);
		for (const tread of treads) add(tread, stringer, "tread-side-housing", 38e-5);
	}
	add(runs[1].treads.at(-1), head.header, "terminal-tread-on-header", .1);
	for (const trimmer of head.sideTrimmers) add(head.header, trimmer, "header-on-side-trimmer", .006);
	const wood = [
		head.header,
		...head.sideTrimmers,
		...runs.flatMap(({ stringers, treads }) => [...stringers, ...treads])
	];
	binding.flights.push({
		floorIdx,
		seats,
		wood
	});
	installedReturnStairs.set(root, binding);
}

//#endregion
export { applyStairFlightEndSeats, bindReturnStairSeats, buildReturnStairHeadReceiver, clipStairWangeBelowWorldY, compileReturnStairChairBrace, compileReturnStairFlight, compileStairFlightEndSeats, planStairFlightEndSeats };