# Move Review

Free chess game review in your browser. Load a game and every move gets a label (Brilliant, Great, Best, Excellent, Good, Book, Inaccuracy, Mistake, Miss, Blunder). You also get accuracy for both players, an evaluation graph, the best move at every point, live engine lines, and a **Retry** button to practise your mistakes.

The analysis is done by [Stockfish 19](https://github.com/official-stockfish/Stockfish) (the [stockfish.js](https://github.com/nmrugg/stockfish.js) WebAssembly build), which runs on your own device. Nothing is uploaded, and there's no account or subscription.

## Ways to use it

- **Website / phone app**: open the GitHub Pages link for this repository. On a phone, choose *Add to Home Screen* (iPhone: Safari → Share; Android: Chrome → ⋮ menu) to install it as an app. It works offline after the first visit.
- **Browser extension (Chrome, Edge, Brave)**: download `move-review-extension.zip` from the website (Guide tab) or build it yourself, unzip it, open `chrome://extensions`, turn on *Developer mode*, click *Load unpacked* and select the folder. Click the toolbar icon to open it. On chess.com game pages a green **Free review** button appears.

## Loading games

- Type your chess.com username to list your recent games (uses chess.com's free public data; no login).
- Or paste a PGN: on chess.com open a game → Share → PGN → copy.
- Or set up any position with a FEN.

## Build it yourself

```
npm install
npm run build
```

The result is in `dist/`. It's both the website and the unpacked extension, plus `dist/move-review-extension.zip`.

## How the labels work

Each position is analysed with Stockfish (MultiPV 2). A move's label depends on how much it lowers your winning chances: ≤2% excellent, ≤5% good, ≤10% inaccuracy, ≤20% mistake, otherwise blunder. **Brilliant** means a best (or near-best) move that gives up material on purpose and still keeps a good position. **Great** means the only move that holds (the second-best move is much worse). **Miss** means your opponent erred and you didn't punish it. **Book** means the move is in a built-in list of well-known openings. Accuracy uses a published win-percentage formula. These rules are estimates, so labels will sometimes differ from other sites.

## Credits and license

- Stockfish and stockfish.js: GPL-3.0
- Chess pieces and board: [react-chessboard](https://github.com/Clariity/react-chessboard) (MIT)
- Move rules: [chess.js](https://github.com/jhlywa/chess.js) (BSD-2-Clause)

This project is released under the GPL-3.0 license (see `LICENSE`) because it ships Stockfish. It isn't affiliated with or endorsed by chess.com.
