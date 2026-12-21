# Licence for models, images and teaching text

The code in this repository (`src/`, `scripts/`, `tools/`, `blender/`) is under the MIT licence in `LICENSE`.

Everything in `public/models/` (3D models, catalogs, preview images), the screenshots in `docs/screenshots/`, and the teaching text in `src/steps.js`
and the catalogs is licensed under the
[Creative Commons Attribution 4.0 International licence (CC BY 4.0)](https://creativecommons.org/licenses/by/4.0/).
When you reuse it, credit **"Human body explorer contributors"**, link to this repository, and keep the
upstream credits below.

## Upstream sources

- **Anatomy** (`anat_*.glb`, `organ_*.glb`, `catalog_anatomy.json`): adapted from
  *BodyParts3D, © The Database Center for Life Science, licensed under CC Attribution 4.0 International*
  ([licence](https://dbarchive.biosciencedbc.jp/en/bodyparts3d/lic.html)).
  Changes: meshes were rescaled, decimated, recoloured, grouped by organ and system, and
  Draco-compressed; the lungs, liver and thyroid surfaces were reconstructed around the real
  airway and vessel trees, because the source set does not include them.
- **Molecules** (`mol_*.glb`): built from atomic coordinates in the
  [RCSB Protein Data Bank](https://www.rcsb.org/), which are in the public domain (CC0 1.0).
  Entries: 4HHB, 1MBN, 1BNA, 1AOI, 1BKV, 1ATN, 2MYS, 4INS, 1J4N, 1BL8, 3WGU, 5ARA, 1IGT, and the
  ATP, GLC and HEM ideal ligand coordinates.
- **Cells and tissues** (`cell_*.glb`, `tissue_*.glb`): original procedural Blender models made for
  this project from published dimensions.

## Not medical advice

These are teaching models. Shapes are simplified and figures are typical adult values, rounded.
