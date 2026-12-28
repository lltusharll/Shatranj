export interface BotProfile {
  id: string;
  name: string;
  rating: number;
  skillLevel: number; // 0 to 20
  category: 'beginner' | 'intermediate' | 'expert' | 'master' | 'grandmaster';
  description: string;
  avatar: string;
  style: 'aggressive' | 'positional' | 'tactical' | 'balanced' | 'beginner';
  quotes: string[];
}

export const BOT_PROFILES: BotProfile[] = [
  // --- Beginner (400 - 1000 Elo) ---
  {
    id: 'timmy',
    name: 'Timmy Novice',
    rating: 400,
    skillLevel: 1,
    category: 'beginner',
    description: 'Just learned how pieces move. Loves hanging pieces and surprises!',
    avatar: '🌱',
    style: 'beginner',
    quotes: ['Wait, can my knight do that?', 'Oops, I touched the wrong piece!'],
  },
  {
    id: 'betty',
    name: 'Beginner Betty',
    rating: 800,
    skillLevel: 4,
    category: 'beginner',
    description: 'Friendly club player who enjoys casual games and steady learning.',
    avatar: '🌸',
    style: 'beginner',
    quotes: ['Ooh, that is a tricky move!', 'Good game! I am learning a lot.'],
  },
  {
    id: 'barnaby',
    name: 'Barnaby Bear',
    rating: 950,
    skillLevel: 6,
    category: 'beginner',
    description: 'Steady and calm. Tries to protect the center at all costs.',
    avatar: '🧸',
    style: 'positional',
    quotes: ['Slow and steady wins the game.', 'My pawns are an army!'],
  },
  {
    id: 'clara',
    name: 'Clara Cafe',
    rating: 1050,
    skillLevel: 7,
    category: 'beginner',
    description: 'Plays chess over morning coffee. Enforces simple opening principles.',
    avatar: '☕',
    style: 'balanced',
    quotes: ['Coffee and chess, perfect combination.', 'Developing my minor pieces first.'],
  },

  // --- Intermediate (1100 - 1600 Elo) ---
  {
    id: 'carter',
    name: 'Coach Carter',
    rating: 1200,
    skillLevel: 9,
    category: 'intermediate',
    description: 'School chess coach. Emphasizes basic tactics and king safety.',
    avatar: '📚',
    style: 'balanced',
    quotes: ['Always check for checks and captures!', 'Control the center squares.'],
  },
  {
    id: 'mateo',
    name: 'Mateo Striker',
    rating: 1350,
    skillLevel: 10,
    category: 'intermediate',
    description: 'Aggressive tactical player who attacks kingside early.',
    avatar: '⚽',
    style: 'tactical',
    quotes: ['Attack is the best defense!', 'Let us open up lines to your king.'],
  },
  {
    id: 'yuki',
    name: 'Yuki Tactician',
    rating: 1500,
    skillLevel: 12,
    category: 'intermediate',
    description: 'Loves forks, pins, and discovered attacks. Watch your pieces!',
    avatar: '🍙',
    style: 'tactical',
    quotes: ['Did you spot that fork coming?', 'Tactics are everywhere on the board.'],
  },
  {
    id: 'priya',
    name: 'Priya Strategist',
    rating: 1600,
    skillLevel: 13,
    category: 'intermediate',
    description: 'Focuses on pawn structures and long-term piece coordination.',
    avatar: '🎨',
    style: 'positional',
    quotes: ['Pawn structure dictates the entire plan.', 'Harmony among pieces is key.'],
  },

  // --- Expert (1700 - 2100 Elo) ---
  {
    id: 'viktor',
    name: 'Viktor Granite',
    rating: 1750,
    skillLevel: 14,
    category: 'expert',
    description: 'Solid opening repertoire and unyielding defensive wall.',
    avatar: '🧊',
    style: 'positional',
    quotes: ['You will find no weaknesses in my fortress.', 'Patience is a virtue in chess.'],
  },
  {
    id: 'elena',
    name: 'Elena Sniper',
    rating: 1900,
    skillLevel: 15,
    category: 'expert',
    description: 'Sniper-like precision in tactical calculations and pawn breaks.',
    avatar: '🎯',
    style: 'aggressive',
    quotes: ['Calculation verified. Making the breakthrough.', 'No escape from this pin.'],
  },
  {
    id: 'david',
    name: 'David Analyst',
    rating: 2050,
    skillLevel: 16,
    category: 'expert',
    description: 'Studied hundreds of opening books and master games.',
    avatar: '💻',
    style: 'balanced',
    quotes: ['According to opening theory, this is novel.', 'Evaluating position at depth 22.'],
  },
  {
    id: 'diana',
    name: 'Diana Shield',
    rating: 2150,
    skillLevel: 17,
    category: 'expert',
    description: 'Expert defender who counterattacks with surgical accuracy.',
    avatar: '🛡️',
    style: 'positional',
    quotes: ['Absorbing your attack and preparing the sting.', 'Your initiative has run out of steam.'],
  },

  // --- Master (2200 - 2450 Elo) ---
  {
    id: 'leo',
    name: 'IM Leo Fox',
    rating: 2300,
    skillLevel: 18,
    category: 'master',
    description: 'International Master. Highly creative and punishing in time scrambles.',
    avatar: '🦊',
    style: 'tactical',
    quotes: ['Let us see how you handle this complexity.', 'Time pressure is my favorite ally.'],
  },
  {
    id: 'gotham',
    name: 'GothamChess',
    rating: 2400,
    skillLevel: 18,
    category: 'master',
    description: 'IM Levy Rozman. THE ROOK! Instructional, sharp, and witty.',
    avatar: '🎬',
    style: 'balanced',
    quotes: ['HE SACRIFICED... THE ROOOOK!', 'Absolute blunder, my friend.'],
  },
  {
    id: 'maya',
    name: 'WGM Maya Owl',
    rating: 2450,
    skillLevel: 18,
    category: 'master',
    description: 'Woman Grandmaster. Flawless positional mastery and tactical vision.',
    avatar: '🦉',
    style: 'positional',
    quotes: ['Every move must improve your worst placed piece.', 'Precision wins games.'],
  },

  // --- Grandmaster (2500 - 3000 Elo) ---
  {
    id: 'capablanca',
    name: 'GM Capablanca',
    rating: 2700,
    skillLevel: 19,
    category: 'grandmaster',
    description: 'Chess machine. Crystal clear clarity and flawless endgame simplicity.',
    avatar: '♟️',
    style: 'positional',
    quotes: ['Simple chess is the strongest chess.', 'The endgame is where true mastery shows.'],
  },
  {
    id: 'tal',
    name: 'GM Mikhail Tal',
    rating: 2750,
    skillLevel: 19,
    category: 'grandmaster',
    description: 'The Magician of Riga. Sacrifices pieces for chaotic, brilliant attacks.',
    avatar: '🔥',
    style: 'aggressive',
    quotes: ['You offer a piece? I sacrifice my whole army!', 'Can your King survive the storm?'],
  },
  {
    id: 'fischer',
    name: 'GM Bobby Fischer',
    rating: 2785,
    skillLevel: 20,
    category: 'grandmaster',
    description: 'Relentless tactical precision and absolute opening mastery.',
    avatar: '⚡',
    style: 'aggressive',
    quotes: ['Tactics flow from a superior position.', 'Precise and uncompromising.'],
  },
  {
    id: 'hikaru',
    name: 'GM Hikaru',
    rating: 2850,
    skillLevel: 20,
    category: 'grandmaster',
    description: 'Lightning fast tactical genius and speed chess legend.',
    avatar: '🚀',
    style: 'tactical',
    quotes: ['Speed and accuracy combined!', 'Let us play bullet style speed.'],
  },
  {
    id: 'magnus',
    name: 'GM Magnus',
    rating: 2882,
    skillLevel: 20,
    category: 'grandmaster',
    description: 'World Champion. Grinds tiny advantages into crushing endgame wins.',
    avatar: '👑',
    style: 'positional',
    quotes: ['Just playing chess, enjoying the position.', 'Nice try, but my endgame technique is solid.'],
  },
  {
    id: 'stockfish',
    name: 'Stockfish Max',
    rating: 3000,
    skillLevel: 20,
    category: 'grandmaster',
    description: 'Ultimate chess engine. Absolute perfection across all phases.',
    avatar: '🤖',
    style: 'balanced',
    quotes: ['Evaluation: +0.00. Flawless play.', 'Searching depth 42.'],
  },
];

export function pickRandomBotNearRating(userRating: number, excludeId?: string): BotProfile {
  const nearby = BOT_PROFILES.filter((b) => Math.abs(b.rating - userRating) <= 250);
  const basePool = nearby.length > 0 ? nearby : BOT_PROFILES;
  const filtered = excludeId && basePool.length > 1 ? basePool.filter((b) => b.id !== excludeId) : basePool;
  return filtered[Math.floor(Math.random() * filtered.length)] ?? BOT_PROFILES[0];
}

