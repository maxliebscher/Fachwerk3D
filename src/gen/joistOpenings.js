import * as THREE from "three";

//#region ../src/gen/joistOpenings.js
function planJoistOpenings(zs, holes, beamW, xL, xR, supportZ = null) {
	const axes = [...new Set(zs)].sort((a, b) => a - b), issues = [];
	const openings = holes.filter(Boolean).map((h) => ({ ...h }));
	let changed = true;
	while (changed) {
		changed = false;
		outer: for (let i = 0; i < openings.length; i++) for (let j = i + 1; j < openings.length; j++) {
			const a = openings[i], b = openings[j];
			if (a.x0 - beamW * 2 < b.x1 && a.x1 + beamW * 2 > b.x0 && a.z0 - beamW * 2 < b.z1 && a.z1 + beamW * 2 > b.z0) {
				openings[i] = {
					x0: Math.min(a.x0, b.x0),
					x1: Math.max(a.x1, b.x1),
					z0: Math.min(a.z0, b.z0),
					z1: Math.max(a.z1, b.z1)
				};
				openings.splice(j, 1);
				changed = true;
				break outer;
			}
		}
	}
	if (supportZ) for (const h of openings) {
		if (!axes.some((z) => z + beamW / 2 <= h.z0)) {
			const z = h.z0 - beamW / 2;
			if (z >= supportZ[0] && z <= supportZ[1]) axes.push(z);
		}
		if (!axes.some((z) => z - beamW / 2 >= h.z1)) {
			const z = h.z1 + beamW / 2;
			if (z >= supportZ[0] && z <= supportZ[1]) axes.push(z);
		}
		axes.sort((a, b) => a - b);
	}
	const frames = openings.map((h) => {
		const zLo = axes.filter((z) => z + beamW / 2 <= h.z0).at(-1);
		const zHi = axes.find((z) => z - beamW / 2 >= h.z1);
		const supported = zLo !== void 0 && zHi !== void 0 && h.x0 - beamW > xL && h.x1 + beamW < xR;
		if (!supported) issues.push({
			kind: "opening-without-trimmer-support",
			opening: h
		});
		return {
			...h,
			zLo,
			zHi,
			supported
		};
	});
	const members = [];
	for (const z of axes) {
		let spans = [[xL, xR]];
		for (const h of frames) {
			if (z + beamW / 2 <= h.z0 || z - beamW / 2 >= h.z1) continue;
			const cut0 = h.supported ? h.x0 - beamW : h.x0, cut1 = h.supported ? h.x1 + beamW : h.x1;
			spans = spans.flatMap(([a, b]) => cut1 <= a || cut0 >= b ? [[a, b]] : [...cut0 > a ? [[a, Math.min(b, cut0)]] : [], ...cut1 < b ? [[Math.max(a, cut1), b]] : []]);
		}
		for (const [a, b] of spans) if (b - a > 1e-6) members.push({
			a: [a, z],
			b: [b, z],
			kind: "deckenbalken"
		});
	}
	for (const h of frames) if (h.supported) for (const x of [h.x0 - beamW / 2, h.x1 + beamW / 2]) members.push({
		a: [x, h.zLo + beamW / 2],
		b: [x, h.zHi - beamW / 2],
		kind: "wechsel",
		label: "Treppen-/Kaminwechsel"
	});
	return {
		members,
		openings,
		issues,
		axes
	};
}
const protectedCoreWorldY = new THREE.Vector3(0, 1, 0);

//#endregion
export { planJoistOpenings };