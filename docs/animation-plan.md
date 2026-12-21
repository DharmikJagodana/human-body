# Animating the real processes: model audit and plan

> **Status (December 2026): Phases 0, 1 and 2 are built.** 29 models now run their real process. Phase 1: heart, lungs,
> alveoli, blood vessel, capillary, haemoglobin, heme, ATP synthase, myosin, sarcomere, neuron, synapse,
> nerve–muscle junction, leg and stomach. Phase 2: small and large intestine, villus, gastric pit, liver lobule,
> pancreatic islet, insulin, glomerulus, kidneys, K⁺ channel, Na⁺/K⁺ pump, aquaporin, eye and arm. The code is in `src/processes/`. Two choices differ from the plan below:
> - Hinges, flow paths and centrelines are worked out in the app from each model's own geometry, rather than exported
>   from Blender.
> - Beating, breathing and churning use transforms and shader squeezes rather than shape keys.
>
> That avoided the Draco risk, and the Blender work came down to fixing the arm and leg groups and adding the
> diaphragm to the lungs. Phase 3 is still to do.

**Goal:** a step should show the actual process happening, not only highlight the parts involved. For example:
- the valves open and shut;
- blood moves through the right chambers;
- the diaphragm drops and the lungs fill;
- an action potential runs down the axon;
- ATP synthase turns.

This document reviews every model for what it can show moving. It then lists the model upgrades in Blender that the
missing motions need, and proposes the runtime and the order of work.

## 1. What the models contain today

The review extracted the node structure of all 73 models (`public/models/*.glb`) and the part lists in the catalogs.

**Findings**

1. **No model has animations or shape keys.** No glTF animation clips, no morph targets. All motion is in the app.
2. **Only 2 of 73 models show their process.**
   - The sarcomere contracts: `actin_left`/`actin_right` slide and the Z-discs narrow.
   - The heart muscle cell pulses with a uniform scale change.

   Every other model spins slowly, and "flow" is just a slower spin.
3. **The anatomy is very well separated.**
   - The heart has every valve cusp and leaflet as its own part:
     - aortic: 3 cusps;
     - pulmonary: 3 cusps;
     - mitral: 2 leaflets;
     - tricuspid: 3 leaflets.
   - It also has the cavity of each of the 4 chambers (the blood volumes themselves), the atrial and ventricular walls, the
     papillary muscles, and the great vessels.
   - The eye has its lens, iris and all six eye muscles. The larynx has its arytenoid cartilages and vocal ligaments.
4. **The molecules are split into their real subunits.** For example:
   - ATP synthase: `c_ring`, `gamma` and `epsilon` (the rotor) and the `alpha`/`beta` (the stator head);
   - myosin: `motor_domain` and `lever_arm`;
   - haemoglobin: `alpha_1`, `alpha_2`, `beta_1`, `beta_2` and 4 hemes.

   Rotations and hinge motions can be done now.
5. **Cells and tissues merge every copy of a part into one mesh.** All the red cells in a vessel are one object called
   `red_blood_cells`, and the same goes for `synaptic_vesicles`, `secretory_granules`, `k_ions` and so on. Things that
   should move one by one need to be replaced with copies made in the app at run time, along paths exported from Blender.
6. **Two grouping bugs in the anatomy build** (`organ_groups()` in `blender/build_anatomy.py`):
   - The **right leg** contains the right hand's finger bones and hand muscles. The hand hangs at hip height, and the
     group was split by position.
   - The **right arm** is missing the biceps, triceps and deltoid. Their names start "Long head of right biceps
     brachii…", not "Right…", so the filter skipped them. The elbow can't flex until this is fixed.
7. **The diaphragm and the intercostal muscles exist in the data but are not in the lungs view.** Breathing needs both.
8. **Steps:** 32 of the 73 models have walkthroughs; 41 have none, mostly blood cells, molecules and atoms.

## 2. How the animation will work

### Runtime (in the app)

There will be one small module per process in `src/processes/`, registered by model id:

