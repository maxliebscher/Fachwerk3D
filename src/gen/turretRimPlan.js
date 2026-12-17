import { intersectConvex, subtractConvex } from "./perimeterFill.js";
import { auditMachiningExactPartitionPreservation, machinedStock } from "./machinedStock.js";
import { sharedRimEdge } from "./turretPlan.js";
import { stockPathCollisions } from "./assemblyAudit.js";
import { planHorizontalTenon } from "./tenonPlan.js";
import { machiningSeparation } from "./turretJoinery.js";

//#region ../src/gen/turretRimPlan.js
function planRimDisassembly(model, members, { allowCornerPairs = false, fixed = [], diagnostics = false, cornerPlan = null } = {}) {
	if (fixed.some((o) => !o.id || !o.cells?.length)) throw new Error("Unverified fixed assembly obstacle");
	const pending = new Set(model.rims.map((_, i) => i)), sequence = [];
	let blockedPaths = [];
	const all = [...model.carriers, ...model.rims].flatMap((p) => p.cells), points = all.flatMap((c) => c.outline);
	const span = Math.max(Math.max(...points.map((p) => p[0])) - Math.min(...points.map((p) => p[0])), Math.max(...points.map((p) => p[1])) - Math.min(...points.map((p) => p[1]))) + 1;
	const lift = Math.max(...all.map((c) => c.top)) - Math.min(...all.map((c) => c.bottom)) + 1;
	const cornerJoints = allowCornerPairs ? (cornerPlan ?? planRimCornerLaps(members)).joints : [];
	while (pending.size) {
		blockedPaths = [];
		let removed = false;
		const groups = [...[...pending].map((i) => [i])];
		for (const c of cornerJoints) if (pending.has(c.upper) && pending.has(c.lower) && !groups.some((g) => g.length === 2 && g.includes(c.upper) && g.includes(c.lower))) groups.push([c.upper, c.lower]);
		for (const group of groups) {
			const i = group.find((k) => model.links.some((l) => l.memberIndex === k)) ?? group[0];
			const angle = Math.PI / 8 + (members[i].facet + .5) * Math.PI / 4;
			const paths = [
				[
					0,
					lift,
					0
				],
				[
					-Math.sin(angle) * span,
					0,
					Math.cos(angle) * span
				],
				[
					Math.sin(angle) * span,
					0,
					-Math.cos(angle) * span
				],
				[
					Math.cos(angle) * span,
					0,
					Math.sin(angle) * span
				]
			].map((v) => [[
				0,
				0,
				0
			], v]);
			const link = model.links.find((l) => l.memberIndex === i);
			if (link) {
				const length = Math.hypot(...link.withdrawal), u = link.withdrawal.map((v) => v / length);
				for (const d of [
					link.releaseTravel ?? length,
					.07,
					.2,
					.4
				]) paths.push([
					[
						0,
						0,
						0
					],
					[
						u[0] * d,
						0,
						u[1] * d
					],
					[
						u[0] * d,
						lift,
						u[1] * d
					]
				]);
			}
			const obstacles = [
				...fixed,
				...model.carriers.map((p, k) => ({
					id: `carrier-${k}`,
					cells: p.cells
				})),
				...[...pending].filter((j) => !group.includes(j)).map((j) => ({
					id: `rim-${j}`,
					cells: model.rims[j].cells
				}))
			];
			const cells = group.flatMap((j) => model.rims[j].cells);
			const path = paths.find((p) => {
				if (!diagnostics) return !obstacles.some((o) => stockPathCollisions([o], cells, p).findings.length);
				const hits = stockPathCollisions(obstacles, cells, p).findings;
				if (hits.length) blockedPaths.push({
					members: [...group],
					path: p,
					findings: hits
				});
				return !hits.length;
			});
			if (path) {
				sequence.push({
					members: group,
					path,
					checkedObstacles: obstacles.map((o) => o.id)
				});
				group.forEach((j) => pending.delete(j));
				removed = true;
				break;
			}
		}
		if (!removed) break;
	}
	return {
		sequence,
		unresolved: [...pending],
		blockedPaths: pending.size ? blockedPaths : [],
		allowCornerPairs,
		checkedExternal: fixed.length,
		limitations: "Listed frame stock, explicit external obstacles and translational candidate paths only; removed pieces parked outside the frame envelope. Corner pairs assumed rigidly held. Unlisted main-house parts, handling and temporary support excluded."
	};
}
function offsetConvexRimProfile(profile, offsetM) {
	if (!Number.isFinite(offsetM) || offsetM < 0 || offsetM > .001) throw new Error("Invalid rim side-fit clearance");
	if (offsetM === 0) return profile.map((point) => point.slice());
	const signedArea = profile.reduce((sum, point, index) => {
		const next = profile[(index + 1) % profile.length];
		return sum + point[0] * next[1] - point[1] * next[0];
	}, 0), orientation = Math.sign(signedArea);
	if (!orientation || profile.length < 3) throw new Error("Cannot offset a degenerate rim pocket");
	const edges = profile.map((point, index) => {
		const next = profile[(index + 1) % profile.length], dx = next[0] - point[0], dy = next[1] - point[1], length = Math.hypot(dx, dy);
		if (!(length > 0)) throw new Error("Cannot offset a zero-length rim pocket edge");
		const outward = orientation > 0 ? [dy / length, -dx / length] : [-dy / length, dx / length];
		return {
			point,
			next,
			dir: [dx, dy],
			outward
		};
	});
	return profile.map((point, index) => {
		const previous = edges[(index + profile.length - 1) % profile.length], next = edges[index], a = point.map((value, k) => value + previous.outward[k] * offsetM), b = point.map((value, k) => value + next.outward[k] * offsetM), cross = previous.dir[0] * next.dir[1] - previous.dir[1] * next.dir[0];
		if (Math.abs(cross) < 1e-14) throw new Error("Parallel rim pocket edges have no finite side-fit intersection");
		const delta = [b[0] - a[0], b[1] - a[1]], t = (delta[0] * next.dir[1] - delta[1] * next.dir[0]) / cross;
		return [a[0] + previous.dir[0] * t, a[1] + previous.dir[1] * t];
	});
}
function planRimCornerLaps(members, reach = .18, { bearingMembers = [], preserveProfiles = false, sideClearanceM = 0, protectedFootprintsByMember = [], omitBearingToBearingLaps = false } = {}) {
	if (!Number.isFinite(sideClearanceM) || sideClearanceM < 0 || sideClearanceM > .001) throw new Error("Invalid rim side-fit clearance");
	const distance = members.map(() => Infinity), adjacency = members.map(() => []), queue = [];
	for (const i of bearingMembers) {
		if (!Number.isInteger(i) || !members[i]) throw new Error("Invalid bearing member");
		if (distance[i] !== 0) {
			distance[i] = 0;
			queue.push(i);
		}
	}
	for (let i = 0; i < members.length; i++) for (let j = i + 1; j < members.length; j++) {
		const a = members[i], b = members[j], delta = (a.facet - b.facet + 8) % 8;
		if ((delta === 1 || delta === 7) && Math.abs(a.floorBottom - b.floorBottom) < 1e-6 && Math.abs(a.floorTop - b.floorTop) < 1e-6 && a.parts.some((p) => b.parts.some((q) => sharedRimEdge(p, q)))) {
			adjacency[i].push(j);
			adjacency[j].push(i);
		}
	}
	for (let k = 0; k < queue.length; k++) for (const j of adjacency[queue[k]]) if (distance[j] === Infinity) {
		distance[j] = distance[queue[k]] + 1;
		queue.push(j);
	}
	const additions = members.map(() => []), cuts = members.map(() => []), joints = [];
	for (let i = 0; i < members.length; i++) for (let j = i + 1; j < members.length; j++) {
		const a = members[i], b = members[j], delta = (a.facet - b.facet + 8) % 8;
		if (delta !== 1 && delta !== 7) continue;
		if (omitBearingToBearingLaps && distance[i] === 0 && distance[j] === 0) continue;
		const edge = a.parts.flatMap((p) => b.parts.map((q) => sharedRimEdge(p, q))).find(Boolean);
		if (!edge) continue;
		const upper = distance[i] !== distance[j] ? distance[i] > distance[j] ? i : j : a.facet % 2 === 0 ? i : j, lower = upper === i ? j : i, u = members[upper], l = members[lower];
		if (Math.abs(u.floorBottom - l.floorBottom) > 1e-6 || Math.abs(u.floorTop - l.floorTop) > 1e-6) continue;
		const angle = Math.PI / 8 + (u.facet + .5) * Math.PI / 4, axis = [-Math.sin(angle), Math.cos(angle)];
		const midpoint = edge.a.map((v, k) => (v + edge.b[k]) / 2), points = u.parts.flat(), center = points.reduce((s, p) => s.map((v, k) => v + p[k] / points.length), [0, 0]);
		const sign = Math.sign(axis.reduce((s, v, k) => s + v * (midpoint[k] - center[k]), 0));
		for (const p of rimStockProfiles(u.parts, preserveProfiles)) {
			const extended = hull([...p, ...p.map((v) => v.map((x, k) => x + axis[k] * sign * reach))]);
			for (const q of rimStockProfiles(l.parts, preserveProfiles)) {
				const outline = intersectConvex(extended, q);
				if (area(outline) === 0) continue;
				const exclusions = [...protectedFootprintsByMember[upper] ?? [], ...protectedFootprintsByMember[lower] ?? []], difference = (polygons, cut) => polygons.flatMap((polygon) => subtractConvex(polygon, cut)).filter((polygon) => area(polygon) > 0), additionOutlines = exclusions.reduce(difference, [outline]), expanded = sideClearanceM ? offsetConvexRimProfile(outline, sideClearanceM) : outline, cutOutlines = exclusions.reduce(difference, [expanded]), bottom = (u.floorBottom + u.floorTop) / 2;
				for (const additionOutline of additionOutlines) {
					const prism = {
						outline: additionOutline,
						bottom,
						top: u.floorTop
					};
					additions[upper].push(prism);
					joints.push({
						upper,
						lower,
						...prism,
						sideClearanceM
					});
				}
				for (const cutOutline of cutOutlines) cuts[lower].push({
					outline: cutOutline,
					bottom,
					top: u.floorTop,
					...sideClearanceM ? { sideClearanceM } : {}
				});
			}
		}
	}
	return {
		additions,
		cuts,
		joints
	};
}
function planRimCrossLaps(members, beams, { carrierRecipes = [], minimumRestM = .04 } = {}) {
	if (!Array.isArray(members) || !members.length || !Array.isArray(beams) || beams.length !== 3 || !Number.isFinite(minimumRestM) || minimumRestM <= 0) throw new Error("Invalid current rim carrier cross-lap inputs");
	const polygonArea = (outline) => outline.length < 3 ? 0 : Math.abs(outline.reduce((sum, point, index) => {
		const next = outline[(index + 1) % outline.length];
		return sum + point[0] * next[1] - point[1] * next[0];
	}, 0)) / 2, rows = [], byMember = members.map(() => []), byCarrier = beams.map(() => []), middle = (bottom, top) => (bottom + top) / 2;
	for (let memberIndex = 0; memberIndex < members.length; memberIndex++) {
		const member = members[memberIndex], midY = middle(member.floorBottom, member.floorTop), halfDepth = Math.min(midY - member.floorBottom, member.floorTop - midY);
		if (!(halfDepth >= minimumRestM)) throw new Error("Rim cross-lap would leave less than the unchanged 40 mm vertical model rest");
		for (let beamIndex = 0; beamIndex < beams.length; beamIndex++) {
			const beam = beams[beamIndex];
			if (Math.abs(member.floorBottom - beam.floorBottom) > 1e-8 || Math.abs(member.floorTop - beam.floorTop) > 1e-8) continue;
			const intersectionRows = [];
			for (let sourcePartIndex = 0; sourcePartIndex < member.parts.length; sourcePartIndex++) {
				const outline = intersectConvex(member.parts[sourcePartIndex], beam.outline), areaM2 = polygonArea(outline);
				if (areaM2 > 0) intersectionRows.push({
					sourcePartIndex,
					outline,
					areaM2
				});
			}
			for (const hit of intersectionRows) {
				const row = {
					schema: "macro-rim-carrier-cross-lap-v1",
					memberIndex,
					facet: member.facet,
					facetId: member.facetId ?? `rim-facet-${member.facet}`,
					beamIndex,
					carrierRole: [
						"primary-grat",
						"front-side",
						"outer"
					][beamIndex],
					sourcePartIndex: hit.sourcePartIndex,
					outline: hit.outline.map((point) => point.slice()),
					bottom: member.floorBottom,
					top: member.floorTop,
					seatY: midY,
					rimSourceOutline: member.parts[hit.sourcePartIndex].map((point) => point.slice()),
					carrierSourceOutline: beam.outline.map((point) => point.slice()),
					memberRemovedBandM: [member.floorBottom, midY],
					carrierRemovedBandM: [midY, beam.floorTop],
					memberRemainingDepthM: halfDepth,
					carrierRemainingDepthM: halfDepth,
					minimumRestM,
					actualPlanAreaM2: hit.areaM2,
					plannedContactAreaM2: hit.areaM2,
					plannedSourceRemovedVolumeM3: hit.areaM2 * halfDepth,
					memberSourceRole: "rim-facet-source-blank",
					carrierSourceStockIndex: 0,
					gravityRole: "rim-down-face-to-carrier-up-face",
					cutterRule: "use-full-opposite-source-stock-profile-and-let-native-difference-clip-to-host",
					sourceEvolution: "reciprocal-half-lap-on-the-common-current-source-profile"
				};
				rows.push(row);
				byMember[memberIndex].push(row);
				byCarrier[beamIndex].push(row);
			}
		}
	}
	const supportedCarrierIndexes = byCarrier.flatMap((rows, index) => rows.length ? [index] : []);
	if (supportedCarrierIndexes.length !== beams.length) throw new Error("Current rim source blank does not cross all three actual carrier profiles");
	if (!rows.length) throw new Error("Current rim source blank has no positive actual carrier cross-lap intersections");
	for (const row of rows) {
		const oldCuts = carrierRecipes[row.beamIndex]?.cuts ?? [];
		for (const existing of oldCuts) {
			const rest = machiningSeparation({
				outline: row.outline,
				bottom: row.carrierRemovedBandM[0],
				top: row.carrierRemovedBandM[1]
			}, existing);
			if (Number.isFinite(rest) && rest < minimumRestM - 1e-8) throw new Error(`Rim cross-lap leaves ${Math.round(rest * 1e3)} mm to an existing carrier cut, below the unchanged model rest`);
		}
	}
	return {
		schema: "macro-current-rim-carrier-cross-lap-plan-v1",
		rows,
		byMember,
		byCarrier,
		supportedCarrierIndexes,
		protectedFootprintsByMember: byMember.map((rows) => rows.map((row) => row.outline.map((point) => point.slice()))),
		minimumRestM,
		allCurrentCarrierRolesCrossed: supportedCarrierIndexes.length === beams.length,
		limitations: "Actual finite source-profile crossings use reciprocal half-laps. The remaining source depth is measured from the current common section; no strength, fastening or historic exact-parity claim is made."
	};
}
function mergeConvexRimParts(parts) {
	const result = parts.map((p) => p.map((v) => [...v]));
	let changed = true;
	while (changed) {
		changed = false;
		outer: for (let i = 0; i < result.length; i++) for (let j = i + 1; j < result.length; j++) {
			if (!sharedRimEdge(result[i], result[j])) continue;
			const joined = hull([...result[i], ...result[j]]);
			if (Math.abs(area(joined) - area(result[i]) - area(result[j])) > 1e-12) continue;
			result[i] = joined;
			result.splice(j, 1);
			changed = true;
			break outer;
		}
	}
	return result;
}
function float32RimParts(parts, context = {}) {
	const kept = [];
	for (let partIndex = 0; partIndex < parts.length; partIndex++) {
		const p = parts[partIndex];
		const sourceArea = area(p), encodedArea = area(p.map((v) => v.map(Math.fround)));
		if (!Number.isFinite(sourceArea) || sourceArea === 0) throw new Error("Rim profile has no positive source area");
		if (!Number.isFinite(encodedArea) || encodedArea === 0) {
			const error = /* @__PURE__ */ new Error("Positive rim profile collapses at render precision");
			const encodedOutline = p.map((v) => v.map(Math.fround)), min = [0, 1].map((axis) => Math.min(...p.map((v) => v[axis]))), max = [0, 1].map((axis) => Math.max(...p.map((v) => v[axis])));
			const edgeLengths = p.map((a, i) => Math.hypot(a[0] - p[(i + 1) % p.length][0], a[1] - p[(i + 1) % p.length][1]));
			const witness = {
				kind: "rim-profile-float32-collapse",
				memberIndex: context.memberIndex ?? null,
				facet: context.facet ?? null,
				floorBottom: context.floorBottom ?? null,
				floorTop: context.floorTop ?? null,
				partIndex,
				outline: p.map((v) => v.slice()),
				float32Outline: encodedOutline,
				sourceAreaM2: sourceArea,
				float32AreaM2: encodedArea,
				bounds: {
					min,
					max
				},
				minimumSourceEdgeM: Math.min(...edgeLengths),
				limitation: "2D source profile precision witness only; no volume loss or receiver claim."
			};
			error.fragment = witness;
			error.precisionAudit = {
				schema: "rim-float32-profile-collapse-witness-v1",
				exactPolygonCount: parts.length,
				legacyPolygonCount: kept.length,
				positiveExactCellCount: parts.length,
				mismatchCount: 1,
				lostRetainedVolumeExactM3: null,
				lostRetainedVolumeM3: null,
				extraRetainedVolumeExactM3: null,
				extraRetainedVolumeM3: null,
				findings: [witness]
			};
			throw error;
		}
		kept.push(p);
	}
	return {
		kept,
		collapsed: []
	};
}
function rimStockProfiles(parts, preserveProfiles, context = {}) {
	const profiles = mergeConvexRimParts(parts);
	return preserveProfiles ? profiles : float32RimParts(profiles, context).kept;
}
function planRimMachining(members, beams, selection, carrierRecipes = [], cornerPlan = null, { preserveProfiles = false, crossLapPlan = null } = {}) {
	if (selection.conflicts?.length) {
		const error = /* @__PURE__ */ new Error("Conflicting rim mortises: assembly rejected");
		error.conflicts = selection.conflicts.map((f) => ({
			...f,
			members: [selection.candidates[f.a]?.memberIndex, selection.candidates[f.b]?.memberIndex]
		}));
		throw error;
	}
	const valid = selection.candidates.filter((c) => !c.issue), links = [];
	return {
		carriers: beams.map((b, beamIndex) => {
			const old = carrierRecipes[beamIndex];
			let stock = {
				outline: b.outline,
				bottom: b.floorBottom,
				top: b.floorTop
			};
			if (old && (!Array.isArray(old.stocks) || old.stocks.length !== 2)) throw new Error("Unsupported existing carrier stock recipe");
			if (old) {
				if (!b.headExtension) throw new Error("Missing shared carrier extension");
				const original = old.stocks[0];
				stock = {
					...original,
					outline: hull([...original.outline, ...original.outline.map((p) => p.map((v, i) => v + b.headExtension[i]))])
				};
			}
			const crossCuts = (crossLapPlan?.byCarrier?.[beamIndex] ?? []).map((row) => ({
				outline: row.rimSourceOutline.map((point) => point.slice()),
				bottom: row.carrierRemovedBandM[0],
				top: row.carrierRemovedBandM[1],
				sourceStockIndexes: [0],
				crossLapRole: "carrier-upper-half",
				memberIndex: row.memberIndex,
				sourcePartIndex: row.sourcePartIndex,
				seatY: row.seatY,
				cutterRule: row.cutterRule
			}));
			return {
				stocks: old ? [stock, ...old.stocks.slice(1)] : stock,
				cuts: [
					...old?.cuts || [],
					...valid.filter((c) => c.beamIndex === beamIndex).map((c) => c.mortise),
					...crossCuts
				]
			};
		}),
		rims: members.map((m, memberIndex) => {
			const parts = rimStockProfiles(m.parts, preserveProfiles, {
				memberIndex,
				facet: m.facet,
				floorBottom: m.floorBottom,
				floorTop: m.floorTop
			});
			if (!parts.length) throw new Error("Entire rim member collapses at render precision");
			const profileStockCount = parts.length, cornerStocks = cornerPlan?.additions[memberIndex] || [], stocks = [...parts.map((outline) => ({
				outline,
				bottom: m.floorBottom,
				top: m.floorTop
			})), ...cornerStocks];
			for (const c of valid.filter((c) => c.memberIndex === memberIndex)) {
				links.push({
					memberIndex,
					beamIndex: c.beamIndex,
					tenonIndex: stocks.length,
					withdrawal: c.withdrawal,
					releaseTravel: c.depth + .002
				});
				stocks.push(c.tenon);
			}
			const crossCuts = (crossLapPlan?.byMember?.[memberIndex] ?? []).map((row) => ({
				outline: row.carrierSourceOutline.map((point) => point.slice()),
				bottom: row.memberRemovedBandM[0],
				top: row.memberRemovedBandM[1],
				sourceStockIndexes: Array.from({ length: profileStockCount }, (_, index) => index),
				crossLapRole: "rim-lower-half",
				beamIndex: row.beamIndex,
				sourcePartIndex: row.sourcePartIndex,
				seatY: row.seatY,
				cutterRule: row.cutterRule
			}));
			return {
				stocks,
				cuts: [...cornerPlan?.cuts[memberIndex] || [], ...crossCuts],
				sourceProfileStockCount: profileStockCount,
				cornerStockCount: cornerStocks.length,
				crossLapCount: (crossLapPlan?.byMember?.[memberIndex] ?? []).length
			};
		}),
		links,
		crossLapPlan,
		collapsedFragments: [],
		unresolved: selection.candidates.filter((c) => c.issue)
	};
}
function compileRimTrial(members, beams, selection, carrierRecipes = [], cornerPlan = null) {
	const plan = planRimMachining(members, beams, selection, carrierRecipes, cornerPlan);
	const geometries = [];
	const compile = (recipe) => {
		const precisionAudit = auditMachiningExactPartitionPreservation(recipe.stocks, recipe.cuts);
		if (!precisionAudit.passed) {
			const error = /* @__PURE__ */ new Error("Rim machining would lose a positive exact source cell under EPS/pointKey");
			error.precisionAudit = precisionAudit;
			throw error;
		}
		try {
			const compiled = machinedStock(recipe.stocks, recipe.cuts);
			geometries.push(compiled.geometry);
			return {
				...compiled,
				recipe,
				precisionAudit
			};
		} catch (error) {
			error.precisionAudit ??= precisionAudit;
			error.polygons = [...Array.isArray(recipe.stocks) ? recipe.stocks : [recipe.stocks], ...recipe.cuts].map((p) => ({
				outline: p.outline,
				stockCount: Array.isArray(recipe.stocks) ? recipe.stocks.length : 1,
				area: area(p.outline),
				minEdge: Math.min(...p.outline.map((a, i) => Math.hypot(a[0] - p.outline[(i + 1) % p.outline.length][0], a[1] - p.outline[(i + 1) % p.outline.length][1])))
			})).filter((p) => p.area < 1e-8 || p.minEdge < 1e-6);
			throw error;
		}
	};
	try {
		return {
			...plan,
			carriers: plan.carriers.map(compile),
			rims: plan.rims.map(compile)
		};
	} catch (error) {
		for (const geometry of geometries) geometry.dispose();
		throw error;
	}
}
function rimMortiseConflicts(candidates, minRest = .04) {
	const conflicts = [];
	for (let i = 0; i < candidates.length; i++) for (let j = i + 1; j < candidates.length; j++) {
		const a = candidates[i], b = candidates[j];
		if (a.issue || b.issue || a.beamIndex !== b.beamIndex) continue;
		const rest = machiningSeparation(a.mortise, b.mortise);
		if (rest < minRest) conflicts.push({
			a: i,
			b: j,
			beamIndex: a.beamIndex,
			rest,
			minRest
		});
	}
	return conflicts;
}
function topEntryRimSelection(selection, beams, { flare = .01, height = .08, minRest = .04 } = {}) {
	if (![
		flare,
		height,
		minRest
	].every((v) => Number.isFinite(v) && v > 0)) throw new Error("Invalid top-entry model dimensions");
	const candidates = selection.candidates.map((c) => {
		if (c.issue) return c;
		const b = beams[c.beamIndex], length = Math.hypot(...c.withdrawal), u = c.withdrawal.map((v) => v / length), v = [-u[1], u[0]];
		const poly = b.outline;
		const orientation = Math.sign(poly.reduce((s, a, i) => {
			const q = poly[(i + 1) % poly.length];
			return s + a[0] * q[1] - a[1] * q[0];
		}, 0));
		const entry = poly.map((a, i) => {
			const q = poly[(i + 1) % poly.length], l = Math.hypot(q[0] - a[0], q[1] - a[1]);
			return {
				a,
				n: [orientation * (q[1] - a[1]) / l, -orientation * (q[0] - a[0]) / l]
			};
		}).find((e) => Math.abs(e.n.reduce((s, n, i) => s + n * (c.contact[i] - e.a[i]), 0)) < 1e-5 && e.n.reduce((s, n, i) => s + n * u[i], 0) > .25);
		if (!entry) return {
			...c,
			issue: "Top-entry lap: missing entry plane."
		};
		const nu = entry.n.reduce((s, n, i) => s + n * u[i], 0), nv = entry.n.reduce((s, n, i) => s + n * v[i], 0);
		const acrossPlane = v.map((x, i) => x - u[i] * nv / nu);
		const widen = (outline) => outline.map((p) => {
			const d = -p.reduce((s, x, i) => s + (x - c.contact[i]) * entry.n[i], 0) / nu;
			const across = p.reduce((s, x, i) => s + (x - c.contact[i]) * v[i], 0);
			const expansion = flare * Math.max(0, d) / c.depth * Math.sign(across);
			return p.map((x, i) => x + acrossPlane[i] * expansion);
		});
		const bottom = b.floorTop - height;
		const tenon = {
			outline: widen(c.tenon.outline),
			bottom,
			top: b.floorTop
		};
		const mortise = {
			outline: tenon.outline.map((p) => [...p]),
			bottom,
			top: b.floorTop + .002
		};
		let rest = bottom - b.floorBottom;
		for (let i = 0; i < poly.length; i++) {
			const a = poly[i], q = poly[(i + 1) % poly.length], len = Math.hypot(q[0] - a[0], q[1] - a[1]);
			const inside = (p) => orientation * ((q[0] - a[0]) * (p[1] - a[1]) - (q[1] - a[1]) * (p[0] - a[0])) / len;
			if (Math.abs(inside(c.contact)) < 1e-5) continue;
			rest = Math.min(rest, ...mortise.outline.map(inside));
		}
		if (rest < minRest - 1e-8) return {
			...c,
			issue: `Top-entry lap: remaining stock ${Math.round(rest * 1e3)} mm below model minimum.`,
			rest
		};
		return {
			...c,
			tenon,
			mortise,
			rest,
			topEntry: true,
			limitations: "Planar top-entry lap; model dimensions only. No strength or historical detail equivalence established."
		};
	});
	return {
		...selection,
		candidates,
		conflicts: rimMortiseConflicts(candidates, minRest),
		solved: false
	};
}
const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
const area = (p) => Math.abs(p.reduce((s, a, i) => {
	const b = p[(i + 1) % p.length];
	return s + a[0] * b[1] - a[1] * b[0];
}, 0)) / 2;
function hull(points) {
	const sorted = points.map((p) => [...p]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
	const half = (ps) => {
		const h = [];
		for (const p of ps) {
			while (h.length > 1 && cross(h.at(-2), h.at(-1), p) <= 1e-10) h.pop();
			h.push(p);
		}
		return h;
	};
	return [...half(sorted).slice(0, -1), ...half(sorted.reverse()).slice(0, -1)];
}
function extendedRimCarriers(beams, extension = .25) {
	if (!Number.isFinite(extension) || extension <= 0) throw new Error("Invalid carrier extension");
	return beams.map((b) => {
		const dx = b.b[0] - b.a[0], dz = b.b[2] - b.a[2], length = Math.hypot(dx, dz);
		if (length < 1e-6) throw new Error("Missing carrier axis");
		const offset = [dx / length * extension, dz / length * extension];
		return {
			...b,
			headExtension: offset,
			outline: hull([...b.outline, ...b.outline.map((p) => p.map((v, i) => v + offset[i]))]),
			b: [
				b.b[0] + offset[0],
				b.b[1],
				b.b[2] + offset[1]
			]
		};
	});
}
function rimTenonCandidates(member, beams, contactFraction = .5, depth = .06, { entryOnly = false } = {}) {
	const outline = member.sourceBlankMode === "whole-facet-minus-house-v1" && Array.isArray(member.sourceBlankOutline) ? member.sourceBlankOutline.map((point) => point.slice()) : hull(member.parts.flat());
	const stock = {
		outline,
		bottom: member.floorBottom,
		top: member.floorTop
	};
	const mid = member.sourceBlankMode === "whole-facet-minus-house-v1" && Array.isArray(member.sourceBlankCenter) ? member.sourceBlankCenter.slice() : outline.reduce((s, p) => [s[0] + p[0] / outline.length, s[1] + p[1] / outline.length], [0, 0]);
	const angle = Math.PI / 8 + (member.facet + .5) * Math.PI / 4, tangent = [-Math.sin(angle), Math.cos(angle)];
	return member.contacts.map((c) => {
		const contact = c.a.map((v, i) => v + (c.b[i] - v) * contactFraction), sign = Math.sign(tangent.reduce((s, v, i) => s + v * (mid[i] - contact[i]), 0));
		const b = beams[c.beamIndex];
		if (!b) return { issue: "Empfänger fehlt." };
		const receiver = {
			outline: b.outline,
			bottom: b.floorBottom,
			top: b.floorTop
		};
		let direction = tangent.map((v) => v * sign), planningStock = stock;
		if (entryOnly) {
			const signed = receiver.outline.reduce((s, a, i) => {
				const q = receiver.outline[(i + 1) % receiver.outline.length];
				return s + a[0] * q[1] - a[1] * q[0];
			}, 0);
			const edge = receiver.outline.map((a, i) => {
				const q = receiver.outline[(i + 1) % receiver.outline.length], l = Math.hypot(q[0] - a[0], q[1] - a[1]);
				return {
					a,
					n: [Math.sign(signed) * (q[1] - a[1]) / l, -Math.sign(signed) * (q[0] - a[0]) / l]
				};
			}).find((e) => Math.abs(e.n.reduce((s, n, i) => s + n * (contact[i] - e.a[i]), 0)) < 1e-5);
			if (!edge) return {
				beamIndex: c.beamIndex,
				issue: "Top-entry: shared receiver edge missing."
			};
			direction = tangent.map((v) => v * Math.sign(tangent.reduce((s, v, i) => s + v * edge.n[i], 0)));
			planningStock = {
				...stock,
				outline: [
					c.a,
					c.b,
					c.b.map((v, i) => v + edge.n[i] * .01),
					c.a.map((v, i) => v + edge.n[i] * .01)
				]
			};
		}
		const plan = planHorizontalTenon({
			receiver,
			member: planningStock,
			contact,
			direction,
			width: .06,
			height: .08,
			depth,
			minRest: .04
		});
		if (plan.issue) return {
			beamIndex: c.beamIndex,
			...plan
		};
		const distance = (p) => Math.abs(cross(c.a, c.b, p)) / c.length;
		const front = [...plan.tenon.outline].sort((a, b) => distance(a) - distance(b)).slice(0, 2);
		const strip = [
			front[0],
			front[0].map((v, i) => v + direction[i] * .001),
			front[1].map((v, i) => v + direction[i] * .001),
			front[1]
		];
		if (strip.reduce((s, a, i) => {
			const b = strip[(i + 1) % 4];
			return s + a[0] * b[1] - a[1] * b[0];
		}, 0) < 0) strip.reverse();
		let missing = [strip];
		for (const part of member.parts) missing = missing.flatMap((p) => subtractConvex(p, part));
		if (missing.reduce((s, p) => s + area(p), 0) > 1e-9) return { issue: "Zapfenwurzel ist nicht über ihre gesamte Breite mit dem tatsächlichen Randholz verbunden." };
		const { memberStock, ...joint } = plan;
		return {
			beamIndex: c.beamIndex,
			contact,
			contactLength: c.length,
			depth,
			...joint,
			memberStocks: member.parts.map((outline) => ({
				outline,
				bottom: stock.bottom,
				top: stock.top
			}))
		};
	});
}
function selectRimTenons(members, beams, { depth = .06, topEntry = false } = {}) {
	const options = [];
	const candidatesAt = (member, fraction) => {
		const candidates = rimTenonCandidates(member, beams, fraction, depth, { entryOnly: topEntry });
		return topEntry ? topEntryRimSelection({ candidates }, beams).candidates : candidates;
	};
	members.forEach((member, memberIndex) => candidatesAt(member, .5).forEach((initial, contactIndex) => {
		const alternatives = !initial.issue || topEntry ? [
			.5,
			.35,
			.65,
			.2,
			.8
		].map((contactFraction) => ({
			...candidatesAt(member, contactFraction)[contactIndex],
			contactFraction,
			memberIndex,
			contactIndex
		})).filter((c) => !c.issue) : [];
		options.push(alternatives.length ? alternatives : [{
			...initial,
			memberIndex,
			contactIndex
		}]);
	}));
	if (topEntry) {
		const groups = /* @__PURE__ */ new Map();
		for (const choices of options) {
			const c = choices[0], key = `${c.memberIndex}/${c.beamIndex ?? `contact-${c.contactIndex}`}`;
			groups.set(key, [...groups.get(key) || [], ...choices]);
		}
		options.splice(0, options.length, ...[...groups.values()].map((choices) => {
			const valid = choices.filter((c) => !c.issue);
			return valid.length ? valid : [choices[0]];
		}));
	}
	let attempts = 0;
	const solve = (selected) => {
		if (selected.length === options.length) return selected;
		if (++attempts > 5e3) return null;
		for (const c of options[selected.length]) {
			const next = [...selected, c];
			if (!rimMortiseConflicts(next).length) {
				const result = solve(next);
				if (result) return result;
			}
		}
		return null;
	};
	const solveConstrained = (selected) => {
		if (selected.size === options.length) return options.map((_, i) => selected.get(i));
		if (++attempts > 5e3) return null;
		let nextIndex = -1, available = null;
		for (let i = 0; i < options.length; i++) if (!selected.has(i)) {
			const choices = options[i].filter((c) => !rimMortiseConflicts([...selected.values(), c]).length);
			if (!choices.length) return null;
			if (!available || choices.length < available.length) {
				nextIndex = i;
				available = choices;
			}
		}
		for (const c of available) {
			const next = new Map(selected);
			next.set(nextIndex, c);
			const result = solveConstrained(next);
			if (result) return result;
		}
		return null;
	};
	const solution = topEntry ? solveConstrained(/* @__PURE__ */ new Map()) : solve([]), candidates = solution || options.map((o) => o[0]);
	return {
		candidates,
		conflicts: rimMortiseConflicts(candidates),
		solved: !!solution,
		attempts
	};
}

//#endregion
export { compileRimTrial, extendedRimCarriers, float32RimParts, mergeConvexRimParts, offsetConvexRimProfile, planRimCornerLaps, planRimCrossLaps, planRimDisassembly, planRimMachining, rimMortiseConflicts, rimTenonCandidates, selectRimTenons, topEntryRimSelection };