import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

//#region ../src/three/showcaseDoor.js
function dressDoor(door) {
	const panel = door.children.find((m) => m.userData.doorLeaf);
	const meta = panel?.userData;
	if (!panel || meta.doorHinge?.side !== "left" || !meta.entrancePortal || door.children.some((m) => m !== panel && m.userData.doorLeaf)) return;
	if (meta.entrancePortal.normal[2] < .99999 || meta.entrancePortal.tangent[0] < .99999 || !(meta.doorFit?.width > .676 && meta.doorFit.height > 1.75)) return;
	const { doorPanel, doorFit: fit } = panel.userData;
	const [x0, y0, z0] = panel.userData.doorHinge.origin;
	const { width: w, height: h, gap } = fit;
	const [cx, sy] = panel.userData.entrancePortal.origin;
	const material = (color, roughness, metalness = 0) => new T.MeshStandardMaterial({
		color,
		roughness,
		metalness
	});
	const oak = material("#542c16", .76), bead = material("#865031", .65), ebony = material("#301e14", .74);
	const iron = material("#292625", .43, .57), brass = material("#c78c42", .34, .62), black = material("#140e0b", .65);
	const batches = /* @__PURE__ */ new Map();
	function add(geo, mat, x, y, z, moving = true) {
		geo.translate(x, y, z);
		const key = mat.uuid + moving;
		if (!batches.has(key)) batches.set(key, {
			mat,
			moving,
			geos: []
		});
		batches.get(key).geos.push(geo.index ? geo.toNonIndexed() : geo);
		if (geo.index) geo.dispose();
	}
	function bar(m, x, y, z, sx, sy, sz, moving = true) {
		add(new RoundedBoxGeometry(sx, sy, sz, 1, Math.min(.003, sz * .2, sx * .2, sy * .2)), m, x, y, z, moving);
	}
	function boss(m, x, y, z, r, d) {
		add(new T.SphereGeometry(1, 12, 8).scale(r, r, d), m, x, y, z);
	}
	function plate(shape, x, y, depth = .009) {
		add(new T.ExtrudeGeometry(shape, {
			depth,
			bevelEnabled: true,
			bevelThickness: .001,
			bevelSize: .001,
			bevelSegments: 2,
			curveSegments: 9
		}), iron, x, y, z0 + .001);
	}
	const head = y0 + h + gap;
	for (const s of [-1, 1]) {
		const edge = cx + s * (w / 2 + gap);
		bar(ebony, edge - s * .012, (sy + head) / 2, z0 + .022, .024, head - sy, .037, false);
		bar(oak, edge - s * .008, (sy + head) / 2, z0 + .073, .016, head - sy, .065, false);
		bar(bead, edge - s * .011, (sy + head) / 2, z0 + .11, .01, head - sy, .009, false);
	}
	bar(ebony, cx, head - .012, z0 + .022, w + 2 * gap - .048, .024, .037, false);
	bar(oak, cx, head - .008, z0 + .073, w + 2 * gap - .032, .016, .065, false);
	bar(bead, cx, head - .011, z0 + .11, w + 2 * gap - .032, .01, .009, false);
	bar(ebony, cx, sy + .006, z0 + .022, w + 2 * gap - .048, .012, .037, false);
	for (const y of [y0 + .059, y0 + h - .059]) {
		bar(oak, cx, y, z0 + .007, w - .06, .063, .014);
		bar(bead, cx, y, z0 + .016, w - .063, .017, .004);
		for (const s of [-1, 1]) boss(brass, cx + s * (w * .5 - .062), y, z0 + .018, .008, .005);
	}
	for (const x of [x0 + .038, x0 + w - .038]) for (const [a, b] of [
		[.091, .283],
		[.358, h - .358],
		[h - .283, h - .091]
	]) {
		bar(oak, x, y0 + (a + b) * .5, z0 + .005, .022, b - a, .01);
		bar(bead, x, y0 + (a + b) * .5, z0 + .012, .007, b - a, .004);
	}
	for (const y of [y0 + .32, y0 + h - .32]) {
		const profile = new T.Shape();
		profile.moveTo(.029, -.028);
		profile.lineTo(.029, .028);
		profile.lineTo(.342, .017);
		profile.bezierCurveTo(.391, .016, .393, .078, .354, .068);
		profile.bezierCurveTo(.329, .061, .335, .045, .346, .044);
		profile.bezierCurveTo(.318, .034, .315, .094, .36, .094);
		profile.bezierCurveTo(.39, .094, .427, .069, .407, .021);
		profile.lineTo(.455, .045);
		profile.lineTo(.558, 0);
		profile.lineTo(.455, -.045);
		profile.lineTo(.407, -.021);
		profile.bezierCurveTo(.427, -.069, .39, -.094, .36, -.094);
		profile.bezierCurveTo(.315, -.094, .318, -.034, .346, -.044);
		profile.bezierCurveTo(.335, -.045, .329, -.061, .354, -.068);
		profile.bezierCurveTo(.393, -.078, .391, -.016, .342, -.017);
		profile.closePath();
		plate(profile, x0, y);
		add(new T.CylinderGeometry(.011, .011, .097, 14), iron, x0 + .036, y, z0 + .012);
		for (const x of [
			.083,
			.196,
			.306,
			.453
		]) {
			boss(iron, x0 + x, y, z0 + .011, .015, .007);
			boss(brass, x0 + x, y, z0 + .015, .008, .006);
		}
	}
	for (const m of door.children) if (m.userData.doorPanel === doorPanel && !m.userData.doorLeaf) m.visible = false;
	const lx = x0 + w - .099, ly = y0 + .918, lock = new T.Shape();
	lock.moveTo(0, .176);
	for (const p of [
		[.036, .131],
		[.024, .102],
		[.038, .077],
		[.04, -.093],
		[.025, -.112],
		[.032, -.141],
		[0, -.183],
		[-.032, -.141],
		[-.025, -.112],
		[-.04, -.093],
		[-.038, .077],
		[-.024, .102],
		[-.036, .131]
	]) lock.lineTo(...p);
	lock.closePath();
	plate(lock, lx, ly);
	for (const s of [-1, 1]) boss(brass, lx, ly + s * .126, z0 + .011, .008, .004);
	boss(brass, lx, ly + .045, z0 + .012, .033, .016);
	boss(iron, lx, ly + .045, z0 + .033, .018, .018);
	boss(brass, lx, ly + .045, z0 + .057, .029, .019);
	boss(brass, lx, ly - .052, z0 + .011, .024, .008);
	boss(black, lx, ly - .046, z0 + .019, .007, .002);
	bar(black, lx, ly - .059, z0 + .02, .009, .017, .002);
	const ky = y0 + h * .664;
	const rose = new T.Shape();
	rose.moveTo(.093, 0);
	for (let i = 1; i < 24; i++) {
		const a = i * Math.PI / 12, r = i % 2 ? .067 : .093;
		rose.lineTo(Math.cos(a) * r, Math.sin(a) * r);
	}
	rose.closePath();
	plate(rose, cx, ky);
	add(new T.TorusGeometry(.051, .005, 7, 32), brass, cx, ky, z0 + .015);
	boss(brass, cx, ky, z0 + .016, .038, .024);
	add(new T.CylinderGeometry(.015, .015, .065, 14).rotateZ(Math.PI / 2), iron, cx, ky - .012, z0 + .041);
	add(new T.TorusGeometry(.068, .011, 9, 36), brass, cx, ky - .08, z0 + .041);
	boss(iron, cx, ky - .149, z0 + .018, .023, .018);
	for (const { mat, moving, geos } of batches.values()) {
		const m = new T.Mesh(mergeGeometries(geos), mat);
		geos.forEach((g) => g.dispose());
		if (moving) Object.assign(m.userData, {
			doorPanel,
			doorMovable: true,
			doorClosedMatrix: m.matrix.toArray()
		});
		m.castShadow = true;
		m.receiveShadow = true;
		door.add(m);
	}
	return door;
}
function gateFurniture(leaves, handles) {
	const first = leaves.find((m) => m.userData.doorHinge?.side === "left");
	const second = leaves.find((m) => m.userData.doorHinge?.side === "right");
	const portal = first?.userData.entrancePortal;
	if (!portal || !second || handles.length !== 2) return null;
	const panels = [];
	const normal = new T.Vector3(...portal.normal).normalize(), up = new T.Vector3(0, 1, 0);
	const xAxis = up.clone().cross(normal).normalize();
	const direction = Math.sign(xAxis.dot(new T.Vector3(...portal.tangent)));
	if (!direction) return null;
	let spring = Infinity;
	for (const leaf of [first, second]) {
		const { doorHinge, doorFit, doorPanel, doorClosedMatrix } = leaf.userData;
		const handle = handles.find((o) => o.userData.doorPanel === doorPanel);
		if (!handle || !doorPanel || !doorClosedMatrix || !(doorFit?.width > doorFit?.gap && doorFit.height > 0)) return null;
		const closed = new T.Matrix4().fromArray(doorClosedMatrix);
		const origin = new T.Vector3(...doorHinge.origin), p = new T.Vector3();
		const pos = leaf.geometry.attributes.position;
		let top = 0;
		for (let i = 0; i < pos.count; i++) {
			p.fromBufferAttribute(pos, i).applyMatrix4(closed).sub(origin);
			if (Math.abs(xAxis.dot(p)) < 1e-4) top = Math.max(top, p.y);
		}
		spring = Math.min(spring, top);
		panels.push({
			leaf,
			handle,
			closedInv: closed.invert()
		});
	}
	if (!(spring > .15) || panels[0].handle === panels[1].handle) return null;
	const furniture = new T.Group();
	const iron = new T.MeshStandardMaterial({
		color: 4866619,
		roughness: .46,
		metalness: .46
	});
	const brass = new T.MeshStandardMaterial({
		color: 11501643,
		roughness: .35,
		metalness: .56
	});
	for (const { leaf } of panels) {
		const { doorHinge, doorFit, doorPanel } = leaf.userData;
		const w = (doorFit.width - doorFit.gap) / 2, h = doorFit.height;
		const right = leaf === second, sign = right ? -direction : direction;
		const basis = new T.Matrix4().makeBasis(xAxis, up, normal).setPosition(...doorHinge.origin);
		const parts = /* @__PURE__ */ new Map([[iron, []], [brass, []]]);
		const s = Math.min(1, w / .34, h / 1.76, spring / .8);
		function add(g, mat, x, y, z) {
			g.scale(s, s, s).translate(sign * x, y, s * z);
			parts.get(mat).push(g.index ? g.toNonIndexed() : g);
			if (g.index) g.dispose();
		}
		function stud(m, x, y, z, r, d) {
			add(new T.SphereGeometry(1, 10, 6).scale(r, r, d), m, x, y, z);
		}
		function plate(shape, x, y) {
			add(new T.ExtrudeGeometry(shape, {
				depth: .006,
				bevelSegments: 1,
				bevelSize: .001,
				bevelThickness: .001,
				curveSegments: 5
			}), iron, x, y, .001);
		}
		const arch = h - spring > .01;
		const latch = Math.min(1.09, .49 * h), lx = w - Math.min(.115, .23 * w);
		const length = .77 * w;
		for (const high of [false, true]) {
			const y = high ? spring - (arch ? .134 : .248) * s : .248 * s;
			const rise = high && arch ? (h - spring) * .54 : 0;
			const heel = .011 * s / length;
			const lift = (u) => rise * (u - heel) * (2 - u - heel);
			const strap = new T.Shape();
			const point = (u, v) => [sign * u * length / s, v * Math.hypot(1, 2 * rise * (1 - u) / length) + lift(u) / s];
			strap.moveTo(...point(heel, -.026));
			for (const a of [1, -1]) {
				const outline = [
					[heel, .026],
					[.1, .025],
					[.16, .024],
					[.22, .022],
					[.29, .02],
					[.35, .0195],
					[.4, .019],
					[.46, .018],
					[.52, .017],
					[.61, .016],
					[.665, .021],
					[.69, .035],
					[.678, .044],
					[.649, .045],
					[.629, .032],
					[.613, .049],
					[.635, .058],
					[.681, .061],
					[.715, .054],
					[.75, .026],
					[.78, .013],
					[.835, .025],
					[.875, .023],
					[1, 0]
				];
				if (a < 0) {
					outline.pop();
					outline.reverse();
				}
				for (const [u, v] of outline) strap.lineTo(...point(u, v * a));
			}
			strap.closePath();
			plate(strap, 0, y);
			add(new T.CylinderGeometry(.011, .011, .085, 14), iron, .012 * s, y, .011);
			for (const q of [-1, 1]) stud(iron, .012 * s, y + q * .042 * s, .012, .012, .012);
			for (const u of [
				.16,
				.4,
				.61,
				.843
			]) {
				const x = u * length, cy = y + lift(u);
				stud(iron, x, cy, .008, .013, .005);
				stud(brass, x, cy, .012, .007, .004);
			}
		}
		const shield = new T.Shape();
		shield.moveTo(0, .109);
		for (const a of [1, -1]) {
			const edge = [
				[.016, .087],
				[.011, .069],
				[.039, .056],
				[.055, .03],
				[.046, .008],
				[.029, -.006],
				[.027, -.079],
				[.04, -.102],
				[.023, -.134],
				[.027, -.158],
				[0, -.196]
			];
			if (a < 0) {
				edge.pop();
				edge.reverse();
			}
			for (const [x, y] of edge) shield.lineTo(a * x, y);
		}
		shield.closePath();
		plate(shield, lx, latch);
		for (const dy of [.081, -.157]) stud(brass, lx, latch + dy * s, .009, .006, .004);
		const hub = latch + .028 * s;
		add(new T.TorusGeometry(.033, .0035, 6, 24), brass, lx, hub, .01);
		stud(brass, lx, hub, .014, .027, .014);
		stud(iron, lx, hub, .027, .015, .017);
		add(new T.CylinderGeometry(.011, .011, .039, 12).rotateZ(Math.PI / 2), brass, lx, hub, .04);
		add(new T.TorusGeometry(.05, .0075, 8, 36).scale(1, 1.15, 1), brass, lx, hub - .0575 * s, .04);
		stud(iron, lx, hub - .115 * s, .018, .019, .016);
		for (const a of [-1, 1]) stud(brass, lx + a * .019 * s, hub, .04, .011, .011);
		if (right) {
			stud(brass, lx, latch - .038 * s, .009, .021, .005);
			stud(iron, lx, latch - .034 * s, .014, .006, .0025);
			add(new T.CylinderGeometry(.003, .006, .016, 8), iron, lx, latch - .044 * s, .014);
		}
		for (const [mat, geos] of parts) {
			const m = new T.Mesh(mergeGeometries(geos).applyMatrix4(basis), mat);
			for (const geo of geos) geo.dispose();
			m.matrixAutoUpdate = false;
			m.castShadow = true;
			m.receiveShadow = true;
			Object.assign(m.userData, {
				doorPanel,
				doorMovable: true,
				doorClosedMatrix: m.matrix.toArray()
			});
			furniture.add(m);
		}
	}
	furniture.visible = false;
	return {
		furniture,
		...panels[0],
		panels
	};
}
function doorFurniture(group) {
	const leaves = [], handles = [];
	group.traverse((o) => {
		if (o.isMesh && o.userData.doorMovable) (o.userData.doorLeaf ? leaves : handles).push(o);
	});
	if (leaves.length === 2) return gateFurniture(leaves, handles);
	const leaf = leaves[0], handle = handles[0];
	if (leaves.length !== 1 || handles.length !== 1 || !leaf.userData.doorClosedMatrix || handle.userData.doorPanel !== leaf.userData.doorPanel) return null;
	const furniture = new T.Group(), panel = leaf.clone(false);
	furniture.add(panel);
	if (!dressDoor(furniture)) return null;
	furniture.remove(panel);
	const closedInv = new T.Matrix4().fromArray(leaf.userData.doorClosedMatrix).invert();
	for (const piece of furniture.children) piece.matrixAutoUpdate = false;
	furniture.visible = false;
	return {
		furniture,
		leaf,
		handle,
		closedInv
	};
}

//#endregion
export { doorFurniture, dressDoor };