// The questions at the end of each ready-made lesson (src/lessons/ready.js): five per lesson, in the order the lesson
// teaches them. Each is [the stop that covers it (0-based), question, right answer, three wrong answers, why]; the
// answers are shuffled when shown. Shown on the lesson's page (src/lessons/quizui.js).
import { N_ } from '../i18n/index.js';

export const QUIZ = {
  'heart': [
    [0, N_('rq.heart_1'), N_('rq.heart_1_a'), N_('rq.heart_1_b'), N_('rq.heart_1_c'), N_('rq.heart_1_d'), N_('rq.heart_1_why')],
    [1, N_('rq.heart_2'), N_('rq.heart_2_a'), N_('rq.heart_2_b'), N_('rq.heart_2_c'), N_('rq.heart_2_d'), N_('rq.heart_2_why')],
    [2, N_('rq.heart_3'), N_('rq.heart_3_a'), N_('rq.heart_3_b'), N_('rq.heart_3_c'), N_('rq.heart_3_d'), N_('rq.heart_3_why')],
    [3, N_('rq.heart_4'), N_('rq.heart_4_a'), N_('rq.heart_4_b'), N_('rq.heart_4_c'), N_('rq.heart_4_d'), N_('rq.heart_4_why')],
    [5, N_('rq.heart_5'), N_('rq.heart_5_a'), N_('rq.heart_5_b'), N_('rq.heart_5_c'), N_('rq.heart_5_d'), N_('rq.heart_5_why')],
  ],
  'blood': [
    [0, N_('rq.blood_1'), N_('rq.blood_1_a'), N_('rq.blood_1_b'), N_('rq.blood_1_c'), N_('rq.blood_1_d'), N_('rq.blood_1_why')],
    [1, N_('rq.blood_2'), N_('rq.blood_2_a'), N_('rq.blood_2_b'), N_('rq.blood_2_c'), N_('rq.blood_2_d'), N_('rq.blood_2_why')],
    [2, N_('rq.blood_3'), N_('rq.blood_3_a'), N_('rq.blood_3_b'), N_('rq.blood_3_c'), N_('rq.blood_3_d'), N_('rq.blood_3_why')],
    [3, N_('rq.blood_4'), N_('rq.blood_4_a'), N_('rq.blood_4_b'), N_('rq.blood_4_c'), N_('rq.blood_4_d'), N_('rq.blood_4_why')],
    [4, N_('rq.blood_5'), N_('rq.blood_5_a'), N_('rq.blood_5_b'), N_('rq.blood_5_c'), N_('rq.blood_5_d'), N_('rq.blood_5_why')],
  ],
  'breathing': [
    [0, N_('rq.breathing_1'), N_('rq.breathing_1_a'), N_('rq.breathing_1_b'), N_('rq.breathing_1_c'), N_('rq.breathing_1_d'), N_('rq.breathing_1_why')],
    [1, N_('rq.breathing_2'), N_('rq.breathing_2_a'), N_('rq.breathing_2_b'), N_('rq.breathing_2_c'), N_('rq.breathing_2_d'), N_('rq.breathing_2_why')],
    [2, N_('rq.breathing_3'), N_('rq.breathing_3_a'), N_('rq.breathing_3_b'), N_('rq.breathing_3_c'), N_('rq.breathing_3_d'), N_('rq.breathing_3_why')],
    [3, N_('rq.breathing_4'), N_('rq.breathing_4_a'), N_('rq.breathing_4_b'), N_('rq.breathing_4_c'), N_('rq.breathing_4_d'), N_('rq.breathing_4_why')],
    [4, N_('rq.breathing_5'), N_('rq.breathing_5_a'), N_('rq.breathing_5_b'), N_('rq.breathing_5_c'), N_('rq.breathing_5_d'), N_('rq.breathing_5_why')],
  ],
  'digestion': [
    [0, N_('rq.digestion_1'), N_('rq.digestion_1_a'), N_('rq.digestion_1_b'), N_('rq.digestion_1_c'), N_('rq.digestion_1_d'), N_('rq.digestion_1_why')],
    [1, N_('rq.digestion_2'), N_('rq.digestion_2_a'), N_('rq.digestion_2_b'), N_('rq.digestion_2_c'), N_('rq.digestion_2_d'), N_('rq.digestion_2_why')],
    [2, N_('rq.digestion_3'), N_('rq.digestion_3_a'), N_('rq.digestion_3_b'), N_('rq.digestion_3_c'), N_('rq.digestion_3_d'), N_('rq.digestion_3_why')],
    [4, N_('rq.digestion_4'), N_('rq.digestion_4_a'), N_('rq.digestion_4_b'), N_('rq.digestion_4_c'), N_('rq.digestion_4_d'), N_('rq.digestion_4_why')],
    [5, N_('rq.digestion_5'), N_('rq.digestion_5_a'), N_('rq.digestion_5_b'), N_('rq.digestion_5_c'), N_('rq.digestion_5_d'), N_('rq.digestion_5_why')],
  ],
  'eye': [
    [0, N_('rq.eye_1'), N_('rq.eye_1_a'), N_('rq.eye_1_b'), N_('rq.eye_1_c'), N_('rq.eye_1_d'), N_('rq.eye_1_why')],
    [1, N_('rq.eye_2'), N_('rq.eye_2_a'), N_('rq.eye_2_b'), N_('rq.eye_2_c'), N_('rq.eye_2_d'), N_('rq.eye_2_why')],
    [2, N_('rq.eye_3'), N_('rq.eye_3_a'), N_('rq.eye_3_b'), N_('rq.eye_3_c'), N_('rq.eye_3_d'), N_('rq.eye_3_why')],
    [4, N_('rq.eye_4'), N_('rq.eye_4_a'), N_('rq.eye_4_b'), N_('rq.eye_4_c'), N_('rq.eye_4_d'), N_('rq.eye_4_why')],
    [5, N_('rq.eye_5'), N_('rq.eye_5_a'), N_('rq.eye_5_b'), N_('rq.eye_5_c'), N_('rq.eye_5_d'), N_('rq.eye_5_why')],
  ],
  'hearing': [
    [1, N_('rq.hearing_1'), N_('rq.hearing_1_a'), N_('rq.hearing_1_b'), N_('rq.hearing_1_c'), N_('rq.hearing_1_d'), N_('rq.hearing_1_why')],
    [2, N_('rq.hearing_2'), N_('rq.hearing_2_a'), N_('rq.hearing_2_b'), N_('rq.hearing_2_c'), N_('rq.hearing_2_d'), N_('rq.hearing_2_why')],
    [3, N_('rq.hearing_3'), N_('rq.hearing_3_a'), N_('rq.hearing_3_b'), N_('rq.hearing_3_c'), N_('rq.hearing_3_d'), N_('rq.hearing_3_why')],
    [4, N_('rq.hearing_4'), N_('rq.hearing_4_a'), N_('rq.hearing_4_b'), N_('rq.hearing_4_c'), N_('rq.hearing_4_d'), N_('rq.hearing_4_why')],
    [4, N_('rq.hearing_5'), N_('rq.hearing_5_a'), N_('rq.hearing_5_b'), N_('rq.hearing_5_c'), N_('rq.hearing_5_d'), N_('rq.hearing_5_why')],
  ],
  'muscles': [
    [0, N_('rq.muscles_1'), N_('rq.muscles_1_a'), N_('rq.muscles_1_b'), N_('rq.muscles_1_c'), N_('rq.muscles_1_d'), N_('rq.muscles_1_why')],
    [1, N_('rq.muscles_2'), N_('rq.muscles_2_a'), N_('rq.muscles_2_b'), N_('rq.muscles_2_c'), N_('rq.muscles_2_d'), N_('rq.muscles_2_why')],
    [2, N_('rq.muscles_3'), N_('rq.muscles_3_a'), N_('rq.muscles_3_b'), N_('rq.muscles_3_c'), N_('rq.muscles_3_d'), N_('rq.muscles_3_why')],
    [3, N_('rq.muscles_4'), N_('rq.muscles_4_a'), N_('rq.muscles_4_b'), N_('rq.muscles_4_c'), N_('rq.muscles_4_d'), N_('rq.muscles_4_why')],
    [4, N_('rq.muscles_5'), N_('rq.muscles_5_a'), N_('rq.muscles_5_b'), N_('rq.muscles_5_c'), N_('rq.muscles_5_d'), N_('rq.muscles_5_why')],
  ],
  'skeleton': [
    [0, N_('rq.skeleton_1'), N_('rq.skeleton_1_a'), N_('rq.skeleton_1_b'), N_('rq.skeleton_1_c'), N_('rq.skeleton_1_d'), N_('rq.skeleton_1_why')],
    [1, N_('rq.skeleton_2'), N_('rq.skeleton_2_a'), N_('rq.skeleton_2_b'), N_('rq.skeleton_2_c'), N_('rq.skeleton_2_d'), N_('rq.skeleton_2_why')],
    [1, N_('rq.skeleton_3'), N_('rq.skeleton_3_a'), N_('rq.skeleton_3_b'), N_('rq.skeleton_3_c'), N_('rq.skeleton_3_d'), N_('rq.skeleton_3_why')],
    [2, N_('rq.skeleton_4'), N_('rq.skeleton_4_a'), N_('rq.skeleton_4_b'), N_('rq.skeleton_4_c'), N_('rq.skeleton_4_d'), N_('rq.skeleton_4_why')],
    [3, N_('rq.skeleton_5'), N_('rq.skeleton_5_a'), N_('rq.skeleton_5_b'), N_('rq.skeleton_5_c'), N_('rq.skeleton_5_d'), N_('rq.skeleton_5_why')],
  ],
  'cells': [
    [0, N_('rq.cells_1'), N_('rq.cells_1_a'), N_('rq.cells_1_b'), N_('rq.cells_1_c'), N_('rq.cells_1_d'), N_('rq.cells_1_why')],
    [1, N_('rq.cells_2'), N_('rq.cells_2_a'), N_('rq.cells_2_b'), N_('rq.cells_2_c'), N_('rq.cells_2_d'), N_('rq.cells_2_why')],
    [2, N_('rq.cells_3'), N_('rq.cells_3_a'), N_('rq.cells_3_b'), N_('rq.cells_3_c'), N_('rq.cells_3_d'), N_('rq.cells_3_why')],
    [3, N_('rq.cells_4'), N_('rq.cells_4_a'), N_('rq.cells_4_b'), N_('rq.cells_4_c'), N_('rq.cells_4_d'), N_('rq.cells_4_why')],
    [4, N_('rq.cells_5'), N_('rq.cells_5_a'), N_('rq.cells_5_b'), N_('rq.cells_5_c'), N_('rq.cells_5_d'), N_('rq.cells_5_why')],
  ],
  'kidneys': [
    [0, N_('rq.kidneys_1'), N_('rq.kidneys_1_a'), N_('rq.kidneys_1_b'), N_('rq.kidneys_1_c'), N_('rq.kidneys_1_d'), N_('rq.kidneys_1_why')],
    [1, N_('rq.kidneys_2'), N_('rq.kidneys_2_a'), N_('rq.kidneys_2_b'), N_('rq.kidneys_2_c'), N_('rq.kidneys_2_d'), N_('rq.kidneys_2_why')],
    [2, N_('rq.kidneys_3'), N_('rq.kidneys_3_a'), N_('rq.kidneys_3_b'), N_('rq.kidneys_3_c'), N_('rq.kidneys_3_d'), N_('rq.kidneys_3_why')],
    [3, N_('rq.kidneys_4'), N_('rq.kidneys_4_a'), N_('rq.kidneys_4_b'), N_('rq.kidneys_4_c'), N_('rq.kidneys_4_d'), N_('rq.kidneys_4_why')],
    [4, N_('rq.kidneys_5'), N_('rq.kidneys_5_a'), N_('rq.kidneys_5_b'), N_('rq.kidneys_5_c'), N_('rq.kidneys_5_d'), N_('rq.kidneys_5_why')],
  ],
  'nerves': [
    [0, N_('rq.nerves_1'), N_('rq.nerves_1_a'), N_('rq.nerves_1_b'), N_('rq.nerves_1_c'), N_('rq.nerves_1_d'), N_('rq.nerves_1_why')],
    [1, N_('rq.nerves_2'), N_('rq.nerves_2_a'), N_('rq.nerves_2_b'), N_('rq.nerves_2_c'), N_('rq.nerves_2_d'), N_('rq.nerves_2_why')],
    [2, N_('rq.nerves_3'), N_('rq.nerves_3_a'), N_('rq.nerves_3_b'), N_('rq.nerves_3_c'), N_('rq.nerves_3_d'), N_('rq.nerves_3_why')],
    [3, N_('rq.nerves_4'), N_('rq.nerves_4_a'), N_('rq.nerves_4_b'), N_('rq.nerves_4_c'), N_('rq.nerves_4_d'), N_('rq.nerves_4_why')],
    [4, N_('rq.nerves_5'), N_('rq.nerves_5_a'), N_('rq.nerves_5_b'), N_('rq.nerves_5_c'), N_('rq.nerves_5_d'), N_('rq.nerves_5_why')],
  ],
  'blood-sugar': [
    [0, N_('rq.blood_sugar_1'), N_('rq.blood_sugar_1_a'), N_('rq.blood_sugar_1_b'), N_('rq.blood_sugar_1_c'), N_('rq.blood_sugar_1_d'), N_('rq.blood_sugar_1_why')],
    [1, N_('rq.blood_sugar_2'), N_('rq.blood_sugar_2_a'), N_('rq.blood_sugar_2_b'), N_('rq.blood_sugar_2_c'), N_('rq.blood_sugar_2_d'), N_('rq.blood_sugar_2_why')],
    [2, N_('rq.blood_sugar_3'), N_('rq.blood_sugar_3_a'), N_('rq.blood_sugar_3_b'), N_('rq.blood_sugar_3_c'), N_('rq.blood_sugar_3_d'), N_('rq.blood_sugar_3_why')],
    [3, N_('rq.blood_sugar_4'), N_('rq.blood_sugar_4_a'), N_('rq.blood_sugar_4_b'), N_('rq.blood_sugar_4_c'), N_('rq.blood_sugar_4_d'), N_('rq.blood_sugar_4_why')],
    [4, N_('rq.blood_sugar_5'), N_('rq.blood_sugar_5_a'), N_('rq.blood_sugar_5_b'), N_('rq.blood_sugar_5_c'), N_('rq.blood_sugar_5_d'), N_('rq.blood_sugar_5_why')],
  ],
  'liver': [
    [0, N_('rq.liver_1'), N_('rq.liver_1_a'), N_('rq.liver_1_b'), N_('rq.liver_1_c'), N_('rq.liver_1_d'), N_('rq.liver_1_why')],
    [1, N_('rq.liver_2'), N_('rq.liver_2_a'), N_('rq.liver_2_b'), N_('rq.liver_2_c'), N_('rq.liver_2_d'), N_('rq.liver_2_why')],
    [2, N_('rq.liver_3'), N_('rq.liver_3_a'), N_('rq.liver_3_b'), N_('rq.liver_3_c'), N_('rq.liver_3_d'), N_('rq.liver_3_why')],
    [2, N_('rq.liver_4'), N_('rq.liver_4_a'), N_('rq.liver_4_b'), N_('rq.liver_4_c'), N_('rq.liver_4_d'), N_('rq.liver_4_why')],
    [3, N_('rq.liver_5'), N_('rq.liver_5_a'), N_('rq.liver_5_b'), N_('rq.liver_5_c'), N_('rq.liver_5_d'), N_('rq.liver_5_why')],
  ],
  'immunity': [
    [0, N_('rq.immunity_1'), N_('rq.immunity_1_a'), N_('rq.immunity_1_b'), N_('rq.immunity_1_c'), N_('rq.immunity_1_d'), N_('rq.immunity_1_why')],
    [1, N_('rq.immunity_2'), N_('rq.immunity_2_a'), N_('rq.immunity_2_b'), N_('rq.immunity_2_c'), N_('rq.immunity_2_d'), N_('rq.immunity_2_why')],
    [2, N_('rq.immunity_3'), N_('rq.immunity_3_a'), N_('rq.immunity_3_b'), N_('rq.immunity_3_c'), N_('rq.immunity_3_d'), N_('rq.immunity_3_why')],
    [3, N_('rq.immunity_4'), N_('rq.immunity_4_a'), N_('rq.immunity_4_b'), N_('rq.immunity_4_c'), N_('rq.immunity_4_d'), N_('rq.immunity_4_why')],
    [4, N_('rq.immunity_5'), N_('rq.immunity_5_a'), N_('rq.immunity_5_b'), N_('rq.immunity_5_c'), N_('rq.immunity_5_d'), N_('rq.immunity_5_why')],
  ],
};
