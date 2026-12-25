// What a finish shows from one to three metres away, added to the standard materials: sand and hairline cracks in the plaster,
// stones that stand out of their joints, end grain, and panes with a sky and a room. Works in metres of the wall. Everything
// fine comes from mipmapped maps or fades with the size of a pixel, so it is gone before it could shimmer.
// Hosts may chain their own `onBeforeCompile`: the usual three.js include markers stay in place.

const NOISE = `
float farmHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float farmNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(farmHash(i), farmHash(i + vec2(1, 0)), f.x), mix(farmHash(i + vec2(0, 1)), farmHash(i + vec2(1)), f.x), f.y); }`;

const GRAIN = `uniform sampler2D farmGrain;`;

const chunks = {
  infill: {
    vertex: ['attribute vec4 edge; varying vec4 vFarmEdge;', 'vFarmEdge = edge;'],
    head: `varying vec4 vFarmEdge; ${NOISE}
      float farmSpall(vec2 m, float rim) { float s = farmNoise(m * 1.7 + 4.) + .34 * farmNoise(m * 6.3); return s < .9 ? 0. : s + .13 * farmNoise(m * 23.) + .02 * farmNoise(m * 71.) + .1 * clamp(rim, 0., 1.) + .1 * smoothstep(1.4, .4, m.y); }`,
    color: `{
      vec2 mx = dFdx(farmM), my = dFdy(farmM); float px = max(length(mx), length(my)), near = 1. - smoothstep(.004, .011, px);
      vec4 sand = texture2D(farmGrain, farmM / .32), net = texture2D(farmGrain, farmM / .85 + .3);
      float rim = max(max(vFarmEdge.x, vFarmEdge.y), max(vFarmEdge.z, vFarmEdge.w)), away = (1. - rim) * .3, uneven = farmNoise(farmM * 31.);
      vec3 c = diffuseColor.rgb * 1.01;
      c *= 1. + (sand.b - .5) * .3; farmBump += (sand.rg - .5) * .85;
      float hair = net.a * smoothstep(.25, .85, rim + (uneven - .5) * .3) + texture2D(farmGrain, farmM / .55 + .7).a * smoothstep(.72, .95, rim) * .7;
      c *= 1. - .42 * min(hair, 1.);
      float open = .0006 + .0032 * uneven * uneven; c *= 1. - .62 * near * step(.0001, rim) * (1. - smoothstep(open, open + px + .0008, away)); // the plaster has shrunk from the beam
      c *= 1. - .1 * smoothstep(.86, 1., rim);
      float low = farmM.y + (farmNoise(farmM * vec2(2.1, .8)) - .5) * .5; c *= mix(vec3(1.), vec3(.86, .82, .74), smoothstep(1.15, .35, low));
      float s = farmSpall(farmM, rim) + (sand.b - .5) * .03, e = max(.012, px * 6.), bare = smoothstep(1.27, 1.27 + e, s);
      if (bare > 0.) {
        float up = smoothstep(1.27, 1.27 + e, farmSpall(farmM + vec2(-.004, .009), rim)), down = smoothstep(1.27, 1.27 + e, farmSpall(farmM - vec2(-.003, .006), rim));
        mat2 lie = mat2(.82, -.57, .57, .82), cross_ = mat2(.45, .89, -.89, .45); vec2 s1 = vec2(.22, 3.6), s2 = vec2(.2, 3.2);
        float straw = max(smoothstep(.58, .68, textureGrad(farmGrain, lie * farmM * s1, lie * mx * s1, lie * my * s1).b), smoothstep(.6, .7, textureGrad(farmGrain, cross_ * farmM * s2 + .4, cross_ * mx * s2, cross_ * my * s2).b)) * near;
        vec3 clay = vec3(.42, .3, .185) * (.72 + .5 * farmNoise(farmM * 19.) + (sand.b - .5) * .7); clay = mix(clay, vec3(.66, .54, .33), straw * .5 * smoothstep(.3, .6, farmNoise(farmM * 43.)));
        clay *= 1. - .5 * near * (1. - up); clay = mix(clay, c * 1.04, near * .45 * (1. - down));
        c = mix(c, clay, bare); farmBump += bare * ((sand.rg - .5) * 1.6 + near * vec2(0., .8 * (1. - down) - .6 * (1. - up)));
      }
      diffuseColor.rgb = c;
    }`
  },
  timber: {
    head: '',
    color: `{
      vec4 fibre = texture2D(farmGrain, farmM * vec2(.08, 4.4)); diffuseColor.rgb *= 1. + (fibre.b - .5) * .6; farmBump.y += (fibre.g - .5) * .8;
      if (farmM.x < -500.) { vec2 q = vec2(farmM.x + 1000., farmM.y) - vec2(.03, -.02); float r = length(q) + (fibre.b - .5) * .004, px = fwidth(r), a = atan(q.y, q.x);
        float ring = sin(r * 1250.) * (1. - smoothstep(.0008, .0025, px)), split = smoothstep(.93, 1., sin(a * 5. + sin(a * 3.) * 2.)) * smoothstep(.012, .04, r);
        diffuseColor.rgb *= (.8 + .13 * ring) * (1. - .55 * split); }
    }`
  },
  stone: {
    head: '',
    color: `{ vec4 g = texture2D(farmGrain, farmM / .27); diffuseColor.rgb *= 1. + (g.b - .5) * .42; farmBump += (g.rg - .5) * .9; }`
  },
  boards: { head: '', color: `{ vec4 g = texture2D(farmGrain, farmM * vec2(.08, 4.4)); diffuseColor.rgb *= 1. + (g.b - .5) * .5; farmBump.y += (g.g - .5) * .8; }` }
};
chunks.paint = { head: '', color: `{ vec4 g = texture2D(farmGrain, farmM * vec2(.1, 5.)); diffuseColor.rgb *= 1. + (g.b - .5) * .16; farmBump.y += (g.g - .5) * .3; }` };

