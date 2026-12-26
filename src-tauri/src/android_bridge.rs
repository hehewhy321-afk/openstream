use std::io::{Read, Write};
use std::net::{SocketAddr, TcpStream};
use std::time::Duration;

fn bridge_addr() -> Result<SocketAddr, String> {
    let port_str = std::env::var("CS_ANDROID_BRIDGE_PORT")
        .map_err(|_| "Android bridge port not configured".to_string())?;
    let port: u16 = port_str
        .trim()
        .parse()
        .map_err(|e| format!("Invalid CS_ANDROID_BRIDGE_PORT: {e}"))?;
    Ok(SocketAddr::from(([127, 0, 0, 1], port)))
}

fn send_request(
    method: &str,
    path: &str,
    body: Option<&str>,
    timeout: Duration,
) -> Result<(u16, String), String> {
    let addr = bridge_addr()?;
    let mut stream = TcpStream::connect_timeout(&addr, Duration::from_secs(3))
        .map_err(|e| format!("Android bridge connect failed: {e}"))?;
    let _ = stream.set_read_timeout(Some(timeout));
    let _ = stream.set_write_timeout(Some(timeout));
    let _ = stream.set_nodelay(true);

    let payload = body.unwrap_or("");
    let req = if body.is_some() {
        format!(
            "{method} {path} HTTP/1.1\r\nHost: 127.0.0.1\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{payload}",
            payload.len()
        )
    } else {
        format!(
            "{method} {path} HTTP/1.1\r\nHost: 127.0.0.1\r\nConnection: close\r\n\r\n"
        )
    };

    stream
        .write_all(req.as_bytes())
        .map_err(|e| format!("Android bridge write failed: {e}"))?;
    let _ = stream.flush();

    let mut raw = Vec::new();
    stream
        .read_to_end(&mut raw)
        .map_err(|e| format!("Android bridge read failed: {e}"))?;

    let text = String::from_utf8_lossy(&raw).into_owned();
    let (head, resp_body) = text
        .split_once("\r\n\r\n")
        .ok_or_else(|| "Malformed HTTP response from Android bridge".to_string())?;
    let status_line = head.lines().next().unwrap_or("");
    let status: u16 = status_line
        .split_whitespace()
        .nth(1)
        .and_then(|s| s.parse().ok())
        .ok_or_else(|| format!("Malformed HTTP status line: {status_line}"))?;

    Ok((status, resp_body.to_string()))
}

pub fn get(path: &str) -> Result<(u16, String), String> {
    send_request("GET", path, None, Duration::from_secs(5))
}

pub fn get_with_timeout(path: &str, timeout: Duration) -> Result<(u16, String), String> {
    send_request("GET", path, None, timeout)
}

pub fn post_json(path: &str, body: &str) -> Result<(u16, String), String> {
    send_request("POST", path, Some(body), Duration::from_secs(10))
}

pub fn post_json_with_timeout(
    path: &str,
    body: &str,
    timeout: Duration,
) -> Result<(u16, String), String> {
    send_request("POST", path, Some(body), timeout)
}

pub fn post_empty(path: &str) -> Result<(u16, String), String> {
    send_request("POST", path, None, Duration::from_secs(5))
}
