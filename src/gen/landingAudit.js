import { pointInsideClosedMesh } from "./solidProbe.js";
import { floorCoverage } from "./floorCoverage.js";
import * as THREE from "three";

//#region ../src/gen/landingAudit.js
function auditLandings(group, flights, height = 1.9) {
	group.updateMatrixWorld(true);
	const meshes = [];
	group.traverse((m) => {
		if (m.isMesh) meshes.push(m);
	});
	const bounds = new Map(meshes.map((m) => [m, new THREE.Box3().setFromObject(m, true)]));
	const findings = [], checkedLandings = [], checkedAnchors = [];
	let landingCount = 0;
	for (const flight of flights) for (const end of flight.runs ? [
		"lower",
		"middle",
		"upper"
	] : ["lower", "upper"]) {
		const r = flight[`${end}Landing`], y = flight[`${end}Y`];
		if (!r || !Number.isFinite(y)) continue;
		landingCount++;
		checkedLandings.push(`${flight.floorIdx}-${end}`);
		checkedAnchors.push({
			id: `${flight.floorIdx}-${end}`,
			x: (r.x0 + r.x1) / 2,
			z: (r.z0 + r.z1) / 2,
			floorY: y
		});
		const zone = new THREE.Box3(new THREE.Vector3(r.x0, y - .04, r.z0), new THREE.Vector3(r.x1, y + .04, r.z1));
		const supports = meshes.filter((mesh) => zone.intersectsBox(bounds.get(mesh)));
		const coverage = floorCoverage(supports, {
			x0: r.x0 + .08,
			x1: r.x1 - .08,
			z0: r.z0 + .08,
			z1: r.z1 - .08
		}, y);
		if (!coverage.covered) findings.push({
			kind: "landing-floor-coverage",
			floorIdx: flight.floorIdx,
			end,
			...coverage
		});
		const body = new THREE.Box3(new THREE.Vector3(r.x0 + .08, y + .025, r.z0 + .08), new THREE.Vector3(r.x1 - .08, y + height, r.z1 - .08));
		for (const mesh of meshes) {
			if (!body.intersectsBox(bounds.get(mesh))) continue;
			if (pointInsideClosedMesh(mesh, body.getCenter(new THREE.Vector3()))) {
				findings.push({
					kind: "landing-inside-solid",
					floorIdx: flight.floorIdx,
					end,
					obstacle: mesh.userData.label || mesh.userData.kind,
					at: body.getCenter(new THREE.Vector3()).toArray()
				});
				continue;
			}
			const geometry = mesh.geometry, pos = geometry.attributes.position, index = geometry.index;
			if (!pos) continue;
			const tri = new THREE.Triangle();
			for (let i = 0, n = index ? index.count : pos.count; i + 2 < n; i += 3) {
				for (const [j, v] of [
					tri.a,
					tri.b,
					tri.c
				].entries()) v.fromBufferAttribute(pos, index ? index.getX(i + j) : i + j).applyMatrix4(mesh.matrixWorld);
				if (body.intersectsTriangle(tri)) {
					findings.push({
						kind: "landing-obstruction",
						floorIdx: flight.floorIdx,
						end,
						obstacle: mesh.userData.label || mesh.userData.kind || mesh.name,
						obstacleId: mesh.uuid,
						obstacleFloor: mesh.userData.floorIdx,
						obstacleBounds: {
							min: bounds.get(mesh).min.toArray(),
							max: bounds.get(mesh).max.toArray()
						},
						at: body.getCenter(new THREE.Vector3()).toArray()
					});
					break;
				}
			}
		}
		for (const fx of [
			.1,
			.5,
			.9
		]) for (const fz of [
			.1,
			.5,
			.9
		]) {
			const x = r.x0 + (r.x1 - r.x0) * fx, z = r.z0 + (r.z1 - r.z0) * fz;
			if (!new THREE.Raycaster(new THREE.Vector3(x, y + .015, z), new THREE.Vector3(0, -1, 0), 0, .04).intersectObjects(supports, false).some((h) => Math.abs(h.point.y - y) < .015)) findings.push({
				kind: "landing-missing-floor",
				floorIdx: flight.floorIdx,
				end,
				at: [
					x,
					y,
					z
				]
			});
		}
	}
	return {
		landingCount,
		checkedLandings,
		checkedAnchors,
		height,
		findings,
		routeVerified: false
	};
}

//#endregion
export { auditLandings };