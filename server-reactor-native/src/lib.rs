//! server-reactor-native — Rust-powered Reactor acceleration library
//!
//! Architecture: Rust owns the pipeline, returns napi JS values
//!
//! Key insight: WTB serialization only happens ONCE per route (cold start).
//! After that, Rust uses compiled template cache — no tree walk needed.
//! FFI cost (~1µs) is amortized across the entire request processing.
//!
//! Pipeline:
//!   Cold:  JS writer tree → WTB serialize → Rust compile template → cache → return templateId
//!   Warm:  JS calls renderTemplate(templateId, slotValues) → Rust fills slots → return HTML
//!
//! Exposes:
//! - compileTemplate(wtb) → templateId       — one-time, produces compiled template
//! - renderTemplate(id, slots) → html         — fast path, just string interpolation
//! - matchRoute(method, path) → {params, templateId} | null
//! - registerRoute(pattern, templateId)       — register route→template mapping
//! - reconcileTrees(new, old) → dirtyMask    — tree diffing
//! - SharedState                              — thread-safe DashMap
//! - WorkerPool                               — multi-thread task pool
//! - escapeHtml / batchEscapeHtml             — utility

use napi::bindgen_prelude::*;
use napi_derive::napi;
use std::sync::Arc;
use parking_lot::RwLock;
use dashmap::DashMap;

// ── WTB Format (same as before) ─────────────────────────────────────

const WTB_MAGIC: u32 = 0x57544231;
const KIND_TEXT: u8 = 0x01; const KIND_STATIC: u8 = 0x02; const KIND_HTMLELE: u8 = 0x03;
const KIND_SEQ: u8 = 0x04; const KIND_STREAM: u8 = 0x05; const KIND_EDGE: u8 = 0x06;
const KIND_SESSION: u8 = 0x07; const KIND_PROVIDER: u8 = 0x08; const KIND_ISLAND: u8 = 0x09;
const KIND_DYNAMIC: u8 = 0x0A; const KIND_NULL: u8 = 0x0B;
const ATTR_STRING: u8 = 0; const ATTR_BOOL_TRUE: u8 = 1; const ATTR_BOOL_FALSE: u8 = 2;
const ATTR_NUMBER: u8 = 3; const ATTR_OBJECT: u8 = 4; const ATTR_STYLE: u8 = 5;

fn decode_varint(data: &[u8], off: usize) -> Option<(usize, usize)> {
    let mut val: usize = 0; let mut shift: usize = 0; let mut i = off;
    loop {
        if i >= data.len() { return None; }
        let b = data[i]; val |= ((b & 0x7F) as usize) << shift; shift += 7; i += 1;
        if b & 0x80 == 0 { break; } if shift >= 64 { return None; }
    }
    Some((val, i - off))
}

// ── Parsed Writer Tree ───────────────────────────────────────────────

#[derive(Debug, Clone)]
enum WNode {
    Text { content: String },
    Static { html: String },
    HtmlEle { tag: String, attrs: Vec<(String, AttrValue)>, children: Vec<usize> },
    Seq { children: Vec<usize> },
    Stream { cacheable: bool, _is_async: bool, content: String },
    Edge { key: String, child: Option<usize> },
    Session { session_id: String, child: usize },
    Provider { child: usize },
    Island { path: String, shadow: bool, partial: bool, children: Vec<usize> },
    Dynamic { source_id: String },
    Null,
}

#[derive(Debug, Clone)]
enum AttrValue {
    String(String), BoolTrue, BoolFalse, Number(f64), ObjectJson(String), StyleJson(String),
}

struct ParsedTree { nodes: Vec<WNode> }

fn parse_wtb(data: &[u8]) -> Option<ParsedTree> {
    if data.len() < 6 { return None; }
    let magic = u32::from_be_bytes([data[0], data[1], data[2], data[3]]);
    if magic != WTB_MAGIC { return None; }
    let (node_count, vc) = decode_varint(data, 4)?;
    let mut off = 4 + vc;
    let mut nodes = Vec::with_capacity(node_count);
    for _ in 0..node_count {
        if off >= data.len() { return None; }
        let kind = data[off]; off += 1;
        let node = match kind {
            KIND_TEXT => { let (len, vc) = decode_varint(data, off)?; off += vc; let s = std::str::from_utf8(&data[off..off+len]).ok()?.to_string(); off += len; WNode::Text { content: s } }
            KIND_STATIC => { let (len, vc) = decode_varint(data, off)?; off += vc; let s = std::str::from_utf8(&data[off..off+len]).ok()?.to_string(); off += len; WNode::Static { html: s } }
            KIND_HTMLELE => {
                let (len, vc) = decode_varint(data, off)?; off += vc;
                let tag = std::str::from_utf8(&data[off..off+len]).ok()?.to_string(); off += len;
                let attrs = parse_attrs_block(data, &mut off)?;
                let (cc, vc) = decode_varint(data, off)?; off += vc;
                let mut children = Vec::with_capacity(cc);
                for _ in 0..cc { let (idx, vc) = decode_varint(data, off)?; off += vc; children.push(idx); }
                WNode::HtmlEle { tag, attrs, children }
            }
            KIND_SEQ => {
                let (cc, vc) = decode_varint(data, off)?; off += vc;
                let mut children = Vec::with_capacity(cc);
                for _ in 0..cc { let (idx, vc) = decode_varint(data, off)?; off += vc; children.push(idx); }
                WNode::Seq { children }
            }
            KIND_STREAM => {
                let flags = data[off]; off += 1;
                let cacheable = (flags & 0x01) != 0; let is_async = (flags & 0x02) != 0;
                let (len, vc) = decode_varint(data, off)?; off += vc;
                let content = if len > 0 { std::str::from_utf8(&data[off..off+len]).unwrap_or("").to_string() } else { String::new() }; off += len;
                WNode::Stream { cacheable, _is_async: is_async, content }
            }
            KIND_EDGE => {
                let (len, vc) = decode_varint(data, off)?; off += vc;
                let key = std::str::from_utf8(&data[off..off+len]).ok()?.to_string(); off += len;
                let has_child = data[off] != 0; off += 1;
                let child = if has_child { let (idx, vc) = decode_varint(data, off)?; off += vc; Some(idx) } else { None };
                WNode::Edge { key, child }
            }
            KIND_SESSION => {
                let (len, vc) = decode_varint(data, off)?; off += vc;
                let session_id = std::str::from_utf8(&data[off..off+len]).ok()?.to_string(); off += len;
                let (idx, vc) = decode_varint(data, off)?; off += vc;
                WNode::Session { session_id, child: idx }
            }
            KIND_PROVIDER => { let (idx, vc) = decode_varint(data, off)?; off += vc; WNode::Provider { child: idx } }
            KIND_ISLAND => {
                let (len, vc) = decode_varint(data, off)?; off += vc;
                let path = std::str::from_utf8(&data[off..off+len]).ok()?.to_string(); off += len;
                let flags = data[off]; off += 1;
                let shadow = (flags & 0x01) != 0; let partial = (flags & 0x02) != 0;
                let (cc, vc) = decode_varint(data, off)?; off += vc;
                let mut children = Vec::with_capacity(cc);
                for _ in 0..cc { let (idx, vc) = decode_varint(data, off)?; off += vc; children.push(idx); }
                WNode::Island { path, shadow, partial, children }
            }
            KIND_DYNAMIC => {
                let (len, vc) = decode_varint(data, off)?; off += vc;
                let source_id = std::str::from_utf8(&data[off..off+len]).ok()?.to_string(); off += len;
                WNode::Dynamic { source_id }
            }
            KIND_NULL => WNode::Null,
            _ => return None,
        };
        nodes.push(node);
    }
    Some(ParsedTree { nodes })
}

