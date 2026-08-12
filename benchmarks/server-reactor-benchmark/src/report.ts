import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { arch, cpus, platform, release, totalmem } from 'node:os'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { BENCHMARK_REPORT_SCHEMA, BENCHMARK_REPORT_SCHEMA_VERSION } from './report-schema.js'
import { exactRouteRuntimeRows, sameRouteRuntimeCoverage, unhealthyRuntimeRows } from './runtime-coverage.js'

const REPORT_DIR = dirname(fileURLToPath(import.meta.url))
const BENCHMARK_ROOT = resolve(REPORT_DIR, '..')
const WORKSPACE_ROOT = resolve(BENCHMARK_ROOT, '..', '..', '..', '..')
const WITH_PLUGIN_SOURCE_PREFIX = 'with-plugin/'
const WITH_PLUGIN_SOURCE_FILES = [
  `${WITH_PLUGIN_SOURCE_PREFIX}src/generate.ts`,
  `${WITH_PLUGIN_SOURCE_PREFIX}src/server.ts`,
]

export interface BenchResultForReport {
  framework: string
  route: string
  category: string
  requestsPerSec: number
  latencyAvg: number
  latencyP99: number
  throughputBytes: number
  ioBytesPerRequest?: number
  errors: number
  timeouts: number
  responses2xx?: number
  non2xx?: number
  statusCodeStats?: Record<string, { count: number }>
  responseProbe?: ResponseProbeForReport
  requestProbe?: RequestVariantProbeSummaryForReport
  mixedProbe?: MixedRouteProbeSummaryForReport
}

export interface ResponseProbeForReport {
  statusCode: number
  contentType: string
  bodyBytes: number
  bodyHash: string
  contract: string
  contractHash: string
  semanticContract: string
  semanticContractHash: string
  expectedKind: 'json' | 'html' | 'binary'
  validation: string[]
}

export interface MixedRouteProbeForReport {
  name: string
  path: string
  method: string
  statusCode: number
  contentType: string
  bodyBytes: number
  bodyHash: string
  contract: string
  contractHash: string
  semanticContract: string
  semanticContractHash: string
  expectedKind: ResponseProbeForReport['expectedKind']
  validation: string[]
}

export interface MixedRouteProbeSummaryForReport {
  routeCount: number
  probedRoutes: number
  expectedKinds: Record<ResponseProbeForReport['expectedKind'], number>
  bodyBytesTotal: number
  bodyHash: string
  contractHash: string
  semanticContractHash: string
  probes: MixedRouteProbeForReport[]
}

export interface RequestVariantProbeForReport extends MixedRouteProbeForReport {
  index: number
}

export interface RequestVariantProbeSummaryForReport {
  requestCount: number
  probedRequests: number
  expectedKinds: Record<ResponseProbeForReport['expectedKind'], number>
  bodyBytesTotal: number
  bodyHash: string
  contractHash: string
  semanticContractHash: string
  probes: RequestVariantProbeForReport[]
}

export interface BenchRouteForReport {
  name: string
  path: string
  method: string
  category: string
}

export interface WriteBenchmarkReportOptions {
  jsonPath?: string
  command: string[]
  startedAt: string
  endedAt: string
  durationSeconds: number
  mixedDurationSeconds: number
  connections: number
  pipelining: number
  frameworks: string[]
  frameworkDescriptions: Record<string, string>
  routes: BenchRouteForReport[]
  mixedRouteCount: number
  results: BenchResultForReport[]
  resourceMetrics?: RuntimeResourceMetricForReport[]
}

export interface RuntimeResourceMetricForReport {
  framework: string
  pid: number
  scope: 'process' | 'child-process'
  processCount?: number
  cpuPercent: number
  cpuSeconds: number
  elapsedSeconds: number
  threads: number
  rssBytes: number
  note?: string
}

interface FrameworkSummary {
  framework: string
  routeCount: number
  averageRequestsPerSec: number
  averageLatencyMs: number
  p99LatencyMs: number
  totalErrors: number
  totalTimeouts: number
  totalNon2xx: number
}

interface FrameworkCategoryPerformance {
  framework: string
  resultCount: number
  requestsPerSec: number
  percentOfBest: number
  latencyAvgMs: number
  latencyP99Ms: number
}

interface CategorySummary {
  category: string
  resultCount: number
  frameworks: string[]
  averageRequestsPerSec: number
  averageLatencyMs: number
  bestFramework: string | null
  bestRequestsPerSec: number
  fastifySeriesBaseline: FrameworkCategoryPerformance | null
  reactorNoPlugin: FrameworkCategoryPerformance | null
  reactorWithPlugin: FrameworkCategoryPerformance | null
  reactorCustomNoPlugin: FrameworkCategoryPerformance | null
  reactorCustomWithPlugin: FrameworkCategoryPerformance | null
  reactor: FrameworkCategoryPerformance | null
  reactorCustom: FrameworkCategoryPerformance | null
}

interface ScenarioGroupSummary {
  group: string
  label: string
  categories: string[]
  resultCount: number
  frameworks: string[]
  bestFramework: string | null
  bestRequestsPerSec: number
  averageRequestsPerSec: number
  averageLatencyMs: number
}

interface ImplementationMetric {
  framework: string
  scope: string
  files: string[]
  coveredCategories: string[]
  resultCount: number
  totalLines: number
  sourceLines: number
  commentLines: number
  blankLines: number
  totalChars: number
  codeChars: number
  cyclomaticComplexity: number
  maintainabilityIndex: number
  localityScore: number
  cohesionScore: number
  directnessScore: number
  importCount: number
  externalDependencyCount: number
  externalDependencies: string[]
}

