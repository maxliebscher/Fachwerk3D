import { machinedStock } from "./machinedStock.js";
import { Vector3 } from "three";

//#region ../src/gen/verifiedMachining.js
function signature(geometry) {
	const p = geometry?.attributes?.position, idx = geometry?.index, n = idx?.count ?? p?.count;
	if (!p || !n || n % 3) return null;
	const triangles = [];
	for (let i = 0; i < n; i += 3) {
		const keys = [];
		for (let j = 0; j < 3; j++) {
			const k = idx ? idx.getX(i + j) : i + j, xyz = [
				p.getX(k),
				p.getY(k),
				p.getZ(k)
			];
			if (!xyz.every(Number.isFinite)) return null;
			keys.push(xyz.map((v) => Math.round(v * 1e7)).join(","));
		}
		triangles.push([
			0,
			1,
			2
		].map((k) => [
			keys[k],
			keys[(k + 1) % 3],
			keys[(k + 2) % 3]
		].join("|")).sort()[0]);
	}
	return triangles.sort();
}
function verifiedMachinedStock(mesh) {
	const plan = mesh.userData?.machiningPlan;
	if (!plan) return { issue: "missing-machining-plan" };
	mesh.updateWorldMatrix(true, false);
	const e = mesh.matrixWorld.elements;
	if ([
		1,
		4,
		6,
		9
	].some((i) => Math.abs(e[i]) > 1e-8) || Math.abs(mesh.matrixWorld.determinant()) < 1e-12) return { issue: "unsupported-machining-transform" };
	let compiled;
	try {
		compiled = machinedStock(plan.stocks, plan.cuts || []);
		const actual = signature(mesh.geometry), expected = signature(compiled.geometry);
		if (!actual || actual.length !== expected.length || actual.some((s, i) => s !== expected[i])) return { issue: "machining-mesh-mismatch" };
		return {
			cells: compiled.cells.map((c) => {
				const outline = c.outline.map((p) => {
					const v = new Vector3(p[0], 0, p[1]).applyMatrix4(mesh.matrixWorld);
					return [v.x, v.z];
				});
				if (outline.reduce((s, a, i) => {
					const b = outline[(i + 1) % outline.length];
					return s + a[0] * b[1] - a[1] * b[0];
				}, 0) < 0) outline.reverse();
				const ys = [c.bottom, c.top].map((y) => new Vector3(0, y, 0).applyMatrix4(mesh.matrixWorld).y);
				return {
					outline,
					bottom: Math.min(...ys),
					top: Math.max(...ys)
				};
			}),
			verifiedTriangles: actual.length
		};
	} catch (error) {
		return {
			issue: "invalid-machining-plan",
			detail: String(error.message)
		};
	} finally {
		compiled?.geometry.dispose();
	}
}

//#endregion
export { signature as orientedTriangleSignature, verifiedMachinedStock };