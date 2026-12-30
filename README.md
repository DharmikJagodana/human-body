# Human body explorer

**Zoom from your whole body down to a single atom, in 3D, with every step explained.**

[**Open the live site →**](https://human-body.dharmikjagodana.com/)

[![CI](https://github.com/DharmikJagodana/human-body/actions/workflows/ci.yml/badge.svg)](https://github.com/DharmikJagodana/human-body/actions/workflows/ci.yml)
[![Code: MIT](https://img.shields.io/badge/code-MIT-9d8fff)](LICENSE)
[![Models: CC BY 4.0](https://img.shields.io/badge/models-CC%20BY%204.0-ff6b9d)](LICENSE-ASSETS.md)

[![The home page: seven eyepiece views from the whole body down to an iron atom](docs/screenshots/home.webp)](https://human-body.dharmikjagodana.com/)

A free, open-source teaching app for students, teachers and anyone curious about how the body works. It uses
real data wherever it exists:
- a real scanned human body (2,221 parts);
- cells and tissues built in Blender from published measurements;
- molecules placed atom by atom from the Protein Data Bank;
- atoms drawn from their electron orbitals.

It runs in any modern browser, on a phone or a classroom projector, with nothing to install.

| | |
| --- | --- |
| **114** 3D models | 1 body · 32 organs · 22 tissues · 22 cells · 30 molecules · 7 atoms |
| **2,221** anatomical parts | every bone, muscle, vessel and nerve, each one tappable and named |
| **8** guided tours | each starts with the whole body and ends at an atom |
| **10 orders of magnitude** | from ×1 (1.7 m) down to ×10¹⁰ (about 0.1 nm) |

## What you can do

### Zoom through seven levels of scale

Start with the whole body and go down level by level: organ, tissue, cell, organelle, molecule, atom. The
magnification rail on the left of the 3D view always shows where you are; tap any level to jump up or down. Turn whole
systems on and off, or search for any of the 2,221 parts by name.

![The whole body with the systems list: skeleton, arteries, veins and nerves switched on](docs/screenshots/body.webp)

### Watch how it works, step by step

Each organ and many tissues, cells and molecules have a short walkthrough. Press **Play the steps** and each step
lights up the parts it describes and dims everything else. You can follow along in the caption, or go back and forward
yourself.

![The heart, step 2 of 6: the pulmonary trunk lights up as blood leaves the right ventricle for the lungs](docs/screenshots/heart-steps.webp)

### Watch the real process happen

29 models run what they actually do, on their own parts:

| Model | What moves |
| --- | --- |
| Heart | All 11 valve cusps and leaflets open and shut on cue, the chambers fill and empty, and blood flows through both sides, with a live ECG |
| Lungs | The diaphragm drops, the lungs expand and air flows down the airways |
| Alveoli | Red cells file through the capillaries and turn bright red as oxygen crosses in |
| Blood vessel, capillary | Cells flow fastest in the middle and tumble; white cells roll along the wall; red cells squeeze through single file |
| Haemoglobin, heme | O₂ lands on each iron and the molecule switches shape, following the real oxygen binding curve |
| ATP synthase | Protons turn the rotor in 120° steps, and each step releases an ATP |
| Myosin, sarcomere | The lever arm cocks and swings, and the filaments slide as calcium rises and falls |
| Neuron, synapse, nerve–muscle junction | A spike jumps node to node, vesicles fuse, transmitter crosses and the muscle fibre fires |
| Leg | A full walking stride from gait-lab joint angles, with each muscle lighting up when it works |
| Stomach | A swallow travels down the oesophagus, and waves churn toward the pylorus |
| Small and large intestine | Segmentation rings mix the meal (12 a minute in the duodenum, 8 in the ileum); a mass movement sweeps the colon |
| Villus, gastric pit, liver lobule | Sugars and fats are absorbed; acid, pepsinogen and mucus are secreted; blood flows in to the central vein while bile flows out |
| Pancreatic islet, insulin | Over a meal, glucose rises and beta cells release insulin in two phases, then glucagon; the insulin hexamer comes apart into active single insulins |
| Glomerulus, kidneys | Blood is filtered into Bowman's capsule; waves of muscle push urine down the ureters and the bladder fills |
| K⁺ channel, Na⁺/K⁺ pump, aquaporin | Ions in single file through the filter; 3 Na⁺ out and 2 K⁺ in per ATP; water flipping over in the middle of each pore |
| Eye, arm | The pupil narrows in bright light, the lens thickens for near focus and the eye turns; the elbow bends as the biceps works |

A readout on the view says what is happening now, how much it is slowed down or sped up (the heart is shown 3× slower,
a nerve impulse about 300× slower), and traces the cycle. When you play the steps, it shades the part of the
cycle that each step describes. How it works, and what comes next: [docs/animation-plan.md](docs/animation-plan.md).

### Look inside tissues and cells

The tissues and cells are cut open so you can see inside, with labels for the parts that matter: here, the air sacs of
the lung and a liver cell with its two nuclei, about 1,000 to 2,000 mitochondria, and the bile channel it shares with its
neighbours.

![Alveoli in the lung, step 3 of 5: surfactant](docs/screenshots/tour-alveolus.webp)

![A liver cell cut open, with labelled mitochondria, nuclei, bile canaliculus and glycogen](docs/screenshots/hepatocyte.webp)

### Down to real molecules and atoms

Proteins are built from their actual atomic coordinates; haemoglobin has its four chains and four hemes. At the bottom,
each atom is an electron cloud drawn from its orbitals, with every shell labelled.

| Haemoglobin, from PDB entry 4HHB | The iron atom at the centre of each heme |
| --- | --- |
| ![Haemoglobin, step 1 of 3: its four chains](docs/screenshots/hemoglobin.webp) | ![An iron atom: nucleus and four electron shells](docs/screenshots/atom.webp) |

### Molecules of life, in plain words

[Molecules of life](https://human-body.dharmikjagodana.com/molecules/) has a page for each of 33 molecules people look
up: DNA and its forms, RNA and its types (mRNA, tRNA, rRNA), genes, chromosomes, proteins, amino acids, enzymes,
gluten, collagen, sugar, glucose, fructose, lactose, starch, fibre, fats, cholesterol, omega-3s, water, ATP and
vitamins. Each says what it is, what it does in the body, where it comes from and what types there are, answers the
questions people search for ("Is gluten a protein?", "Do mRNA vaccines change your DNA?"), and links to its 3D model
and glossary word. The text is in `src/i18n/locales/<lang>.json` under `mol.*`; the list is `src/molecules.js`.

### Guided tours

Each tour flies through one process from the whole body down to an atom, playing the steps at every stop:

| Tour | The route it takes |
| --- | --- |
| [A breath of oxygen](https://human-body.dharmikjagodana.com/#tour-oxygen) | lungs → alveoli → red blood cell → haemoglobin → heme → iron |
| [One heartbeat](https://human-body.dharmikjagodana.com/#tour-heartbeat) | heart → heart muscle cell → sarcomere → myosin → ATP → phosphorus |
| [Digesting a meal](https://human-body.dharmikjagodana.com/#tour-meal) | stomach → gastric pits → small intestine → villi → enterocyte → glucose → carbon |
| [Making energy](https://human-body.dharmikjagodana.com/#tour-energy) | liver → lobule → liver cell → mitochondrion → ATP synthase → ATP → phosphorus |
| [Cleaning the blood](https://human-body.dharmikjagodana.com/#tour-kidney) | kidneys → glomerulus → podocyte → aquaporin → water → oxygen |
| [A thought](https://human-body.dharmikjagodana.com/#tour-thought) | brain → neuron → synapse → potassium channel → oxygen |
| [Blood sugar control](https://human-body.dharmikjagodana.com/#tour-sugar) | pancreas → islet → insulin → sulfur |
| [Taking a step](https://human-body.dharmikjagodana.com/#tour-walk) | leg → muscle fibre → sarcomere → actin → nitrogen |
| [Making a protein](https://human-body.dharmikjagodana.com/tour/protein/) | cell → nucleosome → DNA → ribosome → transfer RNA → amino acid → insulin |

### Browse everything in the library

All 114 models, grouped by scale, with search and filters.

![The library: every model as a card, grouped from whole body to atoms](docs/screenshots/library.webp)

### Made for phones too

On a phone the 3D model fills the screen. The details slide up from a bottom sheet, and the step caption sits right
above it.

<p align="center">
  <img src="docs/screenshots/phone-home.webp" width="31%" alt="Home page on a phone">
  &nbsp;
  <img src="docs/screenshots/phone-liver.webp" width="31%" alt="The liver on a phone, playing step 1: its two blood supplies">
  &nbsp;
  <img src="docs/screenshots/phone-sheet.webp" width="31%" alt="The stomach's step-by-step list in the bottom sheet on a phone">
</p>

## Where the data comes from

| Level | Source |
| --- | --- |
| Body and organs | [BodyParts3D](https://dbarchive.biosciencedbc.jp/en/bodyparts3d/download.html): a real adult male body built from medical scans. The lungs, liver and thyroid are reconstructed around their real airway and vessel trees, because the dataset doesn't include those surfaces |
| Tissues and cells | Procedural Blender models built from measurements in the published literature (cell sizes, organelle counts, layer thicknesses) |
| Molecules | Atomic coordinates from the [RCSB Protein Data Bank](https://www.rcsb.org/) |
| Atoms | Electron clouds sampled from hydrogen-like orbitals with Slater screening |

Every 3D model is built by a script in `blender/`, so anyone can rebuild them or improve them.

## Run it locally

```bash
npm install
npm run dev
```

Then open http://localhost:5173. `npm run build` writes the static site to `dist/`; any static host can serve it.

Pages are addressed by hash, so you can link straight to anything:

| Address | Opens |
| --- | --- |
| `#home`, `#tours`, `#library` | The home page, or its tours or library section |
| `#explore-<id>` | One model, e.g. `#explore-heart`, `#explore-hepatocyte`, `#explore-atom-Fe` |
| `#tour-<id>` | A guided tour, e.g. `#tour-oxygen` |

## Deploy

The live site is on Cloudflare Pages, connected to this repository, with build command `npm run build`, output
directory `dist`, and Node 22 (from `.node-version`). Every push to `main` deploys it and pull requests get preview
links. Cache headers are in `public/_headers`. `wrangler.jsonc` also lets you deploy the same build as a Worker with
static assets: `npm run build && npx wrangler deploy`.

### Checks (CI and every deploy)

`npm run build` ends with `npm run verify`, so Cloudflare refuses to deploy a site that breaks these rules, and
GitHub Actions (`.github/workflows/ci.yml`) runs them on every push and pull request:

| Check | Command | Fails when |
| --- | --- | --- |
| Untranslated text | `npm run lint:strings` | visible text in `src/` or `index.html` is written as English instead of a key (`t('…')`, `N_('…')`, `data-i18n`) |
| Translation files | `npm run i18n -- --strict` | a key is used but not defined (or defined but unused), a translation drops a `{placeholder}`, keeps a key that no longer exists, or predates a change to its English |
| Contrast | `npm run contrast` | a text or control colour is below WCAG 2.2 AA in either theme |
| The built site | `npm run verify` | a page's `lang`, canonical, hreflang (reciprocal, with `x-default`), Open Graph, JSON-LD, links, sitemap entry or title is wrong, or a language lacks a page |
| More than one language | CI `languages` job | the same, with a pseudo-translated test language (`en-xa`), plus any English left on its pages |
| The checks themselves | `npm test` | the linter or verifier stops catching the mistakes they are meant to catch |

## Rebuilding the 3D models

You need Blender 4.2 or newer. `blender` below is its command-line binary; on macOS it is
`/Applications/Blender.app/Contents/MacOS/Blender`. The raw data is not in the repository: `tools/fetch_data.sh`
downloads it into `data/` (about 600 MB).

### Real anatomy (BodyParts3D)

```bash
python3 -I tools/index_bodyparts.py && python3 -I tools/classify_bodyparts.py
blender -b --factory-startup --python blender/build_anatomy.py
```

This writes:
- `blender/output/human_body_full.blend`: every part at full resolution, one collection per system;
- `public/models/anat_<system>.glb`: decimated and Draco-compressed;
- `public/models/organ_<organ>.glb`;
- `public/models/catalog_anatomy.json`.

To rebuild only some organs from the saved full-body file (seconds instead of the whole import):

```bash
ANAT_ORGANS=hand,foot blender -b --factory-startup --python blender/build_anatomy.py
```

### Molecules, cells and tissues

```bash
blender -b --factory-startup --python blender/build_molecules.py
blender -b --factory-startup --python blender/build_cells.py
blender -b --factory-startup --python blender/build_tissues.py
blender -b --factory-startup --python blender/build_organ_tissues.py
blender -b --factory-startup --python blender/build_more_tissues.py
```

Molecules are read from the mmCIF and SDF files in `data/pdb/`. Each builder also writes a catalog
(`catalog_molecules.json`, `catalog_cells.json`) that the explorer reads for titles, facts, labels and the zoom's
parent and child links.

### Previews, compression and screenshots

```bash
blender -b --factory-startup --python blender/draco_compress.py   # compress mol_/cell_/tissue_ models
blender -b --factory-startup --python blender/render_thumbs.py    # preview images in public/models/thumbs.json
npm run check                                                      # every catalog entry has its model file
npm run screenshots                                                # README images (needs Chrome; dev server running)
```

## Project layout

| Path | What |
| --- | --- |
| `src/app.js` | Renderer, model loading, labels, the details sheet, routing, frame loop |
| `src/data.js` | Loads the catalogs and links each model to its parent and children |
| `src/steps.js` | Step-by-step walkthroughs and guided tours |
| `src/processes/` | The real processes: one module per model, plus the shared tool kit (`kit.js`) |
| `src/modules/explore.js` | The zoom explorer, magnification rail, steps and tours |
| `src/modules/gallery.js` | The home page, tours and library |
| `src/i18n/` | Translation: `t()`, the language list (`languages.json`), content keys (`datakeys.js`) and one strings file per language, English included (`locales/`) |
| `src/router.js` | Page addresses (`/explore/heart/`, `/hi/tour/oxygen/`) |
| `scripts/prerender.mjs` | Writes a real HTML page per model, tour and language, plus the sitemap, `robots.txt` and `llms.txt` |
| `public/models/` | Finished `.glb` models, catalogs and preview images |
| `blender/`, `tools/` | Scripts that build every model, and the data tools |

## Contributing

Corrections to the science, new walkthroughs and new models are all welcome. See [CONTRIBUTING.md](CONTRIBUTING.md)
for how to add steps, tours and models. For a science correction, please open an issue with a source.

## Accessibility

- **Light and dark themes.** The site follows the system setting; the sun/moon button (or <kbd>T</kbd>) switches and
  remembers the choice. Every text and control colour meets WCAG 2.2 AA in both themes: `npm run contrast` checks
  them, and `npm run check` runs it in CI.
- **Keyboard.** Everything works from the keyboard. A skip link jumps past the header; the 3D view takes focus and
  turns with the arrow keys (<kbd>+</kbd>/<kbd>−</kbd> zoom). Press <kbd>?</kbd> for all shortcuts: <kbd>K</kbd> pause,
  <kbd>S</kbd> speed, <kbd>X</kbd> x-ray, <kbd>L</kbd> labels, <kbd>R</kbd> reset, <kbd>[</kbd>/<kbd>]</kbd> steps,
  <kbd>/</kbd> search, <kbd>Esc</kbd> close.
- **Screen readers.** Landmarks, a described 3D view, live step captions, labelled controls and tabs, and focus moved
  to the new heading after each page change. Thumbnails sit next to their names, so they are marked decorative.
- **Reduced motion** is respected (animations wait for the play button), and pages without JavaScript or WebGL
  still show their full text.

## Languages

Available: English, हिन्दी (Hindi, [`/hi/`](https://human-body.dharmikjagodana.com/hi/)) and ગુજરાતી (Gujarati,
[`/gu/`](https://human-body.dharmikjagodana.com/gu/)), both machine-translated. Native speakers' corrections to
`src/i18n/locales/hi.json` and `gu.json` are welcome.

Every word a reader sees comes from one list of places, so a new language is one file. Anatomical part names
(about 2,000 labels from BodyParts3D) stay in English.

```bash
npm run i18n -- --new es Español Spanish        # adds the language and writes src/i18n/locales/es.json
npm run i18n                                    # reports what each language still needs
npm run i18n -- --sync                          # after text changes: adds new keys, drops old ones, flags changed English
```

Fill in each empty value in the strings file and keep `{placeholders}` as they are. For a language in another
script, pass a Noto font as the fourth argument (for example `"Noto Sans Devanagari"`), and `rtl` after it for Arabic
or Hebrew; a script with marks above and below the letters also goes in the line-height rule at the end of
`src/style.css`. A language gets its own pages at `/es/…` straight away, and joins the sitemap once 90% of it is
translated. First translations may be machine-made and are marked so; corrections from native speakers are
very welcome by pull request.

## Credits

- Anatomy: BodyParts3D, © The Database Center for Life Science, licensed under CC Attribution 4.0 International.
- Molecular structures: RCSB Protein Data Bank (CC0 1.0): 4HHB (Fermi et al.), 1MBN (Watson), 1BNA (Drew et al.),
  1AOI (Luger et al.), 1BKV, 1ATN (Kabsch et al.), 2MYS (Rayment et al.), 4INS (Baker et al.), 1J4N (Sui et al.),
  1BL8 (Doyle et al.), 3WGU (Kanai et al.), 5ARA (Zhou et al.), 1IGT (Harris et al.), 1EHZ (Shi & Moore),
  3TNU (Lee et al.), 6QZP (Natchiar et al.); small molecules from RCSB ideal ligand coordinates (GLC, ATP, HEM, FRU, SUC, LAT, CLR, TGL,
  HXA, ALA, PCW, ASC).
- Typefaces: Young Serif, Atkinson Hyperlegible Next and IBM Plex Mono (SIL Open Font License).

Figures are typical adult values, rounded. Cells and tissues are simplified teaching models. Not medical advice.

## Licence

Code is under MIT (`LICENSE`). The models, preview images and teaching text are under CC BY 4.0, with the upstream credits
above (`LICENSE-ASSETS.md`).
