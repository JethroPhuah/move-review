import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chessboard } from 'react-chessboard';
import { Chess } from 'chess.js';
import { Engine } from './engine.js';
import { CLASSES, CLASS_BY_ID, explainParts, formatScore, parseGame, pvToSan, reviewGame, scoreWhiteAt, uciToMove, winPercent } from './review.js';
import { bookName } from './openings.js';
import { describeGame, findGameByUrl, pgnFromTcn, recentGames } from './chesscom.js';
import { ClassIcon, EvalBar, EvalGraph, Icon, MoveList, Piece, PlayerBar } from './components.jsx';

const START_FEN = new Chess().fen();
const EMPTY_GAME = { headers: {}, startFen: START_FEN, moves: [] };
const DEPTHS = { fast: { label: 'Fast', depth: 11 }, standard: { label: 'Standard', depth: 14 }, deep: { label: 'Deep', depth: 18 } };
const ERRORS = ['inaccuracy', 'mistake', 'blunder', 'miss'];

// A famous 19th-century game (public domain) with a queen sacrifice: a good first demo.
const SAMPLE_PGN = `[Event "Casual game"]
[Site "Paris FRA"]
[Date "1858.??.??"]
[White "Paul Morphy"]
[Black "Duke Karl / Count Isouard"]
[Result "1-0"]

1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7
8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7
14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8# 1-0`;

function lineScore(l) {
  return l.mate != null ? { mate: l.mate } : { cp: l.cp ?? 0 };
}

function useToast() {
  const [msg, setMsg] = useState('');
  const t = useRef(0);
  const show = useCallback((m) => {
    setMsg(m);
    clearTimeout(t.current);
    t.current = setTimeout(() => setMsg(''), 1800);
  }, []);
  return [msg, show];
}

