<h1 align="center">Fachwerk3D</h1>
<p align="center">Procedural half-timbered houses for <strong>Three.js</strong> · WebGL 2</p>

<p align="center">
  <a href="https://maxliebscher.github.io/Fachwerk3D/"><img src="open-demo.svg" width="328" alt="Launch live demo"></a>
</p>

<p align="center">
  <a href="https://maxliebscher.github.io/Fachwerk3D/?house=muehlbach"><picture>
    <source media="(prefers-reduced-motion: reduce)" srcset="docs/media/street.webp">
    <img src="docs/media/house-loop.gif" width="640" alt="A slow orbit around a cross gable, Millbrook’s green timber tower and a stepped brick gable, rendered in Three.js">
  </picture></a>
</p>

<p align="center">
  <a href="https://maxliebscher.github.io/Fachwerk3D/">Live demo</a> ·
  <a href="https://maxliebscher.github.io/Fachwerk3D/?lang=de" lang="de">Deutsche Demo</a> ·
  <a href="#seven-houses">Seven houses</a> ·
  <a href="#quick-start">Quick start</a> ·
  <a href="#house-api">House API</a> ·
  <a href="#run-locally">Run locally</a> ·
  <a href="LICENSE">MIT license</a>
</p>

Open [Millbrook](https://maxliebscher.github.io/Fachwerk3D/?house=muehlbach) and look up past the bay window. A painted flower sits just below the ridge. Switch the frame from green to dark oak, then turn the corner to see how the braces wrap around the tower.

Fachwerk3D builds a house from one editable configuration. Choose the number of storeys and bays, set the overhangs and add a tower or projecting window. The generator produces the frame, infill, openings, floors and roof as a Three.js group you can place in your scene.

## Seven houses

Select any picture to open that house. Drag to orbit, scroll or pinch to zoom, and press the crosshair to reset the view. The four finish buttons change the timber without moving the camera. **EN** and **DE** switch languages.

<p align="center">
  <a href="https://maxliebscher.github.io/Fachwerk3D/?house=muehlbach"><img src="docs/media/millbrook.webp" width="49%" alt="Millbrook with a right-hand tower, a green frame and painted infill"></a>
  <a href="https://maxliebscher.github.io/Fachwerk3D/?house=giebelhaus"><img src="docs/media/red-gable.webp" width="49%" alt="Red gable with a left-hand tower and a wider facade"></a>
</p>

**Two corner towers.** [Millbrook](https://maxliebscher.github.io/Fachwerk3D/?house=muehlbach) has six bays across the front and diamond glazing. [Red gable](https://maxliebscher.github.io/Fachwerk3D/?house=giebelhaus) adds a seventh bay and moves the tower to the left. Both have a projecting window above the street.

<p align="center">
  <a href="https://maxliebscher.github.io/Fachwerk3D/?house=eckhaus"><img src="docs/media/corner-house.webp" width="32%" alt="Corner house on a square footprint"></a>
  <a href="https://maxliebscher.github.io/Fachwerk3D/?house=zwerchhaus"><img src="docs/media/cross-gable.webp" width="32%" alt="Cross gable with a tall upper window and red tile roof"></a>
  <a href="https://maxliebscher.github.io/Fachwerk3D/?house=stadt"><img src="docs/media/townhouse.webp" width="32%" alt="Townhouse with a projecting upper storey and crossed braces"></a>
</p>

**From plan to roofline.** The [corner house](https://maxliebscher.github.io/Fachwerk3D/?house=eckhaus) has a deeper, square plan. A second gable rises above the central windows of the [cross gable](https://maxliebscher.github.io/Fachwerk3D/?house=zwerchhaus). In the [townhouse](https://maxliebscher.github.io/Fachwerk3D/?house=stadt), the upper storey extends over the entrance.

<p align="center">
  <a href="https://maxliebscher.github.io/Fachwerk3D/?house=schmal"><img src="docs/media/narrow-gable.webp" width="49%" alt="Three-bay house with a red frame and slate roof"></a>
  <a href="https://maxliebscher.github.io/Fachwerk3D/?house=staffel"><img src="docs/media/stepped-gable.webp" width="49%" alt="Stepped brick gable above a timber storey and stone ground floor"></a>
</p>

**Slate and brick.** Follow the pitched roof down to the eaves on the [narrow gable](https://maxliebscher.github.io/Fachwerk3D/?house=schmal). Then turn the [stepped gable](https://maxliebscher.github.io/Fachwerk3D/?house=staffel) sideways to see the tiled roof behind the brickwork.

## Quick start

The [live demo](https://maxliebscher.github.io/Fachwerk3D/) runs without installation. To try the generator in a Three.js project, [download the source](https://github.com/maxliebscher/Fachwerk3D/archive/refs/heads/main.zip) and copy [dist/fachwerk3d.js](dist/fachwerk3d.js) beside your scene module. Use Three.js `0.185.1` with its addons. [index.html](index.html) shows the import map and a complete viewer.

With a scene, camera and renderer in place, start from Millbrook and move the tower to the other side.

```js
import { exampleHouse, planHouse, buildHouse } from './fachwerk3d.js';

const design = exampleHouse('muehlbach');
design.floors[1].turret = 'left';
design.three.infillArt = 'border';

const plan = planHouse(design);
console.log(plan.dimensions.width, plan.levels, plan.changes);

const house = buildHouse(design, { detail: 'close' });
scene.add(house.group);
renderer.render(scene, camera);
```

To design a smaller house, specify each storey in order from the ground up.

```js
const townhouse = buildHouse({
  cols: 5,
  floors: [{ style: 'skelett' }, { style: 'andreaskreuz', overhang: 20 }],
  three: { depthBays: 4, infillArt: 'border' }
});
```

Use `house.setTimberColor('#893a2c')` to repaint the frame. Pass `null` to restore the original finish. Redraw your scene after either change. Call `house.dispose()` when the house leaves the scene.

## House API

| Function | Result |
| --- | --- |
| `exampleHouse(name)` | A fresh design for `muehlbach`, `giebelhaus` or `eckhaus`. The [demo source](index.html) includes the four other designs. |
| `createHouseConfig(overrides?)` | Plain editable data with defaults. The floor and gable lists set their own counts unless you provide counts explicitly. |
| `planHouse(config?)` | Normalized configuration, metric dimensions, levels, rule adjustments and open planning issues. Runs in a browser or Node.js. |
| `buildHouse(config?, options?)` | A Three.js group, the plan, local `Box3` bounds, geometry counts, issues, finish controls and a disposal method. |

**Placement.** One unit is one metre. Y points up and the front gable faces +Z. Position and rotate the complete group. The display copy batches compatible opaque meshes and separates coincident surfaces. `stats.sourceMeshes` counts the original visible parts, `stats.meshes` the displayed meshes and `stats.triangles` their triangles.

**Surface detail.** The default `detail: 'street'` samples masonry and steps more sparsely. Use `detail: 'close'` near an entrance. Both settings keep the material maps, door fittings and layout. Finishes require Canvas 2D. Painted panels need a browser document. In a worker, use `OffscreenCanvas` with `three.infillArt: 'plain'`.

**Lifetime.** Colours belong to each house. Textures and some materials are shared until the last house using them is disposed. The generator keeps a bounded CPU cache of up to 4,000 reusable box shapes. Your application owns any materials or children it adds. See [the TypeScript declarations](index.d.ts) for the full interface.

**Scope.** This is a visual preview. Builds return `mode: 'preview'` and `exportable: false`. There is no GLB export in this package. The patterns interpret historical examples. Dimensions, joints and routes are modelling assumptions without structural certification.

## Farm buildings

`kind` turns the same three functions to village buildings: `'farmhouse'`, `'barn'`, `'shed'` or `'church'`. Behind it is a lighter construction. Timbers are clean beams that meet at their axes, without joints, stairs or interiors. Open [rural.html](rural.html) to look at the presets.

```js
const barn = buildHouse({ kind: 'barn', length: 14, width: 9, timberPreset: 'default',
  floors: [{ style: 'k_streben', material: 'plaster', height: '3.5' }], gables: [{ pitch: '1.1', mat: 'boards' }] });
barn.group.getObjectByName('roof').visible = false;
```

`floors`, `gables`, `thick`, `sockelH`, `roofOverhang`, `timberPreset`, `plasterColor` and `three.roofTileColor` mean the same as for a town house. Wall styles are `skelett`, `k_streben`, `hessenmann`, `andreaskreuz` and `leer`. Footprint, `bay` and `openings` are in metres: an opening has a `side`, a `storey` (or `'gable'`), a distance `at` from the wall centre, `width`, `height` and `sill`. Values that cannot be drawn cleanly throw a `RangeError`. The ridge runs along X and the front faces +Z.

`gables: [{ shape: 'pult' }]` gives a pent roof with a single slope that falls towards the front, for lean-tos and small stables. A floor takes its own `clad`, such as `{ right: 'boards' }`, to board one side of a single storey. A canopy takes a `pitch`, the fall per metre of depth. A ground-floor door takes `steps: 'left' | 'right'` for a narrow landing with the steps along the wall, the way they are built where a yard is tight. `ledges: [{ side: 'right', y: 3.4 }]` lays a weatherboard across a boarded wall. An opening with `parapet: 'cross'` gets a small St Andrew's cross in the panel below its sill.

`frames` sets the timbers of one wall one by one, for buildings that are measured or read off a photograph. Heights count from the floor of the storey, positions from the wall centre:

```js
frames: [{ side: 'front', storey: 0, posts: [-3.4, -2.5, .35, [3.4, 1.1, 2.2]], rails: [1.1, [1.9, -2.5, .35]], braces: [[4.1, 1.6, 3.4, .1]], below: { v: 1.1, wall: 'stone' } }]
```

A post or rail given as three numbers covers only a part of the wall. `below` fills the panels under a height with another material. `joists` on a storey or gable shows the joist heads below its sill, in metres. `crook` bends the timbers a little. `tiles: 'modelled'` hangs every roof tile by itself, with bedded ridge tiles. It costs about 90,000 triangles for a farmhouse. Windows take a `casing` (a wide surround), `bars: 'cross'` and a `finish`. A door with `open: true` has one of its two leaves swung in. A gate takes `open` for both leaves or `open: [0, .9]` for the left and the right one, and `braced: true` for a diagonal batten on each leaf. Behind a gate with `open` lies a threshing floor with hay bays and a ladder.

The group holds one named group per part: `roof`, `rafters`, `frame`, `infill`, `openings`, `plinth` and so on. With `fullFrame: true` the hidden rafters, laths and tie beams are built too, so a building can be taken apart step by step. `createFarmGeometry` and `createFarmMaterials` from `fachwerk3d/rural` serve hosts that merge or instance many buildings.

The materials add what shows from one to three metres away: fibres and drying cracks in the timber, rubble that stands out of its mortar, sand and hairline cracks in the plaster, panes with a sky and a room behind them. It is gone before it could shimmer. Hosts can chain their own `onBeforeCompile` as long as they call the existing one. Plaster geometry carries one more attribute, `edge`: how close a point is to the timbers around it.

## Run locally

Serve the repository root over HTTP and open the address printed by the server.

```sh
npx serve .
```

The static demo includes its browser dependencies and runs without a CDN. It redraws on demand, capped at 30 fps. To change the generator and rebuild the module, run the following in the repository root.

```sh
npm install
npm test
```

Set `PLAYWRIGHT_MODULE` to a local Playwright ESM entry for the browser checks. Set `CHROMIUM_PATH` to use a custom Chromium executable. Run `npm pack` to create a local package for another project.

## License

[MIT](LICENSE) · [Source and dependency notices](LICENSES.md) · [Three.js license](vendor/three/LICENSE)
