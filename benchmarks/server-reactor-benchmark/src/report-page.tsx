import * as echarts from 'echarts'

import {
  useRequest,
  useQueryValue,
  type ifromstring,
  type itostring,
  type WriterNode,
} from 'server-reactor'
import { Partial, useCSS } from 'server-reactor-stdlib'

import { exactRouteRuntimeRows, sameRouteRuntimeCoverage, strictRuntimeExpected, unhealthyRuntimeRows } from './runtime-coverage.js'

export type ResultRow = {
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
  non2xx?: number
  responseProbe?: {
    statusCode: number
    contentType: string
    bodyBytes: number
    bodyHash: string
    contractHash: string
    semanticContractHash: string
    expectedKind: string
  }
  mixedProbe?: {
    routeCount: number
    probedRoutes: number
    bodyBytesTotal: number
    bodyHash: string
    contractHash: string
    semanticContractHash: string
  }
}

type FrameworkSummary = {
  framework: string
  routeCount: number
  averageRequestsPerSec: number
  averageLatencyMs: number
  p99LatencyMs: number
  totalErrors: number
  totalTimeouts: number
  totalNon2xx: number
}

type CategorySummary = {
  category: string
  resultCount: number
  frameworks: string[]
  bestFramework: string | null
  bestRequestsPerSec: number
  fastifySeriesBaseline?: Perf | null
  reactorNoPlugin?: Perf | null
  reactorWithPlugin?: Perf | null
  reactorCustomNoPlugin?: Perf | null
  reactorCustomWithPlugin?: Perf | null
}

type Perf = {
  framework: string
  resultCount: number
  requestsPerSec: number
  percentOfBest: number
  latencyAvgMs: number
  latencyP99Ms: number
}

