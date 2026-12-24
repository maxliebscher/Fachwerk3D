// Fixed starting points taken from central German farm buildings of the 18th and 19th century.
const base = { seed: 1, bay: 1.35, rails: 1, thick: '12', sockel: true, sockelH: '40', foundation: .6, roofOverhang: '40', verge: .25, hip: .3, sag: .06, clad: {}, chimneys: [], canopies: [], openings: [], turret: null, fullFrame: false };
const floor = (height, style = 'hessenmann', more = {}) => ({ style, material: 'plaster', height, overhang: '0', ...more });
const gable = (pitch, mat = 'plaster') => ({ shape: 'sattel', mat, pitch });
const row = (side, storey, at, more = {}) => at.map(x => ({ side, storey, at: x, ...more }));

export const farmPresets = {
  farmhouse: {
    ...base, length: 12.5, width: 8.6, gables: [gable('1.19')], floors: [floor('2.13'), floor('2.04', 'hessenmann', { overhang: '10' })], chimneys: [{ at: -.6, offset: .5 }],
    openings: [
      { kind: 'door', at: .4, width: 1.1, height: 2.12, sill: 0, light: true },
      ...row('front', 0, [-4.75, -2.9, 2.75, 4.75], { shutters: true }), ...row('front', 1, [-4.75, -2.9, .4, 2.75, 4.75]),
      ...row('right', 0, [-2.4, 0, 2.4], { shutters: true }), ...row('right', 1, [-2.4, 0, 2.4]), ...row('right', 'gable', [-.95, .95], { width: .62, height: .85, sill: 1.05 }),
      ...row('left', 0, [-2, 1.5]), ...row('left', 1, [-2, 1.5]), ...row('back', 0, [-3.8, 3.6]), ...row('back', 1, [-3.8, 0, 3.6])
    ]
  },
  barn: {
    ...base, length: 14, width: 9, bay: 1.75, rails: 2, thick: '13', sockelH: '30', roofOverhang: '48', sag: .14,
    floors: [floor('3.57', 'k_streben')], gables: [gable('1.11', 'boards'), gable('1.11')],
    openings: [
      { kind: 'gate', at: -.8, width: 3.5, height: 3.5, sill: 0, open: .55 }, { kind: 'door', at: 4.2, width: 1.05, height: 1.95, sill: 0, plain: true },
      { kind: 'hatch', at: -4.8, width: .9, height: .9, sill: 2.6 }, { kind: 'gate', side: 'back', at: .8, width: 3.5, height: 3.5, sill: 0 },
      { kind: 'hatch', side: 'right', storey: 'gable', width: 1, height: 1.2, sill: .9 }, { kind: 'hatch', side: 'left', storey: 'gable', width: 1, height: 1.2, sill: 1.1 }
    ]
  },
  shed: {
    ...base, length: 7.5, width: 5.2, bay: 1.4, thick: '10', sockelH: '26', roofOverhang: '35', sag: .09,
    floors: [floor('2.05', 'k_streben')], gables: [gable('.93', 'boards')], clad: { left: 'boards' },
    openings: [
      { kind: 'door', at: -1.9, width: 1, height: 1.9, sill: 0, plain: true }, { kind: 'door', at: 1.7, width: 1, height: 1.9, sill: 0, plain: true },
      { kind: 'window', at: 0, width: .55, height: .5, sill: 1.2 }, { kind: 'hatch', side: 'right', storey: 'gable', width: .85, height: .95, sill: .35 }, { kind: 'window', side: 'back', at: 1, width: .55, height: .5, sill: 1.2 }
    ]
  },
  church: {
    ...base, length: 12, width: 7.4, bay: 1.5, rails: 2, sockelH: '52', sag: .03, floors: [floor('3.4')], gables: [gable('1.28')],
    turret: { at: -3.6 },
    openings: [
      { kind: 'door', side: 'left', width: 1.2, height: 2.3, sill: 0 }, ...row('front', 0, [-3.2, 0, 3.2], { width: .95, height: 1.75, sill: 1.35 }), ...row('back', 0, [-3.2, 0, 3.2], { width: .95, height: 1.75, sill: 1.35 }),
      ...row('right', 0, [-1.7, 1.7], { width: .95, height: 1.75, sill: 1.35 }), { side: 'right', storey: 'gable', width: .55, height: .7, sill: 1.2 }, { side: 'left', storey: 'gable', width: .55, height: .7, sill: 1.2 }
    ]
  }
};
