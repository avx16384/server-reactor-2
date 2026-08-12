/**
 * Benchmark: Batch Dispatch vs Individual FFI vs Pure JS
 *
 * 100ms slice architecture:
 * - Individual FFI: matchRoute + renderTemplate per request (2 FFI calls each)
 * - Batch FFI (objects): batchDispatch with JS objects (1 FFI call for N requests)
 * - Batch FFI (SAB): batchDispatchSAB with flat buffer (1 FFI call, zero-copy read)
 */

const native = require('./server-reactor-native.linux-x64-gnu.node')
const rt = new native.ReactorRuntime()

// ── WTB Serializer (from bench-template.js) ──────────────────────────

function writeVarint(val) {
  const bytes = []; let v = val >>> 0
  do { let b = v & 0x7F; v >>>= 7; if (v > 0) b |= 0x80; bytes.push(b) } while (v > 0)
  return Buffer.from(bytes)
}
function writeString(s) {
  const b = Buffer.from(s, 'utf8'); return Buffer.concat([writeVarint(b.length), b])
}
function writeF64(n) { const buf = Buffer.alloc(8); buf.writeDoubleBE(n, 0); return buf }

const WTB_MAGIC = 0x57544231
const KIND_TEXT = 0x01, KIND_STATIC = 0x02, KIND_HTMLELE = 0x03, KIND_SEQ = 0x04
const ATTR_STRING = 0, ATTR_BOOL_TRUE = 1, ATTR_BOOL_FALSE = 2, ATTR_NUMBER = 3, ATTR_OBJECT = 4, ATTR_STYLE = 5

function serializeToWTB(rootNode) {
  const nodes = [], indexMap = new Map()
  function visit(node) {
    if (node == null || node === false) { const idx = nodes.length; nodes.push({ kind: 0x0B }); indexMap.set(node, idx); return idx }
    if (indexMap.has(node)) return indexMap.get(node)
    const idx = nodes.length
    if (typeof node === 'string') { nodes.push({ kind: KIND_TEXT, content: node }) }
    else if (typeof node === 'number') { nodes.push({ kind: KIND_TEXT, content: String(node) }) }
    else if (Array.isArray(node)) { nodes.push(null); const ci = node.map(visit); nodes[idx] = { kind: KIND_SEQ, children: ci } }
    else if (node.type === 'htmlele') {
      nodes.push(null); const ci = (node.children || []).map(visit)
      const attrs = Object.entries(node.attrs || {}).filter(([k]) => k !== 'children' && k !== 'key')
      nodes[idx] = { kind: KIND_HTMLELE, tag: node.tag, attrs, children: ci }
    } else if (node.type === 'text') { nodes.push({ kind: KIND_TEXT, content: node.content }) }
    else if (node.type === 'static') { nodes.push({ kind: KIND_STATIC, html: node.html }) }
    else if (node.type === 'seq') { nodes.push(null); const ci = (node.children || []).map(visit); nodes[idx] = { kind: KIND_SEQ, children: ci } }
    else { nodes.push({ kind: 0x0B }) }
    indexMap.set(node, idx); return idx
  }
  visit(rootNode)
  const parts = []
  const header = Buffer.alloc(4); header.writeUInt32BE(WTB_MAGIC, 0)
  parts.push(header, writeVarint(nodes.length))
  for (const node of nodes) {
    if (!node || node.kind === 0x0B) { parts.push(Buffer.from([0x0B])); continue }
    switch (node.kind) {
      case KIND_TEXT: parts.push(Buffer.from([KIND_TEXT]), writeString(node.content)); break
      case KIND_STATIC: parts.push(Buffer.from([KIND_STATIC]), writeString(node.html)); break
      case KIND_HTMLELE:
        parts.push(Buffer.from([KIND_HTMLELE]), writeString(node.tag))
        const attrs = node.attrs || []; parts.push(writeVarint(attrs.length))
        for (const [key, val] of attrs) {
          parts.push(writeString(key))
          if (val === true) parts.push(Buffer.from([ATTR_BOOL_TRUE]))
          else if (val === false) parts.push(Buffer.from([ATTR_BOOL_FALSE]))
          else if (typeof val === 'number') parts.push(Buffer.from([ATTR_NUMBER]), writeF64(val))
          else if (key === 'style' && typeof val === 'object') parts.push(Buffer.from([ATTR_STYLE]), writeString(JSON.stringify(val)))
          else if (typeof val === 'object') parts.push(Buffer.from([ATTR_OBJECT]), writeString(JSON.stringify(val)))
          else parts.push(Buffer.from([ATTR_STRING]), writeString(String(val)))
        }
        const children = node.children || []; parts.push(writeVarint(children.length))
        for (const ci of children) parts.push(writeVarint(ci))
        break
      case KIND_SEQ:
        parts.push(Buffer.from([KIND_SEQ]), writeVarint(node.children.length))
        for (const ci of node.children) parts.push(writeVarint(ci))
        break
    }
  }
  return Buffer.concat(parts)
}

