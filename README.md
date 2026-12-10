# Reflective Keyboard

A research prototype for **CSE 518**: a value-sensitive messaging keyboard that notices when a message
sounds heated or makes an unsupported claim, and responds with a short **reflective question**
(e.g. *"What outcome are you looking for?"* or *"Do you know this for sure?"*) instead of a rewrite
suggestion. The decision about what to send always stays with the writer.

![Prototype screenshot](docs/screenshot.png)

## Running it

No installation or build step is needed.

- **Laptop:** open `index.html` in a web browser (Chrome, Safari, Firefox or Edge).
- **Phone:** host the folder (e.g. GitHub Pages) and open the page on your phone. The on-screen
  keyboard replaces the phone's own keyboard so the demo looks like a real messaging app.

Use the **Scenario** menu to switch between four conversations, and **Show scores** to see the
detectors' live scores and reasons.

### Running the detection evaluation

Requires [Node.js](https://nodejs.org/) (any recent version).

```bash
node eval/evaluate.js
```

This compares two versions of the detectors on two labeled message sets and prints accuracy,
precision, recall and F1, then writes confusion matrices, misclassified messages and per-message
tables to `eval/results.md`.

- **Development set** (`eval/samples.json`, 44 messages): used to analyze version 1's errors and design version 2.
- **Held-out set** (`eval/holdout.json`, 15 messages): written separately and never used for tuning.
- **v1** (`eval/detectors-v1.js`) is a frozen copy of the original detectors; **v2** (`src/detectors.js`) is what the prototype uses.

## How it works

```
typing ──► pause (1.5 s) or Send ──► detectors ──► reflective question banner
```

1. **Monitoring.** Every edit to the text box (on-screen or physical keyboard) fires a standard
   browser `input` event. `src/typing.js` uses these to measure typing speed (characters per
   second, ignoring pauses over 2 s) and backspace rate.
2. **Detection** (`src/detectors.js`), run after a 1.5-second pause and again when Send is pressed:
   - **Anger:** negative sentiment from VADER (0–1) **plus** 0.25 per texting cue VADER misses
     (repeated `!!`/`??`, capitalized words of 4+ letters, "you always / never / clearly",
     "again" / "every time", dismissive, exasperated or sarcastic phrases), capped at 0.8. A message
     written entirely in capitals counts as two cues. Typing speed above 6 chars/sec and backspace
     rate above 30% each add 0.05, but only when the text already scores at least 0.2, so typing
     alone can never trigger a question. Flagged at a score of 0.5 or higher.
   - **Unsupported claim:** a statement sentence (questions are skipped) that contains certainty language
     ("always", "never", "everyone", "obviously", "definitely", "proven", "100%" …) and no reasoning,
     source or hedge ("because", "according to", "study", a link, "I think", "maybe" …). First-person
     experience ("I've never been to Ireland") is excluded.
3. **Reflective question** (`src/questions.js`, shown by `src/app.js`): a small banner above the text
   box with one question and a ✕. Anger takes priority if both are detected. Questions rotate so the
   same one doesn't repeat.
   - Pressing **Send** on a flagged message shows the question with *"Tap send again to send anyway"*;
     a second tap sends it.
   - **✕** dismisses the question for that message.
   - If the message is **revised** so it's no longer flagged, the banner disappears.

A **session log** of questions shown, dismissed, revised and sent messages can be downloaded from the
score panel for evaluation.

## Code structure

```
index.html            page layout: scenario menu, phone frame, chat, keyboard, score panel
styles.css            iMessage-style appearance; full-screen layout on phones
src/
  scenarios.js        the four pre-written conversations (edit here to add more)
  keyboard.js         on-screen iOS-style keyboard (letters, numbers, symbols, shift, suggestions)
  typing.js           typing speed and backspace-rate tracking
  detectors.js        anger and unsupported-claim detection (pure functions, shared with eval)
  questions.js        reflective question lists and rotation
  app.js              connects everything: sending, pause timing, banner logic, score panel, log
vendor/
  vader.js            VADER sentiment analysis (vader-sentiment 1.1.3), bundled for the browser
  VADER-LICENSE.txt   VADER's license (Apache 2.0)
eval/
  samples.json        development set: 44 labeled messages (text, scenario, angry?, unsupported claim?)
  holdout.json        held-out set: 15 labeled messages, never used for tuning
  detectors-v1.js     frozen version 1 detectors, for comparison
  evaluate.js         v1 vs v2 accuracy / precision / recall / F1 and confusion matrices
  results.md          generated results (v1 vs v2)
  results-v1.md       original version 1 results, before error analysis
```

## Credits

- **VADER** sentiment analysis: C.J. Hutto and E. Gilbert, *VADER: A Parsimonious Rule-based Model
  for Sentiment Analysis of Social Media Text*, ICWSM 2014. JavaScript port:
  [vader-sentiment](https://github.com/vaderSentiment/vaderSentiment-js) (Apache 2.0).
