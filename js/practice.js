/* practice.js - makes endless problems. engine.js supplies the answers. */
(function () {
  "use strict";
  const E = window.Engine, $ = (id) => document.getElementById(id);
  const NAME = { contiguous: "Contiguous", linked: "Linked", indexed: "Indexed" };
  const between = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
  const pick = (a) => a[between(0, a.length - 1)];
  let problem, marked = false, right = 0, tried = 0;

  const blocksText = (m, p) => {
    const q = p.q[m], per = m === "linked" ? "(" + p.cfg.blockSize + " \u2212 " + p.cfg.pointerSize + ")" : p.cfg.blockSize;
    return "\u2308" + p.size + " / " + per + "\u2309 = " + q.data + " data blocks";
  };
  const indexText = (p) => {
    const q = p.q.indexed, e = E.entriesPerIndex(p.cfg);
    return "An index block holds " + p.cfg.blockSize + " / " + p.cfg.pointerSize + " = " + e + " pointers, so " +
      (q.index === 1 ? "1 index block is enough" : "\u2308(" + q.data + " \u2212 1) / (" + e + " \u2212 1)\u2309 = " + q.index + " index blocks are needed");
  };

  const TOPICS = {
    blocks: { title: "Blocks needed", ask: () => "How many blocks does the file use in total, including any index blocks?",
      answer: (m, p) => p.q[m].total,
      why: (m, p) => blocksText(m, p) + (m === "indexed" ? ". " + indexText(p) + ". Total " + p.q[m].total + "." : ".") },
    random: { title: "Random read", ask: (p) => "How many block accesses are needed to read byte " + p.offset + "? Only the directory is in memory.",
      answer: (m, p) => E.readCost(p.size, p.offset, m, p.cfg),
      why: (m, p) => {
        const per = E.payload(m, p.cfg), i = Math.floor(p.offset / per), a = "Logical block \u230a" + p.offset + " / " + per + "\u230b = " + i + ". ";
        if (m === "contiguous") return a + "Its address is start + " + i + ", so 1 access.";
        if (m === "linked") return a + (i ? (i === 1 ? "Read block 0 for its pointer" : "Read blocks 0 to " + (i - 1) + " for their pointers") + ", then block " + i + ": " + (i + 1) + "." : "It is the first block, so 1 access.");
        const c = E.readCost(p.size, p.offset, m, p.cfg);
        return a + "Its pointer is in index block " + (c - 2) + " (counting from 0). Read " + (c - 1) + " index + 1 data = " + c + ".";
      } },
    seq: { title: "Sequential read", ask: () => "How many block accesses are needed to read the whole file in order? The current index block stays in memory.",
      answer: (m, p) => p.q[m].total,
      why: (m, p) => blocksText(m, p) + (m === "indexed" ? ", plus " + p.q[m].index + " index: " + p.q[m].total + "." : ", one access each.") },
    overhead: { title: "Storage overhead", ask: () => "How many bytes go to pointers or index blocks?",
      answer: (m, p) => p.q[m].overhead,
      why: (m, p) => m === "contiguous" ? "No pointers are stored in blocks, so 0." : m === "linked" ? blocksText(m, p) + " \u00d7 " + p.cfg.pointerSize + " bytes = " + p.q[m].overhead + "." : blocksText(m, p) + ". " + indexText(p) + ". " + p.q[m].index + " \u00d7 " + p.cfg.blockSize + " = " + p.q[m].overhead + "." },
    slack: { title: "Internal fragmentation", ask: () => "How many bytes are left unused in the last data block?",
      answer: (m, p) => p.q[m].slack,
      why: (m, p) => blocksText(m, p) + ". " + p.q[m].data + " \u00d7 " + E.payload(m, p.cfg) + " \u2212 " + p.size + " = " + p.q[m].slack + "." }
  };

  function fresh() {
    const chosen = $("pr-topic").value, topic = TOPICS[chosen] || TOPICS[pick(Object.keys(TOPICS))];
    const cfg = Object.assign({}, E.DEFAULTS, { blockSize: pick([32, 64, 128, 256, 512]), pointerSize: pick([2, 4]) });
    const size = between(cfg.blockSize + 1, cfg.blockSize * 14);
    problem = { topic, cfg, size, offset: between(0, size - 1), q: Object.fromEntries(E.METHODS.map((m) => [m, E.need(size, m, cfg)])) };
    marked = false;
    $("pr-question").innerHTML = "A disk has <b>" + cfg.blockSize + "-byte</b> blocks and <b>" + cfg.pointerSize + "-byte</b> pointers. A file is <b>" + size + " bytes</b> long.<br>" + topic.ask(problem);
    E.METHODS.forEach((m) => { $("pr-" + m).value = ""; $("pr-" + m).parentNode.className = ""; });
    $("pr-result").textContent = ""; $("pr-working").innerHTML = "";
  }
  function working() {
    $("pr-working").innerHTML = E.METHODS.map((m) => "<li><b>" + NAME[m] + ": " + problem.topic.answer(m, problem) + ".</b> " + problem.topic.why(m, problem) + "</li>").join("");
  }
  const score = () => { $("pr-score").textContent = tried ? "Solved on the first try: " + right + " of " + tried + "." : ""; };

  $("pr-form").addEventListener("submit", (e) => {
    e.preventDefault();
    if (E.METHODS.some((m) => $("pr-" + m).value === "")) { $("pr-result").textContent = "Fill in all three answers first."; return; }
    const good = E.METHODS.filter((m) => {
      const ok = Number($("pr-" + m).value) === problem.topic.answer(m, problem);
      $("pr-" + m).parentNode.className = ok ? "right" : "wrong";
      return ok;
    });
    if (!marked) { marked = true; tried++; if (good.length === 3) right++; score(); }
    if (good.length === 3) { $("pr-result").textContent = "All three correct."; working(); }
    else $("pr-result").textContent = good.length + " of 3 correct. Check " + E.METHODS.filter((m) => !good.includes(m)).map((m) => NAME[m].toLowerCase()).join(" and ") + " again, or show the working.";
  });
  $("pr-show").addEventListener("click", () => { if (!marked) { marked = true; tried++; score(); } working(); });
  $("pr-new").addEventListener("click", () => { fresh(); $("pr-contiguous").focus(); });
  $("pr-topic").innerHTML = '<option value="">Mixed</option>' + Object.entries(TOPICS).map(([k, t]) => '<option value="' + k + '">' + t.title + "</option>").join("");
  $("pr-topic").addEventListener("change", fresh);
  fresh();
})();
