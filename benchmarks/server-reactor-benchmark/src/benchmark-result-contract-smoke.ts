import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

import { writeBenchmarkReport } from './report.js'
import { BENCHMARK_REPORT_SCHEMA, BENCHMARK_REPORT_SCHEMA_VERSION } from './report-schema.js'
import { exactRouteRuntimeRows, sameRouteRuntimeCoverage, unhealthyRuntimeRows } from './runtime-coverage.js'

const jsonPath = process.argv[2] || 'results/core-benchmark-results.json'
const report = JSON.parse(readFileSync(jsonPath, 'utf8')) as any
const isAllRuntimeReport = String(jsonPath).includes('all-runtime') || (report.results || []).some((row: any) => row.framework === 'spidermonkey')
const nativeSections = new Map((report.nativeBenchmarks || []).map((section: any) => [section.title, section]))
const workspacePackage = JSON.parse(readFileSync(resolve(process.cwd(), '..', '..', '..', '..', 'package.json'), 'utf8')) as any
const benchmarkPackage = JSON.parse(readFileSync(resolve(process.cwd(), 'package.json'), 'utf8')) as any

assert.equal(report.schemaVersion, BENCHMARK_REPORT_SCHEMA_VERSION, 'benchmark report schema version')
assert.deepEqual(report.schema, BENCHMARK_REPORT_SCHEMA, 'benchmark report schema metadata')
assert.equal(workspacePackage.scripts?.['test:reactor-all-runtimes']?.includes('server-reactor-benchmark test:runtime-contracts'), true, 'root all-runtime parity script includes benchmark runtime contracts')
assert.equal(workspacePackage.scripts?.['test:reactor-all-runtimes']?.includes('server-reactor-native test:core-mixed'), true, 'root all-runtime parity script includes server-reactor-native')
assert.equal(workspacePackage.scripts?.['test:reactor-all-runtimes']?.includes('server-reactor-sm test:surface'), true, 'root all-runtime parity script includes server-reactor-sm')
assert.equal(workspacePackage.scripts?.['test:reactor-all-runtimes']?.includes('spidermonkey-bench test:core-mixed'), true, 'root all-runtime parity script includes SpiderMonkey fixture')
assert.equal(workspacePackage.scripts?.['test:reactor-runtime-demos'], 'pnpm run test:reactor-all-runtimes', 'legacy runtime demo script delegates to all-runtime parity')
assert.equal(BENCHMARK_REPORT_SCHEMA.parityCommand, 'pnpm run test:reactor-all-runtimes', 'schema root parity command')
assert.equal(benchmarkPackage.scripts?.['test:all-runtimes'], 'pnpm -C ../../../.. run test:reactor-all-runtimes', 'benchmark all-runtime script delegates to root')
assert.equal(BENCHMARK_REPORT_SCHEMA.packageParityCommand, 'pnpm --filter server-reactor-benchmark test:all-runtimes', 'schema package parity command')

function nativeMetric(sectionTitle: string, metric: string): any {
  return nativeSections.get(sectionTitle)?.rows?.find((row: any) => row.metric === metric)
}

const apiComparableFrameworks = new Set([
  'express',
  'fastify',
  'reactor-noplugin',
  'reactor-withplugin',
  'reactor-custom-noplugin',
  'reactor-custom-withplugin',
])
const templateComparableFrameworks = new Set([
  'reactor-noplugin',
  'reactor-withplugin',
  'reactor-custom-noplugin',
  'reactor-custom-withplugin',
  'nunjucks',
  'fastify-ejs',
  'fastify-mvc',
])
if (isAllRuntimeReport) {
  apiComparableFrameworks.add('spidermonkey')
  templateComparableFrameworks.add('spidermonkey')
}

const datagridMutationRows = (report.results || []).filter((row: any) => row.category === 'datagrid-mutation')
assert.equal(datagridMutationRows.length > 0, true, 'datagrid-mutation rows exist')

for (const row of datagridMutationRows) {
  assert.equal(templateComparableFrameworks.has(row.framework), true, `${row.framework} should be template-comparable for datagrid-mutation`)
  assert.equal(row.responseProbe?.expectedKind, 'html', `${row.framework} ${row.route} expectedKind`)
  assert.match(row.responseProbe?.contentType || '', /text\/html/, `${row.framework} ${row.route} content-type`)
  assert.equal(row.errors || 0, 0, `${row.framework} ${row.route} errors`)
  assert.equal(row.timeouts || 0, 0, `${row.framework} ${row.route} timeouts`)
  assert.equal(row.non2xx || 0, 0, `${row.framework} ${row.route} non2xx`)
}

const microRows = (report.results || []).filter((row: any) => row.category === 'api-micro')
assert.equal(microRows.length > 0, true, 'api-micro rows exist')
for (const row of microRows) {
  assert.equal(apiComparableFrameworks.has(row.framework), true, `${row.framework} should be API-comparable for api-micro`)
  assert.equal(row.responseProbe?.expectedKind, 'json', `${row.framework} ${row.route} api-micro expectedKind`)
}

