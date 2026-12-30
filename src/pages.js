// Text pages built from the catalog, the same in the app (src/modules/pages.js) and in the pre-rendered HTML
// (scripts/prerender.mjs), so readers and search engines get one text:
//   /systems/          the body systems, what each one does         /systems/digestive/   one system and its models
//   /elements/         what the body is made of: its elements and atoms
//   /support/          how to support the project (GitHub Sponsors) and other ways to help
//   /glossary/alveolus/ one body word: its meaning, its 3D model, the lessons it comes up in, and the word in every language
//   /molecules/        molecules of life (DNA, RNA, proteins, sugars, fats), grouped   /molecules/glucose/   one of them
//   /offline/          using it without internet: install as an app, save lessons or everything (src/offline.js)
// Each builder returns { title, h1, description, trail: [[name, url]…], html } (html without the trail).
import { t, tx, N_, num, LANGS, getLang, DEFAULT } from './i18n/index.js';
import { href } from './router.js';
import { tr, sizeText, ltr, LEVEL_NAME, TOURS } from './data.js';
import { TERMS, modelLink, relatedTerms } from './glossary.js';
import { READY } from './lessons/ready.js';
import { MOLS, MOL_FAMILIES, molById, molForTerm } from './molecules.js';

export const SPONSOR_URL = 'https://github.com/sponsors/DharmikJagodana';
export const REPO_URL = 'https://github.com/DharmikJagodana/human-body';

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const a = (url, text, ext = false) => `<a href="${esc(url)}"${ext ? ' rel="noopener"' : ''}>${esc(text)}</a>`;
const sizeOf = it => (it.scale_m ? sizeText(it.scale_m) : tr(it, 'size'));
const home = () => [t('seo.home'), href('home')];

// ---------------------------------------------------------------- body systems
/** The models that belong to each system, organ first, then down to its cells and molecules. */
export const SYSTEM_MODELS = {
  skin: ['skin', 'hair_follicle', 'melanocyte', 'adipose', 'cell', 'collagen', 'keratin'],
  skeleton: ['skull', 'spine', 'ribcage', 'pelvis', 'mouth', 'arm', 'hand', 'leg', 'foot', 'bone', 'cartilage', 'osteocyte', 'collagen'],
  muscles: ['arm', 'hand', 'leg', 'foot', 'diaphragm', 'tongue', 'tendon', 'smooth_muscle', 'skeletal_fiber', 'sarcomere', 'nmj', 'actin', 'myosin', 'myoglobin'],
  arteries: ['heart', 'artery_wall', 'capillary', 'blood'],
  veins: ['heart', 'capillary', 'blood', 'rbc'],
  nervous: ['brain', 'eye', 'ear', 'spine', 'nerve', 'neuron', 'synapse', 'retina', 'organ_of_corti', 'na_k_pump', 'k_channel', 'rhodopsin'],
  digestive: ['mouth', 'tongue', 'oesophagus', 'stomach', 'liver', 'gallbladder', 'pancreas', 'small_intestine', 'large_intestine', 'gastric_pit', 'parietal_cell', 'liver_lobule', 'hepatocyte', 'villus', 'enterocyte', 'colon_crypt', 'glucose'],
  respiratory: ['lungs', 'trachea', 'diaphragm', 'larynx', 'alveolus', 'capillary', 'hemoglobin'],
  heart: ['heart', 'cardiomyocyte', 'blood', 'capillary'],
  urinary: ['kidneys', 'bladder', 'adrenal_glands', 'glomerulus', 'podocyte', 'aquaporin'],
  lymphoid: ['spleen', 'thymus', 'thyroid', 'adrenal_glands', 'spleen_pulp', 'larynx', 'pancreatic_islet', 'insulin', 'lymphocyte', 'antibody'],
  reproductive: ['male_reproductive', 'sperm', 'egg'],
};
const SYSTEM_ABOUT = {
  skin: N_('systems.about_skin'), skeleton: N_('systems.about_skeleton'), muscles: N_('systems.about_muscles'), arteries: N_('systems.about_arteries'),
  veins: N_('systems.about_veins'), nervous: N_('systems.about_nervous'), digestive: N_('systems.about_digestive'), respiratory: N_('systems.about_respiratory'),
  heart: N_('systems.about_heart'), urinary: N_('systems.about_urinary'), lymphoid: N_('systems.about_lymphoid'), reproductive: N_('systems.about_reproductive'),
};
const systemsOf = anatomy => (anatomy?.systems || []).filter(s => SYSTEM_ABOUT[s.id]);
/** The systems an item belongs to (for a link from its page). */
export const systemsWith = (anatomy, id) => systemsOf(anatomy).filter(s => SYSTEM_MODELS[s.id]?.includes(id));

