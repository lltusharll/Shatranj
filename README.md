# Shatranj — Play, Learn & Master Chess

> **From your very first game to grandmaster-grade analysis.**  
> Shatranj is a fast, local-first chess platform for web, PWA, and Android—built to work seamlessly **offline out of the box**, sync effortlessly when you sign in, and scale naturally with every player from **400 Elo beginners to 3000+ competitors**.

---

## Built for Every Level of Chess Player

| Level | Who it's for | What Shatranj gives you |
| :--- | :--- | :--- |
| **Beginner** *(400–1000)* | Learning piece movement, avoiding blunders, enjoying casual games | Friendly **bot characters** (starting at 400 Elo), legal move dots, coordinate guides, auto-promote toggle, plain-English move explanations, opening traps & basics, undo/hints, and a calm distraction-free board |
| **Club & Intermediate** *(1000–1800)* | Breaking rating plateaus and fixing repeating mistakes | Adaptive **Glicko-2 rating**, calibrated Stockfish (`700–2800 Elo`, step 25), Chess.com & Lichess game import, **Personal Mistake Lab** (ranked toughest → easiest across all reviewed games), spoiler-free **Retry Your Mistake** quizzes, **Woodpecker** spaced-repetition puzzles, opening performance stats, and endgame drills |
| **Advanced & Pro** *(1800–3000+)* | Serious calculation, tournament prep, and deep engine work | Opt-in **Full Stockfish 18 NNUE** offline cache (~99 MB), multi-PV analysis (`1–5 lines`, depth up to `20`), interactive eval chart, 11 move classifications (*Brilliant, Great, Best, Miss, Blunder…*), **Blindfold Trainer**, **Board Editor** (FEN), **Chess Clock**, live **FIDE Top 25** broadcasts, and real-time **Play Friend** rooms |

---

## Why Players Choose Shatranj

- **Instant & Offline-First:** Bundled Lite Stockfish WASM (`~2.2 MB`) runs right in the browser with zero backend wait—play, review, train, and solve puzzles on a plane or without Wi-Fi.
- **Privacy by Default:** Start locally in one tap or optionally sign in with Google to sync games, ratings, and preferences across devices. Includes full JSON backup/restore and two-step account & cloud data deletion.
- **Tactile Board Feel:** 60fps WAAPI piece-slide animations, subtle haptic feedback, low-time clock ticks (under 10s), screen wake lock for active games & clocks, queued premoves (`MAX_PREMOVES = 10`), right-click arrows/highlights, and `aria-live` screen-reader move announcements.
- **Calm, Modern Design:** One top-bar **Theme Studio** housing **Light / Dark / System**, **Solid / Glass** surfaces, curated palettes (*Saga Sage*, *Eucalyptus*, *Walnut Club*, *Indigo Fog*, *Botanical*), custom colors, board square themes, and flexible dock placement.

---

## Complete Feature Guide

### Play
- **Play vs Stockfish** — Adaptive difficulty matched to your Glicko-2 rating or manual calibration from `700–2800 Elo` (step 25), with Bullet, Blitz, Rapid, and Unlimited time controls.
- **21 Bot Personalities** — Distinct styles from `400` (*Timmy Novice*) to `3000` Elo, covering beginner, intermediate, expert, master, and grandmaster tiers.
- **Play Friend (Online)** — Real-time multiplayer rooms, live presence, and instant challenge links powered by optional Google Sign-In + Firestore.
- **Smart Arrival Flow** — First-time visitors choose **Google Sign-In** or **Local Setup** before completing their profile, then land on a clean board with quick-start controls.

### Analyze & Game Review
- **Live Multi-PV Engine** — Evaluation bar (shown only in Analyze & Review so Play stays uncluttered), interactive `EvalChart`, engine arrows, one-tap **Best line** preview, and AI Play.
- **Full Game Review** — Move-by-move accuracy percentages and 11 classifications (*Brilliant, Great, Best, Excellent, Good, Inaccuracy, Mistake, Blunder, Miss, Book, Forced*).
- **Optional Full Stockfish 18 NNUE** — Download and cache the single-threaded NNUE build (~99 MB) on demand inside **Settings → Engine & strength**.

### Insights & Daily 3-Minute Plan
- **Daily Plan Card** — Guided bite-sized practice inside **Insights** turning recent game trends into a focused 3-minute session.
- **Mistake Analytics & Retry Quiz** — Filter repeating tactical or positional errors by phase/severity, then replay positions spoiler-free with the **Retry Your Mistake** quiz modal.
- **Opening Performance** — Track win/draw/loss rates and average accuracy by opening across local and imported games.

