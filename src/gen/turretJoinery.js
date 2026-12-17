import { intersectConvex } from "./perimeterFill.js";
import { machinedStock, sweptStockCollisions } from "./machinedStock.js";
import { verifiedMachinedStock } from "./verifiedMachining.js";
import { spatialOverlapVolume, spatialPathCollisions, spatialRecipeFromMesh, spatialStockInFrame, spatialStock_exports } from "./spatialStock.js";
import { planRoofReceivingSurfaceCoverage } from "./roofSurfaceOpening.js";
import { actualTriangleFaceContacts, auditActualLogicalOwnerIntersections, cleanExactF32ZeroAreaTrianglesConformally } from "./actualTriangleShell.js";
import { prepareFloorCoverage } from "./floorCoverage.js";
import { auditAssembly } from "./assemblyAudit.js";
import { planHorizontalTenon } from "./tenonPlan.js";
import { auditTenonSeat } from "./tenonAudit.js";
import { assertCurrentMainTimberPrefixOwnerCells, auditHouseNativeContactRestCore } from "./houseBeamJoints.js";
import { actualHorizontalPrism } from "./orielJoistAudit.js";
import { Box3, BoxGeometry, BufferGeometry, ExtrudeGeometry, Float32BufferAttribute, Group, Matrix3, Matrix4, Mesh, Shape, Triangle, Vector3 } from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

