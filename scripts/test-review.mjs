// Developer check: reviews a game with the real engine under Node (not part of the build).
// Usage: node scripts/test-review.mjs [depth]
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const enginePath = require('stockfish').findEngine('lite-single');

globalThis.Worker = class {
  constructor() {
    this.p = spawn(process.execPath, [enginePath], { stdio: 'pipe' });
    let buf = '';
    this.p.stdout.on('data', (d) => {
      buf += d.toString();
      const lines = buf.split(/\r?\n/);
      buf = lines.pop();
      for (const l of lines) this.onmessage && this.onmessage({ data: l });
    });
  }
  postMessage(cmd) { this.p.stdin.write(cmd + '\n'); }
  terminate() { this.p.kill(); }
};

const { Engine } = await import('../src/engine.js');
const { parseGame, reviewGame, explain } = await import('../src/review.js');

const pgns = {
  opera: `1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7 14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8# 1-0`,
  blunders: `1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6 4. Qxf7# 1-0`,
  trap: `1. e4 e5 2. Nf3 Nc6 3. Bc4 Nd4 4. Nxe5 Qg5 5. Nxf7 Qxg2 6. Rf1 Qxe4+ 7. Be2 Nf3# 0-1`,
  miss: `1. e4 e5 2. Nf3 Qh4 3. d3 Qh5 4. Be2 *`,
};
const depth = +(process.argv[2] || 12);
const eng = new Engine();
const only = process.argv[3];
for (const [name, pgn] of Object.entries(pgns)) {
  if (only && name !== only) continue;
  const t = Date.now();
  const res = await reviewGame(eng, parseGame(pgn), { depth });
  console.log(`\n== ${name} (depth ${depth}, ${((Date.now() - t) / 1000).toFixed(1)}s) opening: ${res.opening}`);
  res.moves.forEach((m, i) => console.log(`${Math.floor(i / 2) + 1}${m.color === 'w' ? '.' : '...'} ${m.san.padEnd(7)} ${m.cls.padEnd(10)} loss=${m.loss.toFixed(1).padStart(5)} best=${m.bestSan}  | ${explain(m)}`));
  console.log('accuracy W', res.summary.w.accuracy?.toFixed(1), 'B', res.summary.b.accuracy?.toFixed(1));
}
eng.terminate();
