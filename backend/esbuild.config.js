const esbuild = require('esbuild');

esbuild.build({
  entryPoints: ['src/index.ts'],
  bundle: true,
  minify: false,
  platform: 'node',
  target: 'node24',
  outfile: 'dist/index.js',
  external: [
    // AWS SDK v3 is available in Lambda Node 20 runtime
    '@aws-sdk/*',
  ],
  sourcemap: true,
  logLevel: 'info',
}).catch(() => process.exit(1));
