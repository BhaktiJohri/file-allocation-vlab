/* analysis.js - draws the three charts on the Analysis page from engine.js. */
(function () {
  "use strict";
  const E = window.Engine, $ = (id) => document.getElementById(id);
  const NAME = { contiguous: "Contiguous", linked: "Linked", indexed: "Indexed" };
  const COLOUR = { contiguous: "#1f6fa8", linked: "#e0600a", indexed: "#1f8f5f" };
  const num = (n) => n.toLocaleString("en-IN", { maximumFractionDigits: 1 });
  const charts = {};
  let seed = 11;

  function niceTop(v) {
    const p = Math.pow(10, Math.floor(Math.log10(v)));
    return [1, 2, 4, 6, 8, 10].map((k) => k * p).find((k) => k >= v);
  }

  /* One line per method. c = { xs, series: { method: [y] }, xName, yName, unit } */
  function draw(id, c) {
    charts[id] = c;
    const box = $(id), W = box.clientWidth, H = 300;
    if (!W) return; // page not visible yet
    const L = 48, R = W - 92, T = 26, B = H - 40, last = c.xs.length - 1;
    const x0 = c.xs[0], x1 = c.xs[last], top = niceTop(Math.max(4, ...E.METHODS.flatMap((m) => c.series[m])));
    const X = (v) => L + ((v - x0) / (x1 - x0 || 1)) * (R - L), Y = (v) => B - (v / top) * (B - T);
    let svg = '<text x="0" y="12">' + c.yName + "</text>";
    for (let i = 0; i <= 4; i++) {
      const v = (top * i) / 4;
      svg += '<line x1="' + L + '" x2="' + R + '" y1="' + Y(v) + '" y2="' + Y(v) + '" stroke="' + (i ? "#e3e8ec" : "#8795a1") + '"/><text x="' + (L - 8) + '" y="' + (Y(v) + 4) + '" text-anchor="end">' + num(v) + "</text>";
    }
    const ticks = Math.min(last, W < 520 ? 3 : 6);
    for (let i = 0; i <= ticks; i++) { const v = c.xs[Math.round((last * i) / ticks)]; svg += '<text x="' + X(v) + '" y="' + (B + 18) + '" text-anchor="middle">' + num(v) + "</text>"; }
    svg += '<text x="' + (L + R) / 2 + '" y="' + (H - 2) + '" text-anchor="middle">' + c.xName + "</text>";
    E.METHODS.forEach((m) => {
      svg += '<path fill="none" stroke="' + COLOUR[m] + '" stroke-width="2" stroke-linejoin="round" d="' + c.xs.map((x, i) => (i ? "L" : "M") + X(x).toFixed(1) + " " + Y(c.series[m][i]).toFixed(1)).join("") + '"/>';
    });
    // Name each line at its right end, pushed apart when the ends are close.
    const ends = E.METHODS.map((m) => ({ m, y: Y(c.series[m][last]) })).sort((a, b) => b.y - a.y);
    ends.forEach((e, i) => { e.t = i ? Math.min(e.y, ends[i - 1].t - 16) : e.y; });
    ends.forEach((e) => { svg += '<circle cx="' + R + '" cy="' + e.y + '" r="4" fill="' + COLOUR[e.m] + '" stroke="#fff" stroke-width="2"/><text class="end" x="' + (R + 9) + '" y="' + (e.t + 4) + '">' + NAME[e.m] + "</text>"; });
    box.innerHTML = '<svg role="img" aria-label="' + c.yName + " against " + c.xName + ' for three methods; numbers are in the table below"><g>' + svg + '</g><g class="cursor"></g></svg><div class="tip" hidden></div><ul class="legend">' +
      E.METHODS.map((m) => '<li><i class="key" style="border-color:' + COLOUR[m] + '"></i>' + NAME[m] + "</li>").join("") + "</ul>";
    const el = box.firstChild, tip = box.querySelector(".tip"), cur = box.querySelector(".cursor");
    el.onpointermove = (e) => {
      const at = e.clientX - el.getBoundingClientRect().left;
      let i = 0;
      c.xs.forEach((x, k) => { if (Math.abs(X(x) - at) < Math.abs(X(c.xs[i]) - at)) i = k; });
      const px = X(c.xs[i]);
      cur.innerHTML = '<line x1="' + px + '" x2="' + px + '" y1="' + T + '" y2="' + B + '" stroke="#566573"/>' + E.METHODS.map((m) => '<circle cx="' + px + '" cy="' + Y(c.series[m][i]) + '" r="4.5" fill="' + COLOUR[m] + '" stroke="#fff" stroke-width="2"/>').join("");
      tip.hidden = false;
      tip.innerHTML = "<b>" + c.xName + ": " + num(c.xs[i]) + "</b><br>" + E.METHODS.map((m) => '<i class="key" style="border-color:' + COLOUR[m] + '"></i>' + NAME[m] + ": " + num(c.series[m][i]) + c.unit).join("<br>");
      tip.style.left = (px > W / 2 ? px - tip.offsetWidth - 12 : px + 12) + "px";
    };
    el.onpointerleave = () => { tip.hidden = true; cur.innerHTML = ""; };
    const pick = c.xs.map((_, i) => i).filter((i) => i % Math.ceil(c.xs.length / 12) === 0 || i === last);
    $(id + "-table").innerHTML = "<thead><tr><th>" + c.xName + "</th>" + E.METHODS.map((m) => "<th>" + NAME[m] + "</th>").join("") + "</tr></thead><tbody>" +
      pick.map((i) => "<tr><td>" + num(c.xs[i]) + "</td>" + E.METHODS.map((m) => "<td>" + num(c.series[m][i]) + c.unit + "</td>").join("") + "</tr>").join("") + "</tbody>";
  }

  const perMethod = (f) => Object.fromEntries(E.METHODS.map((m) => [m, f(m)]));
  const times = (n) => n + (n === 1 ? " access" : " accesses");

  function formulas() {
    const cfg = Object.assign({}, E.DEFAULTS, { blockSize: Number($("an-block").value), pointerSize: Number($("an-pointer").value) });
    const blocks = Number($("an-size").value), size = blocks * cfg.blockSize;
    $("an-size-out").textContent = blocks + (blocks === 1 ? " block" : " blocks") + " (" + num(size) + " bytes)";

    const n = Math.max(2, Math.min(size, 120));
    const xs = Array.from({ length: n }, (_, i) => Math.round((i * (size - 1)) / (n - 1)));
    const cost = perMethod((m) => xs.map((x) => E.readCost(size, x, m, cfg)));
    draw("an-cost", { xs, series: cost, xName: "Byte offset being read", yName: "Block accesses", unit: "" });
    const end = perMethod((m) => cost[m][n - 1]);
    $("an-cost-say").textContent = "Reading the last byte takes " + times(end.linked) + " with linked allocation, " + end.indexed + " with indexed and 1 with contiguous.";

    const fx = Array.from({ length: 40 }, (_, i) => i + 1);
    const share = perMethod((m) => fx.map((b) => { const q = E.need(b * cfg.blockSize, m, cfg); return (100 * q.overhead) / (q.total * cfg.blockSize); }));
    draw("an-over", { xs: fx, series: share, xName: "File size (blocks of data)", yName: "Overhead (% of blocks used)", unit: "%" });
    $("an-over-say").textContent = "For a 1-block file, half the space used by indexed allocation is index. At 40 blocks it is " + num(share.indexed[39]) + "%, against a steady " + num(share.linked[39]) + "% for linked.";
  }

  function ageing() {
    const cfg = Object.assign({}, E.DEFAULTS, { blocks: 128 }), fill = Number($("an-fill").value), count = Number($("an-ops").value);
    $("an-fill-out").textContent = fill + "%"; $("an-ops-out").textContent = count;
    const ops = E.randomWorkload(count, fill / 100, cfg, seed);
    const runs = perMethod((m) => E.runAll(ops, m, cfg));
    const every = Math.ceil(count / 100), xs = [0];
    for (let i = every; i <= count; i += every) xs.push(i);
    draw("an-age", { xs, series: perMethod((m) => xs.map((x) => (x ? runs[m].results[x - 1].state.failed : 0))), xName: "Operations", yName: "Failed creates (running total)", unit: "" });
    const made = ops.filter((o) => o.type === "create").length;
    let holes = 0;
    runs.contiguous.results.forEach((r, i) => { if (r.status === "failed" && E.freeBlocks(r.state, cfg).length >= r.need.total) holes++; });
    $("an-age-say").textContent = "Of " + made + " create requests, contiguous rejected " + runs.contiguous.state.failed + ", linked " + runs.linked.state.failed + " and indexed " + runs.indexed.state.failed + ". " +
      (runs.contiguous.state.failed ? "For contiguous, " + holes + " of the " + runs.contiguous.state.failed + " had enough free blocks, just not together." : "Raise the target fill to see failures appear.");
  }

  ["an-block", "an-pointer", "an-size"].forEach((id) => $(id).addEventListener("input", formulas));
  ["an-fill", "an-ops"].forEach((id) => $(id).addEventListener("input", ageing));
  $("an-again").addEventListener("click", () => { seed = 1 + Math.floor(Math.random() * 1e6); ageing(); });
  let width = 0;
  new ResizeObserver(() => { const w = $("an-cost").clientWidth; if (w && w !== width) { width = w; Object.keys(charts).forEach((id) => draw(id, charts[id])); } }).observe($("an-cost"));
  formulas(); ageing();
})();
