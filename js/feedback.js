/* Keeps the visitor's rating in their own browser. Nothing is sent anywhere. */
(function () {
  const rate = document.getElementById("rate"), said = document.getElementById("rateSaid"), KEY = "file-allocation-rating";
  const message = document.getElementById("feedbackMessage"), send = document.getElementById("sendFeedback");
  const ISSUE_URL = "https://github.com/BhaktiJohri/file-allocation-vlab/issues/new";
  const updateLink = () => {
    const body = [
      rate.value ? "Rating: " + rate.value : "",
      message.value.trim()
    ].filter(Boolean).join("\n\n") || "Please add your feedback here.";
    send.href = ISSUE_URL + "?title=" + encodeURIComponent("File Allocation VLab feedback") + "&body=" + encodeURIComponent(body);
  };
  try { rate.value = localStorage.getItem(KEY) || ""; } catch (e) { /* storage is blocked */ }
  updateLink();
  rate.addEventListener("change", updateLink);
  message.addEventListener("input", updateLink);
  document.getElementById("rateSave").addEventListener("click", () => {
    if (!rate.value) { said.textContent = "Choose a rating first."; return; }
    try { localStorage.setItem(KEY, rate.value); said.textContent = "Rating saved only in this browser; it has not been sent to the developers."; }
    catch (e) { said.textContent = "This browser does not allow saving."; }
  });
})();
