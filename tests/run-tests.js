/* Run with:  node tests/run-tests.js */
const results = require("./checks.js")(require("../js/engine.js"), require("../data/scenarios.js"));
let group = "";
results.forEach((r) => {
  if (r.group !== group) { group = r.group; console.log("\n" + group); }
  console.log(r.ok ? "  PASS  " + r.label + " = " + JSON.stringify(r.actual)
                   : "  FAIL  " + r.label + ": expected " + JSON.stringify(r.expected) + ", got " + JSON.stringify(r.actual));
});
const failed = results.filter((r) => !r.ok).length;
console.log("\n" + (results.length - failed) + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
