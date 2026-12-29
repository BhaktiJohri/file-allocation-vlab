/* Run with:  node tests/run-tests.js */
const E = require("../js/engine.js"), scenarios = require("../data/scenarios.js");
const results = require("./checks.js")(E, scenarios);
const challenge = require("./challenge-checks.js")(E, scenarios, require("../data/challenges.js"));
let group = "";
results.concat(challenge).forEach((r) => {
  if (r.group !== group) { group = r.group; console.log("\n" + group); }
  console.log(r.ok ? "  PASS  " + r.label + " = " + JSON.stringify(r.actual)
                   : "  FAIL  " + r.label + ": expected " + JSON.stringify(r.expected) + ", got " + JSON.stringify(r.actual));
});
const failures = (list) => list.filter((r) => !r.ok).length;
const failed = failures(results), wrong = failures(challenge);
console.log("\n" + (results.length - failed) + " passed, " + failed + " failed");
console.log("Guided Challenge: " + (challenge.length - wrong) + " answers right, " + wrong + " wrong");
process.exit(failed || wrong ? 1 : 0);