// Joints lie behind the faces: march a short ray into the height field, only where a pixel is finer than the relief.
const RELIEF = `vec2 farmUv = vMapUv; vec2 farmDx = dFdx(vMapUv), farmDy = dFdy(vMapUv);
  { mat3 frame = getTangentFrame(-vViewPosition, normalize(vNormal), vMapUv); vec3 eye = normalize(vViewPosition); float px = max(length(farmDx), length(farmDy)), k = 1. - smoothstep(.0025, .005, px), n = dot(eye, frame[2]);
    if (k > 0. && n > .02) { vec2 run = vec2(dot(eye, frame[0]), dot(eye, frame[1])) / max(n, .3) * FARM_RANGE * k / FARM_SCALE; float lod = log2(px * float(textureSize(map, 0).x)), at = 0., last = 0., gap = 1., before = 1.;
      for (int i = 0; i < 5; i++) { before = gap; gap = 1. - textureLod(map, vMapUv - run * at, lod).a - at; if (gap <= 0.) break; last = at; at += .22; }
      if (gap <= 0.) at = mix(last, at, before / max(1e-4, before - gap)); farmUv = vMapUv - run * at; } }`;

const GLASS = `{
  vec3 eye = normalize(vViewPosition), n = normalize(vNormal), up = normalize((viewMatrix * vec4(0., 1., 0., 0.)).xyz), side = normalize(cross(up, n));
  float facing = max(dot(eye, n), .05), id = floor(vUv.x); vec2 p = vec2(fract(vUv.x), vUv.y), wave = vec2(farmNoise(vUv * vec2(5., 7.) + id), farmNoise(vUv * vec2(6., 5.) + id + 9.)) - .5;
  vec2 lean = vec2(dot(eye, side), dot(eye, up)) / facing;
  // a room behind the pane: pale curtains a hand behind it, dim walls further in
  vec2 cloth = p - lean * vec2(.07, .05), deep = p - lean * .8; float kind = farmHash(vec2(id, 3.)), open = .16 + .2 * farmHash(vec2(id, 7.)), from = min(cloth.x, 1. - cloth.x);
  float drop = kind < .3 ? step(.42, cloth.y) : kind < .75 ? smoothstep(open + .015, open - .015, from - .1 * (1. - cloth.y) * (1. - cloth.y)) : 0.; float fold = .8 + .13 * sin(cloth.x * 83. + sin(cloth.y * 5. + id) * 1.1) + .07 * sin(cloth.x * 211. + id);
  vec3 room = diffuseColor.rgb * (.35 + .9 * smoothstep(1.1, .1, abs(deep.x - .5) * 1.6 + abs(deep.y - .35)));
  diffuseColor.rgb = mix(room, vec3(.3, .29, .265) * fold, drop * .4 * step(0., cloth.x) * step(cloth.x, 1.));
  // old panes are never flat, so the picture in them breaks
  #ifndef USE_ENVMAP
  vec3 mirror = reflect(-eye, normalize(n + (side * wave.x + up * wave.y) * .05)); float high = dot(mirror, up); vec3 sky = ambientLightColor;
  #if NUM_HEMI_LIGHTS > 0
    for (int i = 0; i < NUM_HEMI_LIGHTS; i++) sky += mix(hemisphereLights[i].groundColor * .35, hemisphereLights[i].skyColor, smoothstep(-.03, .05, high + (farmNoise(mirror.xz * 9.) - .5) * .09));
  #endif
  float fresnel = .045 + .955 * pow(1. - facing, 5.); totalEmissiveRadiance += sky * RECIPROCAL_PI * mix(1., .5, smoothstep(0., .8, high)) * (fresnel + .02);
  #endif
}`;

