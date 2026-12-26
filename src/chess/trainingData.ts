import {Color, Square} from 'chess.js';
import {AnnotationColor, BoardArrow} from '../components/ChessBoard';

export interface BlindCalcDrill {
  id: string;
  title: string;
  difficulty: 'club' | 'tactical' | 'advanced';
  theme: string;
  fen: string;
  side: Color;
  /** Forced/canonical tactical line in SAN starting from `fen` */
  solutionSan: string[];
  explanation: string;
}

export type QuizCategory =
  | 'Pawn Structure'
  | 'Endgame Technique'
  | 'Outposts & Pieces'
  | 'King Safety'
  | 'Trades & Plans';

export interface StrategyQuiz {
  id: string;
  category: QuizCategory;
  kind: 'move' | 'choice';
  title: string;
  fen: string;
  orientation: Color;
  prompt: string;
  choices?: string[];
  correctChoiceIndex?: number;
  acceptedMovesUci?: string[];
  solutionSan?: string;
  highlights?: Array<{square: Square; color: AnnotationColor}>;
  arrows?: BoardArrow[];
  explanation: string;
}

export interface OpeningTrap {
  id: string;
  name: string;
  eco: string;
  trapSide: Color;
  difficulty: 'starter' | 'club' | 'sharp';
  /** Moves from starting position until the fork between executing or refuting the trap */
  setupMovesSan: string[];
  /** Continuing moves to execute the trap once the opponent falls into it (includes opponent blunder(s) and player punishes) */
  executeMovesSan: string[];
  /** Turn index inside full sequence where the defending player can refute the trap instead of walking into it */
  refuteBranchAt: number;
  /** Sequence from `refuteBranchAt` demonstrating how the defending side refutes the trap */
  refuteMovesSan: string[];
  summary: string;
  keyIdea: string;
}

