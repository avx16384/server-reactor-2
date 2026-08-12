/**
 * Deep writer/html tree benchmark.
 *
 * Compares:
 * - cached tree mode: component reruns, then previous writer tree/cache is reused
 *   through reconcile + template/static cache.
 * - direct mode: every request reruns the component and writer output path from
 *   the fresh WriterNode; no previous tree/cache is reused.
 */

import { writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createReactorCenter } from '../../../server-reactor/src/center.js'
import {
  htmlEle,
  textWriter,
  executeToString,
} from '../../../server-reactor/src/jsx-runtime.js'
import {
  RenderMode,
  type RequestEvent,
  type Writer,
  type WriterNode,
} from '../../../server-reactor/src/types.js'

const DEPTH = 5
const BREADTH = 4
const ITERATIONS = 2_000
const WARMUP = 100
const STATIC_TEXT = 'Static mail-room cell & escaped <content> for cached subtree reuse. '.repeat(8)

interface BuildStats {
  elements: number
  text: number
}

interface BenchResult {
  name: string
  mode: 'cached' | 'direct'
  iterations: number
  totalMs: number
  avgMs: number
  opsPerSec: number
  checksum: number
  componentRuns: number
  writerNodesPerRequest: number
  htmlBytes: number
}

function makeEvent(path: string): RequestEvent {
  return {
    type: 'request:http',
    timestamp: Date.now(),
    source: 'tree-mode-bench',
    data: { method: 'GET', url: path, path, query: {}, headers: {}, params: {} },
  }
}

function fmtMs(n: number): string {
  return `${n.toFixed(4)}ms`
}

function fmtOps(n: number): string {
  return n >= 1000 ? `${(n / 1000).toFixed(1)}K` : n.toFixed(0)
}

function buildDeepTree(level: number, tick: number, stats: BuildStats, onDynamicPath = true): Writer {
  stats.elements++
  const children: Writer[] = []
  for (let i = 0; i < BREADTH; i++) {
    if (level < DEPTH) {
      children.push(buildDeepTree(level + 1, tick, stats, onDynamicPath && i === 0))
    } else {
      stats.text++
      const isDynamicLeaf = onDynamicPath && i === 0
      children.push(textWriter(isDynamicLeaf ? `tick:${tick}` : STATIC_TEXT))
    }
  }

  return htmlEle(
    level === 0 ? 'main' : level % 2 === 0 ? 'section' : 'div',
    {
      className: `level level-${level}`,
      'data-level': String(level),
    },
    children,
  )
}

function createDeepComponent() {
  let tick = 0
  let componentRuns = 0
  let lastStats: BuildStats = { elements: 0, text: 0 }

  function DeepTreePage(): WriterNode {
    componentRuns++
    tick++
    const stats: BuildStats = { elements: 0, text: 0 }
    const tree = buildDeepTree(0, tick, stats)
    lastStats = stats
    return tree
  }

  return {
    component: DeepTreePage,
    get componentRuns() { return componentRuns },
    get writerNodesPerRequest() { return lastStats.elements + lastStats.text },
  }
}

function runMode(mode: 'cached' | 'direct'): BenchResult {
  const component = createDeepComponent()
  const center = createReactorCenter(`tree-mode-${mode}`)
  center.registerSync(['request:http'], component.component, mode === 'direct'
    ? { mode: 'direct' }
    : { mode: 'cached' })

  const event = makeEvent(`/html/deep-tree-${mode}`)
  let htmlBytes = 0

  for (let i = 0; i < WARMUP; i++) {
    const [writer] = center.dispatchSync(event)
    htmlBytes = executeToString(writer, event.data).length
  }

  let checksum = 0
  const start = process.hrtime.bigint()
  for (let i = 0; i < ITERATIONS; i++) {
    const [writer] = center.dispatchSync(event)
    const html = executeToString(writer, event.data)
    checksum += html.length
  }
  const totalMs = Number(process.hrtime.bigint() - start) / 1_000_000
  const avgMs = totalMs / ITERATIONS

  return {
    name: mode === 'cached' ? 'cached tree patch + cache' : 'direct rerun component + writer',
    mode,
    iterations: ITERATIONS,
    totalMs,
    avgMs,
    opsPerSec: 1000 / avgMs,
    checksum,
    componentRuns: component.componentRuns,
    writerNodesPerRequest: component.writerNodesPerRequest,
    htmlBytes,
  }
}

function renderMarkdown(cached: BenchResult, direct: BenchResult): string {
  const speedup = direct.avgMs / cached.avgMs
  const date = new Date().toISOString()

  return `# Tree Mode Benchmark Result

Generated: ${date}

This benchmark uses a deep writer/html tree and changes one dynamic leaf on
every request. Both modes rerun the registered component every request and
create a fresh WriterNode tree. The difference is after the component returns:

- cached tree mode reconciles with the previous writer tree and reuses
  template/static cache for unchanged deep HTML subtrees.
- direct mode reruns the writer output path from the fresh WriterNode and does
  not reuse the previous writer tree, patch result, or cache.

## Scenario

| Setting | Value |
| --- | ---: |
| Depth | ${DEPTH} |
| Breadth | ${BREADTH} |
| Writer nodes/request | ${cached.writerNodesPerRequest} |
| HTML bytes/response | ${cached.htmlBytes} |
| Warmup requests/mode | ${WARMUP} |
| Measured requests/mode | ${ITERATIONS} |

## Results

| Mode | Avg/request | Ops/sec | Total | Component runs | Checksum |
| --- | ---: | ---: | ---: | ---: | ---: |
| ${cached.name} | ${fmtMs(cached.avgMs)} | ${fmtOps(cached.opsPerSec)} | ${fmtMs(cached.totalMs)} | ${cached.componentRuns} | ${cached.checksum} |
| ${direct.name} | ${fmtMs(direct.avgMs)} | ${fmtOps(direct.opsPerSec)} | ${fmtMs(direct.totalMs)} | ${direct.componentRuns} | ${direct.checksum} |

Cached tree mode was **${speedup.toFixed(2)}x faster** than direct mode for this deep
tree workload.

## Interpretation

For simple APIs, direct mode is correct because patch/cache has no useful work
to reuse. For a deep writer/html flow, especially a complex one-endpoint
refresh or high-frequency shared endpoint, tree patch + cache can pay for
itself because unchanged subtrees reuse the previous template/static cache.
`
}

function main() {
  const cached = runMode('cached')
  const direct = runMode('direct')
  const markdown = renderMarkdown(cached, direct)
  const out = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'BENCH_RESULT_TREE_MODE.md')
  writeFileSync(out, markdown)
  console.log(markdown)
  console.log(`Wrote ${out}`)
}

main()
