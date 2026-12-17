import { cellX } from "./kit.js";
import { buildPerimeterFill, deriveSharedXZSourceFrame, intersectConvex, subtractConvex } from "./perimeterFill.js";
import { planJoistOpenings } from "./joistOpenings.js";
import { applyActualFloorEdgePlanes } from "./floorEdgePlan.js";
import { slabGeometry } from "./slab.js";
import { buildCeilingInfill } from "./ceilingInfill.js";
import { floorCoverHeight, floorJoistWidth, joistHeight, longitudinalGirderAxes } from "./floorDimensions.js";
import * as THREE from "three";

//#region ../src/gen/floors.js
function applyMacroFloorEdges(root, { floorMeta, roofEndSections = {}, includeInteriorWallBoundaries = false } = {}) {
	return applyActualFloorEdgePlanes(root, {
		floorMeta,
		roofEndSections,
		includeInteriorWallBoundaries
	});
}
function normalizeMainWallBearingLines(rows, floorIdx, xL, xR, z0, z1) {
	if (rows === void 0) return [];
	if (!Array.isArray(rows)) throw new Error("Main-wall bearing lines must be an array from the shared inner-wall source plan");
	const ids = /* @__PURE__ */ new Set();
	return rows.map((row) => {
		if (!row || typeof row.id !== "string" || !row.id.trim() || ids.has(row.id) || !Number.isSafeInteger(row.supportFloorIdx) || row.supportFloorIdx !== floorIdx || !Number.isSafeInteger(row.floorIdx) || row.floorIdx !== floorIdx + 1 || !["x", "z"].includes(row.axis) || ![
			row.at,
			row.from,
			row.to,
			row.normalWidthM,
			row.minimumBearingSpanM
		].every(Number.isFinite) || !(row.to > row.from) || !(row.normalWidthM >= .04) || !(row.minimumBearingSpanM >= .04) || row.minimumBearingSpanM > row.normalWidthM + 1e-12 || !Array.isArray(row.aXZ) || row.aXZ.length !== 2 || !row.aXZ.every(Number.isFinite) || !Array.isArray(row.bXZ) || row.bXZ.length !== 2 || !row.bXZ.every(Number.isFinite)) throw new Error(`Invalid actual main-wall sill bearing row for joist floor ${floorIdx}: ${row?.id ?? "missing id"}`);
		ids.add(row.id);
		const xSpan = row.axis === "x" ? [row.from, row.to] : [row.at - row.normalWidthM / 2, row.at + row.normalWidthM / 2];
		const zSpan = row.axis === "x" ? [row.at - row.normalWidthM / 2, row.at + row.normalWidthM / 2] : [row.from, row.to];
		if (xSpan[0] < xL - 1e-9 || xSpan[1] > xR + 1e-9 || zSpan[0] < z0 - 1e-9 || zSpan[1] > z1 + 1e-9) throw new Error(`Main-wall sill ${row.id} lies outside its actual joist support footprint`);
		return {
			...row,
			xSpan,
			zSpan
		};
	});
}
function bearingLinePolygon(line) {
	const { xSpan, zSpan } = line;
	return [
		[xSpan[0], zSpan[0]],
		[xSpan[1], zSpan[0]],
		[xSpan[1], zSpan[1]],
		[xSpan[0], zSpan[1]]
	];
}
function convexHullXZ(points) {
	const unique = /* @__PURE__ */ new Map();
	for (const point of points) {
		const key = JSON.stringify(point);
		if (!unique.has(key)) unique.set(key, point);
	}
	const sorted = [...unique.values()].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
	if (sorted.length < 3) return [];
	const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
	const lower = [];
	for (const p of sorted) {
		while (lower.length >= 2 && cross(lower.at(-2), lower.at(-1), p) <= 0) lower.pop();
		lower.push(p);
	}
	const upper = [];
	for (const p of sorted.slice().reverse()) {
		while (upper.length >= 2 && cross(upper.at(-2), upper.at(-1), p) <= 0) upper.pop();
		upper.push(p);
	}
	return lower.slice(0, -1).concat(upper.slice(0, -1));
}
function beamTopFacePolygon(a, b, widthM, heightM, upHint = null) {
	const start = new THREE.Vector3(...a), end = new THREE.Vector3(...b), delta = end.clone().sub(start), length = delta.length();
	if (!(length > 0) || ![widthM, heightM].every((value) => Number.isFinite(value) && value > 0)) return [];
	const direction = delta.multiplyScalar(1 / length), up = upHint ? new THREE.Vector3(...upHint) : Math.abs(direction.y) > .9 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(0, 1, 0);
	const depthAxis = new THREE.Vector3().crossVectors(direction, up).normalize(), heightAxis = new THREE.Vector3().crossVectors(depthAxis, direction).normalize();
	if (depthAxis.lengthSq() === 0 || heightAxis.lengthSq() === 0) return [];
	const axes = [
		direction,
		heightAxis,
		depthAxis
	], sizes = [
		length,
		heightM,
		widthM
	], verticalAxis = axes.findIndex((axis) => Math.abs(axis.y) > 1 - 1e-10);
	if (verticalAxis < 0) return [];
	const sign = Math.sign(axes[verticalAxis].y), center = start.clone().add(end).multiplyScalar(.5), other = axes.map((_, index) => index).filter((index) => index !== verticalAxis);
	const corners = [];
	for (const firstSign of [-1, 1]) for (const secondSign of [-1, 1]) {
		const point = center.clone().addScaledVector(axes[verticalAxis], sign * sizes[verticalAxis] / 2).addScaledVector(axes[other[0]], firstSign * sizes[other[0]] / 2).addScaledVector(axes[other[1]], secondSign * sizes[other[1]] / 2);
		corners.push([point.x, point.z]);
	}
	return convexHullXZ(corners);
}
function plannedJoistMemberTopPolygon(member, beamW, beamH, y) {
	if (!member || !["deckenbalken", "wechsel"].includes(member.kind) || !Array.isArray(member.a) || !Array.isArray(member.b)) return [];
	return beamTopFacePolygon([
		member.a[0],
		y,
		member.a[1]
	], [
		member.b[0],
		y,
		member.b[1]
	], beamW, beamH);
}
function actualMeshHorizontalTopPolygon(mesh) {
	if (!mesh?.isMesh || mesh.geometry?.type !== "BoxGeometry" || !mesh.geometry?.attributes?.position) return [];
	mesh.updateWorldMatrix(true, false, true);
	const geometry = mesh.geometry, position = geometry.attributes.position, index = geometry.index, world = [];
	for (let i = 0; i < position.count; i++) world.push(new THREE.Vector3().fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld));
	if (new Set(world.map((point) => JSON.stringify([
		point.x,
		point.y,
		point.z
	]))).size !== 8) return [];
	const topPoints = [], step = index?.count ?? position.count;
	for (let i = 0; i < step; i += 3) {
		const ids = [
			0,
			1,
			2
		].map((k) => index ? index.getX(i + k) : i + k), a = world[ids[0]], b = world[ids[1]], c = world[ids[2]];
		if (b.clone().sub(a).cross(c.clone().sub(a)).normalize().y < 1 - 1e-9 || Math.max(a.y, b.y, c.y) - Math.min(a.y, b.y, c.y) > 1e-9) continue;
		for (const point of [
			a,
			b,
			c
		]) topPoints.push([point.x, point.z]);
	}
	const polygon = convexHullXZ(topPoints);
	return polygon.length === 4 ? polygon : [];
}
function bearingContactMetrics(topPolygon, line, openings = []) {
	if (!Array.isArray(topPolygon) || topPolygon.length < 3) return [];
	let pieces = intersectConvex(topPolygon, bearingLinePolygon(line));
	if (pieces.length < 3) return [];
	let remaining = [pieces];
	for (const opening of openings.filter(Boolean)) {
		const cutter = [
			[opening.x0, opening.z0],
			[opening.x1, opening.z0],
			[opening.x1, opening.z1],
			[opening.x0, opening.z1]
		];
		remaining = remaining.flatMap((piece) => subtractConvex(piece, cutter)).filter((piece) => piece.length >= 3);
	}
	const tangentAxis = line.axis === "x" ? 0 : 1, normalAxis = 1 - tangentAxis, minimumSpanM = Math.max(.04, line.minimumBearingSpanM), metrics = [];
	for (const polygon of remaining) {
		const tangent = polygon.map((point) => point[tangentAxis]), normal = polygon.map((point) => point[normalAxis]), tangentM = Math.max(...tangent) - Math.min(...tangent), normalM = Math.max(...normal) - Math.min(...normal), areaM2 = Math.abs(polygon.reduce((sum, point, index) => {
			const next = polygon[(index + 1) % polygon.length];
			return sum + point[0] * next[1] - next[0] * point[1];
		}, 0)) / 2;
		if (tangentM + 1e-12 < minimumSpanM || normalM + 1e-12 < minimumSpanM || areaM2 < 8e-4 - 1e-12) continue;
		metrics.push({
			tangentM,
			normalM,
			areaM2,
			polygonXZ: polygon.map((point) => point.slice())
		});
	}
	return metrics;
}
function plannedMainWallBearingContacts(joistMembers, stichMembers, lines, beamW, beamH, y, openings) {
	const candidates = [];
	joistMembers.forEach((member, index) => {
		const polygon = plannedJoistMemberTopPolygon(member, beamW, beamH, y);
		if (polygon.length === 4) candidates.push({
			sourceType: "joist",
			sourceIndex: index,
			kind: member.kind,
			polygon
		});
	});
	stichMembers.forEach((member, index) => {
		const polygon = beamTopFacePolygon(member.a, member.b, beamW, beamH, member.upHint);
		if (polygon.length === 4) candidates.push({
			sourceType: "stich",
			sourceIndex: index,
			kind: member.kind,
			polygon
		});
	});
	return new Map(lines.map((line) => [line.id, candidates.flatMap((candidate) => bearingContactMetrics(candidate.polygon, line, openings).map((metrics) => ({
		...metrics,
		sourceType: candidate.sourceType,
		sourceIndex: candidate.sourceIndex,
		kind: candidate.kind
	})))]));
}
function slabWithHoles(kit, yBottom, w, d, th, mat, holes, data, sharedFloorYSourceFrame = null) {
	const hs = (holes || []).filter(Boolean);
	if (sharedFloorYSourceFrame !== null && data?.kind !== "dielen") throw new Error("Shared floor Y source frame is reserved for actual walking-board sources");
	if (!hs.length) {
		const floor = kit.box(0, yBottom + th / 2, 0, w, th, d, mat, data);
		if (sharedFloorYSourceFrame) applySharedFloorYSourceFrame(floor, yBottom, th, sharedFloorYSourceFrame, "centered-local-y");
		return;
	}
	const geo = slabGeometry(yBottom, w, d, th, hs);
	const floor = kit.add(new THREE.Mesh(geo, mat), data);
	if (sharedFloorYSourceFrame) applySharedFloorYSourceFrame(floor, yBottom, th, sharedFloorYSourceFrame, "world-y");
}
const SHARED_FLOOR_Y_MEMBER_KINDS = /* @__PURE__ */ new Set([
	"deckenbalken",
	"wechsel",
	"gratstichbalken",
	"stichbalken"
]);
const DIELEN_THICKNESS_M = .035;
function sharedFloorYSourceCorrectionBound(nominalBottomY, actualBottomY, thicknessM) {
	const maxAbsDatumY = Math.max(Math.abs(nominalBottomY), Math.abs(nominalBottomY + thicknessM), Math.abs(actualBottomY), Math.abs(actualBottomY + thicknessM));
	return 2 ** Math.max(-150, Math.floor(Math.log2(maxAbsDatumY)) - 24);
}
function bindSharedFloorYSourceFrame(members, { floorIdx, yTop, beamH, yTopOfBeams, thicknessM }) {
	if (!Array.isArray(members) || members.length === 0 || !Number.isInteger(floorIdx) || ![
		yTop,
		beamH,
		yTopOfBeams,
		thicknessM
	].every(Number.isFinite) || !(thicknessM > 0) || yTop + beamH !== yTopOfBeams) throw new Error("Shared floor Y datum needs the complete authored joist-layer source and exact yTop + beamH plane");
	const rows = [];
	for (const mesh of members) {
		const data = mesh?.userData ?? {};
		if (!mesh?.isMesh || !SHARED_FLOOR_Y_MEMBER_KINDS.has(data.kind) || data.floorIdx !== floorIdx || data.ceilingOf !== floorIdx) throw new Error("Shared floor Y datum has an unbound or unexpected joist member " + (mesh?.uuid ?? "missing mesh"));
		mesh.updateWorldMatrix(true, false);
		const bounds = new THREE.Box3().setFromObject(mesh, true);
		if (bounds.isEmpty() || !Number.isFinite(bounds.min.y) || !Number.isFinite(bounds.max.y) || !(bounds.max.y > bounds.min.y) || !Array.isArray(data.a) || !Array.isArray(data.b) || data.a.length !== 3 || data.b.length !== 3 || !data.a.every(Number.isFinite) || !data.b.every(Number.isFinite) || data.a[1] !== yTop + beamH / 2 || data.b[1] !== yTop + beamH / 2) throw new Error(`Shared floor Y datum does not match every complete actual joist member ${mesh.uuid} (${data.kind}; top=${bounds.max.y}; endpoints=${data.a?.[1] ?? "missing"}/${data.b?.[1] ?? "missing"}; expectedCenterY=${yTop + beamH / 2})`);
		rows.push({
			uuid: mesh.uuid,
			kind: data.kind,
			sourceTopY: bounds.max.y,
			sourceMatrixWorld: mesh.matrixWorld.toArray(),
			sourceEndpoints: {
				a: [...data.a],
				b: [...data.b]
			}
		});
	}
	const memberIds = rows.map((row) => row.uuid);
	const worldBottomY = rows[0].sourceTopY;
	if (new Set(memberIds).size !== memberIds.length || rows.some((row) => row.sourceTopY !== worldBottomY)) throw new Error("Shared floor Y datum actual joist roster does not share one exact emitted top plane");
	const maxWorldF32HalfUlpM = sharedFloorYSourceCorrectionBound(yTopOfBeams, worldBottomY, thicknessM);
	if (Math.abs(worldBottomY - yTopOfBeams) > maxWorldF32HalfUlpM) throw new Error("Shared floor Y actual receiver plane exceeds the existing world-coordinate Float32 source correction bound");
	const sourceFrame = {
		schema: "shared-floor-dielen-actual-top-datum-v2",
		authority: "the complete actual joist-layer roster has one exact emitted world-space top plane; authored yTop + beamH is retained separately as the nominal datum",
		floorIdx,
		yTop,
		beamH,
		nominalWorldBottomY: yTopOfBeams,
		worldBottomY,
		worldTopY: worldBottomY + Math.fround(thicknessM),
		thicknessM,
		maximumAllowedSourceReauthoringM: maxWorldF32HalfUlpM,
		sourceReauthoringBound: "half Float32 ULP at the greatest absolute world Y datum",
		sourceMemberCount: rows.length,
		sourceMemberIds: memberIds,
		sourceMembers: rows
	};
	assertSharedFloorYSourceRoster(sourceFrame, members);
	return sourceFrame;
}
function assertSharedFloorYSourceRoster(sourceFrame, members) {
	const rows = sourceFrame?.sourceMembers, ids = sourceFrame?.sourceMemberIds;
	if (sourceFrame?.schema !== "shared-floor-dielen-actual-top-datum-v2" || !Array.isArray(rows) || !Array.isArray(ids) || !Array.isArray(members) || rows.length === 0 || rows.length !== sourceFrame.sourceMemberCount || ids.length !== rows.length || members.length !== rows.length || new Set(ids).size !== ids.length || new Set(rows.map((row) => row.uuid)).size !== rows.length || ![
		sourceFrame.yTop,
		sourceFrame.beamH,
		sourceFrame.nominalWorldBottomY,
		sourceFrame.worldBottomY,
		sourceFrame.worldTopY,
		sourceFrame.thicknessM,
		sourceFrame.maximumAllowedSourceReauthoringM
	].every(Number.isFinite) || sourceFrame.nominalWorldBottomY !== sourceFrame.yTop + sourceFrame.beamH || sourceFrame.worldTopY !== sourceFrame.worldBottomY + Math.fround(sourceFrame.thicknessM) || !(sourceFrame.thicknessM > 0) || Math.abs(sourceFrame.worldBottomY - sourceFrame.nominalWorldBottomY) > sourceFrame.maximumAllowedSourceReauthoringM || !(sourceFrame.worldTopY > sourceFrame.worldBottomY) || sourceFrame.maximumAllowedSourceReauthoringM < 0 || rows.some((row, index) => row.uuid !== ids[index] || row.sourceTopY !== sourceFrame.worldBottomY || !Array.isArray(row.sourceMatrixWorld) || row.sourceMatrixWorld.length !== 16)) throw new Error("Shared floor Y datum does not bind a complete actual joist source roster");
	const exactSourceBound = sharedFloorYSourceCorrectionBound(sourceFrame.nominalWorldBottomY, sourceFrame.worldBottomY, sourceFrame.thicknessM);
	if (sourceFrame.maximumAllowedSourceReauthoringM !== exactSourceBound || Math.abs(sourceFrame.worldBottomY - sourceFrame.nominalWorldBottomY) > exactSourceBound) throw new Error("Shared floor Y datum changed or exceeded its exact Float32 source-reauthoring bound");
	const byId = /* @__PURE__ */ new Map();
	for (const mesh of members) {
		if (!mesh?.isMesh || byId.has(mesh.uuid)) throw new Error("Shared floor Y datum does not bind a complete actual joist source roster");
		byId.set(mesh.uuid, mesh);
	}
	if (ids.some((id) => !byId.has(id))) throw new Error("Shared floor Y datum does not bind a complete actual joist source roster");
	for (const row of rows) {
		const mesh = byId.get(row.uuid), data = mesh.userData ?? {};
		mesh.updateWorldMatrix(true, false);
		const bounds = new THREE.Box3().setFromObject(mesh, true), matrix = mesh.matrixWorld.toArray();
		if (!SHARED_FLOOR_Y_MEMBER_KINDS.has(data.kind) || data.kind !== row.kind || data.floorIdx !== sourceFrame.floorIdx || data.ceilingOf !== sourceFrame.floorIdx || bounds.isEmpty() || bounds.max.y !== sourceFrame.worldBottomY || data.a?.length !== 3 || data.b?.length !== 3 || data.a.some((value, index) => value !== row.sourceEndpoints.a[index]) || data.b.some((value, index) => value !== row.sourceEndpoints.b[index]) || matrix.some((value, index) => value !== row.sourceMatrixWorld[index])) throw new Error(`Shared floor Y datum receiver is missing, shifted, or changed: ${row.uuid}`);
	}
	return true;
}
function assertSharedFloorYSourceRetirementAllowed(sourceFrame, source, { successorKind = null } = {}) {
	if (!sourceFrame) return false;
	if (sourceFrame?.schema !== "shared-floor-dielen-actual-top-datum-v2" || !Array.isArray(sourceFrame.sourceMemberIds) || !source?.isMesh) throw new Error("Shared floor Y source retirement has no valid actual-datum owner receipt");
	if (!sourceFrame.sourceMemberIds.includes(source.uuid)) return false;
	throw new Error(`Shared floor Y actual-top datum cannot retire bound receiver ${source.uuid} (${source.userData?.kind ?? "unknown"}; floorIdx=${sourceFrame.floorIdx}) for ${successorKind ?? "an unbound successor"} without an explicit verified source-transfer and finite-contact receipt`);
}
function applySharedFloorYSourceFrame(mesh, yBottom, thickness, sourceFrame, sourceCoordinates) {
	if (!mesh?.isMesh || sourceFrame?.schema !== "shared-floor-dielen-actual-top-datum-v2" || sourceFrame.worldBottomY !== yBottom || sourceFrame.thicknessM !== thickness || sourceFrame.floorIdx !== mesh.userData?.floorIdx || mesh.userData?.ceilingOf !== sourceFrame.floorIdx || !["world-y", "centered-local-y"].includes(sourceCoordinates)) throw new Error("Dielen Y source-frame variant has no exact matching shared joist datum");
	if (mesh.matrixAutoUpdate !== true || !mesh.geometry?.attributes?.position || mesh.geometry.index && mesh.geometry.index.count % 3 !== 0) throw new Error("Shared floor Y source-frame input is not a complete ordinary source mesh");
	const parentWorld = mesh.parent?.matrixWorld ?? new THREE.Matrix4(), identity = new THREE.Matrix4();
	mesh.parent?.updateWorldMatrix(true, false);
	if (parentWorld.elements.some((value, index) => value !== identity.elements[index]) || mesh.position.x !== 0 || mesh.position.z !== 0 || mesh.quaternion.x !== 0 || mesh.quaternion.y !== 0 || mesh.quaternion.z !== 0 || mesh.quaternion.w !== 1 || mesh.scale.x !== 1 || mesh.scale.y !== 1 || mesh.scale.z !== 1) throw new Error("Shared floor Y source frame requires the authored identity X/Z and positive world pose");
	mesh.updateWorldMatrix(true, false);
	const before = new THREE.Box3().setFromObject(mesh, true), geometry = mesh.geometry.clone(), position = geometry.getAttribute("position");
	if (!position || !(position.array instanceof Float32Array) || position.itemSize !== 3 || position.normalized || position.isInterleavedBufferAttribute || (geometry.index?.count ?? position.count) % 3 !== 0 || geometry.drawRange.start !== 0 || Number.isFinite(geometry.drawRange.count) && geometry.drawRange.count < (geometry.index?.count ?? position.count)) throw new Error("Shared floor Y source frame requires complete original Float32 triangles");
	const sourceBottom = sourceCoordinates === "world-y" ? Math.fround(yBottom) : Math.fround(-thickness / 2), sourceTop = sourceCoordinates === "world-y" ? Math.fround(yBottom + thickness) : Math.fround(thickness / 2), localBottom = 0, localTop = Math.fround(thickness);
	if (![
		sourceBottom,
		sourceTop,
		localTop
	].every(Number.isFinite) || sourceBottom === sourceTop || localTop === localBottom) throw new Error("Shared floor Y source frame cannot represent two positive separated source planes");
	for (let i = 1; i < position.array.length; i += 3) {
		const value = position.array[i];
		if (value === sourceBottom) position.array[i] = localBottom;
		else if (value === sourceTop) position.array[i] = localTop;
		else throw new Error("Shared floor Y source frame found a vertex outside its two authored slab planes");
	}
	position.needsUpdate = true;
	geometry.computeBoundingBox();
	geometry.computeBoundingSphere();
	mesh.geometry = geometry;
	mesh.position.y = yBottom;
	mesh.updateMatrix();
	mesh.matrixWorldNeedsUpdate = true;
	mesh.updateWorldMatrix(true, false);
	const after = new THREE.Box3().setFromObject(mesh, true), expectedTop = yBottom + localTop;
	if (after.min.y !== yBottom || after.max.y !== expectedTop || after.min.x !== before.min.x || after.max.x !== before.max.x || after.min.z !== before.min.z || after.max.z !== before.max.z) throw new Error("Shared floor Y source frame did not preserve the exact Y datum and original X/Z footprint");
	const correction = Math.max(Math.abs(after.min.y - before.min.y), Math.abs(after.max.y - before.max.y));
	if (!Number.isFinite(sourceFrame.maximumAllowedSourceReauthoringM) || sourceFrame.maximumAllowedSourceReauthoringM < 0 || correction > sourceFrame.maximumAllowedSourceReauthoringM) throw new Error("Shared floor Y source correction exceeds its bound from world-coordinate Float32 quantization");
	mesh.userData.sharedFloorYSourceFrame = {
		...structuredClone(sourceFrame),
		sourceCoordinates,
		localYLayers: [localBottom, localTop],
		legacyWorldY: [before.min.y, before.max.y],
		reauthoredWorldY: [after.min.y, after.max.y],
		maximumLegacyWorldVertexCorrectionM: correction,
		xzFootprintUnchanged: true,
		uvBytesUnchanged: true,
		indexBytesUnchanged: true,
		materialReferenceUnchanged: true,
		wholeAssemblyApproved: false
	};
	return mesh;
}
function planOverhangSoffitBoundaries({ raehms, joists, perimeterFills = [], outerBounds, thicknessM = .025 } = {}) {
	if (!Array.isArray(raehms) || !Array.isArray(joists) || !joists.length || !Array.isArray(perimeterFills) || !Number.isFinite(thicknessM) || thicknessM <= 0 || !outerBounds || !Object.values(outerBounds).every(Number.isFinite)) throw Error("Soffit source plan needs actual wall heads, joists and the shared finite floor outline");
	const points = (mesh) => {
		mesh.updateWorldMatrix(true, false, true);
		const p = mesh.geometry?.attributes?.position;
		if (!mesh.isMesh || !p || p.itemSize !== 3) throw Error("Soffit source has no actual mesh positions");
		return Array.from({ length: p.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(p, i).applyMatrix4(mesh.matrixWorld));
	};
	const faces = {};
	for (const wallId of [
		"front",
		"back",
		"left",
		"right"
	]) {
		const sources = raehms.filter((mesh) => mesh.userData.wallId === wallId);
		if (sources.length !== 1) throw Error("Soffit source needs one actual facade Rähm per side: " + wallId);
		const mesh = sources[0], vertices = points(mesh), levels = [
			"x",
			"y",
			"z"
		].map((axis) => [...new Set(vertices.map((p) => p[axis]))].sort((a, b) => a - b));
		if (levels.some((row) => row.length !== 2) || new Set(vertices.map((p) => p.toArray().join(","))).size !== 8) throw Error("Soffit inner boundary requires the actual cardinal eight-corner wall-head source: " + wallId);
		const axis = ["front", "back"].includes(wallId) ? 2 : 0, positive = ["front", "right"].includes(wallId), coordinate = levels[axis][positive ? 1 : 0];
		faces[wallId] = {
			sourceUuid: mesh.uuid,
			geometryUuid: mesh.geometry.uuid,
			axis,
			coordinate,
			faceVertices: vertices.filter((p) => p.getComponent(axis) === coordinate).map((p) => p.toArray())
		};
	}
	const lowerFaces = (sources, role) => sources.map((mesh) => {
		const vertices = points(mesh), ys = [...new Set(vertices.map((p) => p.y))].sort((a, b) => a - b);
		if (ys.length !== 2) throw Error(`Soffit ${role} source must have two actual horizontal cap planes`);
		const index = mesh.geometry.index, count = index?.count ?? vertices.length;
		let capArea = 0;
		for (let offset = 0; offset < count; offset += 3) {
			const corners = [
				0,
				1,
				2
			].map((i) => vertices[index ? index.getX(offset + i) : offset + i]);
			if (corners.every((point) => point.y === ys[0])) {
				const triangle = new THREE.Triangle(...corners);
				if (triangle.getNormal(new THREE.Vector3()).y < -.999999) capArea += triangle.getArea();
			}
		}
		if (!(capArea > 0)) throw Error(`Soffit ${role} source has no actual downward-facing lower cap`);
		return {
			sourceUuid: mesh.uuid,
			geometryUuid: mesh.geometry.uuid,
			y: ys[0],
			capAreaM2: capArea
		};
	});
	const bottoms = lowerFaces(joists, "joist"), joistBottomY = Math.min(...bottoms.map((row) => row.y));
	if (Math.max(...bottoms.map((row) => row.y)) - joistBottomY > 1e-9) throw Error("Soffit sources do not share a horizontal joist underside");
	const fillBottoms = lowerFaces(perimeterFills, "perimeter fill");
	const sourceTransportBoundM = 2 ** -23 * Math.max(1, Math.abs(joistBottomY));
	if (fillBottoms.some((row) => Math.abs(row.y - joistBottomY) > sourceTransportBoundM)) throw Error("Soffit perimeter fill has moved away from its common joist underside");
	const topY = Math.min(joistBottomY, ...fillBottoms.map((row) => row.y));
	const { x0, x1, z0, z1 } = outerBounds, inner = {
		x0: Math.max(x0, faces.left.coordinate),
		x1: Math.min(x1, faces.right.coordinate),
		z0: Math.max(z0, faces.back.coordinate),
		z1: Math.min(z1, faces.front.coordinate)
	};
	if (!(x1 > x0 && z1 > z0 && inner.x1 > inner.x0 && inner.z1 > inner.z0)) throw Error("Actual facade wall-head faces do not fit the common soffit outline");
	return {
		schema: "actual-wall-head-overhang-soffit-source-v1",
		domains: [
			{
				wallId: "front",
				x0,
				x1,
				z0: inner.z1,
				z1
			},
			{
				wallId: "back",
				x0,
				x1,
				z0,
				z1: inner.z0
			},
			{
				wallId: "left",
				x0,
				x1: inner.x0,
				z0: inner.z0,
				z1: inner.z1
			},
			{
				wallId: "right",
				x0: inner.x1,
				x1,
				z0: inner.z0,
				z1: inner.z1
			}
		].filter((row) => row.x1 > row.x0 && row.z1 > row.z0),
		topY,
		bottomY: topY - thicknessM,
		thicknessM,
		outerBounds: { ...outerBounds },
		innerBounds: inner,
		wallFaces: faces,
		joistBottomFaces: bottoms,
		perimeterFillBottomFaces: fillBottoms,
		cornerOwnership: "front and back own the full corner rectangles; side strips end at their inner edges",
		capacityApproved: false
	};
}
function emitOverhangSoffit(kit, domain, sourcePlan, material, floorIdx) {
	const exactAxis = (min, max) => {
		const size = max - min;
		if (min + size === max) return {
			origin: min,
			size,
			lower: 0,
			upper: 1
		};
		if (max - size === min) return {
			origin: max,
			size,
			lower: -1,
			upper: 0
		};
		throw Error("Soffit source cannot represent both shared cardinal edges exactly");
	};
	const x = exactAxis(domain.x0, domain.x1), z = exactAxis(domain.z0, domain.z1);
	const soffit = kit.box(x.origin, sourcePlan.topY, z.origin, x.size, sourcePlan.thicknessM, z.size, material, {
		kind: "einschub",
		label: "Untersicht",
		floorIdx,
		ceilingOf: floorIdx,
		wallId: domain.wallId,
		noPick: true,
		soffitSourcePlan: sourcePlan
	});
	soffit.geometry = soffit.geometry.clone();
	const corners = soffit.geometry.attributes.position;
	for (let i = 0; i < corners.count; i++) corners.setXYZ(i, corners.getX(i) < 0 ? x.lower : x.upper, corners.getY(i) < 0 ? -1 : 0, corners.getZ(i) < 0 ? z.lower : z.upper);
	corners.needsUpdate = true;
	soffit.geometry.computeBoundingBox();
	soffit.geometry.computeBoundingSphere();
	soffit.scale.set(x.size, sourcePlan.thicknessM, z.size);
	soffit.updateWorldMatrix(true, false);
	return soffit;
}
function buildJoistLayer(o) {
	const memberStart = o.kit.group.children.length;
	const { kit, mats, timber: t, yTop, floorIdx } = o;
	const beamH = joistHeight(t, o.joistGap);
	const beamW = floorJoistWidth(t);
	const y = yTop + beamH / 2;
	const W = o.widthBot, D = o.depthBot;
	const oh = o.overhang;
	const xL = -W / 2 - oh.left, xR = W / 2 + oh.right;
	const mainWallBearingLines = normalizeMainWallBearingLines(o.mainWallBearingLines, floorIdx, xL, xR, -D / 2 - oh.back, D / 2 + oh.front);
	const nJoist = Math.max(o.depthBays, Math.ceil(D / .9));
	const zs = [];
	for (let i = 0; i <= nJoist; i++) zs.push(-D / 2 + i * D / nJoist);
	const stichLen = 1.15;
	const hasFront = oh.front > .001, hasBack = oh.back > .001;
	const beams = [];
	for (let i = 0; i < zs.length; i++) {
		let z = zs[i];
		const isFirst = i === 0;
		if (i === zs.length - 1 && hasFront) z = D / 2 - stichLen;
		if (isFirst && hasBack) z = -D / 2 + stichLen;
		beams.push(z);
	}
	const stichXs = [];
	for (let i = 0; i <= o.cols; i++) stichXs.push(-W / 2 + cellX(i, o.cols, W, o.asym));
	const addedStichXs = {
		front: [],
		back: []
	};
	const planStichMembers = (currentOpeningPlan) => {
		const rows = [], issues = [];
		const addSide = (zWall, dir) => {
			const side = dir > 0 ? "front" : "back", zOut = zWall + dir * oh[side], zIn = zWall - dir * stichLen;
			const positions = [...stichXs, ...addedStichXs[side]];
			for (let i = 0; i < positions.length; i++) {
				const x = positions[i];
				if ((i === 0 || i === stichXs.length - 1) && (oh.left > .001 || oh.right > .001)) {
					const sx = i === 0 ? -1 : 1, xOut = x + sx * (i === 0 ? oh.left : oh.right);
					rows.push({
						kind: "gratstichbalken",
						a: [
							x - sx * stichLen * .7,
							y,
							zIn + dir * .3
						],
						b: [
							xOut,
							y,
							zOut
						],
						upHint: null
					});
					continue;
				}
				let anchor = zIn;
				for (const hole of currentOpeningPlan.openings) {
					if (x + beamW / 2 <= hole.x0 || x - beamW / 2 >= hole.x1) continue;
					if (Math.max(anchor, zOut) <= hole.z0 || Math.min(anchor, zOut) >= hole.z1) continue;
					const candidates = currentOpeningPlan.axes.filter((z) => dir > 0 ? z - beamW / 2 >= hole.z1 && z <= zWall : z + beamW / 2 <= hole.z0 && z >= zWall);
					if (candidates.length) anchor = dir > 0 ? Math.min(...candidates) : Math.max(...candidates);
					else issues.push({
						kind: "cantilever-opening-conflict",
						floorIdx,
						x,
						opening: hole
					});
				}
				rows.push({
					kind: "stichbalken",
					a: [
						x,
						y,
						anchor
					],
					b: [
						x,
						y,
						zOut
					],
					upHint: null
				});
			}
		};
		if (hasFront) addSide(D / 2, 1);
		if (hasBack) addSide(-D / 2, -1);
		return {
			rows,
			issues
		};
	};
	const addedMainWallBearingStations = [];
	const openings = [o.stairHole, o.chimneyHole];
	let openingPlan = planJoistOpenings(beams, openings, beamW, xL, xR, [-D / 2, D / 2]);
	let stichPlan = planStichMembers(openingPlan);
	let plannedMainWallContacts = plannedMainWallBearingContacts(openingPlan.members, stichPlan.rows, mainWallBearingLines, beamW, beamH, y, openingPlan.openings);
	for (const line of mainWallBearingLines) {
		if (plannedMainWallContacts.get(line.id)?.length) continue;
		const station = line.axis === "x" ? line.at : (line.from + line.to) / 2;
		if (line.axis === "z" && Math.abs(station) > D / 2 && Number.isFinite(station)) {
			const side = station > 0 ? "front" : "back";
			if (station > 0 ? hasFront : hasBack) {
				const exclusion = stichPlan.rows.filter((row) => Math.sign(row.b[2]) === Math.sign(station)).map((row) => [Math.min(row.a[0], row.b[0]) - beamW, Math.max(row.a[0], row.b[0]) + beamW]);
				const fit = 25e-5;
				const candidates = [line.at, ...exclusion.flatMap(([lo, hi]) => [lo - fit, hi + fit])].sort((a, b) => Math.abs(a - line.at) - Math.abs(b - line.at));
				for (const x of candidates) {
					const lo = x - beamW / 2, hi = x + beamW / 2;
					if (lo < xL || hi > xR || Math.min(hi, line.xSpan[1]) - Math.max(lo, line.xSpan[0]) < line.minimumBearingSpanM || exclusion.some(([a, b]) => x > a + 1e-9 && x < b - 1e-9)) continue;
					addedStichXs[side].push(x);
					const trial = planStichMembers(openingPlan);
					const contacts = plannedMainWallBearingContacts(openingPlan.members, trial.rows, mainWallBearingLines, beamW, beamH, y, openingPlan.openings);
					if (!trial.issues.some((issue) => issue.x === x) && contacts.get(line.id)?.some((c) => c.sourceType === "stich" && trial.rows[c.sourceIndex].a[0] === x)) {
						stichPlan = trial;
						plannedMainWallContacts = contacts;
						addedMainWallBearingStations.push({
							lineId: line.id,
							stationM: x,
							sourceAxis: line.axis,
							kind: "stichbalken",
							side
						});
						break;
					}
					addedStichXs[side].pop();
				}
				if (plannedMainWallContacts.get(line.id)?.length) continue;
			}
		}
		if (!Number.isFinite(station) || station < -D / 2 - 1e-9 || station > D / 2 + 1e-9) throw new Error(`Required main-wall bearing ${line.id} has no joist station inside the actual floor depth`);
		if (openingPlan.axes.some((value) => Math.abs(value - station) <= 1e-12)) throw new Error(`Required main-wall bearing ${line.id} falls inside an actual floor opening and has no finite joist contact`);
		const overlappingStation = openingPlan.axes.find((value) => Math.abs(value - station) < beamW - 1e-9);
		if (overlappingStation !== void 0) throw new Error(`Required main-wall bearing ${line.id} needs a joist at ${station}, but that would overlap the existing joist at ${overlappingStation}`);
		beams.push(station);
		addedMainWallBearingStations.push({
			lineId: line.id,
			stationM: station,
			sourceAxis: line.axis
		});
		beams.sort((a, b) => a - b);
		openingPlan = planJoistOpenings(beams, openings, beamW, xL, xR, [-D / 2, D / 2]);
		stichPlan = planStichMembers(openingPlan);
		plannedMainWallContacts = plannedMainWallBearingContacts(openingPlan.members, stichPlan.rows, mainWallBearingLines, beamW, beamH, y, openingPlan.openings);
		if (!plannedMainWallContacts.get(line.id)?.length) throw new Error(`Actual stair/chimney framing leaves main-wall sill ${line.id} without a 40 mm by 40 mm joist bearing patch`);
	}
	for (const line of mainWallBearingLines) if (!plannedMainWallContacts.get(line.id)?.length) throw new Error(`The complete main-wall source plan has no finite 40 mm by 40 mm joist/stich bearing patch for ${line.id}`);
	const copyOpeningRect = (rect) => ({
		x0: rect.x0,
		x1: rect.x1,
		z0: rect.z0,
		z1: rect.z1
	}), sourceReservations = [];
	if (o.stairHole) sourceReservations.push({
		role: "stair",
		rect: copyOpeningRect(o.stairHole)
	});
	if (o.chimneyHole) sourceReservations.push({
		role: "chimney",
		rect: copyOpeningRect(o.chimneyHole)
	});
	const openingMemberSourceUuids = [];
	(kit.group.userData.mainFloorOpeningPlans ??= []).push({
		schema: "actual-main-floor-opening-plan-v1",
		floorIdx,
		ceilingOf: floorIdx,
		beamWidthM: beamW,
		sourceReservations,
		openings: openingPlan.openings.map(copyOpeningRect),
		openingMemberSourceUuids
	});
	beams.splice(0, beams.length, ...openingPlan.axes);
	kit.group.userData.constructionIssues ??= [];
	kit.group.userData.constructionIssues.push(...openingPlan.issues.map((issue) => ({
		...issue,
		floorIdx
	})));
	kit.group.userData.constructionIssues.push(...stichPlan.issues.map((issue) => ({ ...issue })));
	const emittedOpeningMembers = [];
	for (let memberIndex = 0; memberIndex < openingPlan.members.length; memberIndex++) {
		const member = openingPlan.members[memberIndex];
		const mainWallBearingLineIds = mainWallBearingLines.filter((line) => plannedMainWallContacts.get(line.id)?.some((contact) => contact.sourceType === "joist" && contact.sourceIndex === memberIndex)).map((line) => line.id);
		const source = kit.beam([
			member.a[0],
			y,
			member.a[1]
		], [
			member.b[0],
			y,
			member.b[1]
		], beamW, beamH, o.mats.timber, {
			kind: member.kind,
			label: member.label,
			floorIdx,
			ceilingOf: floorIdx,
			joist: true,
			...mainWallBearingLineIds.length ? { mainWallBearingLineIds } : {}
		});
		if (source?.isMesh) {
			if (o.actualSoffitBoundary && o.stairHole && member.kind === "wechsel" && member.a[0] === member.b[0] && !source.userData.exactCardinalBeamSource) {
				const direction = Math.sign(member.b[1] - member.a[1]);
				source.matrix.makeBasis(new THREE.Vector3(0, 0, direction), new THREE.Vector3(0, 1, 0), new THREE.Vector3(-direction, 0, 0));
				source.matrix.scale(source.scale).setPosition(source.position);
				source.matrixAutoUpdate = false;
				source.matrixWorldNeedsUpdate = true;
			}
			openingMemberSourceUuids.push(source.uuid);
			emittedOpeningMembers.push({
				mesh: source,
				member
			});
		}
	}
	const emittedStichMembers = [];
	for (let stichIndex = 0; stichIndex < stichPlan.rows.length; stichIndex++) {
		const member = stichPlan.rows[stichIndex], mainWallBearingLineIds = mainWallBearingLines.filter((line) => plannedMainWallContacts.get(line.id)?.some((contact) => contact.sourceType === "stich" && contact.sourceIndex === stichIndex)).map((line) => line.id), data = {
			kind: member.kind,
			floorIdx,
			ceilingOf: floorIdx,
			...mainWallBearingLineIds.length ? { mainWallBearingLineIds } : {}
		};
		const source = kit.beam(member.a, member.b, beamW, beamH, o.mats.timber, data, member.upHint);
		if (source?.isMesh) emittedStichMembers.push({
			mesh: source,
			member
		});
	}
	if (mainWallBearingLines.length) {
		const emittedSupportMembers = [...emittedOpeningMembers.map((row) => ({
			mesh: row.mesh,
			sourceType: "joist"
		})), ...emittedStichMembers.map((row) => ({
			mesh: row.mesh,
			sourceType: "stich"
		}))], sourceRows = mainWallBearingLines.map((line) => {
			const contacts = emittedSupportMembers.flatMap(({ mesh, sourceType }) => bearingContactMetrics(actualMeshHorizontalTopPolygon(mesh), line, openingPlan.openings).map((contact) => ({
				sourceUuid: mesh.uuid,
				geometryUuid: mesh.geometry.uuid,
				kind: mesh.userData.kind,
				sourceType,
				...contact
			})));
			if (!contacts.length) throw new Error(`Actual emitted joist/stich top-face polygons do not retain a finite 40 mm by 40 mm bearing for main-wall sill ${line.id}`);
			const { xSpan, zSpan, ...sourceLine } = line;
			return {
				...sourceLine,
				actualJoistContacts: contacts,
				maximumActualBearingAreaM2: Math.max(...contacts.map((row) => row.areaM2)),
				minimumTangentBearingM: Math.min(...contacts.map((row) => row.tangentM)),
				minimumNormalBearingM: Math.min(...contacts.map((row) => row.normalM))
			};
		});
		(kit.group.userData.mainWallJoistBearingPlans ??= []).push({
			schema: "actual-main-wall-joist-bearing-source-v1",
			floorIdx,
			sourceLines: sourceRows,
			addedLoadlineStations: addedMainWallBearingStations,
			plannedOpenings: openingPlan.openings.map((rect) => ({ ...rect })),
			openingIssues: openingPlan.issues.map((issue) => ({ ...issue })),
			minimumBearingPatchM: .04,
			minimumBearingAreaM2: 8e-4,
			allActualSillLinesHaveFiniteJoistBearing: true,
			openingReservationsRetained: true,
			wholeAssemblyApproved: false,
			capacityApproved: false
		});
	}
	const ceilingMembers = kit.group.children.slice(memberStart).filter((m) => m.isMesh);
	const sharedFloorXZFrame = o.sharedXZSourceFrame === true ? deriveSharedXZSourceFrame(ceilingMembers, floorIdx) : null;
	const perimeterFillStart = kit.group.children.length;
	buildPerimeterFill(kit, {
		x0: xL,
		x1: xR,
		z0: -D / 2 - oh.back,
		z1: D / 2 + oh.front,
		depth: t * .82,
		y: yTop,
		height: beamH,
		members: kit.group.children.slice(memberStart),
		beamWidth: beamW,
		material: o.mats.timberDark,
		floorIdx,
		...sharedFloorXZFrame ? { sharedXZSourceFrame: sharedFloorXZFrame } : {}
	});
	const yTopOfBeams = yTop + beamH;
	const sharedFloorYSourceFrame = o.sharedXZSourceFrame === true && o.boards ? bindSharedFloorYSourceFrame(ceilingMembers, {
		floorIdx,
		yTop,
		beamH,
		yTopOfBeams,
		thicknessM: DIELEN_THICKNESS_M
	}) : null;
	const dielenBottomY = sharedFloorYSourceFrame?.worldBottomY ?? yTopOfBeams;
	if (W > 5 && o.storeyY0 !== void 0) {
		const uzH = beamH * 1.15, uzW = t * 1.25;
		const uzY = yTop - uzH / 2 + .01;
		const xs = longitudinalGirderAxes(W);
		const nB = Math.max(1, Math.ceil(D / 3.5));
		for (const ux of xs) {
			kit.beam([
				ux,
				uzY,
				-D / 2 + .02
			], [
				ux,
				uzY,
				D / 2 - .02
			], uzW, uzH, o.mats.timber, {
				kind: "unterzug",
				floorIdx,
				ceilingOf: floorIdx
			});
			for (let k = 0; k <= nB; k++) {
				const z = -D / 2 + k * D / nB;
				const zc = Math.max(-D / 2 + uzW, Math.min(D / 2 - uzW, z));
				if (o.bundWall) continue;
				if (o.stairHole && ux > o.stairHole.x0 - .3 && ux < o.stairHole.x1 + .3 && zc > o.stairHole.z0 - .3 && zc < o.stairHole.z1 + .3) continue;
				kit.beam([
					ux,
					o.storeyY0 + .02,
					zc
				], [
					ux,
					uzY - uzH / 2,
					zc
				], t * 1.05, t * 1.05, o.mats.timber, {
					kind: "innenstaender",
					floorIdx
				});
				for (const dz of [-1, 1]) {
					const zb = zc + dz * Math.min(.55, D / nB * .4);
					if (Math.abs(zb) > D / 2 - .1) continue;
					kit.beam([
						ux,
						uzY - uzH / 2 - .5,
						zc
					], [
						ux,
						uzY - uzH * .2,
						zb
					], t * .55, t * .7, o.mats.timber, {
						kind: "kopfband",
						floorIdx,
						noPick: true
					}, [
						1,
						0,
						0
					]);
				}
			}
		}
	}
	const wTop = o.widthTop ?? W + oh.left + oh.right;
	const dTop = o.depthTop ?? D + oh.front + oh.back;
	const jg = Math.max(o.joistGap || 0, beamH);
	if (jg > beamH + .015) {
		const sh = jg - beamH + .01;
		const ys = yTop + beamH + sh / 2 - .005;
		const sw = t * 1.05;
		const inset = .012;
		kit.box(0, ys, dTop / 2 - sw / 2 - inset, wTop - inset * 2, sh, sw, o.mats.timberDark, {
			kind: "saumschwelle",
			label: "Saumschwelle",
			floorIdx,
			ceilingOf: floorIdx,
			wallId: "front"
		});
		kit.box(0, ys, -dTop / 2 + sw / 2 + inset, wTop - inset * 2, sh, sw, o.mats.timberDark, {
			kind: "saumschwelle",
			label: "Saumschwelle",
			floorIdx,
			ceilingOf: floorIdx,
			wallId: "back"
		});
		kit.box(-wTop / 2 + sw / 2 + inset, ys, 0, sw, sh, dTop - sw * 2 - inset * 2, o.mats.timberDark, {
			kind: "saumschwelle",
			label: "Saumschwelle",
			floorIdx,
			ceilingOf: floorIdx,
			wallId: "left"
		});
		kit.box(wTop / 2 - sw / 2 - inset, ys, 0, sw, sh, dTop - sw * 2 - inset * 2, o.mats.timberDark, {
			kind: "saumschwelle",
			label: "Saumschwelle",
			floorIdx,
			ceilingOf: floorIdx,
			wallId: "right"
		});
	}
	if (!o.boards) slabWithHoles(kit, yTopOfBeams + .016, wTop - t * 2.2, dTop - t * 2.2, .03, o.mats.timberDark, openingPlan.openings, {
		kind: "einschub",
		label: "Einschubboden",
		floorIdx,
		ceilingOf: floorIdx,
		noPick: true,
		noShadow: true
	});
	if (o.soffit) {
		const themat = o.mats.timberDark;
		const th = .025;
		if (o.actualSoffitBoundary === true && Object.values(oh).some((value) => value > .001)) {
			const raehms = [];
			kit.group.traverse((mesh) => {
				const d = mesh.userData;
				if (mesh.isMesh && d?.kind === "raehm" && d.floorIdx === floorIdx && d.ceilingOf === void 0 && !d.inner && !d.turret && !d.turretInterior && [
					"front",
					"back",
					"left",
					"right"
				].includes(d.wallId)) raehms.push(mesh);
			});
			const sourcePlan = planOverhangSoffitBoundaries({
				raehms,
				joists: ceilingMembers,
				perimeterFills: kit.group.children.slice(perimeterFillStart).filter((mesh) => mesh.isMesh && mesh.userData.perimeterFillSourcePlanes?.floorIdx === floorIdx),
				outerBounds: {
					x0: xL,
					x1: xR,
					z0: -D / 2 - oh.back,
					z1: D / 2 + oh.front
				},
				thicknessM: th
			});
			for (const domain of sourcePlan.domains) emitOverhangSoffit(kit, domain, sourcePlan, themat, floorIdx);
		} else {
			const yS = yTop - th / 2 - .001;
			if (oh.front > .001) kit.box(0, yS, D / 2 + oh.front / 2, W + oh.left + oh.right, th, oh.front + .02, themat, {
				kind: "einschub",
				label: "Untersicht",
				floorIdx,
				ceilingOf: floorIdx,
				noPick: true
			});
			if (oh.back > .001) kit.box(0, yS, -D / 2 - oh.back / 2, W + oh.left + oh.right, th, oh.back + .02, themat, {
				kind: "einschub",
				label: "Untersicht",
				floorIdx,
				ceilingOf: floorIdx,
				noPick: true
			});
			if (oh.left > .001) kit.box(-W / 2 - oh.left / 2, yS, 0, oh.left + .02, th, D, themat, {
				kind: "einschub",
				label: "Untersicht",
				floorIdx,
				ceilingOf: floorIdx,
				noPick: true
			});
			if (oh.right > .001) kit.box(W / 2 + oh.right / 2, yS, 0, oh.right + .02, th, D, themat, {
				kind: "einschub",
				label: "Untersicht",
				floorIdx,
				ceilingOf: floorIdx,
				noPick: true
			});
		}
	}
	if (o.boards) {
		const bW = (o.widthTop ?? W + oh.left + oh.right) - t;
		const bD = (o.depthTop ?? D + oh.front + oh.back) - t;
		const th = DIELEN_THICKNESS_M;
		const holes = openingPlan.openings;
		if (holes.length) slabWithHoles(kit, dielenBottomY, bW, bD, th, o.mats.planks, holes, {
			kind: "dielen",
			floorIdx,
			ceilingOf: floorIdx
		}, sharedFloorYSourceFrame);
		else {
			const floor = kit.box(0, dielenBottomY + th / 2, 0, bW, th, bD, o.mats.planks, {
				kind: "dielen",
				floorIdx,
				ceilingOf: floorIdx
			});
			if (sharedFloorYSourceFrame) applySharedFloorYSourceFrame(floor, dielenBottomY, th, sharedFloorYSourceFrame, "centered-local-y");
		}
	}
	if (o.ceiling && o.ceiling !== "offen") {
		const mat = o.ceiling === "lehmwickel" ? o.mats.plasterInner : o.mats.planks;
		buildCeilingInfill(kit, {
			bottom: yTop + beamH * .66,
			width: W - .02,
			depth: D - .02,
			thickness: .03,
			members: ceilingMembers,
			holes: openingPlan.openings,
			material: mat,
			timberMaterial: o.mats.timber,
			floorIdx,
			...sharedFloorXZFrame ? { sharedXZSourceFrame: sharedFloorXZFrame } : {}
		});
	}
	return {
		yTopOfBeams,
		beamH,
		walkingY: sharedFloorYSourceFrame?.worldTopY ?? yTopOfBeams + floorCoverHeight(o.boards),
		...sharedFloorYSourceFrame ? { sharedFloorYSourceFrame } : {}
	};
}
function planOverhangKnaggeHeaderClearance({ post, headers, girders = [], nominalFoot, head, widthM, heightM } = {}) {
	if (!post?.isMesh || !Array.isArray(headers) || !Array.isArray(nominalFoot) || !Array.isArray(head) || ![
		...nominalFoot,
		...head,
		widthM,
		heightM
	].every(Number.isFinite) || !(widthM > 0 && heightM > 0)) throw Error("Knaggenzonen brauchen den echten Rohpfosten, Sturzquellen und endliche Querschnitte.");
	post.updateWorldMatrix(true, false, true);
	const position = post.geometry.attributes.position, localPoints = Array.from({ length: position.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(position, i)), unique = new Set(localPoints.map((p) => p.toArray().join(","))), bounds = new THREE.Box3().setFromPoints(localPoints);
	if (unique.size !== 8 || [...unique].some((key) => key.split(",").some((v, i) => Number(v) !== bounds.min.getComponent(i) && Number(v) !== bounds.max.getComponent(i)))) throw Error("Knaggenzonen müssen vor dem Pfostenabbund auf dessen tatsächlichem Rohquerschnitt entstehen.");
	const a = new THREE.Vector3(...nominalFoot), b = new THREE.Vector3(...head), nominalLengthM = a.distanceTo(b), dir = b.clone().sub(a).normalize(), upHint = Math.abs(dir.y) > .9 ? [
		0,
		0,
		1
	] : [
		0,
		1,
		0
	], up = new THREE.Vector3(...upHint), basisAt = (y) => {
		const foot = a.clone().setY(y), delta = b.clone().sub(foot), length = delta.length(), x = delta.divideScalar(length), z = new THREE.Vector3().crossVectors(x, up).normalize(), v = new THREE.Vector3().crossVectors(z, x).normalize();
		if (!(length > 0) || z.lengthSq() === 0) throw Error("Die Knaggen-Stirnfläche hat keinen endlichen Querschnitt.");
		return {
			matrix: new THREE.Matrix4().makeBasis(x, v, z).scale(new THREE.Vector3(length, heightM, widthM)).setPosition(foot.clone().add(b).multiplyScalar(.5)),
			length,
			lowestFootY: y - (Math.abs(v.y) * heightM + Math.abs(z.y) * widthM) / 2
		};
	}, nominal = basisAt(a.y), clip = (polygon, inverse, lo, hi) => {
		let result = polygon.map((p) => p.clone().applyMatrix4(inverse));
		for (let axis = 0; axis < 3; axis++) for (const sign of [1, -1]) {
			const plane = sign > 0 ? lo[axis] : hi[axis], input = result;
			result = [];
			for (let i = 0; i < input.length; i++) {
				const p = input[i], q = input[(i + input.length - 1) % input.length], dp = sign * (p.getComponent(axis) - plane), dq = sign * (q.getComponent(axis) - plane), insideP = dp >= 0;
				if (insideP !== dq >= 0) result.push(q.clone().lerp(p, dq / (dq - dp)));
				if (insideP) result.push(p);
			}
		}
		return result;
	}, positive = (polygon) => {
		const n = new THREE.Vector3();
		for (let i = 1; i + 1 < polygon.length; i++) n.add(new THREE.Vector3().subVectors(polygon[i], polygon[0]).cross(new THREE.Vector3().subVectors(polygon[i + 1], polygon[0])));
		return n.lengthSq() > 0;
	}, postInverse = post.matrixWorld.clone().invert(), footInverse = nominal.matrix.clone().invert(), headerRows = [];
	for (const header of headers) {
		if (!header?.isMesh || header.userData.kind !== "sturzriegel") throw Error("Eine Knaggen-Sturzzone enthält keine tatsächliche Sturzquelle.");
		header.updateWorldMatrix(true, false, true);
		const p = header.geometry.attributes.position, ix = header.geometry.index, world = Array.from({ length: p.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(p, i).applyMatrix4(header.matrixWorld));
		let finiteFootIntersection = false;
		for (let i = 0; i < (ix?.count ?? p.count); i += 3) {
			const inPost = clip([
				0,
				1,
				2
			].map((k) => world[ix ? ix.getX(i + k) : i + k]), postInverse, bounds.min.toArray(), bounds.max.toArray()).map((v) => v.applyMatrix4(post.matrixWorld));
			if (inPost.length < 3) continue;
			const inFoot = clip(inPost, footInverse, [
				-.5,
				-.5,
				-.5
			], [
				-.5 + Math.min(.04 / nominalLengthM, 1),
				.5,
				.5
			]);
			if (inFoot.length >= 3 && positive(inFoot)) {
				finiteFootIntersection = true;
				break;
			}
		}
		if (finiteFootIntersection) headerRows.push({
			sourceUuid: header.uuid,
			geometryUuid: header.geometry.uuid,
			sourceName: header.name,
			topY: Math.max(...world.map((v) => v.y))
		});
	}
	const clearanceM = .04, targetY = headerRows.length ? Math.max(...headerRows.map((row) => row.topY)) + clearanceM : null, minimumAxisLengthM = 2 * Math.max(widthM, heightM) + .08, horizontalRunM = Math.hypot(b.x - a.x, b.z - a.z);
	let footY = a.y;
	if (targetY !== null && nominal.lowestFootY < targetY) {
		const minimumRiseM = Math.sqrt(Math.max(0, minimumAxisLengthM ** 2 - horizontalRunM ** 2)), upper = b.y - Math.max(.04, minimumRiseM);
		if (!(upper > a.y) || basisAt(upper).lowestFootY < targetY) throw Error("Über dem tatsächlichen Sturz bleibt keine vollständige Knagge mit endlichem Kopf-/Fußbereich.");
		let lo = a.y, hi = upper;
		for (let i = 0; i < 60; i++) {
			const mid = (lo + hi) / 2;
			if (mid === lo || mid === hi) break;
			if (basisAt(mid).lowestFootY >= targetY) hi = mid;
			else lo = mid;
		}
		footY = hi;
	}
	const authored = basisAt(footY), foot = [
		a.x,
		footY,
		a.z
	], changed = footY !== a.y, receipt = {
		schema: "source-authored-knagge-header-zones-v1",
		changed,
		postSourceUuid: post.uuid,
		postGeometryUuid: post.geometry.uuid,
		headerSources: headerRows,
		minimumHeadZoneClearanceM: clearanceM,
		requiredLowestFootY: targetY,
		authoredLowestFootY: authored.lowestFootY,
		nominalFoot: nominalFoot.slice(),
		authoredFoot: foot.slice(),
		unchangedHead: head.slice(),
		sectionM: {
			width: widthM,
			height: heightM
		},
		nominalAxisLengthM: nominalLengthM,
		authoredAxisLengthM: authored.length,
		minimumAxisLengthM,
		profileUpHint: upHint,
		profileRollFromNominalSourcePreserved: true,
		nominalBlankM3: nominalLengthM * widthM * heightM,
		authoredBlankM3: authored.length * widthM * heightM,
		sourceEvolutionRemovedBlankM3: (nominalLengthM - authored.length) * widthM * heightM,
		originalStockExactParityClaim: false,
		postMachinedAfterSourceBirth: true,
		capacityApproved: false
	};
	if (changed && targetY !== null) {
		const seats = [];
		for (const girder of girders) {
			if (!girder?.isMesh || girder.userData.kind !== "unterzug") throw Error("Knaggen-Auflagerzonen brauchen tatsächliche Unterzüge.");
			girder.updateWorldMatrix(true, false, true);
			const p = girder.geometry.attributes.position, ix = girder.geometry.index;
			for (let i = 0; i < (ix?.count ?? p.count); i += 3) {
				const tri = [
					0,
					1,
					2
				].map((k) => new THREE.Vector3().fromBufferAttribute(p, ix ? ix.getX(i + k) : i + k).applyMatrix4(girder.matrixWorld)), normal = tri[1].clone().sub(tri[0]).cross(tri[2].clone().sub(tri[0]));
				if (normal.lengthSq() === 0 || normal.normalize().y > -.999999) continue;
				const footprint = clip(tri, postInverse, bounds.min.toArray(), bounds.max.toArray()).map((v) => v.applyMatrix4(post.matrixWorld));
				if (footprint.length >= 3 && positive(footprint)) {
					if (tri.some((v) => v.y !== tri[0].y)) throw Error("Der gemeinsame Knaggenfuß braucht eine tatsächliche horizontale Unterzug-Sitzfläche.");
					seats.push({
						sourceUuid: girder.uuid,
						geometryUuid: girder.geometry.uuid,
						y: tri[0].y,
						footprint: footprint.map((v) => v.toArray())
					});
				}
			}
		}
		if (seats.length) {
			const seatY = Math.min(...seats.map((r) => r.y)), reserveM = .001, coreSizeM = .041, capY = seatY - coreSizeM, levelY = targetY + reserveM, normal = new THREE.Vector3(b.x - a.x, 0, b.z - a.z).normalize(), long = b.clone().sub(new THREE.Vector3(...foot)).normalize(), postPoints = localPoints.map((v) => v.clone().applyMatrix4(post.matrixWorld)), outerN = Math.max(...postPoints.map((v) => v.dot(normal))), coreN = [outerN - coreSizeM, outerN], coreY = [capY - coreSizeM, capY], along = coreN.flatMap((n) => coreY.map((y) => long.dot(normal) * (n - new THREE.Vector3(...foot).dot(normal)) + long.y * (y - footY))), allowanceM = Math.max(0, -Math.min(...along)) + reserveM, blankFoot = new THREE.Vector3(...foot).addScaledVector(long, -allowanceM), blankLengthM = authored.length + allowanceM, cross = new THREE.Vector3().crossVectors(long, new THREE.Vector3(...upHint)).normalize(), up = new THREE.Vector3().crossVectors(cross, long).normalize(), frame = new THREE.Matrix4().makeBasis(long, up, cross).scale(new THREE.Vector3(blankLengthM, heightM, widthM)).setPosition(blankFoot.clone().add(b).multiplyScalar(.5)), crossOffsets = coreN.flatMap((n) => coreY.map((y) => up.dot(normal) * (n - new THREE.Vector3(...foot).dot(normal)) + up.y * (y - footY)));
			if (!(coreY[0] >= levelY && Math.max(...crossOffsets.map(Math.abs)) < heightM / 2 && widthM >= coreSizeM)) throw Error("Zwischen Sturz und Unterzug passt kein wirklicher 40-mm-Knaggenfußkern.");
			const innerN = Math.min(...postPoints.map((v) => v.dot(normal))), innerEndFitM = 25e-5, innerCutN = innerN + innerEndFitM, postIndex = post.geometry.index, innerFaces = [];
			for (let i = 0; i < (postIndex?.count ?? position.count); i += 3) {
				const tri = [
					0,
					1,
					2
				].map((k) => postPoints[postIndex ? postIndex.getX(i + k) : i + k]), n = tri[1].clone().sub(tri[0]).cross(tri[2].clone().sub(tri[0]));
				if (n.lengthSq() > 0 && n.normalize().dot(normal) < -.999999 && tri.every((v) => v.dot(normal) === innerN)) innerFaces.push({
					triangleIndex: i / 3,
					worldVertices: tri.map((v) => v.toArray())
				});
			}
			if (!innerFaces.length || coreN[0] < innerCutN) throw Error("Der Knaggenfuß besitzt keine tatsächliche innere Pfosten-Stirnebene außerhalb seines vollständigen Kerns.");
			receipt.postBearingZone = {
				schema: "common-header-knagge-girder-post-foot-v1",
				postSourceUuid: post.uuid,
				girderSeats: seats,
				seatY,
				minimumCoreM: .04,
				authoringRestReserveM: reserveM,
				authoredRestM: coreSizeM,
				maximumMortiseY: capY,
				levelFootY: levelY,
				receiverInnerEnd: {
					sourceUuid: post.uuid,
					geometryUuid: post.geometry.uuid,
					normal: normal.toArray(),
					distanceM: innerN,
					workshopClearanceM: innerEndFitM,
					cutDistanceM: innerCutN,
					faces: innerFaces
				},
				normal: normal.toArray(),
				coreNRangeM: coreN,
				coreYRangeM: coreY,
				footAllowanceM: allowanceM,
				blankFoot: blankFoot.toArray(),
				blankLengthM,
				blankMatrixWorld: frame.toArray(),
				addedBlankM3: allowanceM * widthM * heightM,
				unchangedAxisLine: true,
				unchangedHead: true,
				originalStockExactParityClaim: false
			};
		}
	}
	return {
		foot,
		head: head.slice(),
		upHint,
		sourceFrame: authored.matrix,
		receipt
	};
}
function applyOverhangKnaggeHeaderClearanceSource(mesh, plan) {
	const zone = plan?.receipt?.postBearingZone;
	if (!zone) return null;
	if (!mesh?.isMesh || mesh.geometry.type !== "BoxGeometry" || mesh.userData.kind !== "knagge") throw Error("Der gemeinsame Fuß braucht den noch unbearbeiteten Knaggen-Rohstock.");
	const section = plan.receipt.sectionM, frame = new THREE.Matrix4().fromArray(zone.blankMatrixWorld), e = frame.elements, square = [
		[-.5, -.5],
		[.5, -.5],
		[.5, .5],
		[-.5, .5]
	], clipProfile = (input, distance) => {
		const output = [];
		for (let i = 0; i < input.length; i++) {
			const a = input[(i + input.length - 1) % input.length], b = input[i], da = distance(a), db = distance(b);
			if (da >= 0 !== db >= 0) {
				const t = da / (da - db);
				output.push(a.map((v, k) => v + t * (b[k] - v)));
			}
			if (db >= 0) output.push(b);
		}
		return output;
	}, profileArea = (points) => Math.abs(points.reduce((sum, a, i) => {
		const b = points[(i + 1) % points.length];
		return sum + a[0] * b[1] - b[0] * a[1];
	}, 0)) / 2;
	const levelProfile = clipProfile(square, (a) => e[1] * a[0] + e[5] * a[1] + e[13] - zone.levelFootY), end = zone.receiverInnerEnd, grainN = new THREE.Vector3(...zone.normal);
	if (!end?.faces?.length || !Number.isFinite(end.cutDistanceM)) throw Error("Der gemeinsame Knaggenfuß braucht die tatsächliche innere Empfänger-Stirnfläche mit geplanter Endpassung.");
	const profile = clipProfile(levelProfile, (a) => grainN.x * (e[0] * a[0] + e[4] * a[1] + e[12]) + grainN.y * (e[1] * a[0] + e[5] * a[1] + e[13]) + grainN.z * (e[2] * a[0] + e[6] * a[1] + e[14]) - end.cutDistanceM);
	if (profile.length < 3) throw Error("Die neue Fußrohquelle besitzt kein endliches positives Endprofil.");
	const shape = new THREE.Shape(profile.map((p) => new THREE.Vector2(...p))), geometry = new THREE.ExtrudeGeometry(shape, {
		depth: 1,
		bevelEnabled: false,
		steps: 1,
		curveSegments: 1
	});
	geometry.translate(0, 0, -.5);
	const p = geometry.attributes.position, uv = geometry.attributes.uv, normal = geometry.attributes.normal, cross = new THREE.Vector3().setFromMatrixColumn(frame, 2).normalize(), anchor = new THREE.Vector3(...zone.blankFoot);
	let keptLocalVolume = 0;
	for (let i = 0; i < p.count; i += 3) {
		const points = [
			0,
			1,
			2
		].map((k) => new THREE.Vector3().fromBufferAttribute(p, i + k)), world = points.map((p) => p.clone().applyMatrix4(frame)), worldNormal = world[1].clone().sub(world[0]).cross(world[2].clone().sub(world[0])).normalize(), cut = worldNormal.y < -.999999 && world.every((p) => Math.abs(p.y - zone.levelFootY) < 1e-6), backCut = worldNormal.dot(grainN) < -.999999 && world.every((p) => Math.abs(p.dot(grainN) - end.cutDistanceM) < 1e-6);
		keptLocalVolume += points[0].dot(points[1].clone().cross(points[2])) / 6;
		for (let k = 0; k < 3; k++) {
			const a = points[k], n = new THREE.Vector3().fromBufferAttribute(normal, i + k);
			if (cut || backCut) {
				const d = world[k].clone().sub(anchor);
				uv.setXY(i + k, cut ? d.dot(grainN) : d.y, d.dot(cross));
			} else if (Math.abs(n.y) > .999999) uv.setXY(i + k, (a.x + .5) * zone.blankLengthM, (a.z + .5) * section.width);
			else if (Math.abs(n.x) > .999999) uv.setXY(i + k, (a.z + .5) * section.width, (a.y + .5) * section.height);
			else uv.setXY(i + k, (a.x + .5) * zone.blankLengthM, (a.y + .5) * section.height);
		}
	}
	geometry.clearGroups();
	const keptM3 = keptLocalVolume * Math.abs(frame.determinant()), blankM3 = zone.blankLengthM * section.width * section.height;
	mesh.geometry = geometry;
	mesh.matrixAutoUpdate = false;
	mesh.parent?.updateWorldMatrix(true, false, true);
	mesh.matrix.copy((mesh.parent?.matrixWorld ?? new THREE.Matrix4()).clone().invert().multiply(frame));
	mesh.matrix.decompose(mesh.position, mesh.quaternion, mesh.scale);
	mesh.matrixWorldNeedsUpdate = true;
	mesh.updateWorldMatrix(true, false, true);
	mesh.userData.a = zone.blankFoot.slice();
	mesh.userData.b = plan.head.slice();
	mesh.userData.knaggeHeaderZoneSource = {
		...plan.receipt,
		footAllowanceSourceEvolution: {
			addedBlankM3: zone.addedBlankM3,
			authoredBlankM3: blankM3,
			retainedSourceM3: keptM3,
			endRemovedM3: blankM3 - keptM3,
			plannedLevelEndRemovedM3: (1 - profileArea(levelProfile)) * blankM3,
			plannedReceiverInnerEndRemovedM3: (profileArea(levelProfile) - profileArea(profile)) * blankM3,
			actualLocalF32ShellMeasured: true,
			sourceKeepRemovedVolumeIsDiagnostic: true,
			oldStockExactParityClaim: false,
			newFootChart: "new metric world-normal/world-cross and world-Y/world-cross end charts; inherited source faces retain the newly authored blank chart"
		}
	};
	return mesh.userData.knaggeHeaderZoneSource.footAllowanceSourceEvolution;
}
function buildOverhangDecor(o) {
	const { kit, mats, timber: t, decor, space, length, positions, yBot, joistGap, overhang, floorIdx, wallId } = o;
	if (o.reserveHeaderZones !== void 0 && typeof o.reserveHeaderZones !== "boolean") throw Error("Die gemeinsame Sturz-/Knaggenzone benötigt eine boolesche Quelloption.");
	if (overhang < .001) return;
	const jg = joistGap;
	if (decor === "none") return;
	if (decor === "schiffskehle") {
		const s = new THREE.Shape();
		s.moveTo(overhang, 0);
		s.quadraticCurveTo(overhang * .22, jg * .12, 0, jg);
		s.lineTo(overhang, jg);
		s.closePath();
		const geo = new THREE.ExtrudeGeometry(s, {
			depth: length,
			bevelEnabled: false,
			curveSegments: 12
		});
		if (overhang * 2 < length) {
			const p = geo.attributes.position;
			for (let i = 0; i < p.count; i++) {
				const depth = p.getX(i);
				p.setZ(i, p.getZ(i) < length / 2 ? depth : length - depth);
			}
			geo.computeVertexNormals();
		}
		const m4 = new THREE.Matrix4();
		m4.makeBasis(new THREE.Vector3(-space.n.x, 0, -space.n.z), new THREE.Vector3(0, 1, 0), new THREE.Vector3(space.u.x, 0, space.u.z));
		const base = space.toWorld(0, yBot - jg, 0);
		m4.setPosition(base[0], base[1], base[2]);
		geo.applyMatrix4(m4);
		kit.add(new THREE.Mesh(geo, mats.plaster), {
			kind: "konsole",
			label: "Schiffskehle",
			floorIdx,
			ceilingOf: floorIdx - 1,
			wallId
		});
		return;
	}
	if (decor === "abgetreppt") {
		const steps = 3;
		for (let s = 0; s < steps; s++) {
			const w = overhang * (s + 1) / steps;
			const h = jg / steps;
			const c = space.toWorld(length / 2, yBot - jg + h * s + h / 2, -w / 2 + overhang);
			kit.box(c[0], c[1], c[2], length, h, w, mats.timberDark, {
				kind: "konsole",
				label: "Abgetreppte Auskragung",
				floorIdx,
				ceilingOf: floorIdx - 1,
				wallId,
				noPick: s > 0
			}).quaternion.setFromRotationMatrix(space.matrixAt(0));
		}
		return;
	}
	const masonryHeads = [];
	if (o.masonryBelow && decor === "knaggen") {
		const along = Math.abs(space.u.x) === 1 ? "x" : "z", across = along === "x" ? "z" : "x";
		kit.group.updateMatrixWorld(true);
		kit.group.traverse((mesh) => {
			if (!mesh.isMesh || mesh.userData.floorIdx !== floorIdx - 1 || !["deckenbalken", "stichbalken"].includes(mesh.userData.kind)) return;
			const box = new THREE.Box3().setFromObject(mesh, true), span = box.getSize(new THREE.Vector3());
			if (span[across] <= span[along] || space.origin[across] < box.min[across] - 1e-6 || space.origin[across] > box.max[across] + 1e-6) return;
			const u = box.getCenter(new THREE.Vector3()).sub(space.origin).dot(space.u);
			masonryHeads.push({
				mesh,
				u
			});
		});
	}
	for (let pi = 0; pi < positions.length; pi++) {
		let u = positions[pi];
		if (pi === 0 || pi === positions.length - 1) continue;
		if (decor === "knaggen") {
			let masonryHead;
			if (o.masonryBelow) {
				const left = (positions[pi - 1] + u) / 2, right = (positions[pi + 1] + u) / 2;
				const candidates = masonryHeads.filter((head) => head.u >= left && head.u < right).sort((a, b) => Math.abs(a.u - u) - Math.abs(b.u - u));
				if (candidates.length) {
					masonryHead = candidates[0].mesh;
					u = candidates[0].u;
				}
			}
			const drop = Math.max(.55, overhang * 1.7);
			const nominalFoot = space.toWorld(u, yBot - jg - drop, -overhang), head = space.toWorld(u, yBot, 0), joists = [];
			let zoned = null;
			if (o.reserveHeaderZones === true && o.masonryBelow && !masonryHead) throw Error("An der Massivwand fehlt der tatsächliche auskragende Balkenkopf.");
			if (o.reserveHeaderZones === true && !o.masonryBelow) {
				const posts = [], headers = [], girders = [];
				kit.group.updateMatrixWorld(true);
				kit.group.traverse((mesh) => {
					if (!mesh.isMesh || mesh.userData.floorIdx !== floorIdx - 1) return;
					if (mesh.userData.kind === "deckenbalken" && mesh.userData.ceilingOf === floorIdx - 1) {
						joists.push(mesh);
						return;
					}
					if (mesh.userData.kind === "unterzug") {
						girders.push(mesh);
						return;
					}
					if (mesh.userData.wallId !== wallId) return;
					if (mesh.userData.kind === "sturzriegel") headers.push(mesh);
					else if ([
						"staender",
						"bundstaender",
						"eckstaender"
					].includes(mesh.userData.kind) && !mesh.userData.inner && !mesh.userData.turret) {
						const p = new THREE.Vector3(...nominalFoot).applyMatrix4(mesh.matrixWorld.clone().invert());
						if (new THREE.Box3().setFromBufferAttribute(mesh.geometry.attributes.position).containsPoint(p)) posts.push(mesh);
					}
				});
				if (posts.length !== 1) throw Error("Die Knaggenzone besitzt keinen eindeutigen tatsächlichen Rohpfosten: " + wallId + "/" + floorIdx + "/" + u);
				zoned = planOverhangKnaggeHeaderClearance({
					post: posts[0],
					headers,
					girders,
					nominalFoot,
					head,
					widthM: t,
					heightM: t * 1.25
				});
			}
			const mesh = kit.beam(zoned?.foot ?? nominalFoot, head, t, t * 1.25, mats.timber, {
				kind: "knagge",
				label: "Knagge",
				floorIdx,
				ceilingOf: floorIdx - 1,
				wallId,
				...masonryHead ? { masonryHeadUuid: masonryHead.uuid } : {},
				...zoned ? { knaggeHeaderZoneSource: zoned.receipt } : {}
			}, zoned?.upHint ?? null);
			if (zoned?.receipt.postBearingZone) applyOverhangKnaggeHeaderClearanceSource(mesh, zoned);
			else if (zoned) {
				const along = wallId === "left" || wallId === "right" ? 2 : 0, frame = zoned.sourceFrame.elements;
				const axis = [
					0,
					1,
					2
				].find((i) => frame[4 * i + along] !== 0 && frame[4 * i + 1] === 0 && frame[4 * i + 2 - along] === 0);
				if (axis !== void 0 && zoned.foot[along] === head[along] && mesh.matrix.elements[4 * axis + 1] !== 0) {
					const bounds = new THREE.Box3().setFromObject(mesh, true);
					if (joists.some((joist) => bounds.intersectsBox(new THREE.Box3().setFromObject(joist, true)))) {
						mesh.matrixAutoUpdate = false;
						mesh.matrix.copy(zoned.sourceFrame);
						mesh.matrixWorldNeedsUpdate = true;
						mesh.updateWorldMatrix(true, false);
					}
				}
			}
		} else if (decor === "konsolen") kit.curvedBeam(space.toWorld(u, yBot - jg - overhang * .5, -overhang), space.toWorld(u, yBot - jg * .4, -overhang * .8), space.toWorld(u, yBot - jg * .2, -overhang * .25), space.toWorld(u, yBot, 0), t * .95, t * 1.2, mats.timber, {
			kind: "konsole",
			floorIdx,
			ceilingOf: floorIdx - 1,
			wallId
		});
		else if (decor && decor.startsWith("stamm_")) {
			const head = balkenkopfGeom(decor, t * 1.15);
			const mtx = space.matrixAt(t * .1);
			head.applyMatrix4(new THREE.Matrix4().makeTranslation(u, yBot - jg * .35, 0));
			head.applyMatrix4(mtx);
			kit.add(new THREE.Mesh(head, mats.timber), {
				kind: "balkenkopf",
				floorIdx,
				ceilingOf: floorIdx - 1,
				wallId
			});
		}
	}
	if (decor === "neidkoepfe") for (const u of [positions[0] + .18, positions[positions.length - 1] - .18]) {
		const g = neidkopfGeom(t * 2.2, u > length / 2);
		g.applyMatrix4(new THREE.Matrix4().makeTranslation(u, yBot - jg, 0));
		g.applyMatrix4(space.matrixAt(t * .2));
		kit.add(new THREE.Mesh(g, mats.timber), {
			kind: "neidkopf",
			floorIdx,
			ceilingOf: floorIdx - 1,
			wallId
		});
	}
}
function balkenkopfGeom(style, size) {
	const s = new THREE.Shape();
	const z = size;
	if (style === "stamm_5eck") {
		s.moveTo(0, z * 1.2);
		s.lineTo(z * 1.1, z * .2);
		s.lineTo(z * .8, -z * .4);
		s.lineTo(-z * .8, -z * .4);
		s.lineTo(-z * 1.1, z * .2);
	} else if (style === "stamm_spitz") {
		s.moveTo(-z * .3, z * 1.4);
		s.lineTo(z * .3, z * 1.4);
		s.lineTo(z * .9, z * .3);
		s.lineTo(z * .7, -z * .4);
		s.lineTo(-z * .7, -z * .4);
		s.lineTo(-z * .9, z * .3);
	} else if (style === "stamm_quadrat") {
		s.moveTo(-z, z * 1.5);
		s.lineTo(z, z * 1.5);
		s.lineTo(z, z * .3);
		s.lineTo(-z, z * .3);
	} else {
		s.moveTo(-z * 1.3, z * 1.5);
		s.lineTo(z * 1.3, z * 1.5);
		s.lineTo(z * 1.3, z * .8);
		s.absarc(z * .8, z * .8, z * .5, 0, -Math.PI / 2, true);
		s.lineTo(-z * .8, z * .3);
		s.absarc(-z * .8, z * .8, z * .5, -Math.PI / 2, -Math.PI, true);
	}
	s.closePath();
	const geo = new THREE.ExtrudeGeometry(s, {
		depth: size * .55,
		bevelEnabled: false
	});
	geo.scale(1, .9, 1);
	geo.rotateX(Math.PI);
	return geo;
}
function neidkopfGeom(size, flip) {
	const scl = size / 38, f = flip ? -1 : 1;
	const pts = [
		[-6, 0],
		[4, 0],
		[5, 4],
		[12, 6],
		[9, 10],
		[4, 11],
		[9, 12],
		[16, 16],
		[6, 22],
		[9, 25],
		[2, 30],
		[4, 38],
		[-4, 32],
		[-12, 20],
		[-8, 10]
	];
	const s = new THREE.Shape();
	pts.forEach(([x, y], i) => {
		const px = x * scl * f, py = y * scl;
		i ? s.lineTo(px, py) : s.moveTo(px, py);
	});
	s.closePath();
	return new THREE.ExtrudeGeometry(s, {
		depth: size * .28,
		bevelEnabled: false
	});
}

//#endregion
export { applyMacroFloorEdges, applyOverhangKnaggeHeaderClearanceSource, assertSharedFloorYSourceRetirementAllowed, assertSharedFloorYSourceRoster, buildJoistLayer, buildOverhangDecor, planOverhangKnaggeHeaderClearance, planOverhangSoffitBoundaries, slabWithHoles };