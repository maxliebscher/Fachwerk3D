import { isBuildKitBeamWorldUvGeometry } from "./kit.js";
import { isMasonryWall } from "./walls.js";
import { normalizeConfig } from "../core/params.js";
import { buildHouse } from "./house.js";
import { applyCurrentTurretHelm } from "./turretHelmHeads.js";

//#region ../src/gen/construction.js
const currentMainTimberPrefixBindings = /* @__PURE__ */ new WeakMap();
function sharesCurrentTimberCellarConstruction(cfg) {
	const interior = cfg.three?.interior, floors = cfg.floors ?? [];
	return cfg.three?.cellar?.enabled === true && cfg.three.cellar.vault === "balken" && !cfg.hasDormer && !floors.some((f) => f.oriel && f.oriel !== "none" || f.turret && f.turret !== "none") && floors.length === 2 && Number(cfg.thick) === 7 && floors[0].style === "skelett" && floors[1].style === "andreaskreuz" && floors.every((f) => Number(f.height) === 1.99) && cfg.hasGable === true && Number(cfg.gableCount) === 1 && cfg.gables?.[0]?.shape === "sattel" && Number(cfg.sideDormerCount) === 0 && Number(cfg.warp) === 0 && Number(cfg.asym) === 0 && interior?.enabled === true && interior.floorBoards === true && interior.stairs === true && interior.innerWalls === "auto" && interior.ceiling === "einschub";
}
function constructionBareTimberCellarRecipe(config) {
	const cfg = normalizeConfig(config), width = Number(cfg.cols), depth = Number(cfg.three.depthBays);
	return (width === 6 && [5, 6].includes(depth) || width === 7 && depth === 5) && sharesCurrentTimberCellarConstruction(cfg);
}
function constructionCurrentGroundOrielRecipe(cfg) {
	const width = Number(cfg.cols), depth = Number(cfg.three.depthBays);
	return [6, 7].includes(width) && [5, 6].includes(depth) && cfg.three.aufschiebling === true && cfg.sockel === true && cfg.sockelStyle === "stein_gerade" && cfg.floors[0]?.oriel === "center" && sharesCurrentTimberCellarConstruction({
		...cfg,
		floors: cfg.floors.map((floor, index) => index === 0 ? {
			...floor,
			oriel: "none"
		} : floor)
	});
}
function hasCommonTimberWalls(cfg) {
	const isTimber = (material, style) => style !== "massiv" && !isMasonryWall(material, style);
	return cfg.floors.every((f) => isTimber(f.material, f.style)) && [
		"back",
		"left",
		"right"
	].every((side) => isTimber(null, cfg.three.wallStyles[side]));
}
function constructionCurrentUpperOrielRecipe(cfg) {
	const { floors, three: { interior, cellar, depthBays, aufschiebling } } = cfg;
	const width = Number(cfg.cols), depth = Number(depthBays);
	const supportedFootprint = width === 6 && [5, 6].includes(depth) || width === 7 && depth === 5;
	return floors.length === 3 && floors[1].oriel === "center" && floors.every((floor, index) => floor.turret === "none" && (index === 1 || floor.oriel === "none") && floor.pentRoof === "none") && supportedFootprint && Number(cfg.thick) === 7 && Number(cfg.warp) === 0 && Number(cfg.asym) === 0 && hasCommonTimberWalls(cfg) && floors.map((floor) => floor.style).join() === "skelett,andreaskreuz,skelett" && !cellar.enabled && !cfg.hasDormer && cfg.hasGable && Number(cfg.gableCount) === 1 && Number(cfg.sideDormerCount) === 0 && cfg.gables[0]?.shape === "sattel" && cfg.gables[0]?.style === "fachwerk_classic" && cfg.winStyle === "quadrat" && aufschiebling && interior.enabled && interior.floorBoards && interior.stairs && interior.ceiling === "einschub" && interior.innerWalls === "auto" && !interior.chimney;
}
function constructionCurrentOrielTurretRecipe(cfg) {
	const { floors } = cfg;
	const side = floors[1]?.turret;
	return Number(cfg.turretW) === 1.4 && cfg.three.roofTileStyle === "biber" && floors.length === 3 && floors[0].turret === "none" && ["left", "right"].includes(side) && ["none", side].includes(floors[2].turret) && constructionCurrentUpperOrielRecipe({
		...cfg,
		floors: floors.map((floor) => ({
			...floor,
			turret: "none"
		}))
	});
}
function package2DormerRasterBytes(image) {
	const data = image?.data;
	if (!ArrayBuffer.isView(data)) return null;
	let hash = 14695981039346656037n;
	for (const byte of new Uint8Array(data.buffer, data.byteOffset, data.byteLength)) {
		hash ^= BigInt(byte);
		hash = BigInt.asUintN(64, hash * 1099511628211n);
	}
	return {
		type: data.constructor.name,
		byteLength: data.byteLength,
		hash: hash.toString(16)
	};
}
const package2DormerMaterialPayload = (material) => {
	if (!material) return null;
	const maps = {};
	for (const key of [
		"map",
		"normalMap",
		"roughnessMap",
		"metalnessMap",
		"aoMap",
		"alphaMap",
		"emissiveMap",
		"bumpMap",
		"displacementMap"
	]) {
		const texture = material[key];
		maps[key] = texture ? {
			uuid: texture.uuid ?? null,
			name: texture.name ?? null,
			colorSpace: texture.colorSpace ?? null,
			mapping: texture.mapping ?? null,
			wrapS: texture.wrapS ?? null,
			wrapT: texture.wrapT ?? null,
			rotation: texture.rotation ?? null,
			center: texture.center?.toArray?.() ?? null,
			repeat: texture.repeat?.toArray?.() ?? null,
			offset: texture.offset?.toArray?.() ?? null,
			matrix: texture.matrix?.toArray?.() ?? null,
			version: texture.version ?? null,
			image: texture.image ? {
				width: texture.image.width ?? texture.image.naturalWidth ?? null,
				height: texture.image.height ?? texture.image.naturalHeight ?? null
			} : null,
			pixelBytesCaptured: false
		} : null;
	}
	for (const key of Object.keys(maps)) if (maps[key]) maps[key].rasterBytes = package2DormerRasterBytes(material[key].image ?? material[key].source?.data);
	return {
		uuid: material.uuid ?? null,
		name: material.name ?? null,
		type: material.type ?? null,
		color: material.color?.getHexString?.() ?? null,
		emissive: material.emissive?.getHexString?.() ?? null,
		roughness: material.roughness ?? null,
		metalness: material.metalness ?? null,
		normalScale: material.normalScale?.toArray?.() ?? null,
		bumpScale: material.bumpScale ?? null,
		displacementScale: material.displacementScale ?? null,
		displacementBias: material.displacementBias ?? null,
		aoMapIntensity: material.aoMapIntensity ?? null,
		emissiveIntensity: material.emissiveIntensity ?? null,
		opacity: material.opacity ?? null,
		transparent: !!material.transparent,
		side: material.side ?? null,
		vertexColors: !!material.vertexColors,
		alphaTest: material.alphaTest ?? null,
		depthWrite: material.depthWrite ?? null,
		depthTest: material.depthTest ?? null,
		maps
	};
};
function package2DormerRetirementGeometryPayload(geometry) {
	const serialize = (array) => Array.from(array, (value) => typeof value === "bigint" ? value.toString() : value), attributes = Object.fromEntries(Object.entries(geometry.attributes).sort(([a], [b]) => a.localeCompare(b)).map(([name, attribute]) => [name, {
		arrayType: attribute.array.constructor.name,
		itemSize: attribute.itemSize,
		normalized: attribute.normalized,
		values: serialize(attribute.array)
	}])), index = geometry.index ? {
		arrayType: geometry.index.array.constructor.name,
		itemSize: geometry.index.itemSize,
		normalized: geometry.index.normalized,
		values: serialize(geometry.index.array)
	} : null;
	return {
		type: geometry.type,
		name: geometry.name,
		attributes,
		index,
		groups: geometry.groups.map((row) => ({ ...row })),
		drawRange: { ...geometry.drawRange },
		triangleCount: (geometry.index?.count ?? geometry.attributes.position?.count ?? 0) / 3
	};
}
function package2DormerRetirementParentChain(mesh) {
	const rows = [];
	for (let node = mesh.parent; node; node = node.parent) rows.push({
		uuid: node.uuid,
		parentUuid: node.parent?.uuid ?? null,
		name: node.name,
		type: node.type,
		matrixAutoUpdate: node.matrixAutoUpdate,
		position: node.position.toArray(),
		quaternion: node.quaternion.toArray(),
		scale: node.scale.toArray(),
		matrix: node.matrix.toArray(),
		matrixWorld: node.matrixWorld.toArray()
	});
	return rows;
}
function capturePackage2DormerRetirementSource(mesh, { materialPayloadCache = null } = {}) {
	if (!mesh?.isMesh || !mesh.geometry) throw Error("Dormer retirement capture requires an actual source Mesh");
	mesh.updateWorldMatrix(true, false, true);
	const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material], materialPayload = materials.map((material) => {
		if (materialPayloadCache?.has(material)) return materialPayloadCache.get(material);
		const value = package2DormerMaterialPayload(material);
		materialPayloadCache?.set(material, value);
		return value;
	});
	return {
		binding: {
			schema: "package2-dormer-retirement-source-binding-v1",
			uuid: mesh.uuid,
			name: mesh.name,
			parentUuid: mesh.parent?.uuid ?? null,
			parentChain: package2DormerRetirementParentChain(mesh),
			geometryUuid: mesh.geometry.uuid,
			geometryPayload: package2DormerRetirementGeometryPayload(mesh.geometry),
			localMatrix: mesh.matrix.toArray(),
			matrixWorld: mesh.matrixWorld.toArray(),
			matrixAutoUpdate: mesh.matrixAutoUpdate,
			position: mesh.position.toArray(),
			quaternion: mesh.quaternion.toArray(),
			scale: mesh.scale.toArray(),
			semantic: {
				uuid: mesh.uuid,
				name: mesh.name,
				parentUuid: mesh.parent?.uuid ?? null,
				kind: mesh.userData?.kind ?? null,
				label: mesh.userData?.label ?? null,
				floorIdx: mesh.userData?.floorIdx ?? null,
				wallId: mesh.userData?.wallId ?? null,
				dormer: mesh.userData?.dormer === true,
				gableWall: mesh.userData?.gableWall === true,
				backGable: mesh.userData?.backGable === true,
				oriel: mesh.userData?.oriel === true,
				turret: mesh.userData?.turret === true,
				roof: mesh.userData?.roof === true
			},
			materialUuids: materials.map((material) => material?.uuid ?? null),
			materialPayload
		},
		mesh,
		geometry: mesh.geometry,
		material: mesh.material,
		ancestorObjects: (() => {
			const rows = [];
			for (let node = mesh.parent; node; node = node.parent) rows.push(node);
			return rows;
		})()
	};
}
const package2DormerSnapshotString = (value) => JSON.stringify(value, (_key, item) => Object.is(item, -0) ? "[-0]" : item);
function package2DormerTransitionRow(mesh, materialPayloadCache) {
	const source = capturePackage2DormerRetirementSource(mesh, { materialPayloadCache }), references = (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).flatMap((material) => Object.entries(material ?? {}).filter(([key, value]) => key !== "_listeners" && value && typeof value === "object").map(([key, value]) => ({
		material,
		key,
		value,
		image: value.isTexture ? value.image : null,
		sourceData: value.isTexture ? value.source?.data : null
	}))), userDataSignature = JSON.stringify(mesh.userData), geometryUserDataSignature = package2DormerSnapshotString(mesh.geometry.userData);
	if (mesh.isSkinnedMesh || mesh.isInstancedMesh || Object.keys(mesh.geometry.morphAttributes ?? {}).length) throw Error("Dormer timber transition requires ordinary complete source meshes");
	return Object.freeze({
		mesh,
		source,
		userData: mesh.userData,
		userDataSignature,
		geometryUserDataSignature,
		references: Object.freeze(references.map(Object.freeze)),
		signature: package2DormerSnapshotString(source.binding)
	});
}
function package2DormerTransitionRowsSame(first, second) {
	return first.mesh === second.mesh && first.source.geometry === second.source.geometry && first.source.material === second.source.material && first.userData === second.userData && first.userDataSignature === second.userDataSignature && first.geometryUserDataSignature === second.geometryUserDataSignature && first.signature === second.signature && first.references.length === second.references.length && first.references.every((row, index) => row.material === second.references[index].material && row.key === second.references[index].key && row.value === second.references[index].value && row.image === second.references[index].image && row.sourceData === second.references[index].sourceData) && first.source.ancestorObjects.length === second.source.ancestorObjects.length && first.source.ancestorObjects.every((node, index) => node === second.source.ancestorObjects[index]);
}
function getCurrentMainTimberPrefixOwner(built, prefix, mesh) {
	const binding = currentMainTimberPrefixBindings.get(prefix), group = built?.group, current = binding?.currentMainOwners.get(mesh), raw = binding?.rawMainOwners.get(mesh);
	if (!binding || binding.built !== built || binding.group !== group || prefix.passed !== true || !current || !raw) throw Error("Current main-profile source needs its authentic complete prefix and original owner");
	let attached = false;
	for (let node = mesh; node; node = node.parent) if (node === group) {
		attached = true;
		break;
	}
	if (!attached || !package2DormerTransitionRowsSame(current, package2DormerTransitionRow(mesh, /* @__PURE__ */ new Map()))) throw Error("The current main-profile source payload, role, PBR or Double pose changed " + mesh.name);
	if (package2DormerSnapshotString(package2DormerRetirementGeometryPayload(raw.source.geometry)) !== package2DormerSnapshotString(raw.source.binding.geometryPayload)) throw Error("The original main-profile planning stock changed " + mesh.name);
	return Object.freeze({
		schema: "authentic-current-main-timber-prefix-owner-v1",
		source: mesh,
		geometry: current.source.geometry,
		material: current.source.material,
		matrixWorld: Object.freeze(current.source.binding.matrixWorld.slice()),
		sourceUserDataSignature: current.userDataSignature,
		completedStichReceiverNames: Object.freeze([...binding.completedStichReceivers.get(mesh.name) ?? []]),
		completedStichShoulders: Object.freeze(binding.knaggePlan.stichPlan.joints.filter((j) => j.stichId === mesh.name && binding.completedStichReceivers.get(mesh.name)?.includes(j.receiverId)).map((j) => Object.freeze({
			receiverId: j.receiverId,
			planeZM: j.shoulderPlaneZM,
			directionZ: j.directionZ,
			expectedAreaM2: j.contactAreaM2
		}))),
		knaggeCoreReservations: binding.knaggeCoreReservations(mesh),
		originalPlanningStock: Object.freeze({
			geometry: raw.source.geometry,
			material: raw.source.material,
			matrixWorld: Object.freeze(raw.source.binding.matrixWorld.slice()),
			sourceUserDataSignature: raw.userDataSignature
		}),
		actualGeometryMustDriveFurtherCuts: true,
		originalPlanningStockIsNotCurrentMaterial: true,
		actualBearingsMustBeRemeasured: true,
		wholeAssemblyApproved: false
	});
}
function constructionSourceConfig(config) {
	const annex = config.floors?.some((f) => f.oriel && f.oriel !== "none" || f.turret && f.turret !== "none");
	const mainWindows = !config.three?.cellar?.enabled && !annex && !config.hasDormer;
	return {
		...config,
		__noBatch: !!(config.three?.cellar?.enabled || annex || config.hasDormer || mainWindows || config.__noBatch)
	};
}
function constructionTurretSide(config) {
	const floors = config.floors;
	if (floors?.length !== 3 || config.three?.cellar?.enabled || config.hasDormer) return null;
	if (floors.some((f) => f.oriel && f.oriel !== "none")) return constructionCurrentOrielTurretRecipe(normalizeConfig(config)) ? floors[1].turret : null;
	const sides = [...new Set(floors.map((f) => f.turret).filter((side) => side && side !== "none"))];
	return sides.length === 1 && ["left", "right"].includes(sides[0]) ? sides[0] : null;
}
function constructionMacroTurretRecipe(config) {
	const cfg = normalizeConfig(config), side = constructionTurretSide(cfg), interior = cfg.three.interior;
	return side && cfg.hasGable && Number(cfg.gableCount) === 1 && cfg.gables[0]?.shape === "sattel" && cfg.turretRoofStyle === "spitz" && cfg.turretStyle === "manbrust" && Number(cfg.sideDormerCount) === 0 && cfg.three.aufschiebling && Number(cfg.warp) === 0 && Number(cfg.asym) === 0 && interior.enabled && interior.floorBoards && interior.ceiling === "einschub" && interior.stairs && cfg.floors.every((f) => f.style !== "massiv") ? {
		schema: "current-three-storey-timber-turret-source-recipe-v1",
		side,
		upperOriel: constructionCurrentOrielTurretRecipe(cfg)
	} : null;
}
function constructionSourceOptions(config, { preservePrototypeSources = false } = {}) {
	const cfg = normalizeConfig(config), interior = cfg.three.interior;
	const turretRecipe = preservePrototypeSources ? null : constructionMacroTurretRecipe(cfg), macroTurret = turretRecipe !== null;
	const timberCellar = !preservePrototypeSources && cfg.three.aufschiebling && constructionBareTimberCellarRecipe(cfg);
	const timberGroundOriel = !preservePrototypeSources && constructionCurrentGroundOrielRecipe(cfg);
	const timberUpperOriel = !preservePrototypeSources && constructionCurrentUpperOrielRecipe(cfg);
	const combinedOrielDormer = !preservePrototypeSources && constructionCurrentCombinedOrielDormerRecipe(cfg);
	const standaloneDormer = !preservePrototypeSources && constructionCurrentStandaloneDormerRecipe(cfg);
	const masonryGround = cfg.floors.length >= 2 && cfg.floors[0].material === "stone" && cfg.floors[0].style !== "stein_bogen" && cfg.winStyle === "quadrat" && cfg.doorFrame === "stein" && hasCommonTimberWalls({
		...cfg,
		floors: cfg.floors.slice(1)
	});
	const plainSaddle = !preservePrototypeSources && !cfg.three.cellar.enabled && !cfg.hasDormer && cfg.hasGable && Number(cfg.gableCount) === 1 && cfg.gables[0]?.shape === "sattel" && Number(cfg.sideDormerCount) === 0 && cfg.three.aufschiebling && Number(cfg.warp) === 0 && interior.enabled && interior.floorBoards && interior.ceiling === "einschub" && interior.stairs && (hasCommonTimberWalls(cfg) || masonryGround) && cfg.floors.every((f) => (!f.oriel || f.oriel === "none") && (!f.turret || f.turret === "none"));
	const commonMain = plainSaddle || macroTurret || timberCellar || timberGroundOriel || timberUpperOriel || standaloneDormer || combinedOrielDormer;
	const roofEndSource = commonMain && (cfg.three.roofTileStyle !== "schiefer" || plainSaddle);
	const plainGableWindows = plainSaddle && cfg.gables[0].style === "fachwerk_classic" && cfg.winStyle === "quadrat";
	const timberSize = Number(cfg.thick), storeyCount = cfg.floors.length;
	const returnStairDraft = plainGableWindows && Number(cfg.three.depthBays) === 4 && [
		6,
		7,
		8
	].includes(Number(cfg.cols)) && (storeyCount === 2 && [4, 7].includes(timberSize) || storeyCount === 3 && timberSize === 7) && interior.innerWalls === "auto";
	return {
		sharedTurretBoundaryRails: constructionTurretSide(cfg) !== null,
		returnStairDraft,
		raiseMansardCollarAboveLanding: !preservePrototypeSources,
		raiseCollarAboveLanding: turretRecipe?.upperOriel === true || timberUpperOriel || !preservePrototypeSources && !cfg.three.cellar.enabled && cfg.floors.every((f) => (!f.oriel || f.oriel === "none") && (!f.turret || f.turret === "none")),
		deferMainTimberJoinery: commonMain,
		deferTurretTimberJoinery: macroTurret,
		exactCardinalBeamSources: commonMain,
		macroRoofEnds: roofEndSource,
		macroFloorEdges: roofEndSource,
		macroTurretAttachment: macroTurret,
		sharedInnerWallHeads: commonMain,
		sharedGableWindows: standaloneDormer || combinedOrielDormer ? "back" : turretRecipe?.upperOriel === true || timberCellar || timberGroundOriel || timberUpperOriel || plainGableWindows,
		macroStairGuards: !preservePrototypeSources && interior.enabled && interior.stairs
	};
}
function buildConstructionSource(config, { preservePrototypeSources = false, sourceOptions = {} } = {}) {
	const options = {
		...constructionSourceOptions(config, { preservePrototypeSources }),
		...sourceOptions
	}, built = buildHouse(constructionSourceConfig(config), options), recipe = !preservePrototypeSources && constructionMacroTurretRecipe(built.cfgNorm);
	if (recipe && options.macroRoofEnds && options.macroFloorEdges && options.macroTurretAttachment) {
		let installed, error = null;
		try {
			installed = applyCurrentTurretHelm({
				group: built.group,
				pickables: built.pickables
			}, {
				actualHouse: built,
				side: recipe.side
			});
		} catch (cause) {
			error = cause.message;
		}
		const unresolved = "Turm-Entwurf: vollständiger getragener Hauptdachausschnitt, oberer Lauf, Anschlüsse und Wetterschluss sind noch offen. Export gesperrt.", receipt = {
			schema: "current-macro-turret-draft-source-v1",
			side: recipe.side,
			recipe: recipe.schema,
			helmInstalled: !!installed,
			helmBodyCount: installed?.group.children.length ?? 0,
			helmGeometryChecksPassed: installed?.geometryChecksPassed === true,
			sourceRetirementCount: installed?.sourceOwnerCount ?? 0,
			producerOptions: {
				macroRoofEnds: true,
				macroFloorEdges: true,
				macroTurretAttachment: true
			},
			sourceBirthComplete: !!installed,
			geometricExportApproved: false,
			wholeAssemblyApproved: false,
			capacityApproved: false,
			unresolved: [...error ? ["Helm-Entwurf gesperrt: " + error] : [], unresolved]
		};
		built.group.userData.macroTurretDraftSource = receipt;
		built.macroTurretDraftSource = receipt;
		built.group.userData.annexApproval = {
			approved: false,
			features: ["Turm"],
			reason: receipt.unresolved.join(" ")
		};
		if (installed) {
			const active = /* @__PURE__ */ new Set();
			built.group.traverse((mesh) => {
				if (mesh.isMesh) active.add(mesh.geometry);
			});
			const disposed = /* @__PURE__ */ new Set();
			for (const source of installed.replacedSources) {
				const geometry = source.geometry;
				if (!active.has(geometry) && !disposed.has(geometry) && (geometry.type !== "BoxGeometry" || isBuildKitBeamWorldUvGeometry(geometry))) {
					geometry.dispose();
					disposed.add(geometry);
				}
			}
		}
	}
	return built;
}
function constructionDormerRoofRecipe(config) {
	const cfg = normalizeConfig(config), interior = cfg.three.interior;
	if (!cfg.hasDormer || !cfg.hasGable || cfg.floors.length !== 2 || Number(cfg.gableCount) !== 1 || cfg.gables[0]?.shape !== "sattel" || cfg.dormShape !== "sattel" || !cfg.dormWin || cfg.dormStyle !== "skelett" || Number(cfg.dormTiers) !== 1 || cfg.dormGable !== "fachwerk_classic" || !interior.enabled || !interior.floorBoards || !interior.stairs || cfg.floors.some((f) => f.turret && f.turret !== "none")) return null;
	const hasOriel = cfg.floors.some((f) => f.oriel && f.oriel !== "none");
	if (!cfg.three.cellar.enabled && !hasOriel) return "standalone-saddle";
	if (cfg.three.cellar.enabled && cfg.three.cellar.vault === "balken" && cfg.floors[0].oriel === "center" && !cfg.floors.slice(1).some((f) => f.oriel && f.oriel !== "none") && interior.innerWalls !== "none" && interior.ceiling === "einschub") return "timber-cellar-centered-oriel-saddle";
	return null;
}
function constructionCurrentStandaloneDormerRecipe(cfg) {
	return constructionDormerRoofRecipe(cfg) === "standalone-saddle" && cfg.three.aufschiebling === true && cfg.three.interior.innerWalls === "auto" && cfg.three.interior.ceiling === "einschub" && (Number(cfg.cols) === 6 || Number(cfg.cols) === 7 && Number(cfg.dormerW) === 2.5) && Number(cfg.three.depthBays) === 5 && Number(cfg.thick) === 7 && cfg.floors[0].style === "skelett" && cfg.floors[1].style === "andreaskreuz" && constructionCurrentDormerProfile(cfg, [2.5, 3]) && Number(cfg.sideDormerCount) === 0 && Number(cfg.warp) === 0 && Number(cfg.asym) === 0;
}
function constructionCurrentCombinedOrielDormerRecipe(cfg) {
	return cfg.hasDormer === true && Number(cfg.cols) === 6 && Number(cfg.three.depthBays) === 5 && constructionDormerRoofRecipe(cfg) === "timber-cellar-centered-oriel-saddle" && constructionCurrentGroundOrielRecipe({
		...cfg,
		hasDormer: false
	}) && constructionCurrentDormerProfile(cfg);
}
function constructionCurrentDormerProfile(cfg, widths = [2.5]) {
	return widths.includes(Number(cfg.dormerW)) && Number(cfg.dormerH) === .6 && Number(cfg.dormPitch) === 1.2 && Number(cfg.gables[0].pitch) === 1.2;
}

//#endregion
export { buildConstructionSource, capturePackage2DormerRetirementSource, constructionBareTimberCellarRecipe, constructionDormerRoofRecipe, constructionMacroTurretRecipe, constructionSourceConfig, constructionSourceOptions, constructionTurretSide, getCurrentMainTimberPrefixOwner };