export default function App() {
  const [game, setGame] = useState(EMPTY_GAME);
  const [review, setReview] = useState(null);
  const [progress, setProgress] = useState(null);
  const [ply, setPly] = useState(0);
  const [variation, setVariation] = useState(null);
  const [retry, setRetry] = useState(null);
  const [orientation, setOrientation] = useState('white');
  const [tab, setTab] = useState('load');
  const [reviewView, setReviewView] = useState('summary');
  const [depthKey, setDepthKey] = useState(() => localStorage.getItem('mr-depth') || 'standard');
  const [engineOn, setEngineOn] = useState(true);
  const [live, setLive] = useState(null);
  const [showBest, setShowBest] = useState(false);
  const [selected, setSelected] = useState(null);
  const [error, setError] = useState('');
  const [engineError, setEngineError] = useState('');
  const [hero, setHero] = useState('w');
  const [toast, showToast] = useToast();
  const [installPrompt, setInstallPrompt] = useState(null);
  const inExtension = typeof location !== 'undefined' && /extension:$/.test(location.protocol);

  // Phones and desktop browsers can offer to install the website as an app.
  useEffect(() => {
    const onPrompt = (e) => {
      e.preventDefault();
      setInstallPrompt(e);
    };
    const onInstalled = () => setInstallPrompt(null);
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  async function installApp() {
    if (!installPrompt) return;
    installPrompt.prompt();
    await installPrompt.userChoice.catch(() => null);
    setInstallPrompt(null);
  }

  // loading state
  const [username, setUsername] = useState(() => localStorage.getItem('mr-user') || '');
  const [games, setGames] = useState(null);
  const [gamesState, setGamesState] = useState('');
  const [pgnText, setPgnText] = useState('');
  const [fenText, setFenText] = useState('');

  const liveEngine = useRef(null);
  const reviewEngine = useRef(null);
  const reviewToken = useRef(0);
  const pendingPly = useRef(null);

  // ---------- engines ----------
  useEffect(() => {
    try {
      liveEngine.current = new Engine();
      reviewEngine.current = new Engine();
      const timer = setTimeout(() => {
        if (liveEngine.current?.failed) setEngineError(liveEngine.current.failed);
      }, 4000);
      return () => {
        clearTimeout(timer);
        liveEngine.current?.terminate();
        reviewEngine.current?.terminate();
      };
    } catch (e) {
      setEngineError('The chess engine could not start in this browser.');
    }
  }, []);

  const fens = useMemo(() => [game.startFen, ...game.moves.map((m) => m.after)], [game]);
  const sans = useMemo(() => game.moves.map((m) => m.san), [game]);

  let currentFen = fens[ply];
  if (retry) currentFen = retry.fen;
  else if (variation) currentFen = variation.index === 0 ? fens[variation.basePly] : variation.moves[variation.index - 1].fen;

  const position = useMemo(() => new Chess(currentFen), [currentFen]);
  const turn = position.turn();
  const onMainline = !variation && !retry;

  // ---------- live engine ----------
  const reviewing = progress != null;
  useEffect(() => {
    const eng = liveEngine.current;
    if (!eng) return;
    if (!engineOn || reviewing) {
      eng.stop();
      return;
    }
    const c = new Chess(currentFen);
    if (c.isGameOver()) {
      eng.stop();
      setLive({ fen: currentFen, lines: [], depth: 0, over: true });
      return;
    }
    let last = 0;
    const fen = currentFen;
    eng.analyzeLatest(fen, {
      depth: 20,
      multipv: 3,
      onInfo: ({ lines, depth }) => {
        const now = performance.now();
        if (now - last < 120) return;
        last = now;
        setLive({ fen, lines, depth });
      },
    }).then((res) => {
      if (res) setLive({ fen, lines: res.lines, depth: res.depth, done: true });
    });
  }, [currentFen, engineOn, reviewing]);

  // ---------- navigation ----------
  const goTo = useCallback(
    (p) => {
      setVariation(null);
      setRetry(null);
      setSelected(null);
      setPly(Math.max(0, Math.min(game.moves.length, p)));
    },
    [game.moves.length],
  );

  const step = useCallback(
    (d) => {
      setSelected(null);
      if (retry) return;
      if (variation) {
        const idx = variation.index + d;
        if (idx < 0) return;
        if (idx > variation.moves.length) return;
        setVariation({ ...variation, index: idx });
        return;
      }
      goTo(ply + d);
    },
    [variation, retry, ply, goTo],
  );

  useEffect(() => {
    function onKey(e) {
      const tag = (e.target.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
      if (e.key === 'ArrowLeft') { step(-1); e.preventDefault(); }
      else if (e.key === 'ArrowRight') { step(1); e.preventDefault(); }
      else if (e.key === 'Home') { goTo(0); e.preventDefault(); }
      else if (e.key === 'End') { goTo(game.moves.length); e.preventDefault(); }
      else if (e.key === 'f') setOrientation((o) => (o === 'white' ? 'black' : 'white'));
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [step, goTo, game.moves.length]);

  // ---------- loading games ----------
  const startReview = useCallback(
    async (g) => {
      const eng = reviewEngine.current;
      if (!eng || !g.moves.length) return;
      const token = ++reviewToken.current;
      setReview(null);
      setProgress(0);
      setReviewView('summary');
      try {
        const res = await reviewGame(eng, g, {
          depth: DEPTHS[depthKey]?.depth ?? 14,
          onProgress: (p) => token === reviewToken.current && setProgress(p),
          isCancelled: () => token !== reviewToken.current,
        });
        if (!res || token !== reviewToken.current) return;
        setReview(res);
        if (pendingPly.current != null) {
          setReviewView('moves');
          setPly(Math.max(0, Math.min(g.moves.length, pendingPly.current)));
          pendingPly.current = null;
        }
      } catch (e) {
        if (token === reviewToken.current) setError('The review stopped unexpectedly: ' + (e?.message || e));
      } finally {
        if (token === reviewToken.current) setProgress(null);
      }
    },
    [depthKey],
  );

  const loadGame = useCallback(
    (text, { heroColor = 'w', autoReview = true } = {}) => {
      let g;
      try {
        g = parseGame(text);
      } catch {
        setError('That doesn’t look like a valid game (PGN) or position (FEN). Check that you copied all of it.');
        return false;
      }
      setError('');
      reviewToken.current++;
      setProgress(null);
      setGame(g);
      setReview(null);
      setVariation(null);
      setRetry(null);
      setSelected(null);
      setShowBest(false);
      setPly(0);
      setHero(heroColor);
      setOrientation(heroColor === 'b' ? 'black' : 'white');
      if (g.moves.length && autoReview) {
        setTab('review');
        startReview(g);
      } else {
        setTab('analysis');
      }
      return true;
    },
    [startReview],
  );

  // Opened from the "Free review" button on a chess.com game page, or with a PGN in the address.
  useEffect(() => {
    const params = new URLSearchParams(window.location.hash.slice(1));
    const pgn = params.get('pgn');
    const gameUrl = params.get('game');
    if (params.get('ply')) pendingPly.current = +params.get('ply') || 0;
    const tcn = params.get('tcn');
    if (tcn) {
      // Sent by the extension straight from the chess.com game page.
      try {
        const headers = JSON.parse(params.get('h') || '{}');
        const color = params.get('color') === 'b' ? 'b' : 'w';
        const me = color === 'b' ? headers.Black : headers.White;
        if (me && !localStorage.getItem('mr-user')) {
          localStorage.setItem('mr-user', me);
          setUsername(me);
        }
        if (loadGame(pgnFromTcn(tcn, headers), { heroColor: color })) return;
      } catch {
        /* fall back to looking the game up by its link */
      }
    }
    if (pgn) {
      loadGame(pgn);
    } else if (gameUrl) {
      const saved = localStorage.getItem('mr-user') || '';
      const users = [...(params.get('users') || '').split(','), saved].filter(Boolean);
      setTab('load');
      if (!users.length) {
        setGamesState('Type your chess.com username below, then pick the game from the list.');
        return;
      }
      setGamesState('Finding that game on chess.com…');
      findGameByUrl(users, gameUrl).then((found) => {
        if (!found) {
          setGamesState('Could not find that game yet (it can take a minute to appear after it ends). Type your username to see your games, or paste the PGN.');
          return;
        }
        setGamesState('');
        const d = describeGame(found.game, saved || found.username);
        loadGame(found.game.pgn, { heroColor: d.color });
      });
    } else if (localStorage.getItem('mr-user')) {
      // Opened with nothing to load: show your recent games right away.
      fetchGames();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function fetchGames(e) {
    e?.preventDefault();
    const u = username.trim();
    if (!u) return;
    localStorage.setItem('mr-user', u);
    setGames(null);
    setGamesState('Loading your recent games…');
    try {
      const list = await recentGames(u, 2);
      setGames(list);
      setGamesState(list.length ? '' : 'No finished games in the last two months.');
    } catch (err) {
      setGamesState(err.message || 'Could not reach chess.com.');
    }
  }

  // ---------- making moves on the board ----------
  async function checkRetry(m, uci, fenAfter) {
    const i = retry.ply;
    const r = review.moves[i];
    const attempt = { ...retry, fen: fenAfter, tried: m.san, status: 'checking', last: { from: m.from, to: m.to } };
    setRetry(attempt);
    let ok = uci === r.bestUci;
    if (!ok) {
      const c = new Chess(fenAfter);
      if (c.isCheckmate()) ok = true;
      else if (!c.isGameOver()) {
        const res = await reviewEngine.current.analyze(fenAfter, { depth: 12 });
        const top = res.lines[0];
        const winAfter = 100 - winPercent(top ? lineScore(top) : { cp: 0 });
        ok = r.winBefore - winAfter <= 3;
      }
    }
    setRetry((cur) => (cur && cur.ply === i ? { ...attempt, status: ok ? 'correct' : 'wrong' } : cur));
    if (!ok) {
      setTimeout(() => {
        setRetry((cur) => (cur && cur.ply === i && cur.status === 'wrong' ? { ...cur, fen: fens[i], last: null, status: 'again' } : cur));
      }, 1100);
    }
  }

  function tryMove(from, to) {
    if (retry && retry.status !== 'waiting' && retry.status !== 'again') return false;
    const c = new Chess(currentFen);
    let m;
    try {
      m = c.move({ from, to, promotion: 'q' });
    } catch {
      return false;
    }
    if (!m) return false;
    const uci = m.from + m.to + (m.promotion || '');
    const fenAfter = c.fen();
    setSelected(null);
    if (retry) {
      checkRetry(m, uci, fenAfter);
      return true;
    }
    if (!variation && ply < game.moves.length && game.moves[ply].uci === uci) {
      goTo(ply + 1);
      return true;
    }
    const entry = { san: m.san, uci, fen: fenAfter, from: m.from, to: m.to };
    if (variation) {
      const idx = variation.index;
      if (variation.moves[idx] && variation.moves[idx].uci === uci) setVariation({ ...variation, index: idx + 1 });
      else {
        const moves = [...variation.moves.slice(0, idx), entry];
        setVariation({ ...variation, moves, index: moves.length });
      }
    } else {
      setVariation({ basePly: ply, moves: [entry], index: 1 });
    }
    return true;
  }

  const legalTargets = useMemo(() => {
    if (!selected) return [];
    return position.moves({ square: selected, verbose: true }).map((m) => ({ to: m.to, capture: !!m.captured }));
  }, [selected, position]);

  function onSquareClick({ square, piece }) {
    if (selected) {
      if (legalTargets.some((t) => t.to === square)) {
        tryMove(selected, square);
        return;
      }
    }
    if (piece && piece.pieceType[0] === turn) setSelected(square === selected ? null : square);
    else setSelected(null);
  }

  // ---------- what the board shows ----------
  const currentResult = review && onMainline && ply > 0 ? review.moves[ply - 1] : null;
  let lastMove = null;
  if (retry) lastMove = retry.last;
  else if (variation && variation.index > 0) lastMove = variation.moves[variation.index - 1];
  else if (!variation && ply > 0) lastMove = game.moves[ply - 1];

  const squareStyles = {};
  if (lastMove) {
    const col = currentResult ? CLASS_BY_ID[currentResult.cls].color : '#ffff33';
    const alpha = currentResult ? '80' : '7a';
    squareStyles[lastMove.from] = { backgroundColor: col + alpha };
    squareStyles[lastMove.to] = { backgroundColor: col + alpha };
  }
  if (selected) squareStyles[selected] = { backgroundColor: '#ffff337a' };
  if (position.isCheck()) {
    const kingSq = position.board().flat().find((p) => p && p.type === 'k' && p.color === turn)?.square;
    if (kingSq) squareStyles[kingSq] = { ...(squareStyles[kingSq] || {}), background: 'radial-gradient(circle, rgba(255,40,40,.85) 0%, rgba(255,40,40,.35) 45%, transparent 72%)' };
  }

  let badge = null;
  if (currentResult && lastMove) badge = { square: lastMove.to, cls: currentResult.cls };
  if (retry && retry.last && (retry.status === 'correct' || retry.status === 'wrong')) badge = { square: retry.last.to, cls: retry.status === 'correct' ? 'best' : 'miss' };

  const liveForHere = live && live.fen === currentFen ? live : null;
  const arrows = [];
  if (currentResult && currentResult.bestUci && !['best', 'brilliant', 'great', 'book'].includes(currentResult.cls) && !currentResult.deliversMate) {
    const b = uciToMove(currentResult.bestUci);
    arrows.push({ startSquare: b.from, endSquare: b.to, color: 'rgba(150,188,75,0.85)' });
  }
  if (retry && retry.showAnswer) {
    const b = uciToMove(review.moves[retry.ply].bestUci);
    arrows.length = 0;
    arrows.push({ startSquare: b.from, endSquare: b.to, color: 'rgba(150,188,75,0.9)' });
  }
  if (showBest && !retry && liveForHere?.lines[0]?.pv?.[0]) {
    const b = uciToMove(liveForHere.lines[0].pv[0]);
    if (!arrows.some((a) => a.startSquare === b.from && a.endSquare === b.to)) arrows.push({ startSquare: b.from, endSquare: b.to, color: 'rgba(30,120,230,0.75)' });
  }

  // evaluation shown on the bar
  let barScore = { cp: 0 };
  let barWin = 50;
  if (position.isCheckmate()) {
    barScore = { mate: 0 };
    barWin = turn === 'w' ? 0 : 100;
  } else if (position.isDraw()) {
    barScore = { cp: 0 };
  } else if (review && onMainline) {
    barScore = review.evalsWhite[ply];
    barWin = review.whiteWin[ply];
  } else if (liveForHere?.lines[0]) {
    barScore = scoreWhiteAt(currentFen, lineScore(liveForHere.lines[0]));
    barWin = winPercent(barScore);
  }

  const squareRenderer = ({ square, children }) => (
    <div className="sq" style={squareStyles[square]}>
      {children}
      {legalTargets.some((t) => t.to === square) ? <div className={'sq-dot' + (legalTargets.find((t) => t.to === square).capture ? ' capture' : '')} /> : null}
      {badge && badge.square === square ? <ClassIcon cls={badge.cls} className="sq-badge" /> : null}
    </div>
  );

  const boardOptions = {
    id: 'review-board',
    position: currentFen,
    boardOrientation: orientation,
    arrows,
    squareRenderer,
    allowDrawingArrows: true,
    clearArrowsOnPositionChange: true,
    animationDurationInMs: 160,
    darkSquareStyle: { backgroundColor: '#739552' },
    lightSquareStyle: { backgroundColor: '#ebecd0' },
    darkSquareNotationStyle: { color: '#ebecd0', fontWeight: 700 },
    lightSquareNotationStyle: { color: '#739552', fontWeight: 700 },
    canDragPiece: ({ piece }) => piece.pieceType[0] === turn,
    onPieceDrop: ({ sourceSquare, targetSquare }) => (targetSquare ? tryMove(sourceSquare, targetSquare) : false),
    onSquareClick,
  };

  const h = game.headers || {};
  const topColor = orientation === 'white' ? 'b' : 'w';
  const bottomColor = orientation === 'white' ? 'w' : 'b';
  const nameOf = (c) => (c === 'w' ? h.White : h.Black);
  const ratingOf = (c) => (c === 'w' ? h.WhiteElo : h.BlackElo);
  const opening = bookName(currentFen) || review?.opening || h.Opening || null;

  // ---------- panel content ----------
  const titles = { review: 'Game Review', analysis: 'Analysis', load: 'Load a Game', guide: 'Guide' };
  const tabIcons = { review: Icon.review, analysis: Icon.analysis, load: Icon.load, guide: Icon.help };

  function renderCoach() {
    if (retry) {
      const r = review.moves[retry.ply];
      const side = r.color === 'w' ? 'White' : 'Black';
      const text = {
        waiting: `Find a better move for ${side} than ${r.san}.`,
        again: 'Not quite. Try again!',
        checking: `Checking ${retry.tried}…`,
        correct: `Correct! ${retry.tried} works here.`,
        wrong: `${retry.tried} isn’t it.`,
      }[retry.status];
      return (
        <div className="coach">
          <CoachAvatar />
          <div className="bubble">
            <div className="bubble-title">
              {retry.status === 'correct' ? <ClassIcon cls="best" /> : retry.status === 'wrong' ? <ClassIcon cls="miss" /> : null}
              <span>{text}</span>
            </div>
            {retry.status === 'correct' && r.bestSan && retry.tried !== r.bestSan ? <p>The engine’s top choice was {r.bestSan}.</p> : null}
            <div className="actions">
              {retry.status !== 'correct' ? (
                <button className="btn btn-sm" onClick={() => setRetry({ ...retry, showAnswer: true })}>
                  Show answer
                </button>
              ) : null}
              <button className="btn btn-sm" onClick={() => goTo(retry.ply + 1)}>
                {retry.status === 'correct' ? 'Continue' : 'Back to game'}
              </button>
            </div>
          </div>
        </div>
      );
    }
    if (!review) return null;
    if (variation) {
      const top = liveForHere?.lines[0];
      return (
        <div className="coach">
          <CoachAvatar />
          <div className="bubble">
            <div className="bubble-title">
              <span>Exploring your own line</span>
              {top ? <EvalChip score={scoreWhiteAt(currentFen, lineScore(top))} /> : null}
            </div>
            <p>Play any moves to test ideas. The engine evaluates as you go.</p>
          </div>
        </div>
      );
    }
    if (ply === 0) {
      return (
        <div className="coach">
          <CoachAvatar />
          <div className="bubble">
            <div className="bubble-title">Let’s go through the game move by move.</div>
            <p>Press Next (or the → key) to step forward.</p>
          </div>
        </div>
      );
    }
    const r = currentResult;
    const isError = ERRORS.includes(r.cls);
    return (
      <div className="coach">
        <CoachAvatar />
        <div className="bubble">
          <div className="bubble-title">
            <ClassIcon cls={r.cls} />
            <span>{explainParts(r)[0]}</span>
            <EvalChip score={review.evalsWhite[ply]} />
          </div>
          <p>
            {explainParts(r)[1]}
            {r.cls === 'book' && review.opening ? ` ${bookName(fens[ply]) || review.opening}.` : ''}
            {!['best', 'brilliant', 'great', 'book'].includes(r.cls) && r.bestSan && !r.deliversMate ? ` The best move was ${r.bestSan}.` : ''}
          </p>
          {!['book'].includes(r.cls) && r.bestLine.length && !r.deliversMate ? (
            <p className="muted" style={{ fontSize: 12 }}>
              Engine line: {r.bestLine.slice(0, 6).join(' ')}
            </p>
          ) : null}
          <div className="actions">
            {isError ? (
              <button className="btn btn-sm" onClick={() => { setVariation(null); setRetry({ ply: ply - 1, fen: fens[ply - 1], status: 'waiting' }); }}>
                ↻ Retry
              </button>
            ) : null}
            {!['best', 'brilliant', 'great', 'book'].includes(r.cls) && r.bestUci ? (
              <button className="btn btn-sm" onClick={() => { goTo(ply - 1); setTimeout(() => tryMoveRef.current(r.bestUci.slice(0, 2), r.bestUci.slice(2, 4)), 0); }}>
                Play best ({r.bestSan})
              </button>
            ) : null}
          </div>
        </div>
      </div>
    );
  }

  const tryMoveRef = useRef(tryMove);
  tryMoveRef.current = tryMove;

  // Give each piece a spoken name ("White knight on f3") for screen readers.
  useEffect(() => {
    const names = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
    document.querySelectorAll('#review-board-board [data-square], [id^="review-board-square-"]').forEach((sq) => {
      const square = sq.getAttribute('data-square');
      const btn = sq.querySelector('[role="button"]');
      if (!square || !btn) return;
      const p = position.get(square);
      btn.setAttribute('aria-label', p ? `${p.color === 'w' ? 'White' : 'Black'} ${names[p.type]} on ${square}` : `Square ${square}`);
    });
  });

  function renderSummary() {
    const w = review.summary.w;
    const b = review.summary.b;
    const heroSum = review.summary[hero];
    const acc = heroSum.accuracy;
    let line = 'Here is how the game went.';
    if (acc != null) {
      if (acc >= 90) line = 'Excellent game! You played very accurately.';
      else if (acc >= 80) line = 'A solid game with a few moments to learn from.';
      else if (acc >= 65) line = 'Some good ideas, and a few key moments to look at.';
      else line = 'A tough game. Let’s find where it turned.';
    }
    return (
      <>
        <div className="coach">
          <CoachAvatar />
          <div className="bubble">
            <div className="bubble-title">{line}</div>
            {review.opening ? <p>Opening: {review.opening}</p> : null}
          </div>
        </div>
        <div className="players-row">
          <span className="lbl">Players</span>
          <div className="pcol">
            <span className="nm">{h.White || 'White'}</span>
          </div>
          <div className="pcol">
            <span className="nm">{h.Black || 'Black'}</span>
          </div>
        </div>
        <div className="players-row">
          <span className="lbl">Accuracy</span>
          <div className="acc white">{w.accuracy == null ? '–' : w.accuracy.toFixed(1)}</div>
          <div className="acc black">{b.accuracy == null ? '–' : b.accuracy.toFixed(1)}</div>
        </div>
        <div className="cls-table">
          {CLASSES.map((c) => {
            const zero = !w.counts[c.id] && !b.counts[c.id];
            return (
              <div className={'cls-row' + (zero ? ' zero' : '')} key={c.id}>
                <span className="name">{c.label}</span>
                <span className="num" style={{ color: c.color }}>{w.counts[c.id]}</span>
                <ClassIcon cls={c.id} />
                <span className="num" style={{ color: c.color }}>{b.counts[c.id]}</span>
              </div>
            );
          })}
        </div>
      </>
    );
  }

  function renderReviewTab() {
    if (!game.moves.length) {
      return (
        <div className="card center">
          <p>Load a game to review it.</p>
          <button className="btn btn-green btn-block" onClick={() => setTab('load')}>Load a game</button>
        </div>
      );
    }
    if (reviewing) {
      return (
        <>
          <div className="coach">
            <CoachAvatar />
            <div className="bubble">
              <div className="bubble-title">Reviewing the game…</div>
              <p>The engine is checking every move on your computer. This takes about a minute.</p>
            </div>
          </div>
          <div className="progress"><div style={{ width: `${Math.round(progress * 100)}%` }} /></div>
          <div className="center muted">{Math.round(progress * 100)}%</div>
        </>
      );
    }
    if (!review) {
      return (
        <div className="card center">
          <p>This game hasn’t been reviewed yet.</p>
          <button className="btn btn-green btn-block" onClick={() => startReview(game)} disabled={!!engineError}>Start review</button>
        </div>
      );
    }
    return (
      <>
        <EvalGraph whiteWin={review.whiteWin} moves={review.moves} ply={ply} onSelect={(i) => { setReviewView('moves'); goTo(i); }} />
        {reviewView === 'summary' ? (
          renderSummary()
        ) : (
          <>
            {renderCoach()}
            <MoveList sans={sans} results={review.moves} ply={ply} onSelect={goTo} variation={variation} onSelectVariation={(i) => setVariation({ ...variation, index: i })} onExitVariation={() => setVariation(null)} />
          </>
        )}
      </>
    );
  }

  function renderAnalysisTab() {
    const lines = liveForHere?.lines || [];
    return (
      <>
        {retry || (review && reviewView === 'moves') ? renderCoach() : null}
        <div className="engine-head">
          <button className={'switch' + (engineOn ? ' on' : '')} onClick={() => setEngineOn((v) => !v)} aria-label="Engine on or off" />
          <span>Stockfish 19 (lite){engineOn && liveForHere ? ` · depth ${liveForHere.depth || 0}` : ''}</span>
          <span className="spacer" />
          <button className="btn btn-sm" onClick={() => setShowBest((v) => !v)}>{showBest ? 'Hide' : 'Show'} best move</button>
        </div>
        {engineError ? <div className="error">{engineError}</div> : null}
        {engineOn ? (
          <div>
            {liveForHere?.over ? <div className="muted">{position.isCheckmate() ? 'Checkmate.' : 'The game is over (draw).'}</div> : null}
            {!liveForHere && !reviewing ? <div className="muted">Thinking…</div> : null}
            {reviewing ? <div className="muted">Paused while the game is being reviewed.</div> : null}
            {lines.map((l, k) => {
              const sw = scoreWhiteAt(currentFen, lineScore(l));
              const sanLine = pvToSan(currentFen, l.pv, 10);
              const moveNo = +currentFen.split(' ')[5];
              return (
                <div className="line" key={k} onClick={() => tryMove(l.pv[0].slice(0, 2), l.pv[0].slice(2, 4))} title="Play this move">
                  <span className={'chip ' + (winPercent(sw) >= 50 ? 'white' : 'black')}>{formatScore(sw)}</span>
                  <span className="pv">
                    {turn === 'b' ? `${moveNo}… ` : ''}
                    {sanLine.map((s, j) => {
                      const white = (turn === 'w') === (j % 2 === 0);
                      const num = moveNo + Math.floor((j + (turn === 'b' ? 1 : 0)) / 2);
                      return (
                        <span key={j}>
                          {white ? `${num}. ` : ''}
                          {s}{' '}
                        </span>
                      );
                    })}
                  </span>
                </div>
              );
            })}
          </div>
        ) : null}
        {opening ? <div className="opening">Opening: <b>{opening}</b></div> : null}
        <MoveList sans={sans} results={review?.moves} ply={ply} onSelect={goTo} variation={variation} onSelectVariation={(i) => setVariation({ ...variation, index: i })} onExitVariation={() => setVariation(null)} />
        {!game.moves.length && !variation ? <div className="muted">Move the pieces to explore, or load a game.</div> : null}
        <div className="row">
          <input className="input" readOnly value={currentFen} aria-label="Position (FEN)" onFocus={(e) => e.target.select()} />
          <button className="btn btn-sm" onClick={() => navigator.clipboard?.writeText(currentFen).then(() => showToast('Position copied'))}>Copy</button>
        </div>
      </>
    );
  }

  function renderLoadTab() {
    return (
      <>
        <form className="field" onSubmit={fetchGames}>
          <label htmlFor="user">Your chess.com games</label>
          <div className="row">
            <input id="user" className="input" placeholder="chess.com username" value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="off" spellCheck="false" />
            <button className="btn" type="submit">Find</button>
          </div>
          <span className="hint">Uses chess.com’s free public game data. No login needed.</span>
        </form>
        {gamesState ? <div className="muted" style={{ fontSize: 14 }}>{gamesState}</div> : null}
        {games && games.length ? (
          <div className="games">
            {games.slice(0, 50).map((g) => {
              const d = describeGame(g, username);
              return (
                <button key={g.url || g.uuid} className="game-row" onClick={() => loadGame(g.pgn, { heroColor: d.color })}>
                  <span className={'result ' + d.outcome}>{d.outcome === 'win' ? '+' : d.outcome === 'loss' ? '−' : '='}</span>
                  <span className="players">
                    <span>○ {d.white}</span>
                    <span>● {d.black}</span>
                  </span>
                  <span className="meta">
                    {d.timeClass}
                    <br />
                    {d.date}
                  </span>
                </button>
              );
            })}
          </div>
        ) : null}

        <div className="field">
          <label htmlFor="pgn">Paste a game (PGN)</label>
          <textarea id="pgn" className="input" placeholder={'[White "You"]\n[Black "Opponent"]\n\n1. e4 e5 2. Nf3 ...'} value={pgnText} onChange={(e) => setPgnText(e.target.value)} />
          <span className="hint">On chess.com: open your game, click Share, choose PGN and copy it.</span>
          <div className="row">
            <select className="input" style={{ flex: '0 0 158px' }} value={hero} onChange={(e) => setHero(e.target.value)} aria-label="I played">
              <option value="w">I played White</option>
              <option value="b">I played Black</option>
            </select>
            <button className="btn btn-green" style={{ flex: 1, fontSize: 17, padding: 10 }} disabled={!pgnText.trim()} onClick={() => loadGame(pgnText, { heroColor: hero })}>
              Review game
            </button>
          </div>
        </div>
        {error ? <div className="error">{error}</div> : null}

        <div className="field">
          <label htmlFor="fen">Or set up a position (FEN)</label>
          <div className="row">
            <input id="fen" className="input" placeholder="rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1" value={fenText} onChange={(e) => setFenText(e.target.value)} />
            <button className="btn" disabled={!fenText.trim()} onClick={() => loadGame(fenText, { autoReview: false })}>Analyse</button>
          </div>
        </div>

        <div className="field">
          <label htmlFor="depth">Review strength</label>
          <select id="depth" className="input" value={depthKey} onChange={(e) => { setDepthKey(e.target.value); localStorage.setItem('mr-depth', e.target.value); }}>
            {Object.entries(DEPTHS).map(([k, v]) => (
              <option key={k} value={k}>{v.label} (depth {v.depth})</option>
            ))}
          </select>
          <span className="hint">Deeper is more precise but slower.</span>
        </div>

        <div className="row">
          <button className="btn" style={{ flex: 1 }} onClick={() => loadGame(SAMPLE_PGN)}>Try a sample game</button>
          <button className="btn" style={{ flex: 1 }} onClick={() => loadGame(START_FEN, { autoReview: false })}>Empty analysis board</button>
        </div>
      </>
    );
  }

  function renderGuideTab() {
    return (
      <>
        <p style={{ margin: 0 }}>Every move gets a label based on how much it changed your chances of winning, measured by the Stockfish engine running on your own computer.</p>
        <div className="legend">
          {CLASSES.map((c) => (
            <div key={c.id}><ClassIcon cls={c.id} /> {c.label}</div>
          ))}
        </div>
        <div className="card" style={{ fontSize: 14 }}>
          <b>Brilliant</b>: a strong move that gives up material on purpose. <b>Great</b>: the only move that holds the position.
          <b> Best</b>: the engine’s first choice. <b>Excellent / Good</b>: close to best. <b>Inaccuracy / Mistake / Blunder</b>: lose a little, a lot, or a decisive amount.
          <b> Miss</b>: your opponent slipped and you didn’t take the chance. <b>Book</b>: a known opening move.
        </div>
        <div className="section-title">Use it on your phone</div>
        <div className="card" style={{ fontSize: 14 }}>
          Open this page in your phone’s browser, then add it to your home screen. <b>iPhone (Safari)</b>: tap Share, then <b>Add to Home Screen</b>. <b>Android (Chrome)</b>: tap the ⋮ menu, then <b>Add to Home screen</b> or <b>Install app</b>. It then opens like an app and keeps working offline.
          To review a game from the chess.com app: open the game, tap Share, copy the PGN, and paste it under <b>Games</b>.
          {installPrompt ? (
            <div style={{ marginTop: 10 }}>
              <button className="btn btn-green btn-block" style={{ fontSize: 17, padding: 10 }} onClick={installApp}>Install as an app</button>
            </div>
          ) : null}
        </div>
        <div className="section-title">Use it as a browser extension (computer)</div>
        <div className="card" style={{ fontSize: 14 }}>
          {!inExtension ? (
            <>
              <a href="move-review-extension.zip" download style={{ fontWeight: 700 }}>Download the extension (.zip)</a> and unzip it.{' '}
            </>
          ) : null}
          In Chrome or Edge, open <b>Extensions</b>, turn on <b>Developer mode</b>, click <b>Load unpacked</b> and pick the unzipped folder. Then click its icon in the toolbar to open it, or use the green <b>Free review</b> button that appears on chess.com game pages. Phone browsers don’t run extensions, so on a phone use the home-screen app instead.
        </div>
        <div className="section-title">Shortcuts</div>
        <div className="card" style={{ fontSize: 14 }}>← / → step through moves · Home / End jump to start or end · F flips the board · drag or click pieces to try your own moves · right-click drag draws arrows.</div>
      </>
    );
  }

  const body = { review: renderReviewTab, analysis: renderAnalysisTab, load: renderLoadTab, guide: renderGuideTab }[tab]();
  const showNext = tab === 'review' && review && reviewView === 'moves' && !retry;

  return (
    <div className="app">
      <aside className="sidebar">
        <a className="brand" href="#" onClick={(e) => { e.preventDefault(); setTab('load'); }}>
          <BrandMark />
          <span>Move<b>Review</b></span>
        </a>
        {['review', 'analysis', 'load', 'guide'].map((t) => (
          <button key={t} className={'nav-item' + (tab === t ? ' active' : '')} onClick={() => setTab(t)}>
            {tabIcons[t]}
            {{ review: 'Review', analysis: 'Analysis', load: 'Games', guide: 'Guide' }[t]}
          </button>
        ))}
        {installPrompt ? (
          <button className="nav-item install-btn" onClick={installApp}>
            {Icon.load}
            Install app
          </button>
        ) : null}
        <div className="sidebar-foot">Free game review. Stockfish runs on your computer.</div>
      </aside>

      <div className="content">
      <main className="main">
        <div className="board-col">
          <EvalBar scoreWhite={barScore} whiteWin={barWin} orientation={orientation} />
          <div className="board-stack">
            <PlayerBar name={nameOf(topColor)} rating={ratingOf(topColor)} color={topColor} fen={currentFen} toMove={turn === topColor} />
            <div className="board-wrap">
              <Chessboard options={boardOptions} />
            </div>
            <PlayerBar name={nameOf(bottomColor)} rating={ratingOf(bottomColor)} color={bottomColor} fen={currentFen} toMove={turn === bottomColor} />
          </div>
        </div>

        <section className="panel">
          <div className="panel-head">
            {tabIcons[tab]}
            {titles[tab]}
          </div>
          <div className="tabs" role="tablist">
            {['review', 'analysis', 'load'].map((t) => (
              <button key={t} role="tab" aria-selected={tab === t} className={'tab' + (tab === t ? ' active' : '')} onClick={() => setTab(t)}>
                {tabIcons[t]}
                {{ review: 'Review', analysis: 'Analysis', load: 'New Game' }[t]}
              </button>
            ))}
          </div>
          <div className="panel-body">{body}</div>
          {tab === 'review' || tab === 'analysis' ? (
            <div className="panel-foot">
              {tab === 'review' && review && reviewView === 'summary' ? (
                <button className="btn btn-green btn-block" onClick={() => { setReviewView('moves'); goTo(1); }}>Start Review</button>
              ) : null}
              {showNext ? (
                <div className="row">
                  <button className="btn" style={{ flex: '0 0 auto' }} onClick={() => setReviewView('summary')}>Summary</button>
                  <button className="btn btn-green" style={{ flex: 1 }} onClick={() => step(1)} disabled={!variation && ply >= game.moves.length}>Next</button>
                </div>
              ) : null}
              <div className="nav-controls">
                <button className="btn" onClick={() => goTo(0)} aria-label="First move">{Icon.first}</button>
                <button className="btn" onClick={() => step(-1)} aria-label="Previous move">{Icon.prev}</button>
                <button className="btn" onClick={() => step(1)} aria-label="Next move">{Icon.next}</button>
                <button className="btn" onClick={() => goTo(game.moves.length)} aria-label="Last move">{Icon.last}</button>
                <button className="btn" onClick={() => setOrientation((o) => (o === 'white' ? 'black' : 'white'))} aria-label="Flip board">{Icon.flip}</button>
              </div>
            </div>
          ) : null}
        </section>
      </main>
      <footer className="site-foot">
        Analysis by Stockfish 19 (GPL-3.0), running on your own computer · Pieces from react-chessboard (MIT) · Not affiliated with chess.com
      </footer>
      </div>
      {toast ? <div className="toast">{toast}</div> : null}
    </div>
  );
}

function EvalChip({ score }) {
  const white = winPercent(score) >= 50;
  return <span className={'ev' + (white ? ' white' : '')}>{formatScore(score)}</span>;
}

function CoachAvatar() {
  return (
    <div className="coach-avatar" aria-hidden="true">
      <Piece code="wN" />
    </div>
  );
}

function BrandMark() {
  return (
    <svg className="brand-mark" viewBox="0 0 30 30" aria-hidden="true">
      <rect x="1" y="1" width="28" height="28" rx="6" fill="#81b64c" />
      <rect x="6" y="6" width="9" height="9" fill="#ebecd0" />
      <rect x="15" y="15" width="9" height="9" fill="#ebecd0" />
      <rect x="15" y="6" width="9" height="9" fill="#45753c" />
      <rect x="6" y="15" width="9" height="9" fill="#45753c" />
      <circle cx="22" cy="22" r="6" fill="#26c2a3" stroke="#fff" strokeWidth="1.6" />
      <text x="22" y="25.2" textAnchor="middle" fontSize="8" fontWeight="900" fill="#fff" fontFamily="system-ui, Arial">!!</text>
    </svg>
  );
}
