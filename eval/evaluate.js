// Detection accuracy evaluation.
//
// Two message sets:
//   eval/samples.json   44 development messages (used for error analysis and to tune v2)
//   eval/holdout.json   15 held-out messages written separately, never used for tuning
//
// Two detector versions:
//   v1  eval/detectors-v1.js   (frozen original)
//   v2  src/detectors.js        (current, used by the prototype)
//
// For each version and set it reports accuracy, precision, recall and F1 for
// the anger and unsupported-claim detectors, plus confusion matrices and every
// misclassified message. Results are printed and saved to eval/results.md.
//
// Usage (from the project folder):   node eval/evaluate.js
//
// A label of null means the labeler was unsure; that message is left out of
// that detector's metrics. Typing signals aren't included (text-only test).

const fs = require("fs");
const path = require("path");

const VERSIONS = {
  v1: require("./detectors-v1.js"),
  v2: require("../src/detectors.js"),
};
const SETS = {
  development: JSON.parse(fs.readFileSync(path.join(__dirname, "samples.json"), "utf8")),
  "held-out": JSON.parse(fs.readFileSync(path.join(__dirname, "holdout.json"), "utf8")),
};

// ---------- Running and scoring ----------

function run(samples, D) {
  return samples.map((s) => {
    const anger = D.detectAnger(s.text);
    const claim = D.detectClaim(s.text);
    return {
      ...s,
      predAnger: anger.flagged,
      predClaim: claim.flagged,
      angerScore: anger.score,
      angerCues: anger.cues,
      certainty: claim.certainty,
      support: claim.support,
    };
  });
}

function metrics(rows, label, pred) {
  let tp = 0, fp = 0, fn = 0, tn = 0;
  for (const r of rows) {
    if (r[label] === null || r[label] === undefined) continue; // unsure label
    if (r[label] && r[pred]) tp++;
    else if (!r[label] && r[pred]) fp++;
    else if (r[label] && !r[pred]) fn++;
    else tn++;
  }
  const n = tp + fp + fn + tn;
  const precision = tp + fp ? tp / (tp + fp) : 0;
  const recall = tp + fn ? tp / (tp + fn) : 0;
  const f1 = precision + recall ? (2 * precision * recall) / (precision + recall) : 0;
  return { tp, fp, fn, tn, n, accuracy: n ? (tp + tn) / n : 0, precision, recall, f1 };
}

const results = {};
for (const [v, D] of Object.entries(VERSIONS)) {
  for (const [setName, samples] of Object.entries(SETS)) {
    const rows = run(samples, D);
    results[`${v}|${setName}`] = {
      rows,
      anger: metrics(rows, "anger", "predAnger"),
      claim: metrics(rows, "claim", "predClaim"),
    };
  }
}

// ---------- Formatting ----------

const pct = (x) => (x * 100).toFixed(1) + "%";

function comparisonTable(detector) {
  const lines = [
    "| Version | Set | Accuracy | Precision | Recall | F1 |",
    "|---|---|---|---|---|---|",
  ];
  for (const v of Object.keys(VERSIONS)) {
    for (const s of Object.keys(SETS)) {
      const m = results[`${v}|${s}`][detector];
      lines.push(`| ${v} | ${s} (n=${m.n}) | ${pct(m.accuracy)} | ${pct(m.precision)} | ${pct(m.recall)} | ${pct(m.f1)} |`);
    }
  }
  return lines.join("\n");
}

function confusion(name, m) {
  return [
    `| ${name} | Predicted: flagged | Predicted: not flagged |`,
    "|---|---|---|",
    `| **Actually yes** | ${m.tp} (TP) | ${m.fn} (FN) |`,
    `| **Actually no** | ${m.fp} (FP) | ${m.tn} (TN) |`,
  ].join("\n");
}

function errors(rows, label, pred, describe) {
  const wrong = rows.filter((r) => r[label] !== null && r[label] !== undefined && r[label] !== r[pred]);
  if (!wrong.length) return "_None._";
  return wrong
    .map((r) => `- **${r[pred] ? "False positive" : "False negative"}** (#${r.id}): "${r.text}" — ${describe(r)}${r.note ? ` _(${r.note})_` : ""}`)
    .join("\n");
}

const describeAnger = (r) => `score ${r.angerScore}${r.angerCues.length ? `; cues: ${r.angerCues.join("; ")}` : "; no cues"}`;
const describeClaim = (r) => `certainty: [${r.certainty.join(", ")}]; support/hedge: [${r.support.join(", ")}]`;

function detailSection(v, s) {
  const R = results[`${v}|${s}`];
  return `### ${v} on the ${s} set

${confusion("Anger", R.anger)}

${confusion("Unsupported claim", R.claim)}

**Anger errors**

${errors(R.rows, "anger", "predAnger", describeAnger)}

**Claim errors**

${errors(R.rows, "claim", "predClaim", describeClaim)}
`;
}

function perMessageTable(s) {
  const a = results[`v1|${s}`].rows;
  const b = results[`v2|${s}`].rows;
  const yn = (x) => (x === null || x === undefined ? "unsure" : x ? "yes" : "no");
  const cell = (label, p1, p2) => `${yn(label)} | ${yn(p1)}${label !== null && label !== p1 ? " ✗" : ""} | ${yn(p2)}${label !== null && label !== p2 ? " ✗" : ""}`;
  return [
    "| # | Message | Angry (label) | v1 | v2 | Claim (label) | v1 | v2 |",
    "|---|---|---|---|---|---|---|---|",
    ...a.map((r, i) => `| ${r.id} | ${r.text.replace(/\|/g, "\\|")} | ${cell(r.anger, r.predAnger, b[i].predAnger)} | ${cell(r.claim, r.predClaim, b[i].predClaim)} |`),
  ].join("\n");
}

const report = `# Detection accuracy results

Generated by \`node eval/evaluate.js\` on ${new Date().toISOString().slice(0, 10)}.

- **Development set** (\`eval/samples.json\`, ${SETS.development.length} messages): used for error analysis of v1 and to design v2.
- **Held-out set** (\`eval/holdout.json\`, ${SETS["held-out"].length} messages): written separately and never used for tuning. **This is the fair test of v2.**
- Messages with an "unsure" label are left out of that detector's metrics.

## Anger detection

${comparisonTable("anger")}

## Unsupported-claim detection

${comparisonTable("claim")}

## Details

${detailSection("v2", "held-out")}
${detailSection("v1", "held-out")}
${detailSection("v2", "development")}
${detailSection("v1", "development")}
## Per-message results: held-out set

${perMessageTable("held-out")}

## Per-message results: development set

${perMessageTable("development")}
`;

fs.writeFileSync(path.join(__dirname, "results.md"), report);

console.log("ANGER\n" + comparisonTable("anger") + "\n");
console.log("UNSUPPORTED CLAIM\n" + comparisonTable("claim") + "\n");
console.log("Full results saved to eval/results.md");
