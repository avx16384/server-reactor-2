//! server-reactor-ws-bridge-native — napi-rs native addon
//!
//! Exposes Rust frame codec to Node.js:
//! - decodeRequestFrame(buf) → { requestId, method, path, query, body } | null
//! - encodeResponseFrame(requestId, status, body, mode) → Buffer
//! - encodeRequestFrame(requestId, method, path, query, body, mode) → Buffer
//!
//! Modes: 'reactor-bin' | 'bin+json' | 'bin+msgpack' | 'json+json' | 'json+msgpack'

use napi::bindgen_prelude::*;
use napi_derive::napi;
use std::collections::HashMap;

// ── Frame Constants ──────────────────────────────────────────────────

const FRAME_REQUEST: u8 = 0x52;
const FRAME_RESPONSE: u8 = 0x53;
const PAYLOAD_MSGPACK: u8 = 0x01;
const PAYLOAD_JSON: u8 = 0x02;
const PAYLOAD_REACTOR_BIN: u8 = 0x03;
const JSON_MARKER: u8 = 0x7B;

const METHOD_GET: u8 = 0x01;
const METHOD_POST: u8 = 0x02;
const METHOD_PUT: u8 = 0x03;
const METHOD_PATCH: u8 = 0x04;
const METHOD_DELETE: u8 = 0x05;
const METHOD_OTHER: u8 = 0xFF;

fn method_code(method: &str) -> u8 {
    match method {
        "GET" => METHOD_GET,
        "POST" => METHOD_POST,
        "PUT" => METHOD_PUT,
        "PATCH" => METHOD_PATCH,
        "DELETE" => METHOD_DELETE,
        _ => METHOD_OTHER,
    }
}

fn method_name(code: u8) -> String {
    match code {
        METHOD_GET => "GET".to_string(),
        METHOD_POST => "POST".to_string(),
        METHOD_PUT => "PUT".to_string(),
        METHOD_PATCH => "PATCH".to_string(),
        METHOD_DELETE => "DELETE".to_string(),
        _ => "GET".to_string(),
    }
}

// ── Varint ───────────────────────────────────────────────────────────

fn encode_varint(val: usize, buf: &mut Vec<u8>) {
    let mut v = val;
    loop {
        let b = (v & 0x7F) as u8;
        v >>= 7;
        if v > 0 {
            buf.push(b | 0x80);
        } else {
            buf.push(b);
            break;
        }
    }
}

fn decode_varint(data: &[u8], off: usize) -> Option<(usize, usize)> {
    let mut val: usize = 0;
    let mut shift: usize = 0;
    let mut i = off;
    loop {
        if i >= data.len() { return None; }
        let b = data[i];
        val |= ((b & 0x7F) as usize) << shift;
        shift += 7;
        i += 1;
        if b & 0x80 == 0 { break; }
        if shift >= 64 { return None; }
    }
    Some((val, i - off))
}

// ── JS Types ─────────────────────────────────────────────────────────

#[napi(object)]
pub struct DecodedRequest {
    pub request_id: String,
    pub method: String,
    pub path: String,
    pub query: HashMap<String, String>,
    pub body: Option<Buffer>,
    pub payload_code: u8,
}

#[napi(object)]
pub struct DecodedResponse {
    pub request_id: String,
    pub status: u16,
    pub body: Option<Buffer>,
    pub payload_code: u8,
}

// ── Decode ───────────────────────────────────────────────────────────

/// Decode a WS bridge request frame (binary or JSON).
/// Returns null if the frame is not a valid request frame.
#[napi]
pub fn decode_request_frame(data: Buffer) -> Option<DecodedRequest> {
    let bytes: &[u8] = &data;

    if bytes.is_empty() { return None; }

    // JSON frame
    if bytes[0] == JSON_MARKER {
        return decode_request_json(bytes);
    }

    // Binary frame
    if bytes[0] != FRAME_REQUEST { return None; }
    if bytes.len() < 3 { return None; }

    let payload_code = bytes[2];

    match payload_code {
        PAYLOAD_REACTOR_BIN => decode_request_reactor_bin(bytes),
        PAYLOAD_JSON | PAYLOAD_MSGPACK => decode_request_legacy(bytes, payload_code),
        _ => None,
    }
}

/// Decode a WS bridge response frame (binary or JSON).
#[napi]
pub fn decode_response_frame(data: Buffer) -> Option<DecodedResponse> {
    let bytes: &[u8] = &data;

    if bytes.is_empty() { return None; }

    if bytes[0] == JSON_MARKER {
        return decode_response_json(bytes);
    }

    if bytes[0] != FRAME_RESPONSE { return None; }
    if bytes.len() < 3 { return None; }

    let payload_code = bytes[1];

    match payload_code {
        PAYLOAD_REACTOR_BIN => decode_response_reactor_bin(bytes),
        PAYLOAD_JSON | PAYLOAD_MSGPACK => decode_response_legacy(bytes, payload_code),
        _ => None,
    }
}

