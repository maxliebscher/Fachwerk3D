import type { Box3, Group } from 'three';

type Numeric = number | string;
type SideValues<T> = { back: T; left: T; right: T };
type PartialFields<T> = T extends (infer U)[] ? PartialFields<U>[] :
  T extends object ? { [K in keyof T]?: PartialFields<T[K]> } : T;

export interface HouseFloor {
  style: string;
  material: 'plaster' | 'plaster2' | 'brick' | 'stone';
  height: Numeric;
  overhang: Numeric;
  decor: string;
  decorFill: string;
  decorH: Numeric;
  arches: Numeric;
  archType: string;
  turret: 'none' | 'left' | 'right' | 'both';
  oriel: 'none' | 'left' | 'right' | 'center';
  pentRoof: string;
}

export interface HouseGable {
  shape: string;
  mat: string;
  style: string;
  pitch: Numeric;
  steps: Numeric;
  stepHeight: Numeric;
  tiers: Numeric;
}

export interface HouseConfig {
  version: string;
  rows: Numeric;
  cols: Numeric;
  thick: Numeric;
  floors: HouseFloor[];
  gables: HouseGable[];
  sockel: boolean;
  sockelH: Numeric;
  sockelStyle: string;
  sockelQuader: string;
  ruine: string;
  doorType: string;
  doorFrame: string;
  doorPos: Numeric;
  egCorners: string;
  egCornersSide: string;
  winFrame: boolean;
  hasGable: boolean;
  gableCount: Numeric;
  sideDormerCount: Numeric;
  sideDormerStyle: string;
  sideDormerX: Numeric;
  roofOverhang: Numeric;
  cornice: string;
  corniceH: Numeric;
  hasDormer: boolean;
  dormShape: string;
  dormSteps: Numeric;
  dormStepH: Numeric;
  dormWin: boolean;
  dormStyle: string;
  dormArchCount: Numeric;
  dormArchType: string;
  dormGable: string;
  dormerW: Numeric;
  dormerH: Numeric;
  dormPitch: Numeric;
  dormTiers: Numeric;
  winDens: Numeric;
  winRandom: Numeric;
  winSprossenThick: Numeric;
  winPatternScale: Numeric;
  winStyle: string;
  winSprossen: string;
  winGlass: string;
  winShutters: string;
  winShutterColor: string;
  globalDecor: Numeric;
  decorScheme: string;
  warp: Numeric;
  asym: Numeric;
  turretW: Numeric;
  turretStyle: string;
  turretRoofStyle: string;
  timberPreset: string;
  customTimberColor?: string;
  plasterColor: string;
  plasterColor2: string;
  stoneColor: string;
  turretRoofColor: string;
  gableColor: string;
  turretColor: string;
  dormerColor: string;
  three: {
    depthBays: Numeric;
    infillArt: 'plain' | 'border' | 'cappel' | 'paint';
    roofTileStyle: string;
    roofTileColor: string;
    roofStuhl: string;
    aufschiebling: boolean;
    windrispe: boolean;
    backGableSame: boolean;
    wallStyles: SideValues<string>;
    wallWinDens: SideValues<Numeric>;
    interior: {
      enabled: boolean; floorBoards: boolean; ceiling: string; innerWalls: string;
      stairs: boolean; chimney: boolean; innerPlaster: string;
    };
    cellar: { enabled: boolean; vault: string; windows: boolean };
  };
}

export type HouseInput = PartialFields<HouseConfig> & { kind?: 'house' };