function systemsHub(anatomy) {
  const h1 = t('systems.title'), trail = [home(), [h1, href('systems')]];
  const html = `<h1>${esc(h1)}</h1><p>${esc(t('systems.intro'))}</p>` + systemsOf(anatomy).map(s =>
    `<h2>${a(href('systems', s.id), tx(s.title))}</h2><p>${esc(t(SYSTEM_ABOUT[s.id]))}</p>`).join('')
    + `<p>${a(href('elements'), t('elements.title'))}</p>`;
  return { title: t('systems.page_title'), h1, description: t('seo.systems_description'), trail, html };
}
function systemPage(anatomy, items, id) {
  const s = systemsOf(anatomy).find(x => x.id === id);
  if (!s) return null;
  const h1 = tx(s.title), about = t(SYSTEM_ABOUT[id]);
  const trail = [home(), [t('systems.title'), href('systems')], [h1, href('systems', id)]];
  const models = (SYSTEM_MODELS[id] || []).filter(k => items[k]);
  const html = `<h1>${esc(h1)}</h1><p>${esc(tx(s.summary))}</p>`
    + `<h2>${esc(t('systems.what_does'))}</h2><p>${esc(about)}</p>`
    + (s.count ? `<p>${esc(t('systems.parts_n', { n: num(s.count) }))} · ${a(href('explore', 'body'), t('systems.see_body'))}</p>` : '')
    + (models.length ? `<h2>${esc(t('systems.explore'))}</h2><ul>${models.map(k => `<li>${a(href('explore', k), tr(items[k], 'title'))} · ${esc(t(LEVEL_NAME[items[k].level]))} · ${esc(sizeOf(items[k]))}</li>`).join('')}</ul>` : '')
    + `<h2>${esc(t('systems.others'))}</h2><ul>${systemsOf(anatomy).filter(x => x.id !== id).map(x => `<li>${a(href('systems', x.id), tx(x.title))}</li>`).join('')}</ul>`;
  return { title: t('systems.title_one', { name: h1 }), h1, description: about, trail, html, about: h1 };
}

// ---------------------------------------------------------------- elements
// Share of body mass and of atoms in an adult (rounded; after Frieden 1972 and Emsley, Nature's Building Blocks)
export const BODY_ELEMENTS = [
  ['O', 65, 24], ['C', 18.5, 12], ['H', 9.5, 62], ['N', 3.2, 1.1], ['Ca', 1.5, 0.22], ['P', 1.0, 0.22],
  ['K', 0.4, 0.03], ['S', 0.3, 0.04], ['Na', 0.2, 0.03], ['Cl', 0.2, 0.02], ['Mg', 0.1, 0.01], ['Fe', 0.006, 0.0007],
];
const EL_NAME = { O: N_('elements.n_o'), C: N_('elements.n_c'), H: N_('elements.n_h'), N: N_('elements.n_n'), Ca: N_('elements.n_ca'), P: N_('elements.n_p'),
  K: N_('elements.n_k'), S: N_('elements.n_s'), Na: N_('elements.n_na'), Cl: N_('elements.n_cl'), Mg: N_('elements.n_mg'), Fe: N_('elements.n_fe') };
const EL_WHERE = { O: N_('elements.w_o'), C: N_('elements.w_c'), H: N_('elements.w_h'), N: N_('elements.w_n'), Ca: N_('elements.w_ca'), P: N_('elements.w_p'),
  K: N_('elements.w_k'), S: N_('elements.w_s'), Na: N_('elements.w_na'), Cl: N_('elements.w_cl'), Mg: N_('elements.w_mg'), Fe: N_('elements.w_fe') };
const pct = v => ltr(num(v / 100, v >= 1 ? { style: 'percent', maximumFractionDigits: 1 } : { style: 'percent', maximumSignificantDigits: 2 }));
const in70 = p => { const g = 70000 * p / 100; return ltr(g >= 1000 ? num(g / 1000, { style: 'unit', unit: 'kilogram', maximumSignificantDigits: 3 }) : num(g, { style: 'unit', unit: 'gram', maximumSignificantDigits: 2 })); };

