/* Theme boot. Runs before first paint so neither theme flashes. Stored choice wins, dark is the default. */
(function () {
  var KEY = "theme";
  function read() {
    try {
      var saved = localStorage.getItem(KEY);
      if (saved === "light" || saved === "dark") return saved;
    } catch {
      // Storage can be blocked; fall through to the default theme.
    }
    return "dark";
  }
  function apply(theme) {
    var root = document.documentElement;
    root.dataset.theme = theme;
    root.classList.toggle("light", theme === "light");
    root.style.colorScheme = theme;
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", theme === "light" ? "#efede8" : "#090b0d");
  }
  window.__ecoTheme = {
    get: read,
    set: function (theme) {
      apply(theme);
      try {
        localStorage.setItem(KEY, theme);
      } catch {
        // Storage can be blocked; the theme still applies for this page.
      }
    },
    toggle: function () {
      window.__ecoTheme.set(document.documentElement.dataset.theme === "light" ? "dark" : "light");
    },
  };
  apply(read());
  // The search button names the shortcut this keyboard has. Set before paint so the header never moves.
  if (typeof navigator !== "undefined" && !/Mac|iPhone|iPad/.test(navigator.platform || "")) {
    document.documentElement.dataset.keys = "ctrl";
  }
  // Another tab may change the stored choice; follow it so the two tabs agree.
  if (typeof window.addEventListener === "function") {
    window.addEventListener("storage", function (event) { if (event.key === KEY) apply(read()); });
    // A page transition the browser drops (a resize mid-click, a second click) is not an error.
    // Its promises reject, so answer them or each one lands in the console.
    var settle = function (event) {
      var transition = event.viewTransition;
      if (!transition) return;
      [transition.ready, transition.updateCallbackDone, transition.finished].forEach(function (promise) {
        if (promise) promise.catch(function () {});
      });
    };
    window.addEventListener("pageswap", settle);
    window.addEventListener("pagereveal", settle);
  }
})();