// brush marks along the bar, a few worn spots
const PAINTED = `{ float brush = texture2D(farmGrain, vUv * vec2(.4, 6.)).b, worn = texture2D(farmGrain, vUv * vec2(.23, .5) + .2).b; diffuseColor.rgb *= 1.02 + (brush - .5) * .2; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.34, .29, .22), .45 * smoothstep(.71, .8, worn + (brush - .5) * .3)); }`;

/** Adds the close-range detail of one finish to its material. `surface` is its tile, `grain` the shared fine texture. */
export function closeUp(material, key, surface, grain) {
  const c = chunks[key], relief = key === 'stone', blur = key === 'timber' ? 'vMapUv.x < -100. ? 8. : 0.' : '0.';     // beam ends get their average tone, not long grain
  if (!c && key !== 'glass' && key !== 'trim') return;
  if (key === 'glass' || key === 'trim') material.defines = { ...material.defines, USE_UV: '' };
  material.onBeforeCompile = s => {
    s.uniforms.farmGrain = { value: grain };
    if (key === 'trim') { s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${GRAIN}`).replace('#include <color_fragment>', `#include <color_fragment>\n${PAINTED}`); return; }
    if (!c) {
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${NOISE}`).replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${GLASS}`); return;
    }
    if (c.vertex) s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${c.vertex[0]}`).replace('#include <begin_vertex>', `#include <begin_vertex>\n${c.vertex[1]}`);
    let f = s.fragmentShader.replace('#include <common>', `#include <common>\n#define FARM_SCALE vec2(${surface.scale.map(v => v.toFixed(3))})\n#define FARM_RANGE ${(surface.range ?? 0).toFixed(5)}\n${GRAIN}\n${c.head}`);
    f = f.replace('#include <map_fragment>', relief ? `${RELIEF}\ndiffuseColor.rgb *= textureGrad(map, farmUv, farmDx, farmDy).rgb;` : `vec2 farmUv = vMapUv; float farmBlur = ${blur};\ndiffuseColor.rgb *= texture2D(map, farmUv, farmBlur).rgb;`);
    f = f.replace('#include <color_fragment>', `#include <color_fragment>\nvec2 farmM = farmUv * FARM_SCALE, farmBump = vec2(0.);\n${c.color}`);
    f = f.replace('#include <normal_fragment_maps>', `{ vec3 mapN = ${relief ? 'textureGrad(normalMap, farmUv, farmDx, farmDy)' : 'texture2D(normalMap, vNormalMapUv, farmBlur)'}.xyz * 2. - 1.; mapN.xy = mapN.xy * normalScale + farmBump; normal = normalize(tbn * mapN); }`);
    s.fragmentShader = f;
  };
  material.customProgramCacheKey = () => `farm-${key}`;
}
