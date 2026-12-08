(function () {
  try {
    var pref = localStorage.getItem('timeinamo:theme')
    if (pref !== 'light' && pref !== 'dark' && pref !== 'system') pref = 'system'
    var dark =
      pref === 'dark' ||
      (pref === 'system' &&
        window.matchMedia &&
        window.matchMedia('(prefers-color-scheme: dark)').matches)
    var resolved = dark ? 'dark' : 'light'
    var root = document.documentElement
    root.dataset.theme = resolved
    root.dataset.themePreference = pref
    root.style.colorScheme = resolved
    var meta = document.querySelector('meta[name="theme-color"]')
    if (meta) meta.setAttribute('content', dark ? '#0B1413' : '#0F766E')
  } catch {
    // Ignore storage or matchMedia access errors during boot.
  }
})()
