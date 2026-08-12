use napi::bindgen_prelude::*;
use hyper::{body::Incoming, Request, Response, body::Bytes};
use hyper_util::rt::TokioIo;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Arc;

static COMPLETED: std::sync::OnceLock<AtomicU64> = std::sync::OnceLock::new();

async fn handle_ping(_req: Request<Incoming>) -> hyper::Result<Response<Bytes>> {
    let completed = COMPLETED.get_or_init(|| AtomicU64::new(0));
    completed.fetch_add(1, Ordering::Relaxed);

    let body = Bytes::from(r#"{"pong":true}"#);
    Response::builder()
        .header("Content-Type", "application/json")
        .body(body)
        .unwrap()
}

async fn run_server(port: u16) {
    let addr = std::net::SocketAddr::from(([0, 0, 0, 0], port));
    let listener = tokio::net::TcpListener::bind(addr).await.unwrap();
    println!("Rust HTTP server listening on :{}", port);

    loop {
        let (stream, _) = listener.accept().await.unwrap();
        let io = TokioIo::new(stream);

        tokio::spawn(async move {
            let service = hyper::service::service_fn(handle_ping);
            let _ = hyper::server::conn::http1::Builder::new()
                .serve_connection(io, service)
                .await;
        });
    }
}

#[napi]
pub struct RustHttpServer {
    port: u16,
}

#[napi]
impl RustHttpServer {
    #[napi(constructor)]
    pub fn new(port: u32) -> Self {
        Self { port: port as u16 }
    }

    #[napi]
    pub async fn start(&self) -> Result<()> {
        let port = self.port;
        tokio::spawn(async move {
            run_server(port).await;
        });
        // Give the server time to start
        tokio::time::sleep(std::time::Duration::from_millis(100)).await;
        Ok(())
    }

    #[napi]
    pub fn get_completed(&self) -> u64 {
        COMPLETED.get_or_init(|| AtomicU64::new(0)).load(Ordering::Relaxed)
    }

    #[napi]
    pub fn reset(&self) {
        COMPLETED.get_or_init(|| AtomicU64::new(0)).store(0, Ordering::Relaxed);
    }
}
