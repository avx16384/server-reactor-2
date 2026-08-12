/**
 * Benchmark: TaskQueue (Rust thread pool) vs Node.js worker_threads
 *
 * The user's goal: replace Node.js worker_threads with Rust-managed pool.
 * Key question: does Rust thread pool + shared DashMap beat Node's
 * structured clone serialization overhead?
 *
 * Test pattern: submit N CPU-bound tasks, collect results.
 * - Node worker_threads: serialize task → postMessage → worker executes → postMessage back → deserialize
 * - Rust TaskQueue: one FFI call with task data → Rust processes on thread → Promise resolves
 */

const { Worker, isMainThread, parentPort, workerData } = require('worker_threads')
const native = require('./server-reactor-native.linux-x64-gnu.node')
const { serializeToWTB } = require('./wrapper.js')

// ── Mock writer tree ────────────────────────────────────────────────

const SYM_TEXT = Symbol.for('reactor.text')
const SYM_HTMLELE = Symbol.for('reactor.htmlele')
const SYM_SEQ = Symbol.for('reactor.seq')

function textNode(content) { return { _kindSym: SYM_TEXT, content } }
function htmlEle(tag, attrs, children) { return { _kindSym: SYM_HTMLELE, tag, attrs: attrs || {}, children: children || [] } }

function mediumTree(idx) {
  const items = []
  for (let i = 0; i < 20; i++) {
    items.push(htmlEle('li', { className: 'item' }, [
      htmlEle('a', { href: `/item/${i}`, id: `link-${i}` }, [textNode(`Item ${i}`)]),
    ]))
  }
  return htmlEle('div', { className: `dashboard-${idx}` }, [
    htmlEle('header', { className: 'header' }, [
      htmlEle('h1', {}, [textNode('Dashboard')]),
    ]),
    htmlEle('main', { className: 'content' }, [
      htmlEle('ul', { className: 'item-list' }, items),
    ]),
    htmlEle('footer', {}, [textNode('© 2026')]),
  ])
}

// ── JS rendering (for worker thread) ────────────────────────────────

const SELF_CLOSING = new Set(['area','base','br','col','embed','hr','img','input','link','meta','param','source','track','wbr'])

