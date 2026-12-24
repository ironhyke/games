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

---

## Customizing "Savage Captures" & Victory Memes

### 1. Tweaking Capture Tiers & Meme Categories (No Rebuild Needed)
Edit [client/public/config/events.config.json](client/public/config/events.config.json) (and [shared/src/eventsConfig.json](shared/src/eventsConfig.json) for server defaults):
- Adjust `minProgress`, `maxProgress`, `caption`, `durationMs` (<= 2500 ms for Tiers 1–4, <= 3500 ms for Tier 5), and `component` for each tier.
- Update `memes.durationMs`, `memes.safeRating` (`"g"` or `"pg"`), `memes.victoryCategories`, or `memes.loserCategories`.

### 2. Adding a New Capture Animation Component
1. Create a React component in `client/src/components/captures/` accepting `CaptureAnimationProps` (`event`, `tierConfig`).
2. Register it in `TIER_COMPONENT_REGISTRY` inside `client/src/components/captures/CaptureOverlay.tsx`.
3. Reference the component name in `events.config.json`.

### 3. Adding Local Victory / Loser Memes
1. Drop `.mp4`, `.webm`, `.gif`, `.webp`, or `.svg` clips into `client/public/memes/`.
2. Add an entry to `client/public/memes/manifest.json`:
   ```json
   {
     "id": "my-clip-1",
     "file": "my-clip.mp4",
     "title": "Total Victory",
     "tags": ["victory", "celebration"],
     "category": "victory",
     "rating": "g"
   }
   ```

### 4. Enabling KLIPY, GIPHY, or Tenor Official APIs (Optional)
Set any of these environment variables on the frontend (e.g. in Vercel or `client/.env.production`):
- `VITE_KLIPY_API_KEY=<your-klipy-key>`
- `VITE_GIPHY_API_KEY=<your-giphy-key>`
- `VITE_TENOR_API_KEY=<your-tenor-key>`

If no API key is set, the `MemeProvider` falls back automatically to the built-in local meme library. Players can also upload small custom images/GIFs (< 200 KB) directly in the Lobby.

---

## Chaos Ludo Expansion

Alongside **Classic** Ludo, hosts can pick any Chaos preset or build a custom rule mix:

### Game Modes
- **Classic**: Pure Ludo with CSPRNG dice and optional house rules.
- **Classic Plus**: Light chaos with mystery orbs and Pin Classes.
- **Total Chaos**: Pin Classes, Bishop/Sniper snipes, Alliances, Trading, Mercy Pleas, Bounties, Chaos Tiles, Storms, Portals, and Catch-Up Loot.
- **Betrayal Mode**: Alliances & bounties dominate with points-based scoring.
- **Speed Chaos**: 10-second blitz turns + half-length track turning home at step 24 + portals & storms.
- **Custom**: Individually toggle any mechanic and choose the win condition (**Classic 4 Home**, **Points Race to 200**, or **Last Pin Standing**).

### Pin Classes (Lobby Loadout `#1–#4`)
- **Standard** (`🔵`): Balanced classic pin.
- **Bishop** (`⛪`): Diagonal / mid-range snipe (cooldown & limited uses).
- **Sniper** (`🎯`): Long-range orthogonal / forward laser snipe with FX + shake.
- **Ninja** (`🥷`): Smoke Dash (`+3` steps, limited uses).
- **Tank** (`🛡️`): Iron Guard (`1-round` Shield + passive Chaos Bomb immunity).

### Tuning Chaos Config
Edit [shared/src/chaosConfig.json](shared/src/chaosConfig.json) (and [client/public/config/chaos.config.json](client/public/config/chaos.config.json)) to adjust mode presets, class cooldowns/uses, scoring weights, storm cadence, portal pairs, and board tile positions.
