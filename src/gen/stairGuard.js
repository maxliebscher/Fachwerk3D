import { machinedStock } from "./machinedStock.js";
import { Box3, BufferGeometry, ExtrudeGeometry, Float32BufferAttribute, Matrix3, Matrix4, Mesh, Shape, Vector3 } from "three";

//#region ../src/gen/stairGuard.js
const POST = .08;
const POST_HEIGHT = .96;
const TOP_CENTER = .92;
const TOP_WIDTH = .055;
const TOP_HEIGHT = .065;
const LOWER_CENTER = .26;
const LOWER_WIDTH = .045;
const LOWER_HEIGHT = .05;
const TENON = .018;
const FIT = 5e-4;
const TOP_TENON = .04;
const LOWER_TENON = .035;
const BALUSTER = .03;
const BALUSTER_TENON = .026;
const rect = (x0, z0, x1, z1) => [
	[x0, z0],
	[x1, z0],
	[x1, z1],
	[x0, z1]
];
function setMemberMetricUv(mesh, longitudinalAxisWorld) {
	mesh.updateMatrixWorld(true);
	const geometry = mesh.geometry, position = geometry.attributes.position, normal = geometry.attributes.normal, normalMatrix = new Matrix3().getNormalMatrix(mesh.matrixWorld), uv = [], axis = new Vector3(...longitudinalAxisWorld).normalize(), crossU = Math.abs(axis.y) > .999999 ? new Vector3(1, 0, 0) : new Vector3().crossVectors(axis, new Vector3(0, 1, 0)).normalize(), crossV = new Vector3().crossVectors(axis, crossU).normalize();
	if (!position || !normal) throw Error("Stair guard member needs complete positions and normals");
	for (let i = 0; i < position.count; i++) {
		const p = new Vector3().fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld), n = new Vector3().fromBufferAttribute(normal, i).applyMatrix3(normalMatrix).normalize();
		if (Math.abs(n.dot(axis)) > .999999) uv.push(p.dot(crossU), p.dot(crossV));
		else uv.push(p.dot(axis), p.dot(new Vector3().crossVectors(n, axis).normalize()));
	}
	geometry.setAttribute("uv", new Float32BufferAttribute(uv, 2));
}
function addMachinedMember(kit, recipe, material, pose, data, longitudinalAxisWorld) {
	const { geometry, cells, volume } = machinedStock(recipe.stocks, recipe.cuts ?? []), mesh = new Mesh(geometry, material);
	mesh.position.set(...pose.position);
	mesh.rotation.y = pose.rotationY ?? 0;
	setMemberMetricUv(mesh, longitudinalAxisWorld);
	const machiningPlan = {
		stocks: recipe.stocks,
		cuts: recipe.cuts ?? []
	};
	kit.add(mesh, {
		...data,
		stairGuardSourceId: mesh.uuid,
		machiningPlan,
		stairGuardPlan: {
			schema: "macro-stair-guard-member-v1",
			cells: cells.length,
			volumeM3: volume,
			localFrame: true
		}
	});
	return mesh;
}
function rectangleCut(x0, z0, x1, z1, bottom, top) {
	return {
		outline: rect(x0, z0, x1, z1),
		bottom,
		top
	};
}
function sidePocket(side, postHalf, depth, width, bottom, top) {
	const mouth = .001, half = width / 2;
	if (Math.abs(side[0]) > .5) return side[0] > 0 ? rectangleCut(postHalf - depth, -half, postHalf + mouth, half, bottom, top) : rectangleCut(-postHalf - mouth, -half, -postHalf + depth, half, bottom, top);
	return side[1] > 0 ? rectangleCut(-half, postHalf - depth, half, postHalf + mouth, bottom, top) : rectangleCut(-half, -postHalf - mouth, half, -postHalf + depth, bottom, top);
}
function postRecipe(connections) {
	const half = POST / 2, stocks = [{
		outline: rect(-.04, -.04, half, half),
		bottom: 0,
		top: POST_HEIGHT
	}], cuts = [];
	for (const side of connections) {
		const rails = [{
			center: TOP_CENTER,
			width: TOP_TENON,
			height: TOP_TENON
		}, {
			center: LOWER_CENTER,
			width: LOWER_TENON,
			height: LOWER_TENON
		}];
		for (const rail of rails) cuts.push(sidePocket(side, half, .0185, rail.width + FIT * 2, rail.center - rail.height / 2, rail.center + rail.height / 2 + FIT));
	}
	return {
		stocks,
		cuts
	};
}
function railRecipe(length, rail, stations) {
	const postHalf = POST / 2, bodyStart = postHalf, bodyEnd = length - postHalf;
	if (!(bodyEnd > bodyStart)) throw Error("Stair landing rail span is shorter than its two post seats");
	const { width, height, tenonWidth, tenonHeight, centerY } = rail, half = width / 2, y0 = centerY - height / 2, y1 = centerY + height / 2, stocks = [{
		outline: rect(.022000000000000002, -half, bodyEnd + TENON, half),
		bottom: y0,
		top: y1
	}], cuts = [];
	for (const [start, end] of [[.022000000000000002, bodyStart], [bodyEnd, bodyEnd + TENON]]) {
		const x0 = start - .001, x1 = end + .001, neckHalf = tenonWidth / 2, neckBottom = centerY - tenonHeight / 2, neckTop = centerY + tenonHeight / 2;
		cuts.push(rectangleCut(x0, -half - .001, x1, -neckHalf, y0 - .001, y1 + .001), rectangleCut(x0, neckHalf, x1, half + .001, y0 - .001, y1 + .001), rectangleCut(x0, -half - .001, x1, half + .001, y0 - .001, neckBottom), rectangleCut(x0, -half - .001, x1, half + .001, neckTop, y1 + .001));
	}
	for (const x of stations) {
		const halfOpening = .027 / 2;
		if (rail.role === "top") cuts.push(rectangleCut(x - halfOpening, -.0135, x + halfOpening, halfOpening, y0 - .001, y0 + TENON));
		else cuts.push(rectangleCut(x - halfOpening, -.0135, x + halfOpening, halfOpening, y1 - TENON, y1 + .001));
	}
	return {
		stocks,
		cuts,
		bodyStart,
		bodyEnd
	};
}
function evenBalusterStations(length) {
	const clear = Math.max(0, length), count = Math.max(0, Math.ceil(clear / .105) - 1);
	return Array.from({ length: count }, (_, index) => clear * (index + 1) / (count + 1));
}
function balusterRecipe(clearHeight) {
	const half = BALUSTER / 2, tenonHalf = BALUSTER_TENON / 2, bottom = -.018, top = clearHeight + TENON, stocks = [{
		outline: rect(-.015, -.015, half, half),
		bottom,
		top
	}], cuts = [];
	for (const [y0, y1] of [[-.019, 0], [clearHeight, top + .001]]) cuts.push(rectangleCut(-.016, -.016, -.013, .016, y0, y1), rectangleCut(tenonHalf, -.016, .016, .016, y0, y1), rectangleCut(-.013, -.016, tenonHalf, -.013, y0, y1), rectangleCut(-.013, tenonHalf, tenonHalf, .016, y0, y1));
	return {
		stocks,
		cuts
	};
}
function direction(a, b) {
	const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
	if (!(length > 0)) throw Error("Stair guard has a zero-length rail");
	return [(b[0] - a[0]) / length, (b[1] - a[1]) / length];
}
function addLandingRail(kit, { a, b, floorY, rail, stations, mats, floorIdx, label, joints, post0Id, post1Id }) {
	const d = direction(a, b), length = Math.hypot(b[0] - a[0], b[1] - a[1]), recipe = railRecipe(length, rail, stations), pose = {
		position: [
			a[0],
			floorY,
			a[1]
		],
		rotationY: Math.atan2(-d[1], d[0])
	}, metadata = {
		kind: "treppe",
		label,
		floorIdx,
		noPick: true,
		a: [
			a[0],
			floorY + rail.centerY,
			a[1]
		],
		b: [
			b[0],
			floorY + rail.centerY,
			b[1]
		],
		stairGuardRole: rail.role
	};
	const memberAxis = [
		d[0],
		0,
		d[1]
	], mesh = addMachinedMember(kit, recipe, mats.timber, pose, metadata, memberAxis);
	joints.push({
		role: "landing-rail-to-post",
		memberId: mesh.uuid,
		receiverId: post0Id,
		expectedContactNormal: [
			0,
			-1,
			0
		],
		negativeDirection: [
			0,
			-1,
			0
		]
	}, {
		role: "landing-rail-to-post",
		memberId: mesh.uuid,
		receiverId: post1Id,
		expectedContactNormal: [
			0,
			-1,
			0
		],
		negativeDirection: [
			0,
			-1,
			0
		]
	});
	return {
		mesh,
		recipe,
		bodyStart: recipe.bodyStart,
		bodyEnd: recipe.bodyEnd,
		length,
		d,
		pose
	};
}
function addLandingGuard(kit, { hole, floorY, floorIdx, mats, openingSides, postHasSeat }) {
	const sides = openingSides ?? [
		[[hole.x0, hole.z1], [hole.x1, hole.z1]],
		[[hole.x0, hole.z1], [hole.x0, hole.z0]],
		[[hole.x1, hole.z1], [hole.x1, hole.z0]]
	], posts = /* @__PURE__ */ new Map(), segments = [], joints = [];
	const key = (p) => p.map((value) => Math.round(value * 1e8)).join(":");
	for (const [a, b] of sides) {
		const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
		if (!(length > POST)) throw Error("Stair opening is too small for its landing guard");
		const count = Math.max(1, Math.ceil(length / .9)), nodes = Array.from({ length: count + 1 }, (_, index) => a.map((value, axis) => value + (b[axis] - value) * index / count));
		for (const node of nodes) if (!posts.has(key(node))) posts.set(key(node), {
			point: node,
			connections: []
		});
		for (let index = 0; index < count; index++) {
			const p0 = nodes[index], p1 = nodes[index + 1], d = direction(p0, p1);
			posts.get(key(p0)).connections.push(d);
			posts.get(key(p1)).connections.push(d.map((value) => -value));
			segments.push({
				p0,
				p1,
				length: length / count
			});
		}
	}
	if (postHasSeat && [...posts.values()].some(({ point }) => !postHasSeat(point, POST / 2))) return null;
	for (const row of posts.values()) {
		const [x, z] = row.point, data = {
			kind: "treppe",
			label: openingSides ? "Pfosten der Deckenöffnung" : "Geländerpfosten",
			floorIdx,
			noPick: true,
			...openingSides ? { returnStair: true } : {},
			a: [
				x,
				floorY,
				z
			],
			b: [
				x,
				floorY + POST_HEIGHT,
				z
			],
			stairGuardRole: "landing-post"
		};
		row.mesh = addMachinedMember(kit, postRecipe(row.connections), mats.timber, { position: [
			x,
			floorY,
			z
		] }, data, [
			0,
			1,
			0
		]);
	}
	const balusterClearances = [];
	for (const segment of segments) {
		const p0 = posts.get(key(segment.p0)), p1 = posts.get(key(segment.p1)), bodyLength = segment.length - POST, stations = evenBalusterStations(bodyLength), topRail = {
			role: "top",
			centerY: TOP_CENTER,
			width: TOP_WIDTH,
			height: TOP_HEIGHT,
			tenonWidth: TOP_TENON,
			tenonHeight: TOP_TENON
		}, lowerRail = {
			role: "lower",
			centerY: LOWER_CENTER,
			width: LOWER_WIDTH,
			height: LOWER_HEIGHT,
			tenonWidth: LOWER_TENON,
			tenonHeight: LOWER_TENON
		}, top = addLandingRail(kit, {
			a: segment.p0,
			b: segment.p1,
			floorY,
			rail: topRail,
			stations: stations.map((x) => POST / 2 + x),
			mats,
			floorIdx,
			label: "Geländer",
			joints,
			post0Id: p0.mesh.uuid,
			post1Id: p1.mesh.uuid
		}), lower = addLandingRail(kit, {
			a: segment.p0,
			b: segment.p1,
			floorY,
			rail: lowerRail,
			stations: stations.map((x) => POST / 2 + x),
			mats,
			floorIdx,
			label: "Geländeruntergurt",
			joints,
			post0Id: p0.mesh.uuid,
			post1Id: p1.mesh.uuid
		}), topY = TOP_CENTER - TOP_HEIGHT / 2, lowerTop = .28500000000000003, clearHeight = .6025;
		for (const x of stations) {
			const along = POST / 2 + x, world = [segment.p0[0] + top.d[0] * along, segment.p0[1] + top.d[1] * along], mesh = addMachinedMember(kit, balusterRecipe(clearHeight), mats.timber, { position: [
				world[0],
				floorY + lowerTop,
				world[1]
			] }, {
				kind: "treppe",
				label: "Geländerstab",
				floorIdx,
				noPick: true,
				a: [
					world[0],
					floorY + lowerTop - TENON,
					world[1]
				],
				b: [
					world[0],
					floorY + topY + TENON,
					world[1]
				],
				stairGuardRole: "landing-infill"
			}, [
				0,
				1,
				0
			]);
			joints.push({
				role: "landing-baluster-to-rail",
				memberId: mesh.uuid,
				receiverId: top.mesh.uuid,
				expectedContactNormal: [
					0,
					1,
					0
				],
				negativeDirection: [
					0,
					-1,
					0
				]
			}, {
				role: "landing-baluster-to-rail",
				memberId: mesh.uuid,
				receiverId: lower.mesh.uuid,
				expectedContactNormal: [
					0,
					-1,
					0
				],
				negativeDirection: [
					0,
					1,
					0
				]
			});
		}
		const occupied = [
			{
				center: 0,
				width: 0
			},
			...stations.map((center) => ({
				center,
				width: BALUSTER
			})),
			{
				center: bodyLength,
				width: 0
			}
		];
		let gap = 0;
		for (let index = 0; index + 1 < occupied.length; index++) gap = Math.max(gap, occupied[index + 1].center - occupied[index].center - (occupied[index].width + occupied[index + 1].width) / 2);
		balusterClearances.push({
			segmentLengthM: segment.length,
			balusterCount: stations.length,
			maximumClearGapM: Math.max(0, gap)
		});
	}
	return {
		schema: "macro-stair-landing-guard-v1",
		floorIdx,
		postCount: posts.size,
		segmentCount: segments.length,
		joints,
		balusterCount: balusterClearances.reduce((sum, row) => sum + row.balusterCount, 0),
		maximumRailPostSpanM: Math.max(...segments.map((row) => row.length)),
		maximumClearGapM: Math.max(0, ...balusterClearances.map((row) => row.maximumClearGapM)),
		rails: ["top", "lower"],
		jointCount: joints.length,
		contactModel: "Posts bear on floor; 18 mm integral rail tenons enter 19 mm post mortises with 0.5 mm side fit; 26 mm baluster tenons seat in 27 mm rail mortises.",
		wholeAssemblyApproved: false,
		structuralApproval: false
	};
}
function buildMacroReturnOpeningGuard(kit, { openingSides, floorY, floorIdx, material, postHasSeat }) {
	const landing = addLandingGuard(kit, {
		openingSides,
		floorY,
		floorIdx,
		mats: { timber: material },
		postHasSeat
	});
	if (!landing) return null;
	(kit.group.userData.macroStairGuardJoints ??= []).push(...landing.joints.map((row) => ({
		...row,
		floorIdx
	})));
	return landing;
}
function frameFromDirection(direction3) {
	const u = new Vector3(...direction3).normalize(), x = new Vector3(1, 0, 0), n = new Vector3().crossVectors(x, u).normalize();
	if (u.lengthSq() === 0 || n.lengthSq() === 0) throw Error("Degenerate stair handrail frame");
	return {
		u,
		n,
		x
	};
}
function addSlopedRail(kit, { start, end, posts, bars, mats, floorIdx }) {
	const delta = new Vector3(end[0] - start[0], end[1] - start[1], end[2] - start[2]), length = delta.length(), frame = frameFromDirection(delta.toArray()), normalThickness = .055, widthAcross = .065, half = normalThickness / 2, postHalf = .025, bodyStart = -.025, bodyEnd = length + postHalf, stock = {
		outline: rect(bodyStart, -.065 / 2, bodyEnd, widthAcross / 2),
		bottom: -.0275,
		top: half
	}, cuts = [], jointRows = [];
	const addPocket = (station, alongWidth, acrossWidth, role, receiverId = null, memberId = null) => {
		const alongHalf = alongWidth / 2, acrossHalf = acrossWidth / 2, opening = rectangleCut(station - alongHalf - FIT, -acrossHalf - FIT, station + alongHalf + FIT, acrossHalf + FIT, -.028, -.009000000000000001);
		cuts.push(opening);
		jointRows.push({
			role,
			station,
			alongWidth,
			acrossWidth,
			receiverId,
			memberId
		});
	};
	for (const post of posts) addPocket(post.distance, .026, .041, "flight-post-to-handrail", null, post.id);
	for (const bar of bars) addPocket(bar.distance, .026, .031, "flight-baluster-to-handrail", null, bar.id);
	const recipe = {
		stocks: [stock],
		cuts
	}, compiled = machinedStock(recipe.stocks, recipe.cuts), mesh = new Mesh(compiled.geometry, mats.timber), matrix = new Matrix4().makeBasis(frame.u, frame.n, frame.x);
	matrix.setPosition(new Vector3(...start));
	mesh.matrixAutoUpdate = false;
	mesh.matrix.copy(matrix);
	mesh.updateMatrixWorld(true);
	setMemberMetricUv(mesh, frame.u.toArray());
	kit.add(mesh, {
		kind: "treppe",
		label: "Handlauf",
		floorIdx,
		noPick: true,
		a: start.slice(),
		b: end.slice(),
		stairGuardRole: "flight-top-rail",
		stairGuardSourceId: mesh.uuid,
		stairGuardRecipe: {
			schema: "macro-stair-flight-rail-v1",
			stocks: recipe.stocks,
			cuts: recipe.cuts,
			wholeAssemblyApproved: false
		}
	});
	for (const row of jointRows) row.receiverId = mesh.uuid;
	return {
		mesh,
		recipe,
		frame,
		length,
		jointRows
	};
}
function createFlightMember({ xCenter, zCenter, yBottom, width, lineY, frame, normalThickness, tenonLength = TENON, tenonAlong = .026 }) {
	const center = new Vector3(xCenter, lineY, zCenter), half = width / 2, normalBottom = -normalThickness / 2, project = (world) => {
		const relative = new Vector3(world[0] - center.x, world[1] - center.y, world[2] - center.z);
		return [relative.dot(frame.u), relative.dot(frame.n)];
	}, [left, right] = [zCenter - half, zCenter + half].map((z) => {
		const bottom = project([
			xCenter,
			yBottom,
			z
		]), topY = lineY + (-normalThickness / 2 - frame.n.z * (z - zCenter)) / frame.n.y, top = project([
			xCenter,
			topY,
			z
		]);
		top[1] = normalBottom;
		return {
			bottom,
			top
		};
	}).sort((a, b) => a.top[0] - b.top[0]), centerS = (left.top[0] + right.top[0]) / 2, tenonStart = centerS - tenonAlong / 2, tenonEnd = centerS + tenonAlong / 2, polygon = [
		left.bottom,
		right.bottom,
		right.top,
		[tenonEnd, normalBottom],
		[tenonEnd, normalBottom + tenonLength],
		[tenonStart, normalBottom + tenonLength],
		[tenonStart, normalBottom],
		left.top
	];
	if (!(tenonStart > left.top[0] && tenonEnd < right.top[0]) || polygon.some((point) => !point.every(Number.isFinite))) throw Error("Stair baluster head tenon does not fit its mitered head");
	const shape = new Shape();
	shape.moveTo(polygon[0][0], polygon[0][1]);
	for (const point of polygon.slice(1)) shape.lineTo(point[0], point[1]);
	shape.closePath();
	const geometry = new ExtrudeGeometry(shape, {
		depth: width,
		steps: 1,
		bevelEnabled: false,
		curveSegments: 1
	});
	return {
		mesh: new Mesh(geometry),
		geometry,
		polygon,
		frame,
		origin: center,
		width
	};
}
function addFlightMember(kit, { xCenter, zCenter, yBottom, width, lineY, frame, normalThickness, mats, floorIdx, label, role }) {
	const mesh = createFlightMember({
		xCenter,
		zCenter,
		yBottom,
		width,
		lineY,
		frame,
		normalThickness
	}).mesh;
	mesh.material = mats.timber;
	const matrix = new Matrix4().makeBasis(frame.u, frame.n, frame.x);
	matrix.setPosition(new Vector3(xCenter - width / 2, lineY, zCenter));
	mesh.matrixAutoUpdate = false;
	mesh.matrix.copy(matrix);
	mesh.updateMatrixWorld(true);
	setMemberMetricUv(mesh, [
		0,
		1,
		0
	]);
	const data = {
		kind: "treppe",
		label,
		floorIdx,
		noPick: true,
		stairGuardRole: role,
		stairGuardSourceId: mesh.uuid,
		a: [
			xCenter,
			yBottom,
			zCenter
		],
		b: [
			xCenter,
			lineY,
			zCenter
		],
		stairGuardHead: {
			planeNormal: frame.n.toArray(),
			tenonLength: TENON,
			contactWidthM: width
		}
	};
	kit.add(mesh, data);
	return mesh;
}
function addFlightGuard(kit, { hx, baseY, steps, stepH, stepD, zStart, railH, mats, floorIdx }) {
	const postEvery = Math.max(1, Math.floor(.9 / Math.hypot(stepH, stepD))), postSteps = [];
	for (let index = 0; index < steps; index += postEvery) postSteps.push(index);
	if (postSteps.at(-1) !== steps - 1) postSteps.push(steps - 1);
	const supportStations = postSteps.map((step, index) => ({
		step,
		fraction: index === 0 ? 1 / 6 : index === postSteps.length - 1 ? 5 / 6 : 1 / 2
	})), stationPoint = (station) => ({
		z: zStart - (station.step + station.fraction) * stepD,
		y: baseY + (station.step + 1) * stepH
	}), firstPoint = stationPoint(supportStations[0]), lastPoint = stationPoint(supportStations.at(-1)), start = [
		hx,
		firstPoint.y + railH,
		firstPoint.z
	], end = [
		hx,
		lastPoint.y + railH,
		lastPoint.z
	], frame = frameFromDirection(new Vector3(end[0] - start[0], end[1] - start[1], end[2] - start[2]).normalize().toArray()), normalThickness = .055, bars = [], posts = [], supportKeys = /* @__PURE__ */ new Set();
	for (const station of supportStations) {
		const { step, fraction } = station, { z, y } = stationPoint(station), centerLineY = start[1] + (z - start[2]) / (end[2] - start[2]) * (end[1] - start[1]), bar = addFlightMember(kit, {
			xCenter: hx,
			zCenter: z,
			yBottom: y,
			width: .04,
			lineY: centerLineY,
			frame,
			normalThickness,
			mats,
			floorIdx,
			label: "Geländerpfosten",
			role: "flight-post"
		}), distance = new Vector3(hx, centerLineY, z).sub(new Vector3(...start)).dot(frame.u) - normalThickness * frame.u.y / (2 * frame.n.y);
		posts.push({
			id: bar.uuid,
			distance,
			step,
			fraction,
			z,
			y
		});
		supportKeys.add(`${step}:${fraction}`);
	}
	for (let step = 0; step < steps; step++) {
		const y = baseY + (step + 1) * stepH;
		for (const fraction of [
			1 / 6,
			1 / 2,
			5 / 6
		]) {
			if (supportKeys.has(`${step}:${fraction}`)) continue;
			const z = zStart - (step + fraction) * stepD, centerLineY = start[1] + (z - start[2]) / (end[2] - start[2]) * (end[1] - start[1]), bar = addFlightMember(kit, {
				xCenter: hx,
				zCenter: z,
				yBottom: y,
				width: BALUSTER,
				lineY: centerLineY,
				frame,
				normalThickness,
				mats,
				floorIdx,
				label: "Geländerstab",
				role: "flight-infill"
			}), distance = new Vector3(hx, centerLineY, z).sub(new Vector3(...start)).dot(frame.u) - normalThickness * frame.u.y / (2 * frame.n.y);
			bars.push({
				id: bar.uuid,
				distance,
				step,
				fraction
			});
		}
	}
	const rail = addSlopedRail(kit, {
		start,
		end,
		posts,
		bars,
		mats,
		floorIdx
	}), joints = [];
	for (const row of rail.jointRows) joints.push({
		role: row.role,
		memberId: row.memberId,
		receiverId: rail.mesh.uuid,
		expectedContactNormal: frame.n.toArray(),
		negativeDirection: frame.n.clone().negate().toArray()
	});
	const centers = [...posts.map((row) => ({
		z: row.z,
		width: .04
	})), ...bars.map((row) => ({
		z: zStart - (row.step + row.fraction) * stepD,
		width: BALUSTER
	}))].sort((a, b) => a.z - b.z), maxClear = Math.max(0, ...centers.slice(1).map((row, index) => Math.abs(row.z - centers[index].z) - (row.width + centers[index].width) / 2));
	return {
		schema: "macro-stair-flight-guard-v1",
		floorIdx,
		postCount: posts.length,
		balusterCount: bars.length,
		railCount: 1,
		postSpacingM: Math.max(0, ...supportStations.slice(1).map((station, index) => {
			const a = stationPoint(supportStations[index]), b = stationPoint(station);
			return Math.hypot(a.z - b.z, a.y - b.y);
		})),
		maximumClearGapM: maxClear,
		joints,
		topRailJoinery: "26 mm integral tenons enter 27 mm underside mortises; 0.5 mm side fit and 1 mm pocket-bottom clearance.",
		supportedOnTreads: true,
		wholeAssemblyApproved: false,
		structuralApproval: false
	};
}
function buildMacroStairGuards(kit, { hole, floorY, nextY, baseY, steps, stepH, stepD, zStart, zEnd, hx, railH = .92, floorIdx = 0, mats }) {
	if (!mats?.timber || ![
		hole?.x0,
		hole?.x1,
		hole?.z0,
		hole?.z1,
		floorY,
		nextY,
		baseY,
		steps,
		stepH,
		stepD,
		zStart,
		zEnd,
		hx
	].every(Number.isFinite) || !Number.isInteger(steps) || steps < 2 || stepH <= 0 || stepD <= 0 || nextY <= floorY || Math.abs(nextY - (baseY + steps * stepH)) > 1e-6 || Math.abs(zEnd - (zStart - steps * stepD)) > 1e-6) throw Error("Invalid macro stair guard dimensions");
	const landing = addLandingGuard(kit, {
		hole,
		floorY: nextY,
		floorIdx: floorIdx + 1,
		mats
	}), flight = addFlightGuard(kit, {
		hx,
		baseY,
		steps,
		stepH,
		stepD,
		zStart,
		railH,
		mats,
		floorIdx
	}), receipt = {
		schema: "macro-stair-guard-assembly-v1",
		floorIdx,
		landing,
		flight,
		dimensionsM: {
			post: .08,
			topRail: [.055, .065],
			lowerRail: [.045, .05],
			baluster: .03,
			maxClearGap: .09,
			maxPostSpan: .9,
			tenonDepth: .018,
			receiverDepth: .019,
			sideFit: 5e-4
		},
		wholeAssemblyApproved: false,
		structuralApproval: false
	};
	kit.group.userData.macroStairGuardJoints ??= [];
	kit.group.userData.macroStairGuardJoints.push(...landing.joints.map((row) => ({
		...row,
		floorIdx: floorIdx + 1
	})), ...flight.joints.map((row) => ({
		...row,
		floorIdx
	})));
	kit.group.userData.macroStairGuardAssemblies ??= [];
	kit.group.userData.macroStairGuardAssemblies.push(receipt);
	return receipt;
}

//#endregion
export { buildMacroReturnOpeningGuard, buildMacroStairGuards };