// ── Encode ───────────────────────────────────────────────────────────

/// Encode a WS bridge request frame.
/// mode: 'reactor-bin' | 'bin+json' | 'bin+msgpack' | 'json+json' | 'json+msgpack'
#[napi]
pub fn encode_request_frame(
    request_id: String,
    method: String,
    path: String,
    query: Option<HashMap<String, String>>,
    body: Option<Buffer>,
    mode: Option<String>,
) -> Buffer {
    let mode_str = mode.unwrap_or_else(|| "reactor-bin".to_string());

    match mode_str.as_str() {
        "reactor-bin" => encode_request_reactor_bin(&request_id, &method, &path, &query, &body),
        "bin+json" | "bin+msgpack" => {
            let payload_code = if mode_str == "bin+json" { PAYLOAD_JSON } else { PAYLOAD_MSGPACK };
            encode_request_legacy(&request_id, &method, &path, &query, &body, payload_code)
        }
        _ => encode_request_reactor_bin(&request_id, &method, &path, &query, &body),
    }
}

/// Encode a WS bridge response frame.
#[napi]
pub fn encode_response_frame(
    request_id: String,
    status: u16,
    body: Option<Buffer>,
    mode: Option<String>,
) -> Buffer {
    let mode_str = mode.unwrap_or_else(|| "reactor-bin".to_string());

    match mode_str.as_str() {
        "reactor-bin" => encode_response_reactor_bin(&request_id, status, &body),
        "bin+json" | "bin+msgpack" => {
            let payload_code = if mode_str == "bin+json" { PAYLOAD_JSON } else { PAYLOAD_MSGPACK };
            encode_response_legacy(&request_id, status, &body, payload_code)
        }
        _ => encode_response_reactor_bin(&request_id, status, &body),
    }
}

// ── ReactorBin Codec ─────────────────────────────────────────────────

fn decode_request_reactor_bin(data: &[u8]) -> Option<DecodedRequest> {
    let mut off = 1;
    let method_code = data[off]; off += 1;
    let payload_code = data[off]; off += 1;

    // varint pathLen + path
    let (path_len, vc) = decode_varint(data, off)?;
    off += vc;
    let path = std::str::from_utf8(&data[off..off + path_len]).ok()?.to_string();
    off += path_len;

    // varint reqIdLen + reqId
    let (req_id_len, vc) = decode_varint(data, off)?;
    off += vc;
    let request_id = std::str::from_utf8(&data[off..off + req_id_len]).ok()?.to_string();
    off += req_id_len;

    // varint queryN + pairs
    let (query_n, vc) = decode_varint(data, off)?;
    off += vc;
    let mut query = HashMap::new();
    for _ in 0..query_n {
        let (k_len, vc) = decode_varint(data, off)?;
        off += vc;
        let k = std::str::from_utf8(&data[off..off + k_len]).ok()?.to_string();
        off += k_len;
        let (v_len, vc) = decode_varint(data, off)?;
        off += vc;
        let v = std::str::from_utf8(&data[off..off + v_len]).ok()?.to_string();
        off += v_len;
        query.insert(k, v);
    }

    // varint bodyLen + body
    let (body_len, vc) = decode_varint(data, off)?;
    off += vc;
    let body = if body_len > 0 && off + body_len <= data.len() {
        Some(Buffer::from(data[off..off + body_len].to_vec()))
    } else {
        None
    };

    Some(DecodedRequest {
        request_id,
        method: method_name(method_code),
        path,
        query,
        body,
        payload_code,
    })
}

fn encode_request_reactor_bin(
    request_id: &str,
    method: &str,
    path: &str,
    query: &Option<HashMap<String, String>>,
    body: &Option<Buffer>,
) -> Buffer {
    let path_bytes = path.as_bytes();
    let req_id_bytes = request_id.as_bytes();
    let body_bytes: &[u8] = match body {
        Some(b) => b,
        None => &[],
    };

    let mut buf = Vec::with_capacity(32 + path_bytes.len() + req_id_bytes.len() + body_bytes.len());

    buf.push(FRAME_REQUEST);
    buf.push(method_code(method));
    buf.push(PAYLOAD_REACTOR_BIN);

    encode_varint(path_bytes.len(), &mut buf);
    buf.extend_from_slice(path_bytes);

    encode_varint(req_id_bytes.len(), &mut buf);
    buf.extend_from_slice(req_id_bytes);

    // query pairs
    let query_n = query.as_ref().map(|q| q.len()).unwrap_or(0);
    encode_varint(query_n, &mut buf);
    if let Some(q) = query {
        for (k, v) in q {
            encode_varint(k.len(), &mut buf);
            buf.extend_from_slice(k.as_bytes());
            encode_varint(v.len(), &mut buf);
            buf.extend_from_slice(v.as_bytes());
        }
    }

    encode_varint(body_bytes.len(), &mut buf);
    buf.extend_from_slice(body_bytes);

    Buffer::from(buf)
}

