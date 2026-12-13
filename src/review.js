import { Chess } from 'chess.js';
import { bookName } from './openings.js';

export const CLASSES = [
  { id: 'brilliant', label: 'Brilliant', symbol: '!!', color: '#26c2a3' },
  { id: 'great', label: 'Great', symbol: '!', color: '#749bbf' },
  { id: 'best', label: 'Best', symbol: '★', color: '#81b64c' },
  { id: 'excellent', label: 'Excellent', symbol: '👍', color: '#81b64c' },
  { id: 'good', label: 'Good', symbol: '✓', color: '#95b776' },
  { id: 'book', label: 'Book', symbol: '📖', color: '#d5a47d' },
  { id: 'inaccuracy', label: 'Inaccuracy', symbol: '?!', color: '#f7c631' },
  { id: 'mistake', label: 'Mistake', symbol: '?', color: '#ffa459' },
  { id: 'miss', label: 'Miss', symbol: '✕', color: '#ff7769' },
  { id: 'blunder', label: 'Blunder', symbol: '??', color: '#fa412d' },
];
export const CLASS_BY_ID = Object.fromEntries(CLASSES.map((c) => [c.id, c]));

const VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const PIECE_NAME = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };

// ---------- evaluation helpers ----------

// Winning chances (0..100) for the side the score belongs to.
export function winPercent(score) {
  if (!score) return 50;
  if (score.mate != null) return score.mate > 0 ? 100 : score.mate < 0 ? 0 : 50;
  const cp = Math.max(-1000, Math.min(1000, score.cp));
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1);
}

export function negate(score) {
  if (!score) return score;
  return score.mate != null ? { mate: -score.mate } : { cp: -score.cp };
}

export function formatScore(scoreWhite) {
  if (!scoreWhite) return '0.0';
  if (scoreWhite.mate != null) {
    if (scoreWhite.mate === 0) return '#';
    return (scoreWhite.mate > 0 ? 'M' : '-M') + Math.abs(scoreWhite.mate);
  }
  const v = scoreWhite.cp / 100;
  return (v > 0 ? '+' : '') + v.toFixed(Math.abs(v) >= 10 ? 0 : 1);
}

export function uciToMove(uci) {
  return { from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci.length > 4 ? uci[4] : undefined };
}

export function pvToSan(fen, pv, max = 12) {
  const c = new Chess(fen);
  const out = [];
  for (const uci of pv.slice(0, max)) {
    try {
      out.push(c.move(uciToMove(uci)).san);
    } catch {
      break;
    }
  }
  return out;
}

function moveAccuracy(winBefore, winAfter) {
  const d = Math.max(0, winBefore - winAfter);
  const a = 103.1668 * Math.exp(-0.04354 * d) - 3.1669;
  return Math.max(0, Math.min(100, a + 1)); // +1: small uncertainty bonus, as common implementations do
}

// ---------- material / sacrifice detection ----------

function material(chess, color) {
  let s = 0;
  for (const row of chess.board()) for (const p of row) if (p && p.color === color) s += VALUE[p.type];
  return s;
}

// Largest net material the side to move can win by capturing something right away,
// assuming the other side recaptures once if it can (a rough exchange estimate).
function biggestThreat(chess) {
  let best = { gain: 0, square: null, piece: null };
  const moves = chess.moves({ verbose: true });
  for (const m of moves) {
    if (!m.captured) continue;
    const captured = VALUE[m.captured];
    chess.move(m);
    const canRecapture = chess.moves({ verbose: true }).some((r) => r.to === m.to);
    chess.undo();
    const gain = captured - (canRecapture ? VALUE[m.piece] : 0);
    if (gain > best.gain) best = { gain, square: m.to, piece: m.captured };
  }
  return best;
}

// ---------- game parsing ----------

export function parseGame(pgnOrFen) {
  const text = (pgnOrFen || '').trim();
  const chess = new Chess();
  if (/^([rnbqkpRNBQKP1-8]+\/){7}[rnbqkpRNBQKP1-8]+\s+[wb]/.test(text)) {
    chess.load(text);
    return { headers: {}, startFen: chess.fen(), moves: [] };
  }
  chess.loadPgn(text);
  const headers = {};
  for (const [k, v] of Object.entries(chess.getHeaders())) {
    if (v && !/^[?.\s]*$/.test(v) && v !== '????.??.??') headers[k] = v;
  }
  const history = chess.history({ verbose: true });
  const startFen = history.length ? history[0].before : chess.fen();
  return { headers, startFen, moves: history.map((m) => ({ san: m.san, uci: m.from + m.to + (m.promotion || ''), from: m.from, to: m.to, before: m.before, after: m.after, color: m.color, captured: m.captured, piece: m.piece })) };
}

