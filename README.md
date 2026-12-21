# Human body explorer

An interactive 3D teaching app that zooms from the whole human body down to single atoms, using real
data wherever it exists: the BodyParts3D scanned anatomy (2,221 parts, 16 organs shown separately),
procedural Blender cells and tissues built from published measurements, molecules from Protein Data Bank
coordinates, and atoms drawn from their orbitals. Organs, tissues, cells and molecules come with
step-by-step walkthroughs; guided tours fly from an organ to an atom.

## Run it

```bash
npm install
npm run dev
```

Then open http://localhost:5173. `npm run build` writes the static site to `dist/`; any static host can serve it.

## Deploy (Cloudflare)

The site is deployed as a Cloudflare Worker with static assets (`wrangler.jsonc` serves `dist/`). In the
Cloudflare dashboard: Workers & Pages → Create → Import a repository, pick this repository and set

| Setting | Value |
| --- | --- |
| Build command | `npm run build` |
| Deploy command | `npx wrangler deploy` |
| Preview command | the default Cloudflare suggests |

Every push to `main` deploys the site; with preview builds on, other branches get preview links. Node 22 is
set by `.node-version`, and cache headers are in `public/_headers`. To deploy by hand: `npm run build && npx wrangler deploy`.

## Views

| Hash | What it shows |
| --- | --- |
| `#explore-<id>` | **Body → atoms**: the real scanned body (2,221 parts) → 16 separate organs → tissues → cells → molecules (real PDB structures) → atoms with electron clouds. Click any part to name it, search parts, toggle systems. Items with a walkthrough have **Play the steps**: each step highlights the parts it describes |
| `#gallery` | Every model as a preview card, by scale, with search and filters; plus the guided tours |
| `#tour-<id>` | A guided tour that zooms from the body to an atom, playing each stop's steps (`oxygen`, `heartbeat`, `meal`, `energy`, `kidney`, `thought`, `sugar`, `walk`) |

Step-by-step walkthroughs and tours are defined in `src/steps.js`; the catalog loading shared by the
explorer and gallery is in `src/data.js`.

## Rebuilding the 3D models

### Real anatomy (BodyParts3D)

The raw data is not in the repository. `tools/fetch_data.sh` downloads it into `data/` (BodyParts3D from
https://dbarchive.biosciencedbc.jp/en/bodyparts3d/download.html and the PDB files). You need Blender 4.2 or newer (`blender` below is its command-line binary; on macOS
`/Applications/Blender.app/Contents/MacOS/Blender`). Then:

```bash
python3 -I tools/index_bodyparts.py && python3 -I tools/classify_bodyparts.py
blender -b --factory-startup --python blender/build_anatomy.py
```

This writes `blender/output/human_body_full.blend` (every part at full resolution, one collection per
system), `public/models/anat_<system>.glb` (decimated, Draco-compressed), `public/models/organ_<organ>.glb` and
`public/models/catalog_anatomy.json`. Lungs, liver and thyroid are not in the BodyParts3D 4.0 IS-A set, so
they are reconstructed as volumes around the real airway and hepatic vessel trees.

### Molecules (PDB), cells and tissues

```bash
blender -b --factory-startup --python blender/build_molecules.py
blender -b --factory-startup --python blender/build_cells.py
blender -b --factory-startup --python blender/build_tissues.py
blender -b --factory-startup --python blender/build_organ_tissues.py
```

Molecules read mmCIF/SDF files in `data/pdb/` (4HHB, 1MBN, 1BNA, 1AOI, 1BKV, 1ATN, 2MYS, 4INS, 1J4N,
1BL8, 3WGU, 5ARA, 1IGT, and the ATP/glucose/heme ideal ligands from rcsb.org). Each builder also writes
a catalog (`catalog_molecules.json`, `catalog_cells.json`) that the explorer reads for titles, facts,
labels and the parent/child links of the zoom.

### Previews and compression

```bash
blender -b --factory-startup --python blender/draco_compress.py   # mol_/cell_/tissue_ GLBs
blender -b --factory-startup --python blender/render_thumbs.py    # public/models/thumbs.json
npm run check
```

## Contributing

See `CONTRIBUTING.md` for where the code lives and how to add walkthroughs, tours and models.

## Credits

- Anatomy: BodyParts3D, © The Database Center for Life Science, licensed under CC Attribution 4.0 International.
- Molecular structures: RCSB Protein Data Bank (CC0 1.0): 4HHB (Fermi et al.), 1MBN (Watson), 1BNA (Drew et al.),
  1AOI (Luger et al.), 1BKV, 1ATN (Kabsch et al.), 2MYS (Rayment et al.), 4INS (Baker et al.), 1J4N (Sui et al.),
  1BL8 (Doyle et al.), 3WGU (Kanai et al.), 5ARA (Zhou et al.), 1IGT (Harris et al.).

Figures are typical adult values, rounded; cells and tissues are procedural teaching models. Not medical advice.

## Licence

Code: MIT (`LICENSE`). Models, previews and teaching text: CC BY 4.0, with the upstream credits above
(`LICENSE-ASSETS.md`).
