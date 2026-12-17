import { decomposeActualMeshConvexCells } from "./machinedStock.js";
import { actualFloorBandFootprints, floorBoundaryGeometries, measureActualFloorToolOverlap, planFloorBoundary } from "./floorBoundary.js";
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

//#region ../src/gen/floorEdgePlan.js
const macroFloorEdgeApplications = /* @__PURE__ */ new WeakMap();
const macroInteriorFloorApplications = /* @__PURE__ */ new WeakMap();
function floorSuccessorGeometrySignature(geometry) {
	const attr = (value) => value ? {
		type: value.array.constructor.name,
		itemSize: value.itemSize,
		normalized: value.normalized,
		values: Array.from(value.array)
	} : null;
	return JSON.stringify({
		attributes: Object.entries(geometry.attributes).map(([name, value]) => [name, attr(value)]),
		morphAttributes: Object.entries(geometry.morphAttributes).map(([name, values]) => [name, values.map(attr)]),
		morphTargetsRelative: geometry.morphTargetsRelative,
		index: attr(geometry.index),
		groups: geometry.groups,
		drawRange: {
			start: geometry.drawRange.start,
			count: String(geometry.drawRange.count)
		}
	});
}
function floorSuccessorMaterialSnapshot(material) {
	const refs = [], pixels = [], rows = (Array.isArray(material) ? material : [material]).map((item) => {
		const values = {}, textures = {};
		for (const [key, value] of Object.entries(item)) {
			if (key === "_listeners") continue;
			if (value && typeof value === "object") {
				refs.push({
					owner: item,
					key,
					value
				});
				if (value.isTexture) {
					const image = value.image ?? value.source?.data, data = image?.data;
					refs.push({
						owner: value,
						key: "image",
						value: value.image
					}, {
						owner: value.source,
						key: "data",
						value: value.source?.data
					});
					for (const [name, field] of Object.entries(value)) if (name !== "_listeners" && field && typeof field === "object") refs.push({
						owner: value,
						key: name,
						value: field
					});
					if (ArrayBuffer.isView(data)) pixels.push({
						image,
						data,
						payload: data.slice()
					});
					textures[key] = Object.fromEntries(Object.entries(value).filter(([name, field]) => name !== "_listeners" && (field === null || [
						"string",
						"boolean",
						"number"
					].includes(typeof field))));
					for (const name of [
						"offset",
						"repeat",
						"center",
						"matrix"
					]) textures[key][name] = value[name]?.toArray?.();
					textures[key].userData = value.userData;
					textures[key].image = {
						width: image?.width ?? image?.naturalWidth,
						height: image?.height ?? image?.naturalHeight,
						src: image?.src ?? image?.currentSrc,
						dataType: data?.constructor?.name,
						dataLength: data?.length
					};
				} else if (value.toArray) values[key] = value.toArray();
				else if (key === "userData") values[key] = value;
			} else if (typeof value !== "function") values[key] = value;
		}
		return {
			values,
			textures
		};
	});
	return {
		material,
		signature: JSON.stringify(rows),
		refs,
		pixels
	};
}
function floorSuccessorState(mesh, geometry = mesh.geometry, userDataSignature = JSON.stringify(mesh.userData)) {
	return {
		uuid: mesh.uuid,
		name: mesh.name,
		snapshot: meshSnapshot(mesh, geometry),
		geometrySignature: floorSuccessorGeometrySignature(geometry),
		userData: mesh.userData,
		userDataSignature,
		material: floorSuccessorMaterialSnapshot(mesh.material)
	};
}
function bindFloorSuccessors(root, binding) {
	binding.successors = [...binding.beforeStates].filter(([mesh, before]) => mesh.geometry !== before.snapshot.geometry || JSON.stringify(mesh.userData) !== before.userDataSignature).map(([mesh, before]) => ({
		mesh,
		before,
		after: floorSuccessorState(mesh)
	}));
	binding.receiptSignature = JSON.stringify(binding.receipt);
}
const boundaryKinds = /* @__PURE__ */ new Set(["saumschwelle", "schwelle"]);
function allMeshes(root) {
	const rows = [];
	root.traverse((mesh) => {
		if (mesh?.isMesh) rows.push(mesh);
	});
	return rows;
}
function worldBounds(mesh) {
	mesh.updateWorldMatrix(true, false, true);
	const box = new THREE.Box3().setFromObject(mesh, true);
	if (box.isEmpty() || ![...box.min.toArray(), ...box.max.toArray()].every(Number.isFinite)) throw new Error(`Floor edge source has invalid world bounds: ${mesh.name || mesh.uuid}`);
	return box;
}
function transformChain(mesh) {
	const chain = [];
	for (let node = mesh; node; node = node.parent) chain.push({
		node,
		parent: node.parent,
		matrixAutoUpdate: node.matrixAutoUpdate,
		position: node.position.toArray(),
		quaternion: node.quaternion.toArray(),
		scale: node.scale.toArray(),
		matrix: node.matrix.toArray()
	});
	return chain;
}
function composedWorldFromChain(chain) {
	const world = new THREE.Matrix4();
	for (let index = chain.length - 1; index >= 0; index--) {
		const row = chain[index], local = row.matrixAutoUpdate ? new THREE.Matrix4().compose(new THREE.Vector3(...row.position), new THREE.Quaternion(...row.quaternion), new THREE.Vector3(...row.scale)) : new THREE.Matrix4().fromArray(row.matrix);
		world.multiply(local);
	}
	return world.toArray();
}
function meshSnapshot(mesh, geometry = mesh.geometry) {
	const box = worldBounds(mesh), position = geometry?.attributes?.position, index = geometry?.index;
	if (!position?.array || position.itemSize !== 3 || position.normalized || position.isInterleavedBufferAttribute) throw new Error(`Floor edge source lacks ordinary positions: ${mesh.name || mesh.uuid}`);
	return {
		mesh,
		geometry,
		material: mesh.material,
		parent: mesh.parent,
		matrixWorld: mesh.matrixWorld.toArray(),
		transformChain: transformChain(mesh),
		composedWorld: composedWorldFromChain(transformChain(mesh)),
		boxMin: box.min.toArray(),
		boxMax: box.max.toArray(),
		position,
		positionArray: position.array,
		positionPayload: position.array.slice(),
		positionVersion: position.version ?? 0,
		index,
		indexArray: index?.array ?? null,
		indexPayload: index?.array?.slice() ?? null,
		indexVersion: index?.version ?? null,
		groups: JSON.stringify(geometry.groups),
		drawRange: JSON.stringify(geometry.drawRange),
		kind: mesh.userData?.kind ?? null,
		label: mesh.userData?.label ?? null,
		floorIdx: mesh.userData?.floorIdx ?? null,
		ceilingOf: mesh.userData?.ceilingOf ?? null,
		wallId: mesh.userData?.wallId ?? null,
		axisA: Array.isArray(mesh.userData?.a) ? mesh.userData.a.slice() : null,
		axisB: Array.isArray(mesh.userData?.b) ? mesh.userData.b.slice() : null
	};
}
const NON_MAIN_FLOOR_OWNER_FLAGS = [
	"turret",
	"oriel",
	"dormer",
	"annexRoof",
	"backGable",
	"gableWall",
	"roof"
];
function isMainHouseFloorMesh(mesh) {
	const data = mesh?.userData ?? {};
	return !NON_MAIN_FLOOR_OWNER_FLAGS.some((flag) => data[flag] === true) && ![
		"turretFloorPlan",
		"turretJoistPlan",
		"turretGratPlan",
		"turretRimPlan",
		"orielFloorPlan"
	].some((key) => data[key] != null);
}
const INTERIOR_FLOOR_FOOT_KINDS = /* @__PURE__ */ new Set(["schwelle"]);
function actualMainInteriorFloorFootprints(root, { floorLayerIdx, bottom, top, includeAtticChairSeats = false } = {}) {
	if (!root?.isObject3D || !Number.isInteger(floorLayerIdx) || floorLayerIdx < -1 || !Number.isFinite(bottom) || !Number.isFinite(top) || !(top > bottom)) throw new Error("Interior floor footprints need a current floor layer and ordered actual Y band");
	root.updateWorldMatrix(true, true);
	const targetWallFloorIdx = floorLayerIdx + 1, sources = allMeshes(root).filter((mesh) => {
		const data = mesh.userData ?? {};
		if (data.floorIdx !== targetWallFloorIdx || !INTERIOR_FLOOR_FOOT_KINDS.has(data.kind)) return false;
		return data.inner === true && isMainHouseFloorMesh(mesh) || includeAtticChairSeats && data.atticChairSeat === true && data.roof === true && data.returnStair === true;
	}), rows = [];
	for (const mesh of sources) {
		const bounds = worldBounds(mesh);
		if (bounds.max.y <= bottom || bounds.min.y >= top) continue;
		const band = actualFloorBandFootprints(mesh, bottom, top);
		if (!band.exactConservation) throw new Error(`Interior sill band did not conserve its actual source: ${mesh.name || mesh.uuid}`);
		for (const [outlineIndex, outline] of band.outlines.entries()) {
			if (!Array.isArray(outline) || outline.length < 3 || outline.some((point) => !Array.isArray(point) || point.length !== 2 || !point.every(Number.isFinite))) throw new Error(`Interior sill has an invalid complete actual band footprint: ${mesh.name || mesh.uuid}`);
			rows.push({
				source: mesh,
				sourceUuid: mesh.uuid,
				sourceName: mesh.name || mesh.uuid,
				kind: mesh.userData.kind,
				floorIdx: targetWallFloorIdx,
				outlineIndex,
				outline,
				bandVolumeM3: band.bandVolumeM3,
				sourceBand: "complete actual convex source cells clipped to the dielen Y band"
			});
		}
	}
	return {
		schema: "actual-main-interior-floor-footprints-v1",
		floorLayerIdx,
		wallFloorIdx: targetWallFloorIdx,
		bottom,
		top,
		candidateSourceCount: sources.length,
		sourceUuids: sources.map((mesh) => mesh.uuid).sort(),
		rows,
		outlines: rows.map((row) => row.outline),
		sourceBound: true,
		wholeAssemblyApproved: false
	};
}
function floorGeometryWithCompound(plan, sourceMesh, { boundary = "interior" } = {}) {
	const sourceGeometry = sourceMesh.geometry, sourcePosition = sourceGeometry?.getAttribute?.("position"), sourceElementCount = (sourceGeometry?.index)?.count ?? sourcePosition?.count, sourceDrawRange = sourceGeometry?.drawRange;
	if (Array.isArray(sourceMesh.material)) throw new Error(`Interior floor trim needs one current scalar-material dielen mesh: ${sourceMesh.name || sourceMesh.uuid}`);
	if (!sourcePosition || sourcePosition.itemSize !== 3 || sourcePosition.normalized || sourcePosition.isInterleavedBufferAttribute || !Number.isInteger(sourceElementCount) || sourceElementCount < 3 || sourceElementCount % 3 !== 0 || sourceDrawRange?.start !== 0 || Number.isFinite(sourceDrawRange?.count) && sourceDrawRange.count !== sourceElementCount) throw new Error(`Interior floor trim needs the complete actual dielen draw range: ${sourceMesh.name || sourceMesh.uuid}`);
	const geometries = floorBoundaryGeometries(plan, {
		worldYDatum: true,
		repartitionRectangles: boundary === "interior"
	});
	if (!geometries.length || boundary === "outer" && geometries.length !== plan.pieces.length) throw new Error(`Interior floor plan omitted a positive dielen piece: ${sourceMesh.name || sourceMesh.uuid}`);
	const origin = geometries[0].userData?.floorBoundaryOrigin, triangleCounts = geometries.map((geometry) => (geometry.index?.count ?? geometry.getAttribute("position")?.count ?? 0) / 3);
	if (!Array.isArray(origin) || origin.length !== 3 || !origin.every(Number.isFinite) || geometries.some((geometry) => JSON.stringify(geometry.userData?.floorBoundaryOrigin) !== JSON.stringify(origin))) {
		geometries.forEach((geometry) => geometry.dispose());
		throw new Error("Interior floor pieces lost their common actual world-datum frame");
	}
	sourceMesh.updateWorldMatrix(true, false, true);
	const inverse = sourceMesh.matrixWorld.clone().invert(), determinant = sourceMesh.matrixWorld.determinant();
	if (!sourceMesh.matrixWorld.elements.every(Number.isFinite) || !Number.isFinite(determinant) || Math.abs(determinant) < 1e-15) {
		geometries.forEach((geometry) => geometry.dispose());
		throw new Error("Interior floor source pose is not invertible");
	}
	inverse.setPosition(new THREE.Vector3(...origin).applyMatrix4(inverse));
	const soffit = sourceMesh.userData?.soffitSourcePlan, pose = sourceMesh.matrixWorld.elements;
	const preserveSoffitCaps = boundary === "outer" && soffit?.schema === "actual-wall-head-overhang-soffit-source-v1" && pose[1] === 0 && pose[9] === 0 && pose[5] === soffit.thicknessM && pose[13] === soffit.topY && plan.floorTop === soffit.topY && plan.floorBottom === soffit.bottomY;
	let merged = null;
	try {
		for (const geometry of geometries) {
			const position = geometry.getAttribute("position"), cap = preserveSoffitCaps ? Array.from({ length: position.count }, (_, i) => position.getY(i) === Math.fround(plan.floorTop) ? 0 : -1) : null;
			geometry.applyMatrix4(inverse);
			if (cap) {
				for (let i = 0; i < cap.length; i++) position.setY(i, cap[i]);
				position.needsUpdate = true;
				geometry.computeBoundingBox();
				geometry.computeBoundingSphere();
			}
			if (boundary === "outer") {
				const probe = new THREE.Mesh(geometry, sourceMesh.material);
				probe.matrixAutoUpdate = false;
				probe.matrix.copy(sourceMesh.matrixWorld);
				probe.updateMatrixWorld(true);
				const physical = decomposeActualMeshConvexCells(probe);
				if (!physical.exactSourceVolumeConserved || !(physical.sourceVolumeM3 > 0)) throw new Error(`Outer floor prism is not a complete closed positive body: ${sourceMesh.name || sourceMesh.uuid}`);
			}
		}
		merged = geometries.length === 1 ? geometries[0] : mergeGeometries(geometries, false);
		if (!merged) throw new Error("Interior floor pieces have incompatible authored attributes");
		if (merged !== geometries[0]) geometries.forEach((geometry) => geometry.dispose());
		const position = merged.getAttribute("position"), index = merged.index, totalElements = index?.count ?? position?.count;
		if (!position || position.itemSize !== 3 || position.normalized || position.isInterleavedBufferAttribute || index || !Number.isInteger(totalElements) || totalElements % 3) throw new Error("Interior floor output is not a complete non-indexed Float32 triangle mesh");
		let triangleStart = 0;
		const bodies = triangleCounts.map((triangleCount, index) => {
			const row = {
				id: `floor-body-${index}`,
				sourceId: `${plan.id}::${boundary}-cut-${index}`,
				triangleStart,
				triangleCount
			};
			triangleStart += triangleCount;
			return row;
		});
		if (triangleStart !== totalElements / 3 || bodies.some((row) => !Number.isInteger(row.triangleCount) || row.triangleCount <= 0)) throw new Error("Interior floor compound does not roster every positive body");
		const compound = {
			version: 1,
			source: "floorBoundaryGeometries authored closed floor prisms",
			triangleCount: triangleStart,
			bodies
		};
		merged.name = sourceMesh.geometry.name;
		merged.userData = {
			...sourceMesh.geometry.userData ?? {},
			floorCompound: structuredClone(compound),
			[boundary === "outer" ? "macroOuterFloorBoundary" : "macroInteriorFloorBoundary"]: {
				schema: boundary === "outer" ? "actual-main-outer-floor-boundary-v1" : "actual-main-interior-floor-boundary-v1",
				sourceFloorUuid: sourceMesh.uuid,
				sourceFloorName: sourceMesh.name || sourceMesh.uuid,
				cutterSourceIds: [...new Set(plan.occupied.map((row) => row.id))],
				pieceCount: geometries.length,
				metricWorldUvPreserved: true,
				...preserveSoffitCaps ? { originalSoffitCapsPreserved: true } : {}
			}
		};
		return {
			geometry: merged,
			compound
		};
	} catch (error) {
		if (merged && !geometries.includes(merged)) merged.dispose();
		geometries.forEach((geometry) => {
			if (!geometry.disposed) geometry.dispose();
		});
		throw error;
	}
}
function applyActualInteriorFloorBoundariesInternal(root, { floorLayerIdx = null } = {}) {
	if (!root?.isObject3D || floorLayerIdx !== null && (!Number.isInteger(floorLayerIdx) || floorLayerIdx < -1)) throw new Error("Interior floor boundary pass needs the current house root and optional floor layer");
	root.updateWorldMatrix(true, true);
	const floors = allMeshes(root).filter((mesh) => {
		const data = mesh.userData ?? {};
		return data.kind === "dielen" && Number.isInteger(data.ceilingOf) && isMainHouseFloorMesh(mesh) && (floorLayerIdx === null || data.ceilingOf === floorLayerIdx);
	}), changed = [], generatedGeometries = /* @__PURE__ */ new Set(), sourceGeometryRefs = /* @__PURE__ */ new Map(), userDataRefs = /* @__PURE__ */ new Map(), rows = [];
	try {
		for (const floor of floors) {
			const bounds = worldBounds(floor), footprintPlan = actualMainInteriorFloorFootprints(root, {
				floorLayerIdx: floor.userData.ceilingOf,
				bottom: bounds.min.y,
				top: bounds.max.y
			});
			if (!footprintPlan.sourceUuids.length) {
				rows.push({
					floorUuid: floor.uuid,
					floorName: floor.name || floor.uuid,
					floorLayerIdx: floor.userData.ceilingOf,
					candidateSillSourceCount: 0,
					changed: false,
					reason: "No actual interior wall foot overlaps this dielen band"
				});
				continue;
			}
			const cutters = [...new Set(footprintPlan.rows.map((row) => row.source))], plan = planFloorBoundary(floor, cutters, {
				exactBandProfiles: true,
				boundLongSides: true
			});
			if (!plan.occupied.length) {
				rows.push({
					floorUuid: floor.uuid,
					floorName: floor.name || floor.uuid,
					floorLayerIdx: floor.userData.ceilingOf,
					candidateSillSourceCount: cutters.length,
					changed: false,
					reason: "No positive actual floor/sill intersection",
					sillSourceUuids: cutters.map((mesh) => mesh.uuid).sort()
				});
				continue;
			}
			if (!plan.pieces.length) throw new Error(`Interior sill cuts removed an entire positive floor source: ${floor.name || floor.uuid}`);
			const beforeGeometry = floor.geometry, beforeCompound = Object.hasOwn(floor.userData ?? {}, "floorCompound") ? floor.userData.floorCompound : void 0, beforeInteriorReceipt = Object.hasOwn(floor.userData ?? {}, "macroInteriorFloorBoundary") ? floor.userData.macroInteriorFloorBoundary : void 0, prepared = floorGeometryWithCompound(plan, floor), probe = new THREE.Mesh(prepared.geometry, floor.material);
			probe.name = `${floor.name || floor.uuid}-interior-floor-boundary-audit`;
			probe.userData.floorCompound = structuredClone(prepared.compound);
			probe.matrixAutoUpdate = false;
			probe.matrix.copy(floor.matrixWorld);
			probe.updateMatrixWorld(true);
			const residuals = cutters.map((cutter) => ({
				sourceUuid: cutter.uuid,
				sourceName: cutter.name || cutter.uuid,
				overlap: measureActualFloorToolOverlap(probe, cutter)
			}));
			if (residuals.some((row) => row.overlap.value > 1e-9)) {
				prepared.geometry.dispose();
				throw new Error(`Interior floor output retains positive actual sill overlap: ${floor.name || floor.uuid}`);
			}
			changed.push({
				floor,
				beforeGeometry,
				beforeCompound,
				beforeInteriorReceipt,
				beforeUserDataSignature: JSON.stringify(floor.userData),
				geometry: prepared.geometry,
				compound: prepared.compound
			});
			generatedGeometries.add(prepared.geometry);
			rows.push({
				floorUuid: floor.uuid,
				floorName: floor.name || floor.uuid,
				floorLayerIdx: floor.userData.ceilingOf,
				candidateSillSourceCount: cutters.length,
				changed: true,
				sourcePieceCount: plan.pieces.length,
				occupiedFootprintCount: plan.occupied.length,
				sillSourceUuids: cutters.map((mesh) => mesh.uuid).sort(),
				actualResidualOverlaps: residuals,
				actualFloorCompound: structuredClone(prepared.compound),
				sourceMaterialReferencePreserved: true,
				sourceMeshAndPosePreserved: true,
				sourceOpeningTrianglesRetainedByActualTopFaces: true
			});
		}
		for (const row of changed) {
			sourceGeometryRefs.set(row.floor, row.beforeGeometry);
			userDataRefs.set(row.floor, {
				floorCompound: row.beforeCompound,
				macroInteriorFloorBoundary: row.beforeInteriorReceipt
			});
			row.floor.geometry = row.geometry;
			row.floor.userData.floorCompound = structuredClone(row.compound);
			row.floor.userData.macroInteriorFloorBoundary = {
				schema: "actual-main-interior-floor-boundary-v1",
				sourceFloorUuid: row.floor.uuid,
				sourceGeometryUuid: row.beforeGeometry.uuid,
				outputGeometryUuid: row.geometry.uuid,
				compound: structuredClone(row.compound)
			};
		}
		root.updateWorldMatrix(true, true);
	} catch (error) {
		for (const row of changed) {
			row.floor.geometry = row.beforeGeometry;
			if (row.beforeCompound !== void 0) row.floor.userData.floorCompound = row.beforeCompound;
			else delete row.floor.userData.floorCompound;
			if (row.beforeInteriorReceipt !== void 0) row.floor.userData.macroInteriorFloorBoundary = row.beforeInteriorReceipt;
			else delete row.floor.userData.macroInteriorFloorBoundary;
			row.geometry.dispose();
		}
		throw error;
	}
	const receipt = {
		schema: "actual-main-interior-floor-boundary-pass-v1",
		applied: true,
		floorSourceCount: floors.length,
		changedFloorCount: changed.length,
		floors: rows,
		completeActualInteriorSillRoster: true,
		actualWorldResidualSillIntersectionsPassed: true,
		completePositiveFloorBodiesRetained: true,
		metricWorldUvPreserved: true,
		wholeFloorCoveragePassed: false,
		wholeAssemblyApproved: false,
		capacityApproved: false
	};
	macroInteriorFloorApplications.set(root, {
		receipt,
		generatedGeometries,
		sourceGeometryRefs,
		userDataRefs
	});
	root.userData.macroInteriorFloorBoundaryReceipt = receipt;
	return {
		receipt,
		changed,
		generatedGeometries,
		sourceGeometryRefs,
		userDataRefs
	};
}
function axisBoundaryFromMesh(mesh, axis, side, { maxPlaneSpanM = 1e-6 } = {}) {
	mesh.updateWorldMatrix(true, false, true);
	const bounds = new THREE.Box3().setFromObject(mesh, true), coordinate = side === "low" ? bounds.min.getComponent(axis) : bounds.max.getComponent(axis);
	if (!Number.isFinite(coordinate) || bounds.isEmpty()) throw new Error(`Macro floor edge receiver has invalid bounds: ${mesh.name || mesh.uuid}`);
	const position = mesh.geometry?.getAttribute?.("position"), index = mesh.geometry?.index, count = index?.count ?? position?.count;
	if (!position || position.itemSize !== 3 || position.normalized || position.isInterleavedBufferAttribute || count % 3) throw new Error(`Macro floor edge receiver has no complete actual triangles: kind=${mesh.userData?.kind ?? "unknown"}, floor=${mesh.userData?.floorIdx ?? "unknown"}, wall=${mesh.userData?.wallId ?? "unknown"}, uuid=${mesh.uuid}`);
	let faceTriangles = 0, faceMin = Infinity, faceMax = -Infinity, maximumNormalDrift = 0, maximumFaceCoordinateError = 0;
	for (let offset = 0; offset < count; offset += 3) {
		const points = [
			0,
			1,
			2
		].map((corner) => {
			const vertex = index ? index.getX(offset + corner) : offset + corner;
			return new THREE.Vector3().fromBufferAttribute(position, vertex).applyMatrix4(mesh.matrixWorld);
		});
		const values = points.map((point) => point.getComponent(axis)), centroid = (values[0] + values[1] + values[2]) / 3, edgeA = points[1].clone().sub(points[0]), edgeB = points[2].clone().sub(points[0]), normal = new THREE.Vector3().crossVectors(edgeA, edgeB), area2 = normal.length();
		if (!(area2 > 0)) continue;
		normal.multiplyScalar(1 / area2);
		const normalDrift = 1 - Math.abs(normal.getComponent(axis));
		if (normalDrift > 1e-8 || Math.abs(centroid - coordinate) > maxPlaneSpanM) continue;
		faceTriangles++;
		faceMin = Math.min(faceMin, ...values);
		faceMax = Math.max(faceMax, ...values);
		maximumFaceCoordinateError = Math.max(maximumFaceCoordinateError, ...values.map((value) => Math.abs(value - coordinate)));
		maximumNormalDrift = Math.max(maximumNormalDrift, normalDrift);
	}
	const measuredSpanM = faceTriangles ? faceMax - faceMin : Infinity, axisRange = axis === 0 ? `${bounds.min.x}..${bounds.max.x}` : `${bounds.min.z}..${bounds.max.z}`;
	if (!faceTriangles || measuredSpanM > maxPlaneSpanM || maximumFaceCoordinateError > maxPlaneSpanM) throw new Error(`Macro floor edge receiver lacks a measured near-cardinal face (kind=${mesh.userData?.kind ?? "unknown"}, floor=${mesh.userData?.floorIdx ?? "unknown"}, wall=${mesh.userData?.wallId ?? "unknown"}, uuid=${mesh.uuid}, axis=${axis}, side=${side}, axisRange=${axisRange}, maxPlaneSpanM=${Number.isFinite(measuredSpanM) ? measuredSpanM : "none"}, maxPlaneCoordinateErrorM=${Number.isFinite(maximumFaceCoordinateError) ? maximumFaceCoordinateError : "none"}, toleranceM=${maxPlaneSpanM}, a=${JSON.stringify(mesh.userData?.a ?? null)}, b=${JSON.stringify(mesh.userData?.b ?? null)})`);
	return {
		coordinate,
		faceTriangles,
		maximumFacePlaneSpanM: measuredSpanM,
		maximumFaceCoordinateErrorM: maximumFaceCoordinateError,
		maximumNormalDrift
	};
}
function checkedActualPlaneRange(rows, label, { maxSpreadM = 1e-6 } = {}) {
	const coordinates = rows.map((row) => row.coordinate), minimum = Math.min(...coordinates), maximum = Math.max(...coordinates), spreadM = maximum - minimum;
	if (!coordinates.length || !coordinates.every(Number.isFinite) || spreadM > maxSpreadM) throw new Error(`Macro floor edge ${label} receivers disagree beyond the actual-plane bound (spreadM=${spreadM}, limitM=${maxSpreadM}, sources=${rows.map((row) => row.source?.uuid ?? row.mesh?.uuid ?? "unknown").join(",")})`);
	return {
		minimum,
		maximum,
		spreadM,
		sourceCount: rows.length
	};
}
function actualFloorEdgeTargets(root, floorIdx, floorCount, roofEndSections) {
	if (floorIdx === floorCount - 1) {
		const corners = [
			"front-left",
			"front-right",
			"back-left",
			"back-right"
		].map((corner) => {
			const plan = roofEndSections?.[corner], section = plan?.gableSillSection;
			if (plan?.schema !== "actual-source-shared-roof-end-plan-v1" || section?.schema !== "actual-joist-seated-gable-sill-section-v1") return null;
			if (plan.end !== (corner.startsWith("front") ? "front" : "back") || plan.side !== (corner.endsWith("left") ? -1 : 1)) throw new Error(`Macro roof edge ${corner} source plan is bound to a different side/end`);
			const faces = section;
			if (!faces.source?.isMesh || !faces.purlinInnerFace?.source?.isMesh || !faces.purlinOuterFace?.source?.isMesh || [
				faces.innerFace,
				faces.outerFace,
				faces.purlinInnerFace,
				faces.purlinOuterFace
			].some((row) => !Number.isFinite(row?.coordinate))) throw new Error(`Macro roof edge ${corner} lost its source-bound receiver faces`);
			for (const source of [faces.source, faces.purlinInnerFace.source]) {
				let node = source;
				while (node && node !== root) node = node.parent;
				if (node !== root) throw new Error(`Macro roof edge ${corner} receiver is outside the current house root`);
			}
			const innerSide = plan.sign > 0 ? "low" : "high", outerSide = innerSide === "low" ? "high" : "low", purlinInnerSide = plan.side < 0 ? "high" : "low", purlinOuterSide = purlinInnerSide === "low" ? "high" : "low", fits = [
				{
					row: faces.innerFace,
					source: faces.source,
					axis: 2,
					side: innerSide
				},
				{
					row: faces.outerFace,
					source: faces.source,
					axis: 2,
					side: outerSide
				},
				{
					row: faces.purlinInnerFace,
					axis: 0,
					side: purlinInnerSide
				},
				{
					row: faces.purlinOuterFace,
					axis: 0,
					side: purlinOuterSide
				}
			].map(({ row, source = row.source, axis, side }) => {
				const measured = axisBoundaryFromMesh(source, axis, side);
				if (Math.abs(measured.coordinate - row.coordinate) > 1e-6) throw new Error(`Macro roof edge ${corner} source plan face differs from its actual near-cardinal mesh plane by >1 µm`);
				return measured;
			});
			return {
				corner,
				side: corner.endsWith("left") ? "left" : "right",
				end: corner.startsWith("front") ? "front" : "back",
				section: faces,
				fits
			};
		});
		if (corners.some((row) => !row)) return null;
		const byCorner = Object.fromEntries(corners.map((row) => [row.corner, row.section])), faceRows = (keys, getter, label) => checkedActualPlaneRange(keys.map((key) => {
			const section = byCorner[key], row = getter(section);
			return {
				coordinate: row.coordinate,
				source: row.source ?? section.source
			};
		}), `roof-end ${label}`), frontOuter = faceRows(["front-left", "front-right"], (section) => section.outerFace, "front outer face"), frontInner = faceRows(["front-left", "front-right"], (section) => section.innerFace, "front inner face"), backOuter = checkedActualPlaneRange(["back-left", "back-right"].map((key) => ({
			coordinate: byCorner[key].outerFace.coordinate,
			source: byCorner[key].source
		})), "roof-end back outer face"), backInner = checkedActualPlaneRange(["back-left", "back-right"].map((key) => ({
			coordinate: byCorner[key].innerFace.coordinate,
			source: byCorner[key].source
		})), "roof-end back inner face"), leftPurlinOuter = checkedActualPlaneRange(["front-left", "back-left"].map((key) => ({
			coordinate: byCorner[key].purlinOuterFace.coordinate,
			source: byCorner[key].purlinOuterFace.source
		})), "roof-end left purlin outer face"), leftPurlinInner = checkedActualPlaneRange(["front-left", "back-left"].map((key) => ({
			coordinate: byCorner[key].purlinInnerFace.coordinate,
			source: byCorner[key].purlinInnerFace.source
		})), "roof-end left purlin inner face"), rightPurlinOuter = checkedActualPlaneRange(["front-right", "back-right"].map((key) => ({
			coordinate: byCorner[key].purlinOuterFace.coordinate,
			source: byCorner[key].purlinOuterFace.source
		})), "roof-end right purlin outer face"), rightPurlinInner = checkedActualPlaneRange(["front-right", "back-right"].map((key) => ({
			coordinate: byCorner[key].purlinInnerFace.coordinate,
			source: byCorner[key].purlinInnerFace.source
		})), "roof-end right purlin inner face"), roofExact = {
			outer: {
				minX: leftPurlinOuter.minimum,
				maxX: rightPurlinOuter.maximum,
				minZ: backOuter.minimum,
				maxZ: frontOuter.maximum
			},
			inner: {
				minX: leftPurlinInner.maximum,
				maxX: rightPurlinInner.minimum,
				minZ: backInner.maximum,
				maxZ: frontInner.minimum
			}
		}, roofPlaneRanges = {
			frontOuter,
			frontInner,
			backOuter,
			backInner,
			leftPurlinOuter,
			leftPurlinInner,
			rightPurlinOuter,
			rightPurlinInner
		};
		if (!(roofExact.outer.minX < roofExact.outer.maxX && roofExact.outer.minZ < roofExact.outer.maxZ && roofExact.inner.minX < roofExact.inner.maxX && roofExact.inner.minZ < roofExact.inner.maxZ)) throw new Error("Macro roof edge receiver faces do not bound positive outer and inner floor outlines");
		const bearing = actualLowerRimBounds(root, floorIdx);
		return {
			outer: unionBounds(roofExact.outer, bearing.outer),
			inner: roofExact.inner,
			receiverPlaneFit: [...corners.flatMap((row) => row.fits), ...bearing.receiverPlaneFit],
			receiverPlaneRanges: roofPlaneRanges,
			sources: [.../* @__PURE__ */ new Set([...corners.flatMap((row) => [
				row.section.source,
				row.section.purlinInnerFace.source,
				row.section.purlinOuterFace.source
			]), ...bearing.sources])],
			sourceKind: "actual-roof-end-plus-lower-rim-bearing-envelope"
		};
	}
	const meshes = allMeshes(root), rows = {};
	for (const wallId of [
		"left",
		"right",
		"front",
		"back"
	]) {
		const axis = wallId === "left" || wallId === "right" ? 0 : 2, candidates = meshes.filter((mesh) => mesh.userData?.floorIdx === floorIdx + 1 && isMainHouseFloorMesh(mesh) && mesh.userData?.wallId === wallId && boundaryKinds.has(mesh.userData?.kind));
		if (!candidates.length) throw new Error(`Macro floor edge has no actual next-storey ${wallId} bearing source`);
		const measurements = candidates.map((mesh) => ({
			mesh,
			low: axisBoundaryFromMesh(mesh, axis, "low"),
			high: axisBoundaryFromMesh(mesh, axis, "high")
		}));
		rows[wallId] = {
			low: checkedActualPlaneRange(measurements.map((row) => ({
				...row.low,
				source: row.mesh
			})), `next-storey ${wallId} low face`),
			high: checkedActualPlaneRange(measurements.map((row) => ({
				...row.high,
				source: row.mesh
			})), `next-storey ${wallId} high face`),
			measurements,
			sources: candidates
		};
	}
	const upperOuter = {
		minX: rows.left.low.minimum,
		maxX: rows.right.high.maximum,
		minZ: rows.back.low.minimum,
		maxZ: rows.front.high.maximum
	}, bearing = actualLowerRimBounds(root, floorIdx);
	return {
		outer: unionBounds(upperOuter, bearing.outer),
		inner: {
			minX: rows.left.high.maximum,
			maxX: rows.right.low.minimum,
			minZ: rows.back.high.maximum,
			maxZ: rows.front.low.minimum
		},
		receiverPlaneFit: Object.values(rows).flatMap((row) => [...row.measurements.flatMap((measurement) => [measurement.low, measurement.high])]),
		receiverPlaneRanges: Object.fromEntries(Object.entries(rows).map(([wallId, row]) => [wallId, {
			low: row.low,
			high: row.high
		}])),
		sources: [...Object.values(rows).flatMap((row) => row.sources), ...bearing.sources],
		sourceKind: "actual-next-storey-inner-deck-plus-lower-rim-bearing-envelope"
	};
}
function unionBounds(a, b) {
	return {
		minX: Math.min(a.minX, b.minX),
		maxX: Math.max(a.maxX, b.maxX),
		minZ: Math.min(a.minZ, b.minZ),
		maxZ: Math.max(a.maxZ, b.maxZ)
	};
}
function actualLowerRimBounds(root, floorIdx) {
	const meshes = allMeshes(root), rows = {};
	for (const wallId of [
		"left",
		"right",
		"front",
		"back"
	]) {
		const axis = wallId === "left" || wallId === "right" ? 0 : 2, candidates = meshes.filter((mesh) => mesh.userData?.floorIdx === floorIdx && isMainHouseFloorMesh(mesh) && mesh.userData?.wallId === wallId && (mesh.userData?.kind === "raehm" || mesh.userData?.masonryBearingWall === true));
		if (!candidates.length) throw new Error(`Macro floor edge has no actual lower ${wallId} Rähm or masonry bearing envelope`);
		const measurements = candidates.map((mesh) => ({
			mesh,
			low: axisBoundaryFromMesh(mesh, axis, "low"),
			high: axisBoundaryFromMesh(mesh, axis, "high")
		}));
		rows[wallId] = {
			low: checkedActualPlaneRange(measurements.map((row) => ({
				...row.low,
				source: row.mesh
			})), `lower ${wallId} Rähm low face`),
			high: checkedActualPlaneRange(measurements.map((row) => ({
				...row.high,
				source: row.mesh
			})), `lower ${wallId} Rähm high face`),
			measurements,
			sources: candidates
		};
	}
	return {
		outer: {
			minX: rows.left.low.minimum,
			maxX: rows.right.high.maximum,
			minZ: rows.back.low.minimum,
			maxZ: rows.front.high.maximum
		},
		receiverPlaneFit: Object.values(rows).flatMap((row) => row.measurements.flatMap((measurement) => [measurement.low, measurement.high])),
		receiverPlaneRanges: Object.fromEntries(Object.entries(rows).map(([wallId, row]) => [wallId, {
			low: row.low,
			high: row.high
		}])),
		sources: Object.values(rows).flatMap((row) => row.sources)
	};
}
function floorEdgeVertexKey(vertex) {
	return vertex.position.map((value) => Object.is(value, -0) ? "0" : value.toString()).join(",");
}
function floorEdgePolygonArea(points) {
	let value = 0;
	for (let i = 0; i < points.length; i++) {
		const a = points[i], b = points[(i + 1) % points.length];
		value += a[0] * b[1] - b[0] * a[1];
	}
	return value / 2;
}
function floorEdgePointInPolygon(point, polygon) {
	let inside = false;
	for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
		const a = polygon[i], b = polygon[j];
		if (a[1] > point[1] !== b[1] > point[1] && point[0] < (b[0] - a[0]) * (point[1] - a[1]) / (b[1] - a[1]) + a[0]) inside = !inside;
	}
	return inside;
}
function clipFloorEdgeMeshToPlane(mesh, axis, coordinate, keepGreater) {
	const geometry = mesh.geometry, position = geometry?.getAttribute?.("position"), index = geometry?.index, materialArray = Array.isArray(mesh.material), drawStart = geometry?.drawRange?.start ?? 0, available = index?.count ?? position?.count, drawCount = Number.isFinite(geometry?.drawRange?.count) ? geometry.drawRange.count : available - drawStart;
	if (materialArray || !position || position.itemSize !== 3 || position.normalized || position.isInterleavedBufferAttribute || !Number.isInteger(drawStart) || drawStart % 3 || !Number.isInteger(drawCount) || drawCount <= 0 || drawCount % 3 || drawStart + drawCount > available || geometry.morphAttributes && Object.keys(geometry.morphAttributes).length) throw new Error(`Macro floor edge source is not one complete scalar-material triangle mesh: ${mesh.name || mesh.uuid}`);
	const attributes = Object.entries(geometry.attributes);
	if (attributes.some(([, attribute]) => !attribute?.array || attribute.isInterleavedBufferAttribute)) throw new Error(`Macro floor edge source has an unsupported interleaved attribute: ${mesh.name || mesh.uuid}`);
	mesh.updateWorldMatrix(true, false, true);
	const matrix = mesh.matrixWorld.clone(), attrSpecs = attributes.map(([name, attribute]) => ({
		name,
		itemSize: attribute.itemSize,
		normalized: attribute.normalized,
		Type: attribute.array.constructor
	}));
	attrSpecs.find((row) => row.name === "normal");
	attrSpecs.find((row) => row.name === "uv");
	attrSpecs.find((row) => row.name === "position");
	const sign = keepGreater ? 1 : -1, vertexAt = (vertexIndex) => {
		const attrs = {};
		for (const [name, attribute] of attributes) {
			const row = [];
			for (let component = 0; component < attribute.itemSize; component++) row.push(attribute.getComponent(vertexIndex, component));
			attrs[name] = row;
		}
		const local = attrs.position.slice(0, 3), raw = (new THREE.Vector3(...local).applyMatrix4(matrix).getComponent(axis) - coordinate) * sign;
		return {
			position: local,
			attributes: attrs,
			distance: raw,
			onPlane: raw === 0
		};
	}, interpolate = (a, b) => {
		const first = floorEdgeVertexKey(a) <= floorEdgeVertexKey(b) ? a : b, second = first === a ? b : a, t = first.distance / (first.distance - second.distance), attrs = {};
		for (const spec of attrSpecs) attrs[spec.name] = first.attributes[spec.name].map((value, index) => value + (second.attributes[spec.name][index] - value) * t);
		return {
			position: attrs.position.slice(0, 3),
			attributes: attrs,
			distance: 0,
			onPlane: true
		};
	}, cloneVertex = (vertex) => ({
		position: vertex.position.slice(),
		attributes: Object.fromEntries(Object.entries(vertex.attributes).map(([key, values]) => [key, values.slice()])),
		distance: vertex.distance,
		onPlane: vertex.onPlane
	});
	let anyInside = false, anyOutside = false;
	const sourceTriangles = [];
	for (let offset = drawStart; offset < drawStart + drawCount; offset += 3) {
		const triangle = [
			0,
			1,
			2
		].map((corner) => vertexAt(index ? index.getX(offset + corner) : offset + corner));
		for (const vertex of triangle) if (vertex.distance >= 0) anyInside = true;
		else anyOutside = true;
		sourceTriangles.push(triangle);
	}
	if (!anyOutside) return {
		changed: false,
		geometry
	};
	if (!anyInside) throw new Error(`Macro floor edge would remove an entire positive source: ${mesh.name || mesh.uuid}`);
	const output = Object.fromEntries(attrSpecs.map((spec) => [spec.name, []])), capSegments = /* @__PURE__ */ new Map();
	const pushTriangle = (a, b, c, capNormal = null) => {
		const pa = a.attributes.position, pb = b.attributes.position, pc = c.attributes.position, ab = new THREE.Vector3(...pb).sub(new THREE.Vector3(...pa)), ac = new THREE.Vector3(...pc).sub(new THREE.Vector3(...pa));
		if (new THREE.Vector3().crossVectors(ab, ac).lengthSq() === 0) return;
		for (const vertex of [
			a,
			b,
			c
		]) for (const spec of attrSpecs) {
			let values = vertex.attributes[spec.name];
			if (spec.name === "normal" && capNormal) values = capNormal;
			else if (spec.name === "uv" && vertex.floorEdgeCapWorld) values = vertex.floorEdgeCapWorld;
			output[spec.name].push(...values);
		}
	};
	const addSegment = (a, b) => {
		const ak = floorEdgeVertexKey(a), bk = floorEdgeVertexKey(b);
		if (ak === bk) return;
		const key = ak < bk ? `${ak}|${bk}` : `${bk}|${ak}`;
		if (!capSegments.has(key)) capSegments.set(key, {
			a: ak < bk ? a : b,
			b: ak < bk ? b : a
		});
	};
	for (const triangle of sourceTriangles) {
		const polygon = [];
		for (let edge = 0; edge < 3; edge++) {
			const a = triangle[edge], b = triangle[(edge + 1) % 3], aIn = a.distance >= 0, bIn = b.distance >= 0;
			if (aIn && bIn) polygon.push(cloneVertex(b));
			else if (aIn && !bIn) polygon.push(interpolate(a, b));
			else if (!aIn && bIn) {
				polygon.push(interpolate(a, b));
				polygon.push(cloneVertex(b));
			}
		}
		if (polygon.length > 1 && floorEdgeVertexKey(polygon[0]) === floorEdgeVertexKey(polygon.at(-1))) polygon.pop();
		for (let edge = 0; edge < polygon.length; edge++) {
			const a = polygon[edge], b = polygon[(edge + 1) % polygon.length];
			if (a.onPlane && b.onPlane) addSegment(a, b);
		}
		for (let i = 1; i + 1 < polygon.length; i++) pushTriangle(polygon[0], polygon[i], polygon[i + 1]);
	}
	if (!capSegments.size) throw new Error(`Macro floor edge cut has no closed boundary: ${mesh.name || mesh.uuid}`);
	const nodes = /* @__PURE__ */ new Map(), links = /* @__PURE__ */ new Map();
	for (const { a, b } of capSegments.values()) {
		const ak = floorEdgeVertexKey(a), bk = floorEdgeVertexKey(b);
		nodes.set(ak, a);
		nodes.set(bk, b);
		if (!links.has(ak)) links.set(ak, /* @__PURE__ */ new Set());
		if (!links.has(bk)) links.set(bk, /* @__PURE__ */ new Set());
		links.get(ak).add(bk);
		links.get(bk).add(ak);
	}
	if ([...links.values()].some((neighbors) => neighbors.size !== 2)) throw new Error(`Macro floor edge cut boundary is open: ${mesh.name || mesh.uuid}`);
	const loops = [], visited = /* @__PURE__ */ new Set();
	for (const start of links.keys()) {
		if (visited.has(start)) continue;
		const loop = [];
		let previous = null, current = start;
		while (!visited.has(current)) {
			visited.add(current);
			loop.push(nodes.get(current));
			const nexts = [...links.get(current)], next = nexts[0] === previous ? nexts[1] : nexts[0];
			previous = current;
			current = next;
			if (loop.length > links.size + 1) throw new Error(`Macro floor edge cap loop did not close: ${mesh.name || mesh.uuid}`);
		}
		if (current !== start || loop.length < 3) throw new Error(`Macro floor edge cap loop is invalid: ${mesh.name || mesh.uuid}`);
		loops.push(loop);
	}
	const otherAxes = axis === 0 ? [1, 2] : [0, 1], projected = loops.map((loop) => loop.map((vertex) => {
		const world = new THREE.Vector3(...vertex.position).applyMatrix4(matrix);
		return [world.getComponent(otherAxes[0]), world.getComponent(otherAxes[1])];
	})), loopInfo = loops.map((loop, index) => ({
		loop,
		projected: projected[index],
		area: floorEdgePolygonArea(projected[index]),
		depth: 0
	}));
	for (const row of loopInfo) for (const other of loopInfo) if (row !== other && floorEdgePointInPolygon(row.projected[0], other.projected)) row.depth++;
	const capWorldNormal = new THREE.Vector3();
	capWorldNormal.setComponent(axis, keepGreater ? -1 : 1);
	const e = matrix.elements, capLocalNormal = new THREE.Vector3(e[0] * capWorldNormal.x + e[1] * capWorldNormal.y + e[2] * capWorldNormal.z, e[4] * capWorldNormal.x + e[5] * capWorldNormal.y + e[6] * capWorldNormal.z, e[8] * capWorldNormal.x + e[9] * capWorldNormal.y + e[10] * capWorldNormal.z).normalize().toArray();
	const worldMetricUv = (vertex) => {
		const world = new THREE.Vector3(...vertex.position).applyMatrix4(matrix);
		return axis === 0 ? [world.z, world.y] : [world.x, world.y];
	};
	const capVertex = (vertex) => {
		const copy = cloneVertex(vertex);
		copy.floorEdgeCapWorld = worldMetricUv(copy);
		return copy;
	};
	for (const outer of loopInfo.filter((row) => row.depth % 2 === 0)) {
		const holes = loopInfo.filter((row) => row.depth === outer.depth + 1 && floorEdgePointInPolygon(row.projected[0], outer.projected)), outwardProjectedSign = axis === 0 ? Math.sign(capWorldNormal.x) : Math.sign(capWorldNormal.z);
		const orderedOuter = outer.area * outwardProjectedSign > 0 ? outer : {
			...outer,
			loop: outer.loop.slice().reverse(),
			projected: outer.projected.slice().reverse(),
			area: -outer.area
		}, orderedHoles = holes.map((row) => row.area * outwardProjectedSign < 0 ? row : {
			...row,
			loop: row.loop.slice().reverse(),
			projected: row.projected.slice().reverse(),
			area: -row.area
		}), contour = orderedOuter.projected.map((point) => new THREE.Vector2(...point)), holeContours = orderedHoles.map((row) => row.projected.map((point) => new THREE.Vector2(...point))), flatVertices = [...orderedOuter.loop, ...orderedHoles.flatMap((row) => row.loop)], triangles = THREE.ShapeUtils.triangulateShape(contour, holeContours);
		for (const tri of triangles) {
			const mapped = tri.map((i) => capVertex(flatVertices[i])), worldPoints = mapped.map((vertex) => new THREE.Vector3(...vertex.position).applyMatrix4(matrix));
			if (new THREE.Vector3().crossVectors(worldPoints[1].clone().sub(worldPoints[0]), worldPoints[2].clone().sub(worldPoints[0])).dot(capWorldNormal) < 0) [mapped[1], mapped[2]] = [mapped[2], mapped[1]];
			pushTriangle(mapped[0], mapped[1], mapped[2], capLocalNormal);
		}
	}
	const clipped = new THREE.BufferGeometry();
	for (const spec of attrSpecs) {
		const values = output[spec.name], Type = spec.name === "position" || spec.name === "normal" || spec.name.startsWith("uv") ? Float32Array : spec.Type;
		clipped.setAttribute(spec.name, new THREE.BufferAttribute(new Type(values), spec.itemSize, spec.normalized));
	}
	clipped.name = geometry.name;
	clipped.userData = {
		...geometry.userData ?? {},
		macroFloorEdgeClip: {
			axis,
			coordinate,
			keepGreater
		}
	};
	clipped.computeBoundingBox();
	clipped.computeBoundingSphere();
	mesh.geometry = clipped;
	return {
		changed: true,
		geometry: clipped,
		sourceGeometry: geometry
	};
}
function clipFloorEdgeMeshToBounds(mesh, bounds, { deck = false } = {}) {
	if (deck) return clipFloorEdgeDeckToBounds(mesh, bounds.inner);
	const limits = deck ? bounds.inner : bounds.outer, rows = [
		{
			axis: 0,
			coordinate: limits.minX,
			keepGreater: true
		},
		{
			axis: 0,
			coordinate: limits.maxX,
			keepGreater: false
		},
		{
			axis: 2,
			coordinate: limits.minZ,
			keepGreater: true
		},
		{
			axis: 2,
			coordinate: limits.maxZ,
			keepGreater: false
		}
	];
	const changes = [];
	for (const plane of rows) {
		const result = clipFloorEdgeMeshToPlane(mesh, plane.axis, plane.coordinate, plane.keepGreater);
		if (result.changed) changes.push({
			...plane,
			sourceGeometry: result.sourceGeometry,
			outputGeometry: result.geometry
		});
	}
	return changes;
}
function fitProjectionSoffitToTurret(mesh, turretWalls) {
	if (!turretWalls.length || mesh.userData?.kind !== "einschub" || mesh.userData.label !== "Untersicht") return null;
	const clearanceM = 25e-5;
	const plan = planFloorBoundary(mesh, turretWalls, {
		exactBandProfiles: true,
		exactBandClearanceM: clearanceM
	});
	if (!plan.occupied.length) return null;
	if (!plan.pieces.length) throw new Error(`Turmwand belegt die gesamte Auskragungsuntersicht ${mesh.name}.`);
	const sourceGeometry = mesh.geometry, prepared = floorGeometryWithCompound(plan, mesh, { boundary: "outer" });
	const probe = new THREE.Mesh(prepared.geometry, mesh.material);
	probe.userData.floorCompound = prepared.compound;
	probe.matrixAutoUpdate = false;
	probe.matrix.copy(mesh.matrixWorld);
	probe.updateMatrixWorld(true);
	try {
		const cutterIds = new Set(plan.occupied.map((row) => row.id));
		const residuals = turretWalls.filter((wall) => cutterIds.has(wall.name || wall.uuid)).map((wall) => ({
			source: wall.name || wall.uuid,
			overlapM3: measureActualFloorToolOverlap(probe, wall).value
		}));
		if (residuals.length !== cutterIds.size || residuals.some((row) => row.overlapM3 > 1e-9)) throw Object.assign(/* @__PURE__ */ new Error(`Auskragungsuntersicht ${mesh.name || mesh.uuid} schneidet weiterhin die tatsächliche Turmwand.`), { turretSoffitResiduals: residuals });
		Object.assign(prepared.geometry.userData.macroOuterFloorBoundary, {
			turretWallClearanceM: clearanceM,
			turretWallResiduals: residuals
		});
		mesh.geometry = prepared.geometry;
		return {
			sourceGeometry,
			outputGeometry: prepared.geometry,
			compound: prepared.compound
		};
	} catch (error) {
		prepared.geometry.dispose();
		throw error;
	}
}
function clipFloorEdgeDeckToBounds(mesh, limits) {
	const planes = [
		{
			axis: 0,
			coordinate: limits.minX,
			keepGreater: true
		},
		{
			axis: 0,
			coordinate: limits.maxX,
			keepGreater: false
		},
		{
			axis: 1,
			coordinate: limits.minZ,
			keepGreater: true
		},
		{
			axis: 1,
			coordinate: limits.maxZ,
			keepGreater: false
		}
	], source = planFloorBoundary(mesh, [], { exactBandProfiles: true });
	if (!planes.every((row) => Number.isFinite(row.coordinate)) || !(limits.minX < limits.maxX && limits.minZ < limits.maxZ)) throw new Error("Outer floor receiver planes do not enclose a positive domain");
	const outside = (point, plane) => plane.keepGreater ? point[plane.axis] < plane.coordinate : point[plane.axis] > plane.coordinate;
	if (!source.pieces.some((piece) => piece.some((point) => planes.some((plane) => outside(point, plane))))) return [];
	const position = mesh.geometry.attributes.position;
	for (let index = 0; index < position.count; index++) {
		const y = new THREE.Vector3().fromBufferAttribute(position, index).applyMatrix4(mesh.matrixWorld).y;
		if (y !== source.floorBottom && y !== source.floorTop) throw new Error(`Outer walking-floor source is not a complete horizontal prism: ${mesh.name || mesh.uuid}`);
	}
	const signedArea = (polygon) => polygon.length < 3 ? 0 : polygon.slice(1, -1).reduce((sum, point, index) => {
		const a = polygon[0], b = polygon[index + 2];
		return sum + (point[0] - a[0]) * (b[1] - a[1]) - (point[1] - a[1]) * (b[0] - a[0]);
	}, 0) / 2;
	let pieces = source.pieces;
	for (const plane of planes) pieces = pieces.flatMap((polygon) => {
		const clipped = [];
		for (let edge = 0; edge < polygon.length; edge++) {
			const a = polygon[edge], b = polygon[(edge + 1) % polygon.length], aOut = outside(a, plane), bOut = outside(b, plane);
			if (!aOut) clipped.push(a);
			if (aOut !== bOut) {
				const t = (plane.coordinate - a[plane.axis]) / (b[plane.axis] - a[plane.axis]), point = a.map((value, axis) => value + (b[axis] - value) * t);
				point[plane.axis] = plane.coordinate;
				clipped.push(point);
			}
		}
		const clean = clipped.filter((point, index) => point[0] !== clipped[(index + clipped.length - 1) % clipped.length][0] || point[1] !== clipped[(index + clipped.length - 1) % clipped.length][1]), area = signedArea(clean);
		if (!Number.isFinite(area)) throw new Error("Outer floor clip has an unresolved positive-domain area");
		return area === 0 ? [] : [area > 0 ? clean : clean.reverse()];
	});
	if (!pieces.length) throw new Error(`Macro floor edge would remove an entire positive floor source: ${mesh.name || mesh.uuid}`);
	const prepared = floorGeometryWithCompound({
		...source,
		pieces
	}, mesh, { boundary: "outer" }), sourceGeometry = mesh.geometry;
	prepared.geometry.userData.macroOuterFloorBoundary.receiverPlanes = planes.map((row) => ({
		...row,
		axis: row.axis === 0 ? "x" : "z"
	}));
	prepared.geometry.userData.macroOuterFloorBoundary.sourceTopPieceCount = source.pieces.length;
	prepared.geometry.userData.macroOuterFloorBoundary.completePositiveFloorBodiesRetained = true;
	mesh.geometry = prepared.geometry;
	return [{
		sourceGeometry,
		outputGeometry: prepared.geometry,
		compound: prepared.compound,
		receiverPlanes: planes
	}];
}
function applyActualFloorEdgePlanes(root, { floorMeta, roofEndSections = {}, includeInteriorWallBoundaries = false } = {}) {
	if (!root?.isObject3D || !Array.isArray(floorMeta) || !floorMeta.length || !roofEndSections || typeof roofEndSections !== "object") throw new Error("Macro floor edge finalizer needs the complete generated root, floor roster and roof-end source plans");
	if (typeof includeInteriorWallBoundaries !== "boolean") throw new Error("Interior floor boundaries require an explicit boolean option");
	if (macroFloorEdgeApplications.has(root)) {
		const existing = macroFloorEdgeApplications.get(root);
		if (includeInteriorWallBoundaries && !existing.receipt.interiorWallBoundaries) {
			const applied = applyActualInteriorFloorBoundariesInternal(root);
			for (const row of applied.changed) if (!existing.beforeStates.has(row.floor)) existing.beforeStates.set(row.floor, floorSuccessorState(row.floor, row.beforeGeometry, row.beforeUserDataSignature));
			for (const [mesh, geometry] of applied.sourceGeometryRefs) if (!existing.sourceGeometryRefs.has(mesh)) existing.sourceGeometryRefs.set(mesh, geometry);
			for (const [mesh, userData] of applied.userDataRefs) if (!existing.userDataRefs.has(mesh)) existing.userDataRefs.set(mesh, userData);
			for (const geometry of applied.generatedGeometries) existing.generatedGeometries.add(geometry);
			existing.receipt.interiorWallBoundaries = applied.receipt;
			root.userData.macroFloorEdgeTrimReceipt = existing.receipt;
			bindFloorSuccessors(root, existing);
		}
		return existing.receipt;
	}
	root.updateWorldMatrix(true, true);
	const meshes = allMeshes(root), beforeStates = /* @__PURE__ */ new Map(), summaries = [], generatedGeometries = /* @__PURE__ */ new Set(), sourceGeometryRefs = /* @__PURE__ */ new Map(), userDataRefs = /* @__PURE__ */ new Map(), priorInteriorRootReceipt = Object.hasOwn(root.userData ?? {}, "macroInteriorFloorBoundaryReceipt") ? root.userData.macroInteriorFloorBoundaryReceipt : void 0;
	const roles = /* @__PURE__ */ new Set([
		"gratstichbalken",
		"stichbalken",
		"deckenbalken",
		"wechsel",
		"saumschwelle",
		"fuellholz",
		"einschub",
		"dielen"
	]);
	const turretWallKinds = /* @__PURE__ */ new Set([
		"gefach",
		"staender",
		"fensterstaender",
		"strebe",
		"kopfband",
		"riegel",
		"bruestungsriegel",
		"sturzriegel",
		"schwelle",
		"raehm"
	]);
	const turretWalls = root.userData.macroTurretDraftSource?.sourceBirthComplete === true ? meshes.filter((mesh) => mesh.userData.turret === true && turretWallKinds.has(mesh.userData.kind)) : [];
	try {
		for (let floorIdx = 0; floorIdx < floorMeta.length; floorIdx++) {
			const sources = meshes.filter((mesh) => mesh.userData?.ceilingOf === floorIdx && roles.has(mesh.userData?.kind) && isMainHouseFloorMesh(mesh) && (mesh.userData?.kind !== "einschub" || mesh.userData?.label === "Untersicht" || mesh.userData?.label === "Einschubboden"));
			if (!sources.length) continue;
			const boundaries = actualFloorEdgeTargets(root, floorIdx, floorMeta.length, roofEndSections);
			if (!boundaries) {
				summaries.push({
					floorIdx,
					sourceCount: sources.length,
					changedSourceCount: 0,
					skipped: true,
					reason: "No source-bound roof-end section was supplied for the top floor",
					wholeFloorCoveragePassed: false
				});
				continue;
			}
			let changedSourceCount = 0;
			for (const mesh of sources) {
				if (sourceGeometryRefs.has(mesh)) throw new Error(`Macro floor source appears in more than one layer: ${mesh.uuid}`);
				sourceGeometryRefs.set(mesh, mesh.geometry);
				const beforeGeometry = mesh.geometry, beforeUserDataSignature = JSON.stringify(mesh.userData);
				const clipped = clipFloorEdgeMeshToBounds(mesh, boundaries, { deck: mesh.userData?.kind === "dielen" });
				for (const row of clipped) generatedGeometries.add(row.outputGeometry);
				const soffit = fitProjectionSoffitToTurret(mesh, turretWalls);
				if (soffit) {
					clipped.push(soffit);
					generatedGeometries.add(soffit.outputGeometry);
				}
				if (clipped.length) {
					const before = floorSuccessorState(mesh, beforeGeometry, beforeUserDataSignature);
					if (soffit) before.projectionSoffitCut = true;
					beforeStates.set(mesh, before);
					const compound = clipped.at(-1).compound;
					if (compound) {
						userDataRefs.set(mesh, {
							floorCompound: mesh.userData.floorCompound,
							macroInteriorFloorBoundary: mesh.userData.macroInteriorFloorBoundary
						});
						mesh.userData.floorCompound = structuredClone(compound);
					}
					changedSourceCount++;
				}
			}
			summaries.push({
				floorIdx,
				sourceCount: sources.length,
				changedSourceCount,
				boundarySourceCount: boundaries.sources.length,
				sourceKind: boundaries.sourceKind,
				receiverPlaneFit: {
					toleranceM: 1e-6,
					maximumMeasuredSpanM: Math.max(0, ...(boundaries.receiverPlaneFit ?? []).map((row) => row.maximumFacePlaneSpanM)),
					maximumNormalDrift: Math.max(0, ...(boundaries.receiverPlaneFit ?? []).map((row) => row.maximumNormalDrift))
				},
				outer: boundaries.outer,
				inner: boundaries.inner,
				actualSourcePlaneTrimmed: true,
				wholeFloorCoveragePassed: false
			});
		}
		if (includeInteriorWallBoundaries) {
			const applied = applyActualInteriorFloorBoundariesInternal(root);
			for (const row of applied.changed) if (!beforeStates.has(row.floor)) beforeStates.set(row.floor, floorSuccessorState(row.floor, row.beforeGeometry, row.beforeUserDataSignature));
			for (const [mesh, geometry] of applied.sourceGeometryRefs) if (!sourceGeometryRefs.has(mesh)) sourceGeometryRefs.set(mesh, geometry);
			for (const [mesh, userData] of applied.userDataRefs) if (!userDataRefs.has(mesh)) userDataRefs.set(mesh, userData);
			for (const geometry of applied.generatedGeometries) generatedGeometries.add(geometry);
			root.userData.macroInteriorFloorBoundaryReceipt = applied.receipt;
		}
	} catch (error) {
		for (const [mesh, geometry] of sourceGeometryRefs) mesh.geometry = geometry;
		for (const [mesh, userData] of userDataRefs) {
			if (userData.floorCompound !== void 0) mesh.userData.floorCompound = userData.floorCompound;
			else delete mesh.userData.floorCompound;
			if (userData.macroInteriorFloorBoundary !== void 0) mesh.userData.macroInteriorFloorBoundary = userData.macroInteriorFloorBoundary;
			else delete mesh.userData.macroInteriorFloorBoundary;
		}
		if (priorInteriorRootReceipt !== void 0) root.userData.macroInteriorFloorBoundaryReceipt = priorInteriorRootReceipt;
		else delete root.userData.macroInteriorFloorBoundaryReceipt;
		for (const geometry of generatedGeometries) geometry.dispose();
		throw error;
	}
	const receipt = {
		schema: "actual-source-floor-edge-plane-trim-v1",
		floorCount: floorMeta.length,
		processedFloorCount: summaries.filter((row) => !row.skipped).length,
		sourceCount: summaries.reduce((sum, row) => sum + row.sourceCount, 0),
		changedSourceCount: summaries.reduce((sum, row) => sum + row.changedSourceCount, 0),
		floors: summaries,
		...includeInteriorWallBoundaries ? { interiorWallBoundaries: root.userData.macroInteriorFloorBoundaryReceipt } : {},
		wholeFloorCoveragePassed: false,
		wholeAssemblyApproved: false,
		capacityApproved: false
	};
	root.userData.macroFloorEdgeTrimReceipt = receipt;
	const binding = {
		receipt,
		sourceGeometryRefs,
		generatedGeometries,
		userDataRefs,
		beforeStates
	};
	bindFloorSuccessors(root, binding);
	macroFloorEdgeApplications.set(root, binding);
	return receipt;
}

//#endregion
export { actualFloorEdgeTargets, actualMainInteriorFloorFootprints, applyActualFloorEdgePlanes };