export const BLIND_CALC_DRILLS: BlindCalcDrill[] = [
  {
    id: 'calc-smothered-legacy',
    title: "Philidor's Legacy",
    difficulty: 'tactical',
    theme: 'Smothered Mate',
    fen: '2r2rk1/pp1p1Npp/8/8/8/1Q6/PPP2PPP/6K1 w - - 0 1',
    side: 'w',
    solutionSan: ['Nh6+', 'Kh8', 'Qg8+', 'Rxg8', 'Nf7#'],
    explanation:
      'Double check forces the king to the corner, then a queen sacrifice seals the g8 escape square so Nf7 delivers smothered checkmate.',
  },
  {
    id: 'calc-legal-finish',
    title: 'Pinned Queen Counterstrike',
    difficulty: 'club',
    theme: 'Decoy & Checkmate',
    fen: 'r2qkbnr/ppp2ppp/2np4/4p2b/2B1P3/2N2N1P/PPPP1PP1/R1BQK2R w KQkq - 1 6',
    side: 'w',
    solutionSan: ['Nxe5', 'Bxd1', 'Bxf7+', 'Ke7', 'Nd5#'],
    explanation:
      'White sacrifices the queen on d1 because f7 is vulnerable; the minor pieces coordinate cleanly to mate the exposed king on e7.',
  },
  {
    id: 'calc-backrank-decoy',
    title: 'Queen Decoy on e8',
    difficulty: 'club',
    theme: 'Back-Rank Mate',
    fen: '3qr1k1/1p3ppp/p7/8/8/4Q3/PP3PPP/4R1K1 w - - 0 1',
    side: 'w',
    solutionSan: ['Qxe8+', 'Qxe8', 'Rxe8#'],
    explanation:
      'Calculate cleanly: exchanging queens on e8 drags the defender off the back rank so White’s rook finishes with checkmate.',
  },
  {
    id: 'calc-anastasia-finish',
    title: "Anastasia's Corridor",
    difficulty: 'tactical',
    theme: 'Knight & Rook Mate',
    fen: '5rk1/5ppp/8/4N3/8/8/PP4PP/4RRK1 w - - 0 1',
    side: 'w',
    solutionSan: ['Nd7', 'Rd8', 'Nf6+', 'gxf6', 'Rxf6'],
    explanation:
      'Visualize the knight jump to f6 breaking the kingside shelter while controlling e8.',
  },
  {
    id: 'calc-windmill-clear',
    title: 'Clearance Fork',
    difficulty: 'club',
    theme: 'Knight Fork',
    fen: 'r3k2r/ppp2ppp/2n5/3q4/3P4/2N5/PP3PPP/R2QR1K1 w kq - 0 1',
    side: 'w',
    solutionSan: ['Nxd5+', 'Kd7', 'Nxc7'],
    explanation:
      'Wait no rush—visualize the uncovered check on e1 after capturing the queen with tempo and picking off c7.',
  },
  {
    id: 'calc-damiano-mate',
    title: 'Damiano Corridor Sacrifice',
    difficulty: 'advanced',
    theme: 'Rook Lift & Mate',
    fen: '5rk1/pp3p1p/6p1/3N4/8/7R/PPP3PP/5RK1 w - - 0 1',
    side: 'w',
    solutionSan: ['Nf6+', 'Kg7', 'Rxh7#'],
    explanation:
      'The knight takes away g8 and forces Kg7, allowing the rook on h3 to crash through on h7.',
  },
  {
    id: 'calc-arabian-mate',
    title: 'Arabian Geometry',
    difficulty: 'club',
    theme: 'Rook + Knight Corner',
    fen: '6k1/5p2/5N2/8/8/8/1R6/6K1 w - - 0 1',
    side: 'w',
    solutionSan: ['Rg2+', 'Kh8', 'Rg8#'],
    explanation:
      'Look two moves ahead: the check on g2 pushes the king into the corner where Nf6 covers f7 and h7 for Rg8#.',
  },
  {
    id: 'calc-bishop-pin-win',
    title: 'Overloaded Defender',
    difficulty: 'tactical',
    theme: 'Attraction & Fork',
    fen: '2r3k1/5ppp/p3p3/1p6/3N4/1P2B3/P4PPP/2R3K1 w - - 0 1',
    side: 'w',
    solutionSan: ['Rxc8#'],
    explanation:
      'Notice Black’s back rank has zero luft—visualize the immediate back-rank checkmate before looking for quieter moves.',
  },
  {
    id: 'calc-double-check-mate',
    title: "Morphy's Opera Finish",
    difficulty: 'tactical',
    theme: 'Deflection & Mate',
    fen: '4kb1r/p2n1ppp/4q3/4p1B1/4P3/1Q6/PPP2PPP/2KR4 w k - 0 19',
    side: 'w',
    solutionSan: ['Qb8+', 'Nxb8', 'Rd8#'],
    explanation:
      'Classic Morphy finish: sacrifice the queen on b8 to deflect the knight off d7 so the rook lands on d8 for checkmate.',
  },
  {
    id: 'calc-bodens-mate',
    title: "Boden's Cross-Diagonal Mate",
    difficulty: 'advanced',
    theme: 'Boden Mate',
    fen: '1rkr4/pp1n1ppp/2n5/8/8/2Q5/PP3PPP/5BK1 w - - 0 1',
    side: 'w',
    solutionSan: ['Qxc6+', 'bxc6', 'Ba6#'],
    explanation:
      'Visualize the queen sacrifice on c6 forcing bxc6, which opens the a6–f1 diagonal for the bishop to deliver classic Boden checkmate.',
  },
];

export const QUIZ_CATEGORIES: QuizCategory[] = [
  'Pawn Structure',
  'Endgame Technique',
  'Outposts & Pieces',
  'King Safety',
  'Trades & Plans',
];

