import { Color, Group, Material, Mesh } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { visibleJoinery } from './src/three/visibleJoinery.js';
import { houseTimberPalette } from './src/gen/house.js';
import { clearMaterialCache, oakFinish } from './src/three/materials.js';
import { disposeEntryStone, finishEntryStone } from './src/three/entryStone.js';
import { plinthRelief } from './src/three/masonryFinish.js';
import { doorFurniture } from './src/three/showcaseDoor.js';

const geometryUsers = new WeakMap();
const sharedResources = new Set();
let activeHouses = 0;

export function releaseUnusedCaches() {
  if (activeHouses) return;
  // The generator owns its finish caches. It also creates derived roof and
  // glass materials. Pick up any survivors after the owners release theirs.
  const remaining = new Set(sharedResources);
  const onDispose = event => remaining.delete(event.target);
  for (const resource of sharedResources) resource.addEventListener('dispose', onDispose);
  clearMaterialCache();
  disposeEntryStone();
  for (const resource of sharedResources) resource.removeEventListener('dispose', onDispose);
  for (const resource of remaining) resource.dispose();
  sharedResources.clear();
}

function trackMaterial(material, houseResources) {
  const paint = material.userData.materialRole === 'sgraffito';
  const owner = paint || material.userData.entryStone ? houseResources : sharedResources;
  owner.add(material);
  for (const value of Object.values(material)) {
    if (value?.isTexture) (paint ? houseResources : sharedResources).add(value);
  }
}

function batchKey(mesh, geometry) {
  const mat = mesh.material;
  if (Array.isArray(mat) || mat.transparent || mesh.matrixWorld.determinant() <= 0 ||
      mat.onBeforeCompile !== Material.prototype.onBeforeCompile || mesh.renderOrder ||
      geometry.drawRange.start || geometry.drawRange.count < (geometry.index?.count ?? geometry.attributes.position.count)) return null;
  const layout = Object.entries(geometry.attributes).map(([name, attr]) =>
    [name, attr.itemSize, attr.array.constructor.name, attr.normalized].join('/')).sort();
  return [mat.uuid, mesh.castShadow, mesh.receiveShadow, mesh.userData.kind, ...layout].join('|');
}

function displayPart(source, geometry, baked = false) {
  const mesh = new Mesh(geometry, source.material);
  mesh.name = source.userData.label || source.userData.kind || source.name;
  mesh.userData = { kind: source.userData.kind };
  mesh.castShadow = source.castShadow;
  mesh.receiveShadow = source.receiveShadow;
  mesh.renderOrder = source.renderOrder;
  if (!baked) {
    mesh.matrixAutoUpdate = false;
    mesh.matrix.copy(source.matrixWorld);
    mesh.matrix.decompose(mesh.position, mesh.quaternion, mesh.scale);
  }
  return mesh;
}

// Match the editor's visible stonework. Only uncut treads and straight
// plinths can receive relief. The measured source group stays untouched.
function stonework(root, distant) {
  const copies = new Group(), steps = new Map(), shown = new Map();
  root.traverseVisible(source => {
    if (!source.isMesh || source.userData.sourceBoundEntranceStepOwner) return;
    if (source.userData.entranceStep) {
      const copy = source.clone(false);
      steps.set(source, copy);
      copies.add(copy);
    }
    const relief = plinthRelief(source, { distant });
    if (relief) shown.set(source, displayPart(source, relief));
  });
  finishEntryStone(copies, { relief: true, distant });
  for (const [source, copy] of steps) {
    if (copy.geometry === source.geometry) continue;
    const piece = displayPart(source, copy.geometry);
    piece.material = copy.material;
    shown.set(source, piece);
  }
  for (const [source, piece] of shown) {
    piece.userData = source.userData;
    piece.matrixWorld.copy(source.matrixWorld);
  }
  return shown;
}

// Isolate only the painted frame on this handle. Keep the original texture
// variations and the exact material shared by the rest of the house.
function ownTimbers(group, config, resources) {
  const base = houseTimberPalette(config), copies = new Map();
  const tints = new Map(['primary', 'secondary'].map(role => [new Color(base[role]).getHex(), role]));
  const own = material => {
    const role = tints.get(material.userData.oakTint);
    if (!role || material.userData.materialRole !== 'timber') return material;
    if (!copies.has(material)) {
      const local = material.clone();
      resources.add(local);
      copies.set(material, { local, role });
    }
    return copies.get(material).local;
  };
  for (const mesh of group.children) {
    mesh.material = Array.isArray(mesh.material) ? mesh.material.map(own) : own(mesh.material);
  }
  return copies;
}

