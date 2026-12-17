import * as T from "three";

//#region ../src/three/oakFinish.js
const surfaces = /* @__PURE__ */ new Map();
const materials = /* @__PURE__ */ new Map();
const fract = (x) => x - Math.floor(x);
const clamp = (x) => Math.max(0, Math.min(1, x));
const smooth = (x) => x * x * (3 - 2 * x);
const ramp = (a, b, x) => smooth(clamp((x - a) / (b - a)));
function field(w, h, random) {
	const values = Float32Array.from({ length: w * h }, () => random() - .5);
	return (u, v) => {
		const x = fract(u) * w, y = fract(v) * h, i = Math.floor(x), j = Math.floor(y);
		const a = smooth(x - i), b = smooth(y - j), k = i + 1 === w ? 0 : i + 1;
		const r = j * w, s = j + 1 === h ? 0 : r + w;
		return (values[r + i] * (1 - a) + values[r + k] * a) * (1 - b) + (values[s + i] * (1 - a) + values[s + k] * a) * b;
	};
}
function mapsFor(door) {
	const w = door ? 768 : 1536, h = door ? 1280 : 512;
	const uMetres = door ? 1.24 : 3.18, vMetres = door ? 2.62 : .73;
	const length = door ? h : w, width = door ? w : h;
	const canvas = typeof document !== "undefined" ? document.createElement("canvas") : typeof OffscreenCanvas !== "undefined" ? new OffscreenCanvas(w, h) : null;
	const ctx = canvas?.getContext("2d");
	function texture(pixels, colorSpace = T.NoColorSpace) {
		const c = pixels === paint ? canvas : typeof document !== "undefined" ? document.createElement("canvas") : new OffscreenCanvas(w, h);
		const map = c ? new T.CanvasTexture(c) : new T.DataTexture(new Uint8Array([
			204,
			204,
			204,
			255
		]), 1, 1);
		if (c) {
			c.width = w;
			c.height = h;
			if (pixels?.data) c.getContext("2d").putImageData(pixels, 0, 0);
		} else map.needsUpdate = true;
		map.colorSpace = colorSpace;
		map.wrapS = map.wrapT = T.RepeatWrapping;
		map.anisotropy = 8;
		map.repeat.set(1 / uMetres, 1 / vMetres);
		map.updateMatrix();
		return map;
	}
	const paint = ctx?.createImageData?.(w, h);
	if (!paint?.data || !ctx?.putImageData) return { map: texture(paint, T.SRGBColorSpace) };
	const normal = ctx.createImageData(w, h), orm = ctx.createImageData(w, h);
	const height = new Float32Array(w * h);
	let seed = door ? 712151 : 361273;
	const random = () => (seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296;
	const drift = field(3, 5, random), growth = field(6, 23, random), rings = field(4, 93, random);
	const strands = field(25, 182, random), pores = field(167, 329, random);
	const weather = field(7, 14, random), pits = field(81, 123, random), adze = field(36, 7, random);
	const checks = field(23, 26, random), tip = field(121, 49, random);
	const knots = Array.from({ length: door ? 8 : 6 }, (_, i) => ({
		x: random(),
		y: fract(.082 + i * .382 + random() * .07),
		a: .011 + .025 * random(),
		b: (.012 + .019 * random()) / (door ? 1.24 : .73)
	}));
	const cracks = Array.from({ length: door ? 13 : 19 }, (_, i) => ({
		x: random(),
		y: fract(.071 + i * .618 + random() * .06),
		a: .019 + .111 * random() ** 2,
		b: (9e-4 + .0025 * random() ** 2) / (door ? 1.24 : .73)
	}));
	const joints = [
		0,
		.144,
		.284,
		.415,
		.576,
		.713,
		.865,
		1
	];
	const boards = joints.slice(1).map((edge, i) => ({
		edge,
		start: joints[i],
		phase: random(),
		tint: (random() - .5) * .19,
		offset: random(),
		reverse: random() < .5
	}));
	for (let j = 0; j < width; j++) {
		const v = (j + .5) / width;
		const board = door ? boards.find((b) => v < b.edge) : null;
		const edge = board ? Math.min(board.edge - v, v - board.start) * uMetres : 1;
		const across = board ? fract(v + board.offset) : v;
		const nearby = knots.filter((k) => Math.abs(fract(across - k.y + .5) - .5) < 3 * k.b + .016);
		const splits = cracks.filter((c) => Math.abs(fract(across - c.y + .5) - .5) < .055);
		for (let i = 0; i < length; i++) {
			const u = (i + .5) / length;
			const a = board ? fract(board.phase + (board.reverse ? -u : u)) : u;
			const wander = drift(a, across), sweep = growth(a, across);
			let b = across + .025 * wander + .006 * sweep, knot = 0, collar = 0;
			for (const k of nearby) {
				const dx = (fract(a - k.x + .5) - .5) / k.a, dy = (fract(b - k.y + .5) - .5) / k.b;
				const d = dx * dx + dy * dy;
				if (d > 8.5) continue;
				const radial = Math.sqrt(d) + .08 * dx * dy + .16 * tip(a, b) + .047 * pits(a, b);
				b += (dy + .24 * dx) * k.b * .93 * Math.exp(-d * .62);
				knot += 1 - ramp(.13, .74, radial);
				collar += Math.exp(-d * 1.14) * (.51 + .49 * Math.cos(19 * radial));
			}
			const coarse = rings(a, b), fibre = strands(a, b), pore = pores(a, b);
			const grain = fract(b * (door ? 159 : 98) + .43 * coarse + .087 * fibre);
			const channel = (1 - ramp(0, .32, Math.abs(grain - .23))) * (.28 + 1.6 * ramp(-.08, .44, pore));
			const fleck = ramp(.31, .48, fibre) * ramp(-.27, .2, coarse);
			let crack = 0, lip = 0;
			for (const c of splits) {
				const dx = Math.abs(fract(a - c.x + .5) - .5) / c.a;
				if (dx >= 1) continue;
				const ragged = .002 * checks(a, b) + .001 * tip(a, b) + 27e-5 * pore;
				const dy = Math.abs(fract(b - c.y + ragged + .5) - .5) / c.b;
				const taper = 1 - dx * dx;
				crack += 1 - ramp(.1 * taper, .24 + .73 * taper, dy);
				lip += 1 - ramp(.6 * taper, .42 + 1.82 * taper, dy);
			}
			const tooth = pits(a, b), rain = weather(a, b), cuts = adze(a, b);
			const worn = ramp(.26, .55, .69 * rain + .48 * fibre + .32 * tooth + .37 * coarse);
			const grit = random() - .5;
			const seam = 1 - ramp(4e-4, .0029, edge + 65e-5 * tooth);
			const bevel = 1 - ramp(.001, .0068, edge);
			const edgeWear = bevel * (1 - seam);
			const tone = 1 + (.26 * rain + .12 * cuts + .21 * coarse + .18 * fibre + .09 * pore + .115 * grit) + (board?.tint || 0) - .14 * channel - .32 * knot - .26 * collar - .58 * crack + .096 * lip - .59 * seam + .055 * edgeWear + .12 * fleck;
			const exposed = door ? .42 * worn + .47 * edgeWear : clamp(worn + .37 * (lip - crack));
			const p = door ? (h - 1 - i) * w + j : (h - 1 - j) * w + i, n = p * 4;
			paint.data[n] = 205 * tone + 51 * exposed;
			paint.data[n + 1] = 205 * tone - 70 * exposed - 10 * knot;
			paint.data[n + 2] = 203 * tone - 123 * exposed - 12 * knot;
			paint.data[n + 3] = 255;
			orm.data[n] = 255;
			orm.data[n + 1] = 8 * Math.round(32 * clamp((door ? .64 : .78) + .1 * rain - .16 * fibre + .18 * channel + .1 * knot + .15 * worn + .26 * crack + .31 * seam - .2 * edgeWear - .08 * fleck));
			orm.data[n + 2] = 0;
			orm.data[n + 3] = 255;
			height[p] = .53 * coarse + .37 * fibre + .26 * pore + .23 * tooth + .16 * grit + .78 * cuts - .53 * channel - .54 * collar - .38 * knot - 1.42 * crack + .18 * lip - .21 * worn - 1.5 * seam - 1.72 * bevel;
		}
	}
	const du = 5e-4 * w / uMetres, dv = 5e-4 * h / vMetres;
	for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
		const p = y * w + x, n = p * 4;
		const nx = (height[p + (x ? -1 : w - 1)] - height[p + (x + 1 < w ? 1 : 1 - w)]) * du;
		const ny = (height[p + (y + 1 < h ? w : w - w * h)] - height[p + (y ? -w : w * h - w)]) * dv;
		const scale = 127 / Math.sqrt(1 + nx * nx + ny * ny);
		normal.data[n] = 128 + scale * nx;
		normal.data[n + 1] = 127 - scale * ny;
		normal.data[n + 2] = 128 + scale;
		normal.data[n + 3] = 255;
	}
	return {
		map: texture(paint, T.SRGBColorSpace),
		normalMap: texture(normal),
		roughnessMap: texture(orm)
	};
}
function surface(door, index) {
	if (!surfaces.has(door)) {
		const sheet = mapsFor(door), variants = [sheet];
		for (let i = 1; i < 8; i++) {
			const maps = {};
			for (const [role, source] of Object.entries(sheet)) {
				const t = source.clone();
				t.offset.set(fract(i * .38197), fract(i * .26987));
				t.updateMatrix();
				maps[role] = t;
			}
			variants.push(maps);
		}
		surfaces.set(door, variants);
	}
	return surfaces.get(door)[index];
}
function oakFinish(color, { door = false, variant = 0 } = {}) {
	const tint = new T.Color(color);
	const index = (Math.trunc(variant) || 0) & 7;
	const key = [
		tint.r,
		tint.g,
		tint.b,
		door,
		index
	].join("/");
	if (!materials.has(key)) {
		const maps = surface(door, index);
		const multiplier = maps.map ? 1.68 : 1;
		const m = new T.MeshStandardMaterial({
			...maps,
			color: new T.Color(clamp(tint.r * multiplier), clamp(tint.g * multiplier), clamp(tint.b * multiplier)),
			roughness: maps.roughnessMap ? 1 : door ? .66 : .8,
			metalness: 0,
			normalScale: new T.Vector2(1, -1),
			side: door ? T.DoubleSide : T.FrontSide
		});
		if (maps.roughnessMap) m.metalnessMap = maps.roughnessMap;
		m.userData.oakTint = tint.getHex();
		if (!door) m.userData.materialRole = "timber";
		materials.set(key, m);
	}
	return materials.get(key);
}
function clearOakFinish() {
	for (const material of materials.values()) material.dispose();
	for (const variants of surfaces.values()) for (const maps of variants) for (const map of Object.values(maps)) map.dispose();
	materials.clear();
	surfaces.clear();
}

//#endregion
export { clearOakFinish, oakFinish };