export const STRATEGY_QUIZZES: StrategyQuiz[] = [
  {
    id: 'quiz-ps-minority',
    category: 'Pawn Structure',
    kind: 'move',
    title: 'Minority Attack in the Carlsbad',
    fen: 'r2q1rk1/pp1nbppp/2p1pn2/3p4/2PP4/1PN1PN2/P4PPP/R1BQ1RK1 w - - 0 10',
    orientation: 'w',
    prompt:
      'Black has the rigid Carlsbad structure (c6–d5–e6). White wants to launch a queenside minority attack to create a permanent backward c6 pawn. Play the key pawn lever plan.',
    acceptedMovesUci: ['b3b4', 'a2a3', 'c4c5'],
    solutionSan: 'b4',
    highlights: [
      {square: 'c6', color: 'red'},
      {square: 'b5', color: 'green'},
    ],
    arrows: [
      {from: 'b3', to: 'b4', color: '#10b981', opacity: 0.9},
      {from: 'b4', to: 'b5', color: '#f97316', opacity: 0.75},
    ],
    explanation:
      'With b4–b5 (often prepared by Rb1/a4), White clashes against c6. After bxc6 White leaves Black with either an isolated d5 pawn or a weak backward c6 pawn on a half-open file.',
  },
  {
    id: 'quiz-ps-iqp',
    category: 'Pawn Structure',
    kind: 'choice',
    title: 'Fighting Against an Isolated Queen Pawn',
    fen: 'r2q1rk1/pp3ppp/2n1bn2/3p4/8/2N1PN2/PP2BPPP/R2Q1RK1 b - - 0 12',
    orientation: 'b',
    prompt:
      'Black plays WITH an isolated d5 pawn against a solid blockade. What is the single biggest strategic rule for the side FACING an IQP (White)?',
    choices: [
      'Trade minor pieces and lock down d4 with a piece',
      'Push f4–f5 immediately to attack the kingside',
      'Allow d5–d4 so Black opens the center',
      'Trade off the d4 blockader for a rook',
    ],
    correctChoiceIndex: 0,
    highlights: [
      {square: 'd4', color: 'green'},
      {square: 'd5', color: 'red'},
    ],
    arrows: [{from: 'f3', to: 'd4', color: '#10b981', opacity: 0.85}],
    explanation:
      'Against an IQP, trade pieces (especially queens and active minor pieces) and plant a knight on d4. In a simplified endgame, the d5 pawn becomes a static target rather than a dynamic attack base.',
  },
  {
    id: 'quiz-ps-pawn-chain',
    category: 'Pawn Structure',
    kind: 'move',
    title: 'Attacking the Base of the Pawn Chain',
    fen: 'rnbqkbnr/pp3ppp/4p3/2ppP3/3P4/8/PPP2PPP/RNBQKBNR b KQkq - 0 4',
    orientation: 'b',
    prompt:
      'White has built the e5–d4 pawn chain (classic French structure). Find the principled move attacking the base of White’s chain.',
    acceptedMovesUci: ['c5d4'],
    solutionSan: 'cxd4',
    highlights: [{square: 'd4', color: 'red'}],
    arrows: [{from: 'c5', to: 'd4', color: '#ef4444', opacity: 0.85}],
    explanation:
      'As Nimzowitsch taught, strike at the base (d4) first with c5 and cxd4 (or f6 later). Attacking the tip before undermining the base only strengthens White’s center.',
  },
  {
    id: 'quiz-ps-bad-bishop',
    category: 'Pawn Structure',
    kind: 'choice',
    title: 'Color Complex & Good vs. Bad Bishop',
    fen: '4k3/pp3ppp/2p1p3/3pP3/3P4/2P5/PP3PPP/4K3 w - - 0 1',
    orientation: 'w',
    prompt:
      'Both sides have locked pawns on light squares (c3–d4–e5 for White; c6–d5–e6 for Black). Which minor piece is strongest in this closed pawn structure?',
    choices: [
      'A dark-squared bishop (operates outside the pawn chain)',
      'A light-squared bishop (defends the pawn base)',
      'Both bishops are equally restricted',
      'Bishops are always stronger than knights here',
    ],
    correctChoiceIndex: 0,
    highlights: [
      {square: 'c3', color: 'orange'},
      {square: 'd4', color: 'orange'},
      {square: 'e5', color: 'orange'},
    ],
    explanation:
      'When your central pawns sit on light squares, your light-squared bishop is blocked by your own pawns ("bad bishop"), whereas the dark-squared bishop moves freely between the chains.',
  },
  {
    id: 'quiz-eg-opposition',
    category: 'Endgame Technique',
    kind: 'move',
    title: 'Taking the Direct Opposition',
    fen: '8/8/4k3/8/4P3/4K3/8/8 w - - 0 1',
    orientation: 'w',
    prompt:
      'White to move and win in this King + Pawn endgame. Do NOT push the pawn blindly—take the opposition and step in front of your pawn!',
    acceptedMovesUci: ['e3d4', 'e3f4'],
    solutionSan: 'Kd4',
    highlights: [
      {square: 'd5', color: 'green'},
      {square: 'f5', color: 'green'},
    ],
    arrows: [{from: 'e3', to: 'd4', color: '#10b981', opacity: 0.9}],
    explanation:
      'Always keep your King ahead of the pawn! Stepping to d4 (or f4) outflanks Black’s king; pushing e5+ instead lets Black hold Kd7 and draw with simple opposition.',
  },
  {
    id: 'quiz-eg-key-squares',
    category: 'Endgame Technique',
    kind: 'choice',
    title: 'Rule of the Key Squares (6th Rank)',
    fen: '3k4/8/3PK3/8/8/8/8/8 w - - 0 1',
    orientation: 'w',
    prompt:
      'When your pawn has reached the 5th rank (d5), the key squares are on the 6th rank (c6, d6, e6). Here White’s king is already on e6 and pawn on d6—does the side with the pawn win REGARDLESS of whose move it is?',
    choices: [
      'Yes — when the king reaches the 6th rank in front of the pawn, it wins regardless of move',
      'No — Black draws if it is Black to move',
      'Only if the pawn is a knight pawn',
      'Only if White has the distant opposition',
    ],
    correctChoiceIndex: 0,
    highlights: [
      {square: 'c7', color: 'green'},
      {square: 'd7', color: 'green'},
      {square: 'e7', color: 'green'},
    ],
    explanation:
      'Golden endgame rule: once your King reaches the 6th rank IN FRONT of a non-rook pawn (here e6 ahead of d5/d6), you win whether you have the opposition or not!',
  },
  {
    id: 'quiz-eg-rule-square',
    category: 'Endgame Technique',
    kind: 'move',
    title: 'Rule of the Square',
    fen: '8/6k1/8/p7/8/8/7K/8 w - - 0 1',
    orientation: 'w',
    prompt:
      'Black’s pawn sits on a5 heading down to a1. Can White’s king catch the pawn using the Rule of the Square? Play the ONLY move that catches it!',
    acceptedMovesUci: ['h2g2', 'h2g3'],
    solutionSan: 'Kg3',
    highlights: [
      {square: 'a5', color: 'orange'},
      {square: 'e5', color: 'blue'},
      {square: 'e1', color: 'blue'},
    ],
    arrows: [{from: 'h2', to: 'g3', color: '#10b981', opacity: 0.9}],
    explanation:
      'The square from a5 down to a1 stretches across to the e-file (a5–e5–e1–a1). Stepping toward the e-file (Kg3 or Kg2) puts White inside Black’s pawn square once Black plays a4.',
  },
  {
    id: 'quiz-eg-philidor',
    category: 'Endgame Technique',
    kind: 'move',
    title: 'Philidor Rook Defense',
    fen: '3r4/8/4k3/4P3/4K3/8/8/3R4 b - - 0 1',
    orientation: 'b',
    prompt:
      'Philidor Defense principle: defending pawn down in a rook endgame, lift your rook to the 3rd/6th rank to stop the enemy king from crossing before checking from behind.',
    acceptedMovesUci: ['d8d6'],
    solutionSan: 'Rd6',
    highlights: [
      {square: 'd6', color: 'green'},
      {square: 'e5', color: 'orange'},
    ],
    arrows: [{from: 'd8', to: 'd6', color: '#10b981', opacity: 0.9}],
    explanation:
      'The Philidor Defense: put your rook on the 6th rank (blocking White’s king from crossing e6). Only after e5–e6 does your rook drop back to d1 to deliver endless checks from behind!',
  },
  {
    id: 'quiz-eg-wrong-bishop',
    category: 'Endgame Technique',
    kind: 'choice',
    title: 'Wrong-Colored Rook Pawn + Bishop',
    fen: '7k/8/8/7P/6B1/6K1/8/8 w - - 0 1',
    orientation: 'w',
    prompt:
      'White has a light-squared bishop and an h-pawn promoting on h8 (a DARK square). Black’s king reaches h8. What is the theoretical result?',
    choices: [
      'Drawn fortress — White can never force Black’s king out of h8 without stalemate',
      'Easy win for White by zugzwang',
      'White wins by sacrificing the bishop for stalemate relief',
      'Win only if White plays Kg6 first',
    ],
    correctChoiceIndex: 0,
    highlights: [{square: 'h8', color: 'blue'}],
    explanation:
      'Wrong-color bishop rule: when a rook pawn promotes on a square opposite your bishop’s color, the defending king simply sits in the corner (h8) for a theoretical draw.',
  },
  {
    id: 'quiz-outpost-square',
    category: 'Outposts & Pieces',
    kind: 'move',
    title: 'Planting the Eternal Outpost',
    fen: 'r2q1rk1/pp2bppp/2p1p3/3n4/3P4/2NB1N2/PP3PPP/R2Q1RK1 b - - 0 12',
    orientation: 'b',
    prompt:
      'White has an isolated d4 pawn, creating an eternal outpost on d5. Activate your dark-squared bishop to pressure d4 and cement control over the d5 square.',
    acceptedMovesUci: ['d5f4', 'e7f6', 'd5c3'],
    solutionSan: 'Bf6',
    highlights: [
      {square: 'd5', color: 'green'},
      {square: 'd4', color: 'red'},
    ],
    arrows: [{from: 'e7', to: 'f6', color: '#10b981', opacity: 0.85}],
    explanation:
      'Against an isolated d4 pawn, pile pressure onto d4 (Bf6) and keep the d5 outpost locked down so White’s pieces never break free with d4–d5.',
  },
  {
    id: 'quiz-outpost-good-knight',
    category: 'Outposts & Pieces',
    kind: 'choice',
    title: 'When Does a Knight Outperform a Bishop?',
    fen: '4k3/pp2pp2/2p3p1/3pP3/3P4/2P5/PP3PP1/4K3 w - - 0 1',
    orientation: 'w',
    prompt:
      'In which type of endgame does a Knight generally hold a major edge over a Bishop?',
    choices: [
      'Locked center with pawns on ONE wing only',
      'Open board with passed pawns on BOTH wings',
      'When both rooks remain on an open center',
      'Opposite-colored bishops with pawns on both sides',
    ],
    correctChoiceIndex: 0,
    explanation:
      'Knights are short-range jumpers that shine when pawns are locked and play is on one side of the board. Long-range bishops dominate open boards with pawns on both flanks.',
  },
  {
    id: 'quiz-ks-f7-weakness',
    category: 'King Safety',
    kind: 'choice',
    title: 'Opposite-Side Castling Race',
    fen: 'r3k2r/pppq1ppp/2npbn2/8/4P3/2NPB3/PPPQ1PPP/2KR1B1R w kq - 0 10',
    orientation: 'w',
    prompt:
      'White has castled queenside and Black is preparing 0-0. In opposite-side castling battles, what usually decides the game first?',
    choices: [
      'Pawn storm speed to open files against the enemy king',
      'Grabbing a quiet pawn on the edge of the board',
      'Trading queens early to play an endgame',
      'Moving your own castled pawns forward for space',
    ],
    correctChoiceIndex: 0,
    highlights: [
      {square: 'g2', color: 'orange'},
      {square: 'h2', color: 'orange'},
    ],
    explanation:
      'Opposite-side castling turns chess into a tempo race: throw your flank pawns (g4–h4) at the opponent’s king shelter while keeping your own castled pawns unmoved.',
  },
  {
    id: 'quiz-ks-castling-delay',
    category: 'King Safety',
    kind: 'move',
    title: 'Punishing an Uncastled King',
    fen: 'r1bqk2r/ppp2ppp/2n5/3np3/2B5/5N2/PPPP1PPP/RNBQ1RK1 w kq - 0 6',
    orientation: 'w',
    prompt:
      'Black’s king is still on e8 while White has castled. Open the e-file or strike at f7 immediately to exploit White’s lead in development!',
    acceptedMovesUci: ['d2d4', 'c4d5', 'f3e5', 'f1e1'],
    solutionSan: 'Re1',
    highlights: [{square: 'e8', color: 'red'}],
    arrows: [{from: 'f1', to: 'e1', color: '#10b981', opacity: 0.9}],
    explanation:
      'Rule of open positions: when you are castled and the opponent’s king sits in the center, open central files immediately (Re1, d4) to hit e5 and e8 before Black can castle.',
  },
  {
    id: 'quiz-trades-liquidate',
    category: 'Trades & Plans',
    kind: 'move',
    title: 'Liquidating Ahead in Material',
    fen: '3r2k1/pp3ppp/8/8/2Q5/8/PP3PPP/3R2K1 w - - 0 1',
    orientation: 'w',
    prompt:
      'Ahead in material, simplify cleanly! Find the forcing rook trade that ends the game immediately on the back rank.',
    acceptedMovesUci: ['d1d8'],
    solutionSan: 'Rxd8#',
    arrows: [{from: 'd1', to: 'd8', color: '#10b981', opacity: 0.9}],
    explanation:
      'Notice Black’s back rank has no escape squares! Trading rooks on d8 is actually immediate checkmate—always look for forcing trades when ahead.',
  },
  {
    id: 'quiz-trades-avoid',
    category: 'Trades & Plans',
    kind: 'choice',
    title: 'When NOT to Trade Queens',
    fen: 'r2q1rk1/ppp2ppp/2n2n2/3p4/3P4/2NB1N2/PP3PPP/R2Q1RK1 b - - 0 10',
    orientation: 'b',
    prompt:
      'You are down a clean pawn in a middlegame, and your opponent offers a queen trade. Unless there is an immediate tactical compensation, what is the golden rule?',
    choices: [
      'Avoid queen trades—keep complexity and attacking chances on the board',
      'Accept the queen trade to reach a simpler endgame quickly',
      'Trade off all minor pieces too',
      'Push all pawns forward to exchange them',
    ],
    correctChoiceIndex: 0,
    explanation:
      'When ahead in material, trade pieces (not pawns) to simplify to a winning endgame. When behind in material, keep queens and pieces on the board to maximize counterplay.',
  },
];

