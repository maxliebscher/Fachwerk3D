import { Box3 } from 'three';
import { frameDormerPreview } from './src/gen/roofExtras.js';
import { annexExample, defaultConfig, normalizeConfig as mergeConfig, deriveDims } from './src/core/params.js';
import { normalizeConfig as applyRules } from './src/core/validate.js';
import { planCirculation } from './src/gen/circulation.js';
import { buildConstructionSource, constructionSourceOptions } from './src/gen/construction.js';
import { createDisplay, releaseUnusedCaches } from './display.js';
import { createFarmConfig, planFarm } from './src/rural/config.js';
import { buildFarm } from './src/rural/index.js';

function isRecord(value) {
  if (value === null || typeof value !== 'object') return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

// Project editor saves onto the generator's own model. Only known model keys
// survive, so camera state, saved drafts and internal switches stay private.
function modelFields(input, template, field = 'config') {
  if (!isRecord(input)) throw new TypeError(`${field} must be a plain object.`);
  const result = {};
  for (const [key, sample] of Object.entries(template)) {
    if (!Object.hasOwn(input, key)) continue;
    const value = input[key], label = `${field}.${key}`;
    if (Array.isArray(sample)) {
      if (!Array.isArray(value)) throw new TypeError(`${label} must be an array.`);
      result[key] = value.map((row, i) => modelFields(row, sample[Math.min(i, sample.length - 1)], `${label}[${i}]`));
    } else if (isRecord(sample)) {
      result[key] = modelFields(value, sample, label);
    } else if (typeof sample === 'number' || typeof sample === 'string' && sample !== '' && Number.isFinite(Number(sample))) {
      if (!['string', 'number'].includes(typeof value) || String(value).trim() === '' || !Number.isFinite(Number(value))) {
        throw new TypeError(`${label} must be a finite number or numeric string.`);
      }
      result[key] = typeof sample === 'number' ? Number(value) : String(value);
    } else {
      if (typeof sample !== typeof value) throw new TypeError(`${label} must be a ${typeof sample}.`);
      result[key] = value;
    }
  }
  return result;
}

// Farm buildings share these entry points but use a lighter construction.
const isFarm = input => isRecord(input) && input.kind !== undefined && input.kind !== 'house';

function count(value, min, max, name) {
  const n = Number(value);
  if (!Number.isInteger(n) || n < min || n > max) throw new RangeError(`${name} must be an integer from ${min} to ${max}.`);
}

function range(value, min, max, name) {
  if (Number(value) < min || Number(value) > max) throw new RangeError(`${name} must be between ${min} and ${max}.`);
}

export function createHouseConfig(input = {}) {
  if (isFarm(input)) return createFarmConfig(input);
  const defaults = defaultConfig();
  delete defaults.cam;
  delete defaults.three.view;
  delete defaults.three.lighting;
  const model = modelFields(input, { ...defaults, customTimberColor: '#2d1b15' });
  if (model.rows === undefined && model.floors?.length) model.rows = String(model.floors.length);
  if (model.gableCount === undefined && model.gables?.length) model.gableCount = String(model.gables.length);
  count(model.rows ?? defaults.rows, 1, 10, 'rows');
  count(model.cols ?? defaults.cols, 2, 16, 'cols');
  count(model.three?.depthBays ?? defaults.three.depthBays, 2, 16, 'three.depthBays');
  count(model.thick ?? defaults.thick, 3, 24, 'thick');
  count(model.gableCount ?? defaults.gableCount, 1, 5, 'gableCount');
  count(model.sideDormerCount ?? defaults.sideDormerCount, 0, 5, 'sideDormerCount');
  // These editor controls drive repeat counts and step sizes in geometry or
  // paint loops. Validate them before compiling an externally supplied plan.
  count(model.floors?.length ?? 0, 0, 10, 'floors.length');
  count(model.gables?.length ?? 0, 0, 5, 'gables.length');
  range(model.winPatternScale ?? defaults.winPatternScale, 30, 300, 'winPatternScale');
  range(model.asym ?? defaults.asym, -1, 1, 'asym');
  range(model.dormPitch ?? defaults.dormPitch, .5, 2.5, 'dormPitch');
  count(model.dormSteps ?? defaults.dormSteps, 1, 12, 'dormSteps');
  count(model.dormTiers ?? defaults.dormTiers, 1, 4, 'dormTiers');
  for (const [i, gable] of (model.gables ?? []).entries()) {
    const sample = defaults.gables[0];
    count(gable.steps ?? sample.steps, 1, 12, `gables[${i}].steps`);
    count(gable.tiers ?? sample.tiers, 1, 4, `gables[${i}].tiers`);
    range(gable.pitch ?? sample.pitch, .5, 2.5, `gables[${i}].pitch`);
  }
  const config = mergeConfig({ ...model, three: { infillArt: defaults.three.infillArt, ...model.three } });
  delete config.cam;
  delete config.three.view;
  delete config.three.lighting;
  return config;
}

// The studio and the release film use the same editable designs.
export function exampleHouse(name) {
  return createHouseConfig(annexExample(name));
}

export function planHouse(input) {
  if (isFarm(input)) return planFarm(input);
  const { cfg: config, log: changes } = applyRules(createHouseConfig(input));
  const dimensions = deriveDims(config);
  const { returnStairDraft } = constructionSourceOptions(config);
  const circulation = planCirculation(config, dimensions, { returnStairDraft });
  const issues = [...circulation.issues, circulation.returnStairDraftReason, circulation.transverseDraftReason].filter(Boolean);
  return { config, dimensions, levels: circulation.levels, changes, issues };
}

export function buildHouse(input, options = {}) {
  if (!isRecord(options) || Object.keys(options).some(key => !['mode', 'detail'].includes(key)) ||
      (Object.hasOwn(options, 'mode') && options.mode !== 'preview')) {
    throw new TypeError('Fachwerk3D supports the preview build mode.');
  }
  const detail = options.detail ?? 'street';
  if (!['street', 'close'].includes(detail)) throw new TypeError('Unknown preview detail.');
  if (isFarm(input)) return buildFarm(input, { detail: detail === 'close' ? 'near' : 'mid' });
  const plan = planHouse(input);
  const doc = typeof document !== 'undefined' && document.createElement;
  if (!doc && (typeof OffscreenCanvas !== 'function' || plan.config.three.infillArt !== 'plain')) {
    throw new Error('Building needs browser Canvas 2D. Workers can use OffscreenCanvas with plain infill. planHouse runs without a canvas.');
  }
  const canvas = doc ? document.createElement('canvas') : new OffscreenCanvas(1, 1);
  if (!canvas.getContext('2d')) throw new Error('The host must provide a Canvas 2D context.');
  let display;
  try {
    const source = buildConstructionSource(plan.config);
    if (source.cfgNorm.hasDormer) {
      source.constructionRawPreview = true;
      frameDormerPreview(source);
    }
    const issues = [...new Set([...plan.issues, ...source.circulation.issues,
      ...(source.group.userData.constructionIssues ?? []), ...(source.macroTurretDraftSource?.unresolved ?? [])])];
    display = createDisplay(source.group, detail, source.cfgNorm);
    const bounds = new Box3().setFromObject(display.group, true);
    if (bounds.isEmpty() || ![...bounds.min.toArray(), ...bounds.max.toArray()].every(Number.isFinite)) {
      throw new RangeError('The preview produced invalid bounds.');
    }
    return { ...display, plan, bounds, mode: 'preview', exportable: false, issues };
  } catch (error) {
    display?.dispose();
    releaseUnusedCaches();
    throw error;
  }
}
