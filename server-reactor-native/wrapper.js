/**
 * server-reactor-native — High-level JS wrapper
 *
 * Architecture: Batch FFI + SharedState + TaskQueue
 * Key: minimize FFI calls by batching work, use SharedState for cross-thread data
 */

const native = require('./index.js')

// ── WTB Serializer ──────────────────────────────────────────────────

const WTB_MAGIC = 0x57544231
const KIND_TEXT = 0x01; const KIND_STATIC = 0x02; const KIND_HTMLELE = 0x03
const KIND_SEQ = 0x04; const KIND_STREAM = 0x05; const KIND_EDGE = 0x06
const KIND_SESSION = 0x07; const KIND_PROVIDER = 0x08; const KIND_ISLAND = 0x09
const KIND_DYNAMIC = 0x0A; const KIND_NULL = 0x0B
const ATTR_STRING = 0; const ATTR_BOOL_TRUE = 1; const ATTR_BOOL_FALSE = 2
const ATTR_NUMBER = 3; const ATTR_OBJECT = 4; const ATTR_STYLE = 5

const SYM_TEXTWRITER = Symbol.for('reactor.text')
const SYM_STATIC = Symbol.for('reactor.static')
const SYM_HTMLELE = Symbol.for('reactor.htmlele')
const SYM_SEQ = Symbol.for('reactor.seq')
const SYM_STREAMWRITER = Symbol.for('reactor.stream')
const SYM_EDGE = Symbol.for('reactor.edge')
const SYM_SESSION = Symbol.for('reactor.session')
const SYM_PROVIDER = Symbol.for('reactor.provider')
const SYM_ISLAND = Symbol.for('reactor.island')
const SYM_DYNAMIC = Symbol.for('reactor.dynamic')

function writeVarint(val, buf, offset) {
  let v = val >>> 0; let i = offset
  do { let b = v & 0x7F; v >>>= 7; if (v > 0) b |= 0x80; buf[i++] = b } while (v > 0)
  return i - offset
}

function varintSize(val) { let v = val >>> 0; let s = 0; do { s++; v >>>= 7 } while (v > 0); return s }

function _validAttrKeys(attrs) {
  return Object.keys(attrs).filter(key => {
    if (key === 'children' || key === 'key' || key === 'dangerouslySetInnerHTML') return false
    const value = attrs[key]
    if (value === null || value === undefined || value === false) return false
    if (key.charCodeAt(0) === 111 && key.charCodeAt(1) === 110 && typeof value === 'function') return false
    return true
  })
}

function _attrsBlockSize(attrs) {
  if (!attrs) return varintSize(0)
  const validKeys = _validAttrKeys(attrs)
  let size = varintSize(validKeys.length)
  for (const key of validKeys) {
    const value = attrs[key]
    size += varintSize(Buffer.byteLength(key, 'utf8')) + Buffer.byteLength(key, 'utf8') + 1
    if (value === true) { /* no data */ }
    else if (typeof value === 'string') { const vb = Buffer.byteLength(value, 'utf8'); size += varintSize(vb) + vb }
    else if (typeof value === 'number') { size += 8 }
    else if (key === 'style' && typeof value === 'object') { const j = JSON.stringify(value); size += varintSize(Buffer.byteLength(j, 'utf8')) + Buffer.byteLength(j, 'utf8') }
    else if (typeof value === 'object') { const j = JSON.stringify(value); size += varintSize(Buffer.byteLength(j, 'utf8')) + Buffer.byteLength(j, 'utf8') }
  }
  return size
}

function _writeAttrsBlock(attrs, buf, offset) {
  if (!attrs) return writeVarint(0, buf, offset)
  const validKeys = _validAttrKeys(attrs)
  let off = offset
  off += writeVarint(validKeys.length, buf, off)
  for (const key of validKeys) {
    const value = attrs[key]
    off += writeVarint(Buffer.byteLength(key, 'utf8'), buf, off)
    off += buf.write(key, off, 'utf8')
    if (value === true) { buf[off++] = ATTR_BOOL_TRUE }
    else if (typeof value === 'string') { buf[off++] = ATTR_STRING; off += writeVarint(Buffer.byteLength(value, 'utf8'), buf, off); off += buf.write(value, off, 'utf8') }
    else if (typeof value === 'number') { buf[off++] = ATTR_NUMBER; buf.writeDoubleBE(value, off); off += 8 }
    else if (key === 'style' && typeof value === 'object') { buf[off++] = ATTR_STYLE; const j = JSON.stringify(value); off += writeVarint(Buffer.byteLength(j, 'utf8'), buf, off); off += buf.write(j, off, 'utf8') }
    else if (typeof value === 'object') { buf[off++] = ATTR_OBJECT; const j = JSON.stringify(value); off += writeVarint(Buffer.byteLength(j, 'utf8'), buf, off); off += buf.write(j, off, 'utf8') }
    else { buf[off++] = ATTR_BOOL_FALSE }
  }
  return off - offset
}

