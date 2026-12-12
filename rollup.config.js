import { spawn } from 'child_process';
import { readFileSync, readdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import svelte from 'rollup-plugin-svelte';
import commonjs from '@rollup/plugin-commonjs';
import terser from '@rollup/plugin-terser';
import resolvePlugin from '@rollup/plugin-node-resolve';
import livereload from 'rollup-plugin-livereload';
import css from 'rollup-plugin-css-only';
import { snapshotBuild } from './scripts/components.js';

const production = !process.env.ROLLUP_WATCH;

function serve() {
	let server;

	function toExit() {
		if (server) server.kill(0);
	}

	return {
		writeBundle() {
			if (server) return;
			server = spawn('npm', ['run', 'start', '--', '--dev'], {
				stdio: ['ignore', 'inherit', 'inherit'],
				shell: true
			});

			process.on('SIGTERM', toExit);
			process.on('exit', toExit);
		}
	};
}

// Collect every component under src/ so the internal reports can read the
// released component text without shipping it inside a public source map.
function componentSources() {
	const components = {};
	const walk = dir => {
		for (const entry of readdirSync(dir, { withFileTypes: true })) {
			if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue;
			const path = resolve(dir, entry.name);
			if (entry.isDirectory()) {
				walk(path);
			} else if (entry.name.endsWith('.svelte')) {
				components[path.slice(resolve('.').length + 1)] = readFileSync(path, 'utf8');
			}
		}
	};
	walk(resolve('src'));
	return components;
}

// Keep the released bundle free of source maps and their source content.
function publishGuard() {
	return {
		name: 'publish-guard',
		writeBundle(output) {
			const dir = resolve(output.file, '..');
			for (const name of readdirSync(dir)) {
				if (name.endsWith('.map')) unlinkSync(resolve(dir, name));
			}
			const code = readFileSync(output.file, 'utf8').replace(
				/\n?\/\/# sourceMappingURL=[^\n]*/g,
				''
			);
			writeFileSync(output.file, code);
		}
	};
}

function releaseSnapshot() {
	return {
		name: 'release-snapshot',
		writeBundle() {
			snapshotBuild({ components: componentSources() });
		}
	};
}

export default {
	input: 'src/main.js',
	output: {
		sourcemap: false,
		format: 'iife',
		name: 'app',
		file: 'public/build/bundle.js'
	},
	plugins: [
		svelte({
			compilerOptions: {
				// enable run-time checks when not in production
				dev: !production
			}
		}),
		// we'll extract any component CSS out into
		// a separate file - better for performance
		css({ output: 'bundle.css' }),

		// If you have external dependencies installed from
		// npm, you'll most likely need some additional
		// configuration - consult the docs for details:
		// https://github.com/rollup/plugins/tree/master/packages/commonjs
		resolvePlugin({
			browser: true,
			dedupe: ['svelte'],
			exportConditions: ['svelte']
		}),
		commonjs(),

		// In dev mode, call `npm run start` once
		// the bundle has been generated
		!production && serve(),

		// Watch the `public` directory and refresh the
		// browser on changes when not in production
		!production && livereload('public'),

		// If we're building for production (npm run build
		// instead of dev), minify
		production && terser(),

		releaseSnapshot(),
		publishGuard()
	],
	watch: {
		clearScreen: false
	}
};