fn decode_response_reactor_bin(data: &[u8]) -> Option<DecodedResponse> {
    if data.len() < 4 { return None; }
    let mut off = 1; // skip 0x53
    let payload_code = data[off]; off += 1;
    let status = u16::from_be_bytes([data[off], data[off + 1]]);
    off += 2;

    let (req_id_len, vc) = decode_varint(data, off)?;
    off += vc;
    let request_id = std::str::from_utf8(&data[off..off + req_id_len]).ok()?.to_string();
    off += req_id_len;

    let (body_len, vc) = decode_varint(data, off)?;
    off += vc;
    let body = if body_len > 0 && off + body_len <= data.len() {
        Some(Buffer::from(data[off..off + body_len].to_vec()))
    } else {
        None
    };

    Some(DecodedResponse {
        request_id,
        status,
        body,
        payload_code,
    })
}

fn encode_response_reactor_bin(request_id: &str, status: u16, body: &Option<Buffer>) -> Buffer {
    let req_id_bytes = request_id.as_bytes();
    let body_bytes: &[u8] = match body {
        Some(b) => b,
        None => &[],
    };

    let mut buf = Vec::with_capacity(16 + req_id_bytes.len() + body_bytes.len());
    buf.push(FRAME_RESPONSE);
    buf.push(PAYLOAD_REACTOR_BIN);
    buf.extend_from_slice(&status.to_be_bytes());
    encode_varint(req_id_bytes.len(), &mut buf);
    buf.extend_from_slice(req_id_bytes);
    encode_varint(body_bytes.len(), &mut buf);
    buf.extend_from_slice(body_bytes);

    Buffer::from(buf)
}

// ── Legacy Binary Codec ─────────────────────────────────────────────

fn decode_request_legacy(data: &[u8], payload_code: u8) -> Option<DecodedRequest> {
    let mut off = 1;
    let method_code = data[off]; off += 1;
    off += 1; // skip payload_code (already read)

    // pathLen:2B + path
    let path_len = u16::from_be_bytes([data[off], data[off + 1]]) as usize;
    off += 2;
    let path = std::str::from_utf8(&data[off..off + path_len]).ok()?.to_string();
    off += path_len;

    // reqIdLen:2B + reqId
    let req_id_len = u16::from_be_bytes([data[off], data[off + 1]]) as usize;
    off += 2;
    let request_id = std::str::from_utf8(&data[off..off + req_id_len]).ok()?.to_string();
    off += req_id_len;

    // payloadLen:4B + payload
    let payload_len = u32::from_be_bytes([data[off], data[off + 1], data[off + 2], data[off + 3]]) as usize;
    off += 4;

    let mut query = HashMap::new();
    let mut body = None;

    if payload_len > 0 && off + payload_len <= data.len() {
        let payload = &data[off..off + payload_len];
        if payload_code == PAYLOAD_JSON {
            if let Ok(obj) = serde_json::from_slice::<serde_json::Value>(payload) {
                if let Some(q) = obj.get("query").and_then(|v| v.as_object()) {
                    for (k, v) in q {
                        if let Some(s) = v.as_str() {
                            query.insert(k.clone(), s.to_string());
                        }
                    }
                }
                if let Some(b) = obj.get("body") {
                    body = Some(Buffer::from(serde_json::to_vec(b).unwrap_or_default()));
                }
            }
        } else {
            // msgpack: pass through as raw bytes
            body = Some(Buffer::from(payload.to_vec()));
        }
    }

    Some(DecodedRequest {
        request_id,
        method: method_name(method_code),
        path,
        query,
        body,
        payload_code,
    })
}

fn encode_request_legacy(
    request_id: &str,
    method: &str,
    path: &str,
    query: &Option<HashMap<String, String>>,
    body: &Option<Buffer>,
    payload_code: u8,
) -> Buffer {
    let path_bytes = path.as_bytes();
    let req_id_bytes = request_id.as_bytes();
    let body_bytes: &[u8] = match body {
        Some(b) => b,
        None => &[],
    };

    // Build payload JSON
    let mut payload_obj = serde_json::Map::new();
    if let Some(q) = query {
        let q_obj: serde_json::Value = q.iter()
            .map(|(k, v)| (k.clone(), serde_json::Value::String(v.clone())))
            .collect::<serde_json::Map<String, serde_json::Value>>()
            .into();
        payload_obj.insert("query".to_string(), q_obj);
    }
    if !body_bytes.is_empty() {
        if payload_code == PAYLOAD_JSON {
            if let Ok(b) = serde_json::from_slice::<serde_json::Value>(body_bytes) {
                payload_obj.insert("body".to_string(), b);
            }
        }
    }
    let payload_buf = serde_json::to_vec(&payload_obj).unwrap_or_default();

    let total_len = 1 + 1 + 1 + 2 + path_bytes.len() + 2 + req_id_bytes.len() + 4 + payload_buf.len();
    let mut buf = Vec::with_capacity(total_len);

    buf.push(FRAME_REQUEST);
    buf.push(method_code(method));
    buf.push(payload_code);
    buf.extend_from_slice(&(path_bytes.len() as u16).to_be_bytes());
    buf.extend_from_slice(path_bytes);
    buf.extend_from_slice(&(req_id_bytes.len() as u16).to_be_bytes());
    buf.extend_from_slice(req_id_bytes);
    buf.extend_from_slice(&(payload_buf.len() as u32).to_be_bytes());
    buf.extend_from_slice(&payload_buf);

    Buffer::from(buf)
}

