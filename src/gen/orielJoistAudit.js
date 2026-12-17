import { intersectConvex } from "./perimeterFill.js";
import { orientedTriangleSignature as signature, verifiedMachinedStock } from "./verifiedMachining.js";
import { pointInsideClosedMesh } from "./solidProbe.js";
import { spatialContainsConvexProbe, spatialOverlapVolume, spatialRecipeFromMesh, spatialStock } from "./spatialStock.js";
import { actualTriangleFaceContacts, auditActualLogicalOwnerIntersections, splitExactF32TriangleComponents } from "./actualTriangleShell.js";
import { prepareFloorCoverage } from "./floorCoverage.js";
import { roofPlaneHeight } from "./orielRoof.js";
import { auditConstructedTurretRim } from "./turretRimAudit.js";
import { qualifyCurrentTurretSillRimFit } from "./turretRimJoinery.js";
import { fingerprintOrielWallClosure, measureOrielBattenSeatArea, planOrielWallClosure, signatureOrielWallClosurePlan } from "./orielRoofAssembly.js";
import { auditCurrentTurretCarrierSeat } from "./turretJoinery.js";
import { Box3, BoxGeometry, Float32BufferAttribute, Matrix4, Mesh, Raycaster, Triangle, Vector3 } from "three";
import { OBB } from "three/addons/math/OBB.js";

