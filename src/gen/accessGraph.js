//#region ../src/gen/accessGraph.js
function auditAccessGraph({ requiredLevels, flights, rooms, stairs, landings, entrance, requiredTargets = [] }) {
	const usableRooms = new Set(rooms.filter((r) => r.connected && !r.missingConnection && !r.unreachableRegions?.some((p) => p.area >= .5)).map((r) => r.floorIdx));
	const links = [], rejectedFlights = [];
	for (const flight of flights.filter(Boolean)) {
		const from = flight.floorIdx, to = from === -2 ? 0 : from + 1;
		const lower = rooms.find((r) => r.floorIdx === from), upper = rooms.find((r) => r.floorIdx === to);
		const hasAnchor = (r, end) => r?.paths?.some((p) => {
			const checked = landings?.checkedAnchors?.find((a) => a.id === `${from}-${end}`), last = p.points?.at(-1);
			return p.id === `${from}-${end}` && !!checked && !!last && Math.hypot(last.x - checked.x, last.z - checked.z) < 1e-6 && Math.abs(r.floorY - checked.floorY) < 1e-6;
		});
		const measured = Number.isInteger(flight.count) && flight.count > 0 && stairs?.flightCounts?.[from] === flight.count && Array.isArray(stairs.findings) && Array.isArray(landings?.findings) && landings.checkedLandings?.includes(`${from}-lower`) && landings.checkedLandings.includes(`${from}-upper`) && (!flight.runs || landings.checkedLandings.includes(`${from}-middle`));
		const obstructed = stairs?.findings?.some((f) => f.floorIdx === from) || landings?.findings?.some((f) => f.floorIdx === from);
		if (flight.hole && !flight.issue && measured && !obstructed && hasAnchor(lower, "lower") && hasAnchor(upper, "upper")) links.push([from, to]);
		else rejectedFlights.push(from);
	}
	const entryRoom = rooms.find((r) => r.floorIdx === 0);
	const entryClear = !!entrance && entrance.portalCount > 0 && entrance.findings.length === 0 && entryRoom?.paths?.some((p) => {
		const end = p.points?.at(-1), measured = entrance.insideAnchors?.find((a) => a.id === p.id);
		return !!end && !!measured && Math.hypot(end.x - measured.x, end.z - measured.z) < 1e-6;
	});
	const reachable = new Set(entryClear && usableRooms.has(0) ? [0] : []), queue = [...reachable];
	for (let i = 0; i < queue.length; i++) for (const [a, b] of links) {
		const next = a === queue[i] ? b : b === queue[i] ? a : null;
		if (next !== null && !reachable.has(next) && usableRooms.has(next)) {
			reachable.add(next);
			queue.push(next);
		}
	}
	const missingLevels = requiredLevels.filter((i) => !reachable.has(i));
	const targetRows = Array.isArray(requiredTargets) ? requiredTargets : [], seenTargetIds = /* @__PURE__ */ new Set(), targetAudits = targetRows.map((target, index) => {
		const id = typeof target?.id === "string" && target.id ? target.id : `invalid-access-target-${index}`, sourceFloorIdx = target?.fromFloorIdx, sourceFloorY = target?.fromFloorY, sourceAnchor = target?.sourceAnchor, room = rooms.find((r) => r.floorIdx === sourceFloorIdx), path = room?.paths?.find((p) => p.id === target?.fromAnchorId), last = path?.points?.at(-1), sourceAnchorBound = !!room?.connected && !room.missingConnection && path?.points?.length > 0 && !!last && typeof target.fromAnchorId === "string" && typeof sourceAnchor?.id === "string" && sourceAnchor.id === target.fromAnchorId && Number.isFinite(sourceAnchor.x) && Number.isFinite(sourceAnchor.z) && Number.isFinite(sourceAnchor.floorY) && Number.isFinite(room.floorY) && Number.isFinite(sourceFloorY) && Math.hypot(last.x - sourceAnchor.x, last.z - sourceAnchor.z) < 1e-6 && Math.abs(room.floorY - sourceAnchor.floorY) < 1e-6 && Math.abs(room.floorY - sourceFloorY) < 1e-6, port = target?.port, portBound = Number.isFinite(target?.upperY) && Number.isFinite(port?.x) && Number.isFinite(port?.z) && Number.isFinite(port?.floorY) && port.floorY === target.upperY && target.upperY > sourceFloorY, duplicate = seenTargetIds.has(id);
		seenTargetIds.add(id);
		const targetReachable = target?.passed === true && sourceAnchorBound && portBound && !duplicate && reachable.has(sourceFloorIdx);
		return {
			id,
			sourceFloorIdx,
			upperY: target?.upperY ?? null,
			reachable: targetReachable,
			sourceAnchorBound,
			portBound,
			duplicate,
			reason: targetReachable ? null : target?.reason ?? (!sourceAnchorBound ? "upper-target-source-anchor-unbound" : !portBound ? "upper-target-port-unbound" : duplicate ? "duplicate-upper-target-id" : !reachable.has(sourceFloorIdx) ? "upper-target-source-level-unreachable" : "upper-target-local-audit-failed")
		};
	});
	const requiredTargetIds = targetAudits.map((row) => row.id), reachableTargets = targetAudits.filter((row) => row.reachable).map((row) => row.id), missingTargets = targetAudits.filter((row) => !row.reachable).map((row) => row.id);
	return {
		reachableLevels: [...reachable].sort((a, b) => a - b),
		missingLevels,
		rejectedFlights,
		links,
		entryClear,
		requiredTargets: requiredTargetIds,
		reachableTargets,
		missingTargets,
		targetAudits,
		connectedUnderChecks: requiredLevels.length > 0 && entryClear && missingLevels.length === 0 && missingTargets.length === 0,
		routeVerified: false
	};
}

//#endregion
export { auditAccessGraph };