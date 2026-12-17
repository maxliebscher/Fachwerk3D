import { limeGround, paintMap, surfaceCanvas } from "./limeFinish.js";
import * as T from "three";

//#region ../src/three/sgraffito.js
const axes = {
	front: [0, 1],
	back: [0, -1],
	left: [-1, 0],
	right: [1, 0]
};
const margin = 7;
const clamp = (t) => Math.max(0, Math.min(1, t));
const tone = (a, b, t) => a + (b - a) * t;
const chalk = [
	255,
	251,
	236
];
const umber = [
	137,
	104,
	75
];
const ochre = [
	194,
	141,
	74
];
const oxide = [
	151,
	81,
	58
];
const verdigris = [
	62,
	102,
	92
];
const css = (c) => "rgb(" + c.join(",") + ")";
function ornament(ctx, motif, pen, accent) {
	const stroke = (d, w = .042, col = pen) => {
		ctx.strokeStyle = css(col);
		ctx.lineWidth = w;
		ctx.stroke(new Path2D(d));
	};
	const paint = (d, c = pen) => {
		ctx.fillStyle = css(c);
		ctx.fill(new Path2D(d));
	};
	const dot = (x, y, r, c = pen) => {
		ctx.fillStyle = css(c);
		ctx.beginPath();
		ctx.arc(x, y, r, 0, Math.PI * 2);
		ctx.fill();
	};
	const repeat = (n, fn) => {
		ctx.save();
		for (let i = 0; i < n; i++) {
			fn(i);
			ctx.rotate(2 * Math.PI / n);
		}
		ctx.restore();
	};
	const mirror = (fn) => {
		fn();
		ctx.save();
		ctx.scale(-1, 1);
		fn();
		ctx.restore();
	};
	const star = () => {
		repeat(8, (i) => {
			ctx.save();
			ctx.scale(1, i % 2 ? .74 : 1);
			paint("M0 -.96 L.133 -.27 L0 -.09 L-.134 -.27Z", i % 2 ? accent : pen);
			paint("M0 -.84 L.052 -.27 L0 -.2Z", i % 2 ? pen : accent);
			ctx.restore();
		});
		dot(0, 0, .175, pen);
		dot(0, 0, .108, accent);
		dot(0, 0, .048, pen);
	};
	const spiral = "M.01 .77 C.16 .51 .79 .07 .81 -.36 C.84 -.97 .07 -.97 .125 -.44 C.15 -.2 .52 -.24 .45 -.45 C.43 -.52 .36 -.52 .33 -.49";
	ctx.lineJoin = "round";
	ctx.lineCap = "round";
	switch (motif) {
		case 0:
			stroke("M0 -.98 L.96 0 0 .98 -.96 0 Z", .069);
			stroke("M0 -.83 L.8 0 0 .83 -.8 0 Z", .026, accent);
			repeat(4, () => {
				dot(.77, .77, .124);
				dot(.77, .77, .07, accent);
				stroke("M.69 .7 L.45 .45 M.64 .89 L-.64 .89", .038);
			});
			ctx.scale(.56, .56);
			star();
			break;
		case 1:
			mirror(() => {
				stroke("M0 .89 C.08 .69 .38 .63 .26 .46 C.18 .36 .05 .45 0 .52 M0 .39 C.03 .07 .75 -.08 .75 .31 C.75 .53 .45 .53 .51 .35", .055);
				paint("M0 .13 Q.12 -.23 .75 -.37 Q.4 -.22 .37 -.08 Q.34 -.19 0 .13");
				paint("M0 -.15 Q.14 -.43 .61 -.63 Q.85 -.76 .74 -.9 Q.49 -.98 .38 -.75 Q.52 -.81 .48 -.67 Q.18 -.51 0 -.15", accent);
				paint("M.05 -.29 Q.4 -.66 .18 -.89 L.06 -.66 Q.02 -.51 .05 -.29");
				paint("M.27 .86 Q.65 .57 .85 .76 Q.55 .74 .27 .86", accent);
			});
			stroke("M0 .65 L0 -.73", .046);
			paint("M0 -.97 Q.14 -.78 0 -.67 Q-.14 -.78 0 -.97", accent);
			break;
		case 2:
			stroke("M-.8 -.91 L.8 -.91 .8 .91 -.8 .91Z", .032);
			for (let j = -3; j <= 3; j++) for (let i = -2; i <= 2; i++) {
				if ((i + j) % 2 !== 0) continue;
				ctx.save();
				ctx.translate(i * .275, j * .222);
				paint("M0 -.209 L.128 0 0 .209 -.128 0Z", (j + i) % 4 ? pen : accent);
				ctx.restore();
			}
			break;
		case 3:
			mirror(() => {
				stroke(spiral, .078);
				paint("M.04 .19 Q.1 -.16 .62 -.13 Q.32 -.03 .04 .19", accent);
				dot(.346, -.46, .096);
			});
			dot(0, .82, .078, accent);
			dot(0, -.8, .062, accent);
			break;
		case 4:
			repeat(6, () => {
				paint("M0 -.035 Q.45 -.45 0 -.89 Q-.45 -.45 0 -.035");
				paint("M0 -.13 Q.13 -.48 0 -.765 Q-.16 -.45 0 -.13", accent);
			});
			for (const r of [.88, .98]) {
				ctx.beginPath();
				ctx.arc(0, 0, r, 0, Math.PI * 2);
				ctx.strokeStyle = css(pen);
				ctx.lineWidth = .039;
				ctx.stroke();
			}
			dot(0, 0, .112);
			dot(0, 0, .054, accent);
			break;
		case 5:
			repeat(2, () => {
				stroke("M-.64 .94 Q-.17 .7 .07 .37 C.25 .12 .42 -.14 .74 .01 C1 .18 .66 .5 .54 .29", .062);
				stroke("M-.73 .7 C-1 .16 -.35 -.1 -.19 .3 C-.09 .56 -.45 .63 -.47 .43", .053);
				paint("M.01 .63 C.14 .32 .71 .54 .8 .93 C.49 .71 .26 .88 .01 .63", accent);
				dot(.05, .94, .06);
			});
			break;
		case 7:
			mirror(() => {
				stroke("M.045 .26 Q.21 -.11 .40 -.17 C.81 -.34 .94 .48 .60 .57 C.37 .64 .37 .13 .52 .12 Q.62 .091 .6 .28", .048);
				paint("M.19 .142 C.33 -.1 .32 -.58 .19 -.66 Q.19 -.39 .095 -.28 Q.147 -.14 .19 .142", accent);
				paint("M.69 -.18 Q.83 .11 .966 -.52 Q.73 -.67 .69 -.18");
				paint("M.52 -.315 Q.47 -.63 .75 -.73 Q.74 -.45 .52 -.315", accent);
				paint("M.22 .04 C.32 .51 .43 .63 .18 .68 Q.11 .5 .22 .04");
				dot(.915, .29, .042, accent);
			});
			stroke("M0 .65 L0 -.53", .034);
			paint("M0 -.84 Q.166 -.35 0 -.18 Q-.166 -.35 0 -.84");
			dot(0, .61, .082, accent);
			break;
		case 8:
			mirror(() => {
				stroke("M0 .86 C.18 .34 .78 .35 .81 -.29 C.87 -.77 .31 -.56 .42 -.3 Q.52 -.1 .6 -.31", .065);
				paint("M.08 .51 Q.07 -.42 .294 -.33 Q.45 -.22 .267 .093 Q.15 .21 .08 .51", accent);
				paint("M.22 .68 Q.9 .22 .9 .66 Q.68 .53 .22 .68");
			});
			paint("M0 .11 Q.27 -.38 0 -.95 Q-.27 -.38 0 .11");
			break;
		case 9:
			ctx.save();
			ctx.translate(0, .965);
			ctx.scale(.965, 1.93);
			paint("M-1 0 A1 1 0 0 1 1 0 Z", pen);
			paint("M-.935 0 A.935 .935 0 0 1 .935 0 Z", accent);
			paint("M-.884 0 A.884 .884 0 0 1 .884 0 Z", pen);
			for (let j = 0; j < 11; j++) {
				const a = j * Math.PI / 11, b = (j + 1) * Math.PI / 11;
				for (let l = 0; l < 2; l++) {
					const tint = j % 2 ? accent : pen;
					ctx.beginPath();
					ctx.moveTo(0, 0);
					ctx.arc(0, 0, .819, Math.PI + a + (b - a) * l / 2, Math.PI + a + (b - a) * (l + 1) / 2);
					ctx.fillStyle = css(tint.map((v) => l === 0 ? v * .78 : Math.min(v * 1.27, 255)));
					ctx.fill();
				}
			}
			paint("M-.238 0 A.238 .238 0 0 1 .238 0 Z", accent);
			paint("M-.174 0 A.174 .174 0 0 1 .174 0 Z", pen);
			ctx.restore();
			break;
		default: star();
	}
}
function project(mask, w, h, panel, geometry, world, own) {
	const { nx, nz, edge, top, plane, ppm } = panel;
	const { position: p } = geometry.attributes, index = geometry.index;
	const total = index ? index.count : p.count;
	const a = new T.Vector3(), b = new T.Vector3(), c = new T.Vector3();
	const at = (v, i) => {
		v.fromBufferAttribute(p, index ? index.getX(i) : i).applyMatrix4(world);
		const x = v.x, z = v.z;
		v.set(margin + (x * nz - z * nx - edge) * ppm, margin + (top - v.y) * ppm, x * nx + z * nz - plane);
	};
	for (let i = 0; i < total; i += 3) {
		at(a, i);
		at(b, i + 1);
		at(c, i + 2);
		const far = Math.max(a.z, b.z, c.z), near = Math.min(a.z, b.z, c.z);
		if (own ? near < -2e-4 : far < -.002 || near > .078) continue;
		const minY = Math.max(1, Math.ceil(Math.min(a.y, b.y, c.y) - .5));
		const maxY = Math.min(h - 1, Math.ceil(Math.max(a.y, b.y, c.y) - .5));
		if (minY >= maxY || Math.max(a.x, b.x, c.x) < 0 || Math.min(a.x, b.x, c.x) > w) continue;
		for (let y = minY; y < maxY; y++) {
			const v = y + .5;
			const x0 = a.x + (v - a.y) * (b.x - a.x) / (b.y - a.y);
			const x1 = b.x + (v - b.y) * (c.x - b.x) / (c.y - b.y);
			const x2 = c.x + (v - c.y) * (a.x - c.x) / (a.y - c.y);
			const l = a.y > v !== b.y > v ? x0 : x2;
			const r = b.y > v !== c.y > v ? x1 : x2;
			const lo = Math.max(1, Math.ceil(Math.min(l, r) - .5)), hi = Math.min(w - 1, Math.ceil(Math.max(l, r) - .5));
			if (hi > lo) mask.fill(own ? 1 : 0, y * w + lo, y * w + hi);
		}
	}
}
function panelFields(group) {
	const stock = [];
	const extents = new T.Box3();
	group.updateMatrixWorld(true);
	for (const mesh of group.children) {
		if (!mesh.isMesh || mesh.userData.inner || mesh.userData.kind === "gefach") continue;
		const m = mesh.material, d = mesh.userData;
		if (m?.userData?.materialRole !== "timber" && !d.doorFrame && !d.doorLeaf && !d.pane && ![
			"fenster",
			"fensterbank",
			"fensterladen",
			"tuer",
			"ziegel",
			"dekor",
			"ortgang"
		].includes(d.kind)) continue;
		if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
		const box = extents.copy(mesh.geometry.boundingBox).applyMatrix4(mesh.matrixWorld).clone();
		stock.push({
			mesh,
			box
		});
	}
	return stock;
}
function maskOf(p, stock) {
	const { mesh, w, h } = p, mask = new Uint8Array(w * h);
	project(mask, w, h, p, mesh.geometry, mesh.matrixWorld, true);
	for (const s of stock) if (s.box.intersectsBox(p.vicinity)) project(mask, w, h, p, s.mesh.geometry, s.mesh.matrixWorld, false);
	return mask;
}
function cells(mask, w, h, ppm) {
	const length = mask.length, distance = new Float32Array(length), labels = new Int32Array(length);
	const stack = new Int32Array(length), blocks = [null];
	for (let i = w + 1; i < length - w; i++) if (mask[i]) distance[i] = Math.min(1 + Math.min(distance[i - 1], distance[i - w]), 1.4142 + Math.min(distance[i - w - 1], distance[i - w + 1]));
	for (let i = length - w - 1; i > w; i--) if (mask[i]) distance[i] = Math.min(distance[i], 1 + Math.min(distance[i + 1], distance[i + w]), 1.4142 + Math.min(distance[i + w + 1], distance[i + w - 1]));
	for (let start = w + 1; start < length - w; start++) {
		if (!mask[start] || labels[start]) continue;
		let x0 = w, x1 = 0, y0 = h, y1 = 0, max = 0, cx = 0, cy = 0, used = 1;
		const label = blocks.length;
		stack[0] = start;
		labels[start] = label;
		for (let i = 0; i < used; i++) {
			const k = stack[i], x = k % w, y = k / w | 0;
			x0 = Math.min(x, x0);
			x1 = Math.max(x, x1);
			y0 = Math.min(y, y0);
			y1 = Math.max(y, y1);
			if (distance[k] > max) {
				max = distance[k];
				cx = x;
				cy = y;
			}
			if (mask[k - 1] && !labels[k - 1]) {
				labels[k - 1] = label;
				stack[used++] = k - 1;
			}
			if (mask[k + 1] && !labels[k + 1]) {
				labels[k + 1] = label;
				stack[used++] = k + 1;
			}
			if (mask[k - w] && !labels[k - w]) {
				labels[k - w] = label;
				stack[used++] = k - w;
			}
			if (mask[k + w] && !labels[k + w]) {
				labels[k + w] = label;
				stack[used++] = k + w;
			}
		}
		const width = x1 - x0 + 1, height = y1 - y0 + 1;
		const rect = used > .915 * width * height;
		if (!rect) {
			let best = -Infinity;
			for (let j = 0; j < used; j++) {
				const k = stack[j], x = k % w, y = k / w | 0;
				const score = distance[k] - .27 * Math.hypot(x - (x0 + x1) / 2, y - (y0 + y1) / 2);
				if (score > best) {
					best = score;
					cx = x;
					cy = y;
				}
			}
			max = distance[cy * w + cx];
		}
		if (rect) {
			cx = (x0 + x1) / 2;
			cy = (y0 + y1) / 2;
		}
		blocks.push({
			cx,
			cy,
			width,
			height,
			max,
			rect,
			rim: max > ppm * .073 && used > ppm * ppm * .036,
			motif: max > .154 * ppm && used > ppm * ppm * .086
		});
	}
	return {
		distance,
		labels,
		blocks
	};
}
function decoration(p, stock, mode, base, colourMap, normalMap) {
	const { w, h, ppm, mesh } = p, d = mesh.userData;
	const { distance, labels, blocks } = cells(maskOf(p, stock), w, h, ppm);
	const ctx = surfaceCanvas(w, h).getContext("2d", { willReadFrequently: true });
	const plain = mode === "border", polychrome = mode === "paint";
	const floor = d.floorIdx ?? 0;
	const rhythm = ((d.bay ?? d.turretWallSourceFrame?.facetIndex ?? p.order) * 5 + floor * 3) % 7;
	for (let i = 1; i < blocks.length; i++) {
		const b = blocks[i], { rect, width, height, cx, cy, max } = b;
		const wide = width > height * 1.35;
		const tall = height > width * 1.38;
		const large = width * height > .41 * ppm * ppm;
		const crown = d.gableWall && height > .62 * ppm;
		const selected = !polychrome || !d.turret && (d.gableWall ? crown && large : floor === 0 ? wide && rect : rect || large && max > .26 * ppm);
		const dark = b.motif && selected && !plain && (polychrome ? floor > 0 && rect && tall && !d.gableWall : rect && (rhythm + i) % 3 !== 1 || !rect && large && (rhythm + i) % 4 === 0);
		const ink = polychrome ? (floor + (d.gableWall ? 1 : 0)) % 2 ? oxide : verdigris : umber;
		b.pen = dark ? chalk : ink;
		b.accent = dark ? [
			234,
			201,
			146
		] : polychrome ? ochre : [
			174,
			144,
			106
		];
		b.base = dark ? polychrome ? ink.map((v, j) => tone(v, chalk[j], .21)) : [
			164,
			145,
			120
		] : null;
		if (!selected || plain || !b.motif) continue;
		const r = (rect ? Math.min(width, height) * .5 : max) - .074 * ppm;
		if (r < .09 * ppm) continue;
		const fan = polychrome && rect && wide && floor > 0 && !d.gableWall && width > .77 * ppm;
		const motif = fan ? 9 : rect ? wide ? 7 : tall ? [
			1,
			0,
			5,
			1,
			2
		][rhythm % 5] : [
			0,
			4,
			6,
			0,
			4,
			8
		][(rhythm + i) % 6] : [
			8,
			6,
			4,
			8,
			3,
			5
		][(rhythm + i) % 6];
		ctx.save();
		ctx.translate(cx + .5, cy + .5);
		const long = rect ? Math.max(width, height) * .5 - .085 * ppm : r;
		const scale = motif === 4 || motif === 6 ? r : Math.min(r * 1.85, long);
		if (fan) {
			b.pen = [
				129,
				45,
				24
			];
			b.accent = [
				234,
				166,
				61
			];
			ctx.scale(Math.min(long, r * 2), r);
		} else ctx.scale((wide ? scale : r) * .92, (wide ? r : scale) * .92);
		ornament(ctx, motif, b.pen, b.accent);
		ctx.restore();
	}
	const image = ctx.getImageData(0, 0, w, h), a = image.data;
	const rel = new Float32Array(w * h), nm = ctx.createImageData(w, h);
	const { n, albedo, relief } = base, delta = n / (2 * ppm);
	const dx = p.order * 67 % n, dy = p.order * 97 % n;
	const rowOffset = new Uint32Array(h), columnOffset = new Uint16Array(w);
	for (let y = 0; y < h; y++) rowOffset[y] = (y * delta + dy | 0) % n * n;
	for (let x = 0; x < w; x++) columnOffset[x] = (x * delta + dx | 0) % n;
	const stroke = (dist, at, width) => clamp(.5 + ppm * (width * .5 - Math.abs(dist - at)));
	for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
		const index = y * w + x, j = index * 4, b = blocks[labels[index]];
		const k = rowOffset[y] + columnOffset[x];
		const grain = (albedo[k * 4 + 1] - 237) / 255;
		const dist = distance[index] / ppm;
		const scrape = grain * .018;
		const border = b?.rim ? stroke(dist + scrape, .032, plain ? .01 : .018) : 0;
		const line = b?.rim && b.max > .129 * ppm && !plain ? stroke(dist + scrape, .063, .007) : 0;
		const erosion = clamp((polychrome ? .77 : .87) + grain * 1.86);
		const ink = b?.motif && dist > .064 ? a[j + 3] / 255 * erosion : 0;
		const pigment = Math.max(border, line) * erosion;
		const shade = b ? 1 - .23 * Math.exp(-dist / .031) : .74;
		const baseColor = b?.base, hasBase = baseColor && dist > .03, pigmentColor = line > border ? b?.accent : b?.pen;
		const low = p.top - (y - margin) / ppm;
		const damp = .8 + .2 * clamp((low - .27) / .78 + grain * .7);
		for (let l = 0; l < 3; l++) {
			let color = albedo[k * 4 + l];
			if (hasBase) color = baseColor[l] * (1 + grain);
			if (ink) color = tone(color, a[j + l] * (1 + grain * .65), ink);
			if (pigment) color = tone(color, pigmentColor[l] * (1 + .55 * grain), pigment * (plain ? .62 : polychrome ? .86 : .97));
			a[j + l] = color * shade * damp;
		}
		a[j + 3] = 255;
		rel[index] = relief[k] - .0023 * Math.max(ink, pigment) - .004 * Math.exp(-dist / .012);
	}
	const normalZ = 2 / ppm, normalData = nm.data;
	for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
		const i = y * w + x, j = i * 4;
		const a = rel[x ? i - 1 : i] - rel[x < w - 1 ? i + 1 : i], b = rel[y < h - 1 ? i + w : i] - rel[y ? i - w : i];
		const f = 127 / Math.hypot(a, b, normalZ);
		normalData[j] = 128 + f * a;
		normalData[j + 1] = 128 + f * b;
		normalData[j + 2] = 128 + f * normalZ;
		normalData[j + 3] = 255;
	}
	colourMap.putImageData(image, p.x, p.y);
	normalMap.putImageData(nm, p.x, p.y);
}
function rebindUpperInfill(source, replacement, world = replacement.matrix) {
	const chart = source.geometry.userData.infillPaintChart;
	if (!chart) return;
	const geometry = replacement.geometry;
	const { position } = geometry.attributes, v = new T.Vector3();
	if (!geometry.attributes.uv) geometry.setAttribute("uv", new T.BufferAttribute(new Float32Array(2 * position.count), 2));
	geometry.userData.infillPaintChart = chart;
	const verts = [];
	for (let i = 0; i < position.count; i++) {
		v.fromBufferAttribute(position, i).applyMatrix4(world);
		verts.push([
			v.x * chart.nz - v.z * chart.nx,
			v.y,
			v.x * chart.nx + v.z * chart.nz
		]);
	}
	writeChart(geometry, verts, chart);
}
function writeChart(geometry, verts, chart) {
	const { edge, top, plane, ppm, x, y, size, innerW, innerH, span, rise } = chart;
	const uv = geometry.attributes.uv;
	for (let i = 0; i < verts.length; i += 3) {
		const a = verts[i], b = verts[i + 1], c = verts[i + 2];
		const front = [
			a,
			b,
			c
		].every((p) => Math.abs(p[2] - plane) < 2e-4);
		const reveal = Math.max(a[2], b[2], c[2]) - Math.min(a[2], b[2], c[2]) > 2e-4;
		const vertical = Math.max(a[1], b[1], c[1]) - Math.min(a[1], b[1], c[1]) > Math.max(a[0], b[0], c[0]) - Math.min(a[0], b[0], c[0]);
		for (let j = i; j < i + 3; j++) {
			const [u, v, z] = verts[j];
			const s = clamp((reveal && vertical ? plane - z : u - edge) / span);
			const t = clamp((reveal && !vertical ? plane - z : top - v) / rise);
			const px = front ? x + s * span * ppm : s * (innerW - 14);
			const py = front ? y + t * rise * ppm : t * (innerH - 14);
			uv.setXY(j, (px + margin) / size, 1 - (py + margin) / size);
		}
	}
}
function makeInfillArt(cfg, dims) {
	const mode = cfg.three.infillArt;
	if (![
		"border",
		"cappel",
		"paint"
	].includes(mode)) return null;
	const { floors, depth, width } = dims;
	const facadeArea = floors.reduce((sum, f) => sum + (f.h + .44) * (width + 2 * depth + 1.55), 0);
	const size = mode === "border" ? 1024 : 2048;
	const density = Math.min(218, size / Math.sqrt(facadeArea * 1.1 + width * width * .73 + 4));
	const pages = [], pending = [];
	const innerW = Math.ceil(density * 1.2) + 14, innerH = Math.ceil(density * 2.35) + 14;
	const newPage = () => {
		const page = {
			map: paintMap(surfaceCanvas(size, size), true),
			normalMap: paintMap(surfaceCanvas(size, size)),
			materials: /* @__PURE__ */ new Map(),
			shelves: [{
				x: innerW,
				y: 0,
				h: innerH
			}]
		};
		pages.push(page);
		return page;
	};
	function reserve(w, h) {
		for (let i = 0;; i++) {
			const page = pages[i] ?? newPage();
			const last = page.shelves.at(-1);
			let shelf = page.shelves.find((row) => h <= row.h && w + row.x <= size);
			if (!shelf) {
				const y = last.y + last.h;
				if (y + h > size) continue;
				shelf = {
					x: 0,
					y,
					h
				};
				page.shelves.push(shelf);
			}
			const x = shelf.x;
			shelf.x += w;
			return {
				page,
				x,
				y: shelf.y
			};
		}
	}
	function bind(mesh) {
		const d = mesh.userData, source = mesh.material, geo = mesh.geometry;
		if (!mesh.isMesh || d.inner || d.masonry || d.turretPassage || source?.userData?.materialRole !== "lime" || geo.type !== "ExtrudeGeometry" || d.kind !== "gefach") return;
		mesh.updateWorldMatrix(true, false);
		let direction = axes[d.wallId];
		if (d.turretWallSourceFrame) {
			const v = new T.Vector3(0, 0, -1).transformDirection(mesh.matrixWorld);
			direction = [v.x, v.z];
		} else if (d.gableWall) {
			if (!geo.boundingBox) geo.computeBoundingBox();
			direction = [0, geo.boundingBox.getCenter(new T.Vector3()).applyMatrix4(mesh.matrixWorld).z > 0 ? 1 : -1];
		} else if (d.dormer && d.label === "Zwerchhaus") direction = [0, 1];
		if (!direction) return;
		const [nx, nz] = direction;
		const { position, uv } = geo.attributes, verts = [];
		let edge = Infinity, right = -Infinity, bottom = Infinity, top = -Infinity, plane = -Infinity, back = Infinity;
		const vicinity = new T.Box3();
		for (let k = 0; k < position.count; k++) {
			const p = new T.Vector3().fromBufferAttribute(position, k).applyMatrix4(mesh.matrixWorld);
			vicinity.expandByPoint(p);
			const x = p.x * nz - p.z * nx, z = p.x * nx + p.z * nz;
			edge = Math.min(edge, x);
			right = Math.max(right, x);
			plane = Math.max(plane, z);
			back = Math.min(back, z);
			bottom = Math.min(bottom, p.y);
			top = Math.max(top, p.y);
			verts.push([
				x,
				p.y,
				z
			]);
		}
		const span = right - edge, rise = top - bottom;
		if (!uv || geo.index || span < .16 || rise < .16 || plane - back > .36) return;
		const importance = d.gableWall ? .72 : d.turret ? .65 : d.wallId === "front" ? 1.38 : d.wallId === "back" ? .58 : .78;
		const ppm = Math.min(278, density * importance, (size - 14 - 1) / Math.max(span, rise));
		const w = Math.ceil(ppm * span) + 14, h = Math.ceil(ppm * rise) + 14;
		const { page, x, y } = reserve(w, h);
		const order = pending.length;
		pending.push({
			page,
			x,
			y,
			w,
			h,
			top,
			edge,
			mesh,
			nx,
			nz,
			plane,
			ppm,
			order,
			vicinity: vicinity.expandByScalar(.105)
		});
		const chart = {
			edge,
			top,
			plane,
			ppm,
			x,
			y,
			size,
			innerW,
			innerH,
			span,
			rise,
			nx,
			nz
		};
		writeChart(geo, verts, chart);
		if (d.gableWall || d.turretWallSourceFrame) geo.userData.infillPaintChart = chart;
		if (!page.materials.has(source)) {
			const mat = new T.MeshStandardMaterial({
				map: page.map,
				normalMap: page.normalMap,
				color: source.color.clone(),
				normalScale: new T.Vector2(.94, -.94),
				roughness: .89,
				side: T.DoubleSide
			});
			mat.userData = {
				materialRole: "sgraffito",
				infillArt: mode
			};
			mat.name = mode === "border" ? "Gefachbegleiter" : mode === "paint" ? "Fächer & Ranken" : "Kratzputz · Cappel";
			page.materials.set(source, mat);
		}
		mesh.material = page.materials.get(source);
	}
	function bake(group) {
		if (!pending.length || typeof document === "undefined") return;
		const base = limeGround();
		if (!base.albedo) return;
		const stock = panelFields(group);
		for (const page of pages) {
			const paint = page.map.image.getContext("2d"), normal = page.normalMap.image.getContext("2d");
			for (const [ctx, c, source] of [[
				paint,
				"#edeae4",
				base.map
			], [
				normal,
				"#8080ff",
				base.normalMap
			]]) {
				ctx.fillStyle = c;
				ctx.fillRect(0, 0, size, size);
				ctx.drawImage(source.image, 0, 0, innerW, innerH);
			}
			for (const p of pending) if (p.page === page) decoration(p, stock, mode, base, paint, normal);
			page.map.needsUpdate = page.normalMap.needsUpdate = true;
		}
	}
	return {
		bind,
		bake
	};
}

//#endregion
export { makeInfillArt, rebindUpperInfill };