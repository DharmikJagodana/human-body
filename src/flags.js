// Small flags for the language menu, drawn here so they look the same everywhere (Windows shows flag emoji as two
// letters). Simplified at this size: no crests or lettering. A flag stands for a language's main country only.
const S = (w, body) => `<svg class="flag" viewBox="0 0 30 20" width="${w}" height="${(w * 2) / 3}" aria-hidden="true" focusable="false">${body}</svg>`;
const bandsH = cs => cs.map((c, i) => `<rect y="${(20 / cs.length) * i}" width="30" height="${20 / cs.length + 0.1}" fill="${c}"/>`).join('');
const bandsV = cs => cs.map((c, i) => `<rect x="${(30 / cs.length) * i}" width="${30 / cs.length + 0.1}" height="20" fill="${c}"/>`).join('');
const star = (cx, cy, r, rot = 0, fill = '#FFDE00') => {
  const p = [];
  for (let i = 0; i < 10; i++) { const a = rot + (Math.PI / 5) * i - Math.PI / 2, rr = i % 2 ? r * 0.38 : r; p.push((cx + rr * Math.cos(a)).toFixed(2) + ',' + (cy + rr * Math.sin(a)).toFixed(2)); }
  return `<polygon points="${p.join(' ')}" fill="${fill}"/>`;
};
const crescent = (cx, cy, r, bg, dx) => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="#fff"/><circle cx="${cx + dx}" cy="${cy}" r="${r * 0.8}" fill="${bg}"/>`;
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
  PK: '<rect width="30" height="20" fill="#01411C"/><rect width="7.5" height="20" fill="#fff"/>' + crescent(18.5, 10, 5, '#01411C', 1.6) + star(21.6, 8.2, 1.6, -0.5, '#fff'),
  KR: '<rect width="30" height="20" fill="#fff"/><circle cx="15" cy="10" r="5" fill="#0047A0"/><path d="M10 10a5 5 0 0 1 10 0a2.5 2.5 0 0 1-5 0a2.5 2.5 0 0 0-5 0z" fill="#CD2E3A"/>'
    + '<path d="M4 4.5l3 -2.2M4.6 5.3l3-2.2M5.2 6.1l3-2.2M22 2.3l3 2.2M22.6 15.7l3-2.2M4 15.5l3 2.2" stroke="#000" stroke-width="0.6"/>',
  IT: bandsV(['#009246', '#FFFFFF', '#CE2B37']),
  TR: '<rect width="30" height="20" fill="#E30A17"/>' + crescent(11, 10, 5, '#E30A17', 1.3) + star(17, 10, 2, -Math.PI / 2 + 0.3, '#fff'),
  VN: '<rect width="30" height="20" fill="#DA251D"/>' + star(15, 10.5, 6),
  TH: '<rect width="30" height="20" fill="#A51931"/><rect y="3.33" width="30" height="13.34" fill="#F4F5F8"/><rect y="6.67" width="30" height="6.66" fill="#2D2A4A"/>',
  PL: bandsH(['#FFFFFF', '#DC143C']),
  NL: bandsH(['#AE1C28', '#FFFFFF', '#21468B']),
  UA: bandsH(['#0057B7', '#FFD700']),
  IR: bandsH(['#239F40', '#FFFFFF', '#DA0000']) + '<circle cx="15" cy="10" r="2" fill="none" stroke="#DA0000" stroke-width="0.8"/>',
  TZ: '<rect width="30" height="20" fill="#1EB53A"/><polygon points="30,0 30,20 0,20" fill="#00A3DD"/><path d="M0 20L30 0" stroke="#FCD116" stroke-width="7"/><path d="M0 20L30 0" stroke="#000" stroke-width="4.6"/>',
  PH: bandsH(['#0038A8', '#CE1126']) + '<polygon points="0,0 17.3,10 0,20" fill="#fff"/><circle cx="5.8" cy="10" r="2.2" fill="#FCD116"/>',
  MY: bandsH(['#CC0001', '#FFFFFF', '#CC0001', '#FFFFFF', '#CC0001', '#FFFFFF', '#CC0001']) + '<rect width="15" height="11.43" fill="#010066"/>' + crescent(6, 5.7, 3.6, '#010066', 1.1) + star(10.6, 5.7, 2.2, 0, '#FFCC00'),
  NP: '<path d="M8 1L22 10.5H11.5L22 19H8z" fill="#DC143C" stroke="#003893" stroke-width="1.2" stroke-linejoin="round"/><circle cx="11.3" cy="7.6" r="1.3" fill="#fff"/><circle cx="11.3" cy="15" r="1.6" fill="#fff"/>',
};
/** The flag of a country code as an inline SVG string, or '' if there is none. */
export const flag = (cc, w = 20) => (FLAGS[cc] ? S(w, FLAGS[cc]) : '');