interface ResponseContractSummary {
  category: string
  route: string
  resultCount: number
  frameworks: string[]
  expectedKinds: string[]
  bodyHashes: string[]
  bodyHashesEqual: boolean
  contractHashes: string[]
  contractsEqual: boolean
  semanticContractHashes: string[]
  semanticContractsEqual: boolean
  requestContractHashes: string[]
  requestContractsEqual: boolean | null
  requestSemanticContractHashes: string[]
  requestSemanticContractsEqual: boolean | null
  bodyBytesMin: number
  bodyBytesMax: number
  ioBytesPerRequestMin: number
  ioBytesPerRequestMax: number
}

interface NativeBenchmarkSection {
  title: string
  description: string
  rows: Array<{
    metric: string
    jsBaseline?: number
    rustTree?: number
    rustFastPath?: number
    rustNative?: number
    unit: string
    note?: string
  }>
}

interface SourceSnippet {
  file: string
  label: string
  lineStart: number
  lineEnd: number
  code: string
}

interface BenchmarkResultDetail {
  id: string
  framework: string
  route: string
  category: string
  scenarioGroup: string | null
  path: string | null
  method: string | null
  frameworkFeatures: string[]
  categoryFeatures: string[]
  sourceFiles: string[]
  snippets: SourceSnippet[]
}

const REACTOR_NATIVE_BENCHMARKS: NativeBenchmarkSection[] = [
  {
    title: 'Template Rendering',
    description: 'WTB/template pipeline from packages/server-reactor-packages/server-reactor-native/bench-template.js; Rust tree is parse+render, Rust fast path is cached template render.',
    rows: [
      { metric: 'Simple template fast path', jsBaseline: 1603010, rustTree: 1340807, rustFastPath: 2365212, unit: 'ops/s', note: '62-byte HTML, 2 slots' },
      { metric: 'Dashboard template fast path', jsBaseline: 164056, rustTree: 161841, rustFastPath: 495279, unit: 'ops/s', note: '542-byte dashboard HTML, 15 slots' },
      { metric: 'Large 100-row template fast path', jsBaseline: 9998, rustTree: 11600, rustFastPath: 18435, unit: 'ops/s', note: '9.3KB HTML, 506 slots' },
      { metric: 'XL 500-row template fast path', jsBaseline: 2013, rustTree: 2356, rustFastPath: 3845, unit: 'ops/s', note: '47KB HTML, 2506 slots' },
    ],
  },
  {
    title: 'Escaping',
    description: 'Native HTML escaping primitives.',
    rows: [
      { metric: 'escapeHtml', jsBaseline: 1922888, rustNative: 4978471, unit: 'ops/s', note: 'single string escape' },
      { metric: 'batchEscapeHtml (100)', rustNative: 28028, unit: 'ops/s', note: '100 strings per batch' },
    ],
  },
  {
    title: 'Route Registry',
    description: 'Rust radix-tree route matching.',
    rows: [
      { metric: 'Static route /', rustNative: 1847732, unit: 'ops/s', note: 'exact static route' },
      { metric: 'Route with 1 param', rustNative: 1391718, unit: 'ops/s', note: '/api/users/:id style match' },
      { metric: 'Route with 2 params', rustNative: 1329157, unit: 'ops/s', note: 'two captured params' },
      { metric: 'Wildcard route', rustNative: 1363009, unit: 'ops/s', note: 'wildcard capture' },
      { metric: 'Route miss', rustNative: 5387013, unit: 'ops/s', note: 'miss fast path' },
    ],
  },
  {
    title: 'Shared State',
    description: 'Native shared-state set/get primitive compared with JS Map baseline.',
    rows: [
      { metric: 'SharedState set+get', jsBaseline: 111241140, rustNative: 3260136, unit: 'ops/s', note: 'native shared state bridge path' },
    ],
  },
]

const IMPLEMENTATION_FILES: Record<string, string[]> = {
  express: ['src/servers/express.ts'],
  fastify: ['src/servers/fastify.ts'],
  'reactor-noplugin': ['src/servers/reactor.tsx', 'src/components/datagrid.tsx', 'src/components/webform.tsx', 'src/components/core-feature-demo.tsx'],
  'reactor-withplugin': ['src/servers/reactor.tsx', 'src/components/datagrid.tsx', 'src/components/webform.tsx', 'src/components/core-feature-demo.tsx'],
  'reactor-custom-noplugin': ['src/servers/reactor-custom.tsx', 'src/components/datagrid.tsx', 'src/components/webform.tsx', 'src/components/core-feature-demo.tsx'],
  'reactor-custom-withplugin': ['src/servers/reactor-custom.tsx', 'src/components/datagrid.tsx', 'src/components/webform.tsx', 'src/components/core-feature-demo.tsx'],
  nunjucks: ['src/servers/nunjucks.ts', 'templates/users.html', 'templates/user_detail.html', 'templates/dashboard.html', 'templates/datagrid.html', 'templates/webform.html'],
  'fastify-ejs': ['src/servers/fastify-ejs.ts', 'templates/users.ejs', 'templates/user_detail.ejs', 'templates/dashboard.ejs', 'templates/datagrid.ejs', 'templates/webform.ejs'],
  'fastify-mvc': ['src/servers/fastify-mvc.ts', 'templates/users.ejs', 'templates/user_detail.ejs', 'templates/dashboard.ejs', 'templates/datagrid.ejs', 'templates/webform.ejs'],
}

const FASTIFY_SERIES = new Set(['fastify', 'fastify-ejs', 'fastify-mvc'])
const API_COMPARABLE_FRAMEWORKS = new Set(['express', 'fastify', 'reactor-noplugin', 'reactor-withplugin', 'reactor-custom-noplugin', 'reactor-custom-withplugin', 'spidermonkey'])
const TEMPLATE_COMPARABLE_FRAMEWORKS = new Set(['reactor-noplugin', 'reactor-withplugin', 'reactor-custom-noplugin', 'reactor-custom-withplugin', 'nunjucks', 'fastify-ejs', 'fastify-mvc'])
const REACTOR_FEATURE_COMPARABLE_FRAMEWORKS = new Set(['reactor-noplugin', 'reactor-withplugin', 'reactor-custom-noplugin', 'reactor-custom-withplugin'])

