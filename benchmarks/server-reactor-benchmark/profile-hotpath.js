#!/usr/bin/env node
// Profile the JS hot path per-request stage breakdown.
// Measures: frame decode, dispatch, writer execute, response encode.
// Also measures individual micro-ops: escapeHtml, renderAttrs, varint, binEncode/Decode.

const {
  createReactorCenter,
  useState,
  useValue,
  htmlEle,
  seq,
  textWriter,
  jsonObjWriter,
  jsonPropWriter,
  executeWriterAsync,
} = require('/home/phnics/Projects/mylab/packages/server-reactor-packages/server-reactor/dist/index.js')

const {
  decodeRequestFrameReactorBin,
  encodeResponseFrameReactorBin,
  binEncode,
  binDecode,
  BinSchemaRegistry,
} = require('/home/phnics/Projects/mylab/packages/server-reactor-channel-ws/dist/index.js')

// Inline varint (not exported from package)
function encodeVarint(val) {
  const bytes = []
  let v = val >>> 0
  do {
    let b = v & 0x7F
    v >>>= 7
    if (v > 0) b |= 0x80
    bytes.push(b)
  } while (v > 0)
  return Buffer.from(bytes)
}

const { escapeHtml, renderAttrs } = require('/home/phnics/Projects/mylab/packages/server-reactor-packages/server-reactor/dist/index.js')

// ── Setup ReactorCenter with a typical component ──────────────────────

const center = createReactorCenter('profile')

// Simple API ping component (direct mode)
center.registerSync(['request:ws', 'request:http'], (ctx) => {
  if (ctx.path !== '/api/ping') return null
  return jsonObjWriter([jsonPropWriter('pong', true)])
}, { mode: 'direct' })

// HTML dashboard component (standard JSX renderer)
center.register(['request:ws', 'request:http'], (props) => {
  if (props.path !== '/html/dashboard') return null
  const [count] = useState(0)
  return htmlEle('div', { className: 'dashboard' }, [
    htmlEle('h1', {}, [textWriter('Dashboard')]),
    htmlEle('p', {}, [textWriter('Count: ' + count)]),
    htmlEle('ul', {}, [
      htmlEle('li', { 'data-id': '1' }, [textWriter('Item 1')]),
      htmlEle('li', { 'data-id': '2' }, [textWriter('Item 2')]),
      htmlEle('li', { 'data-id': '3' }, [textWriter('Item 3')]),
    ]),
    htmlEle('form', { method: 'POST', action: '/api/data' }, [
      htmlEle('input', { type: 'text', name: 'query', placeholder: 'Search...' }, []),
      htmlEle('button', { type: 'submit' }, [textWriter('Submit')]),
    ]),
  ])
})

// ── Build a reactor-bin request frame ──────────────────────────────────

function buildReactorBinFrame(path, reqId, body) {
  const pathBuf = Buffer.from(path, 'utf-8')
  const reqIdBuf = Buffer.from(reqId, 'utf-8')
  const bodyBuf = body ? Buffer.from(body, 'utf-8') : Buffer.alloc(0)
  const parts = [
    Buffer.from([0x52, 0x01, 0x03]), // FRAME_REQUEST, GET, REACTOR_BIN
    encodeVarint(pathBuf.length), pathBuf,
    encodeVarint(reqIdBuf.length), reqIdBuf,
    encodeVarint(0), // queryN = 0
    encodeVarint(bodyBuf.length), bodyBuf,
  ]
  return Buffer.concat(parts)
}

// ── Stage-by-stage profiling ──────────────────────────────────────────

const N = 10000
const WARMUP = 500

function bench(name, fn) {
  for (let i = 0; i < WARMUP; i++) fn()
  const start = process.hrtime.bigint()
  for (let i = 0; i < N; i++) fn()
  const elapsed = Number(process.hrtime.bigint() - start) / 1e6
  const usPerOp = (elapsed / N * 1000).toFixed(2)
  const opsPerS = (N / (elapsed / 1000)).toFixed(0)
  console.log(`  ${name}: ${usPerOp} µs/op  (${opsPerS} ops/s)`)
}

console.log('═'.repeat(70))
console.log('  JS Hot Path Profiling — Per-Request Stage Breakdown')
console.log('═'.repeat(70))

// Stage 1: Frame decode
const frameBuf = buildReactorBinFrame('/api/ping', 'req_001')
const htmlFrameBuf = buildReactorBinFrame('/html/dashboard', 'req_002')

console.log('\n── Stage 1: Frame Decode ──')
bench('decodeRequestFrameReactorBin (ping)', () => {
  decodeRequestFrameReactorBin(frameBuf)
})
bench('decodeRequestFrameReactorBin (dashboard)', () => {
  decodeRequestFrameReactorBin(htmlFrameBuf)
})

// Stage 2: Dispatch
const wsEvent = {
  type: 'request:ws',
  timestamp: Date.now(),
  source: 'ws-bridge',
  data: { method: 'GET', url: '/api/ping', path: '/api/ping', query: {}, headers: {}, params: {}, body: undefined },
}
const wsEventHtml = {
  type: 'request:ws',
  timestamp: Date.now(),
  source: 'ws-bridge',
  data: { method: 'GET', url: '/html/dashboard', path: '/html/dashboard', query: {}, headers: {}, params: {}, body: undefined },
}

