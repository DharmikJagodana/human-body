// The glossary: short, plain meanings of the words the site uses. In the panel and the captions the first use of
// a term in each block is underlined; it opens a small card with its meaning and a link to its own 3D model.
// The full list is the /glossary/ page (gallery.js; prerendered by scripts/prerender.mjs).
// Each term has three keys: gloss.<id> (the term), gloss.<id>_def (its meaning) and gloss.<id>_forms, the words
// that stand for it in running text in that language, comma-separated (plurals, other spellings). In Gujarati a
// case ending may follow a form (કૉક્લિયામાં), so matching allows those.
import { t, N_, getLang } from './i18n/index.js';
import { href, parse } from './router.js';

/** [id, model to open (or null), term key, meaning key, forms key (null: a word too common in the text to underline,
 *  such as liver), the part to show on its own when the model opens (a BodyParts3D name, or none)] */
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
  ['trachea', 'trachea', N_('gloss.trachea'), N_('gloss.trachea_def'), N_('gloss.trachea_forms')],
  ['diaphragm', 'diaphragm', N_('gloss.diaphragm'), N_('gloss.diaphragm_def'), N_('gloss.diaphragm_forms')],
  ['surfactant', 'alveolus', N_('gloss.surfactant'), N_('gloss.surfactant_def'), N_('gloss.surfactant_forms')],
  ['oesophagus', 'oesophagus', N_('gloss.oesophagus'), N_('gloss.oesophagus_def'), N_('gloss.oesophagus_forms')],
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
  ['myelin', 'nerve', N_('gloss.myelin'), N_('gloss.myelin_def'), N_('gloss.myelin_forms')],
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
  ['tendon', 'tendon', N_('gloss.tendon'), N_('gloss.tendon_def'), N_('gloss.tendon_forms')],
  ['cartilage', 'cartilage', N_('gloss.cartilage'), N_('gloss.cartilage_def'), N_('gloss.cartilage_forms')],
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
  ['organelle', 'mitochondrion', N_('gloss.organelle'), N_('gloss.organelle_def'), N_('gloss.organelle_forms')],
  ['femur', 'leg', N_('gloss.femur'), N_('gloss.femur_def'), N_('gloss.femur_forms'), 'Right_femur'],
  ['tibia', 'leg', N_('gloss.tibia'), N_('gloss.tibia_def'), N_('gloss.tibia_forms'), 'Right_tibia'],
  ['fibula', 'leg', N_('gloss.fibula'), N_('gloss.fibula_def'), N_('gloss.fibula_forms'), 'Right_fibula'],
  ['patella', 'leg', N_('gloss.patella'), N_('gloss.patella_def'), N_('gloss.patella_forms'), 'Right_patella'],
  ['hip_bone', 'leg', N_('gloss.hip_bone'), N_('gloss.hip_bone_def'), N_('gloss.hip_bone_forms'), 'Right_hip_bone'],
  ['humerus', 'arm', N_('gloss.humerus'), N_('gloss.humerus_def'), N_('gloss.humerus_forms'), 'Right_humerus'],
  ['radius', 'arm', N_('gloss.radius'), N_('gloss.radius_def'), null, 'Right_radius'],
  ['ulna', 'arm', N_('gloss.ulna'), N_('gloss.ulna_def'), N_('gloss.ulna_forms'), 'Right_ulna'],
  ['scapula', 'arm', N_('gloss.scapula'), N_('gloss.scapula_def'), N_('gloss.scapula_forms'), 'Right_scapula'],
  ['clavicle', 'arm', N_('gloss.clavicle'), N_('gloss.clavicle_def'), N_('gloss.clavicle_forms'), 'Right_clavicle'],
  ['carpals', 'arm', N_('gloss.carpals'), N_('gloss.carpals_def'), N_('gloss.carpals_forms'), 'Right_scaphoid'],
  ['phalanges', 'arm', N_('gloss.phalanges'), N_('gloss.phalanges_def'), N_('gloss.phalanges_forms'), 'Proximal_phalanx_of_right_index_finger'],
  ['skull', 'skull', N_('gloss.skull'), N_('gloss.skull_def'), null],
  ['mandible', 'skull', N_('gloss.mandible'), N_('gloss.mandible_def'), N_('gloss.mandible_forms'), 'Mandible'],   // i18n-ignore: a BodyParts3D part name (they stay in English)
  ['maxilla', 'skull', N_('gloss.maxilla'), N_('gloss.maxilla_def'), N_('gloss.maxilla_forms'), 'Right_maxilla'],
  ['vertebra', 'spine', N_('gloss.vertebra'), N_('gloss.vertebra_def'), N_('gloss.vertebra_forms')],
  ['rib', 'ribcage', N_('gloss.rib'), N_('gloss.rib_def'), N_('gloss.rib_forms')],
  ['sternum', 'ribcage', N_('gloss.sternum'), N_('gloss.sternum_def'), N_('gloss.sternum_forms')],
  ['bone_marrow', 'bone', N_('gloss.bone_marrow'), N_('gloss.bone_marrow_def'), N_('gloss.bone_marrow_forms')],
  ['incisor', 'mouth', N_('gloss.incisor'), N_('gloss.incisor_def'), N_('gloss.incisor_forms'), 'Right_upper_central_secondary_incisor_tooth'],
  ['canine_tooth', 'mouth', N_('gloss.canine_tooth'), N_('gloss.canine_tooth_def'), N_('gloss.canine_tooth_forms'), 'Right_upper_secondary_canine_tooth'],
  ['molar', 'mouth', N_('gloss.molar'), N_('gloss.molar_def'), N_('gloss.molar_forms'), 'Right_upper_first_secondary_molar_tooth'],
  ['tongue', 'tongue', N_('gloss.tongue'), N_('gloss.tongue_def'), null, 'Tongue'],   // i18n-ignore: a BodyParts3D part name (they stay in English)
  ['skeletal_muscle', 'skeletal_fiber', N_('gloss.skeletal_muscle'), N_('gloss.skeletal_muscle_def'), N_('gloss.skeletal_muscle_forms')],
  ['cardiac_muscle', 'cardiomyocyte', N_('gloss.cardiac_muscle'), N_('gloss.cardiac_muscle_def'), N_('gloss.cardiac_muscle_forms')],
  ['smooth_muscle', 'smooth_muscle', N_('gloss.smooth_muscle'), N_('gloss.smooth_muscle_def'), N_('gloss.smooth_muscle_forms')],
  ['biceps', 'arm', N_('gloss.biceps'), N_('gloss.biceps_def'), N_('gloss.biceps_forms'), 'Long_head_of_right_biceps_brachii'],
  ['triceps', 'arm', N_('gloss.triceps'), N_('gloss.triceps_def'), N_('gloss.triceps_forms'), 'Long_head_of_right_triceps_brachii'],
  ['deltoid', 'arm', N_('gloss.deltoid'), N_('gloss.deltoid_def'), N_('gloss.deltoid_forms'), 'Acromial_part_of_right_deltoid'],
  ['quadriceps', 'leg', N_('gloss.quadriceps'), N_('gloss.quadriceps_def'), N_('gloss.quadriceps_forms'), 'Right_rectus_femoris'],
  ['hamstrings', 'leg', N_('gloss.hamstrings'), N_('gloss.hamstrings_def'), N_('gloss.hamstrings_forms'), 'Right_semitendinosus'],
  ['gastrocnemius', 'leg', N_('gloss.gastrocnemius'), N_('gloss.gastrocnemius_def'), N_('gloss.gastrocnemius_forms'), 'Medial_head_of_right_gastrocnemius'],
  ['achilles_tendon', 'leg', N_('gloss.achilles_tendon'), N_('gloss.achilles_tendon_def'), N_('gloss.achilles_tendon_forms'), 'Right_calcaneal_tendon'],
  ['gluteus_maximus', 'leg', N_('gloss.gluteus_maximus'), N_('gloss.gluteus_maximus_def'), N_('gloss.gluteus_maximus_forms'), 'Right_gluteus_maximus'],
  ['ligament', 'leg', N_('gloss.ligament'), N_('gloss.ligament_def'), N_('gloss.ligament_forms'), 'Right_long_plantar_ligament'],
  ['neuromuscular_junction', 'nmj', N_('gloss.neuromuscular_junction'), N_('gloss.neuromuscular_junction_def'), N_('gloss.neuromuscular_junction_forms')],
  ['mitral_valve', 'heart', N_('gloss.mitral_valve'), N_('gloss.mitral_valve_def'), N_('gloss.mitral_valve_forms'), 'Anterior_leaflet_of_mitral_valve'],
  ['tricuspid_valve', 'heart', N_('gloss.tricuspid_valve'), N_('gloss.tricuspid_valve_def'), N_('gloss.tricuspid_valve_forms'), 'Septal_leaflet_of_tricuspid_valve'],
  ['aortic_valve', 'heart', N_('gloss.aortic_valve'), N_('gloss.aortic_valve_def'), N_('gloss.aortic_valve_forms'), 'Anterior_cusp_of_aortic_valve'],
  ['pulmonary_artery', 'heart', N_('gloss.pulmonary_artery'), N_('gloss.pulmonary_artery_def'), N_('gloss.pulmonary_artery_forms'), 'Pulmonary_trunk'],
  ['vena_cava', 'heart', N_('gloss.vena_cava'), N_('gloss.vena_cava_def'), N_('gloss.vena_cava_forms'), 'Superior_vena_cava'],
  ['coronary_artery', 'heart', N_('gloss.coronary_artery'), N_('gloss.coronary_artery_def'), N_('gloss.coronary_artery_forms')],
  ['blood_pressure', 'artery_wall', N_('gloss.blood_pressure'), N_('gloss.blood_pressure_def'), N_('gloss.blood_pressure_forms')],
  ['heartbeat', 'heart', N_('gloss.heartbeat'), N_('gloss.heartbeat_def'), N_('gloss.heartbeat_forms')],
  ['red_blood_cell', 'rbc', N_('gloss.red_blood_cell'), N_('gloss.red_blood_cell_def'), N_('gloss.red_blood_cell_forms')],
  ['white_blood_cell', 'blood', N_('gloss.white_blood_cell'), N_('gloss.white_blood_cell_def'), N_('gloss.white_blood_cell_forms')],
  ['platelet', 'platelet', N_('gloss.platelet'), N_('gloss.platelet_def'), N_('gloss.platelet_forms')],
  ['blood_clot', 'platelet', N_('gloss.blood_clot'), N_('gloss.blood_clot_def'), N_('gloss.blood_clot_forms')],
  ['neutrophil', 'neutrophil', N_('gloss.neutrophil'), N_('gloss.neutrophil_def'), N_('gloss.neutrophil_forms')],
  ['lymphocyte', 'lymphocyte', N_('gloss.lymphocyte'), N_('gloss.lymphocyte_def'), N_('gloss.lymphocyte_forms')],
  ['monocyte', 'monocyte', N_('gloss.monocyte'), N_('gloss.monocyte_def'), N_('gloss.monocyte_forms')],
  ['eosinophil', 'eosinophil', N_('gloss.eosinophil'), N_('gloss.eosinophil_def'), N_('gloss.eosinophil_forms')],
  ['basophil', 'basophil', N_('gloss.basophil'), N_('gloss.basophil_def'), N_('gloss.basophil_forms')],
  ['lung', 'lungs', N_('gloss.lung'), N_('gloss.lung_def'), null, 'Right_lung'],
  ['bronchiole', 'alveolus', N_('gloss.bronchiole'), N_('gloss.bronchiole_def'), N_('gloss.bronchiole_forms')],
  ['gas_exchange', 'alveolus', N_('gloss.gas_exchange'), N_('gloss.gas_exchange_def'), N_('gloss.gas_exchange_forms')],
  ['larynx', 'larynx', N_('gloss.larynx'), N_('gloss.larynx_def'), N_('gloss.larynx_forms')],
  ['epiglottis', 'larynx', N_('gloss.epiglottis'), N_('gloss.epiglottis_def'), N_('gloss.epiglottis_forms'), 'Epiglottis'],   // i18n-ignore: a BodyParts3D part name (they stay in English)
  ['vocal_cords', 'larynx', N_('gloss.vocal_cords'), N_('gloss.vocal_cords_def'), N_('gloss.vocal_cords_forms'), 'Right_vocal_ligament'],
  ['thyroid', 'thyroid', N_('gloss.thyroid'), N_('gloss.thyroid_def'), N_('gloss.thyroid_forms'), 'Thyroid_gland'],
  ['stomach', 'stomach', N_('gloss.stomach'), N_('gloss.stomach_def'), null, 'Stomach'],   // i18n-ignore: a BodyParts3D part name (they stay in English)
  ['liver', 'liver', N_('gloss.liver'), N_('gloss.liver_def'), null, 'Liver'],   // i18n-ignore: a BodyParts3D part name (they stay in English)
  ['gallbladder', 'gallbladder', N_('gloss.gallbladder'), N_('gloss.gallbladder_def'), N_('gloss.gallbladder_forms'), 'Gallbladder'],   // i18n-ignore: a BodyParts3D part name (they stay in English)
  ['bile_duct', 'gallbladder', N_('gloss.bile_duct'), N_('gloss.bile_duct_def'), N_('gloss.bile_duct_forms'), 'Common_hepatic_duct'],
  ['portal_vein', 'liver', N_('gloss.portal_vein'), N_('gloss.portal_vein_def'), N_('gloss.portal_vein_forms'), 'Hepatic_portal_vein'],
  ['hepatocyte', 'hepatocyte', N_('gloss.hepatocyte'), N_('gloss.hepatocyte_def'), N_('gloss.hepatocyte_forms')],
  ['liver_lobule', 'liver_lobule', N_('gloss.liver_lobule'), N_('gloss.liver_lobule_def'), N_('gloss.liver_lobule_forms')],
  ['small_intestine', 'small_intestine', N_('gloss.small_intestine'), N_('gloss.small_intestine_def'), N_('gloss.small_intestine_forms')],
  ['jejunum', 'small_intestine', N_('gloss.jejunum'), N_('gloss.jejunum_def'), N_('gloss.jejunum_forms'), 'Proximal_part_of_jejunum'],
  ['ileum', 'small_intestine', N_('gloss.ileum'), N_('gloss.ileum_def'), N_('gloss.ileum_forms'), 'Distal_part_of_ileum'],
  ['large_intestine', 'large_intestine', N_('gloss.large_intestine'), N_('gloss.large_intestine_def'), N_('gloss.large_intestine_forms')],
  ['colon', 'large_intestine', N_('gloss.colon'), N_('gloss.colon_def'), N_('gloss.colon_forms'), 'Transverse_colon'],
  ['appendix', 'large_intestine', N_('gloss.appendix'), N_('gloss.appendix_def'), N_('gloss.appendix_forms'), 'Appendix'],   // i18n-ignore: a BodyParts3D part name (they stay in English)
  ['rectum', 'large_intestine', N_('gloss.rectum'), N_('gloss.rectum_def'), N_('gloss.rectum_forms'), 'Rectum'],   // i18n-ignore: a BodyParts3D part name (they stay in English)
  ['peristalsis', 'small_intestine', N_('gloss.peristalsis'), N_('gloss.peristalsis_def'), N_('gloss.peristalsis_forms')],
  ['gastric_acid', 'parietal_cell', N_('gloss.gastric_acid'), N_('gloss.gastric_acid_def'), N_('gloss.gastric_acid_forms')],
  ['microvilli', 'enterocyte', N_('gloss.microvilli'), N_('gloss.microvilli_def'), N_('gloss.microvilli_forms')],
  ['gut_bacteria', 'colon_crypt', N_('gloss.gut_bacteria'), N_('gloss.gut_bacteria_def'), N_('gloss.gut_bacteria_forms')],
  ['spleen', 'spleen', N_('gloss.spleen'), N_('gloss.spleen_def'), null, 'Spleen'],   // i18n-ignore: a BodyParts3D part name (they stay in English)
  ['islet', 'pancreatic_islet', N_('gloss.islet'), N_('gloss.islet_def'), N_('gloss.islet_forms')],
  ['glucagon', 'pancreatic_islet', N_('gloss.glucagon'), N_('gloss.glucagon_def'), N_('gloss.glucagon_forms')],
  ['kidney', 'kidneys', N_('gloss.kidney'), N_('gloss.kidney_def'), null, 'Right_kidney'],
  ['bladder', 'bladder', N_('gloss.bladder'), N_('gloss.bladder_def'), N_('gloss.bladder_forms'), 'Urinary_bladder'],
  ['urethra', 'bladder', N_('gloss.urethra'), N_('gloss.urethra_def'), N_('gloss.urethra_forms'), 'Urethra'],   // i18n-ignore: a BodyParts3D part name (they stay in English)
  ['adrenal_gland', 'adrenal_glands', N_('gloss.adrenal_gland'), N_('gloss.adrenal_gland_def'), N_('gloss.adrenal_gland_forms'), 'Right_adrenal_gland'],
  ['urine', 'kidneys', N_('gloss.urine'), N_('gloss.urine_def'), N_('gloss.urine_forms')],
  ['podocyte', 'podocyte', N_('gloss.podocyte'), N_('gloss.podocyte_def'), N_('gloss.podocyte_forms')],
  ['cerebrum', 'brain', N_('gloss.cerebrum'), N_('gloss.cerebrum_def'), N_('gloss.cerebrum_forms')],
  ['cerebral_cortex', 'brain', N_('gloss.cerebral_cortex'), N_('gloss.cerebral_cortex_def'), N_('gloss.cerebral_cortex_forms')],
  ['cerebellum', 'brain', N_('gloss.cerebellum'), N_('gloss.cerebellum_def'), N_('gloss.cerebellum_forms'), 'Cerebellum'],   // i18n-ignore: a BodyParts3D part name (they stay in English)
  ['brainstem', 'brain', N_('gloss.brainstem'), N_('gloss.brainstem_def'), N_('gloss.brainstem_forms'), 'Midbrain'],   // i18n-ignore: a BodyParts3D part name (they stay in English)
  ['medulla_oblongata', 'brain', N_('gloss.medulla_oblongata'), N_('gloss.medulla_oblongata_def'), N_('gloss.medulla_oblongata_forms'), 'Medulla_oblongata'],
  ['pons', 'brain', N_('gloss.pons'), N_('gloss.pons_def'), N_('gloss.pons_forms'), 'Pons'],   // i18n-ignore: a BodyParts3D part name (they stay in English)
  ['hippocampus', 'brain', N_('gloss.hippocampus'), N_('gloss.hippocampus_def'), N_('gloss.hippocampus_forms'), 'Right_hippocampus'],
  ['amygdala', 'brain', N_('gloss.amygdala'), N_('gloss.amygdala_def'), N_('gloss.amygdala_forms'), 'Right_amygdala'],
  ['thalamus', 'brain', N_('gloss.thalamus'), N_('gloss.thalamus_def'), N_('gloss.thalamus_forms'), 'Right_thalamus'],
  ['hypothalamus', 'brain', N_('gloss.hypothalamus'), N_('gloss.hypothalamus_def'), N_('gloss.hypothalamus_forms'), 'Hypothalamus'],   // i18n-ignore: a BodyParts3D part name (they stay in English)
  ['pituitary', 'brain', N_('gloss.pituitary'), N_('gloss.pituitary_def'), N_('gloss.pituitary_forms'), 'Pituitary_gland'],
  ['corpus_callosum', 'brain', N_('gloss.corpus_callosum'), N_('gloss.corpus_callosum_def'), N_('gloss.corpus_callosum_forms'), 'Corpus_callosum'],
  ['frontal_lobe', 'brain', N_('gloss.frontal_lobe'), N_('gloss.frontal_lobe_def'), N_('gloss.frontal_lobe_forms'), 'Right_superior_frontal_gyrus'],
  ['occipital_lobe', 'brain', N_('gloss.occipital_lobe'), N_('gloss.occipital_lobe_def'), N_('gloss.occipital_lobe_forms'), 'Right_occipital_lobe'],
  ['temporal_lobe', 'brain', N_('gloss.temporal_lobe'), N_('gloss.temporal_lobe_def'), N_('gloss.temporal_lobe_forms'), 'Right_middle_temporal_gyrus'],
  ['motor_cortex', 'brain', N_('gloss.motor_cortex'), N_('gloss.motor_cortex_def'), N_('gloss.motor_cortex_forms'), 'Right_precentral_gyrus'],
  ['spinal_cord', 'body', N_('gloss.spinal_cord'), N_('gloss.spinal_cord_def'), N_('gloss.spinal_cord_forms')],
  ['motor_neuron', 'neuron', N_('gloss.motor_neuron'), N_('gloss.motor_neuron_def'), N_('gloss.motor_neuron_forms')],
  ['action_potential', 'neuron', N_('gloss.action_potential'), N_('gloss.action_potential_def'), N_('gloss.action_potential_forms')],
  ['iris', 'eye', N_('gloss.iris'), N_('gloss.iris_def'), N_('gloss.iris_forms'), 'Right_iris'],
  ['pupil', 'eye', N_('gloss.pupil'), N_('gloss.pupil_def'), N_('gloss.pupil_forms')],
  ['lens', 'eye', N_('gloss.lens'), N_('gloss.lens_def'), N_('gloss.lens_forms'), 'Right_lens'],
  ['sclera', 'eye', N_('gloss.sclera'), N_('gloss.sclera_def'), N_('gloss.sclera_forms'), 'Right_sclera'],
  ['vitreous', 'eye', N_('gloss.vitreous'), N_('gloss.vitreous_def'), N_('gloss.vitreous_forms'), 'Right_vitreous_body'],
  ['optic_nerve', 'eye', N_('gloss.optic_nerve'), N_('gloss.optic_nerve_def'), N_('gloss.optic_nerve_forms'), 'Right_optic_nerve'],
  ['lacrimal_gland', 'eye', N_('gloss.lacrimal_gland'), N_('gloss.lacrimal_gland_def'), N_('gloss.lacrimal_gland_forms'), 'Right_lacrimal_gland'],
  ['fovea', 'retina', N_('gloss.fovea'), N_('gloss.fovea_def'), N_('gloss.fovea_forms')],
  ['photoreceptor', 'retina', N_('gloss.photoreceptor'), N_('gloss.photoreceptor_def'), N_('gloss.photoreceptor_forms')],
  ['semicircular_canals', 'ear', N_('gloss.semicircular_canals'), N_('gloss.semicircular_canals_def'), N_('gloss.semicircular_canals_forms')],
  ['hair_cell', 'organ_of_corti', N_('gloss.hair_cell'), N_('gloss.hair_cell_def'), N_('gloss.hair_cell_forms')],
  ['cell', 'cell', N_('gloss.cell'), N_('gloss.cell_def'), null],
  ['cytoplasm', 'cell', N_('gloss.cytoplasm'), N_('gloss.cytoplasm_def'), N_('gloss.cytoplasm_forms')],
  ['endoplasmic_reticulum', 'cell', N_('gloss.endoplasmic_reticulum'), N_('gloss.endoplasmic_reticulum_def'), N_('gloss.endoplasmic_reticulum_forms')],
  ['golgi', 'cell', N_('gloss.golgi'), N_('gloss.golgi_def'), N_('gloss.golgi_forms')],
  ['lysosome', 'cell', N_('gloss.lysosome'), N_('gloss.lysosome_def'), N_('gloss.lysosome_forms')],
  ['rna', 'cell', N_('gloss.rna'), N_('gloss.rna_def'), N_('gloss.rna_forms')],
  ['gene', 'dna', N_('gloss.gene'), N_('gloss.gene_def'), N_('gloss.gene_forms')],
  ['chromosome', 'nucleosome', N_('gloss.chromosome'), N_('gloss.chromosome_def'), N_('gloss.chromosome_forms')],
  ['base_pair', 'dna', N_('gloss.base_pair'), N_('gloss.base_pair_def'), N_('gloss.base_pair_forms')],
  ['atp_synthase', 'atp_synthase', N_('gloss.atp_synthase'), N_('gloss.atp_synthase_def'), N_('gloss.atp_synthase_forms')],
  ['sodium_potassium_pump', 'na_k_pump', N_('gloss.sodium_potassium_pump'), N_('gloss.sodium_potassium_pump_def'), N_('gloss.sodium_potassium_pump_forms')],
  ['aquaporin', 'aquaporin', N_('gloss.aquaporin'), N_('gloss.aquaporin_def'), N_('gloss.aquaporin_forms')],
  ['ion', 'k_channel', N_('gloss.ion'), N_('gloss.ion_def'), N_('gloss.ion_forms')],
  ['osmosis', 'aquaporin', N_('gloss.osmosis'), N_('gloss.osmosis_def'), N_('gloss.osmosis_forms')],
  ['diffusion', 'alveolus', N_('gloss.diffusion'), N_('gloss.diffusion_def'), N_('gloss.diffusion_forms')],
  ['metabolism', 'hepatocyte', N_('gloss.metabolism'), N_('gloss.metabolism_def'), N_('gloss.metabolism_forms')],
  ['antigen', 'antibody', N_('gloss.antigen'), N_('gloss.antigen_def'), N_('gloss.antigen_forms')],
  ['dermis', 'skin', N_('gloss.dermis'), N_('gloss.dermis_def'), N_('gloss.dermis_forms')],
  ['epidermis', 'skin', N_('gloss.epidermis'), N_('gloss.epidermis_def'), N_('gloss.epidermis_forms')],
  ['sweat_gland', 'hair_follicle', N_('gloss.sweat_gland'), N_('gloss.sweat_gland_def'), N_('gloss.sweat_gland_forms')],
  ['hair_follicle', 'hair_follicle', N_('gloss.hair_follicle'), N_('gloss.hair_follicle_def'), N_('gloss.hair_follicle_forms')],
  ['electron', 'atom_H', N_('gloss.electron'), N_('gloss.electron_def'), N_('gloss.electron_forms')],
  ['proton', 'atom_H', N_('gloss.proton'), N_('gloss.proton_def'), N_('gloss.proton_forms')],
];

