import * as THREE from "three";

//#region ../src/gen/doorPose.js
const rest = /* @__PURE__ */ new WeakMap();
const poseRevisions = /* @__PURE__ */ new WeakMap();
function doorPoseRevision(group) {
	return poseRevisions.get(group) ?? 0;
}
function setDoorPose(group, degrees = 0) {
	const leaves = /* @__PURE__ */ new Map();
	group.traverse((m) => {
		if (m.isMesh && m.userData.doorLeaf) leaves.set(m.userData.doorPanel, m);
	});
	let moved = 0, poseChanged = false;
	group.traverse((m) => {
		if (!m.isMesh || !m.userData.doorMovable) return;
		const hinge = leaves.get(m.userData.doorPanel)?.userData.doorHinge;
		if (!hinge) return;
		const previousMatrix = m.matrix.toArray();
		if (!rest.has(m)) {
			const closed = m.userData.doorClosedMatrix;
			if (Array.isArray(closed) && closed.length === 16 && closed.every(Number.isFinite)) rest.set(m, new THREE.Matrix4().fromArray(closed));
			else {
				m.updateMatrix();
				rest.set(m, m.matrix.clone());
			}
		}
		const [x, y, z] = hinge.origin;
		const angle = THREE.MathUtils.degToRad(Math.max(0, Math.min(100, degrees))) * (hinge.turnSign ?? 1);
		new THREE.Matrix4().makeTranslation(x, y, z).multiply(new THREE.Matrix4().makeRotationY(angle)).multiply(new THREE.Matrix4().makeTranslation(-x, -y, -z)).multiply(rest.get(m)).decompose(m.position, m.quaternion, m.scale);
		m.updateMatrix();
		moved++;
		if (previousMatrix.some((value, index) => value !== m.matrix.elements[index])) poseChanged = true;
	});
	if (poseChanged) poseRevisions.set(group, doorPoseRevision(group) + 1);
	group.updateMatrixWorld(true);
	return {
		moved,
		degrees,
		sweepVerified: false
	};
}

//#endregion
export { doorPoseRevision, setDoorPose };