import { subtractConvex } from "./perimeterFill.js";
import { authorTurretCommonDatumSource, orielFloorGeometry } from "./orielPlan.js";
import { physicalFloorMeshes } from "./floorCoverage.js";
import * as THREE from "three";

//#region ../src/gen/turretFloorCover.js
const ccw = (p) => THREE.ShapeUtils.area(p.map((v) => new THREE.Vector2(...v))) < 0 ? [...p].reverse() : p;
function topTriangles(mesh, { allLevels = false } = {}) {
	const bodies = physicalFloorMeshes(mesh), triangles = [], y = new THREE.Box3().setFromObject(mesh, true).max.y;
	for (const body of bodies) {
		const p = body.geometry.attributes.position, index = body.geometry.index;
		for (let i = 0; i < (index?.count ?? p.count); i += 3) {
			const v = [
				0,
				1,
				2
			].map((j) => new THREE.Vector3().fromBufferAttribute(p, index ? index.getX(i + j) : i + j).applyMatrix4(body.matrixWorld));
			const level = allLevels ? v[0].y : y;
			if (v.every((q) => Math.abs(q.y - level) < 1e-5) && v[1].clone().sub(v[0]).cross(v[2].clone().sub(v[0])).y * Math.sign(body.matrixWorld.determinant()) > 0) triangles.push({
				y: level,
				outline: ccw(v.map((q) => [q.x, q.z]))
			});
		}
	}
	return triangles;
}
function partitionTurretFloorCover(kit) {
	kit.group.updateMatrixWorld(true);
	const commonDatumProducer = kit.group.userData.turretCeilingCommonDatumProducer ?? null, commonDatumParts = [];
	if (commonDatumProducer?.floorReceiverParts?.length) throw new Error("Turret common-datum floor partition has already been recorded");
	const meshes = kit.group.children.filter((m) => m.isMesh && m.userData.kind === "dielen");
	const targets = meshes.filter((m) => m.userData.turret).sort((a, b) => Number(a.userData.label === "Turmboden") - Number(b.userData.label === "Turmboden"));
	const occupied = meshes.filter((m) => !m.userData.turret).flatMap(topTriangles), report = [];
	for (const mesh of targets) {
		const box = new THREE.Box3().setFromObject(mesh), source = topTriangles(mesh);
		let parts = mesh.userData.turretFloorPlan ? [ccw(mesh.userData.turretFloorPlan.outline)] : source.map((s) => s.outline);
		for (const cut of occupied) {
			if (Math.abs(cut.y - box.max.y) > 1e-5) continue;
			parts = parts.flatMap((p) => subtractConvex(p, cut.outline));
		}
		if (!parts.length) {
			mesh.removeFromParent();
			const i = kit.pickables.indexOf(mesh);
			if (i >= 0) kit.pickables.splice(i, 1);
			report.push({
				label: mesh.userData.label,
				floorIdx: mesh.userData.floorIdx,
				parts: 0
			});
			continue;
		}
		const data = { ...mesh.userData };
		for (let i = 0; i < parts.length; i++) {
			const uvSpan = data.turretCeilingCommonDatum?.sourcePlaneYBefore ?? [box.min.y, box.max.y];
			const geometry = orielFloorGeometry({
				outline: parts[i],
				floorBottom: uvSpan[0],
				floorTop: uvSpan[1]
			});
			const part = i === 0 ? mesh : kit.add(new THREE.Mesh(geometry, mesh.material), {
				...data,
				turretFloorPlan: void 0
			});
			part.geometry = geometry;
			part.position.set(0, 0, 0);
			part.quaternion.identity();
			part.scale.set(1, 1, 1);
			part.visible = mesh.visible;
			if (data.turretCeilingCommonDatum) {
				const lineage = data.turretCeilingCommonDatum, [floorBottom, floorTop] = lineage.sourceSpanWorldY;
				if (box.min.y !== floorBottom || box.max.y !== floorTop) throw new Error("Turret floor partition changed the common-datum source height");
				const sourceDatum = authorTurretCommonDatumSource(part, {
					floorBottom,
					floorTop,
					datumWorldY: lineage.datumWorldY,
					role: "walking-floor",
					sourceOwnerRole: "floor-part",
					sourceOwnerUuid: lineage.sourceOwnerUuid,
					sourcePlanKey: lineage.sourcePlanKey,
					partitionPartIndex: i
				});
				if (!commonDatumProducer) throw new Error("Turret common-datum floor partition has no bound producer roster");
				commonDatumParts.push({
					uuid: part.uuid,
					sourceOwnerUuid: lineage.sourceOwnerUuid,
					partitionPartIndex: i,
					sourceOwnerRole: "floor-part",
					sourcePlanKey: lineage.sourcePlanKey,
					sourceDatum
				});
			}
			part.userData.noPick = false;
			part.userData.floorCoverParts = [parts[i]];
			part.updateMatrixWorld(true);
			occupied.push(...topTriangles(part));
		}
		if (mesh.userData.turretFloorPlan) mesh.userData.turretFloorPlan.parts = parts;
		report.push({
			label: mesh.userData.label,
			floorIdx: mesh.userData.floorIdx,
			parts: parts.length
		});
	}
	if (commonDatumProducer) {
		commonDatumProducer.floorReceiverParts = commonDatumParts;
		commonDatumProducer.floorSources[0].expectedPartitionPartCount = commonDatumParts.length;
	}
	return report;
}

//#endregion
export { partitionTurretFloorCover, topTriangles };