fn parse_attrs_block(data: &[u8], off: &mut usize) -> Option<Vec<(String, AttrValue)>> {
    let (count, vc) = decode_varint(data, *off)?; *off += vc;
    let mut attrs = Vec::with_capacity(count);
    for _ in 0..count {
        let (klen, vc) = decode_varint(data, *off)?; *off += vc;
        let key = std::str::from_utf8(&data[*off..*off+klen]).ok()?.to_string(); *off += klen;
        let vtype = data[*off]; *off += 1;
        let val = match vtype {
            ATTR_STRING => { let (vlen, vc) = decode_varint(data, *off)?; *off += vc; let s = std::str::from_utf8(&data[*off..*off+vlen]).ok()?.to_string(); *off += vlen; AttrValue::String(s) }
            ATTR_BOOL_TRUE => AttrValue::BoolTrue,
            ATTR_BOOL_FALSE => AttrValue::BoolFalse,
            ATTR_NUMBER => { if *off + 8 > data.len() { return None; } let mut b = [0u8; 8]; b.copy_from_slice(&data[*off..*off+8]); *off += 8; AttrValue::Number(f64::from_be_bytes(b)) }
            ATTR_OBJECT | ATTR_STYLE => { let (vlen, vc) = decode_varint(data, *off)?; *off += vc; let s = std::str::from_utf8(&data[*off..*off+vlen]).ok()?.to_string(); *off += vlen; if vtype == ATTR_OBJECT { AttrValue::ObjectJson(s) } else { AttrValue::StyleJson(s) } }
            _ => return None,
        };
        attrs.push((key, val));
    }
    Some(attrs)
}

// ── HTML Rendering ───────────────────────────────────────────────────

