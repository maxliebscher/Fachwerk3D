import { BuildKit, isBuildKitBeamWorldUvGeometry, makeWallSpace } from "./kit.js";
import { boundAffineTriangleBoundarySweep } from "./machinedStock.js";
import { DECORATED_STYLES, pseudoRandom } from "../core/patterns.js";
import { addWindow, computeWindowRect } from "./openings.js";
import { panelWithHoles, placePattern } from "./walls.js";
import { ROOF_BIBER_OUTER_RELIEF_M, buildGableWall, dormerRidgeCover, effectiveOutline, gableOutline, roofYAt } from "./roof.js";
import { createSynchronousRoofProfileStock } from "./roofEndAssembly.js";
import { createDormerSidePanelGeometry } from "./dormerSidePanelSurface.js";
import * as THREE from "three";

//#region ../src/gen/roofExtras.js
function alignDormerCheekBrace(mesh) {
	if (!mesh?.matrixAutoUpdate) return;
	const { a, b } = mesh.userData;
	if (a[0] !== b[0]) return;
	mesh.updateMatrix();
	const from = mesh.matrix;
	const currentWidth = new THREE.Vector3().setFromMatrixColumn(from, 2).normalize();
	if (currentWidth.z === 0 && Math.abs(currentWidth.x) === 1) return;
	const normalSign = Math.sign(from.elements[8]);
	if (!normalSign) return;
	const width = new THREE.Vector3(normalSign, 0, 0);
	const along = new THREE.Vector3(...b).sub(new THREE.Vector3(...a)).normalize();
	const aligned = new THREE.Matrix4().makeBasis(along, width.clone().cross(along), width).scale(mesh.scale).setPosition(mesh.position);
	const { attributes, index } = mesh.geometry;
	const bound = boundAffineTriangleBoundarySweep(attributes.position.array, index?.array ?? null, [from.toArray()], aligned.toArray());
	if (!(bound.maximumWorldVertexErrorUpperBoundM <= 1e-12 && bound.sweptBoundaryUpperBoundM3 <= 1e-9)) return;
	mesh.matrixAutoUpdate = false;
	mesh.matrix.copy(aligned);
	mesh.matrixWorldNeedsUpdate = true;
}
function dormerFacadeWidth(cfg, bayW, roofW) {
	return Math.max(bayW, Math.min(parseFloat(cfg.dormerW) * bayW, roofW / 3));
}
function fitDormerWindowBay(rect, center, posts, jambWidth, postWidth, lowerRailY) {
	const side = Math.sign(rect.wX + rect.wW / 2 - center);
	const nearest = (direction) => posts.filter((row) => direction * (row.axisXM - center) > jambWidth).sort((a, b) => Math.abs(a.axisXM - center) - Math.abs(b.axisXM - center))[0];
	const post = nearest(side);
	if (!post) return false;
	const clearance = 25e-5;
	const inner = center + side * (jambWidth + clearance);
	const outer = post.axisXM - side * ((postWidth + jambWidth) / 2 + clearance);
	const width = side * (outer - inner);
	if (width <= 2 * jambWidth || rect.wW <= width) return false;
	rect.wX = Math.min(inner, outer);
	rect.wW = width;
	const opposite = nearest(-side);
	const headerBottom = lowerRailY - jambWidth / 2;
	if (opposite && headerBottom > rect.wY + 2 * jambWidth && headerBottom < rect.wY + rect.wH) {
		rect.wH = headerBottom - rect.wY;
		return { headerPostAxes: [opposite.axisXM, post.axisXM].sort((a, b) => a - b) };
	}
	return { headerPostAxes: null };
}
function dormerCoverHeight(slope, rest = .04, lath = .03, reserve = .005) {
	return (rest + lath) * Math.hypot(1, slope) + reserve;
}
function dormerBattenCourses(halfWidth, scale, width = .05, maxSpacing = .15) {
	const run = halfWidth * scale - width;
	const count = Math.ceil(run / maxSpacing) + 1;
	return {
		count,
		spacing: run / (count - 1)
	};
}
function dormerCoverUnderside(source, pose) {
	const shape = source.geometry, triangles = shape.index, count = triangles?.count ?? shape.attributes.position.count;
	if (!count || count % 3 || !shape.attributes.uv || !(source.userData.roofOuterSurfaceReliefM > 0)) throw Error("A dormer tile underside needs the finished covering profile and a positive relief");
	const g = new THREE.BufferGeometry(), indices = [];
	g.setAttribute("position", shape.attributes.position.clone());
	g.setAttribute("uv", shape.attributes.uv.clone());
	for (let i = 0; i < count; i += 3) indices.push(triangles?.getX(i) ?? i, triangles?.getX(i + 2) ?? i + 2, triangles?.getX(i + 1) ?? i + 1);
	g.setIndex(indices);
	g.computeVertexNormals();
	const mesh = new THREE.Mesh(g, source.material);
	mesh.name = (source.name || source.uuid) + "-tile-underside";
	mesh.matrixAutoUpdate = false;
	mesh.matrix.copy(pose);
	mesh.updateMatrixWorld(true);
	mesh.userData = {
		kind: "schalung",
		label: "Zwerchhaus-Dachunterseite",
		roof: true,
		dormer: true,
		noPick: true,
		roofLayerRole: "covering-inner-face",
		roofGeometryRepresentation: "paired-open-surfaces",
		roofCoverSourceUuid: source.uuid,
		roofOuterSurfaceReliefM: source.userData.roofOuterSurfaceReliefM
	};
	mesh.castShadow = source.castShadow;
	mesh.receiveShadow = source.receiveShadow;
	return mesh;
}
function frameDormerPreview(house) {
	if (!house.constructionRawPreview || house.cfgNorm.dormShape !== "sattel" || !house.cfgNorm.hasDormer) return;
	const group = house.group, parts = group.children.filter((m) => m.isMesh && m.userData.dormer);
	if (parts.some((m) => m.userData.kind === "dachlatte")) return;
	const rakes = parts.filter((m) => m.userData.gableWall && m.userData.kind === "ortgang");
	const cover = parts.filter((m) => m.userData.roofLayerRole === "covering-outer-face");
	const plate = parts.find((m) => m.userData.label === "Zwerchhaus-Rähm");
	const posts = parts.filter((m) => m.userData.label === "Zwerchhaus-Eckstaender");
	if (rakes.length !== 2 || cover.length !== 2 || posts.length !== 4 || !plate) return;
	const box = (m) => new THREE.Box3().setFromObject(m, true);
	const bounds = box(cover[0]).union(box(cover[1])), half = bounds.max.x;
	const slope = (bounds.max.y - bounds.min.y) / half, scale = Math.hypot(1, slope);
	const { count, spacing } = dormerBattenCourses(half, scale);
	const depth = house.dims.timber * .97 * scale, seat = box(plate).max.y;
	const top = bounds.max.y - .03 * scale, foot = top - slope * half;
	const rearPost = posts.map(box).sort((a, b) => a.min.z - b.min.z)[0], front = box(rakes[0]);
	const host = group.children.find((m) => m.userData.gableWall && !m.userData.dormer && !m.userData.backGable && m.userData.label === "Giebelfläche");
	if (!host || !(slope > 0 && foot > seat && top - depth > seat && count > 1)) return;
	const rearStart = Math.max(box(host).max.z, rearPost.min.z), rearEnd = rearStart + (front.max.z - front.min.z);
	if (rearEnd >= front.min.z || rearStart >= rearPost.max.z) return;
	const kit = new BuildKit(), material = rakes[0].material;
	const data = {
		roof: true,
		dormer: true,
		noPick: true
	};
	for (const side of [-1, 1]) {
		const outline = [
			[0, top],
			[side * half, foot],
			[side * half, seat],
			[side * (top - depth - seat) / slope, seat],
			[0, top - depth]
		];
		if (side > 0) outline.reverse();
		for (const [z0, z1] of [[rearStart, rearEnd], [front.min.z, front.max.z]]) {
			const z = (z0 + z1) / 2;
			kit.add(createSynchronousRoofProfileStock({
				outline,
				z0,
				z1,
				material,
				axis: [[
					0,
					top,
					z
				], [
					side * half,
					foot,
					z
				]],
				data: {
					...data,
					kind: "sparren",
					label: "Zwerchhaus-Sparren"
				}
			}));
		}
		const normal = [
			side * slope / scale,
			1 / scale,
			0
		];
		for (let i = 0; i < count; i++) {
			const station = Math.max(.03 * slope, Math.min(i * spacing, (count - 1) * spacing - .09 * scale)) + .025;
			const x = side * (half - station / scale) + normal[0] * .015, y = foot + slope * station / scale + normal[1] * .015;
			kit.beam([
				x,
				y,
				rearStart
			], [
				x,
				y,
				bounds.max.z
			], .05, .03, material, {
				...data,
				kind: "dachlatte",
				label: "Zwerchhaus-Latte"
			}, normal);
		}
	}
	for (const m of cover) {
		if (m.userData.roofOuterSurfaceReliefM > 0) group.add(dormerCoverUnderside(m, m.matrix));
		m.position.y += (m.userData.roofOuterSurfaceReliefM ?? 0) * scale;
		m.updateMatrix();
	}
	for (const m of rakes) {
		m.removeFromParent();
		if (isBuildKitBeamWorldUvGeometry(m.geometry)) m.geometry.dispose();
	}
	house.pickables = house.pickables.filter((m) => !rakes.includes(m));
	group.add(...kit.group.children);
	group.updateMatrixWorld(true);
}
function buildDormer(o) {
	const { kit, mats, timber: t, cfg, roofBaseY, roofD, bayW } = o;
	const dW = dormerFacadeWidth(cfg, bayW, o.roofW);
	const xC = 0;
	const mainPeak = o.mainOutline.kind === "schau" ? o.mainOutline.gh : o.mainOutline.peak;
	let dH = Math.max(t * 3, mainPeak * parseFloat(cfg.dormerH));
	let outline = gableOutline(cfg.dormShape, dW, parseFloat(cfg.dormPitch), parseInt(cfg.dormSteps), parseFloat(cfg.dormStepH));
	{
		const mainRidgeY = o.roofBaseY + mainPeak;
		const over = o.roofBaseY + dH + outline.peak - (mainRidgeY - .5);
		if (over > 0) {
			dH = Math.max(t * 3, dH - over);
			if (o.roofBaseY + dH + outline.peak > mainRidgeY - .5) {
				const maxPeak = Math.max(.6, mainRidgeY - .5 - o.roofBaseY - dH);
				outline = gableOutline(cfg.dormShape, dW, maxPeak / (dW / 2), parseInt(cfg.dormSteps), parseFloat(cfg.dormStepH));
			}
		}
	}
	const roofDatumLiftM = cfg.__dormerRoofDatumLiftM == null ? 0 : Number(cfg.__dormerRoofDatumLiftM);
	if (!Number.isFinite(roofDatumLiftM) || roofDatumLiftM < 0) throw new Error("Invalid isolated dormer roof datum lift");
	dH += roofDatumLiftM;
	const roofCoverRiseM = cfg.__dormerRoofCoverRiseM == null ? 0 : Number(cfg.__dormerRoofCoverRiseM);
	if (!Number.isFinite(roofCoverRiseM) || roofCoverRiseM < 0) throw new Error("Invalid isolated dormer cover build-up");
	const proj = .62;
	const zWall = roofD / 2;
	const zFront = zWall + proj;
	const yBase = roofBaseY;
	for (const dx of [
		-dW / 2 + t,
		0,
		dW / 2 - t
	]) kit.beam([
		xC + dx,
		yBase - t * .62,
		zWall - 1.15
	], [
		xC + dx,
		yBase - t * .62,
		zFront + .05
	], t * .85, t * 1.15, mats.timber, {
		kind: "kragbalken",
		label: "Zwerchhaus-Kragbalken",
		dormer: true,
		noPick: dx !== 0
	});
	const wallZ = zWall - (o.roofOver ?? .3);
	const wallY = yBase - (o.corniceH ?? .4) - .06;
	for (const dx of [
		-dW / 2 + t,
		0,
		dW / 2 - t
	]) kit.beam([
		xC + dx,
		wallY,
		wallZ
	], [
		xC + dx,
		yBase + .02,
		zFront - t * .4
	], t * .8, t * 1, mats.timber, {
		kind: "knagge",
		label: "Zwerchhaus-Knagge",
		dormer: true
	}, [
		1,
		0,
		0
	]);
	const space = makeWallSpace([
		xC - dW / 2,
		yBase,
		zFront
	], [
		1,
		0,
		0
	], [
		0,
		0,
		1
	]);
	const bays = Math.max(1, Math.round(dW / bayW));
	const bw = dW / bays;
	kit.beam(space.toWorld(0, t / 2, 0), space.toWorld(dW, t / 2, 0), t, t, mats.timber, {
		kind: "schwelle",
		label: "Zwerchhaus-Schwelle",
		dormer: true
	});
	kit.beam(space.toWorld(0, dH - t / 2, 0), space.toWorld(dW, dH - t / 2, 0), t, t, mats.timber, {
		kind: "raehm",
		label: "Zwerchhaus-Rähm",
		dormer: true
	});
	const innerH = dH - 2 * t;
	const win = {
		...o.winBase,
		seedBase: 91.7
	};
	const drawWin = cfg.dormWin && !DECORATED_STYLES.includes(cfg.dormStyle);
	for (let i = 0; i <= bays; i++) kit.beam(space.toWorld(i * dW / bays, t, 0), space.toWorld(i * dW / bays, dH - t, 0), t, t, mats.timber, {
		kind: "staender",
		dormer: true,
		noPick: i > 0 && i < bays
	});
	for (let i = 0; i < bays; i++) {
		const cl = i * bw;
		let winRect = null, winParams = null;
		if (drawWin && pseudoRandom(i * 3.3, 8) < win.dens) {
			winParams = {
				cl,
				cw: bw,
				yBot: t,
				zoneH: innerH,
				timber: t,
				mats,
				win,
				wallId: "dormer",
				floorIdx: 99,
				bay: i,
				seed: 400 + i * 13
			};
			winRect = computeWindowRect(winParams);
			winParams.rect = winRect;
		}
		panelWithHoles(kit, space, {
			cl,
			yBot: t,
			cw: bw,
			h: innerH,
			depth: t * .62,
			mat: mats.dormerPlaster || mats.plaster,
			holes: winRect ? [winRect] : [],
			data: {
				kind: "gefach",
				label: "Zwerchhaus",
				dormer: true
			}
		});
		if (cfg.dormStyle !== "skelett") placePattern(kit, space, cfg.dormStyle === "hessenmann" ? "wilder_mann" : cfg.dormStyle, cl, t, bw, innerH, t, t * .96, mats, {
			wallId: "dormer",
			floorIdx: 99,
			bay: i
		});
		if (winParams) addWindow(kit, space, winParams);
	}
	{
		const zBackW = zWall - .02;
		const sidePanelMaterial = (mats.dormerPlaster || mats.plaster).clone();
		sidePanelMaterial.side = THREE.DoubleSide;
		const frontStubs = kit.group.children.filter((mesh) => mesh.userData.kind === "stichbalken" && mesh.userData.floorIdx === cfg.floors.length - 1 && !mesh.userData.oriel && !mesh.userData.turret && mesh.userData.a?.[2] > 0 && mesh.userData.b?.[2] > 0);
		const centerHasReceiver = frontStubs.some((mesh) => Math.abs(mesh.userData.a[0] - xC) < 1e-7);
		const headerDatum = frontStubs.length && !centerHasReceiver ? Math.max(...frontStubs.map((mesh) => new THREE.Box3().setFromObject(mesh, true).max.y)) : null;
		for (const sx of [-1, 1]) {
			const x0 = xC + sx * (dW / 2 - .01);
			const sidePanel = createDormerSidePanelGeometry(x0, [
				[yBase, zBackW],
				[yBase, zFront],
				[yBase + dH, zFront],
				[yBase + dH, zBackW]
			], sx);
			const panelMesh = new THREE.Mesh(sidePanel, sidePanelMaterial);
			if (headerDatum !== null && Math.abs(headerDatum - yBase) < 1e-7) {
				const p = sidePanel.attributes.position;
				panelMesh.position.y = headerDatum;
				panelMesh.scale.y = p.getY(2) - headerDatum;
				for (let i = 0; i < p.count; i++) p.setY(i, i < 2 ? 0 : 1);
				sidePanel.computeBoundingBox();
				sidePanel.computeBoundingSphere();
			}
			kit.add(panelMesh, {
				kind: "gefach",
				label: "Zwerchhaus-Wange",
				dormer: true,
				noPick: true
			});
			const zF2 = zFront - t * .4, zB2 = zBackW + t * .4;
			for (const yy of [yBase + t * .5, yBase + dH - t * .5]) kit.beam([
				x0,
				yy,
				zB2
			], [
				x0,
				yy,
				zF2
			], t * .8, t * .8, mats.timber, {
				kind: yy < yBase + dH / 2 ? "schwelle" : "raehm",
				label: "Zwerchhaus-Wange",
				dormer: true,
				noPick: true
			});
			for (const zz of [zF2, zB2]) kit.beam([
				x0,
				yBase,
				zz
			], [
				x0,
				yBase + dH,
				zz
			], t * .85, t * .85, mats.timber, {
				kind: "staender",
				label: "Zwerchhaus-Eckstaender",
				dormer: true,
				noPick: zz !== zF2
			});
			const yM = yBase + dH * .5;
			kit.beam([
				x0,
				yM,
				zB2
			], [
				x0,
				yM,
				zF2
			], t * .7, t * .7, mats.timber, {
				kind: "riegel",
				label: "Zwerchhaus-Wange",
				dormer: true,
				noPick: true
			});
			alignDormerCheekBrace(kit.beam([
				x0,
				yBase + t * .6,
				zB2 + t * .4
			], [
				x0,
				yM - t * .4,
				zF2 - t * .4
			], t * .6, t * .65, mats.timber, {
				kind: "strebe",
				label: "Zwerchhaus-Wange",
				dormer: true,
				noPick: true
			}));
		}
	}
	const beforeG = kit.group.children.length;
	buildGableWall({
		kit,
		mats,
		timber: t,
		xLeft: xC - dW / 2,
		bw: dW,
		yBase: yBase + dH,
		z: zFront - t * .31,
		outward: 1,
		outline,
		dormerFrontTruss: true,
		fitWindowBay: fitDormerWindowBay,
		gable: {
			shape: cfg.dormShape,
			style: cfg.dormGable,
			tiers: cfg.dormTiers,
			bgMat: mats.dormerPlaster || mats.plaster
		},
		baseCellW: bayW,
		windows: {
			...win,
			dens: win.dens * .5
		},
		floorIdx: 99,
		timberColor: o.timberColor
	});
	for (let bi = beforeG; bi < kit.group.children.length; bi++) kit.group.children[bi].userData.dormer = true;
	if (outline.kind !== "schau" && outline.peak > .1) {
		const zRoofFront = zFront + .1;
		const depth = 1.37;
		const zRoofBack = zFront - depth;
		const yG = yBase + dH;
		const saddle = cfg.dormShape === "sattel" && !roofDatumLiftM && !roofCoverRiseM;
		const slope = outline.peak / (dW / 2);
		const rise = saddle ? dormerCoverHeight(slope) : .05;
		const relief = saddle ? ROOF_BIBER_OUTER_RELIEF_M : 0;
		const reliefY = relief * Math.hypot(1, slope);
		const pts = outline.pts;
		const chainR = [pts[1]];
		for (let i = 2; i < pts.length && pts[i][1] > chainR[chainR.length - 1][1]; i++) chainR.push(pts[i]);
		const chainL = [pts[0]];
		for (let i = pts.length - 1; i >= 2 && pts[i][1] > chainL[chainL.length - 1][1]; i--) chainL.push(pts[i]);
		const strip = (a, b, side) => {
			const g = new THREE.BufferGeometry();
			const ax = xC - dW / 2 + a[0], ay = yG + a[1] + rise;
			const bx = xC - dW / 2 + b[0], by = yG + b[1] + rise;
			const v = [
				ax,
				ay,
				zRoofFront,
				ax,
				ay,
				zRoofBack,
				bx,
				by,
				zRoofBack,
				bx,
				by,
				zRoofFront
			];
			g.setAttribute("position", new THREE.Float32BufferAttribute(v, 3));
			g.setIndex(side > 0 ? [
				0,
				1,
				2,
				0,
				2,
				3
			] : [
				0,
				2,
				1,
				0,
				3,
				2
			]);
			g.computeVertexNormals();
			const slopeLen = Math.hypot(bx - ax, by - ay);
			g.setAttribute("uv", new THREE.Float32BufferAttribute([
				0,
				0,
				zRoofFront - zRoofBack,
				0,
				zRoofFront - zRoofBack,
				slopeLen,
				0,
				slopeLen
			], 2));
			if (roofDatumLiftM > 0 && roofCoverRiseM > 0) {
				kit.add(new THREE.Mesh(g, mats.planks), {
					kind: "schalung",
					label: "Zwerchhaus-Dachschalung",
					dormer: true,
					roof: true,
					noPick: true,
					trialSurfaceOnly: true
				});
				const cover = g.clone();
				cover.translate(0, roofCoverRiseM, 0);
				kit.add(new THREE.Mesh(cover, mats.roofTile), {
					kind: "ziegel",
					label: "Zwerchhaus-Dach",
					dormer: true,
					roof: true,
					noPick: true,
					measuredCoverRiseM: roofCoverRiseM
				});
			} else kit.add(new THREE.Mesh(g, mats.roofTile), {
				kind: "ziegel",
				label: "Zwerchhaus-Dach",
				dormer: true,
				roof: true,
				noPick: true,
				roofLayerRole: "covering-outer-face",
				roofOuterSurfaceReliefM: relief,
				...relief ? { roofGeometryRepresentation: "paired-open-surfaces" } : {}
			});
		};
		for (let i = 0; i < chainR.length - 1; i++) strip(chainR[i], chainR[i + 1], 1);
		for (let i = 0; i < chainL.length - 1; i++) strip(chainL[i], chainL[i + 1], -1);
		const topR = chainR[chainR.length - 1], topL = chainL[chainL.length - 1];
		if (Math.abs(topR[0] - topL[0]) > .05) {
			const g = new THREE.BufferGeometry();
			const y = yG + topR[1] + .06;
			const x0 = xC - dW / 2 + Math.min(topL[0], topR[0]), x1 = xC - dW / 2 + Math.max(topL[0], topR[0]);
			g.setAttribute("position", new THREE.Float32BufferAttribute([
				x0,
				y,
				zRoofFront,
				x1,
				y,
				zRoofFront,
				x1,
				y,
				zRoofBack,
				x0,
				y,
				zRoofBack
			], 3));
			g.setIndex([
				0,
				1,
				2,
				0,
				2,
				3
			]);
			g.computeVertexNormals();
			g.setAttribute("uv", new THREE.Float32BufferAttribute([
				0,
				0,
				x1 - x0,
				0,
				x1 - x0,
				depth,
				0,
				depth
			], 2));
			kit.add(new THREE.Mesh(g, mats.roofTile), {
				kind: "ziegel",
				label: "Zwerchhaus-Dach",
				dormer: true,
				roof: true,
				noPick: true
			});
		} else if (!(roofDatumLiftM > 0 && roofCoverRiseM > 0)) {
			const bedY = yG + outline.peak + rise - .02;
			kit.add(dormerRidgeCover(xC, bedY, zRoofBack, zRoofFront, mats.ridge));
			if (saddle) {
				const edgeY = yG + rise + reliefY, depth = .09 * Math.hypot(1, slope);
				for (const side of [-1, 1]) {
					const x = xC + side * dW / 2, z = Math.fround(zRoofFront);
					const outline = [
						[xC, bedY],
						[xC + side * (.02 + reliefY) / slope, bedY],
						[x, edgeY],
						[x, edgeY - depth],
						[xC, bedY + .02 + reliefY - depth]
					];
					if (side > 0) outline.reverse();
					kit.add(createSynchronousRoofProfileStock({
						outline,
						z0: z,
						z1: z + .035,
						material: mats.timberDark,
						axis: [[
							xC,
							bedY + .02 + reliefY,
							z
						], [
							x,
							edgeY,
							z
						]],
						data: {
							kind: "ortgang",
							label: "Zwerchhaus-Windbrett",
							dormer: true,
							roof: true,
							noPick: true
						}
					}));
				}
			}
		}
	}
}
function planGauben(o) {
	const { cfg, xCenter, bw, yBase } = o;
	const count = parseInt(cfg.sideDormerCount) || 0;
	if (!count) return [];
	const type = cfg.sideDormerStyle;
	const half = bw / 2;
	const outline = effectiveOutline(o.outline, bw);
	const peak = outline.peak;
	const duAtHeight = (yTarget) => {
		let lo = 0, hi = half;
		for (let i = 0; i < 24; i++) {
			const mid = (lo + hi) / 2;
			if (roofYAt(outline, bw, half + mid) >= yTarget) lo = mid;
			else hi = mid;
		}
		return (lo + hi) / 2;
	};
	const localSlope = (du) => {
		const e = .03;
		const y1 = roofYAt(outline, bw, half + Math.max(0, du - e));
		const y2 = roofYAt(outline, bw, half + du + e);
		return Math.max(.25, (y1 - y2) / (2 * e));
	};
	const gW = 1, gH = .85;
	const shiftX = (parseInt(cfg.sideDormerX) || 0) * .0115;
	const walmZone = outline.kind === "walmed" ? (outline.gh - outline.cutY) / outline.gh * half * .9 + .5 : .3;
	const gaubenH = Math.min(gH, Math.max(.5, peak * .7 - .7));
	const zInset = o.outline.kind === "schau" ? .35 : 0;
	const zwerch = cfg.hasDormer ? 1.7 : 0;
	const zF2 = o.zFront - zInset - zwerch, zB2 = o.zBack + zInset;
	const usable = zF2 - zB2 - 2 * walmZone;
	const maxCount = Math.max(0, Math.floor((usable + 1.5) / 2.5));
	const nG = Math.min(count, maxCount);
	if (nG <= 0 || zF2 - zB2 < gW + 2 * walmZone) return [];
	const out = [];
	for (const side of [-1, 1]) for (let i = 0; i < nG; i++) {
		const z0 = zB2 + walmZone + gW / 2, z1 = zF2 - walmZone - gW / 2;
		const zPos = nG === 1 ? (z0 + z1) / 2 : z1 - i / Math.max(1, nG - 1) * (z1 - z0);
		const yRel = peak * .3;
		const du = duAtHeight(yRel);
		const kneeDelta = outline.kind === "mansard" ? Math.max(.4, du + shiftX - (half - outline.steep) - .18) : Infinity;
		const slope = localSlope(du);
		const dMax = Math.max(.5, Math.min(du + shiftX - .3, kneeDelta));
		const peakH0 = type === "dreieck" ? gW * .5 : type === "walm" || type === "rund" ? gW * .36 : 0;
		const gHlimit = type === "schlepp" ? slope * .55 * dMax - .06 : slope * dMax - peakH0 - .18;
		const gH = Math.max(.4, Math.min(gaubenH, gHlimit));
		const dEnd = type === "fledermaus" ? Math.min(dMax, Math.max(1, gH / Math.max(.3, slope) * 1.5)) : type === "schlepp" ? Math.min(dMax, gH / Math.max(.15, slope * .55)) : Math.min(dMax, (gH + peakH0) / Math.max(.3, slope));
		out.push({
			side,
			z: zPos,
			xFoot: xCenter + side * (du + shiftX),
			yFoot: yBase + yRel,
			slope,
			gW,
			gH,
			du,
			dEnd,
			peakH0
		});
	}
	return out;
}
function gaubenRoofHoles(plan, half, ridgeH, ridgeExt = .09) {
	const f = Math.hypot(1, ridgeH / Math.max(.01, half));
	return plan.map((g) => {
		const wallD = g.gW * .95;
		const dhTop = Math.max(.15, g.du - g.dEnd * .92);
		return {
			side: g.side,
			z0: g.z - wallD / 2 - .06,
			z1: g.z + wallD / 2 + .06,
			s0: ridgeExt + dhTop * f,
			s1: ridgeExt + g.du * f
		};
	});
}
function buildGauben(o) {
	const { kit, mats, timber: t, cfg } = o;
	const type = cfg.sideDormerStyle;
	for (const g of planGauben(o)) buildOneGaube(kit, mats, t, type, g, o, cfg);
}
function buildOneGaube(kit, mats, t, type, plan, o, cfg) {
	const { xFoot, yFoot, z, side, slope, gW, gH, dEnd: dPlan, peakH0 } = plan;
	const dirIn = -side;
	const X = (delta) => xFoot + dirIn * delta;
	const roofY = (delta) => yFoot + slope * delta;
	const wallD = gW * .95;
	const topY = yFoot + gH;
	const roofMat = mats.roofTile;
	const wallMat = mats.dormerPlaster || mats.plaster;
	const nLen = Math.hypot(slope, 1);
	const nx = dirIn * slope / nLen, ny = -1 / nLen;
	const DEEP = .14;
	const gD = o.zFront - o.zBack;
	const nGesp2 = Math.max(2, Math.round(gD / .85));
	const rafterZ = [];
	for (let i2 = 0; i2 <= nGesp2; i2++) rafterZ.push(o.zBack + i2 * gD / nGesp2);
	const zLeft = [...rafterZ].reverse().find((zz) => zz < z - wallD / 2 - .02);
	const zRight = rafterZ.find((zz) => zz > z + wallD / 2 + .02);
	const wA = zLeft ?? z - wallD / 2 - .42;
	const wB = zRight ?? z + wallD / 2 + .42;
	const mkWechsel = (delta, label, noPick) => {
		const bx = X(delta) + nx * DEEP, by = roofY(delta) + ny * DEEP;
		kit.beam([
			bx,
			by,
			wA
		], [
			bx,
			by,
			wB
		], .075, .13, mats.timber, {
			kind: "wechsel",
			label,
			roof: true,
			noPick
		});
	};
	mkWechsel(-.1, "Unterer Wechsel", false);
	const hasFront2 = type !== "fledermaus";
	for (const dz of hasFront2 ? [-wallD / 2, wallD / 2] : []) {
		const fx0 = X(-.1) + nx * DEEP, fy0 = roofY(-.1) + ny * DEEP;
		kit.beam([
			fx0,
			fy0,
			z + dz
		], [
			xFoot + dirIn * .03,
			topY,
			z + dz
		], .07, .07, mats.timber, {
			kind: "staender",
			label: "Gaubenwange",
			roof: true,
			noPick: true
		});
	}
	if (hasFront2) kit.beam([
		xFoot + dirIn * .05,
		topY - .06,
		z - wallD / 2 - .02
	], [
		xFoot + dirIn * .05,
		topY - .06,
		z + wallD / 2 + .02
	], .08, .09, mats.timber, {
		kind: "gaubenpfette",
		roof: true
	});
	if (hasFront2) {
		kit.box(xFoot, (yFoot - .3 + topY) / 2, z, .09, gH + .3, wallD, wallMat, {
			kind: "gefach",
			label: "Gaube",
			roof: true
		});
		kit.box(xFoot - dirIn * .05, yFoot + gH * .52, z, .03, gH * .52, wallD * .55, mats.glass, {
			kind: "fenster",
			label: "Gaubenfenster",
			roof: true,
			noShadow: true
		});
		const fxo = xFoot - dirIn * .06;
		for (const dz of [-wallD * .29, wallD * .29]) kit.beam([
			fxo,
			yFoot + gH * .2,
			z + dz
		], [
			fxo,
			yFoot + gH * .84,
			z + dz
		], .05, .05, mats.timber, {
			kind: "fenster",
			noPick: true,
			roof: true
		});
		for (const yy of [yFoot + gH * .2, yFoot + gH * .84]) kit.beam([
			fxo,
			yy,
			z - wallD * .31
		], [
			fxo,
			yy,
			z + wallD * .31
		], .05, .05, mats.timber, {
			kind: "fenster",
			noPick: true,
			roof: true
		});
	}
	const face = (pts, mat, data) => {
		const pos = [], uv = [];
		const push = (p2) => {
			pos.push(p2[0], p2[1], p2[2]);
			uv.push(p2[2], Math.hypot(p2[0] - xFoot, p2[1] - yFoot));
		};
		for (let i2 = 1; i2 < pts.length - 1; i2++) {
			push(pts[0]);
			push(pts[i2]);
			push(pts[i2 + 1]);
			push(pts[0]);
			push(pts[i2 + 1]);
			push(pts[i2]);
		}
		const g = new THREE.BufferGeometry();
		g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
		g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
		g.computeVertexNormals();
		kit.add(new THREE.Mesh(g, mat), data);
	};
	const wange = (dz, ridgeFn, dEnd) => {
		const N = 6, top = [], bot = [];
		for (let i2 = 0; i2 <= N; i2++) {
			const dd = dEnd * i2 / N;
			top.push([
				X(dd),
				ridgeFn(dd),
				z + dz
			]);
			bot.push([
				X(dd),
				roofY(dd) - .3,
				z + dz
			]);
		}
		face(top.concat(bot.reverse()), roofMat, {
			kind: "ziegel",
			label: "Gaubenwange",
			roof: true,
			noPick: true
		});
	};
	if (type === "fledermaus") {
		const spanZ = wallD * 1.6 + 1.2;
		const runD = dPlan;
		const nu = 16, nv = 10;
		const buckel = (dz2, dd2) => {
			const ru = Math.min(1, Math.abs(dz2) / (spanZ / 2));
			const rv = Math.min(1, Math.max(0, dd2 / runD));
			const fu = .5 + .5 * Math.cos(Math.PI * ru);
			const fv = Math.pow(.5 + .5 * Math.cos(Math.PI * rv), .7);
			return gH * fu * fv;
		};
		const P = (iu, iv) => {
			const u = iu / nu, v = iv / nv;
			const dz = (u - .5) * spanZ;
			const dd = v * runD;
			return [
				X(dd),
				roofY(dd) + .05 + buckel(dz, dd),
				z + dz
			];
		};
		const pos = [], uv = [];
		const push = (p2) => {
			pos.push(p2[0], p2[1], p2[2]);
			uv.push(p2[2] * .9, p2[0] * .9 + p2[1] * .5);
		};
		for (let iu = 0; iu < nu; iu++) for (let iv = 0; iv < nv; iv++) {
			const a = P(iu, iv), b = P(iu + 1, iv), c2 = P(iu + 1, iv + 1), d2 = P(iu, iv + 1);
			push(a);
			push(b);
			push(c2);
			push(a);
			push(c2);
			push(d2);
			push(a);
			push(c2);
			push(b);
			push(a);
			push(d2);
			push(c2);
		}
		const g = new THREE.BufferGeometry();
		g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
		g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
		g.computeVertexNormals();
		kit.add(new THREE.Mesh(g, roofMat), {
			kind: "ziegel",
			label: "Fledermausgaube",
			roof: true,
			noPick: true
		});
		{
			const nF = 24, posF = [], uvF = [];
			const xF = xFoot - dirIn * .01;
			const pushF = (p2) => {
				posF.push(p2[0], p2[1], p2[2]);
				uvF.push(p2[2] * .8, p2[1] * .8);
			};
			for (let i2 = 0; i2 < nF; i2++) {
				const dzA = (i2 / nF - .5) * spanZ, dzB = ((i2 + 1) / nF - .5) * spanZ;
				if (buckel(dzA, 0) < .06 && buckel(dzB, 0) < .06) continue;
				const yA = roofY(0) + .05 + buckel(dzA, 0), yB = roofY(0) + .05 + buckel(dzB, 0);
				const yLo = roofY(0) + .04;
				const a = [
					xF,
					yLo,
					z + dzA
				], b = [
					xF,
					yLo,
					z + dzB
				], c3 = [
					xF,
					yB,
					z + dzB
				], d3 = [
					xF,
					yA,
					z + dzA
				];
				pushF(a);
				pushF(b);
				pushF(c3);
				pushF(a);
				pushF(c3);
				pushF(d3);
				pushF(a);
				pushF(c3);
				pushF(b);
				pushF(a);
				pushF(d3);
				pushF(c3);
			}
			const gF = new THREE.BufferGeometry();
			gF.setAttribute("position", new THREE.Float32BufferAttribute(posF, 3));
			gF.setAttribute("uv", new THREE.Float32BufferAttribute(uvF, 2));
			gF.computeVertexNormals();
			kit.add(new THREE.Mesh(gF, wallMat), {
				kind: "gefach",
				label: "Fledermaus-Stirn",
				roof: true,
				noPick: true
			});
		}
		{
			const fwF = Math.min(wallD * .9, spanZ * .44), fhF = Math.min(gH * .62, .75);
			const dd = 0;
			const yTopF = roofY(dd) + .05 + buckel(fwF / 2, dd) - .06;
			const gg = new THREE.BoxGeometry(.04, fhF, fwF);
			gg.translate(xFoot - dirIn * .035, yTopF - fhF / 2, z);
			kit.add(new THREE.Mesh(gg, mats.glass), {
				kind: "fenster",
				label: "Fledermausfenster",
				pane: true,
				roof: true,
				noShadow: true,
				noPick: true
			});
			const fr = .055, xR = xFoot - dirIn * .045;
			for (const dzf of [-fwF / 2 - fr / 2, fwF / 2 + fr / 2]) kit.beam([
				xR,
				yTopF - fhF - fr,
				z + dzf
			], [
				xR,
				yTopF + fr * .5,
				z + dzf
			], fr, fr, mats.timber, {
				kind: "fenster",
				label: "Fledermausfenster",
				roof: true,
				noPick: true
			});
			for (const yy of [yTopF - fhF - fr / 2, yTopF + fr * .25]) kit.beam([
				xR,
				yy,
				z - fwF / 2 - fr
			], [
				xR,
				yy,
				z + fwF / 2 + fr
			], fr, fr, mats.timber, {
				kind: "fenster",
				label: "Fledermausfenster",
				roof: true,
				noPick: true
			});
		}
		mkWechsel(runD * .85, "Oberer Wechsel", true);
		return;
	}
	if (type === "schlepp") {
		const s2 = slope * .45;
		const dEnd = dPlan;
		const ridgeFn = (dd) => topY + s2 * dd;
		const zL = z - wallD / 2 - .11, zR = z + wallD / 2 + .11;
		const xOv = xFoot - dirIn * .14;
		face([
			[
				xOv,
				ridgeFn(-.14) + .04,
				zL
			],
			[
				xOv,
				ridgeFn(-.14) + .04,
				zR
			],
			[
				X(dEnd),
				ridgeFn(dEnd) + .04,
				zR
			],
			[
				X(dEnd),
				ridgeFn(dEnd) + .04,
				zL
			]
		], roofMat, {
			kind: "ziegel",
			label: "Gaubendach",
			roof: true,
			noPick: true
		});
		wange(-wallD / 2, ridgeFn, dEnd);
		wange(wallD / 2, ridgeFn, dEnd);
		mkWechsel(dEnd, "Oberer Wechsel", true);
		return;
	}
	const peakH = peakH0 || gW * .36;
	const dEnd = dPlan;
	const peakY = Math.min(topY + peakH, yFoot + slope * dEnd);
	const zL = z - wallD / 2 - .09, zR = z + wallD / 2 + .09;
	face([
		[
			xFoot,
			topY,
			zL
		],
		[
			xFoot,
			topY,
			zR
		],
		[
			xFoot,
			peakY,
			z
		]
	], wallMat, {
		kind: "gefach",
		label: "Gaubengiebel",
		roof: true
	});
	const apexF = [
		xFoot - dirIn * .12,
		peakY + .03,
		z
	];
	const apexB = [
		X(dEnd),
		roofY(dEnd) + .03,
		z
	];
	for (const zz of [zL, zR]) face([
		[
			xFoot,
			topY + .03,
			zz
		],
		apexF,
		apexB,
		[
			X(dEnd),
			roofY(dEnd) + .03,
			zz
		]
	], roofMat, {
		kind: "ziegel",
		label: "Gaubendach",
		roof: true,
		noPick: true
	});
	kit.beam(apexF, apexB, .11, .07, mats.ridge, {
		kind: "ziegel",
		label: "Gaubenfirst",
		roof: true,
		noPick: true
	});
	const yEnd = roofY(dEnd);
	const sideTop = (dd) => topY + (yEnd - topY) * (dd / Math.max(.01, dEnd));
	wange(-wallD / 2, sideTop, dEnd);
	wange(wallD / 2, sideTop, dEnd);
	mkWechsel(dEnd, "Oberer Wechsel", true);
}

//#endregion
export { buildDormer, buildGauben, dormerBattenCourses, dormerCoverHeight, dormerCoverUnderside, dormerFacadeWidth, frameDormerPreview, gaubenRoofHoles, planGauben };