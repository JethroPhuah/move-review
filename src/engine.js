// A small wrapper around the Stockfish web worker (UCI protocol).
// One Engine runs one search at a time; `analyze` queues, `analyzeLatest`
// cancels whatever is running and keeps only the newest request.

const ENGINE_URL = 'engine/stockfish-19-lite-single.js';

function parseInfo(line) {
  if (!line.startsWith('info ') || !line.includes(' pv ') || !line.includes(' score ')) return null;
  if (line.includes(' lowerbound') || line.includes(' upperbound')) return null;
  const t = line.split(' ');
  const out = { multipv: 1 };
  for (let i = 1; i < t.length; i++) {
    const k = t[i];
    if (k === 'depth') out.depth = +t[++i];
    else if (k === 'multipv') out.multipv = +t[++i];
    else if (k === 'nodes') out.nodes = +t[++i];
    else if (k === 'score') {
      const kind = t[++i];
      const v = +t[++i];
      if (kind === 'cp') out.cp = v;
      else out.mate = v;
    } else if (k === 'pv') {
      out.pv = t.slice(i + 1);
      break;
    }
  }
  return out;
}

export class Engine {
  constructor() {
    this.worker = new Worker(ENGINE_URL);
    this.handlers = new Set();
    this.worker.onmessage = (e) => {
      const line = typeof e.data === 'string' ? e.data : String(e.data);
      for (const h of [...this.handlers]) h(line);
    };
    this.worker.onerror = (e) => {
      this.failed = e.message || 'The chess engine could not start.';
    };
    this.queue = Promise.resolve();
    this.ready = this.init();
    this.searching = false;
    this.latestToken = 0;
  }

  send(cmd) {
    this.worker.postMessage(cmd);
  }

  waitFor(prefix) {
    return new Promise((resolve) => {
      const h = (line) => {
        if (line.startsWith(prefix)) {
          this.handlers.delete(h);
          resolve(line);
        }
      };
      this.handlers.add(h);
    });
  }

  async init() {
    const ok = this.waitFor('uciok');
    this.send('uci');
    await ok;
    this.send('setoption name Hash value 32');
    const r = this.waitFor('readyok');
    this.send('isready');
    await r;
  }

  // Runs one search. Resolves with { lines: [{cp|mate, pv, depth}], bestmove, depth }.
  _search(fen, { depth = 16, multipv = 1, movetime, onInfo } = {}) {
    return new Promise((resolve) => {
      const lines = [];
      let lastDepth = 0;
      const h = (line) => {
        if (line.startsWith('info ')) {
          const info = parseInfo(line);
          if (!info || !info.pv || !info.pv.length) return;
          const idx = info.multipv - 1;
          if (info.depth > lastDepth && idx === 0) lastDepth = info.depth;
          lines[idx] = { cp: info.cp, mate: info.mate, pv: info.pv, depth: info.depth };
          if (onInfo) onInfo({ lines: lines.filter(Boolean).slice(), depth: lastDepth });
        } else if (line.startsWith('bestmove')) {
          this.handlers.delete(h);
          this.searching = false;
          const best = line.split(' ')[1];
          resolve({ lines: lines.filter(Boolean), bestmove: best === '(none)' ? null : best, depth: lastDepth });
        }
      };
      this.handlers.add(h);
      this.searching = true;
      this.send(`setoption name MultiPV value ${multipv}`);
      this.send(`position fen ${fen}`);
      this.send(movetime ? `go depth ${depth} movetime ${movetime}` : `go depth ${depth}`);
    });
  }

  analyze(fen, opts) {
    const job = this.queue.then(() => this.ready).then(() => this._search(fen, opts));
    this.queue = job.catch(() => {});
    return job;
  }

  // Stops any running search and starts this one; older pending requests are dropped.
  analyzeLatest(fen, opts) {
    const token = ++this.latestToken;
    if (this.searching) this.send('stop');
    const job = this.queue
      .then(() => this.ready)
      .then(() => (token === this.latestToken ? this._search(fen, opts) : null));
    this.queue = job.catch(() => {});
    return job;
  }

  stop() {
    this.latestToken++;
    if (this.searching) this.send('stop');
  }

  newGame() {
    this.send('ucinewgame');
  }

  terminate() {
    this.worker.terminate();
  }
}
