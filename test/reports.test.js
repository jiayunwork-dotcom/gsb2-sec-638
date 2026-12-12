import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdtempSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const run = (args, cwd) =>
  execFileSync(process.execPath, args, {
    cwd,
    encoding: 'utf8',
    env: { ...process.env, NODE_PATH: join(root, 'node_modules') }
  });

function fixture(rootDir) {
  const write = (path, text) => {
    const full = join(rootDir, path);
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, text);
  };
  write(
    'package.json',
    JSON.stringify({ name: 'fixture', type: 'module', private: true })
  );
  write(
    'src/main.js',
    "import App from './App.svelte';\nnew App({ target: document.body });\n"
  );
  write(
    'src/App.svelte',
    `<h1 class="label title">Kiln clock</h1>
<style>
  .label { font-size: 20px; font-weight: 600; }
  @media (min-width: 640px) {
    .title { font-size: 2rem; }
  }
</style>
`
  );
  write(
    'src/Finish.svelte',
    `<output class="label result">Ready</output>
<style>
  .label { font-size: 1.5rem; font-weight: 700; }
  @media (max-width: 480px) {
    .result { font-size: 18px; }
  }
</style>
`
  );
  write('public/index.html', '<!doctype html><title>x</title>');
}

test('build publishes no map or component source and reports keep working', t => {
  const dir = mkdtempSync(join(tmpdir(), 'kiln-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  fixture(dir);

  // Minimal build config reusing the app's own plugins and snapshot logic.
  writeFileSync(
    join(dir, 'rollup.config.js'),
    `
import { createRequire } from 'node:module';
const require = createRequire(${JSON.stringify(join(root, 'package.json'))});
const svelte = require(${JSON.stringify(join(root, 'node_modules/rollup-plugin-svelte'))});
const resolvePlugin = require(${JSON.stringify(join(root, 'node_modules/@rollup/plugin-node-resolve'))});
const css = require(${JSON.stringify(join(root, 'node_modules/rollup-plugin-css-only'))});
const terser = require(${JSON.stringify(join(root, 'node_modules/@rollup/plugin-terser'))});
import { snapshotBuild } from ${JSON.stringify(join(root, 'scripts/components.js'))};
import { readFileSync, readdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
function componentSources() {
  const components = {};
  const walk = d => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = resolve(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name.endsWith('.svelte')) components[p.slice(resolve('.').length + 1)] = readFileSync(p, 'utf8');
    }
  };
  walk(resolve('src'));
  return components;
}
export default {
  input: 'src/main.js',
  output: { sourcemap: false, format: 'iife', name: 'app', file: 'public/build/bundle.js' },
  plugins: [
    svelte({ compilerOptions: {} }),
    css({ output: 'bundle.css' }),
    resolvePlugin({ browser: true, dedupe: ['svelte'] }),
    terser(),
    { name: 'snapshot', writeBundle() { snapshotBuild({ root: '.', components: componentSources() }); } },
    {
      name: 'guard',
      writeBundle(output) {
        const d = resolve(output.file, '..');
        for (const n of readdirSync(d)) if (n.endsWith('.map')) unlinkSync(resolve(d, n));
        writeFileSync(output.file, readFileSync(output.file, 'utf8').replace(/\\n?\\/\\/# sourceMappingURL=[^\\n]*/g, ''));
      }
    }
  ]
};
`
  );

  const rollupBin = join(root, 'node_modules/rollup/dist/bin/rollup');
  run([rollupBin, '-c'], dir);

  // public/ contains neither map, map reference, nor full component source.
  const buildDir = join(dir, 'public/build');
  assert.deepEqual(readdirSync(buildDir).sort(), ['bundle.css', 'bundle.js']);
  const bundle = readFileSync(join(buildDir, 'bundle.js'), 'utf8');
  assert.ok(!bundle.includes('sourceMappingURL'));
  assert.ok(!bundle.includes('font-weight: 600'));
  assert.ok(!bundle.includes('<style>'));
  // The snapshot lives outside public/.
  assert.ok(existsSync(join(dir, '.build-state/manifest.json')));
  assert.ok(!existsSync(join(dir, 'public/.build-state')));

  // Reports run against the released snapshot from the app's own scripts.
  const styles = JSON.parse(run([join(root, 'scripts/styles.js')], dir));
  assert.deepEqual(styles['src/App.svelte'], { px: 1, rem: 1, weights: [600] });
  assert.deepEqual(styles['src/Finish.svelte'], { px: 1, rem: 1, weights: [700] });

  const proof = JSON.parse(
    run([join(root, 'scripts/proof.js'), 'src/App.svelte', '5'], dir)
  );
  assert.equal(proof.declarations.length, 1);
  assert.equal(proof.declarations[0].property, 'font-size');
  assert.deepEqual(proof.fontSizeChanges, [
    {
      from: 640,
      to: 1920,
      before: { value: '2rem', unit: 'rem', line: 5, column: 14 },
      after: { value: '20px', unit: 'px', line: 3, column: 12 }
    }
  ]);
  assert.deepEqual(proof.fontWeightChanges, []);
});

test('reports fail non-zero and name every drifted or missing file', t => {
  const dir = mkdtempSync(join(tmpdir(), 'kiln-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  fixture(dir);
  mkdirSync(join(dir, '.build-state'), { recursive: true });
  const finishHash = createHash('sha256')
    .update(readFileSync(join(dir, 'src/Finish.svelte')))
    .digest('hex');
  const manifest = {
    builtAt: new Date().toISOString(),
    files: { 'rollup.config.js': { hash: 'deadbeef' } },
    components: {
      'src/App.svelte': { hash: 'stale', text: '' },
      'src/Finish.svelte': {
        hash: finishHash,
        text: readFileSync(join(dir, 'src/Finish.svelte'), 'utf8')
      }
    }
  };
  writeFileSync(join(dir, '.build-state/manifest.json'), JSON.stringify(manifest));
  writeFileSync(join(dir, 'rollup.config.js'), '// changed\n');

  for (const script of ['styles.js', 'proof.js']) {
    const args =
      script === 'proof.js'
        ? [join(root, `scripts/${script}`), 'src/App.svelte', '3']
        : [join(root, `scripts/${script}`)];
    assert.throws(
      () => run(args, dir),
      error =>
        error.status === 1 &&
        error.stderr.includes('rollup.config.js') &&
        error.stderr.includes('src/App.svelte') &&
        !error.stderr.includes('src/Finish.svelte')
    );
  }

  // A missing component is reported too.
  rmSync(join(dir, 'src/Finish.svelte'));
  assert.throws(
    () => run([join(root, 'scripts/styles.js')], dir),
    error =>
      error.status === 1 &&
      error.stderr.includes('src/Finish.svelte') &&
      error.stderr.includes('rollup.config.js')
  );
});