const SELF_CLOSING: &[&str] = &["area","base","br","col","embed","hr","img","input","link","meta","param","source","track","wbr"];
fn is_self_closing(tag: &str) -> bool { SELF_CLOSING.contains(&tag) }
fn escape_html(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    for c in s.chars() { match c { '&' => out.push_str("&amp;"), '<' => out.push_str("&lt;"), '>' => out.push_str("&gt;"), '"' => out.push_str("&quot;"), '\'' => out.push_str("&#39;"), _ => out.push(c) } }
    out
}
fn camel_to_kebab(s: &str) -> String {
    let mut out = String::with_capacity(s.len() + 4); let mut prev_lower = false;
    for c in s.chars() { if c.is_uppercase() && prev_lower { out.push('-'); } out.push(c.to_ascii_lowercase()); prev_lower = c.is_lowercase(); }
    out
}
fn render_attrs_rust(attrs: &[(String, AttrValue)]) -> String {
    let mut out = String::new();
    for (key, val) in attrs {
        match key.as_str() { "children" | "key" | "dangerouslySetInnerHTML" => continue, _ if key.starts_with("on") => { if matches!(val, AttrValue::ObjectJson(_) | AttrValue::BoolTrue | AttrValue::BoolFalse) { continue; } } _ => {} }
        let attr_name = match key.as_str() { "className" => "class", "charSet" => "charset", "htmlFor" => "for", _ => key };
        match val {
            AttrValue::BoolTrue => { out.push(' '); out.push_str(attr_name); }
            AttrValue::BoolFalse => continue,
            AttrValue::String(s) => { out.push(' '); out.push_str(attr_name); out.push_str("=\""); out.push_str(&escape_html(s)); out.push('"'); }
            AttrValue::Number(n) => { out.push(' '); out.push_str(attr_name); out.push_str("=\""); let ns = if *n == n.floor() && n.is_finite() { format!("{}", *n as i64) } else { format!("{}", n) }; out.push_str(&escape_html(&ns)); out.push('"'); }
            AttrValue::ObjectJson(json) => { out.push(' '); out.push_str(attr_name); out.push_str("=\""); out.push_str(&escape_html(json)); out.push('"'); }
            AttrValue::StyleJson(json) => { let style_str = render_style_json(json); out.push_str(" style=\""); out.push_str(&escape_html(&style_str)); out.push('"'); }
        }
    }
    out
}
fn render_style_json(json: &str) -> String {
    let obj: serde_json::Value = serde_json::from_str(json).unwrap_or(serde_json::Value::Null);
    if let Some(map) = obj.as_object() { map.iter().map(|(k, v)| format!("{}: {}", camel_to_kebab(k), v.as_str().unwrap_or(""))).collect::<Vec<_>>().join("; ") } else { json.to_string() }
}
fn render_node(tree: &ParsedTree, idx: usize, buf: &mut String) {
    if idx >= tree.nodes.len() { return; }
    match &tree.nodes[idx] {
        WNode::Text { content } => { buf.push_str(&escape_html(content)); }
        WNode::Static { html } => { buf.push_str(html); }
        WNode::HtmlEle { tag, attrs, children, .. } => {
            let attr_str = render_attrs_rust(attrs);
            let has_dhtml = attrs.iter().any(|(k, _)| k == "dangerouslySetInnerHTML");
            let dhtml_content = if has_dhtml { attrs.iter().find_map(|(k, v)| { if k == "dangerouslySetInnerHTML" { if let AttrValue::ObjectJson(json) = v { let obj: serde_json::Value = serde_json::from_str(json).ok()?; Some(obj.get("__html")?.as_str()?.to_string()) } else if let AttrValue::String(s) = v { Some(s.clone()) } else { None } } else { None } }) } else { None };
            if let Some(dhtml) = dhtml_content { buf.push('<'); buf.push_str(tag); buf.push_str(&attr_str); buf.push('>'); buf.push_str(&dhtml); buf.push_str("</"); buf.push_str(tag); buf.push('>'); }
            else if is_self_closing(tag) { buf.push('<'); buf.push_str(tag); buf.push_str(&attr_str); buf.push_str(" />"); }
            else { buf.push('<'); buf.push_str(tag); buf.push_str(&attr_str); buf.push('>'); for &ci in children { render_node(tree, ci, buf); } buf.push_str("</"); buf.push_str(tag); buf.push('>'); }
        }
        WNode::Seq { children } => { for &ci in children { render_node(tree, ci, buf); } }
        WNode::Stream { content, .. } => { buf.push_str(&escape_html(content)); }
        WNode::Edge { child, .. } => { if let Some(ci) = child { render_node(tree, *ci, buf); } }
        WNode::Session { child, .. } => { render_node(tree, *child, buf); }
        WNode::Provider { child } => { render_node(tree, *child, buf); }
        WNode::Island { path, shadow, partial, children } => {
            let attr_name = if *partial { "data-partial" } else { "data-island" };
            buf.push_str("<div "); buf.push_str(attr_name); buf.push_str("=\""); buf.push_str(&escape_html(path)); buf.push_str("\">");
            if *shadow { buf.push_str("<template shadowrootmode=\"open\">"); }
            for &ci in children { render_node(tree, ci, buf); }
            if *shadow { buf.push_str("</template>"); }
            buf.push_str("</div>");
        }
        WNode::Dynamic { .. } => {}
        WNode::Null => {}
    }
}

// ── Compiled Template ────────────────────────────────────────────────
//
// A compiled template is a string with slot placeholders.
// Slots are numbered: {0}, {1}, {2}, ...
// Rendering is just string interpolation — O(n) where n = template length.
//
// Example:
//   Template: "<div class=\"container\"><span>{0}</span> {1}</div>"
//   Slots: ["hello", "world"]
//   Result: "<div class=\"container\"><span>hello</span> world</div>"

#[derive(Debug, Clone)]
struct CompiledTemplate {
    /// The template string with {0}, {1}, ... placeholders
    template: String,
    /// Number of dynamic slots
    slot_count: usize,
    /// Default slot values (from initial WTB) — used when no overrides provided
    default_slots: Vec<String>,
    /// Fingerprint of the static parts (for cache key)
    fingerprint: u64,
}

fn compile_tree_to_template(tree: &ParsedTree) -> CompiledTemplate {
    let mut template = String::with_capacity(tree.nodes.len() * 64);
    let mut default_slots = Vec::new();
    let mut slot_count = 0;
    compile_node_to_template(tree, 0, &mut template, &mut slot_count, &mut default_slots);

    let fingerprint = fxhash_64(&template);

    CompiledTemplate { template, slot_count, default_slots, fingerprint }
}

