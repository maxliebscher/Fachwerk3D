import { __exportAll } from "../../_virtual/_rolldown/runtime.js";
import { integerGcd } from "../core/integerGcd.js";
import * as THREE from "three";

//#region ../src/gen/kit.js
var kit_exports = /* @__PURE__ */ __exportAll({
	BUILD_KIT_BEAM_WORLD_UV_SCHEMA: () => BUILD_KIT_BEAM_WORLD_UV_SCHEMA,
	BuildKit: () => BuildKit,
	MAIN_HOUSE_UPPER_WALL_CARDINAL_SOURCE_SCOPE: () => MAIN_HOUSE_UPPER_WALL_CARDINAL_SOURCE_SCOPE,
	PART_INFO: () => PART_INFO,
	applyOrielHorizontalRailBakedSources: () => applyOrielHorizontalRailBakedSources,
	buildKitBeamWorldUvArray: () => buildKitBeamWorldUvArray,
	cellX: () => cellX,
	isBuildKitBeamWorldUvGeometry: () => isBuildKitBeamWorldUvGeometry,
	makeWallSpace: () => makeWallSpace
});
const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1);
const BOX_CACHE = /* @__PURE__ */ new Map();
new THREE.Vector3(1, 0, 0);
const BUILD_KIT_BEAM_WORLD_UV_KEY = "buildKitBeamWorldUv";
const BUILD_KIT_BEAM_WORLD_UV_SCHEMA = "buildkit-beam-world-metric-uv-v1";
function isBuildKitBeamWorldUvGeometry(geometry) {
	const binding = geometry?.userData?.[BUILD_KIT_BEAM_WORLD_UV_KEY];
	return geometry?.type === "BoxGeometry" && binding?.schema === "buildkit-beam-world-metric-uv-v1" && binding.owner === "BuildKit.beam" && Array.isArray(binding.dimensionsM) && binding.dimensionsM.length === 3 && binding.dimensionsM.every((value) => Number.isFinite(value) && value > 0);
}
function buildKitBeamWorldUvArray(geometry, dimensions) {
	const position = geometry?.attributes?.position, normal = geometry?.attributes?.normal;
	if (!position || position.array?.constructor !== Float32Array || position.itemSize !== 3 || position.normalized || position.isInterleavedBufferAttribute || !normal || normal.count !== position.count || normal.itemSize !== 3 || normal.isInterleavedBufferAttribute || !Array.isArray(dimensions) || dimensions.length !== 3 || dimensions.some((value) => !Number.isFinite(value) || !(value > 0))) throw new Error("World-metric beam UVs need complete source normals, positions and dimensions");
	const minimum = [
		Infinity,
		Infinity,
		Infinity
	], maximum = [
		-Infinity,
		-Infinity,
		-Infinity
	];
	for (let index = 0; index < position.count; index++) for (let axis = 0; axis < 3; axis++) {
		const value = position.getComponent(index, axis);
		minimum[axis] = Math.min(minimum[axis], value);
		maximum[axis] = Math.max(maximum[axis], value);
	}
	if ([
		0,
		1,
		2
	].some((axis) => !(maximum[axis] > minimum[axis]))) throw new Error("World-metric beam UV source has a collapsed local axis");
	const values = new Float32Array(position.count * 2);
	for (let index = 0; index < position.count; index++) {
		const coordinate = (axis) => (position.getComponent(index, axis) - minimum[axis]) / (maximum[axis] - minimum[axis]) * dimensions[axis];
		const nx = Math.abs(normal.getX(index)), ny = Math.abs(normal.getY(index)), nz = Math.abs(normal.getZ(index));
		let u, v;
		if (ny > nx && ny > nz) {
			u = coordinate(0);
			v = coordinate(2);
		} else if (nx > nz) {
			u = coordinate(2);
			v = coordinate(1);
		} else {
			u = coordinate(0);
			v = coordinate(1);
		}
		if (!Number.isFinite(u) || !Number.isFinite(v)) throw new Error("World-metric beam UV calculation produced a nonfinite coordinate");
		values[index * 2] = u;
		values[index * 2 + 1] = v;
	}
	return values;
}
function equalTypedArrayValues(a, b) {
	return !!a && !!b && a.constructor === b.constructor && a.length === b.length && Array.from(a).every((value, index) => Object.is(value, b[index]));
}
function exactBeamGeometrySignatureWithoutUv(geometry) {
	const attributes = Object.fromEntries(Object.entries(geometry.attributes).filter(([name]) => name !== "uv").sort(([a], [b]) => a.localeCompare(b)).map(([name, attribute]) => [name, {
		arrayType: attribute.array.constructor.name,
		itemSize: attribute.itemSize,
		normalized: attribute.normalized,
		count: attribute.count,
		values: Array.from(attribute.array)
	}]));
	return JSON.stringify({
		attributes,
		index: geometry.index ? {
			arrayType: geometry.index.array.constructor.name,
			itemSize: geometry.index.itemSize,
			count: geometry.index.count,
			values: Array.from(geometry.index.array)
		} : null,
		groups: geometry.groups.map((row) => ({ ...row })),
		drawRange: { ...geometry.drawRange }
	});
}
const MAIN_HOUSE_WALL_IDS = /* @__PURE__ */ new Set([
	"front",
	"back",
	"left",
	"right"
]);
const MAIN_HOUSE_UPPER_WALL_CARDINAL_SOURCE_SCOPE = "main-house.floor-1.wall-cardinal-beams";
function isMainHouseUpperWallCardinalScope(data) {
	if (data?.mainHouseUpperWallCardinalSourceScope !== "main-house.floor-1.wall-cardinal-beams" || data.floorIdx !== 1 || !MAIN_HOUSE_WALL_IDS.has(data.wallId) || [
		"oriel",
		"dormer",
		"turret",
		"roof",
		"annexRoof",
		"gableWall",
		"backGable"
	].some((key) => data[key] === true)) return false;
	if (data.wallIds !== void 0 && (!Array.isArray(data.wallIds) || data.wallIds.length === 0 || data.wallIds.some((wallId) => typeof wallId !== "string" || !MAIN_HOUSE_WALL_IDS.has(wallId)))) return false;
	return true;
}
const PART_INFO = {
	schwelle: ["Schwelle", "Unterster Horizontalbalken eines Stocks; trägt die Ständer, liegt auf Sockel bzw. Balkenköpfen."],
	raehm: ["Rähm", "Oberer Abschlussbalken der Wand; auf ihm liegt die Deckenbalkenlage auf."],
	staender: ["Ständer", "Stockhohes vertikales Holz zwischen Schwelle und Rähm."],
	unterzug: ["Unterzug", "Längsbalken unter der Deckenbalkenlage; halbiert die Spannweite der Deckenbalken."],
	innenstaender: ["Innenständer", "Stütze der inneren Bundachse; trägt den Unterzug bis auf die Balkenlage darunter."],
	wechsel: ["Wechsel", "Querholz, das durchtrennte Sparren/Balken an den Nachbarhölzern aufhängt (Gaube, Treppenloch, Kamin)."],
	kragbalken: ["Kragbalken", "Aus der Balkenlage auskragendes Holz; trägt Erker oder Türmchen."],
	gratkragbalken: ["Gratkragbalken", "Diagonal über die Gebäudeecke auskragender Balken; trägt den Eckturm."],
	randwechsel: ["Turm-Randwechsel", "Polygonaler Randrahmen in der Kragbalkenlage unter der Turmschwelle. Zuschnitt im Modell; Verbindungsmittel und Tragfähigkeit nicht bemessen."],
	kranzschwelle: ["Kranzschwelle", "Ringförmige Schwelle auf den Kragbalken; Fußpunkt der Turm-/Erkerständer."],
	kaiserstiel: ["Kaiserstiel", "Mittiger Stiel im Turmhelm; sammelt die Gratsparren an der Spitze."],
	gaubenpfette: ["Gaubenpfette", "Pfette über der Gaubenfront; trägt die Gaubensparren."],
	eckstaender: ["Eckständer", "Ständer in der Gebäudeecke; bindet zwei Wände zusammen."],
	bundstaender: ["Bundständer", "Ständer an einer Bundachse; hier binden Querwände und Deckenbalken an."],
	fensterstaender: ["Fensterständer", "Seitliche Begrenzung einer Fensteröffnung."],
	riegel: ["Riegel", "Horizontales Holz zwischen den Ständern; unterteilt die Gefache."],
	bruestungsriegel: ["Brüstungsriegel", "Riegel unter der Fensteröffnung."],
	sturzriegel: ["Sturzriegel", "Riegel über Fenster- oder Türöffnung."],
	strebe: ["Strebe", "Schräges Holz zur Aussteifung der Wand; leitet Lasten zum Fundament."],
	fussband: ["Fußband", "Kurze Strebe zwischen Schwelle und Ständer."],
	kopfband: ["Kopfband", "Kurze Strebe zwischen Ständer und Rähm."],
	andreaskreuz: ["Andreaskreuz", "Gekreuzte, miteinander verblattete Streben."],
	deckenbalken: ["Deckenbalken", "Balken der Geschossdecke; liegt auf den Rähmen auf (verkämmt)."],
	stichbalken: ["Stichbalken", "Kurzer Auskragbalken zum Giebel, in den Wechselbalken eingezapft."],
	wechselbalken: ["Wechselbalken", "Querbalken, der Stichbalken oder Wechsel um Öffnungen aufnimmt."],
	gratstichbalken: ["Gratstichbalken", "Diagonaler Stichbalken über der auskragenden Gebäudeecke."],
	fuellholz: ["Füllholz", "Füllstück zwischen den Deckenbalkenköpfen auf dem Rähm."],
	auflageleiste: ["Einschub-Auflagerleiste", "Seitliche Leiste am Deckenbalken, auf der das Einschubfeld liegt. Abmessung im Modell 25 × 30 mm; Befestigung und Tragfähigkeit nicht bemessen."],
	schalung: ["Dachschalung", "Bretterlage unter der Lattung; von innen die Sichtflaeche des Daches."],
	saumschwelle: ["Saumschwelle", "Schwelle des Oberstocks auf den auskragenden Balkenköpfen."],
	knagge: ["Knagge", "Konsolholz unter auskragendem Balkenkopf, in den Ständer eingezapft."],
	konsole: ["Konsole", "Geschwungenes Konsolholz unter der Auskragung."],
	sparren: ["Sparren", "Dachhauttragendes Holz vom Dachfuß zum First; paarweise als Gespärre verzapft."],
	kehlbalken: ["Kehlbalken", "Horizontalholz zwischen den Sparren eines Gespärres; verkürzt die Spannweite."],
	dachbalken: ["Dachbalken", "Balken der obersten Balkenlage; Fußpunkt der Sparren (Dachbalkenlage)."],
	aufschiebling: ["Aufschiebling", "Aufgeschobenes Holz am Sparrenfuß; erzeugt den Traufknick."],
	zierbrett: ["Zierbrett", "Ausgesaegtes Brett, auf das Gefach aufgeblattet - traegt nicht."],
	traufbohle: ["Traufbohle", "Schliesst den Schlitz zwischen Wandkrone und Dachflaeche an der Traufe."],
	fusspfette: ["Fußpfette", "Laengsholz auf der Wandkrone; auf ihr lagern alle Sparrenfuesse auf."],
	firstpfette: ["Firstpfette", "Firstparallel verlaufendes Tragholz unter den Sparren."],
	mittelpfette: ["Mittelpfette / Stuhlrähm", "Firstparalleles Tragholz des Dachstuhls unter den Sparren/Kehlbalken."],
	stuhlsaeule: ["Stuhlsäule", "Ständer des stehenden Dachstuhls; trägt das Stuhlrähm."],
	windrispe: ["Windrispe", "Diagonalholz in der Dachfläche gegen Windschub."],
	dachlatte: ["Dachlatte", "Trägt die Dachdeckung."],
	giebelstaender: ["Giebelständer", "Ständer der Fachwerk-Giebelwand im Dachraum."],
	ortgang: ["Ortgangbrett / Windbrett", "Abschlussbrett der Dachfläche am Giebel."],
	gefach: ["Gefach", "Ausgefachtes Feld zwischen den Hölzern (Lehm, Ziegel oder Stein)."],
	fenster: ["Fenster", "Fensteröffnung mit Rahmen und Verglasung."],
	fensterladen: ["Fensterladen", "Klappladen am Fenster."],
	tuer: ["Tür", "Haustür bzw. Tor im Erdgeschoss."],
	sockel: ["Sockel", "Massiver Steinsockel; hebt die Schwelle aus der Bodenfeuchte."],
	treppe: ["Treppe", "Innentreppe zwischen den Geschossen."],
	dielen: ["Dielung", "Bretterboden auf der Balkenlage."],
	einschub: ["Einschubdecke", "Bretter/Lehmfüllung zwischen den Deckenbalken."],
	gewoelbe: ["Tonnengewölbe", "Gemauerte Kellerdecke."],
	kellerwand: ["Kellerwand", "Bruchsteinmauerwerk des Kellers."],
	schornstein: ["Schornstein", "Gemauerter Kaminzug."],
	ziegel: ["Dachdeckung", "Biberschwanz-Ziegeldeckung."],
	zierform: ["Zierform", "Geschnitztes Ornament (Fächerrosette, Fries o. ä.)."],
	neidkopf: ["Neidkopf", "Geschnitzter Abwehrkopf am Balkenende."],
	balkenkopf: ["Balkenkopf", "Sichtbares profiliertes Ende eines Decken-/Stichbalkens."],
	fensterbank: ["Fensterbank", "Wassernase unter dem Fenster."]
};
function exactAxisSign(vector) {
	const components = [
		vector.x,
		vector.y,
		vector.z
	];
	if (!components.every(Number.isFinite)) return null;
	const nonzero = components.flatMap((value, axis) => value === 0 ? [] : [{
		value,
		axis
	}]);
	if (nonzero.length !== 1) return null;
	return {
		axis: nonzero[0].axis,
		sign: Math.sign(nonzero[0].value)
	};
}
const EXACT_CARDINAL_WALL_NORMALS = Object.freeze({
	front: Object.freeze([
		0,
		0,
		1
	]),
	back: Object.freeze([
		0,
		0,
		-1
	]),
	left: Object.freeze([
		-1,
		0,
		0
	]),
	right: Object.freeze([
		1,
		0,
		0
	])
});
function exactPlanarWallBraceNormal(data, upHint, authoredA, authoredB, warp, length, h, w) {
	if (warp !== 0 || data?.kind !== "strebe" || typeof data.wallId !== "string" || upHint == null || !Array.isArray(upHint) || upHint.length !== 3 || (data.extend ?? 0) !== 0 || !Number.isFinite(data.extend ?? 0) || ![
		length,
		h,
		w
	].every((value) => Number.isFinite(value) && value > 0) || ![...authoredA.toArray(), ...authoredB.toArray()].every(Number.isFinite)) return null;
	const expected = EXACT_CARDINAL_WALL_NORMALS[data.wallId];
	if (!expected || upHint.some((value, axis) => value !== expected[axis])) return null;
	const axis = expected.findIndex((value) => value !== 0);
	if (axis < 0 || authoredA.getComponent(axis) !== authoredB.getComponent(axis)) return null;
	if ([
		0,
		1,
		2
	].filter((component) => component !== axis && authoredA.getComponent(component) !== authoredB.getComponent(component)).length !== 2) return null;
	return {
		axis,
		sign: expected[axis],
		normal: expected.slice()
	};
}
const DOUBLE_BITS = /* @__PURE__ */ new DataView(/* @__PURE__ */ new ArrayBuffer(8));
function exactRationalFromDouble(value) {
	if (!Number.isFinite(value)) throw new Error("Non-finite exact beam coordinate");
	DOUBLE_BITS.setFloat64(0, value, false);
	const bits = DOUBLE_BITS.getBigUint64(0, false), negative = bits >> 63n !== 0n;
	const exponentBits = Number(bits >> 52n & 2047n), fraction = bits & (1n << 52n) - 1n;
	if (exponentBits === 0 && fraction === 0n) return {
		n: 0n,
		d: 1n
	};
	let numerator = exponentBits === 0 ? fraction : 1n << 52n | fraction;
	let exponent = exponentBits === 0 ? -1074 : exponentBits - 1023 - 52;
	if (negative) numerator = -numerator;
	let denominator = 1n;
	if (exponent >= 0) numerator <<= BigInt(exponent);
	else denominator <<= BigInt(-exponent);
	return exactRationalReduce(numerator, denominator);
}
function exactRationalReduce(numerator, denominator) {
	if (denominator === 0n) throw new Error("Invalid exact beam rational");
	if (denominator < 0n) {
		numerator = -numerator;
		denominator = -denominator;
	}
	if (numerator === 0n) return {
		n: 0n,
		d: 1n
	};
	const a = integerGcd(numerator, denominator);
	return {
		n: numerator / a,
		d: denominator / a
	};
}
function exactRationalAdd(left, right) {
	return exactRationalReduce(left.n * right.d + right.n * left.d, left.d * right.d);
}
function exactRationalSub(left, right) {
	return exactRationalReduce(left.n * right.d - right.n * left.d, left.d * right.d);
}
function exactRationalMul(left, right) {
	return exactRationalReduce(left.n * right.n, left.d * right.d);
}
function exactRationalDiv(left, right) {
	if (right.n === 0n) throw new Error("Division by zero in exact beam rational");
	return exactRationalReduce(left.n * right.d, left.d * right.n);
}
function exactRationalCompare(left, right) {
	const difference = left.n * right.d - right.n * left.d;
	return difference < 0n ? -1 : difference > 0n ? 1 : 0;
}
function exactRationalText(value) {
	return `${value.n}/${value.d}`;
}
function exactAxisEndpointEncoding(start, end, axis, sign) {
	const startQ = exactRationalFromDouble(start[axis]);
	const signedDelta = exactRationalSub(exactRationalFromDouble(end[axis]), startQ);
	if ((signedDelta.n < 0n ? -1 : 1) !== sign || signedDelta.n === 0n) return null;
	for (const localEnd of [1, 1.25]) {
		const localQ = exactRationalFromDouble(localEnd);
		const scaleQ = exactRationalDiv({
			n: signedDelta.n < 0n ? -signedDelta.n : signedDelta.n,
			d: signedDelta.d
		}, localQ);
		const scale = Number(scaleQ.n) / Number(scaleQ.d);
		if (!Number.isFinite(scale) || scale <= 0) continue;
		if (exactRationalCompare(exactRationalMul(exactRationalFromDouble(scale), localQ), {
			n: signedDelta.n < 0n ? -signedDelta.n : signedDelta.n,
			d: signedDelta.d
		}) === 0) return {
			localEnd,
			scale,
			signedDelta
		};
	}
	return null;
}
function exactMatrixYAtLocal(matrix, localY) {
	return exactRationalAdd(exactRationalFromDouble(matrix.elements[13]), exactRationalMul(exactRationalFromDouble(matrix.elements[5]), exactRationalFromDouble(localY)));
}
function exactCenteredOverlap(centerA, halfA, centerB, halfB) {
	const a = exactRationalFromDouble(centerA), ah = exactRationalFromDouble(halfA);
	const b = exactRationalFromDouble(centerB), bh = exactRationalFromDouble(halfB);
	const a0 = exactRationalAdd(a, {
		n: -ah.n,
		d: ah.d
	}), a1 = exactRationalAdd(a, ah);
	const b0 = exactRationalAdd(b, {
		n: -bh.n,
		d: bh.d
	}), b1 = exactRationalAdd(b, bh);
	const minimum = exactRationalCompare(a0, b0) > 0 ? a0 : b0;
	const maximum = exactRationalCompare(a1, b1) < 0 ? a1 : b1;
	return exactRationalCompare(minimum, maximum) < 0 ? {
		minimum,
		maximum,
		width: exactRationalSub(maximum, minimum)
	} : null;
}
function exactCenteredOverlapRange(center, halfExtent, minimum, maximum) {
	const centerQ = exactRationalFromDouble(center), halfQ = exactRationalFromDouble(halfExtent);
	const lower = exactRationalAdd(centerQ, {
		n: -halfQ.n,
		d: halfQ.d
	});
	const upper = exactRationalAdd(centerQ, halfQ);
	const minimumQ = exactRationalFromDouble(minimum), maximumQ = exactRationalFromDouble(maximum);
	const intersectionMinimum = exactRationalCompare(lower, minimumQ) > 0 ? lower : minimumQ;
	const intersectionMaximum = exactRationalCompare(upper, maximumQ) < 0 ? upper : maximumQ;
	return exactRationalCompare(intersectionMinimum, intersectionMaximum) < 0 ? {
		minimum: intersectionMinimum,
		maximum: intersectionMaximum,
		width: exactRationalSub(intersectionMaximum, intersectionMinimum)
	} : null;
}
function exactBeamPositionVariant(sourceGeometry, localSpan, localYShift = 0, localStart = 0) {
	const sourcePosition = sourceGeometry.getAttribute("position");
	if (!sourcePosition) throw new Error("Exact beam source geometry is not a complete vertex roster");
	const geometry = sourceGeometry.clone(), position = sourcePosition.clone();
	if (position.count !== sourcePosition.count) throw new Error("Exact beam source geometry is not a complete vertex roster");
	for (let i = 0; i < position.count; i++) {
		const oldX = sourcePosition.getX(i), oldY = sourcePosition.getY(i);
		if (![-.5, .5].includes(oldX) || ![-.5, .5].includes(oldY)) throw new Error("Exact beam source geometry is not the expected unit box");
		position.setXYZ(i, localStart + (oldX + .5) * localSpan, oldY + localYShift, sourcePosition.getZ(i));
	}
	position.needsUpdate = true;
	geometry.setAttribute("position", position);
	for (const name of Object.keys(sourceGeometry.attributes)) if (name !== "position") geometry.setAttribute(name, sourceGeometry.getAttribute(name));
	geometry.setIndex(sourceGeometry.index);
	geometry.clearGroups();
	for (const group of sourceGeometry.groups) geometry.addGroup(group.start, group.count, group.materialIndex);
	geometry.boundingBox = null;
	geometry.boundingSphere = null;
	geometry.computeBoundingBox();
	geometry.computeBoundingSphere();
	return geometry;
}
function exactBeamVertexDelta(originalGeometry, originalMatrix, outputGeometry, outputMatrix) {
	const original = originalGeometry.getAttribute("position"), output = outputGeometry.getAttribute("position");
	if (!original || !output || original.count !== output.count) throw new Error("Exact beam evolution has an incomplete vertex correspondence");
	let maximum = 0;
	const a = new THREE.Vector3(), b = new THREE.Vector3();
	for (let i = 0; i < original.count; i++) {
		a.fromBufferAttribute(original, i).applyMatrix4(originalMatrix);
		b.fromBufferAttribute(output, i).applyMatrix4(outputMatrix);
		maximum = Math.max(maximum, a.distanceTo(b));
	}
	return maximum;
}
function exactBeamVertexDisplacementL1Upper(originalGeometry, originalMatrix, outputGeometry, outputMatrix) {
	const original = originalGeometry.getAttribute("position"), output = outputGeometry.getAttribute("position");
	if (!original || !output || original.count !== output.count) throw new Error("Exact beam evolution has an incomplete vertex correspondence");
	let maximum = {
		n: 0n,
		d: 1n
	};
	const point = (attribute, index, matrix) => {
		const local = [
			exactRationalFromDouble(attribute.getX(index)),
			exactRationalFromDouble(attribute.getY(index)),
			exactRationalFromDouble(attribute.getZ(index))
		];
		return [
			0,
			1,
			2
		].map((axis) => {
			let value = exactRationalFromDouble(matrix.elements[12 + axis]);
			for (let component = 0; component < 3; component++) value = exactRationalAdd(value, exactRationalMul(exactRationalFromDouble(matrix.elements[component * 4 + axis]), local[component]));
			return value;
		});
	};
	for (let i = 0; i < original.count; i++) {
		const before = point(original, i, originalMatrix), after = point(output, i, outputMatrix);
		let l1 = {
			n: 0n,
			d: 1n
		};
		for (let axis = 0; axis < 3; axis++) {
			const delta = exactRationalSub(after[axis], before[axis]);
			l1 = exactRationalAdd(l1, {
				n: delta.n < 0n ? -delta.n : delta.n,
				d: delta.d
			});
		}
		if (exactRationalCompare(l1, maximum) > 0) maximum = l1;
	}
	return maximum;
}
function exactBeamGeometryPayloadSignature(geometry) {
	const attributes = Object.fromEntries(Object.entries(geometry.attributes).sort(([a], [b]) => a.localeCompare(b)).map(([name, attribute]) => [name, {
		arrayType: attribute.array.constructor.name,
		itemSize: attribute.itemSize,
		normalized: attribute.normalized,
		count: attribute.count,
		values: Array.from(attribute.array)
	}]));
	return JSON.stringify({
		attributes,
		index: geometry.index ? {
			arrayType: geometry.index.array.constructor.name,
			itemSize: geometry.index.itemSize,
			count: geometry.index.count,
			values: Array.from(geometry.index.array)
		} : null,
		groups: geometry.groups.map((row) => ({ ...row })),
		drawRange: { ...geometry.drawRange }
	});
}
function exactBeamGeometrySignedZeroPaths(geometry) {
	const paths = [];
	for (const [name, attribute] of Object.entries(geometry.attributes)) for (let index = 0; index < attribute.array.length; index++) if (Object.is(attribute.array[index], -0)) paths.push([
		"attributes",
		name,
		"array",
		index
	]);
	if (geometry.index) {
		for (let index = 0; index < geometry.index.array.length; index++) if (Object.is(geometry.index.array[index], -0)) paths.push([
			"index",
			"array",
			index
		]);
	}
	return paths;
}
function exactBeamTypedAttributeRows(geometry) {
	return Object.entries(geometry.attributes).map(([name, attribute]) => ({
		name,
		arrayType: attribute.array.constructor.name,
		itemSize: attribute.itemSize,
		normalized: attribute.normalized,
		count: attribute.count,
		arrayLength: attribute.array.length,
		byteLength: attribute.array.byteLength,
		usage: attribute.usage,
		gpuType: attribute.gpuType
	}));
}
function exactOrielBakedDimensionGeometry(sourceGeometry, dimensions) {
	const sourcePosition = sourceGeometry?.getAttribute?.("position");
	if (!(sourcePosition?.array instanceof Float32Array) || sourcePosition.itemSize !== 3 || sourcePosition.count === 0 || !Array.isArray(dimensions) || dimensions.length !== 3 || dimensions.some((value) => !Number.isFinite(value) || value <= 0) || Object.keys(sourceGeometry.morphAttributes ?? {}).length) throw new Error("Opt-in Oriel rail needs a complete F32 box source without morph targets");
	const values = new Float32Array(sourcePosition.array.length);
	for (let index = 0; index < sourcePosition.count; index++) for (let axis = 0; axis < 3; axis++) values[index * 3 + axis] = sourcePosition.getComponent(index, axis) * dimensions[axis];
	const geometry = sourceGeometry.clone(), position = new THREE.BufferAttribute(values, 3, sourcePosition.normalized);
	position.name = sourcePosition.name;
	position.setUsage(sourcePosition.usage);
	position.gpuType = sourcePosition.gpuType;
	geometry.setAttribute("position", position);
	for (const [name, attribute] of Object.entries(sourceGeometry.attributes)) if (name !== "position") geometry.setAttribute(name, attribute);
	geometry.setIndex(sourceGeometry.index);
	geometry.groups.splice(0, geometry.groups.length, ...sourceGeometry.groups.map((row) => ({ ...row })));
	geometry.setDrawRange(sourceGeometry.drawRange.start, sourceGeometry.drawRange.count);
	geometry.userData = structuredClone(sourceGeometry.userData ?? {});
	geometry.computeBoundingBox();
	geometry.computeBoundingSphere();
	return geometry;
}
function exactRationalCeilingNumber(value) {
	if (value.n < 0n) throw new Error("Expected a non-negative exact beam bound");
	let number = Number(value.n) / Number(value.d);
	if (!Number.isFinite(number)) throw new Error("Exact beam displacement bound is outside Number range");
	if (exactRationalCompare(exactRationalFromDouble(number), value) < 0) {
		if (number === 0) return Number.MIN_VALUE;
		DOUBLE_BITS.setFloat64(0, number, false);
		DOUBLE_BITS.setBigUint64(0, DOUBLE_BITS.getBigUint64(0, false) + 1n, false);
		number = DOUBLE_BITS.getFloat64(0, false);
	}
	return number;
}
var BuildKit = class {
	set warp(value) {
		this._warp = value;
		if (value > 0) {
			const message = "Alterung: unabhängige Balkenverformung ist noch nicht mit Böden, Füllhölzern und Öffnungen gekoppelt. Anschlussprüfung und Export bleiben ungelöst.";
			const issues = this.group.userData.constructionIssues ??= [];
			if (!issues.includes(message)) issues.push(message);
		}
	}
	get warp() {
		return this._warp;
	}
	constructor(options = {}) {
		if (!options || typeof options !== "object" || Array.isArray(options) || Object.keys(options).some((key) => ![
			"exactCardinalBeamSources",
			"exactCardinalSharedWallIds",
			"exactPlanarWallBraceSources",
			"orielHorizontalRailBasisSources",
			"orielHorizontalRailBakedSources",
			"mainHouseUpperWallCardinalBeamSources"
		].includes(key)) || Object.hasOwn(options, "exactCardinalBeamSources") && typeof options.exactCardinalBeamSources !== "boolean" || Object.hasOwn(options, "exactCardinalSharedWallIds") && typeof options.exactCardinalSharedWallIds !== "boolean" || options.exactCardinalSharedWallIds === true && options.exactCardinalBeamSources !== true || Object.hasOwn(options, "exactPlanarWallBraceSources") && typeof options.exactPlanarWallBraceSources !== "boolean" || Object.hasOwn(options, "orielHorizontalRailBasisSources") && typeof options.orielHorizontalRailBasisSources !== "boolean" || Object.hasOwn(options, "orielHorizontalRailBakedSources") && typeof options.orielHorizontalRailBakedSources !== "boolean" || Object.hasOwn(options, "mainHouseUpperWallCardinalBeamSources") && typeof options.mainHouseUpperWallCardinalBeamSources !== "boolean" || options.orielHorizontalRailBasisSources === true && options.orielHorizontalRailBakedSources === true) throw new Error("Invalid BuildKit options");
		this.group = new THREE.Group();
		this.pickables = [];
		this.exactCardinalBeamSources = options.exactCardinalBeamSources ?? false;
		this.exactCardinalSharedWallIds = options.exactCardinalSharedWallIds ?? false;
		this.exactPlanarWallBraceSources = options.exactPlanarWallBraceSources ?? false;
		this.orielHorizontalRailBasisSources = options.orielHorizontalRailBasisSources ?? false;
		this.orielHorizontalRailBakedSources = options.orielHorizontalRailBakedSources ?? false;
		this.mainHouseUpperWallCardinalBeamSources = options.mainHouseUpperWallCardinalBeamSources ?? false;
		this._orielHorizontalRailFrames = /* @__PURE__ */ new Map();
		this._exactCardinalBeamOrdinal = 0;
		this._exactWallRails = /* @__PURE__ */ new Map();
		this._exactWallPosts = /* @__PURE__ */ new Map();
		this.warp = 0;
	}
	_applyOrielHorizontalRailBakedSource(mesh, sourceData = mesh?.userData, originalMatrix = mesh?.matrix?.clone()) {
		if (!this.orielHorizontalRailBakedSources || this.warp !== 0 || !mesh?.isMesh || !sourceData || typeof sourceData !== "object" || sourceData.oriel !== true || !["bruestungsriegel", "sturzriegel"].includes(sourceData.kind) || !Array.isArray(sourceData.a) || !Array.isArray(sourceData.b) || sourceData.a.length !== 3 || sourceData.b.length !== 3 || !sourceData.a.every(Number.isFinite) || !sourceData.b.every(Number.isFinite) || sourceData.a[1] !== sourceData.b[1] || sourceData.a[0] === sourceData.b[0] && sourceData.a[2] === sourceData.b[2] || (sourceData.extend ?? 0) !== 0 || sourceData.exactCardinalBeamSource || mesh.userData?.exactCardinalBeamSource) return null;
		if (!originalMatrix?.isMatrix4 || !originalMatrix.elements.every(Number.isFinite) || !mesh.geometry?.attributes?.position?.array || !mesh.material || Array.isArray(mesh.material) || ![
			mesh.scale.x,
			mesh.scale.y,
			mesh.scale.z
		].every((value) => Number.isFinite(value) && value > 0)) throw new Error("Opt-in Oriel horizontal rail source is not a complete positive affine beam");
		if (mesh.parent) {
			mesh.parent.updateWorldMatrix(true, false);
			const identity = new THREE.Matrix4();
			if (mesh.parent.matrixWorld.toArray().some((value, index) => value !== identity.elements[index])) throw new Error("Opt-in Oriel horizontal rail source requires the identity parent frame");
		}
		if (mesh.userData?.orielHorizontalRailBasisSource) {
			const prior = mesh.userData.orielHorizontalRailBasisSource;
			if (prior.schema === "oriel-horizontal-rail-baked-source-evolution-v2") return prior;
			throw new Error("Opt-in Oriel rail already carries a different source evolution");
		}
		const original = originalMatrix.clone(), dx = sourceData.b[0] - sourceData.a[0], dz = sourceData.b[2] - sourceData.a[2], directionKey = JSON.stringify([
			sourceData.wallId ?? null,
			sourceData.floorIdx ?? null,
			dx,
			dz
		]);
		let sharedFrame = this._orielHorizontalRailFrames.get(directionKey);
		if (!sharedFrame) {
			const horizontalDirection = new THREE.Vector3(dx, 0, dz);
			if (horizontalDirection.lengthSq() === 0) throw new Error("Opt-in Oriel horizontal rail has no horizontal authored direction");
			horizontalDirection.normalize();
			const worldUp = new THREE.Vector3(0, 1, 0), sideAxis = new THREE.Vector3().crossVectors(horizontalDirection, worldUp).normalize();
			if (![...horizontalDirection.toArray(), ...sideAxis.toArray()].every(Number.isFinite) || sideAxis.lengthSq() === 0) throw new Error("Opt-in Oriel horizontal rail basis is degenerate");
			sharedFrame = Object.freeze({
				direction: horizontalDirection.toArray(),
				worldUp: worldUp.toArray(),
				side: sideAxis.toArray(),
				directionKey
			});
			this._orielHorizontalRailFrames.set(directionKey, sharedFrame);
		}
		const sourceGeometry = mesh.geometry, sourceGeometrySignature = exactBeamGeometryPayloadSignature(sourceGeometry);
		const dimensions = mesh.scale.toArray();
		if (dimensions.some((value) => !Number.isFinite(value) || value <= 0)) throw new Error("Opt-in Oriel rotation-only source dimensions are not positive");
		const originalUnitBoxSource = sourceGeometrySignature === exactBeamGeometryPayloadSignature(UNIT_BOX);
		const mappedUnitBoxSource = isBuildKitBeamWorldUvGeometry(sourceGeometry) && sourceGeometry.parameters?.width === 1 && sourceGeometry.parameters?.height === 1 && sourceGeometry.parameters?.depth === 1 && exactBeamGeometrySignatureWithoutUv(sourceGeometry) === exactBeamGeometrySignatureWithoutUv(UNIT_BOX) && sourceGeometry.userData[BUILD_KIT_BEAM_WORLD_UV_KEY].dimensionsM.every((value, index) => Object.is(value, dimensions[index])) && equalTypedArrayValues(sourceGeometry.getAttribute("uv")?.array, buildKitBeamWorldUvArray(UNIT_BOX, dimensions));
		if (!originalUnitBoxSource && !mappedUnitBoxSource) throw new Error("Opt-in Oriel rotation-only source requires the original complete unit box or its exact bound world-metric UV mapping");
		const bakedGeometry = exactOrielBakedDimensionGeometry(sourceGeometry, dimensions), modelMatrix = new THREE.Matrix4().makeBasis(new THREE.Vector3(...sharedFrame.direction), new THREE.Vector3(...sharedFrame.worldUp), new THREE.Vector3(...sharedFrame.side));
		modelMatrix.setPosition(original.elements[12], original.elements[13], original.elements[14]);
		if (!Number.isFinite(modelMatrix.determinant()) || modelMatrix.determinant() <= 0) throw new Error("Opt-in Oriel horizontal rail basis is not a positive affine frame");
		const displacement = exactBeamVertexDisplacementL1Upper(sourceGeometry, original, bakedGeometry, modelMatrix), bound = exactRationalCeilingNumber(displacement), material = mesh.material;
		const originalTrs = {
			position: mesh.position.toArray(),
			quaternion: mesh.quaternion.toArray(),
			scale: mesh.scale.toArray()
		}, geometrySignature = exactBeamGeometryPayloadSignature(bakedGeometry), sourcePosition = sourceGeometry.getAttribute("position");
		const receipt = {
			schema: "oriel-horizontal-rail-baked-source-evolution-v2",
			sourceEvolution: {
				schema: "rotation-only-f32-dimension-bake-v2",
				method: "scale-UNIT_BOX-positions-in-F32-then-apply-one-shared-rotation-only-XZ-and-world-Y-matrix",
				originalMatrixElements: original.elements.slice(),
				modelMatrixElements: modelMatrix.elements.slice(),
				originalTrsMetadata: originalTrs,
				authoredPathEndpoints: {
					a: sourceData.a.slice(),
					b: sourceData.b.slice()
				},
				pathEndpointsUnchanged: true,
				sharedFrame: {
					directionKey,
					rotationElements: modelMatrix.elements.slice(0, 12),
					rotationOnly: true,
					geometryDimensionsBakedF32: dimensions.slice()
				},
				sourceGeometryPayloadSignature: sourceGeometrySignature,
				modelGeometryPayloadSignature: geometrySignature,
				geometryPayloadChanged: sourceGeometrySignature !== geometrySignature,
				sourceVertexCount: sourcePosition.count,
				modelVertexCount: bakedGeometry.getAttribute("position").count,
				positionAttributeReferencePreserved: false,
				uvAttributeReferencePreserved: bakedGeometry.getAttribute("uv") === sourceGeometry.getAttribute("uv"),
				normalAttributeReferencePreserved: bakedGeometry.getAttribute("normal") === sourceGeometry.getAttribute("normal"),
				indexReferencePreserved: bakedGeometry.index === sourceGeometry.index,
				materialReferencePreserved: mesh.material === material,
				matrixAutoUpdate: false,
				modelScaleMetadata: [
					1,
					1,
					1
				],
				maximumWorldVertexDisplacementL1UpperBoundM: bound,
				maximumWorldVertexDisplacementL1UpperBoundExactM: exactRationalText(displacement),
				maximumWorldVertexDisplacementObservedDoubleM: exactBeamVertexDelta(sourceGeometry, original, bakedGeometry, modelMatrix),
				sourceEvolutionIsExplicit: true,
				oldSourceIdentityClaimed: false,
				wholeAssemblyApproved: false
			}
		};
		mesh.geometry = bakedGeometry;
		mesh.scale.set(1, 1, 1);
		mesh.matrixAutoUpdate = false;
		mesh.matrix.copy(modelMatrix);
		mesh.matrixWorldNeedsUpdate = true;
		mesh.userData = {
			...mesh.userData,
			orielHorizontalRailBasisSource: receipt
		};
		return receipt;
	}
	_applyOrielHorizontalRailBasisSource(mesh, sourceData = mesh?.userData, originalMatrix = mesh?.matrix?.clone()) {
		if (!this.orielHorizontalRailBasisSources || this.warp !== 0 || !mesh?.isMesh || !sourceData || typeof sourceData !== "object" || sourceData.oriel !== true || !["bruestungsriegel", "sturzriegel"].includes(sourceData.kind) || !Array.isArray(sourceData.a) || !Array.isArray(sourceData.b) || sourceData.a.length !== 3 || sourceData.b.length !== 3 || !sourceData.a.every(Number.isFinite) || !sourceData.b.every(Number.isFinite) || sourceData.a[1] !== sourceData.b[1] || sourceData.a[0] === sourceData.b[0] && sourceData.a[2] === sourceData.b[2] || (sourceData.extend ?? 0) !== 0 || sourceData.exactCardinalBeamSource || mesh.userData?.exactCardinalBeamSource) return null;
		if (!originalMatrix?.isMatrix4 || !originalMatrix.elements.every(Number.isFinite) || !mesh.geometry?.attributes?.position?.array || !mesh.material || Array.isArray(mesh.material) || ![
			mesh.scale.x,
			mesh.scale.y,
			mesh.scale.z
		].every((value) => Number.isFinite(value) && value > 0)) throw new Error("Opt-in Oriel horizontal rail source is not a complete positive affine beam");
		if (mesh.parent) {
			mesh.parent.updateWorldMatrix(true, false);
			const identity = new THREE.Matrix4();
			if (mesh.parent.matrixWorld.toArray().some((value, index) => value !== identity.elements[index])) throw new Error("Opt-in Oriel horizontal rail source requires the identity parent frame");
		}
		const original = originalMatrix.clone(), horizontalDirection = new THREE.Vector3(sourceData.b[0] - sourceData.a[0], 0, sourceData.b[2] - sourceData.a[2]);
		if (horizontalDirection.lengthSq() === 0) throw new Error("Opt-in Oriel horizontal rail has no horizontal authored direction");
		horizontalDirection.normalize();
		const worldUp = new THREE.Vector3(0, 1, 0), sideAxis = new THREE.Vector3().crossVectors(horizontalDirection, worldUp).normalize();
		if (![...horizontalDirection.toArray(), ...sideAxis.toArray()].every(Number.isFinite) || sideAxis.lengthSq() === 0) throw new Error("Opt-in Oriel horizontal rail basis is degenerate");
		const modelMatrix = new THREE.Matrix4().makeBasis(horizontalDirection, worldUp, sideAxis).scale(mesh.scale);
		modelMatrix.setPosition(original.elements[12], original.elements[13], original.elements[14]);
		if (!Number.isFinite(modelMatrix.determinant()) || modelMatrix.determinant() <= 0) throw new Error("Opt-in Oriel horizontal rail basis is not a positive affine frame");
		const displacement = exactBeamVertexDisplacementL1Upper(mesh.geometry, original, mesh.geometry, modelMatrix), bound = exactRationalCeilingNumber(displacement);
		if (bound > 1e-12) throw new Error("Opt-in Oriel horizontal rail basis exceeds the unchanged source-vertex gate");
		const geometrySignature = exactBeamGeometryPayloadSignature(mesh.geometry), positionAttribute = mesh.geometry.getAttribute("position"), uvAttribute = mesh.geometry.getAttribute("uv"), normalAttribute = mesh.geometry.getAttribute("normal"), index = mesh.geometry.index, originalTrs = {
			position: mesh.position.toArray(),
			quaternion: mesh.quaternion.toArray(),
			scale: mesh.scale.toArray()
		};
		const receipt = {
			schema: "oriel-horizontal-rail-basis-source-evolution-v1",
			sourceEvolution: {
				schema: "rotation-only-authored-horizontal-rail-basis-v1",
				method: "direct-authored-xz-direction-and-exact-world-y-basis-before-quaternion",
				originalMatrixElements: original.elements.slice(),
				modelMatrixElements: modelMatrix.elements.slice(),
				originalTrsMetadata: originalTrs,
				authoredPathEndpoints: {
					a: sourceData.a.slice(),
					b: sourceData.b.slice()
				},
				pathEndpointsUnchanged: true,
				geometryPayloadSignature: geometrySignature,
				geometryPayloadUnchanged: exactBeamGeometryPayloadSignature(mesh.geometry) === geometrySignature,
				positionAttributeReferencePreserved: mesh.geometry.getAttribute("position") === positionAttribute,
				uvAttributeReferencePreserved: mesh.geometry.getAttribute("uv") === uvAttribute,
				normalAttributeReferencePreserved: mesh.geometry.getAttribute("normal") === normalAttribute,
				indexReferencePreserved: mesh.geometry.index === index,
				materialReferencePreserved: true,
				matrixAutoUpdate: false,
				maximumWorldVertexDisplacementL1UpperBoundM: bound,
				maximumWorldVertexDisplacementL1UpperBoundExactM: exactRationalText(displacement),
				maximumWorldVertexDisplacementObservedDoubleM: exactBeamVertexDelta(mesh.geometry, original, mesh.geometry, modelMatrix),
				unchangedVertexGateM: 1e-12,
				wholeAssemblyApproved: false
			}
		};
		mesh.matrixAutoUpdate = false;
		mesh.matrix.copy(modelMatrix);
		mesh.matrixWorldNeedsUpdate = true;
		mesh.userData = {
			...mesh.userData,
			orielHorizontalRailBasisSource: receipt
		};
		return receipt;
	}
	_wallRailKey(data) {
		return JSON.stringify([data.wallId, data.floorIdx]);
	}
	_usesExactCardinalBeamSources(data) {
		return this.exactCardinalBeamSources || this.mainHouseUpperWallCardinalBeamSources && isMainHouseUpperWallCardinalScope(data);
	}
	_exactCardinalPostWallBindingData(data) {
		if (data.oriel === true) return [];
		const scopedWallIds = this.mainHouseUpperWallCardinalBeamSources && isMainHouseUpperWallCardinalScope(data);
		if (!this.exactCardinalSharedWallIds && !scopedWallIds || data.wallIds === void 0) return [{
			kind: data.kind,
			wallId: data.wallId,
			floorIdx: data.floorIdx,
			...scopedWallIds ? { mainHouseUpperWallCardinalSourceScope: MAIN_HOUSE_UPPER_WALL_CARDINAL_SOURCE_SCOPE } : {}
		}];
		if (!Array.isArray(data.wallIds) || data.wallIds.some((wallId) => typeof wallId !== "string" || wallId.length === 0)) throw new Error("Exact shared corner post wallIds must be an explicit nonempty string list");
		return [.../* @__PURE__ */ new Set([data.wallId, ...data.wallIds])].map((wallId) => ({
			kind: data.kind,
			wallId,
			floorIdx: data.floorIdx,
			...scopedWallIds ? { mainHouseUpperWallCardinalSourceScope: MAIN_HOUSE_UPPER_WALL_CARDINAL_SOURCE_SCOPE } : {}
		}));
	}
	_recordPostWallRailDatum(post, plan, changes) {
		const source = post.mesh.userData.exactCardinalBeamSource;
		if (!source?.sourceEvolution) throw new Error("Exact shared wall post is not bound to its source evolution");
		const exactPlane = exactRationalText(exactRationalFromDouble(plan.targetY));
		source.sourceEvolution.sharedOwnerDatums ??= [];
		let row = source.sourceEvolution.sharedOwnerDatums.find((item) => item.endpoint === plan.endpoint);
		if (!row) {
			row = {
				schema: "exact-cardinal-shared-wall-owner-datum-v1",
				endpoint: plan.endpoint,
				worldY: plan.targetY,
				exactPlane,
				originalEndpointY: post.originalEndpointY[plan.endpoint],
				positiveAreaRailAuthorities: [],
				railSourceEvolution: []
			};
			source.sourceEvolution.sharedOwnerDatums.push(row);
		} else if (row.exactPlane !== exactPlane) throw new Error("Exact shared wall post has conflicting bound rail datums");
		row.positiveAreaRailAuthorities ??= [];
		row.railSourceEvolution ??= [];
		const authorities = plan.candidates.map((candidate) => ({
			sourceOrdinal: candidate.rail.sourceOrdinal,
			role: candidate.rail.surfaceRole,
			sourceWallId: candidate.rail.wallId,
			sourceFloorIdx: candidate.rail.floorIdx,
			originalPlaneExact: exactRationalText(candidate.rail.originalPlane),
			positiveAreaOverlap: candidate.overlapProof
		}));
		for (const authority of authorities) if (!row.positiveAreaRailAuthorities.some((existing) => existing.sourceOrdinal === authority.sourceOrdinal)) row.positiveAreaRailAuthorities.push(authority);
		for (const change of changes) if (!row.railSourceEvolution.some((existing) => existing.authoritySourceOrdinal === change.authoritySourceOrdinal)) row.railSourceEvolution.push(change);
	}
	_registerExactWallPost(mesh, data, ordinal, postAxis, postSign, postAxes, a, b, w, h) {
		if (!this._usesExactCardinalBeamSources(data) || ![
			"staender",
			"eckstaender",
			"bundstaender"
		].includes(data.kind) || data.oriel || typeof data.wallId !== "string" || !Number.isInteger(data.floorIdx) || postAxis !== 1) return;
		for (const bindingData of this._exactCardinalPostWallBindingData(data)) {
			const key = this._wallRailKey(bindingData), rows = this._exactWallPosts.get(key) ?? [];
			if (!rows.some((row) => row.mesh === mesh)) rows.push({
				mesh,
				data: bindingData,
				ordinal,
				postAxis,
				postSign,
				postAxes: { halfByAxis: new Map(postAxes.halfByAxis) },
				a: a.clone(),
				b: b.clone(),
				w,
				h,
				originalEndpointY: {
					a: a.y,
					b: b.y
				}
			});
			this._exactWallPosts.set(key, rows);
		}
	}
	registerExactCardinalSharedPostWallId(mesh, wallId) {
		const original = mesh?.isMesh ? [...this._exactWallPosts.values()].flat().find((row) => row.mesh === mesh) : null;
		const scopedAlias = this.mainHouseUpperWallCardinalBeamSources && !!original && isMainHouseUpperWallCardinalScope(original.data) && MAIN_HOUSE_WALL_IDS.has(wallId);
		if (!this.exactCardinalSharedWallIds && !scopedAlias) return false;
		if (!mesh?.isMesh || typeof wallId !== "string" || wallId.length === 0 || !Array.isArray(mesh.userData?.wallIds) || !mesh.userData.wallIds.includes(wallId)) throw new Error("Exact shared corner post alias must be present on the actual source mesh");
		if (!original) return false;
		if (original.data.wallId === wallId) return false;
		const data = {
			kind: original.data.kind,
			wallId,
			floorIdx: original.data.floorIdx,
			...scopedAlias ? { mainHouseUpperWallCardinalSourceScope: MAIN_HOUSE_UPPER_WALL_CARDINAL_SOURCE_SCOPE } : {}
		};
		const key = this._wallRailKey(data), rows = this._exactWallPosts.get(key) ?? [];
		if (rows.some((row) => row.mesh === mesh)) return false;
		const alias = {
			...original,
			data
		};
		rows.push(alias);
		this._exactWallPosts.set(key, rows);
		const plans = this._postDatumPlan(data, alias.a, alias.b, alias.postAxes, alias.postAxis, alias.postSign, alias.w, alias.h);
		for (const plan of plans ?? []) {
			const originalEndpointY = plan.endpoint === "a" ? alias.originalEndpointY.a : alias.originalEndpointY.b;
			const changes = this._bindWallRailsToPost(plan, alias.ordinal, alias.data.kind, originalEndpointY);
			this._recordPostWallRailDatum(alias, plan, changes);
		}
		return true;
	}
	_postDatumPlan(data, a, b, postAxes, postAxis, postSign, postW, postH) {
		if (![
			"staender",
			"eckstaender",
			"bundstaender"
		].includes(data.kind) || data.oriel || typeof data.wallId !== "string" || !Number.isInteger(data.floorIdx) || postAxis !== 1) return null;
		const lowerEndpoint = postSign > 0 ? "a" : "b", upperEndpoint = postSign > 0 ? "b" : "a";
		const candidates = [];
		for (const rail of this._exactWallRails.get(this._wallRailKey(data)) ?? []) {
			if (rail.surfaceRole === "sill-top" && rail.endpoint !== lowerEndpoint) continue;
			if (rail.surfaceRole === "raehm-bottom" && rail.endpoint !== upperEndpoint) continue;
			const alongHalf = postAxes.halfByAxis.get(rail.alongAxis);
			const acrossHalf = postAxes.halfByAxis.get(rail.crossAxis);
			if (!alongHalf || !acrossHalf) continue;
			const alongOverlap = exactCenteredOverlapRange(a.getComponent(rail.alongAxis), alongHalf, rail.alongMin, rail.alongMax);
			if (!alongOverlap) continue;
			const acrossOverlap = exactCenteredOverlap(a.getComponent(rail.crossAxis), acrossHalf, rail.crossCenter, rail.crossHalf);
			if (!acrossOverlap) continue;
			const endpoint = rail.surfaceRole === "sill-top" ? lowerEndpoint : upperEndpoint;
			if (rail.endpoint !== endpoint) continue;
			const endpointY = endpoint === "a" ? a.y : b.y;
			if (rail.boundDatumY !== null && rail.boundDatumY !== endpointY) continue;
			candidates.push({
				rail,
				endpoint: rail.endpoint,
				endpointY,
				overlapProof: {
					alongAxis: [
						"x",
						"y",
						"z"
					][rail.alongAxis],
					crossAxis: [
						"x",
						"y",
						"z"
					][rail.crossAxis],
					alongMinimumExact: exactRationalText(alongOverlap.minimum),
					alongMaximumExact: exactRationalText(alongOverlap.maximum),
					alongWidthExact: exactRationalText(alongOverlap.width),
					acrossMinimumExact: exactRationalText(acrossOverlap.minimum),
					acrossMaximumExact: exactRationalText(acrossOverlap.maximum),
					acrossWidthExact: exactRationalText(acrossOverlap.width),
					positiveAreaExact: exactRationalText(exactRationalMul(alongOverlap.width, acrossOverlap.width))
				}
			});
		}
		if (!candidates.length) return null;
		const plans = [];
		for (const endpoint of ["a", "b"]) {
			const rows = candidates.filter((row) => row.endpoint === endpoint);
			if (!rows.length) continue;
			const targetY = rows[0].endpointY;
			if (rows.some((row) => row.endpointY !== targetY)) return null;
			plans.push({
				endpoint,
				targetY,
				candidates: rows
			});
		}
		return plans;
	}
	_registerExactWallRail(mesh, data, ordinal, axis, exactY, exactZ, a, b, h, w, originalMatrix) {
		if (![
			"schwelle",
			"saumschwelle",
			"raehm"
		].includes(data.kind) || data.oriel || typeof data.wallId !== "string" || !Number.isInteger(data.floorIdx) || axis === 1 || exactY.y !== 1 || exactZ.y !== 0) return;
		const sourceElements = originalMatrix.elements;
		if (sourceElements[1] !== 0 || sourceElements[9] !== 0 || sourceElements[5] !== h) return;
		const alongAxis = axis, crossAxis = exactZ.x !== 0 ? 0 : 2;
		const surfaceRole = data.kind === "raehm" ? "raehm-bottom" : "sill-top";
		const localY = surfaceRole === "sill-top" ? .5 : -.5;
		const row = {
			mesh,
			sourceOrdinal: ordinal,
			wallId: data.wallId,
			floorIdx: data.floorIdx,
			kind: data.kind,
			surfaceRole,
			endpoint: surfaceRole === "sill-top" ? "a" : "b",
			alongAxis,
			crossAxis,
			alongMin: Math.min(a.getComponent(alongAxis), b.getComponent(alongAxis)),
			alongMax: Math.max(a.getComponent(alongAxis), b.getComponent(alongAxis)),
			crossCenter: a.getComponent(crossAxis),
			crossHalf: w / 2,
			h,
			w,
			originalMatrix: originalMatrix.clone(),
			originalPlane: exactMatrixYAtLocal(originalMatrix, localY),
			boundDatumY: null
		};
		const key = this._wallRailKey(data), rows = this._exactWallRails.get(key) ?? [];
		rows.push(row);
		this._exactWallRails.set(key, rows);
		for (const post of this._exactWallPosts.get(key) ?? []) {
			const plans = this._postDatumPlan(post.data, post.a, post.b, post.postAxes, post.postAxis, post.postSign, post.w, post.h);
			for (const plan of plans ?? []) {
				if (!plan.candidates.some((candidate) => candidate.rail === row)) continue;
				const changes = this._bindWallRailsToPost(plan, post.ordinal, post.data.kind, post.originalEndpointY[plan.endpoint]);
				this._recordPostWallRailDatum(post, plan, changes);
			}
		}
	}
	_bindWallRailsToPost(plan, postOrdinal, postKind, originalPostEndpointY) {
		if (!plan) return [];
		const changes = [];
		for (const candidate of plan.candidates) {
			const rail = candidate.rail;
			if (rail.boundDatumY !== null && rail.boundDatumY !== plan.targetY) throw new Error("Exact wall rail has conflicting shared datum authorities");
			rail.boundDatumY = plan.targetY;
			const oldPlane = rail.originalPlane;
			const delta = exactRationalSub(exactRationalFromDouble(plan.targetY), oldPlane);
			let railChange = rail.mesh.userData.exactCardinalBeamSource?.sourceEvolution?.sharedSurfaceDatum;
			if (!railChange) {
				if (delta.n !== 0n) {
					const position = rail.mesh.geometry.getAttribute("position");
					const shift = rail.surfaceRole === "sill-top" ? -.5 : .5;
					for (let i = 0; i < position.count; i++) {
						const y = position.getY(i);
						if (![-.5, .5].includes(y)) throw new Error("Exact shared wall rail has an unexpected local cross-section roster");
						position.setY(i, y + shift);
					}
					position.needsUpdate = true;
					rail.mesh.geometry.boundingBox = null;
					rail.mesh.geometry.boundingSphere = null;
					rail.mesh.geometry.computeBoundingBox();
					rail.mesh.geometry.computeBoundingSphere();
					rail.mesh.matrix.elements[13] = plan.targetY;
					rail.mesh.matrixWorldNeedsUpdate = true;
				}
				const row = rail.mesh.userData.exactCardinalBeamSource;
				if (!row?.sourceEvolution) throw new Error("Exact shared wall rail is not bound to its source evolution");
				row.sourceEvolution.modelMatrixElements = rail.mesh.matrix.elements.slice();
				row.sourceEvolution.modelSource.matrixElements = rail.mesh.matrix.elements.slice();
				row.sourceEvolution.modelSource.localCrossSectionRangeY = rail.surfaceRole === "sill-top" ? [-1, 0] : [0, 1];
				const displacementUpper = exactBeamVertexDisplacementL1Upper(UNIT_BOX, rail.originalMatrix, rail.mesh.geometry, rail.mesh.matrix);
				row.sourceEvolution.maximumWorldVertexDisplacementL1UpperBoundM = exactRationalCeilingNumber(displacementUpper);
				row.sourceEvolution.maximumWorldVertexDisplacementL1UpperBoundExactM = exactRationalText(displacementUpper);
				row.sourceEvolution.maximumWorldVertexDisplacementObservedDoubleM = exactBeamVertexDelta(UNIT_BOX, rail.originalMatrix, rail.mesh.geometry, rail.mesh.matrix);
				railChange = {
					schema: "exact-cardinal-shared-wall-surface-datum-v1",
					surfaceRole: rail.surfaceRole,
					authoritySourceOrdinal: postOrdinal,
					authoritySourceOrdinals: [postOrdinal],
					authorityKind: postKind,
					sourceWallId: rail.wallId,
					sourceFloorIdx: rail.floorIdx,
					originalPlaneExact: exactRationalText(oldPlane),
					datumWorldY: plan.targetY,
					datumPlaneExact: exactRationalText(exactRationalFromDouble(plan.targetY)),
					correctionExact: exactRationalText(delta),
					sourceChanged: delta.n !== 0n,
					originalMatrixElements: rail.originalMatrix.elements.slice(),
					modelMatrixElements: rail.mesh.matrix.elements.slice(),
					maximumWorldVertexDisplacementL1UpperBoundM: row.sourceEvolution.maximumWorldVertexDisplacementL1UpperBoundM,
					maximumWorldVertexDisplacementL1UpperBoundExactM: row.sourceEvolution.maximumWorldVertexDisplacementL1UpperBoundExactM,
					maximumWorldVertexDisplacementObservedDoubleM: row.sourceEvolution.maximumWorldVertexDisplacementObservedDoubleM
				};
				row.sourceEvolution.sharedSurfaceDatum = railChange;
				row.sharedSurfaceDatum = railChange;
			} else if (railChange.datumPlaneExact !== exactRationalText(exactRationalFromDouble(plan.targetY))) throw new Error("Exact shared wall rail has conflicting bound surface planes");
			else if (!railChange.authoritySourceOrdinals.includes(postOrdinal)) railChange.authoritySourceOrdinals.push(postOrdinal);
			changes.push({
				schema: "exact-cardinal-shared-wall-surface-datum-v1",
				surfaceRole: rail.surfaceRole,
				authoritySourceOrdinal: rail.sourceOrdinal,
				ownerSourceOrdinal: postOrdinal,
				ownerKind: postKind,
				ownerEndpoint: candidate.endpoint,
				originalEndpointY: originalPostEndpointY,
				datumWorldY: plan.targetY,
				datumPlaneExact: exactRationalText(exactRationalFromDouble(plan.targetY)),
				originalRailPlaneExact: exactRationalText(oldPlane),
				railSourceChanged: railChange.sourceChanged,
				positiveAreaOverlap: candidate.overlapProof
			});
		}
		return changes;
	}
	add(mesh, data = {}) {
		mesh.userData = {
			...mesh.userData,
			...data
		};
		if (data.kind && !data.noPick) this.pickables.push(mesh);
		mesh.castShadow = data.noShadow ? false : true;
		mesh.receiveShadow = true;
		this.group.add(mesh);
		if (data.kind === "gefach") this.infillArt?.bind(mesh);
		return mesh;
	}
	box(cx, cy, cz, sx, sy, sz, mat, data = {}) {
		const gx = Math.max(sx, 1e-4), gy = Math.max(sy, 1e-4), gz = Math.max(sz, 1e-4);
		const boxMaterials = Array.isArray(mat) ? mat : [mat], uvRole = boxMaterials.length > 0 && boxMaterials.every((material) => material?.userData?.materialRole === "timber") ? "timber-long-axis" : "legacy", key = JSON.stringify([
			gx,
			gy,
			gz,
			uvRole
		]);
		let geo = BOX_CACHE.get(key);
		if (!geo) {
			geo = new THREE.BoxGeometry(gx, gy, gz);
			const pos = geo.getAttribute("position"), nor = geo.getAttribute("normal"), uv = [], dimensions = [
				gx,
				gy,
				gz
			];
			let longestAxis = 0;
			if (uvRole === "timber-long-axis") {
				for (let axis = 1; axis < 3; axis++) if (dimensions[axis] > dimensions[longestAxis]) longestAxis = axis;
			}
			for (let i = 0; i < pos.count; i++) {
				const ax = Math.abs(nor.getX(i)), ay = Math.abs(nor.getY(i)), az = Math.abs(nor.getZ(i));
				const normalAxis = ay > ax && ay > az ? 1 : ax > az ? 0 : 2;
				let u, w;
				if (uvRole === "timber-long-axis") {
					if (normalAxis === longestAxis) {
						const across = [
							0,
							1,
							2
						].filter((axis) => axis !== longestAxis);
						u = pos.getComponent(i, across[0]);
						w = pos.getComponent(i, across[1]);
					} else {
						const transverseAxis = [
							0,
							1,
							2
						].find((axis) => axis !== longestAxis && axis !== normalAxis);
						u = pos.getComponent(i, longestAxis);
						w = pos.getComponent(i, transverseAxis);
					}
				} else if (ay > ax && ay > az) {
					u = pos.getX(i);
					w = pos.getZ(i);
				} else if (ax > az) {
					u = pos.getZ(i);
					w = pos.getY(i);
				} else {
					u = pos.getX(i);
					w = pos.getY(i);
				}
				uv.push(u, w);
			}
			geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
			if (BOX_CACHE.size < 4e3) BOX_CACHE.set(key, geo);
		}
		const m = new THREE.Mesh(geo, mat);
		m.position.set(cx, cy, cz);
		return this.add(m, data);
	}
	beam(p1, p2, w, h, mat, data = {}, upHint = null) {
		const authoredA = new THREE.Vector3(...p1), authoredB = new THREE.Vector3(...p2);
		const a = authoredA.clone(), b = authoredB.clone();
		const dir = b.clone().sub(a);
		const authoredDelta = dir.clone();
		const len = dir.length();
		if (len < 1e-5) return null;
		dir.normalize();
		const m = new THREE.Mesh(UNIT_BOX, mat);
		m.position.copy(a).add(b).multiplyScalar(.5);
		m.scale.set(len + (data.extend || 0), h, w);
		let beamWorldUvSource = null;
		const uvMaterials = (Array.isArray(m.material) ? m.material : [m.material]).filter((material) => material?.map);
		if (uvMaterials.length) {
			const sourceGeometry = m.geometry, dimensions = m.scale.toArray(), uv = buildKitBeamWorldUvArray(sourceGeometry, dimensions);
			const geometry = sourceGeometry.clone();
			geometry.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
			geometry.userData = {
				...geometry.userData,
				[BUILD_KIT_BEAM_WORLD_UV_KEY]: {
					schema: BUILD_KIT_BEAM_WORLD_UV_SCHEMA,
					owner: "BuildKit.beam",
					dimensionsM: dimensions.slice(),
					sourceGeometryUuid: sourceGeometry.uuid
				}
			};
			const sourcePosition = sourceGeometry.getAttribute("position"), mappedPosition = geometry.getAttribute("position");
			const sourceNormal = sourceGeometry.getAttribute("normal"), mappedNormal = geometry.getAttribute("normal");
			const sourceIndex = sourceGeometry.index, mappedIndex = geometry.index;
			if (!(equalTypedArrayValues(sourcePosition.array, mappedPosition.array) && equalTypedArrayValues(sourceNormal.array, mappedNormal.array) && !!sourceIndex === !!mappedIndex && (!sourceIndex || equalTypedArrayValues(sourceIndex.array, mappedIndex.array)) && JSON.stringify(sourceGeometry.groups) === JSON.stringify(geometry.groups)) || geometry.type !== sourceGeometry.type || JSON.stringify(geometry.parameters) !== JSON.stringify(sourceGeometry.parameters)) throw new Error("World-metric beam UV authoring changed its actual box geometry or index source");
			m.geometry = geometry;
			beamWorldUvSource = {
				schema: BUILD_KIT_BEAM_WORLD_UV_SCHEMA,
				method: "face-normal local-axis projection at one UV unit per world metre",
				sourceGeometryUuid: sourceGeometry.uuid,
				mappedGeometryUuid: geometry.uuid,
				worldDimensionsM: dimensions.slice(),
				positionNormalIndexPayloadPreserved: true,
				groupsPreserved: true,
				materialReferencePreserved: true,
				sourceMapUuids: uvMaterials.map((material) => material.map.uuid ?? null),
				wholeAssemblyApproved: false
			};
		}
		const up = upHint ? new THREE.Vector3(...upHint) : Math.abs(dir.y) > .9 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(0, 1, 0);
		const zAxis = new THREE.Vector3().crossVectors(dir, up).normalize();
		const yAxis = new THREE.Vector3().crossVectors(zAxis, dir).normalize();
		const authoredBasis = new THREE.Matrix4().makeBasis(dir, yAxis, zAxis);
		const sourceOrdinal = this._exactCardinalBeamOrdinal++;
		const planarWallNormal = this.exactPlanarWallBraceSources ? exactPlanarWallBraceNormal(data, upHint, authoredA, authoredB, this.warp, len, h, w) : null;
		let originalMatrix, exactPlanarWallBraceReceipt = null;
		if (planarWallNormal) {
			const { axis: normalAxis, sign: normalSign } = planarWallNormal;
			const cardinalRows = [
				0,
				1,
				2
			].filter((axis) => axis !== normalAxis);
			const exactWallNormal = new THREE.Vector3(...planarWallNormal.normal);
			const directProfileAxis = new THREE.Vector3().crossVectors(dir, exactWallNormal).normalize();
			if (authoredDelta.getComponent(normalAxis) !== 0 || dir.getComponent(normalAxis) !== 0 || directProfileAxis.getComponent(normalAxis) !== 0 || exactWallNormal.getComponent(normalAxis) !== normalSign || cardinalRows.some((axis) => exactWallNormal.getComponent(axis) !== 0) || ![
				...dir.toArray(),
				...exactWallNormal.toArray(),
				...directProfileAxis.toArray()
			].every(Number.isFinite)) throw new Error("Opt-in planar wall brace did not produce the exact cardinal source basis");
			const legacyQuaternion = new THREE.Quaternion().setFromRotationMatrix(authoredBasis);
			originalMatrix = new THREE.Matrix4().compose(m.position, legacyQuaternion, m.scale);
			const modelMatrix = new THREE.Matrix4().makeBasis(dir, exactWallNormal, directProfileAxis).scale(m.scale).setPosition(m.position);
			for (let axis = 0; axis < 3; axis++) {
				modelMatrix.elements[axis] = axis === normalAxis ? 0 : authoredDelta.getComponent(axis);
				modelMatrix.elements[4 + axis] = axis === normalAxis ? normalSign * h : 0;
				modelMatrix.elements[8 + axis] = axis === normalAxis ? 0 : zAxis.getComponent(axis) * w;
			}
			if (!modelMatrix.elements.every(Number.isFinite) || !(modelMatrix.determinant() > 0)) throw new Error("Opt-in planar wall brace matrix is not finite and positive");
			const sourceGeometry = m.geometry, sourceMaterial = m.material;
			const sourceGeometrySignature = exactBeamGeometryPayloadSignature(sourceGeometry);
			const sourceAttributes = Object.fromEntries(Object.entries(sourceGeometry.attributes));
			const sourceIndex = sourceGeometry.index;
			const displacement = exactBeamVertexDisplacementL1Upper(sourceGeometry, originalMatrix, sourceGeometry, modelMatrix);
			const displacementUpperM = exactRationalCeilingNumber(displacement);
			const modelGeometrySignature = exactBeamGeometryPayloadSignature(sourceGeometry);
			const sourceEvolution = {
				schema: "exact-planar-wall-brace-matrix-source-evolution-v1",
				method: "direct-authored-A-B-span-and-exact-cardinal-wall-normal-positive-double-matrix",
				matrixAuthority: "modelMatrixElements with matrixAutoUpdate=false",
				originalMatrixElements: originalMatrix.elements.slice(),
				modelMatrixElements: modelMatrix.elements.slice(),
				originalMatrixSignedZeroElementIndices: originalMatrix.elements.flatMap((value, index) => Object.is(value, -0) ? [index] : []),
				modelMatrixSignedZeroElementIndices: modelMatrix.elements.flatMap((value, index) => Object.is(value, -0) ? [index] : []),
				originalMatrixElementType: "Float64 Number",
				modelMatrixElementType: "Float64 Number",
				originalMatrixAutoUpdate: true,
				modelMatrixAutoUpdate: false,
				authoredPathEndpoints: {
					a: authoredA.toArray(),
					b: authoredB.toArray()
				},
				pathEndpointsUnchanged: true,
				wallId: data.wallId,
				wallNormalAxis: [
					"x",
					"y",
					"z"
				][normalAxis],
				wallNormalSign: normalSign,
				basisAxes: [
					dir,
					exactWallNormal,
					directProfileAxis
				].map((axis) => axis.toArray()),
				legacyNormalizedNormalAxisComponent: yAxis.getComponent(normalAxis),
				longitudinalAndProfileNormalComponentsExactlyZero: modelMatrix.elements[normalAxis] === 0 && modelMatrix.elements[8 + normalAxis] === 0,
				normalColumnHasOnlyExactCardinalComponent: modelMatrix.elements[4 + normalAxis] === normalSign * h && cardinalRows.every((axis) => modelMatrix.elements[4 + axis] === 0),
				sourceGeometryPayloadSignature: sourceGeometrySignature,
				modelGeometryPayloadSignature: modelGeometrySignature,
				geometryPayloadChanged: sourceGeometrySignature !== modelGeometrySignature,
				geometryUserDataSignature: JSON.stringify(sourceGeometry.userData ?? {}),
				geometryUserDataUnchanged: true,
				morphTargetsRelative: sourceGeometry.morphTargetsRelative,
				morphAttributeNames: Object.keys(sourceGeometry.morphAttributes).sort(),
				typedAttributeRows: exactBeamTypedAttributeRows(sourceGeometry),
				geometrySignedZeroPaths: exactBeamGeometrySignedZeroPaths(sourceGeometry),
				sourceVertexCount: sourceGeometry.getAttribute("position")?.count ?? 0,
				modelVertexCount: sourceGeometry.getAttribute("position")?.count ?? 0,
				positionAttributeReferencePreserved: sourceGeometry.getAttribute("position") === sourceAttributes.position,
				uvAttributeReferencePreserved: sourceGeometry.getAttribute("uv") === sourceAttributes.uv,
				normalAttributeReferencePreserved: sourceGeometry.getAttribute("normal") === sourceAttributes.normal,
				allGeometryAttributeReferencesPreserved: Object.entries(sourceAttributes).every(([name, attribute]) => sourceGeometry.getAttribute(name) === attribute),
				indexReferencePreserved: sourceGeometry.index === sourceIndex,
				geometryReferencePreserved: m.geometry === sourceGeometry,
				materialReferencePreserved: m.material === sourceMaterial,
				materialReferences: Array.isArray(sourceMaterial) ? sourceMaterial.map((material) => ({
					uuid: material?.uuid ?? null,
					type: material?.type ?? null
				})) : [{
					uuid: sourceMaterial?.uuid ?? null,
					type: sourceMaterial?.type ?? null
				}],
				maximumWorldVertexDisplacementL1UpperBoundM: displacementUpperM,
				maximumWorldVertexDisplacementL1UpperBoundExactM: exactRationalText(displacement),
				maximumBoundaryHausdorffDistanceUpperBoundM: displacementUpperM,
				maximumBoundaryHausdorffDistanceUpperBoundExactM: exactRationalText(displacement),
				maximumWorldVertexDisplacementObservedDoubleM: exactBeamVertexDelta(sourceGeometry, originalMatrix, sourceGeometry, modelMatrix),
				correspondence: "same local typed vertex ordinal under original and model affine matrices; convex interpolation bounds every boundary point by the maximum vertex displacement",
				sourceEvolutionIsExplicit: true,
				oldSourceIdentityClaimed: false,
				constructionApproval: false,
				structuralApproval: false,
				wholeAssemblyApproved: false
			};
			exactPlanarWallBraceReceipt = {
				schema: "exact-planar-wall-brace-source-v1",
				sourceOrdinal,
				wallId: data.wallId,
				wallNormalAxis: [
					"x",
					"y",
					"z"
				][normalAxis],
				wallNormalSign: normalSign,
				sourceEvolution
			};
			m.matrixAutoUpdate = false;
			m.matrix.copy(modelMatrix);
			m.matrixWorldNeedsUpdate = true;
		} else {
			m.quaternion.setFromRotationMatrix(authoredBasis);
			m.updateMatrix();
			originalMatrix = m.matrix.clone();
		}
		let exactCardinalReceipt = null, orielHorizontalRailBasisReceipt = null;
		let exactRailRegistration = null, exactPostDatumPlans = null, exactPostAxes = null;
		const usesExactCardinalBeamSource = this._usesExactCardinalBeamSources(data) && this.warp === 0;
		const deltaAxis = usesExactCardinalBeamSource ? exactAxisSign(authoredDelta) : null;
		const upAxis = usesExactCardinalBeamSource ? exactAxisSign(up) : null;
		const noExtension = (data.extend ?? 0) === 0;
		if (deltaAxis && upAxis && deltaAxis.axis !== upAxis.axis && noExtension && Number.isFinite(len) && Number.isFinite(h) && h > 0 && Number.isFinite(w) && w > 0) {
			const exactDir = new THREE.Vector3();
			exactDir.setComponent(deltaAxis.axis, deltaAxis.sign);
			const exactUp = new THREE.Vector3();
			exactUp.setComponent(upAxis.axis, upAxis.sign);
			const exactZ = new THREE.Vector3().crossVectors(exactDir, exactUp);
			if (exactZ.lengthSq() > 0) {
				const exactY = new THREE.Vector3().crossVectors(exactZ, exactDir);
				const endpointEncoding = exactAxisEndpointEncoding(a.toArray(), b.toArray(), deltaAxis.axis, deltaAxis.sign);
				if (endpointEncoding) {
					const postAxes = { halfByAxis: /* @__PURE__ */ new Map() };
					exactPostAxes = postAxes;
					const yAxisIndex = exactY.x !== 0 ? 0 : exactY.y !== 0 ? 1 : 2;
					const zAxisIndex = exactZ.x !== 0 ? 0 : exactZ.y !== 0 ? 1 : 2;
					postAxes.halfByAxis.set(yAxisIndex, h / 2);
					postAxes.halfByAxis.set(zAxisIndex, w / 2);
					exactPostDatumPlans = this._exactCardinalPostWallBindingData(data).flatMap((bindingData) => this._postDatumPlan(bindingData, a, b, postAxes, deltaAxis.axis, deltaAxis.sign, w, h) ?? []);
					const exactMatrix = new THREE.Matrix4().makeBasis(exactDir, exactY, exactZ).clone().scale(new THREE.Vector3(endpointEncoding.scale, h, w)).setPosition(a);
					const centeredRidge = data.kind === "firstpfette" && endpointEncoding.localEnd === 1 && a.getComponent(deltaAxis.axis) === -b.getComponent(deltaAxis.axis);
					const localStart = centeredRidge ? -.5 : 0;
					const localEnd = localStart + endpointEncoding.localEnd;
					if (centeredRidge) exactMatrix.elements[12 + deltaAxis.axis] = 0;
					const beamSourceGeometry = m.geometry;
					const geometry = exactBeamPositionVariant(beamSourceGeometry, endpointEncoding.localEnd, 0, localStart);
					m.geometry = geometry;
					m.matrixAutoUpdate = false;
					m.matrix.copy(exactMatrix);
					m.matrixWorldNeedsUpdate = true;
					const vertexDisplacementUpper = exactBeamVertexDisplacementL1Upper(beamSourceGeometry, originalMatrix, geometry, exactMatrix);
					exactCardinalReceipt = {
						schema: "authored-exact-cardinal-beam-source-v2",
						...isMainHouseUpperWallCardinalScope(data) ? { authoringScope: MAIN_HOUSE_UPPER_WALL_CARDINAL_SOURCE_SCOPE } : {},
						sourceOrdinal,
						directionAxis: [
							"x",
							"y",
							"z"
						][deltaAxis.axis],
						directionSign: deltaAxis.sign,
						basisAxes: [
							exactDir,
							exactY,
							exactZ
						].map((axis) => axis.toArray()),
						endpointEncoding: {
							localStart,
							localEnd,
							axisScale: endpointEncoding.scale,
							authoredStartPathPoint: a.toArray(),
							authoredEndPathPoint: b.toArray(),
							exactStartPlane: exactRationalText(exactRationalFromDouble(a.getComponent(deltaAxis.axis))),
							exactEndPlane: exactRationalText(exactRationalFromDouble(b.getComponent(deltaAxis.axis))),
							exactAffineProduct: exactRationalText(endpointEncoding.signedDelta),
							bothEndpointsExactInAffineFrame: true
						},
						sourceEvolution: {
							schema: "exact-cardinal-beam-source-evolution-v2",
							originalSource: {
								geometry: beamWorldUvSource ? "shared-centered-unit-box-f32-with-source-owned-world-metric-uv" : "shared-centered-unit-box-f32",
								matrixElements: originalMatrix.elements.slice(),
								authoredPathEndpoints: {
									a: authoredA.toArray(),
									b: authoredB.toArray()
								}
							},
							modelSource: {
								geometry: "per-beam-" + (centeredRidge ? "centered" : "endpoint-anchored") + "-unit-box-f32" + (beamWorldUvSource ? "-with-world-metric-uv" : ""),
								localLongitudinalRange: [localStart, localEnd],
								matrixElements: exactMatrix.elements.slice(),
								authoredPathEndpoints: {
									a: a.toArray(),
									b: b.toArray()
								}
							},
							vertexCount: beamSourceGeometry.getAttribute("position").count,
							vertexOrdinalCorrespondence: "complete-row-preserving",
							uvAttributeReferencePreserved: m.geometry.getAttribute("uv") === beamSourceGeometry.getAttribute("uv"),
							maximumWorldVertexDisplacementL1UpperBoundM: exactRationalCeilingNumber(vertexDisplacementUpper),
							maximumWorldVertexDisplacementL1UpperBoundExactM: exactRationalText(vertexDisplacementUpper),
							maximumWorldVertexDisplacementObservedDoubleM: exactBeamVertexDelta(beamSourceGeometry, originalMatrix, geometry, exactMatrix),
							sharedSurfaceDatum: null
						}
					};
					if (exactPostDatumPlans?.length) exactCardinalReceipt.sourceEvolution.sharedOwnerDatums = exactPostDatumPlans.map((plan) => ({
						schema: "exact-cardinal-shared-wall-owner-datum-v1",
						endpoint: plan.endpoint,
						worldY: plan.targetY,
						exactPlane: exactRationalText(exactRationalFromDouble(plan.targetY)),
						originalEndpointY: plan.endpoint === "a" ? authoredA.y : authoredB.y,
						positiveAreaRailAuthorities: plan.candidates.map((row) => ({
							sourceOrdinal: row.rail.sourceOrdinal,
							role: row.rail.surfaceRole,
							sourceWallId: row.rail.wallId,
							sourceFloorIdx: row.rail.floorIdx,
							originalPlaneExact: exactRationalText(row.rail.originalPlane),
							positiveAreaOverlap: row.overlapProof
						}))
					}));
					if (deltaAxis.axis !== 1 && exactY.y === 1 && exactZ.y === 0 && [
						"schwelle",
						"saumschwelle",
						"raehm"
					].includes(data.kind)) exactRailRegistration = {
						axis: deltaAxis.axis,
						exactY,
						exactZ
					};
				}
			}
		}
		if (exactCardinalReceipt === null) {
			const authoredData = {
				...data,
				a: authoredA.toArray(),
				b: authoredB.toArray()
			};
			orielHorizontalRailBasisReceipt = this._applyOrielHorizontalRailBasisSource(m, authoredData, originalMatrix);
			if (!orielHorizontalRailBasisReceipt) orielHorizontalRailBasisReceipt = this._applyOrielHorizontalRailBakedSource(m, authoredData, originalMatrix);
		}
		if (this.warp > 0 && !data.roof && data.kind !== "gefach") {
			const h = Math.abs(Math.sin(m.position.x * 12.9898 + m.position.y * 78.233 + m.position.z * 37.719) * 43758.5453) % 1;
			const h2 = Math.abs(Math.sin(m.position.y * 93.989 + m.position.z * 47.23) * 12543.85) % 1;
			const w = this.warp;
			m.rotation.x += (h - .5) * .05 * w;
			m.rotation.z += (h2 - .5) * .06 * w;
			m.position.y += (h - .5) * .02 * w;
			m.position.x += (h2 - .5) * .015 * w;
		}
		const mesh = this.add(m, {
			...data,
			...beamWorldUvSource ? { beamWorldUvSource } : {},
			...exactCardinalReceipt ? { exactCardinalBeamSource: exactCardinalReceipt } : {},
			...exactPlanarWallBraceReceipt ? { exactPlanarWallBraceSource: exactPlanarWallBraceReceipt } : {},
			...orielHorizontalRailBasisReceipt ? { orielHorizontalRailBasisSource: orielHorizontalRailBasisReceipt } : {},
			a: [
				a.x,
				a.y,
				a.z
			],
			b: [
				b.x,
				b.y,
				b.z
			]
		});
		if (exactRailRegistration) this._registerExactWallRail(mesh, data, sourceOrdinal, exactRailRegistration.axis, exactRailRegistration.exactY, exactRailRegistration.exactZ, a, b, h, w, originalMatrix);
		if (exactCardinalReceipt && deltaAxis.axis === 1) this._registerExactWallPost(mesh, data, sourceOrdinal, deltaAxis.axis, deltaAxis.sign, exactPostAxes, a, b, w, h);
		if (exactPostDatumPlans?.length) for (const plan of exactPostDatumPlans) {
			const originalEndpointY = plan.endpoint === "a" ? authoredA.y : authoredB.y;
			const changes = this._bindWallRailsToPost(plan, sourceOrdinal, data.kind, originalEndpointY);
			this._recordPostWallRailDatum({
				mesh,
				originalEndpointY: {
					a: authoredA.y,
					b: authoredB.y
				}
			}, plan, changes);
		}
		return mesh;
	}
	curvedBeam(p0, c1, c2, p1, w, h, mat, data = {}) {
		const curve = new THREE.CubicBezierCurve3(new THREE.Vector3(...p0), new THREE.Vector3(...c1), new THREE.Vector3(...c2), new THREE.Vector3(...p1));
		const shape = new THREE.Shape();
		shape.moveTo(-h / 2, -w / 2);
		shape.lineTo(h / 2, -w / 2);
		shape.lineTo(h / 2, w / 2);
		shape.lineTo(-h / 2, w / 2);
		shape.closePath();
		const geo = new THREE.ExtrudeGeometry(shape, {
			steps: 14,
			bevelEnabled: false,
			extrudePath: curve
		});
		const m = new THREE.Mesh(geo, mat);
		return this.add(m, data);
	}
	extruded(shape, depth, mat, matrix, data = {}, curveSegments = 12) {
		const geo = new THREE.ExtrudeGeometry(shape, {
			depth,
			bevelEnabled: false,
			curveSegments
		});
		geo.applyMatrix4(matrix);
		const m = new THREE.Mesh(geo, mat);
		return this.add(m, data);
	}
	dispose() {
		this.group.traverse((o) => {
			if (o.isMesh) {
				if (o.geometry !== UNIT_BOX) o.geometry.dispose();
			}
		});
		this._exactWallRails.clear();
	}
};
function applyOrielHorizontalRailBakedSources(group, ownerIds) {
	if (!group?.isGroup || !Array.isArray(ownerIds) || !ownerIds.length || ownerIds.some((id) => typeof id !== "string" || !id) || new Set(ownerIds).size !== ownerIds.length) throw new Error("Oriel baked-source roster needs unique current mesh IDs");
	group.updateMatrixWorld(true);
	const identity = new THREE.Matrix4();
	if (!group.matrixWorld.equals(identity)) throw new Error("Oriel baked-source roster requires the identity assembly frame");
	const meshes = ownerIds.map((id) => {
		const mesh = group.getObjectByName(id);
		if (!mesh?.isMesh || mesh.parent !== group) throw new Error("Oriel baked-source roster is not a direct current source mesh " + id);
		return mesh;
	}), saved = meshes.map((mesh) => ({
		mesh,
		geometry: mesh.geometry,
		matrix: mesh.matrix.clone(),
		matrixAutoUpdate: mesh.matrixAutoUpdate,
		matrixWorldNeedsUpdate: mesh.matrixWorldNeedsUpdate,
		position: mesh.position.clone(),
		quaternion: mesh.quaternion.clone(),
		scale: mesh.scale.clone(),
		userData: structuredClone(mesh.userData)
	})), producer = new BuildKit({ orielHorizontalRailBakedSources: true });
	try {
		const receiptRows = [];
		for (const mesh of meshes) {
			const receipt = producer._applyOrielHorizontalRailBakedSource(mesh, mesh.userData, mesh.matrix.clone());
			if (!receipt) throw new Error("Current Oriel source is outside the checked baked-source producer scope " + mesh.name);
			receiptRows.push({
				id: mesh.name,
				receipt
			});
			group.updateMatrixWorld(true);
		}
		return {
			schema: "oriel-horizontal-rail-baked-source-roster-evolution-v1",
			ownerIds: ownerIds.slice(),
			receiptRows,
			sourceRosterChanged: true,
			wholeAssemblyApproved: false
		};
	} catch (error) {
		for (const row of saved) {
			if (row.mesh.geometry !== row.geometry) row.mesh.geometry.dispose();
			row.mesh.geometry = row.geometry;
			row.mesh.matrix.copy(row.matrix);
			row.mesh.matrixAutoUpdate = row.matrixAutoUpdate;
			row.mesh.matrixWorldNeedsUpdate = row.matrixWorldNeedsUpdate;
			row.mesh.position.copy(row.position);
			row.mesh.quaternion.copy(row.quaternion);
			row.mesh.scale.copy(row.scale);
			row.mesh.userData = row.userData;
		}
		group.updateMatrixWorld(true);
		throw error;
	}
}
function makeWallSpace(origin, uDir, normal) {
	const o = new THREE.Vector3(...origin);
	const u = new THREE.Vector3(...uDir).normalize();
	const n = new THREE.Vector3(...normal).normalize();
	return {
		origin: o,
		u,
		n,
		toWorld(uu, yy, off = 0) {
			return [
				o.x + u.x * uu + n.x * off,
				o.y + yy,
				o.z + u.z * uu + n.z * off
			];
		},
		matrixAt(off = 0) {
			const m = new THREE.Matrix4();
			const zAxis = n.clone();
			const xAxis = u.clone();
			const yAxis = new THREE.Vector3(0, 1, 0);
			m.makeBasis(xAxis, yAxis, zAxis);
			m.setPosition(o.x + n.x * off, o.y, o.z + n.z * off);
			return m;
		}
	};
}
function cellX(i, cols, totalW, asym) {
	if (!asym) return i * totalW / cols;
	const power = Math.pow(4, asym);
	const t = i / cols;
	return Math.pow(t, power) * totalW;
}

//#endregion
export { BUILD_KIT_BEAM_WORLD_UV_SCHEMA, BuildKit, MAIN_HOUSE_UPPER_WALL_CARDINAL_SOURCE_SCOPE, PART_INFO, applyOrielHorizontalRailBakedSources, buildKitBeamWorldUvArray, cellX, isBuildKitBeamWorldUvGeometry, kit_exports, makeWallSpace };