// Key labels for the scanned organs. BodyParts3D gives each organ dozens of parts but no labels, so a
// few landmarks are named here and placed at the middle of the parts each pattern matches
// (matched against the parts' English BodyParts3D names). The words are translated: anat.* keys.
import { N_ } from './i18n/index.js';

const L = (text, rx) => ({ text, rx });   // keys written out in full so the translation check can find them
export const ORGAN_LABELS = {
  heart: [L(N_('anat.right_atrium'), /^wall of right atrium/i), L(N_('anat.left_atrium'), /^wall of left atrium/i), L(N_('anat.right_ventricle'), /^cavity of right ventricle/i),
    L(N_('anat.left_ventricle'), /^cavity of left ventricle/i), L(N_('anat.aorta'), /^arch of aorta/i), L(N_('anat.pulmonary_trunk'), /^pulmonary trunk/i), L(N_('anat.superior_vena_cava'), /^superior vena cava/i)],
  brain: [L(N_('anat.frontal_lobe'), /^left (superior|middle|inferior) frontal gyrus/i), L(N_('anat.temporal_lobe'), /^left (middle|inferior) temporal gyrus/i), L(N_('anat.occipital_lobe'), /^left occipital lobe/i),
    L(N_('anat.cerebellum'), /^cerebellum/i), L(N_('anat.brainstem'), /^(pons|medulla oblongata)/i), L(N_('anat.corpus_callosum'), /^corpus callosum/i)],
  lungs: [L(N_('anat.trachea'), /^trachea/i), L(N_('anat.right_lung'), /^right lung/i), L(N_('anat.left_lung'), /^left lung/i), L(N_('anat.main_bronchi'), /^(left main bronchus|right main bronchus)/i), L(N_('anat.diaphragm'), /^diaphragm/i), L(N_('anat.pulmonary_trunk'), /^pulmonary trunk/i)],
  larynx: [L(N_('anat.epiglottis'), /^epiglottis/i), L(N_('anat.hyoid_bone'), /^hyoid bone/i), L(N_('anat.thyroid_cartilage'), /^thyroid cartilage/i), L(N_('anat.cricoid_cartilage'), /^cricoid cartilage/i),
    L(N_('anat.vocal_cords'), /vocal ligament/i), L(N_('anat.thyroid_gland'), /^thyroid gland/i), L(N_('anat.trachea'), /^trachea/i)],
  liver: [L(N_('anat.liver'), /^liver/i), L(N_('anat.gallbladder'), /^gallbladder/i), L(N_('anat.portal_vein'), /^hepatic portal vein/i), L(N_('anat.hepatic_veins'), /^(right|middle|left) hepatic vein$/i), L(N_('anat.bile_duct'), /^common hepatic duct/i), L(N_('anat.caudate_lobe'), /^caudate lobe of liver/i)],
  stomach: [L(N_('anat.stomach'), /^stomach/i), L(N_('anat.oesophagus'), /^esophagus/i), L(N_('anat.gastric_arteries'), /gastric artery/i)],
  pancreas: [L(N_('anat.pancreas'), /^parenchyma of pancreas/i), L(N_('anat.duodenum'), /^duodenum/i), L(N_('anat.pancreatic_duct'), /^pancreatic duct$/i)],
  spleen: [L(N_('anat.spleen'), /^spleen/i), L(N_('anat.splenic_artery'), /^splenic artery/i), L(N_('anat.splenic_vein'), /^splenic vein/i)],
  small_intestine: [L(N_('anat.duodenum'), /^duodenum/i), L(N_('anat.jejunum'), /jejunum/i), L(N_('anat.ileum'), /part of ileum/i), L(N_('anat.superior_mesenteric_artery'), /^(trunk of )?superior mesenteric artery/i)],
  large_intestine: [L(N_('anat.appendix'), /^appendix/i), L(N_('anat.ascending_colon'), /^ascending colon/i), L(N_('anat.transverse_colon'), /^transverse colon/i), L(N_('anat.descending_colon'), /^descending colon/i), L(N_('anat.rectum'), /^rectum/i)],
  kidneys: [L(N_('anat.right_kidney'), /^right kidney/i), L(N_('anat.left_kidney'), /^left kidney/i), L(N_('anat.adrenal_gland'), /^left adrenal gland/i), L(N_('anat.ureter'), /^left ureter/i), L(N_('anat.bladder'), /^urinary bladder/i), L(N_('anat.aorta'), /^abdominal aorta/i), L(N_('anat.inferior_vena_cava'), /^inferior vena cava/i)],
  eye: [L(N_('anat.cornea'), /cornea$/i), L(N_('anat.iris'), /iris$/i), L(N_('anat.lens'), /lens$/i), L(N_('anat.sclera'), /sclera$/i), L(N_('anat.optic_nerve'), /optic nerve$/i), L(N_('anat.lacrimal_gland'), /lacrimal gland$/i), L(N_('anat.eye_muscles'), /lateral rectus$/i)],
  skull: [L(N_('anat.frontal_bone'), /^frontal bone/i), L(N_('anat.parietal_bone'), /^left parietal bone/i), L(N_('anat.temporal_bone'), /^left temporal bone/i), L(N_('anat.occipital_bone'), /^occipital bone/i),
    L(N_('anat.zygomatic_bone'), /^left zygomatic bone/i), L(N_('anat.maxilla'), /^left maxilla/i), L(N_('anat.mandible'), /^mandible/i)],
  mouth: [L(N_('anat.tongue'), /^tongue/i), L(N_('anat.incisors'), /central secondary incisor/i), L(N_('anat.molars'), /^left lower (first|second) secondary molar/i), L(N_('anat.maxilla'), /^left maxilla/i), L(N_('anat.mandible'), /^mandible/i), L(N_('anat.hyoid_bone'), /^hyoid bone/i)],
  arm: [L(N_('anat.clavicle'), /^right clavicle/i), L(N_('anat.humerus'), /^right humerus/i), L(N_('anat.deltoid'), /deltoid$/i), L(N_('anat.biceps'), /biceps brachii$/i), L(N_('anat.triceps'), /triceps brachii$/i), L(N_('anat.radius'), /^right radius/i), L(N_('anat.ulna'), /^right ulna/i), L(N_('anat.hand_bones'), /^right (capitate|hamate|lunate|scaphoid|trapezium|trapezoid|pisiform|triquetral)/i)],
  leg: [L(N_('anat.hip_bone'), /^right hip bone/i), L(N_('anat.gluteus_maximus'), /^right gluteus maximus/i), L(N_('anat.femur'), /^right femur/i), L(N_('anat.patella'), /^right patella/i), L(N_('anat.tibia'), /^right tibia/i), L(N_('anat.fibula'), /^right fibula/i), L(N_('anat.calf_muscle'), /gastrocnemius$/i), L(N_('anat.calcaneus'), /^right calcaneus/i)],
};