function elementsPage(items) {
  const h1 = t('elements.title'), trail = [home(), [h1, href('elements')]];
  const row = ([e, m, n]) => `<tr><th scope="row">${esc(t(EL_NAME[e]))} <span lang="zxx">(${e})</span></th><td>${pct(m)}</td><td>${pct(n)}</td><td>${in70(m)}</td>`   // i18n-ignore: markup, its text comes from t()
    + `<td>${esc(t(EL_WHERE[e]))}${items['atom_' + e] ? ' ' + a(href('explore', 'atom_' + e), t('elements.see_3d')) : ''}</td></tr>`;
  const mols = ['water', 'glucose', 'atp', 'dna', 'hemoglobin', 'collagen'].filter(k => items[k]);
  const html = `<h1>${esc(h1)}</h1><p>${esc(t('elements.intro'))}</p>`
    + `<h2>${esc(t('elements.h_table'))}</h2><div class="tablewrap" role="region" tabindex="0" aria-label="${esc(t('elements.h_table'))}"><table><thead><tr>`   // i18n-ignore: markup, its text comes from t()
    + [N_('elements.c_element'), N_('elements.c_mass'), N_('elements.c_atoms'), N_('elements.c_70'), N_('elements.c_where')].map(k => `<th scope="col">${esc(t(k))}</th>`).join('')
    + `</tr></thead><tbody>${BODY_ELEMENTS.map(row).join('')}</tbody></table></div>`
    + `<h2>${esc(t('elements.why_h'))}</h2><p>${esc(t('elements.why_p'))}</p>`
    + `<h2>${esc(t('elements.next_h'))}</h2><p>${esc(t('elements.next_p'))}</p><ul>${mols.map(k => `<li>${a(href('explore', k), tr(items[k], 'title'))}</li>`).join('')}</ul>`
    + `<p>${a(href('molecules'), t('mols.title'))} · ${a(href('systems'), t('systems.title'))}</p>`;
  return { title: t('elements.page_title'), h1, description: t('seo.elements_description'), trail, html };
}

// ---------------------------------------------------------------- support
function supportPage() {
  const h1 = t('support.title'), trail = [home(), [h1, href('support')]];
  const li = k => `<li>${esc(t(k))}</li>`;
  const html = `<h1>${esc(h1)}</h1><p>${esc(t('support.intro'))}</p>`
    + `<h2>${esc(t('support.sponsor_h'))}</h2><p>${esc(t('support.sponsor_p'))}</p><p><a class="btn primary sponsor" href="${SPONSOR_URL}" rel="noopener">${esc(t('support.sponsor_btn'))}</a></p>`   // i18n-ignore: markup, its text comes from t()
    + `<h2>${esc(t('support.goes_h'))}</h2><ul>${li(N_('support.goes_1'))}${li(N_('support.goes_2'))}${li(N_('support.goes_3'))}</ul>`
    + `<h2>${esc(t('support.free_h'))}</h2><ul>`
    + `<li>${a(REPO_URL, t('support.star'), true)}</li><li>${esc(t('support.share'))}</li>`
    + `<li>${a(REPO_URL + '/issues', t('support.report'), true)}</li><li>${a(REPO_URL + '/tree/main/src/i18n/locales', t('support.translate'), true)}</li></ul>`;
  return { title: t('common.name_human_body_explorer', { name: h1 }), h1, description: t('seo.support_description'), trail, html };
}

// ---------------------------------------------------------------- offline (the controls are added in the app: src/offline.js)
function offlinePage() {
  const h1 = t('offline.title'), trail = [home(), [h1, href('offline')]];
  const li = k => `<li>${esc(t(k))}</li>`;
  const html = `<h1>${esc(h1)}</h1><p>${esc(t('offline.intro'))}</p>`
    + `<h2>${esc(t('offline.h_how'))}</h2><ul>${li(N_('offline.how_1'))}${li(N_('offline.how_2'))}${li(N_('offline.how_3'))}</ul>`
    + `<div id="offlinePanel"></div>`   // i18n-ignore: an empty slot for the offline controls
    + `<h2>${esc(t('offline.h_install'))}</h2><ul>${li(N_('offline.install_android'))}${li(N_('offline.install_ios'))}${li(N_('offline.install_desktop'))}</ul>`
    + `<p>${a(href('lessons'), t('lesson.make_own'))}</p>`;
  return { title: t('offline.page_title'), h1, description: t('seo.offline_description'), trail, html };
}

