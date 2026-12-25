# Shatranj — Chess Analysis, Play & Training PWA

Shatranj is a local-first Progressive Web App for playing chess against rating-matched Stockfish, analyzing games with move classifications and evaluation graphs, solving tactical puzzles, training blindfold chess, studying openings and endgames, and following FIDE broadcasts and top players.

---

## Key Features

- **Play vs Stockfish**
  - Configurable time controls (Bullet, Blitz, Rapid, Unlimited) with increment and live clocks.
  - Rating-calibrated Stockfish strength (`700–2800 Elo`) plus Lichess-style Glicko-2 personal rating updates.
  - Drag-and-drop & tap-to-move board with right-click arrows/highlights, queued premoves (`MAX_PREMOVES = 10`), hints, undo, and auto-saved partial games.
- **Live Analysis & Full Game Review**
  - Real-time Stockfish multi-PV evaluation bar, interactive evaluation chart (`EvalChart`), engine arrows, **AI Play** toggle, and one-tap **Best line** loading directly on the board bar.
  - Move-by-move Game Review classifying Brilliant, Great (Only move), Best, Excellent, Good, Inaccuracy, Mistake, Blunder, Miss, Book, and Forced moves with White/Black accuracy percentages.
- **Practice (Openings & Endgames)**
  - Searchable, family-filterable **Openings** catalog with instant board loading and collapsible move explorer.
  - Categorized **Endgames** drills (`Mate`, `Pawn`, `Rook`, `Minor Piece`, `Queen`) with goal tracking and direct transition to Play or Analyze.
- **Tactics Puzzles**
  - Built-in offline puzzle collection plus online pull support for Lichess Daily & Chess.com tactical puzzles, streak tracking, progressive hints, SAN solution previews, and plain-English tactical explanations.
- **Blindfold Trainer**
  - Full blindfold games vs Stockfish (hide all pieces, hide only yours, or hide only opponent's), coordinate rush, knight-path, and square-color drills.
- **Feed & FIDE Tournaments**
  - Enriched FIDE **Top 25 Open & Women** directory with country flags, federation codes, age, title filters, Classical/Rapid/Blitz splits, and recent online form.
  - **Following** feed tracking players across Chess.com and Lichess.
  - **Live FIDE** tournament browser showing official FIDE broadcasts and loading any live or completed game straight onto the analysis board.
- **Tools & Profile**
  - Standalone over-the-board **Chess Clock**, **Board Editor** (custom FEN setup), **Player Finder**, **PGN/FEN Importer & Exporter**, and **My Profile** with game history management (single delete or clear all with confirmation) plus JSON profile backup/restore.
- **Theme Studio & Flexible Dock**
  - Curated palettes (**Saga Sage** default, Eucalyptus, Walnut Club, Indigo Fog, Botanical) plus custom primary/secondary color pickers, **Solid** vs **Glass** surfaces, canvas tint toggle, and Light/Dark modes.
  - Floating rounded navigation dock: centered at the bottom on mobile, and dockable to **Bottom**, **Left**, or **Right** on desktop.
- **Online / Offline Modes**
  - Prompted on first profile setup and toggleable anytime from the top bar or More menu; all engine analysis, curated puzzles, openings, endgames, blindfold drills, and saved games run 100% offline.

---

## Tech Stack

- **UI & State**: React 19, TypeScript, Tailwind CSS v4, Lucide Icons
- **Chess Logic & Engine**: `chess.js`, Web Worker Stockfish (`public/stockfish/`) with optional full Stockfish WASM caching (`stockfishCache.ts`) and optional Lichess cloud eval when online
- **Build & PWA**: Vite 8, `vite-plugin-pwa` (Workbox service worker precaching assets & Stockfish files)

---

## Project Structure

```text
├── public/
│   ├── stockfish/              # Bundled Stockfish JS/WASM worker assets
│   ├── icon.svg, pwa-*.png     # PWA icons & Apple touch icon
│   └── .nojekyll               # GitHub Pages static serving helper
├── src/
│   ├── main.tsx                # App entry point
│   ├── RootApp.tsx             # Root shell rendering V3App
│   ├── index.css               # Tailwind CSS v4 + Shatranj CSS theme variables
│   ├── v3/
│   │   ├── V3App.tsx           # Main workspace, board stage, modals & routing
│   │   ├── V3Dock.tsx          # Floating rounded dock (bottom/left/right)
│   │   ├── V3GamesPanel.tsx    # Top 25, Following feed & Live FIDE tournaments
│   │   ├── V3PracticePanel.tsx # Openings & Endgames workspace
│   │   ├── V3TopPlayersPanel.tsx # Filterable FIDE Top 25 showcase
│   │   └── v3Theme.tsx         # Theme Studio provider, presets & dock settings
│   ├── components/             # Reusable board, charts, drawers, clock, editor & trainer UIs
│   └── chess/                  # Engine wrapper, classifier, explainer, Glicko-2, APIs & storage
├── .github/workflows/
│   └── deploy-pages.yml        # Automated GitHub Pages build & deploy workflow
└── vite.config.ts              # Vite + VitePWA configuration (supports VITE_BASE_PATH)
```

---

## Getting Started

### Prerequisites

- Node.js 20+ (CI uses Node 24)
- npm

### Installation & Local Development

```bash
npm install
npm run dev
```

The dev server starts on `http://localhost:3000`.

### Scripts

| Command | Description |
| :--- | :--- |
| `npm run dev` | Start Vite development server on port `3000` |
| `npm run lint` | Run TypeScript type-checking (`tsc --noEmit`) |
| `npm run build` | Build production bundle and PWA service worker into `dist/` |
| `npm run preview` | Preview the production build locally |

---

## GitHub Pages Deployment

The repository includes `.github/workflows/deploy-pages.yml`, which automatically builds and deploys to GitHub Pages on pushes to `main` (or manual `workflow_dispatch`).

To test a subpath build locally (e.g., `https://<user>.github.io/shatranj/`):

```bash
VITE_BASE_PATH=/shatranj/ npm run build
```

All asset paths, Stockfish worker URLs (`import.meta.env.BASE_URL`), and PWA manifest/service worker scopes adapt automatically to `VITE_BASE_PATH`.
