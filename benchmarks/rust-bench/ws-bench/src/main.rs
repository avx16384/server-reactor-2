use clap::Parser;
use futures_util::{SinkExt, StreamExt};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Arc;
use std::time::{Duration, Instant};
use tokio_tungstenite::{connect_async, tungstenite::protocol::Message};

/// WS HTTP emulation benchmark client (Rust)
/// Eliminates event loop contention by running in a separate process.
#[derive(Parser, Debug)]
#[command(name = "ws-bench", about = "Rust WS benchmark client")]
struct Args {
    /// WebSocket server URL
    #[arg(short, long, default_value = "ws://127.0.0.1:3080")]
    url: String,

    /// Number of connections
    #[arg(short, long, default_value_t = 50)]
    connections: usize,

    /// Pipelining (outstanding requests per connection)
    #[arg(short, long, default_value_t = 10)]
    pipelining: usize,

    /// Test duration in seconds
    #[arg(short, long, default_value_t = 3)]
    duration: u64,

    /// Request path
    #[arg(short, long, default_value = "/api/ping")]
    path: String,

    /// Transport mode: bin+msgpack, bin+json, json+msgpack, json+json, reactor-bin
    #[arg(short, long, default_value = "bin+json")]
    mode: String,

    /// Body size in bytes (0 = no body, uses GET; >0 = POST with random body)
    #[arg(long, default_value_t = 0)]
    body_size: usize,
}

const FRAME_REQUEST: u8 = 0x52;
const METHOD_GET: u8 = 0x01;
const PAYLOAD_MSGPACK: u8 = 0x01;
const PAYLOAD_JSON: u8 = 0x02;
const PAYLOAD_REACTOR_BIN: u8 = 0x03;

const METHOD_POST: u8 = 0x02;

fn encode_request_bin(path: &str, req_id: &str, payload_code: u8, body: &[u8]) -> Vec<u8> {
    let path_bytes = path.as_bytes();
    let req_id_bytes = req_id.as_bytes();
    let method = if body.is_empty() { METHOD_GET } else { METHOD_POST };
    let mut buf = Vec::with_capacity(8 + path_bytes.len() + req_id_bytes.len() + body.len());
    buf.push(FRAME_REQUEST);
    buf.push(method);
    buf.push(payload_code);
    buf.extend_from_slice(&(path_bytes.len() as u16).to_be_bytes());
    buf.extend_from_slice(path_bytes);
    buf.extend_from_slice(&(req_id_bytes.len() as u16).to_be_bytes());
    buf.extend_from_slice(req_id_bytes);
    buf.extend_from_slice(&(body.len() as u32).to_be_bytes());
    buf.extend_from_slice(body);
    buf
}

/// Varint encode (LE continuation bit)
fn encode_varint(val: usize, buf: &mut Vec<u8>) {
    let mut v = val as u64;
    loop {
        let mut b = (v & 0x7F) as u8;
        v >>= 7;
        if v > 0 { b |= 0x80; }
        buf.push(b);
        if v == 0 { break; }
    }
}

/// ReactorBin frame: varint lengths, no fixed-width fields
fn encode_request_reactor_bin(path: &str, req_id: &str, body: &[u8]) -> Vec<u8> {
    let path_bytes = path.as_bytes();
    let req_id_bytes = req_id.as_bytes();
    let method = if body.is_empty() { METHOD_GET } else { METHOD_POST };
    let mut buf = Vec::with_capacity(6 + path_bytes.len() + req_id_bytes.len() + body.len());
    buf.push(FRAME_REQUEST);
    buf.push(method);
    buf.push(PAYLOAD_REACTOR_BIN);
    encode_varint(path_bytes.len(), &mut buf);
    buf.extend_from_slice(path_bytes);
    encode_varint(req_id_bytes.len(), &mut buf);
    buf.extend_from_slice(req_id_bytes);
    encode_varint(0usize, &mut buf); // queryN = 0
    encode_varint(body.len(), &mut buf);
    buf.extend_from_slice(body);
    buf
}

fn encode_request_json(path: &str, req_id: &str, use_msgpack: bool) -> String {
    if use_msgpack {
        let payload = vec![0x80u8];
        let p = base64_encode(&payload);
        format!(
            r#"{{"type":"request","requestId":"{}","method":"GET","path":"{}","payloadEncoding":"msgpack","p":"{}"}}"#,
            req_id, path, p
        )
    } else {
        format!(
            r#"{{"type":"request","requestId":"{}","method":"GET","path":"{}"}}"#,
            req_id, path
        )
    }
}

