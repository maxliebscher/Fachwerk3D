//#region ../src/core/patterns.js
const DECORATED_STYLES = [
	"geschweiftes_kreuz",
	"sternraute",
	"rautennetz",
	"katze_kopf",
	"katze_nase",
	"wappen_voll",
	"rune_othala",
	"rune_ingwaz",
	"herzform"
];
const LOWWIN_STYLES = [
	"ziergitter",
	"faecherrosette_rund",
	"faecherrosette_rund_voll",
	"faecherrosette_dreieck",
	"faecherrosette_dreieck_voll",
	"massive_fussbaender"
];
function patternSegments(style, cw, sh) {
	const T = [];
	const pre = [];
	const post = [];
	const push = (layer, kind, x1, y1, x2, y2, w = 1, curve = null) => T.push({
		layer,
		kind,
		x1,
		y1,
		x2,
		y2,
		w,
		curve
	});
	const cellX = 0, yBottom = 0;
	const cr = cw, yTop = sh;
	const midX = cw / 2, midY = sh / 2;
	switch (style) {
		case "geschweiftes_kreuz": {
			push("inner", "d", cellX, yBottom, cr, yTop, 2);
			push("inner", "d", cr, yBottom, cellX, yTop, 2);
			const rW = cw * .38, rH = sh * .38;
			const clipBox = {
				x: cellX,
				y: yBottom,
				w: cw,
				h: sh
			};
			post.push({
				type: "negative_ellipse",
				x: midX,
				y: yTop,
				rx: rW,
				ry: rH,
				clipBox
			});
			post.push({
				type: "negative_ellipse",
				x: midX,
				y: yBottom,
				rx: rW,
				ry: rH,
				clipBox
			});
			post.push({
				type: "negative_ellipse",
				x: cellX,
				y: midY,
				rx: rW,
				ry: rH,
				clipBox
			});
			post.push({
				type: "negative_ellipse",
				x: cr,
				y: midY,
				rx: rW,
				ry: rH,
				clipBox
			});
			break;
		}
		case "sternraute":
			push("inner", "d", cellX, yBottom, cr, yTop, .85);
			push("inner", "d", cr, yBottom, cellX, yTop, .85);
			push("inner", "d", midX, yBottom, cr, midY, .85);
			push("inner", "d", cr, midY, midX, yTop, .85);
			push("inner", "d", midX, yTop, cellX, midY, .85);
			push("inner", "d", cellX, midY, midX, yBottom, .85);
			break;
		case "geschweifte_streben": {
			const brustH = sh * .5;
			push("inner", "h", cellX, brustH, cr, brustH, .9);
			push("inner", "d", cellX, brustH, midX, yBottom, 1.1, {
				cx1: cw * .25,
				cy1: brustH,
				cx2: midX,
				cy2: sh * .15
			});
			push("inner", "d", cr, brustH, midX, yBottom, 1.1, {
				cx1: cr - cw * .25,
				cy1: brustH,
				cx2: midX,
				cy2: sh * .15
			});
			break;
		}
		case "faecherrosette_rund":
		case "faecherrosette_rund_voll": {
			const r = Math.min(cw * .45, sh * .45);
			pre.push({
				type: "arc",
				x: cellX,
				y: yBottom,
				r,
				a0: 0,
				a1: Math.PI / 2
			});
			pre.push({
				type: "arc",
				x: cr,
				y: yBottom,
				r,
				a0: Math.PI / 2,
				a1: Math.PI
			});
			if (style === "faecherrosette_rund") for (const [fx, fy] of [
				[.85, .35],
				[.7, .7],
				[.35, .85]
			]) {
				pre.push({
					type: "carving",
					x1: cellX,
					y1: yBottom,
					x2: cellX + r * fx,
					y2: yBottom + r * fy,
					w: .8
				});
				pre.push({
					type: "carving",
					x1: cr,
					y1: yBottom,
					x2: cr - r * fx,
					y2: yBottom + r * fy,
					w: .8
				});
			}
			break;
		}
		case "massive_fussbaender": {
			const fw = Math.min(cw * .45, sh * .45);
			push("inner", "d", cellX, yBottom + fw, cellX + fw, yBottom, 2.2, {
				cx1: fw * .15,
				cy1: fw * .7,
				cx2: fw * .3,
				cy2: fw * .15
			});
			push("inner", "d", cr, yBottom + fw, cr - fw, yBottom, 2.2, {
				cx1: cr - fw * .15,
				cy1: fw * .7,
				cx2: cr - fw * .3,
				cy2: fw * .15
			});
			break;
		}
		case "faecherrosette_dreieck":
		case "faecherrosette_dreieck_voll": {
			const r = Math.min(cw * .45, sh * .45);
			pre.push({
				type: "poly",
				points: [
					{
						x: cellX,
						y: yBottom
					},
					{
						x: cellX + r,
						y: yBottom
					},
					{
						x: cellX,
						y: yBottom + r
					}
				]
			});
			pre.push({
				type: "poly",
				points: [
					{
						x: cr,
						y: yBottom
					},
					{
						x: cr - r,
						y: yBottom
					},
					{
						x: cr,
						y: yBottom + r
					}
				]
			});
			if (style === "faecherrosette_dreieck") for (const [fx, fy] of [
				[.75, .25],
				[.5, .5],
				[.25, .75]
			]) {
				pre.push({
					type: "carving",
					x1: cellX,
					y1: yBottom,
					x2: cellX + r * fx,
					y2: yBottom + r * fy,
					w: .8
				});
				pre.push({
					type: "carving",
					x1: cr,
					y1: yBottom,
					x2: cr - r * fx,
					y2: yBottom + r * fy,
					w: .8
				});
			}
			break;
		}
		case "bogenfries": {
			const count = Math.max(2, Math.round(cw / .38));
			const aw = cw / count, ah = Math.min(aw * .5, sh * .2);
			const path = [{
				type: "M",
				x: cellX,
				y: yTop
			}, {
				type: "L",
				x: cellX,
				y: yTop - ah * .3
			}];
			for (let i = 0; i < count; i++) {
				const lx = cellX + i * aw, rx = lx + aw;
				path.push({
					type: "B",
					cx1: lx + aw * .1,
					cy1: yTop - ah,
					cx2: rx - aw * .1,
					cy2: yTop - ah,
					x: rx,
					y: yTop - ah * .3
				});
			}
			path.push({
				type: "L",
				x: cr,
				y: yTop
			});
			pre.push({
				type: "path",
				path
			});
			const brustH = sh * .4;
			push("inner", "h", cellX, brustH, cr, brustH, .8);
			push("inner", "d", cellX, yBottom, cr, brustH, .7);
			push("inner", "d", cr, yBottom, cellX, brustH, .7);
			break;
		}
		case "rautennetz":
			push("inner", "d", cellX, yBottom, cr, yTop, .8);
			push("inner", "d", cr, yBottom, cellX, yTop, .8);
			push("inner", "d", cellX, midY, midX, yTop, .8);
			push("inner", "d", midX, yBottom, cr, midY, .8);
			push("inner", "d", cr, midY, midX, yTop, .8);
			push("inner", "d", midX, yBottom, cellX, midY, .8);
			break;
		case "ziergitter": {
			const brustH = sh * .4;
			push("inner", "h", cellX, brustH, cr, brustH, .9);
			const count = 3, subW = cw / count;
			for (let i = 0; i < count; i++) {
				const lx = cellX + i * subW, rx = lx + subW;
				if (i > 0) push("inner", "v", lx, yBottom, lx, brustH, .7);
				push("inner", "d", lx, yBottom, rx, brustH, .6);
				push("inner", "d", rx, yBottom, lx, brustH, .6);
			}
			break;
		}
		case "wilder_mann_echt": {
			const h1 = sh * .35, h2 = sh * .65;
			push("frame", "v", midX, yBottom, midX, yTop, 1.4);
			push("inner", "h", cellX, h1, cr, h1, .9);
			push("inner", "h", cellX, h2, cr, h2, .9);
			push("inner", "d", cellX, yBottom, midX, h1, .85);
			push("inner", "d", cr, yBottom, midX, h1, .85);
			push("inner", "d", midX, h2, cellX, yTop, .85);
			push("inner", "d", midX, h2, cr, yTop, .85);
			break;
		}
		case "wilde_frau": {
			const h1 = sh * .33, h2 = sh * .66;
			push("inner", "h", cellX, h1, cr, h1, .9);
			push("inner", "h", cellX, h2, cr, h2, .9);
			push("inner", "d", cellX, yBottom, midX, h1, .85);
			push("inner", "d", cr, yBottom, midX, h1, .85);
			push("inner", "d", midX, h2, cellX, yTop, .85);
			push("inner", "d", midX, h2, cr, yTop, .85);
			const rX = cw * .25;
			push("inner", "d", midX, h1, cellX + rX, midY, .85);
			push("inner", "d", midX, h1, cr - rX, midY, .85);
			push("inner", "d", cellX + rX, midY, midX, h2, .85);
			push("inner", "d", cr - rX, midY, midX, h2, .85);
			break;
		}
		case "halber_mann":
			push("inner", "h", cellX, midY, cr, midY, .85);
			push("inner", "d", cellX, midY, cr, yBottom, .85);
			push("inner", "d", cellX, midY, cr, yTop, .85);
			break;
		case "geschwungene_raute": {
			const cpXL = cw * .3, cpXR = cr - cw * .3, cpYB = sh * .3, cpYT = yTop - sh * .3;
			push("inner", "d", midX, yTop, cellX, midY, .9, {
				cx1: cpXL,
				cy1: cpYT,
				cx2: cpXL,
				cy2: cpYT
			});
			push("inner", "d", midX, yTop, cr, midY, .9, {
				cx1: cpXR,
				cy1: cpYT,
				cx2: cpXR,
				cy2: cpYT
			});
			push("inner", "d", cellX, midY, midX, yBottom, .9, {
				cx1: cpXL,
				cy1: cpYB,
				cx2: cpXL,
				cy2: cpYB
			});
			push("inner", "d", cr, midY, midX, yBottom, .9, {
				cx1: cpXR,
				cy1: cpYB,
				cx2: cpXR,
				cy2: cpYB
			});
			break;
		}
		case "andreaskreuz":
			push("inner", "d", cellX, yBottom, cr, yTop, .9);
			push("inner", "d", cr, yBottom, cellX, yTop, .9);
			break;
		case "raute":
			push("inner", "d", midX, yBottom, cr, midY, .9);
			push("inner", "d", cr, midY, midX, yTop, .9);
			push("inner", "d", midX, yTop, cellX, midY, .9);
			push("inner", "d", cellX, midY, midX, yBottom, .9);
			break;
		case "bruestungskreuz": {
			const brustH = sh * .4;
			push("inner", "h", cellX, brustH, cr, brustH, .9);
			push("inner", "d", cellX, yBottom, cr, brustH, .8);
			push("inner", "d", cr, yBottom, cellX, brustH, .8);
			push("inner", "v", midX, brustH, midX, yTop, .8);
			break;
		}
		case "kopfbaender": {
			const bd = Math.min(cw * .3, sh * .3);
			push("inner", "d", cellX, yTop - bd, cellX + bd, yTop, .7);
			push("inner", "d", cr, yTop - bd, cr - bd, yTop, .7);
			push("inner", "d", cellX, yBottom + bd, cellX + bd, yBottom, .7);
			push("inner", "d", cr, yBottom + bd, cr - bd, yBottom, .7);
			break;
		}
		case "hessenmann": {
			const brustH = sh * .4, shoulderY = sh * .8;
			push("inner", "h", cellX, brustH, cr, brustH, .9);
			push("frame", "v", midX, brustH, midX, yTop, 1.2);
			push("inner", "d", cellX, yBottom, cr, brustH, .9);
			push("inner", "d", cr, yBottom, cellX, brustH, .9);
			push("inner", "d", midX, midY, cellX, shoulderY, 1);
			push("inner", "d", midX, midY, cr, shoulderY, 1);
			push("inner", "d", midX, yTop, cellX, midY, .9);
			push("inner", "d", midX, yTop, cr, midY, .9);
			break;
		}
		case "wilder_mann": {
			const leg = cw * .4, arm = cw * .4;
			push("inner", "d", midX, midY, midX - leg, yBottom, 1);
			push("inner", "d", midX, midY, midX + leg, yBottom, 1);
			push("inner", "d", midX, midY, midX - arm, yTop, 1);
			push("inner", "d", midX, midY, midX + arm, yTop, 1);
			break;
		}
		case "manbrust": {
			const brustH = sh * .4;
			push("inner", "h", cellX, brustH, cr, brustH, .8);
			push("inner", "d", cellX, yBottom, cr, brustH, .8);
			push("inner", "d", cr, yBottom, cellX, brustH, .8);
			push("inner", "d", midX, yTop, cellX, midY + .115, .8);
			push("inner", "d", midX, yTop, cr, midY + .115, .8);
			break;
		}
		case "schwaeb_mann": {
			const leg = cw * .4, arm = cw * .4, o = .115;
			push("inner", "d", midX, midY, midX - leg, yBottom, 1, {
				cx1: midX - leg / 2,
				cy1: .115,
				cx2: midX - leg / 2,
				cy2: .115
			});
			push("inner", "d", midX, midY, midX + leg, yBottom, 1, {
				cx1: midX + leg / 2,
				cy1: .115,
				cx2: midX + leg / 2,
				cy2: .115
			});
			push("inner", "d", midX, midY, midX - arm, yTop, 1, {
				cx1: midX - arm / 2,
				cy1: yTop - o,
				cx2: midX - arm / 2,
				cy2: yTop - o
			});
			push("inner", "d", midX, midY, midX + arm, yTop, 1, {
				cx1: midX + arm / 2,
				cy1: yTop - o,
				cx2: midX + arm / 2,
				cy2: yTop - o
			});
			break;
		}
		case "rhein_bund": {
			const brustH = sh * .4, faceH = sh * .8, o = .1725, o2 = .0575, o3 = .115;
			push("inner", "h", cellX, brustH, cr, brustH, .9);
			push("inner", "d", cellX, yBottom, cr, brustH, .8, {
				cx1: .1725,
				cy1: brustH - o2,
				cx2: .1725,
				cy2: brustH - o2
			});
			push("inner", "d", cr, yBottom, cellX, brustH, .8, {
				cx1: cr - o,
				cy1: brustH - o2,
				cx2: cr - o,
				cy2: brustH - o2
			});
			push("inner", "d", cellX, faceH, midX, yTop, .7, {
				cx1: cellX + cw * .3,
				cy1: faceH + o3,
				cx2: cellX + cw * .3,
				cy2: faceH + o3
			});
			push("inner", "d", cr, faceH, midX, yTop, .7, {
				cx1: cr - cw * .3,
				cy1: faceH + o3,
				cx2: cr - cw * .3,
				cy2: faceH + o3
			});
			break;
		}
		case "k_streben":
			push("inner", "h", cellX, midY, cr, midY, 1);
			push("inner", "d", midX, midY, cellX, yBottom, 1);
			push("inner", "d", midX, midY, cellX, yTop, 1);
			push("inner", "d", midX, midY, cr, yBottom, 1);
			push("inner", "d", midX, midY, cr, yTop, 1);
			break;
		case "fischgraet":
			push("inner", "d", cellX, yBottom, cr, yTop, .7);
			push("inner", "d", cr, yBottom, cellX, yTop, .7);
			break;
		case "herzform": {
			const hBottom = sh * .15, hTopDrop = sh * .8;
			push("inner", "v", midX, yBottom, midX, hBottom, 1.5);
			push("inner", "d", midX, hBottom, midX, hTopDrop, 1.5, {
				cx1: cellX - cw * .25,
				cy1: sh * .7,
				cx2: cellX + cw * .2,
				cy2: yTop + sh * .15
			});
			push("inner", "d", midX, hBottom, midX, hTopDrop, 1.5, {
				cx1: cr + cw * .25,
				cy1: sh * .7,
				cx2: cr - cw * .2,
				cy2: yTop + sh * .15
			});
			break;
		}
		case "herz_fortlaufend": {
			const hBottom = sh * .15, hTopDrop = sh * .8;
			push("inner", "d", cellX, hBottom, cellX, hTopDrop, 1.4, {
				cx1: cellX + cw * .75,
				cy1: sh * .7,
				cx2: cellX + cw * .3,
				cy2: yTop + sh * .15
			});
			push("inner", "d", cr, hBottom, cr, hTopDrop, 1.4, {
				cx1: cr - cw * .75,
				cy1: sh * .7,
				cx2: cr - cw * .3,
				cy2: yTop + sh * .15
			});
			break;
		}
		case "brezel_fries": {
			const amp = sh * .35;
			push("inner", "d", cellX, midY, midX, midY, 1.4, {
				cx1: cellX + cw * .1,
				cy1: midY + amp,
				cx2: midX - cw * .1,
				cy2: midY + amp
			});
			push("inner", "d", midX, midY, cr, midY, 1.4, {
				cx1: midX + cw * .1,
				cy1: midY - amp,
				cx2: cr - cw * .1,
				cy2: midY - amp
			});
			push("inner", "d", cellX, midY, midX, midY, 1.4, {
				cx1: cellX + cw * .1,
				cy1: midY - amp,
				cx2: midX - cw * .1,
				cy2: midY - amp
			});
			push("inner", "d", midX, midY, cr, midY, 1.4, {
				cx1: midX + cw * .1,
				cy1: midY + amp,
				cx2: cr - cw * .1,
				cy2: midY + amp
			});
			break;
		}
		case "peace":
			push("inner", "v", midX, yBottom, midX, yTop, 1.3);
			push("inner", "d", midX, sh * .55, cellX, sh * .1, 1.1);
			push("inner", "d", midX, sh * .55, cr, sh * .1, 1.1);
			break;
		case "peace_inv":
			push("inner", "v", midX, yBottom, midX, yTop, 1.3);
			push("inner", "d", midX, sh * .45, cellX, sh * .9, 1.1);
			push("inner", "d", midX, sh * .45, cr, sh * .9, 1.1);
			break;
		case "jugendstil": {
			const topCurv = sh * .4;
			push("inner", "v", midX, yBottom, midX, sh * .25, 1.4);
			push("inner", "d", midX, sh * .25, cellX, yTop, 1.3, {
				cx1: cellX + cw * .6,
				cy1: sh * .6,
				cx2: cellX,
				cy2: yTop - topCurv
			});
			push("inner", "d", midX, sh * .25, cr, yTop, 1.3, {
				cx1: cr - cw * .6,
				cy1: sh * .6,
				cx2: cr,
				cy2: yTop - topCurv
			});
			push("inner", "d", cellX, sh * .05, midX, sh * .25, 1, {
				cx1: cellX + cw * .3,
				cy1: yBottom,
				cx2: midX - cw * .1,
				cy2: sh * .1
			});
			push("inner", "d", cr, sh * .05, midX, sh * .25, 1, {
				cx1: cr - cw * .3,
				cy1: yBottom,
				cx2: midX + cw * .1,
				cy2: sh * .1
			});
			break;
		}
		case "katze_kopf": {
			const midY1 = sh * .35, midY2 = sh * .65;
			push("inner", "d", cellX, yBottom, midX, midY1, 1.5);
			push("inner", "d", cr, yBottom, midX, midY1, 1.5);
			push("inner", "v", midX, midY1, midX, midY2, 1.5);
			push("inner", "d", midX, midY2, cellX, yTop, 1.5);
			push("inner", "d", midX, midY2, cr, yTop, 1.5);
			push("inner", "d", cellX, yTop, midX, midY1, 1.5, {
				cx1: cellX + cw * .2,
				cy1: sh * .7,
				cx2: cellX + cw * .4,
				cy2: sh * .4
			});
			push("inner", "d", cr, yTop, midX, midY1, 1.5, {
				cx1: cr - cw * .2,
				cy1: sh * .7,
				cx2: cr - cw * .4,
				cy2: sh * .4
			});
			break;
		}
		case "katze_nase": {
			const nBot = sh * .3, nTop = sh * .6, wOffset = cw * .21;
			push("inner", "d", cellX, yTop, midX, nBot, 1.6);
			push("inner", "d", cr, yTop, midX, nBot, 1.6);
			push("inner", "h", midX - wOffset, nTop, midX + wOffset, nTop, 1.6);
			push("inner", "v", midX, yBottom, midX, nBot, 1.6);
			break;
		}
		case "wappen_voll":
			push("inner", "h", cellX + cw * .1, yTop - sh * .1, cr - cw * .1, yTop - sh * .1, 1.3);
			push("inner", "d", cellX + cw * .1, yTop - sh * .1, midX, sh * .1, 1.4, {
				cx1: cellX + cw * .1,
				cy1: sh * .4,
				cx2: midX - cw * .2,
				cy2: sh * .1
			});
			push("inner", "d", cr - cw * .1, yTop - sh * .1, midX, sh * .1, 1.4, {
				cx1: cr - cw * .1,
				cy1: sh * .4,
				cx2: midX + cw * .2,
				cy2: sh * .1
			});
			break;
		case "wappen_halb": {
			const yShieldBot = sh * .15, yShieldTop = yTop - sh * .15;
			push("inner", "h", cellX, yShieldTop, cr, yShieldTop, 1.4);
			push("inner", "d", cr, yShieldTop, cr, yShieldBot, 1.6, {
				cx1: cr - cw * .5,
				cy1: yShieldTop,
				cx2: cr - cw * .5,
				cy2: yShieldBot + sh * .2
			});
			push("inner", "d", cellX, yShieldTop, cellX, yShieldBot, 1.6, {
				cx1: cellX + cw * .5,
				cy1: yShieldTop,
				cx2: cellX + cw * .5,
				cy2: yShieldBot + sh * .2
			});
			break;
		}
		case "eier_fries":
			push("inner", "d", cellX, yBottom, midX, midY, 1.2, {
				cx1: cellX + cw * .3,
				cy1: yBottom,
				cx2: midX,
				cy2: sh * .2
			});
			push("inner", "d", cr, yBottom, midX, midY, 1.2, {
				cx1: cr - cw * .3,
				cy1: yBottom,
				cx2: midX,
				cy2: sh * .2
			});
			push("inner", "d", cellX, yTop, midX, midY, 1.2, {
				cx1: cellX + cw * .3,
				cy1: yTop,
				cx2: midX,
				cy2: yTop - sh * .2
			});
			push("inner", "d", cr, yTop, midX, midY, 1.2, {
				cx1: cr - cw * .3,
				cy1: yTop,
				cx2: midX,
				cy2: yTop - sh * .2
			});
			break;
		case "fischblase":
			push("inner", "d", midX, yBottom, midX, yTop, 1.4, {
				cx1: cellX - cw * .25,
				cy1: sh * .4,
				cx2: midX,
				cy2: yTop
			});
			push("inner", "d", midX, yBottom, midX, yTop, 1.4, {
				cx1: midX + cw * .3,
				cy1: sh * .1,
				cx2: cr + cw * .1,
				cy2: yTop - sh * .3
			});
			break;
		case "rune_othala": {
			const qYBot = sh * .3, rMidY = sh * .6;
			push("inner", "d", midX, yTop - sh * .05, cellX + cw * .2, rMidY, 1.2);
			push("inner", "d", midX, yTop - sh * .05, cr - cw * .2, rMidY, 1.2);
			push("inner", "d", cellX + cw * .2, rMidY, midX, qYBot, 1.2);
			push("inner", "d", cr - cw * .2, rMidY, midX, qYBot, 1.2);
			push("inner", "d", midX, qYBot, cellX + cw * .1, yBottom, 1.2);
			push("inner", "d", midX, qYBot, cr - cw * .1, yBottom, 1.2);
			break;
		}
		case "runen":
			push("inner", "d", cellX, yTop, cr, yBottom, 1.4);
			break;
		case "rune_tiwaz":
			push("inner", "v", midX, yBottom, midX, yTop, 1.3);
			push("inner", "d", midX, yTop, cellX + cw * .2, yTop - sh * .35, 1.2);
			push("inner", "d", midX, yTop, cr - cw * .2, yTop - sh * .35, 1.2);
			break;
		case "rune_ingwaz":
			push("inner", "d", midX, yTop - sh * .15, cellX + cw * .25, midY, 1.2);
			push("inner", "d", midX, yTop - sh * .15, cr - cw * .25, midY, 1.2);
			push("inner", "d", cellX + cw * .25, midY, midX, sh * .15, 1.2);
			push("inner", "d", cr - cw * .25, midY, midX, sh * .15, 1.2);
	}
	return {
		timbers: T,
		pre,
		post
	};
}
function pseudoRandom(seedA, seedB) {
	const x = Math.sin(seedA * 12.9898 + seedB * 78.233) * 43758.5453;
	return x - Math.floor(x);
}

//#endregion
export { DECORATED_STYLES, LOWWIN_STYLES, patternSegments, pseudoRandom };