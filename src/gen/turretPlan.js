import { subtractConvex } from "./perimeterFill.js";

//#region ../src/gen/turretPlan.js
function sharedRimEdge(a, b) {
	for (let i = 0; i < a.length; i++) for (let j = 0; j < b.length; j++) {
		const p = a[i], q = a[(i + 1) % a.length], u = b[j], v = b[(j + 1) % b.length];
		const dx = q[0] - p[0], dz = q[1] - p[1], length = Math.hypot(dx, dz);
		if (length < 1e-8) continue;
		const distance = (r) => Math.abs(dx * (r[1] - p[1]) - dz * (r[0] - p[0])) / length;
		if (distance(u) > 1e-8 || distance(v) > 1e-8) continue;
		const project = (r) => ((r[0] - p[0]) * dx + (r[1] - p[1]) * dz) / length;
		const lo = Math.max(0, Math.min(project(u), project(v))), hi = Math.min(length, Math.max(project(u), project(v)));
		if (hi - lo > 1e-6) return {
			a: [p[0] + lo * dx / length, p[1] + lo * dz / length],
			b: [p[0] + hi * dx / length, p[1] + hi * dz / length],
			length: hi - lo
		};
	}
	return null;
}
function rimConnectedMembers(pieces, beams = []) {
	const pending = new Set(pieces), members = [];
	while (pending.size) {
		const first = pending.values().next().value, parts = [first];
		pending.delete(first);
		for (let i = 0; i < parts.length; i++) for (const p of [...pending]) if (p.facet === first.facet && sharedRimEdge(parts[i].outline, p.outline)) {
			parts.push(p);
			pending.delete(p);
		}
		const contacts = [];
		for (const p of parts) for (let i = 0; i < beams.length; i++) {
			const edge = sharedRimEdge(p.outline, beams[i].outline);
			if (edge) contacts.push({
				beamIndex: i,
				...edge
			});
		}
		members.push({
			facet: first.facet,
			floorBottom: first.floorBottom,
			floorTop: first.floorTop,
			parts: parts.map((p) => p.outline),
			contacts
		});
	}
	return members;
}
function planTurretRim({ center, radius, width, houseWidth, houseDepth, beams, sourceBlankMode = false }) {
	if (beams.length !== 3 || beams.some((b) => !b.outline)) return { issue: "Turm-Randrahmen: drei geplante Kragträger erforderlich." };
	const bottom = beams[0].floorBottom, top = beams[0].floorTop;
	if (beams.some((b) => Math.abs(b.floorBottom - bottom) > 1e-6 || Math.abs(b.floorTop - top) > 1e-6)) return { issue: "Turm-Randrahmen: Trägerhöhen stimmen nicht überein." };
	const vertex = (i, r) => {
		const a = Math.PI / 8 + i * Math.PI / 4;
		return [center[0] + r * Math.cos(a), center[1] + r * Math.sin(a)];
	};
	const delta = width / (2 * Math.cos(Math.PI / 8)), outer = radius + delta, inner = radius - delta;
	if (inner <= 0) return { issue: "Turm-Randrahmen: ungültiger Querschnitt." };
	const house = [
		[-houseWidth / 2, -houseDepth / 2],
		[houseWidth / 2, -houseDepth / 2],
		[houseWidth / 2, houseDepth / 2],
		[-houseWidth / 2, houseDepth / 2]
	];
	const pieces = [];
	if (sourceBlankMode) {
		const members = [], facetRegions = [], locatorPieces = [];
		const profileArea = (outline) => Math.abs(outline.reduce((sum, point, index) => {
			const next = outline[(index + 1) % outline.length];
			return sum + point[0] * next[1] - point[1] * next[0];
		}, 0)) / 2;
		for (let i = 0; i < 8; i++) {
			const blankOutline = [
				vertex(i, outer),
				vertex(i + 1, outer),
				vertex(i + 1, inner),
				vertex(i, inner)
			], sourceParts = subtractConvex(blankOutline, house), legacyCutParts = beams.reduce((parts, beam) => parts.flatMap((part) => subtractConvex(part, beam.outline)), subtractConvex(blankOutline, house)).map((outline) => ({
				outline,
				floorBottom: bottom,
				floorTop: top,
				facet: i
			}));
			locatorPieces.push(...legacyCutParts);
			const contactByKey = /* @__PURE__ */ new Map();
			for (const part of legacyCutParts) for (let beamIndex = 0; beamIndex < beams.length; beamIndex++) {
				const edge = sharedRimEdge(part.outline, beams[beamIndex].outline);
				if (!edge) continue;
				const ends = [edge.a, edge.b].sort((a, b) => a[0] - b[0] || a[1] - b[1]), key = String(beamIndex) + ":" + ends[0][0] + "," + ends[0][1] + "|" + ends[1][0] + "," + ends[1][1];
				if (!contactByKey.has(key)) contactByKey.set(key, {
					beamIndex,
					...edge,
					locatorOnly: true
				});
			}
			const sourceAreaM2 = sourceParts.reduce((sum, outline) => sum + profileArea(outline), 0), locatorAreaM2 = legacyCutParts.reduce((sum, part) => sum + profileArea(part.outline), 0), region = {
				facet: i,
				facetId: "rim-facet-" + i,
				sourceOutline: blankOutline.map((point) => point.slice()),
				sourceParts: sourceParts.map((outline) => outline.map((point) => point.slice())),
				sourceAreaM2,
				sourceStockCount: sourceParts.length,
				legacyLocatorAreaM2: locatorAreaM2,
				carrierCutDeferredAreaM2: Math.max(0, sourceAreaM2 - locatorAreaM2),
				carrierCutDeferredVolumeM3: Math.max(0, sourceAreaM2 - locatorAreaM2) * (top - bottom),
				empty: sourceParts.length === 0,
				contactLocators: [...contactByKey.values()]
			};
			facetRegions.push(region);
			if (sourceParts.length) members.push({
				facet: i,
				facetId: region.facetId,
				floorBottom: bottom,
				floorTop: top,
				parts: region.sourceParts.map((outline) => outline.map((point) => point.slice())),
				contacts: region.contactLocators,
				sourceBlankMode: "whole-facet-minus-house-v1",
				sourceBlankOutline: region.sourceOutline.map((point) => point.slice()),
				sourceBlankCenter: region.sourceOutline.reduce((sum, point) => [sum[0] + point[0] / 4, sum[1] + point[1] / 4], [0, 0]),
				sourceAreaM2
			});
			pieces.push(...sourceParts.map((outline) => ({
				outline: outline.map((point) => point.slice()),
				floorBottom: bottom,
				floorTop: top,
				facet: i,
				facetId: region.facetId,
				sourceBlankMode: "whole-facet-minus-house-v1"
			})));
		}
		return {
			pieces,
			members,
			facetRegions,
			locatorPieces,
			bottom,
			top,
			width,
			sourceBlankMode: true,
			sourceEvolution: {
				schema: "macro-whole-facet-rim-source-blank-v1",
				sourceAuthority: "Each nonempty octagon facet quad after only the measured main-house opening subtraction.",
				carrierOutlinesAreLocatorOnly: true,
				carrierMortisesAndCornerLapsAreLaterFiniteMachining: true,
				positiveSourceMaterialCountedOncePerFacet: true,
				emptyFacetPolicy: "Empty house-clipped facet regions are recorded without dummy stock or geometry.",
				historicalExactPartitionParity: "not-claimed"
			},
			limitations: "Macro source blank: complete house-cleared facet material is the source; carrier/corner contact fragments are locators only, with finite joinery applied later."
		};
	}
	for (let i = 0; i < 8; i++) {
		let parts = [[
			vertex(i, outer),
			vertex(i + 1, outer),
			vertex(i + 1, inner),
			vertex(i, inner)
		]];
		for (const cut of [house, ...beams.map((b) => b.outline)]) parts = parts.flatMap((p) => subtractConvex(p, cut));
		pieces.push(...parts.map((outline) => ({
			outline,
			floorBottom: bottom,
			floorTop: top,
			facet: i
		})));
	}
	return {
		pieces,
		members: rimConnectedMembers(pieces, beams),
		bottom,
		top,
		width,
		limitations: "Connected rim material members with carrier contact segments; joints, remaining ligament sizes and load capacity require separate verification."
	};
}
function planTurretShaftRing({ center, radius, width, bottom, top, houseWidth = null, houseDepth = null, wallFitClearanceM = 0 }) {
	if (!Array.isArray(center) || center.length !== 2 || !center.every(Number.isFinite) || !Number.isFinite(radius) || radius <= 0 || !Number.isFinite(width) || width <= 0 || !Number.isFinite(bottom) || !Number.isFinite(top) || top <= bottom || !Number.isFinite(wallFitClearanceM) || wallFitClearanceM < 0 || wallFitClearanceM > .001 || houseWidth === null !== (houseDepth === null) || houseWidth !== null && (!Number.isFinite(houseWidth) || houseWidth <= 0 || !Number.isFinite(houseDepth) || houseDepth <= 0)) return { issue: "Turmring: ungültiger Querschnitt, Höhenbezug oder gemeinsamer Wand-Fitsitz." };
	const delta = width / (2 * Math.cos(Math.PI / 8)), outer = radius + delta, inner = radius - delta;
	if (inner <= 0) return { issue: "Turmring: ungültiger innerer Radius." };
	const vertex = (i, r) => {
		const a = Math.PI / 8 + i * Math.PI / 4;
		return [center[0] + r * Math.cos(a), center[1] + r * Math.sin(a)];
	};
	const house = houseWidth === null ? null : [
		[-houseWidth / 2 - wallFitClearanceM, -houseDepth / 2 - wallFitClearanceM],
		[houseWidth / 2 + wallFitClearanceM, -houseDepth / 2 - wallFitClearanceM],
		[houseWidth / 2 + wallFitClearanceM, houseDepth / 2 + wallFitClearanceM],
		[-houseWidth / 2 - wallFitClearanceM, houseDepth / 2 + wallFitClearanceM]
	];
	const members = Array.from({ length: 8 }, (_, facet) => {
		let parts = [[
			vertex(facet, outer),
			vertex(facet + 1, outer),
			vertex(facet + 1, inner),
			vertex(facet, inner)
		]];
		if (house) parts = parts.flatMap((part) => subtractConvex(part, house));
		return {
			facet,
			floorBottom: bottom,
			floorTop: top,
			parts: parts.filter((part) => part.length >= 3)
		};
	}).filter((member) => member.parts.length);
	return {
		schema: "source-derived-mitered-turret-shaft-ring-v1",
		center: center.slice(),
		radius,
		width,
		bottom,
		top,
		wallFitClearanceM,
		houseRect: house,
		members,
		limits: "Mitered profile and geometric stock support only; no strength or fastening approval."
	};
}
function exposedFacetIntervals(a, b, { w, d, margin = 0 }) {
	let enter = 0, leave = 1;
	for (const [axis, half] of [[0, w / 2 + margin], [1, d / 2 + margin]]) {
		const delta = b[axis] - a[axis];
		if (Math.abs(delta) < 1e-12) {
			if (Math.abs(a[axis]) >= half - 1e-10) return [[0, 1]];
			continue;
		}
		const t0 = (-half - a[axis]) / delta, t1 = (half - a[axis]) / delta;
		enter = Math.max(enter, Math.min(t0, t1));
		leave = Math.min(leave, Math.max(t0, t1));
	}
	if (leave <= enter + 1e-10) return [[0, 1]];
	const out = [];
	if (enter > 1e-10) out.push([0, enter]);
	if (leave < 1 - 1e-10) out.push([leave, 1]);
	return out;
}
function planTurretOuterJoist({ placement, lower, primary, width }) {
	const { sx, xC, zC, R } = placement, z = lower.d / 2, n = [sx / Math.SQRT2, -1 / Math.SQRT2];
	const c = Math.max(...primary.outline.map((p) => n[0] * p[0] + n[1] * p[1]));
	const innerX = (zz) => (c - n[1] * zz) / n[0];
	const clip = (poly, distance) => {
		const out = [];
		for (let i = 0; i < poly.length; i++) {
			const a = poly[i], b = poly[(i + 1) % poly.length], da = distance(a), db = distance(b);
			if (da >= 0) out.push(a);
			if (da >= 0 !== db >= 0) {
				const f = da / (da - db);
				out.push([a[0] + f * (b[0] - a[0]), a[1] + f * (b[1] - a[1])]);
			}
		}
		return out;
	};
	const radius = R + .014, polygon = Array.from({ length: 8 }, (_, i) => {
		const a = Math.PI / 8 + i * Math.PI / 4;
		return [xC + Math.cos(a) * radius, zC + Math.sin(a) * radius];
	});
	let outline = clip(clip(polygon, (p) => p[1] - z + width / 2), (p) => z + width / 2 - p[1]);
	outline = clip(outline, (p) => n[0] * p[0] + n[1] * p[1] - c);
	const xs = [];
	for (let i = 0; i < 8; i++) {
		const a = polygon[i], b = polygon[(i + 1) % 8];
		if (Math.abs(b[1] - a[1]) < 1e-9) continue;
		const f = (z - a[1]) / (b[1] - a[1]);
		if (f >= 0 && f <= 1) xs.push(a[0] + f * (b[0] - a[0]));
	}
	const outerX = sx < 0 ? Math.min(...xs) : Math.max(...xs);
	if (outline.length < 3 || !Number.isFinite(outerX) || sx * (outerX - innerX(z)) < .55) return { issue: "Äußerer Turmbalken: kein ausreichendes Querfeld zwischen Grat und Rand vorhanden." };
	const bottom = primary.floorBottom, top = primary.floorTop;
	return {
		outline,
		floorBottom: bottom,
		floorTop: top,
		a: [
			innerX(z),
			(bottom + top) / 2,
			z
		],
		b: [
			outerX,
			(bottom + top) / 2,
			z
		],
		receiverId: primary.id,
		receiverFace: [[
			innerX(z - width / 2),
			bottom,
			z - width / 2
		], [
			innerX(z + width / 2),
			top,
			z + width / 2
		]],
		receiverNormal: [
			n[0],
			0,
			n[1]
		],
		limitations: "Transverse member with oblique receiver and octagonal end; outer rim load transfer and member sizing unverified."
	};
}
function planTurretSideJoist({ end, sx, width, bottom, top, receivers }) {
	const selected = receivers.map((r) => {
		const x = sx < 0 ? r.x0 : r.x1, dx = end[0] - x;
		let z = end[1] + sx * (x - end[0]), half = Infinity;
		for (let i = 0; i < 12; i++) {
			half = width / 2 * Math.hypot(dx, end[1] - z) / Math.abs(dx);
			z = Math.max(r.z0 + half, Math.min(r.z1 - half, z));
		}
		half = width / 2 * Math.hypot(dx, end[1] - z) / Math.abs(dx);
		return {
			r,
			x,
			z,
			half,
			distance: sx * dx
		};
	}).filter((c) => c.distance > .3 && Math.abs(c.r.y0 - bottom) < 1e-5 && Math.abs(c.r.y1 - top) < 1e-5 && c.r.z0 <= c.z - c.half + 1e-8 && c.r.z1 >= c.z + c.half - 1e-8).sort((a, b) => a.distance - b.distance)[0];
	if (!selected) return { issue: "Seitlicher Turmbalken: kein Stichbalken für die vollständige Anschlussfläche vorhanden." };
	const { r, x, z, half } = selected, length = Math.hypot(end[0] - x, end[1] - z), ux = (end[0] - x) / length, nx = -((end[1] - z) / length) * width / 2, nz = ux * width / 2;
	let outline = [
		[x, z - half],
		[x, z + half],
		[end[0] + sx * nx, end[1] + sx * nz],
		[end[0] - sx * nx, end[1] - sx * nz]
	];
	if (outline.reduce((s, a, i) => {
		const b = outline[(i + 1) % outline.length];
		return s + a[0] * b[1] - a[1] * b[0];
	}, 0) < 0) outline.reverse();
	return {
		outline,
		floorBottom: bottom,
		floorTop: top,
		a: [
			x,
			(bottom + top) / 2,
			z
		],
		b: [
			end[0],
			(bottom + top) / 2,
			end[1]
		],
		receiverId: r.id,
		receiverFace: [[
			x,
			bottom,
			z - half
		], [
			x,
			top,
			z + half
		]],
		receiverNormal: [
			sx,
			0,
			0
		],
		limitations: "Full side-face geometry contact; receiving member strength and joint machining unverified."
	};
}
function planTurretGrat({ placement, lower, upper, receivers, width }) {
	const { sx, xC, zC, R } = placement, bottom = lower.y0 + lower.h, top = upper.y0;
	if (top - bottom < .16 || top - bottom > .55) return { issue: "Turm-Gratbalken: ungeeignete gemeinsame Balkenzone." };
	const ux = sx / Math.SQRT2, uz = 1 / Math.SQRT2;
	const cornerX = sx * lower.w / 2, cornerZ = lower.d / 2;
	const atZ = (z) => cornerX + sx * (z - cornerZ), end = [xC + ux * R * .9, zC + uz * R * .9];
	const endX = atZ(end[1]);
	if (Math.abs(endX - end[0]) > .002) return { issue: "Turm-Gratbalken: Turmmitte und untere Hausecke liegen nicht in derselben Gratlinie." };
	const half = width / (2 * uz);
	const receiver = receivers.filter((r) => Math.abs(r.y0 - bottom) < 1e-5 && Math.abs(r.y1 - top) < 1e-5 && r.z1 < cornerZ - .05 && r.x0 <= atZ(r.z1) - half && r.x1 >= atZ(r.z1) + half).sort((a, b) => b.z1 - a.z1)[0];
	if (!receiver) return { issue: "Turm-Gratbalken: kein Querbalken für den vollständigen schrägen Anschluss vorhanden." };
	if (receivers.some((r) => r !== receiver && r.z0 > receiver.z1 + 1e-6 && r.z0 < cornerZ + .02 && r.x1 > Math.min(atZ(r.z0), atZ(r.z1)) - half && r.x0 < Math.max(atZ(r.z0), atZ(r.z1)) + half)) return { issue: "Turm-Gratbalken: weiterer Querbalken blockiert den geplanten Anschluss." };
	const z = receiver.z1, a = [atZ(z), z], nx = -uz * width / 2, nz = ux * width / 2;
	return {
		outline: [
			[a[0] - half, z],
			[a[0] + half, z],
			[end[0] - nx, end[1] - nz],
			[end[0] + nx, end[1] + nz]
		],
		floorBottom: bottom,
		floorTop: top,
		a: [
			a[0],
			(bottom + top) / 2,
			a[1]
		],
		b: [
			end[0],
			(bottom + top) / 2,
			end[1]
		],
		receiverId: receiver.id,
		receiverFace: [[
			a[0] - half,
			bottom,
			z
		], [
			a[0] + half,
			top,
			z
		]],
		limitations: "Full-section receiver contact and shared vertical datum; joint machining and structural capacity unverified."
	};
}
function planTurretBrace({ posts, beam, cornerX, cornerZ, timber }) {
	if (!beam) return { issue: "Turm-Bug: tragender Gratkragbalken fehlt." };
	const dx = beam.b[0] - beam.a[0], dz = beam.b[2] - beam.a[2], length = Math.hypot(dx, dz);
	if (length < .5) return { issue: "Turm-Bug: Gratkragbalken zu kurz." };
	const ux = dx / length, uz = dz / length;
	const support = posts.filter((p) => p.x0 <= cornerX + .02 && p.x1 >= cornerX - .02 && p.z0 <= cornerZ + .02 && p.z1 >= cornerZ - .02).sort((a, b) => b.y1 - a.y1)[0];
	if (!support) return { issue: "Turm-Bug: tatsächlicher Eckständer im Geschoss darunter fehlt." };
	const footX = (support.x0 + support.x1) / 2, footZ = (support.z0 + support.z1) / 2;
	const along = (footX - beam.a[0]) * ux + (footZ - beam.a[2]) * uz;
	if (Math.abs((footX - beam.a[0]) * uz - (footZ - beam.a[2]) * ux) > timber * .6) return { issue: "Turm-Bug: Eckständer liegt nicht unter der Gratbalkenachse." };
	const run = Math.min(1.05, length - along - .2), headY = beam.bottom + .015;
	const footY = headY - Math.max(.75, run);
	if (run < .55 || footY < support.y0 + .15 || footY > support.y1 - .15) return { issue: "Turm-Bug: kein freier Anschlussbereich am unteren Eckständer." };
	const bearingFaceWidth = dz === 0 ? support.z1 - support.z0 : dx === 0 ? support.x1 - support.x0 : Infinity;
	const width = Math.min(Math.max(timber, .12), bearingFaceWidth);
	if (width < .04) return { issue: "Turm-Bug: die Ständerfläche lässt keine 40 mm Holzbreite zu." };
	return {
		supportId: support.id,
		beamId: beam.id,
		foot: [
			footX,
			footY,
			footZ
		],
		head: [
			beam.a[0] + ux * (along + run),
			headY,
			beam.a[2] + uz * (along + run)
		],
		width,
		height: Math.max(timber * 1.3, .16),
		limitations: "Geometric brace endpoint contacts; housing, fasteners and load capacity unverified."
	};
}
function planTurretPassage({ placement, wallWidth, wallZ, bayX0, bayX1, timber, walkingOffset, storyH }) {
	const { xC, zC, R, sx } = placement, t = timber, radius = R - (placement.sectionContract?.wallDepthM ?? Math.max(.12, t * .7)) / Math.cos(Math.PI / 8);
	const poly = Array.from({ length: 8 }, (_, i) => {
		const a = Math.PI / 8 + i * Math.PI / 4;
		return [xC + Math.cos(a) * radius, zC + Math.sin(a) * radius];
	});
	const spans = [wallZ - t * .6, wallZ + t * .6].map((z) => {
		const xs = [];
		for (let i = 0; i < 8; i++) {
			const a = poly[i], b = poly[(i + 1) % 8];
			if (Math.abs(b[1] - a[1]) < 1e-9) continue;
			const u = (z - a[1]) / (b[1] - a[1]);
			if (u >= 0 && u <= 1) xs.push(a[0] + u * (b[0] - a[0]));
		}
		return xs.length >= 2 ? [Math.min(...xs), Math.max(...xs)] : null;
	});
	if (spans.some((s) => !s)) return { issue: "Turm überschneidet die Fassadendicke nicht durchgehend." };
	const innerX0 = Math.max(...spans.map((s) => s[0])), innerX1 = Math.min(...spans.map((s) => s[1]));
	const cornerHalf = t * .575, jambWidth = t * .7;
	const x0 = sx < 0 ? bayX0 + cornerHalf + .01 : Math.max(bayX0 + t / 2 + jambWidth + .01, innerX0 + jambWidth + .015);
	const x1 = sx > 0 ? bayX1 - cornerHalf - .01 : Math.min(bayX1 - t / 2 - jambWidth - .01, innerX1 - jambWidth - .015);
	const height = Math.min(2, storyH - t - walkingOffset);
	if (x1 - x0 < .6 - 1e-8 || height < 1.9) return { issue: `Turmdurchgang zu eng (${Math.max(0, x1 - x0).toFixed(2)} m × ${height.toFixed(2)} m).` };
	return {
		kind: "turret",
		side: sx < 0 ? "left" : "right",
		clearX0: x0 + wallWidth / 2,
		clearX1: x1 + wallWidth / 2,
		worldX0: x0,
		worldX1: x1,
		wallZ,
		y0: walkingOffset,
		height,
		jambWidth,
		corner: sx < 0 ? bayX0 + wallWidth / 2 : bayX1 + wallWidth / 2,
		jambCenter: (sx < 0 ? x1 + jambWidth / 2 : x0 - jambWidth / 2) + wallWidth / 2,
		innerPolygon: poly
	};
}
function planTurretFloors(placement, floorMeta) {
	const { xC, zC, R, sStart, sEnd } = placement, supportEdgeShift = placement.sectionContract?.floorEdgeInsetDeltaM ?? 0;
	if (![
		xC,
		zC,
		R,
		sStart,
		sEnd
	].every(Number.isFinite) || R <= .03 || !Number.isInteger(sStart) || !Number.isInteger(sEnd) || sStart < 0 || sEnd >= floorMeta.length || sEnd < sStart) throw new Error("Invalid turret floor run");
	const radius = R - .03 - supportEdgeShift;
	if (radius <= .03) throw new Error("Turret floor inset leaves no positive platform footprint");
	return Array.from({ length: sEnd - sStart + 1 }, (_, i) => {
		const floorIdx = sStart + i, fm = floorMeta[floorIdx];
		if (!Number.isFinite(fm.y0) || !Number.isFinite(fm.floorY) || fm.floorY <= fm.y0) throw new Error("Invalid turret walking datum");
		const outline = Array.from({ length: 8 }, (_, j) => {
			const a = Math.PI / 8 + j * Math.PI / 4;
			return [Math.fround(xC + Math.cos(a) * radius), Math.fround(zC + Math.sin(a) * radius)];
		});
		return {
			key: `turret-floor:${floorIdx}:${xC}:${zC}`,
			floorIdx,
			floorBottom: fm.y0,
			floorTop: fm.floorY,
			outline,
			center: [xC, zC],
			limitations: "Shared floor height and polygon; main-floor overlap, passage and structural support not yet certified."
		};
	});
}
function planTurretFrontJoists(placement, lower, upper, timber) {
	const bottom = lower.y0 + lower.h, top = upper.y0, width = Math.max(.16, timber), r = placement.R + .014;
	if (top - bottom < .16 || top - bottom > .55) return {
		issue: "Turmdecken-Balkenzone außerhalb des unterstützten Modellbereichs.",
		members: []
	};
	const polygon = Array.from({ length: 8 }, (_, i) => {
		const a = Math.PI / 8 + i * Math.PI / 4;
		return [placement.xC + Math.cos(a) * r, placement.zC + Math.sin(a) * r];
	});
	const first = Math.max(lower.d, upper.d) / 2 + timber + width / 2, last = Math.max(...polygon.map((p) => p[1])) - width;
	if (last <= first) return {
		issue: "Kein vorderes Turmdeckenfeld vor der Hauptfassade.",
		members: []
	};
	const count = Math.ceil((last - first) / .6) + 1, members = [];
	const clip = (p, z, above) => {
		const out = [];
		for (let i = 0; i < p.length; i++) {
			const a = p[i], b = p[(i + 1) % p.length], da = (a[1] - z) * (above ? 1 : -1), db = (b[1] - z) * (above ? 1 : -1);
			if (da >= 0) out.push(a);
			if (da >= 0 !== db >= 0) {
				const f = da / (da - db);
				out.push([a[0] + f * (b[0] - a[0]), z]);
			}
		}
		return out;
	};
	for (let i = 0; i < count; i++) {
		const z = first + (last - first) * i / (count - 1), outline = clip(clip(polygon, z - width / 2, true), z + width / 2, false), xs = [];
		for (let j = 0; j < 8; j++) {
			const a = polygon[j], b = polygon[(j + 1) % 8];
			if (Math.abs(a[1] - b[1]) < 1e-9) continue;
			const f = (z - a[1]) / (b[1] - a[1]);
			if (f >= 0 && f <= 1) xs.push(a[0] + f * (b[0] - a[0]));
		}
		if (outline.length >= 3 && xs.length >= 2) members.push({
			outline,
			floorBottom: bottom,
			floorTop: top,
			bearings: [[
				Math.min(...xs),
				bottom,
				z
			], [
				Math.max(...xs),
				bottom,
				z
			]]
		});
	}
	const returns = [], headerZ = first - width / 2;
	const low = Math.min(...polygon.map((p) => -placement.sx * p[0])) + width;
	const high = -Math.max(lower.w, upper.w) / 2 - timber - width / 2;
	if (high > low) {
		const n = Math.ceil((high - low) / .6) + 1;
		for (let i = 0; i < n; i++) {
			const x = -placement.sx * (low + (high - low) * i / (n - 1));
			let outline = clip(clip(polygon.map((p) => [p[1], p[0]]), x - width / 2, true), x + width / 2, false).map((p) => [p[1], p[0]]);
			outline = clip(outline, headerZ, false);
			const zs = [];
			for (let j = 0; j < 8; j++) {
				const a = polygon[j], b = polygon[(j + 1) % 8];
				if (Math.abs(a[0] - b[0]) < 1e-9) continue;
				const f = (x - a[0]) / (b[0] - a[0]);
				if (f >= 0 && f <= 1) zs.push(a[1] + f * (b[1] - a[1]));
			}
			if (outline.length >= 3 && zs.length >= 2 && headerZ - Math.min(...zs) > .12) returns.push({
				outline,
				floorBottom: bottom,
				floorTop: top,
				rearBearing: [
					x,
					bottom,
					Math.min(...zs)
				],
				headerContact: [
					x,
					(bottom + top) / 2,
					headerZ
				]
			});
		}
	}
	return {
		members,
		returns
	};
}

//#endregion
export { exposedFacetIntervals, planTurretBrace, planTurretFloors, planTurretFrontJoists, planTurretGrat, planTurretOuterJoist, planTurretPassage, planTurretRim, planTurretShaftRing, planTurretSideJoist, rimConnectedMembers, sharedRimEdge };