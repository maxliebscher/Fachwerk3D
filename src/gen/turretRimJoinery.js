import { intersectConvex, subtractConvex } from "./perimeterFill.js";
import { sweptStockCollisions } from "./machinedStock.js";
import { verifiedMachinedStock } from "./verifiedMachining.js";
import { intersectSpatialProfiles, offsetSpatialProfiles, spatialOverlapVolume, spatialPathCollisions, spatialRecipeFromMesh, spatialRecipeFromPlanar, spatialStock, spatialStockReady } from "./spatialStock.js";
import { actualProjectionWorldBounds } from "./actualTriangleShell.js";
import { topTriangles } from "./turretFloorCover.js";
import { prepareFloorCoverage } from "./floorCoverage.js";
import { planTurretRim, sharedRimEdge } from "./turretPlan.js";
import { compileRimTrial, extendedRimCarriers, offsetConvexRimProfile, planRimCornerLaps, planRimCrossLaps, planRimDisassembly, planRimMachining, rimMortiseConflicts, selectRimTenons } from "./turretRimPlan.js";
import { auditTenonSeat } from "./tenonAudit.js";
import { auditRimBearingPaths } from "./turretRimAudit.js";
import { auditCurrentTurretCarrierSeat, captureCurrentTurretCeilingCandidateRoster, dependentSeatFindings, machiningSeparation } from "./turretJoinery.js";
import { actualStockCells } from "./orielJoistAudit.js";
import { Box3, BufferGeometry, Float32BufferAttribute, Group, Matrix4, Mesh, Vector3 } from "three";