function serializeToWTB(writer) {
  if (writer === null || writer === undefined || writer === false) return Buffer.alloc(0)

  const nodes = []; const indexMap = new Map()
  function visit(w) {
    if (w === null || w === undefined || w === false) return -1
    if (indexMap.has(w)) return indexMap.get(w)
    const idx = nodes.length; indexMap.set(w, idx)
    const node = { writer: w, childIndices: [] }; nodes.push(node)
    const ks = w._kindSym
    if (ks) {
      if (ks === SYM_HTMLELE || ks === SYM_SEQ || ks === SYM_ISLAND) {
        for (const child of w.children || []) { const ci = visit(child); if (ci >= 0) node.childIndices.push(ci) }
      } else if (ks === SYM_EDGE || ks === SYM_SESSION || ks === SYM_PROVIDER) {
        if (w.child) { const ci = visit(w.child); if (ci >= 0) node.childIndices.push(ci) }
      }
    }
    return idx
  }
  visit(writer)

  let totalSize = 4 + varintSize(nodes.length)
  for (const node of nodes) {
    const w = node.writer; const ks = w._kindSym; totalSize += 1
    if (ks === SYM_TEXTWRITER) { const s = typeof w.content === 'string' ? w.content : String(w.content || ''); totalSize += varintSize(Buffer.byteLength(s, 'utf8')) + Buffer.byteLength(s, 'utf8') }
    else if (ks === SYM_STATIC) { const s = w._staticHtml || ''; totalSize += varintSize(Buffer.byteLength(s, 'utf8')) + Buffer.byteLength(s, 'utf8') }
    else if (ks === SYM_HTMLELE) { const tag = w.tag || 'div'; totalSize += varintSize(Buffer.byteLength(tag, 'utf8')) + Buffer.byteLength(tag, 'utf8'); totalSize += _attrsBlockSize(w.attrs); totalSize += varintSize(node.childIndices.length); for (const ci of node.childIndices) totalSize += varintSize(ci) }
    else if (ks === SYM_SEQ) { totalSize += varintSize(node.childIndices.length); for (const ci of node.childIndices) totalSize += varintSize(ci) }
    else if (ks === SYM_STREAMWRITER) { totalSize += 1; const s = w._content || ''; totalSize += varintSize(Buffer.byteLength(s, 'utf8')) + Buffer.byteLength(s, 'utf8') }
    else if (ks === SYM_EDGE) { const key = w._key || ''; totalSize += varintSize(Buffer.byteLength(key, 'utf8')) + Buffer.byteLength(key, 'utf8'); totalSize += 1; if (node.childIndices.length > 0) totalSize += varintSize(node.childIndices[0]) }
    else if (ks === SYM_SESSION) { const sid = w._sessionId || ''; totalSize += varintSize(Buffer.byteLength(sid, 'utf8')) + Buffer.byteLength(sid, 'utf8'); if (node.childIndices.length > 0) totalSize += varintSize(node.childIndices[0]) }
    else if (ks === SYM_PROVIDER) { if (node.childIndices.length > 0) totalSize += varintSize(node.childIndices[0]) }
    else if (ks === SYM_ISLAND) { const path = w._path || ''; totalSize += varintSize(Buffer.byteLength(path, 'utf8')) + Buffer.byteLength(path, 'utf8'); totalSize += 1; totalSize += varintSize(node.childIndices.length); for (const ci of node.childIndices) totalSize += varintSize(ci) }
    else if (ks === SYM_DYNAMIC) { const sid = w._sourceId || ''; totalSize += varintSize(Buffer.byteLength(sid, 'utf8')) + Buffer.byteLength(sid, 'utf8') }
  }

  const buf = Buffer.alloc(totalSize); let off = 0
  buf.writeUInt32BE(WTB_MAGIC, off); off += 4
  off += writeVarint(nodes.length, buf, off)

  for (const node of nodes) {
    const w = node.writer; const ks = w._kindSym
    if (ks === SYM_TEXTWRITER) { buf[off++] = KIND_TEXT; const s = typeof w.content === 'string' ? w.content : String(w.content || ''); off += writeVarint(Buffer.byteLength(s, 'utf8'), buf, off); off += buf.write(s, off, 'utf8') }
    else if (ks === SYM_STATIC) { buf[off++] = KIND_STATIC; const s = w._staticHtml || ''; off += writeVarint(Buffer.byteLength(s, 'utf8'), buf, off); off += buf.write(s, off, 'utf8') }
    else if (ks === SYM_HTMLELE) { buf[off++] = KIND_HTMLELE; const tag = w.tag || 'div'; off += writeVarint(Buffer.byteLength(tag, 'utf8'), buf, off); off += buf.write(tag, off, 'utf8'); off += _writeAttrsBlock(w.attrs, buf, off); off += writeVarint(node.childIndices.length, buf, off); for (const ci of node.childIndices) off += writeVarint(ci, buf, off) }
    else if (ks === SYM_SEQ) { buf[off++] = KIND_SEQ; off += writeVarint(node.childIndices.length, buf, off); for (const ci of node.childIndices) off += writeVarint(ci, buf, off) }
    else if (ks === SYM_STREAMWRITER) { buf[off++] = KIND_STREAM; buf[off++] = (w._cacheable ? 1 : 0) | (w._isAsync ? 2 : 0); const s = w._content || ''; off += writeVarint(Buffer.byteLength(s, 'utf8'), buf, off); off += buf.write(s, off, 'utf8') }
    else if (ks === SYM_EDGE) { buf[off++] = KIND_EDGE; const key = w._key || ''; off += writeVarint(Buffer.byteLength(key, 'utf8'), buf, off); off += buf.write(key, off, 'utf8'); const hasChild = node.childIndices.length > 0; buf[off++] = hasChild ? 1 : 0; if (hasChild) off += writeVarint(node.childIndices[0], buf, off) }
    else if (ks === SYM_SESSION) { buf[off++] = KIND_SESSION; const sid = w._sessionId || ''; off += writeVarint(Buffer.byteLength(sid, 'utf8'), buf, off); off += buf.write(sid, off, 'utf8'); if (node.childIndices.length > 0) off += writeVarint(node.childIndices[0], buf, off) }
    else if (ks === SYM_PROVIDER) { buf[off++] = KIND_PROVIDER; if (node.childIndices.length > 0) off += writeVarint(node.childIndices[0], buf, off) }
    else if (ks === SYM_ISLAND) { buf[off++] = KIND_ISLAND; const path = w._path || ''; off += writeVarint(Buffer.byteLength(path, 'utf8'), buf, off); off += buf.write(path, off, 'utf8'); buf[off++] = (w.shadow ? 1 : 0) | (w.partial ? 2 : 0); off += writeVarint(node.childIndices.length, buf, off); for (const ci of node.childIndices) off += writeVarint(ci, buf, off) }
    else if (ks === SYM_DYNAMIC) { buf[off++] = KIND_DYNAMIC; const sid = w._sourceId || ''; off += writeVarint(Buffer.byteLength(sid, 'utf8'), buf, off); off += buf.write(sid, off, 'utf8') }
    else { buf[off++] = KIND_NULL }
  }
  return buf.slice(0, off)
}

