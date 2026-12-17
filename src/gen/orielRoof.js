import { computeExactFloat32FlatNormals } from "./machinedStock.js";
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { ConvexGeometry } from "three/addons/geometries/ConvexGeometry.js";

//#region ../src/gen/orielRoof.js
function orielBattenPlanSignature(plan) {
	const text = JSON.stringify({
		faces: plan?.faces,
		thickness: plan?.thickness
	});
	let a = 2166136261, b = 2654435769;
	for (let i = 0; i < text.length; i++) {
		const code = text.charCodeAt(i);
		a = Math.imul(a ^ code, 16777619);
		b = Math.imul(b ^ code, 1540483477);
	}
	return `${(a >>> 0).toString(16).padStart(8, "0")}${(b >>> 0).toString(16).padStart(8, "0")}:${text.length}`;
}
function planOrielRoof({ rearLeft, rearRight, frontLeft, frontRight, wallZ, frontZ, eaveY, rise, thickness = .04, rearOverhang = .03 }) {
	if (![
		rearLeft,
		rearRight,
		frontLeft,
		frontRight,
		wallZ,
		frontZ,
		eaveY,
		rise,
		thickness,
		rearOverhang
	].every(Number.isFinite) || rearRight <= rearLeft || frontRight <= frontLeft || frontZ <= wallZ || rise <= 0 || thickness <= 0 || rearOverhang < 0) throw new Error("Invalid oriel roof envelope");
	const P0 = [Math.min(rearLeft, frontLeft) - .13, wallZ - rearOverhang], P3 = [Math.max(rearRight, frontRight) + .13, wallZ - rearOverhang];
	const inset = Math.min(.2, (frontRight - frontLeft) * .2), run = frontZ - (wallZ - rearOverhang);
	const P1 = [frontLeft - inset * .16 / run, frontZ + .16], P2 = [frontRight + inset * .16 / run, frontZ + .16];
	const R0 = [frontLeft + inset, wallZ - rearOverhang], R1 = [frontRight - inset, wallZ - rearOverhang];
	const low = (p) => [
		p[0],
		eaveY,
		p[1]
	], high = (p) => [
		p[0],
		eaveY + rise,
		p[1]
	];
	return {
		P0,
		P1,
		P2,
		P3,
		R0,
		R1,
		thickness,
		faces: [
			[
				low(P1),
				low(P2),
				high(R1),
				high(R0)
			],
			[
				low(P0),
				low(P1),
				high(R0)
			],
			[
				low(P2),
				low(P3),
				high(R1)
			]
		],
		hips: [[low(P1), high(R0)], [low(P2), high(R1)]],
		limitations: "Vertical shell thickness is a geometric envelope; lathing, material suitability and structural joints require separate checks."
	};
}
function roofPlaneHeight(face, x, z) {
	const [a, b, c] = face.map((p) => new THREE.Vector3(...p));
	const n = b.sub(a).cross(c.sub(a));
	if (Math.abs(n.y) < 1e-8) throw new Error("Vertical roof plane");
	return a.y - (n.x * (x - a.x) + n.z * (z - a.z)) / n.y;
}
function orielRequiredRise(footprint, degrees) {
	if (!Number.isFinite(degrees) || degrees <= 0 || degrees >= 80) throw new Error("Invalid roof design pitch");
	const unit = planOrielRoof({
		...footprint,
		eaveY: 0,
		rise: 1
	});
	const target = Math.tan(degrees * Math.PI / 180);
	return Math.max(...unit.faces.map((face) => {
		const [a, b, c] = face.map((p) => new THREE.Vector3(...p)), n = b.sub(a).cross(c.sub(a));
		return target * Math.abs(n.y) / Math.hypot(n.x, n.z);
	}));
}
function orielLayerOffsets(plan, battenNormal = .03) {
	if (!Number.isFinite(battenNormal) || battenNormal <= 0) throw new Error("Invalid batten thickness");
	return plan.faces.map((face) => {
		const [a, b, c] = face.map((p) => new THREE.Vector3(...p)), n = b.sub(a).cross(c.sub(a)).normalize();
		if (Math.abs(n.y) < 1e-8) throw new Error("Vertical roof layer");
		return plan.thickness + battenNormal / Math.abs(n.y);
	});
}
function planOrielWallRafter(plan, index, { wallEdge, wallTop, supportZ }) {
	const face = plan.faces[index + 1], hip = plan.hips[index], a = hip[0], b = hip[1];
	const dx = b[0] - a[0], dz = b[2] - a[2], len = Math.hypot(dx, dz);
	let nx = -dz / len, nz = dx / len;
	if ((face[0][0] - a[0]) * nx + (face[0][2] - a[2]) * nz < 0) {
		nx = -nx;
		nz = -nz;
	}
	const outer = index === 0 ? plan.P0 : plan.P3;
	if ((outer[0] - a[0]) * nx + (outer[1] - a[2]) * nz < 0) {
		nx = -nx;
		nz = -nz;
	}
	let polygon = face.map((p) => [...p]);
	const clip = (distance) => {
		const out = [];
		for (let i = 0; i < polygon.length; i++) {
			const p = polygon[i], q = polygon[(i + 1) % polygon.length], dp = distance(p), dq = distance(q);
			if (dp >= -1e-9) out.push(p);
			if (dp >= 0 !== dq >= 0) {
				const s = dp / (dp - dq);
				out.push(p.map((v, j) => v + s * (q[j] - v)));
			}
		}
		polygon = out;
	};
	clip((p) => p[2] - (supportZ - .09));
	clip((p) => supportZ + .04 - p[2]);
	clip((p) => (p[0] - a[0]) * nx + (p[2] - a[2]) * nz - .05);
	if (polygon.length < 3) return { issue: "Kein Platz für den wandseitigen Endsparren." };
	const s = (supportZ - wallEdge[0][1]) / (wallEdge[1][1] - wallEdge[0][1]);
	const footX = wallEdge[0][0] + s * (wallEdge[1][0] - wallEdge[0][0]);
	const offset = plan.layerOffsets[index + 1], depth = roofPlaneHeight(face, footX, supportZ) - offset - wallTop;
	if (depth < .08) return { issue: "Endsparrenquerschnitt am Wandauflager zu klein." };
	const headX = (a[0] * nx + a[2] * nz + .05 - supportZ * nz) / nx;
	const memberTop = roofPlaneHeight(face, headX, supportZ) - offset;
	const hipBottom = roofPlaneHeight(plan.faces[0], headX, supportZ) - plan.layerOffsets[0] - .2;
	const contactLow = Math.max(memberTop - depth, hipBottom);
	const contactHigh = Math.min(memberTop, roofPlaneHeight(plan.faces[0], headX, supportZ) - plan.layerOffsets[0]);
	if (contactHigh - contactLow < .02) return { issue: "Schifterkopf hat keine ausreichende gemeinsame Gratkontaktfläche." };
	return {
		faces: [polygon.map((p) => [
			p[0],
			p[1] - offset,
			p[2]
		])],
		thickness: depth,
		foot: [
			footX,
			wallTop,
			supportZ
		],
		head: [
			headX,
			(contactLow + contactHigh) / 2,
			supportZ
		],
		headNormal: [
			nx,
			0,
			nz
		],
		headContactHeight: contactHigh - contactLow,
		hipIndex: index
	};
}
function orielBattenGeometries(plan, { spacing = .15, width = .05, thickness = .03, fullDeck = false, eaveInset = 0, terminalHipSeat } = {}) {
	if (![
		spacing,
		width,
		thickness,
		eaveInset
	].every(Number.isFinite) || spacing < width || width <= 0 || thickness <= 0 || eaveInset < 0) throw new Error("Invalid batten layout");
	const automaticTerminalSeat = terminalHipSeat === void 0 && !fullDeck && spacing <= .2 + 1e-8;
	const result = [];
	for (let fi = 0; fi < plan.faces.length; fi++) {
		const face = plan.faces[fi], v = face.map((p) => new THREE.Vector3(...p));
		const n = v[1].clone().sub(v[0]).cross(v[2].clone().sub(v[0])).normalize();
		if (n.y < 0) n.negate();
		const up = new THREE.Vector3(0, 1, 0).addScaledVector(n, -n.y).normalize();
		const level = n.dot(v[0]) - plan.thickness * n.y;
		const heights = v.map((p) => up.dot(p.clone().add(new THREE.Vector3(0, -plan.thickness, 0))));
		const lo = Math.min(...heights), hi = Math.max(...heights);
		const sign = Math.sign(THREE.ShapeUtils.area(face.map((p) => new THREE.Vector2(p[0], p[2]))));
		const boundary = face.map((a, i) => {
			const b = face[(i + 1) % face.length], normal = new THREE.Vector3(sign * (b[2] - a[2]), 0, -sign * (b[0] - a[0])).normalize();
			return {
				n: normal,
				d: normal.dot(new THREE.Vector3(...a))
			};
		});
		const first = lo + eaveInset / n.y + width / 2, last = hi - Math.max(width / 2, spacing / 2);
		const rows = last < first ? 0 : Math.max(1, Math.ceil((last - first) / spacing) + 1);
		const centers = fullDeck ? [(lo + hi) / 2] : Array.from({ length: rows }, (_, i) => rows === 1 ? first : first + (last - first) * i / (rows - 1));
		const originalCenters = [...centers];
		let seatStart = -1, seatPitch = 0, seatRows = 0;
		if ((terminalHipSeat || automaticTerminalSeat) && !fullDeck && fi > 0) {
			const requested = automaticTerminalSeat ? Math.min(3, centers.length - 1) : terminalHipSeat === true ? 3 : terminalHipSeat.rows ?? 3;
			if (!Number.isInteger(requested) || requested < 1) {
				if (!automaticTerminalSeat) throw new Error("Invalid terminal hip-seat row count");
			} else if (centers.length < requested + 1) {
				if (!automaticTerminalSeat) throw new Error("Too few batten courses for a terminal hip seat");
			} else {
				const start = centers.length - requested - 1, anchor = centers[start], pitch = (hi - spacing - width / 2 - anchor) / requested;
				if (!(Number.isFinite(pitch) && pitch >= width - 1e-8 && pitch <= spacing + 1e-8)) {
					if (!automaticTerminalSeat) throw new Error("Terminal hip seat cannot preserve batten width and covering gauge");
				} else {
					seatRows = requested;
					seatStart = start;
					seatPitch = pitch;
					for (let i = 1; i <= seatRows; i++) centers[seatStart + i] = anchor + seatPitch * i;
				}
			}
		}
		for (let rowIndex = 0; rowIndex < centers.length; rowIndex++) {
			const center = centers[rowIndex];
			const planes = [
				...boundary,
				{
					n,
					d: level
				},
				{
					n: n.clone().negate(),
					d: -level + thickness
				}
			];
			if (!fullDeck) planes.push({
				n: up,
				d: center + width / 2
			}, {
				n: up.clone().negate(),
				d: -center + width / 2
			});
			const points = [];
			for (let i = 0; i < planes.length; i++) for (let j = i + 1; j < planes.length; j++) for (let k = j + 1; k < planes.length; k++) {
				const a = planes[i], b = planes[j], c = planes[k], bc = b.n.clone().cross(c.n), det = a.n.dot(bc);
				if (Math.abs(det) < 1e-9) continue;
				const p = bc.multiplyScalar(a.d).add(c.n.clone().cross(a.n).multiplyScalar(b.d)).add(a.n.clone().cross(b.n).multiplyScalar(c.d)).divideScalar(det);
				if (planes.every((q) => q.n.dot(p) <= q.d + 1e-7) && !points.some((q) => q.distanceTo(p) < 1e-7)) points.push(p);
			}
			if (points.length < 4) continue;
			const geometry = new ConvexGeometry(points), p = geometry.attributes.position, uv = [];
			const along = n.clone().cross(up);
			for (let i = 0; i < p.count; i++) {
				const q = new THREE.Vector3().fromBufferAttribute(p, i);
				uv.push(along.dot(q), up.dot(q));
			}
			geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
			const endSeatMachining = rowIndex > seatStart && seatStart >= 0 ? {
				schema: "oriel-batten-hip-end-seat-v1",
				faceIndex: fi,
				rowIndex: rowIndex - seatStart,
				rowCount: seatRows,
				sourceCenter: originalCenters[rowIndex],
				targetCenter: center,
				centerShift: center - originalCenters[rowIndex],
				stockWidth: width,
				stockThickness: thickness,
				coursePitch: seatPitch,
				ridgeClearance: hi - (center + width / 2),
				planSignature: orielBattenPlanSignature(plan),
				method: "redistributed terminal courses; clipped to the existing roof-face boundary"
			} : null;
			result.push({
				geometry,
				faceIndex: fi,
				normal: n.toArray(),
				topPlane: level,
				thickness,
				center,
				endSeatMachining
			});
		}
	}
	return result;
}
function orielHipGeometry(plan, index, { width = .1, depth = .2, clearance = .07 } = {}) {
	const [a, b] = plan.hips[index], faces = [plan.faces[0], plan.faces[index + 1]];
	const offsets = Array.isArray(clearance) ? [clearance[0], clearance[index + 1]] : [clearance, clearance];
	const dx = b[0] - a[0], dz = b[2] - a[2], length = Math.hypot(dx, dz), nx = -dz / length, nz = dx / length;
	const top = (x, z) => Math.min(...faces.map((f, i) => roofPlaneHeight(f, x, z) - offsets[i]));
	const points = [];
	for (const end of [a, b]) {
		const bottom = roofPlaneHeight(faces[0], end[0], end[2]) - offsets[0] - depth;
		const heights = faces.map((f, i) => roofPlaneHeight(f, end[0], end[2]) - offsets[i]);
		const slopes = faces.map((f, i) => roofPlaneHeight(f, end[0] + nx, end[2] + nz) - offsets[i] - heights[i]);
		const crossing = (heights[1] - heights[0]) / (slopes[0] - slopes[1]);
		const samples = [-width / 2, width / 2];
		if (Number.isFinite(crossing) && crossing > -width / 2 + 1e-8 && crossing < width / 2 - 1e-8) samples.push(crossing);
		for (const across of samples) {
			const x = end[0] + nx * across, z = end[2] + nz * across, y = top(x, z);
			if (y < bottom + .025) throw new Error("Hip backing leaves insufficient section");
			points.push(new THREE.Vector3(x, y, z));
			if (Math.abs(across) === width / 2) points.push(new THREE.Vector3(x, bottom, z));
		}
	}
	const g = new ConvexGeometry(points), p = g.attributes.position, uv = [];
	for (let i = 0; i < p.count; i++) uv.push(((p.getX(i) - a[0]) * dx + (p.getZ(i) - a[2]) * dz) / length, p.getY(i));
	g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
	return g;
}
function orielRoofGeometry(plan) {
	const key = (p) => `${p[0].toFixed(8)},${p[2].toFixed(8)}`;
	const edges = /* @__PURE__ */ new Map();
	for (const face of plan.faces) for (let i = 0; i < face.length; i++) {
		const a = face[i], b = face[(i + 1) % face.length], id = [key(a), key(b)].sort().join("|");
		edges.set(id, {
			a,
			b,
			count: (edges.get(id)?.count || 0) + 1
		});
	}
	const internal = [...edges.values()].filter((e) => e.count === 2);
	const onEdge = (p, { a, b }) => Math.abs((p.x - a[0]) * (b[2] - a[2]) - (p.z - a[2]) * (b[0] - a[0])) < 1e-7;
	const pieces = plan.faces.map((face) => {
		const [a, b, c] = face.map((p) => new THREE.Vector3(...p));
		const normal = b.clone().sub(a).cross(c.clone().sub(a));
		if (Math.abs(normal.y) < 1e-8) throw new Error("Degenerate oriel roof face");
		const shape = new THREE.Shape(face.map((p) => new THREE.Vector2(p[0], p[2])));
		const g = new THREE.ExtrudeGeometry(shape, {
			depth: plan.thickness,
			bevelEnabled: false
		});
		g.rotateX(Math.PI / 2);
		const pos = g.attributes.position, indices = [];
		for (let i = 0; i < pos.count; i++) {
			const x = pos.getX(i), z = pos.getZ(i), offset = pos.getY(i);
			const anchor = face.find((p) => Math.hypot(p[0] - x, p[2] - z) < 1e-5);
			if (!anchor) throw new Error("Unexpected oriel roof extrusion vertex");
			pos.setXYZ(i, anchor[0], anchor[1] + (offset < -.001 ? -plan.thickness : 0), anchor[2]);
		}
		for (let i = 0; i < pos.count; i += 3) {
			const triangle = [
				0,
				1,
				2
			].map((j) => new THREE.Vector3().fromBufferAttribute(pos, i + j));
			if (internal.some((edge) => triangle.every((p) => onEdge(p, edge)))) continue;
			indices.push(i, i + 1, i + 2);
		}
		g.setIndex(indices);
		const used = g.toNonIndexed();
		g.dispose();
		used.clearGroups();
		computeExactFloat32FlatNormals(used);
		if (normal.y < 0) normal.negate();
		normal.normalize();
		const u = new THREE.Vector3(0, 1, 0).clone().cross(normal);
		if (u.lengthSq() > 1e-14) {
			u.normalize();
			const incline = normal.clone().cross(u);
			const origin = face.reduce((p, q) => p[1] <= q[1] ? p : q);
			const base = new THREE.Vector3(...origin);
			const p = new THREE.Vector3(), { position, uv, normal: n } = used.attributes;
			for (let i = 0; i < position.count; i++) {
				if (Math.abs(n.getY(i)) < 1e-5) continue;
				p.fromBufferAttribute(position, i).sub(base);
				uv.setXY(i, p.dot(u), p.dot(incline));
			}
		}
		return used;
	});
	const result = mergeGeometries(pieces, false);
	pieces.forEach((g) => g.dispose());
	return result;
}

//#endregion
export { orielBattenGeometries, orielHipGeometry, orielLayerOffsets, orielRequiredRise, orielRoofGeometry, planOrielRoof, planOrielWallRafter, roofPlaneHeight };