const SCENARIO_GROUPS: Array<{ group: string; label: string; categories: string[] }> = [
  { group: 'micro-overhead', label: 'Micro Overhead', categories: ['api-micro'] },
  { group: 'pure-api', label: 'Pure API', categories: ['api'] },
  { group: 'complex-api-highfreq', label: 'Complex API / Same Endpoint High-Frequency', categories: ['api-state', 'api-complex-endpoint', 'mixed'] },
  { group: 'complex-html-template', label: 'Complex HTML / Template Render', categories: ['template-html', 'template-dashboard', 'template-webform', 'template-datagrid'] },
  { group: 'structured-ui-mutation', label: 'Structured UI Mutation Update', categories: ['datagrid-mutation'] },
  { group: 'datagrid-mixed', label: 'DataGrid Mixed Full Render + Mutation', categories: ['datagrid-mixed'] },
  { group: 'reactor-feature', label: 'Reactor Feature Probes', categories: ['reactor-feature'] },
]

const FRAMEWORK_FEATURES: Record<string, string[]> = {
  express: ['JSON/API reference implementation only in the core suite', 'Plain route handlers with equivalent request and state semantics'],
  fastify: ['Primary Fastify-series JSON/API target', 'Fast JSON serialization and route dispatch baseline'],
  'reactor-noplugin': ['Full server-reactor JSX/hooks writer runtime', 'Cached tree mode with previous-tree patch/reconcile and cache reuse', 'Best fit for deep HTML/writer trees, one-endpoint refresh, and high-frequency shared endpoints', 'No Farm plugin; JSX is handled by the normal runtime compile path'],
  'reactor-withplugin': ['Full server-reactor JSX/hooks writer runtime', 'Cached tree mode with previous-tree patch/reconcile and cache reuse', 'Farm plugin optimized source generated by the independent with-plugin benchmark project', 'Shows compile-time writer/tag optimization without changing benchmark collection'],
  'reactor-custom-noplugin': ['Full server-reactor JSX/hooks writer runtime', 'Direct streaming mode via register/registerSync with mode direct', 'No previous-tree patch/reconcile and no cache reuse; each request reruns component and writer output', 'Best fit for simple APIs and one-shot responses where tree patch cost is not useful'],
  'reactor-custom-withplugin': ['Full server-reactor JSX/hooks writer runtime', 'Direct streaming mode via register/registerSync with mode direct', 'Farm plugin optimized source generated before server startup', 'Combines direct writer output with compile-time tag/template optimization'],
  nunjucks: ['Template-engine reference row for HTML categories', 'Express routing plus Nunjucks template rendering'],
  'fastify-ejs': ['Fastify-series HTML/template target', 'Fastify routing plus EJS template rendering'],
  'fastify-mvc': ['Fastify-series structured server-view target: hand-written Fastify controller/view app', 'Uses @fastify/view with EJS templates: users.ejs, user_detail.ejs, dashboard.ejs, datagrid.ejs, webform.ejs'],
}

const CATEGORY_FEATURES: Record<string, string[]> = {
  'api-micro': ['Minimum HTTP/framework overhead only', 'Kept out of normal API and mixed summaries'],
  api: ['Equivalent JSON API responses', 'Same route semantics across Express, Fastify, and Reactor variants'],
  'api-state': ['Equivalent in-memory state operations', 'Includes mutation, transfer, rebalance, and aggregate queries'],
  'api-complex-endpoint': ['One high-frequency endpoint with varied request bodies', 'Prevents the comparison from collapsing into a fixed-response microbenchmark'],
  mixed: ['Random-access API route pool', 'Ping is excluded from this group'],
  'template-html': ['HTML render path: JSX/component output vs real template engines', 'Plain string-concat Express/Fastify handlers are excluded'],
  'template-dashboard': ['Complex dashboard HTML/template render path', 'Compares component composition against template engines'],
  'template-webform': ['One endpoint form workflow: GET renders, POST mutates state and returns full HTML', 'Designed to expose tree patch/cache behavior on repeated server-side refresh'],
  'template-datagrid': ['Large HTML table render path', 'Useful for seeing deep writer/tree and template-engine cost'],
  'datagrid-mutation': ['Structured UI mutation category', 'Same user behavior: mutate server-side grid state, then return the updated DataGrid UI', 'Template/MVC rows render the view/template again; Reactor rows use their internal component, tree patch/cache, or direct writer mode where applicable', 'JSON-only mutation probes are excluded from this comparison'],
  'datagrid-mixed': ['Interleaves full datagrid render and mutation routes', 'Shows mixed behavior instead of isolated tiny handlers'],
  'reactor-feature': ['server-reactor-only capability probe', 'Hooks, islands, provider/edge, partial refresh, event handlers, and server function routes are not Fastify comparisons', 'Core feature demo runs in cached and direct mode and covers HTML tag/template flow, jsonobj tags, Download stream output, custom writer, scoped CSS mapping, useMultipart, and useServerEventHandler'],
}

