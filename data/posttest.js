window.QUIZ = {
  "version": 2.0,
  "id": "posttest",
  "questions": [
    { "question": "A disk has 7 free blocks in holes of 3, 2 and 2. A new file needs 4 data blocks. Which methods can store it? (Pointers fit in 1 index block.)",
      "answers": { "a": "All three", "b": "Contiguous only", "c": "Linked and indexed only", "d": "None of them" },
      "explanations": { "a": "Contiguous needs 4 blocks in a row and the largest hole is 3.", "b": "Contiguous is the one that cannot: its largest hole is 3.", "c": "Linked needs any 4 free blocks and indexed any 5, and 7 are free. Contiguous fails because of external fragmentation.", "d": "Linked and indexed can use scattered blocks." },
      "correctAnswer": "c", "difficulty": "intermediate" },
    { "question": "In linked allocation with nothing cached except the directory, how many block accesses are needed to read logical block 6 (counting from 0)?",
      "answers": { "a": "1", "b": "2", "c": "6", "d": "7" },
      "explanations": { "a": "One access would need the address to be known in advance, as in contiguous allocation.", "b": "Two is the cost with a single index block.", "c": "Six reads only bring you to block 5, whose pointer gives block 6. Block 6 must still be read.", "d": "Blocks 0 to 5 are read for their pointers, then block 6 itself: 7 accesses." },
      "correctAnswer": "d", "difficulty": "intermediate" },
    { "question": "With 512-byte blocks and 4-byte pointers, which method has the largest pointer or index overhead for a file of 1 data block?",
      "answers": { "a": "Indexed, 512 bytes", "b": "Linked, 512 bytes", "c": "Contiguous, 4 bytes", "d": "Linked and indexed are equal" },
      "explanations": { "a": "A whole index block is reserved even though it holds one pointer.", "b": "Linked stores one 4-byte pointer in the block, not 512 bytes.", "c": "Contiguous stores no pointers in data blocks.", "d": "Linked costs 4 bytes here and indexed costs 512." },
      "correctAnswer": "a", "difficulty": "intermediate" },
    { "question": "Blocks are 32 bytes and pointers 4 bytes, so an index block has 8 entries. A file has 16 data blocks. How many chained index blocks does it need?",
      "answers": { "a": "1", "b": "2", "c": "3", "d": "16" },
      "explanations": { "a": "One index block can point to at most 8 data blocks.", "b": "Two blocks give 7 + 8 = 15 data pointers, because the first uses one entry to reach the second.", "c": "Three blocks give 7 + 7 + 8 = 22 data pointers, enough for 16.", "d": "Each index block holds many pointers, not one." },
      "correctAnswer": "c", "difficulty": "advanced" },
    { "question": "Files are written once to a read-only disc and never change. Users often jump to the middle of them. Which method suits this best?",
      "answers": { "a": "Linked, because it never fragments", "b": "Contiguous, because any block is reached in one access and holes never form", "c": "Indexed, because it has no overhead", "d": "Linked, because it is fastest for random access" },
      "explanations": { "a": "Linked needs a chain walk for every jump.", "b": "No deletion means no external fragmentation, and start + offset gives the block directly.", "c": "Indexed spends at least one whole block per file on the index.", "d": "Linked is the slowest of the three for random access." },
      "correctAnswer": "b", "difficulty": "intermediate" }
  ]
};
