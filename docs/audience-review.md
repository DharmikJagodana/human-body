# Who uses the explorer, what they expect, and what it shows them

*Review of December 2026: the live code at 1ecfe1b plus the fixes listed at the end, checked in the browser on desktop
(1024 px), phone (375 px and 320 px), in English, Hindi and Gujarati.*

The site today: 69 models from the whole body down to an atom, 29 of them animated with their real process, 38
step-by-step walkthroughs, 10 guided tours, a Parts tab with every part shown on its own, key labels on all organs,
three languages, light and dark themes, full keyboard use.

Each section says what that person comes for, what already works for them, and what is missing, most useful first.
✅ = done in this round.

---

## Patient (or a family member after a diagnosis)

**Comes for:** "What is this organ, where is it, and what is wrong with mine?" Plain words, no jargon, reassurance,
and a clear line between learning and medical advice.

**Works today**
- Plain-language summaries; everyday names beside the medical ones on labels ("Kneecap (patella)").
- The footer and the Numbers tab say clearly that this is for learning, not medical advice.
- Hindi and Gujarati, including the organ labels.
- ✅ A doctor can now send a link that opens on one part: `/explore/heart/?part=Anterior_leaflet_of_mitral_valve`.

**Missing**
1. **"When it goes wrong"**: for each organ, 3–4 common conditions in plain words (heart attack = a blocked coronary
   artery; cataract = a cloudy lens; kidney stone = a blocked ureter), each tied to the part in the model. This is
   the biggest gap for patients. It needs careful writing and a clinical review, and the same care in Hindi and Gujarati.
2. ✅ **A short glossary**: 67 terms (atrium, ventricle, alveolus, axon, ATP…) in all three languages. In the panel's
   text, the steps and the captions, the first use of each term is underlined; it opens a card with its meaning and a
   link to its own model. The full list is the /glossary/ page, prerendered as a schema.org DefinedTermSet.
3. ✅ **Text size**: the panel text is 14–15 px. The **Aa** button in the header (or the **A** key) now switches between
   normal, larger (115%) and largest (130%), remembered between visits. The header and the buttons on the 3D view keep
   their size so they always fit; it works down to 320 px in all three languages.

## Student (school or first-year medicine)

**Comes for:** understanding a process well enough to explain it in an exam, and remembering the names of parts.

**Works today**
- The zoom from organ to molecule is the core of the site: you see why a heartbeat needs calcium, and why breathing
  needs haemoglobin.
- Animated processes with a live chart (ECG and volume, pupil size, eardrum movement) and phase-by-phase captions.
- Parts tab: every part on its own, stepping through them with ‹ ›, grouped by kind.

**Missing**
1. ✅ **Self-test**: "Find the mitral valve" or "Name this part" on top of the Parts tab, using the parts that are already
   there. It is cheap to build and it is what students come back for.
2. **A labelled picture to save or print**: the current view with its labels, as an image.
3. **Normal vs disease** side by side (a later phase, with item 1 under Patient).

## Teacher

**Comes for:** something to show a class from the front of the room, and something to send students home with.

**Works today**
- Guided tours are ready-made lessons: "How we hear", "How we see", "One heartbeat" and others.
- Every model, tour and language has its own address and share card, with no sign-in.
- ✅ Links to a single part (above), so a worksheet can say "open this link and step through the valves".

**Missing**
1. ✅ **A presentation mode**: full screen, larger captions, the side panel hidden, and arrow keys to step. Most of the
   pieces exist: the keyboard shortcuts and the caption ‹ ›.
2. **Learning objectives per tour** ("By the end you can explain…"), and a printable sheet per tour with its stops and
   questions.
3. ✅ **Links to a step in a tour** (`/tour/hearing/?stop=3`), like the part links.

## Doctor

**Comes for:** to check that it is right before recommending it, and to explain things to patients.

**Works today**
- Real anatomy (BodyParts3D) for organs; cells and molecules built from measurements and PDB structures, credited in
  the Numbers tab.
- Processes reviewed earlier for timing and sequence (cardiac cycle, pupil reflex, cochlear tonotopy).
- Parts named with their full anatomical names, grouped by kind; left and right parts kept together.
- The lungs label patient's right on the viewer's left, as on an anterior view.