// ── Exports ─────────────────────────────────────────────────────────

module.exports = {
  // Single-item sync functions
  renderTreeSync: (writer) => {
    const wtb = serializeToWTB(writer)
    if (wtb.length === 0) return ''
    return native.renderTreeSync(wtb)
  },
  reconcileTreesSync: (newWriter, oldWriter) => {
    const newWtb = serializeToWTB(newWriter)
    const oldWtb = serializeToWTB(oldWriter)
    if (newWtb.length === 0 || oldWtb.length === 0) {
      return { dirtyMask: Buffer.alloc(0), nodeCount: 0, dirtyCount: 0, cacheTransfers: 0 }
    }
    return native.reconcileTreesSync(newWtb, oldWtb)
  },

  // Batch sync functions (amortize FFI overhead)
  batchRender: (writers) => {
    const wtbs = writers.map(w => serializeToWTB(w))
    return native.batchRender(wtbs)
  },
  batchReconcile: (pairs) => {
    const wtbPairs = pairs.map(([n, o]) => [serializeToWTB(n), serializeToWTB(o)])
    return native.batchReconcile(wtbPairs)
  },
  batchEscapeHtml: native.batchEscapeHtml,

  // Utility
  escapeHtmlStr: native.escapeHtmlStr,
  renderAttrsFromJson: native.renderAttrsFromJson,
  serializeToWTB,

  // Shared state + task queue (pass-through from native)
  SharedState: native.SharedState,
  TaskQueue: native.TaskQueue,
}