fn compile_node_to_template(tree: &ParsedTree, idx: usize, buf: &mut String, slot_count: &mut usize, default_slots: &mut Vec<String>) {
    if idx >= tree.nodes.len() { return; }
    match &tree.nodes[idx] {
        WNode::Text { content } => {
            // Text nodes are dynamic — they become slots
            buf.push('{');
            buf.push_str(&slot_count.to_string());
            buf.push('}');
            default_slots.push(escape_html(content));
            *slot_count += 1;
        }
        WNode::Static { html } => { buf.push_str(html); }
        WNode::HtmlEle { tag, attrs, children, .. } => {
            let attr_str = compile_attrs_to_template(attrs, slot_count, default_slots);
            let has_dhtml = attrs.iter().any(|(k, _)| k == "dangerouslySetInnerHTML");
            if has_dhtml {
                buf.push('<'); buf.push_str(tag); buf.push_str(&attr_str); buf.push('>');
                buf.push('{'); buf.push_str(&slot_count.to_string()); buf.push('}');
                // Extract dangerouslySetInnerHTML value as default
                let dhtml_val = attrs.iter().find_map(|(k, v)| {
                    if k == "dangerouslySetInnerHTML" {
                        if let AttrValue::ObjectJson(json) = v {
                            let obj: serde_json::Value = serde_json::from_str(json).ok()?;
                            Some(obj.get("__html")?.as_str()?.to_string())
                        } else if let AttrValue::String(s) = v { Some(s.clone()) } else { None }
                    } else { None }
                }).unwrap_or_default();
                default_slots.push(dhtml_val);
                *slot_count += 1;
                buf.push_str("</"); buf.push_str(tag); buf.push('>');
            } else if is_self_closing(tag) {
                buf.push('<'); buf.push_str(tag); buf.push_str(&attr_str); buf.push_str(" />");
            } else {
                buf.push('<'); buf.push_str(tag); buf.push_str(&attr_str); buf.push('>');
                for &ci in children { compile_node_to_template(tree, ci, buf, slot_count, default_slots); }
                buf.push_str("</"); buf.push_str(tag); buf.push('>');
            }
        }
        WNode::Seq { children } => { for &ci in children { compile_node_to_template(tree, ci, buf, slot_count, default_slots); } }
        WNode::Stream { content, .. } => {
            buf.push('{'); buf.push_str(&slot_count.to_string()); buf.push('}');
            default_slots.push(escape_html(content));
            *slot_count += 1;
        }
        WNode::Edge { child, .. } => { if let Some(ci) = child { compile_node_to_template(tree, *ci, buf, slot_count, default_slots); } }
        WNode::Session { child, .. } => { compile_node_to_template(tree, *child, buf, slot_count, default_slots); }
        WNode::Provider { child } => { compile_node_to_template(tree, *child, buf, slot_count, default_slots); }
        WNode::Island { path, shadow, partial, children } => {
            let attr_name = if *partial { "data-partial" } else { "data-island" };
            buf.push_str("<div "); buf.push_str(attr_name); buf.push_str("=\""); buf.push_str(&escape_html(path)); buf.push_str("\">");
            if *shadow { buf.push_str("<template shadowrootmode=\"open\">"); }
            for &ci in children { compile_node_to_template(tree, ci, buf, slot_count, default_slots); }
            if *shadow { buf.push_str("</template>"); }
            buf.push_str("</div>");
        }
        WNode::Dynamic { .. } => {
            buf.push('{'); buf.push_str(&slot_count.to_string()); buf.push('}');
            default_slots.push(String::new());
            *slot_count += 1;
        }
        WNode::Null => {}
    }
}

fn compile_attrs_to_template(attrs: &[(String, AttrValue)], slot_count: &mut usize, default_slots: &mut Vec<String>) -> String {
    let mut out = String::new();
    for (key, val) in attrs {
        match key.as_str() { "children" | "key" | "dangerouslySetInnerHTML" => continue, _ if key.starts_with("on") => { if matches!(val, AttrValue::ObjectJson(_) | AttrValue::BoolTrue | AttrValue::BoolFalse) { continue; } } _ => {} }
        let attr_name = match key.as_str() { "className" => "class", "charSet" => "charset", "htmlFor" => "for", _ => key };
        match val {
            AttrValue::BoolTrue => { out.push(' '); out.push_str(attr_name); }
            AttrValue::BoolFalse => continue,
            AttrValue::String(s) => {
                // String attrs are BAKED INTO TEMPLATE (static) — they don't change between renders
                // Only text content and dynamic nodes become slots
                out.push(' '); out.push_str(attr_name); out.push_str("=\"");
                out.push_str(&escape_html(s));
                out.push('"');
            }
            AttrValue::Number(n) => {
                out.push(' '); out.push_str(attr_name); out.push_str("=\"");
                let ns = if *n == n.floor() && n.is_finite() { format!("{}", *n as i64) } else { format!("{}", n) };
                out.push_str(&escape_html(&ns)); out.push('"');
            }
            AttrValue::ObjectJson(json) => { out.push(' '); out.push_str(attr_name); out.push_str("=\""); out.push_str(&escape_html(json)); out.push('"'); }
            AttrValue::StyleJson(json) => {
                // Style is baked into template too (static)
                let style_str = render_style_json(json);
                out.push_str(" style=\"");
                out.push_str(&escape_html(&style_str));
                out.push('"');
            }
        }
    }
    out
}

/// Fast string interpolation: replace {0}, {1}, ... with slot values.
fn render_template_fast(template: &str, slots: &[String]) -> String {
    let mut result = String::with_capacity(template.len() + slots.iter().map(|s| s.len()).sum::<usize>());
    let mut i = 0;
    let bytes = template.as_bytes();
    while i < bytes.len() {
        if bytes[i] == b'{' && i + 1 < bytes.len() && bytes[i + 1].is_ascii_digit() {
            // Find the closing }
            let mut j = i + 1;
            while j < bytes.len() && bytes[j] != b'}' { j += 1; }
            if j < bytes.len() {
                let slot_idx: usize = template[i+1..j].parse().unwrap_or(0);
                if slot_idx < slots.len() {
                    result.push_str(&slots[slot_idx]);
                }
                i = j + 1;
                continue;
            }
        }
        result.push(bytes[i] as char);
        i += 1;
    }
    result
}

fn fxhash_64(s: &str) -> u64 {
    use std::hash::{Hash, Hasher};
    let mut hasher = rustc_hash::FxHasher::default();
    s.hash(&mut hasher);
    hasher.finish()
}

// ── Reconciliation ──────────────────────────────────────────────────

#[napi(object)]
pub struct ReconcileResult {
    pub dirty_mask: Buffer,
    pub node_count: u32,
    pub dirty_count: u32,
    pub cache_transfers: u32,
}

fn node_kind(node: &WNode) -> u8 {
    match node { WNode::Text { .. } => KIND_TEXT, WNode::Static { .. } => KIND_STATIC, WNode::HtmlEle { .. } => KIND_HTMLELE, WNode::Seq { .. } => KIND_SEQ, WNode::Stream { .. } => KIND_STREAM, WNode::Edge { .. } => KIND_EDGE, WNode::Session { .. } => KIND_SESSION, WNode::Provider { .. } => KIND_PROVIDER, WNode::Island { .. } => KIND_ISLAND, WNode::Dynamic { .. } => KIND_DYNAMIC, WNode::Null => KIND_NULL }
}

