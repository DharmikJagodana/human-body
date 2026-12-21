"""Index BodyParts3D OBJ headers -> data/bodyparts3d/index.json (id, fma, name, volume, bounds, verts)."""
import glob, json, os, re
D = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'data', 'bodyparts3d')
out = []
for f in sorted(glob.glob(os.path.join(D, 'obj', 'isa_BP3D_4.0_obj_99', '*.obj'))):
    h = {'id': os.path.basename(f)[:-4]}; nv = 0
    for line in open(f, errors='ignore'):
        if line.startswith('#'):
            m = re.match(r'# (Concept ID|English name|Volume\(cm3\)|Bounds\(mm\)) : (.*)', line.strip())
            if m: h[{'Concept ID': 'fma', 'English name': 'name', 'Volume(cm3)': 'vol', 'Bounds(mm)': 'bounds'}[m.group(1)]] = m.group(2)
        elif line.startswith('v '): nv += 1
    h['verts'] = nv
    h['vol'] = float(h.get('vol', 0) or 0)
    out.append(h)
json.dump(out, open(os.path.join(D, 'index.json'), 'w'), indent=0)
print(len(out))