// ---------------------------------------------------------------- molecules of life (src/molecules.js)
function moleculesHub() {
  const h1 = t('mols.title'), trail = [home(), [h1, href('molecules')]];
  const html = `<h1>${esc(h1)}</h1><p class="tp-def">${esc(t('mols.intro'))}</p>`
    + MOL_FAMILIES.map(([f, name, about]) => {
      const list = MOLS.filter(m => m.fam === f);
      return `<section class="mol-fam" id="fam-${f}"><h2>${esc(t(name))}</h2><p>${esc(t(about))}</p><ul class="mol-cards">`   // i18n-ignore: markup, its text comes from t()
        + list.map(m => `<li><a href="${href('molecules', m.id)}"><strong>${esc(t(m.name))}</strong><span>${esc(t(m.lead))}</span></a></li>`).join('')   // i18n-ignore: markup, its text comes from t()
        + `</ul></section>`;
    }).join('')
    + `<p>${a(href('elements'), t('elements.title'))} · ${a(href('glossary'), t('gloss.title'))}</p>`;
  return { title: t('mols.page_title'), h1, description: t('mols.description'), trail, html };
}
// molecules a tour shows without stopping at their model (messenger RNA has none of its own)
const MOL_TOURS = { mrna: ['protein'] };
function moleculePage(items, id) {
  const m = molById(id);
  if (!m) return null;
  const name = t(m.name), fam = MOL_FAMILIES.find(x => x[0] === m.fam);
  const trail = [home(), [t('mols.title'), href('molecules')], [name, href('molecules', id)]];
  const p = k => `<p>${esc(t(k))}</p>`;
  let html = `<p class="mol-kicker">${a(href('molecules') + '#fam-' + m.fam, t(fam[1]))}</p><h1>${esc(name)}</h1><p class="tp-def">${esc(t(m.lead))}</p>`
    + `<aside class="mol-glance" aria-labelledby="glance-h"><h2 id="glance-h">${esc(t('mols.glance'))}</h2><ul>${m.f.map(k => `<li>${esc(t(k))}</li>`).join('')}</ul></aside>`   // i18n-ignore: markup, its text comes from t()
    + `<h2>${esc(t('mols.h_what'))}</h2>${p(m.what)}<h2>${esc(t('mols.h_does'))}</h2>${p(m.does)}<h2>${esc(t('mols.h_from'))}</h2>${p(m.from)}`;
  if (m.t.length) html += `<h2>${esc(t('mols.h_types'))}</h2><dl class="mol-types">${m.t.map(([n, d]) => `<div><dt>${esc(t(n))}</dt><dd>${esc(t(d))}</dd></div>`).join('')}</dl>`;   // i18n-ignore: markup, its text comes from t()
  html += `<h2>${esc(t('mols.h_faq'))}</h2><div class="mol-faq">${m.q.map(([q, ans]) => `<h3>${esc(t(q))}</h3>${p(ans)}`).join('')}</div>`;   // i18n-ignore: markup, its text comes from t()
  const it = m.model && items[m.model];
  if (it) html += `<h2>${esc(t('mols.h_3d'))}</h2><p>${a(href('explore', m.model), tr(it, 'title'))} · ${esc(t(LEVEL_NAME[it.level]))} · ${esc(sizeOf(it))}</p>`;
  const tours = TOURS.filter(x => x.chain.includes(m.model) || (MOL_TOURS[m.id] || []).includes(x.id));
  if (tours.length) html += `<p>${esc(t('mols.tours'))}</p><ul>${tours.map(x => `<li>${a(href('tour', x.id), tx(x.title))}</li>`).join('')}</ul>`;   // i18n-ignore: markup, its text comes from t()
  const T = m.term && TERMS.find(x => x[0] === m.term);
  if (T) html += `<p>${esc(t('mols.in_glossary', { term: '\u0001' })).replace('\u0001', a(href('glossary', T[0]), t(T[2])))}</p>`;
  html += `<h2>${esc(t('mols.h_related'))}</h2><ul>${m.rel.map(r => `<li>${a(href('molecules', r), t(molById(r).name))}</li>`).join('')}</ul>`
    + `<p>${a(href('molecules'), t('mols.all'))}</p>`;
  return { title: t('mols.title_one', { name }), h1: name, description: t(m.lead) + ' ' + t(m.what), trail, html, about: name, faq: m.q.map(([q, ans]) => [t(q), t(ans)]) };
}

