// Fixed starting points taken from central German farm buildings of the 18th and 19th century.
const base = { seed: 1, detail: 'near', bay: 1.35, rails: 1, timber: .2, fill: 'infill', braces: 'man', eaves: .45, verge: .25, hip: 0, sag: .06, plinth: .45, foundation: .6, chimneys: [], openings: [] };
const row = (side, storey, at, more = {}) => at.map(x => ({ side, storey, at: x, ...more }));

export const ruralPresets = {
  farmhouse: {
    ...base, length: 12.5, width: 8.6, pitch: 50, storeys: [{ height: 2.45 }, { height: 2.35, jetty: .12 }], chimneys: [{ at: -.6, offset: .5 }],
    openings: [
      { kind: 'door', at: .4, width: 1.1, height: 2.12, sill: 0, light: true },
      ...row('front', 0, [-4.75, -2.9, 2.75, 4.75], { shutters: true }), ...row('front', 1, [-4.75, -2.9, .4, 2.75, 4.75]),
      ...row('right', 0, [-2.4, 0, 2.4], { shutters: true }), ...row('right', 1, [-2.4, 0, 2.4]), ...row('right', 'gable', [-.95, .95], { width: .62, height: .85, sill: 1.05 }),
      ...row('left', 0, [-2, 1.5]), ...row('left', 1, [-2, 1.5]), ...row('back', 0, [-3.8, 3.6]), ...row('back', 1, [-3.8, 0, 3.6])
    ]
  }
};
