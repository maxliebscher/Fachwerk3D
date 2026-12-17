import * as T from "three";

//#region ../src/three/limeFinish.js
function surfaceCanvas(w, h) {
	const c = typeof document === "undefined" ? new OffscreenCanvas(w, h) : document.createElement("canvas");
	c.width = w;
	c.height = h;
	return c;
}
function paintMap(c, colour = false, metres = 0) {
	const t = new T.CanvasTexture(c);
	if (colour) t.colorSpace = T.SRGBColorSpace;
	if (metres) {
		t.wrapS = t.wrapT = T.RepeatWrapping;
		t.repeat.setScalar(1 / metres);
	}
	t.anisotropy = 8;
	t.updateMatrix();
	return t;
}
function noise(w, h, random) {
	const f = Float32Array.from({ length: w * h }, () => random() - .5);
	return (s, t) => {
		s = (s + 1) * w;
		t = (t + 1) * h;
		const i = Math.floor(s), j = Math.floor(t), x = i % w, y = j % h * w;
		const r = (x + 1) % w, b = (y + w) % f.length;
		const u = s - i, v = t - j, k = u * u * (3 - 2 * u), l = v * v * (3 - 2 * v);
		return (1 - l) * ((1 - k) * f[x + y] + k * f[r + y]) + l * ((1 - k) * f[x + b] + k * f[r + b]);
	};
}
const materials = /* @__PURE__ */ new Map();
let mineral;
function limeGround() {
	if (mineral) return mineral;
	const n = 512, canvas = surfaceCanvas(n, n), ctx = canvas.getContext("2d");
	const normal = surfaceCanvas(n, n), rough = surfaceCanvas(n, n);
	const buffer = ctx.createImageData?.(n, n);
	if (!buffer?.data) return { map: paintMap(canvas, true, 2) };
	const albedo = buffer.data, nm = ctx.createImageData(n, n), rm = ctx.createImageData(n, n);
	let seed = 298371;
	const rand = () => (seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296;
	const cloud = noise(5, 6, rand), trowel = noise(9, 24, rand), grit = noise(113, 131, rand);
	const ridges = noise(24, 61, rand), pores = noise(237, 218, rand);
	const relief = new Float32Array(n * n);
	for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
		const u = x / n, v = y / n, i = x + y * n, p = i * 4;
		const broad = cloud(u, v), warp = .053 * broad;
		const wash = trowel(u + warp, v + warp), tine = ridges(u - warp, v + warp * .74);
		const sand = grit(u, v), grain = rand() - .5, pit = Math.max(0, -pores(u, v) - .28) * 3.9;
		const lip = Math.max(0, .84 - 21 * Math.abs(wash - .026));
		const lifted = .35 * lip + .42 * tine + .51 * sand + .45 * grain - pit;
		const tone = 237 + broad * 24 + wash * 20 + lifted * 25 - pit * 24;
		albedo[p] = tone + 3;
		albedo[p + 1] = tone;
		albedo[p + 2] = tone - 3 - 7 * broad;
		albedo[p + 3] = 255;
		relief[i] = .0011 * lifted + .0012 * wash;
		rm.data[p + 1] = 232 + lifted * 16 - 7 * lip;
		rm.data[p + 3] = 255;
	}
	for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
		const row = y * n, i = (row + x) * 4;
		const a = relief[row + (x + n - 1) % n] - relief[row + (x + 1) % n];
		const b = relief[(y + 1) % n * n + x] - relief[(y + n - 1) % n * n + x];
		const c = 4 / n, s = 127 / Math.hypot(a, b, c);
		nm.data[i] = 128 + s * a;
		nm.data[i + 1] = 128 + s * b;
		nm.data[i + 2] = 128 + s * c;
		nm.data[i + 3] = 255;
	}
	ctx.putImageData(buffer, 0, 0);
	normal.getContext("2d").putImageData(nm, 0, 0);
	rough.getContext("2d").putImageData(rm, 0, 0);
	mineral = {
		map: paintMap(canvas, true, 2),
		normalMap: paintMap(normal, false, 2),
		roughnessMap: paintMap(rough, false, 2),
		albedo,
		relief,
		n
	};
	return mineral;
}
function limeFinish(color, inside = false, photo = null) {
	const name = [
		color,
		inside,
		photo?.uuid
	].join("/");
	if (materials.has(name)) return materials.get(name);
	const { map, normalMap, roughnessMap } = limeGround();
	const mat = new T.MeshStandardMaterial({
		color,
		map: photo ?? map,
		roughness: .98,
		...normalMap ? {
			normalMap,
			roughnessMap,
			normalScale: new T.Vector2(.84, -.84)
		} : {},
		side: T.DoubleSide
	});
	mat.name = inside ? "Kalkglätte" : "Kalkputz";
	mat.userData.materialRole = "lime";
	materials.set(name, mat);
	return mat;
}
function clearLimeFinish() {
	for (const mat of materials.values()) mat.dispose();
	materials.clear();
	if (mineral) for (const t of [
		mineral.map,
		mineral.normalMap,
		mineral.roughnessMap
	]) t.dispose();
	mineral = null;
}

//#endregion
export { clearLimeFinish, limeFinish, limeGround, paintMap, surfaceCanvas };