import { components, loadReleased } from './components.js';

const stripImportant = value => value.replace(/!\s*important\s*$/i, '').trim();

try {
  loadReleased();
  const report = {};
  for (const [path, entries] of Object.entries(components())) {
    const sizes = entries.filter(entry => entry.property === 'font-size');
    report[path] = {
      px: sizes.filter(entry => stripImportant(entry.value).endsWith('px')).length,
      rem: sizes.filter(entry => stripImportant(entry.value).endsWith('rem')).length,
      weights: entries
        .filter(entry => entry.property === 'font-weight')
        .map(entry => Number(stripImportant(entry.value)))
    };
  }
  console.log(JSON.stringify(report));
} catch (error) {
  if (error.anomalies) {
    console.error(`styles: published sources out of date or missing: ${error.anomalies.join(', ')}`);
  } else {
    console.error(error.message);
  }
  process.exit(1);
}
