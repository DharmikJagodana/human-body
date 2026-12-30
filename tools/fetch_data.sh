#!/usr/bin/env bash
# Download the raw source data used by the Blender builders into data/ (about 600 MB unpacked).
# Only needed to rebuild the 3D models; the site itself uses the finished models in public/models/.
set -euo pipefail
cd "$(dirname "$0")/.."
BP=https://dbarchive.biosciencedbc.jp/data/bodyparts3d/LATEST
mkdir -p data/bodyparts3d data/pdb
for f in isa_BP3D_4.0_obj_99.zip isa_parts_list_e.txt isa_element_parts.txt; do
  [ -f "data/bodyparts3d/$f" ] || curl -fL --retry 3 -o "data/bodyparts3d/$f" "$BP/$f"
done
[ -d data/bodyparts3d/obj ] || unzip -q data/bodyparts3d/isa_BP3D_4.0_obj_99.zip -d data/bodyparts3d/obj
for id in 4HHB 1MBN 1BNA 1AOI 1BKV 1ATN 2MYS 4INS 1J4N 1BL8 3WGU 5ARA 1IGT 1EHZ 3TNU 6QZP; do
  [ -f "data/pdb/$id.cif" ] || curl -fL --retry 3 -o "data/pdb/$id.cif" "https://files.rcsb.org/download/$id.cif"
done
for l in ATP GLC HEM FRU SUC LAT CLR TGL HXA ALA PCW ASC; do
  [ -f "data/pdb/${l}_ideal.sdf" ] || curl -fL --retry 3 -o "data/pdb/${l}_ideal.sdf" "https://files.rcsb.org/ligands/view/${l}_ideal.sdf"
done
echo "data/ is ready"
