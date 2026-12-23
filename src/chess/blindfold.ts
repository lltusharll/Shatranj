import {Chess, Color, PieceSymbol, Square} from 'chess.js';

export interface ClassicGame {
  id: string;
  title: string;
  players: string;
  year: number;
  difficulty: 'Beginner' | 'Intermediate' | 'Advanced';
  theme: string;
  summary: string;
  movesSan: string[];
}

// Iconic, memorable short master games ideal for blindfold visualization practice.
// Every move sequence is verified legal with chess.js.
export const CLASSIC_BLINDFOLD_GAMES: ClassicGame[] = [
  {
    id: 'legals-mate',
    title: "Légal's Mate",
    players: 'Légal vs Saint Brie',
    year: 1750,
    difficulty: 'Beginner',
    theme: 'Queen sacrifice · Minor-piece mate',
    summary:
      'A crisp 7-move miniature where White ignores a pin on the knight and sacrifices the queen to weave an unforgettable checkmate with two knights and a bishop.',
    movesSan: [
      'e4', 'e5', 'Nf3', 'd6', 'Bc4', 'Bg4', 'Nc3', 'g6', 'Nxe5', 'Bxd1', 'Bxf7+', 'Ke7', 'Nd5#',
    ],
  },
  {
    id: 'reti-tartakower',
    title: 'Vienna Miniature',
    players: 'Réti vs Tartakower',
    year: 1910,
    difficulty: 'Beginner',
    theme: 'Double check · Queen sacrifice',
    summary:
      'One of the shortest master games ever played. In just 11 moves, White sacrifices the queen on d8 to unleash a fatal double check from bishop and rook.',
    movesSan: [
      'e4', 'c6', 'd4', 'd5', 'Nc3', 'dxe4', 'Nxe4', 'Nf6', 'Qd3', 'e5', 'dxe5', 'Qa5+',
      'Bd2', 'Qxe5', 'O-O-O', 'Nxe4', 'Qd8+', 'Kxd8', 'Bg5+', 'Kc7', 'Bd8#',
    ],
  },
  {
    id: 'opera-game',
    title: 'The Opera Game',
    players: 'Paul Morphy vs Duke & Count',
    year: 1858,
    difficulty: 'Intermediate',
    theme: 'Development · Pins · Back-rank sacrifice',
    summary:
      'Played inside a Paris opera box, Morphy’s masterpiece is the single best game for practicing blindfold visualization—every move carries a crystal-clear threat culminating in Qb8+.',
    movesSan: [
      'e4', 'e5', 'Nf3', 'd6', 'd4', 'Bg4', 'dxe5', 'Bxf3', 'Qxf3', 'dxe5', 'Bc4', 'Nf6',
      'Qb3', 'Qe7', 'Nc3', 'c6', 'Bg5', 'b5', 'Nxb5', 'cxb5', 'Bxb5+', 'Nbd7', 'O-O-O', 'Rd8',
      'Rxd7', 'Rxd7', 'Rd1', 'Qe6', 'Bxd7+', 'Nxd7', 'Qb8+', 'Nxb8', 'Rd8#',
    ],
  },
  {
    id: 'caro-smothered',
    title: 'Six-Move Smothered Mate',
    players: 'Classic Opening Trap',
    year: 1920,
    difficulty: 'Beginner',
    theme: 'Smothered mate · Pin',
    summary:
      'A brilliant reminder to watch the center carefully. Black’s knight hops to d3 delivering checkmate because White’s e-pawn is pinned or the king has zero flight squares.',
    movesSan: [
      'e4', 'c6', 'd4', 'd5', 'Nc3', 'dxe4', 'Nxe4', 'Nd7', 'Qe2', 'Ngf6', 'Nd6#',
    ],
  },
  {
    id: 'immortal-game',
    title: 'The Immortal Game',
    players: 'Anderssen vs Kieseritzky',
    year: 1851,
    difficulty: 'Advanced',
    theme: 'King hunt · Both rooks & queen sacrificed',
    summary:
      'The most famous romantic attacking game in chess history. Anderssen sacrifices both rooks and his queen, finishing checkmate with just two knights and a bishop.',
    movesSan: [
      'e4', 'e5', 'f4', 'exf4', 'Bc4', 'Qh4+', 'Kf1', 'b5', 'Bxb5', 'Nf6', 'Nf3', 'Qh6',
      'd3', 'Nh5', 'Nh4', 'Qg5', 'Nf5', 'c6', 'g4', 'Nf6', 'Rg1', 'cxb5', 'h4', 'Qg6',
      'h5', 'Qg5', 'Qf3', 'Ng8', 'Bxf4', 'Qf6', 'Nc3', 'Bc5', 'Nd5', 'Qxb2', 'Bd6', 'Bxg1',
      'e5', 'Qxa1+', 'Ke2', 'Na6', 'Nxg7+', 'Kd8', 'Qf6+', 'Nxf6', 'Be7#',
    ],
  },
  {
    id: 'gibaud-lazard',
    title: 'Six-Move Queen Ambush',
    players: 'Gibaud vs Lazard',
    year: 1924,
    difficulty: 'Beginner',
    theme: 'Tactical trap · Opening blunder',
    summary:
      'A lightning-fast Paris miniature that punishes greedy pawn play. Easy to hold completely in your head from move 1 to checkmate!',
    movesSan: [
      'd4', 'Nf6', 'Nd2', 'e5', 'dxe5', 'Ng4', 'h3', 'Ne3', 'fxe3', 'Qh4+', 'g3', 'Qxg3#',
    ],
  },
  {
    id: 'blackburne-shilling',
    title: 'Blackburne Shilling Mate',
    players: 'Classic Italian Trap',
    year: 1890,
    difficulty: 'Beginner',
    theme: 'Smothered mate · Greed punished',
    summary:
      'A famous 7-move counter-trap where Black offers the e5 pawn, lures the knight to f7, and finishes with a classic smothered knight mate on f3.',
    movesSan: [
      'e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nd4', 'Nxe5', 'Qg5', 'Nxf7', 'Qxg2', 'Rf1', 'Qxe4+', 'Be2', 'Nf3#',
    ],
  },
  {
    id: 'bodens-mate',
    title: "Boden's Mate",
    players: 'Schulder vs Boden',
    year: 1853,
    difficulty: 'Intermediate',
    theme: 'Queen sacrifice · Crisscross bishops',
    summary:
      'The origin of one of the prettiest mating patterns in chess: Black sacrifices the queen on c3 so two slicing bishops deliver mate against a queenside castled king.',
    movesSan: [
      'e4', 'e5', 'Nf3', 'd6', 'c3', 'f5', 'Bc4', 'Nf6', 'd4', 'fxe4', 'dxe5', 'exf3',
      'exf6', 'Qxf6', 'gxf3', 'Nc6', 'f4', 'Bd7', 'Be3', 'O-O-O', 'Nd2', 'Re8', 'Qf3', 'Bf5',
      'O-O-O', 'd5', 'Bxd5', 'Qxc3+', 'bxc3', 'Ba3#',
    ],
  },
  {
    id: 'lasker-thomas',
    title: 'The King Hunt',
    players: 'Emanuel Lasker vs George Thomas',
    year: 1912,
    difficulty: 'Intermediate',
    theme: 'Queen sacrifice · King march',
    summary:
      'A jaw-dropping visualization classic: Lasker sacrifices his queen on h7 and drives the Black king from g8 all the way down the board to g1 before ending with Kd2#.',
    movesSan: [
      'd4', 'e6', 'Nf3', 'f5', 'Nc3', 'Nf6', 'Bg5', 'Be7', 'Bxf6', 'Bxf6', 'e4', 'fxe4',
      'Nxe4', 'b6', 'Ne5', 'O-O', 'Bd3', 'Bb7', 'Qh5', 'Qe7', 'Qxh7+', 'Kxh7', 'Nxf6+', 'Kh6',
      'Neg4+', 'Kg5', 'h4+', 'Kf4', 'g3+', 'Kf3', 'Be2+', 'Kg2', 'Rh2+', 'Kg1', 'Kd2#',
    ],
  },
  {
    id: 'paulsen-morphy',
    title: "Morphy's Queen Sacrifice",
    players: 'Louis Paulsen vs Paul Morphy',
    year: 1857,
    difficulty: 'Intermediate',
    theme: 'Deflection · Queen sacrifice on f3',
    summary:
      'In the first American Chess Congress, Morphy stunned the world by sacrificing his queen for a bishop on f3, ripping open the white king with unstoppable mating threats.',
    movesSan: [
      'e4', 'e5', 'Nf3', 'Nc6', 'Nc3', 'Nf6', 'Bb5', 'Bc5', 'O-O', 'O-O', 'Nxe5', 'Re8',
      'Nxc6', 'dxc6', 'Bc4', 'b5', 'Be2', 'Nxe4', 'Nxe4', 'Rxe4', 'Bf3', 'Re6', 'c3', 'Qd3',
      'b4', 'Bb6', 'a4', 'bxa4', 'Qxa4', 'Bd7', 'Qa6', 'Qxf3', 'gxf3', 'Rg6+', 'Kh1', 'Bh3',
    ],
  },
  {
    id: 'evergreen-game',
    title: 'The Evergreen Game',
    players: 'Anderssen vs Dufresne',
    year: 1852,
    difficulty: 'Advanced',
    theme: 'Evans Gambit · Decoy & discovered mate',
    summary:
      'A crowning jewel of 19th-century tactics. White unleashes a flurry of sacrifices culminating in Qxd7+ and Bxe7#, making it an unforgettable advanced visualization test.',
    movesSan: [
      'e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5', 'b4', 'Bxb4', 'c3', 'Ba5', 'd4', 'exd4',
      'O-O', 'd3', 'Qb3', 'Qf6', 'e5', 'Qg6', 'Re1', 'Nge7', 'Ba3', 'b5', 'Qxb5', 'Rb8',
      'Qa4', 'Bb6', 'Nbd2', 'Bb7', 'Ne4', 'Qf5', 'Bxd3', 'Qh5', 'Nf6+', 'gxf6', 'exf6', 'Rg8',
      'Rad1', 'Qxf3', 'Rxe7+', 'Nxe7', 'Qxd7+', 'Kxd7', 'Bf5+', 'Ke8', 'Bd7+', 'Kf8', 'Bxe7#',
    ],
  },
];

