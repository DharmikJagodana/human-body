// Small flags for the language menu, drawn here so they look the same everywhere (Windows shows flag emoji as two
// letters). Simplified at this size: no crests or lettering. A flag stands for a language's main country only.
const S = (w, body) => `<svg class="flag" viewBox="0 0 30 20" width="${w}" height="${(w * 2) / 3}" aria-hidden="true" focusable="false">${body}</svg>`;
const bandsH = cs => cs.map((c, i) => `<rect y="${(20 / cs.length) * i}" width="30" height="${20 / cs.length + 0.1}" fill="${c}"/>`).join('');
const bandsV = cs => cs.map((c, i) => `<rect x="${(30 / cs.length) * i}" width="${30 / cs.length + 0.1}" height="20" fill="${c}"/>`).join('');
const star = (cx, cy, r, rot = 0) => {
  const p = [];
  for (let i = 0; i < 10; i++) { const a = rot + (Math.PI / 5) * i - Math.PI / 2, rr = i % 2 ? r * 0.38 : r; p.push((cx + rr * Math.cos(a)).toFixed(2) + ',' + (cy + rr * Math.sin(a)).toFixed(2)); }
  return `<polygon points="${p.join(' ')}" fill="#FFDE00"/>`;
};
const FLAGS = {
  GB: '<rect width="30" height="20" fill="#012169"/><path d="M0 0L30 20M30 0L0 20" stroke="#fff" stroke-width="4"/><path d="M0 0L30 20M30 0L0 20" stroke="#C8102E" stroke-width="1.4"/><path d="M15 0V20M0 10H30" stroke="#fff" stroke-width="6"/><path d="M15 0V20M0 10H30" stroke="#C8102E" stroke-width="3.4"/>',
  IN: bandsH(['#FF9933', '#FFFFFF', '#138808']) + '<circle cx="15" cy="10" r="2.6" fill="none" stroke="#000080" stroke-width="0.7"/><circle cx="15" cy="10" r="0.6" fill="#000080"/>',
  ES: '<rect width="30" height="20" fill="#AA151B"/><rect y="5" width="30" height="10" fill="#F1BF00"/>',
  FR: bandsV(['#0055A4', '#FFFFFF', '#EF4135']),
  DE: bandsH(['#000000', '#DD0000', '#FFCE00']),
  BR: '<rect width="30" height="20" fill="#009C3B"/><polygon points="15,2.2 27.5,10 15,17.8 2.5,10" fill="#FFDF00"/><circle cx="15" cy="10" r="4.2" fill="#002776"/><path d="M11 9.2q4-1.4 8 0.9" stroke="#fff" stroke-width="0.8" fill="none"/>',
  RU: bandsH(['#FFFFFF', '#0039A6', '#D52B1E']),
  CN: '<rect width="30" height="20" fill="#DE2910"/>' + star(5, 5, 3) + star(10, 2, 1, 0.4) + star(12, 4, 1, 0.8) + star(12, 7, 1, 0) + star(10, 9, 1, 0.4),
  JP: '<rect width="30" height="20" fill="#fff"/><circle cx="15" cy="10" r="6" fill="#BC002D"/>',
  SA: '<rect width="30" height="20" fill="#006C35"/><path d="M8 8.2q2.5-2 4.5 0t4.5 0 4.5 0M9 9.6h12" stroke="#fff" stroke-width="0.9" fill="none"/><path d="M8.5 13.2h13l1.2-0.8" stroke="#fff" stroke-width="0.9" fill="none"/>',
  BD: '<rect width="30" height="20" fill="#006A4E"/><circle cx="13.5" cy="10" r="6" fill="#F42A41"/>',
  ID: bandsH(['#CE1126', '#FFFFFF']),
};
/** The flag of a country code as an inline SVG string, or '' if there is none. */
export const flag = (cc, w = 20) => (FLAGS[cc] ? S(w, FLAGS[cc]) : '');
