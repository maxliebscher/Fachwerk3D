import { affineCellPoseHierarchy } from "./machinedStock.js";
import * as T from "three";

//#region ../src/gen/roofSurfaceOpening.js
const receivingSurfacePlans = /* @__PURE__ */ new WeakMap();
function receivingInteger(value) {
	const view = /* @__PURE__ */ new DataView(/* @__PURE__ */ new ArrayBuffer(8));
	view.setFloat64(0, value, true);
	const bits = view.getBigUint64(0, true), exponent = Number(bits >> 52n & 2047n);
	if (exponent === 2047) throw Error("Nonfinite receiving-surface point");
	return (bits >> 63n ? -1n : 1n) * ((bits & (1n << 52n) - 1n) + (exponent ? 1n << 52n : 0n)) << BigInt(exponent ? exponent - 1 : 0);
}
function receivingArea(polygon) {
	if (polygon.length < 3) return 0;
	const a = polygon[0].map(receivingInteger);
	let sum = 0n;
	for (let i = 1; i + 1 < polygon.length; i++) {
		const b = polygon[i].map(receivingInteger), c = polygon[i + 1].map(receivingInteger);
		sum += (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
	}
	if (sum === 0n) return 0;
	const sign = sum < 0n ? -1 : 1, absolute = sum < 0n ? -sum : sum, shift = Math.max(0, absolute.toString(2).length - 52);
	return sign * Number(absolute >> BigInt(shift)) * 2 ** (shift - 2149);
}
function receivingClip(polygon, value, interpolate) {
	if (!polygon.length) return [];
	const out = [];
	let a = polygon.at(-1), fa = value(a);
	for (const b of polygon) {
		const fb = value(b);
		if (fa >= 0 !== fb >= 0) out.push(interpolate(a, b, fa / (fa - fb)));
		if (fb >= 0) out.push(b);
		a = b;
		fa = fb;
	}
	return out;
}
function receivingCut(polygon, cutter, expansion) {
	let inside = polygon;
	const outside = [], lerp = (a, b, t) => [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])];
	for (let i = 0; i < cutter.length && inside.length; i++) {
		const a = cutter[i], b = cutter[(i + 1) % cutter.length], dx = b[0] - a[0], dy = b[1] - a[1];
		if (dx === 0 && dy === 0) continue;
		const value = (p) => dx * (p[1] - a[1]) - dy * (p[0] - a[0]) + expansion * Math.hypot(dx, dy), part = receivingClip(inside, (p) => -value(p), lerp);
		if (receivingArea(part) > 0) outside.push(part);
		inside = receivingClip(inside, value, lerp);
	}
	return {
		inside,
		outside
	};
}
function receivingTriangles(meshes) {
	const rows = [];
	for (const mesh of meshes) {
		if (!mesh?.isMesh || mesh.isInstancedMesh || mesh.isSkinnedMesh) throw Error("Receiving coverage requires ordinary actual meshes");
		mesh.updateWorldMatrix(true, false);
		const g = mesh.geometry, p = g?.attributes.position, ix = g?.index, count = ix?.count ?? p?.count;
		if (!(p?.array instanceof Float32Array) || p.itemSize !== 3 || p.normalized || p.isInterleavedBufferAttribute || g.isInstancedBufferGeometry || ix && (ix.itemSize !== 1 || ix.normalized || ix.isInterleavedBufferAttribute || !(ix.array instanceof Uint16Array || ix.array instanceof Uint32Array)) || !count || count % 3 || g.drawRange.start !== 0 || g.drawRange.count !== Infinity && g.drawRange.count !== count || Object.values(g.morphAttributes ?? {}).some((rows) => rows.length) || !mesh.matrixWorld.elements.every(Number.isFinite) || [
			3,
			7,
			11
		].some((i) => mesh.matrixWorld.elements[i] !== 0) || mesh.matrixWorld.elements[15] !== 1 || mesh.matrixWorld.determinant() === 0) throw Error("Receiving coverage requires complete finite Float32 triangles");
		if (Array.isArray(mesh.material)) {
			let end = 0;
			for (const group of [...g.groups].sort((a, b) => a.start - b.start)) {
				if (!Number.isInteger(group.start) || !Number.isInteger(group.count) || group.start !== end || group.count <= 0 || group.count % 3 || !Number.isInteger(group.materialIndex) || !mesh.material[group.materialIndex]) throw Error("Receiving coverage requires complete material groups");
				end += group.count;
			}
			if (end !== count) throw Error("Receiving coverage requires complete material groups");
		}
		for (let i = 0; i < count; i += 3) {
			const points = [
				0,
				1,
				2
			].map((k) => {
				const id = ix ? ix.getX(i + k) : i + k;
				if (!Number.isInteger(id) || id < 0 || id >= p.count) throw Error("Invalid receiving triangle index");
				return new T.Vector3().fromBufferAttribute(p, id).applyMatrix4(mesh.matrixWorld);
			}), triangle = new T.Triangle(...points);
			if (!points.every((p) => p.toArray().every(Number.isFinite)) || !(triangle.getArea() > 0)) throw Error("Receiving coverage contains a nonpositive actual triangle");
			rows.push({
				mesh,
				triangleOrdinal: i / 3,
				points,
				triangle,
				bounds: new T.Box3().setFromPoints(points)
			});
		}
	}
	return rows;
}
function auditRoofReceivingSurfaceCoverage(plan) {
	const state = receivingSurfacePlans.get(plan);
	if (!state) throw Error("Receiving coverage requires its original bound plan");
	for (const key of ["panels", "receivers"]) if (plan[key]?.length !== state[key].length || plan[key].some((mesh, i) => mesh !== state[key][i])) throw Error("Receiving coverage roster changed");
	if (plan.clearance.some((v, i) => v !== state.clearance[i]) || plan.clearance.length !== 3) throw Error("Receiving coverage clearance changed");
	for (const row of state.bindings) if (profileCapMeshBinding(row.mesh) !== row.binding || row.materials.some((m, i) => m !== (Array.isArray(row.mesh.material) ? row.mesh.material : [row.mesh.material])[i])) throw Error("Receiving coverage source, output or material binding changed");
	const receivers = receivingTriangles(state.receivers), panels = receivingTriangles(state.panels), offset = new T.Vector3(...state.clearance), rows = [];
	for (const panel of panels) {
		const points = panel.points.map((p) => p.clone().sub(offset)), origin = points[0], axis = points[1].clone().sub(origin).normalize(), normal = new T.Triangle(...points).getNormal(new T.Vector3()), vertical = normal.clone().cross(axis), project = (p) => {
			const q = p.clone().sub(origin);
			return [q.dot(axis), q.dot(vertical)];
		}, world = (p) => origin.clone().addScaledVector(axis, p[0]).addScaledVector(vertical, p[1]), source = points.map(project), projectionDeviationM = Math.max(...points.map((p) => world(project(p)).distanceTo(p))), bounds = new T.Box3().setFromPoints(points).expandByScalar(2e-6), candidates = [];
		if (!(receivingArea(source) > 0)) throw Error("Receiving panel projection lost its positive actual area");
		for (const receiver of receivers) {
			if (!bounds.intersectsBox(receiver.bounds)) continue;
			let polygon = receivingClip(receiver.points, (p) => 2e-6 - p.clone().sub(origin).dot(normal), (a, b, t) => a.clone().lerp(b, t));
			polygon = receivingClip(polygon, (p) => 2e-6 + p.clone().sub(origin).dot(normal), (a, b, t) => a.clone().lerp(b, t)).map(project);
			const area = receivingArea(polygon);
			if (area < 0) polygon.reverse();
			if (area !== 0) candidates.push({
				receiver,
				polygon
			});
		}
		const pieces = [];
		let maximumDistanceM = 0;
		for (const { receiver } of candidates) {
			const distance = projectionDeviationM + Math.max(...points.map((p) => receiver.triangle.closestPointToPoint(p, new T.Vector3()).distanceTo(p)));
			if (!(distance <= 2e-6)) continue;
			maximumDistanceM = distance;
			pieces.push({
				receiverUuid: receiver.mesh.uuid,
				triangleOrdinal: receiver.triangleOrdinal,
				areaM2: receivingArea(source),
				maximumDistanceM: distance,
				domainExpansionM: 0,
				convexDistanceProof: true
			});
			break;
		}
		let remaining = pieces.length ? [] : [source];
		for (const expansion of [
			0,
			1e-12,
			1e-9,
			1e-7,
			5e-7,
			1e-6
		]) {
			for (const { receiver, polygon } of candidates) {
				const after = [];
				for (const part of remaining) {
					const cut = receivingCut(part, polygon, expansion);
					if (!(receivingArea(cut.inside) > 0)) {
						after.push(part);
						continue;
					}
					const distance = projectionDeviationM + Math.max(...cut.inside.map((p) => {
						const point = world(p);
						return receiver.triangle.closestPointToPoint(point, new T.Vector3()).distanceTo(point);
					}));
					if (distance > 2e-6) {
						after.push(part);
						continue;
					}
					maximumDistanceM = Math.max(maximumDistanceM, distance);
					pieces.push({
						receiverUuid: receiver.mesh.uuid,
						triangleOrdinal: receiver.triangleOrdinal,
						areaM2: receivingArea(cut.inside),
						maximumDistanceM: distance,
						domainExpansionM: expansion
					});
					after.push(...cut.outside);
				}
				remaining = after;
				if (!remaining.length) break;
			}
			if (!remaining.length) break;
		}
		if (remaining.length) {
			let budget = 512;
			const certify = (poly, depth) => {
				if (!poly.length || --budget < 0) return null;
				const vertices = poly.map(world);
				const covered = vertices.map(() => false);
				for (const { receiver } of candidates) {
					const ds = vertices.map((point, i) => {
						const d = projectionDeviationM + receiver.triangle.closestPointToPoint(point, new T.Vector3()).distanceTo(point);
						if (d <= 2e-6) covered[i] = true;
						return d;
					});
					const max = Math.max(...ds);
					if (max <= 2e-6) return [{
						receiverUuid: receiver.mesh.uuid,
						triangleOrdinal: receiver.triangleOrdinal,
						areaM2: Math.abs(receivingArea(poly)),
						maximumDistanceM: max,
						domainExpansionM: 0,
						convexDistanceProof: true
					}];
				}
				if (!covered.every(Boolean) || depth >= 24) return null;
				const ranges = [0, 1].map((i) => {
					const values = poly.map((p) => p[i]);
					return [Math.min(...values), Math.max(...values)];
				});
				const axis = ranges[0][1] - ranges[0][0] >= ranges[1][1] - ranges[1][0] ? 0 : 1;
				const [lo, hi] = ranges[axis], mid = (lo + hi) / 2;
				if (!(lo < mid && mid < hi)) return null;
				const lerp = (a, b, t) => [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])];
				const left = certify(receivingClip(poly, (p) => mid - p[axis], lerp), depth + 1);
				if (!left) return null;
				const right = certify(receivingClip(poly, (p) => p[axis] - mid, lerp), depth + 1);
				return right ? left.concat(right) : null;
			};
			remaining = remaining.filter((part) => {
				const verified = certify(part, 0);
				if (!verified) return true;
				for (const proof of verified) {
					maximumDistanceM = Math.max(maximumDistanceM, proof.maximumDistanceM);
					pieces.push(proof);
				}
				return false;
			});
		}
		const areaM2 = receivingArea(source), uncoveredAreaM2 = remaining.reduce((sum, p) => sum + Math.abs(receivingArea(p)), 0), coveredAreaM2 = pieces.reduce((sum, p) => sum + p.areaM2, 0), areaAccountingResidualM2 = Math.abs(coveredAreaM2 + uncoveredAreaM2 - areaM2), areaAccountingLimitM2 = 128 * Number.EPSILON * Math.max(areaM2, ...source.flat().map((v) => v * v)) * Math.max(1, pieces.length + remaining.length), areaAccountingPassed = areaAccountingResidualM2 <= areaAccountingLimitM2;
		rows.push({
			panelUuid: panel.mesh.uuid,
			triangleOrdinal: panel.triangleOrdinal,
			areaM2,
			projectionDeviationM,
			uncoveredAreaM2,
			coveredAreaM2,
			areaAccountingResidualM2,
			areaAccountingLimitM2,
			areaAccountingPassed,
			maximumDistanceM,
			pieces,
			passed: uncoveredAreaM2 === 0 && areaAccountingPassed
		});
	}
	return {
		schema: "actual-finite-roof-receiving-surface-coverage-v1",
		passed: rows.every((row) => row.passed),
		panelTriangleCount: rows.length,
		receiverTriangleCount: receivers.length,
		maximumDistanceLimitM: 2e-6,
		clearance: [...state.clearance],
		rows,
		method: "finite convex polygon partition; convex triangle distance bounded at every piece vertex",
		exactZeroGapClaim: false,
		weatherClosureApproved: false,
		wholeAssemblyApproved: false
	};
}
function planRoofReceivingSurfaceCoverage({ panels, receivers, clearance = [
	0,
	0,
	0
] } = {}) {
	if (!Array.isArray(panels) || !panels.length || !Array.isArray(receivers) || !receivers.length || new Set(panels).size !== panels.length || new Set(receivers).size !== receivers.length || panels.some((mesh) => receivers.includes(mesh)) || !Array.isArray(clearance) || clearance.length !== 3 || !clearance.every(Number.isFinite)) throw Error("Receiving coverage requires complete panels, receivers and finite clearance");
	receivingTriangles(panels);
	receivingTriangles(receivers);
	const bindings = [.../* @__PURE__ */ new Set([...panels, ...receivers])].map((mesh) => ({
		mesh,
		binding: profileCapMeshBinding(mesh),
		materials: [...Array.isArray(mesh.material) ? mesh.material : [mesh.material]]
	})), plan = {
		schema: "bound-roof-receiving-surface-plan-v1",
		panels: [...panels],
		receivers: [...receivers],
		clearance: [...clearance]
	};
	receivingSurfacePlans.set(plan, {
		panels: [...panels],
		receivers: [...receivers],
		clearance: [...clearance],
		bindings
	});
	plan.coverage = auditRoofReceivingSurfaceCoverage(plan);
	return plan;
}
const profileCapMeshBinding = (mesh) => {
	mesh.updateWorldMatrix(true, false);
	const geometry = mesh.geometry, attributes = Object.entries(geometry.attributes).map(([name, a]) => {
		if (a.isInterleavedBufferAttribute || !Array.from(a.array).every(Number.isFinite)) throw Error("Profile layer cap requires complete finite source attributes");
		return [
			name,
			a.array.constructor.name,
			a.itemSize,
			a.normalized,
			Array.from(a.array)
		];
	});
	return JSON.stringify({
		uuid: mesh.uuid,
		parent: mesh.parent?.uuid ?? null,
		geometry: geometry.uuid,
		attributes,
		index: geometry.index ? [geometry.index.array.constructor.name, Array.from(geometry.index.array)] : null,
		groups: geometry.groups,
		drawRange: [geometry.drawRange.start, geometry.drawRange.count === Infinity ? "Infinity" : geometry.drawRange.count],
		matrix: mesh.matrixWorld.toArray(),
		materials: (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).map((m) => m.uuid)
	});
};
function isFoldedRidgeSurface(mesh) {
	const d = mesh?.userData, g = mesh?.geometry, p = g?.attributes?.position;
	if (d?.roof !== true || d.kind !== "ziegel" || d.roofSurfaceRole !== "ridge-cap" || d.roofGeometryRepresentation !== "open-surface" || !p || g.index || p.count % 3) return false;
	const a = new T.Vector3(), b = new T.Vector3(), c = new T.Vector3();
	let curved = false;
	for (let i = 0; i < p.count; i += 3) {
		a.fromBufferAttribute(p, i);
		b.fromBufferAttribute(p, i + 1);
		c.fromBufferAttribute(p, i + 2);
		const n = b.sub(a).cross(c.sub(a)), length = n.lengthSq();
		if (!Number.isFinite(length) || !length || n.y < 0) return false;
		if (n.y > 0 && n.x !== 0) curved = true;
	}
	return curved;
}
function isPlanarOpenRoofSurface(mesh) {
	mesh.updateWorldMatrix(true, false);
	const p = mesh.geometry?.attributes.position, ix = mesh.geometry?.index;
	if (!p) return false;
	const vertices = [], ids = /* @__PURE__ */ new Map(), triangles = [];
	let scale = 1;
	for (let i = 0; i < (ix?.count ?? p.count); i++) {
		const v = new T.Vector3().fromBufferAttribute(p, ix ? ix.getX(i) : i).applyMatrix4(mesh.matrixWorld);
		if (!v.toArray().every(Number.isFinite)) return false;
		scale = Math.max(scale, ...v.toArray().map(Math.abs));
		const key = v.toArray().join(",");
		if (!ids.has(key)) {
			ids.set(key, vertices.length);
			vertices.push(v);
		}
		triangles.push(ids.get(key));
	}
	let plane = null;
	const edges = /* @__PURE__ */ new Map();
	for (let i = 0; i < triangles.length; i += 3) {
		const t = triangles.slice(i, i + 3);
		if (t.length !== 3 || new Set(t).size !== 3) return false;
		const tri = new T.Triangle(...t.map((j) => vertices[j]));
		if (tri.getArea() === 0) return false;
		if (!plane) plane = new T.Plane().setFromCoplanarPoints(tri.a, tri.b, tri.c);
		for (let k = 0; k < 3; k++) {
			const key = [t[k], t[(k + 1) % 3]].sort((a, b) => a - b).join("/");
			edges.set(key, (edges.get(key) || 0) + 1);
		}
	}
	return !!plane && vertices.every((v) => Math.abs(plane.distanceToPoint(v)) <= Number.EPSILON * scale * 64) && [...edges.values()].some((n) => n === 1) && [...edges.values()].every((n) => n <= 2);
}
function clipRoofSurfaceAgainstConvexSolids(mesh, hosts, { expansionM = 0, exact = false, portable = false, outerUnionBoundaryExpansion = false, reuseUnchangedSource = false } = {}) {
	if (typeof reuseUnchangedSource !== "boolean" || reuseUnchangedSource && !exact) throw Error("Unchanged source reuse requires the exact roof partition");
	if (typeof portable !== "boolean" || portable && exact || typeof outerUnionBoundaryExpansion !== "boolean" || outerUnionBoundaryExpansion && exact) throw Error("Portable bounded roof output requires the bounded source clip");
	if (exact) return clipExactRoofSurfaceAgainstConvexSolids(mesh, hosts, {
		expansionM,
		reuseUnchangedSource
	});
	if (!mesh?.isMesh || !Array.isArray(hosts) || hosts.some((host) => !host?.isMesh)) throw Error("Expected one roof mesh and actual host meshes");
	if (!Number.isFinite(expansionM) || expansionM < 0) throw Error("Invalid roof-surface clip expansion");
	if (!mesh.geometry?.attributes?.position || mesh.geometry.groups.length > 1) throw Error("Unsupported roof-surface attributes/groups");
	const key = (p) => p.toArray().map((v) => Math.round(v / 1e-8)).join(",");
	const hostBoundaryTopology = outerUnionBoundaryExpansion ? (() => {
		const faceKey = (points) => points.map((point) => point.toArray().map((value) => {
			const scaled = value * 0xe8d4a51000;
			if (!Number.isFinite(scaled) || Math.abs(scaled) > Number.MAX_SAFE_INTEGER) throw Error("Outer-union host face exceeds the bounded 1e-12 m key range");
			return String(Math.round(scaled));
		}).join(",")).sort().join("|"), incidence = /* @__PURE__ */ new Map();
		let triangleCount = 0;
		const dyadic = (value) => {
			if (!Number.isFinite(value)) throw Error("Outer-union face overlap contains a nonfinite coordinate");
			if (value === 0) return {
				n: 0n,
				e: 0
			};
			const data = /* @__PURE__ */ new DataView(/* @__PURE__ */ new ArrayBuffer(8));
			data.setFloat64(0, value, false);
			const bits = data.getBigUint64(0, false), sign = bits >> 63n ? -1n : 1n, exponent = Number(bits >> 52n & 2047n), fraction = bits & 4503599627370495n;
			return exponent === 0 ? {
				n: sign * fraction,
				e: -1074
			} : {
				n: sign * (1n << 52n | fraction),
				e: exponent - 1023 - 52
			};
		};
		const addDyadic = (a, b) => {
			const e = Math.min(a.e, b.e);
			return {
				n: (a.n << BigInt(a.e - e)) + (b.n << BigInt(b.e - e)),
				e
			};
		}, negDyadic = (a) => ({
			n: -a.n,
			e: a.e
		}), subDyadic = (a, b) => addDyadic(a, negDyadic(b)), mulDyadic = (a, b) => ({
			n: a.n * b.n,
			e: a.e + b.e
		});
		const orientSign = (a, b, c) => {
			const ax = dyadic(a[0]), ay = dyadic(a[1]), bx = dyadic(b[0]), by = dyadic(b[1]), cx = dyadic(c[0]), cy = dyadic(c[1]), det = subDyadic(mulDyadic(subDyadic(bx, ax), subDyadic(cy, ay)), mulDyadic(subDyadic(by, ay), subDyadic(cx, ax)));
			return det.n < 0n ? -1 : det.n > 0n ? 1 : 0;
		};
		const strictInside2D = (point, triangle) => {
			const signs = [
				orientSign(triangle[0], triangle[1], point),
				orientSign(triangle[1], triangle[2], point),
				orientSign(triangle[2], triangle[0], point)
			];
			return signs.every((sign) => sign > 0) || signs.every((sign) => sign < 0);
		};
		const properEdgesCross = (a, b, c, d) => {
			const abC = orientSign(a, b, c), abD = orientSign(a, b, d), cdA = orientSign(c, d, a), cdB = orientSign(c, d, b);
			return abC * abD < 0 && cdA * cdB < 0;
		};
		const positiveTriangleOverlap = (first, second, dropAxis) => {
			const project = (point) => {
				const values = point.toArray();
				return dropAxis === 0 ? [values[1], values[2]] : dropAxis === 1 ? [values[0], values[2]] : [values[0], values[1]];
			}, a = first.points.map(project), b = second.points.map(project);
			if (a.some((point) => strictInside2D(point, b)) || b.some((point) => strictInside2D(point, a))) return true;
			for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) if (properEdgesCross(a[i], a[(i + 1) % 3], b[j], b[(j + 1) % 3])) return true;
			const centroid = (triangle) => [(triangle[0][0] + triangle[1][0] + triangle[2][0]) / 3, (triangle[0][1] + triangle[1][1] + triangle[2][1]) / 3];
			return strictInside2D(centroid(a), b) || strictInside2D(centroid(b), a);
		};
		const faceRows = [];
		for (const host of hosts) {
			host.updateWorldMatrix(true, false);
			const position = host.geometry?.attributes?.position, index = host.geometry?.index, count = index?.count ?? position?.count;
			if (!position || !count || count % 3 || position.normalized || position.isInterleavedBufferAttribute || !Array.from(position.array).every(Number.isFinite) || index && (index.itemSize !== 1 || index.normalized || index.isInterleavedBufferAttribute) || !host.matrixWorld.elements.every(Number.isFinite)) throw Error("Outer-union boundary expansion requires complete finite actual host triangles");
			for (let i = 0; i < count; i += 3) {
				const points = [
					0,
					1,
					2
				].map((k) => new T.Vector3().fromBufferAttribute(position, index ? index.getX(i + k) : i + k).applyMatrix4(host.matrixWorld)), tri = new T.Triangle(...points);
				if (!(tri.getArea() > 0)) throw Error("Outer-union boundary expansion found a nonpositive actual host face");
				const box = new T.Box3().setFromPoints(points), row = {
					host,
					triangleOrdinal: i / 3,
					points,
					normal: tri.getNormal(new T.Vector3()),
					box,
					area: tri.getArea()
				}, id = faceKey(points), rows = incidence.get(id) ?? [];
				rows.push(row);
				incidence.set(id, rows);
				faceRows.push(row);
				triangleCount++;
			}
		}
		const internalFaces = /* @__PURE__ */ new Set(), exactInternalFaces = /* @__PURE__ */ new Set(), partialFaces = /* @__PURE__ */ new Set(), partialPairs = /* @__PURE__ */ new Set();
		let internalPairCount = 0;
		for (const rows of incidence.values()) {
			if (rows.length === 1) continue;
			if (rows.length !== 2 || rows[0].host === rows[1].host) throw Error("Outer-union boundary expansion requires an unambiguous manifold face roster");
			const first = rows[0], second = rows[1];
			if (first.normal.dot(second.normal) > -.999999) throw Error("Outer-union shared host face has inconsistent orientation");
			if (Math.max(...first.points.map((point) => Math.min(...second.points.map((other) => point.distanceTo(other))))) > 2e-12) throw Error("Outer-union shared host face exceeds the unchanged 2e-12 m face-binding bound");
			const firstId = first.host.uuid + "|" + first.triangleOrdinal, secondId = second.host.uuid + "|" + second.triangleOrdinal;
			internalFaces.add(firstId);
			internalFaces.add(secondId);
			exactInternalFaces.add(firstId);
			exactInternalFaces.add(secondId);
			internalPairCount++;
		}
		for (let i = 0; i < faceRows.length; i++) for (let j = i + 1; j < faceRows.length; j++) {
			const first = faceRows[i], second = faceRows[j];
			if (first.host === second.host || faceKey(first.points) === faceKey(second.points)) continue;
			if (first.normal.dot(second.normal) > -.999999 || !first.box.clone().expandByScalar(2e-12).intersectsBox(second.box)) continue;
			if (Math.max(...second.points.map((point) => Math.abs(first.normal.dot(point.clone().sub(first.points[0]))))) > 2e-12) continue;
			if (!positiveTriangleOverlap(first, second, Math.abs(first.normal.x) >= Math.abs(first.normal.y) && Math.abs(first.normal.x) >= Math.abs(first.normal.z) ? 0 : Math.abs(first.normal.y) >= Math.abs(first.normal.z) ? 1 : 2)) continue;
			const firstId = first.host.uuid + "|" + first.triangleOrdinal, secondId = second.host.uuid + "|" + second.triangleOrdinal, pairKey = [firstId, secondId].sort().join("|");
			partialPairs.add(pairKey);
			internalFaces.add(firstId);
			internalFaces.add(secondId);
			if (!exactInternalFaces.has(firstId)) partialFaces.add(firstId);
			if (!exactInternalFaces.has(secondId)) partialFaces.add(secondId);
		}
		return {
			schema: "actual-convex-host-union-expansion-v4",
			faceBindingToleranceM: 2e-12,
			triangleCount,
			sharedInternalFacePairCount: internalPairCount,
			exactSharedTriangleCount: exactInternalFaces.size,
			partialInternalFacePairCount: partialPairs.size,
			partiallySharedTriangleCount: partialFaces.size,
			internalOrPartiallySharedTriangleCount: internalFaces.size,
			externalUnsharedTriangleCount: triangleCount - internalFaces.size,
			sharedInternalTriangleCount: internalFaces.size,
			externalTriangleCount: triangleCount - internalFaces.size,
			internalFaces,
			exactInternalFaces
		};
	})() : null;
	const planesOf = (host) => {
		host.updateWorldMatrix(true, false);
		const position = host.geometry?.attributes?.position, index = host.geometry?.index;
		if (!position) throw Error(`Host ${host.name || host.userData?.label || "<unnamed>"} has no triangles`);
		const vertices = /* @__PURE__ */ new Map(), faces = [], edgeCounts = /* @__PURE__ */ new Map();
		const triangleCount = (index?.count ?? position.count) / 3;
		if (!Number.isInteger(triangleCount) || triangleCount < 4) throw Error("Convex host needs a closed triangle shell");
		for (let i = 0; i < (index?.count ?? position.count); i += 3) {
			const points = [
				0,
				1,
				2
			].map((k) => new T.Vector3().fromBufferAttribute(position, index ? index.getX(i + k) : i + k).applyMatrix4(host.matrixWorld));
			const tri = new T.Triangle(...points);
			if (tri.getArea() <= 1e-12) throw Error("Convex host contains a degenerate triangle");
			const ids = points.map((point) => {
				const id = key(point);
				if (!vertices.has(id)) vertices.set(id, point);
				return id;
			});
			for (let k = 0; k < 3; k++) {
				const edge = [ids[k], ids[(k + 1) % 3]].sort().join("|");
				edgeCounts.set(edge, (edgeCounts.get(edge) ?? 0) + 1);
			}
			const triangleOrdinal = i / 3;
			faces.push({
				points,
				normal: tri.getNormal(new T.Vector3()),
				internal: !!hostBoundaryTopology?.internalFaces.has(host.uuid + "|" + triangleOrdinal),
				exactInternal: !!hostBoundaryTopology?.exactInternalFaces.has(host.uuid + "|" + triangleOrdinal)
			});
		}
		if ([...edgeCounts.values()].some((count) => count !== 2)) throw Error(`Host ${host.name || host.userData?.label || "<unnamed>"} is not a closed two-manifold shell`);
		const uniqueVertices = [...vertices.values()], center = uniqueVertices.reduce((sum, point) => sum.add(point), new T.Vector3()).multiplyScalar(1 / uniqueVertices.length);
		const planes = [];
		for (const face of faces) {
			let normal = face.normal, constant = -normal.dot(face.points[0]);
			if (normal.dot(center) + constant > 0) {
				normal = normal.clone().negate();
				constant = -constant;
			}
			const outside = Math.max(...uniqueVertices.map((point) => normal.dot(point) + constant));
			if (outside > 2e-6) throw Error(`Host ${host.name || host.userData?.label || "<unnamed>"} is not convex at an emitted face (${outside} m)`);
			const internal = face.internal, plane = planes.find((plane) => plane.normal.dot(normal) > 1 - 1e-10 && Math.abs(plane.constant - constant) <= 1e-8);
			if (!plane) planes.push({
				normal,
				constant,
				expansionM: internal ? 0 : expansionM,
				internalTriangleCount: internal ? 1 : 0,
				externalTriangleCount: internal ? 0 : 1
			});
			else {
				if (internal) plane.internalTriangleCount++;
				else plane.externalTriangleCount++;
				plane.expansionM = outerUnionBoundaryExpansion && plane.internalTriangleCount ? 0 : plane.externalTriangleCount ? expansionM : 0;
			}
		}
		if (planes.length < 4) throw Error("Convex host has too few distinct boundary planes");
		return {
			host,
			hostId: host.name || host.userData?.name || host.userData?.label || "<unnamed>",
			planes,
			faces,
			vertexCount: uniqueVertices.length,
			triangleCount: faces.length
		};
	};
	const hostPlanes = hosts.map(planesOf), matrix = mesh.matrixWorld.clone(), inverse = matrix.clone().invert();
	const euclideanExpansionScale = 1, maximumHostOffsetDistanceBoundM = outerUnionBoundaryExpansion ? expansionM : 0;
	let sourcePlaneSectionCount = 0;
	if (hostBoundaryTopology) {
		hostBoundaryTopology.requestedExpansionM = expansionM;
		hostBoundaryTopology.effectiveExpansionM = expansionM * euclideanExpansionScale;
		hostBoundaryTopology.euclideanExpansionScale = euclideanExpansionScale;
		hostBoundaryTopology.maximumHostOffsetDistanceBoundM = maximumHostOffsetDistanceBoundM;
		hostBoundaryTopology.expansionMethod = "source-plane-owner-union-inscribed-minkowski";
		hostBoundaryTopology.offsetPolygonSegments = 16;
		hostBoundaryTopology.minimumRadialExpansionM = expansionM > 0 ? expansionM * Math.cos(Math.PI / 16) : 0;
	}
	const position = mesh.geometry.attributes.position, uv = mesh.geometry.attributes.uv, index = mesh.geometry.index;
	const kept = [], keptSourceOrdinals = [], removed = [], sourceTriangles = [];
	const makeVertex = (n) => ({
		point: new T.Vector3().fromBufferAttribute(position, n).applyMatrix4(matrix),
		uv: uv ? new T.Vector2().fromBufferAttribute(uv, n) : null
	});
	const area = (polygon) => {
		let sum = 0;
		for (let i = 1; i + 1 < polygon.length; i++) sum += new T.Triangle(polygon[0].point, polygon[i].point, polygon[i + 1].point).getArea();
		return sum;
	};
	const splitByPlanes = (polygon, planes) => {
		let inside = polygon, outsidePieces = [];
		for (const plane of planes) {
			const next = [], outside = [];
			const distance = (point) => plane.normal.dot(point) + plane.constant - (plane.expansionM ?? expansionM);
			for (let i = 0; i < inside.length; i++) {
				const a = inside[i], b = inside[(i + 1) % inside.length], da = distance(a.point), db = distance(b.point), aInside = da <= 0, bInside = db <= 0;
				(aInside ? next : outside).push(a);
				if (aInside !== bInside) {
					const t = da / (da - db), vertex = {
						point: a.point.clone().lerp(b.point, t),
						uv: uv ? a.uv.clone().lerp(b.uv, t) : null
					};
					next.push(vertex);
					outside.push(vertex);
				}
			}
			if (outside.length >= 3) outsidePieces.push(outside);
			inside = next;
			if (!inside.length) break;
		}
		return {
			outsidePieces,
			inside: inside.length >= 3 ? inside : []
		};
	};
	const splitByConvex2D = (polygon, cutter, project) => {
		let inside = polygon, outsidePieces = [];
		for (let edgeIndex = 0; edgeIndex < cutter.length; edgeIndex++) {
			const a = cutter[edgeIndex], b = cutter[(edgeIndex + 1) % cutter.length], dx = b[0] - a[0], dy = b[1] - a[1], length = Math.hypot(dx, dy);
			if (!(length > 0)) continue;
			const signed = (vertex) => {
				const point = project(vertex);
				return (dx * (point[1] - a[1]) - dy * (point[0] - a[0])) / length;
			}, next = [], outside = [];
			for (let i = 0; i < inside.length; i++) {
				const first = inside[i], second = inside[(i + 1) % inside.length], dFirst = signed(first), dSecond = signed(second), firstInside = dFirst >= 0, secondInside = dSecond >= 0;
				(firstInside ? next : outside).push(first);
				if (firstInside !== secondInside) {
					const t = dFirst / (dFirst - dSecond), vertex = {
						point: first.point.clone().lerp(second.point, t),
						uv: uv ? first.uv.clone().lerp(second.uv, t) : null
					};
					next.push(vertex);
					outside.push(vertex);
				}
			}
			if (outside.length >= 3) outsidePieces.push(outside);
			inside = next;
			if (!inside.length) break;
		}
		return {
			outsidePieces,
			inside: inside.length >= 3 ? inside : []
		};
	};
	const convexHull2D = (points) => {
		const sorted = [...new Map(points.map((point) => [`${point[0]},${point[1]}`, point])).values()].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
		if (sorted.length < 3) return sorted;
		const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]), lower = [], upper = [];
		for (const point of sorted) {
			while (lower.length >= 2 && cross(lower.at(-2), lower.at(-1), point) <= 0) lower.pop();
			lower.push(point);
		}
		for (let i = sorted.length - 1; i >= 0; i--) {
			const point = sorted[i];
			while (upper.length >= 2 && cross(upper.at(-2), upper.at(-1), point) <= 0) upper.pop();
			upper.push(point);
		}
		lower.pop();
		upper.pop();
		return lower.concat(upper);
	};
	const sourcePlaneSections = (host, origin, normal, basisU, basisV) => {
		const position = host.host.geometry.attributes.position, index = host.host.geometry.index, count = index?.count ?? position.count, edges = /* @__PURE__ */ new Map(), points = [];
		const pointKey = (point) => point.toArray().join(","), project = (point) => {
			const delta = point.clone().sub(origin);
			return [basisU.dot(delta), basisV.dot(delta)];
		};
		for (let i = 0; i < count; i += 3) {
			const triangle = [
				0,
				1,
				2
			].map((k) => new T.Vector3().fromBufferAttribute(position, index ? index.getX(i + k) : i + k).applyMatrix4(host.host.matrixWorld));
			for (let k = 0; k < 3; k++) {
				const a = triangle[k], b = triangle[(k + 1) % 3], ka = pointKey(a), kb = pointKey(b), edgeKey = ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
				if (!edges.has(edgeKey)) edges.set(edgeKey, [a, b]);
			}
		}
		const planeTolerance = 2e-12;
		for (const [a, b] of edges.values()) {
			const da = normal.dot(a.clone().sub(origin)), db = normal.dot(b.clone().sub(origin));
			if (Math.abs(da) <= planeTolerance) points.push(project(a));
			if (Math.abs(db) <= planeTolerance) points.push(project(b));
			if (da < 0 && db > 0 || da > 0 && db < 0) {
				const t = da / (da - db);
				points.push(project(a.clone().lerp(b, t)));
			}
		}
		const section = convexHull2D(points);
		return section.length >= 3 ? section : [];
	};
	const capOffsets = outerUnionBoundaryExpansion && expansionM > 0 ? Array.from({ length: 16 }, (_, i) => {
		const angle = 2 * Math.PI * i / 16;
		return [expansionM * Math.cos(angle), expansionM * Math.sin(angle)];
	}) : null;
	const expandSection = (section) => capOffsets ? convexHull2D(section.flatMap(([x, y]) => capOffsets.map(([dx, dy]) => [x + dx, y + dy]))) : section;
	let discardedSliverAreaM2 = 0;
	const emit = (target, polygon, sourceTriangleOrdinal, sourceNormal) => {
		for (let i = 1; i + 1 < polygon.length; i++) {
			const triangle = [
				polygon[0],
				polygon[i],
				polygon[i + 1]
			], triangleArea = new T.Triangle(...triangle.map((vertex) => vertex.point)).getArea();
			if (triangleArea <= (outerUnionBoundaryExpansion ? 0 : 1e-12)) {
				discardedSliverAreaM2 += triangleArea;
				continue;
			}
			if (outerUnionBoundaryExpansion && new T.Triangle(...triangle.map((vertex) => vertex.point)).getNormal(new T.Vector3()).dot(sourceNormal) < 0) [triangle[1], triangle[2]] = [triangle[2], triangle[1]];
			target.push(triangle);
			keptSourceOrdinals.push(sourceTriangleOrdinal);
		}
	};
	for (let i = 0; i < (index?.count ?? position.count); i += 3) {
		let pending = [[
			makeVertex(index ? index.getX(i) : i),
			makeVertex(index ? index.getX(i + 1) : i + 1),
			makeVertex(index ? index.getX(i + 2) : i + 2)
		]];
		if (matrix.determinant() < 0) pending[0].reverse();
		const sourcePoly = pending[0];
		sourceTriangles.push(area(sourcePoly));
		if (outerUnionBoundaryExpansion) {
			const first = sourcePoly[0].point, basisU = sourcePoly[1].point.clone().sub(first).normalize(), normal = new T.Triangle(...sourcePoly.map((vertex) => vertex.point)).getNormal(new T.Vector3()), basisV = new T.Vector3().crossVectors(normal, basisU).normalize(), project = (vertex) => {
				const delta = vertex.point.clone().sub(first);
				return [basisU.dot(delta), basisV.dot(delta)];
			};
			const sections = hostPlanes.map((host) => sourcePlaneSections(host, first, normal, basisU, basisV)).filter((section) => section.length >= 3);
			sourcePlaneSectionCount += sections.length;
			for (const section of sections) {
				const cutter = expandSection(section), nextPending = [];
				for (const polygon of pending) {
					const split = splitByConvex2D(polygon, cutter, project);
					nextPending.push(...split.outsidePieces);
					if (split.inside.length) removed.push(area(split.inside));
				}
				pending = nextPending;
				if (!pending.length) break;
			}
		} else for (const host of hostPlanes) {
			const nextPending = [];
			for (const polygon of pending) {
				const split = splitByPlanes(polygon, host.planes);
				nextPending.push(...split.outsidePieces);
				if (split.inside.length) removed.push(area(split.inside));
			}
			pending = nextPending;
			if (!pending.length) break;
		}
		for (const polygon of pending) emit(kept, polygon, i / 3, new T.Triangle(...sourcePoly.map((vertex) => vertex.point)).getNormal(new T.Vector3()));
	}
	const positions = [], uvs = [];
	for (const triangle of kept) for (const vertex of triangle) {
		positions.push(...vertex.point.clone().applyMatrix4(inverse).toArray());
		if (uv) uvs.push(vertex.uv.x, vertex.uv.y);
	}
	const geometry = new T.BufferGeometry();
	geometry.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
	if (uv) geometry.setAttribute("uv", new T.Float32BufferAttribute(uvs, 2));
	geometry.computeVertexNormals();
	geometry.computeBoundingBox();
	geometry.computeBoundingSphere();
	let quantizedKeptAreaM2 = 0;
	const outputPosition = geometry.attributes.position;
	for (let i = 0; i < outputPosition.count; i += 3) {
		const points = [
			0,
			1,
			2
		].map((k) => new T.Vector3().fromBufferAttribute(outputPosition, i + k).applyMatrix4(matrix));
		quantizedKeptAreaM2 += new T.Triangle(...points).getArea();
	}
	const sourceAreaM2 = sourceTriangles.reduce((sum, value) => sum + value, 0), removedAreaM2 = removed.reduce((sum, value) => sum + value, 0), keptAreaM2 = kept.reduce((sum, triangle) => sum + new T.Triangle(...triangle.map((vertex) => vertex.point)).getArea(), 0);
	const audit = {
		geometry,
		expansionM,
		hostIds: hostPlanes.map((host) => host.hostId),
		hostPlaneCounts: hostPlanes.map((host) => ({
			id: host.hostId,
			triangleCount: host.triangleCount,
			vertexCount: host.vertexCount,
			planeCount: host.planes.length
		})),
		externalHostActualTriangles: outerUnionBoundaryExpansion ? hostPlanes.flatMap((host) => host.faces.flatMap((face, ordinal) => face.exactInternal ? [] : [{
			reference: host.host.uuid + ":" + ordinal,
			points: face.points.map((point) => point.toArray())
		}])) : void 0,
		hostBoundaryPolicy: hostBoundaryTopology ? {
			schema: hostBoundaryTopology.schema,
			faceBindingToleranceM: hostBoundaryTopology.faceBindingToleranceM,
			triangleCount: hostBoundaryTopology.triangleCount,
			sharedInternalFacePairCount: hostBoundaryTopology.sharedInternalFacePairCount,
			partialInternalFacePairCount: hostBoundaryTopology.partialInternalFacePairCount,
			partiallySharedTriangleCount: hostBoundaryTopology.partiallySharedTriangleCount,
			exactSharedTriangleCount: hostBoundaryTopology.exactSharedTriangleCount,
			internalOrPartiallySharedTriangleCount: hostBoundaryTopology.internalOrPartiallySharedTriangleCount,
			externalUnsharedTriangleCount: hostBoundaryTopology.externalUnsharedTriangleCount,
			requestedExpansionM: hostBoundaryTopology.requestedExpansionM,
			effectiveExpansionM: hostBoundaryTopology.effectiveExpansionM,
			euclideanExpansionScale: hostBoundaryTopology.euclideanExpansionScale,
			maximumHostOffsetDistanceBoundM: hostBoundaryTopology.maximumHostOffsetDistanceBoundM,
			expansionMethod: hostBoundaryTopology.expansionMethod,
			offsetPolygonSegments: hostBoundaryTopology.offsetPolygonSegments,
			minimumRadialExpansionM: hostBoundaryTopology.minimumRadialExpansionM,
			sourcePlaneSectionCount,
			sharedInternalTriangleCount: hostBoundaryTopology.sharedInternalTriangleCount,
			externalTriangleCount: hostBoundaryTopology.externalTriangleCount,
			internalPlanes: hostPlanes.reduce((sum, host) => sum + host.planes.filter((plane) => plane.internalTriangleCount > 0).length, 0),
			externalPlanes: hostPlanes.reduce((sum, host) => sum + host.planes.filter((plane) => plane.externalTriangleCount > 0).length, 0)
		} : null,
		sourceTriangleCount: sourceTriangles.length,
		outputTriangleCount: kept.length,
		sourceAreaM2,
		removedAreaM2,
		keptAreaM2,
		quantizedKeptAreaM2,
		float32AreaDeltaM2: Math.abs(quantizedKeptAreaM2 - keptAreaM2),
		discardedSliverAreaM2,
		areaBalanceErrorM2: Math.abs(sourceAreaM2 - removedAreaM2 - keptAreaM2)
	};
	if (!portable) return audit;
	let transport;
	try {
		transport = encodeBoundedRoofDoubleTriangles({
			position: new Float64Array(kept.flatMap((triangle) => triangle.flatMap((vertex) => vertex.point.toArray()))),
			uv: uv ? new Float32Array(kept.flatMap((triangle) => triangle.flatMap((vertex) => vertex.uv.toArray()))) : null,
			material: mesh.material
		});
		const parts = transport.parts.map((part, ordinal) => ({
			...part,
			sourceTriangleOrdinal: keptSourceOrdinals[ordinal],
			boundedKeptTriangleOrdinal: ordinal
		}));
		geometry.dispose();
		return {
			...audit,
			geometry: null,
			parts,
			quantizedKeptAreaM2: transport.quantizedAreaM2,
			float32AreaDeltaM2: Math.abs(transport.quantizedAreaM2 - keptAreaM2),
			encodingAreaDifferenceUpperBoundM2: transport.encodingAreaDifferenceUpperBoundM2,
			maximumWorldVertexErrorUpperBoundM: transport.maximumWorldVertexErrorUpperBoundM,
			encoding: "portable-retained-double-triangles",
			boundedSourcePartitionRetained: true,
			exactSubtractionClaim: false
		};
	} catch (error) {
		geometry.dispose();
		transport?.parts.forEach((part) => part.geometry.dispose());
		throw error;
	}
}
function encodeBoundedRoofDoubleTriangles({ position, uv = null, material } = {}) {
	if (!(position instanceof Float64Array) || position.length % 9 || !position.every(Number.isFinite) || uv !== null && (!(uv instanceof Float32Array) || uv.length !== position.length / 3 * 2 || !uv.every(Number.isFinite)) || !material?.isMaterial) throw Error("Bounded roof transport requires complete finite Double triangles and Float32 UVs");
	const parts = [];
	let encodingAreaDifferenceUpperBoundM2 = 0, maximumWorldVertexErrorUpperBoundM = 0, sourceAreaM2 = 0, quantizedAreaM2 = 0;
	try {
		for (let ordinal = 0; ordinal < position.length / 9; ordinal++) {
			const input = new T.BufferGeometry();
			input.setAttribute("position", new T.BufferAttribute(position.slice(ordinal * 9, ordinal * 9 + 9), 3));
			if (uv) input.setAttribute("uv", new T.BufferAttribute(uv.slice(ordinal * 6, ordinal * 6 + 6), 2));
			let encoded;
			try {
				encoded = clipExactRoofSurfaceAgainstConvexSolids(new T.Mesh(input, material), [], {
					expansionM: 0,
					allowDoubleSource: true
				});
			} finally {
				input.dispose();
			}
			if (encoded.parts.length !== 1 || !encoded.allPositivePatchesPreserved || encoded.removedAreaM2 !== 0) {
				encoded.parts.forEach((part) => part.geometry.dispose());
				throw Error("Portable bounded roof output lost a retained source triangle");
			}
			parts.push({
				...encoded.parts[0],
				sourceTriangleOrdinal: ordinal
			});
			encodingAreaDifferenceUpperBoundM2 = (encodingAreaDifferenceUpperBoundM2 + encoded.encodingAreaDifferenceUpperBoundM2) * (1 + Number.EPSILON);
			maximumWorldVertexErrorUpperBoundM = Math.max(maximumWorldVertexErrorUpperBoundM, encoded.maximumWorldVertexErrorUpperBoundM);
			sourceAreaM2 += encoded.sourceAreaM2;
			quantizedAreaM2 += encoded.quantizedKeptAreaM2;
		}
		return {
			schema: "bounded-roof-double-triangle-transport-v1",
			parts,
			sourceTriangleCount: position.length / 9,
			sourceAreaM2,
			quantizedAreaM2,
			encodingAreaDifferenceUpperBoundM2,
			maximumWorldVertexErrorUpperBoundM,
			allPositivePatchesPreserved: true,
			exactSubtractionClaim: false,
			wholeAssemblyApproved: false
		};
	} catch (error) {
		parts.forEach((part) => part.geometry.dispose());
		throw error;
	}
}
function clipExactRoofSurfaceAgainstConvexSolids(mesh, hosts, { expansionM, allowDoubleSource = false, exactTrianglePatch = null, reuseUnchangedSource = false }) {
	if (expansionM !== 0) throw Error("Exact roof subtraction requires the actual zero-expansion hosts");
	if (allowDoubleSource && hosts.length) throw Error("Double roof input is only the internal bounded-output transport step");
	if (exactTrianglePatch && (hosts.length || allowDoubleSource)) throw Error("Exact rational patch transport requires its unchanged original Float32 source");
	if (!Array.isArray(hosts)) throw Error("Exact roof subtraction requires actual convex hosts");
	const gcd = (a, b) => {
		a = a < 0n ? -a : a;
		b = b < 0n ? -b : b;
		while (b) {
			const r = a % b;
			a = b;
			b = r;
		}
		return a;
	};
	const q = (n, d = 1n) => {
		if (!d) throw Error("Zero exact roof denominator");
		if (!n) return {
			n: 0n,
			d: 1n
		};
		if (d < 0n) {
			n = -n;
			d = -d;
		}
		const g = gcd(n, d);
		return {
			n: n / g,
			d: d / g
		};
	}, zero = q(0n), one = q(1n);
	const add = (a, b) => {
		const g = gcd(a.d, b.d), n = a.n * (b.d / g) + b.n * (a.d / g);
		return q(n, a.d / g * b.d);
	}, neg = (a) => ({
		n: -a.n,
		d: a.d
	}), sub = (a, b) => add(a, neg(b));
	const mul = (a, b) => {
		const g = gcd(a.n, b.d), h = gcd(b.n, a.d);
		return q(a.n / g * (b.n / h), a.d / h * (b.d / g));
	}, div = (a, b) => mul(a, q(b.d, b.n));
	const absolute = (a) => a.n < 0n ? neg(a) : a, key = (a) => a.n + "/" + a.d, pointKey = (p) => p.map(key).join(","), dot = (a, b) => a.reduce((sum, v, i) => add(sum, mul(v, b[i])), zero), minus = (a, b) => a.map((v, i) => sub(v, b[i])), cross = (a, b) => [
		sub(mul(a[1], b[2]), mul(a[2], b[1])),
		sub(mul(a[2], b[0]), mul(a[0], b[2])),
		sub(mul(a[0], b[1]), mul(a[1], b[0]))
	];
	const view = /* @__PURE__ */ new DataView(/* @__PURE__ */ new ArrayBuffer(8)), floatView = /* @__PURE__ */ new DataView(/* @__PURE__ */ new ArrayBuffer(4)), from = (value) => {
		if (!Number.isFinite(value)) throw Error("Nonfinite exact roof coordinate");
		view.setFloat64(0, value, false);
		const bits = view.getBigUint64(0, false), exponent = Number(bits >> 52n & 2047n), fraction = bits & 4503599627370495n, n = (bits >> 63n ? -1n : 1n) * (exponent ? 1n << 52n | fraction : fraction), power = exponent ? exponent - 1075 : -1074;
		return power < 0 ? q(n, 1n << BigInt(-power)) : q(n << BigInt(power));
	};
	const number = (a) => {
		if (!a.n) return 0;
		const sign = a.n < 0n ? -1 : 1, n = a.n < 0n ? -a.n : a.n, ns = Math.max(0, n.toString(2).length - 53), ds = Math.max(0, a.d.toString(2).length - 53);
		return sign * Number(n >> BigInt(ns)) / Number(a.d >> BigInt(ds)) * 2 ** (ns - ds);
	};
	const upper = (a) => {
		if (a.n < 0n) throw Error("Negative exact roof bound");
		if (!a.n) return 0;
		let value = number(a);
		if (!Number.isFinite(value)) throw Error("Exact roof bound overflow");
		while (sub(from(value), a).n < 0n) {
			view.setFloat64(0, value, false);
			view.setBigUint64(0, view.getBigUint64(0, false) + 1n, false);
			value = view.getFloat64(0, false);
		}
		return value;
	};
	const adjacentFloat32 = (value, direction) => {
		const rounded = Math.fround(value);
		if (rounded === 0) {
			floatView.setUint32(0, direction > 0 ? 1 : 2147483649, false);
			return floatView.getFloat32(0, false);
		}
		floatView.setFloat32(0, rounded, false);
		let bits = floatView.getUint32(0, false);
		bits += rounded > 0 === direction > 0 ? 1 : -1;
		floatView.setUint32(0, bits >>> 0, false);
		return floatView.getFloat32(0, false);
	}, roundExactFloat32 = (value) => {
		const center = Math.fround(number(value)), candidates = [
			center,
			adjacentFloat32(center, -1),
			adjacentFloat32(center, 1)
		].filter(Number.isFinite);
		let best = null, bestError = null;
		for (const candidate of candidates) {
			const error = absolute(sub(from(candidate), value));
			if (best === null || sub(error, bestError).n < 0n) {
				best = candidate;
				bestError = error;
			} else if (sub(error, bestError).n === 0n) {
				floatView.setFloat32(0, best, false);
				const bestOdd = floatView.getUint32(0, false) & 1;
				floatView.setFloat32(0, candidate, false);
				const candidateOdd = floatView.getUint32(0, false) & 1;
				if (bestOdd && !candidateOdd) best = candidate;
			}
		}
		if (best === null) throw Error("Exact UV interpolation is outside Float32");
		return best;
	};
	const affine = (point, matrix) => [
		0,
		1,
		2
	].map((axis) => point.reduce((sum, v, k) => add(sum, mul(v, matrix[k * 4 + axis])), matrix[12 + axis]));
	const determinant = (matrix) => dot(matrix.slice(0, 3), cross(matrix.slice(4, 7), matrix.slice(8, 11)));
	const exactBounds = (points) => ({
		minimum: [
			0,
			1,
			2
		].map((axis) => points.map((p) => p[axis]).reduce((a, b) => sub(a, b).n <= 0n ? a : b)),
		maximum: [
			0,
			1,
			2
		].map((axis) => points.map((p) => p[axis]).reduce((a, b) => sub(a, b).n >= 0n ? a : b))
	}), boundsDisjoint = (a, b) => [
		0,
		1,
		2
	].some((axis) => sub(a.maximum[axis], b.minimum[axis]).n < 0n || sub(b.maximum[axis], a.minimum[axis]).n < 0n), encodedTriangleBounds = /* @__PURE__ */ new WeakMap();
	const unit = (vector) => {
		const scale = vector.map(absolute).reduce((a, b) => sub(a, b).n >= 0n ? a : b);
		if (!scale.n) throw Error("Exactly degenerate roof triangle");
		return new T.Vector3(...vector.map((v) => number(div(v, scale)))).normalize();
	};
	const read = (object, closed) => {
		if (!object?.isMesh || object.isInstancedMesh || object.isSkinnedMesh) throw Error("Exact roof subtraction requires ordinary actual meshes");
		object.updateWorldMatrix(true, false);
		const geometry = object.geometry, p = geometry?.attributes.position, uv = geometry?.attributes.uv, index = geometry?.index, count = index?.count ?? p?.count;
		if (!p || !(p.array instanceof Float32Array || !closed && allowDoubleSource && p.array instanceof Float64Array) || p.itemSize !== 3 || p.normalized || p.isInterleavedBufferAttribute || !count || count % 3 || index?.normalized || Object.values(geometry.morphAttributes ?? {}).some((rows) => rows.length) || geometry.drawRange.start !== 0 || Number.isFinite(geometry.drawRange.count) && geometry.drawRange.count < count || !closed && (geometry.groups.length > 1 || geometry.groups.length === 1 && (geometry.groups[0].start !== 0 || geometry.groups[0].count !== count))) throw Error("Exact roof subtraction requires complete static Float32 triangles");
		if (!closed && (Object.keys(geometry.attributes).some((name) => ![
			"position",
			"normal",
			"uv"
		].includes(name)) || uv && (!(uv.array instanceof Float32Array) || uv.itemSize !== 2 || uv.normalized || uv.isInterleavedBufferAttribute || uv.count !== p.count))) throw Error("Unsupported exact roof source attributes");
		const pose = object.matrixWorld.toArray();
		if (pose.some((v) => !Number.isFinite(v)) || [
			3,
			7,
			11
		].some((k) => pose[k] !== 0) || pose[15] !== 1) throw Error("Exact roof subtraction requires finite affine poses");
		const matrix = pose.map(from);
		if (determinant(matrix).n <= 0n) throw Error("Exact roof subtraction requires a positive actual pose");
		const vertices = /* @__PURE__ */ new Map(), at = (i) => {
			if (!Number.isInteger(i) || i < 0 || i >= p.count) throw Error("Invalid exact roof triangle index");
			const local = [
				p.getX(i),
				p.getY(i),
				p.getZ(i)
			].map(from), world = affine(local, matrix), id = pointKey(world);
			if (!vertices.has(id)) vertices.set(id, world);
			return {
				world,
				local,
				uv: uv ? [uv.getX(i), uv.getY(i)].map(from) : null,
				id
			};
		}, triangles = [], edges = /* @__PURE__ */ new Map(), links = /* @__PURE__ */ new Map();
		let volume6 = zero;
		for (let i = 0; i < count; i += 3) {
			const triangle = [
				0,
				1,
				2
			].map((k) => at(index ? index.getX(i + k) : i + k)), normal = cross(minus(triangle[1].world, triangle[0].world), minus(triangle[2].world, triangle[0].world));
			if (normal.every((v) => !v.n)) throw Error("Exactly degenerate actual roof/source triangle");
			triangles.push({
				vertices: triangle,
				normal,
				ordinal: i / 3
			});
			volume6 = add(volume6, dot(triangle[0].world, cross(triangle[1].world, triangle[2].world)));
		}
		const originalTriangleCount = triangles.length, originalTriangles = triangles.slice();
		let nodingSplits = 0, nodingMaximumDepth = 0;
		if (!closed) {
			const candidates = [...vertices.entries()].map(([id, world]) => ({
				id,
				world
			})), conformed = [];
			const interpolate = (a, b, t, candidate) => ({
				world: candidate.world,
				local: a.local.map((v, k) => add(v, mul(t, sub(b.local[k], v)))),
				uv: a.uv ? a.uv.map((v, k) => add(v, mul(t, sub(b.uv[k], v)))) : null,
				id: candidate.id
			});
			for (const sourceTriangle of triangles) {
				const pending = [{
					vertices: sourceTriangle.vertices,
					depth: 0
				}];
				while (pending.length) {
					const row = pending.pop(), v = row.vertices;
					let splitRow = null;
					for (let edge = 0; edge < 3 && !splitRow; edge++) {
						const a = v[edge], b = v[(edge + 1) % 3], delta = minus(b.world, a.world), length2 = dot(delta, delta);
						if (!length2.n) continue;
						let earliest = null;
						for (const candidate of candidates) {
							if (candidate.id === a.id || candidate.id === b.id) continue;
							const relative = minus(candidate.world, a.world);
							if (cross(delta, relative).some((value) => value.n)) continue;
							const t = div(dot(relative, delta), length2);
							if (t.n <= 0n || sub(t, one).n >= 0n) continue;
							if (!earliest || sub(t, earliest.t).n < 0n) earliest = {
								candidate,
								t
							};
						}
						if (earliest) {
							const c = v[(edge + 2) % 3], point = interpolate(a, b, earliest.t, earliest.candidate);
							splitRow = {
								first: [
									a,
									point,
									c
								],
								second: [
									point,
									b,
									c
								]
							};
						}
					}
					if (splitRow) {
						nodingSplits++;
						nodingMaximumDepth = Math.max(nodingMaximumDepth, row.depth + 1);
						if (row.depth >= candidates.length) throw Error("Exact roof edge noding did not converge");
						pending.push({
							vertices: splitRow.second,
							depth: row.depth + 1
						}, {
							vertices: splitRow.first,
							depth: row.depth + 1
						});
					} else {
						const normal = cross(minus(v[1].world, v[0].world), minus(v[2].world, v[0].world));
						if (normal.every((value) => !value.n)) throw Error("Exact roof edge noding created a zero-area source patch");
						conformed.push({
							...sourceTriangle,
							vertices: v,
							normal
						});
					}
				}
			}
			triangles.splice(0, triangles.length, ...conformed);
		}
		triangles.forEach((triangle, triangleIndex) => {
			for (let k = 0; k < 3; k++) {
				const a = triangle.vertices[k].id, b = triangle.vertices[(k + 1) % 3].id, c = triangle.vertices[(k + 2) % 3].id, forward = a < b, id = forward ? a + "|" + b : b + "|" + a, row = edges.get(id) ?? {
					count: 0,
					direction: 0,
					faces: []
				};
				row.count++;
				row.direction += forward ? 1 : -1;
				row.faces.push(triangleIndex);
				edges.set(id, row);
				const link = links.get(a) ?? /* @__PURE__ */ new Map();
				for (const [fromId, toId] of [[b, c], [c, b]]) {
					const neighbors = link.get(fromId) ?? [];
					neighbors.push(toId);
					link.set(fromId, neighbors);
				}
				links.set(a, link);
			}
		});
		if ([...edges.values()].some((row) => row.count > 2 || row.count === 2 && row.direction !== 0 || closed && row.count !== 2) || closed && volume6.n <= 0n || !closed && ![...edges.values()].some((row) => row.count === 1)) throw Error("Invalid closed host or open roof edge incidence");
		for (const link of links.values()) {
			const endpoints = [...link.values()].filter((row) => row.length === 1).length;
			if ([...link.values()].some((row) => row.length < 1 || row.length > 2) || !(endpoints === 0 || !closed && endpoints === 2)) throw Error("Invalid actual roof/source vertex link");
			const visited = /* @__PURE__ */ new Set(), queue = [link.keys().next().value];
			while (queue.length) {
				const id = queue.pop();
				if (visited.has(id)) continue;
				visited.add(id);
				queue.push(...link.get(id));
			}
			if (visited.size !== link.size) throw Error("Disconnected actual roof/source vertex link");
		}
		const planes = /* @__PURE__ */ new Map();
		if (closed) for (const triangle of triangles) {
			const normal = triangle.normal, distance = dot(normal, triangle.vertices[0].world);
			if ([...vertices.values()].some((point) => sub(dot(normal, point), distance).n > 0n)) throw Error("Actual exact roof host is nonconvex");
			const divisor = absolute(normal.find((v) => v.n)), id = [...normal, distance].map((v) => key(div(v, divisor))).join(",");
			if (!planes.has(id)) planes.set(id, {
				normal,
				distance
			});
		}
		const boundaryEdgeCount = [...edges.values()].filter((row) => row.count === 1).length, interiorEdgeCount = [...edges.values()].filter((row) => row.count === 2).length, nonManifoldEdgeCount = [...edges.values()].filter((row) => row.count > 2).length, orientationMismatchEdgeCount = [...edges.values()].filter((row) => row.count === 2 && row.direction !== 0).length, faceAdjacency = triangles.map(() => []);
		for (const row of edges.values()) if (row.count === 2) {
			faceAdjacency[row.faces[0]].push(row.faces[1]);
			faceAdjacency[row.faces[1]].push(row.faces[0]);
		}
		let faceComponentCount = 0;
		const visitedFaces = /* @__PURE__ */ new Set();
		for (let i = 0; i < triangles.length; i++) if (!visitedFaces.has(i)) {
			faceComponentCount++;
			const queue = [i];
			while (queue.length) {
				const face = queue.pop();
				if (visitedFaces.has(face)) continue;
				visitedFaces.add(face);
				queue.push(...faceAdjacency[face]);
			}
		}
		const bounds = exactBounds([...vertices.values()]);
		return {
			object,
			matrix,
			pose,
			triangles,
			originalTriangles,
			bounds,
			boundPlanes: closed ? [
				0,
				1,
				2
			].flatMap((axis) => [-1, 1].map((sign) => ({
				normal: [
					0,
					1,
					2
				].map((k) => k === axis ? q(BigInt(sign)) : zero),
				distance: sign < 0 ? neg(bounds.minimum[axis]) : bounds.maximum[axis],
				boundAxis: axis,
				boundSign: sign
			}))) : [],
			planes: [...planes.values()],
			vertexCount: vertices.size,
			originalTriangleCount,
			sourceEdgeNoding: {
				applied: !closed && nodingSplits > 0,
				exactWorldCollinearity: true,
				virtualOnly: true,
				originalTriangleCount,
				conformedTriangleCount: triangles.length,
				splitCount: nodingSplits,
				maximumSplitDepth: nodingMaximumDepth,
				boundaryEdgeCount,
				interiorEdgeCount,
				nonManifoldEdgeCount,
				orientationMismatchEdgeCount,
				faceComponentCount,
				allVertexLinksValid: true,
				originalSourceGeometryUnchanged: true,
				uvInterpolatedPerOriginalTriangle: true
			}
		};
	};
	const source = read(mesh, false), cutters = [...new Set(hosts)].map((host) => read(host, true)), parts = [], plannedPatches = [], encodedTriangles = [], ledgerRows = Array.from({ length: source.originalTriangleCount }, (_, sourceTriangleOrdinal) => ({
		sourceTriangleOrdinal,
		projectedAxis: null,
		sourceTwiceProjectedArea: zero,
		keptTwiceProjectedArea: zero,
		removedTwiceProjectedArea: zero,
		firstOutputPart: null,
		outputPartCount: 0
	}));
	let sourceReused = false, sourceAreaM2 = 0, removedAreaM2 = 0, keptAreaM2 = 0, quantizedKeptAreaM2 = 0, maximumWorldVertexErrorM = 0, maximumUvInterpolationError = zero, uvEncodedVertexCount = 0, totalAreaBound = zero;
	const lerp = (a, b, t) => ({
		world: a.world.map((v, k) => add(v, mul(t, sub(b.world[k], v)))),
		local: a.local.map((v, k) => add(v, mul(t, sub(b.local[k], v)))),
		uv: a.uv ? a.uv.map((v, k) => add(v, mul(t, sub(b.uv[k], v)))) : null
	});
	const split = (polygon, plane) => {
		const distances = polygon.map((p) => sub(dot(plane.normal, p.world), plane.distance));
		if (distances.every((d) => d.n === 0n)) return {
			inside: [],
			outside: polygon
		};
		const inside = [], outside = [];
		for (let i = 0; i < polygon.length; i++) {
			const a = polygon[i], b = polygon[(i + 1) % polygon.length], da = distances[i], db = distances[(i + 1) % polygon.length];
			if (da.n <= 0n) inside.push(a);
			if (da.n >= 0n) outside.push(a);
			if (da.n < 0n && db.n > 0n || da.n > 0n && db.n < 0n) {
				const point = lerp(a, b, div(da, sub(da, db)));
				inside.push(point);
				outside.push(point);
			}
		}
		const clean = (poly) => poly.filter((p, i) => pointKey(p.world) !== pointKey(poly[(i + 1) % poly.length].world));
		return {
			inside: clean(inside),
			outside: clean(outside)
		};
	};
	const encode = (vertices, ordinal) => {
		const separates = (plane) => vertices.every((point) => sub(dot(plane.normal, point.world), plane.distance).n >= 0n), separatingPlanes = cutters.map((cutter) => {
			const planes = cutter.planes.filter(separates);
			return {
				cutter,
				planes: planes.length ? planes : cutter.boundPlanes.filter(separates)
			};
		});
		const originalNormal = source.originalTriangles[ordinal].normal, constrainedAxis = exactTrianglePatch && originalNormal.filter((v) => v.n !== 0n).length === 1 ? originalNormal.findIndex((v) => v.n !== 0n) : null, constrainedDatum = constrainedAxis === null ? null : source.originalTriangles[ordinal].vertices[0].world[constrainedAxis];
		const gpuPose = (trs) => {
			const rounded = trs.map((row) => new T.Matrix4().compose(new T.Vector3(...row.translation.map(Math.fround)), new T.Quaternion(...row.rotation.map(Math.fround)), new T.Vector3(...row.scale.map(Math.fround))).toArray()).reduce((result, row) => result.multiply(new T.Matrix4().fromArray(row)), new T.Matrix4()).toArray().map(Math.fround);
			return {
				rounded,
				exactDeterminant: determinant(rounded.map(from))
			};
		}, lengths = vertices.map((a, i) => {
			const d = minus(vertices[(i + 1) % 3].world, a.world);
			return dot(d, d);
		}), longest = lengths.reduce((best, value, i) => sub(value, lengths[best]).n > 0n ? i : best, 0), baseTriangle = [
			0,
			1,
			2
		].map((i) => vertices[(longest + i) % 3]), frameCandidates = [], scoreFrame = (id, positions, makeHierarchy, ordered) => {
			try {
				const hierarchy = makeHierarchy();
				if (!hierarchy?.trs?.length) return;
				const local = [
					0,
					1,
					2
				].map((i) => Array.from(positions.slice(i * 3, i * 3 + 3)).map(from)), matrices = hierarchy.trs.map((row) => new T.Matrix4().compose(new T.Vector3(...row.translation), new T.Quaternion(...row.rotation), new T.Vector3(...row.scale)).toArray()), numericMatrix = matrices.reduce((result, row) => result.multiply(new T.Matrix4().fromArray(row)), new T.Matrix4()).toArray(), matrix = numericMatrix.map(from), gpu = gpuPose(hierarchy.trs);
				if (determinant(matrix).n <= 0n || gpu.exactDeterminant.n <= 0n) return;
				const actual = local.map((point) => affine(point, matrix));
				if (constrainedAxis !== null && actual.some((point) => sub(point[constrainedAxis], constrainedDatum).n !== 0n)) return;
				if (exactTrianglePatch && dot(cross(minus(actual[1], actual[0]), minus(actual[2], actual[0])), cross(minus(ordered[1].world, ordered[0].world), minus(ordered[2].world, ordered[0].world))).n <= 0n) return;
				const error = actual.map((point, i) => minus(point, ordered[i].world).map(absolute).reduce(add, zero)).reduce((a, b) => sub(a, b).n >= 0n ? a : b), witnessRows = separatingPlanes.map(({ cutter, planes }) => {
					let best = null;
					for (const plane of planes) {
						const margin = actual.map((point) => sub(dot(plane.normal, point), plane.distance)).reduce((a, b) => sub(a, b).n <= 0n ? a : b);
						if (!best || sub(margin, best.margin).n > 0n) best = {
							plane,
							margin,
							hostId: cutter.object.name || cutter.object.uuid
						};
					}
					return best;
				}), witnessComplete = witnessRows.every(Boolean), minimumWitnessMargin = witnessComplete && witnessRows.length ? witnessRows.map((row) => row.margin).reduce((a, b) => sub(a, b).n <= 0n ? a : b) : zero, nudgeEstimateM = witnessRows.reduce((sum, row) => {
					if (!row || row.margin.n >= 0n) return sum;
					const scale = row.plane.normal.map(absolute).reduce((a, b) => sub(a, b).n >= 0n ? a : b);
					return sum + upper(div(absolute(row.margin), scale));
				}, 0), errorUpperM = upper(error), guardPotential = errorUpperM + nudgeEstimateM <= 1e-9, pose = {
					matrices: matrices.map((row) => [...row]),
					trs: hierarchy.trs.map((row) => ({
						translation: [...row.translation],
						rotation: [...row.rotation],
						scale: [...row.scale]
					})),
					matrixWorld: [...numericMatrix],
					maximumElementError: hierarchy.maximumElementError ?? 0
				};
				frameCandidates.push({
					id,
					ordered,
					error,
					errorUpperM,
					witnessRows,
					witnessComplete,
					minimumWitnessMargin,
					nudgeEstimateM,
					guardPotential,
					positions: new Float32Array(positions),
					local,
					exactMatrix: matrix,
					hierarchy: pose
				});
			} catch {}
		};
		for (let anchor = 0; anchor < 3; anchor++) {
			const ordered = [
				0,
				1,
				2
			].map((offset) => baseTriangle[(anchor + offset) % 3]), a = ordered[0].world, u = minus(ordered[1].world, a), v = minus(ordered[2].world, a), exactNormal = cross(u, v), normal = unit(exactNormal), x = unit(u), normalScale = exactNormal.map(absolute).reduce((a, b) => sub(a, b).n >= 0n ? a : b), length = Math.hypot(...u.map(number)), height = number(div(normalScale, from(length))) * Math.hypot(...exactNormal.map((value) => number(div(value, normalScale))));
			if (!(length > 0 && height > 0) || ![length, height].every(Number.isFinite)) continue;
			const directMatrix = new T.Matrix4().makeBasis(new T.Vector3(...u.map(number)), new T.Vector3(...v.map(number)), normal).setPosition(...a.map(number));
			scoreFrame(`direct-anchor-${anchor}`, new Float32Array([
				0,
				0,
				0,
				1,
				0,
				0,
				0,
				1,
				0
			]), () => affineCellPoseHierarchy(directMatrix), ordered);
			if (constrainedAxis !== null) {
				const axes = [
					0,
					1,
					2
				].filter((k) => k !== constrainedAxis), columns = [
					new T.Vector3(),
					new T.Vector3(),
					new T.Vector3()
				], swap = exactNormal[constrainedAxis].n < 0n !== (constrainedAxis === 1), fixed = new T.Vector3().setComponent(constrainedAxis, 1), positions = /* @__PURE__ */ new Float32Array(9);
				columns[constrainedAxis] = fixed;
				columns[axes[0]] = new T.Vector3(...(swap ? v : u).map(number));
				columns[axes[1]] = new T.Vector3(...(swap ? u : v).map(number));
				positions[3 + axes[swap ? 1 : 0]] = 1;
				positions[6 + axes[swap ? 0 : 1]] = 1;
				const matrix = new T.Matrix4().makeBasis(...columns).setPosition(...a.map(number));
				scoreFrame(`cardinal-source-affine-anchor-${anchor}`, positions, () => affineCellPoseHierarchy(matrix), ordered);
			}
			const y = new T.Vector3().crossVectors(normal, x).normalize(), along = number(dot(v, x.toArray().map(from))) / length;
			if (!Number.isFinite(along)) continue;
			const intrinsicMatrix = new T.Matrix4().makeBasis(x.clone().multiplyScalar(length), y.clone().multiplyScalar(height), normal).setPosition(...a.map(number)), basis = new T.Matrix4().makeBasis(x, y, normal), rotation = new T.Quaternion().setFromRotationMatrix(basis).normalize(), translation = a.map(number), scale = [
				length,
				height,
				1
			], intrinsicPose = new T.Matrix4().compose(new T.Vector3(...translation), rotation, new T.Vector3(...scale)), intrinsicHierarchy = () => ({
				matrices: [intrinsicPose.toArray()],
				trs: [{
					translation,
					rotation: rotation.toArray(),
					scale
				}],
				matrixWorld: intrinsicPose.toArray(),
				maximumElementError: Math.max(...intrinsicPose.toArray().map((value, i) => Math.abs(value - intrinsicMatrix.elements[i])))
			});
			scoreFrame(`intrinsic-anchor-${anchor}`, new Float32Array([
				0,
				0,
				0,
				1,
				0,
				0,
				along,
				1,
				0
			]), intrinsicHierarchy, ordered);
			const sourcePositions = new Float32Array(ordered.flatMap((point) => point.local.map(number)));
			if (ordered.every((point, i) => point.local.every((value, k) => sub(from(sourcePositions[i * 3 + k]), value).n === 0n))) {
				const sourceMatrix = new T.Matrix4().fromArray(source.pose);
				scoreFrame(`source-local-anchor-${anchor}`, sourcePositions, () => affineCellPoseHierarchy(sourceMatrix), ordered);
			}
		}
		if (constrainedAxis !== null) {
			const minimum = [
				0,
				1,
				2
			].map((k) => baseTriangle.map((p) => p.world[k]).reduce((a, b) => sub(a, b).n <= 0n ? a : b)), spans = [
				0,
				1,
				2
			].map((k) => baseTriangle.map((p) => p.world[k]).reduce((a, b) => sub(a, b).n >= 0n ? a : b)).map((v, k) => sub(v, minimum[k])), translation = minimum.map(number), scale = spans.map((v) => v.n ? number(v) : 1);
			scoreFrame("cardinal-source-bounds-anchor-0", new Float32Array(baseTriangle.flatMap((p) => p.world.map((v, k) => spans[k].n ? roundExactFloat32(div(sub(v, minimum[k]), spans[k])) : 0))), () => {
				const rotation = [
					0,
					0,
					0,
					1
				], matrix = new T.Matrix4().makeScale(...scale).setPosition(...translation).toArray();
				return {
					matrices: [matrix],
					trs: [{
						translation,
						rotation,
						scale
					}],
					matrixWorld: matrix,
					maximumElementError: 0
				};
			}, baseTriangle);
		}
		frameCandidates.sort((a, b) => {
			if (a.witnessComplete !== b.witnessComplete) return a.witnessComplete ? -1 : 1;
			if (a.guardPotential !== b.guardPotential) return a.guardPotential ? -1 : 1;
			if (a.nudgeEstimateM !== b.nudgeEstimateM) return a.nudgeEstimateM - b.nudgeEstimateM;
			const order = sub(a.error, b.error).n;
			if (order < 0n) return -1;
			if (order > 0n) return 1;
			return a.id.localeCompare(b.id);
		});
		const selectedFrame = frameCandidates[0];
		if (!selectedFrame) throw Error("No positive cyclic-anchor roof encoding candidate exists");
		Number(selectedFrame.id.slice(selectedFrame.id.lastIndexOf("-") + 1));
		const triangle = selectedFrame.ordered, a = triangle[0].world, u = minus(triangle[1].world, a), v = minus(triangle[2].world, a), exactNormal = cross(u, v);
		let hierarchy = selectedFrame.hierarchy, positions = new Float32Array(selectedFrame.positions), local = selectedFrame.local, exactMatrix = selectedFrame.exactMatrix;
		const originalTranslation = [...hierarchy.trs[0].translation], witnessRows = selectedFrame.witnessRows;
		if (determinant(exactMatrix).n <= 0n || !selectedFrame.witnessComplete) throw Error("Positive exact roof patch has no positive actual pose or complete host separation witness");
		const compose = () => {
			hierarchy.matrices = hierarchy.trs.map((row) => new T.Matrix4().compose(new T.Vector3(...row.translation), new T.Quaternion(...row.rotation), new T.Vector3(...row.scale)).toArray());
			hierarchy.matrixWorld = hierarchy.matrices.reduce((result, row) => result.multiply(new T.Matrix4().fromArray(row)), new T.Matrix4()).toArray();
			return hierarchy.matrixWorld.map(from);
		};
		let exactMatrixCheck = compose();
		if (determinant(exactMatrixCheck).n <= 0n) throw Error("Actual TRS roof encoding loses positive pose");
		exactMatrix = exactMatrixCheck;
		const maximumEncodingNudgeM = 1e-9;
		let encodingNudgeIterations = 0;
		for (; encodingNudgeIterations < 64; encodingNudgeIterations++) {
			const actual = local.map((point) => affine(point, exactMatrix)), failed = witnessRows.map((row) => {
				const minimum = actual.map((point) => sub(dot(row.plane.normal, point), row.plane.distance)).reduce((a, b) => sub(a, b).n <= 0n ? a : b);
				return {
					row,
					minimum,
					required: div(absolute(minimum), row.plane.normal.map(absolute).reduce((a, b) => sub(a, b).n >= 0n ? a : b))
				};
			}).filter((item) => item.minimum.n < 0n).sort((a, b) => {
				const order = sub(b.required, a.required).n;
				return order < 0n ? -1 : order > 0n ? 1 : a.row.hostId.localeCompare(b.row.hostId);
			})[0];
			if (!failed) break;
			const normal = failed.row.plane.normal, axisIndex = normal.reduce((best, value, index) => sub(absolute(value), absolute(normal[best])).n > 0n ? index : best, 0), step = Math.max(upper(failed.required), Number.EPSILON * Math.max(1, ...hierarchy.trs[0].translation.map(Math.abs)) * 8), before = [...hierarchy.trs[0].translation], direction = normal[axisIndex].n < 0n ? -1 : 1;
			hierarchy.trs[0].translation[axisIndex] = before[axisIndex] + direction * step;
			if (hierarchy.trs[0].translation.reduce((sum, value, k) => sum + Math.abs(value - originalTranslation[k]), 0) > maximumEncodingNudgeM) {
				hierarchy.trs[0].translation = before;
				break;
			}
			exactMatrix = compose();
		}
		exactMatrix = compose();
		if (determinant(exactMatrix).n <= 0n) throw Error("Actual TRS roof encoding loses positive pose");
		const gpuPoseAudit = gpuPose(hierarchy.trs);
		if (gpuPoseAudit.exactDeterminant.n <= 0n) throw Error("The exact dyadic determinant of the Float32 GPU roof frame is not positive");
		const geometry = new T.BufferGeometry();
		geometry.setAttribute("position", new T.BufferAttribute(positions, 3));
		const localNormal = unit(cross(minus(local[1], local[0]), minus(local[2], local[0]))).toArray();
		geometry.setAttribute("normal", new T.Float32BufferAttribute([
			0,
			1,
			2
		].flatMap(() => localNormal), 3));
		let uvError = zero;
		if (triangle[0].uv) {
			const encodedUv = triangle.flatMap((point) => point.uv.map((value) => {
				const rounded = roundExactFloat32(value), error = absolute(sub(from(rounded), value));
				if (sub(error, uvError).n > 0n) uvError = error;
				return rounded;
			}));
			uvEncodedVertexCount += 3;
			maximumUvInterpolationError = sub(uvError, maximumUvInterpolationError).n > 0n ? uvError : maximumUvInterpolationError;
			geometry.setAttribute("uv", new T.Float32BufferAttribute(encodedUv, 2));
		}
		geometry.computeBoundingBox();
		geometry.computeBoundingSphere();
		const actual = local.map((point) => affine(point, exactMatrix)), errors = actual.map((point, i) => minus(point, triangle[i].world).map(absolute).reduce(add, zero)), error = errors.reduce((a, b) => sub(a, b).n >= 0n ? a : b), actualCross = cross(minus(actual[1], actual[0]), minus(actual[2], actual[0]));
		const bound = div(minus(actualCross, exactNormal).map(absolute).reduce(add, zero), q(2n));
		if (dot(actualCross, cross(u, v)).n <= 0n) throw Error("Encoded roof patch loses its positive source orientation");
		const area = Math.hypot(...actualCross.map(number)) / 2;
		quantizedKeptAreaM2 += area;
		totalAreaBound = add(totalAreaBound, bound);
		maximumWorldVertexErrorM = Math.max(maximumWorldVertexErrorM, upper(error));
		encodedTriangles.push(actual);
		const hostWitnessMarginsAfterMExact = witnessRows.map((row) => ({
			hostId: row.hostId,
			...row.plane.boundAxis === void 0 ? {} : {
				separationWitnessKind: "complete-actual-host-vertex-axis-bound",
				axis: row.plane.boundAxis,
				sign: row.plane.boundSign,
				planeNormalExact: row.plane.normal.map(key),
				planeDistanceExact: key(row.plane.distance)
			},
			margin: key(actual.map((point) => sub(dot(row.plane.normal, point), row.plane.distance)).reduce((a, b) => sub(a, b).n <= 0n ? a : b))
		}));
		parts.push({
			geometry,
			matrixWorld: [...hierarchy.matrixWorld],
			hierarchy,
			frame: "source-world",
			sourceTriangleOrdinal: ordinal,
			sourceVerticesWorldExact: triangle.map((p) => p.world.map(key)),
			encodedVerticesWorldExact: actual.map((p) => p.map(key)),
			vertexL1ErrorExactM: errors.map(key),
			maximumWorldVertexErrorUpperBoundM: upper(error),
			areaDifferenceUpperBoundM2: upper(bound),
			areaDifferenceExactBoundM2: key(bound),
			uvInterpolationErrorUpperBound: upper(uvError),
			uvInterpolationErrorExact: key(uvError),
			uvInterpolation: "exact affine interpolation within original source triangle, rounded to Float32",
			encodingTranslationNudgeM: hierarchy.trs[0].translation.map((value, k) => value - originalTranslation[k]),
			maximumAllowedEncodingNudgeM: maximumEncodingNudgeM,
			encodingNudgeIterations,
			encodingCandidateId: selectedFrame.id,
			encodingCandidateCount: frameCandidates.length,
			encodingCandidateNudgeEstimateM: selectedFrame.nudgeEstimateM,
			hostWitnessMarginsBeforeMExact: witnessRows.map((row) => ({
				hostId: row.hostId,
				margin: key(row.margin)
			})),
			hostWitnessMarginsAfterMExact,
			gpuFrameMatrixFloat32: gpuPoseAudit.rounded,
			gpuFrameDeterminantExact: key(gpuPoseAudit.exactDeterminant),
			gpuFrameDeterminantSign: "positive",
			gpuFrameDeterminantBasis: "Exact dyadic sign of the Float32-rounded world matrix after each node TRS component is rounded to Float32 and the full hierarchy is composed.",
			positiveSourcePatchPreserved: true,
			...allowDoubleSource && { inputVertexOrder: triangle.map((point) => vertices.indexOf(point)) }
		});
	};
	if (exactTrianglePatch) {
		const { sourceTriangleOrdinal: ordinal, verticesWorldExact: points } = exactTrianglePatch, original = source.originalTriangles[ordinal];
		if (!Number.isInteger(ordinal) || !original || !Array.isArray(points) || points.length !== 3 || points.some((p) => !Array.isArray(p) || p.length !== 3)) throw Error("Exact roof patch needs one complete original triangle and three rational world points");
		const parse = (value) => {
			if (typeof value !== "string" || !/^[-]?\d+\/[1-9]\d*$/.test(value)) throw Error("Invalid exact roof patch rational");
			const [n, d] = value.split("/").map(BigInt), r = q(n, d);
			if (key(r) !== value) throw Error("Noncanonical exact roof patch rational");
			return r;
		}, a = original.vertices[0].world, u = minus(original.vertices[1].world, a), v = minus(original.vertices[2].world, a), normal = cross(u, v), denominator = dot(normal, normal), vertices = points.map((point) => {
			const world = point.map(parse), relative = minus(world, a);
			if (dot(normal, relative).n !== 0n) throw Error("Exact roof patch is outside its original source plane");
			const b = div(dot(cross(relative, v), normal), denominator), c = div(dot(cross(u, relative), normal), denominator), weights = [
				sub(one, add(b, c)),
				b,
				c
			];
			if (weights.some((w) => w.n < 0n)) throw Error("Exact roof patch is outside its finite original triangle");
			const interpolate = (field) => original.vertices[0][field]?.map((_, axis) => weights.reduce((s, w, i) => add(s, mul(w, original.vertices[i][field][axis])), zero)) ?? null;
			return {
				world,
				local: interpolate("local"),
				uv: interpolate("uv")
			};
		});
		if (dot(cross(minus(vertices[1].world, vertices[0].world), minus(vertices[2].world, vertices[0].world)), normal).n <= 0n) throw Error("Exact roof patch must have positive area and original orientation");
		try {
			encode(vertices, ordinal);
			return {
				parts,
				allPositivePatchesPreserved: true,
				exactSubtractionClaim: false
			};
		} catch (error) {
			for (const part of parts) part.geometry.dispose();
			throw error;
		}
	}
	try {
		for (const triangle of source.triangles) {
			const axis = triangle.normal.map(absolute).reduce((best, value, i) => sub(value, absolute(triangle.normal[best])).n > 0n ? i : best, 0), direction = triangle.normal[axis].n < 0n ? -1n : 1n, area2 = (polygon) => {
				let total = zero;
				for (let i = 1; i + 1 < polygon.length; i++) total = add(total, cross(minus(polygon[i].world, polygon[0].world), minus(polygon[i + 1].world, polygon[0].world))[axis]);
				return mul(q(direction), total);
			}, initial = area2(triangle.vertices), sourceArea = Math.hypot(...triangle.normal.map(number)) / 2, triangleBounds = exactBounds(triangle.vertices.map((p) => p.world));
			let pending = [triangle.vertices], removed = zero;
			for (const cutter of cutters) {
				if (boundsDisjoint(triangleBounds, cutter.bounds)) continue;
				const next = [];
				for (const polygon of pending) {
					let inside = polygon;
					for (const plane of cutter.planes) {
						if (inside.length < 3) break;
						const row = split(inside, plane);
						if (row.outside.length >= 3 && area2(row.outside).n > 0n) next.push(row.outside);
						inside = row.inside;
					}
					if (inside.length >= 3) removed = add(removed, area2(inside));
				}
				pending = next;
				if (!pending.length) break;
			}
			const kept = pending.reduce((sum, polygon) => add(sum, area2(polygon)), zero);
			if (initial.n <= 0n || kept.n < 0n || removed.n < 0n || sub(initial, add(kept, removed)).n !== 0n) throw Error("Exact roof source/keep/removal area ledger failed");
			sourceAreaM2 += sourceArea;
			keptAreaM2 += sourceArea * number(div(kept, initial));
			removedAreaM2 += sourceArea * number(div(removed, initial));
			const firstPart = plannedPatches.length, ledger = ledgerRows[triangle.ordinal];
			if (!ledger) throw Error("Noded roof source lost its original triangle ordinal");
			if (ledger.projectedAxis !== null && ledger.projectedAxis !== axis) throw Error("Noded source triangles changed their original projection axis");
			ledger.projectedAxis = axis;
			ledger.sourceTwiceProjectedArea = add(ledger.sourceTwiceProjectedArea, initial);
			ledger.keptTwiceProjectedArea = add(ledger.keptTwiceProjectedArea, kept);
			ledger.removedTwiceProjectedArea = add(ledger.removedTwiceProjectedArea, removed);
			if (ledger.firstOutputPart === null) ledger.firstOutputPart = firstPart;
			for (const polygon of pending) for (let i = 1; i + 1 < polygon.length; i++) {
				const vertices = [
					polygon[0],
					polygon[i],
					polygon[i + 1]
				];
				if (cross(minus(vertices[1].world, vertices[0].world), minus(vertices[2].world, vertices[0].world)).every((v) => !v.n)) continue;
				plannedPatches.push({
					vertices,
					ordinal: triangle.ordinal
				});
			}
			ledger.outputPartCount += plannedPatches.length - firstPart;
		}
		sourceReused = reuseUnchangedSource && !source.sourceEdgeNoding.applied && ledgerRows.every((row) => row.removedTwiceProjectedArea.n === 0n);
		if (sourceReused) {
			encodedTriangles.push(...source.triangles.map((triangle) => triangle.vertices.map((p) => p.world)));
			quantizedKeptAreaM2 = keptAreaM2;
			for (const row of ledgerRows) {
				row.firstOutputPart = null;
				row.outputPartCount = 0;
			}
		} else for (const patch of plannedPatches) encode(patch.vertices, patch.ordinal);
	} catch (error) {
		for (const part of parts) part.geometry.dispose();
		throw error;
	}
	const postCutHostInteriorAreaBounds = cutters.map((cutter) => {
		let bound = zero, positiveTriangles = 0;
		for (const triangle of encodedTriangles) {
			if (!encodedTriangleBounds.has(triangle)) encodedTriangleBounds.set(triangle, exactBounds(triangle));
			if (boundsDisjoint(encodedTriangleBounds.get(triangle), cutter.bounds)) continue;
			let polygon = triangle.map((world) => ({ world }));
			for (const plane of cutter.planes) {
				if (polygon.length < 3) break;
				const distances = polygon.map((p) => sub(dot(plane.normal, p.world), plane.distance));
				if (distances.every((d) => d.n === 0n)) {
					polygon = [];
					break;
				}
				const next = [];
				for (let i = 0; i < polygon.length; i++) {
					const a = polygon[i], b = polygon[(i + 1) % polygon.length], da = distances[i], db = distances[(i + 1) % polygon.length];
					if (da.n <= 0n) next.push(a);
					if (da.n < 0n && db.n > 0n || da.n > 0n && db.n < 0n) {
						const t = div(da, sub(da, db));
						next.push({ world: a.world.map((v, k) => add(v, mul(t, sub(b.world[k], v)))) });
					}
				}
				polygon = next;
			}
			if (polygon.length < 3) continue;
			const normal = cross(minus(triangle[1], triangle[0]), minus(triangle[2], triangle[0])), axis = normal.map(absolute).reduce((best, value, i) => sub(value, absolute(normal[best])).n > 0n ? i : best, 0);
			let projected = zero;
			for (let i = 1; i + 1 < polygon.length; i++) projected = add(projected, cross(minus(polygon[i].world, polygon[0].world), minus(polygon[i + 1].world, polygon[0].world))[axis]);
			projected = absolute(projected);
			if (projected.n) {
				positiveTriangles++;
				bound = add(bound, div(mul(projected, normal.map(absolute).reduce(add, zero)), mul(q(2n), absolute(normal[axis]))));
			}
		}
		return {
			hostId: cutter.object.name || cutter.object.uuid,
			upperBoundM2: upper(bound),
			exactUpperBoundM2: key(bound),
			outwardRounded: true,
			positiveTriangleCount: positiveTriangles,
			certifiedNoInterior: bound.n === 0n
		};
	});
	const exactProjectedAreaLedger = ledgerRows.map((row) => {
		const conserved = add(row.keptTwiceProjectedArea, row.removedTwiceProjectedArea);
		if (sub(row.sourceTwiceProjectedArea, conserved).n !== 0n) throw Error("Noded roof original-triangle material ledger did not conserve");
		return {
			sourceTriangleOrdinal: row.sourceTriangleOrdinal,
			projectedAxis: row.projectedAxis,
			sourceTwiceProjectedAreaExact: key(row.sourceTwiceProjectedArea),
			keptTwiceProjectedAreaExact: key(row.keptTwiceProjectedArea),
			removedTwiceProjectedAreaExact: key(row.removedTwiceProjectedArea),
			exactConservation: true,
			firstOutputPart: row.firstOutputPart,
			outputPartCount: row.outputPartCount
		};
	});
	return {
		schema: "actual-exact-roof-surface-union-cut-v1",
		frame: "source-world",
		geometry: null,
		parts,
		...reuseUnchangedSource ? {
			sourceReused,
			reusedSourceMesh: sourceReused ? source.object : null,
			reusedGeometry: sourceReused ? source.object.geometry : null,
			reusedMaterial: sourceReused ? source.object.material : null
		} : {},
		sourceMatrixWorld: source.pose,
		sourceEdgeNoding: source.sourceEdgeNoding,
		expansionM: 0,
		hostIds: cutters.map((row) => row.object.name || row.object.uuid),
		hostPlaneCounts: cutters.map((row) => ({
			id: row.object.name || row.object.uuid,
			triangleCount: row.triangles.length,
			vertexCount: row.vertexCount,
			planeCount: row.planes.length
		})),
		sourceTriangleCount: source.originalTriangleCount,
		conformedSourceTriangleCount: source.triangles.length,
		outputTriangleCount: sourceReused ? source.originalTriangleCount : parts.length,
		sourceAreaM2,
		removedAreaM2,
		keptAreaM2,
		quantizedKeptAreaM2,
		float32AreaDeltaM2: Math.abs(quantizedKeptAreaM2 - keptAreaM2),
		discardedSliverAreaM2: 0,
		areaBalanceErrorM2: Math.abs(sourceAreaM2 - removedAreaM2 - keptAreaM2),
		encodingAreaDifferenceUpperBoundM2: upper(totalAreaBound),
		encodingAreaDifferenceExactBoundM2: key(totalAreaBound),
		maximumWorldVertexErrorUpperBoundM: maximumWorldVertexErrorM,
		maximumUvInterpolationErrorUpperBound: upper(maximumUvInterpolationError),
		maximumUvInterpolationErrorExact: key(maximumUvInterpolationError),
		uvEncodedVertexCount,
		exactProjectedAreaLedger,
		postCutHostInteriorAreaBounds,
		allPositivePatchesPreserved: true,
		originalUvInterpolated: true,
		wholeAssemblyApproved: false
	};
}
function trimRoofRidgeSheetToCoverProfiles(ridgeTile, coverFaces, { clearanceM = 0 } = {}) {
	if (!ridgeTile?.isMesh || !Array.isArray(coverFaces) || coverFaces.length < 2 || coverFaces.some((mesh) => !mesh?.isMesh)) throw Error("Expected a ridge mesh and its actual cover faces");
	if (!Number.isFinite(clearanceM) || clearanceM < 0) throw Error("Invalid ridge-sheet clearance");
	ridgeTile.updateWorldMatrix(true, false);
	const matrix = ridgeTile.matrixWorld.clone(), inverse = matrix.clone().invert(), position = ridgeTile.geometry.attributes.position, uv = ridgeTile.geometry.attributes.uv, index = ridgeTile.geometry.index;
	if (!position || Array.isArray(ridgeTile.material)) throw Error("Unsupported ridge-tile attributes/materials");
	const profiles = [];
	for (const face of coverFaces) {
		face.updateWorldMatrix(true, false);
		const side = new T.Box3().setFromObject(face).getCenter(new T.Vector3()).x < 0 ? "left" : "right";
		const p = face.geometry.attributes.position, ix = face.geometry.index;
		if (!p) throw Error("Cover profile mesh has no actual triangles");
		for (let i = 0; i < (ix?.count ?? p.count); i += 3) {
			const points = [
				0,
				1,
				2
			].map((k) => new T.Vector3().fromBufferAttribute(p, ix ? ix.getX(i + k) : i + k).applyMatrix4(face.matrixWorld));
			const triangle = new T.Triangle(...points);
			if (triangle.getArea() <= 1e-12) continue;
			const normal = triangle.getNormal(new T.Vector3());
			if (normal.y < 0) normal.negate();
			if (normal.y <= 1e-5) throw Error(`Cover face ${face.name || face.userData?.label || "<unnamed>"} is not a roof-slope surface`);
			const constant = -normal.dot(points[0]), minX = Math.min(...points.map((point) => point.x)), maxX = Math.max(...points.map((point) => point.x));
			let profile = profiles.find((candidate) => candidate.side === side && candidate.normal.dot(normal) > 1 - 1e-8 && Math.abs(candidate.constant - constant) <= 2e-6);
			if (!profile) {
				profile = {
					side,
					normal,
					constant,
					minX,
					maxX,
					triangleCount: 0,
					sourceIds: []
				};
				profiles.push(profile);
			}
			profile.minX = Math.min(profile.minX, minX);
			profile.maxX = Math.max(profile.maxX, maxX);
			profile.triangleCount++;
			const sourceId = face.name || face.userData?.roofLayerRole || face.userData?.label || "<unnamed>";
			if (!profile.sourceIds.includes(sourceId)) profile.sourceIds.push(sourceId);
		}
	}
	if (new Set(profiles.map((profile) => profile.side)).size !== 2 || profiles.length < 4) throw Error("Actual cover mesh triangles did not produce both sides and piecewise roof profiles");
	profiles.sort((a, b) => a.side.localeCompare(b.side) || a.minX - b.minX || a.constant - b.constant);
	profiles.forEach((profile, index) => {
		profile.segmentIndex = index;
	});
	const profileSegments = profiles.map((profile) => ({
		...profile,
		trimMinX: profile.minX - clearanceM,
		trimMaxX: profile.maxX + clearanceM
	}));
	const boundaries = [...new Set(profileSegments.flatMap((profile) => [profile.trimMinX, profile.trimMaxX]))].sort((a, b) => a - b);
	const vertex = (n) => ({
		point: new T.Vector3().fromBufferAttribute(position, n).applyMatrix4(matrix),
		uv: uv ? new T.Vector2().fromBufferAttribute(uv, n) : null
	});
	const cut = (polygon, signedDistance, keepPositive, threshold = 0) => {
		const output = [];
		for (let i = 0; i < polygon.length; i++) {
			const a = polygon[i], b = polygon[(i + 1) % polygon.length], da = signedDistance(a.point), db = signedDistance(b.point);
			const aInside = keepPositive ? da >= threshold : da <= threshold, bInside = keepPositive ? db >= threshold : db <= threshold;
			if (aInside) output.push(a);
			if (aInside !== bInside) {
				const adjustedA = da - threshold, t = adjustedA / (adjustedA - (db - threshold));
				output.push({
					point: a.point.clone().lerp(b.point, t),
					uv: uv ? a.uv.clone().lerp(b.uv, t) : null
				});
			}
		}
		return output.length >= 3 ? output : [];
	};
	const triangles = [], areas = {
		sourceM2: 0,
		keptM2: 0,
		removedM2: 0,
		profileClippedTriangles: 0
	};
	const emit = (polygon) => {
		for (let i = 1; i + 1 < polygon.length; i++) {
			const tri = [
				polygon[0],
				polygon[i],
				polygon[i + 1]
			], triArea = new T.Triangle(...tri.map((item) => item.point)).getArea();
			if (triArea <= 1e-12) continue;
			triangles.push(tri);
			areas.keptM2 += triArea;
		}
	};
	for (let i = 0; i < (index?.count ?? position.count); i += 3) {
		const polygon = [
			index ? index.getX(i) : i,
			index ? index.getX(i + 1) : i + 1,
			index ? index.getX(i + 2) : i + 2
		].map(vertex);
		if (matrix.determinant() < 0) polygon.reverse();
		const sourceAreaM2 = new T.Triangle(...polygon.map((item) => item.point)).getArea();
		areas.sourceM2 += sourceAreaM2;
		const outputStart = triangles.length, originalKeptArea = areas.keptM2;
		for (let interval = 0; interval + 1 < boundaries.length; interval++) {
			const low = boundaries[interval], high = boundaries[interval + 1];
			if (high - low <= 1e-10) continue;
			let piece = cut(polygon, (point) => point.x - low, true);
			if (piece.length) piece = cut(piece, (point) => point.x - high, false);
			if (!piece.length) continue;
			const middle = (low + high) / 2, active = profileSegments.filter((profile) => middle > profile.trimMinX && middle < profile.trimMaxX);
			for (const profile of active) {
				piece = cut(piece, (point) => profile.normal.dot(point) + profile.constant, true, clearanceM);
				if (!piece.length) break;
			}
			if (piece.length) emit(piece);
		}
		const keptTriangleArea = areas.keptM2 - originalKeptArea;
		if (triangles.length !== outputStart || keptTriangleArea < sourceAreaM2 - 1e-12) areas.profileClippedTriangles++;
		areas.removedM2 += Math.max(0, sourceAreaM2 - keptTriangleArea);
	}
	const positions = [], uvs = [];
	for (const triangle of triangles) for (const item of triangle) {
		positions.push(...item.point.clone().applyMatrix4(inverse).toArray());
		if (uv) uvs.push(item.uv.x, item.uv.y);
	}
	const geometry = new T.BufferGeometry();
	geometry.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
	if (uv) geometry.setAttribute("uv", new T.Float32BufferAttribute(uvs, 2));
	geometry.computeVertexNormals();
	geometry.computeBoundingBox();
	geometry.computeBoundingSphere();
	const outputMargins = [], outputMarginRows = [];
	for (let i = 0; i < geometry.attributes.position.count; i++) {
		const point = new T.Vector3().fromBufferAttribute(geometry.attributes.position, i).applyMatrix4(matrix);
		const applicable = profileSegments.filter((profile) => point.x >= profile.minX - 1e-8 && point.x <= profile.maxX + 1e-8);
		for (const profile of applicable) {
			const margin = profile.normal.dot(point) + profile.constant - clearanceM;
			outputMargins.push(margin);
			outputMarginRows.push({
				marginM: margin,
				side: profile.side,
				segmentIndex: profile.segmentIndex,
				point: point.toArray()
			});
		}
	}
	const minimumProfileClearanceM = outputMargins.length ? Math.min(...outputMargins) : Infinity;
	const worstProfileClearance = outputMarginRows.sort((a, b) => a.marginM - b.marginM)[0] ?? null;
	const profileViolationCount = outputMargins.filter((margin) => margin < -1e-6).length;
	return {
		geometry,
		clearanceM,
		profiles,
		sourceTriangleCount: (index?.count ?? position.count) / 3,
		outputTriangleCount: triangles.length,
		...areas,
		minimumProfileClearanceM,
		worstProfileClearance,
		profileViolationCount,
		areaBalanceErrorM2: Math.abs(areas.sourceM2 - areas.keptM2 - areas.removedM2)
	};
}

//#endregion
export { auditRoofReceivingSurfaceCoverage, clipRoofSurfaceAgainstConvexSolids, encodeBoundedRoofDoubleTriangles, isFoldedRidgeSurface, isPlanarOpenRoofSurface, planRoofReceivingSurfaceCoverage, trimRoofRidgeSheetToCoverProfiles };