fn decode_response_legacy(data: &[u8], payload_code: u8) -> Option<DecodedResponse> {
    if data.len() < 10 { return None; }
    let mut off = 1; // skip 0x53
    off += 1; // skip payload_code (already read)

    let status = u16::from_be_bytes([data[off], data[off + 1]]);
    off += 2;

    let req_id_len = u16::from_be_bytes([data[off], data[off + 1]]) as usize;
    off += 2;
    let request_id = std::str::from_utf8(&data[off..off + req_id_len]).ok()?.to_string();
    off += req_id_len;

    let payload_len = u32::from_be_bytes([data[off], data[off + 1], data[off + 2], data[off + 3]]) as usize;
    off += 4;

    let body = if payload_len > 0 && off + payload_len <= data.len() {
        Some(Buffer::from(data[off..off + payload_len].to_vec()))
    } else {
        None
    };

    Some(DecodedResponse {
        request_id,
        status,
        body,
        payload_code,
    })
}

fn encode_response_legacy(request_id: &str, status: u16, body: &Option<Buffer>, payload_code: u8) -> Buffer {
    let req_id_bytes = request_id.as_bytes();
    let body_bytes: &[u8] = match body {
        Some(b) => b,
        None => &[],
    };

    let total_len = 1 + 1 + 2 + 2 + req_id_bytes.len() + 4 + body_bytes.len();
    let mut buf = Vec::with_capacity(total_len);

    buf.push(FRAME_RESPONSE);
    buf.push(payload_code);
    buf.extend_from_slice(&status.to_be_bytes());
    buf.extend_from_slice(&(req_id_bytes.len() as u16).to_be_bytes());
    buf.extend_from_slice(req_id_bytes);
    buf.extend_from_slice(&(body_bytes.len() as u32).to_be_bytes());
    buf.extend_from_slice(body_bytes);

    Buffer::from(buf)
}

// ── JSON Frame Codec ─────────────────────────────────────────────────

fn decode_request_json(data: &[u8]) -> Option<DecodedRequest> {
    let obj: serde_json::Value = serde_json::from_slice(data).ok()?;
    if obj.get("type")?.as_str()? != "request" { return None; }

    let request_id = obj.get("requestId")?.as_str()?.to_string();
    let method = obj.get("method").and_then(|v| v.as_str()).unwrap_or("GET").to_string();
    let path = obj.get("path")?.as_str()?.to_string();

    let mut query = HashMap::new();
    if let Some(q) = obj.get("query").and_then(|v| v.as_object()) {
        for (k, v) in q {
            if let Some(s) = v.as_str() {
                query.insert(k.clone(), s.to_string());
            }
        }
    }

    let body = obj.get("body").map(|b| Buffer::from(serde_json::to_vec(b).unwrap_or_default()));

    Some(DecodedRequest {
        request_id,
        method,
        path,
        query,
        body,
        payload_code: 0,
    })
}

fn decode_response_json(data: &[u8]) -> Option<DecodedResponse> {
    let obj: serde_json::Value = serde_json::from_slice(data).ok()?;
    if obj.get("type")?.as_str()? != "response" { return None; }

    let request_id = obj.get("requestId")?.as_str()?.to_string();
    let status = obj.get("status")?.as_u64()? as u16;

    let body = obj.get("body").map(|b| Buffer::from(serde_json::to_vec(b).unwrap_or_default()));

    Some(DecodedResponse {
        request_id,
        status,
        body,
        payload_code: 0,
    })
}

// ── Schema-Aware Binary Codec ────────────────────────────────────────
//
// binEncode(jsonStr, schemaJson) → Buffer
// binDecode(buf, schemaJson) → JSON string
//
// These use the positional binary codec from rust-reactor-server-layer/schema.rs:
// no field names on wire, varint lengths, schema-driven layout.

/// Schema-aware binary encode: takes a JSON string and a schema JSON string, returns positional binary.
#[napi]
pub fn bin_encode(json_str: String, schema_str: String) -> Option<Buffer> {
    let json_value: serde_json::Value = serde_json::from_str(&json_str).ok()?;
    let schema: serde_json::Value = serde_json::from_str(&schema_str).ok()?;
    let schema_type = SchemaTypeNative::from_json(&schema)?;
    let reg = SchemaRegistryNative::new();
    let val = json_to_bin_value(&json_value, &schema_type, &reg)?;
    let mut buf = Vec::new();
    BinEncoderNative::encode(&val, &schema_type, &reg, &mut buf);
    Some(Buffer::from(buf))
}

