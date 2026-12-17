import * as THREE from "three";

//#region ../src/three/roofFinish.js
const SIZE = 768;
const TILE_METRES = 2;
const PIXEL_METRES = TILE_METRES / SIZE;
const REPEAT = TILE_METRES ** -1;
const MATERIALS = /* @__PURE__ */ new Map();
const SURFACES = /* @__PURE__ */ new Map();
const TEXTURES = /* @__PURE__ */ new Set();
const STYLES = {
	biber: {
		label: "Biberschwanz",
		rows: 14,
		columns: 12,
		shape: "round",
		baseHeight: .016,
		relief: .0048,
		roughness: .88,
		normalScale: .92,
		variation: .083,
		seam: [
			.35,
			.3,
			.25
		],
		grain: .026
	},
	hohlpfanne: {
		label: "Hohlpfanne",
		rows: 6,
		columns: 8,
		shape: "pan",
		baseHeight: .013,
		relief: .012,
		roughness: .91,
		normalScale: .62,
		variation: .06,
		seam: [
			.16,
			.12,
			.09
		],
		grain: .018
	},
	schiefer: {
		label: "Schiefer",
		rows: 12,
		columns: 8,
		shape: "slate",
		baseHeight: .006,
		relief: .0014,
		roughness: .96,
		normalScale: .48,
		variation: .08,
		seam: [
			.12,
			.13,
			.14
		],
		grain: .026
	},
	stroh: {
		label: "Strohdeckung",
		rows: 12,
		columns: 12,
		shape: "straw",
		baseHeight: .024,
		relief: .0026,
		roughness: .98,
		normalScale: .42,
		variation: .055,
		seam: [
			.25,
			.2,
			.12
		],
		grain: .032
	}
};
const STYLE_ALIASES = {
	ton: "biber",
	clay: "biber",
	"biberschwanz": "biber",
	falz: "hohlpfanne",
	falzziegel: "hohlpfanne",
	s_panne: "hohlpfanne"
};
const clamp = (value, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, value));
const fract = (value) => value - Math.floor(value);
const mod = (value, divisor) => (value % divisor + divisor) % divisor;
const smooth = (value) => {
	const t = clamp(value);
	return t * t * (3 - 2 * t);
};
function hashUnit(x, y, seed) {
	let value = Math.imul(x | 0, 73244475) ^ Math.imul(y | 0, 295559667) ^ seed;
	value = Math.imul(value ^ value >>> 16, 73244475);
	value = Math.imul(value ^ value >>> 16, 73244475);
	return ((value ^ value >>> 16) >>> 0) / 4294967296;
}
function periodicNoise(columns, rows, seed) {
	let state = seed >>> 0 || 1;
	const cells = new Float32Array(columns * rows);
	for (let i = 0; i < cells.length; i++) {
		state = Math.imul(state, 1664525) + 1013904223 >>> 0;
		cells[i] = state / 4294967296 - .5;
	}
	return (u, v) => {
		const px = fract(u) * columns, py = fract(v) * rows;
		const x = Math.floor(px), y = Math.floor(py), tx = smooth(px - x), ty = smooth(py - y);
		const x1 = (x + 1) % columns, y1 = (y + 1) % rows;
		const a = cells[y * columns + x], b = cells[y * columns + x1];
		const c = cells[y1 * columns + x], d = cells[y1 * columns + x1];
		const upper = a + (b - a) * tx;
		return upper + (c + (d - c) * tx - upper) * ty;
	};
}
function rgbaTexture(pixels, name, rows = SIZE) {
	let texture;
	let canvas = null;
	if (typeof OffscreenCanvas !== "undefined") canvas = new OffscreenCanvas(SIZE, rows);
	else if (typeof document !== "undefined" && document.createElement) {
		canvas = document.createElement("canvas");
		canvas.width = SIZE;
		canvas.height = rows;
	}
	if (canvas) {
		const context = canvas.getContext("2d", { alpha: false });
		const image = context?.createImageData?.(SIZE, rows);
		if (context && image) {
			image.data.set(pixels);
			context.putImageData(image, 0, 0);
			texture = new THREE.CanvasTexture(canvas);
		}
	}
	texture ??= new THREE.DataTexture(pixels, SIZE, rows, THREE.RGBAFormat, THREE.UnsignedByteType);
	texture.name = name;
	texture.colorSpace = name.includes("albedo") ? THREE.SRGBColorSpace : THREE.NoColorSpace;
	texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
	texture.magFilter = THREE.LinearFilter;
	texture.minFilter = THREE.LinearMipmapLinearFilter;
	texture.generateMipmaps = true;
	texture.anisotropy = 8;
	texture.repeat.set(REPEAT, REPEAT * SIZE / rows);
	texture.updateMatrix();
	texture.needsUpdate = true;
	texture.userData = {
		...texture.userData || {},
		roofFinishTexture: true,
		metresPerRepeat: [TILE_METRES, rows * PIXEL_METRES]
	};
	TEXTURES.add(texture);
	return texture;
}
function makeSurface(style) {
	if (SURFACES.has(style)) return SURFACES.get(style);
	const spec = STYLES[style], pitch = SIZE / spec.columns, rise = SIZE / spec.rows;
	const albedo = new Uint8Array(SIZE * SIZE * 4);
	const height = new Float32Array(SIZE * SIZE);
	const roughness = new Uint8Array(SIZE * SIZE * 4);
	const broad = periodicNoise(6, 8, 177 + spec.rows * 13 + spec.columns);
	const firing = periodicNoise(26, 34, 583 + spec.rows * 19);
	const pores = periodicNoise(112, 124, 919 + spec.columns * 23);
	const lichens = periodicNoise(57, 63, 2417 + spec.rows * 29);
	const indexForTile = (x, y, offsetX = 0, offsetY = 0) => {
		x += offsetX;
		y += offsetY;
		const row = Math.floor(y / rise);
		const shift = mod(row, 2) ? pitch * .5 : 0;
		const column = Math.floor((x - shift) / pitch);
		const centerX = shift + (column + .5) * pitch;
		return {
			row,
			column,
			localX: x - centerX,
			v: (y - row * rise) / rise,
			idRow: mod(row, spec.rows),
			idColumn: mod(column, spec.columns)
		};
	};
	const tiles = Array.from({ length: spec.rows }, (_, j) => Array.from({ length: spec.columns }, (_, i) => ({
		radius: pitch * (.479 + hashUnit(i, j, 1045) * .016),
		offset: (hashUnit(i, j, 2213) - .5) * pitch * .042,
		firing: hashUnit(i, j, 4071) * 2 - 1,
		slant: (hashUnit(i, j, 8683) - .5) * .055
	})));
	const biberLayer = (x, y) => {
		const start = Math.ceil((y - pitch * .55) / rise);
		let above = pitch * 2;
		for (let row = start; row <= start + 2; row++) {
			const colCoord = x / pitch - (mod(row, 2) ? .5 : 0), col = Math.round(colCoord);
			const tile = tiles[mod(row, spec.rows)][mod(col, spec.columns)];
			const dx = (colCoord - col) * pitch;
			const dy = y - row * rise - tile.offset - tile.slant * dx;
			const d = tile.radius - Math.hypot(dx, Math.max(dy, 0));
			if (d < 0) {
				above = Math.min(above, -d);
				continue;
			}
			const t = clamp(.65 - (tile.radius - dy) / (2 * rise), 0, 1);
			return {
				inside: true,
				edgeDistance: d,
				across: dx / tile.radius,
				toeDistance: dy > 0 ? d : tile.radius - dy,
				tileFiring: tile.firing,
				face: .7 + .71 * t,
				tileGradient: t,
				lap: above,
				layer: 0
			};
		}
		return {
			inside: false,
			layer: 0
		};
	};
	const tileShape = (x, y, tile) => {
		const { row, column, localX, v, idRow, idColumn } = tile;
		const random = hashUnit(idColumn, idRow, 1009 + spec.columns * 3);
		const halfWidth = pitch * (.94 + random * .045) * .5;
		const along = v * rise;
		rise - along;
		const tileFiring = hashUnit(idColumn, idRow, 4001 + spec.rows * 5) * 2 - 1;
		if (spec.shape === "slate") {
			const chipped = (hashUnit(idColumn + 7, idRow + 13, 7043) - .5) * .075;
			const lowerEdge = .955 + .035 * Math.sin(localX / Math.max(1, halfWidth) * 7.5 + tileFiring * 2.6) + chipped;
			const corner = smooth((.105 - (1 - Math.abs(localX) / halfWidth)) / .105);
			const cutCorner = v > lowerEdge - .11 && corner > 0 && v > lowerEdge - .11 * corner;
			const edgeDistance = Math.min(halfWidth - Math.abs(localX), (lowerEdge - v) * rise);
			return {
				inside: Math.abs(localX) < halfWidth && v < lowerEdge && !cutCorner,
				edgeDistance,
				across: localX / halfWidth,
				along,
				toeDistance: (lowerEdge - v) * rise,
				tileFiring,
				face: .5 + .008 * (1 - Math.abs(localX / halfWidth))
			};
		}
		const wave = Math.sin((v * 1.35 + tileFiring * .09) * Math.PI * 2);
		const half = halfWidth * (1 + (spec.shape === "pan" ? .018 * wave : .006 * wave));
		const edgeDistance = Math.min(half - Math.abs(localX), (.985 - v) * rise);
		return {
			inside: Math.abs(localX) < half && v < .985,
			edgeDistance,
			across: localX / halfWidth,
			along,
			toeDistance: (1 - v) * rise,
			tileFiring,
			face: spec.shape === "pan" ? .52 : .56
		};
	};
	for (let y = 0; y < SIZE; y++) {
		const v = (y + .5) / SIZE;
		for (let x = 0; x < SIZE; x++) {
			const u = (x + .5) / SIZE;
			const pixel = y * SIZE + x, offset = pixel * 4;
			const macro = broad(u, v), mid = firing(u, v), pore = pores(u, v);
			const tile = indexForTile(x + .5, y + .5);
			let face = null;
			let layer = 0;
			if (spec.shape === "straw") {
				const bundleTone = hashUnit(Math.floor((x + (mod(tile.idRow, 2) ? pitch * .5 : 0)) / (pitch / 2)), tile.idRow, 8627) - .5;
				const waviness = Math.sin(v * Math.PI * 2 * 18 + Math.sin(u * Math.PI * 2 * 5) * .5);
				const fiber = Math.sin((x + Math.sin(y / 23 + bundleTone * 4) * 1.7) * Math.PI * .76);
				const band = tile.v > .94;
				face = {
					inside: !band,
					edgeDistance: band ? -1 : 3.5,
					tileFiring: bundleTone * .7 + waviness * .2,
					face: .56 + .018 * fiber + .01 * waviness,
					across: fiber,
					along: tile.v * rise,
					toeDistance: (1 - tile.v) * rise,
					fiber,
					bundleTone
				};
			} else if (spec.shape === "round") {
				face = biberLayer(x + .5, y + .5);
				layer = face.layer;
			} else face = tileShape(x + .5, y + .5, tile);
			if (!face.inside) {
				const mortarTone = .94 + macro * .06 + pore * .025;
				albedo[offset] = Math.round(255 * clamp(spec.seam[0] * mortarTone));
				albedo[offset + 1] = Math.round(255 * clamp(spec.seam[1] * mortarTone));
				albedo[offset + 2] = Math.round(255 * clamp(spec.seam[2] * mortarTone));
				albedo[offset + 3] = 255;
				height[pixel] = spec.shape === "straw" ? .016 + macro * 7e-4 : .0024 + macro * 45e-5;
				roughness[offset] = roughness[offset + 1] = roughness[offset + 2] = 251;
				roughness[offset + 3] = 255;
				continue;
			}
			const { edgeDistance, across, tileFiring, toeDistance } = face;
			const round = spec.shape === "round";
			const edge = 1 - smooth(edgeDistance * PIXEL_METRES / (round ? .006 : .009));
			const headlap = round ? Math.exp(-face.lap * PIXEL_METRES / .011) : spec.shape === "straw" ? 0 : Math.exp(-(((tile.v - .055) / .095) ** 2));
			const tileTone = spec.shape === "straw" ? face.tileFiring : tileFiring;
			const basePigment = spec.shape === "straw" ? .955 : spec.shape === "round" ? .903 : .886;
			const tileGradient = spec.shape === "round" ? face.tileGradient : 0;
			const value = clamp(basePigment + tileTone * spec.variation + macro * .016 + mid * .024 + pore * spec.grain + (tileGradient - .48) * .13, .7, .995);
			const lichen = spec.shape === "straw" ? 0 : smooth((lichens(u, v) - .34) * 8) * .62;
			const edgeDarkening = layer ? .105 : spec.shape === "round" ? .17 : .075;
			let r = value + tileTone * .024 - edge * edgeDarkening - lichen * .032;
			let g = value - tileTone * .003 + lichen * .075 - edge * (edgeDarkening + .006);
			let b = value - tileTone * .04 + lichen * .12 - edge * (edgeDarkening + .012);
			if (spec.shape === "pan") {
				const channel = Math.cos(across * Math.PI * 1.25);
				const shoulder = Math.exp(-(((across - .46) / .14) ** 2));
				r += .014 * shoulder - .021 * channel;
				g += .014 * shoulder - .021 * channel;
				b += .012 * shoulder - .019 * channel;
			} else if (spec.shape === "straw") {
				const strand = face.fiber;
				r += .014 * strand + face.bundleTone * .012;
				g += .008 * strand + face.bundleTone * .008;
				b -= .006 * strand;
			} else if (spec.shape === "slate") {
				const split = smooth((pore + .38) * 2.2) * .021;
				r -= split * .85;
				g -= split * .72;
				b -= split * .6;
			}
			const toeGlaze = (1 - clamp(toeDistance / 7)) * (round ? .005 : .009);
			r += toeGlaze;
			g += toeGlaze * .78;
			b += toeGlaze * .57;
			const overlapShadow = (spec.shape === "round" ? .355 : spec.shape === "slate" ? .048 : .026) * headlap;
			r -= overlapShadow;
			g -= overlapShadow;
			b -= overlapShadow * .92;
			if (spec.shape === "round") {
				const warmRim = Math.exp(-(((edgeDistance * PIXEL_METRES - .006) / .003) ** 2)) * .071;
				const stain = clamp(.43 + macro * .8 + mid * .9 - pore * .71 + headlap * .37);
				const deposit = smooth((lichens(u, v) + pore * .49 + macro * .34 - .42) * 6);
				const mottling = .04 * stain + .015 * Math.sin(across * 37 + mid * 3.1) + .063 * pore + .067 * mid;
				r += .052 * deposit - mottling;
				g += .119 * deposit - .63 * mottling + .017 * tileTone;
				b += .148 * deposit - .38 * mottling + .031 * tileTone;
				r += warmRim;
				g += warmRim * .74;
				b += warmRim * .44;
			}
			if (layer) {
				r *= .86;
				g *= .85;
				b *= .84;
			}
			albedo[offset] = Math.round(255 * clamp(r));
			albedo[offset + 1] = Math.round(255 * clamp(g));
			albedo[offset + 2] = Math.round(255 * clamp(b));
			albedo[offset + 3] = 255;
			let relief = face.face * spec.baseHeight * (layer ? .68 : 1);
			if (spec.shape === "pan") relief += spec.relief * Math.pow(clamp(Math.abs(across)), 1.7);
			else if (spec.shape === "round") relief += spec.relief * (1 - clamp(Math.abs(across)));
			else if (spec.shape === "straw") relief += spec.relief * (.45 + .35 * face.fiber + .2 * Math.sin(y * .15));
			else relief += spec.relief * (.45 + .35 * (1 - Math.abs(across)));
			relief += mid * 45e-5 + pore * 22e-5 + lichen * 45e-5;
			if (spec.shape !== "straw") relief -= edge * (spec.shape === "slate" ? .0032 : .0038);
			relief -= headlap * (spec.shape === "round" ? .0065 : 8e-4);
			height[pixel] = Math.max(2e-4, relief);
			const rough = spec.shape === "straw" ? .91 + .06 * (pore + .5) : spec.shape === "slate" ? .86 + .1 * (pore + .5) + lichen * .08 + headlap * .035 : .8 + .13 * (pore + .5) + lichen * .07 + edge * .05 + headlap * .035;
			const roughByte = Math.round(255 * clamp(rough));
			roughness[offset] = roughness[offset + 1] = roughness[offset + 2] = roughByte;
			roughness[offset + 3] = 255;
		}
	}
	const normal = new Uint8Array(SIZE * SIZE * 4);
	for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
		const left = y * SIZE + mod(x - 1, SIZE), right = y * SIZE + (x + 1) % SIZE;
		const above = mod(y - 1, SIZE) * SIZE + x, below = (y + 1) % SIZE * SIZE + x;
		const nx = (height[left] - height[right]) / (2 * PIXEL_METRES);
		const ny = (height[below] - height[above]) / (2 * PIXEL_METRES);
		const length = Math.hypot(nx, ny, 1), offset = (y * SIZE + x) * 4;
		normal[offset] = Math.round(128 + 127 * nx / length);
		normal[offset + 1] = Math.round(128 + 127 * ny / length);
		normal[offset + 2] = Math.round(128 + 127 / length);
		normal[offset + 3] = 255;
	}
	const surface = {
		map: rgbaTexture(albedo, `roof-${style}-albedo-2m`),
		normalMap: rgbaTexture(normal, `roof-${style}-normal-2m`),
		roughnessMap: rgbaTexture(roughness, `roof-${style}-roughness-2m`)
	};
	SURFACES.set(style, surface);
	return surface;
}
function normalizeColor(color) {
	const value = color?.isColor ? color.clone() : new THREE.Color(color ?? "#9a4a30");
	const srgb = value.clone().convertLinearToSRGB();
	return {
		value,
		key: `#${[
			srgb.r,
			srgb.g,
			srgb.b
		].map((channel) => Math.round(clamp(channel) * 255)).map((channel) => channel.toString(16).padStart(2, "0")).join("")}`
	};
}
function clayRidgeFinish(color) {
	const { value: tint, key } = normalizeColor(color), id = "ridge:" + key;
	if (MATERIALS.has(id)) return MATERIALS.get(id);
	if (!SURFACES.has("ridge")) {
		const rows = 256, albedo = new Uint8ClampedArray(4 * SIZE * rows), normal = new Uint8ClampedArray(albedo.length);
		const bloom = periodicNoise(13, 5, 5841), pit = periodicNoise(116, 51, 3109);
		for (let y = 0; y < rows; y++) for (let x = 0; x < SIZE; x++) {
			const u = x / SIZE, v = y / rows, k = 4 * (y * SIZE + x), grain = hashUnit(x, y, 21) - .5, p = pit(u, v);
			const section = 6 * u + .43 + .009 * bloom(u, v) + .004 * p, t = fract(section);
			const fire = hashUnit(Math.floor(section) % 6, 0, 782) - .5;
			const seam = smooth(t / .028) * smooth((1 - t) / .043), lip = smooth((t - .895) / .088);
			const c = (228 + 21 * fire + 24 * bloom(u, v) + 17 * p + 19 * grain + 14 * lip) * (.43 + .57 * seam);
			albedo.set([
				c,
				c - 7 * fire,
				c - 16 * fire,
				255
			], k);
			const dx = 1.16 * (1 - seam) * (t < .5 ? -1 : 1) - .37 * lip + .12 * grain, dy = .11 * p + .06 * grain;
			const z = 127 / Math.sqrt(1 + dx * dx + dy * dy);
			normal.set([
				128 + z * dx,
				128 + z * dy,
				128 + z,
				255
			], k);
		}
		SURFACES.set("ridge", {
			map: rgbaTexture(albedo, "Ridge albedo", rows),
			normalMap: rgbaTexture(normal, "Ridge normal", rows)
		});
	}
	const m = new THREE.MeshStandardMaterial({
		color: tint,
		...SURFACES.get("ridge"),
		roughness: .83,
		side: THREE.DoubleSide
	});
	m.name = "Tonfirst " + key;
	m.userData = { materialRole: "fired-ridge" };
	MATERIALS.set(id, m);
	return m;
}
function roofFinish(color, style = "biber") {
	const requestedStyle = String(style || "biber").toLowerCase();
	const normalizedStyle = STYLE_ALIASES[requestedStyle] || requestedStyle;
	const chosenStyle = STYLES[normalizedStyle] ? normalizedStyle : "biber";
	const { value: tint, key: colorKey } = normalizeColor(color);
	const cacheKey = `${chosenStyle}:${colorKey}`;
	if (MATERIALS.has(cacheKey)) return MATERIALS.get(cacheKey);
	const spec = STYLES[chosenStyle], maps = makeSurface(chosenStyle);
	const material = new THREE.MeshStandardMaterial({
		color: tint,
		map: maps.map,
		normalMap: maps.normalMap,
		roughnessMap: maps.roughnessMap,
		normalScale: new THREE.Vector2(spec.normalScale, spec.normalScale),
		roughness: spec.roughness,
		metalness: 0,
		side: THREE.DoubleSide,
		envMapIntensity: .72
	});
	material.onBeforeCompile = (shader) => {
		shader.fragmentShader = shader.fragmentShader.replace("#include <map_fragment>", `#include <map_fragment>
      vec2 roofPosition = vMapUv;
      float pits=texture2D(roughnessMap,roofPosition * .353+.67).g;
      float haze=sin(roofPosition.x*3.1+sin(roofPosition.y*3.6))
            +.63*sin(roofPosition.y*7.7+sin(roofPosition.x*6.4));
      diffuseColor.rgb*=1.+.129*haze +.61*(pits-.86);
    `);
	};
	material.name = `Roof ${spec.label} ${colorKey}`;
	material.userData = {
		...material.userData,
		materialRole: "roof-finish",
		roofFinishStyle: chosenStyle,
		roofFinishColor: colorKey,
		metricTexture: {
			repeatMeters: [TILE_METRES, TILE_METRES],
			sourceUvUnits: "metres",
			channelMaps: [
				"albedo",
				"tangent-space normal",
				"roughness"
			]
		}
	};
	MATERIALS.set(cacheKey, material);
	return material;
}
function clearRoofFinish() {
	for (const material of MATERIALS.values()) material.dispose();
	MATERIALS.clear();
	for (const texture of TEXTURES) texture.dispose();
	TEXTURES.clear();
	SURFACES.clear();
}

//#endregion
export { clayRidgeFinish, clearRoofFinish, roofFinish };