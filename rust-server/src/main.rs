use std::{collections::HashMap, env, net::SocketAddr, sync::Arc};

use axum::{
    extract::{
        ws::{Message, WebSocket, WebSocketUpgrade},
        Path, State,
    },
    http::{HeaderMap, StatusCode},
    response::IntoResponse,
    routing::{get, post},
    Json, Router,
};
use futures_util::{SinkExt, StreamExt};
use reqwest::Client;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use tokio::sync::{broadcast, RwLock};
use tower_http::{cors::CorsLayer, trace::TraceLayer};
use tracing::{info, warn};

const MAX_MESSAGE_BYTES: usize = 16 * 1024;
const MAX_ROBLOX_MESSAGE_BYTES: usize = 1_000;
const ROOM_CAPACITY: usize = 128;
const ROBLOX_BRIDGE_ROOM: &str = "roblox-bridge";

type Rooms = Arc<RwLock<HashMap<String, broadcast::Sender<String>>>>;

#[derive(Clone)]
struct AppState {
    rooms: Rooms,
    http: Client,
    bridge_token: Option<String>,
    roblox_api_key: Option<String>,
    roblox_universe_id: Option<String>,
    roblox_player_count: Arc<RwLock<u64>>,
    roblox_servers: Arc<RwLock<HashMap<String, u64>>>,
}

#[derive(Serialize)]
struct Health {
    status: &'static str,
    service: &'static str,
    version: &'static str,
}

#[derive(Serialize)]
struct PlatformStatus {
    rust_multiplayer: &'static str,
    roblox_open_cloud: &'static str,
    roblox_universe_configured: bool,
    bridge_auth_configured: bool,
    roblox_players_observed: u64,
    roblox_servers_observed: usize,
    note: &'static str,
}

#[derive(Deserialize)]
struct RobloxMessageRequest {
    topic: String,
    message: String,
}

#[derive(Deserialize, Serialize)]
struct RobloxBridgeEvent {
    event: String,
    user_id: String,
    username: String,
    place_id: String,
    job_id: String,
}

#[tokio::main]
async fn main() {
    tracing_subscriber::fmt()
        .with_env_filter(
            env::var("RUST_LOG").unwrap_or_else(|_| "blockverse_server=info,tower_http=info".into()),
        )
        .init();

    let state = AppState {
        rooms: Arc::new(RwLock::new(HashMap::new())),
        http: Client::builder()
            .timeout(std::time::Duration::from_secs(8))
            .build()
            .expect("failed to build HTTP client"),
        bridge_token: env::var("BLOCKVERSE_BRIDGE_TOKEN").ok().filter(|v| !v.is_empty()),
        roblox_api_key: env::var("ROBLOX_OPEN_CLOUD_API_KEY").ok().filter(|v| !v.is_empty()),
        roblox_universe_id: env::var("ROBLOX_UNIVERSE_ID").ok().filter(|v| !v.is_empty()),
        roblox_player_count: Arc::new(RwLock::new(0)),
        roblox_servers: Arc::new(RwLock::new(HashMap::new())),
    };

    let app = Router::new()
        .route("/", get(health))
        .route("/health", get(health))
        .route("/api/platforms", get(platform_status))
        .route("/api/roblox/messages", post(publish_roblox_message))
        .route("/api/bridge/roblox/events", post(receive_roblox_event))
        .route("/ws/{room_id}", get(join_room))
        .with_state(state)
        .layer(CorsLayer::permissive())
        .layer(TraceLayer::new_for_http());

    let port = env::var("PORT")
        .ok()
        .and_then(|value| value.parse::<u16>().ok())
        .unwrap_or(3001);
    let address = SocketAddr::from(([0, 0, 0, 0], port));
    let listener = tokio::net::TcpListener::bind(address)
        .await
        .expect("failed to bind server port");

    info!(%address, "Blockverse Rust hybrid gateway listening");
    axum::serve(listener, app)
        .with_graceful_shutdown(shutdown_signal())
        .await
        .expect("server failed");
}

async fn health() -> Json<Health> {
    Json(Health {
        status: "ok",
        service: "blockverse-rust-hybrid-gateway",
        version: env!("CARGO_PKG_VERSION"),
    })
}

