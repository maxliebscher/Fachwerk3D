import { pointInsideClosedMesh } from "./solidProbe.js";
import { STAIR_ENVELOPE } from "./circulation.js";
import * as THREE from "three";

//#region ../src/gen/stairAudit.js
function auditStraightRun(boxes, run, floorIdx, findings) {
	const fail = (kind, tread, extra = {}) => findings.push({
		kind,
		floorIdx,
		tread,
		...extra
	});
	const transverse = run.hole.runAxis === "x", along = transverse ? "x" : "z", across = transverse ? "z" : "x";
	const increasing = run.direction === "increasing", direction = increasing ? -1 : 1, eps = .001, e = STAIR_ENVELOPE;
	const leadingEdge = (b) => direction * b[increasing ? "min" : "max"][along];
	const trailingEdge = (b) => direction * b[increasing ? "max" : "min"][along];
	const cx = (run.hole[across + "0"] + run.hole[across + "1"]) / 2;
	const entry = direction * run.hole[along + (increasing ? "0" : "1")], exit = direction * run.hole[along + (increasing ? "1" : "0")];
	if (![
		cx,
		exit,
		entry,
		run.lowerY,
		run.upperY
	].every(Number.isFinite)) {
		fail("stair-invalid-connection", null);
		return;
	}
	if (boxes.length !== run.count) fail("stair-step-count", null, {
		actual: boxes.length,
		expected: run.count
	});
	let y = run.lowerY, previous = null;
	const rises = [];
	boxes.forEach((b, i) => {
		if (Math.abs((b.min[across] + b.max[across]) / 2 - cx) > eps || b.min[across] > cx - .3 + eps || b.max[across] < cx + .3 - eps) fail("stair-lateral-connection", i);
		if (i === 0 && (leadingEdge(b) < entry - eps || leadingEdge(b) > entry + .03 + eps)) fail("stair-entry-position", i);
		const rise = b.max.y - y;
		rises.push(rise);
		if (rise < e.minRise - eps || rise > e.maxRise + eps) fail("stair-rise", i, { rise });
		if (previous) {
			const going = leadingEdge(previous) - leadingEdge(b);
			if (going < e.minGoing - eps || going > e.maxGoing + eps) fail("stair-going", i, { going });
			if (trailingEdge(previous) - leadingEdge(b) > eps) fail("stair-tread-gap", i, { gap: trailingEdge(previous) - leadingEdge(b) });
		}
		previous = b;
		y = b.max.y;
	});
	if (rises.length && Math.max(...rises) - Math.min(...rises) > eps) fail("stair-unequal-rise", null);
	if (!previous || Math.abs(y - run.upperY) > eps) fail("stair-exit-height", null, {
		actual: y,
		expected: run.upperY
	});
	if (previous && Math.abs(trailingEdge(previous) - exit) > eps) fail("stair-exit-position", null);
}
function connectsMiddleLanding(flight) {
	if (!Array.isArray(flight.runs) || flight.runs.length !== 2 || !flight.middleLanding || !Number.isFinite(flight.middleY)) return false;
	const [first, second] = flight.runs, middle = flight.middleLanding;
	if (!first?.hole || !second?.hole || ![first, second].every((run) => Number.isInteger(run.count) && run.count > 0 && ["increasing", "decreasing"].includes(run.direction)) || first.count + second.count !== flight.count || first.lowerY !== flight.lowerY || first.upperY !== flight.middleY || second.lowerY !== flight.middleY || second.upperY !== flight.upperY) return false;
	const touches = (run, exit) => {
		const axis = run.hole.runAxis === "x" ? "x" : "z", across = axis === "x" ? "z" : "x";
		const atHigh = run.direction === "increasing" === exit, edge = atHigh ? "1" : "0", opposite = atHigh ? "0" : "1";
		return Math.abs(run.hole[axis + edge] - middle[axis + opposite]) < .001 && run.hole[across + "0"] >= middle[across + "0"] - .001 && run.hole[across + "1"] <= middle[across + "1"] + .001;
	};
	return touches(first, true) && touches(second, false);
}
function auditEmittedSteps(group, flights) {
	group.updateMatrixWorld(true);
	const treads = [];
	group.traverse((m) => {
		if (m.isMesh && m.userData.label === "Trittstufe") treads.push(m);
	});
	const findings = [];
	for (const flight of flights.filter((f) => f?.hole && !f.issue)) {
		const { floorIdx } = flight, own = treads.filter((m) => m.userData.floorIdx === floorIdx);
		const boxes = (meshes) => meshes.map((m) => new THREE.Box3().setFromObject(m)).sort((a, b) => a.max.y - b.max.y);
		if (!flight.runs) {
			auditStraightRun(boxes(own), flight, floorIdx, findings);
			continue;
		}
		if (!connectsMiddleLanding(flight) || own.some((mesh) => ![0, 1].includes(mesh.userData.stairRun))) {
			findings.push({
				kind: "stair-invalid-middle-connection",
				floorIdx,
				tread: null
			});
			continue;
		}
		for (const [index, run] of flight.runs.entries()) auditStraightRun(boxes(own.filter((mesh) => mesh.userData.stairRun === index)), run, floorIdx, findings);
	}
	return findings;
}
function auditStairHeadroom(group, requiredHeight = 1.9, flights = []) {
	group.updateMatrixWorld(true);
	const meshes = [];
	group.traverse((m) => {
		if (m.isMesh) meshes.push(m);
	});
	const treads = meshes.filter((m) => m.userData.label === "Trittstufe");
	const records = meshes.map((mesh) => ({
		mesh,
		box: new THREE.Box3().setFromObject(mesh),
		triangles: null
	}));
	const findings = auditEmittedSteps(group, flights);
	const crossFloors = new Set(flights.filter((f) => f?.hole?.runAxis === "x").map((f) => f.floorIdx));
	for (const [index, tread] of treads.entries()) {
		const box = new THREE.Box3().setFromObject(tread);
		const transverse = crossFloors.has(tread.userData.floorIdx), across = transverse ? "z" : "x";
		const cx = (box.min.x + box.max.x) / 2, cz = (box.min.z + box.max.z) / 2;
		for (const fraction of [
			.2,
			.5,
			.8
		]) {
			const x = transverse ? cx : box.min.x + (box.max.x - box.min.x) * fraction;
			const z = transverse ? box.min.z + (box.max.z - box.min.z) * fraction : cz;
			const hit = new THREE.Raycaster(new THREE.Vector3(x, box.max.y + .01, z), new THREE.Vector3(0, 1, 0), 0, requiredHeight - .01).intersectObjects(meshes, false).find((h) => h.object !== tread);
			if (hit) findings.push({
				kind: "stair-headroom",
				floorIdx: tread.userData.floorIdx,
				tread: index,
				clearance: hit.distance + .01,
				obstacle: hit.object.userData.label || hit.object.userData.kind,
				obstacleId: hit.object.uuid,
				at: [
					x,
					box.max.y,
					z
				]
			});
		}
		const width = box.max[across] - box.min[across];
		if (width < .6) findings.push({
			kind: "stair-width",
			floorIdx: tread.userData.floorIdx,
			tread: index,
			width
		});
		const body = new THREE.Box3(new THREE.Vector3(transverse ? box.min.x : cx - .3, box.max.y + .025, transverse ? cz - .3 : box.min.z), new THREE.Vector3(transverse ? box.max.x : cx + .3, box.max.y + requiredHeight, transverse ? cz + .3 : box.max.z));
		for (const rec of records) {
			const d = rec.mesh.userData;
			if (d.floorIdx === tread.userData.floorIdx && d.stairRun === tread.userData.stairRun && ["Trittstufe", "Setzstufe"].includes(d.label)) continue;
			if (!body.intersectsBox(rec.box)) continue;
			if (!rec.triangles) {
				const g = rec.mesh.geometry, p = g.attributes.position, idx = g.index;
				rec.triangles = [];
				if (p) for (let i = 0, n = idx ? idx.count : p.count; i + 2 < n; i += 3) {
					const tri = new THREE.Triangle();
					[
						tri.a,
						tri.b,
						tri.c
					].forEach((v, j) => v.fromBufferAttribute(p, idx ? idx.getX(i + j) : i + j).applyMatrix4(rec.mesh.matrixWorld));
					rec.triangles.push(tri);
				}
			}
			if (rec.triangles.some((tri) => body.intersectsTriangle(tri)) || pointInsideClosedMesh(rec.mesh, body.getCenter(new THREE.Vector3()))) findings.push({
				kind: "stair-body",
				floorIdx: tread.userData.floorIdx,
				tread: index,
				obstacle: d.label || d.kind,
				obstacleId: rec.mesh.uuid,
				at: [
					cx,
					box.max.y,
					cz
				]
			});
		}
	}
	const flightCounts = {};
	for (const tread of treads) {
		const key = tread.userData.floorIdx;
		flightCounts[key] = (flightCounts[key] || 0) + 1;
	}
	return {
		requiredHeight,
		requiredWidth: .6,
		treadCount: treads.length,
		flightCounts,
		findings
	};
}

//#endregion
export { auditEmittedSteps, auditStairHeadroom };