```js
// src/processes/heart.js
export default {
  id: 'heart',
  period: 0.8,                       // seconds per cycle at real speed (75 beats per minute)
  slowdown: 4,                       // shown slowed 4× by default; the caption says so
  phases: [                          // each step of the walkthrough maps to part of the cycle
    { step: 0, from: 0.00, to: 0.15 },   // atria contract, ventricles fill
    { step: 1, from: 0.15, to: 0.45 },   // ventricles contract, semilunar valves open
    // ...
  ],
  setup(kit, model) { /* find parts, create flows, return update(t) */ },
  readout: 'ecg',                    // live chart in the caption: ECG, lung volume, membrane voltage…
};
```

**Tool kit (`src/processes/kit.js`)**, which every process uses:

| Tool | What it does | Used for |
| --- | --- | --- |
| `hinge(part, axis, curve)` | Rotates a part around a hinge exported from Blender | Valves, joints, myosin lever, arytenoids |
| `spin(parts, axis, speed)` | Rotates about an axis | ATP synthase rotor, flagella |
| `morph(part, key, curve)` | Plays a shape key (morph target) | Heartbeat, breathing, stomach churn, pupil, bladder |
| `flow(path, options)` | Moves instanced particles along a path, with colour changes along the way | Blood, air, food, ions, water, vesicles |
| `wave(part, axis, options)` | Sends a travelling bulge or glow along a tube (shader) | Peristalsis, action potential, ureter |
| `pulse(parts, curve)` | Changes scale or emissive glow over time | Electrical conduction, secretion, firing |
| `clip(name)` | Plays an animation clip baked in Blender | Complex motion that is easier to keyframe by hand |

**Sync with steps:**
- **Play the steps** loops the process inside each step's phase, so step 2 of the heart shows the ventricles contracting
  and the pulmonary valve opening, over and over, until the next step.
- The step's highlight stays on.
- Outside step mode, the full process loops.

**Time, like scale:** the caption shows the speed, such as "real speed" or "slowed 1,000×", just as the rail shows the
magnification. An action potential lasts about 1 ms, so it has to be shown slowed down, and the app should say by how
much.

**Live readout:** a small chart in the caption, synced to the motion:
- an ECG and pressures for the heart;
- lung volume for breathing;
- membrane voltage for the neuron;
- glucose and insulin for the islet.

This brings back the old physiology graph, now tied to the real model.

**Quality floor:**
- `prefers-reduced-motion` starts processes paused, with a play control.
- Particle counts scale down on phones.
- Every motion is also described in the caption text.

### Model upgrades (in Blender)

| Upgrade | Why | Models |
| --- | --- | --- |
| **Hinges:** set each moving part's pivot on its real attachment, and export `extras.hinge = {origin, axis}` | Valves must swing from their annulus, and bones from their joint | Heart valves (11 cusps and leaflets), knee, hip, ankle, elbow, shoulder, arytenoids, eyeball |
| **Shape keys**, exported as glTF morph targets | Soft-tissue motion that rotation can't fake | Heart: ventricular wall and atrial walls (systole), chamber cavities (volume). Lungs (inhale), diaphragm (descent), stomach (churn), bladder (filling), iris (pupil), lens (accommodation), red cell (squeezing through a capillary) |
| **Flow paths:** export curves as `extras.paths` (point lists, in model space) | Particles need the real route | Heart blood route (venae cavae → RA → tricuspid → RV → pulmonary trunk; pulmonary veins → LA → mitral → LV → aorta), airways, the GI tract centreline, the axon, ureters, capillaries, sinusoids, crypts, ion pores |
| **Split or replace merged copies** | One mesh can't move cells one by one | Red cells in blood, capillary, alveolus, lobule and spleen; synaptic and ACh vesicles; secretory and zymogen granules; ions. The procedural builders already know where each copy sits, so they export those positions and the app makes the copies |
| **Baked clips** (only where keyframing is simpler) | Hand-made motion | Exocytosis (vesicle fuses and opens), platelet activation (the `activated` mesh already exists), neutrophil crawling |
| **Fix groups** | See findings 6 and 7 | Arm, leg; add the diaphragm and intercostals to a breathing view |

