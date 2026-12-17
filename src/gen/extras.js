import { BuildKit, cellX, kit_exports, makeWallSpace } from "./kit.js";
import { buildPerimeterFill, subtractConvex } from "./perimeterFill.js";
import { machinedStock } from "./machinedStock.js";
import { buildPostBornePentRoof } from "./pentRoof.js";
import { planJoistOpenings } from "./joistOpenings.js";
import { authorTurretCommonDatumSource, bindOrielFacadeStub, orielFloorGeometry, orielPlinthOutline, orielRunSpan, orielSection, orielSideFill, orielSlopedPlinthGeometry, planOrielBraces, planOrielStorey, selectOrielReceiver, sourceFloat32HalfUlp, sourceFloat64HalfUlp } from "./orielPlan.js";
import { floorCoverage, prepareFloorCoverage } from "./floorCoverage.js";
import { orielBattenGeometries, orielHipGeometry, orielLayerOffsets, orielRequiredRise, orielRoofGeometry, planOrielRoof, planOrielWallRafter, roofPlaneHeight } from "./orielRoof.js";
import { patternSegments } from "../core/patterns.js";
import { addWindow, windowShape } from "./openings.js";
import { assertSharedFloorYSourceRetirementAllowed } from "./floors.js";
import { applyStairFlightEndSeats, bindReturnStairSeats, buildReturnStairHeadReceiver, compileReturnStairFlight, compileStairFlightEndSeats, planStairFlightEndSeats } from "./stairFootSeats.js";
import { resolveTurretStoreys } from "../core/params.js";
import { exposedFacetIntervals, planTurretBrace, planTurretFloors, planTurretFrontJoists, planTurretGrat, planTurretOuterJoist, planTurretRim, planTurretShaftRing, planTurretSideJoist } from "./turretPlan.js";
import { auditAssembly } from "./assemblyAudit.js";
import { buildMacroReturnOpeningGuard, buildMacroStairGuards } from "./stairGuard.js";
import * as THREE from "three";

