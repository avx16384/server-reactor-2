/**
 * Benchmark: Rust template-driven rendering vs JS executeToString
 *
 * Architecture:
 *   Cold:  JS writer tree → WTB → Rust compileTemplate → cache → templateId
 *   Warm:  JS calls renderTemplate(templateId, slotValues) → Rust fills slots → HTML
 *
 * The key question: does amortizing FFI across the full pipeline help?
 * Previous benchmark: per-call FFI overhead ~1µs killed small ops.
 * Template approach: 1 FFI call per request (renderTemplate), not per-node.
 */

const native = require('./server-reactor-native.linux-x64-gnu.node')

// ── JS Rendering (baseline) ─────────────────────────────────────────

function escapeHtmlJS(s) {
  return s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
}

const SELF_CLOSING_JS = new Set(['area','base','br','col','embed','hr','img','input','link','meta','param','source','track','wbr'])

function renderAttrsJS(attrs) {
  let out = ''
  for (const [key, val] of Object.entries(attrs)) {
    if (key === 'children' || key === 'key' || key === 'dangerouslySetInnerHTML') continue
    if (key.startsWith('on') && typeof val !== 'string') continue
    const name = key === 'className' ? 'class' : key === 'charSet' ? 'charset' : key === 'htmlFor' ? 'for' : key
    if (val === true) { out += ` ${name}`; continue }
    if (val === false || val == null) continue
    if (key === 'style' && typeof val === 'object') {
      out += ` style="${escapeHtmlJS(Object.entries(val).map(([k, v]) => `${k.replace(/[A-Z]/g, m => '-' + m.toLowerCase())}:${v}`).join(';'))}"`
      continue
    }
    out += ` ${name}="${escapeHtmlJS(String(val))}"`
  }
  return out
}

