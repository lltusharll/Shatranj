export interface OpeningInfo {
  eco: string;
  name: string;
  moves: string; // space-separated SAN
}

// Curated opening book covering major classical & modern lines for instant offline Book classification & opening names.
const OPENINGS: OpeningInfo[] = [
  {eco: 'C50', name: 'Italian Game', moves: 'e4 e5 Nf3 Nc6 Bc4'},
  {eco: 'C53', name: 'Giuoco Piano', moves: 'e4 e5 Nf3 Nc6 Bc4 Bc5 c3'},
  {eco: 'C54', name: 'Giuoco Pianissimo', moves: 'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3'},
  {eco: 'C55', name: 'Two Knights Defense', moves: 'e4 e5 Nf3 Nc6 Bc4 Nf6'},
  {eco: 'C57', name: 'Fried Liver Attack', moves: 'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Nxd5'},
  {eco: 'C51', name: 'Evans Gambit', moves: 'e4 e5 Nf3 Nc6 Bc4 Bc5 b4'},
  {eco: 'C60', name: 'Ruy Lopez', moves: 'e4 e5 Nf3 Nc6 Bb5'},
  {eco: 'C65', name: 'Ruy Lopez: Berlin Defense', moves: 'e4 e5 Nf3 Nc6 Bb5 Nf6'},
  {eco: 'C68', name: 'Ruy Lopez: Exchange Variation', moves: 'e4 e5 Nf3 Nc6 Bb5 a6 Bxc6'},
  {eco: 'C70', name: 'Ruy Lopez: Morphy Defense', moves: 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4'},
  {eco: 'C78', name: 'Ruy Lopez: Closed', moves: 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O'},
  {eco: 'C44', name: 'Scotch Game', moves: 'e4 e5 Nf3 Nc6 d4'},
  {eco: 'C45', name: 'Scotch Game: Classical', moves: 'e4 e5 Nf3 Nc6 d4 exd4 Nxd4'},
  {eco: 'C42', name: 'Petrov Defense', moves: 'e4 e5 Nf3 Nf6'},
  {eco: 'C41', name: 'Philidor Defense', moves: 'e4 e5 Nf3 d6'},
  {eco: 'C46', name: 'Three Knights / Four Knights', moves: 'e4 e5 Nf3 Nc6 Nc3 Nf6'},
  {eco: 'C30', name: "King's Gambit", moves: 'e4 e5 f4'},
  {eco: 'C25', name: 'Vienna Game', moves: 'e4 e5 Nc3'},
  {eco: 'C23', name: "Bishop's Opening", moves: 'e4 e5 Bc4'},
  {eco: 'C20', name: "King's Pawn Game", moves: 'e4 e5'},
  {eco: 'B20', name: 'Sicilian Defense', moves: 'e4 c5'},
  {eco: 'B21', name: 'Sicilian: Smith-Morra Gambit', moves: 'e4 c5 d4 cxd4 c3'},
  {eco: 'B22', name: 'Sicilian: Alapin Variation', moves: 'e4 c5 c3'},
  {eco: 'B23', name: 'Sicilian: Closed', moves: 'e4 c5 Nc3'},
  {eco: 'B30', name: 'Sicilian: Rossolimo Variation', moves: 'e4 c5 Nf3 Nc6 Bb5'},
  {eco: 'B33', name: 'Sicilian: Sveshnikov Variation', moves: 'e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 Nf6 Nc3 e5'},
  {eco: 'B40', name: 'Sicilian: Kan / Taimanov Setup', moves: 'e4 c5 Nf3 e6'},
  {eco: 'B50', name: 'Sicilian: Open', moves: 'e4 c5 Nf3 d6 d4 cxd4 Nxd4'},
  {eco: 'B70', name: 'Sicilian: Dragon Variation', moves: 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 g6'},
  {eco: 'B80', name: 'Sicilian: Scheveningen', moves: 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 e6'},
  {eco: 'B90', name: 'Sicilian: Najdorf Variation', moves: 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6'},
  {eco: 'B96', name: 'Sicilian: Najdorf Main Line', moves: 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Bg5'},
  {eco: 'B10', name: 'Caro-Kann Defense', moves: 'e4 c6'},
  {eco: 'B12', name: 'Caro-Kann: Advance Variation', moves: 'e4 c6 d4 d5 e5'},
  {eco: 'B13', name: 'Caro-Kann: Exchange Variation', moves: 'e4 c6 d4 d5 exd5 cxd5'},
  {eco: 'B14', name: 'Caro-Kann: Panov Attack', moves: 'e4 c6 d4 d5 exd5 cxd5 c4'},
  {eco: 'B18', name: 'Caro-Kann: Classical', moves: 'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5'},
  {eco: 'C00', name: 'French Defense', moves: 'e4 e6'},
  {eco: 'C01', name: 'French: Exchange Variation', moves: 'e4 e6 d4 d5 exd5 exd5'},
  {eco: 'C02', name: 'French: Advance Variation', moves: 'e4 e6 d4 d5 e5'},
  {eco: 'C03', name: 'French: Tarrasch Variation', moves: 'e4 e6 d4 d5 Nd2'},
  {eco: 'C11', name: 'French: Classical', moves: 'e4 e6 d4 d5 Nc3 Nf6'},
  {eco: 'C15', name: 'French: Winawer Variation', moves: 'e4 e6 d4 d5 Nc3 Bb4'},
  {eco: 'B01', name: 'Scandinavian Defense', moves: 'e4 d5'},
  {eco: 'B02', name: 'Alekhine Defense', moves: 'e4 Nf6'},
  {eco: 'B06', name: 'Modern Defense', moves: 'e4 g6'},
  {eco: 'B07', name: 'Pirc Defense', moves: 'e4 d6 d4 Nf6 Nc3'},
  {eco: 'D00', name: "Queen's Pawn Game", moves: 'd4 d5'},
  {eco: 'D02', name: 'London System', moves: 'd4 d5 Nf3 Nf6 Bf4'},
  {eco: 'D02', name: 'London System', moves: 'd4 d5 Bf4'},
  {eco: 'D00', name: 'London System', moves: 'd4 Nf6 Bf4'},
  {eco: 'D06', name: "Queen's Gambit", moves: 'd4 d5 c4'},
  {eco: 'D10', name: 'Slav Defense', moves: 'd4 d5 c4 c6'},
  {eco: 'D15', name: 'Slav Defense: Main Line', moves: 'd4 d5 c4 c6 Nf3 Nf6 Nc3'},
  {eco: 'D20', name: "Queen's Gambit Accepted", moves: 'd4 d5 c4 dxc4'},
  {eco: 'D30', name: "Queen's Gambit Declined", moves: 'd4 d5 c4 e6'},
  {eco: 'D35', name: "Queen's Gambit Declined: Exchange", moves: 'd4 d5 c4 e6 Nc3 Nf6 cxd5 exd5'},
  {eco: 'D37', name: "Queen's Gambit Declined: Classical", moves: 'd4 d5 c4 e6 Nc3 Nf6 Nf3'},
  {eco: 'D43', name: 'Semi-Slav Defense', moves: 'd4 d5 c4 e6 Nc3 Nf6 Nf3 c6'},
  {eco: 'D70', name: 'Grünfeld Defense', moves: 'd4 Nf6 c4 g6 Nc3 d5'},
  {eco: 'E00', name: 'Catalan Opening', moves: 'd4 Nf6 c4 e6 g3 d5'},
  {eco: 'E12', name: "Queen's Indian Defense", moves: 'd4 Nf6 c4 e6 Nf3 b6'},
  {eco: 'E20', name: 'Nimzo-Indian Defense', moves: 'd4 Nf6 c4 e6 Nc3 Bb4'},
  {eco: 'E60', name: "King's Indian Defense", moves: 'd4 Nf6 c4 g6 Nc3 Bg7'},
  {eco: 'E61', name: "King's Indian Defense: Classical", moves: 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6'},
  {eco: 'A40', name: 'Benoni / Indian Game', moves: 'd4 Nf6'},
  {eco: 'A56', name: 'Benoni Defense', moves: 'd4 Nf6 c4 c5 d5'},
  {eco: 'A80', name: 'Dutch Defense', moves: 'd4 f5'},
  {eco: 'A45', name: 'Trompowsky Attack', moves: 'd4 Nf6 Bg5'},
  {eco: 'A00', name: "King's Pawn Opening", moves: 'e4'},
  {eco: 'A40', name: "Queen's Pawn Opening", moves: 'd4'},
  {eco: 'A10', name: 'English Opening', moves: 'c4'},
  {eco: 'A20', name: 'English: Reversed Sicilian', moves: 'c4 e5'},
  {eco: 'A30', name: 'English: Symmetrical', moves: 'c4 c5'},
  {eco: 'A04', name: 'Réti Opening', moves: 'Nf3'},
  {eco: 'A05', name: 'Réti: King’s Indian Attack', moves: 'Nf3 Nf6 g3'},
  {eco: 'A09', name: 'Réti Opening', moves: 'Nf3 d5 c4'},
  {eco: 'A02', name: "Bird's Opening", moves: 'f4'},
  {eco: 'A01', name: 'Nimzo-Larsen Attack', moves: 'b3'},
  {eco: 'C40', name: "King's Knight Opening", moves: 'e4 e5 Nf3'},
  {eco: 'C47', name: 'Four Knights Game', moves: 'e4 e5 Nf3 Nc6 Nc3 Nf6'},
  {eco: 'D04', name: 'Colle System', moves: 'd4 d5 Nf3 Nf6 e3'},
];

const SORTED_OPENINGS = [...OPENINGS].sort(
  (a, b) => b.moves.split(' ').length - a.moves.split(' ').length
);

const BOOK_PREFIXES = new Set<string>();
for (const op of OPENINGS) {
  const parts = op.moves.split(' ');
  for (let i = 1; i <= parts.length; i++) {
    BOOK_PREFIXES.add(parts.slice(0, i).join(' '));
  }
}

export function detectOpening(sanHistory: string[]): OpeningInfo | null {
  if (sanHistory.length === 0) return null;
  const joined = sanHistory.join(' ');
  for (const op of SORTED_OPENINGS) {
    if (joined === op.moves || joined.startsWith(op.moves + ' ')) {
      return op;
    }
  }
  return null;
}

export function isBookPosition(sanHistory: string[]): boolean {
  if (sanHistory.length === 0 || sanHistory.length > 12) return false;
  return BOOK_PREFIXES.has(sanHistory.join(' '));
}
