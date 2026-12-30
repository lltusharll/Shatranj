# Shatranj — Product, Positioning & Launch Playbook

## Vision & Core Promise
**One calm, ultra-fast chess companion from your first checkmate to grandmaster prep.**

Most chess apps force players to choose between cluttered, ad-heavy beginner platforms and intimidating desktop-only engines. **Shatranj** bridges both worlds: welcoming and plain-English at 400 Elo, laser-focused on personal improvement at 1400 Elo, and powered by Stockfish 18 NNUE, blindfold drills, and live FIDE broadcasts at 2400+ Elo—all running **offline-first** with zero forced accounts.

---

## Target Segments & Conversion Hooks

### 1. New & Casual Players (400–1000 Elo)
- **Pain point:** Overwhelmed by dense engine numbers, ads, paywalled reviews, and losing instantly to harsh bots.
- **Shatranj hook:** Clean distraction-free board, **21 approachable bot characters** starting at 400 Elo, legal move dots, auto-promote toggle, plain-English **Coach on board**, instant undo/hints, and gentle opening trap basics.

### 2. Improving Club Players (1000–1800 Elo)
- **Pain point:** Solving random puzzles without improving results in their *own* games.
- **Shatranj hook:** Import games from Chess.com & Lichess, run unlimited local reviews, solve **your own toughest mistakes first** (auto-ranked from all reviewed games), drill spoiler-free **Retry Your Mistake** quizzes, repeat **Woodpecker** sets, and follow a bite-sized **Daily 3-Minute Plan**.

### 3. Tournament, Coach & Pro Players (1800–3000+ Elo)
- **Pain point:** Weak mobile engines, poor offline reliability at tournament venues, and messy study tools.
- **Shatranj hook:** Opt-in **Full Stockfish 18 NNUE** offline cache (~99 MB), multi-PV analysis (`1–5 lines`, depth up to `20`), interactive eval graph, **Blindfold Trainer**, custom FEN **Board Editor**, standalone over-the-board **Chess Clock**, **Live FIDE** broadcasts, and fast PGN copy/download sharing.

---

## Competitive Differentiation

| Advantage | Why it sells |
| :--- | :--- |
| **Truly offline-first** | Plays, analyzes, reviews, and drills anywhere—on flights, commutes, and tournament halls—with a tiny ~2.2 MB default footprint |
| **Unlimited local game review** | Competitors gate reviews behind subscriptions; Shatranj runs reviews locally on-device with zero per-game meter |
| **Your mistakes, ranked toughest → easiest** | Pulls personal puzzles across *local, Chess.com, and Lichess* games automatically |
| **Calm, customizable craft** | Zero visual noise, unified **Theme Studio** (`Light / Dark / System`, `Solid / Glass`, curated palettes, board themes), 60fps animations & haptics |
| **Privacy-first architecture** | Local-by-default setup, optional Google cloud sync, full JSON backup/restore, and one-flow account + cloud data deletion |

---

## Suggested Commercial & Monetization Model

Keep the core local-first experience generous, fast, and ad-free to maximize word-of-mouth and store ratings. Layer optional **Shatranj Pro** value where recurring compute, curated content, or pro workflows justify it:

| Tier | Suggested Price | Included Value |
| :--- | :--- | :--- |
| **Free (Forever Local)** | `$0` | Full play vs Stockfish & bots, unlimited local reviews, offline puzzles, personal Mistake Lab, Play Friend, Chess Clock, Board Editor, Theme Studio presets, PWA & Android offline mode |
| **Shatranj Pro** *(Optional)* | `$4.99/mo` or `$39.99/yr` *(or one-time lifetime unlock `$79–$99`)* | Deep cloud multi-PV batch reviews, automated opening repertoire spaced repetition, curated GM Masterclass & Woodpecker packs, advanced multi-account analytics history, exclusive artisan board/piece themes & custom cloud theme sync |
| **Coach / Club Pack** *(Future B2B)* | `$19–$49/mo` | Shareable student homework sets, annotated study PGN collections, club tournament pairing/clock tools, and student mistake dashboards |

*(Note: No billing or paywall code is currently enabled—this blueprint lets you monetize cleanly without compromising user trust or breaking offline use.)*

---

## App Store / Play Store Copy Kit

### Title (<= 30 chars)
`Shatranj: Chess Play & Coach`

### Subtitle / Short Description (<= 80 chars)
`Play Stockfish, review games free, fix mistakes & train offline at any level.`

### Full Store Listing Highlights
- **Play Your Way:** Challenge 21 bots (`400–3000 Elo`), rating-matched Stockfish (`700–2800 Elo`), or friends online in real time.
- **Unlimited Free Game Reviews:** Instant accuracy scores, Brilliant/Great/Blunder classifications, eval charts, and plain-English explanations—offline on your device.
- **Learn From Your Own Games:** Auto-built **Mistakes** puzzles sorted from toughest to easiest across local, Chess.com, and Lichess games, plus spoiler-free **Retry** quizzes and **Woodpecker** drills.
- **Train Like a Master:** Openings, endgames, traps, blindfold games, coordinate rush, and live **FIDE Top 25** broadcasts.
- **Built for Focus & Craft:** Calm **Theme Studio** with Light, Dark, and System modes, Solid or Glass surfaces, board themes, crisp animations, haptics, and zero ads.
- **Private & Portable:** Use completely offline with no sign-up required, back up to JSON anytime, or enable optional Google cloud sync.

### Recommended 6-Screenshot Storyboard
1. **Play — Calm, tactile board** (*"From first move to 3000 Elo — offline ready"*)
2. **Analyze — Eval graph + Brilliant/Great badges + Best line** (*"Unlimited Stockfish reviews on your device"*)
3. **Puzzles → Mistakes** (*"Your toughest mistakes, turned into personal puzzles"*)
4. **Insights + Retry Your Mistake** (*"See why you lose points — and fix it in 3 minutes"*)
5. **Blindfold & Tools (Clock + Board Editor)** (*"Pro tools in one lightweight app"*)
6. **Theme Studio (Saga Sage Light / Dark / Glass)** (*"Minimalist design you can make your own"*)

---

## Pre-Launch Readiness Checklist

- [x] Offline-first play, bundled Lite Stockfish WASM, and opt-in Full Stockfish 18 NNUE cache
- [x] First-run onboarding choice (**Google Sign-In** or **Local Setup**)
- [x] In-app two-step **Delete account & cloud data** (required for Play Store / App Store compliance)
- [x] Full JSON profile **Export / Import** backup
- [x] PGN export **Copy / Download** choice modal
- [x] Unified **Theme Studio** (`Light / Dark / System`, `Solid / Glass`, Board theme, Dock)
- [x] Streamlined **More** hub & **Settings** with mobile-aware navigation
- [x] Passing `npm run lint`, `npm test`, and `npm run build`
- [ ] Publish public **Privacy Policy** & **Terms of Use** URLs (required for Play Store / App Store submission)
- [ ] Generate final store screenshots & feature graphic (phone + tablet)
- [ ] Run closed beta with 20–50 players across Beginner (`<1000`), Club (`1000–1800`), and Tournament (`1800+`) tiers
- [ ] Finalize release signing keystore for Android APK / AAB (`com.shatranj.chess`)
