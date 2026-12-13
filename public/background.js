// Opens the review page in a full tab when the toolbar button is clicked,
// or when the button on a chess.com game page asks for it.
function openReview(hash) {
  const url = chrome.runtime.getURL('index.html') + (hash ? '#' + hash : '');
  chrome.tabs.create({ url });
}

chrome.action.onClicked.addListener(() => openReview(''));

chrome.runtime.onMessage.addListener((msg) => {
  if (msg && msg.type === 'open-review') {
    const params = new URLSearchParams();
    if (msg.gameUrl) params.set('game', msg.gameUrl);
    if (msg.users && msg.users.length) params.set('users', msg.users.join(','));
    if (msg.pgn) params.set('pgn', msg.pgn);
    openReview(params.toString());
  }
});