type ScenarioGroupSummary = {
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

type ImplementationMetric = {
  framework: string
  resultCount: number
  coveredCategories: string[]
  files: string[]
  sourceLines: number
  codeChars: number
  cyclomaticComplexity: number
  maintainabilityIndex: number
  localityScore: number
  cohesionScore: number
  directnessScore: number
  externalDependencies: string[]
}

type ComparableImplementationMetric = {
  category: string
  framework: string
  resultCount: number
  files: string[]
  supportFiles: string[]
  snippetCount: number
  supportSnippetCount: number
  unmatchedResults: number
  keyCodeLines: number
  keyCodeChars: number
  supportCodeLines: number
  supportCodeChars: number
  averageLinesPerResult: number
}

type ImplementationGridRow = {
  id: string
  category: string
  framework: string
  resultCount: number
  footprintLines: number
  footprintChars: number
  supportLines: number
  supportChars: number
  fileCount: number
  supportFileCount: number
  files: string[]
  supportFiles: string[]
  snippetCount: number
  supportSnippetCount: number
  matchedRoutes: number
  unmatchedResults: number
  averageLinesPerResult: number
}

type ResponseContractSummary = {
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
  bodyBytesMin: number
  bodyBytesMax: number
  ioBytesPerRequestMin: number
  ioBytesPerRequestMax: number
}

type NativeBenchmarkSection = {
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

type RuntimeResourceMetric = {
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

type DetailRow = {
  id: string
  framework: string
  route: string
  category: string
  path: string | null
  method: string | null
  frameworkFeatures: string[]
  categoryFeatures: string[]
  sourceFiles: string[]
  snippets: Array<{
    file: string
    label: string
    lineStart: number
    lineEnd: number
    code: string
  }>
}

class DetailModalQuery implements itostring, ifromstring<DetailModalQuery> {
  constructor(public id = '') {}

  toString(): string {
    return this.id
  }

  fromString(value: string): DetailModalQuery {
    return new DetailModalQuery(value)
  }
}

export type DetailPageData = {
  row: ResultRow
  detail?: DetailRow
  sourcePage: BenchmarkReportPageDef
}

export type BenchmarkReportData = {
  schemaVersion: number
  schema?: { version: number; name: string; parityCommand?: string; packageParityCommand?: string; addedFields: string[]; fieldDescriptions?: Record<string, string> }
  generatedAt: string
  command: string[]
  config: {
    durationSeconds: number
    mixedDurationSeconds: number
    connections: number
    pipelining: number
    routeCount: number
    mixedRouteCount: number
  }
  frameworks: Array<{ name: string; description: string }>
  results: ResultRow[]
  resourceMetrics?: RuntimeResourceMetric[]
  nativeBenchmarks?: NativeBenchmarkSection[]
  details?: { results?: DetailRow[] }
  summaries: {
    frameworks: FrameworkSummary[]
    categories: CategorySummary[]
    scenarioGroups: ScenarioGroupSummary[]
    implementationMetrics: ImplementationMetric[]
    responseContracts: ResponseContractSummary[]
    runtimeCoverage?: Array<{ framework: string; expected: number; measured: number; missing: number; missingRoutes: string[]; coverage: number }>
    runtimeRowHealth?: {
      duplicateRouteRows: Array<{ category: string; route: string; duplicateFrameworks: string[] }>
      unhealthyRows: Array<{ framework: string; category: string; route: string; errors: number; timeouts: number; non2xx: number }>
    }
  }
}

export type ReportPageId =
  | 'api'
  | 'complex-api'
  | 'html-template'
  | 'micro'
  | 'runtime-compare'
  | 'native-runtime'
  | 'reactor-feature'
  | 'implementation'
  | 'contracts'

export type BenchmarkReportPageDef = {
  id: ReportPageId
  label: string
  path: string
  title: string
  description: string
  categories?: readonly string[]
  kind: 'results' | 'runtime' | 'native' | 'implementation' | 'contracts'
}

export const REPORT_PAGE_DEFS: readonly BenchmarkReportPageDef[] = [
  {
    id: 'api',
    label: 'API',
    path: '/api',
    title: 'Pure API Page',
    description: 'Only normal JSON API routes are shown here. Ping and very small requests live in Micro, because they are not representative application endpoints.',
    categories: ['api'],
    kind: 'results',
  },
  {
    id: 'complex-api',
    label: 'Complex API',
    path: '/complex-api',
    title: 'Complex / High Frequency Endpoint Page',
    description: 'Stateful API, mixed route batches, and high-frequency one-endpoint mutation cases are compared here under equivalent request contracts.',
    categories: ['api-state', 'api-complex-endpoint', 'mixed'],
    kind: 'results',
  },
  {
    id: 'html-template',
    label: 'HTML Template',
    path: '/html-template',
    title: 'Complex HTML Template Page',
    description: 'Only HTML/template, dashboard, webform, datagrid, and datagrid mutation cases are shown here. Fastify rows use template engines where Reactor uses the Server Reactor runtime model.',
    categories: ['template-html', 'template-dashboard', 'template-webform', 'template-datagrid', 'datagrid-mutation', 'datagrid-mixed'],
    kind: 'results',
  },
  {
    id: 'micro',
    label: 'Micro',
    path: '/micro',
    title: 'Micro Overhead Page',
    description: 'Very small ping-style endpoints are isolated because they mostly measure framework dispatch overhead rather than real application work.',
    categories: ['api-micro'],
    kind: 'results',
  },
  {
    id: 'runtime-compare',
    label: 'Runtime Compare',
    path: '/runtime-compare',
    title: 'Runtime Comparison Page',
    description: 'Compares standard runtime rows, custom/direct runtime rows, plugin rows, external framework rows, reactor-libreactor-sm rows, and server-reactor-native-napi rows from the same report data.',
    kind: 'runtime',
  },
  {
    id: 'native-runtime',
    label: 'Native Runtime',
    path: '/native-runtime',
    title: 'Native Runtime Building-Block Page',
    description: 'server-reactor-native measurements use native template, escaping, route-registry, and shared-state microbenchmarks. This is runtime acceleration data, not a UI-framework view. All runtime tracks use the same WriterNode model: the standard runtime can extend custom writer nodes/tags, and native runtimes can attach their own XML/markup writer set. The current plugin optimization path is mainly for HTML and API.',
    kind: 'native',
  },
  {
    id: 'reactor-feature',
    label: 'Reactor Feature',
    path: '/reactor-feature',
    title: 'Reactor Feature Page',
    description: 'Reactor-only feature probes cover the full writer runtime: HTML tags, jsonobj, custom writer, Download stream, CSS scopes, hooks, and server/client function calls.',
    categories: ['reactor-feature'],
    kind: 'results',
  },
  {
    id: 'implementation',
    label: 'Implementation',
    path: '/implementation',
    title: 'Implementation / Maintainability Page',
    description: 'Code lines, code characters, source locality, cohesion, directness, maintainability, and dependency footprint are shown separately from raw throughput.',
    kind: 'implementation',
  },
  {
    id: 'contracts',
    label: 'Contracts',
    path: '/contracts',
    title: 'Response Contract Page',
    description: 'Body shape, semantic contract, exact body hash, request variants, body bytes, and IO bytes/request are checked here so comparisons stay symmetric.',
    kind: 'contracts',
  },
]

export function getBenchmarkReportPage(page: string | undefined): BenchmarkReportPageDef {
  return REPORT_PAGE_DEFS.find(def => def.id === page || def.path === page) ?? REPORT_PAGE_DEFS[0]
}

export function getBenchmarkReportPagePath(page: string | undefined): string {
  return getBenchmarkReportPage(page).path
}

export function getBenchmarkReportPageForPath(path: string | undefined): BenchmarkReportPageDef {
  return REPORT_PAGE_DEFS.find(def => def.path === path) ?? REPORT_PAGE_DEFS[0]
}

export function getBenchmarkReportPageForCategory(category: string): BenchmarkReportPageDef {
  return REPORT_PAGE_DEFS.find(def => def.categories?.includes(category)) ?? REPORT_PAGE_DEFS[0]
}

export function getBenchmarkResultId(row: Pick<ResultRow, 'framework' | 'category' | 'route'>): string {
  return `${row.framework}::${row.category}::${row.route}`
}

export function getBenchmarkResultDetailPath(row: Pick<ResultRow, 'framework' | 'category' | 'route'>): string {
  return `/detail/${encodeURIComponent(getBenchmarkResultId(row))}`
}

export function getBenchmarkDetailPageData(report: BenchmarkReportData, id: string): DetailPageData | null {
  const row = (report.results || []).find(item => getBenchmarkResultId(item) === id)
  if (!row) return null
  return {
    row,
    detail: report.details?.results?.find(detail => detail.id === id),
    sourcePage: getBenchmarkReportPageForCategory(row.category),
  }
}

type PageSelection = {
  page: ReportPageId
  path: string
}

function selectBenchmarkReportPage(args: any): PageSelection {
  const page = getBenchmarkReportPage(String(args?.page || 'api'))
  return { page: page.id, path: page.path }
}

// Minimal CSS for code blocks (replaces STDUI_CSS dependency — core benchmark
// must not depend on server-reactor-html-stdui).
const CORE_CSS = `
.stdui-codeblock{background:#0d1117;color:#c9d1d9;border-radius:8px;padding:12px 16px;overflow:auto;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:13px;line-height:1.5}
.stdui-codeblock .code-meta{color:#8b949e;font-size:11px;display:block;margin-bottom:6px}
.stdui-codeblock .code-path{color:#58a6ff}
.stdui-codeblock code{background:transparent;padding:0;color:inherit}
`

const REPORT_STYLE = `
:root{color-scheme:light;font-family:Inter,ui-sans-serif,system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;--bg:#f4f6f8;--ink:#172033;--muted:#64748b;--line:#d8dee9;--panel:#fff;--blue:#2563eb;--green:#16a34a;--red:#dc2626;--amber:#d97706}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--ink)}
header{background:#111827;color:#fff;padding:22px 32px}
h1{margin:0;font-size:24px;letter-spacing:0}
h2{margin:0 0 14px;font-size:18px;letter-spacing:0}
h3{margin:0 0 10px;font-size:15px;letter-spacing:0}
main{max-width:1440px;margin:0 auto;padding:22px 28px 44px}
button{font:inherit}
code{background:#e8edf5;border-radius:4px;padding:2px 5px;overflow-wrap:anywhere}
.meta{margin-top:8px;color:#334155;font-size:13px;overflow-wrap:anywhere}
.meta code{background:#dbe4f0;color:#0f172a}
header .meta{color:#dbe4f0}
header .meta code{background:#1f2937;color:#f8fafc;border:1px solid #334155}
.report-nav{display:flex;flex-wrap:wrap;gap:8px;margin-top:16px}
.report-nav button{border:1px solid #475569;background:#1f2937;color:#e5e7eb;border-radius:8px;padding:8px 10px;cursor:pointer;font-size:13px;text-decoration:none}
.report-nav button:hover{background:#374151}
.report-nav button.active{background:#fff;color:#111827;border-color:#fff;font-weight:700}
[data-partial][data-reactor-loading="true"]{position:relative;min-height:160px}
[data-partial][data-reactor-loading="true"]::before{content:"Loading...";position:absolute;inset:0;z-index:20;display:grid;place-items:center;background:rgba(244,246,248,.9);color:#174ea6;font-size:18px;font-weight:750;border:1px solid #b8c8e8;border-radius:8px}
[data-reactor-loading="true"]{cursor:wait}
.page-title{display:flex;align-items:flex-start;justify-content:space-between;gap:16px;margin-bottom:16px}
.page-title h2{margin:0 0 6px;font-size:20px}
.page-label{display:inline-block;border:1px solid #cbd5e1;border-radius:999px;padding:4px 9px;background:#fff;color:#334155;font-size:12px;white-space:nowrap}
.summary{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:12px;margin-bottom:18px}
.card,.panel{background:var(--panel);border:1px solid var(--line);border-radius:6px;padding:14px}
.card strong{display:block;font-size:23px;margin-top:4px;color:#0f172a}
.muted{color:var(--muted);font-size:13px}
.notice{background:#fff7ed;border:1px solid #fed7aa;color:#9a3412;border-radius:8px;padding:12px 14px;margin:0 0 16px}
.notice strong{color:#7c2d12}
.charts{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}
.echarts-frame{width:100%;overflow:hidden}
.echarts-frame svg{width:100%;height:auto;display:block}
table{width:100%;border-collapse:collapse;background:#fff;border:1px solid var(--line);border-radius:6px;overflow:hidden}
th,td{padding:9px 10px;border-bottom:1px solid #e2e8f0;text-align:left;font-size:13px;vertical-align:top}
th{background:#eef2f7;color:#334155;font-weight:650}
tr:last-child td{border-bottom:0}
.table-block{margin-top:20px}
.table-scroll{overflow-x:auto}
.pill{display:inline-block;padding:2px 7px;border-radius:999px;background:#e0f2fe;color:#075985;font-size:12px;margin:1px 2px 1px 0}
.pill.bad{background:#fee2e2;color:#991b1b}
.best{color:var(--green);font-weight:700}
.metric-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin-bottom:12px}
.metric{border:1px solid #e2e8f0;border-radius:8px;padding:10px;background:#f8fafc}
.metric span{display:block;color:var(--muted);font-size:12px}
.metric strong{display:block;color:#0f172a;font-size:18px;margin-top:2px;overflow-wrap:anywhere}
.feature-list{margin:8px 0 0;padding-left:18px;color:#334155;font-size:13px}
.detail-code-index{margin:8px 0 12px}
.detail-code-index .stdui-grid{margin:.5rem 0 1rem}
.detail-code-index .stdui-grid-title{font-size:15px}
.detail-code-index .stdui-grid-td{vertical-align:top}
.contract-grid.stdui-grid,.contract-grid .stdui-grid{margin:8px 0 0;border-color:#9aa8b8;border-radius:0;box-shadow:0 1px 2px rgba(15,23,42,.06);max-width:100%}
.contract-grid .stdui-grid-scroll{max-height:70vh}
.contract-grid .stdui-grid-toolbar,.contract-grid .stdui-grid-status,.contract-grid .stdui-grid-tools{min-width:0}
.contract-grid .stdui-grid-status{align-items:flex-start}
.contract-grid .stdui-grid-status span{white-space:nowrap}
.contract-grid .stdui-grid-td,.contract-grid .stdui-grid-th{vertical-align:top}
.contract-grid .stdui-grid-table{min-width:1480px}
.contract-grid .stdui-grid-title{display:flex;align-items:center;min-height:32px;background:#e7eef7;border-bottom-color:#9aa8b8}
.contract-grid .stdui-grid-title::before{content:"";display:inline-block;width:14px;height:14px;margin-right:8px;border:1px solid #64748b;background:linear-gradient(90deg,transparent 48%,#94a3b8 48%,#94a3b8 54%,transparent 54%),linear-gradient(0deg,transparent 48%,#94a3b8 48%,#94a3b8 54%,transparent 54%),#f8fafc}
.contract-grid .stdui-grid-filters{position:sticky;left:0}
.contract-grid .stdui-grid-th{font-variant-numeric:tabular-nums}
.contract-grid .stdui-grid-td code{background:#f8fafc;border:1px solid #e2e8f0;border-radius:2px;padding:1px 4px}
.contract-grid .stdui-grid-pager{min-height:34px}
.contract-cell{display:flex;flex-direction:column;gap:5px;min-width:0}
.contract-hashes{display:flex;flex-direction:column;gap:3px;min-width:0}
.contract-hashes code{display:block;font-size:11px;line-height:1.25;max-width:100%;overflow-wrap:anywhere}
.contract-frameworks{display:flex;flex-wrap:wrap;gap:3px;min-width:180px}
.contract-size{font-variant-numeric:tabular-nums;white-space:nowrap}
.contract-expanded-detail{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:8px 14px}
.contract-expanded-detail>div{display:flex;flex-direction:column;gap:4px;min-width:0}
.contract-expanded-detail b{font-size:11px;text-transform:uppercase;color:#475569}
.benchmark-codeblock{display:block;margin:10px 0 16px;border:1px solid #1e293b;background:#0f172a;color:#e2e8f0;padding:0;border-radius:8px;font-size:12px;line-height:1.45;overflow:auto;max-width:100%;max-height:min(70vh,42rem)}
.benchmark-codeblock code{display:block;background:transparent;border-radius:0;padding:0;color:inherit;overflow:visible;white-space:pre;min-width:100%}
.benchmark-codeblock .code-meta{display:block;color:#cbd5e1;border-bottom:1px solid #334155;padding:8px 12px;background:#111827;white-space:normal}
.benchmark-codeblock .code-path{display:inline;background:#1f2937;color:#e5e7eb;border-radius:4px;padding:2px 5px;white-space:normal;font-family:inherit}
.benchmark-codeblock [data-highlight=server]{display:block;min-width:max-content;padding:12px}
.tok-key{color:#93c5fd;font-weight:650}
.tok-str{color:#86efac}
.tok-com{color:#94a3b8;font-style:italic}
.tok-num{color:#fbbf24}
.tok-tag{color:#f472b6}
.tok-template{color:#c4b5fd;font-weight:650}
.tok-op{color:#cbd5e1}
.tok-call{color:#67e8f9}
.detail-link{color:#2563eb;font-weight:650;text-decoration:none}
.detail-link:hover{text-decoration:underline}
button.detail-link{border:0;background:transparent;padding:0;cursor:pointer;font:inherit}
.detail-source{margin:0 0 12px;color:#475569;font-size:13px}
.detail-panel{background:#fff;border:1px solid var(--line);border-radius:8px;padding:14px}
.detail-header{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:0 0 12px}
.detail-header h2{margin:0;font-size:20px}
.detail-header .pill{vertical-align:middle}
details.result-detail{border:1px solid var(--line);border-radius:8px;background:#fff;margin:8px 0;padding:0}
details.result-detail>summary{cursor:pointer;padding:10px 12px;font-weight:650;background:#f8fafc;border-radius:8px}
details.result-detail[open]>summary{border-bottom:1px solid var(--line);border-radius:8px 8px 0 0}
.detail-body{padding:12px}
.benchmark-detail-modal .detail-body{padding:0}
.benchmark-detail-modal .metric-grid{grid-template-columns:repeat(4,minmax(120px,1fr))}
@media(max-width:760px){header,main{padding-left:16px;padding-right:16px}.charts{grid-template-columns:1fr}.metric-grid{grid-template-columns:1fr}.page-title{display:block}.page-label{margin-top:10px}.report-nav button{flex:1 1 140px}}
`

function fmt(value: number, digits = 2): string {
  if (!Number.isFinite(value)) return '-'
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(digits)}M`
  if (value >= 1_000) return `${(value / 1_000).toFixed(digits)}K`
  return value.toFixed(digits)
}

function average(values: number[]): number {
  const valid = values.filter(Number.isFinite)
  return valid.length ? valid.reduce((sum, value) => sum + value, 0) / valid.length : 0
}

function fmtBytes(value: number): string {
  if (!Number.isFinite(value)) return '-'
  if (value >= 1024 * 1024) return `${(value / 1024 / 1024).toFixed(2)} MB`
  if (value >= 1024) return `${(value / 1024).toFixed(2)} KB`
  return `${value.toFixed(0)} B`
}

function fmtSignedPercent(value: number): string {
  if (!Number.isFinite(value)) return '-'
  return `${value > 0 ? '+' : ''}${value.toFixed(1)}%`
}

function ioBytesPerRequest(row: ResultRow): number {
  return row.ioBytesPerRequest ?? (row.requestsPerSec > 0 ? row.throughputBytes / row.requestsPerSec : 0)
}

function resultKey(row: Pick<ResultRow, 'framework' | 'category' | 'route'>): string {
  return getBenchmarkResultId(row)
}

const FRAMEWORK_LABELS: Record<string, string> = {
  'fastify-mvc': 'fastify-controller-view (EJS)',
  spidermonkey: 'reactor-libreactor-sm',
  'server-reactor-native-napi': 'server-reactor-native-napi',
}

const FRAMEWORK_DESCRIPTION_OVERRIDES: Record<string, string> = {
  'fastify-mvc': 'Hand-written Fastify app using @fastify/view with EJS templates plus controller/service/view layering. It is not a Fastify built-in MVC framework.',
  'reactor-withplugin': 'server-reactor cached tree mode from the independent with-plugin generated source. Plugin rows are measured results, not a guarantee of faster output on every route.',
  'reactor-custom-withplugin': 'server-reactor direct streaming mode from the independent with-plugin generated source. Small/direct routes can be slower when transform overhead outweighs the rewritten tags.',
  spidermonkey: 'reactor-libreactor-sm runtime family: Rust HTTP server with embedded SpiderMonkey/libreactor-sm, precompiled IIFE bundles, and the Server Reactor writer/component model through the SpiderMonkey host.',
  'server-reactor-native-napi': 'server-reactor-native-napi runtime acceleration family: Rust/N-API native primitives and compatibility adapter for Server Reactor semantics.',
}

function frameworkLabel(name: string): string {
  return FRAMEWORK_LABELS[name] || name
}

function frameworkDescription(name: string, fallback?: string): string {
  return FRAMEWORK_DESCRIPTION_OVERRIDES[name] || fallback || name
}

function FrameworkPill({ name }: { name: string }): WriterNode {
  return <Pill>{frameworkLabel(name)}</Pill>
}

const RUNTIME_TRACKS = [
  {
    runtime: 'standard',
    host: 'Node.js',
    reportRows: ['reactor-noplugin', 'reactor-withplugin'],
    newestSurface: 'Reference runtime for the newest Server Reactor model: hooks, writer nodes, sidecar, island/Partial, scoped CSS, ScriptVar, server/client functions, and normal HTTP adapters.',
    benchmarkSurface: 'Measured HTTP rows across API, complex API, HTML/template, DataGrid, mixed, and reactor-feature categories.',
  },
  {
    runtime: 'direct',
    host: 'Node.js',
    reportRows: ['reactor-custom-noplugin', 'reactor-custom-withplugin'],
    newestSurface: 'Same JSX/hooks/writer APIs as standard, registered with direct mode so each request reruns the component/writer path without previous-tree cache reuse.',
    benchmarkSurface: 'Measured HTTP rows in the same categories as standard where direct mode is comparable.',
  },
  {
    runtime: 'reactor-libreactor-sm',
    host: 'Rust + SpiderMonkey/libreactor-sm',
    reportRows: ['spidermonkey'],
    newestSurface: 'Current compatibility track for the newest model. The core-mixed smoke covers TSX writer output, HTML page, Partial path, ScriptVar data, nested component output, CSS-class output, and a server-action JSON endpoint.',
    benchmarkSurface: 'Measured HTTP rows include API, API state, same-endpoint workflow, mixed 59-route API pool, normal HTML, dashboard, WebForm view/submit, DataGrid view/touch/mutation, and DataGrid mixed routes. In the current all-runtime report, reactor-libreactor-sm has 31/31 expected same-route rows and zero missing rows; Node-only reactor-feature probes stay outside its expected matrix.',
  },
  {
    runtime: 'server-reactor-native-napi',
    host: 'Node.js + Rust N-API',
    reportRows: ['server-reactor-native-napi'],
    newestSurface: 'Compatibility adapter can run the standard Server Reactor core-mixed demo shape behind native HTTP I/O. Native primitives cover template/render/route/state acceleration paths.',
    benchmarkSurface: 'Shown in normal result pages, Runtime Compare, and the Native Runtime tab as building-block ops/s measurements. They stay separate from HTTP req/s rankings.',
  },
]

function categorySet(categories?: readonly string[]): Set<string> | null {
  return categories?.length ? new Set(categories) : null
}

const TEMPLATE_COMPARABLE_FRAMEWORKS = new Set([
  'reactor-noplugin',
  'reactor-withplugin',
  'reactor-custom-noplugin',
  'reactor-custom-withplugin',
  'nunjucks',
  'fastify-ejs',
  'fastify-mvc',
])

const API_COMPARABLE_FRAMEWORKS = new Set([
  'express',
  'fastify',
  'reactor-noplugin',
  'reactor-withplugin',
  'reactor-custom-noplugin',
  'reactor-custom-withplugin',
])

const REACTOR_FEATURE_COMPARABLE_FRAMEWORKS = new Set([
  'reactor-noplugin',
  'reactor-withplugin',
  'reactor-custom-noplugin',
  'reactor-custom-withplugin',
])

const REPORT_SCENARIO_GROUPS: Array<{ group: string; label: string; categories: string[] }> = [
  { group: 'micro-overhead', label: 'Micro Overhead', categories: ['api-micro'] },
  { group: 'pure-api', label: 'Pure API', categories: ['api'] },
  { group: 'complex-api-highfreq', label: 'Complex API / Same Endpoint High-Frequency', categories: ['api-state', 'api-complex-endpoint', 'mixed'] },
  { group: 'complex-html-template', label: 'Complex HTML / Template Render', categories: ['template-html', 'template-dashboard', 'template-webform', 'template-datagrid'] },
  { group: 'structured-ui-mutation', label: 'Structured UI Mutation Update', categories: ['datagrid-mutation'] },
  { group: 'datagrid-mixed', label: 'DataGrid Mixed Full Render + Mutation', categories: ['datagrid-mixed'] },
  { group: 'reactor-feature', label: 'Reactor Feature Probes', categories: ['reactor-feature'] },
]

function comparableFrameworkForCategory(framework: string, category: string): boolean {
  if (category === 'api-micro' || category === 'api' || category === 'api-state' || category === 'api-complex-endpoint' || category === 'mixed') {
    return API_COMPARABLE_FRAMEWORKS.has(framework)
  }
  if (category === 'reactor-feature') return REACTOR_FEATURE_COMPARABLE_FRAMEWORKS.has(framework)
  return TEMPLATE_COMPARABLE_FRAMEWORKS.has(framework)
}

function filterResults(report: BenchmarkReportData, categories?: readonly string[]): ResultRow[] {
  const set = categorySet(categories)
  if (!set) return report.results || []
  return (report.results || []).filter(row => set.has(row.category))
}

function filterCategorySummaries(report: BenchmarkReportData, categories?: readonly string[]): CategorySummary[] {
  const set = categorySet(categories)
  const rows = report.summaries.categories || []
  if (!set) return rows
  return rows.filter(row => set.has(row.category))
}

function filterScenarioGroups(report: BenchmarkReportData, categories?: readonly string[]): ScenarioGroupSummary[] {
  const set = categorySet(categories)
  return REPORT_SCENARIO_GROUPS.map(group => {
    const groupCategories = set ? group.categories.filter(category => set.has(category)) : group.categories
    if (groupCategories.length === 0) return null
    const rows = (report.results || []).filter(row => groupCategories.includes(row.category) && comparableFrameworkForCategory(row.framework, row.category))
    const frameworkRows = uniqueStrings(rows.map(row => row.framework)).map(framework => {
      const list = rows.filter(row => row.framework === framework)
      return {
        framework,
        averageRequestsPerSec: average(list.map(row => row.requestsPerSec)),
      }
    }).filter(row => row.averageRequestsPerSec > 0).sort((a, b) => b.averageRequestsPerSec - a.averageRequestsPerSec)
    return {
      group: group.group,
      label: group.label,
      categories: groupCategories,
      resultCount: rows.length,
      frameworks: frameworkRows.map(row => row.framework),
      bestFramework: frameworkRows[0]?.framework ?? null,
      bestRequestsPerSec: frameworkRows[0]?.averageRequestsPerSec ?? 0,
      averageRequestsPerSec: average(rows.map(row => row.requestsPerSec)),
      averageLatencyMs: average(rows.map(row => row.latencyAvg)),
    }
  }).filter((row): row is ScenarioGroupSummary => !!row && row.resultCount > 0)
}

function nativeRowsForCategories(report: BenchmarkReportData, categories?: readonly string[]) {
  const rows = flatNativeBenchmarkRows(report)
  const set = categorySet(categories)
  if (!set) return rows
  const wanted = new Set<string>()
  if (set.has('api-micro')) {
    wanted.add('Simple template fast path')
    wanted.add('Static route /')
    wanted.add('Route miss')
  }
  if (set.has('api') || set.has('api-state') || set.has('api-complex-endpoint') || set.has('mixed')) {
    wanted.add('Static route /')
    wanted.add('Route with 1 param')
    wanted.add('Route with 2 params')
    wanted.add('SharedState set+get')
    wanted.add('escapeHtml')
  }
  if ([...set].some(category => category.startsWith('template-') || category.startsWith('datagrid-'))) {
    wanted.add('Simple template fast path')
    wanted.add('Dashboard template fast path')
    wanted.add('Large 100-row template fast path')
    wanted.add('XL 500-row template fast path')
    wanted.add('escapeHtml')
  }
  if (set.has('reactor-feature')) {
    for (const row of rows) wanted.add(row.metric)
  }
  return rows.filter(row => wanted.has(row.metric))
}

function filterResponseContracts(report: BenchmarkReportData, categories?: readonly string[]): ResponseContractSummary[] {
  const set = categorySet(categories)
  const rows = report.summaries.responseContracts || []
  if (!set) return rows
  return rows.filter(row => set.has(row.category))
}

function filterDetailRows(report: BenchmarkReportData, categories?: readonly string[]): DetailRow[] {
  const set = categorySet(categories)
  const rows = report.details?.results || []
  if (!set) return rows
  return rows.filter(row => set.has(row.category))
}

function uniqueStrings(values: string[]): string[] {
  return [...new Set(values.filter(Boolean))]
}

function keyCodeStats(code: string): { lines: number; chars: number } {
  let lines = 0
  let chars = 0
  for (const rawLine of code.split(/\r?\n/)) {
    const line = rawLine.trim()
    if (!line || line.startsWith('//') || line === '/*' || line === '*/' || line.startsWith('*')) continue
    lines++
    chars += line.length
  }
  return { lines, chars }
}

function isPluginSupportFile(file: string): boolean {
  return file.startsWith('with-plugin/')
}

function comparableImplementationMetrics(report: BenchmarkReportData, categories?: readonly string[]): ComparableImplementationMetric[] {
  const includeMicro = categories?.length === 1 && categories[0] === 'api-micro'
  const results = filterResults(report, categories).filter(row => includeMicro || row.category !== 'api-micro')
  const details = filterDetailRows(report, categories)
  const detailsById = new Map(details.map(detail => [detail.id, detail]))
  const grouped = new Map<string, ResultRow[]>()

  for (const row of results) {
    const key = `${row.category}::${row.framework}`
    const list = grouped.get(key) || []
    list.push(row)
    grouped.set(key, list)
  }

  return [...grouped].map(([key, rows]) => {
    const [category, framework] = key.split('::')
    const snippetMap = new Map<string, DetailRow['snippets'][number]>()
    const supportSnippetMap = new Map<string, DetailRow['snippets'][number]>()
    const files = new Set<string>()
    const supportFiles = new Set<string>()
    let unmatchedResults = 0

    for (const row of rows) {
      const detail = detailsById.get(`${row.framework}::${row.category}::${row.route}`)
      for (const file of detail?.sourceFiles || []) {
        if (isPluginSupportFile(file)) supportFiles.add(file)
        else files.add(file)
      }
      const appSnippets = (detail?.snippets || []).filter(snippet => !isPluginSupportFile(snippet.file))
      if (!appSnippets.length) unmatchedResults++
      for (const snippet of detail?.snippets || []) {
        if (isPluginSupportFile(snippet.file)) {
          supportFiles.add(snippet.file)
          supportSnippetMap.set(`${snippet.file}:${snippet.lineStart}:${snippet.lineEnd}:${snippet.label}`, snippet)
        } else {
          files.add(snippet.file)
          snippetMap.set(`${snippet.file}:${snippet.lineStart}:${snippet.lineEnd}:${snippet.label}`, snippet)
        }
      }
    }

    let keyCodeLines = 0
    let keyCodeChars = 0
    for (const snippet of snippetMap.values()) {
      const stats = keyCodeStats(snippet.code)
      keyCodeLines += stats.lines
      keyCodeChars += stats.chars
    }
    let supportCodeLines = 0
    let supportCodeChars = 0
    for (const snippet of supportSnippetMap.values()) {
      const stats = keyCodeStats(snippet.code)
      supportCodeLines += stats.lines
      supportCodeChars += stats.chars
    }

    return {
      category,
      framework,
      resultCount: rows.length,
      files: [...files],
      supportFiles: [...supportFiles],
      snippetCount: snippetMap.size,
      supportSnippetCount: supportSnippetMap.size,
      unmatchedResults,
      keyCodeLines,
      keyCodeChars,
      supportCodeLines,
      supportCodeChars,
      averageLinesPerResult: rows.length > 0 ? keyCodeLines / rows.length : 0,
    }
  }).sort((a, b) => a.category.localeCompare(b.category) || a.keyCodeLines - b.keyCodeLines || a.framework.localeCompare(b.framework))
}

function summarizeFrameworks(rows: ResultRow[], fallback?: FrameworkSummary[]): FrameworkSummary[] {
  if (!rows.length && fallback) return fallback
  const grouped = new Map<string, ResultRow[]>()
  for (const row of rows) {
    const list = grouped.get(row.framework) || []
    list.push(row)
    grouped.set(row.framework, list)
  }
  return [...grouped].map(([framework, list]) => {
    const count = list.length || 1
    return {
      framework,
      routeCount: list.length,
      averageRequestsPerSec: list.reduce((sum, row) => sum + row.requestsPerSec, 0) / count,
      averageLatencyMs: list.reduce((sum, row) => sum + row.latencyAvg, 0) / count,
      p99LatencyMs: list.reduce((sum, row) => sum + row.latencyP99, 0) / count,
      totalErrors: list.reduce((sum, row) => sum + row.errors, 0),
      totalTimeouts: list.reduce((sum, row) => sum + row.timeouts, 0),
      totalNon2xx: list.reduce((sum, row) => sum + (row.non2xx || 0), 0),
    }
  }).sort((a, b) => b.averageRequestsPerSec - a.averageRequestsPerSec)
}

function Pill({ children, bad }: { children: any; bad?: boolean }): WriterNode {
  return <span class={bad ? 'pill bad' : 'pill'}>{children}</span>
}

function InlineTextList({ values }: { values: readonly string[] }): WriterNode {
  if (values.length === 0) return <span>-</span>
  return (
    <seq>
      {values.map((value, index) => (
        <seq>{index > 0 ? ', ' : ''}<code>{value}</code></seq>
      ))}
    </seq>
  )
}

function Card({ label, value }: { label: string; value: any }): WriterNode {
  return <div class="card"><span class="muted">{label}</span><strong>{value}</strong></div>
}

function Metric({ label, value }: { label: string; value: any }): WriterNode {
  return <div class="metric"><span>{label}</span><strong>{value}</strong></div>
}

function Table({ headers, rows }: { headers: string[]; rows: any[] }): WriterNode {
  return (
    <div class="table-scroll">
      <table>
        <thead><tr>{headers.map(header => <th>{header}</th>)}</tr></thead>
        <tbody>{rows}</tbody>
      </table>
    </div>
  )
}

/**
 * Local ColumnDef type — mirrors the fields used by the benchmark's column
 * definitions. ResultTable only consumes key/label/width/minWidth/align/nowrap/
 * wrap/render/headerClassName/cellClassName; the rest are accepted for
 * source compatibility with the old DataGrid column shape but ignored.
 */
type ColumnDef<T> = {
  key: string & keyof T
  label: string
  width?: string
  minWidth?: string
  maxWidth?: string
  align?: 'left' | 'right' | 'center'
  sortable?: boolean
  filterable?: boolean
  fixed?: 'left' | 'right'
  nowrap?: boolean
  wrap?: boolean
  render?: (value: any, row: T) => any
  summary?: 'count' | 'sum' | 'avg' | 'min' | 'max' | ((rows: T[], pageData: T[], col: ColumnDef<T>) => any)
  headerClassName?: string
  cellClassName?: string | ((value: any, row: T) => string)
}

/**
 * ResultTable — minimal read-only replacement for DataGrid in the core
 * benchmark. Renders the same stdui-grid CSS classes so existing styles still
 * apply, but drops sorting/filtering/pagination/selection/editing (all of
 * which require the streaming-ui DataGrid). Page rendering happens server-side
 * via the report server's own pagination, so a flat table is sufficient.
 */
function ResultTable<T extends Record<string, any> = Record<string, any>>(props: {
  columns: ColumnDef<T>[]
  data: T[]
  rowKey: string
  title?: string
  className?: string
  density?: 'compact' | 'normal' | 'comfortable'
  bordered?: boolean
  striped?: boolean
  hover?: boolean
  stickyHeader?: boolean
  maxHeight?: string
  tableLayout?: 'auto' | 'fixed'
  emptyMessage?: string
}): WriterNode {
  const {
    columns,
    data,
    rowKey,
    title,
    className,
    density = 'normal',
    bordered = false,
    striped = false,
    hover = true,
    stickyHeader = false,
    maxHeight,
    tableLayout = 'auto',
    emptyMessage = 'No data',
  } = props
  const gridClasses = [
    'stdui-grid',
    'stdui-grid-preset-table',
    `stdui-grid-density-${density}`,
    bordered ? 'stdui-grid-bordered' : '',
    striped ? 'stdui-grid-striped' : '',
    hover ? 'stdui-grid-hover' : '',
    stickyHeader ? 'stdui-grid-sticky-header' : '',
    className || '',
  ].filter(Boolean).join(' ')
  const tableStyle: Record<string, string> = {}
  if (tableLayout === 'fixed') tableStyle.tableLayout = 'fixed'
  return (
    <div class={gridClasses}>
      {title && <h2 class="stdui-grid-title">{title}</h2>}
      <div class="stdui-grid-scroll" style={maxHeight ? { maxHeight } : undefined}>
        <table class="stdui-grid-table" style={Object.keys(tableStyle).length ? tableStyle : undefined}>
          <thead>
            <tr>
              {columns.map(col => {
                const thStyle: Record<string, string> = {}
                if (col.width) thStyle.width = col.width
                thStyle.minWidth = col.minWidth || col.width || '7rem'
                if (col.maxWidth) thStyle.maxWidth = col.maxWidth
                const thClass = [
                  'stdui-grid-th',
                  col.align ? `stdui-align-${col.align}` : '',
                  col.nowrap ? 'stdui-grid-nowrap' : '',
                  col.wrap ? 'stdui-grid-wrap' : '',
                  col.headerClassName || '',
                ].filter(Boolean).join(' ')
                return (
                  <th class={thClass} style={Object.keys(thStyle).length ? thStyle : undefined}>
                    <span class="stdui-grid-head-text">{col.label}</span>
                  </th>
                )
              })}
            </tr>
          </thead>
          <tbody>
            {data.length === 0 ? (
              <tr>
                <td colSpan={columns.length} class="stdui-grid-empty">{emptyMessage}</td>
              </tr>
            ) : data.map(row => {
              const key = String(row[rowKey] ?? '')
              return (
                <tr class="stdui-grid-row" data-key={key}>
                  {columns.map(col => {
                    const value = row[col.key]
                    const tdClass = [
                      'stdui-grid-td',
                      col.align ? `stdui-align-${col.align}` : '',
                      col.nowrap ? 'stdui-grid-nowrap' : '',
                      col.wrap ? 'stdui-grid-wrap' : '',
                      typeof col.cellClassName === 'function' ? col.cellClassName(value, row) : col.cellClassName || '',
                    ].filter(Boolean).join(' ')
                    const tdStyle: Record<string, string> = {}
                    if (col.width) tdStyle.width = col.width
                    tdStyle.minWidth = col.minWidth || col.width || '7rem'
                    if (col.maxWidth) tdStyle.maxWidth = col.maxWidth
                    return (
                      <td class={tdClass} style={Object.keys(tdStyle).length ? tdStyle : undefined}>
                        {col.render ? col.render(value, row) : String(value ?? '')}
                      </td>
                    )
                  })}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}

/**
 * SimpleDialog — minimal overlay replacement for Modal in the core benchmark.
 * No drag, no island, no sidecar submit; just a styled overlay that renders
 * children when open and nothing when closed.
 */
function SimpleDialog(props: {
  title?: string
  open?: boolean
  onClose?: () => void | Promise<void>
  size?: 'sm' | 'md' | 'lg' | 'xl' | 'fullscreen'
  maxWidth?: string
  className?: string
  children?: any
}): WriterNode {
  const { title, open = false, onClose, size = 'md', maxWidth, className, children } = props
  if (!open) return null
  const sizeMaxWidth: Record<string, string> = {
    sm: '360px',
    md: '500px',
    lg: '760px',
    xl: '1120px',
    fullscreen: 'none',
  }
  const resolvedMaxWidth = maxWidth || sizeMaxWidth[size] || '500px'
  const overlayStyle = 'position:fixed;top:0;left:0;right:0;bottom:0;background:rgba(0,0,0,.5);display:flex;align-items:center;justify-content:center;z-index:1000'
  const modalStyle = `background:#fff;border-radius:8px;box-shadow:0 4px 24px rgba(0,0,0,.15);max-width:${resolvedMaxWidth};width:90%;max-height:80vh;display:flex;flex-direction:column;${size === 'fullscreen' ? 'height:calc(100vh - 32px);max-height:none;width:calc(100vw - 32px);' : ''}`
  const headerStyle = 'display:flex;justify-content:space-between;align-items:center;padding:.75rem 1rem;border-bottom:1px solid #eee;font-size:1rem;font-weight:600'
  const bodyStyle = 'padding:1rem;overflow-y:auto;flex:1'
  return (
    <div class={`simple-dialog-overlay ${className || ''}`} style={overlayStyle}>
      <div class="simple-dialog" style={modalStyle} data-stdui-modal="true">
        {title !== undefined && (
          <div class="simple-dialog-header" style={headerStyle}>
            <span>{title}</span>
            {onClose && <button type="button" class="simple-dialog-close" style="background:none;border:none;font-size:1.2rem;cursor:pointer;color:#999;padding:.25rem .5rem;line-height:1" onClick={onClose}>✕</button>}
          </div>
        )}
        <div class="simple-dialog-body" style={bodyStyle}>{children}</div>
      </div>
    </div>
  )
}

function Section({ title, children }: { title: string; children: any }): WriterNode {
  return <section class="table-block"><h2>{title}</h2>{children}</section>
}

const CODE_KEYWORDS = new Set([
  'abstract', 'as', 'async', 'await', 'break', 'case', 'catch', 'class', 'const',
  'continue', 'default', 'do', 'else', 'export', 'extends', 'false', 'finally',
  'for', 'from', 'function', 'if', 'import', 'in', 'interface', 'let', 'new',
  'null', 'of', 'readonly', 'return', 'switch', 'throw', 'true', 'try', 'type',
  'undefined', 'var', 'while',
])

type HighlightToken = {
  text: string
  cls?: string
}

function codeLanguage(file: string): string {
  const ext = file.split('.').pop()?.toLowerCase() || 'text'
  if (ext === 'tsx' || ext === 'ts') return 'ts'
  if (ext === 'jsx' || ext === 'js' || ext === 'mjs' || ext === 'cjs') return 'js'
  if (ext === 'html' || ext === 'ejs' || ext === 'njk' || ext === 'nunjucks') return 'html'
  if (ext === 'css' || ext === 'json') return ext
  return 'text'
}

function classifyCodeToken(text: string, nextText?: string): string | undefined {
  if (/^\/\/|^\/\*/.test(text)) return 'tok-com'
  if (/^(['"`])/.test(text)) return 'tok-str'
  if (/^<%|^%>$/.test(text)) return 'tok-template'
  if (/^<\/?[A-Za-z][\w:-]*/.test(text)) return 'tok-tag'
  if (/^\d/.test(text)) return 'tok-num'
  if (CODE_KEYWORDS.has(text)) return 'tok-key'
  if (/^[A-Za-z_$][\w$]*$/.test(text) && nextText === '(') return 'tok-call'
  if (/^[{}()[\].,;:?+\-*/%=!<>|&]+$/.test(text)) return 'tok-op'
  return undefined
}

function highlightLine(line: string): HighlightToken[] {
  const tokenRe = /\/\/.*$|\/\*.*?\*\/|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|<%=?|%>|<\/?[A-Za-z][\w:-]*|\b\d+(?:\.\d+)?\b|[A-Za-z_$][\w$]*|[{}()[\].,;:?+\-*/%=!<>|&]+/g
  const raw: HighlightToken[] = []
  let lastIndex = 0
  let match: RegExpExecArray | null

  while ((match = tokenRe.exec(line))) {
    if (match.index > lastIndex) raw.push({ text: line.slice(lastIndex, match.index) })
    raw.push({ text: match[0] })
    lastIndex = match.index + match[0].length
  }

  if (lastIndex < line.length) raw.push({ text: line.slice(lastIndex) })

  return raw.map((token, index) => ({
    text: token.text,
    cls: token.text.trim() ? classifyCodeToken(token.text, raw[index + 1]?.text) : undefined,
  }))
}

function HighlightedCodeInline({ code, file }: { code: string; file: string }): WriterNode {
  const language = codeLanguage(file)
  const lines = code.split('\n')
  return (
    <span data-highlight="server" data-language={language}>
      {lines.map((line, lineIndex) => (
        <seq>
          {highlightLine(line).map(token => token.cls
            ? <span class={token.cls}>{token.text}</span>
            : token.text)}
          {lineIndex < lines.length - 1 ? '\n' : null}
        </seq>
      ))}
    </span>
  )
}

function CodeBlock({ snippet }: { snippet: DetailRow['snippets'][number] }): WriterNode {
  const lang = codeLanguage(snippet.file)
  return (
    <pre class={`benchmark-codeblock stdui-codeblock language-${lang}`}>
      <span class="code-meta">
        <span class="code-path">{snippet.file}:{snippet.lineStart}-{snippet.lineEnd}</span> {snippet.label}
      </span>
      {'\n'}
      <code class={`language-${lang}`}><HighlightedCodeInline code={snippet.code} file={snippet.file} /></code>
    </pre>
  )
}

type SnippetIndexRow = {
  id: string
  file: string
  label: string
  lines: string
  language: string
  size: string
}

const SNIPPET_COLUMNS: ColumnDef<SnippetIndexRow>[] = [
  { key: 'file', label: 'File', sortable: true, render: value => <code>{value}</code> },
  { key: 'label', label: 'Matched symbol', sortable: true },
  { key: 'lines', label: 'Lines', width: '120px', sortable: true, render: value => <code>{value}</code> },
  { key: 'language', label: 'Language', width: '96px', sortable: true },
  { key: 'size', label: 'Code size', width: '110px', align: 'right', sortable: true },
]

function DetailSnippetGrid({ snippets }: { snippets: DetailRow['snippets'] }): WriterNode {
  const rows = snippets.map((snippet, index) => ({
    id: `${snippet.file}:${snippet.lineStart}:${index}`,
    file: snippet.file,
    label: snippet.label,
    lines: `${snippet.lineStart}-${snippet.lineEnd}`,
    language: codeLanguage(snippet.file),
    size: `${snippet.code.split('\n').length} lines`,
  }))
  return (
    <div class="detail-code-index">
      <ResultTable
        columns={SNIPPET_COLUMNS}
        data={rows}
        rowKey="id"
        title="Key Code Index"
      />
    </div>
  )
}

function SummaryCards({ report, categories }: { report: BenchmarkReportData; categories?: readonly string[] }): WriterNode {
  const results = filterResults(report, categories)
  const nativeRows = nativeRowsForCategories(report, categories)
  const frameworkCount = results.length
    ? new Set(results.map(row => row.framework)).size
    : report.frameworks.length
  const total2xx = results.reduce((sum, row) => sum + ((row as any).responses2xx || 0), 0)
  const totalErrors = results.reduce((sum, row) => sum + row.errors + row.timeouts + (row.non2xx || 0), 0)
  return (
    <div class="summary">
      <Card label="Runtime/frameworks" value={frameworkCount} />
      <Card label="Categories" value={new Set(results.map(row => row.category)).size} />
      <Card label="Route results" value={results.length} />
      <Card label="2xx responses" value={fmt(total2xx, 0)} />
      <Card label="Errors + timeouts" value={totalErrors} />
      <Card label="Native primitive rows" value={nativeRows.length} />
    </div>
  )
}

function renderEChartsBarSvg(title: string, rows: Array<{ label: string; value: number }>, valueLabel: string): string {
  const width = 640
  const height = Math.max(180, rows.length * 30 + 72)
  const chart = echarts.init(null, null, { renderer: 'svg', ssr: true, width, height })
  try {
    chart.setOption({
      animation: false,
      backgroundColor: 'transparent',
      grid: { left: 165, right: 86, top: 24, bottom: 30 },
      xAxis: {
        type: 'value',
        axisLabel: { color: '#64748b', formatter: (value: number) => fmt(Number(value)) },
        axisLine: { lineStyle: { color: '#cbd5e1' } },
        axisTick: { show: false },
        splitLine: { lineStyle: { color: '#e2e8f0' } },
      },
      yAxis: {
        type: 'category',
        inverse: true,
        data: rows.map(row => row.label),
        axisLabel: { color: '#334155', width: 150, overflow: 'truncate' },
        axisLine: { show: false },
        axisTick: { show: false },
      },
      series: [{
        type: 'bar',
        data: rows.map(row => row.value),
        barWidth: 16,
        itemStyle: { borderRadius: [3, 3, 3, 3], color: (params: any) => params.dataIndex === 0 ? '#16a34a' : '#2563eb' },
        label: {
          show: true,
          position: 'right',
          color: '#0f172a',
          fontWeight: 650,
          formatter: (params: any) => `${fmt(Number(params.value))} ${valueLabel}`,
        },
      }],
      textStyle: { fontFamily: 'Inter, ui-sans-serif, system-ui, sans-serif', fontSize: 12 },
    })
    return chart.renderToSVGString()
  } finally {
    chart.dispose()
  }
}

function EChartsBarChart({ title, rows, valueLabel }: {
  title: string
  rows: Array<{ label: string; value: number }>
  valueLabel: string
}): WriterNode {
  const svg = renderEChartsBarSvg(title, rows, valueLabel)
  return (
    <section class="panel" data-chart-engine="echarts-ssr">
      <h3>{title}</h3>
      <div class="echarts-frame" role="img" aria-label={title}>
        <custom async={false} write={() => svg} />
      </div>
    </section>
  )
}

function Charts({ report, categories }: { report: BenchmarkReportData; categories?: readonly string[] }): WriterNode {
  const results = filterResults(report, categories)
  const frameworkSummaries = summarizeFrameworks(results, categories ? undefined : report.summaries.frameworks)
  const frameworkRows = frameworkSummaries
    .map(row => ({ label: frameworkLabel(row.framework), value: row.averageRequestsPerSec }))
  const categoryRows = filterCategorySummaries(report, categories)
    .map(row => ({ label: row.category, value: row.bestRequestsPerSec }))
    .sort((a, b) => b.value - a.value)
  const scenarioRows = filterScenarioGroups(report, categories)
    .map(row => ({ label: row.label, value: row.bestRequestsPerSec }))
    .sort((a, b) => b.value - a.value)
  const latencyRows = frameworkSummaries
    .slice()
    .sort((a, b) => a.averageLatencyMs - b.averageLatencyMs)
    .map(row => ({ label: frameworkLabel(row.framework), value: row.averageLatencyMs }))
  return (
    <div class="charts">
      <EChartsBarChart title="Average req/s by runtime/framework" rows={frameworkRows} valueLabel="req/s" />
      <EChartsBarChart title="Best req/s by category" rows={categoryRows} valueLabel="req/s" />
      <EChartsBarChart title="Best req/s by scenario group" rows={scenarioRows} valueLabel="req/s" />
      <EChartsBarChart title="Average latency by runtime/framework" rows={latencyRows} valueLabel="ms" />
    </div>
  )
}

function FrameworkCoverage({ report, categories }: { report: BenchmarkReportData; categories?: readonly string[] }): WriterNode {
  const frameworkRows = summarizeFrameworks(filterResults(report, categories), categories ? undefined : report.summaries.frameworks)
  return (
    <Section title="Runtime / Framework Coverage">
      <p class="muted">Coverage rows are not a performance ranking. Compare req/s inside the same category or scenario group.</p>
      <Table
        headers={['Runtime / framework', 'Results', 'Avg req/s', 'Avg latency', 'P99 latency', 'Errors']}
        rows={frameworkRows.map(row => (
          <tr>
            <td><FrameworkPill name={row.framework} /></td>
            <td>{row.routeCount}</td>
            <td>{fmt(row.averageRequestsPerSec)}</td>
            <td>{fmt(row.averageLatencyMs)}ms</td>
            <td>{fmt(row.p99LatencyMs)}ms</td>
            <td>{row.totalErrors + row.totalTimeouts + row.totalNon2xx}</td>
          </tr>
        ))}
      />
    </Section>
  )
}

function perfCell(perf?: Perf | null): WriterNode {
  if (!perf) return <span>-</span>
  return <seq>{fmt(perf.requestsPerSec)} <span class="muted">({fmt(perf.percentOfBest)}% fastest, {fmt(perf.latencyAvgMs)}ms avg)</span></seq>
}

function pluginDelta(withPlugin?: Perf | null, noPlugin?: Perf | null): number | null {
  if (!withPlugin || !noPlugin || noPlugin.requestsPerSec <= 0) return null
  return (withPlugin.requestsPerSec / noPlugin.requestsPerSec - 1) * 100
}

function PluginDeltaCell({ delta }: { delta: number | null }): WriterNode {
  if (delta === null) return <span>-</span>
  return <Pill bad={delta < 0}>{fmtSignedPercent(delta)}</Pill>
}

function CategorySummaryTable({ report, categories }: { report: BenchmarkReportData; categories?: readonly string[] }): WriterNode {
  const rows = filterCategorySummaries(report, categories)
  return (
    <Section title="Category Summary">
      <p class="muted">Reactor cached/direct rows are split by no-plugin and with-plugin. Percentages are local to the same category.</p>
      <Table
        headers={['Category', 'Results', 'Fastest', 'Fastify target', 'Cached no-plugin', 'Cached with-plugin', 'Direct no-plugin', 'Direct with-plugin']}
        rows={rows.map(row => (
          <tr>
            <td>{row.category}</td>
            <td>{row.resultCount}</td>
            <td><span class="best">{row.bestFramework ? frameworkLabel(row.bestFramework) : '-'} ({fmt(row.bestRequestsPerSec)})</span></td>
            <td>{row.fastifySeriesBaseline ? <seq><FrameworkPill name={row.fastifySeriesBaseline.framework} /> {fmt(row.fastifySeriesBaseline.requestsPerSec)}</seq> : '-'}</td>
            <td>{perfCell(row.reactorNoPlugin)}</td>
            <td>{perfCell(row.reactorWithPlugin)}</td>
            <td>{perfCell(row.reactorCustomNoPlugin)}</td>
            <td>{perfCell(row.reactorCustomWithPlugin)}</td>
          </tr>
        ))}
      />
    </Section>
  )
}

function NativeRuntimeContext({ report, categories }: { report: BenchmarkReportData; categories?: readonly string[] }): WriterNode {
  const rows = nativeRowsForCategories(report, categories)
  return (
    <Section title="Native Runtime Context">
      <p class="muted">
        These <code>server-reactor-native-napi</code> rows are native building-block measurements related to this page. They use <code>ops/s</code>, so they stay separate from HTTP <code>req/s</code> rankings while keeping the native runtime track visible.
      </p>
      {rows.length === 0 ? (
        <p class="muted">No native primitive rows are attached to this report JSON for the current page.</p>
      ) : (
        <Table
          headers={['Section', 'Metric', 'Runtime', 'Throughput', 'Unit', 'Note']}
          rows={rows.map(row => (
            <tr>
              <td>{row.section}</td>
              <td><code>{row.metric}</code></td>
              <td><FrameworkPill name="server-reactor-native-napi" /></td>
              <td>{fmt(row.rustFastPath ?? row.rustNative ?? row.rustTree ?? 0, 2)}</td>
              <td>{row.unit}</td>
              <td>{row.note || '-'}</td>
            </tr>
          ))}
        />
      )}
    </Section>
  )
}

function PerformanceInterpretation({ report, categories }: { report: BenchmarkReportData; categories?: readonly string[] }): WriterNode {
  const rows = filterCategorySummaries(report, categories)
  return (
    <Section title="Performance Interpretation">
      <p class="muted">
        Fastify rows are high because the API path is mostly lightweight routing, request parsing, and JSON serialization. Reactor rows intentionally include the JSX/hooks writer runtime, and cached tree mode also pays for tree ownership, patch/reconcile, and cache bookkeeping when that mode is enabled.
      </p>
      <p class="muted">
        <code>fastify-controller-view (EJS)</code> uses Fastify plus <code>@fastify/view</code> with EJS templates. It is a hand-written controller/service/view benchmark target, not a Fastify built-in MVC feature.
      </p>
      <p class="muted">
        Farm plugin rows are independent generated source measurements. A negative delta means the current transform did not win for that category; this can happen on small/direct routes where generated wrappers and rewritten tag shape cost more than they save.
      </p>
      <Table
        headers={['Category', 'Cached plugin delta', 'Direct plugin delta', 'Interpretation']}
        rows={rows.map(row => {
          const cachedDelta = pluginDelta(row.reactorWithPlugin, row.reactorNoPlugin)
          const directDelta = pluginDelta(row.reactorCustomWithPlugin, row.reactorCustomNoPlugin)
          const note = directDelta !== null && directDelta < 0
            ? 'direct with-plugin is slower here; treat it as current transform data, not a runtime capability limit'
            : cachedDelta !== null && cachedDelta < 0
              ? 'cached with-plugin is slower here; category needs transform-specific profiling'
              : 'plugin row is faster or no comparable plugin pair exists in this category'
          return (
            <tr>
              <td>{row.category}</td>
              <td><PluginDeltaCell delta={cachedDelta} /></td>
              <td><PluginDeltaCell delta={directDelta} /></td>
              <td>{note}</td>
            </tr>
          )
        })}
      />
    </Section>
  )
}

function ScenarioGroups({ report, categories }: { report: BenchmarkReportData; categories?: readonly string[] }): WriterNode {
  const rows = filterScenarioGroups(report, categories)
  return (
    <Section title="Scenario Groups">
      <p class="muted">Micro overhead, pure API, complex API, complex HTML/template, and reactor-only feature probes are not averaged together.</p>
      <Table
        headers={['Group', 'Categories', 'Results', 'Runtime/frameworks', 'Fastest', 'Avg req/s', 'Avg latency']}
        rows={rows.map(row => (
          <tr>
            <td>{row.label}</td>
            <td>{row.categories.map(category => <Pill>{category}</Pill>)}</td>
            <td>{row.resultCount}</td>
            <td>{row.frameworks.map(framework => <FrameworkPill name={framework} />)}</td>
            <td><span class="best">{row.bestFramework ? frameworkLabel(row.bestFramework) : '-'} ({fmt(row.bestRequestsPerSec)})</span></td>
            <td>{fmt(row.averageRequestsPerSec)}</td>
            <td>{fmt(row.averageLatencyMs)}ms</td>
          </tr>
        ))}
      />
    </Section>
  )
}

function ImplementationMetrics({ report, categories }: { report: BenchmarkReportData; categories?: readonly string[] }): WriterNode {
  const rows = comparableImplementationMetrics(report, categories)
  if (rows.length === 0) {
    return (
      <Section title="Comparable Implementation Code">
        <p class="muted">No comparable application implementation rows for this page. Micro overhead is intentionally isolated and is not used as a code-size comparison.</p>
      </Section>
    )
  }
  const gridRows: ImplementationGridRow[] = rows.map(row => ({
    id: `${row.category}:${row.framework}`,
    category: row.category,
    framework: row.framework,
    resultCount: row.resultCount,
    footprintLines: row.snippetCount > 0 ? row.keyCodeLines : -1,
    footprintChars: row.snippetCount > 0 ? row.keyCodeChars : -1,
    supportLines: row.supportSnippetCount > 0 ? row.supportCodeLines : 0,
    supportChars: row.supportSnippetCount > 0 ? row.supportCodeChars : 0,
    fileCount: row.files.length,
    supportFileCount: row.supportFiles.length,
    files: row.files,
    supportFiles: row.supportFiles,
    snippetCount: row.snippetCount,
    supportSnippetCount: row.supportSnippetCount,
    matchedRoutes: row.resultCount - row.unmatchedResults,
    unmatchedResults: row.unmatchedResults,
    averageLinesPerResult: row.snippetCount > 0 ? row.averageLinesPerResult : -1,
  }))
  const columns: ColumnDef<ImplementationGridRow>[] = [
    { key: 'category', label: 'Category', sortable: true, render: value => <code>{value}</code> },
    { key: 'framework', label: 'Runtime / framework', sortable: true, render: value => <FrameworkPill name={String(value)} /> },
    { key: 'resultCount', label: 'Results', sortable: true, align: 'right' },
    {
      key: 'footprintLines',
      label: 'App implementation footprint',
      sortable: true,
      render: (_value, row) => row.footprintLines >= 0
        ? <seq>{row.footprintLines} lines / {row.footprintChars} chars / {row.fileCount} files</seq>
        : <Pill bad>unmatched</Pill>,
    },
    {
      key: 'supportLines',
      label: 'Plugin/generated support',
      sortable: true,
      render: (_value, row) => row.supportSnippetCount > 0
        ? <seq>{row.supportLines} lines / {row.supportChars} chars / {row.supportFileCount} files</seq>
        : <span>-</span>,
    },
    { key: 'files', label: 'Matched app files', render: (_value, row) => <seq>{row.files.map(file => <seq><code>{file}</code><br /></seq>)}</seq> },
    {
      key: 'supportFiles',
      label: 'Plugin/generated files',
      render: (_value, row) => row.supportFiles.length
        ? <seq>{row.supportFiles.map(file => <seq><code>{file}</code><br /></seq>)}</seq>
        : <span>-</span>,
    },
    {
      key: 'snippetCount',
      label: 'Snippet coverage',
      sortable: true,
      render: (_value, row) => (
        <seq>
          {row.snippetCount} app snippets / {row.matchedRoutes} routes
          {row.supportSnippetCount > 0 ? <seq> / {row.supportSnippetCount} plugin snippets</seq> : null}
          {row.unmatchedResults > 0 ? <seq> <Pill bad>{row.unmatchedResults} unmatched</Pill></seq> : null}
        </seq>
      ),
    },
    {
      key: 'averageLinesPerResult',
      label: 'Avg lines/result',
      sortable: true,
      align: 'right',
      render: value => Number(value) >= 0 ? fmt(Number(value)) : <Pill bad>unmatched</Pill>,
    },
  ]
  return (
    <Section title="Comparable Implementation Code">
      <p class="muted">Counts matched application key snippets and splits rows by benchmark category. Different categories are not merged because their code shape and capability requirements are different.</p>
      <p class="muted">With-plugin rows keep plugin/generated support in a separate column. The app footprint is the same-behavior implementation surface; generator and with-plugin harness code is visible, but not mixed into business code size.</p>
      <ResultTable
        columns={columns}
        data={gridRows}
        rowKey="id"
        title="Implementation Footprint"
      />
    </Section>
  )
}

function Equality({ equal }: { equal: boolean | null }): WriterNode {
  if (equal === null) return <span>-</span>
  return <Pill bad={!equal}>{equal ? 'equal' : 'different'}</Pill>
}

function ContractHashes({ values }: { values: readonly string[] }): WriterNode {
  if (!values.length) return <span class="muted">-</span>
  return <span class="contract-hashes">{values.map(value => <code>{value}</code>)}</span>
}

function ContractCheckCell({ equal, hashes }: { equal: boolean | null; hashes: readonly string[] }): WriterNode {
  return (
    <span class="contract-cell">
      <Equality equal={equal} />
      <ContractHashes values={hashes} />
    </span>
  )
}

function ContractFrameworks({ values }: { values: readonly string[] }): WriterNode {
  return <span class="contract-frameworks">{values.map(framework => <FrameworkPill name={framework} />)}</span>
}

function ContractExpandedRow({ row }: { row: any }): WriterNode {
  return (
    <div class="contract-expanded-detail">
      <div><b>Body hashes</b><ContractHashes values={row.bodyHashes || []} /></div>
      <div><b>Strict contract hashes</b><ContractHashes values={row.contractHashes || []} /></div>
      <div><b>Semantic hashes</b><ContractHashes values={row.semanticContractHashes || []} /></div>
      <div><b>Request hashes</b><ContractHashes values={row.requestContractHashes || []} /></div>
      <div><b>Runtime/frameworks</b><ContractFrameworks values={row.frameworks || []} /></div>
      <div><b>Bytes</b><span class="contract-size">{row.bodyBytesRange}</span><span class="contract-size">{row.ioBytesRange}</span></div>
    </div>
  )
}

function ResponseContracts({ report, categories }: { report: BenchmarkReportData; categories?: readonly string[] }): WriterNode {
  const rows = filterResponseContracts(report, categories).map(row => ({
    ...row,
    id: `${row.category}:${row.route}`,
    bodyBytesRange: `${fmtBytes(row.bodyBytesMin)} - ${fmtBytes(row.bodyBytesMax)}`,
    ioBytesRange: `${fmtBytes(row.ioBytesPerRequestMin)} - ${fmtBytes(row.ioBytesPerRequestMax)}`,
  }))
  const columns: ColumnDef<typeof rows[number]>[] = [
    { key: 'category', label: 'Category', width: '150px', sortable: true, filterable: true, fixed: 'left', nowrap: true, render: value => <code>{value}</code>, summary: () => 'Summary' },
    { key: 'route', label: 'Route', width: '190px', sortable: true, filterable: true, nowrap: true, render: value => <code>{value}</code>, summary: rows => `${rows.length} routes` },
    { key: 'resultCount', label: 'Rows', width: '76px', sortable: true, align: 'right', nowrap: true, summary: 'sum' },
    { key: 'expectedKinds', label: 'Kind', width: '110px', render: (_value, row) => <seq>{(row.expectedKinds || []).map(kind => <Pill>{kind}</Pill>)}</seq> },
    { key: 'bodyHashesEqual', label: 'Exact body', width: '230px', wrap: true, render: (_value, row) => <ContractCheckCell equal={row.bodyHashesEqual ?? null} hashes={row.bodyHashes || []} /> },
    { key: 'contractsEqual', label: 'Strict contract', width: '260px', wrap: true, render: (_value, row) => <ContractCheckCell equal={row.contractsEqual} hashes={row.contractHashes || []} /> },
    { key: 'semanticContractsEqual', label: 'Semantic contract', width: '230px', wrap: true, render: (_value, row) => <ContractCheckCell equal={row.semanticContractsEqual} hashes={row.semanticContractHashes || []} /> },
    { key: 'requestContractsEqual', label: 'Request variants', width: '210px', wrap: true, render: (_value, row) => <ContractCheckCell equal={row.requestContractsEqual} hashes={row.requestContractHashes || []} /> },
    { key: 'bodyBytesRange', label: 'Body bytes', width: '145px', sortable: true, nowrap: true, render: value => <span class="contract-size">{value}</span> },
    { key: 'ioBytesRange', label: 'IO bytes/req', width: '155px', sortable: true, nowrap: true, render: value => <span class="contract-size">{value}</span> },
    { key: 'frameworks', label: 'Runtime/frameworks', minWidth: '280px', wrap: true, render: (_value, row) => <ContractFrameworks values={row.frameworks || []} /> },
  ]
  return (
    <Section title="Response Contract Checks">
      <p class="muted">Exact body hash, strict render-shape contract, semantic feature/data contract, body bytes, and IO bytes/request are tracked separately.</p>
      <ResultTable
        columns={columns}
        data={rows}
        rowKey="id"
        title="Response Contract Matrix"
        className="contract-grid"
        density="compact"
        bordered
        striped
        stickyHeader
        tableLayout="fixed"
        maxHeight="70vh"
      />
    </Section>
  )
}

function FeatureNotes({ report, categories }: { report: BenchmarkReportData; categories?: readonly string[] }): WriterNode {
  const details = filterDetailRows(report, categories)
  const categoryNotes = uniqueStrings(details.flatMap(row => row.categoryFeatures || []))
  const frameworks = uniqueStrings(details.map(row => row.framework))
  const frameworkRows = frameworks
    .map(framework => ({
      framework,
      notes: uniqueStrings(details
        .filter(row => row.framework === framework)
        .flatMap(row => row.frameworkFeatures || [])),
    }))
    .filter(row => row.notes.length > 0)

  if (categoryNotes.length === 0 && frameworkRows.length === 0) return null

  return (
    <Section title="Feature Notes">
      <p class="muted">These notes come from the benchmark JSON details and are rendered by the report server, not by a client renderer.</p>
      <Table
        headers={['Scope', 'Feature notes']}
        rows={[
          categoryNotes.length ? (
            <tr>
              <td>Category</td>
              <td><ul class="feature-list">{categoryNotes.map(note => <li>{note}</li>)}</ul></td>
            </tr>
          ) : null,
          ...frameworkRows.map(row => (
            <tr>
              <td><FrameworkPill name={row.framework} /></td>
              <td><ul class="feature-list">{row.notes.map(note => <li>{note}</li>)}</ul></td>
            </tr>
          )),
        ].filter(Boolean)}
      />
    </Section>
  )
}

function FrameworkDefinitions({ report }: { report: BenchmarkReportData }): WriterNode {
  return (
    <Section title="Runtime / Framework Definitions">
      <Table
        headers={['Display name', 'Internal id', 'Benchmark meaning']}
        rows={(report.frameworks || []).map(row => (
          <tr>
            <td><FrameworkPill name={row.name} /></td>
            <td><code>{row.name}</code></td>
            <td>{frameworkDescription(row.name, row.description)}</td>
          </tr>
        ))}
      />
    </Section>
  )
}

function ResultDetailContent({ row, detail }: { row: ResultRow; detail?: DetailRow }): WriterNode {
  const probe = row.responseProbe
  const mixed = row.mixedProbe
  const featureNotes = [...(detail?.frameworkFeatures || []), ...(detail?.categoryFeatures || [])]
  return (
    <div class="detail-body">
      <div class="metric-grid">
        <Metric label="Req/s" value={fmt(row.requestsPerSec)} />
        <Metric label="Avg latency" value={`${fmt(row.latencyAvg)}ms`} />
        <Metric label="P99 latency" value={`${fmt(row.latencyP99)}ms`} />
        <Metric label="IO bytes/req" value={fmtBytes(ioBytesPerRequest(row))} />
      </div>
      <p class="muted">Route: <code>{detail?.method || 'n/a'}</code> <code>{detail?.path || 'n/a'}</code></p>
      <p class="muted">
        Probe: {probe ? <seq><code>{probe.statusCode}</code> <code>{probe.expectedKind}</code> <code>{probe.contentType}</code> body <code>{fmtBytes(probe.bodyBytes)}</code> strict <code>{probe.contractHash}</code> semantic <code>{probe.semanticContractHash}</code></seq> : mixed ? <seq>mixed <code>{mixed.probedRoutes}/{mixed.routeCount}</code> body <code>{fmtBytes(mixed.bodyBytesTotal)}</code> strict <code>{mixed.contractHash}</code> semantic <code>{mixed.semanticContractHash}</code></seq> : '-'}
      </p>
      <h3>Runtime / Category Features</h3>
      {featureNotes.length ? <ul class="feature-list">{featureNotes.map(item => <li>{item}</li>)}</ul> : <p class="muted">No feature notes recorded.</p>}
      <h3 style="margin-top:14px">Key Code</h3>
      {detail?.snippets?.length
        ? <seq>
          <DetailSnippetGrid snippets={detail.snippets} />
          {detail.snippets.map(snippet => <CodeBlock snippet={snippet} />)}
        </seq>
        : <p class="muted">No exact snippet was matched. Source files: {detail?.sourceFiles.map(file => <code>{file}</code>)}</p>}
    </div>
  )
}

function ResultsByCategory({
  report,
  categories,
  onOpenDetail,
}: {
  report: BenchmarkReportData
  categories?: readonly string[]
  onOpenDetail?: (id: string) => void | Promise<void>
}): WriterNode {
  const rowsForPage = filterResults(report, categories)
  const categoriesForPage = categories?.length ? categories.filter(category => rowsForPage.some(row => row.category === category)) : [...new Set(rowsForPage.map(row => row.category))]
  return (
    <seq>
      {categoriesForPage.map(category => {
        const rows = rowsForPage.filter(row => row.category === category).slice().sort((a, b) => b.requestsPerSec - a.requestsPerSec)
        return (
          <Section title={category}>
            <seq>
              <Table
                headers={['Route', 'Framework', 'Req/s', 'Latency avg', 'Latency p99', 'Throughput', 'IO bytes/req', 'Errors', 'Detail']}
                rows={rows.map(row => (
                  <tr>
                    <td>{row.route}</td>
                    <td>{frameworkLabel(row.framework)}</td>
                    <td>{fmt(row.requestsPerSec)}</td>
                    <td>{fmt(row.latencyAvg)}ms</td>
                    <td>{fmt(row.latencyP99)}ms</td>
                    <td>{fmtBytes(row.throughputBytes)}/s</td>
                    <td>{fmtBytes(ioBytesPerRequest(row))}</td>
                    <td>{row.errors + row.timeouts + (row.non2xx || 0)}</td>
                    <td>
                      {onOpenDetail
                        ? <a class="detail-link" href={`/detail/${getBenchmarkResultId(row)}`}>open</a>
                        : <span class="muted">modal unavailable</span>}
                    </td>
                  </tr>
                ))}
              />
            </seq>
          </Section>
        )
      })}
    </seq>
  )
}

function ResultDetailModal({
  report,
  modal,
  onClose,
}: {
  report: BenchmarkReportData
  modal: DetailModalQuery
  onClose: () => void | Promise<void>
}): WriterNode {
  const data = modal.id ? getBenchmarkDetailPageData(report, modal.id) : null
  if (!data) return <SimpleDialog title="Benchmark Result Detail" open={false} />
  return (
    <SimpleDialog
      title="Benchmark Result Detail"
      open
      onClose={onClose}
      size="xl"
      maxWidth="1120px"
      className="benchmark-detail-modal"
    >
      <div class="detail-header">
        <FrameworkPill name={data.row.framework} />
        <Pill>{data.row.category}</Pill>
        <Pill>{data.row.route}</Pill>
      </div>
      <ResultDetailContent row={data.row} detail={data.detail} />
    </SimpleDialog>
  )
}

function PageHeading({ page }: { page: BenchmarkReportPageDef }): WriterNode {
  return (
    <div class="page-title">
      <div>
        <h2>{page.title}</h2>
        <p class="muted">{page.description}</p>
      </div>
      <span class="page-label">{page.label}</span>
    </div>
  )
}

function ReportNavButton({ item, activePage }: {
  item: BenchmarkReportPageDef
  activePage: ReportPageId
}): WriterNode {
  return (
    <a
      href={`?page=${item.id}`}
      class={item.id === activePage ? 'active' : ''}
      data-report-page={item.id}
    >
      {item.label}
    </a>
  )
}

function ReportNavPartial({ activePage }: {
  activePage: ReportPageId
}): WriterNode {
  return (
    <nav class="report-nav" data-report-nav="html-links">
      {REPORT_PAGE_DEFS.map(item => (
        <ReportNavButton item={item} activePage={activePage} />
      ))}
    </nav>
  )
}

function ReportNotice({ page }: { page: BenchmarkReportPageDef }): WriterNode {
  return (
    <div class="notice">
      <strong>server-reactor standard runtime report.</strong> This benchmark website is written and rendered by the Server Reactor standard runtime. Page navigation updates only the report surface, and the raw benchmark JSON remains available as data.
      {page.categories?.length ? <seq> Current category filter: {page.categories.map(category => <Pill>{category}</Pill>)}</seq> : null}
    </div>
  )
}

const COMPARISON_CONTRACTS = [
  { area: 'Micro overhead', categories: ['api-micro'], rule: 'Ping and tiny fixed-response requests are isolated from application API and template summaries.' },
  { area: 'Pure API', categories: ['api'], rule: 'JSON API routes compare normal API handlers with equivalent response contracts.' },
  { area: 'Complex API', categories: ['api-state', 'api-complex-endpoint', 'mixed'], rule: 'Stateful operations, mixed route pools, and same-endpoint varied bodies stay grouped away from fixed-response micro routes.' },
  { area: 'HTML / template', categories: ['template-html', 'template-dashboard', 'template-webform', 'template-datagrid', 'datagrid-mutation', 'datagrid-mixed'], rule: 'Same user behavior is compared: server-side render or mutation returns updated HTML UI. Reactor uses its mainstream writer/tree/direct mechanisms; Fastify/Nunjucks rows use template engines or structured controller/view code, not raw string concatenation handlers.' },
  { area: 'Reactor modes', categories: ['api', 'api-state', 'api-complex-endpoint', 'mixed', 'template-html', 'template-dashboard', 'template-webform', 'template-datagrid', 'datagrid-mutation', 'datagrid-mixed', 'reactor-feature'], rule: 'Cached/direct and no-plugin/with-plugin rows are split; percentages are only against the fastest row in the same category.' },
  { area: 'Plugin boundary', categories: ['reactor-feature'], rule: 'No-plugin benchmark code does not import the Farm plugin; with-plugin rows come from the independent generated benchmark project and are measured results, not assumed wins.' },
]

function ComparisonContract({ categories }: { categories?: readonly string[] }): WriterNode {
  const set = categorySet(categories)
  const rows = set
    ? COMPARISON_CONTRACTS.filter(row => row.categories.some(category => set.has(category)))
    : COMPARISON_CONTRACTS
  return (
    <Section title="Comparison Contract">
      <Table
        headers={['Area', 'Applies to', 'Rule']}
        rows={rows.map(row => (
          <tr>
            <td>{row.area}</td>
            <td>{row.categories.map(category => <Pill>{category}</Pill>)}</td>
            <td>{row.rule}</td>
          </tr>
        ))}
      />
    </Section>
  )
}

function ResultPage({ report, page }: { report: BenchmarkReportData; page: BenchmarkReportPageDef }): WriterNode {
  const categories = page.categories || []
  return (
    <seq>
      <SummaryCards report={report} categories={categories} />
      <ReportNotice page={page} />
      <ComparisonContract categories={categories} />
      <FeatureNotes report={report} categories={categories} />
      <PerformanceInterpretation report={report} categories={categories} />
      <Charts report={report} categories={categories} />
      <FrameworkCoverage report={report} categories={categories} />
      <NativeRuntimeContext report={report} categories={categories} />
      <ScenarioGroups report={report} categories={categories} />
      <CategorySummaryTable report={report} categories={categories} />
      <ResponseContracts report={report} categories={categories} />
      <ResultsByCategory report={report} categories={categories} onOpenDetail={() => undefined} />
    </seq>
  )
}

function ImplementationPage({ report, page }: { report: BenchmarkReportData; page: BenchmarkReportPageDef }): WriterNode {
  return (
    <seq>
      <SummaryCards report={report} />
      <ReportNotice page={page} />
      <ImplementationMetrics report={report} />
    </seq>
  )
}

function flatNativeBenchmarkRows(report: BenchmarkReportData) {
  return (report.nativeBenchmarks || []).flatMap(section => section.rows.map(row => ({ ...row, section: section.title, description: section.description })))
}

function nativeBenchmarkValue(rows: ReturnType<typeof flatNativeBenchmarkRows>, metric: string): number {
  const row = rows.find(item => item.metric === metric)
  return row?.rustFastPath ?? row?.rustNative ?? row?.rustTree ?? 0
}

type RuntimeComparisonScenario = {
  label: string
  nativeMetric: string
  nativeOps: number
  nativeNote: string
  measuredNote: string
  rows: ResultRow[]
}

function runtimeComparisonScenarios(report: BenchmarkReportData, nativeRows: ReturnType<typeof flatNativeBenchmarkRows>): RuntimeComparisonScenario[] {
  const results = report.results || []
  return [
    {
      nativeMetric: 'Simple template fast path',
      nativeOps: nativeBenchmarkValue(nativeRows, 'Simple template fast path'),
      label: 'Ping / minimum dispatch',
      nativeNote: 'server-reactor-native-napi simple native template primitive',
      measuredNote: 'HTTP ping rows include Fastify, standard cached, direct, and available native-host rows',
      rows: results.filter(row => row.category === 'api-micro' && row.route === 'ping'),
    },
    {
      nativeMetric: 'Static route /',
      nativeOps: nativeBenchmarkValue(nativeRows, 'Static route /'),
      label: 'Route match / ping path',
      nativeNote: 'server-reactor-native-napi radix route lookup primitive',
      measuredNote: 'HTTP ping rows show the full server/runtime dispatch path',
      rows: results.filter(row => row.category === 'api-micro' && row.route === 'ping'),
    },
    {
      nativeMetric: 'Dashboard template fast path',
      nativeOps: nativeBenchmarkValue(nativeRows, 'Dashboard template fast path'),
      label: 'Dashboard HTML render',
      nativeNote: 'server-reactor-native-napi dashboard template primitive',
      measuredNote: 'Dashboard HTTP rows include cached/direct Reactor and template framework rows; reactor-libreactor-sm appears where the fixture supports the route',
      rows: results.filter(row => row.category === 'template-dashboard' && row.route === 'html-dashboard'),
    },
    {
      nativeMetric: 'Large 100-row template fast path',
      nativeOps: nativeBenchmarkValue(nativeRows, 'Large 100-row template fast path'),
      label: 'DataGrid HTML render',
      nativeNote: 'server-reactor-native-napi 100-row template primitive',
      measuredNote: 'DataGrid HTTP rows compare normal Server Reactor runtime rows and external template rows',
      rows: results.filter(row => row.category === 'template-datagrid' && row.route === 'html-datagrid'),
    },
    {
      nativeMetric: 'SharedState set+get',
      nativeOps: nativeBenchmarkValue(nativeRows, 'SharedState set+get'),
      label: 'State API rows',
      nativeNote: 'server-reactor-native-napi shared-state bridge primitive',
      measuredNote: 'State API HTTP rows include Fastify, Express, standard cached, and direct Server Reactor rows',
      rows: results.filter(row => row.category === 'api-state'),
    },
  ].filter(scenario => scenario.nativeOps > 0 || scenario.rows.length > 0)
}

function runtimeComparisonRows(scenarios: RuntimeComparisonScenario[]) {
  return scenarios.flatMap(scenario => {
    const bestHttp = scenario.rows.reduce((best, row) => row.requestsPerSec > (best?.requestsPerSec || 0) ? row : best, null as ResultRow | null)
    const measuredRows = scenario.rows
      .slice()
      .sort((a, b) => b.requestsPerSec - a.requestsPerSec)
      .map(row => ({
        scenario,
        framework: row.framework,
        kind: row.framework === 'spidermonkey' ? 'HTTP embedded host row' : 'HTTP runtime/framework row',
        categoryRoute: `${row.category} / ${row.route}`,
        throughput: row.requestsPerSec,
        unit: 'req/s',
        ratio: bestHttp?.requestsPerSec ? row.requestsPerSec / bestHttp.requestsPerSec : null,
        note: scenario.measuredNote,
      }))
    const nativeRows = scenario.nativeOps > 0
      ? [{
        scenario,
        framework: 'server-reactor-native-napi',
        kind: 'native primitive row',
        categoryRoute: scenario.nativeMetric,
        throughput: scenario.nativeOps,
        unit: 'ops/s',
        ratio: null,
        note: scenario.nativeNote,
      }]
      : []
    return [...measuredRows, ...nativeRows]
  })
}

function effectiveCpuCores(row: RuntimeResourceMetric): number {
  return row.cpuPercent / 100
}

function resourceMetricByFramework(metrics: RuntimeResourceMetric[]): Map<string, RuntimeResourceMetric> {
  const map = new Map<string, RuntimeResourceMetric>()
  for (const row of metrics) {
    const previous = map.get(row.framework)
    if (!previous || row.cpuPercent > previous.cpuPercent) map.set(row.framework, row)
  }
  return map
}

function runtimeResourceSummaryRows(metrics: RuntimeResourceMetric[]) {
  return metrics
    .slice()
    .sort((a, b) => effectiveCpuCores(b) - effectiveCpuCores(a) || b.threads - a.threads)
    .map(row => ({
      ...row,
      effectiveCores: effectiveCpuCores(row),
    }))
}

function nativePrimitiveRows(scenarios: RuntimeComparisonScenario[]) {
  return scenarios
    .filter(scenario => scenario.nativeOps > 0)
    .map(scenario => ({
      scenario: scenario.label,
      metric: scenario.nativeMetric,
      throughput: scenario.nativeOps,
      unit: 'ops/s',
      note: scenario.nativeNote,
    }))
}

function resourceChartRows(metrics: RuntimeResourceMetric[], field: 'rssBytes' | 'cpuPercent' | 'threads'): Array<{ label: string; value: number }> {
  return metrics
    .map(row => ({
      label: `${frameworkLabel(row.framework)} ${row.scope === 'child-process' ? 'child' : 'process'}:${row.pid}`,
      value: field === 'rssBytes' ? row.rssBytes / 1024 / 1024 : Number(row[field]),
    }))
    .filter(row => Number.isFinite(row.value))
    .sort((a, b) => b.value - a.value)
}

function RuntimeComparePage({ report, page }: { report: BenchmarkReportData; page: BenchmarkReportPageDef }): WriterNode {
  const nativeRows = flatNativeBenchmarkRows(report)
  const categoryLabels: Record<string, string> = {
    'api-micro': 'Micro',
    api: 'API',
    'api-state': 'Complex API / state',
    'api-complex-endpoint': 'Complex API / mutation endpoint',
    mixed: 'Mixed API route pool',
    'template-html': 'Normal HTML page',
    'template-dashboard': 'Dashboard page',
    'template-webform': 'WebForm page + mutation',
    'template-datagrid': 'DataGrid page',
    'datagrid-mutation': 'DataGrid mutation',
    'datagrid-mixed': 'DataGrid mixed page + mutation',
    'reactor-feature': 'Reactor feature/runtime probes',
  }
  const measuredRows = (report.results || [])
    .slice()
    .sort((a, b) => (
      a.category.localeCompare(b.category)
      || a.route.localeCompare(b.route)
      || b.requestsPerSec - a.requestsPerSec
      || a.framework.localeCompare(b.framework)
    ))
  const measuredSummary = uniqueStrings(measuredRows.map(row => row.category))
    .map(category => {
      const rows = measuredRows.filter(row => row.category === category)
      const frameworks = uniqueStrings(rows.map(row => row.framework))
      const best = rows.slice().sort((a, b) => b.requestsPerSec - a.requestsPerSec)[0]
      return { category, rows, frameworks, best }
    })
  const scenarios = runtimeComparisonScenarios(report, nativeRows)
  const comparisonRows = runtimeComparisonRows(scenarios)
  const primitiveRows = nativePrimitiveRows(scenarios)
  const resourceMetrics = report.resourceMetrics || []
  const resourceByFramework = resourceMetricByFramework(resourceMetrics)
  const resourceSummaryRows = runtimeResourceSummaryRows(resourceMetrics)
  const coverageRows = report.summaries.runtimeCoverage || sameRouteRuntimeCoverage(report)
  const duplicateRouteRows = report.summaries.runtimeRowHealth?.duplicateRouteRows
    || exactRouteRuntimeRows(report).filter(row => row.duplicateFrameworks.length > 0).map(row => ({
      category: row.category,
      route: row.route,
      duplicateFrameworks: row.duplicateFrameworks,
    }))
  const unhealthyRows = report.summaries.runtimeRowHealth?.unhealthyRows || unhealthyRuntimeRows(report)

  return (
    <seq>
      <ReportNotice page={page} />
      <Section title="Runtime Model Scope">
        <p class="muted">
          This page is the generic runtime comparison surface. It is not a native-only tab. It covers API, complex API, mutation, normal page/template, DataGrid, mixed route, and reactor-feature categories. It keeps standard runtime, custom/direct runtime, plugin-generated runtime, external framework rows, reactor-libreactor-sm rows, and server-reactor-native-napi rows visible together.
        </p>
        <p class="muted">
          Server Reactor is not React SSR, not a streaming-only framework, and not a UI framework. HTML is an independent subsystem layered over the core. Its HTML tags are writer nodes that produce a byte stream in execution time; they are not spatial DOM objects owned by a client UI tree. All runtime tracks use the same <code>WriterNode</code> model. The standard runtime can extend custom writer nodes/tags, and native runtimes can attach their own XML/markup/component writer set. The current compile plugin is mainly an HTML/API optimization path over the model.
        </p>
      </Section>
      <Section title="Report Schema">
        <Table
          headers={['Field', 'Value']}
          rows={[
            <tr>
              <td>schemaVersion</td>
              <td>{report.schemaVersion}</td>
            </tr>,
            <tr>
              <td>schema.name</td>
              <td><code>{report.schema?.name || 'legacy'}</code></td>
            </tr>,
            <tr>
              <td>schema.parityCommand</td>
              <td><code>{report.schema?.parityCommand || 'legacy'}</code></td>
            </tr>,
            <tr>
              <td>schema.packageParityCommand</td>
              <td><code>{report.schema?.packageParityCommand || 'legacy'}</code></td>
            </tr>,
            <tr>
              <td>schema.addedFields</td>
              <td>{report.schema?.addedFields?.length ? report.schema.addedFields.map(field => <seq><code>{field}</code> </seq>) : <span class="muted">legacy</span>}</td>
            </tr>,
            <tr>
              <td>schema.fieldDescriptions</td>
              <td>{report.schema?.fieldDescriptions ? Object.entries(report.schema.fieldDescriptions).map(([field, description]) => <p><code>{field}</code>: {description}</p>) : <span class="muted">legacy</span>}</td>
            </tr>,
          ]}
        />
      </Section>
      <Section title="Newest Runtime Track Status">
        <p class="muted">
          The target contract is one newest Server Reactor demo model that can be written once as a backend-side reactor program and then run through each runtime family. Runtime-specific files should be host adapters, bundle wrappers, or smoke harnesses; they should not be separate older framework models.
        </p>
        <p class="muted">
          The canonical parity smoke for this matrix is <code>pnpm run test:reactor-all-runtimes</code>. From this package, <code>pnpm --filter server-reactor-benchmark test:all-runtimes</code> delegates to the same root command.
        </p>
        <Table
          headers={['Runtime track', 'Host', 'Report rows', 'Newest demo support', 'Benchmark website status']}
          rows={RUNTIME_TRACKS.map(row => (
            <tr>
              <td><strong>{row.runtime}</strong></td>
              <td>{row.host}</td>
              <td>{row.reportRows.map(name => <FrameworkPill name={name} />)}</td>
              <td>{row.newestSurface}</td>
              <td>{row.benchmarkSurface}</td>
            </tr>
          ))}
        />
      </Section>
      <Section title="Same Route Coverage">
        <p class="muted">
          This summary counts the exact route/workload contracts used by the table below. A zero missing count means that runtime has a measured row for every route it is expected to cover in the current report.
        </p>
        <Table
          headers={['Runtime/framework', 'Expected same-route rows', 'Measured rows', 'Missing rows', 'Coverage']}
          rows={coverageRows.map(row => (
            <tr>
              <td><FrameworkPill name={row.framework} /></td>
              <td>{row.expected}</td>
              <td>{row.measured}</td>
              <td>{row.missing === 0 ? <Pill>0</Pill> : <Pill bad>{row.missing}</Pill>}</td>
              <td>{fmt(row.coverage * 100, 2)}%</td>
            </tr>
          ))}
        />
      </Section>
      <Section title="Runtime Row Health">
        <p class="muted">
          These checks protect the comparison table from silent data problems. Duplicate route/runtime rows and unhealthy rows with errors, timeouts, or non-2xx responses must stay at zero.
        </p>
        <Table
          headers={['Check', 'Count', 'Status']}
          rows={[
            <tr>
              <td>Duplicate route/runtime rows</td>
              <td>{duplicateRouteRows.length}</td>
              <td>{duplicateRouteRows.length === 0 ? <Pill>ok</Pill> : <Pill bad>{duplicateRouteRows.map(row => `${row.category}/${row.route}:${row.duplicateFrameworks.join('+')}`).join(', ')}</Pill>}</td>
            </tr>,
            <tr>
              <td>Rows with errors, timeouts, or non-2xx</td>
              <td>{unhealthyRows.length}</td>
              <td>{unhealthyRows.length === 0 ? <Pill>ok</Pill> : <Pill bad>{unhealthyRows.map(row => `${row.framework}:${row.category}/${row.route}`).join(', ')}</Pill>}</td>
            </tr>,
          ]}
        />
      </Section>
      <Section title="Runtime Effective CPU / Threads">
        {resourceSummaryRows.length === 0 ? (
          <p class="muted">No process resource metrics are attached to this report JSON. Re-run <code>pnpm --filter server-reactor-benchmark bench:all-runtime</code> to record Effective CPU cores, Real CPU %, RSS, and thread counts.</p>
        ) : (
          <seq>
            <p class="muted">
              Effective CPU cores are calculated as <code>CPU percent / 100</code>. A value above <code>1.00</code> means the runtime process used more than one CPU core during its measured window. Thread count is the process thread count captured from <code>/proc</code>.
            </p>
            <Table
              headers={['Runtime/framework', 'Scope', 'Effective CPU cores', 'Real CPU %', 'Threads', 'RSS', 'CPU seconds / elapsed', 'Note']}
              rows={resourceSummaryRows.map(row => (
                <tr>
                  <td><FrameworkPill name={row.framework} /></td>
                  <td>{row.scope}</td>
                  <td>{fmt(row.effectiveCores, 2)} cores</td>
                  <td>{fmt(row.cpuPercent, 2)}%</td>
                  <td>{row.threads}</td>
                  <td>{fmtBytes(row.rssBytes)}</td>
                  <td>{fmt(row.cpuSeconds, 2)}s / {fmt(row.elapsedSeconds, 2)}s</td>
                  <td>{row.note || '-'}</td>
                </tr>
              ))}
            />
          </seq>
        )}
      </Section>
      <Section title="Same Route Runtime Comparison">
        <p class="muted">
          This table is the strict comparison surface: each row is one exact benchmark route/workload. A runtime only appears as measured when it has that exact route contract in the report. Non-comparable cells are marked <code>n/a</code>; if a required runtime cell ever shows <code>missing</code>, that runtime has failed the same-workload contract and must not be treated as comparable for that row.
        </p>
        <Table
          headers={['Category', 'Route', 'Fastify', 'Fastify + EJS', 'Fastify MVC', 'Nunjucks', 'standard cached', 'standard cached + plugin', 'direct', 'direct + plugin', 'reactor-libreactor-sm', 'Fastest']}
          rows={exactRouteRuntimeRows(report).map(item => {
            const cell = (name: string) => {
              const row = item.byRuntime.get(name)
              if (row) return <seq>{fmt(row.requestsPerSec, 2)} <span class="muted">req/s</span></seq>
              return strictRuntimeExpected(name, item.category, item.route) ? <Pill bad>missing</Pill> : <span class="muted">n/a</span>
            }
            return (
              <tr>
                <td><code>{item.category}</code></td>
                <td><code>{item.route}</code></td>
                <td>{cell('fastify')}</td>
                <td>{cell('fastify-ejs')}</td>
                <td>{cell('fastify-mvc')}</td>
                <td>{cell('nunjucks')}</td>
                <td>{cell('reactor-noplugin')}</td>
                <td>{cell('reactor-withplugin')}</td>
                <td>{cell('reactor-custom-noplugin')}</td>
                <td>{cell('reactor-custom-withplugin')}</td>
                <td>{cell('spidermonkey')}</td>
                <td>{item.best ? <seq><FrameworkPill name={item.best.framework} /> {fmt(item.best.requestsPerSec, 2)} req/s</seq> : '-'}</td>
              </tr>
            )
          })}
        />
      </Section>
      <Section title="Native Primitive Measurements">
        <p class="muted">
          These <code>server-reactor-native-napi</code> rows are native building-block microbenchmarks. They use <code>ops/s</code>, not HTTP <code>req/s</code>. The same rows are also repeated in the normal HTTP Scenario Placement table so the native runtime track stays visible with every runtime family, but they are not ranked as HTTP request rows.
        </p>
        <Table
          headers={['Scenario', 'Runtime', 'Native metric', 'Throughput', 'Unit', 'Note']}
          rows={primitiveRows.map(row => (
            <tr>
              <td>{row.scenario}</td>
              <td><FrameworkPill name="server-reactor-native-napi" /></td>
              <td><code>{row.metric}</code></td>
              <td>{fmt(row.throughput, 2)}</td>
              <td>{row.unit}</td>
              <td>{row.note}</td>
            </tr>
          ))}
        />
      </Section>
      <Section title="HTTP Scenario Placement">
        <p class="muted">
          HTTP <code>req/s</code> rows may be ranked within the same scenario. Native <code>ops/s</code> rows are shown beside them for runtime-track visibility. CPU effect and memory effect are calculated only from exact row throughput when a matching runtime process resource sample exists.
        </p>
        <Table
          headers={['Scenario', 'Runtime/framework', 'Kind', 'Category / route', 'Throughput', 'Unit', 'HTTP ratio', 'CPU effect', 'Memory effect', 'CPU cores', 'CPU %', 'Threads', 'RSS', 'Note']}
          rows={comparisonRows.map(row => {
            const resource = resourceByFramework.get(row.framework)
            const cpuCores = resource ? effectiveCpuCores(resource) : 0
            const rssMb = resource ? resource.rssBytes / 1024 / 1024 : 0
            const rowCpuEffect = resource && cpuCores > 0.001 ? row.throughput / cpuCores : null
            const rowMemoryEffect = resource && rssMb > 0 ? row.throughput / rssMb : null
            return (
              <tr>
                <td>{row.scenario.label}</td>
                <td><FrameworkPill name={row.framework} /></td>
                <td>{row.kind}</td>
                <td><code>{row.categoryRoute}</code></td>
                <td>{fmt(row.throughput, 2)}</td>
                <td>{row.unit}</td>
                <td>{row.ratio ? `${fmt(row.ratio, 2)}x` : '-'}</td>
                <td>{rowCpuEffect == null ? '-' : `${fmt(rowCpuEffect, 2)} ${row.unit}/core`}</td>
                <td>{rowMemoryEffect == null ? '-' : `${fmt(rowMemoryEffect, 2)} ${row.unit}/MB`}</td>
                <td>{resource ? fmt(cpuCores, 2) : '-'}</td>
                <td>{resource ? `${fmt(resource.cpuPercent, 2)}%` : '-'}</td>
                <td>{resource ? resource.threads : '-'}</td>
                <td>{resource ? fmtBytes(resource.rssBytes) : '-'}</td>
                <td>{row.note}</td>
              </tr>
            )
          })}
        />
      </Section>
      <Section title="Measured HTTP Runtime Matrix">
        <Table
          headers={['Group', 'Category', 'Routes', 'Runtimes/frameworks', 'Fastest measured row']}
          rows={measuredSummary.map(item => (
            <tr>
              <td>{categoryLabels[item.category] || item.category}</td>
              <td><code>{item.category}</code></td>
              <td>{uniqueStrings(item.rows.map(row => row.route)).map(route => <seq><code>{route}</code> </seq>)}</td>
              <td>{item.frameworks.map(framework => <FrameworkPill name={framework} />)}</td>
              <td>{item.best ? <seq><FrameworkPill name={item.best.framework} /> <code>{item.best.route}</code> {fmt(item.best.requestsPerSec, 2)} req/s</seq> : '-'}</td>
            </tr>
          ))}
        />
      </Section>
      <Section title="CPU / Threads / Memory">
        {resourceMetrics.length === 0 ? (
          <p class="muted">No process resource metrics are attached to this report JSON. Re-run <code>pnpm --filter server-reactor-benchmark bench:all-runtime</code> to record Effective CPU cores, Real CPU %, RSS, and thread counts.</p>
        ) : (
          <seq>
            <p class="muted">
              These charts compare runtime process resources from the same benchmark run. Node standard/cache/custom rows marked <code>process</code> include the benchmark runner process; plugin, direct child-process, and libreactor-sm rows marked <code>child</code> are measured from their server process.
            </p>
            <div class="charts">
              <EChartsBarChart title="RSS memory by runtime process" rows={resourceChartRows(resourceMetrics, 'rssBytes')} valueLabel="MB" />
              <EChartsBarChart title="CPU percent by runtime process" rows={resourceChartRows(resourceMetrics, 'cpuPercent')} valueLabel="%" />
              <EChartsBarChart title="Thread count by runtime process" rows={resourceChartRows(resourceMetrics, 'threads')} valueLabel="threads" />
            </div>
            <Table
              headers={['Runtime/framework', 'Scope', 'PID', 'Processes', 'Effective CPU cores', 'Real CPU %', 'CPU seconds', 'Elapsed', 'Threads', 'RSS', 'Note']}
              rows={resourceMetrics.slice().sort((a, b) => b.cpuPercent - a.cpuPercent).map(row => (
                <tr>
                  <td><FrameworkPill name={row.framework} /></td>
                  <td>{row.scope}</td>
                  <td>{row.pid}</td>
                  <td>{row.processCount || 1}</td>
                  <td>{fmt(effectiveCpuCores(row), 2)}</td>
                  <td>{fmt(row.cpuPercent, 2)}%</td>
                  <td>{fmt(row.cpuSeconds, 2)}s</td>
                  <td>{fmt(row.elapsedSeconds, 2)}s</td>
                  <td>{row.threads}</td>
                  <td>{fmtBytes(row.rssBytes)}</td>
                  <td>{row.note || '-'}</td>
                </tr>
              ))}
            />
          </seq>
        )}
      </Section>
      <Section title="All Measured Runtime Rows">
        <Table
          headers={['Group', 'Category', 'Route', 'Runtime/framework', 'Req/s', 'Latency avg', 'Latency p99', 'Errors']}
          rows={measuredRows.map(row => (
            <tr>
              <td>{categoryLabels[row.category] || row.category}</td>
              <td><code>{row.category}</code></td>
              <td><code>{row.route}</code></td>
              <td><FrameworkPill name={row.framework} /></td>
              <td>{fmt(row.requestsPerSec, 2)}</td>
              <td>{fmt(row.latencyAvg, 2)}ms</td>
              <td>{fmt(row.latencyP99, 2)}ms</td>
              <td>{row.errors + row.timeouts + (row.non2xx || 0)}</td>
            </tr>
          ))}
        />
      </Section>
    </seq>
  )
}

function NativeRuntimePage({ report, page }: { report: BenchmarkReportData; page: BenchmarkReportPageDef }): WriterNode {
  const rows = flatNativeBenchmarkRows(report)
  const bestTemplate = rows.find(row => row.metric === 'Simple template fast path')?.rustFastPath
  const xlTemplate = rows.find(row => row.metric === 'XL 500-row template fast path')?.rustFastPath
  const routeMiss = rows.find(row => row.metric === 'Route miss')?.rustNative
  const sharedState = rows.find(row => row.metric === 'SharedState set+get')?.rustNative

  return (
    <seq>
      <ReportNotice page={page} />
      <Section title="Native Runtime Scope">
        <p class="muted">
          These rows come from <code>packages/server-reactor-packages/server-reactor-native/bench-template.js</code>. This tab only shows server-reactor-native raw building-block data. Cross-runtime comparison lives in the normal Runtime Compare tab, where standard runtime, custom/direct runtime, plugin rows, reactor-libreactor-sm, external framework rows, and server-reactor-native-napi rows are shown together.
        </p>
        <p class="muted">
          Server Reactor is not React SSR, not a streaming-only framework, and not a UI framework. Native runtime is not a native UI layer. HTML is an independent subsystem; HTML tags are writer nodes that produce a byte stream in execution time, not spatial DOM objects. The core mechanism is not tied to HTML. All runtime tracks support the same <code>WriterNode</code> model: the standard runtime can extend custom writer nodes/tags, and native runtimes can define their own XML/markup/component writer set while still using the same hook, state-flow, registration, callback, and client/server boundary model. The current compile plugin should be read as an HTML/API optimization path over that model.
        </p>
        <div class="metric-grid">
          <Metric label="Simple fast path" value={bestTemplate ? `${fmt(bestTemplate, 2)} ops/s` : '-'} />
          <Metric label="XL template fast path" value={xlTemplate ? `${fmt(xlTemplate, 2)} ops/s` : '-'} />
          <Metric label="Route miss" value={routeMiss ? `${fmt(routeMiss, 2)} ops/s` : '-'} />
          <Metric label="SharedState set+get" value={sharedState ? `${fmt(sharedState, 2)} ops/s` : '-'} />
        </div>
      </Section>
      <Section title="server-reactor-native Benchmark Rows">
        {rows.length === 0 ? (
          <p class="muted">No native benchmark rows are attached to this report JSON.</p>
        ) : (
          <Table
            headers={['Section', 'Metric', 'JS baseline', 'Rust tree/native', 'Rust fast path', 'Unit', 'Note']}
            rows={rows.map(row => (
              <tr>
                <td>{row.section}</td>
                <td>{row.metric}</td>
                <td>{row.jsBaseline ? fmt(row.jsBaseline, 2) : '-'}</td>
                <td>{row.rustTree ? fmt(row.rustTree, 2) : row.rustNative ? fmt(row.rustNative, 2) : '-'}</td>
                <td>{row.rustFastPath ? fmt(row.rustFastPath, 2) : '-'}</td>
                <td>{row.unit}</td>
                <td>{row.note || row.description}</td>
              </tr>
            ))}
          />
        )}
      </Section>
    </seq>
  )
}

function ContractsPage({ report, page }: { report: BenchmarkReportData; page: BenchmarkReportPageDef }): WriterNode {
  return (
    <seq>
      <SummaryCards report={report} />
      <ReportNotice page={page} />
      <ResponseContracts report={report} />
    </seq>
  )
}

function PageBody({ report, page }: { report: BenchmarkReportData; page: BenchmarkReportPageDef }): WriterNode {
  if (page.kind === 'results') return <ResultPage report={report} page={page} />
  if (page.kind === 'runtime') return <RuntimeComparePage report={report} page={page} />
  if (page.kind === 'native') return <NativeRuntimePage report={report} page={page} />
  if (page.kind === 'implementation') return <ImplementationPage report={report} page={page} />
  if (page.kind === 'contracts') return <ContractsPage report={report} page={page} />
  return <ResultPage report={report} page={getBenchmarkReportPage('api')} />
}

function ReportHeader({ report, jsonUrl }: { report: BenchmarkReportData; jsonUrl: string }): WriterNode {
  return (
    <header>
      <h1>Core Benchmark Dashboard</h1>
      <div class="meta">
        This benchmark website is written and rendered by the Server Reactor standard runtime. Generated {report.generatedAt}; data <code>{jsonUrl}</code>.
      </div>
    </header>
  )
}

function ReportSurface({ report, defaultPage }: {
  report: BenchmarkReportData
  defaultPage: ReportPageId
}): WriterNode {
  const req = useRequest()
  const routePath = req.headers['x-reactor-route'] || req.headers['X-Reactor-Route'] || ''
  const routeDefaultPage = routePath ? getBenchmarkReportPageForPath(routePath).id : defaultPage
  const [activePageValue] = useQueryValue('page', routeDefaultPage)
  const page = getBenchmarkReportPage(String(activePageValue))

  return (
    <seq>
      <ReportNavPartial activePage={page.id} />
      <main>
        <PageHeading page={page} />
        <PageBody report={report} page={page} />
      </main>
    </seq>
  )
}

export function BenchmarkReportPage({ report, jsonUrl, page: pageId = 'api' }: {
  report: BenchmarkReportData
  jsonUrl: string
  page?: ReportPageId
}): WriterNode {
  const css = useCSS(`${CORE_CSS}\n${REPORT_STYLE}`, { global: true })
  const requestedPage = getBenchmarkReportPage(pageId)

  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <link rel="icon" href="data:," />
        <title>Core Benchmark Dashboard</title>
        {css.style}
      </head>
      <body>
        <ReportHeader report={report} jsonUrl={jsonUrl} />
        <Partial path="/report/__content" replace>
          <ReportSurface report={report} defaultPage={requestedPage.id} />
        </Partial>
      </body>
    </html>
  )
}

export function BenchmarkResultDetailPage({ report, jsonUrl, data }: {
  report: BenchmarkReportData
  jsonUrl: string
  data: DetailPageData
}): WriterNode {
  const css = useCSS(`${CORE_CSS}\n${REPORT_STYLE}`, { global: true })
  const row = data.row
  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <link rel="icon" href="data:," />
        <title>Core Benchmark — Detail</title>
        {css.style}
      </head>
      <body>
        <ReportHeader report={report} jsonUrl={jsonUrl} />
        <main>
          <p class="detail-source">Source report page: <strong>{data.sourcePage.label}</strong></p>
          <section class="detail-panel">
            <div class="detail-header">
              <h2>Benchmark Result Detail</h2>
              <FrameworkPill name={row.framework} />
              <Pill>{row.category}</Pill>
              <Pill>{row.route}</Pill>
            </div>
            <ResultDetailContent row={row} detail={data.detail} />
          </section>
        </main>
      </body>
    </html>
  )
}
