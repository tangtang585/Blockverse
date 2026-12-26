# Roblox integration

This folder contains the server-only Luau bridge for the Roblox-hosted half of
Blockverse. It does not replace Roblox's engine or run Rust binaries inside
Roblox servers. Roblox continues to host and simulate Roblox places; Rust
continues to host independent Blockverse rooms.

## Install the server bridge

1. Open the Roblox experience in Studio.
2. Enable **Allow HTTP Requests** in Experience Settings > Security.
3. In Creator Dashboard > your experience > Secrets, create a secret named
   `BLOCKVERSE_BRIDGE_TOKEN`. Its value must exactly match the
   `BLOCKVERSE_BRIDGE_TOKEN` environment variable on the Rust service.
   Allow the secret for the exact Rust service domain.
4. Put `BlockverseBridge.server.lua` in `ServerScriptService`.
5. Replace `RUST_BASE_URL` in the script with the deployed Rust service URL.
6. Publish the Roblox experience.

The script uses `HttpService:GetSecret()`; the token is not embedded in source
code or replicated to player clients. The script reports player join/leave
events to Rust. The Rust service exposes only an aggregate observed-player
counter, not player identifiers.

## Rust service environment

Set these values in the Rust Render service:

- `BLOCKVERSE_BRIDGE_TOKEN`: long random shared token; keep private.
- `ROBLOX_OPEN_CLOUD_API_KEY`: Roblox Open Cloud API key; server-side only.
- `ROBLOX_UNIVERSE_ID`: numeric Universe ID for the Roblox experience.

Grant the Open Cloud key only the required universe-scoped
`universe-messaging-service:publish` permission. Do not put this key in
Roblox client code, GitHub source, or Vercel public environment variables.

## Rust to Roblox messages

The Rust service accepts authenticated requests at
`POST /api/roblox/messages`:

```json
{
  "topic": "blockverse-control",
  "message": "{\"type\":\"announcement\",\"text\":\"Welcome to Blockverse!\"}"
}
```

Use an Authorization header of `Bearer <BLOCKVERSE_BRIDGE_TOKEN>`. The message
is published through Roblox Open Cloud MessagingService. The Luau bridge
currently supports only announcement messages; it never evaluates code or
executes arbitrary commands.

## Roblox to Rust events

The Roblox server script sends authenticated player join/leave events to
`POST /api/bridge/roblox/events`. Rust tracks an approximate in-memory count.
It resets when the Rust service restarts and is not an authoritative Roblox
player count.

## Publishing Roblox places

Use the `Publish Roblox Place` GitHub Actions workflow to publish a checked-in
`.rbxl` or `.rbxlx` file. Add a repository Actions secret named
`ROBLOX_OPEN_CLOUD_API_KEY`, and grant it the universe-scoped
`universe:publish` permission for the target experience. The workflow asks
for the target Place ID and place file path, then polls Roblox's asynchronous
publish operation until it completes.

Roblox place publishing is separate from Rust server deployment. A Roblox
place must still use Roblox-supported Luau and Roblox services.


## What "connect to Roblox" means

- **Launch:** Blockverse opens the official Roblox experience URL for the configured
  Place ID. Roblox then handles app launch, authentication, matchmaking, and
  server selection. This does not force a particular Roblox JobId or let
  Blockverse join a private server without its supported invite/access flow.
- **Roblox server to Blockverse:** opted-in places run the ServerScriptService
  bridge. Each server reports lifecycle heartbeats and player join/leave events
  over HTTPS to the Rust gateway.
- **Blockverse to Roblox server:** the Rust gateway publishes messages through
  Roblox Open Cloud MessagingService. Only running servers subscribed to the
  topic receive them; Roblox controls delivery and service limits.
- **Coverage:** games that do not install and authorize this bridge cannot be
  monitored or controlled by Blockverse. This is an opt-in integration, not
  access to every Roblox game or every live server.