//#region ../src/gen/extras.js
function currentLocalMatrix(mesh) {
	return mesh.matrixAutoUpdate ? new THREE.Matrix4().compose(mesh.position, mesh.quaternion, mesh.scale) : mesh.matrix.clone();
}
function macroWallBeamSource(mesh) {
	const data = mesh.userData ?? {}, a = data.a, b = data.b;
	if (!mesh?.isMesh || data.merged === true || !Array.isArray(a) || !Array.isArray(b) || a.length !== 3 || b.length !== 3 || ![...a, ...b].every(Number.isFinite) || Math.abs(a[1] - b[1]) > 1e-9) return null;
	const matrix = currentLocalMatrix(mesh);
	return {
		mesh,
		id: mesh.uuid,
		kind: data.kind,
		label: data.label ?? null,
		wallId: data.wallId,
		a: a.slice(),
		b: b.slice(),
		datumY: (a[1] + b[1]) / 2,
		heightM: new THREE.Vector3().setFromMatrixColumn(matrix, 1).length(),
		depthM: new THREE.Vector3().setFromMatrixColumn(matrix, 2).length()
	};
}
function collectMacroTurretHouseBands(kit, floorMeta, floorIdx, side) {
	const floor = floorMeta[floorIdx];
	const wallIds = ["front", side === "right" ? "right" : "left"], lowerKind = floorIdx === 0 ? "schwelle" : "saumschwelle";
	const relevant = kit.group.children.filter((mesh) => mesh.isMesh && mesh.userData?.floorIdx === floorIdx && ![
		"turret",
		"oriel",
		"dormer",
		"roof",
		"gableWall",
		"annexRoof"
	].some((key) => mesh.userData?.[key] === true) && wallIds.includes(mesh.userData?.wallId));
	const makeBand = (kind, candidates) => {
		const sources = candidates.map(macroWallBeamSource).filter(Boolean).filter((row) => row.kind === kind);
		const byWall = Object.fromEntries(wallIds.map((wallId) => [wallId, sources.filter((row) => row.wallId === wallId)]));
		const missingWalls = wallIds.filter((wallId) => !byWall[wallId].length);
		if (missingWalls.length) throw new Error(`Macro turret attachment needs actual ${kind} receiver meshes on ${missingWalls.join("/")} at floorIdx ${floorIdx}.`);
		const datumY = sources[0].datumY, heightM = sources[0].heightM, depthM = sources[0].depthM;
		if (!(heightM > 0 && depthM > 0) || sources.some((row) => row.datumY !== datumY || row.heightM !== heightM || row.depthM !== depthM)) throw new Error(`Macro turret attachment found mismatched actual ${kind} receiver datums or sections at floorIdx ${floorIdx}.`);
		if (datumY < floor.y0 || datumY > floor.y0 + floor.h) throw new Error(`Macro turret ${kind} receiver lies outside the current floorMeta story at floorIdx ${floorIdx}.`);
		return {
			kind,
			datumY,
			heightM,
			depthM,
			sourceRows: sources
		};
	};
	const lowerCandidates = relevant.filter((mesh) => mesh.userData.kind === lowerKind);
	const upperCandidates = relevant.filter((mesh) => mesh.userData.kind === "raehm");
	if (relevant.some((mesh) => mesh.userData.merged === true && [lowerKind, "raehm"].includes(mesh.userData.kind))) throw new Error(`Macro turret attachment requires individual current wall-frame sources at floorIdx ${floorIdx}.`);
	return {
		floorIdx,
		side,
		wallIds,
		floor: {
			w: floor.w,
			d: floor.d,
			y0: floor.y0,
			h: floor.h
		},
		lower: makeBand(lowerKind, lowerCandidates),
		upper: makeBand("raehm", upperCandidates)
	};
}
function postSourceAt(kit, floorIdx, x, z) {
	return kit.group.children.filter((mesh) => {
		const d = mesh.userData ?? {}, a = d.a, b = d.b;
		return mesh.isMesh && d.merged !== true && d.turret !== true && d.floorIdx === floorIdx && [
			"eckstaender",
			"bundstaender",
			"staender"
		].includes(d.kind) && Array.isArray(a) && Array.isArray(b) && a.length === 3 && b.length === 3 && Math.abs(a[0] - b[0]) <= 1e-9 && Math.abs(a[2] - b[2]) <= 1e-9 && Math.abs(a[0] - x) <= 1e-8 && Math.abs(a[2] - z) <= 1e-8;
	});
}
function actualHousePostOwnersNear(kit, floorIdx, x, z, postWidth, bottomY, topY) {
	return kit.group.children.filter((mesh) => {
		const data = mesh.userData ?? {}, a = data.a, b = data.b;
		if (!mesh.isMesh || data.merged === true || data.turret === true || data.floorIdx !== floorIdx || ![
			"eckstaender",
			"bundstaender",
			"staender"
		].includes(data.kind) || !Array.isArray(a) || !Array.isArray(b) || a.length !== 3 || b.length !== 3 || Math.abs(a[0] - b[0]) > 1e-9 || Math.abs(a[2] - b[2]) > 1e-9) return false;
		const matrix = currentLocalMatrix(mesh), axes = [
			0,
			1,
			2
		].map((axis) => new THREE.Vector3().setFromMatrixColumn(matrix, axis));
		const halfX = axes.reduce((sum, axis) => sum + Math.abs(axis.x), 0) / 2;
		const halfY = axes.reduce((sum, axis) => sum + Math.abs(axis.y), 0) / 2;
		const halfZ = axes.reduce((sum, axis) => sum + Math.abs(axis.z), 0) / 2;
		const centerX = (a[0] + b[0]) / 2, centerZ = (a[2] + b[2]) / 2;
		const sourceBottom = Math.min(a[1], b[1]) - halfY, sourceTop = Math.max(a[1], b[1]) + halfY;
		return Math.abs(centerX - x) <= halfX + postWidth / 2 && Math.abs(centerZ - z) <= halfZ + postWidth / 2 && Math.min(sourceTop, topY) >= Math.max(sourceBottom, bottomY);
	});
}
function ensureMacroTurretEndJambs(kit, { cfg, floorMeta, floorIdx, side, t, mats }) {
	const passages = (kit.group.userData.turretPassages ?? []).filter((row) => row?.side === side && row.floorIdx === floorIdx);
	if (passages.length !== 1) throw new Error(`Macro turret attachment requires one actual ${side} passage source at floorIdx ${floorIdx}.`);
	const passage = passages[0], floor = floorMeta[floorIdx];
	if (cfg.floors[floorIdx]?.material === "stone" || cfg.floors[floorIdx]?.style === "stein_bogen") throw new Error(`Macro turret end jambs cannot be synthesized into a masonry house wall at floorIdx ${floorIdx}.`);
	const frontSpace = makeWallSpace([
		-floor.w / 2,
		floor.y0,
		floor.d / 2
	], [
		1,
		0,
		0
	], [
		0,
		0,
		1
	]);
	const cornerX = passage.corner - floor.w / 2, jambX = passage.jambCenter - floor.w / 2, wallZ = passage.wallZ;
	const ensure = (role, x, width, height, lowerY, upperY, kind, label) => {
		const owners = postSourceAt(kit, floorIdx, x, wallZ);
		if (owners.length > 1) throw new Error(`Macro turret ${role} matches more than one current house post at floorIdx ${floorIdx}.`);
		if (owners.length === 1) {
			const matrix = currentLocalMatrix(owners[0]);
			return {
				role,
				status: "reused-actual-house-source",
				sourceId: owners[0].uuid,
				sectionM: [new THREE.Vector3().setFromMatrixColumn(matrix, 1).length(), new THREE.Vector3().setFromMatrixColumn(matrix, 2).length()]
			};
		}
		if (kit.group.children.some((mesh) => mesh.isMesh && mesh.userData?.merged === true && mesh.userData?.floorIdx === floorIdx && [
			"eckstaender",
			"bundstaender",
			"staender"
		].includes(mesh.userData?.kind))) throw new Error(`Macro turret cannot determine whether ${role} is already present in a batched house source.`);
		const a = frontSpace.toWorld(x + floor.w / 2, lowerY, 0), b = frontSpace.toWorld(x + floor.w / 2, upperY, 0);
		return {
			role,
			status: "added-from-actual-passage-datum",
			sourceId: kit.beam(a, b, width, height, mats.timber, {
				kind,
				label,
				floorIdx,
				wallId: "front",
				turretAttachmentEndJamb: true
			}).uuid,
			sectionM: [height, width]
		};
	};
	const corner = ensure("house-corner-end-jamb", cornerX, t * 1.15, t * 1.15, t, floor.h - t, "eckstaender", "Turm-Anschluss-Eckständer");
	const passageTop = passage.y0 + passage.height + t / 2;
	return {
		passage,
		jambs: [corner, ensure("passage-end-jamb", jambX, passage.jambWidth, t, t, passageTop, "staender", "Turm-Durchgangspfosten")]
	};
}
function beamSectionPadding(a, b, width, height, upHint = null) {
	const direction = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
	if (direction.lengthSq() < 1e-20) return {
		x: width / 2,
		z: width / 2
	};
	direction.normalize();
	const up = upHint ? new THREE.Vector3(...upHint) : Math.abs(direction.y) > .9 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(0, 1, 0);
	const widthAxis = new THREE.Vector3().crossVectors(direction, up).normalize();
	if (widthAxis.lengthSq() < 1e-20) return {
		x: width / 2,
		z: width / 2
	};
	const heightAxis = new THREE.Vector3().crossVectors(widthAxis, direction).normalize();
	return {
		x: (Math.abs(widthAxis.x) * width + Math.abs(heightAxis.x) * height) / 2,
		z: (Math.abs(widthAxis.z) * width + Math.abs(heightAxis.z) * height) / 2
	};
}
function lineOutsideHouseFrame(a, b, floor, padding) {
	let enter = 0, leave = 1, enterFace = null, leaveFace = null;
	for (const row of [{
		axis: 0,
		half: floor.w / 2 + padding.x,
		low: "left",
		high: "right"
	}, {
		axis: 2,
		half: floor.d / 2 + padding.z,
		low: "back",
		high: "front"
	}]) {
		const delta = b[row.axis] - a[row.axis];
		if (Math.abs(delta) <= 1e-14) {
			if (Math.abs(a[row.axis]) > row.half + 1e-10) return {
				intervals: [{
					t: [0, 1],
					a: a.slice(),
					b: b.slice()
				}],
				crossings: []
			};
			if (Math.abs(a[row.axis]) >= row.half - 1e-10) continue;
			continue;
		}
		const tLow = (-row.half - a[row.axis]) / delta, tHigh = (row.half - a[row.axis]) / delta;
		const thisEnter = Math.min(tLow, tHigh), thisLeave = Math.max(tLow, tHigh);
		const thisEnterFace = tLow <= tHigh ? row.low : row.high;
		const thisLeaveFace = tLow <= tHigh ? row.high : row.low;
		if (thisEnter > enter) {
			enter = thisEnter;
			enterFace = thisEnterFace;
		}
		if (thisLeave < leave) {
			leave = thisLeave;
			leaveFace = thisLeaveFace;
		}
		if (enter >= leave) return {
			intervals: [{
				t: [0, 1],
				a: a.slice(),
				b: b.slice()
			}],
			crossings: []
		};
	}
	const t0 = Math.max(0, enter), t1 = Math.min(1, leave);
	if (!(t1 > t0)) return {
		intervals: [{
			t: [0, 1],
			a: a.slice(),
			b: b.slice()
		}],
		crossings: []
	};
	const point = (t) => a.map((value, axis) => value + (b[axis] - value) * t);
	const intervals = [];
	if (t0 > 0) intervals.push({
		t: [0, t0],
		a: a.slice(),
		b: point(t0),
		clippedEndFace: enterFace
	});
	if (t1 < 1) intervals.push({
		t: [t1, 1],
		a: point(t1),
		b: b.slice(),
		clippedStartFace: leaveFace
	});
	return {
		intervals,
		crossings: [...t0 > 0 ? [{
			t: t0,
			face: enterFace,
			point: point(t0)
		}] : [], ...t1 < 1 ? [{
			t: t1,
			face: leaveFace,
			point: point(t1)
		}] : []]
	};
}
function emitTurretFrameBeam(kit, a, b, width, height, material, data, upHint, attachment = null) {
	if (!attachment) return [kit.beam(a, b, width, height, material, data, upHint)];
	const padding = beamSectionPadding(a, b, width, height, upHint);
	const clipped = lineOutsideHouseFrame(a, b, attachment.frame.floor, padding);
	const sourceEndpoints = {
		a: a.slice(),
		b: b.slice()
	};
	const outputs = [];
	for (const row of clipped.intervals) {
		const metadata = {
			...data,
			turretWallAttachmentSource: {
				schema: "turret-wall-frame-clipped-timber-v1",
				side: attachment.frame.side,
				floorIdx: attachment.frame.floorIdx,
				houseSourceFloorMeta: attachment.floorMetaSource,
				houseSourceWidthM: attachment.frame.floor.w,
				houseSourceDepthM: attachment.frame.floor.d,
				houseWallPlanesM: {
					left: -attachment.frame.floor.w / 2,
					right: attachment.frame.floor.w / 2,
					back: -attachment.frame.floor.d / 2,
					front: attachment.frame.floor.d / 2
				},
				centerlineClipEnvelopeM: {
					x: [-attachment.frame.floor.w / 2 - padding.x, attachment.frame.floor.w / 2 + padding.x],
					z: [-attachment.frame.floor.d / 2 - padding.z, attachment.frame.floor.d / 2 + padding.z]
				},
				originalEndpoints: sourceEndpoints,
				retainedInterval: row.t,
				clippedStartFace: row.clippedStartFace ?? null,
				clippedEndFace: row.clippedEndFace ?? null,
				measuredSectionPaddingXZ: padding,
				lowerBandSourceIds: attachment.frame.lower.sourceRows.map((source) => source.id),
				upperBandSourceIds: attachment.frame.upper.sourceRows.map((source) => source.id),
				constructionApproved: false
			}
		};
		const mesh = kit.beam(row.a, row.b, width, height, material, metadata, upHint);
		outputs.push(mesh);
		attachment.receipt.trimmedTimberCount += row.t[0] > 0 || row.t[1] < 1 ? 1 : 0;
		attachment.receipt.retainedTimberCount++;
		attachment.receipt.trimmedTimberSources.push({
			id: mesh.uuid,
			kind: data.kind,
			label: data.label ?? null,
			originalEndpoints: sourceEndpoints,
			retainedInterval: row.t
		});
	}
	if (!clipped.intervals.length) attachment.receipt.suppressedInnerTimber.push({
		kind: data.kind,
		label: data.label ?? null,
		sourceEndpoints,
		reason: "complete-current-section-falls-within-the-current-house-frame-envelope"
	});
	return outputs;
}
function buildSockel(kit, { cfg, dims, mats }) {
	const { width: W, depth: D, sockelH, timber: t, cols, bayW } = dims;
	if (!cfg.sockel || sockelH <= .001) return;
	const style = cfg.sockelStyle;
	const storey = cfg.floors?.[0];
	const margin = t * .5 * (storey?.material === "stone" && storey.style !== "stein_bogen" ? 1.35 : 1);
	if (style === "holz_pfeiler") {
		const pw = t * 2;
		sockelH - t / 2;
		const mk = (x, z) => {
			kit.box(x, pw * .35, z, pw * 1.6, pw * .7, pw * 1.6, mats.stone, {
				kind: "sockel",
				label: "Pfeilerbasis",
				noPick: true
			});
			kit.box(x, sockelH / 2 + pw * .3, z, pw, sockelH - pw * .6, pw, mats.timber, {
				kind: "staender",
				label: "Hallenpfeiler",
				floorIdx: -1
			});
		};
		const xs = [];
		const zs = [];
		for (let i = 0; i <= cols; i++) xs.push(-W / 2 + cellX(i, cols, W, parseFloat(cfg.asym) || 0));
		const dBays = dims.depthBays;
		for (let i = 0; i <= dBays; i++) zs.push(-D / 2 + i * D / dBays);
		for (const x of xs) {
			mk(x, D / 2 - t);
			mk(x, -D / 2 + t);
		}
		for (const z of zs.slice(1, -1)) {
			mk(-W / 2 + t, z);
			mk(W / 2 - t, z);
		}
		const strutH = Math.min(sockelH * .4, .45), strutW = Math.min(bayW * .25, .35);
		for (let i = 0; i < xs.length; i++) for (const zz of [D / 2 - t, -D / 2 + t]) {
			if (i > 0) kit.beam([
				xs[i],
				sockelH - strutH,
				zz
			], [
				xs[i] - strutW,
				sockelH - .02,
				zz
			], t * .7, t * .8, mats.timber, {
				kind: "kopfband",
				noPick: true
			}, [
				0,
				0,
				1
			]);
			if (i < xs.length - 1) kit.beam([
				xs[i],
				sockelH - strutH,
				zz
			], [
				xs[i] + strutW,
				sockelH - .02,
				zz
			], t * .7, t * .8, mats.timber, {
				kind: "kopfband",
				noPick: true
			}, [
				0,
				0,
				1
			]);
		}
		return;
	}
	const spread = style === "stein_schraeg" ? sockelH * .4 : 0;
	const w0 = W / 2 + margin + spread, d0 = D / 2 + margin + spread;
	const w1 = W / 2 + margin, d1 = D / 2 + margin;
	const landing = spread && kit.group.children.find((m) => m.userData.entranceStep && m.userData.label === "Eingangspodest" && m.userData.wallId === "front");
	const box = landing ? new THREE.Box3().setFromObject(landing, true) : null;
	const geo = frustumGeom(w0, d0, w1, d1, sockelH, box && box.min.x > -w1 && box.max.x < w1 ? [box.min.x, box.max.x] : null, !!box);
	const plinth = new THREE.Mesh(geo, mats.rugged);
	plinth.scale.x = w1 / Math.fround(w1);
	plinth.scale.z = d1 / Math.fround(d1);
	if (kit.exactCardinalBeamSources && !cfg.three?.cellar?.enabled) {
		geo.scale(1, 1 / Math.fround(sockelH), 1);
		plinth.scale.y = sockelH;
	}
	kit.add(plinth, {
		kind: "sockel",
		floorIdx: -1,
		plinthFace: spread ? "sloped" : "vertical"
	});
}
function frustumGeom(w0, d0, w1, d1, h, notch = null, landing = false) {
	const g = new THREE.BufferGeometry();
	const v = [
		-w0,
		0,
		-d0,
		w0,
		0,
		-d0,
		w0,
		0,
		d0,
		-w0,
		0,
		d0,
		-w1,
		h,
		-d1,
		w1,
		h,
		-d1,
		w1,
		h,
		d1,
		-w1,
		h,
		d1
	];
	let idx = [
		0,
		1,
		2,
		0,
		2,
		3,
		4,
		6,
		5,
		4,
		7,
		6,
		3,
		2,
		6,
		3,
		6,
		7,
		1,
		5,
		6,
		1,
		6,
		2,
		0,
		4,
		5,
		0,
		5,
		1,
		0,
		3,
		7,
		0,
		7,
		4
	];
	if (notch) {
		const [l, r] = notch;
		v.push(l, 0, d0, r, 0, d0, l, 0, d1, r, 0, d1, l, h, d1, r, h, d1);
		idx = [
			0,
			1,
			11,
			0,
			11,
			10,
			1,
			2,
			11,
			2,
			9,
			11,
			0,
			10,
			3,
			3,
			10,
			8,
			4,
			7,
			12,
			4,
			12,
			13,
			4,
			13,
			6,
			4,
			6,
			5,
			3,
			8,
			12,
			3,
			12,
			7,
			9,
			2,
			6,
			9,
			6,
			13,
			10,
			11,
			13,
			10,
			13,
			12,
			10,
			12,
			8,
			11,
			9,
			13,
			1,
			5,
			6,
			1,
			6,
			2,
			0,
			4,
			5,
			0,
			5,
			1,
			0,
			3,
			7,
			0,
			7,
			4
		];
	} else if (landing) {
		v[8] = d1;
		v[11] = d1;
	}
	g.setAttribute("position", new THREE.Float32BufferAttribute(v, 3));
	g.setIndex(idx);
	const g2 = g.toNonIndexed();
	g2.computeVertexNormals();
	const pos = g2.getAttribute("position");
	const nor = g2.getAttribute("normal");
	const uv = [];
	for (let i = 0; i < pos.count; i++) {
		const nx = Math.abs(nor.getX(i)), ny = Math.abs(nor.getY(i)), nz = Math.abs(nor.getZ(i));
		let u, vv;
		const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
		if (ny > nx && ny > nz) {
			u = x;
			vv = z;
		} else {
			const fraction = y / Math.fround(h);
			const halfWidth = w0 + (w1 - w0) * fraction;
			const halfDepth = d0 + (d1 - d0) * fraction;
			if (nx > nz) u = nor.getX(i) > 0 ? halfWidth + halfDepth - z : -halfWidth - halfDepth + z;
			else u = nor.getZ(i) > 0 ? x : 2 * (halfWidth + halfDepth) - x;
			vv = fraction * Math.hypot(h, nx > nz ? w0 - w1 : d0 - d1);
		}
		uv.push(u, vv);
	}
	g2.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
	return g2;
}
function buildCellar(kit, { cfg, dims, mats, stairPlan, macroStairGuards = false, deferMainTimberJoinery = false }) {
	if (typeof macroStairGuards !== "boolean") throw new Error("Invalid cellar stair guard option");
	if (typeof deferMainTimberJoinery !== "boolean") throw new Error("Invalid deferred cellar stair source option");
	const { width: W, depth: D, timber: t } = dims;
	const h = 2.2, wallT = .5;
	const y0 = -2.2;
	const wallH = h + dims.sockelH;
	const mk = (cx, cz, sx, sz, wallId) => kit.box(cx, y0 + wallH / 2, cz, sx, wallH, sz, mats.rugged, {
		kind: "kellerwand",
		floorIdx: -2,
		wallId
	});
	mk(0, D / 2 - wallT / 2 + .15, W + .3, wallT, "front");
	mk(0, -D / 2 + wallT / 2 - .15, W + .3, wallT, "back");
	mk(-W / 2 + wallT / 2 - .15, 0, wallT, D - wallT * 2 + .3, "left");
	mk(W / 2 - wallT / 2 + .15, 0, wallT, D - wallT * 2 + .3, "right");
	const cellarFloor = kit.box(0, -2.1500000000000004, 0, W + .3, .1, D + .3, mats.stone, {
		kind: "kellerwand",
		label: "Kellerboden",
		floorIdx: -2
	});
	let cellarEndSeats = null;
	if (cfg.three.cellar.vault === "tonne") {
		const R = W / 2 - wallT * .7;
		const rise = h * .42;
		const shape = new THREE.Shape();
		shape.absarc(0, 0, R + .28, Math.PI, 0, true);
		const hole = new THREE.Path();
		hole.absarc(0, 0, R, Math.PI, 0, true);
		shape.holes.push(hole);
		const geo = new THREE.ExtrudeGeometry(shape, {
			depth: D - wallT,
			bevelEnabled: false,
			curveSegments: 26
		});
		geo.scale(1, rise / R, 1);
		geo.translate(0, -.924 - .22, -(D - wallT) / 2);
		const m = new THREE.Mesh(geo, mats.rugged);
		kit.add(m, {
			kind: "gewoelbe",
			floorIdx: -2
		});
	} else {
		const bw = Math.max(.16, t), bh = Math.max(.24, t * 1.6), n = Math.ceil((D - .3) / .8);
		const zs = Array.from({ length: n + 1 }, (_, i) => -D / 2 + .15 + i * (D - .3) / n);
		const frame = planJoistOpenings(zs, [stairPlan?.hole], bw, -W / 2 + .15, W / 2 - .15, [-D / 2 + .15, D / 2 - .15]);
		(kit.group.userData.constructionIssues ??= []).push(...frame.issues);
		const cellarMacroEndSeats = cfg.three.cellar.vault === "balken" && !!stairPlan?.hole && macroStairGuards && deferMainTimberJoinery && kit.exactCardinalBeamSources === true;
		const stairHeadReceivers = [];
		for (const m of frame.members) {
			const mesh = kit.beam([
				m.a[0],
				dims.sockelH - bh / 2,
				m.a[1]
			], [
				m.b[0],
				dims.sockelH - bh / 2,
				m.b[1]
			], bw, bh, mats.timber, {
				kind: m.kind,
				label: m.label || "Kellerdeckenbalken",
				floorIdx: -2
			});
			if (cellarMacroEndSeats && m.kind === "wechsel") stairHeadReceivers.push(mesh);
		}
		if (cellarMacroEndSeats) {
			kit.group.updateMatrixWorld(true);
			const upperFloors = kit.group.children.filter((mesh) => mesh.isMesh && mesh.userData.kind === "dielen" && mesh.userData.label === "Erdgeschossboden" && mesh.userData.floorIdx === 0 && mesh.userData.ceilingOf === -1 && !mesh.userData.turret && !mesh.userData.oriel);
			if (!cellarFloor?.isMesh || upperFloors.length !== 1 || stairHeadReceivers.length !== 2 || stairHeadReceivers.some((mesh) => !mesh?.isMesh)) throw new Error("Source-authored cellar stair needs the actual Kellerboden, one EG walking-floor mesh, and both planned head switches");
			cellarEndSeats = {
				schema: "actual-cellar-stair-end-receivers-v1",
				floorIdx: -2,
				lowerFloor: cellarFloor,
				upperFloor: upperFloors[0],
				sideTrimmers: stairHeadReceivers
			};
		}
	}
	if (stairPlan?.hole) {
		const start = kit.group.children.length, assemblyStart = kit.group.userData.macroStairGuardAssemblies?.length ?? 0, jointStart = kit.group.userData.macroStairGuardJoints?.length ?? 0;
		buildStairs(kit, {
			cfg,
			dims,
			mats,
			floorMeta: [{
				w: W,
				d: D,
				floorY: stairPlan.lowerY
			}],
			stairHole: () => stairPlan.hole,
			stairPlans: [stairPlan],
			roofBaseY: stairPlan.upperY,
			macroStairGuards,
			cellarEndSeats
		});
		const remapFloorIdx = (floorIdx) => floorIdx === 1 ? 0 : -2;
		for (const m of kit.group.children.slice(start)) m.userData.floorIdx = remapFloorIdx(m.userData.floorIdx);
		for (const assembly of (kit.group.userData.macroStairGuardAssemblies ?? []).slice(assemblyStart)) {
			const flightFloor = assembly.flight?.floorIdx ?? assembly.floorIdx ?? 0, landingFloor = assembly.landing?.floorIdx ?? flightFloor + 1;
			assembly.floorIdx = remapFloorIdx(assembly.floorIdx ?? flightFloor);
			if (assembly.flight) {
				assembly.flight.floorIdx = remapFloorIdx(flightFloor);
				for (const joint of assembly.flight.joints ?? []) joint.floorIdx = remapFloorIdx(joint.floorIdx ?? flightFloor);
			}
			if (assembly.landing) {
				assembly.landing.floorIdx = remapFloorIdx(landingFloor);
				for (const joint of assembly.landing.joints ?? []) joint.floorIdx = remapFloorIdx(joint.floorIdx ?? landingFloor);
			}
		}
		for (const joint of (kit.group.userData.macroStairGuardJoints ?? []).slice(jointStart)) joint.floorIdx = remapFloorIdx(joint.floorIdx);
	}
}
function mainStairFloorAt(kit, ceilingOf, y) {
	const floors = kit.group.children.filter((mesh) => mesh.isMesh && mesh.userData.kind === "dielen" && mesh.userData.ceilingOf === ceilingOf && !mesh.userData.turret && !mesh.userData.oriel && !mesh.userData.dormer && Math.abs(new THREE.Box3().setFromObject(mesh).max.y - y) < 1e-5);
	if (floors.length !== 1) throw Error("The main stair needs one actual walking floor at level " + (ceilingOf + 1));
	return floors[0];
}
function buildMainStairEndSeats(kit, { floorIdx, stringers, treads, lowerFloor, upperY, hole }) {
	kit.group.updateMatrixWorld(true);
	const candidates = kit.group.children.filter((m) => {
		const d = m.userData;
		return m.isMesh && d.kind === "wechsel" && d.joist === true && d.ceilingOf === floorIdx && Array.isArray(d.a) && Array.isArray(d.b) && d.a[0] === d.b[0] && d.a[1] === d.b[1];
	}).map((mesh) => ({
		mesh,
		box: new THREE.Box3().setFromObject(mesh)
	})), left = candidates.filter((r) => r.box.max.x < hole.x0 + .03 && r.box.min.z < hole.z0 && r.box.max.z > hole.z0).sort((a, b) => b.box.max.x - a.box.max.x)[0], right = candidates.filter((r) => r.box.min.x > hole.x1 - .03 && r.box.min.z < hole.z0 && r.box.max.z > hole.z0).sort((a, b) => a.box.min.x - b.box.min.x)[0];
	if (!left || !right) throw Error("The main stair has no two actual longitudinal head receivers (floor " + floorIdx + ")");
	const plan = planStairFlightEndSeats({
		root: kit.group,
		stringers,
		treads,
		lowerFloor,
		upperFloor: mainStairFloorAt(kit, floorIdx, upperY),
		sideTrimmers: [left.mesh, right.mesh]
	}), compiled = compileStairFlightEndSeats(plan);
	try {
		const installed = applyStairFlightEndSeats(kit.group, compiled);
		kit.pickables.push(installed.header);
		(kit.group.userData.stairFlightEndSources ??= []).push({
			schema: installed.schema,
			floorIdx,
			addedHeadHeaderSourceM3: installed.addedHeadHeaderSourceM3,
			addedTreadTongueSourceM3: installed.addedTreadTongueSourceM3,
			actualEndAuditRequired: true,
			capacityApproved: false
		});
	} finally {
		compiled.dispose();
	}
}
function buildCellarStairEndSeats(kit, { stringers, treads, receivers }) {
	if (receivers?.schema !== "actual-cellar-stair-end-receivers-v1" || receivers.floorIdx !== -2 || !receivers.lowerFloor?.isMesh || !receivers.upperFloor?.isMesh || !Array.isArray(receivers.sideTrimmers) || receivers.sideTrimmers.length !== 2) throw Error("Cellar stair end seats need the complete actual cellar/EG receiver roster");
	const ceilingOf = receivers.upperFloor.userData.ceilingOf;
	if (!Number.isInteger(ceilingOf) || ceilingOf !== -1) throw Error("Cellar stair header must retain the actual EG floor ceiling datum");
	for (const mesh of [...stringers, ...treads]) mesh.userData.floorIdx = receivers.floorIdx;
	const plan = planStairFlightEndSeats({
		root: kit.group,
		stringers,
		treads,
		lowerFloor: receivers.lowerFloor,
		upperFloor: receivers.upperFloor,
		sideTrimmers: receivers.sideTrimmers
	}), compiled = compileStairFlightEndSeats(plan);
	try {
		const installed = applyStairFlightEndSeats(kit.group, compiled);
		installed.header.userData = {
			...installed.header.userData,
			floorIdx: receivers.floorIdx,
			ceilingOf
		};
		kit.pickables.push(installed.header);
		(kit.group.userData.stairFlightEndSources ??= []).push({
			schema: installed.schema,
			sourcePlanSchema: plan.schema,
			floorIdx: receivers.floorIdx,
			upperFloorIdx: receivers.upperFloor.userData.floorIdx,
			upperCeilingOf: ceilingOf,
			lowerFloorUuid: receivers.lowerFloor.uuid,
			upperFloorUuid: receivers.upperFloor.uuid,
			sideTrimmerUuids: receivers.sideTrimmers.map((mesh) => mesh.uuid),
			headerUuid: installed.header.uuid,
			addedHeadHeaderSourceM3: installed.addedHeadHeaderSourceM3,
			addedTreadTongueSourceM3: installed.addedTreadTongueSourceM3,
			receiverRoles: [
				"cellar-floor",
				"ground-floor-walking-surface",
				"cellar-head-switch-left",
				"cellar-head-switch-right"
			],
			actualEndAuditRequired: true,
			capacityApproved: false
		});
	} finally {
		compiled.dispose();
	}
}
function transverseStairKit(kit) {
	const turn = ([x, y, z]) => [
		z,
		y,
		-x
	];
	return {
		box: (x, y, z, width, height, depth, material, data) => {
			const mesh = kit.box(z, y, -x, width, height, depth, material, data);
			mesh.matrixAutoUpdate = false;
			mesh.matrix.set(0, 0, 1, z, 0, 1, 0, y, -1, 0, 0, -x, 0, 0, 0, 1);
			mesh.matrix.decompose(mesh.position, mesh.quaternion, mesh.scale);
			mesh.matrixWorldNeedsUpdate = true;
			return mesh;
		},
		beam: (a, b, width, height, material, data, up) => kit.beam(turn(a), turn(b), width, height, material, data, up ? turn(up) : up)
	};
}
function buildReturnStairGuards(kit, flights, material) {
	const floors = kit.group.children.filter((part) => part.isMesh && part.userData.kind === "dielen");
	for (const flight of flights) {
		const { floorIdx, upperY: y, hole } = flight, next = flights[floorIdx + 1];
		const left = hole.x0 - .045, right = hole.x1 + .045, back = hole.z0 - .045, front = hole.z1 + .045;
		const sides = [
			[
				left,
				back,
				left,
				front
			],
			[
				right,
				back,
				right,
				front
			],
			[
				left,
				back,
				right,
				back
			]
		];
		const portals = [flight.upperLanding, ...next ? [next.lowerLanding] : []].sort((a, b) => a.x0 - b.x0);
		let edge = left;
		for (const portal of portals) {
			if (portal.x0 - .05 - edge > .08) sides.push([
				edge,
				front,
				portal.x0 - .05,
				front
			]);
			edge = Math.max(edge, portal.x1 + .05);
		}
		if (right - edge > .08) sides.push([
			edge,
			front,
			right,
			front
		]);
		const postHasSeat = ([x, z], halfWidth = .04) => floorCoverage(floors, {
			x0: x - halfWidth,
			x1: x + halfWidth,
			z0: z - halfWidth,
			z1: z + halfWidth
		}, y).covered;
		const openingSides = [];
		let hasSeats = true;
		for (const [x0, z0, x1, z1] of sides) {
			const span = Math.hypot(x1 - x0, z1 - z0), count = Math.ceil(span / 1.2);
			const at = (distance) => [x0 + (x1 - x0) * distance / span, z0 + (z1 - z0) * distance / span];
			const path = [];
			for (let i = 0; i <= count; i++) {
				const station = span * i / count;
				const foot = (i === 0 || i === count ? [0] : [
					0,
					.17,
					-.17,
					.26,
					-.26
				]).map((offset) => at(station + offset)).find((point) => postHasSeat(point));
				if (!foot) {
					hasSeats = false;
					break;
				}
				if (path.length) openingSides.push([path.at(-1), foot]);
				path.push(foot);
			}
			if (!hasSeats) break;
		}
		if (!hasSeats || !buildMacroReturnOpeningGuard(kit, {
			openingSides,
			floorY: y,
			floorIdx: floorIdx + 1,
			material,
			postHasSeat
		})) (kit.group.userData.constructionIssues ??= []).push("Treppenauge: Ein Geländerpfosten hat kein durchgehendes Bodenauflager.");
	}
}
function buildReturnStairs(kit, { cfg, dims, mats, stairPlans }) {
	for (const flight of stairPlans) {
		const { floorIdx, lowerY, middleY, middleLanding, runs, hole } = flight;
		const { x0, x1, z0, z1 } = middleLanding, centerX = (x0 + x1) / 2, seatY = middleY - .04;
		const headerDepth = .23, headerZ = z1 - .02, headerHeight = .16, postTop = seatY - headerHeight, middleHeaders = [], flightMembers = [];
		for (const [station, depth, label] of [[
			headerZ,
			headerDepth,
			"Vorderer Podestwechsel"
		], [
			z0 + .075,
			.15,
			"Hinterer Podestwechsel"
		]]) {
			const header = kit.box(centerX, seatY - headerHeight / 2, station, x1 - x0 + .39, headerHeight, depth, mats.timberDark, {
				kind: "wechsel",
				label,
				floorIdx,
				returnStair: true
			});
			const posts = [hole.x0 - .055, hole.x1 + .055].map((postX) => kit.box(postX, (lowerY + postTop) / 2, station, .1, postTop - lowerY, .12, mats.timberDark, {
				kind: "innenstaender",
				label: "Podeststütze",
				floorIdx,
				returnStair: true
			}));
			middleHeaders.push([header, ...posts]);
		}
		const landing = kit.box(centerX, middleY - .02, (z0 + z1) / 2, x1 - x0, .04, z1 - z0, mats.planks, {
			kind: "dielen",
			label: "Zwischenpodest",
			floorIdx,
			returnStair: true
		});
		const role = {
			kind: "treppe",
			label: "Podestgeländer",
			floorIdx,
			returnStair: true
		};
		const railY = middleY + .9, back = z0 + .035, front = z1 - .065, left = x0 + .035, right = x1 - .035;
		kit.box(centerX, railY, back, right - left, .07, .058, mats.timberDark, role);
		const baluster = (x, z, width) => kit.box(x, middleY + .4325, z, width, .865, width, mats.timberDark, {
			...role,
			label: "Podestgeländerstab"
		});
		const acrossCount = Math.ceil((right - left) / .14), sideCount = Math.ceil((front - back) / .14);
		for (let i = 1; i < acrossCount; i++) baluster(left + i / acrossCount * (right - left), back, .035);
		for (const x of [left, right]) {
			kit.box(x, railY, (back + front) / 2, .058, .07, front - back + .058, mats.timberDark, role);
			for (let i = 0; i <= sideCount; i++) baluster(x, back + (front - back) * i / sideCount, i === 0 || i === sideCount ? .055 : .035);
		}
		const firstLane = runs[0].hole;
		const previousOpening = stairPlans[floorIdx - 1]?.hole;
		for (const [stairRun, run] of runs.entries()) {
			const partialKit = new BuildKit();
			buildStairs(partialKit, {
				cfg,
				dims,
				mats,
				floorMeta: [{ floorY: run.lowerY }],
				stairHole: () => firstLane,
				stairPlans: [{
					count: run.count,
					stringerDepthM: stairRun === 1 ? .34 : .3
				}],
				roofBaseY: run.upperY
			});
			for (const part of [...partialKit.group.children]) if (part.userData.floorIdx !== 0) part.removeFromParent();
			if (stairRun === 1) {
				partialKit.group.matrixAutoUpdate = false;
				partialKit.group.matrix.set(-1, 0, 0, firstLane.x0 + run.hole.x1, 0, 1, 0, 0, 0, 0, -1, firstLane.z0 + firstLane.z1, 0, 0, 0, 1);
			}
			kit.group.add(partialKit.group);
			partialKit.group.updateMatrixWorld(true);
			for (const part of partialKit.group.children) Object.assign(part.userData, {
				floorIdx,
				stairRun,
				returnStair: true
			});
			const stringers = partialKit.group.children.filter((part) => part.userData.label === "Treppenwange"), treads = partialKit.group.children.filter((part) => part.userData.label === "Trittstufe"), headReceiver = stairRun === 1 ? buildReturnStairHeadReceiver(kit, {
				floorIdx,
				upperY: run.upperY,
				hole,
				upperFloor: mainStairFloorAt(kit, floorIdx, run.upperY),
				topTread: treads.at(-1),
				stringers
			}) : null, { fits, housed } = compileReturnStairFlight(stringers, treads, {
				atMiddleFoot: stairRun === 1,
				seatY,
				headerZ0: headerZ - headerDepth / 2,
				headerZ1: headerZ + headerDepth / 2,
				middleEdgeZ: z1,
				lowerY,
				upperEdgeZ: hole.z1,
				headReceiver,
				lowerBearingEndZ: previousOpening ? previousOpening.z1 + .055 : void 0
			});
			if (stairRun === 1 && !headReceiver) (kit.group.userData.constructionIssues ??= []).push("Zweiläufige Treppe: Am oberen Austritt fehlen zwei passende Wechselauflager.");
			if (!housed) (kit.group.userData.constructionIssues ??= []).push("Zweiläufige Treppe: Ein Trittauflager passt nicht in die vorhandene Wange.");
			for (const fit of fits) {
				const part = fit.source;
				part.geometry = fit.geometry;
				delete part.userData.beamWorldUvSource;
				if (stairRun === 1 && part.userData.a) {
					const transform = partialKit.group.matrixWorld;
					part.userData.a = new THREE.Vector3(...part.userData.a).applyMatrix4(transform).toArray();
					part.userData.b = new THREE.Vector3(...part.userData.b).applyMatrix4(transform).toArray();
				}
				part.matrixAutoUpdate = false;
				part.matrix.copy(part.parent.matrixWorld.clone().invert().multiply(fit.matrixWorld));
				part.matrixWorldNeedsUpdate = true;
			}
			kit.pickables.push(...partialKit.pickables.filter((part) => part.parent === partialKit.group));
			flightMembers.push({
				stringers,
				treads,
				housed,
				headReceiver
			});
		}
		const head = flightMembers[1].headReceiver;
		if (head && flightMembers.every((run) => run.housed)) bindReturnStairSeats(kit.group, {
			floorIdx,
			flightCount: stairPlans.length,
			middleHeaders,
			landing,
			head,
			runs: flightMembers,
			lowerFloor: mainStairFloorAt(kit, floorIdx - 1, lowerY)
		});
	}
	buildReturnStairGuards(kit, stairPlans, mats.timberDark);
}
function buildStairs(sourceKit, { cfg, dims, mats, floorMeta, stairHole, stairPlans, roofBaseY, macroStairGuards = false, deferMainTimberJoinery = false, cellarEndSeats = null }) {
	if (stairPlans?.some((flight) => flight?.runs)) {
		if (cellarEndSeats || stairPlans.some((flight) => !flight?.runs)) throw Error("The return stair needs a complete common storey plan");
		return buildReturnStairs(sourceKit, {
			cfg,
			dims,
			mats,
			stairPlans
		});
	}
	if (typeof macroStairGuards !== "boolean") throw new Error("Invalid macro stair guard option");
	if (typeof deferMainTimberJoinery !== "boolean") throw new Error("Invalid deferred main stair source option");
	dims.timber;
	for (let fi = 0; fi < floorMeta.length; fi++) {
		const fm = floorMeta[fi];
		const nextY = fi < floorMeta.length - 1 ? floorMeta[fi + 1].floorY ?? floorMeta[fi + 1].y0 : roofBaseY ?? null;
		if (nextY === null) break;
		const baseY = fm.floorY ?? fm.y0;
		const rise = nextY - baseY;
		const plannedHole = stairHole(fm.w, fm.d, fi);
		const transverse = plannedHole?.runAxis === "x";
		const hole = transverse ? {
			x0: -plannedHole.z1,
			x1: -plannedHole.z0,
			z0: plannedHole.x0,
			z1: plannedHole.x1
		} : plannedHole;
		const kit = transverse ? transverseStairKit(sourceKit) : sourceKit;
		const machinedGuard = macroStairGuards && !transverse;
		if (!hole) continue;
		const steps = stairPlans?.[fi]?.count ?? Math.max(8, Math.round(rise / .19));
		const stepH = rise / steps;
		const run = hole.z1 - hole.z0;
		const stepD = run / steps;
		const xL = hole.x0 + .03, xR = hole.x1 - .03;
		const wangeW = .05, wangeH = stairPlans?.[fi]?.stringerDepthM ?? .3;
		const zStart = hole.z1;
		const zEnd = zStart - run;
		const xMid = (xL + xR) / 2, innen = xR - xL - wangeW;
		const stringers = [], treads = [];
		const mainLowerFloor = !cellarEndSeats && machinedGuard && deferMainTimberJoinery && kit.exactCardinalBeamSources === true && Number.isFinite(fm.y0) ? mainStairFloorAt(kit, fi - 1, baseY) : null;
		const mainFootY = mainLowerFloor ? new THREE.Box3().setFromObject(mainLowerFloor, true).max.y : null;
		for (const wx of [xL, xR]) {
			let lowerEnd = [
				wx,
				baseY + stepH * .5,
				zStart + .04
			];
			const upperEnd = [
				wx,
				nextY - .02,
				zEnd - .04
			];
			let cellarFootEvolution = null, mainFootEvolution = null;
			if (mainLowerFloor) {
				const dy = upperEnd[1] - lowerEnd[1], dz = upperEnd[2] - lowerEnd[2], length = Math.hypot(dy, dz), sin = dy / length, cos = -dz / length;
				const originalSeatRunM = (wangeH / 2 + (mainFootY - lowerEnd[1]) / cos) / sin;
				if (originalSeatRunM < .04) {
					const targetSeatRunM = .041, newY = mainFootY + cos * (wangeH / 2 - targetSeatRunM * sin), delta = (newY - lowerEnd[1]) / dy;
					const priorAxisStart = lowerEnd;
					lowerEnd = [
						wx,
						newY,
						lowerEnd[2] + delta * dz
					];
					mainFootEvolution = {
						schema: "actual-main-stair-foot-stock-extension-v1",
						lowerFloorUuid: mainLowerFloor.uuid,
						floorY: mainFootY,
						priorAxisStart,
						authoredAxisStart: lowerEnd.slice(),
						upperAxisEnd: upperEnd.slice(),
						originalSeatRunM,
						targetSeatRunM
					};
				}
			}
			if (cellarEndSeats && fi === 0) {
				cellarEndSeats.lowerFloor.updateWorldMatrix(true, false);
				const actualFloorTop = new THREE.Box3().setFromObject(cellarEndSeats.lowerFloor, true).max.y, axisT = (actualFloorTop - lowerEnd[1]) / (upperEnd[1] - lowerEnd[1]);
				if (!Number.isFinite(actualFloorTop) || !Number.isFinite(axisT) || axisT >= 0) throw Error("Cellar stringer needs a finite extension down to the actual Kellerboden datum");
				const originalLowerEnd = lowerEnd.slice();
				lowerEnd = [
					wx,
					actualFloorTop,
					lowerEnd[2] + axisT * (upperEnd[2] - lowerEnd[2])
				];
				cellarFootEvolution = {
					schema: "source-authored-cellar-stair-foot-datum-v1",
					method: "extend-the-existing-stringer-axis-to-the-actual-cellar-floor-top-before-the-shared-stair-end-plan",
					actualFloorUuid: cellarEndSeats.lowerFloor.uuid,
					actualFloorTopY: actualFloorTop,
					priorAxisStart: originalLowerEnd,
					authoredAxisStart: lowerEnd.slice(),
					upperAxisEnd: upperEnd.slice(),
					axisExtensionParameter: axisT,
					oldExactGeometryClaim: false,
					wholeAssemblyApproved: false
				};
			}
			stringers.push(kit.beam(lowerEnd, upperEnd, wangeW, wangeH, mats.timberDark, {
				kind: "treppe",
				label: "Treppenwange",
				floorIdx: fi,
				...cellarFootEvolution ? { cellarStairFootSourceEvolution: cellarFootEvolution } : {},
				...mainFootEvolution ? { mainStairFootSourceEvolution: mainFootEvolution } : {}
			}, [
				0,
				1,
				0
			]));
		}
		for (let s2 = 0; s2 < steps; s2++) {
			const yT = baseY + (s2 + 1) * stepH;
			const zT = zStart - (s2 + .5) * stepD;
			const terminal = s2 === steps - 1;
			treads.push(kit.box(xMid, yT - .02, zT + (terminal ? .0075 : 0), innen, .04, stepD + (terminal ? .015 : .03), mats.planks, {
				kind: "treppe",
				label: "Trittstufe",
				floorIdx: fi,
				noPick: s2 > 0
			}));
			kit.box(xMid, yT - stepH / 2 - .02, zStart - s2 * stepD - .012, innen, stepH - .04, .024, mats.timberDark, {
				kind: "treppe",
				label: "Setzstufe",
				floorIdx: fi,
				noPick: true,
				noShadow: true
			});
		}
		if (cellarEndSeats && fi === 0) buildCellarStairEndSeats(kit, {
			stringers,
			treads,
			receivers: cellarEndSeats
		});
		else if (mainLowerFloor) buildMainStairEndSeats(kit, {
			floorIdx: fi,
			stringers,
			treads,
			lowerFloor: mainLowerFloor,
			upperY: nextY,
			hole
		});
		const hx = xL + wangeW;
		const railH = machinedGuard ? .92 : .9;
		const postEvery = Math.max(2, Math.round(.9 / stepD));
		const posts = [];
		for (let s2 = 0; s2 < steps; s2 += postEvery) posts.push(s2);
		if (posts[posts.length - 1] !== steps - 1) posts.push(steps - 1);
		if (machinedGuard) buildMacroStairGuards(kit, {
			hole,
			floorY: baseY,
			nextY,
			baseY,
			steps,
			stepH,
			stepD,
			zStart,
			zEnd,
			hx,
			railH,
			floorIdx: fi,
			mats
		});
		else {
			for (const s2 of posts) {
				const yT = baseY + (s2 + 1) * stepH, zT = zStart - (s2 + .5) * stepD;
				kit.beam([
					hx,
					yT,
					zT
				], [
					hx,
					yT + railH,
					zT
				], .05, .05, mats.timber, {
					kind: "treppe",
					label: "Geländerpfosten",
					noPick: s2 > 0,
					floorIdx: fi
				});
			}
			const y0r = baseY + stepH + railH, y1r = baseY + steps * stepH + railH;
			kit.beam([
				hx,
				y0r,
				zStart - .5 * stepD
			], [
				hx,
				y1r,
				zStart - (steps - .5) * stepD
			], .05, .06, mats.timber, {
				kind: "treppe",
				label: "Handlauf",
				floorIdx: fi
			}, [
				1,
				0,
				0
			]);
		}
		const yR = nextY + railH, yF = nextY;
		const ecken = [
			[hole.x0, hole.z1],
			[hole.x1, hole.z1],
			[hole.x0, zEnd],
			[hole.x1, zEnd]
		];
		if (!machinedGuard) {
			for (const [ex, ez] of ecken) kit.beam([
				ex,
				yF,
				ez
			], [
				ex,
				yR,
				ez
			], .06, .06, mats.timber, {
				kind: "treppe",
				label: "Geländerpfosten",
				noPick: true,
				floorIdx: fi + 1
			});
			kit.beam([
				hole.x0,
				yR,
				hole.z1
			], [
				hole.x1,
				yR,
				hole.z1
			], .05, .06, mats.timber, {
				kind: "treppe",
				label: "Geländer",
				noPick: true,
				floorIdx: fi + 1
			});
			for (const ex of [hole.x0, hole.x1]) kit.beam([
				ex,
				yR,
				hole.z1
			], [
				ex,
				yR,
				zEnd
			], .05, .06, mats.timber, {
				kind: "treppe",
				label: "Geländer",
				noPick: true,
				floorIdx: fi + 1
			});
		}
	}
}
function actualInnerWallLowerFloorPlane(kit, floorIdx) {
	const sources = [];
	kit.group.traverse((mesh) => {
		const data = mesh.userData;
		if (mesh.isMesh && data.kind === "dielen" && data.ceilingOf === floorIdx - 1 && ![
			"turret",
			"oriel",
			"dormer",
			"annex"
		].some((role) => data[role] === true)) sources.push(mesh);
	});
	const rows = sources.map((mesh) => {
		mesh.updateWorldMatrix(true, false, true);
		const p = mesh.geometry.attributes.position, index = mesh.geometry.index, faces = [];
		for (let ordinal = 0; ordinal < (index?.count ?? p.count) / 3; ordinal++) {
			const triangle = [
				0,
				1,
				2
			].map((k) => new THREE.Vector3().fromBufferAttribute(p, index ? index.getX(ordinal * 3 + k) : ordinal * 3 + k).applyMatrix4(mesh.matrixWorld));
			if (new THREE.Triangle(...triangle).getNormal(new THREE.Vector3()).y < -.999999) faces.push({
				ordinal,
				worldCoordinates: triangle.map((point) => point.toArray())
			});
		}
		const heights = faces.flatMap((face) => face.worldCoordinates.map((point) => point[1]));
		if (!heights.length || heights.some((y) => y !== heights[0])) throw Error("Actual inner-wall floor has no unique finite lower plane");
		return {
			sourceUuid: mesh.uuid,
			geometryUuid: mesh.geometry.uuid,
			matrixWorld: mesh.matrixWorld.toArray(),
			planeY: heights[0],
			lowerFaceTriangleOrdinals: faces.map((face) => face.ordinal)
		};
	});
	if (!rows.length || rows.some((row) => row.planeY !== rows[0].planeY)) throw Error("Actual inner-wall sill lacks one shared lower main-floor plane for floor " + floorIdx);
	return {
		schema: "actual-main-floor-lower-plane-inner-sill-source-v1",
		floorIdx,
		ceilingOf: floorIdx - 1,
		actualSillBottomY: rows[0].planeY,
		sources: rows,
		finishedFloorTopUsedAsSupport: false,
		wholeAssemblyApproved: false
	};
}
function planInnerWallSourceFrames({ width, depth, timber, floorIdx, holes = [], headHoles = [], passages = [], sharedGirderSupports = false }) {
	if (![
		width,
		depth,
		timber
	].every((value) => Number.isFinite(value) && value > 0) || !Number.isSafeInteger(floorIdx) || floorIdx < 0) throw Error("An inner-wall source plan needs positive dimensions and its actual storey");
	for (const reservations of [
		holes,
		headHoles,
		passages
	]) if (!Array.isArray(reservations) || reservations.some((r) => !r || ![
		r.x0,
		r.x1,
		r.z0,
		r.z1
	].every(Number.isFinite) || !(r.x1 > r.x0 && r.z1 > r.z0))) throw Error("Inner-wall source reservations must be finite positive rectangles");
	const t = timber, nSpan = Math.ceil(width / 5), xs = [];
	for (let k = 1; k < nSpan; k++) xs.push(-width / 2 + k * width / nSpan);
	const wallHoles = [...holes, ...passages], nB = Math.max(2, Math.ceil(depth / 3.5) * 2), frames = xs.map((at) => ({
		axis: "z",
		at,
		from: -depth / 2 + t,
		to: depth / 2 - t,
		bays: nB,
		floorIdx,
		label: "Längsbund",
		holes: wallHoles,
		headHoles,
		sharedGirderSupports
	}));
	if (depth > 6) frames.push({
		axis: "x",
		at: 0,
		from: -width / 2 + t,
		to: width / 2 - t,
		bays: Math.max(2, Math.ceil(width / 1.6)),
		floorIdx,
		label: "Querbund",
		holes: wallHoles,
		headHoles,
		longitudinalAxes: xs
	});
	const mainWallBearingLines = [];
	for (const frame of frames) {
		frame.id = [
			"inner",
			floorIdx,
			frame.axis,
			frame.at
		].join(":");
		frame.sourceFrameLayout = planInnerFrameWallLayout(t, frame);
		const sillRows = [], collect = (layout) => {
			if (layout.split) {
				for (const segment of layout.segments) if (segment.kind === "frame") collect(segment.layout);
				else if (segment.kind === "boundary-jamb") sillRows.push({
					from: segment.from,
					to: segment.to,
					boundaryJamb: true
				});
			} else for (const [a, b] of layout.sillSpans) sillRows.push({
				from: a,
				to: b,
				boundaryJamb: false
			});
		};
		collect(frame.sourceFrameLayout);
		frame.sillSpans = sillRows.map((row) => [row.from, row.to]);
		for (const [rowIndex, row] of sillRows.entries()) mainWallBearingLines.push({
			id: frame.id + ":sill:" + rowIndex,
			wallFrameId: frame.id,
			floorIdx,
			supportFloorIdx: floorIdx - 1,
			axis: frame.axis,
			at: frame.at,
			from: row.from,
			to: row.to,
			normalWidthM: t * .9,
			minimumBearingSpanM: .04,
			boundaryJamb: row.boundaryJamb,
			aXZ: frame.axis === "z" ? [frame.at, row.from] : [row.from, frame.at],
			bXZ: frame.axis === "z" ? [frame.at, row.to] : [row.to, frame.at]
		});
	}
	if (floorIdx === 0) for (const frame of frames) {
		const halfWidth = t * .9 / 2, row = mainWallBearingLines.filter((line) => line.wallFrameId === frame.id);
		const crossings = row.filter((line) => mainWallBearingLines.some((peer) => peer.axis !== line.axis && line.from < peer.at + halfWidth && line.to > peer.at - halfWidth && peer.from < line.at + halfWidth && peer.to > line.at - halfWidth));
		if (crossings.length && crossings.length < row.length) {
			frame.sillWidthM = Math.fround(t * .9);
			for (const line of row) line.normalWidthM = frame.sillWidthM;
		}
	}
	return {
		schema: "shared-inner-wall-source-frames-v1",
		floorIdx,
		width,
		depth,
		timber,
		longitudinalAxes: xs,
		frames,
		mainWallBearingLines,
		sourceLayoutOnly: true,
		wholeAssemblyApproved: false
	};
}
function planInnerFrameWallLayout(t, o) {
	const { axis, at, from, to, bays, floorIdx } = o, issues = [];
	const cuts = (o.holes || []).filter((r) => axis === "z" ? at + t / 2 > r.x0 && at - t / 2 < r.x1 : at + t / 2 > r.z0 && at - t / 2 < r.z1).map((r) => axis === "z" ? [r.z0 - .08 - t / 2, r.z1 + .08 + t / 2] : [r.x0 - .08 - t / 2, r.x1 + .08 + t / 2]).map(([a, b]) => [Math.max(from, a), Math.min(to, b)]).filter(([a, b]) => b > a).sort((a, b) => a[0] - b[0]);
	if (o.label === "Querbund" && axis === "x" && at === 0 && !o.solidSegment && Array.isArray(o.longitudinalAxes) && o.longitudinalAxes.length && Number.isSafeInteger(bays) && bays >= 4) {
		const leftAxis = Math.min(...o.longitudinalAxes), bodyRadius = .3, bodyClearance = bodyRadius + t / 2, minimumPier = t * 1.4, bayWidth = (to - from) / bays, centerBay = Math.floor(bays / 2), leftRoomCenterSpan = ([a, b]) => [a + bodyRadius, Math.min(b - bodyRadius, leftAxis - bodyClearance)];
		if (!cuts.some((cut) => {
			const [low, high] = leftRoomCenterSpan(cut);
			return high - low >= .25;
		})) {
			let opening = null;
			for (let bay = centerBay - 1; bay >= 1; bay--) {
				let a = from + bay * bayWidth, b = from + (bay + 1) * bayWidth;
				for (const [cutStart, cutEnd] of cuts) if (cutStart >= b && cutStart - b < minimumPier) b = cutStart - minimumPier;
				else if (a >= cutEnd && a - cutEnd < minimumPier) a = cutEnd + minimumPier;
				const [low, high] = leftRoomCenterSpan([a, b]);
				if (b - a >= .6 && high - low >= .25) {
					opening = [a, b];
					break;
				}
			}
			if (opening) {
				if (!cuts.length) cuts.push([from + centerBay * bayWidth, from + (centerBay + 1) * bayWidth]);
				cuts.push(opening);
				cuts.sort((a, b) => a[0] - b[0]);
			} else issues.push(`Querbund ${floorIdx}: keine piersichere Durchgangsbucht zur linken Längsbundzone verfügbar.`);
		}
	}
	if (cuts.length) {
		const merged = [];
		for (const cut of cuts) {
			const last = merged.at(-1);
			if (last && cut[0] <= last[1]) last[1] = Math.max(last[1], cut[1]);
			else merged.push([...cut]);
		}
		let headSpans = [[from, to]];
		for (const r of o.headHoles || []) {
			if (!(axis === "z" ? at + t / 2 > r.x0 && at - t / 2 < r.x1 : at + t / 2 > r.z0 && at - t / 2 < r.z1)) continue;
			const a = (axis === "z" ? r.z0 : r.x0) - .08 - t / 2, b = (axis === "z" ? r.z1 : r.x1) + .08 + t / 2;
			headSpans = headSpans.flatMap(([lo, hi]) => b <= lo || a >= hi ? [[lo, hi]] : [...a > lo ? [[lo, a]] : [], ...b < hi ? [[b, hi]] : []]);
		}
		const segments = [];
		let start = from;
		for (const [a, b] of [...merged, [to, to]]) {
			if (a - start >= t * 1.4) {
				const segment = {
					kind: "frame",
					from: start,
					to: a,
					bays: Math.max(1, Math.ceil((a - start) / 1.6))
				};
				segment.layout = planInnerFrameWallLayout(t, {
					...o,
					holes: [],
					hole: null,
					from: start,
					to: a,
					bays: segment.bays,
					solidSegment: true,
					skipRaehm: true
				});
				segments.push(segment);
			} else if ((start === from || a === to) && a - start >= t * .425) segments.push({
				kind: "boundary-jamb",
				from: start,
				to: a,
				u: start === from ? from : to
			});
			else if (a - start > 0) {
				const terminal = start === from || a === to, u = start === from ? from : to, halfPost = t * .425, halfSill = t * .45;
				const footprint = axis === "z" ? {
					x0: at - halfSill,
					x1: at + halfSill,
					z0: u - halfPost,
					z1: u + halfPost
				} : {
					x0: u - halfPost,
					x1: u + halfPost,
					z0: at - halfSill,
					z1: at + halfSill
				};
				const clearance = Math.min(...(o.holes ?? []).map((r) => Math.hypot(Math.max(0, footprint.x0 - r.x1, r.x0 - footprint.x1), Math.max(0, footprint.z0 - r.z1, r.z0 - footprint.z1))));
				if (terminal && o.sharedGirderSupports && Number.isFinite(clearance) && clearance >= .08) segments.push({
					kind: "boundary-jamb",
					from: u - halfPost,
					to: u + halfPost,
					u,
					fullFoot: true,
					clearanceM: clearance
				});
				else segments.push({
					kind: "unresolved-pier",
					issue: `Innenwand ${floorIdx}/${o.label}: Restpfeiler ${((a - start) * 100).toFixed(1)} cm bei ${start.toFixed(3)}…${a.toFixed(3)} zu schmal; Auflagerplanung ungelöst.`
				});
			}
			start = b;
		}
		return {
			split: true,
			issues,
			headSpans,
			segments
		};
	}
	const len = to - from, doorBay = o.solidSegment ? -1 : Math.floor(bays / 2);
	return {
		split: false,
		issues,
		doorBay,
		sillSpans: len < t * 1.4 ? [] : (doorBay < 0 ? [[from, to]] : [[from, from + doorBay * len / bays], [from + (doorBay + 1) * len / bays, to]]).filter(([a, b]) => b > a)
	};
}
function buildInnerWalls(kit, { cfg, dims, mats, floorMeta, stairHole, passages = [], actualGirderWallHeads = false }) {
	if (typeof actualGirderWallHeads !== "boolean") throw new Error("Actual inner-wall girder heads require an explicit boolean");
	const t = dims.timber;
	const sharedHeads = [], crossBonds = [];
	kit.group.updateMatrixWorld(true);
	const girders = actualGirderWallHeads ? kit.group.children.filter((mesh) => mesh.isMesh && mesh.userData.kind === "unterzug" && !mesh.userData.turret && !mesh.userData.oriel) : [];
	for (let fi = 0; fi < floorMeta.length; fi++) {
		const fm = floorMeta[fi];
		const { y0, h, w, d } = fm;
		const sillBearingSource = actualGirderWallHeads ? actualInnerWallLowerFloorPlane(kit, fi) : null;
		const holes = stairHole ? [stairHole(w, d, fi), stairHole(w, d, fi - 1)].filter(Boolean) : [];
		const headHoles = stairHole ? [stairHole(w, d, fi)].filter(Boolean) : [];
		const sourcePlan = planInnerWallSourceFrames({
			width: w,
			depth: d,
			timber: t,
			floorIdx: fi,
			holes,
			headHoles,
			passages: passages[fi] || [],
			sharedGirderSupports: actualGirderWallHeads
		});
		for (const frame of sourcePlan.frames.filter((row) => row.axis === "z")) {
			const ux = frame.at;
			let sharedGirderHead = null;
			if (actualGirderWallHeads) {
				const from = -d / 2 + t, to = d / 2 - t, matches = girders.filter((mesh) => {
					const data = mesh.userData, a = data.a, b = data.b;
					if (data.floorIdx !== fi || data.ceilingOf !== fi || !Array.isArray(a) || !Array.isArray(b) || a.length !== 3 || b.length !== 3 || ![...a, ...b].every(Number.isFinite)) return false;
					return Math.abs(a[0] - ux) <= 1e-6 && Math.abs(b[0] - ux) <= 1e-6 && Math.abs(a[1] - b[1]) <= 1e-6 && Math.min(a[2], b[2]) <= from && Math.max(a[2], b[2]) >= to;
				});
				if (matches.length !== 1) throw new Error(`Inner longitudinal wall ${fi}/${ux} lacks one complete actual ceiling girder source`);
				const source = matches[0], box = new THREE.Box3().setFromObject(source, true), floorY = fm.floorY ?? y0;
				if (!(box.min.y > floorY && box.min.x < ux && box.max.x > ux)) throw new Error("Actual inner-wall girder has no finite supported head plane");
				sharedGirderHead = {
					schema: "shared-actual-inner-wall-girder-head-v1",
					floorIdx: fi,
					axis: "z",
					at: ux,
					from,
					to,
					sourceUuid: source.uuid,
					sourceGeometryUuid: source.geometry.uuid,
					sourceWorldMatrix: source.matrixWorld.toArray(),
					undersideY: box.min.y,
					topY: box.max.y,
					sectionWidthM: box.max.x - box.min.x,
					floorY,
					clearPassageHeightM: box.min.y - floorY,
					postHeadY: box.min.y,
					replacesSeparateParallelRaehm: true,
					sharedDoorHead: true,
					carrierGeometryChanged: false,
					previousParallelHeadRule: {
						centerY: y0 + h - t / 2,
						widthM: t * .95,
						heightM: t * .95
					},
					sourceEvolution: "One actual ceiling girder also supplies the longitudinal wall head and passage head; posts and infill use its unchanged underside.",
					originalStockExactParityClaim: false,
					joineryApproved: false,
					capacityApproved: false
				};
				if (sharedGirderHead.clearPassageHeightM < 1.9) (kit.group.userData.constructionIssues ??= []).push(`Längsbund ${fi}: tatsächlicher gemeinsamer Unterzugkopf lässt nur ${(sharedGirderHead.clearPassageHeightM * 100).toFixed(1)} cm Durchgangshöhe.`);
				(source.userData.innerWallHeadRoles ??= []).push({ ...sharedGirderHead });
				sharedHeads.push(sharedGirderHead);
			}
			const start = kit.group.children.length;
			mkFrameWall(kit, mats, t, {
				...frame,
				y0,
				h,
				sharedGirderHead,
				sillBearingSource,
				authorMainWallMembership: actualGirderWallHeads
			});
			if (sharedGirderHead) for (const mesh of kit.group.children.slice(start)) mesh.userData.innerWallSharedHead = { ...sharedGirderHead };
		}
		const crossFrame = sourcePlan.frames.find((row) => row.axis === "x");
		if (crossFrame) {
			const zc = crossFrame.at;
			mkFrameWall(kit, mats, t, {
				...crossFrame,
				y0,
				h,
				sillBearingSource,
				authorMainWallMembership: actualGirderWallHeads
			});
			if (actualGirderWallHeads) crossBonds.push({
				floorIdx: fi,
				axis: "x",
				at: zc,
				sourceHeightM: h,
				crossingGirderSourceIds: girders.filter((mesh) => mesh.userData.floorIdx === fi).map((mesh) => mesh.uuid),
				separateCrossingFrameRetained: true,
				finiteCrossLapAuditRequired: true,
				wholeAssemblyApproved: false
			});
		}
	}
	if (actualGirderWallHeads) kit.group.userData.innerWallGirderHeads = {
		schema: "actual-source-shared-inner-wall-girder-heads-v1",
		sharedHeads,
		crossBonds,
		sharedHeadCount: sharedHeads.length,
		separateParallelHeadStocksEmitted: false,
		passagePlanesComeFromActualGirderUndersides: true,
		wholeAssemblyApproved: false,
		capacityApproved: false
	};
}
function crossStrutGirderSeats(kit, a, b, foot, normalWidthM, faceHeightM, maximumFaceHeightM, floorIdx) {
	const dy = b[1] - a[1], length = Math.hypot(b[0] - a[0], dy), seats = [];
	for (const girder of kit.group.children) {
		const data = girder.userData;
		if (!girder.isMesh || data.kind !== "unterzug" || data.floorIdx !== floorIdx || !data.a || !data.b || data.a[0] !== data.b[0] || data.a[1] !== data.b[1]) continue;
		const bounds = new THREE.Box3().setFromObject(girder, true), y = bounds.min.y;
		if (y <= foot.y || y >= b[1] || foot.z - normalWidthM / 2 < bounds.min.z || foot.z + normalWidthM / 2 > bounds.max.z) continue;
		const x = a[0] + (b[0] - a[0]) * (y - a[1]) / dy;
		const half = faceHeightM * length / (2 * dy);
		const contactWidth = Math.min(bounds.max.x, x + half) - Math.max(bounds.min.x, x - half);
		if (contactWidth <= 0) continue;
		const target = .041, requiredHalf = Math.max(target / 2, bounds.min.x + target - x, x - (bounds.max.x - target));
		const requiredFaceHeightM = 2 * dy * requiredHalf / length;
		seats.push({
			girderUuid: girder.uuid,
			undersideY: y,
			nominalContactWidthM: contactWidth,
			targetContactWidthM: target,
			faceHeightM: Math.min(maximumFaceHeightM, Math.max(faceHeightM, requiredFaceHeightM))
		});
	}
	return seats;
}
function authorInnerWallRailHeadStrut(kit, { a, b, normalWidthM, faceHeightM, maximumFaceHeightM = faceHeightM, material, upHint, receiver, data = {} }) {
	if (!receiver?.isMesh || receiver.userData.kind !== "riegel" || ![
		...a,
		...b,
		normalWidthM,
		faceHeightM
	].every(Number.isFinite) || !(b[1] > a[1] && normalWidthM > 0 && faceHeightM > 0)) throw Error("An inner head strut needs its complete rising source axis and actual through rail");
	receiver.updateWorldMatrix(true, false, true);
	const p = receiver.geometry.attributes.position, index = receiver.geometry.index, faces = [];
	for (let i = 0; i < (index?.count ?? p.count); i += 3) {
		const triangle = [
			0,
			1,
			2
		].map((k) => new THREE.Vector3().fromBufferAttribute(p, index ? index.getX(i + k) : i + k).applyMatrix4(receiver.matrixWorld));
		if (new THREE.Triangle(...triangle).getNormal(new THREE.Vector3()).y > .999999) faces.push(triangle);
	}
	const ys = faces.flat().map((point) => point.y);
	if (!ys.length || Math.min(...ys) !== Math.max(...ys)) throw Error("The actual through rail has no single finite horizontal upper seat");
	const topY = ys[0], fraction = (topY - a[1]) / (b[1] - a[1]), foot = new THREE.Vector3(...a).lerp(new THREE.Vector3(...b), fraction);
	foot.y = topY;
	if (!(fraction > 0 && fraction < 1) || !faces.some((triangle) => new THREE.Triangle(...triangle).containsPoint(foot))) throw Error("The original brace axis does not meet the finite actual rail upper seat");
	if (receiver.userData.crossRailBraceClearance) {
		const seats = crossStrutGirderSeats(kit, a, b, foot, normalWidthM, faceHeightM, maximumFaceHeightM, data.floorIdx);
		if (seats.length) {
			data = {
				...data,
				crossStrutGirderSeats: seats,
				nominalFaceHeightM: faceHeightM
			};
			faceHeightM = Math.max(faceHeightM, ...seats.map((seat) => seat.faceHeightM));
		}
	}
	const originalLengthM = new THREE.Vector3(...a).distanceTo(new THREE.Vector3(...b)), blankLengthM = foot.distanceTo(new THREE.Vector3(...b)), sectionM2 = normalWidthM * faceHeightM;
	return kit.beam(foot.toArray(), b, normalWidthM, faceHeightM, material, {
		...data,
		innerBraceSourceEvolution: {
			schema: "actual-through-rail-upper-head-strut-source-v1",
			principalFootReceiverSourceUuid: receiver.uuid,
			receiverGeometryUuid: receiver.geometry.uuid,
			actualRailTopY: topY,
			actualRailTopTriangles: faces.map((triangle) => triangle.map((point) => point.toArray())),
			originalA: a.slice(),
			originalB: b.slice(),
			authoredA: foot.toArray(),
			authoredB: b.slice(),
			normalWidthM,
			faceHeightM,
			originalBlankVolumeM3: sectionM2 * originalLengthM,
			newlyAuthoredBlankVolumeM3: sectionM2 * blankLengthM,
			declaredLowerSourceEndWasteM3: sectionM2 * (originalLengthM - blankLengthM),
			previousOuterPostHeadUnchanged: true,
			sourceAxisLineUnchanged: true,
			originalMaterialExactParityClaim: false,
			positiveComponentsDiscarded: false,
			modelAssumption: "The through rail remains continuous; both end braces become upper head struts with a level end seat machined against its actual top."
		}
	}, upHint);
}
function mkFrameWall(kit, mats, t, o) {
	const before = kit.group.children.length, result = mkFrameWallSource(kit, mats, t, o);
	if (!o.authorMainWallMembership) return result;
	const normal = o.axis === "z" ? [
		-1,
		0,
		0
	] : [
		0,
		0,
		1
	], tangent = o.axis === "z" ? [
		0,
		0,
		1
	] : [
		1,
		0,
		0
	], origin = o.axis === "z" ? [
		o.at,
		o.y0,
		o.from
	] : [
		o.from,
		o.y0,
		o.at
	];
	const frame = {
		schema: "actual-main-wall-source-membership-v1",
		family: "interior",
		id: [
			"inner",
			o.floorIdx,
			o.axis,
			o.at
		].join(":"),
		floorIdx: o.floorIdx,
		axis: o.axis,
		planeM: o.at,
		originWorldM: origin,
		tangentWorld: tangent,
		upWorld: [
			0,
			1,
			0
		],
		normalWorld: normal,
		segmentM: [o.from, o.to],
		lowerY: o.y0,
		upperY: o.sharedGirderHead?.undersideY ?? o.y0 + o.h,
		postFootDatumY: o.y0 + t / 2 + t * .9 / 2,
		postHeadDatumY: o.sharedGirderHead?.undersideY ?? o.y0 + o.h - t / 2 - t * .95 / 2,
		sectionDatums: {
			sillSectionM: t * .9,
			separateHeadSectionM: t * .95,
			rule: "post and brace source axes share the actual sill top and the actual separate-head/girder underside; no second head stock",
			previousNonsharedAxisRule: {
				footY: o.y0 + t,
				headY: o.y0 + o.h - t
			},
			originalStockExactParityClaim: false
		},
		headReceiverSourceUuids: o.sharedGirderHead ? [o.sharedGirderHead.sourceUuid] : [],
		openingReservations: (o.holes ?? []).map((hole) => ({
			x0: hole.x0,
			x1: hole.x1,
			z0: hole.z0,
			z1: hole.z1
		})),
		outgoingHeadReservations: (o.headHoles ?? []).map((hole) => ({
			x0: hole.x0,
			x1: hole.x1,
			z0: hole.z0,
			z1: hole.z1
		})),
		sourceMembershipOnly: true,
		joineryApproved: false
	};
	const sillBottom = o.sillBearingSource?.actualSillBottomY;
	if (!Number.isFinite(sillBottom)) throw Error("Authored inner-wall membership lost its actual lower-floor sill datum");
	frame.sectionDatums.sillWidthM = o.sillWidthM ?? t * .9;
	frame.sectionDatums.sillHeightM = frame.postFootDatumY - sillBottom;
	frame.sectionDatums.sillBottomY = sillBottom;
	frame.sectionDatums.sillTopY = frame.postFootDatumY;
	frame.sillBearingSource = o.sillBearingSource;
	for (const root of kit.group.children.slice(before)) root.traverse((mesh) => {
		if (mesh.isMesh && mesh.userData.inner === true && !mesh.userData.mainWallSourceFrame) mesh.userData.mainWallSourceFrame = { ...frame };
	});
	return result;
}
function clipCrossRailFace(points, axis, limit, sign) {
	const clipped = [];
	for (let i = 0; i < points.length; i++) {
		const a = points[i], b = points[(i + 1) % points.length];
		const da = sign * (a.getComponent(axis) - limit), db = sign * (b.getComponent(axis) - limit);
		if (da >= 0) clipped.push(a);
		if (da < 0 !== db < 0) clipped.push(a.clone().lerp(b, da / (da - db)));
	}
	return clipped;
}
function crossRailBraceClearance(kit, frame, from, to, nominalY, section, postHeadY) {
	if (!frame.authorMainWallMembership || frame.axis !== "x") return null;
	const half = section / 2, front = frame.at - half, back = frame.at + half;
	const ranges = [];
	for (const mesh of kit.group.children) {
		const data = mesh.userData;
		if (!mesh.isMesh || data.kind !== "strebe" || data.floorIdx !== frame.floorIdx || data.mainWallSourceFrame?.family !== "interior" || data.mainWallSourceFrame.axis !== "z") continue;
		const bounds = new THREE.Box3().setFromObject(mesh, true);
		if (bounds.max.x <= from || bounds.min.x >= to || bounds.max.z <= front || bounds.min.z >= back) continue;
		const p = mesh.geometry.attributes.position, index = mesh.geometry.index;
		let bottom = Infinity, top = -Infinity;
		for (let i = 0; i < (index?.count ?? p.count); i += 3) {
			let face = [
				0,
				1,
				2
			].map((k) => new THREE.Vector3().fromBufferAttribute(p, index ? index.getX(i + k) : i + k).applyMatrix4(mesh.matrixWorld));
			face = clipCrossRailFace(clipCrossRailFace(face, 0, from, 1), 0, to, -1);
			face = clipCrossRailFace(clipCrossRailFace(face, 2, front, 1), 2, back, -1);
			for (const point of face) {
				bottom = Math.min(bottom, point.y);
				top = Math.max(top, point.y);
			}
		}
		if (bottom < top) ranges.push({
			braceUuid: mesh.uuid,
			bottom,
			top
		});
	}
	const fitM = 25e-5, avoided = [];
	let centerY = nominalY;
	for (const range of ranges.sort((a, b) => a.bottom - b.bottom)) {
		if (centerY - half >= range.top || centerY + half <= range.bottom) continue;
		centerY = range.top + half + fitM;
		avoided.push(range);
	}
	if (!avoided.length || centerY + half >= postHeadY) return null;
	return {
		nominalY,
		centerY,
		fitM,
		avoided
	};
}
function mkFrameWallSource(kit, mats, t, o) {
	const { y0, axis, at, from, to, bays, floorIdx, hole } = o;
	const sillSectionM = t * .9, headSectionM = t * .95, actualSillTopY = y0 + t / 2 + sillSectionM / 2, actualSeparateHeadBottomY = y0 + o.h - t / 2 - headSectionM / 2;
	const sharedHead = o.sharedGirderHead ?? null, h = sharedHead ? sharedHead.undersideY - y0 + t : o.h, postHeadY = sharedHead ? sharedHead.undersideY : o.authorMainWallMembership ? actualSeparateHeadBottomY : y0 + h - t, postFootY = sharedHead || o.authorMainWallMembership ? actualSillTopY : y0 + t;
	if (sharedHead && !(postHeadY > postFootY)) throw new Error("Inner wall has no positive post clear span below its actual head");
	const P = (u, y) => axis === "z" ? [
		at,
		y,
		u
	] : [
		u,
		y,
		at
	];
	const nominalSillBottomY = y0 + t / 2 - sillSectionM / 2, sillBottomY = o.authorMainWallMembership ? o.sillBearingSource?.actualSillBottomY : nominalSillBottomY, sillHeightM = actualSillTopY - sillBottomY, sillCenterY = (actualSillTopY + sillBottomY) / 2;
	if (!Number.isFinite(sillBottomY) || !(sillHeightM > 0) || o.authorMainWallMembership && sillBottomY > nominalSillBottomY) throw Error("The inner sill must extend down to its actual structural floor plane while retaining its top");
	const sillWidthM = o.sillWidthM ?? sillSectionM;
	const addSill = (a, b, data) => !o.authorMainWallMembership ? kit.beam(P(a, y0 + t / 2), P(b, y0 + t / 2), sillWidthM, sillSectionM, mats.timber, data) : kit.beam(P(a, sillCenterY), P(b, sillCenterY), sillWidthM, sillHeightM, mats.timber, {
		...data,
		innerSillSourceEvolution: {
			schema: "actual-inner-sill-lower-floor-extension-v1",
			bearingSource: o.sillBearingSource,
			nominalBottomY: nominalSillBottomY,
			actualBottomY: sillBottomY,
			unchangedTopY: actualSillTopY,
			widthM: sillWidthM,
			nominalHeightM: sillSectionM,
			authoredHeightM: sillHeightM,
			addedSourceM3: (b - a) * sillWidthM * (nominalSillBottomY - sillBottomY),
			topAndPostBraceFeetUnchanged: true,
			originalStockExactParityClaim: false
		}
	});
	const layout = o.sourceFrameLayout ?? planInnerFrameWallLayout(t, o);
	if (layout.issues.length) (kit.group.userData.constructionIssues ??= []).push(...layout.issues);
	if (layout.split) {
		if (!sharedHead) for (const [a, b] of layout.headSpans) kit.beam(P(a, y0 + h - t / 2), P(b, y0 + h - t / 2), headSectionM, headSectionM, mats.timber, {
			kind: "raehm",
			label: o.label + "-Rähm",
			floorIdx,
			inner: true
		});
		for (const segment of layout.segments) if (segment.kind === "frame") mkFrameWall(kit, mats, t, {
			...o,
			holes: [],
			hole: null,
			from: segment.from,
			to: segment.to,
			bays: segment.bays,
			solidSegment: true,
			skipRaehm: true,
			sourceFrameLayout: segment.layout
		});
		else if (segment.kind === "boundary-jamb") {
			const footprint = segment.fullFoot ? { terminalJambFoot: {
				from: segment.from,
				to: segment.to,
				axis,
				at,
				clearanceM: segment.clearanceM
			} } : {};
			addSill(segment.from, segment.to, {
				kind: "schwelle",
				label: o.label + "-Schwelle",
				floorIdx,
				inner: true,
				...footprint
			});
			kit.beam(P(segment.u, postFootY), P(segment.u, postHeadY), t * .85, t * .85, mats.timber, {
				kind: "bundstaender",
				label: o.label + "-Randständer",
				floorIdx,
				inner: true,
				boundaryJamb: true,
				...footprint
			});
		} else if (segment.issue) (kit.group.userData.constructionIssues ??= []).push(segment.issue);
		return;
	}
	const inHole = (u) => {
		if (!hole) return false;
		return axis === "z" ? at > hole.x0 - .25 && at < hole.x1 + .25 && u > hole.z0 - .25 && u < hole.z1 + .25 : at > hole.z0 - .25 && at < hole.z1 + .25 && u > hole.x0 - .25 && u < hole.x1 + .25;
	};
	const len = to - from;
	if (len < t * 1.4) return;
	const up = axis === "z" ? [
		0,
		0,
		1
	] : [
		1,
		0,
		0
	];
	const doorBay = layout.doorBay;
	const sillSpans = layout.sillSpans;
	for (const [a, b] of sillSpans) if (b > a) addSill(a, b, {
		kind: "schwelle",
		label: o.label + "-Schwelle",
		floorIdx,
		inner: true,
		noPick: true
	});
	if (!sharedHead && !o.skipRaehm) kit.beam(P(from, y0 + h - t / 2), P(to, y0 + h - t / 2), headSectionM, headSectionM, mats.timber, {
		kind: "raehm",
		label: o.label + "-Rähm",
		floorIdx,
		inner: true
	});
	const us = [];
	for (let i = 0; i <= bays; i++) us.push(from + i * len / bays);
	for (let i = 0; i <= bays; i++) {
		if (inHole(us[i])) continue;
		const isEnd = i === 0 || i === bays;
		kit.beam(P(us[i], postFootY), P(us[i], postHeadY), t * .85, t * .85, mats.timber, {
			kind: isEnd ? "bundstaender" : "staender",
			label: o.label,
			floorIdx,
			inner: true,
			noPick: !isEnd
		});
	}
	const railHeadStruts = o.authorMainWallMembership && o.label === "Querbund" && o.solidSegment && bays === 1 && doorBay < 0, pendingHeadStruts = [];
	let actualHeadStrutRail = null;
	const braceDepth = o.authorMainWallMembership ? Math.max(.082, t * .7) : t * .7;
	const railDepth = o.authorMainWallMembership ? Math.max(.082, t * .75) : t * .75;
	for (const e of [0, 1]) {
		if (o.solidSegment && len < .8) continue;
		const u0 = e ? us[bays] : us[0], u1 = e ? us[bays - 1] : us[1];
		if (inHole(u0) || inHole(u1)) continue;
		const a = P(u1, o.authorMainWallMembership ? postFootY : y0 + t), b = P(u0, o.authorMainWallMembership ? postHeadY : y0 + h - t), data = {
			kind: "strebe",
			label: o.label + "-Strebe",
			floorIdx,
			inner: true,
			noPick: true,
			...braceDepth > t * .7 ? { innerLapDepthFit: {
				nominalDepthM: t * .7,
				authoredDepthM: braceDepth,
				minimumRestM: .04
			} } : {}
		};
		if (railHeadStruts) pendingHeadStruts.push({
			a,
			b,
			data
		});
		else kit.beam(a, b, braceDepth, t * .8, mats.timber, data, up);
	}
	for (let i = 0; i < bays; i++) {
		const u0 = us[i], u1 = us[i + 1], cw = u1 - u0, uc = (u0 + u1) / 2;
		if (inHole(uc) || inHole(u0) || inHole(u1)) continue;
		if (i === doorBay) {
			if (sharedHead) continue;
			const dH = Math.min(h - t * 2.4, 2);
			kit.beam(P(u0, y0 + dH + t * .5), P(u1, y0 + dH + t * .5), t * .8, t * .9, mats.timber, {
				kind: "sturzriegel",
				floorIdx,
				inner: true,
				noPick: true
			});
			const oh = h - dH - t * 2.2;
			if (oh > .06) {
				const m = kit.box(0, 0, 0, 1, 1, 1, mats.plasterInner, {
					kind: "gefach",
					label: "Innenwand",
					floorIdx,
					inner: true,
					noPick: true
				});
				const c = P(uc, y0 + dH + t + oh / 2);
				m.position.set(c[0], c[1], c[2]);
				m.scale.set(axis === "z" ? t * .5 : cw - t, oh, axis === "z" ? cw - t : t * .5);
			}
			continue;
		}
		const nominalY = y0 + h * .5;
		const braceClearance = crossRailBraceClearance(kit, o, u0, u1, nominalY, t * .75, postHeadY);
		const railY = braceClearance?.centerY ?? nominalY;
		const rail = kit.beam(P(u0, railY), P(u1, railY), railDepth, t * .75, mats.timber, {
			kind: "riegel",
			floorIdx,
			inner: true,
			noPick: true,
			...braceClearance ? { crossRailBraceClearance: braceClearance } : {}
		});
		if (railHeadStruts) actualHeadStrutRail = rail;
		const m = kit.box(0, 0, 0, 1, 1, 1, mats.plasterInner, {
			kind: "gefach",
			label: "Innenwand",
			floorIdx,
			inner: true
		});
		const c = P(uc, y0 + h / 2);
		m.position.set(c[0], c[1], c[2]);
		m.scale.set(axis === "z" ? t * .5 : cw - t * .85, h - t * 2, axis === "z" ? cw - t * .85 : t * .5);
	}
	if (pendingHeadStruts.length) {
		if (pendingHeadStruts.length !== 2 || !actualHeadStrutRail) throw Error("The one-bay cross bond lost its common rail or two source head struts");
		for (const row of pendingHeadStruts) authorInnerWallRailHeadStrut(kit, {
			...row,
			normalWidthM: braceDepth,
			faceHeightM: t * .8,
			maximumFaceHeightM: t * .85,
			material: mats.timber,
			upHint: up,
			receiver: actualHeadStrutRail
		});
	}
}
function buildChimney(kit, { cfg, dims, mats, floorMeta, roofBaseY, dachMass }) {
	const top = floorMeta[floorMeta.length - 1];
	const g0 = cfg.gables?.[0];
	const pitch = dachMass?.pitch ?? parseFloat(g0?.pitch || 1.2);
	const half = dachMass?.half ?? (top.w + .6) / 2;
	const ridge = dachMass?.ridgeY ?? roofBaseY + half * pitch;
	const x = -.8, z = -dims.depth * .18;
	const yDach = roofBaseY + pitch * Math.max(0, half - Math.abs(x - (dachMass?.xC ?? 0)));
	const h = Math.max(ridge + .5, yDach + 1);
	{
		const g = new THREE.BoxGeometry(.75, h, .75);
		const pos = g.getAttribute("position"), nor = g.getAttribute("normal"), uv = [];
		for (let i = 0; i < pos.count; i++) {
			const ax = Math.abs(nor.getX(i)), ay = Math.abs(nor.getY(i)), az = Math.abs(nor.getZ(i));
			let u, w;
			if (ay > ax && ay > az) {
				u = pos.getX(i);
				w = pos.getZ(i);
			} else if (ax > az) {
				u = pos.getZ(i);
				w = pos.getY(i);
			} else {
				u = pos.getX(i);
				w = pos.getY(i);
			}
			uv.push(u, w);
		}
		g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
		g.translate(x, h / 2 + .02, z);
		kit.add(new THREE.Mesh(g, mats.brick), {
			kind: "schornstein",
			floorIdx: 0
		});
	}
	kit.box(x, h + .06, z, .9, .12, .9, mats.stone, {
		kind: "schornstein",
		label: "Kaminabdeckung",
		noPick: true
	});
	{
		const yRoof = yDach + .21;
		const ang = Math.atan(pitch);
		const m = kit.box(x, yRoof, z, 1.15, .03, 1.15, mats.iron, {
			kind: "kehlblech",
			label: "Kaminverwahrung (Blech)",
			roof: true,
			noPick: true,
			noShadow: true
		});
		m.rotation.z = ang;
		const keil = kit.box(-.35000000000000003, yRoof + .1, z, .18, .16, .85, mats.iron, {
			kind: "kehlblech",
			label: "Kaminkeil",
			roof: true,
			noPick: true,
			noShadow: true
		});
		keil.rotation.z = ang;
	}
}
function buildExtras(kit, ctx) {
	buildPentRoofs(kit, ctx);
	buildOriels(kit, ctx);
	buildTurrets(kit, ctx);
}
function buildPentRoofs(kit, { cfg, dims, mats, floorMeta }) {
	const { cols } = dims;
	const t = dims.timber;
	for (let fi = 0; fi < floorMeta.length; fi++) {
		const state = cfg.floors[fi].pentRoof || "none";
		if (state === "none") continue;
		const fm = floorMeta[fi];
		const yTop = fm.y0 + fm.h;
		const rH = .42, rD = .62;
		const zWall = fm.d / 2;
		const ang = Math.atan2(rH, rD);
		const mk = (x1, x2) => {
			const len = x2 - x1;
			if (len < .3) return;
			if (buildPostBornePentRoof(kit, {
				floorIdx: fi,
				x1,
				x2,
				timber: t,
				mats,
				roofDepth: rD,
				rise: rH
			})) return;
			const zP = zWall + rD - .05;
			const yP = yTop - rH;
			const asym = parseFloat(cfg.asym) || 0;
			const achsen = [];
			for (let i = 0; i <= cols; i++) {
				const ax = -fm.w / 2 + cellX(i, cols, fm.w, asym);
				if (ax > x1 - .05 && ax < x2 + .05) achsen.push(ax);
			}
			if (achsen.length < 2) {
				achsen.length = 0;
				const n = Math.max(2, Math.round(len / .9));
				for (let i = 0; i <= n; i++) achsen.push(x1 + len * i / n);
			}
			for (let i = 0; i < achsen.length; i++) {
				const x = achsen[i];
				kit.beam([
					x,
					yP - .55,
					zWall + .03
				], [
					x,
					yP - .04,
					zP - .03
				], t * .6, t * .95, mats.timber, {
					kind: "knagge",
					label: "Wetterdach-Knagge",
					noPick: i > 0,
					floorIdx: fi
				}, [
					1,
					0,
					0
				]);
				kit.beam([
					x,
					yTop + .02,
					zWall + .04
				], [
					x,
					yP + .04,
					zP
				], t * .5, t * .6, mats.timber, {
					kind: "sparren",
					label: "Wetterdach-Sparren",
					noPick: true,
					floorIdx: fi
				}, [
					1,
					0,
					0
				]);
			}
			kit.beam([
				x1 - .05,
				yP,
				zP
			], [
				x2 + .05,
				yP,
				zP
			], t * .65, t * .75, mats.timber, {
				kind: "raehm",
				label: "Wetterdach-Pfette",
				noPick: true,
				floorIdx: fi
			});
			const slabLen = Math.hypot(rH, rD) + .2;
			const m = kit.box((x1 + x2) / 2, yTop - rH / 2 + .05, zWall + rD / 2, len + .14, .07, slabLen, mats.roofTile, {
				kind: "ziegel",
				label: "Wetterdach",
				floorIdx: fi
			});
			m.rotation.x = ang;
			kit.beam([
				x1 - .07,
				yP - .1,
				zWall + rD + .06
			], [
				x2 + .07,
				yP - .1,
				zWall + rD + .06
			], .045, .11, mats.timberDark, {
				kind: "traufbohle",
				label: "Wetterdach-Traufbrett",
				noPick: true,
				floorIdx: fi
			});
		};
		const w = fm.w;
		const oriHier = cfg.floors[fi].oriel, oriOben = cfg.floors[fi + 1]?.oriel;
		const ori = oriHier && oriHier !== "none" ? oriHier : oriOben && oriOben !== "none" ? oriOben : "none";
		if (ori && ori !== "none") {
			const asym0 = parseFloat(cfg.asym) || 0;
			let bi = ori === "left" ? 1 : ori === "right" ? cols - 2 : Math.floor(cols / 2);
			bi = Math.max(0, Math.min(cols - 1, bi));
			const eL = -fm.w / 2 + cellX(bi, cols, fm.w, asym0) - .35;
			const eR = -fm.w / 2 + cellX(bi + 1, cols, fm.w, asym0) + .35;
			const mk0 = mk;
			const mkL = (a, b) => {
				if (b <= eL || a >= eR) return mk0(a, b);
				if (a < eL - .3) mk0(a, eL);
				if (b > eR + .3) mk0(eR, b);
			};
			if (state === "full") mkL(-w / 2, w / 2);
			else if (state === "center") mkL(-w * .35, w * .35);
			else if (state === "sides") {
				mkL(-w / 2, -w * .2);
				mkL(w * .2, w / 2);
			} else if (state === "left") mkL(-w / 2, -w * .1);
			else if (state === "right") mkL(w * .1, w / 2);
			continue;
		}
		if (state === "full") mk(-w / 2, w / 2);
		else if (state === "center") mk(-w * .35, w * .35);
		else if (state === "sides") {
			mk(-w / 2, -w * .2);
			mk(w * .2, w / 2);
		} else if (state === "left") mk(-w / 2, -w * .1);
		else if (state === "right") mk(w * .1, w / 2);
	}
}
function buildOriels(kit, { cfg, dims, mats, floorMeta, winBase }) {
	const t = dims.timber;
	for (const pos of [
		"left",
		"center",
		"right"
	]) {
		let seqStart = -1;
		for (let j = 0; j <= floorMeta.length; j++) {
			const has = j < floorMeta.length && cfg.floors[j].oriel === pos;
			if (has && seqStart < 0) seqStart = j;
			else if (!has && seqStart >= 0) {
				buildOrielRun(kit, {
					cfg,
					dims,
					mats,
					floorMeta,
					seqStart,
					seqEnd: j - 1,
					pos,
					t,
					winBase
				});
				seqStart = -1;
			}
		}
	}
}
function replaceAddedSillStubWithOrielArm(kit, arm, stubs) {
	const floor = kit.group.userData.mainWallJoistBearingPlans?.find((plan) => plan.floorIdx === arm.userData.floorIdx - 1);
	if (!floor) return;
	const x = arm.userData.a[0], stations = floor.addedLoadlineStations.filter((station) => station.kind === "stichbalken" && station.side === "front" && Math.abs(station.stationM - x) < 1e-10);
	if (!stations.length) return;
	const lines = new Set(stations.map((station) => station.lineId)), matches = stubs.filter((stub) => stub.parent === kit.group && Math.abs(stub.userData.a[0] - x) < 1e-10 && stub.userData.mainWallBearingLineIds?.some((id) => lines.has(id)));
	if (matches.length !== 1) throw Error("Die zusätzliche Stichbalkenstation am mittleren Erkerarm ist nicht eindeutig.");
	const stub = matches[0], rows = floor.sourceLines.flatMap((line) => line.actualJoistContacts.filter((row) => row.sourceUuid === stub.uuid).map((row) => ({
		line,
		row
	})));
	if (!rows.length || rows.some(({ line }) => !lines.has(line.id)) || stub.userData.mainWallBearingLineIds.some((id) => !rows.some(({ line }) => line.id === id))) throw Error("Der mittlere Erkerarm kann nicht alle Auflagerrollen des zusätzlichen Stichbalkens übernehmen.");
	arm.updateWorldMatrix(true, false);
	stub.updateWorldMatrix(true, false);
	const oldTop = new THREE.Box3().setFromObject(stub, true).max.y, newTop = new THREE.Box3().setFromObject(arm, true).max.y;
	const covers = prepareFloorCoverage([arm], oldTop, { heightTolerance: 1e-8 });
	if (Math.abs(newTop - oldTop) > 1e-8 || rows.some(({ row }) => !covers({ outline: row.polygonXZ }).covered)) throw Error("Der mittlere Erkerarm trägt nicht die vollständige ursprüngliche Schwellenfläche.");
	for (const { row } of rows) Object.assign(row, {
		sourceUuid: arm.uuid,
		geometryUuid: arm.geometry.uuid,
		kind: arm.userData.kind,
		sourceType: "joist"
	});
	arm.userData.mainWallBearingLineIds = [...new Set(rows.map(({ line }) => line.id))];
	stub.removeFromParent();
	const pickIndex = kit.pickables.indexOf(stub);
	if (pickIndex >= 0) kit.pickables.splice(pickIndex, 1);
}
function buildOrielRun(kit, { cfg, dims, mats, floorMeta, seqStart, seqEnd, pos, t, winBase }) {
	const existingParts = new Set(kit.group.children);
	const { cols, bayW } = dims;
	const fEnd = floorMeta[seqEnd], fStart = floorMeta[seqStart];
	const span = orielRunSpan(cfg, cols, floorMeta.map((f) => f.w), t, seqStart);
	if (!span) return;
	let xC = span.centerX;
	const orielW = span.rearWidth / 1.06;
	let { frontWidth: cW, sideWidth: sW, projection: depth } = orielSection(span.rearWidth);
	const frontZ = Math.max(...floorMeta.slice(seqStart, seqEnd + 1).map((f) => f.d / 2)) + depth;
	depth = frontZ - fStart.d / 2;
	kit.group.updateMatrixWorld(true);
	const stubs = seqStart > 0 ? kit.group.children.filter((m) => m.userData.kind === "stichbalken" && m.userData.floorIdx === seqStart - 1 && m.userData.a && m.userData.b && Math.abs(m.userData.a[0] - m.userData.b[0]) < 1e-6 && Math.abs(Math.max(m.userData.a[2], m.userData.b[2]) - fStart.d / 2) < .01) : [];
	const nearest = (side) => stubs.filter((m) => side * (m.userData.a[0] - span.centerX) > 0).sort((a, b) => Math.abs(a.userData.a[0] - (span.centerX + side * cW / 2)) - Math.abs(b.userData.a[0] - (span.centerX + side * cW / 2)))[0];
	const shared = [nearest(-1), nearest(1)].map((m, i) => m && Math.abs(m.userData.a[0] - (span.centerX + (i ? 1 : -1) * cW / 2)) < .2 ? m : null);
	if (shared.some(Boolean)) {
		const left = shared[0]?.userData.a[0] ?? span.centerX - cW / 2;
		const right = shared[1]?.userData.a[0] ?? span.centerX + cW / 2;
		xC = (left + right) / 2;
		cW = right - left;
		sW = Math.max(0, (span.rearWidth - cW) / 1.6);
	}
	const yBot = fStart.y0, yTop = fEnd.y0 + fEnd.h;
	const zWall = fStart.d / 2;
	const isAuslucht = seqStart === 0;
	const bearingTop = isAuslucht ? yBot : floorMeta[seqStart - 1].y0 + floorMeta[seqStart - 1].h;
	const kragW = Math.max(t * .9, .18), kragH = isAuslucht ? .24 : yBot - bearingTop;
	if (!Number.isFinite(kragH) || kragH <= 0) throw new Error("Erker: ungültige Balkenzone zwischen Rähm und Boden");
	const yKrag = yBot - kragH / 2;
	const bind = Math.max(1.15, depth * 1.2);
	const nK = 3;
	if (!isAuslucht) {
		kit.group.updateMatrixWorld(true);
		const receivers = kit.group.children.filter((m) => m.isMesh && m.userData.joist && m.userData.floorIdx === seqStart - 1 && m.userData.a && m.userData.b && Math.abs(m.userData.a[2] - m.userData.b[2]) < 1e-6).map((m) => {
			const b = new THREE.Box3().setFromObject(m);
			return {
				id: m.uuid,
				x0: b.min.x,
				x1: b.max.x,
				y0: b.min.y,
				y1: b.max.y,
				z0: b.min.z,
				z1: b.max.z
			};
		});
		for (let i = 0; i < nK; i++) {
			const kx = xC - cW / 2 + cW * i / 2;
			const receiver = selectOrielReceiver(receivers, {
				x: kx,
				width: kragW,
				bottom: bearingTop,
				top: yBot,
				wallZ: floorMeta[seqStart - 1].d / 2
			});
			if (!receiver) (kit.group.userData.constructionIssues ??= []).push(`Erker-Kragbalken ${i + 1}: kein passender Querbalken für den rückwärtigen Anschluss.`);
			const original = i !== 1 ? shared[i === 0 ? 0 : 1] : null;
			const arm = kit.beam([
				kx,
				yKrag,
				receiver?.z1 ?? zWall - bind
			], [
				kx,
				yKrag,
				zWall + depth - t * .4
			], kragW, kragH, mats.timber, {
				kind: "kragbalken",
				label: "Erker-Kragbalken",
				floorIdx: seqStart,
				noPick: i > 0,
				receiverId: receiver?.id,
				supportsMainFacade: !!original,
				mainFacadeZ: original ? fStart.d / 2 : void 0
			});
			if (i === 1 && receiver) replaceAddedSillStubWithOrielArm(kit, arm, stubs);
			if (original) {
				bindOrielFacadeStub(arm, original);
				kit.group.remove(original);
				const pickIndex = kit.pickables.indexOf(original);
				if (pickIndex >= 0) kit.pickables.splice(pickIndex, 1);
			}
		}
	} else {
		const baseTop = yBot - .09;
		const baseBottom = Math.min(0, baseTop - .2);
		const basePlan = planOrielStorey({
			floor: fStart,
			floorIdx: 0,
			centerX: span.centerX,
			frontCenterX: xC,
			frontWidth: cW,
			rearWidth: span.rearWidth,
			projection: depth
		});
		const coreOutline = orielPlinthOutline(basePlan, t / 2), capOutline = orielPlinthOutline(basePlan, t / 2 + .025);
		const mainBase = kit.group.children.find((m) => m.isMesh && m.userData.kind === "sockel" && m.userData.floorIdx === -1 && !m.userData.oriel);
		let cutter = null, mainBounds = null, slopePlane = null;
		if (mainBase && cfg.sockelStyle === "stein_gerade") {
			const b = new THREE.Box3().setFromObject(mainBase);
			mainBounds = b;
			cutter = [
				[b.min.x, b.min.z],
				[b.max.x, b.min.z],
				[b.max.x, b.max.z],
				[b.min.x, b.max.z]
			];
		} else if (mainBase && cfg.sockelStyle === "stein_schraeg") {
			mainBase.updateMatrixWorld(true);
			mainBounds = new THREE.Box3().setFromObject(mainBase);
			const g = mainBase.geometry, p = g.attributes.position, index = g.index;
			for (let i = 0; i < (index?.count ?? p.count); i += 3) {
				const v = [
					0,
					1,
					2
				].map((j) => new THREE.Vector3().fromBufferAttribute(p, index ? index.getX(i + j) : i + j).applyMatrix4(mainBase.matrixWorld));
				const plane = new THREE.Plane().setFromCoplanarPoints(...v);
				if (plane.normal.z > .5) {
					slopePlane = plane;
					break;
				}
			}
			if (!slopePlane) (kit.group.userData.constructionIssues ??= []).push("Auslucht-Sockel: Vorderfläche des geneigten Hauptsockels nicht bestimmbar.");
		} else if (mainBase) (kit.group.userData.constructionIssues ??= []).push("Auslucht-Sockel: Verbindung zu diesem Hauptsockeltyp noch ungeprüft.");
		const ccw = (p) => THREE.ShapeUtils.area(p.map((v) => new THREE.Vector2(...v))) < 0 ? [...p].reverse() : p;
		const emitBase = (outline, lo, hi, material, label, noPick = false) => {
			const levels = [
				lo,
				...mainBounds ? [mainBounds.min.y, mainBounds.max.y].filter((y) => y > lo + 1e-7 && y < hi - 1e-7) : [],
				hi
			].sort((a, b) => a - b);
			for (let i = 0; i < levels.length - 1; i++) {
				const bottom = levels[i], top = levels[i + 1], mid = (bottom + top) / 2;
				const inMainHeight = mainBounds && mid >= mainBounds.min.y && mid <= mainBounds.max.y;
				if (slopePlane && inMainHeight) {
					const geometry = orielSlopedPlinthGeometry({
						outline,
						floorBottom: bottom,
						floorTop: top
					}, slopePlane);
					if (geometry) kit.add(new THREE.Mesh(geometry, material), {
						kind: "sockel",
						label,
						floorIdx: 0,
						oriel: true,
						noPick,
						plinthOutline: outline,
						mainPlinthPlane: [...slopePlane.normal.toArray(), slopePlane.constant]
					});
					continue;
				}
				const clipped = cutter && inMainHeight;
				for (const part of clipped ? subtractConvex(ccw(outline), cutter) : [outline]) kit.add(new THREE.Mesh(orielFloorGeometry({
					outline: part,
					floorBottom: bottom,
					floorTop: top
				}), material), {
					kind: "sockel",
					label,
					floorIdx: 0,
					oriel: true,
					noPick,
					plinthOutline: part
				});
			}
		};
		emitBase(coreOutline, baseBottom, baseTop, mats.rugged, "Auslucht-Sockel");
		emitBase(capOutline, baseTop, yBot, mats.stone, "Sockelabdeckung", true);
	}
	if (!isAuslucht) kit.beam([
		xC - cW / 2,
		yKrag,
		zWall + depth
	], [
		xC + cW / 2,
		yKrag,
		zWall + depth
	], t * .8, kragH, mats.timberDark, {
		kind: "wechselbalken",
		label: "Erker-Stirnholz",
		floorIdx: seqStart,
		noPick: true
	});
	if (!isAuslucht) {
		kit.group.updateMatrixWorld(true);
		const supports = kit.group.children.filter((m) => m.isMesh && m.userData.floorIdx === seqStart - 1 && m.userData.wallId === "front" && ["staender", "eckstaender"].includes(m.userData.kind)).map((m) => {
			const b = new THREE.Box3().setFromObject(m);
			return {
				id: m.uuid,
				x: (b.min.x + b.max.x) / 2,
				y0: b.min.y,
				y1: b.max.y,
				zFace: b.max.z
			};
		});
		const heads = [-cW / 2, cW / 2].map((dx) => [
			xC + dx,
			bearingTop + .03,
			zWall + depth - .1
		]);
		const bracePlan = planOrielBraces(supports, heads, Math.max(.65, depth));
		if (bracePlan.issue) (kit.group.userData.constructionIssues ??= []).push(bracePlan.issue);
		for (const brace of bracePlan.braces) kit.beam(brace.foot, brace.head, Math.max(t, .14), Math.max(t * 1.4, .18), mats.timber, {
			kind: "knagge",
			label: "Erker-Bug",
			floorIdx: seqStart,
			oriel: true,
			supportId: brace.supportId
		});
	}
	for (let k = seqStart; k <= seqEnd; k++) {
		const fm = floorMeta[k];
		const y0 = fm.y0, h = fm.h;
		const storeyPlan = planOrielStorey({
			floor: fm,
			floorIdx: k,
			centerX: span.centerX,
			frontCenterX: xC,
			frontWidth: cW,
			rearWidth: span.rearWidth,
			projection: frontZ - fm.d / 2
		});
		if (k > seqStart) {
			const previous = floorMeta[k - 1], bottom = previous.y0 + previous.h, layerH = fm.y0 - bottom;
			if (layerH <= 0) throw new Error("Erker: ungültige Zwischenbalkenzone");
			const layerStart = kit.group.children.length, beamW = Math.max(.16, t * .95), rimW = t * .8;
			const rear = Math.max(previous.d / 2, fm.d / 2), middle = (rear + frontZ) / 2;
			const axes = [middle];
			if (middle - (rear + beamW / 2) > beamW) axes.unshift(rear + beamW / 2);
			if (frontZ - rimW / 2 - beamW / 2 - middle > beamW) axes.push(frontZ - rimW / 2 - beamW / 2);
			const sideX = (z, left) => {
				const f = (z - previous.d / 2) / (frontZ - previous.d / 2);
				const a = span.centerX + (left ? -1 : 1) * span.rearWidth / 2;
				return a + (xC + (left ? -1 : 1) * cW / 2 - a) * f;
			};
			for (const z of axes) kit.beam([
				sideX(z, true),
				bottom + layerH / 2,
				z
			], [
				sideX(z, false),
				bottom + layerH / 2,
				z
			], beamW, layerH, mats.timber, {
				kind: "deckenbalken",
				label: "Erker-Zwischenbalken",
				floorIdx: k,
				oriel: true
			});
			kit.beam([
				xC - cW / 2,
				bottom + layerH / 2,
				frontZ
			], [
				xC + cW / 2,
				bottom + layerH / 2,
				frontZ
			], rimW, layerH, mats.timberDark, {
				kind: "wechselbalken",
				label: "Erker-Zwischenrand",
				floorIdx: k,
				oriel: true
			});
			kit.group.updateMatrixWorld(true);
			const cuts = kit.group.children.slice(layerStart).map((m) => {
				const b = new THREE.Box3().setFromObject(m);
				return [
					[b.min.x, b.min.z],
					[b.max.x, b.min.z],
					[b.max.x, b.max.z],
					[b.min.x, b.max.z]
				];
			});
			for (const outline of orielSideFill(storeyPlan, rimW, cuts)) kit.add(new THREE.Mesh(orielFloorGeometry({
				outline,
				floorBottom: bottom,
				floorTop: fm.y0
			}), mats.timberDark), {
				kind: "fuellholz",
				label: "Erker-Zwischenfüllholz",
				floorIdx: k,
				oriel: true,
				noPick: true
			});
		}
		(kit.group.userData.orielAccessPlans ??= []).push(storeyPlan);
		if (k === seqStart && !isAuslucht) {
			kit.group.updateMatrixWorld(true);
			const cuts = kit.group.children.filter((m) => m.userData.floorIdx === k && ["Erker-Kragbalken", "Erker-Stirnholz"].includes(m.userData.label)).map((m) => {
				const b = new THREE.Box3().setFromObject(m);
				return [
					[b.min.x, b.min.z],
					[b.max.x, b.min.z],
					[b.max.x, b.max.z],
					[b.min.x, b.max.z]
				];
			});
			for (const outline of orielSideFill(storeyPlan, t * .8, cuts)) {
				const geometry = orielFloorGeometry({
					outline,
					floorBottom: bearingTop,
					floorTop: yBot
				});
				kit.add(new THREE.Mesh(geometry, mats.timberDark), {
					kind: "fuellholz",
					label: "Erker-Seitenfüllholz",
					floorIdx: k,
					oriel: true,
					noPick: true
				});
			}
		}
		kit.add(new THREE.Mesh(orielFloorGeometry(storeyPlan), mats.planks), {
			kind: "dielen",
			label: "Erkerboden",
			floorIdx: k,
			oriel: true
		});
		const { facets } = storeyPlan;
		for (const fc of facets) {
			const len = Math.hypot(fc.b[0] - fc.a[0], fc.b[1] - fc.a[1]);
			const u = [
				(fc.b[0] - fc.a[0]) / len,
				0,
				(fc.b[1] - fc.a[1]) / len
			];
			const nOut = [
				-u[2],
				0,
				u[0]
			];
			const space = {
				origin: new THREE.Vector3(fc.a[0], y0, fc.a[1]),
				u: new THREE.Vector3(...u),
				n: new THREE.Vector3(...nOut),
				toWorld(uu, yy, off = 0) {
					return [
						fc.a[0] + u[0] * uu + nOut[0] * off,
						y0 + yy,
						fc.a[1] + u[2] * uu + nOut[2] * off
					];
				},
				matrixAt(off = 0) {
					const m = new THREE.Matrix4();
					m.makeBasis(new THREE.Vector3(...u), new THREE.Vector3(0, 1, 0), new THREE.Vector3(...nOut));
					m.setPosition(fc.a[0] + nOut[0] * off, y0, fc.a[1] + nOut[2] * off);
					return m;
				}
			};
			const frameRole = {
				label: "Erker",
				noPick: true,
				floorIdx: k,
				wallId: "front",
				oriel: true
			};
			kit.beam(space.toWorld(0, t * .4, 0), space.toWorld(len, t * .4, 0), t * .8, t * .8, mats.timber, {
				...frameRole,
				kind: "schwelle"
			});
			kit.beam(space.toWorld(0, h - t * .4, 0), space.toWorld(len, h - t * .4, 0), t * .8, t * .8, mats.timber, {
				...frameRole,
				kind: "raehm"
			});
			kit.beam(space.toWorld(t * .4, 0, 0), space.toWorld(t * .4, h, 0), t * .8, t * .8, mats.timber, {
				...frameRole,
				kind: "staender"
			});
			kit.beam(space.toWorld(len - t * .4, 0, 0), space.toWorld(len - t * .4, h, 0), t * .8, t * .8, mats.timber, {
				...frameRole,
				kind: "staender"
			});
			const apertureWidth = len - t * 1.6;
			if (apertureWidth < .2) {
				if (apertureWidth > 0) {
					const infill = kit.box(0, 0, 0, apertureWidth, h - t * 1.6, t * .5, mats.plaster, {
						kind: "gefach",
						label: "Erker: geschlossenes Schmalfeld",
						floorIdx: k,
						wallId: "front"
					});
					infill.position.set(len / 2, h / 2, 0);
					infill.applyMatrix4(space.matrixAt(0));
				}
				continue;
			}
			const brY = Math.min(h * .42, 1);
			const glassY = brY + t * .375;
			const glassH = Math.min((h - t * 1.5 - glassY) / (winBase?.style === "spitzbogen" ? 1.06 : 1), 1.5);
			kit.beam(space.toWorld(t * .4, brY, 0), space.toWorld(len - t * .4, brY, 0), t * .75, t * .75, mats.timber, {
				kind: "bruestungsriegel",
				noPick: true,
				floorIdx: k,
				wallId: "front"
			});
			const pm = new THREE.Mesh(new THREE.BoxGeometry(len - t * .5, brY, t * .5), mats.plaster);
			const c1 = space.toWorld(len / 2, brY / 2, 0);
			pm.position.set(...c1);
			pm.quaternion.setFromRotationMatrix(space.matrixAt(0));
			kit.add(pm, {
				kind: "gefach",
				label: "Erkerbrüstung",
				noPick: true,
				floorIdx: k,
				wallId: "front"
			});
			const wIn = {
				...winBase || {},
				frames: false,
				shutters: "keine",
				dens: 1
			};
			const rect = {
				wX: t * .8,
				wY: glassY,
				wW: apertureWidth,
				wH: glassH,
				style: wIn.style || "quadrat",
				isFlat: false
			};
			addWindow(kit, space, {
				cl: 0,
				cw: len,
				yBot: brY,
				zoneH: glassH + t,
				timber: t,
				mats,
				win: wIn,
				wallId: "front",
				floorIdx: k,
				bay: 0,
				seed: 700 + k * 5 + fc.id.charCodeAt(0),
				rect
			});
			const contour = windowShape(rect.style, rect.wW, rect.wH).getPoints(16);
			const crown = Math.max(...contour.map((p) => p.y));
			if (rect.style !== "quadrat") {
				const curve = contour.slice(2, -1);
				const peak = curve.findIndex((p) => Math.abs(p.y - crown) < 1e-8);
				for (const half of [curve.slice(0, peak + 1), curve.slice(peak)]) {
					const a = half[0], b = half.at(-1);
					const points = [
						...half,
						new THREE.Vector2(b.x, crown),
						new THREE.Vector2(a.x, crown)
					].filter((p, i, all) => i === 0 || p.distanceTo(all[i - 1]) > 1e-8);
					if (points.length < 3 || Math.abs(THREE.ShapeUtils.area(points)) < 1e-8) continue;
					const geometry = new THREE.ExtrudeGeometry(new THREE.Shape(points), {
						depth: t * .5,
						bevelEnabled: false
					});
					geometry.translate(rect.wX, rect.wY, -t * .25);
					geometry.applyMatrix4(space.matrixAt(0));
					kit.add(new THREE.Mesh(geometry, mats.timber), {
						kind: "gefach",
						label: "Erker-Bogenzwickel",
						floorIdx: k,
						wallId: "front",
						oriel: true
					});
				}
			}
			const yK = rect.wY + crown + t * .35;
			kit.beam(space.toWorld(t * .4, yK, 0), space.toWorld(len - t * .4, yK, 0), t * .7, t * .7, mats.timber, {
				kind: "sturzriegel",
				label: "Erker-Sturz",
				noPick: true,
				floorIdx: k,
				wallId: "front"
			});
			const overH = h - t * .8 - (yK + t * .35);
			if (overH > .001) {
				const om = new THREE.Mesh(new THREE.BoxGeometry(apertureWidth, overH, t * .5), mats.plaster);
				const c3 = space.toWorld(len / 2, yK + overH / 2 + t * .35, 0);
				om.position.set(...c3);
				om.quaternion.setFromRotationMatrix(space.matrixAt(0));
				kit.add(om, {
					kind: "gefach",
					label: "Erker",
					noPick: true,
					floorIdx: k,
					wallId: "front"
				});
			}
			kit.beam(space.toWorld(t * .85, t * .55, .004), space.toWorld(len - t * .85, brY - t * .35, .004), t * .5, t * .55, mats.timber, {
				kind: "andreaskreuz",
				noPick: true,
				floorIdx: k,
				wallId: "front"
			});
			kit.beam(space.toWorld(len - t * .85, t * .55, .004), space.toWorld(t * .85, brY - t * .35, .004), t * .5, t * .55, mats.timber, {
				kind: "andreaskreuz",
				noPick: true,
				floorIdx: k,
				wallId: "front"
			});
		}
	}
	{
		const zW0 = fEnd.d / 2 - t * .2;
		const coverH = .035, beamH = t * .95;
		for (let i = 0; i < nK; i++) {
			const kx = xC - cW / 2 + cW * i / 2;
			const beamY = yTop - coverH - beamH / 2;
			kit.beam([
				kx,
				beamY,
				zW0 - .2
			], [
				kx,
				beamY,
				frontZ
			], t * .8, beamH, mats.timber, {
				kind: "deckenbalken",
				label: "Erkerdecke",
				floorIdx: seqEnd,
				noPick: true
			});
		}
		const ceilingPlan = planOrielStorey({
			floor: {
				...fEnd,
				y0: yTop - coverH,
				floorY: yTop
			},
			floorIdx: seqEnd,
			centerX: span.centerX,
			frontCenterX: xC,
			frontWidth: cW,
			rearWidth: span.rearWidth,
			projection: frontZ - fEnd.d / 2
		});
		kit.add(new THREE.Mesh(orielFloorGeometry(ceilingPlan), mats.timberDark), {
			kind: "einschub",
			label: "Erkerdecke",
			floorIdx: seqEnd,
			oriel: true,
			noPick: true
		});
	}
	for (const m of kit.group.children) if (!existingParts.has(m)) m.userData.oriel = true;
	const roofStart = kit.group.children.length;
	const wallBaseZ = fEnd.d / 2;
	const zW = Math.max(wallBaseZ, floorMeta[seqEnd + 1]?.d / 2 || wallBaseZ);
	if (frontZ - zW < .12) {
		(kit.group.userData.constructionIssues ??= []).push("Erkerdach: Vorkragung des Obergeschosses lässt keinen ausreichenden Dachraum vor der Fassade.");
		return;
	}
	const rearFraction = (zW - wallBaseZ) / (frontZ - wallBaseZ);
	const roofRearLeft = span.x0 + (xC - cW / 2 - span.x0) * rearFraction;
	const roofRearRight = span.x1 + (xC + cW / 2 - span.x1) * rearFraction;
	const roofH2 = Math.min(.55, orielW * .42);
	const covering = cfg.three?.roofTileStyle ?? "biber", supportNormal = covering === "schiefer" ? .024 : .03;
	const footprint = {
		rearLeft: roofRearLeft,
		rearRight: roofRearRight,
		frontLeft: xC - cW / 2,
		frontRight: xC + cW / 2,
		wallZ: zW,
		frontZ
	};
	const designPitch = {
		biber: 35,
		schiefer: 25
	}[covering];
	const chairRise = .282 * (frontZ + .16 - (zW - .03)) / (frontZ - (zW + .06));
	const roofRise = Math.max(roofH2 - .03, chairRise, designPitch ? orielRequiredRise(footprint, designPitch) : 0), hipDepth = .2;
	const roofClearance = .04 + supportNormal * Math.sqrt(1 + (roofRise / (frontZ + .16 - (zW - .03))) ** 2);
	const yFrontR = yTop + hipDepth + roofClearance - roofRise * .16 / (frontZ + .16 - (zW - .03));
	const yBackR = yFrontR + roofRise;
	const roofPlan = planOrielRoof({
		rearLeft: roofRearLeft,
		rearRight: roofRearRight,
		frontLeft: xC - cW / 2,
		frontRight: xC + cW / 2,
		wallZ: zW,
		frontZ,
		eaveY: yFrontR,
		rise: yBackR - yFrontR
	});
	const { P0, P1, P2, P3, R0, R1 } = roofPlan;
	roofPlan.layerOffsets = orielLayerOffsets(roofPlan, supportNormal);
	roofPlan.covering = covering;
	roofPlan.supportNormal = supportNormal;
	roofPlan.designPitch = designPitch ?? null;
	roofPlan.wallBaseZ = wallBaseZ;
	roofPlan.attachmentWallZ = zW;
	kit.add(new THREE.Mesh(orielRoofGeometry(roofPlan), mats.roofTile), {
		kind: "ziegel",
		label: "Erkerdach",
		floorIdx: seqEnd,
		wallId: "front",
		oriel: true,
		orielRoofPlan: roofPlan
	});
	for (const [a, b] of [
		[P0, P1],
		[P1, P2],
		[P2, P3]
	]) kit.beam([
		a[0],
		yFrontR - roofPlan.thickness - .045,
		a[1]
	], [
		b[0],
		yFrontR - roofPlan.thickness - .045,
		b[1]
	], .05, .09, mats.timberDark, {
		kind: "traufbohle",
		label: "Erker-Traufbrett",
		noPick: true,
		floorIdx: seqEnd,
		wallId: "front"
	});
	const supportZ = zW + .06;
	const rearSupports = roofPlan.hips.map(([a, b]) => {
		const s = (supportZ - a[2]) / (b[2] - a[2]), x = a[0] + s * (b[0] - a[0]);
		return [
			x,
			roofPlaneHeight(roofPlan.faces[0], x, supportZ) - roofClearance - hipDepth,
			supportZ
		];
	});
	const [leftRear, rightRear] = rearSupports, purlinH = .12, soleH = .08;
	kit.beam([
		leftRear[0] - .2,
		yTop + soleH / 2,
		supportZ
	], [
		rightRear[0] + .2,
		yTop + soleH / 2,
		supportZ
	], .16, soleH, mats.timber, {
		kind: "stuhlschwelle",
		label: "Erker-Dachstuhlschwelle",
		floorIdx: seqEnd,
		wallId: "front",
		oriel: true
	});
	kit.beam([
		leftRear[0] - .05,
		leftRear[1] - purlinH / 2,
		supportZ
	], [
		rightRear[0] + .05,
		rightRear[1] - purlinH / 2,
		supportZ
	], .14, purlinH, mats.timber, {
		kind: "firstpfette",
		label: "Erker-Firstbalken",
		floorIdx: seqEnd,
		wallId: "front",
		oriel: true
	});
	for (const point of rearSupports) if (point[1] - purlinH <= yTop + soleH) (kit.group.userData.constructionIssues ??= []).push("Erkerdach: zu wenig Höhe für den hinteren Pfettenstuhl.");
	else kit.beam([
		point[0],
		yTop + soleH,
		supportZ
	], [
		point[0],
		point[1] - purlinH,
		supportZ
	], .12, .12, mats.timber, {
		kind: "stuhlsaeule",
		label: "Erker-Dachstütze",
		floorIdx: seqEnd,
		wallId: "front",
		oriel: true
	});
	for (let i = 0; i < 2; i++) kit.add(new THREE.Mesh(orielHipGeometry(roofPlan, i, {
		depth: hipDepth,
		clearance: roofPlan.layerOffsets
	}), mats.timber), {
		kind: "sparren",
		label: "Erker-Gratsparren",
		floorIdx: seqEnd,
		wallId: "front",
		oriel: true,
		hipIndex: i,
		frontBearing: [
			i ? xC + cW / 2 : xC - cW / 2,
			yTop,
			frontZ
		],
		rearBearing: rearSupports[i]
	});
	const ridgeWidth = R1[0] - R0[0], commonW = .08, count = Math.max(1, Math.ceil(ridgeWidth / .6));
	if (ridgeWidth > commonW * 2) for (let i = 1; i <= count; i++) {
		const x = R0[0] + ridgeWidth * i / (count + 1);
		const face = [
			[x - commonW / 2, P1[1]],
			[x + commonW / 2, P1[1]],
			[x + commonW / 2, R0[1]],
			[x - commonW / 2, R0[1]]
		].map(([xx, zz]) => [
			xx,
			roofPlaneHeight(roofPlan.faces[0], xx, zz) - roofClearance,
			zz
		]);
		kit.add(new THREE.Mesh(orielRoofGeometry({
			faces: [face],
			thickness: hipDepth
		}), mats.timber), {
			kind: "sparren",
			label: "Erker-Sparren",
			floorIdx: seqEnd,
			wallId: "front",
			oriel: true,
			frontBearing: [
				x,
				yTop,
				frontZ
			],
			rearBearing: [
				x,
				leftRear[1],
				supportZ
			]
		});
	}
	for (let i = 0; i < 2; i++) {
		const edge = i === 0 ? [[span.x0, wallBaseZ], [xC - cW / 2, frontZ]] : [[span.x1, wallBaseZ], [xC + cW / 2, frontZ]];
		const member = planOrielWallRafter(roofPlan, i, {
			wallEdge: edge,
			wallTop: yTop,
			supportZ
		});
		if (member.issue) {
			(kit.group.userData.constructionIssues ??= []).push(`Erkerdach: ${member.issue}`);
			continue;
		}
		kit.add(new THREE.Mesh(orielRoofGeometry(member), mats.timber), {
			kind: "sparren",
			label: "Erker-Wandendsparren",
			floorIdx: seqEnd,
			wallId: "front",
			oriel: true,
			wallRafterPlan: member
		});
	}
	for (const batten of orielBattenGeometries(roofPlan, {
		spacing: {
			biber: .15,
			hohlpfanne: .33,
			stroh: .3
		}[covering] ?? .15,
		thickness: supportNormal,
		fullDeck: covering === "schiefer"
	})) kit.add(new THREE.Mesh(batten.geometry, covering === "schiefer" ? mats.planks : mats.timber), {
		kind: covering === "schiefer" ? "schalung" : "dachlatte",
		label: covering === "schiefer" ? "Erker-Dachschalung" : "Erker-Dachlatte",
		floorIdx: seqEnd,
		wallId: "front",
		oriel: true,
		noPick: true,
		battenFace: batten.faceIndex,
		battenNormal: batten.normal
	});
	for (const m of kit.group.children.slice(roofStart)) m.userData.annexRoof = true;
}
function turretFrameSectionContract(timberM, { macroTurretAttachment = false } = {}) {
	if (!Number.isFinite(timberM) || timberM <= 0) throw new Error("Invalid turret timber section");
	if (!macroTurretAttachment) return null;
	const sides = 8, post = timberM * 1.15, facetPostCaps = Array.from({ length: sides }, (_, s) => {
		const mid = (s + .5) / sides * Math.PI * 2 + Math.PI / 8;
		return {
			facet: s,
			normal: [Math.cos(mid), Math.sin(mid)],
			projectedCapM: post * (Math.abs(Math.cos(mid)) + Math.abs(Math.sin(mid)))
		};
	}), maximumPostCapM = Math.max(...facetPostCaps.map((row) => row.projectedCapM)), legacyRingWidthM = Math.max(.18, timberM), ringWidthM = Math.max(legacyRingWidthM, maximumPostCapM);
	return {
		schema: "turret-frame-role-sections-v2",
		timberM,
		primaryPostM: post,
		primaryRailM: timberM,
		braceM: timberM * .8,
		windowJambM: timberM,
		windowRailM: timberM,
		facetPostCaps,
		maximumPostCapM,
		wallDepthM: Math.max(.12, maximumPostCapM),
		ringWidthM,
		carrierM: ringWidthM,
		jointSideFitM: 25e-5,
		floorEdgeInsetDeltaM: (ringWidthM - legacyRingWidthM) / (2 * Math.cos(Math.PI / 8)),
		capacityApproved: false
	};
}
function turretMetrics(cfg, bayW, { macroTurretAttachment = false } = {}) {
	const t = (parseInt(cfg.thick) || 7) * 1.5 * .0115, sectionContract = turretFrameSectionContract(t, { macroTurretAttachment }), wallT = sectionContract?.wallDepthM ?? Math.max(.12, t * .7);
	const used = /* @__PURE__ */ new Set();
	for (const side of ["left", "right"]) {
		const run = resolveTurretStoreys(cfg.floors || [], side);
		if (run) for (let i = run.sStart; i <= run.sEnd; i++) used.add(i);
	}
	const offsets = [...used].map((i) => i === 0 ? 0 : Math.min((parseInt(cfg.floors[i].overhang) || 0) * .0115, .45));
	const storeyShift = offsets.length ? Math.max(...offsets) - Math.min(...offsets) : 0;
	const minimum = 2 * (.6 + wallT + 1.275 * t + .04 + storeyShift) / (Math.cos(Math.PI / 8) - .25);
	const maximum = bayW * 3.5;
	const tw = Math.max(minimum, Math.min((parseFloat(cfg.turretW) || 1.4) * bayW, maximum));
	const R = tw / 2;
	const OFF = R * .25;
	return {
		tw,
		R,
		OFF,
		overlap: Math.sqrt(Math.max(0, R * R - OFF * OFF)) - OFF,
		sectionContract,
		minimumDiameterM: minimum,
		maximumDiameterM: maximum
	};
}
function turretPlacement(cfg, floorMeta, side, bayW, { macroTurretAttachment = false } = {}) {
	const run = resolveTurretStoreys(cfg.floors, side);
	if (!run) return null;
	const { sStart, sEnd } = run;
	let refW = 0, refD = 0;
	for (let k = sStart; k <= sEnd; k++) {
		refW = Math.max(refW, floorMeta[k].w);
		refD = Math.max(refD, floorMeta[k].d);
	}
	const { R, OFF, tw, sectionContract } = turretMetrics(cfg, bayW, { macroTurretAttachment });
	const sx = side === "left" ? -1 : 1;
	return {
		sx,
		xC: sx * (refW / 2 + OFF),
		zC: refD / 2 + OFF,
		R,
		tw,
		refW,
		refD,
		sStart,
		sEnd,
		sectionContract
	};
}
function authorTurretUpperWallDatumSource(mesh, datumWorldY) {
	const frame = mesh.userData.turretWallSourceFrame, sourceGeometry = mesh.geometry, sourcePosition = sourceGeometry.getAttribute("position");
	if (frame?.schema !== "turret-wall-local-source-frame-v1" || !sourcePosition || sourcePosition.itemSize !== 3 || frame.lowerYM !== datumWorldY || !Number.isFinite(frame.upperYM) || frame.upperYM <= datumWorldY || mesh.matrixAutoUpdate !== false) throw new Error(`Upper turret wall is not bound to the expected shared source datum (${frame?.schema}; ${frame?.lowerYM}/${frame?.upperYM}; datum=${datumWorldY}; auto=${mesh.matrixAutoUpdate})`);
	const levels = [.../* @__PURE__ */ new Set([...frame.outerProfile.map((row) => row[1]), ...(frame.holes ?? []).flatMap((hole) => [hole.y0, hole.y1])])].sort((a, b) => a - b), levelByF32 = /* @__PURE__ */ new Map();
	for (const level of levels) {
		const key = Math.fround(level);
		if (levelByF32.has(key)) throw new Error("Upper turret wall source levels collapse in Float32");
		levelByF32.set(key, level);
	}
	if (levels[0] !== datumWorldY || levels.at(-1) !== frame.upperYM) throw new Error("Upper turret wall source levels do not share the full planned datum span");
	const lowerY = levels[0], upperY = levels.at(-1), span = upperY - lowerY, position = sourcePosition.clone(), beforeMatrix = mesh.matrixWorld.clone(), rows = [];
	mesh.updateWorldMatrix(true, false);
	const oldWorld = mesh.matrixWorld.clone();
	if (beforeMatrix.elements[4] !== 0 || beforeMatrix.elements[5] !== 1 || beforeMatrix.elements[6] !== 0 || beforeMatrix.elements[13] !== 0) throw new Error("Upper turret wall requires the authored vertical local axis");
	let maximumCorrectionM = 0, maximumCorrectionBoundM = 0;
	const oldPoint = new THREE.Vector3(), newPoint = new THREE.Vector3();
	for (let i = 0; i < sourcePosition.count; i++) {
		const oldY = sourcePosition.getY(i), level = levelByF32.get(oldY);
		if (level === void 0) throw new Error("Upper turret wall has an unplanned vertical source level");
		const localExact = (level - lowerY) / span, localY = level === lowerY ? 0 : level === upperY ? 1 : localExact;
		position.setY(i, localY);
		const bound = sourceFloat32HalfUlp(level) + span * sourceFloat32HalfUlp(localExact) + span * sourceFloat64HalfUlp(localExact) + sourceFloat64HalfUlp(span * localExact) + sourceFloat64HalfUlp(lowerY + span * localExact);
		rows.push({
			level,
			localExact,
			bound
		});
		oldPoint.fromBufferAttribute(sourcePosition, i).applyMatrix4(oldWorld);
	}
	const geometry = sourceGeometry.clone();
	geometry.setAttribute("position", position);
	geometry.boundingBox = null;
	geometry.boundingSphere = null;
	geometry.computeBoundingBox();
	geometry.computeBoundingSphere();
	mesh.geometry = geometry;
	mesh.scale.y = span;
	mesh.position.y = lowerY;
	mesh.updateMatrix();
	mesh.updateWorldMatrix(true, false);
	for (let i = 0; i < position.count; i++) {
		oldPoint.fromBufferAttribute(sourcePosition, i).applyMatrix4(oldWorld);
		newPoint.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
		const correction = Math.abs(newPoint.y - oldPoint.y), bound = rows[i].bound;
		if (correction > bound) throw new Error(`Upper turret wall source correction ${correction} exceeds its derived bound ${bound} (facet=${frame.facetIndex}; level=${rows[i].level}; old=${oldPoint.y}; new=${newPoint.y}; local=${position.getY(i)}; localMatrixY=${mesh.matrix.elements[5]}/${mesh.matrix.elements[13]}; worldMatrixY=${mesh.matrixWorld.elements[5]}/${mesh.matrixWorld.elements[13]})`);
		maximumCorrectionM = Math.max(maximumCorrectionM, correction);
		maximumCorrectionBoundM = Math.max(maximumCorrectionBoundM, bound);
	}
	const sourceDatum = {
		schema: "turret-ceiling-common-datum-source-v1",
		role: "upper-wall",
		sourceOwnerRole: "upper-wall",
		sourceOwnerUuid: mesh.uuid,
		datumWorldY,
		sourceSpanWorldY: [lowerY, upperY],
		sourcePlaneYBefore: [Math.min(...Array.from({ length: sourcePosition.count }, (_, i) => sourcePosition.getY(i))), Math.max(...Array.from({ length: sourcePosition.count }, (_, i) => sourcePosition.getY(i)))],
		sourcePlaneCorrectionM: { maximum: maximumCorrectionM },
		sourcePlaneCorrectionBoundM: { maximum: maximumCorrectionBoundM },
		maxSourcePlaneCorrectionM: maximumCorrectionM,
		maxDerivedSourcePlaneCorrectionBoundM: maximumCorrectionBoundM,
		localYRange: [0, 1],
		completeOriginalVerticesRetained: true,
		geometryAndAppearanceExceptVerticalSourceCoordinatePreserved: true,
		sourceReauthoringOnly: true,
		capacityApproved: false
	};
	mesh.userData.turretCeilingCommonDatum = sourceDatum;
	mesh.userData.turretWallSourceFrame = {
		...frame,
		lowerYM: lowerY,
		upperYM: upperY,
		localMatrix: mesh.matrix.toArray(),
		commonDatumSourceSchema: sourceDatum.schema
	};
	return sourceDatum;
}
function turretFacetYaw(facet) {
	return -(facet + 3) * Math.PI / 4;
}
function actualTurretBandAxis(member, bottom, top) {
	if (!Number.isInteger(member?.facet) || !Array.isArray(member.parts) || !member.parts.length || ![bottom, top].every(Number.isFinite) || top <= bottom) throw new Error("Turm-Bandachse braucht ein tatsächliches Facettenprofil und gültige Höhen.");
	const a0 = Math.PI / 8 + member.facet * Math.PI / 4, a1 = a0 + Math.PI / 4;
	const raw = [Math.cos(a1) - Math.cos(a0), Math.sin(a1) - Math.sin(a0)], length = Math.hypot(...raw);
	if (!(length > 1e-9)) throw new Error("Turm-Bandachse ist degeneriert.");
	const axis = raw.map((value) => value / length), across = [-axis[1], axis[0]], points = member.parts.flat();
	if (points.some((point) => !Array.isArray(point) || point.length !== 2 || !point.every(Number.isFinite))) throw new Error("Turm-Bandachse enthält ungültige tatsächliche Profilpunkte.");
	const along = points.map((point) => point[0] * axis[0] + point[1] * axis[1]);
	const cross = points.map((point) => point[0] * across[0] + point[1] * across[1]);
	const crossCenter = (Math.min(...cross) + Math.max(...cross)) / 2, y = (bottom + top) / 2;
	const at = (distance) => [
		axis[0] * distance + across[0] * crossCenter,
		y,
		axis[1] * distance + across[1] * crossCenter
	];
	const a = at(Math.min(...along)), b = at(Math.max(...along));
	if (Math.hypot(b[0] - a[0], b[2] - a[2]) <= 1e-9) throw new Error("Turm-Bandachse hat keine messbare tatsächliche Längenausdehnung.");
	return {
		a,
		b
	};
}
function buildTurrets(kit, ctx) {
	const { cfg, dims, mats, floorMeta } = ctx;
	const t = dims.timber;
	const macroTurretAttachment = ctx.macroTurretAttachment === true;
	const { tw } = turretMetrics(cfg, dims.bayW, { macroTurretAttachment });
	const commonDatumEnabled = ctx.turretCeilingCommonDatum === true;
	const transitionRuns = ["left", "right"].map((side) => ({
		side,
		run: resolveTurretStoreys(cfg.floors, side)
	})).filter((row) => row.run && row.run.sStart <= 1 && row.run.sEnd >= 2);
	if (commonDatumEnabled && (transitionRuns.length !== 1 || !Number.isFinite(floorMeta[2]?.y0))) throw new Error("Turret common-datum opt-in requires one complete floorIdx 1 to 2 turret transition");
	const commonDatumY = commonDatumEnabled ? floorMeta[2].y0 : null;
	const commonDatumRoster = commonDatumEnabled ? {
		schema: "turret-ceiling-common-datum-producer-roster-v1",
		transition: {
			lowerFloorIdx: 1,
			upperFloorIdx: 2,
			datumWorldY: commonDatumY
		},
		side: transitionRuns[0].side,
		beamOwners: [],
		wallOwners: [],
		floorSources: [],
		floorReceiverParts: [],
		sourceReauthoringOnly: true,
		wholeAssemblyApproved: false,
		capacityApproved: false
	} : null;
	for (const side of ["left", "right"]) {
		const run = resolveTurretStoreys(cfg.floors, side);
		if (!run) continue;
		const placement = ctx.turretInfo?.[side] ?? turretPlacement(cfg, floorMeta, side, dims.bayW, { macroTurretAttachment });
		buildTurretRun(kit, {
			cfg,
			dims,
			mats,
			floorMeta,
			seqStart: run.sStart,
			seqEnd: run.sEnd,
			side,
			t,
			tw,
			placement,
			turretTop: ctx.turretInfo?.[side]?.yTop,
			roofEnvelopeRecipes: ctx.turretRoofEnvelopeRecipes ?? [],
			sharedBoundaryRails: ctx.sharedTurretBoundaryRails === true || macroTurretAttachment,
			macroTurretAttachment,
			commonDatumY: commonDatumEnabled && side === transitionRuns[0]?.side ? commonDatumY : null,
			commonDatumRoster
		});
		for (let k = run.sStart + 1; k <= run.sEnd; k++) {
			const deck = planTurretFrontJoists(placement, floorMeta[k - 1], floorMeta[k], placement.sectionContract?.carrierM ?? t);
			if (deck.issue) (kit.group.userData.constructionIssues ??= []).push(deck.issue);
			for (const [i, plan] of deck.members.entries()) {
				const mesh = new THREE.Mesh(orielFloorGeometry(plan), mats.timber), ownerRole = i === 0 ? "header" : "front-joist";
				if (commonDatumY !== null && k === 2) {
					const sourceDatum = authorTurretCommonDatumSource(mesh, {
						floorBottom: plan.floorBottom,
						floorTop: plan.floorTop,
						datumWorldY: commonDatumY,
						role: "ceiling-stock",
						sourceOwnerRole: ownerRole
					});
					commonDatumRoster.beamOwners.push({
						uuid: mesh.uuid,
						ownerRole,
						kind: i === 0 ? "wechselbalken" : "deckenbalken",
						floorIdx: k - 1,
						sourceDatum
					});
				}
				kit.add(mesh, {
					kind: i === 0 ? "wechselbalken" : "deckenbalken",
					label: i === 0 ? "Turm-Deckenwechsel" : "Turm-Deckenbalken vorn",
					turret: true,
					floorIdx: k - 1,
					ceilingOf: k - 1,
					turretJoistPlan: plan
				});
			}
			for (const [i, plan] of (deck.returns || []).entries()) {
				const mesh = new THREE.Mesh(orielFloorGeometry(plan), mats.timber);
				if (commonDatumY !== null && k === 2) {
					const sourceDatum = authorTurretCommonDatumSource(mesh, {
						floorBottom: plan.floorBottom,
						floorTop: plan.floorTop,
						datumWorldY: commonDatumY,
						role: "ceiling-stock",
						sourceOwnerRole: "return"
					});
					commonDatumRoster.beamOwners.push({
						uuid: mesh.uuid,
						ownerRole: "return",
						kind: "stichbalken",
						floorIdx: k - 1,
						returnIndex: i,
						sourceDatum
					});
				}
				kit.add(mesh, {
					kind: "stichbalken",
					label: "Turm-Deckenstich",
					turret: true,
					floorIdx: k - 1,
					ceilingOf: k - 1,
					turretReturnPlan: plan
				});
			}
		}
	}
	if (commonDatumRoster) {
		if (commonDatumRoster.beamOwners.length !== 8 || commonDatumRoster.floorSources.length !== 1) throw new Error("Turret common-datum producer did not emit its complete 8-beam/1-floor-source family");
		const wallSources = kit.group.children.filter((mesh) => mesh.isMesh && mesh.userData.turretCeilingCommonDatum?.role === "upper-wall");
		if (!commonDatumRoster.wallOwners.length || wallSources.length !== commonDatumRoster.wallOwners.length || wallSources.some((mesh) => !commonDatumRoster.wallOwners.some((row) => row.uuid === mesh.uuid))) throw new Error("Turret common-datum producer did not bind every upper wall source owner");
		kit.group.userData.turretCeilingCommonDatumProducer = commonDatumRoster;
	}
	if (macroTurretAttachment) {
		const floorPlans = kit.group.userData.turretFloorPlans ?? [];
		const sourceMeshes = kit.group.children.filter((mesh) => mesh.isMesh && mesh.userData?.turret === true && (mesh.userData.turretFloorPlan || mesh.userData.turretJoistPlan || mesh.userData.turretReturnPlan));
		const sourceIds = new Set(sourceMeshes.map((mesh) => mesh.uuid));
		const missingFloorKeys = floorPlans.filter((plan) => !kit.group.children.some((mesh) => mesh.isMesh && mesh.userData?.turretFloorPlan?.key === plan.key && sourceIds.has(mesh.uuid))).map((plan) => plan.key);
		kit.group.userData.turretDeckSourcePlanReceipt = {
			schema: "turret-deck-current-source-plan-receipt-v1",
			floorSourceRows: sourceMeshes.filter((mesh) => mesh.userData.turretFloorPlan).map((mesh) => ({
				id: mesh.uuid,
				key: mesh.userData.turretFloorPlan.key,
				floorIdx: mesh.userData.floorIdx,
				kind: mesh.userData.kind
			})),
			beamSourceRows: sourceMeshes.filter((mesh) => mesh.userData.turretJoistPlan || mesh.userData.turretReturnPlan).map((mesh) => ({
				id: mesh.uuid,
				floorIdx: mesh.userData.floorIdx,
				kind: mesh.userData.kind
			})),
			missingFloorKeys,
			allFloorSourcesPresent: floorPlans.length > 0 && missingFloorKeys.length === 0,
			delegatedFinalGate: "applyTurretJoistJoints and auditTurretJoists on these same current sources",
			finalJoineryAuditRequired: true,
			structuralApproval: false
		};
	}
}
function metricHelmet(geometry, lathe = false) {
	const skin = geometry.toNonIndexed(), { position: p, uv, normal: n } = skin.attributes;
	const rings = /* @__PURE__ */ new Map();
	for (let i = 0; i < p.count; i++) {
		const y = p.getY(i);
		if (!rings.has(y)) rings.set(y, Math.hypot(p.getX(i), p.getZ(i)));
	}
	const arc = /* @__PURE__ */ new Map();
	let length = 0, last;
	for (const [y, r] of [...rings].sort(([a], [b]) => a - b)) {
		if (last) length += Math.hypot(y - last[0], r - last[1]);
		arc.set(y, length);
		last = [y, r];
	}
	const points = [
		new THREE.Vector3(),
		new THREE.Vector3(),
		new THREE.Vector3()
	];
	for (let i = 0; i < p.count; i += 3) {
		for (let k = 0; k < 3; k++) points[k].fromBufferAttribute(p, i + k);
		if (!lathe && n.getY(i) < -.99) {
			for (let k = 0; k < 3; k++) uv.setXY(i + k, points[k].x, points[k].z);
			continue;
		}
		const a = points.findIndex((v, j) => v.y === points[(j + 1) % 3].y);
		if (a < 0) continue;
		const edge = points[(a + 1) % 3], mid = points[a].clone().add(edge).multiplyScalar(.5);
		const horizontal = edge.clone().sub(points[a]).normalize();
		if (horizontal.z * mid.x - horizontal.x * mid.z > 0) horizontal.negate();
		const climb = lathe ? null : new THREE.Vector3().subVectors(points[(a + 2) % 3], mid);
		if (climb) climb.addScaledVector(horizontal, -climb.dot(horizontal)).normalize();
		for (let k = 0; k < 3; k++) {
			const v = points[k], delta = v.clone().sub(mid);
			uv.setXY(i + k, delta.dot(horizontal), lathe ? arc.get(v.y) : delta.dot(climb));
		}
	}
	geometry.dispose();
	return skin;
}
function buildTurretRun(kit, { cfg, dims, mats, floorMeta, seqStart, seqEnd, side, t, tw, placement: providedPlacement, turretTop, roofEnvelopeRecipes = [], sharedBoundaryRails = false, macroTurretAttachment = false, commonDatumY = null, commonDatumRoster = null }) {
	const fStart = floorMeta[seqStart], fEnd = floorMeta[seqEnd];
	const placement = providedPlacement ?? turretPlacement(cfg, floorMeta, side, dims.bayW, { macroTurretAttachment }), { sx, R, xC, zC, refW, refD, sectionContract } = placement;
	const tStyle = cfg.turretStyle;
	const isMassive = tStyle.startsWith("massiv_");
	if (macroTurretAttachment && isMassive) throw new Error("Macro turret attachment is currently authored for the existing timber-framed eight-facet shaft.");
	if (macroTurretAttachment && kit.warp !== 0) throw new Error("Macro turret attachment requires the unwarped current house wall frame.");
	const turretPostSection = sectionContract?.primaryPostM ?? t * 1.15;
	const turretRailSection = sectionContract?.primaryRailM ?? t;
	const turretBraceSection = sectionContract?.braceM ?? t * .8;
	const turretWindowJambSection = sectionContract?.windowJambM ?? t;
	const turretWindowRailSection = sectionContract?.windowRailM ?? t;
	const turretWindowFrameGap = t * .05;
	const turretCarrierSection = sectionContract?.carrierM ?? Math.max(t * .95, .18);
	const useSharedBoundaryRails = sharedBoundaryRails && !isMassive && kit.warp === 0;
	const macroAttachmentByFloor = /* @__PURE__ */ new Map();
	if (macroTurretAttachment) for (let k = seqStart; k <= seqEnd; k++) {
		const frame = collectMacroTurretHouseBands(kit, floorMeta, k, side);
		const endJambs = ensureMacroTurretEndJambs(kit, {
			cfg,
			floorMeta,
			floorIdx: k,
			side,
			t,
			mats
		});
		const receipt = {
			schema: "turret-wall-attachment-producer-receipt-v1",
			side,
			floorIdx: k,
			houseFloorMeta: {
				floorIdx: k,
				w: floorMeta[k].w,
				d: floorMeta[k].d,
				y0: floorMeta[k].y0,
				h: floorMeta[k].h
			},
			houseWallIds: frame.wallIds,
			lowerBand: {
				datumY: frame.lower.datumY,
				verticalThicknessM: frame.lower.heightM,
				normalDepthM: frame.lower.depthM,
				clearFaceY: frame.lower.datumY + frame.lower.heightM / 2,
				sourceRows: frame.lower.sourceRows.map((row) => ({
					id: row.id,
					kind: row.kind,
					label: row.label,
					wallId: row.wallId,
					a: row.a,
					b: row.b
				}))
			},
			upperBand: {
				datumY: frame.upper.datumY,
				verticalThicknessM: frame.upper.heightM,
				normalDepthM: frame.upper.depthM,
				clearFaceY: frame.upper.datumY - frame.upper.heightM / 2,
				sourceRows: frame.upper.sourceRows.map((row) => ({
					id: row.id,
					kind: row.kind,
					label: row.label,
					wallId: row.wallId,
					a: row.a,
					b: row.b
				}))
			},
			endJambs: endJambs.jambs,
			passageOpening: {
				source: "current buildWallStorey turret passage",
				side: endJambs.passage.side,
				wallId: endJambs.passage.wallId,
				clearX: [endJambs.passage.clearX0, endJambs.passage.clearX1],
				clearWidthM: endJambs.passage.clearX1 - endJambs.passage.clearX0,
				heightM: endJambs.passage.height,
				jambWidthM: endJambs.passage.jambWidth,
				wallZ: endJambs.passage.wallZ
			},
			sectionRule: {
				schema: "turret-frame-role-sections-v1",
				houseTimberM: t,
				primaryPostRatio: 1.15,
				primaryRailRatio: 1,
				braceRatio: .8,
				source: "current dims.timber",
				capacityApproved: false
			},
			sectionContract: sectionContract ? { ...sectionContract } : null,
			trimmedTimberCount: 0,
			retainedTimberCount: 0,
			trimmedTimberSources: [],
			suppressedInnerTimber: [],
			reusedTurretPostSources: [],
			constructionApproved: false
		};
		macroAttachmentByFloor.set(k, {
			frame: {
				...frame,
				clearY: {
					lower: receipt.lowerBand.clearFaceY,
					upper: receipt.upperBand.clearFaceY
				},
				floorMetaSource: receipt.houseFloorMeta
			},
			receipt
		});
	}
	const wallMat = tStyle === "massiv_stein" ? mats.stone : tStyle === "massiv_ziegel" ? mats.brick : mats.turretPlaster || mats.plaster;
	const sides = 8;
	const aOff = Math.PI / 8;
	const roofStyle = cfg.turretRoofStyle;
	let roofH = tw * .95;
	if (roofStyle === "flach") roofH = tw * .55;
	else if (roofStyle === "krueppel") roofH = tw * .7;
	else if (roofStyle === "barock") roofH = tw * .78;
	const yBot = fStart.y0;
	const yEave = fEnd.y0 + fEnd.h;
	const yTop = turretTop ?? yEave + .9;
	const facetW = 2 * R * Math.sin(Math.PI / sides);
	const measuredHouseRailDepth = macroTurretAttachment ? Math.max(...[...macroAttachmentByFloor.values()].map((row) => row.frame.lower.depthM)) : t * .7;
	sectionContract?.maximumPostCapM;
	const wallT = Math.max(.12, measuredHouseRailDepth, sectionContract?.wallDepthM ?? 0);
	const shaftH = yTop - yBot;
	const obenH = yTop - yEave;
	const winH = Math.min(1.05, Math.max(.5, obenH > 1.3 ? obenH - .75 : shaftH * .34));
	const windowPostClearWidth = facetW - turretPostSection - 2 * turretWindowJambSection - 2 * turretWindowFrameGap;
	const winW = Math.min(facetW * .5, windowPostClearWidth);
	if (macroTurretAttachment && winW <= .15) throw new Error("Macro turret section roles leave no measured clear width for the upper window band.");
	const winY0 = yTop - .42 - winH;
	const isInner = (s) => {
		const aMid = (s + .5) / sides * Math.PI * 2 + aOff;
		return Math.cos(aMid) * sx < -.5 && Math.sin(aMid) < -.5;
	};
	const imHaus = (px, pz, floorIdx = seqEnd) => {
		const actualFloor = floorMeta[floorIdx], inset = macroTurretAttachment ? Math.max(t * .9, wallT / 2, turretPostSection / 2) : t * .9;
		return Math.abs(px) < actualFloor.w / 2 - inset && Math.abs(pz) < actualFloor.d / 2 - inset;
	};
	const facettenFrei = (s, floorIdx = seqEnd) => {
		const { p0, p1 } = facetFrame(s);
		return !imHaus(p0.x, p0.z, floorIdx) && !imHaus(p1.x, p1.z, floorIdx) && !imHaus((p0.x + p1.x) / 2, (p0.z + p1.z) / 2, floorIdx);
	};
	const hasWin = (s, floorIdx = seqEnd) => {
		const plan = windowPlan(s);
		return winW > .15 && !isInner(s) && plan.height > .45 && plan.y0 > yBot + .7 && (plan.y0 >= yEave - .05 || facettenFrei(s, floorIdx));
	};
	const major = Math.cos(aOff) * R, minor = Math.sin(aOff) * R;
	const corners = [
		[major, minor],
		[minor, major],
		[-minor, major],
		[-major, minor],
		[-major, -minor],
		[-minor, -major],
		[minor, -major],
		[major, -minor]
	].map(([dx, dz]) => new THREE.Vector3(xC + dx, 0, zC + dz));
	const facetFrame = (s) => {
		const aMid = (s + .5) / sides * Math.PI * 2 + aOff;
		const p0 = corners[s], p1 = corners[(s + 1) % sides];
		return {
			p0,
			p1,
			u: new THREE.Vector3().subVectors(p1, p0).normalize(),
			nOut: new THREE.Vector3(Math.cos(aMid), 0, Math.sin(aMid)),
			aMid
		};
	};
	if (macroTurretAttachment && cfg.hasGable && !roofEnvelopeRecipes.some((row) => row.side === sx)) throw Error("Macro turret windows require the bound existing main-roof profile");
	const windowPlans = /* @__PURE__ */ new Map();
	const windowPlan = (s) => {
		if (windowPlans.has(s)) return windowPlans.get(s);
		let y0 = winY0, maximumRoofY = null;
		if (macroTurretAttachment) {
			const { p0, u, nOut } = facetFrame(s), half = winW / 2 + Math.max(.07, turretWindowJambSection + turretWindowFrameGap), center = [p0.x + u.x * facetW / 2, p0.z + u.z * facetW / 2], footprint = [
				[-half, -wallT],
				[half, -wallT],
				[half, turretWindowRailSection / 2 + .05],
				[-half, turretWindowRailSection / 2 + .05]
			].map(([along, normal]) => [center[0] + u.x * along + nOut.x * normal, center[1] + u.z * along + nOut.z * normal]), clip = (polygon, axis, bound, sign) => {
				if (!polygon.length) return [];
				const out = [];
				let a = polygon.at(-1), da = (a[axis] - bound) * sign;
				for (const b of polygon) {
					const db = (b[axis] - bound) * sign;
					if (da >= 0 !== db >= 0) {
						const t = da / (da - db);
						out.push(a.map((v, i) => v + t * (b[i] - v)));
					}
					if (db >= 0) out.push(b);
					a = b;
					da = db;
				}
				return out;
			};
			for (const recipe of roofEnvelopeRecipes.filter((row) => row.side === sx)) {
				const profile = recipe.profile.slice().sort((a, b) => a[0] - b[0]);
				let polygon = footprint;
				for (const [axis, bound, sign] of [
					[
						0,
						profile[0][0],
						1
					],
					[
						0,
						profile.at(-1)[0],
						-1
					],
					[
						1,
						recipe.z0,
						1
					],
					[
						1,
						recipe.z1,
						-1
					]
				]) polygon = clip(polygon, axis, bound, sign);
				if (!polygon.length) continue;
				const minX = Math.max(profile[0][0], Math.min(...polygon.map((p) => p[0]))), maxX = Math.min(profile.at(-1)[0], Math.max(...polygon.map((p) => p[0]))), roofY = (x) => {
					for (let i = 1; i < profile.length; i++) if (x >= profile[i - 1][0] && x <= profile[i][0]) return profile[i - 1][1] + (x - profile[i - 1][0]) * (profile[i][1] - profile[i - 1][1]) / (profile[i][0] - profile[i - 1][0]);
					throw Error("Turret window lies outside its bound roof profile");
				};
				const high = Math.max(...[
					minX,
					maxX,
					...profile.map((p) => p[0]).filter((x) => x > minX && x < maxX)
				].map(roofY));
				maximumRoofY = maximumRoofY === null ? high : Math.max(maximumRoofY, high);
			}
			if (maximumRoofY !== null) y0 = Math.max(y0, maximumRoofY + .02 + .15 + .07 + .01);
		}
		const y1 = winY0 + winH, plan = {
			y0,
			y1,
			height: y0 === winY0 ? winH : Math.max(0, y1 - y0),
			nominalY0: winY0,
			nominalY1: y1,
			maximumRoofY,
			...macroTurretAttachment ? {
				roofUpstandM: .15,
				roofBridgeRiseM: .02,
				casingHeightM: .07,
				fitReserveM: .01,
				modelAssumption: true,
				capacityApproved: false
			} : {}
		};
		windowPlans.set(s, plan);
		return plan;
	};
	if (macroTurretAttachment) {
		const plans = kit.group.userData.turretWindowPlans ??= [];
		for (let s = 0; s < sides; s++) plans.push({
			schema: "shared-turret-window-roof-plan-v1",
			side,
			floorIdx: seqEnd,
			facet: s,
			...windowPlan(s),
			enabled: hasWin(s)
		});
	}
	const placeFacetMesh = (mesh, facet, x, y, z, depthSign) => {
		mesh.position.set(x, y, z);
		mesh.rotation.y = turretFacetYaw(facet);
		mesh.scale.z = depthSign;
		mesh.matrixAutoUpdate = false;
		mesh.updateMatrix();
		return mesh;
	};
	const storeyFacets = (k, above) => Array.from({ length: sides }, (_, s) => {
		const f = facetFrame(s), fm = floorMeta[k];
		const attachment = macroAttachmentByFloor.get(k);
		const margin = macroTurretAttachment && attachment && !above ? Math.max(attachment.frame.lower.depthM / 2, wallT / 2, turretPostSection / 2) : t * .35;
		return (above ? [[0, 1]] : exposedFacetIntervals([f.p0.x, f.p0.z], [f.p1.x, f.p1.z], {
			w: fm.w,
			d: fm.d,
			margin
		})).map(([lo, hi]) => ({
			...f,
			s,
			p0: f.p0.clone().lerp(f.p1, lo),
			p1: f.p0.clone().lerp(f.p1, hi),
			width: facetW * (hi - lo),
			trimmed: lo > 1e-8 || hi < 1 - 1e-8
		}));
	}).flat().filter((f) => f.width > (macroTurretAttachment ? turretPostSection : t * .6));
	const wandSegs = [];
	for (let k = seqStart; k <= seqEnd; k++) {
		const fm = floorMeta[k];
		const yA = Math.max(yBot, fm.y0);
		const yB = Math.min(yTop, k < seqEnd ? floorMeta[k + 1].y0 : yEave);
		if (yB > yA + .05) wandSegs.push({
			yA,
			yB,
			k
		});
	}
	if (yTop > yEave + .05) wandSegs.push({
		yA: yEave,
		yB: yTop,
		k: seqEnd,
		oben: true
	});
	for (const ws of wandSegs) for (const { s, p0, width: facetW, trimmed } of storeyFacets(ws.k, ws.oben)) {
		const shape = new THREE.Shape();
		shape.moveTo(0, ws.yA);
		shape.lineTo(facetW, ws.yA);
		shape.lineTo(facetW, ws.yB);
		shape.lineTo(0, ws.yB);
		shape.closePath();
		const wp = windowPlan(s);
		const sourceWindow = !trimmed && hasWin(s, ws.k) && wp.y0 >= ws.yA - .01 && wp.y1 <= ws.yB + .01 ? {
			x0: (facetW - winW) / 2,
			x1: (facetW + winW) / 2,
			y0: wp.y0,
			y1: wp.y1
		} : null;
		if (sourceWindow) {
			const hp = new THREE.Path();
			hp.moveTo(sourceWindow.x0, sourceWindow.y0);
			hp.lineTo(sourceWindow.x1, sourceWindow.y0);
			hp.lineTo(sourceWindow.x1, sourceWindow.y1);
			hp.lineTo(sourceWindow.x0, sourceWindow.y1);
			hp.closePath();
			shape.holes.push(hp);
		}
		const g = new THREE.ExtrudeGeometry(shape, {
			depth: wallT,
			bevelEnabled: false
		});
		const wall = placeFacetMesh(new THREE.Mesh(g, wallMat), s, p0.x, 0, p0.z, 1);
		kit.add(wall, {
			kind: "gefach",
			label: "Turmwand",
			turret: true,
			floorIdx: ws.k,
			roof: !!ws.oben,
			turretWallSourceFrame: {
				schema: "turret-wall-local-source-frame-v1",
				facetIndex: s,
				widthM: facetW,
				depthM: wallT,
				lowerYM: ws.yA,
				upperYM: ws.yB,
				outerProfile: [
					[0, ws.yA],
					[facetW, ws.yA],
					[facetW, ws.yB],
					[0, ws.yB]
				],
				holes: sourceWindow ? [sourceWindow] : [],
				localMatrix: wall.matrix.toArray(),
				localFacetAxis: [
					1,
					0,
					0
				],
				localOutwardNormal: [
					0,
					0,
					-1
				],
				localDepthAxis: [
					0,
					0,
					1
				]
			}
		});
		if (commonDatumY !== null && ws.k === 2 && ws.yA === commonDatumY) {
			const sourceDatum = authorTurretUpperWallDatumSource(wall, commonDatumY);
			commonDatumRoster.wallOwners.push({
				uuid: wall.uuid,
				ownerRole: "upper-wall",
				kind: "gefach",
				floorIdx: ws.k,
				facetIndex: s,
				sourceDatum
			});
		}
	}
	const yKrag = yBot - .22;
	const dOx = sx * .7071, dOz = .7071;
	const pX = -.7071, pZ = sx * .7071;
	const reach = R * .9 + 2;
	let primaryCantilever = null, outerCantilever = null, frontCantilever = null;
	let gratPlan = null, oldGrat = null, sideReceivers = [];
	if (seqStart > 0 && !isMassive) {
		kit.group.updateMatrixWorld(true);
		const receivers = kit.group.children.filter((m) => m.isMesh && m.userData.joist && m.userData.floorIdx === seqStart - 1 && m.geometry.type === "BoxGeometry" && m.userData.a && m.userData.b && Math.abs(m.userData.a[2] - m.userData.b[2]) < 1e-6).map((m) => {
			const b = new THREE.Box3().setFromObject(m);
			return {
				id: m.uuid,
				x0: b.min.x,
				x1: b.max.x,
				y0: b.min.y,
				y1: b.max.y,
				z0: b.min.z,
				z1: b.max.z
			};
		});
		oldGrat = kit.group.children.find((m) => m.userData.kind === "gratstichbalken" && m.userData.floorIdx === seqStart - 1 && m.userData.b && Math.abs(m.userData.b[0] - sx * fStart.w / 2) < .04 && Math.abs(m.userData.b[2] - fStart.d / 2) < .04);
		gratPlan = oldGrat ? planTurretGrat({
			placement: {
				sx,
				xC,
				zC,
				R
			},
			lower: floorMeta[seqStart - 1],
			upper: fStart,
			receivers,
			width: turretCarrierSection
		}) : { issue: "Turm-Gratbalken: bestehendes Eck-Stichgebälk für den gemeinsamen Anschluss fehlt." };
		if (gratPlan.issue) (kit.group.userData.constructionIssues ??= []).push(gratPlan.issue);
		if (oldGrat && !gratPlan.issue) {
			const boundDielenFrames = [];
			kit.group.traverse((mesh) => {
				const frame = mesh.userData?.sharedFloorYSourceFrame;
				if (frame) boundDielenFrames.push(frame);
			});
			for (const frame of boundDielenFrames) assertSharedFloorYSourceRetirementAllowed(frame, oldGrat, { successorKind: "turret-gratkragbalken" });
		}
		sideReceivers = kit.group.children.filter((m) => m.isMesh && m.userData.kind === "stichbalken" && m.userData.floorIdx === seqStart - 1 && m.geometry.type === "BoxGeometry" && m.userData.a && m.userData.b && Math.abs(m.userData.a[0] - m.userData.b[0]) < 1e-6).map((m) => {
			const b = new THREE.Box3().setFromObject(m);
			return {
				id: m.uuid,
				x0: b.min.x,
				x1: b.max.x,
				y0: b.min.y,
				y1: b.max.y,
				z0: b.min.z,
				z1: b.max.z
			};
		});
		for (const r of sideReceivers) {
			const crossed = receivers.filter((q) => q.x0 <= r.x0 && q.x1 >= r.x1 && q.z1 >= r.z0 && q.z1 < r.z1 - .12);
			if (crossed.length) r.z0 = Math.max(r.z0, ...crossed.map((q) => q.z1 + .16));
		}
	}
	for (const i of [
		0,
		sx,
		-sx
	]) {
		if (i === 0 && gratPlan && !gratPlan.issue) {
			primaryCantilever = kit.add(new THREE.Mesh(orielFloorGeometry(gratPlan), mats.timber), {
				kind: "gratkragbalken",
				label: "Turm-Kragbalken",
				turret: true,
				floorIdx: seqStart,
				a: gratPlan.a,
				b: gratPlan.b,
				turretGratPlan: gratPlan
			});
			kit.group.remove(oldGrat);
			const idx = kit.pickables.indexOf(oldGrat);
			if (idx >= 0) kit.pickables.splice(idx, 1);
			continue;
		}
		const off = i * R * .55;
		const outR = Math.sqrt(Math.max(.04, (R * .9) ** 2 - off ** 2));
		const ox = xC + dOx * outR + pX * off, oz = zC + dOz * outR + pZ * off;
		if (i === -sx && gratPlan && !gratPlan.issue) {
			const outerPlan = planTurretOuterJoist({
				placement: {
					sx,
					xC,
					zC,
					R
				},
				lower: floorMeta[seqStart - 1],
				primary: {
					...gratPlan,
					id: primaryCantilever.uuid
				},
				width: turretCarrierSection
			});
			if (outerPlan.issue) (kit.group.userData.constructionIssues ??= []).push(outerPlan.issue);
			else {
				outerCantilever = kit.add(new THREE.Mesh(orielFloorGeometry(outerPlan), mats.timber), {
					kind: "kragbalken",
					label: "Turm-Kragbalken",
					turret: true,
					floorIdx: seqStart,
					a: outerPlan.a,
					b: outerPlan.b,
					turretOuterPlan: outerPlan
				});
				continue;
			}
		}
		if (i === sx && gratPlan && !gratPlan.issue) {
			const sidePlan = planTurretSideJoist({
				end: [ox, oz],
				sx,
				width: turretCarrierSection,
				bottom: gratPlan.floorBottom,
				top: gratPlan.floorTop,
				receivers: sideReceivers
			});
			if (sidePlan.issue) (kit.group.userData.constructionIssues ??= []).push(sidePlan.issue);
			else {
				frontCantilever = kit.add(new THREE.Mesh(orielFloorGeometry(sidePlan), mats.timber), {
					kind: "kragbalken",
					label: "Turm-Kragbalken",
					turret: true,
					floorIdx: seqStart,
					a: sidePlan.a,
					b: sidePlan.b,
					turretSidePlan: sidePlan
				});
				continue;
			}
		}
		const member = kit.beam([
			ox - dOx * reach,
			yKrag,
			oz - dOz * reach
		], [
			ox,
			yKrag,
			oz
		], turretCarrierSection, Math.max(t * 1.3, .24), mats.timber, {
			kind: i === 0 ? "gratkragbalken" : "kragbalken",
			label: "Turm-Kragbalken",
			turret: true,
			floorIdx: seqStart,
			noPick: i !== 0
		});
		if (i === 0) primaryCantilever = member;
	}
	if (gratPlan && !gratPlan.issue) {
		for (const m of [...kit.group.children]) if (m.userData.floorIdx === seqStart - 1 && m.userData.kind === "fuellholz" && !m.userData.oriel && !m.userData.turret) {
			kit.group.remove(m);
			const idx = kit.pickables.indexOf(m);
			if (idx >= 0) kit.pickables.splice(idx, 1);
		}
		const members = kit.group.children.filter((m) => (m.userData.turretGratPlan || m.userData.turretSidePlan || m.userData.turretOuterPlan) && m.userData.floorIdx === seqStart || !m.userData.turret && m.userData.floorIdx === seqStart - 1 && (m.userData.joist || ["stichbalken", "gratstichbalken"].includes(m.userData.kind)));
		buildPerimeterFill(kit, {
			x0: -fStart.w / 2,
			x1: fStart.w / 2,
			z0: -fStart.d / 2,
			z1: fStart.d / 2,
			depth: t * .82,
			y: gratPlan.floorBottom,
			height: gratPlan.floorTop - gratPlan.floorBottom,
			members,
			beamWidth: Math.max(t * .95, .16),
			material: mats.timberDark,
			floorIdx: seqStart - 1
		});
	}
	if (!isMassive && seqStart > 0) {
		kit.group.updateMatrixWorld(true);
		const turretBraceSourceRows = [];
		const posts = kit.group.children.filter((m) => m.isMesh && !m.userData.turret && m.userData.floorIdx === seqStart - 1 && [
			"staender",
			"eckstaender",
			"bundstaender"
		].includes(m.userData.kind)).map((m) => {
			const b = new THREE.Box3().setFromObject(m);
			return {
				id: m.uuid,
				x0: b.min.x,
				x1: b.max.x,
				y0: b.min.y,
				y1: b.max.y,
				z0: b.min.z,
				z1: b.max.z
			};
		});
		for (const carried of [primaryCantilever, outerCantilever].filter(Boolean)) {
			const bb = new THREE.Box3().setFromObject(carried), lower = floorMeta[seqStart - 1];
			const brace = planTurretBrace({
				posts,
				beam: {
					id: carried.uuid,
					a: carried.userData.a,
					b: carried.userData.b,
					bottom: bb.min.y
				},
				cornerX: sx * lower.w / 2,
				cornerZ: lower.d / 2,
				timber: t
			});
			if (brace.issue) (kit.group.userData.constructionIssues ??= []).push(brace.issue);
			else {
				const source = kit.beam(brace.foot, brace.head, brace.width, brace.height, mats.timber, {
					kind: "knagge",
					label: "Turm-Bug",
					turret: true,
					floorIdx: seqStart,
					ceilingOf: seqStart - 1,
					turretBracePlan: brace
				});
				turretBraceSourceRows.push({
					source,
					plan: brace
				});
			}
		}
		if (macroTurretAttachment && primaryCantilever?.userData.turretGratPlan && frontCantilever && outerCantilever) {
			const groupById = new Map(kit.group.children.filter((mesh) => mesh.isMesh).map((mesh) => [mesh.uuid, mesh]));
			const primaryPlan = primaryCantilever.userData.turretGratPlan;
			const rows = [
				{
					role: "primary-grat-carrier",
					carrier: primaryCantilever,
					receiverId: primaryPlan.receiverId,
					relay: null,
					needsBrace: true
				},
				{
					role: "front-side-carrier",
					carrier: frontCantilever,
					receiverId: frontCantilever.userData.turretSidePlan.receiverId,
					relay: null,
					needsBrace: false
				},
				{
					role: "outer-carrier",
					carrier: outerCantilever,
					receiverId: outerCantilever.userData.turretOuterPlan.receiverId,
					relay: primaryCantilever,
					needsBrace: true
				}
			].map((row) => {
				const receiver = groupById.get(row.receiverId), brace = turretBraceSourceRows.find((item) => item.plan.beamId === row.carrier.uuid), braceSupport = brace ? groupById.get(brace.plan.supportId) : null;
				const receiverIsActualHouseStock = !!receiver && !receiver.userData.turret && receiver.userData.floorIdx === seqStart - 1;
				const receiverKindValid = row.role === "front-side-carrier" ? receiver?.userData.kind === "stichbalken" : row.role === "primary-grat-carrier" ? receiver?.userData.joist === true : receiver === primaryCantilever;
				const braceValid = !row.needsBrace || !!brace && !!braceSupport && !braceSupport.userData.turret;
				const pathComplete = receiverKindValid && (row.relay && row.relay === primaryCantilever ? !!primaryPlan.receiverId && !!groupById.get(primaryPlan.receiverId) && braceValid : receiverIsActualHouseStock && braceValid);
				return {
					carrierId: row.carrier.uuid,
					role: row.role,
					receiverId: row.receiverId,
					receiverKind: receiver?.userData.kind ?? null,
					receiverFloorIdx: receiver?.userData.floorIdx ?? null,
					relayCarrierId: row.relay?.uuid ?? null,
					houseReceiverId: row.relay ? primaryPlan.receiverId : row.receiverId,
					braceSourceId: brace?.source?.uuid ?? null,
					braceHousePostId: brace?.plan.supportId ?? null,
					braceFoot: brace?.plan.foot ?? null,
					braceHead: brace?.plan.head ?? null,
					directReceiverPath: row.role === "front-side-carrier",
					pathComplete,
					limitations: "Measured current source path and brace endpoints only; no load-capacity or fastener approval."
				};
			});
			const receipt = {
				schema: "turret-cantilever-actual-source-support-path-v1",
				side,
				floorIdx: seqStart,
				paths: rows,
				braceCount: turretBraceSourceRows.length,
				braceSources: turretBraceSourceRows.map((row) => ({
					sourceId: row.source.uuid,
					beamId: row.plan.beamId,
					supportPostId: row.plan.supportId,
					foot: row.plan.foot,
					head: row.plan.head,
					wholeAssemblyApproved: false
				})),
				frontCarrierUsesActualHouseStichbalken: true,
				allCurrentSourcePathsComplete: rows.every((row) => row.pathComplete),
				structuralApproval: false
			};
			(kit.group.userData.turretCantileverSupportPaths ??= []).push(receipt);
			const carrierById = new Map([
				primaryCantilever,
				frontCantilever,
				outerCantilever
			].map((mesh) => [mesh.uuid, mesh]));
			for (const row of rows) {
				const carrier = carrierById.get(row.carrierId);
				if (carrier) carrier.userData.turretActualSourceSupportPath = {
					...row,
					schema: receipt.schema
				};
			}
			if (!receipt.allCurrentSourcePathsComplete) (kit.group.userData.constructionIssues ??= []).push("Turm-Kragträger: tatsächlicher Haus-Empfänger-/Bugpfad mindestens eines Kragarms fehlt.");
		}
	}
	if (primaryCantilever?.userData.turretGratPlan && frontCantilever && outerCantilever) {
		const fixed = kit.group.children.filter((m) => m.isMesh && !m.userData.turret && m.userData.floorIdx === seqStart - 1 && (m.userData.joist || ["stichbalken", "gratstichbalken"].includes(m.userData.kind))).map((mesh) => ({
			id: mesh.uuid,
			mesh
		}));
		const assembly = auditAssembly([
			primaryCantilever,
			frontCantilever,
			outerCantilever
		].map((mesh, i) => {
			const p = mesh.userData.turretGratPlan || mesh.userData.turretSidePlan || mesh.userData.turretOuterPlan;
			const dx = p.b[0] - p.a[0], dz = p.b[2] - p.a[2], length = Math.hypot(dx, dz);
			return {
				id: [
					"Gratkragträger",
					"Frontkragträger",
					"Außenkragträger"
				][i],
				mesh,
				withdrawal: [dx * (1 + .12 / length), dz * (1 + .12 / length)]
			};
		}), { fixed });
		(kit.group.userData.turretAssemblyChecks ??= []).push({
			side: sx < 0 ? "left" : "right",
			floorIdx: seqStart,
			...assembly
		});
		if (assembly.findings.length) (kit.group.userData.constructionIssues ??= []).push("Turm-Kragträger: vorgegebene Einschubfolge geometrisch nicht nachgewiesen.");
		const rimShaftWidth = sectionContract?.ringWidthM ?? Math.max(.18, t), rimBearingSideAllowanceM = macroTurretAttachment ? sectionContract?.jointSideFitM ?? 0 : 0, rimWidth = rimShaftWidth + 2 * rimBearingSideAllowanceM, rimRadius = macroTurretAttachment ? R : R + .014;
		const rim = planTurretRim({
			center: [xC, zC],
			radius: rimRadius,
			width: rimWidth,
			houseWidth: fStart.w,
			houseDepth: fStart.d,
			beams: [
				primaryCantilever.userData.turretGratPlan,
				frontCantilever.userData.turretSidePlan,
				outerCantilever.userData.turretOuterPlan
			]
		});
		if (rim.issue) (kit.group.userData.constructionIssues ??= []).push(rim.issue);
		else {
			const rimAssemblyId = primaryCantilever.uuid;
			(kit.group.userData.turretRimAssemblies ??= []).push({
				id: rimAssemblyId,
				floorIdx: seqStart,
				carrierIds: [
					primaryCantilever.uuid,
					frontCantilever.uuid,
					outerCantilever.uuid
				],
				center: [xC, zC],
				radius: rimRadius,
				width: rimWidth,
				houseWidth: fStart.w,
				houseDepth: fStart.d,
				sectionContract: sectionContract ? { ...sectionContract } : null,
				rimBandFit: {
					schema: "macro-turret-band-bearing-fit-v1",
					shaftBandWidthM: rimShaftWidth,
					sideAllowanceEachSideM: rimBearingSideAllowanceM,
					lowerRimWidthM: rimWidth,
					fitSource: macroTurretAttachment ? "sectionContract.jointSideFitM" : "legacy-width",
					structuralApproval: false
				},
				rimCornerSideClearanceM: sectionContract?.jointSideFitM ?? 0
			});
			for (const member of rim.members) {
				const stocks = member.parts.map((outline) => ({
					outline,
					bottom: rim.bottom,
					top: rim.top
				}));
				const compiled = machinedStock(stocks);
				kit.add(new THREE.Mesh(compiled.geometry, mats.timberDark), {
					kind: "randwechsel",
					label: "Turm-Randwechsel",
					turret: true,
					floorIdx: seqStart,
					ceilingOf: seqStart - 1,
					rimAssemblyId,
					turretRimPlan: member,
					machiningPlan: {
						stocks,
						cuts: []
					}
				});
			}
			(kit.group.userData.constructionIssues ??= []).push("Turm-Randrahmen: senkrechte Stirnkontakte allein tragen keine Vertikallast; ausgearbeitete Holzverbindungen zu den Kragträgern fehlen noch.");
		}
	} else ringBeam(kit, xC, zC, R + .02, yKrag + t * 1, t * 1, mats.timberDark, sides, seqStart, "Kranzschwelle");
	let lowerSillDatum = null;
	if (useSharedBoundaryRails && seqStart > 0 && primaryCantilever && frontCantilever && outerCantilever) {
		kit.group.updateMatrixWorld(true);
		if (!kit.group.matrixWorld.equals(new THREE.Matrix4())) throw new Error("Turm-Unterlager braucht den unveränderten lokalen Autorenrahmen.");
		const sourceTops = [
			primaryCantilever,
			frontCantilever,
			outerCantilever
		].map((mesh) => ({
			uuid: mesh.uuid,
			topM: new THREE.Box3().setFromObject(mesh, true).max.y
		})), targetY = sourceTops[0].topM, nominalY = floorMeta[seqStart].y0, boundM = sourceFloat32HalfUlp(nominalY);
		if (!Number.isFinite(targetY) || sourceTops.some((row) => row.topM !== targetY) || Math.abs(targetY - nominalY) > boundM) throw new Error("Turm-Unterlager hat keine gemeinsame tatsächliche Trägeroberseite im Quellkoordinaten-Bound.");
		lowerSillDatum = {
			schema: "turret-lower-shared-support-source-datum-v1",
			floorIdx: seqStart,
			side,
			carrierSources: sourceTops,
			datumY: targetY,
			nominalY,
			sourcePlaneHalfUlpBoundM: boundM,
			sourceBlankChanges: [],
			capacityVerified: false
		};
		(kit.group.userData.turretLowerSourceDatums ??= []).push(lowerSillDatum);
	}
	const floorPlans = planTurretFloors(placement, floorMeta);
	(kit.group.userData.turretFloorPlans ??= []).push(...floorPlans);
	for (const plan of floorPlans) {
		const mesh = new THREE.Mesh(orielFloorGeometry(plan), mats.planks);
		if (commonDatumY !== null && plan.floorIdx === 2) {
			const sourceDatum = authorTurretCommonDatumSource(mesh, {
				floorBottom: plan.floorBottom,
				floorTop: plan.floorTop,
				datumWorldY: commonDatumY,
				role: "walking-floor",
				sourceOwnerRole: "floor-source",
				sourcePlanKey: plan.key
			});
			commonDatumRoster.floorSources.push({
				uuid: mesh.uuid,
				floorIdx: plan.floorIdx,
				floorKey: plan.key,
				sourceDatum
			});
		}
		kit.add(mesh, {
			kind: "dielen",
			label: "Turmboden",
			turret: true,
			floorIdx: plan.floorIdx,
			turretFloorPlan: plan,
			turretFloorKey: plan.key
		});
	}
	if (!macroTurretAttachment) (kit.group.userData.constructionIssues ??= []).push("Turmdecken: vollständige Tragglieder, Spannweiten und ihre Verbindungen noch ungeprüft.");
	if (isMassive) {
		const layers = 4;
		const hL = R * .17;
		for (let i = 0; i < layers; i++) {
			const rL = R * (1.04 - .7 * ((i + .5) / layers));
			const yL = yKrag + .02 - hL * (i + .5);
			const g2 = new THREE.CylinderGeometry(rL, rL, hL * 1.02, sides, 1);
			g2.rotateY(aOff);
			g2.translate(xC, yL, zC);
			kit.add(new THREE.Mesh(g2, isMassive ? mats.stone : mats.timberDark), {
				kind: "konsole",
				label: "Turmkonsole",
				turret: true,
				floorIdx: seqStart,
				noPick: i > 0
			});
		}
		const rLast = R * (1.04 - .7 * (3.5 / layers));
		const tip = new THREE.ConeGeometry(rLast, R * .22, sides, 1);
		tip.rotateY(aOff);
		tip.rotateX(Math.PI);
		tip.translate(xC, yKrag + .02 - hL * layers - R * .11, zC);
		kit.add(new THREE.Mesh(tip, isMassive ? mats.stone : mats.timberDark), {
			kind: "konsole",
			label: "Turmkonsole",
			turret: true,
			floorIdx: seqStart,
			noPick: true
		});
	}
	const { makeWallSpace } = kit_exports;
	const segs = [];
	for (let k = seqStart; k <= seqEnd; k++) {
		const fm = floorMeta[k];
		segs.push({
			y0: fm.y0,
			h: Math.min(fm.h, Math.max(.6, yTop - fm.y0)),
			k
		});
	}
	if (yTop > yEave + .5) segs.push({
		y0: yEave,
		h: yTop - yEave,
		k: seqEnd
	});
	for (const seg of segs) {
		const fm = seg, k = seg.k;
		const fh = seg.h;
		const obenSeg = fm.y0 >= yEave - .01;
		const attachment = macroTurretAttachment && !obenSeg ? macroAttachmentByFloor.get(k) : null;
		const upperRingH = macroTurretAttachment ? turretRailSection : t * .85;
		const braceBaseY = attachment ? attachment.frame.clearY.lower - fm.y0 : macroTurretAttachment && obenSeg ? upperRingH : t * .4;
		const braceTopY = attachment ? attachment.frame.clearY.upper - fm.y0 : macroTurretAttachment && obenSeg ? fh - upperRingH : fh - t * .4;
		const braceHeight = braceTopY - braceBaseY;
		if (attachment && !(braceHeight > 0)) throw new Error(`Macro turret attachment has no clear storey frame between actual sill and Rähm at floorIdx ${k}.`);
		const exposed = storeyFacets(k, obenSeg), placedPosts = /* @__PURE__ */ new Set(), postRingFaces = /* @__PURE__ */ new Map();
		const bandRoles = [["schwelle", "Turmschwelle"], ["raehm", "Turmrähm"]];
		if (macroTurretAttachment) for (const [kind, label] of bandRoles) {
			const band = attachment ? kind === "schwelle" ? attachment.frame.lower : attachment.frame.upper : null, yy = band?.datumY ?? (obenSeg ? kind === "schwelle" ? fm.y0 + upperRingH / 2 : fm.y0 + fh - upperRingH / 2 : kind === "schwelle" ? fm.y0 + t * .425 : fm.y0 + fh - t * .425), oldHeight = band?.heightM ?? turretRailSection, oldBottom = yy - oldHeight / 2, oldTop = yy + oldHeight / 2, datum = kind === "schwelle" && k === seqStart ? lowerSillDatum : null, height = datum ? oldTop - datum.datumY : oldHeight, bottom = datum ? datum.datumY : oldBottom, top = oldTop, ringWidth = Math.max(sectionContract?.ringWidthM ?? Math.max(.18, t), band?.depthM ?? 0), topHouseFaces = band && kind === "raehm" ? band.sourceRows.map((row) => ({
				wallId: row.wallId,
				bounds: new THREE.Box3().setFromObject(row.mesh, true)
			})) : [], sideWall = side === "left" ? "left" : "right", sideSign = side === "left" ? -1 : 1, outsideX = topHouseFaces.filter((row) => row.wallId === sideWall).map((row) => sideSign * (sideSign < 0 ? row.bounds.min.x : row.bounds.max.x)), outsideZ = topHouseFaces.filter((row) => row.wallId === "front").map((row) => row.bounds.max.z), houseWidth = obenSeg ? null : outsideX.length ? 2 * Math.max(...outsideX) : floorMeta[k].w, houseDepth = obenSeg ? null : outsideZ.length ? 2 * Math.max(...outsideZ) : floorMeta[k].d, wallFitClearanceM = obenSeg ? 0 : sectionContract?.jointSideFitM ?? 0, roles = useSharedBoundaryRails ? { turretBoundaryRail: kind === "schwelle" ? "foot" : "head" } : {};
			if (datum && (!(height > 0) || Math.abs(datum.datumY - oldBottom) > datum.sourcePlaneHalfUlpBoundM)) throw new Error("Turmschwelle überschreitet den gebundenen Quellhöhenbezug.");
			const ring = planTurretShaftRing({
				center: [xC, zC],
				radius: R,
				width: ringWidth,
				bottom,
				top,
				houseWidth,
				houseDepth,
				wallFitClearanceM
			});
			if (ring.issue || !ring.members.length) throw new Error(ring.issue ?? "Turmring hat nach dem gemessenen Haus-Wand-Fitsitz keine tragende Facettenlänge.");
			for (const member of ring.members) {
				const axis = actualTurretBandAxis(member, bottom, top);
				const stocks = member.parts.map((outline) => ({
					outline,
					bottom,
					top
				})), sourceVolume = stocks.reduce((sum, stock) => sum + Math.abs(stock.outline.reduce((area, point, index) => {
					const next = stock.outline[(index + 1) % stock.outline.length];
					return area + point[0] * next[1] - point[1] * next[0];
				}, 0)) / 2 * oldHeight, 0), compiled = machinedStock(stocks, [], { preserveSubgridCoordinates: true }), beam = kit.add(new THREE.Mesh(compiled.geometry, mats.timber), {
					kind,
					label,
					turret: true,
					floorIdx: k,
					roof: obenSeg,
					noPick: true,
					...roles,
					a: axis.a,
					b: axis.b,
					machiningPlan: {
						stocks,
						cuts: []
					},
					turretShaftRingPlan: member,
					turretMacroBandSource: {
						schema: "turret-wall-mitered-band-source-v1",
						side,
						floorIdx: k,
						bandRole: kind === "schwelle" ? "lower" : "upper",
						datumY: yy,
						baseYM: bottom,
						topYM: top,
						verticalThicknessM: height,
						normalDepthM: ringWidth,
						projectedPostCapMaximumM: sectionContract.maximumPostCapM,
						wallFitClearanceM,
						houseSourceNormalDepthM: band?.depthM ?? null,
						houseUpperBandOutsideFacesM: topHouseFaces.length ? {
							x: sideSign * houseWidth / 2,
							z: houseDepth / 2
						} : null,
						houseSourceIds: band?.sourceRows.map((row) => row.id) ?? [],
						miteredFacetProfile: true,
						sectionRule: {
							schema: "turret-frame-role-sections-v1",
							role: "primary-rail",
							timberM: t,
							sectionM: [ringWidth, height],
							normalDepthSource: "complete-projected-turret-post-cap",
							capacityApproved: false
						},
						sourceDatumFromActualHouseReceiver: !!band,
						structuralApproval: false
					}
				});
				if (datum) {
					beam.updateWorldMatrix(true, false);
					const bounds = new THREE.Box3().setFromObject(beam, true);
					const bottomBound = sourceFloat32HalfUlp(datum.datumY), topBound = sourceFloat32HalfUlp(oldTop);
					if (Math.abs(bounds.min.y - datum.datumY) > bottomBound || Math.abs(bounds.max.y - oldTop) > topBound) throw new Error(`Turmschwelle erhält den gemeinsamen Fuß und ursprünglichen Kopf nicht (${bounds.min.y}/${datum.datumY}; ${bounds.max.y}/${oldTop}).`);
					const change = {
						uuid: beam.uuid,
						previousBottomM: oldBottom,
						bottomM: bounds.min.y,
						topM: oldTop,
						correctionM: bounds.min.y - oldBottom,
						sourcePlaneHalfUlpBoundsM: {
							bottom: bottomBound,
							top: topBound
						},
						blankVolumeDeltaM3: compiled.volume - sourceVolume
					};
					datum.sourceBlankChanges.push(change);
					beam.userData.turretLowerSupportDatum = {
						schema: datum.schema,
						carrierIds: datum.carrierSources.map((row) => row.uuid),
						...change
					};
				}
				if (attachment) {
					const bounds = new THREE.Box3().setFromObject(beam, true), faceY = kind === "schwelle" ? bounds.max.y : bounds.min.y, previous = postRingFaces.get(kind), requestedY = kind === "schwelle" ? attachment.frame.clearY.lower : attachment.frame.clearY.upper;
					if (Math.abs(faceY - requestedY) > sourceFloat32HalfUlp(requestedY) + 2e-14 || previous && previous.y !== faceY) throw Error(`Turmstock ${k} hat keine gemeinsame tatsächliche ${kind}-Anschlussfläche.`);
					if (previous) previous.sources.push(beam.uuid);
					else postRingFaces.set(kind, {
						y: faceY,
						sources: [beam.uuid]
					});
				}
			}
		}
		else for (const f of exposed) for (const [defaultY, kind, label] of [[
			fm.y0 + t * .425,
			"schwelle",
			"Turmschwelle"
		], [
			fm.y0 + fh - t * .425,
			"raehm",
			"Turmrähm"
		]]) {
			const yy = defaultY, beamDepth = t * .85, beamHeight = t * .85;
			const roles = useSharedBoundaryRails ? { turretBoundaryRail: kind === "schwelle" ? "foot" : "head" } : {};
			kit.beam([
				f.p0.x,
				yy,
				f.p0.z
			], [
				f.p1.x,
				yy,
				f.p1.z
			], beamDepth, beamHeight, mats.timber, {
				kind,
				label,
				turret: true,
				floorIdx: k,
				roof: obenSeg,
				...roles
			});
		}
		if (!isMassive) for (const facet of exposed) {
			const { s, width: facetW } = facet;
			const aMid = (s + .5) / sides * Math.PI * 2 + aOff;
			const a0 = s / sides * Math.PI * 2 + aOff;
			const a1 = (s + 1) / sides * Math.PI * 2 + aOff;
			const nx = Math.cos(aMid), nz = Math.sin(aMid);
			nx * sx;
			for (const endpoint of [facet.p0, facet.p1]) {
				const px = endpoint.x, pz = endpoint.z, key = `${px.toFixed(6)},${pz.toFixed(6)}`;
				if (!placedPosts.has(key)) {
					placedPosts.add(key);
					const foot = postRingFaces.get("schwelle"), head = postRingFaces.get("raehm"), postA = [
						px,
						foot?.y ?? fm.y0 + braceBaseY,
						pz
					], postB = [
						px,
						head?.y ?? fm.y0 + braceTopY,
						pz
					];
					if (attachment) {
						const owners = actualHousePostOwnersNear(kit, k, px, pz, turretPostSection, postA[1], postB[1]);
						if (owners.length) {
							attachment.receipt.reusedTurretPostSources.push({
								position: [px, pz],
								sourceIds: owners.map((mesh) => mesh.uuid),
								reason: "current-house-post-already-occupies-the-turret-post-section"
							});
							continue;
						}
						emitTurretFrameBeam(kit, postA, postB, turretPostSection, turretPostSection, mats.timber, {
							kind: "staender",
							label: "Turmständer",
							turret: true,
							roof: obenSeg,
							noPick: true,
							floorIdx: k,
							turretPostRingFaces: {
								schema: "actual-turret-storey-post-ring-faces-v1",
								foot: structuredClone(foot),
								head: structuredClone(head)
							},
							turretSectionRule: {
								schema: "turret-frame-role-sections-v1",
								role: "primary-facet-post",
								timberM: t,
								sectionM: turretPostSection,
								ratio: 1.15,
								source: "house corner post section"
							}
						}, null, attachment);
					} else if (macroTurretAttachment) emitTurretFrameBeam(kit, postA, postB, turretPostSection, turretPostSection, mats.timber, {
						kind: "staender",
						label: "Turmständer",
						turret: true,
						roof: obenSeg,
						noPick: true,
						floorIdx: k,
						turretSectionRule: {
							schema: "turret-frame-role-sections-v1",
							role: "primary-facet-post",
							timberM: t,
							sectionM: turretPostSection,
							ratio: 1.15,
							source: "house corner post section",
							capacityApproved: false
						}
					}, null, null);
					else kit.beam(postA, postB, turretPostSection, turretPostSection, mats.timber, {
						kind: "staender",
						label: "Turmständer",
						turret: true,
						roof: obenSeg,
						noPick: true,
						floorIdx: k
					});
				}
			}
			const p0 = [
				facet.p0.x,
				fm.y0,
				facet.p0.z
			];
			const u = [
				Math.cos(a1) - Math.cos(a0),
				0,
				Math.sin(a1) - Math.sin(a0)
			];
			const uLen = Math.hypot(u[0], u[2]);
			const space = makeWallSpace(p0, [
				u[0] / uLen,
				0,
				u[2] / uLen
			], [
				nx,
				0,
				nz
			]);
			const fbeam = (a, b, w2, h2, data) => {
				const wallAlignedUp = data.kind === "fensterstaender" ? space.u.toArray() : null;
				const brace = ["strebe", "kopfband"].includes(data.kind), primary = [
					"riegel",
					"bruestungsriegel",
					"sturzriegel",
					"fensterstaender"
				].includes(data.kind), actualWidth = brace ? turretBraceSection : primary ? turretRailSection : w2, actualHeight = brace ? turretBraceSection : primary ? turretRailSection : h2, sectionRule = macroTurretAttachment ? {
					schema: "turret-frame-role-sections-v1",
					role: brace ? "brace" : primary ? "primary-rail" : "source-section",
					timberM: t,
					sectionM: [actualWidth, actualHeight],
					ratio: brace ? .8 : primary ? 1 : null,
					capacityApproved: false
				} : null;
				return emitTurretFrameBeam(kit, a, b, actualWidth, actualHeight, mats.timber, {
					...data,
					turret: true,
					...sectionRule ? { turretSectionRule: sectionRule } : {}
				}, wallAlignedUp, attachment);
			};
			if (!useSharedBoundaryRails) for (const yy of [t * .42, fh - t * .42]) fbeam(space.toWorld(0, yy, 0), space.toWorld(facetW, yy, 0), t * .5, t * .5, {
				kind: "riegel",
				label: "Turmriegel",
				noPick: true,
				floorIdx: k
			});
			const wp = windowPlan(s), winHere = !facet.trimmed && hasWin(s, k) && wp.y0 < fm.y0 + fh - .05 && wp.y1 > fm.y0 + .05;
			const wy0 = wp.y0 - fm.y0, wy1 = wp.y1 - fm.y0;
			if (winHere) {
				const windowRailOffset = turretWindowRailSection / 2 + turretWindowFrameGap, clearLow = attachment ? braceBaseY : t * .6, clearHigh = attachment ? braceTopY : fh - t * .6;
				for (const yy of [wy0 - windowRailOffset, wy1 + windowRailOffset]) {
					const sectionHalfY = turretWindowRailSection / 2;
					if (yy - sectionHalfY < clearLow || yy + sectionHalfY > clearHigh) continue;
					fbeam(space.toWorld(0, yy, 0), space.toWorld(facetW, yy, 0), macroTurretAttachment ? t : t * .55, macroTurretAttachment ? t : t * .55, {
						kind: yy < wy0 ? "bruestungsriegel" : "sturzriegel",
						label: "Turmriegel",
						noPick: true,
						floorIdx: k
					});
				}
				const jambOffset = turretWindowJambSection / 2 + turretWindowFrameGap, jambBottom = Math.max(wy0 - windowRailOffset, clearLow), jambTop = Math.min(wy1 + windowRailOffset, clearHigh);
				if (jambTop > jambBottom) for (const xx of [(facetW - winW) / 2 - jambOffset, (facetW + winW) / 2 + jambOffset]) fbeam(space.toWorld(xx, jambBottom, 0), space.toWorld(xx, jambTop, 0), macroTurretAttachment ? t : t * .5, macroTurretAttachment ? t : t * .5, {
					kind: "fensterstaender",
					label: "Turm-Fensterständer",
					noPick: true,
					floorIdx: k
				});
			}
			const style = tStyle === "skelett" ? null : tStyle;
			if (style) {
				const filt = attachment ? (a, b, width, height, data, upHint) => emitTurretFrameBeam(kit, a, b, turretBraceSection, turretBraceSection, mats.timber, {
					...data,
					turret: true,
					turretSectionRule: {
						schema: "turret-frame-role-sections-v1",
						role: "brace",
						timberM: t,
						sectionM: turretBraceSection,
						ratio: .8,
						capacityApproved: false
					}
				}, upHint, attachment) : null;
				if (winHere) placePatternNS(kit, space, style, 0, braceBaseY, facetW, Math.max(0, wy0 - braceBaseY - t * .4), t * .62, mats, k, filt, turretBraceSection);
				else placePatternNS(kit, space, style, 0, braceBaseY, facetW, braceHeight, t * .62, mats, k, filt, turretBraceSection);
			} else if (winHere) {
				const fw3 = facetW - t * .6;
				if (wy0 - braceBaseY > .3) fbeam(space.toWorld(t * .3, braceBaseY, 0), space.toWorld(t * .3 + fw3, wy0 - t * .7, 0), t * .5, t * .5, {
					kind: "strebe",
					label: "Turmstrebe",
					noPick: true,
					floorIdx: k
				});
			} else {
				const fw2 = facetW - t * .6, hh = braceHeight;
				const br = Math.min(fw2 * .55, hh * .4);
				fbeam(space.toWorld(t * .3, braceBaseY + hh - br, 0), space.toWorld(t * .3 + br, braceTopY, 0), t * .5, t * .5, {
					kind: "kopfband",
					label: "Turm-Kopfband",
					noPick: true,
					floorIdx: k
				});
				fbeam(space.toWorld(t * .3 + fw2, braceBaseY + hh - br, 0), space.toWorld(t * .3 + fw2 - br, braceTopY, 0), t * .5, t * .5, {
					kind: "kopfband",
					label: "Turm-Kopfband",
					noPick: true,
					floorIdx: k
				});
				fbeam(space.toWorld(t * .3, braceBaseY + hh * .45, 0), space.toWorld(t * .3 + fw2, braceBaseY + hh * .45, 0), t * .5, t * .5, {
					kind: "riegel",
					label: "Turmriegel",
					noPick: true,
					floorIdx: k
				});
			}
		}
	}
	for (let s = 0; s < sides; s++) {
		if (!hasWin(s)) continue;
		const { p0, u, nOut } = facetFrame(s);
		const xMid = facetW / 2;
		const cx = p0.x + u.x * xMid, cz = p0.z + u.z * xMid;
		const wp = windowPlan(s), windowHeight = wp.height, cy = wp.y0 + windowHeight / 2;
		const frameMat = isMassive ? mats.stone : mats.timber;
		const mkAt = (rad, geo, material) => {
			const mesh = placeFacetMesh(new THREE.Mesh(geo, material), s, cx + nOut.x * rad, cy, cz + nOut.z * rad, -1);
			mesh.userData.preserveDoublePose = true;
			return mesh;
		};
		kit.add(mkAt(-wallT * .55, new THREE.PlaneGeometry(winW - .02, windowHeight - .02), mats.glass), {
			kind: "fenster",
			label: "Turmfenster",
			pane: true,
			noShadow: true,
			noPick: true,
			floorIdx: seqEnd,
			turret: true,
			turretFacet: s
		});
		const fr = .05;
		for (const [w, h, dy, dx] of [
			[
				winW - .02,
				fr,
				-windowHeight / 2 + fr / 2,
				0
			],
			[
				winW - .02,
				fr,
				windowHeight / 2 - fr / 2,
				0
			],
			[
				fr,
				windowHeight - .02,
				0,
				-winW / 2 + fr / 2
			],
			[
				fr,
				windowHeight - .02,
				0,
				winW / 2 - fr / 2
			],
			[
				winW - .02,
				fr * .7,
				0,
				0
			],
			[
				fr * .7,
				windowHeight - .02,
				0,
				0
			]
		]) {
			const g = new THREE.BoxGeometry(w, h, .05);
			g.translate(dx, dy, 0);
			kit.add(mkAt(-wallT * .5, g, frameMat), {
				kind: "fenster",
				label: "Turmfenster",
				noPick: true,
				floorIdx: seqEnd,
				turret: true,
				...macroTurretAttachment ? { turretFacet: s } : {}
			});
		}
		const gw = .07;
		const headerFaceOffset = turretWindowRailSection / 2;
		const casingSeatOffset = headerFaceOffset;
		for (const [w, h, dy] of [[
			winW + gw * 2,
			gw,
			-windowHeight / 2 - gw / 2
		], [
			winW + gw * 2,
			gw,
			windowHeight / 2 + gw / 2
		]]) {
			const g = new THREE.BoxGeometry(w, h, .05);
			g.translate(0, dy, .025);
			kit.add(mkAt(casingSeatOffset, g, frameMat), {
				kind: "fenster",
				label: "Turmgewände",
				noPick: true,
				floorIdx: seqEnd,
				turret: true,
				turretFacet: s,
				windowCasingSeatM: casingSeatOffset,
				windowCasingSourceSeatM: headerFaceOffset,
				windowCasingSeatRole: "original-header-face-source-placement"
			});
		}
		for (const dx of [-(winW / 2 + gw / 2), winW / 2 + gw / 2]) {
			const g = new THREE.BoxGeometry(gw, windowHeight, .05);
			g.translate(dx, 0, .025);
			kit.add(mkAt(casingSeatOffset, g, frameMat), {
				kind: "fenster",
				label: "Turmgewände",
				noPick: true,
				floorIdx: seqEnd,
				turret: true,
				turretFacet: s,
				windowCasingSeatM: casingSeatOffset,
				windowCasingSourceSeatM: headerFaceOffset,
				windowCasingSeatRole: "original-header-face-source-placement"
			});
		}
	}
	const roofMat = mats.turretRoof || mats.roofTile;
	ringBeam(kit, xC, zC, R + .07, yTop + .03, t * .95, mats.timberDark, sides, seqEnd);
	if (roofStyle === "barock") {
		const R0 = R + .05;
		const pts = new THREE.SplineCurve([
			[1.02, 0],
			[1.09, .07],
			[1.11, .16],
			[1.03, .28],
			[.84, .4],
			[.59, .52],
			[.41, .62],
			[.33, .69],
			[.37, .76],
			[.39, .81],
			[.29, .87],
			[.14, .94],
			[.03, 1]
		].map(([r, y]) => new THREE.Vector2(r * R0, y * roofH))).getPoints(48).map((v) => new THREE.Vector2(Math.max(.004, v.x), v.y));
		const lathe = metricHelmet(new THREE.LatheGeometry(pts, 24), true);
		lathe.translate(xC, yTop, zC);
		kit.add(new THREE.Mesh(lathe, roofMat), {
			kind: "ziegel",
			label: "Turmhelm (Zwiebel)",
			turret: true,
			floorIdx: seqEnd
		});
	} else if (roofStyle === "krueppel") {
		const cone2 = metricHelmet(new THREE.ConeGeometry(R + .1, roofH, sides, 1).rotateY(aOff).scale(1, 1, .82));
		cone2.translate(xC, yTop + roofH / 2, zC);
		kit.add(new THREE.Mesh(cone2, roofMat), {
			kind: "ziegel",
			label: "Turmhelm",
			turret: true,
			floorIdx: seqEnd
		});
	} else {
		const cone2 = metricHelmet(new THREE.ConeGeometry(R + .1, roofH, roofStyle === "flach" ? sides : 14, 1));
		cone2.rotateY(roofStyle === "flach" ? aOff : Math.PI / 14);
		cone2.translate(xC, yTop + roofH / 2, zC);
		kit.add(new THREE.Mesh(cone2, roofMat), {
			kind: "ziegel",
			label: "Turmhelm",
			turret: true,
			floorIdx: seqEnd
		});
	}
	kit.beam([
		xC,
		yTop - .05,
		zC
	], [
		xC,
		yTop + roofH * .72,
		zC
	], t * .8, t * .8, mats.timber, {
		kind: "kaiserstiel",
		turret: true,
		floorIdx: seqEnd
	});
	for (let sIdx = 0; sIdx < sides; sIdx++) {
		const aa = sIdx / sides * Math.PI * 2 + aOff;
		kit.beam([
			xC + Math.cos(aa) * (R + .05),
			yTop + .02,
			zC + Math.sin(aa) * (R + .05)
		], [
			xC,
			yTop + roofH * .9,
			zC
		], t * .42, t * .5, mats.timber, {
			kind: "sparren",
			label: "Helm-Gratsparren",
			turret: true,
			noPick: true,
			floorIdx: seqEnd
		});
	}
	kit.beam([
		xC,
		yTop + roofH - .02,
		zC
	], [
		xC,
		yTop + roofH + .45,
		zC
	], .02, .02, mats.iron, {
		kind: "zierform",
		label: "Wetterfahne",
		turret: true,
		roof: true,
		noPick: true,
		floorIdx: seqEnd
	});
	const ball = new THREE.SphereGeometry(.05, 8, 8);
	ball.translate(xC, yTop + roofH + .32, zC);
	kit.add(new THREE.Mesh(ball, mats.iron), {
		kind: "zierform",
		label: "Turmknauf",
		turret: true,
		roof: true,
		noPick: true,
		floorIdx: seqEnd
	});
	if (macroTurretAttachment) (kit.group.userData.turretWallAttachmentReceipts ??= []).push(...[...macroAttachmentByFloor.values()].map((row) => row.receipt));
}
function placePatternNS(kit, space, style, x0, y0, w, h, depth, mats, floorIdx, emitBeam = null, braceSection = null) {
	if (w < .15 || h < .3) return;
	const { timbers } = patternSegments(style, w, h);
	for (const s of timbers) {
		if (s.curve) continue;
		const wD = braceSection ?? Math.min(s.w, 2) * depth * .55;
		const a = space.toWorld(x0 + s.x1, y0 + s.y1, 0), b = space.toWorld(x0 + s.x2, y0 + s.y2, 0);
		const data = {
			kind: "strebe",
			label: "Turm-Fachwerk",
			noPick: true,
			floorIdx,
			turret: true
		};
		const beamWidth = braceSection ?? depth * .85;
		if (emitBeam) emitBeam(a, b, beamWidth, wD, data, null);
		else kit.beam(a, b, beamWidth, wD, mats.timber, data);
	}
}
function ringBeam(kit, xC, zC, R, y, w, mat, sides, floorIdx = 0, label = "Turmring", innen = null) {
	const kind = label === "Kranzschwelle" ? "kranzschwelle" : label === "Turmschwelle" ? "schwelle" : "raehm";
	for (let s = 0; s < sides; s++) {
		const a0 = s / sides * Math.PI * 2 + Math.PI / 8;
		const a1 = (s + 1) / sides * Math.PI * 2 + Math.PI / 8;
		if (innen) {
			const am = (a0 + a1) / 2;
			if (innen(xC + Math.cos(am) * R, zC + Math.sin(am) * R)) continue;
		}
		kit.beam([
			xC + Math.cos(a0) * R,
			y,
			zC + Math.sin(a0) * R
		], [
			xC + Math.cos(a1) * R,
			y,
			zC + Math.sin(a1) * R
		], w * .9, w, mat, {
			kind,
			label,
			noPick: s > 0,
			floorIdx,
			turret: true,
			extend: w * .45
		});
	}
}

//#endregion
export { authorInnerWallRailHeadStrut, buildCellar, buildChimney, buildExtras, buildInnerWalls, buildOrielRun, buildSockel, buildStairs, buildTurrets, planInnerWallSourceFrames, turretFacetYaw, turretFrameSectionContract, turretMetrics, turretPlacement };