**Risk to check first:** morph targets with Draco compression. The Blender exporter and three.js's `DRACOLoader` should
handle them, but this is untested here. If it fails, the meshes with shape keys use meshopt compression or none; they are
small.

**New data:** molecule motions that need a second real structure need two downloads from the RCSB PDB (free, CC0), which
need your OK first:
- oxy-haemoglobin (for example 1HHO), for the T→R shift;
- a pre-power-stroke myosin (for example 1BR2), for the stroke.

## 3. Model by model

Priority: **1** = flagship process, do first · **2** = next · **3** = later or nice to have.
"Now" means it can be done with the parts as they are. "Upgrade" means it needs the Blender work above.

### Body and organs

| Model | The real process to show | Possible | Priority |
| --- | --- | --- | --- |
| Whole body | Circulation overview: a pulse travels from the heart out along the arteries and returns through the veins; breathing rises and falls | Now (glow along arteries and veins with `wave`) | 2 |
| Heart | **Cardiac cycle**: atria contract → AV valves open → ventricles contract → semilunar valves open → relaxation; blood flows through the right and left sides; ECG and pressures | Valves: upgrade (hinges). Flow: upgrade (paths). Beat: upgrade (shape keys) | **1** |
| Lungs and airways | **Breathing**: diaphragm descends, ribs lift, lungs fill; air moves down the airway tree and back | Upgrade: diaphragm and ribs in the view, shape keys, airway path | **1** |
| Larynx and thyroid | Vocal folds open for breathing and close and vibrate for voice; epiglottis tips down when swallowing | Upgrade: hinges on the arytenoids and epiglottis | 3 |
| Liver and gallbladder | Blood in from the portal vein and hepatic artery, out by the hepatic veins; bile flows the other way to the gallbladder, which squeezes after a meal | Now: flows along the vessel trees (centrelines derived from the meshes). Gallbladder: shape key | 2 |
| Stomach and oesophagus | **Swallowing and churning**: a bolus travels down the oesophagus, peristaltic waves sweep toward the pylorus, chyme leaves in small squirts | Upgrade: GI centreline path, `wave` shader | **1** |
| Pancreas and duodenum | Juice flows down the pancreatic duct into the duodenum | Now: flow along the duct mesh | 3 |
| Spleen | Blood in by the splenic artery, filtered, out by the vein | Now: flow | 3 |
| Small intestine | Peristalsis and segmentation mixing food along 6 m | Upgrade: centreline, `wave` | 2 |
| Large intestine | Slow mass movements; water absorbed as contents firm up | Upgrade: centreline, `wave` | 3 |
| Kidneys and urinary tract | Blood in and out of each kidney, urine down the ureters in peristaltic squirts, bladder fills | Flows now; ureter wave and bladder fill: upgrade | 2 |
| Brain | A signal path, such as seeing → visual cortex → motor cortex | Now: `pulse` glow on regions | 3 |
| Eye | **Pupil** narrows in bright light; **lens** thickens for near focus; eye muscles turn the eye | Upgrade: iris and lens shape keys, eyeball pivot | 2 |
| Skull | (Structure only.) Jaw opening | Upgrade: hinge on the mandible | 3 |
| Teeth and jaws | Chewing: the jaw opens and closes | Upgrade: hinge | 3 |
| Right arm | **Elbow flexion**: biceps shortens, triceps lengthens | Fix the group first, then hinges and muscle shortening | 2 |
| Right leg | **Taking a step**: hip, knee and ankle angles over a walking cycle; quadriceps and hamstrings alternate | Fix the group first, then joint hinges; muscles follow their bones | **1** (it ends the "Taking a step" tour) |

### Tissues

