// The glossary: short, plain meanings of the words the site uses. In the panel and the captions the first use of
// a term in each block is underlined; it opens a small card with its meaning and a link to its own 3D model.
// The full list is the /glossary/ page (gallery.js; prerendered by scripts/prerender.mjs).
// Each term has three keys: gloss.<id> (the term), gloss.<id>_def (its meaning) and gloss.<id>_forms, the words
// that stand for it in running text in that language, comma-separated (plurals, other spellings). In Gujarati a
// case ending may follow a form (કૉક્લિયામાં), so matching allows those.
import { t, N_, getLang } from './i18n/index.js';
import { href, parse } from './router.js';

/** [id, model to open (or null), term key, meaning key, forms key] */
export const TERMS = [
  ['atrium', 'heart', N_('gloss.atrium'), N_('gloss.atrium_def'), N_('gloss.atrium_forms')],
  ['ventricle', 'heart', N_('gloss.ventricle'), N_('gloss.ventricle_def'), N_('gloss.ventricle_forms')],
  ['valve', 'heart', N_('gloss.valve'), N_('gloss.valve_def'), N_('gloss.valve_forms')],
  ['artery', 'artery_wall', N_('gloss.artery'), N_('gloss.artery_def'), N_('gloss.artery_forms')],
  ['vein', null, N_('gloss.vein'), N_('gloss.vein_def'), N_('gloss.vein_forms')],
  ['capillary', 'capillary', N_('gloss.capillary'), N_('gloss.capillary_def'), N_('gloss.capillary_forms')],
  ['aorta', 'heart', N_('gloss.aorta'), N_('gloss.aorta_def'), N_('gloss.aorta_forms')],
  ['plasma', 'blood', N_('gloss.plasma'), N_('gloss.plasma_def'), N_('gloss.plasma_forms')],
  ['haemoglobin', 'hemoglobin', N_('gloss.haemoglobin'), N_('gloss.haemoglobin_def'), N_('gloss.haemoglobin_forms')],
  ['heme', 'heme', N_('gloss.heme'), N_('gloss.heme_def'), N_('gloss.heme_forms')],
  ['alveolus', 'alveolus', N_('gloss.alveolus'), N_('gloss.alveolus_def'), N_('gloss.alveolus_forms')],
  ['bronchi', 'lungs', N_('gloss.bronchi'), N_('gloss.bronchi_def'), N_('gloss.bronchi_forms')],
  ['trachea', 'lungs', N_('gloss.trachea'), N_('gloss.trachea_def'), N_('gloss.trachea_forms')],
  ['diaphragm', 'lungs', N_('gloss.diaphragm'), N_('gloss.diaphragm_def'), N_('gloss.diaphragm_forms')],
  ['surfactant', 'alveolus', N_('gloss.surfactant'), N_('gloss.surfactant_def'), N_('gloss.surfactant_forms')],
  ['oesophagus', 'stomach', N_('gloss.oesophagus'), N_('gloss.oesophagus_def'), N_('gloss.oesophagus_forms')],
  ['duodenum', 'small_intestine', N_('gloss.duodenum'), N_('gloss.duodenum_def'), N_('gloss.duodenum_forms')],
  ['villus', 'villus', N_('gloss.villus'), N_('gloss.villus_def'), N_('gloss.villus_forms')],
  ['bile', 'liver', N_('gloss.bile'), N_('gloss.bile_def'), N_('gloss.bile_forms')],
  ['pancreas', 'pancreas', N_('gloss.pancreas'), N_('gloss.pancreas_def'), N_('gloss.pancreas_forms')],
  ['enzyme', null, N_('gloss.enzyme'), N_('gloss.enzyme_def'), N_('gloss.enzyme_forms')],
  ['chyme', 'stomach', N_('gloss.chyme'), N_('gloss.chyme_def'), N_('gloss.chyme_forms')],
  ['mucus', 'gastric_pit', N_('gloss.mucus'), N_('gloss.mucus_def'), N_('gloss.mucus_forms')],
  ['nephron', 'kidneys', N_('gloss.nephron'), N_('gloss.nephron_def'), N_('gloss.nephron_forms')],
  ['glomerulus', 'glomerulus', N_('gloss.glomerulus'), N_('gloss.glomerulus_def'), N_('gloss.glomerulus_forms')],
  ['ureter', 'kidneys', N_('gloss.ureter'), N_('gloss.ureter_def'), N_('gloss.ureter_forms')],
  ['neuron', 'neuron', N_('gloss.neuron'), N_('gloss.neuron_def'), N_('gloss.neuron_forms')],
  ['axon', 'neuron', N_('gloss.axon'), N_('gloss.axon_def'), N_('gloss.axon_forms')],
  ['dendrite', 'neuron', N_('gloss.dendrite'), N_('gloss.dendrite_def'), N_('gloss.dendrite_forms')],
  ['myelin', 'neuron', N_('gloss.myelin'), N_('gloss.myelin_def'), N_('gloss.myelin_forms')],
  ['synapse', 'synapse', N_('gloss.synapse'), N_('gloss.synapse_def'), N_('gloss.synapse_forms')],
  ['neurotransmitter', 'synapse', N_('gloss.neurotransmitter'), N_('gloss.neurotransmitter_def'), N_('gloss.neurotransmitter_forms')],
  ['channel', 'k_channel', N_('gloss.channel'), N_('gloss.channel_def'), N_('gloss.channel_forms')],
  ['receptor', null, N_('gloss.receptor'), N_('gloss.receptor_def'), N_('gloss.receptor_forms')],
  ['retina', 'retina', N_('gloss.retina'), N_('gloss.retina_def'), N_('gloss.retina_forms')],
  ['rods', 'retina', N_('gloss.rods'), N_('gloss.rods_def'), N_('gloss.rods_forms')],
  ['cones', 'retina', N_('gloss.cones'), N_('gloss.cones_def'), N_('gloss.cones_forms')],
  ['rhodopsin', 'rhodopsin', N_('gloss.rhodopsin'), N_('gloss.rhodopsin_def'), N_('gloss.rhodopsin_forms')],
  ['cornea', 'eye', N_('gloss.cornea'), N_('gloss.cornea_def'), N_('gloss.cornea_forms')],
  ['cochlea', 'ear', N_('gloss.cochlea'), N_('gloss.cochlea_def'), N_('gloss.cochlea_forms')],
  ['eardrum', 'ear', N_('gloss.eardrum'), N_('gloss.eardrum_def'), N_('gloss.eardrum_forms')],
  ['ossicles', 'ear', N_('gloss.ossicles'), N_('gloss.ossicles_def'), N_('gloss.ossicles_forms')],
  ['stereocilia', 'organ_of_corti', N_('gloss.stereocilia'), N_('gloss.stereocilia_def'), N_('gloss.stereocilia_forms')],
  ['sarcomere', 'sarcomere', N_('gloss.sarcomere'), N_('gloss.sarcomere_def'), N_('gloss.sarcomere_forms')],
  ['actin', 'actin', N_('gloss.actin'), N_('gloss.actin_def'), N_('gloss.actin_forms')],
  ['myosin', 'myosin', N_('gloss.myosin'), N_('gloss.myosin_def'), N_('gloss.myosin_forms')],
  ['tendon', 'arm', N_('gloss.tendon'), N_('gloss.tendon_def'), N_('gloss.tendon_forms')],
  ['cartilage', null, N_('gloss.cartilage'), N_('gloss.cartilage_def'), N_('gloss.cartilage_forms')],
  ['collagen', 'collagen', N_('gloss.collagen'), N_('gloss.collagen_def'), N_('gloss.collagen_forms')],
  ['membrane', 'cell', N_('gloss.membrane'), N_('gloss.membrane_def'), N_('gloss.membrane_forms')],
  ['mitochondrion', 'mitochondrion', N_('gloss.mitochondrion'), N_('gloss.mitochondrion_def'), N_('gloss.mitochondrion_forms')],
  ['nucleus', 'cell', N_('gloss.nucleus'), N_('gloss.nucleus_def'), N_('gloss.nucleus_forms')],
  ['ribosome', 'cell', N_('gloss.ribosome'), N_('gloss.ribosome_def'), N_('gloss.ribosome_forms')],
  ['dna', 'dna', N_('gloss.dna'), N_('gloss.dna_def'), N_('gloss.dna_forms')],
  ['atp', 'atp', N_('gloss.atp'), N_('gloss.atp_def'), N_('gloss.atp_forms')],
  ['protein', null, N_('gloss.protein'), N_('gloss.protein_def'), N_('gloss.protein_forms')],
  ['amino_acid', null, N_('gloss.amino_acid'), N_('gloss.amino_acid_def'), N_('gloss.amino_acid_forms')],
  ['insulin', 'insulin', N_('gloss.insulin'), N_('gloss.insulin_def'), N_('gloss.insulin_forms')],
  ['glucose', 'glucose', N_('gloss.glucose'), N_('gloss.glucose_def'), N_('gloss.glucose_forms')],
  ['glycogen', 'hepatocyte', N_('gloss.glycogen'), N_('gloss.glycogen_def'), N_('gloss.glycogen_forms')],
  ['hormone', 'pancreatic_islet', N_('gloss.hormone'), N_('gloss.hormone_def'), N_('gloss.hormone_forms')],
  ['antibody', 'antibody', N_('gloss.antibody'), N_('gloss.antibody_def'), N_('gloss.antibody_forms')],
  ['epithelium', 'enterocyte', N_('gloss.epithelium'), N_('gloss.epithelium_def'), N_('gloss.epithelium_forms')],
  ['molecule', 'water', N_('gloss.molecule'), N_('gloss.molecule_def'), N_('gloss.molecule_forms')],
  ['atom', 'atom_Fe', N_('gloss.atom'), N_('gloss.atom_def'), N_('gloss.atom_forms')],
  ['tissue', null, N_('gloss.tissue'), N_('gloss.tissue_def'), N_('gloss.tissue_forms')],
  ['organelle', 'mitochondrion', N_('gloss.organelle'), N_('gloss.organelle_def'), N_('gloss.organelle_forms')],];

