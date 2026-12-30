# Shatranj — Architecture & Engineering Guide

## Runtime Stack
- **UI & Design System:** React 19 + TypeScript + Tailwind CSS v4 (Vite 8) with CSS custom-property theming (`AppTheme.tsx`)
- **Chess Logic:** `chess.js` (client-side move legality, PGN/FEN parsing, SAN generation)
- **Engine Layer:** Off-main-thread Stockfish WASM (`public/stockfish/`) managed via Web Worker pool, optional browser-cached **Full Stockfish 18 NNUE** (~99 MB single-threaded), and optional Lichess cloud eval when online
- **Persistence & Multiplayer:** `localStorage` (settings, rating, profiles, drills), IndexedDB review cache (`src/chess/reviewCache.ts`), and optional Firebase Auth (Google) + Cloud Firestore real-time rooms/presence (`src/chess/firebaseSync.ts`)
- **Testing:** Vitest (`npm test`) covering core rating, classification, daily plan, and mistake-puzzle scoring logic
- **Packaging:** Vite PWA (`vite-plugin-pwa` with Workbox precaching) + Capacitor 9 Android (`capacitor.config.ts`, package `com.shatranj.chess`)

---

## Directory Layout

```text
src/
  main.tsx                  # App bootstrap
  RootApp.tsx               # Root shell wrapping App
  App.tsx                   # Top-level workspace coordinator, board stage, More hub & modals
  index.css                 # Tailwind v4 imports, theme tokens & utility classes
  hooks/
    backManager.ts          # Priority-ordered browser/Android back-button trap stack
  chess/                    # Pure domain logic, engine bridge, APIs, persistence & tests
    engine.ts               # Stockfish worker pool & UCI protocol management
    stockfishCache.ts       # On-demand Full Stockfish 18 NNUE download/cache manager
    classifier.ts           # Move classifications, accuracy & win-probability math
    classifier.test.ts      # Unit tests for classification & accuracy curves
    reviewHelpers.ts        # O(N) review enrichment & toughest-first mistake puzzle scoring
    reviewHelpers.test.ts   # Unit tests for mistake extraction & toughness ordering
    batchGameReview.ts      # Bulk review runner across saved/imported games
    mistakeAnalyzer.ts      # Pattern aggregation for Insights & Mistake Lab
    dailyPlan.ts            # Guided Daily 3-Minute Plan builder
    dailyPlan.test.ts       # Unit tests for daily plan generation
    explainer.ts            # Plain-English tactical & positional explanations
    rating.ts               # Lichess-style Glicko-2 rating & adaptive engine Elo mapping
    rating.test.ts          # Unit tests for Glicko-2 updates & formatting
    bots.ts                 # 21 curated bot profiles (400–3000 Elo)
    puzzles.ts              # Offline puzzle deck + Lichess/Chess.com online puzzle pull
    openings.ts             # Opening book lookup & catalog
    endgames.ts             # Categorized endgame drills
    blindfold.ts            # Blindfold modes & drill logic
    trainingData.ts         # Traps, calculation exercises & quizzes
    studyGamesData.ts       # Curated annotated master study games
    drillsStorage.ts        # Progress storage for drills & Woodpecker sets
    importer.ts             # PGN/FEN import helpers
    playerLookup.ts         # Cross-platform player search (FIDE, Chess.com, Lichess)
    playerAnalytics.ts      # Opening & performance breakdown metrics
    playerProfileCache.ts   # Cached external player profiles
    fideTopPlayers.ts       # FIDE Top 25 Open & Women enrichment
    followingFeed.ts        # Aggregated followed-player game feed
    liveTournaments.ts      # FIDE/Lichess broadcast streaming & clock parsing
    countries.ts            # Federation & flag metadata
    firebaseSync.ts         # Google Auth, Firestore cloud sync, live rooms & challenges
    reviewCache.ts          # IndexedDB storage for full game reviews
    storage.ts              # Local persistence, UserProfile & JSON backup export/import
    sound.ts                # Web Audio move/check/low-time ticks + haptic triggers
    haptics.ts              # Safe navigator.vibrate wrapper honoring reduced motion
    types.ts                # Shared TS types, EngineSettings & BOARD_THEMES
    useIsDarkMode.ts        # Resolved dark-mode helper hook
  components/               # Feature panels, board visuals & lazy-loaded modals
    AppTheme.tsx            # ThemeProvider & Theme Studio (Light/Dark/System, Solid/Glass, Board theme, Dock)
    AppDock.tsx             # Memoized floating dock (5 mobile tabs / 7 desktop tabs; Bottom/Left/Right)
    ChessBoard.tsx          # Memoized SVG/drag board, WAAPI slide animations, coordinates & arrows
    ChessPieces.tsx         # Crisp vector piece sets
    ClassificationBadge.tsx # Move quality badges
    EvalBar.tsx             # Memoized evaluation bar (Analyze & Review modes only)
    EvalChart.tsx           # Memoized SVG evaluation graph
    BoardCoachBar.tsx       # Memoized coach feedback & move strip
    QuickStartModal.tsx     # Arrival quick-start (Stockfish Elo / Bots / Play Friend)
    BotSelectModal.tsx      # 21-bot selector modal (lazy-loaded)
    OnlinePlayersLobbyModal.tsx # Real-time multiplayer lobby (lazy-loaded)
    LoginModal.tsx          # Google Sign-In & sync modal (lazy-loaded)
    SettingsModal.tsx       # Streamlined Engine, Sync, Rating/Backup, Shortcuts & Privacy modal
    MyProfileView.tsx       # Profile drawer (Games · Online · Following) & editor (lazy-loaded)
    ProfileStatsSection.tsx # Opening & rating stat cards
    InsightsView.tsx        # Mistake Lab, stats & DailyPlanCard (lazy-loaded)
    DailyPlanCard.tsx       # Compact 3-minute guided training card
    GameMistakeReport.tsx   # Per-game mistake summary
    MistakeQuizModal.tsx    # Spoiler-free Retry Your Mistake quiz modal
    PuzzlesTab.tsx          # Curated, Online, Toughest-First Mistakes & Woodpecker trainer (lazy-loaded)
    PracticePanel.tsx       # Openings & endgames explorer (lazy-loaded)
    TrainingPanel.tsx       # Traps, quizzes, calculation & studies (lazy-loaded)
    GamesPanel.tsx          # Top 25, Following & Live FIDE feed (lazy-loaded)
    TopPlayersPanel.tsx     # FIDE Top 25 directory
    FollowingFeedPanel.tsx  # Followed players feed
    PlayerFinderPanel.tsx   # Cross-platform player search (lazy-loaded)
    PlayerProfileView.tsx   # External player profile view (lazy-loaded)
    PlayerQuickProfile.tsx  # Lightweight player preview card
    LiveMiniBoard.tsx       # Thumbnail board preview for live/recent games
    BlindfoldView.tsx       # Blindfold play vs Stockfish (lazy-loaded)
    BlindfoldDrills.tsx     # Coordinate, knight-path & square-color drills
    BoardEditorView.tsx     # Custom FEN board editor (lazy-loaded)
    ChessClockView.tsx      # Standalone over-the-board clock (lazy-loaded)
    SwipeableSheet.tsx      # Mobile bottom sheet with swipe-down gesture
    MobileTabSwipeWrapper.tsx # Swipe-down tab dismissal wrapper
    PlayerAvatar.tsx        # Avatar renderer with initials/photo fallback
    ShatranjIcon.tsx        # Brand mark SVG
```

