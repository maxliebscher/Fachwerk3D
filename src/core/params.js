//#region ../src/core/params.js
const TIMBER_PRESETS = {
	default: "#2d1b15",
	yellow: "#70520f",
	green: "#1c4a2d",
	red: "#8b3030",
	teal: "#1e404f",
	lilac: "#3e2348",
	rose: "#D76582"
};
function defaultFloor(i = 0) {
	return {
		style: "skelett",
		material: "plaster",
		height: "1.6",
		overhang: i === 0 ? 0 : "20",
		decor: i === 0 ? "none" : "knaggen",
		decorFill: "filled",
		decorH: "30",
		arches: "4",
		archType: "rund",
		turret: "none",
		oriel: "none",
		pentRoof: "none"
	};
}
function defaultGable() {
	return {
		shape: "sattel",
		mat: "plaster",
		style: "fachwerk_classic",
		pitch: "1.2",
		steps: "5",
		stepHeight: "0.95",
		tiers: "2"
	};
}
function defaultConfig() {
	return {
		version: "0.6.4.7",
		rows: "2",
		cols: "6",
		thick: "7",
		sockel: true,
		sockelH: "40",
		sockelStyle: "stein_gerade",
		sockelQuader: "none",
		ruine: "none",
		doorType: "einzeltuer",
		doorFrame: "holz",
		doorPos: "2",
		egCorners: "gerade",
		egCornersSide: "both",
		winFrame: true,
		hasGable: true,
		gableCount: "1",
		sideDormerCount: "0",
		sideDormerStyle: "schlepp",
		sideDormerX: "10",
		roofOverhang: "35",
		cornice: "none",
		corniceH: "35",
		hasDormer: false,
		dormShape: "sattel",
		dormSteps: "5",
		dormStepH: "0.95",
		dormWin: true,
		dormStyle: "skelett",
		dormArchCount: "3",
		dormArchType: "rund",
		dormGable: "fachwerk_classic",
		dormerW: "2.5",
		dormerH: "0.6",
		dormPitch: "1.2",
		dormTiers: "1",
		winDens: "60",
		winRandom: "0",
		winSprossenThick: "40",
		winPatternScale: "100",
		winStyle: "quadrat",
		winSprossen: "kreuz",
		winGlass: "hell",
		winShutters: "keine",
		winShutterColor: "#446c79",
		globalDecor: "0",
		decorScheme: "hist1",
		warp: "0",
		asym: "0",
		turretW: "1.4",
		turretStyle: "manbrust",
		turretRoofStyle: "spitz",
		timberPreset: "default",
		plasterColor: "#f4ead8",
		plasterColor2: "#e2d5c3",
		stoneColor: "#8d8c85",
		turretRoofColor: "#8a4a32",
		gableColor: "#f4ead8",
		turretColor: "#f4ead8",
		dormerColor: "#f4ead8",
		cam: null,
		floors: [defaultFloor(0), {
			...defaultFloor(1),
			overhang: "25",
			style: "andreaskreuz"
		}],
		gables: [defaultGable()],
		three: {
			...default3D(),
			infillArt: "paint"
		}
	};
}
function annexExample(id) {
	const cfg = defaultConfig();
	cfg.rows = "3";
	cfg.floors.push(defaultFloor(2));
	cfg.floors[1].turret = id === "giebelhaus" ? "left" : "right";
	if (id !== "eckhaus") cfg.floors[1].oriel = "center";
	switch (id) {
		case "muehlbach":
			Object.assign(cfg, {
				timberPreset: "custom",
				customTimberColor: "#286160",
				plasterColor: "#f2d5da",
				turretColor: "#e4c9bd",
				gableColor: "#ecd6cb",
				turretRoofColor: "#38766b",
				winDens: "89",
				winSprossen: "rauten"
			});
			cfg.three.infillArt = "paint";
			break;
		case "giebelhaus":
			cfg.cols = "7";
			cfg.timberPreset = "red";
			cfg.plasterColor = "#f6dfbd";
			break;
		case "eckhaus":
			cfg.three.depthBays = 6;
			break;
		default: throw Error("Unbekannte Hausvorlage " + id);
	}
	return cfg;
}
function default3D() {
	return {
		depthBays: 5,
		infillArt: "plain",
		roofTileStyle: "biber",
		roofTileColor: "#9a4a30",
		roofStuhl: "auto",
		aufschiebling: true,
		windrispe: false,
		backGableSame: true,
		wallStyles: {
			back: "auto",
			left: "auto",
			right: "auto"
		},
		wallWinDens: {
			back: .7,
			left: .5,
			right: .5
		},
		interior: {
			enabled: true,
			floorBoards: true,
			ceiling: "einschub",
			innerWalls: "auto",
			stairs: true,
			chimney: false,
			innerPlaster: "#e8dcc8"
		},
		cellar: {
			enabled: false,
			vault: "tonne",
			windows: true
		},
		lighting: {
			mode: "sun",
			sunAzimuth: 35,
			sunElevation: 40,
			sunIntensity: 1,
			ambient: .55,
			background: "sky",
			bgColor: "#dfe7ee",
			shadows: true,
			studioKey: 1,
			studioContrast: .5,
			turntable: false,
			maxFps: 30
		},
		view: {
			cutHeight: 0,
			hideRoof: false,
			hideFrontWall: false,
			isolateFloor: -1,
			cutaway: "off",
			firstPerson: false,
			edges: false
		}
	};
}
function normalizeConfig(cfg) {
	const d = defaultConfig();
	const out = {
		...d,
		...cfg
	};
	out.three = deepMerge(default3D(), cfg?.three || {});
	if (![
		"plain",
		"border",
		"cappel",
		"paint"
	].includes(out.three.infillArt)) out.three.infillArt = "plain";
	out.three.lighting.maxFps = boundedFrameRate(out.three.lighting.maxFps);
	out.floors = (cfg?.floors?.length ? cfg.floors : d.floors).map((f, i) => ({
		...defaultFloor(i),
		...f
	}));
	out.gables = (cfg?.gables?.length ? cfg.gables : d.gables).map((g) => ({
		...defaultGable(),
		...g
	}));
	const n = parseInt(out.rows) || out.floors.length;
	while (out.floors.length < n) out.floors.push({ ...defaultFloor(out.floors.length) });
	out.floors.length = Math.max(1, n);
	const gn = parseInt(out.gableCount) || 1;
	while (out.gables.length < gn) out.gables.push({ ...out.gables[0] });
	return out;
}
function boundedFrameRate(value) {
	return Number(value) === 15 ? 15 : 30;
}
function deepMerge(base, over) {
	const out = Array.isArray(base) ? [...base] : { ...base };
	for (const k of Object.keys(over || {})) {
		const v = over[k];
		if (v && typeof v === "object" && !Array.isArray(v) && base[k] && typeof base[k] === "object") out[k] = deepMerge(base[k], v);
		else if (v !== void 0) out[k] = v;
	}
	return out;
}
const M_PER_VPX = .0115;
function resolveTurretStoreys(floors, side) {
	if (!["left", "right"].includes(side)) throw new Error("Invalid turret side");
	const first = floors.findIndex((f) => f.turret === side || f.turret === "both");
	if (first < 0) return null;
	const sEnd = floors.length - 1;
	return {
		sStart: Math.max(first, sEnd - 1),
		sEnd
	};
}
function deriveDims(cfg) {
	const cols = parseInt(cfg.cols);
	const depthBays = Math.max(2, Math.round(cfg.three.depthBays));
	const bayW = 100 * M_PER_VPX;
	return {
		cols,
		depthBays,
		bayW,
		timber: parseInt(cfg.thick) * 1.5 * M_PER_VPX,
		width: cols * bayW,
		depth: depthBays * bayW,
		sockelH: cfg.sockel ? parseInt(cfg.sockelH) * M_PER_VPX : 0,
		floors: cfg.floors.map((f) => ({
			h: Math.min(Math.max(parseFloat(f.height) * bayW, 2), 7),
			overhang: Math.min((parseInt(f.overhang) || 0) * M_PER_VPX, .45),
			joistGap: Math.min(Math.max((parseInt(f.decorH) || 30) * M_PER_VPX, .24), .55)
		}))
	};
}

//#endregion
export { M_PER_VPX, TIMBER_PRESETS, annexExample, boundedFrameRate, default3D, defaultConfig, defaultFloor, defaultGable, deriveDims, normalizeConfig, resolveTurretStoreys };