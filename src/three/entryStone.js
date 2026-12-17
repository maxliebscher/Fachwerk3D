import * as T from "three";

//#region ../src/three/entryStone.js
const clamp = (x) => Math.min(1, Math.max(0, x));
const ease = (t) => t * t * (3 - 2 * t);
const fade = (a, b, x) => ease(clamp((x - a) / (b - a)));
const mix = (a, b, u) => a + (b - a) * u;
const pi = Math.PI;
const cache = /* @__PURE__ */ new Map();
const width = 1024;
const density = 640;
const tileWidth = width / density;
const bands = [];
let height = 0;
for (const depth of [
	.28,
	.28,
	.28,
	.85,
	0,
	0
]) {
	const start = height + 18, step = Math.round(density * depth);
	const end = start + step + Math.round(.19 * density);
	bands.push({
		start,
		step,
		end
	});
	height = end + 18;
}
function field(w, h, random) {
	const values = Float32Array.from({ length: w * h }, random);
	return (u, v) => {
		const x = (u - Math.floor(u)) * w, y = (v - Math.floor(v)) * h, i = x | 0, j = y | 0;
		const k = (i + 1) % w, lo = w * j, hi = w * ((j + 1) % h), t = ease(x - i);
		return mix(mix(values[lo + i], values[lo + k], t), mix(values[hi + i], values[hi + k], t), ease(y - j));
	};
}
function stoneMaps(relief) {
	if (cache.has(relief)) return cache.get(relief);
	const w = relief ? width : 512, h = relief ? height : 512;
	const albedo = new Uint8ClampedArray(w * h * 4), normal = new Uint8ClampedArray(w * h * 4);
	const finish = new Uint8ClampedArray(w * h * 4), reliefM = new Float32Array(w * h);
	let seed = 84613;
	const rand = () => (seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296;
	const texture = (data, srgb = false) => {
		const canvas = typeof document !== "undefined" ? document.createElement("canvas") : typeof OffscreenCanvas !== "undefined" ? new OffscreenCanvas(w, h) : null;
		if (canvas) {
			canvas.width = w;
			canvas.height = h;
		}
		const ctx = canvas?.getContext("2d"), image = ctx?.createImageData?.(w, h);
		let t;
		if (image?.data?.set && ctx?.putImageData) {
			image.data.set(data);
			ctx.putImageData(image, 0, 0);
			t = new T.CanvasTexture(canvas);
		} else {
			t = new T.DataTexture(new Uint8Array(data.buffer), w, h);
			t.flipY = true;
		}
		t.wrapS = t.wrapT = relief ? T.ClampToEdgeWrapping : T.RepeatWrapping;
		if (srgb) t.colorSpace = T.SRGBColorSpace;
		if (!relief) t.repeat.set(density / w, density / h);
		t.magFilter = T.LinearFilter;
		t.minFilter = T.LinearMipmapLinearFilter;
		t.generateMipmaps = true;
		t.anisotropy = 8;
		t.needsUpdate = true;
		return t;
	};
	const n = (x, y = x) => field(Math.round(w * x / density), Math.round(h * y / density), rand);
	const strata = n(2, 11), warp = n(4), oxide = n(11), cloud = n(24), grain = n(76), pores = n(173);
	const fine = n(91, 38), veins = n(4, 104), streaks = n(62, 6);
	let band = 0;
	for (let y = 0; y < h; y++) {
		if (relief && y >= bands[band].end + 18) band++;
		const row = bands[band], course = relief && !row.step;
		const front = (y - row.start - row.step) / density;
		const drop = clamp(front / .19), back = 1 - fade(0, .061, (y - row.start) / density);
		const top = relief && !course ? 1 - fade(-.005, .014, front) : 0;
		const type = relief ? [
			.91,
			1,
			.86,
			.968,
			.81,
			.76
		][band] : .94;
		const seam = relief ? Math.max(back, fade(.147, .195, front), course ? 1 - fade(0, .036, front) : 0) : 0;
		const damp = relief && (band === 0 || band === 5) ? fade(.26, 1, drop) : 0;
		const edge = relief && !course ? 1 - fade(0, .027, Math.abs(front)) : 0;
		for (let x = 0; x < w; x++) {
			const index = y * w + x, j = index * 4, u = x / w, v = y / h;
			const a = warp(u, v), b = oxide(u, v), c = cloud(u, v), f = grain(u, v), p = pores(u, v);
			const bed = v + (.052 * a + .0047 * c + .001 * f) * density / h;
			const vein = strata(u, bed), lamina = veins(u, bed);
			const seamLine = fade(.58, .93, lamina) * fade(.3, .83, vein);
			const sand = rand() - .5;
			const pit = fade(.73, .97, p + .075 * sand) * fade(.12, .66, f);
			const iron = fade(.52, .92, .35 * vein + .53 * b + .12 * f);
			const flake = fade(.49, .86, f * .38 + p * .18 + c * .44);
			const trace = u - .51 + .034 * (b - .5) + .011 * (c - .5);
			const distance = Math.abs(trace);
			const path = top * fade(.24, .045, distance) * (1 - .82 * back);
			const shoulder = fade(.155, .34, distance);
			const run = streaks(u + .006 * c, v);
			const runoff = relief ? (1 - top) * fade(.38, .93, run) * (.23 + .77 * drop) : 0;
			const wet = clamp(damp * .93 + seam * .55 + runoff * .45 + top * shoulder * .56);
			const moss = fade(.47, .75, a * .22 + c * .32 + f * .14 + b * .32) * wet;
			const groove = Math.sin(2 * pi * (u * Math.round(75 * w / density) + v * Math.round(33 * h / density) + .39 * a + .12 * c + .054 * f));
			const margin = relief ? fade(.017, .029, front) * fade(.172, .159, front) : 0;
			const chisel = fade(-.22, .94, groove) * (.11 + .89 * fade(.27, .75, fine(u, v))) * (.19 + .66 * margin) * (1 - .91 * path);
			const wear = clamp(path * .77 + edge * .32);
			const d = 1 - .26 * seam - .26 * wet - .15 * moss - .08 * runoff;
			const tone = (.985 + .11 * (a - .5) + .16 * (vein - .5) + .064 * (b - .5) + .058 * (c - .5) + (.094 * (f - .5) + .18 * sand - .199 * pit - .12 * chisel + .1 * seamLine) * (1 - .46 * wear) + .05 * flake + .11 * path + .041 * edge) * d * type;
			albedo[j] = tone * (191 + iron * 17 - moss * 33);
			albedo[j + 1] = tone * (171 - iron * 4 - moss * 7);
			albedo[j + 2] = tone * (145 - iron * 18 - moss * 32);
			albedo[j + 3] = 255;
			reliefM[index] = (.00146 * (c - .5) + .00108 * (f - .5) + 36e-5 * sand - .00123 * pit - 69e-5 * chisel + 36e-5 * flake + 41e-5 * seamLine + .002 * (vein - .5)) * (1 - .66 * wear);
			const rough = clamp(.842 - .38 * path - .14 * edge - .31 * wet + .08 * pit + .12 * seam + .089 * (f - .5));
			finish[j] = 255;
			finish[j + 1] = 255 * rough;
			finish[j + 2] = 0;
			finish[j + 3] = 255;
		}
	}
	for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
		const j = 4 * (y * w + x);
		const dx = (reliefM[y * w + (x + w - 1) % w] - reliefM[y * w + (x + 1) % w]) * .5 * density;
		const dy = (reliefM[(y + 1) % h * w + x] - reliefM[(y + h - 1) % h * w + x]) * .5 * density;
		const scale = 127 / Math.sqrt(1 + dx * dx + dy * dy);
		normal[j] = 128 + scale * dx;
		normal[j + 1] = 128 + scale * dy;
		normal[j + 2] = 128 + scale;
		normal[j + 3] = 255;
	}
	const response = texture(finish);
	const maps = {
		map: texture(albedo, true),
		normalMap: texture(normal),
		roughnessMap: response,
		metalnessMap: response
	};
	cache.set(relief, maps);
	return maps;
}
function disposeEntryStone() {
	for (const maps of cache.values()) for (const t of new Set(Object.values(maps))) t.dispose();
	cache.clear();
}
function block(out, center, size, course, seed, tint) {
	const rand = (tag) => .5 + .5 * Math.sin(seed * (7.13 + tag * .847) + tag * 493.13);
	const [w, h, d] = size, cap = course < 4, chart = bands[course];
	const r = Math.min((cap ? .01 : .008) + rand(5) * .009, .22 * h, .1 * d, .12 * w);
	const half = size.map((s) => s * .5);
	const samples = half.map((a, i) => {
		const count = Math.ceil(2 * a / ((cap ? [
			.014,
			.042,
			.016
		] : [
			.052,
			.065,
			.033
		])[i] * (out.distant ? 3 : 1)));
		const line = out.distant ? [-a, -a + .32 * r] : [
			-a,
			-a + .17 * r,
			-a + .45 * r
		];
		for (let n = 0; n <= count; n++) line.push((a - r) * (2 * n / count - 1));
		if (out.distant) line.push(a - .32 * r, a);
		else line.push(a - .45 * r, a - .17 * r, a);
		return line;
	});
	const point = [
		0,
		0,
		0
	], delta = [
		0,
		0,
		0
	];
	function cut(x, y, z) {
		const nose = fade(Math.min(.067, .88 * d), 0, half[2] - z);
		const nearTop = fade(Math.min(.076, .9 * h), 0, half[1] - y) * Math.min(1, h / .095);
		const abrasion = nearTop * fade(.37, .042, Math.abs(center[0] + x - .051 * Math.sin(5.2 * seed))) * mix(.003, .012, nose) * fade(0, .068, z + half[2]);
		const knot = Math.sin(93 * x + seed * 3.13) + .5 * Math.sin(x * 63 + z * 13 + 1.93 * seed) + .26 * Math.sin(x * 127 + seed);
		const chip = nose * nearTop * fade(.64, 1.54, knot) * .006 * fade(.001, .043, half[0] - Math.abs(x));
		const grain = Math.sin(x * 71 + seed * 11 + z * 120) * Math.sin(z * 61 + x * 31 + seed * 2);
		return [abrasion + .72 * chip + nearTop * .0012 * (1 + grain), chip + .3 * abrasion];
	}
	const wallChart = bands[course === 0 ? 5 : 4];
	const shift = Math.min(.48, (tileWidth - w) * .4) * (2 * rand(2) - 1);
	const tilt = (rand(7) - .5) * .004;
	const wet = course === 5;
	for (const [axis, u, v, sign] of [
		[
			2,
			0,
			1,
			1
		],
		[
			2,
			0,
			1,
			-1
		],
		[
			1,
			2,
			0,
			1
		],
		[
			1,
			2,
			0,
			-1
		],
		[
			0,
			1,
			2,
			1
		],
		[
			0,
			1,
			2,
			-1
		]
	]) {
		const base = out.p.length / 3, a = samples[u], b = samples[v];
		const tread = cap && axis === 1 && sign === 1;
		const row = tread || cap && axis === 2 && sign === 1 ? chart : cap ? wallChart : chart;
		const scale = Math.max(tileWidth, w * 1.04);
		point[axis] = sign * half[axis];
		for (let j = 0; j < b.length; j++) for (let i = 0; i < a.length; i++) {
			point[u] = a[i];
			point[v] = b[j];
			for (let k = 0; k < 3; k++) {
				const over = Math.abs(point[k]) - half[k] + r;
				delta[k] = over > 1e-8 ? Math.sign(point[k]) * over : 0;
			}
			const [x, y, z] = point;
			const length = Math.hypot(...delta), round = r / length - 1;
			const X = x + delta[0] * round, Y = y + delta[1] * round, Z = z + delta[2] * round;
			let nx = delta[0] / length, ny = delta[1] / length, nz = delta[2] / length;
			let dy = 0, dz = 0;
			if (cap && Y > -half[1] + .002) {
				[dy, dz] = cut(X, Y, Z);
				const eps = .002, ix = cut(X + eps, Y, Z), iy = cut(X, Y + eps, Z), iz = cut(X, Y, Z + eps);
				const ay = 1 - (iy[0] - dy) / eps, az = (iz[0] - dy) / eps;
				const by = (iy[1] - dz) / eps, bz = 1 - (iz[1] - dz) / eps;
				const det = ay * bz - az * by;
				[ny, nz] = [(bz * ny + by * nz) / det, (ay * nz + az * ny) / det];
				nx += ((ix[0] - dy) * ny + (ix[1] - dz) * nz) / eps;
			}
			const band = Math.sin(25 * X + 22 * Z + 7 * Y + seed) + .59 * Math.cos(52 * X + 46 * Z + 28 * Y + seed * 3);
			const pit = fade(.43, 1.52, band) * (.6 + rand(9) * .74);
			const jagged = (.32 + .22 * Math.sin(86 * X + 51 * Z + 64 * Y + seed) + .77 * pit) * (cap ? .0042 : .008);
			const endX = fade(.036, 0, half[0] - Math.abs(X));
			const endZ = fade(.037, 0, half[2] - Math.abs(Z));
			const high = fade(.035, 0, half[1] - Y);
			const low = fade(.025, 0, half[1] + Y);
			const xCut = endX * jagged * Math.sign(X), zCut = endZ * jagged * Math.sign(Z);
			const rim = Math.max(endZ, endX);
			dy += ((cap ? .75 : 1) * high - low * .4) * rim * jagged + high * Math.max(0, .002 + tilt * X / w);
			out.p.push(center[0] + X - xCut, center[1] + Y - dy, center[2] + Z - dz - zCut);
			const albedo = (.957 + .042 * band - .085 * pit) * (1 - (cap ? .19 : .36) * low - .12 * high * rim - .09 * endX);
			const moss = wet ? fade(.02, -.07, Y) * fade(-1.1, .42, band) : 0;
			out.c.push(tint[0] * albedo * (1 - .38 * moss), tint[1] * albedo * (1 - .07 * moss), tint[2] * albedo * (1 - .31 * moss));
			const n = Math.hypot(nx, ny, nz);
			out.n.push(nx / n, ny / n, nz / n);
			const tx = axis === 0 ? (seed % 2 ? sign : -sign) * z + .43 * (scale - d) * Math.sin(7 * seed) : x + shift;
			const line = tread ? row.start + row.step * (z / d + .5) : row.start + row.step + (row.end - row.start - row.step) * (axis === 1 ? .96 : .5 - y / h);
			out.uv.push(.5 + tx / scale, 1 - line / height);
			if (!i || !j) continue;
			const q = base + j * a.length + i, l = q - 1, k = q - a.length, m = k - 1;
			if (sign === 1) out.idx.push(m, k, q, m, q, l);
			else out.idx.push(m, q, k, m, l, q);
		}
	}
}
function dressedGeometry(box, step, landing, distant) {
	const out = {
		p: [],
		uv: [],
		n: [],
		idx: [],
		c: [],
		distant
	};
	const [w, h, d] = box.getSize(new T.Vector3()).toArray();
	const c = box.getCenter(new T.Vector3()), y0 = box.min.y, rise = h / step;
	const seeded = (n) => .5 + .5 * Math.sin(step * 4.78 + n * 32.176 + 3.1);
	const capH = Math.min(.095, rise * (.585 + .073 * seeded(12)));
	const depthRows = landing && d > .48 ? 2 : 1;
	const joints = (length, preferred, phase, min = 1) => {
		const count = Math.max(min, Math.floor(length / preferred + .48));
		return Array.from({ length: count + 1 }, (_, i) => (i === 0 || i === count ? i : i + .39 * (seeded(phase + i) - .5)) * length / count);
	};
	const stones = [
		[
			.86,
			.806,
			.81
		],
		[
			.8,
			.727,
			.74
		],
		[
			.92,
			.887,
			.92
		],
		[
			.66,
			.657,
			.79
		],
		[
			.73,
			.705,
			.81
		],
		[
			.9,
			.795,
			.751
		],
		[
			.79,
			.797,
			.87
		],
		[
			.88,
			.84,
			.87
		]
	];
	const tint = (id, brightness) => stones[id % stones.length].map((v) => v * brightness);
	function mortar(x, y, z, w, h, d) {
		if (w <= 0 || h <= 0 || d <= 0) return;
		const g = new T.BoxGeometry(w, h, d);
		const a = g.attributes.position, b = g.attributes.normal;
		const first = out.p.length / 3, band = bands[4];
		for (let i = 0; i < a.count; i++) {
			const u = a.getX(i), v = a.getY(i), l = a.getZ(i);
			out.p.push(u + x, v + y, l + z);
			out.n.push(b.getX(i), b.getY(i), b.getZ(i));
			out.c.push(.204, .218, .221);
			out.uv.push(.5 + (b.getX(i) ? l : u) * .45, 1 - (band.start + 36 - v * 80) / height);
		}
		for (const k of g.index.array) out.idx.push(k + first);
		g.dispose();
	}
	const bedHeight = h - capH;
	const wallRows = Math.max(1, Math.round(bedHeight / .126));
	for (let i = 0; i < wallRows; i++) {
		const rise = bedHeight / wallRows;
		const inset = .028 + .009 * seeded(i + 1);
		const runs = joints(d - Math.min(.034, d * .12), .36 + i * .035, 31 + i * 4);
		for (let k = 1; k < runs.length; k++) {
			const depth = runs[k] - runs[k - 1];
			const width = w - 2 * inset;
			const xx = joints(width, .35 + .085 * seeded(i + 23), 233 + i * 17 + k * 2, 2);
			for (let j = 1; j < xx.length; j++) {
				const id = step * 67 + i * 37 + k * 13 + j * 3;
				if (j > 1) mortar(c.x - width * .5 + xx[j - 1], y0 + rise * (i + .5), box.min.z + runs[k - 1] + depth / 2, .004, rise * .89, depth - .036);
				block(out, [
					c.x - width * .5 + (xx[j] + xx[j - 1]) / 2,
					y0 + rise * (i + .5),
					box.min.z + runs[k - 1] + depth / 2
				], [
					xx[j] - xx[j - 1] - .004,
					rise - .001,
					depth - .002
				], i ? 4 : 5, id, tint(id, .74 + .21 * seeded(id)));
			}
		}
	}
	for (let row = 0; row < depthRows; row++) {
		const back = box.min.z + (row === 1 ? d * .52 : 0), front = box.max.z - (row === 0 && depthRows === 2 ? d * .48 : 0);
		const xx = joints(w, (row + step) % 2 ? .413 : .615, 75 + row, 2);
		if (xx.length === 3) xx[1] = w * (step % 4 < 2 ? .388 : .596) + .033 * w * (seeded(row + 66) - .5);
		const top = box.max.y;
		if (row > 0) mortar(c.x, top - capH * .5 - .006, back, w - .047, capH - .023, .001);
		for (let j = 1; j < xx.length; j++) {
			const id = step * 931 + row * 23 + j * 7;
			if (j > 1) mortar(box.min.x + xx[j - 1], top - capH * .5 - .006, (front + back) * .5, .005, capH - .026, front - back - .058);
			const x = box.min.x + (xx[j] + xx[j - 1]) * .5;
			const depth = front - back;
			const course = landing ? 3 : (step + 1) % 3;
			block(out, [
				x,
				top - capH * .5 - .001 * seeded(id),
				(back + front) * .5
			], [
				xx[j] - xx[j - 1] - .005,
				capH,
				depth - .001
			], course, id, tint(id, .9 + .14 * seeded(id)));
		}
	}
	const geo = new T.BufferGeometry();
	geo.setAttribute("position", new T.Float32BufferAttribute(out.p, 3));
	geo.setAttribute("normal", new T.Float32BufferAttribute(out.n, 3));
	geo.setAttribute("uv", new T.Float32BufferAttribute(out.uv, 2));
	geo.setAttribute("color", new T.Float32BufferAttribute(out.c, 3));
	geo.setIndex(out.idx);
	geo.computeBoundingBox();
	geo.computeBoundingSphere();
	return geo;
}
function detailStone(shader) {
	const rock = stoneMaps(false);
	shader.uniforms.grainStone = { value: rock.map };
	shader.uniforms.grainNormal = { value: rock.normalMap };
	const v = "varying vec3 blockP; varying vec3 blockN;\n";
	shader.vertexShader = v + shader.vertexShader.replace("#include <begin_vertex>", `
    #include <begin_vertex>
    blockP=position+modelMatrix[3].xyz;
    blockN=normal;
  `);
	shader.fragmentShader = "uniform sampler2D grainStone,grainNormal;\n" + v + shader.fragmentShader.replace("#include <map_fragment>", `
      #include <map_fragment>
      vec3 blendStone=pow(abs(blockN),vec3(3.));
      blendStone/=max(.001,dot(blendStone,vec3(1.)));
      vec3 xyz=blockP*4.1;
      vec3 mineral=blendStone.x*texture2D(grainStone,xyz.zy).rgb
        +blendStone.y*texture2D(grainStone,xyz.xz).rgb
        +blendStone.z*texture2D(grainStone,xyz.xy).rgb;
      diffuseColor.rgb*=clamp(.65+.82*mineral.g,.70,1.4);
      float ore=clamp(3.*(mineral.r-mineral.b)-.57,-.15,.42);
      diffuseColor.rgb+=vec3(.11,.076,.039)*ore*diffuseColor.rgb;
    `).replace("#include <normal_fragment_maps>", `
      #include <normal_fragment_maps>
      vec2 ripple=blendStone.x*texture2D(grainNormal,xyz.zy).xy+
        blendStone.y*texture2D(grainNormal,xyz.xz).xy+
        blendStone.z*texture2D(grainNormal,xyz.xy).xy;
      normal=normalize(normal+.33*(tbn*vec3(ripple-.5,0.)));
    `);
}
function stoneTint(material, colour) {
	if (material.userData.entryStone && !colour) return material.color.clone();
	let base = colour !== void 0 ? new T.Color(colour) : null;
	const canvas = material.map?.image;
	if (!base && canvas?.getContext) {
		const pixel = canvas.getContext("2d")?.getImageData?.(canvas.width >> 1, canvas.height >> 1, 1, 1)?.data;
		if (pixel?.[3]) base = new T.Color().setRGB(pixel[0] / 255, pixel[1] / 255, pixel[2] / 255, T.SRGBColorSpace);
	}
	const tint = base || new T.Color("#8d8c85");
	tint.multiply(new T.Color(3.78, 3.83, 4.27));
	const peak = Math.max(tint.r, tint.g, tint.b);
	return peak ? tint.multiplyScalar(Math.min(1, .79 * Math.pow(peak, .7)) / peak) : tint;
}
function wholeBox(g, box) {
	const p = g.attributes.position, index = g.index;
	if ((index?.count ?? p.count) !== 36 || g.drawRange.start || g.drawRange.count < 36) return false;
	const corners = [];
	for (let i = 0; i < p.count; i++) {
		let mask = 0;
		for (let k = 0; k < 3; k++) {
			const v = p.getComponent(i, k);
			if (v === box.max.getComponent(k)) mask |= 1 << k;
			else if (v !== box.min.getComponent(k)) return false;
		}
		corners.push(mask);
	}
	const faces = /* @__PURE__ */ new Set();
	for (let j = 0; j < 36; j += 3) {
		const [a, b, c] = [
			j,
			j + 1,
			j + 2
		].map((i) => corners[index ? index.getX(i) : i]);
		const axis = 7 ^ (a ^ b | a ^ c);
		if (![
			1,
			2,
			4
		].includes(axis) || a === b || b === c || a === c) return false;
		faces.add(axis * (a & axis ? 1 : -1));
	}
	return faces.size === 6;
}
function portalStone({ origin, tangent, width, height, band, arched }, tint) {
	const spring = height - (arched ? width * .5 : 0);
	const heightPerBlock = spring / Math.max(1, Math.round(spring / .314));
	const radius = (width + band) / 2;
	const count = 2 * Math.floor(pi * radius / .442) + 1;
	const m = new T.MeshStandardMaterial({
		...stoneMaps(false),
		color: stoneTint(tint).multiplyScalar(.92),
		normalScale: new T.Vector2(.86, .86),
		roughness: 1,
		metalness: 0
	});
	m.name = "Sandstein · Gewände";
	m.userData.entryStone = "portal";
	m.onBeforeCompile = (s) => {
		s.uniforms.sillCentre = { value: new T.Vector3(...origin) };
		s.uniforms.run = { value: new T.Vector3(...tangent) };
		s.uniforms.archLayout = { value: new T.Vector4(spring, heightPerBlock, radius, arched ? count : 0) };
		const vary = "varying vec2 jamb;\n";
		s.vertexShader = vary + "uniform vec3 sillCentre,run;\n" + s.vertexShader.replace("#include <begin_vertex>", `
      #include <begin_vertex>
      vec3 localStone=position-sillCentre;
      jamb=vec2(dot(localStone,run),localStone.y);
    `);
		s.fragmentShader = vary + "uniform vec4 archLayout;\n" + s.fragmentShader.replace("#include <map_fragment>", `
      #include <map_fragment>
      vec2 delta=vec2(jamb.x,jamb.y-archLayout.x);
      float joints=archLayout.w;
      float course=archLayout.y;
      float place=delta.y/course;
      float block=floor(place)+(jamb.x<0.?6.:18.);
      if(delta.y>0.){
        if(joints>0.){
          place=atan(delta.y,delta.x)*joints/PI;
          course=PI*length(delta)/joints;
          block=40.+min(joints-1.,floor(place));
        }else{
          place=delta.y/course;
          block=32.;
        }
      }
      float dist=abs(fract(place+.5)-.5)*course;
      float pixel=max(length(dFdx(jamb)),length(dFdy(jamb)));
      float arris=(1.-smoothstep(.0,.011+.5*pixel,dist))*.014/(.014+pixel);
      float joint=(1.-smoothstep(.0012,.004+.5*pixel,dist))*.009/(.009+pixel);
      float weather=smoothstep(.03,.46,jamb.y);
      float shade=1.+.081*sin(block*23.)+.061*cos(block*13.);
      diffuseColor.rgb*=shade*(.73+.27*weather)*(1.-.24*arris-.47*joint);
    `).replace("#include <normal_fragment_maps>", `
      #include <normal_fragment_maps>
      float recess=-.0042*arris-.0036*joint;
      vec3 dxPortal=dFdx(-vViewPosition),dyPortal=dFdy(-vViewPosition);
      vec3 rightPortal=cross(dyPortal,normal),upPortal=cross(normal,dxPortal);
      float detPortal=dot(dxPortal,rightPortal);
      vec3 offsetPortal=dFdx(recess)*rightPortal+dFdy(recess)*upPortal;
      normal=normalize(normal-sign(detPortal)*offsetPortal/max(abs(detPortal),1.e-10));
    `);
	};
	return m;
}
function projectStone(material, frame, box, step) {
	const span = box.getSize(new T.Vector3()), center = box.getCenter(new T.Vector3());
	const origin = new T.Matrix4();
	if (frame) origin.makeTranslation(-center.x, -box.min.y, -box.max.z).multiply(frame);
	material.onBeforeCompile = (shader) => {
		shader.uniforms.stepPose = { value: origin };
		shader.uniforms.stepShape = { value: new T.Vector4(frame ? span.x : 0, span.y, span.z, span.y / step) };
		const varying = "varying vec3 stoneP,stoneN; varying vec4 stepSize;\n";
		shader.vertexShader = "uniform mat4 stepPose; uniform vec4 stepShape;\n" + varying + shader.vertexShader.replace("#include <begin_vertex>", `
      #include <begin_vertex>
      stoneP=(stepPose*vec4(position,1.)).xyz;
      stoneN=normalize(mat3(stepPose)*normal);
      stepSize=stepShape;
      if(stepShape.x==0.){
        stepSize.xyz=2.*abs(position);
        stoneP.y+=abs(position.y);
        stoneP.z-=abs(position.z);
      }
    `);
		shader.fragmentShader = varying + shader.fragmentShader.replace("#include <map_fragment>", `
        #include <map_fragment>
        vec3 pStone=stoneP;
        float slotH=stepSize.w;
        float topStone=step(.8,stoneN.y),cheek=step(.8,abs(stoneN.x));
        float dxStone=.5*stepSize.x-abs(pStone.x),tail=stepSize.z+pStone.z;
        float dTop=stepSize.y-pStone.y;
        float treadBand=abs(fract(pStone.y/slotH+.5)-.5)*slotH;
        float across=min(dxStone,min(-pStone.z,tail));
        float vertical=mix(dxStone,min(-pStone.z,tail),cheek);
        if(stepSize.z>.57 && dTop>slotH){
          float offset=mix(.42,.61,mod(floor(pStone.y/slotH),2.));
          vertical=min(vertical,abs(tail-offset*stepSize.z));
        }
        float border=mix(min(vertical,treadBand),across,topStone);
        float pixel=max(length(dFdx(pStone)),length(dFdy(pStone)));
        float falloff=(1.-smoothstep(.0,.015+pixel,border))*.015/(.015+pixel);
        float track=topStone*(1.-smoothstep(.01,.38,abs(pStone.x)));
        float base=1.-smoothstep(.0,.145,pStone.y);
        float shoulder=1.-smoothstep(.0,.045,dxStone);
        float stain=(1.-topStone)*base+.31*shoulder*topStone;
        float seam=mix((1.-smoothstep(.0,.018+pixel,treadBand))*.018/(.018+pixel),
                       (1.-smoothstep(.0,.046+pixel,tail))*.046/(.046+pixel),topStone);
        float tone=1.+.21*track-.35*stain-.44*seam-.20*falloff;
        diffuseColor.rgb*=max(.11,tone);
      `).replace("#include <roughnessmap_fragment>", `
        #include <roughnessmap_fragment>
        roughnessFactor*=1.-.39*track-.26*stain;
      `).replace("#include <normal_fragment_maps>", `
        #include <normal_fragment_maps>
        float depthStone=-.006*falloff-.002*seam;
        vec3 tangentX=dFdx(-vViewPosition),tangentY=dFdy(-vViewPosition);
        vec3 rx=cross(tangentY,normal),ry=cross(normal,tangentX);
        float denom=dot(tangentX,rx);
        vec3 lift=dFdx(depthStone)*rx+dFdy(depthStone)*ry;
        normal=normalize(normal-sign(denom)*lift/max(abs(denom),1.e-10));
      `);
	};
}
function finishEntryStone(group, { relief = false, color, distant = false } = {}) {
	const materials = /* @__PURE__ */ new Map(), tints = /* @__PURE__ */ new Map(), surfaces = [], owners = /* @__PURE__ */ new Map();
	group.traverse((mesh) => {
		if (!mesh.isMesh || !mesh.material?.isMaterial) return;
		const d = mesh.userData, old = mesh.material;
		if (!d.entranceStep && !d.sourceBoundEntrancePartition && !d.sourceBoundEntranceStepOwner) return;
		if (old.userData.entryStone === "relief" || !relief && old.userData.entryStone) return;
		const step = d.stepIndex ?? d.sourceBoundEntranceStepOwner?.stepIndex;
		const p = mesh.geometry.attributes.position;
		if (!p || !mesh.geometry.attributes.uv) return;
		const box = new T.Box3().setFromBufferAttribute(p);
		const size = box.getSize(new T.Vector3());
		const uncut = d.entranceStep === true && !d.sourceBoundEntrancePartition && !d.sourceBoundEntranceStepOwner && Number.isInteger(step) && step > 0 && step <= 24 && size.x > .16 && size.y / step > .035 && size.z > .06 && wholeBox(mesh.geometry, box);
		const dress = relief && uncut;
		const shared = !dress && uncut && box.getCenter(new T.Vector3()).lengthSq() < 1e-14;
		if (dress) mesh.geometry = dressedGeometry(box, step, d.label === "Eingangspodest", distant);
		if (!tints.has(old)) tints.set(old, stoneTint(old, color));
		const tint = tints.get(old), key = [
			tint.getHexString(),
			old.side,
			dress,
			shared ? (size.y / step).toFixed(6) : ""
		].join("/");
		if (!materials.has(key)) {
			const mat = new T.MeshStandardMaterial({
				...stoneMaps(dress),
				color: tint,
				roughness: 1,
				metalness: 0,
				vertexColors: dress,
				normalScale: new T.Vector2(.86, .86),
				side: old.side
			});
			mat.userData = {
				...old.userData,
				entryStone: dress ? "relief" : "metric"
			};
			mat.name = "Sandstein · Eingang";
			if (dress) mat.onBeforeCompile = detailStone;
			else if (shared) projectStone(mat, null, box, step);
			materials.set(key, mat);
		}
		mesh.material = materials.get(key);
		if (!relief && d.stoneThresholdReceiver) {
			const sill = group.getObjectByProperty("uuid", d.stoneThresholdReceiver);
			if (sill?.userData.kind === "tuerschwelle" && sill.material === old) sill.material = mesh.material;
		}
		if (!dress && !shared && step > 0 && size.y > 0) {
			const owner = d.sourceBoundEntranceStepOwner?.ownerId ?? mesh.uuid;
			const frame = new T.Matrix4(), local = new T.Matrix4();
			for (let obj = mesh; obj && obj !== group; obj = obj.parent) frame.premultiply(obj.matrixAutoUpdate ? local.compose(obj.position, obj.quaternion, obj.scale) : obj.matrix);
			const turn = {
				back: Math.PI,
				left: Math.PI / 2,
				right: -Math.PI / 2
			}[d.wallId] ?? 0;
			frame.premultiply(local.makeRotationY(turn));
			if (!owners.has(owner)) owners.set(owner, new T.Box3());
			owners.get(owner).union(box.applyMatrix4(frame));
			surfaces.push({
				mesh,
				frame,
				owner,
				step
			});
		}
	});
	for (const { mesh, frame, owner, step } of surfaces) {
		mesh.material = mesh.material.clone();
		projectStone(mesh.material, frame, owners.get(owner), step);
	}
	return group;
}

//#endregion
export { disposeEntryStone, finishEntryStone, portalStone };