export const OPENING_TRAPS: OpeningTrap[] = [
  {
    id: 'trap-legal',
    name: "Légal's Mate Trap",
    eco: 'C41',
    trapSide: 'w',
    difficulty: 'starter',
    setupMovesSan: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'd6', 'Nc3', 'Bg4', 'h3'],
    executeMovesSan: ['Bh5', 'Nxe5', 'Bxd1', 'Bxf7+', 'Ke7', 'Nd5#'],
    refuteBranchAt: 11,
    refuteMovesSan: ['Nxe5', 'Qxh5', 'Nxc4'],
    summary:
      'In the Philidor-style pin, White lures Black’s bishop into capturing the pinned queen—only to spring Bxf7+ Ke7 Nd5#.',
    keyIdea:
      'Black refutes Nxe5 simply by taking the knight (Nxe5!) instead of greedily grabbing the queen on d1, winning a clean piece after Qxh5 Nxc4.',
  },
  {
    id: 'trap-fried-liver',
    name: 'Fried Liver Attack',
    eco: 'C57',
    trapSide: 'w',
    difficulty: 'starter',
    setupMovesSan: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nf6', 'Ng5', 'd5', 'exd5'],
    executeMovesSan: ['Nxd5', 'Nxf7', 'Kxf7', 'Qf3+', 'Ke6', 'Nc3'],
    refuteBranchAt: 9,
    refuteMovesSan: ['Na5', 'Bb5+', 'c6', 'dxc6', 'bxc6'],
    summary:
      'After 4.Ng5 d5 5.exd5, recapturing with Nxd5 walks straight into the famous 6.Nxf7! sacrifice ripping open Black’s king.',
    keyIdea:
      'Polerio Defense (5...Na5!) completely sidesteps the Fried Liver, sacrificing one pawn for rapid development and sweeping piece play.',
  },
  {
    id: 'trap-englund',
    name: 'Englund Gambit Mate Trap',
    eco: 'A40',
    trapSide: 'b',
    difficulty: 'starter',
    setupMovesSan: ['d4', 'e5', 'dxe5', 'Nc6', 'Nf3', 'Qe7', 'Bf4'],
    executeMovesSan: ['Qb4+', 'Bd2', 'Qxb2', 'Bc3', 'Bb4', 'Qd2', 'Bxc3', 'Qxc3', 'Qc1#'],
    refuteBranchAt: 7,
    refuteMovesSan: ['Qb4+', 'Nc3', 'Qxb2', 'Bd2', 'Bb4', 'Rb1'],
    summary:
      'Black baits White with Qb4+ and Qxb2. If White defends carelessly with Bc3 and Qd2, Bb4 pins the bishop and ends in Qc1#!',
    keyIdea:
      'White refutes Qb4+ calmly with Nc3! (or Qd2), keeping the dark-square bishop flexible for Bd2 and Rb1 to trap/chase Black’s queen with a huge lead.',
  },
  {
    id: 'trap-blackburne',
    name: 'Blackburne Shilling Gambit',
    eco: 'C50',
    trapSide: 'b',
    difficulty: 'starter',
    setupMovesSan: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nd4'],
    executeMovesSan: ['Nxe5', 'Qg5', 'Nxf7', 'Qxg2', 'Rf1', 'Qxe4+', 'Be2', 'Nf3#'],
    refuteBranchAt: 6,
    refuteMovesSan: ['Nxd4', 'exd4', 'O-O'],
    summary:
      'Black leaves e5 undefended with Nd4. If White grabs e5, Qg5! attacks g2 and e5 simultaneously and ends in a smothered-style Nf3#.',
    keyIdea:
      'Never grab the poisoned e5 pawn! Simply trade with 4.Nxd4 exd4 5.O-O (or 4.O-O) and White enjoys a smooth structural and development edge.',
  },
  {
    id: 'trap-stafford',
    name: 'Stafford Gambit e5 Trap',
    eco: 'C42',
    trapSide: 'b',
    difficulty: 'club',
    setupMovesSan: ['e4', 'e5', 'Nf3', 'Nf6', 'Nxe5', 'Nc6', 'Nxc6', 'dxc6'],
    executeMovesSan: ['d3', 'Bc5', 'Bg5', 'Nxe4', 'Bxd8', 'Bxf2+', 'Ke2', 'Bg4#'],
    refuteBranchAt: 8,
    refuteMovesSan: ['Nc3', 'Bc5', 'Qe2'],
    summary:
      'After 5.d3 Bc5, if White pins with 6.Bg5?, Black unleashes 6...Nxe4!! sacrificing the queen for instant checkmate on the light squares.',
    keyIdea:
      'Meet the Stafford cleanly with 5.Nc3! (protecting e4 and avoiding d3/Bg5 pins) followed by h3/Be2 or Qe2, holding the extra pawn safely.',
  },
  {
    id: 'trap-elephant',
    name: "Queen's Gambit Elephant Trap",
    eco: 'D52',
    trapSide: 'b',
    difficulty: 'club',
    setupMovesSan: ['d4', 'd5', 'c4', 'e6', 'Nc3', 'Nf6', 'Bg5', 'Nbd7', 'cxd5', 'exd5'],
    executeMovesSan: ['Nxd5', 'Nxd5', 'Bxd8', 'Bb4+', 'Qd2', 'Bxd2+', 'Kxd2', 'Kxd8'],
    refuteBranchAt: 10,
    refuteMovesSan: ['e3', 'c6', 'Bd3'],
    summary:
      'Black leaves d5 apparently undefended because Nxd5 runs into Nxd5 Bxd8 Bb4+!, winning a full minor piece at the end of the forcing line.',
    keyIdea:
      'White simply ignores the poisoned d5 pawn and plays 6.e3! (finishing development with Bd3 and Nf3), keeping Black cramped in the Orthodox Defense.',
  },
  {
    id: 'trap-noahs-ark',
    name: "Ruy Lopez Noah's Ark Trap",
    eco: 'C77',
    trapSide: 'b',
    difficulty: 'club',
    setupMovesSan: ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6', 'Ba4', 'd6', 'd4', 'b5', 'Bb3', 'Nxd4', 'Nxd4', 'exd4'],
    executeMovesSan: ['Qxd4', 'c5', 'Qd5', 'Be6', 'Qc6+', 'Bd7', 'Qd5', 'c4'],
    refuteBranchAt: 14,
    refuteMovesSan: ['Bd5', 'Rb8', 'Qxd4'],
    summary:
      'In the Steinitz Deferred Ruy Lopez, grabbing on d4 with Qxd4 runs into c5 and c4, trapping White’s prized Spanish bishop on b3!',
    keyIdea:
      'Before taking back on d4, play Bd5! (or c3 earlier) to save the light-squared bishop from the c5–c4 pawn roller.',
  },
  {
    id: 'trap-fishing-pole',
    name: 'Fishing Pole Trap',
    eco: 'C65',
    trapSide: 'b',
    difficulty: 'sharp',
    setupMovesSan: ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'Nf6', 'O-O', 'Ng4', 'h3', 'h5'],
    executeMovesSan: ['hxg4', 'hxg4', 'Ne1', 'Qh4', 'f4', 'g3'],
    refuteBranchAt: 10,
    refuteMovesSan: ['d3', 'd6', 'Nc3'],
    summary:
      'Black dangles the g4 knight with h5; if White takes the bait with hxg4 hxg4, the h-file opens straight into Qh4 with unstoppable mate threats.',
    keyIdea:
      'Do not touch the poisoned g4 knight! Develop calmly with d3, Nc3, or c3 and push d4 in the center while Black’s kingside is full of holes.',
  },
];
