import { makeWallSpace } from "./kit.js";
import { slabGeometry } from "./slab.js";
import { DECORATED_STYLES, patternSegments, pseudoRandom } from "../core/patterns.js";
import { addWindow, computeWindowRect, curvedWindowProfile } from "./openings.js";
import { compileReturnStairChairBrace } from "./stairFootSeats.js";
import { createSynchronousRoofProfileStock, emitSynchronousMacroRoofKickers, emitSynchronousMacroWindboards, macroRoofFascia, prepareSynchronousMacroRoof } from "./roofEndAssembly.js";
import * as THREE from "three";

//#region ../src/gen/roof.js
const doubleSidedSurfaceMaterials = /* @__PURE__ */ new WeakMap();
const OUTER_EAVE_EXTENSION_M = .2;
const INNER_EAVE_EXTENSION_M = .02;
const ROOF_DEFAULT_ENVELOPE_SEPARATION_M = .085;
const ROOF_BIBER_SURFACE_SEPARATION_M = .015;
const ROOF_BIBER_OUTER_RELIEF_M = .003;
const ROOF_LATH_HEIGHT_M = .03;
function doubleSidedSurfaceMaterial(material) {
	if (!material || typeof material !== "object") return material;
	let copy = doubleSidedSurfaceMaterials.get(material);
	if (!copy) {
		copy = material.clone();
		copy.side = THREE.DoubleSide;
		doubleSidedSurfaceMaterials.set(material, copy);
	}
	return copy;
}
function flipTriangleWinding(geometry) {
	if (geometry.index) {
		const index = geometry.index;
		for (let i = 0; i < index.count; i += 3) {
			const second = index.getX(i + 1), third = index.getX(i + 2);
			index.setX(i + 1, third);
			index.setX(i + 2, second);
		}
		index.needsUpdate = true;
	} else for (const attribute of Object.values(geometry.attributes)) {
		const array = attribute.array, stride = attribute.itemSize;
		for (let i = 0; i + 2 < attribute.count; i += 3) for (let component = 0; component < stride; component++) {
			const second = (i + 1) * stride + component, third = (i + 2) * stride + component;
			const value = array[second];
			array[second] = array[third];
			array[third] = value;
		}
		attribute.needsUpdate = true;
	}
	geometry.computeVertexNormals();
}
function gableOutline(shape, bw, pitch, steps, stepH) {
	const gh = bw / 2 * pitch;
	let peak = gh;
	const pts = [];
	if (shape === "krueppel" || shape === "halbwalm") {
		const f = shape === "halbwalm" ? .55 : .7;
		const cutY = gh * f, cutW = bw * (1 - f);
		peak = cutY;
		pts.push([0, 0], [bw, 0], [bw / 2 + cutW / 2, cutY], [bw / 2 - cutW / 2, cutY]);
		return {
			pts,
			peak,
			kind: "walmed",
			cutY,
			cutW,
			gh,
			ridgeH: gh
		};
	}
	if (shape === "mansard") {
		const midY = gh * .6, steep = bw * .15;
		pts.push([0, 0], [bw, 0], [bw - steep, midY], [bw / 2, gh], [steep, midY]);
		return {
			pts,
			peak: gh,
			kind: "mansard",
			midY,
			steep,
			gh
		};
	}
	if (shape === "barock") {
		const gh2 = gh;
		const halfPts = new THREE.SplineCurve([
			[0, 0],
			[.015, .22],
			[.09, .28],
			[.135, .38],
			[.065, .47],
			[.115, .57],
			[.205, .62],
			[.265, .71],
			[.215, .79],
			[.3, .855],
			[.395, .915],
			[.46, .965],
			[.5, 1]
		].map(([px, py]) => new THREE.Vector2(px * bw, py * gh2))).getPoints(44);
		const N = halfPts.length - 1;
		pts.push([0, 0], [bw, 0]);
		for (let i = 1; i <= N; i++) pts.push([bw - halfPts[i].x, halfPts[i].y]);
		for (let i = N - 1; i >= 1; i--) pts.push([halfPts[i].x, halfPts[i].y]);
		return {
			pts,
			peak: gh2,
			kind: "schau",
			gh,
			curved: true
		};
	}
	if (shape === "stufe") {
		steps = Math.min(Math.max(parseInt(steps) || 4, 3), 8);
		const sW = bw / 2 / steps, sH = gh / steps * stepH;
		peak = steps * sH;
		pts.push([0, 0], [bw, 0]);
		for (let i = 0; i < steps; i++) {
			pts.push([bw - i * sW, (i + 1) * sH]);
			pts.push([bw - (i + 1) * sW, (i + 1) * sH]);
		}
		for (let i = steps - 1; i >= 0; i--) {
			pts.push([i * sW, peak - (steps - 1 - i) * sH]);
			if (i > 0) pts.push([i * sW, peak - (steps - i) * sH]);
		}
		return {
			pts,
			peak,
			kind: "schau",
			gh,
			steps,
			sH,
			sW,
			curved: false
		};
	}
	pts.push([0, 0], [bw, 0], [bw / 2, gh]);
	return {
		pts,
		peak: gh,
		kind: "sattel",
		gh
	};
}
function roofYAt(outline, bw, u) {
	const half = bw / 2;
	const du = Math.abs(u - half);
	if (outline.kind === "walmed") {
		const slope = outline.gh / half;
		return Math.max(0, half - du) * slope;
	}
	if (outline.kind === "mansard") {
		const steep = outline.steep;
		if (du > half - steep) return (half - du) / steep * outline.midY;
		return outline.midY + (half - steep - du) / (half - steep) * (outline.peak - outline.midY);
	}
	const slope = outline.peak / half;
	return Math.max(0, half - du) * slope;
}
function effectiveOutline(outline, bw) {
	if (outline.kind !== "schau") return outline;
	const half = bw / 2;
	let maxPeak = Infinity;
	for (const [px, py] of outline.pts) {
		const f = 1 - Math.abs(px - half) / half;
		if (f > .02) maxPeak = Math.min(maxPeak, (py - .06) / f);
	}
	if (!isFinite(maxPeak)) maxPeak = outline.peak * .9;
	return gableOutline("sattel", bw, Math.max(.3, Math.min(outline.gh / half, maxPeak / half)));
}
function emitReturnStairChair(o, x, purlinY) {
	const { kit, mats, timber: t, zBack, zFront, floorIdx, returnStair: flight } = o;
	if (!flight?.runs || o.roofHoles?.length || o.chimneyHole) return false;
	const findBounds = (mesh) => new THREE.Box3().setFromObject(mesh, true);
	kit.group.updateMatrixWorld(true);
	const deck = kit.group.children.find((mesh) => mesh.userData.kind === "dielen" && mesh.userData.ceilingOf === floorIdx - 1);
	if (!deck || !deck.matrixWorld.equals(new THREE.Matrix4())) return false;
	const joists = kit.group.children.filter((mesh) => mesh.userData.joist && mesh.userData.kind === "deckenbalken" && mesh.userData.ceilingOf === floorIdx - 1).map((mesh) => ({
		mesh,
		bounds: findBounds(mesh)
	})).filter(({ bounds }) => bounds.min.x < x - .126 && bounds.max.x > x + .126);
	const { hole, upperLanding } = flight;
	const rear = joists.filter(({ bounds }) => bounds.max.z <= hole.z0 + .04).sort((a, b) => b.bounds.max.z - a.bounds.max.z)[0];
	const padHalfDepth = .135, frontZ = upperLanding.z1 + .095, minimumBearing = .08;
	const seatLength = (bounds, z) => Math.min(bounds.max.z, z + padHalfDepth) - Math.max(bounds.min.z, z - padHalfDepth);
	const front = joists.map((row) => ({
		row,
		seat: seatLength(row.bounds, frontZ)
	})).filter(({ seat }) => seat >= minimumBearing).sort((a, b) => b.seat - a.seat)[0]?.row;
	if (!rear || !front || rear.mesh === front.mesh) return false;
	const rows = [[
		rear,
		hole.z0 - .16,
		-1
	], [
		front,
		frontZ,
		1
	]].map(([receiver, z, direction]) => ({
		receiver,
		z,
		direction,
		x0: x - .126,
		x1: x + .126,
		z0: z - padHalfDepth,
		z1: z + padHalfDepth
	}));
	const bottomY = purlinY - t / 2, start = zBack + .25, end = zFront - .25;
	const insideSpan = rows[1].z - rows[0].z;
	if (insideSpan < 3.5 || insideSpan > 4.5 || rows.some((row) => {
		const bounds = row.receiver.bounds;
		return seatLength(bounds, row.z) < minimumBearing || row.z0 < start || row.z1 > end || bottomY - bounds.max.y < .65;
	})) return false;
	const deckBounds = findBounds(deck), deckSize = deckBounds.getSize(new THREE.Vector3());
	if (deckBounds.min.x !== -deckBounds.max.x || deckBounds.min.z !== -deckBounds.max.z) return false;
	const oldDeck = deck.geometry;
	deck.geometry = slabGeometry(deckBounds.min.y, deckSize.x, deckSize.z, deckSize.y, [hole, ...rows]);
	oldDeck.dispose();
	kit.beam([
		x,
		purlinY,
		start
	], [
		x,
		purlinY,
		end
	], t, t, mats.timber, {
		kind: "mittelpfette",
		roof: true
	});
	for (const row of rows) {
		const { receiver, z, direction } = row, bottom = receiver.bounds.max.y, padTop = bottom + .105, flank = z + direction * .11;
		kit.box(x, bottom + .0525, z, .252, .105, .27, mats.timber, {
			kind: "schwelle",
			label: "Kurze Stuhlschwelle",
			floorIdx,
			roof: true,
			returnStair: true,
			atticChairSeat: true
		});
		kit.box(x, (padTop + bottomY) / 2, z, .22, bottomY - padTop, .22, mats.timber, {
			kind: "stuhlsaeule",
			roof: true,
			returnStair: true
		});
		const available = direction > 0 ? end - z : z - start;
		const reach = z + direction * Math.min(.6, available - .025);
		const brace = kit.beam([
			x,
			bottomY - .5,
			flank - direction * .055
		], [
			x,
			bottomY + .05,
			reach
		], .09, .11, mats.timber, {
			kind: "kopfband",
			label: "Kopfband am Treppenaustritt",
			roof: true,
			returnStair: true
		}, [
			1,
			0,
			0
		]);
		const stock = compileReturnStairChairBrace(brace, {
			postSideZ: flank,
			purlinBottomY: bottomY,
			direction
		});
		brace.geometry = stock.geometry;
		brace.matrixAutoUpdate = false;
		brace.matrix.copy(stock.matrixWorld);
		brace.matrixWorldNeedsUpdate = true;
		delete brace.userData.beamWorldUvSource;
	}
	return true;
}
function buildRoofStructure(o) {
	const { kit, mats, timber: t, xCenter, bw, yBase, zFront, zBack, outline } = o;
	const roofStartIndex = kit.group.children.length;
	if (o.macroRoofEnds && (outline.kind !== "sattel" || !o.aufschiebling || o.innerSides?.left || o.innerSides?.right)) throw Error("macroRoofEnds currently requires the checked ordinary saddle roof with its eave transition");
	if (o.macroRoofEnds && o.coverStyle === "schiefer" && o.roofHoles?.length) throw Error("The closed slate sheathing source requires the complete roof plane before any dormer or turret opening.");
	let macroRoofEndPlan = null;
	const half = bw / 2;
	yBase + (outline.kind === "schau" ? outline.gh : outline.peak);
	const sparrenW = t * .85, sparrenH = t * 1.05;
	const D = zFront - zBack;
	const nGesp = Math.max(2, Math.round(D / .85));
	const ortOver = o.frontOverhang ?? .28;
	const isSchau = outline.kind === "schau";
	const gableEndFaces = isSchau ? null : {
		back: zBack + .9 * t,
		front: zFront - .9 * t
	};
	const effOutline = effectiveOutline(outline, bw);
	const ridgeH = effOutline.ridgeH ?? effOutline.peak;
	const ridgeY = yBase + ridgeH;
	const eaveRafterExtension = (sd) => isSchau || (sd < 0 ? o.innerSides?.left : o.innerSides?.right) ? INNER_EAVE_EXTENSION_M : OUTER_EAVE_EXTENSION_M;
	const sparrenLen = Math.hypot(half, ridgeH);
	const needKehl = sparrenLen > 3.5;
	const ordinaryKehlY = yBase + ridgeH * .48;
	const collarHalfAt = (kehlY) => {
		const yRel = kehlY - yBase;
		let lo = 0, hi = half;
		for (let i = 0; i < 26; i++) {
			const mid = (lo + hi) / 2;
			if (roofYAt(effOutline, bw, half + mid) >= yRel) lo = mid;
			else hi = mid;
		}
		return (lo + hi) / 2;
	};
	const ordinaryKehlHalf = collarHalfAt(ordinaryKehlY);
	const walmDepth = effOutline.kind === "walmed" ? (effOutline.gh - effOutline.cutY) / effOutline.gh * half : 0;
	for (const sd of [-1, 1]) kit.beam([
		xCenter + sd * half,
		yBase - t * .32,
		zBack + .02
	], [
		xCenter + sd * half,
		yBase - t * .32,
		zFront - .02
	], t * 1.15, t * .72, mats.timber, {
		kind: "fusspfette",
		label: "Fußpfette",
		roof: true
	});
	const kehlCut = [];
	const kehlOk = [];
	const zs = [];
	const endSupportClearanceM = 2e-6;
	let roofStationSpacingM = D / nGesp;
	if (gableEndFaces) {
		const endCenterBack = gableEndFaces.back + sparrenH / 2 + endSupportClearanceM;
		const endCenterFront = gableEndFaces.front - sparrenH / 2 - endSupportClearanceM;
		if (!(endCenterFront > endCenterBack)) throw new Error("The actual gable span is too short for the regular rafter grid");
		roofStationSpacingM = (endCenterFront - endCenterBack) / nGesp;
		for (let i = 0; i <= nGesp; i++) zs.push(endCenterBack + i * roofStationSpacingM);
	} else {
		for (let i = 0; i <= nGesp; i++) zs.push(zBack + i * D / nGesp);
		const endInsetM = .26;
		zs[0] += endInsetM;
		zs[zs.length - 1] -= endInsetM;
	}
	let kehlY = ordinaryKehlY, kehlHalf = ordinaryKehlHalf;
	if (o.atticLanding && needKehl && (outline.kind === "sattel" || o.raiseMansardCollar && outline.kind === "mansard")) {
		const { floorY, rect } = o.atticLanding;
		const halfHeight = sparrenH * .85 / 2, halfDepth = sparrenW * .9 / 2;
		const standingTop = floorY + 1.9;
		const obstructed = ordinaryKehlY - halfHeight <= standingTop && ordinaryKehlY + halfHeight >= floorY + .025 && xCenter + ordinaryKehlHalf >= rect.x0 + .08 && xCenter - ordinaryKehlHalf <= rect.x1 - .08 && zs.some((z) => z + halfDepth >= rect.z0 + .08 && z - halfDepth <= rect.z1 - .08);
		const candidateY = standingTop + halfHeight + 2e-6;
		const mansard = outline.kind === "mansard";
		const rafterRise = mansard ? effOutline.midY : ridgeH;
		const rafterRun = (mansard ? effOutline.steep : half) + .02;
		const fraction = (candidateY - yBase) / rafterRise;
		const footToCollar = Math.hypot(rafterRun, rafterRise) * fraction;
		if (obstructed && candidateY < ridgeY && footToCollar <= 3.5 && (!mansard || candidateY + halfHeight < yBase + rafterRise)) {
			kehlY = candidateY;
			kehlHalf = mansard ? half + .02 - rafterRun * fraction : collarHalfAt(kehlY);
		}
	}
	for (let i = 0; i < zs.length; i++) {
		const z = zs[i];
		const inWalmF = walmDepth > 0 && z > zFront - walmDepth;
		const inWalmB = walmDepth > 0 && z < zBack + walmDepth;
		let topY = ridgeY, topHalfX = 0;
		if (inWalmF || inWalmB) {
			const frac = (inWalmF ? z - (zFront - walmDepth) : zBack + walmDepth - z) / walmDepth;
			topY = ridgeY - frac * (ridgeY - (yBase + effOutline.cutY));
			topHalfX = frac * (half - (inWalmF || inWalmB ? effOutline.cutW / 2 : 0)) * 0;
		}
		const kind = "sparren";
		if (effOutline.kind === "mansard" && !inWalmF && !inWalmB) {
			const kneeX = half - effOutline.steep, kneeY = yBase + effOutline.midY;
			for (const sd of [-1, 1]) {
				const knee = new THREE.Vector3(xCenter + sd * kneeX, kneeY, z);
				const foot = new THREE.Vector3(xCenter + sd * (half + .02), yBase, z);
				const tail = foot.clone().addScaledVector(foot.clone().sub(knee).normalize(), eaveRafterExtension(sd));
				kit.beam(tail.toArray(), [
					xCenter + sd * kneeX,
					kneeY,
					z
				], sparrenW, sparrenH, mats.timber, {
					kind,
					label: "Untersparren",
					roof: true,
					gesp: i,
					eaveRafterExtensionM: eaveRafterExtension(sd),
					roofStationSpacingM,
					gableEndSupportClearanceM: gableEndFaces ? endSupportClearanceM : null
				}, [
					0,
					0,
					1
				]);
				kit.beam([
					xCenter + sd * kneeX,
					kneeY - .02,
					z
				], [
					xCenter,
					topY,
					z
				], sparrenW, sparrenH, mats.timber, {
					kind,
					label: "Obersparren",
					roof: true,
					gesp: i
				}, [
					0,
					0,
					1
				]);
			}
		} else for (const sd of [-1, 1]) {
			const top = new THREE.Vector3(xCenter + sd * topHalfX, topY, z);
			const foot = new THREE.Vector3(xCenter + sd * (half + .02), yBase, z);
			const tail = foot.clone().addScaledVector(foot.clone().sub(top).normalize(), eaveRafterExtension(sd));
			kit.beam(tail.toArray(), top.toArray(), sparrenW, sparrenH, mats.timber, {
				kind,
				roof: true,
				gesp: i,
				eaveRafterExtensionM: eaveRafterExtension(sd),
				roofStationSpacingM,
				gableEndSupportClearanceM: gableEndFaces ? endSupportClearanceM : null
			}, [
				0,
				0,
				1
			]);
		}
		if (needKehl && !inWalmF && !inWalmB) {
			const ch = o.chimneyHole;
			if (ch && z > ch.z0 - .05 && z < ch.z1 + .05 && ch.x1 > xCenter - kehlHalf && ch.x0 < xCenter + kehlHalf) {
				kehlCut.push(z);
				kehlOk.push(null);
				if (ch.x0 - .06 > xCenter - kehlHalf) kit.beam([
					xCenter - kehlHalf,
					kehlY,
					z
				], [
					ch.x0 - .06,
					kehlY,
					z
				], sparrenW * .9, sparrenH * .85, mats.timber, {
					kind: "kehlbalken",
					roof: true,
					gesp: i
				});
				if (ch.x1 + .06 < xCenter + kehlHalf) kit.beam([
					ch.x1 + .06,
					kehlY,
					z
				], [
					xCenter + kehlHalf,
					kehlY,
					z
				], sparrenW * .9, sparrenH * .85, mats.timber, {
					kind: "kehlbalken",
					roof: true,
					gesp: i
				});
			} else {
				kehlOk.push(z);
				kit.beam([
					xCenter - kehlHalf,
					kehlY,
					z
				], [
					xCenter + kehlHalf,
					kehlY,
					z
				], sparrenW * .9, sparrenH * .85, mats.timber, {
					kind: "kehlbalken",
					roof: true,
					gesp: i
				});
			}
		}
	}
	if (kehlCut.length) {
		const ganze = kehlOk.filter((zz) => zz !== null);
		const zMin = Math.min(...kehlCut), zMax = Math.max(...kehlCut);
		const zA = [...ganze].filter((zz) => zz < zMin).pop() ?? zMin;
		const zB = ganze.find((zz) => zz > zMax) ?? zMax;
		if (zB - zA < .2) kehlCut.length = 0;
		for (const wx of kehlCut.length ? [o.chimneyHole.x0 - .06, o.chimneyHole.x1 + .06] : []) {
			if (wx < xCenter - kehlHalf || wx > xCenter + kehlHalf) continue;
			kit.beam([
				wx,
				kehlY,
				zA
			], [
				wx,
				kehlY,
				zB
			], sparrenW * .9, sparrenH * .85, mats.timber, {
				kind: "wechsel",
				label: "Kaminwechsel (Kehlbalkenlage)",
				roof: true
			});
		}
	}
	if (o.macroRoofEnds) macroRoofEndPlan = prepareSynchronousMacroRoof({
		kit,
		roofMeshes: kit.group.children.slice(roofStartIndex).filter((mesh) => mesh.isMesh),
		xCenter,
		half,
		yBase,
		sparrenH,
		floorIdx: o.floorIdx,
		lathHeightM: o.coverStyle === "schiefer" ? .024 : .03,
		tileDepthM: o.coverStyle === "schiefer" ? SLATE_LAYER_M : o.lattung > 0 && o.coverStyle === "biber" ? ROOF_BIBER_SURFACE_SEPARATION_M : ROOF_DEFAULT_ENVELOPE_SEPARATION_M
	});
	const zLenF = isSchau ? zFront - .2 : walmDepth > 0 ? zFront + .02 : zFront + ortOver;
	const zLenB = isSchau ? zBack + .2 : walmDepth > 0 ? zBack - .02 : zBack - ortOver;
	if (!o.macroRoofEnds) {
		const tz0 = Math.max(zBack, Math.min(zLenB, zLenF)) + .06;
		const tz1 = Math.min(zFront, Math.max(zLenB, zLenF)) - .06;
		if (tz1 > tz0) {
			const inX = .3;
			const slopeAt = effOutline.kind === "mansard" ? effOutline.midY / Math.max(.01, effOutline.steep) : ridgeH / half;
			const th2 = Math.min(.3, Math.max(.05, slopeAt * inX - .06));
			for (const sd of [-1, 1]) kit.box(xCenter + sd * (half - inX), yBase + th2 / 2 - .03, (tz0 + tz1) / 2, .07, th2, tz1 - tz0, mats.timberDark, {
				kind: "traufbohle",
				label: "Traufbohle",
				roof: true,
				noPick: true
			});
		}
	}
	const freiOben = needKehl ? Math.hypot(kehlHalf, ridgeY - kehlY) : sparrenLen;
	const retainFirstpfette = kehlY !== ordinaryKehlY && Math.hypot(ordinaryKehlHalf, ridgeY - ordinaryKehlY) > 2.5;
	if (freiOben > 2.5 || retainFirstpfette || macroRoofEndPlan) {
		const setback = macroRoofEndPlan ? Math.min(.05, Math.max(0, .85 * t - .041)) : .05;
		const fpZ0 = zBack + (walmDepth > 0 ? walmDepth : setback);
		const fpZ1 = zFront - (walmDepth > 0 ? walmDepth : setback);
		if (fpZ1 - fpZ0 > .3) kit.beam([
			xCenter,
			ridgeY - sparrenH * .62,
			fpZ0
		], [
			xCenter,
			ridgeY - sparrenH * .62,
			fpZ1
		], t * 1, t * 1.15, mats.timber, {
			kind: "firstpfette",
			label: "Firstpfette",
			roof: true
		});
	}
	const spanBig = bw > 7;
	if (o.stuhl === "stehend" || bw > 9 || o.stuhl === "auto" && spanBig && needKehl) {
		const sx = kehlHalf * .85;
		for (const side of [-1, 1]) {
			const x = xCenter + side * sx;
			if (side === 1 && o.returnStair && emitReturnStairChair(o, x, kehlY - t * .5)) continue;
			kit.beam([
				x,
				yBase + t * .45,
				zBack + .2
			], [
				x,
				yBase + t * .45,
				zFront - .2
			], t * 1.1, t * .9, mats.timber, {
				kind: "schwelle",
				label: "Stuhlschwelle",
				roof: true,
				noPick: true
			});
			kit.beam([
				x,
				kehlY - t * .5,
				zBack + .25
			], [
				x,
				kehlY - t * .5,
				zFront - .25
			], t, t, mats.timber, {
				kind: "mittelpfette",
				roof: true
			});
			const stepB = Math.max(2, Math.round(4 / (D / nGesp)));
			for (let i = stepB; i < zs.length - 1; i += stepB) {
				const ssq = Math.max(t * .95, .22);
				kit.beam([
					x,
					yBase + t * .4,
					zs[i]
				], [
					x,
					kehlY - t * .45,
					zs[i]
				], ssq, ssq, mats.timber, {
					kind: "stuhlsaeule",
					roof: true
				});
				if (i + 1 < zs.length - 1) {
					const kby = kehlY - t * 1.6;
					kit.beam([
						x,
						kby,
						zs[i] + .12
					], [
						x,
						kehlY - t * .9,
						zs[i] + .75
					], t * .5, t * .6, mats.timber, {
						kind: "kopfband",
						roof: true,
						noPick: true
					}, [
						1,
						0,
						0
					]);
					kit.beam([
						x,
						kby,
						zs[i + 1] - .12
					], [
						x,
						kehlY - t * .9,
						zs[i + 1] - .75
					], t * .5, t * .6, mats.timber, {
						kind: "kopfband",
						roof: true,
						noPick: true
					}, [
						1,
						0,
						0
					]);
				}
			}
		}
	}
	if (o.windrispe) for (const side of [-1, 1]) {
		const y1 = yBase + .3, y2 = ridgeY - .4;
		const x1 = xCenter + side * (half - .3), x2 = xCenter + side * .35;
		kit.beam([
			x1,
			y1,
			zBack + .4
		], [
			x2,
			y2,
			zFront - .4
		], .03, t * 1.3, mats.timberDark, {
			kind: "windrispe",
			roof: true
		});
	}
	const cover = o.coverage;
	const supportRafters = kit.group.children.slice(roofStartIndex).filter((mesh) => mesh.isMesh && mesh.userData.kind === "sparren" && mesh.userData.roof && Array.isArray(mesh.userData.a) && Array.isArray(mesh.userData.b));
	const kick = o.aufschiebling ? .45 : 0;
	const mkHipped = (side) => {
		const nrm = Math.hypot(ridgeH, half);
		const nx2 = side * ridgeH / nrm, ny2 = half / nrm, lift2 = .07;
		const P3 = (x, y, z, d) => [
			x + nx2 * d,
			y + ny2 * d,
			z
		];
		const eaveX = xCenter + side * (half + .14), eaveY = yBase + sparrenH * .5;
		const rX = xCenter, rY = ridgeY + sparrenH * .5;
		const zE0 = zBack - .02, zE1 = zFront + .02;
		const zR0 = zBack + walmDepth, zR1 = zFront - walmDepth;
		const cutW2 = yBase + effOutline.cutY;
		const uCut = Math.max(0, Math.min(1, (cutW2 - eaveY) / Math.max(.01, rY - eaveY)));
		const cX = eaveX + uCut * (rX - eaveX), cY = eaveY + uCut * (rY - eaveY);
		const uvOrigin = new THREE.Vector3(eaveX, eaveY, zE0), uvU = new THREE.Vector3(0, 0, 1), uvV = new THREE.Vector3(rX - eaveX, rY - eaveY, 0).normalize();
		const mk = (d, mat, flip, data) => {
			const q = [
				P3(eaveX, eaveY, zE0, d),
				P3(eaveX, eaveY, zE1, d),
				P3(cX, cY, zE1, d),
				P3(rX, rY, zR1, d),
				P3(rX, rY, zR0, d),
				P3(cX, cY, zE0, d)
			];
			const pos = [], uv = [];
			const push = (p2) => {
				const delta = new THREE.Vector3(...p2).sub(uvOrigin);
				pos.push(p2[0], p2[1], p2[2]);
				uv.push(delta.dot(uvU), delta.dot(uvV));
			};
			const fan = [];
			for (let i2 = 1; i2 < q.length - 1; i2++) fan.push(0, i2, i2 + 1);
			for (let i2 = q.length - 2; i2 >= 1; i2--) fan.push(0, i2 + 1, i2);
			for (const i2 of fan) push(q[i2]);
			const g = new THREE.BufferGeometry();
			g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
			g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
			g.computeVertexNormals();
			kit.add(new THREE.Mesh(g, mat), data);
		};
		mk(lift2, cover.tileMat, side < 0, {
			kind: "ziegel",
			roof: true
		});
		mk(-.015, mats.planks, side > 0, {
			kind: "schalung",
			label: "Dachschalung",
			roof: true,
			noPick: true
		});
	};
	const mkPlane = (side) => {
		const inner = !!(o.innerSides && (side < 0 ? o.innerSides.left : o.innerSides.right));
		const topP = [xCenter, ridgeY + sparrenH * .5];
		const footP = [xCenter + side * half, yBase + sparrenH * .5];
		const mids = effOutline.kind === "mansard" ? [[xCenter + side * (half - effOutline.steep), yBase + effOutline.midY + sparrenH * .5]] : [];
		buildRoofPlane(kit, cover.tileMat, topP, footP, zLenB, zLenF, side, inner || isSchau ? 0 : kick, {
			...o,
			supportRafters,
			gableEndFaces,
			macroRoofEndProfile: macroRoofEndPlan?.sides[side] ?? null
		}, mids, walmDepth > 0, inner || isSchau);
		if (macroRoofEndPlan) {
			emitSynchronousMacroRoofKickers(kit, macroRoofEndPlan.sides[side], mats.timber);
			emitSynchronousMacroWindboards(kit, macroRoofEndPlan.sides[side], [zLenB, zLenF], mats.timberDark);
		}
	};
	if (walmDepth > 0) {
		mkHipped(-1);
		mkHipped(1);
	} else {
		mkPlane(-1);
		mkPlane(1);
	}
	if (walmDepth <= 0 && !isSchau && !o.macroRoofEnds && effOutline.kind !== "mansard") for (const zz of [zLenB, zLenF]) {
		const zW = zz + (zz >= 0 ? 1 : -1) * .035;
		for (const side of [-1, 1]) kit.beam([
			xCenter + side * (half + .2),
			yBase + sparrenH * .5 - .02,
			zW
		], [
			xCenter - side * .05,
			ridgeY + sparrenH * .5 + .02,
			zW
		], .19, .06, mats.timberDark, {
			kind: "ortgang",
			label: "Windbrett",
			roof: true,
			noPick: true
		}, [
			0,
			0,
			1
		]);
	}
	const ridgeCapY = ridgeY + sparrenH * .5 + .03;
	const mkRidge = (za, zb) => {
		let gR = new THREE.CylinderGeometry(.13, .13, zb - za, 12, 1, false, 0, Math.PI);
		gR.rotateZ(Math.PI / 2);
		gR.rotateY(Math.PI / 2);
		gR.translate(xCenter, ridgeCapY, (za + zb) / 2);
		if (o.coverStyle === "biber") {
			const { position: p, normal: n, uv } = gR.attributes;
			for (let i = 0; i < p.count; i++) {
				const dx = p.getX(i) - xCenter, dy = p.getY(i) - ridgeCapY;
				if (Math.abs(n.getZ(i)) > .99) uv.setXY(i, dx, dy);
				else uv.setXY(i, p.getZ(i) - za, .13 * Math.atan2(Math.max(0, dy), dx));
			}
		}
		if (macroRoofEndPlan && o.coverStyle === "biber") gR = returnRidgeEdges(gR, macroRoofEndPlan);
		kit.add(new THREE.Mesh(gR, cover.ridgeMat), {
			kind: "ziegel",
			label: "Firstziegel",
			noPick: true,
			roof: true,
			roofGeometryRepresentation: "open-surface",
			roofSurfaceRole: "ridge-cap"
		});
	};
	if (macroRoofEndPlan && o.coverStyle === "schiefer") {
		const left = macroRoofEndPlan.sides[-1].outerProfile, right = macroRoofEndPlan.sides[1].outerProfile;
		const lower = [
			slateRidgeStation(left),
			left[0],
			slateRidgeStation(right)
		];
		const ridge = roofLayerStock(lower, lower.map(([x, y]) => [x, y + SLATE_LAYER_M]), zLenB, zLenF, cover.ridgeMat, {
			kind: "ziegel",
			label: "Firstabdeckung",
			roof: true,
			roofSurfaceRole: "ridge-cap",
			roofGeometryRepresentation: "closed-slate-ridge"
		});
		kit.add(ridge, ridge.userData);
	} else if (walmDepth <= 0) mkRidge(zLenB, zLenF);
	else mkRidge(zBack + walmDepth, zFront - walmDepth);
	if (walmDepth > 0) for (const [zEdge, dir] of [[zFront, -1], [zBack, 1]]) {
		const yCut = yBase + effOutline.cutY;
		const zRidge = zEdge + dir * walmDepth;
		const cw2 = effOutline.cutW / 2;
		const pts = [
			[
				xCenter - cw2,
				yCut + .04,
				zEdge
			],
			[
				xCenter + cw2,
				yCut + .04,
				zEdge
			],
			[
				xCenter,
				ridgeY + sparrenH * .5,
				zRidge
			]
		];
		const eaveA = new THREE.Vector3(...pts[0]), eaveB = new THREE.Vector3(...pts[1]), eaveMid = eaveA.clone().add(eaveB).multiplyScalar(.5), uvU = eaveB.sub(eaveA).normalize(), uvV = new THREE.Vector3(...pts[2]).sub(eaveMid);
		uvV.addScaledVector(uvU, -uvV.dot(uvU)).normalize();
		const pos = [], uv = [];
		const push = (q) => {
			const delta = new THREE.Vector3(...q).sub(eaveMid);
			pos.push(q[0], q[1], q[2]);
			uv.push(delta.dot(uvU), delta.dot(uvV));
		};
		push(pts[0]);
		push(pts[1]);
		push(pts[2]);
		push(pts[0]);
		push(pts[2]);
		push(pts[1]);
		const g = new THREE.BufferGeometry();
		g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
		g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
		g.computeVertexNormals();
		kit.add(new THREE.Mesh(g, cover.tileMat), {
			kind: "ziegel",
			label: "Walmflaeche",
			roof: true
		});
		const gd = sparrenH * .75 + .05;
		for (const sx2 of [-1, 1]) kit.beam([
			xCenter + sx2 * cw2,
			yCut - gd,
			zEdge
		], [
			xCenter,
			ridgeY - gd,
			zRidge
		], sparrenW * .95, sparrenH, mats.timber, {
			kind: "sparren",
			label: "Gratsparren",
			roof: true,
			noPick: sx2 > 0
		});
	}
	const result = {
		ridgeY,
		effOutline,
		kehlY: needKehl ? kehlY : null,
		...macroRoofEndPlan ? { macroRoofEndPlan } : {}
	};
	if (o.raiseMansardCollar && outline.kind === "mansard" && kehlY !== ordinaryKehlY) {
		const movingKinds = /* @__PURE__ */ new Set([
			"kehlbalken",
			"mittelpfette",
			"stuhlsaeule",
			"schwelle",
			"kopfband"
		]);
		result.raisedMansardFrame = kit.group.children.slice(roofStartIndex).filter((m) => movingKinds.has(m.userData.kind));
	}
	return result;
}
function offsetPolyline(pts, dist, side) {
	const n = pts.length;
	const segN = [];
	for (let i = 0; i < n - 1; i++) {
		const dx = pts[i + 1][0] - pts[i][0], dy = pts[i + 1][1] - pts[i][1];
		const L = Math.hypot(dx, dy) || 1;
		let nx = side < 0 ? -dy / L : dy / L;
		let ny = side < 0 ? dx / L : -dx / L;
		if (ny < 0) {
			nx = -nx;
			ny = -ny;
		}
		segN.push([nx, ny]);
	}
	const out = [];
	for (let i = 0; i < n; i++) {
		const a = segN[Math.max(0, i - 1)], b = segN[Math.min(segN.length - 1, i)];
		let mx = a[0] + b[0], my = a[1] + b[1];
		const d = 1 + (a[0] * b[0] + a[1] * b[1]);
		if (d > 1e-4) {
			mx /= d;
			my /= d;
		} else {
			mx = b[0];
			my = b[1];
		}
		out.push([pts[i][0] + mx * dist, pts[i][1] + my * dist]);
	}
	return out;
}
function coveringSupportHeight(profile, index) {
	const [x, y] = profile[index], encodedX = Math.fround(x);
	let minimum = -Infinity;
	for (const neighbor of [profile[index - 1], profile[index + 1]]) {
		if (!neighbor || neighbor[0] === x) continue;
		const slope = (neighbor[1] - y) / (neighbor[0] - x);
		minimum = Math.max(minimum, y + slope * (encodedX - x));
	}
	if (!Number.isFinite(minimum)) return Math.fround(y);
	const rounded = Math.fround(minimum);
	if (rounded >= minimum) return rounded;
	if (rounded === 0) return 2 ** -149;
	const value = new Float32Array([rounded]), bits = new Uint32Array(value.buffer);
	bits[0] += rounded > 0 ? 1 : -1;
	return value[0];
}
function actualRafterSupportPlane(rafters, requestedNormal, z0, z1) {
	const normalHint = requestedNormal.clone();
	if (normalHint.y < 0) normalHint.negate();
	const candidates = [];
	for (const mesh of rafters) {
		const data = mesh.userData ?? {};
		if (!Array.isArray(data.a) || !Array.isArray(data.b)) continue;
		const axis = new THREE.Vector3(...data.b).sub(new THREE.Vector3(...data.a)).normalize();
		const rafterNormal = new THREE.Vector3(-axis.y, axis.x, 0);
		if (rafterNormal.y < 0) rafterNormal.negate();
		if (rafterNormal.dot(normalHint) <= .9) continue;
		mesh.updateWorldMatrix(true, false);
		const bounds = new THREE.Box3().setFromObject(mesh);
		if (bounds.max.z < z0 + .02 || bounds.min.z > z1 - .02) continue;
		const position = mesh.geometry.attributes.position;
		let maxProjection = -Infinity;
		const vertices = [];
		for (let i = 0; i < position.count; i++) {
			const point = new THREE.Vector3().fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
			point.set(Math.fround(point.x), Math.fround(point.y), Math.fround(point.z));
			vertices.push(point);
			maxProjection = Math.max(maxProjection, point.dot(rafterNormal));
		}
		if (!Number.isFinite(maxProjection)) continue;
		candidates.push({
			mesh,
			normal: rafterNormal,
			plane: maxProjection,
			vertices
		});
	}
	if (candidates.length < 2) return null;
	const normal = candidates[0].normal;
	const aligned = candidates.filter((candidate) => candidate.normal.dot(normal) > .999999);
	const plane = Math.max(...aligned.map((candidate) => candidate.plane));
	const coplanar = aligned.filter((candidate) => Math.abs(candidate.plane - plane) <= 2e-6);
	if (coplanar.length < 2 || !Number.isFinite(plane)) return null;
	const tangent = new THREE.Vector3(normal.y, -normal.x, 0);
	const supportIntervals = coplanar.map((candidate) => {
		const face = candidate.vertices.filter((point) => Math.abs(point.dot(normal) - plane) <= 2e-6).map((point) => point.dot(tangent));
		return face.length ? [Math.min(...face), Math.max(...face)] : null;
	}).filter(Boolean);
	if (supportIntervals.length < 2) return null;
	const supportLow = Math.max(...supportIntervals.map((interval) => interval[0]));
	const supportHigh = Math.min(...supportIntervals.map((interval) => interval[1]));
	return supportLow < supportHigh ? {
		normal,
		plane,
		tangent,
		supportLow,
		supportHigh,
		carrierCount: coplanar.length
	} : null;
}
function convexHullXY(points) {
	const sorted = points.map((point) => [point[0], point[1]]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
	const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
	const unique = sorted.filter((point, index) => index === 0 || point[0] !== sorted[index - 1][0] || point[1] !== sorted[index - 1][1]);
	if (unique.length < 3) return [];
	const lower = [];
	for (const point of unique) {
		while (lower.length >= 2 && cross(lower.at(-2), lower.at(-1), point) <= 0) lower.pop();
		lower.push(point);
	}
	const upper = [];
	for (let i = unique.length - 1; i >= 0; i--) {
		const point = unique[i];
		while (upper.length >= 2 && cross(upper.at(-2), upper.at(-1), point) <= 0) upper.pop();
		upper.push(point);
	}
	lower.pop();
	upper.pop();
	return lower.concat(upper);
}
function minimumConvexTranslationAlongCourse(coursePolygon, obstaclePolygon, direction) {
	const axes = [];
	for (const polygon of [coursePolygon, obstaclePolygon]) for (let i = 0; i < polygon.length; i++) {
		const a = polygon[i], b = polygon[(i + 1) % polygon.length];
		const edgeX = b[0] - a[0], edgeY = b[1] - a[1], length = Math.hypot(edgeX, edgeY);
		if (length > 1e-12) axes.push([-edgeY / length, edgeX / length]);
	}
	let translation = Infinity;
	for (const axis of axes) {
		const courseProjections = coursePolygon.map((point) => point[0] * axis[0] + point[1] * axis[1]);
		const obstacleProjections = obstaclePolygon.map((point) => point[0] * axis[0] + point[1] * axis[1]);
		const courseLow = Math.min(...courseProjections), courseHigh = Math.max(...courseProjections);
		const obstacleLow = Math.min(...obstacleProjections), obstacleHigh = Math.max(...obstacleProjections);
		if (Math.min(courseHigh, obstacleHigh) - Math.max(courseLow, obstacleLow) <= 1e-10) return 0;
		const motion = direction[0] * axis[0] + direction[1] * axis[1];
		if (motion > 1e-10) translation = Math.min(translation, (obstacleHigh - courseLow) / motion);
		else if (motion < -1e-10) translation = Math.min(translation, (courseHigh - obstacleLow) / -motion);
	}
	return Number.isFinite(translation) ? Math.max(0, translation) + 1e-6 : Infinity;
}
function measuredEaveObstacleShift(kit, row, z0, z1, halfWidth, halfHeight) {
	const obstacles = kit.group.children.filter((mesh) => mesh.isMesh && mesh.userData?.label === "Traufbrett");
	if (!obstacles.length) return 0;
	const normal = row.battenSupport?.normal ?? row.battenUp;
	const tangent = new THREE.Vector3(normal.y, -normal.x, 0);
	const center = new THREE.Vector3(row.px, row.py, 0);
	if (row.battenSupport) {
		const projection = center.x * normal.x + center.y * normal.y;
		center.addScaledVector(normal, row.battenSupport.plane + halfHeight + 1e-6 - projection);
	}
	const coursePolygon = [
		[center.x + tangent.x * halfWidth + normal.x * halfHeight, center.y + tangent.y * halfWidth + normal.y * halfHeight],
		[center.x - tangent.x * halfWidth + normal.x * halfHeight, center.y - tangent.y * halfWidth + normal.y * halfHeight],
		[center.x - tangent.x * halfWidth - normal.x * halfHeight, center.y - tangent.y * halfWidth - normal.y * halfHeight],
		[center.x + tangent.x * halfWidth - normal.x * halfHeight, center.y + tangent.y * halfWidth - normal.y * halfHeight]
	];
	const courseDirection = row.segment.courseDirection;
	let maximumShift = 0;
	for (const obstacle of obstacles) {
		obstacle.updateWorldMatrix(true, false);
		const bounds = new THREE.Box3().setFromObject(obstacle);
		if (bounds.max.z <= z0 || bounds.min.z >= z1) continue;
		const position = obstacle.geometry.attributes.position;
		const points = [];
		for (let i = 0; i < position.count; i++) {
			const point = new THREE.Vector3().fromBufferAttribute(position, i).applyMatrix4(obstacle.matrixWorld);
			points.push([point.x, point.y]);
		}
		const obstaclePolygon = convexHullXY(points);
		if (obstaclePolygon.length < 3) continue;
		maximumShift = Math.max(maximumShift, minimumConvexTranslationAlongCourse(coursePolygon, obstaclePolygon, [courseDirection.x, courseDirection.y]));
	}
	return maximumShift;
}
function cutProfile(profile, sFrom, sTo) {
	const acc = [0];
	for (let i = 1; i < profile.length; i++) acc.push(acc[i - 1] + Math.hypot(profile[i][0] - profile[i - 1][0], profile[i][1] - profile[i - 1][1]));
	const total = acc[acc.length - 1];
	const a = Math.max(0, Math.min(total, sFrom)), b = Math.max(0, Math.min(total, sTo));
	if (b - a < .05) return null;
	const at = (sv) => {
		for (let i = 1; i < acc.length; i++) if (sv <= acc[i] || i === acc.length - 1) {
			const f = (sv - acc[i - 1]) / Math.max(1e-6, acc[i] - acc[i - 1]);
			return [profile[i - 1][0] + (profile[i][0] - profile[i - 1][0]) * f, profile[i - 1][1] + (profile[i][1] - profile[i - 1][1]) * f];
		}
		return profile[profile.length - 1];
	};
	const out = [at(a)];
	for (let i = 0; i < acc.length; i++) if (acc[i] > a + 1e-4 && acc[i] < b - 1e-4) out.push(profile[i]);
	out.push(at(b));
	return out;
}
const SLATE_LAYER_M = .008;
const SLATE_RIDGE_HALF_WIDTH_M = .13;
function pointAtProfileX(a, b, x) {
	return [x, a[1] + (x - a[0]) * (b[1] - a[1]) / (b[0] - a[0])];
}
function slateRidgeStation([ridge, bend]) {
	return pointAtProfileX(ridge, bend, ridge[0] + Math.sign(bend[0] - ridge[0]) * SLATE_RIDGE_HALF_WIDTH_M);
}
function slateStations(plan, profile) {
	const [ridge, bend, toe] = profile;
	return [
		ridge,
		slateRidgeStation(profile),
		bend,
		pointAtProfileX(bend, toe, plan.fasciaInnerX),
		pointAtProfileX(bend, toe, plan.fasciaOuterX),
		toe
	];
}
function seatSlateBoardOnRafters(stations, rafters) {
	const ray = new THREE.Raycaster(), bounds = new THREE.Box3();
	const encoded = /* @__PURE__ */ new Float32Array(1), bits = new Uint32Array(encoded.buffer);
	for (const station of stations.slice(0, 3)) {
		const x = Math.fround(station[0]);
		let highest = -Infinity;
		for (const rafter of rafters) {
			bounds.setFromObject(rafter);
			ray.set(new THREE.Vector3(x, bounds.max.y + 1, (bounds.min.z + bounds.max.z) / 2), new THREE.Vector3(0, -1, 0));
			const hit = ray.intersectObject(rafter, false)[0];
			if (hit) highest = Math.max(highest, hit.point.y);
		}
		if (!Number.isFinite(highest)) continue;
		const queryRoundoff = 8 * Number.EPSILON * Math.max(1, Math.abs(highest));
		if (Math.fround(station[1]) >= highest - queryRoundoff) continue;
		encoded[0] = highest;
		if (encoded[0] < highest) bits[0] += encoded[0] >= 0 ? 1 : -1;
		station[1] = encoded[0];
	}
}
function returnRidgeEdges(cap, plan) {
	const { min: { x: left, y: bed, z: back }, max: { x: right, z: front } } = new THREE.Box3().setFromBufferAttribute(cap.attributes.position);
	const tileAt = (x, side) => {
		const [[a, h], [b, k]] = plan.sides[side].outerProfile;
		return h + (x - a) * (k - h) / (b - a);
	};
	const lower = Math.min(tileAt(left, -1), tileAt(right, 1)) - .005;
	if (!(lower < bed)) return cap;
	const sheet = cap.toNonIndexed(), p = Array.from(sheet.attributes.position.array), uv = Array.from(sheet.attributes.uv.array);
	const fold = (x0, z0, x1, z1) => {
		p.push(x0, lower, z0, x0, bed, z0, x1, bed, z1, x0, lower, z0, x1, bed, z1, x1, lower, z1);
		const skew = x0 === x1, at = (x, z, y) => skew ? [z - back, x === right ? y - bed : .13 * Math.PI + bed - y] : [x - (left + right) / 2, y - bed];
		uv.push(...at(x0, z0, lower), ...at(x0, z0, bed), ...at(x1, z1, bed), ...at(x0, z0, lower), ...at(x1, z1, bed), ...at(x1, z1, lower));
	};
	fold(right, back, right, front);
	fold(left, front, left, back);
	fold(right, front, left, front);
	fold(left, back, right, back);
	const g = new THREE.BufferGeometry();
	g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
	g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
	g.computeVertexNormals();
	sheet.dispose();
	cap.dispose();
	return g;
}
function dormerRidgeCover(x, bedY, z0, z1, material) {
	const radius = .09;
	const top = Array.from({ length: 13 }, (_, i) => {
		const angle = Math.PI * i / 12;
		return [x - radius * Math.cos(angle), bedY + .01 + radius * Math.sin(angle)];
	});
	return roofLayerStock(top.map(([u]) => [u, bedY]), top, z0, z1, material, {
		kind: "ziegel",
		label: "Zwerchhaus-First",
		noPick: true,
		dormer: true,
		roof: true,
		roofSurfaceRole: "ridge-cap",
		roofGeometryRepresentation: "closed-ridge",
		a: [
			x,
			bedY + .05,
			z1
		],
		b: [
			x,
			bedY + .05,
			z0
		]
	});
}
function roofLayerStock(lower, upper, z0, z1, material, data) {
	const rings = lower.map((v, i) => [
		[...v, z0],
		[...upper[i], z0],
		[...upper[i], z1],
		[...v, z1]
	]);
	const positions = [], uv = [];
	const forward = lower.at(-1)[0] < lower[0][0];
	function face(points, chart) {
		for (const i of forward ? [
			0,
			1,
			2,
			0,
			2,
			3
		] : [
			2,
			1,
			0,
			3,
			2,
			0
		]) {
			positions.push(...points[i]);
			uv.push(...chart[i]);
		}
	}
	const endFace = (ring) => face(ring, ring.map(([x, y, z]) => [z - z0, y - ring[0][1]]));
	endFace(rings[0]);
	endFace([...rings.at(-1)].reverse());
	let run = 0;
	for (let i = 0; i < rings.length - 1; i++) {
		const nextRun = run + Math.hypot(upper[i + 1][0] - upper[i][0], upper[i + 1][1] - upper[i][1]);
		for (let j = 0; j < 4; j++) {
			const k = (j + 1) % 4, points = [
				rings[i][k],
				rings[i][j],
				rings[i + 1][j],
				rings[i + 1][k]
			];
			face(points, j === 0 || j === 2 ? points.map(([x, y]) => [x, y]) : points.map((p, n) => [p[2] - z0, (upper.at(-1)[1] > upper[0][1] ? 1 : -1) * (n < 2 ? run : nextRun)]));
		}
		run = nextRun;
	}
	const geometry = new THREE.BufferGeometry();
	geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
	geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
	geometry.computeVertexNormals();
	const outline = [...lower, ...upper.slice().reverse()];
	const area = Math.abs(outline.reduce((sum, a, i) => {
		const b = outline[(i + 1) % outline.length];
		return sum + a[0] * b[1] - a[1] * b[0];
	}, 0)) / 2;
	const mesh = new THREE.Mesh(geometry, material);
	mesh.userData = {
		...data,
		roofEndSourceProfile: {
			schema: "common-roof-layer-xy-profile-z-extrusion-v1",
			outline,
			z0,
			z1,
			volumeM3: area * (z1 - z0)
		}
	};
	return mesh;
}
function roofSlabFromProfile(kit, mats, tileMat, profile, z0, z1, side, opts = {}) {
	if (opts.macroRoofEndProfile && opts.coverStyle === "schiefer") {
		const plan = opts.macroRoofEndProfile, support = slateStations(plan, plan.supportProfile).map((point) => point.slice()), shared = slateStations(plan, plan.innerProfile);
		const covering = roofLayerStock(shared, slateStations(plan, plan.outerProfile), z0, z1, tileMat, {
			kind: "ziegel",
			roof: true,
			roofLayerRole: "covering-outer-face",
			roofCoverStyle: "schiefer",
			roofGeometryRepresentation: "closed-slate-covering",
			roofEnvelopeSeparationM: plan.tileDepthM
		});
		seatSlateBoardOnRafters(support, plan.rafters);
		const board = roofLayerStock(support.slice(0, 4), shared.slice(0, 4), z0, z1, mats.planks, {
			kind: "schalung",
			label: "Dachschalung",
			roof: true,
			roofLayerRole: "closed-wood-sheathing",
			roofCoverStyle: "schiefer",
			roofSide: side,
			modeledThicknessM: plan.lathHeightM
		});
		kit.add(covering, covering.userData);
		kit.add(board, board.userData);
		if (!opts.skipFascia) macroRoofFascia(kit, plan, z0, z1, mats.timberDark);
		return shared;
	}
	const lattedCover = opts.lattung > 0;
	const surfaceSeparationM = opts.surfaceSeparationM ?? opts.thickness ?? (lattedCover && opts.coverStyle === "biber" ? ROOF_BIBER_SURFACE_SEPARATION_M : ROOF_DEFAULT_ENVELOPE_SEPARATION_M);
	const outerSurfaceReliefM = lattedCover && opts.coverStyle === "biber" ? ROOF_BIBER_OUTER_RELIEF_M : 0;
	const outer = outerSurfaceReliefM ? offsetPolyline(profile, outerSurfaceReliefM, side) : profile;
	const n = profile.length;
	const lower = offsetPolyline(profile, -surfaceSeparationM, side);
	const pos = [], idx = [], uv = [];
	const zSpan = z1 - z0;
	let runAcc = 0;
	for (let i = 0; i < n; i++) {
		if (i > 0) runAcc += Math.hypot(outer[i][0] - outer[i - 1][0], outer[i][1] - outer[i - 1][1]);
		pos.push(outer[i][0], outer[i][1], z0, outer[i][0], outer[i][1], z1);
		uv.push(0, -runAcc, zSpan, -runAcc);
	}
	for (let i = 0; i < n - 1; i++) {
		const a = i * 2, b = i * 2 + 1, c = i * 2 + 3, d = i * 2 + 2;
		if (side > 0) idx.push(a, b, c, a, c, d);
		else idx.push(a, c, b, a, d, c);
	}
	const gTop = new THREE.BufferGeometry();
	gTop.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
	gTop.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
	gTop.setIndex(idx);
	gTop.computeVertexNormals();
	kit.add(new THREE.Mesh(gTop, tileMat), {
		kind: "ziegel",
		roof: true,
		...opts.data,
		roofLayerRole: "covering-outer-face",
		roofCoverStyle: opts.coverStyle ?? null,
		roofGeometryRepresentation: "paired-open-surfaces",
		roofEnvelopeSeparationM: surfaceSeparationM,
		roofOuterSurfaceReliefM: outerSurfaceReliefM
	});
	const pos2 = [], idx2 = [], uv2 = [];
	runAcc = 0;
	for (let i = 0; i < n; i++) {
		if (i > 0) runAcc += Math.hypot(lower[i][0] - lower[i - 1][0], lower[i][1] - lower[i - 1][1]);
		const y = lattedCover && opts.deferredTurretOpening ? coveringSupportHeight(lower, i) : lower[i][1];
		pos2.push(lower[i][0], y, z0, lower[i][0], y, z1);
		uv2.push(0, -runAcc, zSpan, -runAcc);
	}
	for (let i = 0; i < n - 1; i++) {
		const a = i * 2, b = i * 2 + 1, c = i * 2 + 3, d = i * 2 + 2;
		if (side > 0) idx2.push(a, c, b, a, d, c);
		else idx2.push(a, b, c, a, c, d);
	}
	const gBot = new THREE.BufferGeometry();
	gBot.setAttribute("position", new THREE.Float32BufferAttribute(pos2, 3));
	gBot.setAttribute("uv", new THREE.Float32BufferAttribute(uv2, 2));
	gBot.setIndex(idx2);
	gBot.computeVertexNormals();
	const latt = opts.lattung ?? 0;
	const untenMat = latt > 0 ? tileMat : mats.planks;
	kit.add(new THREE.Mesh(gBot, untenMat), {
		kind: "schalung",
		label: latt > 0 ? "Deckung (Unterseite)" : "Dachschalung",
		roof: true,
		noPick: true,
		...opts.data,
		roofLayerRole: latt > 0 ? "covering-inner-face" : "wood-sheathing-face",
		roofCoverStyle: opts.coverStyle ?? null,
		roofGeometryRepresentation: "paired-open-surfaces",
		roofEnvelopeSeparationM: surfaceSeparationM
	});
	if (!opts.skipFascia && opts.macroRoofEndProfile) macroRoofFascia(kit, opts.macroRoofEndProfile, z0, z1, mats.timberDark);
	else if (!opts.skipFascia) {
		const last = outer[n - 1], lastL = lower[n - 1], edgeDepth = Math.hypot(last[0] - lastL[0], last[1] - lastL[1]);
		kit.beam([
			last[0],
			(last[1] + lastL[1]) / 2,
			z0
		], [
			last[0],
			(last[1] + lastL[1]) / 2,
			z1
		], edgeDepth * 1.05, edgeDepth * 1.02, mats.timberDark, {
			kind: "ortgang",
			label: "Traufbrett",
			roof: true,
			noPick: true
		});
	}
	const battenZ0 = opts.macroRoofEndProfile ? z0 : Math.max(z0 + .02, opts.gableEndFaces?.back ?? -Infinity);
	const battenZ1 = opts.macroRoofEndProfile ? z1 : Math.min(z1 - .02, opts.gableEndFaces?.front ?? Infinity);
	if (latt > 0 && zSpan > .3 && battenZ1 > battenZ0) {
		const lattLinie = offsetPolyline(profile, -surfaceSeparationM - .015, side);
		const eaveCourseOffsetM = .04, ridgeCourseOffsetM = .06;
		const battenHalfWidthM = .025, supportClearanceM = 1e-6;
		if (battenZ1 - battenZ0 < .04) throw new Error("Roof batten span is below the minimum 40 mm stock length");
		const courseSegments = [];
		let total = 0;
		for (let i = 1; i < lattLinie.length; i++) {
			const dx = lattLinie[i][0] - lattLinie[i - 1][0], dy = lattLinie[i][1] - lattLinie[i - 1][1];
			const length = Math.hypot(dx, dy);
			if (length <= 1e-9) continue;
			const tx = dx / length, ty = dy / length;
			const normal = new THREE.Vector3(-ty, tx, 0).normalize();
			if (normal.y < 0) normal.negate();
			courseSegments.push({
				index: i - 1,
				p0: lattLinie[i - 1],
				p1: lattLinie[i],
				length,
				arcStart: total,
				normal,
				tangent: new THREE.Vector3(normal.y, -normal.x, 0),
				courseDirection: new THREE.Vector3(-tx, -ty, 0)
			});
			total += length;
		}
		const sampleCourse = (sArc) => {
			const profileArc = total - sArc;
			const segment = courseSegments.find((part, index) => profileArc <= part.arcStart + part.length + 1e-9 && (profileArc >= part.arcStart - 1e-9 || index === 0)) ?? courseSegments.at(-1);
			if (!segment) throw new Error("Cannot place a roof course on an empty profile");
			const f = THREE.MathUtils.clamp((profileArc - segment.arcStart) / segment.length, 0, 1);
			return {
				px: segment.p0[0] + (segment.p1[0] - segment.p0[0]) * f,
				py: segment.p0[1] + (segment.p1[1] - segment.p0[1]) * f,
				battenUp: segment.normal.clone(),
				segment
			};
		};
		const rowsAtCourses = (courseDistances, supportZ0 = z0, supportZ1 = z1) => courseDistances.map((sArc, courseIndex) => {
			const sample = sampleCourse(sArc);
			const battenSupport = !opts.macroRoofEndProfile && opts.supportRafters && profile.length >= 2 ? actualRafterSupportPlane(opts.supportRafters, sample.battenUp, supportZ0, supportZ1) : null;
			const battenUp = battenSupport ? battenSupport.normal.clone() : sample.battenUp;
			return {
				...sample,
				sArc,
				courseIndex,
				battenUp,
				battenSupport
			};
		});
		const nominalCourseDistances = [];
		for (let sArc = eaveCourseOffsetM; sArc < total - ridgeCourseOffsetM; sArc += latt) nominalCourseDistances.push(sArc);
		let courseDistances = nominalCourseDistances;
		let battenRows = rowsAtCourses(courseDistances);
		const rowFitsMeasuredSupport = (row) => {
			if (!row.battenSupport) return true;
			const { tangent, supportLow, supportHigh } = row.battenSupport;
			const centerStation = row.px * tangent.x + row.py * tangent.y;
			return centerStation - battenHalfWidthM >= supportLow + supportClearanceM - 1e-9 && centerStation + battenHalfWidthM <= supportHigh - supportClearanceM + 1e-9;
		};
		const nominalSupportFit = battenRows.every(rowFitsMeasuredSupport);
		const nominalStart = nominalCourseDistances[0] ?? eaveCourseOffsetM;
		let eaveObstructionShiftM = 0;
		for (const row of battenRows) {
			const obstacleClearanceM = measuredEaveObstacleShift(kit, row, battenZ0, battenZ1, battenHalfWidthM, ROOF_LATH_HEIGHT_M / 2);
			eaveObstructionShiftM = Math.max(eaveObstructionShiftM, obstacleClearanceM - (row.sArc - nominalStart));
		}
		eaveObstructionShiftM = Math.max(0, eaveObstructionShiftM);
		const nominalCoursesFit = nominalSupportFit && eaveObstructionShiftM <= 1e-9;
		let coursePlan = {
			startM: nominalCourseDistances[0] ?? eaveCourseOffsetM,
			spacingM: latt,
			count: nominalCourseDistances.length,
			adjusted: false,
			adjustmentReason: null,
			supportWindowM: null
		};
		if (opts.macroRoofEndProfile && eaveObstructionShiftM > 1e-9) {
			const start = nominalStart + eaveObstructionShiftM, end = total - ridgeCourseOffsetM;
			if (!(end > start)) throw Error("The shared roof profile has no finite course interval beyond its actual eave timber");
			const intervals = Math.max(1, Math.ceil((end - start) / latt)), spacing = (end - start) / intervals;
			courseDistances = Array.from({ length: intervals + 1 }, (_, i) => start + i * spacing);
			battenRows = rowsAtCourses(courseDistances);
			if (battenRows.some((row) => measuredEaveObstacleShift(kit, row, battenZ0, battenZ1, battenHalfWidthM, ROOF_LATH_HEIGHT_M / 2) > 1e-9)) throw Error("The shared roof-profile course grid still intersects actual eave timber");
			coursePlan = {
				startM: start,
				spacingM: spacing,
				count: courseDistances.length,
				adjusted: true,
				adjustmentReason: "shared-rafter-kicker-profile-and-actual-eave-timber",
				supportWindowM: [start, end]
			};
		}
		if (!opts.macroRoofEndProfile && !nominalCoursesFit && nominalCourseDistances.length >= 2) {
			const supportGroups = /* @__PURE__ */ new Map();
			for (const row of battenRows) {
				if (!row.battenSupport) continue;
				const normal = row.battenSupport.normal;
				const key = [normal.x, normal.y].map((value) => Math.round(value * 1e6)).join(":");
				const group = supportGroups.get(key) ?? {
					support: row.battenSupport,
					rows: []
				};
				group.rows.push(row);
				supportGroups.set(key, group);
			}
			const supportArcIntervals = [];
			for (const group of supportGroups.values()) {
				const { support } = group;
				const allowedLow = support.supportLow + battenHalfWidthM + supportClearanceM;
				const allowedHigh = support.supportHigh - battenHalfWidthM - supportClearanceM;
				if (allowedHigh < allowedLow) continue;
				const usedSegmentIndices = new Set(group.rows.map((row) => row.segment.index));
				for (const segment of courseSegments) {
					if (!usedSegmentIndices.has(segment.index)) continue;
					const startStation = segment.p0[0] * support.tangent.x + segment.p0[1] * support.tangent.y;
					const stationDelta = segment.p1[0] * support.tangent.x + segment.p1[1] * support.tangent.y - startStation;
					let fractionLow = 0, fractionHigh = 1;
					if (Math.abs(stationDelta) <= 1e-12) {
						if (startStation < allowedLow || startStation > allowedHigh) continue;
					} else {
						const a = (allowedLow - startStation) / stationDelta, b = (allowedHigh - startStation) / stationDelta;
						fractionLow = Math.max(0, Math.min(a, b));
						fractionHigh = Math.min(1, Math.max(a, b));
						if (fractionHigh < fractionLow - 1e-10) continue;
					}
					const arcA = total - (segment.arcStart + fractionLow * segment.length);
					const arcB = total - (segment.arcStart + fractionHigh * segment.length);
					supportArcIntervals.push([Math.min(arcA, arcB), Math.max(arcA, arcB)]);
				}
			}
			const coverStart = eaveCourseOffsetM, coverEnd = total - ridgeCourseOffsetM - 1e-9;
			const clippedIntervals = supportArcIntervals.map(([a, b]) => [Math.max(a, coverStart), Math.min(b, coverEnd)]).filter(([a, b]) => b >= a - 1e-9).sort((a, b) => a[0] - b[0]);
			const mergedIntervals = [];
			for (const interval of clippedIntervals) {
				const previous = mergedIntervals.at(-1);
				if (!previous || interval[0] > previous[1] + 1e-5) mergedIntervals.push([...interval]);
				else previous[1] = Math.max(previous[1], interval[1]);
			}
			const phaseReference = nominalCourseDistances[0] ?? coverStart;
			if (mergedIntervals.length === 2 && supportGroups.size === 2 && coverEnd - mergedIntervals[0][1] > latt + 1e-8) {
				const [[eaveLow, lowerHigh], [upperLow, ridgeHigh]] = mergedIntervals;
				const lowerEnd = lowerHigh - supportClearanceM, upperStart = upperLow + supportClearanceM;
				const [lo, hi] = rowsAtCourses([lowerEnd, upperStart], battenZ0, battenZ1);
				if (!lo.battenSupport || !hi.battenSupport) throw Error("Missing measured rafters at the roof break");
				const slopes = [lo, hi].map((row) => {
					const { normal, tangent, plane } = row.battenSupport, direction = tangent.clone();
					if (direction.dot(row.segment.courseDirection) < 0) direction.negate();
					return {
						normal,
						direction,
						height: plane + ROOF_LATH_HEIGHT_M / 2 + 1e-6,
						station: row.px * direction.x + row.py * direction.y,
						rate: direction.dot(row.segment.courseDirection)
					};
				});
				const [a, b] = slopes, det = a.normal.x * b.normal.y - a.normal.y * b.normal.x;
				if (Math.abs(det) < 1e-8) throw Error("Measured roof-break faces have no finite intersection");
				const fold = new THREE.Vector3((a.height * b.normal.y - a.normal.y * b.height) / det, (a.normal.x * b.height - a.height * b.normal.x) / det, 0);
				const lowerRun = fold.dot(a.direction) - a.station, upperRun = b.station - fold.dot(b.direction);
				const setback = Math.hypot(battenHalfWidthM, ROOF_LATH_HEIGHT_M / 2) / Math.sqrt((1 + a.direction.dot(b.direction)) / 2) + supportClearanceM;
				const retreat = Math.max(0, setback - lowerRun), advance = Math.max(0, setback - upperRun);
				const lowerLast = lowerEnd - retreat / a.rate, upperFirst = upperStart + advance / b.rate;
				const first = Math.max(eaveLow, nominalStart + eaveObstructionShiftM);
				const measuredFoldRun = lowerRun + retreat + upperRun + advance;
				if (!(lowerLast > first && ridgeHigh > upperFirst && measuredFoldRun <= latt + 1e-9 && upperFirst - lowerLast <= latt + 1e-9 && first - coverStart <= latt + 1e-9 && coverEnd - ridgeHigh <= latt + 1e-9)) throw Error("Measured roof-course support cannot cover both slopes and their break at the tile gauge");
				battenRows = [[first, lowerLast], [upperFirst, ridgeHigh]].flatMap(([start, end], slopeIndex) => {
					const intervals = Math.ceil((end - start) / latt), spacing = (end - start) / intervals;
					const plan = {
						startM: start,
						spacingM: spacing,
						count: intervals + 1,
						adjusted: true,
						adjustmentReason: "measured-roof-break",
						supportWindowM: [start, end]
					};
					return rowsAtCourses(Array.from({ length: intervals + 1 }, (_, i) => start + i * spacing), battenZ0, battenZ1).map((row) => ({
						...row,
						plan,
						slopeIndex
					}));
				});
				if (battenRows.some((row) => !row.battenSupport || row.battenSupport.normal.dot(slopes[row.slopeIndex].normal) < .999999 || !rowFitsMeasuredSupport(row) || measuredEaveObstacleShift(kit, row, battenZ0, battenZ1, battenHalfWidthM, ROOF_LATH_HEIGHT_M / 2) > 1e-9)) throw Error("A roof-break course misses its measured rafter seat or intersects the eave timber");
			} else {
				const supportWindow = mergedIntervals.find(([a, b]) => a <= phaseReference + 1e-8 && b > phaseReference) ?? mergedIntervals.find(([a, b]) => b > a);
				if (!supportWindow) throw new Error("No continuous measured rafter-support interval intersects the roof-cover course range");
				const courseStart = Math.max(coverStart, supportWindow[0], phaseReference + eaveObstructionShiftM);
				const courseEnd = Math.min(coverEnd, supportWindow[1]);
				const startGap = courseStart - coverStart, endGap = coverEnd - courseEnd;
				if (startGap > latt + 1e-8 || endGap > latt + 1e-8 || courseEnd <= courseStart) throw new Error(`Measured rafter support leaves an uncovered roof-course edge: ${JSON.stringify({
					startGap,
					endGap,
					maxSpacingM: latt,
					courseStart,
					courseEnd
				})}`);
				const requiredIntervals = Math.max(1, Math.ceil((courseEnd - courseStart) / latt - 1e-12));
				const fixedIntervals = Math.max(1, nominalCourseDistances.length - 1);
				const courseIntervals = Math.max(fixedIntervals, requiredIntervals);
				const courseSpacing = (courseEnd - courseStart) / courseIntervals;
				courseDistances = Array.from({ length: courseIntervals + 1 }, (_, index) => courseStart + index * courseSpacing);
				battenRows = rowsAtCourses(courseDistances);
				if (!battenRows.every(rowFitsMeasuredSupport)) {
					const unsupported = battenRows.filter((row) => !rowFitsMeasuredSupport(row)).map((row) => ({
						sArc: row.sArc,
						courseIndex: row.courseIndex,
						supportLow: row.battenSupport?.supportLow,
						supportHigh: row.battenSupport?.supportHigh
					}));
					throw new Error(`Derived uniform roof-course grid still exceeds the measured rafter support: ${JSON.stringify(unsupported.slice(0, 8))}`);
				}
				const remainingEaveObstructions = battenRows.map((row) => ({
					courseIndex: row.courseIndex,
					sArc: row.sArc,
					shiftRequiredM: measuredEaveObstacleShift(kit, row, battenZ0, battenZ1, battenHalfWidthM, ROOF_LATH_HEIGHT_M / 2)
				})).filter((row) => row.shiftRequiredM > 1e-9);
				if (remainingEaveObstructions.length) throw new Error(`Derived uniform roof-course grid still intersects measured eave timber: ${JSON.stringify(remainingEaveObstructions.slice(0, 8))}`);
				coursePlan = {
					startM: courseStart,
					spacingM: courseSpacing,
					count: courseDistances.length,
					adjusted: courseStart !== nominalStart || courseDistances.length !== nominalCourseDistances.length || Math.abs(courseSpacing - latt) > 1e-9,
					adjustmentReason: eaveObstructionShiftM > 1e-9 ? "actual-eave-timber-and-rafter-support-window" : "actual-rafter-support-window",
					supportWindowM: [courseStart, courseEnd]
				};
			}
		}
		const coursePlanId = [
			side,
			z0,
			z1,
			profile.length,
			profile[0]?.[0],
			profile[0]?.[1],
			profile.at(-1)?.[0],
			profile.at(-1)?.[1]
		].map((value) => Number.isFinite(value) ? value.toFixed(6) : String(value)).join(":");
		for (const row of battenRows) {
			const plan = row.plan ?? coursePlan;
			if (row.battenSupport) {
				const { normal, plane } = row.battenSupport;
				const centerProjection = row.px * normal.x + row.py * normal.y;
				const normalShift = plane + .015 + 1e-6 - centerProjection;
				row.px += normal.x * normalShift;
				row.py += normal.y * normalShift;
			}
			kit.beam([
				row.px,
				row.py,
				battenZ0
			], [
				row.px,
				row.py,
				battenZ1
			], .05, ROOF_LATH_HEIGHT_M, mats.timber, {
				kind: "dachlatte",
				label: "Dachlatte",
				roof: true,
				noPick: true,
				noShadow: true,
				roofCourseShiftM: 0,
				roofCoursePlanId: row.plan ? coursePlanId + ":" + row.slopeIndex : coursePlanId,
				roofCourseIndex: row.courseIndex,
				roofCourseCount: plan.count,
				roofCourseSpacingM: plan.spacingM,
				roofCourseMaxSpacingM: latt,
				roofCourseStartFromEaveM: plan.startM,
				roofCourseDistanceFromEaveM: row.sArc,
				roofCourseTotalLengthM: total,
				roofCourseAdjusted: plan.adjusted,
				roofCourseAdjustmentReason: plan.adjustmentReason,
				roofCourseSupportWindowM: plan.supportWindowM,
				...opts.macroRoofEndProfile ? { roofCourseAuthority: "shared-rafter-kicker-source-profile-v1" } : {},
				roofCourseTangent: row.segment.tangent.toArray(),
				...opts.data
			}, row.battenUp.toArray());
		}
	}
	if (!opts.skipFascia && !opts.macroRoofEndProfile) {
		const L = n - 1;
		const fp = [
			profile[L][0],
			profile[L][1],
			z0,
			lower[L][0],
			lower[L][1],
			z0,
			profile[L][0],
			profile[L][1],
			z1,
			lower[L][0],
			lower[L][1],
			z1
		];
		const gF = new THREE.BufferGeometry();
		gF.setAttribute("position", new THREE.Float32BufferAttribute(fp, 3));
		gF.setAttribute("uv", new THREE.Float32BufferAttribute([
			0,
			0,
			0,
			1,
			zSpan,
			0,
			zSpan,
			1
		], 2));
		gF.setIndex([
			0,
			1,
			3,
			0,
			3,
			2
		]);
		gF.computeVertexNormals();
		kit.add(new THREE.Mesh(gF, doubleSidedSurfaceMaterial(mats.timberDark)), {
			kind: "traufbohle",
			label: "Traufkante",
			roof: true,
			noPick: true,
			noShadow: true,
			roofGeometryRepresentation: "open-surface",
			roofSurfaceRole: "eave-fascia",
			...opts.data
		});
	}
	const edgeMat = mats.timberDark;
	for (const zz of opts.skipEnds ? [] : [z0, z1]) {
		const gE = new THREE.BufferGeometry();
		const ep = [], ei = [];
		for (let i = 0; i < n; i++) ep.push(profile[i][0], profile[i][1], zz, lower[i][0], lower[i][1], zz);
		for (let i = 0; i < n - 1; i++) {
			const a = i * 2, b = i * 2 + 1, c = i * 2 + 3, d = i * 2 + 2;
			if (zz === z1 === side > 0) ei.push(a, b, c, a, c, d);
			else ei.push(a, c, b, a, d, c);
		}
		gE.setAttribute("position", new THREE.Float32BufferAttribute(ep, 3));
		gE.setIndex(ei);
		gE.computeVertexNormals();
		const euv = [];
		for (let i = 0; i < n; i++) euv.push(i / (n - 1), 0, i / (n - 1), 1);
		gE.setAttribute("uv", new THREE.Float32BufferAttribute(euv, 2));
		kit.add(new THREE.Mesh(gE, edgeMat), {
			kind: "ortgang",
			roof: true,
			noPick: true,
			roofGeometryRepresentation: "open-surface",
			roofSurfaceRole: "gable-end-face"
		});
	}
	return lower;
}
function mansardWindboards(kit, material, profile, ridgeX, side, z0, z1) {
	const upper = profile.map((p) => p.slice());
	function trim(points) {
		const [[x, y], [u, v]] = points;
		points[0] = [ridgeX, y + (ridgeX - x) * (v - y) / (u - x)];
	}
	trim(upper);
	const lower = offsetPolyline(upper, -Math.min(.19, ...upper.slice(1).map(([x, y], i) => .68 * Math.hypot(x - upper[i][0], y - upper[i][1]))), side);
	trim(lower);
	for (const end of [z0, z1]) {
		const z = end + Math.sign(end) * .03;
		for (let i = 0; i < upper.length - 1; i++) {
			const board = createSynchronousRoofProfileStock({
				outline: [
					upper[i],
					upper[i + 1],
					lower[i + 1],
					lower[i]
				],
				z0: z - .03,
				z1: z + .03,
				material,
				axis: [[...upper[i], z], [...upper[i + 1], z]],
				data: {
					kind: "ortgang",
					label: "Windbrett",
					roof: true,
					noPick: true,
					roofEndRole: "mansard-windboard",
					roofSegment: i
				}
			});
			kit.add(board, board.userData);
		}
	}
}
function buildRoofPlane(kit, mat, topP, footP, z0, z1, side, kick, o, mids = [], skipEnds = false, innerValley = false) {
	const [topX, topY] = topP;
	const [footX, footY] = footP;
	const lastUp = mids.length ? mids[mids.length - 1] : topP;
	const dx = footX - lastUp[0], dy = footY - lastUp[1];
	const runLen = Math.hypot(dx, dy) || 1;
	const ux = dx / runLen, uy = dy / runLen;
	const lift = .07;
	let nx = side < 0 ? -dy / runLen : dy / runLen;
	let ny = side < 0 ? dx / runLen : -dx / runLen;
	if (ny < 0) {
		nx = -nx;
		ny = -ny;
	}
	const upTo = mids.length ? mids[0] : footP;
	const oX = topX - upTo[0], oY = topY - upTo[1];
	const oL = Math.hypot(oX, oY) || 1;
	const raw = [[topX + oX / oL * .09, topY + oY / oL * .09]];
	for (const m of mids) raw.push([m[0], m[1]]);
	if (o.macroRoofEndProfile) {} else if (kick > .02 && runLen > kick * 2) {
		const kx = footX - ux * kick, ky = footY - uy * kick;
		const flatLen = kick + .26;
		const fux = ux, fuy = uy * .45;
		const fLen = Math.hypot(fux, fuy) || 1;
		const tx = kx + fux / fLen * flatLen, ty = ky + fuy / fLen * flatLen;
		raw.push([kx, ky], [tx, ty]);
		const fx = fux / fLen, fy = fuy / fLen;
		let fnx = side < 0 ? -fy : fy, fny = side < 0 ? fx : -fx;
		if (fny < 0) {
			fnx = -fnx;
			fny = -fny;
		}
		const dOff = .22;
		const za = z0 + .04, zb = z1 - .04;
		const nA = Math.max(2, Math.round((zb - za) / .85));
		for (let i = 0; i <= nA; i++) {
			const z = za + (zb - za) * i / nA;
			kit.beam([
				kx - fnx * dOff,
				ky - fny * dOff,
				z
			], [
				tx - fx * .24 - fnx * dOff,
				ty - fy * .24 - fny * dOff,
				z
			], .07, .06, o.mats.timber, {
				kind: "aufschiebling",
				noPick: i > 0,
				roof: true
			}, [
				0,
				0,
				1
			]);
		}
	} else {
		const ext = innerValley ? INNER_EAVE_EXTENSION_M : OUTER_EAVE_EXTENSION_M;
		const tx = footX + ux * ext, ty = footY + uy * ext;
		raw.push([tx, ty]);
	}
	const profile = o.macroRoofEndProfile ? o.macroRoofEndProfile.outerProfile.map((p) => p.slice()) : offsetPolyline(raw, lift, side);
	if (mids.length && !skipEnds && !o.macroRoofEndProfile) mansardWindboards(kit, o.mats.timberDark, profile, topX, side, z0, z1);
	const sourceHoles = (o.roofHoles || []).filter((h) => h.side === side && h.z1 > z0 + .02 && h.z0 < z1 - .02).sort((x, y) => x.z0 - y.z0), holes = o.macroRoofEndProfile ? sourceHoles.filter((h) => h.turm !== true) : sourceHoles, deferredTurretOpening = !!o.macroRoofEndProfile && sourceHoles.some((h) => h.turm === true);
	const captureTurretEnvelope = typeof o.onTurretRoofEnvelopeRecipe === "function" && sourceHoles.some((h) => h.turm === true), sourceChildStart = captureTurretEnvelope ? kit.group.children.length : 0;
	const captureEnvelopeRecipe = () => {
		if (!captureTurretEnvelope) return;
		const originalSurfaceMeshes = kit.group.children.slice(sourceChildStart).filter((mesh) => mesh.isMesh && mesh.userData?.roofGeometryRepresentation === "paired-open-surfaces");
		if (!originalSurfaceMeshes.length) throw Error("Turret roof source capture lost its complete original envelope roster");
		const skin = originalSurfaceMeshes.find((mesh) => mesh.userData.roofLayerRole === "covering-outer-face");
		let coverProfile;
		if (deferredTurretOpening && !holes.length && skin?.userData.roofOuterSurfaceReliefM) {
			const p = skin.geometry.attributes.position;
			if (p.count !== profile.length * 2) throw Error("The roof covering lost a profile station");
			coverProfile = profile.map((_, i) => {
				const j = i * 2;
				if (p.getX(j) !== p.getX(j + 1) || p.getY(j) !== p.getY(j + 1)) throw Error("Unequal cover profile at the two roof edges");
				return [p.getX(j), p.getY(j)];
			});
		}
		o.onTurretRoofEnvelopeRecipe({
			schema: "uncut-turret-roof-envelope-source-recipe-v1",
			...coverProfile ? { coverProfile } : {},
			profile: profile.map((point) => [...point]),
			z0,
			z1,
			side,
			coverStyle: o.coverStyle ?? null,
			lattung: o.lattung ?? 0,
			surfaceSeparationM: o.lattung > 0 && o.coverStyle === "biber" ? ROOF_BIBER_SURFACE_SEPARATION_M : ROOF_DEFAULT_ENVELOPE_SEPARATION_M,
			originalHoles: sourceHoles.map((h) => ({ ...h })),
			preservedHoles: sourceHoles.filter((h) => h.turm !== true).map((h) => ({ ...h })),
			deferredTurretHoles: sourceHoles.filter((h) => h.turm === true).map((h) => ({ ...h })),
			originalSurfaceMeshes,
			sourceParent: kit.group,
			materialOuter: mat,
			materialInner: o.lattung > 0 ? mat : o.mats.planks,
			modelAssumption: "The existing authored roof profile and paired display faces, before the legacy circular turret strips; keep Dormer openings and defer the turret opening to its measured common envelope.",
			applied: false,
			weatherClosureApproved: false,
			wholeAssemblyApproved: false
		});
	};
	const full = (za, zb, opts) => {
		if (zb - za < .03) return;
		roofSlabFromProfile(kit, o.mats, mat, profile, za, zb, side, {
			...opts,
			lattung: o.lattung,
			coverStyle: o.coverStyle,
			supportRafters: o.supportRafters,
			gableEndFaces: o.gableEndFaces,
			macroRoofEndProfile: o.macroRoofEndProfile,
			deferredTurretOpening
		});
	};
	if (!holes.length) {
		full(z0, z1, {
			skipEnds,
			skipFascia: innerValley
		});
		captureEnvelopeRecipe();
		return;
	}
	let zc = z0;
	for (const h of holes) {
		const ha = Math.max(z0, h.z0), hb = Math.min(z1, h.z1);
		if (ha > zc + .03) full(zc, ha, {
			skipEnds: true,
			skipFascia: true
		});
		const unten = cutProfile(profile, h.s1, 1e6);
		const oben = cutProfile(profile, 0, h.s0);
		for (const pr of [unten, oben]) if (pr) roofSlabFromProfile(kit, o.mats, mat, pr, ha, hb, side, {
			skipEnds: true,
			skipFascia: true,
			lattung: o.lattung,
			...o.macroRoofEndProfile ? { coverStyle: o.coverStyle } : {},
			supportRafters: o.supportRafters,
			gableEndFaces: o.gableEndFaces,
			macroRoofEndProfile: o.macroRoofEndProfile,
			deferredTurretOpening
		});
		zc = hb;
	}
	if (zc < z1 - .03) full(zc, z1, {
		skipEnds: true,
		skipFascia: true
	});
	full(z0, Math.min(z0 + .04, z1), {
		skipEnds,
		skipFascia: innerValley
	});
	full(Math.max(z1 - .04, z0), z1, {
		skipEnds,
		skipFascia: innerValley
	});
	captureEnvelopeRecipe();
}
function buildGableWall(o) {
	const before = o.kit.group.children.length, result = buildGableWallSource(o);
	if (!o.macroRoofEnds) return result;
	const frame = {
		schema: "actual-main-wall-source-membership-v1",
		family: "gable",
		id: [
			"gable",
			o.floorIdx,
			o.outward,
			o.xLeft,
			o.z,
			o.bw
		].join(":"),
		floorIdx: o.floorIdx,
		axis: "x",
		planeM: o.z,
		originWorldM: [
			o.xLeft,
			o.yBase,
			o.z
		],
		tangentWorld: [
			o.outward,
			0,
			0
		],
		upWorld: [
			0,
			1,
			0
		],
		normalWorld: [
			0,
			0,
			o.outward
		],
		segmentM: [o.xLeft, o.xLeft + o.bw],
		lowerY: o.yBase,
		upperY: o.yBase + o.outline.peak,
		outlineWorldXY: o.outline.pts.map(([x, y]) => [o.xLeft + x, o.yBase + y]),
		openingRectWorldXY: result.mainWallSourceOpeningRect ?? null,
		openingPlacement: result.mainWallSourceOpeningPlacement ?? null,
		headReceiverSourceUuids: (result.mainWallHeadReceiverSources ?? []).map((mesh) => mesh.uuid),
		style: o.gable.style,
		masonry: o.outline.kind === "schau",
		sourcePlacementPlan: result.mainWallSourcePlacementPlan ?? null,
		sourceMembershipOnly: true,
		joineryApproved: false
	};
	for (const root of o.kit.group.children.slice(before)) root.traverse((mesh) => {
		if (mesh.isMesh && mesh.userData.gableWall === true && !mesh.userData.mainWallSourceFrame) mesh.userData.mainWallSourceFrame = { ...frame };
	});
	return result;
}
function clipGableProfileFace(poly, axis, datum, sign) {
	const result = [];
	for (let i = 0; i < poly.length; i++) {
		const a = poly[i], b = poly[(i + 1) % poly.length], da = sign * (a[axis] - datum), db = sign * (b[axis] - datum);
		if (da >= 0) result.push(a.slice());
		if (da >= 0 !== db >= 0) {
			const q = (datum - a[axis]) / (b[axis] - a[axis]), point = [a[0] + q * (b[0] - a[0]), a[1] + q * (b[1] - a[1])];
			point[axis] = datum;
			result.push(point);
		}
	}
	return result;
}
function crossGablePostAtRakes({ a, b, z, faceWidth, depth, material, data, rakes }) {
	const low = Math.min(a[1], b[1]), high = Math.max(a[1], b[1]), cx = a[0], half = faceWidth / 2;
	const rect = [
		[cx - half, low],
		[cx + half, low],
		[cx + half, high],
		[cx - half, high]
	];
	let stock = rect;
	const soffits = [];
	for (const rake of rakes) {
		rake.updateWorldMatrix(true, false);
		const p = rake.geometry.attributes.position, index = rake.geometry.index, face = [];
		for (let i = 0; i < (index?.count ?? p.count); i += 3) {
			const triangle = [
				0,
				1,
				2
			].map((k) => new THREE.Vector3().fromBufferAttribute(p, index ? index.getX(i + k) : i + k).applyMatrix4(rake.matrixWorld));
			const n = new THREE.Triangle(...triangle).getNormal(new THREE.Vector3());
			if (n.y < 0 && Math.abs(n.x) > .01 && Math.abs(n.z) < 1e-8) face.push(...triangle);
		}
		if (!face.length) throw Error("The cross-gable post needs both actual inclined rake soffits");
		face.sort((p, q) => p.x - q.x);
		const from = face[0], to = face.at(-1), slope = (to.y - from.y) / (to.x - from.x);
		if (!Number.isFinite(slope) || face.some((p) => Math.abs(from.y + (p.x - from.x) * slope - p.y) > 2e-6)) throw Error("The cross-gable head needs one actual inclined soffit plane on each side");
		const distance = (p) => from.y + (p[0] - from.x) * slope - p[1], out = [];
		for (let i = 0; i < stock.length; i++) {
			const a = stock[i], b = stock[(i + 1) % stock.length], da = distance(a), db = distance(b);
			if (da >= 0) out.push(a);
			if (da * db < 0) {
				const q = da / (da - db);
				out.push([a[0] + q * (b[0] - a[0]), a[1] + q * (b[1] - a[1])]);
			}
		}
		stock = out;
		soffits.push({
			sourceUuid: rake.uuid,
			edgeWorldXY: [[from.x, from.y], [to.x, to.y]]
		});
	}
	if (!stock.some((p) => p[1] !== low && p[1] !== high)) return null;
	const flat = stock.filter((p) => p[1] === high).map((p) => p[0]), headSpan = flat.length ? Math.max(...flat) - Math.min(...flat) : 0;
	if (headSpan < .04) throw Error("The cross-gable post cannot retain its 40 mm ridge head after the actual rake cuts");
	const span = high - low, sx = half / Math.fround(half), sy = span / Math.fround(span), sz = depth / 2 / Math.fround(depth / 2);
	const local = (p) => [(p[0] - cx) / sx, (p[1] - high) / sy];
	const part = createSynchronousRoofProfileStock({
		outline: stock.map(local),
		z0: -depth / 2 / sz,
		z1: depth / 2 / sz,
		material,
		axis: [[
			0,
			-span / sy,
			0
		], [
			0,
			0,
			0
		]],
		data: {
			...data,
			macroRoofEnds: true
		}
	});
	part.scale.set(sx, sy, sz);
	part.position.set(cx, high, z);
	part.userData.a = a.slice();
	part.userData.b = b.slice();
	part.userData.gablePostSourceEnds = {
		...data.gablePostSourceEnds,
		throughRakeSoffits: soffits,
		remainingRidgeHeadWidthM: headSpan,
		normalThroughCutM: depth,
		originalOutlineWorldXY: rect,
		retainedOutlineWorldXY: stock
	};
	const profile = part.userData.roofEndSourceProfile;
	part.userData.roofEndSourceProfile = {
		...profile,
		outline: stock.map((p) => p.slice()),
		z0: z - depth / 2,
		z1: z + depth / 2,
		volumeM3: profile.volumeM3 * sx * sy * sz
	};
	part.userData.roofEndUv.origin = [
		cx,
		low,
		z
	];
	return part;
}
function buildGableWallSource(o) {
	const { kit, mats, timber: t, xLeft, bw, yBase, z, outline, gable } = o;
	const space = makeWallSpace([
		xLeft,
		yBase,
		z
	], [
		1,
		0,
		0
	], [
		0,
		0,
		o.outward
	]);
	const shape = new THREE.Shape();
	const pts = outline.kind === "schau" ? outline.pts.map((p, i) => i < 2 ? [p[0], -.06] : p) : outline.pts;
	shape.moveTo(pts[0][0], pts[0][1]);
	for (let i = 1; i < pts.length; i++) shape.lineTo(pts[i][0], pts[i][1]);
	shape.closePath();
	const gStyle = gable.style;
	const gTiers = Math.max(1, parseInt(gable.tiers) || 1);
	const gBays = Math.max(1, Math.round(bw / o.baseCellW));
	const gBayW = bw / gBays;
	const gTierH = outline.peak / gTiers;
	const frameFaceWidthM = t * .97;
	const grid = [], portalAxes = [];
	if (gStyle === "fachwerk_classic") {
		for (let x = o.baseCellW * .6; x < bw; x += o.baseCellW * .6) grid.push({
			axisXM: x,
			widthM: t * .9
		});
		for (const placement of o.macroTurretPlacements ?? []) {
			const { sx, xC, zC, R, sectionContract } = placement;
			if (!sectionContract || Math.abs(o.z - zC) + t / 2 >= R * Math.sin(Math.PI / 8)) continue;
			const towardHouse = -sx, face = xC + towardHouse * (R * Math.cos(Math.PI / 8) + sectionContract.primaryPostM / 2);
			for (const row of grid) {
				const retainedWidth = towardHouse * (xLeft + row.axisXM - face) + row.widthM / 2;
				if (retainedWidth > 0 && retainedWidth < .04) row.axisXM = face + towardHouse * (row.widthM * 1.5 + sectionContract.jointSideFitM) - xLeft;
			}
		}
		if (o.dormerPortalWidth) {
			const mid = bw / 2, postHalf = t * .96 * .97 / 2;
			const jambs = [-1, 1].map((side) => {
				const axis = mid + side * o.dormerPortalWidth / 2;
				return {
					axis,
					nearest: grid.filter((row) => (row.axisXM - mid) * side > 0).sort((a, b) => Math.abs(a.axisXM - axis) - Math.abs(b.axisXM - axis))[0]
				};
			});
			const existingPair = jambs.every(({ axis, nearest }) => nearest && Math.abs(nearest.axisXM - axis) <= postHalf);
			for (const { axis, nearest } of jambs) if (nearest) {
				if (!existingPair) nearest.axisXM = axis;
				portalAxes.push(nearest.axisXM);
			}
		}
	}
	const reservePrimaryWindow = o.macroRoofEnds && [
		"fachwerk_classic",
		"kreuz",
		"y_kreuz"
	].includes(gStyle);
	let gWinParams = null, gWinRect = null, fittedDormerBay = false;
	if (o.windows && o.windows.dens > 0 && gStyle !== "leer" && !DECORATED_STYLES.includes(gStyle) && outline.kind !== "schau") {
		const midBay = Math.floor(gBays / 2);
		const cl = midBay * gBayW;
		if (pseudoRandom(cl * 3.1, 77) < Math.min(.95, o.windows.dens + .2)) {
			gWinParams = {
				cl,
				cw: gBayW,
				yBot: t,
				zoneH: Math.max(.6, Math.min(gTierH, outline.peak * .5) - t),
				timber: t,
				mats,
				win: {
					...o.windows,
					shutters: "keine"
				},
				wallId: "gable",
				floorIdx: o.floorIdx,
				bay: midBay,
				seed: cl * 5 + 13,
				gableWall: true
			};
			gWinRect = computeWindowRect(gWinParams);
			const originalRect = { ...gWinRect }, mid = bw / 2, fitM = reservePrimaryWindow ? 25e-5 : 0, clr = reservePrimaryWindow ? frameFaceWidthM / 2 + frameFaceWidthM / 2 + fitM : t * .85;
			if (gWinRect.wX < mid + clr && gWinRect.wX + gWinRect.wW > mid - clr) {
				const links = mid - clr - gWinRect.wW, rechts = mid + clr;
				const platzL = links > cl + t * .4;
				if (rechts + gWinRect.wW < cl + gBayW * 2) gWinRect.wX = rechts;
				else if (platzL) gWinRect.wX = links;
				else {
					gWinParams = null;
					gWinRect = null;
				}
			}
			if (gWinRect && gStyle === "fachwerk_classic" && o.fitWindowBay) {
				const { wX, wY, wW, wH } = gWinRect;
				if ([wX, wX + wW].every((x) => [wY, wY + wH].every((y) => pointInPoly(x, y, pts)))) fittedDormerBay = o.fitWindowBay(gWinRect, mid, grid, frameFaceWidthM, t * .96 * .97, outline.peak * .35);
			}
			if (gWinRect && portalAxes.length) {
				const jambClearance = (t * .96 * .97 + frameFaceWidthM) / 2 + 25e-5;
				const blocked = portalAxes.map((x) => [x - jambClearance, x + jambClearance]);
				const clear = (x, [left, right]) => x + gWinRect.wW <= left || x >= right;
				if (blocked.some((range) => !clear(gWinRect.wX, range))) {
					blocked.push([mid - clr, mid + clr]);
					const choices = blocked.flatMap(([left, right]) => [left - gWinRect.wW, right]).filter((x) => blocked.every((range) => clear(x, range)) && [x, x + gWinRect.wW].every((xx) => [gWinRect.wY, gWinRect.wY + gWinRect.wH].every((yy) => pointInPoly(xx, yy, pts))));
					choices.sort((a, b) => Math.abs(a - gWinRect.wX) - Math.abs(b - gWinRect.wX));
					if (choices.length) gWinRect.wX = choices[0];
					else {
						(kit.group.userData.constructionIssues ??= []).push("Giebelfenster: Neben den tatsächlichen Zwerchhauspfosten fehlt Platz für den vollständigen Rahmen.");
						gWinParams = null;
						gWinRect = null;
					}
				}
			}
			if (gWinParams) {
				const betweenPosts = !o.macroRoofEnds && !o.dormerFrontTruss && !o.fitWindowBay;
				const face = betweenPosts ? frameFaceWidthM : 0;
				const clear = {
					...gWinRect,
					wX: gWinRect.wX + face / 2,
					wY: gWinRect.wY + face / 2,
					wW: gWinRect.wW - face,
					wH: gWinRect.wH - face
				};
				if (betweenPosts && ["rundbogen", "spitzbogen"].includes(clear.style)) {
					const limit = 2 * (clear.wH - .085);
					if (clear.wW > limit) {
						const shrink = clear.wW - limit;
						clear.wX += shrink / 2;
						clear.wW -= shrink;
						gWinRect.wX += shrink / 2;
						gWinRect.wW -= shrink;
					}
				}
				if (clear.wW < .14 || clear.wH < .14) {
					gWinRect = null;
					gWinParams = null;
				} else {
					gWinParams.rect = clear;
					gWinParams.gableLining = betweenPosts;
				}
			}
			const corners = gWinRect ? [
				[gWinRect.wX, gWinRect.wY],
				[gWinRect.wX + gWinRect.wW, gWinRect.wY],
				[gWinRect.wX + gWinRect.wW, gWinRect.wY + gWinRect.wH],
				[gWinRect.wX, gWinRect.wY + gWinRect.wH]
			] : [];
			if (gWinRect && corners.every(([cx, cy]) => pointInPoly(cx, cy, pts))) {
				if (reservePrimaryWindow) space.mainWallSourceOpeningPlacement = {
					schema: "common-gable-window-primary-post-reservation-v1",
					primaryPostAxisXM: mid,
					primaryPostFaceWidthM: frameFaceWidthM,
					windowJambFaceWidthM: frameFaceWidthM,
					minimumClearanceM: fitM,
					originalRect,
					actualRect: { ...gWinRect },
					unchangedOpeningDimensions: true,
					separateClosedPostSources: true,
					originalStockExactParityClaim: false
				};
				const aperture = gWinParams.rect;
				const crown = curvedWindowProfile(aperture);
				const hp = crown ? new THREE.Path(crown.outline) : new THREE.Path();
				if (!crown) {
					const { wX, wY, wW, wH } = aperture;
					hp.moveTo(wX, wY);
					hp.lineTo(wX + wW, wY);
					hp.lineTo(wX + wW, wY + wH);
					hp.lineTo(wX, wY + wH);
				}
				hp.closePath();
				shape.holes.push(hp);
			} else {
				gWinParams = null;
				gWinRect = null;
			}
		}
	}
	const opening = gWinParams?.rect;
	space.mainWallSourceOpeningRect = opening ? {
		x0: xLeft + opening.wX,
		x1: xLeft + opening.wX + opening.wW,
		y0: yBase + opening.wY,
		y1: yBase + opening.wY + opening.wH
	} : null;
	const isSchauW = outline.kind === "schau";
	const wallTh = isSchauW ? Math.max(t * 2.6, .34) : t * .62;
	const geo = new THREE.ExtrudeGeometry(shape, {
		depth: wallTh,
		bevelEnabled: false,
		curveSegments: 12
	});
	geo.applyMatrix4(new THREE.Matrix4().makeTranslation(0, 0, isSchauW ? -wallTh + t * .31 : -t * .31));
	const wallMatrix = space.matrixAt(0);
	geo.applyMatrix4(wallMatrix);
	if (wallMatrix.determinant() < 0) flipTriangleWinding(geo);
	kit.add(new THREE.Mesh(geo, gable.bgMat), {
		kind: "gefach",
		label: "Giebelfläche",
		masonry: outline.kind === "schau",
		gableWall: true,
		floorIdx: o.floorIdx
	});
	if (outline.kind === "schau" && !outline.curved) {
		const { steps, sW, sH } = outline;
		const zMitte = t * .31 - wallTh / 2;
		for (let k = 0; k < steps; k++) {
			const yS = (k + 1) * sH + .035;
			for (const xc of [(k + .5) * sW, bw - (k + .5) * sW]) {
				const gp = new THREE.BoxGeometry(sW + .1, .08, wallTh + .16);
				gp.translate(xc, yS, zMitte);
				gp.applyMatrix4(space.matrixAt(0));
				kit.add(new THREE.Mesh(gp, mats.stone), {
					kind: "zierform",
					label: "Stufen-Abdeckplatte",
					gableWall: true,
					floorIdx: o.floorIdx,
					noPick: true
				});
			}
		}
	}
	const clipPoly = pts;
	const clip = (x1, y1, x2, y2) => clipSegment(x1, y1, x2, y2, clipPoly);
	const crossesWin = (x1, y1, x2, y2) => {
		if (!gWinRect) return false;
		const m = t * .3;
		for (let k = 0; k <= 12; k++) {
			const px = x1 + (x2 - x1) * k / 12, py = y1 + (y2 - y1) * k / 12;
			if (px > gWinRect.wX - m && px < gWinRect.wX + gWinRect.wW + m && py > gWinRect.wY - m && py < gWinRect.wY + gWinRect.wH + m) return true;
		}
		return false;
	};
	let macroGableSillDatum = null, macroGableRidgeDatum = null;
	const macroGableRakes = [];
	const levelFootProfile = (poly, y) => clipGableProfileFace(poly, 1, y, 1);
	const beamAt = (x1, y1, x2, y2, w, kind, layer = "frame", crossSeat = null) => {
		const c = clip(x1, y1, x2, y2);
		if (!c) return;
		if (fittedDormerBay && gWinRect && kind === "strebe") {
			const direction = new THREE.Vector2(c[2] - c[0], c[3] - c[1]).normalize();
			const half = t * .96 * .97 / 2, nx = -direction.y * half, ny = direction.x * half;
			let face = [
				[c[0] + nx, c[1] + ny],
				[c[2] + nx, c[3] + ny],
				[c[2] - nx, c[3] - ny],
				[c[0] - nx, c[1] - ny]
			];
			const jamb = frameFaceWidthM / 2;
			for (const [axis, edge, sign] of [
				[
					0,
					gWinRect.wX - jamb,
					1
				],
				[
					0,
					gWinRect.wX + gWinRect.wW + jamb,
					-1
				],
				[
					1,
					gWinRect.wY - jamb,
					1
				],
				[
					1,
					gWinRect.wY + gWinRect.wH + jamb,
					-1
				]
			]) face = clipGableProfileFace(face, axis, edge, sign);
			if (face.length >= 3 && THREE.ShapeUtils.area(face.map((p) => new THREE.Vector2(...p))) !== 0) return;
		}
		if (!crossSeat && crossesWin(c[0], c[1], c[2], c[3])) return;
		const a = space.toWorld(c[0], c[1], 0), b = space.toWorld(c[2], c[3], 0), inPlaneWidth = layer === "frame" ? frameFaceWidthM : t * .96 * .97, data = {
			kind,
			gableWall: true,
			floorIdx: o.floorIdx
		};
		if (o.macroRoofEnds && kind === "giebelstaender" && macroGableSillDatum && a[0] === b[0]) {
			const originalA = a.slice(), originalB = b.slice(), low = a[1] <= b[1] ? a : b, high = low === a ? b : a;
			low[1] = Math.max(low[1], macroGableSillDatum.y);
			data.gablePostSourceEnds = {
				schema: "actual-sill-and-ridge-gable-post-source-v1",
				sillSourceUuid: macroGableSillDatum.sourceUuid,
				sillTopY: macroGableSillDatum.y,
				originalA,
				originalB,
				fullSectionLevelFoot: true,
				originalStockExactParityClaim: false
			};
			if (macroGableRidgeDatum && a[0] - inPlaneWidth / 2 >= macroGableRidgeDatum.minX && a[0] + inPlaneWidth / 2 <= macroGableRidgeDatum.maxX) {
				const overlap = Math.min(z + w / 2, macroGableRidgeDatum.maxZ) - Math.max(z - w / 2, macroGableRidgeDatum.minZ);
				if (overlap < .04) throw Error("The actual ridge underside cannot supply a finite 40 mm gable-post head seat");
				high[1] = Math.min(high[1], macroGableRidgeDatum.y);
				Object.assign(data.gablePostSourceEnds, {
					ridgeSourceUuid: macroGableRidgeDatum.source.uuid,
					ridgeBottomY: macroGableRidgeDatum.y,
					actualRidgeUndersideTriangles: macroGableRidgeDatum.triangles,
					minimumNormalAttachmentSpanM: .04,
					plannedNormalAttachmentSpanM: overlap
				});
			}
			if (!(high[1] > low[1])) throw Error("The actual sill and ridge leave no positive gable-post body");
		}
		if (kind === "strebe" && (crossSeat || o.macroRoofEnds && macroGableSillDatum)) {
			const d = new THREE.Vector3(...b).sub(new THREE.Vector3(...a)), perp = new THREE.Vector2(-d.y, d.x).normalize().multiplyScalar(inPlaneWidth / 2), blank = [
				[a[0] + perp.x, a[1] + perp.y],
				[b[0] + perp.x, b[1] + perp.y],
				[b[0] - perp.x, b[1] - perp.y],
				[a[0] - perp.x, a[1] - perp.y]
			];
			const sillDatum = crossSeat?.sillTopYM ?? macroGableSillDatum.y;
			let outline = levelFootProfile(blank, sillDatum);
			if (crossSeat) {
				outline = clipGableProfileFace(outline, 0, crossSeat.postFaceXM, crossSeat.side);
				outline = clipGableProfileFace(outline, 1, crossSeat.seatYM, crossSeat.ySign);
				if (gWinRect) {
					let opening = outline;
					for (const [axis, datum, sign] of [
						[
							0,
							xLeft + gWinRect.wX,
							1
						],
						[
							0,
							xLeft + gWinRect.wX + gWinRect.wW,
							-1
						],
						[
							1,
							yBase + gWinRect.wY,
							1
						],
						[
							1,
							yBase + gWinRect.wY + gWinRect.wH,
							-1
						]
					]) opening = clipGableProfileFace(opening, axis, datum, sign);
					if (opening.length > 2 && Math.abs(THREE.ShapeUtils.area(opening.map((p) => new THREE.Vector2(...p)))) > 0) return;
				}
			}
			if (outline.length < 3) throw Error("The actual gable sill and cross-frame seats leave no installable brace");
			const origin = new THREE.Vector3(crossSeat?.postFaceXM ?? (a[0] + b[0]) / 2, crossSeat?.seatYM ?? sillDatum, z), mesh = createSynchronousRoofProfileStock({
				outline: outline.map(([x, y]) => [x - origin.x, y - origin.y]),
				z0: -w / 2,
				z1: w / 2,
				material: mats.timber,
				axis: [a.map((v, i) => v - origin.getComponent(i)), b.map((v, i) => v - origin.getComponent(i))],
				data: {
					kind,
					gableWall: true,
					floorIdx: o.floorIdx,
					macroRoofEnds: o.macroRoofEnds === true,
					mainWallSourceEvolution: {
						schema: crossSeat ? "actual-cross-gable-post-and-rail-ended-brace-v1" : "actual-sill-level-ended-gable-brace-source-v1",
						sillSourceUuid: crossSeat?.sillSourceUuid ?? macroGableSillDatum.sourceUuid,
						sillTopY: sillDatum,
						blankOutlineWorldXY: blank,
						outlineWorldXY: outline,
						normalThicknessM: w,
						inPlaneWidthM: inPlaneWidth,
						originalStockExactParityClaim: false,
						positiveComponentsDiscarded: false
					},
					...crossSeat ? { gableCrossSeat: crossSeat } : {}
				}
			});
			mesh.position.copy(origin);
			mesh.userData.a = a.slice();
			mesh.userData.b = b.slice();
			mesh.userData.roofEndUv.origin = a.slice();
			if (crossSeat) {
				let start = 0;
				for (const [axis, datum, sign] of [[
					0,
					crossSeat.postFaceXM,
					crossSeat.side
				], [
					1,
					crossSeat.seatYM,
					crossSeat.ySign
				]]) {
					const da = (a[axis] - datum) * sign, db = (b[axis] - datum) * sign;
					if (da < 0 && db > da) start = Math.max(start, da / (da - db));
				}
				if (start > 0 && start < 1) mesh.userData.a = a.map((v, i) => v + start * (b[i] - v));
			}
			mesh.userData.roofEndSourceProfile = {
				...mesh.userData.roofEndSourceProfile,
				outline: outline.map((p) => p.slice()),
				z0: z - w / 2,
				z1: z + w / 2
			};
			return kit.add(mesh, mesh.userData);
		}
		if (gable.style === "kreuz" && data.gablePostSourceEnds?.ridgeSourceUuid && macroGableRakes.length === 2) {
			const post = crossGablePostAtRakes({
				a,
				b,
				z,
				faceWidth: inPlaneWidth,
				depth: w,
				material: mats.timber,
				data,
				rakes: macroGableRakes
			});
			if (post) return kit.add(post, post.userData);
		}
		return kit.beam(a, b, inPlaneWidth, w, mats.timber, data, [
			space.n.x,
			0,
			space.n.z
		]);
	};
	const istBlendmauer = outline.kind === "schau";
	const gableSill = !istBlendmauer ? beamAt(0, t / 2, bw, t / 2, t, "schwelle") : null;
	if (o.macroRoofEnds) {
		if (o.macroRoofEndPlan?.schema !== "synchronous-common-eave-gable-roof-plan-v1" || !gableSill) throw Error("The macro gable needs the actual common roof plan and its sill");
		gableSill.updateWorldMatrix(true, false);
		if (!gableSill.userData.exactCardinalBeamSource) {
			const a = gableSill.userData.a, b = gableSill.userData.b, n = space.n, originalMatrix = gableSill.matrix.toArray();
			if (a[1] !== b[1] || a[2] !== b[2] || a[0] === b[0] || n.x !== 0 || Math.abs(n.z) !== 1) throw Error("The common gable sill needs its authored horizontal cardinal wall frame");
			const x = new THREE.Vector3(Math.sign(b[0] - a[0]), 0, 0), y = new THREE.Vector3(0, 0, n.z), z = new THREE.Vector3().crossVectors(x, y);
			gableSill.matrixAutoUpdate = false;
			gableSill.matrix.makeBasis(x, y, z).scale(gableSill.scale).setPosition(gableSill.position);
			const topY = gableSill.position.y + gableSill.scale.z / 2;
			gableSill.geometry = gableSill.geometry.clone().translate(0, 0, -z.y * .5);
			gableSill.position.y = topY;
			gableSill.matrix.setPosition(gableSill.position);
			gableSill.matrixWorldNeedsUpdate = true;
			gableSill.userData.roofEndCardinalSourceFrame = {
				schema: "horizontal-gable-sill-source-frame-v1",
				originalMatrix,
				modelMatrix: gableSill.matrix.toArray(),
				geometryReframed: true,
				materialRetained: true,
				modelAssumption: true,
				originalStockExactParityClaim: false
			};
			gableSill.updateWorldMatrix(true, false);
		}
		const oldBounds = new THREE.Box3().setFromObject(gableSill, true), dy = o.macroRoofEndPlan.actualJoistTopY - oldBounds.min.y;
		gableSill.position.y += dy;
		if (!gableSill.matrixAutoUpdate) {
			if (gableSill.userData.roofEndCardinalSourceFrame) gableSill.matrix.setPosition(gableSill.position);
			else gableSill.matrix.elements[13] += dy;
			gableSill.matrixWorldNeedsUpdate = true;
		}
		if (gableSill.userData.roofEndCardinalSourceFrame) gableSill.userData.roofEndCardinalSourceFrame.modelMatrix = gableSill.matrix.toArray();
		for (const key of ["a", "b"]) gableSill.userData[key] = gableSill.userData[key].map((value, i) => value + (i === 1 ? dy : 0));
		gableSill.userData.macroRoofEnds = true;
		gableSill.userData.roofEndRole = "actual-joist-seated-gable-sill";
		gableSill.updateWorldMatrix(true, false);
		const b = new THREE.Box3().setFromObject(gableSill, true);
		if (gableSill.userData.exactCardinalBeamSource) {
			const m = gableSill.matrix, originalMatrix = m.toArray(), up = Math.sign(m.elements[9]);
			if (!up || m.elements[1] !== 0 || m.elements[5] !== 0 || m.elements[8] !== 0 || m.elements[10] !== 0) throw Error("Die Giebelschwelle benötigt einen horizontalen Querschnitt.");
			const height = b.max.y - o.macroRoofEndPlan.actualJoistTopY;
			if (!(height > 0)) throw Error("Die Giebelschwelle benötigt eine positive Höhe über der Balkenlage.");
			const sourceGeometry = gableSill.geometry;
			const geometry = sourceGeometry.clone().translate(0, 0, -up * .5);
			for (const [name, attribute] of Object.entries(sourceGeometry.attributes)) if (name !== "position") geometry.setAttribute(name, attribute);
			geometry.setIndex(sourceGeometry.index);
			gableSill.geometry = geometry;
			m.elements[13] += Math.abs(m.elements[9]) * .5;
			m.elements[9] = up * height;
			gableSill.position.setFromMatrixPosition(m);
			gableSill.matrixWorldNeedsUpdate = true;
			gableSill.updateWorldMatrix(true, false);
			gableSill.userData.roofEndCardinalSourceFrame = {
				schema: "horizontal-gable-sill-source-frame-v1",
				originalMatrix,
				modelMatrix: m.toArray(),
				geometryReframed: true,
				materialRetained: true,
				topY: b.max.y,
				joistTopY: o.macroRoofEndPlan.actualJoistTopY,
				sourceGeometryUuid: sourceGeometry.uuid,
				geometryUuid: geometry.uuid,
				modelAssumption: true,
				originalStockExactParityClaim: false
			};
		}
		macroGableSillDatum = {
			y: b.max.y,
			sourceUuid: gableSill.uuid
		};
		const ridges = [];
		kit.group.traverse((mesh) => {
			if (mesh.isMesh && mesh.userData.roof === true && mesh.userData.kind === "firstpfette" && !mesh.userData.turret && !mesh.userData.dormer) ridges.push(mesh);
		});
		if (ridges.length !== 1) throw Error("The macro gable needs its unique actual main-roof ridge receiver");
		const ridge = ridges[0], rp = ridge.geometry.attributes.position, ri = ridge.geometry.index, underside = [];
		ridge.updateWorldMatrix(true, false, true);
		for (let i = 0; i < (ri?.count ?? rp.count); i += 3) {
			const tri = [
				0,
				1,
				2
			].map((k) => new THREE.Vector3().fromBufferAttribute(rp, ri ? ri.getX(i + k) : i + k).applyMatrix4(ridge.matrixWorld));
			if (new THREE.Triangle(...tri).getNormal(new THREE.Vector3()).y < -.999999) underside.push(tri.map((p) => p.toArray()));
		}
		const underPoints = underside.flat(), ys = underPoints.map((p) => p[1]);
		if (!underPoints.length || Math.max(...ys) !== Math.min(...ys)) throw Error("The actual gable ridge receiver needs one horizontal finite underside");
		macroGableRidgeDatum = {
			source: ridge,
			y: ys[0],
			triangles: underside,
			minX: Math.min(...underPoints.map((p) => p[0])),
			maxX: Math.max(...underPoints.map((p) => p[0])),
			minZ: Math.min(...underPoints.map((p) => p[2])),
			maxZ: Math.max(...underPoints.map((p) => p[2]))
		};
		space.mainWallHeadReceiverSources = [ridge];
		for (const side of [-1, 1]) {
			const rakeCoverClearanceM = 25e-5;
			const plan = o.macroRoofEndPlan.sides[side], footX = side < 0 ? b.min.x : b.max.x, at = (x, offset = 0) => (plan.steep.plane + offset - plan.steep.normal.x * x) / plan.steep.normal.y, blankOutline = [
				[plan.midX, at(plan.midX, -25e-5)],
				[footX, at(footX, -25e-5)],
				[footX, at(footX, -t * .97)],
				[plan.midX, at(plan.midX, -t * .97)]
			], origin = [
				0,
				b.max.y,
				z
			], axis = [[
				footX,
				at(footX, -t * .97 / 2),
				z
			], [
				plan.midX,
				at(plan.midX, -t * .97 / 2),
				z
			]];
			const outline = levelFootProfile(blankOutline, b.max.y);
			if (outline.length < 3) throw Error("The common gable sill leaves no finite rake stock");
			const area = (poly) => Math.abs(poly.reduce((sum, a, i) => {
				const c = poly[(i + 1) % poly.length];
				return sum + a[0] * c[1] - c[0] * a[1];
			}, 0)) / 2, sourceEvolution = {
				schema: "actual-sill-level-ended-gable-rake-source-v1",
				sillSourceUuid: gableSill.uuid,
				sillTopY: b.max.y,
				blankOutlineWorldXY: blankOutline.map((p) => p.slice()),
				outlineWorldXY: outline.map((p) => p.slice()),
				normalWorld: [
					0,
					1,
					0
				],
				rakeCoverClearanceM,
				modelAssumption: true,
				plannedBlankVolumeM3: area(blankOutline) * (b.max.z - b.min.z),
				plannedEndWasteVolumeM3: (area(blankOutline) - area(outline)) * (b.max.z - b.min.z),
				originalStockExactParityClaim: false,
				positiveComponentsDiscarded: false
			}, part = createSynchronousRoofProfileStock({
				outline: outline.map(([x, y]) => [x, y - origin[1]]),
				z0: b.min.z - z,
				z1: b.max.z - z,
				material: mats.timber,
				axis: axis.map(([x, y, z]) => [
					x,
					y - origin[1],
					z - origin[2]
				]),
				data: {
					kind: "ortgang",
					label: "Giebelrand",
					gableWall: true,
					floorIdx: o.floorIdx,
					macroRoofEnds: true,
					roofEndRole: "common-roof-gable-slope-with-sill-shoulder",
					roofEndSourceEvolution: sourceEvolution
				}
			}), mesh = new THREE.Group();
			mesh.userData = {
				...part.userData,
				roofEndLogicalOwner: true
			};
			part.userData.roofEndLogicalOwnerUuid = mesh.uuid;
			mesh.add(part);
			mesh.position.fromArray(origin);
			kit.group.add(mesh);
			mesh.updateWorldMatrix(true, true, true);
			macroGableRakes.push(part);
			const worldProfile = (profile) => ({
				...profile,
				outline: profile.outline.map(([x, y]) => [x, y + origin[1]]),
				z0: profile.z0 + z,
				z1: profile.z1 + z,
				...profile.cuts ? { cuts: profile.cuts.map((poly) => poly.map(([x, y]) => [x, y + origin[1]])) } : {}
			});
			mesh.userData.roofEndSourceProfile = worldProfile(mesh.userData.roofEndSourceProfile);
			mesh.traverse((part) => {
				if (!part.isMesh) return;
				part.userData.a = axis[0].slice();
				part.userData.b = axis[1].slice();
				if (part.userData.roofEndUv) part.userData.roofEndUv.origin = axis[0].slice();
				const profile = worldProfile(part.userData.roofEndSourceProfile);
				part.userData.roofEndSourceProfile = profile;
				profile.sourceFrame = {
					schema: "actual-gable-sill-relative-source-frame-v1",
					ownerUuid: mesh.uuid,
					sillSourceUuid: gableSill.uuid,
					sillGeometryUuid: gableSill.geometry.uuid,
					sillTopY: b.max.y,
					gablePlaneZ: z,
					originWorldM: origin.slice(),
					matrixWorld: part.matrixWorld.toArray(),
					worldProfileSignature: JSON.stringify([
						profile.outline,
						profile.z0,
						profile.z1,
						profile.cuts ?? []
					]),
					sourcePayload: JSON.stringify([
						part.matrix.toArray(),
						part.matrixWorld.toArray(),
						part.userData.a,
						part.userData.b,
						Object.entries(part.geometry.attributes).map(([name, a]) => [
							name,
							a.itemSize,
							a.array.constructor.name,
							Array.from(a.array)
						]),
						part.geometry.index ? Array.from(part.geometry.index.array) : null
					])
				};
			});
			mesh.traverse((part) => {
				if (part.isMesh && !part.userData.noPick) kit.pickables.push(part);
			});
		}
	}
	if (outline.kind !== "schau" && !o.macroRoofEnds) {
		for (let i = 1; i < pts.length - 1; i++) {
			const [xa, ya] = pts[i + 0], [xb, yb] = pts[i + 1] || pts[0];
			if (ya > .01 || yb > .01) kit.beam(space.toWorld(xa, ya, 0), space.toWorld(xb, yb, 0), t * .97, t, mats.timber, {
				kind: "ortgang",
				label: "Giebelrand",
				gableWall: true
			}, [
				space.n.x,
				0,
				space.n.z
			]);
		}
		const last = pts[pts.length - 1];
		kit.beam(space.toWorld(last[0], last[1], 0), space.toWorld(pts[0][0], pts[0][1] + t, 0), t * .97, t, mats.timber, {
			kind: "ortgang",
			label: "Giebelrand",
			gableWall: true,
			noPick: true
		}, [
			space.n.x,
			0,
			space.n.z
		]);
	}
	const openingRails = [];
	let sharedCrossHeader = null;
	const crossLevel = outline.peak * .42, crossHalf = t * .96 * .97 / 2;
	const crossAtHeader = gable.style === "kreuz" && !istBlendmauer && !kit.warp && gWinRect && crossLevel + crossHalf >= gWinRect.wY - frameFaceWidthM / 2 && crossLevel - crossHalf <= gWinRect.wY + gWinRect.wH + frameFaceWidthM / 2;
	if (gWinParams && istBlendmauer) {
		gWinParams.stoneWall = true;
		gWinParams.win = {
			...gWinParams.win,
			frames: false
		};
	}
	if (gWinParams && gWinRect && !istBlendmauer) {
		const dormerOpening = o.dormerFrontTruss === true;
		const sharedOpening = dormerOpening || o.macroRoofEnds === true && o.sharedGableWindows === true;
		const wx0 = gWinRect.wX, wx1 = gWinRect.wX + gWinRect.wW;
		const yb = gWinRect.wY, yt = gWinRect.wY + gWinRect.wH;
		const rahmen = (x1, y1, x2, y2, w, kind) => {
			const c = clip(x1, y1, x2, y2);
			if (!c || Math.hypot(c[2] - c[0], c[3] - c[1]) < t * .8) return;
			const rail = kit.beam(space.toWorld(c[0], c[1], 0), space.toWorld(c[2], c[3], 0), t * .97, w, mats.timber, {
				kind,
				label: "Giebelfenster",
				gableWall: true,
				floorIdx: o.floorIdx,
				noPick: true,
				...sharedOpening ? {
					gableWindowOpening: true,
					wallId: "gable"
				} : {}
			}, [
				space.n.x,
				0,
				space.n.z
			]);
			if (sharedOpening && rail) openingRails.push(rail);
			return rail;
		};
		for (const [yy, kk] of [[yb, "bruestungsriegel"], [yt, "sturzriegel"]]) if (dormerOpening) {
			const centerY = yy + (kk === "sturzriegel" ? 1 : -1) * t * .97 / 2;
			const ends = kk === "sturzriegel" && fittedDormerBay?.headerPostAxes;
			if (ends) {
				const header = rahmen(ends[0], centerY, ends[1], centerY, t * .95, kk);
				if (header) header.userData.dormerHeaderPostAxes = [
					xLeft + ends[0],
					xLeft + bw / 2,
					xLeft + ends[1]
				];
			} else rahmen(-bw * .25, centerY, bw * 1.25, centerY, t * .95, kk);
		} else if (crossAtHeader && kk === "sturzriegel") {
			const headerY = yt + frameFaceWidthM / 2;
			sharedCrossHeader = rahmen(-bw * .25, headerY, bw * 1.25, headerY, t * .95, kk);
		} else if (sharedOpening || gWinParams.gableLining) rahmen(-bw * .25, yy, bw * 1.25, yy, t * .95, kk);
		else {
			rahmen(-bw * .25, yy, wx0, yy, t * .95, kk);
			rahmen(wx1, yy, bw * 1.25, yy, t * .95, kk);
		}
		for (const xx of [wx0, wx1]) {
			const inset = gWinParams.gableLining ? frameFaceWidthM / 2 : -t * .45;
			kit.beam(space.toWorld(xx, yb + inset, 0), space.toWorld(xx, yt - inset, 0), frameFaceWidthM, t * .8, mats.timber, {
				kind: "fensterstaender",
				label: "Giebelfenster",
				gableWall: true,
				floorIdx: o.floorIdx,
				noPick: true,
				...sharedOpening ? {
					gableWindowOpening: true,
					wallId: "gable"
				} : {}
			}, [
				space.n.x,
				0,
				space.n.z
			]);
		}
		gWinParams.win = {
			...gWinParams.win,
			frames: false
		};
	}
	if (gWinParams) {
		const vor = kit.group.children.length;
		addWindow(kit, space, gWinParams);
		for (let bi = vor; bi < kit.group.children.length; bi++) kit.group.children[bi].userData.gableWall = true;
	}
	const style = gable.style;
	const peak = outline.peak;
	if (style === "leer") return space;
	if (style === "kreuz") {
		const yR = sharedCrossHeader ? gWinRect.wY + gWinRect.wH + frameFaceWidthM / 2 : crossLevel;
		const post = beamAt(bw / 2, 0, bw / 2, peak, t * 1.3, "giebelstaender");
		const rail = sharedCrossHeader ?? beamAt(0, yR, bw, yR, t * .95, "riegel", "inner");
		const cross = gableSill && post && rail && !kit.warp ? {
			post: new THREE.Box3().setFromObject(post, true),
			rail: new THREE.Box3().setFromObject(rail, true),
			sill: new THREE.Box3().setFromObject(gableSill, true)
		} : null;
		if (cross) space.mainWallSourcePlacementPlan = {
			schema: "common-cross-gable-through-rail-and-centre-post-v1",
			postSourceUuid: post.uuid,
			throughRailSourceUuid: rail.uuid,
			sillSourceUuid: gableSill.uuid,
			throughRailY: [cross.rail.min.y, cross.rail.max.y],
			centrePostX: [cross.post.min.x, cross.post.max.x],
			sillTopY: cross.sill.max.y,
			windowHeaderIsCrossRail: rail === sharedCrossHeader,
			openingWorldXY: space.mainWallSourceOpeningRect,
			braceSourceUuids: []
		};
		for (const sd of [-1, 1]) {
			const out = sd < 0 ? -bw * .2 : bw * 1.2;
			const seat = (receiver, seatYM, ySign) => ({
				postSourceUuid: post.uuid,
				postFaceXM: sd < 0 ? cross.post.min.x : cross.post.max.x,
				side: sd,
				receiverSourceUuid: receiver.uuid,
				seatYM,
				ySign,
				sillSourceUuid: gableSill.uuid,
				sillTopYM: cross.sill.max.y
			});
			const braces = [
				beamAt(bw / 2, t, out, yR, t * .85, "strebe", "inner", cross && seat(gableSill, cross.sill.max.y, 1)),
				beamAt(bw / 2, yR - t * .6, out, t, t * .8, "strebe", "inner", cross && seat(rail, cross.rail.min.y, -1)),
				beamAt(bw / 2, yR, out, peak * .92, t * .8, "strebe", "inner", cross && seat(rail, cross.rail.max.y, 1))
			];
			if (cross) space.mainWallSourcePlacementPlan.braceSourceUuids.push(...braces.filter(Boolean).map((mesh) => mesh.uuid));
		}
		return space;
	}
	if (style === "y_kreuz") {
		beamAt(bw / 2, 0, bw / 2, peak, t * 1.3, "giebelstaender");
		beamAt(0, peak * .42, bw, peak * .42, t * .95, "riegel", "inner");
		beamAt(bw / 2, t, -bw * .15, peak * .62, t * .9, "strebe", "inner");
		beamAt(bw / 2, t, bw * 1.15, peak * .62, t * .9, "strebe", "inner");
		beamAt(bw / 2, peak * .42, -bw * .1, peak * .9, t * .8, "strebe", "inner");
		beamAt(bw / 2, peak * .42, bw * 1.1, peak * .9, t * .8, "strebe", "inner");
		return space;
	}
	if (style === "vertikal") {
		for (let x = o.baseCellW * .8; x < bw; x += o.baseCellW * .8) beamAt(x, 0, x, peak, t * .9, "giebelstaender", "inner");
		return space;
	}
	if (style === "fachwerk_classic") {
		const gh = peak, center = bw / 2;
		const centerReservation = [center - t * 1.2 / 2, center + t * 1.2 / 2], fitM = 25e-5, selected = o.macroRoofEnds || fittedDormerBay ? grid.filter((row) => row.axisXM + row.widthM / 2 + fitM <= centerReservation[0] || row.axisXM - row.widthM / 2 - fitM >= centerReservation[1]) : grid;
		if (!fittedDormerBay?.headerPostAxes) beamAt(0, gh * .35, bw, gh * .35, t, "riegel", "inner");
		beamAt(0, gh * .7, bw, gh * .7, t * .9, "riegel", "inner");
		const frontSeat = o.dormerFrontTruss && gWinRect && gableSill && outline.kind === "sattel";
		const half = frameFaceWidthM / 2;
		const foot = frontSeat ? new THREE.Box3().setFromObject(gableSill, true).max.y - yBase : 0;
		const head = frontSeat ? Math.min(roofYAt(outline, bw, center - half), roofYAt(outline, bw, center + half)) : gh;
		const primary = beamAt(center, foot, center, head, t * 1.2, "giebelstaender");
		if (frontSeat && primary) {
			primary.userData.dormerTrussPostSeat = {
				sillUuid: gableSill.uuid,
				sourceHeadY: yBase + head,
				faceWidthM: frameFaceWidthM
			};
			const secondaryHalf = t * .96 * .97 / 2, offset = half + .04 + secondaryHalf;
			for (const row of [...selected]) {
				if (Math.abs(row.axisXM - center) >= half + secondaryHalf + fitM) continue;
				const x = [center - offset, center + offset].sort((a, b) => Math.abs(a - row.axisXM) - Math.abs(b - row.axisXM)).find((axis) => axis > secondaryHalf && axis < bw - secondaryHalf && selected.every((other) => other === row || Math.abs(other.axisXM - axis) >= 2 * secondaryHalf + fitM) && (axis + secondaryHalf + fitM <= gWinRect.wX - frameFaceWidthM / 2 || axis - secondaryHalf - fitM >= gWinRect.wX + gWinRect.wW + frameFaceWidthM / 2));
				if (x !== void 0) row.axisXM = x;
				else {
					selected.splice(selected.indexOf(row), 1);
					(kit.group.userData.constructionIssues ??= []).push("Giebelständer: Neben Firstständer und Fensterrahmen fehlt Platz für den geplanten Nebenpfosten.");
				}
			}
		}
		const braces = [0, bw].map((end) => beamAt(bw / 2, 0, end, gh * .35, t * .9, "strebe", "inner"));
		if (openingRails.length && fitGablePostsAtWindowRails(selected, braces, openingRails, {
			xLeft,
			spacing: o.baseCellW * .6,
			faceWidth: t * .96 * .97,
			primary: centerReservation,
			opening: [gWinRect.wX - frameFaceWidthM / 2, gWinRect.wX + gWinRect.wW + frameFaceWidthM / 2],
			fitM,
			portalAxes
		})) (kit.group.userData.constructionIssues ??= []).push("Ein Zwerchhauspfosten und eine Giebelstrebe beanspruchen denselben 40-mm-Steg im Fensterriegel.");
		if (o.macroRoofEnds) space.mainWallSourcePlacementPlan = {
			schema: "common-gable-primary-post-grid-reservations-v1",
			primaryPost: {
				axisXM: center,
				widthM: t * 1.2,
				reservedXM: centerReservation
			},
			secondaryPostCandidates: grid.map((row) => ({
				...row,
				emitted: selected.includes(row),
				reason: row.railWeb ? "clear of the opposed cuts in the through window rail" : selected.includes(row) ? "clear of the complete primary post section" : "primary-post section reserved before source birth"
			})),
			minimumPlacementClearanceM: fitM,
			originalStockExactParityClaim: false
		};
		for (const row of selected) beamAt(row.axisXM, 0, row.axisXM, gh, row.widthM, "giebelstaender", "inner");
		return space;
	}
	const tiers = Math.max(1, parseInt(gable.tiers) || 1);
	const gh = peak;
	const tierH = gh / tiers;
	const bays = Math.max(1, Math.round(bw / o.baseCellW));
	const bayW = bw / bays;
	for (let tr = 0; tr < tiers; tr++) {
		const ty = tr * tierH;
		if (tr > 0) beamAt(0, ty, bw, ty, t, "riegel");
		for (let i = 0; i < bays; i++) {
			const cl = i * bayW;
			if (tr === 0 && i > 0) beamAt(cl, 0, cl, gh, t, "giebelstaender");
			placeClippedPattern(kit, space, style, cl, ty, bayW, tierH, t, mats, clipPoly, o.floorIdx, gWinRect);
		}
	}
	return space;
}
function fitGablePostsAtWindowRails(posts, braces, rails, { xLeft, spacing, faceWidth, primary, opening, fitM, portalAxes }) {
	const ranges = [], half = faceWidth / 2, minimumWebM = .04;
	let blockedPortal = false;
	for (const brace of braces) {
		const outline = brace?.userData.mainWallSourceEvolution?.outlineWorldXY;
		if (!outline) continue;
		for (const rail of rails) {
			const { min, max } = new THREE.Box3().setFromObject(rail, true);
			let footprint = outline;
			for (const [axis, datum, sign] of [
				[
					0,
					min.x,
					1
				],
				[
					0,
					max.x,
					-1
				],
				[
					1,
					min.y,
					1
				],
				[
					1,
					max.y,
					-1
				]
			]) footprint = clipGableProfileFace(footprint, axis, datum, sign);
			if (footprint.length < 3 || THREE.ShapeUtils.area(footprint.map((p) => new THREE.Vector2(...p))) === 0) continue;
			const x = footprint.map((p) => p[0] - xLeft), left = Math.min(...x), right = Math.max(...x);
			ranges.push({
				from: left,
				to: right,
				left,
				right,
				braceUuid: brace.uuid,
				railUuid: rail.uuid
			});
		}
	}
	const clears = (x, interval) => x + half + fitM <= interval[0] || x - half - fitM >= interval[1];
	for (const post of posts) {
		const axis = post.axisXM, conflicts = ranges.filter((r) => axis + half + minimumWebM > r.from && axis - half - minimumWebM < r.to);
		if (!conflicts.length) continue;
		if (portalAxes.includes(axis)) {
			blockedPortal = true;
			continue;
		}
		const occupied = conflicts.map((r) => [r.left - minimumWebM, r.right + minimumWebM]);
		const free = occupied.flatMap(([left, right]) => [left - half - fitM, right + half + fitM]).filter((x) => Math.abs(x - axis) < spacing / 2 && clears(x, primary) && clears(x, opening) && posts.every((other) => other === post || Math.abs(other.axisXM - x) >= faceWidth + fitM) && ranges.every((r) => x + half + minimumWebM <= r.from || x - half - minimumWebM >= r.to) && occupied.every(([left, right]) => x + half <= left || x - half >= right));
		if (!free.length) continue;
		post.axisXM = free.sort((a, b) => Math.abs(a - axis) - Math.abs(b - axis))[0];
		post.railWeb = {
			originalAxisXM: axis,
			minimumWebM,
			fitM,
			intersections: conflicts
		};
	}
	return blockedPortal;
}
function placeClippedPattern(kit, space, style, cl, yb, cw, sh, t, mats, poly, floorIdx, avoid) {
	const hitsWin = (x1, y1, x2, y2) => {
		if (!avoid) return false;
		for (let k = 0; k <= 10; k++) {
			const px = x1 + (x2 - x1) * k / 10, py = y1 + (y2 - y1) * k / 10;
			if (px > avoid.wX - t * .3 && px < avoid.wX + avoid.wW + t * .3 && py > avoid.wY - t * .3 && py < avoid.wY + avoid.wH + t * .3) return true;
		}
		return false;
	};
	const { timbers } = patternSegments(style, cw, sh);
	for (const s of timbers) if (s.curve) {
		if (!pointInPoly(cl + (s.x1 + s.x2) / 2, yb + (s.y1 + s.y2) / 2, poly)) continue;
		kit.curvedBeam(space.toWorld(cl + s.x1, yb + s.y1, 0), space.toWorld(cl + s.curve.cx1, yb + s.curve.cy1, 0), space.toWorld(cl + s.curve.cx2, yb + s.curve.cy2, 0), space.toWorld(cl + s.x2, yb + s.y2, 0), t * .9, t * Math.min(s.w, 2.2) * .9, mats.timber, {
			kind: "strebe",
			gableWall: true,
			floorIdx
		});
	} else {
		const c = clipSegment(cl + s.x1, yb + s.y1, cl + s.x2, yb + s.y2, poly);
		if (!c) continue;
		if (hitsWin(c[0], c[1], c[2], c[3])) continue;
		const kind = s.kind === "h" ? "riegel" : s.kind === "v" ? "giebelstaender" : "strebe";
		kit.beam(space.toWorld(c[0], c[1], 0), space.toWorld(c[2], c[3], 0), t * .93, t * Math.min(s.w, 2.2) * .92, mats.timber, {
			kind,
			gableWall: true,
			floorIdx
		}, [
			space.n.x,
			0,
			space.n.z
		]);
	}
}
function pointInPoly(x, y, poly) {
	let inside = false;
	for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
		const [xi, yi] = poly[i], [xj, yj] = poly[j];
		if (yi > y !== yj > y && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
	}
	return inside;
}
function clipSegment(x1, y1, x2, y2, poly) {
	const inside = (x, y) => pointInPoly(x, y, poly);
	let a = inside(x1, y1), b = inside(x2, y2);
	if (a && b) return [
		x1,
		y1,
		x2,
		y2
	];
	const steps = 24;
	let t0 = null, t1 = null;
	let prev = a;
	let prevT = 0;
	for (let i = 1; i <= steps; i++) {
		const tt = i / steps;
		const cur = inside(x1 + (x2 - x1) * tt, y1 + (y2 - y1) * tt);
		if (cur !== prev) {
			let lo = prevT, hi = tt;
			for (let k = 0; k < 12; k++) {
				const mid = (lo + hi) / 2;
				if (inside(x1 + (x2 - x1) * mid, y1 + (y2 - y1) * mid) === prev) lo = mid;
				else hi = mid;
			}
			if (t0 === null && !prev) t0 = hi;
			else if (prev) {
				t1 = lo;
				break;
			}
		}
		prev = cur;
		prevT = tt;
	}
	if (a) {
		t0 = 0;
		if (t1 === null) t1 = 1;
	} else if (b) {
		if (t0 === null) return null;
		t1 = 1;
	} else if (t0 === null || t1 === null) return null;
	if (t1 - t0 < .06) return null;
	return [
		x1 + (x2 - x1) * t0,
		y1 + (y2 - y1) * t0,
		x1 + (x2 - x1) * t1,
		y1 + (y2 - y1) * t1
	];
}

//#endregion
export { ROOF_BIBER_OUTER_RELIEF_M, buildGableWall, buildRoofStructure, clipSegment, dormerRidgeCover, effectiveOutline, gableOutline, pointInPoly, roofSlabFromProfile, roofYAt };