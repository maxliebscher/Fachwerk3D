import { subtractConvex } from "./perimeterFill.js";
import { machinedStock, sweptStockCollisions } from "./machinedStock.js";
import { verifiedMachinedStock } from "./verifiedMachining.js";
import { verifiedWoodStock, woodOverlap } from "./spatialStock.js";
import { orielFloorGeometry } from "./orielPlan.js";
import { prepareFloorCoverage } from "./floorCoverage.js";
import { orielHipGeometry, orielLayerOffsets, roofPlaneHeight } from "./orielRoof.js";
import { planRimCornerLaps } from "./turretRimPlan.js";
import { machiningSeparation } from "./turretJoinery.js";
import * as T from "three";
import { ConvexGeometry } from "three/addons/geometries/ConvexGeometry.js";

//#region ../src/gen/turretHelm.js
function planTurretHelm({ center = [0, 0], radius = 1.65, eaveY = 0, rise = 3, thickness = .025, backingNormal = .025, hipWidth = .12, hipDepth = .2, footInset = .2, headRadius = .24 } = {}) {
	const values = [
		...center,
		radius,
		eaveY,
		rise,
		thickness,
		backingNormal,
		hipWidth,
		hipDepth,
		footInset,
		headRadius
	];
	if (center.length !== 2 || !values.every(Number.isFinite) || Math.min(radius, rise, thickness, backingNormal, hipWidth, hipDepth, footInset, headRadius) <= 0) throw new Error("Invalid turret helm dimensions");
	if (footInset < hipWidth / (2 * Math.tan(Math.PI / 8)) || headRadius <= hipWidth / (2 * Math.tan(Math.PI / 8)) || headRadius >= radius - footInset) throw new Error("Helm hip footprint does not fit its octagonal sector");
	const point = (i, r, y) => {
		const angle = Math.PI / 8 + i * Math.PI / 4;
		return [
			center[0] + r * Math.cos(angle),
			y,
			center[1] + r * Math.sin(angle)
		];
	};
	const apex = [
		center[0],
		eaveY + rise,
		center[1]
	];
	const eaves = Array.from({ length: 8 }, (_, i) => point(i, radius, eaveY));
	const faces = eaves.map((a, i) => [
		a,
		eaves[(i + 1) % 8],
		apex
	]);
	const plan = {
		center: [...center],
		radius,
		eaveY,
		rise,
		thickness,
		backingNormal,
		hipWidth,
		hipDepth,
		footInset,
		headRadius,
		faces
	};
	plan.layerOffsets = orielLayerOffsets(plan, backingNormal);
	plan.hips = eaves.map((a, i) => {
		const r = radius - footInset;
		return [point(i, r, eaveY + rise * (1 - r / radius)), point(i, headRadius, eaveY + rise * (1 - headRadius / radius))];
	});
	plan.unresolved = [
		"Helmfuß: Sitz und Verbindung zum wirklichen Schwellenkranz fehlen.",
		"Helmkopf: Kaiserstiel, Einbindung und Aussteifung fehlen.",
		"Deckungsunterbau, Spitze und Hauptdachanschluss noch nicht ausgearbeitet."
	];
	return plan;
}
function compileTurretHelm(plan) {
	const positions = [], uv = [];
	const triangle = (a, b, c, normal, chartOrigin) => {
		let points = [
			a,
			b,
			c
		].map((p) => new T.Vector3(...p));
		if (points[1].clone().sub(points[0]).cross(points[2].clone().sub(points[0])).dot(normal) < 0) points = [
			points[0],
			points[2],
			points[1]
		];
		const u = new T.Vector3(normal.z, 0, -normal.x).normalize(), v = normal.clone().cross(u).normalize();
		const origin = new T.Vector3(...chartOrigin);
		for (const p of points) {
			positions.push(...p.toArray());
			const q = p.clone().sub(origin);
			uv.push(q.dot(u), q.dot(v));
		}
	};
	for (const face of plan.faces) {
		const [a, b, c] = face, down = (p) => [
			p[0],
			p[1] - plan.thickness,
			p[2]
		], A = down(a), B = down(b), C = down(c);
		const n = new T.Vector3(...b).sub(new T.Vector3(...a)).cross(new T.Vector3(...c).sub(new T.Vector3(...a))).normalize();
		if (n.y < 0) n.negate();
		triangle(a, b, c, n, a);
		triangle(A, B, C, n.clone().negate(), A);
		const edgeNormal = new T.Vector3((a[0] + b[0]) / 2 - plan.center[0], 0, (a[2] + b[2]) / 2 - plan.center[1]).normalize();
		triangle(a, A, b, edgeNormal, a);
		triangle(b, A, B, edgeNormal, a);
	}
	const skin = new T.BufferGeometry();
	skin.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
	skin.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
	skin.computeVertexNormals();
	skin.userData.helmEnvelopeUv = {
		schema: "eight-sector-eave-origin-metric-uv-v1",
		unitsPerWorldMetre: 1,
		horizontalCoordinate: "U along each finite eave edge",
		upslopeCoordinate: "V measured from that face eave base",
		allEaveCourseOriginsV: 0,
		translationInvariant: true
	};
	const hips = [];
	try {
		for (let i = 0; i < 8; i++) {
			const previous = (i + 7) % 8;
			hips.push(orielHipGeometry({
				faces: [plan.faces[previous], plan.faces[i]],
				hips: [plan.hips[i]]
			}, 0, {
				width: plan.hipWidth,
				depth: plan.hipDepth,
				clearance: [plan.layerOffsets[previous], plan.layerOffsets[i]]
			}));
		}
		return {
			skin,
			hips
		};
	} catch (error) {
		skin.dispose();
		hips.forEach((g) => g.dispose());
		throw error;
	}
}
function auditTurretHelm(plan, meshes) {
	const findings = [];
	let vertices = 0, minNormalGap = Infinity;
	for (const [member, mesh] of meshes.entries()) {
		mesh.updateWorldMatrix(true, false);
		const p = mesh.geometry.attributes.position;
		for (let i = 0; i < p.count; i++) {
			const v = new T.Vector3().fromBufferAttribute(p, i).applyMatrix4(mesh.matrixWorld);
			vertices++;
			for (let fi = 0; fi < 8; fi++) {
				const face = plan.faces[fi], a = new T.Vector3(...face[0]), n = new T.Vector3(...face[1]).sub(a).cross(new T.Vector3(...face[2]).sub(a)).normalize();
				const gap = (roofPlaneHeight(face, v.x, v.z) - plan.thickness - v.y) * Math.abs(n.y);
				minNormalGap = Math.min(minNormalGap, gap);
				if (gap < plan.backingNormal - 2e-6) {
					findings.push({
						kind: "helm-rafter-layer-intrusion",
						member,
						vertex: i,
						face: fi,
						gap
					});
					break;
				}
			}
		}
	}
	return {
		findings,
		vertices,
		minNormalGap,
		limitations: "Actual hip vertices against all covering half-spaces. No bearing, joints, wind bracing or whole-turret approval."
	};
}
function planHelmFootSeats(plan, { seatRun = .05, ringWidth = .18, ringDepth = .18, minRemaining = .04 } = {}) {
	if (![
		seatRun,
		ringWidth,
		ringDepth,
		minRemaining
	].every(Number.isFinite) || Math.min(seatRun, ringWidth, ringDepth, minRemaining) <= 0) throw new Error("Invalid helm seat dimensions");
	const footRadius = plan.radius - plan.footInset, innerRadius = footRadius - seatRun;
	if (innerRadius <= plan.headRadius) throw new Error("Helm seat reaches the reserved head connection");
	const y = plan.eaveY + plan.rise * (1 - innerRadius / plan.radius) - plan.layerOffsets[0] - plan.hipDepth;
	const seats = plan.hips.map(([foot], i) => {
		const u = [(foot[0] - plan.center[0]) / footRadius, (foot[2] - plan.center[1]) / footRadius], n = [-u[1], u[0]];
		const point = (r, w) => [plan.center[0] + r * u[0] + w * n[0], plan.center[1] + r * u[1] + w * n[1]];
		const outline = [
			point(innerRadius, -plan.hipWidth / 2),
			point(footRadius, -plan.hipWidth / 2),
			point(footRadius, plan.hipWidth / 2),
			point(innerRadius, plan.hipWidth / 2)
		];
		const ends = [outline[1], outline[2]];
		const remaining = Math.min(...ends.map(([x, z]) => Math.min(...[i, (i + 7) % 8].map((fi) => roofPlaneHeight(plan.faces[fi], x, z) - plan.layerOffsets[fi])))) - y;
		if (remaining < minRemaining) throw new Error("Helm heel notch leaves insufficient model section");
		return {
			outline,
			y,
			remaining,
			minRemaining,
			outerEdge: ends
		};
	});
	const delta = ringWidth / (2 * Math.cos(Math.PI / 8));
	const maxOuterRadius = plan.radius * (1 - (y + Math.max(...plan.layerOffsets) - plan.eaveY) / plan.rise);
	const radius = Math.min(footRadius - seatRun / 2, maxOuterRadius - delta - .002);
	if (radius <= delta) throw new Error("Invalid helm ring width");
	const vertex = (i, r) => {
		const a = Math.PI / 8 + i * Math.PI / 4;
		return [plan.center[0] + r * Math.cos(a), plan.center[1] + r * Math.sin(a)];
	};
	return {
		seats,
		ring: Array.from({ length: 8 }, (_, i) => ({
			outline: [
				vertex(i, radius + delta),
				vertex(i + 1, radius + delta),
				vertex(i + 1, radius - delta),
				vertex(i, radius - delta)
			],
			floorBottom: y - ringDepth,
			floorTop: y
		})),
		seatRun,
		ringWidth,
		ringDepth,
		minRemaining,
		ringRadius: radius,
		limitations: "Horizontal heel seats and model remaining section only. Mitred ring has no worked corner joints, shaft bearing, thrust restraint or strength verification."
	};
}
function clipConvexHipAbove(geometry, y) {
	const p = geometry.attributes.position, idx = geometry.index, points = [];
	const add = (v) => {
		if (!points.some((q) => q.distanceToSquared(v) < 1e-16)) points.push(v);
	};
	for (let i = 0; i < (idx?.count ?? p.count); i += 3) {
		const vs = [
			0,
			1,
			2
		].map((j) => new T.Vector3().fromBufferAttribute(p, idx ? idx.getX(i + j) : i + j));
		for (let k = 0; k < 3; k++) {
			const a = vs[k], b = vs[(k + 1) % 3];
			if (a.y >= y) add(a);
			if (a.y < y && b.y > y || a.y > y && b.y < y) add(a.clone().lerp(b, (y - a.y) / (b.y - a.y)));
		}
	}
	if (points.length < 4) throw new Error("Heel seat removed the whole hip");
	const snapped = points.map((p) => new T.Vector3(Math.fround(p.x), Math.fround(p.y), Math.fround(p.z)));
	const result = new ConvexGeometry(snapped), pos = result.attributes.position, uv = [];
	for (let i = 0; i < pos.count; i++) uv.push(pos.getX(i), pos.getY(i));
	result.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
	return result;
}
function planHelmOnShaft({ center = [0, 0], shaftRadius, shaftRingTop, rise, helmOptions = {}, seatOptions = { ringDepth: .24 } }) {
	if (![
		shaftRadius,
		shaftRingTop,
		rise
	].every(Number.isFinite) || shaftRadius <= 0 || rise <= 0) throw new Error("Invalid shaft datum");
	const inset = helmOptions.footInset ?? .2, run = seatOptions.seatRun ?? .05, width = seatOptions.ringWidth ?? .18, depth = helmOptions.hipDepth ?? .2;
	const radius = Math.max(shaftRadius + inset + run / 2, (shaftRadius + inset + run + width / (2 * Math.cos(Math.PI / 8)) + .002) / (1 + depth / rise));
	const initial = planTurretHelm({
		...helmOptions,
		center,
		radius,
		rise,
		eaveY: 0,
		headRadius: helmOptions.headRadius ?? .16
	});
	const eaveY = shaftRingTop - planHelmFootSeats(initial, seatOptions).ring[0].floorTop;
	const helm = planTurretHelm({
		...initial,
		eaveY
	}), feet = planHelmFootSeats(helm, seatOptions);
	if (Math.abs(feet.ringRadius - shaftRadius) > 1e-8 || Math.abs(feet.ring[0].floorTop - shaftRingTop) > 1e-8) throw new Error("Shaft/helm datum mismatch");
	return {
		helm,
		feet,
		shaftRadius,
		shaftRingTop,
		shaftPostShoulder: feet.ring[0].floorBottom,
		radialOverhang: helm.radius - shaftRadius,
		limitations: "Shared ring datum only. Replace the shaft upper Rähm; post joinery, bracing, bearings and wall infill still require compilation and verification."
	};
}
function compileHelmFootSeats(plan, feet = planHelmFootSeats(plan)) {
	const model = compileTurretHelm(plan), hips = [], ring = [];
	try {
		for (let i = 0; i < 8; i++) hips.push(clipConvexHipAbove(model.hips[i], feet.seats[i].y));
		for (const piece of feet.ring) ring.push(orielFloorGeometry(piece));
		model.hips.forEach((g) => g.dispose());
		return {
			skin: model.skin,
			hips,
			ring,
			feet
		};
	} catch (error) {
		[
			model.skin,
			...model.hips,
			...hips,
			...ring
		].forEach((g) => g.dispose());
		throw error;
	}
}
function auditHelmFootSeats(feet, hips, ring) {
	[...hips, ...ring].filter(Boolean).forEach((m) => m.updateWorldMatrix(true, false));
	const findings = [], results = [], supportByHeight = /* @__PURE__ */ new Map();
	for (const [member, seat] of feet.seats.entries()) {
		const mesh = hips[member];
		if (!mesh) {
			findings.push({
				member,
				kind: "helm-foot-missing-rafter"
			});
			continue;
		}
		const underside = prepareFloorCoverage([mesh], seat.y, {
			heightTolerance: 2e-6,
			normalDirection: -1
		})({ outline: seat.outline });
		if (!supportByHeight.has(seat.y)) supportByHeight.set(seat.y, prepareFloorCoverage(ring.filter(Boolean), seat.y, { heightTolerance: 2e-6 }));
		const support = supportByHeight.get(seat.y)({ outline: seat.outline });
		if (!underside.covered) findings.push({
			member,
			kind: "helm-foot-seat-missing",
			...underside
		});
		if (!support.covered) findings.push({
			member,
			kind: "helm-foot-support-missing",
			...support
		});
		const p = mesh.geometry.attributes.position, vs = Array.from({ length: p.count }, (_, i) => new T.Vector3().fromBufferAttribute(p, i).applyMatrix4(mesh.matrixWorld));
		const remaining = Math.min(...seat.outerEdge.map(([x, z]) => Math.max(...vs.filter((v) => Math.hypot(v.x - x, v.z - z) < 2e-5).map((v) => v.y)) - seat.y));
		if (!Number.isFinite(remaining) || remaining < seat.minRemaining - 2e-6) findings.push({
			member,
			kind: "helm-foot-section-insufficient",
			remaining
		});
		if (vs.some((v) => v.y < seat.y - 2e-6)) findings.push({
			member,
			kind: "helm-foot-below-bearing-plane"
		});
		results.push({
			member,
			seatCovered: underside.covered,
			supportCovered: support.covered,
			remaining
		});
	}
	return {
		findings,
		results,
		limitations: feet.limitations
	};
}
function compileHelmRingLaps(feet, { reach = .18, sideClearance = 0 } = {}) {
	if (!Number.isFinite(reach) || reach <= 0 || !Number.isFinite(sideClearance) || sideClearance < 0 || sideClearance > .001) throw new Error("Invalid helm corner dimensions");
	const members = feet.ring.map((r, facet) => ({
		facet,
		parts: [r.outline],
		floorBottom: r.floorBottom,
		floorTop: r.floorTop
	}));
	const corners = planRimCornerLaps(members, reach, { sideClearance }), parts = [];
	if (corners.joints.length !== 8) throw new Error("Incomplete octagonal helm corner plan");
	try {
		for (const [i, r] of feet.ring.entries()) {
			const recipe = {
				stocks: [{
					outline: r.outline,
					bottom: r.floorBottom,
					top: r.floorTop
				}, ...corners.additions[i]],
				cuts: corners.cuts[i]
			};
			parts.push({
				...machinedStock(recipe.stocks, recipe.cuts),
				recipe
			});
		}
		return {
			members,
			corners,
			parts,
			sideClearance,
			limitations: "Eight half-lapped model corners. The optional side clearance is explicit fit geometry; no tension/uplift restraint, fastener, grain/shear sizing or shaft bearing approval."
		};
	} catch (error) {
		parts.forEach((p) => p.geometry.dispose());
		throw error;
	}
}
function auditHelmRingLaps(model, meshes) {
	const findings = [], stock = [];
	const pairs = /* @__PURE__ */ new Set();
	for (const joint of model.corners?.joints || []) {
		const { upper, lower } = joint, delta = (upper - lower + 8) % 8, key = [upper, lower].sort((a, b) => a - b).join("/");
		if (!Number.isInteger(upper) || !Number.isInteger(lower) || upper < 0 || lower < 0 || upper > 7 || lower > 7 || ![1, 7].includes(delta) || pairs.has(key)) findings.push({ kind: "helm-ring-invalid-corner-plan" });
		pairs.add(key);
	}
	if (model.members?.length !== 8 || model.corners?.joints?.length !== 8 || pairs.size !== 8) findings.push({ kind: "helm-ring-incomplete-corner-plan" });
	if (findings.length) return {
		findings,
		checkedJoints: 0,
		limitations: model.limitations
	};
	for (let i = 0; i < model.members.length; i++) {
		const mesh = meshes[i], verified = mesh ? verifiedWoodStock(mesh) : { issue: "missing-ring-member" };
		if (verified.issue) findings.push({
			kind: "helm-ring-unverified-member",
			member: i,
			issue: verified.issue
		});
		stock.push(verified);
	}
	if (findings.length) return {
		findings,
		checkedJoints: 0,
		limitations: model.limitations
	};
	for (let i = 0; i < stock.length; i++) for (let j = i + 1; j < stock.length; j++) if (woodOverlap(meshes[i], meshes[j], stock[i], stock[j])) findings.push({
		kind: "helm-ring-material-overlap",
		members: [i, j]
	});
	for (const [i, joint] of model.corners.joints.entries()) {
		const y = joint.bottom;
		const above = prepareFloorCoverage([meshes[joint.upper]], y, {
			heightTolerance: 2e-6,
			normalDirection: -1
		})({ outline: joint.outline });
		const below = prepareFloorCoverage([meshes[joint.lower]], y, { heightTolerance: 2e-6 })({ outline: joint.outline });
		if (!above.covered || !below.covered) findings.push({
			kind: "helm-ring-corner-seat-missing",
			joint: i,
			above,
			below
		});
	}
	return {
		findings,
		checkedJoints: model.corners.joints.length,
		limitations: model.limitations
	};
}
function compileHelmCrossFrame(helm, feet, ringModel, { beamWidth = .18, endDepth = .05, endWidth = .06, endFlare = .01, endHeight = .08, minRest = .04 } = {}) {
	if (![
		beamWidth,
		endDepth,
		endWidth,
		endFlare,
		endHeight,
		minRest
	].every(Number.isFinite) || Math.min(beamWidth, endDepth, endWidth, endHeight, minRest) <= 0 || endFlare < 0) throw new Error("Invalid helm cross-frame dimensions");
	const top = feet.ring[0].floorTop, bottom = feet.ring[0].floorBottom, mid = (top + bottom) / 2;
	const span = feet.ringRadius * Math.cos(Math.PI / 8) - feet.ringWidth / 2, [cx, cz] = helm.center;
	if (span <= beamWidth || feet.ringWidth - endDepth < minRest || top - bottom - endHeight < minRest || beamWidth - endWidth - 2 * endFlare < 2 * minRest) throw new Error("Helm cross-frame leaves insufficient model section");
	const rect = [
		[cx - beamWidth / 2, cz - beamWidth / 2],
		[cx + beamWidth / 2, cz - beamWidth / 2],
		[cx + beamWidth / 2, cz + beamWidth / 2],
		[cx - beamWidth / 2, cz + beamWidth / 2]
	];
	const recipes = ringModel.parts.map((p) => structuredClone(p.recipe)), beamRecipes = [], endJoints = [];
	for (let axis = 0; axis < 2; axis++) {
		const P = (r, w) => axis === 0 ? [cx + r, cz + w] : [cx - w, cz + r];
		const stocks = [{
			outline: [
				P(-span, -beamWidth / 2),
				P(span, -beamWidth / 2),
				P(span, beamWidth / 2),
				P(-span, beamWidth / 2)
			],
			bottom,
			top
		}];
		for (const sign of [-1, 1]) {
			const receiver = axis === 0 ? sign > 0 ? 7 : 3 : sign > 0 ? 1 : 5;
			const outline = [
				P(sign * span, -endWidth / 2),
				P(sign * (span + endDepth), -endWidth / 2 - endFlare),
				P(sign * (span + endDepth), endWidth / 2 + endFlare),
				P(sign * span, endWidth / 2)
			];
			const tenon = {
				outline,
				bottom: top - endHeight,
				top
			}, cut = {
				...tenon,
				top: top + .002
			};
			if (recipes[receiver].cuts.some((other) => machiningSeparation(cut, other) < minRest)) throw new Error("Helm cross-frame socket conflicts with a ring corner lap");
			endJoints.push({
				beam: axis,
				receiver,
				outline,
				y: tenon.bottom
			});
			stocks.push(tenon);
			recipes[receiver].cuts.push(cut);
		}
		beamRecipes.push({
			stocks,
			cuts: [{
				outline: rect,
				bottom: axis === 0 ? bottom : mid,
				top: axis === 0 ? mid : top
			}]
		});
	}
	const ringParts = [], beams = [];
	try {
		for (const recipe of recipes) ringParts.push({
			...machinedStock(recipe.stocks, recipe.cuts),
			recipe
		});
		for (const recipe of beamRecipes) beams.push({
			...machinedStock(recipe.stocks, recipe.cuts),
			recipe
		});
		return {
			ring: {
				...ringModel,
				parts: ringParts
			},
			beams,
			endJoints,
			cross: {
				upper: 0,
				lower: 1,
				outline: rect,
				y: mid
			},
			beamWidth,
			limitations: "Geometric end laps and crossed beam seat only. Whole ring-to-shaft support, tension/uplift restraint, king post and structural sizing remain unverified."
		};
	} catch (error) {
		[...ringParts, ...beams].forEach((p) => p.geometry.dispose());
		throw error;
	}
}
function auditHelmCrossFrame(frame, beams, ring) {
	const findings = [...auditHelmRingLaps(frame.ring, ring).findings];
	const all = [...beams, ...ring], stock = [];
	if (beams.length !== 2 || ring.length !== 8 || frame.endJoints?.length !== 4) return {
		findings: [...findings, { kind: "helm-cross-incomplete-assembly" }],
		limitations: frame.limitations
	};
	const keys = new Set(frame.endJoints.map((j) => `${j.beam}/${j.receiver}`));
	if (keys.size !== 4 || ![
		"0/3",
		"0/7",
		"1/1",
		"1/5"
	].every((k) => keys.has(k))) findings.push({ kind: "helm-cross-incomplete-joint-plan" });
	for (const [member, m] of all.entries()) {
		const v = verifiedWoodStock(m);
		if (v.issue) findings.push({
			member,
			kind: "helm-cross-unverified-member",
			issue: v.issue
		});
		stock.push(v);
	}
	if (findings.length) return {
		findings,
		limitations: frame.limitations
	};
	for (let i = 0; i < 2; i++) for (let j = i + 1; j < all.length; j++) if (woodOverlap(all[i], all[j], stock[i], stock[j])) findings.push({
		kind: "helm-cross-material-overlap",
		members: [i, j]
	});
	const seats = [...frame.endJoints.map((j) => ({
		...j,
		upper: beams[j.beam],
		lower: ring[j.receiver]
	})), {
		...frame.cross,
		upper: beams[frame.cross.upper],
		lower: beams[frame.cross.lower]
	}];
	for (const [joint, s] of seats.entries()) {
		const underside = prepareFloorCoverage([s.upper], s.y, {
			heightTolerance: 2e-6,
			normalDirection: -1
		})({ outline: s.outline });
		const support = prepareFloorCoverage([s.lower], s.y, { heightTolerance: 2e-6 })({ outline: s.outline });
		if (!underside.covered || !support.covered) findings.push({
			kind: "helm-cross-seat-missing",
			joint,
			underside,
			support
		});
	}
	return {
		findings,
		checkedJoints: seats.length,
		limitations: frame.limitations
	};
}
function compileHelmKingPostFoot(helm, feet, frame, { acrossFlats = .32, tenonWidth = .06, tenonLength = .1, tenonDepth = .04, groundRelief = .01, minRest = .06, headEdge = .005 } = {}) {
	const values = [
		acrossFlats,
		tenonWidth,
		tenonLength,
		tenonDepth,
		groundRelief,
		minRest,
		headEdge
	];
	if (!values.every(Number.isFinite) || Math.min(...values) <= 0) throw new Error("Invalid king-post dimensions");
	const a = acrossFlats / 2, r = a / Math.cos(Math.PI / 8), [cx, cz] = helm.center;
	if (Math.abs(helm.headRadius - a) > 1e-8) throw new Error("King-post faces and rafter head datum disagree");
	if (acrossFlats * Math.tan(Math.PI / 8) < helm.hipWidth + 2 * headEdge) throw new Error("King-post head faces are too narrow for the reserved rafters");
	if (frame.beamWidth < 2 * r || Math.max(tenonWidth, tenonLength) + 2 * minRest > acrossFlats) throw new Error("King-post shoulder or tenon does not fit the cross-frame");
	const y = feet.ring[0].floorTop, receiverIndex = frame.cross.upper;
	const outline = Array.from({ length: 8 }, (_, i) => [cx + r * Math.cos(i * Math.PI / 4), cz + r * Math.sin(i * Math.PI / 4)]);
	const tenonOutline = [
		[cx - tenonLength / 2, cz - tenonWidth / 2],
		[cx + tenonLength / 2, cz - tenonWidth / 2],
		[cx + tenonLength / 2, cz + tenonWidth / 2],
		[cx - tenonLength / 2, cz + tenonWidth / 2]
	];
	const socket = {
		outline: tenonOutline,
		bottom: y - tenonDepth - groundRelief,
		top: y + .002
	};
	const recipe = structuredClone(frame.beams[receiverIndex].recipe);
	if (recipe.cuts.some((c) => machiningSeparation(socket, c) < minRest - 1e-9)) throw new Error("King-post mortise leaves insufficient cross-frame restwood");
	const top = Math.min(...outline.flatMap(([x, z]) => helm.faces.map((face, i) => roofPlaneHeight(face, x, z) - helm.layerOffsets[i])));
	if (top - y < helm.hipDepth + minRest) throw new Error("King-post has insufficient height for head connections");
	const headFaces = helm.hips.map(([, head], i) => {
		const angle = Math.PI / 8 + i * Math.PI / 4, u = [Math.cos(angle), Math.sin(angle)], n = [-u[1], u[0]];
		return {
			rafter: i,
			normal: u,
			center: [cx + a * u[0], cz + a * u[1]],
			endLine: [-1, 1].map((sign) => [cx + a * u[0] + sign * helm.hipWidth / 2 * n[0], cz + a * u[1] + sign * helm.hipWidth / 2 * n[1]]),
			roofDatum: head[1],
			jointStatus: "unresolved"
		};
	});
	recipe.cuts.push(socket);
	const postRecipe = {
		stocks: [{
			outline,
			bottom: y,
			top
		}, {
			outline: tenonOutline,
			bottom: y - tenonDepth,
			top: y + .002
		}],
		cuts: []
	};
	let post, receiver;
	try {
		post = {
			...machinedStock(postRecipe.stocks, postRecipe.cuts),
			recipe: postRecipe
		};
		receiver = {
			...machinedStock(recipe.stocks, recipe.cuts),
			recipe
		};
		return {
			post,
			receiver,
			frame: {
				...frame,
				beams: frame.beams.map((p, i) => i === receiverIndex ? receiver : p)
			},
			plan: {
				outline,
				tenonOutline,
				shoulders: subtractConvex(outline, tenonOutline),
				y,
				top,
				receiverIndex,
				tenonDepth,
				groundRelief,
				minRest,
				restBottom: frame.cross.y,
				headFaces,
				acrossFlats
			},
			limitations: "King-post foot geometry only. Eight head joints, bracing, ring-to-shaft bearings and structural sizing remain unresolved."
		};
	} catch (error) {
		post?.geometry.dispose();
		receiver?.geometry.dispose();
		throw error;
	}
}
function auditHelmKingPostFoot(model, post, beams, ring) {
	const p = model.plan, findings = [...auditHelmCrossFrame(model.frame, beams, ring).findings];
	const receiver = beams[p.receiverIndex], stock = verifiedMachinedStock(post), supportStock = receiver && verifiedMachinedStock(receiver);
	if (stock.issue || !supportStock || supportStock.issue) return {
		findings: [...findings, {
			kind: "helm-post-unverified-stock",
			issue: stock.issue || supportStock?.issue
		}],
		limitations: model.limitations
	};
	if (sweptStockCollisions(supportStock, stock, [0, 0])) findings.push({ kind: "helm-post-material-overlap" });
	const faces = (mesh, y, normalDirection, outline) => prepareFloorCoverage([mesh], y, {
		heightTolerance: 2e-6,
		normalDirection
	})({ outline });
	for (const [i, outline] of p.shoulders.entries()) {
		const above = faces(post, p.y, -1, outline), below = faces(receiver, p.y, 1, outline);
		if (!above.covered || !below.covered) findings.push({
			kind: "helm-post-shoulder-missing",
			shoulder: i,
			above,
			below
		});
	}
	const tip = faces(post, p.y - p.tenonDepth, -1, p.tenonOutline);
	const floor = faces(receiver, p.y - p.tenonDepth - p.groundRelief, 1, p.tenonOutline);
	const underside = faces(receiver, p.restBottom, -1, p.tenonOutline);
	if (!tip.covered || !floor.covered) findings.push({
		kind: "helm-post-ground-relief-invalid",
		tip,
		floor
	});
	const remaining = p.y - p.tenonDepth - p.groundRelief - p.restBottom;
	if (!underside.covered || remaining < p.minRest - 1e-9) findings.push({
		kind: "helm-post-restwood-invalid",
		underside,
		remaining
	});
	return {
		findings,
		shoulders: p.shoulders.length,
		remaining,
		groundRelief: p.groundRelief,
		limitations: model.limitations
	};
}

//#endregion
export { auditHelmCrossFrame, auditHelmFootSeats, auditHelmKingPostFoot, auditHelmRingLaps, auditTurretHelm, compileHelmCrossFrame, compileHelmFootSeats, compileHelmKingPostFoot, compileHelmRingLaps, compileTurretHelm, planHelmFootSeats, planHelmOnShaft, planTurretHelm };