fn attrs_equal(a: &[(String, AttrValue)], b: &[(String, AttrValue)]) -> bool {
    if a.len() != b.len() { return false; }
    for i in 0..a.len() {
        if a[i].0 != b[i].0 { return false; }
        match (&a[i].1, &b[i].1) {
            (AttrValue::String(sa), AttrValue::String(sb)) => if sa != sb { return false; },
            (AttrValue::BoolTrue, AttrValue::BoolTrue) | (AttrValue::BoolFalse, AttrValue::BoolFalse) => {},
            (AttrValue::Number(na), AttrValue::Number(nb)) => if na != nb { return false; },
            (AttrValue::ObjectJson(ja), AttrValue::ObjectJson(jb)) => if ja != jb { return false; },
            (AttrValue::StyleJson(ja), AttrValue::StyleJson(jb)) => if ja != jb { return false; },
            _ => return false,
        }
    }
    true
}

fn reconcile_node(nt: &ParsedTree, ot: &ParsedTree, ni: usize, oi: usize, dirty: &mut Vec<bool>, xfers: &mut u32) -> bool {
    let n = &nt.nodes[ni]; let o = &ot.nodes[oi];
    if node_kind(n) != node_kind(o) { dirty[ni] = true; return true; }
    let d = match (n, o) {
        (WNode::Text { content: nc }, WNode::Text { content: oc }) => nc != oc,
        (WNode::Static { html: nh }, WNode::Static { html: oh }) => nh != oh,
        (WNode::HtmlEle { tag: nt_, attrs: na, children: nc }, WNode::HtmlEle { tag: ot_, attrs: oa, children: oc }) => {
            if nt_ != ot_ || nc.len() != oc.len() || !attrs_equal(na, oa) { true }
            else { let mut any = false; for i in 0..nc.len() { if reconcile_node(nt, ot, nc[i], oc[i], dirty, xfers) { any = true; } } if !any { *xfers += 1; } any }
        }
        (WNode::Seq { children: nc }, WNode::Seq { children: oc }) => {
            if nc.len() != oc.len() { true }
            else { let mut any = false; for i in 0..nc.len() { if reconcile_node(nt, ot, nc[i], oc[i], dirty, xfers) { any = true; } } if !any { *xfers += 1; } any }
        }
        (WNode::Stream { cacheable: nca, content: nco, .. }, WNode::Stream { cacheable: oca, content: oco, .. }) => {
            if *nca && *oca && nco == oco { *xfers += 1; false } else { true }
        }
        _ => true,
    };
    dirty[ni] = d; d
}

// ── Route Registry (Radix Tree) ─────────────────────────────────────
//
// O(k) matching where k = number of path segments.
// Supports: static segments, :param segments, *wildcard segments.
// Priority: static > param > wildcard.
// Thread-safe via RwLock (write on register, read on match).

#[derive(Default)]
struct RouteNode {
    /// Static children: exact segment match
    children: std::collections::HashMap<String, RouteNode>,
    /// Param child: matches any single segment (:id, :name, etc.)
    param_child: Option<(String, Box<RouteNode>)>,
    /// Wildcard child: matches remaining path (*rest, *path, etc.)
    wildcard_child: Option<(String, Box<RouteNode>)>,
    /// Template ID registered at this node (leaf)
    template_id: Option<u64>,
}

impl RouteNode {
    fn insert(&mut self, segments: &[&str], template_id: u64) {
        if segments.is_empty() {
            self.template_id = Some(template_id);
            return;
        }
        let seg = segments[0];
        let rest = &segments[1..];
        if seg.starts_with(':') {
            let param_name = seg[1..].to_string();
            if self.param_child.is_none() {
                self.param_child = Some((param_name, Box::new(RouteNode::default())));
            }
            self.param_child.as_mut().unwrap().1.insert(rest, template_id);
        } else if seg.starts_with('*') {
            let wild_name = seg[1..].to_string();
            if self.wildcard_child.is_none() {
                self.wildcard_child = Some((wild_name, Box::new(RouteNode::default())));
            }
            self.wildcard_child.as_mut().unwrap().1.template_id = Some(template_id);
        } else {
            self.children.entry(seg.to_string())
                .or_insert_with(RouteNode::default)
                .insert(rest, template_id);
        }
    }

    fn match_path<'a>(
        &self,
        segments: &[&str],
        idx: usize,
        params: &mut Vec<(String, String)>,
    ) -> Option<u64> {
        if idx == segments.len() {
            return self.template_id;
        }
        let seg = segments[idx];

        // 1. Static match (highest priority)
        if let Some(child) = self.children.get(seg) {
            if let Some(tid) = child.match_path(segments, idx + 1, params) {
                return Some(tid);
            }
        }

        // 2. Param match
        if let Some((param_name, child)) = &self.param_child {
            params.push((param_name.clone(), seg.to_string()));
            if let Some(tid) = child.match_path(segments, idx + 1, params) {
                return Some(tid);
            }
            params.pop();
        }

        // 3. Wildcard match (lowest priority)
        if let Some((wild_name, child)) = &self.wildcard_child {
            let rest = segments[idx..].join("/");
            params.push((wild_name.clone(), rest));
            return child.template_id;
        }

        None
    }
}

fn split_path(path: &str) -> Vec<&str> {
    path.split('/').filter(|s| !s.is_empty()).collect()
}

// ── ReactorRuntime — The Core Object ─────────────────────────────────
//
// Owns: template cache, route registry, shadow trees, worker pool.
// JS calls methods on this object for all Reactor operations.

#[napi]
pub struct ReactorRuntime {
    templates: Arc<DashMap<u64, CompiledTemplate>>,
    routes: RwLock<RouteNode>,
    shadow_trees: Arc<DashMap<String, ParsedTree>>,
    next_template_id: RwLock<u64>,
}

#[napi]
impl ReactorRuntime {
    #[napi(constructor)]
    pub fn new() -> Self {
        ReactorRuntime {
            templates: Arc::new(DashMap::new()),
            routes: RwLock::new(RouteNode::default()),
            shadow_trees: Arc::new(DashMap::new()),
            next_template_id: RwLock::new(1),
        }
    }