// ── Test Trees ────────────────────────────────────────────────────────

function makeSimpleTree() {
  return { type: 'htmlele', tag: 'div', attrs: { className: 'container' },
    children: [{ type: 'htmlele', tag: 'h1', children: ['Title'] }, { type: 'htmlele', tag: 'p', children: ['Content here'] }] }
}

function makeDashboardTree() {
  return { type: 'htmlele', tag: 'html', children: [
    { type: 'htmlele', tag: 'head', children: [
      { type: 'htmlele', tag: 'title', children: ['Dashboard'] },
      { type: 'htmlele', tag: 'link', attrs: { rel: 'stylesheet', href: '/style.css' } },
    ]},
    { type: 'htmlele', tag: 'body', attrs: { className: 'dashboard' }, children: [
      { type: 'htmlele', tag: 'header', children: [
        { type: 'htmlele', tag: 'h1', children: ['Dashboard'] },
        { type: 'htmlele', tag: 'nav', children: [
          { type: 'htmlele', tag: 'a', attrs: { href: '/', className: 'active' }, children: ['Home'] },
          { type: 'htmlele', tag: 'a', attrs: { href: '/users' }, children: ['Users'] },
          { type: 'htmlele', tag: 'a', attrs: { href: '/settings' }, children: ['Settings'] },
        ]},
      ]},
      { type: 'htmlele', tag: 'main', children: [
        { type: 'htmlele', tag: 'section', attrs: { className: 'metrics' }, children: [
          { type: 'htmlele', tag: 'div', attrs: { className: 'metric' }, children: [
            { type: 'htmlele', tag: 'span', attrs: { className: 'value' }, children: ['1,234'] },
            { type: 'htmlele', tag: 'span', attrs: { className: 'label' }, children: ['Users'] },
          ]},
          { type: 'htmlele', tag: 'div', attrs: { className: 'metric' }, children: [
            { type: 'htmlele', tag: 'span', attrs: { className: 'value' }, children: ['$56,789'] },
            { type: 'htmlele', tag: 'span', attrs: { className: 'label' }, children: ['Revenue'] },
          ]},
        ]},
        { type: 'htmlele', tag: 'table', children: [
          { type: 'htmlele', tag: 'thead', children: [{ type: 'htmlele', tag: 'tr', children: [
            { type: 'htmlele', tag: 'th', children: ['ID'] }, { type: 'htmlele', tag: 'th', children: ['Name'] }, { type: 'htmlele', tag: 'th', children: ['Status'] },
          ]}]},
          { type: 'htmlele', tag: 'tbody', children: [
            { type: 'htmlele', tag: 'tr', children: [{ type: 'htmlele', tag: 'td', children: ['1'] }, { type: 'htmlele', tag: 'td', children: ['Alice'] }, { type: 'htmlele', tag: 'td', children: ['Active'] }] },
            { type: 'htmlele', tag: 'tr', children: [{ type: 'htmlele', tag: 'td', children: ['2'] }, { type: 'htmlele', tag: 'td', children: ['Bob'] }, { type: 'htmlele', tag: 'td', children: ['Inactive'] }] },
          ]},
        ]},
      ]},
    ]},
  ]}
}

// ── Setup ─────────────────────────────────────────────────────────────

const tidSimple = rt.compileTemplate(serializeToWTB(makeSimpleTree()))
const tidDashboard = rt.compileTemplate(serializeToWTB(makeDashboardTree()))
console.log('Simple template ID:', tidSimple, 'Dashboard template ID:', tidDashboard)

