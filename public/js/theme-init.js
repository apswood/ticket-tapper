(function () {
  try {
    var t = localStorage.getItem('ticket-tapper-theme');
    if (t === 'light' || t === 'dark') {
      document.documentElement.dataset.theme = t;
    }
  } catch (e) {
    // Ignore storage access errors in restricted browsing contexts.
  }
})();
