// Opens the review page in a full tab. The toolbar icon reviews the finished
// game on the current chess.com tab if there is one; otherwise it opens the app.
const GAME_RE = /^https:\/\/www\.chess\.com\/(?:analysis\/)?game\/(?:(live|daily)\/)?(\d+)/;

function openReview(msg) {
  const params = new URLSearchParams();
  if (msg) {
    if (msg.gameUrl) params.set('game', msg.gameUrl);
    if (msg.tcn) params.set('tcn', msg.tcn);
    if (msg.headers) params.set('h', JSON.stringify(msg.headers));
    if (msg.color) params.set('color', msg.color);
  }
  const hash = params.toString();
  chrome.tabs.create({ url: chrome.runtime.getURL('index.html') + (hash ? '#' + hash : '') });
}

chrome.action.onClicked.addListener((tab) => {
  const m = tab && tab.url && tab.url.match(GAME_RE);
  if (!m) return openReview(null);
  chrome.tabs.sendMessage(tab.id, { type: 'get-game' }, (game) => {
    if (chrome.runtime.lastError || !game) {
      // The page was open before the extension was installed, or the game
      // isn't over yet: let the review page look it up by its link.
      openReview({ gameUrl: `https://www.chess.com/game/${m[1] || 'live'}/${m[2]}` });
    } else {
      openReview(game);
    }
  });
});

chrome.runtime.onMessage.addListener((msg) => {
  if (msg && msg.type === 'open-review') openReview(msg);
});
