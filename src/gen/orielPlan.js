import { cellX } from "./kit.js";
import { subtractConvex } from "./perimeterFill.js";
import * as THREE from "three";
import { ConvexGeometry } from "three/addons/geometries/ConvexGeometry.js";

//#region ../src/gen/orielPlan.js
const replacedFacadeStubs = /* @__PURE__ */ new WeakMap();
function bindOrielFacadeStub(arm, stub) {
	replacedFacadeStubs.set(arm, stub);
}
function orielSideFill(plan, thickness, cuts = []) {
	const ccw = (p) => p.reduce((s, a, i) => {
		const b = p[(i + 1) % p.length];
		return s + a[0] * b[1] - a[1] * b[0];
	}, 0) < 0 ? [...p].reverse() : p;
	return [plan.facets[0], plan.facets[2]].flatMap(({ a, b }) => {
		const length = Math.hypot(b[0] - a[0], b[1] - a[1]), nx = -(b[1] - a[1]) / length * thickness / 2, nz = (b[0] - a[0]) / length * thickness / 2;
		let pieces = [ccw([
			[a[0] + nx, a[1] + nz],
			[b[0] + nx, b[1] + nz],
			[b[0] - nx, b[1] - nz],
			[a[0] - nx, a[1] - nz]
		])];
		for (const cut of cuts) pieces = pieces.flatMap((p) => subtractConvex(p, ccw(cut)));
		return pieces;
	});
}
function selectOrielReceiver(members, { x, width, bottom, top, wallZ }) {
	if (![
		x,
		width,
		bottom,
		top,
		wallZ
	].every(Number.isFinite) || width <= 0 || top <= bottom) return null;
	const receiver = members.filter((m) => m.x0 <= x - width / 2 && m.x1 >= x + width / 2 && Math.abs(m.y0 - bottom) < 1e-5 && Math.abs(m.y1 - top) < 1e-5 && m.z1 < wallZ - .05).sort((a, b) => b.z1 - a.z1)[0] ?? null;
	if (!receiver) return null;
	return members.some((m) => m !== receiver && m.z1 > receiver.z1 + 1e-6 && m.z0 < wallZ && m.x1 > x - width / 2 + 1e-6 && m.x0 < x + width / 2 - 1e-6 && m.y1 > bottom + 1e-6 && m.y0 < top - 1e-6) ? null : receiver;
}
function planOrielBraces(supports, heads, drop) {
	const pairs = [];
	for (const left of supports) for (const right of supports) {
		if (left.x >= right.x) continue;
		const chosen = [left, right];
		if (chosen.some((s, i) => Math.abs(s.x - heads[i][0]) > .65 || heads[i][1] - drop < s.y0 + .1 || heads[i][1] - drop > s.y1 - .1)) continue;
		pairs.push({
			chosen,
			score: chosen.reduce((sum, s, i) => sum + Math.abs(s.x - heads[i][0]), 0)
		});
	}
	pairs.sort((a, b) => a.score - b.score);
	if (!pairs.length) return {
		issue: "Erker: keine zwei passenden unteren Ständer für die Büge vorhanden.",
		braces: []
	};
	return { braces: pairs[0].chosen.map((s, i) => ({
		supportId: s.id,
		foot: [
			s.x,
			heads[i][1] - drop,
			s.zFace - .02
		],
		head: heads[i]
	})) };
}
function orielSection(rearWidth) {
	return {
		frontWidth: rearWidth * .82,
		sideWidth: rearWidth * .18 / 1.6,
		projection: Math.min(rearWidth / 1.06 * .62, 1)
	};
}
function orielRunSpan(cfg, cols, widths, timber, floorIdx) {
	const bay = resolveOrielBay(cfg, cols, floorIdx);
	if (bay === null) return null;
	const pos = cfg.floors[floorIdx].oriel;
	let start = floorIdx, end = floorIdx;
	while (start > 0 && cfg.floors[start - 1].oriel === pos) start--;
	while (end + 1 < cfg.floors.length && cfg.floors[end + 1].oriel === pos) end++;
	let x0 = -Infinity, x1 = Infinity;
	for (let i = start; i <= end; i++) {
		const w = widths[i], asym = parseFloat(cfg.asym) || 0;
		x0 = Math.max(x0, -w / 2 + cellX(bay, cols, w, asym) + timber / 2);
		x1 = Math.min(x1, -w / 2 + cellX(bay + 1, cols, w, asym) - timber / 2);
	}
	if (![x0, x1].every(Number.isFinite) || x1 - x0 <= timber * 1.4) return null;
	return {
		bay,
		start,
		end,
		x0,
		x1,
		centerX: (x0 + x1) / 2,
		rearWidth: x1 - x0
	};
}
function openingFromOrielSpan(span, wallWidth, timber, storyH) {
	const x = span.x0 + wallWidth / 2 + timber * .35, width = span.rearWidth - timber * .7;
	return {
		x,
		width,
		height: storyH - timber * 2.9,
		clearX0: x + timber * .35,
		clearX1: x + width - timber * .35
	};
}
function planOrielApproach(centerX, wallZ) {
	const insideZ = wallZ - .6, half = .38;
	return {
		insideZ,
		halfWidthWithAuditInset: half,
		reservation: {
			x0: centerX - half,
			x1: centerX + half,
			z0: insideZ - half,
			z1: wallZ + half
		}
	};
}
function resolveOrielBay(cfg, cols, floorIdx) {
	const pos = cfg.floors[floorIdx]?.oriel;
	if (![
		"left",
		"center",
		"right"
	].includes(pos)) return null;
	if (!Number.isInteger(cols) || cols < 1) throw new Error("Invalid facade bay count");
	let start = floorIdx, end = floorIdx;
	while (start > 0 && cfg.floors[start - 1].oriel === pos) start--;
	while (end + 1 < cfg.floors.length && cfg.floors[end + 1].oriel === pos) end++;
	const occupied = /* @__PURE__ */ new Set();
	if (start <= 1) occupied.add(Math.max(0, Math.min(cols - 1, (parseInt(cfg.doorPos) || 2) - 1)));
	for (let i = start; i <= end; i++) {
		const turret = cfg.floors[i].turret;
		if (turret === "left" || turret === "both") occupied.add(0);
		if (turret === "right" || turret === "both") occupied.add(cols - 1);
	}
	const wanted = Math.max(0, Math.min(cols - 1, pos === "left" ? 1 : pos === "right" ? cols - 2 : Math.floor(cols / 2)));
	const atCorner = (i) => Number(i === 0 || i === cols - 1);
	return Array.from({ length: cols }, (_, i) => i).filter((i) => !occupied.has(i)).sort((a, b) => Math.abs(a - wanted) - Math.abs(b - wanted) || atCorner(a) - atCorner(b) || a - b)[0] ?? null;
}
function orielWallOpening(cl, cw, timber, storyH) {
	const width = cw - timber * 1.4;
	const x = cl + (cw - width) / 2;
	return {
		x,
		width,
		height: storyH - timber * 2.9,
		clearX0: x + timber * .35,
		clearX1: x + width - timber * .35
	};
}
function planOrielStorey({ floor, floorIdx, centerX, frontCenterX = centerX, frontWidth, rearWidth, projection }) {
	const { y0, floorY, d } = floor;
	if (![
		y0,
		floorY,
		d,
		centerX,
		frontCenterX,
		frontWidth,
		rearWidth,
		projection
	].every(Number.isFinite) || floorY <= y0 || d <= 0 || frontWidth <= 0 || rearWidth <= 0 || projection <= 0) throw new Error("Invalid oriel storey dimensions");
	const wallZ = d / 2;
	const outline = [
		[centerX - rearWidth / 2, wallZ],
		[frontCenterX - frontWidth / 2, wallZ + projection],
		[frontCenterX + frontWidth / 2, wallZ + projection],
		[centerX + rearWidth / 2, wallZ]
	];
	return {
		floorIdx,
		wallZ,
		floorBottom: y0,
		floorTop: floorY,
		outline,
		facets: [
			"l",
			"c",
			"r"
		].map((id, i) => ({
			id,
			a: outline[i],
			b: outline[i + 1]
		}))
	};
}
function orielFloorGeometry(plan) {
	const shape = new THREE.Shape(plan.outline.map(([x, z]) => new THREE.Vector2(x, z)));
	const geometry = new THREE.ExtrudeGeometry(shape, {
		depth: plan.floorTop - plan.floorBottom,
		bevelEnabled: false
	});
	geometry.rotateX(Math.PI / 2);
	geometry.translate(0, plan.floorTop, 0);
	return geometry;
}
function sourceFloat32HalfUlp(value) {
	const rounded = Math.fround(value), view = /* @__PURE__ */ new DataView(/* @__PURE__ */ new ArrayBuffer(4));
	if (!Number.isFinite(rounded)) throw new Error("Nonfinite Float32 source coordinate");
	if (rounded === 0) return 2 ** -149;
	view.setFloat32(0, rounded, false);
	const bits = view.getUint32(0, false), positive = rounded >= 0;
	view.setUint32(0, bits + (positive ? 1 : -1), false);
	const nextUp = view.getFloat32(0, false);
	view.setUint32(0, bits + (positive ? -1 : 1), false);
	const nextDown = view.getFloat32(0, false);
	return Math.max(Math.abs(nextUp - rounded), Math.abs(rounded - nextDown)) / 2;
}
function sourceFloat64HalfUlp(value) {
	if (!Number.isFinite(value)) throw new Error("Nonfinite Double source coordinate");
	if (value === 0) return Number.MIN_VALUE;
	const view = /* @__PURE__ */ new DataView(/* @__PURE__ */ new ArrayBuffer(8));
	view.setFloat64(0, value, false);
	const bits = view.getBigUint64(0, false), positive = value >= 0;
	view.setBigUint64(0, bits + (positive ? 1n : -1n), false);
	const nextUp = view.getFloat64(0, false);
	view.setBigUint64(0, bits + (positive ? -1n : 1n), false);
	const nextDown = view.getFloat64(0, false);
	return Math.max(Math.abs(nextUp - value), Math.abs(value - nextDown)) / 2;
}
function authorTurretCommonDatumSource(mesh, { floorBottom, floorTop, datumWorldY, role, sourceOwnerRole, sourceOwnerUuid = mesh?.uuid, sourcePlanKey = null, partitionPartIndex = null } = {}) {
	if (!mesh?.isMesh || !mesh.geometry?.isBufferGeometry || ![
		floorBottom,
		floorTop,
		datumWorldY
	].every(Number.isFinite) || floorTop <= floorBottom || !["ceiling-stock", "walking-floor"].includes(role) || typeof sourceOwnerRole !== "string" || !sourceOwnerRole || typeof sourceOwnerUuid !== "string" || !sourceOwnerUuid) throw new Error("Invalid turret common-datum source request");
	if (role === "ceiling-stock" ? floorTop !== datumWorldY : floorBottom !== datumWorldY) throw new Error("Turret common-datum source does not meet its authored owner plane");
	if (mesh.position.x !== 0 || mesh.position.y !== 0 || mesh.position.z !== 0 || mesh.quaternion.x !== 0 || mesh.quaternion.y !== 0 || mesh.quaternion.z !== 0 || mesh.quaternion.w !== 1 || mesh.scale.x !== 1 || mesh.scale.y !== 1 || mesh.scale.z !== 1) throw new Error("Turret common-datum source must be authored before mesh placement");
	const sourceGeometry = mesh.geometry;
	const sourcePosition = sourceGeometry.getAttribute("position");
	if (!sourcePosition || sourcePosition.itemSize !== 3 || sourcePosition.count < 4) throw new Error("Turret common-datum source has no complete position roster");
	let sourceMinY = Infinity, sourceMaxY = -Infinity;
	for (let i = 0; i < sourcePosition.count; i++) {
		const y = sourcePosition.getY(i);
		if (!Number.isFinite(y)) throw new Error("Turret common-datum source has a nonfinite vertex");
		sourceMinY = Math.min(sourceMinY, y);
		sourceMaxY = Math.max(sourceMaxY, y);
	}
	if (!(sourceMinY < sourceMaxY)) throw new Error("Turret common-datum source has no vertical stock depth");
	const lowerCorrectionM = Math.abs(sourceMinY - floorBottom), upperCorrectionM = Math.abs(sourceMaxY - floorTop), lowerCorrectionBoundM = sourceFloat32HalfUlp(floorTop - floorBottom) + sourceFloat32HalfUlp(floorBottom) + sourceFloat64HalfUlp(floorBottom), upperCorrectionBoundM = sourceFloat32HalfUlp(floorTop);
	if (lowerCorrectionM > lowerCorrectionBoundM || upperCorrectionM > upperCorrectionBoundM) throw new Error(`Turret common-datum source plane delta exceeds its derived Float32/Double rounding bound (${sourceOwnerRole}; lower=${lowerCorrectionM}/${lowerCorrectionBoundM}; upper=${upperCorrectionM}/${upperCorrectionBoundM}; span=${floorBottom}..${floorTop})`);
	const geometry = sourceGeometry.clone(), position = sourcePosition.clone();
	let lowerVertexCount = 0, upperVertexCount = 0;
	for (let i = 0; i < position.count; i++) {
		const y = sourcePosition.getY(i);
		if (y === sourceMinY) {
			position.setY(i, 0);
			lowerVertexCount++;
		} else if (y === sourceMaxY) {
			position.setY(i, 1);
			upperVertexCount++;
		} else throw new Error("Turret common-datum source contains an unexpected intermediate Y plane");
	}
	if (!lowerVertexCount || !upperVertexCount) throw new Error("Turret common-datum source lost an end plane");
	geometry.setAttribute("position", position);
	geometry.boundingBox = null;
	geometry.boundingSphere = null;
	geometry.computeBoundingBox();
	geometry.computeBoundingSphere();
	mesh.geometry = geometry;
	mesh.position.y = floorBottom;
	mesh.scale.y = floorTop - floorBottom;
	mesh.updateMatrix();
	mesh.userData.turretCeilingCommonDatum = {
		schema: "turret-ceiling-common-datum-source-v1",
		role,
		sourceOwnerRole,
		sourceOwnerUuid,
		...sourcePlanKey === null ? {} : { sourcePlanKey },
		datumWorldY,
		sourceSpanWorldY: [floorBottom, floorTop],
		sourcePlaneYBefore: [sourceMinY, sourceMaxY],
		sourcePlaneCorrectionM: {
			lower: lowerCorrectionM,
			upper: upperCorrectionM
		},
		sourcePlaneCorrectionBoundM: {
			lower: lowerCorrectionBoundM,
			upper: upperCorrectionBoundM
		},
		maxSourcePlaneCorrectionM: Math.max(lowerCorrectionM, upperCorrectionM),
		localYRange: [0, 1],
		lowerVertexCount,
		upperVertexCount,
		...partitionPartIndex === null ? {} : { partitionPartIndex },
		geometryAndOtherAppearanceAttributesPreserved: true,
		sourceReauthoringOnly: true,
		capacityApproved: false
	};
	return mesh.userData.turretCeilingCommonDatum;
}
function orielPlinthOutline(plan, projection) {
	if (!Number.isFinite(projection) || projection < 0) throw new Error("Invalid plinth projection");
	const p = plan.outline, sign = Math.sign(THREE.ShapeUtils.area(p.map((v) => new THREE.Vector2(...v))));
	const lines = p.map((a, i) => {
		const b = p[(i + 1) % p.length], dx = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dx, dz);
		if (length < 1e-8) throw new Error("Degenerate plinth edge");
		const n = [sign * dz / length, -sign * dx / length];
		return {
			n,
			c: n[0] * a[0] + n[1] * a[1] + (i === p.length - 1 ? 0 : projection)
		};
	});
	return lines.map((b, i) => {
		const a = lines[(i + lines.length - 1) % lines.length], det = a.n[0] * b.n[1] - a.n[1] * b.n[0];
		if (Math.abs(det) < 1e-8) throw new Error("Parallel plinth edges");
		return [(a.c * b.n[1] - a.n[1] * b.c) / det, (a.n[0] * b.c - a.c * b.n[0]) / det];
	});
}
function orielSlopedPlinthGeometry({ outline, floorBottom, floorTop }, plane) {
	const corners = [floorBottom, floorTop].flatMap((y) => outline.map(([x, z]) => new THREE.Vector3(x, y, z)));
	const distances = corners.map((p) => plane.distanceToPoint(p)), points = [];
	const add = (p) => {
		if (!points.some((q) => q.distanceToSquared(p) < 1e-16)) points.push(p);
	};
	corners.forEach((p, i) => {
		if (distances[i] >= -1e-8) add(p);
	});
	for (let i = 0; i < corners.length; i++) for (let j = i + 1; j < corners.length; j++) if (distances[i] * distances[j] < 0) add(corners[i].clone().lerp(corners[j], distances[i] / (distances[i] - distances[j])));
	if (points.length < 4) return null;
	const geometry = new ConvexGeometry(points), pos = geometry.attributes.position, n = geometry.attributes.normal, uv = [];
	for (let i = 0; i < pos.count; i++) if (Math.abs(n.getY(i)) > .7) uv.push(pos.getX(i), pos.getZ(i));
	else uv.push(Math.abs(n.getX(i)) > Math.abs(n.getZ(i)) ? pos.getZ(i) : pos.getX(i), pos.getY(i));
	geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
	return geometry;
}

//#endregion
export { authorTurretCommonDatumSource, bindOrielFacadeStub, openingFromOrielSpan, orielFloorGeometry, orielPlinthOutline, orielRunSpan, orielSection, orielSideFill, orielSlopedPlinthGeometry, orielWallOpening, planOrielApproach, planOrielBraces, planOrielStorey, resolveOrielBay, selectOrielReceiver, sourceFloat32HalfUlp, sourceFloat64HalfUlp };