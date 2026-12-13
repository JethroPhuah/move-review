// Reads games from chess.com's free public data (https://api.chess.com/pub/...).
import { Chess } from 'chess.js';
// No login is needed; only finished games are published there.

const API = 'https://api.chess.com/pub/player';

async function getJson(url) {
  let res;
  try {
    res = await fetch(url);
  } catch {
    throw new Error('Couldn’t reach chess.com right now. Check your connection and try again, or paste the game’s PGN below instead.');
  }
  if (res.status === 404) throw new Error('That username was not found on chess.com.');
  if (!res.ok) throw new Error(`chess.com answered with an error (${res.status}). Try again in a moment.`);
  return res.json();
}

export async function listArchives(username) {
  const u = encodeURIComponent(username.trim().toLowerCase());
  const data = await getJson(`${API}/${u}/games/archives`);
  return data.archives || [];
}

// Newest games first, from the latest `months` monthly archives.
export async function recentGames(username, months = 2) {
  const archives = await listArchives(username);
  const picked = archives.slice(-months).reverse();
  const games = [];
  for (const url of picked) {
    const data = await getJson(url);
    games.push(...(data.games || []).filter((g) => g.pgn && (!g.rules || g.rules === 'chess')).reverse());
  }
  return games;
}

export async function findGameByUrl(usernames, gameUrl, months = 3) {
  const id = (gameUrl.match(/(\d+)\/?$/) || [])[1];
  for (const name of usernames) {
    if (!name) continue;
    try {
      const archives = await listArchives(name);
      for (const url of archives.slice(-months).reverse()) {
        const data = await getJson(url);
        const g = (data.games || []).find((x) => x.url && id && x.url.endsWith('/' + id));
        if (g) return { game: g, username: name };
      }
    } catch {
      /* try the next name */
    }
  }
  return null;
}

export function describeGame(g, username) {
  const me = username ? username.toLowerCase() : '';
  const isWhite = g.white?.username?.toLowerCase() === me;
  const mine = isWhite ? g.white : g.black;
  let outcome = 'draw';
  if (mine) {
    if (mine.result === 'win') outcome = 'win';
    else if (['checkmated', 'resigned', 'timeout', 'abandoned', 'lose', 'bughousepartnerlose'].includes(mine.result)) outcome = 'loss';
  }
  const date = g.end_time ? new Date(g.end_time * 1000) : null;
  return {
    white: `${g.white?.username ?? '?'} (${g.white?.rating ?? '?'})`,
    black: `${g.black?.username ?? '?'} (${g.black?.rating ?? '?'})`,
    color: isWhite ? 'w' : 'b',
    outcome,
    timeClass: g.time_class || '',
    date: date ? date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : '',
  };
}

// chess.com stores a game's moves in a compact code ("TCN"): two characters per
// move, one for the from-square and one for the to-square (promotions folded in).
const TCN = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!?{~}(^)[_]@#$,./&-*++=';

function decodeTcn(code) {
  const sq = (n) => TCN[n % 8] + (Math.floor(n / 8) + 1);
  const moves = [];
  for (let i = 0; i + 1 < code.length; i += 2) {
    const from = TCN.indexOf(code[i]);
    let to = TCN.indexOf(code[i + 1]);
    let promotion;
    if (to > 63) {
      promotion = 'qnrbkp'[Math.floor((to - 64) / 3)];
      to = from + (from < 16 ? -8 : 8) + ((to - 1) % 3) - 1;
    }
    moves.push({ from: sq(from), to: sq(to), promotion });
  }
  return moves;
}

// Builds a PGN from a chess.com game's move code and headers.
export function pgnFromTcn(code, headers = {}) {
  const chess = headers.FEN ? new Chess(headers.FEN) : new Chess();
  for (const m of decodeTcn(code)) chess.move(m);
  for (const [k, v] of Object.entries(headers)) chess.header(k, String(v));
  return chess.pgn();
}
