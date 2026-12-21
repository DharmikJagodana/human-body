// Shared catalog: every item from the whole body down to atoms, with parent/child links, steps and preview images.
import { STEPS, TOURS } from './steps.js';
import { t, N_ } from './i18n/index.js';
export { STEPS, TOURS };
let items = {}, order = [], anatomy = null, thumbs = {};
export const LEVELS = ['body', 'organ', 'tissue', 'cell', 'organelle', 'molecule', 'atom'];
export const LEVEL_NAME = { body: N_('Whole body'), organ: N_('Organ'), tissue: N_('Tissue'), cell: N_('Cell'), organelle: N_('Organelle'), molecule: N_('Molecule'), atom: N_('Atom') };
const ALIAS = { kidney: 'kidneys', femur: 'leg', muscle: 'leg', skin_organ: 'body', artery: 'heart', blood_vessels: 'heart', bone: 'leg', digestive: 'small_intestine' };
// organ -> tissues/cells (used in addition to each catalog item's own "parent")
const ORGAN_KIDS = {
  heart: ['cardiomyocyte', 'artery_wall', 'capillary', 'blood'], lungs: ['alveolus', 'capillary', 'blood'],
  kidneys: ['glomerulus', 'podocyte'], liver: ['liver_lobule', 'hepatocyte'], stomach: ['gastric_pit', 'parietal_cell'],
  pancreas: ['pancreatic_islet'], spleen: ['spleen_pulp', 'blood'], small_intestine: ['villus', 'enterocyte'],
  large_intestine: ['colon_crypt'], brain: ['neuron', 'synapse'], eye: ['neuron'], larynx: ['skeletal_fiber'],
  leg: ['skeletal_fiber', 'bone', 'nmj', 'artery_wall'], arm: ['skeletal_fiber', 'bone', 'nmj'], skull: ['bone'], mouth: ['bone'],
  body: ['skin', 'blood', 'cell'],
};
export const ELEMENTS = {
  H: { z: 1, n: 0, name: N_('Hydrogen atom'), col: '#f2f2f2', mass: '1.008', role: N_('About 62% of the atoms in the body; in water and every organic molecule.') },
  C: { z: 6, n: 6, name: N_('Carbon atom'), col: '#5b5b5b', mass: '12.011', role: N_('The backbone of every organic molecule: four bonds let it build chains and rings.') },
  N: { z: 7, n: 7, name: N_('Nitrogen atom'), col: '#3a6df0', mass: '14.007', role: N_('In every amino acid and every DNA base.') },
  O: { z: 8, n: 8, name: N_('Oxygen atom'), col: '#e8413a', mass: '15.999', role: N_('About 65% of body mass (mostly in water). Accepts electrons at the end of respiration.') },
  P: { z: 15, n: 16, name: N_('Phosphorus atom'), col: '#f39b1c', mass: '30.974', role: N_('In DNA\'s backbone, ATP\'s energy-carrying phosphates and bone mineral.') },
  S: { z: 16, n: 16, name: N_('Sulfur atom'), col: '#e6cf2e', mass: '32.06', role: N_('In the amino acids cysteine and methionine; disulfide bridges hold proteins (like insulin) in shape.') },
  Fe: { z: 26, n: 30, name: N_('Iron atom'), col: '#c46a2c', mass: '55.845', role: N_('Sits in the middle of each heme and binds one O₂. An adult has only about 4 g of it.') },
};
const ELEM_FACTS = {
  H: [[N_('1 p⁺, 1 e⁻'), N_('the simplest atom')], [N_('~0.1 nm'), N_('across (about)')], [N_('~62%'), N_('of the body\'s atoms')]],
  C: [[N_('6 p⁺, 6 n, 6 e⁻'), N_('carbon-12')], [N_('4'), N_('bonds it can form')], [N_('~18%'), N_('of body mass')]],
  N: [[N_('7 p⁺, 7 n, 7 e⁻'), N_('nitrogen-14')], [N_('~3%'), N_('of body mass')], [N_('3'), N_('bonds usually formed')]],
  O: [[N_('8 p⁺, 8 n, 8 e⁻'), N_('oxygen-16')], [N_('~65%'), N_('of body mass')], [N_('2'), N_('bonds usually formed')]],
  P: [[N_('15 p⁺, 16 n'), N_('phosphorus-31')], [N_('~1%'), N_('of body mass, mostly in bone')], [N_('~85%'), N_('of the body\'s phosphorus is in bones and teeth')]],
  S: [[N_('16 p⁺, 16 n'), N_('sulfur-32')], [N_('~0.3%'), N_('of body mass')], [N_('2'), N_('sulfur-containing amino acids')]],
  Fe: [[N_('26 p⁺, 30 n'), N_('iron-56')], [N_('~4 g'), N_('in an adult body')], [N_('~70%'), N_('of it in haemoglobin')]],
};
const MOL_ELEMS = { water: ['O', 'H'], glucose: ['C', 'O', 'H'], atp: ['P', 'N', 'C', 'O'], heme: ['Fe', 'N', 'C'], hemoglobin: ['Fe', 'C', 'N', 'O', 'S'],
  myoglobin: ['Fe', 'C', 'N', 'O'], dna: ['P', 'N', 'C', 'O'], nucleosome: ['P', 'N', 'C'], insulin: ['S', 'C', 'N', 'O'] };

