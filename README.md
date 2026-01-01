# Kiln clock

The workshop uses this private Svelte app to estimate when a firing ends. Use Node 22 and `npm ci`, then `npm run build`. The full `public/` directory goes to the static site. `npm start` serves that directory locally. `npm run dev` starts watch mode. The build uses the legacy sveltejs/template Rollup configuration.

Run `npm test` after building. The design desk uses two internal reports in the build checkout:

- `npm run styles` inventories the font sizes (px and rem counts) and numeric font weights written in each bundled component. Shared site CSS is outside this inventory.
- `npm run proof -- src/App.svelte 13` looks up type declarations on a component source line (line numbers start at 1). Each match includes its property, value and starting column, also from 1. A line without type declarations returns an empty list.

Both commands print JSON. They read the released component text from the script's source map and do not rebuild the app.