// ---------- finding the terms in text
const SUFFIX = {
  gu: '(?:માંથી|માંની|માંનું|માંનો|માંના|માં|નાં|ના|ની|નો|નું|ને|થી|એ)?',
  bn: '(?:গুলোর|গুলোতে|গুলো|গুলির|গুলি|দের|টির|টি|টা|ের|এর|তে|কে|য়|র|ে)?',
};
// Arabic joins the article and some prepositions to the word: الشريان, والشريان, بالشريان, للشريان
const PREFIX = { ar: '(?:وال|بال|فال|كال|لل|ال|و|ب|ل|ف)?' };
const NOSPACE = new Set(['zh', 'ja', 'th']);   // no spaces between words: a term is found wherever it stands
// languages that join endings straight onto a word (Tamil இதயத்தில், Korean 심장은, Turkish kalbin): a form may be followed
// by a few more letters
const JOINED = new Set(['ta', 'te', 'kn', 'ml', 'mr', 'ko', 'tr', 'pa', 'ne', 'ur', 'fa']);
// a term followed by these letters is another word, not an ending (retina → retinal, the molecule in rhodopsin)
const NOT_ENDING = /^(?:ಲ್|ல்|ల్|ൽ|ाल|ਲ|ال|ل)/u;   // i18n-ignore: script letters, not text
const cache = {};
const unmark = s => s.replace(/[⟦⟧]/g, '');   // the pseudo-locale's brackets (CI fixture)
function matcher(lang = getLang()) {
  if (cache[lang]) return cache[lang];
  const byForm = new Map();
  for (const [id, , , , forms] of TERMS) for (const f of unmark(t(forms)).split(',').map(s => s.trim()).filter(Boolean)) byForm.set(f.toLowerCase(), id);
  const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const alt = [...byForm.keys()].sort((a, b) => b.length - a.length).map(esc).join('|');
  // groups: 1 a joined prefix (Arabic), 2 the term, then a case ending; only the term is underlined
  const re = NOSPACE.has(lang) ? new RegExp(`()(${alt})`, 'giu')
    : new RegExp(`(?<![\\p{L}\\p{M}\\p{N}])(${PREFIX[lang] || ''})(${alt})${SUFFIX[lang] || (JOINED.has(lang) ? '[\\p{L}\\p{M}\\u200c]{0,6}' : '')}(?![\\p{L}\\p{M}\\p{N}])`, 'giu');
  return (cache[lang] = { re, byForm });
}