// ---------------------------------------------------------------- one body word (names: virtual:term-names, vite.config.js)
function termPage(items, names, id) {
  const T = TERMS.find(x => x[0] === id);
  if (!T) return null;
  const [, model, termKey, defKey] = T, term = t(termKey), def = t(defKey), words = names?.[id] || {};
  const trail = [home(), [t('gloss.title'), href('glossary')], [term, href('glossary', id)]];
  let html = `<h1>${esc(term)}</h1>`
    + (getLang() !== DEFAULT && words[DEFAULT] && words[DEFAULT] !== term ? `<p class="tp-en">${esc(t('gterm.english', { name: words[DEFAULT] }))}</p>` : '')
    + `<p class="tp-def">${esc(def)}</p>`;
  const it = model && items[model];
  const part = T[5];
  if (it) html += `<h2>${esc(t('gterm.see'))}</h2><p>${a(modelLink(T), tr(it, 'title'))} · ${esc(t(LEVEL_NAME[it.level]))} · ${esc(sizeOf(it))}</p>`
    + (part ? `<p>${esc(t('gterm.part', { part: '\u0001' })).replace('\u0001', `<span${getLang() === DEFAULT ? '' : ' lang="en"'}>${esc(part.replace(/_/g, ' '))}</span>`)}</p>` : '')   // i18n-ignore: part names stay in English, marked so screen readers say them in English
    + `<p>${esc(tr(it, 'summary'))}</p>`;
  const mol = molForTerm(id);
  if (mol) html += `<p>${a(href('molecules', mol.id), t('mols.more', { name: t(mol.name) }))}</p>`;
  const lessons = model ? READY.filter(R => R.s.some(([i]) => i === model)) : [];
  if (lessons.length) html += `<h2>${esc(t('gterm.lessons'))}</h2><ul>${lessons.map(R => `<li>${a(href('lessons', R.id), t(R.title))}</li>`).join('')}</ul>`;
  const related = relatedTerms(id);   // hand-picked in glossary.js
  if (related.length) html += `<h2>${esc(t('gterm.related'))}</h2><ul>${related.map(x => `<li>${a(href('glossary', x[0]), t(x[2]))}</li>`).join('')}</ul>`;
  const others = LANGS.filter(L => L.code !== getLang() && words[L.code]);
  if (others.length) html += `<h2>${esc(t('gterm.langs', { term }))}</h2><div class="tablewrap" role="region" tabindex="0" aria-label="${esc(t('gterm.langs', { term }))}"><table class="tp-langs">`   // i18n-ignore: markup, its text comes from t()
    + `<thead><tr><th scope="col">${esc(t('gterm.lang'))}</th><th scope="col">${esc(t('gterm.word'))}</th></tr></thead><tbody>`   // i18n-ignore: markup, its text comes from t()
    + others.map(L => `<tr><th scope="row"><a href="${href('glossary', id, L.code)}" hreflang="${L.code}" lang="${L.code}" dir="${L.dir}">${esc(L.name)}</a></th><td><span lang="${L.code}" dir="${L.dir}">${esc(words[L.code])}</span></td></tr>`).join('')   // i18n-ignore: markup; language names are their own names
    + `</tbody></table></div>`;
  html += `<p>${a(href('glossary'), t('gterm.all'))}</p>`;
  return { title: t('gterm.title', { term }), h1: term, description: it ? def + ' ' + tr(it, 'summary') : def, trail, html, about: term };   // the search snippet: the meaning, then what the model shows
}

/** The page for an address, or null if there is none (an unknown system). */
export function textPage(kind, id, { items, anatomy, names }) {
  if (kind === 'glossary') return id ? termPage(items, names, id) : null;
  if (kind === 'systems') return id ? systemPage(anatomy, items, id) : systemsHub(anatomy);
  if (kind === 'molecules') return id ? moleculePage(items, id) : moleculesHub();
  if (kind === 'elements') return elementsPage(items);
  if (kind === 'support') return supportPage();
  if (kind === 'offline') return offlinePage();
  return null;
}
