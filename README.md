# File Allocation Methods: Virtual Lab

Problem 9. An interactive lab that simulates creating, growing, reading and deleting files with **contiguous**, **linked** and **indexed** allocation, and compares the three on the same workload.

Live demo: <https://file-allocation-vlab-2t3k.vercel.app/>

Developed equally by Bhakti Johri and B. Apaar Rao, Dayalbagh Educational Institute, Agra.

## Run it

There is nothing to install or build. It is plain HTML, CSS and JavaScript.

- **Quickest:** open `index.html` in a browser.
- **With a local server:** run `python3 -m http.server 8000` in this folder, then open <http://localhost:8000>.

## Run the tests

Needs Node.js 14 or later.

```
node tests/run-tests.js
```

This compares the simulator with hand-calculated values for five test cases, the FAT option and chosen start blocks, then checks general rules (such as "no block belongs to two files") on 36,000 random operations.

## What the lab contains

| Page | Purpose |
| --- | --- |
| `index.html`, `objective.html` | Aim and learning objectives |
| `theory.html` | The three methods, formulas and counting assumptions |
| `pretest.html` | Five-question self-check before the experiment |
| `procedure.html` | How to use the simulator, and six guided experiments |
| `simulation.html` | The simulator |
| `analysis.html` | Live charts: read cost, overhead, and an ageing-disk test |
| `practice.html` | Unlimited self-marking problems with full working |
| `posttest.html` | Five-question self-check after the experiment |
| `validation.html` | Runs all the checks live in the browser |
| `assignment.html` | Six written questions with answers |
| `references.html`, `contributors.html`, `feedback.html` | Sources, authors, rating and feedback |

## Source code

| File | Purpose |
| --- | --- |
| `js/engine.js` | Allocation, access counting and metrics. No page code |
| `js/simulation.js` | Simulator interface: disk map, step player, tables |
| `js/analysis.js` | The three charts |
| `js/practice.js` | Problem generator and marking |
| `js/quiz.js` | Shows and marks both quizzes |
| `js/layout.js` | Header, section list and footer for every page |
| `data/scenarios.js` | Ready-made workloads, including the five test cases |
| `data/challenges.js` | Guided Challenge questions, answers and hints |
| `data/pretest.js`, `data/posttest.js` | Quiz questions, answers and explanations |
| `tests/checks.js`, `tests/run-tests.js` | Automated checks, shared with the Validation Tool |
| `tests/challenge-checks.js` | Works out every challenge answer again with the engine |
| `docs/` | Project report |

## Simulator features

- Create, grow, read, delete and compact files on three disks at once, one step at a time
- Guided Challenge at three levels: predict a result, then watch the operation run to see why, with hints and points
- Choose the hole-fitting rule, the free-block rule, or your own start block
- Keep linked pointers in each block or in a FAT held in memory
- Predict each result before it runs, and have the prediction marked
- See every formula worked out with the selected file's numbers
- Click a block to create, read, grow or delete there; drag a new file onto the disk
- Preview a file on the disk while choosing its size, and find any byte with a slider
- Trace a read yourself by clicking the blocks in order
- Works on phones, tablets, laptops and large screens, by touch, mouse or keyboard
- Undo anything, copy a link to the exact state, or print a lab record

## Counting assumptions

One block read is one access. Head movement is reported separately. Moving a block costs two accesses. Growing and deleting also count the pointer or index blocks that must be read or written. The directory and free list are in memory. Nothing is cached between operations. During one sequential read, the current index block stays in memory. The theory page lists all of them.

## Saved work

The simulator keeps your current workload in the browser's local storage, so a refresh does not lose it. Nothing is sent anywhere, unless you choose to post feedback on GitHub.
