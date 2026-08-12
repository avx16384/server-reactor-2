/**
 * Benchmark: server-reactor-native vs JS writer tree rendering
 *
 * Tests whether the Rust native addon actually provides performance improvement
 * over the existing JS template-cached rendering pipeline.
 *
 * Key question: does WTB serialization + FFI overhead + Rust render
 * beat JS execute() with L2/L3 template cache?
 */

const { renderTreeSync, serializeToWTB, ReactorRuntime, escapeHtmlStr, renderAttrsFromJson } = require('./wrapper.js')
const native = require('./server-reactor-native.linux-x64-gnu.node')

// ── Mock writer tree matching jsx-runtime structure ──────────────────

const SYM_TEXT = Symbol.for('reactor.text')
const SYM_HTMLELE = Symbol.for('reactor.htmlele')
const SYM_SEQ = Symbol.for('reactor.seq')
const SYM_STATIC = Symbol.for('reactor.static')

function textNode(content) {
  return { _kindSym: SYM_TEXT, content }
}

function htmlEle(tag, attrs, children) {
  return { _kindSym: SYM_HTMLELE, tag, attrs: attrs || {}, children: children || [] }
}

function seq(children) {
  return { _kindSym: SYM_SEQ, children }
}

// ── JS-side rendering (simulates jsx-runtime execute) ───────────────

const SELF_CLOSING = new Set(['area','base','br','col','embed','hr','img','input','link','meta','param','source','track','wbr'])