//#region ../src/gen/orielJoistAudit.js
function auditOrielRoofJunction(group) {
	group.updateMatrixWorld(true);
	const closures = [];
	group.traverse((m) => {
		if (m.isMesh && (m.name === "oriel-wall-closure" || m.userData.orielWallClosurePlan?.schema === "oriel-wall-closure-plan-v1" || m.userData.kind === "dachanschluss" && m.userData.label === "Erker-Dach-Wandabschluss")) closures.push(m);
	});
	const groupPlan = group.userData?.orielWallClosurePlan;
	if (closures.length || groupPlan) {
		const closure = closures[0];
		let currentPlan = null, currentPlanError = null;
		if (closure) try {
			currentPlan = planOrielWallClosure(group);
		} catch (error) {
			currentPlanError = String(error?.message ?? error);
		}
		const plan = closure?.orielWallClosurePlan ?? currentPlan, report = closure ? auditOrielWallClosure(group, plan, closure, {
			currentPlan,
			currentPlanError
		}) : {
			findings: [{ kind: "oriel-wall-closure-missing" }],
			wallTriangles: 0,
			roofSeamTriangles: 0
		};
		if (closures.length > 1) report.findings.push({
			kind: "oriel-wall-closure-duplicate",
			count: closures.length
		});
		return {
			...report,
			checked: report.wallTriangles + report.roofSeamTriangles,
			contacts: [],
			mode: "actual-wall-closure",
			limitations: "Checks every actual roof seam triangle, every new closure interface triangle, the current cutter census, closed manifold topology and shifted-wall/closure negatives. Drainage, rain-tightness and fastening remain unverified."
		};
	}
	const roofs = [], walls = [], findings = [], contacts = [];
	const wallKinds = /* @__PURE__ */ new Set([
		"gefach",
		"staender",
		"raehm",
		"schwelle",
		"saumschwelle",
		"riegel",
		"bruestungsriegel",
		"sturzriegel",
		"sockel",
		"fuellholz"
	]);
	group.traverse((m) => {
		if (!m.isMesh) return;
		const d = m.userData;
		if (d.orielRoofPlan) roofs.push(m);
		const facade = d.wallId === "front" && (wallKinds.has(d.kind) || d.pane);
		const floorBand = d.joist || ["stichbalken", "gratstichbalken"].includes(d.kind);
		if (!d.oriel && !d.annexRoof && !d.turret && !d.dormer && (facade || floorBand)) walls.push(m);
	});
	for (const roof of roofs) for (const [faceIndex, face] of roof.userData.orielRoofPlan.faces.entries()) {
		const x0 = Math.min(...face.map((p) => p[0])), x1 = Math.max(...face.map((p) => p[0]));
		const count = Math.max(1, Math.ceil((x1 - x0) / .05));
		for (let i = 0; i < count; i++) {
			const x = x0 + (x1 - x0) * (i + .5) / count, zs = [];
			for (let j = 0; j < face.length; j++) {
				const a = face[j], b = face[(j + 1) % face.length];
				if (Math.abs(b[0] - a[0]) < 1e-9) continue;
				const s = (x - a[0]) / (b[0] - a[0]);
				if (s >= 0 && s <= 1) zs.push(a[2] + s * (b[2] - a[2]));
			}
			if (zs.length < 2) continue;
			const z0 = Math.min(...zs), z1 = Math.max(...zs);
			if (z0 > roof.userData.orielRoofPlan.R0[1] + 1e-7) continue;
			const start = new Vector3(x, roofPlaneHeight(face, x, z1), z1).applyMatrix4(roof.matrixWorld);
			const end = new Vector3(x, roofPlaneHeight(face, x, z0), z0).applyMatrix4(roof.matrixWorld);
			const direction = end.clone().sub(start), length = direction.length();
			if (length < 1e-6) continue;
			let hit = new Raycaster(start, direction.normalize(), 0, length + .002).intersectObjects(walls, false)[0];
			if (!hit) {
				const enclosing = walls.find((m) => pointInsideClosedMesh(m, end));
				if (enclosing) hit = {
					object: enclosing,
					point: end,
					embedded: true
				};
			}
			const sample = {
				floorIdx: roof.userData.floorIdx,
				face: faceIndex,
				at: end.toArray()
			};
			if (!hit) findings.push({
				...sample,
				kind: "oriel-roof-wall-gap"
			});
			else if (hit.object.userData.pane) findings.push({
				...sample,
				kind: "oriel-roof-meets-glazing",
				at: hit.point.toArray()
			});
			else contacts.push({
				...sample,
				at: hit.point.toArray(),
				embedded: !!hit.embedded,
				wallKind: hit.object.userData.kind,
				wallFloor: hit.object.userData.floorIdx
			});
		}
	}
	return {
		findings,
		contacts,
		checked: findings.length + contacts.length,
		limitations: "Roof-plane sections at <=5 cm X spacing; detects missing wall intersection or glazing, not rain-tightness, flashing continuity or whole-roof collision freedom."
	};
}
function auditOrielWallClosure(group, plan, actual = group.getObjectByName("oriel-wall-closure"), { currentPlan: currentPlanInput = null, currentPlanError = null } = {}) {
	group.updateMatrixWorld(true);
	const findings = [];
	if (!actual) return {
		findings: [{ kind: "oriel-wall-closure-missing" }],
		wallTriangles: 0,
		roofSeamTriangles: 0
	};
	if (!plan?.before || !Array.isArray(plan.cutters)) return {
		findings: [{ kind: "oriel-wall-closure-plan-missing" }],
		wallTriangles: 0,
		roofSeamTriangles: 0
	};
	const binding = actual.userData.orielWallClosurePlan, groupBinding = group.userData?.orielWallClosurePlan;
	if (plan.schema !== "oriel-wall-closure-plan-v1" || !plan.signature || !plan.actualSignature || signatureOrielWallClosurePlan(plan) !== plan.signature) findings.push({
		kind: "oriel-wall-closure-plan-stale",
		reason: "invalid-or-mutated-plan"
	});
	const privatePlan = actual.orielWallClosurePlan, privatePlanMismatch = privatePlan !== void 0 && privatePlan !== plan;
	if (!binding || !groupBinding || binding.schema !== plan.schema || groupBinding.schema !== plan.schema || binding.signature !== plan.signature || groupBinding.signature !== plan.signature || binding.actualSignature !== plan.actualSignature || groupBinding.actualSignature !== plan.actualSignature || binding.closureUuid !== actual.uuid || groupBinding.closureUuid !== actual.uuid || privatePlanMismatch) findings.push({ kind: "oriel-wall-closure-plan-binding-missing-or-stale" });
	let currentPlan = currentPlanInput;
	if (!currentPlan && currentPlanError) findings.push({
		kind: "oriel-wall-closure-current-census-failed",
		issue: currentPlanError
	});
	else if (!currentPlan) try {
		currentPlan = planOrielWallClosure(group);
	} catch (error) {
		findings.push({
			kind: "oriel-wall-closure-current-census-failed",
			issue: String(error?.message ?? error)
		});
	}
	const cutterCensusMatch = !!currentPlan && currentPlan.signature === plan.signature && currentPlan.signature === binding?.signature && currentPlan.cutters.length === plan.cutters.length && currentPlan.cutters.every((id, index) => id === plan.cutters[index]);
	if (currentPlan?.collisions.length) findings.push({
		kind: "oriel-wall-closure-current-collision",
		collisions: currentPlan.collisions
	});
	if (currentPlan && !cutterCensusMatch) findings.push({
		kind: "oriel-wall-closure-cutter-census-stale",
		planned: plan.cutters,
		current: currentPlan.cutters
	});
	let actualSignature = null;
	try {
		actual.updateWorldMatrix(true, false);
		const world = actual.geometry.clone().applyMatrix4(actual.matrixWorld);
		actualSignature = fingerprintOrielWallClosure(signature(world));
		world.dispose();
	} catch (error) {
		findings.push({
			kind: "oriel-wall-closure-actual-signature-failed",
			issue: String(error?.message ?? error)
		});
	}
	const actualMatchesPlan = !!currentPlan && actualSignature === currentPlan.actualSignature && actualSignature === plan.actualSignature && actualSignature === binding?.actualSignature;
	if (!actualMatchesPlan) findings.push({
		kind: "oriel-wall-closure-geometry-stale",
		planned: plan.actualSignature,
		current: currentPlan?.actualSignature ?? null,
		actual: actualSignature
	});
	let closureShiftNegativeDetected = false;
	try {
		const shifted = actual.geometry.clone().applyMatrix4(actual.matrixWorld).translate(0, 0, .005);
		closureShiftNegativeDetected = !!currentPlan && fingerprintOrielWallClosure(signature(shifted)) !== currentPlan.actualSignature;
		shifted.dispose();
	} catch (error) {
		findings.push({
			kind: "oriel-wall-closure-shift-negative-failed",
			issue: String(error?.message ?? error)
		});
	}
	if (!closureShiftNegativeDetected) findings.push({ kind: "oriel-wall-closure-shift-negative-missed" });
	const receivers = [...plan.cutters, ...plan.rearSeal ? [plan.rearSeal.id] : []];
	const missingCutters = receivers.filter((id) => !group.getObjectByName(id));
	const walls = receivers.map((id) => group.getObjectByName(id)).filter(Boolean);
	if (missingCutters.length) findings.push({
		kind: "oriel-wall-closure-cutter-missing",
		ids: missingCutters
	});
	const triangles = (mesh) => {
		const p = mesh.geometry.attributes.position, ix = mesh.geometry.index, out = [];
		for (let i = 0; i < (ix?.count ?? p.count); i += 3) {
			const t = new Triangle(...[
				0,
				1,
				2
			].map((k) => new Vector3().fromBufferAttribute(p, ix ? ix.getX(i + k) : i + k).applyMatrix4(mesh.matrixWorld)));
			if (t.getArea() > 1e-10) out.push(t);
		}
		return out;
	};
	const coverage = (triangle, receivers, receiverTriangles) => {
		const normal = triangle.getNormal(new Vector3()), candidate = receiverTriangles.filter(({ triangle: other }) => {
			const n = other.getNormal(new Vector3());
			return n.dot(normal) < -.999 && [
				triangle.a,
				triangle.b,
				triangle.c
			].every((v) => Math.abs(n.dot(v.clone().sub(other.a))) <= 2e-6);
		}).sort((a, b) => b.triangle.getArea() - a.triangle.getArea())[0];
		if (!candidate) return {
			covered: false,
			expectedAreaM2: triangle.getArea(),
			actualAreaM2: 0,
			uncoveredAreaM2: triangle.getArea(),
			coplanarReceiverTriangles: 0
		};
		const n = candidate.triangle.getNormal(new Vector3()).negate(), axis = Math.abs(n.y) < .9 ? new Vector3(0, 1, 0) : new Vector3(1, 0, 0), x = new Vector3().crossVectors(n, axis).normalize(), z = new Vector3().crossVectors(x, n), matrix = new Matrix4().makeBasis(x, n, z).invert(), points = [
			triangle.a,
			triangle.b,
			triangle.c
		].map((v) => v.clone().applyMatrix4(matrix)), copies = receivers.map((m) => new Mesh(m.geometry.clone().applyMatrix4(m.matrixWorld).applyMatrix4(matrix))), plane = candidate.triangle.a.clone().applyMatrix4(matrix).y;
		try {
			return {
				...prepareFloorCoverage(copies, plane, {
					heightTolerance: 2e-6,
					normalDirection: -1
				})({ outline: points.map((v) => [v.x, v.z]) }),
				coplanarReceiverTriangles: 1,
				referenceId: candidate.mesh.name
			};
		} finally {
			copies.forEach((m) => m.geometry.dispose());
		}
	};
	const sourceResult = spatialStock(plan.before), source = new Mesh(sourceResult.geometry), sourceFacesLocal = triangles(source), externalLocal = sourceFacesLocal.filter((t) => ![
		t.a,
		t.b,
		t.c
	].every((v) => Math.abs(v.z - plan.rearZ) < 2e-6)), worldTriangle = (t) => new Triangle(...[
		t.a,
		t.b,
		t.c
	].map((v) => v.clone().applyMatrix4(group.matrixWorld))), external = externalLocal.map(worldTriangle), sourceFaces = sourceFacesLocal.map(worldTriangle), wallTriangles = walls.flatMap((mesh) => triangles(mesh).map((triangle) => ({
		mesh,
		triangle
	}))), actualTriangles = triangles(actual);
	const onOriginal = (triangle) => external.some((t) => {
		const n = t.getNormal(new Vector3());
		return n.dot(triangle.getNormal(new Vector3())) > .99999 && [
			triangle.a,
			triangle.b,
			triangle.c
		].every((v) => Math.abs(n.dot(v.clone().sub(t.a))) < 2e-6);
	});
	const interfaceTriangles = [];
	const nearestSourceFace = (triangle) => sourceFaces.map((candidate) => {
		const n = candidate.getNormal(new Vector3());
		return {
			normalDot: n.dot(triangle.getNormal(new Vector3())),
			maxPlaneDistanceM: Math.max(...[
				triangle.a,
				triangle.b,
				triangle.c
			].map((v) => Math.abs(n.dot(v.clone().sub(candidate.a)))))
		};
	}).filter((result) => result.normalDot > .99).sort((a, b) => a.maxPlaneDistanceM - b.maxPlaneDistanceM)[0] ?? null;
	for (const triangle of actualTriangles) {
		if (onOriginal(triangle)) continue;
		interfaceTriangles.push(triangle);
		const result = coverage(triangle, walls, wallTriangles);
		if (!result.covered) findings.push({
			kind: "oriel-wall-closure-interface-gap",
			vertices: [
				triangle.a.toArray(),
				triangle.b.toArray(),
				triangle.c.toArray()
			],
			areaM2: triangle.getArea(),
			nearestSourceFace: nearestSourceFace(triangle),
			coverage: result
		});
	}
	const shiftedWalls = walls.map((mesh) => new Mesh(mesh.geometry.clone().applyMatrix4(mesh.matrixWorld).translate(0, 0, -.005)));
	let wallShiftNegativeDetected = false;
	try {
		const shiftedWallTriangles = shiftedWalls.flatMap((mesh) => triangles(mesh).map((triangle) => ({
			mesh,
			triangle
		})));
		wallShiftNegativeDetected = interfaceTriangles.some((triangle) => !coverage(triangle, shiftedWalls, shiftedWallTriangles).covered);
	} finally {
		shiftedWalls.forEach((m) => m.geometry.dispose());
	}
	if (!wallShiftNegativeDetected) findings.push({ kind: "oriel-wall-closure-wall-shift-negative-missed" });
	const roof = [];
	group.traverse((mesh) => {
		if (mesh.isMesh && mesh.userData.annexRoof && mesh.userData.kind === "ziegel" && mesh.userData.orielRoofPlan) roof.push(mesh);
	});
	const roofCover = roof.length === 1 ? roof[0] : null, seamTriangles = [];
	if (roofCover && Number.isFinite(plan.wallZ)) {
		const p = roofCover.geometry.attributes.position, ix = roofCover.geometry.index;
		for (let i = 0; i < (ix?.count ?? p.count); i += 3) {
			const local = [
				0,
				1,
				2
			].map((k) => new Vector3().fromBufferAttribute(p, ix ? ix.getX(i + k) : i + k));
			if (local.every((v) => Math.abs(v.z - plan.wallZ) < 2e-6)) seamTriangles.push(new Triangle(...local.map((v) => v.applyMatrix4(roofCover.matrixWorld))));
		}
	}
	if (!roofCover || !seamTriangles.length) findings.push({ kind: "oriel-wall-closure-roof-seam-missing" });
	const combinedReceivers = [actual, ...walls], combinedTriangles = combinedReceivers.flatMap((mesh) => triangles(mesh).map((triangle) => ({
		mesh,
		triangle
	}))), wallOnlyTriangles = wallTriangles;
	const seamCoverage = seamTriangles.map((triangle) => coverage(triangle, combinedReceivers, combinedTriangles)), missingClosureDetected = seamTriangles.some((triangle) => !coverage(triangle, walls, wallOnlyTriangles).covered);
	seamCoverage.forEach((result, index) => {
		if (!result.covered) findings.push({
			kind: "oriel-wall-closure-roof-seam-gap",
			index,
			coverage: result
		});
	});
	if (!missingClosureDetected) findings.push({ kind: "oriel-wall-closure-missing-closure-negative" });
	const topology = spatialRecipeFromMesh(actual).polyhedron, triangleCount = topology.triangles.length / 3, parent = Array.from({ length: triangleCount }, (_, i) => i), edges = /* @__PURE__ */ new Map(), root = (i) => {
		while (parent[i] !== i) {
			parent[i] = parent[parent[i]];
			i = parent[i];
		}
		return i;
	};
	for (let t = 0; t < triangleCount; t++) for (let k = 0; k < 3; k++) {
		const a = topology.triangles[t * 3 + k], b = topology.triangles[t * 3 + (k + 1) % 3], key = a < b ? `${a},${b}` : `${b},${a}`, edge = edges.get(key);
		if (edge) {
			edge.count++;
			edge.direction += a < b ? 1 : -1;
			if (edge.faces.length < 8) edge.faces.push(t);
			parent[root(t)] = root(edge.firstFace);
		} else edges.set(key, {
			count: 1,
			direction: a < b ? 1 : -1,
			firstFace: t,
			faces: [t],
			vertices: [a, b]
		});
	}
	const edgeRows = [...edges.values()], boundaryEdgeCount = edgeRows.filter((edge) => edge.count === 1).length, nonManifoldEdgeCount = edgeRows.filter((edge) => edge.count > 2).length, edgeOrientationMismatchCount = edgeRows.filter((edge) => edge.count === 2 && edge.direction !== 0).length, closedSurface = edgeRows.length > 0 && boundaryEdgeCount === 0 && nonManifoldEdgeCount === 0 && edgeRows.every((edge) => edge.count === 2) && edgeOrientationMismatchCount === 0;
	const componentCount = new Set(parent.map((_, i) => root(i))).size, volumeM3 = spatialOverlapVolume(actual, actual);
	if (componentCount !== 1) findings.push({
		kind: "oriel-wall-closure-disconnected",
		componentCount
	});
	if (!closedSurface) findings.push({
		kind: "oriel-wall-closure-nonmanifold",
		boundaryEdgeCount,
		nonManifoldEdgeCount,
		edgeOrientationMismatchCount,
		nonManifoldEdges: edgeRows.filter((edge) => edge.count > 2).slice(0, 8).map((edge) => ({
			count: edge.count,
			faces: edge.faces,
			vertices: edge.vertices.map((index) => topology.vertices.slice(index * 3, index * 3 + 3))
		}))
	});
	if (!(volumeM3 > 0)) findings.push({
		kind: "oriel-wall-closure-invalid-solid",
		volumeM3
	});
	source.geometry.dispose();
	return {
		findings,
		componentCount,
		closedSurface,
		boundaryEdgeCount,
		nonManifoldEdgeCount,
		edgeOrientationMismatchCount,
		volumeM3,
		cutters: plan.cutters,
		currentCutterIds: currentPlan?.cutters ?? [],
		cutterCensusMatch,
		actualMatchesPlan,
		closureShiftNegativeDetected,
		wallTriangles: interfaceTriangles.length,
		wallShiftNegativeDetected,
		roofSeamTriangles: seamTriangles.length,
		missingClosureDetected,
		seamUncovered: seamCoverage.filter((r) => !r.covered).length,
		limitations: "Checks current actual sources, complete roof seam and closure-to-wall interface, manifold topology and 5-mm negative shifts. Drainage, rain-tightness, fastening and structural capacity remain unverified."
	};
}
function auditOrielBattenBearings(group) {
	group.updateMatrixWorld(true);
	const battens = [], rafters = [], findings = [], contacts = [];
	const fixings = group.userData.orielHipBattenFixingPlan?.parts ?? [];
	group.traverse((m) => {
		if (!m.isMesh) return;
		if (m.userData.label === "Erker-Dachlatte") battens.push(m);
		if (m.userData.annexRoof && m.userData.kind === "sparren") rafters.push(m);
	});
	for (const batten of battens) {
		const d = batten.userData;
		if (!d.battenNormal) {
			findings.push({
				kind: "batten-normal-missing",
				floorIdx: d.floorIdx
			});
			continue;
		}
		const n = new Vector3(...d.battenNormal).transformDirection(batten.matrixWorld);
		let across = new Vector3(0, 1, 0).addScaledVector(n, -n.y);
		if (across.lengthSq() < 1e-8) across = new Vector3(0, 0, 1);
		else across.normalize();
		const along = n.clone().cross(across).normalize(), p = batten.geometry.attributes.position;
		let bottom = Infinity, a0 = Infinity, a1 = -Infinity, c0 = Infinity, c1 = -Infinity;
		for (let i = 0; i < p.count; i++) {
			const v = new Vector3().fromBufferAttribute(p, i).applyMatrix4(batten.matrixWorld);
			bottom = Math.min(bottom, n.dot(v));
			a0 = Math.min(a0, along.dot(v));
			a1 = Math.max(a1, along.dot(v));
			c0 = Math.min(c0, across.dot(v));
			c1 = Math.max(c1, across.dot(v));
		}
		const supports = /* @__PURE__ */ new Set(), eligible = rafters.filter((m) => m.userData.floorIdx === d.floorIdx);
		const count = Math.max(2, Math.ceil((a1 - a0) / .02)), step = (a1 - a0) / count, tracks = [];
		for (const fraction of [
			.2,
			.5,
			.8
		]) {
			const samples = [];
			for (let i = 0; i < count; i++) {
				const origin = along.clone().multiplyScalar(a0 + step * (i + .5)).addScaledVector(across, c0 + (c1 - c0) * fraction).addScaledVector(n, bottom + .001);
				if (!pointInsideClosedMesh(batten, origin)) continue;
				const hits = new Raycaster(origin, n.clone().negate(), 0, .004).intersectObjects(eligible, false);
				for (const hit of hits) supports.add(hit.object.uuid);
				samples.push(hits.length > 0);
			}
			const first = samples.indexOf(true), last = samples.lastIndexOf(true);
			let run = 0, maxGap = 0;
			for (let i = first + 1; first >= 0 && i < last; i++) {
				run = samples[i] ? 0 : run + 1;
				maxGap = Math.max(maxGap, run);
			}
			tracks.push({
				fraction,
				sampledLength: samples.length * step,
				bearingLength: samples.filter(Boolean).length * step,
				freeStart: (first < 0 ? samples.length : first) * step,
				freeEnd: (last < 0 ? samples.length : samples.length - 1 - last) * step,
				maxInternalGap: maxGap * step,
				resolution: step
			});
		}
		const fixing = fixings.find((row) => row.batten === batten.name && row.insertionPassed);
		if (fixing) {
			const rafter = eligible.find((mesh) => mesh.name === fixing.rafter);
			const areaM2 = rafter ? measureOrielBattenSeatArea(batten, rafter, n) : 0;
			if (areaM2 > 0 && areaM2 >= fixing.minimumBearingAreaM2) supports.add(rafter.uuid);
			else findings.push({
				kind: "batten-machined-bearing-insufficient",
				floorIdx: d.floorIdx,
				face: d.battenFace,
				battenId: batten.uuid,
				areaM2
			});
		}
		contacts.push({
			battenId: batten.uuid,
			face: d.battenFace,
			floorIdx: d.floorIdx,
			supportIds: [...supports],
			tracks
		});
		if (!supports.size) findings.push({
			kind: "batten-no-rafter-contact",
			floorIdx: d.floorIdx,
			face: d.battenFace,
			battenId: batten.uuid
		});
	}
	const singleSupport = contacts.filter((c) => c.supportIds.length === 1);
	return {
		findings,
		contacts,
		singleSupport,
		fullyBearingSingle: singleSupport.filter((c) => c.tracks.every((t) => t.sampledLength > 0 && t.bearingLength === t.sampledLength)),
		checked: battens.length,
		limitations: "Three width tracks, <=2-cm longitudinal sampling, 3-mm contact range; lengths are sampled estimates, not bearing areas or fastening/cantilever certification."
	};
}
function actualHorizontalPrism(mesh) {
	const p = mesh.geometry.attributes.position, points = [];
	let bottom = Infinity, top = -Infinity;
	for (let i = 0; i < p.count; i++) {
		const v = new Vector3().fromBufferAttribute(p, i).applyMatrix4(mesh.matrixWorld);
		points.push(v);
		bottom = Math.min(bottom, v.y);
		top = Math.max(top, v.y);
	}
	if (top - bottom < .002 || points.some((v) => Math.min(Math.abs(v.y - bottom), Math.abs(v.y - top)) > 1e-5)) return null;
	const unique = [];
	for (const v of points) if (!unique.some((q) => Math.hypot(v.x - q[0], v.z - q[1]) < 1e-6)) unique.push([v.x, v.z]);
	unique.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
	const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
	const chain = (ps) => {
		const h = [];
		for (const v of ps) {
			while (h.length > 1 && cross(h.at(-2), h.at(-1), v) < 1e-9) h.pop();
			h.push(v);
		}
		return h;
	};
	const low = chain(unique), high = chain([...unique].reverse()), outline = [...low.slice(0, -1), ...high.slice(0, -1)];
	if (outline.length < 3) return null;
	if (unique.some((q) => !outline.some((a, i) => Math.abs(cross(a, outline[(i + 1) % outline.length], q)) < 1e-6))) return null;
	const center = new Vector3(outline.reduce((s, p) => s + p[0], 0) / outline.length, (bottom + top) / 2, outline.reduce((s, p) => s + p[1], 0) / outline.length);
	if (!pointInsideClosedMesh(mesh, center)) return null;
	return {
		outline,
		bottom,
		top
	};
}
function prismsOverlap(a, b) {
	if (Math.min(a.top, b.top) - Math.max(a.bottom, b.bottom) <= .002) return false;
	for (const poly of [a.outline, b.outline]) for (let i = 0; i < poly.length; i++) {
		const p = poly[i], q = poly[(i + 1) % poly.length], len = Math.hypot(q[0] - p[0], q[1] - p[1]), nx = -(q[1] - p[1]) / len, nz = (q[0] - p[0]) / len;
		const pa = a.outline.map((v) => nx * v[0] + nz * v[1]), pb = b.outline.map((v) => nx * v[0] + nz * v[1]);
		if (Math.min(Math.max(...pa), Math.max(...pb)) - Math.max(Math.min(...pa), Math.min(...pb)) <= .002) return false;
	}
	return true;
}
function actualStockCells(mesh) {
	if (mesh.userData.machiningPlan) return verifiedMachinedStock(mesh).cells || null;
	const prism = actualHorizontalPrism(mesh);
	return prism ? [prism] : null;
}
const ORIEL_PRIMARY_SUPPORT_KINDS = /* @__PURE__ */ new Set([
	"raehm",
	"saumschwelle",
	"stichbalken",
	"gratstichbalken",
	"knagge",
	"wechsel",
	"deckenbalken",
	"kragbalken",
	"sockel",
	"schwelle",
	"staender",
	"riegel",
	"bruestungsriegel",
	"sturzriegel",
	"stuhlschwelle",
	"stuhlsaeule",
	"firstpfette",
	"sparren"
]);
const ORIEL_ACTUAL_CONTACT_AREA_M2 = 1e-8;
function actualMeshFingerprint(mesh) {
	const position = mesh.geometry?.attributes?.position, index = mesh.geometry?.index;
	if (!position || !(index?.count ?? position.count) || (index?.count ?? position.count) % 3) return null;
	const triSignatures = [];
	for (let i = 0; i < (index?.count ?? position.count); i += 3) {
		const keys = [];
		for (let k = 0; k < 3; k++) {
			const vi = index ? index.getX(i + k) : i + k;
			const point = new Vector3().fromBufferAttribute(position, vi).applyMatrix4(mesh.matrixWorld);
			if (!Number.isFinite(point.x + point.y + point.z)) return null;
			keys.push([
				point.x,
				point.y,
				point.z
			].map((v) => Math.round(v * 1e7)).join(","));
		}
		triSignatures.push([
			0,
			1,
			2
		].map((k) => [
			keys[k],
			keys[(k + 1) % 3],
			keys[(k + 2) % 3]
		].join("|")).sort()[0]);
	}
	triSignatures.sort();
	return fingerprintOrielWallClosure(triSignatures);
}
function worldTrianglesForSupport(mesh) {
	const position = mesh.geometry?.attributes?.position, index = mesh.geometry?.index, out = [];
	if (!position) return out;
	for (let i = 0; i < (index?.count ?? position.count); i += 3) {
		const triangle = new Triangle(...[
			0,
			1,
			2
		].map((k) => new Vector3().fromBufferAttribute(position, index ? index.getX(i + k) : i + k).applyMatrix4(mesh.matrixWorld)));
		if (!(triangle.getArea() > 1e-12)) continue;
		const normal = triangle.getNormal(new Vector3()), box = new Box3().setFromPoints([
			triangle.a,
			triangle.b,
			triangle.c
		]);
		out.push({
			triangle,
			normal,
			box,
			plane: normal.dot(triangle.a)
		});
	}
	return out;
}
function convexPolygonArea(polygon) {
	let twice = 0;
	for (let i = 0; i < polygon.length; i++) {
		const a = polygon[i], b = polygon[(i + 1) % polygon.length];
		twice += a[0] * b[1] - b[0] * a[1];
	}
	return twice / 2;
}
function actualCoplanarContact(targetTriangles, receiverTriangles, { planeTolerance = 2e-6, normalDot = -.999999 } = {}) {
	const patches = [];
	for (const source of targetTriangles) for (const receiver of receiverTriangles) {
		if (source.normal.dot(receiver.normal) > normalDot || !source.box.clone().expandByScalar(planeTolerance).intersectsBox(receiver.box)) continue;
		if (Math.max(...[
			source.triangle.a,
			source.triangle.b,
			source.triangle.c
		].map((v) => Math.abs(receiver.normal.dot(v) - receiver.plane))) > planeTolerance) continue;
		if (Math.max(...[
			receiver.triangle.a,
			receiver.triangle.b,
			receiver.triangle.c
		].map((v) => Math.abs(source.normal.dot(v) - source.plane))) > planeTolerance) continue;
		const origin = source.triangle.a.clone(), axis = new Vector3(1, 0, 0);
		if (Math.abs(source.normal.dot(axis)) > .9) axis.set(0, 1, 0);
		const u = axis.addScaledVector(source.normal, -axis.dot(source.normal)).normalize(), v = new Vector3().crossVectors(source.normal, u);
		const project = (point) => {
			const delta = point.clone().sub(origin);
			return [delta.dot(u), delta.dot(v)];
		};
		const ccw = (polygon) => convexPolygonArea(polygon) < 0 ? polygon.reverse() : polygon;
		const sourcePolygon = ccw([
			source.triangle.a,
			source.triangle.b,
			source.triangle.c
		].map(project));
		const receiverPolygon = ccw([
			receiver.triangle.a,
			receiver.triangle.b,
			receiver.triangle.c
		].map(project));
		const overlap = intersectConvex(sourcePolygon, receiverPolygon), area = overlap.length ? Math.abs(convexPolygonArea(overlap)) : 0;
		if (area > ORIEL_ACTUAL_CONTACT_AREA_M2) {
			const centroid = overlap.reduce((sum, p) => sum.add(new Vector3().addScaledVector(u, p[0]).addScaledVector(v, p[1])), new Vector3()).multiplyScalar(1 / overlap.length).add(origin);
			const normalSeparationM = source.normal.dot(receiver.triangle.a) - source.plane;
			patches.push({
				area,
				centroid,
				normal: source.normal.clone(),
				normalSeparationM
			});
		}
	}
	return patches;
}
function auditOrielActualSupportGraph(group, { gapCensusM = .0051, contactToleranceM = 2e-6, collisionVolumeToleranceM3 = 1e-9, materialProbeDepthM = .002 } = {}) {
	group.updateMatrixWorld(true);
	const meshes = [];
	group.traverse((m) => {
		if (m.isMesh) meshes.push(m);
	});
	if (!(group.userData?.orielWallClosurePlan?.schema === "oriel-wall-closure-plan-v1" || meshes.some((m) => m.userData?.orielWallClosurePlan?.schema === "oriel-wall-closure-plan-v1" || m.name === "oriel-wall-closure"))) return {
		applicable: false,
		findings: [],
		actualSupportGraph: {
			nodes: [],
			edges: [],
			sourceCensus: [],
			sourceCensusCount: 0,
			candidatePairCount: 0
		},
		actualContacts: [],
		neighborCensus: [],
		residualCollisions: [],
		nearbySupportGaps: [],
		limits: { reason: "Final Oriel roof chair/closure is not present; incomplete frame-stage geometry is not treated as a completed support audit." }
	};
	const chairSoles = meshes.filter((m) => m.userData?.annexRoof && m.userData?.kind === "stuhlschwelle");
	const floorJoists = meshes.filter((m) => m.userData?.oriel && m.userData?.kind === "deckenbalken" && m.userData?.label === "Erkerdecke");
	const sideRails = meshes.filter((m) => m.userData?.oriel && m.userData?.kind === "raehm" && m.userData?.label === "Erker" && Array.isArray(m.userData?.a) && Array.isArray(m.userData?.b) && Math.abs(m.userData.a[2] - m.userData.b[2]) > .01);
	const expectedNodes = [
		...chairSoles,
		...floorJoists,
		...sideRails
	];
	const findings = [], actualContacts = [], residualCollisions = [], nearbySupportGaps = [], unresolvedCollisionPairs = [];
	if (chairSoles.length !== 1) findings.push({
		kind: "oriel-support-chair-sole-count",
		expected: 1,
		actual: chairSoles.length
	});
	if (floorJoists.length === 0) findings.push({ kind: "oriel-support-floor-joists-missing" });
	if (sideRails.length !== 2) findings.push({
		kind: "oriel-support-side-rails-count",
		expected: 2,
		actual: sideRails.length
	});
	if (!expectedNodes.length) return {
		applicable: true,
		findings: [...findings, { kind: "oriel-support-target-census-empty" }],
		actualSupportGraph: {
			nodes: [],
			edges: [],
			sourceCensus: [],
			sourceCensusCount: 0,
			candidatePairCount: 0
		},
		actualContacts: [],
		neighborCensus: [],
		residualCollisions: [],
		nearbySupportGaps: [],
		limits: { reason: "Final roof is present but no expected chair/deck/side-rail owner was found." }
	};
	const boxByMesh = /* @__PURE__ */ new Map(), trianglesByMesh = /* @__PURE__ */ new Map(), fingerprintsByMesh = /* @__PURE__ */ new Map();
	const boxOf = (mesh) => {
		if (boxByMesh.has(mesh)) return boxByMesh.get(mesh);
		mesh.updateWorldMatrix(true, false);
		mesh.geometry.computeBoundingBox();
		const box = new Box3().setFromObject(mesh);
		boxByMesh.set(mesh, box);
		return box;
	};
	const trianglesOf = (mesh) => {
		if (!trianglesByMesh.has(mesh)) trianglesByMesh.set(mesh, worldTrianglesForSupport(mesh));
		return trianglesByMesh.get(mesh);
	};
	const fingerprintOf = (mesh) => {
		if (!fingerprintsByMesh.has(mesh)) fingerprintsByMesh.set(mesh, actualMeshFingerprint(mesh));
		return fingerprintsByMesh.get(mesh);
	};
	const probeGeometry = new BoxGeometry(2e-4, 2e-4, 2e-4), candidatePairs = /* @__PURE__ */ new Map();
	let broadphasePairCount = 0, collisionChecks = 0, contactTrianglePairsChecked = 0;
	const pairKey = (a, b) => [a.uuid, b.uuid].sort().join("|");
	const primary = (m) => ORIEL_PRIMARY_SUPPORT_KINDS.has(m.userData?.kind);
	const semantic = (m) => ({
		id: m.uuid,
		name: m.name,
		kind: m.userData?.kind ?? null,
		label: m.userData?.label ?? null,
		floorIdx: m.userData?.floorIdx ?? null,
		oriel: !!m.userData?.oriel,
		annexRoof: !!m.userData?.annexRoof,
		primary: primary(m)
	});
	for (const owner of expectedNodes) {
		const ownerBox = boxOf(owner), expanded = ownerBox.clone().expandByScalar(gapCensusM);
		const ownerTriangles = trianglesOf(owner);
		for (const other of meshes) {
			if (other === owner) continue;
			const otherBox = boxOf(other);
			if (!expanded.intersectsBox(otherBox)) continue;
			const key = pairKey(owner, other);
			if (candidatePairs.has(key)) continue;
			broadphasePairCount++;
			const contact = actualCoplanarContact(ownerTriangles, trianglesOf(other), { planeTolerance: contactToleranceM });
			contactTrianglePairsChecked += ownerTriangles.length * trianglesOf(other).length;
			const areaM2 = contact.reduce((sum, patch) => sum + patch.area, 0);
			const aabbGapM = new Vector3(Math.max(0, otherBox.min.x - ownerBox.max.x, ownerBox.min.x - otherBox.max.x), Math.max(0, otherBox.min.y - ownerBox.max.y, ownerBox.min.y - otherBox.max.y), Math.max(0, otherBox.min.z - ownerBox.max.z, ownerBox.min.z - otherBox.max.z)).length();
			candidatePairs.set(key, {
				owner,
				other,
				areaM2,
				contact,
				aabbGapM
			});
			if (areaM2 > ORIEL_ACTUAL_CONTACT_AREA_M2) {
				const largest = [...contact].sort((a, b) => b.area - a.area)[0], probe = new Mesh(probeGeometry);
				probe.position.copy(largest.centroid).addScaledVector(largest.normal, materialProbeDepthM);
				probe.updateMatrixWorld(true);
				let materialPresenceAt2mm = null, materialProbeIssue = null;
				try {
					materialPresenceAt2mm = spatialContainsConvexProbe(other, probe);
				} catch (error) {
					materialProbeIssue = String(error?.message ?? error);
				}
				const report = {
					owner: semantic(owner),
					neighbor: semantic(other),
					contactAreaM2: areaM2,
					contactPatchCount: contact.length,
					aabbGapLowerBoundM: aabbGapM,
					materialPresenceAt2mm,
					materialProbeDepthM,
					materialProbeIssue,
					probeMeaning: "Sampled material presence only; this does not establish a 40-mm residual-wood section, fastening, joint integrity or capacity."
				};
				actualContacts.push(report);
				if (materialPresenceAt2mm === false) findings.push({
					kind: "oriel-support-contact-material-missing",
					ownerId: owner.uuid,
					neighborId: other.uuid,
					contactAreaM2: areaM2,
					probeDepthM: materialProbeDepthM
				});
			} else if (aabbGapM <= gapCensusM && primary(other) && !other.userData?.oriel && !other.userData?.annexRoof) {
				const nearFaces = actualCoplanarContact(ownerTriangles, trianglesOf(other), { planeTolerance: gapCensusM }).filter((patch) => patch.normalSeparationM > contactToleranceM);
				if (nearFaces.length) nearbySupportGaps.push({
					owner: semantic(owner),
					neighbor: semantic(other),
					aabbGapLowerBoundM: aabbGapM,
					minFaceGapM: Math.min(...nearFaces.map((patch) => patch.normalSeparationM)),
					gapCensusM
				});
			}
			if (aabbGapM === 0) {
				collisionChecks++;
				try {
					const volumeM3 = spatialOverlapVolume(owner, other);
					if (volumeM3 > collisionVolumeToleranceM3) residualCollisions.push({
						owner: semantic(owner),
						neighbor: semantic(other),
						overlapVolumeM3: volumeM3,
						toleranceM3: collisionVolumeToleranceM3
					});
				} catch (error) {
					const issue = String(error?.message ?? error);
					unresolvedCollisionPairs.push({
						owner: semantic(owner),
						neighbor: semantic(other),
						issue
					});
					if (primary(owner) && primary(other)) findings.push({
						kind: "oriel-support-collision-unresolved",
						ownerId: owner.uuid,
						neighborId: other.uuid,
						issue
					});
				}
			}
		}
	}
	probeGeometry.dispose();
	for (const collision of residualCollisions) if (primary(meshes.find((m) => m.uuid === collision.owner.id)) && primary(meshes.find((m) => m.uuid === collision.neighbor.id))) findings.push({
		kind: "oriel-support-residual-structural-overlap",
		ownerId: collision.owner.id,
		neighborId: collision.neighbor.id,
		overlapVolumeM3: collision.overlapVolumeM3
	});
	const supportsFor = (owner, predicate) => actualContacts.filter((contact) => contact.owner.id === owner.uuid && predicate(contact.neighbor) && contact.materialPresenceAt2mm === true);
	const hostSupport = (m) => !m.oriel && !m.annexRoof && m.primary;
	let chairDeckBearingCount = 0, floorJoistHostBearingCount = 0, floorJoistFrameBearingCount = 0, sideRailHostBearingCount = 0;
	for (const sole of chairSoles) for (const joist of floorJoists) {
		const contact = actualContacts.find((c) => c.owner.id === sole.uuid && c.neighbor.id === joist.uuid) || actualContacts.find((c) => c.owner.id === joist.uuid && c.neighbor.id === sole.uuid);
		if (!contact || contact.contactAreaM2 <= ORIEL_ACTUAL_CONTACT_AREA_M2 || contact.materialPresenceAt2mm !== true) findings.push({
			kind: "oriel-support-chair-to-deck-contact-missing",
			chairId: sole.uuid,
			joistId: joist.uuid,
			contactAreaM2: contact?.contactAreaM2 ?? 0,
			materialPresenceAt2mm: contact?.materialPresenceAt2mm ?? false
		});
		else chairDeckBearingCount++;
	}
	for (const joist of floorJoists) {
		const host = supportsFor(joist, hostSupport), frame = supportsFor(joist, (m) => m.oriel && !m.annexRoof && m.primary);
		if (!host.length) findings.push({
			kind: "oriel-support-floor-joist-host-bearing-missing",
			joistId: joist.uuid,
			nearbyCandidates: nearbySupportGaps.filter((g) => g.owner.id === joist.uuid).map((g) => g.neighbor.id)
		});
		else floorJoistHostBearingCount++;
		if (!frame.length) findings.push({
			kind: "oriel-support-floor-joist-frame-bearing-missing",
			joistId: joist.uuid
		});
		else floorJoistFrameBearingCount++;
	}
	for (const rail of sideRails) if (!supportsFor(rail, hostSupport).length) findings.push({
		kind: "oriel-support-side-rail-host-bearing-missing",
		railId: rail.uuid,
		nearbyCandidates: nearbySupportGaps.filter((g) => g.owner.id === rail.uuid).map((g) => g.neighbor.id)
	});
	else sideRailHostBearingCount++;
	const census = [...candidatePairs.values()].flatMap(({ owner, other }) => [owner, other]);
	const sourceCensus = [...new Map(census.map((mesh) => [mesh.uuid, mesh])).values()].sort((a, b) => a.uuid.localeCompare(b.uuid)).map((mesh) => ({
		id: mesh.uuid,
		name: mesh.name,
		kind: mesh.userData?.kind ?? null,
		label: mesh.userData?.label ?? null,
		floorIdx: mesh.userData?.floorIdx ?? null,
		oriel: !!mesh.userData?.oriel,
		annexRoof: !!mesh.userData?.annexRoof,
		geometryFingerprint: fingerprintOf(mesh)
	}));
	const invalidSources = sourceCensus.filter((source) => !source.geometryFingerprint);
	if (invalidSources.length) findings.push({
		kind: "oriel-support-source-census-invalid",
		owners: invalidSources.map((source) => source.id)
	});
	const sourceFingerprint = fingerprintOrielWallClosure(sourceCensus);
	const graphNodes = /* @__PURE__ */ new Map();
	for (const source of sourceCensus) if (ORIEL_PRIMARY_SUPPORT_KINDS.has(source.kind)) graphNodes.set(source.id, {
		id: source.id,
		name: source.name,
		kind: source.kind,
		label: source.label,
		floorIdx: source.floorIdx,
		oriel: source.oriel,
		annexRoof: source.annexRoof
	});
	const graphEdges = actualContacts.filter((c) => c.owner.primary && c.neighbor.primary).map((c) => ({
		from: c.owner.id,
		to: c.neighbor.id,
		contactAreaM2: c.contactAreaM2,
		materialPresenceAt2mm: c.materialPresenceAt2mm,
		classification: c.owner.oriel === c.neighbor.oriel ? "same-assembly-geometric-contact" : "assembly-interface-geometric-contact"
	}));
	const neighborCensus = [...candidatePairs.values()].map(({ owner, other, areaM2, aabbGapM }) => ({
		owner: semantic(owner),
		neighbor: semantic(other),
		aabbGapLowerBoundM: aabbGapM,
		actualContactAreaM2: areaM2 > ORIEL_ACTUAL_CONTACT_AREA_M2 ? areaM2 : 0,
		geometryFingerprintOwner: fingerprintOf(owner),
		geometryFingerprintNeighbor: fingerprintOf(other)
	}));
	return {
		applicable: true,
		findings,
		checkedChairSoles: chairSoles.length,
		checkedFloorJoists: floorJoists.length,
		checkedSideRails: sideRails.length,
		actualSupportGraph: {
			nodes: [...graphNodes.values()],
			edges: graphEdges,
			sourceFingerprint,
			sourceCensus,
			sourceCensusCount: sourceCensus.length,
			candidatePairCount: broadphasePairCount,
			requiredLinks: {
				chairToEachFloorJoist: {
					required: chairSoles.length * floorJoists.length,
					verified: chairDeckBearingCount
				},
				floorJoistToHost: {
					required: floorJoists.length,
					verified: floorJoistHostBearingCount
				},
				floorJoistToOrielFrame: {
					required: floorJoists.length,
					verified: floorJoistFrameBearingCount
				},
				sideRailsToHost: {
					required: sideRails.length,
					verified: sideRailHostBearingCount
				}
			},
			checkedHostBearingLinks: floorJoistHostBearingCount + sideRailHostBearingCount
		},
		actualContacts,
		neighborCensus,
		residualCollisions,
		nearbySupportGaps,
		limits: {
			geometryOnly: true,
			sourceBoundToFreshActualWorldTriangleCensus: true,
			contactToleranceM,
			contactAreaThresholdM2: ORIEL_ACTUAL_CONTACT_AREA_M2,
			collisionVolumeToleranceM3,
			materialPresenceDepthM: materialProbeDepthM,
			materialProbeMeaning: "A 0.2-mm convex probe at 2 mm from a sampled contact confirms local material presence only. No 40-mm residual-wood claim.",
			unresolvedCollisionPairs,
			collisionChecks,
			candidatePairsChecked: broadphasePairCount,
			contactTrianglePairsChecked,
			unsupportedClaims: ["No structural capacity, member span, connection strength, fastening, residual wood section, construction tolerance, moisture or code compliance is proven.", "Every nearby mesh, including infill and glazing, is included in actualContacts and collision queries; semantic classes are used only to form the primary support graph."]
		}
	};
}
function auditTurretBraceSeats(group, { expectedCount = group.userData.turretBraceSeatCount ?? 0 } = {}) {
	const receivers = /* @__PURE__ */ new Map(), receiversByName = /* @__PURE__ */ new Map(), braces = [], contacts = [], findings = [];
	group.traverse((mesh) => {
		if (!mesh.isMesh) return;
		const { turretBraceSeatId, turretBraceSeat } = mesh.userData;
		if (turretBraceSeatId) {
			const list = receivers.get(turretBraceSeatId) ?? [];
			list.push(mesh);
			receivers.set(turretBraceSeatId, list);
		}
		const named = receiversByName.get(mesh.name) ?? [];
		named.push(mesh);
		receiversByName.set(mesh.name, named);
		if (turretBraceSeat) braces.push(mesh);
	});
	for (const brace of braces) for (const expected of brace.userData.turretBraceSeat.contacts) {
		const { receiverId, receiverName, end, normal } = expected, targets = (receiverName ? receiversByName.get(receiverName) : receivers.get(receiverId)) ?? [], key = receiverName ?? receiverId;
		const owner = targets[0]?.userData.turretRimOwnerId;
		const complete = owner && targets.every((mesh) => mesh.userData.turretRimOwnerId === owner && mesh.userData.turretRimPartCount === targets.length && Number.isInteger(mesh.userData.turretRimPartIndex) && mesh.userData.turretRimPartIndex >= 0 && mesh.userData.turretRimPartIndex < targets.length) && new Set(targets.map((mesh) => mesh.userData.turretRimPartIndex)).size === targets.length;
		if (receiverName ? targets.length !== 1 : owner ? !complete : targets.length !== 1) {
			findings.push({
				kind: "turret-brace-receiver-ambiguous",
				receiverId: key,
				end
			});
			continue;
		}
		const areaM2 = targets.flatMap((target) => actualTriangleFaceContacts(brace, target)).filter((p) => p.normal.reduce((sum, value, axis) => sum + value * normal[axis], 0) > .99).reduce((sum, p) => sum + p.areaM2, 0);
		contacts.push({
			receiverId: key,
			end,
			areaM2
		});
		if (!(areaM2 > 0) || Math.abs(areaM2 - expected.areaM2) > 1e-10) findings.push({
			kind: "turret-brace-seat-changed",
			receiverId: key,
			end,
			expectedM2: expected.areaM2,
			areaM2
		});
	}
	if (contacts.length !== expectedCount) findings.push({
		kind: "turret-brace-contact-count",
		expected: expectedCount,
		actual: contacts.length
	});
	return {
		contacts,
		findings,
		passed: findings.length === 0
	};
}
function actualTurretStockFormsSolid(mesh) {
	let parts = [];
	try {
		const split = splitExactF32TriangleComponents(mesh.geometry);
		parts = split.geometries;
		return split.allOriginalTrianglesPreserved && parts.every((geometry) => {
			const actor = new Mesh(geometry, mesh.material);
			actor.matrixAutoUpdate = false;
			actor.matrix.copy(mesh.matrixWorld);
			actor.updateMatrixWorld(true);
			const stock = spatialStock(spatialRecipeFromMesh(actor, { preserveAffine: true }));
			try {
				return Number.isFinite(stock.volume) && stock.volume > 0;
			} finally {
				stock.geometry.dispose();
			}
		});
	} catch {
		return false;
	} finally {
		for (const geometry of parts) if (geometry !== mesh.geometry) geometry.dispose();
	}
}
function actualClosedStockOverlap(first, second) {
	try {
		const audit = auditActualLogicalOwnerIntersections([{
			id: first.uuid,
			meshes: [first]
		}], [{
			id: second.uuid,
			meshes: [second]
		}]);
		return audit.completePairCount === 1 && !audit.failures.length ? !audit.passed : null;
	} catch {
		return null;
	}
}
function auditTurretJoists(group, { nativePairs = false } = {}) {
	const rimAudit = auditConstructedTurretRim(group);
	const report = auditOrielJoists(group, "turret", new Set(rimAudit.plans.flatMap((plan) => plan.owners.map((owner) => owner.id))), { nativePairs }), meshes = /* @__PURE__ */ new Map(), braces = [];
	report.findings.push(...rimAudit.findings);
	group.traverse((m) => {
		if (m.isMesh) {
			meshes.set(m.uuid, m);
			if (m.userData.turretBracePlan) braces.push(m);
		}
	});
	for (const brace of braces) {
		if (brace.userData.turretBraceSeat) continue;
		const p = brace.userData.turretBracePlan, foot = new Vector3(...p.foot), head = new Vector3(...p.head);
		const direction = head.clone().sub(foot).normalize().multiplyScalar(.003);
		for (const [end, point, inside, id] of [[
			"foot",
			foot,
			foot.clone().add(direction),
			p.supportId
		], [
			"head",
			head,
			head.clone().sub(direction),
			p.beamId
		]]) {
			const support = meshes.get(id);
			if (!support || !pointInsideClosedMesh(support, point) || !pointInsideClosedMesh(brace, inside)) report.findings.push({
				kind: `turret-brace-${end}-missing`,
				floorIdx: brace.userData.floorIdx,
				at: point.toArray(),
				supportId: id
			});
		}
	}
	report.braceSeats = auditTurretBraceSeats(group);
	report.findings.push(...report.braceSeats.findings);
	report.checkedBraces = braces.length;
	const planned = [...meshes.values()].filter((m) => m.userData.turretGratPlan || m.userData.turretSidePlan || m.userData.turretOuterPlan);
	for (const beam of planned) {
		const p = beam.userData.turretGratPlan || beam.userData.turretSidePlan || beam.userData.turretOuterPlan, face = p.receiverFace, receiver = meshes.get(p.receiverId);
		if (beam.userData.tenonConnection) {
			const seat = auditCurrentTurretCarrierSeat(group, beam, receiver);
			(report.tenonSeats ??= []).push({
				beamId: beam.uuid,
				...seat
			});
			report.findings.push(...seat.findings.map((f) => ({
				...f,
				floorIdx: beam.userData.floorIdx,
				beamId: beam.uuid
			})));
			continue;
		}
		const normal = new Vector3(...p.receiverNormal || [
			0,
			0,
			1
		]).multiplyScalar(.003);
		for (const u of [
			.15,
			.5,
			.85
		]) for (const v of [
			.15,
			.5,
			.85
		]) {
			const at = new Vector3(face[0][0] + u * (face[1][0] - face[0][0]), face[0][1] + v * (face[1][1] - face[0][1]), face[0][2] + u * (face[1][2] - face[0][2]));
			if (!receiver || !pointInsideClosedMesh(receiver, at.clone().sub(normal)) || !pointInsideClosedMesh(beam, at.clone().add(normal))) report.findings.push({
				kind: "turret-receiver-contact-missing",
				floorIdx: beam.userData.floorIdx,
				beamId: beam.uuid,
				at: at.toArray()
			});
		}
	}
	report.checkedReceiverFaces = planned.length;
	const rims = [...meshes.values()].filter((m) => m.userData.turretRimPlan), frame = [...planned, ...rims];
	const envelopes = new Map(frame.map((m) => [m, actualStockCells(m)]));
	const hasSolid = (mesh) => envelopes.get(mesh) || nativePairs && actualTurretStockFormsSolid(mesh);
	for (const beam of planned) if (!hasSolid(beam)) report.findings.push({
		kind: "turret-unsupported-collision-geometry",
		floorIdx: beam.userData.floorIdx,
		beamId: beam.uuid
	});
	for (const rim of rims) if (!hasSolid(rim)) report.findings.push({
		kind: "turret-rim-unsupported-geometry",
		floorIdx: rim.userData.floorIdx,
		beamId: rim.uuid
	});
	for (let i = 0; i < frame.length; i++) for (let j = i + 1; j < frame.length; j++) {
		const a = frame[i], b = frame[j], pa = envelopes.get(a), pb = envelopes.get(b);
		const overlaps = nativePairs ? actualClosedStockOverlap(a, b) : pa && pb && pa.some((x) => pb.some((y) => prismsOverlap(x, y)));
		if (nativePairs && overlaps === null) report.findings.push({
			kind: "turret-frame-native-collision-unresolved",
			floorIdx: a.userData.floorIdx,
			beamId: a.uuid,
			otherId: b.uuid
		});
		if (overlaps) report.findings.push({
			kind: "turret-frame-overlap",
			floorIdx: a.userData.floorIdx,
			beamId: a.uuid,
			otherId: b.uuid
		});
	}
	report.checkedRimPieces = rims.length + rimAudit.plans.reduce((sum, plan) => sum + new Set(plan.seats.filter((seat) => seat.role !== "innerer-zapfen").map((seat) => seat.upper)).size, 0);
	const bearingReport = auditTurretSillBearings(group, { nativePairs });
	report.sillBearings = bearingReport.sillBearings;
	report.findings.push(...bearingReport.findings);
	return report;
}
function auditTurretSillBearings(group, { nativePairs = false } = {}) {
	group.updateMatrixWorld(true);
	const meshes = /* @__PURE__ */ new Map(), constructed = [];
	group.traverse((m) => {
		if (m.isMesh) meshes.set(m.uuid, m);
		if (m.userData.turretRimConstruction) constructed.push(m.userData.turretRimConstruction);
	});
	const rims = [...meshes.values()].filter((m) => m.userData.turretRimPlan);
	const report = {
		findings: [],
		sillBearings: [],
		limitations: "Complete actual downward sill-bottom triangles against upward timber triangles; 2-mm height tolerance, 1e-7 m² total area tolerance. No fastener or load-capacity proof."
	};
	const levels = [...rims.map((m) => ({
		floorIdx: m.userData.floorIdx,
		floorTop: m.userData.turretRimPlan.floorTop
	})), ...constructed];
	const bearingLevels = [...new Set(levels.map((level) => level.floorTop))];
	const bearingStock = [...meshes.values()].filter((m) => m.userData.joist || m.userData.turretRimStock || m.userData.turretRimPlan || m.userData.turretGratPlan || m.userData.turretSidePlan || m.userData.turretOuterPlan || ["stichbalken", "gratstichbalken"].includes(m.userData.kind));
	for (const y of bearingLevels) {
		const coverage = prepareFloorCoverage(bearingStock, y, { heightTolerance: .002 });
		for (const sill of [...meshes.values()].filter((m) => m.userData.label === "Turmschwelle" && !m.userData.roof)) {
			if (!levels.some((level) => level.floorIdx === sill.userData.floorIdx && Math.abs(level.floorTop - y) < .001)) continue;
			const pos = sill.geometry.attributes.position, index = sill.geometry.index;
			const points = Array.from({ length: pos.count }, (_, i) => new Vector3().fromBufferAttribute(pos, i).applyMatrix4(sill.matrixWorld));
			const bottom = Math.min(...points.map((p) => p.y)), patches = [], orientation = Math.sign(sill.matrixWorld.determinant());
			for (let i = 0; i < (index?.count ?? pos.count); i += 3) {
				const vertices = [
					0,
					1,
					2
				].map((k) => points[index ? index.getX(i + k) : i + k]), triangle = new Triangle(...vertices);
				if (vertices.every((p) => Math.abs(p.y - bottom) < 1e-5) && triangle.getArea() > 0 && triangle.getNormal(new Vector3()).y * orientation < -.999999) patches.push(vertices.map((p) => [p.x, p.z]));
			}
			if (!patches.length) {
				report.findings.push({
					kind: "turret-sill-unsupported-geometry",
					floorIdx: sill.userData.floorIdx,
					sillId: sill.uuid
				});
				continue;
			}
			if (Math.abs(bottom - y) > .001) {
				report.findings.push({
					kind: "turret-sill-bearing-height-mismatch",
					floorIdx: sill.userData.floorIdx,
					sillId: sill.uuid,
					actual: bottom,
					expected: y
				});
				continue;
			}
			const measured = patches.map((outline) => coverage({ outline })), uncoveredArea = measured.reduce((sum, p) => sum + (p.uncoveredArea ?? Infinity), 0);
			const completeCoverage = measured.every((p) => p.covered) && uncoveredArea <= 1e-7;
			const rimFit = nativePairs && !completeCoverage && measured.every((p) => p.uncoveredArea === 0 || p.completeUncoveredPolygonCapture === true) ? qualifyCurrentTurretSillRimFit(group, {
				sill,
				floorIdx: sill.userData.floorIdx,
				y,
				uncoveredPolygons: measured.flatMap((p) => p.uncoveredPolygons ?? [])
			}) : null;
			const unexplainedAreaM2 = rimFit?.unexplainedAreaM2 ?? uncoveredArea;
			const result = {
				covered: completeCoverage || rimFit?.passed === true && unexplainedAreaM2 <= 1e-7,
				uncoveredArea,
				unexplainedAreaM2,
				actualBottomTriangles: patches.length,
				...rimFit ? { rimFit } : {}
			};
			report.sillBearings.push({
				sillId: sill.uuid,
				floorIdx: sill.userData.floorIdx,
				y,
				...result
			});
			if (!result.covered) report.findings.push({
				kind: "turret-sill-bearing-area-missing",
				floorIdx: sill.userData.floorIdx,
				sillId: sill.uuid,
				y,
				...result
			});
		}
	}
	return report;
}
function auditOrielJoists(group, annex = "oriel", constructedOwners = /* @__PURE__ */ new Set(), { nativePairs = false } = {}) {
	group.updateMatrixWorld(true);
	const beams = [], joists = [], findings = [];
	group.traverse((m) => {
		if (!m.isMesh) return;
		if (annex === "turret" ? m.userData.label === "Turm-Kragbalken" && !constructedOwners.has(m.userData.turretRimOwnerId) : m.userData.kind === "kragbalken" && m.userData.label === "Erker-Kragbalken") beams.push(m);
		if (!m.userData.turret && (m.userData.joist || ["stichbalken", "gratstichbalken"].includes(m.userData.kind))) joists.push(m);
	});
	const boxes = /* @__PURE__ */ new Map(), bounds = new Map([.../* @__PURE__ */ new Set([...beams, ...joists])].map((mesh) => [mesh, new Box3().setFromObject(mesh, true)]));
	const prisms = /* @__PURE__ */ new Map();
	const prism = (m) => {
		if (!prisms.has(m)) prisms.set(m, actualStockCells(m));
		return prisms.get(m);
	};
	const box = (m) => {
		if (m.userData.machiningPlan) return null;
		if (boxes.has(m)) return boxes.get(m);
		if (m.geometry.type !== "BoxGeometry") return null;
		m.geometry.computeBoundingBox();
		const local = m.geometry.boundingBox, b = new OBB().fromBox3(local).applyMatrix4(m.matrixWorld);
		b.center.copy(local.getCenter(new Vector3()).applyMatrix4(m.matrixWorld));
		b.halfSize.set(Math.max(0, Math.abs(b.halfSize.x) - .001), Math.max(0, Math.abs(b.halfSize.y) - .001), Math.max(0, Math.abs(b.halfSize.z) - .001));
		boxes.set(m, b);
		return b;
	};
	for (const beam of beams) for (const joist of joists) {
		if (joist.userData.floorIdx !== beam.userData.floorIdx - 1 || !bounds.get(beam).intersectsBox(bounds.get(joist))) continue;
		const a = box(beam), b = box(joist);
		let overlaps;
		if (nativePairs) {
			overlaps = actualClosedStockOverlap(beam, joist);
			if (overlaps === null) {
				findings.push({
					kind: "turret-joist-native-collision-unresolved",
					floorIdx: beam.userData.floorIdx,
					beamId: beam.uuid,
					joistId: joist.uuid
				});
				continue;
			}
		} else if (a && b) overlaps = a.intersectsOBB(b);
		else if (annex === "oriel") {
			overlaps = actualClosedStockOverlap(beam, joist);
			if (overlaps === null) {
				findings.push({
					kind: "oriel-unsupported-collision-geometry",
					floorIdx: beam.userData.floorIdx,
					beamId: beam.uuid,
					joistId: joist.uuid
				});
				continue;
			}
		} else {
			const pa = prism(beam), pb = prism(joist);
			if (!pa || !pb) {
				findings.push({
					kind: `${annex}-unsupported-collision-geometry`,
					floorIdx: beam.userData.floorIdx
				});
				continue;
			}
			overlaps = pa.some((x) => pb.some((y) => prismsOverlap(x, y)));
		}
		if (overlaps) findings.push({
			kind: `${annex}-joist-overlap`,
			floorIdx: beam.userData.floorIdx,
			beamId: beam.uuid,
			joistId: joist.uuid,
			obstacle: joist.userData.label || joist.userData.kind,
			beamEnds: [beam.userData.a, beam.userData.b],
			joistEnds: [joist.userData.a, joist.userData.b]
		});
	}
	if (annex === "turret") return {
		findings,
		checkedBeams: beams.length,
		limitations: "Actual unbatched boxes or verified convex horizontal prisms; 2-mm contact tolerance. Receiver faces sampled on 3x3 grid. No joint machining or load-path certification."
	};
	const supports = [];
	group.traverse((m) => {
		if (m.isMesh && [
			"kragbalken",
			"deckenbalken",
			"wechselbalken",
			"raehm",
			"fuellholz",
			"sockel"
		].includes(m.userData.kind)) supports.push(m);
	});
	for (const plan of group.userData.orielAccessPlans || []) {
		const x = (plan.outline[1][0] + plan.outline[2][0]) / 2, z = (plan.wallZ + plan.outline[1][1]) / 2;
		if (!new Raycaster(new Vector3(x, plan.floorBottom + .005, z), new Vector3(0, -1, 0), 0, .02).intersectObjects(supports, false).length) findings.push({
			kind: "oriel-floor-bearing-missing",
			floorIdx: plan.floorIdx,
			obstacle: "Bodenauflager an der mittleren Erkerachse fehlt",
			at: [
				x,
				plan.floorBottom,
				z
			]
		});
	}
	const actual = auditOrielActualSupportGraph(group);
	findings.push(...actual.findings);
	return {
		findings,
		checkedBeams: beams.length,
		checkedFloorJoists: actual.checkedFloorJoists ?? 0,
		actualSupportGraph: actual.actualSupportGraph,
		actualContacts: actual.actualContacts,
		residualCollisions: actual.residualCollisions,
		neighborCensus: actual.neighborCensus,
		nearbySupportGaps: actual.nearbySupportGaps,
		limits: actual.limits,
		actualSupportAuditApplicable: actual.applicable
	};
}

//#endregion
export { actualHorizontalPrism, actualStockCells, auditOrielActualSupportGraph, auditOrielBattenBearings, auditOrielJoists, auditOrielRoofJunction, auditOrielWallClosure, auditTurretBraceSeats, auditTurretJoists, auditTurretSillBearings };