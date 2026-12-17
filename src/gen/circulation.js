import { orielRunSpan, planOrielApproach } from "./orielPlan.js";
import { floorCoverHeight, floorJoistWidth, joistHeight, longitudinalGirderAxes } from "./floorDimensions.js";

//#region ../src/gen/circulation.js
const STAIR_ENVELOPE = Object.freeze({
	minRise: .16,
	maxRise: .21,
	minGoing: .23,
	maxGoing: .32,
	landing: .85,
	holeWidth: 1.05,
	wallMargin: .35
});
function planStraightStair({ rise, width, depth, side = "right", floorIdx = 0 }) {
	const e = STAIR_ENVELOPE;
	if (![
		rise,
		width,
		depth
	].every(Number.isFinite) || rise <= 0) return { issue: "Ungültige Treppenabmessungen." };
	const maxRun = depth - 2 * (e.wallMargin + e.landing), options = [];
	for (let count = Math.ceil(rise / e.maxRise); count <= Math.floor(rise / e.minRise); count++) {
		const stepH = rise / count, stepD = Math.max(e.minGoing, Math.min(e.maxGoing, .63 - 2 * stepH));
		const run = count * stepD, stepRule = 2 * stepH + stepD;
		if (run <= maxRun + 1e-8 && stepRule >= .59 && stepRule <= .65) options.push({
			count,
			stepH,
			stepD,
			run,
			score: Math.abs(stepH - .19)
		});
	}
	if (!options.length) return { issue: `Geschoss ${floorIdx}: kein gerader Lauf mit mindestens 23 cm Auftritt und zwei 85-cm-Anschlussflächen möglich. Gewendelte Treppe oder größerer Grundriss erforderlich.` };
	const inner = .3, outer = inner + e.holeWidth;
	if (outer + e.wallMargin > width / 2) return { issue: `Geschoss ${floorIdx}: für seitlichen Treppenlauf und Mittelbund fehlen Breite (mindestens ${(2 * (outer + e.wallMargin)).toFixed(2)} m).` };
	options.sort((a, b) => a.score - b.score || a.run - b.run);
	const selected = options[0], z0 = -depth / 2 + e.wallMargin + e.landing, z1 = z0 + selected.run;
	const hole = {
		x0: side === "left" ? -outer : inner,
		x1: side === "left" ? -.3 : outer,
		z0,
		z1,
		side
	};
	return {
		...selected,
		hole,
		lowerLanding: {
			...hole,
			z0: z1,
			z1: z1 + e.landing
		},
		upperLanding: {
			...hole,
			z0: z0 - e.landing,
			z1: z0
		}
	};
}
function planTransverseFlights(cfg, dims, levels) {
	if (cfg.three.cellar.enabled || cfg.hasDormer || !cfg.hasGable || Number(cfg.gableCount) !== 1 || cfg.gables[0]?.shape !== "sattel" || Number(cfg.warp) !== 0 || Number(cfg.asym) !== 0 || cfg.floors.some((f) => f.oriel !== "none" || f.turret !== "none")) return null;
	const joistWidth = floorJoistWidth(dims.timber), girderHalfWidth = dims.timber * 1.25 / 2;
	const flights = [];
	let displacement = 0;
	for (let i = 0; i < levels.length - 1; i++) {
		const lower = levels[i], upper = levels[i + 1], width = Math.min(lower.width, upper.width), depth = Math.min(lower.depth, upper.depth);
		const girders = longitudinalGirderAxes(lower.width);
		if (girders.length !== 2) return null;
		const plan = planStraightStair({
			rise: upper.floorY - lower.floorY,
			width: depth,
			depth: width,
			side: i % 2 ? "left" : "right",
			floorIdx: i
		});
		if (plan.issue) return null;
		const leftFace = girders[0] + Math.max(girderHalfWidth, joistWidth / 2);
		displacement = Math.max(displacement, leftFace + 25e-5 + joistWidth + plan.run / 2);
		flights.push({
			...plan,
			floorIdx: i,
			lowerY: lower.floorY,
			upperY: upper.floorY
		});
	}
	for (const flight of flights) {
		const level = levels[flight.floorIdx], shift = displacement - (flight.hole.z0 + flight.hole.z1) / 2;
		const turn = (r) => ({
			x0: r.z0 + shift,
			x1: r.z1 + shift,
			z0: -r.x1,
			z1: -r.x0,
			side: r.side,
			runAxis: "x"
		});
		flight.hole = turn(flight.hole);
		flight.lowerLanding = turn(flight.lowerLanding);
		flight.upperLanding = turn(flight.upperLanding);
		if (flight.upperLanding.x0 < -level.width / 2 + STAIR_ENVELOPE.wallMargin || flight.lowerLanding.x1 > level.width / 2 - STAIR_ENVELOPE.wallMargin) return null;
	}
	return flights;
}
function planReturnStairFlights(cfg, dims, levels) {
	if (levels.length < 2 || Number(cfg.three.depthBays) !== 4 || cfg.three.cellar.enabled || cfg.three.interior.chimney || Number(cfg.warp) !== 0 || Number(cfg.asym) !== 0) return null;
	const envelope = STAIR_ENVELOPE;
	const firstX = dims.timber * 1.25 / 2 + .2, secondX = firstX + envelope.holeWidth + .1, farX = secondX + envelope.holeWidth;
	const openingMargin = .08, depth = Math.min(...levels.map((level) => level.depth));
	const turnZ = -depth / 2 + envelope.wallMargin + envelope.landing + openingMargin;
	const maxRun = depth / 2 - envelope.wallMargin - envelope.landing - turnZ;
	if (levels.some((level) => {
		const girders = longitudinalGirderAxes(level.width);
		return girders.length !== 1 || girders[0] !== 0 || farX + openingMargin > level.width / 2 - envelope.wallMargin;
	})) return null;
	const flights = [];
	for (let floorIdx = 0; floorIdx < levels.length - 1; floorIdx++) {
		const lowerY = levels[floorIdx].floorY, upperY = levels[floorIdx + 1].floorY, rise = upperY - lowerY, choices = [];
		for (let count = Math.ceil(rise / envelope.maxRise); count <= Math.floor(rise / envelope.minRise); count++) {
			if (count % 2) continue;
			const stepH = rise / count, stepD = Math.max(envelope.minGoing, Math.min(envelope.maxGoing, .63 - 2 * stepH));
			const run = count / 2 * stepD, stride = 2 * stepH + stepD;
			if (run <= maxRun && stride >= .59 && stride <= .65) choices.push({
				count,
				run,
				stepH,
				stepD
			});
		}
		if (!choices.length) return null;
		choices.sort((a, b) => Math.abs(a.stepH - .19) - Math.abs(b.stepH - .19));
		const { count, run, stepH, stepD } = choices[0], startZ = turnZ + run, middleY = lowerY + count / 2 * stepH;
		const firstLane = {
			x0: firstX,
			x1: firstX + envelope.holeWidth,
			z0: turnZ,
			z1: startZ
		};
		const secondLane = {
			x0: secondX,
			x1: farX,
			z0: turnZ,
			z1: startZ
		};
		flights.push({
			floorIdx,
			count,
			stepH,
			stepD,
			lowerY,
			upperY,
			middleY,
			hole: {
				x0: firstX - openingMargin,
				x1: farX + openingMargin,
				z0: turnZ - envelope.landing - openingMargin,
				z1: startZ,
				side: "right"
			},
			lowerLanding: {
				...firstLane,
				z0: startZ,
				z1: startZ + envelope.landing
			},
			upperLanding: {
				...secondLane,
				z0: startZ,
				z1: startZ + envelope.landing
			},
			middleLanding: {
				x0: firstX,
				x1: farX,
				z0: turnZ - envelope.landing,
				z1: turnZ
			},
			runs: [{
				hole: firstLane,
				count: count / 2,
				lowerY,
				upperY: middleY,
				direction: "decreasing"
			}, {
				hole: secondLane,
				count: count / 2,
				lowerY: middleY,
				upperY,
				direction: "increasing"
			}]
		});
	}
	return flights;
}
function planParallelAtticFlight(cfg, level, flight) {
	const count = Number(cfg.gableCount), hole = flight?.hole;
	if (!level?.attic || !(count >= 2) || !hole || hole.runAxis || flight.runs || cfg.hasDormer || cfg.three.interior.chimney) return;
	const e = STAIR_ENVELOPE, side = hole.side === "left" ? -1 : 1;
	const span = (level.width + 2 * parseInt(cfg.roofOverhang) * .0115) / count;
	if (count % 2 || !Number.isFinite(span)) return;
	const index = side < 0 ? count / 2 - 1 : count / 2;
	const gable = cfg.gables[index] ?? cfg.gables.at(-1);
	const half = (hole.x1 - hole.x0) / 2, centre = side * span / 2;
	if (Math.abs(centre) + half > level.width / 2 - e.wallMargin || Math.abs(centre) - half < .3) return;
	const dx = centre - (hole.x0 + hole.x1) / 2;
	const hip = [
		"halbwalm",
		"krueppel",
		"walm"
	].includes(gable.shape);
	const free = level.depth / 2 - e.wallMargin - flight.lowerLanding.z1;
	const dz = hip ? Math.min(e.landing, Math.max(0, free * .65)) : 0;
	const left = centre - half, right = centre + half;
	if (level.width / 2 - Math.abs(centre) - half < e.wallMargin + .2 + e.landing) {
		if ((side > 0 ? left - .2 - e.landing : -right - .2 - e.landing) < 0) return;
		flight.corridorSide = side > 0 ? "left" : "right";
	}
	for (const r of [
		hole,
		flight.lowerLanding,
		flight.upperLanding
	]) {
		r.x0 += dx;
		r.x1 += dx;
		r.z0 += dz;
		r.z1 += dz;
	}
	flight.ridgeBay = index;
}
function planCirculation(cfg, dims, { returnStairDraft = false } = {}) {
	const t = dims.timber, cover = floorCoverHeight(cfg.three.interior.floorBoards && cfg.three.interior.enabled);
	const levels = [], flights = [], issues = [];
	if (!cfg.three.interior.enabled) issues.push("Innenausbau ausgeschaltet: Böden und durchgehende Laufwege sind nicht nachgewiesen. Außenansicht bleibt verfügbar; GLB-Export ist gesperrt.");
	let wallY = dims.sockelH;
	for (let i = 0; i < dims.floors.length; i++) {
		let floorY = dims.sockelH + .04;
		if (i) {
			const gap = joistHeight(t, Math.max(dims.floors[i].joistGap, t * 1.2));
			floorY = wallY + gap + cover;
			wallY += gap;
		}
		const over = i ? dims.floors[i].overhang : 0;
		levels.push({
			floorIdx: i,
			wallY,
			floorY,
			width: dims.width + 2 * over,
			depth: dims.depth + 2 * over
		});
		wallY += dims.floors[i].h;
	}
	if (cfg.hasGable) {
		const gap = joistHeight(t, Math.max(parseInt(cfg.corniceH) * .0115, t * 1.3));
		levels.push({
			floorIdx: levels.length,
			attic: true,
			wallY: wallY + gap,
			floorY: wallY + gap + cover,
			width: levels.at(-1).width,
			depth: levels.at(-1).depth
		});
	}
	if (cfg.three.interior.enabled && !cfg.three.interior.stairs && levels.length > 1) issues.push("Treppen ausgeschaltet: obere Geschosse oder Dachboden sind nicht erschlossen. Treppen einschalten; GLB-Export ist gesperrt.");
	if (cfg.three.interior.enabled && cfg.three.interior.stairs) for (let i = 0; i < levels.length - 1; i++) {
		const lower = levels[i], upper = levels[i + 1];
		const flight = planStraightStair({
			rise: upper.floorY - lower.floorY,
			width: Math.min(lower.width, upper.width),
			depth: Math.min(lower.depth, upper.depth),
			side: i % 2 ? "left" : "right",
			floorIdx: i
		});
		flights.push({
			...flight,
			floorIdx: i,
			lowerY: lower.floorY,
			upperY: upper.floorY
		});
	}
	if (flights.some((f) => f.issue)) {
		const alternative = planTransverseFlights(cfg, dims, levels) ?? (returnStairDraft ? planReturnStairFlights(cfg, dims, levels) : null);
		if (alternative) flights.splice(0, flights.length, ...alternative);
		else issues.push(...flights.filter((f) => f.issue).map((f) => f.issue));
	}
	planParallelAtticFlight(cfg, levels.at(-1), flights.at(-1));
	let cellarFlight = null;
	if (cfg.three.cellar.enabled) {
		if (!cfg.three.interior.enabled) issues.push("Kellerzugang benötigt den Innenausbau.");
		if (cfg.three.cellar.vault === "tonne") issues.push("Kellergewölbe: gerahmter Treppendurchbruch und Widerlager noch ungelöst.");
		else if (cfg.three.interior.enabled) {
			const lowerY = -2.1, upperY = levels[0].floorY;
			const plan = planStraightStair({
				rise: upperY - lowerY,
				width: dims.width,
				depth: dims.depth,
				side: "left",
				floorIdx: -2
			});
			cellarFlight = {
				...plan,
				lowerY,
				upperY,
				floorIdx: -2
			};
			if (plan.issue) issues.push("Keller: " + plan.issue);
		}
	}
	const storeyWidths = levels.slice(0, dims.floors.length).map((level) => level.width);
	const passages = levels.map((level) => {
		const zones = [];
		for (const flight of [cellarFlight, ...flights].filter(Boolean)) for (const end of ["lower", "upper"]) {
			const r = flight[`${end}Landing`];
			if (r?.runAxis === "x" && Math.abs(flight[`${end}Y`] - level.floorY) < .001) {
				zones.push({
					x0: r.x0,
					x1: r.x1,
					z0: -level.depth / 2 + .35,
					z1: level.depth / 2 - .35,
					source: `${flight.floorIdx}-${end}`
				});
				continue;
			}
			if (r && flight.runs && Math.abs(flight[`${end}Y`] - level.floorY) < .001) {
				zones.push({
					x0: -level.width / 2 + .35,
					x1: level.width / 2 - .35,
					z0: r.z0,
					z1: level.depth / 2 - .35,
					source: `${flight.floorIdx}-${end}`
				});
				continue;
			}
			if (r && Math.abs(flight[`${end}Y`] - level.floorY) < .001) zones.push({
				x0: -level.width / 2 + .35,
				x1: level.width / 2 - .35,
				z0: end === "upper" ? -level.depth / 2 + .35 : r.z0,
				z1: end === "lower" ? level.depth / 2 - .35 : r.z1,
				source: `${flight.floorIdx}-${end}`
			});
		}
		const sides = /* @__PURE__ */ new Set();
		const adjacent = [cellarFlight, ...flights].filter((f) => f?.hole && (Math.abs(f.lowerY - level.floorY) < .001 || Math.abs(f.upperY - level.floorY) < .001));
		for (const flight of adjacent) {
			const h = flight.hole, side = flight.corridorSide ?? h.side, left = side === "left";
			if (h.runAxis === "x") {
				if (!level.attic) {
					const z0 = h.z1 <= 0 ? h.z1 + .09 : h.z0 - .09 - .85;
					zones.push({
						x0: -level.width / 2 + .35,
						x1: level.width / 2 - .35,
						z0,
						z1: z0 + .85,
						source: `side-corridor-${h.side}`
					});
				}
				continue;
			}
			if (sides.has(h.side) || level.attic) continue;
			sides.add(h.side);
			const x0 = left ? h.x0 - .2 - .85 : h.x1 + .2, x1 = x0 + .85;
			if (x0 >= -level.width / 2 + .35 && x1 <= level.width / 2 - .35) zones.push({
				x0,
				x1,
				z0: -level.depth / 2 + .35,
				z1: level.depth / 2 - .35,
				source: `side-corridor-${side}`
			});
			else if (!flight.runs) {
				const requiredWidth = 2 * (Math.max(Math.abs(x0), Math.abs(x1)) + STAIR_ENVELOPE.wallMargin);
				issues.push(`Geschoss ${level.floorIdx}: Der äußere Verbindungsflur neben der Treppe benötigt mindestens ${requiredWidth.toFixed(2)} m Hausbreite; vorhanden sind ${level.width.toFixed(2)} m.`);
			}
		}
		const oriel = orielRunSpan(cfg, dims.cols, storeyWidths, t, level.floorIdx);
		if (oriel) {
			const { reservation } = planOrielApproach(oriel.centerX, level.depth / 2);
			zones.push({
				...reservation,
				source: `oriel-approach-${level.floorIdx}`
			});
		}
		return zones;
	});
	const transverseDraft = flights.some((flight) => flight.hole?.runAxis === "x") ? { transverseDraftReason: "Quertreppe als Vorschau: Der vollständige Abbund von Wangen, Stufen, Geländer und Deckenwechseln ist noch offen." } : {};
	const returnDraft = flights.some((flight) => flight.runs) ? { returnStairDraftReason: "Zweiläufige Treppe als Vorschau: Der vollständige Treppen- und Hausabbund ist noch offen." } : {};
	return {
		levels,
		flights,
		cellarFlight,
		passages,
		planningIssues: [...issues],
		issues,
		status: issues.length ? "unresolved" : "stairs-planned",
		routeVerified: false,
		...transverseDraft,
		...returnDraft
	};
}

//#endregion
export { STAIR_ENVELOPE, planCirculation, planStraightStair };