import { spatialPathCollisionsIncludingSurfaces } from "./spatialStock.js";
import { isPlanarOpenRoofSurface } from "./roofSurfaceOpening.js";
import { orielFloorGeometry } from "./orielPlan.js";
import { prepareFloorCoverage } from "./floorCoverage.js";
import * as T from "three";

//#region ../src/gen/turretUpperWalk.js
const bounds = (mesh) => new T.Box3().setFromObject(mesh, true);
const boxHits = (a, b) => a.max.x > b.min.x && a.min.x < b.max.x && a.max.y > b.min.y && a.min.y < b.max.y && a.max.z > b.min.z && a.min.z < b.max.z;
const name = (m) => m.name || [
	m.userData.label || m.userData.kind,
	m.userData.floorIdx,
	bounds(m).getCenter(new T.Vector3()).toArray().map((v) => v.toFixed(3)).join(",")
].join("|");
const open = (mesh) => mesh.userData.roofGeometryRepresentation?.includes("open") || mesh.userData.roofLayerRole === "covering-cut-edge" || isPlanarOpenRoofSurface(mesh);
function obstacle(mesh) {
	if (!open(mesh)) return {
		id: name(mesh),
		mesh
	};
	const copy = new T.Mesh(mesh.geometry, mesh.material);
	copy.matrixAutoUpdate = false;
	copy.matrix.copy(mesh.matrixWorld);
	copy.updateMatrixWorld(true);
	copy.userData.roofGeometryRepresentation = "open-surface";
	return {
		id: name(mesh),
		mesh: copy
	};
}
const polar = (center, radius, angle) => [center[0] + radius * Math.cos(angle), center[1] + radius * Math.sin(angle)];
function sector(center, inner, outer, a, b) {
	const angles = Array.from({ length: 5 }, (_, i) => a + (b - a) * i / 4);
	return [...angles.map((t) => polar(center, outer, t)), ...angles.reverse().map((t) => polar(center, inner, t))];
}
function radialPatch(center, angle, lo, hi, halfDepth) {
	const x = Math.cos(angle), z = Math.sin(angle);
	return [
		[lo, -halfDepth],
		[hi, -halfDepth],
		[hi, halfDepth],
		[lo, halfDepth]
	].map(([r, t]) => [center[0] + x * r - z * t, center[1] + z * r + x * t]);
}
function stockOf(outline, bottom, top, material, owned, id = "") {
	const g = orielFloorGeometry({
		outline,
		floorBottom: bottom,
		floorTop: top
	});
	owned.add(g);
	const mesh = new T.Mesh(g, material);
	mesh.name = id;
	mesh.updateMatrixWorld(true);
	return mesh;
}
function landingPath(mesh, offset, environment) {
	const final = bounds(mesh), swept = final.clone().union(final.clone().translate(new T.Vector3(...offset)));
	const obstacles = environment.filter((other) => other !== mesh && boxHits(swept, bounds(other))).map(obstacle);
	return spatialPathCollisionsIncludingSurfaces(mesh, obstacles, [offset, [
		0,
		0,
		0
	]], { allowOffsetStart: true }).findings;
}
function currentTurretWalkClearanceStations(walk, { approachOnly = false } = {}) {
	const { lowerY, upperY, riseM, treadCount, walkingPlan: plan } = walk?.userData?.upperTurretWalk ?? {};
	if (!walk?.isObject3D || !plan || !Number.isInteger(treadCount) || treadCount < 1 || ![
		lowerY,
		upperY,
		riseM,
		plan.headroomM,
		plan.widthM,
		plan.walkingRadiusM
	].every(Number.isFinite)) throw Error("The current upper walk has no complete measured walking plan for headroom probes");
	const treads = Array.from({ length: treadCount }, (_, i) => walk.getObjectByName("upper-tread-" + (i + 1)));
	if (treads.some((mesh) => !mesh)) throw Error("The roof clearance check lost a current stair tread");
	const approachStations = [...plan.passageApproach ? [{
		id: "Durchgang",
		outline: plan.passageApproach,
		y: lowerY,
		next: treads[0]
	}] : [], {
		id: "Antritt",
		outline: plan.approach,
		y: lowerY,
		next: treads[0]
	}];
	return {
		lowerY,
		upperY,
		riseM,
		treadCount,
		plan,
		treads,
		approachStations,
		stations: approachOnly ? approachStations : [
			...approachStations,
			{
				id: "Austritt",
				outline: plan.exit,
				y: upperY
			},
			...treads.map((mesh, i) => {
				const start = plan.startAngleRad + i * plan.treadAngleRad, half = plan.widthM / 2;
				return {
					id: mesh.name,
					y: lowerY + (i + 1) * riseM,
					next: treads[i + 1],
					outline: sector(plan.center, plan.walkingRadiusM - half, plan.walkingRadiusM + half, start, start + plan.treadAngleRad)
				};
			})
		]
	};
}
function createCurrentTurretWalkClearanceProbes(walk, { approachOnly = false } = {}) {
	const measured = currentTurretWalkClearanceStations(walk, { approachOnly }), owned = /* @__PURE__ */ new Set(), stationRows = [];
	try {
		for (const [index, station] of measured.stations.entries()) {
			const mesh = stockOf(station.outline, station.y + .025, station.y + measured.plan.headroomM, measured.treads[0].material, owned, "upper-walk-clearance-" + index);
			mesh.userData = {
				turret: true,
				upperTurretWalk: true,
				kind: "headroom-probe",
				label: "Turmtreppe-Kopfraumprüfung",
				clearanceStation: station.id,
				ephemeral: true,
				modelAssumption: true,
				noPick: true
			};
			stationRows.push({
				...station,
				mesh
			});
		}
		let disposed = false;
		return {
			schema: "current-turret-walk-clearance-probes-v1",
			clearanceMeshes: stationRows.map((row) => row.mesh),
			stations: stationRows,
			approachStations: measured.approachStations,
			treads: measured.treads,
			walkingPlan: measured.plan,
			dispose() {
				if (disposed) return;
				disposed = true;
				for (const geometry of owned) geometry.dispose();
			}
		};
	} catch (error) {
		for (const geometry of owned) geometry.dispose();
		throw error;
	}
}
function auditTurretUpperWalkAfterRoof(walk, environment, { approachOnly = false } = {}) {
	if (!Array.isArray(environment) || !environment.length) throw Error("The roof clearance check needs the complete current environment");
	const measured = currentTurretWalkClearanceStations(walk, { approachOnly }), probes = createCurrentTurretWalkClearanceProbes(walk, { approachOnly }), { lowerY, upperY, riseM, treadCount, plan, treads, approachStations, stations } = measured;
	if (treads.some((mesh) => !environment.includes(mesh))) {
		probes.dispose();
		throw Error("The roof clearance check lost a current stair tread");
	}
	try {
		const findings = probes.stations.flatMap(({ id, next, mesh }) => {
			return landingPath(mesh, [
				0,
				0,
				0
			], environment.filter((mesh) => mesh !== next)).map((row) => ({
				...row,
				station: id
			}));
		});
		const floor = prepareFloorCoverage(environment, lowerY, { heightTolerance: 2e-6 });
		const approachCoverage = approachStations.map((row) => ({
			station: row.id,
			...floor({ outline: row.outline })
		}));
		for (const row of approachCoverage) if (!row.covered) findings.push({
			station: row.station,
			kind: "upper-turret-approach-missing-floor"
		});
		for (const [i, tread] of treads.entries()) {
			const a = plan.startAngleRad + i * plan.treadAngleRad, half = plan.widthM / 2;
			const footprint = radialPatch(plan.center, a + plan.treadAngleRad / 2, plan.walkingRadiusM - half, plan.walkingRadiusM + half, .05);
			if (!prepareFloorCoverage([tread], lowerY + (i + 1) * riseM, { heightTolerance: 2e-6 })({ outline: footprint }).covered) findings.push({
				station: tread.name,
				kind: "upper-turret-tread-missing-floor"
			});
		}
		return {
			passed: findings.length === 0,
			checkedStations: stations.length,
			approachCoverage,
			treadSupportSampleM: [plan.widthM, .1],
			findings
		};
	} finally {
		probes.dispose();
	}
}

//#endregion
export { auditTurretUpperWalkAfterRoof, createCurrentTurretWalkClearanceProbes };