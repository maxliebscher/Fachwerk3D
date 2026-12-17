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

export type HouseInput = PartialFields<HouseConfig>;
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

export function createHouseConfig(input?: HouseInput): HouseConfig;
export function exampleHouse(name: 'muehlbach' | 'giebelhaus' | 'eckhaus'): HouseConfig;
export function planHouse(input?: HouseInput): HousePlan;
export function buildHouse(input?: HouseInput, options?: { mode?: 'preview'; detail?: 'street' | 'close' }): HousePreview;
