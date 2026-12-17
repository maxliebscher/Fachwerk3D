import { planOrielApproach } from "./orielPlan.js";
import { prepareFloorCoverage } from "./floorCoverage.js";
import { auditLandings } from "./landingAudit.js";
import { auditTurretUpperWalkAfterRoof } from "./turretUpperWalk.js";
import * as T from "three";

//#region ../src/gen/orielAccess.js
function auditTurretAccess(group, { plans = group.userData.turretFloorPlans || [], passages = group.userData.turretPassages || [] } = {}) {
	const findings = [], connections = [], targets = [], matchedWalks = /* @__PURE__ */ new Set();
	const walks = [], environment = [];
	group.traverse((node) => {
		if (node.isMesh) environment.push(node);
		if (!node.isMesh && node.userData.upperTurretWalk?.schema === "current-turret-upper-walk-preview-v1") walks.push(node);
	});
	for (const plan of plans) {
		const side = plan.center[0] < 0 ? "left" : "right";
		const passage = passages.find((p) => p.floorIdx === plan.floorIdx && p.side === side);
		if (!passage) {
			findings.push({
				kind: "turret-missing-passage",
				floorIdx: plan.floorIdx,
				side
			});
			continue;
		}
		const x = (passage.worldX0 + passage.worldX1) / 2, z = passage.wallZ;
		if (passage.worldX1 - passage.worldX0 < .6 - 1e-8) {
			findings.push({
				kind: "turret-passage-too-narrow",
				floorIdx: plan.floorIdx,
				side
			});
			continue;
		}
		const inside = {
			id: `turret-${side}-${plan.floorIdx}-inside`,
			floorIdx: plan.floorIdx,
			x,
			z: z - .65,
			floorY: plan.floorTop
		};
		const currentWalks = walks.filter((node) => node.userData.upperTurretWalk.floorIdx === plan.floorIdx && node.userData.upperTurretWalk.side === side);
		if (currentWalks.length) {
			const local = [], target = {
				id: `turret-${side}-${plan.floorIdx}-upper-deck`,
				kind: "turret-upper-deck",
				fromFloorIdx: plan.floorIdx,
				fromFloorY: plan.floorTop,
				fromAnchorId: inside.id,
				sourceAnchor: { ...inside },
				upperY: null,
				port: null,
				passed: false,
				findings: local
			};
			currentWalks.forEach((walk) => matchedWalks.add(walk));
			targets.push(target);
			let outside = null;
			try {
				const walk = currentWalks[0], data = walk.userData.upperTurretWalk, route = data.walkingPlan;
				if (currentWalks.length !== 1 || data.floorKey !== plan.key || Math.abs(data.lowerY - plan.floorTop) > 2e-6 || !route?.passageApproach || !route.passageEntry || Math.hypot(route.passageEntry[0] - inside.x, route.passageEntry[1] - inside.z) > 1e-6) throw Error("Der obere Turmlauf ist nicht an diesen Durchgang und Boden gebunden.");
				if (!Number.isFinite(data.upperY) || data.upperY <= plan.floorTop || !Array.isArray(route.exit) || route.exit.length < 3 || route.exit.some((point) => !Array.isArray(point) || point.length !== 2 || !point.every(Number.isFinite))) throw Error("Das obere Turmpodest hat keinen gemessenen Austritt am tatsächlichen Oberdatum.");
				const decks = [];
				walk.traverse((node) => {
					if (node.isMesh && node.name === "upper-turret-deck") decks.push(node);
				});
				const deck = decks[0];
				if (decks.length !== 1 || !environment.includes(deck) || deck.userData.kind !== "dielen" || deck.userData.upperTurretWalk !== true || deck.userData.floorIdx !== plan.floorIdx + 1) throw Error("Das obere Turmpodest hat keine eindeutige aktuelle Deckfläche.");
				deck.updateWorldMatrix(true, false, true);
				const deckBounds = new T.Box3().setFromObject(deck, true);
				if (Math.abs(deckBounds.max.y - data.upperY) > 2e-6) throw Error("Das obere Turmpodest liegt nicht am tatsächlichen Austrittsdatum.");
				const exitCoverage = prepareFloorCoverage([deck], data.upperY, { heightTolerance: 2e-6 })({ outline: route.exit });
				target.upperY = data.upperY;
				target.port = {
					id: target.id,
					x: route.exit.reduce((sum, point) => sum + point[0] / route.exit.length, 0),
					z: route.exit.reduce((sum, point) => sum + point[1] / route.exit.length, 0),
					floorY: data.upperY,
					exit: route.exit.map((point) => point.slice())
				};
				target.deckUuid = deck.uuid;
				target.exitCoverage = exitCoverage;
				if (!exitCoverage.covered) local.push({
					kind: "turret-upper-exit-missing-deck-coverage",
					floorIdx: plan.floorIdx,
					side,
					uncoveredAreaM2: exitCoverage.uncoveredArea ?? null
				});
				const entry = route.entry.reduce((sum, point) => sum.map((value, i) => value + point[i] / route.entry.length), [0, 0]);
				outside = {
					x: entry[0],
					z: entry[1],
					floorY: plan.floorTop
				};
				const measured = auditTurretUpperWalkAfterRoof(walk, environment);
				local.push(...measured.findings.map((row) => ({
					...row,
					kind: "turret-upper-walk-access",
					floorIdx: plan.floorIdx,
					side
				})));
				if (!measured.passed && measured.findings.length === 0) local.push({
					kind: "turret-upper-walk-local-audit-failed",
					floorIdx: plan.floorIdx,
					side
				});
			} catch (error) {
				local.push({
					kind: "turret-upper-walk-plan-invalid",
					floorIdx: plan.floorIdx,
					side,
					message: error.message
				});
			}
			target.passed = local.length === 0;
			target.findings = local;
			findings.push(...local);
			connections.push({
				inside,
				outside,
				path: outside ? [inside, outside] : [],
				clear: local.length === 0,
				side
			});
			continue;
		}
		const outside = {
			x: plan.center[0],
			z: Math.max(plan.center[1], z + .45),
			floorY: plan.floorTop
		};
		const points = [
			[x, inside.z],
			[x, z + .55],
			[outside.x, z + .55],
			[outside.x, outside.z]
		];
		const local = [];
		for (let i = 1; i < points.length; i++) {
			const a = points[i - 1], b = points[i], r = {
				x0: Math.min(a[0], b[0]) - .38,
				x1: Math.max(a[0], b[0]) + .38,
				z0: Math.min(a[1], b[1]) - .38,
				z1: Math.max(a[1], b[1]) + .38
			};
			const result = auditLandings(group, [{
				floorIdx: plan.floorIdx,
				lowerY: plan.floorTop,
				lowerLanding: r
			}], 1.9);
			local.push(...result.findings.map((f) => ({
				...f,
				kind: `turret-${f.kind}`,
				side,
				segment: i - 1
			})));
		}
		findings.push(...local);
		connections.push({
			inside,
			outside,
			path: points.map(([x, z]) => ({
				x,
				z,
				floorY: plan.floorTop
			})),
			clear: local.length === 0,
			side
		});
	}
	for (const walk of walks) if (!matchedWalks.has(walk)) {
		const data = walk.userData.upperTurretWalk, side = data.side, floorIdx = data.floorIdx, id = ["left", "right"].includes(side) && Number.isInteger(floorIdx) ? `turret-${side}-${floorIdx}-upper-deck` : `turret-invalid-upper-deck-${walk.uuid}`, row = {
			kind: "turret-upper-walk-plan-missing",
			floorIdx: Number.isInteger(floorIdx) ? floorIdx : null,
			side: side ?? null,
			message: "Der tatsächliche obere Turmlauf hat keinen passenden aktuellen Turmgeschoss- und Durchgangsplan."
		};
		findings.push(row);
		targets.push({
			id,
			kind: "turret-upper-deck",
			fromFloorIdx: floorIdx,
			fromFloorY: null,
			fromAnchorId: Number.isInteger(floorIdx) && ["left", "right"].includes(side) ? `turret-${side}-${floorIdx}-inside` : null,
			sourceAnchor: null,
			upperY: Number.isFinite(data.upperY) ? data.upperY : null,
			port: null,
			passed: false,
			reason: "turret-upper-walk-plan-missing",
			findings: [row]
		});
	}
	return {
		findings,
		connections,
		targets,
		checkedCount: plans.length,
		routeVerified: false,
		limitations: "60x190 cm swept passage-to-turret envelope; main-room anchor checked separately. Not exhaustive turret floor coverage or structural certification."
	};
}
function auditOrielAccess(group, plans = group.userData.orielAccessPlans || []) {
	const findings = [], connections = [];
	for (const plan of plans) {
		const x = (plan.outline[0][0] + plan.outline[3][0]) / 2;
		const depth = plan.outline[1][1] - plan.wallZ;
		const { insideZ, halfWidthWithAuditInset, reservation } = planOrielApproach(x, plan.wallZ);
		const inside = {
			id: `oriel-${plan.floorIdx}-inside`,
			floorIdx: plan.floorIdx,
			x,
			z: insideZ,
			floorY: plan.floorTop
		};
		const outside = {
			x,
			z: plan.wallZ + depth - .4,
			floorY: plan.floorTop
		};
		if (depth <= .45) {
			findings.push({
				kind: "oriel-insufficient-depth",
				floorIdx: plan.floorIdx,
				depth
			});
			connections.push({
				inside,
				outside,
				clear: false
			});
			continue;
		}
		const r = {
			...reservation,
			z1: outside.z + halfWidthWithAuditInset
		};
		const result = auditLandings(group, [{
			floorIdx: plan.floorIdx,
			lowerY: plan.floorTop,
			lowerLanding: r
		}], 1.9);
		findings.push(...result.findings.map((f) => ({
			...f,
			kind: `oriel-${f.kind}`
		})));
		connections.push({
			inside,
			outside,
			clear: result.findings.length === 0
		});
	}
	return {
		findings,
		connections,
		checkedCount: plans.length,
		routeVerified: false
	};
}

//#endregion
export { auditOrielAccess, auditTurretAccess };