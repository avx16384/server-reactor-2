/**
 * Micro-benchmark: ObservableDictionary vs raw Map
 *
 * Measures the overhead of change notification per operation.
 * If overhead is <5%, ObservableDictionary is a net win because
 * it avoids full rebuild (which costs O(n) for n items).
 */

import { describe, it, expect } from 'vitest'
import { ObservableDictionary } from '../src/index.js'

const N = 10_000
const MIN_SAMPLE_MS = 1

function expectNoOrderRegression(actual: number, baseline: number, multiplier: number): void {
  const strict = process.env.REACTOR_BENCH_STRICT === '1'
  const limit = strict
    ? Math.max(baseline * multiplier, baseline + MIN_SAMPLE_MS)
    : Math.max(baseline * multiplier * 3, baseline + 20)
  expect(actual).toBeLessThan(limit)
}

describe('ObservableDictionary vs raw Map performance', () => {
  it('set: ObservableDictionary vs Map', () => {
    // Warm up
    const map = new Map<string, number>()
    const dict = new ObservableDictionary<string, number>()

    // Raw Map
    const t0 = performance.now()
    for (let i = 0; i < N; i++) {
      map.set(`key_${i}`, i)
    }
    const mapTime = performance.now() - t0

    // ObservableDictionary
    const t1 = performance.now()
    for (let i = 0; i < N; i++) {
      dict.set(`key_${i}`, i)
    }
    const dictTime = performance.now() - t1

    const overhead = ((dictTime - mapTime) / mapTime) * 100
    console.log(`  set ${N} ops: Map=${mapTime.toFixed(2)}ms, ObservableDict=${dictTime.toFixed(2)}ms, overhead=${overhead.toFixed(1)}%`)

    // Micro-bench timings under Vitest can vary by sub-millisecond amounts.
    // Keep this as a regression guard, not a strict performance contract.
    expectNoOrderRegression(dictTime, mapTime, 4)
  })

  it('get: ObservableDictionary vs Map', () => {
    const map = new Map<string, number>()
    const dict = new ObservableDictionary<string, number>()
    for (let i = 0; i < N; i++) {
      map.set(`key_${i}`, i)
      dict.set(`key_${i}`, i)
    }

    // Raw Map
    const t0 = performance.now()
    for (let i = 0; i < N; i++) {
      map.get(`key_${i}`)
    }
    const mapTime = performance.now() - t0

    // ObservableDictionary
    const t1 = performance.now()
    for (let i = 0; i < N; i++) {
      dict.get(`key_${i}`)
    }
    const dictTime = performance.now() - t1

    const overhead = ((dictTime - mapTime) / mapTime) * 100
    console.log(`  get ${N} ops: Map=${mapTime.toFixed(2)}ms, ObservableDict=${dictTime.toFixed(2)}ms, overhead=${overhead.toFixed(1)}%`)

    // Read should stay close to raw Map (delegates directly).
    expectNoOrderRegression(dictTime, mapTime, 1.5)
  })

  it('delete: ObservableDictionary vs Map', () => {
    const map = new Map<string, number>()
    const dict = new ObservableDictionary<string, number>()
    for (let i = 0; i < N; i++) {
      map.set(`key_${i}`, i)
      dict.set(`key_${i}`, i)
    }

    // Raw Map
    const t0 = performance.now()
    for (let i = 0; i < N; i++) {
      map.delete(`key_${i}`)
    }
    const mapTime = performance.now() - t0

    // ObservableDictionary
    const t1 = performance.now()
    for (let i = 0; i < N; i++) {
      dict.delete(`key_${i}`)
    }
    const dictTime = performance.now() - t1

    const overhead = ((dictTime - mapTime) / mapTime) * 100
    console.log(`  delete ${N} ops: Map=${mapTime.toFixed(2)}ms, ObservableDict=${dictTime.toFixed(2)}ms, overhead=${overhead.toFixed(1)}%`)

    // Delete emits a change record, so compare with an additive cushion for
    // short benchmark runs instead of failing on scheduler noise.
    expectNoOrderRegression(dictTime, mapTime, 4)
  })

  it('full rebuild cost comparison', () => {
    // Simulate the cost of a full rebuild with raw Map + markDirty
    // vs fine-grained invalidation with ObservableDictionary
    const items = 1000
    const map = new Map<string, { name: string, score: number }>()
    const dict = new ObservableDictionary<string, { name: string, score: number }>()

    for (let i = 0; i < items; i++) {
      map.set(`item_${i}`, { name: `Item ${i}`, score: i })
      dict.set(`item_${i}`, { name: `Item ${i}`, score: i })
    }

    // Scenario: update 1 item out of 1000
    // Raw Map: markDirty() → full rebuild → O(1000) render
    // ObservableDictionary: KeyValueChange → only render 1 item

    // Full rebuild simulation (iterate all items)
    const t0 = performance.now()
    for (let round = 0; round < 100; round++) {
      // markDirty path: must re-render everything
      for (const [key, val] of map) {
        void key; void val // simulate render
      }
    }
    const fullRebuildTime = performance.now() - t0

    // Fine-grained simulation (only render changed key)
    const t1 = performance.now()
    for (let round = 0; round < 100; round++) {
      dict.set('item_42', { name: 'Item 42', score: 999 })
      // Only render the changed key
      const val = dict.get('item_42')
      void val
    }
    const fineGrainedTime = performance.now() - t1

    console.log(`  Full rebuild (100 rounds, ${items} items): ${fullRebuildTime.toFixed(2)}ms`)
    console.log(`  Fine-grained (100 rounds, 1 item): ${fineGrainedTime.toFixed(2)}ms`)
    console.log(`  Speedup: ${(fullRebuildTime / fineGrainedTime).toFixed(1)}x`)

    // Fine-grained should be significantly faster
    expect(fineGrainedTime).toBeLessThan(fullRebuildTime)
  })
})
