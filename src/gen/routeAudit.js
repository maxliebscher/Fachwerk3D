import { pointInsideClosedMesh } from "./solidProbe.js";
import { prepareFloorCoverage } from "./floorCoverage.js";
import { STAIR_ENVELOPE } from "./circulation.js";
import * as THREE from "three";

//#region ../src/gen/routeAudit.js
function clipTriangleToXZ(triangle, rect) {
	let polygon = [
		triangle.a.clone(),
		triangle.b.clone(),
		triangle.c.clone()
	];
	for (const [axis, value, sign] of [
		[
			"x",
			rect.x0,
			1
		],
		[
			"x",
			rect.x1,
			-1
		],
		[
			"z",
			rect.z0,
			1
		],
		[
			"z",
			rect.z1,
			-1
		]
	]) {
		const next = [], distance = (point) => sign * (point[axis] - value);
		for (let i = 0; i < polygon.length; i++) {
			const a = polygon[i], b = polygon[(i + 1) % polygon.length], da = distance(a), db = distance(b), insideA = da >= 0, insideB = db >= 0;
			if (insideA) next.push(a);
			if (insideA !== insideB) next.push(a.clone().lerp(b, da / (da - db)));
		}
		polygon = next;
		if (!polygon.length) break;
	}
	return polygon;
}
function auditFloorRoutes(group, { floorY, width, depth, anchors }, { step = .25, radius = .3, height = 1.9 } = {}) {
	const maxRise = STAIR_ENVELOPE.maxRise;
	const maxStepSpan = 2 * radius + 2 * step + STAIR_ENVELOPE.maxGoing, maxStepCells = Math.ceil(maxStepSpan / step);
	group.updateMatrixWorld(true);
	const records = [], meshes = [];
	group.traverse((m) => {
		if (!m.isMesh) return;
		const box = new THREE.Box3().setFromObject(m);
		if (box.max.y < floorY - .03 || box.min.y > floorY + height + maxRise) return;
		meshes.push(m);
		records.push({
			mesh: m,
			box,
			triangles: null
		});
	});
	function triangles(rec) {
		if (rec.triangles) return rec.triangles;
		const g = rec.mesh.geometry, p = g.attributes.position, idx = g.index, out = [];
		if (p) for (let i = 0, n = idx ? idx.count : p.count; i + 2 < n; i += 3) {
			const tri = new THREE.Triangle();
			[
				tri.a,
				tri.b,
				tri.c
			].forEach((v, j) => v.fromBufferAttribute(p, idx ? idx.getX(i + j) : i + j).applyMatrix4(rec.mesh.matrixWorld));
			out.push(tri);
		}
		return rec.triangles = out;
	}
	const obstacles = {};
	const support = prepareFloorCoverage(meshes, floorY);
	const bodyBox = (a, b = a, lift = 0) => new THREE.Box3(new THREE.Vector3(Math.min(a.x, b.x) - radius, floorY + .025 + lift, Math.min(a.z, b.z) - radius), new THREE.Vector3(Math.max(a.x, b.x) + radius, floorY + height + lift, Math.max(a.z, b.z) + radius));
	const recordObstacle = (rec) => {
		const label = rec.mesh.userData.label || rec.mesh.userData.kind || "mesh";
		obstacles[label] = (obstacles[label] || 0) + 1;
	};
	const bodyClear = (body) => {
		if (body.min.x < -width / 2 || body.max.x > width / 2 || body.min.z < -depth / 2 || body.max.z > depth / 2) return false;
		for (const rec of records) if (body.intersectsBox(rec.box) && (triangles(rec).some((t) => body.intersectsTriangle(t)) || pointInsideClosedMesh(rec.mesh, body.getCenter(new THREE.Vector3())))) {
			recordObstacle(rec);
			return false;
		}
		return true;
	};
	const supported = (body) => support({
		x0: body.min.x,
		x1: body.max.x,
		z0: body.min.z,
		z1: body.max.z
	}).covered;
	const clear = (a, b = a, lift = 0) => {
		const body = bodyBox(a, b, lift);
		return bodyClear(body) && supported(body);
	};
	const verticalClear = (point, lift) => {
		const body = bodyBox(point, point, 0);
		body.max.y += lift;
		return bodyClear(body) && supported(body);
	};
	const stepOver = (stations) => {
		if (stations.length < 2) return null;
		const start = nodes[stations[0]], end = nodes[stations.at(-1)];
		if (Math.hypot(end.x - start.x, end.z - start.z) > maxStepSpan) return null;
		const groundSweep = bodyBox(start, end), rect = {
			x0: groundSweep.min.x,
			x1: groundSweep.max.x,
			z0: groundSweep.min.z,
			z1: groundSweep.max.z
		};
		if (!supported(groundSweep)) return null;
		let highestTopY = -Infinity;
		const sourceRows = [];
		for (const rec of records) {
			if (!groundSweep.intersectsBox(rec.box)) continue;
			if (pointInsideClosedMesh(rec.mesh, groundSweep.getCenter(new THREE.Vector3()))) return null;
			let topY = -Infinity, intersects = false;
			for (const tri of triangles(rec)) {
				if (!groundSweep.intersectsTriangle(tri)) continue;
				const polygon = clipTriangleToXZ(tri, rect);
				if (!polygon.length) continue;
				const low = Math.min(...polygon.map((point) => point.y)), high = Math.max(...polygon.map((point) => point.y));
				if (high < groundSweep.min.y || low > groundSweep.max.y) continue;
				intersects = true;
				topY = Math.max(topY, high);
			}
			if (!intersects) continue;
			if (topY - floorY > maxRise) return null;
			if (topY <= floorY) return null;
			highestTopY = Math.max(highestTopY, topY);
			sourceRows.push({
				id: rec.mesh.name || rec.mesh.userData.label || rec.mesh.userData.kind || rec.mesh.uuid,
				meshUuid: rec.mesh.uuid,
				topY,
				riseM: topY - floorY
			});
		}
		if (!sourceRows.length || highestTopY - floorY > maxRise) return null;
		const clearance = Number.EPSILON * Math.max(1, Math.abs(highestTopY)) * 16;
		const lift = Math.max(0, highestTopY - (floorY + .025)) + clearance;
		if (!verticalClear(start, lift) || !verticalClear(end, lift)) return null;
		const routeStations = stations.map((index) => nodes[index]);
		for (const point of routeStations) if (!clear(point, point, lift)) return null;
		for (let i = 0; i + 1 < routeStations.length; i++) if (!clear(routeStations[i], routeStations[i + 1], lift)) return null;
		return {
			type: "step-over",
			riseM: highestTopY - floorY,
			liftM: lift,
			maxRiseM: maxRise,
			sourceRows,
			stations: routeStations.map((point) => ({
				x: point.x,
				z: point.z,
				bodyBottomY: floorY + .025 + lift,
				bodyTopY: floorY + height + lift
			})),
			floorSupport: "actual continuous triangle-union support checked under every raised-body station and segment"
		};
	};
	const nx = Math.ceil(width / step), nz = Math.ceil(depth / step), nodes = Array.from({ length: nx * nz }, (_, k) => ({
		x: -width / 2 + (k % nx + .5) * step,
		z: -depth / 2 + (Math.floor(k / nx) + .5) * step
	}));
	const valid = /* @__PURE__ */ new Map(), isValid = (k) => {
		if (!valid.has(k)) valid.set(k, clear(nodes[k]));
		return valid.get(k);
	};
	const adjacent = (k) => {
		const x = k % nx, z = Math.floor(k / nx);
		return [
			x ? k - 1 : -1,
			x < nx - 1 ? k + 1 : -1,
			z ? k - nx : -1,
			z < nz - 1 ? k + nx : -1
		].filter((j) => j >= 0);
	};
	const edges = /* @__PURE__ */ new Map(), edgeClear = (a, b) => {
		const key = Math.min(a, b) * nodes.length + Math.max(a, b);
		if (!edges.has(key)) edges.set(key, clear(nodes[a], nodes[b]));
		return edges.get(key);
	};
	const stepAdj = /* @__PURE__ */ new Map(), stepProcessed = /* @__PURE__ */ new Set(), stepEdgeKeys = /* @__PURE__ */ new Set(), directions = [
		[1, 0],
		[-1, 0],
		[0, 1],
		[0, -1]
	];
	const addStepEdge = (from, to, evidence) => {
		const key = Math.min(from, to) * nodes.length + Math.max(from, to);
		if (stepEdgeKeys.has(key)) return;
		stepEdgeKeys.add(key);
		const forward = {
			node: to,
			evidence: {
				...evidence,
				from,
				to
			}
		}, reverse = {
			node: from,
			evidence: {
				...evidence,
				from: to,
				to: from,
				stations: [...evidence.stations].reverse()
			}
		};
		for (const [owner, row] of [[from, forward], [to, reverse]]) {
			const list = stepAdj.get(owner) ?? [];
			list.push(row);
			stepAdj.set(owner, list);
		}
	};
	const steppedNeighbours = (k) => {
		if (stepProcessed.has(k)) return stepAdj.get(k) ?? [];
		stepProcessed.add(k);
		const x = k % nx, z = Math.floor(k / nx);
		for (const [dx, dz] of directions) {
			const stations = [k];
			let crossedBlocked = false;
			for (let distance = 1; distance <= maxStepCells; distance++) {
				const xx = x + dx * distance, zz = z + dz * distance;
				if (xx < 0 || xx >= nx || zz < 0 || zz >= nz) break;
				const next = zz * nx + xx;
				stations.push(next);
				if (!isValid(next)) {
					crossedBlocked = true;
					continue;
				}
				if (distance === 1 && !crossedBlocked && edgeClear(k, next)) break;
				const evidence = stepOver(stations);
				if (evidence) addStepEdge(k, next, evidence);
				break;
			}
		}
		return stepAdj.get(k) ?? [];
	};
	const routeNeighbours = (k) => [...adjacent(k).filter((j) => isValid(j) && edgeClear(k, j)).map((node) => ({
		node,
		evidence: null
	})), ...steppedNeighbours(k)];
	const anchorNodes = anchors.map((a) => {
		if (!clear(a)) return [];
		return nodes.flatMap((p, k) => Math.hypot(p.x - a.x, p.z - a.z) <= step * 2 && isValid(k) && clear(a, p) ? [k] : []);
	});
	const blockedAnchors = anchors.filter((_, i) => !anchorNodes[i].length).map((a) => a.id);
	if (!anchors.length) return {
		connected: false,
		blockedAnchors: [],
		paths: [],
		reason: "no-anchors",
		routeVerified: false
	};
	const queue = [...anchorNodes[0] || []], parents = new Map(queue.map((k) => [k, {
		previous: null,
		evidence: null
	}]));
	for (let q = 0; q < queue.length; q++) {
		const k = queue[q];
		for (const { node, evidence } of routeNeighbours(k)) {
			if (parents.has(node)) continue;
			parents.set(node, {
				previous: k,
				evidence
			});
			queue.push(node);
		}
	}
	const paths = anchorNodes.map((ks, i) => {
		let k = ks.find((v) => parents.has(v));
		if (k === void 0) return {
			id: anchors[i].id,
			points: []
		};
		const points = [anchors[i]], stepovers = [];
		while (k !== null) {
			points.push(nodes[k]);
			const row = parents.get(k);
			if (row.evidence) stepovers.push(row.evidence);
			k = row.previous;
		}
		points.push(anchors[0]);
		return {
			id: anchors[i].id,
			points: points.reverse(),
			stepovers: stepovers.reverse()
		};
	});
	const seen = new Set(parents.keys()), unreachableRegions = [];
	for (let k = 0; k < nodes.length; k++) {
		if (seen.has(k) || !isValid(k)) continue;
		const component = [k];
		seen.add(k);
		for (let q = 0; q < component.length; q++) for (const { node } of routeNeighbours(component[q])) {
			if (seen.has(node)) continue;
			seen.add(node);
			component.push(node);
		}
		unreachableRegions.push({
			area: component.length * step * step,
			representative: nodes[k],
			cells: component.length
		});
	}
	const stepoverEdges = [...stepAdj.values()].flat().filter((row) => row.evidence.from < row.evidence.to).map((row) => row.evidence);
	return {
		connected: paths.every((p) => p.points.length > 0),
		blockedAnchors,
		paths,
		visited: parents.size,
		step,
		radius,
		height,
		maxStepRiseM: maxRise,
		stepoverEdges,
		floorSupport: "triangle-union-swept-footprint; actual supported step-over trajectories include raised-body clearance",
		obstacles,
		unreachableRegions,
		routeVerified: false
	};
}
const thresholdMeshes = (root) => {
	root.updateMatrixWorld(true);
	const out = [];
	root.traverse((m) => {
		if (m.isMesh) out.push(m);
	});
	return out;
};
const thresholdBox = (mesh) => new THREE.Box3().setFromObject(mesh, true);
const thresholdRect = (box) => ({
	x0: box.min.x,
	x1: box.max.x,
	z0: box.min.z,
	z1: box.max.z
});
function triangleEntersThresholdBox(points, box) {
	let polygon = points;
	for (const axis of [
		"x",
		"y",
		"z"
	]) for (const [side, sign] of [["min", 1], ["max", -1]]) {
		const distance = (p) => sign * (p[axis] - box[side][axis]), next = [];
		for (let i = 0; i < polygon.length; i++) {
			const a = polygon[i], b = polygon[(i + 1) % polygon.length], da = distance(a), db = distance(b), ia = da >= 0, ib = db >= 0;
			if (ia) next.push(a);
			if (ia !== ib) next.push(a.clone().lerp(b, da / (da - db)));
		}
		polygon = next;
		if (!polygon.length) return false;
	}
	const center = polygon.reduce((sum, p) => sum.add(p), new THREE.Vector3()).multiplyScalar(1 / polygon.length);
	return [
		"x",
		"y",
		"z"
	].every((axis) => center[axis] > box.min[axis] + 1e-12 && center[axis] < box.max[axis] - 1e-12);
}
function thresholdObstructions(box, meshes) {
	const hits = [];
	for (const mesh of meshes) {
		const bounds = thresholdBox(mesh);
		if (!box.intersectsBox(bounds)) continue;
		if ([
			"x",
			"y",
			"z"
		].some((axis) => Math.min(box.max[axis], bounds.max[axis]) <= Math.max(box.min[axis], bounds.min[axis]))) continue;
		const p = mesh.geometry.attributes.position, ix = mesh.geometry.index;
		let hit = false;
		for (let i = 0; i < (ix?.count ?? p.count); i += 3) if (triangleEntersThresholdBox([
			0,
			1,
			2
		].map((k) => new THREE.Vector3().fromBufferAttribute(p, ix ? ix.getX(i + k) : i + k).applyMatrix4(mesh.matrixWorld)), box)) {
			hit = true;
			break;
		}
		if (hit || pointInsideClosedMesh(mesh, box.getCenter(new THREE.Vector3()))) hits.push(mesh.name || mesh.uuid);
	}
	return hits;
}
function measureThresholdAccess(meshes, { floor, boards, threshold, treads, floorIdx }) {
	const fb = thresholdBox(floor), sb = thresholdBox(threshold), tb = treads.map(thresholdBox), floorY = fb.max.y, topY = sb.max.y;
	const coverage = (parts, y, rect, normalDirection = 1) => prepareFloorCoverage(parts, y, {
		heightTolerance: 2e-6,
		normalDirection
	})(rect);
	const support = treads.map((tread, i) => ({
		id: tread.name,
		bottomCovered: coverage(i === 0 ? [floor] : boards, floorY, thresholdRect(tb[i])).covered,
		actualUnderside: coverage([tread], floorY, thresholdRect(tb[i]), -1).covered
	}));
	const plateau = {
		x0: -.3,
		x1: .3,
		z0: tb[0].min.z,
		z1: tb[1].max.z
	}, topCovered = coverage([...treads, threshold], topY, plateau).covered;
	const omissionControls = treads.map((t) => ({
		id: t.name,
		detected: !coverage([...treads.filter((m) => m !== t), threshold], topY, plateau).covered
	}));
	const inside = {
		id: "dormer-threshold-inside",
		floorIdx: Number.isInteger(floor.userData.ceilingOf) ? floor.userData.ceilingOf + 1 : floorIdx,
		x: 0,
		z: tb[0].min.z - .6
	}, destination = {
		x: 0,
		z: tb[1].min.z + .14
	};
	const points = [
		{
			...inside,
			soleY: floorY + .001
		},
		{
			x: 0,
			z: inside.z,
			soleY: topY + .001
		},
		{
			...destination,
			soleY: topY + .001
		}
	], routes = [];
	for (let i = 0; i + 1 < points.length; i++) for (const [role, width, depth, height] of [[
		"body",
		.6,
		.32,
		1.9
	], [
		"foot",
		.11,
		.28,
		.08
	]]) {
		const a = points[i], b = points[i + 1], box = new THREE.Box3(new THREE.Vector3(Math.min(a.x, b.x) - width / 2, Math.min(a.soleY, b.soleY), Math.min(a.z, b.z) - depth / 2), new THREE.Vector3(Math.max(a.x, b.x) + width / 2, Math.max(a.soleY, b.soleY) + height, Math.max(a.z, b.z) + depth / 2));
		routes.push({
			segment: i,
			role,
			obstacles: thresholdObstructions(box, [...meshes, ...treads.filter((t) => !meshes.includes(t))])
		});
	}
	const other = meshes.filter((m) => !treads.includes(m)), placements = treads.map((t, i) => ({
		id: t.name,
		obstacles: thresholdObstructions(tb[i], other)
	}));
	const displacedControls = treads.map((t, i) => ({
		id: t.name,
		translationM: [
			0,
			-.005,
			0
		],
		detected: thresholdObstructions(tb[i].clone().translate(new THREE.Vector3(0, -.005, 0)), i === 0 ? [floor] : boards).length > 0
	}));
	const fullSoleCovered = coverage([treads[1]], topY, {
		x0: -.055,
		x1: .055,
		z0: destination.z - .14,
		z1: destination.z + .14
	}).covered;
	const passed = support.every((r) => r.bottomCovered && r.actualUnderside) && topCovered && fullSoleCovered && omissionControls.every((r) => r.detected) && displacedControls.every((r) => r.detected) && routes.every((r) => !r.obstacles.length) && placements.every((r) => !r.obstacles.length);
	return {
		schema: "dormer-threshold-access-audit-v1",
		passed,
		clear: passed,
		inside,
		destination,
		sourceFloorIdx: floorIdx,
		floorY,
		topY,
		riseM: topY - floorY,
		support,
		topCovered,
		fullSoleCovered,
		omissionControls,
		displacedControls,
		routes,
		placements,
		points,
		bodyEnvelopeM: [
			.6,
			1.9,
			.32
		],
		footEnvelopeM: [
			.11,
			.08,
			.28
		],
		actualMeshCount: meshes.length,
		capacityApproved: false,
		wholeAssemblyApproved: false,
		limitations: "Two existing prototype model treads, 800 × 280 mm; complete bottom/top coverage and conservative continuous box-hull body/foot sweeps at the threshold. The incoming house-floor route is checked separately. No gait, fastening, capacity or exhaustive building assembly claim."
	};
}
function auditDormerThresholdAccess(root) {
	const meshes = thresholdMeshes(root), treads = meshes.filter((m) => m.userData.integrationCandidate === "dormer-threshold-access-v1"), boards = meshes.filter((m) => m.userData.integrationCandidate === "dormer-gable-floor-support-v1" && m.userData.kind === "dielen"), floorIdx = boards[0]?.userData.floorIdx;
	const floors = meshes.filter((m) => m.userData.kind === "dielen" && m.userData.floorIdx === floorIdx && !m.userData.dormer && !m.userData.oriel && !m.userData.turret), thresholds = meshes.filter((m) => m.userData.gableWall && !m.userData.backGable && !m.userData.dormer && m.userData.kind === "schwelle");
	if (treads.length !== 2 || !boards.length || floors.length !== 1 || thresholds.length !== 1) return {
		passed: false,
		clear: false,
		findings: [{ kind: "missing-dormer-threshold-access-sources" }],
		connections: []
	};
	treads.sort((a, b) => thresholdBox(a).min.z - thresholdBox(b).min.z);
	const audit = measureThresholdAccess(meshes, {
		floor: floors[0],
		boards,
		threshold: thresholds[0],
		treads,
		floorIdx
	});
	return {
		...audit,
		findings: audit.passed ? [] : [{ kind: "dormer-threshold-access-blocked" }],
		connections: [{
			inside: audit.inside,
			clear: audit.passed,
			destination: audit.destination
		}]
	};
}

//#endregion
export { auditDormerThresholdAccess, auditFloorRoutes };