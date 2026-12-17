import { BuildKit, cellX, isBuildKitBeamWorldUvGeometry, makeWallSpace } from "./kit.js";
import { clipRoofSurfaceAgainstConvexSolids, trimRoofRidgeSheetToCoverProfiles } from "./roofSurfaceOpening.js";
import { openingFromOrielSpan, orielRunSpan, resolveOrielBay } from "./orielPlan.js";
import { partitionTurretFloorCover } from "./turretFloorCover.js";
import { makeInfillArt } from "../three/sgraffito.js";
import { refreshCeilingInfills } from "./ceilingInfill.js";
import { finishEntryStone } from "../three/entryStone.js";
import { oakFinish } from "../three/oakFinish.js";
import { clayRidgeFinish } from "../three/roofFinish.js";
import { brickMaterial, darken, dressedStoneMaterial, glassMaterial, plankMaterial, plasterMaterial, roofTileMaterial, ruggedStoneMaterial, simpleMaterial, stoneMaterial, timberMaterial } from "../three/materials.js";
import { buildWallStorey } from "./walls.js";
import { joistHeight, longitudinalGirderAxes } from "./floorDimensions.js";
import { applyMacroFloorEdges, buildJoistLayer, buildOverhangDecor, slabWithHoles } from "./floors.js";
import { buildGableWall, buildRoofStructure, effectiveOutline, gableOutline } from "./roof.js";
import { TIMBER_PRESETS, deriveDims } from "../core/params.js";
import { planTurretPassage } from "./turretPlan.js";
import { buildCellar, buildChimney, buildExtras, buildInnerWalls, buildSockel, buildStairs, planInnerWallSourceFrames, turretMetrics, turretPlacement } from "./extras.js";
import { buildEgCorners, buildGlobalDecor, buildRuine } from "./decor.js";
import { SCHAU_SHAPES, normalizeConfig } from "../core/validate.js";
import { planCirculation } from "./circulation.js";
import { auditStairHeadroom } from "./stairAudit.js";
import { auditLandings } from "./landingAudit.js";
import { auditDormerThresholdAccess, auditFloorRoutes } from "./routeAudit.js";
import { auditEntrances } from "./entranceAudit.js";
import { setDoorPose } from "./doorPose.js";
import { auditDoorSwing } from "./doorSwingAudit.js";
import { isRoofSkin } from "../three/visibility.js";
import { auditOrielAccess, auditTurretAccess } from "./orielAccess.js";
import { auditAccessGraph } from "./accessGraph.js";
import { applyTurretRimJoints } from "./turretRimJoinery.js";
import { auditTurretFloorCover } from "./turretFloorAudit.js";
import { applyTurretJoistJoints } from "./turretJoinery.js";
import { auditOrielBattenBearings, auditOrielJoists, auditOrielRoofJunction, auditTurretJoists } from "./orielJoistAudit.js";
import { planRoofEndAssembly } from "./roofEndAssembly.js";
import { buildDormer, buildGauben, dormerFacadeWidth, gaubenRoofHoles, planGauben } from "./roofExtras.js";
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

