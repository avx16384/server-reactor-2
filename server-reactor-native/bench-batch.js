/**
 * Benchmark: Batch FFI vs Single FFI vs JS
 *
 * Tests whether batch operations amortize napi FFI overhead enough
 * to make Rust acceleration viable.
 */

const native = require('./server-reactor-native.linux-x64-gnu.node')
const { serializeToWTB } = require('./wrapper.js')

// ── JS reference implementations ────────────────────────────────────

function escapeHtmlJS(s) {
  if (!/[&<>"']/.test(s)) return s
  return s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;')
}

// ── Benchmark runner ────────────────────────────────────────────────

function bench(name, fn, iterations = 100000) {
  for (let i = 0; i < 1000; i++) fn()
  const start = performance.now()
  for (let i = 0; i < iterations; i++) fn()
  const elapsed = performance.now() - start
  const usPerOp = (elapsed * 1000) / iterations
  const opsPerSec = 1000000 / usPerOp
  return { name, usPerOp, opsPerSec }
}

function printResult(r) {
  console.log(`  ${r.name}: ${r.usPerOp.toFixed(2)} µs/op (${(r.opsPerSec/1000).toFixed(1)}K ops/s)`)
}

// ── Test data ────────────────────────────────────────────────────────

const testStrings = []
for (let i = 0; i < 100; i++) {
  testStrings.push(`<div class="item-${i}">hello & "world" ${i}</div>`)
}

// ── Batch escapeHtml benchmark ──────────────────────────────────────

console.log('=== Batch escapeHtml Benchmark ===\n')

const batchSizes = [1, 10, 50, 100]

for (const N of batchSizes) {
  console.log(`--- Batch size: ${N} ---`)
  const strs = testStrings.slice(0, N)

  // JS: one at a time
  const r1 = bench(`JS escape (×${N})`, () => { for (const s of strs) escapeHtmlJS(s) }, 10000)
  printResult(r1)

  // Native: one at a time (N individual FFI calls)
  const r2 = bench(`Native single (×${N})`, () => { for (const s of strs) native.escapeHtmlStr(s) }, 10000)
  printResult(r2)

  // Native: batch (1 FFI call for N strings)
  const r3 = bench(`Native batch (×${N})`, () => native.batchEscapeHtml(strs), 10000)
  printResult(r3)

  const jsTotal = r1.usPerOp
  const nativeSingle = r2.usPerOp
  const nativeBatch = r3.usPerOp

  console.log(`  → Batch vs JS: ${jsTotal > nativeBatch ? (jsTotal/nativeBatch).toFixed(1)+'x FASTER' : (nativeBatch/jsTotal).toFixed(1)+'x SLOWER'}`)
  console.log(`  → Batch vs Single: ${(nativeSingle/nativeBatch).toFixed(1)}x speedup from batching`)
  console.log(`  → Per-string cost: JS ${(jsTotal/N).toFixed(2)}µs, single ${(nativeSingle/N).toFixed(2)}µs, batch ${(nativeBatch/N).toFixed(2)}µs`)
  console.log()
}

// ── SharedState vs JS Map benchmark ─────────────────────────────────

console.log('=== SharedState vs JS Map ===\n')

const ss = new native.SharedState()
const jsMap = new Map()

// Write
const r1 = bench('JS Map set', () => { for (let i = 0; i < 100; i++) jsMap.set(`key-${i}`, `val-${i}`) }, 10000)
const r2 = bench('SharedState setString', () => { for (let i = 0; i < 100; i++) ss.setString(`key-${i}`, `val-${i}`) }, 10000)
printResult(r1)
printResult(r2)
console.log(`  → SharedState set: ${(r2.usPerOp/r1.usPerOp).toFixed(1)}x vs JS Map`)
console.log()

// Read
const r3 = bench('JS Map get', () => { for (let i = 0; i < 100; i++) jsMap.get(`key-${i}`) }, 10000)
const r4 = bench('SharedState getString', () => { for (let i = 0; i < 100; i++) ss.getString(`key-${i}`) }, 10000)
printResult(r3)
printResult(r4)
console.log(`  → SharedState get: ${(r4.usPerOp/r3.usPerOp).toFixed(1)}x vs JS Map`)
console.log()

// ── Summary ─────────────────────────────────────────────────────────

console.log('=== Summary ===')
console.log('Batch FFI amortizes napi overhead — larger batches = better per-item cost.')
console.log('SharedState is slower than JS Map due to FFI overhead per call.')
console.log('For SharedState to be useful, it needs batch get/set operations too.')