**Missing**
1. ✅ **An orientation marker** (anterior/posterior, patient's left/right, superior/inferior). Once a model is turned,
   there is nothing to show which way it faces. Clinicians look for this first.
2. **Sources per number**: facts such as "~5 L/min at rest" have no citation. One reference per fact, shown in the
   Numbers tab, would make the site citable.
3. **Simplifications called out**: a small "simplified" note where a model departs from reality on purpose (the
   ear's cochlea shown with fewer turns, the shortened muscle cells). Some models already note this in their size line.

## UI and UX

**Works today**
- A consistent layout: model on the left, a magnification rail, a panel with tabs; a bottom sheet on phones.
- Labels that drop out when they would overlap and come back as you zoom in.
- Choosing a part pauses a running walkthrough or tour, and "Show all" carries on from the same place.

**Fixed in this round** ✅
- On phones, the live readout started open and covered the top half of the model (on the heart, all of its labels).
  It now starts folded on phones until the reader opens it. Only a choice the reader makes is remembered.
- On phones, the language menu was cut off ("Englis") and then squeezed the theme button. The header now fits at
  320 px in all three languages.

**Missing**
1. ✅ **First-visit hint**: "Drag to turn · Pick a part · ▶ to play the steps", shown once. New visitors don't
   know that the model can be clicked.
2. ✅ **The Parts tab is easy to miss** on organs with walkthroughs, because "How it works" opens first. A
   "Parts (51)" count on the tab would help.

## Accessibility (WCAG 2.1 AA)

**Passes**
- Contrast: all 46 colour pairs meet AA in both themes (checked in CI).
- One `<h1>` per page, landmarks, a skip link, `lang` per page, alt text on all 137 home images (decorative ones empty).
- Every button and link has a name. Tabs use `role=tab` with roving focus, and focus is clearly visible (2 px ring).
- The 3D view has a text description and arrow-key turning. The caption is a polite live region, so steps and parts
  are read out.
- Everything you can click on the model can also be reached from the keyboard, through the Parts tab.
- Pause button and speed control (WCAG 2.2.2), and reduced motion respected (CSS, and the animation runs at half speed).

**To improve**
1. ✅ Touch targets: the theme and control buttons are 38 px; 44 px is the AAA and platform guideline.
2. ✅ The organ labels on the model are not in the accessibility tree. The Parts tab gives the same names, but the labels
   could be listed for screen readers too.

## Frontend

**Works today**
- Each page is prerendered for search engines and for sharing, and the 3D app loads over it.
- Code for each view and animation is loaded only when needed. After a deploy, a stale page reloads itself.
- Models are Draco-compressed (31 MB for all 69; one model at a time, the largest 2.4 MB).

**To improve**
1. ✅ The main bundle was 830 KB (222 KB gzipped), most of it three.js, and the home page loaded it with no 3D view.
   Now the 3D view (src/stage.js) loads only on explore and tour pages: the main bundle is 69 KB (25 KB gzipped),
   and the home page fetches three.js in idle time (not with Save-Data on) so opening a model stays quick.
2. Each language file (~72 KB gzipped) loads whole; it could be split by page.

---

## Suggested order

1. Orientation marker (doctor; small).
2. First-visit hint and a part count on the Parts tab (everyone; small).
3. Self-test on the Parts tab (students and teachers; medium).
4. Presentation mode and `?stop=` links for tours (teachers; medium).
5. "When it goes wrong" for the 16 organs, with clinical review (patients; large, content).
6. Sources per number (doctors; medium, content).
7. ✅ Load three.js only where it is used (frontend; small).

## Organ steps, looked at as a viewer (December 2026)

Every step of the 16 organ walkthroughs was checked against the parts it lights up, in the browser.

- ✅ Wrong parts fixed: the spleen's two pulp steps lit nothing; the eye's retina step lit nothing; the leg's nerve step lit
  nothing (the model has no leg nerves) and became a step on the veins; the arm's "nerves and vessels" lit only arteries
  and became "Blood vessels". Arteries that shared a word (bronchial, pancreatic, suprarenal, ulnar, choroidal,
  oesophageal branches of the aorta) and the stria medullaris (for "medulla") no longer light up on the wrong step.
- ✅ The organ is shown in the body: a see-through glass outline of the skin and skeleton sits around every organ
  (the "body around it" button turns it off). Each organ opens on that wider view, then the camera moves in.
- ✅ Clearer steps: the parts glow in their own colour (pale ones deepened), glassy ones become half solid, the rest
  and the body fade, and the camera moves onto small parts and back to the whole organ when the steps end.
- ✅ Flow lines with moving dashes show the way things go: blood through the heart and in and out of the kidneys,
  air into each lung, food down the oesophagus and through the stomach, stool along the colon, urine down the ureters.
  The animations keep running during the steps.
