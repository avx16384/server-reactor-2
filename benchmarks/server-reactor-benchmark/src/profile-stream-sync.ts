/**
 * Sync vs Async StreamSource benchmark.
 * Measures the overhead difference between ISyncStreamSource and IAsyncStreamSource.
 */

import {
  buffer, string, streamWriter, executeWriterAsync,
  type WriterNode,
} from 'server-reactor'

const N = 10000

function timeNs(fn: () => void): number {
  const start = process.hrtime.bigint()
  fn()
  return Number(process.hrtime.bigint() - start)
}

function formatNs(ns: number): string {
  if (ns >= 1_000_000) return (ns / 1_000_000).toFixed(2) + 'ms'
  if (ns >= 1_000) return (ns / 1_000).toFixed(1) + 'µs'
  return ns.toFixed(0) + 'ns'
}

function bench(label: string, fn: () => void, warmup = 500): number {
  for (let i = 0; i < warmup; i++) fn()
  const times: number[] = []
  for (let i = 0; i < N; i++) times.push(timeNs(fn))
  const avg = times.reduce((a, b) => a + b, 0) / N
  console.log(`  ${label.padEnd(60)} ${formatNs(avg).padStart(10)}/call`)
  return avg
}

function runBenchmarks() {
  const testContent = JSON.stringify({ status: 'ok', data: [1, 2, 3], timestamp: Date.now() })

  console.log('\n' + '═'.repeat(90))
  console.log('  SYNC vs ASYNC STREAM BENCHMARK')
  console.log('═'.repeat(90))
  console.log(`  Content size: ${testContent.length} bytes, N: ${N}`)

  // ── Sync stream (ISyncStreamSource) ────────────────────────────────────
  console.log('\n  ── Sync stream (ISyncStreamSource — async: false) ──')

  const syncSrc = string(testContent)
  const syncWriter = streamWriter(syncSrc)

  const r1 = bench('string() source — executeWriterAsync (sync path)', () => {
    executeWriterAsync(syncWriter)
  })

  bench('string() source — writeSync() directly', () => {
    ;(syncWriter as any).writeSync()
  })

  // ── Async stream (IAsyncStreamSource) ──────────────────────────────────
  console.log('\n  ── Async stream (IAsyncStreamSource — async: true) ──')

  // Create a minimal async source
  const asyncSrc = {
    async: true as const,
    async *[Symbol.asyncIterator]() { yield testContent },
  }
  const asyncWriter = streamWriter(asyncSrc)

  // Async requires await — measure with IIFE
  const r2 = bench('async source — await executeWriterAsync', async () => {
    await executeWriterAsync(asyncWriter)
  })

  // ── String source (fastest — no stream at all) ─────────────────────────
  console.log('\n  ── String source (no stream overhead) ──')

  const plainWriter = streamWriter(testContent)

  const r3 = bench('plain string source — executeWriterAsync', () => {
    executeWriterAsync(plainWriter)
  })

  // ── Summary ────────────────────────────────────────────────────────────
  console.log('\n  ── Summary ──')
  const base = r3
  console.log(`  Plain string:   1.00x (baseline)`)
  console.log(`  Sync stream:    ${(base / r1).toFixed(2)}x`)
  console.log(`  Async stream:   ${(base / r2).toFixed(2)}x (requires await)`)
  console.log(`  Sync vs Async:  ${(r2 / r1).toFixed(2)}x faster (sync avoids Promise)`)
}

runBenchmarks()
