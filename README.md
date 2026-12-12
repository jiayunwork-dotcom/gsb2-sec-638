# Kiln clock

The workshop uses this private Svelte app to estimate when a firing ends. Use Node 22 and `npm ci`, then `npm run build`. The full `public/` directory goes to the static site. `npm start` serves that directory locally. `npm run dev` starts watch mode. The build uses the legacy sveltejs/template Rollup configuration.

Run `npm test` after building. The design desk uses two internal reports in the build checkout:

- `npm run styles` inventories the font sizes (px and rem counts) and numeric font weights written in each bundled component, including declarations that lose the cascade. Shared site CSS is outside this inventory.
- `npm run proof -- src/App.svelte 13` looks up type declarations on a component source line (line numbers start at 1). Each match includes its property, value and starting column, also from 1. A line without type declarations returns an empty list. It also prints `fontSizeChanges` and `fontWeightChanges`: what actually changes for elements carrying a `label` class if every `font-size`/`font-weight` declaration starting on that line were removed. Each entry is the longest contiguous width segment (integers from 320 to 1920, component-local styles only, no inheritance) with the closed interval, both values with their original units, and the 1-based line/column of each winning declaration in the component text; a missing side is `null`. A swap of winning declaration that keeps the same computed value is not reported, and no changes means an empty list.

Both commands print JSON. They read the component text snapshotted by the last successful build in `.build-state/manifest.json` and do not rebuild the app. If `rollup.config.js` or any snapshot component has been edited or deleted since that build, both commands print every affected file and exit non-zero without a report.

The published bundle deliberately contains no source map or source map reference, so `public/` never ships component source. The snapshot under `.build-state/` is the internal-only counterpart and is not part of the static site.
