import { decomposeActualMeshConvexCells, exactConvexCellPlanes, measureOpenSurfaceAgainstExactStock, partitionConvexCellsByPlaneTools } from "./machinedStock.js";
import { isFoldedRidgeSurface, isPlanarOpenRoofSurface } from "./roofSurfaceOpening.js";
import * as T from "three";

//#region ../src/gen/actualTriangleShell.js
function actualTriangleFaceContacts(first, second, { planeToleranceM = 2e-6, includePatchGeometry = false } = {}) {
	if (!Number.isFinite(planeToleranceM) || planeToleranceM < 0 || planeToleranceM > 2e-6) throw Error("Invalid actual contact plane tolerance");
	const zero = {
		n: 0n,
		d: 1n
	}, view = /* @__PURE__ */ new DataView(/* @__PURE__ */ new ArrayBuffer(8));
	const q = (n, d = 1n) => {
		if (d === 0n) throw Error("Zero contact denominator");
		if (n === 0n) return zero;
		if (d < 0n) {
			n = -n;
			d = -d;
		}
		if (d === 1n) return {
			n,
			d
		};
		let divisor;
		if ((d & d - 1n) === 0n) {
			const factor = n & -n;
			divisor = factor < d ? factor : d;
		} else {
			let a = n < 0n ? -n : n, b = d;
			while (b) {
				const r = a % b;
				a = b;
				b = r;
			}
			divisor = a;
		}
		return {
			n: n / divisor,
			d: d / divisor
		};
	};
	const add = (a, b) => {
		if (a.n === 0n) return b;
		if (b.n === 0n) return a;
		if (a.d === b.d) return q(a.n + b.n, a.d);
		return q(a.n * b.d + b.n * a.d, a.d * b.d);
	};
	const sub = (a, b) => {
		if (b.n === 0n) return a;
		if (a.d === b.d) return q(a.n - b.n, a.d);
		return q(a.n * b.d - b.n * a.d, a.d * b.d);
	};
	const mul = (a, b) => a.n === 0n || b.n === 0n ? zero : q(a.n * b.n, a.d * b.d), div = (a, b) => q(a.n * b.d, a.d * b.n);
	const fromDouble = (value) => {
		if (!Number.isFinite(value)) throw Error("Nonfinite actual contact coordinate");
		view.setFloat64(0, value, false);
		const bits = view.getBigUint64(0, false), e = Number(bits >> 52n & 2047n), f = bits & 4503599627370495n, exponent = e === 0 ? -1074 : e - 1075, n = (bits >> 63n ? -1n : 1n) * (e === 0 ? f : 1n << 52n | f);
		return exponent >= 0 ? q(n << BigInt(exponent)) : q(n, 1n << BigInt(-exponent));
	};
	const number = (a) => {
		if (a.n === 0n) return 0;
		const sign = a.n < 0n ? -1 : 1, n = a.n < 0n ? -a.n : a.n, ns = Math.max(0, n.toString(2).length - 52), ds = Math.max(0, a.d.toString(2).length - 52);
		return sign * Number(n >> BigInt(ns)) / Number(a.d >> BigInt(ds)) * 2 ** (ns - ds);
	};
	const nextDouble = (value, direction) => {
		if (value === 0) return direction * Number.MIN_VALUE;
		view.setFloat64(0, value, false);
		let bits = view.getBigUint64(0, false);
		bits += value > 0 === direction > 0 ? 1n : -1n;
		view.setBigUint64(0, bits, false);
		return view.getFloat64(0, false);
	};
	const coordinateBounds = (value) => {
		let low = number(value), high = low;
		if (!Number.isFinite(low)) throw Error("Actual contact coordinate exceeds finite world bounds");
		while (sub(fromDouble(low), value).n > 0n) low = nextDouble(low, -1);
		while (sub(fromDouble(high), value).n < 0n) high = nextDouble(high, 1);
		if (!Number.isFinite(low) || !Number.isFinite(high)) throw Error("Actual contact coordinate has no finite outward bound");
		return [low, high];
	};
	const cross = (a, b, c) => sub(mul(sub(b[0], a[0]), sub(c[1], a[1])), mul(sub(b[1], a[1]), sub(c[0], a[0])));
	const projectedArea = (firstTriangle, secondTriangle, axes) => {
		const project = (triangle) => triangle.map((p) => axes.map((k) => p[k])), a = project(firstTriangle), b = project(secondTriangle);
		if (cross(...a).n < 0n) a.reverse();
		if (cross(...b).n < 0n) b.reverse();
		let polygon = a;
		for (let edge = 0; edge < 3 && polygon.length; edge++) {
			const p = b[edge], r = b[(edge + 1) % 3], out = [], distances = polygon.map((vertex) => cross(p, r, vertex));
			for (let i = 0; i < polygon.length; i++) {
				const next = (i + 1) % polygon.length, v = polygon[i], w = polygon[next], dv = distances[i], dw = distances[next];
				if (dv.n >= 0n) out.push(v);
				if (dv.n < 0n && dw.n > 0n || dv.n > 0n && dw.n < 0n) {
					const t = div(dv, sub(dv, dw));
					out.push(v.map((value, k) => add(value, mul(t, sub(w[k], value)))));
				}
			}
			polygon = out;
		}
		let twice = zero;
		for (let i = 1; i + 1 < polygon.length; i++) twice = add(twice, cross(polygon[0], polygon[i], polygon[i + 1]));
		return {
			area: div(q(twice.n < 0n ? -twice.n : twice.n, twice.d), q(2n)),
			polygon
		};
	};
	const exactKey = (value) => value.n + "/" + value.d;
	const patchFace = (polygon, axes, liftAxis, lift, normal) => {
		const exactWorldCoordinates = polygon.map((point) => [
			0,
			1,
			2
		].map((axis) => axis === liftAxis ? lift(point) : point[axes.indexOf(axis)])), worldCoordinates = exactWorldCoordinates.map((point) => point.map(number));
		if (worldCoordinates.some((point) => point.some((value) => !Number.isFinite(value)))) throw Error("Actual contact patch has no finite world coordinates");
		const outward = normal.clone().normalize(), u = [
			new T.Vector3(1, 0, 0),
			new T.Vector3(0, 1, 0),
			new T.Vector3(0, 0, 1)
		].sort((a, b) => Math.abs(a.dot(outward)) - Math.abs(b.dot(outward)))[0].cross(outward).normalize(), inward = outward.clone().negate(), v = u.clone().cross(inward).normalize(), origin = new T.Vector3(...worldCoordinates[0]), basisWorld = new T.Matrix4().makeBasis(u, inward, v).setPosition(origin), inverse = basisWorld.clone().invert(), localOutlineXZ = worldCoordinates.map((point) => {
			const local = new T.Vector3(...point).applyMatrix4(inverse);
			return [local.x, local.z];
		});
		if (localOutlineXZ.length < 3 || localOutlineXZ.some((point) => !point.every(Number.isFinite))) throw Error("Actual contact patch has no finite local basis polygon");
		return {
			exactWorldCoordinates: exactWorldCoordinates.map((point) => point.map(exactKey)),
			worldCoordinates,
			basisWorldMatrix: basisWorld.toArray(),
			basisAxesWorld: {
				u: u.toArray(),
				inward: inward.toArray(),
				v: v.toArray()
			},
			normalOutward: outward.toArray(),
			localOutlineXZ
		};
	};
	const triangles = (mesh) => {
		if (!mesh?.isMesh || mesh.isInstancedMesh || mesh.isSkinnedMesh) throw Error("Actual contact requires ordinary complete meshes");
		mesh.updateWorldMatrix(true, false);
		const g = mesh.geometry, p = g?.attributes.position, index = g?.index, count = index?.count ?? p?.count;
		if (!p || !(p.array instanceof Float32Array) || p.itemSize !== 3 || p.normalized || p.isInterleavedBufferAttribute || Object.values(g.morphAttributes ?? {}).some((attributes) => attributes.length) || count % 3 || g.drawRange.start !== 0 || Number.isFinite(g.drawRange.count) && g.drawRange.count < count) throw Error("Incomplete static Float32 actual contact triangles");
		const matrix = mesh.matrixWorld.elements;
		if (matrix.some((v) => !Number.isFinite(v)) || [
			3,
			7,
			11
		].some((k) => matrix[k] !== 0) || matrix[15] !== 1) throw Error("Actual contact requires finite affine world poses");
		const snapshot = activeProjectionSnapshot?.get(mesh);
		if (snapshot?.contactRows) return snapshot.contactRows;
		const exactMatrix = matrix.map(fromDouble), points = /* @__PURE__ */ new Map(), rows = [];
		const point = (i) => {
			if (!Number.isInteger(i) || i < 0 || i >= p.count) throw Error("Invalid actual contact index");
			if (!points.has(i)) {
				const local = [
					p.getX(i),
					p.getY(i),
					p.getZ(i)
				].map(fromDouble), exact = [
					0,
					1,
					2
				].map((axis) => local.reduce((sum, value, k) => add(sum, mul(value, exactMatrix[k * 4 + axis])), exactMatrix[12 + axis])), bounds = exact.map(coordinateBounds);
				points.set(i, {
					exact,
					bounds
				});
			}
			return points.get(i);
		};
		for (let i = 0; i < count; i += 3) {
			const vertices = [
				0,
				1,
				2
			].map((k) => point(index ? index.getX(i + k) : i + k)), exact = vertices.map((p) => p.exact), u = exact[1].map((value, k) => sub(value, exact[0][k])), w = exact[2].map((value, k) => sub(value, exact[0][k])), cross = [
				sub(mul(u[1], w[2]), mul(u[2], w[1])),
				sub(mul(u[2], w[0]), mul(u[0], w[2])),
				sub(mul(u[0], w[1]), mul(u[1], w[0]))
			];
			if (cross.every((value) => value.n === 0n)) continue;
			const absolute = (value) => q(value.n < 0n ? -value.n : value.n, value.d), scale = cross.map(absolute).reduce((a, b) => a.n * b.d >= b.n * a.d ? a : b), normal = new T.Vector3(...cross.map((value) => number(div(value, scale)))).normalize();
			const box = new T.Box3(new T.Vector3(...[
				0,
				1,
				2
			].map((axis) => Math.min(...vertices.map((vertex) => vertex.bounds[axis][0])))), new T.Vector3(...[
				0,
				1,
				2
			].map((axis) => Math.max(...vertices.map((vertex) => vertex.bounds[axis][1])))));
			rows.push({
				exact,
				normal,
				box,
				ordinal: i / 3
			});
		}
		if (snapshot) snapshot.contactRows = rows;
		return rows;
	};
	const patches = [], firstTriangles = triangles(first), secondTriangles = triangles(second);
	for (const a of firstTriangles) for (const b of secondTriangles) {
		if (a.normal.dot(b.normal) > -.999999 || !a.box.clone().expandByScalar(planeToleranceM).intersectsBox(b.box)) continue;
		const components = a.normal.toArray().map(Math.abs), axis = components.indexOf(Math.max(...components)), axes = [
			0,
			1,
			2
		].filter((k) => k !== axis), { area, polygon } = projectedArea(a.exact, b.exact, axes);
		if (area.n === 0n) continue;
		const lift = (triangle) => {
			const u = triangle[1].map((v, k) => sub(v, triangle[0][k])), v = triangle[2].map((v, k) => sub(v, triangle[0][k])), n = [
				sub(mul(u[1], v[2]), mul(u[2], v[1])),
				sub(mul(u[2], v[0]), mul(u[0], v[2])),
				sub(mul(u[0], v[1]), mul(u[1], v[0]))
			], distance = n.reduce((sum, value, k) => add(sum, mul(value, triangle[0][k])), zero);
			return (point) => div(point.reduce((sum, value, k) => sub(sum, mul(n[axes[k]], value)), distance), n[axis]);
		}, firstLift = lift(a.exact), secondLift = lift(b.exact), gap = Math.max(...polygon.map((point) => Math.abs(number(sub(firstLift(point), secondLift(point)))) * Math.max(components[axis], Math.abs(b.normal.getComponent(axis)))));
		if (gap <= planeToleranceM) {
			const row = {
				areaM2: Math.max(Number.MIN_VALUE, number(area) / components[axis]),
				projectedAreaExact: area.n + "/" + area.d,
				planeGapM: gap,
				normal: a.normal.toArray(),
				firstTriangle: a.ordinal,
				secondTriangle: b.ordinal
			};
			if (includePatchGeometry) row.patchGeometry = {
				schema: "actual-triangle-contact-patch-v1",
				projectionAxes: [...axes],
				liftAxis: axis,
				exactProjectedPolygon: polygon.map((point) => point.map(exactKey)),
				first: patchFace(polygon, axes, axis, firstLift, a.normal),
				second: patchFace(polygon, axes, axis, secondLift, b.normal),
				sourceBinding: {
					first: {
						name: first.name || null,
						uuid: first.uuid,
						geometryUuid: first.geometry.uuid,
						matrixWorld: first.matrixWorld.toArray(),
						firstTriangle: a.ordinal
					},
					second: {
						name: second.name || null,
						uuid: second.uuid,
						geometryUuid: second.geometry.uuid,
						matrixWorld: second.matrixWorld.toArray(),
						secondTriangle: b.ordinal
					}
				}
			};
			patches.push(row);
		}
	}
	return patches;
}
function splitExactF32TriangleComponents(geometry) {
	const p = geometry?.attributes?.position, index = geometry?.index, count = index?.count ?? p?.count;
	if (!p || !(p.array instanceof Float32Array) || p.itemSize !== 3 || p.normalized || p.isInterleavedBufferAttribute || count % 3 || geometry.groups.length || geometry.drawRange.start !== 0 || Number.isFinite(geometry.drawRange.count) && geometry.drawRange.count < count) throw Error("Exact component partition requires complete ordinary Float32 triangles");
	for (const a of Object.values(geometry.attributes)) if (a.isInterleavedBufferAttribute || a.count !== p.count) throw Error("Inconsistent exact component attributes");
	const parent = Array.from({ length: count / 3 }, (_, i) => i), root = (i) => {
		while (parent[i] !== i) {
			parent[i] = parent[parent[i]];
			i = parent[i];
		}
		return i;
	}, edges = /* @__PURE__ */ new Map(), at = (i) => index ? index.getX(i) : i, key = (i) => [
		p.getX(i),
		p.getY(i),
		p.getZ(i)
	].join(",");
	for (let i = 0; i < count; i += 3) for (let k = 0; k < 3; k++) {
		const a = key(at(i + k)), b = key(at(i + (k + 1) % 3)), edge = a < b ? a + "|" + b : b + "|" + a, previous = edges.get(edge);
		if (previous !== void 0) parent[root(i / 3)] = root(previous);
		else edges.set(edge, i / 3);
	}
	const groups = /* @__PURE__ */ new Map();
	for (let i = 0; i < count; i += 3) {
		const r = root(i / 3), row = groups.get(r) ?? [];
		row.push(i / 3);
		groups.set(r, row);
	}
	if (groups.size === 1) return {
		geometries: [geometry],
		triangleOrdinals: [[...groups.values()][0]],
		allOriginalTrianglesPreserved: true
	};
	const geometries = [], triangleOrdinals = [];
	for (const triangles of groups.values()) {
		const used = [...new Set(triangles.flatMap((t) => [
			0,
			1,
			2
		].map((k) => at(t * 3 + k))))], ids = new Map(used.map((id, i) => [id, i])), g = new T.BufferGeometry();
		for (const [name, a] of Object.entries(geometry.attributes)) {
			const values = new a.array.constructor(used.length * a.itemSize);
			used.forEach((id, i) => {
				for (let k = 0; k < a.itemSize; k++) values[i * a.itemSize + k] = a.array[id * a.itemSize + k];
			});
			g.setAttribute(name, new T.BufferAttribute(values, a.itemSize, a.normalized));
		}
		g.setIndex(triangles.flatMap((t) => [
			0,
			1,
			2
		].map((k) => ids.get(at(t * 3 + k)))));
		g.computeBoundingBox();
		g.computeBoundingSphere();
		geometries.push(g);
		triangleOrdinals.push(triangles);
	}
	return {
		geometries,
		triangleOrdinals,
		allOriginalTrianglesPreserved: triangleOrdinals.reduce((n, row) => n + row.length, 0) === count / 3
	};
}
function cleanExactF32ZeroAreaTrianglesConformally(geometry) {
	const position = geometry?.attributes?.position, index = geometry?.index, draw = geometry?.drawRange;
	if (!position || position.itemSize !== 3 || position.normalized || position.isInterleavedBufferAttribute || !(position.array instanceof Float32Array)) throw new Error("Exact F32 cleanup requires unnormalized Float32 XYZ positions");
	if (geometry.morphAttributes && Object.values(geometry.morphAttributes).some((rows) => rows?.length) || geometry.groups?.length || draw?.start !== 0 || Number.isFinite(draw?.count) && draw.count < (index?.count ?? position.count)) throw new Error("Exact F32 cleanup blocks morph, grouped, or partial-range geometry");
	const bitsView = /* @__PURE__ */ new DataView(/* @__PURE__ */ new ArrayBuffer(4)), float32Grid = (value) => {
		bitsView.setFloat32(0, value, false);
		const bits = bitsView.getUint32(0, false), negative = bits >>> 31 !== 0, exponent = bits >>> 23 & 255, fraction = bits & 8388607;
		if (exponent === 255) throw new Error("Nonfinite exact F32 cleanup position");
		const magnitude = exponent === 0 ? BigInt(fraction) : BigInt(1 << 23 | fraction) << BigInt(exponent - 1);
		return negative ? -magnitude : magnitude;
	}, zeroArea = (vertices) => {
		const a = vertices[0].map(float32Grid), b = vertices[1].map(float32Grid), c = vertices[2].map(float32Grid), u = b.map((value, axis) => value - a[axis]), v = c.map((value, axis) => value - a[axis]);
		return u[1] * v[2] - u[2] * v[1] === 0n && u[2] * v[0] - u[0] * v[2] === 0n && u[0] * v[1] - u[1] * v[0] === 0n;
	}, pointKey = (point) => point.map((value) => Math.fround(value)).join(","), edgeKey = (a, b) => pointKey(a) < pointKey(b) ? pointKey(a) + "|" + pointKey(b) : pointKey(b) + "|" + pointKey(a), dot = (a, b) => a.reduce((sum, value, axis) => sum + value * b[axis], 0n);
	const count = index?.count ?? position.count;
	if (count % 3 !== 0) throw new Error("Exact F32 cleanup requires complete triangles");
	const faces = [], removed = [], breakpoints = /* @__PURE__ */ new Map(), cornerAt = (vertex) => Object.fromEntries(Object.entries(geometry.attributes).map(([name, attribute]) => [name, Array.from({ length: attribute.itemSize }, (_, channel) => attribute.array[vertex * attribute.itemSize + channel])])), positionOf = (corner) => corner.position;
	for (let i = 0; i < count; i += 3) {
		const vertices = [
			0,
			1,
			2
		].map((corner) => {
			const vertex = index ? index.getX(i + corner) : i + corner;
			return [
				position.getX(vertex),
				position.getY(vertex),
				position.getZ(vertex)
			];
		}), corners = [
			0,
			1,
			2
		].map((corner) => cornerAt(index ? index.getX(i + corner) : i + corner));
		if (!zeroArea(vertices)) {
			faces.push({
				ordinal: i / 3,
				corners
			});
			continue;
		}
		removed.push(i / 3);
		const unique = new Map(vertices.map((point) => [pointKey(point), point]));
		if (unique.size !== 3) continue;
		const points = [...unique.values()].map((point) => ({
			point,
			grid: point.map(float32Grid)
		}));
		let extremes = null;
		for (let a = 0; a < 3; a++) for (let b = a + 1; b < 3; b++) {
			const delta = points[a].grid.map((value, axis) => value - points[b].grid[axis]), distance = dot(delta, delta);
			if (!extremes || distance > extremes.distance) extremes = {
				a,
				b,
				distance
			};
		}
		const endpointA = points[extremes.a], endpointB = points[extremes.b], middle = points.find((_, i) => i !== extremes.a && i !== extremes.b);
		if (dot(middle.grid.map((value, axis) => value - endpointA.grid[axis]), middle.grid.map((value, axis) => value - endpointB.grid[axis])) >= 0n) throw new Error("Exact F32 face does not contain one strict interior collinear vertex");
		const key = edgeKey(endpointA.point, endpointB.point), row = breakpoints.get(key) ?? {
			a: endpointA.point,
			b: endpointB.point,
			points: []
		};
		row.points.push(middle.point);
		breakpoints.set(key, row);
	}
	if (!removed.length) return {
		geometry,
		removedTriangleOrdinals: [],
		conformalEdgeSplits: []
	};
	for (const [name, attribute] of Object.entries(geometry.attributes)) if (attribute.isInterleavedBufferAttribute || name !== "position" && !(attribute.array instanceof Float32Array) && !(attribute.array instanceof Float64Array)) throw new Error("Exact F32 cleanup cannot interpolate attribute " + name);
	const conformalEdgeSplits = [];
	for (const [key, row] of breakpoints) {
		const unique = [...new Map(row.points.map((point) => [pointKey(point), point])).values()], axis = row.a.map((value, index) => Math.abs(row.b[index] - value)).indexOf(Math.max(...row.a.map((value, index) => Math.abs(row.b[index] - value)))), denominator = row.b[axis] - row.a[axis];
		if (denominator === 0) throw new Error("Exact F32 split edge has no varying coordinate");
		unique.sort((a, b) => (a[axis] - row.a[axis]) / denominator - (b[axis] - row.a[axis]) / denominator);
		conformalEdgeSplits.push({
			edge: key,
			points: unique.map((point) => point.slice())
		});
	}
	const outputFaces = [];
	for (const face of faces) {
		let triangles = [face.corners];
		for (let edge = 0; edge < 3; edge++) {
			const start = positionOf(face.corners[edge]), end = positionOf(face.corners[(edge + 1) % 3]), splits = breakpoints.get(edgeKey(start, end));
			if (!splits) continue;
			const axis = start.map((value, index) => Math.abs(end[index] - value)).indexOf(Math.max(...start.map((value, index) => Math.abs(end[index] - value)))), denominator = end[axis] - start[axis], ordered = [...new Map(splits.points.map((point) => [pointKey(point), point])).values()].filter((point) => pointKey(point) !== pointKey(start) && pointKey(point) !== pointKey(end)).sort((a, b) => (a[axis] - start[axis]) / denominator - (b[axis] - start[axis]) / denominator);
			let previous = start;
			for (const point of ordered) {
				const segmentKey = edgeKey(previous, end);
				let split = null;
				for (let triangleIndex = 0; triangleIndex < triangles.length && !split; triangleIndex++) {
					const triangle = triangles[triangleIndex];
					for (let corner = 0; corner < 3; corner++) {
						const u = triangle[corner], v = triangle[(corner + 1) % 3], w = triangle[(corner + 2) % 3];
						if (edgeKey(positionOf(u), positionOf(v)) !== segmentKey) continue;
						const localAxis = positionOf(u).map((value, index) => Math.abs(positionOf(v)[index] - value)).indexOf(Math.max(...positionOf(u).map((value, index) => Math.abs(positionOf(v)[index] - value)))), localDenominator = positionOf(v)[localAxis] - positionOf(u)[localAxis], t = (point[localAxis] - positionOf(u)[localAxis]) / localDenominator;
						if (!(t > 0 && t < 1)) throw new Error("Exact F32 split point is not inside the retained face edge");
						const inserted = {};
						for (const [name, attribute] of Object.entries(geometry.attributes)) {
							const a = u[name], b = v[name];
							inserted[name] = name === "position" ? point.slice() : a.map((value, channel) => value + (b[channel] - value) * t);
						}
						triangles.splice(triangleIndex, 1, [
							u,
							inserted,
							w
						], [
							inserted,
							v,
							w
						]);
						split = {
							triangleIndex,
							from: [...positionOf(u)],
							to: [...positionOf(v)],
							point: point.slice()
						};
						break;
					}
				}
				if (!split) throw new Error("Exact F32 zero-face has no matching retained edge for conformal triangulation");
				previous = point;
			}
		}
		outputFaces.push(...triangles);
	}
	const attributes = Object.fromEntries(Object.entries(geometry.attributes).map(([name, attribute]) => [name, []]));
	for (const face of outputFaces) for (const corner of face) for (const [name, values] of Object.entries(attributes)) values.push(...corner[name]);
	const clean = new T.BufferGeometry();
	for (const [name, attribute] of Object.entries(geometry.attributes)) {
		const copy = new T.BufferAttribute(new attribute.array.constructor(attributes[name]), attribute.itemSize, attribute.normalized);
		copy.name = attribute.name;
		copy.setUsage(attribute.usage);
		clean.setAttribute(name, copy);
	}
	clean.setDrawRange(0, outputFaces.length * 3);
	clean.name = geometry.name;
	clean.userData = { ...geometry.userData };
	clean.computeBoundingBox();
	clean.computeBoundingSphere();
	const edgeUse = /* @__PURE__ */ new Map(), p = clean.attributes.position;
	for (let i = 0; i < p.count; i += 3) {
		const vertices = [
			0,
			1,
			2
		].map((corner) => [
			p.getX(i + corner),
			p.getY(i + corner),
			p.getZ(i + corner)
		]);
		if (zeroArea(vertices)) {
			clean.dispose();
			throw new Error("Conformal exact F32 cleanup produced a collapsed retained face");
		}
		for (let k = 0; k < 3; k++) {
			const a = pointKey(vertices[k]), b = pointKey(vertices[(k + 1) % 3]), key = a < b ? a + "|" + b : b + "|" + a, row = edgeUse.get(key) ?? {
				count: 0,
				direction: 0
			};
			row.count++;
			row.direction += a < b ? 1 : -1;
			edgeUse.set(key, row);
		}
	}
	const badEdges = [...edgeUse.entries()].filter(([, row]) => row.count !== 2 || row.direction !== 0).slice(0, 3);
	if (badEdges.length) {
		clean.dispose();
		throw new Error("Exact F32 cleanup could not preserve closed oriented edge incidence: " + JSON.stringify(badEdges));
	}
	return {
		geometry: clean,
		removedTriangleOrdinals: removed,
		conformalEdgeSplits
	};
}
const actualProjectionBodyCache = /* @__PURE__ */ new WeakMap();
let activeProjectionSnapshot = null;
function projectionSnapshotFingerprint(mesh) {
	if (!mesh?.isMesh) throw Error("Projection snapshot requires actual meshes");
	mesh.updateWorldMatrix(true, false);
	const position = mesh.geometry?.attributes.position, index = mesh.geometry?.index;
	if (!position) throw Error("Projection snapshot requires actual positions");
	return JSON.stringify({
		attributes: Object.entries(mesh.geometry.attributes).map(([name, attribute]) => ({
			name,
			type: attribute.array.constructor.name,
			itemSize: attribute.itemSize,
			normalized: attribute.normalized,
			interleaved: !!attribute.isInterleavedBufferAttribute,
			values: Array.from(attribute.array)
		})),
		indices: index ? Array.from(index.array) : null,
		indexType: index?.array.constructor.name,
		indexSize: index?.itemSize,
		indexNormalized: index?.normalized,
		groups: mesh.geometry.groups,
		drawRange: [mesh.geometry.drawRange.start, String(mesh.geometry.drawRange.count)],
		morphs: Object.entries(mesh.geometry.morphAttributes ?? {}).map(([name, attributes]) => [name, attributes.length]),
		instanced: !!mesh.isInstancedMesh,
		skinned: !!mesh.isSkinnedMesh,
		matrix: mesh.matrixWorld.elements,
		name: mesh.name,
		uuid: mesh.uuid
	});
}
function exactCellsInProjectionSnapshot(mesh, { maximumCells = 2e4 } = {}) {
	const row = activeProjectionSnapshot?.get(mesh);
	if (!row) return decomposeActualMeshConvexCells(mesh, { maximumCells });
	if (!row.exactCells) row.exactCells = decomposeActualMeshConvexCells(mesh, { maximumCells });
	if (row.exactCells.partitionCells > maximumCells) throw Error("Actual triangle-boundary BSP budget exceeded " + mesh.name + " " + row.exactCells.partitionCells);
	return row.exactCells;
}
function withActualProjectionSnapshot(meshes, operation) {
	const previous = activeProjectionSnapshot, snapshot = /* @__PURE__ */ new Map();
	snapshot.ownedGeometries = /* @__PURE__ */ new Set();
	snapshot.projectionRanges = /* @__PURE__ */ new WeakMap();
	for (const mesh of new Set(meshes)) {
		const fingerprint = projectionSnapshotFingerprint(mesh), prior = previous?.get(mesh);
		if (prior && (prior.fingerprint !== fingerprint || prior.geometry !== mesh.geometry || prior.material !== mesh.material)) throw Error("Actual projection snapshot source or pose changed");
		snapshot.set(mesh, prior ?? {
			fingerprint,
			geometry: mesh.geometry,
			material: mesh.material,
			body: null
		});
	}
	activeProjectionSnapshot = snapshot;
	try {
		const result = operation({ exactConvexCells: exactCellsInProjectionSnapshot });
		if (result && typeof result.then === "function") throw Error("Projection snapshots require a synchronous census");
		return result;
	} finally {
		activeProjectionSnapshot = previous;
		try {
			for (const [mesh, row] of snapshot) if (mesh.geometry !== row.geometry || mesh.material !== row.material || projectionSnapshotFingerprint(mesh) !== row.fingerprint) throw Error("Actual projection snapshot source or pose changed");
		} finally {
			for (const geometry of snapshot.ownedGeometries) geometry.dispose();
		}
	}
}
function actualProjectionSlabOverlapBound(aMesh, bMesh, { stopAtUpperBoundM3 = null } = {}) {
	const schema = "actual-projection-slab-overlap-bound-v1", failure = (issue) => ({
		schema,
		certified: false,
		upperBoundM3: null,
		minimumWitness: null,
		issue,
		thresholdDecisionMade: false
	});
	const scalar = /* @__PURE__ */ new Float64Array(1), bits = new Uint32Array(scalar.buffer);
	scalar[0] = 1;
	const low = bits[0] === 0 ? 0 : 1, high = 1 - low;
	const nextUp = (value) => {
		if (Number.isNaN(value) || value === Infinity) return value;
		if (value === -Infinity) return -Number.MAX_VALUE;
		if (value === 0) return Number.MIN_VALUE;
		scalar[0] = value;
		if (value > 0) {
			bits[low]++;
			if (bits[low] === 0) bits[high]++;
		} else if (bits[low]-- === 0) bits[high]--;
		return scalar[0];
	};
	const nextDown = (value) => -nextUp(-value);
	const addIntervals = (a, b) => [nextDown(a[0] + b[0]), nextUp(a[1] + b[1])], multiplyIntervals = (a, b) => {
		const products = [
			a[0] * b[0],
			a[0] * b[1],
			a[1] * b[0],
			a[1] * b[1]
		];
		if (products.some(Number.isNaN)) return [-Infinity, Infinity];
		return [nextDown(Math.min(...products)), nextUp(Math.max(...products))];
	}, positiveProductUpper = (a, b) => a === 0 || b === 0 ? 0 : nextUp(a * b), positiveQuotientUpper = (a, b) => a === 0 ? 0 : nextUp(a / b);
	try {
		if (stopAtUpperBoundM3 !== null && (!Number.isFinite(stopAtUpperBoundM3) || stopAtUpperBoundM3 < 0)) throw Error("Projection search stop requires a finite nonnegative volume bound");
		const readBody = (mesh) => {
			const snapshot = activeProjectionSnapshot?.get(mesh);
			if (snapshot?.body) return snapshot.body;
			if (!mesh?.isMesh) throw new Error("Both operands must be actual Three.js meshes");
			mesh.updateWorldMatrix(true, false);
			const geometry = mesh.geometry, position = geometry?.attributes?.position, index = geometry?.index;
			if (!position || position.itemSize !== 3 || position.normalized || position.isInterleavedBufferAttribute || !(position.array instanceof Float32Array)) throw new Error("Projection bound requires actual unnormalized local Float32 XYZ geometry");
			const count = index?.count ?? position.count;
			if (count < 3 || count % 3) throw new Error("Projection bound requires complete actual triangles");
			const e = mesh.matrixWorld.elements;
			if (!e.every(Number.isFinite) || e[3] !== 0 || e[7] !== 0 || e[11] !== 0 || e[15] !== 1) throw new Error("Projection bound requires a finite affine Double world matrix");
			const signature = snapshot?.fingerprint ?? projectionSnapshotFingerprint(mesh), cached = actualProjectionBodyCache.get(mesh);
			if (cached?.signature === signature) {
				if (snapshot) snapshot.body = cached.body;
				return cached.body;
			}
			const points = [], pointKeys = /* @__PURE__ */ new Set(), minimumLower = [
				Infinity,
				Infinity,
				Infinity
			], maximumUpper = [
				-Infinity,
				-Infinity,
				-Infinity
			], directions = /* @__PURE__ */ new Map(), edges = /* @__PURE__ */ new Map();
			const linearVector = (vector) => [
				e[0] * vector[0] + e[4] * vector[1] + e[8] * vector[2],
				e[1] * vector[0] + e[5] * vector[1] + e[9] * vector[2],
				e[2] * vector[0] + e[6] * vector[1] + e[10] * vector[2]
			];
			for (let offset = 0; offset < count; offset += 3) {
				const local = [];
				for (let corner = 0; corner < 3; corner++) {
					const vertex = index ? index.getX(offset + corner) : offset + corner;
					if (!Number.isInteger(vertex) || vertex < 0 || vertex >= position.count) throw new Error("Projection bound encountered an invalid actual index");
					const point = [
						position.getX(vertex),
						position.getY(vertex),
						position.getZ(vertex)
					];
					if (!point.every(Number.isFinite)) throw new Error("Projection bound encountered nonfinite actual Float32 position");
					local.push(point);
					const pointKey = point.map((value) => Object.is(value, -0) ? "-0" : String(value)).join(",");
					if (pointKeys.has(pointKey)) continue;
					pointKeys.add(pointKey);
					const world = [];
					for (let axis = 0; axis < 3; axis++) {
						let interval = [0, 0];
						for (let component = 0; component < 3; component++) interval = addIntervals(interval, multiplyIntervals([e[component * 4 + axis], e[component * 4 + axis]], [point[component], point[component]]));
						interval = addIntervals(interval, [e[12 + axis], e[12 + axis]]);
						if (!interval.every(Number.isFinite)) throw new Error("Projection bound world-coordinate interval overflowed");
						world.push(interval);
						minimumLower[axis] = Math.min(minimumLower[axis], interval[0]);
						maximumUpper[axis] = Math.max(maximumUpper[axis], interval[1]);
					}
					points.push(world);
				}
				for (let edge = 0; edge < 3; edge++) {
					const direction = linearVector(local[(edge + 1) % 3].map((value, axis) => value - local[edge][axis])), scale = Math.max(...direction.map(Math.abs));
					if (!(scale > 0) || !direction.every(Number.isFinite)) continue;
					let unit = direction.map((v) => v / scale);
					if (unit.find((v) => v !== 0) < 0) unit = unit.map((v) => -v);
					const key = unit.map((v) => v.toPrecision(17)).join(",");
					if (!edges.has(key)) edges.set(key, {
						direction: unit,
						triangleOrdinal: offset / 3
					});
				}
				const u = linearVector(local[1].map((value, axis) => value - local[0][axis])), v = linearVector(local[2].map((value, axis) => value - local[0][axis])), uScale = Math.max(...u.map(Math.abs)), vScale = Math.max(...v.map(Math.abs));
				if (!(uScale > 0 && vScale > 0) || ![...u, ...v].every(Number.isFinite)) continue;
				const uu = u.map((value) => value / uScale), vv = v.map((value) => value / vScale), cross = [
					uu[1] * vv[2] - uu[2] * vv[1],
					uu[2] * vv[0] - uu[0] * vv[2],
					uu[0] * vv[1] - uu[1] * vv[0]
				], normalScale = Math.max(...cross.map(Math.abs));
				if (!(normalScale > 0) || !Number.isFinite(normalScale)) continue;
				let normal = cross.map((value) => value / normalScale);
				if (normal.find((value) => value !== 0) < 0) normal = normal.map((value) => -value);
				const key = normal.map((value) => value.toPrecision(17)).join(",");
				if (!directions.has(key)) directions.set(key, {
					normal,
					meshId: mesh.name || mesh.uuid,
					triangleOrdinal: offset / 3
				});
			}
			const body = {
				meshId: mesh.name || mesh.uuid,
				points,
				bounds: {
					minimumLower,
					maximumUpper
				},
				directions: [...directions.values()],
				edges: [...edges.values()]
			};
			actualProjectionBodyCache.set(mesh, {
				signature,
				body
			});
			if (snapshot) snapshot.body = body;
			return body;
		};
		const a = readBody(aMesh), b = readBody(bMesh), spanForAxis = (axis) => {
			const lower = Math.max(a.bounds.minimumLower[axis], b.bounds.minimumLower[axis]), upper = Math.min(a.bounds.maximumUpper[axis], b.bounds.maximumUpper[axis]);
			return upper <= lower ? 0 : nextUp(upper - lower);
		}, spans = [
			0,
			1,
			2
		].map(spanForAxis);
		const aabbBound = positiveProductUpper(positiveProductUpper(spans[0], spans[1]), spans[2]);
		if (!Number.isFinite(aabbBound)) throw new Error("Projection bound AABB volume is not finite");
		if (spans.some((span) => span === 0)) return {
			schema,
			certified: true,
			upperBoundM3: 0,
			minimumWitness: {
				kind: "outward-rounded-aabb-separation",
				overlapSpanUpperM: spans,
				meshIds: [a.meshId, b.meshId],
				proof: "At least one outward-rounded actual AABB intersection span is exactly empty."
			},
			candidateDirectionCount: a.directions.length + b.directions.length,
			thresholdDecisionMade: false,
			arithmetic: "Local Float32 vertices and stored Double matrixWorld are propagated through IEEE-754 nextDown/nextUp intervals."
		};
		let upperBoundM3 = aabbBound, minimumWitness = {
			kind: "outward-rounded-aabb-intersection-envelope",
			overlapSpanUpperM: spans,
			meshIds: [a.meshId, b.meshId],
			volumeUpperM3: aabbBound
		};
		const stoppedReceipt = (evaluatedDirectionCount) => ({
			schema,
			certified: true,
			upperBoundM3,
			minimumWitness,
			candidateDirectionCount: evaluatedDirectionCount,
			evaluatedDirectionCount,
			searchStoppedEarly: true,
			requestedUpperBoundM3: stopAtUpperBoundM3,
			thresholdDecisionMade: false,
			arithmetic: "Local Float32 vertices and stored Double matrixWorld are propagated through IEEE-754 nextDown/nextUp intervals; this conservative bound needs no unvisited direction."
		});
		if (stopAtUpperBoundM3 !== null && upperBoundM3 <= stopAtUpperBoundM3) return stoppedReceipt(0);
		const projectionRange = (body, normal) => {
			let ranges = activeProjectionSnapshot?.projectionRanges.get(body);
			const key = normal.map((value) => Object.is(value, -0) ? "-0" : value.toPrecision(17)).join(",");
			if (ranges?.has(key)) return ranges.get(key);
			let minimumLower = Infinity, maximumUpper = -Infinity;
			for (const point of body.points) {
				let lo = 0, hi = 0;
				for (let axis = 0; axis < 3; axis++) {
					const n = normal[axis], p = point[axis], negative = n < 0;
					lo = nextDown(lo + nextDown(n * p[negative ? 1 : 0]));
					hi = nextUp(hi + nextUp(n * p[negative ? 0 : 1]));
				}
				minimumLower = Math.min(minimumLower, lo);
				maximumUpper = Math.max(maximumUpper, hi);
			}
			const result = {
				minimumLower,
				maximumUpper
			};
			if (activeProjectionSnapshot) {
				if (!ranges) {
					ranges = /* @__PURE__ */ new Map();
					activeProjectionSnapshot.projectionRanges.set(body, ranges);
				}
				ranges.set(key, result);
			}
			return result;
		};
		const directions = new Map([...a.directions, ...b.directions].map((row) => [row.normal.map((value) => value.toPrecision(17)).join(","), row]));
		function* completeDirections() {
			yield* directions.values();
			for (const ae of a.edges) for (const be of b.edges) {
				const u = ae.direction, v = be.direction, cross = [
					u[1] * v[2] - u[2] * v[1],
					u[2] * v[0] - u[0] * v[2],
					u[0] * v[1] - u[1] * v[0]
				], scale = Math.max(...cross.map(Math.abs));
				if (!(scale > 0) || !Number.isFinite(scale)) continue;
				let normal = cross.map((value) => value / scale);
				if (normal.find((v) => v !== 0) < 0) normal = normal.map((v) => -v);
				const key = normal.map((value) => value.toPrecision(17)).join(",");
				if (directions.has(key)) continue;
				const row = {
					normal,
					meshId: a.meshId + " × " + b.meshId,
					triangleOrdinal: [ae.triangleOrdinal, be.triangleOrdinal]
				};
				directions.set(key, row);
				yield row;
			}
		}
		let evaluatedDirectionCount = 0;
		for (const candidate of completeDirections()) {
			evaluatedDirectionCount++;
			const rangeA = projectionRange(a, candidate.normal), rangeB = projectionRange(b, candidate.normal), orientations = [{
				label: "a-max-vs-b-min",
				left: rangeA.maximumUpper,
				right: rangeB.minimumLower
			}, {
				label: "b-max-vs-a-min",
				left: rangeB.maximumUpper,
				right: rangeA.minimumLower
			}];
			for (const orientation of orientations) {
				const rawDebt = orientation.left - orientation.right;
				if (rawDebt <= 0) return {
					schema,
					certified: true,
					upperBoundM3: 0,
					minimumWitness: {
						kind: "projection-slab-separation",
						meshIds: [a.meshId, b.meshId],
						sourceMeshId: candidate.meshId,
						sourceTriangleOrdinal: candidate.triangleOrdinal,
						direction: candidate.normal,
						orientation: orientation.label,
						leftProjectionUpper: orientation.left,
						rightProjectionLower: orientation.right,
						proof: "Outward-rounded actual-vertex projection intervals are separated."
					},
					candidateDirectionCount: directions.size,
					thresholdDecisionMade: false,
					arithmetic: "Local Float32 vertices and stored Double matrixWorld are propagated through IEEE-754 nextDown/nextUp intervals."
				};
				const debtUpper = nextUp(rawDebt);
				if (!Number.isFinite(debtUpper)) continue;
				for (let axis = 0; axis < 3; axis++) {
					const normalComponent = Math.abs(candidate.normal[axis]);
					if (normalComponent === 0) continue;
					const other = [
						0,
						1,
						2
					].filter((value) => value !== axis), depthUpperM = positiveQuotientUpper(debtUpper, normalComponent), areaUpperM2 = positiveProductUpper(spans[other[0]], spans[other[1]]), volumeUpperM3 = positiveProductUpper(depthUpperM, areaUpperM2);
					if (!Number.isFinite(volumeUpperM3) || volumeUpperM3 >= upperBoundM3) continue;
					upperBoundM3 = volumeUpperM3;
					minimumWitness = {
						kind: "projection-slab",
						meshIds: [a.meshId, b.meshId],
						sourceMeshId: candidate.meshId,
						sourceTriangleOrdinal: candidate.triangleOrdinal,
						direction: candidate.normal,
						orientation: orientation.label,
						dominantCoordinateAxis: axis,
						normalComponentAbs: normalComponent,
						projectedOverlapDebtUpperM: debtUpper,
						slabDepthUpperM: depthUpperM,
						otherAxes: other,
						commonAabbSpanUpperM: other.map((value) => spans[value]),
						areaUpperM2,
						volumeUpperM3,
						proof: "Intersection is confined to the outward-bounded projection slab; Fubini bounds its volume by slab depth times both common AABB spans."
					};
				}
			}
			if (stopAtUpperBoundM3 !== null && upperBoundM3 <= stopAtUpperBoundM3) return stoppedReceipt(evaluatedDirectionCount);
		}
		return {
			schema,
			certified: true,
			upperBoundM3,
			minimumWitness,
			candidateDirectionCount: directions.size,
			thresholdDecisionMade: false,
			arithmetic: "Local Float32 vertices and stored Double matrixWorld are propagated through IEEE-754 nextDown/nextUp intervals; projection, division and products are rounded outward."
		};
	} catch (error) {
		return failure(error?.message ?? String(error));
	}
}
function actualProjectionWorldBounds(mesh) {
	const receipt = actualProjectionSlabOverlapBound(mesh, mesh, { stopAtUpperBoundM3: Number.MAX_VALUE });
	if (!receipt.certified) throw Error(receipt.issue);
	const body = activeProjectionSnapshot?.get(mesh)?.body ?? actualProjectionBodyCache.get(mesh)?.body;
	if (!body) throw Error("Missing bound actual projection body");
	return {
		minimum: body.bounds.minimumLower.slice(),
		maximum: body.bounds.maximumUpper.slice()
	};
}
function supportsExactIntersectionComponentView(mesh) {
	const geometry = mesh?.geometry, position = geometry?.attributes?.position, index = geometry?.index, triangleCount = index?.count ?? position?.count, draw = geometry?.drawRange;
	return !!position && position.array instanceof Float32Array && position.itemSize === 3 && !position.normalized && !position.isInterleavedBufferAttribute && !index?.normalized && triangleCount > 0 && triangleCount % 3 === 0 && geometry.groups?.length === 0 && draw?.start === 0 && !(Number.isFinite(draw.count) && draw.count < triangleCount) && !mesh.isInstancedMesh && !mesh.isSkinnedMesh && !Object.values(geometry.morphAttributes ?? {}).some((rows) => rows?.length) && Object.values(geometry.attributes).every((attribute) => !attribute.isInterleavedBufferAttribute && attribute.count === position.count);
}
function exactIntersectionComponentOwners(owners, { geometryCache, ownedGeometries, openRoofSurfaces }) {
	return owners.map((owner) => {
		const meshes = [];
		for (const source of owner.meshes) {
			if (openRoofSurfaces.has(source) || !supportsExactIntersectionComponentView(source)) {
				meshes.push(source);
				continue;
			}
			const snapshot = activeProjectionSnapshot?.get(source);
			if (snapshot?.componentViews) {
				meshes.push(...snapshot.componentViews);
				continue;
			}
			let geometries = geometryCache.get(source.geometry);
			if (!geometries) {
				const split = splitExactF32TriangleComponents(source.geometry);
				if (!split.allOriginalTrianglesPreserved || !split.geometries.length) throw Error("Exact intersection component view did not preserve the complete source triangle roster");
				geometries = split.geometries;
				if (geometries.length > 1) {
					for (const geometry of geometries) if (geometry !== source.geometry) (snapshot ? activeProjectionSnapshot.ownedGeometries : ownedGeometries).add(geometry);
				}
				geometryCache.set(source.geometry, geometries);
			}
			if (geometries.length === 1 && geometries[0] === source.geometry) {
				if (snapshot) snapshot.componentViews = [source];
				meshes.push(source);
				continue;
			}
			source.updateWorldMatrix(true, false);
			const componentViews = [];
			for (let index = 0; index < geometries.length; index++) {
				const view = new T.Mesh(geometries[index], source.material);
				view.name = `${source.name || source.uuid}::exact-triangle-component-${index}`;
				view.matrixAutoUpdate = false;
				view.matrix.copy(source.matrixWorld);
				view.matrixWorldNeedsUpdate = true;
				view.updateMatrixWorld(true);
				componentViews.push(view);
				meshes.push(view);
				if (snapshot) activeProjectionSnapshot.set(view, {
					fingerprint: projectionSnapshotFingerprint(view),
					geometry: view.geometry,
					material: view.material,
					body: null
				});
			}
			if (snapshot) snapshot.componentViews = componentViews;
		}
		return {
			id: owner.id,
			meshes,
			sourceMeshCount: owner.meshes.length
		};
	});
}
function auditActualLogicalOwnerIntersections(firstOwners, secondOwners, { openRoofSurfaces = /* @__PURE__ */ new Set() } = {}) {
	const gateM3 = 1e-9, meshSet = /* @__PURE__ */ new Set(), ownerIds = /* @__PURE__ */ new Set(), validate = (owners) => {
		if (!Array.isArray(owners) || !owners.length) throw Error("Actual owner audit needs a nonempty complete owner roster");
		return owners.map((owner) => {
			if (typeof owner.id !== "string" || !owner.id || ownerIds.has(owner.id) || !Array.isArray(owner.meshes) || !owner.meshes.length) throw Error("Invalid or repeated actual logical owner");
			ownerIds.add(owner.id);
			for (const mesh of owner.meshes) {
				if (!mesh?.isMesh || meshSet.has(mesh)) throw Error("Missing or repeated actual physical body");
				meshSet.add(mesh);
			}
			return {
				id: owner.id,
				meshes: owner.meshes
			};
		});
	}, first = validate(firstOwners), second = validate(secondOwners), originalFirstBodyCount = first.reduce((n, owner) => n + owner.meshes.length, 0), originalSecondBodyCount = second.reduce((n, owner) => n + owner.meshes.length, 0), view = /* @__PURE__ */ new DataView(/* @__PURE__ */ new ArrayBuffer(8)), nextUp = (value) => {
		if (value === 0) return Number.MIN_VALUE;
		view.setFloat64(0, value, false);
		view.setBigUint64(0, view.getBigUint64(0, false) + (value > 0 ? 1n : -1n), false);
		return view.getFloat64(0, false);
	}, sumUp = (a, b) => a === 0 && b === 0 ? 0 : nextUp(a + b), doubleQ = (value) => {
		view.setFloat64(0, value, false);
		const bits = view.getBigUint64(0, false), e = Number(bits >> 52n & 2047n), f = bits & (1n << 52n) - 1n, n = (bits >> 63n ? -1n : 1n) * (e ? 1n << 52n | f : f), power = e ? e - 1075 : -1074;
		return power >= 0 ? [n << BigInt(power), 1n] : [n, 1n << BigInt(-power)];
	}, rationalUpper = (rational, approximation) => {
		const [n, d] = rational.split("/").map(BigInt);
		if (n < 0n || d <= 0n) throw Error("Invalid exact actual intersection volume");
		if (n === 0n) return 0;
		if (!Number.isFinite(approximation) || approximation < 0) throw Error("Nonfinite exact actual intersection volume");
		for (let attempt = 0; attempt < 8; attempt++) {
			const [a, b] = doubleQ(approximation);
			if (a * d >= n * b) return approximation;
			approximation = nextUp(approximation);
		}
		throw Error("Exact actual intersection has no outward numeric bound");
	};
	const ownedGeometries = /* @__PURE__ */ new Set(), geometryCache = /* @__PURE__ */ new Map();
	if (!(openRoofSurfaces instanceof Set) || [...openRoofSurfaces].some((mesh) => !second.some((owner) => owner.meshes.includes(mesh)))) throw Error("An explicit open roof sheet must belong to the complete receiver roster");
	try {
		const componentFirst = exactIntersectionComponentOwners(first, {
			geometryCache,
			ownedGeometries,
			openRoofSurfaces
		}), componentSecond = exactIntersectionComponentOwners(second, {
			geometryCache,
			ownedGeometries,
			openRoofSurfaces
		}), componentMeshes = new Set([...componentFirst, ...componentSecond].flatMap((owner) => owner.meshes));
		return withActualProjectionSnapshot([...meshSet, ...componentMeshes], () => {
			const bounds = new Map([...componentMeshes].map((mesh) => [mesh, actualProjectionWorldBounds(mesh)])), cells = /* @__PURE__ */ new Map(), tools = /* @__PURE__ */ new Map(), groups = [], refinements = [], failures = [], surfaceChecks = [];
			for (const roof of openRoofSurfaces) if (!isPlanarOpenRoofSurface(roof) && !isFoldedRidgeSurface(roof)) throw Error("The declared roof receiver is not a measured open roof sheet");
			let completePairCount = 0, candidatePairs = 0, projectionSeparatedPairs = 0;
			const getCells = (mesh) => {
				if (!cells.has(mesh)) cells.set(mesh, exactCellsInProjectionSnapshot(mesh));
				return cells.get(mesh);
			};
			for (const source of componentFirst) for (const receiver of componentSecond) {
				const pairs = [];
				completePairCount += source.sourceMeshCount * receiver.sourceMeshCount;
				for (const a of source.meshes) for (const b of receiver.meshes) {
					const A = bounds.get(a), B = bounds.get(b), open = openRoofSurfaces.has(b);
					if ([
						0,
						1,
						2
					].some((axis) => open ? A.maximum[axis] < B.minimum[axis] || B.maximum[axis] < A.minimum[axis] : A.maximum[axis] <= B.minimum[axis] || B.maximum[axis] <= A.minimum[axis])) continue;
					candidatePairs++;
					if (open) {
						const row = {
							source: source.id,
							receiver: receiver.id,
							a: a.name,
							b: b.name
						};
						try {
							const contact = measureOpenSurfaceAgainstExactStock(b, getCells(a));
							surfaceChecks.push({
								...row,
								...contact
							});
							if (!contact.passed) failures.push({
								...row,
								issue: "Actual roof sheet crosses positive-area closed material"
							});
						} catch (error) {
							failures.push({
								...row,
								issue: error.message
							});
						}
						continue;
					}
					const receipt = actualProjectionSlabOverlapBound(a, b, { stopAtUpperBoundM3: 1e-14 });
					if (!receipt.certified || !Number.isFinite(receipt.upperBoundM3)) {
						failures.push({
							source: source.id,
							receiver: receiver.id,
							a: a.name,
							b: b.name,
							issue: receipt.issue ?? "Unbounded actual projection"
						});
						continue;
					}
					projectionSeparatedPairs += Number(receipt.upperBoundM3 === 0);
					pairs.push({
						a,
						b,
						upperBoundM3: receipt.upperBoundM3
					});
				}
				if (!pairs.length) continue;
				const total = () => pairs.reduce((sum, pair) => sumUp(sum, pair.upperBoundM3), 0);
				let upperBoundM3 = total(), exactRefinedPairs = 0;
				pairs.sort((a, b) => b.upperBoundM3 - a.upperBoundM3);
				for (const pair of pairs) {
					if (upperBoundM3 <= gateM3) break;
					try {
						const a = getCells(pair.a), b = getCells(pair.b);
						if (!a.exactSourceVolumeConserved || !b.exactSourceVolumeConserved || !a.allPositiveCellsRetained || !b.allPositiveCellsRetained) throw Error("Incomplete actual source decomposition");
						if (!tools.has(pair.b)) {
							const snapshot = activeProjectionSnapshot?.get(pair.b);
							if (snapshot && !snapshot.exactTools) snapshot.exactTools = b.cells.map((cell, i) => ({
								id: pair.b.name + "::actual-cell-" + i,
								planes: exactConvexCellPlanes(cell)
							}));
							tools.set(pair.b, snapshot?.exactTools ?? b.cells.map((cell, i) => ({
								id: pair.b.name + "::actual-cell-" + i,
								planes: exactConvexCellPlanes(cell)
							})));
						}
						const exact = partitionConvexCellsByPlaneTools(a.cells, tools.get(pair.b), { exactPlanar: true });
						if (!exact.exactConservation || exact.exactSourceM3 !== a.exactSourceVolumeM3) throw Error("Actual intersection lost exact source conservation");
						const bound = rationalUpper(exact.exactRemovedM3, exact.removedVolumeM3), priorProjectionBoundM3 = pair.upperBoundM3;
						pair.upperBoundM3 = Math.min(pair.upperBoundM3, bound);
						exactRefinedPairs++;
						refinements.push({
							source: source.id,
							receiver: receiver.id,
							a: pair.a.name,
							b: pair.b.name,
							exactIntersectionM3: exact.exactRemovedM3,
							exactSourceM3: exact.exactSourceM3,
							exactRetainedM3: exact.exactRetainedM3,
							exactConservation: true,
							upperBoundM3: pair.upperBoundM3,
							priorProjectionBoundM3,
							sourceCellCount: a.cells.length,
							receiverCellCount: b.cells.length
						});
						upperBoundM3 = total();
						const [n, d] = exact.exactRemovedM3.split("/").map(BigInt);
						if (n * 1000000000n > d) break;
					} catch (error) {
						failures.push({
							source: source.id,
							receiver: receiver.id,
							a: pair.a.name,
							b: pair.b.name,
							issue: String(error.message)
						});
					}
				}
				groups.push({
					source: source.id,
					receiver: receiver.id,
					pairCount: pairs.length,
					exactRefinedPairs,
					actualIntersectionUpperBoundM3: upperBoundM3
				});
			}
			return {
				schema: "actual-logical-owner-intersection-audit-v1",
				passed: failures.length === 0 && groups.every((group) => group.actualIntersectionUpperBoundM3 <= gateM3),
				completePairCount,
				firstOwnerCount: first.length,
				secondOwnerCount: second.length,
				firstBodyCount: originalFirstBodyCount,
				secondBodyCount: originalSecondBodyCount,
				candidatePairs,
				projectionSeparatedPairs,
				gateM3,
				ownerPairs: groups,
				refinements,
				failures,
				...openRoofSurfaces.size ? { surfaceChecks } : {},
				method: "Complete outward-rounded actual affine AABBs and projection slabs; exact edge-connected F32 triangle components are audited as temporary views, and largest component bounds are refined by complete rational actual convex-cell intersections summed at whole logical-owner scope.",
				wholeAssemblyApproved: false,
				capacityApproved: false
			};
		});
	} finally {
		for (const geometry of ownedGeometries) geometry.dispose();
	}
}

//#endregion
export { actualProjectionSlabOverlapBound, actualProjectionWorldBounds, actualTriangleFaceContacts, auditActualLogicalOwnerIntersections, cleanExactF32ZeroAreaTrianglesConformally, splitExactF32TriangleComponents, withActualProjectionSnapshot };