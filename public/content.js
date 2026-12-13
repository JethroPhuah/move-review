// Adds a "Free review" button on chess.com game pages once the game has ended.
// It reads the finished game straight from chess.com (the same data the page
// itself uses), so the review can start immediately, with no username needed.
// The button never appears while a game is still being played.
(function () {
  if (window.__moveReviewInjected) return;
  window.__moveReviewInjected = true;

  // chess.com/game/123, /game/live/123, /game/daily/123, /analysis/game/live/123
  const GAME_RE = /\/(?:analysis\/)?game\/(?:(live|daily)\/)?(\d+)/;
  let btn = null;
  let pageKey = '';
  let info = null; // finished game for the current page
  let timer = null;

  async function fetchGame(type, id) {
    for (const t of type ? [type] : ['live', 'daily']) {
      try {
        const res = await fetch(`/callback/${t}/game/${id}`, { credentials: 'include' });
        if (!res.ok) continue;
        const j = await res.json();
        if (j && j.game && typeof j.game.moveList === 'string') return { type: t, game: j.game };
      } catch {
        /* try the next kind */
      }
    }
    return null;
  }

  // Which side the person on this page played: the player shown at the bottom.
  function myColor(headers) {
    const bottom = document.querySelector('#board-layout-player-bottom, .player-bottom, [class*="player-bottom"]');
    const text = (bottom && bottom.textContent) || '';
    if (headers.Black && text.includes(headers.Black)) return 'b';
    if (headers.White && text.includes(headers.White)) return 'w';
    const board = document.querySelector('wc-chess-board, chess-board, #board-single, .board');
    return board && board.classList.contains('flipped') ? 'b' : 'w';
  }

  function payload() {
    if (!info) return null;
    const headers = info.game.pgnHeaders || {};
    return {
      type: 'open-review',
      gameUrl: `https://www.chess.com/game/${info.type}/${info.id}`,
      tcn: info.game.moveList,
      headers,
      color: myColor(headers),
    };
  }

  function makeButton() {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = '★ Free review';
    b.title = 'Review this game with Move Review';
    Object.assign(b.style, {
      position: 'fixed', right: '18px', bottom: '18px', zIndex: '2147483646',
      background: '#81b64c', color: '#fff', border: '0', borderRadius: '8px',
      boxShadow: '0 4px 0 0 #45753c', padding: '12px 18px', cursor: 'pointer',
      font: '700 16px system-ui, -apple-system, "Segoe UI", sans-serif',
    });
    b.addEventListener('click', () => {
      const p = payload();
      if (p) chrome.runtime.sendMessage(p);
    });
    return b;
  }

  async function check(key, type, id) {
    const found = await fetchGame(type, id);
    if (key !== pageKey) return; // the page changed meanwhile
    if (found && found.game.isFinished) {
      info = { ...found, id };
      if (!btn) { btn = makeButton(); document.body.appendChild(btn); }
    } else {
      // Still being played (or not reachable yet): look again shortly.
      timer = setTimeout(() => check(key, type, id), 4000);
    }
  }

  function sync() {
    const m = location.pathname.match(GAME_RE);
    const key = m ? m[2] : '';
    if (key === pageKey) return;
    pageKey = key;
    info = null;
    clearTimeout(timer);
    if (btn) { btn.remove(); btn = null; }
    if (m) check(key, m[1], m[2]);
  }

  // The toolbar icon asks for the game on this page.
  chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
    if (msg && msg.type === 'get-game') reply(payload());
  });

  sync();
  setInterval(sync, 1000);
})();