| Model | The real process to show | Possible | Priority |
| --- | --- | --- | --- |
| Blood in a small vessel | Red cells, white cells and platelets flowing, red cells tumbling | Upgrade: replace the merged cells with instanced ones on the vessel path | **1** |
| Alveoli | **Gas exchange**: air in; O₂ crosses into red cells, which turn bright red; CO₂ goes out | Upgrade: capillary paths; red cells as instances | **1** |
| Small-intestine villi | Nutrients enter enterocytes, then capillaries (sugars, amino acids) and the lacteal (fats); the villus sways | Upgrade: paths | 2 |
| Wall of a muscular artery | Pulse: the wall stretches with each beat and recoils; smooth muscle narrows the vessel | Upgrade: shape key | 3 |
| Capillary | Red cells squeeze through in single file; plasma leaks out at the arterial end and back in at the venous end | Upgrade: red cell shape key, path | **1** |
| Renal corpuscle (glomerulus) | **Filtration**: blood in by the afferent arteriole, fluid pushed into Bowman's capsule, on to the tubule | Upgrade: paths | 2 |
| Compact and spongy bone | Remodelling: osteoclasts dig, osteoblasts fill (slow) | Upgrade: baked clip | 3 |
| Skin | Sweating; goosebumps (arrector pili pull the hair up); touch receptors firing | Hair hinge and sweat flow: upgrade | 3 |
| Neuromuscular junction | **Signal to muscle**: action potential arrives → ACh vesicles release → receptors open → the fibre fires | Upgrade: vesicles as instances; `wave` on the axon | **1** |
| Liver lobule | Blood flows inward along the sinusoids to the central vein; bile flows outward | Upgrade: sinusoid paths | 2 |
| Gastric pits and glands | Parietal cells secrete acid, chief cells pepsinogen; mucus wells up and coats the surface | Upgrade: paths and particles | 2 |
| Pancreatic islet | **Blood sugar**: glucose rises → beta cells release insulin granules into the capillaries | Upgrade: granules as instances; readout of glucose and insulin | 2 |
| Colon crypt | Cells born at the base climb to the surface over about 5 days and shed | Upgrade: cell instances on crypt paths | 3 |
| Spleen pulp | Red cells squeeze through slits; stiff old ones are caught by macrophages | Upgrade: paths | 3 |

### Cells

| Model | The real process to show | Possible | Priority |
| --- | --- | --- | --- |
| Red blood cell | Bends to squeeze through a capillary; picks up O₂ (colour change) | Upgrade: shape key | 2 |
| Neutrophil, eosinophil, basophil, monocyte, lymphocyte | Crawling out of a vessel toward an infection; releasing granules | Upgrade: baked clips | 3 |
| Platelet | Activation: from a smooth disc to a spiky shape, sticking at a wound | Now-ish: crossfade to the existing `activated` mesh | 3 |
| Animal cell | Protein route: ribosome → ER → Golgi → vesicle → out of the membrane | Upgrade: path and vesicle instances | 2 |
| Mitochondrion | **Respiration**: the electron transport chain pumps protons; ATP synthase turns and makes ATP | Partly now (ATP synthase spins), protons: flow | 2 |
| Motor neuron | **Action potential**: dendrites sum input → the hillock fires → the impulse jumps node to node (myelin) → terminals | Now: `wave` glow along `axon`, jumping at `nodes_of_ranvier` | **1** |
| Chemical synapse | **Transmission**: Ca²⁺ enters → vesicles fuse → neurotransmitter crosses → receptors open | Upgrade: vesicles as instances; baked fusion clip | **1** |
| Skeletal muscle fibre | Ca²⁺ released from the SR along the T-tubules; myofibrils shorten | Now: `pulse` on the SR, slight shortening | 2 |
| Sarcomere | Contraction (already shown); add myosin heads cycling and Ca²⁺ arriving | Now | **1** (upgrade the existing motion) |
| Cardiac muscle cells | Beat in sequence, signal through gap junctions | Now: staggered `pulse` | 2 |
| Enterocyte | Absorbing sugars and fats; chylomicrons leaving at the base | Upgrade: paths | 3 |
| Podocyte | Filtrate passing through the slits between foot processes | Upgrade: paths | 3 |
| Hepatocyte | Glycogen stored after a meal, released between meals; bile pumped into the canaliculus | Upgrade: particles | 3 |
| Parietal cell | **Acid secretion**: tubulovesicles fuse with the canaliculus; proton pumps push H⁺ out | Partly now (`pulse`); vesicle fusion: clip | 2 |