console.log('\n── Stage 2: Dispatch (center.dispatchSync) ──')
bench('dispatchSync (direct writer /api/ping)', () => {
  center.dispatchSync(wsEvent)
})
bench('dispatchSync (JSX /html/dashboard)', () => {
  center.dispatchSync(wsEventHtml)
})

// Stage 3: Writer execute (HTML rendering)
console.log('\n── Stage 3: Writer Execute (HTML rendering) ──')
const writers = center.dispatchSync(wsEventHtml)
const writer = writers.find(Boolean)
bench('executeWriterAsync (cached dashboard)', () => {
  executeWriterAsync(writer, wsEventHtml.data)
})

// Stage 4: Response encode
const responseFrame = {
  type: 'response',
  requestId: 'req_001',
  status: 200,
  body: '{"pong":true}',
}
const htmlResponse = {
  type: 'response',
  requestId: 'req_002',
  status: 200,
  body: '<div class="dashboard"><h1>Dashboard</h1>...</div>',
}

console.log('\n── Stage 4: Response Encode ──')
bench('encodeResponseFrameReactorBin (JSON)', () => {
  encodeResponseFrameReactorBin(responseFrame)
})
bench('encodeResponseFrameReactorBin (HTML)', () => {
  encodeResponseFrameReactorBin(htmlResponse)
})

// ── Micro-op profiling ────────────────────────────────────────────────

console.log('\n── Micro-ops ──')
bench('escapeHtml (no special chars)', () => {
  escapeHtml('Hello World 12345')
})
bench('escapeHtml (with special chars)', () => {
  escapeHtml('<div class="test">&"hello"\'</div>')
})
bench('renderAttrs (3 attrs)', () => {
  renderAttrs({ className: 'foo', id: 'bar', 'data-x': '123' })
})
bench('renderAttrs (empty)', () => {
  renderAttrs({})
})
bench('encodeVarint (small)', () => {
  encodeVarint(42)
})
bench('encodeVarint (large)', () => {
  encodeVarint(16384)
})

// ── Schema-aware codec profiling ──────────────────────────────────────

const reg = new BinSchemaRegistry()
const userSchema = {
  type: 'struct',
  fields: [
    { name: 'id', type: { prim: 'u32' } },
    { name: 'name', type: { prim: 'string' } },
    { name: 'email', type: { prim: 'string' } },
    { name: 'active', type: { prim: 'bool' } },
    { name: 'score', type: { prim: 'f64' } },
    { name: 'role', type: { prim: 'string' } },
    { name: 'createdAt', type: { prim: 'u64' } },
    { name: 'updatedAt', type: { prim: 'u64' } },
  ]
}
const userValue = {
  id: 42, name: 'John Doe', email: 'john@example.com',
  active: true, score: 95.5, role: 'admin',
  createdAt: 1714400000000, updatedAt: 1714400000000,
}

console.log('\n── Schema-Aware Binary Codec (8-field struct) ──')
bench('binEncode (8-field struct)', () => {
  binEncode(userValue, userSchema, reg)
})
const encodedBuf = binEncode(userValue, userSchema, reg)
bench('binDecode (8-field struct)', () => {
  binDecode(encodedBuf, 0, userSchema, reg)
})

// Large array schema
const arraySchema = { type: 'array', item: userSchema }
const arrayValue = Array.from({ length: 100 }, (_, i) => ({
  id: i, name: `User ${i}`, email: `user${i}@example.com`,
  active: i % 2 === 0, score: Math.random() * 100, role: 'user',
  createdAt: Date.now(), updatedAt: Date.now(),
}))

console.log('\n── Schema-Aware Binary Codec (100-element array of 8-field structs) ──')
bench('binEncode (100x8 struct)', () => {
  binEncode(arrayValue, arraySchema, reg)
})
const arrayBuf = binEncode(arrayValue, arraySchema, reg)
bench('binDecode (100x8 struct)', () => {
  binDecode(arrayBuf, 0, arraySchema, reg)
})

// ── Full pipeline profiling ────────────────────────────────────────────

console.log('\n── Full Pipeline (frame decode → dispatch → execute → response encode) ──')
bench('Full pipeline (direct writer ping)', () => {
  const frame = decodeRequestFrameReactorBin(frameBuf)
  const evt = { type: 'request:ws', timestamp: Date.now(), source: 'ws-bridge', data: frame }
  const ws = center.dispatchSync(evt)
  const w = ws.find(Boolean)
  const result = executeWriterAsync(w, frame)
  const resp = { type: 'response', requestId: frame.requestId, status: 200, body: result.json !== undefined ? JSON.stringify(result.json) : result.html }
  encodeResponseFrameReactorBin(resp)
})
bench('Full pipeline (JSX dashboard)', () => {
  const frame = decodeRequestFrameReactorBin(htmlFrameBuf)
  const evt = { type: 'request:ws', timestamp: Date.now(), source: 'ws-bridge', data: frame }
  const ws = center.dispatchSync(evt)
  const w = ws.find(Boolean)
  const result = executeWriterAsync(w, frame)
  const resp = { type: 'response', requestId: frame.requestId, status: 200, body: result.html }
  encodeResponseFrameReactorBin(resp)
})

console.log('\n' + '═'.repeat(70))
console.log('  Profiling complete')
console.log('═'.repeat(70))