fn base64_encode(data: &[u8]) -> String {
    use std::fmt::Write;
    const CHARS: &[u8] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut s = String::with_capacity((data.len() + 2) / 3 * 4);
    for chunk in data.chunks(3) {
        let b0 = chunk[0] as usize;
        let b1 = if chunk.len() > 1 { chunk[1] as usize } else { 0 };
        let b2 = if chunk.len() > 2 { chunk[2] as usize } else { 0 };
        s.write_char(CHARS[b0 >> 2] as char).unwrap();
        s.write_char(CHARS[(b0 & 0x03) << 4 | b1 >> 4] as char).unwrap();
        if chunk.len() > 1 {
            s.write_char(CHARS[(b1 & 0x0F) << 2 | b2 >> 6] as char).unwrap();
        } else {
            s.write_char('=').unwrap();
        }
        if chunk.len() > 2 {
            s.write_char(CHARS[b2 & 0x3F] as char).unwrap();
        } else {
            s.write_char('=').unwrap();
        }
    }
    s
}

enum FrameMode {
    BinMsgpack,
    BinJson,
    JsonMsgpack,
    JsonJson,
    ReactorBin,
}

impl FrameMode {
    fn from_str(s: &str) -> Self {
        match s {
            "bin+msgpack" => FrameMode::BinMsgpack,
            "bin+json" => FrameMode::BinJson,
            "json+msgpack" => FrameMode::JsonMsgpack,
            "reactor-bin" => FrameMode::ReactorBin,
            _ => FrameMode::JsonJson,
        }
    }

    fn payload_code(&self) -> u8 {
        match self {
            FrameMode::BinMsgpack => PAYLOAD_MSGPACK,
            FrameMode::BinJson => PAYLOAD_JSON,
            FrameMode::ReactorBin => PAYLOAD_REACTOR_BIN,
            _ => 0,
        }
    }

    fn make_request(&self, path: &str, req_id: &str, body: &[u8]) -> Message {
        match self {
            FrameMode::BinMsgpack | FrameMode::BinJson => {
                let buf = encode_request_bin(path, req_id, self.payload_code(), body);
                Message::Binary(buf.into())
            }
            FrameMode::ReactorBin => {
                let buf = encode_request_reactor_bin(path, req_id, body);
                Message::Binary(buf.into())
            }
            FrameMode::JsonMsgpack => {
                Message::Text(encode_request_json(path, req_id, true).into())
            }
            FrameMode::JsonJson => {
                Message::Text(encode_request_json(path, req_id, false).into())
            }
        }
    }
}

fn msg_len(msg: &Message) -> u64 {
    match msg {
        Message::Text(s) => s.len() as u64,
        Message::Binary(b) => b.len() as u64,
        _ => 0,
    }
}

async fn run_connection(
    url: String,
    path: String,
    pipelining: usize,
    duration: Duration,
    mode: FrameMode,
    conn_id: usize,
    completed: Arc<AtomicU64>,
    bytes_sent: Arc<AtomicU64>,
    bytes_recv: Arc<AtomicU64>,
    errors: Arc<AtomicU64>,
    body: Vec<u8>,
) {
    let (mut ws, _) = match connect_async(&url).await {
        Ok(c) => c,
        Err(e) => {
            eprintln!("[conn {}] connect error: {}", conn_id, e);
            errors.fetch_add(1, Ordering::Relaxed);
            return;
        }
    };

    let start = Instant::now();
    let mut in_flight: usize = 0;
    let mut req_counter: u64 = 0;

    // Initial batch
    while in_flight < pipelining && start.elapsed() < duration {
        let req_id = format!("{}_{}", conn_id, req_counter);
        let msg = mode.make_request(&path, &req_id, &body);
        bytes_sent.fetch_add(msg_len(&msg), Ordering::Relaxed);
        if let Err(e) = ws.send(msg).await {
            eprintln!("[conn {}] send error: {}", conn_id, e);
            errors.fetch_add(1, Ordering::Relaxed);
            return;
        }
        req_counter += 1;
        in_flight += 1;
    }

    // Receive loop
    while start.elapsed() < duration {
        match tokio::time::timeout(Duration::from_millis(100), ws.next()).await {
            Ok(Some(Ok(msg))) => {
                completed.fetch_add(1, Ordering::Relaxed);
                bytes_recv.fetch_add(msg_len(&msg), Ordering::Relaxed);
                in_flight -= 1;

                while in_flight < pipelining && start.elapsed() < duration {
                    let req_id = format!("{}_{}", conn_id, req_counter);
                    let msg = mode.make_request(&path, &req_id, &body);
                    bytes_sent.fetch_add(msg_len(&msg), Ordering::Relaxed);
                    if let Err(e) = ws.send(msg).await {
                        errors.fetch_add(1, Ordering::Relaxed);
                        break;
                    }
                    req_counter += 1;
                    in_flight += 1;
                }
            }
            Ok(Some(Err(e))) => {
                eprintln!("[conn {}] ws error: {}", conn_id, e);
                errors.fetch_add(1, Ordering::Relaxed);
                break;
            }
            Ok(None) => break,
            Err(_) => {
                if start.elapsed() >= duration { break; }
                while in_flight < pipelining && start.elapsed() < duration {
                    let req_id = format!("{}_{}", conn_id, req_counter);
                    let msg = mode.make_request(&path, &req_id, &body);
                    bytes_sent.fetch_add(msg_len(&msg), Ordering::Relaxed);
                    if let Err(e) = ws.send(msg).await {
                        errors.fetch_add(1, Ordering::Relaxed);
                        break;
                    }
                    req_counter += 1;
                    in_flight += 1;
                }
            }
        }
    }

    // Drain remaining
    let drain_start = Instant::now();
    while in_flight > 0 && drain_start.elapsed() < Duration::from_secs(2) {
        match tokio::time::timeout(Duration::from_millis(100), ws.next()).await {
            Ok(Some(Ok(msg))) => {
                completed.fetch_add(1, Ordering::Relaxed);
                bytes_recv.fetch_add(msg_len(&msg), Ordering::Relaxed);
                in_flight -= 1;
            }
            _ => break,
        }
    }

    let _ = ws.close(None).await;
}

