import { readFileSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import { parse } from 'svelte/compiler';

function collect(nodes, text, declarations) {
  for (const node of nodes) {
    if (node.block) collect(node.block.children, text, declarations);
    if (node.type !== 'Declaration' || !['font-size', 'font-weight'].includes(node.property)) continue;
    const prefix = text.slice(0, node.start).split('\n');
    declarations.push({
      line: prefix.length,
      column: prefix.at(-1).length + 1,
      property: node.property,
      value: text.slice(node.value.start, node.value.end).trim()
    });
  }
}

export function components() {
  const file = 'public/build/bundle.js.map';
  const map = JSON.parse(readFileSync(file, 'utf8'));
  const rows = {};
  for (const [index, source] of map.sources.entries()) {
    if (!source.endsWith('.svelte')) continue;
    const path = relative('.', resolve(dirname(file), source));
    const text = map.sourcesContent[index];
    rows[path] = [];
    collect(parse(text).css?.children ?? [], text, rows[path]);
  }
  return rows;
}
