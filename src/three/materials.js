import { clearLimeFinish, limeFinish } from "./limeFinish.js";
import { clearMasonryFinish, masonryFinish } from "./masonryFinish.js";
import { clearOakFinish, oakFinish } from "./oakFinish.js";
import { clayRidgeFinish, clearRoofFinish, roofFinish } from "./roofFinish.js";
import * as THREE from "three";

//#region ../src/three/materials.js
const texCache = /* @__PURE__ */ new Map();
const matCache = /* @__PURE__ */ new Map();
const photoTextureCache = /* @__PURE__ */ new Set();
const MATERIAL_ROLE_KEY = "materialRole";
function updateTextureMatrix(texture) {
	if (texture?.matrixAutoUpdate) texture.updateMatrix();
	return texture;
}
function withMaterialRole(material, role) {
	material.userData = {
		...material.userData,
		[MATERIAL_ROLE_KEY]: role
	};
	return material;
}
const PHOTO = {};
function photo(key, repeat, color = "#ffffff", rough = .92) {
	if (!PHOTO[key]) return null;
	const mk = `photo:${key}:${repeat}:${color}`;
	if (matCache.has(mk)) return matCache.get(mk);
	const t = PHOTO[key].clone();
	photoTextureCache.add(t);
	t.repeat.set(repeat, repeat);
	updateTextureMatrix(t);
	t.needsUpdate = true;
	const m = new THREE.MeshStandardMaterial({
		map: t,
		color,
		roughness: rough,
		metalness: 0,
		side: THREE.DoubleSide
	});
	matCache.set(mk, m);
	return m;
}
function clearMaterialCache() {
	clearMasonryFinish();
	clearOakFinish();
	clearRoofFinish();
	clearLimeFinish();
	for (const m of matCache.values()) m.dispose?.();
	matCache.clear();
	for (const t of texCache.values()) t.dispose?.();
	texCache.clear();
	for (const t of photoTextureCache) t.dispose?.();
	photoTextureCache.clear();
}
function darken(hex, pct) {
	if (!hex) return "#000000";
	let h = hex.replace("#", "");
	if (h.length === 3) h = h.split("").map((c) => c + c).join("");
	const f = (s) => Math.max(0, Math.floor(parseInt(s, 16) * (100 - pct) / 100));
	return "#" + [
		f(h.slice(0, 2)),
		f(h.slice(2, 4)),
		f(h.slice(4, 6))
	].map((v) => v.toString(16).padStart(2, "0")).join("");
}
function lighten(hex, pct) {
	let h = hex.replace("#", "");
	if (h.length === 3) h = h.split("").map((c) => c + c).join("");
	const f = (s) => Math.min(255, Math.floor(parseInt(s, 16) + (255 - parseInt(s, 16)) * pct / 100));
	return "#" + [
		f(h.slice(0, 2)),
		f(h.slice(2, 4)),
		f(h.slice(4, 6))
	].map((v) => v.toString(16).padStart(2, "0")).join("");
}
function createCanvas(w, h) {
	const canvas = typeof document === "undefined" ? new OffscreenCanvas(w, h) : document.createElement("canvas");
	canvas.width = w;
	canvas.height = h;
	return canvas;
}
function canvasTexture(key, canvas, { repeat = [1, 1], anisotropy = 8, colorSpace = THREE.SRGBColorSpace } = {}) {
	if (texCache.has(key)) return texCache.get(key);
	const t = new THREE.CanvasTexture(canvas);
	t.wrapS = t.wrapT = THREE.RepeatWrapping;
	t.repeat.set(repeat[0], repeat[1]);
	t.anisotropy = anisotropy;
	t.colorSpace = colorSpace;
	updateTextureMatrix(t);
	texCache.set(key, t);
	return t;
}
function canvasTex(key, w, h, draw, options = {}) {
	if (texCache.has(key)) return texCache.get(key);
	const canvas = createCanvas(w, h);
	draw(canvas.getContext("2d"), w, h);
	return canvasTexture(key, canvas, options);
}
function normalTextureFromHeight(key, heightCanvas, { repeat = [1, 1], anisotropy = 8, gain = 4.5 } = {}) {
	if (texCache.has(key)) return texCache.get(key);
	const width = heightCanvas.width, height = heightCanvas.height;
	const sourceContext = heightCanvas.getContext("2d");
	if (typeof sourceContext?.getImageData !== "function") return null;
	const source = sourceContext.getImageData(0, 0, width, height).data;
	const outputCanvas = createCanvas(width, height), outputContext = outputCanvas.getContext("2d");
	if (typeof outputContext?.createImageData !== "function" || typeof outputContext?.putImageData !== "function") return null;
	const image = outputContext.createImageData(width, height), output = image.data;
	const heightAt = (x, y) => {
		x = (x + width) % width;
		y = (y + height) % height;
		return source[(y * width + x) * 4] / 255;
	};
	for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
		const dx = (heightAt(x + 1, y) - heightAt(x - 1, y)) * .5;
		const dy = (heightAt(x, y + 1) - heightAt(x, y - 1)) * .5;
		let nx = -dx * gain, ny = dy * gain, nz = 1;
		const length = Math.hypot(nx, ny, nz);
		nx /= length;
		ny /= length;
		nz /= length;
		const offset = (y * width + x) * 4;
		output[offset] = Math.round((nx * .5 + .5) * 255);
		output[offset + 1] = Math.round((ny * .5 + .5) * 255);
		output[offset + 2] = Math.round((nz * .5 + .5) * 255);
		output[offset + 3] = 255;
	}
	outputContext.putImageData(image, 0, 0);
	return canvasTexture(key, outputCanvas, {
		repeat,
		anisotropy,
		colorSpace: THREE.NoColorSpace
	});
}
function masonryTexturePair(colorKey, normalKey, width, height, draw, options = {}) {
	const colorMap = texCache.get(colorKey), normalMap = texCache.get(normalKey);
	if (colorMap && normalMap) return {
		colorMap,
		normalMap
	};
	const colorCanvas = createCanvas(width, height), heightCanvas = createCanvas(width, height);
	draw(colorCanvas.getContext("2d"), heightCanvas.getContext("2d"), width, height);
	return {
		colorMap: colorMap ?? canvasTexture(colorKey, colorCanvas, options),
		normalMap: normalMap ?? normalTextureFromHeight(normalKey, heightCanvas, options)
	};
}
function rng(seed) {
	let s = seed >>> 0 || 1;
	return () => {
		s = s * 1664525 + 1013904223 >>> 0;
		return s / 4294967296;
	};
}
function applyWorldMetricMasonryUV(mesh) {
	if (!mesh?.isMesh || !mesh.geometry?.attributes?.position || !mesh.geometry?.attributes?.normal) throw new Error("Metric masonry UVs need a mesh with positions and face normals");
	mesh.updateWorldMatrix(true, false);
	const source = mesh.geometry;
	const position = source.getAttribute("position"), normal = source.getAttribute("normal");
	if (position.count !== normal.count || position.itemSize !== 3 || normal.itemSize !== 3) throw new Error("Metric masonry UV source attributes do not match");
	const uv = new Float32Array(position.count * 2);
	const normalMatrix = new THREE.Matrix3().getNormalMatrix(mesh.matrixWorld);
	const worldPosition = new THREE.Vector3(), worldNormal = new THREE.Vector3();
	const top = new THREE.Box3().setFromBufferAttribute(position).applyMatrix4(mesh.matrixWorld).max.y;
	for (let index = 0; index < position.count; index++) {
		worldPosition.fromBufferAttribute(position, index).applyMatrix4(mesh.matrixWorld);
		worldNormal.fromBufferAttribute(normal, index).applyMatrix3(normalMatrix).normalize();
		const drop = top - worldPosition.y;
		const u = worldPosition.x + worldNormal.x * drop;
		const v = worldPosition.z + worldNormal.z * drop;
		if (!Number.isFinite(u) || !Number.isFinite(v)) throw new Error("Metric masonry UV calculation produced a nonfinite coordinate");
		uv[index * 2] = u;
		uv[index * 2 + 1] = v;
	}
	const geometry = source.clone();
	geometry.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
	geometry.userData = {
		...geometry.userData,
		worldMetricMasonryUv: "entrance-top-edge-meters-v1"
	};
	mesh.geometry = geometry;
	return geometry;
}
function gray(value) {
	const channel = Math.round(value * 255);
	return `rgb(${channel},${channel},${channel})`;
}
function timberMaterial(color) {
	const ph = photo("wood", 1.2, color, .85);
	return ph ? withMaterialRole(ph, "timber") : oakFinish(color);
}
function plasterMaterial(color, { inside = false } = {}) {
	const ph = photo("plaster", .5, color, .94);
	return limeFinish(color, inside, ph?.map);
}
function brickMaterial(color) {
	return photo("brick", .5, color, .9) ?? masonryFinish(color, "brick");
}
function stoneMaterial(color) {
	return photo("stone", .5, color, .95) ?? masonryFinish(color, "block");
}
function drawDressedStone(ctx, heightCtx, size, color) {
	const albedo = ctx.createImageData?.(size, size);
	const relief = heightCtx.createImageData?.(size, size);
	if (!albedo?.data || !relief?.data || !ctx.putImageData || !heightCtx.putImageData) {
		ctx.fillStyle = color;
		ctx.fillRect(0, 0, size, size);
		heightCtx.fillStyle = gray(.5);
		heightCtx.fillRect(0, 0, size, size);
		return;
	}
	const srgb = new THREE.Color(color).getHex(THREE.SRGBColorSpace);
	const channels = [
		srgb >> 16,
		srgb >> 8 & 255,
		srgb & 255
	];
	const random = rng(14093);
	const makeField = (count) => Array.from({ length: count * count }, () => random());
	const broadField = makeField(7);
	const fineField = makeField(19);
	const sample = (field, cells, x, y) => {
		const s = x * cells, t = y * cells;
		const i = Math.floor(s), j = Math.floor(t);
		const smooth = (q) => q * q * (3 - 2 * q);
		const u = smooth(s - i), v = smooth(t - j);
		const pick = (du, dv) => field[(j + dv) % cells * cells + (i + du) % cells];
		const bottom = THREE.MathUtils.lerp(pick(0, 0), pick(1, 0), u);
		const top = THREE.MathUtils.lerp(pick(0, 1), pick(1, 1), u);
		return THREE.MathUtils.lerp(bottom, top, v) - .5;
	};
	for (let row = 0; row < size; row++) {
		const v = row / size * Math.PI * 2;
		for (let column = 0; column < size; column++) {
			const u = column / size * Math.PI * 2;
			const broad = sample(broadField, 7, column / size, row / size);
			const grain = sample(fineField, 19, column / size, row / size);
			const grit = random() - .5;
			const toolMark = Math.max(0, Math.sin(38 * v + 1.8 * Math.sin(13 * u + 7 * v)) - .69) * Math.max(0, Math.sin(17 * u - 6 * v));
			const offset = (row * size + column) * 4;
			const tone = 1 + .14 * broad + .09 * grain + .07 * grit - .075 * toolMark;
			const height = 128 + 4 * grain + 8 * grit - 8 * toolMark;
			for (let channel = 0; channel < 3; channel++) {
				albedo.data[offset + channel] = channels[channel] * tone;
				relief.data[offset + channel] = height;
			}
			albedo.data[offset + 3] = relief.data[offset + 3] = 255;
		}
	}
	ctx.putImageData(albedo, 0, 0);
	heightCtx.putImageData(relief, 0, 0);
}
function dressedStoneMaterial(color, stoneIndex = 0) {
	const key = `dressed-stone:${color}`;
	const shadeKey = `${key}:${stoneIndex}`;
	if (matCache.has(shadeKey)) return matCache.get(shadeKey);
	const size = 256;
	const textures = masonryTexturePair(`${key}:albedo`, `${key}:normal`, size, size, (ctx, heightCtx) => drawDressedStone(ctx, heightCtx, size, color));
	const material = new THREE.MeshStandardMaterial({
		color: new THREE.Color().setScalar([
			.79,
			.68,
			.89
		][stoneIndex]),
		map: textures.colorMap,
		normalMap: textures.normalMap,
		normalScale: new THREE.Vector2(.38, .38),
		roughness: .94,
		metalness: 0
	});
	matCache.set(shadeKey, material);
	return material;
}
function ruggedStoneMaterial(color) {
	return photo("rugged", .5, color, .97) ?? masonryFinish(color, "rubble");
}
function roofTileMaterial(color, style = "biber") {
	if (style === "biber") {
		const ph = photo("roofBiber", .5, color, .88);
		if (ph) return ph;
	}
	return roofFinish(color, style);
}
function glassMaterial(kind) {
	const key = `glass:${kind}`;
	if (matCache.has(key)) return matCache.get(key);
	const colors = {
		hell: "#5d7888",
		altglas: "#586e65",
		abend: "#f7cf6b",
		dunkel: "#31414f"
	};
	const m = new THREE.MeshStandardMaterial({
		color: colors[kind] || colors.hell,
		emissive: {
			hell: "#486373",
			altglas: "#4d7569",
			abend: "#f4a020",
			dunkel: "#101b26"
		}[kind] || "#333",
		emissiveIntensity: kind === "abend" ? .85 : .12,
		roughness: .14,
		metalness: .43,
		envMapIntensity: .85,
		side: THREE.DoubleSide
	});
	matCache.set(key, m);
	return m;
}
function simpleMaterial(color, rough = .9, opts = {}) {
	const key = `simple:${color}:${rough}:${opts.side || 0}:${opts.emissive || ""}`;
	if (matCache.has(key)) return matCache.get(key);
	const m = new THREE.MeshStandardMaterial({
		color,
		roughness: rough,
		metalness: .02,
		...opts
	});
	matCache.set(key, m);
	return m;
}
function plankMaterial(color) {
	const key = `plank:${color}`;
	if (matCache.has(key)) return matCache.get(key);
	const tex = canvasTex(`plankT:${color}`, 256, 256, (ctx, w, h) => {
		const r = rng(31);
		const rows = 6, bh = h / rows;
		for (let row = 0; row < rows; row++) {
			ctx.fillStyle = shade(color, (r() - .5) * 16);
			ctx.fillRect(0, row * bh, w, bh - 1.5);
			ctx.fillStyle = "rgba(0,0,0,0.35)";
			ctx.fillRect(0, row * bh + bh - 1.5, w, 1.5);
			for (let i = 0; i < 26; i++) {
				ctx.strokeStyle = r() > .5 ? "rgba(0,0,0,0.07)" : "rgba(255,255,255,0.05)";
				ctx.lineWidth = .7;
				const y = row * bh + r() * bh;
				ctx.beginPath();
				ctx.moveTo(0, y);
				ctx.lineTo(w, y + (r() - .5) * 3);
				ctx.stroke();
			}
		}
	}, { repeat: [2, 2] });
	const m = new THREE.MeshStandardMaterial({
		map: tex,
		roughness: .88,
		metalness: 0,
		side: THREE.DoubleSide
	});
	matCache.set(key, m);
	return m;
}
function shade(hex, v) {
	return v >= 0 ? lighten(hex, v) : darken(hex, -v);
}

//#endregion
export { applyWorldMetricMasonryUV, brickMaterial, clearMaterialCache, darken, dressedStoneMaterial, glassMaterial, lighten, oakFinish, plankMaterial, plasterMaterial, roofTileMaterial, ruggedStoneMaterial, simpleMaterial, stoneMaterial, timberMaterial };