#[tokio::main]
async fn main() {
    let args = Args::parse();
    let mode = FrameMode::from_str(&args.mode);

    println!("═══ Rust WS Benchmark Client ═══");
    println!("  URL:         {}", args.url);
    println!("  Connections: {}", args.connections);
    println!("  Pipelining:  {}", args.pipelining);
    println!("  Duration:     {}s", args.duration);
    println!("  Path:         {}", args.path);
    println!("  Mode:         {}", args.mode);
    println!("  Body size:   {} bytes", args.body_size);
    println!();

    // Generate body payload
    let body: Vec<u8> = if args.body_size > 0 {
        let mut b = vec![0x41u8; args.body_size];
        let pattern = b"{\"data\":\"AAAAAAAAAAAAAAAA\"}";
        for chunk in b.chunks_mut(pattern.len()) {
            let len = chunk.len().min(pattern.len());
            chunk[..len].copy_from_slice(&pattern[..len]);
        }
        b
    } else {
        Vec::new()
    };

    let completed = Arc::new(AtomicU64::new(0));
    let bytes_sent = Arc::new(AtomicU64::new(0));
    let bytes_recv = Arc::new(AtomicU64::new(0));
    let errors = Arc::new(AtomicU64::new(0));
    let duration = Duration::from_secs(args.duration);

    let start = Instant::now();

    let mut handles = Vec::with_capacity(args.connections);
    for i in 0..args.connections {
        let url = args.url.clone();
        let path = args.path.clone();
        let mode_str = args.mode.clone();
        let completed = completed.clone();
        let bytes_sent = bytes_sent.clone();
        let bytes_recv = bytes_recv.clone();
        let errors = errors.clone();

        let body = body.clone();
        handles.push(tokio::spawn(async move {
            let mode = FrameMode::from_str(&mode_str);
            run_connection(url, path, args.pipelining, duration, mode, i,
                completed, bytes_sent, bytes_recv, errors, body).await;
        }));
    }

    let progress_completed = completed.clone();
    let progress_duration = args.duration;
    let progress_handle = tokio::spawn(async move {
        let mut last_count = 0u64;
        let mut last_time = Instant::now();
        for sec in 1..=progress_duration + 1 {
            tokio::time::sleep(Duration::from_secs(1)).await;
            let now = Instant::now();
            let elapsed = now.duration_since(last_time).as_secs_f64();
            let current = progress_completed.load(Ordering::Relaxed);
            let delta = current - last_count;
            let rps = delta as f64 / elapsed;
            println!("  [{:>2}s] {} req/s (total: {})", sec, rps as u64, current);
            last_count = current;
            last_time = now;
        }
    });

    for h in handles {
        let _ = h.await;
    }
    progress_handle.abort();

    let elapsed = start.elapsed();
    let total_completed = completed.load(Ordering::Relaxed);
    let total_recv = bytes_recv.load(Ordering::Relaxed);
    let total_errors = errors.load(Ordering::Relaxed);

    let elapsed_secs = elapsed.as_secs_f64();
    let rps = total_completed as f64 / elapsed_secs;
    let recv_bps = total_recv as f64 / elapsed_secs;

    println!();
    println!("── Results ──");
    println!("  Completed:  {} requests", total_completed);
    println!("  Errors:     {}", total_errors);
    println!("  Duration:   {:.2}s", elapsed_secs);
    println!("  req/s:      {:.0}", rps);
    println!("  recv B/s:   {:.0} ({:.1} MB/s)", recv_bps, recv_bps / 1_048_576.0);
    if total_completed > 0 {
        println!("  avg latency: {:.2} μs", elapsed_secs * 1_000_000.0 / total_completed as f64);
    }
}
