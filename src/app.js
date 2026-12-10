// Chat UI + reflective prompting.
//
// Flow:  typing  ->  pause (1.5 s) or Send  ->  detectors  ->  question banner
//
// - After a pause, if the message looks heated or makes an unsupported claim,
//   a question appears above the text box. Typing keeps going normally.
// - Pressing Send on a flagged message shows the question with a hint, and a
//   second tap sends it anyway (error prevention, but the user stays in control).
// - The ✕ dismisses the question for that message; Send then works right away.
// - If the user revises the message so it's no longer flagged, the banner goes away.

const PAUSE_BEFORE_CHECK_MS = 1500;

const els = {
  select: document.getElementById("scenario-select"),
  thread: document.getElementById("thread"),
  avatar: document.getElementById("contact-avatar"),
  name: document.getElementById("contact-name"),
  input: document.getElementById("message-input"),
  send: document.getElementById("send-btn"),
  banner: document.getElementById("reflect-banner"),
  bannerText: document.getElementById("reflect-text"),
  bannerClose: document.getElementById("reflect-close"),
  debugToggle: document.getElementById("debug-toggle"),
  debugPanel: document.getElementById("debug-panel"),
  debugContent: document.getElementById("debug-content"),
  downloadLog: document.getElementById("download-log"),
};

// State for the message currently being written
const state = {
  scenario: null,
  flag: null,             // "anger" | "claim" | null  (what the banner is about)
  question: null,         // question currently shown
  promptedThisMessage: false,
  dismissed: new Set(),   // flag types the user closed with ✕ for this message
  confirmPending: false,  // flagged Send was pressed once; next tap sends
  lastResult: null,
};

let checkTimer = null;

// Session log for the evaluation (download from the debug panel)
const sessionLog = [];
function log(event, extra = {}) {
  sessionLog.push({
    time: new Date().toISOString(),
    scenario: state.scenario,
    event,
    text: els.input.value,
    ...extra,
  });
}

// ===================================================================
// Rendering the conversation
// ===================================================================

function initials(name) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join("");
}

function addTimestamp(text) {
  const t = document.createElement("div");
  t.className = "timestamp";
  t.textContent = text;
  els.thread.appendChild(t);
}

function addMessage(msg, isGroup) {
  const row = document.createElement("div");
  row.className = "msg-row " + (msg.from === "me" ? "me" : "them");

  if (isGroup && msg.from !== "me" && msg.sender) {
    const s = document.createElement("div");
    s.className = "sender";
    s.textContent = msg.sender;
    row.appendChild(s);
  }

  const bubble = document.createElement("div");
  bubble.className = "bubble";
  bubble.textContent = msg.text;
  row.appendChild(bubble);

  els.thread.appendChild(row);
  els.thread.scrollTop = els.thread.scrollHeight;
}

function loadScenario(id) {
  const scenario = SCENARIOS.find((s) => s.id === id) || SCENARIOS[0];
  state.scenario = scenario.id;
  els.thread.innerHTML = "";
  els.name.textContent = scenario.contact;
  els.avatar.textContent = initials(scenario.contact);
  scenario.messages.forEach((m) => (m.time ? addTimestamp(m.time) : addMessage(m, scenario.group)));
  clearComposer();
}

// ===================================================================
// Question banner
// ===================================================================

function showBanner(question, hint) {
  els.bannerText.textContent = question;
  if (hint) {
    const h = document.createElement("span");
    h.className = "reflect-hint";
    h.textContent = hint;
    els.bannerText.appendChild(h);
  }
  els.banner.hidden = false;
}

function hideBanner() {
  els.banner.hidden = true;
}

els.bannerClose.addEventListener("click", () => {
  if (state.flag) {
    state.dismissed.add(state.flag);
    log("dismissed", { flag: state.flag, question: state.question });
  }
  state.confirmPending = false;
  hideBanner();
  els.input.focus();
});

// ===================================================================
// Detection
// ===================================================================

function analyze() {
  const text = els.input.value.trim();
  if (!text) return null;
  const typing = TypingTracker.stats();
  const anger = Detectors.detectAnger(text, typing);
  const claim = Detectors.detectClaim(text);
  // Anger takes priority: a heated message is the more urgent thing to reflect on.
  const flag = anger.flagged ? "anger" : claim.flagged ? "claim" : null;
  return { anger, claim, typing, flag };
}

// Runs after a typing pause, and right before sending.
function check() {
  const result = analyze();
  state.lastResult = result;
  renderDebug(result);

  const flag = result ? result.flag : null;

  // Message no longer flagged (e.g. the user revised it): clear the banner.
  if (!flag) {
    if (state.flag && !els.banner.hidden) log("revised", { from: state.flag });
    state.flag = null;
    state.confirmPending = false;
    hideBanner();
    return result;
  }

  // Same issue as before: keep the same question on screen (don't rotate on every pause).
  if (flag === state.flag) return result;

  state.flag = flag;
  state.confirmPending = false;
  if (state.dismissed.has(flag)) {
    hideBanner();
    return result;
  }
  state.question = QuestionPicker.pick(flag);
  state.promptedThisMessage = true;
  showBanner(state.question);
  log("prompt_shown", summary(result));
  return result;
}

