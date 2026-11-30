import { build } from 'esbuild';
import { resolve } from 'node:path';

const root = process.cwd();

const entries = [
  {
    entryPoints: [resolve(root, 'src/background/index.ts')],
    outfile: resolve(root, 'dist/background.js'),
  },
  {
    entryPoints: [resolve(root, 'src/content/shopee-main-world.ts')],
    outfile: resolve(root, 'dist/shopee-main-world.js'),
  },
  {
    entryPoints: [resolve(root, 'src/content/shopee-net-tap.ts')],
    outfile: resolve(root, 'dist/content-scripts/shopee-net-tap.js'),
  },
  {
    entryPoints: [resolve(root, 'src/content/shopee-bridge.ts')],
    outfile: resolve(root, 'dist/content-scripts/shopee-bridge.js'),
  },
  {
    entryPoints: [resolve(root, 'src/content/shopee-pdp.ts')],
    outfile: resolve(root, 'dist/content-scripts/shopee-pdp.js'),
  },
  {
    entryPoints: [resolve(root, 'src/content/shopee-widget.ts')],
    outfile: resolve(root, 'dist/content-scripts/shopee-widget.js'),
  },
  {
    entryPoints: [resolve(root, 'src/content/shopee-grid-badges.ts')],
    outfile: resolve(root, 'dist/content-scripts/shopee-grid-badges.js'),
  },
];

await Promise.all(
  entries.map((entry) =>
    build({
      ...entry,
      bundle: true,
      format: 'iife',
      platform: 'browser',
      target: 'chrome109',
      minify: false,
      sourcemap: false,
      logLevel: 'info',
    })
  )
);
