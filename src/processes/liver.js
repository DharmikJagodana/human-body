// The liver's two blood supplies and its bile, on the real BodyParts3D vessel and duct trees.
// Blood comes in at the hilum (porta hepatis) and spreads out along every portal and arterial branch; it is
// collected by the hepatic veins, which converge at the top and back of the liver on the inferior vena cava.
// Bile runs the other way to the blood: from the periphery back to the hilum and down the common hepatic duct.
// Between meals the sphincter at the end of the bile duct is shut, so bile backs up the cystic duct into the
// gallbladder, which fills (to ~50 mL) and concentrates it. After a fatty meal, CCK from the duodenum makes the
// gallbladder contract; bile runs out, and the portal flow rises as the gut is busy (while the hepatic artery
// falls a little: the "hepatic arterial buffer").
import { keys, centroid } from './kit.js';
import { N_ } from '../i18n/index.js';

const MEAL = 0.6;   // the cycle: fasting until here, then a meal
const GB = keys([[0, 0.3], [MEAL, 1], [MEAL + 0.06, 1], [0.92, 0.35], [1, 0.3]], false);       // gallbladder fill, 0–1
const PORTAL = keys([[0, 1], [MEAL, 1], [MEAL + 0.1, 1.5], [0.9, 1.5], [1, 1]], false);      // portal flow, L/min
const ARTERY = p => 0.4 - 0.12 * (PORTAL(p) - 1);                                            // falls as portal flow rises
const STATE = p => p < MEAL ? N_('process.liver.between_meals_bile_backs_up')
  : p < MEAL + 0.06 ? N_('process.liver.fatty_meal_cck')
  : p < 0.92 ? N_('process.liver.gallbladder_squeezes_bile_out') : N_('process.liver.meal_digested_sphincter_closes');

export default {
  title: N_('process.liver.blood_in_bile_out'), rate: 1, period: 24, timeText: N_('common.not_time'),
  setup(k) {
    // i18n-ignore: BodyParts3D part names used to find meshes (part names stay in English)
    const trunks = ['Trunk of right portal vein', 'Trunk of left portal vein'].map(k.byLabel).filter(Boolean);
    if (!trunks.length) return { update() {} };
    const hilum = centroid(trunks.map(m => k.center(m)));
    const hv = k.find(/hepatic vein/i);
    const cava = k.pts(hv, 3000).reduce((a, q) => (q.y > a.y ? q : a));   // the hepatic veins meet the vena cava at the top
    for (const m of k.find(/^liver|caudate lobe of liver/i)) { k.tissue(m, 0.12, 0.75); k.color(m, '#8a3626'); }   // the liver keeps its shape; the flow shows through

    const OUTSIDE = /pre-hepatic portal vein|^hepatic portal vein|common hepatic artery|hepatic artery proper/i;   // i18n-ignore: part names, matched not shown
    const lab = m => m.userData.label || '';
    const inflow = ms => ms.map(m => k.tube(m, hilum, { toward: OUTSIDE.test(lab(m)) }));   // trunks run to the hilum, branches away from it
    const portal = inflow(k.find(/portal vein/i)), artery = inflow(k.find(/hepatic artery/i));
    const veins = hv.map(m => k.tube(m, cava, { toward: true }));
    const bileMs = k.find(/biliary tree|hepatic duct|duct of caudate/i);
    const bile = bileMs.map(m => k.tube(m, hilum, { toward: !/common hepatic duct/i.test(lab(m)) }));
    const gb = k.byLabel('Gallbladder'), cyst = k.byLabel('Cystic duct');   // i18n-ignore: part names, matched not shown
    const neck = gb && cyst ? k.pts(gb, 2000).reduce((a, q) => (q.distanceToSquared(k.center(cyst)) < a.distanceToSquared(k.center(cyst)) ? q : a)) : null;
    const cystic = cyst && neck ? k.tube(cyst, neck) : null;   // from the gallbladder to the common duct
    if (gb) k.opacity(gb, 0.7);

    // the main routes drawn as lines
    const line = (paths, col) => paths.forEach(pth => pth && k.trail(pth, col, { radius: 0.0014, speed: 0.6, dash: 0.012, opacity: 0.55 }));
    const mainOf = (paths, ms, rx) => paths.filter((p, i) => rx.test(lab(ms[i])));
    const portalMs = k.find(/portal vein/i), arteryMs = k.find(/hepatic artery/i);
    line(mainOf(portal, portalMs, /^(pre-hepatic portal vein|hepatic portal vein|right portal vein|left portal vein)$/i), 0x7a4dff);
    line(mainOf(artery, arteryMs, /^(common hepatic artery|hepatic artery proper)$/i), 0xff1f3d);
    line(mainOf(veins, hv, /^(right|middle|left) hepatic vein$/i), 0x2f4dff);
    line([...mainOf(bile, bileMs, /^(common|right|left) hepatic duct$/i), cystic], 0x9bb000);
    for (const m of [...portalMs, ...arteryMs, ...hv, ...bileMs]) k.tissue(m, 0.18, 0.6);   // glassy vessels: the blood and bile show inside

    const s = {
      portal: k.stream(portal, 0x8e5cff, { n: 100, size: 0.0022, speed: 0.03, seed: 1 }),
      artery: k.stream(artery, 0xff2b45, { n: 70, size: 0.0018, speed: 0.04, seed: 2 }),
      veins: k.stream(veins, 0x4a63ff, { n: 90, size: 0.0022, speed: 0.03, seed: 3 }),
      bile: k.stream(bile, 0xc2d41a, { n: 80, size: 0.0016, speed: 0.012, emissive: 0.8, seed: 4 }),
      cyst: k.stream([cystic], 0xc2d41a, { n: 10, size: 0.0018, speed: 0.012, emissive: 0.8, seed: 6 }),
    };
    const gbRig = gb && neck ? k.rig(gb) : null;
    return {
      update(p, T, dt) {
        const meal = p >= MEAL + 0.06 && p < 0.92;
        s.portal.step(dt, PORTAL(p)); s.artery.step(dt, ARTERY(p) / 0.4); s.veins.step(dt, (PORTAL(p) + ARTERY(p)) / 1.4);
        s.bile.step(dt, meal ? 1.6 : 1);
        s.cyst.step(dt, meal ? 2 : p < MEAL ? -1 : 0);   // into the gallbladder between meals, out of it after one
        if (gbRig) { const f = GB(p); gbRig.set(k.scaleAbout(neck, 0.72 + 0.28 * f, 0.6 + 0.4 * f, 0.72 + 0.28 * f)); }
      },
      readout: {
        key: [{ label: N_('process.liver.portal_blood'), color: '#8e5cff' }, { label: N_('process.key.oxygen_rich_blood'), color: '#ff4d5e' },
          { label: N_('process.key.oxygen_poor_blood'), color: '#5b78ff' }, { label: N_('process.liver.bile'), color: '#c2d41a' }],
        note: N_('process.liver.about_1_5_l_minute'),
        xLabel: N_('process.liver.one_meal'),
        series: [
          { label: N_('process.liver.portal_flow'), color: '#9d8fff', fn: PORTAL, min: 0, max: 1.7 },
          { label: N_('process.liver.gallbladder_volume'), color: '#c2d41a', fn: p => 15 + 35 * GB(p), min: 0, max: 55 },
        ],
        status: STATE,
        windows: { 3: [0, MEAL], 4: [MEAL, 0.92] },
      },
    };
  },
};
