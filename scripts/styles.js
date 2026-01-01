import { components } from './components.js';

const report = {};
for (const [path, entries] of Object.entries(components())) {
  const sizes = entries.filter(entry => entry.property === 'font-size');
  report[path] = {
    px: sizes.filter(entry => entry.value.endsWith('px')).length,
    rem: sizes.filter(entry => entry.value.endsWith('rem')).length,
    weights: entries.filter(entry => entry.property === 'font-weight').map(entry => Number(entry.value))
  };
}
console.log(JSON.stringify(report));
