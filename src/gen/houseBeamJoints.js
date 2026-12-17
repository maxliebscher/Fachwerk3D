import { integerGcd } from "../core/integerGcd.js";
import { decomposeActualMeshConvexCells, exactConvexCellFacets, exactConvexCellFromFacets, exactConvexCellPlanes, partitionConvexCellsByPlaneTools } from "./machinedStock.js";
import { getCurrentMainTimberPrefixOwner } from "./construction.js";
import * as T from "three";

//#region ../src/gen/houseBeamJoints.js
function houseBraceExactTriangleCells(mesh) {
	mesh.updateWorldMatrix(true, false, true);
	return decomposeActualMeshConvexCells(mesh, { maximumCells: 2e4 });
}
const houseBraceEndQ = (n, d = 1n) => {
	if (d === 0n) throw Error("Zero end-cap rational denominator");
	if (d < 0n) {
		n = -n;
		d = -d;
	}
	const g = integerGcd(n, d);
	return {
		n: n / g,
		d: d / g
	};
};
const houseBraceEndQAdd = (a, b) => houseBraceEndQ(a.n * b.d + b.n * a.d, a.d * b.d);
const houseBraceEndQSub = (a, b) => houseBraceEndQ(a.n * b.d - b.n * a.d, a.d * b.d);
const houseBraceEndQMul = (a, b) => houseBraceEndQ(a.n * b.n, a.d * b.d);
const houseBraceEndQDiv = (a, b) => houseBraceEndQ(a.n * b.d, a.d * b.n);
const houseBraceEndQCompare = (a, b) => {
	const d = a.n * b.d - b.n * a.d;
	return d < 0n ? -1 : d > 0n ? 1 : 0;
};
const houseBraceEndQKey = (a) => a.n + "/" + a.d;
function houseBraceEndQFromKey(value) {
	if (typeof value !== "string" || !/^(-?(?:0|[1-9]\d*))\/([1-9]\d*)$/.test(value)) throw Error("Invalid exact end-cap coordinate");
	const [n, d] = value.split("/").map(BigInt), q = houseBraceEndQ(n, d);
	if (houseBraceEndQKey(q) !== value) throw Error("Noncanonical exact end-cap coordinate");
	return q;
}
function houseBraceEndQFromNumber(value) {
	if (!Number.isFinite(value)) throw Error("Nonfinite end-cap datum");
	const view = /* @__PURE__ */ new DataView(/* @__PURE__ */ new ArrayBuffer(8));
	view.setFloat64(0, value, false);
	const bits = view.getBigUint64(0, false), exponent = Number(bits >> 52n & 2047n), fraction = bits & 4503599627370495n, mantissa = exponent ? 1n << 52n | fraction : fraction, power = exponent ? exponent - 1075 : -1074, signed = bits >> 63n ? -mantissa : mantissa;
	return power >= 0 ? houseBraceEndQ(signed << BigInt(power)) : houseBraceEndQ(signed, 1n << BigInt(-power));
}
function houseBraceEndQToNumber(value) {
	if (value.n === 0n) return 0;
	const sign = value.n < 0n ? -1 : 1, n = value.n < 0n ? -value.n : value.n, nbits = n.toString(2).length, dbits = value.d.toString(2).length, ns = Math.max(0, nbits - 52), ds = Math.max(0, dbits - 52);
	return sign * Number(n >> BigInt(ns)) / Number(value.d >> BigInt(ds)) * 2 ** (ns - ds);
}
function houseBraceRestSignedArea(poly, axes) {
	let twice = houseBraceEndQ(0n);
	for (let i = 0; i < poly.length; i++) {
		const a = poly[i], b = poly[(i + 1) % poly.length];
		twice = houseBraceEndQAdd(twice, houseBraceEndQSub(houseBraceEndQMul(a[axes[0]], b[axes[1]]), houseBraceEndQMul(b[axes[0]], a[axes[1]])));
	}
	return houseBraceEndQ(twice.n, twice.d * 2n);
}
function houseBraceRestCross2(a, b, c, axes) {
	return houseBraceEndQSub(houseBraceEndQMul(houseBraceEndQSub(b[axes[0]], a[axes[0]]), houseBraceEndQSub(c[axes[1]], a[axes[1]])), houseBraceEndQMul(houseBraceEndQSub(b[axes[1]], a[axes[1]]), houseBraceEndQSub(c[axes[0]], a[axes[0]])));
}
function houseBraceRestCleanPolygon(poly, axes) {
	const out = [], key = (point) => point.map(houseBraceEndQKey).join(",");
	for (const point of poly) if (!out.length || key(out.at(-1)) !== key(point)) out.push(point);
	if (out.length > 1 && key(out[0]) === key(out.at(-1))) out.pop();
	for (let changed = true; changed && out.length >= 3;) {
		changed = false;
		for (let i = 0; i < out.length; i++) if (houseBraceRestCross2(out[(i + out.length - 1) % out.length], out[i], out[(i + 1) % out.length], axes).n === 0n) {
			out.splice(i, 1);
			changed = true;
			break;
		}
	}
	return out;
}
function houseBraceRestIntersectPolygons(subject, clip, axes) {
	let out = subject;
	for (let edge = 0; edge < clip.length && out.length; edge++) {
		const p = clip[edge], q = clip[(edge + 1) % clip.length], input = out;
		out = [];
		for (let i = 0; i < input.length; i++) {
			const a = input[(i + input.length - 1) % input.length], b = input[i], da = houseBraceRestCross2(p, q, a, axes), db = houseBraceRestCross2(p, q, b, axes);
			if (da.n >= 0n !== db.n >= 0n) {
				const t = houseBraceEndQDiv(da, houseBraceEndQSub(da, db));
				out.push(a.map((v, k) => houseBraceEndQAdd(v, houseBraceEndQMul(t, houseBraceEndQSub(b[k], v)))));
			}
			if (db.n >= 0n) out.push(b);
		}
	}
	return houseBraceRestCleanPolygon(out, axes);
}
function houseBraceRestConvexHull(points, axes) {
	const key = (p) => p.map(houseBraceEndQKey).join(","), sorted = [...new Map(points.map((p) => [key(p), p])).values()].sort((a, b) => houseBraceEndQCompare(a[axes[0]], b[axes[0]]) || houseBraceEndQCompare(a[axes[1]], b[axes[1]])), half = (rows) => {
		const out = [];
		for (const p of rows) {
			while (out.length >= 2 && houseBraceRestCross2(out.at(-2), out.at(-1), p, axes).n <= 0n) out.pop();
			out.push(p);
		}
		return out;
	};
	return [...half(sorted).slice(0, -1), ...half([...sorted].reverse()).slice(0, -1)];
}
function houseBraceRestUnionBoundary(polys, axes) {
	const key = (p) => p.map(houseBraceEndQKey).join(","), points = [...new Map(polys.flat().map((p) => [key(p), p])).values()], segments = /* @__PURE__ */ new Map();
	for (const poly of polys) for (let i = 0; i < poly.length; i++) {
		const a = poly[i], b = poly[(i + 1) % poly.length], axis = axes.find((k) => houseBraceEndQCompare(a[k], b[k]) !== 0), direction = houseBraceEndQCompare(b[axis], a[axis]), within = (p) => axes.every((k) => houseBraceEndQCompare(p[k], a[k]) >= 0 && houseBraceEndQCompare(p[k], b[k]) <= 0 || houseBraceEndQCompare(p[k], b[k]) >= 0 && houseBraceEndQCompare(p[k], a[k]) <= 0), split = points.filter((p) => houseBraceRestCross2(a, b, p, axes).n === 0n && within(p)).sort((p, q) => direction * houseBraceEndQCompare(p[axis], q[axis]));
		for (let j = 1; j < split.length; j++) {
			const first = split[j - 1], second = split[j], ak = key(first), bk = key(second);
			if (ak === bk) continue;
			const edgeKey = ak < bk ? ak + "|" + bk : bk + "|" + ak, row = segments.get(edgeKey) ?? {
				first,
				second,
				uses: 0,
				direction: 0
			};
			row.uses++;
			row.direction += ak < bk ? 1 : -1;
			segments.set(edgeKey, row);
		}
	}
	if ([...segments.values()].some((row) => row.uses > 2 || row.uses === 2 && row.direction !== 0)) throw Error("The complete actual contact union has an invalid oriented boundary");
	const boundary = [...segments.values()].filter((row) => row.uses === 1);
	if (!boundary.length) throw Error("The complete actual contact union has no finite exterior boundary");
	return boundary;
}
function houseBraceRestPrismCell(poly, axis, depth, sign) {
	const far = poly.map((point) => point.map((v, k) => k === axis ? houseBraceEndQAdd(v, houseBraceEndQMul(depth, houseBraceEndQ(BigInt(sign)))) : v)), faces = [poly, far];
	for (let i = 0; i < poly.length; i++) faces.push([
		poly[i],
		poly[(i + 1) % poly.length],
		far[(i + 1) % poly.length],
		far[i]
	]);
	const points = [...poly, ...far], center = [
		0,
		1,
		2
	].map((k) => houseBraceEndQDiv(points.reduce((s, p) => houseBraceEndQAdd(s, p[k]), houseBraceEndQ(0n)), houseBraceEndQ(BigInt(points.length))));
	return exactConvexCellFromFacets(faces.map((face) => {
		const towardCenter = houseBraceEndQDotVector(houseBraceEndQCrossVector(face[1].map((v, k) => houseBraceEndQSub(v, face[0][k])), face[2].map((v, k) => houseBraceEndQSub(v, face[0][k]))), center.map((v, k) => houseBraceEndQSub(v, face[0][k])));
		if (towardCenter.n === 0n) throw Error("Rest prism has a degenerate boundary");
		return (towardCenter.n > 0n ? [...face].reverse() : face).map((point) => point.map(houseBraceEndQKey));
	}));
}
function houseBraceRestCoverage(prisms, cells, expectedVolume, label) {
	if (!Array.isArray(cells) || !cells.length) throw Error("Complete rest prism has no " + label + " cells");
	const tools = cells.map((cell, i) => ({
		id: label + "-" + i,
		planes: exactConvexCellPlanes(cell)
	})), cut = partitionConvexCellsByPlaneTools(prisms, tools, {
		exactPlanar: true,
		maximumCells: 1e5
	});
	if (!cut.exactConservation || cut.conservationErrorM3 !== 0 || cut.exactSourceM3 !== houseBraceEndQKey(expectedVolume)) throw Error("Complete rest-prism exact volume balance failed for " + label);
	return {
		complete: cut.exactRetainedM3 === "0/1",
		exactPrismM3: cut.exactSourceM3,
		exactCoveredM3: cut.exactRemovedM3,
		exactMissingM3: cut.exactRetainedM3,
		missingM3: houseBraceEndQToNumber(houseBraceEndQFromKey(cut.exactRetainedM3)),
		positiveMissingCellCount: cut.cells.length,
		exactVolumeConserved: true
	};
}
function auditHouseBraceRestPrismUnion({ sourceCells, retainedCells, actualCells, contactPolygonsExact, normalAxis, retainedSideSign, minimumRestM, certifiedMaterialBoundM3Exact = "0/1", boundaryFormatBoundM3Exact = "0/1", contactFootprintInsetM = 0, contactNormalInsetM = 0, contactNormalPlaneM = null } = {}) {
	if (!Number.isInteger(normalAxis) || normalAxis < 0 || normalAxis > 2 || ![-1, 1].includes(retainedSideSign) || !Number.isFinite(minimumRestM) || minimumRestM <= 0 || !Array.isArray(contactPolygonsExact) || !contactPolygonsExact.length) throw Error("Invalid complete half-lap rest-prism inputs");
	if (!Number.isFinite(contactFootprintInsetM) || contactFootprintInsetM < 0 || contactFootprintInsetM > 1e-6) throw Error("Physical rest footprint inset must stay inside the actual one-micrometre format contract");
	if (!Number.isFinite(contactNormalInsetM) || contactNormalInsetM < 0 || contactNormalInsetM > contactFootprintInsetM || contactNormalInsetM > 0 && !Number.isFinite(contactNormalPlaneM)) throw Error("Physical normal inset needs the same bounded contact format and its planned split plane");
	const bound = houseBraceEndQFromKey(certifiedMaterialBoundM3Exact), formatBound = houseBraceEndQFromKey(boundaryFormatBoundM3Exact), combinedBound = houseBraceEndQAdd(bound, formatBound), gate = houseBraceEndQFromNumber(1e-9);
	if (bound.n < 0n || formatBound.n < 0n || houseBraceEndQCompare(combinedBound, gate) > 0) throw Error("Complete rest-prism material/format bound exceeds the unchanged 1e-9 m3 gate");
	const axes = [
		0,
		1,
		2
	].filter((k) => k !== normalAxis), depth = houseBraceEndQFromNumber(minimumRestM), polys = contactPolygonsExact.map((face) => {
		if (!Array.isArray(face) || face.length < 3 || face.some((p) => !Array.isArray(p) || p.length !== 3)) throw Error("Incomplete exact half-lap contact polygon");
		const poly = houseBraceRestCleanPolygon(face.map((p) => p.map(houseBraceEndQFromKey)), axes), area = houseBraceRestSignedArea(poly, axes);
		if (poly.length < 3 || area.n === 0n) throw Error("Half-lap contact polygon has no positive area");
		return area.n > 0n ? poly : poly.reverse();
	});
	let maximumNormalProjectionM = 0;
	if (contactNormalInsetM > 0) {
		const planned = houseBraceEndQFromNumber(contactNormalPlaneM), radius = houseBraceEndQFromNumber(contactNormalInsetM);
		for (const poly of polys) for (const p of poly) {
			const delta = houseBraceEndQSub(p[normalAxis], planned), distance = houseBraceEndQ(delta.n < 0n ? -delta.n : delta.n, delta.d);
			if (houseBraceEndQCompare(distance, radius) > 0) throw Error("Actual contact polygon exceeds its bound planned normal datum");
			maximumNormalProjectionM = Math.max(maximumNormalProjectionM, houseBraceEndQToNumber(distance));
			p[normalAxis] = planned;
		}
	}
	const coordinate = polys[0][0][normalAxis];
	if (polys.some((poly) => poly.some((p) => houseBraceEndQCompare(p[normalAxis], coordinate) !== 0))) throw Error("Half-lap contact polygons are not on one exact split plane");
	for (const poly of polys) for (let i = 0; i < poly.length; i++) if (houseBraceRestCross2(poly[i], poly[(i + 1) % poly.length], poly[(i + 2) % poly.length], axes).n <= 0n) throw Error("Half-lap contact polygon is not strictly convex");
	for (let i = 0; i < polys.length; i++) for (let j = i + 1; j < polys.length; j++) if (houseBraceRestSignedArea(houseBraceRestIntersectPolygons(polys[i], polys[j], axes), axes).n > 0n) throw Error("Half-lap contact polygon roster overlaps or is duplicated");
	const area = polys.reduce((sum, poly) => houseBraceEndQAdd(sum, houseBraceRestSignedArea(poly, axes)), houseBraceEndQ(0n)), volume = houseBraceEndQMul(area, depth), prisms = polys.map((poly) => houseBraceRestPrismCell(poly, normalAxis, depth, retainedSideSign)), source = houseBraceRestCoverage(prisms, sourceCells, volume, "original-source"), retained = houseBraceRestCoverage(prisms, retainedCells, volume, "retained-Q"), actual = retainedCells === actualCells ? retained : houseBraceRestCoverage(prisms, actualCells, volume, "actual-F32-F64-union"), sourceWithinFormatBound = houseBraceEndQCompare(houseBraceEndQFromKey(source.exactMissingM3), formatBound) <= 0, retainedWithinFormatBound = houseBraceEndQCompare(houseBraceEndQFromKey(retained.exactMissingM3), formatBound) <= 0, actualWithinBound = houseBraceEndQCompare(houseBraceEndQFromKey(actual.exactMissingM3), combinedBound) <= 0;
	if (contactFootprintInsetM > 0) {
		if (bound.n !== 0n || formatBound.n !== 0n) throw Error("Physical native rest cores do not consume a missing-material allowance");
		const sorted = [...new Map(polys.flat().map((point) => [point.map(houseBraceEndQKey).join(","), point])).values()].sort((a, b) => houseBraceEndQCompare(a[axes[0]], b[axes[0]]) || houseBraceEndQCompare(a[axes[1]], b[axes[1]])), half = (points) => {
			const hull = [];
			for (const p of points) {
				while (hull.length >= 2 && houseBraceRestCross2(hull.at(-2), hull.at(-1), p, axes).n <= 0n) hull.pop();
				hull.push(p);
			}
			return hull;
		}, lower = half(sorted), upper = half([...sorted].reverse()), hull = [...lower.slice(0, -1), ...upper.slice(0, -1)];
		if (hull.length < 3) throw Error("The physical native rest core has no finite complete contact union");
		if (houseBraceEndQCompare(houseBraceRestSignedArea(hull, axes), area) !== 0) {
			const boundary = houseBraceRestUnionBoundary(polys, axes), radius = houseBraceEndQFromNumber(contactFootprintInsetM), normalInset = houseBraceEndQMul(houseBraceEndQFromNumber(contactNormalInsetM), houseBraceEndQ(BigInt(retainedSideSign))), base = (poly) => poly.map((p) => p.map((v, k) => k === normalAxis ? houseBraceEndQAdd(v, normalInset) : v)), sourcePrisms = polys.map((poly) => houseBraceRestPrismCell(base(poly), normalAxis, depth, retainedSideSign)), boundaryTools = boundary.map(({ first, second }, index) => {
				const points = [];
				for (const p of [first, second]) for (const x of [-1, 1]) for (const y of [-1, 1]) points.push(p.map((v, k) => axes.includes(k) ? houseBraceEndQAdd(v, houseBraceEndQMul(radius, houseBraceEndQ(BigInt(k === axes[0] ? x : y)))) : v));
				const outline = houseBraceRestConvexHull(points, axes), cell = houseBraceRestPrismCell(base(outline), normalAxis, depth, retainedSideSign);
				return {
					id: "actual-contact-union-boundary-" + index,
					planes: exactConvexCellPlanes(cell)
				};
			}), partition = partitionConvexCellsByPlaneTools(sourcePrisms, boundaryTools, {
				exactPlanar: true,
				maximumCells: 1e5
			});
			if (!partition.exactConservation || partition.exactSourceM3 !== houseBraceEndQKey(volume) || !partition.cells.length || partition.exactRetainedM3 === "0/1") throw Error("The complete actual contact union has no positive physical core after its finite boundary inset");
			const coreVolume = houseBraceEndQFromKey(partition.exactRetainedM3), coreArea = houseBraceEndQDiv(coreVolume, depth), coreSource = houseBraceRestCoverage(partition.cells, sourceCells, coreVolume, "physical-core-original-source"), coreRetained = houseBraceRestCoverage(partition.cells, retainedCells, coreVolume, "physical-core-retained"), coreActual = retainedCells === actualCells ? coreRetained : houseBraceRestCoverage(partition.cells, actualCells, coreVolume, "physical-core-actual");
			return {
				schema: "complete-actual-interface-physical-rest-core-v1",
				passed: coreSource.complete && coreRetained.complete && coreActual.complete,
				minimumRestM,
				normalAxis,
				retainedSideSign,
				contactPatchCount: polys.length,
				exactContactAreaM2: houseBraceEndQKey(area),
				exactCoreAreaM2: houseBraceEndQKey(coreArea),
				exactRequiredPrismM3: houseBraceEndQKey(coreVolume),
				source: coreSource,
				retained: coreRetained,
				actual: coreActual,
				untrimmedFootprint: {
					source,
					retained,
					actual
				},
				outerBoundaryInset: {
					radiusM: contactFootprintInsetM,
					metric: "axis-aligned format-error square around each finite actual union-boundary segment",
					exteriorEdges: boundary.length,
					completeExactContactUnionPreserved: true,
					convexHullUsedAsCore: false,
					internalPatchBoundariesInset: false,
					allPositiveCoreCellsRetained: true,
					coreCellCount: partition.cells.length,
					exactBoundaryRemovalM3: partition.exactRemovedM3,
					exactBoundaryPartitionConserved: true,
					exactExteriorSegments: boundary.map((row) => [row.first, row.second].map((p) => p.map(houseBraceEndQKey)))
				},
				normalInset: {
					radiusM: contactNormalInsetM,
					plannedPlaneM: contactNormalPlaneM,
					maximumActualContactProjectionM: maximumNormalProjectionM,
					fullFortyMillimetresAfterInset: true,
					geometryChanged: false
				},
				missingMaterialAllowanceM3: 0,
				fullNormalDepthM: minimumRestM,
				probeMeshEncoded: false,
				sourceGeometryChanged: false,
				actualContactProofRequiredSeparately: true,
				wholeAssemblyApproved: false,
				capacityApproved: false
			};
		}
		const radius = houseBraceEndQFromNumber(contactFootprintInsetM), abs = (q) => houseBraceEndQ(q.n < 0n ? -q.n : q.n, q.d);
		let core = hull;
		for (let edge = 0; edge < hull.length && core.length; edge++) {
			const a = hull[edge], b = hull[(edge + 1) % hull.length], dx = houseBraceEndQSub(b[axes[0]], a[axes[0]]), dy = houseBraceEndQSub(b[axes[1]], a[axes[1]]), inset = houseBraceEndQMul(radius, houseBraceEndQAdd(abs(dx), abs(dy))), input = core;
			core = [];
			for (let i = 0; i < input.length; i++) {
				const p = input[(i + input.length - 1) % input.length], q = input[i], dp = houseBraceEndQSub(houseBraceRestCross2(a, b, p, axes), inset), dq = houseBraceEndQSub(houseBraceRestCross2(a, b, q, axes), inset);
				if (dp.n >= 0n !== dq.n >= 0n) {
					const t = houseBraceEndQDiv(dp, houseBraceEndQSub(dp, dq));
					core.push(p.map((v, k) => houseBraceEndQAdd(v, houseBraceEndQMul(t, houseBraceEndQSub(q[k], v)))));
				}
				if (dq.n >= 0n) core.push(q);
			}
			core = houseBraceRestCleanPolygon(core, axes);
		}
		const coreArea = houseBraceRestSignedArea(core, axes);
		if (core.length < 3 || coreArea.n <= 0n) throw Error("The actual contact union has no finite physical rest core after its format-bound outer-edge inset");
		const normalInset = houseBraceEndQMul(houseBraceEndQFromNumber(contactNormalInsetM), houseBraceEndQ(BigInt(retainedSideSign))), coreBase = core.map((p) => p.map((v, axis) => axis === normalAxis ? houseBraceEndQAdd(v, normalInset) : v)), coreVolume = houseBraceEndQMul(coreArea, depth), corePrisms = [houseBraceRestPrismCell(coreBase, normalAxis, depth, retainedSideSign)], coreSource = houseBraceRestCoverage(corePrisms, sourceCells, coreVolume, "physical-core-original-source"), coreRetained = houseBraceRestCoverage(corePrisms, retainedCells, coreVolume, "physical-core-retained"), coreActual = retainedCells === actualCells ? coreRetained : houseBraceRestCoverage(corePrisms, actualCells, coreVolume, "physical-core-actual");
		return {
			schema: "complete-actual-interface-physical-rest-core-v1",
			passed: coreSource.complete && coreRetained.complete && coreActual.complete,
			minimumRestM,
			normalAxis,
			retainedSideSign,
			contactPatchCount: polys.length,
			exactContactAreaM2: houseBraceEndQKey(area),
			exactCoreAreaM2: houseBraceEndQKey(coreArea),
			exactRequiredPrismM3: houseBraceEndQKey(coreVolume),
			source: coreSource,
			retained: coreRetained,
			actual: coreActual,
			untrimmedFootprint: {
				source,
				retained,
				actual
			},
			outerBoundaryInset: {
				radiusM: contactFootprintInsetM,
				metric: "axis-aligned format-error square; edge-distance inset is between radius and sqrt(2)*radius",
				exteriorEdges: hull.length,
				completeExactConvexUnionProved: true,
				internalPatchBoundariesInset: false,
				exactCorePolygon: core.map((point) => point.map(houseBraceEndQKey))
			},
			normalInset: {
				radiusM: contactNormalInsetM,
				plannedPlaneM: contactNormalPlaneM,
				maximumActualContactProjectionM: maximumNormalProjectionM,
				fullFortyMillimetresAfterInset: true,
				geometryChanged: false
			},
			missingMaterialAllowanceM3: 0,
			fullNormalDepthM: minimumRestM,
			probeMeshEncoded: false,
			sourceGeometryChanged: false,
			actualContactProofRequiredSeparately: true,
			wholeAssemblyApproved: false,
			capacityApproved: false
		};
	}
	return {
		schema: "complete-half-lap-rest-prism-union-v1",
		passed: sourceWithinFormatBound && retainedWithinFormatBound && actualWithinBound,
		minimumRestM,
		normalAxis,
		retainedSideSign,
		contactPatchCount: polys.length,
		exactContactAreaM2: houseBraceEndQKey(area),
		exactRequiredPrismM3: houseBraceEndQKey(volume),
		certifiedMaterialBoundM3Exact,
		boundaryFormatBoundM3Exact,
		combinedMaterialAndFormatBoundM3Exact: houseBraceEndQKey(combinedBound),
		materialGateM3: 1e-9,
		source,
		retained,
		actual,
		sourceMissingWithinBoundaryFormatBound: sourceWithinFormatBound,
		retainedMissingWithinBoundaryFormatBound: retainedWithinFormatBound,
		actualMissingWithinCertifiedBound: actualWithinBound,
		actualContactProofRequiredSeparately: true,
		wholeAssemblyApproved: false,
		capacityApproved: false
	};
}
function houseBraceEndQCrossVector(a, b) {
	return [
		houseBraceEndQSub(houseBraceEndQMul(a[1], b[2]), houseBraceEndQMul(a[2], b[1])),
		houseBraceEndQSub(houseBraceEndQMul(a[2], b[0]), houseBraceEndQMul(a[0], b[2])),
		houseBraceEndQSub(houseBraceEndQMul(a[0], b[1]), houseBraceEndQMul(a[1], b[0]))
	];
}
function houseBraceEndQDotVector(a, b) {
	return a.reduce((sum, value, axis) => houseBraceEndQAdd(sum, houseBraceEndQMul(value, b[axis])), houseBraceEndQ(0n));
}
const housePackage2GroundFloorExcludedRoles = [
	"inner",
	"oriel",
	"gableWall",
	"backGable",
	"roof",
	"dormer",
	"turret",
	"annexRoof"
];
const currentNormalMainWallExcludedOwnerRoles = [
	...housePackage2GroundFloorExcludedRoles,
	"annex",
	"annexOwner",
	"roofOwner",
	"turretAssembly",
	"roofAssembly"
];
function currentNormalMainWallRestBoundaryFormat(contactFaces, owner, peer, normalAxis, retainedSideSign, minimumRestM, { physicalCoreOnly = false, reportOversizedBound = false } = {}) {
	const halfUlp = (value) => {
		const magnitude = Math.abs(value);
		return magnitude === 0 ? 2 ** -150 : 2 ** Math.max(-150, Math.floor(Math.log2(magnitude)) - 24);
	};
	const prismBoundaryTriangles = (mesh) => {
		const prism = new T.Box3();
		for (const face of contactFaces) for (const point of face.exactWorldCoordinates) {
			const world = point.map((value) => houseBraceEndQToNumber(houseBraceEndQFromKey(value)));
			prism.expandByPoint(new T.Vector3(...world));
			const far = [...world];
			far[normalAxis] += retainedSideSign * minimumRestM;
			prism.expandByPoint(new T.Vector3(...far));
		}
		prism.expandByScalar(1e-6);
		mesh.updateWorldMatrix(true, false, true);
		const p = mesh.geometry.attributes.position, index = mesh.geometry.index, total = index?.count ?? p.count, ordinals = [], triangle = new T.Box3();
		for (let offset = 0; offset < total; offset += 3) {
			triangle.makeEmpty();
			for (let corner = 0; corner < 3; corner++) triangle.expandByPoint(new T.Vector3().fromBufferAttribute(p, index ? index.getX(offset + corner) : offset + corner).applyMatrix4(mesh.matrixWorld));
			if (triangle.intersectsBox(prism)) ordinals.push(offset / 3);
		}
		return ordinals;
	};
	const triangleFormat = (mesh, ordinals) => {
		mesh.updateWorldMatrix(true, false, true);
		const position = mesh.geometry?.attributes?.position, index = mesh.geometry?.index, total = index?.count ?? position?.count, matrix = mesh.matrixWorld.elements, radii = [
			0,
			0,
			0
		];
		let maximumAffineArithmeticM = 0;
		if (position?.array?.constructor !== Float32Array || position.itemSize !== 3 || position.normalized || position.isInterleavedBufferAttribute || total % 3 || matrix.some((value) => !Number.isFinite(value))) throw Error("Rest format bound needs the actual complete F32 triangle payload and Double pose");
		const triangles = [...new Set(ordinals)], boundaryTriangles = physicalCoreOnly ? prismBoundaryTriangles(mesh) : [], measuredTriangles = [.../* @__PURE__ */ new Set([...triangles, ...boundaryTriangles])];
		for (const ordinal of measuredTriangles) {
			if (!Number.isInteger(ordinal) || ordinal < 0 || ordinal >= total / 3) throw Error("Rest format bound lost its actual contact triangle ordinal");
			for (let corner = 0; corner < 3; corner++) {
				const vertex = index ? index.getX(ordinal * 3 + corner) : ordinal * 3 + corner, point = [
					0,
					1,
					2
				].map((axis) => position.getComponent(vertex, axis));
				if (!point.every(Number.isFinite)) throw Error("Rest format bound has a nonfinite actual vertex");
				const localRadii = point.map(halfUlp);
				for (let axis = 0; axis < 3; axis++) {
					const magnitude = Math.abs(matrix[12 + axis]) + point.reduce((sum, value, k) => sum + Math.abs(matrix[k * 4 + axis] * value), 0), arithmetic = 64 * Number.EPSILON * Math.max(1, magnitude);
					maximumAffineArithmeticM = Math.max(maximumAffineArithmeticM, arithmetic);
					radii[axis] = Math.max(radii[axis], localRadii.reduce((sum, radius, k) => sum + Math.abs(matrix[k * 4 + axis]) * radius, 0) + arithmetic);
				}
			}
		}
		if (!triangles.length) throw Error("Rest format bound has no finite bound contact triangles");
		return {
			meshId: mesh.name,
			geometryUuid: mesh.geometry.uuid,
			triangleOrdinals: triangles,
			...physicalCoreOnly ? {
				finitePrismBoundaryTriangleOrdinals: boundaryTriangles,
				measuredTriangleOrdinals: measuredTriangles
			} : {},
			matrixWorld: mesh.matrixWorld.toArray(),
			worldHalfUlpAndAffineRadiiM: radii,
			maximumAffineArithmeticM
		};
	}, ownerFormat = triangleFormat(owner, contactFaces.map((face) => face.ownerTriangle)), peerFormat = triangleFormat(peer, contactFaces.map((face) => face.peerTriangle)), radii = [
		0,
		1,
		2
	].map((axis) => 2 * Math.max(ownerFormat.worldHalfUlpAndAffineRadiiM[axis], peerFormat.worldHalfUlpAndAffineRadiiM[axis])), radius = Math.hypot(...radii), axes = [
		0,
		1,
		2
	].filter((axis) => axis !== normalAxis), depth = houseBraceEndQFromNumber(minimumRestM);
	if (!(Number.isFinite(radius) && radius > 0 && radius <= 1e-6)) throw Error("Rest footprint format radius exceeds the unchanged one-micrometre output contract");
	if (physicalCoreOnly) return {
		schema: "actual-contact-f32-footprint-radius-v1",
		ownerFormat,
		peerFormat,
		worldPairedFormatRadiiM: radii,
		maximumFormatRadiusM: radius,
		physicalCoreOuterBoundaryInset: true,
		volumeAllowanceGranted: false,
		sourceGeometryChanged: false,
		kernelHausdorffClaim: false,
		exactZeroClaim: false
	};
	let boundaryFormatBoundM3 = 0, triangleCount = 0, area = houseBraceEndQ(0n);
	for (const face of contactFaces) {
		let poly = houseBraceRestCleanPolygon(face.exactWorldCoordinates.map((point) => point.map(houseBraceEndQFromKey)), axes), signedArea = houseBraceRestSignedArea(poly, axes);
		if (poly.length < 3 || signedArea.n === 0n) throw Error("Rest format bound lost a positive exact contact footprint");
		if (signedArea.n < 0n) {
			poly = poly.reverse();
			signedArea = houseBraceEndQ(-signedArea.n, signedArea.d);
		}
		area = houseBraceEndQAdd(area, signedArea);
		const prism = houseBraceRestPrismCell(poly, normalAxis, depth, retainedSideSign);
		for (const facet of exactConvexCellFacets(prism)) {
			const points = facet.map((point) => point.map(houseBraceEndQFromKey));
			for (let i = 1; i + 1 < points.length; i++) {
				const a = points[0], b = points[i], c = points[i + 1], ab = b.map((value, axis) => houseBraceEndQSub(value, a[axis])), ac = c.map((value, axis) => houseBraceEndQSub(value, a[axis])), bc = c.map((value, axis) => houseBraceEndQSub(value, b[axis])), crossNumbers = houseBraceEndQCrossVector(ab, ac).map(houseBraceEndQToNumber), crossLength = Math.hypot(...crossNumbers), perimeter = [
					ab,
					ac,
					bc
				].reduce((sum, edge) => sum + Math.hypot(...edge.map(houseBraceEndQToNumber)), 0);
				if (!(crossLength > 0 && Number.isFinite(crossLength) && Number.isFinite(perimeter))) throw Error("Rest format bound has no finite positive prism boundary triangle");
				const normalHalfThickness = crossNumbers.reduce((sum, value, axis) => sum + Math.abs(value) / crossLength * radii[axis], 0);
				boundaryFormatBoundM3 += 2 * normalHalfThickness * (crossLength / 2 + perimeter * radius + Math.PI * radius * radius);
				triangleCount++;
			}
		}
	}
	boundaryFormatBoundM3 /= 1 - 128 * Number.EPSILON * Math.max(1, triangleCount);
	if (!(Number.isFinite(boundaryFormatBoundM3) && boundaryFormatBoundM3 > 0) || boundaryFormatBoundM3 > 1e-9 && !reportOversizedBound) throw Error("Derived rest-footprint format bound exceeds the unchanged 1e-9 m3 gate: " + boundaryFormatBoundM3);
	const fiveMillimetreLoss = houseBraceEndQMul(area, houseBraceEndQFromNumber(Math.min(.005, minimumRestM))), boundExact = houseBraceEndQKey(houseBraceEndQFromNumber(boundaryFormatBoundM3));
	return {
		schema: "actual-contact-prism-f32-boundary-format-v1",
		ownerFormat,
		peerFormat,
		worldPairedFormatRadiiM: radii,
		maximumFormatRadiusM: radius,
		prismBoundaryTriangleCount: triangleCount,
		boundaryFormatBoundM3,
		boundaryFormatBoundM3Exact: boundExact,
		materialGateM3: 1e-9,
		formula: "sum 2*h*(A+P*r+pi*r^2); h=sum |unitNormal_i|*pairedRadius_i, r=length(pairedRadii)",
		allPositiveContactFootprintsIncluded: true,
		internalPrismBoundariesOvercounted: true,
		sourceGeometryChanged: false,
		kernelHausdorffClaim: false,
		exactZeroClaim: false,
		fiveMillimetreFinitePrismLossM3: houseBraceEndQToNumber(fiveMillimetreLoss),
		formatCannotCoverFiveMillimetrePrismLoss: houseBraceEndQCompare(fiveMillimetreLoss, houseBraceEndQFromNumber(boundaryFormatBoundM3)) > 0
	};
}
function auditHouseNativeContactRestCore({ source, owner, peer, contactFaces, normalAxis, retainedSideSign, minimumRestM } = {}) {
	if (!source?.isMesh || !owner?.isMesh || !peer?.isMesh || !Array.isArray(contactFaces) || !contactFaces.length) throw Error("Physical contact-rest measurement needs its actual source, owner, peer and bound contact facets");
	const boundaryFormat = currentNormalMainWallRestBoundaryFormat(contactFaces, owner, peer, normalAxis, retainedSideSign, minimumRestM, { physicalCoreOnly: true }), original = houseBraceExactTriangleCells(source), actual = houseBraceExactTriangleCells(owner);
	if (!original.exactSourceVolumeConserved || !actual.exactSourceVolumeConserved || !original.allPositiveCellsRetained || !actual.allPositiveCellsRetained) throw Error("Physical contact-rest measurement lost its complete closed actual source cells");
	return {
		boundaryFormat,
		completeRestPrism: auditHouseBraceRestPrismUnion({
			sourceCells: original.cells,
			retainedCells: actual.cells,
			actualCells: actual.cells,
			contactPolygonsExact: contactFaces.map((face) => face.exactWorldCoordinates),
			normalAxis,
			retainedSideSign,
			minimumRestM,
			contactFootprintInsetM: boundaryFormat.maximumFormatRadiusM
		}),
		geometryMeasurementOnly: true,
		assemblyAuthorityGranted: false
	};
}
const currentMainPrefixOwnerCellReceipts = /* @__PURE__ */ new WeakMap();
function assertCurrentMainTimberPrefixOwnerCells(group, row) {
	const bound = currentMainPrefixOwnerCellReceipts.get(row);
	if (!bound || bound.built.group !== group) throw Error("The lower turret source needs its privately issued actual main-profile cells");
	const current = getCurrentMainTimberPrefixOwner(bound.built, bound.prefix, row.source);
	if (current.geometry !== row.geometry || current.material !== row.material || JSON.stringify(current.matrixWorld) !== JSON.stringify(row.matrixWorld)) throw Error("The actual main-profile cell source changed");
	return row;
}

//#endregion
export { assertCurrentMainTimberPrefixOwnerCells, auditHouseBraceRestPrismUnion, auditHouseNativeContactRestCore };