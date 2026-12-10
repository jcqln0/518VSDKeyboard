// Detectors for the two patterns the keyboard reflects on.
//
// Both are pure functions (text in, result out) so the same code runs in the
// browser and in the evaluation script (eval/evaluate.js).
//
//   detectAnger(text, typing)  -> { flagged, score, sentiment, cues, typingNudge }
//   detectClaim(text)          -> { flagged, certainty, support }

// VADER: global `vader` in the browser (vendor/vader.js), require() in Node.
const VADER = typeof vader !== "undefined" ? vader : require("../vendor/vader.js");

// ===================================================================
// Anger / heated tone
// ===================================================================
//
// score = negative sentiment from VADER (0..1)
//       + texting cues VADER misses (capped at CUE_CAP)
//       + a small typing nudge (only if the text already shows some heat)
// Flagged when score >= ANGER_THRESHOLD.
//
// Why the cues: VADER is a general-purpose sentiment tool and misses sarcasm.
// "Wow, thanks for flaking AGAIN..." scores as *positive* because of "thanks".

// Version 2 (after error analysis of v1, see eval/results-v1.md):
//  - cues weigh 0.25 instead of 0.15, so one strong cue plus mild negativity,
//    or two cues, can reach the threshold (v1 needed four cues without VADER's help)
//  - a message written entirely in capitals counts as two cues
//  - capitalised words of three letters or fewer (CDC, WHY) don't count as
//    shouting on their own; they still count inside an all-caps message
//  - a few more frustration phrases ("I'm done", "ever going to", "like always", "as usual")
//  - claims: certainty words are only counted in sentences that aren't questions

const ANGER_THRESHOLD = 0.5;
const CUE_WEIGHT = 0.25;
const CUE_CAP = 0.8;
const TYPING_NUDGE = 0.05; // per typing signal, max 2 signals -> 0.1 (can never trigger alone)

// Common all-caps words that aren't shouting
const CAPS_ALLOWLIST = new Set(["I", "OK", "OMG", "LOL", "TBH", "IDK", "BRB", "ASAP", "FYI", "USA", "TV", "PM", "AM", "CSE", "GPA"]);

