/* Fills <form class="quiz"> with window.QUIZ, which uses the question format of the Virtual Labs pretest.json template. */
(function () {
  const form = document.querySelector(".quiz:empty");
  const questions = window.QUIZ.questions, id = window.QUIZ.id || "q";
  form.innerHTML = questions.map((q, i) =>
    '<fieldset class="q"><legend>' + (i + 1) + ". " + q.question + "</legend>" +
    Object.entries(q.answers).map(([k, text]) => '<label><input type="radio" name="' + id + i + '" value="' + k + '"><span class="k" aria-hidden="true">' + k + '</span><span>' + text + "</span></label>").join("") +
    '<div class="why" aria-live="polite"></div></fieldset>').join("") +
    '<p class="score" role="status"></p><button class="main" type="submit">Check answers</button> <button type="reset">Try again</button>';
  const sets = [...form.querySelectorAll(".q")], score = form.querySelector(".score");

  function clear() {
    form.querySelectorAll("label").forEach((l) => l.classList.remove("right", "wrong"));
    form.querySelectorAll(".why").forEach((w) => (w.textContent = ""));
    score.textContent = "";
  }
  form.addEventListener("change", clear);
  form.addEventListener("reset", clear);
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    clear();
    const picked = sets.map((s) => s.querySelector("input:checked"));
    const missing = picked.flatMap((p, i) => (p ? [] : [i + 1]));
    if (missing.length) { score.textContent = "Answer question " + missing.join(", ") + " first."; return; }
    let right = 0;
    questions.forEach((q, i) => {
      const choice = picked[i].value, ok = choice === q.correctAnswer;
      if (ok) right++;
      picked[i].closest("label").classList.add(ok ? "right" : "wrong");
      if (!ok) sets[i].querySelector('[value="' + q.correctAnswer + '"]').closest("label").classList.add("right");
      sets[i].querySelector(".why").innerHTML = "<b>" + (ok ? "Correct." : "Not correct.") + "</b> " +
        (ok ? "" : q.explanations[choice] + " <b>Answer:</b> ") + q.explanations[q.correctAnswer];
    });
    score.textContent = "Score: " + right + " out of " + questions.length;
  });
})();
