use std::{collections::HashMap, env, net::SocketAddr, sync::Arc};

use axum::{
    extract::{
        ws::{Message, WebSocket, WebSocketUpgrade},
        Path, State,
    },
    http::StatusCode,
    response::IntoResponse,
    routing::get,
    Json, Router,
};
use futures_util::{SinkExt, StreamExt};
use serde::Serialize;
use serde_json::Value;
use tokio::sync::{broadcast, RwLock};
use tower_http::{cors::CorsLayer, trace::TraceLayer};
use tracing::{info, warn};

const MAX_MESSAGE_BYTES: usize = 16 * 1024;
const ROOM_CAPACITY: usize = 128;

type Rooms = Arc<RwLock<HashMap<String, broadcast::Sender<String>>>>;

#[derive(Clone)]
struct AppState {
    rooms: Rooms,
}

#[derive(Serialize)]
struct Health {
    status: &'static str,
    service: &'static str,
    version: &'static str,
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
    };

    let app = Router::new()
        .route("/", get(health))
        .route("/health", get(health))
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

    info!(%address, "Blockverse Rust server listening");
    axum::serve(listener, app)
        .with_graceful_shutdown(shutdown_signal())
        .await
        .expect("server failed");
}

async fn health() -> Json<Health> {
    Json(Health {
        status: "ok",
        service: "blockverse-rust-server",
        version: env!("CARGO_PKG_VERSION"),
    })
}

async fn join_room(
    Path(room_id): Path<String>,
    State(state): State<AppState>,
    upgrade: WebSocketUpgrade,
) -> Result<impl IntoResponse, StatusCode> {
    if !valid_room_id(&room_id) {
        return Err(StatusCode::BAD_REQUEST);
    }

    let sender = {
        let mut rooms = state.rooms.write().await;
        rooms
            .entry(room_id.clone())
            .or_insert_with(|| broadcast::channel(ROOM_CAPACITY).0)
            .clone()
    };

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
