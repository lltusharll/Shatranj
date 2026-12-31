# Shatranj Deployment & Hosting Guide

Shatranj is designed to run cleanly across static hosts, split frontend/backend deployments, and single-origin Node servers using build-time environment variables—without code edits.

---

## 1. Deployment Profiles

| Profile | Frontend Host | Backend API (`server.ts`) | `VITE_API_BASE_URL` | Notes |
|---|---|---|---|---|
| **Same-origin** | Node (`server.ts` / Cloud Run) | Same Node server (`/api/*`) | *(empty)* | Uses relative `/api/*` paths automatically. |
| **Static + External API** | GitHub Pages, Vercel, Netlify, Cloudflare Pages | External Node / Cloud Run / Render / Fly.io host | `https://api.yourdomain.com` | Configure `ALLOWED_ORIGINS` on backend to match frontend origin. |
| **Static-only** | GitHub Pages / Netlify / Capacitor APK (offline) | None (`VITE_STATIC_ONLY=true`) | *(empty)* | Local chess, Stockfish WASM, puzzles, studies, and PGN import/export work offline. Server-validated online multiplayer reports that a backend API is required. |
| **Self-hosted** | Custom server or reverse proxy | Same-origin or custom API host | Optional explicit URL | Set `VITE_DEPLOYMENT_PROFILE=self-hosted`. |

---

## 2. Environment Variables

### Frontend (Build-Time `VITE_*` Variables)
- `VITE_APP_ENV`: `development` | `staging` | `production`
- `VITE_BASE_PATH`: Base subpath (default `/`; set automatically to `/<repo>/` in GitHub Pages CI)
- `VITE_API_BASE_URL`: External HTTPS backend origin (`https://api.example.com`) when frontend & backend are on different domains; leave empty for same-origin deployments.
- `VITE_STATIC_ONLY`: Set `true` to force static-only mode without remote multiplayer API calls.
- Optional Firebase client overrides (public client configuration; falls back to `firebase-applet-config.json`):
  - `VITE_FIREBASE_API_KEY`
  - `VITE_FIREBASE_AUTH_DOMAIN`
  - `VITE_FIREBASE_PROJECT_ID`
  - `VITE_FIREBASE_APP_ID`
  - `VITE_FIREBASE_FIRESTORE_DB_ID`
  - `VITE_FIREBASE_STORAGE_BUCKET`
  - `VITE_FIREBASE_MESSAGING_SENDER_ID`

> Never place private server secrets or service-account JSON keys into `VITE_*` variables.

### Backend (`server.ts` Runtime Variables)
- `PORT`: Listening port (default `3000`)
- `NODE_ENV`: `production` or `development`
- `ALLOWED_ORIGINS`: Comma-separated list of permitted browser origins for CORS (no wildcards in production), e.g.:
  `ALLOWED_ORIGINS="https://youruser.github.io,https://shatranj.yourdomain.com"`
- `APP_URL`: Primary public application URL (automatically included in allowed origins when set)
- `RATE_LIMIT_WINDOW_MS`: Rate limit window in ms (default `60000`)
- `RATE_LIMIT_MAX_REQUESTS`: Max API requests per IP per window (default `120`)
- `TRUST_PROXY`: Set `true` behind reverse proxies / Cloud Run / Render / Nginx (`true` automatically in `production`)

---

## 3. GitHub Pages + External Backend Setup

1. **Deploy the Backend API (`server.ts`)** to a free/container Node host (e.g. Cloud Run, Render, Fly.io, Railway):
   - Start command: `npm run start`
   - Env vars:
     - `NODE_ENV=production`
     - `ALLOWED_ORIGINS=https://<your-github-username>.github.io`
2. **Deploy the Frontend to GitHub Pages**:
   - In GitHub Repository **Settings → Secrets and variables → Actions → Variables**:
     - Optional: set `VITE_API_BASE_URL` to your HTTPS backend origin (`https://your-backend.example.com`).
     - If `VITE_API_BASE_URL` is unset, `.github/workflows/deploy-pages.yml` builds cleanly in static-only mode (`VITE_STATIC_ONLY=true`) so offline chess/Stockfish/studies still work without silent broken `/api` calls.
   - Deep-link refreshes are handled automatically by `public/404.html` and `%BASE_URL%` assets in `index.html`.
3. **Authorize your domain in Firebase Authentication**:
   - Firebase Console → **Authentication → Settings → Authorized domains** → add `<your-github-username>.github.io` (and any custom domain).

---

## 4. Vercel / Netlify / Cloudflare Pages + External Backend

- **Build command**: `npm run build`
- **Output directory**: `dist`
- **Environment variables**:
  - `VITE_APP_ENV=production`
  - `VITE_BASE_PATH=/`
  - `VITE_API_BASE_URL=https://api.yourdomain.com`
- Add your deployed frontend origin to `ALLOWED_ORIGINS` on the backend and to Firebase Authorized Domains.

---

## 5. Conventional Same-Origin Deployment (Cloud Run / VPS / Docker)

```bash
npm ci
npm run build
NODE_ENV=production PORT=3000 npm run start
```
The Express server serves `dist/` alongside `/api/health`, `/api/multiplayer/validate-move`, and `/api/multiplayer/moves/validate`.

---

## 6. Firebase Setup & Security Rules

- Free Spark / Starter Tier projects use:
  - Client-side Firebase SDK guarded by hardened `firestore.rules` (owner-only `/users/{userId}`, immutable append-only `/gameRooms/{roomId}/moves/{ply}`, turn-owner/clock/FEN constraints).
  - Stateless Firebase ID token verification + `chess.js` replay + idempotency keys + server elapsed clock checks on `/api/multiplayer/validate-move` (requires zero IAM / Cloud Billing).
- Whenever editing `firestore.rules` or `firebase-blueprint.json`:
  ```bash
  npm run lint:rules
  ```
  and deploy updated rules via Firebase CLI (`firebase deploy --only firestore:rules`) or AI Studio `DeployRules`.

---

## 7. Local Development & Troubleshooting

```bash
npm install
npm run dev
```

- **CORS errors from static frontend**: Confirm the exact scheme + hostname (`https://...`) matches `ALLOWED_ORIGINS` (no trailing slash).
- **401 Unauthorized on move validation**: Confirm the user is signed in with Firebase Auth and your static origin is added under Firebase Authorized Domains.
- **Health check (`GET /api/health`)**: Returns `{ ok, status, version, environment, authVerifierReady, databaseMode, features }` with no sensitive credentials exposed.
