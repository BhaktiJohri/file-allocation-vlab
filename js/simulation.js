/*
 * simulation.js - user interface for the simulation page.
 * All allocation logic lives in engine.js. This file keeps a list of operations,
 * runs each one on all three disks and shows one step of one operation at a time.
 */
(function () {
  "use strict";
  const E = window.Engine, SCENARIOS = window.SCENARIOS;
  const $ = (id) => document.getElementById(id);
  const TITLE = { contiguous: "Contiguous", linked: "Linked", indexed: "Indexed" };
  const COLOURS = ["#cfe5f7", "#fbd9b9", "#cdebcf", "#e6d5f3", "#f9cdd3", "#c9ece9", "#efe4ae", "#dadfe4"];
  const BLOCK_SIZES = [16, 32, 64, 128, 256, 512, 1024, 2048, 4096];

  let cfg = Object.assign({}, E.DEFAULTS);
  let history = [];        // [{ op, results: { contiguous, linked, indexed } }]
  let current = -1;        // operation being shown
  let stepAt = 0;          // step inside that operation
  let view = "contiguous"; // a method name, or "all"
  let selected = null;     // file whose links are drawn
  let picked = null;       // { method, block } last clicked
  let timer = null;
  let task = null;         // ready-made task last opened, while its work is unchanged
  let trace = null;        // read being traced by hand: { op, path, at, miss, last }
  let ghostOn = false;     // show where the file in the Create form would go
  let aimOn = false;       // show which block holds the chosen byte
  let pending = null;      // operation waiting for the user's prediction
  let tally = { right: 0, asked: 0 };
  let past = [];           // earlier { cfg, history, selected }, for Undo
  const STORE = "file-allocation-lab";

  const CHALLENGES = {
    beginner: [
      { caseId: "tc1", prompt: "In TC1, how many block accesses does contiguous allocation use to read byte 1800 of file A?", options: ["1", "4", "5"], answer: "1", hint: "For a contiguous file, the directory gives the start block and the block formula directly locates the requested logical block.", explanation: "Byte 1800 is in block 3 of A, but contiguous allocation calculates it in 1 access." },
      { caseId: "tc2", prompt: "In TC2, which allocation method can still create file F after deleting B and D?", options: ["Contiguous", "Linked", "Indexed"], answer: "Linked", hint: "Linked allocation can use separate free blocks; it does not require one consecutive hole.", explanation: "Linked allocation succeeds because F can use scattered free blocks. Contiguous allocation needs a large enough hole." },
      { caseId: "tc4", prompt: "With first fit selected in TC4, where does file E start?", options: ["Block 0", "Block 7", "Block 11"], answer: "Block 0", hint: "First fit chooses the first free hole that is large enough.", explanation: "The first sufficiently large hole begins at block 0, so E starts there under first fit." }
    ],
    intermediate: [
      { caseId: "tc3", prompt: "How many block accesses does indexed allocation use to read byte 400 in TC3?", options: ["1", "3", "19"], answer: "3", hint: "When the index is on disk, read the index block and then the data block.", explanation: "With index chaining, byte 400 needs 2 index/data steps plus the final data access in this hand-counted case." },
      { caseId: "tc4", prompt: "With best fit selected, which hole should receive file E?", options: ["Smallest sufficient hole", "Largest free hole", "First free hole"], answer: "Smallest sufficient hole", hint: "Best fit minimizes leftover space inside the selected hole.", explanation: "Best fit examines every sufficient hole and chooses the one with the smallest length.", fit: "best" },
      { caseId: "tc5", prompt: "How many extra accesses does contiguous allocation need when file A is moved while growing?", options: ["0", "4", "8"], answer: "8", hint: "Count 2 accesses for each of A's 4 old blocks: one read and one write.", explanation: "A moves 4 blocks, so the contiguous cost is 4 reads plus 4 writes, totaling 8 accesses." }
    ],
    advanced: [
      { caseId: "tc3", prompt: "How many accesses does indexed allocation use for a complete sequential read of file A in TC3?", options: ["16", "18", "19"], answer: "19", hint: "Count all 16 data blocks and the 3 chained index blocks.", explanation: "The sequential scan reads 3 index blocks and 16 data blocks, totaling 19 accesses." },
      { caseId: "tc2", prompt: "What is the external fragmentation percentage in TC2 for contiguous allocation?", options: ["57.1%", "42.9%", "100%"], answer: "57.1%", hint: "External fragmentation is 1 minus the largest hole divided by the free space.", explanation: "With 7 free blocks and a largest hole of 3, the calculation is 1 - 3/7 = 57.1%." },
      { caseId: "tc5", prompt: "After TC5, how many extra upkeep accesses are needed for linked allocation?", options: ["2", "4", "8"], answer: "4", hint: "Count pointer updates while growing A and B.", explanation: "In this workload, linked allocation uses 4 upkeep accesses across the growth operations." }
    ]
  };
  let challenge = { level: "beginner", index: 0, score: 0, streak: 0, answer: null, checked: false, hinted: false };

  const shown = () => (view === "all" ? E.METHODS : [view]);
  const empty = E.newState();
  const stateAfter = (i, m) => (i < 0 ? empty : history[i].results[m].state);
  const stepCount = () => (current < 0 ? 0 : Math.max(...shown().map((m) => history[current].results[m].steps.length)));
  const atEnd = () => stepAt >= stepCount() - 1;
  const num = (n) => n.toLocaleString("en-IN");
  const plainWhole = (value) => /^\d+$/.test(String(value).trim());
  const plainNumber = (value) => plainWhole(value) ? Number(value) : NaN;

  // Each file on the disks gets its own look: 8 colours, then the same colours
  // striped, then dotted. A look is reused only after its file has been deleted.
  const PATTERNS = ["", "background-image:repeating-linear-gradient(45deg,rgb(255 255 255/.75) 0 4px,transparent 4px 9px);",
    "background-image:radial-gradient(rgb(255 255 255/.9) 1.8px,transparent 2.2px);background-size:8px 8px;"];
  const LOOKS = COLOURS.length * PATTERNS.length;

  function looksAfter(before, states, name) {
    const looks = {}, used = new Set();
    Object.keys(before).forEach((n) => { if (n === name || states.some((s) => s.files.some((f) => f.name === n))) { looks[n] = before[n]; used.add(before[n]); } });
    if (name && looks[name] === undefined) { let k = 0; while (used.has(k)) k++; looks[name] = k; }
    return looks;
  }
  function lookOf(name) {
    const k = ((current < 0 ? {} : history[current].looks)[name] || 0) % LOOKS;
    return "background-color:" + COLOURS[k % COLOURS.length] + ";" + PATTERNS[Math.floor(k / COLOURS.length)];
  }

  /* ---------- running operations ---------- */

  function execute(op) {
    const last = history.length - 1, results = {};
    E.METHODS.forEach((m) => { results[m] = E.apply(stateAfter(last, m), op, m, cfg); });
    const before = E.METHODS.map((m) => stateAfter(last, m));
    history.push({ op, results, looks: looksAfter(last < 0 ? {} : history[last].looks, before, op.name) });
  }

  /* ---------- undo and saving ---------- */

  function remember() {
    task = null;
    past.push({ cfg, history: history.slice(), selected });
    if (past.length > 100) past.shift();
  }
  function undo() {
    const p = past.pop();
    if (!p) return;
    closePrediction();
    task = null; cfg = p.cfg; history = p.history; selected = p.selected;
    fillConfig(); showOp(history.length - 1, true); save();
  }
  const snapshot = () => ({ cfg, text: history.map((h) => E.describe(h.op)).join("\n"), view });
  // Keeps the work in this browser, so that a refresh does not lose it.
  function save() { try { localStorage.setItem(STORE, JSON.stringify(snapshot())); } catch (e) { /* storage is blocked: carry on without it */ } }

  // Saved work and shared links come from outside, so accept only settings the form allows.
  function safeSettings(c) {
    const f = $("config"), out = Object.assign({}, E.DEFAULTS);
    c = c || {};
    if (Number.isInteger(c.blocks) && c.blocks >= 8 && c.blocks <= 128) out.blocks = c.blocks;
    ["blockSize", "pointerSize", "fit", "placement", "linkedPointers"].forEach((k) => {
      if ([...f[k].options].some((o) => o.value === String(c[k]))) out[k] = c[k];
    });
    out.blockSize = Number(out.blockSize); out.pointerSize = Number(out.pointerSize);
    out.indexCached = c.indexCached === true;
    return out;
  }
  function restore(s) {
    const ops = E.parseWorkload(s.text);
    if (ops.length > 200) throw new Error("Too many operations.");
    cfg = safeSettings(s.cfg);
    if (E.METHODS.concat("all").includes(s.view)) view = s.view;
    fillConfig(); runWorkload(ops);
  }
  function restoreSaved() {
    try {
      const s = JSON.parse(localStorage.getItem(STORE));
      if (!s || typeof s.text !== "string") return false;
      restore(s); return true;
    } catch (e) { return false; }
  }

  // When the disk map is off screen, as on a phone, bring it into view.
  function reveal() {
    const y = $("tabs").getBoundingClientRect().top;
    if (y < 0 || y > window.innerHeight * 0.6) $("tabs").scrollIntoView({ block: "start" });
  }

  /* ---------- predict first ---------- */

  const newest = (m) => stateAfter(history.length - 1, m);
  const QUESTIONS = {
    create: (op) => "Before " + op.name + " (" + num(op.size) + " bytes" + (op.at === undefined ? "" : ", from block " + op.at) + ") is created: how many blocks will each method use, index blocks included? Enter 0 if the request will fail.",
    append: (op) => "Before " + op.name + " grows by " + num(op.size) + " bytes: how many extra accesses will each method need? Enter 0 if it fails or needs none.",
    seq: (op) => "Before " + op.name + " is read from start to end: how many block accesses will each method need?",
    read: (op) => "Before byte " + num(op.offset) + " of " + op.name + " is read: how many block accesses will each method need?",
    delete: (op) => "Before " + op.name + " is deleted: how many accesses are needed to find its blocks?",
    compact: () => "Before compacting: how many accesses will it take? Linked and indexed disks are not compacted, so enter 0 for them."
  };
  function askFirst(op) {
    stop(); pending = op;
    $("predicted").innerHTML = "";
    $("predictAsk").textContent = QUESTIONS[op.type](op);
    E.METHODS.forEach((m) => { $("guess-" + m).value = ""; });
    $("predict").hidden = false;
    $("predict").scrollIntoView({ block: "nearest" });
    $("guess-contiguous").focus();
    render();
  }
  function closePrediction() { pending = null; trace = null; $("predict").hidden = true; $("predicted").innerHTML = ""; }
  function checkPrediction() {
    const op = pending, rows = E.METHODS.map((m) => {
      const r = E.apply(newest(m), op, m, cfg);
      const actual = op.type === "create" ? (r.status === "ok" ? r.need.total : 0) : r.accesses;
      return { m, guess: Number($("guess-" + m).value), actual, why: r.status === "ok" ? "" : r.message };
    });
    closePrediction();
    runOp(op);
    const good = rows.filter((r) => r.guess === r.actual).length;
    tally = { right: tally.right + good, asked: tally.asked + 3 };
    $("predicted").innerHTML = '<table class="num"><thead><tr><th>' + good + " of 3 right</th>" + rows.map((r) => "<th>" + TITLE[r.m] + "</th>").join("") + "</tr></thead><tbody>" +
      '<tr><th scope="row">You predicted</th>' + rows.map((r) => '<td class="' + (r.guess === r.actual ? "yes" : "no") + '">' + r.guess + (r.guess === r.actual ? " \u2713" : " \u2717") + "</td>").join("") + "</tr>" +
      '<tr><th scope="row">Actual</th>' + rows.map((r) => "<td>" + r.actual + (r.why ? " (failed)" : "") + "</td>").join("") + "</tr></tbody></table><p class=\"preview\">Total so far: " + tally.right + " of " + tally.asked + ". Watch the steps, or see the worked calculation below, to find out why.</p>";
  }
  // Every button goes through here.
  function request(op) {
    hideMenu(); ghostOn = aimOn = false;
    if ($("traceOn").checked && (op.type === "read" || op.type === "seq")) startTrace(op);
    else if ($("predictOn").checked) askFirst(op);
    else runOp(op);
  }

  /* ---------- trace a read by hand ---------- */

  function startTrace(op) {
    stop(); closePrediction();
    current = history.length - 1; stepAt = Math.max(0, stepCount() - 1); selected = op.name; picked = null;
    trace = { op, path: {}, at: {}, miss: 0 };
    E.METHODS.forEach((m) => { trace.path[m] = E.apply(newest(m), op, m, cfg).path || []; trace.at[m] = 0; });
    $("traceAsk").textContent = op.type === "seq" ? "You are the file system: read all of " + op.name + ". Click the blocks in the order they must be read."
      : "You are the file system: read byte " + num(op.offset) + " of " + op.name + ". Click every block that must be read, in order.";
    $("traceSay").textContent = view === "all" ? "Do this on each of the three disks." : "You are on the " + TITLE[view] + " disk.";
    render(); reveal();
  }
  function endTrace(run, message) {
    const op = trace.op;
    trace = null;
    if (!run) { render(); return; }
    runOp(op);
    $("end").disabled || $("end").click();
    if (message) $("predicted").innerHTML = '<p class="noted">' + message + "</p>";
  }
  const HINT = {
    contiguous: () => "Contiguous needs no searching: the block is start + logical number.",
    linked: (n) => (n ? "Follow the pointer written in the block you read last." : E.usesFat("linked", cfg) ? "The FAT is in memory, so go straight to the data block." : "Begin at the start block from the directory. You cannot skip ahead in a chain."),
    indexed: (n) => (n || cfg.indexCached ? "The index entry gives the data block. Look at the index table below the disk." : "The index block must be read first.")
  };
  function traceClick(m, b) {
    const path = trace.path[m], n = trace.at[m];
    if (n >= path.length) return;
    if (path[n] === b) {
      trace.at[m]++;
      $("traceSay").textContent = "Correct: block " + b + ".";
    } else {
      trace.miss++;
      $("traceSay").textContent = "Not block " + b + ". " + HINT[m](n);
    }
    const finished = shown().every((k) => trace.at[k] === trace.path[k].length), right = path[n] === b;
    if (finished) {
      const miss = trace.miss;
      endTrace(true, "Traced correctly" + (miss ? ", with " + miss + (miss === 1 ? " wrong click." : " wrong clicks.") : " with no wrong clicks."));
      return;
    }
    render();
    const cell = document.querySelector('.disk[data-method="' + m + '"] [data-block="' + b + '"]');
    if (!right) cell.classList.add("nope");
    cell.focus({ preventScroll: true });
  }

  /* ---------- previews on the disk ---------- */

  function createOp() {
    const f = $("create"), op = { type: "create", name: f.elements.name.value.trim() || "?", size: Number(f.size.value) };
    if (f.at.value !== "") op.at = Number(f.at.value);
    return op;
  }
  function ghostFor(m) {
    const op = createOp();
    if ($("predictOn").checked || !E.validSize(op.size)) return new Set();
    const r = E.apply(newest(m), op, m, cfg);
    return new Set(r.status === "ok" ? r.file.index.concat(r.file.data) : []);
  }
  function aimFor(m) {
    const f = newest(m).files.find((x) => x.name === $("file").value), at = Number($("existing").offset.value);
    return !f || $("predictOn").checked || $("traceOn").checked || !(at >= 0 && at < f.size) ? -1 : f.data[Math.floor(at / E.payload(m, cfg))];
  }

  /* ---------- actions on a block ---------- */

  let menuAt = 0; // scroll position when the menu opened
  function hideMenu() { $("menu").hidden = true; }
  function openMenu(cell, m, b) {
    const o = ownersOf(newest(m).files)[b], menu = $("menu"), items = [];
    if (!o) {
      const op = createOp();
      if (E.validName(op.name) && E.validSize(op.size)) items.push(["Create " + op.name + " here (" + num(op.size) + " bytes)", () => { $("create").at.value = b; $("create").requestSubmit(); }]);
      if (!items.length) return hideMenu();
    } else {
      const name = o.file.name;
      if (o.role === "data") items.push(["Read this block", () => request({ type: "read", name, offset: o.i * E.payload(m, cfg) })]);
      items.push(["Read all of " + name, () => request({ type: "seq", name })]);
      const grow = Number($("existing").grow.value);
      if (E.validSize(grow)) items.push(["Grow " + name + " by " + num(grow) + " bytes", () => request({ type: "append", name, size: grow })]);
      items.push(["Delete " + name, () => request({ type: "delete", name })]);
    }
    menu.replaceChildren(...items.map(([text, run]) => { const x = document.createElement("button"); x.type = "button"; x.textContent = text; x.addEventListener("click", () => { hideMenu(); run(); }); return x; }));
    ($("bench").contains(document.fullscreenElement) || document.fullscreenElement === $("bench") ? $("bench") : document.body).append(menu);
    menu.hidden = false; menuAt = window.scrollY;
    const c = cell.getBoundingClientRect(), w = menu.offsetWidth, h = menu.offsetHeight;
    menu.style.left = Math.max(8, Math.min(c.left + c.width / 2 - w / 2, document.documentElement.clientWidth - w - 8)) + "px";
    menu.style.top = (c.bottom + 8 + h > window.innerHeight && c.top - h - 8 > 0 ? c.top - h - 8 : c.bottom + 8) + "px";
  }

  function runOp(op) {
    $("predicted").innerHTML = "";
    remember();
    execute(op);
    if (op.name) selected = op.name;
    showOp(history.length - 1, false);
    save(); reveal();
  }

  function runWorkload(ops) {
    closePrediction();
    history = []; selected = null;
    ops.forEach(execute);
    const lastFile = ops.filter((o) => o.name).pop();
    selected = lastFile ? lastFile.name : null;
    $("create").elements.name.value = nextName();
    showOp(history.length - 1, true);
  }

  // Show operation i, either from its first step or directly at its result.
  function showOp(i, result) {
    stop();
    current = i; picked = null;
    stepAt = result ? Math.max(0, stepCount() - 1) : 0;
    render();
    if (!result && Number($("speed").value) > 0 && !atEnd()) play();
  }

  // Lets another page (or a saved session) load a workload or a ready-made case.
  window.LabSimulation = {
    load: openCase,
    save: snapshot,
    restore,
    isEmpty: () => !history.length
  };

  function stop() { clearInterval(timer); timer = null; }
  function play() {
    stop();
    if (current < 0) return;
    if (atEnd()) stepAt = 0;
    timer = setInterval(() => { stepAt++; if (atEnd()) stop(); render(); }, Number($("speed").value));
    render();
  }

  /* ---------- drawing ---------- */

  function render() {
    const steps = stepCount();
    stepAt = Math.min(stepAt, Math.max(0, steps - 1));
    $("scrub").max = Math.max(0, steps - 1); $("scrub").value = stepAt; $("scrub").disabled = steps < 2;
    document.querySelector(".player").hidden = !!trace;
    $("trace").hidden = !trace;
    $("tasks").querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.task === task)));
    $("tabs").innerHTML = E.METHODS.concat("all").map((v) =>
      '<button type="button" data-view="' + v + '" aria-pressed="' + (v === view) + '">' + (TITLE[v] || "Compare all") + "</button>").join("");
    $("where").textContent = current < 0 ? "No operation yet" : E.describe(history[current].op) + ": step " + (stepAt + 1) + " of " + steps;
    $("back").disabled = current < 0 || stepAt === 0;
    $("next").disabled = $("end").disabled = current < 0 || atEnd();
    const manual = $("speed").value === "0";
    $("play").disabled = steps < 2 || manual;
    $("play").title = manual ? "Speed is set to Step by step. Use Next and Back." : "";
    $("play").textContent = timer ? "Pause" : atEnd() && steps > 1 ? "Replay" : "Play";
    $("undo").disabled = !past.length;
    $("clear").disabled = !history.length;

    $("disks").className = "disks" + (view === "all" ? " all" : "");
    $("disks").innerHTML = shown().map(diskHtml).join("");
    shown().forEach(drawLinks);
    renderInspect(); renderLogic(); renderWorked(); renderCompare(); renderLog(); renderFiles(); renderPreview();
  }

  function frameFor(m) {
    if (trace) {
      const n = trace.at[m], path = trace.path[m];
      const text = !path.length ? "This file is not on this disk." : n === path.length ? "Done: " + n + (n === 1 ? " access." : " accesses.") : "Click block after block, in the order they are read.";
      return { text, files: newest(m).files, hot: n ? [path[n - 1]] : [], seen: path.slice(0, n), count: n, last: false, done: n === path.length };
    }
    if (current < 0) return { text: "The disk is empty. Create a file to begin, or run a ready-made workload below.", files: [], hot: [], seen: [], count: null, last: false };
    const r = history[current].results[m], i = Math.min(stepAt, r.steps.length - 1);
    return Object.assign({ last: i === r.steps.length - 1, result: r, op: history[current].op.type }, r.steps[i]);
  }

  function ownersOf(files) {
    const map = {};
    files.forEach((f) => {
      f.index.forEach((b, i) => { map[b] = { file: f, role: "index", i }; });
      f.data.forEach((b, i) => { map[b] = { file: f, role: "data", i }; });
    });
    return map;
  }

  function diskHtml(m) {
    const live = current === history.length - 1 && atEnd() && !trace;
    const ghost = live && ghostOn ? ghostFor(m) : new Set(), aim = live && aimOn ? aimFor(m) : -1;
    const fr = frameFor(m), owners = ownersOf(fr.files), hot = new Set(fr.hot), seen = new Set(fr.seen);
    let status = "", say = fr.text;
    if (fr.last) {
      status = fr.result.status;
      const label = { ok: "Success.", failed: "Failed.", skipped: "Skipped." }[status];
      const extra = status === "ok" && !["seq", "read"].includes(fr.op) && fr.result.message !== fr.text ? " " + fr.result.message : "";
      say = "<b>" + label + "</b> " + fr.text.replace(/^Failed: (.)/, (_, c) => c.toUpperCase()) + extra;
    }
    const count = fr.count === null || fr.count === undefined ? "" : " <b>Accesses: " + fr.count + "</b>";
    let cells = "";
    for (let b = 0; b < cfg.blocks; b++) {
      const o = owners[b];
      let cls = "cell", label = "", sub = "", aria = "Block " + b + ", free", style = "";
      if (o) {
        cls += " used"; style = ' style="' + lookOf(o.file.name) + '"';
        if (o.role === "index") {
          cls += " idx"; label = o.file.name; sub = "idx"; aria = "Block " + b + ", index block of file " + o.file.name;
        } else {
          label = o.file.name + ":" + o.i; aria = "Block " + b + ", file " + o.file.name + " logical block " + o.i;
          if (m === "linked") { const n = o.file.data[o.i + 1]; sub = n === undefined ? "\u22121" : "\u2192" + n; }
        }
      }
      if (ghost.has(b)) { cls += " ghost"; aria += ", new file would go here"; }
      if (b === aim) cls += " aim";
      if (seen.has(b)) cls += " seen";
      if (hot.has(b)) cls += " hot";
      if (picked && picked.method === m && picked.block === b) cls += " pick";
      cells += '<button type="button" class="' + cls + '"' + style + ' data-block="' + b + '"' + (o ? ' data-file="' + o.file.name + '"' : "") + ' aria-label="' + aria + '" title="' + aria + '"><i>' + b + "</i><b>" + label + "</b><u>" + sub + "</u></button>";
    }
    const steps = trace ? trace.path[m].length : current < 0 ? 0 : fr.result.steps.length, used = Object.keys(owners).length;
    const stats = '<div class="stats"><span><b>' + (fr.count || 0) + "</b>Accesses</span><span><b>" + (trace ? trace.at[m] : steps ? Math.min(stepAt, steps - 1) + 1 : 0) + "/" + steps + "</b>Step</span><span><b>" + (cfg.blocks - used) + "</b>Free</span></div>";
    return '<div class="disk" data-method="' + m + '"><div class="canvas"><h3>' + TITLE[m] + '</h3><div class="map">' + cells + '</div></div><aside class="obs"><h3>' + (view === "all" ? TITLE[m] + ": o" : "O") + 'bservations</h3><p class="say ' + status + '"' + (m === shown()[0] ? ' aria-live="polite"' : "") + ">" + say + count + "</p>" + stats + "</aside></div>";
  }

  // Arrows for the selected file: chain links, or index block to data blocks.
  function drawLinks(m) {
    if (m === "contiguous" || !selected) return;
    const file = frameFor(m).files.find((f) => f.name === selected);
    if (!file) return;
    const map = document.querySelector('.disk[data-method="' + m + '"] .map');
    const pairs = [];
    if (m === "linked") file.data.slice(1).forEach((b, i) => pairs.push([file.data[i], b]));
    else {
      file.index.slice(1).forEach((b, i) => pairs.push([file.index[i], b]));
      file.data.forEach((b, i) => pairs.push([file.index[E.indexBlockOf(i, file, cfg)], b]));
    }
    if (!pairs.length) return;
    map.classList.add("has-links");
    map.style.paddingTop = "";
    map.style.rowGap = "";
    const box = (b) => {
      const c = map.children[b], top = c.offsetTop;
      return { x: c.offsetLeft + c.offsetWidth / 2, top, bottom: top + c.offsetHeight, w: c.offsetWidth / 2 };
    };
    const rows = Array.from(new Set(Array.from(map.children, (c) => c.offsetTop))).sort((a, b) => a - b);
    const rowOf = new Map(Array.from(map.children, (c) => [Number(c.dataset.block), rows.indexOf(c.offsetTop)]));
    const laneCounts = new Map();
    pairs.forEach(([a, b]) => {
      const row = rowOf.get(a);
      if (row === rowOf.get(b)) laneCounts.set(row, (laneCounts.get(row) || 0) + 1);
    });
    const band = (count) => Math.min(240, Math.max(24, 18 + count * 5));
    map.style.paddingTop = band(laneCounts.get(0) || 0) + "px";
    const baseRowGap = parseFloat(getComputedStyle(map).rowGap) || 16;
    map.style.rowGap = Math.max(baseRowGap, ...Array.from(laneCounts.entries()).filter(([row]) => row > 0).map(([, count]) => band(count))) + "px";
    const sourceCount = new Map(), targetCount = new Map(), sourceAt = new Map(), targetAt = new Map();
    pairs.forEach(([a, b]) => {
      sourceCount.set(a, (sourceCount.get(a) || 0) + 1);
      targetCount.set(b, (targetCount.get(b) || 0) + 1);
    });
    const slot = (count, index, width) => count < 2 ? 0 : ((index / (count - 1)) - .5) * Math.min(width * .6, 36);
    const rowGap = parseFloat(getComputedStyle(map).rowGap) || 16;
    const laneAt = new Map();
    const paths = pairs.map(([a, b]) => {
      const p = box(a), q = box(b);
      const sourceIndex = sourceAt.get(a) || 0, targetIndex = targetAt.get(b) || 0;
      sourceAt.set(a, sourceIndex + 1); targetAt.set(b, targetIndex + 1);
      const startShift = targetCount.has(a) ? Math.min(6, p.w * .3) : 0;
      const endShift = sourceCount.has(b) ? -Math.min(6, q.w * .3) : 0;
      const startX = p.x + slot(sourceCount.get(a), sourceIndex, p.w * 2) + startShift;
      const endX = q.x + slot(targetCount.get(b), targetIndex, q.w * 2) + endShift;
      const sourceRow = rowOf.get(a), targetRow = rowOf.get(b);
      if (sourceRow === targetRow) {
        const laneIndex = laneAt.get(sourceRow) || 0;
        laneAt.set(sourceRow, laneIndex + 1);
        const count = laneCounts.get(sourceRow), available = sourceRow === 0 ? p.top : rowGap;
        const spacing = count < 2 ? 0 : (available - 18) / (count - 1);
        const arcY = p.top - 10 - laneIndex * spacing;
        return "M" + startX + " " + p.top + " C" + startX + " " + arcY + " " + endX + " " + arcY + " " + endX + " " + (q.top - 8);
      }
      const downward = targetRow > sourceRow;
      const startY = downward ? p.bottom : p.top;
      const sourceLaneY = startY + (downward ? 1 : -1) * (rowGap / 2 - 2);
      const targetY = downward ? q.top : q.bottom;
      const targetLaneY = targetY - (downward ? 1 : -1) * (rowGap / 2 + 2);
      const endY = targetY - (downward ? 1 : -1) * 6;
      const sideX = map.clientWidth + 4;
      return "M" + startX + " " + startY + " L" + startX + " " + sourceLaneY + " L" + sideX + " " + sourceLaneY +
        " L" + sideX + " " + targetLaneY + " L" + endX + " " + targetLaneY + " L" + endX + " " + endY;
    });
    map.insertAdjacentHTML("beforeend", '<svg aria-hidden="true"><defs><marker id="tip-' + m + '" viewBox="0 0 8 8" refX="8" refY="4" markerWidth="8" markerHeight="8" markerUnits="userSpaceOnUse" orient="auto"><path d="M0 0 L8 4 L0 8 z" fill="#b84a00"/></marker></defs>' +
      paths.map((d) => '<path d="' + d + '" fill="none" stroke="#b84a00" stroke-width="1.8" opacity=".8" marker-end="url(#tip-' + m + ')"/>').join("") + "</svg>");
  }

  function renderInspect() {
    if (!picked || !shown().includes(picked.method)) { $("inspect").textContent = "Click a block to see what it holds."; return; }
    const m = picked.method, b = picked.block, o = ownersOf(frameFor(m).files)[b];
    let text = TITLE[m] + ", block " + b + ": ";
    if (!o) text += "free.";
    else if (o.role === "index") {
      const mine = o.file.data.filter((_, i) => E.indexBlockOf(i, o.file, cfg) === o.i);
      text += "index block of " + o.file.name + ". Entries: " + (mine.join(", ") || "none yet") + (o.file.index[o.i + 1] !== undefined ? ", then next index block " + o.file.index[o.i + 1] : "") + ". Room for " + E.entriesPerIndex(cfg) + " pointers.";
    } else {
      const per = E.payload(m, cfg), from = o.i * per, to = Math.min(from + per, o.file.size) - 1, spare = per - (to - from + 1);
      text += "file " + o.file.name + ", logical block " + o.i + ", bytes " + from + " to " + to + "." + (spare ? " " + spare + " bytes unused." : "");
      if (m === "linked") { const n = o.file.data[o.i + 1]; const kind = E.usesFat(m, cfg) ? " FAT entry" : " Pointer"; text += n === undefined ? kind + ": \u22121 (end of file)." : kind + ": block " + n + "."; }
    }
    $("inspect").textContent = text;
  }

  function renderLogic() {
    $("logic").className = "logic" + (view === "all" ? " all" : "");
    $("logic").innerHTML = shown().map((m) => {
      const files = frameFor(m).files, file = files.find((f) => f.name === selected);
      const head = { contiguous: ["Start", "Length"], linked: ["Start", "End"], indexed: ["Index block", "Data blocks"] }[m];
      const cols = (f) => ({ contiguous: [f.data[0], f.data.length], linked: [f.data[0], f.data[f.data.length - 1]], indexed: [f.index[0], f.data.length] }[m]);
      let html = "<div>" + (view === "all" ? "<h3>" + TITLE[m] + "</h3>" : "");
      if (!files.length) return html + "<p>No files on this disk.</p></div>";
      html += '<div class="scroll"><table class="num"><thead><tr><th>File</th><th>Bytes</th><th>' + head[0] + "</th><th>" + head[1] + "</th></tr></thead><tbody>" +
        files.map((f) => "<tr><td>" + f.name + "</td><td>" + num(f.size) + "</td><td>" + cols(f).map((c) => (c === undefined ? "" : c)).join("</td><td>") + "</td></tr>").join("") + "</tbody></table></div>";
      if (!file) return html + "<p>" + (selected ? selected + " is not on this disk." : "Select a file to see its structure.") + "</p></div>";
      const col = ' style="' + lookOf(file.name) + '"';
      if (m === "contiguous") html += "<p>" + file.name + " occupies blocks " + file.data[0] + " to " + file.data[file.data.length - 1] + ". Logical block <i>i</i> is at " + file.data[0] + " + <i>i</i>.</p>";
      else if (m === "linked") html += "<p>" + (E.usesFat(m, cfg) ? "FAT entries" : "Chain") + " of " + file.name + " (block, next):</p><div class=\"chain\">" + file.data.map((b, i) => '<span class="n"><span' + col + ">" + b + "</span><span>" + (file.data[i + 1] === undefined ? "\u22121" : file.data[i + 1]) + "</span></span>").join("<span aria-hidden=\"true\">\u2192</span>") + "</div>";
      else html += file.index.map((ib, j) => "<p>Index block " + ib + " of " + file.name + ' (entry, data block):</p><div class="chain">' +
        file.data.map((b, i) => (E.indexBlockOf(i, file, cfg) === j ? '<span class="n"><span' + col + ">" + i + "</span><span>" + b + "</span></span>" : "")).join("") +
        (file.index[j + 1] !== undefined ? '<span class="n"><span>next index</span><span>' + file.index[j + 1] + "</span></span>" : "") + "</div>").join("");
      return html + "</div>";
    }).join("");
  }

  function renderCompare() {
    // Totals change only when the operation's last step is reached.
    const at = atEnd() ? current : current - 1;
    const x = E.METHODS.map((m) => E.metrics(stateAfter(at, m), m, cfg));
    const rows = [
      ["Files stored", (a) => a.files], ["Failed requests", (a) => a.failed],
      ["Data blocks used", (a) => a.data], ["Index blocks used", (a) => a.index], ["Free blocks", (a) => a.free],
      ["Largest hole (blocks)", (a) => a.largestHole],
      ["External fragmentation", (a) => (a.external * 100).toFixed(1) + "%"],
      ["Internal fragmentation (bytes)", (a) => num(a.slack)],
      ["Pointer and index overhead (bytes)", (a) => num(a.overhead)],
      ["Overhead as share of used blocks", (a) => (a.overheadShare * 100).toFixed(1) + "%"],
      ["Block accesses by reads so far", (a) => num(a.reads)], ["Head movement by reads (blocks)", (a) => num(a.travel)],
      ["Extra accesses: growing, deleting, compacting", (a) => num(a.upkeep)]
    ];
    $("compare").innerHTML = "<thead><tr><th scope=\"col\">Measure</th>" + E.METHODS.map((m) => '<th scope="col">' + TITLE[m] + "</th>").join("") + "</tr></thead><tbody>" +
      rows.map(([name, f]) => '<tr><th scope="row">' + name + "</th>" + x.map((a) => "<td>" + f(a) + "</td>").join("") + "</tr>").join("") + "</tbody>";
    const total = cfg.blocks * cfg.blockSize + Math.max(...x.map((a) => a.table));
    $("bars").innerHTML = E.METHODS.map((m, i) => {
      const parts = [["s-file", x[i].fileBytes, "File data"], ["s-over", x[i].overhead, "Pointers and index"], ["s-slack", x[i].slack, "Internal fragmentation"], ["s-free", x[i].free * cfg.blockSize, "Free"]];
      return "<span>" + TITLE[m] + '</span><div class="bar" role="img" aria-label="' + TITLE[m] + ": " + parts.map((p) => p[2] + " " + p[1] + " bytes").join(", ") + '">' +
        parts.filter((p) => p[1]).map((p) => '<span class="' + p[0] + '" style="flex:' + p[1] / total + ' 0 0" title="' + p[2] + ": " + num(p[1]) + ' bytes"></span>').join("") + "</div>";
    }).join("");
  }

  // The formulas with this file's numbers put in, so results can be checked by hand.
  function renderWorked() {
    const f = shown().map((m) => frameFor(m).files.find((x) => x.name === selected)).find(Boolean) || E.METHODS.map((m) => frameFor(m).files.find((x) => x.name === selected)).find(Boolean);
    $("workedPanel").hidden = !f || !!pending; // it would give the answer away
    if (!f || pending) return;
    const S = f.size, B = cfg.blockSize, P = cfg.pointerSize, entries = E.entriesPerIndex(cfg), last = S - 1;
    const q = Object.fromEntries(E.METHODS.map((m) => [m, E.need(S, m, cfg)])), fat = E.usesFat("linked", cfg);
    const up = (a, b, v) => "\u2308" + a + " / " + b + "\u2309 = <b>" + v + "</b>", per = fat ? B : "(" + B + " \u2212 " + P + ")";
    const L = q.linked, X = q.indexed, C = q.contiguous, li = Math.floor(last / E.payload("linked", cfg)), read = (m) => E.readCost(S, last, m, cfg);
    const keep = cfg.indexCached;
    const rows = [
      ["Data blocks", up(S, B, C.data), up(S, per, L.data), up(S, B, X.data)],
      ["Index blocks", "<b>0</b>", "<b>0</b>", B + " / " + P + " = " + entries + " pointers fit in one; " + (X.index === 1 ? X.data + " \u2264 " + entries + ", so <b>1</b>" : up("(" + X.data + " \u2212 1)", "(" + entries + " \u2212 1)", X.index))],
      ["Overhead (bytes)", "<b>0</b>", fat ? "<b>0</b> in the file\u2019s blocks; the FAT takes " + cfg.blocks + " \u00d7 " + P + " = " + cfg.blocks * P + " for the whole disk" : L.data + " \u00d7 " + P + " = <b>" + L.overhead + "</b>", X.index + " \u00d7 " + B + " = <b>" + X.overhead + "</b>"],
      ["Internal fragmentation (bytes)", C.data + " \u00d7 " + B + " \u2212 " + S + " = <b>" + C.slack + "</b>", L.data + " \u00d7 " + L.perBlock + " \u2212 " + S + " = <b>" + L.slack + "</b>", X.data + " \u00d7 " + B + " \u2212 " + S + " = <b>" + X.slack + "</b>"],
      ["Read the whole file (accesses)", "<b>" + C.data + "</b>", "<b>" + L.data + "</b>", keep ? "<b>" + X.data + "</b> (index in memory)" : X.data + " + " + X.index + " = <b>" + X.total + "</b>"],
      ["Read the last byte, " + last + " (accesses)", "<b>1</b>", fat ? "<b>1</b> (chain followed in memory)" : "logical block " + li + ", so " + li + " + 1 = <b>" + read("linked") + "</b>", keep ? "<b>1</b> (index in memory)" : read("indexed") - 1 + " index + 1 data = <b>" + read("indexed") + "</b>"]
    ];
    $("workedPanel").querySelector("h2").textContent = "Worked calculation for file " + f.name + " (" + num(S) + " bytes)";
    $("worked").innerHTML = "<thead><tr><th scope=\"col\">Quantity</th>" + E.METHODS.map((m) => '<th scope="col">' + TITLE[m] + "</th>").join("") + "</tr></thead><tbody>" +
      rows.map((r) => '<tr><th scope="row">' + r[0] + "</th>" + r.slice(1).map((c) => "<td>" + c + "</td>").join("") + "</tr>").join("") + "</tbody>";
  }

  function renderLog() {
    if (!history.length) { $("log").innerHTML = "<tbody><tr><td>Operations you run are listed here.</td></tr></tbody>"; return; }
    const cell = (h, r) => {
      let t = { ok: "Done", failed: "Failed", skipped: "Skipped" }[r.status];
      if (r.status === "ok" && r.accesses) t = r.accesses + (r.accesses === 1 ? " access" : " accesses");
      else if (r.status === "ok" && h.op.type === "create") t = "Stored, " + r.need.total + (r.need.total === 1 ? " block" : " blocks");
      return '<td class="st-' + r.status + '" title="' + r.message + '">' + t + "</td>";
    };
    $("log").innerHTML = "<thead><tr><th>#</th><th>Operation</th>" + E.METHODS.map((m) => "<th>" + TITLE[m] + "</th>").join("") + "</tr></thead><tbody>" +
      history.map((h, i) => "<tr" + (i === current ? ' class="now"' : "") + "><td>" + (i + 1) + '</td><td><button type="button" data-go="' + i + '">' + E.describe(h.op) + "</button></td>" +
        E.METHODS.map((m) => cell(h, h.results[m])).join("") + "</tr>").join("") + "</tbody>";
  }

  // New operations always act on the newest state, so the list comes from there.
  function renderFiles() {
    const sizes = new Map(), on = {}; // sizes: largest copy; on: size of each disk's copy
    E.METHODS.forEach((m) => stateAfter(history.length - 1, m).files.forEach((f) => {
      sizes.set(f.name, Math.max(f.size, sizes.get(f.name) || 0));
      (on[f.name] = on[f.name] || {})[m] = f.size;
    }));
    // A request can fail on one disk only, so the copies may differ.
    const odd = (n) => E.METHODS.filter((m) => on[n][m] !== sizes.get(n)).map((m) => (on[n][m] === undefined ? "not on " + m : m + " " + num(on[n][m])));
    const sel = $("file"), names = [...sizes.keys()].sort();
    const want = names.includes(selected) ? selected : names.includes(sel.value) ? sel.value : names[0];
    sel.innerHTML = names.length ? names.map((n) => '<option value="' + n + '">' + n + " (" + num(sizes.get(n)) + " bytes" + odd(n).map((t) => "; " + t).join("") + ")</option>").join("") : '<option value="">No files yet</option>';
    if (want) sel.value = want;
    sel.disabled = !names.length;
    document.querySelectorAll('#existing [data-op], #existing input').forEach((b) => (b.disabled = !names.length));
    document.querySelector("[data-op=compact]").disabled = !names.length;
    const top = names.length ? sizes.get(want) - 1 : 0;
    $("offsetSlide").max = top; $("offsetSlide").value = Math.min(Number($("existing").offset.value) || 0, top);
    $("offsetNote").textContent = !names.length ? "" : "Valid range: 0 to " + num(sizes.get(want) - 1) + "." +
      (odd(want).length ? " The copies differ: " + odd(want).join(", ") + "." : "");
  }

  function renderPreview() {
    const size = Number($("create").size.value);
    const limit = Math.max(cfg.blockSize, Math.floor(cfg.blocks * cfg.blockSize / 2));
    $("sizeSlide").max = limit; $("sizeSlide").step = 1; $("sizeSlide").value = Math.min(size || 1, limit);
    $("chip").textContent = "Drag " + ($("create").elements.name.value.trim() || "file") + " to a block";
    $("setupNow").textContent = "(" + cfg.blocks + " blocks of " + num(cfg.blockSize) + " bytes)";
    if ($("predictOn").checked) { $("preview").textContent = "The block counts are hidden while you predict."; return; }
    $("preview").innerHTML = E.validSize(size)
      ? "Blocks needed: " + E.METHODS.map((m) => { const q = E.need(size, m, cfg); return TITLE[m] + " " + (q.index ? q.data + "+" + q.index : q.data); }).join(", ") + "."
      : "Enter a whole number from 1 to 1000000.";
  }

  function fillConfig() {
    const f = $("config");
    Object.keys(E.DEFAULTS).forEach((k) => (f[k].value = String(cfg[k])));
  }

  function load(id) {
    const s = SCENARIOS[id];
    cfg = Object.assign({}, E.DEFAULTS, s.cfg);
    fillConfig();
    $("script").value = s.text;
    runWorkload(E.parseWorkload(s.text));
  }

  function openCase(id) {
    const hadWork = history.length > 0;
    remember(); load(id); task = id; render(); save();
    note(SCENARIOS[id].title + " loaded." + (hadWork ? " Undo brings back your earlier work." : ""));
  }

  /* ---------- events ---------- */

  function error(text) {
    $("error").textContent = text || "";
    if (text) $("error").scrollIntoView({ block: "nearest" });
  }
  const note = (text) => { $("note").textContent = text || ""; };
  // Any new action makes an old message out of date.
  const clearMessages = () => { error(); note(); $("scriptError").textContent = ""; $("copied").textContent = ""; $("shared").textContent = ""; };
  document.querySelector("main").addEventListener("click", clearMessages, true);
  document.querySelector("main").addEventListener("input", clearMessages, true);

  /* ---------- guided challenges ---------- */

  function updateChallengeScore() {
    $("challengeScore").textContent = challenge.score;
    $("challengeStreak").textContent = challenge.streak;
  }

  function setupChallengeTask(task) {
    openCase(task.caseId);
    if (task.fit) {
      cfg.fit = task.fit;
      fillConfig();
      const keep = selected;
      runWorkload(history.map((h) => h.op));
      selected = keep;
      save();
    }
  }

  function loadChallengeTask() {
    const tasks = CHALLENGES[challenge.level];
    const task = tasks[challenge.index];
    challenge.answer = null;
    challenge.checked = false;
    challenge.hinted = false;

    setupChallengeTask(task);
    $("challengeBody").hidden = false;
    $("challengeProgress").textContent = "Task " + (challenge.index + 1) + " of " + tasks.length + " - " + challenge.level[0].toUpperCase() + challenge.level.slice(1);
    $("challengePrompt").textContent = task.prompt;
    $("challengeOptions").innerHTML = task.options.map((option) =>
      '<button type="button" data-challenge-answer="' + option + '">' + option + "</button>").join("");
    $("challengeHintText").hidden = true;
    $("challengeHintText").textContent = task.hint;
    $("challengeFeedback").hidden = true;
    $("challengeFeedback").className = "challenge-feedback";
    $("challengeFeedback").textContent = "";
    $("challengeHint").disabled = false;
    $("challengeCheck").disabled = true;
    $("challengeCheck").hidden = false;
    $("challengeNext").hidden = true;
    updateChallengeScore();
    $("challenge").scrollIntoView({ block: "nearest" });
  }

  function finishChallenges() {
    $("challengeProgress").textContent = "Challenge complete";
    $("challengePrompt").textContent = "You finished the " + challenge.level + " level.";
    $("challengeOptions").innerHTML = "";
    $("challengeHint").disabled = true;
    $("challengeHintText").hidden = true;
    $("challengeCheck").hidden = true;
    $("challengeNext").hidden = true;
    const feedback = $("challengeFeedback");
    feedback.hidden = false;
    feedback.className = "challenge-feedback correct";
    feedback.textContent = "Final score: " + challenge.score + " points. Start another level or repeat this challenge.";
  }

  $("challengeStart").addEventListener("click", () => {
    challenge.level = $("challengeLevel").value;
    challenge.index = 0;
    challenge.score = 0;
    challenge.streak = 0;
    updateChallengeScore();
    loadChallengeTask();
  });

  $("challengeOptions").addEventListener("click", (e) => {
    const button = e.target.closest("[data-challenge-answer]");
    if (!button || challenge.checked) return;
    challenge.answer = button.dataset.challengeAnswer;
    $("challengeOptions").querySelectorAll("button").forEach((b) => b.classList.toggle("selected", b === button));
    $("challengeCheck").disabled = false;
  });

  $("challengeHint").addEventListener("click", () => {
    if (challenge.hinted) return;
    challenge.hinted = true;
    $("challengeHintText").hidden = false;
    $("challengeHint").disabled = true;
  });

  $("challengeCheck").addEventListener("click", () => {
    if (!challenge.answer || challenge.checked) return;
    const task = CHALLENGES[challenge.level][challenge.index];
    const correct = challenge.answer === task.answer;
    challenge.checked = true;
    $("challengeCheck").disabled = true;
    $("challengeNext").hidden = false;
    $("challengeOptions").querySelectorAll("button").forEach((button) => {
      if (button.dataset.challengeAnswer === task.answer) button.classList.add("correct");
      if (button.dataset.challengeAnswer === challenge.answer && !correct) button.classList.add("incorrect");
    });
    const feedback = $("challengeFeedback");
    feedback.hidden = false;
    feedback.className = "challenge-feedback " + (correct ? "correct" : "incorrect");
    if (correct) {
      const gained = challenge.hinted ? 5 : 10;
      challenge.score += gained;
      challenge.streak++;
      feedback.textContent = "Correct! +" + gained + " points. " + task.explanation;
    } else {
      challenge.score = Math.max(0, challenge.score - 2);
      challenge.streak = 0;
      feedback.textContent = "Not quite. The answer is " + task.answer + ". " + task.explanation;
    }
    updateChallengeScore();
  });

  $("challengeNext").addEventListener("click", () => {
    const tasks = CHALLENGES[challenge.level];
    challenge.index++;
    if (challenge.index >= tasks.length) finishChallenges();
    else loadChallengeTask();
  });

  // A to Z, then AA, AB... skipping every name used so far.
  function nextName() {
    const used = new Set(history.filter((h) => h.op.type === "create").map((h) => h.op.name)), az = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");
    return az.concat(az.flatMap((a) => az.map((b) => a + b))).find((n) => !used.has(n)) || "";
  }

  $("config").addEventListener("submit", (e) => {
    e.preventDefault();
    const f = e.target;
    const blocks = plainNumber(f.blocks.value);
    if (!Number.isInteger(blocks) || blocks < 8 || blocks > 128)
      return error("Enter a whole number of blocks from 8 to 128.");
    remember();
    cfg = { blocks, blockSize: Number(f.blockSize.value), pointerSize: Number(f.pointerSize.value), fit: f.fit.value, placement: f.placement.value, linkedPointers: f.linkedPointers.value, indexCached: f.indexCached.value === "true" };
    const keep = selected;
    runWorkload(history.map((h) => h.op)); // same workload, new settings
    selected = keep; render(); save();
  });
  $("create").addEventListener("submit", (e) => {
    e.preventDefault();
    const f = e.target, name = f.elements.name.value.trim(), size = plainNumber(f.size.value);
    if (!E.validName(name)) return error("Use 1 to 6 letters or digits for the file name.");
    if (!E.validSize(size)) return error("Enter a whole size from 1 to 1000000 bytes.");
    if (E.METHODS.every((m) => stateAfter(history.length - 1, m).files.some((x) => x.name === name))) return error("File " + name + " already exists. Use another name or delete it first.");
    const op = { type: "create", name, size };
    if (f.at.value !== "") {
      op.at = plainNumber(f.at.value);
      if (!Number.isInteger(op.at) || op.at < 0) return error("Enter a whole block number, or leave it empty.");
      if (op.at >= cfg.blocks) return error("Choose a block from 0 to " + (cfg.blocks - 1) + ", or leave it empty.");
    }
    error(); request(op);
    f.elements.name.value = nextName(); f.at.value = "";
  });
  $("create").addEventListener("input", renderPreview);
  $("existing").addEventListener("submit", (e) => e.preventDefault());
  document.querySelector(".ops").addEventListener("click", (e) => {
    const type = e.target.dataset.op;
    if (!type) return;
    const op = { type };
    if (type !== "compact") op.name = $("file").value;
    if (type === "read") {
      const raw = $("existing").offset.value.trim(), max = Math.max(...E.METHODS.map((m) => (stateAfter(history.length - 1, m).files.find((x) => x.name === op.name) || { size: 0 }).size));
      op.offset = plainNumber(raw);
      if (!plainWhole(raw) || !Number.isInteger(op.offset) || op.offset < 0 || op.offset >= max) return error("Enter a whole byte offset from 0 to " + (max - 1) + ".");
    }
    if (type === "append") {
      op.size = plainNumber($("existing").grow.value);
      if (!E.validSize(op.size)) return error("Enter a whole number of bytes to add, from 1 to 1000000.");
    }
    error(); request(op);
  });
  $("predict").addEventListener("submit", (e) => { e.preventDefault(); checkPrediction(); });
  $("predictSkip").addEventListener("click", () => { const op = pending; closePrediction(); runOp(op); });
  $("predictCancel").addEventListener("click", () => { closePrediction(); render(); });
  $("predictOn").addEventListener("change", (e) => { if (e.target.checked) $("traceOn").checked = false; closePrediction(); render(); });

  /* sharing and the printed record */
  const encode = (text) => btoa(unescape(encodeURIComponent(text))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const decode = (text) => decodeURIComponent(escape(atob(text.replace(/-/g, "+").replace(/_/g, "/"))));
  $("share").addEventListener("click", () => {
    const link = location.origin + location.pathname + "?state=" + encode(JSON.stringify(snapshot()));
    const say = (t) => { $("shared").textContent = t; };
    if (!navigator.clipboard) return say("Copying is blocked in this browser.");
    navigator.clipboard.writeText(link).then(() => say(/^(localhost|127\.|\[)/.test(location.host) ? "Copied. This link works only on this computer until the lab is hosted." : "Copied. Anyone who opens it sees these settings and operations."), () => say("Copying is blocked in this browser."));
  });
  $("print").addEventListener("click", () => {
    const was = view, line = (label, text) => { const p = document.createElement("p"), b = document.createElement("b"); b.textContent = label + ": "; p.append(b, text); return p; };
    const pickText = (k) => { const s = $("config")[k]; return s.options[s.selectedIndex].text; };
    fillConfig();
    $("recordHead").replaceChildren(
      line("Name", $("rec-name").value || "____________________"), line("Roll number", $("rec-roll").value || "____________________"),
      line("Date", new Date().toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" })),
      line("Disk", cfg.blocks + " blocks of " + cfg.blockSize + " bytes; " + cfg.pointerSize + "-byte pointers; " + pickText("fit").toLowerCase() + "; linked/indexed blocks: " + pickText("placement").toLowerCase() + "; linked pointers in: " + pickText("linkedPointers") + "; index block: " + pickText("indexCached").toLowerCase()),
      line("Observation", $("rec-notes").value || "________________________________________________"));
    if (tally.asked) $("recordHead").append(line("Predictions right", tally.right + " of " + tally.asked));
    stop(); view = "all"; if (history.length) { current = history.length - 1; stepAt = Math.max(0, stepCount() - 1); }
    render();
    window.print();
    view = was; showOp(current, true);
  });
  $("random").addEventListener("click", () => {
    const ops = E.randomWorkload(24, 0.8, cfg, 1 + Math.floor(Math.random() * 1e6));
    remember(); $("preset").value = ""; $("script").value = ops.map(E.describe).join("\n");
    runWorkload(ops); save(); reveal();
    note("Random workload loaded. Undo brings back your earlier work.");
  });
  $("copy").addEventListener("click", () => {
    const text = [...$("compare").rows].map((r) => [...r.cells].map((c) => c.textContent.replace(/(\d),(?=\d)/g, "$1")).join("\t")).join("\n");
    const say = (t) => { $("copied").textContent = t; };
    if (!navigator.clipboard) return say("Copying is blocked here. Select the table and copy it instead.");
    navigator.clipboard.writeText(text).then(() => say("Copied. Paste it into Excel or Google Sheets."), () => say("Copying is blocked here. Select the table and copy it instead."));
  });
  $("file").addEventListener("change", (e) => { selected = e.target.value; render(); });
  $("undo").addEventListener("click", undo);
  $("clear").addEventListener("click", () => { remember(); runWorkload([]); save(); note("Disks cleared. Undo brings everything back."); });
  $("tabs").addEventListener("click", (e) => {
    const v = e.target.dataset.view;
    if (!v) return;
    const end = atEnd();
    view = v;
    if (end) stepAt = Math.max(0, stepCount() - 1); // stay on the result when switching method
    if (trace) $("traceSay").textContent = view === "all" ? "Do this on each of the three disks." : "You are on the " + TITLE[view] + " disk.";
    render();
    document.querySelector('[data-view="' + v + '"]').focus();
    save();
  });
  $("disks").addEventListener("click", (e) => {
    const c = e.target.closest(".cell");
    if (!c) return;
    const inMethod = c.closest(".disk").dataset.method, inBlock = Number(c.dataset.block);
    if (dragged) return;
    if (trace) return traceClick(inMethod, inBlock);
    stop();
    picked = { method: inMethod, block: inBlock };
    const o = ownersOf(frameFor(picked.method).files)[picked.block];
    if (o) selected = o.file.name;
    render();
    document.querySelector('.disk[data-method="' + picked.method + '"] [data-block="' + picked.block + '"]').focus({ preventScroll: true });
    // Actions apply to the newest state, so offer them only when that is what is shown.
    if (current === history.length - 1 && atEnd()) openMenu(document.querySelector('.disk[data-method="' + inMethod + '"] [data-block="' + inBlock + '"]'), inMethod, inBlock);
    else hideMenu();
  });
  document.addEventListener("click", (e) => { if (!e.target.closest(".cell, #menu")) hideMenu(); });
  window.addEventListener("scroll", () => { if (Math.abs(window.scrollY - menuAt) > 30) hideMenu(); }, { passive: true });

  // Pointing at a block lights up the rest of its file on every disk.
  const kin = (name) => document.querySelectorAll(".cell").forEach((c) => c.classList.toggle("kin", !!name && c.dataset.file === name));
  $("disks").addEventListener("pointerover", (e) => { const c = e.target.closest(".cell"); kin(c && c.dataset.file); });
  $("disks").addEventListener("pointerleave", () => kin());

  // Live previews while the Create form or the byte slider is in use.
  const refresh = () => { if (!timer) render(); };
  $("create").addEventListener("focusin", () => { if (!ghostOn) { ghostOn = true; aimOn = false; refresh(); } });
  $("create").addEventListener("focusout", (e) => { if (!$("create").contains(e.relatedTarget) && !(e.relatedTarget && e.relatedTarget.closest(".cell"))) { ghostOn = false; setTimeout(refresh, 150); } });
  $("sizeSlide").addEventListener("input", (e) => { $("create").size.value = e.target.value; ghostOn = true; refresh(); });
  const aim = () => { aimOn = true; ghostOn = false; refresh(); };
  $("offsetSlide").addEventListener("input", (e) => { $("existing").offset.value = e.target.value; aim(); });
  $("existing").offset.addEventListener("input", aim);
  $("existing").addEventListener("focusout", (e) => { if (!$("existing").contains(e.relatedTarget)) { aimOn = false; setTimeout(refresh, 150); } });

  // Drag the new file onto a block (mouse, pen or finger).
  let dragged = false;
  $("chip").addEventListener("pointerdown", (e) => {
    e.preventDefault();
    const chip = $("chip"), ghost = chip.cloneNode(true);
    ghost.removeAttribute("id"); ghost.classList.add("flying");
    chip.parentNode.append(ghost);
    let over = null, at = e;
    const move = (x) => {
      at = x;
      ghost.style.left = x.clientX + "px"; ghost.style.top = x.clientY + "px";
      const hit = document.elementFromPoint(x.clientX, x.clientY), cell = hit && hit.closest(".cell");
      if (over && over !== cell) over.classList.remove("drop");
      over = cell; if (over) over.classList.add("drop");
    };
    // Held near the top or bottom edge, the page scrolls so that any block can be reached.
    const roll = setInterval(() => {
      const step = at.clientY < 120 ? -14 : at.clientY > window.innerHeight - 50 ? 14 : 0;
      if (step) { window.scrollBy(0, step); move(at); }
    }, 16);
    const done = (x) => {
      clearInterval(roll);
      window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", done); window.removeEventListener("pointercancel", done);
      ghost.remove();
      if (!over || x.type === "pointercancel") return;
      over.classList.remove("drop");
      dragged = true; setTimeout(() => { dragged = false; }, 0);
      $("create").at.value = over.dataset.block; $("create").requestSubmit();
    };
    move(e);
    window.addEventListener("pointermove", move); window.addEventListener("pointerup", done); window.addEventListener("pointercancel", done);
  });

  // Swipe the disk sideways to step.
  let touch = null;
  $("disks").addEventListener("touchstart", (e) => { touch = e.touches.length === 1 ? e.touches[0] : null; }, { passive: true });
  $("disks").addEventListener("touchend", (e) => {
    if (!touch || trace) return;
    const dx = e.changedTouches[0].clientX - touch.clientX, dy = e.changedTouches[0].clientY - touch.clientY;
    if (Math.abs(dx) > 60 && Math.abs(dy) < 40) (dx < 0 ? $("next") : $("back")).click();
  }, { passive: true });

  // Keyboard: arrows move between blocks when one is focused, and between steps otherwise.
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") return hideMenu();
    if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key) || !$("disks").offsetParent) return;
    const cell = e.target.closest && e.target.closest(".cell");
    if (cell) {
      const map = cell.parentNode, all = [...map.querySelectorAll(".cell")], row = all.filter((c) => c.offsetTop === all[0].offsetTop).length;
      const to = all[all.indexOf(cell) + { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -row, ArrowDown: row }[e.key]];
      if (to) { e.preventDefault(); hideMenu(); to.focus(); }
    } else if (!/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName) && !trace) {
      if (e.key === "ArrowLeft" && !$("back").disabled) $("back").click();
      if (e.key === "ArrowRight" && !$("next").disabled) $("next").click();
    }
  });

  $("scrub").addEventListener("input", (e) => { stop(); stepAt = Number(e.target.value); render(); });
  $("traceShow").addEventListener("click", () => endTrace(true));
  $("traceCancel").addEventListener("click", () => endTrace(false));
  $("traceOn").addEventListener("change", (e) => { if (e.target.checked) $("predictOn").checked = false; else if (trace) endTrace(false); render(); });
  $("full").hidden = !document.fullscreenEnabled;
  $("full").addEventListener("click", () => { (document.fullscreenElement ? document.exitFullscreen() : $("bench").requestFullscreen()).catch(() => { $("full").hidden = true; }); });
  document.addEventListener("fullscreenchange", () => { $("full").textContent = document.fullscreenElement ? "Leave full screen" : "Full screen"; render(); });
  $("log").addEventListener("click", (e) => {
    if (e.target.dataset.go === undefined) return;
    const i = Number(e.target.dataset.go);
    if (history[i].op.name) selected = history[i].op.name;
    showOp(i, false);
    document.querySelector('[data-go="' + i + '"]').focus({ preventScroll: true });
    $("tabs").scrollIntoView({ block: "start" });
  });
  $("play").addEventListener("click", () => { if (timer) { stop(); render(); } else play(); });
  // A button that has just become disabled loses keyboard focus, so pass it on.
  const move = (to, other) => { stop(); stepAt = to; render(); if (document.activeElement === document.body || document.activeElement.disabled) $(other).focus(); };
  $("back").addEventListener("click", () => move(stepAt - 1, "next"));
  $("next").addEventListener("click", () => move(stepAt + 1, "back"));
  $("end").addEventListener("click", () => move(stepCount() - 1, "back"));
  $("speed").addEventListener("change", () => { const on = !!timer; stop(); if (on && Number($("speed").value)) play(); else render(); });
  $("preset").addEventListener("change", (e) => { const id = e.target.value;
    if (!id) return;
    openCase(id); reveal();
    e.target.value = ""; // so that the same workload can be chosen again
  });
  $("runScript").addEventListener("click", () => {
    try {
      const ops = E.parseWorkload($("script").value);
      if (!ops.length) throw new Error("Type at least one command.");
      if (ops.length > 200) throw new Error("Use at most 200 commands.");
      $("scriptError").textContent = "";
      remember(); runWorkload(ops); save();
      $("tabs").scrollIntoView({ block: "start" });
    } catch (err) { $("scriptError").textContent = err.message; }
  });
  window.addEventListener("resize", () => { document.querySelectorAll(".map svg").forEach((s) => s.remove()); shown().forEach(drawLinks); });

  /* ---------- start ---------- */

  $("config").blockSize.innerHTML = BLOCK_SIZES.map((b) => "<option>" + b + "</option>").join("");
  $("preset").insertAdjacentHTML("beforeend", Object.entries(SCENARIOS).map(([id, s]) => '<option value="' + id + '">' + s.title + "</option>").join(""));
  $("tasks").insertAdjacentHTML("beforeend", Object.entries(SCENARIOS).map(([id, s]) => '<button type="button" data-task="' + id + '" aria-pressed="false">' + s.short + "</button>").join(""));
  $("tasks").addEventListener("click", (e) => { if (e.target.dataset.task) openCase(e.target.dataset.task); });
  fillConfig();
  // Claude's preview and other embedded frames block printing and hide the page address.
  if (window.top !== window) { $("shareRow").hidden = true; $("recordRow").hidden = true; $("recordPanel").hidden = true; }
  const query = new URLSearchParams(location.search), wanted = query.get("load"), shared = query.get("state");
  const dropQuery = () => { try { window.history.replaceState(null, "", location.pathname); } catch (e) { /* not allowed here: harmless */ } };
  if (Object.prototype.hasOwnProperty.call(SCENARIOS, wanted)) {
    restoreSaved();
    openCase(wanted);
    dropQuery(); // a refresh now keeps later work instead of reloading the case
  } else if (shared) {
    const had = restoreSaved() && history.length > 0;
    if (!had) render();
    try {
      const s = JSON.parse(decode(shared));
      E.parseWorkload(s.text);
      remember(); restore(s); save(); dropQuery();
      note("Shared lab state loaded." + (had ? " Undo brings back your earlier work." : ""));
    } catch (e) { error("This shared link is damaged or incomplete, so it could not be opened."); }
  } else if (!restoreSaved()) render();
  if (wanted && !Object.prototype.hasOwnProperty.call(SCENARIOS, wanted)) error("There is no ready-made workload called \u201c" + wanted.slice(0, 20) + "\u201d. Choose one under Run a whole workload.");
})();
