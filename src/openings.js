import { Chess } from 'chess.js';

// Well-known opening lines (names are standard chess terminology).
// Each position reached along a line counts as "book".
const LINES = [
  ['King\'s Pawn Opening', 'e4'],
  ['Queen\'s Pawn Opening', 'd4'],
  ['English Opening', 'c4'],
  ['Réti Opening', 'Nf3'],
  ['Bird\'s Opening', 'f4'],
  ['King\'s Fianchetto Opening', 'g3'],
  ['Nimzo-Larsen Attack', 'b3'],
  ['Open Game', 'e4 e5'],
  ['King\'s Knight Opening', 'e4 e5 Nf3'],
  ['King\'s Knight Opening: Normal Variation', 'e4 e5 Nf3 Nc6'],
  ['Italian Game', 'e4 e5 Nf3 Nc6 Bc4'],
  ['Italian Game: Giuoco Piano', 'e4 e5 Nf3 Nc6 Bc4 Bc5'],
  ['Italian Game: Giuoco Pianissimo', 'e4 e5 Nf3 Nc6 Bc4 Bc5 d3'],
  ['Italian Game: Classical Variation', 'e4 e5 Nf3 Nc6 Bc4 Bc5 c3'],
  ['Italian Game: Classical, Main Line', 'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d4'],
  ['Italian Game: Evans Gambit', 'e4 e5 Nf3 Nc6 Bc4 Bc5 b4'],
  ['Italian Game: Two Knights Defense', 'e4 e5 Nf3 Nc6 Bc4 Nf6'],
  ['Italian Game: Two Knights, Fried Liver Setup', 'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Nxd5'],
  ['Italian Game: Two Knights, Traxler Counterattack', 'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 Bc5'],
  ['Italian Game: Two Knights, Modern Bishop\'s Opening', 'e4 e5 Nf3 Nc6 Bc4 Nf6 d3'],
  ['Ruy Lopez', 'e4 e5 Nf3 Nc6 Bb5'],
  ['Ruy Lopez: Morphy Defense', 'e4 e5 Nf3 Nc6 Bb5 a6'],
  ['Ruy Lopez: Exchange Variation', 'e4 e5 Nf3 Nc6 Bb5 a6 Bxc6'],
  ['Ruy Lopez: Closed', 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7'],
  ['Ruy Lopez: Closed, Main Line', 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 d6 c3 O-O'],
  ['Ruy Lopez: Open Variation', 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Nxe4'],
  ['Ruy Lopez: Berlin Defense', 'e4 e5 Nf3 Nc6 Bb5 Nf6'],
  ['Ruy Lopez: Berlin Defense, Main Line', 'e4 e5 Nf3 Nc6 Bb5 Nf6 O-O Nxe4 d4 Nd6 Bxc6 dxc6 dxe5 Nf5 Qxd8+ Kxd8'],
  ['Scotch Game', 'e4 e5 Nf3 Nc6 d4'],
  ['Scotch Game: Main Line', 'e4 e5 Nf3 Nc6 d4 exd4 Nxd4'],
  ['Four Knights Game', 'e4 e5 Nf3 Nc6 Nc3 Nf6'],
  ['Three Knights Opening', 'e4 e5 Nf3 Nc6 Nc3'],
  ['Petrov\'s Defense', 'e4 e5 Nf3 Nf6'],
  ['Petrov\'s Defense: Classical', 'e4 e5 Nf3 Nf6 Nxe5 d6 Nf3 Nxe4'],
  ['Philidor Defense', 'e4 e5 Nf3 d6'],
  ['Elephant Gambit', 'e4 e5 Nf3 d5'],
  ['Latvian Gambit', 'e4 e5 Nf3 f5'],
  ['King\'s Gambit', 'e4 e5 f4'],
  ['King\'s Gambit Accepted', 'e4 e5 f4 exf4'],
  ['Vienna Game', 'e4 e5 Nc3'],
  ['Bishop\'s Opening', 'e4 e5 Bc4'],
  ['Center Game', 'e4 e5 d4 exd4 Qxd4'],
  ['Danish Gambit', 'e4 e5 d4 exd4 c3'],
  ['Ponziani Opening', 'e4 e5 Nf3 Nc6 c3'],
  ['Sicilian Defense', 'e4 c5'],
  ['Sicilian Defense: Open', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3'],
  ['Sicilian Defense: Najdorf Variation', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6'],
  ['Sicilian Defense: Dragon Variation', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 g6'],
  ['Sicilian Defense: Classical Variation', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 Nc6'],
  ['Sicilian Defense: Scheveningen Variation', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 e6'],
  ['Sicilian Defense: Old Sicilian', 'e4 c5 Nf3 Nc6'],
  ['Sicilian Defense: Sveshnikov Variation', 'e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 Nf6 Nc3 e5'],
  ['Sicilian Defense: Accelerated Dragon', 'e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 g6'],
  ['Sicilian Defense: French Variation', 'e4 c5 Nf3 e6'],
  ['Sicilian Defense: Taimanov Variation', 'e4 c5 Nf3 e6 d4 cxd4 Nxd4 Nc6'],
  ['Sicilian Defense: Kan Variation', 'e4 c5 Nf3 e6 d4 cxd4 Nxd4 a6'],
  ['Sicilian Defense: Alapin Variation', 'e4 c5 c3'],
  ['Sicilian Defense: Closed', 'e4 c5 Nc3'],
  ['Sicilian Defense: Smith-Morra Gambit', 'e4 c5 d4 cxd4 c3'],
  ['Sicilian Defense: Bowdler Attack', 'e4 c5 Bc4'],
  ['Sicilian Defense: Rossolimo Variation', 'e4 c5 Nf3 Nc6 Bb5'],
  ['French Defense', 'e4 e6'],
  ['French Defense: Normal Variation', 'e4 e6 d4 d5'],
  ['French Defense: Advance Variation', 'e4 e6 d4 d5 e5'],
  ['French Defense: Exchange Variation', 'e4 e6 d4 d5 exd5 exd5'],
  ['French Defense: Tarrasch Variation', 'e4 e6 d4 d5 Nd2'],
  ['French Defense: Winawer Variation', 'e4 e6 d4 d5 Nc3 Bb4'],
  ['French Defense: Classical Variation', 'e4 e6 d4 d5 Nc3 Nf6'],
  ['French Defense: Rubinstein Variation', 'e4 e6 d4 d5 Nc3 dxe4'],
  ['Caro-Kann Defense', 'e4 c6'],
  ['Caro-Kann Defense: Advance Variation', 'e4 c6 d4 d5 e5'],
  ['Caro-Kann Defense: Classical Variation', 'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5'],
  ['Caro-Kann Defense: Exchange Variation', 'e4 c6 d4 d5 exd5 cxd5'],
  ['Caro-Kann Defense: Two Knights Attack', 'e4 c6 Nc3 d5 Nf3'],
  ['Scandinavian Defense', 'e4 d5'],
  ['Scandinavian Defense: Main Line', 'e4 d5 exd5 Qxd5 Nc3 Qa5'],
  ['Scandinavian Defense: Modern Variation', 'e4 d5 exd5 Nf6'],
  ['Pirc Defense', 'e4 d6 d4 Nf6 Nc3 g6'],
  ['Modern Defense', 'e4 g6'],
  ['Alekhine\'s Defense', 'e4 Nf6'],
  ['Owen\'s Defense', 'e4 b6'],
  ['Nimzowitsch Defense', 'e4 Nc6'],
  ['Queen\'s Pawn Game', 'd4 d5'],
  ['Queen\'s Gambit', 'd4 d5 c4'],
  ['Queen\'s Gambit Accepted', 'd4 d5 c4 dxc4'],
  ['Queen\'s Gambit Declined', 'd4 d5 c4 e6'],
  ['Queen\'s Gambit Declined: Orthodox Defense', 'd4 d5 c4 e6 Nc3 Nf6 Bg5 Be7'],
  ['Queen\'s Gambit Declined: Exchange Variation', 'd4 d5 c4 e6 Nc3 Nf6 cxd5 exd5'],
  ['Slav Defense', 'd4 d5 c4 c6'],
  ['Semi-Slav Defense', 'd4 d5 c4 c6 Nf3 Nf6 Nc3 e6'],
  ['Albin Countergambit', 'd4 d5 c4 e5'],
  ['Chigorin Defense', 'd4 d5 c4 Nc6'],
  ['London System', 'd4 d5 Bf4'],
  ['London System', 'd4 Nf6 Bf4'],
  ['London System', 'd4 d5 Nf3 Nf6 Bf4'],
  ['London System', 'd4 Nf6 Nf3 d5 Bf4'],
  ['Colle System', 'd4 d5 Nf3 Nf6 e3'],
  ['Jobava London System', 'd4 d5 Nc3 Nf6 Bf4'],
  ['Trompowsky Attack', 'd4 Nf6 Bg5'],
  ['Indian Defense', 'd4 Nf6'],
  ['Indian Game: Normal Variation', 'd4 Nf6 c4'],
  ['King\'s Indian Defense', 'd4 Nf6 c4 g6 Nc3 Bg7'],
  ['King\'s Indian Defense: Normal Variation', 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6'],
  ['King\'s Indian Defense: Classical Variation', 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O Be2 e5'],
  ['Grünfeld Defense', 'd4 Nf6 c4 g6 Nc3 d5'],
  ['Nimzo-Indian Defense', 'd4 Nf6 c4 e6 Nc3 Bb4'],
  ['Queen\'s Indian Defense', 'd4 Nf6 c4 e6 Nf3 b6'],
  ['Bogo-Indian Defense', 'd4 Nf6 c4 e6 Nf3 Bb4+'],
  ['Catalan Opening', 'd4 Nf6 c4 e6 g3'],
  ['Benoni Defense', 'd4 Nf6 c4 c5'],
  ['Modern Benoni', 'd4 Nf6 c4 c5 d5 e6'],
  ['Benko Gambit', 'd4 Nf6 c4 c5 d5 b5'],
  ['Budapest Gambit', 'd4 Nf6 c4 e5'],
  ['Dutch Defense', 'd4 f5'],
  ['Dutch Defense: Stonewall', 'd4 f5 c4 Nf6 g3 e6 Bg2 d5'],
  ['Dutch Defense: Leningrad Variation', 'd4 f5 c4 Nf6 g3 g6'],
  ['Englund Gambit', 'd4 e5'],
  ['Englund Gambit', 'd4 e5 dxe5 Nc6'],
  ['English Opening: Reversed Sicilian', 'c4 e5'],
  ['English Opening: Symmetrical Variation', 'c4 c5'],
  ['English Opening: Anglo-Indian Defense', 'c4 Nf6'],
  ['English Opening: Four Knights', 'c4 e5 Nc3 Nf6 Nf3 Nc6'],
  ['Réti Opening: King\'s Indian Attack', 'Nf3 d5 g3'],
  ['Zukertort Opening', 'Nf3 Nf6'],
];

const book = new Map(); // position key -> opening name

function key(fen) {
  return fen.split(' ').slice(0, 4).join(' ');
}

for (const [name, moves] of LINES) {
  const c = new Chess();
  const sans = moves.split(' ');
  sans.forEach((san, i) => {
    try {
      c.move(san);
    } catch {
      return;
    }
    const k = key(c.fen());
    // Deeper lines name the final position; earlier positions keep any name they already have.
    if (i === sans.length - 1 || !book.has(k)) book.set(k, name);
  });
}

export function bookName(fen) {
  return book.get(key(fen)) || null;
}
