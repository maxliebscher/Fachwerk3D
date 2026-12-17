import { __exportAll } from "../../_virtual/_rolldown/runtime.js";
import createManifold from "../../_virtual/_fachwerk-native-boundary.js";
import { decomposeActualMeshConvexCells, sweptStockCollisions } from "./machinedStock.js";
import { orientedTriangleSignature as signature, verifiedMachinedStock } from "./verifiedMachining.js";
import { pointInsideClosedMesh } from "./solidProbe.js";
import * as T from "three";

//#region ../src/gen/spatialStock.js
var spatialStock_exports = /* @__PURE__ */ __exportAll({
	auditConvexSeparation: () => auditConvexSeparation,
	bindSpatialNativePhysicalComponents: () => bindSpatialNativePhysicalComponents,
	createSpatialNativePhysicalComponentsForMesh: () => createSpatialNativePhysicalComponentsForMesh,
	initializeSpatialStock: () => initializeSpatialStock,
	intersectSpatialProfiles: () => intersectSpatialProfiles,
	offsetSpatialProfile: () => offsetSpatialProfile,
	offsetSpatialProfiles: () => offsetSpatialProfiles,
	spatialBearingProbe: () => spatialBearingProbe,
	spatialBearingProbeRecipe: () => spatialBearingProbeRecipe,
	spatialContainsConvexProbe: () => spatialContainsConvexProbe,
	spatialMissingVolume: () => spatialMissingVolume,
	spatialOverlapVolume: () => spatialOverlapVolume,
	spatialPathCollisions: () => spatialPathCollisions,
	spatialPathCollisionsIncludingSurfaces: () => spatialPathCollisionsIncludingSurfaces,
	spatialRecipeFromMesh: () => spatialRecipeFromMesh,
	spatialRecipeFromPlanar: () => spatialRecipeFromPlanar,
	spatialSplitSequenceInFrame: () => spatialSplitSequenceInFrame,
	spatialStock: () => spatialStock,
	spatialStockInFrame: () => spatialStockInFrame,
	spatialStockReady: () => spatialStockReady,
	spatialSweepRecipe: () => spatialSweepRecipe,
	spatialUncoveredVolume: () => spatialUncoveredVolume,
	subtractSpatialProfiles: () => subtractSpatialProfiles,
	unionSpatialProfiles: () => unionSpatialProfiles,
	validateSpatialNativePhysicalComponents: () => validateSpatialNativePhysicalComponents,
	verifiedSpatialStock: () => verifiedSpatialStock,
	verifiedWoodStock: () => verifiedWoodStock,
	woodOverlap: () => woodOverlap
});
let engine = null;
let pending = null;
const spatialSplitNativeTopology = /* @__PURE__ */ new WeakMap();
const rationalGcd = (a, b) => {
	a = a < 0n ? -a : a;
	b = b < 0n ? -b : b;
	while (b) {
		const r = a % b;
		a = b;
		b = r;
	}
	return a || 1n;
};
function exactF32TriangleVolume(vertProperties, triVerts, numProp) {
	if (!(vertProperties instanceof Float32Array) || !Number.isInteger(numProp) || numProp < 3 || triVerts.length % 3) throw new Error("Exact triangle volume requires Float32 XYZ and complete triangles");
	const view = /* @__PURE__ */ new DataView(/* @__PURE__ */ new ArrayBuffer(4)), parts = new Array(vertProperties.length / numProp), decode = (value) => {
		if (!Number.isFinite(value)) throw new Error("Nonfinite triangle coordinate");
		view.setFloat32(0, value, false);
		const bits = view.getUint32(0, false), negative = bits >>> 31 !== 0, exponent = bits >>> 23 & 255, fraction = bits & 8388607;
		if (exponent === 255) throw new Error("Nonfinite triangle coordinate");
		if (exponent === 0) return {
			mantissa: (negative ? -1n : 1n) * BigInt(fraction),
			exponent: -149
		};
		return {
			mantissa: (negative ? -1n : 1n) * BigInt(1 << 23 | fraction),
			exponent: exponent - 150
		};
	};
	let commonExponent = Infinity;
	for (let vertex = 0; vertex < parts.length; vertex++) {
		const row = [];
		for (let axis = 0; axis < 3; axis++) {
			const part = decode(vertProperties[vertex * numProp + axis]);
			row.push(part);
			if (part.mantissa !== 0n) commonExponent = Math.min(commonExponent, part.exponent);
		}
		parts[vertex] = row;
	}
	if (!Number.isFinite(commonExponent)) return {
		numerator: 0n,
		denominator: 1n,
		number: 0,
		exact: "0/1"
	};
	const coordinates = parts.map((row) => row.map((part) => part.mantissa === 0n ? 0n : part.mantissa << BigInt(part.exponent - commonExponent)));
	let determinantSum = 0n;
	for (let index = 0; index < triVerts.length; index += 3) {
		const a = coordinates[triVerts[index]], b = coordinates[triVerts[index + 1]], c = coordinates[triVerts[index + 2]];
		if (!a || !b || !c) throw new Error("Triangle index is outside the Float32 vertex array");
		determinantSum += a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0]);
	}
	let numerator = determinantSum, denominator = 6n, power = 3 * commonExponent;
	if (power >= 0) numerator <<= BigInt(power);
	else denominator <<= BigInt(-power);
	const divisor = rationalGcd(numerator, denominator);
	numerator /= divisor;
	denominator /= divisor;
	return {
		numerator,
		denominator,
		number: Number(numerator) / Number(denominator),
		exact: `${numerator}/${denominator}`
	};
}
function exactF32GeometryBoundaryAudit(geometry) {
	const position = geometry?.attributes?.position, index = geometry?.index;
	if (!position || !(position.array instanceof Float32Array) || position.itemSize !== 3 || position.normalized || position.isInterleavedBufferAttribute) throw new Error("Exact F32 boundary audit requires ordinary Float32 XYZ");
	const count = index?.count ?? position.count;
	if (!Number.isInteger(count) || count < 3 || count % 3) throw new Error("Exact F32 boundary audit requires complete triangles");
	const indices = index?.array ?? Uint32Array.from({ length: position.count }, (_, i) => i), edges = /* @__PURE__ */ new Map(), zeroAreaTriangleOrdinals = [];
	let signedVolumeM3 = 0;
	const point = (id) => {
		if (!Number.isInteger(id) || id < 0 || id >= position.count) throw new Error("Exact F32 boundary audit found an invalid triangle index");
		return [
			position.getX(id),
			position.getY(id),
			position.getZ(id)
		];
	}, key = (p) => p.map((value) => value === 0 ? "0" : String(value)).join(",");
	for (let offset = 0; offset < count; offset += 3) {
		const ids = [
			0,
			1,
			2
		].map((corner) => index ? index.getX(offset + corner) : offset + corner), points = ids.map(point);
		if (!exactF32TriangleHasArea(position.array, ids, position.itemSize)) zeroAreaTriangleOrdinals.push(offset / 3);
		const [a, b, c] = points;
		signedVolumeM3 += (a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
		for (let edge = 0; edge < 3; edge++) {
			const from = key(points[edge]), to = key(points[(edge + 1) % 3]), forward = from < to, edgeKey = forward ? `${from}|${to}` : `${to}|${from}`, row = edges.get(edgeKey) ?? {
				count: 0,
				direction: 0
			};
			row.count++;
			row.direction += forward ? 1 : -1;
			edges.set(edgeKey, row);
		}
	}
	for (const [name, attribute] of Object.entries(geometry.attributes)) if (attribute.isInterleavedBufferAttribute || attribute.normalized || !attribute.array || !Array.from(attribute.array).every(Number.isFinite)) throw new Error("Exact F32 boundary audit found an invalid " + name + " attribute");
	const rows = [...edges.values()];
	return {
		triangleCount: count / 3,
		indexCount: index?.count ?? null,
		vertexCount: position.count,
		exactTriangleVolume: exactF32TriangleVolume(position.array, indices, position.itemSize),
		signedVolumeM3,
		zeroAreaTriangleOrdinals,
		zeroAreaTriangleCount: zeroAreaTriangleOrdinals.length,
		boundaryEdgeCount: rows.filter((row) => row.count === 1).length,
		nonmanifoldEdgeCount: rows.filter((row) => row.count !== 2).length,
		orientationMismatchEdgeCount: rows.filter((row) => row.count === 2 && row.direction !== 0).length,
		coordinateClosedOrientedShell: rows.every((row) => row.count === 2 && row.direction === 0),
		attributeLayout: Object.entries(geometry.attributes).map(([name, attribute]) => [
			name,
			attribute.array.constructor.name,
			attribute.itemSize,
			attribute.count
		]).sort((a, b) => a[0].localeCompare(b[0]))
	};
}
function spatialPhysicalFingerprint(value) {
	const text = typeof value === "string" ? value : JSON.stringify(value);
	let a = 2166136261, b = 2654435769, c = 2246822507, d = 3266489909;
	for (let i = 0; i < text.length; i++) {
		const ch = text.charCodeAt(i);
		a = Math.imul(a ^ ch, 16777619);
		b = Math.imul(b ^ ch, 1540483477);
		c = Math.imul(c ^ ch, 668265261);
		d = Math.imul(d ^ ch, 374761393);
	}
	return [
		a,
		b,
		c,
		d
	].map((v) => (v >>> 0).toString(16).padStart(8, "0")).join("") + `:${text.length}`;
}
function exactF32TriangleHasArea(vertProperties, triangle, numProp) {
	const view = /* @__PURE__ */ new DataView(/* @__PURE__ */ new ArrayBuffer(4)), decode = (value) => {
		if (!Number.isFinite(value)) throw Error("Nonfinite native triangle vertex");
		view.setFloat32(0, value, false);
		const bits = view.getUint32(0, false), negative = bits >>> 31 !== 0, exponent = bits >>> 23 & 255, fraction = bits & 8388607;
		if (exponent === 255) throw Error("Nonfinite native triangle vertex");
		if (exponent === 0) return {
			mantissa: (negative ? -1n : 1n) * BigInt(fraction),
			exponent: -149
		};
		return {
			mantissa: (negative ? -1n : 1n) * BigInt(1 << 23 | fraction),
			exponent: exponent - 150
		};
	};
	const rows = triangle.map((vertex) => [
		0,
		1,
		2
	].map((axis) => decode(vertProperties[vertex * numProp + axis])));
	let commonExponent = Infinity;
	for (const row of rows) for (const coordinate of row) if (coordinate.mantissa !== 0n) commonExponent = Math.min(commonExponent, coordinate.exponent);
	if (!Number.isFinite(commonExponent)) return false;
	const points = rows.map((row) => row.map((coordinate) => coordinate.mantissa === 0n ? 0n : coordinate.mantissa << BigInt(coordinate.exponent - commonExponent))), u = points[1].map((value, axis) => value - points[0][axis]), v = points[2].map((value, axis) => value - points[0][axis]);
	return [
		u[1] * v[2] - u[2] * v[1],
		u[2] * v[0] - u[0] * v[2],
		u[0] * v[1] - u[1] * v[0]
	].some((value) => value !== 0n);
}
function nativePhysicalComponentRoster(data, { diagnostic = false } = {}) {
	if (!(data?.vertProperties instanceof Float32Array) || !Number.isInteger(data.numProp) || data.numProp < 3 || !(data.triVerts instanceof Uint32Array) || !data.triVerts.length || data.triVerts.length % 3) throw Error("Native physical-component receipt needs complete Float32 indexed triangles");
	const vertexCount = data.vertProperties.length / data.numProp, triangleCount = data.triVerts.length / 3, parent = Array.from({ length: triangleCount }, (_, i) => i), find = (i) => {
		let root = i;
		while (parent[root] !== root) root = parent[root];
		while (parent[i] !== i) {
			const next = parent[i];
			parent[i] = root;
			i = next;
		}
		return root;
	}, join = (a, b) => {
		const left = find(a), right = find(b);
		if (left !== right) parent[Math.max(left, right)] = Math.min(left, right);
	}, nativeEdges = /* @__PURE__ */ new Map(), triangleRows = [];
	const exactZeroAreaTriangleOrdinals = [];
	for (let ordinal = 0; ordinal < triangleCount; ordinal++) {
		const ids = [
			0,
			1,
			2
		].map((corner) => data.triVerts[ordinal * 3 + corner]);
		if (ids.some((id) => id >= vertexCount) || new Set(ids).size !== 3) throw Error("Native component triangle has invalid or repeated vertex indices");
		ids.map((id) => [
			0,
			1,
			2
		].map((axis) => data.vertProperties[id * data.numProp + axis]));
		if (!exactF32TriangleHasArea(data.vertProperties, ids, data.numProp)) {
			if (!diagnostic) throw Error("Native component triangle has exact zero area");
			exactZeroAreaTriangleOrdinals.push(ordinal);
		}
		triangleRows.push(ids);
		for (let edge = 0; edge < 3; edge++) {
			const from = ids[edge], to = ids[(edge + 1) % 3], forward = from < to, key = forward ? `${from}|${to}` : `${to}|${from}`, row = nativeEdges.get(key) ?? {
				faces: [],
				direction: 0,
				uses: []
			};
			row.faces.push(ordinal);
			row.direction += forward ? 1 : -1;
			row.uses.push({
				from,
				to,
				triangleOrdinal: ordinal
			});
			nativeEdges.set(key, row);
		}
	}
	for (const row of nativeEdges.values()) for (let i = 1; i < row.faces.length; i++) join(row.faces[0], row.faces[i]);
	const buckets = /* @__PURE__ */ new Map();
	for (let ordinal = 0; ordinal < triangleCount; ordinal++) {
		const root = find(ordinal), rows = buckets.get(root) ?? [];
		rows.push(ordinal);
		buckets.set(root, rows);
	}
	const groups = [...buckets.values()].sort((a, b) => a[0] - b[0]), components = [];
	let sumVolume = {
		numerator: 0n,
		denominator: 1n,
		number: 0,
		exact: "0/1"
	};
	for (let componentIndex = 0; componentIndex < groups.length; componentIndex++) {
		const ordinals = groups[componentIndex], vertices = /* @__PURE__ */ new Set(), edges = /* @__PURE__ */ new Map(), facets = /* @__PURE__ */ new Set(), links = /* @__PURE__ */ new Map(), componentZeroAreaOrdinals = ordinals.filter((ordinal) => exactZeroAreaTriangleOrdinals.includes(ordinal)), exactZeroAreaTriangleCount = componentZeroAreaOrdinals.length;
		const addLink = (vertex, first, second) => {
			const link = links.get(vertex) ?? {
				adjacency: /* @__PURE__ */ new Map(),
				edgeCount: 0
			}, firstEdges = link.adjacency.get(first) ?? /* @__PURE__ */ new Map(), secondEdges = link.adjacency.get(second) ?? /* @__PURE__ */ new Map();
			firstEdges.set(second, (firstEdges.get(second) ?? 0) + 1);
			secondEdges.set(first, (secondEdges.get(first) ?? 0) + 1);
			link.adjacency.set(first, firstEdges);
			link.adjacency.set(second, secondEdges);
			link.edgeCount++;
			links.set(vertex, link);
		};
		for (const ordinal of ordinals) {
			const ids = triangleRows[ordinal], facet = [...ids].sort((a, b) => a - b).join("|");
			if (facets.has(facet)) throw Error("Native component contains a duplicate triangle");
			facets.add(facet);
			ids.forEach((id) => vertices.add(id));
			addLink(ids[0], ids[1], ids[2]);
			addLink(ids[1], ids[2], ids[0]);
			addLink(ids[2], ids[0], ids[1]);
			for (let edge = 0; edge < 3; edge++) {
				const from = ids[edge], to = ids[(edge + 1) % 3], forward = from < to, key = forward ? `${from}|${to}` : `${to}|${from}`, row = edges.get(key) ?? {
					count: 0,
					direction: 0
				};
				row.count++;
				row.direction += forward ? 1 : -1;
				edges.set(key, row);
			}
		}
		const edgeRows = [...edges.values()], boundaryEdgeCount = edgeRows.filter((row) => row.count === 1).length, nonmanifoldEdgeCount = edgeRows.filter((row) => row.count !== 2).length, orientationMismatchEdgeCount = edgeRows.filter((row) => row.count === 2 && row.direction !== 0).length;
		let invalidVertexLinkCount = 0;
		for (const link of links.values()) {
			const nodes = [...link.adjacency.keys()], degree = (node) => [...link.adjacency.get(node).values()].reduce((sum, count) => sum + count, 0);
			if (link.edgeCount !== nodes.length || nodes.some((node) => degree(node) !== 2)) {
				invalidVertexLinkCount++;
				continue;
			}
			const seen = /* @__PURE__ */ new Set(), stack = [nodes[0]];
			while (stack.length) {
				const node = stack.pop();
				if (seen.has(node)) continue;
				seen.add(node);
				for (const neighbor of link.adjacency.get(node).keys()) if (!seen.has(neighbor)) stack.push(neighbor);
			}
			if (seen.size !== nodes.length) invalidVertexLinkCount++;
		}
		const triangleIndices = new Uint32Array(ordinals.length * 3);
		for (let i = 0; i < ordinals.length; i++) triangleIndices.set(triangleRows[ordinals[i]], i * 3);
		const volume = exactF32TriangleVolume(data.vertProperties, triangleIndices, data.numProp);
		sumVolume = exactRationalAdd(sumVolume, volume);
		const strictPositiveShell = boundaryEdgeCount === 0 && nonmanifoldEdgeCount === 0 && orientationMismatchEdgeCount === 0 && invalidVertexLinkCount === 0 && exactZeroAreaTriangleCount === 0 && volume.numerator > 0n;
		components.push({
			id: `native-physical-component-${componentIndex}`,
			triangleOrdinals: ordinals,
			nativeVertexIndices: [...vertices].sort((a, b) => a - b),
			triangleCount: ordinals.length,
			nativeVertexCount: vertices.size,
			nativeEdgeCount: edges.size,
			boundaryEdgeCount,
			nonmanifoldEdgeCount,
			orientationMismatchEdgeCount,
			invalidVertexLinkCount,
			exactZeroAreaTriangleCount,
			exactZeroAreaTriangleOrdinals: componentZeroAreaOrdinals,
			signedVolumeM3: volume.number,
			signedVolumeExactM3: volume.exact,
			strictPositiveShell
		});
	}
	const allOrdinals = components.flatMap((row) => row.triangleOrdinals).sort((a, b) => a - b), completeTrianglePartition = allOrdinals.length === triangleCount && allOrdinals.every((ordinal, index) => ordinal === index), fullVolume = exactF32TriangleVolume(data.vertProperties, data.triVerts, data.numProp), componentVolumeSumExact = sumVolume.exact === fullVolume.exact, allComponentsStrictPositive = components.length > 0 && components.every((row) => row.strictPositiveShell);
	if (!completeTrianglePartition) throw Error("Native physical-component receipt omits or duplicates triangles");
	if (!componentVolumeSumExact) throw Error("Native physical-component signed-volume sum does not bind the complete triangle source");
	if (!diagnostic && !allComponentsStrictPositive) throw Error("Native physical component is not a strict closed positive shell");
	const componentByTriangle = new Array(triangleCount);
	for (let componentOrdinal = 0; componentOrdinal < components.length; componentOrdinal++) for (const ordinal of components[componentOrdinal].triangleOrdinals) componentByTriangle[ordinal] = componentOrdinal;
	const exactZeroAreaTriangleRows = exactZeroAreaTriangleOrdinals.map((triangleOrdinal) => {
		const ids = triangleRows[triangleOrdinal], points = ids.map((id) => [
			0,
			1,
			2
		].map((axis) => data.vertProperties[id * data.numProp + axis])), edges = [];
		for (let edge = 0; edge < 3; edge++) {
			const from = ids[edge], to = ids[(edge + 1) % 3], key = from < to ? `${from}|${to}` : `${to}|${from}`, uses = nativeEdges.get(key);
			edges.push({
				fromIndex: from,
				toIndex: to,
				fromXYZ: points[edge],
				toXYZ: points[(edge + 1) % 3],
				sameF32Point: points[edge].every((value, axis) => value === points[(edge + 1) % 3][axis]),
				incidentTriangleOrdinals: uses?.faces ?? [],
				incidentDirectionSum: uses?.direction ?? 0
			});
		}
		return {
			triangleOrdinal,
			componentOrdinal: componentByTriangle[triangleOrdinal],
			vertexIndices: ids,
			pointsF32M: points,
			edges
		};
	});
	const core = {
		schema: diagnostic ? "spatial-native-physical-components-diagnostic-v1" : "spatial-native-physical-components-v1",
		method: "native Float32 index-edge-connected components before nonindexed BufferGeometry emission",
		triangleCount,
		nativeVertexCount: vertexCount,
		nativeIndexCount: data.triVerts.length,
		completeTrianglePartition,
		componentVolumeSumExact,
		allComponentsStrictPositive,
		exactZeroAreaTriangleOrdinals,
		exactZeroAreaTriangleRows,
		nativeMeshSignature: spatialPhysicalFingerprint({
			numProp: data.numProp,
			vertProperties: Array.from(data.vertProperties),
			triVerts: Array.from(data.triVerts)
		}),
		components
	};
	return {
		...core,
		signature: spatialPhysicalFingerprint(core)
	};
}
function spatialPhysicalGeometryPayload(mesh) {
	mesh.updateWorldMatrix(true, false);
	const geometry = mesh.geometry;
	return {
		attributes: Object.keys(geometry.attributes ?? {}).sort().map((name) => {
			const attribute = geometry.attributes[name];
			if (attribute.isInterleavedBufferAttribute || attribute.normalized || !attribute.array) throw Error("Native physical-component binding rejects normalized or interleaved attributes");
			return [
				name,
				attribute.array.constructor.name,
				attribute.itemSize,
				attribute.count,
				Array.from(attribute.array)
			];
		}),
		index: geometry.index ? {
			type: geometry.index.array.constructor.name,
			itemSize: geometry.index.itemSize,
			count: geometry.index.count,
			values: Array.from(geometry.index.array)
		} : null,
		groups: geometry.groups.map((row) => [
			row.start,
			row.count,
			row.materialIndex
		]),
		drawRange: [geometry.drawRange.start, String(geometry.drawRange.count)],
		matrixWorld: mesh.matrixWorld.toArray()
	};
}
function createSpatialNativePhysicalComponentsForMesh(mesh) {
	if (!mesh?.isMesh || !mesh.geometry) throw new Error("Native physical-component capture requires an actual mesh");
	const position = mesh.geometry.attributes?.position, index = mesh.geometry.index, count = index?.count ?? position?.count;
	if (!position || !(position.array instanceof Float32Array) || position.itemSize !== 3 || position.normalized || position.isInterleavedBufferAttribute || !Number.isInteger(count) || count < 3 || count % 3) throw new Error("Native physical-component capture requires complete actual Float32 XYZ triangles");
	const vertices = [], vertexIds = /* @__PURE__ */ new Map(), triVerts = [], pointKey = (id) => {
		const xyz = [
			position.getX(id),
			position.getY(id),
			position.getZ(id)
		];
		if (!xyz.every(Number.isFinite)) throw new Error("Native physical-component capture found a nonfinite source vertex");
		return {
			xyz,
			key: xyz.map((value) => value === 0 ? "0" : String(value)).join(",")
		};
	};
	for (let triangle = 0; triangle < count / 3; triangle++) {
		const rows = [
			0,
			1,
			2
		].map((corner) => {
			const id = index ? index.getX(triangle * 3 + corner) : triangle * 3 + corner;
			if (!Number.isInteger(id) || id < 0 || id >= position.count) throw new Error("Native physical-component capture found an invalid triangle index");
			const source = pointKey(id);
			let mapped = vertexIds.get(source.key);
			if (mapped === void 0) {
				mapped = vertices.length / 3;
				vertexIds.set(source.key, mapped);
				vertices.push(...source.xyz);
			}
			return mapped;
		});
		if (new Set(rows).size !== 3) throw new Error("Native physical-component capture found a triangle collapsed by exact source-coordinate welding");
		triVerts.push(...rows);
	}
	const receipt = nativePhysicalComponentRoster({
		vertProperties: new Float32Array(vertices),
		triVerts: new Uint32Array(triVerts),
		numProp: 3
	});
	if (receipt.completeTrianglePartition !== true || receipt.componentVolumeSumExact !== true || receipt.allComponentsStrictPositive !== true) throw new Error("Native physical-component capture did not preserve a complete positive closed source roster");
	return receipt;
}
function bindSpatialNativePhysicalComponents(mesh, receipt = mesh?.geometry?.userData?.spatialNativePhysicalComponents) {
	if (!mesh?.isMesh || receipt?.schema !== "spatial-native-physical-components-v1" || !receipt.signature || spatialPhysicalFingerprint(Object.fromEntries(Object.entries(receipt).filter(([key]) => key !== "signature" && key !== "binding"))) !== receipt.signature) throw Error("Invalid native physical-component roster");
	const payload = spatialPhysicalGeometryPayload(mesh), position = mesh.geometry.attributes.position, triangleCount = (mesh.geometry.index?.count ?? position?.count) / 3;
	if (!position || position.itemSize !== 3 || !Number.isInteger(triangleCount) || triangleCount !== receipt.triangleCount) throw Error("Native physical-component roster does not bind every emitted triangle");
	const binding = {
		schema: "spatial-native-physical-components-binding-v1",
		signature: spatialPhysicalFingerprint({
			componentSignature: receipt.signature,
			payload
		}),
		triangleCount,
		worldMatrix: [...mesh.matrixWorld.toArray()]
	};
	return {
		...receipt,
		binding
	};
}
function validateSpatialNativePhysicalComponents(mesh, receipt = mesh?.userData?.spatialNativePhysicalComponents) {
	if (!mesh?.isMesh || receipt?.schema !== "spatial-native-physical-components-v1" || !receipt.binding || receipt.binding.schema !== "spatial-native-physical-components-binding-v1") throw Error("Missing bound native physical-component certificate");
	if (spatialPhysicalFingerprint(Object.fromEntries(Object.entries(receipt).filter(([key]) => key !== "signature" && key !== "binding"))) !== receipt.signature) throw Error("Native physical-component certificate roster signature changed");
	const ordinals = receipt.components.flatMap((row) => row.triangleOrdinals).sort((a, b) => a - b);
	if (receipt.completeTrianglePartition !== true || receipt.componentVolumeSumExact !== true || receipt.allComponentsStrictPositive !== true || typeof receipt.nativeMeshSignature !== "string" || ordinals.length !== receipt.triangleCount || ordinals.some((ordinal, index) => ordinal !== index) || receipt.components.length === 0 || receipt.components.some((row) => !row.strictPositiveShell || !(row.signedVolumeM3 > 0) || !/^\d+\/[1-9]\d*$/.test(row.signedVolumeExactM3))) throw Error("Native physical-component certificate is incomplete or not strictly positive");
	const geometryReceipt = mesh.geometry?.userData?.spatialNativePhysicalComponents;
	if (!geometryReceipt || JSON.stringify(geometryReceipt) !== JSON.stringify(receipt)) throw Error("Native physical-component geometry and mesh certificates differ");
	const payload = spatialPhysicalGeometryPayload(mesh);
	if (spatialPhysicalFingerprint({
		componentSignature: receipt.signature,
		payload
	}) !== receipt.binding.signature || receipt.binding.triangleCount !== receipt.triangleCount || JSON.stringify(receipt.binding.worldMatrix) !== JSON.stringify(mesh.matrixWorld.toArray())) throw Error("Native physical-component geometry or world-pose binding changed");
	return {
		schema: receipt.schema,
		signature: receipt.signature,
		triangleCount: receipt.triangleCount,
		components: receipt.components
	};
}
function exactRationalAdd(first, second) {
	let numerator = first.numerator * second.denominator + second.numerator * first.denominator, denominator = first.denominator * second.denominator;
	const divisor = rationalGcd(numerator, denominator);
	numerator /= divisor;
	denominator /= divisor;
	return {
		numerator,
		denominator,
		number: Number(numerator) / Number(denominator),
		exact: `${numerator}/${denominator}`
	};
}
function exactDoubleRational(value) {
	if (!Number.isFinite(value)) throw new Error("Nonfinite native volume");
	const view = /* @__PURE__ */ new DataView(/* @__PURE__ */ new ArrayBuffer(8));
	view.setFloat64(0, value, false);
	const bits = view.getBigUint64(0, false), negative = bits >> 63n !== 0n, exponentBits = Number(bits >> 52n & 2047n), fraction = bits & (1n << 52n) - 1n;
	let numerator = exponentBits === 0 ? fraction : 1n << 52n | fraction, exponent = exponentBits === 0 ? -1074 : exponentBits - 1023 - 52;
	if (negative) numerator = -numerator;
	let denominator = 1n;
	if (exponent >= 0) numerator <<= BigInt(exponent);
	else denominator <<= BigInt(-exponent);
	const divisor = rationalGcd(numerator, denominator);
	return {
		numerator: numerator / divisor,
		denominator: denominator / divisor
	};
}
function exactRationalDifferenceWithin(first, second, { limitNumerator = 1n, limitDenominator = 1000000000n } = {}) {
	const difference = first.numerator * second.denominator - second.numerator * first.denominator;
	return (difference < 0n ? -difference : difference) * limitDenominator <= limitNumerator * first.denominator * second.denominator;
}
function spatialStockReady() {
	return !!engine;
}
function initializeSpatialStock(options = {}) {
	if (!pending) pending = createManifold(options).then((m) => {
		m.setup();
		engine = m;
		return m;
	}).catch((error) => {
		pending = null;
		throw error;
	});
	return pending;
}
function offsetSpatialProfile(outline, delta) {
	if (!engine || !Number.isFinite(delta)) throw new Error("Invalid profile offset");
	const base = new engine.CrossSection(outline);
	let expanded;
	try {
		expanded = base.offset(delta, "Miter");
		const polygons = expanded.toPolygons();
		if (polygons.length !== 1) throw new Error("Offset changed profile topology");
		return polygons[0];
	} finally {
		expanded?.delete();
		base.delete();
	}
}
function offsetSpatialProfiles(outline, delta) {
	if (!engine || !Number.isFinite(delta)) throw new Error("Invalid profile offset");
	if (!Array.isArray(outline) || outline.length < 3 || !outline.every((point) => Array.isArray(point) && point.length === 2 && point.every(Number.isFinite))) throw new Error("Invalid profile outline");
	const base = new engine.CrossSection(outline);
	let expanded;
	try {
		expanded = base.offset(delta, "Miter");
		const polygons = expanded.toPolygons();
		if (polygons.some((poly) => poly.length < 3 || poly.some((point) => !point.every(Number.isFinite)))) throw new Error("Offset emitted an invalid profile component");
		return polygons.map((poly) => poly.map((point) => [...point]));
	} finally {
		expanded?.delete();
		base.delete();
	}
}
function intersectSpatialProfiles(a, b) {
	if (!engine || ![a, b].every((outline) => Array.isArray(outline) && outline.length >= 3 && outline.every((point) => Array.isArray(point) && point.length === 2 && point.every(Number.isFinite)))) throw Error("Invalid shared spatial profile intersection");
	const left = new engine.CrossSection(a);
	let right, result;
	try {
		right = new engine.CrossSection(b);
		result = left.intersect(right);
		return result.toPolygons().map((poly) => poly.map((point) => [...point]));
	} finally {
		result?.delete();
		right?.delete();
		left.delete();
	}
}
function unionSpatialProfiles(outlines) {
	if (!engine || !Array.isArray(outlines) || !outlines.length || outlines.some((outline) => outline.length < 3 || outline.some((point) => point.length !== 2 || !point.every(Number.isFinite)))) throw Error("Invalid shared spatial profiles");
	const sections = [];
	let union;
	try {
		for (const outline of outlines) sections.push(new engine.CrossSection(outline));
		union = engine.CrossSection.union(sections);
		return union.toPolygons().map((poly) => poly.map((point) => [...point]));
	} finally {
		union?.delete();
		for (const section of sections) section.delete();
	}
}
function subtractSpatialProfiles(outlines, cutOutlines) {
	const valid = (rows) => Array.isArray(rows) && rows.every((outline) => outline.length >= 3 && outline.every((point) => point.length === 2 && point.every(Number.isFinite)));
	if (!engine || !valid(outlines) || !outlines.length || !valid(cutOutlines)) throw Error("Invalid shared spatial profile subtraction");
	const owned = [], keep = (value) => (owned.push(value), value);
	try {
		const source = keep(engine.CrossSection.union(outlines.map((outline) => keep(new engine.CrossSection(outline)))));
		if (!cutOutlines.length) return source.toPolygons().map((poly) => poly.map((point) => [...point]));
		const cutters = keep(engine.CrossSection.union(cutOutlines.map((outline) => keep(new engine.CrossSection(outline)))));
		return keep(source.subtract(cutters)).toPolygons().map((poly) => poly.map((point) => [...point]));
	} finally {
		for (const value of owned.reverse()) value.delete();
	}
}
function spatialStock(recipe, { outputMatrix = null, uvMatrix = outputMatrix, retainNative = false, physicalNativeComponents = false, onNativeComponentDiagnostic = null } = {}) {
	if (!engine) throw new Error("Spatial machining is not initialized");
	if (typeof physicalNativeComponents !== "boolean" || physicalNativeComponents && retainNative || onNativeComponentDiagnostic !== null && typeof onNativeComponentDiagnostic !== "function") throw Error("Native physical-component output requires a concrete mesh export");
	if (uvMatrix && (uvMatrix.length !== 16 || !uvMatrix.every(Number.isFinite) || [
		3,
		7,
		11
	].some((i) => uvMatrix[i] !== 0) || uvMatrix[15] !== 1 || Math.abs(new T.Matrix4().fromArray(uvMatrix).determinant()) < 1e-12)) throw new Error("Invalid UV frame");
	const owned = /* @__PURE__ */ new Set(), own = (o) => (owned.add(o), o), M = engine.Manifold;
	const solid = (node) => {
		if (!node || [
			"box",
			"prism",
			"polyhedron",
			"sweep",
			"union",
			"difference",
			"intersection"
		].filter((k) => node[k]).length !== 1) throw new Error("Ambiguous spatial recipe");
		let result;
		if (node.box) {
			if (node.box.length !== 3 || !node.box.every((v) => Number.isFinite(v) && v > 0)) throw new Error("Invalid spatial box");
			result = own(M.cube(node.box, true));
		} else if (node.prism) {
			const { outline, depth } = node.prism;
			if (!Number.isFinite(depth) || depth <= 0 || outline?.length < 3 || !outline?.every((p) => p.length === 2 && p.every(Number.isFinite))) throw new Error("Invalid spatial prism");
			const area = outline.reduce((s, a, i) => {
				const b = outline[(i + 1) % outline.length];
				return s + a[0] * b[1] - a[1] * b[0];
			}, 0) / 2;
			if (Math.abs(area) < 1e-12) throw new Error("Empty spatial profile");
			result = own(M.extrude(area > 0 ? outline : [...outline].reverse(), depth));
		} else if (node.polyhedron) {
			const { vertices, triangles } = node.polyhedron;
			if (!Array.isArray(vertices) || vertices.length < 12 || vertices.length % 3 || !vertices.every(Number.isFinite) || !Array.isArray(triangles) || triangles.length < 12 || triangles.length % 3 || !triangles.every((i) => Number.isInteger(i) && i >= 0 && i < vertices.length / 3)) throw new Error("Invalid spatial polyhedron");
			result = own(new M(new engine.Mesh({
				numProp: 3,
				vertProperties: new Float32Array(vertices),
				triVerts: new Uint32Array(triangles)
			})));
			if (result.status() !== "NoError") throw new Error("Spatial polyhedron is not closed: " + result.status());
		} else if (node.sweep) {
			const { source, from, delta } = node.sweep;
			if (![from, delta].every((a) => Array.isArray(a) && a.length === 3 && a.every(Number.isFinite)) || delta.every((v) => v === 0)) throw new Error("Invalid spatial sweep");
			result = own(sweptManifold(solid(source), from, delta));
		} else if (node.union) {
			if (!node.union.length) throw new Error("Empty spatial union");
			result = own(M.union(node.union.map(solid)));
		} else if (node.difference) {
			if (node.difference.length !== 2) throw new Error("Invalid spatial difference");
			const cutter = node.difference[1];
			if (cutter.sweep?.directSubtract && !cutter.matrix) {
				const { source, from, delta } = cutter.sweep;
				if (![from, delta].every((a) => Array.isArray(a) && a.length === 3 && a.every(Number.isFinite))) throw new Error("Invalid direct sweep");
				result = own(subtractSweptManifold(solid(node.difference[0]), solid(source), from, delta));
			} else result = own(solid(node.difference[0]).subtract(solid(cutter)));
		} else if (node.intersection) {
			if (node.intersection.length !== 2) throw new Error("Invalid spatial intersection");
			result = own(solid(node.intersection[0]).intersect(solid(node.intersection[1])));
		} else throw new Error("Unsupported spatial primitive");
		if (node.matrix) {
			if (node.matrix.length !== 16 || !node.matrix.every(Number.isFinite) || [
				3,
				7,
				11
			].some((i) => node.matrix[i] !== 0) || node.matrix[15] !== 1 || (retainNative ? new T.Matrix4().fromArray(node.matrix).determinant() === 0 : Math.abs(new T.Matrix4().fromArray(node.matrix).determinant()) < 1e-12)) throw new Error("Invalid spatial transform");
			result = own(result.transform(node.matrix));
		}
		if (node.simplify !== void 0) {
			if (!Number.isFinite(node.simplify) || node.simplify <= 0) throw new Error("Invalid simplification distance");
			result = own(result.simplify(node.simplify));
		}
		return result;
	};
	try {
		const result = solid(recipe);
		if (result.status() !== "NoError" || !(result.volume() > (retainNative ? 0 : 1e-12))) throw new Error("Invalid or empty spatial solid: " + result.status());
		if (retainNative) {
			if (outputMatrix) throw Error("Native retention requires an already relative recipe");
			owned.delete(result);
			return {
				native: result,
				volume: result.volume()
			};
		}
		let emitted = result;
		if (outputMatrix) {
			if (outputMatrix.length !== 16 || !outputMatrix.every(Number.isFinite) || [
				3,
				7,
				11
			].some((i) => outputMatrix[i] !== 0) || outputMatrix[15] !== 1 || Math.abs(new T.Matrix4().fromArray(outputMatrix).determinant()) < 1e-12) throw new Error("Invalid spatial output frame");
			emitted = own(result.transform(new T.Matrix4().fromArray(outputMatrix).invert().toArray()));
		}
		const data = emitted.getMesh(), nativeDiagnostic = onNativeComponentDiagnostic ? nativePhysicalComponentRoster(data, { diagnostic: true }) : null;
		if (nativeDiagnostic) onNativeComponentDiagnostic(nativeDiagnostic, data);
		let nativePhysicalComponents = physicalNativeComponents ? nativePhysicalComponentRoster(data) : null;
		if (!nativePhysicalComponents && nativeDiagnostic?.allComponentsStrictPositive) {
			const { signature, ...diagnosticCore } = nativeDiagnostic, core = {
				...diagnosticCore,
				schema: "spatial-native-physical-components-v1"
			};
			nativePhysicalComponents = {
				...core,
				signature: spatialPhysicalFingerprint(core)
			};
		}
		const positions = [];
		for (let i = 0; i < data.vertProperties.length; i += data.numProp) positions.push(...data.vertProperties.slice(i, i + 3));
		const indexed = new T.BufferGeometry();
		indexed.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
		indexed.setIndex(new T.Uint32BufferAttribute(data.triVerts.slice(), 1));
		const geometry = indexed.toNonIndexed();
		indexed.dispose();
		geometry.computeVertexNormals();
		const mergeFrom = Array.from(data.mergeFromVert ?? []), mergeTo = Array.from(data.mergeToVert ?? []), mergePairCount = Math.min(mergeFrom.length, mergeTo.length), mergeCoordinateMismatches = [];
		for (let i = 0; i < mergePairCount; i++) {
			const from = mergeFrom[i], to = mergeTo[i], fromBase = from * data.numProp, toBase = to * data.numProp;
			if (fromBase + 2 >= data.vertProperties.length || toBase + 2 >= data.vertProperties.length || ![
				0,
				1,
				2
			].every((axis) => Object.is(data.vertProperties[fromBase + axis], data.vertProperties[toBase + axis]))) mergeCoordinateMismatches.push({
				from,
				to,
				fromXYZ: [...data.vertProperties.slice(fromBase, fromBase + 3)],
				toXYZ: [...data.vertProperties.slice(toBase, toBase + 3)]
			});
		}
		const p = geometry.attributes.position, n = geometry.attributes.normal, uv = [], uvPose = uvMatrix ? new T.Matrix4().fromArray(uvMatrix) : null, uvNormal = uvPose ? new T.Matrix3().getNormalMatrix(uvPose) : null, uvPoint = new T.Vector3(), uvDirection = new T.Vector3();
		for (let i = 0; i < p.count; i++) {
			const point = uvPoint.fromBufferAttribute(p, i), normal = uvDirection.fromBufferAttribute(n, i);
			if (uvPose) {
				point.applyMatrix4(uvPose);
				normal.applyNormalMatrix(uvNormal);
			}
			const a = Math.abs(normal.x), b = Math.abs(normal.y), c = Math.abs(normal.z);
			if (b >= a && b >= c) uv.push(point.x, point.z);
			else if (a >= c) uv.push(point.z, point.y);
			else uv.push(point.x, point.y);
		}
		geometry.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
		geometry.computeBoundingBox();
		geometry.computeBoundingSphere();
		geometry.userData.spatialNativeTopologyAudit = {
			schema: "manifold-getmesh-merge-coordinate-audit-v1",
			nativeVertexCount: data.vertProperties.length / data.numProp,
			nativeIndexCount: data.triVerts.length,
			mergeFromLength: mergeFrom.length,
			mergeToLength: mergeTo.length,
			mergePairCount,
			mergeCoordinateMismatchCount: mergeCoordinateMismatches.length,
			mergeCoordinateMismatchSample: mergeCoordinateMismatches.slice(0, 8)
		};
		if (nativePhysicalComponents) geometry.userData.spatialNativePhysicalComponents = nativePhysicalComponents;
		return {
			geometry,
			recipe: structuredClone(recipe),
			volume: result.volume(),
			...nativePhysicalComponents ? { nativePhysicalComponents } : {},
			...outputMatrix ? { matrixWorld: [...outputMatrix] } : {}
		};
	} finally {
		for (const o of owned) o.delete();
	}
}
function spatialStockInFrame(recipe, outputMatrix, { actualSources = [], retainNative = false, physicalNativeComponents = false, onNativeComponentDiagnostic = null } = {}) {
	if (!Array.isArray(outputMatrix) || outputMatrix.length !== 16 || !outputMatrix.every(Number.isFinite) || [
		3,
		7,
		11
	].some((i) => outputMatrix[i] !== 0) || outputMatrix[15] !== 1) throw new Error("Invalid local-frame output matrix");
	const outputPose = new T.Matrix4().fromArray(outputMatrix), worldVolumeScale = Math.abs(outputPose.determinant());
	if (!(worldVolumeScale > 1e-12) || !Number.isFinite(worldVolumeScale)) throw new Error("Invalid local-frame output matrix determinant");
	const inverse = outputPose.clone().invert();
	const bindings = /* @__PURE__ */ new Map();
	for (const source of actualSources) {
		const row = source.original;
		if (!row || row.positionArrayType !== "Float32Array" || row.signature !== JSON.stringify({
			positions: row.positions,
			indices: row.indices,
			positionArrayType: row.positionArrayType,
			positionItemSize: row.positionItemSize,
			indexArrayType: row.indexArrayType,
			matrixWorld: row.matrixWorld
		})) throw new Error("Frame source payload identity changed");
		const g = new T.BufferGeometry();
		g.setAttribute("position", new T.Float32BufferAttribute(row.positions, 3));
		g.setIndex(row.indices);
		const mesh = new T.Mesh(g);
		mesh.matrixAutoUpdate = false;
		mesh.matrix.fromArray(row.matrixWorld);
		mesh.updateMatrixWorld(true);
		try {
			if (JSON.stringify(spatialRecipeFromMesh(mesh, { preserveAffine: source.recipe?.actualAffinePayload === true })) !== JSON.stringify(source.recipe)) throw new Error("Frame source recipe does not own its actual local payload");
		} finally {
			g.dispose();
		}
		const vertices = [], triangles = [], ids = /* @__PURE__ */ new Map();
		for (const j of row.indices) {
			const point = row.positions.slice(j * 3, j * 3 + 3), key = point.join(",");
			if (!ids.has(key)) {
				ids.set(key, vertices.length / 3);
				vertices.push(...point);
			}
			triangles.push(ids.get(key));
		}
		bindings.set(JSON.stringify(source.recipe), {
			polyhedron: {
				vertices,
				triangles
			},
			matrix: row.matrixWorld
		});
	}
	const visit = (node, parent = new T.Matrix4()) => {
		const binding = bindings.get(JSON.stringify(node));
		if (binding) {
			const matrix = retainNative && parent.equals(new T.Matrix4()) && binding.matrix.every((v, i) => v === outputMatrix[i]) ? new T.Matrix4() : inverse.clone().multiply(parent).multiply(new T.Matrix4().fromArray(binding.matrix));
			const w = matrix.elements[15];
			if (w !== 1 && w !== 0) matrix.elements = matrix.elements.map((v) => v / w);
			return {
				polyhedron: structuredClone(binding.polyhedron),
				matrix: matrix.toArray()
			};
		}
		const transform = parent.clone().multiply(node.matrix ? new T.Matrix4().fromArray(node.matrix) : new T.Matrix4()), frame = inverse.clone().multiply(transform);
		if (node.simplify !== void 0 || node.sweep) throw new Error("Unsupported frame-relative sweep or simplification");
		for (const op of [
			"union",
			"difference",
			"intersection"
		]) if (node[op]) return { [op]: node[op].map((child) => visit(child, transform)) };
		if (node.polyhedron) {
			const vertices = [];
			for (let i = 0; i < node.polyhedron.vertices.length; i += 3) vertices.push(...new T.Vector3(...node.polyhedron.vertices.slice(i, i + 3)).applyMatrix4(frame).toArray());
			const triangles = [...node.polyhedron.triangles];
			if (frame.determinant() < 0) for (let i = 0; i < triangles.length; i += 3) [triangles[i + 1], triangles[i + 2]] = [triangles[i + 2], triangles[i + 1]];
			return { polyhedron: {
				vertices,
				triangles
			} };
		}
		if (!node.box && !node.prism) throw new Error("Unsupported local-frame primitive");
		const w = frame.elements[15];
		if ([
			3,
			7,
			11
		].every((i) => frame.elements[i] === 0) && w !== 1 && Number.isFinite(w) && w !== 0) frame.elements = frame.elements.map((v) => v / w);
		return {
			...node,
			matrix: frame.toArray()
		};
	};
	const localRecipe = visit(recipe), stock = spatialStock(localRecipe, {
		uvMatrix: outputMatrix,
		retainNative,
		physicalNativeComponents,
		onNativeComponentDiagnostic
	}), localVolume = stock.volume;
	return {
		...stock,
		volume: localVolume * worldVolumeScale,
		localVolume,
		worldVolumeScale,
		matrixWorld: [...outputMatrix],
		recipe: structuredClone(recipe),
		localRecipe
	};
}
function spatialSplitSequenceInFrame(sourceRecipe, cutterRows, outputMatrix, { actualSources = [], onContactPlanePart = null, onRemovedPartition = null, preserveNativeInputs = false, normalizeExactF32Output = null } = {}) {
	if (!engine) throw new Error("Spatial machining is not initialized");
	if (normalizeExactF32Output !== null && typeof normalizeExactF32Output !== "function") throw new Error("Exact F32 output normalizer must be a function");
	const frame = new T.Matrix4().fromArray(outputMatrix), determinant = Math.abs(frame.determinant());
	if (outputMatrix.length !== 16 || !outputMatrix.every(Number.isFinite) || [
		3,
		7,
		11
	].some((i) => outputMatrix[i] !== 0) || outputMatrix[15] !== 1 || !(determinant > 1e-12) || !Array.isArray(cutterRows) || !cutterRows.length || cutterRows.some((row) => !row?.recipe)) throw new Error("Invalid split sequence input");
	let sourceBuilt, remaining, remainderGeometry, keepGeometry = false;
	const normalizeOutputGeometry = (geometry, role) => {
		if (!normalizeExactF32Output) return {
			geometry,
			receipt: null
		};
		const before = exactF32GeometryBoundaryAudit(geometry), attributes = before.attributeLayout, inputFingerprint = spatialPhysicalFingerprint({
			attributes: Object.fromEntries(Object.entries(geometry.attributes).map(([name, attribute]) => [name, Array.from(attribute.array)])),
			index: geometry.index ? Array.from(geometry.index.array) : null
		}), normalized = normalizeExactF32Output(geometry);
		if (!normalized || !normalized.geometry?.isBufferGeometry || !Array.isArray(normalized.removedTriangleOrdinals) || !Array.isArray(normalized.conformalEdgeSplits)) throw new Error("Exact F32 output normalizer returned no bound geometry receipt for " + role);
		const next = normalized.geometry, after = exactF32GeometryBoundaryAudit(next), inputAfter = spatialPhysicalFingerprint({
			attributes: Object.fromEntries(Object.entries(geometry.attributes).map(([name, attribute]) => [name, Array.from(attribute.array)])),
			index: geometry.index ? Array.from(geometry.index.array) : null
		}), removed = [...new Set(normalized.removedTriangleOrdinals)], expectedZero = before.zeroAreaTriangleOrdinals, splitCount = normalized.conformalEdgeSplits.reduce((sum, row) => sum + new Set(row.points.map((point) => point.map(Math.fround).join(","))).size, 0), retainedTriangleSplitCount = after.triangleCount - (before.triangleCount - removed.length), layoutsEqual = JSON.stringify(attributes.map((row) => row[0])) === JSON.stringify(after.attributeLayout.map((row) => row[0])) && attributes.every(([name, type, itemSize]) => {
			const output = after.attributeLayout.find((row) => row[0] === name);
			return !!output && output[1] === type && output[2] === itemSize;
		}), removedExactlyZero = removed.length === normalized.removedTriangleOrdinals.length && removed.length === expectedZero.length && removed.every((ordinal, index) => ordinal === expectedZero[index]), exactVolumePreserved = before.exactTriangleVolume.exact === after.exactTriangleVolume.exact, triangleRosterPreserved = Number.isInteger(retainedTriangleSplitCount) && retainedTriangleSplitCount >= 0 && retainedTriangleSplitCount <= 2 * splitCount;
		if (!(inputFingerprint === inputAfter && removedExactlyZero && after.zeroAreaTriangleCount === 0 && exactVolumePreserved && triangleRosterPreserved && layoutsEqual && after.coordinateClosedOrientedShell)) {
			if (next !== geometry) next.dispose();
			throw new Error("Exact F32 output normalization changed positive source faces, attributes, volume, or closed topology for " + role + ": " + JSON.stringify({
				removedZeroFaceOrdinals: removed,
				expectedZeroFaceOrdinals: expectedZero,
				splitCount,
				retainedTriangleSplitCount,
				actualTriangleCount: after.triangleCount,
				exactVolumeBefore: before.exactTriangleVolume.exact,
				exactVolumeAfter: after.exactTriangleVolume.exact,
				layoutsEqual,
				coordinateClosedOrientedShell: after.coordinateClosedOrientedShell
			}));
		}
		const receipt = {
			schema: "exact-f32-output-zero-face-normalization-v1",
			role,
			passed: true,
			originalTriangleCount: before.triangleCount,
			originalIndexCount: before.indexCount,
			outputTriangleCount: after.triangleCount,
			outputIndexCount: after.indexCount,
			removedZeroAreaTriangleOrdinals: removed,
			removedZeroAreaTriangleCount: removed.length,
			conformalEdgeSplitCount: splitCount,
			retainedTriangleSplitCount,
			exactTriangleVolumeM3: after.exactTriangleVolume.number,
			exactTriangleVolume: after.exactTriangleVolume.exact,
			attributeLayout: after.attributeLayout,
			exactPositiveFaceVolumeAndCoordinateBoundaryPreserved: true
		};
		next.userData = {
			...next.userData,
			spatialExactF32OutputNormalization: receipt
		};
		if (next.userData.spatialSplitExport) {
			const info = next.userData.spatialSplitExport;
			info.outputNormalization = receipt;
			info.triangleCount = after.triangleCount;
			info.vertexCount = after.vertexCount;
			info.degenerateTriangleCount = after.zeroAreaTriangleCount;
			info.boundaryEdgeCount = after.boundaryEdgeCount;
			info.nonmanifoldEdgeCount = after.nonmanifoldEdgeCount;
			info.edgeOrientationMismatchCount = after.orientationMismatchEdgeCount;
			info.uniqueCoordinateCount = after.vertexCount;
			info.outputIndexCount = after.indexCount;
		}
		if (next !== geometry) geometry.dispose();
		return {
			geometry: next,
			receipt,
			audit: after
		};
	};
	const geometryFromSolid = (solid) => {
		const data = solid.getMesh(), positions = [];
		let meshSignedVolumeM3 = 0;
		for (let i = 0; i < data.vertProperties.length; i += data.numProp) positions.push(...data.vertProperties.slice(i, i + 3));
		const point = (index) => [
			0,
			1,
			2
		].map((k) => data.vertProperties[index * data.numProp + k]);
		for (let i = 0; i < data.triVerts.length; i += 3) {
			const a = point(data.triVerts[i]), b = point(data.triVerts[i + 1]), c = point(data.triVerts[i + 2]);
			meshSignedVolumeM3 += (a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
		}
		const exactMeshVolume = exactF32TriangleVolume(data.vertProperties, data.triVerts, data.numProp);
		const geometry = new T.BufferGeometry();
		geometry.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
		geometry.setIndex(new T.Uint32BufferAttribute(data.triVerts.slice(), 1));
		geometry.computeVertexNormals();
		const p = geometry.attributes.position, n = geometry.attributes.normal, uv = [], uvPoint = new T.Vector3(), uvDirection = new T.Vector3();
		const normalMatrix = new T.Matrix3().getNormalMatrix(frame);
		for (let i = 0; i < p.count; i++) {
			const point = uvPoint.fromBufferAttribute(p, i).applyMatrix4(frame);
			const normal = uvDirection.fromBufferAttribute(n, i).applyNormalMatrix(normalMatrix);
			const a = Math.abs(normal.x), b = Math.abs(normal.y), c = Math.abs(normal.z);
			if (b >= a && b >= c) uv.push(point.x, point.z);
			else if (a >= c) uv.push(point.z, point.y);
			else uv.push(point.x, point.y);
		}
		geometry.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
		geometry.computeBoundingBox();
		geometry.computeBoundingSphere();
		const exported = geometry.attributes.position, index = geometry.index, edgeUse = /* @__PURE__ */ new Map(), topologicalEdgeUse = /* @__PURE__ */ new Map(), facetKeys = /* @__PURE__ */ new Set(), nativeCoordinates = /* @__PURE__ */ new Map();
		let encodedSignedVolumeM3 = 0, degenerateTriangleCount = 0, duplicateTriangleCount = 0;
		const mergeFromVert = new Uint32Array(data.mergeFromVert ?? []), mergeToVert = new Uint32Array(data.mergeToVert ?? []);
		if (mergeFromVert.length !== mergeToVert.length) throw new Error("Spatial split merge arrays have different lengths");
		let mergePairsExactPositionCount = 0, mergePairsDifferentPropertyCount = 0;
		for (let i = 0; i < mergeFromVert.length; i++) {
			const from = mergeFromVert[i], to = mergeToVert[i];
			if (from >= data.vertProperties.length / data.numProp || to >= data.vertProperties.length / data.numProp) throw new Error("Spatial split merge vertex is out of range");
			let samePosition = true, sameProperties = true;
			for (let k = 0; k < data.numProp; k++) {
				const a = data.vertProperties[from * data.numProp + k], b = data.vertProperties[to * data.numProp + k];
				if (k < 3 && a !== b) samePosition = false;
				if (a !== b) sameProperties = false;
			}
			if (!samePosition) throw new Error("Spatial split merge vertices do not have identical Float32 XYZ");
			mergePairsExactPositionCount++;
			if (!sameProperties) mergePairsDifferentPropertyCount++;
		}
		for (let i = 0; i < data.vertProperties.length; i += data.numProp) {
			const key = [
				0,
				1,
				2
			].map((k) => data.vertProperties[i + k]).join(","), ids = nativeCoordinates.get(key) ?? [];
			ids.push(i / data.numProp);
			nativeCoordinates.set(key, ids);
		}
		const coordinateKey = (i) => `${exported.getX(i)},${exported.getY(i)},${exported.getZ(i)}`;
		for (let i = 0; i < index.count; i += 3) {
			const ids = [
				index.getX(i),
				index.getX(i + 1),
				index.getX(i + 2)
			], a = new T.Vector3().fromBufferAttribute(exported, ids[0]), b = new T.Vector3().fromBufferAttribute(exported, ids[1]), c = new T.Vector3().fromBufferAttribute(exported, ids[2]);
			encodedSignedVolumeM3 += a.dot(b.clone().cross(c)) / 6;
			if (b.clone().sub(a).cross(c.clone().sub(a)).lengthSq() <= 1e-24) degenerateTriangleCount++;
			const keys = ids.map(coordinateKey), facetKey = [...keys].sort().join("|");
			if (facetKeys.has(facetKey)) duplicateTriangleCount++;
			else facetKeys.add(facetKey);
			for (let e = 0; e < 3; e++) {
				const from = keys[e], to = keys[(e + 1) % 3], forward = from < to, key = forward ? `${from}|${to}` : `${to}|${from}`, entry = edgeUse.get(key) ?? {
					count: 0,
					direction: 0,
					faces: [],
					edge: forward ? [from, to] : [to, from]
				};
				entry.count++;
				entry.direction += forward ? 1 : -1;
				entry.faces.push(Math.floor(i / 3));
				edgeUse.set(key, entry);
				const fromId = ids[e], toId = ids[(e + 1) % 3], idForward = fromId < toId, idKey = idForward ? `${fromId}|${toId}` : `${toId}|${fromId}`, idEntry = topologicalEdgeUse.get(idKey) ?? {
					count: 0,
					direction: 0
				};
				idEntry.count++;
				idEntry.direction += idForward ? 1 : -1;
				topologicalEdgeUse.set(idKey, idEntry);
			}
		}
		const exactEncodedVolume = exactF32TriangleVolume(exported.array, index.array, 3);
		const edgeRows = [...edgeUse.values()], topologicalEdgeRows = [...topologicalEdgeUse.values()];
		const topologySignature = JSON.stringify({
			positions: Array.from(exported.array),
			indices: Array.from(index.array),
			mergeFromVert: Array.from(mergeFromVert),
			mergeToVert: Array.from(mergeToVert)
		});
		spatialSplitNativeTopology.set(geometry, {
			signature: topologySignature,
			mergeFromVert,
			mergeToVert,
			vertexCount: exported.count,
			indexCount: index.count
		});
		const components = solid.decompose(), componentRoundtrips = [];
		try {
			for (const component of components) {
				const part = component.getMesh(), partMergeFrom = new Uint32Array(part.mergeFromVert ?? []), partMergeTo = new Uint32Array(part.mergeToVert ?? []), baseOptions = {
					numProp: part.numProp,
					vertProperties: new Float32Array(part.vertProperties),
					triVerts: new Uint32Array(part.triVerts)
				}, rebuilt = new engine.Manifold(new engine.Mesh(baseOptions)), rebuiltPreserved = new engine.Manifold(new engine.Mesh({
					...baseOptions,
					mergeFromVert: partMergeFrom,
					mergeToVert: partMergeTo
				})), directMeshObjectConstructor = new engine.Manifold(part);
				if (partMergeFrom.length !== partMergeTo.length) throw new Error("Decomposed merge arrays have different lengths");
				let componentMergePairsExactPositionCount = 0;
				for (let i = 0; i < partMergeFrom.length; i++) {
					const from = partMergeFrom[i], to = partMergeTo[i];
					if (from >= part.vertProperties.length / part.numProp || to >= part.vertProperties.length / part.numProp) throw new Error("Decomposed merge vertex is out of range");
					if ([
						0,
						1,
						2
					].some((k) => part.vertProperties[from * part.numProp + k] !== part.vertProperties[to * part.numProp + k])) throw new Error("Decomposed merge vertices do not have identical Float32 XYZ");
					componentMergePairsExactPositionCount++;
				}
				const indexedEdges = /* @__PURE__ */ new Map(), coordinateEdges = /* @__PURE__ */ new Map(), partMin = [
					Infinity,
					Infinity,
					Infinity
				], partMax = [
					-Infinity,
					-Infinity,
					-Infinity
				];
				for (let vertex = 0; vertex < part.vertProperties.length / part.numProp; vertex++) for (let axis = 0; axis < 3; axis++) {
					const value = part.vertProperties[vertex * part.numProp + axis];
					partMin[axis] = Math.min(partMin[axis], value);
					partMax[axis] = Math.max(partMax[axis], value);
				}
				for (let triangle = 0; triangle < part.triVerts.length; triangle += 3) for (let edge = 0; edge < 3; edge++) {
					const a = part.triVerts[triangle + edge], b = part.triVerts[triangle + (edge + 1) % 3], forward = a < b, key = forward ? `${a}|${b}` : `${b}|${a}`, row = indexedEdges.get(key) ?? {
						count: 0,
						direction: 0
					};
					row.count++;
					row.direction += forward ? 1 : -1;
					indexedEdges.set(key, row);
					const aPoint = [
						0,
						1,
						2
					].map((axis) => part.vertProperties[a * part.numProp + axis]).join(","), bPoint = [
						0,
						1,
						2
					].map((axis) => part.vertProperties[b * part.numProp + axis]).join(","), coordinateForward = aPoint < bPoint, coordinateKey = coordinateForward ? `${aPoint}|${bPoint}` : `${bPoint}|${aPoint}`, coordinateRow = coordinateEdges.get(coordinateKey) ?? {
						count: 0,
						direction: 0
					};
					coordinateRow.count++;
					coordinateRow.direction += coordinateForward ? 1 : -1;
					coordinateEdges.set(coordinateKey, coordinateRow);
				}
				let exactZeroAreaTriangleCount = 0, triangleSignedVolumeM3 = 0;
				for (let triangle = 0; triangle < part.triVerts.length; triangle += 3) {
					const points = [
						0,
						1,
						2
					].map((corner) => part.triVerts[triangle + corner]).map((vertex) => [
						0,
						1,
						2
					].map((axis) => part.vertProperties[vertex * part.numProp + axis])), u = points[1].map((value, axis) => value - points[0][axis]), v = points[2].map((value, axis) => value - points[0][axis]);
					if ([
						u[1] * v[2] - u[2] * v[1],
						u[2] * v[0] - u[0] * v[2],
						u[0] * v[1] - u[1] * v[0]
					].every((value) => value === 0)) exactZeroAreaTriangleCount++;
					triangleSignedVolumeM3 += (points[0][0] * (points[1][1] * points[2][2] - points[1][2] * points[2][1]) + points[0][1] * (points[1][2] * points[2][0] - points[1][0] * points[2][2]) + points[0][2] * (points[1][0] * points[2][1] - points[1][1] * points[2][0])) / 6;
				}
				const exactComponentTriangleVolume = exactF32TriangleVolume(part.vertProperties, part.triVerts, part.numProp), nativeComponentVolumeM3 = component.volume(), exactVolumeWithinBudget = exactRationalDifferenceWithin(exactComponentTriangleVolume, exactDoubleRational(nativeComponentVolumeM3));
				const edgeRows = [...indexedEdges.values()], coordinateEdgeRows = [...coordinateEdges.values()], rebuiltData = rebuilt.getMesh(), triangleCoordinates = (data) => {
					const rows = [];
					for (let offset = 0; offset < data.triVerts.length; offset += 3) rows.push([
						0,
						1,
						2
					].map((corner) => [
						0,
						1,
						2
					].map((axis) => data.vertProperties[data.triVerts[offset + corner] * data.numProp + axis]).join(",")).sort().join("|"));
					return rows;
				}, sourceTriangleKeys = triangleCoordinates(part), reimportTriangleKeys = triangleCoordinates(rebuiltData), sourceTriangleCounts = /* @__PURE__ */ new Map(), reimportTriangleCounts = /* @__PURE__ */ new Map();
				for (const key of sourceTriangleKeys) sourceTriangleCounts.set(key, (sourceTriangleCounts.get(key) ?? 0) + 1);
				for (const key of reimportTriangleKeys) reimportTriangleCounts.set(key, (reimportTriangleCounts.get(key) ?? 0) + 1);
				const triangleCoordinateDifferenceCount = [.../* @__PURE__ */ new Set([...sourceTriangleCounts.keys(), ...reimportTriangleCounts.keys()])].reduce((sum, key) => sum + Math.abs((sourceTriangleCounts.get(key) ?? 0) - (reimportTriangleCounts.get(key) ?? 0)), 0), sourceVertexKeys = new Set(Array.from({ length: part.vertProperties.length / part.numProp }, (_, vertex) => [
					0,
					1,
					2
				].map((axis) => part.vertProperties[vertex * part.numProp + axis]).join(","))), reimportVertexKeys = new Set(Array.from({ length: rebuiltData.vertProperties.length / rebuiltData.numProp }, (_, vertex) => [
					0,
					1,
					2
				].map((axis) => rebuiltData.vertProperties[vertex * rebuiltData.numProp + axis]).join(","))), vertexCoordinateDifferenceCount = [.../* @__PURE__ */ new Set([...sourceVertexKeys, ...reimportVertexKeys])].filter((key) => sourceVertexKeys.has(key) !== reimportVertexKeys.has(key)).length;
				const reimportComponentVolumeM3 = rebuiltPreserved.volume(), componentReimportErrorM3 = Math.abs(nativeComponentVolumeM3 - reimportComponentVolumeM3);
				let centeredReimport = null;
				if (componentReimportErrorM3 > 1e-9) {
					const origin = Array.from(part.vertProperties.slice(0, 3)), centeredVertices = new Float32Array(part.vertProperties.length);
					let restoredXyzExactly = true;
					for (let vertex = 0; vertex < part.vertProperties.length / part.numProp; vertex++) for (let property = 0; property < part.numProp; property++) {
						const value = part.vertProperties[vertex * part.numProp + property], centered = property < 3 ? Math.fround(value - origin[property]) : value;
						centeredVertices[vertex * part.numProp + property] = centered;
						if (property < 3 && Math.fround(centered + origin[property]) !== value) restoredXyzExactly = false;
					}
					let centeredSolid = null;
					try {
						centeredSolid = new engine.Manifold(new engine.Mesh({
							numProp: part.numProp,
							vertProperties: centeredVertices,
							triVerts: new Uint32Array(part.triVerts),
							mergeFromVert: new Uint32Array(partMergeFrom),
							mergeToVert: new Uint32Array(partMergeTo)
						}));
						centeredReimport = {
							originLocalM: origin,
							restoredXyzExactly,
							volumeM3: centeredSolid.volume(),
							status: centeredSolid.status(),
							volumeErrorM3: Math.abs(nativeComponentVolumeM3 - centeredSolid.volume())
						};
					} catch (error) {
						centeredReimport = {
							originLocalM: origin,
							restoredXyzExactly,
							issue: error.message
						};
					} finally {
						centeredSolid?.delete();
					}
				}
				try {
					componentRoundtrips.push({
						volumeM3: nativeComponentVolumeM3,
						triangleSignedVolumeM3: exactComponentTriangleVolume.number,
						triangleSignedVolumeExact: exactComponentTriangleVolume.exact,
						triangleVolumeErrorM3: Math.abs(nativeComponentVolumeM3 - exactComponentTriangleVolume.number),
						triangleVolumeWithin1e9: exactVolumeWithinBudget,
						nativeStatus: component.status(),
						reimportVolumeM3: rebuilt.volume(),
						reimportPreservedMeshVolumeM3: reimportComponentVolumeM3,
						preservedMeshErrorM3: componentReimportErrorM3,
						directMeshObjectConstructorVolumeM3: directMeshObjectConstructor.volume(),
						directMeshObjectConstructorErrorM3: Math.abs(nativeComponentVolumeM3 - directMeshObjectConstructor.volume()),
						centeredReimport,
						numProp: part.numProp,
						vertexCount: part.vertProperties.length / part.numProp,
						triangleCount: part.triVerts.length / 3,
						reimportVertexCount: rebuiltData.vertProperties.length / part.numProp,
						reimportTriangleCount: rebuiltData.triVerts.length / 3,
						vertexCoordinateDifferenceCount,
						triangleCoordinateDifferenceCount,
						boundsM: {
							min: partMin,
							max: partMax
						},
						mergeCount: partMergeFrom.length,
						mergePairsExactPositionCount: componentMergePairsExactPositionCount,
						indexedBoundaryEdgeCount: edgeRows.filter((edge) => edge.count === 1).length,
						indexedNonmanifoldEdgeCount: edgeRows.filter((edge) => edge.count !== 2).length,
						indexedEdgeOrientationMismatchCount: edgeRows.filter((edge) => edge.count === 2 && edge.direction !== 0).length,
						actualBoundaryEdgeCount: coordinateEdgeRows.filter((edge) => edge.count === 1).length,
						actualNonmanifoldEdgeCount: coordinateEdgeRows.filter((edge) => edge.count !== 2).length,
						actualEdgeOrientationMismatchCount: coordinateEdgeRows.filter((edge) => edge.count === 2 && edge.direction !== 0).length,
						exactZeroAreaTriangleCount,
						status: rebuilt.status(),
						preservedStatus: rebuiltPreserved.status(),
						directMeshObjectConstructorStatus: directMeshObjectConstructor.status()
					});
					const componentReceipt = componentRoundtrips.at(-1);
					if (normalizeExactF32Output && exactZeroAreaTriangleCount > 0) {
						const componentGeometry = new T.BufferGeometry(), componentPositions = new Float32Array(part.vertProperties.length / part.numProp * 3);
						for (let vertex = 0; vertex < part.vertProperties.length / part.numProp; vertex++) for (let axis = 0; axis < 3; axis++) componentPositions[vertex * 3 + axis] = part.vertProperties[vertex * part.numProp + axis];
						componentGeometry.setAttribute("position", new T.Float32BufferAttribute(componentPositions, 3));
						componentGeometry.setIndex(new T.Uint32BufferAttribute(new Uint32Array(part.triVerts), 1));
						componentGeometry.computeVertexNormals();
						const componentPosition = componentGeometry.attributes.position, componentNormal = componentGeometry.attributes.normal, componentUv = [], componentUvPoint = new T.Vector3(), componentUvDirection = new T.Vector3(), componentNormalMatrix = new T.Matrix3().getNormalMatrix(frame);
						for (let vertex = 0; vertex < componentPosition.count; vertex++) {
							const point = componentUvPoint.fromBufferAttribute(componentPosition, vertex).applyMatrix4(frame), normal = componentUvDirection.fromBufferAttribute(componentNormal, vertex).applyNormalMatrix(componentNormalMatrix), a = Math.abs(normal.x), b = Math.abs(normal.y), c = Math.abs(normal.z);
							if (b >= a && b >= c) componentUv.push(point.x, point.z);
							else if (a >= c) componentUv.push(point.z, point.y);
							else componentUv.push(point.x, point.y);
						}
						componentGeometry.setAttribute("uv", new T.Float32BufferAttribute(componentUv, 2));
						let cleaned = null, cleanSolid = null;
						try {
							cleaned = normalizeOutputGeometry(componentGeometry, "native-component");
							const cleanMesh = new T.Mesh(cleaned.geometry);
							cleanMesh.matrixAutoUpdate = false;
							cleanMesh.matrix.identity();
							cleanMesh.updateMatrixWorld(true);
							try {
								cleanSolid = actualSolid(cleanMesh);
							} catch (error) {
								componentReceipt.cleanedReimportIssue = error.message;
							}
							const cleanReimportVolumeM3 = cleanSolid?.volume() ?? null, cleanReimportStatus = cleanSolid?.status() ?? null, cleanVolumeWithinGate = exactRationalDifferenceWithin(cleaned.audit.exactTriangleVolume, exactDoubleRational(nativeComponentVolumeM3)), cleanReimportErrorM3 = cleanReimportVolumeM3 === null ? Infinity : Math.abs(nativeComponentVolumeM3 - cleanReimportVolumeM3);
							componentReceipt.rawExactZeroAreaTriangleCount = exactZeroAreaTriangleCount;
							componentReceipt.componentOutputNormalization = cleaned.receipt;
							componentReceipt.triangleSignedVolumeM3 = cleaned.audit.exactTriangleVolume.number;
							componentReceipt.triangleSignedVolumeExact = cleaned.audit.exactTriangleVolume.exact;
							componentReceipt.triangleVolumeErrorM3 = Math.abs(nativeComponentVolumeM3 - cleaned.audit.exactTriangleVolume.number);
							componentReceipt.triangleVolumeWithin1e9 = cleanVolumeWithinGate;
							componentReceipt.preservedMeshErrorM3 = cleanReimportErrorM3;
							componentReceipt.reimportPreservedMeshVolumeM3 = cleanReimportVolumeM3;
							componentReceipt.reimportVolumeM3 = cleanReimportVolumeM3;
							componentReceipt.preservedStatus = cleanReimportStatus;
							componentReceipt.actualBoundaryEdgeCount = cleaned.audit.boundaryEdgeCount;
							componentReceipt.actualNonmanifoldEdgeCount = cleaned.audit.nonmanifoldEdgeCount;
							componentReceipt.actualEdgeOrientationMismatchCount = cleaned.audit.orientationMismatchEdgeCount;
							componentReceipt.exactZeroAreaTriangleCount = cleaned.audit.zeroAreaTriangleCount;
							componentReceipt.numProp = 3;
							componentReceipt.vertexCount = cleaned.audit.vertexCount;
							componentReceipt.triangleCount = cleaned.audit.triangleCount;
							componentReceipt.reimportTriangleCount = cleaned.audit.triangleCount;
							componentReceipt.cleanedShellPassed = cleaned.audit.coordinateClosedOrientedShell && cleaned.audit.zeroAreaTriangleCount === 0 && componentReceipt.nativeStatus === "NoError" && cleanReimportStatus === "NoError" && cleanVolumeWithinGate && cleanReimportErrorM3 <= 1e-9;
							if (!componentReceipt.cleanedShellPassed) throw new Error("Normalized native component failed its actual topology, NoError, or unchanged 1e-9m³ volume gates");
						} finally {
							cleanSolid?.delete();
							cleaned?.geometry.dispose();
							if (!cleaned) componentGeometry.dispose();
						}
					}
				} finally {
					directMeshObjectConstructor.delete();
					rebuiltPreserved.delete();
					rebuilt.delete();
				}
			}
		} finally {
			components.forEach((component) => component.delete());
		}
		geometry.userData.spatialSplitExport = {
			numProp: data.numProp,
			vertexCount: data.vertProperties.length / data.numProp,
			triangleCount: data.triVerts.length / 3,
			signedVolumeM3: meshSignedVolumeM3,
			exactNativeSignedVolumeM3: exactMeshVolume.number,
			exactEncodedSignedVolumeM3: exactEncodedVolume.number,
			exactEncodedSignedVolume: exactEncodedVolume.exact,
			encodedSignedVolumeM3: exactEncodedVolume.number,
			nativeMergePairCount: mergeFromVert.length,
			nativeMergePairsExactPositionCount: mergePairsExactPositionCount,
			nativeMergePairsDifferentPropertyCount: mergePairsDifferentPropertyCount,
			degenerateTriangleCount,
			duplicateTriangleCount,
			boundaryEdgeCount: edgeRows.filter((edge) => edge.count === 1).length,
			nonmanifoldEdgeCount: edgeRows.filter((edge) => edge.count !== 2).length,
			edgeOrientationMismatchCount: edgeRows.filter((edge) => edge.count === 2 && edge.direction !== 0).length,
			uniqueCoordinateCount: new Set(Array.from({ length: exported.count }, (_, i) => coordinateKey(i))).size,
			indexedBoundaryEdgeCount: topologicalEdgeRows.filter((edge) => edge.count === 1).length,
			indexedNonmanifoldEdgeCount: topologicalEdgeRows.filter((edge) => edge.count !== 2).length,
			indexedEdgeOrientationMismatchCount: topologicalEdgeRows.filter((edge) => edge.count === 2 && edge.direction !== 0).length,
			connectedComponentCount: componentRoundtrips.length,
			componentRoundtrips,
			coincidentNativeVertexGroups: [...nativeCoordinates.entries()].filter(([, ids]) => ids.length > 1).map(([coordinate, ids]) => ({
				coordinate,
				ids
			})),
			nonmanifoldEdges: edgeRows.filter((edge) => edge.count !== 2 || edge.direction !== 0).map((edge) => ({
				count: edge.count,
				direction: edge.direction,
				edge: edge.edge,
				faces: edge.faces.map((face) => ({
					face,
					indices: [
						index.getX(face * 3),
						index.getX(face * 3 + 1),
						index.getX(face * 3 + 2)
					],
					points: [
						0,
						1,
						2
					].map((corner) => {
						const vertex = index.getX(face * 3 + corner);
						return [
							exported.getX(vertex),
							exported.getY(vertex),
							exported.getZ(vertex)
						];
					})
				}))
			})).slice(0, 8)
		};
		return normalizeOutputGeometry(geometry, "native-aggregate-output").geometry;
	};
	const measureEncoded = (geometry, { role = "retained-actual", nativeVolumeM3 = null } = {}) => {
		const info = geometry.userData?.spatialSplitExport, position = geometry.attributes.position, index = geometry.index;
		if (!info || !position || !(position.array instanceof Float32Array) || (index?.count ?? position.count) % 3) throw new Error("Spatial split output has no complete Float32 triangle boundary");
		const triangleIndices = index?.array ?? Uint32Array.from({ length: position.count }, (_, i) => i), exactTriangles = exactF32TriangleVolume(position.array, triangleIndices, 3), diagnosticMesh = new T.Mesh(geometry);
		let meshReimportVolumeM3 = null, meshReimportIssue = null, diagnosticSolid = null;
		try {
			diagnosticSolid = actualSolid(diagnosticMesh);
			meshReimportVolumeM3 = diagnosticSolid.volume();
		} catch (error) {
			meshReimportIssue = error.message;
		} finally {
			diagnosticSolid?.delete();
		}
		info.meshReimportVolumeM3 = meshReimportVolumeM3;
		info.meshReimportIssue = meshReimportIssue;
		if (role === "removed-span") {
			const components = info.componentRoundtrips ?? [], nonzero = components.filter((row) => row.triangleSignedVolumeExact !== "0/1"), zero = components.filter((row) => row.triangleSignedVolumeExact === "0/1"), positive = nonzero.filter((row) => row.volumeM3 > 0), negative = nonzero.filter((row) => row.volumeM3 < 0), native = exactDoubleRational(nativeVolumeM3);
			let componentSum = {
				numerator: 0n,
				denominator: 1n,
				number: 0,
				exact: "0/1"
			};
			for (const row of nonzero) {
				if (row.nativeStatus !== "NoError" || row.actualBoundaryEdgeCount !== 0 || row.actualNonmanifoldEdgeCount !== 0 || row.actualEdgeOrientationMismatchCount !== 0 || row.exactZeroAreaTriangleCount !== 0 || !row.triangleVolumeWithin1e9) throw new Error("Removed positive span component lacks a closed, positive exact Float32 triangle boundary");
				const [n, d] = row.triangleSignedVolumeExact.split("/").map(BigInt);
				componentSum = exactRationalAdd(componentSum, {
					numerator: n,
					denominator: d
				});
			}
			const zeroComponentsAreEmpty = zero.every((row) => row.volumeM3 === 0 && row.nativeStatus === "NoError" && row.triangleVolumeWithin1e9), componentSumMatches = componentSum.numerator * exactTriangles.denominator === exactTriangles.numerator * componentSum.denominator, triangleWithinNative = exactRationalDifferenceWithin(exactTriangles, native), componentRosterMatches = positive.length > 0 && zeroComponentsAreEmpty && components.length === info.connectedComponentCount;
			if (!componentRosterMatches || !componentSumMatches || !triangleWithinNative) throw new Error("Removed span exact triangle boundary does not bind the complete positive native intersection: " + JSON.stringify({
				componentRosterMatches,
				positiveBoundaryComponents: positive.length,
				negativeCavityBoundaryComponents: negative.length,
				nonzeroBoundaryComponents: nonzero.length,
				omittedExactZeroVolumeComponentCount: zero.length,
				componentRows: components.length,
				declaredComponents: info.connectedComponentCount,
				componentSumMatches,
				componentVolumeM3: componentSum.number,
				wholeTriangleVolumeM3: exactTriangles.number,
				nativeIntersectionVolumeM3: nativeVolumeM3,
				triangleWithinNative,
				componentRows: components.map((row) => ({
					volumeM3: row.volumeM3,
					triangleVolumeM3: row.triangleSignedVolumeM3,
					triangleVolumeWithin1e9: row.triangleVolumeWithin1e9,
					nativeStatus: row.nativeStatus,
					actualBoundaryEdgeCount: row.actualBoundaryEdgeCount,
					actualNonmanifoldEdgeCount: row.actualNonmanifoldEdgeCount,
					actualEdgeOrientationMismatchCount: row.actualEdgeOrientationMismatchCount,
					exactZeroAreaTriangleCount: row.exactZeroAreaTriangleCount
				}))
			}));
			info.removedSpanTriangleBoundary = {
				schema: "removed-positive-span-indexed-f32-boundary-v1",
				passed: true,
				positiveBoundaryComponentCount: positive.length,
				negativeCavityBoundaryComponentCount: negative.length,
				omittedExactZeroVolumeComponentCount: zero.length,
				triangleVolumeM3: exactTriangles.number,
				triangleVolumeExact: exactTriangles.exact,
				nativeIntersectionVolumeM3: nativeVolumeM3,
				triangleVolumeWithin1e9: true,
				sdkReimportVolumeM3: meshReimportVolumeM3,
				sdkReimportIssue: meshReimportIssue,
				sdkReimportDifferenceM3: meshReimportVolumeM3 === null ? null : Math.abs(meshReimportVolumeM3 - nativeVolumeM3)
			};
			return exactTriangles.number;
		}
		if (meshReimportVolumeM3 === null || !Number.isFinite(exactTriangles.number)) throw new Error(`Retained spatial split output cannot be reimported for subsequent actual queries${meshReimportIssue ? `: ${meshReimportIssue}` : ""}`);
		return meshReimportVolumeM3;
	};
	const testContactPlanePartitions = (solid, exportInfo) => {
		const contact = exportInfo.nonmanifoldEdges?.find((edge) => edge.count > 2);
		if (!contact) return [];
		const attempted = [], faceNormals = [];
		for (const face of contact.faces ?? []) {
			const [a, b, c] = face.points.map((point) => new T.Vector3(...point)), normal = b.clone().sub(a).cross(c.clone().sub(a));
			if (normal.lengthSq() <= 1e-24) continue;
			normal.normalize();
			if (([
				normal.x,
				normal.y,
				normal.z
			].find((value) => Math.abs(value) > 1e-9) ?? 1) < 0) normal.negate();
			if (!faceNormals.some((existing) => Math.abs(existing.normal.dot(normal)) >= 1 - 1e-8)) faceNormals.push({
				normal,
				face: face.face
			});
		}
		const candidates = faceNormals.map((row) => ({
			normal: row.normal,
			sourceFace: row.face,
			kind: "incident-face-normal"
		}));
		for (let i = 0; i < faceNormals.length; i++) for (let j = i + 1; j < faceNormals.length; j++) for (const sign of [1, -1]) {
			const normal = faceNormals[i].normal.clone().addScaledVector(faceNormals[j].normal, sign);
			if (normal.lengthSq() <= 1e-16) continue;
			normal.normalize();
			if (([
				normal.x,
				normal.y,
				normal.z
			].find((value) => Math.abs(value) > 1e-9) ?? 1) < 0) normal.negate();
			if (!candidates.some((row) => Math.abs(row.normal.dot(normal)) >= 1 - 1e-8)) candidates.push({
				normal,
				sourceFace: `${faceNormals[i].face}+${sign === 1 ? "" : "-"}${faceNormals[j].face}`,
				kind: "incident-face-angle-bisector"
			});
		}
		const edgeA = new T.Vector3(...contact.edge[0].split(",").map(Number)), edgeB = new T.Vector3(...contact.edge[1].split(",").map(Number)), edgePoint = edgeA.clone().add(edgeB).multiplyScalar(.5);
		for (let i = 0; i < faceNormals.length; i++) for (let j = i + 1; j < faceNormals.length; j++) {
			const normal = faceNormals[i].normal.clone().cross(faceNormals[j].normal);
			if (normal.lengthSq() <= 1e-16) continue;
			normal.normalize();
			if (([
				normal.x,
				normal.y,
				normal.z
			].find((value) => Math.abs(value) > 1e-9) ?? 1) < 0) normal.negate();
			if (!candidates.some((row) => Math.abs(row.normal.dot(normal)) >= 1 - 1e-8)) candidates.push({
				normal,
				sourceFace: `${faceNormals[i].face}x${faceNormals[j].face}`,
				kind: "incident-face-normal-cross"
			});
		}
		for (const candidate of candidates.slice(0, 8)) {
			const { normal } = candidate, originOffset = normal.dot(edgePoint);
			let sides;
			try {
				sides = solid.splitByPlane(normal.toArray(), originOffset);
				const sideRows = sides.map((part, side) => {
					const components = part.decompose();
					try {
						const rows = components.map((component) => {
							const volumeM3 = component.volume();
							if (volumeM3 <= 1e-12) return {
								volumeM3,
								omittedAsZero: true
							};
							let geometry;
							try {
								geometry = geometryFromSolid(component);
								const encodedVolumeM3 = measureEncoded(geometry), strictShell = typeof onContactPlanePart === "function" ? onContactPlanePart({
									geometry,
									outputMatrix: [...outputMatrix],
									volumeM3,
									side,
									sourceFace: candidate.sourceFace,
									planeKind: candidate.kind
								}) : null;
								return {
									volumeM3,
									encodedVolumeM3,
									errorM3: Math.abs(volumeM3 - encodedVolumeM3),
									triangleCount: geometry.userData.spatialSplitExport.triangleCount,
									coordinateWeldedNonmanifoldEdgeCount: geometry.userData.spatialSplitExport.nonmanifoldEdgeCount,
									...strictShell ? { strictShell } : {}
								};
							} finally {
								geometry?.dispose();
							}
						});
						return {
							side,
							volumeM3: part.volume(),
							components: rows,
							positiveComponentCount: rows.filter((row) => row.volumeM3 > 1e-12).length,
							encodedPositiveVolumeM3: rows.reduce((sum, row) => sum + (row.encodedVolumeM3 ?? 0), 0)
						};
					} finally {
						components.forEach((component) => component.delete());
					}
				});
				const volumeSum = sideRows.reduce((sum, row) => sum + row.volumeM3, 0);
				attempted.push({
					sourceFace: candidate.sourceFace,
					kind: candidate.kind,
					normal: normal.toArray(),
					originOffset,
					sideRows,
					volumeBalanceErrorM3: Math.abs(solid.volume() - volumeSum)
				});
			} catch (error) {
				attempted.push({
					sourceFace: candidate.sourceFace,
					kind: candidate.kind,
					normal: normal.toArray(),
					originOffset,
					issue: error.message
				});
			} finally {
				sides?.forEach((part) => part.delete());
			}
		}
		return attempted;
	};
	try {
		sourceBuilt = spatialStockInFrame(sourceRecipe, outputMatrix, {
			actualSources,
			retainNative: preserveNativeInputs
		});
		remaining = preserveNativeInputs ? sourceBuilt.native : actualSolid(new T.Mesh(sourceBuilt.geometry));
		const sourceInputLocalVolumeM3 = remaining.volume(), cutRows = [];
		let nativeRemovedLocalVolumeM3 = 0, encodedRemovedLocalVolumeM3 = 0, maxSplitBalanceErrorM3 = 0;
		let maxIndependentIntersectionErrorM3 = 0, maxRemovalEncodingErrorM3 = 0;
		let localRecipe = sourceBuilt.localRecipe;
		for (const row of cutterRows) {
			let cutterBuilt, cutterSolid, intersection, remainder, independentIntersection, intersectionGeometry;
			try {
				cutterBuilt = spatialStockInFrame(row.recipe, outputMatrix, {
					actualSources,
					retainNative: preserveNativeInputs
				});
				cutterSolid = preserveNativeInputs ? cutterBuilt.native : actualSolid(new T.Mesh(cutterBuilt.geometry));
				const before = remaining.volume();
				[intersection, remainder] = remaining.split(cutterSolid);
				if (intersection.status() !== "NoError" || remainder.status() !== "NoError") throw new Error(`Actual source split failed (${intersection.status()} / ${remainder.status()})`);
				independentIntersection = remaining.intersect(cutterSolid);
				if (independentIntersection.status() !== "NoError") throw new Error(`Independent split intersection failed (${independentIntersection.status()})`);
				const intersectionVolumeM3 = intersection.volume(), remainderVolumeM3 = remainder.volume();
				if (!(intersectionVolumeM3 > 1e-12)) throw new Error(`Retained cutter ${row.id ?? "unnamed"} did not remove positive source material (native=${intersectionVolumeM3}; independent=${independentIntersection.volume()})`);
				const splitBalanceErrorM3 = Math.abs(before - intersectionVolumeM3 - remainderVolumeM3);
				const independentIntersectionErrorM3 = Math.abs(independentIntersection.volume() - intersectionVolumeM3);
				intersectionGeometry = geometryFromSolid(intersection);
				let encodedIntersectionVolumeM3;
				try {
					encodedIntersectionVolumeM3 = measureEncoded(intersectionGeometry, {
						role: "removed-span",
						nativeVolumeM3: intersectionVolumeM3
					});
				} catch (error) {
					throw new Error(`Removed partition ${row.id ?? "unnamed"} failed its exact boundary binding: ${error.message}`);
				}
				if (typeof onRemovedPartition === "function") {
					const result = onRemovedPartition({
						geometry: intersectionGeometry,
						outputMatrix: [...outputMatrix],
						nativeIntersectionVolumeM3: intersectionVolumeM3,
						exactTriangleVolumeM3: intersectionGeometry.userData.spatialSplitExport.exactEncodedSignedVolumeM3,
						exactTriangleVolume: intersectionGeometry.userData.spatialSplitExport.exactEncodedSignedVolume,
						boundary: intersectionGeometry.userData.spatialSplitExport.removedSpanTriangleBoundary,
						cutterId: row.id ?? null
					});
					if (result && typeof result.then === "function") throw new Error("Removed partition audit callback must be synchronous");
				}
				const removalEncodingErrorM3 = Math.abs(encodedIntersectionVolumeM3 - intersectionVolumeM3);
				const removalComponentRows = intersectionGeometry.userData.spatialSplitExport.componentRoundtrips ?? [];
				const removalComponentMaxTriangleVolumeErrorM3 = removalComponentRows.reduce((maximum, component) => Math.max(maximum, Math.abs(component.triangleVolumeErrorM3)), 0), removalComponentMaxMeshReimportErrorM3 = removalComponentRows.reduce((maximum, component) => Math.max(maximum, Math.abs(component.errorM3), Math.abs(component.preservedMeshErrorM3)), 0);
				maxSplitBalanceErrorM3 = Math.max(maxSplitBalanceErrorM3, splitBalanceErrorM3);
				maxIndependentIntersectionErrorM3 = Math.max(maxIndependentIntersectionErrorM3, independentIntersectionErrorM3);
				maxRemovalEncodingErrorM3 = Math.max(maxRemovalEncodingErrorM3, removalEncodingErrorM3);
				nativeRemovedLocalVolumeM3 += intersectionVolumeM3;
				encodedRemovedLocalVolumeM3 += encodedIntersectionVolumeM3;
				cutRows.push({
					id: row.id ?? null,
					beforeLocalVolumeM3: before,
					intersectionLocalVolumeM3: intersectionVolumeM3,
					encodedIntersectionLocalVolumeM3: encodedIntersectionVolumeM3,
					remainderLocalVolumeM3: remainderVolumeM3,
					splitBalanceErrorM3,
					independentIntersectionErrorM3,
					removalEncodingErrorM3,
					removedSpanTriangleBoundary: intersectionGeometry.userData.spatialSplitExport.removedSpanTriangleBoundary,
					removalPositiveComponentCount: removalComponentRows.filter((component) => component.volumeM3 > 1e-12).length,
					removalNativeMergePairCount: intersectionGeometry.userData.spatialSplitExport.nativeMergePairCount,
					removalComponentMaxTriangleVolumeErrorM3,
					removalComponentMaxMeshReimportErrorM3,
					removalExportTopology: {
						degenerateTriangleCount: intersectionGeometry.userData.spatialSplitExport.degenerateTriangleCount,
						duplicateTriangleCount: intersectionGeometry.userData.spatialSplitExport.duplicateTriangleCount,
						boundaryEdgeCount: intersectionGeometry.userData.spatialSplitExport.boundaryEdgeCount,
						nonmanifoldEdgeCount: intersectionGeometry.userData.spatialSplitExport.nonmanifoldEdgeCount,
						edgeOrientationMismatchCount: intersectionGeometry.userData.spatialSplitExport.edgeOrientationMismatchCount,
						connectedComponentCount: intersectionGeometry.userData.spatialSplitExport.connectedComponentCount
					},
					removalComponentRows: removalComponentRows.filter((component) => Math.abs(component.triangleVolumeErrorM3) > 1e-9 || Math.abs(component.preservedMeshErrorM3) > 1e-9).map((component) => ({
						volumeM3: component.volumeM3,
						triangleSignedVolumeM3: component.triangleSignedVolumeM3,
						triangleVolumeErrorM3: component.triangleVolumeErrorM3,
						reimportVolumeM3: component.reimportVolumeM3,
						preservedMeshErrorM3: component.preservedMeshErrorM3,
						directMeshObjectConstructorErrorM3: component.directMeshObjectConstructorErrorM3,
						centeredReimport: component.centeredReimport,
						mergeCount: component.mergeCount,
						numProp: component.numProp,
						vertexCount: component.vertexCount,
						triangleCount: component.triangleCount,
						reimportVertexCount: component.reimportVertexCount,
						reimportTriangleCount: component.reimportTriangleCount,
						vertexCoordinateDifferenceCount: component.vertexCoordinateDifferenceCount,
						triangleCoordinateDifferenceCount: component.triangleCoordinateDifferenceCount,
						boundsM: component.boundsM,
						indexedBoundaryEdgeCount: component.indexedBoundaryEdgeCount,
						indexedNonmanifoldEdgeCount: component.indexedNonmanifoldEdgeCount,
						indexedEdgeOrientationMismatchCount: component.indexedEdgeOrientationMismatchCount,
						exactZeroAreaTriangleCount: component.exactZeroAreaTriangleCount,
						status: component.preservedStatus
					}))
				});
				localRecipe = { difference: [localRecipe, cutterBuilt.localRecipe] };
				remaining.delete();
				remaining = remainder;
				remainder = null;
			} finally {
				intersectionGeometry?.dispose();
				independentIntersection?.delete();
				intersection?.delete();
				remainder?.delete();
				cutterSolid?.delete();
				cutterBuilt?.geometry?.dispose();
			}
		}
		remainderGeometry = geometryFromSolid(remaining);
		remainderGeometry.userData.spatialSplitExport.contactPlanePartitions = testContactPlanePartitions(remaining, remainderGeometry.userData.spatialSplitExport);
		const remainderLocalVolumeM3 = remaining.volume(), encodedRemainderLocalVolumeM3 = measureEncoded(remainderGeometry);
		const encodedBalanceErrorM3 = Math.abs(sourceInputLocalVolumeM3 - encodedRemovedLocalVolumeM3 - encodedRemainderLocalVolumeM3);
		const splitBalanceErrorM3 = Math.abs(sourceInputLocalVolumeM3 - nativeRemovedLocalVolumeM3 - remainderLocalVolumeM3);
		const sourceRecipeLocalVolumeM3 = preserveNativeInputs ? sourceBuilt.localVolume : sourceBuilt.volume;
		const data = {
			sourceInputLocalVolumeM3,
			sourceRecipeLocalVolumeM3,
			preserveNativeInputs,
			nativeRemovedLocalVolumeM3,
			encodedRemovedLocalVolumeM3,
			remainderLocalVolumeM3,
			encodedRemainderLocalVolumeM3,
			splitBalanceErrorM3,
			encodedBalanceErrorM3,
			maxSplitBalanceErrorM3,
			maxIndependentIntersectionErrorM3,
			maxRemovalEncodingErrorM3,
			sourceRecipeErrorM3: Math.abs(sourceInputLocalVolumeM3 - sourceRecipeLocalVolumeM3),
			worldVolumeScale: determinant,
			cutRows,
			remainderLocalRecipe: localRecipe,
			remainderGeometry,
			remainderMeshExport: remainderGeometry.userData.spatialSplitExport
		};
		for (const [key, value] of Object.entries(data)) if (typeof value === "number" && (!Number.isFinite(value) || value < 0)) throw new Error(`Invalid split volume: ${key}`);
		keepGeometry = true;
		return {
			...data,
			sourceInputWorldVolumeM3: data.sourceInputLocalVolumeM3 * determinant,
			sourceRecipeWorldVolumeM3: data.sourceRecipeLocalVolumeM3 * determinant,
			nativeRemovedWorldVolumeM3: data.nativeRemovedLocalVolumeM3 * determinant,
			encodedRemovedWorldVolumeM3: data.encodedRemovedLocalVolumeM3 * determinant,
			remainderWorldVolumeM3: data.remainderLocalVolumeM3 * determinant,
			encodedRemainderWorldVolumeM3: data.encodedRemainderLocalVolumeM3 * determinant,
			splitBalanceErrorM3: data.splitBalanceErrorM3 * determinant,
			encodedBalanceErrorM3: data.encodedBalanceErrorM3 * determinant,
			maxSplitBalanceErrorM3: data.maxSplitBalanceErrorM3 * determinant,
			maxIndependentIntersectionErrorM3: data.maxIndependentIntersectionErrorM3 * determinant,
			maxRemovalEncodingErrorM3: data.maxRemovalEncodingErrorM3 * determinant,
			sourceRecipeErrorM3: data.sourceRecipeErrorM3 * determinant
		};
	} finally {
		sourceBuilt?.geometry?.dispose();
		remaining?.delete();
		if (!keepGeometry) remainderGeometry?.dispose();
	}
}
function spatialRecipeFromPlanar(recipe) {
	const prism = (p) => ({
		prism: {
			outline: p.outline.map(([x, z]) => [x, -z]),
			depth: p.top - p.bottom
		},
		matrix: new T.Matrix4().set(1, 0, 0, 0, 0, 0, 1, p.bottom, 0, -1, 0, 0, 0, 0, 0, 1).toArray()
	});
	const stock = { union: recipe.stocks.map(prism) };
	return recipe.cuts?.length ? { difference: [stock, { union: recipe.cuts.map(prism) }] } : stock;
}
function spatialBearingProbe(outline, bottom, top, { preservePose = false } = {}) {
	const recipe = spatialBearingProbeRecipe(outline, bottom, top);
	if (!preservePose) return spatialStock(recipe);
	const xs = outline.map((p) => p[0]), zs = outline.map((p) => p[1]), min = [
		Math.min(...xs),
		bottom,
		Math.min(...zs)
	], max = [
		Math.max(...xs),
		top,
		Math.max(...zs)
	], extent = max.map((v, i) => v - min[i]), center = min.map((v, i) => (v + max[i]) / 2);
	if (extent.some((v) => !Number.isFinite(v) || v <= 0)) throw new Error("Invalid posed bearing bounds");
	const vertices = recipe.polyhedron.vertices.map((v, i) => (v - center[i % 3]) / extent[i % 3]), pose = new T.Matrix4().compose(new T.Vector3(...center), new T.Quaternion(), new T.Vector3(...extent)).toArray();
	return {
		...spatialStock({
			polyhedron: {
				vertices,
				triangles: recipe.polyhedron.triangles
			},
			matrix: pose
		}, { outputMatrix: pose }),
		recipe
	};
}
function spatialBearingProbeRecipe(outline, bottom, top) {
	if (!Number.isFinite(bottom) || !Number.isFinite(top) || top <= bottom || outline.length < 3 || !outline.every((p) => p.length === 2 && p.every(Number.isFinite))) throw new Error("Invalid bearing probe");
	const area = outline.reduce((s, a, i) => {
		const b = outline[(i + 1) % outline.length];
		return s + a[0] * b[1] - a[1] * b[0];
	}, 0);
	if (Math.abs(area) < 1e-12) throw new Error("Empty bearing probe");
	const points = area > 0 ? outline : [...outline].reverse(), n = points.length, vertices = [], triangles = [];
	for (let i = 0; i < n; i++) {
		const a = points[i], b = points[(i + 1) % n], c = points[(i + 2) % n];
		if ((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]) < -1e-12) throw new Error("Bearing probe must be convex");
	}
	for (const y of [bottom, top]) for (const [x, z] of points) vertices.push(x, y, z);
	for (let i = 1; i < n - 1; i++) triangles.push(0, i, i + 1, n, n + i + 1, n + i);
	for (let i = 0; i < n; i++) {
		const j = (i + 1) % n;
		triangles.push(i, n + i, n + j, i, n + j, j);
	}
	return { polyhedron: {
		vertices,
		triangles
	} };
}
function verifiedSpatialStock(mesh) {
	let expected;
	try {
		expected = spatialStock(mesh.userData.spatialRecipe);
		const a = signature(mesh.geometry), b = signature(expected.geometry);
		if (!a || !b || a.length !== b.length || a.some((v, i) => v !== b[i])) return { issue: "spatial-mesh-recipe-mismatch" };
		const physical = actualSolid(mesh);
		try {
			if (physical.volume() <= 1e-12) return { issue: "spatial-stock-has-no-volume" };
		} finally {
			physical.delete();
		}
		return { volume: expected.volume };
	} catch (error) {
		return {
			issue: "spatial-stock-invalid",
			detail: error.message
		};
	} finally {
		expected?.geometry.dispose();
	}
}
function actualMeshData(mesh, origin = null) {
	mesh.updateWorldMatrix(true, false);
	const determinant = mesh.matrixWorld.determinant();
	if (!Number.isFinite(determinant) || determinant === 0) throw new Error("Singular spatial mesh transform");
	const p = mesh.geometry.attributes.position, ix = mesh.geometry.index, vertices = [], triangles = [], ids = /* @__PURE__ */ new Map();
	for (let i = 0; i < (ix?.count ?? p.count); i++) {
		const v = new T.Vector3().fromBufferAttribute(p, ix ? ix.getX(i) : i).applyMatrix4(mesh.matrixWorld);
		if (origin) v.sub(origin);
		const key = v.toArray().join(",");
		if (!v.toArray().every(Number.isFinite)) throw new Error("Nonfinite spatial mesh");
		if (!ids.has(key)) {
			ids.set(key, vertices.length / 3);
			vertices.push(...v.toArray());
		}
		triangles.push(ids.get(key));
	}
	if (determinant < 0) for (let i = 0; i < triangles.length; i += 3) [triangles[i + 1], triangles[i + 2]] = [triangles[i + 2], triangles[i + 1]];
	return {
		vertices,
		triangles
	};
}
function spatialRecipeFromMesh(mesh, { preserveAffine = false } = {}) {
	if (!preserveAffine) return { polyhedron: actualMeshData(mesh) };
	mesh.updateWorldMatrix(true, false);
	const pose = mesh.matrixWorld.toArray(), determinant = mesh.matrixWorld.determinant(), position = mesh.geometry?.attributes?.position, index = mesh.geometry?.index;
	if (!(position?.array instanceof Float32Array) || position.itemSize !== 3 || !pose.every(Number.isFinite) || [
		3,
		7,
		11
	].some((i) => pose[i] !== 0) || pose[15] !== 1 || !Number.isFinite(determinant) || !(determinant > 0)) throw new Error("Invalid affine actual-payload source");
	const vertices = [], triangles = [], ids = /* @__PURE__ */ new Map();
	for (let i = 0; i < (index?.count ?? position.count); i++) {
		const j = index ? index.getX(i) : i, point = [
			position.getX(j),
			position.getY(j),
			position.getZ(j)
		];
		if (!point.every(Number.isFinite)) throw new Error("Nonfinite affine actual-payload source");
		const key = point.join(",");
		if (!ids.has(key)) {
			ids.set(key, vertices.length / 3);
			vertices.push(...point);
		}
		triangles.push(ids.get(key));
	}
	return {
		polyhedron: {
			vertices,
			triangles
		},
		matrix: pose,
		actualAffinePayload: true
	};
}
function actualSolid(mesh, origin = null) {
	const position = mesh.geometry?.attributes?.position;
	const topology = spatialSplitNativeTopology.get(mesh.geometry);
	if (topology) {
		const index = mesh.geometry.index;
		if (!(position?.array instanceof Float32Array) || position.itemSize !== 3 || !index || topology.vertexCount !== position.count || topology.indexCount !== index.count || topology.signature !== JSON.stringify({
			positions: Array.from(position.array),
			indices: Array.from(index.array),
			mergeFromVert: Array.from(topology.mergeFromVert),
			mergeToVert: Array.from(topology.mergeToVert)
		})) throw new Error("Spatial split indexed topology changed after Manifold export");
		mesh.updateWorldMatrix(true, false);
		const pose = origin ? new T.Matrix4().makeTranslation(-origin.x, -origin.y, -origin.z).multiply(mesh.matrixWorld) : mesh.matrixWorld;
		let local = null, result = null;
		try {
			local = new engine.Manifold(new engine.Mesh({
				numProp: 3,
				vertProperties: new Float32Array(position.array),
				triVerts: new Uint32Array(index.array),
				mergeFromVert: new Uint32Array(topology.mergeFromVert),
				mergeToVert: new Uint32Array(topology.mergeToVert)
			}));
			if (local.status() !== "NoError") throw new Error("Indexed spatial split is not closed: " + local.status());
			result = local.transform(pose.toArray());
			if (result.status() !== "NoError") throw new Error("Indexed spatial split is not closed: " + result.status());
			const actual = result;
			result = null;
			return actual;
		} finally {
			result?.delete();
			local?.delete();
		}
	}
	if (!(position?.array instanceof Float32Array)) {
		const { vertices, triangles } = actualMeshData(mesh, origin), result = new engine.Manifold(new engine.Mesh({
			numProp: 3,
			vertProperties: new Float32Array(vertices),
			triVerts: new Uint32Array(triangles)
		}));
		if (result.status() !== "NoError") {
			const error = result.status();
			result.delete();
			throw new Error("Actual spatial mesh is not closed: " + error);
		}
		return result;
	}
	mesh.updateWorldMatrix(true, false);
	const determinant = mesh.matrixWorld.determinant();
	if (!Number.isFinite(determinant) || determinant === 0) throw new Error("Singular spatial mesh transform");
	const index = mesh.geometry.index, vertices = [], triangles = [], ids = /* @__PURE__ */ new Map();
	for (let i = 0; i < (index?.count ?? position.count); i++) {
		const j = index ? index.getX(i) : i, point = [
			position.getX(j),
			position.getY(j),
			position.getZ(j)
		];
		if (!point.every(Number.isFinite)) throw new Error("Nonfinite spatial mesh");
		const key = point.join(",");
		if (!ids.has(key)) {
			ids.set(key, vertices.length / 3);
			vertices.push(...point);
		}
		triangles.push(ids.get(key));
	}
	let local = null, result = null;
	try {
		local = new engine.Manifold(new engine.Mesh({
			numProp: 3,
			vertProperties: new Float32Array(vertices),
			triVerts: new Uint32Array(triangles)
		}));
		if (local.status() !== "NoError") throw new Error("Actual spatial mesh is not closed: " + local.status());
		const pose = origin ? new T.Matrix4().makeTranslation(-origin.x, -origin.y, -origin.z).multiply(mesh.matrixWorld) : mesh.matrixWorld;
		result = local.transform(pose.toArray());
		if (result.status() !== "NoError") throw new Error("Actual spatial mesh is not closed: " + result.status());
		const actual = result;
		result = null;
		return actual;
	} finally {
		result?.delete();
		local?.delete();
	}
}
function spatialMissingVolume(probe, body) {
	if (!engine) throw new Error("Spatial machining is not initialized");
	let A, B, C;
	try {
		A = actualSolid(probe);
		B = actualSolid(body);
		C = A.subtract(B);
		if (C.status() !== "NoError") throw new Error(C.status());
		const volume = C.volume();
		if (!Number.isFinite(volume) || volume < -1e-12) throw new Error("Invalid missing volume");
		return Math.max(0, volume);
	} finally {
		C?.delete();
		B?.delete();
		A?.delete();
	}
}
function spatialUncoveredVolume(probe, bodies) {
	if (!engine || !bodies.length) throw new Error("Missing spatial coverage bodies");
	let remaining = actualSolid(probe);
	try {
		for (const body of bodies) {
			let cover, next;
			try {
				cover = actualSolid(body);
				next = remaining.subtract(cover);
				if (next.status() !== "NoError") throw new Error(next.status());
				remaining.delete();
				remaining = next;
				next = null;
			} finally {
				next?.delete();
				cover?.delete();
			}
		}
		const volume = remaining.volume();
		if (!Number.isFinite(volume) || volume < -1e-12) throw new Error("Invalid uncovered volume: " + volume);
		return Math.max(0, volume);
	} finally {
		remaining.delete();
	}
}
function spatialOverlapVolume(a, b, { centered = false } = {}) {
	if (!engine) throw new Error("Spatial machining is not initialized");
	let A, B, C, origin = null;
	if (centered) origin = new T.Box3().setFromObject(a).union(new T.Box3().setFromObject(b)).getCenter(new T.Vector3());
	try {
		A = actualSolid(a, origin);
		B = actualSolid(b, origin);
		C = A.intersect(B);
		if (C.status() !== "NoError") throw new Error(C.status());
		return C.volume();
	} finally {
		C?.delete();
		B?.delete();
		A?.delete();
	}
}
function spatialContainsConvexProbe(body, probe, { diagnostics } = {}) {
	actualSolid(body).delete();
	actualSolid(probe).delete();
	const read = (m) => {
		const d = actualMeshData(m), v = [];
		for (let i = 0; i < d.vertices.length; i += 3) v.push(new T.Vector3(...d.vertices.slice(i, i + 3)));
		return {
			v,
			t: d.triangles
		};
	};
	const a = read(body), b = read(probe), planes = [], center = new T.Vector3();
	b.v.forEach((v) => center.add(v));
	center.multiplyScalar(1 / b.v.length);
	let area = 0;
	for (let i = 0; i < b.t.length; i += 3) {
		const tri = new T.Triangle(...b.t.slice(i, i + 3).map((k) => b.v[k])), n = tri.getNormal(new T.Vector3());
		area += tri.getArea();
		planes.push({
			n,
			d: n.dot(tri.a)
		});
	}
	const eps = Math.min(1e-10, 1e-9 / (Math.max(area, 1e-12) * 100));
	if (planes.some((p) => b.v.some((v) => p.n.dot(v) - p.d > eps))) throw new Error("Containment probe is not convex");
	let winding = 0;
	for (let i = 0; i < a.t.length; i += 3) {
		const vs = a.t.slice(i, i + 3).map((k) => a.v[k]);
		let clipped = vs;
		for (const plane of planes) {
			const next = [];
			for (let j = 0; j < clipped.length; j++) {
				const u = clipped[j], v = clipped[(j + 1) % clipped.length], d = plane.n.dot(u) - plane.d + eps, e = plane.n.dot(v) - plane.d + eps;
				if (d <= 0) next.push(u);
				if (d <= 0 !== e <= 0) next.push(u.clone().lerp(v, d / (d - e)));
			}
			clipped = next;
			if (!clipped.length) break;
		}
		if (clipped.length >= 3) {
			let cutArea = 0;
			for (let j = 1; j < clipped.length - 1; j++) cutArea += new T.Triangle(clipped[0], clipped[j], clipped[j + 1]).getArea();
			if (cutArea > eps * eps) {
				diagnostics?.push({
					triangle: vs.map((v) => v.toArray()),
					clipped: clipped.map((v) => v.toArray()),
					cutArea
				});
				return false;
			}
		}
		const [u, v, w] = vs.map((v) => v.clone().sub(center));
		winding += 2 * Math.atan2(u.dot(v.clone().cross(w)), u.length() * v.length() * w.length() + u.dot(v) * w.length() + v.dot(w) * u.length() + w.dot(u) * v.length());
	}
	return Math.abs(winding / (4 * Math.PI)) > .5;
}
function verifiedWoodStock(mesh) {
	return mesh.userData.spatialRecipe ? {
		...verifiedSpatialStock(mesh),
		spatial: true
	} : verifiedMachinedStock(mesh);
}
function woodOverlap(a, b, A = verifiedWoodStock(a), B = verifiedWoodStock(b)) {
	if (A.issue || B.issue) throw new Error("Unverified wood overlap input");
	return A.spatial || B.spatial ? spatialOverlapVolume(a, b) > 1e-9 : sweptStockCollisions(A, B, [0, 0]) > 0;
}
function sweptActualSolid(mesh, from, delta) {
	const original = actualSolid(mesh);
	try {
		return sweptManifold(original, from, delta);
	} finally {
		original.delete();
	}
}
function sweptActualSolidInFrame(mesh, from, delta, origin) {
	const original = actualSolid(mesh, origin);
	try {
		return sweptManifold(original, from, delta);
	} finally {
		original.delete();
	}
}
function hasOpenTriangleSurface(mesh) {
	const p = mesh.geometry?.attributes?.position, ix = mesh.geometry?.index, count = ix?.count ?? p?.count;
	if (!p || !Number.isInteger(count) || count < 3 || count % 3) return false;
	const edges = /* @__PURE__ */ new Map(), key = (index) => {
		return [
			p.getX(index),
			p.getY(index),
			p.getZ(index)
		].map((v) => String(Object.is(v, -0) ? 0 : v)).join(",");
	};
	for (let i = 0; i < count; i += 3) {
		const vertices = [
			0,
			1,
			2
		].map((k) => ix ? ix.getX(i + k) : i + k), points = vertices.map((index) => new T.Vector3(p.getX(index), p.getY(index), p.getZ(index)));
		if (points.some((point) => !point.toArray().every(Number.isFinite)) || new T.Triangle(...points).getArea() === 0) return false;
		const keys = vertices.map(key);
		if (new Set(keys).size !== 3) return false;
		for (let k = 0; k < 3; k++) {
			const a = keys[k], b = keys[(k + 1) % 3], edge = a < b ? `${a}|${b}` : `${b}|${a}`, next = (edges.get(edge) ?? 0) + 1;
			if (next > 2) return false;
			edges.set(edge, next);
		}
	}
	return [...edges.values()].some((count) => count === 1);
}
function triangleTriangleContact(a, b) {
	const pointsA = [
		a.a,
		a.b,
		a.c
	], pointsB = [
		b.a,
		b.b,
		b.c
	], normalA = a.getNormal(new T.Vector3()), normalB = b.getNormal(new T.Vector3()), lengthA = normalA.length(), lengthB = normalB.length();
	if (!(lengthA > 0 && lengthB > 0)) return false;
	const direction = normalA.clone().cross(normalB), parallelError = 64 * Number.EPSILON * lengthA * lengthB, coordinateScale = Math.max(1, ...pointsA.flatMap((point) => point.toArray().map(Math.abs)), ...pointsB.flatMap((point) => point.toArray().map(Math.abs))), distanceTolerance = 64 * Number.EPSILON * coordinateScale * Math.max(lengthA, lengthB);
	if (direction.length() <= parallelError) {
		if (Math.abs(normalA.dot(pointsB[0].clone().sub(pointsA[0]))) > distanceTolerance) return false;
		const axis = Math.abs(normalA.x) >= Math.abs(normalA.y) && Math.abs(normalA.x) >= Math.abs(normalA.z) ? 0 : Math.abs(normalA.y) >= Math.abs(normalA.z) ? 1 : 2, project = (point) => axis === 0 ? [point.y, point.z] : axis === 1 ? [point.x, point.z] : [point.x, point.y], projectedA = pointsA.map(project), projectedB = pointsB.map(project);
		for (const polygon of [projectedA, projectedB]) for (let i = 0; i < 3; i++) {
			const first = polygon[i], second = polygon[(i + 1) % 3], axis2 = [-(second[1] - first[1]), second[0] - first[0]], range = (vertices) => vertices.map((point) => point[0] * axis2[0] + point[1] * axis2[1]), aRange = range(projectedA), bRange = range(projectedB);
			if (Math.max(...aRange) < Math.min(...bRange) || Math.max(...bRange) < Math.min(...aRange)) return false;
		}
		return true;
	}
	const signed = (triangle, normal, origin) => triangle.map((point) => {
		const value = normal.dot(point.clone().sub(origin));
		return Math.abs(value) <= distanceTolerance ? 0 : value;
	}), intersectionRange = (triangle, normal, origin) => {
		const distances = signed(triangle, normal, origin);
		if (distances.every((value) => value > 0) || distances.every((value) => value < 0)) return null;
		const hits = [];
		for (let i = 0; i < 3; i++) {
			const first = triangle[i], second = triangle[(i + 1) % 3], d0 = distances[i], d1 = distances[(i + 1) % 3];
			if (d0 === 0) hits.push(first);
			if (d0 * d1 < 0) hits.push(first.clone().lerp(second, d0 / (d0 - d1)));
		}
		const unique = [];
		for (const point of hits) if (!unique.some((other) => point.distanceToSquared(other) <= distanceTolerance * distanceTolerance)) unique.push(point);
		if (!unique.length) return null;
		const directionUnit = direction.clone().normalize(), values = unique.map((point) => point.dot(directionUnit));
		return [Math.min(...values), Math.max(...values)];
	}, rangeA = intersectionRange(pointsA, normalB, pointsB[0]), rangeB = intersectionRange(pointsB, normalA, pointsA[0]);
	if (!rangeA || !rangeB) return false;
	return Math.max(rangeA[0], rangeB[0]) <= Math.min(rangeA[1], rangeB[1]) + distanceTolerance;
}
function surfaceAdjacentDouble(value, direction, view) {
	if (!Number.isFinite(value)) throw new Error("Open-surface interval arithmetic produced a nonfinite coordinate");
	if (value === 0) return direction < 0 ? -Number.MIN_VALUE : Number.MIN_VALUE;
	view.setFloat64(0, value, false);
	let bits = view.getBigUint64(0, false);
	bits += value > 0 === direction > 0 ? 1n : -1n;
	view.setBigUint64(0, bits, false);
	const next = view.getFloat64(0, false);
	if (!Number.isFinite(next)) throw new Error("Open-surface interval bound exceeds finite world coordinates");
	return next;
}
function surfaceAddIntervals(first, second, view) {
	const lower = first[0] + second[0], upper = first[1] + second[1];
	if (!Number.isFinite(lower) || !Number.isFinite(upper)) throw new Error("Open-surface interval addition exceeds finite world coordinates");
	return [surfaceAdjacentDouble(lower, -1, view), surfaceAdjacentDouble(upper, 1, view)];
}
function surfaceMultiplyExact(value, coefficient, view) {
	const product = value * coefficient;
	if (!Number.isFinite(product)) throw new Error("Open-surface interval product exceeds finite world coordinates");
	if (value === 0 || coefficient === 0) return [0, 0];
	return [surfaceAdjacentDouble(product, -1, view), surfaceAdjacentDouble(product, 1, view)];
}
function surfaceTriangleWorldBounds(mesh, ids, position) {
	const matrix = mesh.matrixWorld.elements, view = /* @__PURE__ */ new DataView(/* @__PURE__ */ new ArrayBuffer(8)), minimum = [
		Infinity,
		Infinity,
		Infinity
	], maximum = [
		-Infinity,
		-Infinity,
		-Infinity
	];
	for (const id of ids) {
		const local = [
			position.getX(id),
			position.getY(id),
			position.getZ(id)
		];
		for (let axis = 0; axis < 3; axis++) {
			let interval = [0, 0];
			for (let component = 0; component < 3; component++) interval = surfaceAddIntervals(interval, surfaceMultiplyExact(local[component], matrix[axis + component * 4], view), view);
			interval = surfaceAddIntervals(interval, [matrix[12 + axis], matrix[12 + axis]], view);
			minimum[axis] = Math.min(minimum[axis], interval[0]);
			maximum[axis] = Math.max(maximum[axis], interval[1]);
		}
	}
	if (![...minimum, ...maximum].every(Number.isFinite)) throw new Error("Open-surface triangle has no finite outward world bounds");
	return {
		min: minimum,
		max: maximum
	};
}
function surfaceSweepWorldBounds(sweptBounds, origin) {
	const view = /* @__PURE__ */ new DataView(/* @__PURE__ */ new ArrayBuffer(8)), offset = origin.toArray(), minimum = [], maximum = [];
	for (let axis = 0; axis < 3; axis++) {
		const low = sweptBounds.min.getComponent(axis) + offset[axis], high = sweptBounds.max.getComponent(axis) + offset[axis];
		minimum.push(surfaceAdjacentDouble(low, -1, view));
		maximum.push(surfaceAdjacentDouble(high, 1, view));
	}
	return {
		min: minimum,
		max: maximum
	};
}
function surfaceBoundsStrictlyDisjoint(first, second) {
	return [
		0,
		1,
		2
	].some((axis) => first.max[axis] < second.min[axis] || second.max[axis] < first.min[axis]);
}
const surfaceExactNormalize = (value) => {
	if (value.n === 0n) return {
		n: 0n,
		e: 0
	};
	let n = value.n, e = value.e;
	while ((n & 1n) === 0n) {
		n >>= 1n;
		e++;
	}
	return {
		n,
		e
	};
};
function surfaceExactDyadic(value) {
	if (!Number.isFinite(value)) throw new Error("Exact surface proof received a nonfinite Double");
	const view = /* @__PURE__ */ new DataView(/* @__PURE__ */ new ArrayBuffer(8));
	view.setFloat64(0, value, false);
	const bits = view.getBigUint64(0, false), negative = bits >> 63n !== 0n, exponent = Number(bits >> 52n & 2047n), fraction = bits & (1n << 52n) - 1n;
	return surfaceExactNormalize({
		n: (negative ? -1n : 1n) * (exponent === 0 ? fraction : 1n << 52n | fraction),
		e: exponent === 0 ? -1074 : exponent - 1023 - 52
	});
}
const surfaceExactAdd = (first, second) => {
	if (first.n === 0n) return second;
	if (second.n === 0n) return first;
	const exponent = Math.min(first.e, second.e);
	return surfaceExactNormalize({
		n: (first.n << BigInt(first.e - exponent)) + (second.n << BigInt(second.e - exponent)),
		e: exponent
	});
};
const surfaceExactNeg = (value) => ({
	n: -value.n,
	e: value.e
});
const surfaceExactSub = (first, second) => surfaceExactAdd(first, surfaceExactNeg(second));
const surfaceExactMul = (first, second) => surfaceExactNormalize({
	n: first.n * second.n,
	e: first.e + second.e
});
const surfaceExactCompare = (first, second) => {
	const numerator = surfaceExactSub(first, second).n;
	return numerator < 0n ? -1 : numerator > 0n ? 1 : 0;
};
const surfaceExactVectorAdd = (first, second) => first.map((value, index) => surfaceExactAdd(value, second[index]));
const surfaceExactVectorSub = (first, second) => first.map((value, index) => surfaceExactSub(value, second[index]));
const surfaceExactDot = (first, second) => surfaceExactAdd(surfaceExactAdd(surfaceExactMul(first[0], second[0]), surfaceExactMul(first[1], second[1])), surfaceExactMul(first[2], second[2]));
const surfaceExactCross = (first, second) => [
	surfaceExactSub(surfaceExactMul(first[1], second[2]), surfaceExactMul(first[2], second[1])),
	surfaceExactSub(surfaceExactMul(first[2], second[0]), surfaceExactMul(first[0], second[2])),
	surfaceExactSub(surfaceExactMul(first[0], second[1]), surfaceExactMul(first[1], second[0]))
];
const surfaceExactVectorZero = (vector) => vector.every((value) => value.n === 0n);
function surfaceExactWorldPoint(mesh, vertexIndex, translation = [
	{
		n: 0n,
		e: 0
	},
	{
		n: 0n,
		e: 0
	},
	{
		n: 0n,
		e: 0
	}
]) {
	const position = mesh.geometry.attributes.position, local = [
		surfaceExactDyadic(position.getX(vertexIndex)),
		surfaceExactDyadic(position.getY(vertexIndex)),
		surfaceExactDyadic(position.getZ(vertexIndex))
	], matrix = mesh.matrixWorld.elements;
	return [
		0,
		1,
		2
	].map((axis) => surfaceExactAdd(surfaceExactAdd(surfaceExactAdd(surfaceExactMul(local[0], surfaceExactDyadic(matrix[axis])), surfaceExactMul(local[1], surfaceExactDyadic(matrix[axis + 4]))), surfaceExactMul(local[2], surfaceExactDyadic(matrix[axis + 8]))), surfaceExactAdd(surfaceExactDyadic(matrix[axis + 12]), translation[axis])));
}
function surfaceExactTriangleRows(mesh) {
	const position = mesh.geometry?.attributes?.position, index = mesh.geometry?.index, count = index?.count ?? position?.count;
	if (!position || !(position.array instanceof Float32Array) || position.itemSize !== 3 || position.normalized || position.isInterleavedBufferAttribute || !Number.isInteger(count) || count < 3 || count % 3) throw new Error("Exact collapsed-face fallback requires complete actual Float32 triangles");
	const rows = [];
	for (let ordinal = 0; ordinal < count / 3; ordinal++) {
		const ids = [
			0,
			1,
			2
		].map((corner) => index ? index.getX(ordinal * 3 + corner) : ordinal * 3 + corner);
		if (ids.some((id) => !Number.isInteger(id) || id < 0 || id >= position.count) || new Set(ids).size !== 3) throw new Error("Exact collapsed-face fallback has invalid source triangle indices");
		rows.push(ids);
	}
	return rows;
}
function surfaceExactClosedBodyReceipt(mesh, triangleRows) {
	const position = mesh.geometry.attributes.position, vertices = [], vertexIds = /* @__PURE__ */ new Map(), triVerts = [];
	for (const row of triangleRows) for (const id of row) {
		const xyz = [
			position.getX(id),
			position.getY(id),
			position.getZ(id)
		];
		if (!xyz.every(Number.isFinite)) throw new Error("Exact collapsed-face fallback body has nonfinite Float32 vertices");
		const key = xyz.map((value) => value === 0 ? "0" : String(value)).join(",");
		let mapped = vertexIds.get(key);
		if (mapped === void 0) {
			mapped = vertices.length / 3;
			vertexIds.set(key, mapped);
			vertices.push(...xyz);
		}
		triVerts.push(mapped);
	}
	const data = {
		vertProperties: new Float32Array(vertices),
		triVerts: new Uint32Array(triVerts),
		numProp: 3
	}, receipt = nativePhysicalComponentRoster(data);
	if (receipt.completeTrianglePartition !== true || receipt.componentVolumeSumExact !== true || receipt.allComponentsStrictPositive !== true || receipt.components.length !== 1) throw new Error("Exact collapsed-face fallback body is not one complete closed positive source shell");
	return {
		data,
		receipt
	};
}
function surfaceExactMeshBinding(mesh) {
	return spatialPhysicalFingerprint({
		name: mesh.name ?? null,
		uuid: mesh.uuid,
		geometry: spatialPhysicalGeometryPayload(mesh),
		material: (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).map((row) => row?.uuid ?? null),
		userData: mesh.userData ?? null
	});
}
function surfaceExactSweepSeparatesFace(moving, surface, triangleIds, ordinal, pathFrom, pathDelta) {
	const movingRows = surfaceExactTriangleRows(moving), surfaceBefore = surfaceExactMeshBinding(surface), movingBefore = surfaceExactMeshBinding(moving), pathBefore = spatialPhysicalFingerprint({
		pathFrom: [...pathFrom],
		pathDelta: [...pathDelta],
		surfaceTriangleOrdinal: ordinal,
		localTriangleIds: [...triangleIds]
	});
	let failure = "unclassified exact source sweep";
	try {
		moving.geometry.attributes.position;
		const matrix = moving.matrixWorld.elements;
		if (!matrix.every(Number.isFinite) || [
			3,
			7,
			11
		].some((index) => matrix[index] !== 0) || matrix[15] !== 1 || moving.matrixWorld.determinant() === 0) throw new Error("Moving exact source boundary needs a nonsingular affine Double pose");
		const body = surfaceExactClosedBodyReceipt(moving, movingRows), from = pathFrom.map(surfaceExactDyadic), delta = pathDelta.map(surfaceExactDyadic), face = triangleIds.map((id) => surfaceExactWorldPoint(surface, id)), movingWorld = movingRows.map((ids) => ids.map((id) => surfaceExactWorldPoint(moving, id, from))), faceEdges = [
			surfaceExactVectorSub(face[1], face[0]),
			surfaceExactVectorSub(face[2], face[1]),
			surfaceExactVectorSub(face[0], face[2])
		], faceNormal = surfaceExactCross(faceEdges[0], faceEdges[1]);
		let testedBoundaryTriangleCount = 0;
		for (let boundaryOrdinal = 0; boundaryOrdinal < movingRows.length; boundaryOrdinal++) {
			const start = movingWorld[boundaryOrdinal], end = start.map((point) => surfaceExactVectorAdd(point, delta)), prism = [...start, ...end], edges = [
				surfaceExactVectorSub(start[1], start[0]),
				surfaceExactVectorSub(start[2], start[1]),
				surfaceExactVectorSub(start[0], start[2])
			], axes = [surfaceExactCross(edges[0], edges[1]), faceNormal];
			for (const edge of edges) axes.push(surfaceExactCross(edge, delta));
			for (const edge of [...edges, delta]) for (const faceEdge of faceEdges) axes.push(surfaceExactCross(edge, faceEdge));
			if (!axes.some((axis) => {
				if (surfaceExactVectorZero(axis)) return false;
				const a = prism.map((point) => surfaceExactDot(point, axis)), b = face.map((point) => surfaceExactDot(point, axis));
				let minA = a[0], maxA = a[0], minB = b[0], maxB = b[0];
				for (const value of a.slice(1)) {
					if (surfaceExactCompare(value, minA) < 0) minA = value;
					if (surfaceExactCompare(value, maxA) > 0) maxA = value;
				}
				for (const value of b.slice(1)) {
					if (surfaceExactCompare(value, minB) < 0) minB = value;
					if (surfaceExactCompare(value, maxB) > 0) maxB = value;
				}
				return surfaceExactCompare(maxA, minB) < 0 || surfaceExactCompare(maxB, minA) < 0;
			})) {
				failure = `exact actual boundary prism ${boundaryOrdinal} is not strictly separated from source face ${ordinal}`;
				throw new Error(failure);
			}
			testedBoundaryTriangleCount++;
		}
		const point = face[0], directions = [
			[
				1,
				2,
				3
			],
			[
				1,
				3,
				7
			],
			[
				2,
				5,
				11
			],
			[
				3,
				7,
				13
			],
			[
				5,
				11,
				17
			],
			[
				7,
				13,
				19
			]
		].map((row) => row.map(surfaceExactDyadic));
		let parity = null;
		for (const direction of directions) {
			let hits = 0, ambiguous = false;
			for (const row of movingRows) {
				const [a, b, c] = row.map((id) => surfaceExactWorldPoint(moving, id, from)), edge1 = surfaceExactVectorSub(b, a), edge2 = surfaceExactVectorSub(c, a), h = surfaceExactCross(direction, edge2);
				let determinant = surfaceExactDot(edge1, h);
				const s = surfaceExactVectorSub(point, a);
				if (determinant.n === 0n) {
					if (surfaceExactDot(s, surfaceExactCross(edge1, edge2)).n === 0n) ambiguous = true;
					continue;
				}
				let u = surfaceExactDot(s, h), q = surfaceExactCross(s, edge1), v = surfaceExactDot(direction, q), t = surfaceExactDot(edge2, q);
				if (determinant.n < 0n) {
					determinant = surfaceExactNeg(determinant);
					u = surfaceExactNeg(u);
					v = surfaceExactNeg(v);
					t = surfaceExactNeg(t);
				}
				if (surfaceExactCompare(u, {
					n: 0n,
					e: 0
				}) < 0 || surfaceExactCompare(v, {
					n: 0n,
					e: 0
				}) < 0 || surfaceExactCompare(surfaceExactAdd(u, v), determinant) > 0 || surfaceExactCompare(t, {
					n: 0n,
					e: 0
				}) < 0) continue;
				if (surfaceExactCompare(t, {
					n: 0n,
					e: 0
				}) === 0 || u.n === 0n || v.n === 0n || surfaceExactCompare(surfaceExactAdd(u, v), determinant) === 0) {
					ambiguous = true;
					continue;
				}
				hits++;
			}
			if (!ambiguous) {
				parity = {
					rayDirection: direction.map((row) => `${row.n}*2^${row.e}`),
					exactPositiveFaceIntersections: hits,
					pointInsideMovingShell: hits % 2 === 1
				};
				break;
			}
		}
		if (!parity) throw new Error("No deterministic exact rational ray avoided source-face/edge ambiguity");
		if (parity.pointInsideMovingShell) throw new Error("Original source-face point is inside the moving closed body at the stored path start");
		failure = null;
		return {
			passed: true,
			method: "exact dyadic SAT separation of every actual moving boundary triangle prism plus exact source-ray parity outside the complete closed moving shell",
			movingBoundaryTriangleCount: movingRows.length,
			testedBoundaryTriangleCount,
			closedBodyTopologySignature: body.receipt.signature,
			movingFingerprint: movingBefore,
			surfaceFingerprint: surfaceBefore,
			pathSegmentFingerprint: pathBefore,
			rayDirection: parity.rayDirection,
			rayHitCount: parity.exactPositiveFaceIntersections,
			pointOutsideAtStoredPathStart: true
		};
	} catch (error) {
		failure = String(error?.message ?? error).slice(0, 300);
		return {
			passed: false,
			issue: failure
		};
	} finally {
		const movingAfter = surfaceExactMeshBinding(moving), surfaceAfter = surfaceExactMeshBinding(surface), pathAfter = spatialPhysicalFingerprint({
			pathFrom: [...pathFrom],
			pathDelta: [...pathDelta],
			surfaceTriangleOrdinal: ordinal,
			localTriangleIds: [...triangleIds]
		});
		if (movingBefore !== movingAfter || surfaceBefore !== surfaceAfter || pathBefore !== pathAfter) throw new Error("Exact collapsed-face sweep binding changed during proof");
	}
}
function surfaceTriangles(mesh, origin, exactZeroAreaTriangleOrdinals = [], { sweepWorldBounds = null, obstacleId = mesh.name || mesh.uuid, exactSweepBinding = null } = {}) {
	mesh.updateWorldMatrix(true, false, true);
	const p = mesh.geometry?.attributes?.position, ix = mesh.geometry?.index, count = ix?.count ?? p?.count;
	if (!p || !(p.array instanceof Float32Array) || p.itemSize !== 3 || p.normalized || p.isInterleavedBufferAttribute || !Number.isInteger(count) || count < 3 || count % 3) throw new Error("Open pane has no complete actual Float32 triangle surface");
	const bitsView = /* @__PURE__ */ new DataView(/* @__PURE__ */ new ArrayBuffer(4)), float32Grid = (value) => {
		if (!Number.isFinite(value)) throw new Error("Open surface contains a nonfinite local Float32 coordinate");
		bitsView.setFloat32(0, value, false);
		const bits = bitsView.getUint32(0, false), exponent = bits >>> 23 & 255, fraction = bits & 8388607;
		if (exponent === 255) throw new Error("Open surface contains a nonfinite local Float32 coordinate");
		const magnitude = exponent === 0 ? BigInt(fraction) : BigInt(8388608 | fraction) << BigInt(exponent - 1);
		return bits >>> 31 ? -magnitude : magnitude;
	}, exactLocalZeroArea = (ids) => {
		const points = ids.map((id) => [
			p.getX(id),
			p.getY(id),
			p.getZ(id)
		].map(float32Grid)), u = points[1].map((value, axis) => value - points[0][axis]), v = points[2].map((value, axis) => value - points[0][axis]);
		return u[1] * v[2] - u[2] * v[1] === 0n && u[2] * v[0] - u[0] * v[2] === 0n && u[0] * v[1] - u[1] * v[0] === 0n;
	};
	const matrix = mesh.matrixWorld.elements;
	if (!matrix.every(Number.isFinite) || [
		3,
		7,
		11
	].some((index) => matrix[index] !== 0) || matrix[15] !== 1) throw new Error("Open surface requires a finite affine Double world pose");
	const relativePose = mesh.matrixWorld.clone(), relative = relativePose.elements;
	relative[12] -= origin.x;
	relative[13] -= origin.y;
	relative[14] -= origin.z;
	const rows = [], worldCollapsedDisjointRows = [], worldCollapsedExactSweepRows = [];
	for (let i = 0; i < count; i += 3) {
		const ordinal = i / 3, ids = [
			0,
			1,
			2
		].map((k) => ix ? ix.getX(i + k) : i + k);
		if (ids.some((id) => !Number.isInteger(id) || id < 0 || id >= p.count)) throw new Error(`Open surface has an invalid actual triangle index at ${ordinal}`);
		const localPoints = ids.map((id) => new T.Vector3().fromBufferAttribute(p, id));
		if (!localPoints.every((point) => point.toArray().every(Number.isFinite))) throw new Error(`Open surface contains a nonfinite actual triangle at ${ordinal}`);
		if (exactLocalZeroArea(ids)) {
			exactZeroAreaTriangleOrdinals.push(ordinal);
			continue;
		}
		const absolutePoints = localPoints.map((point) => point.clone().applyMatrix4(mesh.matrixWorld)), framePoints = localPoints.map((point) => point.clone().applyMatrix4(relativePose)), absoluteTriangle = new T.Triangle(...absolutePoints), triangle = new T.Triangle(...framePoints), absoluteArea = absoluteTriangle.getArea(), frameArea = triangle.getArea();
		if (!absolutePoints.every((point) => point.toArray().every(Number.isFinite)) || !framePoints.every((point) => point.toArray().every(Number.isFinite)) || !Number.isFinite(absoluteArea) || !Number.isFinite(frameArea)) throw new Error(`Open surface has a nonfinite transformed actual triangle at ${ordinal}`);
		let exactSweepProof = null;
		if (frameArea === 0) {
			const triangleBounds = surfaceTriangleWorldBounds(mesh, ids, p);
			if (sweepWorldBounds && surfaceBoundsStrictlyDisjoint(triangleBounds, sweepWorldBounds)) {
				worldCollapsedDisjointRows.push({
					obstacle: obstacleId,
					meshName: mesh.name || null,
					meshUuid: mesh.uuid,
					triangleOrdinal: ordinal,
					localFloat32Vertices: ids.map((id) => [
						p.getX(id),
						p.getY(id),
						p.getZ(id)
					]),
					worldMatrix: mesh.matrixWorld.toArray(),
					triangleWorldBoundsM: triangleBounds,
					sweepWorldBoundsM: sweepWorldBounds,
					worldTransformCollapsed: absoluteArea === 0,
					rebasedTransformCollapsed: frameArea === 0,
					proof: "Outward IEEE-754 intervals for the complete actual F32 triangle under its original Double world pose are strictly separated from outward bounds of the actual native Float32 sweep mesh."
				});
				continue;
			}
			if (!exactSweepProof && exactSweepBinding?.moving && exactSweepBinding.pathFrom && exactSweepBinding.pathDelta) {
				exactSweepProof = surfaceExactSweepSeparatesFace(exactSweepBinding.moving, mesh, ids, ordinal, exactSweepBinding.pathFrom, exactSweepBinding.pathDelta);
				if (exactSweepProof.passed) {
					worldCollapsedExactSweepRows.push({
						obstacle: obstacleId,
						meshName: mesh.name || null,
						meshUuid: mesh.uuid,
						triangleOrdinal: ordinal,
						localFloat32Vertices: ids.map((id) => [
							p.getX(id),
							p.getY(id),
							p.getZ(id)
						]),
						worldMatrix: mesh.matrixWorld.toArray(),
						triangleWorldBoundsM: triangleBounds,
						sweepWorldBoundsM: sweepWorldBounds,
						worldTransformCollapsed: absoluteArea === 0,
						rebasedTransformCollapsed: true,
						...exactSweepProof
					});
					continue;
				}
			}
			throw new Error(`Open surface ${obstacleId} has unresolved positive actual triangle ${ordinal} (meshName=${mesh.name || mesh.uuid}) collapsed by its world/origin Double transform; triangleWorldBoundsM=${JSON.stringify(triangleBounds)}; actualSweepWorldBoundsM=${JSON.stringify(sweepWorldBounds)}; exactSourceSweepProof=${JSON.stringify(exactSweepProof)}`);
		}
		rows.push({
			index: ordinal,
			triangle,
			box: new T.Box3().setFromPoints(framePoints)
		});
	}
	return {
		rows,
		worldCollapsedDisjointRows,
		worldCollapsedExactSweepRows
	};
}
function surfaceSweepContacts(swept, surface, origin, obstacleId, segmentIndex, exactSweepBinding = null) {
	const data = swept.getMesh(), positions = [];
	for (let i = 0; i < data.vertProperties.length; i += data.numProp) positions.push(...data.vertProperties.slice(i, i + 3));
	const geometry = new T.BufferGeometry();
	try {
		geometry.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
		geometry.setIndex(new T.Uint32BufferAttribute(data.triVerts.slice(), 1));
		geometry.computeBoundingBox();
		const sweptMesh = new T.Mesh(geometry);
		sweptMesh.updateMatrixWorld(true);
		const sweptBox = geometry.boundingBox.clone(), sweepWorldBounds = surfaceSweepWorldBounds(sweptBox, origin), exactZeroAreaTriangleOrdinals = [], surfaceData = surfaceTriangles(surface, origin, exactZeroAreaTriangleOrdinals, {
			sweepWorldBounds,
			obstacleId,
			exactSweepBinding
		}), paneTriangles = surfaceData.rows, sweptTriangles = [];
		for (let i = 0; i < data.triVerts.length; i += 3) {
			const points = [
				0,
				1,
				2
			].map((k) => new T.Vector3(...data.vertProperties.slice(data.triVerts[i + k] * data.numProp, data.triVerts[i + k] * data.numProp + 3))), triangle = new T.Triangle(...points);
			if (triangle.getArea() === 0) continue;
			sweptTriangles.push({
				triangle,
				box: new T.Box3().setFromPoints(points)
			});
		}
		const hits = [];
		for (const row of paneTriangles) {
			if (!row.box.intersectsBox(sweptBox)) continue;
			let boundaryHit = false;
			for (const boundary of sweptTriangles) {
				if (!row.box.intersectsBox(boundary.box)) continue;
				if (triangleTriangleContact(row.triangle, boundary.triangle)) {
					boundaryHit = true;
					break;
				}
			}
			const sample = row.triangle.getMidpoint(new T.Vector3());
			if (boundaryHit || [
				row.triangle.a,
				row.triangle.b,
				row.triangle.c,
				sample
			].some((point) => pointInsideClosedMesh(sweptMesh, point))) hits.push(row.index);
		}
		const exactSourceSurfaceSweepRows = [];
		surface.geometry.attributes.position;
		const index = surface.geometry.index, unresolvedHits = [];
		for (const ordinal of hits) {
			let proof = null;
			if (exactSweepBinding?.moving && exactSweepBinding.pathFrom && exactSweepBinding.pathDelta) {
				const triangleIds = [
					0,
					1,
					2
				].map((corner) => index ? index.getX(ordinal * 3 + corner) : ordinal * 3 + corner);
				proof = {
					triangleOrdinal: ordinal,
					...surfaceExactSweepSeparatesFace(exactSweepBinding.moving, surface, triangleIds, ordinal, exactSweepBinding.pathFrom, exactSweepBinding.pathDelta)
				};
				exactSourceSurfaceSweepRows.push(proof);
			}
			if (proof?.passed === true) continue;
			unresolvedHits.push(ordinal);
		}
		return {
			finding: unresolvedHits.length ? {
				segment: segmentIndex,
				obstacle: obstacleId,
				kind: "open-surface-sweep-intersection",
				surfaceTriangleIndices: unresolvedHits,
				method: "every positive-area actual Float32 surface triangle in the common rebased frame against the continuous actual swept boundary plus closed-sweep containment; exactly zero-area clipped triangles carry no surface area and strictly separated world-collapsed positive faces are recorded separately",
				sweepBoundsM: {
					min: sweptBox.min.toArray(),
					max: sweptBox.max.toArray()
				},
				volume: null
			} : null,
			exactZeroAreaTriangleOrdinals,
			worldCollapsedDisjointTriangleRows: surfaceData.worldCollapsedDisjointRows,
			worldCollapsedExactSweepTriangleRows: surfaceData.worldCollapsedExactSweepRows,
			exactSourceSurfaceSweepRows
		};
	} finally {
		geometry.dispose();
	}
}
function pathSurfaceOrigin(moving, surfaces, path) {
	moving.updateWorldMatrix(true, false, true);
	const base = new T.Box3().setFromObject(moving, true), travel = new T.Box3();
	for (const offset of path) {
		const shifted = base.clone().translate(new T.Vector3(...offset));
		travel.union(shifted);
	}
	for (const row of surfaces) {
		row.mesh.updateWorldMatrix(true, false, true);
		travel.union(new T.Box3().setFromObject(row.mesh, true));
	}
	if (travel.isEmpty()) throw new Error("Could not form the shared local frame for pane-surface sweep");
	return travel.getCenter(new T.Vector3());
}
function pathCollisionOrigin(moving, obstacles, path) {
	moving.updateWorldMatrix(true, false, true);
	const base = new T.Box3().setFromObject(moving, true), bounds = new T.Box3();
	for (const offset of path) bounds.union(base.clone().translate(new T.Vector3(...offset)));
	for (const row of obstacles) {
		row.mesh.updateWorldMatrix(true, false, true);
		bounds.union(new T.Box3().setFromObject(row.mesh, true));
	}
	if (bounds.isEmpty()) throw new Error("Could not form the shared local frame for continuous path collision");
	return bounds.getCenter(new T.Vector3());
}
function worldBoundsFromLocal(bounds, origin) {
	return {
		min: bounds.min.map((value, axis) => value + origin.getComponent(axis)),
		max: bounds.max.map((value, axis) => value + origin.getComponent(axis))
	};
}
function subtractSweptManifold(base, original, from, delta) {
	const start = original.translate(from);
	let result;
	try {
		result = base.subtract(start);
		const data = start.getMesh(), point = (i) => [
			0,
			1,
			2
		].map((k) => data.vertProperties[data.triVerts[i] * data.numProp + k]);
		for (let i = 0; i < data.triVerts.length; i += 3) {
			const triangle = [
				point(i),
				point(i + 1),
				point(i + 2)
			], a = new T.Vector3(...triangle[0]), b = new T.Vector3(...triangle[1]), c = new T.Vector3(...triangle[2]);
			if (b.sub(a).cross(c.sub(a)).dot(new T.Vector3(...delta)) <= 1e-14) continue;
			const prism = engine.Manifold.hull([...triangle, ...triangle.map((p) => p.map((v, k) => v + delta[k]))]);
			try {
				const next = result.subtract(prism);
				result.delete();
				result = next;
			} finally {
				prism.delete();
			}
		}
		if (result.status() !== "NoError") throw Error("Direct sweep subtraction failed: " + result.status());
		const output = result;
		result = null;
		return output;
	} finally {
		result?.delete();
		start.delete();
	}
}
function sweptManifold(original, from, delta) {
	const owned = [], keep = (o) => (owned.push(o), o);
	try {
		const parts = [keep(original.translate(from))], data = original.getMesh();
		if (original.volume() <= 1e-12) throw new Error("Moving stock has no positive volume");
		const point = (i) => [
			0,
			1,
			2
		].map((k) => data.vertProperties[data.triVerts[i] * data.numProp + k] + from[k]);
		for (let i = 0; i < data.triVerts.length; i += 3) {
			const triangle = [
				point(i),
				point(i + 1),
				point(i + 2)
			], a = new T.Vector3(...triangle[0]), b = new T.Vector3(...triangle[1]), c = new T.Vector3(...triangle[2]);
			if (b.sub(a).cross(c.sub(a)).dot(new T.Vector3(...delta)) <= 1e-14) continue;
			parts.push(keep(engine.Manifold.hull([...triangle, ...triangle.map((p) => p.map((v, k) => v + delta[k]))])));
		}
		const result = engine.Manifold.union(parts);
		if (result.status() !== "NoError") {
			const status = result.status();
			result.delete();
			throw new Error("Spatial sweep failed: " + status);
		}
		return result;
	} finally {
		owned.forEach((o) => o.delete());
	}
}
function spatialSweepRecipe(mesh, delta, { from = [
	0,
	0,
	0
], deferred = false } = {}) {
	if (!engine || delta?.length !== 3 || !delta.every(Number.isFinite) || delta.every((v) => v === 0) || from?.length !== 3 || !from.every(Number.isFinite)) throw new Error("Invalid machining sweep");
	if (deferred) return { sweep: {
		source: spatialRecipeFromMesh(mesh),
		from: [...from],
		delta: [...delta]
	} };
	const solid = sweptActualSolid(mesh, from, delta);
	try {
		const data = solid.getMesh(), vertices = [];
		for (let i = 0; i < data.vertProperties.length; i += data.numProp) vertices.push(...data.vertProperties.slice(i, i + 3));
		return { polyhedron: {
			vertices,
			triangles: Array.from(data.triVerts)
		} };
	} finally {
		solid.delete();
	}
}
function spatialPathCollisions(moving, obstacles, path, { volumeTolerance = 1e-9, stopOnCollision = false, allowOffsetStart = false } = {}) {
	if (!engine) throw new Error("Spatial machining is not initialized");
	if (path.length < 2 || path.some((p) => p.length !== 3 || !p.every(Number.isFinite)) || !allowOffsetStart && path[0].some((v) => v !== 0) || !Number.isFinite(volumeTolerance) || volumeTolerance < 0) throw new Error("Invalid spatial path");
	const canonical = [path[0]], originalSegments = path.length - 1;
	for (const point of path.slice(1)) {
		if (point.every((v, k) => v === canonical.at(-1)[k])) continue;
		while (canonical.length > 1) {
			const a = canonical.at(-2), b = canonical.at(-1), u = b.map((v, k) => v - a[k]), v = point.map((x, k) => x - b[k]);
			if (u[1] * v[2] !== u[2] * v[1] || u[2] * v[0] !== u[0] * v[2] || u[0] * v[1] !== u[1] * v[0] || u.reduce((sum, x, k) => sum + x * v[k], 0) <= 0) break;
			canonical.pop();
		}
		canonical.push(point);
	}
	if (canonical.length === 1) canonical.push(canonical[0]);
	path = canonical;
	const origin = pathCollisionOrigin(moving, obstacles, path), fixed = [], findings = [], boundedFixed = [], toleranceExact = exactDoubleRational(volumeTolerance);
	let boundedNumerator = 0n, boundedDenominator = 1n;
	const exceedsGate = (volume) => {
		if (!Number.isFinite(volume)) throw Error("Unresolved native intersection volume");
		if (!boundedNumerator) return volume > volumeTolerance;
		if (volume < 0) throw Error("Unresolved native intersection volume with bounded fixed tetrahedra");
		const q = exactDoubleRational(volume);
		return (q.numerator * boundedDenominator + boundedNumerator * q.denominator) * toleranceExact.denominator > toleranceExact.numerator * q.denominator * boundedDenominator;
	}, withFixedBounds = (report) => {
		if (!boundedFixed.length) return report;
		if (boundedFixed.some((row) => spatialPhysicalFingerprint(spatialPhysicalGeometryPayload(row.mesh)) !== row.sourceBinding)) throw Error("A volume-bounded fixed tetrahedron changed during the path audit");
		return {
			...report,
			fixedActualVolumeBounds: boundedFixed.map(({ mesh, ...row }) => row),
			maximumAllBoundedFixedIntersectionExactM3: `${boundedNumerator}/${boundedDenominator}`,
			volumeToleranceM3: volumeTolerance,
			boundedFixedGeometryRetained: true
		};
	};
	try {
		for (const o of obstacles) {
			let solid;
			try {
				solid = actualSolid(o.mesh, origin);
				const nativeVolume = solid.volume();
				if (nativeVolume <= 1e-12) {
					const p = o.mesh.geometry?.attributes?.position, ix = o.mesh.geometry?.index, count = ix?.count ?? p?.count, unique = /* @__PURE__ */ new Set();
					if (Object.values(o.mesh.geometry?.morphAttributes ?? {}).some((rows) => rows.length) || o.mesh.morphTargetInfluences?.length) throw Error("Fixed tetrahedron bound requires static stock without morph targets");
					if (!Number.isFinite(nativeVolume) || nativeVolume < 0 || count !== 12) throw Error("Fixed obstacle has unresolved positive volume");
					for (let i = 0; i < count; i++) {
						const j = ix ? ix.getX(i) : i;
						unique.add([
							p.getX(j),
							p.getY(j),
							p.getZ(j)
						].join(","));
					}
					if (unique.size !== 4) throw Error("Fixed obstacle is not one complete affine tetrahedron");
					const actual = decomposeActualMeshConvexCells(o.mesh);
					if (!actual.exactSourceVolumeConserved || !actual.allPositiveCellsRetained || actual.cells.length !== 1 || actual.sourceTriangleCount !== 4 || actual.sourcePlaneCount !== 4) throw Error("Fixed tetrahedron has no complete exact positive source proof");
					const [n, d] = actual.exactSourceVolumeM3.split("/").map(BigInt);
					if (n <= 0n || d <= 0n) throw Error("Fixed tetrahedron is not exactly positive");
					boundedNumerator = boundedNumerator * d + n * boundedDenominator;
					boundedDenominator *= d;
					const divisor = rationalGcd(boundedNumerator, boundedDenominator);
					boundedNumerator /= divisor;
					boundedDenominator /= divisor;
					if (boundedNumerator * toleranceExact.denominator > toleranceExact.numerator * boundedDenominator) throw Error("Exact fixed-tetrahedron volume budget cannot certify the unchanged collision gate");
					boundedFixed.push({
						mesh: o.mesh,
						id: o.id,
						uuid: o.mesh.uuid,
						sourceBinding: spatialPhysicalFingerprint(spatialPhysicalGeometryPayload(o.mesh)),
						nativeVolumeM3: nativeVolume,
						exactActualVolumeM3: actual.exactSourceVolumeM3,
						exactPositiveClosedTetrahedron: true,
						maximumIntersectionIsWholeFixedVolume: true
					});
				} else {
					if (!Number.isFinite(nativeVolume)) throw Error("Fixed obstacle has nonfinite volume");
					fixed.push({
						id: o.id,
						solid
					});
					solid = null;
				}
			} catch (error) {
				throw new Error(`Obstacle ${o.id}: ${error.message}`);
			} finally {
				solid?.delete();
			}
		}
		for (let i = 1; i < path.length; i++) {
			const from = path[i - 1], delta = path[i].map((v, k) => v - from[k]);
			let swept;
			if (stopOnCollision) {
				moving.updateWorldMatrix(true, false, true);
				for (const fraction of [
					.01,
					.5,
					1
				]) {
					const offset = from.map((v, k) => v + delta[k] * fraction), posedMesh = new T.Mesh(moving.geometry);
					posedMesh.matrixAutoUpdate = false;
					posedMesh.matrix.copy(new T.Matrix4().makeTranslation(-origin.x, -origin.y, -origin.z).multiply(new T.Matrix4().makeTranslation(...offset)).multiply(moving.matrixWorld));
					posedMesh.updateMatrixWorld(true);
					const pose = actualSolid(posedMesh);
					try {
						const a = pose.boundingBox();
						for (const o of fixed) {
							const b = o.solid.boundingBox();
							if ([
								0,
								1,
								2
							].some((k) => Math.min(a.max[k], b.max[k]) - Math.max(a.min[k], b.min[k]) <= 0)) continue;
							const hit = pose.intersect(o.solid);
							try {
								if (hit.status() !== "NoError") throw Error(hit.status());
								const volume = hit.volume();
								if (exceedsGate(volume)) return withFixedBounds({
									findings: [{
										segment: i - 1,
										obstacle: o.id,
										volume,
										...volume <= volumeTolerance ? { kind: "unresolved-fixed-tetrahedron-volume-budget" } : {},
										bounds: worldBoundsFromLocal(hit.boundingBox(), origin),
										pathFraction: fraction
									}],
									segments: path.length - 1,
									originalSegments,
									stoppedEarly: true,
									limitations: "Actual intermediate pose or conservative fixed-volume budget rejects the route; no free-path claim from sampled positions."
								});
							} finally {
								hit.delete();
							}
						}
					} finally {
						pose.delete();
					}
				}
			}
			const reverseSweep = delta.find((v) => v !== 0) < 0;
			const sweepFrom = reverseSweep ? path[i] : from, sweepDelta = reverseSweep ? delta.map((v) => -v) : delta;
			try {
				swept = sweptActualSolidInFrame(moving, sweepFrom, sweepDelta, origin);
			} catch (error) {
				throw new Error(`Moving segment ${i - 1}: ${error.message}`);
			}
			try {
				const a = swept.boundingBox();
				for (const o of fixed) {
					const b = o.solid.boundingBox();
					if ([
						0,
						1,
						2
					].some((k) => Math.min(a.max[k], b.max[k]) - Math.max(a.min[k], b.min[k]) <= 0)) continue;
					const overlap = swept.intersect(o.solid);
					try {
						if (overlap.status() !== "NoError") throw new Error(overlap.status());
						const volume = overlap.volume();
						if (exceedsGate(volume)) {
							findings.push({
								segment: i - 1,
								obstacle: o.id,
								volume,
								...volume <= volumeTolerance ? { kind: "unresolved-fixed-tetrahedron-volume-budget" } : {},
								bounds: worldBoundsFromLocal(overlap.boundingBox(), origin)
							});
							if (stopOnCollision) return withFixedBounds({
								findings,
								segments: path.length - 1,
								originalSegments,
								stoppedEarly: true,
								limitations: "Route rejected; remaining obstacles and path segments not evaluated."
							});
						}
					} finally {
						overlap.delete();
					}
				}
			} finally {
				swept.delete();
			}
		}
		return withFixedBounds({
			findings,
			segments: path.length - 1,
			originalSegments,
			limitations: "Continuous translations of the listed actual closed solids in a shared local Double frame; exact complete volumes conservatively bound listed affine micro-tetrahedra. No rotations or unlisted obstacles. Swept intersection volume is not a force or stability assessment."
		});
	} finally {
		fixed.forEach((o) => o.solid.delete());
	}
}
function spatialPathCollisionsIncludingSurfaces(moving, obstacles, path, options = {}) {
	const solids = [], surfaces = [];
	for (const row of obstacles) {
		const mesh = row?.mesh;
		if (mesh?.userData?.roofGeometryRepresentation === "paired-open-surfaces" || mesh?.userData?.roofGeometryRepresentation === "open-surface" || mesh?.userData?.roofSurfaceRole === "paired-open-surfaces") {
			surfaces.push(row);
			continue;
		}
		if (mesh?.userData?.pane === true && hasOpenTriangleSurface(mesh)) surfaces.push(row);
		else solids.push(row);
	}
	const result = spatialPathCollisions(moving, solids, path, options), surfaceFindings = [], surfaceExactZeroAreaRows = [], surfaceWorldCollapsedDisjointRows = [], surfaceWorldCollapsedExactSweepRows = [], exactSourceSurfaceSweepRows = [], movingPathFingerprint = spatialPhysicalFingerprint({
		path: path.map((point) => [...point]),
		moving: surfaceExactMeshBinding(moving)
	});
	if (!surfaces.length) return result;
	if (options.stopOnCollision && result.findings.length) return {
		...result,
		stoppedEarly: true,
		limitations: `${result.limitations} Solid route rejected; open surfaces were not evaluated.`
	};
	const finishSurfaceAudit = (stoppedEarly = false) => {
		const movingPathFingerprintAfter = spatialPhysicalFingerprint({
			path: path.map((point) => [...point]),
			moving: surfaceExactMeshBinding(moving)
		});
		if (movingPathFingerprint !== movingPathFingerprintAfter) throw new Error("Moving source or stored translation path changed during open-surface collision audit");
		return {
			...result,
			...stoppedEarly ? { stoppedEarly: true } : {},
			findings: [...result.findings, ...surfaceFindings],
			surfaceFindings,
			surfaceExactZeroAreaRows,
			surfaceWorldCollapsedDisjointRows,
			surfaceWorldCollapsedExactSweepRows,
			exactSourceSurfaceSweepRows,
			movingPathFingerprintBefore: movingPathFingerprint,
			movingPathFingerprintAfter,
			limitations: stoppedEarly ? "Actual surface collision found; remaining obstacles and path segments were not evaluated." : `${result.limitations} Explicit pane-tagged open meshes are checked as actual triangles against each continuous swept solid; positive world-collapsed source faces require either strict outward-bound disjointness or exact separation of every source-bound moving-boundary triangle prism plus an exact outside-point parity check on the complete closed moving shell.`
		};
	};
	const origin = pathSurfaceOrigin(moving, surfaces, path), segments = [];
	for (let i = 1; i < path.length; i++) if (path[i].some((value, axis) => value !== path[i - 1][axis])) segments.push({
		index: i - 1,
		from: path[i - 1],
		delta: path[i].map((value, axis) => value - path[i - 1][axis])
	});
	if (!segments.length) {
		const from = path[0] ?? [
			0,
			0,
			0
		];
		segments.push({
			index: 0,
			from: [...from],
			delta: [
				0,
				0,
				0
			]
		});
	}
	for (const segment of segments) {
		const reverseSweep = segment.delta.find((value) => value !== 0) < 0, from = reverseSweep ? segment.from.map((value, axis) => value + segment.delta[axis]) : segment.from, delta = reverseSweep ? segment.delta.map((value) => -value) : segment.delta;
		let swept;
		try {
			swept = sweptActualSolidInFrame(moving, from, delta, origin);
		} catch (error) {
			throw new Error(`Open-surface path segment ${segment.index}: ${error.message}`);
		}
		try {
			for (const row of surfaces) {
				const check = surfaceSweepContacts(swept, row.mesh, origin, row.id, segment.index, {
					moving,
					pathFrom: segment.from,
					pathDelta: segment.delta
				});
				if (check.finding) surfaceFindings.push(check.finding);
				if (check.exactZeroAreaTriangleOrdinals.length) surfaceExactZeroAreaRows.push({
					segment: segment.index,
					obstacle: row.id,
					exactZeroAreaTriangleCount: check.exactZeroAreaTriangleOrdinals.length,
					triangleOrdinals: check.exactZeroAreaTriangleOrdinals
				});
				if (check.worldCollapsedDisjointTriangleRows.length) surfaceWorldCollapsedDisjointRows.push(...check.worldCollapsedDisjointTriangleRows.map((receipt) => ({
					segment: segment.index,
					...receipt,
					storedMovingPathFingerprint: movingPathFingerprint
				})));
				if (check.worldCollapsedExactSweepTriangleRows.length) surfaceWorldCollapsedExactSweepRows.push(...check.worldCollapsedExactSweepTriangleRows.map((receipt) => ({
					segment: segment.index,
					...receipt,
					storedMovingPathFingerprint: movingPathFingerprint
				})));
				if (check.exactSourceSurfaceSweepRows.length) exactSourceSurfaceSweepRows.push(...check.exactSourceSurfaceSweepRows.map((receipt) => ({
					segment: segment.index,
					obstacle: row.id,
					...receipt,
					storedMovingPathFingerprint: movingPathFingerprint
				})));
				if (options.stopOnCollision && check.finding) return finishSurfaceAudit(true);
			}
		} finally {
			swept.delete();
		}
	}
	return finishSurfaceAudit();
}
function auditConvexSeparation(body, probe, { diagnostics } = {}) {
	for (const mesh of [body, probe]) {
		const solid = actualSolid(mesh);
		try {
			if (solid.volume() <= 0) throw Error("Invalid closed stock");
		} finally {
			solid.delete();
		}
	}
	const read = (m) => {
		const d = spatialRecipeFromMesh(m).polyhedron, v = [];
		for (let i = 0; i < d.vertices.length; i += 3) v.push(new T.Vector3(...d.vertices.slice(i, i + 3).map(Math.fround)));
		return {
			v,
			t: d.triangles
		};
	};
	const a = read(body), b = read(probe), planes = [], center = new T.Vector3();
	b.v.forEach((v) => center.add(v));
	center.multiplyScalar(1 / b.v.length);
	let area = 0;
	for (let i = 0; i < b.t.length; i += 3) {
		const tri = new T.Triangle(...b.t.slice(i, i + 3).map((k) => b.v[k])), n = tri.getNormal(new T.Vector3());
		area += tri.getArea();
		planes.push({
			n,
			d: n.dot(tri.a)
		});
	}
	const eps = Math.min(1e-10, 1e-9 / (Math.max(area, 1e-12) * 100));
	if (planes.some((p) => b.v.some((v) => p.n.dot(v) - p.d > eps))) throw new Error("Separation probe is not convex");
	const scale = Math.max(1, ...a.v.flatMap((v) => v.toArray().map(Math.abs)), ...b.v.flatMap((v) => v.toArray().map(Math.abs)));
	let winding = 0;
	for (let i = 0; i < a.t.length; i += 3) {
		const vs = a.t.slice(i, i + 3).map((k) => a.v[k]);
		let clipped = vs;
		for (const plane of planes) {
			const next = [];
			for (let j = 0; j < clipped.length; j++) {
				const u = clipped[j], v = clipped[(j + 1) % clipped.length], d = plane.n.dot(u) - plane.d + eps, e = plane.n.dot(v) - plane.d + eps;
				if (d <= 0) next.push(u);
				if (d <= 0 !== e <= 0) next.push(u.clone().lerp(v, d / (d - e)));
			}
			clipped = next;
			if (!clipped.length) break;
		}
		if (clipped.length >= 3) {
			let cutArea = 0;
			for (let j = 1; j < clipped.length - 1; j++) cutArea += new T.Triangle(clipped[0], clipped[j], clipped[j + 1]).getArea();
			if (cutArea > eps * eps) {
				diagnostics?.push({
					triangle: vs.map((v) => v.toArray()),
					clipped: clipped.map((v) => v.toArray()),
					cutArea
				});
				return {
					separated: false,
					reason: "body-boundary-in-probe",
					cutArea,
					eps
				};
			}
		}
		const [u, v, w] = vs.map((v) => v.clone().sub(center));
		winding += 2 * Math.atan2(u.dot(v.clone().cross(w)), u.length() * v.length() * w.length() + u.dot(v) * w.length() + v.dot(w) * u.length() + w.dot(u) * v.length());
	}
	if (Number.EPSILON * scale * 64 > eps / 8) throw Error("Separation coordinates exceed precision budget");
	return {
		separated: Number.isFinite(winding) && Math.abs(winding / (4 * Math.PI)) < 1e-6,
		winding: winding / (4 * Math.PI),
		eps,
		boundaryShellBound: area * eps
	};
}

//#endregion
export { auditConvexSeparation, bindSpatialNativePhysicalComponents, createSpatialNativePhysicalComponentsForMesh, initializeSpatialStock, intersectSpatialProfiles, offsetSpatialProfile, offsetSpatialProfiles, spatialBearingProbe, spatialBearingProbeRecipe, spatialContainsConvexProbe, spatialMissingVolume, spatialOverlapVolume, spatialPathCollisions, spatialPathCollisionsIncludingSurfaces, spatialRecipeFromMesh, spatialRecipeFromPlanar, spatialSplitSequenceInFrame, spatialStock, spatialStockInFrame, spatialStockReady, spatialStock_exports, spatialSweepRecipe, spatialUncoveredVolume, subtractSpatialProfiles, unionSpatialProfiles, validateSpatialNativePhysicalComponents, verifiedSpatialStock, verifiedWoodStock, woodOverlap };