---

## Navigation & UI Architecture

- **Primary Dock (`AppDock.tsx`):** Streamlined to **5 tabs on mobile** (`Play`, `Puzzles`, `Analyze`, `Insights`, `More`) and **7 on desktop** (adds `Training` and `Feed`), dockable to `bottom`, `left`, or `right` on desktop.
- **Top Bar:** Kept deliberately calm with `Play Friend`, `Theme` (opens **Theme Studio**), and `Profile` avatar with live cloud-sync dot (`synced`, `local`, `offline`).
- **Theme Studio (`AppTheme.tsx`):** Single source of truth for **Light / Dark / System** (`prefers-color-scheme` listener in `App.tsx`), **Solid / Glass** surfaces, **Board theme**, curated palettes, custom primary/secondary colors, background tint, and desktop dock position.
- **More Hub (`App.tsx`):** Organized around user tasks:
  1. **My Profile** hero card (avatar, name, rating, sync state).
  2. **Explore & learn** (mobile-only `Training` & `Feed & Games`, plus `Blindfold Trainer` and `Find Players`).
  3. **Board & game tools** (`Chess Clock`, `Board Editor`, `Import PGN / FEN`, `Export Current PGN` opening a **Copy PGN / Download .pgn** modal).
  4. **Preferences** (expandable inline **Board & play** and **Analysis & coach** quick switches, `Cloud Account`, and streamlined `Settings`).
