/* Reveal on scroll, progressive enhancement only. Elements already on screen never blink; reduced motion shows everything immediately. */
(function () {
  var SECTION = ".fade-in-section";
  var ALL = SECTION + ", .stagger-item";
  function showAll() { document.querySelectorAll(ALL).forEach(function (el) { el.classList.add("is-visible"); }); }
  function init() {
    var reduce = typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce || !("IntersectionObserver" in window)) {
      showAll();
      document.documentElement.classList.add("motion-ready");
      return;
    }
    var vh = window.innerHeight || 0;
    var belowFold = [];
    document.querySelectorAll(ALL).forEach(function (el) {
      var rect = el.getBoundingClientRect();
      // Mark anything already in or above the viewport (or hidden inside a closed <details>) visible before
      // enabling motion-ready so visible sections never flash from opacity 1 -> 0 -> 1 on load.
      if ((rect.width === 0 && rect.height === 0) || rect.top < vh) {
        el.classList.add("is-visible");
      } else if (el.matches(SECTION)) {
        belowFold.push(el);
      }
    });
    document.documentElement.classList.add("motion-ready");
    if (!belowFold.length) return;
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        entry.target.classList.add("is-visible");
        io.unobserve(entry.target);
      });
    }, { threshold: 0.01, rootMargin: "50px 0px 0px 0px" });
    belowFold.forEach(function (el) { io.observe(el); });
    window.setTimeout(showAll, 700);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, { once: true }); else init();
})();