const ROUTE_SNIPPET_PATTERNS: Record<string, string[]> = {
  ping: ['/api/ping', 'ApiPing'],
  'users-list': ['/api/users', 'ApiUsers', 'UserListPage'],
  'users-filter': ['/api/users', 'ApiUsers', 'UserListPage'],
  'user-by-id': ['/api/users/:id', 'ApiUserById', 'UserDetailPage'],
  echo: ['/api/echo', 'ApiEcho'],
  compute: ['/api/compute', 'ApiCompute'],
  'create-order': ['/api/orders', 'ApiCreateOrder'],
  'update-product': ['/api/products', 'ApiUpdateProduct'],
  'state-summary': ['/api/state/summary', 'summary('],
  'state-transfer': ['/api/state/transfer', 'transfer('],
  'state-rebalance': ['/api/state/rebalance', 'rebalance('],
  'workflow-same-endpoint': ['/api/workflow', 'workflow('],
  'html-user-list': ['/html/users', 'UserListPage'],
  'html-user-detail': ['/html/users/:id', 'UserDetailPage'],
  'html-dashboard': ['/html/dashboard', 'DashboardPage'],
  'html-dashboard-filter': ['/html/dashboard', 'DashboardPage'],
  'webform-view': ['/html/webform', 'WebFormPage', '<form'],
  'webform-submit': ['/html/webform', 'WebFormPage', '<form'],
  'html-datagrid': ['/html/datagrid', 'DataGridPage', 'DirectDataGridPage'],
  'html-datagrid-touch': ['/html/datagrid/touch', 'DataGridPage', 'DirectDataGridPage'],
  'html-datagrid-add-row': ['/html/datagrid/add-row', 'applyDataGridMutationFromRequest', 'DataGridPage', 'DirectDataGridPage'],
  'html-datagrid-remove-row': ['/html/datagrid/remove-row', 'applyDataGridMutationFromRequest', 'DataGridPage', 'DirectDataGridPage'],
  'html-datagrid-change-cell': ['/html/datagrid/change-cell', 'applyDataGridMutationFromRequest', 'DataGridPage', 'DirectDataGridPage'],
  'html-datagrid-reorder-rows': ['/html/datagrid/reorder-rows', 'applyDataGridMutationFromRequest', 'DataGridPage', 'DirectDataGridPage'],
  'html-datagrid-reorder-cols': ['/html/datagrid/reorder-cols', 'applyDataGridMutationFromRequest', 'DataGridPage', 'DirectDataGridPage'],
  'datagrid-mix-view': ['/html/datagrid', 'DataGridPage', 'DirectDataGridPage'],
  'datagrid-mix-touch': ['/html/datagrid/touch', 'DataGridPage', 'DirectDataGridPage'],
  'datagrid-mix-change': ['/html/datagrid/change-cell', 'applyDataGridMutationFromRequest', 'DataGridPage', 'DirectDataGridPage'],
  'datagrid-mix-reorder-rows': ['/html/datagrid/reorder-rows', 'applyDataGridMutationFromRequest', 'DataGridPage', 'DirectDataGridPage'],
  'datagrid-mix-reorder-cols': ['/html/datagrid/reorder-cols', 'applyDataGridMutationFromRequest', 'DataGridPage', 'DirectDataGridPage'],
  'html-dashboard-edge': ['/html/dashboard-edge', 'EdgeDashboardPage'],
  'html-dashboard-themed': ['/html/dashboard-themed', 'ThemedDashboardPage'],
  'island-dashboard': ['/html/island-dashboard', 'IslandDashboardPage'],
  'shadow-island-dashboard': ['/html/shadow-island-dashboard', 'ShadowIslandDashboardPage'],
  'partial-dashboard': ['/html/partial-dashboard', 'PartialDashboardPage'],
  'island-hoc-dashboard': ['/html/island-hoc-dashboard', 'IslandHocDashboardPage'],
  useonce: ['/html/useonce', 'UseOncePage'],
  'event-handler': ['/html/event-handler', 'EventHandlerPage'],
  'core-feature-html-template': ['/html/core-feature-demo', 'CoreFeatureHtmlTemplateDemo', 'CssMappingDemo', 'CustomTemplateFrame'],
  'core-feature-jsonobj': ['/api/core-feature-jsonobj', 'CoreFeatureJsonObjectDemo', '<jsonobj', 'AsyncJsonStatus'],
  'core-feature-multipart': ['/api/core-feature-multipart', 'CoreFeatureMultipartDemo', 'useMultipart', '_multipartFields'],
  'core-feature-download': ['/download/core-feature-binary', 'CoreFeatureDownloadDemo', 'Download', 'CORE_FEATURE_BINARY_PAYLOAD'],
}

function average(values: number[]): number {
  return values.length === 0 ? 0 : values.reduce((sum, value) => sum + value, 0) / values.length
}

function unique<T>(values: T[]): T[] {
  return [...new Set(values)]
}

function resolveSourceFile(file: string): string {
  if (file.startsWith(WITH_PLUGIN_SOURCE_PREFIX)) {
    return resolve(WORKSPACE_ROOT, 'packages', 'server-reactor-packages', 'benchmarks', 'server-reactor-benchmark-withplugin', file.slice(WITH_PLUGIN_SOURCE_PREFIX.length))
  }
  return resolve(BENCHMARK_ROOT, file)
}

function stripCommentsForCode(line: string, inBlock: boolean): { code: string; comment: boolean; inBlock: boolean } {
  let rest = line
  let code = ''
  let comment = false
  let block = inBlock

  while (rest.length > 0) {
    if (block) {
      comment = true
      const end = rest.indexOf('*/')
      if (end === -1) return { code, comment, inBlock: true }
      rest = rest.slice(end + 2)
      block = false
      continue
    }

    const lineComment = rest.indexOf('//')
    const blockComment = rest.indexOf('/*')
    if (lineComment !== -1 && (blockComment === -1 || lineComment < blockComment)) {
      code += rest.slice(0, lineComment)
      return { code, comment: true, inBlock: false }
    }
    if (blockComment !== -1) {
      code += rest.slice(0, blockComment)
      comment = true
      rest = rest.slice(blockComment + 2)
      block = true
      continue
    }
    code += rest
    return { code, comment, inBlock: false }
  }

  return { code, comment, inBlock: block }
}

function externalImportName(specifier: string): string | null {
  if (specifier.startsWith('.') || specifier.startsWith('/') || specifier.startsWith('node:')) return null
  return specifier.startsWith('@') ? specifier.split('/').slice(0, 2).join('/') : specifier.split('/')[0]
}

function implementationFilesForFramework(framework: string): string[] {
  const baseFiles = IMPLEMENTATION_FILES[framework] ?? []
  const pluginFiles = framework.includes('withplugin') ? WITH_PLUGIN_SOURCE_FILES : []
  return unique([...baseFiles, ...pluginFiles])
}