rt.registerRoute('/', tidSimple)
rt.registerRoute('/api/ping', tidSimple)
rt.registerRoute('/api/users/:id', tidDashboard)
rt.registerRoute('/api/posts/:postId/comments/:commentId', tidDashboard)
rt.registerRoute('/files/*path', tidDashboard)

// ── Verify ────────────────────────────────────────────────────────────

console.log('\n═══ Verification ═══')
const verifyResults = rt.batchDispatch([
  { path: '/', method: 'GET', slots: [] },
  { path: '/api/ping', method: 'GET', slots: [] },
  { path: '/api/users/42', method: 'GET', slots: [] },
  { path: '/api/posts/99/comments/7', method: 'GET', slots: [] },
  { path: '/files/docs/readme.txt', method: 'GET', slots: [] },
  { path: '/nonexistent', method: 'GET', slots: [] },
])
for (const r of verifyResults) {
  console.log(`  [${r.index}] ${r.status} tid=${r.templateId} params=${r.paramsJson} html_len=${r.html.length} ${r.elapsedUs.toFixed(1)}µs`)
}

// ── SAB Encoding ──────────────────────────────────────────────────────

function encodeBatchSAB(requests) {
  let totalSize = 8
  for (const req of requests) {
    totalSize += 2 + Buffer.byteLength(req.path) + 2
    for (const slot of req.slots) totalSize += 2 + Buffer.byteLength(slot)
  }
  const buf = Buffer.alloc(totalSize)
  let off = 0
  buf.writeUInt32LE(requests.length, off); off += 4
  buf.writeUInt32LE(0, off); off += 4
  for (const req of requests) {
    const pathBuf = Buffer.from(req.path)
    buf.writeUInt16LE(pathBuf.length, off); off += 2
    pathBuf.copy(buf, off); off += pathBuf.length
    buf.writeUInt16LE(req.slots.length, off); off += 2
    for (const slot of req.slots) {
      const slotBuf = Buffer.from(slot)
      buf.writeUInt16LE(slotBuf.length, off); off += 2
      slotBuf.copy(buf, off); off += slotBuf.length
    }
  }
  return buf
}

console.log('\n═══ SAB Verification ═══')
const sabBuf = encodeBatchSAB([
  { path: '/api/users/42', slots: [] },
  { path: '/api/ping', slots: [] },
])
const sabResults = rt.batchDispatchSAB(sabBuf)
for (const r of sabResults) {
  console.log(`  [${r.index}] ${r.status} tid=${r.templateId} params=${r.paramsJson} ${r.elapsedUs.toFixed(1)}µs`)
}

// ── Benchmarks ────────────────────────────────────────────────────────

function bench(name, fn, iterations = 100000) {
  for (let i = 0; i < 1000; i++) fn()
  const t0 = process.hrtime.bigint()
  for (let i = 0; i < iterations; i++) fn()
  const t1 = process.hrtime.bigint()
  const us = Number(t1 - t0) / 1000
  const perCall = us / iterations
  console.log(`  ${name.padEnd(50)} ${perCall.toFixed(2)}µs/call  (${(1e6 / perCall).toFixed(0)} ops/s)`)
  return perCall
}

const N = 100000
const paths = ['/', '/api/ping', '/api/users/42', '/api/posts/99/comments/7', '/files/docs/readme.txt']
const methods = ['GET', 'GET', 'GET', 'GET', 'GET']

console.log('\n═══ 1. Individual FFI: matchRoute + renderTemplate ═══')
const individualCost = bench('matchRoute + renderTemplate (per request)', () => {
  const idx = Math.floor(Math.random() * paths.length)
  const match = rt.matchRoute(methods[idx], paths[idx])
  if (match) rt.renderTemplate(match.templateId, [])
})

console.log('\n═══ 2. Batch FFI (JS objects) vs Batch Size ═══')
const batchSizes = [1, 5, 10, 50, 100, 500]
const batchObjCosts = {}

for (const batchSize of batchSizes) {
  const batchReqs = []
  for (let i = 0; i < batchSize; i++) {
    const idx = i % paths.length
    batchReqs.push({ path: paths[idx], method: methods[idx], slots: [] })
  }
  const iters = Math.max(1000, Math.floor(N / batchSize))
  const cost = bench(`batchDispatch(${batchSize.toString().padStart(3)} reqs)`, () => {
    rt.batchDispatch(batchReqs)
  }, iters)
  batchObjCosts[batchSize] = cost / batchSize
}

