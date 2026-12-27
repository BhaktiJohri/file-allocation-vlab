/* Ready-made workloads. TC1 to TC5 are the hand-verified test cases. */
(function (root) {
  const scenarios = {
    tc1: { short: "TC1 Basic access", title: "TC1: Basic allocation and access", cfg: { blocks: 32, blockSize: 512, pointerSize: 4 },
      text: "create A 2048\ncreate B 1300\nseq A\nread A 1800" },
    tc2: { short: "TC2 Fragmentation", title: "TC2: External fragmentation", cfg: { blocks: 20, blockSize: 512, pointerSize: 4 },
      text: "create A 2000\ncreate B 1500\ncreate C 2000\ncreate D 1000\ncreate E 2500\ndelete B\ndelete D\ncreate F 2000" },
    tc3: { short: "TC3 Chained index", title: "TC3: Chained index blocks", cfg: { blocks: 64, blockSize: 32, pointerSize: 4 },
      text: "create A 500\nseq A\nread A 400" },
    tc4: { short: "TC4 Choosing a hole", title: "TC4: First, best and worst fit", cfg: { blocks: 24, blockSize: 512, pointerSize: 4 },
      text: "create A 3072\ncreate B 512\ncreate C 1536\ncreate D 512\ndelete A\ndelete C\ncreate E 1536" },
    tc5: { short: "TC5 Growing files", title: "TC5: Growing files", cfg: { blocks: 16, blockSize: 512, pointerSize: 4 },
      text: "create A 1000\ncreate B 1000\nappend A 1000\nappend B 500\nseq A" },
    scattered: { short: "Scattered links", title: "Scattered blocks: see the links", cfg: { blocks: 32, blockSize: 512, pointerSize: 4, placement: "scattered" },
      text: "create A 2500\ncreate B 1500\ncreate C 3000\nread C 2800" }
  };
  if (typeof module === "object" && module.exports) module.exports = scenarios;
  else root.SCENARIOS = scenarios;
})(typeof self !== "undefined" ? self : this);