/// Schema-aware binary decode: takes binary buffer and schema JSON string, returns JSON string.
#[napi]
pub fn bin_decode(data: Buffer, schema_str: String) -> Option<String> {
    let bytes: &[u8] = &data;
    let schema: serde_json::Value = serde_json::from_str(&schema_str).ok()?;
    let schema_type = SchemaTypeNative::from_json(&schema)?;
    let reg = SchemaRegistryNative::new();
    let (val, _) = BinDecoderNative::decode(bytes, 0, &schema_type, &reg)?;
    Some(bin_value_to_json_string(&val))
}

// ── Internal Schema Types (simplified for napi) ──────────────────────

#[derive(Debug, Clone, Copy, PartialEq)]
enum PrimTypeNative {
    Bool, U8, U16, U32, U64, I8, I16, I32, I64, F32, F64, Str, Bytes,
}

#[derive(Debug, Clone, PartialEq)]
enum SchemaTypeNative {
    Prim(PrimTypeNative),
    Struct { fields: Vec<SchemaFieldNative> },
    Map { key: Box<SchemaTypeNative>, val: Box<SchemaTypeNative> },
    Array { item: Box<SchemaTypeNative> },
    Enum { variants: Vec<SchemaVariantNative> },
}

#[derive(Debug, Clone, PartialEq)]
struct SchemaFieldNative {
    name: String,
    ty: SchemaTypeNative,
}

#[derive(Debug, Clone, PartialEq)]
struct SchemaVariantNative {
    name: String,
    data: Option<SchemaTypeNative>,
}

impl SchemaTypeNative {
    fn from_json(obj: &serde_json::Value) -> Option<Self> {
        if let Some(prim) = obj.get("prim").and_then(|v| v.as_str()) {
            let pt = match prim {
                "bool" => PrimTypeNative::Bool, "u8" => PrimTypeNative::U8, "u16" => PrimTypeNative::U16,
                "u32" => PrimTypeNative::U32, "u64" => PrimTypeNative::U64,
                "i8" => PrimTypeNative::I8, "i16" => PrimTypeNative::I16, "i32" => PrimTypeNative::I32, "i64" => PrimTypeNative::I64,
                "f32" => PrimTypeNative::F32, "f64" => PrimTypeNative::F64,
                "string" | "str" => PrimTypeNative::Str, "bytes" => PrimTypeNative::Bytes,
                _ => return None,
            };
            return Some(SchemaTypeNative::Prim(pt));
        }
        let ty = obj.get("type")?.as_str()?;
        match ty {
            "struct" => {
                let fields_val = obj.get("fields")?.as_array()?;
                let mut fields = Vec::with_capacity(fields_val.len());
                for f in fields_val {
                    fields.push(SchemaFieldNative {
                        name: f.get("name")?.as_str()?.to_string(),
                        ty: Self::from_json(f.get("type")?)?,
                    });
                }
                Some(SchemaTypeNative::Struct { fields })
            }
            "map" => Some(SchemaTypeNative::Map {
                key: Box::new(Self::from_json(obj.get("key")?)?),
                val: Box::new(Self::from_json(obj.get("val")?)?),
            }),
            "array" => Some(SchemaTypeNative::Array { item: Box::new(Self::from_json(obj.get("item")?)?) }),
            "enum" => {
                let variants_val = obj.get("variants")?.as_array()?;
                let mut variants = Vec::with_capacity(variants_val.len());
                for v in variants_val {
                    variants.push(SchemaVariantNative {
                        name: v.get("name")?.as_str()?.to_string(),
                        data: v.get("data").and_then(|d| if d.is_null() { None } else { Some(Self::from_json(d)?) }),
                    });
                }
                Some(SchemaTypeNative::Enum { variants })
            }
            _ => None,
        }
    }
}

struct SchemaRegistryNative;

impl SchemaRegistryNative {
    fn new() -> Self { Self }
}

// ── BinValue (internal) ──────────────────────────────────────────────

enum BinValueNative {
    Null,
    Bool(bool),
    U8(u8), U16(u16), U32(u32), U64(u64),
    I8(i8), I16(i16), I32(i32), I64(i64),
    F32(f32), F64(f64),
    Str(String),
    Bytes(Vec<u8>),
    Struct(Vec<BinValueNative>),
    Map(Vec<(BinValueNative, BinValueNative)>),
    Array(Vec<BinValueNative>),
    Enum { tag: u8, data: Option<Box<BinValueNative>> },
}