function summary(result) {
  return {
    flag: result.flag,
    question: state.question,
    angerScore: result.anger.score,
    sentiment: result.anger.sentiment,
    angerCues: result.anger.cues,
    certaintyWords: result.claim.certainty,
    supportWords: result.claim.support,
    charsPerSecond: Math.round(result.typing.charsPerSecond * 10) / 10,
    backspaceRate: Math.round(result.typing.backspaceRate * 100) / 100,
  };
}

// ===================================================================
// Composer
// ===================================================================

function autoResize() {
  els.input.style.height = "auto";
  els.input.style.height = els.input.scrollHeight + "px";
}

function updateSendState() {
  els.send.disabled = els.input.value.trim() === "";
}

function clearComposer() {
  els.input.value = "";
  autoResize();
  updateSendState();
  hideBanner();
  clearTimeout(checkTimer);
  state.flag = null;
  state.question = null;
  state.promptedThisMessage = false;
  state.dismissed = new Set();
  state.confirmPending = false;
  state.lastResult = null;
  TypingTracker.reset();
  SoftKeyboard.reset();
  renderDebug(null);
}

function attemptSend() {
  const text = els.input.value.trim();
  if (!text) return;
  clearTimeout(checkTimer);

  const result = check();
  const flag = result && result.flag;

  // Flagged and not yet dismissed: first tap shows the question, second tap sends.
  if (flag && !state.dismissed.has(flag) && !state.confirmPending) {
    state.confirmPending = true;
    showBanner(state.question, "Tap send again to send anyway");
    log("send_paused", summary(result));
    return;
  }

  log(state.promptedThisMessage ? "sent_after_prompt" : "sent", result ? summary(result) : {});
  addMessage({ from: "me", text });
  clearComposer();
  els.input.focus();
}

els.input.addEventListener("input", () => {
  autoResize();
  updateSendState();

  // Editing after a paused send means they're reconsidering; drop the "send anyway" state.
  if (state.confirmPending) {
    state.confirmPending = false;
    if (state.flag && !els.banner.hidden) showBanner(state.question);
  }

  // Live scores for the debug panel; the banner itself waits for a pause.
  renderDebug(analyze());
  clearTimeout(checkTimer);
  checkTimer = setTimeout(check, PAUSE_BEFORE_CHECK_MS);
});

// Enter sends, Shift+Enter makes a new line (physical keyboard)
els.input.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    attemptSend();
  }
});

els.send.addEventListener("click", attemptSend);

// ===================================================================
// Debug panel
// ===================================================================

function meter(value, threshold) {
  const pct = Math.max(0, Math.min(1, value)) * 100;
  return `<div class="meter"><span style="width:${pct}%"></span><i style="left:${threshold * 100}%"></i></div>`;
}

function esc(s) {
  return String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
}

function list(items) {
  return items.length ? `<ul>${items.map((i) => `<li>${esc(i)}</li>`).join("")}</ul>` : " none";
}

function renderDebug(result) {
  if (els.debugPanel.hidden) return;
  if (!result) {
    els.debugContent.innerHTML = "<p>Start typing to see scores.</p>";
    return;
  }
  const { anger, claim, typing } = result;
  const flagLabel = (on) => `<span class="flag ${on ? "on" : "off"}">${on ? "FLAGGED" : "not flagged"}</span>`;
  els.debugContent.innerHTML = `
    <h3>Anger</h3>
    ${flagLabel(anger.flagged)} &middot; score ${anger.score} (threshold ${Detectors.ANGER_THRESHOLD})
    ${meter(anger.score, Detectors.ANGER_THRESHOLD)}
    VADER compound: ${anger.sentiment}<br>
    Cues:${list(anger.cues)}
    Typing nudge: +${anger.typingNudge}

    <h3>Unsupported claim</h3>
    ${flagLabel(claim.flagged)}<br>
    Certainty words:${list(claim.certainty)}
    Support / hedge words:${list(claim.support)}

    <h3>Typing</h3>
    Speed: ${typing.charsPerSecond.toFixed(1)} chars/sec<br>
    Backspace rate: ${Math.round(typing.backspaceRate * 100)}%
  `;
}

els.debugToggle.addEventListener("click", () => {
  els.debugPanel.hidden = !els.debugPanel.hidden;
  els.debugToggle.textContent = els.debugPanel.hidden ? "Show scores" : "Hide scores";
  renderDebug(analyze());
});

els.downloadLog.addEventListener("click", () => {
  const blob = new Blob([JSON.stringify(sessionLog, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `session-log-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
});

// ===================================================================
// Start-up
// ===================================================================

SoftKeyboard.init({
  input: els.input,
  keysEl: document.getElementById("keys"),
  suggestionsEl: document.getElementById("suggestions"),
});
TypingTracker.attach(els.input);

SCENARIOS.forEach((s) => {
  const opt = document.createElement("option");
  opt.value = s.id;
  opt.textContent = s.title;
  els.select.appendChild(opt);
});
els.select.addEventListener("change", () => loadScenario(els.select.value));

loadScenario(SCENARIOS[0].id);
