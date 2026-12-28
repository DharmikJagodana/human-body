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

`npm install` also turns on a pre-push hook (`.githooks/pre-push`) that runs `npm run check` first, about 10 seconds,
and stops the push if it fails. To skip it once: `git push --no-verify`.

## Where things live

| Path | What |
| --- | --- |
| `src/app.js` | Renderer, model loading, labels, panel, routing, frame loop |
| `src/data.js` | Loads the catalogs and links each item to its parent and children |
| `src/steps.js` | Step-by-step walkthroughs (per item) and guided tours |
| `src/processes/` | Processes (a heartbeat, a breath…) that move a model's real parts |
| `src/modules/explore.js` | The zoom explorer, steps and tours |
| `src/modules/gallery.js` | The home page, tours and library |
| `src/i18n/` | `t()` / `tx()`, the language list, content keys (`datakeys.js`) and one strings file per language, English included |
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

Every piece of text a reader sees has a translation key; English is one language among the others.

- **Interface text** (buttons, headings, messages, chart labels) is a named key whose English lives in
  `src/i18n/locales/en.json`: `"explore.play_steps": "Play the {n} steps"`. Show it with `t('explore.play_steps', { n })`;
  where it sits in a table and is shown elsewhere, write `N_('explore.play_steps')` there and `t()` where it is shown.
  In `index.html`, `data-i18n="key"` on the element and `data-i18n-attr="aria-label:key,title:key"` for labels.
  Name keys `<area>.<what_it_says>` (`app`, `explore`, `gallery`, `seo`, `process.heart`, `common` for shared ones).
- **Content** (catalog items, body systems, walkthrough steps, tours) keeps its English where it is written and is
  shown with `tr(item, 'summary')` / `tx(text)`. Its keys say where it comes from (`item.heart.summary`,
  `step.heart.2.text`, `tour.oxygen.blurb`; see `src/i18n/datakeys.js`).

Build sentences with `{placeholders}`, never by joining pieces, so word order can change. After changing text, run
`npm run i18n -- --sync`: it adds new keys for translators, drops removed ones, and empties a translation whose English
changed (recorded in `src/i18n/source.json`), so nothing goes quietly out of date. In development, open any page with
`?pseudo` to see untranslated text (everything translated shows in ⟦brackets⟧). To add or correct a language, see
"Languages" in `README.md`.
`npm run check` fails on any visible text that skips translation and names the file and line. If a string really is
never shown (a part name used to find a mesh, say), end its line with `// i18n-ignore: <why>`.

**One word per body concept.** Within a language the site uses one word for each body part or process, the one
schools there teach. `src/i18n/terms.json` lists words that were replaced (`{ "ta": { "old word": "word to use" } }`);
`npm run check` fails if a translation brings one back. To change the choice itself, edit the locale file and
`terms.json` together.

**Listening check.** After changing lessons, the quiz, captions or the language menu, follow
[`docs/voiceover-check.md`](docs/voiceover-check.md): ten minutes with VoiceOver in Arabic, Persian and Urdu.

## Science

Please cite a source (a textbook, review or database) in the pull request for any new number or claim.
Keep values typical for an adult and say "about" where they vary.

## Pull requests

Keep them focused, run `npm run build` and `npm run check`, and include a screenshot for visual changes. If the
change is visible in the README images, refresh them with `npm run screenshots`.
By contributing you agree that your code is released under MIT and your models and text under CC BY 4.0
(see `LICENSE` and `LICENSE-ASSETS.md`).
