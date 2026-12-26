# Blockverse Rust migration

This migration is additive: the existing web client, Studio, Supabase authentication, published-game database, and current Node/MCP service remain available while Rust components are introduced and verified.

## Current Rust foundation

- `rust-server/`: Axum + Tokio HTTP and WebSocket service.
- `GET /health`: health and version endpoint.
- `GET /ws/{room_id}`: JSON-message room broadcast gateway.
- Room IDs are restricted to 1–48 ASCII letters, digits, underscores, and hyphens.
- WebSocket messages are capped at 16 KiB and must be JSON objects.
- `rust-server/render.yaml`: separate Render service definition.

## Run locally

From the repository root:

```sh
cd rust-server
cargo run
```

The server listens on `0.0.0.0:3001` by default. Set `PORT` to override it. Check `http://localhost:3001/health`.

Connect a WebSocket client to `ws://localhost:3001/ws/lobby`. Send JSON objects as text frames; messages are broadcast to other clients in the same room.

## Important current limitations

This is the first migration slice, not a completed Roblox-scale platform. Room state is in memory and is lost on restart. There is no authentication, durable persistence, authoritative physics, matchmaking, anti-cheat, or production rate limiting yet. Do not expose this gateway as a trusted production game authority until those controls are implemented.

The existing browser client still uses Three.js/JavaScript. A Rust game client and engine migration (Bevy/WebAssembly or a native Bevy client) is a separate phase; the current browser experience is intentionally preserved during this backend transition.

## Next migration phases

1. Add authenticated player sessions and server-side authorization.
2. Define versioned player/entity replication messages.
3. Add authoritative movement, physics validation, and room lifecycle limits.
4. Persist published worlds and creator data through the existing Supabase project using server-side credentials only.
5. Migrate the Studio/game runtime to a Rust/Bevy client and retain browser compatibility where feasible.
6. Add integration tests, observability, load tests, and deployment checks before routing production traffic to Rust.
