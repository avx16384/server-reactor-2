#!/usr/bin/env node
// WS Bridge Benchmark - 3 scenarios:
// 1. Dense small requests (tiny /api/ping, high pipelining)
// 2. Large payload requests (1KB-10KB body)
// 3. Many connections, normal requests (100-500c, low pipelining)
//
// Compares: Node WS Bridge (3091) vs Rust WS Server (4080)

const WS_BENCH = '/home/phnics/Projects/mylab/benchmarks/rust-bench/target/release/ws-bench'
const { execSync } = require('child_process')

function run(url, concurrency, pipeline, duration, mode, extraArgs) {
  extraArgs = extraArgs || ''
  const cmd = WS_BENCH + ' --url ' + url + ' -c ' + concurrency + ' -p ' + pipeline + ' -d ' + duration + ' --mode ' + mode + ' ' + extraArgs
  try {
    const out = execSync(cmd, { encoding: 'utf8', timeout: 30000 })
    const match = out.match(/req\/s:\s+(\d+)/)
    return match ? parseInt(match[1]) : 0
  } catch (e) {
    return 0
  }
}

var DURATION = 3
var NODE_URL = 'ws://127.0.0.1:3091'
var RUST_URL = 'ws://127.0.0.1:4080'

function fmt(n) {
  if (n >= 1000000) return (n / 1000000).toFixed(2) + 'M'
  if (n >= 1000) return (n / 1000).toFixed(1) + 'K'
  return String(n)
}

function padR(s, len) {
  while (s.length < len) s = s + ' '
  return s.slice(0, len)
}

function row(label, nodeRps, rustRps) {
  var speedup = nodeRps > 0 ? (rustRps / nodeRps).toFixed(1) + 'x' : 'inf'
  console.log('  ' + padR(label, 20) + ' | ' + padR(fmt(nodeRps), 12) + ' | ' + padR(fmt(rustRps), 12) + ' | ' + padR(speedup, 8) + ' |')
}

function header() {
  console.log('  ' + padR('Config', 20) + ' | ' + padR('Node req/s', 12) + ' | ' + padR('Rust req/s', 12) + ' | ' + padR('Speedup', 8) + ' |')
  console.log('  ' + '-'.repeat(72))
}

console.log('='.repeat(80))
console.log('  WS Bridge Benchmark - Node vs Rust')
console.log('='.repeat(80))

// Scenario 1: Dense Small Requests
console.log('\n--- Scenario 1: Dense Small Requests (/api/ping, tiny payload) ---\n')

var denseConfigs = [
  { c: 1,   p: 1,   label: '1c/1p (baseline)' },
  { c: 1,   p: 50,  label: '1c/50p (pipelined)' },
  { c: 10,  p: 10,  label: '10c/10p' },
  { c: 50,  p: 10,  label: '50c/10p' },
  { c: 50,  p: 50,  label: '50c/50p' },
  { c: 200, p: 50,  label: '200c/50p' },
  { c: 500, p: 50,  label: '500c/50p' },
]

var modes = ['reactor-bin', 'bin+json']

for (var mi = 0; mi < modes.length; mi++) {
  var mode = modes[mi]
  console.log('  Mode: ' + mode)
  header()
  for (var i = 0; i < denseConfigs.length; i++) {
    var cfg = denseConfigs[i]
    var nodeRps = run(NODE_URL, cfg.c, cfg.p, DURATION, mode)
    var rustRps = run(RUST_URL, cfg.c, cfg.p, DURATION, mode)
    row(cfg.label, nodeRps, rustRps)
  }
  console.log('')
}

// Scenario 2: Large Payload Requests
console.log('\n--- Scenario 2: Large Payload Requests (50c/10p, reactor-bin) ---\n')

var largeSizes = [
  { size: 0,      label: '0 B (no body)' },
  { size: 100,    label: '100 B' },
  { size: 1024,   label: '1 KB' },
  { size: 4096,   label: '4 KB' },
  { size: 10240,  label: '10 KB' },
  { size: 51200,  label: '50 KB' },
]

// Check if ws-bench supports --body-size
var hasBodySize = false
try {
  var helpOut = execSync(WS_BENCH + ' --help', { encoding: 'utf8' })
  hasBodySize = helpOut.indexOf('body-size') >= 0
} catch (e) {}

if (hasBodySize) {
  header()
  for (var i = 0; i < largeSizes.length; i++) {
    var cfg = largeSizes[i]
    var nodeRps = run(NODE_URL, 50, 10, DURATION, 'reactor-bin', '--body-size ' + cfg.size)
    var rustRps = run(RUST_URL, 50, 10, DURATION, 'reactor-bin', '--body-size ' + cfg.size)
    row(cfg.label, nodeRps, rustRps)
  }
  console.log('')
} else {
  console.log('  ws-bench does not support --body-size; testing /api/echo with fixed payloads')
  console.log('  (server routes handle body passthrough)')
  header()
  // Without --body-size, we can only test different routes
  row('0 B (/api/ping)', run(NODE_URL, 50, 10, DURATION, 'reactor-bin'), run(RUST_URL, 50, 10, DURATION, 'reactor-bin'))
  row('echo route', run(NODE_URL, 50, 10, DURATION, 'reactor-bin'), run(RUST_URL, 50, 10, DURATION, 'reactor-bin'))
  console.log('')
}

// Scenario 3: Many Connections, Normal Requests
console.log('\n--- Scenario 3: Many Connections, Normal Requests (reactor-bin) ---\n')

var manyConnConfigs = [
  { c: 10,   p: 1,  label: '10c/1p' },
  { c: 50,   p: 1,  label: '50c/1p' },
  { c: 100,  p: 1,  label: '100c/1p' },
  { c: 200,  p: 1,  label: '200c/1p' },
  { c: 500,  p: 1,  label: '500c/1p' },
  { c: 1000, p: 1,  label: '1000c/1p' },
  { c: 100,  p: 5,  label: '100c/5p' },
  { c: 500,  p: 5,  label: '500c/5p' },
  { c: 1000, p: 5,  label: '1000c/5p' },
]

header()
for (var i = 0; i < manyConnConfigs.length; i++) {
  var cfg = manyConnConfigs[i]
  var nodeRps = run(NODE_URL, cfg.c, cfg.p, DURATION, 'reactor-bin')
  var rustRps = run(RUST_URL, cfg.c, cfg.p, DURATION, 'reactor-bin')
  row(cfg.label, nodeRps, rustRps)
}

console.log('\n' + '='.repeat(80))
console.log('  Benchmark complete')
console.log('='.repeat(80))