function escapeHtmlJS(s) {
  if (!/[&<>"']/.test(s)) return s
  return s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;')
}

function camelToKebabJS(s) {
  return s.replace(/([a-z])([A-Z])/g, '$1-$2').toLowerCase()
}

function renderAttrsJS(attrs) {
  if (!attrs) return ''
  let result = ''
  for (const key in attrs) {
    if (!Object.prototype.hasOwnProperty.call(attrs, key)) continue
    const value = attrs[key]
    if (value === null || value === undefined || value === false) continue
    if (key === 'children' || key === 'key' || key === 'dangerouslySetInnerHTML') continue
    if (key.charCodeAt(0) === 111 && key.charCodeAt(1) === 110 && typeof value === 'function') continue

    const attrName = key === 'className' ? 'class' : key === 'charSet' ? 'charset' : key === 'htmlFor' ? 'for' : key

    if (value === true) {
      result += ` ${attrName}`
    } else if (typeof value === 'string') {
      result += ` ${attrName}="${escapeHtmlJS(value)}"`
    } else if (typeof value === 'number') {
      result += ` ${attrName}="${escapeHtmlJS(String(value))}"`
    } else if (attrName === 'style' && typeof value === 'object') {
      const styleStr = Object.entries(value).map(([k,v]) => `${camelToKebabJS(k)}: ${v}`).join('; ')
      result += ` style="${escapeHtmlJS(styleStr)}"`
    } else if (typeof value === 'object') {
      result += ` ${attrName}="${escapeHtmlJS(JSON.stringify(value))}"`
    }
  }
  return result
}

function renderNodeJS(node) {
  if (node === null || node === undefined || node === false) return ''
  const ks = node._kindSym
  if (ks === SYM_TEXT) return escapeHtmlJS(node.content)
  if (ks === SYM_HTMLELE) {
    const attrStr = renderAttrsJS(node.attrs)
    if (SELF_CLOSING.has(node.tag)) return `<${node.tag}${attrStr} />`
    const children = (node.children || []).map(c => renderNodeJS(c)).join('')
    return `<${node.tag}${attrStr}>${children}</${node.tag}>`
  }
  if (ks === SYM_SEQ) return (node.children || []).map(c => renderNodeJS(c)).join('')
  return ''
}

// Simulate L3 static cache hit (the common case after warm-up)
function renderNodeJSCached(node) {
  if (node._staticHtml !== undefined) return node._staticHtml
  const html = renderNodeJS(node)
  node._staticHtml = html
  return html
}

// ── Test trees ──────────────────────────────────────────────────────

// Small tree: <div class="container"><span>hello</span> world</div>
function smallTree() {
  return htmlEle('div', { className: 'container' }, [
    htmlEle('span', {}, [textNode('hello')]),
    textNode(' world'),
  ])
}

// Medium tree: a dashboard-like page with ~50 elements
function mediumTree() {
  const items = []
  for (let i = 0; i < 20; i++) {
    items.push(htmlEle('li', { className: 'item' }, [
      htmlEle('a', { href: `/item/${i}`, id: `link-${i}` }, [textNode(`Item ${i}`)]),
    ]))
  }
  return htmlEle('div', { className: 'dashboard' }, [
    htmlEle('header', { className: 'header' }, [
      htmlEle('h1', {}, [textNode('Dashboard')]),
      htmlEle('nav', {}, [
        htmlEle('ul', { className: 'nav-list' }, items.slice(0, 5)),
      ]),
    ]),
    htmlEle('main', { className: 'content' }, [
      htmlEle('section', { className: 'stats' }, [
        htmlEle('div', { className: 'stat-card' }, [
          htmlEle('h3', {}, [textNode('Users')]),
          htmlEle('p', {}, [textNode('1,234')]),
        ]),
        htmlEle('div', { className: 'stat-card' }, [
          htmlEle('h3', {}, [textNode('Revenue')]),
          htmlEle('p', {}, [textNode('$56,789')]),
        ]),
        htmlEle('div', { className: 'stat-card' }, [
          htmlEle('h3', {}, [textNode('Orders')]),
          htmlEle('p', {}, [textNode('892')]),
        ]),
      ]),
      htmlEle('ul', { className: 'item-list' }, items),
    ]),
    htmlEle('footer', {}, [textNode('© 2026')]),
  ])
}

// Large tree: ~200 elements
function largeTree() {
  const rows = []
  for (let i = 0; i < 50; i++) {
    const cells = []
    for (let j = 0; j < 4; j++) {
      cells.push(htmlEle('td', { className: `col-${j}` }, [textNode(`R${i}C${j}`)]))
    }
    rows.push(htmlEle('tr', { className: i % 2 === 0 ? 'even' : 'odd' }, cells))
  }
  return htmlEle('div', { className: 'report' }, [
    htmlEle('h1', {}, [textNode('Monthly Report')]),
    htmlEle('table', { className: 'data-table' }, [
      htmlEle('thead', {}, [
        htmlEle('tr', {}, [
          htmlEle('th', {}, [textNode('Name')]),
          htmlEle('th', {}, [textNode('Value')]),
          htmlEle('th', {}, [textNode('Change')]),
          htmlEle('th', {}, [textNode('Status')]),
        ]),
      ]),
      htmlEle('tbody', {}, rows),
    ]),
  ])
}

// ── Benchmark runner ────────────────────────────────────────────────

function bench(name, fn, iterations = 100000) {
  // Warmup
  for (let i = 0; i < 1000; i++) fn()

  const start = performance.now()
  for (let i = 0; i < iterations; i++) fn()
  const elapsed = performance.now() - start

  const usPerOp = (elapsed * 1000) / iterations
  const opsPerSec = 1000000 / usPerOp
  return { name, usPerOp, opsPerSec, iterations }
}

function printResult(r) {
  console.log(`  ${r.name}: ${r.usPerOp.toFixed(2)} µs/op (${(r.opsPerSec/1000).toFixed(1)}K ops/s)`)
}

// ── Run benchmarks ──────────────────────────────────────────────────

console.log('=== server-reactor-native vs JS Rendering Benchmark ===\n')

for (const [treeName, treeFn] of [['Small', smallTree], ['Medium', mediumTree], ['Large', largeTree]]) {
  console.log(`--- ${treeName} Tree ---`)

  const tree = treeFn()

  // 1. JS render (no cache) — cold path
  const r1 = bench('JS render (cold)', () => renderNodeJS(tree))
  printResult(r1)

  // 2. JS render (L3 cache hit) — warm path, simulates template cache
  const cachedTree = treeFn()
  const r2 = bench('JS render (L3 cache)', () => renderNodeJSCached(cachedTree))
  printResult(r2)

  // 3. WTB serialize only
  const r3 = bench('WTB serialize', () => serializeToWTB(tree), 50000)
  printResult(r3)

  // 4. Native render (WTB serialize + FFI + Rust render)
  const r4 = bench('Native render (full)', () => renderTreeSync(tree), 50000)
  printResult(r4)

  // 5. Native render (pre-serialized WTB, just FFI + Rust parse + render)
  const wtb = serializeToWTB(tree)
  const r5 = bench('Native render (pre-WTB)', () => native.renderTreeSync(wtb), 50000)
  printResult(r5)

  // Comparison
  const jsCold = r1.usPerOp
  const jsCached = r2.usPerOp
  const nativeFull = r4.usPerOp
  const nativePreWTB = r5.usPerOp
  const serializeOnly = r3.usPerOp

  console.log(`  → Native full vs JS cold: ${jsCold/nativeFull > 1 ? jsCold/nativeFull : nativeFull/jsCold}x ${jsCold > nativeFull ? 'FASTER' : 'SLOWER'}`)
  console.log(`  → Native full vs JS cached: ${jsCached/nativeFull > 1 ? jsCached/nativeFull : nativeFull/jsCached}x ${jsCached > nativeFull ? 'FASTER' : 'SLOWER'}`)
  console.log(`  → Native pre-WTB vs JS cold: ${jsCold/nativePreWTB > 1 ? jsCold/nativePreWTB : nativePreWTB/jsCold}x ${jsCold > nativePreWTB ? 'FASTER' : 'SLOWER'}`)
  console.log(`  → Native pre-WTB vs JS cached: ${jsCached/nativePreWTB > 1 ? jsCached/nativePreWTB : nativePreWTB/jsCached}x ${jsCached > nativePreWTB ? 'FASTER' : 'SLOWER'}`)
  console.log(`  → WTB serialize overhead: ${serializeOnly.toFixed(2)} µs (${(serializeOnly/nativeFull*100).toFixed(0)}% of native full)`)
  console.log()
}

// ── Utility function benchmarks ─────────────────────────────────────

console.log('--- Utility Functions ---')

const testStr = '<div class="foo">hello & "world" \'test\'</div>'
const r1 = bench('JS escapeHtml', () => escapeHtmlJS(testStr))
const r2 = bench('Native escapeHtml', () => escapeHtmlStr(testStr))
printResult(r1)
printResult(r2)
console.log(`  → ${r1.usPerOp > r2.usPerOp ? 'Native' : 'JS'} wins: ${Math.max(r1.usPerOp, r2.usPerOp) / Math.min(r1.usPerOp, r2.usPerOp)}x`)

const attrsJson = JSON.stringify({ className: 'foo bar', id: 'test', style: { color: 'red', fontSize: '16px' }, 'data-x': 42 })
const r3 = bench('JS renderAttrs', () => renderAttrsJS(JSON.parse(attrsJson)))
const r4 = bench('Native renderAttrs', () => renderAttrsFromJson(attrsJson))
printResult(r3)
printResult(r4)
console.log(`  → ${r3.usPerOp > r4.usPerOp ? 'Native' : 'JS'} wins: ${Math.max(r3.usPerOp, r4.usPerOp) / Math.min(r3.usPerOp, r4.usPerOp)}x`)

console.log('\n=== Conclusion ===')
console.log('If native is SLOWER than JS (especially vs cached), the Rust addon provides no benefit.')
console.log('The Reactor already has L2/L3 template caching that makes execute() nearly free.')
