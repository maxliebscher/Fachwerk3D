import { MAIN_HOUSE_UPPER_WALL_CARDINAL_SOURCE_SCOPE, cellX } from "./kit.js";
import { orielWallOpening } from "./orielPlan.js";
import { DECORATED_STYLES, LOWWIN_STYLES, patternSegments, pseudoRandom } from "../core/patterns.js";
import { addDoor, addWindow, computeDoorLeafPlan, computeDoorSize, computeWindowRect, curvedWindowProfile, masonryRevealUV, stonePortalOutline, timberWindowRails } from "./openings.js";
import * as THREE from "three";

//#region ../src/gen/walls.js
const WALL_INFILL_SOURCE_SCHEMA = "main-house-wall-infill-source-frame-v1";
const WALL_INFILL_SOURCE_SCOPE = "main-house.floor-0-1.timber-wall-infill";
const MAIN_HOUSE_WALL_IDS = /* @__PURE__ */ new Set([
	"front",
	"back",
	"left",
	"right"
]);
const wallInfillSourceRegistries = /* @__PURE__ */ new WeakMap();
function isMasonryWall(material, style) {
	return material === "stone" || style === "stein_bogen";
}
function exactAxisIndex(vector) {
	const nonzero = (Array.isArray(vector) ? vector : [
		vector.x,
		vector.y,
		vector.z
	]).flatMap((value, axis) => value === 0 ? [] : Number.isFinite(value) ? [axis] : [-1]);
	return nonzero.length === 1 && nonzero[0] >= 0 ? nonzero[0] : null;
}
function isEndpointAnchoredCardinalBeam(p1, p2, upHint) {
	const delta = new THREE.Vector3(...p2).sub(new THREE.Vector3(...p1));
	if (delta.length() < 1e-5) return false;
	const directionAxis = exactAxisIndex(delta);
	if (directionAxis === null) return false;
	const direction = delta.clone().normalize();
	const upAxis = exactAxisIndex(upHint ? new THREE.Vector3(...upHint) : Math.abs(direction.y) > .9 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(0, 1, 0));
	return upAxis !== null && upAxis !== directionAxis;
}
function captureAttribute(attribute) {
	if (!attribute?.array) return null;
	return {
		attribute,
		array: attribute.array,
		values: attribute.array.slice(),
		itemSize: attribute.itemSize,
		normalized: attribute.normalized,
		usage: attribute.usage,
		gpuType: attribute.gpuType
	};
}
function captureGeometry(geometry) {
	return {
		geometry,
		attributes: Object.fromEntries(Object.entries(geometry.attributes).map(([name, attribute]) => [name, captureAttribute(attribute)])),
		morphAttributes: Object.fromEntries(Object.entries(geometry.morphAttributes ?? {}).map(([name, rows]) => [name, rows.map(captureAttribute)])),
		index: captureAttribute(geometry.index),
		groups: geometry.groups.map((group) => ({ ...group })),
		drawRange: { ...geometry.drawRange },
		morphTargetsRelative: geometry.morphTargetsRelative
	};
}
const WALL_PBR_TEXTURE_KEYS = [
	"map",
	"normalMap",
	"roughnessMap",
	"metalnessMap",
	"aoMap",
	"emissiveMap",
	"bumpMap",
	"displacementMap",
	"alphaMap",
	"lightMap",
	"specularMap"
];
const WALL_PBR_SCALAR_KEYS = [
	"roughness",
	"metalness",
	"emissiveIntensity",
	"opacity",
	"transparent",
	"alphaTest",
	"side",
	"vertexColors",
	"flatShading",
	"ior",
	"clearcoat",
	"clearcoatRoughness",
	"transmission",
	"thickness"
];
function materialPbrSnapshot(material) {
	const rows = (Array.isArray(material) ? material : [material]).map((value) => {
		if (!value?.isMaterial) throw new Error("Wall infill source needs a live material reference");
		const row = {
			uuid: value.uuid,
			type: value.type,
			color: value.color?.toArray?.() ?? null,
			emissive: value.emissive?.toArray?.() ?? null
		};
		for (const key of WALL_PBR_SCALAR_KEYS) if (key in value) row[key] = value[key];
		row.textures = Object.fromEntries(WALL_PBR_TEXTURE_KEYS.map((key) => {
			const texture = value[key];
			if (!texture) return [key, null];
			return [key, {
				uuid: texture.uuid,
				colorSpace: texture.colorSpace,
				mapping: texture.mapping,
				wrapS: texture.wrapS,
				wrapT: texture.wrapT,
				channel: texture.channel,
				repeat: texture.repeat?.toArray?.() ?? null,
				offset: texture.offset?.toArray?.() ?? null,
				rotation: texture.rotation,
				flipY: texture.flipY,
				image: texture.image ? {
					width: texture.image.width ?? null,
					height: texture.image.height ?? null,
					src: texture.image.src ?? null,
					dataType: texture.image.data?.constructor?.name ?? null,
					dataLength: texture.image.data?.length ?? null
				} : null
			}];
		}));
		return {
			reference: value,
			signature: JSON.stringify(row),
			row
		};
	});
	return {
		rows,
		signature: JSON.stringify(rows.map((row) => row.row))
	};
}
function legacyWorldBakedPositions(geometry, space, cl, yBot, depth) {
	const position = geometry.attributes.position, wallMatrix = space.matrixAt(0), rows = [];
	for (let index = 0; index < position.count; index++) {
		const translated = new THREE.Vector3(Math.fround(position.getX(index) + cl), Math.fround(position.getY(index) + yBot), Math.fround(position.getZ(index) - depth / 2)).applyMatrix4(wallMatrix);
		rows.push([
			Math.fround(translated.x),
			Math.fround(translated.y),
			Math.fround(translated.z)
		]);
	}
	return rows;
}
function sourceMarker(mesh) {
	return mesh.userData?.wallInfillSourceFrame ?? null;
}
function sourceSemanticFingerprint(userData = {}) {
	return JSON.stringify({
		kind: userData.kind,
		floorIdx: userData.floorIdx,
		wallId: userData.wallId,
		bay: userData.bay,
		wallInfillSourceFrame: sourceMarker({ userData })
	});
}
function clearWindowOfInteriorPosts(rect, params, axes) {
	const { wX, wW } = rect, { cl, cw, timber: t, win } = params;
	if (!axes?.length) return rect;
	const lining = win.frames ? (rect.style === "quadrat" ? .375 : .75) * t : 0;
	const pad = t * .5 + lining + .025;
	if (!axes.some((x) => x + pad > wX && x - pad < wX + wW)) return rect;
	const end = cl + cw - t * .575 - lining;
	let left = cl + t * .575 + lining, best;
	for (const x of [...axes].sort((a, b) => a - b).concat(Infinity)) {
		const right = Math.min(end, x - pad);
		const width = Math.min(wW, right - left);
		const start = Math.max(left, Math.min(wX, right - width));
		if (width >= .34 && (!best || width > best.wW || width === best.wW && Math.abs(start - wX) < Math.abs(best.wX - wX))) best = {
			...rect,
			wX: start,
			wW: width
		};
		left = Math.max(left, x + pad);
	}
	return best ?? null;
}
function planLatticeWindows(o, posts, bracedBays, yBot, innerH) {
	const { windows: win, floorIdx, timber: t, wallId, style } = o;
	if (!MAIN_HOUSE_WALL_IDS.has(wallId) || !["sternraute", "rautennetz"].includes(style)) return null;
	const chosen = /* @__PURE__ */ new Map();
	if (!(win?.dens > 0)) return chosen;
	const eligible = [];
	for (let bay = 0; bay < posts.length - 1; bay++) {
		if (bracedBays.has(bay) || o.openBays?.has(bay) || bay === o.doorBay && o.door && o.door.type !== "none") continue;
		const cl = posts[bay], cw = posts[bay + 1] - cl;
		const seed = win.seedBase + bay * 7.13 + floorIdx * 3.7, score = pseudoRandom(seed, floorIdx + 1);
		const params = {
			cl,
			cw,
			yBot,
			zoneH: innerH,
			timber: t,
			mats: o.mats,
			win,
			wallId,
			floorIdx,
			bay,
			seed,
			fitTimberWindowStock: true
		};
		const rect = clearWindowOfInteriorPosts(computeWindowRect(params), params, o.masonryInnerStations);
		if (!rect) continue;
		const profile = curvedWindowProfile(rect);
		const rails = timberWindowRails(rect, t, win.frames ? profile : null);
		const leftPost = cl + t * (bay === 0 ? .575 : .5);
		const rightPost = cl + cw - t * (bay === posts.length - 2 ? .575 : .5);
		const jamb = win.frames ? t * (profile ? .75 : .375) : 0;
		const head = win.frames ? rails.headY + rails.headHeight / 2 : profile ? Math.max(...profile.crown.map((p) => p.y)) : rect.wY + rect.wH;
		const braceTop = win.frames ? rails.sillBottom : rect.wY;
		const halfBay = (rightPost - leftPost) / 2, rise = braceTop - yBot;
		if (rect.wW < .28 || rect.wH < .28 || rect.wX - jamb < leftPost || rect.wX + rect.wW + jamb > rightPost || head > yBot + innerH || rise <= 0 || halfBay <= 0) continue;
		const topSeat = win.frames ? t / 2 : 0, run = halfBay - topSeat;
		const chord = t * .96 * .97 * Math.hypot(run, rise) / rise;
		if (run <= 0 || chord >= halfBay) continue;
		eligible.push({
			params: {
				...params,
				rect
			},
			leftPost,
			rightPost,
			braceTop,
			topSeat,
			chord,
			score
		});
	}
	const count = Math.min(eligible.length, Math.max(1, Math.round((posts.length - 1) * win.dens)));
	for (let slot = 1; slot <= count; slot++) {
		const station = posts.at(-1) * slot / (count + 1);
		const distance = (item) => Math.abs((item.leftPost + item.rightPost) / 2 - station);
		eligible.sort((a, b) => distance(a) - distance(b) || a.score - b.score);
		const selected = eligible.shift();
		chosen.set(selected.params.bay, selected);
	}
	return chosen;
}
function latticeParapetProfile({ params, leftPost, rightPost, braceTop, topSeat, chord }) {
	const halfBay = (rightPost - leftPost) / 2, height = braceTop - params.yBot, run = halfBay - topSeat;
	const sideShoulder = height * (halfBay - chord) / run, mid = (leftPost + rightPost) / 2 - params.cl;
	const legs = [1, -1].map((sign) => {
		const edge = (sign === 1 ? leftPost : rightPost) - params.cl;
		const points = [
			new THREE.Vector2(mid - sign * chord, 0),
			new THREE.Vector2(mid, 0),
			new THREE.Vector2(edge + sign * topSeat, height)
		];
		if (topSeat) points.push(new THREE.Vector2(edge, height));
		points.push(new THREE.Vector2(edge, sideShoulder));
		return {
			sign,
			edge,
			points
		};
	});
	const [left, right] = legs.map((leg) => leg.points);
	return {
		legs,
		notch: {
			bx: left[0].x,
			points: [
				...left.slice(2).reverse(),
				left[1],
				...right.slice(2),
				right[0]
			]
		},
		run,
		height
	};
}
function addLatticeParapet(kit, space, style, reservation, profile, panel, panelDepth) {
	const { timber: t, mats, wallId, floorIdx, bay } = reservation.params;
	const { legs, run, height } = profile;
	const depth = t * .92 * (style === "sternraute" ? .85 : .8);
	for (const { sign, edge, points } of legs) {
		const shape = new THREE.Shape(points);
		const length = Math.hypot(run, height);
		const grain = (v, i) => (-sign * run * (v[3 * i] - edge) + height * v[3 * i + 1]) / length;
		const across = (v, i) => (height * (v[3 * i] - edge) + sign * run * v[3 * i + 1]) / length;
		const geometry = new THREE.ExtrudeGeometry(shape, {
			depth,
			bevelEnabled: false,
			UVGenerator: {
				generateTopUV: (_, v, a, b, c) => [
					a,
					b,
					c
				].map((i) => new THREE.Vector2(grain(v, i), across(v, i))),
				generateSideWallUV: (_, v, a, b, c, d) => [
					a,
					b,
					c,
					d
				].map((i) => new THREE.Vector2(grain(v, i), v[3 * i + 2]))
			}
		});
		const mesh = new THREE.Mesh(geometry, mats.timber);
		mesh.matrixAutoUpdate = false;
		const tangent = new THREE.Vector3().setFromMatrixColumn(panel.matrix, 0), vertical = new THREE.Vector3().setFromMatrixColumn(panel.matrix, 1);
		const normal = space.n.clone().multiplyScalar(depth / Math.fround(depth));
		const origin = new THREE.Vector3().setFromMatrixPosition(panel.matrix).addScaledVector(space.n, (panelDepth - depth) / 2);
		mesh.matrix.makeBasis(tangent, vertical, normal).setPosition(origin);
		mesh.matrix.decompose(mesh.position, mesh.quaternion, mesh.scale);
		mesh.matrixWorldNeedsUpdate = true;
		kit.add(mesh, {
			kind: "strebe",
			pattern: style,
			label: "Rautenbrüstung",
			wallId,
			floorIdx,
			bay
		});
	}
}
function buildWallStorey(o) {
	const { kit, space, length, storyH, bays, timber, mats, style, floorIdx, wallId } = o;
	if (Object.hasOwn(o, "actualEntranceSillSeat") && typeof o.actualEntranceSillSeat !== "boolean") throw new Error("Actual entrance sill-seat authoring must be an explicit boolean");
	if (Object.hasOwn(o, "mainHouseWallInfillSourceFrames") && typeof o.mainHouseWallInfillSourceFrames !== "boolean") throw new Error("Main-house wall infill source-frame option must be an explicit boolean");
	if (Object.hasOwn(o, "mainHouseUpperWallCardinalBeamSources") && typeof o.mainHouseUpperWallCardinalBeamSources !== "boolean") throw new Error("Main-house upper-wall cardinal source option must be an explicit boolean");
	const mainHouseUpperWallCardinalScopeEnabled = o.mainHouseUpperWallCardinalBeamSources === true && kit?.mainHouseUpperWallCardinalBeamSources === true && floorIdx === 1 && MAIN_HOUSE_WALL_IDS.has(wallId) && !isMasonryWall(o.material, style) && ![
		"oriel",
		"dormer",
		"turret",
		"roof",
		"annexRoof"
	].some((key) => o[key] === true);
	const wallBeam = (a, b, w, h, material, data = {}, upHint = null) => {
		const scoped = mainHouseUpperWallCardinalScopeEnabled && isEndpointAnchoredCardinalBeam(a, b, upHint) ? {
			...data,
			mainHouseUpperWallCardinalSourceScope: MAIN_HOUSE_UPPER_WALL_CARDINAL_SOURCE_SCOPE
		} : data;
		return kit.beam(a, b, w, h, material, scoped, upHint);
	};
	const sourceFrameTimberInfill = o.mainHouseWallInfillSourceFrames === true && (floorIdx === 0 || floorIdx === 1) && o.material !== "stone" && style !== "stein_bogen";
	const t = timber;
	const innerT = t * .96;
	const asym = o.asym || 0;
	const posts = [];
	const doorBay = o.doorBay ?? -1;
	const actualEntranceSillSeat = o.actualEntranceSillSeat === true && floorIdx === 0 && wallId === "front";
	const actualEntranceSillSources = [];
	if (o.material === "stone" || style === "stein_bogen") {
		buildMasonryStorey(o, 0, storyH);
		return;
	}
	const swMat = mats.timber;
	const minimumLapRest = .04, webReserve = .001;
	const sillHeight = Math.max(t, .082);
	const sillSection = sillHeight > t ? {
		label: `Außenschwelle ${(t * 1e3).toLocaleString("de-DE", { maximumFractionDigits: 2 })} × ${sillHeight * 1e3} mm · ${sillHeight * 500} mm Restholz je Eckblatt`,
		sillCornerSection: {
			requestedTimberM: t,
			widthM: t,
			heightM: sillHeight,
			minimumRestM: minimumLapRest,
			machiningReservePerWebM: webReserve
		}
	} : {};
	const clearOrielSpans = [];
	for (let i = 0; i < bays; i++) if (o.openBays?.get(i) === "center" || ["oriel", "turret"].includes(o.openBays?.get(i)?.kind)) {
		const cl = cellX(i, bays, length, asym), cr = cellX(i + 1, bays, length, asym);
		const p = o.openBays.get(i)?.kind === "turret" ? o.openBays.get(i) : o.openBays.get(i)?.opening ?? orielWallOpening(cl, cr - cl, t, storyH);
		if (p.clearX1 > p.clearX0) clearOrielSpans.push(p);
	}
	let sillStart = -(o.swellExtendL || 0);
	for (const p of [...clearOrielSpans, {
		clearX0: length + (o.swellExtendR || 0),
		clearX1: length
	}]) {
		if (p.clearX0 > sillStart) {
			const sill = wallBeam(space.toWorld(sillStart, sillHeight / 2, 0), space.toWorld(p.clearX0, sillHeight / 2, 0), t, sillHeight, swMat, {
				kind: floorIdx === 0 ? "schwelle" : "saumschwelle",
				wallId,
				floorIdx,
				...sillSection
			});
			if (actualEntranceSillSeat && sill?.isMesh) actualEntranceSillSources.push(sill);
		}
		sillStart = p.clearX1;
	}
	wallBeam(space.toWorld(0, storyH - t / 2, 0), space.toWorld(length, storyH - t / 2, 0), t, t, swMat, {
		kind: "raehm",
		wallId,
		floorIdx
	});
	const yBot = sillHeight, yTop = storyH - t;
	const innerH = yTop - yBot;
	for (let i = 0; i <= bays; i++) posts.push(cellX(i, bays, length, asym));
	if (isMasonryWall(o.material, style)) {
		buildMasonryStorey(o, yBot, yTop);
		return;
	}
	for (let i = 0; i <= bays; i++) {
		const isCorner = i === 0 || i === bays;
		const kind = isCorner ? o.cornerKind || "eckstaender" : "staender";
		const w = isCorner ? t * 1.15 : t;
		if (isCorner && o.openSides && (i === 0 && o.openSides.left || i === bays && o.openSides.right)) continue;
		const a = space.toWorld(posts[i], yBot, 0), b = space.toWorld(posts[i], yTop, 0);
		const key = isCorner && o.cornerPosts ? [
			floorIdx,
			kind,
			w,
			...a,
			...b
		].map((v) => typeof v === "number" ? v.toFixed(6) : v).join("|") : null;
		const existing = key && o.cornerPosts.get(key);
		if (existing) {
			if (!existing.userData.wallIds.includes(wallId)) {
				existing.userData.wallIds.push(wallId);
				kit.registerExactCardinalSharedPostWallId(existing, wallId);
			}
		} else {
			const post = wallBeam(a, b, w, w, mats.timber, {
				kind,
				wallId,
				floorIdx,
				bay: i,
				...key ? { wallIds: [wallId] } : {}
			});
			if (key) o.cornerPosts.set(key, post);
		}
	}
	const bracedBays = /* @__PURE__ */ new Set();
	const strutBays = /* @__PURE__ */ new Set();
	if (bays >= 2) {
		const ends = bays >= 3 ? [0, bays - 1] : [0];
		const hasRealBrace = (patternSegments(style, 1, 1).timbers || []).some((sg) => sg.kind === "d" && Math.abs(sg.y2 - sg.y1) > .55 && Math.abs(sg.x2 - sg.x1) > .25);
		for (const originBay of ends) {
			if (originBay === doorBay) continue;
			const isLeft = originBay === 0, relocated = o.openBays?.get(originBay)?.kind === "turret";
			let bi = originBay;
			if (relocated) {
				bi = Array.from({ length: Math.max(0, bays - 2) }, (_, i) => isLeft ? i + 1 : bays - 2 - i).find((i) => i !== doorBay && !o.openBays?.has(i));
				if (bi === void 0) {
					(kit.group.userData.constructionIssues ??= []).push("Turmdurchgang: kein geschlossenes Nachbarfeld für die Ersatz-Aussteifung.");
					continue;
				}
			}
			bracedBays.add(bi);
			if (hasRealBrace && !relocated) continue;
			const run = Math.min(innerH / Math.tan(72 * Math.PI / 180), (posts[bi + 1] - posts[bi]) * .92);
			const corner = isLeft ? posts[bi] : posts[bi + 1];
			const foot = isLeft ? corner + run : corner - run;
			strutBays.add(bi);
			wallBeam(space.toWorld(foot, yBot, 0), space.toWorld(corner, yBot + innerH * .98, 0), innerT * .92, t * .95, mats.timber, {
				kind: "strebe",
				label: relocated ? "Versetzte Wandstrebe" : "Eckstrebe",
				wallId,
				floorIdx,
				bay: bi,
				braceFromBay: originBay
			}, [
				space.n.x,
				0,
				space.n.z
			]);
			const rY = yBot + innerH * .5;
			const rA = posts[bi], rB = posts[bi + 1];
			if (Math.abs(rB - rA) > t * 1.2) wallBeam(space.toWorld(rA, rY, 0), space.toWorld(rB, rY, 0), innerT * .9, t * .85, mats.timber, {
				kind: "riegel",
				wallId,
				floorIdx,
				bay: bi,
				noPick: true
			}, [
				space.n.x,
				0,
				space.n.z
			]);
		}
	}
	const latticeWindows = planLatticeWindows(o, posts, bracedBays, yBot, innerH);
	for (let i = 0; i < bays; i++) {
		const cl = posts[i];
		const cw = posts[i + 1] - cl;
		const isDoorBay = i === doorBay && o.door && o.door.type !== "none";
		const panelMat = o.material === "brick" ? mats.brick : o.material === "plaster2" ? mats.plaster2 : mats.plaster;
		const turretPassage = o.openBays?.get(i);
		if (turretPassage?.kind === "turret") {
			const p = turretPassage, top = p.y0 + p.height;
			const roughX0 = Math.min(p.clearX0, p.jambCenter - p.jambWidth / 2);
			const roughX1 = Math.max(p.clearX1, p.jambCenter + p.jambWidth / 2);
			panelWithHoles(kit, space, {
				cl,
				yBot: p.y0,
				cw,
				h: yTop - p.y0,
				depth: t * .62,
				mat: panelMat,
				holes: [{
					wX: roughX0,
					wY: p.y0,
					wW: roughX1 - roughX0,
					wH: p.height + t,
					style: "quadrat"
				}],
				data: {
					kind: "gefach",
					wallId,
					floorIdx,
					bay: i,
					turretPassage: true
				}
			});
			wallBeam(space.toWorld(p.jambCenter, t, 0), space.toWorld(p.jambCenter, top + t / 2, 0), p.jambWidth, t, mats.timber, {
				kind: "staender",
				label: "Turm-Durchgangspfosten",
				wallId,
				floorIdx
			});
			wallBeam(space.toWorld(p.corner, top + t / 2, 0), space.toWorld(p.jambCenter, top + t / 2, 0), t, t, mats.timber, {
				kind: "sturzriegel",
				label: "Turm-Durchgangssturz",
				wallId,
				floorIdx
			});
			const cover = o.walkingOffset;
			if (cover > 0) {
				const bridge = kit.box(0, 0, 0, p.clearX1 - p.clearX0, cover, t * 3.3, mats.planks, {
					kind: "dielen",
					label: "Turm-Durchgangsboden",
					wallId,
					floorIdx,
					turret: true
				});
				bridge.position.set((p.clearX0 + p.clearX1) / 2, cover / 2, -t * .55);
				bridge.applyMatrix4(space.matrixAt(0));
			}
			(kit.group.userData.turretPassages ??= []).push({
				...p,
				floorIdx,
				wallId
			});
			continue;
		}
		if (o.openBays && o.openBays.has(i)) {
			const side0 = o.openBays.get ? o.openBays.get(i) : null;
			const amTurm = side0 === "left" || side0 === "right";
			const orielOpening = side0?.opening ?? orielWallOpening(cl, cw, t, storyH);
			const dW2 = amTurm ? Math.min(cw - t * 1.6, Math.max(.5, (o.turretOverlap ?? .72) - t * .6)) : orielOpening.width;
			const dH2 = amTurm ? Math.min(innerH - t * .8, 2) : orielOpening.height;
			const side = side0;
			let dX = amTurm ? cl + (cw - dW2) / 2 : orielOpening.x;
			if (side === "left") dX = cl + t * .3;
			else if (side === "right") dX = cl + cw - dW2 - t * .3;
			const hole = {
				wX: dX,
				wY: yBot,
				wW: dW2,
				wH: dH2,
				style: "quadrat"
			};
			panelWithHoles(kit, space, {
				cl,
				yBot,
				cw,
				h: innerH,
				depth: t * .62,
				mat: panelMat,
				holes: [hole],
				data: {
					kind: "gefach",
					wallId,
					floorIdx,
					bay: i
				}
			});
			wallBeam(space.toWorld(dX - t * .35, yBot + dH2, 0), space.toWorld(dX + dW2 + t * .35, yBot + dH2, 0), t * .9, t, mats.timber, {
				kind: "sturzriegel",
				label: "Durchgang",
				wallId,
				floorIdx,
				bay: i
			});
			for (const px of [dX, dX + dW2]) wallBeam(space.toWorld(px, yBot, 0), space.toWorld(px, yBot + dH2, 0), t * .7, t * .7, mats.timber, {
				kind: "staender",
				label: "Durchgangspfosten",
				wallId,
				floorIdx,
				bay: i,
				noPick: true
			});
			if (!amTurm && orielOpening.clearX1 > orielOpening.clearX0) {
				const cover = o.walkingOffset ?? .035;
				const bridge = kit.box(0, 0, 0, orielOpening.clearX1 - orielOpening.clearX0, cover, t * 2.2, mats.planks, {
					kind: "dielen",
					label: "Erker-Durchgangsboden",
					wallId,
					floorIdx,
					oriel: true
				});
				bridge.position.set((orielOpening.clearX0 + orielOpening.clearX1) / 2, cover / 2, -t * 1.1);
				const wallFrame = space.matrixAt(0);
				bridge.applyMatrix4(wallFrame);
				bridge.userData.orielPassageBridge = {
					version: 1,
					source: "walls.js buildWallStorey named Oriel passage opening",
					floorIdx,
					wallId,
					clearX0: orielOpening.clearX0,
					clearX1: orielOpening.clearX1,
					innerPlaneOffset: -t * 2.2,
					cover,
					wallFrame: wallFrame.elements.slice()
				};
			}
			if (amTurm) {
				const leaf = kit.box(0, 0, 0, dW2, dH2, .05, mats.door, {
					kind: "tuer",
					label: "Anbau-Tür",
					wallId,
					floorIdx,
					bay: i
				});
				const cq = space.toWorld(dX + dW2 / 2, yBot + dH2 / 2, -t * .12);
				leaf.position.set(cq[0], cq[1], cq[2]);
				leaf.quaternion.setFromRotationMatrix(space.matrixAt(0));
			}
			continue;
		}
		const lattice = latticeWindows?.get(i);
		let winParams = lattice?.params ?? null, winRect = winParams?.rect ?? null;
		const wd = o.windows;
		if (!latticeWindows && !isDoorBay && !bracedBays.has(i) && wd && wd.dens > 0 && !DECORATED_STYLES.includes(style)) {
			const seed = wd.seedBase + i * 7.13 + floorIdx * 3.7;
			if (pseudoRandom(seed, floorIdx + 1) < wd.dens) {
				const winH = LOWWIN_STYLES.includes(style) || style === "bogenfries" ? innerH * .45 : innerH;
				winParams = {
					cl,
					cw,
					yBot: style === "bogenfries" ? yBot : yBot + (innerH - winH),
					zoneH: winH,
					timber: t,
					mats,
					win: wd,
					wallId,
					floorIdx,
					bay: i,
					seed,
					fitTimberWindowStock: MAIN_HOUSE_WALL_IDS.has(wallId)
				};
				winRect = clearWindowOfInteriorPosts(computeWindowRect(winParams), winParams, o.masonryInnerStations);
				if (winRect) winParams.rect = winRect;
				else winParams = null;
			}
		}
		let oberParams = null, oberRect = null;
		if (winRect && innerH > 3.2 && !winRect.isFlat) {
			const oberH = Math.min(.8, winRect.wH * .6);
			const oberY = winRect.wY + winRect.wH + Math.max(.4, t * 2.2);
			if (oberY + oberH < yBot + innerH - t * 1.4) {
				oberRect = {
					wX: winRect.wX,
					wY: oberY,
					wW: winRect.wW,
					wH: oberH,
					style: winRect.style,
					isFlat: true
				};
				oberParams = {
					...winParams,
					rect: oberRect,
					win: {
						...wd,
						shutters: "keine"
					},
					seed: winParams.seed * 1.7 + 3
				};
			}
		}
		let doorRect = null, doorOpening = null;
		if (isDoorBay) {
			doorOpening = wallDoorOpening(o.door, cl, cw, innerH, t, i, bays);
			const { dX, dW, dH } = doorOpening;
			doorRect = {
				wX: dX,
				wY: yBot,
				wW: dW,
				wH: dH,
				style: o.door.type === "rundbogen" ? "rundbogen" : "quadrat"
			};
		}
		const latticeProfile = lattice ? latticeParapetProfile(lattice) : null, panelDepth = t * .62;
		const panel = panelWithHoles(kit, space, {
			cl,
			yBot,
			cw,
			h: innerH,
			depth: panelDepth,
			mat: panelMat,
			latticeProfile,
			holes: [
				winRect,
				oberRect,
				doorRect
			].filter(Boolean),
			data: {
				kind: "gefach",
				wallId,
				floorIdx,
				bay: i
			},
			mainHouseWallInfillSourceFrames: sourceFrameTimberInfill
		});
		if (isDoorBay) {
			addDoor(kit, space, {
				cl,
				cw,
				yBot,
				storyH: innerH,
				timber: t,
				mats,
				door: o.door,
				wallId,
				floorIdx,
				sockelH: o.sockelH,
				opening: doorOpening,
				actualEntranceSillSeat,
				actualEntranceSillSources
			});
			continue;
		}
		if (lattice) addLatticeParapet(kit, space, style, lattice, latticeProfile, panel, panelDepth);
		else if (style !== "skelett" && style !== "stein_bogen" && !strutBays.has(i)) {
			let segStyle = style, segCw = cw, segCl = cl;
			if (style === "hessenmann") {
				segStyle = "wilder_mann";
				const yR = yBot + innerH * .42;
				wallBeam(space.toWorld(cl + t * .3, yR, 0), space.toWorld(cl + cw - t * .3, yR, 0), t * .9, t * .85, mats.timber, {
					kind: "bruestungsriegel",
					label: "Brüstungsriegel",
					wallId,
					floorIdx,
					bay: i,
					noPick: true
				});
			}
			const avoidTop = oberRect ? oberRect.wY + oberRect.wH : winRect ? winRect.wY + winRect.wH : 0;
			const avoid = winRect ? {
				x0: winRect.wX - t * .3,
				y0: winRect.wY - t * .3,
				x1: winRect.wX + winRect.wW + t * .3,
				y1: avoidTop + t * .3
			} : null;
			placePattern(kit, space, segStyle, segCl, yBot, segCw, innerH, t, innerT, mats, {
				wallId,
				floorIdx,
				bay: i
			}, {
				...o,
				avoid
			});
		}
		if (winParams) addWindow(kit, space, winParams);
		if (oberParams) addWindow(kit, space, oberParams);
	}
}
function wallDoorOpening({ type, frame, overheadDecor, innerGirderStations = [] }, cl, cw, storyH, timber, bay, bays, stoneWall = false) {
	let { dW, dH } = computeDoorSize(type, cw, storyH);
	if (stoneWall && frame === "stein") dH = Math.max(.2, Math.min(dH, storyH - timber * 1.15));
	if (type === "doppeltor" || type === "rundbogen") {
		const leaf = computeDoorLeafPlan({
			dW,
			dH,
			timber,
			frame,
			stoneWall
		});
		const free = leaf.depth + leaf.gap - leaf.x;
		const corbel = overheadDecor && !["none", "schiffskehle"].includes(overheadDecor);
		const girder = Math.max(0, ...innerGirderStations.map((x) => timber * .625 + cw / 2 - Math.abs(x - cl - cw / 2)));
		const inset = (corner) => {
			const post = corner ? timber * (stoneWall ? .675 : .575) : corbel ? timber / 2 : 0;
			return Math.max(.04, Math.max(post, girder) + free);
		};
		const left = inset(bay === 0), right = inset(bay === bays - 1);
		const width = bay > 0 && bay < bays - 1 ? Math.min(dW, cw - 2 * Math.max(left, right)) : Math.min(dW, cw - left - right);
		const clear = width - (frame === "stein" || stoneWall ? 0 : timber * .9);
		const loss = type === "rundbogen" ? width / 2 - Math.sqrt(Math.max(0, (width / 2) ** 2 - .09)) : 0;
		if (clear >= .6 && dH - Math.max(loss, frame === "stein" || stoneWall ? 0 : timber * .475) >= 1.9) return {
			dX: cl + Math.max(left, Math.min((cw - width) / 2, cw - right - width)),
			dW: width,
			dH
		};
	}
	if (bay > 0 && bay < bays - 1) return {
		dX: cl + (cw - dW) / 2,
		dW,
		dH
	};
	const { depth, gap } = computeDoorLeafPlan({
		dW,
		dH,
		timber,
		frame,
		stoneWall
	});
	const cornerInset = timber * (stoneWall ? .675 : .575) + depth + gap;
	const start = bay === 0 ? cornerInset : .04, end = bay === bays - 1 ? cornerInset : .04;
	const width = Math.min(dW, cw - start - end);
	return {
		dX: cl + Math.max(start, Math.min((cw - width) / 2, cw - end - width)),
		dW: width,
		dH
	};
}
function panelWithHoles(kit, space, { cl, yBot, cw, h, depth, mat, holes, data, mainHouseWallInfillSourceFrames = false, latticeProfile = null }) {
	if (typeof mainHouseWallInfillSourceFrames !== "boolean") throw new Error("Wall infill source-frame panel option must be an explicit boolean");
	const shape = new THREE.Shape();
	const bottomNotches = latticeProfile ? [latticeProfile.notch] : [];
	for (const r of holes || []) {
		const hp = new THREE.Path();
		const bx = r.wX - cl, by = Math.max(0, r.wY - yBot);
		const wwH = r.wH, wwW = r.wW;
		const profile = r.isFlat !== void 0 ? curvedWindowProfile(r) : null;
		if (profile) {
			const points = profile.outline;
			hp.moveTo(points[0].x - cl, points[0].y - yBot);
			for (const p of points.slice(1)) hp.lineTo(p.x - cl, p.y - yBot);
		} else if (r.style === "rundbogen") {
			const rr = wwW / 2, sH = wwH - rr;
			hp.moveTo(bx, by);
			hp.lineTo(bx + wwW, by);
			hp.lineTo(bx + wwW, by + sH);
			hp.absarc(bx + rr, by + sH, rr, 0, Math.PI, false);
			hp.lineTo(bx, by);
		} else if (r.style === "spitzbogen") {
			const rr = wwW / 2, sH = wwH - rr;
			hp.moveTo(bx, by);
			hp.lineTo(bx + wwW, by);
			hp.lineTo(bx + wwW, by + sH);
			hp.bezierCurveTo(bx + wwW, by + wwH * 1.05, bx + rr * 1.05, by + wwH, bx + rr, by + wwH);
			hp.bezierCurveTo(bx + rr * .95, by + wwH, bx, by + wwH * 1.05, bx, by + sH);
			hp.lineTo(bx, by);
		} else if (r.style === "flachbogen") {
			const rr = wwW / 2, fH = wwH - rr * .4;
			hp.moveTo(bx, by);
			hp.lineTo(bx + wwW, by);
			hp.lineTo(bx + wwW, by + fH);
			hp.absellipse(bx + rr, by + fH, rr, rr * .4, 0, Math.PI, false);
			hp.lineTo(bx, by);
		} else {
			hp.moveTo(bx, by);
			hp.lineTo(bx + wwW, by);
			hp.lineTo(bx + wwW, by + wwH);
			hp.lineTo(bx, by + wwH);
		}
		hp.closePath();
		if (by <= 1e-6) {
			const points = hp.getPoints(28);
			if (points[0].equals(points.at(-1))) points.pop();
			points.shift();
			bottomNotches.push({
				bx,
				points: points.reverse()
			});
		} else shape.holes.push(hp);
	}
	shape.moveTo(0, 0);
	for (const notch of bottomNotches.sort((a, b) => a.bx - b.bx)) {
		shape.lineTo(notch.bx, 0);
		for (const p of notch.points) shape.lineTo(p.x, p.y);
	}
	shape.lineTo(cw, 0);
	shape.lineTo(cw, h);
	shape.lineTo(0, h);
	shape.closePath();
	const geo = new THREE.ExtrudeGeometry(shape, {
		depth,
		bevelEnabled: false,
		curveSegments: 14
	});
	if (latticeProfile) conformHorizontalCapEdges(geo);
	if (!mainHouseWallInfillSourceFrames && !latticeProfile) {
		geo.applyMatrix4(new THREE.Matrix4().makeTranslation(cl, yBot, -depth / 2));
		geo.applyMatrix4(space.matrixAt(0));
		return kit.add(new THREE.Mesh(geo, mat), data);
	}
	if (mainHouseWallInfillSourceFrames && (data?.kind !== "gefach" || !MAIN_HOUSE_WALL_IDS.has(data.wallId) || data.floorIdx !== 0 && data.floorIdx !== 1 || !Number.isInteger(data.bay))) throw new Error("Main-house wall infill source frame received an unsupported panel owner");
	geo.computeBoundingBox();
	const sourceBounds = geo.boundingBox;
	if (!sourceBounds || sourceBounds.min.x !== 0 || sourceBounds.min.y !== 0 || sourceBounds.min.z !== 0 || !(sourceBounds.max.x > 0 && sourceBounds.max.y > 0 && sourceBounds.max.z > 0)) {
		geo.dispose();
		throw new Error("Main-house wall infill source profile must have an exact local zero origin and positive local extents");
	}
	const axisScale = [
		cw / sourceBounds.max.x,
		h / sourceBounds.max.y,
		depth / sourceBounds.max.z
	];
	if (!axisScale.every((value) => Number.isFinite(value) && value > 0)) {
		geo.dispose();
		throw new Error("Main-house wall infill source profile produced an invalid Double axis scale");
	}
	const uAxis = space.u.clone().multiplyScalar(axisScale[0]);
	const yAxis = new THREE.Vector3(0, 1, 0).multiplyScalar(axisScale[1]);
	const nAxis = space.n.clone().multiplyScalar(axisScale[2]);
	const position = space.origin.clone().addScaledVector(space.u, cl).addScaledVector(space.n, -depth / 2);
	position.y = space.origin.y + yBot;
	const matrix = new THREE.Matrix4().makeBasis(uAxis, yAxis, nAxis).setPosition(position);
	const mesh = new THREE.Mesh(geo, mat);
	mesh.matrixAutoUpdate = false;
	mesh.matrix.copy(matrix);
	mesh.matrixWorldNeedsUpdate = true;
	if (!mainHouseWallInfillSourceFrames) return kit.add(mesh, data);
	const frame = {
		schema: WALL_INFILL_SOURCE_SCHEMA,
		scope: WALL_INFILL_SOURCE_SCOPE,
		kind: "gefach",
		floorIdx: data.floorIdx,
		wallId: data.wallId,
		bay: data.bay,
		wallSpace: {
			origin: space.origin.toArray(),
			u: space.u.toArray(),
			n: space.n.toArray()
		},
		matrix: matrix.toArray(),
		axisScale: axisScale.slice(),
		panel: {
			u0: cl,
			u1: cl + cw,
			n0: -depth / 2,
			n1: depth / 2,
			bottom: space.origin.y + yBot,
			top: space.origin.y + yBot + h
		},
		profile: {
			cl,
			yBot,
			cw,
			h,
			depth
		},
		source: "local ExtrudeGeometry XY profile + nominal WallSpace Double pose"
	};
	const taggedData = {
		...data,
		wallInfillSourceFrame: frame
	};
	const legacyWorldPositions = legacyWorldBakedPositions(geo, space, cl, yBot, depth);
	kit.add(mesh, taggedData);
	mesh.updateWorldMatrix(true, false);
	const registry = wallInfillSourceRegistries.get(kit.group) ?? [];
	registry.push({
		mesh,
		parent: kit.group,
		owner: `${data.wallId}/floor${data.floorIdx}/bay${data.bay}`,
		frame: {
			...frame,
			origin: frame.wallSpace.origin,
			u: frame.wallSpace.u,
			n: frame.wallSpace.n
		},
		panel: frame.panel,
		markerFingerprint: JSON.stringify(frame),
		userDataFingerprint: sourceSemanticFingerprint(mesh.userData),
		matrix: mesh.matrix.toArray(),
		matrixWorld: mesh.matrixWorld.toArray(),
		geometry: captureGeometry(geo),
		material: materialPbrSnapshot(mesh.material),
		legacyWorldPositions
	});
	wallInfillSourceRegistries.set(kit.group, registry);
	return mesh;
}
function placePattern(kit, space, style, cl, yBot, cw, sh, t, innerT, mats, meta, o = {}) {
	const { timbers, pre, post } = patternSegments(style, cw, sh);
	const avoid = o.avoid || null;
	const hitsAvoid = (x1, y1, x2, y2) => {
		if (!avoid) return false;
		const ax1 = cl + x1, ay1 = yBot + y1, ax2 = cl + x2, ay2 = yBot + y2;
		const minX = Math.min(ax1, ax2), maxX = Math.max(ax1, ax2);
		const minY = Math.min(ay1, ay2), maxY = Math.max(ay1, ay2);
		if (maxX < avoid.x0 || minX > avoid.x1 || maxY < avoid.y0 || minY > avoid.y1) return false;
		for (let k = 0; k <= 10; k++) {
			const px = ax1 + (ax2 - ax1) * k / 10, py = ay1 + (ay2 - ay1) * k / 10;
			if (px >= avoid.x0 && px <= avoid.x1 && py >= avoid.y0 && py <= avoid.y1) return true;
		}
		return false;
	};
	const applique = (pre || []).concat(post || []);
	if (applique.length) {
		const bd = .028;
		const off = t * .31 + .006 + bd;
		for (const el of applique) if (el.type === "arc" || el.type === "poly") {
			const shp = new THREE.Shape();
			if (el.type === "arc") {
				shp.moveTo(el.x, el.y);
				shp.absarc(el.x, el.y, el.r, el.a0, el.a1, false);
				shp.lineTo(el.x, el.y);
			} else el.points.forEach((q, i2) => i2 ? shp.lineTo(q.x, q.y) : shp.moveTo(q.x, q.y));
			shp.closePath();
			const geo = new THREE.ExtrudeGeometry(shp, {
				depth: bd,
				bevelEnabled: false,
				curveSegments: 14
			});
			geo.applyMatrix4(new THREE.Matrix4().makeTranslation(cl, yBot, off - bd));
			geo.applyMatrix4(space.matrixAt(0));
			kit.add(new THREE.Mesh(geo, mats.timber), {
				kind: "zierbrett",
				label: "Aufgeblatteter Zierfaecher",
				...meta
			});
		} else if (el.type === "carving") kit.beam(space.toWorld(cl + el.x1, yBot + el.y1, off + .004), space.toWorld(cl + el.x2, yBot + el.y2, off + .004), .012, Math.max(.018, t * .13 * (el.w || 1)), mats.timberDark, {
			kind: "zierbrett",
			label: "Schnitzrille",
			noPick: true,
			...meta
		}, [
			space.n.x,
			0,
			space.n.z
		]);
	}
	const tol = t * .62;
	const onEdge = (x, y) => x < tol || x > cw - tol || y < tol || y > sh - tol;
	const distToSeg = (px, py, s) => {
		const dx = s.x2 - s.x1, dy = s.y2 - s.y1;
		const len2 = dx * dx + dy * dy;
		if (len2 < 1e-8) return Math.hypot(px - s.x1, py - s.y1);
		let u = ((px - s.x1) * dx + (py - s.y1) * dy) / len2;
		u = Math.max(0, Math.min(1, u));
		return Math.hypot(px - (s.x1 + u * dx), py - (s.y1 + u * dy));
	};
	const anchored = (px, py, self) => {
		if (onEdge(px, py)) return true;
		for (const s2 of timbers) {
			if (s2 === self) continue;
			if (distToSeg(px, py, s2) < tol) return true;
		}
		return false;
	};
	for (const s of timbers) {
		if (hitsAvoid(s.x1, s.y1, s.x2, s.y2)) continue;
		const isApplique = !(anchored(s.x1, s.y1, s) && anchored(s.x2, s.y2, s));
		const depthMul = isApplique ? .42 : 1;
		const offN = isApplique ? t * .33 : 0;
		const w = t * Math.min(s.w, 2.6) * .92;
		const depth = (s.layer === "frame" ? t : innerT) * depthMul;
		const data = {
			kind: s.kind === "h" ? "riegel" : s.kind === "v" ? "staender" : classifyDiag(s, cw, sh),
			wallId: meta.wallId,
			floorIdx: meta.floorIdx,
			bay: meta.bay,
			pattern: style
		};
		if (isApplique) data.label = "Aufgeblattetes Zierholz";
		if (s.curve) kit.curvedBeam(space.toWorld(cl + s.x1, yBot + s.y1, offN), space.toWorld(cl + s.curve.cx1, yBot + s.curve.cy1, offN), space.toWorld(cl + s.curve.cx2, yBot + s.curve.cy2, offN), space.toWorld(cl + s.x2, yBot + s.y2, offN), depth * .94, w, mats.timber, data);
		else {
			let x1 = s.x1, x2 = s.x2, y1 = s.y1, y2 = s.y2;
			if (s.kind === "h") {
				if (x1 <= .001) x1 += t / 2;
				if (x2 >= cw - .001) x2 -= t / 2;
			}
			kit.beam(space.toWorld(cl + x1, yBot + y1, offN), space.toWorld(cl + x2, yBot + y2, offN), depth * .97, w, mats.timber, data, [
				space.n.x,
				0,
				space.n.z
			]);
		}
	}
	for (const p of pre) if (p.type === "arc") {
		const shape = new THREE.Shape();
		shape.moveTo(p.x, p.y);
		shape.absarc(p.x, p.y, p.r, p.a0, p.a1, false);
		shape.closePath();
		placeShape(kit, space, shape, cl, yBot, t * .9, mats.timber, {
			...meta,
			kind: "zierform"
		});
	} else if (p.type === "poly") {
		const shape = new THREE.Shape();
		shape.moveTo(p.points[0].x, p.points[0].y);
		for (let i = 1; i < p.points.length; i++) shape.lineTo(p.points[i].x, p.points[i].y);
		shape.closePath();
		placeShape(kit, space, shape, cl, yBot, t * .9, mats.timber, {
			...meta,
			kind: "zierform"
		});
	} else if (p.type === "path") placeShape(kit, space, pathToShape(p.path), cl, yBot, t * .9, mats.timber, {
		...meta,
		kind: "zierform"
	});
	else if (p.type === "carving") kit.beam(space.toWorld(cl + p.x1, yBot + p.y1, t * .47), space.toWorld(cl + p.x2, yBot + p.y2, t * .47), t * .5, t * p.w * .5, mats.plaster, {
		...meta,
		kind: "zierform",
		noShadow: true
	});
	for (const p of post) if (p.type === "negative_ellipse") {
		const seg = 26;
		const shape = new THREE.Shape();
		shape.absellipse(0, 0, p.rx, p.ry, 0, Math.PI * 2);
		space.matrixAt(t * .06);
		new THREE.Matrix4().makeTranslation(space.u.x * (cl + p.x) + 0 * p.y, p.y + yBot, space.u.z * (cl + p.x));
		const geo = new THREE.ShapeGeometry(shape, seg);
		geo.applyMatrix4(new THREE.Matrix4().makeTranslation(cl + p.x, yBot + p.y, 0));
		geo.applyMatrix4(space.matrixAt(t * .33));
		const m = new THREE.Mesh(geo, mats.plaster);
		kit.add(m, {
			...meta,
			kind: "zierform",
			noShadow: true,
			noPick: true
		});
		const ringShape = new THREE.Shape();
		ringShape.absellipse(0, 0, p.rx, p.ry, 0, Math.PI * 2);
		const hole = new THREE.Path();
		hole.absellipse(0, 0, p.rx * .86, p.ry * .86, 0, Math.PI * 2);
		ringShape.holes.push(hole);
		const rgeo = new THREE.ExtrudeGeometry(ringShape, {
			depth: t * .18,
			bevelEnabled: false,
			curveSegments: seg
		});
		rgeo.applyMatrix4(new THREE.Matrix4().makeTranslation(cl + p.x, yBot + p.y, 0));
		rgeo.applyMatrix4(space.matrixAt(t * .3));
		kit.add(new THREE.Mesh(rgeo, mats.timber), {
			...meta,
			kind: "zierform"
		});
	}
}
function placeShape(kit, space, shape, cl, yBot, depth, mat, data) {
	const geo = new THREE.ExtrudeGeometry(shape, {
		depth,
		bevelEnabled: false,
		curveSegments: 14
	});
	geo.applyMatrix4(new THREE.Matrix4().makeTranslation(cl, yBot, -depth / 2));
	geo.applyMatrix4(space.matrixAt(0));
	kit.add(new THREE.Mesh(geo, mat), data);
}
function pathToShape(path) {
	const s = new THREE.Shape();
	for (const c of path) if (c.type === "M") s.moveTo(c.x, c.y);
	else if (c.type === "L") s.lineTo(c.x, c.y);
	else if (c.type === "B") s.bezierCurveTo(c.cx1, c.cy1, c.cx2, c.cy2, c.x, c.y);
	s.closePath();
	return s;
}
function classifyDiag(s, cw, sh) {
	const dx = Math.abs(s.x2 - s.x1), dy = Math.abs(s.y2 - s.y1);
	if (Math.hypot(dx, dy) > Math.hypot(cw, sh) * .7) return "strebe";
	if (Math.min(s.y1, s.y2) < sh * .2 && dy < sh * .45) return "fussband";
	if (Math.max(s.y1, s.y2) > sh * .8 && dy < sh * .45) return "kopfband";
	return "strebe";
}
function conformHorizontalCapEdges(geometry) {
	const position = geometry.getAttribute("position");
	const rows = /* @__PURE__ */ new Map(), caps = [];
	for (let start = 0; start < position.count; start += 3) {
		const z = position.getZ(start);
		if (position.getZ(start + 1) !== z || position.getZ(start + 2) !== z) continue;
		caps.push(start);
		for (let vertex = start; vertex < start + 3; vertex++) {
			const key = z + "," + position.getY(vertex);
			if (!rows.has(key)) rows.set(key, /* @__PURE__ */ new Map());
			rows.get(key).set(position.getX(vertex), vertex);
		}
	}
	const replacements = /* @__PURE__ */ new Map();
	for (const start of caps) for (let edge = 0; edge < 3; edge++) {
		const a = start + edge, b = start + (edge + 1) % 3, c = start + (edge + 2) % 3;
		const y = position.getY(a);
		if (position.getY(b) !== y) continue;
		const x0 = position.getX(a), x1 = position.getX(b);
		const row = rows.get(position.getZ(a) + "," + y);
		const between = [...row.keys()].filter((x) => x > Math.min(x0, x1) && x < Math.max(x0, x1));
		if (!between.length) continue;
		between.sort((x, y) => x1 > x0 ? x - y : y - x);
		const vertices = [
			a,
			...between.map((x) => row.get(x)),
			b
		], faces = [];
		for (let j = 1; j < vertices.length; j++) faces.push(vertices[j - 1], vertices[j], c);
		replacements.set(start, faces);
	}
	if (!replacements.size) return;
	const indices = [], offsets = /* @__PURE__ */ new Map();
	for (let start = 0; start < position.count; start += 3) {
		offsets.set(start, indices.length);
		indices.push(...replacements.get(start) ?? [
			start,
			start + 1,
			start + 2
		]);
	}
	offsets.set(position.count, indices.length);
	geometry.setIndex(indices);
	for (const group of geometry.groups) {
		const oldEnd = group.start + group.count;
		group.start = offsets.get(group.start);
		group.count = offsets.get(oldEnd) - group.start;
	}
}
function masonryWindow(space, geometry, { rect, profile, sillHeight }, timber, wallDepth) {
	const position = geometry.attributes.position, local = space.matrixAt(0).invert();
	const corner = (x, y) => {
		let distance = Infinity, closest, inner = Infinity, outer = -Infinity;
		for (let i = 0; i < position.count; i++) {
			const point = new THREE.Vector3().fromBufferAttribute(position, i).applyMatrix4(local);
			const delta = Math.hypot(point.x - x, point.y - y);
			if (delta < distance) {
				distance = delta;
				closest = point;
			}
			if (delta <= 2e-6) {
				inner = Math.min(inner, point.z);
				outer = Math.max(outer, point.z);
			}
		}
		if (distance > 2e-6 || outer - inner < wallDepth - 4e-6) throw Error("Die Fensterlaibung fehlt im tatsächlichen Mauerwerk.");
		return {
			x: closest.x,
			y: closest.y,
			inner,
			outer
		};
	};
	const foot = rect.wY - (profile ? sillHeight : 0), head = profile?.crown[0].y ?? rect.wY + rect.wH;
	const lo = corner(rect.wX, foot), hi = corner(rect.wX + rect.wW, head);
	const leftHead = corner(rect.wX, head), rightFoot = corner(rect.wX + rect.wW, foot);
	if (Math.abs(leftHead.x - lo.x) > 2e-6 || Math.abs(rightFoot.x - hi.x) > 2e-6 || Math.abs(leftHead.y - hi.y) > 2e-6 || Math.abs(rightFoot.y - lo.y) > 2e-6) throw Error("Die Laibungsseiten des Fensters sind nicht parallel.");
	const inside = Math.max(lo.inner, rightFoot.inner) + .002, outside = Math.min(lo.outer, rightFoot.outer) + timber * .35;
	return {
		rect: profile ? rect : {
			...rect,
			wX: lo.x,
			wY: lo.y + sillHeight,
			wW: hi.x - lo.x,
			wH: hi.y - lo.y - sillHeight
		},
		masonryReveal: {
			sillHeight,
			sillDepth: outside - inside,
			sillNormal: (outside + inside) / 2
		}
	};
}
function buildMasonryStorey(o, yBot, yTop) {
	const { kit, space, length, storyH, timber: t, mats, wallId, floorIdx } = o;
	const h = storyH;
	if (o.style === "stein_bogen") {
		const arches = Math.max(1, parseInt(o.arches || 4));
		const archType = o.archType || "rund";
		const archW = length / arches;
		const wallShape = new THREE.Shape();
		wallShape.moveTo(0, 0);
		wallShape.lineTo(length, 0);
		wallShape.lineTo(length, h);
		wallShape.lineTo(0, h);
		wallShape.closePath();
		for (let i = 0; i < arches; i++) {
			const cx = (i + .5) * archW, r = archW * .8 / 2;
			const archH = h * .75, sH = archH - r;
			const hole = new THREE.Path();
			hole.moveTo(cx - r, 0);
			hole.lineTo(cx - r, sH);
			if (archType === "spitz") {
				hole.quadraticCurveTo(cx - r, archH * 1.08, cx, archH * 1.18);
				hole.quadraticCurveTo(cx + r, archH * 1.08, cx + r, sH);
			} else if (archType === "korb") hole.absellipse(cx, sH, r, r * .6, Math.PI, 0, true);
			else hole.absarc(cx, sH, r, Math.PI, 0, true);
			hole.lineTo(cx + r, 0);
			hole.closePath();
			wallShape.holes.push(hole);
		}
		const geo = new THREE.ExtrudeGeometry(wallShape, {
			depth: t * 1.6,
			bevelEnabled: false,
			curveSegments: 18
		});
		geo.applyMatrix4(new THREE.Matrix4().makeTranslation(0, 0, -t * .8));
		geo.applyMatrix4(space.matrixAt(0));
		kit.add(new THREE.Mesh(geo, mats.stone), {
			kind: "sockel",
			label: "Arkadengeschoss",
			wallId,
			floorIdx
		});
	} else {
		const wd = o.windows;
		const bays = o.bays;
		const openings = [];
		for (let i = 0; i < bays; i++) {
			const cl = cellX(i, bays, length, o.asym || 0);
			const cw = cellX(i + 1, bays, length, o.asym || 0) - cl;
			if (i === o.doorBay && o.door && o.door.type !== "none") {
				const doorY = floorIdx === 0 ? .04 : 0;
				const opening = wallDoorOpening(o.door, cl, cw, h - doorY, t, i, bays, true), { dX, dW, dH } = opening;
				openings.push({
					door: true,
					cl,
					cw,
					opening,
					rect: {
						wX: dX,
						wY: doorY,
						wW: dW,
						wH: dH,
						style: o.door.type === "rundbogen" ? "rundbogen" : "quadrat"
					}
				});
				continue;
			}
			if (!wd || wd.dens <= 0) continue;
			const seed = wd.seedBase + i * 7.13 + floorIdx * 3.7;
			if (pseudoRandom(seed, floorIdx + 1) >= wd.dens * .8) continue;
			const params = {
				cl,
				cw,
				yBot: h * .25,
				zoneH: h * .55,
				timber: t,
				mats,
				win: wd,
				wallId,
				floorIdx,
				bay: i,
				seed,
				stoneWall: true
			};
			params.rect = computeWindowRect(params);
			if (o.masonryInnerStations?.length) {
				const { wX, wW } = params.rect, rest = .04, half = t / 2 + rest;
				const intrusions = o.masonryInnerStations.filter((u) => u + half > wX && u - half < wX + wW).sort((a, b) => a - b);
				if (intrusions.length) {
					const edges = [
						cl + rest,
						...intrusions.flatMap((u) => [u - half, u + half]),
						cl + cw - rest
					];
					const gaps = [];
					for (let k = 0; k < edges.length; k += 2) if (edges[k + 1] > edges[k]) gaps.push([edges[k], edges[k + 1]]);
					gaps.sort((a, b) => b[1] - b[0] - (a[1] - a[0]));
					if (!gaps.length || gaps[0][1] - gaps[0][0] < .34) continue;
					const [a, b] = gaps[0], width = Math.min(wW, b - a);
					params.rect = {
						...params.rect,
						wX: Math.max(a, Math.min(wX, b - width)),
						wW: width
					};
				}
			}
			const profile = curvedWindowProfile(params.rect);
			const sillHeight = (profile || params.rect.style === "quadrat") && (Math.abs(space.n.x) === 1 || Math.abs(space.n.z) === 1) ? Math.max(.0205, t * .2) : 0;
			openings.push({
				door: false,
				params,
				rect: params.rect,
				profile,
				sillHeight
			});
		}
		const wallT2 = t * 1.35, returnWall = wallId === "left" || wallId === "right";
		const inset = o.closedMasonryPerimeter ? (returnWall ? 1 : -1) * wallT2 / 2 : 0;
		const wallShape2 = new THREE.Shape();
		wallShape2.moveTo(inset, 0);
		for (const op of openings.filter((op) => op.door).sort((a, b) => a.rect.wX - b.rect.wX)) {
			const r = op.rect;
			if (o.door.frame === "stein" && mats.stone) {
				let clearance = Math.min(r.wX - inset, length - inset - r.wX - r.wW, h - r.wY - r.wH);
				for (const other of openings) if (other !== op) {
					const q = other.rect;
					clearance = Math.min(clearance, Math.max(r.wX - q.wX - q.wW, q.wX - r.wX - r.wW));
				}
				const band = Math.min(t * 1.15, clearance - .018);
				if (band > .02) {
					const frame = stonePortalOutline(r, band);
					op.opening.stoneFrame = frame;
					if (r.wY > 0) {
						wallShape2.lineTo(r.wX, 0);
						wallShape2.lineTo(r.wX, r.wY);
					}
					for (const pt of [...frame.perimeter].reverse()) wallShape2.lineTo(pt.x, pt.y);
					if (r.wY > 0) {
						wallShape2.lineTo(r.wX + r.wW, r.wY);
						wallShape2.lineTo(r.wX + r.wW, 0);
					}
					continue;
				}
				(kit.group.userData.constructionIssues ??= []).push("Eingang: neben der Öffnung bleibt zu wenig Mauerwerk für das Steingewände.");
			}
			wallShape2.lineTo(r.wX, 0);
			if (r.style === "rundbogen") {
				const radius = r.wW / 2, shoulder = r.wY + r.wH - radius;
				wallShape2.lineTo(r.wX, shoulder);
				wallShape2.absarc(r.wX + radius, shoulder, radius, Math.PI, 0, true);
			} else {
				wallShape2.lineTo(r.wX, r.wY + r.wH);
				wallShape2.lineTo(r.wX + r.wW, r.wY + r.wH);
			}
			wallShape2.lineTo(r.wX + r.wW, 0);
		}
		wallShape2.lineTo(length - inset, 0);
		wallShape2.lineTo(length - inset, h);
		wallShape2.lineTo(inset, h);
		wallShape2.closePath();
		for (const op of openings) {
			if (op.door) continue;
			const r = op.rect;
			const hp = new THREE.Path();
			const y0 = r.wY - (op.profile ? op.sillHeight : 0);
			hp.moveTo(r.wX, y0);
			hp.lineTo(r.wX + r.wW, y0);
			const profile = op.profile;
			if (profile) for (const p of profile.crown.slice().reverse()) hp.lineTo(p.x, p.y);
			else {
				hp.lineTo(r.wX + r.wW, r.wY + r.wH);
				hp.lineTo(r.wX, r.wY + r.wH);
			}
			hp.closePath();
			wallShape2.holes.push(hp);
		}
		const UVGenerator = masonryRevealUV;
		const geo2 = new THREE.ExtrudeGeometry(wallShape2, {
			depth: wallT2,
			bevelEnabled: false,
			curveSegments: 16,
			UVGenerator
		});
		if ((space.u.x === 0 || space.u.z === 0) && openings.filter((opening) => !opening.door).length > 1) conformHorizontalCapEdges(geo2);
		geo2.applyMatrix4(new THREE.Matrix4().makeTranslation(0, 0, -wallT2 * .5));
		geo2.applyMatrix4(space.matrixAt(0));
		if (o.closedMasonryPerimeter && returnWall) {
			const endBound = (id) => {
				const mesh = kit.group.children.find((part) => part.userData.floorIdx === floorIdx && part.userData.wallId === id && part.userData.label === "Massivgeschoss");
				if (!mesh) throw Error("Für den Mauereckstoß fehlt die tatsächliche Stirnwand.");
				return new THREE.Box3().setFromObject(mesh, true);
			};
			const low = endBound("back").max.z, high = endBound("front").min.z, pos = geo2.attributes.position;
			geo2.computeBoundingBox();
			const before = geo2.boundingBox;
			for (let i = 0; i < pos.count; i++) {
				const z = pos.getZ(i);
				if (z === before.min.z) pos.setZ(i, low);
				else if (z === before.max.z) pos.setZ(i, high);
			}
			geo2.computeBoundingBox();
			geo2.computeBoundingSphere();
		}
		kit.add(new THREE.Mesh(geo2, mats.stone), {
			kind: "sockel",
			label: "Massivgeschoss",
			wallId,
			floorIdx,
			...o.closedMasonryPerimeter ? { masonryBearingWall: true } : {}
		});
		for (const op of openings) if (op.door) addDoor(kit, space, {
			cl: op.cl,
			cw: op.cw,
			yBot: op.rect.wY,
			storyH: h - op.rect.wY,
			timber: t,
			mats,
			door: o.door,
			opening: op.opening,
			wallId,
			floorIdx,
			stoneWall: true,
			wallDepth: wallT2,
			sockelH: o.sockelH,
			sillBack: o.closedMasonryPerimeter && wallId === "front" ? new THREE.Box3().setFromBufferAttribute(geo2.attributes.position).min.z - space.toWorld(0, 0, 0)[2] : void 0,
			actualEntranceSillSeat: o.actualEntranceSillSeat === true
		});
		else addWindow(kit, space, op.sillHeight ? {
			...op.params,
			...masonryWindow(space, geo2, op, t, wallT2)
		} : op.params);
	}
}

//#endregion
export { buildWallStorey, isMasonryWall, panelWithHoles, placePattern };