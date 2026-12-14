# Ludo Party — Standalone Backend (`backend` branch)

Standalone Node.js + Express + Socket.IO backend ready for direct Render deployment (no monorepo workspace setup needed).

## Render Web Service Settings
- **Branch:** `backend`
- **Root Directory:** *(leave blank)*
- **Build Command:** `npm install && npm run build`
- **Start Command:** `npm start`
- **Health Check Path:** `/api/health`
- **Optional Env Var:** `ALLOWED_ORIGIN` = `https://your-vercel-app.vercel.app`

## Local Run & Test
```bash
npm install
npm run build
npm test
npm start
```
