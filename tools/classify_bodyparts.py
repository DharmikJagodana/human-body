"""Assign every BodyParts3D element to one body system -> data/bodyparts3d/systems.json."""
import json, os, re, collections
D = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'data', 'bodyparts3d') + '/'
idx = {h['id']: h for h in json.load(open(D + 'index.json'))}
comp = collections.defaultdict(set)
for line in open(D + 'isa_element_parts.txt').read().splitlines()[1:]:
    c, n, e = line.split('\t'); comp[n].add(e)
def C(*names):
    s = set()
    for n in names: s |= comp.get(n, set())
    return s
RULES = [  # (system, compound sets, name regex) in priority order
    ('skin', set(), r'^(skin|hair of head|pubic hair|eyebrow|external ear|left auricle of ear|right auricle of ear)$'),
    ('digestive', set(), r'liver|gallbladder|cystic duct|hepatic biliary|bile duct'),
    ('nervous', set(), r'interventricular foramen'),
    ('heart', set(), r'\b(heart|atri(um|al)|ventric(le|ular) (of heart|wall)|left ventricle|right ventricle|myocardium|mitral|tricuspid|aortic valve|pulmonary valve|papillary|chordae|interventricular|interatrial|auricle|cardiac|sinus venarum|conus arteriosus|coronary sinus|trabeculae carneae|septomarginal)'),
    ('respiratory', C('segment of tracheobronchial tree'), r'\b(lung|trachea|bronch|lobe of (left|right) lung|larynx|laryngeal|thyroid cartilage|cricoid|arytenoid|epiglott|pleura|diaphragm|nasal cavity|pharynx)'),
    ('arteries', C('artery'), r'\b(aorta|artery|arterial|arch of aorta)'),
    ('veins', C('vein'), r'\b(vein|vena cava|venous|sinus of dura)'),
    ('nervous', C('segment of neuraxis', 'segment of brain', 'segment of neural tree organ'), r'\b(brain|cerebr|cerebell|gyrus|lobe of cerebral|thalam|hypothal|pons|medulla oblongata|midbrain|spinal cord|nerve|ganglion|plexus|hippocamp|amygdal|caudate|putamen|globus pallidus|corpus callosum|ventricle of brain|lateral ventricle|third ventricle|fourth ventricle|geniculate|colliculus|fornix|insula|cingulate|optic chiasm|olfactory|pituitary|pineal|retina|eyeball|lens|cornea|sclera)'),
    ('digestive', set(), r'\b(stomach|esophag|oesophag|intestin|duodenum|jejunum|ileum|colon|cecum|caecum|rectum|anal|anus|appendix|liver|hepat|gallbladder|bile|pancrea|tongue|tooth|teeth|incisor|canine|premolar|molar|salivary|parotid|submandibular|sublingual|pharyn|palat|lip)'),
    ('urinary', set(), r'\b(kidney|renal|ureter|urinary bladder|bladder|urethra|adrenal|suprarenal)'),
    ('lymphoid', set(), r'\b(spleen|thymus|lymph|tonsil|thyroid gland|parathyroid)'),
    ('reproductive', set(), r'\b(testis|prostate|penis|scrot|epididym|seminal|ductus deferens|spermatic)'),
    ('muscles', C('muscle organ'), r'\b(muscle|musculus|tendon|aponeurosis|fascia|ligament|retinaculum)'),
    ('skeleton', C('bone organ', 'cartilage organ'), r'\b(bone|vertebra|rib\b|costal|sternum|skull|cranial|mandible|maxilla|clavicle|scapula|humerus|radius|ulna|carpal|metacarpal|phalanx|pelvi|sacrum|coccyx|femur|patella|tibia|fibula|tarsal|metatarsal|calcaneus|talus|cartilage|disc|meniscus|joint|hyoid|ilium|ischium|pubis)'),
]
EXTRA = [
    ('arteries', r'pulmonary trunk|celiac trunk|thyrocervical|costocervical|palmar arch|plantar arch|perforating arteries|digital arteries|intercostal arteries'),
    ('heart', r'^wall of ventricle$'),
    ('nervous', r'commissure|internal capsule|stria terminalis|habenula|mammillary|tuber cinereum|lamina terminalis|septum of telencephalon|interpeduncular|iris|choroid|vitreous|ciliaris|lacrimal|common tendinous ring|trochlea of'),
    ('digestive', r'cystic duct|ileocecal|taenia|mesocolon|mesoappendix|gingiva'),
    ('reproductive', r'deferent duct'),
    ('skeleton', r'manubrium|xiphoid|interosseous membrane'),
    ('muscles', r'head of|part of|deltoid|pectoralis|trapezius|triceps|biceps|vastus|rectus femoris|gastrocnemius|interossei|lumbricals|levator|intertransversarii|interspinales|longus colli|cricothyroid|aryepiglott|iliococcygeus|pubococcygeus|puborectalis|iliotibial|raphe|linea alba|thyrohyoid|conus elasticus|adductor'),
]
out = {}; unk = []
for i, h in idx.items():
    name = h.get('name', '').lower()
    sysname = None
    for s, cs, rx in RULES:
        if i in cs or re.search(rx, name): sysname = s; break
    if not sysname:
        for s2, rx in EXTRA:
            if re.search(rx, name): sysname = s2; break
    if not sysname: unk.append(name); sysname = 'other'
    out[i] = sysname
json.dump(out, open(D + 'systems.json', 'w'))
cnt = collections.Counter(out.values()); print(cnt)
vc = collections.Counter(); [vc.update({out[i]: idx[i]['verts']}) for i in idx]; print(vc)
print(sorted(set(unk))[:200])
