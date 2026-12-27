/* Builds the parts every page shares: header, menu, Tools row, Next button and footer. */
(function () {
  const pages = [["index.html", "Aim"], ["theory.html", "Theory"], ["objective.html", "Objective"], ["pretest.html", "Pretest"], ["procedure.html", "Procedure"],
    ["simulation.html", "Simulation"], ["practice.html", "Practice"], ["posttest.html", "Posttest"], ["assignment.html", "Assignment"],
    ["references.html", "References"], ["contributors.html", "Contributors"], ["feedback.html", "Feedback"]];
  const main = document.querySelector("main"), here = main.dataset.page;
  const wide = here === "simulation.html"; // the simulator opens with the menu closed, to give it room
  const header = document.createElement("header");
  header.className = "vl-header";
  header.innerHTML = '<div class="vl-bar"><button class="vl-burger" id="burger" type="button" aria-label="Section menu" aria-controls="sidenav">\u2630</button>' +
    '<a class="vl-brand" href="index.html"><img src="assets/vlabs-logo.jpg" alt="Virtual Labs logo"><span class="vl-brand-text"><strong>Virtual Labs</strong><small>Operating Systems · File Allocation Methods</small></span></a>' +
    '<div class="vl-title">File Allocation Methods</div>' +
    '<div class="vl-actions"><a class="vl-pill" href="feedback.html">Rate Me</a></div></div>';

  const nav = document.createElement("nav");
  nav.className = "vl-side"; nav.id = "sidenav"; nav.setAttribute("aria-label", "Lab sections");
  nav.innerHTML = pages.map(([url, name]) => '<a href="' + url + '"' + (url === here ? ' aria-current="page"' : "") + ">" + name + "</a>").join("");

  const layout = document.createElement("div");
  layout.className = "vl-layout";
  main.before(header, layout);
  layout.append(nav, main);
  if (!wide) main.insertAdjacentHTML("afterbegin", '<div class="vl-tools"><span class="t">Tools \u203a</span><a class="vl-pill" href="analysis.html">Analysis Tool</a><a class="vl-pill" href="validation.html">Validation Tool</a></div>');
  const at = pages.findIndex((p) => p[0] === here);
  if (at >= 0 && pages[at + 1]) main.insertAdjacentHTML("beforeend", '<p class="next"><a class="btn main" href="' + pages[at + 1][0] + '">Next: ' + pages[at + 1][1] + "</a></p>");
  layout.insertAdjacentHTML("afterend",
    '<footer class="foot"><div class="footer-grid">' +
      '<div><h4>Community Links</h4><a href="https://www.vlab.co.in/" target="_blank" rel="noopener">Virtual Labs</a><a href="references.html">Experiment References</a></div>' +
      '<div><h4>Contact Us</h4><span>Course: EEM727 Operating Systems</span><span>Experiment: File Allocation Methods</span></div>' +
      '<div><h4>Laboratory</h4><span>Contiguous allocation</span><span>Linked allocation</span><span>Indexed allocation</span></div>' +
    '</div><strong>This is a student project inspired by the Virtual Labs interface, not an official Virtual Labs experiment.</strong><a class="footer-credit" href="contributors.html">Developed by Bhakti Johri and B. Apaar Rao, Dayalbagh Educational Institute, Agra.</a></footer>');

  const small = window.matchMedia("(max-width: 1000px)"), burger = document.getElementById("burger");
  const setOpen = (open) => { document.body.classList.toggle("nav-closed", !open); burger.setAttribute("aria-expanded", String(open)); window.dispatchEvent(new Event("resize")); };
  setOpen(!wide && !small.matches);
  burger.addEventListener("click", () => setOpen(document.body.classList.contains("nav-closed")));
  nav.addEventListener("click", () => { if (small.matches) setOpen(false); });
})();
