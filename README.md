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
\n\n## BLOCKVERSE Studio + MCP\n\n- Open `/studio.html` on the deployed website for the browser-based 3D editor.\n- The Render service exposes the remote MCP endpoint at `https://blockverse-multiplayer-t2xz.onrender.com/mcp`.\n- In Render, add an environment variable named `MCP_API_TOKEN` with a long, unique secret value. Do not commit the token to GitHub or share it publicly.\n- Paste that same token into Studio's MCP Connection panel. It is stored only in the current browser tab.\n- Configure your MCP client with the endpoint above and an HTTP `Authorization: Bearer <MCP_API_TOKEN>` header.\n- Available tools: `get_studio_world`, `create_part`, `update_part`, `delete_part`, and `list_online_players`. The world is currently held in server memory and resets if the Render service restarts.\n