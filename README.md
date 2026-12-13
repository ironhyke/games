# Ludo Party — Fair Online Multiplayer Ludo

Play classic 2–4 player Ludo with friends right in your browser — no installs, no accounts, and server-verified fair dice.

## Features

### Stage 1 — Core Gameplay, Fairness & Real-Time Sync
- **Classic 15×15 Ludo Engine (`shared/`)**:
  - 4 colors (Red, Green, Yellow, Blue), 4 tokens per player, 2–4 active players.
  - Roll a **6** to bring a token out of the yard; rolling a **6** grants an extra turn; **3 consecutive 6s** forfeit the turn.
  - Capturing opponent tokens on non-safe squares sends them back to their yard; **Star squares** and **Start squares** are safe.
  - Exact roll required to enter the Center Home triangle.
  - Legal move highlighting & auto-skip when no move is possible.
  - Configurable house rules in the lobby: **Stack tokens as blocks**, **Bonus roll on capture/home**, **Continue ranking 2nd & 3rd**, **Turn timer** (`15s / 30s / 45s / 60s / off`), and **Power-Up Mode** (OFF by default).
- **Authoritative Server (`server/`)**:
  - Dice rolls generated exclusively on the server via Node's CSPRNG `crypto.randomInt(1, 7)` (uniform 1–6 distribution).
  - Every move and power-up validated server-side; illegal or out-of-turn requests are rejected.
  - Collision-free 6-character room codes, shareable `?room=CODE` links, session-token rejoin on page refresh, spectator mode, disconnect grace window + auto-skip + host "Continue without player", and per-socket rate limiting.

### Stage 2 — Visuals, Animations, Audio & Extras
- **Animated 3D Dice** with Web Audio synthesized roll/land/hop/bonk/win sound effects + optional background music & mute button.
- **Smooth 60fps SVG Board** with step-by-step hopping animations, capture `💥 BONK!` popups, confetti celebrations, and 3 board themes (**Classic**, **Neon**, **Wooden**) + **Light / Dark** UI mode.
- **Fun Social Features**: floating emoji reactions (`😂 😡 🔥 👏 🎉 😭 🎲 💀`), live room chat, player avatars, dynamic end-of-game titles (*Token Hunter*, *Lucky Roller*, *Ludo Champion*, etc.), stats breakdown, and host rematch controls.

---

## Local Setup & Run

### Prerequisites
- Node.js 20+ (tested on Node 26)
- npm 10+

### Install & Run in Development
```bash
npm install
npm run build --workspace=shared
npm run dev
```
- Frontend (Vite): http://localhost:5173 (proxies `/api` and `/socket.io` to port `3001`)
- Backend (Express + Socket.IO): http://localhost:3001

### Run Production Build Locally (Single Port)
```bash
npm run build
npm start
```
Then open http://localhost:3001 in multiple browser tabs/devices!

### Run Tests
```bash
npm test
```

---

## Deployment

### Option A: Vercel (Frontend) + Render (Backend) — Recommended
1. Push this repository to GitHub.
2. **Deploy Backend on Render**:
   - On [Render](https://render.com), click **New + → Blueprint** (or **Web Service**) and select your repo.
   - `render.yaml` is pre-configured to build `@ludo/shared` + `@ludo/server` and run `npm run start`.
   - Copy your Render service URL (e.g. `https://ludo-party-api.onrender.com`).
3. **Deploy Frontend on Vercel**:
   - On [Vercel](https://vercel.com), import the same GitHub repository (keep Root Directory at repo root — `vercel.json` is pre-configured).
   - Add Environment Variable:
     - `VITE_SERVER_URL` = `https://ludo-party-api.onrender.com` (your Render URL, no trailing slash)
   - Deploy! Share your Vercel link (`https://your-app.vercel.app`) with friends.
   - *(Optional)* On Render, set `ALLOWED_ORIGIN` to your Vercel URL (`https://your-app.vercel.app`) to restrict CORS strictly to your frontend.

### Option B: Render Only (Single Service)
- Set Build Command to `npm install --include=dev && npm run build` and Start Command to `npm run start`. The backend will serve the built React client on the same origin.

### Option C: Docker
```bash
docker build -t ludo-party .
docker run -p 3001:3001 ludo-party
```
