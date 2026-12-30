// Shared catalog: every item from the whole body down to atoms, with parent/child links, steps and preview images.
import { STEPS, TOURS } from './steps.js';
import { t, tx, N_, registerContent, localDigits } from './i18n/index.js';
import EN_KEYS from './i18n/locales/en.json';
import { contentKeys } from './i18n/datakeys.js';
export { STEPS, TOURS };
let items = {}, order = [], anatomy = null, thumbs = {};
export const LEVELS = ['body', 'organ', 'tissue', 'cell', 'organelle', 'molecule', 'atom'];
/** Body systems shown when the whole body opens (the rest download when switched on). */
/** Camera direction (and extra room, as fractions of the model's size) for models whose animation needs it:
 *  the eye is seen from its right side, with space in front for the object it looks at; the organ of Corti in cross-section;
 *  part frames only a piece of the model (the ear's middle and inner ear). */
export const VIEWS = { eye: { dir: [-1, 0.18, 0.12], grow: [0, 0, 0.75] }, brain: { dir: [0.55, -0.55, -0.65] }, rhodopsin: { grow: [0, 0.4, 0] },
  'brain:hearing': { dir: [0.2, -0.12, 1] },
  ear: { dir: [-0.45, 0.4, -1], part: [[0.44, 0.74], [0.44, 0.66], [0.25, 0.75]] }, organ_of_corti: { dir: [0.55, 0.5, 1], part: [[0.22, 1], [0, 1], [0, 1]] } };
export const DEFAULT_SYSTEMS = ['skeleton', 'heart', 'respiratory', 'digestive', 'urinary', 'nervous', 'arteries', 'veins', 'lymphoid', 'reproductive'];
/** The model files an item's view downloads first: for the whole body, its systems that start switched on. */
/** The systems the whole body is first drawn with; the heavy vessel and nerve networks (about 4 MB) are added as they arrive. */
export const BODY_FIRST = ['skeleton', 'heart', 'respiratory', 'digestive', 'urinary', 'lymphoid', 'reproductive'];
export const modelFiles = it => (it.level === 'body' ? (anatomy?.systems || []).filter(s => DEFAULT_SYSTEMS.includes(s.id) && BODY_FIRST.includes(s.id)).map(s => s.file)
  : it.level === 'atom' || !it.file ? [] : [it.file]);
