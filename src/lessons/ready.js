// Ready-made lessons for school topics: a teacher opens one, follows it with the class or prints its worksheet, or
// copies it into the lesson maker to change it. Each has its own page, /lessons/<id>/, in every language
// (src/modules/lessons.js in the app, scripts/prerender.mjs for the HTML), so it can be found in search too.
// A stop is [model id, the view's query (a step: 'step=2', 1-based), the teacher's note key].
import { t, N_, num } from '../i18n/index.js';

export const READY = [
  { id: 'heart', ages: [11, 14], title: N_('ready.heart_t'), intro: N_('ready.heart_i'), s: [
    ['heart', 'step=1', N_('ready.heart_1')], ['heart', 'step=2', N_('ready.heart_2')], ['heart', 'step=4', N_('ready.heart_3')],
    ['heart', 'step=6', N_('ready.heart_4')], ['cardiomyocyte', '', N_('ready.heart_5')], ['capillary', '', N_('ready.heart_6')]] },
  { id: 'blood', ages: [11, 14], title: N_('ready.blood_t'), intro: N_('ready.blood_i'), s: [
    ['blood', '', N_('ready.blood_1')], ['rbc', 'step=1', N_('ready.blood_2')], ['hemoglobin', 'step=2', N_('ready.blood_3')],
    ['neutrophil', '', N_('ready.blood_4')], ['platelet', '', N_('ready.blood_5')]] },
  { id: 'breathing', ages: [11, 14], title: N_('ready.breathing_t'), intro: N_('ready.breathing_i'), s: [
    ['lungs', 'step=1', N_('ready.breathing_1')], ['lungs', 'step=2', N_('ready.breathing_2')], ['alveolus', 'step=2', N_('ready.breathing_3')],
    ['alveolus', 'step=4', N_('ready.breathing_4')], ['hemoglobin', 'step=3', N_('ready.breathing_5')]] },
  { id: 'digestion', ages: [11, 14], title: N_('ready.digestion_t'), intro: N_('ready.digestion_i'), s: [
    ['mouth', 'step=3', N_('ready.digestion_1')], ['stomach', 'step=3', N_('ready.digestion_2')], ['stomach', 'step=4', N_('ready.digestion_3')],
    ['pancreas', 'step=2', N_('ready.digestion_4')], ['small_intestine', 'step=4', N_('ready.digestion_5')], ['villus', 'step=3', N_('ready.digestion_6')]] },
  { id: 'eye', ages: [11, 14], title: N_('ready.eye_t'), intro: N_('ready.eye_i'), s: [
    ['eye', 'step=1', N_('ready.eye_1')], ['eye', 'step=2', N_('ready.eye_2')], ['eye', 'step=3', N_('ready.eye_3')],
    ['eye', 'step=5', N_('ready.eye_4')], ['retina', 'step=2', N_('ready.eye_5')], ['rhodopsin', 'step=2', N_('ready.eye_6')]] },
  { id: 'hearing', ages: [11, 14], title: N_('ready.hearing_t'), intro: N_('ready.hearing_i'), s: [
    ['ear', 'step=1', N_('ready.hearing_1')], ['ear', 'step=2', N_('ready.hearing_2')], ['ear', 'step=3', N_('ready.hearing_3')],
    ['ear', 'step=4', N_('ready.hearing_4')], ['organ_of_corti', 'step=2', N_('ready.hearing_5')]] },
  { id: 'muscles', ages: [11, 14], title: N_('ready.muscles_t'), intro: N_('ready.muscles_i'), s: [
    ['arm', 'step=3', N_('ready.muscles_1')], ['skeletal_fiber', '', N_('ready.muscles_2')], ['sarcomere', 'step=4', N_('ready.muscles_3')],
    ['myosin', '', N_('ready.muscles_4')], ['atp', '', N_('ready.muscles_5')]] },
  { id: 'skeleton', ages: [11, 14], title: N_('ready.skeleton_t'), intro: N_('ready.skeleton_i'), s: [
    ['skull', 'step=1', N_('ready.skeleton_1')], ['leg', 'step=2', N_('ready.skeleton_2')], ['bone', '', N_('ready.skeleton_3')],
    ['collagen', '', N_('ready.skeleton_4')]] },
  { id: 'cells', ages: [11, 14], title: N_('ready.cells_t'), intro: N_('ready.cells_i'), s: [
    ['cell', '', N_('ready.cells_1')], ['mitochondrion', '', N_('ready.cells_2')], ['atp_synthase', 'step=3', N_('ready.cells_3')],
    ['dna', 'step=2', N_('ready.cells_4')], ['water', '', N_('ready.cells_5')]] },
  { id: 'kidneys', ages: [14, 16], title: N_('ready.kidneys_t'), intro: N_('ready.kidneys_i'), s: [
    ['kidneys', 'step=1', N_('ready.kidneys_1')], ['glomerulus', 'step=2', N_('ready.kidneys_2')], ['kidneys', 'step=3', N_('ready.kidneys_3')],
    ['aquaporin', '', N_('ready.kidneys_4')], ['kidneys', 'step=5', N_('ready.kidneys_5')]] },
  { id: 'nerves', ages: [14, 16], title: N_('ready.nerves_t'), intro: N_('ready.nerves_i'), s: [
    ['brain', 'step=1', N_('ready.nerves_1')], ['neuron', 'step=1', N_('ready.nerves_2')], ['neuron', 'step=4', N_('ready.nerves_3')],
    ['synapse', 'step=2', N_('ready.nerves_4')], ['k_channel', 'step=2', N_('ready.nerves_5')]] },
  { id: 'blood-sugar', ages: [14, 16], title: N_('ready.sugar_t'), intro: N_('ready.sugar_i'), s: [
    ['glucose', '', N_('ready.sugar_1')], ['pancreas', 'step=5', N_('ready.sugar_2')], ['pancreatic_islet', 'step=2', N_('ready.sugar_3')],
    ['insulin', '', N_('ready.sugar_4')], ['hepatocyte', 'step=3', N_('ready.sugar_5')]] },
  { id: 'liver', ages: [14, 16], title: N_('ready.liver_t'), intro: N_('ready.liver_i'), s: [
    ['liver', 'step=1', N_('ready.liver_1')], ['liver_lobule', 'step=3', N_('ready.liver_2')], ['hepatocyte', 'step=2', N_('ready.liver_3')],
    ['hepatocyte', 'step=5', N_('ready.liver_4')]] },
  { id: 'immunity', ages: [14, 16], title: N_('ready.immunity_t'), intro: N_('ready.immunity_i'), s: [
    ['skin', '', N_('ready.immunity_1')], ['neutrophil', '', N_('ready.immunity_2')], ['lymphocyte', '', N_('ready.immunity_3')],
    ['antibody', '', N_('ready.immunity_4')], ['spleen_pulp', 'step=1', N_('ready.immunity_5')]] },
];

export const readyById = id => READY.find(r => r.id === id) || null;

/** A ready lesson in the reader's language, in the shape the lesson pages use: { v, t, n, s: [{ i, q, n }] } */
export const readyLesson = (R, known = () => true) => ({
  v: 1, t: t(R.title), n: t(R.intro), s: R.s.filter(([i]) => known(i)).map(([i, q, n]) => ({ i, q, n: t(n) })),
});
/** "Ages 11–14" */
export const agesText = R => t('ready.ages', { from: num(R.ages[0]), to: num(R.ages[1]) });
