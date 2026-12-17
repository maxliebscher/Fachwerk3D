import { subtractConvex } from "./perimeterFill.js";
import { offsetSpatialProfiles, spatialRecipeFromMesh, spatialStockInFrame } from "./spatialStock.js";
import * as THREE from "three";

//#region ../src/gen/floorCoverage.js
const signedArea = (p) => p.reduce((s, a, i) => {
	const b = p[(i + 1) % p.length];
	return s + a[0] * b[1] - b[0] * a[1];
}, 0) / 2;
const TURRET_FLOOR_WALL_FIT_M = 25e-5;
function actualTurretBoardBandProfiles(mesh, boardBox, bottom, top) {
	const center = boardBox.getCenter(new THREE.Vector3()), size = boardBox.getSize(new THREE.Vector3()), frame = new THREE.Matrix4().makeTranslation(center.x, (bottom + top) / 2, center.z), band = {
		box: [
			size.x + 2,
			top - bottom,
			size.z + 2
		],
		matrix: frame.toArray()
	}, result = spatialStockInFrame({ intersection: [spatialRecipeFromMesh(mesh, { preserveAffine: true }), band] }, frame.toArray()), p = result.geometry.attributes.position;
	try {
		const points = Array.from({ length: p.count }, (_, i) => [p.getX(i) + center.x, p.getZ(i) + center.z]), ordered = [...new Map(points.map((point) => [point.join(","), point])).values()].sort((a, b) => a[0] - b[0] || a[1] - b[1]), turn = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]), chain = (values) => {
			const out = [];
			for (const point of values) {
				while (out.length > 1 && turn(out.at(-2), out.at(-1), point) <= 0) out.pop();
				out.push(point);
			}
			return out.slice(0, -1);
		}, outline = [...chain(ordered), ...chain(ordered.slice().reverse())];
		if (outline.length < 3 || signedArea(outline) <= 0) throw Error("Der Turmwandanschluss hat keinen vollständigen tatsächlichen Grundriss: " + mesh.name);
		return offsetSpatialProfiles(outline, TURRET_FLOOR_WALL_FIT_M);
	} finally {
		result.geometry.dispose();
	}
}
function physicalFloorMeshes(source) {
	if (source?.isMesh) return [source];
	const ledger = source?.userData?.floorBodyGroup, rows = [];
	if (!source?.isObject3D || ledger?.version !== 1 || ledger.source !== "complete planned floor polygons in independent affine physical bodies" || ledger.logicalSource !== source.name) throw Error("Floor surface requires an actual mesh or a complete authored floor body group");
	source.traverse((node) => {
		if (node.isMesh) rows.push(node);
	});
	if (rows.length !== ledger.physicalBodies || new Set(rows.map((m) => m.name)).size !== rows.length || rows.some((m) => m.userData.logicalFloorSource !== source.name)) throw Error("Floor body group physical roster differs from its complete logical source");
	return rows;
}
function floorCoverage(meshes, rect, y, { heightTolerance = .015, maxPieces = 2048 } = {}) {
	return prepareFloorCoverage(meshes, y, {
		heightTolerance,
		maxPieces
	})(rect);
}
function prepareFloorCoverage(meshes, y, { heightTolerance = .015, maxPieces = 2048, normalDirection = 1 } = {}) {
	if (normalDirection !== 1 && normalDirection !== -1) throw new Error("Invalid bearing face direction");
	const surfaces = [];
	const tri = new THREE.Triangle(), normal = new THREE.Vector3();
	for (const mesh of [...new Set(meshes.flatMap(physicalFloorMeshes))]) {
		const orientation = Math.sign(mesh.matrixWorld.determinant());
		const pos = mesh.geometry?.attributes.position, idx = mesh.geometry?.index;
		if (!pos) continue;
		for (let i = 0, n = idx ? idx.count : pos.count; i + 2 < n; i += 3) {
			const { a, b, c } = tri;
			a.fromBufferAttribute(pos, idx ? idx.getX(i) : i).applyMatrix4(mesh.matrixWorld);
			if (Math.abs(a.y - y) > heightTolerance) continue;
			b.fromBufferAttribute(pos, idx ? idx.getX(i + 1) : i + 1).applyMatrix4(mesh.matrixWorld);
			if (Math.abs(b.y - y) > heightTolerance) continue;
			c.fromBufferAttribute(pos, idx ? idx.getX(i + 2) : i + 2).applyMatrix4(mesh.matrixWorld);
			if (Math.abs(c.y - y) > heightTolerance) continue;
			if (tri.getNormal(normal).y * orientation * normalDirection < .999) continue;
			const p = [
				[a.x, a.z],
				[b.x, b.z],
				[c.x, c.z]
			];
			if (signedArea(p) < 0) p.reverse();
			const area = Math.abs(signedArea(p));
			if (area < 1e-10) continue;
			surfaces.push({
				p,
				area,
				x0: Math.min(a.x, b.x, c.x),
				x1: Math.max(a.x, b.x, c.x),
				z0: Math.min(a.z, b.z, c.z),
				z1: Math.max(a.z, b.z, c.z)
			});
		}
	}
	surfaces.sort((a, b) => b.area - a.area);
	return (input) => {
		if (!input.outline && (![
			input.x0,
			input.x1,
			input.z0,
			input.z1,
			y
		].every(Number.isFinite) || input.x1 <= input.x0 || input.z1 <= input.z0)) return {
			covered: false,
			issue: "invalid-footprint",
			uncoveredArea: null
		};
		let outline = input.outline?.map((p) => [...p]) || [
			[input.x0, input.z0],
			[input.x1, input.z0],
			[input.x1, input.z1],
			[input.x0, input.z1]
		];
		if (outline.length < 3 || outline.some((p) => p.length !== 2 || !p.every(Number.isFinite)) || !Number.isFinite(y) || Math.abs(signedArea(outline)) < 1e-10) return {
			covered: false,
			issue: "invalid-footprint",
			uncoveredArea: null
		};
		if (signedArea(outline) < 0) outline.reverse();
		const rect = {
			x0: Math.min(...outline.map((p) => p[0])),
			x1: Math.max(...outline.map((p) => p[0])),
			z0: Math.min(...outline.map((p) => p[1])),
			z1: Math.max(...outline.map((p) => p[1]))
		};
		let uncovered = [outline];
		for (const s of surfaces) {
			if (s.x1 <= rect.x0 || s.x0 >= rect.x1 || s.z1 <= rect.z0 || s.z0 >= rect.z1) continue;
			uncovered = uncovered.flatMap((piece) => subtractConvex(piece, s.p));
			if (!uncovered.length) return {
				covered: true,
				uncoveredArea: 0,
				uncoveredPolygons: [],
				completeUncoveredPolygonCapture: true
			};
			if (uncovered.length > maxPieces) return {
				covered: false,
				issue: "coverage-complexity-limit",
				uncoveredArea: null
			};
		}
		const uncoveredArea = uncovered.reduce((sum, p) => sum + Math.abs(signedArea(p)), 0);
		return {
			covered: uncoveredArea <= 1e-7,
			uncoveredArea,
			uncoveredPolygons: uncovered,
			completeUncoveredPolygonCapture: true
		};
	};
}

//#endregion
export { actualTurretBoardBandProfiles, floorCoverage, physicalFloorMeshes, prepareFloorCoverage };