function analyzeImplementation(framework: string, files: string[], results: BenchResultForReport[]): ImplementationMetric {
  let totalLines = 0
  let sourceLines = 0
  let commentLines = 0
  let blankLines = 0
  let totalChars = 0
  let codeChars = 0
  let cyclomaticComplexity = 1
  let importCount = 0
  const externalDependencies = new Set<string>()
  const tokens: string[] = []

  for (const file of files) {
    const absolute = resolveSourceFile(file)
    if (!existsSync(absolute)) continue
    const content = readFileSync(absolute, 'utf8')
    totalChars += content.length
    const lines = content.split(/\r?\n/)
    totalLines += lines.length

    let inBlock = false
    for (const line of lines) {
      const analyzed = stripCommentsForCode(line, inBlock)
      inBlock = analyzed.inBlock
      const code = analyzed.code.trim()
      if (code.length === 0) {
        if (analyzed.comment) commentLines++
        else blankLines++
        continue
      }
      sourceLines++
      codeChars += code.length
      if (analyzed.comment) commentLines++
      tokens.push(...(code.match(/[A-Za-z_$][\w$]*|\d+(?:\.\d+)?|==={0,1}|!==?|&&|\|\||[+\-*/%<>]=?|[{}()[\].,:?]/g) ?? []))
      cyclomaticComplexity += code.match(/\b(if|for|while|case|catch)\b/g)?.length ?? 0
      cyclomaticComplexity += code.match(/&&|\|\||\?/g)?.length ?? 0

      for (const match of code.matchAll(/\bimport\b[\s\S]*?\bfrom\s+['"]([^'"]+)['"]/g)) {
        importCount++
        const dep = externalImportName(match[1])
        if (dep) externalDependencies.add(dep)
      }
      for (const match of code.matchAll(/\brequire\(['"]([^'"]+)['"]\)/g)) {
        importCount++
        const dep = externalImportName(match[1])
        if (dep) externalDependencies.add(dep)
      }
    }
  }

  const vocabulary = new Set(tokens).size || 1
  const halsteadVolume = tokens.length > 0 ? tokens.length * Math.log2(vocabulary) : 0
  const commentPercent = totalLines > 0 ? commentLines / totalLines : 0
  const maintainabilityRaw = 171
    - 5.2 * Math.log(Math.max(halsteadVolume, 1))
    - 0.23 * cyclomaticComplexity
    - 16.2 * Math.log(Math.max(sourceLines, 1))
    + 50 * Math.sin(Math.sqrt(2.4 * commentPercent))
  const maintainabilityIndex = Math.max(0, Math.min(100, (maintainabilityRaw * 100) / 171))
  const fileFanout = files.length
  const complexityDensity = sourceLines > 0 ? cyclomaticComplexity / sourceLines : 0
  const ownResults = results.filter(result => result.framework === framework)

  return {
    framework,
    scope: 'benchmark implementation files',
    files,
    coveredCategories: unique(ownResults.map(result => result.category)),
    resultCount: ownResults.length,
    totalLines,
    sourceLines,
    commentLines,
    blankLines,
    totalChars,
    codeChars,
    cyclomaticComplexity,
    maintainabilityIndex,
    localityScore: Math.max(0, Math.min(100, 112 - fileFanout * 12)),
    cohesionScore: Math.max(0, Math.min(100, 100 - Math.max(0, fileFanout - 2) * 8 - Math.max(0, complexityDensity - 0.08) * 180)),
    directnessScore: Math.max(0, Math.min(100, 105 - importCount * 1.8 - externalDependencies.size * 4 - Math.max(0, fileFanout - 1) * 3)),
    importCount,
    externalDependencyCount: externalDependencies.size,
    externalDependencies: [...externalDependencies].sort(),
  }
}

function implementationMetrics(results: BenchResultForReport[]): ImplementationMetric[] {
  return unique(results.map(result => result.framework))
    .filter(framework => IMPLEMENTATION_FILES[framework])
    .map(framework => analyzeImplementation(framework, implementationFilesForFramework(framework), results))
}

function detailId(result: Pick<BenchResultForReport, 'framework' | 'category' | 'route'>): string {
  return `${result.framework}::${result.category}::${result.route}`
}

function scenarioGroupForCategory(category: string): string | null {
  return SCENARIO_GROUPS.find(group => group.categories.includes(category))?.group ?? null
}

function isComparableFrameworkForCategory(framework: string, category: string): boolean {
  if (category === 'api-micro' || category === 'api' || category === 'api-state' || category === 'api-complex-endpoint' || category === 'mixed') {
    return API_COMPARABLE_FRAMEWORKS.has(framework)
  }
  if (category === 'template-html' || category === 'template-dashboard' || category === 'template-webform' || category === 'template-datagrid' || category === 'datagrid-mutation' || category === 'datagrid-mixed') {
    return TEMPLATE_COMPARABLE_FRAMEWORKS.has(framework)
  }
  if (category === 'reactor-feature') return REACTOR_FEATURE_COMPARABLE_FRAMEWORKS.has(framework)
  return false
}

function routeForResult(result: BenchResultForReport, routes: BenchRouteForReport[]): BenchRouteForReport | undefined {
  if (result.category === 'mixed') return { name: result.route, path: 'mixed route pool', method: 'MIXED', category: 'mixed' }
  return routes.find(route => route.name === result.route)
}