let catP = null;
export function loadCatalog() { return (catP ||= catalogs()); }
async function catalogs() {
  const get = f => fetch(import.meta.env.BASE_URL + 'models/' + f).then(r => r.ok ? r.json() : null).catch(() => null);
  const [an, ce, mo] = await Promise.all([get('catalog_anatomy.json'), get('catalog_cells.json'), get('catalog_molecules.json')]);
  items = {}; order = [];
  const add = it => { if (!items[it.id]) { items[it.id] = { children: [], ...it, children: [...(it.children || [])] }; order.push(it.id); } };
  anatomy = an;
  add({ id: 'body', level: 'body', title: N_('The whole human body'), size: N_('~1.7 m tall, ~37 trillion cells'), scale_m: 1.7,
    summary: N_('A real adult male body reconstructed from medical scans: every bone, muscle, vessel, nerve and organ is a separate 3D part. Switch systems on and off, click any part to name it, or pick an organ to zoom into.'),
    facts: [[N_('~37 trillion'), N_('cells (about 84% of them red blood cells)')], ['~206', N_('bones')], ['~600', N_('skeletal muscles')], [N_('~100,000 km'), N_('of blood vessels')], ['~7×10²⁷', N_('atoms')]],
    source: 'BodyParts3D (DBCLS)', children: [] });
  for (const o of an?.organs || []) { add({ ...o, level: 'organ', parent: 'body', scale_m: Math.max(...o.max.map((v, i) => v - o.min[i])), size: sizeText(Math.max(...o.max.map((v, i) => v - o.min[i]))), source: 'BodyParts3D (DBCLS)' }); items.body.children.push(o.id); }
  for (const c of [...(ce?.items || []), ...(mo?.items || [])]) add(c);
  for (const [e, d] of Object.entries(ELEMENTS)) add({ id: 'atom_' + e, level: 'atom', title: d.name, size: N_('~0.1 nm across (the nucleus is ~100,000× smaller)'), scale_m: 1.2e-10,
    summary: d.role, cloud: d.z > 1 ? N_('The fuzzy cloud shows where its {z} electrons are likely to be found; brighter = more likely. Electrons fill shells: inner ones held tightly, outer (valence) ones do the bonding.')
      : N_('The fuzzy cloud shows where its one electron is likely to be found; brighter = more likely.'),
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
  thumbs = await get('thumbs.json') || {};
  return { items, order, anatomy, thumbs };
}

export function sizeText(m) {
  if (m >= 0.1) return `~${(m * 100).toFixed(0)} cm`;
  if (m >= 1e-3) return `~${(m * 1000).toFixed(0)} mm`;
  if (m >= 1e-6) return `~${(m * 1e6).toFixed(m < 1e-5 ? 1 : 0)} µm`;
  if (m >= 1e-9) return `~${(m * 1e9).toFixed(1)} nm`;
  return `~${(m * 1e12).toFixed(0)} pm`;
}

/** An item's text in the reader's language: tr(it, 'title' | 'summary' | 'size'), trFacts(it). The one place
 *  where model text is translated (catalog text is English; anatomy part names stay in English). */
export function tr(it, field) {
  if (!it) return '';
  if (field === 'summary' && it.cloud) return t(it.summary) + ' ' + t(it.cloud, { z: ELEMENTS[it.elem]?.z });
  if (field === 'size' && it.scale_m && it.level === 'organ') return sizeText(it.scale_m);
  return t(it[field] || '');
}
export const trFacts = it => (it?.facts || []).map(([a, b]) => [t(a), t(b)]);
/** A short name: "Heart", "Whole body" (no "The", no brackets, no subtitle). */
export const shortTitle = it => (it.id === 'body' ? t('Whole body') : tr(it, 'title').replace(/^The /, '').replace(/ \(.*\)$/, '').replace(/:.*$/, ''));