    /// Compile a writer tree (WTB) into a template. Returns template ID.
    /// This is the COLD path — happens once per route.
    #[napi]
    pub fn compile_template(&self, data: Buffer) -> Option<i64> {
        let tree = parse_wtb(&data)?;
        let compiled = compile_tree_to_template(&tree);
        let id = { let mut next = self.next_template_id.write(); let id = *next; *next += 1; id };
        self.templates.insert(id, compiled);
        Some(id as i64)
    }

    /// Render a compiled template with slot values. FAST PATH.
    /// No tree walk — just string interpolation.
    /// If slots is empty, uses default values from initial WTB.
    #[napi]
    pub fn render_template(&self, template_id: i64, slots: Vec<String>) -> Option<String> {
        let id = template_id as u64;
        let template = self.templates.get(&id)?;
        if slots.is_empty() {
            Some(render_template_fast(&template.template, &template.default_slots))
        } else {
            Some(render_template_fast(&template.template, &slots))
        }
    }

    /// Get default slot values for a template (from initial WTB).
    #[napi]
    pub fn get_default_slots(&self, template_id: i64) -> Option<Vec<String>> {
        let id = template_id as u64;
        let template = self.templates.get(&id)?;
        Some(template.default_slots.clone())
    }

    /// Render a compiled template, also return the slot count.
    #[napi]
    pub fn get_template_info(&self, template_id: i64) -> Option<TemplateInfo> {
        let id = template_id as u64;
        let template = self.templates.get(&id)?;
        Some(TemplateInfo {
            slot_count: template.slot_count as u32,
            fingerprint: template.fingerprint as i64,
        })
    }

    /// Register a route → template mapping.
    /// Supports path params: `/api/users/:id`, `/api/:type/:id`
    /// Supports wildcard: `/files/*path`
    #[napi]
    pub fn register_route(&self, pattern: String, template_id: i64) {
        let segments = split_path(&pattern);
        let mut root = self.routes.write();
        root.insert(&segments, template_id as u64);
    }

    /// Match a route and return template ID + params.
    /// Uses radix tree: O(k) where k = number of path segments.
    /// Priority: static > :param > *wildcard.
    #[napi]
    pub fn match_route(&self, _method: String, path: String) -> Option<RouteMatch> {
        let segments = split_path(&path);
        let root = self.routes.read();
        let mut params: Vec<(String, String)> = Vec::new();
        let tid = root.match_path(&segments, 0, &mut params)?;
        // Serialize params to JSON
        let params_json = if params.is_empty() {
            "{}".to_string()
        } else {
            let mut s = String::with_capacity(params.len() * 32);
            s.push('{');
            for (i, (k, v)) in params.iter().enumerate() {
                if i > 0 { s.push(','); }
                s.push('"');
                s.push_str(k);
                s.push_str("\":\"");
                // Escape backslash and quote in value
                for c in v.chars() {
                    match c {
                        '"' => s.push_str("\\\""),
                        '\\' => s.push_str("\\\\"),
                        _ => s.push(c),
                    }
                }
                s.push('"');
            }
            s.push('}');
            s
        };
        Some(RouteMatch {
            template_id: tid as i64,
            params_json,
        })
    }

    /// Render a tree directly (cold path — no template cache).
    #[napi]
    pub fn render_tree(&self, data: Buffer) -> Option<String> {
        let tree = parse_wtb(&data)?;
        let mut html = String::with_capacity(data.len() * 2);
        if !tree.nodes.is_empty() { render_node(&tree, 0, &mut html); }
        Some(html)
    }

    /// Reconcile two trees.
    #[napi]
    pub fn reconcile_trees(&self, new_data: Buffer, old_data: Buffer) -> Option<ReconcileResult> {
        let new_tree = parse_wtb(&new_data)?; let old_tree = parse_wtb(&old_data)?;
        let n = new_tree.nodes.len(); let mut dirty = vec![false; n]; let mut transfers: u32 = 0;
        if n > 0 && !old_tree.nodes.is_empty() { reconcile_node(&new_tree, &old_tree, 0, 0, &mut dirty, &mut transfers); }
        let dirty_count = dirty.iter().filter(|&&d| d).count() as u32;
        let mask_len = (n + 7) / 8; let mut mask = vec![0u8; mask_len];
        for (i, &d) in dirty.iter().enumerate() { if d { mask[i / 8] |= 1 << (i % 8); } }
        Some(ReconcileResult { dirty_mask: Buffer::from(mask), node_count: n as u32, dirty_count, cache_transfers: transfers })
    }

    /// Store a shadow tree for later reconciliation.
    #[napi]
    pub fn store_shadow_tree(&self, key: String, data: Buffer) {
        if let Some(tree) = parse_wtb(&data) { self.shadow_trees.insert(key, tree); }
    }

    /// Get template cache size.
    #[napi(getter)]
    pub fn template_count(&self) -> u32 { self.templates.len() as u32 }

    /// Clear all caches.
    #[napi]
    pub fn clear_caches(&self) { self.templates.clear(); *self.routes.write() = RouteNode::default(); self.shadow_trees.clear(); }
}

#[napi(object)]
pub struct TemplateInfo {
    pub slot_count: u32,
    pub fingerprint: i64,
}

#[napi(object)]
pub struct RouteMatch {
    pub template_id: i64,
    pub params_json: String,
}

// ── Utility Functions ────────────────────────────────────────────────

#[napi]
pub fn escape_html_str(s: String) -> String { escape_html(&s) }

#[napi]
pub fn batch_escape_html(strings: Vec<String>) -> Vec<String> {
    strings.into_iter().map(|s| escape_html(&s)).collect()
}