export function createDisplay(sourceGroup, detail, config) {
  const surfaces = new Map(visibleJoinery(sourceGroup).map(row => [row.mesh, row.surface]));
  const stones = stonework(sourceGroup, detail === 'street');
  const door = doorFurniture(sourceGroup);
  const oldHandles = new Set(door ? (door.panels ?? [door]).map(panel => panel.handle) : []);
  const group = new Group();
  group.name = 'Fachwerk3D preview';
  group.userData = {
    constructionRawPreview: true,
    annexApproval: { approved: false, reason: 'Unverified display geometry.' },
  };
  const houseResources = new Set(), materials = new Set(), batches = new Map();
  let sourceMeshes = 0;
  sourceGroup.traverseVisible(source => {
    if (!source.isMesh) return;
    const assigned = Array.isArray(source.material) ? source.material : [source.material];
    if (!assigned.some(mat => mat.visible)) return;
    sourceMeshes++;
    if (oldHandles.has(source)) return;
    source = stones.get(source) ?? source;
    for (const mat of [source.material].flat()) {
      if (!materials.has(mat)) trackMaterial(mat, houseResources);
      materials.add(mat);
    }
    const geometry = surfaces.get(source) ?? source.geometry;
    if (!geometry.attributes.position.count) return;
    const key = batchKey(source, geometry);
    if (key === null) {
      group.add(displayPart(source, geometry));
    } else {
      if (!batches.has(key)) batches.set(key, []);
      batches.get(key).push({ source, geometry });
    }
  });
  for (const rows of batches.values()) {
    const first = rows[0];
    if (rows.length === 1) {
      group.add(displayPart(first.source, first.geometry));
      continue;
    }
    const parts = rows.map(({ source, geometry }) =>
      (geometry.index ? geometry.toNonIndexed() : geometry.clone()).applyMatrix4(source.matrixWorld));
    const merged = mergeGeometries(parts, false);
    for (const part of parts) part.dispose();
    if (merged) group.add(displayPart(first.source, merged, true));
    else for (const { source, geometry } of rows) group.add(displayPart(source, geometry));
  }
  if (door) {
    for (const fitting of door.furniture.children) {
      houseResources.add(fitting.material);
      materials.add(fitting.material);
      fitting.userData.kind = 'tuerbeschlag';
      fitting.name = 'Türbeschlag';
      group.add(fitting);
    }
  }
  const frame = ownTimbers(group, config, houseResources);
  const geometries = new Set();
  let triangles = 0;
  for (const { geometry } of group.children) {
    geometries.add(geometry);
    triangles += (geometry.index?.count ?? geometry.attributes.position.count) / 3;
  }
  for (const geo of geometries) geometryUsers.set(geo, (geometryUsers.get(geo) ?? 0) + 1);
  activeHouses++;
  let disposed = false;
  return {
    group,
    stats: { sourceMeshes, meshes: group.children.length, triangles, materials: materials.size, resurfacedMeshes: surfaces.size },
    setTimberColor(hex = null) {
      if (disposed) throw Error('This house has been disposed.');
      if (hex !== null && (typeof hex !== 'string' || !/^#[a-f0-9]{6}$/i.test(hex)))
        throw TypeError('Expected a six-digit hex timber color or null.');
      const palette = hex && houseTimberPalette({ timberPreset: 'custom', customTimberColor: hex });
      for (const [original, { local, role }] of frame) {
        const finish = palette ? oakFinish(palette[role]) : original;
        local.color.copy(finish.color);
        local.userData.oakTint = finish.userData.oakTint;
      }
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      group.removeFromParent();
      group.clear();
      frame.clear();
      for (const geo of geometries) {
        const remaining = geometryUsers.get(geo) - 1;
        if (remaining) geometryUsers.set(geo, remaining);
        else { geometryUsers.delete(geo); geo.dispose(); }
      }
      geometries.clear();
      for (const resource of houseResources) resource.dispose();
      houseResources.clear();
      activeHouses--;
      releaseUnusedCaches();
    },
  };
}
