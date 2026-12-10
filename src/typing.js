// Tracks typing behaviour for the message currently being written.
//
// It listens to the text box's "input" events, which fire for both the on-screen
// keyboard and a physical keyboard, and records:
//   - typing speed: characters inserted per second while actively typing
//   - backspace rate: share of key actions that were deletions
//
// Pauses longer than PAUSE_MS are not counted toward typing time, so stopping to
// think doesn't make someone look like a slow typist.

const TypingTracker = (() => {
  const PAUSE_MS = 2000;

  let inserts = 0;      // characters typed
  let deletes = 0;      // backspace / delete actions
  let activeMs = 0;     // time spent actively typing
  let lastTime = null;

  function onInput(e) {
    const now = performance.now();
    if (lastTime !== null) {
      const gap = now - lastTime;
      if (gap < PAUSE_MS) activeMs += gap;
    }
    lastTime = now;

    if (e.inputType && e.inputType.startsWith("delete")) deletes += 1;
    else if (e.inputType && e.inputType.startsWith("insert")) inserts += (e.data || "").length || 1;
  }

  function stats() {
    const actions = inserts + deletes;
    return {
      charsPerSecond: activeMs > 0 ? inserts / (activeMs / 1000) : 0,
      backspaceRate: actions > 0 ? deletes / actions : 0,
      inserts,
      deletes,
    };
  }

  function reset() {
    inserts = 0;
    deletes = 0;
    activeMs = 0;
    lastTime = null;
  }

  function attach(input) {
    input.addEventListener("input", onInput);
  }

  return { attach, stats, reset };
})();

if (typeof module !== "undefined") module.exports = { TypingTracker };
