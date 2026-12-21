"""Write artifact/models/<name>.model.json (GLB as base64) for every public/models/*.glb.
Only needed for hosts that refuse to serve .glb files (such as the claude.ai artifact preview); the site itself
loads the .glb files directly."""
import base64, json, os
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
SRC = os.path.join(ROOT, 'public', 'models')
OUT = os.path.join(ROOT, 'artifact', 'models')
os.makedirs(OUT, exist_ok=True)
n = 0
for fn in sorted(os.listdir(SRC)):
    if not fn.endswith('.glb'): continue
    src, dst = os.path.join(SRC, fn), os.path.join(OUT, fn[:-4] + '.model.json')
    if os.path.exists(dst) and os.path.getmtime(dst) >= os.path.getmtime(src): continue
    with open(src, 'rb') as f: data = base64.b64encode(f.read()).decode('ascii')
    with open(dst, 'w') as f: json.dump({'format': 'glb-base64', 'data': data}, f)
    n += 1
print('packed', n)
