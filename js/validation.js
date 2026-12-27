/* Runs tests/checks.js in the browser and lists every result. */
(function () {
  const $ = (id) => document.getElementById(id);
  const show = (v) => JSON.stringify(v).replace(/"/g, "").replace(/,/g, ", ").replace(/&/g, "&amp;").replace(/</g, "&lt;");
  $("runChecks").addEventListener("click", () => {
    $("checkScore").textContent = "Running\u2026";
    setTimeout(() => { // let the message appear before the long check starts
      const results = window.runChecks(window.Engine, window.SCENARIOS), good = results.filter((r) => r.ok).length;
      $("checkScore").textContent = good + " of " + results.length + " checks passed.";
      $("checks").innerHTML = [...new Set(results.map((r) => r.group))].map((g) => '<section class="panel"><h2>' + g + '</h2><div class="scroll"><table><thead><tr><th>Check</th><th>By hand</th><th>Simulator</th><th>Result</th></tr></thead><tbody>' +
        results.filter((r) => r.group === g).map((r) => "<tr><td>" + r.label + "</td><td>" + show(r.expected) + "</td><td>" + show(r.actual) + '</td><td class="st-' + (r.ok ? "ok" : "failed") + '">' + (r.ok ? "Pass" : "Fail") + "</td></tr>").join("") + "</tbody></table></div></section>").join("");
    }, 30);
  });
})();
