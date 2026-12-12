import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { parse } from 'svelte/compiler';

// The published bundle must not carry a source map (the whole component
// source would otherwise ship inside public/), so the last successful build
// leaves its component snapshot in this build-state directory instead.
export const STATE_DIR = '.build-state';
export const MANIFEST_FILE = `${STATE_DIR}/manifest.json`;

function hash(text) {
  return createHash('sha256').update(text).digest('hex');
}

// Files that have to stay byte-identical to the last successful build for the
// internal reports to describe what was actually published.
export const TRACKED_FILES = ['rollup.config.js'];

// Save the component source seen by the build. Called from the build config.
export function snapshotBuild({ root = '.', components }) {
  const manifest = {
    builtAt: new Date().toISOString(),
    files: {},
    components: {}
  };
  for (const file of TRACKED_FILES) {
    const text = readFileSync(resolve(root, file), 'utf8');
    manifest.files[file] = { hash: hash(text) };
  }
  for (const [path, text] of Object.entries(components)) {
    manifest.components[path] = { hash: hash(text), text };
  }
  mkdirSync(resolve(root, STATE_DIR), { recursive: true });
  writeFileSync(resolve(root, MANIFEST_FILE), `${JSON.stringify(manifest, null, 2)}\n`);
  return manifest;
}

// Read the released component text, refusing to run against unpublished edits.
export function loadReleased({ root = '.' } = {}) {
  const manifestPath = resolve(root, MANIFEST_FILE);
  let manifest;
  try {
    manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  } catch {
    const missing = [...TRACKED_FILES, ...componentPaths(root)];
    const error = new Error(`No successful build manifest (${MANIFEST_FILE}); run npm run build first`);
    error.anomalies = missing;
    throw error;
  }

  const anomalies = [];
  for (const file of TRACKED_FILES) {
    let text = null;
    try {
      text = readFileSync(resolve(root, file), 'utf8');
    } catch {
      anomalies.push(file);
      continue;
    }
    if (hash(text) !== manifest.files?.[file]?.hash) anomalies.push(file);
  }

  for (const [path, entry] of Object.entries(manifest.components ?? {})) {
    let text = null;
    try {
      text = readFileSync(resolve(root, path), 'utf8');
    } catch {
      anomalies.push(path);
      continue;
    }
    if (hash(text) !== entry.hash) anomalies.push(path);
  }

  if (anomalies.length) {
    const error = new Error('Published sources are out of date or missing');
    error.anomalies = anomalies.sort();
    throw error;
  }

  return manifest;
}

function componentPaths(root) {
  // Without a manifest every tracked component is considered unverifiable;
  // walk the source tree so the report can name every affected file.
  const out = [];
  const walk = dir => {
    let entries;
    try {
      entries = readdirSync(resolve(root, dir), { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (entry.name === 'node_modules' || entry.name === 'public' || entry.name.startsWith('.')) continue;
      const path = `${dir}/${entry.name}`;
      if (entry.isDirectory()) walk(path);
      else if (entry.name.endsWith('.svelte')) out.push(path);
    }
  };
  walk('src');
  return out.sort();
}

export function position(text, offset) {
  const prefix = text.slice(0, offset).split('\n');
  return { line: prefix.length, column: prefix.at(-1).length + 1 };
}

export function collectDeclarations(text) {
  const declarations = [];
  const walk = nodes => {
    for (const node of nodes ?? []) {
      if (node.block) walk(node.block.children);
      if (node.type !== 'Declaration' || !['font-size', 'font-weight'].includes(node.property)) continue;
      declarations.push({
        ...position(text, node.start),
        property: node.property,
        value: text.slice(node.value.start, node.value.end).trim()
      });
    }
  };
  walk(parse(text).css?.children ?? []);
  return declarations;
}

export function components({ root = '.' } = {}) {
  const manifest = loadReleased({ root });
  const rows = {};
  for (const [path, entry] of Object.entries(manifest.components)) {
    rows[path] = collectDeclarations(entry.text);
  }
  return rows;
}
