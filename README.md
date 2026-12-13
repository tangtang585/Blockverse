# BLOCKVERSE

A browser-first 3D gaming platform starter. This repository contains a Vite + Three.js web client and a Colyseus multiplayer room server.

## Included in this first build
- Responsive game-discovery homepage
- Playable 3D block-world demo with keyboard and touch controls
- Avatar color selection and player movement
- Colyseus multiplayer room server and browser client integration
- Local demo fallback when the multiplayer server is not deployed
- Community safety/reporting entry points

## Run locally
Web client: `npm install` then `npm run dev`.

Multiplayer server: `cd server && npm install && npm start`.

Set `VITE_MULTIPLAYER_URL` to your deployed Colyseus server WebSocket URL (for example `wss://your-server.example.com`). The server listens on `PORT` (default 2567).

## Deployment
- Deploy the root folder to Vercel using the Vite preset.
- Deploy the `server/` folder as a persistent Node.js service with WebSocket support; set its root directory to `server` and start command to `npm start`.
- Set `VITE_MULTIPLAYER_URL` in Vercel to the server's secure `wss://` URL, then redeploy.

This is the first playable foundation, not full Roblox feature parity. Persistent accounts, inventories, creator publishing, moderation operations, and a production economy need additional trusted backend services and implementation.
