import { pointInsideClosedMesh } from "./solidProbe.js";
import { setDoorPose } from "./doorPose.js";
import * as THREE from "three";

//#region ../src/gen/doorSwingAudit.js
function meshSurfacesCross(a, b) {
	function triangles(m) {
		const p = m.geometry.attributes.position, idx = m.geometry.index, out = [];
		if (!p) return out;
		for (let i = 0, n = idx ? idx.count : p.count; i + 2 < n; i += 3) {
			const t = new THREE.Triangle();
			[
				t.a,
				t.b,
				t.c
			].forEach((v, k) => v.fromBufferAttribute(p, idx ? idx.getX(i + k) : i + k).applyMatrix4(m.matrixWorld));
			out.push(t);
		}
		return out;
	}
	const ta = triangles(a), tb = triangles(b), hit = new THREE.Vector3(), ray = new THREE.Ray();
	function edgesCross(source, target) {
		for (const t of source) for (const [p, q] of [
			[t.a, t.b],
			[t.b, t.c],
			[t.c, t.a]
		]) {
			const delta = q.clone().sub(p), length = delta.length();
			if (length < 1e-9) continue;
			ray.set(p, delta.divideScalar(length));
			for (const s of target) if (ray.intersectTriangle(s.a, s.b, s.c, false, hit)) {
				const distance = hit.distanceTo(p);
				if (distance > 1e-7 && distance < length - 1e-7) return true;
			}
		}
		return false;
	}
	return edgesCross(ta, tb) || edgesCross(tb, ta);
}
function auditDoorSwing(group, { angleStep = 2 } = {}) {
	if (!Number.isFinite(angleStep) || angleStep <= 0 || angleStep > 90) throw new Error("Invalid door swing angle step");
	group.updateMatrixWorld(true);
	const all = [];
	group.traverse((m) => {
		if (m.isMesh) all.push(m);
	});
	const moving = all.filter((m) => m.userData.doorMovable), fixed = all.filter((m) => !m.userData.doorMovable);
	const saved = moving.map((m) => ({
		m,
		p: m.position.clone(),
		q: m.quaternion.clone(),
		s: m.scale.clone()
	}));
	const fixedBounds = new Map(fixed.map((m) => [m, new THREE.Box3().setFromObject(m)]));
	const findings = [], seen = /* @__PURE__ */ new Set();
	let poses = 0;
	function verticesInside(a, b) {
		const pos = a.geometry.attributes.position;
		if (!pos) return false;
		for (let i = 0; i < pos.count; i++) if (pointInsideClosedMesh(b, new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(a.matrixWorld))) return true;
		return false;
	}
	try {
		for (let i = 0, n = Math.ceil(90 / angleStep); i <= n; i++) {
			const angle = Math.min(90, i * angleStep);
			setDoorPose(group, angle);
			poses++;
			for (const a of moving) {
				const box = new THREE.Box3().setFromObject(a);
				for (const b of [...fixed, ...moving]) {
					if (a === b || a.userData.doorPanel === b.userData.doorPanel) continue;
					const key = a.uuid + "|" + b.uuid;
					if (seen.has(key) || !box.intersectsBox(fixedBounds.get(b) || new THREE.Box3().setFromObject(b))) continue;
					if (verticesInside(a, b) || verticesInside(b, a) || meshSurfacesCross(a, b)) {
						seen.add(key);
						findings.push({
							kind: "door-swing-penetration",
							angle,
							panel: a.userData.doorPanel,
							obstacle: b.userData.label || b.userData.kind || "mesh"
						});
					}
				}
			}
		}
	} finally {
		for (const { m, p, q, s } of saved) {
			m.position.copy(p);
			m.quaternion.copy(q);
			m.scale.copy(s);
			m.updateMatrix();
		}
		group.updateMatrixWorld(true);
	}
	return {
		poses,
		angleStep,
		findings,
		continuousSweepVerified: false
	};
}

//#endregion
export { auditDoorSwing, meshSurfacesCross };