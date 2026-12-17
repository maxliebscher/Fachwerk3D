import { pointInsideClosedMesh } from "./solidProbe.js";
import * as T from "three";

//#region ../src/gen/pentRoof.js
const sourceRuns = /* @__PURE__ */ new WeakMap();
const mountPosts = /* @__PURE__ */ new WeakMap();
const down = new T.Vector3(0, -1, 0);
const towardWall = new T.Vector3(0, 0, -1);
const bounds = (mesh) => {
	mesh.updateWorldMatrix(true, false, true);
	return new T.Box3().setFromObject(mesh, true);
};
function sectionMesh(kit, { x, width, profile, material, data, y0, z0, grain }) {
	const shape = new T.Shape(profile.map(([z, y]) => new T.Vector2(-z, y)));
	const geometry = new T.ExtrudeGeometry(shape, {
		depth: width,
		bevelEnabled: false
	});
	const positions = geometry.attributes.position, normals = geometry.attributes.normal, uv = geometry.attributes.uv;
	const along = grain ? new T.Vector2(-grain[0], grain[1]).normalize() : null;
	for (let i = 0; i < positions.count; i++) {
		const u = positions.getX(i), v = positions.getY(i), span = positions.getZ(i), nx = normals.getX(i), ny = normals.getY(i), nz = normals.getZ(i);
		if (along) {
			const length = u * along.x + v * along.y, cross = v * along.x - u * along.y;
			if (Math.abs(nz) > .9) uv.setXY(i, length, cross);
			else if (Math.abs(nx * along.x + ny * along.y) > .9) uv.setXY(i, span, cross);
			else uv.setXY(i, length, span);
		} else if (Math.abs(nz) > .9) uv.setXY(i, -u, v);
		else uv.setXY(i, span, Math.abs(ny) > Math.abs(nx) ? u * Math.hypot(1, nx / ny) : v);
	}
	const mesh = new T.Mesh(geometry, material);
	mesh.matrixAutoUpdate = false;
	mesh.matrix.set(0, 0, 1, x - width / 2, 0, 1, 0, y0, -1, 0, 0, z0, 0, 0, 0, 1);
	mesh.matrixWorldNeedsUpdate = true;
	return kit.add(mesh, {
		...data,
		pentRoof: true,
		preserveDoublePose: true
	});
}
function buildPostBornePentRoof(kit, { floorIdx, x1, x2, timber: t, mats, roofDepth, rise }) {
	let runs = sourceRuns.get(kit.group);
	if (!runs) {
		runs = [];
		sourceRuns.set(kit.group, runs);
	}
	const onFacade = (m) => m.isMesh && m.userData.floorIdx === floorIdx && m.userData.wallId === "front" && !m.userData.inner && ![
		"oriel",
		"dormer",
		"turret",
		"roof",
		"pentRoof",
		"gableWall"
	].some((key) => m.userData[key] === true);
	const facade = kit.group.children.filter(onFacade);
	const headSources = facade.filter((m) => m.userData.kind === "raehm");
	const posts = facade.filter((m) => ["staender", "eckstaender"].includes(m.userData.kind) && m.userData.a && m.userData.b && m.userData.a[0] === m.userData.b[0] && m.userData.a[2] === m.userData.b[2] && m.userData.a[0] > x1 - .05 && m.userData.a[0] < x2 + .05);
	const blocked = (reason) => {
		runs.push({
			floorIdx,
			x1,
			x2,
			reason
		});
		return false;
	};
	if (headSources.length !== 1 || posts.length < 2) return blocked("Wetterdach ohne durchgehendes Fassadenrähm oder zwei tatsächliche Fassadenständer");
	const header = headSources[0], head = bounds(header), z0 = head.max.z, sections = posts.map((post) => ({
		post,
		b: bounds(post)
	}));
	if (head.min.x > x1 + 1e-8 || head.max.x < x2 - 1e-8) return blocked("Fassadenrähm deckt die Wetterdachbreite nicht");
	const overhead = kit.group.children.filter((mesh) => mesh.isMesh && mesh.userData.ceilingOf === floorIdx && [
		"deckenbalken",
		"stichbalken",
		"einschub",
		"gratstichbalken"
	].includes(mesh.userData.kind)).map(bounds).filter((b) => b.min.x < x2 && b.max.x > x1 && b.min.z < z0 + roofDepth && b.max.z > z0);
	const skin = .07, y0 = Math.min(head.max.y, ...overhead.map((b) => b.min.y)) - .003 - skin, slope = rise / roofDepth;
	const purlinDepth = Math.max(.055, t * .65), purlinHeight = Math.max(.08, t * .75), pIn = roofDepth - .1 - purlinDepth / 2, pOut = pIn + purlinDepth;
	const rafterHeight = Math.max(t * .8, .043 + slope * purlinDepth), top = (z) => -slope * z, bottom = (z) => top(z) - rafterHeight;
	const projecting = sections.filter(({ b }) => b.max.z > z0 + 1e-8);
	const rafterStart = Math.max(.001, ...projecting.map(({ b }) => b.max.z - z0 + .001));
	const rebateY = Math.max(0, ...projecting.map(({ b }) => b.max.y - y0 + .001));
	const rearIn = Math.max(.008, rafterStart + .003), rearOut = rearIn + Math.min(.054, purlinDepth), rearTop = bottom(rearIn), pTop = bottom(pIn), pBottom = pTop - purlinHeight;
	const fasciaBack = roofDepth + .035, fasciaFront = fasciaBack + .038, coverFront = fasciaFront + .028, xMid = (x1 + x2) / 2;
	if (y0 + skin <= head.min.y || rebateY >= top(rafterStart) + skin || rearOut >= pIn || sections.some(({ b }) => y0 + pBottom - .53 <= b.min.y || y0 + rearTop >= b.max.y)) return blocked("Wetterdachanschluss liegt außerhalb seiner tatsächlichen Fassadenhölzer");
	const run = {
		floorIdx,
		x1,
		x2,
		header,
		parts: [],
		supports: [],
		joints: []
	};
	const section = (x, width, profile, material, data, grain = null) => {
		const mesh = sectionMesh(kit, {
			x,
			width,
			profile,
			material,
			y0,
			z0,
			grain,
			data: {
				...data,
				wallId: "front",
				floorIdx
			}
		});
		run.parts.push({
			mesh,
			material
		});
		return mesh;
	};
	for (const { post, b } of sections) {
		const x = b.getCenter(new T.Vector3()).x, width = b.max.x - b.min.x + .002, heel = b.max.z - z0 - Math.min(.011, t * .12);
		const mount = {
			kind: "knagge",
			pentRoofPostUuid: post.uuid,
			noPick: run.supports.length > 0
		};
		const brace = section(x, width, [
			[heel, pBottom - .53],
			[pOut - .017, pBottom - .07],
			[pOut, pBottom],
			[pIn, pBottom],
			[heel, pBottom - .45]
		], mats.timber, {
			...mount,
			label: "Wetterdach-Knagge",
			pentRoofRole: "brace"
		}, [pOut - heel, .49]);
		const rear = section(x, width, [
			[heel, rearTop - .073],
			[rearIn, rearTop - .073],
			[rearOut, rearTop - .022],
			[rearOut, rearTop],
			[heel, rearTop]
		], mats.timber, {
			...mount,
			label: "Wetterdach-Wandkonsole",
			pentRoofRole: "rearSeat"
		}, [1, 0]);
		const rafter = section(x, t * .64, [
			[rafterStart, top(rafterStart)],
			[fasciaBack, top(fasciaBack)],
			[fasciaBack, bottom(fasciaBack)],
			[pOut, bottom(pOut)],
			[pOut, pTop],
			[pIn, pTop],
			[rearOut, bottom(rearOut)],
			[rearOut, rearTop],
			[rearIn, rearTop],
			[rafterStart, bottom(rafterStart)]
		], mats.timber, {
			kind: "sparren",
			label: "Wetterdach-Sparren",
			pentRoofRole: "rafter",
			noPick: true
		}, [1, -slope]);
		mountPosts.set(brace, post);
		mountPosts.set(rear, post);
		run.supports.push({
			post,
			brace,
			rear,
			rafter,
			width
		});
	}
	const purlinStart = Math.min(x1 - .05, ...sections.map(({ b }) => b.min.x - .001)), purlinEnd = Math.max(x2 + .05, ...sections.map(({ b }) => b.max.x + .001));
	const purlin = section((purlinStart + purlinEnd) / 2, purlinEnd - purlinStart, [
		[pIn, pBottom],
		[pOut, pBottom],
		[pOut, pTop],
		[pIn, pTop]
	], mats.timber, {
		kind: "raehm",
		label: "Wetterdach-Pfette",
		pentRoofRole: "purlin",
		annexRoof: true,
		noPick: true
	});
	const rearEdge = projecting.length ? [
		[0, rebateY],
		[rafterStart, rebateY],
		[rafterStart, top(rafterStart)]
	] : [[0, 0]];
	const cover = section(xMid, x2 - x1 + .14, [
		...rearEdge,
		[coverFront, top(coverFront)],
		[coverFront, top(coverFront) + skin],
		[0, skin]
	], mats.roofTile, {
		kind: "ziegel",
		label: "Wetterdach",
		pentRoofRole: "cover",
		annexRoof: true
	});
	const fascia = section(xMid, x2 - x1 + .14, [
		[fasciaBack, bottom(fasciaBack) - .025],
		[fasciaFront, bottom(fasciaFront) - .025],
		[fasciaFront, top(fasciaFront)],
		[fasciaBack, top(fasciaBack)]
	], mats.timberDark, {
		kind: "traufbohle",
		label: "Wetterdach-Traufbrett",
		pentRoofRole: "fascia",
		annexRoof: true,
		noPick: true
	});
	const roofNormal = new T.Vector3(0, -1, -slope).normalize(), incline = Math.hypot(1, slope), widthR = t * .64;
	for (const { brace, rear, rafter, width } of run.supports) run.joints.push([
		purlin,
		brace,
		down,
		width * purlinDepth
	], [
		rafter,
		purlin,
		down,
		widthR * purlinDepth
	], [
		rafter,
		rear,
		down,
		widthR * (rearOut - rearIn)
	], [
		cover,
		rafter,
		roofNormal,
		widthR * (fasciaBack - rafterStart) * incline
	], [
		fascia,
		rafter,
		towardWall,
		widthR * rafterHeight
	]);
	const headerArea = (Math.min(head.max.x, x2 + .07) - Math.max(head.min.x, x1 - .07)) * (Math.min(head.max.y, y0 + skin) - Math.max(head.min.y, y0 + rebateY));
	run.joints.push([
		cover,
		fascia,
		roofNormal,
		(x2 - x1 + .14) * (fasciaFront - fasciaBack) * incline
	], [
		cover,
		header,
		towardWall,
		headerArea
	]);
	runs.push(run);
	return true;
}
function pentRoofCarvingFits(group, floorIdx, geometry) {
	const runs = sourceRuns.get(group);
	if (!runs?.some((run) => run.floorIdx === floorIdx && run.supports)) return true;
	geometry.computeBoundingBox();
	const box = geometry.boundingBox, center = box.getCenter(new T.Vector3());
	for (const run of runs.filter((run) => run.floorIdx === floorIdx && run.supports)) for (const { brace, rear } of run.supports) for (const mount of [brace, rear]) {
		if (!bounds(mount).intersectsBox(box)) continue;
		const pos = mount.geometry.attributes.position, idx = mount.geometry.index, triangle = new T.Triangle();
		for (let i = 0; i < (idx?.count ?? pos.count); i += 3) {
			[
				triangle.a,
				triangle.b,
				triangle.c
			].forEach((v, k) => v.fromBufferAttribute(pos, idx ? idx.getX(i + k) : i + k).applyMatrix4(mount.matrixWorld));
			if (box.intersectsTriangle(triangle)) return false;
		}
		if (pointInsideClosedMesh(mount, center)) return false;
	}
	return true;
}

//#endregion
export { buildPostBornePentRoof, pentRoofCarvingFits };