init();
if (!location.hash) history.replaceState(null, '', location.pathname + location.search + '#home');
/* The server marks the page it serves with an API behind it. With ?demo, or on plain static hosting, the original self-contained demo runs. */
if (
  typeof liveStart === 'function' &&
  document.querySelector('meta[name="resolve-live"]') &&
  !new URLSearchParams(location.search).has('demo')
)
  liveStart();
else render();
