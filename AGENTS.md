# Agents

1. Verify: `npm run check`
2. With the check, the site is built and the tests in `scripts/` and `src/lib/` are run. The tests in `scripts/src-guardrails.test.mjs` fail on a comment in `src/` other than a license notice, on an import against the layer order of `src/`, on a `setInterval`, and on a `setTimeout` whose handle is not kept.
3. Before a pull request that changes a page, run `npm run fuzz`, or `npm run fuzz -- 5m` for a longer run per viewport. The site is then built, served on port 4329, and explored by Bombadil, a property-based fuzzer of web pages, at 1280×800 and at 390×844 against the properties in `scripts/fuzz-spec.mjs`.
4. On macOS, Chrome is started by the fuzz script with `--disable-features=MacAppCodeSignClone`. Chrome is killed by Bombadil at the end of a run, and without this flag a code-sign clone of Chrome would be left in the temporary folder of the user after every run.
5. To look at a change, serve the site with `npm run dev` while editing, or with `npm run preview` after `npm run build`, at `http://localhost:4321/`. Read a snapshot of each changed page with the `preview_*` tools of T3 Code, at a phone width and at a desktop width, in light and in dark mode.

## Feature map

The writing group of pages is `/` (about), `/research/`, `/projects/`, `/talks/`, and `/essays/`, with a page per essay. The arts group is `/photography/`, `/art/`, `/music/`, and `/tycho/`, with a page per photography project and per art post. The pages under `/tycho/<slug>/` are TyCHO viewers, downloaded into `public/tycho/` by `scripts/fetch-tycho.mjs` and served outside the layout of the site.

The signature in the top left corner is `src/assets/signature.svg`, generated with `tools/writeon-band.js` in `website-assets/signature/` next to this checkout. It is written on stroke by stroke in a loop of 9.6 s. The clock of this loop is carried over each page swap of the client router by the script in `src/components/Header.astro`.

The orbits behind every page are traced on a canvas by `traceOrbits` in `src/lib/orbits.ts`, with one scene per visit. The canvas is left blank for a visitor who prefers reduced motion.

The site is dark in both appearances, since `color-scheme: dark` is set, hence a snapshot in light mode is expected to look the same as one in dark mode. The tokens at the top of `src/styles/global.css` are copied by a Quartz subsite.

On a phone, the signature and the stacked header icons share the top of the column. From 59em the icons stand in one row, and from 80em the signature stays in the corner while the page scrolls.