- **Settings (`SettingsModal.tsx`):** Reserved for deeper configuration: **Engine & strength** (unified `700–2800` step `25` slider, backend selection, NNUE cache), **Offline & online sync**, **Rating & backup**, desktop **Keyboard shortcuts**, and **About & privacy** (including two-step account & cloud deletion).

---

## Key Performance, UX & Reliability Patterns

1. **Lazy Code Splitting:** Heavy tabs, tools, and modals load via `React.lazy` + `Suspense` so initial Play board load stays fast.
2. **Hot-Path Memoization:** `ChessBoard`, `EvalBar`, `EvalChart`, `AppDock`, and `BoardCoachBar` use `React.memo` to prevent unnecessary re-renders during clock ticks.
3. **Adaptive Clock Ticking:** State commits ~1×/sec when `>= 12s` remain and switches to `100ms` updates below `10s`, backed by `performance.now()` drift correction.
4. **60fps Board Motion & Accessibility:** WAAPI piece-slide animations (bypassing drag drops and respecting `prefers-reduced-motion`), safe haptic cues (`haptics.ts`), Screen Wake Lock during active play/clocks, and `aria-live="polite"` move announcements.
5. **Toughest-First Mistake Ranking (`reviewHelpers.ts`):** Builds personal puzzles from player-only moves across reviewed local, Chess.com, and Lichess games, hydrating IndexedDB review cache on open, deduplicating by position + move, stripping answer spoilers from titles, and ranking by win-chance swing, severity, pattern complexity, quietness, forcing checks, PV depth, game tension, and opponent Elo.
6. **Ordered Back-Button Traps (`backManager.ts`):** Modals (including `exportPgnOpen`, `importOpen`, `settingsOpen`, `themeStudioOpen`, `loginModalOpen`), profile drawers, and sub-views close in strict visual z-order on browser or Android back navigation.

---

## Data & Persistence Layers

| Layer | Purpose | Offline Support |
| :--- | :--- | :--- |
| `localStorage` | `EngineSettings`, `PlayerRating`, `UserProfile`, `FollowedPlayer[]`, puzzle/training/blindfold progress | Full |
| IndexedDB (`reviewCache.ts`) | Cached full-game analysis & move classifications across local and imported games | Full |
| Browser Cache Storage (`stockfishCache.ts`) | Optional ~99 MB Full Stockfish 18 NNUE worker/WASM binary | Full once downloaded |
| Cloud Firestore (`firebaseSync.ts`) | Optional Google-authenticated cross-device sync, presence, challenges & live rooms | Graceful local fallback |

---

## Testing & Verification

Run before shipping releases:
```bash
npm run lint     # TypeScript strict check (tsc --noEmit)
npm test         # Vitest unit tests (14+ tests across 4 suites)
npm run build    # Production Vite bundle + PWA service worker
```

Current unit test suites:
- `src/chess/classifier.test.ts` — Move classifications, win-chance deltas, accuracy curves
- `src/chess/rating.test.ts` — Glicko-2 updates, RD convergence, display formatting
- `src/chess/dailyPlan.test.ts` — Daily 3-Minute Plan prioritization
- `src/chess/reviewHelpers.test.ts` — Toughest-first mistake puzzle extraction & deduplication

---

## Build & Release Matrix

| Target | Command | Output / Notes |
| :--- | :--- | :--- |
| Local dev | `npm run dev` | `http://localhost:3000` (`tsx server.ts`) |
| Web / PWA | `npm run build` | `dist/` with Workbox SW |
| GitHub Pages subpath | `VITE_BASE_PATH=/shatranj/ npm run build` | Auto-deployed via `.github/workflows/deploy-pages.yml` |
| Android APK | `npm run cap:build && npx cap sync android` | Capacitor 9 (`com.shatranj.chess`) |

---

## Recommended Next Refactor Milestones

1. **Extract App State Slices:** Move Clock/Game Session, Engine/Analysis, Puzzles, Training, and Multiplayer orchestration out of `src/App.tsx` into focused hooks or a lightweight external store.
2. **Lazy-Load Large Static Datasets:** Dynamically import `studyGamesData.ts` and `trainingData.ts` when opening Training/Study views to trim initial bundle weight further.
3. **Split Oversized Modules:** Modularize `liveTournaments.ts` (`broadcastApi`, `clockParser`, `pgnReplay`) and decompose `GamesPanel.tsx` / `MyProfileView.tsx`.
4. **Expand Automated Coverage:** Add component/smoke tests for `Export PGN` modal, `Theme Studio` system-mode switching, and Playwright end-to-end game/review flows.
