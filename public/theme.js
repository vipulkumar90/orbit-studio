// Runs before first paint so the page never flashes the wrong theme or language.
;(function () {
  var root = document.documentElement
  var theme = null
  var lang = null
  try {
    theme = localStorage.getItem('orbit-studio-theme')
    lang = localStorage.getItem('orbit-studio-lang')
  } catch {
    // Storage can be blocked; the system settings below still apply.
  }
  if (theme !== 'light' && theme !== 'dark')
    theme = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
  if (lang !== 'en' && lang !== 'ja') lang = /^ja/i.test(navigator.language) ? 'ja' : 'en'
  root.dataset.theme = theme
  root.lang = lang
})()
