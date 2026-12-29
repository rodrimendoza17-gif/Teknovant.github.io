import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { builtinModules } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const entryFile = path.join(rootDir, 'server.ts');
const outDir = path.join(rootDir, 'dist-server');
const outFile = path.join(outDir, 'server.mjs');

const nodeBuiltins = new Set(
  builtinModules.flatMap((mod) => [mod, mod.startsWith('node:') ? mod.slice(5) : `node:${mod}`])
);

function readExternalPackages() {
  const pkgPath = path.join(rootDir, 'package.json');
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf-8'));
  return new Set([
    ...Object.keys(pkg.dependencies || {}),
    ...Object.keys(pkg.devDependencies || {}),
    ...Object.keys(pkg.optionalDependencies || {}),
    ...Object.keys(pkg.peerDependencies || {}),
  ]);
}

const externalPackages = readExternalPackages();

function isExternalModule(id) {
  if (!id || id.startsWith('.') || path.isAbsolute(id) || id.startsWith('\0')) {
    return false;
  }
  if (nodeBuiltins.has(id) || id.startsWith('node:')) {
    return true;
  }
  if (externalPackages.has(id)) {
    return true;
  }
  // Handle scoped/subpath imports like "@google/genai/..." or "express/..."
  const parts = id.split('/');
  const pkgName = id.startsWith('@') ? parts.slice(0, 2).join('/') : parts[0];
  return externalPackages.has(pkgName) || !id.includes(':\\');
}

async function bundleWithRolldown() {
  const { rolldown } = await import('rolldown');
  fs.mkdirSync(outDir, { recursive: true });
  const bundle = await rolldown({
    input: entryFile,
    platform: 'node',
    external: (id) => isExternalModule(id),
  });
  try {
    await bundle.write({
      file: outFile,
      format: 'esm',
      cleanDir: false,
    });
  } finally {
    await bundle.close();
  }
}

async function bundleWithViteSSR() {
  const { build } = await import('vite');
  fs.mkdirSync(outDir, { recursive: true });
  await build({
    root: rootDir,
    configFile: false,
    logLevel: 'info',
    build: {
      ssr: entryFile,
      outDir,
      emptyOutDir: true,
      minify: false,
      target: 'node22',
      rollupOptions: {
        external: (id) => isExternalModule(id),
        output: {
          format: 'es',
          entryFileNames: 'server.mjs',
        },
      },
    },
  });
}

function bundleWithEsbuildCli() {
  const esbuildBin = path.join(rootDir, 'node_modules', 'esbuild', 'bin', 'esbuild');
  fs.mkdirSync(outDir, { recursive: true });
  execFileSync(
    process.execPath,
    [
      esbuildBin,
      entryFile,
      '--bundle',
      '--platform=node',
      '--format=esm',
      '--packages=external',
      `--outfile=${outFile}`,
    ],
    { stdio: 'inherit', cwd: rootDir }
  );
}

async function main() {
  const attempts = [
    { name: 'rolldown', run: bundleWithRolldown },
    { name: 'vite-ssr', run: bundleWithViteSSR },
    { name: 'esbuild', run: async () => bundleWithEsbuildCli() },
  ];

  let lastError = null;
  for (const attempt of attempts) {
    try {
      await attempt.run();
      if (fs.existsSync(outFile) && fs.statSync(outFile).size > 0) {
        const sizeKb = (fs.statSync(outFile).size / 1024).toFixed(1);
        console.log(`[build:server] dist-server/server.mjs generado con ${attempt.name} (${sizeKb} kB).`);
        return;
      }
    } catch (err) {
      lastError = err;
      console.warn(`[build:server] Fallo con ${attempt.name}, probando alternativa...`);
      if (err instanceof Error && err.message) {
        console.warn(`  ${err.message}`);
      }
    }
  }

  console.error('[build:server] No se pudo compilar el servidor.');
  if (lastError) {
    console.error(lastError);
  }
  process.exit(1);
}

main();