function snippetPatterns(result: BenchResultForReport, route: BenchRouteForReport | undefined, file: string): string[] {
  const patterns = ROUTE_SNIPPET_PATTERNS[result.route] ?? []
  const routePatterns = route?.path && route.path !== 'mixed route pool' ? [route.path] : []
  const categoryPatterns = result.category === 'mixed' ? ['MIXED_ROUTE_POOL', 'runMixedBench'] : []
  const pluginPatterns = file.startsWith(WITH_PLUGIN_SOURCE_PREFIX) ? ['generateWithPluginSources', 'transformServerReactorJsx', 'serverFile'] : []
  const templateFallbacks = file.includes('/templates/') || file.startsWith('templates/') ? ['<table', '<form', '<%=', '{{', '{%'] : []
  return unique([...pluginPatterns, ...routePatterns, ...patterns, ...categoryPatterns, ...templateFallbacks])
}

function isImportLine(line: string): boolean {
  return /^\s*import\b/.test(line)
}

function isIdentifierPattern(pattern: string): boolean {
  return /^[A-Za-z_$][\w$]*$/.test(pattern)
}

function findPatternLine(lines: string[], pattern: string): number {
  if (isIdentifierPattern(pattern)) {
    const declaration = new RegExp(`\\b(?:export\\s+)?(?:async\\s+)?function\\s+${pattern}\\b|\\b(?:const|let|var|class)\\s+${pattern}\\b`)
    const declarationIndex = lines.findIndex(line => declaration.test(line))
    if (declarationIndex !== -1) return declarationIndex

    const jsxUse = new RegExp(`<${pattern}\\b`)
    const jsxIndex = lines.findIndex(line => !isImportLine(line) && jsxUse.test(line))
    if (jsxIndex !== -1) return jsxIndex
  }

  return lines.findIndex(line => pattern && line.includes(pattern) && !isImportLine(line))
}

function findBlockEnd(lines: string[], start: number): number {
  let openLine = -1
  for (let i = start; i < lines.length; i++) {
    if (lines[i].includes('{')) {
      openLine = i
      break
    }
    if (i > start + 6) break
  }
  if (openLine === -1) return start

  let depth = 0
  let sawOpen = false
  for (let i = openLine; i < lines.length; i++) {
    const line = lines[i]
    for (let j = 0; j < line.length; j++) {
      const char = line[j]
      if (char === '{') {
        depth++
        sawOpen = true
      } else if (char === '}') {
        depth--
        if (sawOpen && depth === 0) return i
      }
    }
  }
  return Math.min(lines.length - 1, start + 24)
}

function includeLeadingDocComment(lines: string[], start: number): number {
  let current = start
  while (current > 0 && lines[current - 1].trim() === '') current--
  if (current > 0 && lines[current - 1].trim().endsWith('*/')) {
    current--
    while (current > 0 && !lines[current].includes('/**') && !lines[current].includes('/*')) current--
  }
  return current
}

function sourceSnippet(file: string, patterns: string[], contextLines = 6): SourceSnippet | null {
  const absolute = resolveSourceFile(file)
  if (!existsSync(absolute)) return null
  const lines = readFileSync(absolute, 'utf8').split(/\r?\n/)
  let index = -1
  let label = file
  for (const pattern of patterns) {
    index = findPatternLine(lines, pattern)
    if (index !== -1) {
      label = pattern
      break
    }
  }
  if (index === -1) return null

  const isDeclaration = /^\s*(?:export\s+)?(?:async\s+)?function\b|\s*(?:export\s+)?(?:const|let|var|class)\b/.test(lines[index])
  const blockEnd = isDeclaration ? findBlockEnd(lines, index) : index
  const start = isDeclaration ? includeLeadingDocComment(lines, index) : Math.max(0, index - contextLines)
  const end = isDeclaration ? blockEnd + 1 : Math.min(lines.length, index + contextLines + 1)
  return {
    file,
    label,
    lineStart: start + 1,
    lineEnd: end,
    code: lines.slice(start, end).join('\n'),
  }
}

function resultDetails(results: BenchResultForReport[], routes: BenchRouteForReport[]): BenchmarkResultDetail[] {
  return results.map(result => {
    const route = routeForResult(result, routes)
    const sourceFiles = implementationFilesForFramework(result.framework)
    const snippets: SourceSnippet[] = []
    for (const file of sourceFiles) {
      const snippet = sourceSnippet(file, snippetPatterns(result, route, file))
      if (snippet) snippets.push(snippet)
      if (snippets.length >= 4) break
    }
    return {
      id: detailId(result),
      framework: result.framework,
      route: result.route,
      category: result.category,
      scenarioGroup: scenarioGroupForCategory(result.category),
      path: route?.path ?? null,
      method: route?.method ?? null,
      frameworkFeatures: FRAMEWORK_FEATURES[result.framework] ?? [],
      categoryFeatures: CATEGORY_FEATURES[result.category] ?? [],
      sourceFiles,
      snippets,
    }
  })
}

function frameworkSummaries(results: BenchResultForReport[]): FrameworkSummary[] {
  return unique(results.map(result => result.framework)).map(framework => {
    const rows = results.filter(result => result.framework === framework)
    return {
      framework,
      routeCount: rows.length,
      averageRequestsPerSec: average(rows.map(result => result.requestsPerSec)),
      averageLatencyMs: average(rows.map(result => result.latencyAvg)),
      p99LatencyMs: average(rows.map(result => result.latencyP99)),
      totalErrors: rows.reduce((sum, result) => sum + result.errors, 0),
      totalTimeouts: rows.reduce((sum, result) => sum + result.timeouts, 0),
      totalNon2xx: rows.reduce((sum, result) => sum + (result.non2xx ?? 0), 0),
    }
  })
}

