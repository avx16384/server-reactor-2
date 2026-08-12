use clap::Parser;
use quinn::crypto::rustls::QuicClientConfig;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Arc;
use std::time::{Duration, Instant};

/// QUIC benchmark client (Rust)
/// Tests QUIC stream-level performance with the same binary frame protocol.
#[derive(Parser, Debug)]
#[command(name = "quic-bench", about = "Rust QUIC benchmark client")]
struct Args {
    /// Server address
    #[arg(short, long, default_value = "127.0.0.1")]
    host: String,

    /// Server port
    #[arg(short, long, default_value_t = 4080)]
    port: u16,

    /// Number of connections
    #[arg(short, long, default_value_t = 50)]
    connections: usize,

    /// Streams per connection (like pipelining)
    #[arg(short, long, default_value_t = 10)]
    streams: usize,

    /// Test duration in seconds
    #[arg(short, long, default_value_t = 3)]
    duration: u64,

    /// Request path
    #[arg(short, long, default_value = "/api/ping")]
    path: String,
}

// ── Binary frame encoding (same protocol as WS bridge) ──

const FRAME_REQUEST: u8 = 0x52;
const METHOD_GET: u8 = 0x01;
const PAYLOAD_JSON: u8 = 0x02;

fn encode_request_bin(path: &str, req_id: &str) -> Vec<u8> {
    let path_bytes = path.as_bytes();
    let req_id_bytes = req_id.as_bytes();
    let mut buf = Vec::with_capacity(8 + path_bytes.len() + req_id_bytes.len());
    buf.push(FRAME_REQUEST);
    buf.push(METHOD_GET);
    buf.push(PAYLOAD_JSON);
    // Path comes BEFORE requestId (matches server-reactor-channel-ws protocol)
    buf.extend_from_slice(&(path_bytes.len() as u16).to_be_bytes());
    buf.extend_from_slice(path_bytes);
    buf.extend_from_slice(&(req_id_bytes.len() as u16).to_be_bytes());
    buf.extend_from_slice(req_id_bytes);
    // No payload for GET ping
    buf.extend_from_slice(&0u32.to_be_bytes()); // payloadLen = 0
    buf
}

