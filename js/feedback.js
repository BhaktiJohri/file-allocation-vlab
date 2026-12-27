/* Keeps the visitor's rating in their own browser. Nothing is sent anywhere. */
(function () {
  const rate = document.getElementById("rate"), said = document.getElementById("rateSaid"), KEY = "file-allocation-rating";
  try { rate.value = localStorage.getItem(KEY) || ""; } catch (e) { /* storage is blocked */ }
  document.getElementById("rateSave").addEventListener("click", () => {
    if (!rate.value) { said.textContent = "Choose a rating first."; return; }
    try { localStorage.setItem(KEY, rate.value); said.textContent = "Thank you. Your rating is saved in this browser only."; }
    catch (e) { said.textContent = "This browser does not allow saving."; }
  });
})();