console.log('\n═══ 3. Batch FFI (SAB) vs Batch Size ═══')
const batchSABCosts = {}

for (const batchSize of batchSizes) {
  const batchReqs = []
  for (let i = 0; i < batchSize; i++) {
    const idx = i % paths.length
    batchReqs.push({ path: paths[idx], slots: [] })
  }
  const sabBuf = encodeBatchSAB(batchReqs)
  const iters = Math.max(1000, Math.floor(N / batchSize))
  const cost = bench(`batchDispatchSAB(${batchSize.toString().padStart(3)} reqs)`, () => {
    rt.batchDispatchSAB(sabBuf)
  }, iters)
  batchSABCosts[batchSize] = cost / batchSize
}

console.log('\n═══ 4. FFI Overhead Measurement ═══')
const ffiOverhead = bench('FFI overhead (escapeHtmlStr empty)', () => { native.escapeHtmlStr('') })

console.log('\n═══ 5. Per-Request Cost Summary ═══')
console.log()
console.log('  Approach                    | Per-req µs | vs Individual | FFI calls/req')
console.log('  ----------------------------|------------|---------------|--------------')
console.log(`  Individual FFI              | ${individualCost.toFixed(2).padStart(10)} | ${'1.00x'.padStart(13)} | 2`)
for (const bs of batchSizes) {
  const cost = batchObjCosts[bs]
  const ratio = (cost / individualCost).toFixed(2)
  const ffiPerReq = (1 / bs).toFixed(2)
  console.log(`  batchDispatch(${bs.toString().padStart(3)} reqs)       | ${cost.toFixed(2).padStart(10)} | ${ratio.padStart(13)}x | ${ffiPerReq}`)
}
for (const bs of batchSizes) {
  const cost = batchSABCosts[bs]
  const ratio = (cost / individualCost).toFixed(2)
  const ffiPerReq = (1 / bs).toFixed(2)
  console.log(`  batchDispatchSAB(${bs.toString().padStart(3)} reqs)    | ${cost.toFixed(2).padStart(10)} | ${ratio.padStart(13)}x | ${ffiPerReq}`)
}

console.log('\n═══ 6. 100ms Slice Simulation ═══')
console.log()
console.log('  QPS    | Reqs/slice | Batch time µs | Individual time µs | Batch latency ms | Individual latency ms')
console.log('  -------|-----------|---------------|--------------------|------------------|----------------------')

for (const qps of [100, 500, 1000, 5000, 10000]) {
  const reqsPerSlice = Math.max(1, Math.ceil(qps * 0.1))
  const batchReqs = []
  for (let i = 0; i < reqsPerSlice; i++) {
    const idx = i % paths.length
    batchReqs.push({ path: paths[idx], slots: [] })
  }
  const sabBuf = encodeBatchSAB(batchReqs)

  const iters = 1000
  const t0 = process.hrtime.bigint()
  for (let i = 0; i < iters; i++) rt.batchDispatchSAB(sabBuf)
  const t1 = process.hrtime.bigint()
  const batchTimeUs = Number(t1 - t0) / 1000 / iters

  const individualTimeUs = reqsPerSlice * individualCost
  const batchLatencyMs = 100 + batchTimeUs / 1000
  const individualLatencyMs = individualTimeUs / 1000

  console.log(`  ${qps.toString().padStart(5)} | ${reqsPerSlice.toString().padStart(9)} | ${batchTimeUs.toFixed(1).padStart(13)} | ${individualTimeUs.toFixed(1).padStart(18)} | ${batchLatencyMs.toFixed(1).padStart(16)} | ${individualLatencyMs.toFixed(2).padStart(20)}`)
}

console.log()
console.log('Key insight: Batch adds 100ms latency (slice window) but saves FFI overhead.')
console.log('Use batching when: QPS > 100 and latency tolerance > 100ms (SSR, background jobs).')
console.log('Avoid batching when: latency < 10ms required (real-time API, gaming).')
console.log()
console.log('SAB advantage: avoids napi object creation for request data (zero-copy read from Rust).')
