// Sends browser errors to the technical agent's log (api/_techAgent.js). Never throws and never
// blocks the page; at most five reports per page load, and known harmless noise is skipped.
const NOISE = /ResizeObserver loop|^Script error\.?$|chrome-extension:|moz-extension:|Non-Error promise rejection|Load failed|NetworkError when attempting|vite:preloadError/i;
const seen = new Set();
let sent = 0;

export function reportError(error, level = 'error') {
  try {
    const message = String(error?.message || error || '').trim();
    if (!message || NOISE.test(message) || NOISE.test(String(error?.stack || '')) || sent >= 5 || seen.has(message)) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    seen.add(message);
    sent += 1;
    fetch('/api/notify-event', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      keepalive: true,
      body: JSON.stringify({ action: 'log-error', message, stack: error?.stack || '', url: window.location.href, level }),
    }).catch(() => {});
  } catch { /* reporting must never break the page */ }
}

export function startErrorReporting() {
  window.addEventListener('error', (e) => reportError(e.error || e.message));
  window.addEventListener('unhandledrejection', (e) => reportError(e.reason));
}
