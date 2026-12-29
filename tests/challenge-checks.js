/* Works out the answer to every Guided Challenge question with the engine and compares it
   with the answer in data/challenges.js, so a wrong answer cannot go unnoticed. */
module.exports = function (E, scenarios, challenges) {
  const last = (r) => r.results[r.results.length - 1];
  const start = (all) => "Block " + last(all.contiguous).file.data[0];
  const solve = {
    "random-contiguous": (all) => String(last(all.contiguous).accesses),
    "who-stores-f": (all) => {
      const ok = E.METHODS.filter((m) => last(all[m]).status === "ok").join();
      return { "linked": "Linked only", "linked,indexed": "Linked and indexed", "contiguous,linked,indexed": "All three" }[ok] || ok;
    },
    "first-fit": start,
    "best-fit": start,
    "random-chained": (all) => String(last(all.indexed).accesses),
    "move-cost": (all) => String(last(all.contiguous).accesses),
    "sequential-chained": (all) => String(last(all.indexed).accesses),
    "external": (all) => (all.contiguous.metrics.external * 100).toFixed(1) + "%",
    "linked-upkeep": (all, t) => String(all.linked.results.slice(t.before).reduce((s, r) => s + r.accesses, 0))
  };
  const out = [];
  Object.entries(challenges).forEach(([level, tasks]) => tasks.forEach((t) => {
    const s = scenarios[t.caseId], cfg = Object.assign({}, E.DEFAULTS, s.cfg, t.cfg);
    const ops = E.parseWorkload(s.text).slice(0, Math.max(t.before - 1, t.show, t.until || 0) + 1), all = {};
    E.METHODS.forEach((m) => { all[m] = E.runAll(ops, m, cfg); });
    const actual = solve[t.id] ? solve[t.id](all, t) : "no check written for this question";
    out.push({ group: "Guided Challenge answers", label: level + ": " + t.id, expected: t.answer, actual, ok: actual === t.answer && t.options.filter((o) => o === t.answer).length === 1 });
  }));
  return out;
};
