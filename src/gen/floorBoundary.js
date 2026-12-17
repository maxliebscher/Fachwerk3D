import { intersectConvex, subtractConvex } from "./perimeterFill.js";
import { decomposeActualMeshConvexCells, exactConvexCellPlanes, partitionConvexCellsByPlaneTools } from "./machinedStock.js";
import { offsetSpatialProfiles, spatialOverlapVolume, spatialRecipeFromMesh, spatialStock, validateSpatialNativePhysicalComponents } from "./spatialStock.js";
import { topTriangles } from "./turretFloorCover.js";
import { physicalFloorMeshes } from "./floorCoverage.js";
import * as T from "three";

//#region ../src/gen/floorBoundary.js
const area = (p) => p.reduce((s, a, i) => {
	const b = p[(i + 1) % p.length];
	return s + a[0] * b[1] - a[1] * b[0];
}, 0) / 2;
function positiveAabbIntersection(a, b) {
	return a.min.x < b.max.x && a.max.x > b.min.x && a.min.y < b.max.y && a.max.y > b.min.y && a.min.z < b.max.z && a.max.z > b.min.z;
}
const actualFloorCompoundBodies = /* @__PURE__ */ new WeakMap();
const actualNativePhysicalComponentBodies = /* @__PURE__ */ new WeakMap();
function exactPositiveVolume(value) {
	if (typeof value !== "string") throw Error("Exact actual floor pair volume is not rational");
	const parts = value.split("/");
	if (parts.length !== 2 || !/^[-+]?\d+$/.test(parts[0]) || !/^\d+$/.test(parts[1]) || BigInt(parts[1]) <= 0n) throw Error("Exact actual floor pair volume is malformed");
	return BigInt(parts[0]) > 0n;
}
function actualNativePhysicalComponentCells(source) {
	const receipt = source.userData?.spatialNativePhysicalComponents;
	if (!receipt) throw Error("Oriel closure is missing its native physical-component roster");
	source.updateWorldMatrix(true, false, true);
	const certificate = validateSpatialNativePhysicalComponents(source, receipt), binding = source.userData?.orielWallClosurePlan;
	if (source.name !== "oriel-wall-closure" || binding?.schema !== "oriel-wall-closure-plan-v1" || !binding.signature || !binding.actualSignature || binding.nativePhysicalComponentsSignature !== certificate.signature || binding.nativePhysicalComponentsBindingSignature !== receipt.binding.signature) throw Error("Oriel closure plan binding does not certify this exact physical-component roster");
	let ancestor = source.parent, ownerBinding = null;
	while (ancestor) {
		if (ancestor.userData?.orielWallClosurePlan) {
			ownerBinding = ancestor.userData.orielWallClosurePlan;
			break;
		}
		ancestor = ancestor.parent;
	}
	if (!ownerBinding || JSON.stringify(ownerBinding) !== JSON.stringify(binding)) throw Error("Oriel closure assembly owner lost its matching component-bound plan fingerprint");
	const position = source.geometry.attributes.position, index = source.geometry.index, drawCount = index?.count ?? position?.count, drawRange = source.geometry.drawRange;
	if (drawRange.start !== 0 || drawRange.count !== Infinity && drawRange.count !== drawCount || drawCount !== certificate.triangleCount * 3) throw Error("Oriel closure draw range omits physical-component triangles");
	const cached = actualNativePhysicalComponentBodies.get(source.geometry);
	if (cached?.bindingSignature === receipt.binding.signature) return {
		cells: cached.cells,
		exactSourceVolumeConserved: true,
		nativeComponentAudit: cached.audit
	};
	const components = [];
	for (const component of certificate.components) {
		const positions = new Float32Array(component.triangleCount * 9);
		for (let localTriangle = 0; localTriangle < component.triangleCount; localTriangle++) {
			const ordinal = component.triangleOrdinals[localTriangle];
			if (!Number.isInteger(ordinal) || ordinal < 0 || ordinal >= certificate.triangleCount) throw Error("Oriel native component roster references a missing actual triangle");
			for (let corner = 0; corner < 3; corner++) {
				const sourceIndex = ordinal * 3 + corner, vertex = index ? index.getX(sourceIndex) : sourceIndex;
				for (let axis = 0; axis < 3; axis++) positions[localTriangle * 9 + corner * 3 + axis] = position.getComponent(vertex, axis);
			}
		}
		const geometry = new T.BufferGeometry();
		geometry.setAttribute("position", new T.BufferAttribute(positions, 3));
		geometry.computeBoundingBox();
		geometry.computeBoundingSphere();
		const mesh = new T.Mesh(geometry, Array.isArray(source.material) ? source.material[0] : source.material);
		mesh.name = `${source.name}::${component.id}`;
		mesh.matrixAutoUpdate = false;
		mesh.matrix.copy(source.matrixWorld);
		mesh.updateMatrixWorld(true);
		let decomposition;
		try {
			decomposition = decomposeActualMeshConvexCells(mesh, { maximumCells: 2e4 });
		} finally {
			geometry.dispose();
		}
		if (!decomposition.exactSourceVolumeConserved || !(decomposition.sourceVolumeM3 > 0) || decomposition.sourceTriangleCount !== component.triangleCount) throw Error("Actual Oriel native component failed its independent complete positive shell audit " + component.id);
		components.push({
			id: component.id,
			triangleCount: component.triangleCount,
			exactVolumeM3: decomposition.exactSourceVolumeM3,
			cells: decomposition.cells
		});
	}
	const pairRows = [];
	for (let a = 0; a < components.length; a++) for (let b = a + 1; b < components.length; b++) {
		const left = components[a], right = components[b], partition = partitionConvexCellsByPlaneTools(left.cells, right.cells.map((cell, index) => ({
			id: `${right.id}::cell-${index}`,
			planes: exactConvexCellPlanes(cell)
		})), {
			exactPlanar: true,
			maximumCells: 2e4
		});
		if (!partition.exactConservation || partition.conservationErrorM3 !== 0 || !Number.isFinite(partition.removedVolumeM3) || partition.removedVolumeM3 < 0 || exactPositiveVolume(partition.exactRemovedM3)) throw Error("Actual Oriel native physical components have unresolved or positive pair overlap " + left.id + "/" + right.id);
		pairRows.push({
			a: left.id,
			b: right.id,
			exactOverlapM3: partition.exactRemovedM3,
			removedVolumeM3: partition.removedVolumeM3,
			exactConservation: partition.exactConservation
		});
	}
	const cells = components.flatMap((row) => row.cells), audit = {
		schema: "oriel-wall-closure-actual-native-component-audit-v1",
		triangleCount: certificate.triangleCount,
		componentCount: components.length,
		components: components.map(({ id, triangleCount, exactVolumeM3 }) => ({
			id,
			triangleCount,
			exactVolumeM3
		})),
		pairRows,
		exactSourceVolumeConserved: components.every((row) => row.exactVolumeM3),
		strictPositiveActualShells: true,
		noPositiveComponentPairOverlap: true
	};
	actualNativePhysicalComponentBodies.set(source.geometry, {
		bindingSignature: receipt.binding.signature,
		cells,
		audit
	});
	return {
		cells,
		exactSourceVolumeConserved: true,
		nativeComponentAudit: audit
	};
}
function actualFloorCells(source) {
	if (!source?.isMesh) {
		const rows = physicalFloorMeshes(source).map(actualFloorCells);
		return {
			cells: rows.flatMap((r) => r.cells),
			exactSourceVolumeConserved: rows.every((r) => r.exactSourceVolumeConserved)
		};
	}
	source.updateWorldMatrix(true, false);
	if (source.userData?.spatialNativePhysicalComponents?.schema === "spatial-native-physical-components-v1") return actualNativePhysicalComponentCells(source);
	const geometry = source.geometry, compound = source.userData.floorCompound ?? geometry?.userData.floorCompound;
	if (!compound) return decomposeActualMeshConvexCells(source);
	const p = geometry?.attributes?.position, index = geometry?.index, count = (index?.count ?? p?.count) / 3;
	if (compound.version !== 1 || compound.source !== "floorBoundaryGeometries authored closed floor prisms" || !Array.isArray(compound.bodies) || !compound.bodies.length || compound.triangleCount !== count || !Number.isInteger(count) || p?.array?.constructor !== Float32Array || p.itemSize !== 3 || p.normalized) throw Error("Incomplete authored floor compound physical roster");
	if (geometry.drawRange.start !== 0 || geometry.drawRange.count !== Infinity && geometry.drawRange.count !== count * 3) throw Error("Actual floor compound draw range omits physical boundary triangles");
	let end = 0;
	for (const body of compound.bodies) {
		if (body.triangleStart !== end || !Number.isInteger(body.triangleCount) || body.triangleCount <= 0) throw Error("Floor compound has missing or overlapping triangle ranges");
		end += body.triangleCount;
	}
	if (end !== count) throw Error("Floor compound omits actual triangles");
	const materials = Array.isArray(source.material) ? source.material : [source.material];
	if (!materials.length || materials.some((m) => m !== materials[0])) throw Error("Actual floor compound requires one original material");
	const signature = JSON.stringify({
		positions: Array.from(p.array),
		index: index ? Array.from(index.array) : null,
		compound
	}), old = actualFloorCompoundBodies.get(geometry);
	let cached = old;
	if (!old || old.signature !== signature) {
		const parts = compound.bodies.map((body) => {
			const positions = new Float32Array(body.triangleCount * 9);
			for (let i = 0; i < body.triangleCount * 3; i++) {
				const vertex = index ? index.getX(body.triangleStart * 3 + i) : body.triangleStart * 3 + i;
				positions[i * 3] = p.getX(vertex);
				positions[i * 3 + 1] = p.getY(vertex);
				positions[i * 3 + 2] = p.getZ(vertex);
			}
			const g = new T.BufferGeometry();
			g.setAttribute("position", new T.BufferAttribute(positions, 3));
			const mesh = new T.Mesh(g, materials[0]);
			mesh.matrixAutoUpdate = false;
			return mesh;
		});
		if (old) old.parts.forEach((m) => m.geometry.dispose());
		cached = {
			signature,
			parts
		};
		actualFloorCompoundBodies.set(geometry, cached);
	}
	const cells = [];
	for (const mesh of cached.parts) {
		mesh.material = materials[0];
		mesh.name = source.name + "-actual-physical-body";
		mesh.matrix.copy(source.matrixWorld);
		mesh.matrixWorld.copy(source.matrixWorld);
		mesh.matrixWorldNeedsUpdate = false;
		const decomposition = decomposeActualMeshConvexCells(mesh);
		if (!decomposition.exactSourceVolumeConserved) throw Error("Actual floor body decomposition did not conserve its complete source");
		cells.push(...decomposition.cells);
	}
	return {
		cells,
		exactSourceVolumeConserved: true
	};
}
function measureActualFloorToolOverlap(floor, tool) {
	let source, obstacle, phase = "floor";
	try {
		source = actualFloorCells(floor);
		phase = "tool";
		obstacle = actualFloorCells(tool);
	} catch (error) {
		error.actualFloorToolOverlap = {
			phase,
			floor,
			tool,
			floorGeometry: floor.geometry,
			toolGeometry: tool.geometry,
			floorMatrixWorld: floor.matrixWorld.clone(),
			toolMatrixWorld: tool.matrixWorld.clone()
		};
		throw error;
	}
	if (!source.exactSourceVolumeConserved || !obstacle.exactSourceVolumeConserved) throw Error("Incomplete actual floor/tool decomposition");
	const measured = partitionConvexCellsByPlaneTools(source.cells, obstacle.cells.map((cell, i) => ({
		id: "actual-floor-tool-cell-" + i,
		planes: exactConvexCellPlanes(cell)
	})), { exactPlanar: true });
	if (!measured.exactConservation || measured.conservationErrorM3 !== 0 || !Number.isFinite(measured.removedVolumeM3) || measured.removedVolumeM3 < 0) throw Error("Actual floor/tool material intersection is unresolved");
	return {
		value: measured.removedVolumeM3,
		method: "complete exact actual floor/tool cells",
		exactRemovedM3: measured.exactRemovedM3,
		sourceCells: source.cells.length,
		toolCells: obstacle.cells.length,
		exactConservation: true,
		...source.nativeComponentAudit ? { sourceNativeComponentAudit: source.nativeComponentAudit } : {},
		...obstacle.nativeComponentAudit ? { toolNativeComponentAudit: obstacle.nativeComponentAudit } : {}
	};
}
function mergeConvex(pieces) {
	const hull = (points) => {
		const p = [...new Map(points.map((v) => [v.join(","), v])).values()].sort((a, b) => a[0] - b[0] || a[1] - b[1]), cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
		const chain = (pts) => {
			const h = [];
			for (const v of pts) {
				while (h.length > 1 && cross(h.at(-2), h.at(-1), v) <= 0) h.pop();
				h.push(v);
			}
			return h.slice(0, -1);
		};
		return [...chain(p), ...chain([...p].reverse())];
	};
	const cellSize = 1e-10, cell = (v) => v.map((x) => Math.floor(x / cellSize));
	const indexed = pieces.every((p) => p.every((v) => cell(v).every(Number.isSafeInteger)));
	let changed = true;
	while (changed) {
		changed = false;
		const cells = /* @__PURE__ */ new Map();
		if (indexed) for (let i = 0; i < pieces.length; i++) for (const v of pieces[i]) {
			const key = cell(v).join(",");
			if (!cells.has(key)) cells.set(key, /* @__PURE__ */ new Set());
			cells.get(key).add(i);
		}
		outer: for (let i = 0; i < pieces.length; i++) {
			const candidates = /* @__PURE__ */ new Set();
			if (indexed) for (const v of pieces[i]) {
				const [x, z] = cell(v);
				for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) for (const j of cells.get(`${x + dx},${z + dz}`) ?? []) if (j > i) candidates.add(j);
			}
			else for (let j = i + 1; j < pieces.length; j++) candidates.add(j);
			for (const j of [...candidates].sort((a, b) => a - b)) {
				const a = pieces[i], b = pieces[j];
				if (!a.some((v) => b.some((w) => Math.hypot(v[0] - w[0], v[1] - w[1]) < 1e-10))) continue;
				const h = hull([...a, ...b]);
				if (Math.abs(area(h) - area(a) - area(b)) > 1e-12) continue;
				pieces[i] = h;
				pieces.splice(j, 1);
				changed = true;
				break outer;
			}
		}
	}
	return pieces;
}
function actualFloorBandFootprints(mesh, bottom, top, { continuousHeight = false } = {}) {
	if (!Number.isFinite(bottom) || !Number.isFinite(top) || !(top > bottom)) throw Error("Actual floor band needs two ordered finite planes");
	const source = decomposeActualMeshConvexCells(mesh), band = partitionConvexCellsByPlaneTools(source.cells, [{
		id: "below-floor-band",
		planes: [{
			normal: [
				0,
				1,
				0
			],
			distance: bottom
		}]
	}, {
		id: "above-floor-band",
		planes: [{
			normal: [
				0,
				-1,
				0
			],
			distance: -top
		}]
	}], { exactPlanar: true });
	if (!band.exactConservation || band.conservationErrorM3 !== 0) throw Error("Actual floor-band material partition is unresolved");
	const hull = (vertices) => {
		const points = [...new Map(vertices.map((p) => [[p[0], p[2]].join(","), [p[0], p[2]]])).values()].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
		const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
		const chain = (values) => {
			const out = [];
			for (const p of values) {
				while (out.length > 1 && cross(out.at(-2), out.at(-1), p) <= 0) out.pop();
				out.push(p);
			}
			return out.slice(0, -1);
		};
		const outline = [...chain(points), ...chain([...points].reverse())];
		const twiceArea = outline.slice(1, -1).reduce((sum, point, i) => sum + cross(outline[0], point, outline[i + 2]), 0);
		return twiceArea > 0 ? outline : twiceArea < 0 ? outline.reverse() : null;
	};
	return {
		outlines: band.cells.flatMap((cell) => {
			const vertices = cell.flat();
			if (!continuousHeight) {
				const outline = hull(vertices);
				if (!outline) throw Error("Positive actual floor-band cell has no representable complete footprint");
				return [outline];
			}
			const low = hull(vertices.filter((point) => point[1] === bottom)), high = hull(vertices.filter((point) => point[1] === top));
			if (!low || !high) return [];
			const common = intersectConvex(low, high);
			return common.length >= 3 && Math.abs(area(common)) > 0 ? [common] : [];
		}),
		positiveCells: band.cells.length,
		sourceVolumeM3: band.sourceVolumeM3,
		bandVolumeM3: band.retainedVolumeM3,
		exactConservation: true
	};
}
function planFloorBoundary(floor, obstacles, { overlapByObstacle = null, exactBandProfiles = false, exactBandClearanceM = 0, boundLongSides = false } = {}) {
	if (!Number.isFinite(exactBandClearanceM) || exactBandClearanceM < 0 || exactBandClearanceM > 0 && !exactBandProfiles) throw Error("Finite positive clearance requires the actual exact floor-band profile");
	floor.updateWorldMatrix(true, false);
	const bounds = new T.Box3().setFromObject(floor), bottom = bounds.min.y, top = bounds.max.y, occupied = [], cutters = [];
	for (const mesh of obstacles) {
		mesh.updateWorldMatrix(true, false);
		if (!positiveAabbIntersection(bounds, new T.Box3().setFromObject(mesh))) continue;
		const overlap = overlapByObstacle?.get(mesh) ?? (exactBandProfiles ? measureActualFloorToolOverlap(floor, mesh).value : spatialOverlapVolume(floor, mesh));
		if (!Number.isFinite(overlap) || overlap < 0) throw new Error(`Invalid actual floor overlap for ${floor.name || floor.uuid} / ${mesh.name || mesh.uuid}`);
		if (overlap > 1e-9) cutters.push(mesh);
	}
	const yScale = 1 / (top - bottom);
	if (!Number.isFinite(yScale) || yScale <= 0) throw new Error(`Invalid floor clipping height: ${floor.name || floor.uuid}`);
	const localY = (top - bottom) * yScale;
	for (const mesh of cutters) {
		if (exactBandProfiles) {
			const band = actualFloorBandFootprints(mesh, bottom, top), id = mesh.name || mesh.uuid;
			for (const outline of band.outlines) {
				const profiles = exactBandClearanceM === 0 ? [outline] : offsetSpatialProfiles(outline, exactBandClearanceM);
				if (!profiles.length) throw Error(`Actual floor-band stock ${id} lost its clearance profile`);
				for (const profile of profiles) occupied.push({
					id,
					outline: profile,
					source: "complete-actual-convex-cells-clipped-to-floor-band"
				});
			}
			continue;
		}
		const cutterBounds = new T.Box3().setFromObject(mesh), sharedBounds = bounds.clone().intersect(cutterBounds);
		if (sharedBounds.isEmpty()) throw new Error(`Positive floor cutter lost its shared bounds: ${floor.name || floor.uuid} / ${mesh.name || mesh.uuid}`);
		const originX = (sharedBounds.min.x + sharedBounds.max.x) / 2, originZ = (sharedBounds.min.z + sharedBounds.max.z) / 2, cutterCenter = cutterBounds.getCenter(new T.Vector3());
		const band = {
			box: [
				cutterBounds.max.x - cutterBounds.min.x + 2,
				localY,
				cutterBounds.max.z - cutterBounds.min.z + 2
			],
			matrix: new T.Matrix4().makeTranslation(cutterCenter.x - originX, localY / 2, cutterCenter.z - originZ).toArray()
		};
		const recipe = spatialRecipeFromMesh(mesh), vertices = recipe.polyhedron.vertices;
		for (let i = 0; i < vertices.length; i += 3) {
			vertices[i] -= originX;
			vertices[i + 1] = (vertices[i + 1] - bottom) * yScale;
			vertices[i + 2] -= originZ;
		}
		let solid;
		try {
			solid = spatialStock({ intersection: [recipe, band] });
		} catch (error) {
			const measuredOverlap = overlapByObstacle?.get(mesh) ?? null;
			throw new Error(`Floor-band clipping failed for ${floor.name || floor.uuid} / ${mesh.name || mesh.uuid}; floorY=${bottom}..${top}, overlapM3=${measuredOverlap}, sharedBounds=${sharedBounds.min.toArray()}..${sharedBounds.max.toArray()}: ${error.message}`);
		}
		const g = solid.geometry, p = g.attributes.position, idx = g.index;
		const id = mesh.name || mesh.uuid;
		for (let i = 0; i < (idx?.count ?? p.count); i += 3) {
			let outline = [
				0,
				1,
				2
			].map((k) => {
				const v = new T.Vector3().fromBufferAttribute(p, idx ? idx.getX(i + k) : i + k);
				return [v.x + originX, v.z + originZ];
			});
			const a = area(outline);
			if (Math.abs(a) <= 1e-10) continue;
			if (a < 0) outline.reverse();
			occupied.push({
				id,
				outline
			});
		}
		g.dispose();
	}
	let pieces = mergeConvex(topTriangles(floor).map((t) => t.outline));
	for (const cut of occupied) pieces = pieces.flatMap((p) => subtractConvex(p, cut.outline, { boundLongSides }));
	pieces = mergeConvex(pieces);
	const frameOrigin = floor.userData.floorBoundaryFrameOrigin;
	return {
		id: floor.name || floor.uuid,
		floorBottom: bottom,
		floorTop: top,
		pieces,
		occupied,
		...frameOrigin ? { frameOrigin: [...frameOrigin] } : {}
	};
}
function applyFloorBoundaryMetricUv(geometry, origin = [
	0,
	0,
	0
]) {
	const p = geometry.attributes.position, n = geometry.attributes.normal, uv = [];
	if (!p || !n || p.count !== n.count || origin.length !== 3 || !origin.every(Number.isFinite)) throw Error("Floor UVs need complete authored vertices, flat normals and origin");
	for (let i = 0; i < p.count; i++) {
		const x = p.getX(i) + origin[0], y = p.getY(i) + origin[1], z = p.getZ(i) + origin[2], nx = Math.abs(n.getX(i)), ny = Math.abs(n.getY(i)), nz = Math.abs(n.getZ(i));
		uv.push(...ny >= nx && ny >= nz ? [x, z] : nx >= nz ? [z, y] : [x, y]);
	}
	geometry.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
	return geometry;
}
function floorRectangle(ring) {
	if (ring.length !== 4) return null;
	const axes = [0, 1].map((axis) => [...new Set(ring.map((point) => point[axis]))].sort((a, b) => a - b));
	if (axes.some((values) => values.length !== 2) || new Set(ring.map((point) => point.join(","))).size !== 4) return null;
	if (ring.some((point, i) => point[0] !== ring[(i + 1) % 4][0] && point[1] !== ring[(i + 1) % 4][1])) return null;
	if (ring.reduce((sum, point, i) => sum + (point[0] - axes[0][0]) * (ring[(i + 1) % 4][1] - axes[1][0]) - (point[1] - axes[1][0]) * (ring[(i + 1) % 4][0] - axes[0][0]), 0) <= 0) return null;
	return axes;
}
function restoreFloorRectangleRing(axes) {
	const [[x0, x1], [z0, z1]] = axes;
	return [
		[x0, z0],
		[x1, z0],
		[x1, z1],
		[x0, z1]
	];
}
function repartitionInteriorFloorRectangles(sourcePieces, origin) {
	const offsets = [origin[0], origin[2]];
	const collapsed = (interval, axis) => Math.fround(interval[0] - offsets[axis]) === Math.fround(interval[1] - offsets[axis]);
	const pieces = sourcePieces.slice();
	for (let index = 0; index < pieces.length; index++) {
		const narrow = floorRectangle(pieces[index]);
		if (!narrow) continue;
		const axis = narrow.findIndex(collapsed);
		if (axis < 0) continue;
		const along = 1 - axis;
		if (collapsed(narrow[along], along)) continue;
		for (let other = 0; other < pieces.length; other++) {
			if (other === index) continue;
			const neighbor = floorRectangle(pieces[other]);
			if (!neighbor || neighbor.some(collapsed)) continue;
			const [start, end] = narrow[along], [first, last] = neighbor[along];
			if (start < first || end > last) continue;
			const [min, max] = narrow[axis], [neighborMin, neighborMax] = neighbor[axis];
			if (max !== neighborMin && min !== neighborMax) continue;
			const expanded = neighbor.map((interval) => interval.slice());
			expanded[axis] = [Math.min(min, neighborMin), Math.max(max, neighborMax)];
			expanded[along] = [start, end];
			const spare = [[first, start], [end, last]].filter(([a, b]) => a < b);
			if (spare.some((interval) => collapsed(interval, along))) continue;
			pieces[index] = restoreFloorRectangleRing(expanded);
			if (spare.length) {
				const remainder = ([a, b]) => restoreFloorRectangleRing(neighbor.map((interval, dim) => dim === along ? [a, b] : interval));
				pieces[other] = remainder(spare[0]);
				if (spare.length === 2) pieces.push(remainder(spare[1]));
			} else {
				pieces.splice(other, 1);
				if (other < index) index--;
			}
			break;
		}
	}
	return pieces;
}
function floorBoundaryGeometries(plan, { worldYDatum = false, repartitionRectangles = false } = {}) {
	const points = plan.pieces.flat();
	if (!points.length) return [];
	const centeredOrigin = [
		(Math.min(...points.map((p) => p[0])) + Math.max(...points.map((p) => p[0]))) / 2,
		plan.floorBottom,
		(Math.min(...points.map((p) => p[1])) + Math.max(...points.map((p) => p[1]))) / 2
	], requestedOrigin = plan.frameOrigin ? [...plan.frameOrigin] : centeredOrigin;
	if (requestedOrigin.length !== 3 || !requestedOrigin.every(Number.isFinite) || requestedOrigin[1] !== plan.floorBottom) throw new Error("Invalid final floor local frame origin");
	const origin = worldYDatum ? [
		requestedOrigin[0],
		0,
		requestedOrigin[2]
	] : requestedOrigin;
	const pieces = repartitionRectangles ? repartitionInteriorFloorRectangles(plan.pieces, origin) : plan.pieces;
	const view = /* @__PURE__ */ new DataView(/* @__PURE__ */ new ArrayBuffer(4)), grid = (value) => {
		view.setFloat32(0, value, false);
		const bits = view.getUint32(0, false), exponent = bits >>> 23 & 255, fraction = bits & 8388607;
		if (exponent === 255) throw Error("Nonfinite floor boundary vertex");
		const n = exponent ? BigInt(8388608 | fraction) << BigInt(exponent - 1) : BigInt(fraction);
		return bits >>> 31 ? -n : n;
	}, quantized = pieces.map((ring) => ring.map((p) => [Math.fround(p[0] - origin[0]), Math.fround(p[1] - origin[2])])), vertices = [...new Map(quantized.flat().map((p) => [p.join(","), {
		p,
		q: p.map(grid)
	}])).values()];
	return quantized.map((ring) => ring.flatMap((a, i) => {
		const b = ring[(i + 1) % ring.length], aq = a.map(grid), bq = b.map(grid), dx = bq[0] - aq[0], dz = bq[1] - aq[1], length2 = dx * dx + dz * dz;
		if (length2 === 0n) return [];
		const cuts = [{
			t: 0n,
			p: a
		}];
		for (const { p, q } of vertices) {
			const x = q[0] - aq[0], z = q[1] - aq[1], t = x * dx + z * dz;
			if (t <= 0n || t >= length2 || x * dz - z * dx !== 0n) continue;
			cuts.push({
				t,
				p
			});
		}
		cuts.sort((a, b) => a.t < b.t ? -1 : a.t > b.t ? 1 : 0);
		return cuts.filter((c, i) => !i || c.t !== cuts[i - 1].t).map((c) => c.p);
	})).map((ring) => {
		ring = ring.filter((p, i) => p[0] !== ring[(i + ring.length - 1) % ring.length][0] || p[1] !== ring[(i + ring.length - 1) % ring.length][1]);
		const q = ring.map((p) => p.map(grid)), cross = (a, b, c) => (q[b][0] - q[a][0]) * (q[c][1] - q[a][1]) - (q[b][1] - q[a][1]) * (q[c][0] - q[a][0]), twiceArea = q.reduce((sum, p, i) => sum + p[0] * q[(i + 1) % q.length][1] - p[1] * q[(i + 1) % q.length][0], 0n);
		if (ring.length < 3 || twiceArea <= 0n) throw Error("Positive floor piece collapsed or reversed in its Float32 frame");
		const pending = T.ShapeUtils.triangulateShape(ring.map((p) => new T.Vector2(...p)), []), caps = [];
		while (pending.length) {
			let triangle = pending.pop();
			if (cross(...triangle) < 0n) triangle = [
				triangle[0],
				triangle[2],
				triangle[1]
			];
			if (cross(...triangle) === 0n) continue;
			let split = false;
			for (let edge = 0; edge < 3 && !split; edge++) {
				const a = triangle[edge], b = triangle[(edge + 1) % 3], c = triangle[(edge + 2) % 3], dx = q[b][0] - q[a][0], dz = q[b][1] - q[a][1], length2 = dx * dx + dz * dz;
				let first = null;
				for (let i = 0; i < ring.length; i++) {
					if (triangle.includes(i) || cross(a, b, i) !== 0n) continue;
					const t = (q[i][0] - q[a][0]) * dx + (q[i][1] - q[a][1]) * dz;
					if (t > 0n && t < length2 && (!first || t < first.t)) first = {
						i,
						t
					};
				}
				if (first) {
					pending.push([
						a,
						first.i,
						c
					], [
						first.i,
						b,
						c
					]);
					split = true;
				}
			}
			if (!split) caps.push(triangle);
		}
		if (caps.reduce((sum, t) => sum + cross(...t), 0n) !== twiceArea) throw Error("Floor cap triangulation does not conserve its exact stored polygon area");
		const pos = [], idx = [], n = ring.length;
		for (const y of [plan.floorBottom, plan.floorTop]) for (const p of ring) pos.push(p[0], worldYDatum ? y : y - origin[1], p[1]);
		for (const [a, b, c] of caps) idx.push(a, b, c, n + a, n + c, n + b);
		for (let i = 0; i < n; i++) {
			const j = (i + 1) % n;
			idx.push(i, n + i, n + j, i, n + j, j);
		}
		const indexed = new T.BufferGeometry();
		indexed.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
		indexed.setIndex(idx);
		const geometry = indexed.toNonIndexed();
		indexed.dispose();
		geometry.computeVertexNormals();
		geometry.userData.floorBoundaryOrigin = origin;
		return applyFloorBoundaryMetricUv(geometry, origin);
	});
}

//#endregion
export { actualFloorBandFootprints, applyFloorBoundaryMetricUv, floorBoundaryGeometries, measureActualFloorToolOverlap, planFloorBoundary, positiveAabbIntersection };