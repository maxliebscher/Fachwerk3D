import assert from 'node:assert/strict';
import http from 'node:http';
import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import test from 'node:test';
import { createHouseConfig, planHouse, buildHouse, exampleHouse } from 'fachwerk3d';

const here = path.dirname(fileURLToPath(import.meta.url));

test('planning is deterministic, independent of input and usable without a canvas', () => {
  const input = { cols: 5, floors: [{ material: 'stone', style: 'andreaskreuz' }], three: { depthBays: 4 } };
  const saved = JSON.stringify(input);
  const first = planHouse(input);
  assert.equal(first.dimensions.width, 5 * 1.15);
  assert.equal(first.dimensions.depth, 4 * 1.15);
  assert.equal(first.dimensions.floors.length, 1);
  assert.equal(first.config.floors[0].style, 'skelett');
  assert.ok(first.changes.length);
  assert.deepEqual(first, planHouse(JSON.parse(saved)));
  assert.equal(saved, JSON.stringify(input));
  assert.deepEqual(planHouse(), planHouse(createHouseConfig()));
  const mill = exampleHouse('muehlbach');
  assert.equal(mill.floors[1].oriel, 'center');
  mill.floors[1].turret = 'left';
  assert.equal(exampleHouse('muehlbach').floors[1].turret, 'right');
  assert.equal(exampleHouse('giebelhaus').floors[1].turret, 'left');
  assert.equal(planHouse(exampleHouse('eckhaus')).dimensions.depthBays, 6);
  assert.throws(() => exampleHouse('unknown'));
  first.config.floors[0].material = 'brick';
  assert.equal(planHouse(input).config.floors[0].material, 'stone');
  const legacy = createHouseConfig({ ...input, cam: { x: 10 }, __noBatch: true, three: { view: { hideRoof: true } } });
  assert.ok(!('cam' in legacy) && !('__noBatch' in legacy) && !('view' in legacy.three));
  assert.ok(planHouse({ three: { interior: { enabled: false } } }).issues.length);
});

test('bad inputs fail before geometry generation', () => {
  assert.throws(() => planHouse({ rows: 1e20 }), RangeError);
  assert.throws(() => planHouse({ cols: 'not a number' }), TypeError);
  assert.throws(() => planHouse({ winPatternScale: 0 }), RangeError);
  assert.throws(() => planHouse({ gables: [{ tiers: 1e9 }] }), RangeError);
  assert.throws(() => planHouse({ three: { cellar: null } }), TypeError);
  assert.throws(() => buildHouse({}, { mode: 'verified' }), /preview/);
  assert.throws(() => buildHouse({}, { mode: 'preview', exportable: true }), /preview/);
  assert.throws(() => buildHouse({}, { detail: 'invalid' }), /detail/);
  assert.throws(() => buildHouse(), /Canvas/);
});

test('private ESM bundles use the host Three.js peer', async () => {
  const pkg = JSON.parse(await readFile(path.join(here, 'package.json'), 'utf8'));
  assert.equal(pkg.private, true);
  assert.equal(pkg.license, 'MIT');
  const notice = await readFile(path.join(here, 'LICENSE'), 'utf8');
  assert.match(notice, /MIT License[\s\S]*Maximilian Liebscher \(FassadenSchmied\)/);
  assert.equal(pkg.exports['.'].import, './dist/fachwerk3d.js');
  assert.deepEqual(Object.keys(await import('fachwerk3d')).sort(), ['buildHouse', 'createHouseConfig', 'exampleHouse', 'planHouse']);
});