fn json_to_bin_value(json: &serde_json::Value, schema: &SchemaTypeNative, _reg: &SchemaRegistryNative) -> Option<BinValueNative> {
    match schema {
        SchemaTypeNative::Prim(p) => json_to_prim(json, p),
        SchemaTypeNative::Struct { fields } => {
            let obj = json.as_object()?;
            let mut vals = Vec::with_capacity(fields.len());
            for f in fields {
                let fv = obj.get(&f.name).cloned().unwrap_or(serde_json::Value::Null);
                vals.push(json_to_bin_value(&fv, &f.ty, _reg)?);
            }
            Some(BinValueNative::Struct(vals))
        }
        SchemaTypeNative::Map { key, val: vt } => {
            let obj = json.as_object()?;
            let mut pairs = Vec::with_capacity(obj.len());
            for (k, v) in obj {
                pairs.push((
                    json_to_bin_value(&serde_json::Value::String(k.clone()), key, _reg)?,
                    json_to_bin_value(v, vt, _reg)?,
                ));
            }
            Some(BinValueNative::Map(pairs))
        }
        SchemaTypeNative::Array { item } => {
            let arr = json.as_array()?;
            let mut items = Vec::with_capacity(arr.len());
            for v in arr {
                items.push(json_to_bin_value(v, item, _reg)?);
            }
            Some(BinValueNative::Array(items))
        }
        SchemaTypeNative::Enum { .. } => {
            // Expect { tag: number, data?: value }
            let tag = json.get("tag")?.as_u64()? as u8;
            let data = json.get("data").and_then(|d| {
                if d.is_null() { None } else { Some(Box::new(json_to_bin_value(d, schema, _reg)?)) }
            });
            Some(BinValueNative::Enum { tag, data })
        }
    }
}

fn json_to_prim(json: &serde_json::Value, prim: &PrimTypeNative) -> Option<BinValueNative> {
    Some(match prim {
        PrimTypeNative::Bool => BinValueNative::Bool(json.as_bool()?),
        PrimTypeNative::U8 => BinValueNative::U8(json.as_u64()? as u8),
        PrimTypeNative::U16 => BinValueNative::U16(json.as_u64()? as u16),
        PrimTypeNative::U32 => BinValueNative::U32(json.as_u64()? as u32),
        PrimTypeNative::U64 => BinValueNative::U64(json.as_u64()?),
        PrimTypeNative::I8 => BinValueNative::I8(json.as_i64()? as i8),
        PrimTypeNative::I16 => BinValueNative::I16(json.as_i64()? as i16),
        PrimTypeNative::I32 => BinValueNative::I32(json.as_i64()? as i32),
        PrimTypeNative::I64 => BinValueNative::I64(json.as_i64()?),
        PrimTypeNative::F32 => BinValueNative::F32(json.as_f64()? as f32),
        PrimTypeNative::F64 => BinValueNative::F64(json.as_f64()?),
        PrimTypeNative::Str => BinValueNative::Str(json.as_str()?.to_string()),
        PrimTypeNative::Bytes => {
            let arr = json.as_array()?;
            BinValueNative::Bytes(arr.iter().map(|v| v.as_u64().unwrap_or(0) as u8).collect())
        }
    })
}

// ── Encoder ──────────────────────────────────────────────────────────

struct BinEncoderNative;

impl BinEncoderNative {
    fn encode(val: &BinValueNative, schema: &SchemaTypeNative, reg: &SchemaRegistryNative, buf: &mut Vec<u8>) {
        match schema {
            SchemaTypeNative::Prim(p) => Self::encode_prim(val, *p, buf),
            SchemaTypeNative::Struct { fields } => {
                if let BinValueNative::Struct(fvals) = val {
                    for (f, fv) in fields.iter().zip(fvals.iter()) {
                        Self::encode(fv, &f.ty, reg, buf);
                    }
                }
            }
            SchemaTypeNative::Map { key, val: vt } => {
                if let BinValueNative::Map(pairs) = val {
                    encode_varint(pairs.len(), buf);
                    for (k, v) in pairs {
                        Self::encode(k, key, reg, buf);
                        Self::encode(v, vt, reg, buf);
                    }
                } else { encode_varint(0usize, buf); }
            }
            SchemaTypeNative::Array { item } => {
                if let BinValueNative::Array(items) = val {
                    encode_varint(items.len(), buf);
                    for iv in items { Self::encode(iv, item, reg, buf); }
                } else { encode_varint(0usize, buf); }
            }
            SchemaTypeNative::Enum { variants } => {
                if let BinValueNative::Enum { tag, data } = val {
                    buf.push(*tag);
                    if let Some(d) = data {
                        if let Some(var) = variants.get(*tag as usize) {
                            if let Some(vty) = &var.data { Self::encode(d, vty, reg, buf); }
                        }
                    }
                }
            }
        }
    }