const PIECE_WORDS: Record<PieceSymbol, string> = {
  p: 'pawn',
  n: 'knight',
  b: 'bishop',
  r: 'rook',
  q: 'queen',
  k: 'king',
};

const FILES = 'abcdefgh';

/**
 * Determine whether a square like "e4" is a light or dark square.
 */
export function getSquareColor(sq: string): 'light' | 'dark' {
  const f = FILES.indexOf(sq[0].toLowerCase());
  const r = Number(sq[1]) - 1;
  return (f + r) % 2 === 1 ? 'light' : 'dark';
}

export function randomSquare(): Square {
  const f = FILES[Math.floor(Math.random() * 8)];
  const r = Math.floor(Math.random() * 8) + 1;
  return (f + r) as Square;
}

export type QuizDrillKind =
  | 'color'
  | 'knight'
  | 'knight-path'
  | 'diagonal'
  | 'attack'
  | 'relation'
  | 'sequence';

export interface BlindfoldDrill {
  kind: QuizDrillKind;
  question: string;
  answer: string;
  options: string[];
  explanation: string;
  /** Optional move notation shown above question for sequence drills */
  contextText?: string;
}

const KNIGHT_DIRS = [
  [2, 1], [2, -1], [-2, 1], [-2, -1],
  [1, 2], [1, -2], [-1, 2], [-1, -2],
];

