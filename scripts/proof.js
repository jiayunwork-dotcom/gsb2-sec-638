import { components } from './components.js';

const [path, line] = process.argv.slice(2);
const rows = components()[path];
if (!rows || !Number.isInteger(Number(line)) || Number(line) < 1) throw Error('Expected a component and line');
console.log(JSON.stringify(rows.filter(entry => entry.line === Number(line))));
