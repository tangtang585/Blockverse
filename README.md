# BLOCKVERSE

A browser-first 3D gaming platform starter. The web client is built with Vite + Three.js. The multiplayer and MCP server runs from the `server/` folder.

## Included
- Responsive game-discovery homepage and playable 3D Blockworld demo
- Keyboard and touch movement
- Colyseus multiplayer room server
- Browser-based 3D BLOCKVERSE Studio at `/studio.html`
- MCP server tools for inspecting and editing the shared Studio world
- Local demo fallback when multiplayer is unavailable

## Run locally
Web client: `npm install` then `npm run dev`.

Multiplayer + MCP server: `cd server && npm install && npm start`.

Set `VITE_MULTIPLAYER_URL` in Vercel to the secure WebSocket URL for the multiplayer server, such as `wss://your-server.example.com`.

## Vercel deployment
1. Import `tangtang585/Blockverse` into Vercel.
2. Set the project root to the repository root.
3. Use the Vite framework preset, build command `npm run build`, and output directory `dist`.
4. Deploy. Vercel serves the homepage and browser Studio at `/studio.html`.

The existing `vercel.json` configures the Vite build. The Colyseus WebSocket + MCP service remains a persistent Node service in `server/` (currently configured for Render), because it maintains live multiplayer rooms and MCP sessions. Vercel hosts the browser app; it does not replace that always-on room service.

## MCP setup
The MCP endpoint is:

`https://blockverse-multiplayer-t2xz.onrender.com/mcp`

Configure the Render service with an environment variable:
- `MCP_API_TOKEN`: a long, random, private token. Generate it privately and add it in the Render dashboard. Do not commit it to this repository.

Open BLOCKVERSE Studio, enter the same token in the MCP Connection panel, then press **Connect to server**. The token is held in the current browser tab's session storage and is sent as an Authorization bearer token. Do not paste it into public chats, source files, or screenshots.

Configure a compatible MCP client with the endpoint above and HTTP header `Authorization: Bearer YOUR_MCP_API_TOKEN`.

### Available MCP tools
- `get_studio_world` — read the current world and parts
- `create_part` — create a bounded block
- `update_part` — change a part's name, position, size, or color
- `delete_part` — delete a part by ID
- `list_online_players` — list current public-room player sessions

The editor syncs with the shared server world. The current world store is in server memory, so it resets if the Render service restarts. Persistent world saving, creator publishing, and production moderation still need further implementation.

## Safety and limits
MCP tools are limited to bounded world editing and reading online player sessions. Part count is capped at 300; positions and sizes are validated server-side. Keep the MCP token private and only connect trusted clients.


## Account authentication
The homepage includes email/password sign-up, login, session restore, and logout using Supabase Auth.

In the Vercel project settings, add these environment variables for the environments you deploy:
- `VITE_SUPABASE_URL`: your Supabase project URL
- `VITE_SUPABASE_ANON_KEY`: your Supabase publishable/anon key

Then redeploy. In Supabase Authentication settings, add your BLOCKVERSE Vercel site URL to the allowed redirect URLs. Never put a Supabase service-role key in Vercel client-side variables or browser code. Until both public settings are configured, the account dialog will explain that setup is incomplete.


## Permanent public game publishing

Published games are stored in Supabase instead of server memory, so they survive Render restarts and redeploys.

1. In the Supabase SQL Editor, run `supabase/published_games.sql` from this repository.
2. In the Render service for `blockverse-multiplayer`, add these private environment variables:
   - `SUPABASE_URL`: the same Supabase project URL used by the website.
   - `SUPABASE_SERVICE_ROLE_KEY`: the Supabase service-role/secret key. Keep this only on Render; never add it to Vercel or browser code.
3. Redeploy the Render service. Publishing and public game discovery use the database after it restarts.

The public API only exposes published game records. The service-role key is used server-side and is never returned to browsers.


## Hybrid game discovery

Run `supabase/hybrid_platform.sql` after the original `supabase/published_games.sql` migration. It adds platform metadata to the shared catalog so one discovery API can return both Blockverse-hosted and Roblox-hosted experiences.

- `GET /api/games` — list all published experiences.
- `GET /api/games?platform=blockverse` — list Blockverse/Rust experiences.
- `GET /api/games?platform=roblox` — list Roblox experiences.
- `GET /api/games/:id` — fetch one experience and its world data.

Each catalog record now includes `platform`, and Roblox records can include `robloxUniverseId`, `robloxPlaceId`, and `thumbnailUrl`. Existing Studio publishes are tagged `platform: blockverse`. Roblox place publishing remains a separate Roblox Open Cloud workflow; adding an experience to discovery is a separate catalog operation.

Roblox account linking is not enabled yet. The next implementation must use Roblox OAuth 2.0 Authorization Code + PKCE, bind the verified Roblox subject to the signed-in Supabase user, and store only the minimum identity metadata needed. Never treat a typed Roblox username as proof of account ownership.
