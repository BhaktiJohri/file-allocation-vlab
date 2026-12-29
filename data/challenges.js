/*
 * Guided Challenge questions. Each one is asked before its operation has run, so the
 * answer is not on the screen. Checking the answer then runs the operation.
 *   caseId  ready-made workload from scenarios.js     cfg   settings to change, if any
 *   before  operations run before the question        show  operation shown with the answer
 *   until   last operation run with the answer (same as show if left out)
 *   view    disk to show: a method name, or "all"
 * tests/challenge-checks.js works every answer out again with the engine.
 */
(function (root) {
  const challenges = {
    beginner: [
      { id: "random-contiguous", caseId: "tc1", before: 3, show: 3, view: "contiguous",
        prompt: "How many block accesses will contiguous allocation need to read byte 1800 of file A?",
        options: ["1", "4", "5"], answer: "1",
        hint: "The directory gives the start block. Can the file system work out where byte 1800 is without reading anything else?",
        explanation: "1800 / 512 is between 3 and 4, so the byte is in logical block 3. Its place is start + 3, so that block is read directly: 1 access." },
      { id: "who-stores-f", caseId: "tc2", before: 7, show: 7, view: "all",
        prompt: "B and D have been deleted. Which methods can now store file F, which needs 4 data blocks?",
        options: ["Linked only", "Linked and indexed", "All three"], answer: "Linked and indexed",
        hint: "Count the free blocks on each disk. Which method also needs its free blocks to be next to each other?",
        explanation: "Linked can use any 4 free blocks, and indexed any 5 (4 data and 1 index). Contiguous has 7 free blocks, but its largest hole is only 3, so it fails." },
      { id: "first-fit", caseId: "tc4", before: 6, show: 6, view: "contiguous",
        prompt: "File E needs 3 blocks. With first fit, at which block will contiguous allocation start it?",
        options: ["Block 0", "Block 7", "Block 11"], answer: "Block 0",
        hint: "First fit takes the first hole, counting from block 0, that is long enough.",
        explanation: "The hole at blocks 0 to 5 is the first one with room for 3 blocks, so E starts at block 0." }
    ],
    intermediate: [
      { id: "random-chained", caseId: "tc3", before: 2, show: 2, view: "indexed",
        prompt: "Blocks are 32 bytes, so one index block holds 8 pointers. How many accesses will indexed allocation need to read byte 400?",
        options: ["2", "3", "13"], answer: "3",
        hint: "400 / 32 puts the byte in logical block 12. Each chained index block lists 7 data blocks and then points to the next index block. Which index block lists block 12?",
        explanation: "The first index block lists logical blocks 0 to 6 and the second lists 7 to 13. So 2 index blocks are read, then the data block: 2 + 1 = 3 accesses." },
      { id: "best-fit", caseId: "tc4", cfg: { fit: "best" }, before: 6, show: 6, view: "contiguous",
        prompt: "File E needs 3 blocks. With best fit, at which block will contiguous allocation start it?",
        options: ["Block 0", "Block 7", "Block 11"], answer: "Block 7",
        hint: "Best fit takes the smallest hole that is long enough. Compare the lengths of the three holes.",
        explanation: "The holes have 6, 3 and 13 blocks. The 3-block hole at block 7 is the smallest that fits, and it leaves nothing over." },
      { id: "move-cost", caseId: "tc5", before: 2, show: 2, view: "contiguous",
        prompt: "File A has 2 blocks and must grow by 1000 bytes, but B is right after it. How many extra accesses will contiguous allocation need to move A?",
        options: ["0", "4", "8"], answer: "4",
        hint: "Every old block of A is read once and written once in its new place. How many old blocks are there?",
        explanation: "A has 2 old blocks, each read once and written once: 2 \u00d7 2 = 4. A has 4 blocks only after growing, and writing its new data is not counted." }
    ],
    advanced: [
      { id: "sequential-chained", caseId: "tc3", before: 1, show: 1, view: "indexed",
        prompt: "File A has 16 data blocks and chained index blocks. How many accesses will indexed allocation need to read all of A?",
        options: ["16", "18", "19"], answer: "19",
        hint: "Every data block and every index block is read once. Count the index blocks on the disk.",
        explanation: "3 index blocks and 16 data blocks are each read once: 3 + 16 = 19 accesses." },
      { id: "external", caseId: "tc2", before: 7, show: 6, view: "contiguous",
        prompt: "B and D have been deleted. What is the external fragmentation of the contiguous disk?",
        options: ["42.9%", "57.1%", "100%"], answer: "57.1%",
        hint: "External fragmentation = 1 \u2212 (largest hole / total free blocks). Count both on the disk.",
        explanation: "There are 7 free blocks and the largest hole has 3, so 1 \u2212 3/7 = 57.1%." },
      { id: "linked-upkeep", caseId: "tc5", before: 2, show: 2, until: 3, view: "linked",
        prompt: "A will grow by 1000 bytes, then B by 500. Both need new blocks. How many extra accesses will linked allocation need in total?",
        options: ["2", "4", "8"], answer: "4",
        hint: "To add a block to a chain, the old last block is read and its new pointer is written.",
        explanation: "Each time a file grows, its old last block is read once and written once: 2 accesses. Two files grow, so 2 \u00d7 2 = 4." }
    ]
  };
  if (typeof module === "object" && module.exports) module.exports = challenges;
  else root.CHALLENGES = challenges;
})(typeof self !== "undefined" ? self : this);
