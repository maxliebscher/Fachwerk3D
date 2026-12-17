import * as THREE from "three";

//#region ../src/gen/dormerSidePanelSurface.js
function createDormerSidePanelGeometry(x, outlineYZ, outwardNormalX) {
	if (!Number.isFinite(x) || !Array.isArray(outlineYZ) || outlineYZ.length !== 4 || ![-1, 1].includes(Math.sign(outwardNormalX))) throw new Error("A dormer side panel requires one four-corner planar outline and an outward X direction");
	const positions = [], uvs = [], indices = [];
	for (const point of outlineYZ) {
		if (!Array.isArray(point) || point.length !== 2 || !point.every(Number.isFinite)) throw new Error("Invalid dormer side-panel vertex");
		positions.push(x, point[0], point[1]);
		uvs.push(point[1] * .8, point[0] * .8);
	}
	for (let i = 1; i < outlineYZ.length - 1; i++) if (outwardNormalX < 0) indices.push(0, i, i + 1);
	else indices.push(0, i + 1, i);
	const geometry = new THREE.BufferGeometry();
	geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
	geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
	geometry.setIndex(indices);
	geometry.computeVertexNormals();
	geometry.computeBoundingBox();
	geometry.computeBoundingSphere();
	return geometry;
}

//#endregion
export { createDormerSidePanelGeometry };