const apiRows = (report.results || []).filter((row: any) => row.category === 'api' || row.category === 'api-state' || row.category === 'api-complex-endpoint')
assert.equal(apiRows.length > 0, true, 'api rows exist')
for (const row of apiRows) {
  assert.equal(apiComparableFrameworks.has(row.framework), true, `${row.framework} should be API-comparable for ${row.category}`)
  assert.equal(row.responseProbe?.expectedKind, 'json', `${row.framework} ${row.route} ${row.category} expectedKind`)
  assert.match(row.responseProbe?.contentType || '', /application\/json/, `${row.framework} ${row.route} ${row.category} content-type`)
}

const mixedRows = (report.results || []).filter((row: any) => row.category === 'mixed')
assert.equal(mixedRows.length > 0, true, 'mixed rows exist')
for (const row of mixedRows) {
  assert.equal(apiComparableFrameworks.has(row.framework), true, `${row.framework} should be API-comparable for mixed route pool`)
  assert.equal(row.mixedProbe?.routeCount, report.config?.mixedRouteCount, `${row.framework} mixed route count`)
  assert.equal(row.mixedProbe?.probedRoutes, report.config?.mixedRouteCount, `${row.framework} mixed probed route count`)
  assert.equal(row.mixedProbe?.expectedKinds?.json, report.config?.mixedRouteCount, `${row.framework} mixed should probe all routes as JSON`)
  assert.equal(row.mixedProbe?.expectedKinds?.html || 0, 0, `${row.framework} mixed should not include HTML probes`)
  assert.equal(row.mixedProbe?.expectedKinds?.binary || 0, 0, `${row.framework} mixed should not include binary probes`)
}

const templateRows = (report.results || []).filter((row: any) => row.category?.startsWith('template-') || row.category === 'datagrid-mutation' || row.category === 'datagrid-mixed')
assert.equal(templateRows.length > 0, true, 'template/UI rows exist')
for (const row of templateRows) {
  assert.equal(templateComparableFrameworks.has(row.framework), true, `${row.framework} should be template-comparable for ${row.category}`)
  assert.equal(row.responseProbe?.expectedKind, 'html', `${row.framework} ${row.route} template expectedKind`)
}

for (const row of report.summaries?.categories || []) {
  if (row.category === 'api-micro') {
    assert.equal(row.scenarioGroup || 'micro-overhead', 'micro-overhead', 'api-micro should stay isolated from real API groups')
  }
}

const group = report.summaries?.scenarioGroups?.find((row: any) => row.group === 'structured-ui-mutation')
assert.equal(group?.label, 'Structured UI Mutation Update')
assert.deepEqual(group?.categories, ['datagrid-mutation'])

const microGroup = report.summaries?.scenarioGroups?.find((row: any) => row.group === 'micro-overhead')
assert.deepEqual(microGroup?.categories, ['api-micro'], 'micro-overhead group only contains api-micro')

const complexApiGroup = report.summaries?.scenarioGroups?.find((row: any) => row.group === 'complex-api-highfreq')
assert.deepEqual(complexApiGroup?.categories, ['api-state', 'api-complex-endpoint', 'mixed'], 'complex API group categories')

const responseContractRows = report.summaries?.responseContracts?.filter((row: any) => row.category === 'datagrid-mutation') || []
assert.equal(responseContractRows.length > 0, true, 'datagrid-mutation response contracts exist')
for (const row of responseContractRows) {
  assert.deepEqual(row.expectedKinds, ['html'], `${row.route} response contract kind`)
}