function knightShortestPath(from: Square, to: Square): Square[] {
  if (from === to) return [from];
  const queue: Square[][] = [[from]];
  const visited = new Set<string>([from]);
  while (queue.length > 0) {
    const path = queue.shift()!;
    const last = path[path.length - 1];
    const fc = FILES.indexOf(last[0]);
    const fr = Number(last[1]) - 1;
    for (const [df, dr] of KNIGHT_DIRS) {
      const nf = fc + df;
      const nr = fr + dr;
      if (nf < 0 || nf >= 8 || nr < 0 || nr >= 8) continue;
      const next = (FILES[nf] + (nr + 1)) as Square;
      if (visited.has(next)) continue;
      const nextPath = [...path, next];
      if (next === to) return nextPath;
      visited.add(next);
      queue.push(nextPath);
    }
  }
  return [from];
}

function canPieceAttack(piece: PieceSymbol, from: Square, to: Square): boolean {
  if (from === to) return false;
  const df = Math.abs(FILES.indexOf(from[0]) - FILES.indexOf(to[0]));
  const dr = Math.abs(Number(from[1]) - Number(to[1]));
  if (piece === 'n') return (df === 2 && dr === 1) || (df === 1 && dr === 2);
  if (piece === 'b') return df === dr && df > 0;
  if (piece === 'r') return df === 0 || dr === 0;
  if (piece === 'q') return df === 0 || dr === 0 || df === dr;
  if (piece === 'k') return df <= 1 && dr <= 1;
  return false;
}

