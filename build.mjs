import { rolldown } from 'rolldown';
import { mkdir, writeFile } from 'node:fs/promises';
const bundle = await rolldown({
  input: 'index.js',
  external: id => id === 'three' || id.startsWith('three/addons/'),
  treeshake: { moduleSideEffects: false }
});
try {
  const { output } = await bundle.generate({ format: 'es', minify: true, comments: false });
  if (output.length !== 1 || output[0].type !== 'chunk' || output[0].dynamicImports.length)
    throw Error('Expected a standalone Three.js module.');
  await mkdir('dist', { recursive: true });
  await writeFile('dist/fachwerk3d.js', output[0].code);
} finally {
  await bundle.close();
}
