import { pentRoofCarvingFits } from "./pentRoof.js";
import { pseudoRandom } from "../core/patterns.js";
import { lighten, simpleMaterial } from "../three/materials.js";
import * as THREE from "three";

//#region ../src/gen/decor.js
const DECOR_SCHEMES = {
	hist1: {
		red: "#991b1b",
		blue: "#1e3a8a",
		gold: "#ca8a04",
		green: "#166534"
	},
	hist2: {
		red: "#1e3a8a",
		blue: "#ca8a04",
		gold: "#fde047",
		green: "#1e404f"
	},
	harmony: {
		red: "#c2410c",
		blue: "#7c2d12",
		gold: "#eab308",
		green: "#3f6212"
	},
	artnouveau: {
		red: "#9d174d",
		blue: "#1e40af",
		gold: "#fbbf24",
		green: "#065f46"
	},
	nature: {
		red: "#451a03",
		blue: "#78350f",
		gold: "#d97706",
		green: "#422006"
	}
};
function buildEgCorners(kit, { cfg, dims, mats, floorMeta }) {
	const style = cfg.egCorners;
	if (!style || style === "gerade" || floorMeta.length < 2) return;
	const sideOpt = cfg.egCornersSide || "both";
	const t = dims.timber;
	const eg = floorMeta[0], og = floorMeta[1];
	const nextOverhang = og.oh - eg.oh;
	if (nextOverhang < .03) return;
	const jg = og.y0 - (eg.y0 + eg.h);
	const yBottom = eg.y0;
	const storyH = eg.h;
	const corbelTopY = eg.y0 + eg.h + jg;
	const lipY = corbelTopY - Math.min(.29, nextOverhang * .4);
	const curveStartY = yBottom + storyH * .15;
	const zFront = eg.d / 2;
	const egMat = cfg.floors[0].material;
	const mat = egMat === "stone" ? mats.stone : egMat === "brick" ? mats.brick : egMat === "plaster2" ? mats.plaster2 : mats.plaster;
	const mkSide = (isLeft) => {
		const sgn = isLeft ? -1 : 1;
		const xWall = sgn * eg.w / 2;
		const xOuter = sgn * (eg.w / 2 + nextOverhang);
		const s = new THREE.Shape();
		const X = (v) => v * sgn;
		s.moveTo(xWall, yBottom);
		s.lineTo(xWall, corbelTopY);
		s.lineTo(xOuter, corbelTopY);
		s.lineTo(xOuter, lipY);
		if (style === "geschwungen") {
			const pullYTop = lipY - storyH * .5, pullYBot = curveStartY + storyH * .3;
			s.bezierCurveTo(xOuter, pullYTop, xWall, pullYBot, xWall, curveStartY);
		} else if (style === "abgeschraegt") s.lineTo(xWall, curveStartY);
		else if (style === "verzahnt") {
			const vStartY = yBottom + storyH * .45;
			const dy = lipY - vStartY;
			xWall - X(nextOverhang * .85) * 1 + X(0);
			sgn * (eg.w / 2 + nextOverhang * .85);
			const stepX1 = sgn * (eg.w / 2 + nextOverhang * .85);
			const stepX2 = sgn * (eg.w / 2 + nextOverhang * .45);
			const stepY1 = lipY - dy * .35, stepY2 = lipY - dy * .7;
			s.bezierCurveTo(xOuter, stepY1, stepX1, lipY, stepX1, stepY1);
			s.bezierCurveTo(stepX1, stepY2, stepX2, stepY1, stepX2, stepY2);
			s.bezierCurveTo(stepX2, vStartY, xWall, stepY2, xWall, vStartY);
		} else if (style === "pfeiler") {
			const baseH = storyH * .22, capH = storyH * .25;
			sgn * (eg.w / 2 + nextOverhang * .6 - nextOverhang);
			sgn * (eg.w / 2 - (nextOverhang * .6 - nextOverhang) * -1);
			sgn * (eg.w / 2 + nextOverhang - nextOverhang * .6) * 1;
			const xShaft2 = sgn * (eg.w / 2 + nextOverhang * .4);
			sgn * (eg.w / 2 + nextOverhang * .85 - nextOverhang * 0);
			const xBase2 = sgn * (eg.w / 2 - nextOverhang * 0 + nextOverhang * .85);
			s.bezierCurveTo(xOuter, lipY - capH * .4, xShaft2, lipY - capH * .1, xShaft2, lipY - capH);
			s.lineTo(xShaft2, yBottom + baseH);
			s.lineTo(xBase2, yBottom + baseH * .75);
			s.lineTo(xBase2, yBottom + baseH * .25);
			s.lineTo(sgn * (eg.w / 2 + nextOverhang * .85 * .9), yBottom);
		}
		s.lineTo(xWall, yBottom);
		s.closePath();
		const depth = t * 1.5;
		const geo = new THREE.ExtrudeGeometry(s, {
			depth,
			bevelEnabled: false,
			curveSegments: 16
		});
		geo.translate(0, 0, zFront - depth + t * .35);
		kit.add(new THREE.Mesh(geo, mat), {
			kind: "konsole",
			label: `EG-Auskragung (${style})`,
			floorIdx: 0
		});
		if (style === "pfeiler" && dims.sockelH > .02) {
			const px = sgn * (eg.w / 2 + nextOverhang * .4);
			kit.box((xWall + px) / 2, yBottom / 2, zFront - t * .3, Math.abs(px - xWall), yBottom, t * 1.4, mats.stone, {
				kind: "sockel",
				label: "Eckpfeiler",
				floorIdx: 0
			});
		}
	};
	if (sideOpt === "left" || sideOpt === "both") mkSide(true);
	if (sideOpt === "right" || sideOpt === "both") mkSide(false);
}
function tone(hex, woodHex, f = .45) {
	const p = (s) => [
		parseInt(s.slice(1, 3), 16),
		parseInt(s.slice(3, 5), 16),
		parseInt(s.slice(5, 7), 16)
	];
	const a = p(hex), b = p(woodHex);
	return "#" + a.map((v, i) => Math.round(v * (1 - f) + b[i] * f).toString(16).padStart(2, "0")).join("");
}
function buildGlobalDecor(kit, { cfg, dims, mats, floorMeta, timberColor }) {
	const amount = parseInt(cfg.globalDecor) / 100;
	if (!amount) return;
	const scheme = DECOR_SCHEMES[cfg.decorScheme] || DECOR_SCHEMES.hist1;
	const wood = timberColor || "#2d1b15";
	const t = dims.timber;
	const cols = dims.cols;
	const matGold = simpleMaterial(tone(scheme.gold, wood, .25), .6);
	const matRed = simpleMaterial(tone(scheme.red, wood, .4), .75);
	const matGreen = simpleMaterial(tone(scheme.green, wood, .4), .75);
	const matCarve = simpleMaterial(lighten(wood, 18), .8);
	for (let j = 1; j < floorMeta.length; j++) {
		const fm = floorMeta[j];
		const zF = fm.d / 2 + t / 2 + .006;
		const yBot = fm.y0;
		for (let i = 0; i < cols; i++) {
			const cl = -fm.w / 2 + i * fm.w / cols;
			const cw = fm.w / cols;
			const isLeftCorner = i === 0, isRightCorner = i === cols - 1;
			if (pseudoRandom(i * 11, j * 7) < amount * .8) {
				const rType = pseudoRandom(i, j * 3);
				if (rType < .3) {
					const n = Math.floor(cw / .075);
					for (let k = 0; k < n; k++) if (pseudoRandom(k, i * 3 + j) < .8) {
						const hgt = .026 + pseudoRandom(k * 2, j) * .022;
						kit.box(cl + .09 + k * .075, yBot + t * .48, zF, .02, hgt, .006, matGold, {
							kind: "zierform",
							label: "Inschrift",
							wallId: "front",
							floorIdx: j,
							noPick: k > 0,
							noShadow: true
						});
					}
				} else if (rType < .55) {
					const w = cw - .24;
					const y = yBot + t * .48;
					kit.curvedBeam([
						cl + .12,
						y,
						zF
					], [
						cl + .12 + w * .3,
						y + .035,
						zF
					], [
						cl + .12 + w * .6,
						y - .035,
						zF
					], [
						cl + .12 + w,
						y,
						zF
					], .008, .02, matGreen, {
						kind: "zierform",
						label: "Rankenfries",
						wallId: "front",
						floorIdx: j,
						noShadow: true
					});
					kit.curvedBeam([
						cl + .12,
						y,
						zF
					], [
						cl + .12 + w * .35,
						y - .035,
						zF
					], [
						cl + .12 + w * .65,
						y + .035,
						zF
					], [
						cl + .12 + w,
						y,
						zF
					], .008, .02, matGold, {
						kind: "zierform",
						noPick: true,
						wallId: "front",
						floorIdx: j,
						noShadow: true
					});
				} else if (rType < .78) {
					const rS = Math.min(cw * .3, .42);
					const cx = cl + cw / 2;
					const segs = 7;
					for (let k = 0; k <= segs; k++) {
						const a = k / segs * Math.PI;
						kit.beam([
							cx,
							yBot + t * .95,
							zF
						], [
							cx + Math.cos(a) * rS,
							yBot + t * .95 + Math.sin(a) * rS * .55,
							zF
						], .006, .016, k % 2 ? matCarve : matGold, {
							kind: "zierform",
							label: "Fächerrosette (Schnitzerei)",
							noPick: k > 0,
							wallId: "front",
							floorIdx: j,
							noShadow: true
						});
					}
				}
			}
			if ((isLeftCorner || isRightCorner) && pseudoRandom(j, 99) < amount * .9) {
				const cx = isLeftCorner ? cl : cl + cw;
				const n = Math.floor(fm.h / .09);
				for (let k = 1; k < n; k++) {
					const g = new THREE.SphereGeometry(.02, 7, 5);
					g.scale(1, 1.7, .5);
					g.rotateZ(.5);
					g.translate(cx, yBot + k * .09, zF + .002);
					if (!pentRoofCarvingFits(kit.group, j, g)) {
						g.dispose();
						continue;
					}
					kit.add(new THREE.Mesh(g, matCarve), {
						kind: "zierform",
						label: "Taustab",
						wallId: "front",
						floorIdx: j,
						noPick: k > 1,
						noShadow: true
					});
				}
			}
			if (i > 0 && !isRightCorner && pseudoRandom(i * 5, j * 13) < amount * .5) {
				const rType = pseudoRandom(j, i * 2);
				const cx = cl;
				if (rType < .5) {
					const n = Math.floor(fm.h / .12);
					for (let k = 1; k < n; k++) {
						const g = new THREE.SphereGeometry(.017, 7, 5);
						g.translate(cx, yBot + k * .12, zF + .002);
						if (!pentRoofCarvingFits(kit.group, j, g)) {
							g.dispose();
							continue;
						}
						kit.add(new THREE.Mesh(g, matGold), {
							kind: "zierform",
							label: "Perlstab",
							wallId: "front",
							floorIdx: j,
							noPick: k > 1,
							noShadow: true
						});
					}
				} else if (rType < .75) {
					const s = new THREE.Shape();
					const w = t * 1.1, hh = t * 1.45;
					s.moveTo(-w / 2, hh / 2);
					s.lineTo(w / 2, hh / 2);
					s.lineTo(w / 2, -hh * .08);
					s.quadraticCurveTo(w / 2, -hh / 2, 0, -hh / 2);
					s.quadraticCurveTo(-w / 2, -hh / 2, -w / 2, -hh * .08);
					s.closePath();
					const g = new THREE.ExtrudeGeometry(s, {
						depth: .022,
						bevelEnabled: false
					});
					g.translate(cx, yBot + fm.h * .48, zF);
					if (!pentRoofCarvingFits(kit.group, j, g)) {
						g.dispose();
						continue;
					}
					kit.add(new THREE.Mesh(g, matRed), {
						kind: "zierform",
						label: "Wappenschild",
						wallId: "front",
						floorIdx: j,
						noShadow: true
					});
					kit.box(cx, yBot + fm.h * .48, zF + .024, w * .32, hh * .42, .006, matGold, {
						kind: "zierform",
						wallId: "front",
						floorIdx: j,
						noPick: true,
						noShadow: true
					});
				} else {
					const g = new THREE.SphereGeometry(t * .42, 9, 7);
					g.scale(.8, 1.05, .4);
					g.translate(cx, yBot + fm.h * .66, zF);
					if (!pentRoofCarvingFits(kit.group, j, g)) {
						g.dispose();
						continue;
					}
					kit.add(new THREE.Mesh(g, matCarve), {
						kind: "neidkopf",
						label: "Geschnitzte Maske",
						wallId: "front",
						floorIdx: j,
						noShadow: true
					});
				}
			}
		}
	}
}
function buildRuine(kit, { cfg, dims, mats, floorMeta }) {
	if (cfg.ruine !== "overlay") return;
	const eg = floorMeta[0];
	const egH = eg.h;
	const minY = eg.y0 + egH * .12, maxY = eg.y0 + egH * .8;
	const t = dims.timber;
	const walls = [
		{
			o: [-eg.w / 2, eg.d / 2],
			u: [1, 0],
			len: eg.w,
			n: [0, 1],
			id: "front"
		},
		{
			o: [eg.w / 2, -eg.d / 2],
			u: [-1, 0],
			len: eg.w,
			n: [0, -1],
			id: "back"
		},
		{
			o: [-eg.w / 2, -eg.d / 2],
			u: [0, 1],
			len: eg.d,
			n: [-1, 0],
			id: "left"
		},
		{
			o: [eg.w / 2, eg.d / 2],
			u: [0, -1],
			len: eg.d,
			n: [1, 0],
			id: "right"
		}
	];
	let seedI = 0;
	for (const w of walls) {
		const segs = 12;
		const shape = new THREE.Shape();
		shape.moveTo(0, 0);
		shape.lineTo(w.len, 0);
		for (let i = segs; i >= 0; i--) {
			const x = i / segs * w.len;
			const y = minY - eg.y0 + pseudoRandom(i * 3.1, seedI * 7 + 1) * (maxY - minY);
			shape.lineTo(x, y);
		}
		shape.closePath();
		const depth = t * 1.5;
		const geo = new THREE.ExtrudeGeometry(shape, {
			depth,
			bevelEnabled: false
		});
		const m = new THREE.Matrix4();
		const ux = w.u[0], uz = w.u[1];
		const nx = w.n[0] ?? 0, nz = w.n[1] ?? 0;
		m.makeBasis(new THREE.Vector3(ux, 0, uz), new THREE.Vector3(0, 1, 0), new THREE.Vector3(nx, 0, nz));
		m.setPosition(w.o[0] + nx * (-depth + t * .4), eg.y0, w.o[1] + nz * (-depth + t * .4));
		geo.applyMatrix4(m);
		kit.add(new THREE.Mesh(geo, mats.rugged), {
			kind: "sockel",
			label: "Mauerreste (Ruine)",
			wallId: w.id,
			floorIdx: 0
		});
		seedI++;
	}
}

//#endregion
export { DECOR_SCHEMES, buildEgCorners, buildGlobalDecor, buildRuine };