function escapeHtmlJS(s) {
  if (!/[&<>"']/.test(s)) return s
  return s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;')
}

function renderAttrsJS(attrs) {
  if (!attrs) return ''
  let result = ''
  for (const key in attrs) {
    if (!Object.prototype.hasOwnProperty.call(attrs, key)) continue
    const value = attrs[key]
    if (value === null || value === undefined || value === false) continue
    if (key === 'children' || key === 'key' || key === 'dangerouslySetInnerHTML') continue
    const attrName = key === 'className' ? 'class' : key
    if (value === true) { result += ` ${attrName}` }
    else if (typeof value === 'string') { result += ` ${attrName}="${escapeHtmlJS(value)}"` }
    else if (typeof value === 'number') { result += ` ${attrName}="${escapeHtmlJS(String(value))}"` }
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

// ── Worker thread code ───────────────────────────────────────────────

const WORKER_CODE = `
const { parentPort } = require('worker_threads')

const SELF_CLOSING = new Set(['area','base','br','col','embed','hr','img','input','link','meta','param','source','track','wbr'])

function escapeHtmlJS(s) {
  if (!/[&<>"']/.test(s)) return s
  return s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;')
}

function renderAttrsJS(attrs) {
  if (!attrs) return ''
  let result = ''
  for (const key in attrs) {
    if (!Object.prototype.hasOwnProperty.call(attrs, key)) continue
    const value = attrs[key]
    if (value === null || value === undefined || value === false) continue
    if (key === 'children' || key === 'key' || key === 'dangerouslySetInnerHTML') continue
    const attrName = key === 'className' ? 'class' : key
    if (value === true) { result += ' ' + attrName }
    else if (typeof value === 'string') { result += ' ' + attrName + '="' + escapeHtmlJS(value) + '"' }
    else if (typeof value === 'number') { result += ' ' + attrName + '="' + escapeHtmlJS(String(value)) + '"' }
  }
  return result
}

function renderNodeJS(node) {
  if (node === null || node === undefined || node === false) return ''
  const ks = node._kindSym
  if (ks === Symbol.for('reactor.text')) return escapeHtmlJS(node.content)
  if (ks === Symbol.for('reactor.htmlele')) {
    const attrStr = renderAttrsJS(node.attrs)
    if (SELF_CLOSING.has(node.tag)) return '<' + node.tag + attrStr + ' />'
    const children = (node.children || []).map(c => renderNodeJS(c)).join('')
    return '<' + node.tag + attrStr + '>' + children + '</' + node.tag + '>'
  }
  if (ks === Symbol.for('reactor.seq')) return (node.children || []).map(c => renderNodeJS(c)).join('')
  return ''
}

parentPort.on('message', (tasks) => {
  const results = tasks.map(t => renderNodeJS(t))
  parentPort.postMessage(results)
})
`

// ── Benchmark: Main thread ──────────────────────────────────────────

async function benchMain() {
  console.log('=== TaskQueue vs worker_threads Benchmark ===\n')

  const N_TASKS = [1, 5, 10, 20, 50]
  const ITERATIONS = 100

  for (const N of N_TASKS) {
    console.log(`--- ${N} parallel tasks ---`)

    // Generate tasks
    const trees = []
    for (let i = 0; i < N; i++) trees.push(mediumTree(i))

    // 1. JS main thread (sequential)
    {
      const start = performance.now()
      for (let iter = 0; iter < ITERATIONS; iter++) {
        for (const tree of trees) renderNodeJS(tree)
      }
      const elapsed = performance.now() - start
      const usPerBatch = (elapsed * 1000) / ITERATIONS
      console.log(`  JS main (seq):   ${usPerBatch.toFixed(1)} µs/batch (${(usPerBatch/N).toFixed(1)} µs/task)`)
    }

    // 2. Rust TaskQueue (batch render via single FFI)
    {
      const wtbs = trees.map(t => serializeToWTB(t))
      const start = performance.now()
      for (let iter = 0; iter < ITERATIONS; iter++) {
        native.batchRender(wtbs)
      }
      const elapsed = performance.now() - start
      const usPerBatch = (elapsed * 1000) / ITERATIONS
      console.log(`  Rust batchRender: ${usPerBatch.toFixed(1)} µs/batch (${(usPerBatch/N).toFixed(1)} µs/task)`)
    }

    // 3. Rust TaskQueue async (batch render via Promise)
    {
      const wtbs = trees.map(t => serializeToWTB(t))
      const tq = new native.TaskQueue()
      const start = performance.now()
      for (let iter = 0; iter < ITERATIONS; iter++) {
        await tq.submitBatchRender(wtbs)
      }
      const elapsed = performance.now() - start
      const usPerBatch = (elapsed * 1000) / ITERATIONS
      console.log(`  Rust TaskQueue:  ${usPerBatch.toFixed(1)} µs/batch (${(usPerBatch/N).toFixed(1)} µs/task)`)
    }

    // 4. Node.js worker_threads
    if (N >= 5) {
      const workers = []
      const numWorkers = Math.min(N, 4)
      for (let i = 0; i < numWorkers; i++) {
        const w = new Worker(WORKER_CODE, { eval: true })
        workers.push(w)
      }

      // Warmup
      for (const w of workers) {
        w.postMessage([trees[0]])
        await new Promise(r => w.once('message', r))
      }

      const start = performance.now()
      for (let iter = 0; iter < ITERATIONS; iter++) {
        const promises = []
        for (let i = 0; i < N; i++) {
          const w = workers[i % numWorkers]
          const taskIdx = i
          promises.push(new Promise(resolve => {
            w.once('message', resolve)
            w.postMessage([trees[taskIdx]])
          }))
        }
        await Promise.all(promises)
      }
      const elapsed = performance.now() - start
      const usPerBatch = (elapsed * 1000) / ITERATIONS
      console.log(`  Node workers:    ${usPerBatch.toFixed(1)} µs/batch (${(usPerBatch/N).toFixed(1)} µs/task)`)

      for (const w of workers) w.terminate()
    }

    console.log()
  }

  // ── SharedState concurrent benchmark ──────────────────────────────
  console.log('--- SharedState concurrent access ---')

  const ss = new native.SharedState()
  const tq = new native.TaskQueue(ss)

  // Pre-populate
  for (let i = 0; i < 100; i++) ss.setString(`key-${i}`, `value-${i}`)

  // Read 100 keys via SharedState
  {
    const start = performance.now()
    for (let iter = 0; iter < 1000; iter++) {
      for (let i = 0; i < 100; i++) ss.getString(`key-${i}`)
    }
    const elapsed = performance.now() - start
    console.log(`  SharedState get ×100: ${((elapsed * 1000) / 1000).toFixed(1)} µs/batch`)
  }

  // Read 100 keys via JS Map
  {
    const map = new Map()
    for (let i = 0; i < 100; i++) map.set(`key-${i}`, `value-${i}`)
    const start = performance.now()
    for (let iter = 0; iter < 1000; iter++) {
      for (let i = 0; i < 100; i++) map.get(`key-${i}`)
    }
    const elapsed = performance.now() - start
    console.log(`  JS Map get ×100:     ${((elapsed * 1000) / 1000).toFixed(1)} µs/batch`)
  }

  console.log('\n=== Summary ===')
  console.log('If Rust TaskQueue is SLOWER than JS main thread, the native addon provides no benefit.')
  console.log('The Reactor already has L2/L3 template caching making execute() nearly free.')
  console.log('Node.js worker_threads have structured clone overhead but can parallelize across cores.')
}

benchMain().catch(console.error)
