/*
 * engine.js - file allocation engine (no DOM code).
 *
 * The same three functions drive the web page and tests/run-tests.js:
 *   need(size, method, cfg)            -> how many blocks a file needs
 *   apply(state, op, method, cfg)      -> new state + status + step-by-step trace
 *   metrics(state, method, cfg)        -> fragmentation, overhead, access totals
 *
 * State is never changed in place, so every earlier state can be shown again.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Engine = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const METHODS = ["contiguous", "linked", "indexed"];
  const DEFAULTS = {
    blocks: 32,          // N: number of disk blocks
    blockSize: 512,      // B: bytes per block
    pointerSize: 4,      // P: bytes per block pointer
    fit: "first",        // contiguous hole choice: first | best | worst
    placement: "lowest", // linked/indexed free-block choice: lowest | scattered
    linkedPointers: "block", // linked: pointer in each "block", or all in a "fat" held in memory
    indexCached: false   // true: index blocks already in memory when reading
  };
  const SEED = 7;

  const newState = () => ({ files: [], reads: 0, upkeep: 0, failed: 0, head: 0, travel: 0, seed: SEED });
  const plural = (n, word) => n + " " + word + (n === 1 ? "" : "s");

  /* ---------- size calculations ---------- */

  // A file allocation table (FAT) keeps every pointer in one table, so blocks hold only data.
  const usesFat = (method, cfg) => method === "linked" && cfg.linkedPointers === "fat";

  const payload = (method, cfg) =>
    method === "linked" && !usesFat(method, cfg) ? cfg.blockSize - cfg.pointerSize : cfg.blockSize;

  const entriesPerIndex = (cfg) => Math.floor(cfg.blockSize / cfg.pointerSize);

  // Index blocks are chained: every index block except the last gives up one
  // entry to point at the next. k blocks hold k(E-1)+1 data pointers.
  function indexBlocksFor(n, cfg) {
    const E = entriesPerIndex(cfg);
    return n <= E ? 1 : Math.ceil((n - 1) / (E - 1));
  }

  function need(size, method, cfg) {
    const perBlock = payload(method, cfg);
    const data = Math.ceil(size / perBlock);
    const index = method === "indexed" ? indexBlocksFor(data, cfg) : 0;
    let overhead = 0;
    if (method === "linked" && !usesFat(method, cfg)) overhead = data * cfg.pointerSize;
    if (method === "indexed") overhead = index * cfg.blockSize;
    return { perBlock, data, index, total: data + index, overhead, slack: data * perBlock - size };
  }

  // Which index block (0, 1, 2...) holds the pointer to logical block i?
  function indexBlockOf(i, file, cfg) {
    return Math.min(Math.floor(i / (entriesPerIndex(cfg) - 1)), file.index.length - 1);
  }

  // Accesses for a random read, straight from the formulas (used by the charts).
  function readCost(size, offset, method, cfg) {
    const i = Math.floor(offset / payload(method, cfg));
    if (method === "contiguous" || usesFat(method, cfg)) return 1;
    if (method === "linked") return i + 1;
    if (cfg.indexCached) return 1;
    const k = need(size, method, cfg).index;
    return Math.min(Math.floor(i / (entriesPerIndex(cfg) - 1)), k - 1) + 2;
  }

  /* ---------- free space ---------- */

  function freeBlocks(state, cfg) {
    const used = new Set();
    state.files.forEach((f) => { f.data.forEach((b) => used.add(b)); f.index.forEach((b) => used.add(b)); });
    const free = [];
    for (let b = 0; b < cfg.blocks; b++) if (!used.has(b)) free.push(b);
    return free;
  }

  function holes(state, cfg) {
    const out = [];
    freeBlocks(state, cfg).forEach((b) => {
      const last = out[out.length - 1];
      if (last && last.start + last.length === b) last.length++;
      else out.push({ start: b, length: 1 });
    });
    return out;
  }

  function chooseHole(list, n, fit) {
    const ok = list.filter((h) => h.length >= n);
    if (!ok.length) return null;
    if (fit === "best") return ok.reduce((a, h) => (h.length < a.length ? h : a));
    if (fit === "worst") return ok.reduce((a, h) => (h.length > a.length ? h : a));
    return ok[0];
  }

  // Take `count` free blocks, lowest-numbered first or scattered.
  // "Scattered" uses a fixed-seed generator so that runs can be repeated exactly.
  // `first` is a block the user chose to start with, if any.
  function takeBlocks(free, count, seed, placement, first) {
    const pool = free.filter((b) => b !== first), taken = first === undefined ? [] : [first];
    while (taken.length < count) {
      let at = 0;
      if (placement === "scattered") { seed = (seed * 16807) % 2147483647; at = seed % pool.length; }
      taken.push(pool.splice(at, 1)[0]);
    }
    return { taken, seed };
  }

  /* ---------- operations ---------- */

  function apply(state, op, method, cfg) {
    const run = { create, append, delete: remove, seq: readAll, read: readAt, compact }[op.type];
    if (!run) throw new Error("Unknown operation: " + op.type);
    return run(state, op, method, cfg);
  }

  // Every step carries the files to draw, the blocks being touched now (hot),
  // blocks already read (seen) and the running access count.
  const step = (text, files, extra) => Object.assign({ text, files, hot: [], seen: [], count: null }, extra);

  const finish = (state, status, message, steps, extra) =>
    Object.assign({ state, status, message, steps, accesses: 0 }, extra);

  function skip(state, message) {
    return finish(state, "skipped", message, [step(message, state.files)]);
  }

  function create(state, op, method, cfg) {
    if (state.files.some((f) => f.name === op.name))
      return skip(state, "File " + op.name + " already exists on this disk.");

    const q = need(op.size, method, cfg);
    const free = freeBlocks(state, cfg);
    const steps = [];
    let sizing = "Blocks needed: ceil(" + op.size + " / " + q.perBlock + ") = " + q.data;
    if (usesFat(method, cfg)) sizing += ". Pointers go in the FAT, so blocks hold only data.";
    else if (method === "linked") sizing += ". Each block gives " + cfg.pointerSize + " bytes to its pointer.";
    else if (method === "indexed") sizing += " data + " + q.index + " index = " + q.total + ".";
    else sizing += ", and they must be consecutive.";
    steps.push(step(sizing, state.files));

    const fail = (message) => {
      steps.push(step(message, state.files, { hot: free }));
      return finish(Object.assign({}, state, { failed: state.failed + 1 }), "failed", message, steps, { need: q });
    };

    const file = { name: op.name, size: op.size, data: [], index: [] };
    const partial = (data, index) => state.files.concat([Object.assign({}, file, { data, index })]);
    let seed = state.seed;

    if (op.at !== undefined) {
      if (op.at >= cfg.blocks) return fail("Failed: block " + op.at + " does not exist. The last block is " + (cfg.blocks - 1) + ".");
      if (!free.includes(op.at)) return fail("Failed: block " + op.at + ", chosen as the " + (method === "indexed" ? "index" : "start") + " block, is already in use.");
    }

    if (method === "contiguous" && op.at !== undefined) {
      const run = Array.from({ length: q.data }, (_, i) => op.at + i), blocked = run.find((b) => !free.includes(b));
      steps.push(step("Check blocks " + op.at + "\u2013" + (op.at + q.data - 1) + ", starting at the block you chose.", state.files, { hot: run.filter((b) => b < cfg.blocks) }));
      if (blocked !== undefined) return fail("Failed: " + (blocked >= cfg.blocks ? "the file would run past the end of the disk." : "block " + blocked + " is in use, so " + q.data + " blocks in a row from block " + op.at + " are not free."));
      file.data = run;
      steps.push(step("Mark them used. Directory stores start = " + op.at + ", length = " + q.data + ".", state.files.concat([file]), { hot: run }));
    } else if (method === "contiguous") {
      const list = holes(state, cfg);
      const largest = list.reduce((m, h) => Math.max(m, h.length), 0);
      const shown = list.length
        ? list.map((h) => h.start + "\u2013" + (h.start + h.length - 1) + " (" + h.length + ")").join(", ")
        : "none";
      steps.push(step("Scan the free holes: " + shown + ".", state.files, { hot: free }));
      const hole = chooseHole(list, q.data, cfg.fit);
      if (!hole) {
        return fail(free.length >= q.data
          ? "Failed: " + plural(free.length, "block") + " free, but the largest hole is " + largest + " and " + q.data + " in a row are needed. This is external fragmentation."
          : "Failed: needs " + plural(q.data, "block") + " but only " + free.length + " free.");
      }
      file.data = Array.from({ length: q.data }, (_, i) => hole.start + i);
      steps.push(step(cfg.fit[0].toUpperCase() + cfg.fit.slice(1) + " fit picks the hole at block " + hole.start + " (length " + hole.length + ").",
        state.files, { hot: file.data }));
      steps.push(step("Mark blocks " + file.data[0] + "\u2013" + file.data[q.data - 1] + " used. Directory stores start = " + hole.start + ", length = " + q.data + ".",
        state.files.concat([file]), { hot: file.data }));
    } else {
      if (free.length < q.total)
        return fail("Failed: needs " + plural(q.total, "block") + (method === "indexed" ? " including " + q.index + " index" : "") + " but only " + free.length + " free.");
      const got = takeBlocks(free, q.total, state.seed, cfg.placement, op.at);
      seed = got.seed;
      file.index = got.taken.slice(0, q.index);
      file.data = got.taken.slice(q.index);

      if (method === "indexed") {
        steps.push(step("Take block " + file.index.join(", ") + " as index. Directory stores index block = " + file.index[0] + ".",
          partial([], file.index), { hot: file.index }));
      }
      file.data.forEach((b, i) => {
        let text;
        if (method === "linked") {
          text = i === 0 ? "Take block " + b + ". Directory stores start = " + b + "."
                         : "Take block " + b + " and write " + (usesFat(method, cfg) ? "FAT entry " : "pointer ") + file.data[i - 1] + " \u2192 " + b + ".";
          if (i === file.data.length - 1) text += " Block " + b + " is last, so its " + (usesFat(method, cfg) ? "entry" : "pointer") + " is \u22121.";
        } else {
          text = "Take block " + b + " and write its number into the index entry for logical block " + i + ".";
        }
        steps.push(step(text, partial(file.data.slice(0, i + 1), file.index), { hot: [b] }));
      });
    }

    const next = Object.assign({}, state, { files: state.files.concat([file]), seed });
    return finish(next, "ok", "File " + op.name + " stored in " + plural(q.total, "block") + ".", steps, { need: q, file });
  }

  // Growing a file. Linked and indexed files take any free blocks. A contiguous
  // file needs the blocks right after it; otherwise the whole file must move.
  // Writing the new data costs the same everywhere, so only the extra work is counted:
  //   contiguous  read and write every old block if the file moves
  //   linked      read the old last block and write it back with its new pointer
  //   indexed     read the index chain, write its last block, write any new index block
  function append(state, op, method, cfg) {
    const old = state.files.find((f) => f.name === op.name);
    if (!old) return skip(state, "File " + op.name + " is not on this disk.");
    const size = old.size + op.size;
    const q0 = need(old.size, method, cfg), q = need(size, method, cfg);
    const extra = q.data - q0.data, extraIndex = q.index - q0.index;
    const free = freeBlocks(state, cfg);
    const put = (change) => state.files.map((f) => (f === old ? Object.assign({}, f, change) : f));
    const steps = [step(op.name + " grows from " + old.size + " to " + size + " bytes: " + q0.data + " \u2192 ceil(" + size + " / " + q.perBlock + ") = " + q.data + " data blocks" +
      (extraIndex ? ", and " + plural(extraIndex, "more index block") : "") + ".", state.files, { hot: old.data.slice(-1) })];
    const done = (change, message, cost, more) => {
      if (cost) steps[steps.length - 1].count = cost;
      return finish(Object.assign({}, state, { files: put(change), upkeep: state.upkeep + cost }, more), "ok", message, steps, { need: q, accesses: cost });
    };
    const fail = (message) => {
      steps.push(step(message, state.files, { hot: free }));
      return finish(Object.assign({}, state, { failed: state.failed + 1 }), "failed", message, steps, { need: q });
    };

    if (extra === 0) {
      steps.push(step("The new bytes fit in the unused space of the last block.", put({ size }), { hot: old.data.slice(-1) }));
      return done({ size }, "No new block needed.", 0);
    }

    if (method === "contiguous") {
      const after = Array.from({ length: extra }, (_, i) => old.data[old.data.length - 1] + 1 + i);
      if (after.every((b) => free.includes(b))) {
        const data = old.data.concat(after);
        steps.push(step("The next " + plural(extra, "block") + " after the file " + (extra === 1 ? "is" : "are") + " free, so it grows in place.", put({ size, data }), { hot: after }));
        return done({ size, data }, "Length in the directory is now " + q.data + ".", 0);
      }
      const blocked = after.find((b) => !free.includes(b));
      steps.push(step((blocked >= cfg.blocks ? "The file is at the end of the disk" : "Block " + blocked + ", needed next, is taken") + ", so it must move to a hole of " + q.data + " blocks.", state.files, { hot: after.filter((b) => b < cfg.blocks) }));
      const hole = chooseHole(holes(state, cfg), q.data, cfg.fit);
      if (!hole) return fail("Failed: no hole of " + q.data + " blocks for the larger file, although " + free.length + " blocks are free.");
      const data = Array.from({ length: q.data }, (_, i) => hole.start + i), cost = old.data.length * 2;
      steps.push(step("Copy " + plural(old.data.length, "block") + " to block " + hole.start + " and free the old ones: " + cost + " accesses.", put({ size, data }), { hot: data }));
      return done({ size, data }, "Moved to block " + hole.start + ".", cost);
    }

    if (free.length < extra + extraIndex) return fail("Failed: needs " + plural(extra + extraIndex, "more block") + " but only " + free.length + " free.");
    const got = takeBlocks(free, extra + extraIndex, state.seed, cfg.placement);
    const index = old.index.concat(got.taken.slice(0, extraIndex)), added = got.taken.slice(extraIndex);
    let data = old.data;
    if (extraIndex) steps.push(step("Chain index block " + got.taken.slice(0, extraIndex).join(", ") + " to the existing index.", put({ index }), { hot: got.taken.slice(0, extraIndex) }));
    added.forEach((b) => {
      const text = method === "linked" ? "Take block " + b + " and change the old last " + (usesFat(method, cfg) ? "FAT entry: " : "pointer: ") + data[data.length - 1] + " \u2192 " + b + "."
                                       : "Take block " + b + " and add it to the index as logical block " + data.length + ".";
      data = data.concat(b);
      steps.push(step(text, put({ index, data, size: Math.min(size, data.length * q.perBlock) }), { hot: [b] }));
    });
    const indexReads = cfg.indexCached ? 0 : old.index.length;
    const cost = usesFat(method, cfg) ? 0 : method === "linked" ? 2 : indexReads + 1 + extraIndex;
    const why = usesFat(method, cfg) ? "none, because the FAT is in memory." : method === "linked" ? "1 read and 1 write to change the old last pointer."
      : plural(indexReads, "index read") + " and " + plural(1 + extraIndex, "index write") + ".";
    return done({ size, index, data }, "Added " + plural(extra + extraIndex, "block") + " without moving the file. Extra cost: " + why, cost, { seed: got.seed });
  }

  // The directory and free list are in memory. A linked file's blocks are found by
  // reading its chain (the directory already knows the last one); an indexed file's
  // by reading its index blocks.
  function remove(state, op, method, cfg) {
    const file = state.files.find((f) => f.name === op.name);
    if (!file) return skip(state, "File " + op.name + " is not on this disk.");
    const all = file.index.concat(file.data);
    const rest = state.files.filter((f) => f !== file);
    const how = {
      contiguous: "Directory gives start " + file.data[0] + " and length " + file.data.length + ".",
      linked: usesFat(method, cfg) ? "Follow the chain in the FAT, in memory: " + file.data.join(" \u2192 ") + "." : file.data.length > 1 ? "Read each block to find the next: " + file.data.join(" \u2192 ") + ". The directory already gives the last one." : "The directory gives its only block, " + file.data[0] + ".",
      indexed: (cfg.indexCached ? "Use index block " : "Read index block ") + file.index.join(", ") + " to find data blocks " + file.data.join(", ") + "."
    }[method];
    const cost = { contiguous: 0, linked: usesFat(method, cfg) ? 0 : file.data.length - 1, indexed: cfg.indexCached ? 0 : file.index.length }[method];
    const done = "Freed " + plural(all.length, "block") + " and removed " + op.name + " from the directory.";
    return finish(Object.assign({}, state, { files: rest, upkeep: state.upkeep + cost }), "ok", done,
      [step(how, state.files, { hot: all, count: cost || null }), step(done, rest, { hot: all, count: cost || null })], { accesses: cost });
  }

  // Shared by sequential and random access: visit blocks in order, one access each.
  function visit(state, file, plan, intro, summary) {
    const steps = [step(intro, state.files, { count: 0 })];
    const seen = [];
    plan.forEach((p, i) => {
      steps.push(step("Access " + (i + 1) + ": " + p.text, state.files, { hot: [p.block], seen: seen.slice(), count: i + 1 }));
      seen.push(p.block);
    });
    let head = state.head, travel = 0;
    plan.forEach((p) => { travel += Math.abs(p.block - head); head = p.block; });
    const text = summary + plan.length + " block access" + (plan.length === 1 ? "" : "es") + ".";
    return finish(Object.assign({}, state, { reads: state.reads + plan.length, head, travel: state.travel + travel }), "ok", text, steps,
      { accesses: plan.length, travel, path: plan.map((p) => p.block) });
  }

  function readAll(state, op, method, cfg) {
    const file = state.files.find((f) => f.name === op.name);
    if (!file) return skip(state, "File " + op.name + " is not on this disk.");
    const plan = [];
    let loaded = -1;
    file.data.forEach((b, i) => {
      if (method === "indexed" && !cfg.indexCached) {
        const j = indexBlockOf(i, file, cfg);
        if (j !== loaded) { plan.push({ block: file.index[j], text: "read index block " + file.index[j] + " and keep it for this scan." }); loaded = j; }
      }
      plan.push({ block: b, text: "read block " + b + " (logical " + i + ")." });
    });
    return visit(state, file, plan, "Read all of " + op.name + " from first block to last. The directory entry is already in memory.",
      "Sequential read of " + op.name + ": ");
  }

  function readAt(state, op, method, cfg) {
    const file = state.files.find((f) => f.name === op.name);
    if (!file) return skip(state, "File " + op.name + " is not on this disk.");
    if (op.offset >= file.size) return skip(state, "Byte " + op.offset + " is past the end of " + op.name + " (" + file.size + " bytes).");
    const per = payload(method, cfg), i = Math.floor(op.offset / per), target = file.data[i];
    const plan = [];
    let intro = "Byte " + op.offset + " is in logical block floor(" + op.offset + " / " + per + ") = " + i + ". ";
    if (method === "contiguous") {
      intro += "Physical block = start + " + i + " = " + target + ".";
    } else if (usesFat(method, cfg)) {
      intro += "Follow the chain in the FAT, which is in memory: " + file.data.slice(0, i + 1).join(" \u2192 ") + ".";
    } else if (method === "linked") {
      intro += "Its address is only known by walking the chain from the start.";
      for (let k = 0; k < i; k++) plan.push({ block: file.data[k], text: "read block " + file.data[k] + " only to get its pointer, " + file.data[k + 1] + "." });
    } else if (cfg.indexCached) {
      intro += "The index is already in memory and gives block " + target + ".";
    } else {
      const last = indexBlockOf(i, file, cfg);
      intro += "Look it up in the index.";
      for (let k = 0; k <= last; k++) plan.push({ block: file.index[k],
        text: "read index block " + file.index[k] + (k < last ? " to get the next index block, " + file.index[k + 1] + "." : ", which gives block " + target + ".") });
    }
    plan.push({ block: target, text: "read block " + target + ", which holds byte " + op.offset + "." });
    return Object.assign(visit(state, file, plan, intro, "Random read of " + op.name + " at byte " + op.offset + ": "), { logical: i, target });
  }

  // Compaction slides contiguous files down to block 0, closing every hole.
  function compact(state, op, method) {
    if (method !== "contiguous") return skip(state, "Not needed: any free block can be used, so holes do no harm.");
    let files = state.files.slice(), at = 0, moved = 0;
    const steps = [step("Slide files towards block 0 in disk order.", files)];
    files.slice().sort((a, b) => a.data[0] - b.data[0]).forEach((f) => {
      if (f.data[0] !== at) {
        const data = f.data.map((_, i) => at + i);
        files = files.map((g) => (g.name === f.name ? Object.assign({}, g, { data }) : g));
        moved += data.length;
        steps.push(step("Move " + f.name + " from block " + f.data[0] + " to block " + at + ": " + plural(data.length, "block") + " read and written.", files, { hot: data, count: moved * 2 }));
      }
      at += f.data.length;
    });
    const message = moved ? "Moved " + plural(moved, "block") + ", costing " + moved * 2 + " accesses (one read and one write each)." : "Nothing to move: there are no gaps between files.";
    steps.push(step(message, files));
    return finish(Object.assign({}, state, { files, upkeep: state.upkeep + moved * 2 }), "ok", message, steps, { accesses: moved * 2 });
  }

  /* ---------- metrics ---------- */

  function metrics(state, method, cfg) {
    const m = { files: state.files.length, failed: state.failed, data: 0, index: 0, fileBytes: 0, overhead: 0, slack: 0, reads: state.reads, upkeep: state.upkeep, travel: state.travel };
    state.files.forEach((f) => {
      const q = need(f.size, method, cfg);
      m.data += q.data; m.index += q.index; m.fileBytes += f.size; m.overhead += q.overhead; m.slack += q.slack;
    });
    const list = holes(state, cfg);
    m.used = m.data + m.index;
    m.free = cfg.blocks - m.used;
    m.holes = list.length;
    m.largestHole = list.reduce((a, h) => Math.max(a, h.length), 0);
    // Only contiguous files need neighbouring blocks, so only they suffer from holes.
    m.external = method === "contiguous" && m.free ? 1 - m.largestHole / m.free : 0;
    // A FAT has one entry for every block on the disk. It sits outside the data blocks.
    m.table = usesFat(method, cfg) ? cfg.blocks * cfg.pointerSize : 0;
    m.overhead += m.table;
    m.overheadShare = m.used ? m.overhead / (m.used * cfg.blockSize + m.table) : 0;
    return m;
  }

  /* ---------- workload text ---------- */

  function parseWorkload(text) {
    const ops = [];
    text.split("\n").forEach((raw, i) => {
      const line = raw.replace(/#.*/, "").trim();
      if (!line) return;
      const words = line.split(/\s+/), [type, name, value, at, start] = words;
      const op = { type: type.toLowerCase() };
      const bad = (why) => { throw new Error("Line " + (i + 1) + ": " + why); };
      const length = op.type === "create" && (at || "").toLowerCase() === "at" ? 5 : { compact: 1, delete: 2, seq: 2, create: 3, append: 3, read: 3 }[op.type];
      if (!length) bad("unknown command \u201c" + type.slice(0, 20) + "\u201d.");
      if (words.length > length) bad("remove the extra text after \u201c" + words.slice(0, length).join(" ").slice(0, 30) + "\u201d.");
      if (op.type === "compact") { ops.push(op); return; }
      if (!validName(name)) bad("give a file name of 1 to 6 letters or digits.");
      op.name = name;
      if (op.type === "create" || op.type === "append") { op.size = wholeNumber(value); if (!validSize(op.size)) bad("give a size from 1 to 1000000 bytes."); }
      if (length === 5) { op.at = wholeNumber(start); if (Number.isNaN(op.at)) bad("give a block number after \u201cat\u201d."); }
      if (op.type === "read") { op.offset = wholeNumber(value); if (Number.isNaN(op.offset)) bad("give a byte offset of 0 or more."); }
      ops.push(op);
    });
    return ops;
  }
  const wholeNumber = (s) => (/^\d{1,9}$/.test(s || "") ? Number(s) : NaN); // plain digits only, not 0x10 or 1e3
  const validName = (s) => /^[A-Za-z0-9]{1,6}$/.test(s || "");
  const validSize = (n) => Number.isInteger(n) && n >= 1 && n <= 1000000;
  const describe = (op) => ({ create: "create " + op.name + " " + op.size + (op.at === undefined ? "" : " at " + op.at), append: "append " + op.name + " " + op.size, delete: "delete " + op.name, seq: "seq " + op.name, read: "read " + op.name + " " + op.offset, compact: "compact" }[op.type]);

  const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";

  // A repeatable stream of creates and deletes that keeps the disk about `fill` full.
  function randomWorkload(count, fill, cfg, seed) {
    const rnd = (n) => { seed = (seed * 48271) % 2147483647; return seed % n; };
    const live = [], ops = [], limit = cfg.blocks * cfg.blockSize * fill;
    let bytes = 0, id = 0;
    while (ops.length < count) {
      const size = Math.max(1, Math.round(cfg.blockSize * (0.5 + rnd(1000) / 1000 * cfg.blocks / 12)));
      if (bytes + size <= limit || !live.length) { const f = { name: LETTERS[id] || "F" + (id - LETTERS.length), size }; id++; live.push(f); bytes += size; ops.push({ type: "create", name: f.name, size }); }
      else { const f = live.splice(rnd(live.length), 1)[0]; bytes -= f.size; ops.push({ type: "delete", name: f.name }); }
    }
    return ops;
  }

  // Run a whole workload on one method.
  function runAll(ops, method, cfg) {
    let state = newState();
    const results = ops.map((op) => { const r = apply(state, op, method, cfg); state = r.state; return r; });
    return { state, results, metrics: metrics(state, method, cfg) };
  }

  return { METHODS, DEFAULTS, newState, need, usesFat, readCost, randomWorkload, payload, entriesPerIndex, indexBlockOf, freeBlocks, holes, apply, metrics, parseWorkload, validName, validSize, describe, runAll };
});