#[napi]
pub fn render_attrs_from_json(json_str: String) -> Option<String> {
    let obj: serde_json::Value = serde_json::from_str(&json_str).ok()?; let map = obj.as_object()?;
    let mut attrs: Vec<(String, AttrValue)> = Vec::with_capacity(map.len());
    for (k, v) in map {
        let av = match v {
            serde_json::Value::Bool(true) => AttrValue::BoolTrue,
            serde_json::Value::Bool(false) => AttrValue::BoolFalse,
            serde_json::Value::String(s) => AttrValue::String(s.clone()),
            serde_json::Value::Number(n) => AttrValue::Number(n.as_f64().unwrap_or(0.0)),
            serde_json::Value::Object(_) if k == "style" => AttrValue::StyleJson(serde_json::to_string(v).unwrap_or_default()),
            other => AttrValue::ObjectJson(serde_json::to_string(other).unwrap_or_default()),
        };
        attrs.push((k.clone(), av));
    }
    Some(render_attrs_rust(&attrs))
}

// ── Batch Dispatch (100ms Slice Architecture) ─────────────────────────
//
// Instead of N individual FFI calls (each ~0.5µs overhead), batch N
// requests into 1 FFI call. The JS side accumulates requests during a
// time slice (e.g. 100ms), then calls batchDispatch once.
//
// Data transfer: JS packs requests into a flat buffer (paths + slots),
// Rust processes all in one call, returns Vec<BatchResult>.
//
// SAB/SHM variant: JS writes into a SharedArrayBuffer, Rust reads directly.
// This avoids copying the request data across the FFI boundary.
//
// FFI savings: N × 0.5µs → 1 × 0.5µs. At 1000 req/s, saves 500µs/s.
// At 10000 req/s, saves 5000µs/s = 5ms/s = 0.5% of CPU time recovered.

#[napi(object)]
pub struct BatchRequest {
    pub path: String,
    pub method: String,
    /// Slot values for template rendering (empty = use defaults)
    pub slots: Vec<String>,
}

#[napi(object)]
pub struct BatchResult {
    pub index: u32,
    pub status: String,       // "ok" | "not_found" | "error"
    pub template_id: i64,     // -1 if not found
    pub params_json: String,
    pub html: String,
    pub elapsed_us: f64,
}

#[napi]
impl ReactorRuntime {
    /// Batch dispatch: process N requests in one FFI call.
    /// Each request: route match + template render.
    /// Returns one BatchResult per request.
    #[napi]
    pub fn batch_dispatch(&self, requests: Vec<BatchRequest>) -> Vec<BatchResult> {
        let mut results = Vec::with_capacity(requests.len());
        for (i, req) in requests.iter().enumerate() {
            let start = std::time::Instant::now();
            let segments = split_path(&req.path);
            let root = self.routes.read();
            let mut params: Vec<(String, String)> = Vec::new();
            let tid_opt = root.match_path(&segments, 0, &mut params);
            drop(root); // release read lock

            match tid_opt {
                Some(tid) => {
                    let params_json = if params.is_empty() {
                        "{}".to_string()
                    } else {
                        let mut s = String::with_capacity(params.len() * 32);
                        s.push('{');
                        for (j, (k, v)) in params.iter().enumerate() {
                            if j > 0 { s.push(','); }
                            s.push('"'); s.push_str(k); s.push_str("\":\"");
                            for c in v.chars() {
                                match c { '"' => s.push_str("\\\""), '\\' => s.push_str("\\\\"), _ => s.push(c) }
                            }
                            s.push('"');
                        }
                        s.push('}');
                        s
                    };

                    let html = if let Some(template) = self.templates.get(&tid) {
                        if req.slots.is_empty() {
                            render_template_fast(&template.template, &template.default_slots)
                        } else {
                            render_template_fast(&template.template, &req.slots)
                        }
                    } else {
                        format!("<!-- template {} not found -->", tid)
                    };

                    results.push(BatchResult {
                        index: i as u32,
                        status: "ok".to_string(),
                        template_id: tid as i64,
                        params_json,
                        html,
                        elapsed_us: start.elapsed().as_micros() as f64,
                    });
                }
                None => {
                    results.push(BatchResult {
                        index: i as u32,
                        status: "not_found".to_string(),
                        template_id: -1,
                        params_json: "{}".to_string(),
                        html: String::new(),
                        elapsed_us: start.elapsed().as_micros() as f64,
                    });
                }
            }
        }
        results
    }