if (isAllRuntimeReport) {
  const spiderMonkeyFramework = (report.frameworks || []).find((row: any) => row.name === 'spidermonkey')
  assert.ok(spiderMonkeyFramework, 'all-runtime report includes libreactor-sm/SpiderMonkey framework')
  assert.match(spiderMonkeyFramework.description || '', /libreactor-sm|SpiderMonkey/, 'spidermonkey description names libreactor-sm/SpiderMonkey')
  const spiderMonkeyRows = (report.results || []).filter((row: any) => row.framework === 'spidermonkey')
  assert.equal(spiderMonkeyRows.length > 0, true, 'all-runtime report includes libreactor-sm/SpiderMonkey measured rows')
  assert.equal(spiderMonkeyRows.every((row: any) => row.errors === 0 && row.timeouts === 0 && (row.non2xx || 0) === 0), true, 'libreactor-sm/SpiderMonkey rows are successful')
  const spiderMonkeyMixed = spiderMonkeyRows.find((row: any) => row.category === 'mixed' && row.route === `mixed-${report.config?.mixedRouteCount}-routes`)
  assert.ok(spiderMonkeyMixed, 'all-runtime report includes libreactor-sm/SpiderMonkey mixed route pool row')
  assert.equal(spiderMonkeyMixed.mixedProbe?.probedRoutes, report.config?.mixedRouteCount, 'libreactor-sm/SpiderMonkey mixed row probes the full route pool')
  const spiderMonkeyKeys = new Set(spiderMonkeyRows.map((row: any) => `${row.category}::${row.route}`))
  const standardComparableKeys = new Set(
    (report.results || [])
      .filter((row: any) => row.framework === 'reactor-noplugin')
      .filter((row: any) => row.category !== 'reactor-feature')
      .map((row: any) => `${row.category}::${row.route}`),
  )
  for (const key of standardComparableKeys) {
    assert.equal(spiderMonkeyKeys.has(key), true, `libreactor-sm/SpiderMonkey missing same-route benchmark row for ${key}`)
  }
  for (const coverage of sameRouteRuntimeCoverage(report)) {
    assert.equal(coverage.missing, 0, `${coverage.framework} same-route coverage has missing rows: ${coverage.missingRoutes.join(', ')}`)
  }
  assert.deepEqual(report.summaries?.runtimeCoverage, sameRouteRuntimeCoverage(report), 'all-runtime summary exposes same-route coverage')
  for (const row of exactRouteRuntimeRows(report)) {
    assert.deepEqual(row.duplicateFrameworks, [], `${row.category}/${row.route} has duplicate runtime rows`)
  }
  assert.deepEqual(unhealthyRuntimeRows(report), [], 'all-runtime report has unhealthy runtime rows')
  assert.deepEqual(report.summaries?.runtimeRowHealth, { duplicateRouteRows: [], unhealthyRows: [] }, 'all-runtime summary exposes row health')
  assert.equal((report.nativeBenchmarks || []).length > 0, true, 'all-runtime report includes server-reactor-native benchmark sections')
  assert.deepEqual([...nativeSections.keys()], ['Template Rendering', 'Escaping', 'Route Registry', 'Shared State'], 'server-reactor-native benchmark section order')
  assert.equal(nativeMetric('Template Rendering', 'Simple template fast path')?.unit, 'ops/s', 'server-reactor-native simple template unit')
  assert.equal(nativeMetric('Template Rendering', 'XL 500-row template fast path')?.unit, 'ops/s', 'server-reactor-native XL template unit')
  assert.equal(nativeMetric('Escaping', 'escapeHtml')?.unit, 'ops/s', 'server-reactor-native escapeHtml unit')
  assert.equal(nativeMetric('Route Registry', 'Route miss')?.unit, 'ops/s', 'server-reactor-native route miss unit')
  assert.equal(nativeMetric('Shared State', 'SharedState set+get')?.unit, 'ops/s', 'server-reactor-native shared-state unit')
  assert.equal(nativeMetric('Shared State', 'SharedState set+get')?.note, 'native shared state bridge path', 'server-reactor-native shared-state note')
}

const tmpRoot = mkdtempSync(join(tmpdir(), 'reactor-benchmark-report-'))
try {
  const generatedPath = join(tmpRoot, 'generated.json')
  writeBenchmarkReport({
    jsonPath: generatedPath,
    command: ['native-contract-smoke'],
    startedAt: new Date(0).toISOString(),
    endedAt: new Date(0).toISOString(),
    durationSeconds: 1,
    mixedDurationSeconds: 1,
    connections: 1,
    pipelining: 1,
    frameworks: [],
    frameworkDescriptions: {},
    routes: [],
    mixedRouteCount: 0,
    results: [],
    resourceMetrics: [{
      framework: 'smoke-runtime',
      pid: process.pid,
      scope: 'process',
      processCount: 1,
      cpuPercent: 1,
      cpuSeconds: 0.01,
      elapsedSeconds: 1,
      threads: 1,
      rssBytes: 1024,
    }],
  })
  const generated = JSON.parse(readFileSync(generatedPath, 'utf8')) as any
  assert.equal(generated.nativeBenchmarks?.length, 4, 'generated report includes native benchmark sections')
  assert.equal(generated.resourceMetrics?.length, 1, 'generated report includes resource metrics')
  assert.equal(generated.resourceMetrics[0]?.threads, 1)
  assert.equal(generated.resourceMetrics[0]?.processCount, 1)
  assert.ok(Array.isArray(generated.summaries?.runtimeCoverage), 'generated report includes runtime coverage summary')
  assert.deepEqual(generated.summaries?.runtimeRowHealth, { duplicateRouteRows: [], unhealthyRows: [] }, 'generated report includes runtime row health summary')
  assert.equal(generated.nativeBenchmarks[0]?.title, 'Template Rendering')
  assert.equal(generated.nativeBenchmarks.some((section: any) => section.title === 'Route Registry'), true)
  assert.equal(generated.nativeBenchmarks.some((section: any) => section.title === 'Shared State'), true)
} finally {
  rmSync(tmpRoot, { recursive: true, force: true })
}

console.log('benchmark-result-contract-smoke ok')