export const LEVEL_NAME = { body: N_('common.whole_body'), organ: N_('common.organ'), tissue: N_('common.tissue'), cell: N_('common.cell'), organelle: N_('common.organelle'), molecule: N_('common.molecule'), atom: N_('common.atom') };
const ALIAS = { kidney: 'kidneys', femur: 'leg', muscle: 'leg', skin_organ: 'body', artery: 'heart', blood_vessels: 'heart', bone: 'leg', digestive: 'small_intestine' };
// organ -> tissues/cells (used in addition to each catalog item's own "parent")
const ORGAN_KIDS = {
  heart: ['cardiomyocyte', 'artery_wall', 'capillary', 'blood'], lungs: ['alveolus', 'capillary', 'blood'],
  kidneys: ['glomerulus', 'podocyte'], liver: ['liver_lobule', 'hepatocyte'], stomach: ['gastric_pit', 'parietal_cell'],
  pancreas: ['pancreatic_islet'], spleen: ['spleen_pulp', 'blood'], small_intestine: ['villus', 'enterocyte', 'smooth_muscle'],
  large_intestine: ['colon_crypt'], brain: ['neuron', 'synapse'], eye: ['retina', 'neuron'], larynx: ['skeletal_fiber', 'cartilage'],
  leg: ['skeletal_fiber', 'bone', 'nmj', 'artery_wall', 'tendon', 'nerve', 'adipose'], arm: ['skeletal_fiber', 'bone', 'nmj', 'tendon', 'nerve'], skull: ['bone'], mouth: ['bone'],
  hand: ['bone', 'skeletal_fiber', 'nmj', 'tendon', 'nerve'], foot: ['bone', 'skeletal_fiber', 'nmj', 'tendon'], spine: ['bone', 'neuron', 'nerve', 'cartilage'], ribcage: ['bone', 'collagen', 'cartilage'],
  pelvis: ['bone', 'cartilage'], diaphragm: ['skeletal_fiber', 'nmj'], tongue: ['skeletal_fiber'], trachea: ['alveolus', 'cartilage', 'smooth_muscle'], thymus: ['lymphocyte'],
  bladder: ['aquaporin', 'smooth_muscle'], gallbladder: ['hepatocyte', 'cholesterol'], male_reproductive: ['cell', 'sperm'],
  oesophagus: ['smooth_muscle'],
  body: ['skin', 'blood', 'cell', 'adipose', 'egg', 'hair_follicle'],
};
export const ELEMENTS = {
  H: { z: 1, n: 0, name: N_('data.hydrogen_atom'), col: '#f2f2f2', mass: '1.008', role: N_('data.about_62_atoms_in_body') },
  C: { z: 6, n: 6, name: N_('data.carbon_atom'), col: '#5b5b5b', mass: '12.011', role: N_('data.backbone_every_organic_molecule_four') },
  N: { z: 7, n: 7, name: N_('data.nitrogen_atom'), col: '#3a6df0', mass: '14.007', role: N_('data.in_every_amino_acid_every') },
  O: { z: 8, n: 8, name: N_('data.oxygen_atom'), col: '#e8413a', mass: '15.999', role: N_('data.about_65_body_mass_mostly') },
  P: { z: 15, n: 16, name: N_('data.phosphorus_atom'), col: '#f39b1c', mass: '30.974', role: N_('data.in_dna_s_backbone_atp') },
  S: { z: 16, n: 16, name: N_('data.sulfur_atom'), col: '#e6cf2e', mass: '32.06', role: N_('data.in_amino_acids_cysteine_methionine') },
  Fe: { z: 26, n: 30, name: N_('data.iron_atom'), col: '#c46a2c', mass: '55.845', role: N_('data.sits_in_middle_each_heme') },
};
const ELEM_FACTS = {
  H: [[N_('data.1_p_1_e'), N_('data.simplest_atom')], [N_('data.0_1_nm'), N_('data.across_about')], ['~62%', N_('data.body_s_atoms')]],
  C: [[N_('data.6_p_6_n_6'), N_('data.carbon_12')], ['4', N_('data.bonds_can_form')], ['~18%', N_('data.body_mass')]],
  N: [[N_('data.7_p_7_n_7'), N_('data.nitrogen_14')], ['~3%', N_('data.body_mass')], ['3', N_('data.bonds_usually_formed')]],
  O: [[N_('data.8_p_8_n_8'), N_('data.oxygen_16')], ['~65%', N_('data.body_mass')], ['2', N_('data.bonds_usually_formed')]],
  P: [[N_('data.15_p_16_n'), N_('data.phosphorus_31')], ['~1%', N_('data.body_mass_mostly_in_bone')], ['~85%', N_('data.body_s_phosphorus_in_bones')]],
  S: [[N_('data.16_p_16_n'), N_('data.sulfur_32')], ['~0.3%', N_('data.body_mass')], ['2', N_('data.sulfur_containing_amino_acids')]],
  Fe: [[N_('data.26_p_30_n'), N_('data.iron_56')], [N_('data.4_g'), N_('data.in_adult_body')], ['~70%', N_('data.in_haemoglobin')]],
};
const MOL_ELEMS = { water: ['O', 'H'], glucose: ['C', 'O', 'H'], atp: ['P', 'N', 'C', 'O'], heme: ['Fe', 'N', 'C'], hemoglobin: ['Fe', 'C', 'N', 'O', 'S'],
  myoglobin: ['Fe', 'C', 'N', 'O'], dna: ['P', 'N', 'C', 'O'], nucleosome: ['P', 'N', 'C'], insulin: ['S', 'C', 'N', 'O'] };

let catP = null;
export function loadCatalog() { return (catP ||= catalogs()); }
/** Every scanned part's name, label, system and centre: only the 3D view needs it, so it is fetched when a scanned model opens. */
let partsP = null;
export function loadParts() {
  return (partsP ||= fetch(import.meta.env.BASE_URL + 'models/catalog_parts.json').then(r => (r.ok ? r.json() : { parts: [] })).then(j => j.parts || []).catch(() => (partsP = null, [])));
}
async function catalogs() {
  const get = f => fetch(import.meta.env.BASE_URL + 'models/' + f).then(r => r.ok ? r.json() : null).catch(() => null);
  const [an, ce, mo] = await Promise.all([get('catalog_anatomy.json'), get('catalog_cells.json'), get('catalog_molecules.json')]);
  registerContent(contentKeys({ catalogs: [{ name: 'anatomy', cat: an }, { name: 'cells', cat: ce }, { name: 'molecules', cat: mo }], steps: STEPS, tours: TOURS }));
  items = {}; order = [];
  const add = it => { if (!items[it.id]) { items[it.id] = { children: [], ...it, children: [...(it.children || [])] }; order.push(it.id); } };
  anatomy = an;
  add({ id: 'body', level: 'body', title: N_('data.whole_human_body'), size: N_('data.1_7_m_tall_37'), scale_m: 1.7,
    summary: N_('data.real_adult_male_body_reconstructed'),
    facts: [[N_('data.37_trillion'), N_('data.cells_about_84_them_red')], ['~206', N_('data.bones')], ['~600', N_('data.skeletal_muscles')], [N_('data.100_000_km'), N_('data.blood_vessels')], ['~7×10²⁷', N_('data.atoms')]],
    source: 'BodyParts3D (DBCLS)', children: [] });
  for (const o of an?.organs || []) { add({ ...o, level: 'organ', parent: 'body', scale_m: Math.max(...o.max.map((v, i) => v - o.min[i])), size: sizeText(Math.max(...o.max.map((v, i) => v - o.min[i]))), source: 'BodyParts3D (DBCLS)' }); items.body.children.push(o.id); }
  for (const c of [...(ce?.items || []), ...(mo?.items || [])]) add(c);
  for (const [e, d] of Object.entries(ELEMENTS)) add({ id: 'atom_' + e, level: 'atom', title: d.name, size: N_('data.0_1_nm_across_nucleus'), scale_m: 1.2e-10,
    summary: d.role, cloud: d.z > 1 ? N_('data.fuzzy_cloud_shows_where_z')
      : N_('data.fuzzy_cloud_shows_where_one'),
    facts: ELEM_FACTS[e], source: 'Hydrogen-like orbitals with Slater screening', elem: e, children: [] });
  // wire parents -> children
  for (const it of Object.values(items)) {
    const p = ALIAS[it.parent] || it.parent;
    if (p && items[p] && !items[p].children.includes(it.id)) items[p].children.push(it.id);
  }
  for (const [o, kids] of Object.entries(ORGAN_KIDS)) if (items[o]) for (const k of kids) if (items[k] && !items[o].children.includes(k)) items[o].children.push(k);
  for (const it of Object.values(items)) if (it.level === 'molecule') {
    for (const e of MOL_ELEMS[it.id] || ['C', 'N', 'O', 'S']) if (items['atom_' + e] && !it.children.includes('atom_' + e)) it.children.push('atom_' + e);
  }
  for (const it of Object.values(items)) it.children = it.children.filter(k => items[k] && k !== it.id);
  for (const it of Object.values(items)) if (STEPS[it.id]) it.steps = STEPS[it.id];
  // preview pictures are files (scripts/thumbs.mjs): { id: '/thumbs/id.jpg' }
  const ids = await fetch(import.meta.env.BASE_URL + 'thumbs/index.json').then(r => (r.ok ? r.json() : [])).catch(() => []);
  thumbs = Object.fromEntries(ids.map(id => [id, `${import.meta.env.BASE_URL}thumbs/${id}.jpg`]));
  return { items, order, anatomy, thumbs };
}

