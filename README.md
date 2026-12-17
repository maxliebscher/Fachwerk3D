<h1 align="center">Fachwerk3D</h1>
<p align="center">Procedural half-timbered houses for <strong>Three.js</strong> · WebGL 2 preview</p>

<p align="center">
  <a href="./index.html?lang=en"><img src="open-demo.svg" width="328" alt="Open the house demo"></a>
</p>

<p align="center">
  <a href="./index.html?house=muehlbach&amp;lang=en"><img src="houses.webp" width="100%" alt="Beside a millstream, timber frames rise around a tower and a bay window. Painted panels and tiled roofs complete the square at dusk."></a>
</p>

<p align="center">
  <a href="./index.html?house=muehlbach&amp;lang=en">Millbrook</a> ·
  <a href="./index.html?house=giebelhaus&amp;lang=en">Red gable house</a> ·
  <a href="./index.html?house=zwerchhaus&amp;lang=en">Cross gable</a> ·
  <a href="#quick-start">Quick start</a> ·
  <a href="#house-api">House API</a> ·
  <a href="#local-use">Run locally</a> ·
  <a href="LICENSE">MIT license</a>
</p>

Start with a narrow street frontage. Add a storey, project a bay window over the door and move the tower to the other corner. Fachwerk3D builds the timbers, infill, windows, floors and roof from one editable configuration. Each call returns a Three.js group you can place in your own scene.

The film shows the generator houses in a custom village scene. The package supplies the houses. The water, planting, stage lighting, props and construction sequence belong to the film.

## Seven houses

Choose a house with the seven illustrated buttons in the [demo](./index.html?lang=en). Switch between English and German with **EN** and **DE**. Try the four timber finishes. Drag to orbit, scroll or pinch to zoom, and use the crosshair to return to the opening view. Switching the finish keeps your current angle and zoom.

| Design | Look for |
| --- | --- |
| [Millbrook](./index.html?house=muehlbach&lang=en) | A right-hand tower, a bay window, diamond glazing and painted panels |
| [Red gable house](./index.html?house=giebelhaus&lang=en) | A wider seven-bay front with the tower on the left |
| [Corner house](./index.html?house=eckhaus&lang=en) | A square six-by-six plan with a corner tower |
| [Cross gable](./index.html?house=zwerchhaus&lang=en) | A narrower projecting gable with its own tiled roof |
| [Townhouse](./index.html?house=stadt&lang=en) | Two storeys, an overhang and crossed braces |
| [Narrow gable house](./index.html?house=schmal&lang=en) | Three bays under a slate roof |
| [Stepped gable](./index.html?house=staffel&lang=en) | A stone ground floor and a stepped brick gable |

## Quick start

To view the seven houses, serve the repository folder with any static HTTP server. The demo already contains its browser dependencies. To make changes to the generator, rebuild it first.

```sh
npm install
npm run build
npx serve .
```

Open the local address printed by the server. To use the library in another Three.js project, run `npm pack` in the repository and install the generated file from that project.

```sh
npm install ./fachwerk3d-0.1.0-preview.1.tgz
```

With a Three.js scene, camera and renderer in place, start from the house in the film.

```js
import { exampleHouse, planHouse, buildHouse } from 'fachwerk3d';

const design = exampleHouse('muehlbach');
design.floors[1].turret = 'left';
design.three.infillArt = 'border';

const plan = planHouse(design);
console.log(plan.dimensions.width, plan.levels, plan.changes);

const house = buildHouse(design, { detail: 'close' });
scene.add(house.group);
renderer.render(scene, camera);
console.log(house.issues);

// When the house leaves the scene
house.dispose();
```

Or describe a house from scratch. Setting the floor list also sets the storey count.

```js
const townhouse = buildHouse({
  cols: 5,
  floors: [{ style: 'skelett' }, { style: 'andreaskreuz', overhang: 20 }],
  three: { depthBays: 4, infillArt: 'border' }
});
```

## House API

- `exampleHouse(name)` returns a fresh configuration for `muehlbach`, `giebelhaus` or `eckhaus`. The film and the editor share these designs.
- `createHouseConfig(overrides?)` fills in the generator's defaults and returns fresh JSON data. `floors` and `gables` set their respective counts when the overrides omit those counts. The model accepts editor saves, including legacy numeric strings. Camera and editor state are discarded.
- `planHouse(config?)` runs in a browser or Node. It returns the normalized configuration, metric dimensions, floor and attic levels, rule adjustments and open planning issues. Identical input yields identical JSON.
- `buildHouse(config?, options?)` synchronously returns a Three.js `Group`, the same plan, model-local `Box3` bounds, geometry counts and runtime issues. Y is up, the front gable faces +Z, and one unit represents one metre. The tested peer is Three.js 0.185.1.
- The group represents the assembled exterior and interior in their original positions. Coincident faces are partitioned on the display copy. Compatible opaque meshes share batches. The complete model is intended to move as one object. `stats.sourceMeshes` counts the original visible parts, `stats.meshes` counts the displayed meshes and `stats.triangles` counts their triangle primitives.
- Every result has `mode === 'preview'` and `exportable === false`. Planning issues describe the layout. Runtime issues add findings from the emitted model. Even an empty issue list leaves the construction and export gates closed.
- The default `detail: 'street'` samples masonry and steps more sparsely for the surrounding buildings. Use `detail: 'close'` for the entrance at walking distance. Both use the same material maps, door fittings and layout. The extra relief belongs to the preview.
- The procedural finishes require Canvas 2D. Painted infill needs a browser document. In a worker, use `OffscreenCanvas` with `three.infillArt: 'plain'`. Choose matching Three.js type declarations in TypeScript projects.
- `house.setTimberColor('#893a2c')` changes the frame finish on this house only. It keeps the geometry, material maps, painted motifs and glazing. Pass `null` to restore the original finish. To save a new base colour, set `timberPreset: 'custom'` and `customTimberColor` in the input design.
- `dispose()` detaches the group and releases its captured resources. Other live houses can continue using shared finishes. The last handle releases the shared GPU resources. The generator retains a bounded CPU cache of up to 4,000 reusable box shapes. Treat package materials and textures as shared. The host owns any materials or children it adds.

The patterns interpret historical examples. Dimensions, joints and routes are modelling assumptions. This preview provides no structural certification or construction drawings.

## Local use

This standalone preview is generated from the same model as the editor. Its readable modules live under `src/`. The two top-level JavaScript files define the public API and assemble the display meshes. The local source tree includes the preview's reachable modules and excludes the native machining pipeline, editor and film.

Install dependencies with `npm install`. Run `npm test` to rebuild and check the package. For browser checks, set `PLAYWRIGHT_MODULE` to a local Playwright ESM entry and optionally set `CHROMIUM_PATH`.

Serve this directory over HTTP and open `index.html` for the seven interactive houses. The included browser demo runs without a CDN. It opens in English and the DE button switches to German. The example redraws on demand, capped at 30 fps. Use `npm pack` for the local consumer archive. The first public release remains manual.
