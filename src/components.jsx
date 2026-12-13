import { defaultPieces } from 'react-chessboard';
import { CLASS_BY_ID, formatScore } from './review.js';

// ---------- classification icon ----------
const TEXT_SYMBOLS = { brilliant: '!!', great: '!', inaccuracy: '?!', mistake: '?', blunder: '??' };

export function ClassIcon({ cls, className = 'ic' }) {
  const c = CLASS_BY_ID[cls];
  if (!c) return null;
  let inner;
  if (TEXT_SYMBOLS[cls]) {
    const t = TEXT_SYMBOLS[cls];
    inner = (
      <text x="12" y={t.length > 1 ? 17 : 17.4} textAnchor="middle" fontSize={t.length > 1 ? 13.5 : 15} fontWeight="900" fill="#fff" fontFamily="system-ui, Arial, sans-serif" letterSpacing={t.length > 1 ? '-1.2' : '0'}>
        {t}
      </text>
    );
  } else if (cls === 'best') {
    inner = <path fill="#fff" d="M12 4.6l2.2 4.6 5 .7-3.6 3.5.9 5-4.5-2.4-4.5 2.4.9-5L4.8 9.9l5-.7z" />;
  } else if (cls === 'excellent') {
    inner = <path fill="#fff" d="M6.5 11h2.6v7.5H6.5zM10.2 11l2.6-5.2c1.2 0 2 .9 2 2.1V10h3c1 0 1.7.9 1.5 1.8l-1.1 5.4c-.2.8-.8 1.3-1.6 1.3h-6.4z" />;
  } else if (cls === 'good') {
    inner = <path fill="none" stroke="#fff" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" d="M7 12.5l3.2 3.2L17 8.8" />;
  } else if (cls === 'book') {
    inner = (
      <g fill="none" stroke="#fff" strokeWidth="1.8" strokeLinejoin="round">
        <path d="M5.5 7.5c2.2-1 4.6-.8 6.5.9v9.4c-1.9-1.7-4.3-1.9-6.5-.9z" fill="#fff" />
        <path d="M18.5 7.5c-2.2-1-4.6-.8-6.5.9v9.4c1.9-1.7 4.3-1.9 6.5-.9z" fill="#fff" />
      </g>
    );
  } else if (cls === 'miss') {
    inner = <path fill="none" stroke="#fff" strokeWidth="2.8" strokeLinecap="round" d="M8 8l8 8M16 8l-8 8" />;
  }
  return (
    <svg className={className} viewBox="0 0 24 24" aria-label={c.label} role="img">
      <circle cx="12" cy="12" r="11" fill={c.color} />
      <circle cx="12" cy="12" r="11" fill="none" stroke="rgba(0,0,0,.18)" strokeWidth="1" />
      {inner}
    </svg>
  );
}

export function Piece({ code, className }) {
  const render = defaultPieces[code];
  if (!render) return null;
  return <span className={className}>{render({ svgStyle: { width: '100%', height: '100%' } })}</span>;
}

// ---------- evaluation bar ----------
export function EvalBar({ scoreWhite, whiteWin, orientation }) {
  const w = Math.max(3, Math.min(97, whiteWin ?? 50));
  const whiteBottom = orientation === 'white';
  const whiteAhead = (whiteWin ?? 50) >= 50;
  const label = formatScore(scoreWhite).replace('+', '');
  const fillStyle = whiteBottom ? { bottom: 0, height: `${w}%` } : { top: 0, height: `${w}%` };
  // Label sits on the side that is ahead, like the original's bar.
  const labelAtBottom = whiteAhead === whiteBottom;
  return (
    <div className="eval-bar" title="Evaluation">
      <div className="eval-fill" style={fillStyle} />
      <div className="eval-text" style={{ [labelAtBottom ? 'bottom' : 'top']: 4, color: whiteAhead ? '#403d39' : '#fff' }}>
        {label}
      </div>
    </div>
  );
}

// ---------- evaluation graph ----------
const GRAPH_DOTS = ['brilliant', 'great', 'inaccuracy', 'mistake', 'miss', 'blunder'];