/** In a right-to-left page a measurement ("~19 cm") is kept as one left-to-right run, so it doesn't read "cm 19~". */
export const ltr = s => (typeof document !== 'undefined' && document.documentElement.dir === 'rtl' ? '\u2066' + s + '\u2069' : s);
export function sizeText(m) { return ltr(localDigits(sizeRaw(m))); }   // in the reader's own digits
function sizeRaw(m) {
  if (m >= 0.1) return `~${(m * 100).toFixed(0)} cm`;
  if (m >= 1e-3) return `~${(m * 1000).toFixed(0)} mm`;
  if (m >= 1e-6) return `~${(m * 1e6).toFixed(m < 1e-5 ? 1 : 0)} µm`;
  if (m >= 1e-9) return `~${(m * 1e9).toFixed(1)} nm`;
  return `~${(m * 1e12).toFixed(0)} pm`;
}

/** An item's text in the reader's language: tr(it, 'title' | 'summary' | 'size'), trFacts(it). The one place
 *  where model text is translated (keys: src/i18n/datakeys.js; anatomy part names stay in English). */
export function tr(it, field) {
  if (!it) return '';
  if (field === 'summary' && it.cloud) return tx(it.summary) + ' ' + t(it.cloud, { z: ELEMENTS[it.elem]?.z });
  if (field === 'size' && it.scale_m && it.level === 'organ' && it.min) return sizeText(it.scale_m);
  return tx(it[field] || '');
}
export const trFacts = it => (it?.facts || []).map(([a, b]) => [tx(a), tx(b)]);
/** A short name: "Heart", "Whole body" (no "The", no brackets, no subtitle). */
/** A model's English name beside its translation when the page's script has no Latin letters ("बेसोफिल (Basophil)"),
 *  for readers who know the English word from class or are looking up what it means in their language. */
export function nameWithEnglish(it) {
  const head = s => s.replace(/\s*[:：].*$/, '');   // "Alveoli: where gas exchange happens" → "Alveoli"
  const name = head(tr(it, 'title')), en = head(EN_KEYS[it.title] || it.title).replace(/ \(.*\)$/, '');
  return en && !/[A-Za-z]/.test(name) ? `${name} (${en})` : name;
}
/** A model page's title, in the words people search with: "Alveolus: structure, function and location in 3D". */
const SEO_TITLE = { organ: N_('seo.title_organ'), tissue: N_('seo.title_cell'), cell: N_('seo.title_cell'), organelle: N_('seo.title_cell'), molecule: N_('seo.title_molecule'), atom: N_('seo.title_atom') };
export const seoTitle = it => (SEO_TITLE[it.level] ? t(SEO_TITLE[it.level], { name: nameWithEnglish(it) }) : t('common.name_human_body_explorer', { name: tr(it, 'title') }));
export const shortTitle = it => (it.id === 'body' ? t('common.whole_body') : tr(it, 'title').replace(/^The /, '').replace(/ \(.*\)$/, '').replace(/:.*$/, ''));

