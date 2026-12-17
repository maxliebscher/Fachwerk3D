import { orientedTriangleSignature as signature } from "./verifiedMachining.js";
import { spatialOverlapVolume, spatialRecipeFromMesh, spatialStock } from "./spatialStock.js";
import { actualTriangleFaceContacts, splitExactF32TriangleComponents } from "./actualTriangleShell.js";
import { orielRoofGeometry, roofPlaneHeight } from "./orielRoof.js";
import * as T from "three";

//#region ../src/gen/orielRoofAssembly.js
function fingerprintOrielWallClosure(value) {
	const text = JSON.stringify(value);
	let a = 2166136261, b = 2654435769, c = 2246822507, d = 3266489909;
	for (let i = 0; i < text.length; i++) {
		const ch = text.charCodeAt(i);
		a = Math.imul(a ^ ch, 16777619);
		b = Math.imul(b ^ ch, 1540483477);
		c = Math.imul(c ^ ch, 668265261);
		d = Math.imul(d ^ ch, 374761393);
	}
	return [
		a,
		b,
		c,
		d
	].map((v) => (v >>> 0).toString(16).padStart(8, "0")).join("") + `:${text.length}`;
}
function signatureOrielWallClosurePlan(plan) {
	return fingerprintOrielWallClosure({
		schema: plan.schema,
		before: plan.before,
		recipe: plan.recipe,
		rearZ: plan.rearZ,
		wallZ: plan.wallZ,
		cutters: plan.cutters,
		actualSignature: plan.actualSignature,
		nativePhysicalComponents: plan.nativePhysicalComponents,
		offcuts: plan.offcuts,
		rearSeal: plan.rearSeal
	});
}
function measureOrielBattenSeatArea(batten, rafter, normal) {
	return actualTriangleFaceContacts(batten, rafter, { planeToleranceM: 2e-6 }).filter((row) => new T.Vector3(...row.normal).dot(normal) < -.99999).reduce((area, row) => area + row.areaM2, 0);
}
function compileOrielClosureAtRoofSeam(recipe, cover, wallZ) {
	const cut = spatialStock(recipe, { physicalNativeComponents: true }), nativeComponents = cut.nativePhysicalComponents.components;
	if (nativeComponents.length === 1) return {
		recipe,
		compiled: cut
	};
	const pieces = splitExactF32TriangleComponents(cut.geometry).geometries;
	try {
		if (pieces.length !== nativeComponents.length) throw Error("Oriel closure component count changed in the actual cut boundary");
		const rows = pieces.map((geometry) => {
			const mesh = new T.Mesh(geometry, cover.material);
			return {
				mesh,
				bounds: new T.Box3().setFromObject(mesh, true),
				seamAreaM2: actualTriangleFaceContacts(mesh, cover, { planeToleranceM: 2e-6 }).filter((contact) => contact.normal[2] > .999999).reduce((area, contact) => area + contact.areaM2, 0)
			};
		});
		const joined = rows.filter((row) => row.seamAreaM2 > 1e-9), discarded = rows.filter((row) => row.seamAreaM2 <= 1e-9);
		if (joined.length !== 1 || discarded.some((row) => !(row.bounds.max.z < wallZ - 2e-6))) throw Error("Oriel closure requires one continuous body at the cover seam and detached offcuts wholly behind it");
		const retained = joined[0].mesh, retainedRecipe = spatialRecipeFromMesh(retained), compiled = spatialStock(retainedRecipe, { physicalNativeComponents: true });
		if (compiled.nativePhysicalComponents.components.length !== 1) {
			compiled.geometry.dispose();
			throw Error("Oriel closure changed its complete roof-connected component on emission");
		}
		return {
			recipe: retainedRecipe,
			compiled,
			offcuts: discarded.map(({ mesh, bounds }) => ({
				volumeM3: spatialOverlapVolume(mesh, mesh),
				rearZ: bounds.min.z,
				frontZ: bounds.max.z
			}))
		};
	} finally {
		for (const geometry of pieces) if (geometry !== cut.geometry) geometry.dispose();
		cut.geometry.dispose();
	}
}
function planOrielWallClosure(group) {
	group.updateMatrixWorld(true);
	const all = [];
	group.traverse((m) => {
		if (m.isMesh) all.push(m);
	});
	const cover = all.find((m) => m.userData.annexRoof && m.userData.kind === "ziegel"), plan = cover.userData.orielRoofPlan, wallZ = plan.R0[1], eaveY = plan.faces[0][0][1], ridgeY = plan.faces[0][2][1];
	const wall = all.filter((m) => !m.userData.oriel && [
		"stichbalken",
		"fuellholz",
		"knagge",
		"saumschwelle",
		"staender",
		"gefach"
	].includes(m.userData.kind)).filter((m) => {
		const b = new T.Box3().setFromObject(m);
		return b.max.x >= plan.P0[0] && b.min.x <= plan.P3[0] && b.max.y >= eaveY - plan.thickness && b.min.y <= ridgeY && b.max.z > wallZ - .15 && b.min.z < wallZ;
	});
	if (!wall.length) throw Error("No wall stock for roof closure");
	const wallOwnerFronts = /* @__PURE__ */ new Map();
	for (const mesh of wall) {
		const owner = mesh.userData.braceSourceId ?? mesh.userData.sourceOwner ?? mesh.name;
		if (!owner) throw Error("Roof closure wall body has no owner");
		const front = new T.Box3().setFromObject(mesh).max.z;
		wallOwnerFronts.set(owner, Math.max(wallOwnerFronts.get(owner) ?? -Infinity, front));
	}
	const rearZ = Math.min(...wallOwnerFronts.values()) - .005;
	const extend = (rear, front, y) => [
		rear[0] + (rearZ - rear[1]) * (front[0] - rear[0]) / (front[1] - rear[1]),
		y,
		rearZ
	], a = [
		plan.P0[0],
		eaveY,
		wallZ
	], b = [
		plan.R0[0],
		ridgeY,
		wallZ
	], c = [
		plan.R1[0],
		ridgeY,
		wallZ
	], d = [
		plan.P3[0],
		eaveY,
		wallZ
	], aa = extend(plan.P0, plan.P1, eaveY), dd = extend(plan.P3, plan.P2, eaveY), bb = extend(plan.R0, plan.P1, 0), cc = extend(plan.R1, plan.P2, 0);
	bb[1] = roofPlaneHeight(plan.faces[0], bb[0], rearZ);
	cc[1] = roofPlaneHeight(plan.faces[0], cc[0], rearZ);
	const body = new T.Mesh(orielRoofGeometry({
		faces: [
			[
				b,
				c,
				cc,
				bb
			],
			[
				a,
				b,
				bb,
				aa
			],
			[
				c,
				d,
				dd,
				cc
			]
		],
		thickness: plan.thickness
	})), before = spatialRecipeFromMesh(body), bounds = new T.Box3().setFromObject(body), cutters = all.filter((m) => !m.userData.oriel && [
		"stichbalken",
		"fuellholz",
		"knagge",
		"saumschwelle",
		"staender",
		"gefach",
		"bruestungsriegel"
	].includes(m.userData.kind)).filter((m) => bounds.intersectsBox(new T.Box3().setFromObject(m)) && spatialOverlapVolume(body, m) > 1e-9);
	const cutRecipe = cutters.length ? { difference: [before, { union: cutters.map(spatialRecipeFromMesh) }] } : before;
	let closure;
	try {
		closure = compileOrielClosureAtRoofSeam(cutRecipe, cover, wallZ);
	} finally {
		body.geometry.dispose();
	}
	const { recipe, compiled, offcuts } = closure, actual = new T.Mesh(compiled.geometry), collisions = [];
	for (const m of all) if (m.name !== "oriel-wall-closure" && !m.userData.orielWallClosurePlan && new T.Box3().setFromObject(actual).intersectsBox(new T.Box3().setFromObject(m))) {
		const volume = spatialOverlapVolume(actual, m);
		if (volume > 1e-9) collisions.push({
			id: m.name,
			kind: m.userData.kind,
			volume
		});
	}
	const seals = all.filter((mesh) => mesh.userData.orielWallRearSeal);
	if (seals.length > 1 || seals.length && seals[0].userData.floorIdx !== cover.userData.floorIdx) {
		actual.geometry.dispose();
		throw Error("Erker-Dachabschluss hat keinen eindeutigen Fugenkörper.");
	}
	const rearSeal = seals[0] && {
		id: seals[0].name,
		shape: fingerprintOrielWallClosure(spatialRecipeFromMesh(seals[0]).polyhedron)
	};
	const result = {
		schema: "oriel-wall-closure-plan-v1",
		before,
		recipe,
		rearZ,
		wallZ,
		cutters: cutters.map((m) => m.name),
		volume: compiled.volume,
		actualSignature: fingerprintOrielWallClosure(signature(compiled.geometry)),
		nativePhysicalComponents: compiled.nativePhysicalComponents,
		...offcuts ? { offcuts } : {},
		...rearSeal ? { rearSeal } : {},
		collisions,
		approved: false,
		limitation: "Actual closure interfaces and cutter census are checked by the production reader; drainage, fastening and rain-tightness remain unverified."
	};
	result.signature = signatureOrielWallClosurePlan(result);
	actual.geometry.dispose();
	return result;
}

//#endregion
export { fingerprintOrielWallClosure, measureOrielBattenSeatArea, planOrielWallClosure, signatureOrielWallClosurePlan };