/** Underline the first use of each term in an element, or once across a list of them (a run of steps), skipping
 *  links and buttons. Returns the element. */
export function gloss(roots) {
  const { re, byForm } = matcher();
  const seen = new Set();
  for (const root of [roots].flat()) {
    if (!root) continue;
    const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode: n => (n.parentElement.closest('a,button,.gl,input,select,textarea') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
    });
    const nodes = []; while (walk.nextNode()) nodes.push(walk.currentNode);
    for (const node of nodes) {
      const text = node.nodeValue, parts = [];
      let last = 0, m;
      re.lastIndex = 0;
      while ((m = re.exec(text))) {
        const [all, pre, term] = m, id = byForm.get(term.toLowerCase());
        if (!id || seen.has(id)) continue;
        if (JOINED.has(getLang()) && id === 'retina' && NOT_ENDING.test(all.slice(pre.length + term.length))) continue;
        seen.add(id);
        parts.push(text.slice(last, m.index) + pre);
        const b = document.createElement('button');
        b.type = 'button'; b.className = 'gl'; b.dataset.g = id; b.textContent = term;
        b.setAttribute('aria-haspopup', 'dialog'); b.setAttribute('aria-expanded', 'false');
        parts.push(b, all.slice(pre.length + term.length));   // a case ending stays plain text
        last = m.index + m[0].length;
      }
      if (!parts.length) continue;
      parts.push(text.slice(last));
      node.replaceWith(...parts.filter(p => p !== ''));
    }
  }
  return roots;
}