// ---------- full game review ----------

function terminalInfo(fen) {
  const c = new Chess(fen);
  if (c.isCheckmate()) return { score: { mate: 0 }, win: 0, over: 'checkmate' };
  if (c.isDraw() || c.isStalemate()) return { score: { cp: 0 }, win: 50, over: 'draw' };
  return null;
}

/**
 * Analyse every position of the game and classify every move.
 * positions[i] is the position before move i (positions[n] is the final one).
 */
export async function reviewGame(engine, game, { depth = 14, onProgress, isCancelled } = {}) {
  const fens = [game.startFen, ...game.moves.map((m) => m.after)];
  const evals = []; // per position: { lines, best, scoreSTM, win (for side to move) }
  engine.newGame();
  for (let i = 0; i < fens.length; i++) {
    if (isCancelled && isCancelled()) return null;
    const term = terminalInfo(fens[i]);
    if (term) {
      evals.push({ lines: [], best: null, scoreSTM: term.score, win: term.win, over: term.over });
    } else {
      const res = await engine.analyze(fens[i], { depth, multipv: 2 });
      const top = res.lines[0] || { cp: 0, pv: [] };
      const score = top.mate != null ? { mate: top.mate } : { cp: top.cp ?? 0 };
      evals.push({ lines: res.lines, best: res.bestmove, scoreSTM: score, win: winPercent(score) });
    }
    if (onProgress) onProgress((i + 1) / fens.length);
  }
  return classifyGame(game, evals);
}

export function scoreWhiteAt(fen, scoreSTM) {
  const white = fen.split(' ')[1] === 'w';
  return white ? scoreSTM : negate(scoreSTM);
}

export function classifyGame(game, evals) {
  const fens = [game.startFen, ...game.moves.map((m) => m.after)];
  const results = [];
  let inBook = true;
  let opening = null;

  for (let i = 0; i < game.moves.length; i++) {
    const mv = game.moves[i];
    const before = evals[i];
    const after = evals[i + 1];
    const winBefore = before.win; // mover's chances before
    const isBest = before.best === mv.uci;
    // Playing the engine's own choice never "loses" anything; differences then are search noise.
    const winAfter = isBest ? Math.max(100 - after.win, winBefore) : 100 - after.win; // mover's chances after
    const loss = Math.max(0, winBefore - winAfter);
    const bestScoreMover = before.scoreSTM;
    const afterScoreMover = negate(after.scoreSTM);

    let cls;
    const name = bookName(mv.after);
    if (inBook && name && i < 30) {
      cls = 'book';
      opening = name;
    } else {
      inBook = false;
      if (isBest || loss < 0.5) cls = 'best';
      else if (loss <= 2) cls = 'excellent';
      else if (loss <= 5) cls = 'good';
      else if (loss <= 10) cls = 'inaccuracy';
      else if (loss <= 20) cls = 'mistake';
      else cls = 'blunder';
    }

    // Missed mate / a winning position thrown into a merely playable one.
    const missedMate = bestScoreMover.mate != null && bestScoreMover.mate > 0 && !(afterScoreMover.mate != null && afterScoreMover.mate > 0) && after.over !== 'checkmate';

    // "Miss": the opponent just erred and this move failed to punish it.
    const prev = results[i - 1];
    if (['inaccuracy', 'mistake', 'blunder'].includes(cls)) {
      const opponentErred = prev && ['mistake', 'blunder', 'miss'].includes(prev.cls);
      if ((opponentErred && winBefore >= 60 && winAfter >= 35) || (missedMate && winAfter >= 50)) cls = 'miss';
    }

    // Sacrifice check for "brilliant".
    let sacrifice = null;
    if ((cls === 'best' || cls === 'excellent') && !inBook) {
      const c = new Chess(mv.after);
      const threat = biggestThreat(c);
      const capturedNow = mv.captured ? VALUE[mv.captured] : 0;
      const isPromo = mv.uci.length > 4;
      if (threat.gain - capturedNow >= 2 && threat.piece && threat.piece !== 'p' && !isPromo) {
        // It must not simply be a piece that was already hanging before this move.
        const pre = new Chess(mv.before);
        // Pass the turn to see what the opponent was already threatening.
        const parts = mv.before.split(' ');
        parts[1] = parts[1] === 'w' ? 'b' : 'w';
        parts[3] = '-';
        let alreadyHanging = 0;
        try {
          pre.load(parts.join(' '));
          if (!pre.isCheck()) alreadyHanging = biggestThreat(pre).gain;
        } catch {
          alreadyHanging = 0;
        }
        if (threat.gain - capturedNow > alreadyHanging) sacrifice = threat;
      }
    }

    // Not awarded when already completely winning, unless the sacrifice is the way to force mate.
    const matingSac = isBest && bestScoreMover.mate != null && bestScoreMover.mate > 0;
    if (sacrifice && winAfter >= 50 && (winBefore <= 97 || matingSac) && loss <= 2) {
      cls = 'brilliant';
    } else if (cls === 'best' && before.lines.length >= 2 && !inBook) {
      // "Great": the only good move — the second best is much worse.
      const second = before.lines[1];
      const secondWin = winPercent(second.mate != null ? { mate: second.mate } : { cp: second.cp });
      const legal = new Chess(mv.before).moves().length;
      const prevMove = game.moves[i - 1];
      const obviousRecapture = prevMove && prevMove.captured && mv.to === prevMove.to;
      if (legal > 1 && !obviousRecapture && winBefore - secondWin >= 20 && winAfter >= 35 && winBefore <= 97) {
        cls = 'great';
      }
    }

    const bestSan = before.best ? pvToSan(mv.before, [before.best], 1)[0] : null;
    results.push({
      ply: i,
      san: mv.san,
      color: mv.color,
      cls,
      winBefore,
      winAfter,
      loss,
      accuracy: cls === 'book' ? 100 : moveAccuracy(winBefore, winAfter),
      bestUci: before.best,
      bestSan,
      bestLine: before.lines[0] ? pvToSan(mv.before, before.lines[0].pv, 8) : [],
      sacrifice,
      missedMate: missedMate ? bestScoreMover.mate : null,
      allowsMate: afterScoreMover.mate != null && afterScoreMover.mate < 0 ? -afterScoreMover.mate : null,
      deliversMate: after.over === 'checkmate',
    });
  }

  const evalsWhite = evals.map((e, i) => scoreWhiteAt(fens[i], e.scoreSTM));
  const whiteWin = evals.map((e, i) => (fens[i].split(' ')[1] === 'w' ? e.win : 100 - e.win));

  const summary = {};
  for (const color of ['w', 'b']) {
    const mine = results.filter((r) => r.color === color);
    const counts = Object.fromEntries(CLASSES.map((c) => [c.id, 0]));
    mine.forEach((r) => counts[r.cls]++);
    summary[color] = { counts, accuracy: gameAccuracy(mine) };
  }
  return { moves: results, evalsWhite, whiteWin, summary, opening, fens };
}

