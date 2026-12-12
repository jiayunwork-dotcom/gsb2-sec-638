import { components, loadReleased } from './components.js';
import { changesOnLine } from './cascade.js';

const [path, lineArg] = process.argv.slice(2);
const line = Number(lineArg);

try {
  const manifest = loadReleased();
  const entry = manifest.components[path];
  if (!entry || !Number.isInteger(line) || line < 1) throw Error('Expected a component and line');

  const declarations = components()[path].filter(item => item.line === line);
  const { fontSizeChanges, fontWeightChanges } = changesOnLine(entry.text, line);

  console.log(
    JSON.stringify({
      path,
      line,
      declarations,
      fontSizeChanges,
      fontWeightChanges
    })
  );
} catch (error) {
  if (error.anomalies) {
    console.error(`proof: published sources out of date or missing: ${error.anomalies.join(', ')}`);
  } else {
    console.error(error.message);
  }
  process.exit(1);
}