    fn encode_prim(val: &BinValueNative, prim: PrimTypeNative, buf: &mut Vec<u8>) {
        match prim {
            PrimTypeNative::Bool => buf.push(if matches!(val, BinValueNative::Bool(true)) { 1 } else { 0 }),
            PrimTypeNative::U8 => if let BinValueNative::U8(v) = val { buf.push(*v); } else { buf.push(0); },
            PrimTypeNative::U16 => if let BinValueNative::U16(v) = val { buf.extend_from_slice(&v.to_be_bytes()); } else { buf.extend_from_slice(&0u16.to_be_bytes()); },
            PrimTypeNative::U32 => if let BinValueNative::U32(v) = val { buf.extend_from_slice(&v.to_be_bytes()); } else { buf.extend_from_slice(&0u32.to_be_bytes()); },
            PrimTypeNative::U64 => if let BinValueNative::U64(v) = val { buf.extend_from_slice(&v.to_be_bytes()); } else { buf.extend_from_slice(&0u64.to_be_bytes()); },
            PrimTypeNative::I8 => if let BinValueNative::I8(v) = val { buf.push(*v as u8); } else { buf.push(0); },
            PrimTypeNative::I16 => if let BinValueNative::I16(v) = val { buf.extend_from_slice(&v.to_be_bytes()); } else { buf.extend_from_slice(&0i16.to_be_bytes()); },
            PrimTypeNative::I32 => if let BinValueNative::I32(v) = val { buf.extend_from_slice(&v.to_be_bytes()); } else { buf.extend_from_slice(&0i32.to_be_bytes()); },
            PrimTypeNative::I64 => if let BinValueNative::I64(v) = val { buf.extend_from_slice(&v.to_be_bytes()); } else { buf.extend_from_slice(&0i64.to_be_bytes()); },
            PrimTypeNative::F32 => if let BinValueNative::F32(v) = val { buf.extend_from_slice(&v.to_be_bytes()); } else { buf.extend_from_slice(&0.0f32.to_be_bytes()); },
            PrimTypeNative::F64 => if let BinValueNative::F64(v) = val { buf.extend_from_slice(&v.to_be_bytes()); } else { buf.extend_from_slice(&0.0f64.to_be_bytes()); },
            PrimTypeNative::Str => {
                let s = if let BinValueNative::Str(s) = val { s.as_str() } else { "" };
                let b = s.as_bytes();
                encode_varint(b.len(), buf);
                buf.extend_from_slice(b);
            }
            PrimTypeNative::Bytes => {
                let b = if let BinValueNative::Bytes(b) = val { b.as_slice() } else { &[] };
                encode_varint(b.len(), buf);
                buf.extend_from_slice(b);
            }
        }
    }
}

// ── Decoder ──────────────────────────────────────────────────────────

struct BinDecoderNative;

impl BinDecoderNative {
    fn decode(buf: &[u8], off: usize, schema: &SchemaTypeNative, reg: &SchemaRegistryNative) -> Option<(BinValueNative, usize)> {
        match schema {
            SchemaTypeNative::Prim(p) => Self::decode_prim(buf, off, *p),
            SchemaTypeNative::Struct { fields } => {
                let mut vals = Vec::with_capacity(fields.len());
                let mut pos = off;
                for f in fields {
                    let (v, c) = Self::decode(buf, pos, &f.ty, reg)?;
                    vals.push(v);
                    pos += c;
                }
                Some((BinValueNative::Struct(vals), pos - off))
            }
            SchemaTypeNative::Map { key, val: vt } => {
                let (count, vc) = decode_varint(buf, off)?;
                let mut pos = off + vc;
                let mut pairs = Vec::with_capacity(count);
                for _ in 0..count {
                    let (k, kc) = Self::decode(buf, pos, key, reg)?;
                    pos += kc;
                    let (v, vc2) = Self::decode(buf, pos, vt, reg)?;
                    pos += vc2;
                    pairs.push((k, v));
                }
                Some((BinValueNative::Map(pairs), pos - off))
            }
            SchemaTypeNative::Array { item } => {
                let (count, vc) = decode_varint(buf, off)?;
                let mut pos = off + vc;
                let mut items = Vec::with_capacity(count);
                for _ in 0..count {
                    let (v, c) = Self::decode(buf, pos, item, reg)?;
                    items.push(v);
                    pos += c;
                }
                Some((BinValueNative::Array(items), pos - off))
            }
            SchemaTypeNative::Enum { variants } => {
                if off >= buf.len() { return None; }
                let tag = buf[off];
                let mut consumed = 1usize;
                let data = if let Some(var) = variants.get(tag as usize) {
                    if let Some(vty) = &var.data {
                        let (v, c) = Self::decode(buf, off + consumed, vty, reg)?;
                        consumed += c;
                        Some(Box::new(v))
                    } else { None }
                } else { None };
                Some((BinValueNative::Enum { tag, data }, consumed))
            }
        }
    }

