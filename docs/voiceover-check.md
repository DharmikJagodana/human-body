# Listening check: Arabic, Persian and Urdu with VoiceOver

About 10 minutes on a Mac. The automatic checks read the page's structure; only listening shows whether two announcements cut each other off, whether the voice switches language at the right words, and whether the reading order feels right from right to left.

Run it after any change to lessons, the quiz, the 3D view's caption or the language menu. Note anything that sounds wrong (what you did, what you heard, what you expected) in an issue with the `accessibility` label.

## Before you start (once)

1. **System Settings → Accessibility → Spoken Content → System voice → Manage Voices**: add one Arabic, one Persian and one Urdu voice (Urdu may be listed under "Urdu (Pakistan)" or "Urdu (India)"). Without them VoiceOver spells the words or reads them with an English voice.
2. Use **Safari**: VoiceOver works best with it.
3. Turn VoiceOver on and off with **Cmd + F5**. "VO" below means **Control + Option**.

| Keys | What it does |
|---|---|
| VO + → / VO + ← | next / previous item |
| VO + Cmd + H | next heading |
| VO + Space | press the button or link you're on |
| VO + U | the rotor: lists of headings, links, landmarks (← → to switch list) |
| Control | stop speaking |

## 1. The lesson page: reading order (2 min)

Open `https://human-body.dharmikjagodana.com/fa/lessons/heart/`.

- Press **VO + Cmd + H** a few times. You should hear the lesson title as heading level 1, then "خودآزمایی" (Check yourself) and the worksheet heading. Nothing should be read in English except part names.
- Move with **VO + →** through the stops. Each one should read as one item, starting "ایستگاه ۱ · قلب" (stop 1, heart) and then the step, **in that order**, with Persian numbers spoken as Persian.
- Check that the teacher's note for each stop comes right after the stop, not at the end of the list.

## 2. Following the lesson in the 3D view: announcements (3 min)

On the same page, find **آغاز درس** (Start the lesson) and press **VO + Space**.

You should hear, in this order, without one cutting the other off:
1. The model's name, "قلب" (heart): the page heading.
2. The caption: "چگونه کار می‌کند · مرحلهٔ ۱ از ۶" (how it works, step 1 of 6) and the step's text.
3. After a short pause: **"ایستگاه ۱ از ۶"** (stop 1 of 6) and the teacher's note for this stop.

Now find the lesson strip's **ایستگاه بعد** (Next stop) button (VO + U → buttons) and press it. Steps 1–3 should repeat for stop 2. **If the stop announcement is cut off by the caption, or never comes, that is a bug.**

While on a stop, open the **بخش‌ها** (Parts) tab and move through a few parts: their names are anatomy labels kept in English, so they should be read **with an English voice**, while the rest stays Persian.

Go to the last stop and press **پایان** (Finish). You should land back on the lesson page and hear that the lesson is finished and the questions start: "درس را تمام کردید. حالا ببینید چه یاد گرفته‌اید."

## 3. The questions (3 min)

You are now on the first question.

- Move to the question and the four answers. Each answer is a button with a number in Persian.
- Choose a **wrong** answer. You should hear only the verdict and the explanation, starting "نه کاملاً. پاسخ درست: …" (not quite, the right answer is …), and then focus should be on **پرسش بعد** (Next question). The "see it again" and "next" buttons should **not** be read as part of that announcement.
- Answer the rest. At the end you should hear your score, e.g. "۳ پرسش از ۵ پرسش را درست جواب دادید".

Then open `https://human-body.dharmikjagodana.com/fa/lessons/heart/quiz/` (the questions on their own page) and check that **چاپ پرسش‌ها** (Print the questions) opens the sheet and that "back to the questions" returns focus to the print button.

## 4. Arabic and Urdu (2 min)

Repeat sections 2 and 3 quickly on:

- `https://human-body.dharmikjagodana.com/ar/lessons/heart/`. Expect "المحطة ١ من ٦" for the stop, "صحيح." for a right answer, "ليس تمامًا. الإجابة هي: …" for a wrong one.
- `https://human-body.dharmikjagodana.com/ur/lessons/breathing/`. Expect "پڑاؤ ۱ از ۶" for the stop, "درست۔" for a right answer, "پوری طرح درست نہیں۔ صحیح جواب ہے: …" for a wrong one.

In each, also open the language menu in the header and check that each language's name is read in its own language.

## What a pass sounds like

- Every phrase is read by a voice of the page's language, except anatomy names, which use an English voice.
- Numbers are spoken in the page's language.
- On each new stop you hear: model name → caption → stop number and teacher's note, all complete.
- After an answer you hear the verdict and why, once, and nothing else.