### Puzzles & Training
- **Toughest-First Mistake Puzzles** — Automatically extracts your own missed moves across reviewed **local, Chess.com, and Lichess** games and sorts them from **toughest to easiest** (weighted by win-chance swing, move severity, quiet vs forcing moves, PV depth, game tension, and opponent strength).
- **Woodpecker Method** — Spaced-repetition puzzle sets designed to build instant tactical pattern recognition.
- **Curated & Daily Online Puzzles** — Offline puzzle library plus one-tap sync for fresh daily Lichess & Chess.com puzzles.
- **Practice & Training Hub** — Searchable **Openings** catalog, categorized **Endgames** drills (*Mate, Pawn, Rook, Minor Piece, Queen*), traps, calculation exercises, and annotated study games.
- **Blindfold Trainer** — Play Stockfish with hidden pieces (all, yours, or opponent's) plus coordinate rush, knight-path, and square-color drills.

### Feed & Live FIDE Broadcasts
- **Top 25 Open & Women** — Country flags, federation codes, titles, Classical/Rapid/Blitz splits, and recent online form.
- **Following Feed** — Track favorite players across Chess.com and Lichess and load games straight onto the analysis board.
- **Live FIDE Tournaments** — Optional live broadcast streaming with move-by-move clock replay.

### More Hub & Tools
- **My Profile Card** — Instant access at the top of **More** showing avatar, rating, and sync status (`Games · Online · Following`).
- **Quick Preferences** — Expandable **Board & play** (auto-queen, coordinates, legal dots, keep screen awake, sound, low-time tick) and **Analysis & coach** (arrows, badges, auto-analyze, on-board coach) right in **More**.
- **Board & Game Tools** — Standalone **Chess Clock**, **Board Editor** (custom FEN), **Player Finder**, **Import PGN / FEN**, and **Export Current PGN** (with preview and **Copy PGN** or **Download .pgn** choice).
- **Streamlined Settings** — Dedicated to **Engine & strength**, **Offline & online sync**, **Rating & backup** (JSON export/import & rating reset), desktop **Keyboard shortcuts**, and **About & privacy**.

---

## Tech Stack

- **UI & Styling:** React 19, TypeScript, Tailwind CSS v4, Lucide Icons
- **Chess Core:** `chess.js`, Web Worker Stockfish WASM (`public/stockfish/`) with optional Full Stockfish 18 NNUE browser caching
- **Persistence & Sync:** `localStorage`, IndexedDB review cache, optional Firebase Auth (Google) + Cloud Firestore
- **Testing & Tooling:** Vite 8, `vite-plugin-pwa`, Vitest
- **Native Packaging:** Capacitor 9 Android (`com.shatranj.chess`)

---

## Getting Started

### Prerequisites
- Node.js 20+
- npm

### Local Development
```bash
npm install
npm run dev
```
The dev server runs on `http://localhost:3000`.

### Scripts

| Command | Description |
| :--- | :--- |
| `npm run dev` | Start dev server (`tsx server.ts`) on port `3000` |
| `npm run lint` | Run TypeScript type-checking (`tsc --noEmit`) |
| `npm test` | Run Vitest unit tests (`rating`, `classifier`, `dailyPlan`, `reviewHelpers`) |
| `npm run build` | Build production bundle and PWA service worker into `dist/` |
| `npm run cap:build` | Build web bundle configured for Capacitor Android (`VITE_BASE_PATH=/`) |
| `npm run preview` | Preview the production build locally |

### Environment Variables
Copy `.env.example` if configuring self-referential URLs locally:
- `APP_URL` — Public base URL where the app is hosted (injected automatically in AI Studio Cloud Run).

---

## Deployment

### GitHub Pages (PWA)
`.github/workflows/deploy-pages.yml` builds and deploys automatically on pushes to `main`. To test a subpath build locally:
```bash
VITE_BASE_PATH=/shatranj/ npm run build
```
Asset paths, Stockfish worker URLs, and PWA manifest/service worker scopes automatically honor `VITE_BASE_PATH`.

### Android (Capacitor 9)
```bash
npm run cap:build
npx cap sync android
```
Configured in `capacitor.config.ts` with app ID `com.shatranj.chess`.

---

## Further Documentation
- **[ARCHITECTURE.md](./ARCHITECTURE.md)** — Technical architecture, module map, performance optimizations, and refactor roadmap.
- **[PRODUCT.md](./PRODUCT.md)** — Audience positioning (beginner to pro), monetization blueprint, App Store / Play Store copy kit, and launch checklist.
