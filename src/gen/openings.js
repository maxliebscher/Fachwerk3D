import { portalStone } from "../three/entryStone.js";
import { pseudoRandom } from "../core/patterns.js";
import { applyWorldMetricMasonryUV } from "../three/materials.js";
import * as THREE from "three";

//#region ../src/gen/openings.js
const glassTexCache = /* @__PURE__ */ new WeakMap();
function patternedGlass(baseMat, sprossen, timberColor, scale, thick) {
	const key = `${sprossen}:${timberColor}:${scale.toFixed(2)}:${thick.toFixed(2)}:${baseMat.uuid}`;
	if (!glassTexCache.has(baseMat)) glassTexCache.set(baseMat, /* @__PURE__ */ new Map());
	const variants = glassTexCache.get(baseMat);
	if (variants.has(key)) return variants.get(key);
	const c = typeof document === "undefined" ? new OffscreenCanvas(128, 128) : document.createElement("canvas");
	const period = 128;
	c.width = c.height = 384;
	const ctx = c.getContext("2d");
	ctx.scale?.(3, 3);
	ctx.fillStyle = "#ffffff";
	ctx.fillRect(0, 0, 128, 128);
	ctx.strokeStyle = timberColor;
	ctx.lineWidth = Math.max(1.5, 5 * thick);
	ctx.beginPath();
	let repeat = 2.8 / scale;
	if (sprossen === "rauten") {
		const periods = Math.max(1, Math.round(period / (40 * scale)));
		const step = period / periods, resize = step / (40 * scale);
		repeat *= resize;
		ctx.lineWidth *= resize;
		for (let i = -2 * periods; i <= 3 * periods; i++) {
			const up = i * step - period * resize, down = i * step;
			ctx.moveTo(up - period, -128);
			ctx.lineTo(up + 256, 256);
			ctx.moveTo(down - 256, 256);
			ctx.lineTo(down + period, -128);
		}
	} else if (sprossen === "butzen") {
		const count = Math.max(1, Math.round(period / (30 * scale)));
		const s = period / count;
		repeat *= s / (30 * scale);
		ctx.lineWidth = Math.max(1, 2.52 * thick * s / (30 * scale));
		const r = s * .47;
		for (let j = 0; j < count; j++) for (let i = 0; i < count; i++) {
			const x = (i + .5) * s, y = (j + .5) * s;
			const tint = 6 + (i * 19 + j * 7) % 17;
			ctx.fillStyle = "rgb(" + (245 - tint) + "," + (251 - tint * .47) + "," + (252 - tint * .23) + ")";
			ctx.beginPath();
			ctx.arc(x, y, r, 0, Math.PI * 2);
			ctx.fill();
			ctx.stroke();
			ctx.fillStyle = "rgba(56,72,60,.26)";
			ctx.beginPath();
			ctx.arc(x + .028 * s, y - .021 * s, s * .084, 0, Math.PI * 2);
			ctx.fill();
		}
		ctx.beginPath();
	} else if (sprossen === "halbkreis") {
		const s = period / Math.max(1, Math.round(period / (44 * scale)));
		repeat *= s / (44 * scale);
		ctx.lineWidth = Math.max(1, 3.2 * thick * s / (44 * scale));
		let row = 0;
		for (let y = 0; y < 128 + s; y += s * .5) {
			const off = row++ % 2 ? s / 2 : 0;
			for (let x = -off; x < 128 + s; x += s) {
				ctx.moveTo(x + s / 2, y);
				ctx.arc(x, y, s / 2, 0, Math.PI);
			}
		}
	}
	ctx.stroke();
	const tex = new THREE.CanvasTexture(c);
	tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
	tex.colorSpace = THREE.SRGBColorSpace;
	tex.repeat.set(repeat, repeat);
	const m = baseMat.clone();
	m.map = tex;
	variants.set(key, m);
	baseMat.addEventListener("dispose", () => {
		m.dispose();
		tex.dispose();
		variants.delete(key);
	});
	return m;
}
function computeWindowRect(o) {
	const { cl, cw, yBot, zoneH, win, seed, timber: t = .12 } = o;
	const varPct = win.random || 0;
	const r1 = varPct ? (pseudoRandom(seed, 2.17) * 2 - 1) * varPct : 0;
	const r2 = varPct ? (pseudoRandom(seed, 5.31) * 2 - 1) * varPct : 0;
	const isFlat = zoneH < 1.15;
	let wW, wH, wY;
	if (isFlat) {
		wH = Math.max(.3, zoneH * .62) * (1 + r2 * .5);
		wW = Math.min(cw - t * 2.6, wH * 1.35);
		wY = yBot + (zoneH - wH) / 2;
	} else {
		const bruestung = Math.min(zoneH * .3, .95);
		wH = Math.min(Math.max(zoneH * .52, .8), 1.4) * (1 + r2 * .35);
		wH = Math.min(wH, zoneH - bruestung - .18);
		wW = Math.min(cw - Math.max(t * 2.8, cw * .3), wH * .85);
		wW = Math.max(wW, Math.min(.55, cw - t * 2.6));
		wW *= 1 + r1 * .3;
		wY = yBot + bruestung;
	}
	if (win.shutters && win.shutters !== "keine") {
		const avail = cw - t * 1.2;
		wW = Math.min(wW, Math.max(.34, avail / 2));
	}
	return {
		wX: cl + (cw - wW) / 2,
		wY,
		wW,
		wH: Math.max(.28, wH),
		style: win.style || "quadrat",
		isFlat
	};
}
function curvedWindowProfile(rect) {
	if (![
		"rundbogen",
		"flachbogen",
		"spitzbogen"
	].includes(rect.style)) return null;
	const crown = windowShape(rect.style, rect.wW, rect.wH).getPoints(16).slice(2, -1).reverse().map((p) => new THREE.Vector2(rect.wX + p.x, rect.wY + p.y));
	crown[0].x = rect.wX;
	crown.at(-1).x = rect.wX + rect.wW;
	return {
		crown,
		outline: [
			new THREE.Vector2(rect.wX, rect.wY),
			new THREE.Vector2(rect.wX + rect.wW, rect.wY),
			...crown.slice().reverse()
		]
	};
}
function timberWindowRails(rect, timber, supportedProfile) {
	const sillY = supportedProfile ? rect.wY - timber * .45 : rect.wY;
	const spring = supportedProfile?.crown[0].y;
	const crown = supportedProfile ? spring + (Math.max(...supportedProfile.crown.map((p) => p.y)) - spring) : rect.wY + rect.wH;
	return {
		sillY,
		sillHeight: timber * .9,
		sillBottom: sillY - timber * .45,
		headY: supportedProfile ? crown + timber * .5 : crown,
		headHeight: timber
	};
}
function clipWindowBar(outline, x0, x1, y0, y1) {
	let result = outline;
	for (const [axis, value, sign] of [
		[
			"x",
			x0,
			1
		],
		[
			"x",
			x1,
			-1
		],
		[
			"y",
			y0,
			1
		],
		[
			"y",
			y1,
			-1
		]
	]) {
		const next = [];
		for (let i = 0; i < result.length; i++) {
			const a = result[i], b = result[(i + 1) % result.length], da = (a[axis] - value) * sign, db = (b[axis] - value) * sign;
			if (da >= 0) next.push(a);
			if (da * db < 0) next.push(a.clone().lerp(b, da / (da - db)));
		}
		result = next;
	}
	return result;
}
function curvedWindowWood(kit, space, points, depth, z, material, data, grain) {
	if (points.length < 3 || Math.abs(THREE.ShapeUtils.area(points)) < 1e-12) return null;
	const shape = new THREE.Shape(points);
	const vertexUV = (values, i) => grain(values[3 * i], values[3 * i + 1]);
	const geo = new THREE.ExtrudeGeometry(shape, {
		depth,
		bevelEnabled: false,
		UVGenerator: {
			generateTopUV: (_, values, a, b, c) => [
				a,
				b,
				c
			].map((i) => vertexUV(values, i)),
			generateSideWallUV: (_, values, a, b, c, d) => {
				const pa = vertexUV(values, a), pb = vertexUV(values, b);
				const axis = Math.abs(pb.x - pa.x) >= Math.abs(pb.y - pa.y) ? "x" : "y";
				return [
					a,
					b,
					c,
					d
				].map((i) => new THREE.Vector2(vertexUV(values, i)[axis], values[3 * i + 2]));
			}
		}
	});
	const mesh = new THREE.Mesh(geo, material);
	mesh.applyMatrix4(space.matrixAt(z - depth / 2));
	return kit.add(mesh, data);
}
function addWindow(kit, space, o) {
	const { cl, cw, yBot, zoneH, timber: t, mats, win, seed } = o;
	const rect = o.rect || computeWindowRect(o);
	const { wX, wY, wW, wH } = rect;
	t * .28;
	const gx = wX, gw = Math.max(.08, wW);
	const gy = wY, gh = Math.max(.08, wH);
	const profile = curvedWindowProfile(rect);
	const supportedArch = profile && o.fitTimberWindowStock && win.frames && !o.stoneWall;
	const style = win.style || "quadrat";
	let glassMat = mats.glass;
	if ([
		"rauten",
		"butzen",
		"halbkreis"
	].includes(win.sprossenResolved)) glassMat = patternedGlass(mats.glass, win.sprossenResolved, win.timberColor, win.patternScale, win.sprossenThick);
	const zOff = -t * .42;
	const paneOrigin = new THREE.Vector2(gx, gy);
	const shape = profile ? new THREE.Shape(supportedArch ? profile.outline.map((p) => p.clone().sub(paneOrigin)) : profile.outline) : windowShape(style, gw, gh);
	const geo = new THREE.ShapeGeometry(shape, 16);
	if (profile) {
		const p = geo.attributes.position, uv = geo.attributes.uv;
		for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) - (supportedArch ? 0 : gx), p.getY(i) - (supportedArch ? 0 : gy));
	} else geo.applyMatrix4(new THREE.Matrix4().makeTranslation(gx, gy, 0));
	const glass = new THREE.Mesh(geo, glassMat);
	if (supportedArch) glass.applyMatrix4(space.matrixAt(zOff).multiply(new THREE.Matrix4().makeTranslation(gx, gy, 0)));
	else geo.applyMatrix4(space.matrixAt(zOff));
	const windowAssemblyKey = glass.uuid;
	const fineWindowPart = (role) => ({
		windowAssemblyKey,
		fineWindowRole: role,
		bay: o.bay
	});
	const sticks = [];
	const spring = profile?.crown[0].y;
	const rise = profile ? Math.max(...profile.crown.map((p) => p.y)) - spring : 0;
	const lining = o.gableLining === true;
	const stockWidth = t * (lining ? .36 : .22);
	const frameW = profile ? Math.min(stockWidth, gw * .2, rise * .45, (spring - gy) * .45) : stockWidth;
	const liningDepth = lining ? t * .79 : t * .24;
	const liningZ = lining ? zOff + liningDepth / 2 : zOff + .004;
	const footHeight = supportedArch || o.masonryReveal ? Math.max(frameW, .0205) : frameW;
	const fmat = mats.timberDark || mats.timber;
	const mkLeiste = (x1, y1, x2, y2, h = frameW) => sticks.push({
		x1,
		y1,
		x2,
		y2,
		z: zOff + .004,
		w: t * .24,
		h
	});
	mkLeiste(gx, gy + footHeight / 2, gx + gw, gy + footHeight / 2, footHeight);
	const jambWidth = !profile && o.masonryReveal && Math.abs(space.n.z) === 1 ? t * .24 : frameW;
	for (const x of [gx + jambWidth / 2, gx + gw - jambWidth / 2]) if (profile) sticks.push({
		x1: x,
		y1: supportedArch ? gy : gy + footHeight,
		x2: x,
		y2: spring,
		z: zOff + .004,
		w: frameW,
		h: t * .24
	});
	else mkLeiste(x, gy, x, gy + gh * (style === "quadrat" ? 1 : .8));
	if (style === "quadrat") mkLeiste(gx, gy + gh - frameW / 2, gx + gw, gy + gh - frameW / 2);
	const borderStickCount = sticks.length;
	const sw = t * .09 * (win.sprossenThick * 1.8 + .4);
	const sp = win.sprossenResolved;
	const mid = gx + gw / 2;
	const kaempferY = gy + gh * .64;
	const muntinZ = profile ? zOff + (supportedArch ? .004 : 0) : zOff + .006;
	const mk = (x1, y1, x2, y2, h = sw) => sticks.push({
		x1,
		y1,
		x2,
		y2,
		z: muntinZ,
		w: t * .14,
		h
	});
	if (sp === "steg") mk(mid, gy, mid, gy + gh, sw * 1.5);
	else if (sp === "quersteg") mk(gx, kaempferY, gx + gw, kaempferY, sw * 1.5);
	else if (sp === "t_form") {
		mk(gx, kaempferY, gx + gw, kaempferY, sw * 1.5);
		mk(mid, gy, mid, kaempferY, sw * 1.4);
	} else if (sp === "kreuz") {
		mk(gx, kaempferY, gx + gw, kaempferY, sw * 1.6);
		mk(mid, gy, mid, gy + gh, sw * 1.6);
		if (gh > .75) {
			mk(gx, gy + gh * .3, mid, gy + gh * .3);
			mk(mid, gy + gh * .3, gx + gw, gy + gh * .3);
		}
	} else if (sp === "gitter") {
		mk(mid, gy, mid, gy + gh, sw * 1.4);
		mk(gx, gy + gh * .33, gx + gw, gy + gh * .33);
		mk(gx, gy + gh * .66, gx + gw, gy + gh * .66);
		mk(gx + gw * .25, gy, gx + gw * .25, gy + gh);
		mk(gx + gw * .75, gy, gx + gw * .75, gy + gh);
	}
	let railExtension = 0, postExtension = 0, bankHeight = o.masonryReveal?.sillHeight ?? t * .2;
	const frontOrBack = Math.abs(space.n.z) === 1;
	const memberDepth = (stick, index) => {
		if (supportedArch && index < borderStickCount) return t * .24;
		const depth = stick.x1 === stick.x2 && frontOrBack ? stick.h : stick.w;
		return supportedArch ? Math.max(.013, depth) : depth;
	};
	if (win.frames && !o.stoneWall) {
		if (o.fitTimberWindowStock && (style === "quadrat" || supportedArch) && (frontOrBack || Math.abs(space.n.x) === 1)) {
			let inner = Infinity, outer = -Infinity, footInner = Infinity, footOuter = -Infinity;
			for (const [i, stick] of sticks.entries()) {
				const depth = memberDepth(stick, i);
				const back = stick.z - depth / 2, front = stick.z + depth / 2;
				inner = Math.min(inner, back);
				outer = Math.max(outer, front);
				if (stick === sticks[0] || stick.y1 === gy || stick.y2 === gy) {
					footInner = Math.min(footInner, back);
					footOuter = Math.max(footOuter, front);
				}
			}
			const margin = 5e-4, coreInner = t * (.42 - .55 / 2) - .041;
			const rawFootSeat = Math.min(.02, footOuter - footInner);
			const missingRail = -t * .95 / 2 - Math.min(footOuter - rawFootSeat, coreInner - (outer - inner));
			const missingPost = -t * .75 / 2 - coreInner;
			if (missingRail > 0) railExtension = missingRail + margin;
			if (missingPost > 0) postExtension = missingPost + margin;
			if (supportedArch) bankHeight = Math.max(bankHeight, .0205);
			else if (railExtension || postExtension || bankHeight < .02) {
				const clearHeight = wH - t * 1.9 / 2;
				if (clearHeight > .0205) {
					const foot = sticks[0];
					foot.h = Math.max(foot.h, .0205 * gh / clearHeight);
					foot.y1 = foot.y2 = gy + foot.h / 2;
					bankHeight = Math.max(bankHeight, .0205);
				}
			}
		}
		const source = {
			wallId: o.wallId,
			floorIdx: o.floorIdx,
			bay: o.bay
		};
		const rails = timberWindowRails(rect, t, supportedArch ? profile : null);
		for (const [kind, y, height] of [[
			"bruestungsriegel",
			rails.sillY,
			rails.sillHeight
		], [
			"sturzriegel",
			rails.headY,
			rails.headHeight
		]]) kit.beam(space.toWorld(cl + t * .4, y, -railExtension / 2), space.toWorld(cl + cw - t * .4, y, -railExtension / 2), t * .95 + railExtension, height, mats.timber, {
			kind,
			...source
		});
		const sideOffset = supportedArch ? t * .75 / 2 : 0, postTop = supportedArch ? spring + rise : wY + wH;
		for (const x of [wX - sideOffset, wX + wW + sideOffset]) kit.beam(space.toWorld(x, wY, -postExtension / 2), space.toWorld(x, postTop, -postExtension / 2), t * .75 + (frontOrBack ? 0 : postExtension), t * .75 + (frontOrBack ? postExtension : 0), mats.timber, {
			kind: "fensterstaender",
			...source
		});
	}
	kit.add(glass, {
		kind: "fenster",
		pane: true,
		wallId: o.wallId,
		floorIdx: o.floorIdx,
		bay: o.bay,
		noShadow: true,
		...fineWindowPart("pane"),
		...o.masonryReveal ? { masonryWindowReveal: true } : {},
		windowAssembly: {
			schema: "produced-fine-window-v1",
			key: windowAssemblyKey,
			style,
			tangent: supportedArch ? [
				1,
				0,
				0
			] : space.u.toArray(),
			normal: supportedArch ? [
				0,
				0,
				1
			] : space.n.toArray(),
			frameCount: 0
		}
	});
	const frameData = {
		kind: "fenster",
		noPick: true,
		floorIdx: o.floorIdx,
		wallId: o.wallId,
		...fineWindowPart("frame")
	};
	let interior;
	if (profile) {
		const inner = profile.crown.map((p) => new THREE.Vector2(mid + (p.x - mid) * (1 - 2 * frameW / gw), spring + (p.y - spring) * (1 - frameW / rise)));
		interior = [
			new THREE.Vector2(gx + frameW, gy + footHeight),
			new THREE.Vector2(gx + gw - frameW, gy + footHeight),
			...inner.slice().reverse()
		];
		const crownUV = /* @__PURE__ */ new Map();
		let length = 0;
		for (let i = 0; i < inner.length; i++) {
			if (i) length += profile.crown[i].distanceTo(profile.crown[i - 1]);
			const a = profile.crown[i], b = inner[i];
			crownUV.set(a.x + "," + a.y, new THREE.Vector2(length, 0));
			crownUV.set(b.x + "," + b.y, new THREE.Vector2(length, b.distanceTo(a)));
		}
		if (curvedWindowWood(kit, space, [...profile.crown, ...inner.slice().reverse()], liningDepth, liningZ, fmat, {
			...frameData,
			windowArch: true
		}, (x, y) => crownUV.get(x + "," + y))) glass.userData.windowAssembly.frameCount++;
		if (lining) {
			const insetPane = new THREE.ShapeGeometry(new THREE.Shape(interior));
			const p = insetPane.attributes.position, uv = insetPane.attributes.uv;
			for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) - gx, p.getY(i) - gy);
			insetPane.applyMatrix4(space.matrixAt(zOff));
			glass.geometry.dispose();
			glass.geometry = insetPane;
		}
	}
	for (const [i, { x1, y1, x2, y2, z, w, h }] of sticks.entries()) {
		let member;
		if (profile && i >= borderStickCount) {
			const vertical = x1 === x2;
			const width = vertical && !frontOrBack ? h : w, depth = memberDepth(sticks[i], i);
			member = curvedWindowWood(kit, space, vertical ? clipWindowBar(interior, x1 - width / 2, x1 + width / 2, Math.min(y1, y2), Math.max(y1, y2)) : clipWindowBar(interior, Math.min(x1, x2), Math.max(x1, x2), y1 - h / 2, y1 + h / 2), depth, z, fmat, {
				...frameData,
				windowMuntin: true
			}, vertical ? (x, y) => new THREE.Vector2(y - gy, x - gx) : (x, y) => new THREE.Vector2(x - gx, y - gy));
		} else if (profile) {
			const vertical = x1 === x2, half = (vertical ? frameW : h) / 2;
			const a = vertical ? x1 - half : x1, b = vertical ? x1 + half : x2, c = vertical ? y1 : y1 - half, d = vertical ? y2 : y1 + half;
			member = curvedWindowWood(kit, space, [
				[a, c],
				[b, c],
				[b, d],
				[a, d]
			].map(([x, y]) => new THREE.Vector2(x, y)), liningDepth, liningZ, fmat, {
				...frameData,
				windowBorder: vertical ? "jamb" : "foot"
			}, vertical ? (x, y) => new THREE.Vector2(y - gy, x - gx) : (x, y) => new THREE.Vector2(x - gx, y - gy));
		} else member = kit.beam(space.toWorld(x1, y1, z), space.toWorld(x2, y2, z), w, h, fmat, frameData);
		if (member) glass.userData.windowAssembly.frameCount++;
	}
	const bankY = supportedArch || lining ? gy + bankHeight / 2 : wY - bankHeight / 2;
	const bankWing = supportedArch || o.masonryReveal || lining ? 0 : t * .25;
	const bankNormal = lining ? t * .645 : o.masonryReveal?.sillNormal ?? t * .42;
	kit.beam(space.toWorld(wX - bankWing, bankY, bankNormal), space.toWorld(wX + wW + bankWing, bankY, bankNormal), o.masonryReveal?.sillDepth ?? t * .55, bankHeight, fmat, {
		kind: "fensterbank",
		noPick: true,
		floorIdx: o.floorIdx,
		wallId: o.wallId,
		...fineWindowPart("bank")
	});
	if (win.shutters && win.shutters !== "keine") {
		const closed = pseudoRandom(seed, 9.9) > .94;
		const canL = !closed, canR = !closed;
		const sm = win.shutterMat;
		const sthk = .045;
		const sh = wH - .04, swd = wW / 2 - .015;
		const mkShutter = (cx, open) => {
			const s = kit.box(...space.toWorld(cx, wY + wH / 2, t * .34), swd, sh, sthk, sm, {
				kind: "fensterladen",
				wallId: o.wallId,
				floorIdx: o.floorIdx
			});
			s.quaternion.setFromRotationMatrix(space.matrixAt(0));
			for (const fy of [wY + wH * .18, wY + wH * .82]) kit.beam(space.toWorld(cx - swd / 2 + .02, fy, t * .34 + sthk / 2 + .003), space.toWorld(cx + swd / 2 - .02, fy, t * .34 + sthk / 2 + .003), .008, .028, mats.iron, {
				kind: "fensterladen",
				noPick: true,
				floorIdx: o.floorIdx,
				noShadow: true
			});
			return s;
		};
		const bayL = cl + t * .45, bayR = cl + cw - t * .45;
		const place = (cx) => {
			if (bayR - bayL < swd * 1.05) return;
			mkShutter(Math.max(bayL + swd / 2, Math.min(bayR - swd / 2, cx)), true);
		};
		place(canL ? wX - wW / 4 : wX + wW / 4);
		place(canR ? wX + wW + wW / 4 : wX + wW - wW / 4);
	}
}
function windowShape(style, w, h) {
	const s = new THREE.Shape();
	const r = w / 2;
	const sH = Math.max(.01, h - r);
	s.moveTo(0, 0);
	s.lineTo(w, 0);
	if (style === "rundbogen") {
		s.lineTo(w, sH);
		s.absarc(r, sH, r, 0, Math.PI, false);
	} else if (style === "spitzbogen") {
		s.lineTo(w, sH);
		s.bezierCurveTo(w, h * 1.05, r * 1.05, h, r, h);
		s.bezierCurveTo(r * .95, h, 0, h * 1.05, 0, sH);
	} else if (style === "flachbogen") {
		const fH = h - r * .4;
		s.lineTo(w, fH);
		s.absellipse(r, fH, r, r * .4, 0, Math.PI, false);
	} else {
		s.lineTo(w, h);
		s.lineTo(0, h);
	}
	s.closePath();
	return s;
}
function computeDoorSize(type, cw, storyH) {
	return {
		dW: type === "einzeltuer" ? Math.min(cw - .08, Math.max(.85, Math.min(cw * .78, 1.05))) : Math.min(cw - .08, Math.max(.95, Math.min(cw * .9, 1.9))),
		dH: Math.max(.2, Math.min(storyH - .06, type === "rundbogen" ? 2.5 : 2.1))
	};
}
function computeDoorLeafPlan({ dW, dH, timber, frame, stoneWall = false }) {
	const gap = .006, woodFrame = frame !== "stein" && !stoneWall;
	const side = (woodFrame ? timber * .45 : 0) + gap;
	const top = (woodFrame ? timber * .475 : 0) + gap;
	return {
		x: side,
		y: gap,
		width: dW - 2 * side,
		height: dH - top - gap,
		depth: timber * .3,
		gap
	};
}
function doorLeafShapes(type, plan) {
	const outline = windowShape(type === "rundbogen" ? "rundbogen" : "quadrat", plan.width, plan.height);
	if (type === "einzeltuer") return [outline];
	const pts = outline.getPoints(36);
	if (pts[0].equals(pts.at(-1))) pts.pop();
	return [-1, 1].map((side) => {
		const boundary = plan.width / 2 + side * plan.gap / 2, result = [];
		const inside = (p) => side * (p.x - boundary) >= 0;
		for (let i = 0; i < pts.length; i++) {
			const a = pts[i], b = pts[(i + 1) % pts.length];
			if (inside(a)) result.push(a.clone());
			if (inside(a) !== inside(b)) result.push(a.clone().lerp(b, (boundary - a.x) / (b.x - a.x)));
		}
		return new THREE.Shape(result);
	});
}
const actualEntranceSillSeatMaxDeltaM = 1e-6;
function actualEntrancePlanarFace(mesh, direction, label) {
	if (!mesh?.isMesh || !mesh.geometry || mesh.isSkinnedMesh || mesh.isInstancedMesh || Array.isArray(mesh.material)) throw new Error("Actual entrance butt placement needs one complete physical mesh: " + label);
	mesh.updateWorldMatrix(true, false, true);
	const geometry = mesh.geometry, position = geometry.attributes.position, index = geometry.index, count = index?.count ?? position?.count;
	if (!position || position.itemSize !== 3 || position.normalized || !Number.isInteger(count) || count < 3 || count % 3 || geometry.drawRange?.start !== 0 || Number.isFinite(geometry.drawRange?.count) && geometry.drawRange.count < count || geometry.morphAttributes?.position?.length) throw new Error("Actual entrance butt placement needs the complete source triangle roster: " + label);
	const n = direction.clone().normalize(), dominant = Math.max(Math.abs(n.x), Math.abs(n.y), Math.abs(n.z)), axis = Math.abs(n.x) === dominant ? 0 : Math.abs(n.y) === dominant ? 1 : 2;
	if (dominant < 1 - 1e-12 || [
		0,
		1,
		2
	].some((value) => value !== axis && Math.abs(n.getComponent(value)) > 1e-12)) throw new Error("Actual entrance butt placement requires a cardinal source normal: " + label);
	const triangles = [];
	for (let offset = 0; offset < count; offset += 3) {
		const points = [
			0,
			1,
			2
		].map((corner) => index ? index.getX(offset + corner) : offset + corner).map((id) => new THREE.Vector3(position.getX(id), position.getY(id), position.getZ(id)).applyMatrix4(mesh.matrixWorld)), cross = points[1].clone().sub(points[0]).cross(points[2].clone().sub(points[0])), area = cross.length() * .5;
		if (!Number.isFinite(area) || area === 0) throw new Error("Actual entrance butt placement encountered a degenerate source triangle: " + label);
		if (cross.multiplyScalar(1 / (area * 2)).dot(n) < 1 - 1e-10) continue;
		const plane = n.dot(points[0]);
		if (points.some((point) => Math.abs(n.dot(point) - plane) > 1e-12)) throw new Error("Actual entrance source face is not planar at the fixed 1e-12 m bound: " + label);
		triangles.push({
			points,
			plane,
			area
		});
	}
	if (!triangles.length) throw new Error("Actual entrance source has no finite outward triangle face: " + label);
	const plane = Math.max(...triangles.map((row) => row.plane)), face = triangles.filter((row) => Math.abs(row.plane - plane) <= 1e-12), axes = [
		0,
		1,
		2
	].filter((value) => value !== axis), min = axes.map((value) => Math.min(...face.flatMap((row) => row.points.map((point) => point.getComponent(value))))), max = axes.map((value) => Math.max(...face.flatMap((row) => row.points.map((point) => point.getComponent(value))))), areaM2 = face.reduce((sum, row) => sum + row.area, 0), rectangleAreaM2 = (max[0] - min[0]) * (max[1] - min[1]);
	if (max.some((value, index) => !(value > min[index])) || !(areaM2 > 0) || Math.abs(areaM2 - rectangleAreaM2) > 1e-12) throw new Error("Actual entrance source face is not a complete finite rectangle: " + label);
	return {
		plane,
		axis,
		axes,
		min,
		max,
		areaM2,
		triangleCount: face.length,
		rectangleAreaM2
	};
}
function actualEntranceFaceOverlapArea(first, second) {
	if (first.axis !== second.axis || JSON.stringify(first.axes) !== JSON.stringify(second.axes)) return 0;
	const extents = first.axes.map((_, index) => Math.min(first.max[index], second.max[index]) - Math.max(first.min[index], second.min[index]));
	return extents.every((value) => value > 0) ? extents[0] * extents[1] : 0;
}
function alignEntrancePodiumToActualSill(mesh, space, sillSources) {
	if (!Array.isArray(sillSources) || !sillSources.length) throw new Error("Actual entrance sill-seat source list is empty");
	const normal = space.n.clone().normalize(), podiumInner = actualEntrancePlanarFace(mesh, normal.clone().negate(), mesh.name || "Eingangspodest"), podiumPlane = -podiumInner.plane, matches = [];
	for (const sill of sillSources) {
		const sillOuter = actualEntrancePlanarFace(sill, normal, sill.name || "Schwelle"), areaM2 = actualEntranceFaceOverlapArea(podiumInner, sillOuter);
		if (areaM2 > 0) matches.push({
			sill,
			sillOuter,
			areaM2
		});
	}
	if (matches.length !== 1) throw new Error("Actual entrance landing needs exactly one finite same-wall sill face; found " + matches.length);
	const { sill, sillOuter, areaM2 } = matches[0], deltaM = sillOuter.plane - podiumPlane;
	if (!Number.isFinite(deltaM) || Math.abs(deltaM) > actualEntranceSillSeatMaxDeltaM) throw new Error("Actual entrance sill-plane correction exceeds the fixed 1 µm source-placement bound: " + deltaM);
	const before = mesh.matrix.clone(), positionBefore = mesh.position.clone(), quaternionBefore = mesh.quaternion.clone(), scaleBefore = mesh.scale.clone(), matrixAutoUpdateBefore = mesh.matrixAutoUpdate, geometry = mesh.geometry, material = mesh.material, positionArray = geometry.attributes.position?.array, indexArray = geometry.index?.array, worldTranslation = normal.clone().multiplyScalar(deltaM), parent = mesh.parent;
	try {
		if (parent) {
			parent.updateWorldMatrix(true, false, true);
			const origin = new THREE.Vector3().setFromMatrixPosition(mesh.matrixWorld), shifted = origin.clone().add(worldTranslation), localOrigin = parent.worldToLocal(origin.clone()), localShifted = parent.worldToLocal(shifted);
			mesh.position.add(localShifted.sub(localOrigin));
		} else mesh.position.add(worldTranslation);
		mesh.updateMatrix();
		mesh.updateWorldMatrix(true, false, true);
		const afterPlane = -actualEntrancePlanarFace(mesh, normal.clone().negate(), mesh.name || "Eingangspodest").plane, planeErrorM = Math.abs(afterPlane - sillOuter.plane);
		if (planeErrorM > 1e-12) throw new Error("Actual entrance landing did not reach the measured sill plane within 1e-12 m");
		if (mesh.geometry !== geometry || mesh.material !== material || mesh.geometry.attributes.position?.array !== positionArray || mesh.geometry.index?.array !== indexArray) throw new Error("Actual entrance placement changed source geometry or material references");
		return {
			schema: "actual-entrance-podium-whole-source-sill-plane-placement-v1",
			modelAssumption: true,
			poseOnly: true,
			sourceId: mesh.uuid,
			receiverId: sill.uuid,
			receiverName: sill.name,
			wallNormalWorld: normal.toArray(),
			measuredPodiumPlaneBeforeM: podiumPlane,
			measuredSillOuterPlaneM: sillOuter.plane,
			signedTranslationWorldM: worldTranslation.toArray(),
			signedCorrectionM: deltaM,
			measuredContactAreaM2: areaM2,
			sourcePlaneAfterM: afterPlane,
			planeErrorM,
			sourceGeometryReferencePreserved: true,
			sourcePositionArrayPreserved: true,
			sourceIndexArrayPreserved: true,
			materialReferencePreserved: true,
			matrixBefore: before.toArray(),
			matrixAfter: mesh.matrix.toArray(),
			cutConservationClaimed: false,
			wholeHouseApproved: false,
			capacityApproved: false
		};
	} catch (error) {
		mesh.position.copy(positionBefore);
		mesh.quaternion.copy(quaternionBefore);
		mesh.scale.copy(scaleBefore);
		mesh.matrix.copy(before);
		mesh.matrixAutoUpdate = matrixAutoUpdateBefore;
		mesh.matrixWorldNeedsUpdate = true;
		mesh.updateWorldMatrix(true, false, true);
		throw error;
	}
}
const revealXY = (v, i) => new THREE.Vector2(v[3 * i], v[3 * i + 1]);
const masonryRevealUV = {
	generateTopUV: (_, v, a, b, c) => [
		a,
		b,
		c
	].map((i) => revealXY(v, i)),
	generateSideWallUV: (_, v, a, b, c, d) => {
		const start = revealXY(v, a), end = revealXY(v, b);
		const across = new THREE.Vector2(end.y - start.y, start.x - end.x).setLength(v[3 * c + 2] - v[3 * a + 2]);
		return [
			start.add(across),
			end.add(across),
			revealXY(v, c),
			revealXY(v, d)
		];
	}
};
function stonePortalOutline({ wX, wY, wW, wH, style }, band) {
	const perimeter = windowShape(style, wW + band * 2, wH + band).getPoints(18).slice(1);
	for (const p of perimeter) {
		p.x += wX - band;
		p.y += wY;
	}
	return {
		band,
		perimeter
	};
}
function addDoor(kit, space, o) {
	const { cl, cw, yBot, storyH, timber: t, mats, door } = o;
	const type = door.type;
	const placement = o.opening;
	const { dW, dH } = placement ?? computeDoorSize(type, cw, storyH);
	const dX = placement?.dX ?? cl + (cw - dW) / 2;
	const clearW = dW - (door.frame === "stein" ? 0 : t * .9);
	const archLoss = type === "rundbogen" ? dW / 2 - Math.sqrt(Math.max(0, (dW / 2) ** 2 - .3 ** 2)) : 0;
	const lintelLoss = door.frame === "stein" || o.stoneWall ? 0 : t * .475;
	if (clearW < .6 || dH - Math.max(archLoss, lintelLoss) < 1.9) (kit.group.userData.constructionIssues ??= []).push("Eingang: Gefach oder Sturz zu eng für die festgelegte Durchgangshülle (60 cm / 1,90 m).");
	const movingStart = kit.group.children.length;
	const doorMat = door.mat;
	const zOff = -Math.max(t * .5, (o.wallDepth || 0) / 2) - .006 - t * .15;
	const leafPlan = computeDoorLeafPlan({
		dW,
		dH,
		timber: t,
		frame: door.frame,
		stoneWall: o.stoneWall
	});
	if (leafPlan.width <= 0 || leafPlan.height <= 0) {
		(kit.group.userData.constructionIssues ??= []).push("Eingang: kein Platz für ein Türblatt innerhalb des Rahmens.");
		return;
	}
	const origin = space.toWorld(dX + dW / 2, yBot, 0);
	const tangent = space.toWorld(dX + dW / 2 + 1, yBot, 0).map((v, i) => v - origin[i]);
	const normal = space.toWorld(dX + dW / 2, yBot, 1).map((v, i) => v - origin[i]);
	const portal = {
		origin,
		tangent,
		normal
	};
	const leafIds = [];
	for (const [i, shape] of doorLeafShapes(type, leafPlan).entries()) {
		const geo = new THREE.ExtrudeGeometry(shape, {
			depth: leafPlan.depth,
			bevelEnabled: false,
			curveSegments: 18
		});
		geo.applyMatrix4(new THREE.Matrix4().makeTranslation(dX + leafPlan.x, yBot + leafPlan.y, zOff - t * .15));
		geo.applyMatrix4(space.matrixAt(0));
		const panel = kit.add(new THREE.Mesh(geo, doorMat), {
			kind: "tuer",
			doorLeaf: true,
			doorFit: leafPlan,
			wallId: o.wallId,
			floorIdx: o.floorIdx
		});
		panel.userData.doorPanel = panel.uuid;
		const inwardSign = -new THREE.Vector3(...tangent).cross(new THREE.Vector3(...normal)).y;
		panel.userData.doorHinge = {
			origin: space.toWorld(dX + leafPlan.x + (i ? leafPlan.width : 0), yBot + leafPlan.y, zOff + t * .15),
			side: i ? "right" : "left",
			turnSign: inwardSign * (i ? -1 : 1)
		};
		if (i === 0) panel.userData.entrancePortal = portal;
		leafIds.push(panel.uuid);
	}
	const hY = yBot + dH * .45;
	const knobMat = mats.iron;
	if (type === "einzeltuer") kit.box(...space.toWorld(dX + dW * .8, hY, zOff + t * .12), .05, .05, .06, knobMat, {
		kind: "tuer",
		noPick: true,
		floorIdx: o.floorIdx,
		wallId: o.wallId
	});
	else {
		kit.box(...space.toWorld(dX + dW / 2 - .07, hY, zOff + t * .12), .045, .045, .06, knobMat, {
			kind: "tuer",
			noPick: true,
			floorIdx: o.floorIdx,
			wallId: o.wallId
		});
		kit.box(...space.toWorld(dX + dW / 2 + .07, hY, zOff + t * .12), .045, .045, .06, knobMat, {
			kind: "tuer",
			noPick: true,
			floorIdx: o.floorIdx,
			wallId: o.wallId
		});
	}
	for (const m of kit.group.children.slice(movingStart)) {
		m.userData.doorMovable = true;
		m.updateMatrix();
		m.userData.doorClosedMatrix = m.matrix.toArray();
		if (!m.userData.doorPanel) {
			const side = new THREE.Box3().setFromObject(m).getCenter(new THREE.Vector3()).sub(new THREE.Vector3(...origin)).dot(new THREE.Vector3(...tangent)) > 0 ? 1 : 0;
			m.userData.doorPanel = leafIds[Math.min(side, leafIds.length - 1)];
		}
	}
	if (door.frame === "stein" && mats.stone) {
		const arched = type === "rundbogen", style = arched ? "rundbogen" : "quadrat";
		const frame = placement?.stoneFrame ?? stonePortalOutline({
			wX: dX,
			wY: yBot,
			wW: dW,
			wH: dH,
			style
		}, t * 1.15);
		const fw = frame.band;
		const inset = Math.min(.016, fw * .18);
		const radius = dW / 2 - inset;
		const head = arched ? dH - dW / 2 + Math.sqrt(Math.max(0, radius * radius - .0961)) : dH - inset;
		const stop = placement?.stoneFrame && radius >= .31 && head > 1.91 ? inset : 0;
		const reveal = windowShape(style, dW - stop * 2, dH - stop).getPoints(o.stoneWall ? 16 : 24).slice(1).reverse();
		for (const p of reveal) {
			p.x += dX + stop;
			p.y += yBot;
		}
		const surround = new THREE.Shape([...frame.perimeter, ...reveal]);
		const embedded = !!placement?.stoneFrame;
		const projection = o.stoneWall && o.wallDepth ? Math.min(.035, t * .25) : 0;
		const thickness = embedded ? o.wallDepth + projection : t * .75;
		const back = embedded ? -o.wallDepth / 2 : projection ? o.wallDepth / 2 + projection - thickness : .004 - t * .37;
		const g2 = new THREE.ExtrudeGeometry(surround, {
			depth: thickness,
			bevelEnabled: false,
			curveSegments: 18,
			UVGenerator: masonryRevealUV
		});
		g2.translate(0, 0, back);
		g2.applyMatrix4(space.matrixAt(0));
		const dressed = portalStone({
			origin,
			tangent,
			width: dW - 2 * stop,
			height: dH - stop,
			band: fw + stop,
			arched
		}, mats.entranceStone?.[1] ?? mats.stone);
		kit.add(new THREE.Mesh(g2, dressed), {
			kind: "tuer",
			label: "Steingewände",
			noPick: true,
			wallId: o.wallId,
			floorIdx: o.floorIdx
		});
	} else if (!o.stoneWall) {
		kit.beam(space.toWorld(cl + t * .4, yBot + dH + t * .05, 0), space.toWorld(cl + cw - t * .4, yBot + dH + t * .05, 0), t * .95, t * 1.05, mats.timber, {
			kind: "sturzriegel",
			wallId: o.wallId,
			floorIdx: o.floorIdx
		});
		const jambStock = t * .9, jambTop = yBot + dH + t * .05;
		for (const [x, inward] of [[dX, 1], [dX + dW, -1]]) {
			let center = x, width = jambStock;
			const data = {
				kind: "staender",
				label: "Türständer",
				wallId: o.wallId,
				floorIdx: o.floorIdx
			};
			const base = space.toWorld(x, yBot, 0);
			const tangent = space.toWorld(x + inward, yBot, 0).map((v, i) => v - base[i]);
			const axis = Math.abs(tangent[0]) > .999999 ? 0 : Math.abs(tangent[2]) > .999999 ? 2 : -1;
			if (axis >= 0) for (const post of kit.group.children) {
				const u = post.userData;
				if (u.kind !== "staender" || !Number.isInteger(u.bay) || u.label || u.wallId !== o.wallId || u.floorIdx !== o.floorIdx || !u.a || !u.b) continue;
				const normalAxis = 2 - axis;
				if (Math.abs(u.a[normalAxis] - base[normalAxis]) > 1e-7 || Math.abs(u.b[axis] - u.a[axis]) > 1e-7) continue;
				const bounds = new THREE.Box3().setFromObject(post);
				const sign = Math.sign(tangent[axis]);
				const offset = sign * ((sign > 0 ? bounds.max.getComponent(axis) : bounds.min.getComponent(axis)) - base[axis]);
				const retained = jambStock / 2 - offset;
				if (sign * (u.a[axis] - base[axis]) >= 0 || retained >= width - 1e-7 || retained < .04 || bounds.min.y > base[1] + 1e-7 || bounds.max.y < space.toWorld(x, jambTop, 0)[1] - 1e-7) continue;
				width = retained;
				center = x + inward * (jambStock - width) / 2;
				data.doorJambRebate = {
					originalWidthM: jambStock,
					retainedWidthM: width,
					adjoiningPostBay: u.bay
				};
			}
			kit.beam(space.toWorld(center, yBot, 0), space.toWorld(center, jambTop, 0), axis === 0 ? width : jambStock, axis === 2 ? width : jambStock, mats.timber, data);
		}
		if (type !== "rundbogen" && storyH - dH > .12) kit.beam(space.toWorld(cl + cw / 2, yBot + dH + t, 0), space.toWorld(cl + cw / 2, yBot + storyH, 0), t * .8, t * .8, mats.timber, {
			kind: "staender",
			label: "Kämpferpfosten",
			noPick: true,
			wallId: o.wallId,
			floorIdx: o.floorIdx
		});
	}
	let stoneSill;
	if (o.stoneWall) {
		const back = o.sillBack ?? -Math.max(t, o.wallDepth || t) / 2, front = (o.wallDepth || t) * .5;
		portal.sillDepth = [back, front];
		const sill = kit.box(0, 0, 0, dW, .04, front - back, mats.entranceStone?.[0] ?? mats.stone, {
			kind: "tuerschwelle",
			label: "Steinschwelle",
			floorIdx: o.floorIdx,
			wallId: o.wallId
		});
		if (o.sillBack !== void 0) {
			sill.geometry.computeBoundingBox();
			sill.scale.z = (front - back) / sill.geometry.boundingBox.getSize(new THREE.Vector3()).z;
		}
		sill.applyMatrix4(new THREE.Matrix4().makeTranslation(dX + dW / 2, yBot - .02, (back + front) / 2));
		sill.applyMatrix4(space.matrixAt(0));
		applyWorldMetricMasonryUV(sill);
		stoneSill = sill;
	}
	if (o.sockelH !== void 0 && o.sockelH + yBot > .02) {
		const rise = o.sockelH + yBot;
		const steps = Math.max(1, Math.ceil(rise / .19));
		const stepH = rise / steps;
		const tread = .28;
		const stW = dW + .24;
		for (let s = 0; s < steps; s++) {
			const depth = s === 0 ? .85 : tread, off = (o.wallDepth || t) * .5 + (s === 0 ? depth / 2 : .85 + (s - .5) * tread);
			const blockH = rise - s * stepH;
			const material = mats.entranceStone?.[s % mats.entranceStone.length] ?? mats.stone;
			const m = kit.box(0, 0, 0, stW, blockH, depth, material, {
				kind: "treppe",
				label: s === 0 ? "Eingangspodest" : "Eingangsstufe",
				entranceStep: true,
				stepIndex: steps - s,
				noPick: s > 0,
				floorIdx: o.floorIdx,
				wallId: o.wallId
			});
			m.applyMatrix4(new THREE.Matrix4().makeTranslation(dX + dW / 2, -o.sockelH + blockH / 2, off));
			m.applyMatrix4(space.matrixAt(0));
			const placementReceipt = s === 0 && (o.actualEntranceSillSeat === true || stoneSill) ? alignEntrancePodiumToActualSill(m, space, stoneSill ? [stoneSill] : o.actualEntranceSillSources) : null;
			applyWorldMetricMasonryUV(m);
			if (placementReceipt) {
				m.userData.entrancePodiumPlacementReceipt = placementReceipt;
				if (stoneSill) m.userData.stoneThresholdReceiver = stoneSill.uuid;
			}
		}
	}
}

//#endregion
export { addDoor, addWindow, computeDoorLeafPlan, computeDoorSize, computeWindowRect, curvedWindowProfile, doorLeafShapes, masonryRevealUV, stonePortalOutline, timberWindowRails, windowShape };