    /// Batch dispatch via SharedArrayBuffer (zero-copy read).
    /// Layout:
    ///   [0..4]    u32  request_count
    ///   [4..8]    u32  reserved
    ///   [8..]     request entries, each:
    ///     [0..2]    u16  path_len
    ///     [2..2+path_len]  path bytes (UTF-8)
    ///     [2+path_len..4+path_len]  u16  slot_count
    ///     [4+path_len..]  slot entries, each:
    ///       [0..2]  u16  slot_len
    ///       [2..2+slot_len]  slot bytes (UTF-8)
    ///
    /// Returns Vec<BatchResult> (same as batch_dispatch).
    #[napi]
    pub fn batch_dispatch_sab(&self, sab: Buffer) -> Vec<BatchResult> {
        let data: &[u8] = &sab;
        if data.len() < 8 { return Vec::new(); }

        let req_count = u32::from_le_bytes([data[0], data[1], data[2], data[3]]) as usize;
        let mut results = Vec::with_capacity(req_count);
        let mut off: usize = 8;

        for i in 0..req_count {
            let start = std::time::Instant::now();

            // Read path
            if off + 2 > data.len() { break; }
            let path_len = u16::from_le_bytes([data[off], data[off + 1]]) as usize;
            off += 2;
            if off + path_len > data.len() { break; }
            let path = std::str::from_utf8(&data[off..off + path_len]).unwrap_or("");
            off += path_len;

            // Read slots
            if off + 2 > data.len() { break; }
            let slot_count = u16::from_le_bytes([data[off], data[off + 1]]) as usize;
            off += 2;
            let mut slots = Vec::with_capacity(slot_count);
            for _ in 0..slot_count {
                if off + 2 > data.len() { break; }
                let slot_len = u16::from_le_bytes([data[off], data[off + 1]]) as usize;
                off += 2;
                if off + slot_len > data.len() { break; }
                let slot_val = std::str::from_utf8(&data[off..off + slot_len]).unwrap_or("").to_string();
                off += slot_len;
                slots.push(slot_val);
            }

            // Route match + render (same logic as batch_dispatch)
            let segments = split_path(path);
            let root = self.routes.read();
            let mut params: Vec<(String, String)> = Vec::new();
            let tid_opt = root.match_path(&segments, 0, &mut params);
            drop(root);

            match tid_opt {
                Some(tid) => {
                    let params_json = if params.is_empty() {
                        "{}".to_string()
                    } else {
                        let mut s = String::with_capacity(params.len() * 32);
                        s.push('{');
                        for (j, (k, v)) in params.iter().enumerate() {
                            if j > 0 { s.push(','); }
                            s.push('"'); s.push_str(k); s.push_str("\":\"");
                            for c in v.chars() {
                                match c { '"' => s.push_str("\\\""), '\\' => s.push_str("\\\\"), _ => s.push(c) }
                            }
                            s.push('"');
                        }
                        s.push('}');
                        s
                    };

                    let html = if let Some(template) = self.templates.get(&tid) {
                        if slots.is_empty() {
                            render_template_fast(&template.template, &template.default_slots)
                        } else {
                            render_template_fast(&template.template, &slots)
                        }
                    } else {
                        format!("<!-- template {} not found -->", tid)
                    };

                    results.push(BatchResult {
                        index: i as u32,
                        status: "ok".to_string(),
                        template_id: tid as i64,
                        params_json,
                        html,
                        elapsed_us: start.elapsed().as_micros() as f64,
                    });
                }
                None => {
                    results.push(BatchResult {
                        index: i as u32,
                        status: "not_found".to_string(),
                        template_id: -1,
                        params_json: "{}".to_string(),
                        html: String::new(),
                        elapsed_us: start.elapsed().as_micros() as f64,
                    });
                }
            }
        }
        results
    }
}

// ── SharedState ──────────────────────────────────────────────────────

enum StoredValue { String(String), Buffer(Vec<u8>), Number(f64) }

#[napi]
pub struct SharedState { inner: Arc<DashMap<String, StoredValue>> }

#[napi]
impl SharedState {
    #[napi(constructor)]
    pub fn new() -> Self { SharedState { inner: Arc::new(DashMap::new()) } }
    #[napi] pub fn set_string(&self, key: String, value: String) { self.inner.insert(key, StoredValue::String(value)); }
    #[napi] pub fn set_buffer(&self, key: String, value: Buffer) { let bytes: &[u8] = &value; self.inner.insert(key, StoredValue::Buffer(bytes.to_vec())); }
    #[napi] pub fn set_number(&self, key: String, value: f64) { self.inner.insert(key, StoredValue::Number(value)); }
    #[napi] pub fn get_string(&self, key: String) -> Option<String> { self.inner.get(&key).and_then(|v| match v.value() { StoredValue::String(s) => Some(s.clone()), _ => None }) }
    #[napi] pub fn get_buffer(&self, key: String) -> Option<Buffer> { self.inner.get(&key).and_then(|v| match v.value() { StoredValue::Buffer(b) => Some(Buffer::from(b.clone())), _ => None }) }
    #[napi] pub fn get_number(&self, key: String) -> Option<f64> { self.inner.get(&key).and_then(|v| match v.value() { StoredValue::Number(n) => Some(*n), _ => None }) }
    #[napi] pub fn delete(&self, key: String) -> bool { self.inner.remove(&key).is_some() }
    #[napi] pub fn has(&self, key: String) -> bool { self.inner.contains_key(&key) }
    #[napi(getter)] pub fn size(&self) -> u32 { self.inner.len() as u32 }
    #[napi] pub fn clear(&self) { self.inner.clear(); }
}

// ── WorkerPool ───────────────────────────────────────────────────────

#[napi(object)]
pub struct TaskResult { pub task_id: u32, pub result_type: String, pub payload: String, pub elapsed_us: f64 }

#[napi]
pub struct WorkerPool { inner: Arc<WorkerPoolInner> }
struct WorkerPoolInner { next_task_id: RwLock<u32>, state: Arc<DashMap<String, StoredValue>> }

#[napi]
impl WorkerPool {
    #[napi(constructor)]
    pub fn new(shared_state: Option<&SharedState>) -> Self {
        let state = shared_state.map(|s| s.inner.clone()).unwrap_or_else(|| Arc::new(DashMap::new()));
        WorkerPool { inner: Arc::new(WorkerPoolInner { next_task_id: RwLock::new(0), state }) }
    }

    #[napi]
    pub async fn submit_render(&self, data: Buffer) -> Option<TaskResult> {
        let start = std::time::Instant::now();
        let task_id = { let mut id = self.inner.next_task_id.write(); *id += 1; *id };
        let tree = parse_wtb(&data)?;
        let mut html = String::with_capacity(data.len() * 2);
        if !tree.nodes.is_empty() { render_node(&tree, 0, &mut html); }
        Some(TaskResult { task_id, result_type: "html".to_string(), payload: html, elapsed_us: start.elapsed().as_micros() as f64 })
    }

    #[napi]
    pub async fn submit_template_render(&self, template_id: i64, _slots: Vec<String>) -> Option<TaskResult> {
        let start = std::time::Instant::now();
        let task_id = { let mut id = self.inner.next_task_id.write(); *id += 1; *id };
        // Note: can't access ReactorRuntime's templates from here directly
        // This would need a shared reference to the template cache
        Some(TaskResult { task_id, result_type: "template_render".to_string(), payload: format!("template_id={}", template_id), elapsed_us: start.elapsed().as_micros() as f64 })
    }
}
