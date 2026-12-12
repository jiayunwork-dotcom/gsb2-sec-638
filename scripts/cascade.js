import { parse } from 'svelte/compiler';
import { position } from './components.js';

const TYPE_PROPERTIES = new Set(['font-size', 'font-weight']);
const MIN_WIDTH = 320;
const MAX_WIDTH = 1920;

function walkNodes(node, visit) {
  if (!node || typeof node !== 'object') return;
  if (node.type) visit(node);
  for (const [key, child] of Object.entries(node)) {
    if (key === 'parent') continue;
    if (Array.isArray(child)) {
      for (const item of child) walkNodes(item, visit);
    } else if (child && typeof child === 'object' && child.type) {
      walkNodes(child, visit);
    }
  }
}

// Elements carrying a static `class` attribute that includes `label`.
export function labelElements(text) {
  const ast = parse(text);
  const elements = [];
  walkNodes(ast.html, node => {
    if (node.type !== 'Element') return;
    const classAttr = (node.attributes ?? []).find(
      attr => attr.type === 'Attribute' && attr.name === 'class'
    );
    if (!classAttr || !Array.isArray(classAttr.value)) return;
    const raw = classAttr.value.map(part => part.raw ?? '').join(' ');
    const classes = raw.split(/\s+/).filter(Boolean);
    if (classes.includes('label')) elements.push({ tag: node.name, classes: new Set(classes) });
  });
  return elements;
}

// Extract the single-level (min-/max-width) features of a media at-rule.
function mediaFeatures(atrule) {
  const features = [];
  const visit = node => {
    if (!node || typeof node !== 'object') return;
    if (node.type === 'QueryFeature' && node.value?.unit === 'px') {
      features.push({ name: node.name, value: Number(node.value.value) });
    }
    for (const [key, child] of Object.entries(node)) {
      if (key === 'parent') continue;
      if (Array.isArray(child)) child.forEach(visit);
      else if (child && typeof child === 'object' && child.type) visit(child);
    }
  };
  visit(atrule.prelude);
  return features;
}

function mediaPredicate(features) {
  return width =>
    features.every(({ name, value }) => {
      if (name === 'min-width') return width >= value;
      if (name === 'max-width') return width <= value;
      return false;
    });
}
function flatten(text) {
  const ast = parse(text);
  const out = [];
  let order = 0;

  const pushRule = (rule, active) => {
    for (const selector of rule.prelude?.children ?? []) {
      const classes = [];
      let supported = true;
      for (const part of selector.children ?? []) {
        if (part.type === 'ClassSelector') classes.push(part.name);
        else {
          supported = false;
          break;
        }
      }
      if (!supported) continue;
      const matches = elementClasses => classes.every(name => elementClasses.has(name));
      for (const declaration of rule.block?.children ?? []) {
        if (declaration.type !== 'Declaration' || !TYPE_PROPERTIES.has(declaration.property)) continue;
        out.push({
          order: order++,
          property: declaration.property,
          value: text.slice(declaration.value.start, declaration.value.end).trim(),
          important: declaration.important === true,
          specificity: classes.length,
          matches,
          active,
          location: position(text, declaration.start)
        });
      }
    }
  };

  // Keep stylesheet source order: later rules win at equal specificity and
  // importance. Media rules are visited in place, never hoisted.
  const walkBlock = (nodes, active) => {
    for (const node of nodes ?? []) {
      if (node.type === 'Atrule' && node.name === 'media') {
        const features = mediaFeatures(node);
        const mediaActive = width => mediaPredicate(features)(width);
        walkBlock(node.block?.children ?? [], mediaActive);
      } else if (node.type === 'Rule') {
        pushRule(node, active);
      }
    }
  };

  // Only one media level exists per the accepted rule set; top-level rules
  // apply at every width in the proof range.
  walkBlock(ast.css?.children ?? [], () => true);
  return out;
}

function withoutLine(declarations, line) {
  return declarations.filter(
    declaration => declaration.location.line !== line
  );
}

function effective(declarations, element, property, width) {
  let winner = null;
  for (const declaration of declarations) {
    if (
      declaration.property !== property ||
      !declaration.active(width) ||
      !declaration.matches(element.classes)
    ) {
      continue;
    }
    if (!winner) {
      winner = declaration;
      continue;
    }
    if (declaration.important !== winner.important) {
      if (declaration.important) winner = declaration;
    } else if (declaration.specificity !== winner.specificity) {
      if (declaration.specificity > winner.specificity) winner = declaration;
    } else if (declaration.order > winner.order) {
      winner = declaration;
    }
  }
  if (!winner) return null;
  return { value: winner.value, location: winner.location };
}

function unitOf(value) {
  const match = /(px|rem)$/.exec(value);
  return match ? match[1] : null;
}

function side(effectiveValue) {
  if (!effectiveValue) return null;
  return {
    value: effectiveValue.value,
    unit: unitOf(effectiveValue.value),
    line: effectiveValue.location.line,
    column: effectiveValue.location.column
  };
}

// What changes for label-class elements when every font-size/font-weight
// declaration starting on `line` is withdrawn.
export function changesOnLine(text, line) {
  const declarations = flatten(text);
  const reduced = withoutLine(declarations, line);
  const elements = labelElements(text);
  const changes = new Map();

  for (const property of TYPE_PROPERTIES) {
    changes.set(property, new Map());
    for (let width = MIN_WIDTH; width <= MAX_WIDTH; width += 1) {
      const atWidth = new Map();
      for (const element of elements) {
        const before = effective(declarations, element, property, width);
        const after = effective(reduced, element, property, width);
        const beforeValue = before?.value ?? null;
        const afterValue = after?.value ?? null;
        // Provenance-only swaps with the same computed value are not changes.
        if (beforeValue === afterValue) continue;
        const change = { before: side(before), after: side(after) };
        atWidth.set(JSON.stringify(change), change);
      }
      changes.get(property).set(width, [...atWidth.values()]);
    }
  }

  const merge = property => {
    const ranges = [];
    let current = null;
    for (let width = MIN_WIDTH; width <= MAX_WIDTH; width += 1) {
      const items = changes.get(property).get(width);
      const key = JSON.stringify(items);
      if (current && current.key === key && width === current.to + 1) {
        current.to = width;
      } else {
        current = { key, from: width, to: width, items };
        ranges.push(current);
      }
    }
    // Widths with no changes carry empty item lists; drop those ranges.
    return ranges
      .filter(range => range.items.length > 0)
      .flatMap(range =>
        range.items.map(item => ({ from: range.from, to: range.to, ...item }))
      );
  };

  return {
    fontSizeChanges: merge('font-size'),
    fontWeightChanges: merge('font-weight')
  };
}