fn skip_server_cert() -> rustls::client::danger::ServerCertVerifier {
    struct SkipVerifier;

    impl rustls::client::danger::ServerCertVerifier for SkipVerifier {
        fn verify_server_cert(
            &self,
            _end_entity: &rustls::pki_types::CertificateDer<'_>,
            _intermediates: &[rustls::pki_types::CertificateDer<'_>],
            _server_name: &rustls::pki_types::ServerName,
            _ocsp_response: &[u8],
            _now: rustls::pki_types::UnixTime,
        ) -> Result<rustls::client::danger::ServerCertVerified, rustls::Error> {
            Ok(rustls::client::danger::ServerCertVerified::assertion())
        }

        fn verify_tls12_signature(
            &self,
            _message: &[u8],
            _cert: &rustls::pki_types::CertificateDer<'_>,
            _sig: &[u8],
        ) -> Result<rustls::client::danger::HandshakeSignatureValid, rustls::Error> {
            Ok(rustls::client::danger::HandshakeSignatureValid::assertion())
        }

        fn verify_tls13_signature(
            &self,
            _message: &[u8],
            _cert: &rustls::pki_types::CertificateDer<'_>,
            _sig: &[u8],
        ) -> Result<rustls::client::danger::HandshakeSignatureValid, rustls::Error> {
            Ok(rustls::client::danger::HandshakeSignatureValid::assertion())
        }

        fn supported_verify_schemes(&self) -> Vec<rustls::SignatureScheme> {
            vec![
                rustls::SignatureScheme::ECDSA_NISTP256_SHA256,
                rustls::SignatureScheme::ECDSA_NISTP384_SHA384,
                rustls::SignatureScheme::ED25519,
                rustls::SignatureScheme::RSA_PSS_SHA256,
                rustls::SignatureScheme::RSA_PSS_SHA384,
                rustls::SignatureScheme::RSA_PSS_SHA512,
            ]
        }
    }

    SkipVerifier
}

async fn run_connection(
    endpoint: &quinn::Endpoint,
    host: &str,
    port: u16,
    path: &str,
    streams_per_conn: usize,
    duration: Duration,
    completed: Arc<AtomicU64>,
    bytes: Arc<AtomicU64>,
    errors: Arc<AtomicU64>,
    conn_id: usize,
) {
    let addr = format!("{}:{}", host, port);
    let server_name = host.to_string();

    let conn = match endpoint.connect(addr.parse().unwrap(), &server_name).await {
        Ok(c) => c,
        Err(e) => {
            eprintln!("[conn {}] connect error: {}", conn_id, e);
            errors.fetch_add(1, Ordering::Relaxed);
            return;
        }
    };

    let start = Instant::now();
    let mut handles = Vec::with_capacity(streams_per_conn);

    for stream_id in 0..streams_per_conn {
        let conn = conn.clone();
        let path = path.to_string();
        let completed = completed.clone();
        let bytes = bytes.clone();
        let errors = errors.clone();
        let duration = duration;

        handles.push(tokio::spawn(async move {
            let mut req_counter: u64 = 0;
            let mut in_flight: usize = 0;

            while start.elapsed() < duration {
                // Open a bidirectional stream for each request
                let (mut send, mut recv) = match conn.open_bi().await {
                    Ok(s) => s,
                    Err(e) => {
                        eprintln!("[conn {} stream {}] open_bi error: {}", conn_id, stream_id, e);
                        errors.fetch_add(1, Ordering::Relaxed);
                        break;
                    }
                };

                // Send request
                let req_id = format!("{}_{}_{}", conn_id, stream_id, req_counter);
                let frame = encode_request_bin(&path, &req_id);
                let frame_len = frame.len() as u64;
                bytes.fetch_add(frame_len, Ordering::Relaxed);

                // Length-prefix the frame for QUIC stream
                let mut msg = Vec::with_capacity(4 + frame.len());
                msg.extend_from_slice(&(frame.len() as u32).to_be_bytes());
                msg.extend_from_slice(&frame);

                if let Err(e) = send.write_all(&msg).await {
                    errors.fetch_add(1, Ordering::Relaxed);
                    break;
                }
                send.finish().ok();
                in_flight += 1;

                // Read response
                let mut resp_buf = [0u8; 4];
                match tokio::time::timeout(Duration::from_secs(5), recv.read_exact(&mut resp_buf)).await {
                    Ok(Ok(_)) => {
                        let resp_len = u32::from_be_bytes(resp_buf) as usize;
                        let mut resp_data = vec![0u8; resp_len];
                        if recv.read_exact(&mut resp_data).await.is_ok() {
                            completed.fetch_add(1, Ordering::Relaxed);
                            bytes.fetch_add(resp_len as u64, Ordering::Relaxed);
                        }
                    }
                    _ => {
                        errors.fetch_add(1, Ordering::Relaxed);
                    }
                }
                in_flight -= 1;
                req_counter += 1;
            }
        }));
    }

    for h in handles {
        let _ = h.await;
    }

    let _ = conn.close(0u32.into(), b"done");
}

#[tokio::main]
async fn main() {
    let args = Args::parse();

    println!("═══ Rust QUIC Benchmark Client ═══");
    println!("  Host:        {}:{}", args.host, args.port);
    println!("  Connections: {}", args.connections);
    println!("  Streams:     {}", args.streams);
    println!("  Duration:     {}s", args.duration);
    println!("  Path:         {}", args.path);
    println!();

    // Create QUIC endpoint with custom cert verifier
    let crypto = rustls::ClientConfig::builder()
        .dangerous()
        .with_custom_certificate_verifier(Arc::new(skip_server_cert()))
        .with_no_client_auth();

    let client_config = quinn::ClientConfig::new(Arc::new(QuicClientConfig::try_from(crypto).unwrap()));
    let mut endpoint = quinn::Endpoint::client("[::]:0".parse().unwrap()).unwrap();
    endpoint.set_default_client_config(client_config);

    let completed = Arc::new(AtomicU64::new(0));
    let bytes = Arc::new(AtomicU64::new(0));
    let errors = Arc::new(AtomicU64::new(0));
    let duration = Duration::from_secs(args.duration);

    let start = Instant::now();

    let mut handles = Vec::with_capacity(args.connections);
    for i in 0..args.connections {
        let endpoint = endpoint.clone();
        let host = args.host.clone();
        let path = args.path.clone();
        let completed = completed.clone();
        let bytes = bytes.clone();
        let errors = errors.clone();

        handles.push(tokio::spawn(async move {
            run_connection(
                &endpoint, &host, args.port, &path, args.streams,
                duration, completed, bytes, errors, i,
            ).await;
        }));
    }

    // Progress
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
    let total_bytes = bytes.load(Ordering::Relaxed);
    let total_errors = errors.load(Ordering::Relaxed);

    let elapsed_secs = elapsed.as_secs_f64();
    let rps = total_completed as f64 / elapsed_secs;
    let bps = total_bytes as f64 / elapsed_secs;

    println!();
    println!("── Results ──");
    println!("  Completed:  {} requests", total_completed);
    println!("  Errors:     {}", total_errors);
    println!("  Duration:   {:.2}s", elapsed_secs);
    println!("  req/s:      {:.0}", rps);
    println!("  bytes/s:    {:.0} ({:.1} MB/s)", bps, bps / 1_048_576.0);
}
