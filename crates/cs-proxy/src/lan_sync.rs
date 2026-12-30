use axum::body::Bytes;
use axum::extract::Query;
use axum::http::header::{
    ACCESS_CONTROL_ALLOW_HEADERS, ACCESS_CONTROL_ALLOW_METHODS, ACCESS_CONTROL_ALLOW_ORIGIN,
    CONTENT_TYPE,
};
use axum::http::{HeaderValue, StatusCode};
use axum::response::{IntoResponse, Response};
use serde::{Deserialize, Serialize};
use std::collections::VecDeque;
use std::sync::Mutex;
use uuid::Uuid;

pub const MAX_SYNC_PAYLOAD_BYTES: usize = 8 * 1024 * 1024;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct LanSyncHostInfo {
    pub url: String,
    pub lan_ip: String,
    pub port: u16,
    pub pin: String,
    pub qr_payload: String,
}

#[derive(Deserialize)]
pub struct PinQuery {
    pub pin: Option<String>,
}

struct LanSyncInner {
    active: bool,
    pin: String,
    snapshot_json: Bytes,
    incoming: VecDeque<Bytes>,
}

impl Default for LanSyncInner {
    fn default() -> Self {
        Self {
            active: false,
            pin: String::new(),
            snapshot_json: Bytes::from_static(b"{}"),
            incoming: VecDeque::new(),
        }
    }
}

#[derive(Default)]
pub struct LanSyncHub {
    inner: Mutex<LanSyncInner>,
}

impl LanSyncHub {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn generate_pin() -> String {
        let raw = Uuid::new_v4().as_u128();
        let num = (raw % 900_000) as u32 + 100_000;
        format!("{num:06}")
    }

    pub fn start_host(&self, snapshot_json: String) -> String {
        let pin = Self::generate_pin();
        let mut guard = self.inner.lock().unwrap_or_else(|p| p.into_inner());
        guard.active = true;
        guard.pin = pin.clone();
        guard.snapshot_json = Bytes::from(snapshot_json);
        guard.incoming.clear();
        pin
    }

    pub fn stop_host(&self) {
        let mut guard = self.inner.lock().unwrap_or_else(|p| p.into_inner());
        guard.active = false;
        guard.pin.clear();
    }

    pub fn update_snapshot(&self, snapshot_json: String) {
        let mut guard = self.inner.lock().unwrap_or_else(|p| p.into_inner());
        guard.snapshot_json = Bytes::from(snapshot_json);
    }

    pub fn drain_incoming(&self) -> Vec<String> {
        let mut guard = self.inner.lock().unwrap_or_else(|p| p.into_inner());
        guard
            .incoming
            .drain(..)
            .filter_map(|b| String::from_utf8(b.to_vec()).ok())
            .collect()
    }

    pub fn pending_count(&self) -> usize {
        let guard = self.inner.lock().unwrap_or_else(|p| p.into_inner());
        guard.incoming.len()
    }
}

fn with_cors(mut resp: Response) -> Response {
    let headers = resp.headers_mut();
    headers.insert(ACCESS_CONTROL_ALLOW_ORIGIN, HeaderValue::from_static("*"));
    headers.insert(
        ACCESS_CONTROL_ALLOW_METHODS,
        HeaderValue::from_static("GET, POST, OPTIONS"),
    );
    headers.insert(
        ACCESS_CONTROL_ALLOW_HEADERS,
        HeaderValue::from_static("Content-Type"),
    );
    resp
}

pub fn handle_sync_get_bundle(hub: &LanSyncHub, query: Query<PinQuery>) -> Response {
    let provided = query.pin.as_deref().unwrap_or("").trim();
    let guard = hub.inner.lock().unwrap_or_else(|p| p.into_inner());
    if !guard.active {
        return with_cors((StatusCode::NOT_FOUND, "LAN sync host is not active").into_response());
    }
    if provided.is_empty() || provided != guard.pin {
        return with_cors((StatusCode::FORBIDDEN, "Invalid sync PIN").into_response());
    }
    let body = guard.snapshot_json.clone();
    drop(guard);

    let mut resp = (StatusCode::OK, body).into_response();
    resp.headers_mut()
        .insert(CONTENT_TYPE, HeaderValue::from_static("application/json"));
    with_cors(resp)
}

pub fn handle_sync_post_push(hub: &LanSyncHub, query: Query<PinQuery>, body: Bytes) -> Response {
    let provided = query.pin.as_deref().unwrap_or("").trim();
    if body.len() > MAX_SYNC_PAYLOAD_BYTES {
        return with_cors(
            (StatusCode::PAYLOAD_TOO_LARGE, "Sync payload exceeds 8 MiB").into_response(),
        );
    }

    {
        let guard = hub.inner.lock().unwrap_or_else(|p| p.into_inner());
        if !guard.active {
            return with_cors(
                (StatusCode::NOT_FOUND, "LAN sync host is not active").into_response(),
            );
        }
        if provided.is_empty() || provided != guard.pin {
            return with_cors((StatusCode::FORBIDDEN, "Invalid sync PIN").into_response());
        }
    }

    if serde_json::from_slice::<serde_json::Value>(&body).is_err() {
        return with_cors((StatusCode::BAD_REQUEST, "Invalid JSON sync payload").into_response());
    }

    let mut guard = hub.inner.lock().unwrap_or_else(|p| p.into_inner());
    if !guard.active {
        return with_cors((StatusCode::NOT_FOUND, "LAN sync host is not active").into_response());
    }
    guard.incoming.push_back(body.clone());
    guard.snapshot_json = body;
    drop(guard);

    let mut resp = (StatusCode::OK, r#"{"ok":true}"#).into_response();
    resp.headers_mut()
        .insert(CONTENT_TYPE, HeaderValue::from_static("application/json"));
    with_cors(resp)
}