/** Each word's nearest relatives, most related first: shown under "Related words" on its page and in its card. */
const RELATED = {
  atrium: ['ventricle', 'valve', 'tricuspid_valve', 'mitral_valve', 'vena_cava'],
  ventricle: ['atrium', 'valve', 'aorta', 'pulmonary_artery', 'heartbeat'],
  valve: ['mitral_valve', 'tricuspid_valve', 'aortic_valve', 'atrium', 'vein'],
  artery: ['aorta', 'capillary', 'vein', 'blood_pressure', 'coronary_artery'],
  vein: ['vena_cava', 'capillary', 'artery', 'valve', 'portal_vein'],
  capillary: ['artery', 'vein', 'red_blood_cell', 'gas_exchange', 'alveolus'],
  aorta: ['aortic_valve', 'ventricle', 'artery', 'coronary_artery', 'blood_pressure'],
  plasma: ['red_blood_cell', 'white_blood_cell', 'platelet', 'antibody', 'glucose'],
  haemoglobin: ['heme', 'red_blood_cell', 'protein', 'gas_exchange', 'atom'],
  heme: ['haemoglobin', 'red_blood_cell', 'molecule', 'atom'],
  alveolus: ['gas_exchange', 'surfactant', 'bronchiole', 'capillary', 'lung'],
  bronchi: ['trachea', 'bronchiole', 'lung', 'alveolus'],
  trachea: ['bronchi', 'larynx', 'epiglottis', 'lung', 'cartilage'],
  diaphragm: ['lung', 'rib', 'gas_exchange', 'skeletal_muscle'],
  surfactant: ['alveolus', 'gas_exchange', 'lung', 'bronchiole'],
  oesophagus: ['stomach', 'peristalsis', 'epiglottis', 'tongue', 'mucus'],
  duodenum: ['stomach', 'small_intestine', 'bile_duct', 'pancreas', 'chyme'],
  villus: ['microvilli', 'small_intestine', 'epithelium', 'capillary', 'ileum'],
  bile: ['liver', 'gallbladder', 'bile_duct', 'duodenum', 'hepatocyte'],
  pancreas: ['islet', 'insulin', 'glucagon', 'enzyme', 'duodenum'],
  enzyme: ['protein', 'amino_acid', 'metabolism', 'gastric_acid', 'pancreas'],
  chyme: ['stomach', 'gastric_acid', 'duodenum', 'peristalsis', 'small_intestine'],
  mucus: ['stomach', 'epithelium', 'gastric_acid', 'trachea', 'oesophagus'],
  nephron: ['glomerulus', 'podocyte', 'kidney', 'urine', 'ureter'],
  glomerulus: ['nephron', 'podocyte', 'capillary', 'kidney', 'blood_pressure'],
  ureter: ['kidney', 'bladder', 'urethra', 'urine', 'nephron'],
  neuron: ['axon', 'dendrite', 'synapse', 'action_potential', 'myelin'],
  axon: ['myelin', 'action_potential', 'neuron', 'synapse', 'motor_neuron'],
  dendrite: ['neuron', 'synapse', 'axon', 'receptor'],
  myelin: ['axon', 'action_potential', 'neuron', 'spinal_cord'],
  synapse: ['neurotransmitter', 'receptor', 'neuron', 'dendrite', 'neuromuscular_junction'],
  neurotransmitter: ['synapse', 'receptor', 'neuron', 'hormone'],
  channel: ['ion', 'action_potential', 'membrane', 'sodium_potassium_pump', 'aquaporin'],
  receptor: ['synapse', 'neurotransmitter', 'hormone', 'membrane', 'protein'],
  retina: ['rods', 'cones', 'fovea', 'photoreceptor', 'optic_nerve'],
  rods: ['cones', 'photoreceptor', 'rhodopsin', 'retina'],
  cones: ['rods', 'photoreceptor', 'fovea', 'retina'],
  rhodopsin: ['rods', 'photoreceptor', 'retina', 'protein'],
  cornea: ['iris', 'lens', 'pupil', 'sclera', 'lacrimal_gland'],
  cochlea: ['hair_cell', 'stereocilia', 'ossicles', 'eardrum', 'semicircular_canals'],
  eardrum: ['ossicles', 'cochlea', 'hair_cell'],
  ossicles: ['eardrum', 'cochlea', 'hair_cell', 'semicircular_canals'],
  stereocilia: ['hair_cell', 'cochlea', 'semicircular_canals'],
  sarcomere: ['actin', 'myosin', 'skeletal_muscle', 'cardiac_muscle', 'atp'],
  actin: ['myosin', 'sarcomere', 'skeletal_muscle', 'protein'],
  myosin: ['actin', 'sarcomere', 'atp', 'skeletal_muscle'],
  tendon: ['achilles_tendon', 'ligament', 'collagen', 'skeletal_muscle', 'biceps'],
  cartilage: ['patella', 'ligament', 'collagen', 'trachea', 'bone_marrow'],
  collagen: ['tendon', 'ligament', 'cartilage', 'protein', 'dermis'],
  membrane: ['cell', 'channel', 'receptor', 'aquaporin', 'cytoplasm'],
  mitochondrion: ['atp', 'atp_synthase', 'metabolism', 'cell', 'organelle'],
  nucleus: ['dna', 'chromosome', 'gene', 'cell', 'rna'],
  ribosome: ['protein', 'rna', 'amino_acid', 'endoplasmic_reticulum'],
  dna: ['gene', 'chromosome', 'base_pair', 'rna', 'nucleus'],
  atp: ['atp_synthase', 'mitochondrion', 'metabolism', 'sodium_potassium_pump', 'myosin'],
  protein: ['amino_acid', 'ribosome', 'enzyme', 'gene', 'collagen'],
  amino_acid: ['protein', 'ribosome', 'rna', 'enzyme'],
  insulin: ['glucose', 'glucagon', 'islet', 'pancreas', 'hormone'],
  glucose: ['insulin', 'glycogen', 'glucagon', 'metabolism', 'atp'],
  glycogen: ['glucose', 'liver', 'hepatocyte', 'glucagon', 'insulin'],
  hormone: ['insulin', 'glucagon', 'pituitary', 'thyroid', 'adrenal_gland'],
  antibody: ['antigen', 'lymphocyte', 'white_blood_cell', 'protein'],
  epithelium: ['tissue', 'villus', 'mucus', 'epidermis', 'microvilli'],
  molecule: ['atom', 'protein', 'dna', 'ion'],
  atom: ['electron', 'proton', 'molecule', 'ion'],
  tissue: ['cell', 'epithelium', 'organelle', 'skeletal_muscle'],
  organelle: ['mitochondrion', 'nucleus', 'ribosome', 'golgi', 'lysosome'],
  femur: ['hip_bone', 'tibia', 'patella', 'quadriceps', 'bone_marrow'],
  tibia: ['fibula', 'femur', 'patella', 'ligament', 'gastrocnemius'],
  fibula: ['tibia', 'femur', 'gastrocnemius', 'ligament'],
  patella: ['femur', 'tibia', 'quadriceps', 'ligament', 'cartilage'],
  hip_bone: ['femur', 'gluteus_maximus', 'vertebra', 'hamstrings'],
  humerus: ['scapula', 'radius', 'ulna', 'biceps', 'triceps'],
  radius: ['ulna', 'humerus', 'carpals', 'biceps'],
  ulna: ['radius', 'humerus', 'carpals', 'triceps'],
  scapula: ['clavicle', 'humerus', 'deltoid', 'rib'],
  clavicle: ['scapula', 'sternum', 'humerus', 'deltoid'],
  carpals: ['radius', 'ulna', 'phalanges', 'ligament'],
  phalanges: ['carpals', 'radius', 'ulna', 'tendon'],
  skull: ['mandible', 'maxilla', 'vertebra', 'cerebrum'],
  mandible: ['maxilla', 'skull', 'molar', 'incisor', 'tongue'],
  maxilla: ['mandible', 'skull', 'incisor', 'molar'],
  vertebra: ['spinal_cord', 'rib', 'skull', 'hip_bone'],
  rib: ['sternum', 'vertebra', 'diaphragm', 'lung'],
  sternum: ['rib', 'clavicle', 'bone_marrow'],
  bone_marrow: ['red_blood_cell', 'white_blood_cell', 'platelet', 'femur', 'sternum'],
  incisor: ['canine_tooth', 'molar', 'mandible', 'maxilla'],
  canine_tooth: ['incisor', 'molar', 'mandible', 'maxilla'],
  molar: ['incisor', 'canine_tooth', 'mandible', 'tongue'],
  tongue: ['molar', 'epiglottis', 'oesophagus', 'larynx', 'mandible'],
  skeletal_muscle: ['sarcomere', 'tendon', 'neuromuscular_junction', 'motor_neuron', 'biceps'],
  cardiac_muscle: ['heartbeat', 'sarcomere', 'smooth_muscle', 'skeletal_muscle', 'ventricle'],
  smooth_muscle: ['peristalsis', 'artery', 'skeletal_muscle', 'cardiac_muscle'],
  biceps: ['triceps', 'humerus', 'radius', 'tendon', 'skeletal_muscle'],
  triceps: ['biceps', 'humerus', 'ulna', 'deltoid'],
  deltoid: ['scapula', 'clavicle', 'humerus', 'triceps'],
  quadriceps: ['hamstrings', 'femur', 'patella', 'gluteus_maximus'],
  hamstrings: ['quadriceps', 'femur', 'gluteus_maximus', 'tibia'],
  gastrocnemius: ['achilles_tendon', 'tibia', 'fibula', 'hamstrings'],
  achilles_tendon: ['gastrocnemius', 'tendon', 'tibia', 'fibula'],
  gluteus_maximus: ['hip_bone', 'hamstrings', 'quadriceps', 'femur'],
  ligament: ['tendon', 'cartilage', 'patella', 'collagen'],
  neuromuscular_junction: ['motor_neuron', 'synapse', 'skeletal_muscle', 'neurotransmitter'],
  mitral_valve: ['tricuspid_valve', 'aortic_valve', 'valve', 'atrium', 'ventricle'],
  tricuspid_valve: ['mitral_valve', 'valve', 'atrium', 'ventricle', 'vena_cava'],
  aortic_valve: ['aorta', 'mitral_valve', 'valve', 'ventricle'],
  pulmonary_artery: ['ventricle', 'lung', 'vena_cava', 'aorta'],
  vena_cava: ['atrium', 'vein', 'tricuspid_valve', 'pulmonary_artery'],
  coronary_artery: ['aorta', 'cardiac_muscle', 'artery', 'blood_clot'],
  blood_pressure: ['artery', 'heartbeat', 'aorta', 'capillary'],
  heartbeat: ['ventricle', 'atrium', 'cardiac_muscle', 'blood_pressure'],
  red_blood_cell: ['haemoglobin', 'capillary', 'bone_marrow', 'plasma', 'spleen'],
  white_blood_cell: ['neutrophil', 'lymphocyte', 'monocyte', 'antibody', 'bone_marrow'],
  platelet: ['blood_clot', 'bone_marrow', 'plasma', 'red_blood_cell'],
  blood_clot: ['platelet', 'plasma', 'coronary_artery'],
  neutrophil: ['white_blood_cell', 'monocyte', 'eosinophil', 'basophil', 'lymphocyte'],
  lymphocyte: ['antibody', 'antigen', 'white_blood_cell', 'spleen', 'neutrophil'],
  monocyte: ['white_blood_cell', 'neutrophil', 'lymphocyte', 'lysosome'],
  eosinophil: ['basophil', 'neutrophil', 'white_blood_cell'],
  basophil: ['eosinophil', 'neutrophil', 'white_blood_cell'],
  lung: ['alveolus', 'bronchi', 'diaphragm', 'gas_exchange', 'trachea'],
  bronchiole: ['bronchi', 'alveolus', 'lung', 'smooth_muscle'],
  gas_exchange: ['alveolus', 'capillary', 'haemoglobin', 'diffusion', 'lung'],
  larynx: ['vocal_cords', 'epiglottis', 'trachea', 'thyroid'],
  epiglottis: ['larynx', 'trachea', 'oesophagus', 'tongue'],
  vocal_cords: ['larynx', 'epiglottis', 'trachea'],
  thyroid: ['larynx', 'hormone', 'metabolism', 'pituitary'],
  stomach: ['gastric_acid', 'chyme', 'oesophagus', 'duodenum', 'mucus'],
  liver: ['hepatocyte', 'liver_lobule', 'bile', 'portal_vein', 'gallbladder'],
  gallbladder: ['bile', 'bile_duct', 'liver', 'duodenum'],
  bile_duct: ['bile', 'gallbladder', 'duodenum', 'liver'],
  portal_vein: ['liver', 'liver_lobule', 'small_intestine', 'vein'],
  hepatocyte: ['liver', 'liver_lobule', 'bile', 'glycogen', 'metabolism'],
  liver_lobule: ['hepatocyte', 'liver', 'portal_vein', 'bile_duct'],
  small_intestine: ['duodenum', 'jejunum', 'ileum', 'villus', 'peristalsis'],
  jejunum: ['duodenum', 'ileum', 'small_intestine', 'villus'],
  ileum: ['jejunum', 'small_intestine', 'large_intestine', 'villus'],
  large_intestine: ['colon', 'appendix', 'rectum', 'gut_bacteria', 'ileum'],
  colon: ['large_intestine', 'rectum', 'gut_bacteria', 'appendix'],
  appendix: ['large_intestine', 'colon', 'ileum'],
  rectum: ['colon', 'large_intestine', 'peristalsis', 'gut_bacteria'],
  peristalsis: ['smooth_muscle', 'oesophagus', 'small_intestine', 'chyme'],
  gastric_acid: ['stomach', 'chyme', 'mucus', 'enzyme'],
  microvilli: ['villus', 'epithelium', 'small_intestine', 'membrane'],
  gut_bacteria: ['colon', 'large_intestine', 'appendix'],
  spleen: ['red_blood_cell', 'lymphocyte', 'white_blood_cell'],
  islet: ['insulin', 'glucagon', 'pancreas', 'hormone'],
  glucagon: ['insulin', 'glucose', 'glycogen', 'islet'],
  kidney: ['nephron', 'ureter', 'urine', 'adrenal_gland', 'bladder'],
  bladder: ['urine', 'ureter', 'urethra', 'kidney'],
  urethra: ['bladder', 'urine', 'ureter'],
  adrenal_gland: ['kidney', 'hormone', 'hypothalamus'],
  urine: ['kidney', 'bladder', 'nephron', 'urethra'],
  podocyte: ['glomerulus', 'nephron', 'kidney'],
  cerebrum: ['cerebral_cortex', 'frontal_lobe', 'corpus_callosum', 'cerebellum'],
  cerebral_cortex: ['cerebrum', 'frontal_lobe', 'temporal_lobe', 'occipital_lobe', 'motor_cortex'],
  cerebellum: ['brainstem', 'cerebrum', 'pons'],
  brainstem: ['medulla_oblongata', 'pons', 'spinal_cord', 'cerebellum'],
  medulla_oblongata: ['brainstem', 'pons', 'spinal_cord', 'heartbeat'],
  pons: ['brainstem', 'medulla_oblongata', 'cerebellum'],
  hippocampus: ['amygdala', 'temporal_lobe', 'thalamus', 'cerebral_cortex'],
  amygdala: ['hippocampus', 'hypothalamus', 'temporal_lobe'],
  thalamus: ['hypothalamus', 'cerebral_cortex', 'hippocampus', 'brainstem'],
  hypothalamus: ['pituitary', 'thalamus', 'hormone', 'amygdala'],
  pituitary: ['hypothalamus', 'hormone', 'thyroid', 'adrenal_gland'],
  corpus_callosum: ['cerebrum', 'cerebral_cortex', 'frontal_lobe'],
  frontal_lobe: ['motor_cortex', 'cerebral_cortex', 'temporal_lobe', 'occipital_lobe'],
  occipital_lobe: ['optic_nerve', 'cerebral_cortex', 'frontal_lobe', 'temporal_lobe'],
  temporal_lobe: ['hippocampus', 'cochlea', 'cerebral_cortex', 'frontal_lobe'],
  motor_cortex: ['frontal_lobe', 'motor_neuron', 'spinal_cord', 'cerebral_cortex'],
  spinal_cord: ['vertebra', 'brainstem', 'motor_neuron', 'neuron'],
  motor_neuron: ['neuromuscular_junction', 'spinal_cord', 'motor_cortex', 'axon'],
  action_potential: ['axon', 'ion', 'channel', 'sodium_potassium_pump', 'myelin'],
  iris: ['pupil', 'cornea', 'lens', 'sclera'],
  pupil: ['iris', 'lens', 'cornea', 'retina'],
  lens: ['cornea', 'iris', 'vitreous', 'retina'],
  sclera: ['cornea', 'iris', 'vitreous', 'lacrimal_gland'],
  vitreous: ['lens', 'retina', 'sclera'],
  optic_nerve: ['retina', 'occipital_lobe', 'photoreceptor'],
  lacrimal_gland: ['cornea', 'sclera', 'iris'],
  fovea: ['cones', 'retina', 'photoreceptor'],
  photoreceptor: ['rods', 'cones', 'retina', 'rhodopsin'],
  semicircular_canals: ['cochlea', 'hair_cell', 'stereocilia', 'cerebellum'],
  hair_cell: ['stereocilia', 'cochlea', 'semicircular_canals'],
  cell: ['membrane', 'nucleus', 'cytoplasm', 'mitochondrion', 'organelle'],
  cytoplasm: ['cell', 'membrane', 'organelle', 'ribosome'],
  endoplasmic_reticulum: ['ribosome', 'golgi', 'protein', 'nucleus'],
  golgi: ['endoplasmic_reticulum', 'lysosome', 'protein', 'organelle'],
  lysosome: ['golgi', 'organelle', 'enzyme', 'monocyte'],
  rna: ['dna', 'ribosome', 'gene', 'protein'],
  gene: ['dna', 'chromosome', 'protein', 'base_pair'],
  chromosome: ['dna', 'gene', 'nucleus'],
  base_pair: ['dna', 'gene', 'rna'],
  atp_synthase: ['atp', 'mitochondrion', 'protein'],
  sodium_potassium_pump: ['atp', 'ion', 'action_potential', 'membrane'],
  aquaporin: ['osmosis', 'membrane', 'channel', 'kidney'],
  ion: ['channel', 'sodium_potassium_pump', 'action_potential', 'atom'],
  osmosis: ['aquaporin', 'diffusion', 'membrane'],
  diffusion: ['osmosis', 'gas_exchange', 'membrane'],
  metabolism: ['atp', 'enzyme', 'glucose', 'mitochondrion'],
  antigen: ['antibody', 'lymphocyte', 'white_blood_cell'],
  dermis: ['epidermis', 'sweat_gland', 'hair_follicle', 'collagen'],
  epidermis: ['dermis', 'epithelium', 'hair_follicle'],
  sweat_gland: ['dermis', 'epidermis', 'hair_follicle'],
  hair_follicle: ['dermis', 'epidermis', 'sweat_gland'],
  electron: ['proton', 'atom', 'ion'],
  proton: ['electron', 'atom', 'ion', 'atp_synthase'],
};
/** A word's related words, as TERMS entries. */
export const relatedTerms = id => (RELATED[id] || []).map(r => TERMS.find(x => x[0] === r)).filter(Boolean);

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
  for (const [id, , , , forms] of TERMS) if (forms) for (const f of unmark(t(forms)).split(',').map(s => s.trim()).filter(Boolean)) byForm.set(f.toLowerCase(), id);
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
  const x = document.dir === 'rtl' ? r.right - w : r.left;   // lined up with where the word starts: its right edge in Arabic, Persian and Urdu
  card.style.left = Math.max(12, Math.min(x, innerWidth - w - 12)) + 'px';
  const h = card.offsetHeight, below = r.bottom + 8 + h < innerHeight - 8;
  card.style.top = (below ? r.bottom + 8 : Math.max(8, r.top - h - 8)) + 'px';
}
function open(btn, id = btn.dataset.g) {
  const T = TERMS.find(x => x[0] === id); if (!T) return;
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
  if (from === btn && !card.hidden && id === btn.dataset.g) { close(); return; }
  close(false);
  const [, model, term, def, , part] = T;
  const x = mk('button', 'gl-x', '×'); x.type = 'button'; x.setAttribute('aria-label', t('app.close')); x.addEventListener('click', () => close());
  const h = mk('p', 'gl-term', t(term)); h.id = 'glcard-term';
  const p = mk('p', 'gl-def', t(def)); p.id = 'glcard-def';
  const links = mk('p', 'gl-links');
  const here = parse().kind === 'explore' ? parse().id : null;
  if (model && (model !== here || part)) { const a = mk('a', '', t('gloss.see_3d')); a.href = modelLink(T); links.append(a); }
  const all = mk('a', '', t('gloss.all_terms')); all.href = href('glossary') + '#g-' + id; links.append(all);
  // three related words: each one turns the card into that word, so readers can browse without leaving the view
  const rel = mk('p', 'gl-rel'), near = relatedTerms(id).slice(0, 3);
  if (near.length) rel.append(mk('span', 'gl-rel-h', t('gterm.related')));
  for (const R of near) {
    const b = mk('button', 'gl-r', t(R[2])); b.type = 'button';
    b.addEventListener('click', () => open(from, R[0]));
    rel.append(b);
  }
  card.replaceChildren(mk('p', 'gl-kicker', t('gloss.kicker')), h, p, ...(near.length ? [rel] : []), links, x);
  card.hidden = false; from = btn; btn.setAttribute('aria-expanded', 'true'); btn.setAttribute('aria-controls', 'glcard');
  place(btn);
  card.focus({ preventScroll: true });
}
/** A word's 3D model, opened with its part shown on its own when it has one: /explore/leg/?part=Right_tibia */
export const modelLink = ([, model, , , , part]) => href('explore', model) + (part ? '?part=' + part : '');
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
