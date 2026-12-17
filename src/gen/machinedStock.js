import { integerGcd } from "../core/integerGcd.js";
import { intersectConvex } from "./perimeterFill.js";
import * as THREE from "three";

//#region ../src/gen/machinedStock.js
const EPS = 1e-9;
const cross = (a, b, p) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
const area = (p) => p.reduce((s, a, i) => {
	const b = p[(i + 1) % p.length];
	return s + a[0] * b[1] - a[1] * b[0];
}, 0) / 2;
const inside = (p, poly) => poly.every((a, i) => cross(a, poly[(i + 1) % poly.length], p) >= -1e-9);
const centre = (p) => p.reduce((s, v) => [s[0] + v[0] / p.length, s[1] + v[1] / p.length], [0, 0]);
const pointKey = (p) => p.map((v) => Math.round(v * 1e8)).join(",");
const edgeKey = (a, b) => [pointKey(a), pointKey(b)].sort().join("|");
function sweptStockCollisions(fixed, moving, translation) {
	if (translation.length !== 2 || !translation.every(Number.isFinite)) throw new Error("Invalid stock translation");
	const hull = (points) => {
		const sorted = points.map((p) => [...p]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
		const half = (ps) => {
			const out = [];
			for (const p of ps) {
				while (out.length > 1 && cross(out.at(-2), out.at(-1), p) <= EPS) out.pop();
				out.push(p);
			}
			return out;
		};
		return [...half(sorted).slice(0, -1), ...half(sorted.reverse()).slice(0, -1)];
	};
	let count = 0;
	for (const b of moving.cells) {
		const swept = hull([...b.outline, ...b.outline.map((p) => p.map((v, i) => v + translation[i]))]);
		for (const a of fixed.cells) {
			if (Math.min(a.top, b.top) - Math.max(a.bottom, b.bottom) < 1e-8) continue;
			if (Math.abs(area(intersectConvex(a.outline, swept))) > 1e-9) count++;
		}
	}
	return count;
}
function validate(p) {
	if (!p || !Number.isFinite(p.bottom) || !Number.isFinite(p.top) || p.top - p.bottom < 1e-6 || !Array.isArray(p.outline) || p.outline.length < 3 || p.outline.some((v) => v.length !== 2 || !v.every(Number.isFinite))) throw new Error("Invalid machining prism");
	const poly = p.outline.map((v) => [...v]);
	if (area(poly) < 0) poly.reverse();
	if (area(poly) < 1e-8 || poly.some((a, i) => Math.hypot(a[0] - poly[(i + 1) % poly.length][0], a[1] - poly[(i + 1) % poly.length][1]) < 1e-6) || poly.some((a, i) => poly.some((v) => cross(a, poly[(i + 1) % poly.length], v) < -1e-9))) throw new Error("Machining needs convex outlines");
	return {
		...p,
		outline: poly
	};
}
function clip(poly, a, b, sign) {
	const out = [];
	for (let i = 0; i < poly.length; i++) {
		const p = poly[i], q = poly[(i + 1) % poly.length], dp = cross(a, b, p) * sign, dq = cross(a, b, q) * sign;
		if (dp >= -1e-9) out.push(p);
		if (dp > EPS && dq < -1e-9 || dp < -1e-9 && dq > EPS) {
			const t = dp / (dp - dq);
			out.push(p.map((v, k) => v + t * (q[k] - v)));
		}
	}
	return out.filter((p, i) => pointKey(p) !== pointKey(out[(i + 1) % out.length]));
}
function machinedStock(stockInput, cutInputs = [], { includeMaterialPartition = false, preserveSubgridCoordinates = false } = {}) {
	const stocks = (Array.isArray(stockInput) ? stockInput : [stockInput]).map(validate), cuts = cutInputs.map(validate);
	if (!stocks.length) throw new Error("Missing material stock");
	const points = stocks.flatMap((s) => s.outline), xs = points.map((p) => p[0]), zs = points.map((p) => p[1]);
	const stock = {
		bottom: Math.min(...stocks.map((s) => s.bottom)),
		top: Math.max(...stocks.map((s) => s.top)),
		outline: stocks.length === 1 ? stocks[0].outline : [
			[Math.min(...xs), Math.min(...zs)],
			[Math.max(...xs), Math.min(...zs)],
			[Math.max(...xs), Math.max(...zs)],
			[Math.min(...xs), Math.max(...zs)]
		]
	};
	let polygons = [stock.outline];
	for (const cut of [...stocks.length > 1 ? stocks : [], ...cuts]) for (let i = 0; i < cut.outline.length; i++) {
		const a = cut.outline[i], b = cut.outline[(i + 1) % cut.outline.length];
		polygons = polygons.flatMap((p) => {
			const ds = p.map((v) => cross(a, b, v));
			return Math.min(...ds) < -1e-9 && Math.max(...ds) > EPS ? [clip(p, a, b, 1), clip(p, a, b, -1)].filter((q) => q.length >= 3) : [p];
		});
		if (polygons.length > 2048) throw new Error("Machining partition budget exceeded");
	}
	const ys = [.../* @__PURE__ */ new Set([
		stock.bottom,
		stock.top,
		...[...stocks, ...cuts].flatMap((c) => [c.bottom, c.top]).filter((y) => y > stock.bottom && y < stock.top)
	])].sort((a, b) => a - b);
	const edges = /* @__PURE__ */ new Map();
	polygons.forEach((p, i) => p.forEach((a, j) => {
		const key = edgeKey(a, p[(j + 1) % p.length]);
		const ids = edges.get(key) || [];
		ids.push(i);
		edges.set(key, ids);
	}));
	const nonManifold = [...edges].filter(([, ids]) => ids.length > 2);
	if (nonManifold.length) {
		const error = /* @__PURE__ */ new Error("Non-manifold machining partition");
		error.partition = nonManifold.slice(0, 3).map(([edge, ids]) => ({
			edge,
			polygons: ids.map((i) => ({
				i,
				area: area(polygons[i]),
				outline: polygons[i]
			}))
		}));
		throw error;
	}
	const sourceOccupied = polygons.map((poly) => ys.slice(0, -1).map((lo, j) => {
		const mid = centre(poly), y = (lo + ys[j + 1]) / 2;
		return stocks.some((s) => y > s.bottom && y < s.top && inside(mid, s.outline));
	}));
	const occupied = polygons.map((poly, i) => ys.slice(0, -1).map((lo, j) => {
		const mid = centre(poly), y = (lo + ys[j + 1]) / 2;
		return sourceOccupied[i][j] && !cuts.some((c) => y > c.bottom && y < c.top && inside(mid, c.outline));
	}));
	const positions = [], normals = [], uv = [], cells = [];
	let volume = 0;
	function triangle(a, b, c) {
		const normal = new THREE.Vector3().crossVectors(new THREE.Vector3().subVectors(new THREE.Vector3(...b), new THREE.Vector3(...a)), new THREE.Vector3().subVectors(new THREE.Vector3(...c), new THREE.Vector3(...a))).normalize();
		const axis = Math.abs(normal.y) > .9 ? 1 : Math.abs(normal.x) > Math.abs(normal.z) ? 0 : 2;
		for (const p of [
			a,
			b,
			c
		]) {
			positions.push(...p.map((v) => preserveSubgridCoordinates ? v : Math.round(v * 1e8) / 1e8));
			normals.push(...normal.toArray());
			uv.push(p[(axis + 1) % 3], p[(axis + 2) % 3]);
		}
	}
	polygons.forEach((p, i) => ys.slice(0, -1).forEach((bottom, j) => {
		if (!occupied[i][j]) return;
		const top = ys[j + 1], mid = centre(p);
		volume += area(p) * (top - bottom);
		cells.push({
			outline: p,
			bottom,
			top
		});
		for (const [y, above] of [[bottom, false], [top, true]]) {
			if (occupied[i][j + (above ? 1 : -1)]) continue;
			for (let k = 0; k < p.length; k++) {
				const a = p[k], b = p[(k + 1) % p.length], v = [
					mid[0],
					y,
					mid[1]
				], va = [
					a[0],
					y,
					a[1]
				], vb = [
					b[0],
					y,
					b[1]
				];
				if (above) triangle(v, vb, va);
				else triangle(v, va, vb);
			}
		}
		for (let k = 0; k < p.length; k++) {
			const a = p[k], b = p[(k + 1) % p.length], other = edges.get(edgeKey(a, b)).find((id) => id !== i);
			if (other !== void 0 && occupied[other][j]) continue;
			const ab = [
				a[0],
				bottom,
				a[1]
			], at = [
				a[0],
				top,
				a[1]
			], bt = [
				b[0],
				top,
				b[1]
			], bb = [
				b[0],
				bottom,
				b[1]
			];
			triangle(ab, at, bt);
			triangle(ab, bt, bb);
		}
	}));
	if (volume < 1e-10) throw new Error("Machining removed all stock");
	const geometry = new THREE.BufferGeometry();
	geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
	geometry.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
	geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
	geometry.computeBoundingBox();
	geometry.computeBoundingSphere();
	if (!includeMaterialPartition) return {
		geometry,
		cells,
		volume
	};
	const canonical = (value) => Math.fround(preserveSubgridCoordinates ? value : Math.round(value * 1e8) / 1e8), sourceCells = [], retainedCells = [], removedCells = [];
	let sourceVolume = 0, retainedVolume = 0, removedVolume = 0;
	polygons.forEach((polygon, i) => ys.slice(0, -1).forEach((bottom, j) => {
		if (!sourceOccupied[i][j]) return;
		const cell = {
			outline: polygon.map((p) => p.map(canonical)),
			bottom: canonical(bottom),
			top: canonical(ys[j + 1])
		}, cellVolume = area(cell.outline) * (cell.top - cell.bottom);
		if (!(cellVolume > 0 && Number.isFinite(cellVolume))) {
			geometry.dispose();
			const error = Error("A positive machining partition cell collapses in the actual Float32 encoding");
			error.partitionCell = {
				source: {
					outline: polygon.map((p) => [...p]),
					bottom,
					top: ys[j + 1]
				},
				encoded: cell,
				retained: occupied[i][j],
				sourceVolume: area(polygon) * (ys[j + 1] - bottom),
				encodedVolume: cellVolume
			};
			throw error;
		}
		sourceCells.push(cell);
		sourceVolume += cellVolume;
		if (occupied[i][j]) {
			retainedCells.push(cell);
			retainedVolume += cellVolume;
		} else {
			removedCells.push(cell);
			removedVolume += cellVolume;
		}
	}));
	return {
		geometry,
		cells,
		volume,
		materialPartition: {
			coordinateBasis: "Exact Float32 boundary coordinates shared by retained and removed source cells",
			sourceCells,
			retainedCells,
			removedCells,
			sourceVolume,
			retainedVolume,
			removedVolume,
			preEncodingRetainedVolume: volume,
			encodingVolumeDelta: retainedVolume - volume
		}
	};
}
function machinedOrthogonalStock(stockInput, cutInputs = [], { maximumGridCells = 25e4 } = {}) {
	const boxes = (input) => input.map((prism) => {
		const p = prism.outline;
		if (!Array.isArray(p) || p.length !== 4 || p.some((v) => v.length !== 2 || !v.every(Number.isFinite)) || ![prism.bottom, prism.top].every(Number.isFinite)) throw Error("Orthogonal machining requires finite rectangular prisms");
		const low = [
			Math.min(...p.map((v) => v[0])),
			prism.bottom,
			Math.min(...p.map((v) => v[1]))
		], high = [
			Math.max(...p.map((v) => v[0])),
			prism.top,
			Math.max(...p.map((v) => v[1]))
		];
		if (high.some((v, k) => !(v > low[k])) || new Set(p.map((v) => v.join(","))).size !== 4 || p.some((v) => ![low[0], high[0]].includes(v[0]) || ![low[2], high[2]].includes(v[1])) || p.some((v, i) => v[0] !== p[(i + 1) % 4][0] && v[1] !== p[(i + 1) % 4][1])) throw Error("Orthogonal machining requires complete positive rectangles");
		const lo = low.map(Math.fround), hi = high.map(Math.fround);
		if (hi.some((v, k) => !(v > lo[k]))) throw Error("Positive orthogonal machining cell collapses in Float32");
		return {
			lo,
			hi
		};
	});
	const stocks = boxes(Array.isArray(stockInput) ? stockInput : [stockInput]), cuts = boxes(cutInputs);
	if (!stocks.length) throw Error("Missing orthogonal material stock");
	const domain = {
		lo: [
			0,
			1,
			2
		].map((k) => Math.min(...stocks.map((b) => b.lo[k]))),
		hi: [
			0,
			1,
			2
		].map((k) => Math.max(...stocks.map((b) => b.hi[k])))
	}, axes = [
		0,
		1,
		2
	].map((k) => [.../* @__PURE__ */ new Set([
		domain.lo[k],
		domain.hi[k],
		...[...stocks, ...cuts].flatMap((b) => [b.lo[k], b.hi[k]]).filter((v) => v > domain.lo[k] && v < domain.hi[k])
	])].sort((a, b) => a - b)), sizes = axes.map((a) => a.length - 1), gridSize = sizes.reduce((a, b) => a * b, 1);
	if (gridSize > maximumGridCells) throw Error("Orthogonal machining grid budget exceeded: " + gridSize);
	const key = (x, y, z) => (x * sizes[1] + y) * sizes[2] + z, occupied = new Uint8Array(gridSize), sourceCells = [], retainedCells = [], removedCells = [];
	let sourceVolume = 0, retainedVolume = 0, removedVolume = 0;
	const contains = (b, lo, hi) => lo.every((v, k) => v >= b.lo[k] && hi[k] <= b.hi[k]);
	for (let x = 0; x < sizes[0]; x++) for (let y = 0; y < sizes[1]; y++) for (let z = 0; z < sizes[2]; z++) {
		const lo = [
			axes[0][x],
			axes[1][y],
			axes[2][z]
		], hi = [
			axes[0][x + 1],
			axes[1][y + 1],
			axes[2][z + 1]
		];
		if (!stocks.some((b) => contains(b, lo, hi))) continue;
		const cell = {
			outline: [
				[lo[0], lo[2]],
				[hi[0], lo[2]],
				[hi[0], hi[2]],
				[lo[0], hi[2]]
			],
			bottom: lo[1],
			top: hi[1]
		}, volume = hi.reduce((v, n, k) => v * (n - lo[k]), 1);
		if (!(volume > 0)) throw Error("Positive orthogonal cell has no representable volume");
		sourceCells.push(cell);
		sourceVolume += volume;
		if (cuts.some((b) => contains(b, lo, hi))) {
			removedCells.push(cell);
			removedVolume += volume;
		} else {
			occupied[key(x, y, z)] = 1;
			retainedCells.push(cell);
			retainedVolume += volume;
		}
	}
	if (!retainedCells.length) throw Error("Orthogonal machining removed all stock");
	const positions = [], normals = [], uv = [];
	const triangle = (a, b, c, axis, sign) => {
		for (const p of [
			a,
			b,
			c
		]) {
			positions.push(...p);
			normals.push(...[
				0,
				1,
				2
			].map((k) => k === axis ? sign : 0));
			uv.push(p[(axis + 1) % 3], p[(axis + 2) % 3]);
		}
	};
	for (let x = 0; x < sizes[0]; x++) for (let y = 0; y < sizes[1]; y++) for (let z = 0; z < sizes[2]; z++) {
		const at = [
			x,
			y,
			z
		];
		if (!occupied[key(...at)]) continue;
		for (let axis = 0; axis < 3; axis++) for (const sign of [-1, 1]) {
			const next = [...at];
			next[axis] += sign;
			if (next[axis] >= 0 && next[axis] < sizes[axis] && occupied[key(...next)]) continue;
			const u = (axis + 1) % 3, v = (axis + 2) % 3, a = at.map((n, k) => axes[k][n]);
			a[axis] = axes[axis][at[axis] + (sign > 0 ? 1 : 0)];
			const b = [...a], c = [...a], d = [...a];
			b[u] = c[u] = axes[u][at[u] + 1];
			c[v] = d[v] = axes[v][at[v] + 1];
			if (sign > 0) {
				triangle(a, b, c, axis, sign);
				triangle(a, c, d, axis, sign);
			} else {
				triangle(a, c, b, axis, sign);
				triangle(a, d, c, axis, sign);
			}
		}
	}
	const geometry = new THREE.BufferGeometry();
	geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
	geometry.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
	geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
	geometry.computeBoundingBox();
	geometry.computeBoundingSphere();
	return {
		geometry,
		cells: retainedCells,
		volume: retainedVolume,
		materialPartition: {
			coordinateBasis: "Complete conforming orthogonal grid at every actual Float32 source and cut face",
			sourceCells,
			retainedCells,
			removedCells,
			sourceVolume,
			retainedVolume,
			removedVolume,
			preEncodingRetainedVolume: retainedVolume,
			encodingVolumeDelta: 0,
			gridSize
		}
	};
}
function affineCellPoseHierarchy(matrix) {
	const target = matrix.isMatrix4 ? matrix.clone() : new THREE.Matrix4().fromArray(matrix), e = target.elements;
	if (!e.every(Number.isFinite) || e[3] !== 0 || e[7] !== 0 || e[11] !== 0 || e[15] !== 1 || !(target.determinant() > 0)) throw Error("Affine cell needs a finite positive pose");
	const a = [
		0,
		1,
		2
	].map((i) => new THREE.Vector3().setFromMatrixColumn(target, i)), r00 = a[0].length(), q0 = a[0].clone().divideScalar(r00), r01 = q0.dot(a[1]), b = a[1].clone().addScaledVector(q0, -r01), r11 = b.length(), q1 = b.divideScalar(r11), q2 = q0.clone().cross(q1).normalize(), r02 = q0.dot(a[2]), r12 = q1.dot(a[2]), r22 = q2.dot(a[2]);
	if (![
		r00,
		r11,
		r22
	].every((v) => Number.isFinite(v) && v > 0)) throw Error("Affine cell QR collapsed a positive axis");
	const matrices = [new THREE.Matrix4().makeBasis(q0, q1, q2).scale(new THREE.Vector3(r00, r11, r22)).setPosition(new THREE.Vector3().setFromMatrixPosition(target))], xy = r01 / r00, yz = r12 / r11, xz = r02 / r00 - xy * yz;
	const rotation = (i, j, angle) => {
		const m = new THREE.Matrix4(), v = m.elements, c = Math.cos(angle), s = Math.sin(angle);
		v[i * 4 + i] = c;
		v[j * 4 + j] = c;
		v[j * 4 + i] = -s;
		v[i * 4 + j] = s;
		return m;
	};
	for (const [i, j, k] of [
		[
			0,
			1,
			xy
		],
		[
			0,
			2,
			xz
		],
		[
			1,
			2,
			yz
		]
	]) if (k !== 0) {
		const sigma = (Math.hypot(k, 2) + Math.abs(k)) / 2, u = .5 * Math.atan2(2 * k, k * k), v = .5 * Math.atan2(2 * k, -k * k), scale = new THREE.Vector3(1, 1, 1);
		scale.setComponent(i, sigma);
		scale.setComponent(j, 1 / sigma);
		matrices.push(rotation(i, j, u).scale(scale), rotation(i, j, -v));
	}
	const trs = matrices.map((m) => {
		const p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
		m.decompose(p, q, s);
		m.compose(p, q, s);
		return {
			translation: p.toArray(),
			rotation: q.toArray(),
			scale: s.toArray()
		};
	});
	const actual = matrices.reduce((m, next) => m.multiply(next), new THREE.Matrix4()), maximumElementError = Math.max(...actual.elements.map((value, i) => Math.abs(value - e[i])));
	if (!Number.isFinite(maximumElementError)) throw Error("Nonfinite affine cell hierarchy");
	return {
		matrices: matrices.map((m) => m.toArray()),
		trs,
		matrixWorld: actual.toArray(),
		maximumElementError
	};
}
const cellPointKey = (p) => p.join(",");
const cellV = (p) => new THREE.Vector3(...p);
function cellUniquePoints(faces) {
	return [...new Map(faces.flat().map((p) => [cellPointKey(p), p])).values()];
}
function convexCellVolume(faces) {
	const points = cellUniquePoints(faces);
	if (points.length < 4) return 0;
	const center = points.reduce((s, p) => s.add(cellV(p)), new THREE.Vector3()).multiplyScalar(1 / points.length);
	let volume = 0;
	for (const face of faces) for (let i = 1; i < face.length - 1; i++) volume += cellV(face[0]).sub(center).dot(cellV(face[i]).sub(center).cross(cellV(face[i + 1]).sub(center))) / 6;
	return volume;
}
function clipConvexCell(faces, plane, cache) {
	const n = cellV(plane.normal), distance = (p) => n.dot(cellV(p)) - plane.distance, ds = cellUniquePoints(faces).map(distance);
	if (ds.every((v) => v <= 0)) return faces;
	if (ds.every((v) => v >= 0)) return [];
	const cap = /* @__PURE__ */ new Map(), out = [], intersection = (p, q, dp, dq) => {
		const pk = cellPointKey(p), qk = cellPointKey(q), key = [pk, qk].sort().join("|");
		if (!cache.has(key)) {
			if (pk > qk) {
				[p, q] = [q, p];
				[dp, dq] = [dq, dp];
			}
			const t = dp / (dp - dq);
			cache.set(key, p.map((v, i) => v + t * (q[i] - v)));
		}
		return cache.get(key);
	};
	for (const face of faces) {
		const clipped = [];
		for (let i = 0; i < face.length; i++) {
			const p = face[i], q = face[(i + 1) % face.length], dp = distance(p), dq = distance(q);
			if (dp <= 0) clipped.push(p);
			if (dp === 0) cap.set(cellPointKey(p), p);
			if (dp < 0 && dq > 0 || dp > 0 && dq < 0) {
				const hit = intersection(p, q, dp, dq);
				clipped.push(hit);
				cap.set(cellPointKey(hit), hit);
			}
		}
		const clean = clipped.filter((p, i) => cellPointKey(p) !== cellPointKey(clipped[(i + 1) % clipped.length]));
		if (clean.length >= 3) out.push(clean);
	}
	const boundary = [...cap.values()];
	if (boundary.length < 3) throw Error("Positive convex cut has no cap");
	const center = boundary.reduce((s, p) => s.add(cellV(p)), new THREE.Vector3()).multiplyScalar(1 / boundary.length), u = cellV(boundary[0]).sub(center).normalize(), v = n.clone().normalize().cross(u).normalize();
	boundary.sort((a, b) => {
		const A = cellV(a).sub(center), B = cellV(b).sub(center);
		return Math.atan2(A.dot(v), A.dot(u)) - Math.atan2(B.dot(v), B.dot(u));
	});
	out.push(boundary);
	return out;
}
function partitionConvexCellsByPlaneTools(sourceCells, tools, options = {}) {
	if (!options || typeof options !== "object" || Array.isArray(options)) throw Error("Invalid convex cell partition options");
	const { maximumCells = 2e4, exactPlanar = false, returnRemovedCells = false, maximumRemovedCells = 2e4 } = options;
	if (typeof exactPlanar !== "boolean" || typeof returnRemovedCells !== "boolean") throw Error("Invalid convex cell partition opt-in");
	if (!Number.isSafeInteger(maximumRemovedCells) || maximumRemovedCells < 0) throw Error("Invalid exact removed-cell roster budget");
	if (returnRemovedCells && !exactPlanar) throw Error("Removed convex cells require exactPlanar mode");
	if (exactPlanar) return partitionExactConvexCellsByPlaneTools(sourceCells, tools, {
		maximumCells,
		returnRemovedCells,
		maximumRemovedCells
	});
	let cells = sourceCells.map((faces) => faces.map((face) => face.map((p) => [...p])));
	const rows = [];
	let removedVolumeM3 = 0;
	const sourceVolumeM3 = cells.reduce((s, c) => s + convexCellVolume(c), 0);
	for (const tool of tools) {
		const planes = tool.planes;
		if (!Array.isArray(planes) || planes.length < 4 || planes.some((p) => !p.normal?.every(Number.isFinite) || !Number.isFinite(p.distance) || p.normal.every((v) => v === 0))) throw Error("Invalid convex cutter planes");
		const caches = planes.map(() => /* @__PURE__ */ new Map()), next = [];
		let removedM3 = 0;
		for (const cell of cells) {
			let inside = cell;
			for (let i = 0; i < planes.length && inside.length; i++) {
				const plane = planes[i], outside = clipConvexCell(inside, {
					normal: plane.normal.map((v) => -v),
					distance: -plane.distance
				}, caches[i]), remaining = clipConvexCell(inside, plane, caches[i]);
				if (outside.length) {
					if (!(convexCellVolume(outside) > 0)) throw Error("A positive convex remainder lost orientation");
					next.push(outside);
				}
				inside = remaining;
			}
			if (inside.length) {
				const volume = convexCellVolume(inside);
				if (!(volume > 0)) throw Error("A positive convex removal lost orientation");
				removedM3 += volume;
			}
		}
		cells = next;
		removedVolumeM3 += removedM3;
		rows.push({
			id: tool.id,
			removedM3,
			remainingCells: cells.length
		});
		if (cells.length > maximumCells) throw Error("Convex cell partition budget exceeded");
	}
	const retainedVolumeM3 = cells.reduce((s, c) => s + convexCellVolume(c), 0), conservationErrorM3 = Math.abs(sourceVolumeM3 - retainedVolumeM3 - removedVolumeM3);
	return {
		cells,
		rows,
		sourceVolumeM3,
		retainedVolumeM3,
		removedVolumeM3,
		conservationErrorM3
	};
}
const exactConvexCells = /* @__PURE__ */ new WeakMap();
const qMake = (n, d = 1n) => {
	if (d === 0n) throw Error("Exact convex denominator is zero");
	if (n === 0n) return {
		n: 0n,
		d: 1n
	};
	if (d < 0n) {
		n = -n;
		d = -d;
	}
	if (d === 1n) return {
		n,
		d
	};
	const g = integerGcd(n, d);
	return {
		n: n / g,
		d: d / g
	};
};
const qAdd = (a, b) => {
	if (a.n === 0n) return b;
	if (b.n === 0n) return a;
	const g = integerGcd(a.d, b.d), ad = a.d / g, bd = b.d / g, n = a.n * bd + b.n * ad;
	if (n === 0n) return {
		n: 0n,
		d: 1n
	};
	const h = integerGcd(n, g);
	return {
		n: n / h,
		d: ad * (b.d / h)
	};
};
const qNeg = (a) => ({
	n: -a.n,
	d: a.d
});
const qSub = (a, b) => qAdd(a, qNeg(b));
const qMul = (a, b) => {
	if (a.n === 0n || b.n === 0n) return {
		n: 0n,
		d: 1n
	};
	const g = integerGcd(a.n, b.d), h = integerGcd(b.n, a.d);
	return {
		n: a.n / g * (b.n / h),
		d: a.d / h * (b.d / g)
	};
};
const qDiv = (a, b) => {
	if (!b.n) throw Error("Exact convex division by zero");
	return qMul(a, {
		n: b.n < 0n ? -b.d : b.d,
		d: b.n < 0n ? -b.n : b.n
	});
};
const qNum = (a) => {
	const n = Number(a.n), d = Number(a.d);
	if (Number.isFinite(n) && Number.isFinite(d)) return n / d;
	if (a.n === 0n) return 0;
	const negative = a.n < 0n, N = negative ? -a.n : a.n, ns = Math.max(0, N.toString(2).length - 53), ds = Math.max(0, a.d.toString(2).length - 53);
	return (negative ? -1 : 1) * Number(N >> BigInt(ns)) / Number(a.d >> BigInt(ds)) * 2 ** (ns - ds);
};
const qKey = (a) => a.n + "/" + a.d;
const qPointKeyCache = /* @__PURE__ */ new WeakMap();
const qPointKey = (p) => {
	const cached = qPointKeyCache.get(p);
	if (cached && cached.values.length === p.length && cached.values.every((value, index) => value === p[index] && value.n === cached.numerators[index] && value.d === cached.denominators[index])) return cached.key;
	const values = p.slice(), numerators = values.map((value) => value.n), denominators = values.map((value) => value.d), key = values.map(qKey).join(",");
	qPointKeyCache.set(p, {
		values,
		numerators,
		denominators,
		key
	});
	return key;
};
function qDouble(value) {
	if (!Number.isFinite(value)) throw Error("Nonfinite exact convex coordinate");
	const v = /* @__PURE__ */ new DataView(/* @__PURE__ */ new ArrayBuffer(8));
	v.setFloat64(0, value, false);
	const bits = v.getBigUint64(0, false), e = Number(bits >> 52n & 2047n), fraction = bits & (1n << 52n) - 1n, n = (bits >> 63n ? -1n : 1n) * (e ? 1n << 52n | fraction : fraction), power = e ? e - 1075 : -1074;
	return power >= 0 ? qMake(n << BigInt(power)) : qMake(n, 1n << BigInt(-power));
}
const qDot = (a, b) => a.reduce((sum, v, i) => qAdd(sum, qMul(v, b[i])), qMake(0n));
const qVectorSub = (a, b) => a.map((v, i) => qSub(v, b[i]));
const qCross = (a, b) => [
	qSub(qMul(a[1], b[2]), qMul(a[2], b[1])),
	qSub(qMul(a[2], b[0]), qMul(a[0], b[2])),
	qSub(qMul(a[0], b[1]), qMul(a[1], b[0]))
];
const qCross2 = (a, b, p) => qSub(qMul(qSub(b[0], a[0]), qSub(p[1], a[1])), qMul(qSub(b[1], a[1]), qSub(p[0], a[0])));
const qCompareLocal = (a, b) => {
	const difference = a.n * b.d - b.n * a.d;
	return difference < 0n ? -1 : difference > 0n ? 1 : 0;
};
const qInside2 = (point, polygon) => polygon.every((a, index) => qCross2(a, polygon[(index + 1) % polygon.length], point).n >= 0n);
const qArea2 = (polygon) => {
	let sum = qMake(0n);
	for (let index = 0; index < polygon.length; index++) {
		const a = polygon[index], b = polygon[(index + 1) % polygon.length];
		sum = qAdd(sum, qSub(qMul(a[0], b[1]), qMul(b[0], a[1])));
	}
	return qDiv(sum.n < 0n ? qNeg(sum) : sum, qMake(2n));
};
function qClip2(polygon, a, b, sign) {
	const output = [];
	for (let index = 0; index < polygon.length; index++) {
		const p = polygon[index], next = polygon[(index + 1) % polygon.length], dp = qCross2(a, b, p), dq = qCross2(a, b, next), sp = sign > 0 ? dp : qNeg(dp), sq = sign > 0 ? dq : qNeg(dq);
		if (sp.n >= 0n) output.push(p);
		if (sp.n < 0n && sq.n > 0n || sp.n > 0n && sq.n < 0n) {
			const t = qDiv(sp, qSub(sp, sq));
			output.push(p.map((value, axis) => qAdd(value, qMul(t, qSub(next[axis], value)))));
		}
	}
	return output.filter((point, index) => qPointKey(point) !== qPointKey(output[(index + 1) % output.length]));
}
function qSplit2(polygon, a, b) {
	const distances = polygon.map((point) => qCross2(a, b, point)), negative = distances.some((value) => value.n < 0n), positive = distances.some((value) => value.n > 0n);
	return negative && positive ? [qClip2(polygon, a, b, 1), qClip2(polygon, a, b, -1)].filter((cell) => cell.length >= 3 && qArea2(cell).n > 0n) : [polygon];
}
function qCenter2(polygon) {
	return [0, 1].map((axis) => qDiv(polygon.reduce((sum, point) => qAdd(sum, point[axis]), qMake(0n)), qMake(BigInt(polygon.length))));
}
function qContainsY(mid, prism) {
	return qCompareLocal(mid, qDouble(prism.bottom)) > 0 && qCompareLocal(mid, qDouble(prism.top)) < 0;
}
function auditMachiningExactPartitionPreservation(stockInput, cutInputs = [], { maximumPolygons = 2048 } = {}) {
	if (!Number.isSafeInteger(maximumPolygons) || maximumPolygons < 1) throw Error("Invalid exact machining partition budget");
	const stocks = (Array.isArray(stockInput) ? stockInput : [stockInput]).map(validate), cuts = cutInputs.map(validate);
	if (!stocks.length) throw Error("Missing material stock");
	const xs = stocks.flatMap((stock) => stock.outline.map((point) => point[0])), zs = stocks.flatMap((stock) => stock.outline.map((point) => point[1])), sourceOutline = stocks.length === 1 ? stocks[0].outline : [
		[Math.min(...xs), Math.min(...zs)],
		[Math.max(...xs), Math.min(...zs)],
		[Math.max(...xs), Math.max(...zs)],
		[Math.min(...xs), Math.max(...zs)]
	], splitOwners = [...stocks.length > 1 ? stocks : [], ...cuts], exactLines = splitOwners.flatMap((owner, ownerIndex) => owner.outline.map((point, index) => ({
		ownerKind: ownerIndex < (stocks.length > 1 ? stocks.length : 0) ? "stock" : "cutter",
		ownerIndex: ownerIndex < (stocks.length > 1 ? stocks.length : 0) ? ownerIndex : ownerIndex - (stocks.length > 1 ? stocks.length : 0),
		edgeIndex: index,
		a: point.map(qDouble),
		b: owner.outline[(index + 1) % owner.outline.length].map(qDouble)
	}))), legacyLines = splitOwners.flatMap((owner) => owner.outline.map((point, index) => [point, owner.outline[(index + 1) % owner.outline.length]])), facetLines = [...stocks.map((owner, ownerIndex) => ({
		ownerKind: "stock",
		ownerIndex,
		outline: owner.outline
	})), ...cuts.map((owner, ownerIndex) => ({
		ownerKind: "cutter",
		ownerIndex,
		outline: owner.outline
	}))].flatMap((owner) => owner.outline.map((point, index) => ({
		...owner,
		edgeIndex: index,
		a: point.map(qDouble),
		b: owner.outline[(index + 1) % owner.outline.length].map(qDouble)
	})));
	let exactPolygons = [sourceOutline.map((point) => point.map(qDouble))], legacyPolygons = [sourceOutline.map((point) => point.slice())];
	for (let lineIndex = 0; lineIndex < exactLines.length; lineIndex++) {
		const { a, b } = exactLines[lineIndex];
		exactPolygons = exactPolygons.flatMap((polygon) => qSplit2(polygon, a, b));
		const [legacyA, legacyB] = legacyLines[lineIndex];
		legacyPolygons = legacyPolygons.flatMap((polygon) => {
			const distances = polygon.map((point) => cross(legacyA, legacyB, point));
			return Math.min(...distances) < -1e-9 && Math.max(...distances) > EPS ? [clip(polygon, legacyA, legacyB, 1), clip(polygon, legacyA, legacyB, -1)].filter((cell) => cell.length >= 3) : [polygon];
		});
		if (exactPolygons.length > maximumPolygons || legacyPolygons.length > maximumPolygons) throw Error("Exact machining precision audit partition budget exceeded");
	}
	const yValues = [...stocks, ...cuts].flatMap((owner) => [owner.bottom, owner.top]), levels = [...new Map(yValues.map((value) => [qKey(qDouble(value)), qDouble(value)])).values()].sort(qCompareLocal), qStocks = stocks.map((owner) => owner.outline.map((point) => point.map(qDouble))), qCuts = cuts.map((owner) => owner.outline.map((point) => point.map(qDouble))), findings = [];
	let positiveExactCellCount = 0, sourceVolume = qMake(0n), retainedVolume = qMake(0n), removedVolume = qMake(0n), lostRetainedVolume = qMake(0n), extraRetainedVolume = qMake(0n);
	for (const polygon of exactPolygons) {
		const areaExact = qArea2(polygon);
		if (areaExact.n <= 0n) continue;
		const center = qCenter2(polygon), legacyPolygonIndex = legacyPolygons.findIndex((candidate) => qInside2(center, candidate.map((point) => point.map(qDouble)))), legacyPolygon = legacyPolygonIndex < 0 ? null : legacyPolygons[legacyPolygonIndex], legacyCenter = legacyPolygon ? centre(legacyPolygon) : null, cellOutline = polygon.map((point) => point.map(qNum)), cellOutlineExact = polygon.map((point) => point.map(qKey)), boundaryFacetRefs = polygon.map((point, edgeIndex) => {
			const next = polygon[(edgeIndex + 1) % polygon.length], refs = facetLines.filter((line) => qCross2(line.a, line.b, point).n === 0n && qCross2(line.a, line.b, next).n === 0n).map((line) => ({
				ownerKind: line.ownerKind,
				ownerIndex: line.ownerIndex,
				edgeIndex: line.edgeIndex
			}));
			return {
				edgeIndex,
				startExact: point.map(qKey),
				endExact: next.map(qKey),
				sourceFacetRefs: refs
			};
		});
		for (let index = 0; index < levels.length - 1; index++) {
			const low = levels[index], high = levels[index + 1];
			if (qCompareLocal(high, low) <= 0) continue;
			const mid = qDiv(qAdd(low, high), qMake(2n)), exactSource = stocks.some((owner, ownerIndex) => qContainsY(mid, owner) && qInside2(center, qStocks[ownerIndex])), exactRemoved = exactSource && cuts.some((owner, ownerIndex) => qContainsY(mid, owner) && qInside2(center, qCuts[ownerIndex]));
			if (!exactSource) continue;
			positiveExactCellCount++;
			const exactVolume = qMul(areaExact, qSub(high, low));
			sourceVolume = qAdd(sourceVolume, exactVolume);
			if (exactRemoved) removedVolume = qAdd(removedVolume, exactVolume);
			else retainedVolume = qAdd(retainedVolume, exactVolume);
			const midNumber = qNum(mid), legacySource = !!legacyCenter && stocks.some((owner) => midNumber > owner.bottom && midNumber < owner.top && inside(legacyCenter, owner.outline)), legacyRemoved = legacySource && cuts.some((owner) => midNumber > owner.bottom && midNumber < owner.top && inside(legacyCenter, owner.outline)), exactRetained = !exactRemoved, legacyRetained = legacySource && !legacyRemoved;
			if (exactRetained !== legacyRetained || exactRemoved !== legacyRemoved || !legacyCenter) {
				if (exactRetained) lostRetainedVolume = qAdd(lostRetainedVolume, exactVolume);
				if (legacyRetained && !exactRetained) extraRetainedVolume = qAdd(extraRetainedVolume, exactVolume);
				findings.push({
					kind: "positive-exact-source-cell-classification-changed-by-eps-or-pointkey",
					exactCellVolumeExactM3: qKey(exactVolume),
					exactCellVolumeM3: qNum(exactVolume),
					exactCellOutline: cellOutline,
					exactCellOutlineCoordinates: cellOutlineExact,
					exactYBounds: {
						min: qKey(low),
						max: qKey(high)
					},
					boundaryFacetRefs,
					legacyPolygonIndex,
					exactRetained,
					exactRemoved,
					legacyRetained,
					legacyRemoved,
					legacyPolygonFound: !!legacyCenter
				});
			}
		}
	}
	return {
		schema: "exact-positive-machining-partition-preservation-v1",
		passed: findings.length === 0,
		exactPolygonCount: exactPolygons.length,
		legacyPolygonCount: legacyPolygons.length,
		positiveExactCellCount,
		sourceVolumeExactM3: qKey(sourceVolume),
		sourceVolumeM3: qNum(sourceVolume),
		retainedVolumeExactM3: qKey(retainedVolume),
		retainedVolumeM3: qNum(retainedVolume),
		removedVolumeExactM3: qKey(removedVolume),
		removedVolumeM3: qNum(removedVolume),
		exactVolumeConservation: qCompareLocal(sourceVolume, qAdd(retainedVolume, removedVolume)) === 0,
		findings,
		lostRetainedVolumeExactM3: qKey(lostRetainedVolume),
		lostRetainedVolumeM3: qNum(lostRetainedVolume),
		extraRetainedVolumeExactM3: qKey(extraRetainedVolume),
		extraRetainedVolumeM3: qNum(extraRetainedVolume),
		wholeHouseApproved: false
	};
}
const qDet = (vertices) => {
	const rows = vertices.slice(1).map((point) => qVectorSub(point, vertices[0])), den = rows.map((row) => row.reduce((d, value) => d / integerGcd(d, value.d) * value.d, 1n)), [a, b, c] = rows.map((row, i) => row.map((value) => value.n * (den[i] / value.d)));
	return qMake(a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]), den[0] * den[1] * den[2]);
};
const qAffineLinearDet = (matrix) => qDot([
	0,
	1,
	2
].map((i) => qDouble(matrix[i])), qCross([
	0,
	1,
	2
].map((i) => qDouble(matrix[4 + i])), [
	0,
	1,
	2
].map((i) => qDouble(matrix[8 + i]))));
const exactCellVertices = /* @__PURE__ */ new WeakMap();
const exactCellBounds = /* @__PURE__ */ new WeakMap();
const exactPlaneCellBounds = /* @__PURE__ */ new WeakMap();
const qUnique = (faces) => {
	let vertices = exactCellVertices.get(faces);
	if (!vertices) {
		vertices = [...new Map(faces.flat().map((p) => [qPointKey(p), p])).values()];
		exactCellVertices.set(faces, vertices);
	}
	return vertices;
};
const qCompare = (a, b) => a.n * b.d - b.n * a.d;
const qHomogeneousPoints = /* @__PURE__ */ new WeakMap();
const qHomogeneousPlanes = /* @__PURE__ */ new WeakMap();
function qHomogeneous(values, cache, key) {
	let result = cache.get(key);
	if (!result) {
		const denominator = values.reduce((d, value) => d / integerGcd(d, value.d) * value.d, 1n);
		result = {
			values: values.map((value) => value.n * (denominator / value.d)),
			denominator
		};
		cache.set(key, result);
	}
	return result;
}
function qPlaneNumerator(plane, point) {
	const P = qHomogeneous(point, qHomogeneousPoints, point), N = qHomogeneous([...plane.normal, plane.distance], qHomogeneousPlanes, plane), [x, y, z, d] = N.values;
	return {
		numerator: x * P.values[0] + y * P.values[1] + z * P.values[2] - d * P.denominator,
		denominator: N.denominator * P.denominator
	};
}
function qPlaneDistance(plane, point) {
	const value = qPlaneNumerator(plane, point);
	return qMake(value.numerator, value.denominator);
}
function qBounds(faces) {
	let bounds = exactCellBounds.get(faces);
	if (!bounds) {
		const vertices = qUnique(faces);
		bounds = {
			low: [
				0,
				1,
				2
			].map((axis) => vertices.reduce((a, p) => qCompare(p[axis], a) < 0n ? p[axis] : a, vertices[0][axis])),
			high: [
				0,
				1,
				2
			].map((axis) => vertices.reduce((a, p) => qCompare(p[axis], a) > 0n ? p[axis] : a, vertices[0][axis]))
		};
		exactCellBounds.set(faces, bounds);
	}
	return bounds;
}
function exactFacesOf(faces) {
	const binding = exactConvexCells.get(faces);
	if (binding) {
		if (JSON.stringify(faces) !== binding.signature) throw Error("Exact convex cell coordinates changed");
		return binding.faces;
	}
	return faces.map((face) => face.map((p) => p.map(qDouble)));
}
function bindExactConvexCell(faces) {
	const result = faces.map((face) => face.map((p) => p.map(qNum)));
	exactConvexCells.set(result, {
		faces,
		signature: JSON.stringify(result)
	});
	return result;
}
const exactCellVolumes = /* @__PURE__ */ new WeakMap();
function qCellVolume(faces) {
	if (exactCellVolumes.has(faces)) return exactCellVolumes.get(faces);
	const anchor = qUnique(faces)[0];
	let sum = qMake(0n);
	for (const face of faces) for (let i = 1; i < face.length - 1; i++) sum = qAdd(sum, qDet([
		anchor,
		face[0],
		face[i],
		face[i + 1]
	]));
	const volume = qDiv(sum, qMake(6n));
	exactCellVolumes.set(faces, volume);
	return volume;
}
function qClipConvexCell(faces, plane, cache) {
	const planeKey = [...plane.normal, plane.distance].map(qKey).join(","), negativeKey = [...plane.normal, plane.distance].map(qNeg).map(qKey).join(",");
	if (!cache.planeKey) {
		cache.planeKey = planeKey;
		cache.distances = /* @__PURE__ */ new Map();
	}
	const negative = cache.planeKey === negativeKey;
	if (!negative && cache.planeKey !== planeKey) throw Error("Exact plane distance cache mismatch");
	const distance = (p) => {
		const key = qPointKey(p);
		if (!cache.distances.has(key)) {
			const value = qPlaneDistance(plane, p);
			cache.distances.set(key, negative ? qNeg(value) : value);
		}
		const value = cache.distances.get(key);
		return negative ? qNeg(value) : value;
	}, ds = qUnique(faces).map(distance);
	if (ds.every((v) => v.n <= 0n)) return faces;
	if (ds.every((v) => v.n >= 0n)) return [];
	const cap = /* @__PURE__ */ new Map(), result = [];
	const hit = (p, q, dp, dq) => {
		const key = [qPointKey(p), qPointKey(q)].sort().join("|");
		if (!cache.has(key)) {
			const t = qDiv(dp, qSub(dp, dq));
			cache.set(key, p.map((v, i) => qAdd(v, qMul(t, qSub(q[i], v)))));
		}
		return cache.get(key);
	};
	for (const face of faces) {
		const out = [];
		for (let i = 0; i < face.length; i++) {
			const p = face[i], q = face[(i + 1) % face.length], dp = distance(p), dq = distance(q);
			if (dp.n <= 0n) out.push(p);
			if (dp.n === 0n) cap.set(qPointKey(p), p);
			if (dp.n < 0n && dq.n > 0n || dp.n > 0n && dq.n < 0n) {
				const point = hit(p, q, dp, dq);
				out.push(point);
				cap.set(qPointKey(point), point);
			}
		}
		const clean = out.filter((p, i) => qPointKey(p) !== qPointKey(out[(i + 1) % out.length]));
		if (clean.length >= 3) result.push(clean);
	}
	const boundary = [...cap.values()];
	if (boundary.length < 3) throw Error("Positive exact convex cut lacks its complete cap");
	const center = [
		0,
		1,
		2
	].map((axis) => qDiv(boundary.reduce((s, p) => qAdd(s, p[axis]), qMake(0n)), qMake(BigInt(boundary.length)))), drop = [
		0,
		1,
		2
	].sort((a, b) => Math.abs(qNum(plane.normal[b])) - Math.abs(qNum(plane.normal[a])))[0], axes = [(drop + 1) % 3, (drop + 2) % 3], C = qHomogeneous(center, qHomogeneousPoints, center), projected = new Map(boundary.map((point) => {
		const P = qHomogeneous(point, qHomogeneousPoints, point);
		return [point, {
			xy: axes.map((axis) => P.values[axis] * C.denominator - C.values[axis] * P.denominator),
			denominator: P.denominator
		}];
	})), half = (p) => p[1] > 0n || p[1] === 0n && p[0] >= 0n ? 0 : 1;
	boundary.sort((a, b) => {
		const A = projected.get(a), B = projected.get(b), ha = half(A.xy), hb = half(B.xy);
		if (ha !== hb) return ha - hb;
		const cross = A.xy[0] * B.xy[1] - A.xy[1] * B.xy[0];
		if (cross) return cross > 0n ? -1 : 1;
		const d = (A.xy[0] ** 2n + A.xy[1] ** 2n) * B.denominator ** 2n - (B.xy[0] ** 2n + B.xy[1] ** 2n) * A.denominator ** 2n;
		return d < 0n ? -1 : d > 0n ? 1 : 0;
	});
	if (plane.normal[drop].n < 0n) boundary.reverse();
	result.push(boundary);
	return result;
}
function partitionExactConvexCellsByPlaneTools(sourceCells, tools, { maximumCells = 2e4, returnRemovedCells = false, maximumRemovedCells = 2e4 } = {}) {
	let cells = sourceCells.map(exactFacesOf), removed = qMake(0n);
	const source = cells.reduce((s, c) => qAdd(s, qCellVolume(c)), qMake(0n)), rows = [], removedCells = [];
	for (const tool of tools) {
		const parse = (q) => {
			const [n, d] = q.split("/").map(BigInt);
			return qMake(n, d);
		}, planes = tool.planes.map((p) => ({
			normal: p.exactNormal ? p.exactNormal.map(parse) : p.normal.map(qDouble),
			distance: p.exactDistance ? parse(p.exactDistance) : qDouble(p.distance)
		})), oppositePlanes = planes.map((plane) => ({
			normal: plane.normal.map(qNeg),
			distance: qNeg(plane.distance)
		})), boundBinding = exactPlaneCellBounds.get(tool.planes), toolBounds = boundBinding?.signature === JSON.stringify(tool.planes) ? boundBinding.bounds : null, caches = planes.map(() => /* @__PURE__ */ new Map()), next = [];
		let toolRemoved = qMake(0n);
		for (const cell of cells) {
			if (toolBounds) {
				const bounds = qBounds(cell);
				if ([
					0,
					1,
					2
				].some((axis) => qCompare(bounds.high[axis], toolBounds.low[axis]) <= 0n || qCompare(toolBounds.high[axis], bounds.low[axis]) <= 0n)) {
					next.push(cell);
					continue;
				}
			}
			const vertices = qUnique(cell);
			if (planes.some((plane) => vertices.every((point) => qPlaneNumerator(plane, point).numerator >= 0n))) {
				next.push(cell);
				continue;
			}
			let inside = cell;
			const outsideCells = [];
			for (let i = 0; i < planes.length && inside.length; i++) {
				const plane = planes[i], outside = qClipConvexCell(inside, oppositePlanes[i], caches[i]), remaining = qClipConvexCell(inside, plane, caches[i]);
				if (outside.length) outsideCells.push(outside);
				inside = remaining;
			}
			if (!inside.length) {
				next.push(cell);
				continue;
			}
			for (const outside of outsideCells) if (qCellVolume(outside).n <= 0n) throw Error("Nonpositive exact convex remainder");
			const volume = qCellVolume(inside);
			if (volume.n <= 0n) throw Error("Nonpositive exact convex removal");
			toolRemoved = qAdd(toolRemoved, volume);
			if (returnRemovedCells) {
				if (removedCells.length >= maximumRemovedCells) throw Error("Exact convex removed-cell roster budget exceeded");
				removedCells.push(inside);
			}
			next.push(...outsideCells);
		}
		cells = next;
		removed = qAdd(removed, toolRemoved);
		rows.push({
			id: tool.id,
			removedM3: qNum(toolRemoved),
			exactRemovedM3: qKey(toolRemoved),
			remainingCells: cells.length
		});
		if (cells.length > maximumCells) throw Error("Exact convex cell partition budget exceeded");
	}
	const retained = cells.reduce((s, c) => qAdd(s, qCellVolume(c)), qMake(0n));
	if (qSub(qSub(source, retained), removed).n !== 0n) throw Error("Exact convex source/kept/removed balance failed");
	let returnedRemovedCells;
	if (returnRemovedCells) {
		const returnedRemoved = removedCells.reduce((sum, cell) => qAdd(sum, qCellVolume(cell)), qMake(0n));
		if (qSub(returnedRemoved, removed).n !== 0n) throw Error("Exact convex removed-cell roster does not match its volume ledger");
		returnedRemovedCells = removedCells.map(bindExactConvexCell);
	}
	const result = {
		cells: cells.map(bindExactConvexCell),
		rows,
		sourceVolumeM3: qNum(source),
		retainedVolumeM3: qNum(retained),
		removedVolumeM3: qNum(removed),
		conservationErrorM3: 0,
		exactSourceM3: qKey(source),
		exactRetainedM3: qKey(retained),
		exactRemovedM3: qKey(removed),
		exactConservation: true
	};
	if (returnRemovedCells) result.removedCells = returnedRemovedCells;
	return result;
}
function exactMovingTriangleBoundaryIntegral(e1, e2, delta) {
	const vectors = [
		e1,
		e2,
		...delta
	], den = vectors.flat().reduce((d, value) => d / integerGcd(d, value.d) * value.d, 1n), [a, b, ...velocity] = vectors.map((vector) => vector.map((value) => value.n * (den / value.d))), sub = (a, b) => a.map((value, i) => value - b[i]), cross = (a, b) => [
		a[1] * b[2] - a[2] * b[1],
		a[2] * b[0] - a[0] * b[2],
		a[0] * b[1] - a[1] * b[0]
	], dot = (a, b) => a.reduce((sum, value, i) => sum + value * b[i], 0n), d1 = sub(velocity[1], velocity[0]), d2 = sub(velocity[2], velocity[0]), middle = cross(a, d2), coefficients = [
		cross(a, b),
		cross(d1, b).map((value, i) => value + middle[i]),
		cross(d1, d2)
	], weights = [
		6n,
		3n,
		2n
	];
	let numerator = 0n;
	for (const v of velocity) for (let degree = 0; degree < 3; degree++) {
		const value = dot(coefficients[degree], v);
		numerator += (value < 0n ? -value : value) * weights[degree];
	}
	return qMake(numerator, 36n * den * den * den);
}
function boundAffineTriangleBoundarySweep(positions, indices, expectedMatrixChain, actualMatrix) {
	if (!positions || positions.length % 3 || !positions.length || !Array.from(positions).every((value) => Number.isFinite(value) && Math.fround(value) === value) || !Array.isArray(expectedMatrixChain) || !expectedMatrixChain.length || [...expectedMatrixChain, actualMatrix].some((matrix) => !Array.isArray(matrix) || matrix.length !== 16 || !matrix.every(Number.isFinite) || matrix[3] !== 0 || matrix[7] !== 0 || matrix[11] !== 0 || matrix[15] !== 1)) throw Error("Triangle boundary transport requires actual Float32 positions and finite affine Double matrices");
	const ids = indices ?? Array.from({ length: positions.length / 3 }, (_, i) => i);
	if (ids.length % 3 || !ids.length || Array.from(ids).some((i) => !Number.isInteger(i) || i < 0 || i >= positions.length / 3)) throw Error("Triangle boundary transport requires complete actual triangle indices");
	const transform = (point, matrix) => [
		0,
		1,
		2
	].map((axis) => qAdd(matrix[12 + axis], point.reduce((sum, value, k) => qAdd(sum, qMul(value, matrix[k * 4 + axis])), qMake(0n)))), chain = expectedMatrixChain.map((matrix) => matrix.map(qDouble)).reverse(), actual = actualMatrix.map(qDouble), vertices = /* @__PURE__ */ new Map(), points = Array.from({ length: positions.length / 3 }, (_, i) => {
		const local = Array.from(positions.slice(i * 3, i * 3 + 3)), key = local.join(",");
		if (!vertices.has(key)) {
			const point = local.map(qDouble), expected = chain.reduce(transform, point), current = transform(point, actual);
			vertices.set(key, {
				expected,
				delta: qVectorSub(current, expected)
			});
		}
		return vertices.get(key);
	});
	let swept = qMake(0n);
	for (let triangle = 0; triangle < ids.length; triangle += 3) {
		const [a, b, c] = [
			0,
			1,
			2
		].map((k) => points[ids[triangle + k]]);
		swept = qAdd(swept, exactMovingTriangleBoundaryIntegral(qVectorSub(b.expected, a.expected), qVectorSub(c.expected, a.expected), [
			a.delta,
			b.delta,
			c.delta
		]));
	}
	const maximumVertexL1 = [...vertices.values()].map(({ delta }) => delta.reduce((sum, value) => qAdd(sum, value.n < 0n ? qNeg(value) : value), qMake(0n))).reduce((a, b) => qCompare(a, b) >= 0 ? a : b, qMake(0n));
	return {
		actualVertexCount: vertices.size,
		actualTriangleCount: ids.length / 3,
		maximumWorldVertexErrorUpperBoundM: maximumVertexL1.n === 0n ? 0 : qNum(maximumVertexL1) * (1 + 1e-12) + Number.MIN_VALUE,
		exactMaximumWorldVertexL1ErrorM: qKey(maximumVertexL1),
		sweptBoundaryUpperBoundM3: swept.n === 0n ? 0 : qNum(swept) * (1 + 1e-12) + Number.MIN_VALUE,
		exactBoundarySweep: qKey(swept),
		closedShellRequiresSeparateProof: true
	};
}
function computeExactFloat32FlatNormals(geometry) {
	const p = geometry?.attributes.position;
	if (geometry.index || p?.array?.constructor !== Float32Array || p.itemSize !== 3 || p.normalized || p.count % 3 || !p.count) throw Error("Exact flat normals require complete nonindexed Float32 triangles");
	const normals = new Float32Array(p.count * 3);
	for (let i = 0; i < p.count; i += 3) {
		const points = [
			0,
			1,
			2
		].map((k) => [
			p.getX(i + k),
			p.getY(i + k),
			p.getZ(i + k)
		].map(qDouble)), cross = qCross(qVectorSub(points[1], points[0]), qVectorSub(points[2], points[0])).map(qNum), length = Math.hypot(...cross);
		if (!(length > 0) || !Number.isFinite(length)) throw Error("Exact flat normal has a nonpositive actual triangle");
		for (let j = 0; j < 3; j++) for (let axis = 0; axis < 3; axis++) normals[(i + j) * 3 + axis] = cross[axis] / length;
	}
	geometry.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
	return geometry;
}
const actualConvexLocalPartitions = /* @__PURE__ */ new WeakMap();
function decomposeActualMeshConvexCells(mesh, { maximumCells = 2e4 } = {}) {
	mesh.updateWorldMatrix(true, false, true);
	const g = mesh.geometry, p = g?.attributes.position, index = g?.index;
	const drawCount = index?.count ?? p?.count, groups = [...g?.groups ?? []].sort((a, b) => a.start - b.start);
	let groupEnd = 0;
	const completeGroups = groups.every((row) => {
		const valid = Number.isInteger(row.start) && Number.isInteger(row.count) && row.start === groupEnd && row.count > 0 && row.start % 3 === 0 && row.count % 3 === 0;
		groupEnd = row.start + row.count;
		return valid;
	}) && (!groups.length || groupEnd === drawCount), oneMaterial = !Array.isArray(mesh.material) || groups.length > 0 && groups.every((row) => mesh.material[row.materialIndex] === mesh.material[groups[0].materialIndex]) && !!mesh.material[groups[0].materialIndex];
	if (!mesh.isMesh || mesh.isInstancedMesh || mesh.isSkinnedMesh || p?.array?.constructor !== Float32Array || p.itemSize !== 3 || p.normalized || !completeGroups || !oneMaterial || g.drawRange.start !== 0 || g.drawRange.count !== Infinity && g.drawRange.count !== drawCount || !mesh.matrixWorld.elements.every(Number.isFinite) || [
		3,
		7,
		11
	].some((i) => mesh.matrixWorld.elements[i] !== 0) || mesh.matrixWorld.elements[15] !== 1 || qAffineLinearDet(mesh.matrixWorld.elements).n <= 0n) throw Error("Actual convex decomposition requires an ordinary complete positive Float32 triangle source");
	const signature = JSON.stringify({
		position: Array.from(p.array),
		index: index ? Array.from(index.array) : null,
		groups: g.groups,
		drawRange: [g.drawRange.start, String(g.drawRange.count)]
	});
	let local = actualConvexLocalPartitions.get(g);
	if (!local || local.signature !== signature) {
		const points = Array.from({ length: p.count }, (_, i) => [
			p.getX(i),
			p.getY(i),
			p.getZ(i)
		].map(qDouble)), count = index?.count ?? p.count;
		if (count % 3) throw Error("Incomplete source triangle set");
		const triangles = Array.from({ length: count / 3 }, (_, i) => [
			0,
			1,
			2
		].map((k) => points[index ? index.getX(i * 3 + k) : i * 3 + k])), planes = /* @__PURE__ */ new Map();
		const sourceEdges = /* @__PURE__ */ new Map();
		for (const triangle of triangles) for (let i = 0; i < 3; i++) {
			const a = qPointKey(triangle[i]), b = qPointKey(triangle[(i + 1) % 3]), key = a < b ? a + "|" + b : b + "|" + a, row = sourceEdges.get(key) ?? {
				count: 0,
				direction: 0
			};
			row.count++;
			row.direction += a < b ? 1 : -1;
			sourceEdges.set(key, row);
		}
		if ([...sourceEdges.values()].some((row) => row.count !== 2 || row.direction !== 0)) throw Error("Actual source is not a complete closed oriented triangle shell");
		const planeKey = (n, d) => {
			const all = [...n, d], den = all.reduce((s, q) => s * q.d / integerGcd(s, q.d), 1n), integers = all.map((q) => q.n * (den / q.d)), gcd = integers.reduce((s, n) => integerGcd(s, n), 0n), sign = integers.find((n) => n !== 0n) < 0n ? -1n : 1n;
			return integers.map((n) => n / gcd * sign).join(",");
		};
		const hasPlane = (polygon) => {
			const [a, b, c] = polygon;
			return qCross(qVectorSub(b, a), qVectorSub(c, a)).some((q) => q.n !== 0n);
		};
		for (const [a, b, c] of triangles) {
			const n = qCross(qVectorSub(b, a), qVectorSub(c, a));
			if (n.every((q) => q.n === 0n)) continue;
			const d = qDot(n, a), key = planeKey(n, d);
			if (!planes.has(key)) planes.set(key, {
				normal: n,
				distance: d
			});
		}
		const low = [
			0,
			1,
			2
		].map((k) => points.reduce((a, p) => qSub(p[k], a).n < 0n ? p[k] : a, points[0][k])), high = [
			0,
			1,
			2
		].map((k) => points.reduce((a, p) => qSub(p[k], a).n > 0n ? p[k] : a, points[0][k])), v = (x, y, z) => [
			x ? high[0] : low[0],
			y ? high[1] : low[1],
			z ? high[2] : low[2]
		], A = v(0, 0, 0), B = v(1, 0, 0), C = v(1, 1, 0), D = v(0, 1, 0), E = v(0, 0, 1), F = v(1, 0, 1), G = v(1, 1, 1), H = v(0, 1, 1);
		let cells = [[
			[
				A,
				D,
				C,
				B
			],
			[
				E,
				F,
				G,
				H
			],
			[
				A,
				B,
				F,
				E
			],
			[
				B,
				C,
				G,
				F
			],
			[
				C,
				D,
				H,
				G
			],
			[
				D,
				A,
				E,
				H
			]
		]];
		const sourceFacets = triangles.filter(hasPlane).map((polygon) => {
			const [a, b, c] = polygon, n = qCross(qVectorSub(b, a), qVectorSub(c, a)), d = qDot(n, a);
			return {
				polygon,
				plane: planes.get(planeKey(n, d))
			};
		}), clipFacet = (polygon, plane) => {
			const out = [], distance = (p) => qSub(qDot(plane.normal, p), plane.distance);
			for (let i = 0; i < polygon.length; i++) {
				const p = polygon[i], q = polygon[(i + 1) % polygon.length], dp = distance(p), dq = distance(q);
				if (dp.n <= 0n) out.push(p);
				if (dp.n < 0n && dq.n > 0n || dp.n > 0n && dq.n < 0n) {
					const t = qDiv(dp, qSub(dp, dq));
					out.push(p.map((v, k) => qAdd(v, qMul(t, qSub(q[k], v)))));
				}
			}
			const clean = out.filter((p, i) => qPointKey(p) !== qPointKey(out[(i + 1) % out.length]));
			if (clean.length < 3) return null;
			for (let i = 1; i < clean.length - 1; i++) if (qCross(qVectorSub(clean[i], clean[0]), qVectorSub(clean[i + 1], clean[0])).some((q) => q.n !== 0n)) return clean;
			return null;
		}, stack = [{
			cell: cells[0],
			facets: sourceFacets
		}], leaves = [];
		while (stack.length) {
			const { cell, facets } = stack.pop(), vertices = qUnique(cell);
			let split = null;
			for (const facet of facets) {
				const values = vertices.map((p) => qSub(qDot(facet.plane.normal, p), facet.plane.distance).n);
				if (values.some((v) => v < 0n) && values.some((v) => v > 0n)) {
					split = facet.plane;
					break;
				}
			}
			if (!split) {
				leaves.push(cell);
				continue;
			}
			const cache = /* @__PURE__ */ new Map();
			for (const plane of [split, {
				normal: split.normal.map(qNeg),
				distance: qNeg(split.distance)
			}]) {
				const child = qClipConvexCell(cell, plane, cache);
				if (!child.length) continue;
				const clipped = [];
				for (const facet of facets) {
					const polygon = clipFacet(facet.polygon, plane);
					if (polygon) clipped.push({
						...facet,
						polygon
					});
				}
				stack.push({
					cell: child,
					facets: clipped
				});
			}
			if (leaves.length + stack.length > maximumCells) throw Error("Actual triangle-boundary BSP budget exceeded " + mesh.name + " " + (leaves.length + stack.length));
		}
		cells = leaves;
		const grid = points.reduce((d, p) => p.reduce((v, c) => c.d > v ? c.d : v, d), 1n);
		const sub3 = (a, b) => [
			a[0] - b[0],
			a[1] - b[1],
			a[2] - b[2]
		];
		const cross3 = (a, b) => [
			a[1] * b[2] - a[2] * b[1],
			a[2] * b[0] - a[0] * b[2],
			a[0] * b[1] - a[1] * b[0]
		];
		const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
		const scaled = new Map(points.map((p) => [p, p.map((q) => q.n * (grid / q.d))]));
		const faces = triangles.map(([a, b, c]) => {
			const base = scaled.get(a);
			return {
				base,
				e1: sub3(scaled.get(b), base),
				e2: sub3(scaled.get(c), base)
			};
		});
		const directions = [
			[
				1n,
				2n,
				3n
			],
			[
				13n,
				17n,
				19n
			],
			[
				23n,
				37n,
				41n
			],
			[
				43n,
				53n,
				67n
			],
			[
				71n,
				79n,
				89n
			],
			[
				97n,
				101n,
				113n
			]
		];
		const rays = /* @__PURE__ */ new Map();
		function windingAt(point) {
			const denominator = point[0].d * point[1].d * point[2].d;
			const origin = point.map((q) => q.n * (denominator / q.d) * grid);
			for (const direction of directions) {
				let winding = 0, ambiguous = false;
				if (!rays.has(direction)) rays.set(direction, faces.map(({ base, e1, e2 }) => {
					const h = cross3(direction, e2);
					return {
						base,
						e1,
						e2,
						h,
						det: dot3(e1, h)
					};
				}));
				for (const { base, e1, e2, h, det } of rays.get(direction)) {
					if (!det) continue;
					const s = [
						origin[0] - base[0] * denominator,
						origin[1] - base[1] * denominator,
						origin[2] - base[2] * denominator
					];
					const u = dot3(s, h);
					if (det > 0n ? u < 0n : u > 0n) continue;
					const q = cross3(s, e1), v = dot3(direction, q), t = dot3(e2, q), w = det * denominator - u - v;
					if (det > 0n ? t <= 0n || v < 0n || w < 0n : t >= 0n || v > 0n || w > 0n) continue;
					if (!u || !v || !w) {
						ambiguous = true;
						break;
					}
					winding += det < 0n ? 1 : -1;
				}
				if (!ambiguous) {
					if (winding !== 0 && winding !== 1) throw Error("Actual source winding is not a single closed positive solid");
					return winding;
				}
			}
			throw Error("Actual source ray winding remained ambiguous");
		}
		const inside = [];
		let volume = qMake(0n), outsideCells = 0;
		for (const cell of cells) {
			const vertices = qUnique(cell);
			if (windingAt([
				0,
				1,
				2
			].map((k) => qDiv(vertices.reduce((s, p) => qAdd(s, p[k]), qMake(0n)), qMake(BigInt(vertices.length)))))) {
				const cellVolume = qCellVolume(cell);
				if (cellVolume.n <= 0n) throw Error("Nonpositive actual source cell");
				volume = qAdd(volume, cellVolume);
				inside.push(cell);
			} else outsideCells++;
		}
		const zero = [
			qMake(0n),
			qMake(0n),
			qMake(0n)
		], sourceVolume = qDiv(triangles.reduce((sum, triangle) => qAdd(sum, qDet([zero, ...triangle])), qMake(0n)), qMake(6n));
		if (sourceVolume.n <= 0n) throw Error("Actual source triangle shell has no positive volume");
		if (qSub(sourceVolume, volume).n !== 0n) throw Error("Actual source complete cell volume differs from its original triangle winding volume");
		local = {
			signature,
			inside,
			sourceTriangleCount: triangles.length,
			sourcePlaneCount: planes.size,
			partitionCells: cells.length,
			outsideCells
		};
		actualConvexLocalPartitions.set(g, local);
	}
	if (local.partitionCells > maximumCells) throw Error("Actual triangle-boundary BSP budget exceeded " + mesh.name + " " + local.partitionCells);
	const { inside, outsideCells } = local;
	const matrix = mesh.matrixWorld.elements.map(qDouble), world = (p) => [
		0,
		1,
		2
	].map((axis) => qAdd(matrix[12 + axis], p.reduce((s, v, k) => qAdd(s, qMul(v, matrix[k * 4 + axis])), qMake(0n)))), worldCells = inside.map((cell) => bindExactConvexCell(cell.map((face) => face.map(world)))), worldVolume = worldCells.reduce((s, c) => qAdd(s, qCellVolume(exactFacesOf(c))), qMake(0n));
	return {
		cells: worldCells,
		sourceVolumeM3: qNum(worldVolume),
		exactSourceVolumeM3: qKey(worldVolume),
		sourceTriangleCount: local.sourceTriangleCount,
		sourcePlaneCount: local.sourcePlaneCount,
		partitionCells: local.partitionCells,
		insideCells: inside.length,
		outsideCells,
		exactSourceVolumeConserved: true,
		allPositiveCellsRetained: true,
		closedShellRequiresSeparateProof: true
	};
}
function exactConvexCellPlanes(cell) {
	const faces = exactFacesOf(cell), planes = [];
	for (const face of faces) {
		let normal = null;
		for (let i = 1; i < face.length - 1 && !normal; i++) {
			const n = qCross(qVectorSub(face[i], face[0]), qVectorSub(face[i + 1], face[0]));
			if (n.some((q) => q.n !== 0n)) normal = n;
		}
		if (!normal) throw Error("Degenerate exact convex tool face");
		planes.push({
			normal: normal.map(qNum),
			distance: qNum(qDot(normal, face[0])),
			exactNormal: normal.map(qKey),
			exactDistance: qKey(qDot(normal, face[0]))
		});
	}
	exactPlaneCellBounds.set(planes, {
		signature: JSON.stringify(planes),
		bounds: qBounds(faces)
	});
	return planes;
}
const exactIntersectionPlaneSets = /* @__PURE__ */ new WeakMap();
function exactIntersectionPlanesOfCell(cell) {
	const binding = exactConvexCells.get(cell);
	let cached = exactIntersectionPlaneSets.get(cell);
	if (cached?.signature !== binding.signature) {
		const parse = (q) => {
			const [n, d] = q.split("/").map(BigInt);
			return qMake(n, d);
		}, planes = exactConvexCellPlanes(cell).map((plane) => ({
			normal: plane.exactNormal.map(parse),
			distance: parse(plane.exactDistance)
		}));
		cached = {
			signature: binding.signature,
			planes
		};
		exactIntersectionPlaneSets.set(cell, cached);
	}
	return cached.planes;
}
function measureOpenSurfaceAgainstExactStock(surface, stock) {
	if (!stock?.exactSourceVolumeConserved || !stock.allPositiveCellsRetained || !stock.cells.length) throw Error("Open roof surface measurement needs the complete actual closed stock");
	if (!surface?.isMesh || surface.isInstancedMesh || surface.isSkinnedMesh) throw Error("Open roof surface measurement needs a complete ordinary mesh");
	surface.updateWorldMatrix(true, false);
	const geometry = surface.geometry, position = geometry?.attributes.position, index = geometry?.index;
	const count = index?.count ?? position?.count, matrix = surface.matrixWorld.elements;
	if (!(position?.array instanceof Float32Array) || position.itemSize !== 3 || position.normalized || index?.normalized || !count || count % 3 || geometry.drawRange.start !== 0 || geometry.drawRange.count < count || [
		3,
		7,
		11
	].some((i) => matrix[i] !== 0) || matrix[15] !== 1) throw Error("Open roof surface measurement needs complete Float32 triangles and an affine pose");
	const pose = matrix.map(qDouble), points = /* @__PURE__ */ new Map();
	const point = (i) => {
		if (!Number.isInteger(i) || i < 0 || i >= position.count) throw Error("Open roof surface has an invalid vertex index");
		if (!points.has(i)) {
			const local = [
				position.getX(i),
				position.getY(i),
				position.getZ(i)
			].map(qDouble);
			points.set(i, [
				0,
				1,
				2
			].map((axis) => local.reduce((sum, v, k) => qAdd(sum, qMul(v, pose[k * 4 + axis])), pose[12 + axis])));
		}
		return points.get(i);
	};
	const patches = [];
	for (let offset = 0; offset < count; offset += 3) {
		const triangle = [
			0,
			1,
			2
		].map((i) => point(index ? index.getX(offset + i) : offset + i));
		const axis = qCross(qVectorSub(triangle[1], triangle[0]), qVectorSub(triangle[2], triangle[0])).findIndex((value) => value.n !== 0n);
		if (axis < 0) throw Error("Open roof surface has an exactly collapsed face");
		for (const cell of stock.cells) {
			let polygon = triangle;
			for (const plane of exactIntersectionPlanesOfCell(cell)) {
				if (polygon.length < 3) break;
				const out = [], distances = polygon.map((p) => qPlaneDistance(plane, p));
				for (let i = 0; i < polygon.length; i++) {
					const next = (i + 1) % polygon.length, p = polygon[i], v = polygon[next], dp = distances[i], dv = distances[next];
					if (dp.n <= 0n) out.push(p);
					if (dp.n * dv.n < 0n) {
						const t = qDiv(dp, qSub(dp, dv));
						out.push(p.map((value, k) => qAdd(value, qMul(t, qSub(v[k], value)))));
					}
				}
				polygon = out;
			}
			let area = qMake(0n);
			for (let i = 1; i + 1 < polygon.length; i++) area = qAdd(area, qCross(qVectorSub(polygon[i], polygon[0]), qVectorSub(polygon[i + 1], polygon[0]))[axis]);
			if (area.n !== 0n) patches.push({
				triangleOrdinal: offset / 3,
				projectionAxis: axis,
				projectedTwiceAreaExact: qKey(area.n < 0n ? qNeg(area) : area)
			});
		}
	}
	return {
		passed: patches.length === 0,
		triangleCount: count / 3,
		stockCellCount: stock.cells.length,
		patches
	};
}
function exactConvexCellFacets(cell) {
	return exactFacesOf(cell).map((face) => face.map((point) => point.map(qKey)));
}
function exactConvexCellFromFacets(serializedFaces) {
	if (!Array.isArray(serializedFaces) || serializedFaces.length < 4 || serializedFaces.some((face) => !Array.isArray(face) || face.length < 3)) throw Error("Exact convex facets need at least four complete polygon faces");
	const parse = (value) => {
		if (typeof value !== "string" || value.length > 2e4 || !/^(-?(?:0|[1-9][0-9]*))\/([1-9][0-9]*)$/.test(value)) throw Error("Exact convex facet coordinate is not a canonical rational string");
		const [n, d] = value.split("/").map(BigInt), q = qMake(n, d);
		if (qKey(q) !== value) throw Error("Exact convex facet coordinate is not reduced");
		return q;
	}, faces = serializedFaces.map((face) => face.map((point) => {
		if (!Array.isArray(point) || point.length !== 3) throw Error("Exact convex facet vertex must have three rational coordinates");
		return point.map(parse);
	})), vertexMap = /* @__PURE__ */ new Map();
	for (const face of faces) for (const point of face) vertexMap.set(qPointKey(point), point);
	const vertices = [...vertexMap.values()], edgeRows = /* @__PURE__ */ new Map();
	for (const face of faces) {
		const faceKeys = face.map(qPointKey);
		if (new Set(faceKeys).size !== faceKeys.length) throw Error("Exact convex face repeats a vertex");
		for (let i = 0; i < face.length; i++) {
			const a = face[i], b = face[(i + 1) % face.length], ka = qPointKey(a), kb = qPointKey(b);
			if (ka === kb) throw Error("Exact convex face has a zero-length edge");
			const key = ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`, row = edgeRows.get(key) ?? {
				count: 0,
				direction: 0
			};
			row.count++;
			row.direction += ka < kb ? 1 : -1;
			edgeRows.set(key, row);
		}
		let normal = null;
		for (let i = 1; i + 1 < face.length && !normal; i++) {
			const candidate = qCross(qVectorSub(face[i], face[0]), qVectorSub(face[i + 1], face[0]));
			if (candidate.some((value) => value.n !== 0n)) normal = candidate;
		}
		if (!normal) throw Error("Exact convex facet is degenerate");
		for (const point of face) if (qDot(normal, qVectorSub(point, face[0])).n !== 0n) throw Error("Exact convex facet is not planar");
		let interiorSide = 0;
		for (const point of vertices) {
			const sign = qDot(normal, qVectorSub(point, face[0])).n < 0n ? -1 : qDot(normal, qVectorSub(point, face[0])).n > 0n ? 1 : 0;
			if (sign === 0) continue;
			if (interiorSide && sign !== interiorSide) throw Error("Exact convex facet does not bound a convex half-space");
			interiorSide = sign;
		}
		if (interiorSide !== -1) throw Error("Exact convex facet winding must point outward");
	}
	if (!vertices.length || edgeRows.size < 6 || [...edgeRows.values()].some((row) => row.count !== 2 || row.direction !== 0)) throw Error("Exact convex facets are not a closed oppositely oriented edge manifold");
	if (qCellVolume(faces).n <= 0n) throw Error("Exact convex facets do not enclose positive volume");
	return bindExactConvexCell(faces);
}

//#endregion
export { affineCellPoseHierarchy, auditMachiningExactPartitionPreservation, boundAffineTriangleBoundarySweep, computeExactFloat32FlatNormals, convexCellVolume, decomposeActualMeshConvexCells, exactConvexCellFacets, exactConvexCellFromFacets, exactConvexCellPlanes, machinedOrthogonalStock, machinedStock, measureOpenSurfaceAgainstExactStock, partitionConvexCellsByPlaneTools, sweptStockCollisions };