//#region ../src/gen/house.js
const ROOF_ENVELOPE_EDGE_CLEARANCE_M = 2e-6;
function batchStaticMeshes(group) {
	const buckets = /* @__PURE__ */ new Map();
	const keep = [];
	const retiredOwnedBeamGeometries = /* @__PURE__ */ new Set();
	for (const m of group.children) {
		const d = m.userData || {};
		const entrancePart = d.entranceStep === true || d.sourceBoundEntrancePartition === true || d.sourceBoundEntranceStepOwner !== void 0;
		if (!m.isMesh || !d.noPick || d.preserveDoublePose || d.machiningPlan || d.doorMovable || entrancePart || d.label === "Trittstufe" || d.label === "Setzstufe" || m.material?.transparent) {
			keep.push(m);
			continue;
		}
		const key = [
			m.material.uuid,
			d.wallId ?? "",
			(d.wallIds || []).slice().sort().join(","),
			d.floorIdx ?? "",
			d.ceilingOf ?? "",
			d.roof ? "r" : "",
			d.annexRoof ? "ar" : "",
			d.oriel ? "oriel" : "",
			d.gableWall ? "g" : "",
			d.dormer ? "d" : "",
			d.backGable ? "b" : "",
			d.turret ? "t" : "",
			d.doorMovable ? "door" : "",
			isRoofSkin(d) ? "skin" : ""
		].join("|");
		let b = buckets.get(key);
		if (!b) {
			b = {
				material: m.material,
				data: {
					...d,
					label: void 0,
					merged: true
				},
				geos: [],
				originals: []
			};
			buckets.set(key, b);
		}
		b.originals.push(m);
		m.updateMatrix();
		const g = (m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone()).applyMatrix4(m.matrix);
		delete g.attributes.tangent;
		if (!g.attributes.uv && g.attributes.position) g.setAttribute("uv", new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
		b.geos.push(g);
	}
	if (!buckets.size) return;
	group.clear();
	for (const m of keep) group.add(m);
	for (const b of buckets.values()) {
		try {
			const merged = mergeGeometries(b.geos, false);
			if (!merged) group.add(...b.originals);
			else {
				const mesh = new THREE.Mesh(merged, b.material);
				mesh.castShadow = true;
				mesh.receiveShadow = true;
				mesh.userData = b.data;
				group.add(mesh);
				for (const original of b.originals) if (isBuildKitBeamWorldUvGeometry(original.geometry)) retiredOwnedBeamGeometries.add(original.geometry);
			}
		} catch (e) {
			console.warn("[fachgen] merge skip", e.message);
			group.add(...b.originals);
		}
		for (const g of b.geos) g.dispose();
	}
	if (retiredOwnedBeamGeometries.size) {
		const retained = /* @__PURE__ */ new Set();
		group.traverse((mesh) => {
			if (mesh.isMesh) retained.add(mesh.geometry);
		});
		for (const geometry of retiredOwnedBeamGeometries) if (!retained.has(geometry)) geometry.dispose();
	}
}
function overhangDecor(decor, overhang) {
	return overhang > .28 && decor === "none" ? "knaggen" : decor;
}
function authorSillLapSpan(mesh) {
	const d = mesh.userData;
	if (!mesh.isMesh || !["schwelle", "saumschwelle"].includes(d.kind) || d.inner || d.turret || d.oriel || d.gableWall || d.roof || d.dormer || "ceilingOf" in d || ![
		"left",
		"right",
		"front",
		"back"
	].includes(d.wallId) || !d.a || !d.b) return;
	if (mesh.matrixAutoUpdate) mesh.updateMatrix();
	const m = mesh.matrix.elements, p = mesh.geometry.attributes.position;
	const axis = Math.hypot(m[0], m[1], m[2]);
	const xs = Array.from({ length: p.count }, (_, i) => p.getX(i));
	const lo = Math.min(...xs), hi = Math.max(...xs), length = (hi - lo) * axis;
	const inset = Math.hypot(m[8], m[9], m[10]) * (["left", "right"].includes(d.wallId) ? .5 : 1);
	if (!(inset > 0 && inset < length) || xs.some((x) => x !== lo && x !== hi)) return;
	let ratio = length / inset, h0 = 0, h1 = 1, k0 = 1, k1 = 0;
	while (Number.isFinite(ratio)) {
		const whole = Math.floor(ratio), span = whole * h1 + h0, shoulder = whole * k1 + k0;
		if (span > 8388607) return;
		if (Math.abs(length * shoulder / span - inset) <= 1e-10) {
			const units = span / 2 ** Math.ceil(Math.log2(span)), newAxis = length / units;
			const geometry = mesh.geometry.clone(), position = geometry.attributes.position;
			for (let i = 0; i < position.count; i++) position.setX(i, xs[i] === lo ? -units / 2 : units / 2);
			for (let i = 0; i < 3; i++) {
				m[12 + i] += (hi + lo) * m[i] * .5;
				m[i] = m[i] * newAxis / axis;
			}
			geometry.boundingBox = geometry.boundingSphere = null;
			mesh.geometry = geometry;
			mesh.matrixAutoUpdate = false;
			mesh.matrixWorldNeedsUpdate = true;
			d.sillLapSpan = {
				span,
				shoulder,
				units,
				insetM: inset,
				sourceRange: [lo, hi]
			};
			return;
		}
		h0 = h1;
		h1 = span;
		k0 = k1;
		k1 = shoulder;
		ratio = 1 / (ratio - whole);
	}
}
function houseTimberPalette(cfg) {
	const timberColor = cfg.timberPreset === "custom" ? cfg.customTimberColor || "#2d1b15" : TIMBER_PRESETS[cfg.timberPreset] || "#2d1b15";
	const useDefault = cfg.timberPreset === "default";
	return {
		timberColor,
		primary: useDefault ? "#4a352b" : timberColor,
		secondary: useDefault ? "#3d2b22" : darken(timberColor, 14)
	};
}
function buildHouse(cfgRaw, options = {}) {
	if (!options || typeof options !== "object" || Array.isArray(options) || Object.keys(options).some((key) => ![
		"macroRoofEnds",
		"macroFloorEdges",
		"macroTurretAttachment",
		"macroStairGuards",
		"deferTurretTimberJoinery",
		"deferMainTimberJoinery",
		"sharedInnerWallHeads",
		"exactCardinalBeamSources",
		"exactCardinalSharedWallIds",
		"exactPlanarWallBraceSources",
		"sharedXZSourceFrame",
		"turretCeilingCommonDatum",
		"sharedTurretBoundaryRails",
		"orielHorizontalRailBasisSources",
		"orielHorizontalRailBakedSources",
		"mainHouseWallInfillSourceFrames",
		"mainHouseUpperWallCardinalBeamSources",
		"onTurretRoofEnvelopeRecipe",
		"sharedGableWindows",
		"raiseCollarAboveLanding",
		"raiseMansardCollarAboveLanding",
		"returnStairDraft"
	].includes(key)) || [
		"macroRoofEnds",
		"macroFloorEdges",
		"macroTurretAttachment",
		"macroStairGuards",
		"deferTurretTimberJoinery",
		"deferMainTimberJoinery",
		"sharedInnerWallHeads",
		"raiseCollarAboveLanding",
		"raiseMansardCollarAboveLanding",
		"returnStairDraft"
	].some((key) => Object.hasOwn(options, key) && typeof options[key] !== "boolean") || Object.hasOwn(options, "sharedGableWindows") && typeof options.sharedGableWindows !== "boolean" && options.sharedGableWindows !== "back" || Object.hasOwn(options, "exactCardinalBeamSources") && typeof options.exactCardinalBeamSources !== "boolean" || Object.hasOwn(options, "exactCardinalSharedWallIds") && typeof options.exactCardinalSharedWallIds !== "boolean" || options.exactCardinalSharedWallIds === true && options.exactCardinalBeamSources !== true || Object.hasOwn(options, "exactPlanarWallBraceSources") && typeof options.exactPlanarWallBraceSources !== "boolean" || Object.hasOwn(options, "sharedXZSourceFrame") && typeof options.sharedXZSourceFrame !== "boolean" || Object.hasOwn(options, "turretCeilingCommonDatum") && typeof options.turretCeilingCommonDatum !== "boolean" || Object.hasOwn(options, "sharedTurretBoundaryRails") && typeof options.sharedTurretBoundaryRails !== "boolean" || Object.hasOwn(options, "orielHorizontalRailBasisSources") && typeof options.orielHorizontalRailBasisSources !== "boolean" || Object.hasOwn(options, "orielHorizontalRailBakedSources") && typeof options.orielHorizontalRailBakedSources !== "boolean" || Object.hasOwn(options, "mainHouseWallInfillSourceFrames") && typeof options.mainHouseWallInfillSourceFrames !== "boolean" || Object.hasOwn(options, "mainHouseUpperWallCardinalBeamSources") && typeof options.mainHouseUpperWallCardinalBeamSources !== "boolean" || options.orielHorizontalRailBasisSources === true && options.orielHorizontalRailBakedSources === true || Object.hasOwn(options, "onTurretRoofEnvelopeRecipe") && typeof options.onTurretRoofEnvelopeRecipe !== "function") throw new Error("Invalid buildHouse source options");
	const exactCardinalBeamSources = options.exactCardinalBeamSources ?? false;
	const exactCardinalSharedWallIds = options.exactCardinalSharedWallIds ?? false;
	const deferTurretTimberJoinery = options.macroTurretAttachment === true && options.deferTurretTimberJoinery === true;
	const deferMainTimberJoinery = options.deferMainTimberJoinery === true || deferTurretTimberJoinery;
	const exactPlanarWallBraceSources = options.exactPlanarWallBraceSources ?? false;
	const sharedXZSourceFrame = options.sharedXZSourceFrame ?? false;
	const turretCeilingCommonDatum = options.turretCeilingCommonDatum ?? false;
	const orielHorizontalRailBasisSources = options.orielHorizontalRailBasisSources ?? false;
	const orielHorizontalRailBakedSources = options.orielHorizontalRailBakedSources ?? false;
	const mainHouseWallInfillSourceFrames = options.mainHouseWallInfillSourceFrames ?? false;
	const mainHouseUpperWallCardinalBeamSources = options.mainHouseUpperWallCardinalBeamSources ?? false;
	const turretRoofEnvelopeRecipes = [];
	const { cfg, log: regelLog } = normalizeConfig(cfgRaw);
	const kit = new BuildKit({
		exactCardinalBeamSources,
		exactCardinalSharedWallIds,
		exactPlanarWallBraceSources,
		orielHorizontalRailBasisSources,
		orielHorizontalRailBakedSources,
		mainHouseUpperWallCardinalBeamSources
	});
	kit.warp = (parseInt(cfg.warp) || 0) / 50;
	const dims = deriveDims(cfg);
	kit.infillArt = makeInfillArt(cfg, dims);
	const circulation = planCirculation(cfg, dims, { returnStairDraft: options.returnStairDraft === true });
	const stairHole = (_w, _d, fi) => circulation.flights[fi]?.hole ?? null;
	const hasBundWall = cfg.three.interior.enabled && cfg.three.interior.innerWalls !== "none";
	const chimneyHole = cfg.three.interior.enabled && cfg.three.interior.chimney ? {
		x0: -1.28,
		x1: -.8 + .48,
		z0: -dims.depth * .18 - .48,
		z1: -dims.depth * .18 + .48
	} : null;
	const { cols, depthBays, bayW, timber: t, width: W, depth: D, sockelH } = dims;
	const asym = parseFloat(cfg.asym) || 0;
	const { timberColor, primary, secondary } = houseTimberPalette(cfg);
	const mats = {
		timber: timberMaterial(primary),
		timberDark: timberMaterial(secondary),
		plaster: plasterMaterial(cfg.plasterColor),
		plaster2: plasterMaterial(cfg.plasterColor2),
		plasterInner: plasterMaterial(cfg.three.interior.innerPlaster, { inside: true }),
		get brick() {
			return brickMaterial("#c87d6b");
		},
		get stone() {
			return stoneMaterial(cfg.stoneColor);
		},
		entranceStone: [
			0,
			1,
			2
		].map((index) => dressedStoneMaterial(cfg.stoneColor, index)),
		get rugged() {
			return ruggedStoneMaterial(cfg.stoneColor);
		},
		planks: plankMaterial("#b9976a"),
		glass: glassMaterial(cfg.winGlass),
		iron: simpleMaterial("#1c1917", .6),
		door: oakFinish("#8a5a38", { door: true }),
		shutter: plankMaterial(cfg.winShutterColor),
		roofTile: roofTileMaterial(cfg.three.roofTileColor, cfg.three.roofTileStyle),
		ridge: cfg.three.roofTileStyle === "biber" ? clayRidgeFinish(cfg.three.roofTileColor) : simpleMaterial(darken(cfg.three.roofTileColor, 18), .8),
		dormerPlaster: plasterMaterial(cfg.dormerColor),
		turretPlaster: plasterMaterial(cfg.turretColor),
		get turretRoof() {
			return roofTileMaterial(cfg.turretRoofColor, cfg.three.roofTileStyle);
		}
	};
	const winBase = {
		dens: parseInt(cfg.winDens) / 100,
		random: parseInt(cfg.winRandom) / 100,
		style: cfg.winStyle,
		sprossenThick: parseInt(cfg.winSprossenThick) / 100,
		patternScale: parseInt(cfg.winPatternScale) / 100,
		glass: cfg.winGlass,
		shutters: cfg.winShutters,
		shutterMat: mats.shutter,
		frames: !!cfg.winFrame,
		timberColor,
		seedBase: 1
	};
	const resolveSprossen = (seed) => {
		let sp = cfg.winSprossen;
		if (sp === "mix") {
			const r = Math.sin(seed * 12.9898) * 43758.5453 % 1;
			sp = Math.abs(r) < .33 ? "rauten" : Math.abs(r) < .66 ? "butzen" : "halbkreis";
		} else if (sp === "mix_modern") {
			const r = Math.abs(Math.sin(seed * 78.233) * 43758.5453 % 1);
			sp = r < .25 ? "kreuz" : r < .5 ? "steg" : r < .7 ? "quersteg" : r < .85 ? "t_form" : "keine";
		}
		return sp;
	};
	const slopedBase = !cfg.three.cellar.enabled && cfg.sockelStyle === "stein_schraeg";
	if (!cfg.three.cellar.enabled && !slopedBase) buildSockel(kit, {
		cfg,
		dims,
		mats
	});
	const groundMasonry = cfg.floors[0]?.material === "stone" && cfg.floors[0].style !== "stein_bogen" && [
		"left",
		"right",
		"back"
	].every((side) => resolveWallStyle(cfg, side, cfg.floors[0].style) !== "stein_bogen");
	if (cfg.three.interior.enabled && !groundMasonry) {
		const kellerLoch = circulation.cellarFlight?.hole ?? null;
		slabWithHoles(kit, sockelH, W - t, D - t, .04, mats.planks, [kellerLoch], {
			kind: "dielen",
			label: "Erdgeschossboden",
			floorIdx: 0,
			ceilingOf: -1
		});
	}
	if (cfg.three.cellar.enabled) buildCellar(kit, {
		cfg,
		dims,
		mats,
		stairPlan: circulation.cellarFlight,
		macroStairGuards: options.macroStairGuards === true,
		deferMainTimberJoinery
	});
	const floorMeta = [];
	let y = sockelH;
	let prevOh = 0;
	for (let fi = 0; fi < cfg.floors.length; fi++) {
		const f = cfg.floors[fi];
		const fd = dims.floors[fi];
		const oh = fi === 0 ? 0 : fd.overhang;
		const joistGap = fi === 0 ? 0 : joistHeight(t, Math.max(fd.joistGap, t * 1.2));
		let walkingY = sockelH + .04;
		if (fi > 0) {
			const prev = floorMeta[fi - 1];
			const dOh = Math.max(0, oh - prevOh);
			const decorEff = overhangDecor(f.decor, dOh);
			const offeneKonsolen = [
				"knaggen",
				"konsolen",
				"neidkoepfe"
			].includes(decorEff) || String(decorEff).startsWith("stamm_");
			const mainWallBearingLines = deferMainTimberJoinery && exactCardinalBeamSources && hasBundWall ? planInnerWallSourceFrames({
				width: W + oh * 2,
				depth: D + oh * 2,
				timber: t,
				floorIdx: fi,
				holes: [stairHole(W + oh * 2, D + oh * 2, fi), stairHole(W + oh * 2, D + oh * 2, fi - 1)].filter(Boolean),
				headHoles: [stairHole(W + oh * 2, D + oh * 2, fi)].filter(Boolean),
				passages: circulation.passages[fi] || [],
				sharedGirderSupports: options.sharedInnerWallHeads === true
			}).mainWallBearingLines : void 0;
			const layer = buildJoistLayer({
				sharedXZSourceFrame,
				macroFloorEdges: options.macroFloorEdges === true,
				actualSoffitBoundary: deferMainTimberJoinery,
				mainWallBearingLines,
				kit,
				mats,
				timber: t,
				yTop: y,
				floorIdx: fi - 1,
				storeyY0: prev.y0,
				bundWall: hasBundWall,
				chimneyHole,
				widthBot: prev.w,
				depthBot: prev.d,
				widthTop: options.macroFloorEdges === true ? W + oh * 2 : prev.w + dOh * 2,
				depthTop: options.macroFloorEdges === true ? D + oh * 2 : prev.d + dOh * 2,
				overhang: {
					front: dOh,
					back: dOh,
					left: dOh,
					right: dOh
				},
				cols,
				depthBays,
				asym,
				joistGap,
				boards: cfg.three.interior.floorBoards && cfg.three.interior.enabled,
				ceiling: cfg.three.interior.enabled ? cfg.three.interior.ceiling : "offen",
				stairHole: cfg.three.interior.stairs && cfg.three.interior.enabled ? stairHole(prev.w, prev.d, fi - 1) : null,
				soffit: f.decorFill !== "open" && !offeneKonsolen
			});
			walkingY = layer.walkingY;
			if (dOh > .005) {
				const wNew = prev.w + dOh * 2, dNew = prev.d + dOh * 2;
				const sides = [
					{
						id: "front",
						o: [
							-wNew / 2,
							0,
							dNew / 2
						],
						u: [
							1,
							0,
							0
						],
						n: [
							0,
							0,
							1
						],
						len: wNew,
						alt: prev.w,
						bays: cols
					},
					{
						id: "back",
						o: [
							wNew / 2,
							0,
							-dNew / 2
						],
						u: [
							-1,
							0,
							0
						],
						n: [
							0,
							0,
							-1
						],
						len: wNew,
						alt: prev.w,
						bays: cols
					},
					{
						id: "left",
						o: [
							-wNew / 2,
							0,
							-dNew / 2
						],
						u: [
							0,
							0,
							1
						],
						n: [
							-1,
							0,
							0
						],
						len: dNew,
						alt: prev.d,
						bays: depthBays
					},
					{
						id: "right",
						o: [
							wNew / 2,
							0,
							dNew / 2
						],
						u: [
							0,
							0,
							-1
						],
						n: [
							1,
							0,
							0
						],
						len: dNew,
						alt: prev.d,
						bays: depthBays
					}
				];
				for (const s of sides) {
					const space = makeWallSpace(s.o, s.u, s.n);
					const positions = [];
					for (let i = 0; i <= s.bays; i++) positions.push(dOh + cellX(i, s.bays, s.alt, s.id === "front" || s.id === "back" ? asym : 0));
					buildOverhangDecor({
						kit,
						mats,
						timber: t,
						decor: decorEff,
						space,
						length: s.len,
						positions,
						wallId: s.id,
						yBot: y + joistGap + layer.beamH * 0,
						joistGap,
						overhang: dOh,
						floorIdx: fi,
						reserveHeaderZones: deferMainTimberJoinery,
						masonryBelow: prev.f.material === "stone"
					});
				}
			}
			y += joistGap;
		}
		const wNow = W + oh * 2, dNow = D + oh * 2;
		floorMeta.push({
			y0: y,
			floorY: walkingY,
			h: fd.h,
			w: wNow,
			d: dNow,
			oh,
			f
		});
		const openFront = /* @__PURE__ */ new Map();
		{
			const orielPos = f.oriel;
			if (orielPos && orielPos !== "none") {
				const span = orielRunSpan(cfg, cols, circulation.levels.map((l) => l.width), t, fi);
				if (span) openFront.set(span.bay, {
					kind: "oriel",
					opening: openingFromOrielSpan(span, wNow, t, fd.h)
				});
			}
			if (f.turret && f.turret !== "none") {
				for (const side of ["left", "right"]) if (f.turret === side || f.turret === "both") {
					const bay = side === "left" ? 0 : cols - 1;
					const placement = turretPlacement(cfg, circulation.levels.slice(0, cfg.floors.length).map((l) => ({
						w: l.width,
						d: l.depth
					})), side, bayW, { macroTurretAttachment: options.macroTurretAttachment === true });
					const passage = planTurretPassage({
						placement,
						wallWidth: wNow,
						wallZ: dNow / 2,
						bayX0: -wNow / 2 + cellX(bay, cols, wNow, asym),
						bayX1: -wNow / 2 + cellX(bay + 1, cols, wNow, asym),
						timber: t,
						walkingOffset: walkingY - y,
						storyH: fd.h
					});
					if (passage.issue) circulation.issues.push(passage.issue);
					else openFront.set(bay, passage);
				}
			}
		}
		const entranceGirderAxes = fi === 0 && hasBundWall ? longitudinalGirderAxes(wNow) : [];
		let entranceBay = -1;
		if (fi === 0) {
			const requested = Math.min(Math.max(0, (parseInt(cfg.doorPos) || 2) - 1), cols - 1);
			const reserved = new Set(openFront.keys());
			const upperOriel = resolveOrielBay(cfg, cols, 1);
			if (upperOriel !== null) reserved.add(upperOriel);
			const available = Array.from({ length: cols }, (_, i) => i).filter((i) => !reserved.has(i));
			available.sort((a, b) => Math.abs(a - requested) - Math.abs(b - requested) || a - b);
			entranceBay = available[0] ?? -1;
			if (entranceBay < 0) circulation.issues.push("Kein freies Fassadenfeld für den Hauseingang neben den gewählten Anbauten.");
			for (const axis of entranceGirderAxes) {
				if (entranceBay < 0) break;
				const left = -wNow / 2 + cellX(entranceBay, cols, wNow, asym);
				const right = -wNow / 2 + cellX(entranceBay + 1, cols, wNow, asym);
				const adjacent = entranceBay + 1 < cols ? entranceBay + 1 : entranceBay - 1;
				if (axis > left - .2 && axis < right + .2 && available.includes(adjacent)) entranceBay = adjacent;
			}
		}
		const wallDefs = [
			{
				id: "front",
				o: [
					-wNow / 2,
					y,
					dNow / 2
				],
				u: [
					1,
					0,
					0
				],
				n: [
					0,
					0,
					1
				],
				len: wNow,
				bays: cols,
				style: f.style,
				dens: 1
			},
			{
				id: "back",
				o: [
					wNow / 2,
					y,
					-dNow / 2
				],
				u: [
					-1,
					0,
					0
				],
				n: [
					0,
					0,
					-1
				],
				len: wNow,
				bays: cols,
				style: resolveWallStyle(cfg, "back", f.style),
				dens: cfg.three.wallWinDens.back
			},
			{
				id: "left",
				o: [
					-wNow / 2,
					y,
					-dNow / 2
				],
				u: [
					0,
					0,
					1
				],
				n: [
					-1,
					0,
					0
				],
				len: dNow,
				bays: depthBays,
				style: resolveWallStyle(cfg, "left", f.style),
				dens: cfg.three.wallWinDens.left
			},
			{
				id: "right",
				o: [
					wNow / 2,
					y,
					dNow / 2
				],
				u: [
					0,
					0,
					-1
				],
				n: [
					1,
					0,
					0
				],
				len: dNow,
				bays: depthBays,
				style: resolveWallStyle(cfg, "right", f.style),
				dens: cfg.three.wallWinDens.right
			}
		];
		const cornerPosts = /* @__PURE__ */ new Map();
		const closedMasonryPerimeter = f.material === "stone" && wallDefs.every((wall) => wall.style !== "stein_bogen");
		const interiorFrames = hasBundWall ? planInnerWallSourceFrames({
			width: wNow,
			depth: dNow,
			timber: t,
			floorIdx: fi
		}).frames : [];
		for (const wd of wallDefs) {
			const space = makeWallSpace(wd.o, wd.u, wd.n);
			const wallHash = [...wd.id].reduce((a, c) => a + c.charCodeAt(0), 0);
			const win = {
				...winBase,
				dens: winBase.dens * wd.dens,
				seedBase: 1 + fi * 17.7 + wallHash * .913
			};
			win.sprossenResolved = resolveSprossen(fi * 3 + wallHash);
			const doorType = !cfg.doorType || cfg.doorType === "none" ? "einzeltuer" : cfg.doorType;
			const doorBay = wd.id === "front" ? entranceBay : -1;
			buildWallStorey({
				kit,
				space,
				length: wd.len,
				storyH: fd.h,
				bays: wd.bays,
				asym: wd.id === "front" || wd.id === "back" ? asym : 0,
				timber: t,
				mats,
				style: wd.style,
				material: f.material,
				arches: f.arches,
				archType: f.archType,
				closedMasonryPerimeter,
				masonryInnerStations: interiorFrames.filter((frame) => frame.axis === (wd.n[2] ? "z" : "x")).map((frame) => wd.len / 2 + frame.at * (wd.u[0] || wd.u[2])),
				windows: win,
				floorIdx: fi,
				wallId: wd.id,
				cornerPosts,
				swellExtendL: wd.n[2] ? t / 2 : 0,
				swellExtendR: wd.n[2] ? t / 2 : 0,
				actualEntranceSillSeat: deferMainTimberJoinery,
				doorBay,
				door: doorBay >= 0 ? {
					type: doorType,
					frame: cfg.doorFrame,
					mat: mats.door,
					overheadDecor: cfg.floors[1] ? overhangDecor(cfg.floors[1].decor, dims.floors[1].overhang) : cfg.cornice,
					innerGirderStations: entranceGirderAxes.map((axis) => axis + wNow / 2)
				} : null,
				openBays: wd.id === "front" ? openFront : null,
				mainHouseWallInfillSourceFrames,
				mainHouseUpperWallCardinalBeamSources,
				walkingOffset: walkingY - y,
				turretOverlap: turretMetrics(cfg, bayW, { macroTurretAttachment: options.macroTurretAttachment === true }).overlap,
				sockelH: fi === 0 ? sockelH : 0
			});
		}
		if (fi === 0 && slopedBase) buildSockel(kit, {
			cfg,
			dims,
			mats
		});
		prevOh = oh;
		if (closedMasonryPerimeter) {
			const bearingWalls = kit.group.children.filter((mesh) => mesh.userData.floorIdx === fi && mesh.userData.masonryBearingWall);
			const boxes = Object.fromEntries(bearingWalls.map((mesh) => [mesh.userData.wallId, new THREE.Box3().setFromObject(mesh, true)]));
			const tops = Object.values(boxes).map((box) => box.max.y);
			if (tops.length !== 4 || tops.some((top) => top !== tops[0])) throw Error("Die vier Mauerwerkskronen haben kein gemeinsames Auflagerdatum.");
			if (fi === 0 && cfg.three.interior.enabled) {
				const width = boxes.right.min.x - boxes.left.max.x, depth = boxes.front.min.z - boxes.back.max.z;
				slabWithHoles(kit, sockelH, width, depth, .04, mats.planks, [circulation.cellarFlight?.hole].filter(Boolean), {
					kind: "dielen",
					label: "Erdgeschossboden",
					floorIdx: 0,
					ceilingOf: -1
				});
			}
			floorMeta[fi].h = tops[0] - y;
			y = tops[0];
		} else y += fd.h;
	}
	const topMeta = floorMeta[floorMeta.length - 1];
	const rOver = parseInt(cfg.roofOverhang) * .0115;
	const corniceH = joistHeight(t, Math.max(parseInt(cfg.corniceH) * .0115, t * 1.3));
	const roofW = topMeta.w + rOver * 2;
	const roofD = topMeta.d + rOver * 2;
	let roofBaseY = y;
	let atticFloorY = null;
	let raisedMansardFrame = null, roofAnnexStart = 0;
	let turretInfo = {};
	const frontIsSchau = SCHAU_SHAPES.includes(cfg.gables[0]?.shape);
	const roofAnnexIssues = [];
	if (cfg.hasDormer && (!cfg.hasGable || frontIsSchau)) roofAnnexIssues.push("Zwerchhaus fehlt im Modell. Der Generator benötigt dafür ein Hauptdach ohne Staffel- oder Barockgiebel.");
	if (Number(cfg.sideDormerCount) > 0 && (!cfg.hasGable || Number(cfg.gableCount) > 1)) roofAnnexIssues.push("Gauben fehlen im Modell. Der Gaubenanschluss ist für ein Hauptdach mit einem Giebel ausgelegt.");
	if (roofAnnexIssues.length) kit.group.userData.roofAnnexConfigurationIssues = roofAnnexIssues;
	let dachMass = null;
	if (cfg.hasGable) {
		atticFloorY = buildJoistLayer({
			sharedXZSourceFrame,
			macroFloorEdges: options.macroFloorEdges === true,
			actualSoffitBoundary: deferMainTimberJoinery,
			kit,
			mats,
			timber: t,
			yTop: y,
			floorIdx: cfg.floors.length - 1,
			storeyY0: topMeta.y0,
			bundWall: hasBundWall,
			chimneyHole,
			widthBot: topMeta.w,
			depthBot: topMeta.d,
			widthTop: roofW,
			depthTop: roofD,
			overhang: {
				front: rOver,
				back: rOver,
				left: rOver,
				right: rOver
			},
			cols,
			depthBays,
			asym,
			joistGap: corniceH,
			boards: cfg.three.interior.floorBoards && cfg.three.interior.enabled,
			ceiling: cfg.three.interior.enabled ? cfg.three.interior.ceiling : "offen",
			stairHole: cfg.three.interior.stairs && cfg.three.interior.enabled ? stairHole(topMeta.w, topMeta.d, cfg.floors.length - 1) : null,
			soffit: true
		}).walkingY;
		if (rOver > .005) {
			const sides = [
				{
					id: "front",
					o: [
						-roofW / 2,
						0,
						roofD / 2
					],
					u: [
						1,
						0,
						0
					],
					n: [
						0,
						0,
						1
					],
					len: roofW,
					bays: cols
				},
				{
					id: "back",
					o: [
						roofW / 2,
						0,
						-roofD / 2
					],
					u: [
						-1,
						0,
						0
					],
					n: [
						0,
						0,
						-1
					],
					len: roofW,
					bays: cols
				},
				{
					id: "left",
					o: [
						-roofW / 2,
						0,
						-roofD / 2
					],
					u: [
						0,
						0,
						1
					],
					n: [
						-1,
						0,
						0
					],
					len: roofD,
					bays: depthBays
				},
				{
					id: "right",
					o: [
						roofW / 2,
						0,
						roofD / 2
					],
					u: [
						0,
						0,
						-1
					],
					n: [
						1,
						0,
						0
					],
					len: roofD,
					bays: depthBays
				}
			];
			for (const s of sides) {
				const space = makeWallSpace([
					s.o[0],
					y + corniceH,
					s.o[2]
				], s.u, s.n);
				const alt = s.id === "front" || s.id === "back" ? topMeta.w : topMeta.d;
				const positions = [];
				for (let i = 0; i <= s.bays; i++) positions.push(rOver + cellX(i, s.bays, alt, s.id === "front" || s.id === "back" ? asym : 0));
				buildOverhangDecor({
					kit,
					mats,
					timber: t,
					decor: cfg.cornice,
					space,
					length: s.len,
					positions,
					wallId: s.id,
					yBot: 0,
					joistGap: corniceH,
					overhang: rOver,
					floorIdx: cfg.floors.length,
					reserveHeaderZones: deferMainTimberJoinery
				});
			}
		}
		roofBaseY = y + corniceH;
		const numG = Math.max(1, parseInt(cfg.gableCount));
		const segW = roofW / numG;
		turretInfo = {};
		for (const side of ["left", "right"]) {
			const tp = turretPlacement(cfg, floorMeta, side, bayW, { macroTurretAttachment: options.macroTurretAttachment === true });
			if (tp) turretInfo[side] = tp;
		}
		for (let g = 0; g < numG; g++) {
			const gc = cfg.gables[Math.min(g, cfg.gables.length - 1)];
			const xL = -roofW / 2 + g * segW;
			const xC = xL + segW / 2;
			const MIN_PITCH = {
				biber: .58,
				hohlpfanne: .4,
				schiefer: .27,
				stroh: .84
			};
			const wallH = Math.max(2.2, roofBaseY - sockelH);
			const maxPitch = Math.max(.5, wallH * 1.35 / (segW / 2));
			const pitchEff = Math.min(Math.max(parseFloat(gc.pitch), MIN_PITCH[cfg.three.roofTileStyle] ?? .4), Math.min(maxPitch, 2.4));
			const isSchauShape = gc.shape === "stufe" || gc.shape === "barock";
			const schauExt = isSchauShape ? .35 : 0;
			const gbW = segW + schauExt * 2;
			const gbL = xL - schauExt;
			const outline = gableOutline(gc.shape, gbW, pitchEff, parseInt(gc.steps), parseFloat(gc.stepHeight));
			const gMatColor = gc.mat === "brick" ? null : gc.mat === "stone" ? null : gc.mat === "plaster1" ? cfg.plasterColor : gc.mat === "plaster2" ? cfg.plasterColor2 : gc.mat === "roof" ? cfg.turretRoofColor : cfg.gableColor;
			const bgMat = gc.mat === "brick" ? mats.brick : gc.mat === "stone" ? mats.stone : gc.mat === "inherit_floor" ? topMeta.f.material === "brick" ? mats.brick : topMeta.f.material === "stone" ? mats.stone : plasterMaterial(cfg.plasterColor) : plasterMaterial(gMatColor || cfg.gableColor);
			const roofOutline = isSchauShape ? gableOutline(gc.shape, segW, pitchEff, parseInt(gc.steps), parseFloat(gc.stepHeight)) : outline;
			const gaubenPlan = numG === 1 ? planGauben({
				cfg,
				xCenter: xC,
				bw: segW,
				yBase: roofBaseY,
				zFront: roofD / 2,
				zBack: -roofD / 2,
				outline: roofOutline
			}) : [];
			const effRoofOutline = effectiveOutline(roofOutline, segW);
			const roofHoles = gaubenRoofHoles(gaubenPlan, segW / 2, effRoofOutline.ridgeH ?? effRoofOutline.peak);
			{
				const halfG = segW / 2;
				const ridgeHG = effRoofOutline.ridgeH ?? effRoofOutline.peak;
				const fArc = Math.hypot(1, ridgeHG / Math.max(.01, halfG));
				for (const side of ["left", "right"]) {
					const tp = turretInfo[side];
					if (!tp) continue;
					if (!(tp.sx < 0 ? g === 0 : g === numG - 1)) continue;
					const zEdge = roofD / 2 + .3;
					const zA = tp.zC - tp.R, zB = zEdge;
					const nS = 6;
					let duMin = Infinity;
					for (let i = 0; i < nS; i++) {
						const z0 = zA + (zB - zA) * i / nS, z1 = zA + (zB - zA) * (i + 1) / nS;
						const zm = (z0 + z1) / 2;
						const dz = Math.min(tp.R, Math.abs(zm - tp.zC));
						const duIn = (tp.xC - tp.sx * Math.sqrt(Math.max(0, tp.R * tp.R - dz * dz)) - xC) * tp.sx;
						if (duIn >= halfG) continue;
						duMin = Math.min(duMin, Math.max(0, duIn));
						roofHoles.push({
							side: tp.sx,
							z0,
							z1,
							s0: .09 + Math.max(0, duIn) * fArc,
							s1: 1e6,
							turm: true
						});
					}
					const yRoofIn = roofBaseY + ridgeHG * (1 - Math.min(1, duMin / halfG)) + .16;
					tp.yTop = Math.max(roofBaseY + .9, yRoofIn + .35);
				}
			}
			const atticFlight = circulation.flights.at(-1);
			const raiseMansardCollar = options.raiseMansardCollarAboveLanding && roofOutline.kind === "mansard" && !cfg.three.cellar.enabled && cfg.floors.every((f) => (!f.oriel || f.oriel === "none") && (!f.turret || f.turret === "none"));
			const atticLanding = (raiseMansardCollar || options.raiseCollarAboveLanding && !cfg.hasDormer && !roofHoles.length) && (numG === 1 || atticFlight?.ridgeBay === g) && !chimneyHole && circulation.levels.at(-1)?.attic && atticFlight?.upperLanding && Math.abs(atticFlight.upperY - atticFloorY) < 1e-6 ? {
				floorY: atticFloorY,
				rect: atticFlight.upperLanding
			} : null;
			const roofInfo = buildRoofStructure({
				atticLanding,
				raiseMansardCollar,
				returnStair: numG === 1 && roofOutline.kind === "sattel" && atticFlight?.runs ? atticFlight : null,
				kit,
				mats,
				timber: t,
				xCenter: xC,
				bw: segW,
				yBase: roofBaseY,
				macroRoofEnds: options.macroRoofEnds === true,
				zFront: roofD / 2,
				zBack: -roofD / 2,
				depthBays,
				outline: roofOutline,
				coverage: {
					tileMat: mats.roofTile,
					ridgeMat: mats.ridge
				},
				coverStyle: cfg.three.roofTileStyle,
				lattung: {
					biber: .15,
					hohlpfanne: .33,
					stroh: .3,
					schiefer: 0
				}[cfg.three.roofTileStyle] ?? .15,
				stuhl: cfg.three.roofStuhl,
				aufschiebling: cfg.three.aufschiebling,
				windrispe: cfg.three.windrispe,
				floorIdx: cfg.floors.length,
				frontOverhang: .3,
				chimneyHole,
				innerSides: {
					left: g > 0,
					right: g < numG - 1
				},
				roofHoles,
				...options.macroTurretAttachment || options.onTurretRoofEnvelopeRecipe ? { onTurretRoofEnvelopeRecipe: (recipe) => {
					turretRoofEnvelopeRecipes.push(recipe);
					options.onTurretRoofEnvelopeRecipe?.(recipe);
				} } : {}
			});
			if (roofInfo.raisedMansardFrame) raisedMansardFrame = roofInfo.raisedMansardFrame;
			if (g === 0) dachMass = {
				ridgeY: roofInfo.ridgeY,
				half: segW / 2,
				xC,
				pitch: (roofInfo.ridgeY - roofBaseY) / (segW / 2)
			};
			const gWin = {
				...winBase,
				dens: winBase.dens,
				seedBase: 40 + g * 7
			};
			gWin.sprossenResolved = resolveSprossen(g * 11 + 5);
			buildGableWall({
				kit,
				mats,
				timber: t,
				xLeft: gbL,
				bw: gbW,
				yBase: roofBaseY,
				z: roofD / 2 - t * .4,
				macroRoofEnds: options.macroRoofEnds === true,
				macroTurretPlacements: options.macroTurretAttachment ? Object.values(turretInfo) : [],
				outward: 1,
				outline,
				gable: {
					...gc,
					bgMat
				},
				baseCellW: bayW,
				windows: gWin,
				floorIdx: cfg.floors.length,
				timberColor,
				dormerPortalWidth: cfg.hasDormer && !frontIsSchau && numG === 1 ? dormerFacadeWidth(cfg, bayW, roofW) : null,
				sharedGableWindows: options.sharedGableWindows === true,
				...options.macroRoofEnds === true ? { macroRoofEndPlan: roofInfo.macroRoofEndPlan } : {}
			});
			const backGc = cfg.three.backGableSame ? gc : {
				...gc,
				style: "fachwerk_classic"
			};
			const beforeBack = kit.group.children.length;
			buildGableWall({
				kit,
				mats,
				timber: t,
				xLeft: gbL,
				bw: gbW,
				yBase: roofBaseY,
				z: -roofD / 2 + t * .4,
				macroRoofEnds: options.macroRoofEnds === true,
				outward: -1,
				outline,
				gable: {
					...backGc,
					bgMat
				},
				baseCellW: bayW,
				windows: {
					...gWin,
					dens: gWin.dens * .6
				},
				floorIdx: cfg.floors.length,
				timberColor,
				sharedGableWindows: options.sharedGableWindows === true || options.sharedGableWindows === "back",
				...options.macroRoofEnds === true ? { macroRoofEndPlan: roofInfo.macroRoofEndPlan } : {}
			});
			for (let bi = beforeBack; bi < kit.group.children.length; bi++) kit.group.children[bi].userData.backGable = true;
			if (numG === 1) {
				if (raisedMansardFrame) roofAnnexStart = kit.group.children.length;
				buildGauben({
					kit,
					mats,
					timber: t,
					cfg,
					xCenter: xC,
					bw: segW,
					yBase: roofBaseY,
					zFront: roofD / 2,
					zBack: -roofD / 2,
					outline: roofOutline,
					winBase
				});
			}
		}
		if (cfg.hasDormer && !frontIsSchau) {
			const g0 = cfg.gables[0];
			const MIN_PITCH0 = {
				biber: .58,
				hohlpfanne: .4,
				schiefer: .27,
				stroh: .84
			};
			const segW0 = roofW / Math.max(1, parseInt(cfg.gableCount));
			const wallH0 = Math.max(2.2, roofBaseY - sockelH);
			const p0 = Math.min(Math.max(parseFloat(g0.pitch), MIN_PITCH0[cfg.three.roofTileStyle] ?? .4), Math.min(Math.max(.5, wallH0 * 1.35 / (segW0 / 2)), 2.4));
			const outline0 = gableOutline(g0.shape, roofW / Math.max(1, parseInt(cfg.gableCount)), p0, parseInt(g0.steps), parseFloat(g0.stepHeight));
			buildDormer({
				kit,
				mats,
				timber: t,
				cfg,
				roofBaseY,
				roofW,
				roofD,
				mainOutline: outline0,
				roofOver: rOver,
				corniceH,
				bayW,
				winBase: {
					...winBase,
					sprossenResolved: resolveSprossen(55)
				},
				timberColor,
				dims
			});
		}
		if (raisedMansardFrame) {
			const annexBounds = kit.group.children.slice(roofAnnexStart).map((m) => new THREE.Box3().setFromObject(m));
			if (raisedMansardFrame.some((m) => {
				const box = new THREE.Box3().setFromObject(m);
				return annexBounds.some((other) => box.intersectsBox(other));
			})) return buildHouse(cfgRaw, {
				...options,
				raiseMansardCollarAboveLanding: false
			});
		}
	} else buildJoistLayer({
		sharedXZSourceFrame,
		macroFloorEdges: options.macroFloorEdges === true,
		kit,
		mats,
		timber: t,
		yTop: y,
		floorIdx: cfg.floors.length - 1,
		storeyY0: topMeta.y0,
		bundWall: hasBundWall,
		chimneyHole,
		widthBot: topMeta.w,
		depthBot: topMeta.d,
		widthTop: topMeta.w,
		depthTop: topMeta.d,
		overhang: {
			front: 0,
			back: 0,
			left: 0,
			right: 0
		},
		cols,
		depthBays,
		asym,
		joistGap: t * 1.5,
		boards: true,
		ceiling: "offen",
		stairHole: null
	});
	if (cfg.three.interior.enabled) {
		if (cfg.three.interior.stairs) buildStairs(kit, {
			cfg,
			dims,
			mats,
			floorMeta,
			stairHole,
			stairPlans: circulation.flights,
			roofBaseY: atticFloorY,
			macroStairGuards: options.macroStairGuards === true,
			deferMainTimberJoinery
		});
		if (cfg.three.interior.innerWalls !== "none") buildInnerWalls(kit, {
			cfg,
			dims,
			mats,
			floorMeta,
			passages: circulation.passages,
			actualGirderWallHeads: options.sharedInnerWallHeads === true || deferMainTimberJoinery,
			stairHole: (_w, _d, fi) => fi < 0 ? circulation.cellarFlight?.hole : stairHole(_w, _d, fi)
		});
		if (cfg.three.interior.chimney) buildChimney(kit, {
			cfg,
			dims,
			mats,
			floorMeta,
			roofBaseY,
			dachMass
		});
	}
	buildExtras(kit, {
		cfg,
		dims,
		mats,
		floorMeta,
		roofBaseY,
		timberColor,
		turretCeilingCommonDatum,
		macroTurretAttachment: options.macroTurretAttachment === true,
		sharedTurretBoundaryRails: options.sharedTurretBoundaryRails === true,
		turretInfo,
		turretRoofEnvelopeRecipes,
		winBase: {
			...winBase,
			sprossenResolved: resolveSprossen(99)
		}
	});
	if (orielHorizontalRailBakedSources) {
		kit.group.updateMatrixWorld(true);
		for (const mesh of kit.group.children) {
			if (!mesh.isMesh || mesh.userData.oriel !== true || !["bruestungsriegel", "sturzriegel"].includes(mesh.userData.kind)) continue;
			kit._applyOrielHorizontalRailBakedSource(mesh, mesh.userData, mesh.matrix.clone());
		}
		kit.group.updateMatrixWorld(true);
	}
	if (deferMainTimberJoinery && options.macroTurretAttachment) kit.group.children.forEach(authorSillLapSpan);
	buildEgCorners(kit, {
		cfg,
		dims,
		mats,
		floorMeta
	});
	buildGlobalDecor(kit, {
		cfg,
		dims,
		mats,
		floorMeta,
		timberColor
	});
	buildRuine(kit, {
		cfg,
		dims,
		mats,
		floorMeta
	});
	kit.group.userData.turretFloorPartitions = partitionTurretFloorCover(kit);
	if (deferMainTimberJoinery) kit.group.userData.deferredMainTimberJoinery = {
		schema: "deferred-main-timber-source-v1",
		deferred: true,
		passed: false,
		sourceOption: options.deferMainTimberJoinery === true ? "deferMainTimberJoinery" : "deferTurretTimberJoinery",
		requiredOrder: [
			"entrance-and-sills",
			"main-house-timber",
			"wall-and-gable-frame",
			"annex-joints",
			"floor-edge-finish",
			"roof-and-openings"
		],
		wholeAssemblyApproved: false,
		capacityApproved: false
	};
	if (deferTurretTimberJoinery) {
		const assemblies = kit.group.userData.turretRimAssemblies ?? [], carrierIds = [...new Set(assemblies.flatMap((row) => row.carrierIds ?? []))];
		kit.group.userData.deferredTurretTimberJoinery = {
			schema: "deferred-macro-turret-timber-source-v1",
			sourceOption: "deferTurretTimberJoinery",
			deferred: true,
			passed: false,
			wholeAssemblyApproved: false,
			requiredOrder: [
				"main-house-timber",
				"turret-carrier-joints",
				"turret-rim-joints",
				"turret-carrier-final-audit",
				"floor-edge-finish"
			],
			carrierSourceIds: carrierIds,
			rimAssemblyIds: assemblies.map((row) => row.id),
			rimSourceIds: kit.group.children.filter((mesh) => mesh.isMesh && assemblies.some((row) => mesh.userData.rimAssemblyId === row.id)).map((mesh) => mesh.uuid),
			reason: "The main structural joints must consume the actual raw receiver stocks before the turret joints replace them."
		};
	}
	const joinery = deferMainTimberJoinery ? {
		schema: "deferred-macro-turret-carrier-joints-v1",
		deferred: true,
		passed: false,
		applied: [],
		assemblyChecks: [],
		findings: kit.group.userData.turretRimAssemblies?.length ? [{ issue: "Gemeinsamer Trägerabbund: bis zum vollständigen Haupttragwerk aufgeschoben." }] : []
	} : applyTurretJoistJoints(kit.group);
	const rimJoinery = deferMainTimberJoinery ? {
		schema: "deferred-macro-turret-rim-joints-v1",
		deferred: true,
		passed: false,
		applied: [],
		findings: kit.group.userData.turretRimAssemblies?.length ? [{ issue: "Turm-Randrahmen: Abbund und Montage bis zum vollständigen Haupttragwerk aufgeschoben." }] : []
	} : applyTurretRimJoints(kit);
	kit.group.userData.turretRimJoinery = rimJoinery;
	if (!deferMainTimberJoinery && rimJoinery.applied.length) {
		const finalJoinery = applyTurretJoistJoints(kit.group);
		joinery.assemblyChecks = finalJoinery.assemblyChecks;
		joinery.findings.push(...finalJoinery.findings);
		if (!rimJoinery.findings.length && kit.group.userData.turretRimAssemblies.every((a) => a.compiledRim)) {
			kit.group.userData.constructionIssues = (kit.group.userData.constructionIssues || []).filter((s) => s !== "Turm-Randrahmen: senkrechte Stirnkontakte allein tragen keine Vertikallast; ausgearbeitete Holzverbindungen zu den Kragträgern fehlen noch.");
			const macroRim = kit.group.userData.turretRimAssemblies.every((a) => a.sectionContract?.schema === "turret-frame-role-sections-v2");
			kit.group.userData.constructionIssues.push(macroRim ? "Turm-Randrahmen: gemeinsamer Gebäudeanschluss noch ungeprüft." : "Turm-Randrahmen: Holzverbindungen geometrisch geprüft; Bemessung, Sicherung und vollständiger Gebäudeanschluss bleiben ungeprüft.");
		}
	}
	if (rimJoinery.findings.length) (kit.group.userData.constructionIssues ??= []).push(...rimJoinery.findings.map((f) => f.issue));
	kit.group.userData.turretJoinery = joinery;
	kit.group.userData.turretAssemblyChecks = joinery.assemblyChecks;
	if (joinery.findings.length) (kit.group.userData.constructionIssues ??= []).push(...joinery.findings.map((f) => f.issue));
	const ceilingRefresh = kit.ceilingInfillJobs?.length ? refreshCeilingInfills(kit) : [];
	kit.group.userData.ceilingRefresh = ceilingRefresh.map(({ previousParts, currentParts, currentMembers, ...row }) => ({
		...row,
		previousPartIds: previousParts.map((mesh) => mesh.uuid),
		currentPartIds: currentParts.map((mesh) => mesh.uuid),
		currentMemberIds: currentMembers.map((mesh) => mesh.uuid)
	}));
	kit.group.updateMatrixWorld(true);
	const roofEnvelopeMeshes = [];
	kit.group.traverse((mesh) => {
		if (mesh.isMesh && !mesh.userData?.dormer && mesh.userData?.roofGeometryRepresentation === "paired-open-surfaces") roofEnvelopeMeshes.push(mesh);
	});
	const roofEnvelopeHosts = [], roofRidgeTiles = [];
	kit.group.traverse((mesh) => {
		const data = mesh.userData ?? {};
		if (!mesh.isMesh) return;
		if (data.kind === "ziegel" && data.label === "Firstziegel") roofRidgeTiles.push(mesh);
		if (data.kind === "ortgang" && data.label === "Giebelrand" && data.gableWall) roofEnvelopeHosts.push(mesh);
	});
	for (const recipe of turretRoofEnvelopeRecipes) recipe.gableHostContext = {
		schema: "actual-raw-roof-gable-host-context-v1",
		hosts: [...roofEnvelopeHosts],
		ridgeTiles: [...roofRidgeTiles],
		expansionM: ROOF_ENVELOPE_EDGE_CLEARANCE_M,
		sourceParent: kit.group
	};
	const roofRidgeTrimAudit = [];
	for (const ridgeTile of roofRidgeTiles) {
		const nearbyFaces = roofEnvelopeMeshes.filter((face) => new THREE.Box3().setFromObject(face).intersectsBox(new THREE.Box3().setFromObject(ridgeTile)));
		const sides = nearbyFaces.map((face) => new THREE.Box3().setFromObject(face).getCenter(new THREE.Vector3()).x < 0 ? "left" : "right");
		const roles = new Set(nearbyFaces.map((face) => face.userData?.roofLayerRole));
		if (nearbyFaces.length < 4 || new Set(sides).size !== 2 || !roles.has("covering-outer-face") || !roles.has("covering-inner-face")) {
			roofRidgeTrimAudit.push({
				tileLabel: ridgeTile.userData?.label ?? null,
				accepted: false,
				reason: "actual left/right outer and inner cover profiles were not identified"
			});
			continue;
		}
		const trim = trimRoofRidgeSheetToCoverProfiles(ridgeTile, nearbyFaces, { clearanceM: ROOF_ENVELOPE_EDGE_CLEARANCE_M });
		roofRidgeTrimAudit.push({
			tileLabel: ridgeTile.userData?.label ?? null,
			edgeClearanceM: trim.clearanceM,
			coverProfileFaceCount: nearbyFaces.length,
			profileCount: trim.profiles.length,
			profiles: trim.profiles.map((profile) => ({
				side: profile.side,
				profileSegmentIndex: profile.segmentIndex,
				xRangeM: [profile.minX, profile.maxX],
				normal: profile.normal.toArray(),
				constant: profile.constant,
				sourceIds: profile.sourceIds,
				triangleCount: profile.triangleCount
			})),
			sourceAreaM2: trim.sourceM2,
			keptAreaM2: trim.keptM2,
			removedBelowCoverAreaM2: trim.removedM2,
			areaBalanceErrorM2: trim.areaBalanceErrorM2,
			sourceTriangleCount: trim.sourceTriangleCount,
			outputTriangleCount: trim.outputTriangleCount,
			profileClippedTriangleCount: trim.profileClippedTriangles,
			minimumProfileClearanceM: trim.minimumProfileClearanceM,
			worstProfileClearance: trim.worstProfileClearance,
			profileViolationCount: trim.profileViolationCount,
			accepted: trim.areaBalanceErrorM2 <= 1e-9 && trim.minimumProfileClearanceM >= -1e-6 && trim.profileViolationCount === 0
		});
		if (trim.removedM2 > 1e-12) {
			const oldGeometry = ridgeTile.geometry;
			ridgeTile.geometry = trim.geometry;
			oldGeometry.dispose();
		} else trim.geometry.dispose();
	}
	const roofSurfaceClipAudit = [];
	for (const surface of roofEnvelopeMeshes) {
		const surfaceBounds = new THREE.Box3().setFromObject(surface);
		const nearbyHosts = roofEnvelopeHosts.filter((host) => surfaceBounds.intersectsBox(new THREE.Box3().setFromObject(host)));
		if (!nearbyHosts.length) continue;
		const clipped = clipRoofSurfaceAgainstConvexSolids(surface, nearbyHosts, { expansionM: ROOF_ENVELOPE_EDGE_CLEARANCE_M });
		roofSurfaceClipAudit.push({
			surfaceKind: surface.userData.kind,
			surfaceLabel: surface.userData.label ?? null,
			roofLayerRole: surface.userData.roofLayerRole ?? null,
			side: new THREE.Box3().setFromObject(surface).getCenter(new THREE.Vector3()).x < 0 ? "left" : "right",
			edgeClearanceM: clipped.expansionM,
			hostIds: clipped.hostIds,
			hostPlaneCounts: clipped.hostPlaneCounts,
			sourceAreaM2: clipped.sourceAreaM2,
			keptAreaM2: clipped.keptAreaM2,
			quantizedKeptAreaM2: clipped.quantizedKeptAreaM2,
			float32AreaDeltaM2: clipped.float32AreaDeltaM2,
			removedHiddenAreaM2: clipped.removedAreaM2,
			discardedSliverAreaM2: clipped.discardedSliverAreaM2,
			areaBalanceErrorM2: clipped.areaBalanceErrorM2,
			sourceTriangleCount: clipped.sourceTriangleCount,
			outputTriangleCount: clipped.outputTriangleCount
		});
		if (clipped.removedAreaM2 > 1e-12) {
			const oldGeometry = surface.geometry;
			surface.geometry = clipped.geometry;
			oldGeometry.dispose();
		} else clipped.geometry.dispose();
	}
	let deferredFloorEdgeInputs = null;
	if (options.macroFloorEdges === true) {
		const roofEndSections = {};
		if (cfg.hasGable) {
			const actualHouse = {
				group: kit.group,
				floorMeta,
				dims,
				cfgNorm: cfg
			};
			for (const end of ["front", "back"]) for (const side of [-1, 1]) roofEndSections[`${end}-${side < 0 ? "left" : "right"}`] = planRoofEndAssembly({
				actualHouse,
				side,
				end
			});
		}
		if (deferMainTimberJoinery) {
			const receipt = {
				schema: "deferred-macro-floor-edge-finish-v1",
				deferred: true,
				passed: false,
				floorCount: floorMeta.length,
				roofEndSectionKeys: Object.keys(roofEndSections),
				stockBirthOptionsPreserved: true,
				requiresReplanAfterMainTimber: true,
				requiredOrder: "main-house-timber, then turret joints, then floor-edge and infill finish",
				wholeFloorCoveragePassed: false,
				wholeAssemblyApproved: false
			};
			kit.group.userData.macroFloorEdges = receipt;
			kit.group.userData.deferredMainTimberJoinery.floorEdgeFinishDeferred = true;
			if (kit.group.userData.deferredTurretTimberJoinery) kit.group.userData.deferredTurretTimberJoinery.floorEdgeFinishDeferred = true;
			deferredFloorEdgeInputs = {
				receipt,
				floorMeta,
				roofEndSections
			};
		} else kit.group.userData.macroFloorEdges = applyMacroFloorEdges(kit.group, {
			floorMeta,
			roofEndSections
		});
	}
	kit.infillArt?.bake(kit.group);
	finishEntryStone(kit.group, { color: cfg.stoneColor });
	const assemblyAudit = auditHouseAssembly(kit.group, {
		cfg,
		dims,
		circulation
	});
	if (!cfg.__noBatch) batchStaticMeshes(kit.group);
	kit.group.name = "fachwerkhaus";
	return {
		group: kit.group,
		pickables: kit.pickables,
		dims,
		floorMeta,
		regelLog,
		cfgNorm: cfg,
		roofRidgeTrimAudit,
		roofSurfaceClipAudit,
		...deferMainTimberJoinery ? { deferredMainTimberJoinery: {
			receipt: kit.group.userData.deferredMainTimberJoinery,
			floorEdgeInputs: deferredFloorEdgeInputs
		} } : {},
		...deferTurretTimberJoinery ? { deferredTurretTimberJoinery: {
			receipt: kit.group.userData.deferredTurretTimberJoinery,
			floorEdgeInputs: deferredFloorEdgeInputs
		} } : {},
		...assemblyAudit
	};
}
function auditHouseAssembly(group, { cfg, dims, circulation: inputCirculation, nativeTurretJoists = false }) {
	group.updateMatrixWorld(true);
	const planIssues = [...inputCirculation.planIssues ?? inputCirculation.issues];
	const circulation = {
		...inputCirculation,
		planIssues,
		issues: [...planIssues],
		status: planIssues.length ? "unresolved" : "planned"
	};
	const stairAudit = auditStairHeadroom(group, 1.9, [circulation.cellarFlight, ...circulation.flights]);
	const orielJoistAudit = auditOrielJoists(group);
	const turretJoistAudit = auditTurretJoists(group, { nativePairs: nativeTurretJoists });
	group.userData.turretJoistAudit = turretJoistAudit;
	if (turretJoistAudit.findings.length) {
		circulation.issues.push(`Turm-Kraganschluss: ${turretJoistAudit.findings.length} Anschluss-/Kollisionsbefunde an Hauptbalkenlage oder Bug.`);
		circulation.status = "unresolved";
	}
	const orielBattenAudit = auditOrielBattenBearings(group);
	const orielRoofJunctionAudit = auditOrielRoofJunction(group);
	if (orielRoofJunctionAudit.findings.length) circulation.issues.push(`Erker-Dachanschluss: ${orielRoofJunctionAudit.findings.length} Messschnitte ohne geschlossene Hauptwand oder mit Glaskontakt.`);
	if (orielBattenAudit.findings.length) circulation.issues.push(`Erker-Lattung: ${orielBattenAudit.findings.length} Latten ohne nachgewiesenen Sparrenkontakt.`);
	const battenFixings = group.userData.orielHipBattenFixingPlan?.parts ?? [];
	const unfixedBattens = orielBattenAudit.singleSupport.filter(({ battenId, supportIds }) => {
		const batten = group.getObjectByProperty("uuid", battenId), rafter = group.getObjectByProperty("uuid", supportIds[0]);
		return !battenFixings.some((row) => row.batten === batten?.name && row.rafter === rafter?.name && row.insertionPassed && row.fasteners?.length === 2 && row.fasteners.every(({ id }) => group.getObjectByName(id)?.isMesh));
	});
	if (unfixedBattens.length) circulation.issues.push(`Erker-Lattung: ${unfixedBattens.length} Latten mit einem Sparrenkontakt und offener Befestigung.`);
	if (orielJoistAudit.findings.length) {
		circulation.issues.push(`Erker-Balkenlage: ${orielJoistAudit.findings.length} Anschluss-/Kollisionsbefunde (${[...new Set(orielJoistAudit.findings.map((f) => f.obstacle || f.kind))].join(", ")}).`);
		circulation.status = "unresolved";
	}
	const pendingAnnexes = [];
	if (cfg.floors.some((f) => f.oriel && f.oriel !== "none")) pendingAnnexes.push("Erker");
	if (cfg.floors.some((f) => f.turret && f.turret !== "none")) pendingAnnexes.push("Turm");
	if (cfg.hasDormer) pendingAnnexes.push("Zwerchhaus");
	if (pendingAnnexes.length) {
		circulation.pendingAnnexIssue = `Anbauprüfung offen (${pendingAnnexes.join(", ")}). Die gemeinsame Abnahme von Tragwerk, Laufwegen und Dach steht aus. GLB-Freigabe gesperrt.`;
		circulation.issues.push(circulation.pendingAnnexIssue);
		circulation.status = "unresolved";
	} else delete circulation.pendingAnnexIssue;
	if (group.userData.constructionIssues?.length) {
		circulation.issues.push(...group.userData.constructionIssues);
		circulation.status = "unresolved";
	}
	if (stairAudit.findings.length) {
		circulation.issues.push(`Treppenlauf: ${stairAudit.findings.length} Stufenmaß-/Laufbreiten-/Freiraumbefunde. Treppe oder Anschluss muss umgeplant werden.`);
		circulation.status = "unresolved";
	}
	const landingAudit = auditLandings(group, [circulation.cellarFlight, ...circulation.flights].filter(Boolean));
	if (landingAudit.findings.length) {
		circulation.issues.push(`Treppenanschluss: ${landingAudit.findings.length} Befunde an An-/Austrittsflächen (Hindernis oder fehlender Boden).`);
		circulation.status = "unresolved";
	}
	const savedDoors = [];
	group.traverse((mesh) => {
		if (mesh.isMesh && mesh.userData.doorMovable) savedDoors.push({
			mesh,
			position: mesh.position.clone(),
			quaternion: mesh.quaternion.clone(),
			scale: mesh.scale.clone(),
			matrix: mesh.matrix.clone(),
			matrixAutoUpdate: mesh.matrixAutoUpdate
		});
	});
	try {
		setDoorPose(group, 90);
		const entranceAudit = cfg.three.interior.enabled ? auditEntrances(group, { includeDoorLeaves: true }) : null;
		const doorSwingAudit = cfg.three.interior.enabled ? auditDoorSwing(group) : null;
		if (entranceAudit && doorSwingAudit) entranceAudit.findings.push(...doorSwingAudit.findings);
		if (entranceAudit && (entranceAudit.findings.length || !entranceAudit.portalCount)) {
			circulation.issues.push(`Eingangsdurchgang bei geöffnetem Türblatt: ${entranceAudit.findings.length} Befunde; ${entranceAudit.portalCount} Eingang erkannt.`);
			circulation.status = "unresolved";
		}
		const roomAudits = [];
		const orielAudit = auditOrielAccess(group);
		const dormerAudit = cfg.hasDormer ? auditDormerThresholdAccess(group) : {
			passed: true,
			findings: [],
			connections: []
		};
		group.userData.dormerAccessAudit = dormerAudit;
		const dormerWalkingLevels = cfg.hasDormer ? circulation.levels.filter((level) => Math.abs(level.floorY - dormerAudit.floorY) < 2e-6) : [];
		if (cfg.hasDormer && (!dormerAudit.passed || dormerWalkingLevels.length !== 1 || dormerWalkingLevels[0].floorIdx !== dormerAudit.inside?.floorIdx)) {
			circulation.issues.push("Zwerchhaus-Zugang: tatsächlicher unterstützter Schwellenweg oder seine Verbindung zur passenden Laufebene noch nicht nachgewiesen.");
			circulation.status = "unresolved";
		}
		const turretAccessAudit = auditTurretAccess(group);
		group.userData.turretAccessAudit = turretAccessAudit;
		const turretFloorAudit = auditTurretFloorCover(group);
		group.userData.turretFloorAudit = turretFloorAudit;
		if (turretFloorAudit.findings.length) {
			circulation.issues.push(`Turmböden: ${turretFloorAudit.findings.length} Befunde an Bodenabdeckung, Überlagerung oder Außenkontur.`);
			circulation.status = "unresolved";
		}
		if (turretAccessAudit.findings.length) {
			circulation.issues.push(`Turm-Zugang: ${turretAccessAudit.findings.length} Befunde zwischen Hauptzimmer, Durchgang und Turmstube (${[...new Set(turretAccessAudit.findings.map((f) => f.obstacle || f.kind))].join(", ")}).`);
			circulation.status = "unresolved";
		}
		if (orielAudit.findings.length) {
			circulation.issues.push(`Erker-Zugang: ${orielAudit.findings.length} Geometriebefunde im Weg durch die Fassade (${[...new Set(orielAudit.findings.map((f) => f.obstacle || f.kind))].join(", ")}).`);
			circulation.status = "unresolved";
		}
		if (cfg.three.interior.enabled) {
			const flights = [circulation.cellarFlight, ...circulation.flights].filter(Boolean);
			const levels = [...cfg.three.cellar.enabled ? [{
				floorIdx: -2,
				floorY: circulation.cellarFlight?.lowerY ?? -2.1,
				width: dims.width,
				depth: dims.depth
			}] : [], ...circulation.levels];
			for (const level of levels) {
				const anchors = [];
				anchors.push(...orielAudit.connections.filter((c) => c.inside.floorIdx === level.floorIdx).map((c) => c.inside));
				anchors.push(...turretAccessAudit.connections.filter((c) => c.inside.floorIdx === level.floorIdx).map((c) => c.inside));
				anchors.push(...dormerAudit.connections.filter((c) => c.inside.floorIdx === level.floorIdx).map((c) => c.inside));
				for (const flight of flights) for (const end of ["lower", "upper"]) {
					const r = flight[`${end}Landing`];
					if (r && Math.abs(flight[`${end}Y`] - level.floorY) < .001) anchors.push({
						id: `${flight.floorIdx}-${end}`,
						x: (r.x0 + r.x1) / 2,
						z: (r.z0 + r.z1) / 2
					});
				}
				if (level.floorIdx === 0) anchors.unshift(...entranceAudit?.insideAnchors || []);
				if (anchors.length) {
					const result = auditFloorRoutes(group, {
						...level,
						anchors
					});
					roomAudits.push({
						floorIdx: level.floorIdx,
						floorY: level.floorY,
						...result
					});
					if (!result.connected) {
						circulation.issues.push(`Geschoss ${level.floorIdx}: kein freier Verbindungsweg zwischen den Anschlussflächen nachgewiesen.`);
						circulation.status = "unresolved";
					}
					const regions = result.unreachableRegions?.filter((r) => r.area >= .5) || [];
					if (regions.length) {
						circulation.issues.push(`Geschoss ${level.floorIdx}: ${regions.length} nicht angebundene Bodenbereiche ab 0,5 m² Prüfrasterfläche.`);
						circulation.status = "unresolved";
					}
				} else {
					roomAudits.push({
						floorIdx: level.floorIdx,
						connected: false,
						missingConnection: true,
						paths: [],
						blockedAnchors: [],
						visited: 0,
						unreachableRegions: []
					});
					circulation.issues.push(`Geschoss ${level.floorIdx}: kein Erschließungsanschluss geplant.`);
					circulation.status = "unresolved";
				}
			}
		}
		const accessGraph = cfg.three.interior.enabled ? auditAccessGraph({
			requiredLevels: [...cfg.three.cellar.enabled ? [-2] : [], ...circulation.levels.map((l) => l.floorIdx)],
			flights: [circulation.cellarFlight, ...circulation.flights],
			rooms: roomAudits,
			stairs: stairAudit,
			landings: landingAudit,
			entrance: entranceAudit
		}) : null;
		if (accessGraph?.missingLevels.length) {
			circulation.issues.push(`Ab Eingang nicht durchgehend erschlossen: Ebenen ${accessGraph.missingLevels.join(", ")}.`);
			circulation.status = "unresolved";
		}
		group.userData.circulationIssues = circulation.issues;
		return {
			stairAudit,
			landingAudit,
			entranceAudit,
			doorSwingAudit,
			roomAudits,
			orielAudit,
			dormerAudit,
			orielJoistAudit,
			orielBattenAudit,
			orielRoofJunctionAudit,
			accessGraph,
			circulation
		};
	} finally {
		for (const saved of savedDoors) {
			const mesh = saved.mesh;
			mesh.position.copy(saved.position);
			mesh.quaternion.copy(saved.quaternion);
			mesh.scale.copy(saved.scale);
			mesh.matrix.copy(saved.matrix);
			mesh.matrixAutoUpdate = saved.matrixAutoUpdate;
			mesh.matrixWorldNeedsUpdate = true;
		}
		group.updateMatrixWorld(true);
	}
}
function resolveWallStyle(cfg, wallId, frontStyle) {
	const s = cfg.three.wallStyles[wallId];
	if (!s || s === "auto") return frontStyle;
	return s;
}

//#endregion
export { auditHouseAssembly, batchStaticMeshes, buildHouse, houseTimberPalette };