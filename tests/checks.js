/*
 * The checks shared by "node tests/run-tests.js" and the Validation Tool page.
 * Expected numbers were worked out by hand (see the verification document),
 * not copied from the program's output.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.runChecks = factory();
})(typeof self !== "undefined" ? self : this, function () {
return function runChecks(E, S) {
const results = [];
let group = "";
function check(label, actual, expected) {
  results.push({ group, label, actual, expected, ok: JSON.stringify(actual) === JSON.stringify(expected) });
}
function run(id, extra) {
  const cfg = Object.assign({}, E.DEFAULTS, S[id].cfg, extra);
  const ops = E.parseWorkload(S[id].text);
  return Object.fromEntries(E.METHODS.map((m) => [m, E.runAll(ops, m, cfg)]));
}
const file = (r, name) => r.state.files.find((f) => f.name === name);
const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
const pct = (x) => Math.round(x * 1000) / 10;

group = "TC1: Basic allocation and access (N=32, B=512, P=4)";
let r = run("tc1");
check("contiguous A blocks", file(r.contiguous, "A").data, range(0, 3));
check("contiguous B blocks", file(r.contiguous, "B").data, range(4, 6));
check("linked A blocks", file(r.linked, "A").data, range(0, 4));
check("linked B blocks", file(r.linked, "B").data, range(5, 7));
check("indexed A index", file(r.indexed, "A").index, [0]);
check("indexed A blocks", file(r.indexed, "A").data, range(1, 4));
check("indexed B index", file(r.indexed, "B").index, [5]);
check("indexed B blocks", file(r.indexed, "B").data, range(6, 8));
check("sequential A accesses C/L/I", E.METHODS.map((m) => r[m].results[2].accesses), [4, 5, 5]);
check("random byte 1800 accesses C/L/I", E.METHODS.map((m) => r[m].results[3].accesses), [1, 4, 2]);
check("overhead bytes C/L/I", E.METHODS.map((m) => r[m].metrics.overhead), [0, 32, 1024]);
check("internal fragmentation C/L/I", E.METHODS.map((m) => r[m].metrics.slack), [236, 716, 236]);
check("head movement C/L/I", E.METHODS.map((m) => r[m].metrics.travel), [3, 11, 12]);

group = "TC2: External fragmentation (N=20, B=512, P=4)";
r = run("tc2");
const status = (m) => r[m].results.map((x) => x.status);
check("contiguous create E, F", [status("contiguous")[4], status("contiguous")[7]], ["ok", "failed"]);
check("linked create E, F", [status("linked")[4], status("linked")[7]], ["ok", "ok"]);
check("indexed create E, F", [status("indexed")[4], status("indexed")[7]], ["failed", "ok"]);
check("contiguous free / largest hole", [r.contiguous.metrics.free, r.contiguous.metrics.largestHole], [7, 3]);
check("contiguous external fragmentation %", pct(r.contiguous.metrics.external), 57.1);
check("linked F blocks", file(r.linked, "F").data, [4, 5, 6, 11]);
check("indexed F index", file(r.indexed, "F").index, [5]);
check("indexed F blocks", file(r.indexed, "F").data, [6, 7, 8, 14]);
check("overhead bytes C/L/I", E.METHODS.map((m) => r[m].metrics.overhead), [0, 68, 1536]);
check("internal fragmentation C/L/I", E.METHODS.map((m) => r[m].metrics.slack), [156, 136, 144]);
check("extra accesses for deleting B and D C/L/I", E.METHODS.map((m) => r[m].metrics.upkeep), [0, 3, 2]);

group = "TC3: Chained index blocks (N=64, B=32, P=4)";
r = run("tc3");
check("data blocks C/L/I", E.METHODS.map((m) => r[m].metrics.data), [16, 18, 16]);
check("index blocks", file(r.indexed, "A").index, [0, 1, 2]);
check("sequential accesses C/L/I", E.METHODS.map((m) => r[m].results[1].accesses), [16, 18, 19]);
check("random byte 400 accesses C/L/I", E.METHODS.map((m) => r[m].results[2].accesses), [1, 15, 3]);
check("random byte 400 block C/L/I", E.METHODS.map((m) => r[m].results[2].target), [12, 14, 15]);
check("overhead bytes C/L/I", E.METHODS.map((m) => r[m].metrics.overhead), [0, 72, 96]);
check("internal fragmentation C/L/I", E.METHODS.map((m) => r[m].metrics.slack), [12, 4, 12]);

group = "TC4: Fit strategies (N=24, B=512, contiguous)";
check("first fit places E at", file(run("tc4", { fit: "first" }).contiguous, "E").data, range(0, 2));
check("best fit places E at", file(run("tc4", { fit: "best" }).contiguous, "E").data, range(7, 9));
check("worst fit places E at", file(run("tc4", { fit: "worst" }).contiguous, "E").data, range(11, 13));

group = "TC5: Growing files (N=16, B=512, P=4)";
r = run("tc5");
check("contiguous A, B after growing", [file(r.contiguous, "A").data, file(r.contiguous, "B").data], [range(4, 7), range(8, 10)]);
check("linked A, B after growing", [file(r.linked, "A").data, file(r.linked, "B").data], [[0, 1, 4, 5], [2, 3, 6]]);
check("indexed A, B data after growing", [file(r.indexed, "A").data, file(r.indexed, "B").data], [[1, 2, 6, 7], [4, 5, 8]]);
check("extra accesses for growing C/L/I", E.METHODS.map((m) => r[m].metrics.upkeep), [8, 4, 4]);
check("sequential A accesses C/L/I", E.METHODS.map((m) => r[m].results[4].accesses), [4, 4, 5]);
check("head movement C/L/I", E.METHODS.map((m) => r[m].metrics.travel), [7, 5, 7]);

group = "Growing a file whose index is already chained (N=64, B=32, P=4)";
{
  const cfg = Object.assign({}, E.DEFAULTS, S.tc3.cfg), ops = E.parseWorkload("create A 500\nappend A 300");
  const g = E.METHODS.map((m) => E.runAll(ops, m, cfg));
  check("index blocks after growing", g[2].metrics.index, 4);
  check("extra accesses C/L/I (indexed: 3 reads + 2 writes)", g.map((x) => x.metrics.upkeep), [0, 2, 5]);
}

group = "FAT option on the TC1 workload (pointers in a table in memory)";
r = run("tc1", { linkedPointers: "fat" });
check("linked A, B blocks", [file(r.linked, "A").data, file(r.linked, "B").data], [range(0, 3), range(4, 6)]);
check("sequential and random accesses", [r.linked.results[2].accesses, r.linked.results[3].accesses], [4, 1]);
check("overhead (32 entries x 4) and internal fragmentation", [r.linked.metrics.overhead, r.linked.metrics.slack], [128, 236]);

group = "Choosing the start block (N=16, B=512, P=4)";
{
  const cfg = Object.assign({}, E.DEFAULTS, { blocks: 16 }), ops = E.parseWorkload("create A 1000 at 5\ncreate B 1000 at 6\ncreate C 1000 at 15");
  const g = Object.fromEntries(E.METHODS.map((m) => [m, E.runAll(ops, m, cfg)]));
  check("contiguous A; B and C refused", [file(g.contiguous, "A").data, g.contiguous.results[1].status, g.contiguous.results[2].status], [[5, 6], "failed", "failed"]);
  check("linked A, B, C", ["A", "B", "C"].map((n) => file(g.linked, n).data), [[5, 0], [6, 1], [15, 2]]);
  check("indexed A, B, C index then data", ["A", "B", "C"].map((n) => file(g.indexed, n).index.concat(file(g.indexed, n).data)), [[5, 0, 1], [6, 2, 3], [15, 4, 7]]);
}

group = "Workload text is checked strictly";
{
  const refused = (t) => { try { E.parseWorkload(t); return false; } catch (e) { return true; } };
  check("bad lines refused", ["create A 0x10", "create A 1e3", "create A 100 extra", "create A 0", "read A -1", "delete", "foo A", "compact now", "create A 10 at", "create A 10 at x", "create A 10 in 5"].map(refused), Array(11).fill(true));
  check("good lines accepted", E.parseWorkload("create A 10 # note\n\nSEQ A\ncompact").length, 3);
}

group = "Compaction after TC2";
{
  const cfg = Object.assign({}, E.DEFAULTS, S.tc2.cfg);
  const c = E.runAll(E.parseWorkload(S.tc2.text + "\ncompact\ncreate F 2000"), "contiguous", cfg);
  check("compaction cost (9 blocks x 2)", c.results[8].accesses, 18);
  check("F then fits at", file(c, "F").data, range(13, 16));
}

group = "Random workloads: rules that must always hold";
{
  let seed = 42, checked = 0, broken = 0;
  const rnd = (n) => { seed = (seed * 48271) % 2147483647; return seed % n; };
  const pick = (a) => a[rnd(a.length)];
  for (let t = 0; t < 400; t++) {
    const cfg = { blocks: 8 + rnd(121), blockSize: pick([16, 32, 64, 512]), pointerSize: pick([2, 4, 8]), fit: pick(["first", "best", "worst"]), placement: pick(["lowest", "scattered"]), indexCached: rnd(2) === 1, linkedPointers: pick(["block", "fat"]) };
    for (const m of E.METHODS) {
      let st = E.newState();
      for (let k = 0; k < 30; k++) {
        const name = "F" + rnd(8), type = pick(["create", "create", "append", "delete", "seq", "read", "compact"]);
        const before = st;
        const offset = rnd(400);
        const res = E.apply(st, { type, name, size: 1 + rnd(cfg.blocks * cfg.blockSize / 3 | 0), offset, at: rnd(4) ? undefined : rnd(cfg.blocks + 2) }, m, cfg);
        st = res.state; checked++;
        const all = st.files.flatMap((f) => f.index.concat(f.data)), x = E.metrics(st, m, cfg);
        const ok = new Set(all).size === all.length && all.every((b) => b >= 0 && b < cfg.blocks)   // no block owned twice
          && all.length === x.used && x.used + x.free === cfg.blocks
          && x.used * cfg.blockSize === x.fileBytes + x.overhead - x.table + x.slack                           // every byte accounted for
          && x.slack >= 0
          && (type !== "read" || res.status !== "ok" || res.accesses === E.readCost(st.files.find((f) => f.name === name).size, offset, m, cfg))
          && st.files.every((f) => { const q = E.need(f.size, m, cfg); return f.data.length === q.data && f.index.length === q.index; })
          && (m !== "contiguous" || st.files.every((f) => f.data.every((b, i) => b === f.data[0] + i)))
          && (res.status !== "failed" || st.files === before.files);                                // failure changes nothing
        if (!ok) broken++;
      }
    }
  }
  check("rule violations in " + checked + " random operations", broken, 0);
}

return results;
};
});