//#region ../src/gen/turretRimJoinery.js
const turretRimProducerReceipts = /* @__PURE__ */ new WeakMap();
const latestTurretRimProducerByGroup = /* @__PURE__ */ new WeakMap();
function recordTurretRimProducer(group, report, beforeRows) {
	const afterRows = captureCurrentTurretCeilingCandidateRoster(group), beforeByMesh = new Map(beforeRows.map((row) => [row.mesh, row])), afterByMesh = new Map(afterRows.map((row) => [row.mesh, row]));
	const changedMeshes = [...new Set([...beforeRows, ...afterRows].filter((row) => beforeByMesh.get(row.mesh)?.fingerprint !== afterByMesh.get(row.mesh)?.fingerprint).map((row) => row.mesh))];
	const record = Object.freeze({
		group,
		report,
		completedAt: globalThis.performance?.now?.() ?? Date.now(),
		appliedCount: report.applied.length,
		findings: Object.freeze(report.findings.map((row) => Object.freeze({ ...row }))),
		beforeRows: Object.freeze([...beforeRows]),
		afterRows,
		changedMeshes: Object.freeze(changedMeshes)
	});
	turretRimProducerReceipts.set(report, record);
	latestTurretRimProducerByGroup.set(group, record);
	return record;
}
function machinedStockAttributeContract(mesh) {
	const geometry = mesh?.geometry, position = geometry?.attributes?.position, normal = geometry?.attributes?.normal, uv = geometry?.attributes?.uv, finite = (attribute) => !!attribute && attribute.array instanceof Float32Array && Array.from(attribute.array).every(Number.isFinite);
	return {
		schema: "machined-stock-pbr-uv-body-contract-v1",
		passed: !!position && !!normal && !!uv && position.itemSize === 3 && normal.itemSize === 3 && uv.itemSize === 2 && position.count % 3 === 0 && position.count === normal.count && position.count === uv.count && !geometry.index && finite(position) && finite(normal) && finite(uv),
		indexed: !!geometry?.index,
		position: {
			type: position?.array?.constructor?.name ?? null,
			itemSize: position?.itemSize ?? null,
			count: position?.count ?? null
		},
		normal: {
			type: normal?.array?.constructor?.name ?? null,
			itemSize: normal?.itemSize ?? null,
			count: normal?.count ?? null
		},
		uv: {
			type: uv?.array?.constructor?.name ?? null,
			itemSize: uv?.itemSize ?? null,
			count: uv?.count ?? null
		},
		finitePosition: finite(position),
		finiteNormal: finite(normal),
		finiteUv: finite(uv)
	};
}
function detachedMeshCopy(source, { name = source.name ?? "detached-rim-audit-copy", verticalOffsetM = 0 } = {}) {
	source.updateWorldMatrix(true, false);
	const copy = new Mesh(source.geometry, source.material);
	copy.name = name;
	copy.userData = { ...source.userData };
	copy.matrixAutoUpdate = false;
	copy.matrix.copy(source.matrixWorld);
	copy.matrix.elements[13] += verticalOffsetM;
	copy.matrixWorldNeedsUpdate = true;
	copy.updateMatrixWorld(true);
	return copy;
}
function verticalRimSweepEnvelope(moving, obstacle) {
	const a = actualProjectionWorldBounds(moving), b = actualProjectionWorldBounds(obstacle);
	const up = (x) => x <= 0 ? 0 : nextFloat32Along(x, 1);
	const spans = [
		0,
		1,
		2
	].map((axis) => axis === 1 ? up(b.maximum[1] - b.minimum[1]) : up(Math.min(a.maximum[axis], b.maximum[axis]) - Math.max(a.minimum[axis], b.minimum[axis])));
	return {
		spans,
		upperBoundM3: up(up(spans[0] * spans[1]) * spans[2])
	};
}
function auditMacroRimPreassembledLift({ movingMeshes, carrierMeshes, fixedMeshes, path, collisionGateM3 }) {
	if (!Array.isArray(movingMeshes) || !movingMeshes.length || !Array.isArray(carrierMeshes) || carrierMeshes.length !== 3 || !Array.isArray(fixedMeshes) || !Array.isArray(path) || path.length !== 2 || path[0].some((value) => value !== 0) || !Number.isFinite(collisionGateM3) || collisionGateM3 < 0) throw new Error("Macro rim lift audit needs the complete current moving roster, three actual carriers, fixed lower receivers and one bounded translation");
	const obstacleRows = [...carrierMeshes.map((mesh, index) => ({
		id: `carrier-${index}`,
		mesh,
		role: [
			"primary-grat",
			"front-side",
			"outer"
		][index]
	})), ...fixedMeshes.map((mesh) => ({
		id: mesh.uuid,
		mesh,
		role: mesh.userData?.kind ?? "fixed-current-lower-structure"
	}))], rows = [], allEndPairs = [];
	for (const moving of movingMeshes) {
		moving.updateWorldMatrix(true, false);
		const bounds = new Box3().setFromObject(moving), sweptBounds = bounds.clone();
		for (const offset of path) sweptBounds.union(bounds.clone().translate(new Vector3(...offset)));
		const obstacles = obstacleRows.filter((row) => {
			row.mesh.updateWorldMatrix(true, false);
			return sweptBounds.intersectsBox(new Box3().setFromObject(row.mesh));
		}), sweep = spatialPathCollisions(moving, obstacles, path, { volumeTolerance: collisionGateM3 }), endPairs = [];
		for (const obstacle of obstacles) {
			const finalBounds = new Box3().setFromObject(obstacle.mesh);
			if ([
				0,
				1,
				2
			].some((axis) => Math.min(bounds.max.getComponent(axis), finalBounds.max.getComponent(axis)) - Math.max(bounds.min.getComponent(axis), finalBounds.min.getComponent(axis)) <= 0)) continue;
			const overlapM3 = spatialOverlapVolume(moving, obstacle.mesh);
			if (!Number.isFinite(overlapM3) || overlapM3 < -collisionGateM3 || overlapM3 > collisionGateM3) endPairs.push({
				movingUuid: moving.uuid,
				obstacleId: obstacle.id,
				role: obstacle.role,
				overlapM3,
				collisionGateM3
			});
			else if (overlapM3 !== 0) allEndPairs.push({
				movingUuid: moving.uuid,
				movingOwnerId: moving.userData?.turretRimOwnerId ?? null,
				obstacleId: obstacle.id,
				role: obstacle.role,
				overlapM3
			});
		}
		const boundedContacts = [], continuousSweepFindings = sweep.findings.filter((hit) => {
			if (hit.kind || !Number.isFinite(hit.volume) || hit.volume <= collisionGateM3 || path[1][0] !== 0 || path[1][2] !== 0) return true;
			const targets = obstacles.filter((row) => row.id === hit.obstacle);
			if (targets.length !== 1) return true;
			const envelope = verticalRimSweepEnvelope(moving, targets[0].mesh);
			if (!Number.isFinite(envelope.upperBoundM3) || envelope.upperBoundM3 > collisionGateM3) return true;
			boundedContacts.push({
				native: hit,
				...envelope
			});
			return false;
		});
		rows.push({
			movingUuid: moving.uuid,
			movingOwnerId: moving.userData?.turretRimOwnerId ?? null,
			movingComponentId: moving.userData?.turretRimComponentId ?? null,
			candidateObstacleCount: obstacles.length,
			continuousSweepFindings,
			boundedContacts,
			endStateGateFailures: endPairs
		});
	}
	return {
		schema: "actual-current-macro-rim-preassembled-lift-v1",
		path: path.map((offset) => offset.slice()),
		collisionGateM3,
		continuousActualSweep: true,
		movingBodyCount: movingMeshes.length,
		carrierObstacleCount: carrierMeshes.length,
		fixedCurrentLowerReceiverCount: fixedMeshes.length,
		candidateSweepBodyCount: rows.reduce((sum, row) => sum + row.candidateObstacleCount, 0),
		allActualSweepsPassed: rows.every((row) => row.continuousSweepFindings.length === 0 && row.endStateGateFailures.length === 0),
		allEndStateNonzeroIntersectionsWithinGate: rows.every((row) => row.endStateGateFailures.length === 0),
		passed: rows.length === movingMeshes.length && rows.every((row) => row.continuousSweepFindings.length === 0 && row.endStateGateFailures.length === 0),
		endStateNonzeroIntersectionRows: allEndPairs,
		selfCollisionAuditRequired: true,
		temporaryMiterHoldingJigRequired: true,
		rows,
		limitations: "Seven current rim output meshes share one vertical lift path. All three current carrier outputs and all listed lower structural receivers remain obstacles. The miter-only corners require a temporary assembly jig; this is a geometric handling path, not a capacity or fastening claim."
	};
}
const footprintAreaM2 = (outline) => Math.abs(outline.reduce((sum, point, index) => {
	const next = outline[(index + 1) % outline.length];
	return sum + point[0] * next[1] - point[1] * next[0];
}, 0)) / 2;
function auditMacroRimComponentSeats(model, rimMeshesByOwner, carrierMeshesByOwner, corners, bearing, crossLapPlan = null) {
	if (!model.sourceProfileAudit) return {
		passed: true,
		components: [],
		seats: [],
		negatives: [],
		findings: []
	};
	const components = rimMeshesByOwner.flatMap((meshes, memberIndex) => meshes.map((mesh, componentIndex) => ({
		memberIndex,
		componentIndex,
		mesh,
		node: `rim:${mesh.userData?.turretRimComponentId ?? mesh.uuid}`,
		seats: []
	}))), seats = [], negatives = [], findings = [], seatSurfaceDiagnostics = [], intermemberContacts = [], componentNodeByMesh = new Map(components.map((row) => [row.mesh, row.node])), supportGraph = /* @__PURE__ */ new Map(), carrierTerminals = /* @__PURE__ */ new Set(), measuredAreaM2 = (coverage, area) => Number.isFinite(coverage?.uncoveredArea) ? Math.max(0, area - coverage.uncoveredArea) : coverage?.covered === true ? area : null, worldYBounds = (mesh) => {
		mesh.updateWorldMatrix(true, false);
		const bounds = mesh.geometry?.boundingBox;
		if (!bounds) return null;
		const y0 = bounds.min.y * mesh.matrixWorld.elements[5] + mesh.matrixWorld.elements[13], y1 = bounds.max.y * mesh.matrixWorld.elements[5] + mesh.matrixWorld.elements[13];
		return [Math.min(y0, y1), Math.max(y0, y1)];
	}, meshIdentity = (mesh) => ({
		uuid: mesh.uuid,
		kind: mesh.userData?.kind ?? null,
		label: mesh.userData?.label ?? null,
		ownerId: mesh.userData?.turretRimOwnerId ?? null,
		componentId: mesh.userData?.turretRimComponentId ?? null,
		sourceStockIndices: mesh.userData?.turretRimComponentReceipt?.sourceStockIndices ?? null,
		worldYBounds: worldYBounds(mesh)
	}), horizontalPatches = (meshes, y, normalDirection, outline) => {
		let target = outline.map((point) => point.slice());
		if (target.reduce((sum, point, index) => {
			const next = target[(index + 1) % target.length];
			return sum + point[0] * next[1] - point[1] * next[0];
		}, 0) < 0) target.reverse();
		const patches = [];
		for (const mesh of meshes) {
			mesh.updateWorldMatrix(true, false);
			const position = mesh.geometry?.attributes?.position, index = mesh.geometry?.index;
			if (!position) continue;
			const orientation = Math.sign(mesh.matrixWorld.determinant()), count = index?.count ?? position.count;
			for (let offset = 0, triangleOrdinal = 0; offset + 2 < count; offset += 3, triangleOrdinal++) {
				const points = [
					0,
					1,
					2
				].map((corner) => new Vector3().fromBufferAttribute(position, index ? index.getX(offset + corner) : offset + corner).applyMatrix4(mesh.matrixWorld)), minY = Math.min(...points.map((point) => point.y)), maxY = Math.max(...points.map((point) => point.y));
				if (Math.abs(minY - y) > 5e-4 || Math.abs(maxY - y) > 5e-4) continue;
				const u = points[1].clone().sub(points[0]), v = points[2].clone().sub(points[0]), cross = new Vector3().crossVectors(u, v), length = cross.length();
				if (!(length > 0) || cross.y / length * orientation * normalDirection < .999) continue;
				let polygon = points.map((point) => [point.x, point.z]);
				if (polygon.reduce((sum, point, corner) => {
					const next = polygon[(corner + 1) % polygon.length];
					return sum + point[0] * next[1] - point[1] * next[0];
				}, 0) < 0) polygon.reverse();
				const clipped = intersectConvex(polygon, target);
				if (clipped.length < 3) continue;
				const area = footprintAreaM2(clipped);
				if (area > 0) patches.push({
					polygon: clipped,
					area,
					meshUuid: mesh.uuid,
					triangleOrdinal
				});
			}
		}
		return {
			patches,
			areaM2: patches.reduce((sum, row) => sum + row.area, 0)
		};
	}, sharedPatchAreaM2 = (sourcePatches, receiverPatches) => {
		let area = 0;
		for (const source of sourcePatches) for (const receiver of receiverPatches) {
			const intersection = intersectConvex(source.polygon, receiver.polygon);
			if (intersection.length >= 3) area += footprintAreaM2(intersection);
		}
		return area;
	}, receiverPatchRows = (meshes, y, normalDirection, outline, fallback) => meshes.map((mesh, index) => {
		const patches = horizontalPatches([mesh], y, normalDirection, outline);
		return {
			mesh,
			node: componentNodeByMesh.get(mesh) ?? `${fallback}:${index}`,
			componentId: mesh.userData?.turretRimComponentId ?? null,
			patches
		};
	}), sourceCuttersAtSeat = (memberIndex, sourceStockIndices, targetYWorldM, outlineWorld) => {
		const owner = model.rims[memberIndex], frame = owner?.coordinateFrame;
		if (!frame) return [];
		const target = localizeRimPrism({
			outline: outlineWorld,
			bottom: targetYWorldM,
			top: targetYWorldM + macroRimCommonDatumGridM
		}, frame), localY = targetYWorldM - frame.originWorld[1];
		return (owner.recipe.cuts ?? []).flatMap((cut, cutIndex) => {
			if (Array.isArray(cut.sourceStockIndexes) && !sourceStockIndices.some((stockIndex) => cut.sourceStockIndexes.includes(stockIndex))) return [];
			if (localY < cut.bottom || localY > cut.top) return [];
			const overlap = intersectConvex(cut.outline, target.outline), area = footprintAreaM2(overlap);
			if (!(area > 0)) return [];
			return [{
				cutIndex,
				kind: cut.sourceProfileSideFitM ? "carrier-source-side-fit" : cut.sideClearanceM ? "corner-side-fit" : "rim-cut",
				sourceStockIndices: cut.sourceStockIndexes ?? null,
				sourceProfileSideFitM: cut.sourceProfileSideFitM ?? null,
				sideClearanceM: cut.sideClearanceM ?? null,
				sourceMemberIndex: cut.sourceMemberIndex ?? null,
				sourceBeamIndex: cut.sourceBeamIndex ?? null,
				worldYBoundsM: [cut.bottom + frame.originWorld[1], cut.top + frame.originWorld[1]],
				targetYWorldM,
				overlapAreaM2: area
			}];
		});
	};
	const addSeat = (component, row) => {
		component.seats.push(row);
		seats.push(row);
	};
	const addSupportEdge = (sourceNode, targetNode) => {
		const rows = supportGraph.get(sourceNode) ?? [];
		rows.push(targetNode);
		supportGraph.set(sourceNode, rows);
	};
	const reachesCarrier = (node, seen = /* @__PURE__ */ new Set()) => {
		if (carrierTerminals.has(node)) return true;
		if (seen.has(node)) return false;
		seen.add(node);
		return (supportGraph.get(node) ?? []).some((target) => reachesCarrier(target, new Set(seen)));
	};
	for (let jointIndex = 0; jointIndex < corners.joints.length; jointIndex++) {
		const joint = corners.joints[jointIndex], options = { heightTolerance: 5e-4 }, footprint = { outline: joint.outline };
		for (const [memberIndex, role, receiverMemberIndex, normalDirection, displacementM] of [[
			joint.upper,
			"upper",
			joint.lower,
			-1,
			.005
		], [
			joint.lower,
			"lower",
			joint.upper,
			1,
			-.005
		]]) for (const component of components.filter((row) => row.memberIndex === memberIndex)) {
			const base = prepareFloorCoverage([component.mesh], joint.bottom, {
				...options,
				normalDirection
			})(footprint);
			const receiverMeshes = rimMeshesByOwner[receiverMemberIndex] ?? [], receiverCoverage = prepareFloorCoverage(receiverMeshes, joint.bottom, {
				...options,
				normalDirection: -normalDirection
			})(footprint), shifted = detachedMeshCopy(component.mesh, {
				name: `rim-${memberIndex}-component-${component.componentIndex}-joint-${jointIndex}-5mm-negative`,
				verticalOffsetM: displacementM
			}), negative = prepareFloorCoverage([shifted], joint.bottom, {
				...options,
				normalDirection
			})(footprint), area = footprintAreaM2(joint.outline), baseArea = measuredAreaM2(base, area), receiverArea = measuredAreaM2(receiverCoverage, area), negativeArea = measuredAreaM2(negative, area), sourcePatches = horizontalPatches([component.mesh], joint.bottom, normalDirection, joint.outline), receiverRows = receiverPatchRows(receiverMeshes, joint.bottom, -normalDirection, joint.outline, `rim-${receiverMemberIndex}`), receiverPatches = {
				patches: receiverRows.flatMap((row) => row.patches.patches),
				areaM2: receiverRows.reduce((sum, row) => sum + row.patches.areaM2, 0)
			}, sourceOppositePatches = horizontalPatches([component.mesh], joint.bottom, -normalDirection, joint.outline), negativePatches = horizontalPatches([shifted], joint.bottom, normalDirection, joint.outline), positiveContactAreaM2 = sharedPatchAreaM2(sourcePatches.patches, receiverPatches.patches), fiveMmRemainingContactAreaM2 = sharedPatchAreaM2(negativePatches.patches, receiverPatches.patches), receiverComponentContacts = receiverRows.map((row) => ({
				node: row.node,
				componentId: row.componentId,
				meshUuid: row.mesh.uuid,
				areaM2: sharedPatchAreaM2(sourcePatches.patches, row.patches.patches)
			})).filter((row) => row.areaM2 > 0), diagnostic = {
				kind: "corner-lap",
				memberIndex,
				componentIndex: component.componentIndex,
				source: meshIdentity(component.mesh),
				receiverMemberIndex,
				receiverIds: receiverMeshes.map(meshIdentity),
				receiverOwnerId: `rim-${receiverMemberIndex}`,
				cornerJointIndex: jointIndex,
				role,
				seatNormalWorld: [
					0,
					normalDirection,
					0
				],
				receiverNormalWorld: [
					0,
					-normalDirection,
					0
				],
				targetYWorldM: joint.bottom,
				outlineAreaM2: area,
				sourceStockIndices: component.mesh.userData?.turretRimComponentReceipt?.sourceStockIndices ?? [],
				sourceCuttersAtSeat: sourceCuttersAtSeat(memberIndex, component.mesh.userData?.turretRimComponentReceipt?.sourceStockIndices ?? [], joint.bottom, joint.outline),
				positiveSourceSeatSurfaceAreaM2: baseArea,
				positiveReceiverSeatSurfaceAreaM2: receiverArea,
				actualPositiveSeatSurfaceAreaM2: positiveContactAreaM2,
				sourceHorizontalFaceAreaM2: sourcePatches.areaM2,
				sourceOppositeHorizontalFaceAreaM2: sourceOppositePatches.areaM2,
				receiverHorizontalFaceAreaM2: receiverPatches.areaM2,
				receiverComponentContacts,
				sourceOrientationIsGravitySupport: role === "upper",
				fiveMmDisplacementWorldM: [
					0,
					displacementM,
					0
				],
				fiveMmRemainingSourceSeatSurfaceAreaM2: negativeArea,
				sourceSeatCoveredAfter5mm: negative.covered === true
			};
			diagnostic.fiveMmRemainingContactSurfaceAreaM2 = fiveMmRemainingContactAreaM2;
			seatSurfaceDiagnostics.push(diagnostic);
			if (role === "lower") {
				intermemberContacts.push(diagnostic);
				continue;
			}
			const rejected = negative.covered !== true && fiveMmRemainingContactAreaM2 === 0;
			if (!base.covered || !receiverCoverage.covered || !(positiveContactAreaM2 > 0)) continue;
			const row = {
				kind: "corner-lap",
				memberIndex,
				componentIndex: component.componentIndex,
				jointIndex,
				role,
				receiverMemberIndex,
				outlineAreaM2: area,
				baseUncoveredAreaM2: base.uncoveredArea ?? null,
				positiveSourceSeatSurfaceAreaM2: baseArea,
				positiveReceiverSeatSurfaceAreaM2: receiverArea,
				actualPositiveSeatSurfaceAreaM2: positiveContactAreaM2,
				fiveMmRemainingContactSurfaceAreaM2: fiveMmRemainingContactAreaM2,
				displacementM: [
					0,
					displacementM,
					0
				],
				negativeRejected: rejected,
				negativeUncoveredAreaM2: negative.uncoveredArea ?? null,
				fiveMmRemainingSourceSeatSurfaceAreaM2: negativeArea,
				receiverIds: receiverMeshes.map((mesh) => mesh.uuid),
				receiverComponentContacts,
				receiverPathToCarrier: false
			};
			addSeat(component, row);
			negatives.push(row);
			if (!receiverComponentContacts.length) findings.push({
				kind: "rim-component-seat-has-no-actual-receiver-component",
				memberIndex,
				componentIndex: component.componentIndex,
				jointIndex,
				receiverMemberIndex
			});
			else for (const contact of receiverComponentContacts) addSupportEdge(component.node, contact.node);
			if (!rejected) findings.push({
				kind: "rim-component-seat-survives-5mm-negative",
				memberIndex,
				componentIndex,
				jointIndex,
				role
			});
		}
	}
	for (let crossLapIndex = 0; crossLapIndex < (crossLapPlan?.rows?.length ?? 0); crossLapIndex++) {
		const joint = crossLapPlan.rows[crossLapIndex], memberIndex = joint.memberIndex, beamIndex = joint.beamIndex, sourceMeshes = rimMeshesByOwner[memberIndex] ?? [], receiverMeshes = carrierMeshesByOwner[beamIndex] ?? [], y = joint.seatY, outline = joint.outline, footprint = { outline }, options = { heightTolerance: 5e-4 }, area = footprintAreaM2(outline), sourceCoverage = prepareFloorCoverage(sourceMeshes, y, {
			...options,
			normalDirection: -1
		})(footprint), receiverCoverage = prepareFloorCoverage(receiverMeshes, y, {
			...options,
			normalDirection: 1
		})(footprint), sourcePatches = horizontalPatches(sourceMeshes, y, -1, outline), receiverRows = receiverPatchRows(receiverMeshes, y, 1, outline, `carrier-${beamIndex}`), receiverPatches = {
			patches: receiverRows.flatMap((row) => row.patches.patches),
			areaM2: receiverRows.reduce((sum, row) => sum + row.patches.areaM2, 0)
		}, actualPositiveContactAreaM2 = sharedPatchAreaM2(sourcePatches.patches, receiverPatches.patches), shiftedSources = sourceMeshes.map((mesh, index) => detachedMeshCopy(mesh, {
			name: `rim-${memberIndex}-crosslap-${crossLapIndex}-component-${index}-5mm-negative`,
			verticalOffsetM: .005
		})), negativeCoverage = prepareFloorCoverage(shiftedSources, y, {
			...options,
			normalDirection: -1
		})(footprint), fiveMmRemainingContactSurfaceAreaM2 = sharedPatchAreaM2(horizontalPatches(shiftedSources, y, -1, outline).patches, receiverPatches.patches), negativeRejected = negativeCoverage.covered !== true && fiveMmRemainingContactSurfaceAreaM2 === 0, totalDiagnostic = {
			kind: "carrier-cross-lap",
			memberIndex,
			facet: joint.facet,
			beamIndex,
			carrierRole: joint.carrierRole,
			crossLapIndex,
			receiverIds: receiverMeshes.map(meshIdentity),
			sourceIds: sourceMeshes.map(meshIdentity),
			seatNormalWorld: [
				0,
				-1,
				0
			],
			receiverNormalWorld: [
				0,
				1,
				0
			],
			targetYWorldM: y,
			outlineAreaM2: area,
			plannedPositiveAreaM2: joint.actualPlanAreaM2,
			positiveSourceSeatSurfaceAreaM2: measuredAreaM2(sourceCoverage, area),
			positiveReceiverSeatSurfaceAreaM2: measuredAreaM2(receiverCoverage, area),
			actualPositiveSeatSurfaceAreaM2: actualPositiveContactAreaM2,
			sourceHorizontalFaceAreaM2: sourcePatches.areaM2,
			receiverHorizontalFaceAreaM2: receiverPatches.areaM2,
			receiverComponentContacts: receiverRows.map((row) => ({
				node: row.node,
				componentId: row.componentId,
				meshUuid: row.mesh.uuid,
				areaM2: sharedPatchAreaM2(sourcePatches.patches, row.patches.patches)
			})).filter((row) => row.areaM2 > 0),
			remainingMemberDepthM: joint.memberRemainingDepthM,
			remainingCarrierDepthM: joint.carrierRemainingDepthM,
			minimumRestM: joint.minimumRestM,
			fiveMmDisplacementWorldM: [
				0,
				.005,
				0
			],
			fiveMmRemainingContactSurfaceAreaM2,
			negativeRejected
		};
		seatSurfaceDiagnostics.push(totalDiagnostic);
		if (!sourceCoverage.covered || !receiverCoverage.covered || !(actualPositiveContactAreaM2 > 0) || !totalDiagnostic.receiverComponentContacts.length) {
			findings.push({
				kind: "rim-cross-lap-seat-not-fully-covered-or-unpaired",
				memberIndex,
				beamIndex,
				crossLapIndex,
				sourceCoverage,
				receiverCoverage,
				actualPositiveContactAreaM2,
				receiverComponentContacts: totalDiagnostic.receiverComponentContacts
			});
			continue;
		}
		if (!negativeRejected) findings.push({
			kind: "rim-cross-lap-seat-survives-5mm-negative",
			memberIndex,
			beamIndex,
			crossLapIndex,
			remainingContactAreaM2: fiveMmRemainingContactSurfaceAreaM2,
			negativeCoverage
		});
		for (const component of components.filter((row) => row.memberIndex === memberIndex)) {
			const componentPatches = horizontalPatches([component.mesh], y, -1, outline), componentContacts = receiverRows.map((row) => ({
				node: row.node,
				componentId: row.componentId,
				meshUuid: row.mesh.uuid,
				areaM2: sharedPatchAreaM2(componentPatches.patches, row.patches.patches)
			})).filter((row) => row.areaM2 > 0);
			if (!componentContacts.length) continue;
			const componentRemainingContact = sharedPatchAreaM2(horizontalPatches([detachedMeshCopy(component.mesh, {
				name: `rim-${memberIndex}-component-${component.componentIndex}-crosslap-${crossLapIndex}-5mm-negative`,
				verticalOffsetM: .005
			})], y, -1, outline).patches, receiverPatches.patches), componentNegativeRejected = componentRemainingContact === 0, row = {
				kind: "carrier-cross-lap",
				memberIndex,
				componentIndex: component.componentIndex,
				crossLapIndex,
				beamIndex,
				carrierRole: joint.carrierRole,
				outlineAreaM2: area,
				positiveSourceSeatSurfaceAreaM2: componentPatches.areaM2,
				positiveReceiverSeatSurfaceAreaM2: measuredAreaM2(receiverCoverage, area),
				actualPositiveSeatSurfaceAreaM2: sharedPatchAreaM2(componentPatches.patches, receiverPatches.patches),
				receiverComponentContacts: componentContacts,
				sourceHorizontalFaceAreaM2: componentPatches.areaM2,
				receiverHorizontalFaceAreaM2: receiverPatches.areaM2,
				sourceOrientationIsGravitySupport: true,
				targetYWorldM: y,
				remainingMemberDepthM: joint.memberRemainingDepthM,
				remainingCarrierDepthM: joint.carrierRemainingDepthM,
				minimumRestM: joint.minimumRestM,
				displacementM: [
					0,
					.005,
					0
				],
				fiveMmRemainingContactSurfaceAreaM2: componentRemainingContact,
				negativeRejected: componentNegativeRejected,
				receiverPathToCarrier: true
			};
			seatSurfaceDiagnostics.push({
				...row,
				source: meshIdentity(component.mesh),
				receiverIds: receiverMeshes.map(meshIdentity)
			});
			if (!(row.actualPositiveSeatSurfaceAreaM2 > 0)) continue;
			addSeat(component, row);
			negatives.push(row);
			for (const contact of componentContacts) {
				carrierTerminals.add(contact.node);
				addSupportEdge(component.node, contact.node);
			}
			if (!componentNegativeRejected) findings.push({
				kind: "rim-component-cross-lap-survives-5mm-negative",
				memberIndex,
				componentIndex: component.componentIndex,
				beamIndex,
				crossLapIndex,
				remainingContactAreaM2: componentRemainingContact
			});
		}
	}
	for (const link of model.links) {
		const tenon = (model.rims[link.memberIndex]?.recipe)?.stocks?.[link.tenonIndex];
		if (!tenon) {
			findings.push({
				kind: "rim-component-tenon-recipe-missing",
				memberIndex: link.memberIndex,
				tenonIndex: link.tenonIndex
			});
			continue;
		}
		const ownerMeshes = rimMeshesByOwner[link.memberIndex] ?? [], receiverMeshes = carrierMeshesByOwner[link.beamIndex] ?? [], first = ownerMeshes[0];
		if (!first || !receiverMeshes.length) {
			findings.push({
				kind: "rim-component-tenon-owner-missing",
				memberIndex: link.memberIndex,
				beamIndex: link.beamIndex
			});
			continue;
		}
		const localY = first.matrixWorld.elements[5] > 0 ? tenon.bottom : tenon.top, points = (tenon.bearingOutline ?? tenon.outline).map((point) => new Vector3(point[0], localY, point[1]).applyMatrix4(first.matrixWorld)), y = points[0].y, outline = points.map((point) => [point.x, point.z]), footprint = { outline }, options = { heightTolerance: 5e-4 }, area = footprintAreaM2(outline), receiver = prepareFloorCoverage(receiverMeshes, y, options)(footprint), shiftedReceivers = receiverMeshes.map((mesh) => detachedMeshCopy(mesh, {
			name: `carrier-${link.beamIndex}-5mm-tenon-negative`,
			verticalOffsetM: .005
		})), negative = prepareFloorCoverage(shiftedReceivers, y, options)(footprint), receiverArea = measuredAreaM2(receiver, area), negativeArea = measuredAreaM2(negative, area), receiverRows = receiverPatchRows(receiverMeshes, y, 1, outline, `carrier-${link.beamIndex}`), receiverPatches = {
			patches: receiverRows.flatMap((row) => row.patches.patches),
			areaM2: receiverRows.reduce((sum, row) => sum + row.patches.areaM2, 0)
		}, negativeReceiverPatches = horizontalPatches(shiftedReceivers, y, 1, outline), matches = [];
		for (const component of components.filter((row) => row.memberIndex === link.memberIndex)) {
			const underside = prepareFloorCoverage([component.mesh], y, {
				...options,
				normalDirection: -1
			})(footprint);
			const undersideArea = measuredAreaM2(underside, area), sourceSeatPatches = horizontalPatches([component.mesh], y, -1, outline), sourceOppositeSeatPatches = horizontalPatches([component.mesh], y, 1, outline), diagnostic = {
				kind: "carrier-tenon",
				memberIndex: link.memberIndex,
				componentIndex: component.componentIndex,
				source: meshIdentity(component.mesh),
				sourceStockIndex: link.tenonIndex,
				receiverOwnerId: `carrier-${link.beamIndex}`,
				receiverIds: receiverMeshes.map(meshIdentity),
				seatNormalWorld: [
					0,
					-1,
					0
				],
				receiverNormalWorld: [
					0,
					1,
					0
				],
				targetYWorldM: y,
				outlineAreaM2: area,
				sourceStockIndices: component.mesh.userData?.turretRimComponentReceipt?.sourceStockIndices ?? [],
				sourceCuttersAtSeat: sourceCuttersAtSeat(link.memberIndex, component.mesh.userData?.turretRimComponentReceipt?.sourceStockIndices ?? [], y, outline),
				positiveSourceSeatSurfaceAreaM2: undersideArea,
				positiveReceiverSeatSurfaceAreaM2: receiverArea,
				sourceHorizontalFaceAreaM2: sourceSeatPatches.areaM2,
				sourceOppositeHorizontalFaceAreaM2: sourceOppositeSeatPatches.areaM2,
				receiverHorizontalFaceAreaM2: receiverPatches.areaM2,
				actualPositiveSeatSurfaceAreaM2: sharedPatchAreaM2(sourceSeatPatches.patches, receiverPatches.patches),
				receiverComponentContacts: receiverRows.map((row) => ({
					node: row.node,
					componentId: row.componentId,
					meshUuid: row.mesh.uuid,
					areaM2: sharedPatchAreaM2(sourceSeatPatches.patches, row.patches.patches)
				})).filter((row) => row.areaM2 > 0),
				sourceOrientationIsGravitySupport: true,
				fiveMmDisplacementWorldM: [
					0,
					.005,
					0
				],
				fiveMmRemainingReceiverSeatSurfaceAreaM2: negativeArea,
				receiverSeatCoveredAfter5mm: negative.covered === true
			};
			diagnostic.fiveMmRemainingContactSurfaceAreaM2 = sharedPatchAreaM2(sourceSeatPatches.patches, negativeReceiverPatches.patches);
			seatSurfaceDiagnostics.push(diagnostic);
			const componentContacts = receiverRows.map((row) => ({
				node: row.node,
				componentId: row.componentId,
				meshUuid: row.mesh.uuid,
				areaM2: sharedPatchAreaM2(sourceSeatPatches.patches, row.patches.patches)
			})).filter((row) => row.areaM2 > 0);
			if (underside.covered && receiver.covered && componentContacts.length) matches.push({
				component,
				underside,
				undersideArea,
				sourceSeatPatches,
				componentContacts
			});
		}
		if (!matches.length) {
			findings.push({
				kind: "rim-component-tenon-seat-missing",
				memberIndex: link.memberIndex,
				beamIndex: link.beamIndex,
				tenonIndex: link.tenonIndex,
				targetYWorldM: y,
				seatNormalWorld: [
					0,
					-1,
					0
				],
				receiverIds: receiverMeshes.map((mesh) => mesh.uuid),
				receiver,
				receiverFiveMm: negative,
				candidateComponents: components.filter((row) => row.memberIndex === link.memberIndex).map((row) => ({
					componentIndex: row.componentIndex,
					sourceStockIndices: row.mesh.userData?.turretRimComponentReceipt?.sourceStockIndices ?? null,
					sourceUuid: row.mesh.uuid,
					sourceYBoundsWorldM: worldYBounds(row.mesh)
				}))
			});
			continue;
		}
		for (const { component, underside, undersideArea, sourceSeatPatches, componentContacts } of matches) {
			const row = {
				kind: "carrier-tenon",
				memberIndex: link.memberIndex,
				componentIndex: component.componentIndex,
				beamIndex: link.beamIndex,
				tenonIndex: link.tenonIndex,
				baseUncoveredAreaM2: underside.uncoveredArea ?? null,
				positiveSourceSeatSurfaceAreaM2: undersideArea,
				positiveReceiverSeatSurfaceAreaM2: receiverArea,
				actualPositiveSeatSurfaceAreaM2: sharedPatchAreaM2(sourceSeatPatches.patches, receiverPatches.patches),
				receiverComponentContacts: componentContacts,
				receiverUncoveredAreaM2: receiver.uncoveredArea ?? null,
				displacementM: [
					0,
					.005,
					0
				],
				negativeReceiverCoveredAfter5mm: negative.covered === true,
				negativeUncoveredAreaM2: negative.uncoveredArea ?? null,
				fiveMmRemainingReceiverSeatSurfaceAreaM2: negativeArea,
				fiveMmRemainingContactSurfaceAreaM2: sharedPatchAreaM2(horizontalPatches([component.mesh], y, -1, outline).patches, negativeReceiverPatches.patches),
				receiverIds: receiverMeshes.map((mesh) => mesh.uuid),
				receiverPathToCarrier: true
			};
			addSeat(component, row);
			negatives.push(row);
			carrierTerminals.add(component.node);
			row.negativeGateInputs = {
				receiverCovered: negative.covered === true,
				remainingContactM2: row.fiveMmRemainingContactSurfaceAreaM2,
				contactIsExactlyZero: row.fiveMmRemainingContactSurfaceAreaM2 === 0,
				contactIsFinite: Number.isFinite(row.fiveMmRemainingContactSurfaceAreaM2)
			};
			row.negativeRejected = !row.negativeGateInputs.receiverCovered && row.negativeGateInputs.contactIsExactlyZero;
			if (!row.negativeRejected) findings.push({
				kind: "rim-component-tenon-survives-5mm-negative",
				memberIndex: link.memberIndex,
				componentIndex: component.componentIndex,
				beamIndex: link.beamIndex
			});
		}
	}
	for (const row of seats) if (row.kind === "corner-lap") row.receiverPathToCarrier = (row.receiverComponentContacts ?? []).some((contact) => reachesCarrier(contact.node));
	for (const component of components) if (!reachesCarrier(component.node)) findings.push({
		kind: "rim-component-has-no-directed-gravity-support-path",
		memberIndex: component.memberIndex,
		componentIndex: component.componentIndex,
		componentId: component.mesh.userData?.turretRimComponentId ?? null,
		source: meshIdentity(component.mesh),
		directGravitySeatCount: component.seats.length,
		upwardIntermemberContactCount: intermemberContacts.filter((row) => row.memberIndex === component.memberIndex && row.componentIndex === component.componentIndex).length,
		candidateSeatSurfaces: seatSurfaceDiagnostics.filter((row) => row.memberIndex === component.memberIndex && row.componentIndex === component.componentIndex)
	});
	return {
		passed: findings.length === 0,
		components: components.map(({ memberIndex, componentIndex, mesh, seats: rows }) => ({
			memberIndex,
			componentIndex,
			componentId: mesh.userData?.turretRimComponentId ?? null,
			componentVolumeM3: mesh.userData?.turretRimComponentReceipt?.signedVolumeM3 ?? null,
			sourceProfileStockCount: mesh.userData?.turretRimComponentReceipt?.sourceProfileStockCount ?? null,
			cornerStockCount: mesh.userData?.turretRimComponentReceipt?.cornerStockCount ?? null,
			sourceStockIndices: mesh.userData?.turretRimComponentReceipt?.sourceStockIndices ?? null,
			sourceStockGroups: model.rims[memberIndex]?.stockGroups ?? null,
			sourceStockContactMeasurements: model.rims[memberIndex]?.stockContactMeasurements ?? [],
			sourceStockProvenance: mesh.userData?.turretRimComponentReceipt?.sourceStockProvenance ?? null,
			sourceFrame: mesh.userData?.turretRimComponentReceipt?.sourceFrame ?? null,
			planFacet: mesh.userData?.turretRimPlan?.facet ?? null,
			planParts: mesh.userData?.turretRimPlan?.parts ?? null,
			sourceShellPassed: mesh.userData?.turretRimComponentReceipt?.shellPassed === true,
			sourceAttributesPassed: mesh.userData?.turretRimComponentReceipt?.bodyContractPassed === true,
			seatCount: rows.length,
			seatRows: rows,
			supportPathToCarrier: reachesCarrier(`rim:${mesh.userData?.turretRimComponentId ?? mesh.uuid}`)
		})),
		seats,
		negatives,
		intermemberContacts,
		seatSurfaceDiagnostics,
		findings,
		directedSupportGraph: [...supportGraph].map(([sourceNode, targets]) => ({
			sourceNode,
			targets: [...targets]
		})),
		carrierTerminals: [...carrierTerminals],
		limitations: "Each emitted physical component needs a downward-facing source seat, full opposite-facing receiver coverage, positive measured common area, and a directed component-level path to a carrier. Upward-facing contacts are diagnostics only. Each accepted seat also needs a rejected 5 mm negative with zero remaining paired contact."
	};
}
function auditMacroCarrierTenon(member, receiverMeshes, recipe, { receiverIsMacro = false } = {}) {
	const findings = [], tenonIndex = recipe?.tenonIndex ?? 1, tenon = recipe?.stocks?.[tenonIndex];
	if (!tenon || !Number.isInteger(tenonIndex) || tenonIndex < 0 || tenonIndex >= recipe.stocks.length) return { findings: [{ kind: "tenon-unsupported-recipe" }] };
	if (!receiverMeshes?.length) return { findings: [{ kind: "tenon-receiver-missing" }] };
	if (!receiverIsMacro) for (const receiver of receiverMeshes) {
		const verified = verifiedMachinedStock(receiver);
		if (verified.issue) findings.push({
			kind: "tenon-unverified-stock",
			role: "receiver",
			issue: verified.issue
		});
	}
	const localY = member.matrixWorld.elements[5] > 0 ? tenon.bottom : tenon.top, points = (tenon.bearingOutline ?? tenon.outline).map((point) => new Vector3(point[0], localY, point[1]).applyMatrix4(member.matrixWorld)), y = points[0].y, outline = points.map((point) => [point.x, point.z]), options = { heightTolerance: 5e-4 }, footprint = { outline }, underside = prepareFloorCoverage([member], y, {
		...options,
		normalDirection: -1
	})(footprint), bearing = prepareFloorCoverage(receiverMeshes, y, options)(footprint);
	if (!underside.covered) findings.push({
		kind: "tenon-underside-missing",
		...underside
	});
	if (!bearing.covered) findings.push({
		kind: "tenon-seat-missing",
		...bearing
	});
	return {
		findings,
		underside,
		bearing,
		y,
		outline,
		limitations: "Actual generated carrier underside and current receiver top coverage; the macro source profile is audited by its separate closed-shell and material ledger."
	};
}
function auditMacroDependentCarrierSeats(original, replacement, meshes) {
	const findings = [];
	for (const member of meshes.filter((mesh) => mesh !== original && mesh.userData.tenonConnection?.receiverId === original.uuid)) {
		const originalSeat = auditTenonSeat(member, original);
		if (originalSeat.findings.length) {
			findings.push(...originalSeat.findings.map((row) => ({
				...row,
				memberId: member.uuid,
				stage: "before-source-evolution"
			})));
			continue;
		}
		const recipe = member.userData.machiningPlan, tenonIndex = recipe?.tenonIndex ?? 1, tenon = recipe?.stocks?.[tenonIndex];
		if (!tenon) {
			findings.push({
				kind: "dependent-tenon-unsupported-recipe",
				memberId: member.uuid
			});
			continue;
		}
		const localY = member.matrixWorld.elements[5] > 0 ? tenon.bottom : tenon.top, points = tenon.outline.map((point) => new Vector3(point[0], localY, point[1]).applyMatrix4(member.matrixWorld)), y = points[0].y, outline = points.map((point) => [point.x, point.z]), coverage = prepareFloorCoverage([replacement], y, { heightTolerance: 5e-4 })({ outline });
		if (!coverage.covered) findings.push({
			kind: "dependent-tenon-receiver-after-source-evolution-missing",
			memberId: member.uuid,
			uncoveredAreaM2: coverage.uncoveredArea ?? null
		});
	}
	return findings;
}
const macroRimTenonDepthM = .04;
const macroRimMinimumRestM = .04;
const macroRimHeadExtensionM = .08;
const macroRimCommonDatumGridM = 1e-6;
const macroRimSideFitClearanceM = 5e-4;
const macroRimNativeCollisionGateM3 = 1e-9;
function qualifyCurrentTurretSillRimFit(group, { sill, floorIdx, y, uncoveredPolygons } = {}) {
	const report = group.userData.turretRimJoinery, binding = turretRimProducerReceipts.get(report);
	if (binding?.group !== group || binding.report !== report || binding.findings.length || !sill?.isMesh || group.getObjectByProperty("uuid", sill.uuid) !== sill || !Number.isFinite(y) || !uncoveredPolygons?.length) return null;
	const applies = report.applied.filter((row) => row.floorIdx === floorIdx && row.sourceProfileAudit?.componentSeatAudit?.passed === true && row.sourceProfileAudit?.allActualFiveMillimetreReceiverNegativesRejected === true);
	if (applies.length !== 1) return null;
	const [{ id, sourceProfileAudit: profile }] = applies, rounding = profile.maximumWorldCoordinateRoundingM;
	if (profile.sourceProfileSideFitClearanceM !== macroRimSideFitClearanceM || profile.commonSourceProfileDatumGridM !== macroRimCommonDatumGridM || !Number.isFinite(rounding) || rounding < 0 || rounding > macroRimCommonDatumGridM) return null;
	const bandM = 501e-6 + 2 * rounding, bounds = new Box3().setFromObject(sill, true).expandByScalar(bandM), rims = binding.afterRows.map((row) => row.mesh).filter((mesh) => mesh.userData.kind === "randwechsel" && mesh.userData.turretRimOwnerId?.startsWith(id + ":rim-facet-") && group.getObjectByProperty("uuid", mesh.uuid) === mesh && bounds.intersectsBox(new Box3().setFromObject(mesh, true))).map((mesh) => ({
		mesh,
		facet: mesh.userData.turretRimPlan.facet,
		profiles: topTriangles(mesh, { allLevels: true }).filter((face) => Math.abs(face.y - y) <= macroRimCommonDatumGridM + 2 * rounding).flatMap((face) => offsetSpatialProfiles(face.outline, bandM))
	})), sum = (pieces) => pieces.reduce((total, piece) => total + footprintAreaM2(piece), 0), matchedRimPairs = [];
	let remaining = uncoveredPolygons.slice();
	for (let i = 0; i < rims.length; i++) for (let j = i + 1; j < rims.length; j++) {
		const a = rims[i], b = rims[j], distance = Math.abs(a.facet - b.facet);
		if (distance !== 1 && distance !== 7) continue;
		const previous = sum(remaining);
		for (const first of a.profiles) for (const second of b.profiles) {
			const common = intersectConvex(first, second);
			if (common.length >= 3 && footprintAreaM2(common) > 0) remaining = remaining.flatMap((piece) => subtractConvex(piece, common));
		}
		const qualifiedAreaM2 = previous - sum(remaining);
		if (qualifiedAreaM2 > 0) matchedRimPairs.push({
			rimUuids: [a.mesh.uuid, b.mesh.uuid],
			facets: [a.facet, b.facet],
			qualifiedAreaM2
		});
	}
	const unexplainedAreaM2 = sum(remaining);
	return {
		schema: "actual-rim-side-fit-under-fitted-sill-v1",
		passed: matchedRimPairs.length > 0 && unexplainedAreaM2 <= 1e-7,
		bandM,
		rawUncoveredAreaM2: sum(uncoveredPolygons),
		unexplainedAreaM2,
		matchedRimPairs
	};
}
function macroRimSpatialRecipe(recipe, { stockIndices = null, ignoreCuts = false } = {}) {
	const stocks = Array.isArray(recipe?.stocks) ? recipe.stocks : [recipe?.stocks], indices = stockIndices ?? stocks.map((_, index) => index);
	if (!stocks.length || !indices.length || indices.some((index) => !Number.isInteger(index) || index < 0 || index >= stocks.length)) throw Error("Macro rim Native CSG needs a complete positive stock roster");
	const asPrism = (prism, context) => {
		const signedArea = prism?.outline?.reduce((sum, a, index) => {
			const b = prism.outline[(index + 1) % prism.outline.length];
			return sum + a[0] * b[1] - a[1] * b[0];
		}, 0) / 2;
		if (!Number.isFinite(signedArea) || Math.abs(signedArea) < 1e-12) throw Error("Macro rim CSG has a nonpositive planar stock/cutter profile: " + JSON.stringify({
			context,
			signedArea,
			outline: prism?.outline,
			bottom: prism?.bottom,
			top: prism?.top,
			receiverEndCapDatumAxis: prism?.receiverEndCapDatumAxis
		}));
		return spatialRecipeFromPlanar({
			stocks: [prism],
			cuts: []
		});
	}, asCut = (cut, context) => {
		const cutter = asPrism(cut, context), roots = (cut.preservedTenonRootPrisms ?? []).filter((root) => root.top > root.bottom);
		return roots.length ? { difference: [cutter, { union: roots.map((root, index) => asPrism(root, {
			...context,
			role: "preserved-tenon-root",
			index
		})) }] } : cutter;
	};
	return { union: indices.map((index) => {
		const stock = stocks[index];
		if (!stock || !(stock.top > stock.bottom) || stock.outline?.length < 3) throw Error("Macro rim Native CSG received an invalid source stock");
		const cuts = ignoreCuts ? [] : (recipe.cuts ?? []).filter((cut) => !Array.isArray(cut.sourceStockIndexes) || cut.sourceStockIndexes.includes(index));
		return cuts.length ? { difference: [asPrism(stock, {
			role: "stock",
			index
		}), { union: cuts.map((cut, cutIndex) => asCut(cut, {
			role: "cut",
			stockIndex: index,
			cutIndex
		})) }] } : asPrism(stock, {
			role: "stock",
			index
		});
	}) };
}
function splitNativePhysicalMeshComponents(geometry, receipt, { groupIndex = 0, stockIndices = [] } = {}) {
	const position = geometry?.attributes?.position;
	if (receipt?.schema !== "spatial-native-physical-components-v1" || receipt.completeTrianglePartition !== true || receipt.componentVolumeSumExact !== true || receipt.allComponentsStrictPositive !== true || !(position?.array instanceof Float32Array) || position.itemSize !== 3 || position.count !== receipt.triangleCount * 3) throw Error("Native CSG output lacks a complete positive physical-shell roster");
	const covered = [];
	for (const row of receipt.components) for (const triangle of row.triangleOrdinals) covered.push(triangle);
	covered.sort((a, b) => a - b);
	if (covered.length !== receipt.triangleCount || covered.some((ordinal, index) => ordinal !== index)) throw Error("Native CSG physical-shell roster omits or duplicates an output triangle");
	const components = receipt.components.map((nativeRow, componentIndex) => {
		const component = new BufferGeometry();
		for (const [name, attribute] of Object.entries(geometry.attributes)) {
			if (attribute.array.constructor !== Float32Array) throw Error("Native CSG component split needs complete Float32 attributes");
			const values = [];
			for (const triangle of nativeRow.triangleOrdinals) for (let corner = 0; corner < 3; corner++) {
				const start = (triangle * 3 + corner) * attribute.itemSize;
				for (let axis = 0; axis < attribute.itemSize; axis++) values.push(attribute.array[start + axis]);
			}
			component.setAttribute(name, new Float32BufferAttribute(values, attribute.itemSize, attribute.normalized));
		}
		component.computeBoundingBox();
		component.computeBoundingSphere();
		const shell = auditFloat32RimShell(component), bodyContract = machinedStockAttributeContract({ geometry: component });
		if (!nativeRow.strictPositiveShell || !shell.passed || !bodyContract.passed) {
			component.dispose();
			throw Error("A Native CSG physical shell failed its Float32 closed-positive or PBR/UV audit: " + JSON.stringify({
				nativeComponentIndex: componentIndex,
				nativeStrictPositive: nativeRow.strictPositiveShell,
				shell: {
					passed: shell.passed,
					closed: shell.closed,
					positive: shell.positive,
					openOrMiswoundEdgeCount: shell.openOrMiswoundEdgeCount,
					edges: shell.openOrMiswoundEdges?.slice(0, 3)
				},
				bodyContract
			}));
		}
		return {
			geometry: component,
			triangleIndices: Array.from(nativeRow.triangleOrdinals),
			triangleCount: nativeRow.triangleCount,
			componentIndex,
			groupIndex,
			stockIndices: [...stockIndices],
			shell,
			bodyContract,
			nativeVolumeM3: nativeRow.signedVolumeM3,
			nativeVolumeExactM3: nativeRow.signedVolumeExactM3
		};
	});
	return {
		components,
		split: components.length > 1,
		componentVolumeM3: components.reduce((sum, row) => sum + row.shell.signedVolumeM3, 0),
		nativeReceipt: receipt
	};
}
function macroRimSourceFaceContact(first, second) {
	const polygonArea = (outline) => outline.length < 3 ? 0 : Math.abs(outline.reduce((sum, point, index) => {
		const next = outline[(index + 1) % outline.length];
		return sum + point[0] * next[1] - point[1] * next[0];
	}, 0)) / 2, yOverlap = Math.min(first.top, second.top) - Math.max(first.bottom, second.bottom);
	let verticalFaceAreaM2 = 0, horizontalFaceAreaM2 = 0;
	if (yOverlap > 0) {
		const edge = sharedRimEdge(first.outline, second.outline);
		if (edge?.length > 0) verticalFaceAreaM2 = edge.length * yOverlap;
	}
	if (first.top === second.bottom || second.top === first.bottom) horizontalFaceAreaM2 = polygonArea(intersectConvex(first.outline, second.outline));
	return {
		verticalFaceAreaM2,
		horizontalFaceAreaM2,
		contactSurfaceAreaM2: verticalFaceAreaM2 + horizontalFaceAreaM2,
		yOverlapM: Math.max(0, yOverlap),
		sharedProfileEdgeLengthM: verticalFaceAreaM2 > 0 ? verticalFaceAreaM2 / yOverlap : null,
		horizontalContactY: first.top === second.bottom ? first.top : second.top === first.bottom ? second.top : null
	};
}
function groupMacroRimSourceStocks(recipe) {
	const stocks = Array.isArray(recipe?.stocks) ? recipe.stocks : [recipe?.stocks];
	if (!stocks.length || stocks.some((row) => !row)) throw Error("Native rim component grouping needs every current source stock");
	const natives = [], contacts = [], parent = stocks.map((_, index) => index), find = (index) => parent[index] === index ? index : parent[index] = find(parent[index]), join = (a, b) => {
		a = find(a);
		b = find(b);
		if (a !== b) parent[Math.max(a, b)] = Math.min(a, b);
	};
	try {
		for (let index = 0; index < stocks.length; index++) natives.push(spatialStock(macroRimSpatialRecipe(recipe, {
			stockIndices: [index],
			ignoreCuts: true
		}), { retainNative: true }));
		for (let first = 0; first < natives.length; first++) for (let second = first + 1; second < natives.length; second++) {
			let overlap = null;
			try {
				overlap = natives[first].native.intersect(natives[second].native);
				const status = overlap.status(), volumeM3 = overlap.volume();
				if (status !== "NoError" || !Number.isFinite(volumeM3) || volumeM3 < -1e-9) throw Error("Native source-stock component intersection failed its unchanged gate: " + JSON.stringify({
					first,
					second,
					status,
					volumeM3,
					collisionGateM3: macroRimNativeCollisionGateM3
				}));
				const faceContact = macroRimSourceFaceContact(stocks[first], stocks[second]);
				contacts.push({
					firstStockIndex: first,
					secondStockIndex: second,
					status,
					overlapVolumeM3: volumeM3,
					...faceContact,
					collisionGateM3: macroRimNativeCollisionGateM3,
					classification: volumeM3 > macroRimNativeCollisionGateM3 ? "positive-source-overlap-unioned" : faceContact.contactSurfaceAreaM2 > 0 ? "positive-finite-source-face-contact-unioned" : "within-existing-1e-9-m3-gate-without-finite-face-contact-separated"
				});
				if (volumeM3 > macroRimNativeCollisionGateM3 || faceContact.contactSurfaceAreaM2 > 0) join(first, second);
			} finally {
				overlap?.delete();
			}
		}
		const groups = /* @__PURE__ */ new Map();
		for (let index = 0; index < stocks.length; index++) {
			const root = find(index), rows = groups.get(root) ?? [];
			rows.push(index);
			groups.set(root, rows);
		}
		return {
			groups: [...groups.values()].sort((a, b) => a[0] - b[0]),
			contacts
		};
	} finally {
		for (const row of natives) row.native.delete();
	}
}
function auditFloat32RimShell(geometry) {
	const p = geometry?.attributes?.position, n = geometry?.attributes?.normal;
	if (!p || !(p.array instanceof Float32Array) || p.itemSize !== 3 || p.count < 12 || p.count % 3 || geometry.index) return {
		passed: false,
		closed: false,
		positive: false,
		triangleCount: 0,
		issue: "incomplete-float32-triangle-source"
	};
	const pointAt = (index) => [
		p.getX(index),
		p.getY(index),
		p.getZ(index)
	], origin = [
		0,
		1,
		2
	].map((axis) => {
		let lo = Infinity, hi = -Infinity;
		for (let i = 0; i < p.count; i++) {
			const value = p.getComponent(i, axis);
			lo = Math.min(lo, value);
			hi = Math.max(hi, value);
		}
		return (lo + hi) / 2;
	}), edgeRows = /* @__PURE__ */ new Map(), key = (point) => point.join(","), cross3 = (a, b) => [
		a[1] * b[2] - a[2] * b[1],
		a[2] * b[0] - a[0] * b[2],
		a[0] * b[1] - a[1] * b[0]
	], dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
	let signedVolume = 0;
	for (let i = 0; i < p.count; i += 3) {
		const points = [
			pointAt(i),
			pointAt(i + 1),
			pointAt(i + 2)
		];
		if (points.some((point) => !point.every(Number.isFinite))) return {
			passed: false,
			closed: false,
			positive: false,
			triangleCount: i / 3,
			issue: "nonfinite-float32-source"
		};
		const local = points.map((point) => point.map((value, axis) => value - origin[axis]));
		signedVolume += dot3(local[0], cross3(local[1], local[2])) / 6;
		for (let edge = 0; edge < 3; edge++) {
			const a = key(points[edge]), b = key(points[(edge + 1) % 3]), forward = a < b, edgeKeyValue = forward ? `${a}|${b}` : `${b}|${a}`, row = edgeRows.get(edgeKeyValue) ?? {
				count: 0,
				direction: 0,
				uses: []
			};
			row.count++;
			row.direction += forward ? 1 : -1;
			row.uses.push({
				triangle: i / 3,
				from: points[edge],
				to: points[(edge + 1) % 3],
				trianglePoints: points,
				normal: n ? [
					n.getX(i),
					n.getY(i),
					n.getZ(i)
				] : null
			});
			edgeRows.set(edgeKeyValue, row);
		}
	}
	const openRows = [...edgeRows].filter(([, row]) => row.count !== 2 || row.direction !== 0), closed = openRows.length === 0, positive = Number.isFinite(signedVolume) && signedVolume > 0;
	return {
		passed: closed && positive,
		closed,
		positive,
		triangleCount: p.count / 3,
		openOrMiswoundEdgeCount: openRows.length,
		openOrMiswoundEdges: openRows.slice(0, 12).map(([edge, row]) => ({
			edge,
			count: row.count,
			direction: row.direction,
			uses: row.uses.slice(0, 4)
		})),
		signedVolumeM3: signedVolume
	};
}
function profileF32RoundingM(recipes, beams, members, corners) {
	const values = [];
	for (const recipe of recipes) for (const prism of [...Array.isArray(recipe.stocks) ? recipe.stocks : [recipe.stocks], ...recipe.cuts ?? []]) values.push(prism.bottom, prism.top, ...prism.outline.flat());
	for (const beam of beams) values.push(...beam.outline.flat(), ...beam.a, ...beam.b);
	for (const member of members) for (const outline of member.parts) values.push(...outline.flat());
	for (const row of corners.joints) values.push(row.bottom, row.top, ...row.outline.flat());
	return Math.max(0, ...values.map((value) => Math.abs(value - Math.fround(value))));
}
function macroRimCoordinateFrame(recipes, anchorWorld = null, axisWorldXZ = null) {
	const prisms = recipes.flatMap((recipe) => [...Array.isArray(recipe.stocks) ? recipe.stocks : [recipe.stocks], ...recipe.cuts ?? []]), xs = prisms.flatMap((prism) => prism.outline.map((point) => point[0])), zs = prisms.flatMap((prism) => prism.outline.map((point) => point[1])), ys = prisms.flatMap((prism) => [prism.bottom, prism.top]), bounds = {
		min: [
			Math.min(...xs),
			Math.min(...ys),
			Math.min(...zs)
		],
		max: [
			Math.max(...xs),
			Math.max(...ys),
			Math.max(...zs)
		]
	};
	if (![...bounds.min, ...bounds.max].every(Number.isFinite)) throw Error("Macro rim source profile has no finite shared coordinate bounds");
	const magnitude = Math.hypot(...axisWorldXZ ?? [1, 0]), axis = magnitude > 0 ? [(axisWorldXZ ?? [1, 0])[0] / magnitude, (axisWorldXZ ?? [1, 0])[1] / magnitude] : [1, 0], perpendicular = [-axis[1], axis[0]], projected = prisms.flatMap((prism) => prism.outline.map((point) => [point[0] * axis[0] + point[1] * axis[1], point[0] * perpendicular[0] + point[1] * perpendicular[1]])), projectedBounds = {
		min: [
			Math.min(...projected.map((point) => point[0])),
			Math.min(...ys),
			Math.min(...projected.map((point) => point[1]))
		],
		max: [
			Math.max(...projected.map((point) => point[0])),
			Math.max(...ys),
			Math.max(...projected.map((point) => point[1]))
		]
	}, midpoint = projectedBounds.min.map((value, index) => (value + projectedBounds.max[index]) / 2), originWorld = anchorWorld?.length === 3 && anchorWorld.every(Number.isFinite) ? [...anchorWorld] : [
		axis[0] * midpoint[0] + perpendicular[0] * midpoint[2],
		midpoint[1],
		axis[1] * midpoint[0] + perpendicular[1] * midpoint[2]
	], originAxis = originWorld[0] * axis[0] + originWorld[2] * axis[1], originPerpendicular = originWorld[0] * perpendicular[0] + originWorld[2] * perpendicular[1], maximumLocalCoordinateM = Math.max(...projectedBounds.min.map((value, index) => Math.max(Math.abs(value - (index === 0 ? originAxis : index === 1 ? originWorld[1] : originPerpendicular)), Math.abs(projectedBounds.max[index] - (index === 0 ? originAxis : index === 1 ? originWorld[1] : originPerpendicular)))));
	return Object.freeze({
		schema: "macro-turret-rim-shared-local-source-frame-v1",
		originWorld: Object.freeze(originWorld),
		axisWorldXZ: Object.freeze(axis),
		perpendicularWorldXZ: Object.freeze(perpendicular),
		sourceBoundsWorld: Object.freeze({
			min: Object.freeze(bounds.min),
			max: Object.freeze(bounds.max)
		}),
		maximumLocalCoordinateM,
		originAuthority: anchorWorld ? "shared bounded local-coordinate origin" : "logical rim owner source-bounds centre",
		frameRule: "The full owner profile is emitted in its actual carrier-axis coordinate frame; diagonal profile faces share one local ordinate before Float32 encoding, then the mesh matrix restores the measured world frame."
	});
}
function macroRimActualReceiverEndCapDatum(carrier, receiver) {
	const plan = carrier?.userData?.turretGratPlan, face = plan?.receiverFace;
	if (!receiver?.isMesh || !Array.isArray(face) || face.length !== 2 || face.some((point) => !Array.isArray(point) || point.length !== 3 || !point.every(Number.isFinite))) throw Error("Macro rim source profile cannot bind the primary carrier’s actual receiver end-cap datum");
	receiver.updateWorldMatrix(true, false);
	carrier.updateWorldMatrix(true, false);
	const ranges = [
		0,
		1,
		2
	].map((axis) => Math.abs(face[1][axis] - face[0][axis])), horizontal = [0, 2].sort((a, b) => ranges[a] - ranges[b]);
	const axis = horizontal[0], crossAxis = horizontal[1];
	if (!(ranges[axis] <= 1e-9 && ranges[crossAxis] > 1e-4)) throw Error("Macro rim receiver face is not an independently measured cardinal end-cap plane");
	const target = (face[0][axis] + face[1][axis]) / 2, bounds = new Box3().setFromObject(receiver), coordinateM = [bounds.min.getComponent(axis), bounds.max.getComponent(axis)].sort((a, b) => Math.abs(a - target) - Math.abs(b - target))[0], position = receiver.geometry?.attributes?.position, index = receiver.geometry?.index, total = index?.count ?? position?.count ?? 0;
	if (!Number.isFinite(coordinateM) || Math.abs(coordinateM - target) > 1e-5) throw Error("Macro rim actual receiver cap is not the source-planned end face");
	const direction = new Vector3(plan.b[0] - plan.a[0], 0, plan.b[2] - plan.a[2]).normalize(), planeFaces = [];
	for (let i = 0; i + 2 < total; i += 3) {
		const vertices = [
			0,
			1,
			2
		].map((k) => new Vector3().fromBufferAttribute(position, index ? index.getX(i + k) : i + k).applyMatrix4(receiver.matrixWorld)), lo = Math.min(...vertices.map((point) => point.getComponent(axis))), hi = Math.max(...vertices.map((point) => point.getComponent(axis)));
		if (hi - lo > 1e-10 || Math.abs((lo + hi) / 2 - coordinateM) > 1e-9) continue;
		const edgeA = vertices[1].clone().sub(vertices[0]), edgeB = vertices[2].clone().sub(vertices[0]), normal = edgeA.cross(edgeB), twiceArea = normal.length();
		if (!(twiceArea > 1e-14)) continue;
		normal.multiplyScalar(1 / twiceArea);
		planeFaces.push({
			normal,
			areaM2: twiceArea / 2
		});
	}
	const normalSum = planeFaces.reduce((sum, row) => sum.addScaledVector(row.normal, row.areaM2), new Vector3()), faceAreaM2 = planeFaces.reduce((sum, row) => sum + row.areaM2, 0);
	if (planeFaces.length < 2 || !(faceAreaM2 > 1e-5) || normalSum.length() < faceAreaM2 * .9) throw Error("Macro rim receiver end cap has no complete actual triangle-face roster");
	normalSum.normalize();
	const expectedNormal = new Vector3();
	expectedNormal.setComponent(axis, Math.sign(normalSum.getComponent(axis)) || 1);
	if (Math.abs(normalSum.dot(expectedNormal)) < 1 - 1e-8 || expectedNormal.dot(direction) <= .25) throw Error("Macro rim actual receiver end-cap normal is not directed toward the primary carrier");
	const shoulderClearanceM = carrier.userData.tenonConnection?.modelDimensions?.shoulderClearanceM ?? 0;
	if (!Number.isFinite(shoulderClearanceM) || shoulderClearanceM < 0 || shoulderClearanceM > .001) throw Error("Macro rim primary carrier has no valid authored shoulder clearance");
	return Object.freeze({
		schema: "actual-macro-rim-carrier-receiver-end-cap-datum-v1",
		carrierSourceUuid: carrier.uuid,
		receiverSourceUuid: receiver.uuid,
		axis: axis === 0 ? "x" : axis === 2 ? "z" : "y",
		actualCoordinateM: coordinateM,
		plannedCoordinateM: target,
		plannedToActualShiftM: coordinateM - target,
		sharedGridM: macroRimCommonDatumGridM,
		shoulderClearanceM,
		faceTriangleCount: planeFaces.length,
		faceAreaM2,
		normalWorld: expectedNormal.toArray(),
		sourceFacePoints: face.map((point) => point.slice()),
		authority: "complete actual receiver Float32 boundary triangles and current tenon receiver binding"
	});
}
function nextFloat32Along(value, direction) {
	if (!Number.isFinite(value) || !Number.isFinite(direction) || direction === 0) throw Error("Invalid directed Float32 datum step");
	const buffer = /* @__PURE__ */ new ArrayBuffer(4), float = new Float32Array(buffer), bits = new Uint32Array(buffer);
	float[0] = value;
	if (!Number.isFinite(float[0])) throw Error("Receiver datum is outside the finite Float32 range");
	if (float[0] === 0) {
		bits[0] = direction > 0 ? 1 : 2147483649;
		return float[0];
	}
	const increments = direction > 0 === float[0] > 0 ? 1 : -1;
	bits[0] = bits[0] + increments >>> 0;
	return float[0];
}
function authorMacroRimReceiverEndCapSource(recipe, frame, datum) {
	if (!recipe || !Array.isArray(recipe.stocks) || recipe.stocks.length < 2 || !["x", "z"].includes(datum?.axis)) throw Error("Macro rim primary carrier cannot bind its actual receiver cap to both parent stock and integral tenon");
	const worldAxis = datum.axis === "x" ? 0 : 2, profileAxis = datum.axis === "x" ? 0 : 1, origin = frame.originWorld[worldAxis], normalSign = Math.sign(datum.normalWorld[worldAxis]);
	if (!normalSign) throw Error("Macro rim receiver cap has no signed local output direction");
	const fitEdge = (offsetM) => {
		const target = datum.actualCoordinateM + normalSign * offsetM, planned = datum.plannedCoordinateM + normalSign * offsetM;
		let localCoordinate = Math.fround(target - origin), worldCoordinate = origin + localCoordinate;
		if (normalSign * (worldCoordinate - target) <= 0) {
			localCoordinate = nextFloat32Along(localCoordinate, normalSign);
			worldCoordinate = origin + localCoordinate;
		}
		const clearanceM = normalSign * (worldCoordinate - target), plannedShiftM = worldCoordinate - planned;
		if (!(clearanceM > 0 && clearanceM <= 1e-6) || Math.abs(plannedShiftM) > macroRimCommonDatumGridM / 2) throw Error("Macro rim receiver end-cap datum is not represented by the nearest bounded outward Float32 coordinate");
		return {
			planned,
			localCoordinate,
			worldCoordinate,
			plannedShiftM
		};
	}, shoulder = fitEdge(datum.shoulderClearanceM), tenonRoot = fitEdge(2 * datum.shoulderClearanceM), receiver = fitEdge(0);
	const stockRows = recipe.stocks.map((stock, stockIndex) => {
		let changedVertexCount = 0;
		const { planned, worldCoordinate, localCoordinate } = stockIndex === 0 ? shoulder : stockIndex === 1 ? tenonRoot : receiver;
		const outline = stock.outline.map((point) => {
			if (Math.abs(point[profileAxis] - planned) > 1e-9) return point.slice();
			changedVertexCount++;
			const next = point.slice();
			next[profileAxis] = worldCoordinate;
			return next;
		});
		if (stockIndex < 2 && changedVertexCount < 2) throw Error("Macro rim source blank or integral tenon is missing the actual receiver end-cap edge");
		return {
			...stock,
			outline,
			receiverEndCapDatumAxis: datum.axis,
			receiverEndCapDatumWorldCoordinateM: worldCoordinate,
			receiverEndCapDatumLocalCoordinateM: localCoordinate,
			receiverEndCapDatumVertexCount: changedVertexCount
		};
	});
	recipe.stocks = stockRows;
	return Object.freeze({
		schema: "actual-macro-rim-receiver-end-cap-source-evolution-v1",
		axis: datum.axis,
		normalWorld: [...datum.normalWorld],
		carrierSourceUuid: datum.carrierSourceUuid,
		receiverSourceUuid: datum.receiverSourceUuid,
		plannedCoordinateM: datum.plannedCoordinateM,
		actualReceiverCoordinateM: datum.actualCoordinateM,
		emittedCoordinateM: shoulder.worldCoordinate,
		emittedLocalFloat32CoordinateM: shoulder.localCoordinate,
		clearanceFromActualReceiverM: normalSign * (shoulder.worldCoordinate - datum.actualCoordinateM),
		sourceEdgeShiftM: shoulder.plannedShiftM,
		authoredShoulderClearanceM: datum.shoulderClearanceM,
		emittedTenonRootCoordinateM: tenonRoot.worldCoordinate,
		sourceStockVertexCounts: stockRows.slice(0, 2).map((row) => row.receiverEndCapDatumVertexCount),
		editedStockIndices: [0, 1],
		integralTenonRootRetained: true,
		authoringRule: "The primary shoulder and connected tenon root retain their independently authored positions beyond the actual receiver cap."
	});
}
function snapMacroRimDatum(value) {
	return Math.round(value / macroRimCommonDatumGridM) * macroRimCommonDatumGridM;
}
function authorMacroRimCornerPlan(plan) {
	let maximumDatumShiftM = 0;
	const point = (values) => values.map((value) => {
		const snapped = snapMacroRimDatum(value);
		maximumDatumShiftM = Math.max(maximumDatumShiftM, Math.abs(snapped - value));
		return snapped;
	}), prism = (row) => ({
		...row,
		bottom: point([row.bottom])[0],
		top: point([row.top])[0],
		outline: row.outline.map(point)
	});
	return {
		...plan,
		additions: plan.additions.map((rows) => rows.map(prism)),
		cuts: plan.cuts.map((rows) => rows.map(prism)),
		joints: plan.joints.map((row) => ({
			...row,
			bottom: point([row.bottom])[0],
			top: point([row.top])[0],
			outline: row.outline.map(point)
		})),
		sourceProfileAuthoring: {
			schema: "macro-rim-common-corner-datum-grid-v1",
			gridM: macroRimCommonDatumGridM,
			maximumDatumShiftM,
			rule: "All actual half-lap additions, cuts, and their bearing footprints share one authoring grid before partition; no positive cell is removed."
		}
	};
}
function localizeRimPrism(prism, frame) {
	const origin = frame.originWorld, axis = frame.axisWorldXZ, perpendicular = frame.perpendicularWorldXZ;
	return {
		...prism,
		bottom: snapMacroRimDatum(prism.bottom - origin[1]),
		top: snapMacroRimDatum(prism.top - origin[1]),
		outline: prism.outline.map((point) => {
			const dx = point[0] - origin[0], dz = point[1] - origin[2], u = dx * axis[0] + dz * axis[1], v = dx * perpendicular[0] + dz * perpendicular[1], profileAxis = prism.receiverEndCapDatumAxis === "x" ? 0 : 1, isDatumPoint = Number.isFinite(prism.receiverEndCapDatumWorldCoordinateM) && Math.abs(point[profileAxis] - prism.receiverEndCapDatumWorldCoordinateM) <= 1e-12;
			return [isDatumPoint && prism.receiverEndCapDatumAxis === "x" ? prism.receiverEndCapDatumLocalCoordinateM : snapMacroRimDatum(u), isDatumPoint && prism.receiverEndCapDatumAxis === "z" ? prism.receiverEndCapDatumLocalCoordinateM : snapMacroRimDatum(v)];
		})
	};
}
function localizeRimRecipe(recipe, frame) {
	const stocks = (Array.isArray(recipe.stocks) ? recipe.stocks : [recipe.stocks]).map((prism) => localizeRimPrism(prism, frame));
	return {
		...recipe,
		stocks: Array.isArray(recipe.stocks) ? stocks : stocks[0],
		cuts: (recipe.cuts ?? []).map((prism) => ({
			...localizeRimPrism(prism, frame),
			preservedTenonRootPrisms: (prism.preservedTenonRootPrisms ?? []).map((root) => localizeRimPrism(root, frame))
		}))
	};
}
function bindMacroRimCrossLapSeatSources(plan, recipes, frame) {
	const world = ([x, z]) => [frame.originWorld[0] + x * frame.axisWorldXZ[0] + z * frame.perpendicularWorldXZ[0], frame.originWorld[2] + x * frame.axisWorldXZ[1] + z * frame.perpendicularWorldXZ[1]];
	const seats = new Map(plan.rows.map((row) => {
		const rim = recipes.rims[row.memberIndex], carrier = recipes.carriers[row.beamIndex];
		const rimStock = rim.stocks[row.sourcePartIndex], carrierStock = (Array.isArray(carrier.stocks) ? carrier.stocks : [carrier.stocks])[row.carrierSourceStockIndex];
		const rimCut = rim.cuts.find((cut) => cut.crossLapRole === "rim-lower-half" && cut.beamIndex === row.beamIndex && cut.sourcePartIndex === row.sourcePartIndex);
		const carrierCut = carrier.cuts.find((cut) => cut.crossLapRole === "carrier-upper-half" && cut.memberIndex === row.memberIndex && cut.sourcePartIndex === row.sourcePartIndex);
		if (!rimStock || !carrierStock || !rimCut || !carrierCut || rimCut.top !== carrierCut.bottom) throw Error("Die beiden Randrahmenblätter teilen keine tatsächliche Quellauflage.");
		const footprints = intersectSpatialProfiles(rimStock.outline, carrierStock.outline);
		if (footprints.length !== 1) throw Error("Die Randrahmenauflage benötigt eine zusammenhängende gemeinsame Sitzfläche.");
		const localOutline = footprints[0], areaM2 = footprintAreaM2(localOutline);
		if (!(areaM2 > 0)) throw Error("Die positive Randrahmenauflage ist im gemeinsamen Quellenraster verloren gegangen.");
		const worldY = (y) => frame.originWorld[1] + y, seatY = worldY(rimCut.top), outline = localOutline.map(world);
		const memberRemainingDepthM = rimStock.top - rimCut.top, carrierRemainingDepthM = carrierCut.bottom - carrierStock.bottom;
		if (Math.min(memberRemainingDepthM, carrierRemainingDepthM) < row.minimumRestM) throw Error("Der Randrahmensitz unterschreitet im Quellenraster sein erforderliches Restholz.");
		return [row, {
			...row,
			outline,
			seatY,
			actualPlanAreaM2: areaM2,
			plannedContactAreaM2: areaM2,
			memberRemainingDepthM,
			carrierRemainingDepthM,
			bottom: worldY(rimStock.bottom),
			top: worldY(rimStock.top),
			plannedSourceRemovedVolumeM3: areaM2 * (rimCut.top - rimStock.bottom),
			memberRemovedBandM: [worldY(rimCut.bottom), seatY],
			carrierRemovedBandM: [seatY, worldY(carrierCut.top)],
			nominalBearing: {
				outline: row.outline,
				seatY: row.seatY,
				areaM2: row.actualPlanAreaM2
			},
			bearingSource: "intersection-of-both-complete-authored-local-stock-profiles"
		}];
	}));
	const map = (rows) => rows.map((row) => seats.get(row)), byMember = plan.byMember.map(map);
	return {
		...plan,
		rows: map(plan.rows),
		byMember,
		byCarrier: plan.byCarrier.map(map),
		protectedFootprintsByMember: byMember.map((rows) => rows.map((row) => row.outline))
	};
}
function globalizeRimCells(cells, frame) {
	const origin = frame.originWorld, axis = frame.axisWorldXZ, perpendicular = frame.perpendicularWorldXZ;
	return cells.map((cell) => ({
		...cell,
		bottom: cell.bottom + origin[1],
		top: cell.top + origin[1],
		outline: cell.outline.map((point) => [origin[0] + point[0] * axis[0] + point[1] * perpendicular[0], origin[2] + point[0] * axis[1] + point[1] * perpendicular[1]])
	}));
}
function setRimMeshWorldOrigin(mesh, frame) {
	const axis = frame.axisWorldXZ ?? [1, 0], perpendicular = frame.perpendicularWorldXZ ?? [0, 1];
	mesh.matrixAutoUpdate = false;
	mesh.matrix.makeBasis(new Vector3(axis[0], 0, axis[1]), new Vector3(0, 1, 0), new Vector3(perpendicular[0], 0, perpendicular[1])).setPosition(new Vector3(...frame.originWorld));
	mesh.matrixWorldNeedsUpdate = true;
	mesh.updateMatrixWorld(true);
	return mesh;
}
function preserveWorldProjectedRimUv(geometry, frame) {
	const origin = frame.originWorld, axisWorld = frame.axisWorldXZ ?? [1, 0], perpendicularWorld = frame.perpendicularWorldXZ ?? [0, 1];
	const position = geometry?.attributes?.position, normal = geometry?.attributes?.normal, uv = geometry?.attributes?.uv;
	if (!position || !normal || !uv || position.count % 3 || position.count !== normal.count || position.count !== uv.count) throw Error("Macro rim local source frame cannot preserve the complete projected UV chart");
	for (let i = 0; i < position.count; i += 3) {
		const nx = normal.getX(i), ny = normal.getY(i), nz = normal.getZ(i), worldNormal = [
			nx * axisWorld[0] + nz * perpendicularWorld[0],
			ny,
			nx * axisWorld[1] + nz * perpendicularWorld[1]
		], axis = Math.abs(worldNormal[1]) > .9 ? 1 : Math.abs(worldNormal[0]) > Math.abs(worldNormal[2]) ? 0 : 2, uAxis = (axis + 1) % 3, vAxis = (axis + 2) % 3;
		for (let vertex = 0; vertex < 3; vertex++) {
			const row = i + vertex, x = position.getX(row), y = position.getY(row), z = position.getZ(row), world = [
				origin[0] + x * axisWorld[0] + z * perpendicularWorld[0],
				origin[1] + y,
				origin[2] + x * axisWorld[1] + z * perpendicularWorld[1]
			];
			uv.setXY(row, world[uAxis], world[vAxis]);
		}
	}
	uv.needsUpdate = true;
}
function macroRimLocalEncodingBound(recipes, origin) {
	const values = [];
	for (const recipe of recipes) for (const prism of [...Array.isArray(recipe.stocks) ? recipe.stocks : [recipe.stocks], ...recipe.cuts ?? []]) values.push(prism.bottom - origin[1], prism.top - origin[1], ...prism.outline.flatMap((point) => [point[0] - origin[0], point[1] - origin[2]]));
	let maximumUlpM = 0;
	for (const value of values) {
		if (!Number.isFinite(value)) throw Error("Nonfinite localized macro rim source coordinate");
		const absolute = Math.abs(value);
		maximumUlpM = Math.max(maximumUlpM, absolute === 0 ? 2 ** -149 : 2 ** (Math.floor(Math.log2(absolute)) - 23));
	}
	return Math.sqrt(3) * (maximumUlpM / 2 + 5e-9);
}
const macroRimArrangementCoordinateGridM = macroRimCommonDatumGridM;
function arrangeMacroRimSourceProfile(stockInput, cutInput = []) {
	const stocks = (Array.isArray(stockInput) ? stockInput : [stockInput]).map((row) => ({
		...row,
		outline: row.outline.map((point) => point.map((value) => Math.round(value / macroRimArrangementCoordinateGridM)))
	})), cuts = cutInput.map((row) => ({
		...row,
		outline: row.outline.map((point) => point.map((value) => Math.round(value / macroRimArrangementCoordinateGridM)))
	}));
	if (!stocks.length || stocks.some((row) => !(row.top > row.bottom) || row.outline.length < 3) || cuts.some((row) => !(row.top > row.bottom) || row.outline.length < 3)) throw Error("Macro rim source profile needs complete positive stock and cutter profiles");
	let maximumIntersectionSnapM = 0, snappedIntersectionCount = 0;
	const cross = (a, b, p) => BigInt(b[0] - a[0]) * BigInt(p[1] - a[1]) - BigInt(b[1] - a[1]) * BigInt(p[0] - a[0]), roundRational = (numerator, denominator) => {
		if (denominator < 0n) {
			numerator = -numerator;
			denominator = -denominator;
		}
		let quotient = numerator / denominator, remainder = numerator % denominator;
		if (remainder < 0n) remainder = -remainder;
		if (2n * remainder > denominator || 2n * remainder === denominator && quotient % 2n !== 0n) quotient += numerator < 0n ? -1n : 1n;
		return quotient;
	}, area2 = (polygon) => polygon.reduce((sum, point, index) => {
		const next = polygon[(index + 1) % polygon.length];
		return sum + BigInt(point[0]) * BigInt(next[1]) - BigInt(point[1]) * BigInt(next[0]);
	}, 0n), clean = (polygon) => {
		const points = [];
		for (const point of polygon) if (!points.length || point[0] !== points.at(-1)[0] || point[1] !== points.at(-1)[1]) points.push(point);
		if (points.length > 1 && points[0][0] === points.at(-1)[0] && points[0][1] === points.at(-1)[1]) points.pop();
		let signed = points.length >= 3 ? area2(points) : 0n;
		if (signed < 0n) {
			points.reverse();
			signed = -signed;
		}
		return signed === 0n ? null : {
			points,
			area2: signed
		};
	}, polygonKey = (polygon) => [...polygon].map((point) => point.join(",")).sort().join("|"), split = (polygon, a, b) => {
		const inside = [], outside = [], add = (rows, point) => {
			const last = rows.at(-1);
			if (!last || last[0] !== point[0] || last[1] !== point[1]) rows.push(point);
		};
		for (let index = 0; index < polygon.length; index++) {
			const p = polygon[index], q = polygon[(index + 1) % polygon.length], sp = cross(a, b, p), sq = cross(a, b, q), pin = sp >= 0n, qin = sq >= 0n;
			if (pin) add(inside, p);
			else add(outside, p);
			if (pin !== qin) {
				let hit;
				if (sp === 0n) hit = p;
				else if (sq === 0n) hit = q;
				else {
					const denominator = sp - sq, numerators = [BigInt(p[0]) * denominator + BigInt(q[0] - p[0]) * sp, BigInt(p[1]) * denominator + BigInt(q[1] - p[1]) * sp];
					hit = numerators.map((value) => Number(roundRational(value, denominator)));
					const absDenominator = denominator < 0n ? -denominator : denominator, residual = numerators.map((value, axis) => Number(value - BigInt(hit[axis]) * denominator) / Number(absDenominator));
					maximumIntersectionSnapM = Math.max(maximumIntersectionSnapM, Math.hypot(...residual) * macroRimArrangementCoordinateGridM);
					snappedIntersectionCount++;
				}
				add(inside, hit);
				add(outside, hit);
			}
		}
		const inClean = clean(inside), outClean = clean(outside);
		return [inClean?.points, outClean?.points].filter(Boolean);
	}, allProfiles = [...stocks, ...cuts], xs = stocks.flatMap((row) => row.outline.map((point) => point[0])), zs = stocks.flatMap((row) => row.outline.map((point) => point[1])), lowX = Math.min(...xs), highX = Math.max(...xs), lowZ = Math.min(...zs), highZ = Math.max(...zs), initial = stocks.length === 1 ? stocks[0].outline : [
		[lowX, lowZ],
		[highX, lowZ],
		[highX, highZ],
		[lowX, highZ]
	], lineMap = /* @__PURE__ */ new Map();
	for (const row of allProfiles) for (let index = 0; index < row.outline.length; index++) {
		const a = row.outline[index], b = row.outline[(index + 1) % row.outline.length], ka = a.join(","), kb = b.join(","), key = ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
		lineMap.set(key, ka < kb ? [a, b] : [b, a]);
	}
	const initialCell = clean(initial);
	if (!initialCell) throw Error("Macro rim source outline collapsed on its profile grid");
	let polygons = [initialCell.points];
	for (const [a, b] of lineMap.values()) {
		polygons = polygons.flatMap((polygon) => {
			const sides = polygon.map((point) => cross(a, b, point)), negative = sides.some((value) => value < 0n), positive = sides.some((value) => value > 0n);
			return negative && positive ? split(polygon, a, b) : [polygon];
		});
		const unique = /* @__PURE__ */ new Map();
		for (const polygon of polygons) {
			const cleaned = clean(polygon);
			if (cleaned) unique.set(polygonKey(cleaned.points), cleaned.points);
		}
		polygons = [...unique.values()];
		if (polygons.length > 2048) throw Error("Macro rim common source-profile arrangement exceeded the existing 2048-cell machining budget");
	}
	const yLevels = [...new Set(allProfiles.flatMap((row) => [row.bottom, row.top]).map((value) => Math.round(value / macroRimArrangementCoordinateGridM) * macroRimArrangementCoordinateGridM))].sort((a, b) => a - b), sourceCells = [], retainedCells = [], removedCells = [];
	let sourceVolume = 0, retainedVolume = 0, removedVolume = 0;
	const containsCellCenter = (polygon, row) => {
		const sum = polygon.reduce((acc, point) => [acc[0] + BigInt(point[0]), acc[1] + BigInt(point[1])], [0n, 0n]), count = BigInt(polygon.length);
		return row.outline.every((a, index) => {
			const b = row.outline[(index + 1) % row.outline.length];
			return BigInt(b[0] - a[0]) * (sum[1] - count * BigInt(a[1])) - BigInt(b[1] - a[1]) * (sum[0] - count * BigInt(a[0])) >= 0n;
		});
	};
	for (let index = 0; index + 1 < yLevels.length; index++) {
		const bottom = yLevels[index], top = yLevels[index + 1];
		if (!(top > bottom)) continue;
		const middle = bottom + (top - bottom) / 2;
		for (const polygon of polygons) {
			const cleaned = clean(polygon);
			if (!cleaned) continue;
			const sourceStockIndexes = stocks.flatMap((row, stockIndex) => row.bottom < middle && row.top > middle && containsCellCenter(cleaned.points, row) ? [stockIndex] : []);
			if (!sourceStockIndexes.length) continue;
			const volume = Number(cleaned.area2) * macroRimArrangementCoordinateGridM ** 2 / 2 * (top - bottom);
			if (!(volume > 0 && Number.isFinite(volume))) throw Error("Macro rim common source profile generated a nonpositive source material cell");
			const cell = {
				outline: cleaned.points.map((point) => point.map((value) => value * macroRimArrangementCoordinateGridM)),
				bottom,
				top
			};
			sourceCells.push(cell);
			sourceVolume += volume;
			if (sourceStockIndexes.every((stockIndex) => cuts.some((row) => row.bottom < middle && row.top > middle && (!Array.isArray(row.sourceStockIndexes) || row.sourceStockIndexes.includes(stockIndex)) && containsCellCenter(cleaned.points, row)))) {
				removedCells.push(cell);
				removedVolume += volume;
			} else {
				retainedCells.push(cell);
				retainedVolume += volume;
			}
		}
	}
	if (!sourceCells.length || !retainedCells.length) throw Error("Macro rim common source profile has no positive source or retained material");
	return {
		cells: retainedCells,
		sourceCells,
		retainedCells,
		removedCells,
		sourceVolume,
		retainedVolume,
		removedVolume,
		arrangementSchema: "macro-rim-common-source-profile-arrangement-v1",
		arrangementCoordinateGridM: macroRimArrangementCoordinateGridM,
		allPositiveSourceCellsClassified: sourceCells.length === retainedCells.length + removedCells.length,
		exactSourceProfileGeometryAuthority: "The complete outer union of the author-profile stocks is partitioned by all authored stock/cutter lines before Float32 emission; internal legacy partition cells do not define the emitted body.",
		maximumIntersectionSnapM,
		snappedIntersectionCount
	};
}
function float32RimSurfaceAreaM2(geometry) {
	const position = geometry?.attributes?.position;
	if (!position || position.itemSize !== 3 || position.count % 3 || !(position.array instanceof Float32Array)) throw Error("Macro rim encoding bound needs complete Float32 triangles");
	let area = 0;
	for (let i = 0; i < position.count; i += 3) {
		const p = Array.from({ length: 3 }, (_, vertex) => [
			position.getX(i + vertex),
			position.getY(i + vertex),
			position.getZ(i + vertex)
		]), u = p[1].map((value, axis) => value - p[0][axis]), v = p[2].map((value, axis) => value - p[0][axis]), cross = [
			u[1] * v[2] - u[2] * v[1],
			u[2] * v[0] - u[0] * v[2],
			u[0] * v[1] - u[1] * v[0]
		];
		area += Math.hypot(...cross) / 2;
	}
	return area;
}
function addTopEntryTenonRoot(recipe, tenonIndex, hosts) {
	const tenon = recipe.stocks[tenonIndex], points = tenon.outline;
	const distance = (p, a, b) => {
		const dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / (dx * dx + dz * dz)));
		return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dz);
	};
	let edge = -1, error = Infinity;
	for (let i = 0; i < points.length; i++) {
		const a = points[i], b = points[(i + 1) % points.length];
		for (const host of hosts) for (let j = 0; j < host.length; j++) {
			const p = host[j], q = host[(j + 1) % host.length], gap = Math.max(distance(a, p, q), distance(b, p, q));
			if (gap < error) {
				edge = i;
				error = gap;
			}
		}
	}
	if (edge < 0 || error > 1e-5) return;
	const end = (edge + 1) % points.length;
	const extend = (i, opposite) => {
		const point = points[i], other = points[opposite], length = Math.hypot(point[0] - other[0], point[1] - other[1]);
		return point.map((v, k) => v + (v - other[k]) * .001 / length);
	};
	const a = extend(edge, (edge + points.length - 1) % points.length), b = extend(end, (end + 1) % points.length);
	const outline = points.map((p, i) => i === edge ? a : i === end ? b : p);
	recipe.stocks[tenonIndex] = {
		...tenon,
		outline,
		bearingOutline: points
	};
}
function compileMacroTurretRimSourceProfileCsg({ members, beams, selection, sources, corners, facetRegions = [], crossLapPlan = null, receiverEndCapDatum = null, integralTopEntry = false }) {
	const valid = selection.candidates.filter((row) => !row.issue), supportedBeamIndexes = new Set(crossLapPlan?.rows?.map((row) => row.beamIndex) ?? valid.map((row) => row.beamIndex)), sourceConflicts = rimMortiseConflicts(selection.candidates), sourceRecipes = sources.map((mesh) => mesh.userData.machiningPlan), maximumWorldCoordinateRoundingM = profileF32RoundingM(sourceRecipes, beams, members, corners);
	if (!selection.solved || sourceConflicts.length || supportedBeamIndexes.size !== beams.length || (crossLapPlan ? crossLapPlan.rows.length === 0 : valid.length < 4 || valid.some((row) => row.rest < .03999999))) throw Error("Native macro rim source profile does not retain a qualified connection and 40 mm model rest at every current carrier");
	if (corners.joints.length === 0) throw Error("Native macro rim source profile has no corner-lap links");
	const worldRecipes = planRimMachining(members, beams, selection, sourceRecipes, corners, {
		preserveProfiles: true,
		crossLapPlan
	}), sourceProfileSideFits = [], sourceProfileNativeContacts = [];
	for (const [index, recipe] of worldRecipes.carriers.entries()) if (integralTopEntry || crossLapPlan && index > 0 && recipe.stocks[1]) addTopEntryTenonRoot(recipe, 1, [recipe.stocks[0].outline]);
	if (integralTopEntry) for (const link of worldRecipes.links) {
		const rim = worldRecipes.rims[link.memberIndex], carrier = worldRecipes.carriers[link.beamIndex];
		addTopEntryTenonRoot(rim, link.tenonIndex, members[link.memberIndex].parts);
		const candidate = valid.find((c) => c.memberIndex === link.memberIndex && c.beamIndex === link.beamIndex), cutIndex = carrier.cuts.indexOf(candidate.mortise);
		if (cutIndex < 0) throw Error("Top-entry rim tenon has no matching carrier pocket.");
		carrier.cuts[cutIndex] = {
			...candidate.mortise,
			outline: rim.stocks[link.tenonIndex].outline
		};
	}
	const allWorldRecipes = [...worldRecipes.carriers, ...worldRecipes.rims];
	const coordinateFrame = macroRimCoordinateFrame(allWorldRecipes, macroRimCoordinateFrame(allWorldRecipes, null, [1, 0]).originWorld.map(snapMacroRimDatum), [1, 0]), receiverEndCapSourceEvolution = receiverEndCapDatum ? authorMacroRimReceiverEndCapSource(worldRecipes.carriers[0], coordinateFrame, receiverEndCapDatum) : null, candidateByPair = new Map(selection.candidates.map((row) => [`${row.memberIndex}/${row.beamIndex}`, row])), localizeRows = (rows) => rows.map((recipe) => {
		const local = localizeRimRecipe(recipe, coordinateFrame);
		for (const stock of local.stocks) if (stock.bearingOutline) stock.bearingOutline = localizeRimPrism({
			...stock,
			outline: stock.bearingOutline
		}, coordinateFrame).outline;
		return {
			...local,
			coordinateFrame
		};
	});
	let nativePrefit = [];
	try {
		const sourceCarrierNatives = worldRecipes.carriers.map((recipe) => {
			const local = localizeRimRecipe(recipe, coordinateFrame), native = spatialStock(macroRimSpatialRecipe(local, { stockIndices: [0] }), { retainNative: true });
			nativePrefit.push(native.native);
			return native;
		}), sourceRimNatives = worldRecipes.rims.map((recipe) => {
			const local = localizeRimRecipe(recipe, coordinateFrame), count = recipe.sourceProfileStockCount;
			if (!Number.isInteger(count) || count < 1) throw Error("Native macro rim source profile has no complete original-stock roster");
			const native = spatialStock(macroRimSpatialRecipe(local, { stockIndices: Array.from({ length: count }, (_, index) => index) }), { retainNative: true });
			nativePrefit.push(native.native);
			return native;
		});
		for (let memberIndex = 0; memberIndex < members.length; memberIndex++) for (let beamIndex = 0; beamIndex < beams.length; beamIndex++) {
			const member = members[memberIndex], beam = beams[beamIndex], candidate = candidateByPair.get(`${memberIndex}/${beamIndex}`), contact = member.contacts?.find((row) => row.beamIndex === beamIndex && row.length > 0);
			if (!candidate || !contact) continue;
			let overlap = null;
			try {
				overlap = sourceCarrierNatives[beamIndex].native.intersect(sourceRimNatives[memberIndex].native);
				const overlapStatus = overlap.status(), overlapVolumeM3 = overlap.volume(), contactRow = {
					memberIndex,
					beamIndex,
					status: overlapStatus,
					overlapVolumeM3,
					collisionGateM3: macroRimNativeCollisionGateM3,
					carrierSourceM3: sourceCarrierNatives[beamIndex].volume,
					profileSourceM3: sourceRimNatives[memberIndex].volume
				};
				if (overlapStatus !== "NoError" || !Number.isFinite(overlapVolumeM3) || overlapVolumeM3 < -1e-9) {
					let topology;
					try {
						topology = {
							triangleCount: overlap.numTri(),
							vertexCount: overlap.numVert(),
							bounds: overlap.boundingBox()
						};
					} catch (error) {
						topology = { error: String(error?.message ?? error) };
					}
					throw Error("Native source-profile contact intersection failed its unchanged gate: " + JSON.stringify({
						...contactRow,
						topology
					}));
				}
				if (!(overlapVolumeM3 > macroRimNativeCollisionGateM3)) {
					sourceProfileNativeContacts.push({
						...contactRow,
						classification: "within-existing-1e-9-m3-collision-gate"
					});
					continue;
				}
				const bounds = overlap.boundingBox(), bottom = bounds.min[1] + coordinateFrame.originWorld[1], top = bounds.max[1] + coordinateFrame.originWorld[1];
				if (!(top > bottom)) throw Error("Native carrier side fit has no positive measured vertical overlap");
				const profileStockCount = worldRecipes.rims[memberIndex].sourceProfileStockCount, clearanceOutline = offsetConvexRimProfile(beam.outline, macroRimSideFitClearanceM), sourceStockIndexes = Array.from({ length: profileStockCount }, (_, index) => index), tenonRootOutlines = worldRecipes.links.filter((link) => link.memberIndex === memberIndex && link.beamIndex === beamIndex).map((link) => {
					const tenon = worldRecipes.rims[memberIndex].stocks[link.tenonIndex];
					if (!tenon || tenon.outline?.length < 3) throw Error("Native carrier side fit could not bind its complete selected tenon-root roster");
					const overlapOutline = intersectConvex(clearanceOutline, tenon.outline), rootBottom = Math.max(bottom, tenon.bottom), rootTop = Math.min(top, tenon.top);
					return overlapOutline.length && rootTop > rootBottom ? {
						tenonIndex: link.tenonIndex,
						outline: overlapOutline,
						bottom: rootBottom,
						top: rootTop
					} : null;
				}).filter(Boolean);
				worldRecipes.rims[memberIndex].cuts.push({
					outline: clearanceOutline,
					bottom,
					top,
					sourceProfileSideFitM: macroRimSideFitClearanceM,
					sourceBeamIndex: beamIndex,
					sourceMemberIndex: memberIndex,
					sourceStockIndexes,
					preservedTenonRootPrisms: tenonRootOutlines.map(({ outline, bottom, top }) => ({
						outline,
						bottom,
						top
					})),
					preservedIntegralTenonRootStocks: tenonRootOutlines.map((row) => row.tenonIndex)
				});
				sourceProfileNativeContacts.push({
					...contactRow,
					classification: "finite-side-fit-authored"
				});
				sourceProfileSideFits.push({
					schema: "macro-rim-authored-carrier-side-fit-v1",
					memberIndex,
					facet: member.facet,
					beamIndex,
					clearanceM: macroRimSideFitClearanceM,
					memberContactLengthM: contact.length,
					nativeSourceOverlapM3: overlapVolumeM3,
					measuredSourceOverlapYWorldM: [bottom, top],
					sideFitCutterPieceCount: 1,
					preservedIntegralTenonRootStocks: tenonRootOutlines.map((row) => row.tenonIndex),
					rejectedTenonReason: candidate.issue ?? null,
					plannedTenonRetained: !candidate.issue,
					restWoodM: candidate.rest ?? null,
					sourceProfileStockCount: profileStockCount,
					profile: "An actual positive Native intersection between the original rim profile and current carrier stock is relieved by a finite 0.5 mm side fit over its measured vertical overlap, except for the actual selected tenon footprints that remain integral with the source profile inside their planned receiver mortises. All resulting source overlaps, seats and withdrawal negatives are re-audited."
				});
			} finally {
				overlap?.delete();
			}
		}
	} finally {
		for (const native of nativePrefit) native.delete();
	}
	worldRecipes.sourceProfileSideFits = sourceProfileSideFits;
	const recipes = {
		...worldRecipes,
		carriers: localizeRows(worldRecipes.carriers),
		rims: localizeRows(worldRecipes.rims)
	}, maximumLocalCoordinateM = coordinateFrame.maximumLocalCoordinateM, geometries = [];
	if (crossLapPlan) crossLapPlan = bindMacroRimCrossLapSeatSources(crossLapPlan, recipes, coordinateFrame);
	for (const row of crossLapPlan?.rows ?? []) sourceProfileNativeContacts.push({
		memberIndex: row.memberIndex,
		facet: row.facet,
		beamIndex: row.beamIndex,
		role: row.carrierRole,
		plannedAreaM2: row.actualPlanAreaM2,
		plannedSourceRemovedVolumeM3: row.plannedSourceRemovedVolumeM3,
		memberRemainingDepthM: row.memberRemainingDepthM,
		carrierRemainingDepthM: row.carrierRemainingDepthM,
		classification: "reciprocal-half-lap-on-measured-positive-source-profile-crossing"
	});
	const maximumSourceProfileDatumShiftM = Math.max(0, ...allWorldRecipes.flatMap((recipe) => [...Array.isArray(recipe.stocks) ? recipe.stocks : [recipe.stocks], ...recipe.cuts ?? []].flatMap((prism) => [
		Math.abs(snapMacroRimDatum(prism.bottom - coordinateFrame.originWorld[1]) - (prism.bottom - coordinateFrame.originWorld[1])),
		Math.abs(snapMacroRimDatum(prism.top - coordinateFrame.originWorld[1]) - (prism.top - coordinateFrame.originWorld[1])),
		...prism.outline.flatMap(([x, z]) => [prism.receiverEndCapDatumAxis === "x" && Math.abs(x - prism.receiverEndCapDatumWorldCoordinateM) <= 1e-12 ? 0 : Math.abs(snapMacroRimDatum(x - coordinateFrame.originWorld[0]) - (x - coordinateFrame.originWorld[0])), prism.receiverEndCapDatumAxis === "z" && Math.abs(z - prism.receiverEndCapDatumWorldCoordinateM) <= 1e-12 ? 0 : Math.abs(snapMacroRimDatum(z - coordinateFrame.originWorld[2]) - (z - coordinateFrame.originWorld[2]))])
	])));
	const compile = (recipe, role, index) => {
		const partition = arrangeMacroRimSourceProfile(recipe.stocks, recipe.cuts), stockGrouping = groupMacroRimSourceStocks(recipe), componentRows = [], groupLedgers = [];
		let sourceVolume = 0, retainedVolume = 0, removedVolume = 0;
		try {
			for (let groupIndex = 0; groupIndex < stockGrouping.groups.length; groupIndex++) {
				const stockIndices = stockGrouping.groups[groupIndex], source = spatialStock(macroRimSpatialRecipe(recipe, {
					stockIndices,
					ignoreCuts: true
				}), { retainNative: true });
				let emitted = null;
				try {
					emitted = spatialStock(macroRimSpatialRecipe(recipe, { stockIndices }), { physicalNativeComponents: true });
					const groupSourceM3 = source.volume, groupRetainedM3 = emitted.volume, groupRemovedM3 = groupSourceM3 - groupRetainedM3;
					if (!Number.isFinite(groupSourceM3) || !(groupSourceM3 > 0) || !Number.isFinite(groupRetainedM3) || !(groupRetainedM3 > 0) || !Number.isFinite(groupRemovedM3) || groupRemovedM3 < -1e-9) throw Object.assign(Error("Native macro rim source-group material ledger failed its unchanged gate"), {
						groupIndex,
						stockIndices,
						sourceM3: groupSourceM3,
						retainedM3: groupRetainedM3,
						removedM3: groupRemovedM3,
						collisionGateM3: macroRimNativeCollisionGateM3
					});
					let split;
					try {
						split = splitNativePhysicalMeshComponents(emitted.geometry, emitted.nativePhysicalComponents, {
							groupIndex,
							stockIndices
						});
					} catch (error) {
						error.message = `Native ${role}-${index} source group ${groupIndex} stocks ${stockIndices.join(",")} failed component shell audit: ${error.message}`;
						throw error;
					}
					if (!split.components.length) throw Error("Native macro rim group emitted no complete positive physical components");
					for (const row of split.components) {
						preserveWorldProjectedRimUv(row.geometry, coordinateFrame);
						componentRows.push({
							...row,
							componentIndex: componentRows.length,
							triangleCount: row.triangleCount,
							groupIndex,
							stockIndices: [...stockIndices]
						});
					}
					sourceVolume += groupSourceM3;
					retainedVolume += groupRetainedM3;
					removedVolume += groupRemovedM3;
					groupLedgers.push({
						groupIndex,
						stockIndices: [...stockIndices],
						sourceM3: groupSourceM3,
						retainedM3: groupRetainedM3,
						removedM3: groupRemovedM3,
						balanceM3: groupSourceM3 - groupRetainedM3 - groupRemovedM3,
						nativeComponentCount: split.components.length,
						nativeComponentVolumeM3: split.componentVolumeM3
					});
				} finally {
					source.native.delete();
					emitted?.geometry?.dispose();
				}
			}
			if (!componentRows.length) throw Error("Native macro rim stock groups produced no physical output bodies");
			const actualComponentVolumes = [];
			for (const component of componentRows) {
				const mesh = new Mesh(component.geometry), actual = spatialStock(spatialRecipeFromMesh(mesh), { retainNative: true });
				try {
					actualComponentVolumes.push(actual.volume);
				} finally {
					actual.native.delete();
				}
			}
			const actualMeshVolumeM3 = actualComponentVolumes.reduce((sum, value) => sum + value, 0), coordinateErrorUpperBoundM = macroRimLocalEncodingBound([recipe], [
				0,
				0,
				0
			]), surfaceAreaM2 = componentRows.reduce((sum, row) => sum + float32RimSurfaceAreaM2(row.geometry), 0), encodingVolumeErrorUpperBoundM3 = 3 * surfaceAreaM2 * coordinateErrorUpperBoundM + 4 * Math.PI / 3 * coordinateErrorUpperBoundM ** 3, emissionVolumeDeltaM3 = actualMeshVolumeM3 - retainedVolume, partitionBalanceM3 = sourceVolume - retainedVolume - removedVolume, bodyContract = {
				schema: "machined-stock-pbr-uv-body-contract-v1",
				passed: componentRows.every((row) => row.bodyContract.passed),
				componentCount: componentRows.length,
				components: componentRows.map((row) => row.bodyContract)
			}, materialPartition = {
				schema: "macro-rim-native-shared-source-volume-ledger-v1",
				ownerRole: role,
				ownerIndex: index,
				coordinateBasis: "Actual source stocks are grouped by measured Native overlap beyond the unchanged 1e-9 m3 gate. Edge-touching groups are emitted as separate physical outputs after Boolean evaluation in the shared bounded local frame.",
				sourceVolume,
				plannedRetainedVolume: retainedVolume,
				retainedVolume,
				removedVolume,
				sourceRetainedRemovedBalanceM3: partitionBalanceM3,
				nativeRetainedVolumeM3: retainedVolume,
				actualFloat32ComponentVolumeM3: actualMeshVolumeM3,
				emissionVolumeDeltaM3,
				coordinateErrorUpperBoundM,
				surfaceAreaM2,
				encodingVolumeErrorUpperBoundM3,
				planningCellCount: partition.sourceCells.length,
				actualComponentVolumesM3: actualComponentVolumes,
				stockGroups: groupLedgers,
				allInputStocksIncluded: true,
				allApplicableCuttersApplied: true
			};
			if (!Number.isFinite(sourceVolume) || !(sourceVolume > 0) || !Number.isFinite(retainedVolume) || !(retainedVolume > 0) || !Number.isFinite(removedVolume) || removedVolume < -1e-9 || Math.abs(partitionBalanceM3) > 1e-9 || !Number.isFinite(emissionVolumeDeltaM3) || Math.abs(emissionVolumeDeltaM3) > encodingVolumeErrorUpperBoundM3) throw Object.assign(Error("Native macro rim source/retained material ledger or Float32 encoding bound failed"), { profileVolumeBalance: materialPartition });
			if (!bodyContract.passed) throw Error("Native macro rim output does not retain complete finite Float32 PBR attributes: " + JSON.stringify(bodyContract));
			const compiled = {
				...partition,
				geometry: componentRows[0].geometry,
				volume: retainedVolume,
				sourceVolume,
				retainedVolume,
				removedVolume,
				cells: globalizeRimCells(partition.cells, coordinateFrame),
				componentRows,
				stockGroups: stockGrouping.groups.map((row) => [...row]),
				stockContactMeasurements: stockGrouping.contacts,
				recipe,
				coordinateFrame,
				sourceProfileEvolution: {
					schema: "macro-turret-rim-shared-native-source-profile-v1",
					authoringBasis: "Actual current source profiles and all planned corner/carrier cutters share one 1 micrometre datum grid in a bounded common local frame; the primary carrier shoulder and integral tenon root use the measured receiver end-cap Float32 datum.",
					connectionRule: crossLapPlan ? "measured-reciprocal-carrier-cross-laps-and-source-clipped-corner-laps" : "top-entry-carrier-tenons-and-corner-laps",
					receiverEndCapSourceEvolution: role === "carrier" && index === 0 ? receiverEndCapSourceEvolution : null,
					crossLapCount: crossLapPlan ? crossLapPlan.rows.filter((row) => role === "rim" ? row.memberIndex === index : row.beamIndex === index).length : 0,
					headExtensionM: macroRimHeadExtensionM,
					tenonDepthM: macroRimTenonDepthM,
					minimumRestWoodM: macroRimMinimumRestM,
					sourceProfileSideFitClearanceM: macroRimSideFitClearanceM,
					coordinateFrame: coordinateFrame.schema,
					commonSourceProfileDatumGridM: macroRimCommonDatumGridM,
					maximumSourceProfileDatumShiftM,
					emittedCoordinateFormat: "Float32",
					historicalExactPartitionParity: "not-claimed",
					sourceProfileIsAuthoritative: true
				},
				actualFloat32Shell: {
					schema: "native-grouped-rim-physical-shells-v1",
					passed: componentRows.every((row) => row.shell.passed),
					closed: true,
					positive: componentRows.every((row) => row.shell.positive),
					componentCount: componentRows.length,
					triangleCount: componentRows.reduce((sum, row) => sum + row.triangleCount, 0),
					signedVolumeM3: componentRows.reduce((sum, row) => sum + row.shell.signedVolumeM3, 0),
					groups: groupLedgers.map((row) => ({
						groupIndex: row.groupIndex,
						stockIndices: row.stockIndices,
						componentCount: row.nativeComponentCount,
						volumeM3: row.nativeComponentVolumeM3
					}))
				},
				bodyContract,
				materialPartition
			};
			geometries.push(...componentRows.map((row) => row.geometry));
			return compiled;
		} catch (error) {
			for (const geometry of new Set(componentRows.map((row) => row.geometry))) geometry?.dispose?.();
			throw error;
		}
	};
	try {
		const carriers = recipes.carriers.map((recipe, index) => compile(recipe, "carrier", index)), rims = recipes.rims.map((recipe, index) => compile(recipe, "rim", index)), materialRows = [...carriers, ...rims].map((row) => row.materialPartition);
		if (materialRows.some((row) => !row || ![
			row.sourceVolume,
			row.retainedVolume,
			row.removedVolume
		].every((value) => Number.isFinite(value)) || Math.abs(row.sourceRetainedRemovedBalanceM3) > 1e-9)) throw Error("Native macro rim source-profile material ledger is incomplete");
		const sourceProfileAudit = {
			schema: "macro-turret-rim-shared-native-source-profile-audit-v1",
			sourceProfileIsAuthoritative: true,
			historicalExactPartitionParity: "not-claimed",
			...members[0]?.sourceBlankMode === "whole-facet-minus-house-v1" ? { sourceBlankEvolution: {
				schema: "macro-whole-facet-rim-source-blank-v1",
				positiveFacetOwnerCount: members.length,
				facetRegions: facetRegions.map((region) => ({
					facetId: region.facetId,
					facet: region.facet,
					empty: region.empty,
					sourceAreaM2: region.sourceAreaM2,
					sourceStockCount: region.sourceStockCount,
					legacyLocatorAreaM2: region.legacyLocatorAreaM2,
					carrierCutDeferredAreaM2: region.carrierCutDeferredAreaM2,
					carrierCutDeferredVolumeM3: region.carrierCutDeferredVolumeM3,
					contactLocatorCount: region.contactLocators.length
				})),
				carrierOutlinesAreLocatorOnly: true,
				locatorPiecesAreExcludedFromMaterialLedger: true,
				profileSourceRule: "One house-cleared full facet blank per nonempty stable facet ID. Carrier and corner machining is applied later to these source stocks.",
				historicalExactPartitionParity: "not-claimed"
			} } : {},
			authoringCoordinates: "All actual source stocks and cutters use the common 1 micrometre datum grid in one bounded shared local frame, except the primary carrier receiver-end cap and integral tenon root, which use the nearest actual-output Float32 coordinate beyond the bound receiver face.",
			emittedCoordinates: "Closed positive Float32 Native-CSG bodies, split into edge-connected shells with separate mesh ownership.",
			coordinateFrames: {
				schema: "macro-turret-rim-shared-local-source-frame-v1",
				shared: coordinateFrame
			},
			maximumLocalCoordinateM,
			receiverEndCapDatum: receiverEndCapDatum ? {
				...receiverEndCapDatum,
				sharedFrameOriginWorld: [...coordinateFrame.originWorld],
				sourceEvolution: receiverEndCapSourceEvolution
			} : null,
			commonSourceProfileDatumGridM: macroRimCommonDatumGridM,
			maximumSourceProfileDatumShiftM,
			sourceProfileSideFitClearanceM: macroRimSideFitClearanceM,
			nativeCollisionGateM3: macroRimNativeCollisionGateM3,
			sourceProfileNativeContacts,
			sourceProfileSideFits: worldRecipes.sourceProfileSideFits,
			cornerPlanSourceEvolution: corners.sourceProfileAuthoring ?? null,
			maximumWorldCoordinateRoundingM,
			headExtensionM: macroRimHeadExtensionM,
			tenonDepthM: crossLapPlan ? null : macroRimTenonDepthM,
			minimumRestWoodM: macroRimMinimumRestM,
			selectedTenonSeats: valid.map((row) => ({
				memberIndex: row.memberIndex,
				beamIndex: row.beamIndex,
				restWoodM: row.rest,
				contactLengthM: row.contactLength ?? null
			})),
			carrierCrossLapPlan: crossLapPlan ? {
				schema: crossLapPlan.schema,
				rows: crossLapPlan.rows.map((row) => ({
					...row,
					outline: row.outline.map((point) => point.map((value) => value === 0 ? 0 : value))
				})),
				supportedCarrierIndexes: crossLapPlan.supportedCarrierIndexes,
				minimumRestM: crossLapPlan.minimumRestM,
				allCurrentCarrierRolesCrossed: crossLapPlan.allCurrentCarrierRolesCrossed
			} : null,
			supportedCarrierCount: supportedBeamIndexes.size,
			cornerLapCount: corners.joints.length,
			sourceBodies: materialRows.length,
			closedPositiveFloat32Shells: [...carriers, ...rims].map((row) => row.actualFloat32Shell),
			completeFloat32MaterialAttributes: [...carriers, ...rims].map((row) => row.bodyContract),
			sourceRetainedRemovedBalanceM3: materialRows.map((row) => row.sourceRetainedRemovedBalanceM3),
			actualSpatialMaterialComparison: "native-csg-output-and-float32-component-import",
			sourceCellPolicy: "No source cells are filtered: every full input stock is present in the Native CSG source union and every applicable cutter is applied to its bound stock before the retained union is emitted.",
			uvChart: "World-axis metric projection phase is recomputed from the original owner material coordinates after shell emission.",
			limitations: crossLapPlan ? "Common-frame Native CSG source evolution with reciprocal half-laps on measured actual carrier crossings, clipped corner laps where those seats occupy the profile, unchanged 40 mm model rest and actual seat/withdrawal audits; no historical exact-double parity, capacity, fastening or whole-house approval claim." : "New common-frame Native CSG source evolution with explicit 0.5 mm side fits, unchanged 40 mm model rest and actual seat/withdrawal audits; historical exact-double parity, capacity, fastening and whole-house approval are not claimed."
		};
		return {
			...recipes,
			carriers,
			rims,
			sourceProfileAudit,
			worldRecipes,
			crossLapPlan
		};
	} catch (error) {
		for (const geometry of new Set(geometries)) geometry?.dispose?.();
		throw error;
	}
}
function auditMacroRimOpenHousePassage(plan, { houseWidth, houseDepth }) {
	const regions = plan.facetRegions, facets = plan.members.map((member) => member.facet);
	const emptyRegions = regions.filter((region) => region.empty);
	const receipt = {
		schema: "actual-seven-facet-open-rim-v1",
		facets,
		emptyFacetIds: emptyRegions.map((region) => region.facetId),
		passed: false
	};
	if (!plan.sourceBlankMode || regions.length !== 8 || regions.some((region, index) => region.facet !== index) || emptyRegions.length !== 1 || facets.length !== 7 || new Set(facets).size !== 7 || !(houseWidth > 0 && houseDepth > 0)) return receipt;
	const [opening] = emptyRegions, halfWidth = houseWidth / 2, halfDepth = houseDepth / 2;
	const house = [
		[-halfWidth, -halfDepth],
		[halfWidth, -halfDepth],
		[halfWidth, halfDepth],
		[-halfWidth, halfDepth]
	];
	const openingBlankInsideHouse = opening.sourceOutline.length === 4 && opening.sourceOutline.every(([x, z]) => Math.abs(x) <= halfWidth && Math.abs(z) <= halfDepth);
	if (!openingBlankInsideHouse || opening.sourceParts.length || opening.sourceAreaM2 !== 0) return receipt;
	const chain = Array.from({ length: 7 }, (_, index) => plan.members.find((member) => member.facet === (opening.facet + 1 + index) % 8));
	if (chain.some((member) => !member?.parts.length || !(member.sourceAreaM2 > 0))) return receipt;
	const joinedFacetPairs = chain.slice(1).map((member, index) => {
		const preceding = chain[index], joined = preceding.parts.some((first) => member.parts.some((second) => sharedRimEdge(first, second)));
		return {
			facets: [preceding.facet, member.facet],
			joined
		};
	});
	const endContacts = [chain[0], chain.at(-1)].map((member) => ({
		facet: member.facet,
		houseEdges: house.flatMap((point, index) => {
			const edge = [point, house[(index + 1) % 4]];
			const contact = member.parts.map((part) => sharedRimEdge(part, edge)).find(Boolean);
			return contact ? [{
				index,
				...contact
			}] : [];
		})
	}));
	const contactOnOneHouseCorner = endContacts.every((end) => end.houseEdges.length === 1) && Math.abs(endContacts[0].houseEdges[0].index - endContacts[1].houseEdges[0].index) % 2 === 1;
	return {
		...receipt,
		openingBlankInsideHouse,
		joinedFacetPairs,
		endContacts,
		passed: contactOnOneHouseCorner && joinedFacetPairs.every((pair) => pair.joined)
	};
}
function applyTurretRimJoints(kit) {
	const group = kit.group;
	group.updateMatrixWorld(true);
	const descriptors = group.userData.turretRimAssemblies || [], beforeRows = descriptors.some((descriptor) => !descriptor.compiledRim) ? captureCurrentTurretCeilingCandidateRoster(group) : null;
	const applied = [], findings = [];
	for (const descriptor of descriptors) {
		if (descriptor.compiledRim) continue;
		let model, sourceBlankSummary = null;
		try {
			const sources = descriptor.carrierIds.map((id) => group.getObjectByProperty("uuid", id));
			const keys = [
				"turretGratPlan",
				"turretSidePlan",
				"turretOuterPlan"
			];
			if (sources.some((m, i) => !m?.userData[keys[i]] || m.parent !== group || !m.matrixWorld.equals(new Matrix4()) || verifiedMachinedStock(m).issue)) throw new Error("Ausgangsträger nicht verifiziert.");
			const oldRims = group.children.filter((m) => m.userData.rimAssemblyId === descriptor.id);
			if (!oldRims.length) throw new Error("Zugehörige Randhölzer fehlen.");
			const macroSourceProfile = descriptor.sectionContract?.schema === "turret-frame-role-sections-v2", nativeBody = macroSourceProfile || spatialStockReady(), receiverEndCapDatum = macroSourceProfile ? macroRimActualReceiverEndCapDatum(sources[0], group.getObjectByProperty("uuid", sources[0].userData.tenonConnection?.receiverId)) : null, rawBeams = sources.map((m, i) => {
				const s = m.userData.machiningPlan.stocks[0];
				return {
					...m.userData[keys[i]],
					outline: s.outline,
					floorBottom: s.bottom,
					floorTop: s.top
				};
			}), beamsBeforeSourceBirth = extendedRimCarriers(rawBeams, macroSourceProfile ? macroRimHeadExtensionM : nativeBody ? descriptor.width : .25), rawPlan = planTurretRim({
				...descriptor,
				beams: beamsBeforeSourceBirth,
				sourceBlankMode: macroSourceProfile
			});
			if (rawPlan.issue) throw new Error(rawPlan.issue);
			const beams = beamsBeforeSourceBirth, plan = rawPlan;
			if (macroSourceProfile) sourceBlankSummary = {
				schema: "macro-whole-facet-rim-source-blank-v1",
				facetRegionCount: plan.facetRegions.length,
				nonemptyFacetOwnerCount: plan.members.length,
				emptyFacetIds: plan.facetRegions.filter((region) => region.empty).map((region) => region.facetId),
				regions: plan.facetRegions.map((region) => ({
					facetId: region.facetId,
					empty: region.empty,
					sourceAreaM2: region.sourceAreaM2,
					sourceStockCount: region.sourceStockCount,
					legacyLocatorAreaM2: region.legacyLocatorAreaM2,
					carrierCutDeferredAreaM2: region.carrierCutDeferredAreaM2,
					carrierCutDeferredVolumeM3: region.carrierCutDeferredVolumeM3,
					contactLocatorCount: region.contactLocators.length
				})),
				locatorMaterialIncluded: false,
				historicalExactPartitionParity: "not-claimed"
			};
			if (macroSourceProfile && (!plan.sourceBlankMode || plan.facetRegions?.length !== 8 || plan.members.some((member) => !member.parts.length || !(member.sourceAreaM2 > 0)))) throw new Error("Macro rim whole-facet source blank has an incomplete stable eight-facet plan or a nonpositive owner source");
			const carrierRecipes = sources.map((mesh) => mesh.userData.machiningPlan), crossLapPlan = macroSourceProfile ? planRimCrossLaps(plan.members, beams, {
				carrierRecipes,
				minimumRestM: macroRimMinimumRestM
			}) : null, legacySelection = macroSourceProfile ? null : selectRimTenons(plan.members, beams, {
				depth: .04,
				topEntry: true
			}), selection = macroSourceProfile ? {
				schema: "macro-rim-reciprocal-cross-lap-selection-v1",
				solved: true,
				candidates: [],
				conflicts: [],
				attempts: 0
			} : legacySelection;
			if (!selection.solved || selection.conflicts.length) throw new Error("Widersprüchliche Anschlusswahl.");
			for (const c of selection.candidates.filter((c) => !c.issue)) for (const cut of sources[c.beamIndex].userData.machiningPlan.cuts || []) if (machiningSeparation(c.mortise, cut) < .04 - 1e-8) throw new Error("Restholz zu bestehendem Zapfenloch unterschritten.");
			const bearingMembers = macroSourceProfile ? crossLapPlan.rows.map((row) => row.memberIndex) : selection.candidates.filter((c) => !c.issue).map((c) => c.memberIndex), plannedCorners = planRimCornerLaps(plan.members, .18, {
				bearingMembers,
				preserveProfiles: nativeBody,
				sideClearanceM: macroSourceProfile ? macroRimSideFitClearanceM : descriptor.rimCornerSideClearanceM ?? 0,
				omitBearingToBearingLaps: nativeBody,
				...macroSourceProfile ? { protectedFootprintsByMember: crossLapPlan.protectedFootprintsByMember } : {}
			}), corners = nativeBody ? authorMacroRimCornerPlan(plannedCorners) : plannedCorners;
			model = nativeBody ? compileMacroTurretRimSourceProfileCsg({
				members: plan.members,
				beams,
				selection,
				sources,
				corners,
				facetRegions: plan.facetRegions,
				crossLapPlan,
				receiverEndCapDatum,
				integralTopEntry: !macroSourceProfile
			}) : compileRimTrial(plan.members, beams, selection, sources.map((m) => m.userData.machiningPlan), corners);
			if (macroSourceProfile && (!model.crossLapPlan?.allCurrentCarrierRolesCrossed || model.crossLapPlan.rows.length === 0)) throw new Error("Macro source-profile rim lacks actual reciprocal carrier half-laps across the current carrier roster");
			const makeOwnerComponents = (owners, materials, role) => owners.map((owner, ownerIndex) => {
				const rows = owner.componentRows?.length ? owner.componentRows : [{
					geometry: owner.geometry,
					shell: null,
					bodyContract: null,
					triangleCount: owner.geometry?.attributes?.position?.count / 3
				}], facetId = role === "rim" ? plan.members[ownerIndex]?.facetId : null, ownerId = role === "rim" ? descriptor.id + ":" + (facetId ?? "rim-" + ownerIndex) : descriptor.id + ":carrier:" + ownerIndex, worldRecipe = model.worldRecipes?.[role === "rim" ? "rims" : "carriers"]?.[ownerIndex], worldStocks = Array.isArray(worldRecipe?.stocks) ? worldRecipe.stocks : [worldRecipe?.stocks], profileCount = worldRecipe?.sourceProfileStockCount ?? 0, cornerCount = worldRecipe?.cornerStockCount ?? 0, frameMatrix = owner.coordinateFrame ? new Matrix4().makeBasis(new Vector3(owner.coordinateFrame.axisWorldXZ[0], 0, owner.coordinateFrame.axisWorldXZ[1]), new Vector3(0, 1, 0), new Vector3(owner.coordinateFrame.perpendicularWorldXZ[0], 0, owner.coordinateFrame.perpendicularWorldXZ[1])).setPosition(new Vector3(...owner.coordinateFrame.originWorld)).toArray() : null, pointInConvex = (outline, point) => {
					const area = outline.reduce((sum, a, index) => {
						const b = outline[(index + 1) % outline.length];
						return sum + a[0] * b[1] - a[1] * b[0];
					}, 0), sign = Math.sign(area);
					return !!sign && outline.every((a, index) => {
						const b = outline[(index + 1) % outline.length];
						return sign * ((b[0] - a[0]) * (point[1] - a[1]) - (b[1] - a[1]) * (point[0] - a[0])) >= -1e-12;
					});
				}, stockProvenance = (stockIndices) => (stockIndices ?? []).map((stockIndex) => {
					const stock = worldStocks[stockIndex];
					if (!stock) return {
						stockIndex,
						role: "unresolved-source-stock"
					};
					const stockRole = role === "carrier" ? "carrier-source-stock" : stockIndex < profileCount ? plan.members[ownerIndex]?.sourceBlankMode === "whole-facet-minus-house-v1" ? "whole-facet-source-stock" : "original-rim-profile" : stockIndex < profileCount + cornerCount ? "corner-lap-added-stock" : "carrier-tenon-stock", localStock = localizeRimPrism(stock, owner.coordinateFrame), planPartIndices = role === "rim" && stockIndex < profileCount ? (plan.members[ownerIndex]?.parts ?? []).flatMap((part, partIndex) => {
						return localizeRimPrism({
							outline: part,
							bottom: stock.bottom,
							top: stock.top
						}, owner.coordinateFrame).outline.every((point) => pointInConvex(localStock.outline, point)) ? [partIndex] : [];
					}) : [], cornerJointIndices = role === "rim" && stockRole === "corner-lap-added-stock" ? corners.joints.flatMap((joint, jointIndex) => {
						if (joint.upper !== ownerIndex) return [];
						return stock.outline.map((point) => point.map(snapMacroRimDatum)).map((point) => point.join(",")).sort().join("|") === joint.outline.map((point) => point.map(snapMacroRimDatum)).map((point) => point.join(",")).sort().join("|") ? [jointIndex] : [];
					}) : [], tenonLinks = model.links.filter((link) => role === "rim" && link.memberIndex === ownerIndex && link.tenonIndex === stockIndex).map((link) => ({
						memberIndex: link.memberIndex,
						beamIndex: link.beamIndex,
						tenonIndex: link.tenonIndex
					}));
					const authoredGridWorldOutlineXZ = localStock.outline.map(([u, v]) => [owner.coordinateFrame.originWorld[0] + u * owner.coordinateFrame.axisWorldXZ[0] + v * owner.coordinateFrame.perpendicularWorldXZ[0], owner.coordinateFrame.originWorld[2] + u * owner.coordinateFrame.axisWorldXZ[1] + v * owner.coordinateFrame.perpendicularWorldXZ[1]]), sourceDatumShiftM = Math.max(...stock.outline.map((point, index) => Math.hypot(point[0] - authoredGridWorldOutlineXZ[index][0], point[1] - authoredGridWorldOutlineXZ[index][1])));
					return {
						ownerId,
						sourceStockIndex: stockIndex,
						role: stockRole,
						worldOutlineXZ: stock.outline.map((point) => point.map((value) => value === 0 ? 0 : value)),
						localOutlineXZ: localStock.outline.map((point) => point.slice()),
						authoredGridWorldOutlineXZ,
						sourceWorldYBoundsM: [stock.bottom, stock.top],
						authoredGridWorldYBoundsM: [localStock.bottom + owner.coordinateFrame.originWorld[1], localStock.top + owner.coordinateFrame.originWorld[1]],
						sourceDatumShiftM,
						planPartIndices,
						cornerJointIndices,
						tenonLinks
					};
				});
				return rows.map((row, componentIndex) => {
					const mesh = new Mesh(row.geometry, materials[ownerIndex]);
					mesh.name = "turret-rim-" + role + "-" + (facetId ?? ownerIndex) + "-component-" + componentIndex;
					mesh.userData = role === "rim" ? {
						...oldRims[0].userData,
						turretRimPlan: plan.members[ownerIndex],
						...facetId ? { turretRimFacetId: facetId } : {},
						rimBearingPath: null,
						rimJoints: model.links.filter((link) => link.memberIndex === ownerIndex),
						rimCrossLaps: (model.crossLapPlan?.byMember?.[ownerIndex] ?? []).map((row) => ({
							beamIndex: row.beamIndex,
							carrierRole: row.carrierRole,
							seatY: row.seatY,
							outline: row.outline.map((point) => point.slice()),
							memberRemainingDepthM: row.memberRemainingDepthM
						})),
						turretRimOwnerId: ownerId,
						turretRimComponentId: `${ownerId}:component:${componentIndex}`,
						turretRimPartIndex: componentIndex,
						turretRimPartCount: rows.length,
						turretRimComponentReceipt: {
							schema: "actual-macro-rim-component-v1",
							componentIndex,
							triangleCount: row.triangleCount,
							sourceStockIndices: row.stockIndices ?? null,
							sourceStockMembershipKind: "native-positive-overlap-group",
							sourceProfileStockCount: profileCount,
							cornerStockCount: cornerCount,
							sourceStockProvenance: stockProvenance(row.stockIndices),
							sourceFrame: owner.coordinateFrame ? {
								schema: owner.coordinateFrame.schema,
								originWorld: [...owner.coordinateFrame.originWorld],
								axisWorldXZ: [...owner.coordinateFrame.axisWorldXZ],
								perpendicularWorldXZ: [...owner.coordinateFrame.perpendicularWorldXZ],
								matrixWorld: frameMatrix
							} : null,
							signedVolumeM3: row.shell?.signedVolumeM3 ?? null,
							shellPassed: row.shell?.passed === true,
							bodyContractPassed: row.bodyContract?.passed === true,
							sourceProfileEvolution: owner.sourceProfileEvolution
						},
						...nativeBody ? {} : { machiningPlan: owner.recipe },
						...model.sourceProfileAudit ? { turretRimSourceProfile: model.sourceProfileAudit } : {}
					} : {
						...sources[ownerIndex].userData,
						machiningPlan: owner.recipe
					};
					if (role === "rim" && nativeBody) delete mesh.userData.machiningPlan;
					mesh.castShadow = role === "rim" ? oldRims[0].castShadow : sources[ownerIndex].castShadow;
					mesh.receiveShadow = role === "rim" ? oldRims[0].receiveShadow : sources[ownerIndex].receiveShadow;
					if (owner.coordinateFrame) setRimMeshWorldOrigin(mesh, owner.coordinateFrame);
					return mesh;
				});
			});
			const freshByOwner = makeOwnerComponents(model.rims, model.rims.map(() => oldRims[0].material), "rim"), candidateCarrierMeshesByOwner = makeOwnerComponents(model.carriers, sources.map((source) => source.material), "carrier"), fresh = freshByOwner.flat();
			const bearing = auditRimBearingPaths(model, corners, { crossLapPlan: model.crossLapPlan });
			if (bearing.findings.length || bearing.unsupported.length) throw new Error("Rim owner bearing proof is incomplete: " + JSON.stringify({
				findings: bearing.findings.slice(0, 8),
				unsupported: bearing.unsupported,
				componentRows: bearing.componentRows
			}));
			const componentSeatAudit = nativeBody ? auditMacroRimComponentSeats(model, freshByOwner, candidateCarrierMeshesByOwner, corners, bearing, model.crossLapPlan) : {
				passed: true,
				components: [],
				seats: [],
				negatives: [],
				findings: []
			};
			if (!componentSeatAudit.passed) {
				const blockedComponents = componentSeatAudit.components.filter((row) => row.seatCount === 0).map((row) => ({
					memberIndex: row.memberIndex,
					componentIndex: row.componentIndex,
					componentId: row.componentId,
					componentVolumeM3: row.componentVolumeM3,
					sourceStockIndices: row.sourceStockIndices,
					sourceStockGroups: row.sourceStockGroups,
					sourceStockContactMeasurements: row.sourceStockContactMeasurements,
					sourceStockProvenance: row.sourceStockProvenance,
					sourceFrame: row.sourceFrame,
					planFacet: row.planFacet,
					planParts: row.planParts,
					candidateSeatSurfaces: componentSeatAudit.seatSurfaceDiagnostics.filter((seat) => seat.memberIndex === row.memberIndex && seat.componentIndex === row.componentIndex)
				})), seatedComponents = componentSeatAudit.components.filter((row) => row.seatCount > 0).map((row) => ({
					memberIndex: row.memberIndex,
					componentIndex: row.componentIndex,
					componentId: row.componentId,
					componentVolumeM3: row.componentVolumeM3,
					sourceStockIndices: row.sourceStockIndices,
					sourceStockGroups: row.sourceStockGroups,
					seatRows: row.seatRows
				})), survivingFiveMmNegatives = componentSeatAudit.negatives.filter((row) => !row.negativeRejected);
				throw new Error("A physical rim component has no separately covered, positively linked bearing seat with a rejected 5 mm withdrawal negative: " + JSON.stringify({
					blockedComponents,
					seatedComponents,
					survivingFiveMmNegatives,
					otherFindings: componentSeatAudit.findings.filter((row) => row.kind !== "rim-component-has-no-positive-bearing-seat").slice(0, 8)
				}));
			}
			if (nativeBody && model.carriers.some((owner) => owner.componentRows?.length !== 1)) throw new Error("Macro carrier output has multiple physical components but the current carrier-owner replacement contract only supports one body");
			const replacements = model.carriers.map((p) => {
				const m = new Mesh(p.geometry);
				m.userData.machiningPlan = p.recipe;
				if (p.coordinateFrame) setRimMeshWorldOrigin(m, p.coordinateFrame);
				return m;
			});
			const actualMeshes = group.children.filter((m) => m.isMesh);
			for (const [i, source] of sources.entries()) {
				const id = source.userData.tenonConnection?.receiverId, index = sources.findIndex((m) => m.uuid === id);
				const originalReceiver = group.getObjectByProperty("uuid", id), receiver = index >= 0 ? replacements[index] : originalReceiver;
				const seat = nativeBody && source.userData.tenonConnection?.modelDimensions?.shoulderClearanceM > 0 ? auditCurrentTurretCarrierSeat(group, source, originalReceiver, {
					memberSuccessor: replacements[i],
					receiverSuccessor: receiver,
					requireNative: true
				}) : nativeBody ? auditMacroCarrierTenon(replacements[i], receiver ? [receiver] : [], model.carriers[i].recipe, { receiverIsMacro: index >= 0 }) : auditTenonSeat(replacements[i], receiver), dependent = nativeBody ? auditMacroDependentCarrierSeats(source, replacements[i], actualMeshes.filter((m) => !sources.includes(m))) : dependentSeatFindings(source, replacements[i], actualMeshes.filter((m) => !sources.includes(m)));
				if (seat.findings.length || dependent.length) throw new Error("Existing inner carrier tenon is incomplete: " + JSON.stringify({
					carrierIndex: i,
					seat: seat.findings,
					dependent
				}));
			}
			if (nativeBody) {
				const nativeOutputCollisionRows = [], measure = (row, a, b) => {
					const overlapM3 = spatialOverlapVolume(a, b), measurement = {
						...row,
						overlapM3,
						collisionGateM3: macroRimNativeCollisionGateM3,
						classification: overlapM3 > macroRimNativeCollisionGateM3 ? "positive-collision" : Math.abs(overlapM3) <= macroRimNativeCollisionGateM3 ? "within-existing-1e-9-m3-collision-gate" : "invalid-negative-volume"
					};
					nativeOutputCollisionRows.push(measurement);
					if (!Number.isFinite(overlapM3) || overlapM3 < -1e-9) throw new Error("Native macro rim output intersection failed its unchanged gate: " + JSON.stringify(measurement));
					if (overlapM3 > macroRimNativeCollisionGateM3) throw new Error("Native macro rim output collision exceeds the unchanged 1e-9 m3 gate: " + JSON.stringify(measurement));
				};
				for (let carrierIndex = 0; carrierIndex < candidateCarrierMeshesByOwner.length; carrierIndex++) for (let memberIndex = 0; memberIndex < freshByOwner.length; memberIndex++) for (const carrier of candidateCarrierMeshesByOwner[carrierIndex]) for (const rim of freshByOwner[memberIndex]) measure({
					kind: "carrier-member",
					carrierIndex,
					memberIndex
				}, carrier, rim);
				for (let i = 0; i < freshByOwner.length; i++) for (let j = i + 1; j < freshByOwner.length; j++) for (const first of freshByOwner[i]) for (const second of freshByOwner[j]) measure({
					kind: "rim-member-pair",
					firstMemberIndex: i,
					secondMemberIndex: j
				}, first, second);
				model.sourceProfileAudit.nativeOutputCollisionMeasurements = {
					schema: "native-macro-rim-output-collision-measurements-v1",
					collisionGateM3: macroRimNativeCollisionGateM3,
					rows: nativeOutputCollisionRows
				};
			} else {
				for (let carrierIndex = 0; carrierIndex < model.carriers.length; carrierIndex++) for (let memberIndex = 0; memberIndex < model.rims.length; memberIndex++) {
					const cellPairs = sweptStockCollisions(model.carriers[carrierIndex], model.rims[memberIndex], [0, 0]);
					if (cellPairs) throw new Error(`Rim member ${memberIndex} overlaps carrier ${carrierIndex} in ${cellPairs} planned cell pairs`);
				}
				for (let i = 0; i < model.rims.length; i++) for (let j = i + 1; j < model.rims.length; j++) {
					const cellPairs = sweptStockCollisions(model.rims[i], model.rims[j], [0, 0]);
					if (cellPairs) throw new Error(`Rim members ${i} and ${j} overlap in ${cellPairs} planned cell pairs`);
				}
			}
			const fixedWorld = actualMeshes.filter((m) => !m.userData.turret && m.userData.floorIdx === descriptor.floorIdx - 1 && (m.userData.joist || [
				"stichbalken",
				"gratstichbalken",
				"staender",
				"bundstaender",
				"eckstaender"
			].includes(m.userData.kind))).map((m) => ({
				id: m.uuid,
				cells: actualStockCells(m)
			}));
			let montage;
			if (macroSourceProfile) {
				const rimBounds = model.rims.flatMap((owner) => owner.cells).reduce((bounds, cell) => ({
					min: Math.min(bounds.min, cell.bottom),
					max: Math.max(bounds.max, cell.top)
				}), {
					min: Infinity,
					max: -Infinity
				}), path = [[
					0,
					0,
					0
				], [
					0,
					rimBounds.max - rimBounds.min + 1,
					0
				]], fixedMeshes = fixedWorld.map((row) => actualMeshes.find((mesh) => mesh.uuid === row.id));
				if (fixedMeshes.some((mesh) => !mesh)) throw Error("Macro rim lift cannot bind every current lower structural obstacle");
				const lift = auditMacroRimPreassembledLift({
					movingMeshes: fresh,
					carrierMeshes: candidateCarrierMeshesByOwner.flat(),
					fixedMeshes,
					path,
					collisionGateM3: macroRimNativeCollisionGateM3
				}), selfCollisionRows = model.sourceProfileAudit.nativeOutputCollisionMeasurements?.rows ?? [], selfCollisionPassed = selfCollisionRows.length > 0 && selfCollisionRows.every((row) => Number.isFinite(row.overlapM3) && row.overlapM3 >= -1e-9 && row.overlapM3 <= macroRimNativeCollisionGateM3), cornerLapAssemblySequence = corners.joints.map((joint, jointIndex) => {
					const seatRows = componentSeatAudit.seats.filter((row) => row.kind === "corner-lap" && row.jointIndex === jointIndex && row.memberIndex === joint.upper && row.receiverMemberIndex === joint.lower), lowerComponents = componentSeatAudit.components.filter((row) => row.memberIndex === joint.lower), receiverAnchored = lowerComponents.length > 0 && lowerComponents.every((component) => component.seatRows.some((row) => row.kind === "carrier-cross-lap")), contactAreaM2 = seatRows.reduce((sum, row) => sum + (row.actualPositiveSeatSurfaceAreaM2 ?? 0), 0), fiveMmPassed = seatRows.length > 0 && seatRows.every((row) => row.negativeRejected === true);
					return {
						jointIndex,
						upperMemberIndex: joint.upper,
						upperFacet: plan.members[joint.upper]?.facet,
						receiverMemberIndex: joint.lower,
						receiverFacet: plan.members[joint.lower]?.facet,
						installDirectionWorld: [
							0,
							-1,
							0
						],
						seatY: joint.bottom,
						contactAreaM2,
						receiverCarrierSeatPassed: receiverAnchored,
						fiveMmWithdrawalPassed: fiveMmPassed,
						passed: contactAreaM2 > 0 && receiverAnchored && fiveMmPassed
					};
				}), openFacetGap = auditMacroRimOpenHousePassage(plan, descriptor);
				const cornerLapAssemblyPassed = cornerLapAssemblySequence.length > 0 && cornerLapAssemblySequence.every((row) => row.passed);
				if (!lift.passed || !selfCollisionPassed || !cornerLapAssemblyPassed || !openFacetGap.passed) throw new Error("Macro rim staged lift or directed open-chain preassembly audit failed: " + JSON.stringify({
					liftPassed: lift.passed,
					selfCollisionPassed,
					cornerLapAssemblyPassed,
					openFacetGapPassed: openFacetGap.passed,
					openFacetGap,
					cornerLapAssemblySequence,
					liftRows: lift.rows,
					endStateFailures: lift.rows.flatMap((row) => row.endStateGateFailures)
				}));
				const sequence = [...new Map(cornerLapAssemblySequence.map((row) => [row.upperMemberIndex, row])).values()], members = model.rims.map((_, index) => index), checkedObstacleIds = [...candidateCarrierMeshesByOwner.flat().map((mesh) => mesh.uuid), ...fixedWorld.map((row) => row.id)];
				montage = {
					schema: "actual-macro-rim-preassembled-lift-montage-v1",
					sequence: [{
						members,
						path: path.map((offset) => offset.slice()),
						pathDirection: "assembled-to-clearance; reverse this same translation to lower into the three carriers",
						checkedObstacles: checkedObstacleIds,
						temporaryMiterHoldingJigRequired: true
					}],
					unresolved: [],
					individualMemberWithdrawalNotUsed: true,
					checkedExternal: fixedWorld.length,
					preassembledLift: lift,
					cornerLapAssemblySequence: sequence,
					limitations: "All seven actual facet outputs travel together. The corner lap order is bound to actual directed receiver faces; carrier-backed miter-only corners require a temporary holding jig. The 1e-9 m3 Native path gate and final collision gate remain unchanged. No capacity, fastening, or whole-house approval claim."
				};
				model.sourceProfileAudit.preassembledRimLift = lift;
				model.sourceProfileAudit.cornerLapAssemblySequence = cornerLapAssemblySequence;
				model.sourceProfileAudit.openFacetGap = openFacetGap;
			} else if (nativeBody) {
				const remaining = new Set(plan.members.map((_, index) => index)), sequence = [], path = [[
					0,
					0,
					0
				], [
					0,
					1 + Math.max(...plan.members.map((m) => m.floorTop)) - Math.min(...plan.members.map((m) => m.floorBottom)),
					0
				]], carriers = candidateCarrierMeshesByOwner.flat(), fixedMeshes = fixedWorld.map((row) => actualMeshes.find((mesh) => mesh.uuid === row.id));
				while (remaining.size) {
					let next = null;
					for (const index of remaining) {
						const neighbours = [...fixedMeshes, ...[...remaining].filter((other) => other !== index).flatMap((other) => freshByOwner[other])];
						if (auditMacroRimPreassembledLift({
							movingMeshes: freshByOwner[index],
							carrierMeshes: carriers,
							fixedMeshes: neighbours,
							path,
							collisionGateM3: macroRimNativeCollisionGateM3
						}).passed) {
							next = index;
							sequence.push({
								members: [index],
								path,
								checkedObstacles: [...neighbours, ...carriers].map((m) => m.uuid)
							});
							break;
						}
					}
					if (next === null) throw Error("Montageweg am Hauptgebäude für die oberen Zapfen gesperrt: " + [...remaining].join(", "));
					remaining.delete(next);
				}
				montage = {
					schema: "actual-top-entry-rim-individual-lifts-v1",
					sequence,
					unresolved: [],
					checkedExternal: fixedWorld.length
				};
			} else {
				montage = planRimDisassembly(model, plan.members, {
					allowCornerPairs: true,
					fixed: fixedWorld,
					cornerPlan: corners
				});
				if (montage.unresolved.length) throw new Error("Montageweg am Hauptgebäude blockiert.");
			}
			freshByOwner.forEach((meshes, ownerIndex) => {
				for (const mesh of meshes) mesh.userData.rimBearingPath = bearing.paths[`rim-${ownerIndex}`] ?? null;
			});
			let receiverNegatives = nativeBody ? componentSeatAudit.negatives.map((row) => ({
				kind: row.kind,
				memberIndex: row.memberIndex,
				componentIndex: row.componentIndex,
				beamIndex: row.beamIndex ?? null,
				crossLapIndex: row.crossLapIndex ?? null,
				carrierRole: row.carrierRole ?? null,
				upper: row.kind === "corner-lap" && row.role === "upper" ? row.memberIndex : row.receiverMemberIndex ?? null,
				lower: row.kind === "corner-lap" && row.role === "lower" ? row.memberIndex : row.receiverMemberIndex ?? null,
				displacementM: row.displacementM,
				rejected: row.negativeRejected,
				uncoveredAreaM2: row.negativeUncoveredAreaM2
			})) : [];
			if (nativeBody) {
				if (!receiverNegatives.length || receiverNegatives.some((row) => !row.rejected)) throw new Error("Macro source-profile tenon or corner seat survived its actual 5 mm receiver negative");
			} else {
				receiverNegatives = [];
				for (const link of model.links) {
					const member = detachedMeshCopy(freshByOwner[link.memberIndex][0], { name: `rim-${link.memberIndex}-5mm-receiver-negative` });
					member.userData.machiningPlan = {
						...model.rims[link.memberIndex].recipe,
						tenonIndex: link.tenonIndex
					};
					const shifted = detachedMeshCopy(replacements[link.beamIndex], {
						name: `carrier-${link.beamIndex}-5mm-receiver-negative`,
						verticalOffsetM: .005
					}), negative = auditTenonSeat(member, shifted);
					receiverNegatives.push({
						kind: "tenon-receiver",
						memberIndex: link.memberIndex,
						beamIndex: link.beamIndex,
						displacementM: [
							0,
							.005,
							0
						],
						rejected: negative.findings.some((row) => row.kind === "tenon-seat-missing"),
						findings: negative.findings
					});
				}
				for (const joint of corners.joints) {
					const shifted = detachedMeshCopy(freshByOwner[joint.lower][0], {
						name: `rim-${joint.lower}-5mm-corner-receiver-negative`,
						verticalOffsetM: -.005
					}), coverage = prepareFloorCoverage([shifted], joint.bottom)({ outline: joint.outline });
					receiverNegatives.push({
						kind: "corner-lap-receiver",
						upper: joint.upper,
						lower: joint.lower,
						displacementM: [
							0,
							-.005,
							0
						],
						rejected: !coverage.covered,
						uncoveredAreaM2: coverage.uncoveredArea ?? null
					});
				}
			}
			const sourceProfileAudit = model.sourceProfileAudit ? Object.freeze({
				...model.sourceProfileAudit,
				receiverNegativeCount: receiverNegatives.length,
				allActualFiveMillimetreReceiverNegativesRejected: receiverNegatives.length > 0 && receiverNegatives.every((row) => row.rejected),
				componentSeatAudit: Object.freeze(componentSeatAudit),
				receiverNegatives: Object.freeze(receiverNegatives.map((row) => Object.freeze({ ...row })))
			}) : null;
			const oldGeometries = [...sources, ...oldRims].map((m) => m.geometry), unusedRimBoundaryGeometries = new Set(model.rims.map((owner) => owner.geometry).filter((geometry) => !fresh.some((mesh) => mesh.geometry === geometry)));
			sources.forEach((m, i) => {
				m.geometry = model.carriers[i].geometry;
				m.userData.machiningPlan = model.carriers[i].recipe;
				m.userData[keys[i]] = beams[i];
				m.userData.b = [...beams[i].b];
				if (model.carriers[i].coordinateFrame) setRimMeshWorldOrigin(m, model.carriers[i].coordinateFrame);
				if (sourceProfileAudit) m.userData.turretRimSourceProfile = sourceProfileAudit;
			});
			oldRims.forEach((m) => group.remove(m));
			fresh.forEach((m) => group.add(m));
			if (kit.pickables) {
				kit.pickables = kit.pickables.filter((m) => !oldRims.includes(m));
				kit.pickables.push(...fresh.filter((m) => !m.userData.noPick));
			}
			descriptor.compiledRim = true;
			descriptor.rimMembers = plan.members;
			descriptor.rimFacetRegions = plan.facetRegions ?? null;
			descriptor.cornerPlan = corners;
			descriptor.links = model.links;
			descriptor.crossLaps = model.crossLapPlan?.rows ?? [];
			if (sourceProfileAudit) descriptor.sourceProfileJoinery = sourceProfileAudit;
			applied.push({
				id: descriptor.id,
				floorIdx: descriptor.floorIdx,
				parts: fresh.length,
				bearing,
				montage,
				...sourceProfileAudit ? {
					sourceProfileAudit,
					receiverNegatives
				} : {}
			});
			model = null;
			for (const geometry of new Set(oldGeometries)) if (geometry.type !== "BoxGeometry" && !group.children.some((m) => m.geometry === geometry)) geometry.dispose();
			for (const geometry of unusedRimBoundaryGeometries) geometry.dispose();
		} catch (error) {
			const precision = error.precisionAudit, cell = error.partitionCell, profileVolumeBalance = error.profileVolumeBalance, partitionCellCollapse = cell ? {
				source: {
					outline: cell.source?.outline?.map((point) => point.slice()),
					bottom: cell.source?.bottom,
					top: cell.source?.top
				},
				encoded: {
					outline: cell.encoded?.outline?.map((point) => point.slice()),
					bottom: cell.encoded?.bottom,
					top: cell.encoded?.top
				},
				retained: cell.retained,
				sourceVolumeM3: cell.sourceVolume,
				encodedVolumeM3: cell.encodedVolume
			} : null;
			findings.push({
				id: descriptor.id,
				floorIdx: descriptor.floorIdx,
				issue: `Turm-Randanschluss: ${error.message}`,
				...sourceBlankSummary ? { sourceBlankSummary } : {},
				...partitionCellCollapse ? { partitionCellCollapse } : {},
				...profileVolumeBalance ? { profileVolumeBalance } : {},
				...precision ? { precisionLoss: {
					schema: precision.schema,
					exactPolygonCount: precision.exactPolygonCount,
					legacyPolygonCount: precision.legacyPolygonCount,
					positiveExactCellCount: precision.positiveExactCellCount,
					mismatchCount: precision.findings.length,
					lostRetainedVolumeExactM3: precision.lostRetainedVolumeExactM3,
					lostRetainedVolumeM3: precision.lostRetainedVolumeM3,
					extraRetainedVolumeExactM3: precision.extraRetainedVolumeExactM3,
					extraRetainedVolumeM3: precision.extraRetainedVolumeM3,
					witnesses: precision.findings.slice(0, 3)
				} } : {}
			});
		} finally {
			if (model) {
				const generated = new Set([...model.carriers, ...model.rims].flatMap((p) => [p.geometry, ...(p.componentRows ?? []).map((row) => row.geometry)]));
				for (const geometry of generated) geometry?.dispose?.();
			}
		}
	}
	group.updateMatrixWorld(true);
	const report = {
		applied,
		findings,
		limitations: "Geometrische Anschluss- und Montageprüfung. Tragfähigkeit, Sicherung, Aussteifung, Fassaden-/Dachanschluss und vollständige Gebäudewege bleiben getrennt zu prüfen."
	};
	if (beforeRows) recordTurretRimProducer(group, report, beforeRows);
	return report;
}

//#endregion
export { applyTurretRimJoints, auditMacroRimOpenHousePassage, qualifyCurrentTurretSillRimFit };