const ANGER_CUES = [
  { name: "repeated punctuation (!!, ??, ?!)", re: /[!?]{2,}/ },
  { name: "accusatory 'you always / never / clearly'", re: /\byou\s+(always|never|clearly|obviously|literally|just)\b/i },
  { name: "'every time' / 'again'", re: /\b(every\s+(single\s+)?time|again)\b/i },
  { name: "dismissive ('whatever', 'don't care')", re: /\b(whatever|don'?t care|do what(ever)? you want)\b/i },
  { name: "frustration ('seriously', 'ridiculous', 'sick of'...)", re: /\b(seriously|ridiculous|unbelievable|can'?t believe|sick of|tired of|fed up|so done|i'?m done|annoying|pathetic|useless)\b/i },
  { name: "exasperation ('ever going to', 'like always', 'as usual')", re: /\b(ever going to|ever gonna|like always|as usual)\b/i },
  { name: "sarcastic thanks", re: /\bthanks?\s+(a lot|for nothing|for (flaking|ditching|ghosting|bailing|ignoring))\b/i },
  { name: "'waste of (my) time'", re: /\bwaste of (my |our )?time\b/i },
  { name: "flaking / ditching", re: /\b(flak(e|ed|ing)|ditch(ed|ing)?|bail(ed|ing)?)\b/i },
  { name: "hostile words ('hate', 'shut up'...)", re: /\b(hate|shut up|screw (you|this)|stupid|idiot)\b/i },
];

function capsWords(text) {
  return (text.match(/\b[A-Z]{2,}\b/g) || []).filter((w) => !CAPS_ALLOWLIST.has(w));
}

// Whole message in capitals: at least 3 words and 80%+ of its words are all caps
function isAllCapsMessage(text) {
  const words = text.match(/\b[A-Za-z]{2,}\b/g) || [];
  const caps = words.filter((w) => w === w.toUpperCase());
  return words.length >= 3 && caps.length / words.length >= 0.8;
}

// Friendly texting phrases VADER mis-scores as negative ("no worries" reads as "worries").
// They're swapped for a neutral word before scoring.
const FRIENDLY_PHRASES = /\b(no worries|no problem|no prob|not a problem|no stress|don'?t worry( about it)?)\b/gi;

function detectAnger(text, typing) {
  const forVader = text.replace(FRIENDLY_PHRASES, "okay");
  const sentiment = VADER.SentimentIntensityAnalyzer.polarity_scores(forVader).compound; // -1..1
  const negative = Math.max(0, -sentiment);

  const cues = ANGER_CUES.filter((c) => c.re.test(text)).map((c) => c.name);
  let cueCount = cues.length;

  if (isAllCapsMessage(text)) {
    cues.push("whole message in ALL CAPS (counts double)");
    cueCount += 2;
  } else {
    const caps = capsWords(text).filter((w) => w.length >= 4); // ignore short acronyms like CDC
    if (caps.length > 0) {
      cues.push(`ALL CAPS (${caps.join(", ")})`);
      cueCount += 1;
    }
  }

  const cueScore = Math.min(CUE_CAP, cueCount * CUE_WEIGHT);
  let score = negative + cueScore;

  // Typing signals only nudge an already-heated message; they never trigger a question alone.
  let typingNudge = 0;
  if (typing && score >= 0.2) {
    if (typing.inserts >= 10 && typing.charsPerSecond > 6) typingNudge += TYPING_NUDGE;
    if (typing.deletes >= 5 && typing.backspaceRate > 0.3) typingNudge += TYPING_NUDGE;
  }
  score = Math.min(1, score + typingNudge);

  return {
    flagged: score >= ANGER_THRESHOLD,
    score: round(score),
    sentiment: round(sentiment),
    cues,
    typingNudge,
  };
}

// ===================================================================
// Unsupported claims
// ===================================================================
//
// Flagged when a statement uses certainty language and gives no reasoning,
// source, or hedge. Questions are not treated as claims.

const CERTAINTY = [
  "always", "never", "everyone", "everybody", "nobody", "no one", "every single",
  "obviously", "clearly", "definitely", "certainly", "undeniably", "for sure",
  "without a doubt", "literally", "proven", "a fact", "the truth is", "guaranteed",
  "everyone knows", "it's true", "the only", "100%",
];

const SUPPORT = [
  // reasons and sources
  "because", "since", "according to", "study", "studies", "research", "source",
  "data", "survey", "evidence", "the article", "i read", "i saw", "statistics",
  "http", "www.", ".com", ".org",
  // hedges (the writer isn't claiming certainty)
  "i think", "i feel", "i believe", "maybe", "probably", "might", "seems",
  "in my opinion", "imo", "idk", "not sure", "kind of", "kinda", "i guess",
];

function findTerms(lowerText, terms) {
  return terms.filter((t) => {
    // Word boundaries for plain words; plain substring for things like "100%" or ".com"
    if (/^[a-z' ]+$/.test(t)) return new RegExp(`\\b${t.replace(/ /g, "\\s+")}\\b`).test(lowerText);
    return lowerText.includes(t);
  });
}

function detectClaim(text) {
  const lower = text
    .toLowerCase()
    .replace(/[’]/g, "'")
    // Personal experience ("I've never been to Ireland") isn't a claim about the world
    .replace(/\b(i|i've|i have|i'd|i had)\s+(always|never)\b/g, "$1");
  // v2: split into sentences and only look for certainty words in statements,
  // so "Is it always bad though? Some people..." isn't treated as a claim.
  const sentences = lower.match(/[^.!?]+[.!?]*/g) || [lower];
  const statements = sentences.filter((s) => !/\?\s*$/.test(s.trim())).join(" ");
  const certainty = findTerms(statements, CERTAINTY);
  const support = findTerms(lower, SUPPORT);
  return {
    flagged: certainty.length > 0 && support.length === 0,
    certainty,
    support,
  };
}

function round(x) {
  return Math.round(x * 100) / 100;
}

const Detectors = { detectAnger, detectClaim, ANGER_THRESHOLD };
if (typeof module !== "undefined") module.exports = Detectors;