### Molecules and atoms

| Model | The real process to show | Possible | Priority |
| --- | --- | --- | --- |
| Haemoglobin | **Cooperative O₂ binding**: O₂ lands on each heme; the chains shift (T → R) | O₂ arriving: now. True T→R shift: needs a second PDB structure | **1** (O₂ binding now; shift later) |
| Heme | O₂ binds to the iron | Now | 2 |
| Myoglobin | O₂ binding and release | Now | 3 |
| ATP synthase | **Rotary motor**: protons through the c-ring turn it with gamma; beta subunits change shape and release ATP | Now: rotate `c_ring`, `gamma`, `epsilon`; protons flow; ATP leaves | **1** |
| Myosin II head | **Power stroke**: ATP binds, the head lets go of actin and cocks; it binds again and the lever arm swings about 10 nm | Lever swing now (hinge on `lever_arm`, pivot set in Blender); full motion needs a second structure | **1** |
| Actin | Monomers joining a filament (treadmilling) | Upgrade: copies | 3 |
| Potassium channel | **K⁺ ions moving in single file** through the selectivity filter | Now: flow along the pore axis | 2 |
| Sodium–potassium pump | **3 Na⁺ out, 2 K⁺ in per ATP**, alternating open sides | Now: ion flows. Conformational change: needs structures | 2 |
| Aquaporin-1 | **Water molecules in single file**, about 3 billion a second | Now: flow along each of the 4 pores | 2 |
| Insulin | The hexamer comes apart into 6 working monomers in the blood | Now: move the 6 `insulin_n` parts apart | 2 |
| Glucose, ATP, water | Bonds vibrating; ATP losing its last phosphate (→ ADP + energy) | Now: split `phosphates` | 3 |
| DNA | Unzipping for copying or transcription | Upgrade: procedural rebuild with separable base pairs | 3 |
| Nucleosome | DNA unwrapping from the histone core | Upgrade | 3 |
| Collagen | Three strands twisting into a rope; fibres forming | Now: strand twist | 3 |
| Antibody | Arms flexing at the hinge; binding an antigen | Hinge: upgrade | 3 |
| Atoms (7) | Electron jumping between shells and giving out light (emission) | Now: shell pulse and photon | 3 |

## 4. Proposed order of work

**Phase 0: foundations.** The process runtime and tool kit, sync with steps, the time label and live readout, and
reduced-motion handling. Also fix the arm and leg groups, and test morph targets with Draco.

**Phase 1: flagship processes.** One per tour, so every guided tour shows real motion:

| Tour | Process |
| --- | --- |
| A breath of oxygen | Breathing (lungs and diaphragm) → gas exchange (alveolus) → O₂ binding (haemoglobin) |
| One heartbeat | Cardiac cycle (heart) → sarcomere cycle → myosin power stroke |
| Making energy | ATP synthase rotary motor |
| A thought | Action potential (neuron) → synaptic transmission |
| Taking a step | Walking cycle (leg) → neuromuscular junction → sarcomere |
| Digesting a meal | Swallowing and churning (stomach) |
| Also | Blood flow in a vessel and capillary |

**Phase 2:** digestion and kidney (intestines, glomerulus, villi, gastric pit, liver lobule), the islet and insulin, the
channels and pumps (K⁺ channel, Na⁺/K⁺ pump, aquaporin), the eye and the arm.

**Phase 3:** the rest of the priority-3 items, walkthroughs for the 41 models that have none, and molecule shape changes
once the extra PDB structures are approved.

Each process ships with its steps updated so that the words and the motion match, and a reviewed source for its timings
(for example, the cardiac cycle phases and the conduction velocities).
