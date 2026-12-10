// On-screen (soft) keyboard modelled on the iOS layout.
//
// Every key press edits the text box and then fires a normal browser "input"
// event (with inputType "insertText" or "deleteContentBackward"), exactly like a
// real keyboard would. That means the typing-speed / backspace tracking added
// later works the same whether you tap these keys or type on a physical keyboard.

const SoftKeyboard = (() => {
  const LAYOUTS = {
    letters: [
      ["q", "w", "e", "r", "t", "y", "u", "i", "o", "p"],
      ["a", "s", "d", "f", "g", "h", "j", "k", "l"],
      ["{shift}", "z", "x", "c", "v", "b", "n", "m", "{back}"],
      ["{numbers}", "{space}", "{return}"],
    ],
    numbers: [
      ["1", "2", "3", "4", "5", "6", "7", "8", "9", "0"],
      ["-", "/", ":", ";", "(", ")", "$", "&", "@", '"'],
      ["{symbols}", ".", ",", "?", "!", "'", "{back}"],
      ["{letters}", "{space}", "{return}"],
    ],
    symbols: [
      ["[", "]", "{", "}", "#", "%", "^", "*", "+", "="],
      ["_", "\\", "|", "~", "<", ">", "€", "£", "¥", "•"],
      ["{numbers2}", ".", ",", "?", "!", "'", "{back}"],
      ["{letters}", "{space}", "{return}"],
    ],
  };

  const LABELS = {
    "{shift}": "⇧",
    "{back}": "⌫",
    "{numbers}": "123",
    "{numbers2}": "123",
    "{symbols}": "#+=",
    "{letters}": "ABC",
    "{space}": "space",
    "{return}": "return",
  };

  // Small word list for the suggestion bar (just enough to feel like a real keyboard).
  const WORDS = (
    "the to and you that it is was for on are with as this be at have from or " +
    "but not what all were when we there can an your which their if do will each " +
    "about how up out them then she many some so these would other into has more " +
    "her two like him see time could no make than first been its who now people my " +
    "made over did down only way find use may long very after know just where most " +
    "get through back much go good new write our me man too any day same right look " +
    "think also around another came come work three word must because does part even " +
    "place well such here take why things help put different away again off went old " +
    "number great tell men say small every found still between name should home big " +
    "give air line set own under read last never us left end along while might next " +
    "sound below saw something thought both few those always looked show large often " +
    "together asked house world going want school important until form food keep " +
    "children feet land side without boy once animal life enough took sometimes four " +
    "head above kind began almost live page got earth need far hand high year mother " +
    "light country father let night following picture being study second eyes soon " +
    "times story boys since white days ever paper hard near sentence better best across " +
    "during today others however sure means knew try told young miles sun ways thing " +
    "whole hear example heard several change answer room against top turned learn " +
    "point city play toward five using himself usually money seen car morning sorry " +
    "thanks okay really actually honestly literally everyone nobody everything " +
    "obviously clearly definitely probably maybe waiting coming tomorrow tonight week " +
    "late later class project slides deadline dishes article anxious social media"
  ).split(/\s+/);

  let input, keysEl, suggestionsEl;
  let layout = "letters";
  let shift = false;      // one-shot shift
  let capsLock = false;   // double-tap shift
  let lastShiftTap = 0;
  let repeatTimer = null;

  // ---------- Editing the text box ----------

  function fireInput(inputType, data) {
    input.dispatchEvent(new InputEvent("input", { inputType, data, bubbles: true }));
  }

  function insertText(text) {
    const { selectionStart: s, selectionEnd: e, value } = input;
    input.value = value.slice(0, s) + text + value.slice(e);
    input.selectionStart = input.selectionEnd = s + text.length;
    fireInput("insertText", text);
  }

  function deleteBackward() {
    const { selectionStart: s, selectionEnd: e, value } = input;
    if (s === e && s === 0) return;
    const from = s === e ? s - 1 : s;
    input.value = value.slice(0, from) + value.slice(e);
    input.selectionStart = input.selectionEnd = from;
    fireInput("deleteContentBackward", null);
  }

  // Word currently being typed (letters/apostrophes right before the cursor)
  function currentWord() {
    const before = input.value.slice(0, input.selectionStart);
    const m = before.match(/[A-Za-z']+$/);
    return m ? m[0] : "";
  }

  function replaceCurrentWord(word) {
    const cur = currentWord();
    for (let i = 0; i < cur.length; i++) deleteBackward();
    insertText(word + " ");
  }

  // ---------- Auto-capitalisation (start of message or sentence) ----------

  function shouldAutoCap() {
    const before = input.value.slice(0, input.selectionStart);
    return before.trim() === "" || /[.!?]\s+$/.test(before);
  }

  function refreshAutoCap() {
    if (layout !== "letters" || capsLock) return;
    const want = shouldAutoCap();
    if (want !== shift) {
      shift = want;
      render();
    }
  }

  // ---------- Suggestion bar ----------

  function updateSuggestions() {
    const cur = currentWord();
    suggestionsEl.innerHTML = "";
    let items;
    if (!cur) {
      items = ["I", "the", "I'm"];
    } else {
      const lower = cur.toLowerCase();
      const matches = WORDS.filter((w) => w.startsWith(lower) && w !== lower).slice(0, 2);
      const cap = (w) => (cur[0] === cur[0].toUpperCase() ? w[0].toUpperCase() + w.slice(1) : w);
      items = [`“${cur}”`, ...matches.map(cap)];
      while (items.length < 3) items.push("");
    }
    items.forEach((text, i) => {
      const d = document.createElement("div");
      d.className = "suggestion";
      d.textContent = text;
      if (text) {
        d.addEventListener("pointerdown", (e) => {
          e.preventDefault();
          if (cur && i === 0) insertText(" ");          // keep what was typed
          else replaceCurrentWord(text.replace(/[“”]/g, ""));
        });
      }
      suggestionsEl.appendChild(d);
    });
  }

  // ---------- Key handling ----------

  function press(key) {
    switch (key) {
      case "{shift}": {
        const now = Date.now();
        if (now - lastShiftTap < 300) { capsLock = true; shift = true; }
        else if (capsLock) { capsLock = false; shift = false; }
        else shift = !shift;
        lastShiftTap = now;
        render();
        return;
      }
      case "{back}": deleteBackward(); break;
      case "{numbers}":
      case "{numbers2}": layout = "numbers"; render(); return;
      case "{symbols}": layout = "symbols"; render(); return;
      case "{letters}": layout = "letters"; render(); return;
      case "{space}":
        insertText(" ");
        if (layout !== "letters") { layout = "letters"; render(); }
        break;
      case "{return}": insertText("\n"); break;
      default: {
        const ch = layout === "letters" && shift ? key.toUpperCase() : key;
        insertText(ch);
        if (shift && !capsLock) { shift = false; render(); }
      }
    }
    refreshAutoCap();
  }

  // Holding backspace keeps deleting, like a real phone
  function startRepeat(key) {
    stopRepeat();
    if (key !== "{back}") return;
    repeatTimer = setTimeout(function tick() {
      press("{back}");
      repeatTimer = setTimeout(tick, 70);
    }, 450);
  }
  function stopRepeat() {
    clearTimeout(repeatTimer);
    repeatTimer = null;
  }

  // ---------- Rendering ----------

  function render() {
    keysEl.innerHTML = "";
    LAYOUTS[layout].forEach((row, r) => {
      const rowEl = document.createElement("div");
      rowEl.className = "key-row" + (layout === "letters" && r === 1 ? " inset" : "");
      row.forEach((key) => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "key";
        b.dataset.key = key;
        if (LABELS[key]) {
          b.textContent = LABELS[key];
          if (key === "{space}") b.classList.add("space");  // space bar is white, like iOS
          else b.classList.add("fn");                        // other function keys are grey
          if (key === "{return}") b.classList.add("return");
          if (["{numbers}", "{numbers2}", "{symbols}", "{letters}"].includes(key)) b.classList.add("mode");
          if (key === "{shift}" && shift) {
            b.classList.add("on");
            b.textContent = capsLock ? "⇪" : "⇧";
          }
        } else {
          b.textContent = layout === "letters" && shift ? key.toUpperCase() : key;
        }
        // pointerdown + preventDefault keeps the cursor in the text box
        b.addEventListener("pointerdown", (e) => {
          e.preventDefault();
          b.classList.add("pressed");
          press(key);
          startRepeat(key);
        });
        const release = () => { b.classList.remove("pressed"); stopRepeat(); };
        b.addEventListener("pointerup", release);
        b.addEventListener("pointerleave", release);
        rowEl.appendChild(b);
      });
      keysEl.appendChild(rowEl);
    });
  }

  function init(opts) {
    input = opts.input;
    keysEl = opts.keysEl;
    suggestionsEl = opts.suggestionsEl;

    // Keep suggestions and auto-caps in sync with any edit (soft keys, physical keys, clearing on send)
    input.addEventListener("input", () => { updateSuggestions(); refreshAutoCap(); });
    input.addEventListener("click", () => { updateSuggestions(); refreshAutoCap(); });

    render();
    reset();
  }

  // Called after sending or switching scenario
  function reset() {
    layout = "letters";
    capsLock = false;
    shift = shouldAutoCap();
    render();
    updateSuggestions();
  }

  return { init, reset };
})();

if (typeof module !== "undefined") module.exports = { SoftKeyboard };
