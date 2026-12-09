import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/index.ts'],
  format: ['esm', 'cjs'],
  dts: true,
  sourcemap: true,
  clean: true,
  external: ['three', 'three/examples/jsm/controls/OrbitControls.js', 'troika-three-text', 'd3-force-3d'],
  treeshake: true,
});