const SEQUENCE_TEMPLATES: Array<{moves: string[]; askPieceLabel: string; answerSq: string; hint: string}> = [
  {
    moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6', 'Ba4'],
    askPieceLabel: "White's light-squared bishop",
    answerSq: 'a4',
    hint: 'It stepped f1 → b5, got nudged by a6, and retreated to a4.',
  },
  {
    moves: ['d4', 'd5', 'c4', 'e6', 'Nc3', 'Nf6', 'Bg5', 'Be7', 'Bxf6'],
    askPieceLabel: "White's dark-squared bishop",
    answerSq: 'f6',
    hint: 'It moved c1 → g5 and then captured Black’s knight on f6.',
  },
  {
    moves: ['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'g6'],
    askPieceLabel: "White's king knight",
    answerSq: 'd4',
    hint: 'The knight went g1 → f3 and then recaptured the pawn on d4.',
  },
  {
    moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5', 'b4', 'Bxb4', 'c3', 'Ba5'],
    askPieceLabel: "Black's dark-squared bishop",
    answerSq: 'a5',
    hint: 'It went f8 → c5, took on b4, and dropped back to a5.',
  },
  {
    moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Nc3', 'Nf6', 'Bb5', 'Nd4', 'Nxd4', 'exd4'],
    askPieceLabel: "Black's e-pawn",
    answerSq: 'd4',
    hint: 'Black’s pawn on e5 recaptured White’s knight on d4.',
  },
  {
    moves: ['d4', 'Nf6', 'c4', 'g6', 'Nc3', 'Bg7', 'e4', 'd6', 'Nf3', 'O-O'],
    askPieceLabel: "Black's kingside rook",
    answerSq: 'f8',
    hint: 'After castling kingside (O-O), the h8 rook lands on f8.',
  },
  {
    moves: ['e4', 'e6', 'd4', 'd5', 'Nc3', 'Bb4', 'e5', 'c5', 'a3', 'Bxc3+'],
    askPieceLabel: "Black's dark-squared bishop",
    answerSq: 'c3',
    hint: 'It went f8 → b4 and captured the knight on c3 with check.',
  },
  {
    moves: ['e4', 'c6', 'd4', 'd5', 'Nc3', 'dxe4', 'Nxe4', 'Bf5', 'Ng3', 'Bg6'],
    askPieceLabel: "White's queen knight",
    answerSq: 'g3',
    hint: 'It went b1 → c3 → e4, got attacked by Bf5, and hopped to g3.',
  },
  {
    moves: ['e4', 'e5', 'Nf3', 'Nf6', 'Nxe5', 'd6', 'Nf3', 'Nxe4', 'd4', 'd5'],
    askPieceLabel: "White's king knight",
    answerSq: 'f3',
    hint: 'It went g1 → f3 → e5, and retreated back to f3 after ...d6.',
  },
  {
    moves: ['d4', 'd5', 'Bf4', 'Nf6', 'e3', 'c5', 'c3', 'Nc6', 'Nd2', 'Qb6'],
    askPieceLabel: "Black's queen",
    answerSq: 'b6',
    hint: 'In the London System, Black’s queen slides out to b6 to pressure b2 and d4.',
  },
];

export const QUIZ_DRILL_LABELS: Array<{id: QuizDrillKind | 'mixed'; label: string}> = [
  {id: 'mixed', label: 'Mixed'},
  {id: 'color', label: 'Colors'},
  {id: 'knight', label: 'Knight 1-Move'},
  {id: 'knight-path', label: 'Knight Path'},
  {id: 'diagonal', label: 'Diagonals'},
  {id: 'attack', label: 'Piece Sight'},
  {id: 'relation', label: 'Line Match'},
  {id: 'sequence', label: 'Move Track'},
];

export function generateVisualizationDrill(kind?: QuizDrillKind): BlindfoldDrill {
  const allKinds: QuizDrillKind[] = ['color', 'knight', 'knight-path', 'diagonal', 'attack', 'relation', 'sequence'];
  const pick = kind ?? allKinds[Math.floor(Math.random() * allKinds.length)];

  if (pick === 'color') {
    const sq = randomSquare();
    const ans = getSquareColor(sq);
    const fIdx = FILES.indexOf(sq[0]) + 1;
    const rNum = Number(sq[1]);
    return {
      kind: 'color',
      question: `Is ${sq} a light or dark square?`,
      answer: ans === 'light' ? 'Light' : 'Dark',
      options: ['Light', 'Dark'],
      explanation: `File ${sq[0]} is #${fIdx} and rank is ${rNum}. ${fIdx} + ${rNum} = ${fIdx + rNum} (${(fIdx + rNum) % 2 === 0 ? 'even → dark, just like a1' : 'odd → light, just like h1'}).`,
    };
  }

  if (pick === 'knight') {
    const from = randomSquare();
    const valid = new Set<string>();
    const [fc, fr] = [FILES.indexOf(from[0]), Number(from[1]) - 1];
    for (const [df, dr] of KNIGHT_DIRS) {
      const nf = fc + df;
      const nr = fr + dr;
      if (nf >= 0 && nf < 8 && nr >= 0 && nr < 8) valid.add(FILES[nf] + (nr + 1));
    }
    const target = Math.random() < 0.45 && valid.size > 0
      ? (Array.from(valid)[Math.floor(Math.random() * valid.size)] as Square)
      : randomSquare();
    const isReachable = valid.has(target);
    const exampleList = Array.from(valid).slice(0, 4).join(', ');
    return {
      kind: 'knight',
      question: `Can a knight jump from ${from} to ${target} in 1 move?`,
      answer: isReachable ? 'Yes' : 'No',
      options: ['Yes', 'No'],
      explanation: isReachable
        ? `Yes — ${from} to ${target} is an L-shape (2 squares one way, 1 square the other).`
        : `No — from ${from}, a knight only reaches squares like ${exampleList}. A knight always lands on the opposite color square!`,
    };
  }

  if (pick === 'knight-path') {
    const from = randomSquare();
    let to = randomSquare();
    while (to === from) to = randomSquare();
    const path = knightShortestPath(from, to);
    const steps = path.length - 1;
    const clamped = Math.min(4, Math.max(1, steps));
    return {
      kind: 'knight-path',
      question: `What is the fewest moves for a knight from ${from} to ${to}?`,
      answer: `${clamped}`,
      options: ['1', '2', '3', '4'],
      explanation: `Minimum ${steps} move${steps === 1 ? '' : 's'}. One shortest route: ${path.join(' → ')}. Remember knights flip square color on every single hop!`,
    };
  }

  if (pick === 'attack') {
    const pieces: PieceSymbol[] = ['b', 'r', 'q', 'n', 'k'];
    const piece = pieces[Math.floor(Math.random() * pieces.length)];
    const from = randomSquare();
    let to = randomSquare();
    while (to === from) to = randomSquare();
    // Bias ~45% toward true attacks so drills stay exciting
    if (Math.random() < 0.42) {
      const candidates: Square[] = [];
      for (const f of FILES) {
        for (let r = 1; r <= 8; r++) {
          const sq = (f + r) as Square;
          if (sq !== from && canPieceAttack(piece, from, sq)) candidates.push(sq);
        }
      }
      if (candidates.length > 0) to = candidates[Math.floor(Math.random() * candidates.length)];
    }
    const ok = canPieceAttack(piece, from, to);
    const pName = PIECE_WORDS[piece];
    return {
      kind: 'attack',
      question: `On an empty board, does a ${pName} on ${from} attack ${to}?`,
      answer: ok ? 'Yes' : 'No',
      options: ['Yes', 'No'],
      explanation: ok
        ? `Yes — a ${pName} on ${from} controls ${to}.`
        : `No — a ${pName} on ${from} does not reach ${to} in a single move.`,
    };
  }

  if (pick === 'relation') {
    const a = randomSquare();
    let b = randomSquare();
    while (b === a) b = randomSquare();
    const df = Math.abs(FILES.indexOf(a[0]) - FILES.indexOf(b[0]));
    const dr = Math.abs(Number(a[1]) - Number(b[1]));
    let ans = 'None';
    let why = `File distance is ${df} and rank distance is ${dr}, so they share no straight line or diagonal.`;
    if (df === 0) {
      ans = 'Same file';
      why = `Both squares sit on the ${a[0]}-file (rooks and queens connect them).`;
    } else if (dr === 0) {
      ans = 'Same rank';
      why = `Both squares sit on rank ${a[1]} (rooks and queens connect them).`;
    } else if (df === dr) {
      ans = 'Same diagonal';
      why = `File distance (${df}) equals rank distance (${dr}), so bishops and queens connect them.`;
    }
    return {
      kind: 'relation',
      question: `How are ${a} and ${b} aligned?`,
      answer: ans,
      options: ['Same file', 'Same rank', 'Same diagonal', 'None'],
      explanation: why,
    };
  }

  if (pick === 'sequence') {
    const tpl = SEQUENCE_TEMPLATES[Math.floor(Math.random() * SEQUENCE_TEMPLATES.length)];
    const wrongPool = new Set<string>([tpl.answerSq]);
    while (wrongPool.size < 4) {
      wrongPool.add(randomSquare());
    }
    const opts = Array.from(wrongPool).sort(() => Math.random() - 0.5);
    const formatted = tpl.moves
      .map((m, i) => (i % 2 === 0 ? `${Math.floor(i / 2) + 1}. ${m}` : m))
      .join(' ');
    return {
      kind: 'sequence',
      contextText: formatted,
      question: `After those moves, which square is ${tpl.askPieceLabel} on?`,
      answer: tpl.answerSq,
      options: opts,
      explanation: `${tpl.answerSq}! ${tpl.hint}`,
    };
  }

  // Diagonal sightline drill
  const a = randomSquare();
  let b = randomSquare();
  while (b === a) b = randomSquare();
  const df = Math.abs(FILES.indexOf(a[0]) - FILES.indexOf(b[0]));
  const dr = Math.abs(Number(a[1]) - Number(b[1]));
  const sameDiag = df === dr && df > 0;
  return {
    kind: 'diagonal',
    question: `Are ${a} and ${b} on the same bishop diagonal?`,
    answer: sameDiag ? 'Yes' : 'No',
    options: ['Yes', 'No'],
    explanation: sameDiag
      ? `Yes — file distance (${df}) equals rank distance (${dr}), so a bishop slides straight between ${a} and ${b}.`
      : `No — file distance is ${df} and rank distance is ${dr}. For the same diagonal, those two numbers must match.`,
  };
}

export interface FlashPiece {
  sq: Square;
  type: PieceSymbol;
  color: Color;
}

export interface FlashRecallDrill {
  pieces: FlashPiece[];
  target: FlashPiece;
}

/**
 * Generate a 4–6 piece memory flash position for blindfold recall practice.
 */
export function generateFlashRecallDrill(pieceCount = 5): FlashRecallDrill {
  const pool: Array<{type: PieceSymbol; color: Color}> = [
    {type: 'k', color: 'w'},
    {type: 'k', color: 'b'},
    {type: 'q', color: 'w'},
    {type: 'r', color: 'b'},
    {type: 'n', color: 'w'},
    {type: 'b', color: 'b'},
    {type: 'r', color: 'w'},
    {type: 'n', color: 'b'},
    {type: 'b', color: 'w'},
  ];
  // Guarantee unique (color, type) pairs so the recall question is never ambiguous!
  const chosenTypes = pool.sort(() => Math.random() - 0.5).slice(0, Math.max(3, Math.min(6, pieceCount)));
  const used = new Set<string>();
  const pieces: FlashPiece[] = [];
  for (const item of chosenTypes) {
    let sq = randomSquare();
    while (used.has(sq)) sq = randomSquare();
    used.add(sq);
    pieces.push({...item, sq});
  }
  const target = pieces[Math.floor(Math.random() * pieces.length)];
  return {pieces, target};
}

export interface BlindfoldTechnique {
  title: string;
  tip: string;
}

export const BLINDFOLD_TECHNIQUES: BlindfoldTechnique[] = [
  {
    title: 'Color Parity Anchor',
    tip: 'Remember a1 is dark (1+1=2 even). Odd sums (file + rank) are light squares, even sums are dark—handy for verifying diagonals and bishop checks instantly.',
  },
  {
    title: 'Four-Quadrant Chunking',
    tip: 'Split the board into 4 corners (a1–d4, e1–h4, a5–d8, e5–h8) instead of tracking 64 loose squares. Your brain remembers clusters far faster than raw lists.',
  },
  {
    title: '3-Move Mental Recap',
    tip: 'Every 3 full moves in Notation Play, pause and mentally picture both kings, queens, and any loose/hanging pieces before reading the next move.',
  },
  {
    title: 'Knight Color Flip',
    tip: 'A knight always switches square color every move. If it starts on dark, it can only reach light in 1 or 3 moves, and dark in 2 or 4 moves.',
  },
  {
    title: 'Track Changes, Not Static Pieces',
    tip: 'Don’t re-render the whole board every turn—only update the piece that moved, what got captured, and any newly opened lines behind it.',
  },
  {
    title: 'Play Miniatures Backwards',
    tip: 'Pick a short Classic Game (like Légal’s Mate), read it once with Peek off, then try calling out the final checkmate square and piece locations from memory.',
  },
];

/**
 * Smart plain-English explanation when a user enters an invalid or illegal SAN move in Blindfold Play.
 */
export function explainInvalidBlindfoldMove(fen: string, rawInput: string): string {
  const input = rawInput.trim();
  if (!input) return 'Type a move in standard notation — for example e4, Nf3, Qxd5, or O-O.';

  const chess = new Chess(fen);
  const turn: Color = chess.turn();
  const side = turn === 'w' ? 'White' : 'Black';
  const legal = chess.moves({verbose: true});
  const legalSans = legal.map((m) => m.san);

  // Normalize user's castle syntax (0-0 -> O-O)
  const normalized = input.replace(/0-0-0/g, 'O-O-O').replace(/0-0/g, 'O-O');

  // 1. Castling mistakes
  if (/^O-O(-O)?$/i.test(normalized)) {
    const isLong = normalized.length > 3;
    if (chess.inCheck()) {
      return `You can’t castle right now because the ${side} king is in check. Get out of check first!`;
    }
    const rights = chess.getCastlingRights(turn);
    if (isLong && !rights.q) return `${side} no longer has queenside castling rights.`;
    if (!isLong && !rights.k) return `${side} no longer has kingside castling rights.`;
    const backRank = turn === 'w' ? '1' : '8';
    const between = isLong ? [`b${backRank}`, `c${backRank}`, `d${backRank}`] : [`f${backRank}`, `g${backRank}`];
    const blocked = between.find((sq) => chess.get(sq as Square));
    if (blocked) {
      const p = chess.get(blocked as Square)!;
      return `Cannot castle ${isLong ? 'queenside' : 'kingside'} yet — your ${PIECE_WORDS[p.type]} on ${blocked} is in the way.`;
    }
    return `Cannot castle because the king would pass through or land on an attacked square.`;
  }

  // 2. Ambiguous move check (e.g., two knights can go to d2)
  const destMatch = normalized.match(/([a-h][1-8])[+#]?$/);
  const pieceLetterMatch = normalized.match(/^([NBRQK])/);
  const destSq = destMatch ? (destMatch[1] as Square) : null;
  const intendedPiece: PieceSymbol | null = pieceLetterMatch
    ? (pieceLetterMatch[1].toLowerCase() as PieceSymbol)
    : /^[a-h]/.test(normalized)
    ? 'p'
    : null;

  if (destSq && intendedPiece) {
    const matching = legal.filter((m) => m.piece === intendedPiece && m.to === destSq);
    if (matching.length > 1) {
      const froms = matching.map((m) => m.from).join(' and ');
      return `Ambiguous move — two ${PIECE_WORDS[intendedPiece]}s can reach ${destSq} (from ${froms}). Try writing ${matching[0].san} or ${matching[1].san}.`;
    }

    // Wrong check/capture symbol?
    if (matching.length === 1) {
      return `Almost! The legal notation for that move is "${matching[0].san}".`;
    }

    // Check if the destination square has the player's own piece
    const occupant = chess.get(destSq);
    if (occupant && occupant.color === turn) {
      return `Your own ${PIECE_WORDS[occupant.type]} is already sitting on ${destSq}.`;
    }

    // Check if user is in check and move doesn't resolve it
    if (chess.inCheck()) {
      const sample = legalSans.slice(0, 4).join(', ');
      return `The ${side} king is currently in check, so "${input}" doesn’t resolve it. Legal escapes include: ${sample}.`;
    }

    // Check if a piece could reach there geometrically except for leaving the king in check (pinned!)
    const anyPiece = chess.board().flat().filter((p) => p && p.color === turn && p.type === intendedPiece);
    if (anyPiece.length === 0) {
      return `${side} has no ${PIECE_WORDS[intendedPiece]} left on the board.`;
    }

    const otherSquares = legal
      .filter((m) => m.piece === intendedPiece)
      .map((m) => m.san)
      .slice(0, 5);
    if (otherSquares.length > 0) {
      return `No ${side} ${PIECE_WORDS[intendedPiece]} can legally move to ${destSq} (it may be blocked, wrong diagonal/path, or pinned to your king). Legal ${PIECE_WORDS[intendedPiece]} moves: ${otherSquares.join(', ')}.`;
    }
    return `Your ${PIECE_WORDS[intendedPiece]} has no legal moves right now — it may be blocked or pinned to your king.`;
  }

  // 3. Unrecognized syntax
  if (!destMatch) {
    return `"${input}" doesn’t look like a valid square or move. Try formats like e4, Nf3, Bxf7+, exd5, or O-O.`;
  }

  return `"${input}" isn’t legal here. Currently it’s ${side} to move (try something like ${legalSans.slice(0, 3).join(', ')}).`;
}