//#region ../src/gen/turretJoinery.js
const ceilingReturnMaterials = (m) => Array.isArray(m.material) ? [...m.material] : [m.material];
const turretJoistProducerReceipts = /* @__PURE__ */ new WeakMap();
const latestTurretJoistProducerByGroup = /* @__PURE__ */ new WeakMap();
const turretHeadSingleCompileCacheSymbol = Symbol.for("fachwerk-generator.turret-head-single-compile-cache.v1");
if (!(globalThis[turretHeadSingleCompileCacheSymbol] instanceof Map)) Object.defineProperty(globalThis, turretHeadSingleCompileCacheSymbol, {
	value: /* @__PURE__ */ new Map(),
	configurable: true
});
const turretHeadKeySingleCompileCache = globalThis[turretHeadSingleCompileCacheSymbol];
const macroWallPlans = /* @__PURE__ */ new WeakMap();
const macroWallPreparations = /* @__PURE__ */ new WeakMap();
const macroWallNativeOwners = /* @__PURE__ */ new WeakMap();
const macroNativeRecipeSources = /* @__PURE__ */ new WeakMap();
const macroRoofFloorPlans = /* @__PURE__ */ new WeakMap();
function macroWallSourceState(source) {
	if (!source?.isMesh || source.isSkinnedMesh || source.isInstancedMesh) throw Error("Macro wall frame needs ordinary actual source actors");
	source.updateWorldMatrix(true, false, true);
	const g = source.geometry, p = g?.attributes.position, ix = g?.index, count = ix?.count ?? p?.count;
	if (!(p?.array instanceof Float32Array) || p.itemSize !== 3 || p.normalized || p.isInterleavedBufferAttribute || !count || count % 3 || g.drawRange.start !== 0 || g.drawRange.count !== Infinity && g.drawRange.count !== count || !source.matrixWorld.elements.every(Number.isFinite)) throw Error("Macro wall frame needs complete finite actual Float32 sources");
	return {
		source,
		geometry: g,
		material: source.material,
		payload: JSON.stringify([
			source.matrix.toArray(),
			source.matrixWorld.toArray(),
			Object.entries(g.attributes).map(([key, a]) => [
				key,
				a.itemSize,
				a.normalized,
				Array.from(a.array)
			]),
			ix ? Array.from(ix.array) : null,
			source.userData.kind,
			source.userData.label,
			source.userData.floorIdx,
			source.userData.a,
			source.userData.b,
			source.userData.turretWallSourceFrame
		])
	};
}
const macroWallSourceUnchanged = (row) => {
	const current = macroWallSourceState(row.source);
	return current.geometry === row.geometry && current.material === row.material && current.payload === row.payload;
};
const macroWallPlanKey = (plan) => JSON.stringify({
	schema: plan.schema,
	dimensions: plan.dimensions,
	unresolved: plan.unresolved,
	fullRemovalSources: plan.fullRemovalSources.map((mesh) => mesh.uuid),
	grammarEvolutions: plan.grammarEvolutions,
	lowerBoundaryPairs: plan.lowerBoundaryPairs.map((row) => [row.sourceMesh.uuid, row.receiverMesh.uuid]),
	owners: plan.owners.map((row) => ({
		id: row.id,
		kind: row.kind,
		floorIdx: row.floorIdx,
		source: row.source.uuid
	})),
	facets: plan.facets.map((row) => ({
		...row,
		wallSource: row.wallSource.uuid,
		midrail: row.midrail.id,
		posts: row.posts.map((r) => r.id),
		sill: row.sill.id,
		head: row.head.id,
		headerReceiver: row.headerReceiver?.source.uuid ?? null,
		reservedHeaderContacts: row.reservedHeaderContacts?.map((p) => ({
			source: p.source.uuid,
			neighbor: p.neighbor.uuid,
			areaM2: p.areaM2,
			patches: p.patches,
			patchMeasurements: p.patchMeasurements ?? null
		})),
		rows: row.rows.map((r) => ({
			id: r.id,
			source: r.source.uuid,
			role: r.role,
			a: r.a,
			b: r.b,
			crossHeightM: r.crossHeightM,
			crossDepthM: r.crossDepthM,
			mannRailFoot: r.mannRailFoot ?? false,
			headerFoot: r.headerFoot ?? false,
			headerFootGeometry: r.headerFootGeometry,
			sourceEvolution: r.sourceEvolution
		})),
		windowRails: row.windowRails.map((r) => r.id),
		windowJambs: row.windowJambs.map((r) => r.id)
	}))
});
function auditSourceAuthoredTurretWallFramePlan(plan) {
	const bound = macroWallPlans.get(plan);
	if (!bound || plan.root !== bound.root || plan.shaftBoundary !== bound.shaftBoundary || macroWallPlanKey(plan) !== bound.key || plan.fullRemovalSources.length !== bound.fullRemovalSources.length || bound.fullRemovalSources.some((mesh, i) => plan.fullRemovalSources[i] !== mesh) || plan.environment.length !== bound.environment.length || bound.environment.some((mesh, i) => plan.environment[i] !== mesh) || bound.providedEnvironment && (bound.providedEnvironment.length !== bound.environment.length || bound.environment.some((mesh, i) => bound.providedEnvironment[i] !== mesh)) || bound.bindings.some((row) => !macroWallSourceUnchanged(row))) throw Error("The complete macro wall source, finite rule plan or current environment changed");
	return {
		schema: "source-authored-complete-macro-turret-wall-frame-plan-audit-v1",
		passed: true,
		sourceOwnerCount: plan.owners.length,
		facetCount: plan.facets.length,
		patternOwnerCount: plan.patternOwnerCount,
		layoutPassed: plan.unresolved.length === 0,
		unresolvedCount: plan.unresolved.length,
		geometryEmissionPassed: false,
		wholeAssemblyApproved: false,
		capacityApproved: false
	};
}
function macroWallAxisUv(mesh, a, b) {
	mesh.updateWorldMatrix(true, false);
	const origin = new Vector3(...a), axis = new Vector3(...b).sub(origin).normalize(), section = new Vector3(0, 1, 0).addScaledVector(axis, -axis.y);
	if (section.lengthSq() < .01) section.set(1, 0, 0).addScaledVector(axis, -axis.x);
	section.normalize();
	const other = axis.clone().cross(section), p = mesh.geometry.attributes.position, uv = [];
	for (let i = 0; i < p.count; i++) {
		const v = new Vector3().fromBufferAttribute(p, i).applyMatrix4(mesh.matrixWorld).sub(origin);
		uv.push(v.dot(axis), v.dot(section) + v.dot(other));
	}
	mesh.geometry.setAttribute("uv", new Float32BufferAttribute(uv, 2));
	delete mesh.userData.beamWorldUvSource;
	mesh.userData.macroWallMetricUv = {
		schema: "authored-macro-wall-beam-axis-metric-v1",
		origin: a.slice(),
		axisWorld: axis.toArray(),
		unitsPerWorldMetre: 1,
		inheritedSourceFaceUvClaim: false
	};
}
function assertMacroNativeSourceContext(context) {
	if (context.kind === "wall-frame") {
		if (macroWallPreparations.get(context.prepared)?.synchronousOwnerBatch) return;
		return auditSourceAuthoredTurretWallFramePlan(context.prepared.plan);
	}
	if (context.kind === "roof-floor-node") return auditSourceAuthoredTurretRoofFloorNodePlan(context.plan);
	if (context.kind === "lower-carrier") return assertLowerCarrierNativeContext(context.binding);
	throw Error("Unknown private Native macro source context");
}
function macroNativeBindings(stocks) {
	return [...new Set(stocks.flatMap((stock) => stock.actualBindings ?? [stock]))];
}
function macroNativeBoundaryMesh(data, frame, material) {
	const positions = [];
	for (let i = 0; i < data.vertProperties.length; i += data.numProp) positions.push(...data.vertProperties.slice(i, i + 3));
	const indices = Array.from(data.triVerts), raw = new BufferGeometry();
	raw.setAttribute("position", new Float32BufferAttribute(positions, 3));
	raw.setIndex(indices);
	let clean;
	try {
		clean = cleanExactF32ZeroAreaTrianglesConformally(raw);
	} catch (error) {
		const failed = new Mesh(raw, material);
		failed.matrixAutoUpdate = false;
		failed.matrix.fromArray(frame);
		failed.updateMatrixWorld(true);
		const p = raw.attributes.position, ix = raw.index, count = ix?.count ?? p.count, keyOf = (point) => point.map((value) => Math.fround(value)).join(","), edges = /* @__PURE__ */ new Map(), zeroTriangles = [], vertexAt = (i) => ix ? ix.getX(i) : i;
		for (let i = 0; i < count; i += 3) {
			const vertices = [
				0,
				1,
				2
			].map((k) => {
				const j = vertexAt(i + k);
				return [
					p.getX(j),
					p.getY(j),
					p.getZ(j)
				];
			}), normal = new Vector3(...vertices[1]).sub(new Vector3(...vertices[0])).cross(new Vector3(...vertices[2]).sub(new Vector3(...vertices[0]))).toArray();
			if (normal.every((value) => value === 0) && zeroTriangles.length < 24) zeroTriangles.push({
				triangle: i / 3,
				vertices
			});
			for (let k = 0; k < 3; k++) {
				const a = vertices[k], b = vertices[(k + 1) % 3], ka = keyOf(a), kb = keyOf(b), key = ka < kb ? ka + "|" + kb : kb + "|" + ka, row = edges.get(key) ?? {
					count: 0,
					direction: 0,
					triangles: []
				};
				row.count++;
				row.direction += ka < kb ? 1 : -1;
				row.triangles.push({
					triangle: i / 3,
					vertices,
					normal
				});
				edges.set(key, row);
			}
		}
		error.actualMacroBoundaryDiagnostic = {
			schema: "failed-owner-exact-f32-edge-adjacency-v1",
			frame: frame.slice(),
			vertexCount: p.count,
			triangleCount: count / 3,
			zeroTriangles,
			overusedEdges: [...edges].filter(([, row]) => row.count !== 2 || row.direction !== 0).slice(0, 8).map(([edge, row]) => ({
				edge,
				...row
			}))
		};
		error.actualMacroOwnerMeshes = [failed];
		throw error;
	} finally {
		raw.dispose();
	}
	const geometry = clean.geometry.index ? clean.geometry.toNonIndexed() : clean.geometry;
	if (geometry !== clean.geometry) clean.geometry.dispose();
	geometry.computeVertexNormals();
	const mesh = new Mesh(geometry, material);
	mesh.matrixAutoUpdate = false;
	mesh.matrix.fromArray(frame);
	mesh.updateMatrixWorld(true);
	mesh.userData.nativeBoundaryCleanup = {
		schema: "native-complete-positive-boundary-zero-face-ledger-v1",
		nativeTriangleCount: data.triVerts.length / 3,
		removedExactZeroTriangleOrdinals: clean.removedTriangleOrdinals,
		conformalEdgeSplits: clean.conformalEdgeSplits,
		emittedPositiveTriangleCount: (geometry.index?.count ?? geometry.attributes.position.count) / 3,
		allPositiveNativeTrianglesRetained: true
	};
	return mesh;
}
function macroNativeBoundaryPartition(source, retained, removed, S) {
	const originalSource = source, sourcePosition = source.geometry.attributes.position, sourceIndex = source.geometry.index, sourceTriangleCount = (sourceIndex?.count ?? sourcePosition.count) / 3, needsMeasurementView = Array.from({ length: sourceTriangleCount }, (_, i) => [
		0,
		1,
		2
	].map((k) => new Vector3().fromBufferAttribute(sourcePosition, sourceIndex ? sourceIndex.getX(i * 3 + k) : i * 3 + k).applyMatrix4(source.matrixWorld))).some((points) => new Triangle(...points).getNormal(new Vector3()).lengthSq() === 0);
	let sourceMeasurement = {
		schema: "source-exact-zero-face-measurement-view-v1",
		originalTriangleCount: sourceTriangleCount,
		removedExactZeroTriangleOrdinals: [],
		allPositiveBoundaryPreserved: true,
		originalSourceAttributesAndPoseUnchanged: true,
		rawSourceClosedShellClaim: false
	}, measurementGeometry;
	if (needsMeasurementView) {
		const input = source.geometry.clone();
		input.clearGroups();
		let clean;
		try {
			clean = cleanExactF32ZeroAreaTrianglesConformally(input);
		} finally {
			input.dispose();
		}
		measurementGeometry = clean.geometry;
		if (!clean.removedTriangleOrdinals.length) {
			measurementGeometry.dispose();
			throw Error("A positive source face collapses only in world Double coordinates; no source triangle was removed");
		}
		const view = new Mesh(clean.geometry, source.material);
		view.matrixAutoUpdate = false;
		view.matrix.copy(source.matrixWorld);
		view.updateMatrixWorld(true);
		source = view;
		sourceMeasurement = {
			...sourceMeasurement,
			removedExactZeroTriangleOrdinals: clean.removedTriangleOrdinals,
			conformalEdgeSplits: clean.conformalEdgeSplits,
			measuredTriangleCount: (clean.geometry.index?.count ?? clean.geometry.attributes.position.count) / 3
		};
	}
	const retainedMeshes = Array.isArray(retained) ? retained : [retained], removedMeshes = Array.isArray(removed) ? removed : removed ? [removed] : [], modelPrecisionM = 1e-5, parts = [...retainedMeshes, ...removedMeshes], meshes = [source, ...parts], normals = new Map(meshes.map((mesh) => {
		const p = mesh.geometry.attributes.position, ix = mesh.geometry.index, linear = new Matrix3().setFromMatrix4(mesh.matrixWorld), rows = [];
		for (let i = 0; i < (ix?.count ?? p.count); i += 3) {
			const a = new Vector3().fromBufferAttribute(p, ix ? ix.getX(i) : i), b = new Vector3().fromBufferAttribute(p, ix ? ix.getX(i + 1) : i + 1), c = new Vector3().fromBufferAttribute(p, ix ? ix.getX(i + 2) : i + 2), n = b.sub(a).applyMatrix3(linear).cross(c.sub(a).applyMatrix3(linear));
			if (!(n.lengthSq() > 0)) throw Error("The source partition contains a nonpositive actual face");
			rows.push(n.normalize());
		}
		return [mesh, rows];
	})), checks = [], temporary = [];
	const subset = (source, ordinals) => {
		const g = new BufferGeometry(), ix = source.geometry.index;
		g.setAttribute("position", source.geometry.attributes.position);
		g.setIndex(ordinals.flatMap((i) => [
			0,
			1,
			2
		].map((k) => ix ? ix.getX(i * 3 + k) : i * 3 + k)));
		temporary.push(g);
		const mesh = new Mesh(g, source.material);
		mesh.userData = {
			macroBoundarySubsetSourceUuid: source.uuid,
			macroBoundarySubsetSourceKind: source.userData.kind ?? null,
			macroBoundarySubsetSourceLabel: source.userData.label ?? source.name ?? null
		};
		mesh.matrixAutoUpdate = false;
		mesh.matrix.copy(source.matrixWorld);
		mesh.updateMatrixWorld(true);
		return mesh;
	};
	try {
		for (const panel of meshes) {
			const receivers = panel === source ? parts : [source, ...parts.filter((mesh) => mesh !== panel)], groups = [];
			for (const [ordinal, normal] of normals.get(panel).entries()) {
				let group = groups.find((row) => row.normal.distanceTo(normal) < 1e-12);
				if (!group) {
					group = {
						normal,
						ordinals: []
					};
					groups.push(group);
				}
				group.ordinals.push(ordinal);
			}
			let maximumDistanceM = 0, uncoveredAreaM2 = 0, completeFiniteCoveragePassed = true, triangleCount = 0;
			for (const group of groups) {
				const eligible = receivers.flatMap((receiver) => {
					const sameExterior = panel === source || receiver === source, ordinals = normals.get(receiver).flatMap((n, i) => {
						const dot = group.normal.dot(n);
						return (sameExterior ? dot >= .999999 : dot <= -.999999) ? [i] : [];
					});
					return ordinals.length ? [subset(receiver, ordinals)] : [];
				});
				triangleCount += group.ordinals.length;
				if (!eligible.length) {
					completeFiniteCoveragePassed = false;
					continue;
				}
				let coverage;
				try {
					coverage = planRoofReceivingSurfaceCoverage({
						panels: [subset(panel, group.ordinals)],
						receivers: eligible
					}).coverage;
				} catch (error) {
					const zeroWorldTriangles = (meshes) => meshes.flatMap((mesh) => {
						const p = mesh.geometry.attributes.position, ix = mesh.geometry.index, count = ix?.count ?? p.count, rows = [];
						for (let i = 0; i < count; i += 3) {
							const points = [
								0,
								1,
								2
							].map((k) => {
								const j = ix ? ix.getX(i + k) : i + k;
								return new Vector3().fromBufferAttribute(p, j).applyMatrix4(mesh.matrixWorld);
							}), area = new Triangle(...points).getArea();
							if (!(area > 0) && rows.length < 8) rows.push({
								meshUuid: mesh.uuid,
								sourceUuid: mesh.userData.macroBoundarySubsetSourceUuid ?? null,
								kind: mesh.userData.kind ?? mesh.userData.macroBoundarySubsetSourceKind ?? null,
								label: mesh.userData.label ?? mesh.userData.macroBoundarySubsetSourceLabel ?? mesh.name ?? null,
								triangleOrdinal: i / 3,
								areaM2: area,
								points: points.map((p) => p.toArray())
							});
						}
						return rows;
					});
					error.macroReceivingTriangleDiagnostic = {
						schema: "nonpositive-world-triangle-receiver-context-v1",
						panel: {
							uuid: panel.uuid,
							kind: panel.userData.kind ?? null,
							label: panel.userData.label ?? null
						},
						receivers: eligible.map((mesh) => ({
							uuid: mesh.uuid,
							kind: mesh.userData.kind ?? null,
							label: mesh.userData.label ?? mesh.name ?? null
						})),
						zeroWorldTriangles: zeroWorldTriangles(eligible),
						panelZeroWorldTriangles: zeroWorldTriangles([panel])
					};
					throw error;
				}
				completeFiniteCoveragePassed &&= coverage.passed;
				maximumDistanceM = Math.max(maximumDistanceM, ...coverage.rows.map((row) => row.maximumDistanceM));
				uncoveredAreaM2 += coverage.rows.reduce((sum, row) => sum + row.uncoveredAreaM2, 0);
			}
			checks.push({
				role: panel === source ? "source-to-complete-partition" : retainedMeshes.includes(panel) ? "retained-to-source-and-opposed-partition" : "removed-to-source-and-opposed-partition",
				triangleCount,
				completeFiniteCoveragePassed,
				maximumDistanceM,
				orientationPassed: true,
				uncoveredAreaM2,
				passed: completeFiniteCoveragePassed && maximumDistanceM <= modelPrecisionM
			});
		}
	} catch (error) {
		measurementGeometry?.dispose();
		throw error;
	} finally {
		temporary.forEach((g) => g.dispose());
	}
	const physical = meshes.map((mesh) => S.createSpatialNativePhysicalComponentsForMesh(mesh)), volumes = physical.map((row, i) => row.components.reduce((sum, c) => sum + c.signedVolumeM3, 0) * Math.abs(meshes[i].matrixWorld.determinant()));
	measurementGeometry?.dispose();
	return {
		schema: "actual-finite-source-keep-removed-boundary-partition-v1",
		passed: checks.every((row) => row.passed),
		modelPrecisionM,
		checks,
		sourceUuid: originalSource.uuid,
		sourceMeasurement,
		removedBoundaryCleanup: removedMeshes.map((mesh) => mesh.userData.nativeBoundaryCleanup ?? null),
		originalActualShellM3: volumes[0],
		retainedActualShellM3: volumes.slice(1, 1 + retainedMeshes.length).reduce((s, v) => s + v, 0),
		removedActualShellM3: volumes.slice(1 + retainedMeshes.length).reduce((s, v) => s + v, 0),
		actualShellVolumeBalanceDifferenceM3: volumes[0] - volumes.slice(1).reduce((s, v) => s + v, 0),
		closedPositivePhysicalComponents: physical.map((row) => row.components.length),
		allSourceAndCutFacesAccountedFor: checks.every((row) => row.completeFiniteCoveragePassed),
		internalCutFacesOppositelyOriented: checks.every((row) => row.completeFiniteCoveragePassed && row.orientationPassed),
		exactVolumeParityClaim: false,
		method: "Complete bidirectional finite triangle coverage within the declared 0.01 mm source boundary model precision, including opposite orientation of internal cut faces; actual Float32 shells and Double poses"
	};
}
function macroNativePartitionMeshDiagnostic(data, frame) {
	const matrix = new Matrix4().fromArray(frame), positionsF64 = [], positionsF32 = [], worldPositionsF32 = [], bounds = new Box3();
	for (let i = 0; i < data.vertProperties.length; i += data.numProp) {
		const point = [
			data.vertProperties[i],
			data.vertProperties[i + 1],
			data.vertProperties[i + 2]
		], f32 = point.map(Math.fround), world = new Vector3(...f32).applyMatrix4(matrix).toArray();
		positionsF64.push(...point);
		positionsF32.push(...f32);
		worldPositionsF32.push(...world);
		bounds.expandByPoint(new Vector3(...world));
	}
	const indices = Array.from(data.triVerts), areaOf = (positions) => {
		let area = 0;
		for (let i = 0; i < indices.length; i += 3) {
			const a = new Vector3(...positions.slice(indices[i] * 3, indices[i] * 3 + 3)), b = new Vector3(...positions.slice(indices[i + 1] * 3, indices[i + 1] * 3 + 3)), c = new Vector3(...positions.slice(indices[i + 2] * 3, indices[i + 2] * 3 + 3));
			area += new Triangle(a, b, c).getArea();
		}
		return area;
	};
	return {
		numProp: data.numProp,
		vertexCount: positionsF64.length / 3,
		triangleCount: indices.length / 3,
		positionsF64,
		positionsF32,
		worldPositionsF32,
		indices,
		localTriangleAreaF64M2: areaOf(positionsF64),
		localTriangleAreaF32M2: areaOf(positionsF32),
		worldTriangleAreaF32M2: areaOf(worldPositionsF32),
		worldBounds: bounds.isEmpty() ? null : {
			min: bounds.min.toArray(),
			max: bounds.max.toArray()
		},
		frame: matrix.toArray()
	};
}
function compileMacroNativeRecord({ record, recipe, stocks, S, sourceContext }) {
	assertMacroNativeSourceContext(sourceContext);
	const source = record.source, frame = recipe.sourceAuthoringFrame ?? record.blank.matrixWorld.toArray(), pose = new Matrix4().fromArray(frame), scale = Math.abs(pose.determinant()), owned = [], meshes = [], removedMeshes = [];
	let mesh;
	const keep = (value) => (owned.push(value), value), positive = (value) => Math.max(0, value), bindings = macroNativeBindings(stocks), shapeKey = (node) => {
		const { sourceAuthoringFrame, ...shape } = node;
		return JSON.stringify(shape);
	}, sourceKey = shapeKey(record.own.recipe), cutsOf = (node) => shapeKey(node) === sourceKey ? [] : node?.difference && !node.matrix ? (() => {
		const before = cutsOf(node.difference[0]);
		return before && [...before, node.difference[1]];
	})() : null;
	try {
		const original = S.spatialStockInFrame(record.own.recipe, frame, {
			actualSources: macroNativeBindings([record.own]),
			retainNative: true
		});
		keep(original.native);
		const cuts = cutsOf(recipe);
		if (!cuts) throw Error("The Native macro partition requires its original bound source and complete difference cutter roster");
		let removed = null, retained, cutterStock = null;
		if (cuts.length) {
			cutterStock = S.spatialStockInFrame(cuts.length === 1 ? cuts[0] : { union: cuts }, frame, {
				actualSources: bindings,
				retainNative: true
			});
			keep(cutterStock.native);
			const split = original.native.split(cutterStock.native);
			removed = keep(split[0]);
			retained = keep(split[1]);
		} else retained = keep(original.native.transform(new Matrix4().toArray()));
		if ([removed, retained].some((part) => part && part.status() !== "NoError") || !(retained.volume() > 0)) throw Error("The complete source/cutter partition has no valid retained body");
		if (sourceContext.kind === "lower-carrier" && removed?.isEmpty() && removed.volume() === 0 && retained.volume() === original.native.volume()) return { unchangedActualSource: true };
		const planned = {
			native: retained,
			volume: retained.volume() * scale
		}, added = keep(retained.subtract(original.native)), remainingSource = keep(original.native.subtract(removed ? keep(retained.add(removed)) : retained)), positions = [], nativeParts = record.allowMultipleFloorComponents ? retained.decompose().map(keep) : [retained], physicalParts = [], cleanups = [];
		let generatedFaceOffset = 0;
		for (const [partIndex, part] of nativeParts.entries()) {
			if (part.status() !== "NoError" || !(part.volume() > 0)) throw Error("The Native floor decomposition contains an invalid/nonpositive body");
			const actor = macroNativeBoundaryMesh(part.getMesh(), frame, source.material);
			meshes.push(actor);
			mesh = actor;
			const geometry = actor.geometry;
			cleanups.push({
				nativeComponentIndex: partIndex,
				...actor.userData.nativeBoundaryCleanup
			});
			positions.push(...geometry.attributes.position.array);
			actor.name = (source.name || record.role) + "-" + source.uuid + "-native-macro-part-" + partIndex;
			actor.userData = { ...source.userData };
			if (record.row.a && record.row.b) {
				actor.userData.a = record.row.a.slice();
				actor.userData.b = record.row.b.slice();
			}
			for (const key of [
				"machiningPlan",
				"sourceAuthoredRoofJointStock",
				"spatialRecipe",
				"roofEndSourceProfile",
				"sourceAuthoredTurretAperture",
				"sourceAuthoringRole",
				"sourceUuid",
				"beamWorldUvSource"
			]) delete actor.userData[key];
			if (record.uvAdapter) {
				const p = geometry.attributes.position, n = geometry.attributes.normal, nm = new Matrix3().getNormalMatrix(actor.matrixWorld), uv = [];
				for (let i = 0; i < p.count; i += 3) {
					const worldFace = [
						0,
						1,
						2
					].map((k) => new Vector3().fromBufferAttribute(p, i + k).applyMatrix4(actor.matrixWorld)), faceNormal = new Vector3().fromBufferAttribute(n, i).applyNormalMatrix(nm);
					for (const point of worldFace) uv.push(...record.uvAdapter.uvAt(point, {
						faceIndex: generatedFaceOffset + i / 3,
						faceNormal: faceNormal.toArray(),
						worldFace
					}));
				}
				geometry.setAttribute("uv", new Float32BufferAttribute(uv, 2));
				actor.userData.macroActualSourceMetricUv = record.uvAdapter.receipt;
			} else macroWallAxisUv(actor, record.row.a, record.row.b);
			const physical = S.createSpatialNativePhysicalComponentsForMesh(actor);
			if (physical.components.length !== 1) throw Error("An actual Native component is not one strict closed positive physical shell");
			physicalParts.push({
				mesh: actor,
				physical,
				nativeVolumeM3: part.volume() * scale
			});
			generatedFaceOffset += physical.triangleCount;
		}
		if (!meshes.length || !record.allowMultipleFloorComponents && meshes.length !== 1) throw Error("The structural macro owner is not exactly one complete body");
		if (removed && removed.volume() > 0) for (const [partIndex, part] of removed.decompose().map(keep).entries()) {
			if (part.status() !== "NoError" || !(part.volume() > 0)) {
				const zeroMesh = part.getMesh(), source = record.own.source, position = source.geometry.attributes.position, index = source.geometry.index, sourceBoundary = {
					sourceUuid: source.uuid,
					kind: source.userData.kind,
					label: source.userData.label ?? null,
					pose: source.matrixWorld.toArray(),
					positions: Array.from(position.array),
					indices: index ? Array.from(index.array) : Array.from({ length: position.count }, (_, i) => i),
					positionArrayType: position.array.constructor.name,
					indexArrayType: index?.array.constructor.name ?? null,
					userDataAB: {
						a: source.userData.a ?? null,
						b: source.userData.b ?? null
					}
				}, cutterSourceBindings = bindings.map((binding) => ({
					sourceUuid: binding.source?.uuid ?? null,
					kind: binding.source?.userData.kind ?? null,
					label: binding.source?.userData.label ?? null,
					recipeBytes: JSON.stringify(binding.recipe ?? null).length,
					signature: binding.original?.signature ?? null,
					matrixWorld: binding.original?.matrixWorld ?? binding.source?.matrixWorld?.toArray() ?? null,
					positionCount: binding.original?.positions?.length ?? binding.source?.geometry?.attributes?.position?.array?.length ?? null,
					indexCount: binding.original?.indices?.length ?? binding.source?.geometry?.index?.array?.length ?? null
				})), summary = {
					partIndex,
					status: part.status(),
					volumeM3: part.volume(),
					removedVolumeM3: removed.volume(),
					zeroMeshVertexCount: zeroMesh.vertProperties.length / zeroMesh.numProp,
					zeroMeshTriangleCount: zeroMesh.triVerts.length / 3,
					sourceUuid: source.uuid,
					sourceKind: source.userData.kind,
					cutterTriangleCount: cutterStock?.native.getMesh().triVerts.length / 3
				};
				const error = /* @__PURE__ */ new Error("The Native removed partition contains an invalid/nonpositive body: " + JSON.stringify(summary));
				error.nativeZeroPartitionDiagnostic = {
					schema: "native-zero-removed-component-source-cutter-diagnostic-v1",
					summary,
					zeroComponent: {
						status: part.status(),
						volumeM3: part.volume(),
						boundary: macroNativePartitionMeshDiagnostic(zeroMesh, frame)
					},
					fullRemovedNativeBoundary: macroNativePartitionMeshDiagnostic(removed.getMesh(), frame),
					cutterNativeBoundary: cutterStock ? macroNativePartitionMeshDiagnostic(cutterStock.native.getMesh(), frame) : null,
					sourceBoundary,
					sourceRecipe: record.own.recipe,
					completeDifferenceRecipe: recipe,
					cutterSourceBindings,
					cutterSourceCount: bindings.length,
					sourceAuthoringFrame: frame,
					toolRosterComplete: true
				};
				throw error;
			}
			removedMeshes.push(macroNativeBoundaryMesh(part.getMesh(), frame, source.material));
		}
		mesh = meshes[0];
		const boundaryCleanup = {
			schema: "native-complete-positive-component-roster-v1",
			nativeComponentCount: nativeParts.length,
			components: cleanups,
			allPositiveNativeTrianglesRetained: cleanups.every((row) => row.allPositiveNativeTrianglesRetained)
		}, triangleCount = physicalParts.reduce((sum, row) => sum + row.physical.triangleCount, 0), boundaryPartition = macroNativeBoundaryPartition(record.own.source, meshes, removedMeshes, S), originalM3 = original.volume, plannedRetainedM3 = planned.volume, plannedRemovedM3 = positive((removed?.volume() ?? 0) * scale), addedM3 = positive(added.volume() * scale), retainedM3 = physicalParts.reduce((sum, row) => sum + row.physical.components[0].signedVolumeM3 * scale, 0), nativeConservationErrorM3 = Math.abs(originalM3 - plannedRetainedM3 - plannedRemovedM3), uncoveredSourceM3 = positive(remainingSource.volume() * scale);
		const matrix = pose.elements, halfUlp = (value) => {
			const a = Math.abs(value);
			return a === 0 ? 2 ** -150 : 2 ** Math.max(-150, Math.floor(Math.log2(a)) - 24);
		};
		let maximumExportCellRadiusUpperBoundM = 0, maximumWorldMagnitudeM = 0;
		for (let i = 0; i < positions.length; i += 3) {
			const radii = positions.slice(i, i + 3).map(halfUlp), worldRadii = [
				0,
				1,
				2
			].map((axis) => radii.reduce((sum, r, k) => sum + Math.abs(matrix[k * 4 + axis]) * r, 0));
			maximumExportCellRadiusUpperBoundM = Math.max(maximumExportCellRadiusUpperBoundM, Math.hypot(...worldRadii));
			maximumWorldMagnitudeM = Math.max(maximumWorldMagnitudeM, new Vector3(...positions.slice(i, i + 3)).applyMatrix4(pose).length());
		}
		const affineArithmeticUpperBoundM = 64 * Number.EPSILON * Math.max(1, maximumWorldMagnitudeM), maximumWorldErrorUpperBoundM = maximumExportCellRadiusUpperBoundM + affineArithmeticUpperBoundM, boundaryTubeRadiusM = 2 * maximumWorldErrorUpperBoundM, linear = new Matrix3().setFromMatrix4(pose);
		let boundaryQuantizationVolumeUpperBoundM3 = 0;
		for (const actor of meshes) {
			const fp = actor.geometry.attributes.position;
			for (let i = 0; i < fp.count; i += 3) {
				const a = new Vector3().fromBufferAttribute(fp, i), b = new Vector3().fromBufferAttribute(fp, i + 1), c = new Vector3().fromBufferAttribute(fp, i + 2), ab = b.clone().sub(a).applyMatrix3(linear), ac = c.clone().sub(a).applyMatrix3(linear), bc = c.clone().sub(b).applyMatrix3(linear), area = ab.clone().cross(ac).length() / 2, perimeter = ab.length() + ac.length() + bc.length(), r = boundaryTubeRadiusM;
				boundaryQuantizationVolumeUpperBoundM3 += 2 * area * r + Math.PI / 2 * perimeter * r * r + 4 * Math.PI / 3 * r * r * r;
			}
		}
		boundaryQuantizationVolumeUpperBoundM3 /= 1 - 64 * Number.EPSILON * Math.max(1, triangleCount);
		const kernelToleranceLocalM = planned.native.tolerance(), emission = {
			schema: "native-f32-export-cell-and-affine-transport-v1",
			passed: maximumWorldErrorUpperBoundM <= 1e-6,
			maximumWorldErrorUpperBoundM,
			maximumExportCellRadiusUpperBoundM,
			affineArithmeticUpperBoundM,
			modelPrecisionM: 1e-6,
			boundaryTubeRadiusM,
			boundaryQuantizationVolumeUpperBoundM3,
			boundaryFormula: "sum(2*A*r + pi/2*P*r^2 + 4*pi/3*r^3), r=2*full-export-cell-radius; complete actual emitted triangles",
			vertexCount: positions.length / 3,
			boundaryCleanup,
			allPositiveNativeBoundaryTrianglesEmitted: boundaryCleanup.allPositiveNativeTrianglesRetained,
			actualPositiveBoundaryTriangleCount: triangleCount,
			unchangedNativeTriangleCount: cleanups.every((row) => row.removedExactZeroTriangleOrdinals.length === 0 && row.conformalEdgeSplits.length === 0 && row.nativeTriangleCount === row.emittedPositiveTriangleCount),
			kernelErrorIncludedInTransportBound: false,
			formalHausdorffClaim: false
		}, ledger = {
			schema: "actual-source-boundary-partition-native-macro-owner-v2",
			originalM3,
			plannedRetainedM3,
			plannedRemovedM3,
			retainedM3,
			addedM3,
			uncoveredSourceM3,
			nativeConservationErrorM3,
			boundaryPartition,
			nativeVolumeDiagnosticsAreSourceParityAuthority: false,
			encodingVolumeDifferenceM3: retainedM3 - plannedRetainedM3,
			emission,
			modelPrecisionM: 1e-6,
			sourceBoundaryModelPrecisionM: boundaryPartition.modelPrecisionM,
			sourceAccountingAndExportQuantizationSeparated: true,
			accountingAuthority: "complete actual source/keep/removed boundary correspondence and unchanged prepared Boolean partition",
			nativeOutputRoundtripUsed: false,
			nativeReimportUsedForPhysicalMeasurement: false,
			applicationDiscardedComponents: 0,
			nativeComponentVolumeSumM3: physicalParts.reduce((sum, row) => sum + row.nativeVolumeM3, 0),
			exactUnchangedSourceClaim: false,
			kernelToleranceDiagnostic: {
				localM: kernelToleranceLocalM,
				approximate: true,
				formalSpatialBoundClaim: false
			}
		};
		if (!emission.passed || !emission.allPositiveNativeBoundaryTrianglesEmitted || !boundaryPartition.passed || ![
			boundaryQuantizationVolumeUpperBoundM3,
			ledger.encodingVolumeDifferenceM3,
			addedM3,
			uncoveredSourceM3,
			nativeConservationErrorM3
		].every(Number.isFinite) || Math.abs(ledger.encodingVolumeDifferenceM3) > boundaryQuantizationVolumeUpperBoundM3) throw Error("The actual Native macro owner failed its complete material/export contract: " + JSON.stringify(ledger));
		assertMacroNativeSourceContext(sourceContext);
		const output = {
			mesh,
			meshes,
			volumeM3: retainedM3,
			ledger,
			shell: {
				passed: true,
				physicalComponentCount: meshes.length,
				triangleCount,
				components: physicalParts.map((row) => ({
					meshUuid: row.mesh.uuid,
					triangleCount: row.physical.triangleCount,
					signedVolumeM3: row.physical.components[0].signedVolumeM3 * scale,
					closedPositive: true
				}))
			},
			appearance: {
				schema: "new-macro-wall-axis-metric-uv-v1",
				originalPbrReference: meshes.every((actor) => actor.material === source.material),
				originalFaceUvUnchangedClaim: false,
				unitsPerWorldMetre: 1
			},
			wholeAssemblyApproved: false,
			independentCoreAndBearingAuditRequired: true
		};
		for (const actor of meshes) actor.userData.macroWallNativeOutput = {
			schema: "actual-source-native-macro-wall-owner-v1",
			sourceUuid: source.uuid,
			receiptSchema: ledger.schema
		};
		macroWallNativeOwners.set(output, {
			sourceContext,
			source,
			meshes: meshes.slice(),
			states: meshes.map(macroWallSourceState),
			sourceStates: bindings.map((row) => macroWallSourceState(row.source)),
			key: JSON.stringify({
				ledger: output.ledger,
				shell: output.shell,
				appearance: output.appearance
			})
		});
		for (const actor of meshes) macroNativeRecipeSources.set(actor, {
			output,
			recipe,
			recipeKey: JSON.stringify(recipe),
			stocks: bindings,
			state: macroWallSourceState(actor)
		});
		return output;
	} catch (error) {
		error.actualMacroOwnerMeshes ??= meshes.slice();
		error.actualMacroSource = source;
		error.actualMacroRole = record.role;
		const actualSourceSummary = (value) => {
			const mesh = value?.source ?? value;
			mesh.updateWorldMatrix(true, false);
			const bounds = new Box3().setFromObject(mesh, true), position = mesh.geometry?.attributes?.position, index = mesh.geometry?.index;
			return {
				uuid: mesh.uuid,
				kind: mesh.userData.kind ?? null,
				label: mesh.userData.label ?? mesh.name ?? null,
				a: mesh.userData.a ?? null,
				b: mesh.userData.b ?? null,
				bounds: bounds.isEmpty() ? null : {
					min: bounds.min.toArray(),
					max: bounds.max.toArray()
				},
				matrixWorld: mesh.matrixWorld.toArray(),
				positionCount: position?.count ?? null,
				indexCount: index?.count ?? null
			};
		};
		error.macroOwnerDiagnostic ??= {
			sourceUuid: source.uuid,
			role: record.role,
			kind: record.row.kind ?? source.userData?.kind ?? null,
			label: record.row.source?.userData?.label ?? source.userData?.label ?? null,
			a: record.row.a ?? null,
			b: record.row.b ?? null,
			source: actualSourceSummary(source),
			blank: actualSourceSummary(record.blank),
			ownerCutCount: record.cuts?.length ?? 0,
			cutDescriptors: record.cutDescriptors ?? [],
			cutSources: [...new Set(record.cutSources ?? [])].map(actualSourceSummary),
			pocketCount: record.pockets?.length ?? 0,
			pocketSources: [...new Set(record.pocketSources ?? [])].map(actualSourceSummary),
			hasSingleOriginalBlankDifference: recipe?.difference?.[0] === record.own.recipe
		};
		meshes.forEach((actor) => actor.geometry.dispose());
		error.message += " | Native macro source " + JSON.stringify({
			uuid: source.uuid,
			name: source.name,
			kind: source.userData.kind,
			role: record.role
		});
		throw error;
	} finally {
		removedMeshes.forEach((actor) => actor.geometry.dispose());
		owned.forEach((native) => native.delete());
	}
}
const macroFloorNodeKey = (plan) => JSON.stringify({
	schema: plan.schema,
	facet: plan.facet?.id ?? null,
	facets: (plan.facets ?? [plan.facet]).map((row) => row.id),
	floorDatums: plan.floorDatums ?? null,
	datums: plan.datums,
	operations: plan.operations.map((row) => ({
		source: row.source.uuid,
		role: row.role,
		own: row.own.recipe,
		recipe: row.recipe,
		facetIds: row.facetIds ?? null,
		toolSources: row.toolSources?.map((source) => source.uuid) ?? null,
		facetToolCount: row.facetToolCount ?? null,
		facetToolSourceCount: row.facetToolSourceCount ?? null,
		facetToolGroupCount: row.facetToolGroupCount ?? null
	})),
	coreProbes: plan.coreProbes.map((row) => [
		row.source.uuid,
		row.recipe,
		row.minimumRestM
	]),
	requiredSeats: plan.requiredSeats.map((row) => [
		row.first.uuid,
		row.second.uuid,
		row.role
	]),
	requiredHalfLaps: (plan.requiredHalfLaps ?? []).map((row) => [
		row.first.uuid,
		row.second.uuid,
		row.facet,
		row.jointKey,
		row.wallCutRecipe,
		row.normal,
		row.splitWorldM,
		row.overlapM3,
		row.joistInteriorRestM,
		row.wallExteriorRestM,
		row.minimumRestM,
		row.finiteToolOverrunM ?? 0,
		row.contactRole ?? null
	]),
	preparedOwnerNodeCuts: (plan.requiredHalfLaps ?? []).map((joint) => {
		const row = plan.prepared.records.get(joint.second)?.roofFloorNodeCuts?.find((candidate) => candidate.jointKey === joint.jointKey);
		return [
			joint.jointKey,
			row?.recipe ?? null,
			row?.stock?.source.uuid ?? null,
			row?.stock?.recipe ?? null
		];
	}),
	sourceMap: plan.ownerOutputs.map((row) => [row.source.uuid, row.mesh.uuid]),
	floorSources: plan.floorSources.map((mesh) => mesh.uuid),
	retiredBearerSources: plan.retiredBearerSources.map((mesh) => mesh.uuid),
	retiredInsertSources: plan.retiredInsertSources.map((mesh) => mesh.uuid),
	protectedContacts: plan.protectedContacts.map((row) => [
		row.first.uuid,
		row.second.uuid,
		row.areaM2
	]),
	unresolved: plan.unresolved
});
function auditSourceAuthoredTurretRoofFloorNodePlan(plan) {
	const bound = macroRoofFloorPlans.get(plan);
	if (!bound || bound.batch && bound.subplans.some((subplan) => !auditSourceAuthoredTurretRoofFloorNodePlan(subplan).passed) || plan.prepared !== bound.prepared || plan.facet !== bound.facet || macroFloorNodeKey(plan) !== bound.key || plan.environment.length !== bound.environment.length || bound.environment.some((mesh, i) => plan.environment[i] !== mesh) || plan.ownerOutputs.length !== bound.ownerOutputs.length || bound.ownerOutputs.some((row, i) => plan.ownerOutputs[i].source !== row.source || plan.ownerOutputs[i].mesh !== row.mesh) || bound.bindings.some((row) => !macroWallSourceUnchanged(row)) || bound.batch && JSON.stringify([...bound.stockBySource].map(([source, row]) => [
		source.uuid,
		JSON.stringify(row.recipe),
		row.actualBindings?.map((binding) => binding.source.uuid) ?? null
	])) !== JSON.stringify(bound.aggregateStockState)) throw Error("The complete actual roof/floor node sources, successor chain or shared role plan changed");
	auditSourceAuthoredTurretWallFramePlan(bound.prepared.plan);
	return {
		schema: plan.schema,
		passed: true,
		sourcePreserved: true,
		structuralOwnerCount: plan.operations.length,
		floorSourceCount: plan.floorSources.length,
		finishPlanPending: true,
		wholeAssemblyApproved: false
	};
}
const turretCeilingCandidateKinds = /* @__PURE__ */ new Set([
	"wechselbalken",
	"deckenbalken",
	"stichbalken",
	"gratstichbalken",
	"unterzug",
	"innenstaender",
	"schwelle",
	"raehm",
	"staender",
	"eckstaender",
	"bundstaender",
	"riegel",
	"randwechsel",
	"knagge",
	"gratkragbalken",
	"kragbalken",
	"pfette",
	"sparren",
	"fuellholz",
	"wechsel",
	"dachbalken",
	"saumschwelle",
	"firstpfette",
	"mittelpfette",
	"aufschiebling",
	"dielen",
	"treppe"
]);
function turretCeilingCandidate(mesh) {
	const d = mesh?.userData ?? {};
	return !!mesh?.isMesh && (!!(d.turretJoistPlan || d.turretReturnPlan || d.turretGratPlan || d.turretSidePlan || d.turretOuterPlan || d.turretRimPlan) || d.joist === true || turretCeilingCandidateKinds.has(d.kind));
}
const turretJointTextureKeys = [
	"map",
	"alphaMap",
	"aoMap",
	"bumpMap",
	"displacementMap",
	"emissiveMap",
	"envMap",
	"lightMap",
	"metalnessMap",
	"normalMap",
	"roughnessMap"
];
function turretJointMaterialState(material) {
	if (!material) return null;
	const vector = (value) => value?.toArray?.() ?? null, textureRefs = [];
	const textures = Object.fromEntries(turretJointTextureKeys.map((key) => {
		const texture = material[key];
		if (!texture?.isTexture) return [key, null];
		textureRefs.push(texture);
		return [key, {
			uuid: texture.uuid,
			version: texture.version,
			mapping: texture.mapping,
			channel: texture.channel,
			wrapS: texture.wrapS,
			wrapT: texture.wrapT,
			magFilter: texture.magFilter,
			minFilter: texture.minFilter,
			anisotropy: texture.anisotropy,
			format: texture.format,
			type: texture.type,
			colorSpace: texture.colorSpace,
			flipY: texture.flipY,
			rotation: texture.rotation,
			offset: vector(texture.offset),
			repeat: vector(texture.repeat),
			center: vector(texture.center),
			matrix: texture.matrix?.toArray?.() ?? null
		}];
	}));
	return {
		ref: material,
		textureRefs,
		signature: JSON.stringify({
			uuid: material.uuid,
			type: material.type,
			name: material.name,
			visible: material.visible,
			transparent: material.transparent,
			opacity: material.opacity,
			alphaTest: material.alphaTest,
			side: material.side,
			depthWrite: material.depthWrite,
			depthTest: material.depthTest,
			colorWrite: material.colorWrite,
			blending: material.blending,
			blendSrc: material.blendSrc,
			blendDst: material.blendDst,
			blendEquation: material.blendEquation,
			premultipliedAlpha: material.premultipliedAlpha,
			toneMapped: material.toneMapped,
			vertexColors: material.vertexColors,
			flatShading: material.flatShading,
			wireframe: material.wireframe,
			roughness: material.roughness,
			metalness: material.metalness,
			emissiveIntensity: material.emissiveIntensity,
			ior: material.ior,
			clearcoat: material.clearcoat,
			clearcoatRoughness: material.clearcoatRoughness,
			color: vector(material.color),
			emissive: vector(material.emissive),
			textures
		})
	};
}
function turretCeilingCandidateFingerprint(mesh) {
	mesh.updateWorldMatrix(true, false);
	const geometry = mesh.geometry, materials = ceilingReturnMaterials(mesh).map(turretJointMaterialState);
	const attributes = Object.entries(geometry?.attributes ?? {}).sort(([a], [b]) => a.localeCompare(b)).map(([name, attribute]) => [
		name,
		attribute.array.constructor.name,
		attribute.itemSize,
		attribute.normalized,
		attribute.count,
		Array.from(attribute.array)
	]);
	const index = geometry?.index ? [
		geometry.index.array.constructor.name,
		geometry.index.itemSize,
		geometry.index.normalized,
		geometry.index.count,
		Array.from(geometry.index.array)
	] : null;
	return {
		mesh,
		fingerprint: JSON.stringify({
			uuid: mesh.uuid,
			name: mesh.name,
			parent: mesh.parent?.uuid ?? null,
			userData: mesh.userData,
			localMatrix: mesh.matrix.toArray(),
			matrixWorld: mesh.matrixWorld.toArray(),
			matrixAutoUpdate: mesh.matrixAutoUpdate,
			attributes,
			index,
			groups: geometry?.groups ?? [],
			drawRange: [geometry?.drawRange.start ?? 0, String(geometry?.drawRange.count ?? Infinity)],
			materials: materials.map((row) => row?.signature ?? null)
		}),
		materials: materials.map((row) => row ? {
			material: row.ref,
			textures: row.textureRefs.slice()
		} : null)
	};
}
function turretCeilingCandidateStateEqual(a, b) {
	return !!a && !!b && a.fingerprint === b.fingerprint && a.materials.length === b.materials.length && a.materials.every((row, index) => {
		const other = b.materials[index];
		return row?.material === other?.material && row?.textures.length === other?.textures.length && row?.textures.every((texture, slot) => texture === other.textures[slot]);
	});
}
function captureCurrentTurretCeilingCandidateRoster(group) {
	if (!group?.isGroup) throw Error("Turret ceiling candidate roster requires the current construction group");
	group.updateWorldMatrix(true, true);
	const rows = [];
	for (const mesh of group.children) if (turretCeilingCandidate(mesh)) rows.push(turretCeilingCandidateFingerprint(mesh));
	return Object.freeze(rows.map((row) => Object.freeze({
		...row,
		materials: Object.freeze(row.materials.map((material) => material ? Object.freeze({
			material: material.material,
			textures: Object.freeze(material.textures.slice())
		}) : null))
	})));
}
function turretJoistProducerRecord(group, report, beforeRows) {
	const afterRows = captureCurrentTurretCeilingCandidateRoster(group), beforeByMesh = new Map(beforeRows.map((row) => [row.mesh, row])), afterByMesh = new Map(afterRows.map((row) => [row.mesh, row]));
	const changedMeshes = [...new Set([...beforeRows, ...afterRows].filter((row) => !turretCeilingCandidateStateEqual(beforeByMesh.get(row.mesh), afterByMesh.get(row.mesh))).map((row) => row.mesh))];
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
	turretJoistProducerReceipts.set(report, record);
	latestTurretJoistProducerByGroup.set(group, record);
	return record;
}
const regularFacetDefaults = Object.freeze({
	postEntryDepthM: .025,
	tenonThicknessM: .02,
	bandEntryDepthM: .03,
	midrailWebM: .04,
	lowerBraceEndReserveM: .03,
	lowerFootSetbackM: .1,
	upperSeatHalfSpacingM: .04
});
function machiningSeparation(a, b) {
	const distance = (p, x, y) => {
		const dx = y[0] - x[0], dz = y[1] - x[1], t = Math.max(0, Math.min(1, ((p[0] - x[0]) * dx + (p[1] - x[1]) * dz) / (dx * dx + dz * dz)));
		return Math.hypot(p[0] - x[0] - t * dx, p[1] - x[1] - t * dz);
	};
	let gap = intersectConvex(a.outline, b.outline).length ? 0 : Infinity;
	for (const [p, q] of [[a.outline, b.outline], [b.outline, a.outline]]) for (const v of p) for (let i = 0; i < q.length; i++) gap = Math.min(gap, distance(v, q[i], q[(i + 1) % q.length]));
	const vertical = Math.max(0, a.bottom - b.top, b.bottom - a.top);
	return Math.hypot(gap, vertical);
}
const lowerCarrierMainProfiles = /* @__PURE__ */ new WeakMap();
const lowerCarrierNativeContexts = /* @__PURE__ */ new WeakSet();
function lowerCarrierSourceProxy(source, geometry = source.geometry, matrix = source.matrixWorld.toArray()) {
	const proxy = new Mesh(geometry, source.material);
	proxy.name = source.name;
	proxy.uuid = source.uuid;
	proxy.userData = structuredClone(source.userData);
	proxy.matrixAutoUpdate = false;
	proxy.matrix.fromArray(matrix);
	proxy.updateMatrixWorld(true);
	return proxy;
}
function lowerCarrierPlanningStock(row) {
	const raw = row.originalPlanningStock, proxy = lowerCarrierSourceProxy(row.source, raw.geometry, raw.matrixWorld), stock = actualHorizontalPrism(proxy);
	if (!stock) throw Error("The original main planning guide is not an actual horizontal prism " + row.source.name);
	return stock;
}
function lowerCarrierProfileContext(group, rows) {
	if (!Array.isArray(rows) || new Set(rows.map((row) => row?.source)).size !== rows.length) throw Error("Lower turret main-profile inputs need a unique authentic owner roster");
	let context = lowerCarrierMainProfiles.get(group);
	if (context) {
		if (rows.length !== context.inputs.length || rows.some((row, i) => row !== context.inputs[i])) throw Error("The lower turret main-profile input authority changed");
		for (const [mesh, row] of context.owners) if (!macroWallSourceUnchanged(row.current) || mesh.geometry !== row.current.geometry || mesh.material !== row.current.material) throw Error("A retained lower turret main owner changed " + mesh.name);
		return context;
	}
	if (!rows.length) return null;
	const owners = /* @__PURE__ */ new Map();
	for (const row of rows) {
		assertCurrentMainTimberPrefixOwnerCells(group, row);
		const source = lowerCarrierSourceProxy(row.source, row.geometry, row.matrixWorld), own = {
			source,
			recipe: spatialRecipeFromMesh(source, { preserveAffine: true }),
			actualBindings: []
		};
		owners.set(row.source, {
			input: row,
			planning: lowerCarrierPlanningStock(row),
			own,
			current: macroWallSourceState(row.source),
			outputs: [],
			lowerCuts: []
		});
	}
	context = {
		group,
		inputs: rows.slice(),
		owners,
		seats: /* @__PURE__ */ new Map()
	};
	lowerCarrierMainProfiles.set(group, context);
	return context;
}
function assertLowerCarrierNativeContext(binding) {
	if (!lowerCarrierNativeContexts.has(binding) || binding.sources.some((row) => !macroWallSourceUnchanged(row)) || JSON.stringify(binding.recipe) !== binding.recipeKey) throw Error("The lower carrier lost its private complete actual source/recipe binding");
	return {
		passed: true,
		actualSourcePreserved: true,
		wholeAssemblyApproved: false
	};
}
function lowerCarrierPrismRecipe(stock) {
	return {
		prism: {
			outline: stock.outline.map(([x, z]) => [x, -z]),
			depth: stock.top - stock.bottom
		},
		matrix: new Matrix4().set(1, 0, 0, 0, 0, 0, 1, stock.bottom, 0, -1, 0, 0, 0, 0, 0, 1).toArray()
	};
}
function planLowerCarrierTenon(input, reservations, adjacentFace) {
	if (!reservations?.length) return planHorizontalTenon(input);
	const tangent = adjacentFace?.[0] && adjacentFace?.[1] ? new Vector3().fromArray(adjacentFace[1]).sub(new Vector3().fromArray(adjacentFace[0])).setY(0).normalize() : null;
	if (!tangent?.lengthSq()) return { issue: "Der neue Zapfensitz braucht die tatsächliche Anschlussfläche neben dem geschützten Knaggenkern." };
	const towardsInterior = Math.sign(tangent.x * input.contact[0] + tangent.z * input.contact[1]) || 1, cuts = reservations.flatMap((row) => {
		const n = new Vector3(...row.axisNWorld), u = new Vector3(...row.axisUWorld), v = new Vector3(0, 1, 0), [lo, hi] = row.intervalWorldM, flip = Math.sign(n.clone().cross(v).dot(u));
		if (!flip || !(hi > lo)) throw Error("The actual protected Knagge core has no positive finite prism.");
		const matrix = new Matrix4().makeBasis(n.multiplyScalar(flip), v, u).setPosition(u.clone().multiplyScalar(lo)).toArray();
		return row.profilesNY.map((polygon) => ({
			prism: {
				outline: polygon.map(([normal, y]) => [flip * normal, y]),
				depth: hi - lo
			},
			matrix
		}));
	}), origin = new Matrix4().makeTranslation(input.contact[0], (input.member.bottom + input.member.top) / 2, input.contact[1]).toArray(), stock = spatialStockInFrame({ union: cuts }, origin, { retainNative: true });
	try {
		for (const step of [
			0,
			-.02,
			.02,
			-.04,
			.04,
			-.06,
			.06
		]) {
			const shift = step * towardsInterior, contact = [input.contact[0] + tangent.x * shift, input.contact[1] + tangent.z * shift], joint = planHorizontalTenon({
				...input,
				contact
			});
			if (joint.issue || !intersectConvex(joint.memberStock.outline, joint.tenon.outline).length) continue;
			const candidate = spatialStockInFrame(lowerCarrierPrismRecipe(joint.mortise), origin, { retainNative: true });
			try {
				const overlap = candidate.native.intersect(stock.native);
				try {
					if (overlap.status() === "NoError" && overlap.volume() === 0) return {
						...joint,
						protectedKnaggeCorePreserved: true,
						seatOffsetWorldXZ: [tangent.x * shift, tangent.z * shift]
					};
				} finally {
					overlap.delete();
				}
			} finally {
				candidate.native.delete();
			}
		}
		return { issue: "Kein erreichbarer Zapfensitz bleibt frei von den gemessenen Knaggenkernbereichen." };
	} finally {
		stock.native.delete();
	}
}
function compileLowerCarrierProfile(row, actor, shape, role) {
	const source = row.own.source, frame = new Matrix4().makeTranslation(...new Box3().setFromObject(source, true).getCenter(new Vector3()).toArray()).toArray(), cutter = role === "receiver" ? lowerCarrierPrismRecipe(shape) : { difference: [row.own.recipe, { union: [lowerCarrierPrismRecipe(shape.memberStock), lowerCarrierPrismRecipe(shape.tenon)] }] }, recipe = {
		difference: [row.own.recipe, cutter],
		sourceAuthoringFrame: frame
	}, binding = {
		sources: [macroWallSourceState(source)],
		recipe,
		recipeKey: JSON.stringify(recipe)
	};
	lowerCarrierNativeContexts.add(binding);
	const output = compileMacroNativeRecord({
		record: {
			source,
			blank: source,
			own: row.own,
			row: {
				kind: source.userData.kind,
				a: source.userData.a,
				b: source.userData.b
			},
			role: "lower-main-" + role,
			cuts: [cutter],
			cutSources: [],
			pockets: []
		},
		recipe,
		stocks: [row.own],
		S: spatialStock_exports,
		sourceContext: {
			kind: "lower-carrier",
			binding
		}
	});
	if (output.unchangedActualSource) return {
		geometry: actor.geometry,
		candidate: lowerCarrierSourceProxy(actor),
		unchangedActualSource: true
	};
	if (output.meshes.length !== 1) throw Error("A lower main receiver/member must retain exactly one complete actual body");
	return {
		geometry: output.mesh.geometry,
		output,
		row,
		recipe,
		frame,
		actor
	};
}
function lowerCarrierTenonSeat(member, receiver, joint) {
	const y = joint.tenon.bottom, outline = joint.seatOutline ?? joint.tenon.outline, options = { heightTolerance: 5e-4 }, underside = prepareFloorCoverage([member], y, {
		...options,
		normalDirection: -1
	})({ outline }), bearing = prepareFloorCoverage([receiver], y, options)({ outline }), shifted = lowerCarrierSourceProxy(receiver);
	shifted.matrix.elements[13] += .005;
	shifted.updateMatrixWorld(true);
	const negative = prepareFloorCoverage([shifted], y, options)({ outline }), intersection = auditActualLogicalOwnerIntersections([{
		id: member.uuid,
		meshes: [member]
	}], [{
		id: receiver.uuid,
		meshes: [receiver]
	}]), contactFaces = actualTriangleFaceContacts(receiver, member, {
		planeToleranceM: 1e-6,
		includePatchGeometry: true
	}).filter((p) => p.normal[1] > .999999 && p.patchGeometry.first.worldCoordinates.every((point) => Math.abs(point[1] - y) < 1e-6)).map((p) => ({
		...p.patchGeometry.first,
		ownerTriangle: p.firstTriangle,
		peerTriangle: p.secondTriangle
	})), receiverRest = contactFaces.length ? auditHouseNativeContactRestCore({
		source: receiver,
		owner: receiver,
		peer: member,
		contactFaces,
		normalAxis: 1,
		retainedSideSign: -1,
		minimumRestM: .04
	}) : null;
	return {
		findings: [
			...!underside.covered ? [{ kind: "actual-tenon-underside-missing" }] : [],
			...!bearing.covered ? [{ kind: "actual-tenon-seat-missing" }] : [],
			...negative.covered ? [{ kind: "actual-tenon-five-mm-gap-not-rejected" }] : [],
			...!intersection.passed ? [{
				kind: "actual-tenon-pair-overlap",
				intersection
			}] : [],
			...!receiverRest?.completeRestPrism.passed ? [{
				kind: "actual-tenon-receiver-forty-mm-rest-missing",
				receiverRest
			}] : []
		],
		underside,
		bearing,
		receiverRest,
		minimumReceiverRestM: .04,
		realFiveMillimetreGapRejected: !negative.covered,
		intersection,
		y,
		outline
	};
}
function auditCurrentTurretCarrierSeat(group, member, receiver, { memberSuccessor = member, receiverSuccessor = receiver, requireNative = false } = {}) {
	const seat = lowerCarrierMainProfiles.get(group)?.seats.get(member);
	if (!seat?.nativeProfile) return requireNative ? { findings: [{ kind: "actual-turret-carrier-seat-authority-missing" }] } : auditTenonSeat(memberSuccessor, receiverSuccessor);
	if (seat.receiver !== receiver || member.userData.tenonConnection?.receiverId !== receiver?.uuid) return { findings: [{ kind: "actual-tenon-receiver-identity-mismatch" }] };
	return lowerCarrierTenonSeat(memberSuccessor, receiverSuccessor, seat.joint);
}
function sourceStock(mesh, context = null) {
	if (context?.owners.has(mesh)) return context.owners.get(mesh).planning;
	const recipe = mesh.userData.machiningPlan;
	if (!recipe) return actualHorizontalPrism(mesh);
	if (Array.isArray(recipe.stocks) || !mesh.matrixWorld.equals(new Matrix4()) || verifiedMachinedStock(mesh).issue) return null;
	return recipe.stocks;
}
function dependentSeatFindings(original, replacement, meshes) {
	return meshes.filter((m) => m.userData.tenonConnection?.receiverId === original.uuid).flatMap((m) => auditTenonSeat(m, replacement).findings.map((f) => ({
		...f,
		beamId: m.uuid,
		receiverId: original.uuid
	})));
}
function mainReceiverPlan(incoming, meshes, context = null) {
	const stock = sourceStock(incoming, context), d = incoming.userData;
	if (!stock || !d.a || !d.b || Math.abs(d.a[0] - d.b[0]) > 1e-6) return null;
	const dir = Math.sign(d.b[2] - d.a[2]), xs = stock.outline.map((p) => p[0]);
	const x0 = Math.min(...xs), x1 = Math.max(...xs);
	const receiver = meshes.filter((m) => m !== incoming && m.userData.joist && m.userData.floorIdx === d.floorIdx).map((mesh) => ({
		mesh,
		stock: sourceStock(mesh, context)
	})).filter((r) => r.stock && Math.min(...r.stock.outline.map((p) => p[0])) <= x0 && Math.max(...r.stock.outline.map((p) => p[0])) >= x1 && Math.abs(r.stock.bottom - stock.bottom) < .001 && Math.abs(r.stock.top - stock.top) < .001).map((r) => ({
		...r,
		z: dir > 0 ? Math.max(...r.stock.outline.map((p) => p[1])) : Math.min(...r.stock.outline.map((p) => p[1]))
	})).filter((r) => (r.z - d.a[2]) * dir >= 0 && (d.b[2] - r.z) * dir > .12).sort((a, b) => (b.z - a.z) * dir)[0];
	if (!receiver) return null;
	const z = receiver.z;
	const outline = stock.outline.map(([x, v]) => [x, dir > 0 ? Math.max(v, z) : Math.min(v, z)]);
	return {
		receiverId: receiver.mesh.uuid,
		a: [
			d.a[0],
			d.a[1],
			z
		],
		b: d.b,
		member: {
			...stock,
			outline
		}
	};
}
function auditActualTurretCarrierMotion(movingRows, fixedRows, { volumeToleranceM3 = 1e-9 } = {}) {
	const findings = [], dependencies = [], checkedFixedIds = /* @__PURE__ */ new Set(), pathRows = [];
	for (const moving of movingRows) {
		moving.mesh.updateWorldMatrix(true, false);
		const bounds = new Box3().setFromObject(moving.mesh), end = bounds.clone().translate(new Vector3(moving.withdrawal[0], 0, moving.withdrawal[1])), sweptBounds = bounds.clone().union(end), path = [[
			0,
			0,
			0
		], [
			moving.withdrawal[0],
			0,
			moving.withdrawal[1]
		]], obstacles = fixedRows.filter((row) => {
			row.mesh.updateWorldMatrix(true, false);
			return sweptBounds.intersectsBox(new Box3().setFromObject(row.mesh));
		});
		for (const obstacle of obstacles) checkedFixedIds.add(obstacle.id);
		const endStatePairs = [];
		for (const obstacle of obstacles) {
			const obstacleBounds = new Box3().setFromObject(obstacle.mesh);
			if ([
				0,
				1,
				2
			].some((axis) => Math.min(bounds.max.getComponent(axis), obstacleBounds.max.getComponent(axis)) - Math.max(bounds.min.getComponent(axis), obstacleBounds.min.getComponent(axis)) <= 0)) continue;
			const overlapM3 = spatialOverlapVolume(moving.mesh, obstacle.mesh);
			if (overlapM3 !== 0) endStatePairs.push({
				obstacle: obstacle.id,
				kind: obstacle.mesh.userData?.kind ?? null,
				label: obstacle.mesh.userData?.label ?? null,
				floorIdx: obstacle.mesh.userData?.floorIdx ?? null,
				overlapM3
			});
			if (!Number.isFinite(overlapM3) || overlapM3 < -volumeToleranceM3 || overlapM3 > volumeToleranceM3) findings.push({
				kind: "actual-turret-carrier-end-overlap",
				movingId: moving.id,
				obstacle: obstacle.id,
				volumeM3: overlapM3
			});
		}
		let audit;
		try {
			audit = spatialPathCollisions(moving.mesh, obstacles, path, { volumeTolerance: volumeToleranceM3 });
		} catch (error) {
			findings.push({
				kind: "actual-turret-carrier-sweep-uncheckable",
				id: moving.id,
				error: String(error?.message ?? error)
			});
			continue;
		}
		pathRows.push({
			id: moving.id,
			uuid: moving.mesh.uuid,
			withdrawal: [...moving.withdrawal],
			candidateFixedObstacleCount: obstacles.length,
			endStatePairs,
			actualSweepFindings: audit.findings
		});
		findings.push(...audit.findings.map((row) => ({
			kind: "actual-turret-carrier-sweep-blocked",
			movingId: moving.id,
			...row
		})));
	}
	for (const moving of movingRows) for (const other of movingRows) {
		if (moving === other) continue;
		const bounds = new Box3().setFromObject(moving.mesh), end = bounds.clone().translate(new Vector3(moving.withdrawal[0], 0, moving.withdrawal[1])), sweptBounds = bounds.clone().union(end), otherBounds = new Box3().setFromObject(other.mesh);
		if (!sweptBounds.intersectsBox(otherBounds)) continue;
		let audit;
		try {
			audit = spatialPathCollisions(moving.mesh, [{
				id: other.id,
				mesh: other.mesh
			}], [[
				0,
				0,
				0
			], [
				moving.withdrawal[0],
				0,
				moving.withdrawal[1]
			]], { volumeTolerance: volumeToleranceM3 });
		} catch (error) {
			findings.push({
				kind: "actual-turret-carrier-pair-sweep-uncheckable",
				movingId: moving.id,
				otherId: other.id,
				error: String(error?.message ?? error)
			});
			continue;
		}
		if (audit.findings.length) dependencies.push({
			before: moving.id,
			after: other.id,
			rows: audit.findings.map((row) => ({
				volumeM3: row.volume,
				segment: row.segment,
				obstacle: row.obstacle
			}))
		});
	}
	const remaining = new Set(movingRows.map((row) => row.id)), order = [];
	while (remaining.size) {
		const ready = [...remaining].filter((id) => !dependencies.some((edge) => edge.after === id && remaining.has(edge.before)));
		if (!ready.length) {
			findings.push({
				kind: "actual-turret-carrier-assembly-order-cycle",
				members: [...remaining]
			});
			break;
		}
		for (const id of ready) {
			order.push(id);
			remaining.delete(id);
		}
	}
	return {
		schema: "actual-current-turret-carrier-motion-audit-v1",
		volumeToleranceM3,
		sourceGeometry: "current-live-meshes-after-rim-native-csg",
		movingRows: pathRows,
		checkedFixedObstacleCount: checkedFixedIds.size,
		checkedFixedObstacleIds: [...checkedFixedIds],
		dependencies,
		order,
		findings,
		passed: findings.length === 0 && order.length === movingRows.length,
		limitations: "Continuous actual Float32 mesh translations against the listed current fixed lower structural receivers and moving carrier-owner roster. This does not claim capacity, fastener strength, or omitted-house-part clearance."
	};
}
function applyTurretJoistJoints(group, { retainedMainSourceProfiles = [] } = {}) {
	group.updateMatrixWorld(true);
	const findings = [], applied = [], preservedMainSeats = [];
	const profiles = lowerCarrierProfileContext(group, retainedMainSourceProfiles);
	const meshes = [];
	group.traverse((m) => {
		if (m.isMesh) meshes.push(m);
	});
	const turretMembers = meshes.filter((m) => m.userData.turretOuterPlan || m.userData.turretSidePlan || m.userData.turretGratPlan).sort((a, b) => Number(!!a.userData.turretGratPlan) - Number(!!b.userData.turretGratPlan));
	const mainMembers = [...new Set(turretMembers.filter((m) => m.userData.turretSidePlan).map((m) => meshes.find((r) => r.uuid === m.userData.turretSidePlan.receiverId)).filter(Boolean))];
	const beforeRows = turretMembers.length ? captureCurrentTurretCeilingCandidateRoster(group) : null;
	for (const incoming of [...turretMembers, ...mainMembers]) {
		if (incoming.userData.tenonConnection) continue;
		const p = incoming.userData.turretOuterPlan || incoming.userData.turretSidePlan || incoming.userData.turretGratPlan || mainReceiverPlan(incoming, meshes, profiles), receiver = meshes.find((m) => m.uuid === p?.receiverId);
		const fail = (issue) => findings.push({
			floorIdx: incoming.userData.floorIdx,
			beamId: incoming.uuid,
			issue
		});
		if (!receiver || ![incoming, receiver].every((m) => m.parent?.matrixWorld.equals(new Matrix4()))) {
			fail("Abbund: übergeordnete Baugruppe muss im Weltursprung liegen.");
			continue;
		}
		const nativeR = profiles?.owners.get(receiver), nativeI = profiles?.owners.get(incoming);
		if (nativeI?.input.completedStichReceiverNames?.includes(receiver.name) && !incoming.userData.turret) {
			const intersection = auditActualLogicalOwnerIntersections([{
				id: incoming.uuid,
				meshes: [incoming]
			}], [{
				id: receiver.uuid,
				meshes: [receiver]
			}]), contactAreaM2 = actualTriangleFaceContacts(incoming, receiver).filter((row) => Math.abs(row.normal[2]) > .99).reduce((sum, row) => sum + row.areaM2, 0);
			if (!intersection.passed || contactAreaM2 <= 0) fail("Der vorhandene Stichbalkensitz zum tatsächlichen Hauptträger fehlt.");
			else preservedMainSeats.push({
				stich: incoming.uuid,
				receiver: receiver.uuid,
				contactAreaM2
			});
			continue;
		}
		const r = sourceStock(receiver, profiles), member = p.member || sourceStock(incoming, profiles);
		if (!r || !member) {
			fail("Abbund: Ausgangskörper nicht verifiziert.");
			continue;
		}
		const fittedSide = !!nativeR && !!incoming.userData.turretSidePlan, fittedGrat = !!nativeR && !!incoming.userData.turretGratPlan, fittedOuter = !!profiles && !!incoming.userData.turretOuterPlan, dimensions = fittedSide ? {
			width: .05,
			height: .068,
			depth: .055
		} : fittedGrat ? {
			width: .055,
			height: .072,
			depth: .06
		} : {
			width: .06,
			height: .08,
			depth: .06
		}, minRest = .04, shoulderClearanceM = fittedSide || fittedGrat || fittedOuter ? 25e-5 : 0, joint = planLowerCarrierTenon({
			receiver: r,
			member,
			contact: [p.a[0], p.a[2]],
			direction: [p.b[0] - p.a[0], p.b[2] - p.a[2]],
			...dimensions,
			minRest,
			shoulderClearanceM
		}, nativeR?.input.knaggeCoreReservations, p.receiverFace);
		if (joint.issue) {
			fail(joint.issue);
			continue;
		}
		const oldReceiverCuts = profiles?.owners.get(receiver)?.lowerCuts ?? receiver.userData.machiningPlan?.cuts ?? [], oldMemberCuts = profiles?.owners.get(incoming)?.lowerCuts ?? incoming.userData.machiningPlan?.cuts ?? [];
		if (oldReceiverCuts.some((c) => machiningSeparation(c, joint.mortise) < .04) || oldMemberCuts.some((c) => machiningSeparation(c, joint.tenon) < .04)) {
			fail("Abbund: neue Verbindung hält die Modell-Restholzgrenze zu vorhandenen Aussparungen nicht ein.");
			continue;
		}
		const plans = {
			receiver: {
				stocks: r,
				cuts: [...oldReceiverCuts, joint.mortise]
			},
			member: {
				stocks: [joint.memberStock, joint.tenon],
				cuts: [...oldMemberCuts]
			}
		};
		let a, b;
		try {
			a = nativeR ? compileLowerCarrierProfile(nativeR, receiver, joint.mortise, "receiver") : machinedStock(plans.receiver.stocks, plans.receiver.cuts);
			b = nativeI ? compileLowerCarrierProfile(nativeI, incoming, joint, "member") : machinedStock(plans.member.stocks, plans.member.cuts);
			const rm = a.candidate ?? a.output?.mesh ?? new Mesh(a.geometry), im = b.candidate ?? b.output?.mesh ?? new Mesh(b.geometry);
			if (!nativeR) rm.userData.machiningPlan = plans.receiver;
			if (!nativeI) im.userData.machiningPlan = plans.member;
			const actualSeat = nativeR || nativeI || fittedOuter ? lowerCarrierTenonSeat(im, rm, joint) : null, sweep = actualSeat ? spatialPathCollisions(im, [{
				id: rm.uuid,
				mesh: rm
			}], [[
				0,
				0,
				0
			], [
				joint.withdrawal[0],
				0,
				joint.withdrawal[1]
			]], { volumeTolerance: 1e-9 }) : null;
			if (actualSeat ? actualSeat.findings.length || sweep.findings.length : sweptStockCollisions(a, b, joint.withdrawal) || auditTenonSeat(im, rm).findings.length) {
				findings.push({
					floorIdx: incoming.userData.floorIdx,
					beamId: incoming.uuid,
					issue: "Abbund: Sitz oder Einschub des erzeugten Paars nicht frei.",
					actualSeat,
					sweep
				});
				continue;
			}
			const dependent = (original, replacement) => meshes.filter((mesh) => mesh.userData.tenonConnection?.receiverId === original.uuid).flatMap((mesh) => {
				const seat = profiles?.seats.get(mesh);
				return seat ? lowerCarrierTenonSeat(mesh, replacement, seat.joint).findings : auditTenonSeat(mesh, replacement).findings;
			});
			if (dependent(receiver, rm).length || dependent(incoming, im).length) {
				fail("Abbund: Änderung würde einen bereits angeschlossenen Zapfensitz beschädigen.");
				continue;
			}
			const oldR = receiver.geometry, oldI = incoming.geometry;
			receiver.geometry = a.geometry;
			incoming.geometry = b.geometry;
			for (const [m, part] of [[receiver, a], [incoming, b]]) {
				if (part.unchangedActualSource) continue;
				m.position.set(0, 0, 0);
				m.quaternion.identity();
				m.scale.set(1, 1, 1);
				m.matrix.identity();
				m.matrixAutoUpdate = !part.output;
				if (part.output) m.matrix.copy(part.output.mesh.matrixWorld);
				m.updateMatrixWorld(true);
			}
			if (!nativeR) receiver.userData.machiningPlan = plans.receiver;
			else delete receiver.userData.machiningPlan;
			if (!nativeI) incoming.userData.machiningPlan = plans.member;
			else delete incoming.userData.machiningPlan;
			receiver.userData.joineryKey ??= receiver.uuid;
			incoming.userData.tenonConnection = {
				receiverId: receiver.uuid,
				receiverKey: receiver.userData.joineryKey,
				modelDimensions: {
					...dimensions,
					minRest,
					shoulderClearanceM
				},
				rest: joint.rest
			};
			if (actualSeat) incoming.userData.tenonConnection.nativeSeatFootprint = {
				schema: "turret-native-bearing-footprint-v1",
				memberKey: incoming.uuid,
				yM: joint.tenon.bottom,
				outline: (joint.seatOutline ?? joint.tenon.outline).map((point) => point.slice())
			};
			if (p.member) incoming.userData.mainStichPlan = {
				a: [...p.a],
				b: [...p.b],
				receiverId: receiver.uuid
			};
			if (profiles) {
				profiles.seats.set(incoming, {
					joint,
					receiver,
					nativeProfile: !!actualSeat
				});
				for (const [actor, part] of [[receiver, a], [incoming, b]]) if (part.output) {
					const row = profiles.owners.get(actor), source = lowerCarrierSourceProxy(actor);
					row.outputs.push(part.output);
					row.own = {
						source,
						recipe: spatialRecipeFromMesh(source, { preserveAffine: true }),
						actualBindings: []
					};
					row.current = macroWallSourceState(actor);
					if (actor === receiver) row.lowerCuts.push(joint.mortise);
				}
			}
			for (const old of [oldR, oldI]) if (old.type !== "BoxGeometry" && !meshes.some((m) => m.geometry === old)) old.dispose();
			applied.push({
				beamId: incoming.uuid,
				receiverId: receiver.uuid,
				rest: joint.rest,
				...joint.protectedKnaggeCorePreserved ? {
					protectedKnaggeCorePreserved: true,
					seatOffsetWorldXZ: joint.seatOffsetWorldXZ
				} : {},
				...actualSeat ? {
					actualSeat,
					nativeMainProfilesPreserved: true
				} : {}
			});
			a = null;
			b = null;
		} catch (error) {
			findings.push({
				floorIdx: incoming.userData.floorIdx,
				beamId: incoming.uuid,
				issue: `Abbund: ${error.message}`,
				actualMacroSource: error.actualMacroSource?.name ?? null,
				macroOwnerDiagnostic: error.macroOwnerDiagnostic ?? null
			});
		} finally {
			for (const part of [a, b]) if (part && !part.unchangedActualSource) part.geometry.dispose();
		}
	}
	const assemblyChecks = [];
	for (const primary of meshes.filter((m) => m.userData.turretGratPlan)) {
		const floorIdx = primary.userData.floorIdx, sx = Math.sign(primary.userData.turretGratPlan.b[0]);
		const siblings = meshes.filter((m) => m.userData.floorIdx === floorIdx && (m.userData.turretSidePlan && Math.sign(m.userData.turretSidePlan.b[0]) === sx || m.userData.turretOuterPlan && Math.sign(m.userData.turretOuterPlan.b[0]) === sx));
		if (siblings.length !== 2) continue;
		const main = siblings.map((m) => meshes.find((r) => r.uuid === m.userData.turretSidePlan?.receiverId)).filter((m) => m?.userData.mainStichPlan);
		const movingMeshes = [
			primary,
			...siblings,
			...main
		];
		const moving = movingMeshes.map((mesh) => {
			const p = mesh.userData.turretGratPlan || mesh.userData.turretSidePlan || mesh.userData.turretOuterPlan || mesh.userData.mainStichPlan;
			const dx = p.b[0] - p.a[0], dz = p.b[2] - p.a[2], length = Math.hypot(dx, dz);
			return {
				id: mesh.uuid,
				mesh,
				withdrawal: [dx * (1 + .12 / length), dz * (1 + .12 / length)]
			};
		});
		const fixed = meshes.filter((m) => !movingMeshes.includes(m) && !m.userData.turret && m.userData.floorIdx === floorIdx - 1 && (m.userData.joist || ["stichbalken", "gratstichbalken"].includes(m.userData.kind))).map((mesh) => ({
			id: mesh.uuid,
			mesh
		}));
		const currentMacroRim = profiles || primary.userData.turretRimSourceProfile?.schema === "macro-turret-rim-shared-native-source-profile-audit-v1", check = {
			floorIdx,
			side: sx < 0 ? "left" : "right",
			afterMachining: true,
			...currentMacroRim ? auditActualTurretCarrierMotion(moving, fixed) : auditAssembly(moving, { fixed })
		};
		assemblyChecks.push(check);
		if (check.findings.length) findings.push({
			floorIdx,
			beamId: primary.uuid,
			issue: currentMacroRim ? "Aktuelle native Turmträger: tatsächlicher kontinuierlicher Montageweg oder Abhängigkeitsgraph ist blockiert." : "Abgebundene Turmträger: Montageprüfung meldet Hindernisse oder unprüfbare Geometrie."
		});
	}
	const report = {
		applied,
		findings,
		assemblyChecks,
		preservedMainSeats,
		limitations: "Three cantilever joints and the actual main Stichbalken seat; dependent seats checked before replacing stock. Dimensions and cut-clearance limits are model assumptions. Structural capacity and fastening remain separate."
	};
	if (beforeRows) turretJoistProducerRecord(group, report, beforeRows);
	return report;
}

//#endregion
export { applyTurretJoistJoints, auditCurrentTurretCarrierSeat, macroNativeBoundaryPartition as auditSourceAuthoredNativeBoundaryPartition, auditSourceAuthoredTurretRoofFloorNodePlan, auditSourceAuthoredTurretWallFramePlan, captureCurrentTurretCeilingCandidateRoster, dependentSeatFindings, machiningSeparation };