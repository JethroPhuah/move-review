// Adds a small "Free review" button on chess.com game pages. Clicking it opens
// Move Review with this game's link; the review page then fetches the game from
// chess.com's public data (the players' monthly game archives).
(function () {
  if (window.__moveReviewInjected) return;
  window.__moveReviewInjected = true;

  const GAME_RE = /\/(?:analysis\/)?game\/(live|daily)\/(\d+)/;
  let btn = null;

  function usernames() {
    const sel = [
      '[data-test-element="user-tagline-username"]',
      '.user-username-component',
      '.cc-user-username-component',
      '.user-tagline-username',
    ].join(',');
    const names = new Set();
    document.querySelectorAll(sel).forEach((el) => {
      const t = (el.textContent || '').trim();
      if (/^[A-Za-z0-9_-]{3,25}$/.test(t)) names.add(t);
    });
    return Array.from(names).slice(0, 4);
  }

  function makeButton() {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = 'Free review';
    b.title = 'Review this game with Move Review';
    Object.assign(b.style, {
      position: 'fixed', right: '18px', bottom: '18px', zIndex: '2147483646',
      background: '#81b64c', color: '#fff', border: '0', borderRadius: '8px',
      boxShadow: '0 4px 0 0 #45753c', padding: '12px 18px', cursor: 'pointer',
      font: '700 16px system-ui, -apple-system, "Segoe UI", sans-serif',
    });
    b.addEventListener('click', () => {
      const m = location.pathname.match(GAME_RE);
      if (!m) return;
      chrome.runtime.sendMessage({
        type: 'open-review',
        gameUrl: `https://www.chess.com/game/${m[1]}/${m[2]}`,
        users: usernames(),
      });
    });
    return b;
  }

  function sync() {
    const onGame = GAME_RE.test(location.pathname);
    if (onGame && !btn) { btn = makeButton(); document.body.appendChild(btn); }
    if (!onGame && btn) { btn.remove(); btn = null; }
  }
  sync();
  setInterval(sync, 1000);
})();
