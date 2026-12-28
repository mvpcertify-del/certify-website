// Remember the page a signed-out person was trying to open (for example the "Review campaign draft" link in an
// email), so that after they sign in they land there instead of on their dashboard.
// Only same-site paths are accepted, so a crafted link can never send someone to another website.
const KEY = 'certify_after_login';

function safePath(p) {
  return typeof p === 'string' && p.startsWith('/') && !p.startsWith('//') && !p.startsWith('/login') ? p : null;
}

export function rememberAfterLogin(path) {
  const ok = safePath(path);
  if (!ok) return;
  try { sessionStorage.setItem(KEY, ok); } catch { /* storage blocked: fall back to the dashboard */ }
}

export function consumeAfterLogin() {
  try {
    const p = safePath(sessionStorage.getItem(KEY));
    sessionStorage.removeItem(KEY);
    return p;
  } catch { return null; }
}
