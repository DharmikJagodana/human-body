// Key labels for the scanned organs. BodyParts3D gives each organ dozens of parts but no labels, so a
// few landmarks are named here and placed at the middle of the parts each pattern matches
// (matched against the parts' English BodyParts3D names). The words are translated: anat.* keys.
import { N_ } from './i18n/index.js';

const L = (key, rx) => ({ text: N_('anat.' + key), rx });
export const ORGAN_LABELS = {
  heart: [L('right_atrium', /^wall of right atrium/i), L('left_atrium', /^wall of left atrium/i), L('right_ventricle', /^cavity of right ventricle/i),
    L('left_ventricle', /^cavity of left ventricle/i), L('aorta', /^arch of aorta/i), L('pulmonary_trunk', /^pulmonary trunk/i), L('superior_vena_cava', /^superior vena cava/i)],
  brain: [L('frontal_lobe', /^left (superior|middle|inferior) frontal gyrus/i), L('temporal_lobe', /^left (middle|inferior) temporal gyrus/i), L('occipital_lobe', /^left occipital lobe/i),
    L('cerebellum', /^cerebellum/i), L('brainstem', /^(pons|medulla oblongata)/i), L('corpus_callosum', /^corpus callosum/i)],
  lungs: [L('trachea', /^trachea/i), L('right_lung', /^right lung/i), L('left_lung', /^left lung/i), L('main_bronchi', /^(left main bronchus|right main bronchus)/i), L('diaphragm', /^diaphragm/i), L('pulmonary_trunk', /^pulmonary trunk/i)],
  larynx: [L('epiglottis', /^epiglottis/i), L('hyoid_bone', /^hyoid bone/i), L('thyroid_cartilage', /^thyroid cartilage/i), L('cricoid_cartilage', /^cricoid cartilage/i),
    L('vocal_cords', /vocal ligament/i), L('thyroid_gland', /^thyroid gland/i), L('trachea', /^trachea/i)],
  liver: [L('liver', /^liver/i), L('gallbladder', /^gallbladder/i), L('portal_vein', /^hepatic portal vein/i), L('hepatic_veins', /^(right|middle|left) hepatic vein$/i), L('bile_duct', /^common hepatic duct/i), L('caudate_lobe', /^caudate lobe of liver/i)],
  stomach: [L('stomach', /^stomach/i), L('oesophagus', /^esophagus/i), L('gastric_arteries', /gastric artery/i)],
  pancreas: [L('pancreas', /^parenchyma of pancreas/i), L('duodenum', /^duodenum/i), L('pancreatic_duct', /^pancreatic duct$/i)],
  spleen: [L('spleen', /^spleen/i), L('splenic_artery', /^splenic artery/i), L('splenic_vein', /^splenic vein/i)],
  small_intestine: [L('duodenum', /^duodenum/i), L('jejunum', /jejunum/i), L('ileum', /part of ileum/i), L('superior_mesenteric_artery', /^(trunk of )?superior mesenteric artery/i)],
  large_intestine: [L('appendix', /^appendix/i), L('ascending_colon', /^ascending colon/i), L('transverse_colon', /^transverse colon/i), L('descending_colon', /^descending colon/i), L('rectum', /^rectum/i)],
  kidneys: [L('right_kidney', /^right kidney/i), L('left_kidney', /^left kidney/i), L('adrenal_gland', /^left adrenal gland/i), L('ureter', /^left ureter/i), L('bladder', /^urinary bladder/i), L('aorta', /^abdominal aorta/i), L('inferior_vena_cava', /^inferior vena cava/i)],
  eye: [L('cornea', /cornea$/i), L('iris', /iris$/i), L('lens', /lens$/i), L('sclera', /sclera$/i), L('optic_nerve', /optic nerve$/i), L('lacrimal_gland', /lacrimal gland$/i), L('eye_muscles', /lateral rectus$/i)],
  skull: [L('frontal_bone', /^frontal bone/i), L('parietal_bone', /^left parietal bone/i), L('temporal_bone', /^left temporal bone/i), L('occipital_bone', /^occipital bone/i),
    L('zygomatic_bone', /^left zygomatic bone/i), L('maxilla', /^left maxilla/i), L('mandible', /^mandible/i)],
  mouth: [L('tongue', /^tongue/i), L('incisors', /central secondary incisor/i), L('molars', /^left lower (first|second) secondary molar/i), L('maxilla', /^left maxilla/i), L('mandible', /^mandible/i), L('hyoid_bone', /^hyoid bone/i)],
  arm: [L('clavicle', /^right clavicle/i), L('humerus', /^right humerus/i), L('deltoid', /deltoid$/i), L('biceps', /biceps brachii$/i), L('triceps', /triceps brachii$/i), L('radius', /^right radius/i), L('ulna', /^right ulna/i), L('hand_bones', /^right (capitate|hamate|lunate|scaphoid|trapezium|trapezoid|pisiform|triquetral)/i)],
  leg: [L('hip_bone', /^right hip bone/i), L('gluteus_maximus', /^right gluteus maximus/i), L('femur', /^right femur/i), L('patella', /^right patella/i), L('tibia', /^right tibia/i), L('fibula', /^right fibula/i), L('calf_muscle', /gastrocnemius$/i), L('calcaneus', /^right calcaneus/i)],
};