function renderNodeJS(node) {
  if (node == null || node === false) return ''
  if (typeof node === 'string') return escapeHtmlJS(node)
  if (typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(renderNodeJS).join('')
  if (node.type === 'text') return escapeHtmlJS(node.content)
  if (node.type === 'static') return node.html
  if (node.type === 'htmlele') {
    const tag = node.tag
    const attrs = renderAttrsJS(node.attrs || {})
    if (node.attrs?.dangerouslySetInnerHTML) {
      return `<${tag}${attrs}>${node.attrs.dangerouslySetInnerHTML.__html || ''}</${tag}>`
    }
    if (SELF_CLOSING_JS.has(tag)) return `<${tag}${attrs} />`
    const children = (node.children || []).map(renderNodeJS).join('')
    return `<${tag}${attrs}>${children}</${tag}>`
  }
  if (node.type === 'seq') return (node.children || []).map(renderNodeJS).join('')
  return ''
}

// ── WTB Serializer ───────────────────────────────────────────────────

function writeVarint(val) {
  const bytes = []
  let v = val >>> 0
  do { let b = v & 0x7F; v >>>= 7; if (v > 0) b |= 0x80; bytes.push(b) } while (v > 0)
  return Buffer.from(bytes)
}

function writeString(s) {
  const b = Buffer.from(s, 'utf8')
  return Buffer.concat([writeVarint(b.length), b])
}

function writeF64(n) {
  const buf = Buffer.alloc(8)
  buf.writeDoubleBE(n, 0)
  return buf
}

const WTB_MAGIC = 0x57544231
const KIND_TEXT = 0x01, KIND_STATIC = 0x02, KIND_HTMLELE = 0x03, KIND_SEQ = 0x04
const ATTR_STRING = 0, ATTR_BOOL_TRUE = 1, ATTR_BOOL_FALSE = 2, ATTR_NUMBER = 3, ATTR_OBJECT = 4, ATTR_STYLE = 5

function serializeToWTB(rootNode) {
  const nodes = []
  const indexMap = new Map()

  function visit(node) {
    if (node == null || node === false) {
      const idx = nodes.length
      nodes.push({ kind: 0x0B }) // KIND_NULL
      indexMap.set(node, idx)
      return idx
    }
    if (indexMap.has(node)) return indexMap.get(node)

    const idx = nodes.length

    if (typeof node === 'string') {
      nodes.push({ kind: KIND_TEXT, content: node })
    } else if (typeof node === 'number') {
      nodes.push({ kind: KIND_TEXT, content: String(node) })
    } else if (Array.isArray(node)) {
      // Reserve slot, then visit children
      nodes.push(null)
      const childIndices = node.map(visit)
      nodes[idx] = { kind: KIND_SEQ, children: childIndices }
    } else if (node.type === 'htmlele') {
      nodes.push(null)
      const childIndices = (node.children || []).map(visit)
      const attrs = node.attrs || {}
      const attrEntries = Object.entries(attrs).filter(([k]) => k !== 'children' && k !== 'key')
      nodes[idx] = { kind: KIND_HTMLELE, tag: node.tag, attrs: attrEntries, children: childIndices }
    } else if (node.type === 'text') {
      nodes.push({ kind: KIND_TEXT, content: node.content })
    } else if (node.type === 'static') {
      nodes.push({ kind: KIND_STATIC, html: node.html })
    } else if (node.type === 'seq') {
      nodes.push(null)
      const childIndices = (node.children || []).map(visit)
      nodes[idx] = { kind: KIND_SEQ, children: childIndices }
    } else {
      nodes.push({ kind: 0x0B })
    }

    indexMap.set(node, idx)
    return idx
  }

  const rootIdx = visit(rootNode)

  const parts = []
  const header = Buffer.alloc(4)
  header.writeUInt32BE(WTB_MAGIC, 0)
  parts.push(header, writeVarint(nodes.length))

  for (const node of nodes) {
    if (!node || node.kind === 0x0B) {
      parts.push(Buffer.from([0x0B]))
      continue
    }
    switch (node.kind) {
      case KIND_TEXT:
        parts.push(Buffer.from([KIND_TEXT]), writeString(node.content))
        break
      case KIND_STATIC:
        parts.push(Buffer.from([KIND_STATIC]), writeString(node.html))
        break
      case KIND_HTMLELE:
        parts.push(Buffer.from([KIND_HTMLELE]), writeString(node.tag))
        // Attrs
        const attrs = node.attrs || []
        parts.push(writeVarint(attrs.length))
        for (const [key, val] of attrs) {
          parts.push(writeString(key))
          if (val === true) { parts.push(Buffer.from([ATTR_BOOL_TRUE])) }
          else if (val === false) { parts.push(Buffer.from([ATTR_BOOL_FALSE])) }
          else if (typeof val === 'number') { parts.push(Buffer.from([ATTR_NUMBER]), writeF64(val)) }
          else if (key === 'style' && typeof val === 'object') {
            parts.push(Buffer.from([ATTR_STYLE]), writeString(JSON.stringify(val)))
          }
          else if (typeof val === 'object') {
            parts.push(Buffer.from([ATTR_OBJECT]), writeString(JSON.stringify(val)))
          }
          else { parts.push(Buffer.from([ATTR_STRING]), writeString(String(val))) }
        }
        // Children
        const children = node.children || []
        parts.push(writeVarint(children.length))
        for (const ci of children) parts.push(writeVarint(ci))
        break
      case KIND_SEQ:
        parts.push(Buffer.from([KIND_SEQ]))
        parts.push(writeVarint(node.children.length))
        for (const ci of node.children) parts.push(writeVarint(ci))
        break
    }
  }

  return Buffer.concat(parts)
}

// ── Test Trees ────────────────────────────────────────────────────────

// Simple: <div class="container"><h1>Title</h1><p>Content here</p></div>
function makeSimpleTree() {
  return {
    type: 'htmlele', tag: 'div',
    attrs: { className: 'container' },
    children: [
      { type: 'htmlele', tag: 'h1', children: ['Title'] },
      { type: 'htmlele', tag: 'p', children: ['Content here'] },
    ]
  }
}

// Dashboard: realistic multi-level HTML
function makeDashboardTree() {
  return {
    type: 'htmlele', tag: 'html',
    children: [
      {
        type: 'htmlele', tag: 'head',
        children: [
          { type: 'htmlele', tag: 'title', children: ['Dashboard'] },
          { type: 'htmlele', tag: 'link', attrs: { rel: 'stylesheet', href: '/style.css' } },
        ]
      },
      {
        type: 'htmlele', tag: 'body',
        attrs: { className: 'dashboard' },
        children: [
          { type: 'htmlele', tag: 'h1', children: ['Dashboard'] },
          {
            type: 'htmlele', tag: 'div', attrs: { className: 'metrics' },
            children: [
              { type: 'htmlele', tag: 'div', attrs: { className: 'metric' }, children: [
                { type: 'htmlele', tag: 'span', attrs: { className: 'value' }, children: ['1,234'] },
                { type: 'htmlele', tag: 'span', attrs: { className: 'label' }, children: ['Users'] },
              ]},
              { type: 'htmlele', tag: 'div', attrs: { className: 'metric' }, children: [
                { type: 'htmlele', tag: 'span', attrs: { className: 'value' }, children: ['$56,789'] },
                { type: 'htmlele', tag: 'span', attrs: { className: 'label' }, children: ['Revenue'] },
              ]},
            ]
          },
          {
            type: 'htmlele', tag: 'table',
            children: [
              { type: 'htmlele', tag: 'thead', children: [
                { type: 'htmlele', tag: 'tr', children: [
                  { type: 'htmlele', tag: 'th', children: ['ID'] },
                  { type: 'htmlele', tag: 'th', children: ['Name'] },
                  { type: 'htmlele', tag: 'th', children: ['Status'] },
                ]}
              ]},
              { type: 'htmlele', tag: 'tbody', children: [
                { type: 'htmlele', tag: 'tr', children: [
                  { type: 'htmlele', tag: 'td', children: ['1'] },
                  { type: 'htmlele', tag: 'td', children: ['Alice'] },
                  { type: 'htmlele', tag: 'td', children: ['Active'] },
                ]},
                { type: 'htmlele', tag: 'tr', children: [
                  { type: 'htmlele', tag: 'td', children: ['2'] },
                  { type: 'htmlele', tag: 'td', children: ['Bob'] },
                  { type: 'htmlele', tag: 'td', children: ['Inactive'] },
                ]},
              ]},
            ]
          },
        ]
      }
    ]
  }
}

// Large: 100-row table
function makeLargeTree(rows = 100) {
  const headerRow = {
    type: 'htmlele', tag: 'tr',
    children: ['ID', 'Name', 'Email', 'Role', 'Status'].map(h =>
      ({ type: 'htmlele', tag: 'th', children: [h] })
    )
  }
  const dataRows = Array.from({ length: rows }, (_, i) => ({
    type: 'htmlele', tag: 'tr',
    children: [
      String(i + 1), `User ${i + 1}`, `user${i + 1}@example.com`,
      i % 3 === 0 ? 'admin' : 'user', i % 5 === 0 ? 'Inactive' : 'Active'
    ].map(v => ({ type: 'htmlele', tag: 'td', children: [v] }))
  }))

  return {
    type: 'htmlele', tag: 'div', attrs: { className: 'data-table' },
    children: [
      { type: 'htmlele', tag: 'h2', children: ['Users'] },
      { type: 'htmlele', tag: 'table', children: [
        { type: 'htmlele', tag: 'thead', children: [headerRow] },
        { type: 'htmlele', tag: 'tbody', children: dataRows },
      ]},
    ]
  }
}

// ── Benchmark Runner ─────────────────────────────────────────────────

function bench(name, fn, iterations = 100000) {
  // Warmup
  for (let i = 0; i < 1000; i++) fn()

  const start = performance.now()
  for (let i = 0; i < iterations; i++) fn()
  const elapsed = performance.now() - start

  const ops = iterations / (elapsed / 1000)
  const usPerOp = elapsed * 1000 / iterations
  console.log(`  ${name}: ${ops.toFixed(0)} ops/s (${usPerOp.toFixed(2)} µs/op)`)
  return { name, ops, usPerOp }
}

// ── Run Benchmarks ───────────────────────────────────────────────────

console.log('═══ Reactor Native: Template-Driven Rendering Benchmark ═══\n')

const rt = new native.ReactorRuntime()

// Test trees
const trees = [
  { name: 'Simple', tree: makeSimpleTree() },
  { name: 'Dashboard', tree: makeDashboardTree() },
  { name: 'Large (100 rows)', tree: makeLargeTree(100) },
  { name: 'XL (500 rows)', tree: makeLargeTree(500) },
]

for (const { name, tree } of trees) {
  console.log(`\n── ${name} ──`)

  // 1. JS direct render (baseline)
  const jsHtml = renderNodeJS(tree)
  console.log(`  JS HTML length: ${jsHtml.length}`)

  // 2. Serialize to WTB
  const wtb = serializeToWTB(tree)
  console.log(`  WTB size: ${wtb.length} bytes`)

  // 3. Rust direct render (cold, no template cache)
  const rustHtml = rt.renderTree(wtb)
  console.log(`  Rust HTML length: ${rustHtml?.length || 0}, match: ${jsHtml === rustHtml}`)

  // 4. Compile template (one-time cost)
  const compileStart = performance.now()
  const templateId = rt.compileTemplate(wtb)
  const compileTime = performance.now() - compileStart
  const info = rt.getTemplateInfo(templateId)
  console.log(`  Compile: ${compileTime.toFixed(2)} ms, slots: ${info.slotCount}`)

  // 5. Template render with slot values
  // For now, slots are text content — we need to extract them from the tree
  // In real usage, JS would provide slot values from dynamic state
  const slotValues = Array.from({ length: info.slotCount }, (_, i) => `slot${i}`)

  const templateHtml = rt.renderTemplate(templateId, slotValues)
  console.log(`  Template HTML length: ${templateHtml?.length || 0}`)

  // Benchmarks
  console.log(`\n  Benchmark (100K iterations):`)

  // JS render
  bench('JS renderNode', () => renderNodeJS(tree))

  // Rust direct render (parse WTB + render every time)
  bench('Rust renderTree (parse+render)', () => rt.renderTree(wtb))

  // Rust template render (FAST PATH - just interpolation)
  bench('Rust renderTemplate (fast path)', () => rt.renderTemplate(templateId, slotValues))

  // JS with template cache (simulated — pre-built string with replace)
  const tmplStr = rt.renderTemplate(templateId, slotValues) // get template structure
  // Simulate JS template interpolation
  bench('JS string interpolation (simulated)', () => {
    let s = tmplStr
    // No-op — JS template cache would be similar to Rust template
    return s
  })
}

// ── EscapeHtml Benchmark ─────────────────────────────────────────────

console.log('\n── escapeHtml ──')
const testStr = '<div class="test">Hello & "World" \'foo\'</div>'
bench('JS escapeHtml', () => escapeHtmlJS(testStr))
bench('Rust escapeHtml', () => native.escapeHtmlStr(testStr))
bench('Rust batchEscapeHtml (100)', () => native.batchEscapeHtml(Array.from({ length: 100 }, () => testStr)))

// ── Route Registry (Radix Tree) ──────────────────────────────────────

console.log('\n── Route Registry (Radix Tree) ──')
const routeRt = new native.ReactorRuntime()

// Register routes with various patterns
routeRt.registerRoute('/', 1)
routeRt.registerRoute('/api/users', 10)
routeRt.registerRoute('/api/users/:id', 11)
routeRt.registerRoute('/api/users/:id/posts', 12)
routeRt.registerRoute('/api/:type/:id', 20)
routeRt.registerRoute('/files/*path', 30)
routeRt.registerRoute('/static/*rest', 40)

// Test matching
console.log('  Route matching tests:')

let m = routeRt.matchRoute('GET', '/')
console.log(`    / → tid=${m?.templateId} params=${m?.paramsJson}  ${m?.templateId === 1 && m?.paramsJson === '{}' ? '✓' : '✗'}`)

m = routeRt.matchRoute('GET', '/api/users')
console.log(`    /api/users → tid=${m?.templateId} params=${m?.paramsJson}  ${m?.templateId === 10 && m?.paramsJson === '{}' ? '✓' : '✗'}`)

m = routeRt.matchRoute('GET', '/api/users/42')
console.log(`    /api/users/42 → tid=${m?.templateId} params=${m?.paramsJson}  ${m?.templateId === 11 && m?.paramsJson === '{"id":"42"}' ? '✓' : '✗'}`)

m = routeRt.matchRoute('GET', '/api/users/42/posts')
console.log(`    /api/users/42/posts → tid=${m?.templateId} params=${m?.paramsJson}  ${m?.templateId === 12 && m?.paramsJson === '{"id":"42"}' ? '✓' : '✗'}`)

m = routeRt.matchRoute('GET', '/api/posts/99')
console.log(`    /api/posts/99 → tid=${m?.templateId} params=${m?.paramsJson}  ${m?.templateId === 20 && m?.paramsJson === '{"type":"posts","id":"99"}' ? '✓' : '✗'}`)

m = routeRt.matchRoute('GET', '/files/docs/readme.txt')
console.log(`    /files/docs/readme.txt → tid=${m?.templateId} params=${m?.paramsJson}  ${m?.templateId === 30 && m?.paramsJson === '{"path":"docs/readme.txt"}' ? '✓' : '✗'}`)

m = routeRt.matchRoute('GET', '/nonexistent')
console.log(`    /nonexistent → ${m === null ? 'null ✓' : `tid=${m.templateId} ✗`}`)

// Static takes priority over param
routeRt.registerRoute('/api/users/me', 13)
m = routeRt.matchRoute('GET', '/api/users/me')
console.log(`    /api/users/me → tid=${m?.templateId}  ${m?.templateId === 13 ? '✓ (static > param)' : '✗'}`)

m = routeRt.matchRoute('GET', '/api/users/other')
console.log(`    /api/users/other → tid=${m?.templateId}  ${m?.templateId === 11 ? '✓ (param fallback)' : '✗'}`)

// Benchmark route matching
console.log('\n  Route matching benchmarks (1M iterations):')
bench('Rust matchRoute (static /)', () => routeRt.matchRoute('GET', '/'))
bench('Rust matchRoute (1 param)', () => routeRt.matchRoute('GET', '/api/users/42'))
bench('Rust matchRoute (2 params)', () => routeRt.matchRoute('GET', '/api/posts/99'))
bench('Rust matchRoute (wildcard)', () => routeRt.matchRoute('GET', '/files/docs/readme.txt'))
bench('Rust matchRoute (miss)', () => routeRt.matchRoute('GET', '/nonexistent'))

// JS baseline: simple Map lookup
const jsRoutes = new Map()
jsRoutes.set('/', 1)
jsRoutes.set('/api/users', 10)
jsRoutes.set('/api/users/:id', 11)
jsRoutes.set('/api/:type/:id', 20)
jsRoutes.set('/files/*path', 30)
bench('JS Map exact match', () => jsRoutes.get('/api/users'))

// ── SharedState vs JS Map ────────────────────────────────────────────

console.log('\n── SharedState vs JS Map ──')
const ss = new native.SharedState()
const jsMap = new Map()

bench('JS Map set+get', () => { jsMap.set('key1', 'value1'); jsMap.get('key1') })
bench('Rust SharedState set+get', () => { ss.setString('key1', 'value1'); ss.getString('key1') })

console.log('\n═══ Done ═══')