function gameAccuracy(moves) {
  const accs = moves.filter((m) => m.cls !== 'book').map((m) => m.accuracy);
  if (!accs.length) return moves.length ? 100 : null;
  const mean = accs.reduce((a, b) => a + b, 0) / accs.length;
  const harmonic = accs.length / accs.reduce((a, b) => a + 1 / Math.max(b, 1), 0);
  return (mean + harmonic) / 2;
}

// ---------- coach-style explanation ----------

export function explain(r) {
  return explainParts(r).join(' ');
}

// [headline, details]
export function explainParts(r) {
  if (!r) return ['', ''];
  const c = CLASS_BY_ID[r.cls];
  const parts = [];
  const lead = {
    brilliant: `${r.san} is brilliant!`,
    great: `${r.san} is a great move.`,
    best: `${r.san} is best.`,
    excellent: `${r.san} is excellent.`,
    good: `${r.san} is good.`,
    book: `${r.san} is a book move.`,
    inaccuracy: `${r.san} is an inaccuracy.`,
    mistake: `${r.san} is a mistake.`,
    miss: `${r.san} is a miss.`,
    blunder: `${r.san} is a blunder.`,
  }[c.id];
  parts.push(lead);
  if (r.deliversMate) parts.push('Checkmate!');
  else if (r.cls === 'brilliant' && r.sacrifice) parts.push(`You offered your ${PIECE_NAME[r.sacrifice.piece]} and the position still works in your favour.`);
  else if (r.cls === 'great') parts.push('It was the only move that keeps your position together.');
  else if (r.missedMate) parts.push(`You had a forced checkmate in ${r.missedMate}.`);
  else if (r.allowsMate && ['inaccuracy', 'mistake', 'blunder', 'miss'].includes(r.cls)) parts.push(`This allows checkmate in ${r.allowsMate}.`);
  else if (r.cls === 'miss') parts.push('Your opponent made an error and this move lets them off the hook.');
  else if (['mistake', 'blunder'].includes(r.cls) && r.winAfter < 30) parts.push('This puts you in a losing position.');
  return [parts[0], parts.slice(1).join(' ')];
}