async fn platform_status(State(state): State<AppState>) -> Json<PlatformStatus> {
    let configured = state.roblox_api_key.is_some() && state.roblox_universe_id.is_some();
    let players = *state.roblox_player_count.read().await;
    let now = unix_now();
    let mut servers = state.roblox_servers.write().await;
    servers.retain(|_, last_seen| now.saturating_sub(*last_seen) < 180);
    let server_count = servers.len();
    Json(PlatformStatus {
        rust_multiplayer: "available",
        roblox_open_cloud: if configured { "configured" } else { "needs_server_configuration" },
        roblox_universe_configured: state.roblox_universe_id.is_some(),
        bridge_auth_configured: state.bridge_token.is_some(),
        roblox_players_observed: players,
        roblox_servers_observed: server_count,
        note: "Roblox-hosted experiences and Rust-hosted Blockverse rooms remain separate runtimes.",
    })
}

async fn publish_roblox_message(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(input): Json<RobloxMessageRequest>,
) -> Result<Json<Value>, StatusCode> {
    if !authorized(&headers, state.bridge_token.as_deref()) {
        return Err(StatusCode::UNAUTHORIZED);
    }
    if !valid_topic(&input.topic)
        || input.message.trim().is_empty()
        || input.message.len() > MAX_ROBLOX_MESSAGE_BYTES
    {
        return Err(StatusCode::BAD_REQUEST);
    }

    let api_key = state.roblox_api_key.as_deref().ok_or(StatusCode::SERVICE_UNAVAILABLE)?;
    let universe_id = state.roblox_universe_id.as_deref().ok_or(StatusCode::SERVICE_UNAVAILABLE)?;
    if !universe_id.bytes().all(|b| b.is_ascii_digit()) {
        return Err(StatusCode::SERVICE_UNAVAILABLE);
    }

    let url = format!(
        "https://apis.roblox.com/cloud/v2/universes/{}:publishMessage",
        universe_id
    );
    let response = state
        .http
        .post(url)
        .header("x-api-key", api_key)
        .json(&serde_json::json!({
            "topic": input.topic,
            "message": input.message
        }))
        .send()
        .await
        .map_err(|_| StatusCode::BAD_GATEWAY)?;

    if !response.status().is_success() {
        warn!(status = %response.status(), "Roblox Open Cloud message publish failed");
        return Err(StatusCode::BAD_GATEWAY);
    }

    Ok(Json(serde_json::json!({
        "ok": true,
        "platform": "roblox",
        "operation": "message_published"
    })))
}

async fn receive_roblox_event(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(event): Json<RobloxBridgeEvent>,
) -> Result<Json<Value>, StatusCode> {
    if !authorized(&headers, state.bridge_token.as_deref()) {
        return Err(StatusCode::UNAUTHORIZED);
    }

    if !matches!(event.event.as_str(), "player_joined" | "player_left")
        || event.user_id.is_empty()
        || event.user_id.len() > 32
        || !event.user_id.bytes().all(|b| b.is_ascii_digit())
        || event.username.is_empty()
        || event.username.len() > 32
        || event.place_id.len() > 32
        || event.job_id.len() > 64
    {
        return Err(StatusCode::BAD_REQUEST);
    }

    {
        let mut count = state.roblox_player_count.write().await;
        if event.event == "player_joined" {
            *count = count.saturating_add(1);
        } else {
            *count = count.saturating_sub(1);
        }
    }

    Ok(Json(serde_json::json!({ "ok": true, "accepted": true })))
}

fn authorized(headers: &HeaderMap, expected: Option<&str>) -> bool {
    let Some(expected) = expected else { return false };
    let Some(supplied) = headers
        .get(axum::http::header::AUTHORIZATION)
        .and_then(|value| value.to_str().ok())
        .and_then(|value| value.strip_prefix("Bearer "))
    else {
        return false;
    };
    constant_time_eq(supplied.as_bytes(), expected.as_bytes())
}

fn constant_time_eq(left: &[u8], right: &[u8]) -> bool {
    let mut diff = left.len() ^ right.len();
    let max_len = left.len().max(right.len());
    for index in 0..max_len {
        let a = left.get(index).copied().unwrap_or(0);
        let b = right.get(index).copied().unwrap_or(0);
        diff |= (a ^ b) as usize;
    }
    diff == 0
}

fn unix_now() -> u64 {\n    std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0)\n}\n\nfn valid_topic(topic: &str) -> bool {
    !topic.is_empty()
        && topic.len() <= 80
        && topic.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_' || b == b'.')
}

async fn room_sender(rooms: &Rooms, room_id: &str) -> broadcast::Sender<String> {
    let mut rooms = rooms.write().await;
    rooms
        .entry(room_id.to_owned())
        .or_insert_with(|| broadcast::channel(ROOM_CAPACITY).0)
        .clone()
}

