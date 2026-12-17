import { intersectConvex, subtractConvex } from "./perimeterFill.js";
import { topTriangles } from "./turretFloorCover.js";
import { actualTurretBoardBandProfiles, prepareFloorCoverage } from "./floorCoverage.js";
import { Box3, Vector3 } from "three";

//#region ../src/gen/turretFloorAudit.js
const signedArea = (p) => p.reduce((s, a, i) => {
	const b = p[(i + 1) % p.length];
	return s + a[0] * b[1] - a[1] * b[0];
}, 0) / 2;
const area = (p) => Math.abs(signedArea(p));
function auditTurretFloorCover(group, { plans = group.userData.turretFloorPlans || [] } = {}) {
	group.updateMatrixWorld(true);
	const meshes = [], sills = [], findings = [], floors = [];
	group.traverse((m) => {
		if (!m.isMesh) return;
		const d = m.userData;
		if (d.kind === "dielen" || d.kind === "wechselbalken" && d.upperTurretWalk === true && d.turretFloorKey) meshes.push(m);
		if (d.kind === "schwelle" && d.turret === true && d.roof !== true && d.macroWallJoinery?.schema === "source-authored-common-wall-owner-v1") sills.push({
			mesh: m,
			bounds: new Box3().setFromObject(m, true)
		});
	});
	const surfaces = meshes.flatMap((mesh) => topTriangles(mesh, { allLevels: true }).map((s) => ({
		...s,
		mesh
	})));
	for (const plan of plans) {
		const base = {
			key: plan.key,
			floorIdx: plan.floorIdx
		};
		if (!Number.isFinite(plan.floorTop) || !Array.isArray(plan.outline) || plan.outline.length < 3 || plan.outline.some((p) => !Array.isArray(p) || p.length !== 2 || !p.every(Number.isFinite)) || area(plan.outline) < 1e-10) {
			findings.push({
				...base,
				kind: "turret-floor-invalid-plan"
			});
			continue;
		}
		const boundary = signedArea(plan.outline) < 0 ? [...plan.outline].reverse() : plan.outline;
		const floorY = plan.floorTop, bandM = 1e-5, lo = floorY - bandM, hi = floorY + bandM, bounds = new Box3().setFromPoints(boundary.map(([x, z]) => new Vector3(x, floorY, z))), wallFootprintSources = [];
		bounds.min.y = lo;
		bounds.max.y = hi;
		let walking = [boundary];
		for (const row of sills) if (row.mesh.userData.floorIdx === plan.floorIdx && bounds.intersectsBox(row.bounds) && row.bounds.max.y > lo && row.bounds.min.y < hi) {
			for (const footprint of actualTurretBoardBandProfiles(row.mesh, bounds, lo, hi)) walking = walking.flatMap((outline) => subtractConvex(outline, footprint));
			wallFootprintSources.push(row.mesh.uuid);
		}
		const probe = prepareFloorCoverage(meshes, floorY, { heightTolerance: 5e-4 }), checks = walking.map((outline) => probe({ outline })), coverage = {
			covered: checks.length > 0 && checks.every((row) => row.covered),
			uncoveredArea: checks.reduce((sum, row) => sum + (row.uncoveredArea ?? Infinity), 0),
			uncoveredPolygons: checks.flatMap((row) => row.uncoveredPolygons ?? []),
			completeUncoveredPolygonCapture: checks.every((row) => row.completeUncoveredPolygonCapture === true)
		};
		if (!coverage.covered) findings.push({
			...base,
			kind: "turret-floor-uncovered",
			...coverage
		});
		const candidates = [];
		for (const surface of surfaces) {
			if (Math.abs(surface.y - plan.floorTop) > 5e-4) continue;
			const clipped = intersectConvex(surface.outline, boundary);
			if (area(clipped) > 1e-10) candidates.push({
				...surface,
				outline: clipped
			});
		}
		const pairs = /* @__PURE__ */ new Map();
		for (let i = 0; i < candidates.length; i++) for (let j = i + 1; j < candidates.length; j++) {
			const a = candidates[i], b = candidates[j];
			const overlap = area(intersectConvex(a.outline, b.outline));
			if (overlap <= 1e-10) continue;
			const ids = [a.mesh.uuid, b.mesh.uuid].sort(), key = ids.join("/");
			const p = pairs.get(key) || {
				ids,
				area: 0
			};
			p.area += overlap;
			pairs.set(key, p);
		}
		const overlaps = [...pairs.values()].filter((pair) => pair.area > 1e-7);
		for (const pair of overlaps) findings.push({
			...base,
			kind: "turret-floor-overlap",
			...pair
		});
		let excess = 0;
		if (!plan.key) findings.push({
			...base,
			kind: "turret-floor-owner-missing"
		});
		else for (const surface of surfaces.filter((s) => s.mesh.userData.turretFloorKey === plan.key)) excess += subtractConvex(surface.outline, boundary).reduce((s, p) => s + area(p), 0);
		if (excess > 1e-7) findings.push({
			...base,
			kind: "turret-floor-outside-outline",
			area: excess
		});
		floors.push({
			...base,
			covered: coverage.covered,
			uncoveredArea: coverage.uncoveredArea,
			excessArea: excess,
			overlapPairs: overlaps.length,
			wallFootprintSources
		});
	}
	return {
		checkedCount: plans.length,
		floors,
		findings,
		limitations: "Complete planned floor polygons checked against actual top-face union, duplicate covering and owner-boundary excess. No floor-span, bearing capacity, headroom or complete route certification."
	};
}

//#endregion
export { auditTurretFloorCover };