export function EvalGraph({ whiteWin, moves, ply, onSelect }) {
  const W = 400;
  const H = 84;
  const n = whiteWin.length;
  if (n < 2) return null;
  const x = (i) => (i / (n - 1)) * W;
  const y = (v) => H - (v / 100) * H;
  const pts = whiteWin.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`);
  const area = `M0,${H} L${pts.join(' L')} L${W},${H} Z`;
  function click(e) {
    const r = e.currentTarget.getBoundingClientRect();
    const i = Math.round(((e.clientX - r.left) / r.width) * (n - 1));
    onSelect(Math.max(0, Math.min(n - 1, i)));
  }
  return (
    <svg className="graph" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" onClick={click} role="img" aria-label="Evaluation graph">
      <path d={area} fill="#fff" />
      <line x1="0" x2={W} y1={H / 2} y2={H / 2} stroke="#8b8987" strokeWidth="1" strokeDasharray="2 3" />
      <line x1={x(ply)} x2={x(ply)} y1="0" y2={H} stroke="#81b64c" strokeWidth="2" />
      {moves.map((m, i) =>
        GRAPH_DOTS.includes(m.cls) ? (
          <circle key={i} cx={x(i + 1)} cy={y(whiteWin[i + 1])} r={i + 1 === ply ? 5 : 3.6} fill={CLASS_BY_ID[m.cls].color} stroke="#fff" strokeWidth={i + 1 === ply ? 1.5 : 0.8} vectorEffect="non-scaling-stroke" />
        ) : null,
      )}
    </svg>
  );
}

// ---------- player bar with captured pieces ----------
const START = { p: 8, n: 2, b: 2, r: 2, q: 1 };
const VAL = { p: 1, n: 3, b: 3, r: 5, q: 9 };

function countPieces(fen) {
  const counts = { w: { p: 0, n: 0, b: 0, r: 0, q: 0 }, b: { p: 0, n: 0, b: 0, r: 0, q: 0 } };
  for (const ch of fen.split(' ')[0]) {
    const l = ch.toLowerCase();
    if (!(l in START)) continue;
    counts[ch === l ? 'b' : 'w'][l]++;
  }
  return counts;
}

export function PlayerBar({ name, rating, color, fen, toMove }) {
  const counts = countPieces(fen);
  const opp = color === 'w' ? 'b' : 'w';
  // Pieces this player has captured = opponent pieces missing from the start.
  const captured = [];
  for (const t of ['p', 'n', 'b', 'r', 'q']) {
    const missing = Math.max(0, START[t] - counts[opp][t]);
    for (let i = 0; i < missing; i++) captured.push(t);
  }
  const mat = (c) => Object.entries(counts[c]).reduce((s, [t, k]) => s + VAL[t] * k, 0);
  const adv = mat(color) - mat(opp);
  return (
    <div className="player-bar">
      <div className="avatar">
        <Piece code={color === 'w' ? 'wP' : 'bP'} />
      </div>
      <div style={{ minWidth: 0 }}>
        <div className="player-name">
          {name || (color === 'w' ? 'White' : 'Black')}
          {rating ? <span className="player-rating">({rating})</span> : null}
        </div>
        <div className="captured">
          {captured.map((t, i) => (
            <Piece key={i} className="cap" code={`${opp}${t.toUpperCase()}`} />
          ))}
          {adv > 0 ? <span className="adv">+{adv}</span> : null}
        </div>
      </div>
      <span className="clock-dot" style={{ background: toMove ? '#81b64c' : 'transparent' }} title={toMove ? 'To move' : ''} />
    </div>
  );
}

// ---------- move list ----------
export function MoveList({ sans, results, ply, onSelect, variation, onSelectVariation, onExitVariation }) {
  const rows = [];
  for (let i = 0; i < sans.length; i += 2) rows.push(i);
  const varRow = variation ? (variation.basePly === 0 ? -1 : Math.floor((variation.basePly - 1) / 2) * 2) : null;
  const varLine = variation ? <VariationLine variation={variation} onSelect={onSelectVariation} onExit={onExitVariation} /> : null;
  return (
    <div className="moves">
      {varRow === -1 ? varLine : null}
      {rows.map((i) => (
        <div key={i}>
          <div className="move-row">
            <span className="move-no">{i / 2 + 1}.</span>
            <MoveBtn san={sans[i]} r={results?.[i]} current={!variation && ply === i + 1} onClick={() => onSelect(i + 1)} />
            {sans[i + 1] ? <MoveBtn san={sans[i + 1]} r={results?.[i + 1]} current={!variation && ply === i + 2} onClick={() => onSelect(i + 2)} /> : <span />}
          </div>
          {varRow === i ? varLine : null}
        </div>
      ))}
    </div>
  );
}

function MoveBtn({ san, r, current, onClick }) {
  return (
    <button className={'move' + (current ? ' current' : '')} onClick={onClick}>
      {r ? <ClassIcon cls={r.cls} /> : null}
      {san}
    </button>
  );
}

function VariationLine({ variation, onSelect, onExit }) {
  return (
    <div className="variation">
      <span className="muted">Your line:</span>
      {variation.moves.map((m, k) => (
        <button key={k} className={'move' + (variation.index === k + 1 ? ' current' : '')} onClick={() => onSelect(k + 1)}>
          {m.san}
        </button>
      ))}
      <button className="btn btn-sm" style={{ marginLeft: 'auto' }} onClick={onExit}>
        Back to game
      </button>
    </div>
  );
}

// ---------- small icons ----------
export const Icon = {
  first: (
    <svg viewBox="0 0 24 24"><path fill="currentColor" d="M6 5h2.5v14H6zM19 5.5v13L9.5 12z" /></svg>
  ),
  prev: (
    <svg viewBox="0 0 24 24"><path fill="currentColor" d="M16.5 5v14L6 12z" /></svg>
  ),
  next: (
    <svg viewBox="0 0 24 24"><path fill="currentColor" d="M7.5 5v14L18 12z" /></svg>
  ),
  last: (
    <svg viewBox="0 0 24 24"><path fill="currentColor" d="M15.5 5H18v14h-2.5zM5 5.5v13l9.5-6.5z" /></svg>
  ),
  flip: (
    <svg viewBox="0 0 24 24"><path fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" d="M7 4v15M7 19l-3-3M7 19l3-3M17 20V5M17 5l-3 3M17 5l3 3" /></svg>
  ),
  review: (
    <svg viewBox="0 0 24 24"><path fill="currentColor" d="M12 2.5l2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 16l-5.4 3 1.2-6-4.5-4.2 6.1-.7z" /></svg>
  ),
  analysis: (
    <svg viewBox="0 0 24 24"><path fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" d="M4 19l5-6 4 3 7-9" /><circle cx="20" cy="7" r="1.8" fill="currentColor" /></svg>
  ),
  load: (
    <svg viewBox="0 0 24 24"><path fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" d="M12 4v11M7.5 10.5L12 15l4.5-4.5M5 19h14" /></svg>
  ),
  help: (
    <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth="2" /><path fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" d="M9.6 9.4a2.5 2.5 0 114 2c-.9.6-1.6 1.1-1.6 2.2" /><circle cx="12" cy="17" r="1.2" fill="currentColor" /></svg>
  ),
};
