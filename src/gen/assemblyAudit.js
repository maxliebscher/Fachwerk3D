import { intersectConvex } from "./perimeterFill.js";
import { verifiedMachinedStock } from "./verifiedMachining.js";
import { actualHorizontalPrism } from "./orielJoistAudit.js";
import { Box3, Vector3 } from "three";

//#region ../src/gen/assemblyAudit.js
function prismTranslationInterval(fixed, moving, delta, tolerance = 1e-7) {
	if (delta?.length !== 3 || !delta.every(Number.isFinite)) throw new Error("Invalid 3D translation");
	const axes = [[
		0,
		1,
		0
	]];
	for (const p of [fixed.outline, moving.outline]) for (let i = 0; i < p.length; i++) {
		const a = p[i], b = p[(i + 1) % p.length], dx = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dx, dz);
		if (length > 1e-12) axes.push([
			-dz / length,
			0,
			dx / length
		]);
	}
	let enter = 0, leave = 1;
	const range = (p, n) => n[1] ? [p.bottom, p.top] : [Math.min(...p.outline.map((v) => v[0] * n[0] + v[1] * n[2])), Math.max(...p.outline.map((v) => v[0] * n[0] + v[1] * n[2]))];
	for (const n of axes) {
		const [a, b] = range(fixed, n), [c, d] = range(moving, n), speed = n.reduce((s, v, i) => s + v * delta[i], 0);
		if (Math.abs(speed) < 1e-12) {
			if (Math.min(b, d) - Math.max(a, c) <= tolerance) return null;
			continue;
		}
		const t0 = (a + tolerance - d) / speed, t1 = (b - tolerance - c) / speed;
		enter = Math.max(enter, Math.min(t0, t1));
		leave = Math.min(leave, Math.max(t0, t1));
		if (leave <= enter) return null;
	}
	return {
		enter,
		leave
	};
}
function stockPathCollisions(obstacles, moving, waypoints) {
	if (waypoints.length < 2 || waypoints.some((p) => p.length !== 3 || !p.every(Number.isFinite)) || waypoints[0].some((v) => v !== 0)) throw new Error("Invalid assembly path");
	const findings = [];
	for (let i = 1; i < waypoints.length; i++) {
		const from = waypoints[i - 1], delta = waypoints[i].map((v, k) => v - from[k]);
		const cells = moving.map((p) => ({
			...p,
			outline: p.outline.map((v) => [v[0] + from[0], v[1] + from[2]]),
			bottom: p.bottom + from[1],
			top: p.top + from[1]
		}));
		for (const obstacle of obstacles) {
			let contact = null;
			for (const a of obstacle.cells) {
				for (const b of cells) {
					contact = prismTranslationInterval(a, b, delta);
					if (contact) break;
				}
				if (contact) break;
			}
			if (contact) findings.push({
				segment: i - 1,
				obstacle: obstacle.id,
				...contact
			});
		}
	}
	return {
		segments: waypoints.length - 1,
		findings
	};
}
const area = (p) => Math.abs(p.reduce((s, a, i) => {
	const b = p[(i + 1) % p.length];
	return s + a[0] * b[1] - a[1] * b[0];
}, 0)) / 2;
function boundsHull2d(points) {
	if (!points.length) return [];
	const xs = points.map((p) => p[0]), zs = points.map((p) => p[1]), minX = Math.min(...xs), maxX = Math.max(...xs), minZ = Math.min(...zs), maxZ = Math.max(...zs);
	if (!(maxX > minX && maxZ > minZ)) return [];
	return [
		[minX, minZ],
		[maxX, minZ],
		[maxX, maxZ],
		[minX, maxZ]
	];
}
function conservativeConvexHull2d(points) {
	const sorted = [...new Map(points.map((p) => [String(p[0]) + "," + String(p[1]), p])).values()].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
	if (sorted.some((p) => p.length !== 2 || !p.every(Number.isFinite))) throw new Error("Assembly hull needs finite 2D vertices");
	const view = /* @__PURE__ */ new DataView(/* @__PURE__ */ new ArrayBuffer(8)), exactPoints = /* @__PURE__ */ new Map(), double = (value) => {
		view.setFloat64(0, value, false);
		const bits = view.getBigUint64(0, false), exponent = Number(bits >> 52n & 2047n), fraction = bits & (1n << 52n) - 1n;
		return {
			n: (bits >> 63n ? -1n : 1n) * (exponent ? 1n << 52n | fraction : fraction),
			power: exponent ? exponent - 1075 : -1074
		};
	};
	const exact = (point) => {
		if (!exactPoints.has(point)) exactPoints.set(point, point.map(double));
		return exactPoints.get(point);
	}, subtract = (a, b) => {
		const power = Math.min(a.power, b.power);
		return {
			n: (a.n << BigInt(a.power - power)) - (b.n << BigInt(b.power - power)),
			power
		};
	}, multiply = (a, b) => ({
		n: a.n * b.n,
		power: a.power + b.power
	});
	const orientation = (a, b, c) => {
		const A = exact(a), B = exact(b), C = exact(c);
		return subtract(multiply(subtract(B[0], A[0]), subtract(C[1], A[1])), multiply(subtract(B[1], A[1]), subtract(C[0], A[0]))).n;
	};
	const half = (list) => {
		const out = [];
		for (const p of list) {
			while (out.length > 1 && orientation(out.at(-2), out.at(-1), p) <= 0n) out.pop();
			out.push(p);
		}
		return out;
	};
	const lower = half(sorted), upper = half([...sorted].reverse()), outline = [...lower.slice(0, -1), ...upper.slice(0, -1)];
	if (outline.length < 3) return boundsHull2d(sorted);
	for (const p of sorted) for (let i = 0; i < outline.length; i++) if (orientation(outline[i], outline[(i + 1) % outline.length], p) < 0n) return boundsHull2d(sorted);
	return outline;
}
function hull(points) {
	return conservativeConvexHull2d(points);
}
function auditAssembly(members, { fixed = [] } = {}) {
	const findings = [], dependencies = [], envelopes = /* @__PURE__ */ new Map();
	if (new Set([...members, ...fixed].map((m) => m.id)).size !== members.length + fixed.length) throw new Error("Duplicate assembly member ID");
	for (const m of members) {
		m.mesh.updateWorldMatrix(true, false);
		const cells = stockCells(m.mesh);
		if (!cells || m.withdrawal?.length !== 2 || !m.withdrawal.every(Number.isFinite) || Math.hypot(...m.withdrawal) < 1e-5) {
			findings.push({
				kind: "assembly-uncheckable",
				id: m.id
			});
			continue;
		}
		envelopes.set(m.id, cells.map((prism) => ({
			...prism,
			swept: hull([...prism.outline, ...prism.outline.map((p) => p.map((v, i) => v + m.withdrawal[i]))])
		})));
	}
	let checkedFixed = 0;
	for (const obstacle of fixed) {
		obstacle.mesh.updateWorldMatrix(true, false);
		const p = stockCells(obstacle.mesh);
		if (!p) {
			findings.push({
				kind: "assembly-fixed-uncheckable",
				id: obstacle.id
			});
			continue;
		}
		checkedFixed++;
		for (const m of members) {
			const moving = envelopes.get(m.id);
			if (!moving) continue;
			const finalArea = overlap(moving, p, false);
			const sweptArea = overlap(moving, p, true);
			if (sweptArea > 1e-7) findings.push({
				kind: finalArea > 1e-7 ? "assembly-fixed-final-overlap" : "assembly-fixed-path-blocked",
				id: m.id,
				obstacle: obstacle.id,
				finalArea,
				sweptArea
			});
		}
	}
	for (const a of members) for (const b of members) {
		if (a === b) continue;
		const pa = envelopes.get(a.id), pb = envelopes.get(b.id);
		if (!pa || !pb) continue;
		const finalArea = overlap(pa, pb, false);
		if (finalArea > 1e-7) {
			findings.push({
				kind: "assembly-final-overlap",
				a: a.id,
				b: b.id,
				area: finalArea
			});
			continue;
		}
		const sweptArea = overlap(pa, pb, true);
		if (sweptArea > 1e-7) dependencies.push({
			before: a.id,
			after: b.id,
			sweptArea
		});
	}
	const remaining = new Set(members.map((m) => m.id)), order = [];
	while (remaining.size) {
		const ready = [...remaining].filter((id) => !dependencies.some((d) => d.after === id && remaining.has(d.before)));
		if (!ready.length) {
			findings.push({
				kind: "assembly-order-cycle",
				members: [...remaining]
			});
			break;
		}
		for (const id of ready) {
			order.push(id);
			remaining.delete(id);
		}
	}
	return {
		checked: envelopes.size,
		checkedFixed,
		dependencies,
		order: findings.length ? null : order,
		findings,
		limitations: "Convex horizontal stock, continuous stated withdrawal paths and listed members only; no whole-building assembly or joint-strength approval."
	};
}
function stockCells(mesh) {
	if (mesh.userData.machiningPlan) return verifiedMachinedStock(mesh).cells || null;
	const p = actualHorizontalPrism(mesh);
	return p ? [p] : null;
}
function overlap(a, b, swept) {
	let total = 0;
	for (const x of a) for (const y of b) if (Math.min(x.top, y.top) - Math.max(x.bottom, y.bottom) > 1e-6) total += area(intersectConvex(swept ? x.swept : x.outline, y.outline));
	return total;
}
function exactAssemblyRational(n, d = 1n) {
	if (d === 0n) throw new Error("Exact assembly sweep denominator is zero");
	if (n === 0n) return {
		n: 0n,
		d: 1n
	};
	if (d < 0n) {
		n = -n;
		d = -d;
	}
	let a = n < 0n ? -n : n, b = d;
	while (b) [a, b] = [b, a % b];
	return {
		n: n / a,
		d: d / a
	};
}
function exactAssemblyIntegerGcd(a, b) {
	a = a < 0n ? -a : a;
	b = b < 0n ? -b : b;
	while (b) [a, b] = [b, a % b];
	return a;
}
function exactAssemblyPrimitiveAxis(axis) {
	let commonDenominator = 1n;
	for (const component of axis) {
		if (component.d <= 0n) throw new Error("Facet-slab axis denominator must be positive");
		const gcd = exactAssemblyIntegerGcd(commonDenominator, component.d);
		commonDenominator = commonDenominator / gcd * component.d;
	}
	let integers = axis.map((component) => component.n * (commonDenominator / component.d)), divisor = 0n;
	for (const value of integers) divisor = exactAssemblyIntegerGcd(divisor, value);
	if (divisor === 0n) throw new Error("Facet-slab axis cannot be the zero vector");
	integers = integers.map((value) => value / divisor);
	if (integers.find((value) => value !== 0n) < 0n) integers = integers.map((value) => -value);
	return {
		key: integers.join(","),
		vector: integers.map((n) => ({
			n,
			d: 1n
		}))
	};
}
const EXACT_ASSEMBLY_COORDINATE_AXES = [
	0,
	1,
	2
].map((coordinateIndex) => {
	return {
		...exactAssemblyPrimitiveAxis([
			0,
			1,
			2
		].map((axis) => exactAssemblyRational(axis === coordinateIndex ? 1n : 0n))),
		coordinateIndex
	};
});

//#endregion
export { auditAssembly, prismTranslationInterval, stockPathCollisions };