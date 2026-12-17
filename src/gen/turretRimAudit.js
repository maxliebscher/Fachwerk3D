import { verifiedMachinedStock } from "./verifiedMachining.js";
import { prepareFloorCoverage } from "./floorCoverage.js";
import { auditTenonSeat } from "./tenonAudit.js";
import { Mesh, Vector3 } from "three";

//#region ../src/gen/turretRimAudit.js
function auditRimBearingPaths(model, cornerPlan, { crossLapPlan = null } = {}) {
	const macro = !!model.sourceProfileAudit, wrap = (p) => {
		return (p.componentRows?.length ? p.componentRows : [{
			geometry: p.geometry,
			shell: null,
			bodyContract: null
		}]).map((row) => {
			const m = new Mesh(row.geometry);
			m.userData.machiningPlan = p.recipe;
			if (p.coordinateFrame?.originWorld) {
				m.matrixAutoUpdate = false;
				m.matrix.makeTranslation(...p.coordinateFrame.originWorld);
				m.matrixWorldNeedsUpdate = true;
			}
			m.updateMatrixWorld(true);
			return m;
		});
	}, rims = model.rims.map(wrap), carriers = model.carriers.map(wrap), findings = [], edges = [], componentRows = [];
	const valid = /* @__PURE__ */ new Set();
	for (const [prefix, owners] of [["rim", rims], ["carrier", carriers]]) owners.forEach((meshes, i) => {
		const id = `${prefix}-${i}`, owner = prefix === "rim" ? model.rims[i] : model.carriers[i], checks = meshes.map((mesh, componentIndex) => {
			if (macro) {
				const row = owner.componentRows?.[componentIndex];
				return {
					passed: !!row?.shell?.passed && !!row?.bodyContract?.passed,
					issue: !row?.shell?.passed ? "source-profile-component-shell-unverified" : !row?.bodyContract?.passed ? "source-profile-component-attributes-unverified" : null
				};
			}
			const verified = verifiedMachinedStock(mesh);
			return {
				passed: !verified.issue,
				issue: verified.issue ?? null
			};
		});
		componentRows.push({
			id,
			count: meshes.length,
			passed: checks.length > 0 && checks.every((row) => row.passed),
			checks
		});
		for (let componentIndex = 0; componentIndex < checks.length; componentIndex++) if (!checks[componentIndex].passed) findings.push({
			kind: "unverified-bearing-stock",
			id,
			componentIndex,
			issue: checks[componentIndex].issue
		});
		if (checks.length && checks.every((row) => row.passed)) valid.add(id);
	});
	const macroTenonSeat = (ownerIndex, beamIndex, tenonIndex) => {
		const tenon = model.rims[ownerIndex].recipe?.stocks?.[tenonIndex];
		if (!tenon) return { findings: [{ kind: "tenon-unsupported-recipe" }] };
		const memberMeshes = rims[ownerIndex], carrierMeshes = carriers[beamIndex], first = memberMeshes[0];
		const localY = first.matrixWorld.elements[5] > 0 ? tenon.bottom : tenon.top, points = (tenon.bearingOutline ?? tenon.outline).map((point) => new Vector3(point[0], localY, point[1]).applyMatrix4(first.matrixWorld)), y = points[0].y, outline = points.map((point) => [point.x, point.z]), options = { heightTolerance: 5e-4 }, footprint = { outline }, underside = prepareFloorCoverage(memberMeshes, y, {
			...options,
			normalDirection: -1
		})(footprint), bearing = prepareFloorCoverage(carrierMeshes, y, options)(footprint), findings = [];
		if (!underside.covered) findings.push({
			kind: "tenon-underside-missing",
			...underside
		});
		if (!bearing.covered) findings.push({
			kind: "tenon-seat-missing",
			...bearing
		});
		return {
			findings,
			underside,
			bearing,
			y,
			outline,
			limitations: "Actual source-profile underside and carrier top coverage only; no stress, shear or withdrawal capacity."
		};
	};
	for (const link of model.links) {
		const from = `rim-${link.memberIndex}`, to = `carrier-${link.beamIndex}`;
		if (!valid.has(from) || !valid.has(to)) continue;
		let check;
		if (macro) check = macroTenonSeat(link.memberIndex, link.beamIndex, link.tenonIndex);
		else {
			const member = rims[link.memberIndex][0];
			member.userData.machiningPlan = {
				...model.rims[link.memberIndex].recipe,
				tenonIndex: link.tenonIndex
			};
			check = auditTenonSeat(member, carriers[link.beamIndex][0]);
		}
		if (check.findings.length) findings.push({
			kind: "rim-bearing-seat-missing",
			from,
			to,
			details: check.findings
		});
		else edges.push({
			from,
			to,
			kind: "tenon-seat"
		});
	}
	for (const joint of crossLapPlan?.rows ?? []) {
		const from = `rim-${joint.memberIndex}`, to = `carrier-${joint.beamIndex}`;
		if (!valid.has(from) || !valid.has(to)) continue;
		const options = { heightTolerance: 5e-4 }, footprint = { outline: joint.outline }, source = prepareFloorCoverage(rims[joint.memberIndex], joint.seatY, {
			...options,
			normalDirection: -1
		})(footprint), receiver = prepareFloorCoverage(carriers[joint.beamIndex], joint.seatY, options)(footprint);
		if (!source.covered || !receiver.covered) findings.push({
			kind: "rim-cross-lap-bearing-seat-missing",
			from,
			to,
			details: {
				source,
				receiver,
				seatY: joint.seatY,
				outline: joint.outline
			}
		});
		else edges.push({
			from,
			to,
			kind: "carrier-cross-lap",
			seatY: joint.seatY,
			outline: joint.outline
		});
	}
	for (const joint of cornerPlan.joints) {
		const from = `rim-${joint.upper}`, to = `rim-${joint.lower}`;
		if (!valid.has(from) || !valid.has(to)) continue;
		const options = { heightTolerance: 5e-4 }, footprint = { outline: joint.outline };
		const upper = prepareFloorCoverage(rims[joint.upper], joint.bottom, {
			...options,
			normalDirection: -1
		})(footprint);
		const lower = prepareFloorCoverage(rims[joint.lower], joint.bottom, options)(footprint);
		if (!upper.covered || !lower.covered) findings.push({
			kind: "corner-bearing-seat-missing",
			from,
			to,
			upper,
			lower
		});
		else edges.push({
			from,
			to,
			kind: "corner-lap"
		});
	}
	const paths = new Map(carriers.map((_, i) => [`carrier-${i}`, [`carrier-${i}`]]).filter(([id]) => valid.has(id)));
	let changed = true;
	while (changed) {
		changed = false;
		for (const { from, to } of edges) if (!paths.has(from) && paths.has(to)) {
			paths.set(from, [from, ...paths.get(to)]);
			changed = true;
		}
	}
	const unsupported = rims.map((_, i) => i).filter((i) => !paths.has(`rim-${i}`));
	return {
		edges,
		paths: Object.fromEntries(paths),
		unsupported,
		findings,
		componentRows,
		limitations: "Verified opposed bearing surfaces and directed reachability to carrier roots only. No bending, torsion, uplift, joint strength or adequate number/spacing of bearings certified."
	};
}
function auditConstructedTurretRim(group, plans) {
	const owners = /* @__PURE__ */ new Map(), found = [], contacts = [];
	group.updateMatrixWorld(true);
	group.traverse((node) => {
		if (!plans && node.userData.turretRimConstruction) found.push(node.userData.turretRimConstruction);
		if (!node.isMesh || !node.userData.turretRimOwnerId) return;
		const id = node.userData.turretRimOwnerId;
		if (!owners.has(id)) owners.set(id, []);
		owners.get(id).push(node);
	});
	const selected = plans ?? found, findings = [];
	for (const plan of selected) {
		for (const { id, count } of plan.owners) {
			const parts = owners.get(id) ?? [], indices = new Set(parts.map((mesh) => mesh.userData.turretRimPartIndex));
			if (parts.length !== count || indices.size !== count || [...indices].some((i) => !Number.isInteger(i) || i < 0 || i >= count)) findings.push({
				kind: "turret-rim-owner-incomplete",
				id,
				expected: count,
				actual: parts.length
			});
		}
		for (const seat of plan.seats) {
			const { upper, lower, y, outline } = seat, options = { heightTolerance: 5e-4 };
			const down = prepareFloorCoverage(owners.get(upper) ?? [], y, {
				...options,
				normalDirection: -1
			})({ outline });
			const up = prepareFloorCoverage(owners.get(lower) ?? [], y, options)({ outline });
			if (!down.covered || !up.covered) findings.push({
				kind: "turret-rim-bearing-seat-missing",
				upper,
				lower,
				upperGap: down.uncoveredArea,
				lowerGap: up.uncoveredArea
			});
			else contacts.push(seat);
		}
	}
	return {
		plans: selected,
		contacts,
		findings,
		passed: findings.length === 0
	};
}

//#endregion
export { auditConstructedTurretRim, auditRimBearingPaths };