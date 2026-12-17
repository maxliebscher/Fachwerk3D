import * as THREE from "three";

//#region ../src/gen/slab.js
function slabGeometry(yBottom, width, depth, thickness, holes = []) {
	if (![
		yBottom,
		width,
		depth,
		thickness
	].every(Number.isFinite) || width <= 0 || depth <= 0 || thickness <= 0) throw new Error("Invalid slab dimensions");
	const bounds = {
		x0: -width / 2,
		x1: width / 2,
		z0: -depth / 2,
		z1: depth / 2
	};
	const cuts = holes.filter(Boolean).map((h) => {
		if (![
			h.x0,
			h.x1,
			h.z0,
			h.z1
		].every(Number.isFinite) || h.x1 <= h.x0 || h.z1 <= h.z0) throw new Error("Invalid slab opening");
		return {
			x0: Math.max(bounds.x0, h.x0),
			x1: Math.min(bounds.x1, h.x1),
			z0: Math.max(bounds.z0, h.z0),
			z1: Math.min(bounds.z1, h.z1)
		};
	}).filter((h) => h.x1 > h.x0 && h.z1 > h.z0);
	const xs = [.../* @__PURE__ */ new Set([
		bounds.x0,
		bounds.x1,
		...cuts.flatMap((h) => [h.x0, h.x1])
	])].sort((a, b) => a - b);
	const zs = [.../* @__PURE__ */ new Set([
		bounds.z0,
		bounds.z1,
		...cuts.flatMap((h) => [h.z0, h.z1])
	])].sort((a, b) => a - b);
	const solid = xs.slice(1).map((_, i) => zs.slice(1).map((_, j) => {
		const x = (xs[i] + xs[i + 1]) / 2, z = (zs[j] + zs[j + 1]) / 2;
		return !cuts.some((h) => x > h.x0 && x < h.x1 && z > h.z0 && z < h.z1);
	}));
	const pos = [], uv = [];
	const quad = (a, b, c, d, axis) => {
		for (const p of [
			a,
			b,
			c,
			a,
			c,
			d
		]) {
			pos.push(...p);
			uv.push(...axis === "y" ? [p[0], p[2]] : axis === "x" ? [p[2], p[1]] : [p[0], p[1]]);
		}
	};
	const y0 = yBottom, y1 = yBottom + thickness;
	for (let i = 0; i < xs.length - 1; i++) for (let j = 0; j < zs.length - 1; j++) {
		if (!solid[i][j]) continue;
		const x0 = xs[i], x1 = xs[i + 1], z0 = zs[j], z1 = zs[j + 1];
		quad([
			x0,
			y1,
			z1
		], [
			x1,
			y1,
			z1
		], [
			x1,
			y1,
			z0
		], [
			x0,
			y1,
			z0
		], "y");
		quad([
			x0,
			y0,
			z0
		], [
			x1,
			y0,
			z0
		], [
			x1,
			y0,
			z1
		], [
			x0,
			y0,
			z1
		], "y");
		if (!solid[i - 1]?.[j]) quad([
			x0,
			y0,
			z0
		], [
			x0,
			y0,
			z1
		], [
			x0,
			y1,
			z1
		], [
			x0,
			y1,
			z0
		], "x");
		if (!solid[i + 1]?.[j]) quad([
			x1,
			y0,
			z1
		], [
			x1,
			y0,
			z0
		], [
			x1,
			y1,
			z0
		], [
			x1,
			y1,
			z1
		], "x");
		if (!solid[i]?.[j - 1]) quad([
			x1,
			y0,
			z0
		], [
			x0,
			y0,
			z0
		], [
			x0,
			y1,
			z0
		], [
			x1,
			y1,
			z0
		], "z");
		if (!solid[i]?.[j + 1]) quad([
			x0,
			y0,
			z1
		], [
			x1,
			y0,
			z1
		], [
			x1,
			y1,
			z1
		], [
			x0,
			y1,
			z1
		], "z");
	}
	const g = new THREE.BufferGeometry();
	g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
	g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
	g.computeVertexNormals();
	return g;
}

//#endregion
export { slabGeometry };