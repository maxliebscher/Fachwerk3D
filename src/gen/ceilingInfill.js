import { assertSharedXZPartSourceFrame, assertSharedXZSourceFrame, deriveSharedXZPartSourceFrame, deriveSharedXZSourceFrame, intersectConvex, sharedXZDeckBeamAxis, sharedXZLocalPoint, subtractConvex } from "./perimeterFill.js";
import { verifiedMachinedStock } from "./verifiedMachining.js";
import { offsetSpatialProfiles, subtractSpatialProfiles, unionSpatialProfiles } from "./spatialStock.js";
import { actualFloorBandFootprints } from "./floorBoundary.js";
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

//#region ../src/gen/ceilingInfill.js
const rect = (x0, x1, z0, z1) => [
	[x0, z0],
	[x1, z0],
	[x1, z1],
	[x0, z1]
];
const ceilingBearerCoreEdgeRecessionM = 1e-4;
const ceilingBearerGapCoreFromHostM = 5e-5;
const ceilingBearerGapCoreToHostM = 2e-4;
const memberSignature = (members) => members.map((m) => [
	m.uuid,
	m.name,
	m.geometry.uuid,
	m.geometry.attributes.position.version,
	m.geometry.index?.version,
	m.userData.kind ?? "",
	m.userData.floorIdx ?? "",
	m.userData.ceilingOf ?? "",
	JSON.stringify(m.userData.machiningPlan || null),
	...m.matrixWorld.elements
].join(",")).sort().join("|");
const ceilingInfillKitByGroup = /* @__PURE__ */ new WeakMap();
const ceilingBearerSupportBindings = /* @__PURE__ */ new WeakMap();
const f32LatticeView = /* @__PURE__ */ new DataView(/* @__PURE__ */ new ArrayBuffer(4));
function f32LatticeInteger(value) {
	f32LatticeView.setFloat32(0, value, true);
	const bits = f32LatticeView.getUint32(0, true), sign = bits >>> 31, exponent = bits >>> 23 & 255, fraction = bits & 8388607;
	if (exponent === 255) throw Error("Ceiling infill outline has a nonfinite Float32 point");
	const magnitude = exponent === 0 ? BigInt(fraction) : BigInt(8388608 | fraction) << BigInt(exponent - 1);
	return sign ? -magnitude : magnitude;
}
const cross2Lattice = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
const pointOnLatticeSegment = (p, a, b) => cross2Lattice(a, b, p) === 0n && p[0] >= (a[0] < b[0] ? a[0] : b[0]) && p[0] <= (a[0] > b[0] ? a[0] : b[0]) && p[1] >= (a[1] < b[1] ? a[1] : b[1]) && p[1] <= (a[1] > b[1] ? a[1] : b[1]);
const segmentsIntersectLattice = (a, b, c, d) => {
	const abC = cross2Lattice(a, b, c), abD = cross2Lattice(a, b, d), cdA = cross2Lattice(c, d, a), cdB = cross2Lattice(c, d, b), sign = (v) => v < 0n ? -1 : v > 0n ? 1 : 0;
	if (sign(abC) * sign(abD) < 0 && sign(cdA) * sign(cdB) < 0) return true;
	return abC === 0n && pointOnLatticeSegment(c, a, b) || abD === 0n && pointOnLatticeSegment(d, a, b) || cdA === 0n && pointOnLatticeSegment(a, c, d) || cdB === 0n && pointOnLatticeSegment(b, c, d);
};
function trianglesOverlapPositiveLattice(a, b) {
	for (const triangle of [a, b]) for (let edge = 0; edge < 3; edge++) {
		const p = triangle[edge], q = triangle[(edge + 1) % 3], axis = [-(q[1] - p[1]), q[0] - p[0]], range = (points) => points.map((v) => v[0] * axis[0] + v[1] * axis[1]), ar = range(a), br = range(b), amin = ar.reduce((x, y) => x < y ? x : y), amax = ar.reduce((x, y) => x > y ? x : y), bmin = br.reduce((x, y) => x < y ? x : y), bmax = br.reduce((x, y) => x > y ? x : y);
		if (amax <= bmin || bmax <= amin) return false;
	}
	return true;
}
function footprint(mesh, matrix = mesh.matrixWorld, dedupeTolerance = 1e-8) {
	const pos = mesh.geometry.attributes.position, points = [], heights = [];
	for (let i = 0; i < pos.count; i++) {
		const v = new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(matrix), p = [v.x, v.z];
		if (!points.some((q) => dedupeTolerance === 0 ? q[0] === p[0] && q[1] === p[1] : Math.hypot(q[0] - p[0], q[1] - p[1]) < dedupeTolerance)) points.push(p);
		if (!heights.some((y) => Math.abs(y - v.y) < 1e-6)) heights.push(v.y);
	}
	if (points.length < 3 || heights.length !== 2) return null;
	const c = points.reduce((s, p) => [s[0] + p[0] / points.length, s[1] + p[1] / points.length], [0, 0]);
	points.sort((a, b) => Math.atan2(a[1] - c[1], a[0] - c[0]) - Math.atan2(b[1] - c[1], b[0] - c[0]));
	const cross = (a, b, p) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
	if (points.some((a, i) => points.some((p) => cross(a, points[(i + 1) % points.length], p) < -1e-7))) return null;
	return points;
}
const isNativeRimCarrier = (mesh) => mesh.userData.turretRimSourceProfile?.schema === "macro-turret-rim-shared-native-source-profile-audit-v1";
function materialFootprints(mesh, bottom, top, fullHeight = false) {
	if (!mesh.userData.machiningPlan) {
		const p = footprint(mesh);
		if (p) return [p];
		const bounds = new THREE.Box3().setFromObject(mesh);
		if (fullHeight && (bounds.min.y > bottom + 1e-8 || bounds.max.y < top - 1e-8)) return null;
		try {
			const actual = actualFloorBandFootprints(mesh, bottom, top);
			return actual.exactConservation && actual.outlines.length ? actual.outlines : null;
		} catch {
			return null;
		}
	}
	if (!Number.isFinite(bottom) || !Number.isFinite(top) || top <= bottom) return null;
	const verified = verifiedMachinedStock(mesh);
	if (verified.issue) {
		if (!isNativeRimCarrier(mesh)) return null;
		const actual = actualFloorBandFootprints(mesh, bottom, top, { continuousHeight: fullHeight });
		return actual.exactConservation ? actual.outlines : null;
	}
	const cells = verified.cells.filter((c) => c.bottom < top - 1e-8 && c.top > bottom + 1e-8);
	if (!fullHeight) return cells.map((c) => c.outline);
	const groups = /* @__PURE__ */ new Map();
	for (const c of cells) {
		const key = c.outline.map((p) => p.map((v) => Math.round(v * 1e7)).join(",")).sort().join("|");
		const list = groups.get(key) || [];
		list.push(c);
		groups.set(key, list);
	}
	return [...groups.values()].filter((list) => {
		list.sort((a, b) => a.bottom - b.bottom);
		let covered = bottom;
		for (const c of list) {
			if (c.bottom > covered + 1e-7) return false;
			covered = Math.max(covered, c.top);
		}
		return covered >= top - 1e-7;
	}).map((list) => list[0].outline);
}
const ceilingInfillSignedArea = (polygon) => polygon.reduce((sum, point, index) => {
	const next = polygon[(index + 1) % polygon.length];
	return sum + point[0] * next[1] - next[0] * point[1];
}, 0) / 2;
function offsetCeilingStockFootprint(polygon, distance) {
	if (!Array.isArray(polygon) || polygon.length < 3 || !Number.isFinite(distance) || distance < 0) throw Error("Ceiling stock fit needs a finite source footprint and nonnegative clearance");
	if (distance === 0) return polygon.map((point) => point.slice());
	const orientation = Math.sign(ceilingInfillSignedArea(polygon));
	if (!orientation) throw Error("Ceiling stock fit cannot offset a zero-area source footprint");
	const normals = polygon.map((point, index) => {
		const next = polygon[(index + 1) % polygon.length], dx = next[0] - point[0], dz = next[1] - point[1], length = Math.hypot(dx, dz);
		if (!(length > 0)) throw Error("Ceiling stock fit found a zero-length actual source edge");
		return orientation > 0 ? [dz / length, -dx / length] : [-dz / length, dx / length];
	});
	const offset = [];
	for (const [index, point] of polygon.entries()) {
		const previous = normals[(index + polygon.length - 1) % polygon.length], next = normals[index], denominator = 1 + (previous[0] * next[0] + previous[1] * next[1]);
		if (!(denominator > 1e-12)) return null;
		const scale = distance / denominator;
		offset.push([point[0] + (previous[0] + next[0]) * scale, point[1] + (previous[1] + next[1]) * scale]);
	}
	return offset;
}
function ceilingStockFitProfiles(polygon, distance, useSpatialOffset) {
	if (!useSpatialOffset) {
		const offset = offsetCeilingStockFootprint(polygon, distance);
		if (offset) return [offset];
	}
	const profiles = offsetSpatialProfiles(polygon, distance);
	if (profiles.length) return profiles;
	const count = 16, radius = distance / Math.cos(Math.PI / count), points = polygon.flatMap((point) => Array.from({ length: count }, (_, index) => {
		const angle = (2 * index + 1) * Math.PI / count;
		return [point[0] + radius * Math.cos(angle), point[1] + radius * Math.sin(angle)];
	})).sort((a, b) => a[0] - b[0] || a[1] - b[1]), cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]), chain = (rows) => {
		const hull = [];
		for (const p of rows) {
			while (hull.length > 1 && cross(hull.at(-2), hull.at(-1), p) <= 0) hull.pop();
			hull.push(p);
		}
		return hull.slice(0, -1);
	}, clearance = [...chain(points), ...chain(points.slice().reverse())];
	if (clearance.length < 3 || ceilingInfillSignedArea(clearance) <= 0) throw Error("The current native carrier footprint lost its finite installation clearance.");
	return [clearance];
}
const ceilingPanelArea = (profiles) => profiles.reduce((sum, profile) => Array.isArray(profile) ? sum + Math.abs(ceilingInfillSignedArea(profile)) : sum + Math.abs(ceilingInfillSignedArea(profile.outline)) + profile.holes.reduce((area, hole) => area + ceilingInfillSignedArea(hole), 0), 0);
function ceilingPanelPieces(width, depth, stocks, holes, extraCuts = []) {
	let panels = [rect(-width / 2, width / 2, -depth / 2, depth / 2)];
	for (const cut of [
		...stocks,
		...holes.map((h) => rect(h.x0, h.x1, h.z0, h.z1)),
		...extraCuts
	]) panels = panels.flatMap((panel) => subtractConvex(panel, cut));
	return panels;
}
function ceilingProfileTriangleRows(profileValue) {
	const profile = Array.isArray(profileValue) ? {
		outline: profileValue,
		holes: []
	} : profileValue, contours = [profile.outline, ...profile.holes ?? []], points = contours.flat(), vectors = contours.map((outline) => outline.map((point) => new THREE.Vector2(point[0], point[1])));
	return THREE.ShapeUtils.triangulateShape(vectors[0], vectors.slice(1)).map((indices) => {
		const outline = indices.map((index) => points[index]);
		if (ceilingInfillSignedArea(outline) < 0) outline.reverse();
		return {
			outline,
			bounds: {
				x0: Math.min(...outline.map((point) => point[0])),
				x1: Math.max(...outline.map((point) => point[0])),
				z0: Math.min(...outline.map((point) => point[1])),
				z1: Math.max(...outline.map((point) => point[1]))
			}
		};
	});
}
function plannedCeilingBearerPanelContact(profile, panelTriangles, normal, hostDatum) {
	const sourceTriangles = ceilingProfileTriangleRows(profile), contactPieces = [];
	for (const source of sourceTriangles) for (const panel of panelTriangles) {
		if (source.bounds.x0 >= panel.bounds.x1 || source.bounds.x1 <= panel.bounds.x0 || source.bounds.z0 >= panel.bounds.z1 || source.bounds.z1 <= panel.bounds.z0) continue;
		const overlap = intersectConvex(source.outline, panel.outline);
		if (overlap.length >= 3 && ceilingBearingPolygonArea(overlap) > 0) contactPieces.push(overlap);
	}
	if (!contactPieces.length) return {
		areaM2: 0,
		normalSpanM: 0,
		coreWidthM: 0,
		corePassed: false,
		positiveContactProfileCount: 0,
		hostDatum,
		requiredCoreOffsetM: [35e-5, .0249]
	};
	const profiles = ceilingProfilesFromOrientedLoops(unionSpatialProfiles(contactPieces)), requiredCore = [hostDatum + 35e-5, hostDatum + .0249], rows = profiles.map((row) => {
		const values = row.outline.map((point) => point[0] * normal[0] + point[1] * normal[1]), min = Math.min(...values), max = Math.max(...values);
		return {
			min,
			max,
			coreWidth: Math.max(0, Math.min(max, requiredCore[1]) - Math.max(min, requiredCore[0])),
			containsCore: min <= requiredCore[0] + 1e-12 && max >= requiredCore[1] - 1e-12
		};
	}), areaM2 = ceilingPanelArea(profiles), normalSpanM = Math.max(0, ...rows.map((row) => row.max - row.min)), coreWidthM = Math.max(0, ...rows.map((row) => row.coreWidth)), corePassed = areaM2 > 0 && rows.some((row) => row.containsCore && row.coreWidth >= .02455 - 1e-12);
	return {
		areaM2,
		normalSpanM,
		coreWidthM: corePassed ? .02455 : coreWidthM,
		corePassed,
		positiveContactProfileCount: profiles.length,
		hostDatum,
		requiredCoreOffsetM: [35e-5, .0249],
		contactNormalRanges: rows.map(({ min, max, coreWidth, containsCore }) => ({
			minOffsetM: min - hostDatum,
			maxOffsetM: max - hostDatum,
			coreWidthM: coreWidth,
			containsCore
		}))
	};
}
function pointInCeilingProfile(point, polygon) {
	let inside = false;
	for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
		const a = polygon[j], b = polygon[i], cross = (b[0] - a[0]) * (point[1] - a[1]) - (b[1] - a[1]) * (point[0] - a[0]), scale = Math.max(1, Math.hypot(b[0] - a[0], b[1] - a[1]));
		if (Math.abs(cross) <= 1e-12 * scale && point[0] >= Math.min(a[0], b[0]) - 1e-12 && point[0] <= Math.max(a[0], b[0]) + 1e-12 && point[1] >= Math.min(a[1], b[1]) - 1e-12 && point[1] <= Math.max(a[1], b[1]) + 1e-12) return true;
		if (a[1] > point[1] !== b[1] > point[1] && point[0] < (b[0] - a[0]) * (point[1] - a[1]) / (b[1] - a[1]) + a[0]) inside = !inside;
	}
	return inside;
}
function ceilingProfilesFromOrientedLoops(loops) {
	const positive = [], negative = [];
	for (const outline of loops) {
		const area = ceilingInfillSignedArea(outline);
		if (!Number.isFinite(area) || area === 0) throw Error("Shared ceiling profile union emitted an invalid zero-area contour");
		(area > 0 ? positive : negative).push(outline.map((point) => point.slice()));
	}
	if (!positive.length && negative.length) throw Error("Shared ceiling profile union emitted hole contours without positive panel stock");
	const panels = positive.map((outline) => ({
		outline,
		holes: []
	}));
	for (const hole of negative) {
		const parents = panels.filter((panel) => Math.abs(ceilingInfillSignedArea(panel.outline)) > Math.abs(ceilingInfillSignedArea(hole)) && hole.every((point) => pointInCeilingProfile(point, panel.outline))).sort((a, b) => Math.abs(ceilingInfillSignedArea(a.outline)) - Math.abs(ceilingInfillSignedArea(b.outline)));
		if (!parents.length) throw Error("Shared ceiling profile union emitted an unbound hole contour");
		parents[0].holes.push(hole);
	}
	return panels;
}
function ceilingPanelBearingIntervals(strip, panels, axisA, axisB) {
	const dx = axisB[0] - axisA[0], dz = axisB[1] - axisA[1], length = Math.hypot(dx, dz);
	if (!(length > 0)) return [];
	const ux = dx / length, uz = dz / length, intervals = [];
	for (const panelValue of panels) {
		const panel = Array.isArray(panelValue) ? {
			outline: panelValue,
			holes: []
		} : panelValue, outline = panel.outline, holes = panel.holes ?? [], contour = outline.map((point) => new THREE.Vector2(point[0], point[1])), holeContours = holes.map((hole) => hole.map((point) => new THREE.Vector2(point[0], point[1]))), points = [...outline, ...holes.flat()];
		const triangles = THREE.ShapeUtils.triangulateShape(contour, holeContours);
		for (const triangle of triangles) {
			const tri = triangle.map((index) => points[index]), overlap = intersectConvex(strip, tri);
			if (!overlap.length) continue;
			const projected = overlap.map((point) => (point[0] - axisA[0]) * ux + (point[1] - axisA[1]) * uz), lo = Math.max(0, Math.min(...projected)), hi = Math.min(length, Math.max(...projected));
			if (hi > lo) intervals.push([lo, hi]);
		}
	}
	intervals.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
	const merged = [];
	for (const interval of intervals) {
		const previous = merged.at(-1);
		if (previous && interval[0] <= previous[1]) previous[1] = Math.max(previous[1], interval[1]);
		else merged.push([...interval]);
	}
	return merged;
}
const turretWallKinds = /* @__PURE__ */ new Set([
	"staender",
	"fensterstaender",
	"strebe",
	"kopfband",
	"riegel",
	"bruestungsriegel",
	"sturzriegel",
	"gefach"
]);
const isCeilingBandObstacle = (mesh) => mesh.isMesh && (mesh.userData.kind === "treppe" || mesh.userData.kind === "kragbalken" || mesh.userData.turret === true && turretWallKinds.has(mesh.userData.kind));
const isStairClearanceRow = (row) => row.sourceKind == null || row.sourceKind === "treppe";
function actualCeilingClearanceBands(group, bottom, top, members) {
	if (!group?.isGroup || ![bottom, top].every(Number.isFinite) || !(top > bottom)) throw Error("Actual ceiling clearance needs a construction group and finite ceiling band");
	const rows = [];
	group.traverse((mesh) => {
		if (!isCeilingBandObstacle(mesh) || mesh.userData.kind === "kragbalken" && members.includes(mesh)) return;
		mesh.updateWorldMatrix(true, false);
		const bounds = new THREE.Box3().setFromObject(mesh, true);
		if (bounds.max.y <= bottom || bounds.min.y >= top) return;
		const band = actualFloorBandFootprints(mesh, bottom, top);
		if (band.exactConservation === true && band.bandVolumeM3 === 0 && mesh.userData.kind !== "treppe") return;
		if (band.exactConservation !== true || !(band.bandVolumeM3 > 0) || !Array.isArray(band.outlines) || !band.outlines.length) throw Error("Actual ceiling clearance has no complete positive source-band footprints " + (mesh.name || mesh.uuid));
		rows.push({
			source: mesh,
			sourceUuid: mesh.uuid,
			sourceGeometryUuid: mesh.geometry.uuid,
			sourceKind: mesh.userData?.kind ?? null,
			label: mesh.userData?.label ?? null,
			floorIdx: mesh.userData?.floorIdx ?? null,
			bandBottomY: bottom,
			bandTopY: top,
			bandVolumeM3: band.bandVolumeM3,
			sourceCellCount: band.positiveCells,
			sourceMatrixWorld: mesh.matrixWorld.toArray(),
			sourceBoundsMin: bounds.min.toArray(),
			sourceBoundsMax: bounds.max.toArray(),
			outlines: band.outlines.map((outline) => outline.map((point) => point.slice()))
		});
	});
	return rows;
}
function ceilingObstacleRecipeSignature(group, bottom, thickness) {
	const bands = [[bottom, bottom + thickness], [bottom - .03, bottom]], rows = [];
	group.updateMatrixWorld(true, true);
	group.traverse((mesh) => {
		if (!isCeilingBandObstacle(mesh)) return;
		mesh.updateWorldMatrix(true, false);
		const bounds = new THREE.Box3().setFromObject(mesh, true), active = bands.filter(([lo, hi]) => bounds.max.y > lo && bounds.min.y < hi);
		if (!active.length) return;
		const position = mesh.geometry?.attributes?.position, index = mesh.geometry?.index;
		if (!position || position.itemSize !== 3 || position.isInterleavedBufferAttribute || position.normalized) throw Error("A current ceiling obstacle has no complete ordinary position payload " + mesh.uuid);
		rows.push({
			uuid: mesh.uuid,
			geometryUuid: mesh.geometry.uuid,
			parentUuid: mesh.parent?.uuid ?? null,
			bands: active,
			matrixWorld: mesh.matrixWorld.toArray(),
			boundsMin: bounds.min.toArray(),
			boundsMax: bounds.max.toArray(),
			positionType: position.array.constructor.name,
			positions: Array.from(position.array),
			index: index ? {
				type: index.array.constructor.name,
				values: Array.from(index.array)
			} : null,
			drawRange: [mesh.geometry.drawRange.start, mesh.geometry.drawRange.count],
			groups: mesh.geometry.groups.map((row) => ({ ...row }))
		});
	});
	rows.sort((a, b) => a.uuid.localeCompare(b.uuid));
	return JSON.stringify(rows);
}
function ceilingRefreshRecipeSignature(group, { members, bottom, thickness, stockFitClearanceM, sharedContactDatum, sharedXZFrame }) {
	return JSON.stringify({
		memberSignature: memberSignature(members),
		stockFitClearanceM,
		sharedContactDatum: sharedContactDatum === true,
		sharedXZFrame: sharedXZFrame ?? null,
		clearanceObstacleSources: stockFitClearanceM > 0 ? ceilingObstacleRecipeSignature(group, bottom, thickness) : null
	});
}
function planCeilingInfill({ width, depth, members, holes = [], bottom, thickness, stockFitClearanceM = 0, actualStairPanelRows = [], actualStairBearerRows = [] }) {
	if (!Number.isFinite(stockFitClearanceM) || stockFitClearanceM < 0 || stockFitClearanceM > 25e-5) throw new Error("Ceiling stock fit is limited to its explicit 0.25 mm installation-clearance model");
	if (!Array.isArray(actualStairPanelRows) || !Array.isArray(actualStairBearerRows)) throw new Error("Actual stair ceiling-band obstacles need complete source rows");
	const cutGroups = members.map((m) => materialFootprints(m, bottom, bottom + thickness));
	const supportGroups = members.map((m) => materialFootprints(m, bottom - .03, bottom, true));
	const ledgeGroups = members.map((m) => materialFootprints(m, bottom - .03, bottom));
	if ([
		...cutGroups,
		...supportGroups,
		...ledgeGroups
	].some((s) => !s)) return {
		issue: "Einschubdecke: Balkenabbund oder Höhenbereich nicht verifiziert.",
		panels: [],
		bearers: []
	};
	const stocks = cutGroups.flat(), supportStocks = supportGroups.flat(), fitStocks = stockFitClearanceM === 0 ? stocks : cutGroups.flatMap((group, index) => group.flatMap((polygon) => ceilingStockFitProfiles(polygon, stockFitClearanceM, isNativeRimCarrier(members[index])))), fitBandRows = (rows) => rows.flatMap((row) => row.outlines.flatMap((outline) => stockFitClearanceM === 0 ? [outline] : ceilingStockFitProfiles(outline, stockFitClearanceM, !isStairClearanceRow(row)))), actualPanelCuts = actualStairPanelRows.flatMap((row) => row.outlines), fitPanelCuts = fitBandRows(actualStairPanelRows), actualBearerCuts = actualStairBearerRows.flatMap((row) => row.outlines), fitBearerCuts = fitBandRows(actualStairBearerRows), stairPanelRows = actualStairPanelRows.filter(isStairClearanceRow), stairBearerRows = actualStairBearerRows.filter(isStairClearanceRow), actualStairPanelFootprintCount = stairPanelRows.reduce((count, row) => count + row.outlines.length, 0), actualStairBearerFootprintCount = stairBearerRows.reduce((count, row) => count + row.outlines.length, 0), fitHoles = stockFitClearanceM === 0 ? holes : holes.map((hole) => ({
		x0: hole.x0 - stockFitClearanceM,
		x1: hole.x1 + stockFitClearanceM,
		z0: hole.z0 - stockFitClearanceM,
		z1: hole.z1 + stockFitClearanceM
	})), nominalPanels = stockFitClearanceM === 0 ? null : ceilingPanelPieces(width, depth, stocks, holes, actualPanelCuts), panels = stockFitClearanceM === 0 ? ceilingPanelPieces(width, depth, stocks, holes, actualPanelCuts) : ceilingProfilesFromOrientedLoops(subtractSpatialProfiles([rect(-width / 2, width / 2, -depth / 2, depth / 2)], [
		...fitStocks,
		...fitHoles.map((hole) => rect(hole.x0, hole.x1, hole.z0, hole.z1)),
		...fitPanelCuts
	])), fitSourceRows = stockFitClearanceM === 0 ? [] : members.map((mesh, index) => {
		mesh.updateWorldMatrix(true, false);
		const bounds = new THREE.Box3().setFromObject(mesh, true);
		return {
			source: mesh,
			sourceUuid: mesh.uuid,
			sourceGeometryUuid: mesh.geometry.uuid,
			sourceKind: mesh.userData?.kind ?? null,
			floorIdx: mesh.userData?.floorIdx ?? null,
			ceilingOf: mesh.userData?.ceilingOf ?? null,
			sourceMatrixWorld: mesh.matrixWorld.toArray(),
			sourceBoundsMin: bounds.min.toArray(),
			sourceBoundsMax: bounds.max.toArray(),
			actualFootprintCount: cutGroups[index].length
		};
	}), stairClearanceSourceRows = [...new Map([...actualStairPanelRows, ...actualStairBearerRows].map((row) => [row.sourceUuid, {
		source: row.source,
		sourceUuid: row.sourceUuid,
		sourceGeometryUuid: row.sourceGeometryUuid,
		sourceKind: row.sourceKind,
		label: row.label,
		floorIdx: row.floorIdx,
		sourceMatrixWorld: row.sourceMatrixWorld,
		sourceBoundsMin: row.sourceBoundsMin,
		sourceBoundsMax: row.sourceBoundsMax,
		panelBandM: actualStairPanelRows.find((item) => item.sourceUuid === row.sourceUuid) ? [actualStairPanelRows.find((item) => item.sourceUuid === row.sourceUuid).bandBottomY, actualStairPanelRows.find((item) => item.sourceUuid === row.sourceUuid).bandTopY] : null,
		bearerBandM: actualStairBearerRows.find((item) => item.sourceUuid === row.sourceUuid) ? [actualStairBearerRows.find((item) => item.sourceUuid === row.sourceUuid).bandBottomY, actualStairBearerRows.find((item) => item.sourceUuid === row.sourceUuid).bandTopY] : null,
		actualPanelFootprintCount: actualStairPanelRows.find((item) => item.sourceUuid === row.sourceUuid)?.outlines.length ?? 0,
		actualBearerFootprintCount: actualStairBearerRows.find((item) => item.sourceUuid === row.sourceUuid)?.outlines.length ?? 0
	}])).values()], fitReceipt = stockFitClearanceM === 0 ? null : {
		schema: "actual-ceiling-infill-current-stock-install-fit-v1",
		clearanceM: stockFitClearanceM,
		modelAssumption: "The full nominal 0.25 mm ceiling installation gap is reported as a diagnostic; its independent middle 0.15 mm band from 0.05 mm to 0.20 mm off the bound host face must remain open. Each supporting batten stays flush at its actual bearer face and receives 0.25 mm fit only at a positively crossing foreign lower-band timber; its full 24.75 mm panel-bearing strip is measured and an inner bearing core is required after at most 0.1 mm recession at both strip edges; walking-floor boards are unchanged.",
		sourceRows: fitSourceRows,
		sourceFootprintCount: stocks.length,
		offsetFootprintCount: fitStocks.length,
		openingCount: holes.length,
		openingBoundaryClearanceM: stockFitClearanceM,
		actualStairBandSourceRows: stairClearanceSourceRows.filter(isStairClearanceRow),
		actualStairPanelFootprintCount,
		offsetStairPanelFootprintCount: actualStairPanelFootprintCount,
		actualStairBearerFootprintCount,
		offsetStairBearerFootprintCount: actualStairBearerFootprintCount,
		turretWallClearanceSourceRows: stairClearanceSourceRows.filter((row) => !isStairClearanceRow(row)),
		bearerSideClearanceM: 0,
		bearerForeignCrossingClearanceM: stockFitClearanceM,
		bearerOpeningClearanceM: 0,
		bearerCoreEdgeRecessionM: ceilingBearerCoreEdgeRecessionM,
		bearerPhysicalOpenGapCoreM: [ceilingBearerGapCoreFromHostM, ceilingBearerGapCoreToHostM],
		nominalPanelAreaM2: ceilingPanelArea(nominalPanels),
		plannedPanelAreaM2: ceilingPanelArea(panels),
		installationGapAreaM2: ceilingPanelArea(nominalPanels) - ceilingPanelArea(panels)
	};
	let bearers = [], bearerJointRemovedAreaM2 = 0, bearerCandidateSourceAreaM2 = 0, bearerNonbearingWasteAreaM2 = 0, bearerEmittedAreaM2 = 0, bearerSourceRows = [], bearerProfileDispositionRows = [];
	if (stockFitClearanceM > 0) {
		const turretPanelCuts = fitBandRows(actualStairPanelRows.filter((row) => !isStairClearanceRow(row)));
		const base = rect(-width / 2, width / 2, -depth / 2, depth / 2), holeProfiles = [
			...holes.map((hole) => rect(hole.x0, hole.x1, hole.z0, hole.z1)),
			...fitBearerCuts,
			...turretPanelCuts
		], panelTriangles = panels.flatMap(ceilingProfileTriangleRows);
		for (let ownerIndex = 0; ownerIndex < supportGroups.length; ownerIndex++) {
			const owner = members[ownerIndex], data = owner.userData ?? {};
			if (data.kind === "fuellholz") continue;
			let axisA = Array.isArray(data.a) ? [data.a[0], data.a[2]] : null, axisB = Array.isArray(data.b) ? [data.b[0], data.b[2]] : null, axisSource = axisA && axisB ? "authored-a-b" : null;
			if (!axisSource) {
				const ownerBounds = new THREE.Box3().setFromObject(owner, true), beamAxis = sharedXZDeckBeamAxis(owner, ownerBounds);
				if (beamAxis?.axisSource === "axis-aligned-actual-bounds-center") {
					axisA = [ownerBounds.min.x, beamAxis.axisWorldZ];
					axisB = [ownerBounds.max.x, beamAxis.axisWorldZ];
					axisSource = beamAxis.axisSource;
				}
			}
			for (const [stockIndex, stock] of supportGroups[ownerIndex].entries()) for (let i = 0; i < stock.length; i++) {
				const a = stock[i], b = stock[(i + 1) % stock.length], length = Math.hypot(b[0] - a[0], b[1] - a[1]);
				const axisLength = axisA && axisB ? Math.hypot(axisB[0] - axisA[0], axisB[1] - axisA[1]) : 0;
				if (!(axisLength > 0) || Math.abs((b[0] - a[0]) * (axisB[1] - axisA[1]) - (b[1] - a[1]) * (axisB[0] - axisA[0])) > length * axisLength * 1e-8) continue;
				const orientation = Math.sign(ceilingInfillSignedArea(stock));
				if (!orientation) throw Error("Ceiling bearer host has a zero-area support profile");
				const nx = (b[1] - a[1]) / length * .025 * orientation, nz = -(b[0] - a[0]) / length * .025 * orientation;
				let strip = [
					b,
					a,
					[a[0] + nx, a[1] + nz],
					[b[0] + nx, b[1] + nz]
				];
				if (ceilingInfillSignedArea(strip) < 0) strip.reverse();
				const inside = intersectConvex(strip, base);
				if (!inside.length) continue;
				const panelIntervals = ceilingPanelBearingIntervals(inside, panels, axisA, axisB), axisUnit = [(axisB[0] - axisA[0]) / axisLength, (axisB[1] - axisA[1]) / axisLength], edgeStart = (a[0] - axisA[0]) * axisUnit[0] + (a[1] - axisA[1]) * axisUnit[1];
				for (const [intervalStart, intervalEnd] of panelIntervals) {
					const sideA = [a[0] + axisUnit[0] * (intervalStart - edgeStart), a[1] + axisUnit[1] * (intervalStart - edgeStart)], sideB = [a[0] + axisUnit[0] * (intervalEnd - edgeStart), a[1] + axisUnit[1] * (intervalEnd - edgeStart)], intervalStrip = [
						sideB,
						sideA,
						[sideA[0] + nx, sideA[1] + nz],
						[sideB[0] + nx, sideB[1] + nz]
					];
					if (ceilingInfillSignedArea(intervalStrip) < 0) intervalStrip.reverse();
					const insideInterval = intersectConvex(intervalStrip, base);
					if (!insideInterval.length) continue;
					const blockers = [...holeProfiles], foreignCutterSourceUuids = [];
					for (let blockerIndex = 0; blockerIndex < ledgeGroups.length; blockerIndex++) {
						const ownNativeStock = blockerIndex === ownerIndex && isNativeRimCarrier(owner);
						if (blockerIndex === ownerIndex && !ownNativeStock) continue;
						for (const blocker of ledgeGroups[blockerIndex]) {
							if (!intersectConvex(insideInterval, blocker).length) continue;
							if (ownNativeStock) blockers.push(blocker);
							else {
								blockers.push(...ceilingStockFitProfiles(blocker, stockFitClearanceM, isNativeRimCarrier(members[blockerIndex])));
								foreignCutterSourceUuids.push(members[blockerIndex].uuid);
							}
						}
					}
					const loops = blockers.length ? subtractSpatialProfiles([insideInterval], blockers) : [insideInterval];
					for (const sourceProfile of ceilingProfilesFromOrientedLoops(loops)) {
						const sourceArea = ceilingPanelArea([sourceProfile]), bounds = (profile) => ({
							x0: Math.min(...profile.outline.map((point) => point[0])),
							x1: Math.max(...profile.outline.map((point) => point[0])),
							z0: Math.min(...profile.outline.map((point) => point[1])),
							z1: Math.max(...profile.outline.map((point) => point[1]))
						}), sourceBounds = bounds(sourceProfile), prior = bearers.filter((previous) => {
							const previousBounds = bounds(previous);
							return previousBounds.x0 < sourceBounds.x1 && previousBounds.x1 > sourceBounds.x0 && previousBounds.z0 < sourceBounds.z1 && previousBounds.z1 > sourceBounds.z0;
						});
						if (prior.some((previous) => previous.holes.length)) throw Error("A ceiling bearer corner butt joint cannot subtract a prior source with an enclosed opening " + JSON.stringify({
							source: owner.uuid,
							prior: prior.map((row) => row.bearerSourceUuid)
						}));
						const priorOutlines = prior.map((previous) => previous.outline), jointCutters = [...sourceProfile.holes, ...priorOutlines], jointProfiles = ceilingProfilesFromOrientedLoops(jointCutters.length ? subtractSpatialProfiles([sourceProfile.outline], jointCutters) : [sourceProfile.outline]), retainedArea = ceilingPanelArea(jointProfiles), jointRemovedAreaM2 = Math.max(0, sourceArea - retainedArea);
						bearerCandidateSourceAreaM2 += sourceArea;
						bearerJointRemovedAreaM2 += jointRemovedAreaM2;
						let emittedAreaM2 = 0, plannedOffcutAreaM2 = 0;
						const sourcePlanRow = {
							sourceOwnerUuid: owner.uuid,
							sourceOwnerName: owner.name ?? null,
							sourceOwnerKind: data.kind ?? null,
							floorIdx: data.floorIdx ?? null,
							axisSource,
							sourceStockIndex: stockIndex,
							sourceEdgeIndex: i,
							panelBearingInterval: [intervalStart, intervalEnd],
							candidateSourceAreaM2: sourceArea,
							jointRemovedAreaM2,
							postJointAreaM2: retainedArea,
							priorJointSourceUuids: [...new Set(prior.map((row) => row.bearerSourceUuid))],
							foreignCutterSourceUuids: [...new Set(foreignCutterSourceUuids)],
							profileDispositions: []
						};
						const bearingNormal = [nx / .025, nz / .025], minimumPanelCoreWidthM = Math.max(0, .025 - stockFitClearanceM - 2 * ceilingBearerCoreEdgeRecessionM);
						for (const [profileIndex, profile] of jointProfiles.entries()) {
							const profileAreaM2 = ceilingPanelArea([profile]), contact = plannedCeilingBearerPanelContact(profile, panelTriangles, bearingNormal, sideA[0] * bearingNormal[0] + sideA[1] * bearingNormal[1]), disposition = contact.corePassed && minimumPanelCoreWidthM >= .02455 - 1e-12 ? "emit" : "planned-end-corner-offcut", reason = disposition === "emit" ? null : "post-joint profile has no independently planned positive panel-contact contour containing the fixed 24.55 mm host-datum core";
							const profileRow = {
								profileIndex,
								profileAreaM2,
								panelContactAreaM2: contact.areaM2,
								panelContactNormalSpanM: contact.normalSpanM,
								panelBearingCoreWidthM: contact.coreWidthM,
								panelContactProfileCount: contact.positiveContactProfileCount,
								disposition,
								reason
							};
							sourcePlanRow.profileDispositions.push(profileRow);
							bearerProfileDispositionRows.push({
								...sourcePlanRow,
								...profileRow
							});
							if (disposition === "emit") {
								emittedAreaM2 += profileAreaM2;
								bearers.push({
									...profile,
									bearerSourceUuid: owner.uuid,
									bearerSourceName: owner.name ?? null,
									bearerSourceKind: data.kind ?? null,
									bearerSourceFloorIdx: data.floorIdx ?? null,
									bearerSourceStockIndex: stockIndex,
									bearerSourceEdgeIndex: i,
									bearerSourceEdgeXZ: [sideA, sideB],
									bearerSourceNormalXZ: bearingNormal,
									bearerAxisXZ: [axisA, axisB],
									bearerAxisSource: axisSource,
									bearerRole: "longitudinal-side",
									bearerClearanceM: stockFitClearanceM,
									bearerWidthM: .025,
									bearerExpectedPanelWidthM: .025 - stockFitClearanceM,
									bearerPanelCoreWidthM: contact.coreWidthM,
									panelBearingContactAreaM2: contact.areaM2,
									panelBearingIntervalM: intervalEnd - intervalStart,
									panelBearingInterval: [intervalStart, intervalEnd],
									foreignCutterSourceUuids: [...new Set(foreignCutterSourceUuids)],
									bearerJointPriorSourceUuids: [...new Set(prior.map((row) => row.bearerSourceUuid))],
									bearerJointRemovedAreaM2
								});
							} else plannedOffcutAreaM2 += profileAreaM2;
						}
						bearerEmittedAreaM2 += emittedAreaM2;
						bearerNonbearingWasteAreaM2 += plannedOffcutAreaM2;
						sourcePlanRow.emittedAreaM2 = emittedAreaM2;
						sourcePlanRow.plannedEndCornerOffcutAreaM2 = plannedOffcutAreaM2;
						sourcePlanRow.disposition = emittedAreaM2 > 0 ? plannedOffcutAreaM2 > 0 ? "mixed-emission-and-planned-offcut" : "emit" : plannedOffcutAreaM2 > 0 ? "planned-end-corner-offcut" : "joint-removed";
						bearerSourceRows.push(sourcePlanRow);
					}
				}
			}
		}
	} else for (const stock of supportStocks) for (let i = 0; i < stock.length; i++) {
		const a = stock[i], b = stock[(i + 1) % stock.length], length = Math.hypot(b[0] - a[0], b[1] - a[1]);
		const nx = (b[1] - a[1]) / length * .025, nz = -(b[0] - a[0]) / length * .025;
		const strip = [
			b,
			a,
			[a[0] + nx, a[1] + nz],
			[b[0] + nx, b[1] + nz]
		];
		for (const panel of panels) {
			const overlap = intersectConvex(strip, panel);
			if (!overlap.length) continue;
			let parts = [overlap];
			for (const wood of [...ledgeGroups.flat(), ...actualBearerCuts]) parts = parts.flatMap((p) => subtractConvex(p, wood));
			for (const prior of bearers) parts = parts.flatMap((p) => subtractConvex(p, prior));
			bearers.push(...parts);
		}
	}
	const bearerMaterialLedger = stockFitClearanceM === 0 ? null : {
		schema: "planned-ceiling-bearer-panel-core-disposition-v1",
		modelAssumption: "Each post-joint positive profile is tested against independent current panel polygons. Profiles without a complete 24.55 mm normal bearing core are accounted before mesh emission as planned end/corner offcuts; no emitted Float32 body is removed or filtered.",
		minimumPanelCoreWidthM: .02455,
		panelCoreAreaGateM2: 1e-7,
		candidateSourceAreaM2: bearerCandidateSourceAreaM2,
		jointRemovedAreaM2: bearerJointRemovedAreaM2,
		plannedEndCornerOffcutAreaM2: bearerNonbearingWasteAreaM2,
		emittedAreaM2: bearerEmittedAreaM2,
		conservationResidualAreaM2: bearerCandidateSourceAreaM2 - (bearerJointRemovedAreaM2 + bearerNonbearingWasteAreaM2 + bearerEmittedAreaM2),
		sourceRows: bearerSourceRows,
		profileRows: bearerProfileDispositionRows,
		wholeHistoricalSourceParityClaim: false
	};
	if (bearerMaterialLedger && Math.abs(bearerMaterialLedger.conservationResidualAreaM2) > 1e-9) throw Error("Planned ceiling bearer source/joint/offcut/emission area ledger does not conserve " + JSON.stringify({ residualAreaM2: bearerMaterialLedger.conservationResidualAreaM2 }));
	if (fitReceipt) fitReceipt.bearerMaterialLedger = bearerMaterialLedger;
	return {
		panels,
		bearers,
		stocks,
		actualStairPanelFootprintCount,
		actualStairBearerFootprintCount,
		bearerJointRemovedAreaM2,
		bearerJointRemovedVolumeM3: bearerJointRemovedAreaM2 * .03,
		bearerMaterialLedger,
		...fitReceipt ? { fitReceipt } : {}
	};
}
function buildCeilingInfillPrism(outline, bottom, thickness, { top = bottom + thickness, sharedXZSourceFrame = null } = {}) {
	if (!Array.isArray(outline) || outline.length < 3 || !Number.isFinite(bottom) || !Number.isFinite(thickness) || thickness <= 0 || !Number.isFinite(top) || top <= bottom) throw Error("Invalid ceiling infill prism recipe");
	const sharedFrame = sharedXZSourceFrame ? assertSharedXZPartSourceFrame(sharedXZSourceFrame) : null;
	let ring = outline.map((p) => {
		if (!Array.isArray(p) || p.length !== 2) throw Error("Ceiling infill outline needs XZ points");
		const worldX = Math.fround(p[0]), worldZ = Math.fround(p[1]), local = sharedFrame ? sharedXZLocalPoint(p, sharedXZSourceFrame) : [worldX, worldZ], x = Math.fround(local[0]), z = Math.fround(local[1]);
		return {
			x,
			z,
			worldX,
			worldZ,
			lattice: [f32LatticeInteger(x), f32LatticeInteger(z)]
		};
	});
	if (ring.length > 1 && ring[0].lattice[0] === ring.at(-1).lattice[0] && ring[0].lattice[1] === ring.at(-1).lattice[1]) ring.pop();
	let changed = true;
	while (changed && ring.length >= 3) {
		changed = false;
		for (let i = 0; i < ring.length; i++) {
			const a = ring[(i + ring.length - 1) % ring.length], b = ring[i], c = ring[(i + 1) % ring.length];
			if (b.lattice[0] === a.lattice[0] && b.lattice[1] === a.lattice[1] || b.lattice[0] === c.lattice[0] && b.lattice[1] === c.lattice[1] || cross2Lattice(a.lattice, b.lattice, c.lattice) === 0n && pointOnLatticeSegment(b.lattice, a.lattice, c.lattice)) {
				ring.splice(i, 1);
				changed = true;
				break;
			}
		}
	}
	if (ring.length < 3 || new Set(ring.map((p) => p.lattice.join(","))).size !== ring.length) throw Error("Ceiling infill authored boundary collapsed at Float32 precision " + JSON.stringify({
		floorIdx: sharedXZSourceFrame?.floorIdx ?? null,
		worldOutline: outline,
		localOutline: ring.map((p) => [p.x, p.z]),
		frameBounds: sharedXZSourceFrame ? {
			x0: sharedXZSourceFrame.x0,
			x1: sharedXZSourceFrame.x1,
			z0: sharedXZSourceFrame.z0,
			z1: sharedXZSourceFrame.z1
		} : null
	}));
	for (let i = 0; i < ring.length; i++) for (let j = i + 1; j < ring.length; j++) {
		if (j === i || j === (i + 1) % ring.length || i === (j + 1) % ring.length) continue;
		if (segmentsIntersectLattice(ring[i].lattice, ring[(i + 1) % ring.length].lattice, ring[j].lattice, ring[(j + 1) % ring.length].lattice)) throw Error("Ceiling infill authored boundary self-intersects at Float32 precision");
	}
	let area2 = ring.reduce((sum, p, i) => sum + p.lattice[0] * ring[(i + 1) % ring.length].lattice[1] - p.lattice[1] * ring[(i + 1) % ring.length].lattice[0], 0n);
	if (area2 === 0n) throw Error("Ceiling infill authored boundary has no positive area");
	if (area2 < 0n) {
		ring.reverse();
		area2 = -area2;
	}
	const capTriangles = THREE.ShapeUtils.triangulateShape(ring.map((p) => new THREE.Vector2(p.x, p.z)), []).map((indices) => {
		const tri = indices.map((i) => ring[i].lattice), signed = cross2Lattice(tri[0], tri[1], tri[2]);
		if (signed === 0n) throw Error("Ceiling infill cap triangulation produced an exact zero-area triangle");
		if (signed < 0n) [indices[1], indices[2]] = [indices[2], indices[1]];
		return indices;
	});
	if (!capTriangles.length) throw Error("Ceiling infill authored boundary could not be triangulated");
	let triangulatedArea2 = 0n;
	const latticeTriangles = capTriangles.map((indices) => {
		const tri = indices.map((i) => ring[i].lattice), signed = cross2Lattice(tri[0], tri[1], tri[2]);
		triangulatedArea2 += signed;
		return tri;
	});
	if (triangulatedArea2 !== area2) throw Error("Ceiling infill cap triangles do not cover the complete authored boundary");
	for (let i = 0; i < latticeTriangles.length; i++) for (let j = 0; j < i; j++) if (trianglesOverlapPositiveLattice(latticeTriangles[i], latticeTriangles[j])) throw Error("Ceiling infill cap triangles overlap with positive area");
	const y0 = Math.fround(bottom), y1 = Math.fround(top);
	if (!(y1 > y0)) throw Error("Ceiling infill extrusion collapsed at Float32 precision");
	const capPositions = [], capUvs = [], sidePositions = [], sideUvs = [];
	const addTriangle = (positions, uvs, points, tex) => {
		for (let i = 0; i < 3; i++) {
			positions.push(points[i][0], points[i][1], points[i][2]);
			uvs.push(tex[i][0], tex[i][1]);
		}
	};
	for (const indices of capTriangles) {
		const points = indices.map((i) => ring[i]), bottomPoints = points.map((p) => [
			p.x,
			y0,
			p.z
		]), topPoints = [
			points[0],
			points[2],
			points[1]
		].map((p) => [
			p.x,
			y1,
			p.z
		]), uv = points.map((p) => [sharedFrame ? p.worldX : p.x, sharedFrame ? p.worldZ : p.z]);
		addTriangle(capPositions, capUvs, bottomPoints, uv);
		addTriangle(capPositions, capUvs, topPoints, [
			uv[0],
			uv[2],
			uv[1]
		]);
	}
	for (let i = 0; i < ring.length; i++) {
		const a = ring[i], b = ring[(i + 1) % ring.length], dx = b.worldX - a.worldX, dz = b.worldZ - a.worldZ, u0 = Math.abs(dx) >= Math.abs(dz) ? sharedFrame ? a.worldX : a.x : sharedFrame ? a.worldZ : a.z, u1 = Math.abs(dx) >= Math.abs(dz) ? sharedFrame ? b.worldX : b.x : sharedFrame ? b.worldZ : b.z, a0 = [
			a.x,
			y0,
			a.z
		], a1 = [
			a.x,
			y1,
			a.z
		], b0 = [
			b.x,
			y0,
			b.z
		], b1 = [
			b.x,
			y1,
			b.z
		];
		addTriangle(sidePositions, sideUvs, [
			a0,
			a1,
			b1
		], [
			[u0, thickness],
			[u0, 0],
			[u1, 0]
		]);
		addTriangle(sidePositions, sideUvs, [
			a0,
			b1,
			b0
		], [
			[u0, thickness],
			[u1, 0],
			[u1, thickness]
		]);
	}
	const geometry = new THREE.BufferGeometry(), positions = [...capPositions, ...sidePositions], uvs = [...capUvs, ...sideUvs];
	geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
	geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
	geometry.addGroup(0, capPositions.length / 3, 0);
	geometry.addGroup(capPositions.length / 3, sidePositions.length / 3, 1);
	geometry.computeVertexNormals();
	geometry.computeBoundingBox();
	geometry.computeBoundingSphere();
	geometry.type = "ExtrudeGeometry";
	geometry.parameters = {
		shapes: new THREE.Shape(ring.map((p) => new THREE.Vector2(p.x, p.z))),
		options: {
			depth: thickness,
			bevelEnabled: false
		}
	};
	return geometry;
}
function buildCeilingInfillPrismWithHoles(outline, holes, bottom, thickness, { top = bottom + thickness, sharedXZSourceFrame = null } = {}) {
	if (!Array.isArray(outline) || outline.length < 3 || !Array.isArray(holes) || !Number.isFinite(bottom) || !Number.isFinite(thickness) || thickness <= 0 || !Number.isFinite(top) || top <= bottom) throw Error("Invalid ceiling infill panel-with-holes recipe");
	if (holes.some((hole) => !Array.isArray(hole) || hole.length < 3 || !hole.every((point) => pointInCeilingProfile(point, outline)))) throw Error("Ceiling infill panel has an unbound or exterior hole contour");
	const sharedFrame = sharedXZSourceFrame ? assertSharedXZPartSourceFrame(sharedXZSourceFrame) : null;
	const makeRing = (polygon, orientation) => {
		let ring = polygon.map((p) => {
			if (!Array.isArray(p) || p.length !== 2 || !p.every(Number.isFinite)) throw Error("Ceiling infill contour needs finite XZ points");
			const worldX = Math.fround(p[0]), worldZ = Math.fround(p[1]), local = sharedFrame ? sharedXZLocalPoint(p, sharedXZSourceFrame) : [worldX, worldZ], x = Math.fround(local[0]), z = Math.fround(local[1]);
			return {
				x,
				z,
				worldX,
				worldZ,
				lattice: [f32LatticeInteger(x), f32LatticeInteger(z)]
			};
		});
		if (ring.length > 1 && ring[0].lattice[0] === ring.at(-1).lattice[0] && ring[0].lattice[1] === ring.at(-1).lattice[1]) ring.pop();
		let changed = true;
		while (changed && ring.length >= 3) {
			changed = false;
			for (let i = 0; i < ring.length; i++) {
				const a = ring[(i + ring.length - 1) % ring.length], b = ring[i], c = ring[(i + 1) % ring.length];
				if (b.lattice[0] === a.lattice[0] && b.lattice[1] === a.lattice[1] || b.lattice[0] === c.lattice[0] && b.lattice[1] === c.lattice[1] || cross2Lattice(a.lattice, b.lattice, c.lattice) === 0n && pointOnLatticeSegment(b.lattice, a.lattice, c.lattice)) {
					ring.splice(i, 1);
					changed = true;
					break;
				}
			}
		}
		const signed = ring.reduce((sum, p, i) => sum + p.lattice[0] * ring[(i + 1) % ring.length].lattice[1] - p.lattice[1] * ring[(i + 1) % ring.length].lattice[0], 0n);
		if (ring.length < 3 || new Set(ring.map((p) => p.lattice.join(","))).size !== ring.length || signed === 0n) throw Error("Ceiling infill contour collapsed at Float32 precision " + JSON.stringify({
			worldOutline: polygon,
			localOutline: ring.map((p) => [p.x, p.z])
		}));
		if (orientation > 0 && signed < 0n || orientation < 0 && signed > 0n) ring.reverse();
		for (let i = 0; i < ring.length; i++) for (let j = i + 1; j < ring.length; j++) {
			if (j === i || j === (i + 1) % ring.length || i === (j + 1) % ring.length) continue;
			if (segmentsIntersectLattice(ring[i].lattice, ring[(i + 1) % ring.length].lattice, ring[j].lattice, ring[(j + 1) % ring.length].lattice)) throw Error("Ceiling infill contour self-intersects at Float32 precision");
		}
		return ring;
	};
	const rings = [makeRing(outline, 1), ...holes.map((hole) => makeRing(hole, -1))], allPoints = rings.flat(), targetArea2 = rings.reduce((sum, ring) => sum + ring.reduce((area, p, i) => area + p.lattice[0] * ring[(i + 1) % ring.length].lattice[1] - p.lattice[1] * ring[(i + 1) % ring.length].lattice[0], 0n), 0n);
	if (targetArea2 <= 0n) throw Error("Ceiling infill panel-with-holes has no positive area after Float32 source mapping");
	const contour = rings[0].map((p) => new THREE.Vector2(p.x, p.z)), holeContours = rings.slice(1).map((ring) => ring.map((p) => new THREE.Vector2(p.x, p.z))), capTriangles = THREE.ShapeUtils.triangulateShape(contour, holeContours).map((indices) => {
		const tri = indices.map((i) => allPoints[i].lattice), signed = cross2Lattice(tri[0], tri[1], tri[2]);
		if (signed === 0n) throw Error("Ceiling infill cap triangulation produced an exact zero-area triangle");
		if (signed < 0n) [indices[1], indices[2]] = [indices[2], indices[1]];
		return indices;
	});
	if (!capTriangles.length) throw Error("Ceiling infill panel-with-holes could not be triangulated");
	let triangulatedArea2 = 0n;
	const latticeTriangles = capTriangles.map((indices) => {
		const tri = indices.map((i) => allPoints[i].lattice), signed = cross2Lattice(tri[0], tri[1], tri[2]);
		triangulatedArea2 += signed;
		return tri;
	});
	if (triangulatedArea2 !== targetArea2) throw Error("Ceiling infill cap triangles do not cover the complete outer-minus-holes profile");
	for (let i = 0; i < latticeTriangles.length; i++) for (let j = 0; j < i; j++) if (trianglesOverlapPositiveLattice(latticeTriangles[i], latticeTriangles[j])) throw Error("Ceiling infill cap triangles overlap with positive area");
	const y0 = Math.fround(bottom), y1 = Math.fround(top);
	if (!(y1 > y0)) throw Error("Ceiling infill extrusion collapsed at Float32 precision");
	const capPositions = [], capUvs = [], sidePositions = [], sideUvs = [], addTriangle = (positions, uvs, points, tex) => {
		for (let i = 0; i < 3; i++) {
			positions.push(points[i][0], points[i][1], points[i][2]);
			uvs.push(tex[i][0], tex[i][1]);
		}
	};
	for (const indices of capTriangles) {
		const points = indices.map((i) => allPoints[i]), bottomPoints = points.map((p) => [
			p.x,
			y0,
			p.z
		]), topPoints = [
			points[0],
			points[2],
			points[1]
		].map((p) => [
			p.x,
			y1,
			p.z
		]), uv = points.map((p) => [sharedFrame ? p.worldX : p.x, sharedFrame ? p.worldZ : p.z]);
		addTriangle(capPositions, capUvs, bottomPoints, uv);
		addTriangle(capPositions, capUvs, topPoints, [
			uv[0],
			uv[2],
			uv[1]
		]);
	}
	for (const ring of rings) for (let i = 0; i < ring.length; i++) {
		const a = ring[i], b = ring[(i + 1) % ring.length], dx = b.worldX - a.worldX, dz = b.worldZ - a.worldZ, u0 = Math.abs(dx) >= Math.abs(dz) ? sharedFrame ? a.worldX : a.x : sharedFrame ? a.worldZ : a.z, u1 = Math.abs(dx) >= Math.abs(dz) ? sharedFrame ? b.worldX : b.x : sharedFrame ? b.worldZ : b.z, a0 = [
			a.x,
			y0,
			a.z
		], a1 = [
			a.x,
			y1,
			a.z
		], b0 = [
			b.x,
			y0,
			b.z
		], b1 = [
			b.x,
			y1,
			b.z
		];
		addTriangle(sidePositions, sideUvs, [
			a0,
			a1,
			b1
		], [
			[u0, thickness],
			[u0, 0],
			[u1, 0]
		]);
		addTriangle(sidePositions, sideUvs, [
			a0,
			b1,
			b0
		], [
			[u0, thickness],
			[u1, 0],
			[u1, thickness]
		]);
	}
	const geometry = new THREE.BufferGeometry(), positions = [...capPositions, ...sidePositions], uvs = [...capUvs, ...sideUvs], shape = new THREE.Shape(contour);
	for (const hole of holeContours) {
		const path = new THREE.Path();
		path.setFromPoints(hole);
		shape.holes.push(path);
	}
	geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
	geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
	geometry.addGroup(0, capPositions.length / 3, 0);
	geometry.addGroup(capPositions.length / 3, sidePositions.length / 3, 1);
	geometry.computeVertexNormals();
	geometry.computeBoundingBox();
	geometry.computeBoundingSphere();
	geometry.type = "ExtrudeGeometry";
	geometry.parameters = {
		shapes: shape,
		options: {
			depth: thickness,
			bevelEnabled: false
		}
	};
	return geometry;
}
function legacyCeilingInfillPrism(outline, bottom, thickness) {
	const shape = new THREE.Shape(outline.map((p) => new THREE.Vector2(...p))), geometry = new THREE.ExtrudeGeometry(shape, {
		depth: thickness,
		bevelEnabled: false
	});
	geometry.rotateX(Math.PI / 2);
	geometry.translate(0, bottom + thickness, 0);
	return geometry;
}
function buildCeilingInfill(kit, options) {
	const stockFitClearanceM = options.stockFitClearanceM ?? 0;
	const { width, depth, bottom, thickness, members, holes, material, timberMaterial, floorIdx, register = true, sharedContactDatum = false, sharedXZSourceFrame = null } = options, frame = sharedXZSourceFrame ? assertSharedXZSourceFrame(sharedXZSourceFrame) : null;
	if (frame && sharedXZSourceFrame.floorIdx !== floorIdx) throw Error("Shared ceiling-infill frame belongs to a different floor");
	const registrationKey = options.registrationKey ?? `floor-${floorIdx}-job-${kit.ceilingInfillJobs?.length ?? 0}`, buildPrism = (outline, y, height, top, partFrame, profileHoles = []) => sharedContactDatum || partFrame ? profileHoles.length ? buildCeilingInfillPrismWithHoles(outline, profileHoles, y, height, {
		...top === void 0 ? {} : { top },
		...partFrame ? { sharedXZSourceFrame: partFrame } : {}
	}) : buildCeilingInfillPrism(outline, y, height, {
		...top === void 0 ? {} : { top },
		...partFrame ? { sharedXZSourceFrame: partFrame } : {}
	}) : legacyCeilingInfillPrism(outline, y, height), installFrame = (mesh, partFrame) => {
		if (!partFrame) return;
		mesh.matrixAutoUpdate = false;
		mesh.matrix.fromArray(partFrame.matrixWorld);
		mesh.matrixWorldNeedsUpdate = true;
		mesh.userData.sharedXZSourceFrame = partFrame;
	}, derivePartFrame = (outline) => frame ? deriveSharedXZPartSourceFrame(sharedXZSourceFrame, outline, members) : null;
	const start = kit.group.children.length;
	kit.group.updateMatrixWorld(true);
	const actualStairPanelRows = stockFitClearanceM > 0 ? options.actualStairPanelRows ?? actualCeilingClearanceBands(kit.group, bottom, bottom + thickness, members) : [], actualStairBearerRows = stockFitClearanceM > 0 ? options.actualStairBearerRows ?? actualCeilingClearanceBands(kit.group, bottom - .03, bottom, members) : [], plan = planCeilingInfill({
		width,
		depth,
		members,
		holes,
		bottom,
		thickness,
		stockFitClearanceM,
		actualStairPanelRows,
		actualStairBearerRows
	});
	if (plan.issue) {
		(kit.group.userData.constructionIssues ??= []).push(plan.issue);
		return plan;
	}
	for (const [index, panelProfile] of plan.panels.entries()) {
		const profile = Array.isArray(panelProfile) ? {
			outline: panelProfile,
			holes: []
		} : panelProfile, partFrame = derivePartFrame(profile.outline, "panel");
		let geometry;
		try {
			geometry = buildPrism(profile.outline, bottom, thickness, void 0, partFrame, profile.holes);
		} catch (error) {
			throw new Error(`Ceiling infill panel floor ${floorIdx} part ${index} (stockFit=${stockFitClearanceM}; fittedFootprints=${plan.fitReceipt?.offsetFootprintCount ?? 0}; installationGapAreaM2=${plan.fitReceipt?.installationGapAreaM2 ?? 0}): ${error.message}`, { cause: error });
		}
		const panel = new THREE.Mesh(geometry, material);
		if (sharedContactDatum || frame) panel.name = `ceiling-infill-${registrationKey}-panel-${index}`;
		installFrame(panel, partFrame);
		kit.add(panel, {
			kind: "einschub",
			label: "Einschubfeld",
			floorIdx,
			ceilingOf: floorIdx,
			noPick: true,
			noShadow: true
		});
	}
	for (const [index, bearerProfile] of plan.bearers.entries()) {
		const profile = Array.isArray(bearerProfile) ? {
			outline: bearerProfile,
			holes: []
		} : bearerProfile, partFrame = derivePartFrame(profile.outline, "bearer");
		let geometry;
		try {
			geometry = buildPrism(profile.outline, bottom - .03, .03, bottom, partFrame, profile.holes);
		} catch (error) {
			throw new Error(`Ceiling infill bearer floor ${floorIdx} part ${index} source=${profile.bearerSourceName ?? profile.bearerSourceUuid ?? "legacy"} kind=${profile.bearerSourceKind ?? "unknown"} stock=${profile.bearerSourceStockIndex ?? "unknown"} edge=${profile.bearerSourceEdgeIndex ?? "unknown"} role=${profile.bearerRole ?? "unclassified"} foreign=${JSON.stringify(profile.foreignCutterSourceUuids ?? [])}: ${error.message}`, { cause: error });
		}
		const bearer = new THREE.Mesh(geometry, timberMaterial);
		if (sharedContactDatum || frame) bearer.name = `ceiling-infill-${registrationKey}-support-${index}`;
		installFrame(bearer, partFrame);
		const sourceOwner = members.find((mesh) => mesh.uuid === profile.bearerSourceUuid) ?? null, fittedBearing = Number.isFinite(profile.bearerClearanceM) && profile.bearerClearanceM > 0;
		if (fittedBearing && (!sourceOwner || !Array.isArray(profile.bearerSourceEdgeXZ) || !Array.isArray(profile.bearerSourceNormalXZ))) throw Error(`Fitted ceiling bearer floor ${floorIdx} part ${index} lost its actual source-side frame`);
		kit.add(bearer, {
			kind: "auflageleiste",
			label: "Einschub-Auflagerleiste",
			floorIdx,
			ceilingOf: floorIdx,
			noPick: true,
			...fittedBearing ? {
				bearingSourceUuid: sourceOwner.uuid,
				bearingSourceName: sourceOwner.name ?? null,
				bearingSourceFloorIdx: sourceOwner.userData?.floorIdx ?? null,
				bearingSourceKind: sourceOwner.userData?.kind ?? null,
				bearingSourceEdgeXZ: profile.bearerSourceEdgeXZ.map((point) => point.slice()),
				bearingSourceNormalXZ: profile.bearerSourceNormalXZ.slice(),
				bearingRole: profile.bearerRole,
				bearingClearanceM: profile.bearerClearanceM,
				bearingWidthM: profile.bearerWidthM,
				bearingExpectedPanelWidthM: profile.bearerExpectedPanelWidthM,
				panelBearingIntervalM: profile.panelBearingIntervalM
			} : {}
		});
		if (fittedBearing) {
			sourceOwner.updateWorldMatrix(true, false);
			bearer.updateWorldMatrix(true, false);
			ceilingBearerSupportBindings.set(bearer, {
				schema: "source-bound-ceiling-bearer-side-and-panel-fit-v1",
				group: kit.group,
				source: sourceOwner,
				sourceParent: sourceOwner.parent,
				sourceFingerprint: supportedRailMeshFingerprint(sourceOwner),
				bearerFingerprint: supportedRailMeshFingerprint(bearer),
				floorIdx,
				registrationKey,
				edgeXZ: profile.bearerSourceEdgeXZ.map((point) => point.slice()),
				normalXZ: profile.bearerSourceNormalXZ.slice(),
				clearanceM: profile.bearerClearanceM,
				widthM: profile.bearerWidthM,
				expectedPanelWidthM: profile.bearerExpectedPanelWidthM,
				panelBearingIntervalM: profile.panelBearingIntervalM
			});
		}
	}
	if (register) {
		(kit.ceilingInfillJobs ??= []).push({
			registrationKey,
			options: {
				...options,
				actualStairPanelRows,
				actualStairBearerRows,
				registrationKey
			},
			parts: kit.group.children.slice(start),
			memberSignature: memberSignature(members),
			refreshRecipeSignature: null
		});
		ceilingInfillKitByGroup.set(kit.group, kit);
	}
	return plan;
}
function refreshCeilingInfills(kit, { includeTransferMembers = false, sharedContactDatum = false, stockFitClearanceM = null, floorIdx = null } = {}) {
	if (!kit?.group?.isGroup || !Array.isArray(kit.ceilingInfillJobs)) throw new Error("Ceiling infill refresh needs registered jobs and a construction Group");
	if (floorIdx !== null && (!Number.isInteger(floorIdx) || floorIdx < 0)) throw new Error("Ceiling infill refresh floor index must be a nonnegative integer");
	const group = kit.group, report = [], pending = [], createdParts = /* @__PURE__ */ new Set();
	group.updateWorldMatrix(true, true);
	const hadIssues = Object.prototype.hasOwnProperty.call(group.userData, "constructionIssues"), issuesRef = group.userData.constructionIssues, issuesSnapshot = Array.isArray(issuesRef) ? issuesRef.slice() : null;
	const hadPickables = Object.prototype.hasOwnProperty.call(kit, "pickables"), pickablesRef = kit.pickables, pickablesSnapshot = Array.isArray(pickablesRef) ? pickablesRef.slice() : null;
	const rollback = () => {
		for (const part of createdParts) part.removeFromParent();
		const liveGeometries = /* @__PURE__ */ new Set();
		group.traverse((node) => {
			if (node.isMesh && node.geometry) liveGeometries.add(node.geometry);
		});
		const discardedGeometries = /* @__PURE__ */ new Set();
		for (const part of createdParts) if (part.geometry && !liveGeometries.has(part.geometry)) discardedGeometries.add(part.geometry);
		for (const geometry of discardedGeometries) geometry.dispose();
		if (hadIssues) {
			if (Array.isArray(issuesRef)) {
				issuesRef.splice(0, issuesRef.length, ...issuesSnapshot);
				group.userData.constructionIssues = issuesRef;
			} else group.userData.constructionIssues = issuesRef;
		} else delete group.userData.constructionIssues;
		if (hadPickables) {
			if (Array.isArray(pickablesRef)) {
				pickablesRef.splice(0, pickablesRef.length, ...pickablesSnapshot);
				kit.pickables = pickablesRef;
			} else kit.pickables = pickablesRef;
		} else delete kit.pickables;
	};
	try {
		for (const job of kit.ceilingInfillJobs) {
			const o = job.options;
			if (floorIdx !== null && o.floorIdx !== floorIdx) continue;
			const members = group.children.filter((m) => {
				const d = m.userData;
				const additionalBandMember = includeTransferMembers && ["deckenbalken", "fuellholz"].includes(d.kind) && (d.floorIdx === o.floorIdx || d.ceilingOf === o.floorIdx);
				if (!m.isMesh || !(d.joist || ["stichbalken", "gratstichbalken"].includes(d.kind) || additionalBandMember || d.turretGratPlan || d.turretSidePlan || d.turretOuterPlan || d.turretJoistPlan || d.turretReturnPlan)) return false;
				const b = new THREE.Box3().setFromObject(m);
				return b.min.y <= o.bottom + 1e-6 && b.max.y >= o.bottom + o.thickness - 1e-6;
			});
			const signature = memberSignature(members), effectiveStockFitClearanceM = stockFitClearanceM ?? o.stockFitClearanceM ?? 0, effectiveSharedContactDatum = sharedContactDatum === true, sharedFrameRequested = effectiveSharedContactDatum || o.sharedXZSourceFrame, sharedFrameMembers = members.filter((mesh) => mesh.userData?.kind === "deckenbalken" && mesh.userData?.floorIdx === o.floorIdx), sharedXZFrame = sharedFrameRequested ? sharedFrameMembers.length === 1 && !o.sharedXZSourceFrame ? null : deriveSharedXZSourceFrame(members, o.floorIdx) : null, recipeSignature = ceilingRefreshRecipeSignature(group, {
				members,
				bottom: o.bottom,
				thickness: o.thickness,
				stockFitClearanceM: effectiveStockFitClearanceM,
				sharedContactDatum: effectiveSharedContactDatum,
				sharedXZFrame
			});
			const untouchedLegacyRegistration = job.refreshRecipeSignature === null && stockFitClearanceM === null && !includeTransferMembers && !effectiveSharedContactDatum && !o.sharedContactDatum && !o.sharedXZSourceFrame && (o.stockFitClearanceM ?? 0) === 0;
			if (signature === job.memberSignature && (recipeSignature === job.refreshRecipeSignature || untouchedLegacyRegistration)) continue;
			const actualStairPanelRows = effectiveStockFitClearanceM > 0 ? actualCeilingClearanceBands(group, o.bottom, o.bottom + o.thickness, members) : [], actualStairBearerRows = effectiveStockFitClearanceM > 0 ? actualCeilingClearanceBands(group, o.bottom - .03, o.bottom, members) : [], refreshedOptions = {
				...o,
				members,
				actualStairPanelRows,
				actualStairBearerRows,
				registrationKey: job.registrationKey,
				register: false,
				sharedContactDatum: effectiveSharedContactDatum,
				stockFitClearanceM: effectiveStockFitClearanceM,
				sharedXZSourceFrame: sharedXZFrame
			};
			const before = new Set(group.children);
			let plan;
			try {
				plan = buildCeilingInfill(kit, refreshedOptions);
			} finally {
				for (const child of group.children) if (!before.has(child)) createdParts.add(child);
			}
			if (plan.issue) throw new Error(`Ceiling infill refresh failed for floor ${o.floorIdx}: ${plan.issue.message ?? String(plan.issue)}`);
			const newParts = group.children.filter((child) => !before.has(child));
			pending.push({
				job,
				o,
				members,
				signature,
				sharedXZFrame,
				refreshedOptions,
				recipeSignature,
				newParts,
				previousParts: [...job.parts || []]
			});
			report.push({
				floorIdx: o.floorIdx,
				registrationKey: job.registrationKey,
				previousMembers: o.members.length,
				members: members.length,
				panels: plan.panels.length,
				bearers: plan.bearers.length,
				actualStairPanelFootprintCount: plan.actualStairPanelFootprintCount ?? 0,
				actualStairBearerFootprintCount: plan.actualStairBearerFootprintCount ?? 0,
				issue: null,
				stockFitClearanceM: effectiveStockFitClearanceM,
				installationGapAreaM2: plan.fitReceipt?.installationGapAreaM2 ?? 0,
				fitSourceCount: plan.fitReceipt?.sourceRows.length ?? 0,
				bearerMaterialLedger: plan.bearerMaterialLedger ?? null,
				previousParts: [...job.parts || []],
				currentParts: [...newParts],
				currentMembers: [...members]
			});
		}
	} catch (error) {
		rollback();
		throw error;
	}
	const oldParts = new Set(pending.flatMap((row) => row.previousParts));
	if (Array.isArray(kit.pickables)) {
		for (let i = kit.pickables.length - 1; i >= 0; i--) if (oldParts.has(kit.pickables[i])) kit.pickables.splice(i, 1);
	}
	for (const part of oldParts) part.removeFromParent();
	for (const row of pending) {
		row.job.parts = row.newParts;
		const { register, ...storedOptions } = row.refreshedOptions;
		row.job.options = {
			...storedOptions,
			members: row.members,
			sharedContactDatum: row.refreshedOptions.sharedContactDatum,
			stockFitClearanceM: row.refreshedOptions.stockFitClearanceM,
			sharedXZSourceFrame: row.sharedXZFrame
		};
		row.job.memberSignature = row.signature;
		row.job.refreshRecipeSignature = row.recipeSignature;
	}
	const liveGeometries = /* @__PURE__ */ new Set();
	group.traverse((node) => {
		if (node.isMesh && node.geometry) liveGeometries.add(node.geometry);
	});
	const retiredGeometries = /* @__PURE__ */ new Set();
	for (const part of oldParts) if (part.geometry && !liveGeometries.has(part.geometry)) retiredGeometries.add(part.geometry);
	for (const geometry of retiredGeometries) geometry.dispose();
	return report;
}
function railGeometryFingerprint(geometry) {
	const shapes = geometry.parameters?.shapes, authoring = shapes ? {
		shapes: (Array.isArray(shapes) ? shapes : [shapes]).map((s) => s.toJSON()),
		options: geometry.parameters.options
	} : null;
	return JSON.stringify({
		attributes: Object.entries(geometry.attributes).map(([name, a]) => [
			name,
			a.array.constructor.name,
			a.itemSize,
			a.normalized,
			Array.from(a.array)
		]),
		index: geometry.index ? [geometry.index.array.constructor.name, Array.from(geometry.index.array)] : null,
		groups: geometry.groups,
		drawRange: [geometry.drawRange.start, String(geometry.drawRange.count)],
		authoring
	});
}
function railSourceFingerprint(mesh) {
	mesh.updateWorldMatrix(true, false);
	const m = mesh.material, material = m ? {
		uuid: m.uuid,
		type: m.type,
		color: m.color?.toArray(),
		emissive: m.emissive?.toArray(),
		roughness: m.roughness,
		metalness: m.metalness,
		opacity: m.opacity,
		transparent: m.transparent,
		alphaTest: m.alphaTest,
		side: m.side,
		depthWrite: m.depthWrite,
		depthTest: m.depthTest,
		flatShading: m.flatShading,
		vertexColors: m.vertexColors,
		textures: Object.entries(m).filter(([, v]) => v?.isTexture).map(([key, v]) => [key, v.uuid]),
		data: m.userData
	} : null;
	return JSON.stringify({
		uuid: mesh.uuid,
		name: mesh.name,
		parent: mesh.parent?.uuid,
		matrix: mesh.matrixWorld.toArray(),
		geometry: railGeometryFingerprint(mesh.geometry),
		material,
		data: mesh.userData
	});
}
function supportedMaterialFingerprint(material) {
	const rows = Array.isArray(material) ? material : [material], textureFields = [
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
		"roughnessMap",
		"specularMap",
		"matcap"
	], vector = (value) => value?.toArray?.() ?? null;
	return JSON.stringify(rows.map((row) => row ? {
		uuid: row.uuid,
		type: row.type,
		name: row.name,
		visible: row.visible,
		transparent: row.transparent,
		opacity: row.opacity,
		alphaTest: row.alphaTest,
		side: row.side,
		depthWrite: row.depthWrite,
		depthTest: row.depthTest,
		colorWrite: row.colorWrite,
		blending: row.blending,
		blendSrc: row.blendSrc,
		blendDst: row.blendDst,
		blendEquation: row.blendEquation,
		premultipliedAlpha: row.premultipliedAlpha,
		toneMapped: row.toneMapped,
		vertexColors: row.vertexColors,
		flatShading: row.flatShading,
		wireframe: row.wireframe,
		roughness: row.roughness,
		metalness: row.metalness,
		emissiveIntensity: row.emissiveIntensity,
		ior: row.ior,
		specularIntensity: row.specularIntensity,
		clearcoat: row.clearcoat,
		clearcoatRoughness: row.clearcoatRoughness,
		sheen: row.sheen,
		sheenRoughness: row.sheenRoughness,
		transmission: row.transmission,
		thickness: row.thickness,
		attenuationDistance: row.attenuationDistance,
		color: vector(row.color),
		emissive: vector(row.emissive),
		specular: vector(row.specular),
		normalScale: vector(row.normalScale),
		textures: Object.fromEntries(textureFields.map((key) => {
			const value = row[key];
			return [key, value?.isTexture ? {
				uuid: value.uuid,
				version: value.version,
				mapping: value.mapping,
				channel: value.channel,
				wrapS: value.wrapS,
				wrapT: value.wrapT,
				magFilter: value.magFilter,
				minFilter: value.minFilter,
				anisotropy: value.anisotropy,
				format: value.format,
				type: value.type,
				colorSpace: value.colorSpace,
				flipY: value.flipY,
				rotation: value.rotation,
				offset: vector(value.offset),
				repeat: vector(value.repeat),
				center: vector(value.center),
				matrix: value.matrix?.toArray?.() ?? null
			} : null];
		})),
		userData: row.userData
	} : null));
}
const supportedRailMeshFingerprint = (mesh) => JSON.stringify({
	mesh: railSourceFingerprint(mesh),
	material: supportedMaterialFingerprint(mesh.material)
});
function ceilingBearingPolygonArea(polygon) {
	return Math.abs(ceilingInfillSignedArea(polygon));
}

//#endregion
export { buildCeilingInfill, buildCeilingInfillPrism, buildCeilingInfillPrismWithHoles, planCeilingInfill, refreshCeilingInfills };