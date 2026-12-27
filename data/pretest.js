window.QUIZ = {
  "version": 2.0,
  "id": "pretest",
  "questions": [
    { "question": "A disk has 512-byte blocks. How many blocks does a 1300-byte file need for its data alone?",
      "answers": { "a": "2", "b": "2.54", "c": "3", "d": "4" },
      "explanations": { "a": "Two blocks hold only 1024 bytes.", "b": "Space is given out in whole blocks.", "c": "1300 / 512 = 2.54, rounded up to 3 whole blocks.", "d": "Three blocks already hold 1536 bytes, which is enough." },
      "correctAnswer": "c", "difficulty": "beginner" },
    { "question": "The same 1300-byte file sits in three 512-byte blocks. What are the unused bytes in its last block called?",
      "answers": { "a": "External fragmentation", "b": "Internal fragmentation", "c": "Storage overhead for pointers", "d": "A bad sector" },
      "explanations": { "a": "External fragmentation is free space scattered between files.", "b": "Space inside an allocated block that the file does not use is internal fragmentation: 1536 \u2212 1300 = 236 bytes.", "c": "No pointer is stored there; the bytes are simply unused.", "d": "A bad sector is damaged and cannot be read." },
      "correctAnswer": "b", "difficulty": "beginner" },
    { "question": "What does the file system look up first to find where a file is stored?",
      "answers": { "a": "The file\u2019s directory entry", "b": "The last block of the disk", "c": "Every block in turn", "d": "The CPU registers" },
      "explanations": { "a": "The directory entry maps the name to its location, such as a start block or an index block.", "b": "The last block has no special role here.", "c": "Searching the whole disk would be far too slow.", "d": "Registers hold running program values, not file locations." },
      "correctAnswer": "a", "difficulty": "beginner" },
    { "question": "Which task is an example of random (direct) access?",
      "answers": { "a": "Playing a song from beginning to end", "b": "Copying a whole file", "c": "Printing every line of a text file", "d": "Jumping straight to record 5000 of a database file" },
      "explanations": { "a": "This reads the blocks in order, so it is sequential.", "b": "A copy reads every block in order.", "c": "Every line is read in order, so it is sequential.", "d": "One position is read without needing the data before it." },
      "correctAnswer": "d", "difficulty": "beginner" },
    { "question": "A block is 512 bytes and a block pointer is 4 bytes. How many pointers fit in one block?",
      "answers": { "a": "4", "b": "128", "c": "508", "d": "2048" },
      "explanations": { "a": "4 is the size of one pointer.", "b": "512 / 4 = 128 pointers.", "c": "508 bytes remain after storing one pointer; it is not a count of pointers.", "d": "2048 is 512 \u00d7 4; you need to divide." },
      "correctAnswer": "b", "difficulty": "beginner" }
  ]
};
