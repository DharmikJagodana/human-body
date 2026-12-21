// The translation keys of the content: catalog items, body systems, walkthrough steps and tours. Their English stays
// where it is written (the catalogs and src/steps.js); the key says where it comes from, so a translation follows its
// text: item.heart.summary, item.heart.fact.2.text, item.rbc.label.0, system.skeletal.title, step.heart.3.text,
// tour.oxygen.blurb. Shared by the runtime (src/data.js) and the string tools (scripts/i18n.mjs), so both always agree.
//
// Returns [key, English] pairs in a stable order; an English text that appears twice keeps the key it got first.
export function contentKeys({ catalogs = [], steps = {}, tours = [] }) {
  const out = [], seen = new Set();
  const add = (key, s) => { if (typeof s === 'string' && s.trim() && /\p{L}/u.test(s) && !seen.has(s)) { seen.add(s); out.push([key, s]); } };
  for (const { name, cat } of catalogs) {
    if (!cat) continue;
    for (const it of [...(cat.items || []), ...(cat.organs || [])]) {
      const k = `item.${it.id}`;
      add(`${k}.title`, it.title); add(`${k}.summary`, it.summary);
      if (!(name === 'anatomy' && it.scale_m)) add(`${k}.size`, it.size);
      (it.facts || []).forEach(([a, b], i) => { add(`${k}.fact.${i}.value`, a); add(`${k}.fact.${i}.text`, b); });
      (it.labels || []).forEach((L, i) => add(`${k}.label.${i}`, L.text));
      (it.parts || []).forEach((p, i) => p && typeof p === 'object' && add(`${k}.part.${i}`, p.text));
    }
    for (const s of cat.systems || []) { add(`system.${s.id}.title`, s.title); add(`system.${s.id}.summary`, s.summary); }
  }
  for (const [id, list] of Object.entries(steps)) list.forEach(([title, text], i) => { add(`step.${id}.${i}.title`, title); add(`step.${id}.${i}.text`, text); });
  for (const T of tours) {
    add(`tour.${T.id}.title`, T.title); add(`tour.${T.id}.blurb`, T.blurb); add(`tour.${T.id}.intro`, T.intro);
    for (const [id, s] of Object.entries(T.story || {})) add(`tour.${T.id}.story.${id}`, s);   // what happens at each stop, by model id
  }
  return out;
}
