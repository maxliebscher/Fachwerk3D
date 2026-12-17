import { pointInsideClosedMesh } from "./solidProbe.js";
import { floorCoverage } from "./floorCoverage.js";
import * as THREE from "three";

//#region ../src/gen/entranceAudit.js
const entranceStepPartitionSchema = "source-bound-entrance-step-partition-v1";
function entranceStepOwnerBounds(members, boxes) {
	const bounds = new THREE.Box3();
	for (const mesh of members) {
		const box = boxes.get(mesh);
		if (!box || box.isEmpty()) throw Error("Entrance step partition member has no current fixed-mesh bounds");
		bounds.union(box);
	}
	if (bounds.isEmpty()) throw Error("Entrance step partition has no positive actual bounds");
	return bounds;
}
function entranceStepPartitionRows(meshes, fixed, boxes, findings) {
	const claims = meshes.filter((mesh) => mesh.userData.sourceBoundEntrancePartition === true || mesh.userData.sourceBoundEntranceStepOwner !== void 0), groups = /* @__PURE__ */ new Map(), byName = /* @__PURE__ */ new Map();
	for (const mesh of meshes) {
		const rows = byName.get(mesh.name) ?? [];
		rows.push(mesh);
		byName.set(mesh.name, rows);
	}
	for (const mesh of claims) {
		const tag = mesh.userData.sourceBoundEntranceStepOwner, ownerId = typeof tag?.ownerId === "string" ? tag.ownerId : mesh.userData.sourceOwnerId ?? mesh.name, rows = groups.get(ownerId) ?? [];
		rows.push(mesh);
		groups.set(ownerId, rows);
	}
	const result = [];
	for (const [ownerId, claimedRows] of groups) {
		const reasons = [], tag = claimedRows[0].userData.sourceBoundEntranceStepOwner, bodyIds = tag?.bodyIds;
		if (!tag || tag.schema !== entranceStepPartitionSchema) reasons.push("missing-or-unknown-source-owner-tag");
		if (typeof ownerId !== "string" || !ownerId) reasons.push("missing-logical-owner-id");
		if (!Array.isArray(bodyIds) || !bodyIds.length || bodyIds.some((id) => typeof id !== "string" || !id) || new Set(bodyIds).size !== bodyIds.length) reasons.push("invalid-expected-body-id-roster");
		if (tag?.sourceRole !== "entrance-landing" || tag?.originalLabel !== "Eingangspodest") reasons.push("source-role-is-not-an-entrance-podium");
		if (!Number.isInteger(tag?.floorIdx) || !Number.isInteger(tag?.stepIndex) || ![
			"front",
			"back",
			"left",
			"right"
		].includes(tag?.wallId)) reasons.push("invalid-original-step-location");
		if (tag?.ownerId !== ownerId || tag?.originalSourceName !== ownerId) reasons.push("owner-source-provenance-mismatch");
		const expectedIds = Array.isArray(bodyIds) ? bodyIds : [], actualById = expectedIds.map((id) => ({
			id,
			matches: byName.get(id) ?? []
		})), actualMembers = actualById.flatMap((row) => row.matches);
		if (expectedIds.length !== claimedRows.length || actualMembers.length !== expectedIds.length || actualById.some((row) => row.matches.length !== 1)) reasons.push("missing-or-extra-actual-partition-body");
		if (claimedRows.some((mesh) => !fixed.includes(mesh))) reasons.push("partition-body-is-not-a-fixed-actual-step");
		if (new Set(claimedRows.map((mesh) => mesh.name)).size !== claimedRows.length) reasons.push("duplicate-actual-partition-body-name");
		const tagJson = JSON.stringify(tag);
		for (const mesh of actualMembers) {
			const data = mesh.userData, memberTag = data.sourceBoundEntranceStepOwner;
			if (data.sourceBoundEntranceStepOwner === void 0 || JSON.stringify(memberTag) !== tagJson) reasons.push("partition-tag-differs-across-actual-bodies");
			if (data.sourceBoundEntrancePartition !== true || data.entranceStep !== false || data.kind !== "treppe" || data.sourceOwnerId !== ownerId || data.logicalOwnerId !== ownerId || data.originalSourceName !== ownerId || data.sourcePartitionCell !== expectedIds.indexOf(mesh.name) || data.floorIdx !== tag?.floorIdx || data.wallId !== tag?.wallId || data.stepIndex !== tag?.stepIndex) reasons.push("actual-body-role-or-cell-provenance-mismatch");
		}
		if (claimedRows.some((mesh) => !expectedIds.includes(mesh.name))) reasons.push("unexpected-actual-partition-body");
		if (reasons.length) {
			findings.push({
				kind: "entrance-step-partition-actual-roster-invalid",
				ownerId,
				expectedBodyIds: expectedIds,
				claimedBodyIds: claimedRows.map((mesh) => mesh.name),
				reasons: [...new Set(reasons)]
			});
			continue;
		}
		const members = expectedIds.map((id) => byName.get(id)[0]), bounds = entranceStepOwnerBounds(members, boxes);
		result.push({
			userData: {
				wallId: tag.wallId,
				stepIndex: tag.stepIndex
			},
			bounds,
			memberMeshes: members,
			ownerId,
			sourceBoundPartition: true
		});
	}
	for (const mesh of fixed) {
		const data = mesh.userData;
		if (data.entranceStep === true && data.sourceBoundEntrancePartition !== true && data.sourceBoundEntranceStepOwner === void 0) result.push({
			userData: data,
			bounds: boxes.get(mesh),
			memberMeshes: [mesh],
			ownerId: mesh.name,
			sourceBoundPartition: false
		});
	}
	return result;
}
function auditEntrances(group, { height = 1.9, halfWidth = .3, maxStep = .19, groundY = 0, includeDoorLeaves = false, expectedPortalCount = null } = {}) {
	group.updateMatrixWorld(true);
	const meshes = [];
	group.traverse((m) => {
		if (m.isMesh) meshes.push(m);
	});
	const portals = meshes.filter((m) => m.userData.entrancePortal && m.userData.floorIdx === 0);
	const fixed = meshes.filter((m) => includeDoorLeaves || !m.userData.doorMovable);
	const boxes = new Map(fixed.map((m) => [m, new THREE.Box3().setFromObject(m)]));
	const findings = [], insideAnchors = [];
	const approachSteps = entranceStepPartitionRows(meshes, fixed, boxes, findings);
	if (expectedPortalCount !== null && portals.length !== expectedPortalCount) findings.push({
		kind: "entrance-portal-count",
		expected: expectedPortalCount,
		actual: portals.length
	});
	let checkedApproachSteps = 0;
	for (const door of portals) {
		const p = door.userData.entrancePortal, O = new THREE.Vector3(...p.origin), U = new THREE.Vector3(...p.tangent), N = new THREE.Vector3(...p.normal);
		const inside = O.clone().addScaledVector(N, -.6);
		insideAnchors.push({
			id: insideAnchors.length ? `entrance-inside-${insideAnchors.length}` : "entrance-inside",
			x: inside.x,
			z: inside.z,
			floorY: inside.y
		});
		const footprint = new THREE.Box3();
		for (const u of [-halfWidth, halfWidth]) for (const n of [-.6, .6]) footprint.expandByPoint(O.clone().addScaledVector(U, u).addScaledVector(N, n));
		const support = floorCoverage(fixed, {
			x0: footprint.min.x,
			x1: footprint.max.x,
			z0: footprint.min.z,
			z1: footprint.max.z
		}, O.y + (.015 - maxStep) / 2, { heightTolerance: (.015 + maxStep) / 2 });
		if (!support.covered) findings.push({
			kind: "entrance-floor-coverage",
			...support
		});
		if (p.sillDepth) {
			const lane = new THREE.Box3();
			for (const u of [-halfWidth, halfWidth]) for (const n of [p.sillDepth[0] + 1e-6, p.sillDepth[1] - 1e-6]) lane.expandByPoint(O.clone().addScaledVector(U, u).addScaledVector(N, n));
			const sills = fixed.filter((m) => m.userData.kind === "tuerschwelle" && m.userData.floorIdx === 0 && m.userData.wallId === door.userData.wallId);
			const surface = floorCoverage(sills, {
				x0: lane.min.x,
				x1: lane.max.x,
				z0: lane.min.z,
				z1: lane.max.z
			}, O.y, { heightTolerance: 1e-6 });
			if (!surface.covered) findings.push({
				kind: "entrance-threshold-missing",
				...surface
			});
		}
		const approach = [];
		for (const step of approachSteps) {
			const b = step.bounds, corners = [];
			for (const x of [b.min.x, b.max.x]) for (const z of [b.min.z, b.max.z]) corners.push(new THREE.Vector3(x, 0, z).sub(new THREE.Vector3(O.x, 0, O.z)));
			const us = corners.map((v) => v.dot(U)), ns = corners.map((v) => v.dot(N));
			const u0 = Math.min(...us), u1 = Math.max(...us), n0 = Math.min(...ns), n1 = Math.max(...ns);
			if (u0 > 0 || u1 < 0 || n1 <= 0 || step.userData.wallId !== door.userData.wallId) continue;
			checkedApproachSteps++;
			approach.push({
				n0,
				n1,
				y: b.max.y,
				index: step.userData.stepIndex
			});
			if (u0 > -halfWidth || u1 < halfWidth) findings.push({
				kind: "entrance-step-width",
				stepIndex: step.userData.stepIndex,
				width: u1 - u0
			});
			const volume = new THREE.Box3();
			for (const u of [-halfWidth, halfWidth]) for (const n of [n0 + .02, n1 - .02]) for (const y of [b.max.y + .025, b.max.y + height]) {
				const v = O.clone().addScaledVector(U, u).addScaledVector(N, n);
				v.y = y;
				volume.expandByPoint(v);
			}
			for (const m of fixed) {
				if (step.memberMeshes.includes(m) || !volume.intersectsBox(boxes.get(m))) continue;
				const info = {
					kind: "entrance-approach-obstruction",
					stepIndex: step.userData.stepIndex,
					obstacle: m.userData.label || m.userData.kind
				};
				if (pointInsideClosedMesh(m, volume.getCenter(new THREE.Vector3()))) {
					findings.push(info);
					continue;
				}
				const pos = m.geometry.attributes.position, index = m.geometry.index, tri = new THREE.Triangle();
				if (!pos) continue;
				for (let j = 0, len = index ? index.count : pos.count; j + 2 < len; j += 3) {
					[
						tri.a,
						tri.b,
						tri.c
					].forEach((v, k) => v.fromBufferAttribute(pos, index ? index.getX(j + k) : j + k).applyMatrix4(m.matrixWorld));
					if (volume.intersectsTriangle(tri)) {
						findings.push(info);
						break;
					}
				}
			}
		}
		approach.sort((a, b) => b.n1 - a.n1);
		let lastY = groundY, lastEdge = null;
		for (const step of approach) {
			const rise = step.y - lastY;
			if (rise <= 0 || rise > maxStep + .001) findings.push({
				kind: "entrance-approach-rise",
				stepIndex: step.index,
				rise
			});
			if (lastEdge !== null && Math.abs(lastEdge - step.n1) > .005) findings.push({
				kind: "entrance-approach-gap",
				stepIndex: step.index,
				gap: lastEdge - step.n1
			});
			if (step.n1 - step.n0 < .229) findings.push({
				kind: "entrance-approach-going",
				stepIndex: step.index,
				going: step.n1 - step.n0
			});
			lastY = step.y;
			lastEdge = step.n0;
		}
		if (O.y - groundY > .02 && !approach.length) findings.push({ kind: "entrance-approach-missing" });
		if (approach.length && Math.abs(lastY - O.y) > .005) findings.push({
			kind: "entrance-approach-threshold",
			difference: lastY - O.y
		});
		let previous = null;
		for (let i = 0; i <= 60; i++) {
			const off = .6 - i * .02, center = O.clone().addScaledVector(N, off), heights = [];
			for (const u of [
				-halfWidth,
				0,
				halfWidth
			]) {
				const at = center.clone().addScaledVector(U, u);
				at.y = O.y + .015;
				const hit = new THREE.Raycaster(at, new THREE.Vector3(0, -1, 0), 0, .26).intersectObjects(fixed, false).find((h) => h.face && h.face.normal.clone().transformDirection(h.object.matrixWorld).y > .7);
				if (!hit) findings.push({
					kind: "entrance-floor-gap",
					at: at.toArray()
				});
				else heights.push(hit.point.y);
			}
			if (heights.length === 3) {
				const y = Math.max(...heights);
				if (previous !== null && Math.abs(y - previous) > maxStep + .001) findings.push({
					kind: "entrance-step-height",
					at: center.toArray(),
					rise: Math.abs(y - previous)
				});
				previous = y;
			}
			const volume = new THREE.Box3();
			for (const u of [-halfWidth, halfWidth]) for (const n of [-.011, .011]) for (const y of [O.y + .025, O.y + height]) {
				const v = center.clone().addScaledVector(U, u).addScaledVector(N, n);
				v.y = y;
				volume.expandByPoint(v);
			}
			for (const m of fixed) {
				if (!volume.intersectsBox(boxes.get(m))) continue;
				if (pointInsideClosedMesh(m, volume.getCenter(new THREE.Vector3()))) {
					findings.push({
						kind: "entrance-inside-solid",
						obstacle: m.userData.label || m.userData.kind,
						at: center.toArray()
					});
					continue;
				}
				const pos = m.geometry.attributes.position, index = m.geometry.index, tri = new THREE.Triangle();
				if (!pos) continue;
				for (let j = 0, len = index ? index.count : pos.count; j + 2 < len; j += 3) {
					[
						tri.a,
						tri.b,
						tri.c
					].forEach((v, k) => v.fromBufferAttribute(pos, index ? index.getX(j + k) : j + k).applyMatrix4(m.matrixWorld));
					if (volume.intersectsTriangle(tri)) {
						findings.push({
							kind: "entrance-obstruction",
							obstacle: m.userData.label || m.userData.kind,
							at: center.toArray()
						});
						break;
					}
				}
			}
		}
	}
	return {
		scenario: includeDoorLeaves ? "actual-door-pose" : "door-leaf-omitted",
		groundDatum: groundY,
		terrainVerified: false,
		portalCount: portals.length,
		insideAnchors,
		checkedApproachSteps,
		findings,
		routeVerified: false
	};
}

//#endregion
export { auditEntrances };