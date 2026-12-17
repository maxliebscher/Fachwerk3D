import { floorCoverHeight, joistHeight } from "../gen/floorDimensions.js";
import { deriveDims, resolveTurretStoreys } from "./params.js";

//#region ../src/core/validate.js
const SCHAU_SHAPES = ["stufe", "barock"];
const MASSIV_MATS = ["stone"];
function normalizeConfig(cfgIn) {
	const cfg = JSON.parse(JSON.stringify(cfgIn));
	const log = [];
	const set = (obj, key, val, grund) => {
		if (obj[key] === val) return;
		log.push(`${grund}: ${key} ${obj[key]} -> ${val}`);
		obj[key] = val;
	};
	const runs = ["left", "right"].map((side) => resolveTurretStoreys(cfg.floors || [], side));
	for (const [i, f] of (cfg.floors || []).entries()) {
		const present = runs.map((r) => r && i >= r.sStart && i <= r.sEnd);
		set(f, "turret", present[0] ? present[1] ? "both" : "left" : present[1] ? "right" : "none", "Eckturm: gemeinsame Geschossfolge für Schaft und Fassadenöffnungen");
	}
	for (let i = 0; i < (cfg.gables || []).length; i++) {
		const g = cfg.gables[i];
		const schau = SCHAU_SHAPES.includes(g.shape);
		if (g.mat === "roof") set(g, "mat", "plaster", `Giebel ${i}: Dachdeckung ist kein Wandmaterial`);
		if (schau) {
			if (g.style !== "leer") set(g, "style", "leer", `Giebel ${i}: Blendmauer traegt kein Fachwerk`);
			if (g.mat === "inherit_floor") set(g, "mat", "plaster", `Giebel ${i}: Blendmauer wird verputzt`);
		} else if (MASSIV_MATS.includes(g.mat)) {
			if (g.style !== "leer" && g.style !== "stein_bogen") set(g, "style", "leer", `Giebel ${i}: Steinwand hat keine Gefache`);
		}
		if (g.shape === "stufe") {
			const st = Math.min(Math.max(parseInt(g.steps) || 4, 3), 8);
			if (String(st) !== String(g.steps)) set(g, "steps", String(st), `Giebel ${i}: 3 bis 8 Stufen`);
		}
	}
	if (SCHAU_SHAPES.includes(cfg.dormShape) && cfg.dormGable !== "leer") set(cfg, "dormGable", "leer", "Zwerchhaus: Blendmauer traegt kein Fachwerk");
	for (let i = 0; i < (cfg.floors || []).length; i++) {
		const f = cfg.floors[i];
		if (MASSIV_MATS.includes(f.material) && f.style !== "skelett" && f.style !== "stein_bogen") set(f, "style", "skelett", `Etage ${i}: Steinwand kennt nur Mauerwerk und Boegen`);
		if (MASSIV_MATS.includes(f.material) && parseFloat(f.overhang) > 0) set(f, "overhang", "0", `Etage ${i}: Massivwand kragt nicht aus`);
		if (parseFloat(f.overhang) < .5 && f.decor !== "none") set(f, "decor", "none", `Etage ${i}: Zier der Auskragung ohne Auskragung`);
	}
	if (cfg.hasGable && cfg.floors && cfg.floors.length > 1) {
		const top = cfg.floors[cfg.floors.length - 1];
		if (top.oriel && top.oriel !== "none") {
			const unter = cfg.floors[cfg.floors.length - 2];
			if (unter.oriel === "none" || !unter.oriel) set(unter, "oriel", top.oriel, "Erker: rutscht unter die Traufe");
			set(top, "oriel", "none", "Erker: nicht im Traufgeschoss");
		}
	}
	if (cfg.floors?.[0] && MASSIV_MATS.includes(cfg.floors[0].material) && cfg.sockelStyle === "holz_pfeiler") set(cfg, "sockelStyle", "stein_gerade", "Sockel: Steinwand steht nicht auf Holzpfeilern");
	if (cfg.turretStyle && cfg.turretStyle.startsWith("massiv_")) {}
	if (cfg.three?.interior?.enabled) {
		const d = deriveDims(cfg), t = d.timber;
		for (let i = 0; i < d.floors.length; i++) {
			if (d.width + 2 * (i ? d.floors[i].overhang : 0) <= 5) continue;
			const above = i + 1 < d.floors.length ? Math.max(d.floors[i + 1].joistGap, t * 1.2) : cfg.hasGable ? Math.max(parseInt(cfg.corniceH) * .0115, t * 1.3) : t * 1.5;
			const needed = 1.9 + (i ? floorCoverHeight(cfg.three.interior.floorBoards) : .04) + joistHeight(t, above) * 1.15 - .01 + .05;
			if (d.floors[i].h < needed) set(cfg.floors[i], "height", String(Math.ceil(needed / d.bayW * 100) / 100), `Etage ${i}: Durchgang unter Unterzug benötigt mehr Geschosshöhe (Modellannahme 1,90 m)`);
		}
	}
	if (cfg.three?.interior?.enabled && cfg.doorType === "rundbogen" && cfg.floors?.length) {
		const d = deriveDims(cfg), t = d.timber;
		const power = Math.pow(4, parseFloat(cfg.asym) || 0);
		let needed = 0;
		for (let i = 0; i < d.cols; i++) {
			const cw = (Math.pow((i + 1) / d.cols, power) - Math.pow(i / d.cols, power)) * d.width;
			const width = Math.min(cw - .08, Math.max(.95, Math.min(cw * .9, 1.9)));
			if (width < .6) continue;
			const r = width / 2, loss = r - Math.sqrt(Math.max(0, r * r - .09));
			const frameLoss = cfg.doorFrame === "stein" ? 0 : t * .475;
			const wallAllowance = cfg.floors[0].material === "stone" ? .04 : 2 * t;
			needed = Math.max(needed, wallAllowance + .06 + 1.9 + Math.max(loss, frameLoss) + .02);
		}
		if (d.floors[0].h < needed) set(cfg.floors[0], "height", String(Math.ceil(needed / d.bayW * 100) / 100), "EG: Rundbogen benötigt lichte Durchgangshöhe auch neben dem Scheitel (Modellhülle 60 cm / 1,90 m)");
	}
	return {
		cfg,
		log
	};
}

//#endregion
export { MASSIV_MATS, SCHAU_SHAPES, normalizeConfig };