// ---------- the card
let card = null, from = null;
const mk = (tag, cls = '', text = '') => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
function close(refocus = true) {
  if (!card || card.hidden) return;
  card.hidden = true;
  from?.setAttribute('aria-expanded', 'false');
  if (refocus && from?.isConnected) from.focus({ preventScroll: true });
  from = null;
}
function place(btn) {
  const r = btn.getBoundingClientRect(), w = Math.min(340, innerWidth - 24);
  card.style.width = w + 'px';
  card.style.left = Math.max(12, Math.min(r.left, innerWidth - w - 12)) + 'px';
  const h = card.offsetHeight, below = r.bottom + 8 + h < innerHeight - 8;
  card.style.top = (below ? r.bottom + 8 : Math.max(8, r.top - h - 8)) + 'px';
}
function open(btn) {
  const T = TERMS.find(x => x[0] === btn.dataset.g); if (!T) return;
  if (!card) {
    card = mk('div', 'glcard'); card.id = 'glcard'; card.hidden = true; card.tabIndex = -1;
    card.setAttribute('role', 'dialog'); card.setAttribute('aria-labelledby', 'glcard-term'); card.setAttribute('aria-describedby', 'glcard-def');
    document.body.append(card);
    card.addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); } });
    card.addEventListener('focusout', e => { if (!card.contains(e.relatedTarget) && e.relatedTarget !== from) close(false); });
    card.addEventListener('click', e => { if (e.target.closest('a')) close(false); });
    document.addEventListener('pointerdown', e => { if (!card.hidden && !card.contains(e.target) && !e.target.closest('.gl')) close(false); }, true);
    addEventListener('scroll', () => {   // the panel scrolls: keep the card by its word, or close it once the word is gone
      if (card.hidden || !from) return;
      const r = from.getBoundingClientRect();
      if (r.bottom < 0 || r.top > innerHeight || !from.isConnected) close(false); else place(from);
    }, true);
    addEventListener('resize', () => close(false));
  }
  if (from === btn && !card.hidden) { close(); return; }
  close(false);
  const [id, model, term, def] = T;
  const x = mk('button', 'gl-x', '×'); x.type = 'button'; x.setAttribute('aria-label', t('app.close')); x.addEventListener('click', () => close());
  const h = mk('p', 'gl-term', t(term)); h.id = 'glcard-term';
  const p = mk('p', 'gl-def', t(def)); p.id = 'glcard-def';
  const links = mk('p', 'gl-links');
  const here = parse().kind === 'explore' ? parse().id : null;
  if (model && model !== here) { const a = mk('a', '', t('gloss.see_3d')); a.href = href('explore', model); links.append(a); }
  const all = mk('a', '', t('gloss.all_terms')); all.href = href('glossary') + '#g-' + id; links.append(all);
  card.replaceChildren(mk('p', 'gl-kicker', t('gloss.kicker')), h, p, links, x);
  card.hidden = false; from = btn; btn.setAttribute('aria-expanded', 'true'); btn.setAttribute('aria-controls', 'glcard');
  place(btn);
  card.focus({ preventScroll: true });
}
/** Wire the underlined words once: a click (or Enter / Space, since they are buttons) opens the card. */
export function initGlossary() {
  document.addEventListener('click', e => { const b = e.target.closest('.gl'); if (b) { e.preventDefault(); e.stopPropagation(); open(b); } }, true);
  addEventListener('hb:route', () => close(false));
  addEventListener('popstate', () => close(false));
}
/** Every term, sorted in this language: [{ id, model, term, def }] */
export function glossaryList() {
  const col = new Intl.Collator(getLang());
  return TERMS.map(([id, model, term, def]) => ({ id, model, term: t(term), def: t(def) })).sort((a, b) => col.compare(a.term, b.term));
}
