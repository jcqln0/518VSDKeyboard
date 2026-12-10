// Reflective questions, grouped by what was detected.
// They ask rather than correct: the decision stays with the writer.

const QUESTIONS = {
  anger: [
    "Do you want to send this?",
    "What outcome are you looking for?",
    "How might this land for them?",
    "Is this how you want to say it?",
    "Would this still feel right tomorrow?",
  ],
  claim: [
    "Do you know this for sure?",
    "What makes you certain?",
    "Is there a source for this?",
    "Could there be exceptions?",
    "How would you back this up?",
  ],
};

// Rotates through each list so the same question doesn't appear twice in a row.
const QuestionPicker = (() => {
  const next = { anger: 0, claim: 0 };
  function pick(type) {
    const list = QUESTIONS[type];
    const q = list[next[type] % list.length];
    next[type] += 1;
    return q;
  }
  return { pick };
})();

if (typeof module !== "undefined") module.exports = { QUESTIONS, QuestionPicker };
