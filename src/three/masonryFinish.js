import * as T from "three";

//#region ../src/three/masonryFinish.js
const size = 1024;
const tiles = /* @__PURE__ */ new Map();
const surfaces = /* @__PURE__ */ new Map();
const profiles = {
	block: {
		rows: [
			4,
			5,
			4,
			4,
			5,
			4,
			5,
			4
		],
		jitter: .25,
		warp: .0058,
		gap: .009,
		depth: .009,
		base: 9276549
	},
	rubble: {
		rows: [
			6,
			8,
			7,
			5,
			8,
			6,
			7,
			6,
			8,
			7
		],
		jitter: .33,
		warp: .012,
		gap: .01,
		depth: .012,
		base: 9276549
	},
	brick: {
		rows: Array(24).fill(8),
		jitter: .025,
		warp: .0035,
		gap: .009,
		depth: .0055,
		base: 13139307
	}
};
const clamp = (x) => Math.min(1, Math.max(0, x));
const smooth = (t) => t * t * (3 - 2 * t);
const fade = (lo, hi, x) => smooth(clamp((x - lo) / (hi - lo)));
const mix = (a, b, t) => a + (b - a) * t;
const wrap = (x) => x - Math.floor(x);
function sampleAxis(count, stride) {
	const first = new Uint32Array(size), next = new Uint32Array(size), weight = new Float64Array(size);
	for (let i = 0; i < size; i++) {
		const x = (i + .5) / size * count, j = Math.floor(x);
		first[i] = j * stride;
		next[i] = (j + 1) % count * stride;
		weight[i] = smooth(x - j);
	}
	return {
		first,
		next,
		weight
	};
}
function field(w, h, rand, warped = false) {
	const grid = Float32Array.from({ length: w * h }, () => rand() - .5);
	if (!warped) {
		const col = sampleAxis(w, 1), row = sampleAxis(h, w);
		return (x, y) => {
			const i = col.first[x], k = col.next[x], t = col.weight[x], a = row.first[y], b = row.next[y];
			return mix(mix(grid[a + i], grid[a + k], t), mix(grid[b + i], grid[b + k], t), row.weight[y]);
		};
	}
	return (u, v) => {
		const x = wrap(u) * w, y = wrap(v) * h, i = x | 0, j = y | 0, k = (i + 1) % w;
		const a = j * w, b = (j + 1) % h * w, t = smooth(x - i);
		return mix(mix(grid[a + i], grid[a + k], t), mix(grid[b + i], grid[b + k], t), smooth(y - j));
	};
}
function layout(profile, rand) {
	const { rows, jitter } = profile;
	const cuts = (n) => {
		const weights = Array.from({ length: n }, () => 1 + (2 * rand() - 1) * jitter);
		const sum = weights.reduce((a, b) => a + b);
		let at = 0;
		return weights.map((w) => at += 2 * w / sum);
	};
	const ys = cuts(rows.length), courses = [];
	for (let i = 0; i < rows.length; i++) {
		const y0 = ys[i - 1] ?? 0, h = ys[i] - y0, xs = cuts(rows[i]);
		const prior = courses[i - 1];
		let start = 0, score = -1;
		for (let s = 0; s < (profile === profiles.brick ? 1 : 14); s++) {
			const offset = profile === profiles.brick ? i % 2 * .125 : rand() * 2;
			let gap = 1;
			if (prior) for (const x of xs) for (const p of prior.xs) {
				const dist = Math.abs(wrap((x - offset - p + prior.start) * .5 + .5) - .5);
				gap = Math.min(gap, dist);
			}
			if (gap > score) {
				start = offset;
				score = gap;
			}
		}
		const cells = xs.map((end, j) => {
			const x0 = xs[j - 1] ?? 0, w = end - x0;
			const split = profile === profiles.rubble && h > .182 && w > .2 && rand() < .44;
			return {
				x0,
				w,
				tone: rand() - .5,
				iron: rand() - .5,
				age: rand(),
				phase: rand(),
				corners: [
					rand(),
					rand(),
					rand(),
					rand()
				],
				divider: split ? h * (.36 + .28 * rand()) : 0,
				header: split && w > .346 ? w * (.38 + .23 * rand()) : 0
			};
		});
		courses.push({
			start,
			xs,
			cells,
			y0,
			h,
			lean: (rand() - .5) * profile.warp * 1.7
		});
	}
	return {
		ys,
		courses
	};
}
function texture(data, srgb = false) {
	const canvas = typeof document !== "undefined" ? document.createElement("canvas") : typeof OffscreenCanvas !== "undefined" ? new OffscreenCanvas(size, size) : null;
	if (canvas) canvas.width = canvas.height = size;
	const ctx = canvas?.getContext("2d"), image = ctx?.createImageData?.(size, size);
	let t;
	if (image?.data?.set && ctx?.putImageData) {
		image.data.set(data);
		ctx.putImageData(image, 0, 0);
		t = new T.CanvasTexture(canvas);
	} else {
		t = new T.DataTexture(new Uint8Array(data.buffer), size, size);
		t.flipY = true;
	}
	t.wrapS = t.wrapT = T.RepeatWrapping;
	t.repeat.set(.5, .5);
	t.updateMatrix();
	t.anisotropy = 8;
	t.generateMipmaps = true;
	t.minFilter = T.LinearMipmapLinearFilter;
	t.magFilter = T.LinearFilter;
	if (srgb) t.colorSpace = T.SRGBColorSpace;
	t.needsUpdate = true;
	return t;
}
function bake(style) {
	const profile = profiles[style], brick = style === "brick", rubble = style === "rubble";
	let seed = brick ? 1617 : rubble ? 2193 : 72883;
	const rand = () => (seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296;
	const { ys, courses } = layout(profile, rand);
	const large = field(6, 5, rand), medium = field(19, 23, rand), chips = field(63, 58, rand);
	const grit = field(141, 167, rand), sand = field(283, 251, rand), lamina = field(9, 161, rand, true);
	const north = field(9, 7, rand), east = field(8, 12, rand);
	const data = () => new Uint8ClampedArray(4 * size * size);
	const pigment = data(), orm = data(), normals = data(), heights = new Float32Array(size * size);
	const corner = rubble ? .0175 : brick ? .0037 : .008;
	const bevel = rubble ? .012 : brick ? .006 : .009;
	for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
		const u = (x + .5) / size, v = (y + .5) / size, i = y * size + x, k = i * 4;
		const a = large(x, y), b = medium(x, y), c = chips(x, y), g = grit(x, y), s = sand(x, y), dust = rand() - .5;
		const bed = lamina(u + .013 * c, v + .031 * a + .004 * b + .001 * g);
		const displacement = profile.warp;
		const Y = 2 * wrap(v + displacement * (north(x, y) + b * .38 + c * .17 + g * .055));
		let ri = 0;
		while (Y >= ys[ri] && ri < ys.length - 1) ri++;
		const row = courses[ri];
		let dy = Y - row.y0, h = row.h;
		const X = 2 * wrap(u + .5 * (row.start + row.lean * (dy / h - .5)) + displacement * (east(x, y) + a * .48 - c * .19 + g * .08));
		let col = 0;
		while (X >= row.xs[col] && col < row.xs.length - 1) col++;
		const cell = row.cells[col];
		let dx = X - cell.x0, w = cell.w, tone = cell.tone;
		if (cell.divider) {
			if (dy < cell.divider) {
				h = cell.divider;
				tone = -.84 * tone;
			} else {
				h -= cell.divider;
				dy -= cell.divider;
				if (cell.header) {
					if (dx < cell.header) w = cell.header;
					else {
						dx -= cell.header;
						w -= cell.header;
						tone = cell.iron;
					}
				}
			}
		}
		const px = Math.min(dx, w - dx), py = Math.min(dy, h - dy);
		const cut = corner * (.32 + cell.corners[(dx > w * .5 ? 1 : 0) + (dy > h * .5 ? 2 : 0)] * 1.35);
		const chip = fade(.06, .43, c * .6 + g * .53 + b * .25 + .1 * s);
		const irregularity = (rubble ? .005 : brick ? .0025 : .0038) * (1.2 * chip + .5 * g + .29 * s + .21 * dust - .23);
		const dist = Math.min(px, py, (px + py - cut) * .7071) - profile.gap * .5 - irregularity;
		const rock = fade(-.0018, .0018, dist);
		const round = fade(-.001, bevel * (1 + chip * .6), dist);
		const boss = fade(.018, .049, dist + .01 * c + .006 * g);
		const pock = fade(.26, .51, s + .21 * dust + .19 * g);
		const rust = fade(.11, .47, a * .53 + b * .5 + c * .29 + g * .18);
		const stripe = fade(.18, .48, bed) * fade(-.18, .34, b + .33 * a);
		const chisel = fade(.36, 1, Math.sin(2 * Math.PI * (u * 163 + v * 91 + .43 * b + .17 * c + .11 * g + cell.phase)));
		const tooling = brick ? 0 : chisel * (1 - boss) * (.48 + g) * rock;
		const fleck = fade(.25, .55, g + .24 * dust + .3 * c);
		const granule = .5 * g + .42 * s + .45 * dust;
		const lift = profile.depth * (.82 + .38 * cell.age + .28 * tone);
		const planes = Math.abs(g + .53 * c + .42 * b) - .264;
		const splitFace = (rubble ? .012 : brick ? .0025 : .0065) * (a * .42 + b * .61 + c * .34 + bed * .135 + .35 * planes);
		const pores = .00133 * granule - .00217 * pock + .0011 * fleck - .0013 * tooling;
		heights[i] = round * (lift + (brick ? 0 : boss * ((rubble ? .006 : .004) + splitFace)) + splitFace * .61) + pores * (.81 + .4 * boss) + c * .0018;
		const face = rock * (1 - .45 * (fade(.009, .001, dist + .003 * g) * fade(-.2, .26, b + .42 * c + .18 * g)));
		const joint = .765 + .137 * a + .22 * b + .18 * c + .29 * granule - .19 * pock;
		const erosion = (1 - round) * rock;
		const mineral = 1 + tone * (brick ? .265 : rubble ? .34 : .24) + .106 * a + .134 * b + .097 * c + .193 * granule + .036 * bed + .064 * stripe - .24 * pock + .079 * fleck - .06 * tooling - .056 * erosion;
		const warm = cell.iron * .64 + rust * .47;
		const lichen = brick ? 0 : fade(.14, .41, b * .52 + c * .52 + g * .38 + cell.age * .18) * fade(.065, .005, dist);
		const red = (brick ? 141 : rubble ? 126 : 132) + warm * (brick ? 22 : 17);
		const green = (brick ? 77 : rubble ? 105 : 117) - warm * (brick ? 18 : 4);
		const blue = (brick ? 56 : rubble ? 94 : 104) - warm * (brick ? 18 : 16);
		pigment[k] = mix(203 * joint, red * mineral - lichen * 22, face);
		pigment[k + 1] = mix(193 * joint, green * mineral - lichen * 7, face);
		pigment[k + 2] = mix(171 * joint, blue * mineral - lichen * 27, face);
		pigment[k + 3] = 255 * face;
		const recess = (1 - round) * (.28 + .09 * chip);
		orm[k] = 255 * clamp(.984 - recess - .25 * pock - .08 * erosion);
		orm[k + 1] = 255 * clamp(mix(.94, .791 + .096 * cell.iron + .072 * c + .09 * boss, rock) + .06 * pock + .065 * granule);
		orm[k + 2] = 0;
		orm[k + 3] = 255;
	}
	for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
		const k = (y * size + x) * 4;
		const dx = (heights[y * size + (x + size - 1) % size] - heights[y * size + (x + 1) % size]) * size * .25;
		const dy = (heights[(y + 1) % size * size + x] - heights[(y + size - 1) % size * size + x]) * size * .25;
		const scale = 127 / Math.sqrt(1 + dx * dx + dy * dy);
		normals[k] = 128 + scale * dx;
		normals[k + 1] = 128 + scale * dy;
		normals[k + 2] = 128 + scale;
		normals[k + 3] = 255;
	}
	return {
		pigment,
		normalMap: texture(normals),
		response: texture(orm),
		heights: rubble ? heights : null
	};
}
function albedo(style, source, colour) {
	const ref = profiles[style].base;
	const delta = [
		16,
		8,
		0
	].map((shift) => {
		const tint = (colour >> shift & 255) / (ref >> shift & 255) - 1;
		return tint > 0 ? .8 * tint : tint;
	});
	const result = new Uint8ClampedArray(source.length);
	for (let i = 0; i < source.length; i += 4) {
		const mask = source[i + 3] / 255;
		for (let k = 0; k < 3; k++) result[i + k] = source[i + k] * (1 + delta[k] * mask);
		result[i + 3] = 255;
	}
	return texture(result, true);
}
function exposure(shader) {
	shader.vertexShader = "varying vec3 wallPoint;\n" + shader.vertexShader.replace("#include <begin_vertex>", `
    #include <begin_vertex>
    wallPoint=(modelMatrix*vec4(position,1.)).xyz;
  `);
	shader.fragmentShader = "varying vec3 wallPoint;\n" + shader.fragmentShader.replace("#include <map_fragment>", `
      #include <map_fragment>
      float run=wallPoint.x+wallPoint.z;
      float spot=sin(run*2.7+.53*sin(wallPoint.y*5.6))+sin(wallPoint.y*3.1+run*1.6);
      float streak=.48*sin(run*19.7+.21*spot)+.52*cos(run*8.95+.2*wallPoint.y);
      float splash=1.-smoothstep(.0,.32+.06*spot+.1*streak,abs(wallPoint.y));
      float wallTone=.055*spot+.044*streak;
      diffuseColor.rgb*=mix(vec3(1.+wallTone),vec3(.49,.54,.43)+wallTone*.7,splash);
    `).replace("#include <roughnessmap_fragment>", `
      #include <roughnessmap_fragment>
      roughnessFactor*=1.-.24*splash;
    `);
}
function brickExposure(shader) {
	exposure(shader);
	shader.vertexShader = shader.vertexShader.replace("#include <project_vertex>", `
    #include <project_vertex>
    vec3 nWall=inverseTransformDirection(normalMatrix*normal,viewMatrix);
    if(abs(nWall.y)<.001){
      float along=dot(wallPoint.xz,vec2(nWall.z,-nWall.x));
      vec2 bond=vec2(along,wallPoint.y)*.5;
      vMapUv=bond; vNormalMapUv=bond; vAoMapUv=bond;
      vRoughnessMapUv=bond; vMetalnessMapUv=bond;
    }
  `);
}
function masonryFinish(color, style = "block") {
	if (!Object.hasOwn(profiles, style)) throw Error("Unknown masonry style: " + style);
	const target = new T.Color(color ?? profiles[style].base).getHex(T.SRGBColorSpace);
	const key = style + "/" + target;
	if (surfaces.has(key)) return surfaces.get(key);
	if (!tiles.has(style)) tiles.set(style, bake(style));
	const { pigment, normalMap, response } = tiles.get(style);
	const mat = new T.MeshStandardMaterial({
		side: T.DoubleSide,
		map: albedo(style, pigment, target),
		normalMap,
		aoMap: response,
		roughnessMap: response,
		metalnessMap: response,
		roughness: 1,
		metalness: 0
	});
	mat.name = {
		block: "Werkstein",
		rubble: "Bruchstein",
		brick: "Backstein"
	}[style] + " · Kalkmörtel";
	mat.userData = {
		materialRole: "masonry",
		masonryStyle: style
	};
	mat.onBeforeCompile = style === "brick" ? brickExposure : exposure;
	surfaces.set(key, mat);
	return mat;
}
function plinthRelief(mesh, { distant = false } = {}) {
	if (mesh.userData.plinthFace !== "vertical" || mesh.material?.userData?.masonryStyle !== "rubble") return;
	const heights = tiles.get("rubble")?.heights;
	const a = mesh.geometry.attributes.position;
	if (!heights || a.count !== 36 || mesh.geometry.index) return;
	const b = new T.Box3().setFromBufferAttribute(a), w = b.max.x, d = b.max.z;
	const h = b.max.y * mesh.scale.y;
	if (w !== -b.min.x || d !== -b.min.z || b.min.y !== 0 || !(h > .02)) return;
	const step = Math.max(distant ? .036 : .011, Math.sqrt(4 * (w + d) * h / 148e3));
	const nx = Math.ceil(2 * w / step), nz = Math.ceil(2 * d / step), rows = Math.ceil(h / step);
	const corners = [
		[-w, d],
		[w, d],
		[w, -d],
		[-w, -d]
	];
	const start = [
		-w,
		w,
		w + 2 * d,
		-w - 2 * d
	];
	const count = (2 * nx + 2 * nz + 4) * (rows + 1) + 8;
	const xyz = new Float32Array(count * 3), uv = new Float32Array(count * 2), normal = new Float32Array(count * 3);
	const ids = new (count > 65535 ? Uint32Array : Uint16Array)(12 * (nx + nz) * rows + 12);
	function recess(u, y) {
		const ix = Math.floor(wrap(u * .5) * size), iy = Math.floor(wrap(-y * .5) * size);
		return fade(0, .026, h - y) * fade(0, .014, y) * Math.min(.015, Math.max(0, .017 - heights[iy * size + ix] * .86));
	}
	let p = 0, k = 0;
	function vertex(x, y, z, u, v, a, b, c) {
		xyz[3 * p] = x;
		xyz[3 * p + 1] = y / mesh.scale.y;
		xyz[3 * p + 2] = z;
		uv[p * 2] = u;
		uv[p * 2 + 1] = v;
		normal[p * 3] = a;
		normal[p * 3 + 1] = b;
		normal[p * 3 + 2] = c;
		p++;
	}
	for (let f = 0; f < 4; f++) {
		const [x, z] = corners[f], [r, s] = corners[(f + 1) % 4];
		const length = Math.abs(r - x) + Math.abs(s - z), columns = f % 2 ? nz : nx;
		const dx = Math.sign(r - x), dz = Math.sign(s - z);
		for (let row = 0; row <= rows; row++) {
			const y = h * row / rows;
			const left = recess(start[f], y), right = recess(start[(f + 1) % 4], y);
			for (let j = 0; j <= columns; j++) {
				const along = length * j / columns, u = start[f] + along;
				const l = 1 - fade(0, .046, along), r = 1 - fade(0, .046, length - along);
				const delta = mix(recess(u, y), left, l) * (1 - r) + right * r;
				const tangent = along + left * l - right * r;
				const edge = .54 * (1 - fade(0, .018, length - along) - (1 - fade(0, .018, along)));
				const unit = 1 / Math.hypot(1, edge);
				vertex(x + dx * tangent + dz * delta, y, z + dz * tangent - dx * delta, u, y, unit * (-dz + dx * edge), 0, unit * (dx + dz * edge));
				if (!row || !j) continue;
				const q = p - 1, below = q - columns - 1;
				ids[k++] = below - 1;
				ids[k++] = below;
				ids[k++] = q;
				ids[k++] = below - 1;
				ids[k++] = q;
				ids[k++] = q - 1;
			}
		}
	}
	for (const sign of [-1, 1]) {
		const i = p;
		for (const [x, z] of corners) vertex(x, sign < 0 ? 0 : h, z, x, z, 0, sign, 0);
		ids.set(sign < 0 ? [
			i,
			i + 2,
			i + 1,
			i,
			i + 3,
			i + 2
		] : [
			i,
			i + 1,
			i + 2,
			i,
			i + 2,
			i + 3
		], k);
		k += 6;
	}
	const geo = new T.BufferGeometry();
	geo.setAttribute("position", new T.BufferAttribute(xyz, 3));
	geo.setAttribute("normal", new T.BufferAttribute(normal, 3));
	geo.setAttribute("uv", new T.BufferAttribute(uv, 2));
	geo.setIndex(new T.BufferAttribute(ids, 1));
	return geo;
}
function clearMasonryFinish() {
	for (const mat of surfaces.values()) {
		mat.map.dispose();
		mat.dispose();
	}
	for (const { normalMap, response } of tiles.values()) {
		normalMap.dispose();
		response.dispose();
	}
	surfaces.clear();
	tiles.clear();
}

//#endregion
export { clearMasonryFinish, masonryFinish, plinthRelief };