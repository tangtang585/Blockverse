# Blockverse Hybrid Architecture (Roblox + Rust)

## Goal

Blockverse has two hosting targets behind one creator/discovery identity:

- **Roblox Cloud:** Roblox-native experiences run on Roblox's own servers, use Roblox player identity/session handling, and use Roblox engine services.
- **Blockverse Cloud:** Independent experiences run on Blockverse's Rust service and eventually a Bevy client/runtime.
- **Shared platform layer:** Blockverse account linking, discovery metadata, creator publishing workflows, and carefully scoped bridge events.

This is an integration between two runtimes, not a way to run Rust binaries inside Roblox. Roblox places must be authored for Roblox and use Luau. Rust/Bevy experiences run on Blockverse infrastructure.

## Current implementation on rust-rebuild

### Rust gateway

- `GET /health`: health probe.
- `GET /api/platforms`: reports whether Roblox Open Cloud settings and bridge authentication are configured, plus an approximate in-memory observed player count.
- `POST /api/roblox/messages`: authenticated server-to-Roblox MessagingService publish operation.
- `POST /api/bridge/roblox/events`: authenticated Roblox-to-Rust player join/leave event receiver.
- `GET /ws/{room_id}`: existing independent Rust multiplayer room transport.

All bridge operations require `Authorization: Bearer <BLOCKVERSE_BRIDGE_TOKEN>`. Roblox Open Cloud credentials remain on the Rust host in `ROBLOX_OPEN_CLOUD_API_KEY`; the API key is never sent to clients or stored in this repository.

### Roblox-side bridge

`roblox/BlockverseBridge.server.lua` is designed to run from ServerScriptService. It:
- Uses the Roblox Secrets Store through `HttpService:GetSecret()`.
- Sends player join/leave events to the Rust gateway.
- Subscribes to the `blockverse-control` MessagingService topic.
- Supports a small, harmless announcement message only; it does not execute arbitrary code.

The Rust player count is an approximate telemetry counter. It resets on Rust service restart and can drift if Roblox events are missed; it is not authoritative player presence.

### Roblox place publishing

`.github/workflows/publish-roblox-place.yml` adds a manual GitHub Actions publishing path for a checked-in `.rbxl` or `.rbxlx` place file. It uploads to the configured Place ID using Roblox's Assets API and polls the asynchronous operation result.

The GitHub Actions secret `ROBLOX_OPEN_CLOUD_API_KEY` needs universe-scoped `universe:publish` permission. The Rust Render service key needs the separate `universe-messaging-service:publish` permission. Keep the permissions narrow and scoped to the intended experience.

## Required Render environment variables

- `BLOCKVERSE_BRIDGE_TOKEN`: random shared bridge token.
- `ROBLOX_OPEN_CLOUD_API_KEY`: server-side Roblox Open Cloud key with messaging publish permission.
- `ROBLOX_UNIVERSE_ID`: numeric Roblox Universe ID.
- `RUST_LOG`: optional log filter.

The bridge token must also be added as a Roblox experience Secret named `BLOCKVERSE_BRIDGE_TOKEN`, restricted to the Rust service's exact domain.

## Setup sequence

1. Deploy the separate Rust Render service using `rust-server/render.yaml`.
2. Set the Render environment variables above. Do not commit credentials.
3. Copy the deployed Rust URL into `RUST_BASE_URL` in the Roblox server script.
4. Create the matching Roblox secret and allow HTTP requests for the experience.
5. Install the script in ServerScriptService and publish the Roblox experience.
6. Check `GET /api/platforms` on the Rust service.
7. Use the Rust API to publish a test announcement to the `blockverse-control` topic.

## Boundaries and next work

- Roblox servers do not host the Rust game server process.
- The two runtimes do not share physics, replication, or teleport sessions automatically.
- Cross-platform account linking needs an explicit secure OAuth/linking flow; usernames alone are not identity proof.
- Shared discovery and creator metadata still need a common data model and ownership checks.
- Rust multiplayer still needs authenticated sessions, authoritative movement/physics, matchmaking, persistent room state, rate limits, and load tests before production.
- The Roblox bridge currently reports basic session events and announcements; richer gameplay synchronization needs a deliberately designed schema and Roblox-approved service limits.
- The Rust service has not yet been deployed or verified against a real Roblox Universe. Configure IDs and secrets before expecting the integration to become active.


## Shared discovery catalog (added)

The existing Node service already provides persistent game discovery and creator publishing through Supabase. The hybrid migration `supabase/hybrid_platform.sql` adds a `platform` discriminator plus optional Roblox Universe ID, Place ID, thumbnail URL, and Supabase creator ID. The Node discovery endpoint now accepts `?platform=all|blockverse|roblox` and returns platform metadata. New Studio publishes are tagged as `blockverse`.

This is catalog metadata, not automatic cross-runtime execution. A Roblox place must still be published through Roblox Open Cloud and a Rust-hosted game must be deployed to Blockverse infrastructure. Account linking remains a separate pending step and must use Roblox OAuth 2.0 Authorization Code + PKCE with server-side state validation; do not link accounts based only on usernames. Roblox documents OAuth 2.0 as beta and recommends PKCE, with the authenticated user ID available from the userinfo `sub` claim.


## Roblox account linking (backend added)

The Node service implements `POST /api/roblox/oauth/start`, `GET /api/roblox/oauth/callback`, `GET /api/roblox/link`, and `DELETE /api/roblox/link`. Start requires a valid Supabase access token; callback uses a one-time state and PKCE verifier, exchanges the authorization code, fetches Roblox userinfo, then stores the verified Roblox subject and minimal profile fields in `roblox_account_links`. The service does not persist Roblox access or refresh tokens.

Run `supabase/roblox_account_links.sql` and set `ROBLOX_OAUTH_CLIENT_ID`, `ROBLOX_OAUTH_CLIENT_SECRET`, `ROBLOX_OAUTH_REDIRECT_URI`, `BLOCKVERSE_WEB_URL`, and the existing Supabase server secrets in Render. The exact callback URL must be registered in the Roblox OAuth app. The frontend link button still needs to be wired to these endpoints. Pending OAuth state is in-memory and requires the callback to reach the same service instance.