function categorySummaries(results: BenchResultForReport[]): CategorySummary[] {
  return unique(results.map(result => result.category)).map(category => {
    const rows = results.filter(result => result.category === category && isComparableFrameworkForCategory(result.framework, category))
    const byFramework = unique(rows.map(result => result.framework)).map(framework => {
      const frameworkRows = rows.filter(result => result.framework === framework)
      return {
        framework,
        resultCount: frameworkRows.length,
        averageRequestsPerSec: average(frameworkRows.map(result => result.requestsPerSec)),
        averageLatencyMs: average(frameworkRows.map(result => result.latencyAvg)),
        averageLatencyP99Ms: average(frameworkRows.map(result => result.latencyP99)),
      }
    }).sort((a, b) => b.averageRequestsPerSec - a.averageRequestsPerSec)
    const bestRequestsPerSec = byFramework[0]?.averageRequestsPerSec ?? 0
    const toPerformance = (row: typeof byFramework[number] | undefined): FrameworkCategoryPerformance | null => row ? {
      framework: row.framework,
      resultCount: row.resultCount,
      requestsPerSec: row.averageRequestsPerSec,
      percentOfBest: bestRequestsPerSec > 0 ? (row.averageRequestsPerSec / bestRequestsPerSec) * 100 : 0,
      latencyAvgMs: row.averageLatencyMs,
      latencyP99Ms: row.averageLatencyP99Ms,
    } : null
    const pickFramework = (framework: string): FrameworkCategoryPerformance | null => toPerformance(byFramework.find(item => item.framework === framework))

    return {
      category,
      resultCount: rows.length,
      frameworks: byFramework.map(row => row.framework),
      averageRequestsPerSec: average(rows.map(result => result.requestsPerSec)),
      averageLatencyMs: average(rows.map(result => result.latencyAvg)),
      bestFramework: byFramework[0]?.framework ?? null,
      bestRequestsPerSec,
      fastifySeriesBaseline: toPerformance(byFramework.find(row => FASTIFY_SERIES.has(row.framework))),
      reactorNoPlugin: pickFramework('reactor-noplugin'),
      reactorWithPlugin: pickFramework('reactor-withplugin'),
      reactorCustomNoPlugin: pickFramework('reactor-custom-noplugin'),
      reactorCustomWithPlugin: pickFramework('reactor-custom-withplugin'),
      reactor: pickFramework('reactor-noplugin'),
      reactorCustom: pickFramework('reactor-custom-noplugin'),
    }
  })
}

function scenarioGroupSummaries(results: BenchResultForReport[]): ScenarioGroupSummary[] {
  return SCENARIO_GROUPS.map(group => {
    const rows = results.filter(result => group.categories.includes(result.category) && isComparableFrameworkForCategory(result.framework, result.category))
    const byFramework = unique(rows.map(result => result.framework)).map(framework => {
      const frameworkRows = rows.filter(result => result.framework === framework)
      return { framework, averageRequestsPerSec: average(frameworkRows.map(result => result.requestsPerSec)) }
    }).filter(row => row.averageRequestsPerSec > 0).sort((a, b) => b.averageRequestsPerSec - a.averageRequestsPerSec)
    return {
      group: group.group,
      label: group.label,
      categories: group.categories,
      resultCount: rows.length,
      frameworks: byFramework.map(row => row.framework),
      bestFramework: byFramework[0]?.framework ?? null,
      bestRequestsPerSec: byFramework[0]?.averageRequestsPerSec ?? 0,
      averageRequestsPerSec: average(rows.map(result => result.requestsPerSec)),
      averageLatencyMs: average(rows.map(result => result.latencyAvg)),
    }
  }).filter(group => group.resultCount > 0)
}

function resultContractHash(result: BenchResultForReport): string | null {
  return result.responseProbe?.contractHash ?? result.mixedProbe?.contractHash ?? null
}

function resultSemanticContractHash(result: BenchResultForReport): string | null {
  return result.responseProbe?.semanticContractHash ?? result.mixedProbe?.semanticContractHash ?? null
}

function resultBodyHash(result: BenchResultForReport): string | null {
  return result.responseProbe?.bodyHash ?? result.mixedProbe?.bodyHash ?? null
}

function resultExpectedKind(result: BenchResultForReport): string | null {
  if (result.responseProbe) return result.responseProbe.expectedKind
  if (!result.mixedProbe) return null
  return Object.entries(result.mixedProbe.expectedKinds)
    .filter(([, count]) => count > 0)
    .map(([kind, count]) => `${kind}:${count}`)
    .join(',')
}

function resultBodyBytes(result: BenchResultForReport): number {
  return result.responseProbe?.bodyBytes ?? result.mixedProbe?.bodyBytesTotal ?? 0
}

function resultIoBytesPerRequest(result: BenchResultForReport): number {
  return result.ioBytesPerRequest ?? (result.requestsPerSec > 0 ? result.throughputBytes / result.requestsPerSec : 0)
}

function responseContractSummaries(results: BenchResultForReport[]): ResponseContractSummary[] {
  const groups = new Map<string, BenchResultForReport[]>()
  for (const result of results) {
    const key = `${result.category}::${result.route}`
    const rows = groups.get(key)
    if (rows) rows.push(result)
    else groups.set(key, [result])
  }

  return [...groups.entries()].map(([key, rows]) => {
    const [category, route] = key.split('::')
    const bodyHashes = unique(rows.map(resultBodyHash).filter(Boolean) as string[])
    const contractHashes = unique(rows.map(resultContractHash).filter(Boolean) as string[])
    const semanticContractHashes = unique(rows.map(resultSemanticContractHash).filter(Boolean) as string[])
    const requestContractHashes = unique(rows.map(result => result.requestProbe?.contractHash).filter(Boolean) as string[])
    const requestSemanticContractHashes = unique(rows.map(result => result.requestProbe?.semanticContractHash).filter(Boolean) as string[])
    const bodyBytes = rows.map(resultBodyBytes).filter(value => value > 0)
    const ioBytes = rows.map(resultIoBytesPerRequest).filter(value => value > 0)
    return {
      category,
      route,
      resultCount: rows.length,
      frameworks: rows.map(row => row.framework),
      expectedKinds: unique(rows.map(resultExpectedKind).filter(Boolean) as string[]),
      bodyHashes,
      bodyHashesEqual: bodyHashes.length <= 1,
      contractHashes,
      contractsEqual: contractHashes.length <= 1,
      semanticContractHashes,
      semanticContractsEqual: semanticContractHashes.length <= 1,
      requestContractHashes,
      requestContractsEqual: requestContractHashes.length === 0 ? null : requestContractHashes.length <= 1,
      requestSemanticContractHashes,
      requestSemanticContractsEqual: requestSemanticContractHashes.length === 0 ? null : requestSemanticContractHashes.length <= 1,
      bodyBytesMin: bodyBytes.length ? Math.min(...bodyBytes) : 0,
      bodyBytesMax: bodyBytes.length ? Math.max(...bodyBytes) : 0,
      ioBytesPerRequestMin: ioBytes.length ? Math.min(...ioBytes) : 0,
      ioBytesPerRequestMax: ioBytes.length ? Math.max(...ioBytes) : 0,
    }
  })
}

