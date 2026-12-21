# Contributing

Thanks for helping! Bug reports, corrections to the science, new walkthroughs and new models are all welcome.

## Run it

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # static site in dist/
npm run check      # every catalog entry has its model file
npm run screenshots   # refresh the README images (needs Chrome, with the dev server running)
```

Node 20 or newer. No backend: the site is static files.

## Where things live

| Path | What |
| --- | --- |
| `src/app.js` | Renderer, model loading, labels, panel, routing, frame loop |
| `src/data.js` | Loads the catalogs and links each item to its parent and children |
| `src/steps.js` | Step-by-step walkthroughs (per item) and guided tours |
| `src/processes/` | Processes (a heartbeat, a breath…) that move a model's real parts |
| `src/modules/explore.js` | The zoom explorer, steps and tours |
| `src/modules/gallery.js` | The home page, tours and library |
| `src/i18n/` | `t()`, the language list and one strings file per language |
| `src/router.js` | Page addresses, with a language prefix for languages other than English |
| `scripts/prerender.mjs` | Static pages, sitemap, `robots.txt`, `llms.txt` (runs after `vite build`) |
| `public/models/` | Finished `.glb` models, catalogs and `thumbs.json` previews |
| `blender/` | Blender scripts that build every model |
| `tools/` | Data download, indexing and packing scripts |

## Common changes

- **Fix or add a walkthrough:** edit `src/steps.js`. Each step is `[title, text, regex]`; the regex picks the
  parts to highlight (matched against part names and labels), or `null` to highlight nothing.
- **Animate a model's real process:** add a module in `src/processes/` and register it in `src/processes/index.js`.
  It exports `{ title, rate, period, setup(kit) }`: `rate` is real seconds per second on screen, `period` the length
  of one cycle in real seconds. `setup` finds parts with `kit.find(/regex/)` or `kit.byLabel('Right femur')`, takes
  them over with `kit.rig(mesh).set(matrix)`, and returns `{ update(p, T, dt), readout }`, where `p` is the fraction
  of the cycle. The kit also does centrelines, splitting merged copies (`kit.split`), particle swarms, and glows and
  squeezes in the shader. State the source of the timing in a comment at the top of the module.
- **Add a guided tour:** add an entry to `TOURS` in `src/steps.js` with a chain of item ids from large to small.
- **Change or add a model:** see "Rebuilding the models" in `README.md`. Commit the rebuilt `.glb`, the catalog
  and `thumbs.json`. Keep each model under about 5 MB (Draco-compressed).

## Text and translation

All text a reader sees is written in English and passes through `t()` from `src/i18n/index.js`, so it can be
translated. Write `t('Loading {name}…', { name })` where text is shown; where text is defined in a table and shown
elsewhere, mark it with `N_('…')` and call `t()` where it is shown. Build sentences with `{placeholders}`, never by
joining pieces, since word order differs between languages. Catalog text, steps and tours are picked up
automatically. Run `npm run i18n` to check; open any page with `?pseudo` in development to see untranslated text
(everything translated shows in ⟦brackets⟧). To add or correct a language, see "Languages" in `README.md`.
`npm run check` fails on any visible text that skips translation and names the file and line. If a string really is
never shown (a part name used to find a mesh, say), end its line with `// i18n-ignore: <why>`.

## Science

Please cite a source (a textbook, review or database) in the pull request for any new number or claim.
Keep values typical for an adult and say "about" where they vary.

## Pull requests

Keep them focused, run `npm run build` and `npm run check`, and include a screenshot for visual changes. If the
change is visible in the README images, refresh them with `npm run screenshots`.
By contributing you agree that your code is released under MIT and your models and text under CC BY 4.0
(see `LICENSE` and `LICENSE-ASSETS.md`).
