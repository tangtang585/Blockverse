# Blockverse Rust server

Initial Rust multiplayer gateway for the Blockverse migration. See [the migration plan](../RUST_MIGRATION.md) for scope, limitations, and phases.

Run with `cargo run`. The default port is `3001`; health is available at `/health`, and room WebSockets use `/ws/{room_id}`.