export type FarmKind = 'farmhouse' | 'barn' | 'shed' | 'church';
type FarmWall = 'plaster' | 'brick' | 'stone' | 'boards';
type FarmSide = 'front' | 'right' | 'back' | 'left';
/** Farm buildings keep the names and units of the house settings; footprint and openings are in metres. */
export interface FarmConfig {
  kind: FarmKind;
  seed: number;
  length: Numeric;
  width: Numeric;
  bay: Numeric;
  rails: Numeric;
  thick: Numeric;
  sockel: boolean;
  sockelH: Numeric;
  foundation: Numeric;
  roofOverhang: Numeric;
  verge: Numeric;
  hip: Numeric;
  sag: Numeric;
  /** 0 straight timbers, 1 clearly bowed ones. */
  crook: Numeric;
  /** `modelled` hangs every roof tile by itself, about ten times the triangles. */
  tiles: 'courses' | 'modelled';
  fullFrame: boolean;
  floors: { style: 'skelett' | 'k_streben' | 'hessenmann' | 'andreaskreuz' | 'leer'; material: FarmWall; height: Numeric; overhang: Numeric; joists?: number; clad?: { [side in FarmSide]?: FarmWall } }[];
  /** Right gable first. The pitch of the first entry is used for the roof. */
  gables: { shape: 'sattel' | 'krueppel' | 'pult'; mat: FarmWall; pitch: Numeric; joists?: number }[];
  clad: { [side in FarmSide]?: FarmWall };
  openings: { side?: FarmSide; storey?: number | 'gable'; at?: number; width?: number; height?: number; sill?: number;
    kind?: 'window' | 'door' | 'gate' | 'hatch'; shape?: 'diamond' | 'arch'; parapet?: 'cross'; shutters?: boolean; light?: boolean; plain?: boolean; open?: number | boolean; casing?: number; bars?: 'cross'; finish?: 'trim' | 'timber' | 'metal' | 'paint' }[];
  /** Measured framing of one wall in metres: posts and braces from the wall centre, heights from the floor of the storey. */
  frames: { side?: FarmSide; storey?: number | 'gable'; posts?: (number | [u: number, from: number, to: number])[]; rails?: (number | [v: number, from: number, to: number])[]; braces?: [u0: number, v0: number, u1: number, v1: number][]; below?: { v: number; wall: 'plaster' | 'brick' | 'stone' } }[];
  canopies: { side?: FarmSide; at?: number; width?: number; depth?: number; y?: number; pitch?: number; cover?: 'tiles' | 'boards' }[];
  /** Weatherboards across boarded walls, `y` in metres above the ground. */
  ledges: { side?: FarmSide; y: number }[];
  chimneys: { at: number; offset?: number; height?: number }[];
  turret: { at?: number; size?: number; height?: number; spire?: number; shape?: 'square' | 'octagon'; material?: 'slate' | 'boards' | 'plaster'; cross?: boolean } | null;
  timberPreset: string;
  customTimberColor: string;
  plasterColor: string;
  stoneColor: string;
  brickColor: string;
  boardColor: string;
  winShutterColor: string;
  frameColor: string;
  three: { roofTileColor: string };
}
export type FarmInput = { kind: FarmKind } & PartialFields<Omit<FarmConfig, 'kind'>>;
export interface FarmPlan extends Omit<HousePlan, 'config'> { config: FarmConfig; farm: object }
/** `group` holds one named group per part: roof, rafters, frame, infill, openings, plinth, ... */
export interface FarmPreview extends Omit<HousePreview, 'plan'> { plan: FarmPlan }
export interface HousePlan {
  config: HouseConfig;
  dimensions: {
    cols: number; depthBays: number; bayW: number; timber: number;
    width: number; depth: number; sockelH: number;
    floors: { h: number; overhang: number; joistGap: number }[];
  };
  levels: { floorIdx: number; wallY: number; floorY: number; width: number; depth: number; attic?: boolean }[];
  changes: string[];
  issues: string[];
}

export interface HousePreview {
  group: Group;
  plan: HousePlan;
  bounds: Box3;
  stats: { sourceMeshes: number; meshes: number; triangles: number; materials: number; resurfacedMeshes: number };
  readonly mode: 'preview';
  readonly exportable: false;
  issues: string[];
  setTimberColor(hex?: string | null): void;
  dispose(): void;
}

export function createHouseConfig(input: FarmInput): FarmConfig;
export function createHouseConfig(input?: HouseInput): HouseConfig;
export function exampleHouse(name: 'muehlbach' | 'giebelhaus' | 'eckhaus'): HouseConfig;
export function planHouse(input: FarmInput): FarmPlan;
export function planHouse(input?: HouseInput): HousePlan;
export function buildHouse(input: FarmInput, options?: { mode?: 'preview'; detail?: 'street' | 'close' }): FarmPreview;
export function buildHouse(input?: HouseInput, options?: { mode?: 'preview'; detail?: 'street' | 'close' }): HousePreview;