const playwrightModule = process.env.PLAYWRIGHT_MODULE;
test('browser renders three configurations and releases GPU resources across live houses',
  { skip: !playwrightModule && 'set PLAYWRIGHT_MODULE to run the browser checks', timeout: 180_000 }, async () => {
    const chromiumModule = path.isAbsolute(playwrightModule) ? pathToFileURL(playwrightModule).href : playwrightModule;
    const { chromium } = await import(chromiumModule);
    const root = here;
    const probe = '<script type="importmap">{"imports":{"three":"/vendor/three/three.module.min.js","three/addons/":"/vendor/three/addons/","fachwerk3d":"/dist/fachwerk3d.js"}}</script>';
    const server = http.createServer(async (req, res) => {
      try {
        const pathname = new URL(req.url, 'http://localhost').pathname;
        if (pathname === '/probe') {
          res.setHeader('content-type', 'text/html');
          return res.end(probe);
        }
        if (!(pathname.startsWith('/vendor/three/') || ['/dist/fachwerk3d.js', '/index.html'].includes(pathname))) {
          res.writeHead(404);
          return res.end();
        }
        res.setHeader('content-type', pathname.endsWith('.html') ? 'text/html' : 'text/javascript');
        res.end(await readFile(path.join(root, pathname)));
      } catch {
        res.writeHead(404);
        res.end();
      }
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const base = `http://127.0.0.1:${server.address().port}`;
    let browser;
    try {
      browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--enable-unsafe-swiftshader'] });
      const page = await browser.newPage({ viewport: { width: 820, height: 600 }, deviceScaleFactor: 1 });
      const errors = [], outsideRequests = [];
      page.on('pageerror', e => errors.push(e.message));
      page.on('console', m => { if (m.type() === 'error' && /shader|WebGL/i.test(m.text())) errors.push(m.text()); });
      page.on('request', r => { if (!r.url().startsWith(base + '/')) outsideRequests.push(r.url()); });
      await page.goto(base + '/index.html');
      assert.equal(await page.locator('html').getAttribute('lang'), 'en');
      const designs = page.locator('#designs button');
      assert.equal(await designs.count(), 7);
      for (let i = 0; i < 3; i++) {
        if (i) await designs.nth(i).click();
        await page.waitForFunction(() => document.querySelector('#view.ready') &&
          document.querySelector('main').getAttribute('aria-busy') === 'false', undefined, { timeout: 60_000 });
        assert.equal(await designs.nth(i).getAttribute('aria-pressed'), 'true');
        assert.match(await page.locator('output').textContent(), /parts/, `Example ${i + 1}; ${errors.join(', ')}`);
      }
      await page.locator('#language [value=de]').click();
      assert.equal(await page.locator('html').getAttribute('lang'), 'de');
      assert.match(await page.locator('output').textContent(), /Quellteile/);
      assert.equal(await designs.nth(2).getAttribute('aria-pressed'), 'true');
      await page.goto(base + '/probe');
      const result = await page.evaluate(async () => {
        const T = await import('three'), { buildHouse, planHouse } = await import('fachwerk3d');
        const a = buildHouse({ cols: 5, three: { depthBays: 4, infillArt: 'border' } });
        const config = { cols: 3, rows: 1, three: { infillArt: 'plain' } };
        const b = buildHouse(config);
        const scene = new T.Scene(), camera = new T.PerspectiveCamera(42, 1, .1, 150);
        const renderer = new T.WebGLRenderer({ preserveDrawingBuffer: true });
        renderer.setSize(240, 240);
        scene.add(new T.HemisphereLight(0xffefd7, 0x777777, 2));
        camera.position.set(12, 9, 17);
        camera.lookAt(b.bounds.getCenter(new T.Vector3()));
        // Three initializes its renderer-owned DFG lookup texture on the first
        // PBR draw. Measure that host baseline before adding either house.
        const fixture = new T.Mesh(new T.BoxGeometry(), new T.MeshStandardMaterial());
        scene.add(fixture);
        renderer.render(scene, camera);
        scene.remove(fixture);
        fixture.geometry.dispose();
        fixture.material.dispose();
        const baseline = { ...renderer.info.memory };
        scene.add(a.group, b.group);
        renderer.render(scene, camera);
        a.group.visible = false;
        const pixels = () => {
          renderer.render(scene, camera);
          const gl = renderer.getContext(), data = new Uint8Array(240 * 240 * 4);
          gl.readPixels(0, 0, 240, 240, gl.RGBA, gl.UNSIGNED_BYTE, data);
          return data;
        };
        const before = pixels(), afterDisposal = [];
        const timber = house => house.group.children.flatMap(m => [m.material].flat())
          .filter(m => m.userData.materialRole === 'timber');
        const tints = house => timber(house).map(m => m.color.getHex()).join(',');
        const tintA = tints(a), tintB = tints(b), geos = a.group.children.map(m => m.geometry);
        a.setTimberColor('#893a2c');
        if (!tintA || !tintB || tints(a) === tintA || tints(b) !== tintB ||
            geos.some((g, i) => a.group.children[i].geometry !== g)) throw Error('Finish changed the wrong resource');
        a.setTimberColor(null);
        if (tints(a) !== tintA) throw Error('Could not restore the original finish');
        const sharedWithB = new Set();
        for (const mesh of b.group.children) {
          sharedWithB.add(mesh.geometry);
          for (const mat of [mesh.material].flat()) {
            sharedWithB.add(mat);
            for (const v of Object.values(mat)) if (v?.isTexture) sharedWithB.add(v);
          }
        }
        const observe = e => afterDisposal.push(e.target.uuid);
        for (const r of sharedWithB) r.addEventListener('dispose', observe);
        a.dispose();
        a.dispose();
        const after = pixels();
        for (const r of sharedWithB) r.removeEventListener('dispose', observe);
        const report = { peer: b.group instanceof T.Group, bounds: b.bounds instanceof T.Box3,
          plan: JSON.stringify(b.plan) === JSON.stringify(planHouse(config)),
          exportable: b.exportable, mode: b.mode, stats: b.stats, stillLive: before.every((v, i) => v === after[i]),
          visiblePixels: before.filter((v, i) => i % 4 === 0 && v !== 0).length,
          sharedDisposals: afterDisposal.length, baseline };
        b.dispose();
        renderer.render(scene, camera);
        report.remaining = { ...renderer.info.memory };
        renderer.dispose();
        return report;
      });
      assert.deepEqual(outsideRequests, []);
      assert.deepEqual(errors, []);
      assert.ok(result.peer && result.bounds && result.plan && result.stillLive && result.visiblePixels > 100);
      assert.ok(result.stats.meshes < result.stats.sourceMeshes && result.stats.triangles > 0);
      assert.equal(result.sharedDisposals, 0);
      assert.equal(result.exportable, false);
      assert.equal(result.mode, 'preview');
      assert.deepEqual(result.remaining, result.baseline);
    } finally {
      await browser?.close();
      server.closeAllConnections();
      await new Promise(resolve => server.close(resolve));
    }
  });
