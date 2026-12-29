# Apex Chess — Architecture & Optimization Guide

## Runtime Stack
- **UI:** React 19 + TypeScript + Tailwind CSS v4 (Vite 8)
- **Chess Logic:** `chess.js` (client-side validation, PGN/FEN, SAN)
- **Engine:** Stockfish WASM (`public/stockfish/stockfish.wasm`) running off the main thread in a Web Worker, with optional full NNUE opt-in
- **Persistence & Multiplayer:** Firebase Auth (Google) + Cloud Firestore real-time rooms/presence (`src/chess/firebaseSync.ts`), IndexedDB review cache (`src/chess/reviewCache.ts`), and `localStorage` fallback
- **Mobile Packaging:** Capacitor 9 Android APK (`capacitor.config.ts`) + Vite PWA (`vite-plugin-pwa`) for offline web installability

## Directory Layout
```
src/
  App.tsx                 # Top-level workspace coordinator & board stage
  chess/                  # Domain logic, engine bridge, APIs, storage
    engine.ts             # Stockfish worker pool & UCI protocol management
    classifier.ts         # Move classification, accuracy, win-probability math
    reviewHelpers.ts      # Pure game-review helpers (result parsing, move enrichment, blunder puzzle extraction)
    explainer.ts          # Plain-English tactical line explanations
    firebaseSync.ts       # Auth, Firestore cloud sync, live rooms & challenges
    liveTournaments.ts    # FIDE/Lichess broadcast streaming & clock parsing
    rating.ts             # Lichess Glicko-2 rating updates
    storage.ts            # Local persistence & backup export/import
    studyGamesData.ts     # Curated study games dataset
    trainingData.ts       # Calculation drills, traps & quizzes
  components/             # Feature panels, board visuals & lazy modals
    ChessBoard.tsx        # Memoized interactive SVG/drag board + annotations
    EvalBar.tsx           # Memoized evaluation bar
    EvalChart.tsx         # Memoized SVG evaluation chart with memoized geometry
    AppDock.tsx           # Memoized floating dock (bottom/left/right)
    BoardCoachBar.tsx     # Memoized coach feedback & move history strip
    QuickStartModal.tsx   # Arrival dialog (Stockfish Elo / Bots, Unlimited / 10m Rapid)
    SwipeableSheet.tsx    # Mobile bottom sheet with swipe-down physics
    MobileTabSwipeWrapper.tsx # Swipe-down dismissal for full-screen mobile tabs
    MyProfileView.tsx     # Profile drawer & editor (lazy-loaded)
    GamesPanel.tsx        # Live games & Top 25 feed (lazy-loaded)
    TrainingPanel.tsx     # Training hub (lazy-loaded)
    PracticePanel.tsx     # Openings & endgames explorer (lazy-loaded)
    PuzzlesTab.tsx        # Puzzles & Woodpecker trainer (lazy-loaded)
```

## Key Performance Improvements Applied
1. **Route/Modal Code Splitting:** Heavy panels and modals (`MyProfileView`, `ProfileEditorModal`, `PracticePanel`, `TrainingPanel`, `PuzzlesTab`, `OnlinePlayersLobbyModal`, `BotSelectModal`, `LoginModal`, `GamesPanel`, `BlindfoldView`, `BoardEditorView`, `ChessClockView`, `PlayerFinderPanel`, `PlayerProfileView`, `SettingsModal`) are lazy-loaded via `React.lazy` + `Suspense` and only fetched on demand.
2. **Hot-Path Memoization:** `ChessBoard`, `EvalBar`, `EvalChart` (including SVG geometry), `AppDock`, and `BoardCoachBar` are wrapped in `React.memo` so clock ticks and unrelated state changes skip subtree re-renders.
3. **Adaptive Clock Ticking:** Since tenths of a second only render below 10s (`formatLiveClock`), timed clocks commit state updates every ~1s when >= 12s remain and every 100ms only during time scrambles, while tracking exact elapsed time with `performance.now()`.
4. **O(N) Game Review Pipeline:** `handleRunReview` delegates to pure helpers in `src/chess/reviewHelpers.ts`, builds SAN history incrementally, and skips opening-book probes past ply 28.
5. **Modal Ordering Fix:** `QuickStartModal` waits until onboarding (`ProfileEditorModal`) completes so new users never see overlapping startup dialogs.
6. **Direct Post-Game Review Flow:** Completing a game shows a single clean board-centered popup with **Run Review** and **Cancel**; clicking **Run Review** (or **Review** in the Play panel) starts the engine review immediately without asking again.

## Recommended Next Refactor Milestones
1. **Extract App State Slices:** Move Clock/Game Session, Engine/Analysis, Puzzles, Training, and Multiplayer logic out of `src/App.tsx` into dedicated hooks or a lightweight external store (`useSyncExternalStore` / Zustand).
2. **Lazy-Load Static Datasets:** Move `studyGamesData.ts` (1.4K lines) and `trainingData.ts` (0.9K lines) behind dynamic imports so initial JS drops further.
3. **Split Oversized Modules:** Break `liveTournaments.ts` (3.1K lines) into `broadcastApi.ts`, `clockParser.ts`, and `pgnReplay.ts`; split `GamesPanel.tsx` and `MyProfileView.tsx` into focused subcomponents.
4. **Optional Hybrid Rust/WASM Core (CI-built):** If ultra-fast bulk PGN indexing is ever needed later, compile a small Rust crate (`shakmaty` + `pgn-reader`) via GitHub Actions to `.wasm` and load it behind an adapter inside `src/chess/importer.ts` without replacing React, Firebase, or Capacitor.
