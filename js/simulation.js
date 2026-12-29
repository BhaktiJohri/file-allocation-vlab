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
  // All three disks where they fit side by side; one at a time on a small screen.
  const firstView = () => (window.innerWidth > 900 ? "all" : "contiguous");
  let view = firstView();  // a method name, or "all"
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

  const CHALLENGES = window.CHALLENGES;
  // own: the user's disk from before the challenge, brought back when it closes
  let challenge = { own: null, open: false, level: "beginner", index: 0, score: 0, streak: 0, answer: null, checked: false, hinted: false };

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
  // Keeps the work in this browser, so that a refresh does not lose it. Challenge disks are not kept.
  function save() { if (challenge.own) return; try { localStorage.setItem(STORE, JSON.stringify(snapshot())); } catch (e) { /* storage is blocked: carry on without it */ } }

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
    if (ops.length && E.METHODS.concat("all").includes(s.view)) view = s.view;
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
    if ($("speed").value === "0") $("speed").value = "3500"; // Play was pressed in Step by step
    if (atEnd()) stepAt = 0;
    timer = setInterval(() => { stepAt++; if (atEnd()) stop(); render(); }, Number($("speed").value));
    render();
  }

  /* ---------- drawing ---------- */

  function render() {
    const steps = stepCount();
    stepAt = Math.min(stepAt, Math.max(0, steps - 1));
    $("scrub").max = Math.max(0, steps - 1); $("scrub").value = stepAt; $("scrub").disabled = steps < 2;
    document.querySelector(".player").hidden = !!trace || asking();
    $("trace").hidden = !trace;
    $("tasks").querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.task === task)));
    $("tabs").innerHTML = E.METHODS.concat("all").map((v) =>
      '<button type="button" data-view="' + v + '" aria-pressed="' + (v === view) + '">' + (TITLE[v] || "Compare all") + tabResult(v) + "</button>").join("");
    $("where").textContent = current < 0 ? "No operation yet" : E.describe(history[current].op) + ": step " + (stepAt + 1) + " of " + steps + (history.length > 1 ? " (operation " + (current + 1) + " of " + history.length + ")" : "");
    // Back and Next carry on into the operation before or after this one.
    $("back").disabled = current < 0 || (stepAt === 0 && current === 0);
    $("next").disabled = current < 0 || (atEnd() && current === history.length - 1);
    $("next").classList.toggle("main", !$("next").disabled && !timer);
    $("end").disabled = current < 0 || atEnd();
    $("play").disabled = steps < 2;
    $("start").hidden = history.length > 0 || challenge.open || !!pending || !!trace;
    $("bench").classList.toggle("asking", asking());
    $("comparePanel").hidden = asking(); // it would give the answer away
    $("play").textContent = timer ? "Pause" : atEnd() && steps > 1 ? "Replay" : "Play";
    $("undo").disabled = !past.length;
    $("clear").disabled = !history.length;

    $("disks").className = "disks" + (view === "all" ? " all" : "");
    $("disks").innerHTML = shown().map(diskHtml).join("");
    shown().forEach(drawLinks);
    renderInspect(); renderLogic(); renderWorked(); renderCompare(); renderLog(); renderFiles(); renderPreview();
  }

  // With one disk on show, its tab and the others still give the result of the operation.
  function tabResult(v) {
    if (view === "all" || v === "all" || trace || current < 0 || !atEnd()) return "";
    const r = history[current].results[v];
    return '<small class="st-' + r.status + '">' + resultText(history[current].op, r) + "</small>";
  }

  function frameFor(m) {
    if (trace) {
      const n = trace.at[m], path = trace.path[m];
      const text = !path.length ? "This file is not on this disk." : n === path.length ? "Done: " + n + (n === 1 ? " access." : " accesses.") : "Click block after block, in the order they are read.";
      return { text, files: newest(m).files, hot: n ? [path[n - 1]] : [], seen: path.slice(0, n), count: n, last: false, done: n === path.length };
    }
    if (current < 0) return { text: "The disk is empty. Click a block to create a file, or open a task above.", files: [], hot: [], seen: [], count: null, last: false };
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

  /* ---------- arrows between blocks ----------
     Shown for the selected file: chain links, or index block to data blocks.
     Lines run only in the gaps between blocks, so they never cover a block. Lines that
     would overlap get lanes of their own. Arrows from one index block share a line that
     branches. Every arrow leaves the edge of its block, and ends in a straight run into
     the base of its head, whose tip touches the edge of the target block. */
  const HEAD = 9, HEAD_WIDTH = 8, BEND = 4, LANE = 6;
  const RUN = HEAD + BEND + 4; // from a lane to the block an arrow points at

  function linkPairs(m, file) {
    if (!file) return [];
    if (m === "linked") return file.data.slice(1).map((b, i) => [file.data[i], b]);
    return file.index.slice(1).map((b, i) => [file.index[i], b])
      .concat(file.data.map((b, i) => [file.index[E.indexBlockOf(i, file, cfg)], b]));
  }

  // Decide the route of every arrow. Gap r is the space above row r. This needs only the
  // column positions, so the row gaps can be sized before anything is drawn.
  function planLinks(pairs, cols, centre, half, gapAt, margin) {
    const row = (b) => Math.floor(b / cols), col = (b) => b % cols, nets = new Map(), ports = new Map();
    pairs.forEach(([a, b]) => {
      const side = row(b) > row(a) ? "bottom" : "top", key = a + side; // same row and upwards: leave from the top edge
      if (!nets.has(key)) nets.set(key, { from: a, side, exit: side === "top" ? row(a) : row(a) + 1, ends: [], runs: new Map(), trunk: null });
      nets.get(key).ends.push({ to: b, side: row(b) < row(a) ? "bottom" : "top", gap: row(b) < row(a) ? row(b) + 1 : row(b) });
    });
    const list = [...nets.values()];

    // Where on its block's edge each line starts or ends: the middle, or side by side if there are two.
    const port = (b, side, other, end) => { const k = b + side; if (!ports.has(k)) ports.set(k, { b, side, uses: [] }); ports.get(k).uses.push({ other, end }); };
    list.forEach((n) => {
      port(n.from, n.side, n.ends.reduce((s, e) => s + centre(col(e.to)), 0) / n.ends.length, n);
      n.ends.forEach((e) => port(e.to, e.side, centre(col(n.from)), e));
    });
    ports.forEach((p) => {
      const mid = centre(col(p.b)), far = p.side === "top" ? 1 : -1, two = p.uses.length > 1;
      const rank = (u) => { const d = u.other - mid; return d < 0 ? -1e6 - d * far : d > 0 ? 1e6 - d * far : 0; };
      p.uses.sort((a, b) => rank(a) - rank(b));
      // Lines that start above and below the same gap, in one column, are kept 5 apart or more.
      const facing = ports.get(p.side === "top" ? p.b - cols + "bottom" : p.b + cols + "top");
      const nudge = facing && two === facing.uses.length > 1 ? (p.side === "top" ? -2.5 : 2.5) : 0;
      const step = Math.min(10, half * 1.2 / Math.max(1, p.uses.length - 1));
      p.uses.forEach((u, i) => { u.end.x = mid + nudge + (i - (p.uses.length - 1) / 2) * step; });
    });
    // A block straight above or below gets a straight line, unless that would meet a line beside it.
    list.forEach((n) => {
      const e = n.ends[0];
      if (n.ends.length > 1 || e.gap !== n.exit || col(e.to) !== col(n.from) || row(e.to) === row(n.from)) return;
      const alone = (b, side) => ports.get(b + side).uses.length === 1;
      if (alone(n.from, n.side) && alone(e.to, e.side)) n.x = e.x = centre(col(e.to));
      else if (alone(n.from, n.side)) n.x = e.x;
      else if (alone(e.to, e.side)) e.x = n.x;
    });

    // Rows further away are reached through the narrow gaps between columns, one arrow to a gap.
    // Taking them in row order means a free gap is always found while there are enough.
    const trunks = [];
    list.forEach((n) => {
      n.away = n.ends.filter((e) => e.gap !== n.exit);
      const gaps = n.away.map((e) => e.gap).concat(n.exit);
      n.top = Math.min(...gaps); n.bottom = Math.max(...gaps);
    });
    list.filter((n) => n.away.length).sort((a, b) => a.top - b.top).forEach((n) => {
      const cost = (g) => Math.abs(gapAt(g) - n.x) + n.away.reduce((s, e) => s + Math.abs(gapAt(g) - e.x), 0) / n.away.length +
        (trunks.some((t) => t.g === g && t.top <= n.bottom && t.bottom >= n.top) ? 1e5 : 0);
      let g = 0;
      for (let i = 1; i <= cols + margin * 2; i++) if (cost(i) < cost(g)) g = i;
      trunks.push({ g, top: n.top, bottom: n.bottom }); n.trunk = gapAt(g);
    });
    list.forEach((n) => {
      const reach = (gap, x) => { const r = n.runs.get(gap) || { a: x, b: x, lane: null }; r.a = Math.min(r.a, x); r.b = Math.max(r.b, x); n.runs.set(gap, r); };
      reach(n.exit, n.x);
      if (n.away.length) reach(n.exit, n.trunk);
      n.ends.forEach((e) => { reach(e.gap, e.x); if (e.gap !== n.exit) reach(e.gap, n.trunk); });
    });

    // Lanes: short runs lie next to the blocks and longer ones pass over them.
    const lanes = new Map(), need = new Map();
    const runs = list.flatMap((n) => [...n.runs].map(([gap, r]) => ({ gap, r }))).sort((p, q) => (p.r.b - p.r.a) - (q.r.b - q.r.a));
    runs.forEach(({ gap, r }) => {
      if (!lanes.has(gap)) lanes.set(gap, []);
      if (r.b - r.a < .01) return; // straight
      const taken = lanes.get(gap);
      let k = 0;
      while (taken[k] && taken[k].some((t) => r.a < t.b + 5 && r.b > t.a - 5)) k++;
      (taken[k] = taken[k] || []).push(r); r.lane = k;
    });
    const steps = new Map();
    lanes.forEach((taken, gap) => {
      const extra = Math.max(0, taken.length - 1), up = list.some((n) => n.ends.some((e) => e.gap === gap && e.side === "bottom"));
      steps.set(gap, extra ? Math.max(4, Math.min(LANE, 90 / extra)) : 0);
      need.set(gap, RUN + extra * steps.get(gap) + (gap === 0 ? 4 : up ? RUN : BEND + 4));
    });
    return { list, steps, first: need.get(0) || 0, between: Math.max(0, ...[...need].filter(([gap]) => gap > 0).map(([, h]) => h)) };
  }

  // How many extra paths are needed at the sides because more arrows pass some row than there
  // are gaps between columns. Only long scattered files on a narrow screen need any.
  function sideMargin(pairs, cols) {
    const row = (b) => Math.floor(b / cols), nets = new Map();
    pairs.forEach(([a, b]) => {
      const down = row(b) > row(a), exit = down ? row(a) + 1 : row(a), gap = row(b) < row(a) ? row(b) + 1 : row(b);
      if (gap === exit) return;
      const n = nets.get(a + (down ? "d" : "u")) || { top: exit, bottom: exit };
      n.top = Math.min(n.top, gap); n.bottom = Math.max(n.bottom, gap); nets.set(a + (down ? "d" : "u"), n);
    });
    const spans = [...nets.values()], most = Math.max(0, ...spans.map((n) => spans.filter((t) => t.top <= n.top && t.bottom >= n.top).length));
    return Math.max(0, Math.ceil((most - cols - 1) / 2));
  }

  // An SVG path through the points, with rounded corners.
  function roundedPath(points) {
    const p = points.filter((q, i) => !i || Math.hypot(q[0] - points[i - 1][0], q[1] - points[i - 1][1]) > .01);
    let d = "M" + p[0].join(" ");
    for (let i = 1; i < p.length - 1; i++) {
      const [a, b, c] = [p[i - 1], p[i], p[i + 1]], ab = Math.hypot(b[0] - a[0], b[1] - a[1]), bc = Math.hypot(c[0] - b[0], c[1] - b[1]);
      const r = Math.min(BEND, ab / 2, bc / 2), on = (q, len) => (b[0] + (q[0] - b[0]) * r / len) + " " + (b[1] + (q[1] - b[1]) * r / len);
      d += " L" + on(a, ab) + " Q" + b.join(" ") + " " + on(c, bc);
    }
    return d + " L" + p[p.length - 1].join(" ");
  }

  function drawLinks(m) {
    if (m === "contiguous") return;
    const map = document.querySelector('.disk[data-method="' + m + '"] .map');
    map.classList.remove("has-links"); map.style.padding = map.style.rowGap = "";
    const linksIn = (files) => linkPairs(m, selected && files.find((f) => f.name === selected)), pairs = linksIn(frameFor(m).files);

    // Make room for the finished operation from its first step, so that the disk does not jump while it plays.
    const steps = trace || current < 0 ? [] : history[current].results[m].steps;
    const stages = [pairs, ...[steps[0], steps[steps.length - 1]].filter(Boolean).map((s) => linksIn(s.files))];
    if (!stages.some((list) => list.length)) return;
    map.classList.add("has-links");
    const cells = [...map.querySelectorAll(".cell")], at = (el) => el.getBoundingClientRect(), left = at(map).left;
    const cols = cells.filter((c) => c.offsetTop === cells[0].offsetTop).length;
    const margin = Math.max(...stages.map((list) => sideMargin(list, cols)));
    map.style.paddingInline = margin * LANE + "px";
    const first = cells.slice(0, cols).map(at);
    const space = cols > 1 ? first[1].left - first[0].right : 4;
    const centre = (c) => first[c].left + first[c].width / 2 - left;
    // 0 to cols: beside each column. After that, the extra paths: right, left, right...
    const gapAt = (g) => {
      const extra = g - cols, out = Math.ceil(extra / 2) * LANE;
      if (extra > 0) return (extra % 2 ? first[cols - 1].right + space / 2 + out : first[0].left - space / 2 - out) - left;
      return (g < cols ? first[g].left - space / 2 : first[cols - 1].right + space / 2) - left;
    };
    const rooms = stages.map((list) => planLinks(list, cols, centre, first[0].width / 2, gapAt, margin)), now = rooms[0];
    map.style.paddingTop = Math.max(...rooms.map((r) => r.first)) + "px";
    map.style.rowGap = Math.max(parseFloat(getComputedStyle(map).rowGap) || 16, ...rooms.map((r) => r.between)) + "px";

    const top = at(map).top, edge = (b, side) => at(cells[b])[side] - top;
    const lane = (gap, n) => { const r = n.runs.get(gap); return r.lane === null ? null : at(cells[gap * cols]).top - top - RUN - r.lane * now.steps.get(gap); };
    const arrows = now.list.flatMap((n) => n.ends.map((e) => {
      const y0 = edge(n.from, n.side), tip = edge(e.to, e.side), away = e.side === "top" ? -1 : 1; // which way the line comes from
      const points = [[n.x, y0]], out = lane(n.exit, n);
      if (e.gap === n.exit) { if (out !== null) points.push([n.x, out], [e.x, out]); }
      else { const into = lane(e.gap, n); points.push([n.x, out], [n.trunk, out], [n.trunk, into], [e.x, into]); }
      const base = tip + away * HEAD;
      points.push([e.x, base]);
      return '<g data-from="' + n.from + '" data-to="' + e.to + '"><path class="line" d="' + roundedPath(points) + '"/>' +
        '<path class="head" d="M' + (e.x - HEAD_WIDTH / 2) + " " + base + " L" + (e.x + HEAD_WIDTH / 2) + " " + base + " L" + e.x + " " + tip + ' Z"/></g>';
    }));
    if (arrows.length) map.insertAdjacentHTML("beforeend", '<svg class="links" aria-hidden="true">' + arrows.join("") + "</svg>");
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
    $("workedPanel").hidden = !f || !!pending || asking(); // it would give the answer away
    if (!f || pending || asking()) return;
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

  // The result of one operation on one disk, in a word or two.
  function resultText(op, r) {
    if (r.status !== "ok") return { failed: "Failed", skipped: "Skipped" }[r.status];
    if (r.accesses) return r.accesses + (r.accesses === 1 ? " access" : " accesses");
    return op.type === "create" ? r.need.total + (r.need.total === 1 ? " block" : " blocks") : "Done";
  }

  function renderLog() {
    if (!history.length) { $("log").innerHTML = "<tbody><tr><td>Operations you run are listed here.</td></tr></tbody>"; return; }
    const cell = (h, r) => '<td class="st-' + r.status + '" title="' + r.message + '">' + (r.status === "ok" && h.op.type === "create" ? "Stored, " : "") + resultText(h.op, r) + "</td>";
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
    leaveChallenge();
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

  // Is a question open and still unanswered?
  const asking = () => challenge.open && !challenge.checked;
  const levels = Object.keys(CHALLENGES), titled = (level) => level[0].toUpperCase() + level.slice(1);

  // Fill the disks with the first operations of a ready-made workload.
  function setUp(q, count) {
    cfg = Object.assign({}, E.DEFAULTS, SCENARIOS[q.caseId].cfg, q.cfg);
    fillConfig();
    runWorkload(E.parseWorkload(SCENARIOS[q.caseId].text).slice(0, count));
  }

  function startChallenge(level) {
    if (!challenge.own) challenge.own = { cfg, history, selected, view, past, task };
    Object.assign(challenge, { open: true, level, index: 0, score: 0, streak: 0 });
    $("challengeLevel").value = level;
    $("challengeSetup").open = false;
    ask();
  }

  function ask() {
    const tasks = CHALLENGES[challenge.level], q = tasks[challenge.index];
    Object.assign(challenge, { task: q, answer: null, checked: false, hinted: false });
    task = null; past = []; ghostOn = aimOn = false; view = q.view;
    hideMenu();
    setUp(q, q.before);
    $("challenge").hidden = false;
    $("challengeProgress").textContent = titled(challenge.level) + ": " + (challenge.index + 1) + " of " + tasks.length;
    $("challengePrompt").textContent = q.prompt;
    $("challengeOptions").innerHTML = q.options.map((o) => '<button type="button" aria-pressed="false" data-challenge-answer="' + o + '">' + o + "</button>").join("");
    $("challengeHintText").textContent = q.hint;
    $("challengeHintText").hidden = $("challengeFeedback").hidden = true;
    $("challengeHint").hidden = $("challengeCheck").hidden = false;
    $("challengeHint").disabled = false;
    $("challengeCheck").disabled = true;
    $("challengeNext").hidden = true;
    showScore();
    $("challenge").scrollIntoView({ block: "start" });
    $("challengePrompt").focus({ preventScroll: true });
  }

  function showScore() {
    $("challengeScore").textContent = challenge.score;
    $("challengeStreak").textContent = challenge.streak;
  }
  function feedback(kind, text) {
    $("challengeFeedback").className = "challenge-feedback " + kind;
    $("challengeFeedback").textContent = text;
    $("challengeFeedback").hidden = false;
  }

  // Mark the answer, then run the operation in question so that its steps show why.
  function checkAnswer() {
    const q = challenge.task, right = challenge.answer === q.answer, points = challenge.hinted ? 5 : 10;
    const until = (q.until || q.show) + 1, runs = until > q.before;
    challenge.checked = true;
    challenge.score = right ? challenge.score + points : Math.max(0, challenge.score - 2);
    challenge.streak = right ? challenge.streak + 1 : 0;
    showScore();
    $("challengeOptions").querySelectorAll("button").forEach((b) => {
      b.disabled = true;
      if (b.dataset.challengeAnswer === q.answer) b.classList.add("correct");
      else if (b.dataset.challengeAnswer === challenge.answer) b.classList.add("incorrect");
    });
    feedback(right ? "correct" : "incorrect", (right ? "Correct, +" + points + " points. " : "Not quite. The answer is " + q.answer + ". ") + q.explanation +
      (runs ? " The operation has now run: step through it below." : " The comparison table below shows it too."));
    $("challengeHintText").hidden = $("challengeHint").hidden = $("challengeCheck").hidden = true;
    const next = challenge.index + 1 < CHALLENGES[challenge.level].length;
    $("challengeNext").textContent = next ? "Next question" : "See my score";
    $("challengeNext").hidden = false;
    setUp(q, Math.max(q.before, until));
    selected = history[q.show].op.name;
    showOp(q.show, !runs);
    $("challengeNext").focus({ preventScroll: true });
  }

  function finishChallenge() {
    const next = levels[levels.indexOf(challenge.level) + 1], most = CHALLENGES[challenge.level].length * 10;
    challenge.index = CHALLENGES[challenge.level].length;
    $("challengeProgress").textContent = titled(challenge.level) + ": finished";
    $("challengePrompt").textContent = "You scored " + challenge.score + " of " + most + " points.";
    $("challengeOptions").innerHTML = "";
    $("challengeFeedback").hidden = true;
    $("challengeNext").textContent = next ? "Go to " + next : "Start again at beginner";
    $("challengePrompt").focus({ preventScroll: true });
  }

  // Put the user's own disk back exactly as it was before the challenge.
  function leaveChallenge() {
    const own = challenge.own;
    challenge.own = challenge.task = null; challenge.open = false;
    $("challenge").hidden = true;
    if (!own) return;
    closePrediction();
    ({ cfg, history, selected, view, past, task } = own);
    fillConfig();
    $("create").elements.name.value = nextName();
    showOp(history.length - 1, true);
    save();
  }

  $("challengeStart").addEventListener("click", () => startChallenge($("challengeLevel").value));
  $("challengeOptions").addEventListener("click", (e) => {
    const button = e.target.closest("[data-challenge-answer]");
    if (!button || challenge.checked) return;
    challenge.answer = button.dataset.challengeAnswer;
    $("challengeOptions").querySelectorAll("button").forEach((b) => { b.classList.toggle("selected", b === button); b.setAttribute("aria-pressed", String(b === button)); });
    $("challengeCheck").disabled = false;
  });
  $("challengeHint").addEventListener("click", () => {
    challenge.hinted = true;
    $("challengeHintText").hidden = false;
    $("challengeHint").disabled = true;
  });
  $("challengeCheck").addEventListener("click", () => { if (challenge.answer && !challenge.checked) checkAnswer(); });
  $("challengeNext").addEventListener("click", () => {
    const tasks = CHALLENGES[challenge.level];
    if (challenge.index >= tasks.length) return startChallenge(levels[levels.indexOf(challenge.level) + 1] || levels[0]);
    challenge.index++;
    if (challenge.index === tasks.length) finishChallenge(); else ask();
  });
  $("challengeClose").addEventListener("click", () => { leaveChallenge(); $("challengeSetup").querySelector("summary").focus({ preventScroll: true }); });

  /* ---------- first visit ---------- */

  $("startExample").addEventListener("click", () => {
    openCase("tc1");
    view = firstView(); selected = history[0].op.name;
    showOp(0, false); save();
    $("tabs").scrollIntoView({ block: "nearest" });
    $("next").focus({ preventScroll: true });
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
    leaveChallenge();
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
    const tab = e.target.closest("[data-view]"), v = tab && tab.dataset.view;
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
    // The menu acts on the finished operation. If this block still looks different, finish first.
    const about = (files) => { const x = ownersOf(files)[inBlock]; return x ? x.file.name + x.role + x.i : ""; };
    if (about(frameFor(inMethod).files) !== about(newest(inMethod).files)) finishSteps();
    picked = { method: inMethod, block: inBlock };
    const o = ownersOf(frameFor(picked.method).files)[picked.block];
    if (o) selected = o.file.name;
    render();
    document.querySelector('.disk[data-method="' + picked.method + '"] [data-block="' + picked.block + '"]').focus({ preventScroll: true });
    // Actions apply to the newest state, so offer them only when that is what is shown.
    if (current === history.length - 1) openMenu(document.querySelector('.disk[data-method="' + inMethod + '"] [data-block="' + inBlock + '"]'), inMethod, inBlock);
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
  // Go to the result of the newest operation; an older one from the history stays as it is.
  function finishSteps() { if (current === history.length - 1) { stop(); stepAt = Math.max(0, stepCount() - 1); } }
  $("create").addEventListener("focusin", () => { if (!ghostOn) { ghostOn = true; aimOn = false; refresh(); } });
  $("create").addEventListener("focusout", (e) => { if (!$("create").contains(e.relatedTarget) && !(e.relatedTarget && e.relatedTarget.closest(".cell"))) { ghostOn = false; setTimeout(refresh, 150); } });
  $("sizeSlide").addEventListener("input", (e) => { $("create").size.value = e.target.value; ghostOn = true; finishSteps(); refresh(); });
  const aim = () => { aimOn = true; ghostOn = false; finishSteps(); refresh(); };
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
  const move = (to, other) => {
    stop();
    if (to < 0) { goTo(current - 1); stepAt = stepCount() - 1; }
    else if (to >= stepCount()) { goTo(current + 1); stepAt = 0; }
    else stepAt = to;
    render(); if (document.activeElement === document.body || document.activeElement.disabled) $(other).focus();
  };
  const goTo = (i) => { current = i; picked = null; if (history[i].op.name) selected = history[i].op.name; };
  $("back").addEventListener("click", () => move(stepAt - 1, "next"));
  $("next").addEventListener("click", () => { move(stepAt + 1, "back"); if (challenge.open) $("tabs").scrollIntoView({ block: "start" }); });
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
      leaveChallenge(); remember(); runWorkload(ops); save();
      $("tabs").scrollIntoView({ block: "start" });
    } catch (err) { $("scriptError").textContent = err.message; }
  });
  // Redraw the arrows whenever the disk changes width: window size, menu, full screen, scroll bar.
  let diskWidth = 0;
  new ResizeObserver(() => {
    const w = $("disks").clientWidth;
    if (!w || w === diskWidth) return;
    diskWidth = w;
    document.querySelectorAll(".map svg").forEach((s) => s.remove());
    shown().forEach(drawLinks);
  }).observe($("disks"));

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
