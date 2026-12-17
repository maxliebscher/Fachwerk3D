import * as THREE from "three";

//#region ../src/gen/perimeterFill.js
const cross = (a, b, p) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
function clip(poly, a, b, inside) {
	const out = [];
	for (let i = 0; i < poly.length; i++) {
		const p = poly[i], q = poly[(i + 1) % poly.length], dp = cross(a, b, p), dq = cross(a, b, q);
		const ip = inside ? dp >= 0 : dp <= 0, iq = inside ? dq >= 0 : dq <= 0;
		if (ip) out.push(p);
		if (ip !== iq) {
			const f = dp / (dp - dq);
			out.push([p[0] + f * (q[0] - p[0]), p[1] + f * (q[1] - p[1])]);
		}
	}
	return out.filter((p, i) => {
		const q = out[(i + 1) % out.length];
		return Math.hypot(p[0] - q[0], p[1] - q[1]) > 1e-10;
	});
}
const area = (p) => Math.abs(p.reduce((s, a, i) => {
	const b = p[(i + 1) % p.length];
	return s + a[0] * b[1] - b[0] * a[1];
}, 0)) / 2;
function subtractConvex(poly, cutter, { boundLongSides = false } = {}) {
	const separates = (a, b) => a.some((p, i) => b.every((q) => cross(p, a[(i + 1) % a.length], q) <= 0));
	if (separates(poly, cutter) || separates(cutter, poly)) return [poly];
	let remainder = poly;
	const out = [];
	let edgeOrder;
	if (boundLongSides && cutter.length === 4) {
		const lengths = cutter.map((p, i) => Math.hypot(p[0] - cutter[(i + 1) % 4][0], p[1] - cutter[(i + 1) % 4][1]));
		if (Math.max(lengths[0], lengths[2]) < Math.min(lengths[1], lengths[3])) edgeOrder = [
			0,
			2,
			1,
			3
		];
		else if (Math.max(lengths[1], lengths[3]) < Math.min(lengths[0], lengths[2])) edgeOrder = [
			1,
			3,
			0,
			2
		];
	}
	for (let i = 0; i < cutter.length && remainder.length >= 3; i++) {
		const j = edgeOrder?.[i] ?? i, a = cutter[j], b = cutter[(j + 1) % cutter.length], piece = clip(remainder, a, b, false);
		if (piece.length >= 3 && area(piece) > 1e-9) out.push(piece);
		remainder = clip(remainder, a, b, true);
	}
	return out;
}
function intersectConvex(poly, cutter) {
	let result = poly;
	for (let i = 0; i < cutter.length && result.length >= 3; i++) result = clip(result, cutter[i], cutter[(i + 1) % cutter.length], true);
	return result.length >= 3 && area(result) > 1e-9 ? result : [];
}
function assertSharedXZSourceFrame(frame) {
	if (!frame || frame.schema !== "shared-floor-beam-xz-source-frame-v1" || !Number.isInteger(frame.floorIdx) || ![
		frame.x0,
		frame.x1,
		frame.z0,
		frame.z1
	].every(Number.isFinite) || !(frame.x1 > frame.x0 && frame.z1 > frame.z0) || !Array.isArray(frame.matrixWorld) || frame.matrixWorld.length !== 16 || !frame.matrixWorld.every(Number.isFinite)) throw new Error("Invalid shared floor-beam X/Z source frame " + String(frame?.schema ?? "missing-schema"));
	const expected = new THREE.Matrix4().set(frame.x1 - frame.x0, 0, 0, frame.x0, 0, 1, 0, 0, 0, 0, frame.z1 - frame.z0, frame.z0, 0, 0, 0, 1);
	if (expected.toArray().some((value, index) => value !== frame.matrixWorld[index])) throw new Error("Shared floor-beam X/Z frame does not match its exact Double endpoints");
	return expected;
}
function sharedXZDeckBeamAxis(mesh, box) {
	const data = mesh?.userData ?? {}, a = data.a, b = data.b;
	if (Array.isArray(a) && Array.isArray(b) && a.length === 3 && b.length === 3 && [...a, ...b].every(Number.isFinite) && Math.abs(a[2] - b[2]) <= 1e-12 && Math.abs(a[0] - b[0]) >= 1e-8) return {
		axisWorldZ: (a[2] + b[2]) / 2,
		axisSource: "authored-a-b",
		authoredA: a.slice(),
		authoredB: b.slice()
	};
	mesh?.updateWorldMatrix?.(true, false);
	const e = mesh?.matrixWorld?.elements;
	if (!mesh?.isMesh || !box?.isBox3 || box.isEmpty() || !e || ![
		...e,
		...box.min.toArray(),
		...box.max.toArray()
	].every(Number.isFinite) || [
		1,
		2,
		4,
		6,
		8,
		9,
		11
	].some((index) => e[index] !== 0) || !(box.max.x - box.min.x > box.max.z - box.min.z && box.max.z > box.min.z)) return null;
	return {
		axisWorldZ: box.min.z + (box.max.z - box.min.z) / 2,
		axisSource: "axis-aligned-actual-bounds-center",
		authoredA: null,
		authoredB: null
	};
}
function deriveSharedXZSourceFrame(members, floorIdx) {
	if (!Array.isArray(members) || !Number.isInteger(floorIdx) || floorIdx < 0) throw new Error("Shared floor X/Z source frame needs an actual member roster and floor index");
	const frameBeams = members.filter((mesh) => mesh?.isMesh && mesh.userData.kind === "deckenbalken" && mesh.userData.floorIdx === floorIdx && !mesh.userData.oriel);
	const rows = [];
	for (const mesh of frameBeams) {
		const data = mesh.userData;
		mesh.updateWorldMatrix(true, false);
		const box = new THREE.Box3().setFromObject(mesh, true);
		if (box.isEmpty() || ![...box.min.toArray(), ...box.max.toArray()].every(Number.isFinite)) throw new Error("Shared floor X/Z source frame has an invalid actual deck-beam bound " + mesh.uuid);
		const axis = sharedXZDeckBeamAxis(mesh, box);
		if (!axis) throw new Error("Shared floor X/Z source frame requires an authored or axis-aligned actual deck-beam axis " + JSON.stringify({
			uuid: mesh.uuid,
			kind: data.kind,
			floorIdx: data.floorIdx,
			a: data.a ?? null,
			b: data.b ?? null,
			joineryKey: data.joineryKey ?? null,
			tenonConnection: data.tenonConnection ?? null,
			hasMachiningPlan: !!data.machiningPlan,
			boundsMin: box.min.toArray(),
			boundsMax: box.max.toArray(),
			matrixWorld: mesh.matrixWorld.toArray()
		}));
		rows.push({
			mesh,
			box,
			...axis
		});
	}
	if (rows.length < 2) throw new Error("Shared floor X/Z source frame needs the actual front and back deck-beams");
	const backZ = Math.min(...rows.map((row) => row.axisWorldZ)), frontZ = Math.max(...rows.map((row) => row.axisWorldZ));
	if (!(frontZ > backZ)) throw new Error("Shared floor X/Z source frame has no positive front-to-back span");
	const backRows = rows.filter((row) => row.axisWorldZ === backZ), frontRows = rows.filter((row) => row.axisWorldZ === frontZ), x0 = Math.min(...rows.map((row) => row.box.min.x)), x1 = Math.max(...rows.map((row) => row.box.max.x)), z0 = Math.min(...backRows.map((row) => row.box.min.z)), z1 = Math.max(...frontRows.map((row) => row.box.max.z));
	if (!(x1 > x0 && z1 > z0) || ![
		x0,
		x1,
		z0,
		z1
	].every(Number.isFinite)) throw new Error("Shared floor X/Z source frame is not a positive actual outer-beam rectangle");
	const matrix = new THREE.Matrix4().set(x1 - x0, 0, 0, x0, 0, 1, 0, 0, 0, 0, z1 - z0, z0, 0, 0, 0, 1);
	const sourceBindings = rows.map((row) => Object.freeze({
		uuid: row.mesh.uuid,
		geometryUuid: row.mesh.geometry.uuid,
		kind: row.mesh.userData.kind,
		floorIdx: row.mesh.userData.floorIdx,
		axisWorldZ: row.axisWorldZ,
		axisSource: row.axisSource,
		authoredA: row.authoredA,
		authoredB: row.authoredB,
		matrixWorld: row.mesh.matrixWorld.toArray(),
		actualBoundsMin: row.box.min.toArray(),
		actualBoundsMax: row.box.max.toArray()
	}));
	return Object.freeze({
		schema: "shared-floor-beam-xz-source-frame-v1",
		floorIdx,
		x0,
		x1,
		z0,
		z1,
		matrixWorld: matrix.toArray(),
		sourceBoundsFrom: "Complete precise world bounds of the actual current floor deck-beam roster; bounds define shared per-part scales and are not used as output transforms.",
		sourceBindings: Object.freeze(sourceBindings)
	});
}
const sharedXZBaseSignature = (frame) => JSON.stringify({
	schema: frame.schema,
	floorIdx: frame.floorIdx,
	x0: frame.x0,
	x1: frame.x1,
	z0: frame.z0,
	z1: frame.z1,
	matrixWorld: frame.matrixWorld,
	sourceBindings: frame.sourceBindings
});
function assertSharedXZPartSourceFrame(frame) {
	if (!frame || frame.schema !== "shared-floor-beam-xz-part-source-frame-v1" || !Number.isInteger(frame.floorIdx) || typeof frame.baseFrameSignature !== "string" || !Array.isArray(frame.originXZ) || frame.originXZ.length !== 2 || !frame.originXZ.every(Number.isFinite) || !Array.isArray(frame.scaleXZ) || frame.scaleXZ.length !== 2 || !frame.scaleXZ.every((value) => Number.isFinite(value) && value > 0) || !Array.isArray(frame.matrixWorld) || frame.matrixWorld.length !== 16 || !frame.matrixWorld.every(Number.isFinite) || !frame.anchor || !["actual-axis-parallel-member-face", "shortest-outline-edge"].includes(frame.anchor.kind)) throw new Error("Invalid shared per-part floor-beam X/Z source frame");
	const expected = new THREE.Matrix4().set(frame.scaleXZ[0], 0, 0, frame.originXZ[0], 0, 1, 0, 0, 0, 0, frame.scaleXZ[1], frame.originXZ[1], 0, 0, 0, 1);
	if (expected.toArray().some((value, index) => value !== frame.matrixWorld[index])) throw new Error("Shared per-part X/Z frame does not match its exact Double origin and scale");
	return expected;
}
function deriveSharedXZPartSourceFrame(baseFrame, outline, members = []) {
	assertSharedXZSourceFrame(baseFrame);
	if (!Array.isArray(outline) || outline.length < 3 || outline.some((point) => !Array.isArray(point) || point.length !== 2 || !point.every(Number.isFinite)) || !Array.isArray(members)) throw new Error("Shared per-part X/Z frame needs a complete planar source outline and actual member roster");
	let shortest = null;
	for (let index = 0; index < outline.length; index++) {
		const a = outline[index], b = outline[(index + 1) % outline.length], length = Math.hypot(b[0] - a[0], b[1] - a[1]);
		if (length > 0 && (!shortest || length < shortest.length)) shortest = {
			a,
			b,
			length,
			index
		};
	}
	if (!shortest) throw new Error("Shared per-part X/Z source outline has no positive edge");
	const candidates = [];
	for (const mesh of members) {
		if (!mesh?.isMesh || ![
			"deckenbalken",
			"wechselbalken",
			"stichbalken",
			"gratstichbalken",
			"wechsel",
			"fuellholz",
			"raehm",
			"schwelle",
			"randwechsel",
			"turm-randwechsel"
		].includes(mesh.userData?.kind) && !mesh.userData?.turretJoistPlan && !mesh.userData?.turretReturnPlan && !mesh.userData?.turretSidePlan && !mesh.userData?.turretOuterPlan && !mesh.userData?.turretGratPlan && !mesh.userData?.turretRimPlan) continue;
		mesh.updateWorldMatrix(true, false);
		const box = new THREE.Box3().setFromObject(mesh, true);
		if (box.isEmpty()) continue;
		for (const axis of [0, 1]) for (const plane of axis === 0 ? [box.min.x, box.max.x] : [box.min.z, box.max.z]) for (let index = 0; index < outline.length; index++) {
			const a = outline[index], b = outline[(index + 1) % outline.length];
			if (a[axis] !== plane || b[axis] !== plane) continue;
			const tangent = axis === 0 ? 1 : 0, lo = Math.max(Math.min(a[tangent], b[tangent]), axis === 0 ? box.min.z : box.min.x), length = Math.min(Math.max(a[tangent], b[tangent]), axis === 0 ? box.max.z : box.max.x) - lo;
			if (!(length > 0)) continue;
			candidates.push({
				mesh,
				axis,
				plane,
				edgeIndex: index,
				length,
				edgeWorld: [a.slice(), b.slice()],
				matrixWorld: mesh.matrixWorld.toArray(),
				geometryUuid: mesh.geometry.uuid,
				kind: mesh.userData?.kind ?? null,
				actualBoundsMin: box.min.toArray(),
				actualBoundsMax: box.max.toArray()
			});
		}
	}
	candidates.sort((a, b) => b.length - a.length || String(a.mesh.uuid).localeCompare(String(b.mesh.uuid)) || a.axis - b.axis || a.edgeIndex - b.edgeIndex);
	const chosen = candidates[0] ?? null, origin = shortest.a.slice();
	if (chosen) origin[chosen.axis] = chosen.plane;
	const anchor = chosen ? {
		kind: "actual-axis-parallel-member-face",
		sourceUuid: chosen.mesh.uuid,
		geometryUuid: chosen.geometryUuid,
		sourceKind: chosen.kind,
		axis: chosen.axis,
		planeWorld: chosen.plane,
		edgeIndex: chosen.edgeIndex,
		edgeWorld: chosen.edgeWorld,
		sourceMatrixWorld: chosen.matrixWorld,
		actualBoundsMin: chosen.actualBoundsMin,
		actualBoundsMax: chosen.actualBoundsMax
	} : {
		kind: "shortest-outline-edge",
		edgeIndex: shortest.index,
		edgeWorld: [shortest.a.slice(), shortest.b.slice()],
		lengthM: shortest.length
	};
	const matrix = new THREE.Matrix4().set(baseFrame.x1 - baseFrame.x0, 0, 0, origin[0], 0, 1, 0, 0, 0, 0, baseFrame.z1 - baseFrame.z0, origin[1], 0, 0, 0, 1), part = Object.freeze({
		schema: "shared-floor-beam-xz-part-source-frame-v1",
		floorIdx: baseFrame.floorIdx,
		baseFrameSignature: sharedXZBaseSignature(baseFrame),
		originXZ: Object.freeze(origin),
		scaleXZ: Object.freeze([baseFrame.x1 - baseFrame.x0, baseFrame.z1 - baseFrame.z0]),
		matrixWorld: Object.freeze(matrix.toArray()),
		anchor: Object.freeze(anchor)
	});
	assertSharedXZPartSourceFrame(part);
	return part;
}
function sharedXZLocalPoint([x, z], frame) {
	if (frame?.schema === "shared-floor-beam-xz-part-source-frame-v1") {
		assertSharedXZPartSourceFrame(frame);
		return [(x - frame.originXZ[0]) / frame.scaleXZ[0], (z - frame.originXZ[1]) / frame.scaleXZ[1]];
	}
	assertSharedXZSourceFrame(frame);
	return [(x - frame.x0) / (frame.x1 - frame.x0), (z - frame.z0) / (frame.z1 - frame.z0)];
}
function sharedXZLocalOutline(poly, frame) {
	return poly.map((point) => sharedXZLocalPoint(point, frame));
}
function buildSharedXZExtrudedPolygon(poly, y, height, frame) {
	const worldShape = new THREE.Shape(poly.map(([x, z]) => new THREE.Vector2(x, z))), localOutline = sharedXZLocalOutline(poly, frame), localShape = new THREE.Shape(localOutline.map(([x, z]) => new THREE.Vector2(x, z))), options = {
		depth: height,
		bevelEnabled: false
	}, local = new THREE.ExtrudeGeometry(localShape, options), reference = new THREE.ExtrudeGeometry(worldShape, options);
	local.rotateX(Math.PI / 2);
	local.translate(0, y + height, 0);
	reference.rotateX(Math.PI / 2);
	reference.translate(0, y + height, 0);
	const a = local.attributes.position, b = reference.attributes.position, indexA = local.index, indexB = reference.index, groupsMatch = JSON.stringify(local.groups) === JSON.stringify(reference.groups), indicesMatch = !indexA && !indexB || indexA && indexB && indexA.count === indexB.count && indexA.array.length === indexB.array.length && indexA.array.every((value, i) => value === indexB.array[i]);
	if (!a || !b || a.count !== b.count || !groupsMatch || !indicesMatch || local.drawRange.start !== reference.drawRange.start || local.drawRange.count !== reference.drawRange.count) {
		local.dispose();
		reference.dispose();
		throw new Error("Shared floor-beam X/Z source frame changed the perimeter-fill surface topology");
	}
	const localUv = local.getAttribute("uv"), worldUv = reference.getAttribute("uv");
	if (!localUv || !worldUv || localUv.count !== worldUv.count) {
		local.dispose();
		reference.dispose();
		throw new Error("Shared floor-beam X/Z source frame cannot preserve the perimeter-fill UV field");
	}
	local.setAttribute("uv", worldUv.clone());
	local.computeBoundingBox();
	local.computeBoundingSphere();
	reference.dispose();
	return local;
}
function buildPerimeterFill(kit, { x0, x1, z0, z1, depth, y, height, members, beamWidth, material, floorIdx, sharedXZSourceFrame = null }) {
	const sharedFrame = sharedXZSourceFrame ? assertSharedXZSourceFrame(sharedXZSourceFrame) : null;
	if (sharedFrame && sharedXZSourceFrame.floorIdx !== floorIdx) throw new Error("Shared perimeter-fill frame belongs to a different floor");
	const rect = (a, b, c, d) => [
		[a, c],
		[b, c],
		[b, d],
		[a, d]
	];
	const strips = [
		["front", rect(x0, x1, z1 - depth, z1)],
		["back", rect(x0, x1, z0, z0 + depth)],
		["left", rect(x0, x0 + depth, z0 + depth, z1 - depth)],
		["right", rect(x1 - depth, x1, z0 + depth, z1 - depth)]
	];
	const cuts = members.filter((m) => m.userData.a && m.userData.b).map((m) => {
		if (m.userData.turretGratPlan) return m.userData.turretGratPlan.outline;
		if (m.userData.turretSidePlan) return m.userData.turretSidePlan.outline;
		if (m.userData.turretOuterPlan) return m.userData.turretOuterPlan.outline;
		const a = m.userData.a, b = m.userData.b, dx = b[0] - a[0], dz = b[2] - a[2], len = Math.hypot(dx, dz);
		const nx = -dz / len * beamWidth / 2, nz = dx / len * beamWidth / 2;
		return [
			[a[0] + nx, a[2] + nz],
			[a[0] - nx, a[2] - nz],
			[b[0] - nx, b[2] - nz],
			[b[0] + nx, b[2] + nz]
		];
	});
	for (const [wallId, strip] of strips) {
		let pieces = [strip];
		for (const cut of cuts) pieces = pieces.flatMap((poly) => subtractConvex(poly, cut));
		for (const poly of pieces) {
			let geometry, mesh;
			if (sharedFrame) {
				const partFrame = deriveSharedXZPartSourceFrame(sharedXZSourceFrame, poly, members);
				geometry = buildSharedXZExtrudedPolygon(poly, y, height, partFrame);
				mesh = new THREE.Mesh(geometry, material);
				mesh.matrixAutoUpdate = false;
				mesh.matrix.fromArray(partFrame.matrixWorld);
				mesh.matrixWorldNeedsUpdate = true;
				mesh.userData.sharedXZSourceFrame = partFrame;
			} else {
				const shape = new THREE.Shape(poly.map(([x, z]) => new THREE.Vector2(x, z)));
				geometry = new THREE.ExtrudeGeometry(shape, {
					depth: height,
					bevelEnabled: false
				});
				geometry.rotateX(Math.PI / 2);
				geometry.translate(0, y + height, 0);
				mesh = new THREE.Mesh(geometry, material);
			}
			kit.add(mesh, {
				kind: "fuellholz",
				label: "Zugeschnittenes Füllholz",
				floorIdx,
				ceilingOf: floorIdx,
				wallId,
				noPick: true,
				perimeterFillSourcePlanes: {
					schema: "perimeter-fill-emitted-height-v1",
					floorIdx,
					wallId,
					bottom: y,
					top: y + height,
					heightM: height
				}
			});
		}
	}
}

//#endregion
export { assertSharedXZPartSourceFrame, assertSharedXZSourceFrame, buildPerimeterFill, deriveSharedXZPartSourceFrame, deriveSharedXZSourceFrame, intersectConvex, sharedXZDeckBeamAxis, sharedXZLocalOutline, sharedXZLocalPoint, subtractConvex };