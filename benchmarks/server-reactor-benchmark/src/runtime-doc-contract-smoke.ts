import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const root = resolve(process.cwd(), '..', '..', '..', '..')

function read(path: string): string {
  return readFileSync(resolve(root, path), 'utf8')
}

function assertHas(path: string, patterns: RegExp[]): void {
  const text = read(path)
  for (const pattern of patterns) {
    assert.match(text, pattern, `${path} should contain ${pattern}`)
  }
}

const runtimeContract = [
  /newest.*(?:Server Reactor model|program model|demo model|demo contract)|最新.*(?:程序|模型|合同)/s,
  /backend-side reactor|后端侧\s*reactor/s,
  /libreactor-sm.*SpiderMonkey|SpiderMonkey.*libreactor-sm/s,
  /server-reactor-native/s,
  /host adapter|host adapters|host\/bundle wrapper|bundle wrapper|smoke harness|宿主|适配|adapter/s,
]

const byteStreamContract = [
  /not a (?:client )?UI framework|不是 UI framework|不是.*UI\/framework|不是.*UI 模型/s,
  /HTML tags?|HTML tag/s,
  /byte stream|byte-stream|字节流/s,
  /execution time|执行\s*时间|over execution time/s,
]

const allRuntimeParityContract = [
  /test:reactor-all-runtimes|test:all-runtimes/s,
  /server-reactor-native.*core mixed|core mixed.*server-reactor-native/s,
  /server-reactor-sm.*surface|surface.*server-reactor-sm/s,
  /server-reactor-sm.*useServerEventHandler|useServerEventHandler.*server-reactor-sm/s,
  /libreactor-sm.*SpiderMonkey.*core mixed|SpiderMonkey.*core mixed/s,
]

const libreactorSmCoverageContract = [
  /31\/31.*same-route|31\/31.*matrix|31\/31.*expected/s,
  /zero missing rows|missing row.*0|missing.*0/s,
  /Node-only.*reactor-feature.*outside|reactor-feature.*outside.*expected matrix|Node-only.*reactor-feature.*不进入|reactor-feature.*不进入.*expected matrix/s,
]

assertHas('docs/overview-demo.md', [
  /\*\*roughly 90% complete\*\*/,
  /new-version roadmap items are still in progress/,
  /separate frontend layer should become smaller/,
  /useServerEventHandler/,
  ...runtimeContract,
])

for (const path of [
  'docs/x-post-server-reactor.md',
  'docs/x-post-server-reactor-message-variants.md',
  'docs/email-to-nat.md',
  'docs/design/server-reactor-core-philosophy.md',
]) {
  assertHas(path, [
    /useServerEventHandler/,
  ])
}

assertHas('packages/server-reactor-packages/benchmarks/server-reactor-benchmark/src/report-page.tsx', [
  /Newest Runtime Track Status/,
  /Runtime \/ Framework Coverage/,
  /Runtime \/ Framework Definitions/,
  /Average req\/s by runtime\/framework/,
  /reactor-libreactor-sm/,
  /server-reactor-native-napi/,
  /Same Route Runtime Comparison/,
  ...libreactorSmCoverageContract,
  ...runtimeContract,
  ...byteStreamContract,
])

for (const path of [
  'packages/server-reactor-packages/benchmarks/server-reactor-benchmark/README.md',
  'packages/server-reactor-packages/benchmarks/server-reactor-benchmark/BENCHMARK.md',
  'packages/server-reactor-packages/benchmarks/server-reactor-benchmark/BENCHMARK_CN.md',
  'packages/server-reactor-packages/benchmarks/spidermonkey-bench/BENCHMARK.md',
  'packages/server-reactor-packages/benchmarks/spidermonkey-bench/BENCHMARK_CN.md',
]) {
  assertHas(path, [
    ...runtimeContract,
    ...byteStreamContract,
  ])
}

for (const path of [
  'packages/server-reactor-packages/benchmarks/server-reactor-benchmark/README.md',
  'packages/server-reactor-packages/benchmarks/spidermonkey-bench/BENCHMARK.md',
  'packages/server-reactor-packages/benchmarks/spidermonkey-bench/BENCHMARK_CN.md',
]) {
  assertHas(path, libreactorSmCoverageContract)
}

assertHas('packages/server-reactor-packages/benchmarks/server-reactor-benchmark/README.md', [
  /native primitive rows use `ops\/s`/,
  /kept outside the HTTP `req\/s` result set/,
])

assertHas('docs/reactor-projects.md', [
  ...runtimeContract,
  ...byteStreamContract,
  ...allRuntimeParityContract,
])

assertHas('README.md', [
  /pnpm run test:reactor-all-runtimes/,
  ...allRuntimeParityContract,
])

assertHas('package.json', [
  /"test:reactor-all-runtimes":\s*".*server-reactor-benchmark test:runtime-contracts.*server-reactor-native test:core-mixed.*server-reactor-sm test:surface.*spidermonkey-bench test:core-mixed.*spidermonkey-bench test:stdlib-contract"/s,
  /"test:reactor-runtime-demos":\s*"pnpm run test:reactor-all-runtimes"/,
])

assertHas('packages/server-reactor-packages/benchmarks/server-reactor-benchmark/package.json', [
  /"test:all-runtimes":\s*"pnpm -C \.\.\/\.\.\/\.\.\/\.\. run test:reactor-all-runtimes"/,
])

for (const path of [
  'packages/server-reactor-packages/benchmarks/server-reactor-benchmark/README.md',
  'packages/server-reactor-packages/benchmarks/server-reactor-benchmark/BENCHMARK.md',
  'packages/server-reactor-packages/benchmarks/server-reactor-benchmark/BENCHMARK_CN.md',
]) {
  assertHas(path, allRuntimeParityContract)
}

assertHas('packages/server-reactor-packages/server-reactor/MANUAL.md', [
  ...runtimeContract,
  ...byteStreamContract,
])

assertHas('server-reactor-arch.md', [
  ...runtimeContract,
  ...byteStreamContract,
])

console.log('runtime-doc-contract-smoke ok')
