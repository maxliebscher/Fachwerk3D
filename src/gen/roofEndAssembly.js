import { machinedStock } from "./machinedStock.js";
import * as T from "three";

//#region ../src/gen/roofEndAssembly.js
const point = (value) => new T.Vector3(...value);
const bounds = (mesh) => {
	mesh.updateWorldMatrix(true, false);
	return new T.Box3().setFromObject(mesh, true);
};
const vertices = (mesh) => {
	mesh.updateWorldMatrix(true, false);
	const p = mesh.geometry.attributes.position;
	return Array.from({ length: p.count }, (_, i) => new T.Vector3().fromBufferAttribute(p, i).applyMatrix4(mesh.matrixWorld));
};
function endpoints(mesh) {
	const { a, b } = mesh.userData;
	if (![a, b].every((v) => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite))) throw Error("Roof end needs actual authored beam endpoints: " + mesh.name);
	return [point(a), point(b)];
}
function normalAndPlane(mesh) {
	const [a, b] = endpoints(mesh), axis = b.sub(a).normalize(), normal = new T.Vector3(-axis.y, axis.x, 0);
	if (normal.y < 0) normal.negate();
	const projections = vertices(mesh).map((p) => p.dot(normal));
	return {
		normal,
		plane: Math.max(...projections),
		depth: Math.max(...projections) - Math.min(...projections)
	};
}
const yAt = (line, x, offset = 0) => (line.plane + offset - line.normal.x * x) / line.normal.y;
function intersection(first, second, offset) {
	const a = first.normal, b = second.normal, det = a.x * b.y - a.y * b.x;
	if (Math.abs(det) < .01) throw Error("The shared eave needs distinct steep and flat segments");
	const u = first.plane + offset, v = second.plane + offset;
	return [(u * b.y - a.y * v) / det, (a.x * v - u * b.x) / det];
}
function metricUv(mesh, a, b) {
	const axis = point(b).sub(point(a)).normalize(), reference = Math.abs(axis.z) < .9 ? new T.Vector3(0, 0, 1) : new T.Vector3(0, 1, 0), cross = reference.addScaledVector(axis, -reference.dot(axis)).normalize(), other = axis.clone().cross(cross), p = mesh.geometry.attributes.position, uv = [];
	mesh.updateWorldMatrix(true, false);
	for (let i = 0; i < p.count; i++) {
		const v = new T.Vector3().fromBufferAttribute(p, i).applyMatrix4(mesh.matrixWorld).sub(point(a));
		uv.push(v.dot(axis), v.dot(cross) + v.dot(other));
	}
	mesh.geometry.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
	mesh.userData.roofEndUv = {
		schema: "authored-beam-axis-metric-roof-end-v1",
		axis: axis.toArray(),
		origin: a.slice(),
		unitsPerWorldMetre: 1,
		crossSectionChart: "sum of the two section coordinates; shared indexed endcaps",
		inheritedSourceUvClaim: false
	};
}
function createSynchronousRoofProfileStock({ outline, z0, z1, cuts = [], material, axis, data = {}, convexParts = false }) {
	const points = outline.map((v) => new T.Vector2(...v)), stocks = T.ShapeUtils.triangulateShape(points, []).map((ids) => ({
		outline: ids.map((i) => outline[i].slice()),
		bottom: -z1,
		top: -z0
	})), cutRows = cuts.map((poly) => ({
		outline: poly.map((v) => v.slice()),
		bottom: -z1 - 1,
		top: -z0 + 1
	})), built = machinedStock(stocks, cutRows, { preserveSubgridCoordinates: true }), frame = new T.Matrix4().set(1, 0, 0, 0, 0, 0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1);
	built.geometry.applyMatrix4(frame);
	if (convexParts) {
		const owner = new T.Group();
		owner.name = data.label ?? "profiled-roof-owner";
		owner.userData = {
			...data,
			roofEndLogicalOwner: true,
			roofEndSourceProfile: {
				schema: "synchronous-xy-profile-z-extrusion-v1",
				outline: outline.map((v) => v.slice()),
				z0,
				z1,
				cuts: cuts.map((poly) => poly.map((v) => v.slice())),
				volumeM3: built.volume,
				physicalConvexPartCount: built.cells.length
			}
		};
		for (const [index, cell] of built.cells.entries()) {
			const part = machinedStock(cell, [], { preserveSubgridCoordinates: true });
			part.geometry.applyMatrix4(frame);
			const mesh = new T.Mesh(part.geometry, material);
			mesh.userData = {
				...data,
				roofEndLogicalOwnerUuid: owner.uuid,
				roofEndConvexPartIndex: index,
				roofEndSourceProfile: {
					schema: "synchronous-convex-xy-profile-z-extrusion-v1",
					outline: cell.outline.map((v) => v.slice()),
					z0: -cell.top,
					z1: -cell.bottom,
					volumeM3: part.volume
				}
			};
			if (axis) {
				mesh.userData.a = axis[0].slice();
				mesh.userData.b = axis[1].slice();
				metricUv(mesh, ...axis);
			}
			mesh.castShadow = true;
			mesh.receiveShadow = true;
			owner.add(mesh);
		}
		built.geometry.dispose();
		return owner;
	}
	const mesh = new T.Mesh(built.geometry, material);
	mesh.userData = {
		...data,
		roofEndSourceProfile: {
			schema: "synchronous-xy-profile-z-extrusion-v1",
			outline: outline.map((v) => v.slice()),
			z0,
			z1,
			cuts: cuts.map((poly) => poly.map((v) => v.slice())),
			volumeM3: built.volume
		}
	};
	if (axis) {
		mesh.userData.a = axis[0].slice();
		mesh.userData.b = axis[1].slice();
		metricUv(mesh, ...axis);
	}
	return mesh;
}
function prepareSynchronousMacroRoof({ kit, roofMeshes, xCenter, half, yBase, sparrenH, floorIdx, tileDepthM = .015, lathHeightM = .03 }) {
	const joists = kit.group.children.filter((m) => m.isMesh && m.userData.kind === "deckenbalken" && m.userData.floorIdx === floorIdx - 1 && !m.userData.turret && !m.userData.dormer), actualJoistTopY = Math.max(...joists.map((m) => bounds(m).max.y)), sides = {};
	if (!Number.isFinite(actualJoistTopY)) throw Error("The macro roof needs the actual upper joist top");
	for (const side of [-1, 1]) {
		const rafters = roofMeshes.filter((m) => m.userData.kind === "sparren" && !m.userData.label && endpoints(m).some((p) => side * (p.x - xCenter) > .1) && endpoints(m).every((p) => side * (p.x - xCenter) > -.1)), purlin = roofMeshes.find((m) => m.userData.kind === "fusspfette" && side * (bounds(m).getCenter(new T.Vector3()).x - xCenter) > 0);
		if (!rafters.length || !purlin) throw Error("The macro roof lost its actual rafter/purlin source family");
		const steep = normalAndPlane(rafters[0]), sourceEnds = endpoints(rafters[0]).sort((a, b) => a.y - b.y), inward = sourceEnds[1].clone().sub(sourceEnds[0]).normalize(), coverOutward = new T.Vector3(side * half, yBase - sourceEnds[1].y, 0).normalize(), flatAxis = new T.Vector3(coverOutward.x, coverOutward.y * .45, 0).normalize(), normal = new T.Vector3(-flatAxis.y, flatAxis.x, 0);
		if (normal.y < 0) normal.negate();
		const purlinX = bounds(purlin).getCenter(new T.Vector3()).x, headX = purlinX + inward.x * .45, head = [headX, yAt(steep, headX)], flat = {
			normal,
			plane: normal.dot(new T.Vector3(...head, 0))
		}, oldFoot = new T.Vector3(xCenter + side * half, yBase + sparrenH / 2, 0), oldRun = oldFoot.clone().sub(new T.Vector3(xCenter, sourceEnds[1].y + sparrenH / 2, 0)).normalize(), oldFlat = new T.Vector3(oldRun.x, oldRun.y * .45, 0).normalize(), toeX = oldFoot.x - oldRun.x * .45 + oldFlat.x * .71 + normal.x * .07, profile = (offset) => [
			[xCenter, yAt(steep, xCenter, offset)],
			intersection(steep, flat, offset),
			[toeX, yAt(flat, toeX, offset)]
		], plan = {
			side,
			midX: xCenter,
			steep,
			flat,
			head,
			purlin,
			purlinX,
			toeX,
			lathHeightM,
			tileDepthM,
			supportProfile: profile(0),
			innerProfile: profile(lathHeightM),
			outerProfile: profile(lathHeightM + tileDepthM),
			fasciaOuterX: toeX - side * .02,
			fasciaInnerX: toeX - side * .04,
			fasciaThicknessM: .02,
			kickerNoseDepthM: .07,
			kickerWidthM: .06,
			rafters: []
		};
		const pf = bounds(purlin), cut = [
			[pf.min.x, pf.min.y],
			[pf.max.x, pf.min.y],
			[pf.max.x, pf.max.y],
			[pf.min.x, pf.max.y]
		];
		for (const source of rafters) {
			const ends = endpoints(source).sort((a, b) => a.y - b.y), b = bounds(source), mesh = createSynchronousRoofProfileStock({
				outline: [
					[ends[0].x, yAt(steep, ends[0].x)],
					[ends[1].x, yAt(steep, ends[1].x)],
					[ends[1].x, yAt(steep, ends[1].x, -steep.depth)],
					[ends[0].x, yAt(steep, ends[0].x, -steep.depth)]
				],
				z0: b.min.z,
				z1: b.max.z,
				cuts: [cut],
				material: source.material,
				axis: ends.map((v) => v.toArray()),
				data: {
					...source.userData,
					macroRoofEnds: true,
					roofEndRole: "rafter-with-plumb-tail-ridge-and-purlin-seat",
					roofBearingPlane: { normal: steep.normal.toArray() }
				}
			});
			kit.group.remove(source);
			const pick = kit.pickables.indexOf(source);
			if (pick >= 0) kit.pickables.splice(pick, 1);
			kit.add(mesh, mesh.userData);
			plan.rafters.push(mesh);
		}
		sides[side] = plan;
	}
	return {
		schema: "synchronous-common-eave-gable-roof-plan-v1",
		sides,
		actualJoistTopY,
		sourceJoistUuids: joists.map((m) => m.uuid),
		wholeAssemblyApproved: false,
		capacityApproved: false
	};
}
function emitSynchronousMacroRoofKickers(kit, plan, material) {
	const toeX = plan.fasciaInnerX, toeY = yAt(plan.flat, toeX);
	for (const source of plan.rafters) {
		const ends = endpoints(source).sort((a, b) => a.y - b.y), footX = ends[0].x, z = ends[0].z, outline = [
			plan.head,
			[toeX, toeY],
			[toeX, toeY - plan.kickerNoseDepthM / plan.flat.normal.y],
			[footX, yAt(plan.steep, footX)],
			[plan.head[0], plan.head[1] - .002]
		], rafter = source.userData.roofEndSourceProfile.outline, mesh = createSynchronousRoofProfileStock({
			outline,
			z0: z - plan.kickerWidthM / 2,
			z1: z + plan.kickerWidthM / 2,
			cuts: [rafter],
			material,
			axis: [[
				toeX,
				toeY,
				z
			], [...plan.head, z]],
			data: {
				kind: "aufschiebling",
				roof: true,
				macroRoofEnds: true,
				roofEndRole: "common-profile-seated-kicker"
			}
		});
		kit.add(mesh, mesh.userData);
	}
}
function macroRoofFascia(kit, plan, z0, z1, material) {
	const x0 = plan.fasciaOuterX, x1 = plan.fasciaInnerX, bottom = yAt(plan.flat, x1) - plan.kickerNoseDepthM / plan.flat.normal.y, mesh = createSynchronousRoofProfileStock({
		outline: [
			[x0, yAt(plan.flat, x0, plan.lathHeightM)],
			[x1, yAt(plan.flat, x1, plan.lathHeightM)],
			[x1, bottom],
			[x0, bottom]
		],
		z0,
		z1,
		material,
		axis: [[
			(x0 + x1) / 2,
			bottom,
			z0
		], [
			(x0 + x1) / 2,
			bottom,
			z1
		]],
		data: {
			kind: "ortgang",
			label: "Traufbrett",
			roof: true,
			noPick: true,
			macroRoofEnds: true,
			roofEndRole: "complete-kicker-end-section-fascia"
		}
	});
	return kit.add(mesh, mesh.userData);
}
function emitSynchronousMacroWindboards(kit, plan, zEnds, material) {
	const offset = plan.lathHeightM + plan.tileDepthM - .19, low = [
		[plan.midX, yAt(plan.steep, plan.midX, offset)],
		intersection(plan.steep, plan.flat, offset),
		[plan.toeX, yAt(plan.flat, plan.toeX, offset)]
	];
	for (const zz of zEnds) {
		const z = zz + Math.sign(zz) * .03;
		for (let i = 0; i < 2; i++) {
			const mesh = createSynchronousRoofProfileStock({
				outline: [
					plan.outerProfile[i],
					plan.outerProfile[i + 1],
					low[i + 1],
					low[i]
				],
				z0: z - .03,
				z1: z + .03,
				material,
				axis: [[...plan.outerProfile[i], z], [...plan.outerProfile[i + 1], z]],
				data: {
					kind: "ortgang",
					label: "Windbrett",
					roof: true,
					noPick: true,
					macroRoofEnds: true,
					roofEndRole: i ? "flat-windboard" : "steep-windboard"
				}
			});
			kit.add(mesh, mesh.userData);
		}
	}
}
function planRoofEndAssembly({ actualHouse, side = -1, end = "front", kickRunM = .45 } = {}) {
	const root = actualHouse?.group ?? actualHouse;
	if (!root?.isObject3D || ![-1, 1].includes(side) || !["front", "back"].includes(end) || !(kickRunM > 0) || !Number.isFinite(kickRunM)) throw Error("Invalid actual roof-end demo input");
	root.updateWorldMatrix(true, true);
	const all = [];
	root.traverse((m) => {
		if (m.isMesh) all.push(m);
	});
	const mainSource = (m) => ![
		"turret",
		"dormer",
		"oriel",
		"annexRoof",
		"annex",
		"upperWalk"
	].some((role) => m.userData[role] === true), mainJoists = all.filter((m) => mainSource(m) && m.userData.kind === "deckenbalken" && Number.isInteger(m.userData.floorIdx) && m.userData.floorIdx >= 0), upperJoistFloorIdx = Math.max(...mainJoists.map((m) => m.userData.floorIdx)), mainGableFloorIdx = actualHouse?.cfgNorm?.floors?.length ?? upperJoistFloorIdx + 1, mainGableSills = all.filter((m) => mainSource(m) && m.userData.gableWall && m.userData.kind === "schwelle" && m.userData.floorIdx === mainGableFloorIdx).sort((a, b) => bounds(a).getCenter(new T.Vector3()).z - bounds(b).getCenter(new T.Vector3()).z);
	if (!Number.isInteger(mainGableFloorIdx) || mainGableFloorIdx < 1 || upperJoistFloorIdx !== mainGableFloorIdx - 1 || mainGableSills.length !== 2 || mainGableSills.some((m) => !m.material?.isMaterial) || !(bounds(mainGableSills[1]).getCenter(new T.Vector3()).z > bounds(mainGableSills[0]).getCenter(new T.Vector3()).z)) throw Error("The ordinary roof end needs its complete actual main-storey gable sill pair and upper joist datum");
	const roof = all.filter((m) => m.userData.roof && mainSource(m)), sign = end === "front" ? 1 : -1, rafters = roof.filter((m) => m.userData.kind === "sparren" && !["Obersparren", "Untersparren"].includes(m.userData.label) && endpoints(m).some((p) => side * p.x > .1) && endpoints(m).every((p) => side * p.x > -.1)).sort((a, b) => sign * (endpoints(b)[0].z - endpoints(a)[0].z)).slice(0, 2);
	if (rafters.length !== 2) throw Error("This bounded demo requires two actual ordinary gable-roof rafter stations");
	const midX = rafters.flatMap(endpoints).sort((a, b) => b.y - a.y)[0].x, purlin = roof.filter((m) => m.userData.kind === "fusspfette" && side * (bounds(m).getCenter(new T.Vector3()).x - midX) > 0)[0], cover = roof.filter((m) => m.userData.roofLayerRole === "covering-outer-face" && side * (bounds(m).getCenter(new T.Vector3()).x - midX) > 0).sort((a, b) => bounds(b).getSize(new T.Vector3()).x - bounds(a).getSize(new T.Vector3()).x)[0], oldKicker = roof.filter((m) => m.userData.kind === "aufschiebling" && side * (bounds(m).getCenter(new T.Vector3()).x - midX) > 0)[0], gableSill = mainGableSills[end === "front" ? 1 : 0], windboard = roof.find((m) => m.userData.label === "Windbrett" && side * bounds(m).getCenter(new T.Vector3()).x > 0), oldBatten = roof.find((m) => m.userData.kind === "dachlatte"), sheathing = cover?.userData.roofCoverStyle === "schiefer" ? roof.find((m) => m.userData.roofLayerRole === "closed-wood-sheathing" && m.userData.roofSide === side && m.userData.roofEndSourceProfile?.volumeM3 > 0) : null;
	if (![
		purlin,
		cover,
		oldKicker,
		gableSill,
		windboard,
		cover?.userData.roofCoverStyle === "schiefer" ? sheathing : oldBatten
	].every((m) => m?.material?.isMaterial)) throw Error("The actual roof-end source roster is incomplete");
	const steep = normalAndPlane(rafters[0]), [ka, kb] = endpoints(oldKicker), flatAxis = kb.sub(ka).normalize(), flatNormal = new T.Vector3(-flatAxis.y, flatAxis.x, 0);
	if (flatNormal.y < 0) flatNormal.negate();
	const purlinX = bounds(purlin).getCenter(new T.Vector3()).x, headX = purlinX + endpoints(rafters[0]).sort((a, b) => a.y - b.y)[1].sub(endpoints(rafters[0]).sort((a, b) => a.y - b.y)[0]).normalize().x * kickRunM, head = [headX, yAt(steep, headX)], flat = {
		normal: flatNormal,
		plane: flatNormal.dot(new T.Vector3(...head, 0))
	}, coverBounds = bounds(cover), toeX = side < 0 ? coverBounds.min.x : coverBounds.max.x, zOuter = sign > 0 ? coverBounds.max.z : coverBounds.min.z, stationZ = rafters.map((m) => endpoints(m)[0].z), zInner = sign > 0 ? bounds(rafters[1]).min.z : bounds(rafters[1]).max.z, z0 = Math.min(zInner, zOuter), z1 = Math.max(zInner, zOuter), lathHeightM = sheathing?.userData.modeledThicknessM ?? .03, lathWidthM = .05, tileDepthM = cover.userData.roofEnvelopeSeparationM ?? .015, courseSpacingM = sheathing ? null : oldBatten.userData.roofCourseMaxSpacingM ?? .15, roofProfile = (offset) => [
		[midX, yAt(steep, midX, offset)],
		intersection(steep, flat, offset),
		[toeX, yAt(flat, toeX, offset)]
	], sillBounds = bounds(gableSill), gableZ = sillBounds.getCenter(new T.Vector3()).z, joists = mainJoists.filter((m) => m.userData.floorIdx === mainGableFloorIdx - 1), joistTopY = Math.max(...joists.map((m) => bounds(m).max.y));
	if (!joists.length || !Number.isFinite(joistTopY)) throw Error("The gable sill needs its actual complete upper joist datum");
	const sillDy = joistTopY - sillBounds.min.y, targetSill = sillBounds.clone().translate(new T.Vector3(0, sillDy, 0)), floorDatum = {
		schema: "actual-upper-joist-floor-datum-v1",
		sourceMeshes: joists.slice(),
		actualTopY: joistTopY
	}, gableSillSection = {
		schema: "actual-joist-seated-gable-sill-section-v1",
		source: gableSill,
		floorDatum,
		sourceBounds: {
			min: sillBounds.min.toArray(),
			max: sillBounds.max.toArray()
		},
		targetBounds: {
			min: targetSill.min.toArray(),
			max: targetSill.max.toArray()
		},
		evolutionTranslation: [
			0,
			sillDy,
			0
		],
		heightM: sillBounds.getSize(new T.Vector3()).y,
		innerFace: {
			axis: "z",
			coordinate: sign > 0 ? targetSill.min.z : targetSill.max.z
		},
		outerFace: {
			axis: "z",
			coordinate: sign > 0 ? targetSill.max.z : targetSill.min.z
		},
		purlinInnerFace: {
			source: purlin,
			axis: "x",
			coordinate: side < 0 ? bounds(purlin).max.x : bounds(purlin).min.x
		},
		purlinOuterFace: {
			source: purlin,
			axis: "x",
			coordinate: side < 0 ? bounds(purlin).min.x : bounds(purlin).max.x
		}
	};
	return {
		schema: "actual-source-shared-roof-end-plan-v1",
		root,
		sourceRefs: [.../* @__PURE__ */ new Set([
			...rafters,
			purlin,
			cover,
			oldKicker,
			...mainGableSills,
			windboard,
			sheathing ?? oldBatten,
			...joists
		])],
		side,
		end,
		sign,
		rafters,
		purlin,
		cover,
		oldKicker,
		gableSill,
		windboard,
		oldBatten,
		...sheathing ? { sheathing } : {},
		steep,
		flat,
		head,
		midX,
		purlinX,
		toeX,
		z0,
		z1,
		zOuter,
		zInner,
		gableZ,
		stationZ,
		lathHeightM,
		lathWidthM,
		tileDepthM,
		courseSpacingM,
		dripOverhangM: .02,
		fasciaThicknessM: .02,
		fasciaOuterX: toeX - side * .02,
		fasciaInnerX: toeX - side * .04,
		floorDatum,
		gableSillSection,
		mainSourceSelection: {
			schema: "actual-main-roof-gable-upper-storey-sources-v1",
			mainGableFloorIdx,
			upperJoistFloorIdx,
			gableSillSourceUuids: mainGableSills.map((m) => m.uuid),
			upperJoistSourceUuids: joists.map((m) => m.uuid),
			excludedAnnexRoles: [
				"turret",
				"dormer",
				"oriel",
				"annexRoof",
				"annex",
				"upperWalk"
			]
		},
		supportProfile: roofProfile(0),
		innerProfile: roofProfile(lathHeightM),
		outerProfile: roofProfile(lathHeightM + tileDepthM),
		assumptions: [
			`The ${kickRunM} m eave transition is authored once on the measured rafter top face.`,
			"Existing flat-eave direction and covering extent are preserved; timber beneath is regenerated from that common section.",
			"This detached two-station macro demo is not a whole-roof or structural approval."
		],
		unresolved: ["Full-house integration, complete roof erection order and final wall/floor closure remain pending."]
	};
}

//#endregion
export { createSynchronousRoofProfileStock, emitSynchronousMacroRoofKickers, emitSynchronousMacroWindboards, macroRoofFascia, planRoofEndAssembly, prepareSynchronousMacroRoof };