    fn decode_prim(buf: &[u8], off: usize, prim: PrimTypeNative) -> Option<(BinValueNative, usize)> {
        match prim {
            PrimTypeNative::Bool => { if off >= buf.len() { return None; } Some((BinValueNative::Bool(buf[off] != 0), 1)) }
            PrimTypeNative::U8 => { if off >= buf.len() { return None; } Some((BinValueNative::U8(buf[off]), 1)) }
            PrimTypeNative::U16 => {
                if off + 2 > buf.len() { return None; }
                Some((BinValueNative::U16(u16::from_be_bytes([buf[off], buf[off+1]])), 2))
            }
            PrimTypeNative::U32 => {
                if off + 4 > buf.len() { return None; }
                let mut b = [0u8; 4]; b.copy_from_slice(&buf[off..off+4]);
                Some((BinValueNative::U32(u32::from_be_bytes(b)), 4))
            }
            PrimTypeNative::U64 => {
                if off + 8 > buf.len() { return None; }
                let mut b = [0u8; 8]; b.copy_from_slice(&buf[off..off+8]);
                Some((BinValueNative::U64(u64::from_be_bytes(b)), 8))
            }
            PrimTypeNative::I8 => { if off >= buf.len() { return None; } Some((BinValueNative::I8(buf[off] as i8), 1)) }
            PrimTypeNative::I16 => {
                if off + 2 > buf.len() { return None; }
                Some((BinValueNative::I16(i16::from_be_bytes([buf[off], buf[off+1]])), 2))
            }
            PrimTypeNative::I32 => {
                if off + 4 > buf.len() { return None; }
                let mut b = [0u8; 4]; b.copy_from_slice(&buf[off..off+4]);
                Some((BinValueNative::I32(i32::from_be_bytes(b)), 4))
            }
            PrimTypeNative::I64 => {
                if off + 8 > buf.len() { return None; }
                let mut b = [0u8; 8]; b.copy_from_slice(&buf[off..off+8]);
                Some((BinValueNative::I64(i64::from_be_bytes(b)), 8))
            }
            PrimTypeNative::F32 => {
                if off + 4 > buf.len() { return None; }
                let mut b = [0u8; 4]; b.copy_from_slice(&buf[off..off+4]);
                Some((BinValueNative::F32(f32::from_be_bytes(b)), 4))
            }
            PrimTypeNative::F64 => {
                if off + 8 > buf.len() { return None; }
                let mut b = [0u8; 8]; b.copy_from_slice(&buf[off..off+8]);
                Some((BinValueNative::F64(f64::from_be_bytes(b)), 8))
            }
            PrimTypeNative::Str => {
                let (len, vc) = decode_varint(buf, off)?;
                let start = off + vc;
                if start + len > buf.len() { return None; }
                Some((BinValueNative::Str(String::from_utf8_lossy(&buf[start..start+len]).to_string()), vc + len))
            }
            PrimTypeNative::Bytes => {
                let (len, vc) = decode_varint(buf, off)?;
                let start = off + vc;
                if start + len > buf.len() { return None; }
                Some((BinValueNative::Bytes(buf[start..start+len].to_vec()), vc + len))
            }
        }
    }
}

// ── BinValue → JSON ──────────────────────────────────────────────────

fn bin_value_to_json_string(val: &BinValueNative) -> String {
    let json = bin_value_to_json(val);
    serde_json::to_string(&json).unwrap_or_else(|_| "null".to_string())
}

fn bin_value_to_json(val: &BinValueNative) -> serde_json::Value {
    match val {
        BinValueNative::Null => serde_json::Value::Null,
        BinValueNative::Bool(b) => serde_json::Value::Bool(*b),
        BinValueNative::U8(v) => serde_json::Value::Number((*v).into()),
        BinValueNative::U16(v) => serde_json::Value::Number((*v).into()),
        BinValueNative::U32(v) => serde_json::Value::Number((*v).into()),
        BinValueNative::U64(v) => serde_json::Value::Number((*v).into()),
        BinValueNative::I8(v) => serde_json::Value::Number(serde_json::Number::from(*v as i64)),
        BinValueNative::I16(v) => serde_json::Value::Number(serde_json::Number::from(*v as i64)),
        BinValueNative::I32(v) => serde_json::Value::Number(serde_json::Number::from(*v)),
        BinValueNative::I64(v) => serde_json::Value::Number(serde_json::Number::from(*v)),
        BinValueNative::F32(v) => serde_json::json!(*v as f64),
        BinValueNative::F64(v) => serde_json::json!(*v),
        BinValueNative::Str(s) => serde_json::Value::String(s.clone()),
        BinValueNative::Bytes(b) => serde_json::json!(b.iter().map(|v| *v as u64).collect::<Vec<u64>>()),
        BinValueNative::Struct(fields) => {
            // Without field names from schema, we output as array
            serde_json::Value::Array(fields.iter().map(bin_value_to_json).collect())
        }
        BinValueNative::Map(pairs) => {
            let mut obj = serde_json::Map::new();
            for (k, v) in pairs {
                if let BinValueNative::Str(s) = k {
                    obj.insert(s.clone(), bin_value_to_json(v));
                }
            }
            serde_json::Value::Object(obj)
        }
        BinValueNative::Array(items) => {
            serde_json::Value::Array(items.iter().map(bin_value_to_json).collect())
        }
        BinValueNative::Enum { tag, data } => {
            let mut obj = serde_json::Map::new();
            obj.insert("tag".to_string(), serde_json::Value::Number((*tag).into()));
            if let Some(d) = data {
                obj.insert("data".to_string(), bin_value_to_json(d));
            }
            serde_json::Value::Object(obj)
        }
    }
}