async fn join_room(
    Path(room_id): Path<String>,
    State(state): State<AppState>,
    upgrade: WebSocketUpgrade,
) -> Result<impl IntoResponse, StatusCode> {
    if !valid_room_id(&room_id) {
        return Err(StatusCode::BAD_REQUEST);
    }

    let sender = room_sender(&state.rooms, &room_id).await;
    Ok(upgrade
        .max_message_size(MAX_MESSAGE_BYTES)
        .max_frame_size(MAX_MESSAGE_BYTES)
        .on_upgrade(move |socket| handle_socket(socket, sender, room_id)))
}

fn valid_room_id(room_id: &str) -> bool {
    !room_id.is_empty()
        && room_id.len() <= 48
        && room_id
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || byte == b'-' || byte == b'_')
}

async fn handle_socket(
    socket: WebSocket,
    sender: broadcast::Sender<String>,
    room_id: String,
) {
    let mut receiver = sender.subscribe();
    let (mut sink, mut stream) = socket.split();

    let welcome = serde_json::json!({
        "type": "system",
        "event": "connected",
        "room": room_id,
        "message": "Connected to Blockverse Rust multiplayer gateway"
    });
    if sink.send(Message::Text(welcome.to_string().into())).await.is_err() {
        return;
    }

    loop {
        tokio::select! {
            incoming = stream.next() => {
                match incoming {
                    Some(Ok(Message::Text(text))) => {
                        let payload = text.as_str();
                        if payload.len() > MAX_MESSAGE_BYTES {
                            let _ = sink.send(Message::Close(None)).await;
                            break;
                        }

                        match serde_json::from_str::<Value>(payload) {
                            Ok(value) if value.is_object() => {
                                if sender.send(payload.to_owned()).is_err() {
                                    warn!(room = %room_id, "message had no active room subscribers");
                                }
                            }
                            _ => {
                                let error = serde_json::json!({
                                    "type": "error",
                                    "code": "invalid_message",
                                    "message": "Send a JSON object."
                                });
                                if sink.send(Message::Text(error.to_string().into())).await.is_err() {
                                    break;
                                }
                            }
                        }
                    }
                    Some(Ok(Message::Ping(bytes))) => {
                        if sink.send(Message::Pong(bytes)).await.is_err() {
                            break;
                        }
                    }
                    Some(Ok(Message::Close(_))) | None | Some(Err(_)) => break,
                    Some(Ok(Message::Binary(_))) => {
                        let error = serde_json::json!({
                            "type": "error",
                            "code": "binary_not_supported"
                        });
                        if sink.send(Message::Text(error.to_string().into())).await.is_err() {
                            break;
                        }
                    }
                    Some(Ok(Message::Pong(_))) => {}
                }
            }
            outgoing = receiver.recv() => {
                match outgoing {
                    Ok(payload) => {
                        if sink.send(Message::Text(payload.into())).await.is_err() {
                            break;
                        }
                    }
                    Err(broadcast::error::RecvError::Lagged(_)) => {
                        let warning = serde_json::json!({
                            "type": "warning",
                            "code": "messages_skipped",
                            "message": "Client could not keep up with the room stream."
                        });
                        if sink.send(Message::Text(warning.to_string().into())).await.is_err() {
                            break;
                        }
                    }
                    Err(broadcast::error::RecvError::Closed) => break,
                }
            }
        }
    }

    info!(room = %room_id, "multiplayer client disconnected");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn validates_roblox_topics() {
        assert!(valid_topic("blockverse-control"));
        assert!(valid_topic("topic.v2"));
        assert!(!valid_topic(""));
        assert!(!valid_topic("bad topic"));
        assert!(!valid_topic(&"a".repeat(81)));
    }

    #[test]
    fn compares_tokens_without_early_exit() {
        assert!(constant_time_eq(b"secret", b"secret"));
        assert!(!constant_time_eq(b"secret", b"secreT"));
        assert!(!constant_time_eq(b"short", b"longer"));
    }

    #[test]
    fn validates_room_ids() {
        assert!(valid_room_id("lobby_01"));
        assert!(!valid_room_id("../admin"));
        assert!(!valid_room_id(""));
    }
}

async fn shutdown_signal() {
    let ctrl_c = async {
        tokio::signal::ctrl_c()
            .await
            .expect("failed to install Ctrl+C handler");
    };

    #[cfg(unix)]
    let terminate = async {
        tokio::signal::unix::signal(tokio::signal::unix::SignalKind::terminate())
            .expect("failed to install termination handler")
            .recv()
            .await;
    };

    #[cfg(not(unix))]
    let terminate = std::future::pending::<()>();

    tokio::select! {
        _ = ctrl_c => {},
        _ = terminate => {},
    }
}
