import { intersectConvex, subtractConvex } from "./perimeterFill.js";
import { machinedStock } from "./machinedStock.js";
import { orientedTriangleSignature as signature, verifiedMachinedStock } from "./verifiedMachining.js";
import { prepareFloorCoverage } from "./floorCoverage.js";
import { roofPlaneHeight } from "./orielRoof.js";
import { rebindUpperInfill } from "../three/sgraffito.js";
import { auditHelmFootSeats, auditHelmKingPostFoot, auditTurretHelm, compileHelmCrossFrame, compileHelmFootSeats, compileHelmKingPostFoot, compileHelmRingLaps, compileTurretHelm, planHelmOnShaft } from "./turretHelm.js";
import { machiningSeparation } from "./turretJoinery.js";
import { actualHorizontalPrism } from "./orielJoistAudit.js";
import * as T from "three";

//#region ../src/gen/turretHelmHeads.js
const DEFAULTS = {
	width: .04,
	height: .06,
	depth: .035,
	relief: .005,
	heelMargin: .04,
	minRest: .04
};
const area = (p) => p.reduce((s, a, i) => {
	const b = p[(i + 1) % p.length];
	return s + a[0] * b[1] - b[0] * a[1];
}, 0) / 2;
const ccw = (p) => area(p) < 0 ? [...p].reverse() : p;
const rectangle = (x0, x1, y0, y1) => [
	[x0, y0],
	[x1, y0],
	[x1, y1],
	[x0, y1]
];
function localHelmStock(worldRecipe, [x, y, z]) {
	const localize = ({ outline, bottom, top }) => ({
		outline: outline.map(([u, v]) => [u - x, v - z]),
		bottom: bottom - y,
		top: top - y
	});
	const recipe = {
		stocks: worldRecipe.stocks.map(localize),
		cuts: worldRecipe.cuts.map(localize)
	};
	return {
		...machinedStock(recipe.stocks, recipe.cuts),
		recipe
	};
}
function currentHelmMetricUv(mesh, axis, origin) {
	const u = new T.Vector3(...axis).normalize(), seed = Math.abs(u.y) < .9 ? new T.Vector3(0, 1, 0) : new T.Vector3(1, 0, 0), v = seed.addScaledVector(u, -seed.dot(u)).normalize(), w = u.clone().cross(v), o = new T.Vector3(...origin), p = mesh.geometry.attributes.position, n = mesh.geometry.attributes.normal, uv = [];
	mesh.updateWorldMatrix(true, false);
	for (let i = 0; i < p.count; i++) {
		const q = new T.Vector3().fromBufferAttribute(p, i).applyMatrix4(mesh.matrixWorld).sub(o), normal = new T.Vector3().fromBufferAttribute(n, i), a = Math.abs(normal.dot(u)), b = Math.abs(normal.dot(v)), c = Math.abs(normal.dot(w));
		uv.push(...a >= b && a >= c ? [q.dot(v), q.dot(w)] : [q.dot(u), q.dot(b >= c ? w : v)]);
	}
	mesh.geometry.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
	mesh.userData.helmBeamAxisUv = {
		schema: "current-helm-authored-beam-axis-metric-uv-v1",
		axisWorld: u.toArray(),
		originWorld: origin.slice(),
		sideGrainCoordinate: "U",
		unitsPerWorldMetre: 1,
		endFaces: "cross-section chart",
		sourceEvolution: true
	};
}
function currentHelmSnapshot(mesh) {
	mesh.updateWorldMatrix(true, false);
	return JSON.stringify([
		mesh.parent?.uuid,
		mesh.geometry.uuid,
		mesh.matrix.toArray(),
		mesh.matrixWorld.toArray(),
		Object.entries(mesh.geometry.attributes).map(([name, a]) => [
			name,
			a.array.constructor.name,
			a.itemSize,
			Array.from(a.array)
		]),
		mesh.geometry.index ? Array.from(mesh.geometry.index.array) : null,
		(Array.isArray(mesh.material) ? mesh.material : [mesh.material]).map((m) => m.uuid)
	]);
}
function currentHelmSourceData(mesh) {
	const data = structuredClone(mesh.userData);
	delete data.beamWorldUvSource;
	return data;
}
function compileCurrentTurretHelm({ actualHouse, side = "right", roofStyle = null, rise = null, topRingSources = null, upperPosts = null, wallCapSources = null, originalHelmSources = null } = {}) {
	const root = actualHouse?.group ?? actualHouse;
	if (!root?.isObject3D || !["left", "right"].includes(side)) throw Error("Current helm needs an actual house and turret side");
	const style = roofStyle ?? actualHouse?.cfgNorm?.turretRoofStyle;
	if (style !== "spitz") throw Error(`The shared eight-sector helm is qualified for spitz only; ${style ?? "missing actual roof style"} remains unresolved`);
	root.updateWorldMatrix(true, true);
	const all = [];
	root.traverse((mesh) => {
		if (mesh.isMesh && mesh.userData.turret) all.push(mesh);
	});
	const sx = side === "left" ? -1 : 1, bounds = (m) => new T.Box3().setFromObject(m, true), onSide = (m) => sx * bounds(m).getCenter(new T.Vector3()).x > 0, oldSkin = all.filter((m) => onSide(m) && m.userData.kind === "ziegel" && m.userData.label === "Turmhelm").sort((a, b) => bounds(b).max.y - bounds(a).max.y)[0];
	if (!oldSkin?.material?.isMaterial) throw Error("The current conical helm source was not found; curved variants remain unresolved");
	const floorIdx = oldSkin.userData.floorIdx, oldSkinBounds = bounds(oldSkin), center = oldSkinBounds.getCenter(new T.Vector3()), nearby = (m) => onSide(m) && m.userData.floorIdx === floorIdx && Math.hypot(bounds(m).getCenter(new T.Vector3()).x - center.x, bounds(m).getCenter(new T.Vector3()).z - center.z) < oldSkinBounds.getSize(new T.Vector3()).x;
	topRingSources ??= all.filter((m) => nearby(m) && m.userData.kind === "raehm" && m.userData.label === "Turmrähm" && m.userData.roof);
	upperPosts ??= all.filter((m) => nearby(m) && m.userData.kind === "staender" && m.userData.label === "Turmständer" && m.userData.roof);
	wallCapSources ??= all.filter((m) => nearby(m) && m.userData.kind === "gefach" && m.userData.label === "Turmwand" && m.userData.roof);
	originalHelmSources ??= all.filter((m) => nearby(m) && (m === oldSkin || m.userData.label === "Turmring" || m.userData.kind === "kaiserstiel" || m.userData.label === "Helm-Gratsparren" || m.userData.kind === "zierform" && bounds(m).max.y > oldSkinBounds.max.y - .1));
	if (topRingSources.length !== 8 || upperPosts.length !== 8 || wallCapSources.length !== 8) throw Error(`The current helm requires complete 8/8/8 upper ring/post/wall sources (${topRingSources.length}/${upperPosts.length}/${wallCapSources.length})`);
	const postPrisms = upperPosts.map((mesh) => {
		const prism = actualHorizontalPrism(mesh);
		if (!prism) throw Error("Upper post has no actual vertical prismatic source");
		return {
			mesh,
			prism
		};
	}), centers = postPrisms.map(({ prism }) => prism.outline.reduce((a, p) => [a[0] + p[0] / prism.outline.length, a[1] + p[1] / prism.outline.length], [0, 0])), cx = centers.reduce((s, p) => s + p[0] / 8, 0), cz = centers.reduce((s, p) => s + p[1] / 8, 0), shaftRadius = centers.reduce((s, p) => s + Math.hypot(p[0] - cx, p[1] - cz) / 8, 0), shoulderY = bounds(topRingSources[0]).min.y, ringDepth = .24, ringWidth = Math.max(.18, ...topRingSources.map((m) => {
		const [a, b] = [m.userData.a, m.userData.b], valid = (p) => Array.isArray(p) && p.length === 3 && p.every(Number.isFinite), c = bounds(m).getCenter(new T.Vector3()), wall = wallCapSources.reduce((first, next) => {
			const distance = (source) => {
				const p = bounds(source).getCenter(new T.Vector3());
				return Math.hypot(p.x - c.x, p.z - c.z);
			};
			return distance(first) < distance(next) ? first : next;
		}), d = valid(a) && valid(b) ? new T.Vector3(...b).sub(new T.Vector3(...a)) : new T.Vector3().setFromMatrixColumn(wall.matrixWorld, 0);
		d.y = 0;
		if (!(d.lengthSq() > 0)) throw Error("The actual upper ring has no finite source axis or matching wall-frame direction");
		d.normalize();
		const n = new T.Vector3(-d.z, 0, d.x), p = m.geometry.attributes.position, values = [];
		for (let i = 0; i < p.count; i++) values.push(new T.Vector3().fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld).dot(n));
		return Math.max(...values) - Math.min(...values);
	})), helmRise = rise ?? oldSkin.geometry.parameters?.height ?? oldSkinBounds.getSize(new T.Vector3()).y;
	if (!Number.isFinite(helmRise) || helmRise <= 0 || topRingSources.some((m) => Math.abs(bounds(m).min.y - shoulderY) > .001)) throw Error("The actual upper ring has no common finite underside/rise datum");
	const sourceRefs = [.../* @__PURE__ */ new Set([
		...topRingSources,
		...upperPosts,
		...wallCapSources,
		...originalHelmSources
	])], before = sourceRefs.map((mesh) => ({
		mesh,
		state: currentHelmSnapshot(mesh),
		material: mesh.material
	})), mount = planHelmOnShaft({
		center: [cx, cz],
		shaftRadius,
		shaftRingTop: shoulderY + ringDepth,
		rise: helmRise,
		seatOptions: {
			ringWidth,
			ringDepth
		}
	}), lap = compileHelmRingLaps(mount.feet), cross = compileHelmCrossFrame(mount.helm, mount.feet, lap, { beamWidth: .36 }), ringRecipes = cross.ring.parts.map((part) => structuredClone(part.recipe)), ringParts = [], posts = [], postJoints = [], created = /* @__PURE__ */ new Set(), group = new T.Group(), stockFrameOrigin = [
		cx,
		mount.feet.ring[0].floorBottom,
		cz
	];
	let king;
	group.name = "current-shared-octagonal-turret-helm";
	const add = (part, material, data, axis, origin, localOrigin) => {
		const geometry = part.geometry ?? part, mesh = new T.Mesh(geometry, material);
		created.add(geometry);
		if (localOrigin) mesh.position.fromArray(localOrigin);
		mesh.userData = {
			...data,
			...part.recipe ? { machiningPlan: part.recipe } : {}
		};
		if (axis) currentHelmMetricUv(mesh, axis, origin);
		group.add(mesh);
		return mesh;
	};
	try {
		for (let i = 0; i < 8; i++) {
			const theta = Math.PI / 8 + i * Math.PI / 4, target = [cx + shaftRadius * Math.cos(theta), cz + shaftRadius * Math.sin(theta)], row = postPrisms.reduce((a, b) => {
				const dist = (r) => {
					const p = centers[postPrisms.indexOf(r)];
					return Math.hypot(p[0] - target[0], p[1] - target[1]);
				};
				return dist(a) < dist(b) ? a : b;
			}), source = row.mesh, prism = row.prism, sourceCenter = centers[postPrisms.indexOf(row)], horizontal = [
				0,
				1,
				2
			].map((k) => new T.Vector3().setFromMatrixColumn(source.matrixWorld, k)).filter((v) => Math.abs(v.y) < 1e-8).map((v) => v.normalize());
			if (horizontal.length !== 2 || prism.top < shoulderY - .001 || prism.bottom >= shoulderY) throw Error("The actual post clear body does not reach the common ring underside with an unchanged foot");
			const neck = ccw([
				[-.01, -.015],
				[.01, -.015],
				[.01, .015],
				[-.01, .015]
			].map(([a, b]) => [sourceCenter[0] + a * horizontal[0].x + b * horizontal[1].x, sourceCenter[1] + a * horizontal[0].z + b * horizontal[1].z])), outline = ccw(prism.outline);
			for (let e = 0; e < outline.length; e++) {
				const a = outline[e], b = outline[(e + 1) % outline.length], length = Math.hypot(b[0] - a[0], b[1] - a[1]);
				if (Math.min(...neck.map((p) => ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])) / length)) < .02 - 1e-8) throw Error("The actual post section cannot retain its 20 mm model head shoulders");
			}
			const blankTopY = Math.max(prism.top, shoulderY + .04), sectionAreaM2 = Math.abs(area(outline)), originalPrismM3 = sectionAreaM2 * (prism.top - prism.bottom), addedBlankLengthM = blankTopY - prism.top, addedBlankM3 = sectionAreaM2 * addedBlankLengthM, recipe = {
				stocks: [{
					outline,
					bottom: prism.bottom,
					top: shoulderY
				}, {
					outline: neck,
					bottom: shoulderY,
					top: shoulderY + .04
				}],
				cuts: []
			}, part = {
				...machinedStock(recipe.stocks, recipe.cuts),
				recipe
			}, cut = {
				outline: neck,
				bottom: shoulderY - .002,
				top: shoulderY + .05
			}, receivers = [];
			for (let r = 0; r < 8; r++) if (cross.ring.parts[r].cells.some((cell) => Math.min(cell.top, cut.top) > Math.max(cell.bottom, cut.bottom) && Math.abs(area(intersectConvex(ccw(cell.outline), neck))) > 1e-9)) {
				if (ringRecipes[r].cuts.some((other) => machiningSeparation(cut, other) < .04 - 1e-9)) throw Error("The actual post head conflicts with the checked upper ring corner/cross joints");
				ringRecipes[r].cuts.push(cut);
				receivers.push(r);
			}
			if (!receivers.length) throw Error("The actual post has no shared-ring receiving material");
			const mesh = add(part, source.material, {
				...currentHelmSourceData(source),
				helmSourceEvolution: {
					schema: "actual-post-integral-20x30x40-head-v1",
					sourceUuid: source.uuid,
					sourceFootY: prism.bottom,
					shoulderY,
					tenonTopY: shoulderY + .04,
					unchangedFootprint: true,
					lowerBodyPreserved: true,
					modelShoulderM: .02,
					blankEvolution: {
						schema: "actual-clear-post-plus-integral-head-blank-v1",
						originalTopY: prism.top,
						blankTopY,
						originalPrismM3,
						addedBlankLengthM,
						addedBlankM3,
						authoredBlankM3: originalPrismM3 + addedBlankM3,
						retainedModelM3: part.volume,
						removedShoulderModelM3: originalPrismM3 + addedBlankM3 - part.volume,
						volumeMethod: "analytical actual horizontal source footprint and measured vertical datums; new authored head allowance",
						sourceActorUnmodified: true,
						originalStockAloneSuppliedHead: addedBlankLengthM === 0
					}
				},
				a: [
					...sourceCenter.slice(0, 1),
					prism.bottom,
					sourceCenter[1]
				],
				b: [
					sourceCenter[0],
					shoulderY + .04,
					sourceCenter[1]
				]
			}, [
				0,
				1,
				0
			], [
				sourceCenter[0],
				prism.bottom,
				sourceCenter[1]
			]);
			posts.push(mesh);
			postJoints.push({
				source,
				mesh,
				outline,
				neck,
				receivers,
				shoulderY
			});
		}
		for (const recipe of ringRecipes) ringParts.push({
			...machinedStock(recipe.stocks, recipe.cuts),
			recipe
		});
		const ringModel = {
			...cross.ring,
			parts: ringParts
		}, frame = {
			...cross,
			ring: ringModel
		};
		king = compileHelmKingPostFoot(mount.helm, mount.feet, frame);
		const heads = compileHelmHeadConnections(mount.helm, mount.feet, king, { stockFrameOrigin }), shell = compileTurretHelm(mount.helm), ring = [];
		const orderedRing = mount.helm.faces.map((face) => {
			const x = (face[0][0] + face[1][0]) / 2, z = (face[0][2] + face[1][2]) / 2;
			return topRingSources.reduce((a, b) => {
				const d = (m) => {
					const p = bounds(m).getCenter(new T.Vector3());
					return Math.hypot(p.x - x, p.z - z);
				};
				return d(a) < d(b) ? a : b;
			});
		});
		for (let i = 0; i < 8; i++) {
			const a = mount.helm.faces[i][0], b = mount.helm.faces[i][1], axis = new T.Vector3(...b).sub(new T.Vector3(...a)).normalize().toArray(), encoded = localHelmStock(king.frame.ring.parts[i].recipe, stockFrameOrigin);
			ring.push(add(encoded, orderedRing[i].material, {
				...currentHelmSourceData(orderedRing[i]),
				helmSourceRole: "shared-shaft-helm-ring",
				a: [
					a[0],
					shoulderY + ringDepth / 2,
					a[2]
				],
				b: [
					b[0],
					shoulderY + ringDepth / 2,
					b[2]
				],
				helmSourceEvolution: {
					schema: "actual-shaft-shared-ring-source-v1",
					sourceUuid: orderedRing[i].uuid,
					ringBottomY: shoulderY,
					ringTopY: shoulderY + ringDepth,
					ringDepthM: ringDepth
				}
			}, axis, [
				a[0],
				shoulderY,
				a[2]
			], stockFrameOrigin));
		}
		const beams = king.frame.beams.map((part, i) => {
			const vertices = part.recipe.stocks.flatMap((s) => s.outline), low = Math.min(...vertices.map((p) => p[i])), high = Math.max(...vertices.map((p) => p[i])), a = i ? [
				cx,
				shoulderY + ringDepth / 2,
				low
			] : [
				low,
				shoulderY + ringDepth / 2,
				cz
			], b = i ? [
				cx,
				shoulderY + ringDepth / 2,
				high
			] : [
				high,
				shoulderY + ringDepth / 2,
				cz
			];
			return add(localHelmStock(part.recipe, stockFrameOrigin), topRingSources[0].material, {
				kind: "riegel",
				label: "Helm-Kreuzbalken",
				turret: true,
				floorIdx,
				roof: true,
				helmSourceRole: "crossbeam",
				beamIndex: i,
				a,
				b
			}, i ? [
				0,
				0,
				1
			] : [
				1,
				0,
				0
			], a, stockFrameOrigin);
		}), kingMesh = add(heads.post, upperPosts[0].material, {
			kind: "kaiserstiel",
			label: "Kaiserstiel",
			turret: true,
			floorIdx,
			roof: true,
			a: [
				cx,
				king.plan.y,
				cz
			],
			b: [
				cx,
				king.plan.top,
				cz
			]
		}, [
			0,
			1,
			0
		], [
			cx,
			shoulderY,
			cz
		], stockFrameOrigin), hips = heads.hips.map((geometry, i) => {
			const [a, b] = mount.helm.hips[i];
			return add(geometry, upperPosts[0].material, {
				kind: "sparren",
				label: "Helm-Gratsparren",
				turret: true,
				floorIdx,
				noPick: true,
				roof: true,
				hipIndex: i,
				a: a.slice(),
				b: b.slice()
			}, new T.Vector3(...b).sub(new T.Vector3(...a)).normalize().toArray(), a);
		}), skin = add(shell.skin, oldSkin.material, {
			...currentHelmSourceData(oldSkin),
			helmGeometry: {
				schema: "shared-eight-sector-helm-envelope-v1",
				sectors: 8,
				center: [cx, cz],
				radius: mount.helm.radius,
				eaveY: mount.helm.eaveY,
				rise: helmRise,
				unitsPerWorldMetre: 1,
				uvSchema: "eight-sector-eave-origin-metric-uv-v1"
			}
		});
		shell.hips.forEach((geometry) => geometry.dispose());
		const walls = wallCapSources.map((source) => {
			const f = source.userData.turretWallSourceFrame;
			if (f?.schema !== "turret-wall-local-source-frame-v1" || f.holes.some((h) => h.y1 >= shoulderY) || f.lowerYM >= shoulderY) throw Error("The new shared-ring underside would remove a current window opening or wall foot");
			const shape = new T.Shape([
				new T.Vector2(0, f.lowerYM),
				new T.Vector2(f.widthM, f.lowerYM),
				new T.Vector2(f.widthM, shoulderY),
				new T.Vector2(0, shoulderY)
			]);
			for (const h of f.holes) shape.holes.push(new T.Path([
				new T.Vector2(h.x0, h.y0),
				new T.Vector2(h.x1, h.y0),
				new T.Vector2(h.x1, h.y1),
				new T.Vector2(h.x0, h.y1)
			]));
			const geometry = new T.ExtrudeGeometry(shape, {
				depth: f.depthM,
				bevelEnabled: false
			}), mesh = new T.Mesh(geometry, source.material), pose = source.matrixWorld.clone();
			pose.elements[4] = 0;
			pose.elements[5] = 1;
			pose.elements[6] = 0;
			pose.elements[13] = 0;
			mesh.matrixAutoUpdate = false;
			mesh.matrix.copy(pose);
			mesh.userData = {
				...currentHelmSourceData(source),
				turretWallSourceFrame: {
					...f,
					upperYM: shoulderY,
					holes: f.holes.map((h) => ({ ...h })),
					outerProfile: [
						[0, f.lowerYM],
						[f.widthM, f.lowerYM],
						[f.widthM, shoulderY],
						[0, shoulderY]
					],
					localMatrix: pose.toArray()
				},
				helmSourceEvolution: {
					schema: "wall-cap-to-common-ring-underside-v1",
					sourceUuid: source.uuid,
					lowerYM: f.lowerYM,
					upperYM: shoulderY,
					windowHolesPreserved: true
				}
			};
			rebindUpperInfill(source, mesh);
			created.add(geometry);
			group.add(mesh);
			return mesh;
		});
		const apexDy = mount.helm.eaveY + helmRise - oldSkinBounds.max.y, ornaments = originalHelmSources.filter((source) => source.userData.kind === "zierform").map((source) => {
			const mesh = new T.Mesh(source.geometry.clone(), source.material);
			mesh.matrixAutoUpdate = false;
			mesh.matrix.multiplyMatrices(new T.Matrix4().makeTranslation(0, apexDy, 0), source.matrixWorld);
			mesh.userData = currentHelmSourceData(source);
			for (const key of ["a", "b"]) if (mesh.userData[key]) mesh.userData[key] = mesh.userData[key].map((value, i) => value + (i === 1 ? apexDy : 0));
			mesh.userData.helmSourceEvolution = {
				schema: "original-helm-apex-ornament-translation-v1",
				sourceUuid: source.uuid,
				translation: [
					0,
					apexDy,
					0
				],
				positionNormalUvIndexPayloadPreserved: true
			};
			created.add(mesh.geometry);
			group.add(mesh);
			return mesh;
		});
		group.updateMatrixWorld(true);
		const checks = {
			envelope: auditTurretHelm(mount.helm, hips),
			feet: auditHelmFootSeats(mount.feet, hips, ring),
			king: auditHelmKingPostFoot(king, kingMesh, beams, ring),
			heads: auditHelmHeadConnections(heads, hips, kingMesh),
			postSeats: []
		};
		for (const j of postJoints) for (const patch of subtractConvex(j.outline, j.neck)) checks.postSeats.push({
			sourceUuid: j.source.uuid,
			post: prepareFloorCoverage([j.mesh], shoulderY, {
				normalDirection: 1,
				heightTolerance: 2e-6
			})({ outline: patch }),
			ring: prepareFloorCoverage(ring, shoulderY, {
				normalDirection: -1,
				heightTolerance: 2e-6
			})({ outline: patch })
		});
		const first = postJoints[0], shifted = new T.Mesh(first.mesh.geometry, first.mesh.material);
		shifted.position.y = -.005;
		shifted.updateMatrixWorld(true);
		checks.postFiveMmWithdrawal = { retainedShoulderContactCount: subtractConvex(first.outline, first.neck).filter((patch) => prepareFloorCoverage([shifted], shoulderY, {
			normalDirection: 1,
			heightTolerance: 2e-6
		})({ outline: patch }).covered).length };
		const geometryChecksPassed = [
			"envelope",
			"feet",
			"king",
			"heads"
		].every((key) => checks[key].findings.length === 0) && checks.postSeats.every((row) => row.post.covered && row.ring.covered) && checks.postFiveMmWithdrawal.retainedShoulderContactCount === 0;
		if (!geometryChecksPassed) throw Error("The current shared helm failed its envelope, seat, head or actual post-shoulder/5 mm check");
		if (before.some((row) => currentHelmSnapshot(row.mesh) !== row.state || row.mesh.material !== row.material)) throw Error("The shared helm producer changed an original source");
		const result = {
			schema: "actual-current-shared-octagonal-helm-source-v1",
			group,
			side,
			roofStyle: style,
			mount,
			ringModel,
			frame: king.frame,
			king,
			heads,
			posts,
			ring,
			beams,
			post: kingMesh,
			hips,
			skin,
			walls,
			ornaments,
			postJoints,
			checks,
			geometryChecksPassed,
			sourceRefs,
			replacedSources: sourceRefs.slice(),
			originalSourcesUnchanged: true,
			sourceOwnerCount: sourceRefs.length,
			wholeAssemblyApproved: false,
			capacityApproved: false,
			unresolved: ["The incoming shaft braces, main-roof intersection and whole-house erection remain subject to the composed construction plan."]
		};
		result.shaftBoundary = planCurrentTurretShaftRoofBoundary({ compiled: result });
		result.shaftOutlineXZ = result.shaftBoundary.originalOutlineXZ;
		result.shaftOpeningBoundary = result.shaftBoundary;
		return result;
	} catch (error) {
		created.forEach((geometry) => geometry.dispose());
		group.clear();
		throw error;
	} finally {
		(/* @__PURE__ */ new Set([
			...lap.parts,
			...cross.ring.parts,
			...cross.beams,
			...ringParts,
			king?.post,
			king?.receiver
		])).forEach((part) => {
			if (part && !created.has(part.geometry)) part.geometry.dispose();
		});
	}
}
const currentHelmInstallations = /* @__PURE__ */ new WeakMap();
function planCurrentTurretShaftRoofBoundary({ compiled = null, actualHouse = null, side = "right", sourcePosts = null, sourceWalls = null, center = null, clearanceM = .001 } = {}) {
	sourcePosts ??= compiled?.posts;
	sourceWalls ??= compiled?.walls;
	center ??= compiled?.mount?.helm?.center;
	if ((!sourcePosts || !sourceWalls) && actualHouse) {
		const root = actualHouse.group ?? actualHouse, all = [];
		root.updateWorldMatrix(true, true);
		root.traverse((mesh) => {
			if (mesh.isMesh && mesh.userData.turret && mesh.userData.roof && (side === "left" ? -1 : 1) * new T.Box3().setFromObject(mesh, true).getCenter(new T.Vector3()).x > 0) all.push(mesh);
		});
		const rawPosts = all.filter((m) => m.userData.kind === "staender" && m.userData.label === "Turmständer"), floor = Math.max(...rawPosts.map((m) => m.userData.floorIdx));
		sourcePosts = rawPosts.filter((m) => m.userData.floorIdx === floor);
		sourceWalls = all.filter((m) => m.userData.kind === "gefach" && m.userData.label === "Turmwand" && m.userData.floorIdx === floor);
	}
	if (sourcePosts?.length !== 8 || sourceWalls?.length !== 8 || (/* @__PURE__ */ new Set([...sourcePosts, ...sourceWalls])).size !== 16 || clearanceM !== .001) throw Error("The shared shaft boundary requires 8 current posts, 8 walls and the authored 1 mm clearance");
	const sourceRefs = [...sourcePosts, ...sourceWalls], points = [];
	sourceRefs.forEach((mesh) => mesh.updateWorldMatrix(true, false));
	center ??= sourcePosts.reduce((sum, mesh) => {
		const c = new T.Box3().setFromObject(mesh, true).getCenter(new T.Vector3());
		return [sum[0] + c.x / 8, sum[1] + c.z / 8];
	}, [0, 0]);
	for (const mesh of sourceRefs) {
		const p = mesh.geometry?.attributes.position;
		if (!p) throw Error("The shared shaft boundary lost an actual source payload");
		for (let i = 0; i < p.count; i++) {
			const v = new T.Vector3().fromBufferAttribute(p, i).applyMatrix4(mesh.matrixWorld);
			if (!v.toArray().every(Number.isFinite)) throw Error("The shared shaft boundary has a nonfinite source vertex");
			points.push([v.x, v.z]);
		}
	}
	const planes = sourceWalls.map((sourceWall) => {
		const tangent = new T.Vector3().setFromMatrixColumn(sourceWall.matrixWorld, 0);
		tangent.y = 0;
		tangent.normalize();
		if (!tangent.lengthSq()) throw Error("The shaft wall has no actual horizontal frame direction");
		let normalXZ = [-tangent.z, tangent.x];
		const c = new T.Box3().setFromObject(sourceWall, true).getCenter(new T.Vector3());
		if (normalXZ[0] * (c.x - center[0]) + normalXZ[1] * (c.z - center[1]) < 0) normalXZ = normalXZ.map((v) => -v);
		const originalDistance = Math.max(...points.map((p) => p[0] * normalXZ[0] + p[1] * normalXZ[1]));
		return {
			sourceWall,
			normalXZ,
			originalDistance,
			distance: originalDistance + clearanceM,
			angle: Math.atan2(normalXZ[1], normalXZ[0])
		};
	}).sort((a, b) => a.angle - b.angle);
	for (let i = 0; i < 8; i++) {
		let angle = planes[(i + 1) % 8].angle - planes[i].angle;
		if (angle < 0) angle += 2 * Math.PI;
		if (Math.abs(angle - Math.PI / 4) > 1e-8) throw Error("The actual shaft wall-frame directions do not form the qualified eight-facet family");
	}
	const outline = (key) => planes.map((b, i) => {
		const a = planes[(i + 7) % 8], d = a.normalXZ[0] * b.normalXZ[1] - a.normalXZ[1] * b.normalXZ[0];
		if (!(d > 0)) throw Error("The actual shaft wall-frame boundary is degenerate");
		return [(a[key] * b.normalXZ[1] - a.normalXZ[1] * b[key]) / d, (a.normalXZ[0] * b[key] - a[key] * b.normalXZ[0]) / d];
	}), originalOutlineXZ = outline("originalDistance"), expandedOutlineXZ = outline("distance"), maximumOriginalOutsideM = Math.max(...points.flatMap((p) => planes.map((n) => p[0] * n.normalXZ[0] + p[1] * n.normalXZ[1] - n.originalDistance))), minimumExpandedClearanceM = Math.min(...points.flatMap((p) => planes.map((n) => n.distance - p[0] * n.normalXZ[0] - p[1] * n.normalXZ[1])));
	if (maximumOriginalOutsideM > 1e-12 || minimumExpandedClearanceM < clearanceM - 1e-12) throw Error("The shared eight-wall-frame boundary does not cover every actual shaft vertex");
	return {
		schema: "actual-eight-wall-frame-shaft-boundary-v1",
		sourceRefs,
		sourceMemberCount: 16,
		sourceVertexCount: points.length,
		originalOutlineXZ,
		expandedOutlineXZ,
		planes,
		clearanceM,
		maximumOriginalOutsideM,
		minimumExpandedClearanceM,
		sourceGeometry: "All 16 current Float32 post/wall vertex payloads under their actual Double poses; eight actual wall-frame directions",
		constructionAuthoring: true,
		wholeAssemblyApproved: false,
		capacityApproved: false
	};
}
function applyCurrentTurretHelm(kit, { actualHouse, side = "right", roofStyle = null, rise = null } = {}) {
	const root = actualHouse?.group ?? actualHouse;
	if (!kit?.group || root !== kit.group || !Array.isArray(kit.pickables)) throw Error("The helm installer needs its actual source BuildKit");
	root.updateWorldMatrix(true, true);
	if (!root.matrixWorld.equals(new T.Matrix4())) throw Error("The current helm must be installed in its identity-world source authoring frame");
	if (currentHelmInstallations.get(root)?.has(side)) throw Error("The current shared helm is already installed for this side");
	const result = compileCurrentTurretHelm({
		actualHouse,
		side,
		roofStyle,
		rise
	}), sources = result.replacedSources, sourceSet = new Set(sources), oldChildren = root.children.slice(), oldPickables = kit.pickables.slice(), oldReceipts = root.userData.currentTurretHelmSources, disposeNew = () => result.group.traverse((mesh) => {
		if (mesh.isMesh) mesh.geometry.dispose();
	});
	if (sourceSet.size !== sources.length || sources.some((source) => source.parent !== root) || !result.geometryChecksPassed) {
		disposeNew();
		throw Error("The complete helm source roster is not owned directly by this actual raw house");
	}
	const ownerRoles = new Map([
		...result.posts.map((m) => [m, "shaft-post"]),
		...result.ring.map((m) => [m, "shared-ring"]),
		...result.beams.map((m) => [m, "crossbeam"]),
		[result.post, "king-post"],
		...result.hips.map((m) => [m, "hip"]),
		[result.skin, "covering"],
		...result.walls.map((m) => [m, "wall-cap"]),
		...result.ornaments.map((m) => [m, "ornament"])
	]), receipt = {
		schema: "installed-current-shared-turret-helm-source-v1",
		side,
		roofStyle: result.roofStyle,
		sourceRetirementUuids: sources.map((m) => m.uuid),
		sourceOwnerCount: sources.length,
		ownerRows: result.group.children.map((mesh) => ({
			uuid: mesh.uuid,
			role: ownerRoles.get(mesh),
			kind: mesh.userData.kind,
			label: mesh.userData.label ?? null,
			a: mesh.userData.a ?? null,
			b: mesh.userData.b ?? null
		})),
		mount: {
			center: result.mount.helm.center.slice(),
			shaftRadius: result.mount.shaftRadius,
			ringBottomY: result.mount.shaftPostShoulder,
			ringTopY: result.mount.shaftRingTop,
			ringWidthM: result.mount.feet.ringWidth,
			ringDepthM: result.mount.feet.ringDepth,
			radius: result.mount.helm.radius,
			eaveY: result.mount.helm.eaveY,
			rise: result.mount.helm.rise,
			hipWidthM: result.mount.helm.hipWidth,
			hipDepthM: result.mount.helm.hipDepth,
			footInsetM: result.mount.helm.footInset,
			headRadiusM: result.mount.helm.headRadius,
			backingNormalM: result.mount.helm.backingNormal,
			envelopeThicknessM: result.mount.helm.thickness,
			sectors: 8
		},
		postHeadModel: {
			widthM: .02,
			lengthM: .03,
			depthM: .04,
			minimumShoulderM: .02,
			originalFootprintsAndFeetPreserved: true
		},
		checks: {
			envelopePassed: result.checks.envelope.findings.length === 0,
			heelSeatsPassed: result.checks.feet.findings.length === 0,
			kingFootPassed: result.checks.king.findings.length === 0,
			headsPassed: result.checks.heads.findings.length === 0,
			postShoulderPatchCount: result.checks.postSeats.length,
			postFiveMmContactCount: result.checks.postFiveMmWithdrawal.retainedShoulderContactCount
		},
		uv: {
			skinSchema: "eight-sector-eave-origin-metric-uv-v1",
			allEaveCoursesV: 0,
			worldUnitsPerMetre: 1,
			timberSchema: "current-helm-authored-beam-axis-metric-uv-v1",
			originalMaterialReferencesPreserved: true
		},
		sourceSolidsAndAppearancePreserved: true,
		originalActorsRetired: true,
		unresolved: result.unresolved.slice(),
		geometryChecksPassed: true,
		wholeAssemblyApproved: false,
		capacityApproved: false
	};
	try {
		sources.forEach((source) => root.remove(source));
		root.add(result.group);
		root.updateWorldMatrix(true, true);
		const expected = oldChildren.filter((child) => !sourceSet.has(child)).concat(result.group);
		if (root.children.length !== expected.length || expected.some((child, i) => root.children[i] !== child)) throw Error("The helm installation changed an unrelated source owner or root order");
		const pickables = [];
		root.traverse((mesh) => {
			if (mesh.isMesh && mesh.userData.kind && !mesh.userData.noPick) pickables.push(mesh);
		});
		kit.pickables.splice(0, kit.pickables.length, ...pickables);
		root.userData.currentTurretHelmSources = [...oldReceipts ?? [], receipt];
		result.group.userData.currentTurretHelmSourceReceipt = receipt;
		const installed = {
			...result,
			applied: true,
			originalSourcesUnchangedBeforeInstallation: true,
			originalSourcesUnchanged: false,
			originalSourceSolidsAndAppearancePreserved: true,
			receipt
		};
		let family = currentHelmInstallations.get(root);
		if (!family) {
			family = /* @__PURE__ */ new Map();
			currentHelmInstallations.set(root, family);
		}
		family.set(side, {
			result: installed,
			receipt
		});
		return installed;
	} catch (error) {
		root.remove(result.group);
		sources.forEach((source) => {
			if (source.parent !== root) root.add(source);
		});
		root.children.splice(0, root.children.length, ...oldChildren);
		oldChildren.forEach((child) => {
			child.parent = root;
		});
		kit.pickables.splice(0, kit.pickables.length, ...oldPickables);
		if (oldReceipts === void 0) delete root.userData.currentTurretHelmSources;
		else root.userData.currentTurretHelmSources = oldReceipts;
		root.updateWorldMatrix(true, true);
		disposeNew();
		throw error;
	}
}
function headPlans(source, options) {
	const { helm, postPlan, postRecipe } = source, { width, height, depth, relief, heelMargin, minRest } = options;
	if (!Object.values(options).every((v) => Number.isFinite(v) && v > 0)) throw new Error("Invalid helm head dimensions");
	const a = postPlan.acrossFlats / 2, [cx, cz] = helm.center;
	if (Math.abs(helm.headRadius - a) > 1e-8) throw new Error("Head datum mismatch");
	const heads = helm.hips.map(([, end], i) => {
		const theta = Math.PI / 8 + i * Math.PI / 4, u = [Math.cos(theta), Math.sin(theta)], n = [-u[1], u[0]];
		const P = (r, w) => [cx + r * u[0] + Math.fround(w) * n[0], cz + r * u[1] + Math.fround(w) * n[1]];
		const bottom = Math.fround(end[1] - helm.layerOffsets[i] - helm.hipDepth + heelMargin), top = Math.fround(bottom + height);
		const neck = rectangle(a - depth, a, -width / 2, width / 2).map(([r, w]) => P(r, w));
		const socket = rectangle(a - depth - relief, a + .002, -width / 2, width / 2).map(([r, w]) => P(r, w));
		const cut = {
			outline: ccw(socket),
			bottom,
			top
		};
		const headTop = Math.min(...[-1, 1].flatMap((s) => {
			const [x, z] = P(a, s * width / 2);
			return [i, (i + 7) % 8].map((j) => roofPlaneHeight(helm.faces[j], x, z) - helm.layerOffsets[j]);
		}));
		if (width + 2 * minRest > helm.hipWidth + 1e-9 || headTop - top < minRest - 1e-9 || postPlan.top - top < minRest - 1e-9 || bottom - postPlan.y < minRest) throw new Error("Head tenon leaves insufficient shoulder/restwood");
		const faceHalf = a * Math.tan(Math.PI / 8);
		if (width / 2 + minRest > faceHalf || depth + relief + minRest > a) throw new Error("Head socket does not fit post sector");
		return {
			index: i,
			u,
			n,
			a,
			bottom,
			top,
			neck: ccw(neck),
			cut,
			width,
			height,
			depth,
			relief,
			shoulderProfile: rectangle(-helm.hipWidth / 2, helm.hipWidth / 2, end[1] - helm.layerOffsets[i] - helm.hipDepth, Math.min(postPlan.top, Math.min(...[-1, 1].flatMap((s) => {
				const [x, z] = P(a, s * helm.hipWidth / 2);
				return [i, (i + 7) % 8].map((j) => roofPlaneHeight(helm.faces[j], x, z) - helm.layerOffsets[j]);
			}))))
		};
	});
	const cuts = [...postRecipe.cuts || [], ...heads.map((h) => h.cut)];
	for (let i = 0; i < cuts.length; i++) for (let j = i + 1; j < cuts.length; j++) if (machiningSeparation(cuts[i], cuts[j]) < minRest - 1e-9) throw new Error("Head sockets conflict or leave insufficient intervening post wood");
	return heads;
}
function addHeadTenon(base, helm, h) {
	const [cx, cz] = helm.center, positions = [], uv = [], normal = [], boundary = /* @__PURE__ */ new Map();
	const radius = h.a / Math.cos(Math.PI / 8);
	const edge = [h.index, h.index + 1].map((i) => new T.Vector2(Math.fround(cx + radius * Math.cos(i * Math.PI / 4)), Math.fround(cz + radius * Math.sin(i * Math.PI / 4))));
	const outward = new T.Vector2(edge[1].y - edge[0].y, edge[0].x - edge[1].x).normalize();
	const bits = /* @__PURE__ */ new Uint32Array(1), floats = new Float32Array(bits.buffer);
	const next = (value, direction) => {
		floats[0] = value;
		if (floats[0] === 0) return direction * 1401298464324817e-60;
		bits[0] += floats[0] > 0 === direction > 0 ? 1 : -1;
		return floats[0];
	};
	const headPoint = (v) => {
		const q = new T.Vector3(Math.fround(v.x), Math.fround(v.y), Math.fround(v.z));
		const axis = Math.abs(outward.x) >= Math.abs(outward.y) ? "x" : "z", sign = axis === "x" ? outward.x : outward.y;
		for (let i = 0; i < 4 && (q.x - edge[0].x) * outward.x + (q.z - edge[0].y) * outward.y < 0; i++) q[axis] = next(q[axis], sign);
		if ((q.x - edge[0].x) * outward.x + (q.z - edge[0].y) * outward.y < 0) throw new Error("Head shoulder cannot be stored outside receiver face");
		return q;
	};
	const key = (w, y) => `${Math.fround(w)},${Math.fround(y)}`;
	const point = (w, y, r = h.a) => {
		if (r === h.a && boundary.has(key(w, y))) return boundary.get(key(w, y)).clone();
		w = Math.fround(w);
		y = Math.fround(y);
		const v = new T.Vector3(cx + r * h.u[0] + w * h.n[0], y, cz + r * h.u[1] + w * h.n[1]);
		return r === h.a ? headPoint(v) : v;
	};
	const add = (a, b, c, want) => {
		let vs = [
			a,
			b,
			c
		], n = b.clone().sub(a).cross(c.clone().sub(a));
		if (n.lengthSq() < 1e-22) return;
		if (want && n.dot(want) < 0) {
			vs = [
				a,
				c,
				b
			];
			n.negate();
		}
		n.normalize();
		for (const p of vs) {
			positions.push(p.x, p.y, p.z);
			normal.push(n.x, n.y, n.z);
			uv.push(p.dot(new T.Vector3(...[
				h.n[0],
				0,
				h.n[1]
			])), p.y);
		}
	};
	const project = (p) => [(p.x - cx) * h.n[0] + (p.z - cz) * h.n[1], p.y];
	const p = base.attributes.position, idx = base.index, headPoints = [];
	for (let i = 0; i < (idx?.count ?? p.count); i += 3) {
		const vs = [
			0,
			1,
			2
		].map((j) => new T.Vector3().fromBufferAttribute(p, idx ? idx.getX(i + j) : i + j));
		if (vs.every((v) => Math.abs((v.x - cx) * h.u[0] + (v.z - cz) * h.u[1] - h.a) < 2e-6)) for (const v of vs) {
			const q = project(v);
			headPoints.push(q);
			boundary.set(key(...q), headPoint(v));
		}
		else add(...vs.map((v) => Math.abs((v.x - cx) * h.u[0] + (v.z - cz) * h.u[1] - h.a) < 2e-6 ? headPoint(v) : v));
	}
	const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
	const sorted = headPoints.sort((a, b) => a[0] - b[0] || a[1] - b[1]).filter((p, i, ps) => !i || Math.hypot(p[0] - ps[i - 1][0], p[1] - ps[i - 1][1]) > 1e-7);
	const half = (ps) => {
		const out = [];
		for (const p of ps) {
			while (out.length > 1 && cross(out.at(-2), out.at(-1), p) <= 1e-10) out.pop();
			out.push(p);
		}
		return out;
	};
	const outline = [...half(sorted).slice(0, -1), ...half([...sorted].reverse()).slice(0, -1)];
	if (outline.length < 3) throw new Error("Missing actual rafter head plane");
	const hole = rectangle(-h.width / 2, h.width / 2, h.bottom, h.top);
	if (Math.abs(area(intersectConvex(ccw(outline), hole)) - area(hole)) > 1e-8) throw new Error("Head tenon escapes rafter end");
	const shape = new T.Shape(outline.map((p) => new T.Vector2(...p)));
	shape.holes.push(new T.Path([...hole].reverse().map((p) => new T.Vector2(...p))));
	const cap = new T.ShapeGeometry(shape), v = cap.attributes.position, ix = cap.index;
	const outNormal = new T.Vector3(-h.u[0], 0, -h.u[1]);
	for (let i = 0; i < ix.count; i += 3) add(...[
		0,
		1,
		2
	].map((j) => point(v.getX(ix.getX(i + j)), v.getY(ix.getX(i + j)))), outNormal);
	cap.dispose();
	const root = hole.map(([w, y]) => point(w, y)), tip = hole.map(([w, y]) => point(w, y, h.a - h.depth));
	const center = root[0].clone().add(tip[2]).multiplyScalar(.5);
	const face = (vs) => {
		const want = vs.reduce((s, v) => s.add(v), new T.Vector3()).multiplyScalar(1 / vs.length).sub(center);
		add(vs[0], vs[1], vs[2], want);
		add(vs[0], vs[2], vs[3], want);
	};
	face(tip);
	for (let i = 0; i < 4; i++) face([
		root[i],
		root[(i + 1) % 4],
		tip[(i + 1) % 4],
		tip[i]
	]);
	const geometry = new T.BufferGeometry();
	geometry.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
	geometry.setAttribute("normal", new T.Float32BufferAttribute(normal, 3));
	geometry.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
	geometry.computeBoundingBox();
	geometry.computeBoundingSphere();
	return geometry;
}
function compileHelmHeadConnections(helm, feet, king, { stockFrameOrigin = null, ...options } = {}) {
	return compileSource({
		helm,
		feet,
		postPlan: king.plan,
		postRecipe: king.post.recipe,
		frameRecipes: [...king.frame.beams, ...king.frame.ring.parts].map((p) => p.recipe)
	}, {
		...DEFAULTS,
		...options
	}, stockFrameOrigin);
}
function compileSource(source, options, stockFrameOrigin = null) {
	const [x, z] = source.helm.center, ringBottom = source.feet.ring[0].floorBottom;
	if (stockFrameOrigin !== null && (!Array.isArray(stockFrameOrigin) || stockFrameOrigin.length !== 3 || stockFrameOrigin[0] !== x || stockFrameOrigin[1] !== ringBottom || stockFrameOrigin[2] !== z)) throw Error("The shared helm stock frame lost its source center or ring datum");
	const heads = headPlans(source, options), base = compileHelmFootSeats(source.helm, source.feet), hips = [];
	let post;
	try {
		for (const h of heads) hips.push(addHeadTenon(base.hips[h.index], source.helm, h));
		const recipe = structuredClone(source.postRecipe);
		recipe.cuts.push(...heads.map((h) => h.cut));
		post = stockFrameOrigin ? localHelmStock(recipe, stockFrameOrigin) : {
			...machinedStock(recipe.stocks, recipe.cuts),
			recipe
		};
		return {
			source: structuredClone(source),
			options: { ...options },
			stockFrameOrigin: stockFrameOrigin?.slice() ?? null,
			heads,
			hips,
			post,
			limitations: "Head tenons and sockets are geometric model joints; wind bracing, axial restraint, shaft bearing, fastening and sizing are not approved."
		};
	} catch (error) {
		hips.forEach((g) => g.dispose());
		post?.geometry.dispose();
		throw error;
	} finally {
		[
			base.skin,
			...base.hips,
			...base.ring
		].forEach((g) => g.dispose());
	}
}
function radialCoverage(mesh, h, center, r, direction, outline) {
	mesh.updateWorldMatrix(true, false);
	const [cx, cz] = center, frame = new T.Matrix4().set(-h.n[0], 0, -h.n[1], h.n[0] * cx + h.n[1] * cz, h.u[0], 0, h.u[1], -h.u[0] * cx - h.u[1] * cz, 0, 1, 0, 0, 0, 0, 0, 1);
	const proxy = new T.Mesh(mesh.geometry);
	proxy.matrixAutoUpdate = false;
	proxy.matrixWorld.multiplyMatrices(frame, mesh.matrixWorld);
	return prepareFloorCoverage([proxy], r, {
		heightTolerance: 2e-6,
		normalDirection: direction
	})({ outline: outline.map(([w, y]) => [-w, y]) });
}
function auditHelmHeadConnections(model, hips, post) {
	const findings = [];
	if (hips.length !== 8 || !post) return { findings: [{ kind: "helm-head-missing-member" }] };
	let expected;
	try {
		expected = compileSource(model.source, model.options, model.stockFrameOrigin ?? null);
		const same = (a, b) => {
			const x = signature(a), y = signature(b);
			return x && y && x.length === y.length && x.every((v, i) => v === y[i]);
		};
		post.updateWorldMatrix(true, false);
		if (!(!expected.stockFrameOrigin || post.matrixWorld.equals(new T.Matrix4().makeTranslation(...expected.stockFrameOrigin))) || !same(post.geometry, expected.post.geometry)) findings.push({ kind: "helm-head-post-mesh-mismatch" });
		if (verifiedMachinedStock(post).issue) findings.push({ kind: "helm-head-unverified-post" });
		for (let i = 0; i < 8; i++) if (!same(hips[i].geometry, expected.hips[i])) findings.push({
			kind: "helm-head-rafter-mesh-mismatch",
			member: i
		});
		for (const h of expected.heads) {
			const hip = hips[h.index];
			hip.updateWorldMatrix(true, false);
			post.updateWorldMatrix(true, false);
			const seatHip = prepareFloorCoverage([hip], h.bottom, {
				heightTolerance: 2e-6,
				normalDirection: -1
			})({ outline: h.neck });
			const seatPost = prepareFloorCoverage([post], h.bottom, { heightTolerance: 2e-6 })({ outline: h.neck });
			if (!seatHip.covered || !seatPost.covered) findings.push({
				kind: "helm-head-seat-missing",
				member: h.index,
				seatHip,
				seatPost
			});
			const hole = rectangle(-h.width / 2, h.width / 2, h.bottom, h.top);
			for (const outline of subtractConvex(h.shoulderProfile, hole)) {
				const a = radialCoverage(hip, h, model.source.helm.center, h.a, -1, outline), b = radialCoverage(post, h, model.source.helm.center, h.a, 1, outline);
				if (!a.covered || !b.covered) findings.push({
					kind: "helm-head-shoulder-missing",
					member: h.index,
					a,
					b
				});
			}
			const tip = radialCoverage(hip, h, model.source.helm.center, h.a - h.depth, -1, hole);
			const back = radialCoverage(post, h, model.source.helm.center, h.a - h.depth - h.relief, 1, hole);
			if (!tip.covered || !back.covered) findings.push({
				kind: "helm-head-tip-relief-invalid",
				member: h.index,
				tip,
				back
			});
		}
		return {
			findings,
			checkedJoints: 8,
			limitations: model.limitations
		};
	} catch (error) {
		return { findings: [...findings, {
			kind: "helm-head-invalid-plan",
			detail: error.message
		}] };
	} finally {
		if (expected) {
			expected.hips.forEach((g) => g.dispose());
			expected.post.geometry.dispose();
		}
	}
}

//#endregion
export { applyCurrentTurretHelm, auditHelmHeadConnections, compileCurrentTurretHelm, compileHelmHeadConnections, planCurrentTurretShaftRoofBoundary };