function buildReport(options: WriteBenchmarkReportOptions) {
  const exactRouteRows = exactRouteRuntimeRows(options.results)
  const duplicateRouteRows = exactRouteRows
    .filter(row => row.duplicateFrameworks.length > 0)
    .map(row => ({
      category: row.category,
      route: row.route,
      duplicateFrameworks: row.duplicateFrameworks,
    }))
  return {
    schemaVersion: BENCHMARK_REPORT_SCHEMA_VERSION,
    schema: BENCHMARK_REPORT_SCHEMA,
    benchmark: 'server-reactor-benchmark',
    generatedAt: options.endedAt,
    command: options.command,
    config: {
      durationSeconds: options.durationSeconds,
      mixedDurationSeconds: options.mixedDurationSeconds,
      connections: options.connections,
      pipelining: options.pipelining,
      routeCount: options.routes.length,
      mixedRouteCount: options.mixedRouteCount,
    },
    methodology: {
      comparisonScope: 'category-local',
      rules: [
        'The standard report is a full HTTP IO-flow benchmark measured with autocannon: request parse, framework routing, component/template execution, writer serialization, and HTTP response are all included.',
        'api-micro is isolated from real workload summaries; it only shows minimum HTTP/framework overhead for hello-world style routes.',
        'JSON API routes compare equivalent JSON responses across Express, Fastify, and Reactor variants; template-engine frameworks stay in HTML/template categories.',
        'api-complex-endpoint uses one high-frequency API endpoint with varied request bodies so it does not collapse into a repeated fixed-response microbenchmark.',
        'The primary comparison target is the Fastify series: Fastify for JSON/API, Fastify+EJS and a hand-written Fastify controller/view EJS implementation for structured server views.',
        'HTML template routes compare server-reactor JSX against real template engines only; plain Express/Fastify string concatenation is excluded.',
        'DataGrid mutation and WebForm categories belong to structured UI/template capability groups; plain Express/Fastify handlers are excluded from those groups.',
        'template-webform uses one endpoint: GET renders the form, POST application/x-www-form-urlencoded mutates state and returns the full HTML form.',
        'Reactor-only hooks/island/provider/event-handler probes are isolated in reactor-feature; core-feature routes run in both cached tree mode and direct streaming mode to verify runtime feature parity.',
        'Same-route comparison requires the same method/path, request variants, status/kind, and semantic response contract. Exact bytes and strict body hashes are recorded separately because equivalent JSON may serialize with different byte shape or payload size.',
        'The runner records response kind, status, content type, body byte length, exact body hash, strict render-shape hash, and semantic feature/data hash for each measured route.',
        'Throughput is reported as HTTP bytes per second. IO bytes/request is derived from autocannon throughput divided by req/s so similar req/s with different payload sizes stays visible.',
        'Response Contract Checks flags exact body equality, strict render-shape equality, semantic equality, request variant equality, body bytes, and IO bytes/request separately.',
        'Runtime coverage and row-health summaries are exported in the report JSON: same-route coverage counts expected/measured/missing rows, and row health reports duplicate route/runtime rows plus any rows with errors, timeouts, or non-2xx responses.',
        'CPU effect and memory effect are exact-row metrics only: the row HTTP req/s is divided by that runtime process tree effective CPU cores or RSS MB. There is no cross-route or cross-category average effect number.',
        'Charts are split by scenario group: micro overhead, pure API, complex HTML/template, complex high-frequency API, and reactor-only feature probes.',
        'Implementation quality uses static-code proxies: maintainability index, source size, logic locality, cohesion, and directness. These are not runtime performance numbers.',
      ],
    },
    environment: {
      node: process.version,
      platform: platform(),
      arch: arch(),
      release: release(),
      cpuModel: cpus()[0]?.model ?? 'unknown',
      cpuCount: cpus().length,
      totalMemoryBytes: totalmem(),
    },
    frameworks: options.frameworks.map(name => ({
      name,
      description: options.frameworkDescriptions[name] ?? name,
    })),
    routes: options.routes,
    results: options.results,
    resourceMetrics: options.resourceMetrics || [],
    nativeBenchmarks: REACTOR_NATIVE_BENCHMARKS,
    details: {
      results: resultDetails(options.results, options.routes),
    },
    summaries: {
      frameworks: frameworkSummaries(options.results),
      categories: categorySummaries(options.results),
      scenarioGroups: scenarioGroupSummaries(options.results),
      implementationMetrics: implementationMetrics(options.results),
      responseContracts: responseContractSummaries(options.results),
      runtimeCoverage: sameRouteRuntimeCoverage(options.results),
      runtimeRowHealth: {
        duplicateRouteRows,
        unhealthyRows: unhealthyRuntimeRows(options.results),
      },
    },
  }
}

export function writeBenchmarkReport(options: WriteBenchmarkReportOptions): { jsonPath?: string } {
  const written: { jsonPath?: string } = {}
  const report = buildReport(options)

  if (options.jsonPath) {
    mkdirSync(dirname(options.jsonPath), { recursive: true })
    writeFileSync(options.jsonPath, `${JSON.stringify(report, null, 2)}\n`)
    written.jsonPath = options.jsonPath
  }

  return written
}
