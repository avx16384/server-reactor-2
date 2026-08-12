import { readFileSync } from 'node:fs'

import * as echarts from 'echarts'

import {
  getChannelLeaseRegistry,
  getSidecarRegistry,
  useEventHandler,
  useRendererInfo,
  useRequest,
  useCookieValue,
  useQueryValue,
  useTriggerQueryPatch,
  useServerEventHandler,
  useChannelLease,
  useCrossSessionEventHandler,
  useStore,
  useValue,
  type ifromstring,
  type itostring,
  type WriterNode,
} from 'server-reactor'
import { getClientFnScriptHtml, getSidecarScript } from 'server-reactor-light-client'
import { useClientFunction, useClientFunctionConnection, useServerCallableClientFunction, TreeBuilder } from 'server-reactor-mix-html-streaming'
import { Partial, ScriptVar, useCSS, useLocalStorageValue, useMultipart } from 'server-reactor-stdlib'
import { CodeBlock as StduiCodeBlock, STDUI_CSS, Tabs } from 'server-reactor-html-stdui'
import { DataGrid, Modal, usePatchMoveMerge, type ColumnDef } from 'server-reactor-html-streaming-ui'

import { exactRouteRuntimeRows, sameRouteRuntimeCoverage, strictRuntimeExpected, unhealthyRuntimeRows } from './runtime-coverage.js'

declare const __deps: Record<string, any>
declare const __server: Record<string, (args: any) => Promise<any>>

function readDemoSnippet(file: string): string {
  return readFileSync(new URL(`./demo-snippets/${file}`, import.meta.url), 'utf8').trimEnd()
}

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
  | 'advanced-demo'
  | 'animation'
  | 'implementation'
  | 'contracts'

export type BenchmarkReportPageDef = {
  id: ReportPageId
  label: string
  path: string
  title: string
  description: string
  categories?: readonly string[]
  kind: 'results' | 'runtime' | 'native' | 'advanced' | 'animation' | 'implementation' | 'contracts'
}

export const REPORT_PAGE_DEFS: readonly BenchmarkReportPageDef[] = [
  {
    id: 'advanced-demo',
    label: 'Advanced Demo',
    path: '/advanced-demo',
    title: 'Advanced Reactor Demo',
    description: 'A single runnable showcase page. Every section keeps the live server-rendered effect beside the exact TSX code that drives it, without tab switching.',
    kind: 'advanced',
  },
  {
    id: 'animation',
    label: 'Demos',
    path: '/animation',
    title: 'Benchmark Demo Lab',
    description: 'Runnable benchmark UI demos. Each demo separates the live effect, the server TSX code, and a performance graph while preserving island partial refresh.',
    kind: 'animation',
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
.animation-board{display:grid;grid-template-columns:minmax(280px,1fr) minmax(320px,1fr);gap:14px;align-items:start}
.animation-demo{background:#fff;border:1px solid var(--line);border-radius:8px;padding:14px}
.animation-toolbar{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 12px}
.animation-toolbar button{border:1px solid #cbd5e1;background:#f8fafc;color:#172033;border-radius:8px;padding:8px 10px;cursor:pointer;font-size:13px}
.animation-toolbar button:hover{background:#eef2f7}
.animation-toolbar button.active{background:#172033;color:#fff;border-color:#172033;font-weight:700}
.move-list{display:grid;gap:8px;margin:0;padding:0;list-style:none}
.move-card{display:grid;grid-template-columns:36px 1fr auto;gap:10px;align-items:center;border:1px solid #d8dee9;border-left:5px solid var(--tone,#2563eb);border-radius:8px;background:#fff;padding:10px;will-change:transform}
.move-rank{display:grid;place-items:center;width:30px;height:30px;border-radius:999px;background:#eef2ff;color:#3730a3;font-weight:750;font-size:13px}
.move-card strong{display:block;font-size:14px;color:#0f172a}
.move-card span{font-size:12px;color:var(--muted)}
.move-metric{font-variant-numeric:tabular-nums;font-weight:750;color:#0f172a}
.move-card.moved{box-shadow:0 12px 26px rgba(37,99,235,.16);background:#f8fbff}
.demo-code-layout{display:grid;gap:10px;min-width:0;max-width:100%}
.demo-catalog{display:grid;gap:14px;background:#fff;border:1px solid var(--line);border-radius:6px;padding:12px;min-width:0;max-width:100%;overflow:auto}
.demo-catalog .stdui-tabs{margin-top:0}
.demo-catalog [role=tablist]{background:#f8fafc;border:1px solid #cbd5e1;border-radius:4px;padding:4px;margin-bottom:12px;gap:4px;overflow:auto}
.demo-catalog [role=tab]{border-radius:3px;white-space:nowrap}
.demo-catalog [role=tabpanel] [role=tablist]{background:#fff;border-color:#d8dee9;border-width:0 0 1px 0;border-radius:0;padding:0;margin-bottom:10px}
.demo-catalog [role=tabpanel] [role=tabpanel]{padding-top:0}
.demo-effect-panel{display:grid;gap:12px;min-width:0;max-width:100%;overflow:auto}
.demo-result-list{display:grid;gap:8px;margin:0;padding:0;list-style:none}
.demo-result-row{display:grid;grid-template-columns:minmax(120px,1fr) minmax(110px,150px) minmax(90px,120px) auto;gap:10px;align-items:center;border:1px solid var(--line);border-radius:8px;background:#fff;padding:10px}
.demo-result-row strong,.demo-result-row span{overflow-wrap:anywhere}
.demo-result-row button{border:1px solid #cbd5e1;background:#f8fafc;color:#172033;border-radius:8px;padding:7px 10px;cursor:pointer;font-size:13px}
.demo-result-row button:hover{background:#eef2f7}
.contract-inspector{display:grid;grid-template-columns:minmax(220px,.8fr) minmax(320px,1fr);gap:12px;align-items:start}
.contract-inspector-list{display:grid;gap:8px;margin:0;padding:0;list-style:none}
.contract-inspector-list button{width:100%;text-align:left;border:1px solid var(--line);background:#fff;border-radius:6px;padding:10px;cursor:pointer}
.contract-inspector-list button.active{border-color:#2563eb;box-shadow:0 0 0 2px rgba(37,99,235,.12)}
.contract-inspector-list strong{display:block;font-size:13px;color:#0f172a}
.contract-inspector-list span{display:block;margin-top:3px;color:var(--muted);font-size:12px}
.contract-inspector-detail{background:#fff;border:1px solid var(--line);border-radius:6px;padding:14px}
.contract-inspector-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin-top:12px}
.contract-inspector-card{border:1px solid #e2e8f0;border-radius:6px;background:#f8fafc;padding:10px;min-width:0}
.contract-inspector-card h3{margin:0 0 6px;font-size:13px}
.contract-inspector-card p{margin:0 0 8px;color:var(--muted);font-size:12px}
.scenario-explorer{display:grid;grid-template-columns:minmax(220px,.7fr) minmax(360px,1fr);gap:12px;align-items:start}
.scenario-list{display:grid;gap:8px}
.scenario-list button{border:1px solid var(--line);background:#fff;border-radius:6px;padding:10px;text-align:left;cursor:pointer;color:#172033}
.scenario-list button.active{border-color:#2563eb;box-shadow:0 0 0 2px rgba(37,99,235,.12);font-weight:700}
.scenario-detail{display:grid;gap:12px}
.scenario-metrics{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px}
.scenario-routes{background:#fff;border:1px solid var(--line);border-radius:6px;padding:12px}
.scenario-routes ul{margin:0;padding-left:18px;color:#334155;font-size:13px}
.callback-transfer{display:grid;grid-template-columns:minmax(300px,1fr) minmax(320px,1fr);gap:12px;align-items:start}
.demo-effect-panel[data-callback-transfer-demo=cross-network-callback] .muted{color:#172033!important}
.callback-transfer-panel{background:#fff;border:1px solid var(--line);border-radius:6px;padding:14px;min-width:0;color:#172033}
.callback-transfer-panel h3{margin-bottom:8px}
.callback-transfer-panel p,.callback-transfer-panel span,.callback-transfer-panel strong{color:#172033}
.callback-transfer-json{margin:0;background:#0f172a;color:#e2e8f0;border-radius:6px;padding:12px;overflow:auto;font-size:12px;line-height:1.45;max-height:360px}
.callback-transfer-json code{display:block;background:transparent;color:#e2e8f0;border-radius:0;padding:0;white-space:pre;overflow-wrap:normal}
.callback-transfer-flow{display:grid;gap:8px;margin:10px 0 0;padding:0;list-style:none}
.callback-transfer-flow li{display:grid;grid-template-columns:28px 1fr;gap:8px;align-items:start;border:1px solid #e2e8f0;border-radius:6px;background:#f8fafc;padding:9px}
.callback-transfer-flow b{display:grid;place-items:center;width:24px;height:24px;border-radius:999px;background:#dbeafe;color:#1d4ed8;font-size:12px}
.callback-transfer-state{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin:10px 0 0}
.callback-transfer-state div{border:1px solid #d8dee9;border-radius:6px;background:#f8fafc;padding:8px;min-width:0}
.callback-transfer-state span{display:block;color:#475569;font-size:11px;text-transform:uppercase}
.callback-transfer-state strong{display:block;margin-top:2px;font-size:13px;overflow-wrap:anywhere}
.callback-transfer-log{display:grid;gap:8px;margin:10px 0 0;padding:0;list-style:none}
.callback-transfer-log li{border:1px solid #e2e8f0;border-radius:6px;background:#f8fafc;padding:9px;font-size:13px}
.callback-transfer-log code{display:block;margin-top:4px;color:#0f172a;overflow-wrap:anywhere}
.callback-transfer-actions{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}
.callback-transfer-actions button{border:1px solid #cbd5e1;background:#f8fafc;color:#172033;border-radius:8px;padding:8px 10px;cursor:pointer;font-size:13px}
.callback-transfer-actions button:hover{background:#eef2f7}
.script-bridge,.path-contract,.state-mode-demo{display:grid;gap:12px;background:#fff;border:1px solid var(--line);border-radius:6px;padding:14px;color:#172033}
.script-bridge-grid,.path-contract-grid,.state-mode-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}
.script-bridge-card,.path-contract-card,.state-mode-card{border:1px solid #d8dee9;border-radius:6px;background:#f8fafc;padding:10px;min-width:0}
.script-bridge-card span,.path-contract-card span,.state-mode-card span{display:block;color:#475569;font-size:11px;text-transform:uppercase}
.script-bridge-card strong,.path-contract-card strong,.state-mode-card strong{display:block;margin-top:3px;color:#172033;font-size:13px;overflow-wrap:anywhere}
.script-bridge pre,.path-contract pre,.state-mode-demo pre{margin:0;background:#0f172a;color:#e2e8f0;border-radius:6px;padding:10px;overflow:auto;font-size:12px;line-height:1.45;max-height:220px}
.script-bridge pre code,.path-contract pre code,.api-call-demo pre code,.state-mode-demo pre code{display:block;background:transparent;color:#e2e8f0;border-radius:0;padding:0;white-space:pre;overflow-wrap:normal}
.script-bridge-actions,.path-contract-actions,.state-mode-actions{display:flex;flex-wrap:wrap;gap:8px}
.script-bridge-actions button,.path-contract-actions button,.state-mode-actions button{border:1px solid #cbd5e1;background:#f8fafc;color:#172033;border-radius:8px;padding:8px 10px;cursor:pointer;font-size:13px}
.script-bridge-actions button:hover,.path-contract-actions button:hover,.state-mode-actions button:hover{background:#eef2f7}
.modal-state-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}
.modal-state-card{border:1px solid #d8dee9;border-radius:6px;background:#f8fafc;padding:10px;min-width:0}
.modal-state-card span{display:block;color:#475569;font-size:11px;text-transform:uppercase}
.modal-state-card strong{display:block;margin-top:3px;color:#172033;font-size:13px;overflow-wrap:anywhere}
.api-call-demo{display:grid;gap:12px;background:#fff;border:1px solid var(--line);border-radius:6px;padding:14px;color:#172033}
.api-call-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}
.api-call-card{border:1px solid #d8dee9;border-radius:6px;background:#f8fafc;padding:10px;min-width:0}
.api-call-card span{display:block;color:#475569;font-size:11px;text-transform:uppercase}
.api-call-card strong{display:block;margin-top:3px;color:#172033;font-size:13px;overflow-wrap:anywhere}
.api-call-demo pre{margin:0;background:#0f172a;color:#e2e8f0;border-radius:6px;padding:10px;overflow:auto;font-size:12px;line-height:1.45;max-height:220px}
.api-call-actions{display:flex;flex-wrap:wrap;gap:8px}
.api-call-actions button{border:1px solid #cbd5e1;background:#f8fafc;color:#172033;border-radius:8px;padding:8px 10px;cursor:pointer;font-size:13px}
.api-call-actions button:hover{background:#eef2f7}
.operations-console{display:grid;gap:12px;background:#fff;border:1px solid var(--line);border-radius:6px;padding:14px;color:#172033}
.operations-toolbar{display:flex;flex-wrap:wrap;gap:8px}
.operations-toolbar button{border:1px solid #cbd5e1;background:#f8fafc;color:#172033;border-radius:8px;padding:8px 10px;cursor:pointer;font-size:13px}
.operations-toolbar button.active{background:#172033;color:#fff;border-color:#172033;font-weight:700}
.operations-toolbar button:hover{background:#eef2f7}
.operations-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px}
.operations-card{border:1px solid #d8dee9;border-radius:6px;background:#f8fafc;padding:10px;min-width:0}
.operations-card span{display:block;color:#475569;font-size:11px;text-transform:uppercase}
.operations-card strong{display:block;margin-top:3px;color:#172033;font-size:13px;overflow-wrap:anywhere}
.operations-runtime-list{display:flex;flex-wrap:wrap;gap:8px}
.operations-runtime-list button{border:1px solid #d8dee9;background:#fff;color:#172033;border-radius:999px;padding:6px 9px;cursor:pointer;font-size:12px}
.operations-runtime-list button.active{border-color:#2563eb;background:#dbeafe;color:#1d4ed8;font-weight:700}
.operations-layout{display:grid;grid-template-columns:minmax(0,1fr) minmax(260px,.55fr);gap:12px;align-items:start}
.operations-sidecar{display:grid;gap:10px}
.operations-log{display:grid;gap:8px;margin:0;padding:0;list-style:none}
.operations-log li{border:1px solid #e2e8f0;border-radius:6px;background:#f8fafc;padding:9px;font-size:13px}
.operations-log strong{display:block;color:#172033}
.operations-log code{display:block;margin-top:4px;overflow-wrap:anywhere}
.operations-console pre{margin:0;background:#0f172a;color:#e2e8f0;border-radius:6px;padding:10px;overflow:auto;font-size:12px;line-height:1.45;max-height:220px}
.operations-console pre code{display:block;background:transparent;color:#e2e8f0;border-radius:0;padding:0;white-space:pre;overflow-wrap:normal}
.settlement-console{display:grid;gap:12px;background:#fff;border:1px solid var(--line);border-radius:6px;padding:14px;color:#172033}
.settlement-toolbar{display:flex;flex-wrap:wrap;gap:8px}
.settlement-toolbar button{border:1px solid #cbd5e1;background:#f8fafc;color:#172033;border-radius:8px;padding:8px 10px;cursor:pointer;font-size:13px}
.settlement-toolbar button.primary{background:#2563eb;color:#fff;border-color:#2563eb;font-weight:700}
.settlement-toolbar button:hover{background:#eef2f7}
.settlement-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px}
.settlement-card{border:1px solid #d8dee9;border-radius:6px;background:#f8fafc;padding:10px;min-width:0}
.settlement-card span{display:block;color:#475569;font-size:11px;text-transform:uppercase}
.settlement-card strong{display:block;margin-top:3px;color:#172033;font-size:13px;overflow-wrap:anywhere}
.settlement-layout{display:grid;grid-template-columns:minmax(0,1fr) minmax(260px,.55fr);gap:12px;align-items:start}
.settlement-feed{display:grid;gap:8px;margin:0;padding:0;list-style:none}
.settlement-feed li{border:1px solid #e2e8f0;border-radius:6px;background:#f8fafc;padding:9px;font-size:13px}
.settlement-feed strong{display:block;color:#172033}
.settlement-feed code{display:block;margin-top:4px;overflow-wrap:anywhere}
.settlement-console pre{margin:0;background:#0f172a;color:#e2e8f0;border-radius:6px;padding:10px;overflow:auto;font-size:12px;line-height:1.45;max-height:220px}
.settlement-console pre code{display:block;background:transparent;color:#e2e8f0;border-radius:0;padding:0;white-space:pre;overflow-wrap:normal}
.reverse-channel{display:grid;gap:12px;background:#fff;border:1px solid var(--line);border-radius:6px;padding:14px;color:#172033}
.reverse-toolbar{display:flex;flex-wrap:wrap;gap:8px}
.reverse-toolbar button{border:1px solid #cbd5e1;background:#f8fafc;color:#172033;border-radius:8px;padding:8px 10px;cursor:pointer;font-size:13px}
.reverse-toolbar button.active{background:#172033;color:#fff;border-color:#172033;font-weight:700}
.reverse-toolbar button:hover{background:#eef2f7}
.reverse-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px}
.reverse-card{border:1px solid #d8dee9;border-radius:6px;background:#f8fafc;padding:10px;min-width:0}
.reverse-card span{display:block;color:#475569;font-size:11px;text-transform:uppercase}
.reverse-card strong{display:block;margin-top:3px;color:#172033;font-size:13px;overflow-wrap:anywhere}
.reverse-layout{display:grid;grid-template-columns:minmax(0,1fr) minmax(260px,.55fr);gap:12px;align-items:start}
.reverse-channel pre{margin:0;background:#0f172a;color:#e2e8f0;border-radius:6px;padding:10px;overflow:auto;font-size:12px;line-height:1.45;max-height:220px}
.reverse-channel pre code{display:block;background:transparent;color:#e2e8f0;border-radius:0;padding:0;white-space:pre;overflow-wrap:normal}
.persistence-console{display:grid;gap:12px;background:#fff;border:1px solid var(--line);border-radius:6px;padding:14px;color:#172033}
.persistence-toolbar{display:flex;flex-wrap:wrap;gap:8px}
.persistence-toolbar button{border:1px solid #cbd5e1;background:#f8fafc;color:#172033;border-radius:8px;padding:8px 10px;cursor:pointer;font-size:13px}
.persistence-toolbar button:hover{background:#eef2f7}
.persistence-toolbar button.active{background:#172033;color:#fff;border-color:#172033;font-weight:700}
.persistence-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px}
.persistence-card{border:1px solid #d8dee9;border-radius:6px;background:#f8fafc;padding:10px;min-width:0}
.persistence-card span{display:block;color:#475569;font-size:11px;text-transform:uppercase}
.persistence-card strong{display:block;margin-top:3px;color:#172033;font-size:13px;overflow-wrap:anywhere}
.persistence-layout{display:grid;grid-template-columns:minmax(0,1fr) minmax(260px,.55fr);gap:12px;align-items:start}
.persistence-console pre{margin:0;background:#0f172a;color:#e2e8f0;border-radius:6px;padding:10px;overflow:auto;font-size:12px;line-height:1.45;max-height:220px}
.persistence-console pre code{display:block;background:transparent;color:#e2e8f0;border-radius:0;padding:0;white-space:pre;overflow-wrap:normal}
.channel-lease-console{display:grid;gap:12px;background:#fff;border:1px solid var(--line);border-radius:6px;padding:14px;color:#172033}
.channel-lease-toolbar{display:flex;flex-wrap:wrap;gap:8px}
.channel-lease-toolbar button{border:1px solid #cbd5e1;background:#f8fafc;color:#172033;border-radius:8px;padding:8px 10px;cursor:pointer;font-size:13px}
.channel-lease-toolbar button:hover{background:#eef2f7}
.channel-lease-toolbar button.active{background:#172033;color:#fff;border-color:#172033;font-weight:700}
.channel-lease-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px}
.channel-lease-card{border:1px solid #d8dee9;border-radius:6px;background:#f8fafc;padding:10px;min-width:0}
.channel-lease-card span{display:block;color:#475569;font-size:11px;text-transform:uppercase}
.channel-lease-card strong{display:block;margin-top:3px;color:#172033;font-size:13px;overflow-wrap:anywhere}
.channel-lease-layout{display:grid;grid-template-columns:minmax(0,1fr) minmax(260px,.55fr);gap:12px;align-items:start}
.channel-lease-console pre{margin:0;background:#0f172a;color:#e2e8f0;border-radius:6px;padding:10px;overflow:auto;font-size:12px;line-height:1.45;max-height:220px}
.channel-lease-console pre code{display:block;background:transparent;color:#e2e8f0;border-radius:0;padding:0;white-space:pre;overflow-wrap:normal}
.session-router-console{display:grid;gap:12px;background:#fff;border:1px solid var(--line);border-radius:6px;padding:14px;color:#172033}
.session-router-toolbar{display:flex;flex-wrap:wrap;gap:8px}
.session-router-toolbar button{border:1px solid #cbd5e1;background:#f8fafc;color:#172033;border-radius:8px;padding:8px 10px;cursor:pointer;font-size:13px}
.session-router-toolbar button:hover{background:#eef2f7}
.session-router-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px}
.session-router-card{border:1px solid #d8dee9;border-radius:6px;background:#f8fafc;padding:10px;min-width:0}
.session-router-card span{display:block;color:#475569;font-size:11px;text-transform:uppercase}
.session-router-card strong{display:block;margin-top:3px;color:#172033;font-size:13px;overflow-wrap:anywhere}
.session-router-layout{display:grid;grid-template-columns:minmax(0,1fr) minmax(260px,.55fr);gap:12px;align-items:start}
.session-router-panes{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
.session-router-pane{border:1px solid #d8dee9;border-radius:6px;background:#f8fafc;padding:10px;display:grid;gap:6px;min-width:0}
.session-router-pane h4{margin:0;font-size:13px;color:#172033}
.session-router-pane code{overflow-wrap:anywhere}
.session-router-console pre{margin:0;background:#0f172a;color:#e2e8f0;border-radius:6px;padding:10px;overflow:auto;font-size:12px;line-height:1.45;max-height:220px}
.session-router-console pre code{display:block;background:transparent;color:#e2e8f0;border-radius:0;padding:0;white-space:pre;overflow-wrap:normal}
.tree-scheduler-console{display:grid;gap:12px;background:#fff;border:1px solid var(--line);border-radius:6px;padding:14px;color:#172033}
.tree-scheduler-toolbar{display:flex;flex-wrap:wrap;gap:8px}
.tree-scheduler-toolbar button{border:1px solid #cbd5e1;background:#f8fafc;color:#172033;border-radius:8px;padding:8px 10px;cursor:pointer;font-size:13px}
.tree-scheduler-toolbar button:hover{background:#eef2f7}
.tree-scheduler-toolbar button.active{background:#172033;color:#fff;border-color:#172033;font-weight:700}
.tree-scheduler-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px}
.tree-scheduler-card{border:1px solid #d8dee9;border-radius:6px;background:#f8fafc;padding:10px;min-width:0}
.tree-scheduler-card span{display:block;color:#475569;font-size:11px;text-transform:uppercase}
.tree-scheduler-card strong{display:block;margin-top:3px;color:#172033;font-size:13px;overflow-wrap:anywhere}
.tree-scheduler-layout{display:grid;grid-template-columns:minmax(0,1fr) minmax(260px,.55fr);gap:12px;align-items:start}
.tree-scheduler-list{border:1px solid #d8dee9;border-radius:6px;overflow:auto;max-height:360px;background:#fff}
.tree-scheduler-row{display:grid;grid-template-columns:72px minmax(140px,1fr) 96px 96px 84px;gap:8px;align-items:center;border-bottom:1px solid #e2e8f0;padding:8px 10px;font-size:13px}
.tree-scheduler-row:last-child{border-bottom:0}
.tree-scheduler-row strong,.tree-scheduler-row code{overflow-wrap:anywhere}
.tree-scheduler-console pre{margin:0;background:#0f172a;color:#e2e8f0;border-radius:6px;padding:10px;overflow:auto;font-size:12px;line-height:1.45;max-height:220px}
.tree-scheduler-console pre code{display:block;background:transparent;color:#e2e8f0;border-radius:0;padding:0;white-space:pre;overflow-wrap:normal}
.animation-note{margin:0 0 12px}
.demo-performance-graph{display:grid;gap:12px;background:#fff;border:1px solid var(--line);border-radius:6px;padding:14px}
.demo-performance-row{display:grid;grid-template-columns:160px 1fr 84px;gap:10px;align-items:center}
.demo-performance-row span{font-size:13px;color:#334155}
.demo-performance-track{height:14px;background:#e5e7eb;border-radius:999px;overflow:hidden}
.demo-performance-track i{display:block;height:100%;background:#2563eb;border-radius:999px}
.demo-performance-row strong{text-align:right;font-variant-numeric:tabular-nums}
@media(max-width:860px){.demo-result-row{grid-template-columns:1fr}.demo-result-row button{width:100%}.contract-inspector,.contract-inspector-grid,.scenario-explorer,.scenario-metrics,.callback-transfer,.script-bridge-grid,.path-contract-grid,.state-mode-grid,.modal-state-grid,.api-call-grid,.operations-grid,.operations-layout,.settlement-grid,.settlement-layout,.reverse-grid,.reverse-layout,.persistence-grid,.persistence-layout,.channel-lease-grid,.channel-lease-layout,.session-router-grid,.session-router-layout,.session-router-panes,.tree-scheduler-grid,.tree-scheduler-layout{grid-template-columns:1fr}.tree-scheduler-row{grid-template-columns:64px minmax(120px,1fr) 72px}}
.advanced-demo-page{display:grid;gap:16px;min-width:0}
.advanced-demo-intro{background:#fff;border:1px solid var(--line);border-radius:8px;padding:14px;display:grid;gap:8px}
.advanced-demo-grid{display:grid;gap:18px}
.advanced-demo-pair{display:grid;grid-template-columns:minmax(0,1.1fr) minmax(360px,.9fr);gap:14px;align-items:start;background:#fff;border:1px solid var(--line);border-radius:8px;padding:14px;min-width:0}
.advanced-demo-effect,.advanced-demo-code{min-width:0;max-width:100%;overflow:auto}
.advanced-demo-effect{display:grid;gap:10px}
.advanced-demo-effect h3,.advanced-demo-code h3{margin:0;font-size:15px}
.advanced-demo-code{position:sticky;top:14px;max-height:calc(100vh - 28px)}
.advanced-demo-code .benchmark-codeblock{margin:0;max-height:calc(100vh - 84px)}
@media(max-width:1080px){.advanced-demo-pair{grid-template-columns:1fr}.advanced-demo-code{position:static;max-height:none}.advanced-demo-code .benchmark-codeblock{max-height:70vh}}
@media(max-width:760px){header,main{padding-left:16px;padding-right:16px}.charts{grid-template-columns:1fr}.metric-grid{grid-template-columns:1fr}.page-title{display:block}.page-label{margin-top:10px}.report-nav button{flex:1 1 140px}}
@media(max-width:980px){.animation-board{grid-template-columns:1fr}}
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
  return (
    <StduiCodeBlock language={codeLanguage(snippet.file)} className="benchmark-codeblock">
      <span class="code-meta">
        <span class="code-path">{snippet.file}:{snippet.lineStart}-{snippet.lineEnd}</span> {snippet.label}
      </span>
      {'\n'}
      <HighlightedCodeInline code={snippet.code} file={snippet.file} />
    </StduiCodeBlock>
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
      <DataGrid
        columns={SNIPPET_COLUMNS}
        data={rows}
        rowKey="id"
        queryKey="snippet"
        pageSize={8}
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
      <DataGrid
        columns={columns}
        data={gridRows}
        rowKey="id"
        queryKey="impl"
        pageSize={12}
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
      <DataGrid
        columns={columns}
        data={rows}
        rowKey="id"
        queryKey="contracts"
        pageSize={12}
        pageSizeOptions={[12, 24, 42]}
        title="Response Contract Matrix"
        islandPath="/report/contracts/matrix"
        className="contract-grid"
        density="compact"
        densityOptions={['compact', 'normal', 'comfortable']}
        bordered
        striped
        rowNumbers
        columnLetters
        toolbar
        quickFilter
        quickFilterPlaceholder="Search category, route, contract, framework..."
        columnChooser
        hideableColumns={['expectedKinds', 'bodyHashesEqual', 'contractsEqual', 'semanticContractsEqual', 'requestContractsEqual', 'bodyBytesRange', 'ioBytesRange', 'frameworks']}
        summaryRow
        summaryScope="filtered"
        activeCell
        expandableRows
        renderExpandedRow={row => <ContractExpandedRow row={row} />}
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
                        ? <button type="button" class="detail-link" onClick={() => onOpenDetail(getBenchmarkResultId(row))}>open</button>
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
  if (!data) return <Modal title="Benchmark Result Detail" open={false} closeQueryParam="modal" />
  return (
    <Modal
      title="Benchmark Result Detail"
      open
      closeQueryParam="modal"
      onClose={onClose}
      draggable
      dragPersist="query"
      dragQueryKey="modalPos"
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
    </Modal>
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

function ReportNavButton({ item, activePage, onSelectPage }: {
  item: BenchmarkReportPageDef
  activePage: ReportPageId
  onSelectPage: (page: ReportPageId) => Promise<void>
}): WriterNode {
  return (
    <button
      type="button"
      class={item.id === activePage ? 'active' : ''}
      data-report-page={item.id}
      onClick={() => onSelectPage(item.id)}
    >
      {item.label}
    </button>
  )
}

function ReportNavPartial({ activePage, onSelectPage }: {
  activePage: ReportPageId
  onSelectPage: (page: ReportPageId) => Promise<void>
}): WriterNode {
  return (
    <nav class="report-nav" data-report-nav="server-event-partial">
      {REPORT_PAGE_DEFS.map(item => (
        <ReportNavButton item={item} activePage={activePage} onSelectPage={onSelectPage} />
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
  const [detailModal, setDetailModal] = useQueryValue('modal', new DetailModalQuery(), { trigger: true })
  const openDetail = async (id: string) => {
    setDetailModal(new DetailModalQuery(id))
  }
  const closeDetail = async () => {
    setDetailModal(null)
  }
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
      <ResultsByCategory report={report} categories={categories} onOpenDetail={openDetail} />
      <ResultDetailModal report={report} modal={detailModal} onClose={closeDetail} />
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

type MoveItem = {
  id: string
  label: string
  tone: string
  metric: string
}

const INITIAL_MOVE_ITEMS: MoveItem[] = [
  { id: 'api', label: 'Pure API contract', tone: '#2563eb', metric: '24.9K req/s' },
  { id: 'html', label: 'HTML template writer', tone: '#16a34a', metric: '17.1K req/s' },
  { id: 'state', label: 'State transfer endpoint', tone: '#d97706', metric: '15.0K req/s' },
  { id: 'patch', label: 'Patch island refresh', tone: '#9333ea', metric: '8.4K req/s' },
]
const INITIAL_MOVE_ORDER = INITIAL_MOVE_ITEMS.map(item => item.id).join(',')
const MOVE_ITEM_BY_ID = new Map(INITIAL_MOVE_ITEMS.map(item => [item.id, item]))

function normalizeMoveOrder(value: string): string[] {
  const seen = new Set<string>()
  const order = value.split(',')
    .map(id => id.trim())
    .filter(id => {
      if (!MOVE_ITEM_BY_ID.has(id) || seen.has(id)) return false
      seen.add(id)
      return true
    })
  for (const item of INITIAL_MOVE_ITEMS) {
    if (!seen.has(item.id)) order.push(item.id)
  }
  return order
}

function moveItemsFromOrder(value: string): MoveItem[] {
  return normalizeMoveOrder(value).map(id => MOVE_ITEM_BY_ID.get(id)!)
}

const ANIMATION_DEMO_CODE = readDemoSnippet('patch-animation.tsx')
const CONTRACT_GRID_DEMO_CODE = readDemoSnippet('contract-grid.tsx')
const DETAIL_MODAL_DEMO_CODE = readDemoSnippet('detail-modal.tsx')
const CONTRACT_INSPECTOR_DEMO_CODE = readDemoSnippet('contract-inspector.tsx')
const SCENARIO_EXPLORER_DEMO_CODE = readDemoSnippet('scenario-explorer.tsx')
const CALLBACK_TRANSFER_DEMO_CODE = readDemoSnippet('callback-transfer.tsx')
const SCRIPT_BRIDGE_DEMO_CODE = readDemoSnippet('script-bridge.tsx')
const ISLAND_PATH_DEMO_CODE = readDemoSnippet('island-path.tsx')
const EVENT_API_COUNTER_DEMO_CODE = readDemoSnippet('event-api-counter.tsx')
const STATE_MODE_DEMO_CODE = readDemoSnippet('state-modes.tsx')
const OPERATIONS_CONSOLE_DEMO_CODE = readDemoSnippet('operations-console.tsx')
const SETTLEMENT_WORKBENCH_DEMO_CODE = readDemoSnippet('settlement-workbench.tsx')
const MULTIPART_UPLOAD_DEMO_CODE = readDemoSnippet('multipart-upload.tsx')
const REVERSE_CHANNEL_DEMO_CODE = readDemoSnippet('reverse-channel.tsx')
const PERSISTENCE_CONTROL_DEMO_CODE = readDemoSnippet('persistence-control.tsx')
const CHANNEL_LEASE_DEMO_CODE = readDemoSnippet('channel-lease-control.tsx')
const SESSION_ROUTER_DEMO_CODE = readDemoSnippet('session-router.tsx')
const TREE_SCHEDULER_DEMO_CODE = readDemoSnippet('tree-scheduler.tsx')

function AnimationMoveIslandContent(): WriterNode {
  const [orderValue, setOrderValue] = useQueryValue('animOrder', INITIAL_MOVE_ORDER, { trigger: true })
  const [actionValue, setActionValue] = useQueryValue('animAction', 'initial', { trigger: true })
  const items = moveItemsFromOrder(orderValue)
  const rotateItems = async () => {
    const order = normalizeMoveOrder(orderValue)
    setOrderValue([order[order.length - 1], ...order.slice(0, -1)].join(','))
    setActionValue('rotate')
  }
  const reverseItems = async () => {
    setOrderValue(normalizeMoveOrder(orderValue).reverse().join(','))
    setActionValue('reverse')
  }
  const prioritizePatch = async () => {
    const current = normalizeMoveOrder(orderValue)
    const index = current.indexOf('patch')
    if (index > 0) {
      const [patchItem] = current.splice(index, 1)
      setOrderValue([patchItem, ...current].join(','))
    }
    setActionValue('patch')
  }

  return (
    <seq>
      <div class="animation-toolbar">
        <button type="button" class={actionValue === 'rotate' ? 'active' : ''} aria-pressed={actionValue === 'rotate' ? 'true' : 'false'} onClick={rotateItems}>Rotate</button>
        <button type="button" class={actionValue === 'reverse' ? 'active' : ''} aria-pressed={actionValue === 'reverse' ? 'true' : 'false'} onClick={reverseItems}>Reverse</button>
        <button type="button" class={actionValue === 'patch' ? 'active' : ''} aria-pressed={actionValue === 'patch' ? 'true' : 'false'} onClick={prioritizePatch}>Patch first</button>
      </div>
      <ul class="move-list" data-move-list="flip" data-query-order={orderValue} data-query-action={actionValue}>
        {items.map((item, index) => (
          <li class="move-card" data-move-id={item.id} data-key={item.id} style={`--tone:${item.tone}`}>
            <span class="move-rank">{index + 1}</span>
            <div>
              <strong>{item.label}</strong>
              <span>server-rendered row, keyed for patch merge</span>
            </div>
            <span class="move-metric">{item.metric}</span>
          </li>
        ))}
      </ul>
    </seq>
  )
}

function AnimationBoard({ moveListMerge }: { moveListMerge: any }): WriterNode {
  return (
    <section class="animation-demo" data-animation-demo="server-event-patch">
      <p class="muted animation-note">
        Buttons call server handlers. The list refreshes through a nested <code>Partial patch</code>; custom <code>onmerge</code> reorders existing keyed DOM nodes and animates the move.
      </p>
      <Partial path="/report/animation/move-list" patch onmerge={moveListMerge}>
        <AnimationMoveIslandContent />
      </Partial>
    </section>
  )
}

function AnimationPerformanceGraph(): WriterNode {
  const rows = [
    { label: 'Full replace', value: 42, text: '42 units' },
    { label: 'Partial refresh', value: 78, text: '78 units' },
    { label: 'Keyed patch merge', value: 94, text: '94 units' },
  ]
  const max = Math.max(...rows.map(row => row.value), 1)
  return (
    <section class="demo-performance-graph">
      {rows.map(row => (
        <div class="demo-performance-row">
          <span>{row.label}</span>
          <div class="demo-performance-track"><i style={`width:${Math.max(8, Math.round((row.value / max) * 100))}%`} /></div>
          <strong>{row.text}</strong>
        </div>
      ))}
    </section>
  )
}

function ContractGridDemo({ report }: { report: BenchmarkReportData }): WriterNode {
  const rows = filterResponseContracts(report).map(row => ({
    ...row,
    id: `${row.category}:${row.route}`,
    bodyBytesRange: `${fmtBytes(row.bodyBytesMin)} - ${fmtBytes(row.bodyBytesMax)}`,
    ioBytesRange: `${fmtBytes(row.ioBytesPerRequestMin)} - ${fmtBytes(row.ioBytesPerRequestMax)}`,
  }))
  const columns: ColumnDef<typeof rows[number]>[] = [
    { key: 'category', label: 'Category', width: '150px', sortable: true, filterable: true, nowrap: true, render: value => <code>{value}</code> },
    { key: 'route', label: 'Route', width: '190px', sortable: true, filterable: true, nowrap: true, render: value => <code>{value}</code>, summary: rows => `${rows.length} routes` },
    { key: 'resultCount', label: 'Rows', width: '76px', sortable: true, align: 'right', nowrap: true, summary: 'sum' },
    { key: 'expectedKinds', label: 'Kind', width: '110px', render: (_value, row) => <seq>{(row.expectedKinds || []).map(kind => <Pill>{kind}</Pill>)}</seq> },
    { key: 'bodyHashesEqual', label: 'Exact body', width: '140px', render: (_value, row) => <Equality equal={row.bodyHashesEqual ?? null} /> },
    { key: 'contractsEqual', label: 'Strict contract', width: '150px', render: (_value, row) => <Equality equal={row.contractsEqual} /> },
    { key: 'semanticContractsEqual', label: 'Semantic contract', width: '165px', render: (_value, row) => <Equality equal={row.semanticContractsEqual} /> },
    { key: 'bodyBytesRange', label: 'Body bytes', width: '145px', sortable: true, nowrap: true, render: value => <span class="contract-size">{value}</span> },
    { key: 'frameworks', label: 'Runtime/frameworks', minWidth: '260px', wrap: true, render: (_value, row) => <ContractFrameworks values={row.frameworks || []} /> },
  ]
  return (
    <section class="demo-effect-panel" data-contract-grid-demo="stdui-datagrid-island">
      <p class="muted animation-note">
        This is the same benchmark contract data rendered through the STDUI DataGrid island. Sort, filter, page, and selection update through server sidecar query patches.
      </p>
      <DataGrid
        columns={columns}
        data={rows}
        rowKey="id"
        queryKey="demoContracts"
        pageSize={6}
        pageSizeOptions={[6, 12, 24]}
        title="Response Contract Matrix"
        islandPath="/report/demos/contract-grid/effect"
        className="contract-grid"
        density="compact"
        densityOptions={['compact', 'normal', 'comfortable']}
        bordered
        striped
        selectable
        selectionMode={['row', 'column', 'cell']}
        selectionModes={['row', 'column', 'cell']}
        rowNumbers
        columnLetters
        toolbar
        quickFilter
        quickFilterPlaceholder="Search contract rows..."
        columnChooser
        columnOrdering
        hideableColumns={['expectedKinds', 'bodyHashesEqual', 'contractsEqual', 'semanticContractsEqual', 'bodyBytesRange', 'frameworks']}
        summaryRow
        summaryScope="filtered"
        activeCell
        expandableRows
        renderExpandedRow={row => <ContractExpandedRow row={row} />}
        selectionParam="selected"
        stickyHeader
        fixedLeftColumns={1}
        fixedTopRows={1}
        tableLayout="fixed"
        defaultColumnWidth="6.5rem"
        defaultRowHeight="1.65rem"
        columnWidths={{
          category: '10rem',
          route: '12rem',
          expectedKinds: '10rem',
          bodyHashesEqual: '9rem',
          contractsEqual: '9rem',
          semanticContractsEqual: '10rem',
          bodyBytesRange: '8rem',
          frameworks: '20rem',
        }}
        rowHeights={rows[0] ? { [rows[0].id]: '2.25rem' } : undefined}
        cellMerges={rows[0] ? [
          {
            rowKey: rows[0].id,
            columnKey: 'category',
            colSpan: 2,
            className: 'contract-grid-merged',
            render: (_value, row) => <strong>{row.category} / {row.route}</strong>,
          },
          ...(rows[1] ? [{
            rowKey: rows[1].id,
            columnKey: 'bodyHashesEqual',
            rowSpan: 2,
            className: 'contract-grid-merged',
            render: (_value, row) => <Equality equal={row.bodyHashesEqual} />,
          }] : []),
        ] : undefined}
        maxHeight="420px"
      />
    </section>
  )
}

function ContractGridPerformanceGraph(): WriterNode {
  const rows = [
    { label: 'Full page refresh', value: 35, text: 'baseline' },
    { label: 'Island table refresh', value: 76, text: 'partial' },
    { label: 'Query-shared state', value: 88, text: 'shareable' },
    { label: 'Fixed grid surface', value: 92, text: 'stable' },
  ]
  const max = Math.max(...rows.map(row => row.value), 1)
  return (
    <section class="demo-performance-graph">
      {rows.map(row => (
        <div class="demo-performance-row">
          <span>{row.label}</span>
          <div class="demo-performance-track"><i style={`width:${Math.max(8, Math.round((row.value / max) * 100))}%`} /></div>
          <strong>{row.text}</strong>
        </div>
      ))}
    </section>
  )
}

function ContractInspectorDemo({ report }: { report: BenchmarkReportData }): WriterNode {
  const rows = filterResponseContracts(report)
    .map(row => ({ ...row, id: `${row.category}:${row.route}` }))
    .sort((a, b) => {
      const aDiff = Number(a.bodyHashesEqual === false) + Number(a.contractsEqual === false) + Number(a.semanticContractsEqual === false)
      const bDiff = Number(b.bodyHashesEqual === false) + Number(b.contractsEqual === false) + Number(b.semanticContractsEqual === false)
      return bDiff - aDiff || a.category.localeCompare(b.category) || a.route.localeCompare(b.route)
    })
    .slice(0, 8)
  const defaultId = rows[0]?.id || ''
  const [selectedId, setSelectedId] = useQueryValue('inspectContract', defaultId, { trigger: true })
  const selected = rows.find(row => row.id === String(selectedId)) || rows[0]
  const selectRow = async (id: string) => {
    setSelectedId(id)
  }
  if (!selected) return <p class="muted">No response contract rows are available.</p>
  return (
    <section class="demo-effect-panel" data-contract-inspector-demo="query-contract-inspector">
      <p class="muted animation-note">
        Pick a benchmark route. The inspector separates exact body bytes from strict render shape and semantic data/feature equivalence, using the same contract summary as the report matrix.
      </p>
      <div class="contract-inspector">
        <ul class="contract-inspector-list">
          {rows.map(row => (
            <li>
              <button type="button" class={row.id === selected.id ? 'active' : ''} onClick={() => selectRow(row.id)}>
                <strong>{row.category} / {row.route}</strong>
                <span>{row.resultCount} rows · {row.frameworks.length} runtime/frameworks</span>
              </button>
            </li>
          ))}
        </ul>
        <div class="contract-inspector-detail">
          <div class="detail-header">
            <Pill>{selected.category}</Pill>
            <code>{selected.route}</code>
            {(selected.expectedKinds || []).map(kind => <Pill>{kind}</Pill>)}
          </div>
          <p class="muted">Body bytes: <code>{fmtBytes(selected.bodyBytesMin)} - {fmtBytes(selected.bodyBytesMax)}</code>. IO bytes/request: <code>{fmtBytes(selected.ioBytesPerRequestMin)} - {fmtBytes(selected.ioBytesPerRequestMax)}</code>.</p>
          <div class="contract-inspector-grid">
            <div class="contract-inspector-card">
              <h3>Exact body</h3>
              <p>Raw response body hash. This can differ while the useful data contract is still equal.</p>
              <ContractCheckCell equal={selected.bodyHashesEqual ?? null} hashes={selected.bodyHashes || []} />
            </div>
            <div class="contract-inspector-card">
              <h3>Strict contract</h3>
              <p>Renderer shape and structural output contract. This catches markup/shape changes.</p>
              <ContractCheckCell equal={selected.contractsEqual} hashes={selected.contractHashes || []} />
            </div>
            <div class="contract-inspector-card">
              <h3>Semantic contract</h3>
              <p>Feature/data equivalence contract. This is the main behavior-equality signal.</p>
              <ContractCheckCell equal={selected.semanticContractsEqual} hashes={selected.semanticContractHashes || []} />
            </div>
          </div>
          <h3 style="margin-top:14px">Runtime/frameworks</h3>
          <ContractFrameworks values={selected.frameworks || []} />
        </div>
      </div>
    </section>
  )
}

function ContractInspectorPerformanceGraph(): WriterNode {
  const rows = [
    { label: 'Exact body bytes', value: 54, text: 'strictest' },
    { label: 'Render shape', value: 73, text: 'structural' },
    { label: 'Semantic behavior', value: 94, text: 'meaning' },
  ]
  const max = Math.max(...rows.map(row => row.value), 1)
  return (
    <section class="demo-performance-graph">
      {rows.map(row => (
        <div class="demo-performance-row">
          <span>{row.label}</span>
          <div class="demo-performance-track"><i style={`width:${Math.max(8, Math.round((row.value / max) * 100))}%`} /></div>
          <strong>{row.text}</strong>
        </div>
      ))}
    </section>
  )
}

function ScenarioExplorerDemo({ report }: { report: BenchmarkReportData }): WriterNode {
  const [groupId, setGroupId] = useQueryValue('scenarioGroup', REPORT_SCENARIO_GROUPS[0].group, { trigger: true })
  const activeGroup = REPORT_SCENARIO_GROUPS.find(group => group.group === String(groupId)) || REPORT_SCENARIO_GROUPS[0]
  const results = filterResults(report, activeGroup.categories)
  const contracts = filterResponseContracts(report, activeGroup.categories)
  const frameworks = summarizeFrameworks(results)
  const topRoutes = results
    .slice()
    .sort((a, b) => b.requestsPerSec - a.requestsPerSec)
    .slice(0, 6)
  const equalSemantic = contracts.filter(row => row.semanticContractsEqual).length
  const selectGroup = async (id: string) => {
    setGroupId(id)
  }
  return (
    <section class="demo-effect-panel" data-scenario-explorer-demo="query-scenario-island">
      <p class="muted animation-note">
        Select a benchmark scenario. The result slice, runtime/framework summary, route list, and contract counts are all recomputed on the server and refreshed inside this island.
      </p>
      <div class="scenario-explorer">
        <div class="scenario-list">
          {REPORT_SCENARIO_GROUPS.map(group => (
            <button type="button" class={group.group === activeGroup.group ? 'active' : ''} onClick={() => selectGroup(group.group)}>
              {group.label}
            </button>
          ))}
        </div>
        <div class="scenario-detail">
          <div class="detail-header">
            <Pill>{activeGroup.group}</Pill>
            {activeGroup.categories.map(category => <Pill>{category}</Pill>)}
          </div>
          <div class="scenario-metrics">
            <Metric label="Rows" value={String(results.length)} />
            <Metric label="Avg req/s" value={fmt(average(results.map(row => row.requestsPerSec)))} />
            <Metric label="Contracts" value={String(contracts.length)} />
            <Metric label="Semantic equal" value={`${equalSemantic}/${contracts.length || 1}`} />
          </div>
          <DataGrid
            columns={[
              { key: 'framework', label: 'Runtime / framework', sortable: true, render: value => <FrameworkPill name={String(value)} />, summary: rows => `${rows.length} rows` },
              { key: 'routeCount', label: 'Routes', sortable: true, align: 'right', summary: 'sum' },
              { key: 'averageRequestsPerSec', label: 'Avg req/s', sortable: true, align: 'right', render: value => fmt(Number(value)), summary: rows => fmt(average(rows.map(row => row.averageRequestsPerSec))) },
              { key: 'p99LatencyMs', label: 'P99', sortable: true, align: 'right', render: value => `${fmt(Number(value))}ms`, summary: rows => `${fmt(average(rows.map(row => row.p99LatencyMs)))}ms` },
            ]}
            data={frameworks}
            rowKey="framework"
            queryKey="scenarioFw"
            pageSize={5}
            pageSizeOptions={[5, 10]}
            title="Runtime / Framework Slice"
            islandPath="/report/demos/scenario-explorer/grid"
            density="compact"
            densityOptions={['compact', 'normal']}
            bordered
            striped
            rowNumbers
            columnLetters
            toolbar
            quickFilter
            quickFilterPlaceholder="Search runtimes/frameworks..."
            columnChooser
            hideableColumns={['routeCount', 'averageRequestsPerSec', 'p99LatencyMs']}
            summaryRow
            summaryScope="filtered"
            activeCell
            tableLayout="fixed"
          />
          <div class="scenario-routes">
            <h3>Top Routes</h3>
            <ul>
              {topRoutes.map(row => (
                <li><FrameworkPill name={row.framework} /> <code>{row.category}</code> / <code>{row.route}</code> {fmt(row.requestsPerSec)} req/s</li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </section>
  )
}

function ScenarioExplorerPerformanceGraph(): WriterNode {
  const rows = [
    { label: 'All report data', value: 42, text: 'broad' },
    { label: 'Scenario slice', value: 76, text: 'focused' },
    { label: 'Query share state', value: 90, text: 'replayable' },
    { label: 'Island refresh', value: 94, text: 'partial' },
  ]
  const max = Math.max(...rows.map(row => row.value), 1)
  return (
    <section class="demo-performance-graph">
      {rows.map(row => (
        <div class="demo-performance-row">
          <span>{row.label}</span>
          <div class="demo-performance-track"><i style={`width:${Math.max(8, Math.round((row.value / max) * 100))}%`} /></div>
          <strong>{row.text}</strong>
        </div>
      ))}
    </section>
  )
}

type CallbackTransferLog = {
  id: number
  source: string
  payload: Record<string, unknown>
}

function CallbackTransferDemo(): WriterNode {
  const renderer = useRendererInfo()
  const deliveries = useValue<CallbackTransferLog[]>([])
  const deliveryRows = Array.isArray(deliveries.value) ? deliveries.value : []
  const callback = useEventHandler((payload?: any) => {
    const previous: CallbackTransferLog[] = []
    const current = Array.isArray(deliveries.value) ? deliveries.value : []
    for (let i = 0; i < current.length; i++) previous.push(current[i])
    deliveries.value = [{
      id: current.length + 1,
      source: 'partner-webhook',
      payload: payload && typeof payload === 'object' ? payload : { value: payload ?? null },
    }, ...previous].slice(0, 5)
  }, [], { channel: 'ws-fallback' })
  const callbackId = (callback as any).__sidecarId as string
  const link = getSidecarRegistry(renderer.centerId).getBypassLink(callbackId, { baseUrl: 'https://merchant.example' })
  const apiResponse = {
    orderId: 'ord_42',
    status: 'waiting-for-partner',
    state: {
      hook: 'useValue',
      receivedCallbacks: deliveryRows.length,
    },
    callback: {
      id: link?.id,
      method: link?.method,
      url: link?.url,
      channel: link?.channel,
      args: {
        event: 'payment.authorized',
        txId: 'tx_10086',
        amount: 199,
      },
    },
  }
  const htmlState = {
    surface: 'HTML island',
    hook: 'useValue',
    renderedCallbacks: deliveryRows.length,
  }
  const simulatePartnerCallback = async () => {
    await getSidecarRegistry(renderer.centerId).execute(callbackId, {
      event: 'payment.authorized',
      txId: `tx_${10086 + deliveryRows.length}`,
      amount: 199,
    })
  }

  return (
    <section class="demo-effect-panel" data-callback-transfer-demo="cross-network-callback">
      <p class="muted animation-note">
        One hook-backed component renders this HTML island and also builds the JSON callback descriptor. The remote callback mutates the same hook state, so API state and HTML state stay unified.
      </p>
      <div class="callback-transfer">
        <div class="callback-transfer-panel">
          <h3>JSON API response from hooks</h3>
          <pre class="callback-transfer-json"><code>{JSON.stringify(apiResponse, null, 2)}</code></pre>
          <div class="callback-transfer-actions">
            <button type="button" onClick={simulatePartnerCallback}>Simulate partner callback</button>
          </div>
        </div>
        <div class="callback-transfer-panel">
          <h3>HTML island from the same hook state</h3>
          <ScriptVar name="callbackTransferState">
            <jsonobj>
              <jsonprop name="surface" value={htmlState.surface} />
              <jsonprop name="hook" value={htmlState.hook} />
              <jsonprop name="renderedCallbacks" value={htmlState.renderedCallbacks} />
            </jsonobj>
          </ScriptVar>
          <script scope="callbackTransferRuntime">
            {`exports.feature = 'json-html-hooks-mix'
exports.readState = function(){ return window.callbackTransferState }
return exports`}
          </script>
          <div class="callback-transfer-state">
            <div><span>Surface</span><strong>{htmlState.surface}</strong></div>
            <div><span>Hook</span><strong>{htmlState.hook}</strong></div>
            <div><span>Callbacks</span><strong>{String(htmlState.renderedCallbacks)}</strong></div>
          </div>
          <h3 style="margin-top:14px">Cross-network flow</h3>
          <ol class="callback-transfer-flow">
            <li><b>1</b><span>The server TSX component runs hooks once and can render HTML or emit JSON from that model.</span></li>
            <li><b>2</b><span>It registers a dynamic sidecar callback and returns method, URL, channel, and expected args in the JSON descriptor.</span></li>
            <li><b>3</b><span>The remote system calls that URL later; the callback mutates hook state and the HTML island reflects it.</span></li>
          </ol>
          <h3 style="margin-top:14px">Received callbacks</h3>
          {deliveryRows.length
            ? <ul class="callback-transfer-log">
              {deliveryRows.map(item => (
                <li>
                  <strong>#{item.id} {item.source}</strong>
                  <code>{JSON.stringify(item.payload)}</code>
                </li>
              ))}
            </ul>
            : <p class="muted">No callback has arrived yet.</p>}
        </div>
      </div>
    </section>
  )
}

function CallbackTransferPerformanceGraph(): WriterNode {
  const rows = [
    { label: 'Traditional API', value: 38, text: 'request/response' },
    { label: 'MVC callback route', value: 58, text: 'manual route' },
    { label: 'Sidecar callback URL', value: 86, text: 'dynamic' },
    { label: 'Hook-backed API state', value: 94, text: 'unified' },
  ]
  const max = Math.max(...rows.map(row => row.value), 1)
  return (
    <section class="demo-performance-graph">
      {rows.map(row => (
        <div class="demo-performance-row">
          <span>{row.label}</span>
          <div class="demo-performance-track"><i style={`width:${Math.max(8, Math.round((row.value / max) * 100))}%`} /></div>
          <strong>{row.text}</strong>
        </div>
      ))}
    </section>
  )
}

function ScriptDataBridgeDemo(): WriterNode {
  const [version, setVersion] = useQueryValue('scriptBridgeVersion', 1, { trigger: true })
  const numericVersion = Number(version) || 1
  const model = {
    source: 'server hook',
    version: numericVersion,
    mode: numericVersion % 2 === 0 ? 'even-release' : 'odd-release',
  }
  const bump = async () => {
    setVersion(numericVersion + 1)
  }

  return (
    <section class="demo-effect-panel" data-script-bridge-demo="script-var-scope">
      <p class="muted animation-note">
        The server hook writes a JSON model into a normal script tag through stdlib <code>ScriptVar</code>. A scoped script exports a tiny runtime object that later browser scripts can read.
      </p>
      <div class="script-bridge">
        <ScriptVar name="scriptBridgeModel">
          <jsonobj>
            <jsonprop name="source" value={model.source} />
            <jsonprop name="version" value={model.version} />
            <jsonprop name="mode" value={model.mode} />
          </jsonobj>
        </ScriptVar>
        <script scope="scriptBridgeRuntime">
          {`exports.kind = 'scoped-script'
exports.read = function(){ return window.scriptBridgeModel }
return exports`}
        </script>
        <div class="script-bridge-grid">
          <div class="script-bridge-card"><span>Hook source</span><strong>{model.source}</strong></div>
          <div class="script-bridge-card"><span>Version</span><strong>{String(model.version)}</strong></div>
          <div class="script-bridge-card"><span>Scoped access</span><strong>scriptBridgeRuntime.read()</strong></div>
        </div>
        <pre><code>{JSON.stringify(model, null, 2)}</code></pre>
        <div class="script-bridge-actions">
          <button type="button" onClick={bump}>Bump hook model</button>
        </div>
      </div>
    </section>
  )
}

function IslandPathContent(): WriterNode {
  const [step, setStep] = useQueryValue('islandPathStep', 0, { trigger: true })
  const numericStep = Number(step) || 0
  const nextStep = async () => {
    setStep(numericStep + 1)
  }
  return (
    <div class="path-contract">
      <div class="path-contract-grid">
        <div class="path-contract-card"><span>Responder path</span><strong>/report/advanced/stable-island-path</strong></div>
        <div class="path-contract-card"><span>Query patch</span><strong>islandPathStep={String(numericStep)}</strong></div>
        <div class="path-contract-card"><span>Rule</span><strong>stable and unique</strong></div>
      </div>
      <pre><code>{JSON.stringify({
        path: '/report/advanced/stable-island-path',
        identity: 'component responder url key',
        state: { islandPathStep: numericStep },
      }, null, 2)}</code></pre>
      <div class="path-contract-actions">
        <button type="button" onClick={nextStep}>Patch this island</button>
      </div>
    </div>
  )
}

function IslandPathContractDemo(): WriterNode {
  return (
    <section class="demo-effect-panel" data-island-path-demo="stable-path-contract">
      <p class="muted animation-note">
        The path is a responder URL key, not a source file path. The identity stays fixed while query/client/model state changes independently.
      </p>
      <Partial path="/report/advanced/stable-island-path">
        <IslandPathContent />
      </Partial>
    </section>
  )
}

function StateModeContent(): WriterNode {
  const [density, setDensity] = useLocalStorageValue('demo.commonDensity', 'comfortable', {
    trigger: true,
    storageKey: 'demo.commonDensity',
  })
  const nextDensity = async () => {
    setDensity(density === 'comfortable' ? 'compact' : 'comfortable')
  }
  const model = {
    pureClientHash: {
      storage: 'location.hash',
      requestTransfer: false,
      refreshPersistent: true,
      cdnCacheKey: 'unchanged',
    },
    commonClientValue: {
      hook: 'useLocalStorageValue',
      requestTransfer: 'declared and needed',
      serverWriteBack: 'response header or reverse link',
      value: density,
    },
  }

  return (
    <div class="state-mode-demo">
      <div class="state-mode-grid">
        <div class="state-mode-card">
          <span>Pure client state</span>
          <strong data-hash-state-value>hash: idle</strong>
        </div>
        <div class="state-mode-card">
          <span>Common client value</span>
          <strong data-common-state-value>{String(density)}</strong>
        </div>
        <div class="state-mode-card">
          <span>Cache rule</span>
          <strong>hash/local state does not enter CDN keys</strong>
        </div>
      </div>
      <pre><code>{JSON.stringify(model, null, 2)}</code></pre>
      <div class="state-mode-actions">
        <button type="button" data-hash-state-button>Write pure hash state</button>
        <button type="button" data-common-state-button onClick={nextDensity}>Server writes common value</button>
      </div>
      <script dangerouslySetInnerHTML={{ __html: `(function(){
  var root = document.currentScript && document.currentScript.closest('[data-state-mode-demo="cdn-friendly-state"]');
  if (!root) return;
  var label = root.querySelector('[data-hash-state-value]');
  var button = root.querySelector('[data-hash-state-button]');
  function readHash(){
    var params = new URLSearchParams((location.hash || '').replace(/^#/, ''));
    return params.get('demoDensity') || 'idle';
  }
  function render(){ if (label) label.textContent = 'hash: ' + readHash(); }
  if (button && !button.__stateModeBound) {
    button.__stateModeBound = true;
    button.addEventListener('click', function(){
      var next = readHash() === 'wide' ? 'compact' : 'wide';
      var params = new URLSearchParams((location.hash || '').replace(/^#/, ''));
      params.set('demoDensity', next);
      history.replaceState(null, '', location.pathname + location.search + '#' + params.toString());
      render();
    });
  }
  window.addEventListener('hashchange', render);
  render();
})()` }} />
    </div>
  )
}

function StateModeDemo(): WriterNode {
  return (
    <section class="demo-effect-panel" data-state-mode-demo="cdn-friendly-state">
      <p class="muted animation-note">
        Pure hash state is browser-only and refresh-persistent. Declared common client values are different: the server can read/write them only when the hook opts into transport.
      </p>
      <Partial path="/report/advanced/state-modes">
        <StateModeContent />
      </Partial>
    </section>
  )
}

function EventApiCounterContent(): WriterNode {
  const count = useValue(0)
  const lastResponse = useValue<Record<string, unknown>>({
    ok: true,
    route: '/api/counter/increment',
    count: 0,
    source: 'initial render',
  })
  const counterApi = {
    increment() {
      count.value = Number(count.value || 0) + 1
      const response = {
        ok: true,
        route: '/api/counter/increment',
        count: count.value,
        source: 'event handler -> API-like function',
      }
      lastResponse.value = response
      return response
    },
  }
  const callApiFromEvent = async () => {
    counterApi.increment()
  }

  return (
    <div class="api-call-demo">
      <div class="api-call-grid">
        <div class="api-call-card"><span>Counter</span><strong data-api-counter-value>{String(count.value)}</strong></div>
        <div class="api-call-card"><span>Path</span><strong>/api/counter/increment</strong></div>
        <div class="api-call-card"><span>CDN friendly</span><strong>HTML first, sidecar on click</strong></div>
      </div>
      <pre><code>{JSON.stringify(lastResponse.value, null, 2)}</code></pre>
      <div class="api-call-actions">
        <button type="button" data-api-counter-button onClick={callApiFromEvent}>Call API and increment</button>
      </div>
      <p class="muted animation-note">
        Hash state can preserve pure client view state after refresh without entering request headers, query strings, cookies, or CDN cache keys.
      </p>
    </div>
  )
}

function EventApiCounterDemo(): WriterNode {
  return (
    <section class="demo-effect-panel" data-event-api-counter-demo="event-handler-api-counter">
      <p class="muted animation-note">
        Click runs a server event handler. The handler calls an API-like function, that function mutates hook state and returns a JSON-shaped response, and only this island refreshes.
      </p>
      <Partial path="/report/advanced/event-api-counter">
        <EventApiCounterContent />
      </Partial>
    </section>
  )
}

function OperationsConsoleContent({ report }: { report: BenchmarkReportData }): WriterNode {
  const runtimeOptions = uniqueStrings(report.results.map(row => row.framework))
    .filter(name => name !== 'express')
    .sort((a, b) => frameworkLabel(a).localeCompare(frameworkLabel(b)))
  const defaultRuntime = runtimeOptions.includes('spidermonkey') ? 'spidermonkey' : runtimeOptions[0] || 'reactor-withplugin'
  const [runtimeValue, setRuntimeValue] = useQueryValue('opsRuntime', defaultRuntime, { trigger: true })
  const [stageValue, setStageValue] = useQueryValue('opsStage', 'observe', { trigger: true })
  const [sloValue, setSloValue] = useQueryValue('opsSlo', 8000, { trigger: true })
  const incidents = useValue<Array<{ id: number; runtime: string; stage: string; risks: number; slo: number }>>([])
  const incidentRows = Array.isArray(incidents.value) ? incidents.value : []
  const runtime = runtimeOptions.includes(String(runtimeValue)) ? String(runtimeValue) : defaultRuntime
  const stage = ['observe', 'mitigate', 'verify'].includes(String(stageValue)) ? String(stageValue) : 'observe'
  const slo = Number(sloValue) || 8000
  const rows = report.results.filter(row => row.framework === runtime)
  const avgReq = average(rows.map(row => row.requestsPerSec))
  const avgP99 = average(rows.map(row => row.latencyP99))
  const riskRows = rows
    .filter(row => row.requestsPerSec < slo || row.latencyP99 > 100)
    .sort((a, b) => (b.latencyP99 - a.latencyP99) || (a.requestsPerSec - b.requestsPerSec))
    .slice(0, 12)
    .map(row => ({
      ...row,
      id: `${row.category}:${row.route}`,
      reason: row.requestsPerSec < slo ? 'below SLO' : 'p99 high',
      io: fmtBytes(ioBytesPerRequest(row)),
    }))
  const model = {
    runtime: frameworkLabel(runtime),
    stage,
    slo,
    measuredRows: rows.length,
    riskRows: riskRows.length,
    avgReq,
    avgP99,
  }
  const nextStage = async () => {
    const next = stage === 'observe' ? 'mitigate' : stage === 'mitigate' ? 'verify' : 'observe'
    setStageValue(next)
    const current = Array.isArray(incidents.value) ? incidents.value : []
    incidents.value = [{ id: current.length + 1, runtime, stage: next, risks: riskRows.length, slo }, ...current].slice(0, 5)
  }
  const toggleSlo = async () => {
    setSloValue(slo === 8000 ? 12000 : 8000)
  }
  const selectRuntime = async (name: string) => {
    setRuntimeValue(name)
  }
  const columns: ColumnDef<typeof riskRows[number]>[] = [
    { key: 'category', label: 'Category', width: '150px', sortable: true, filterable: true, render: value => <code>{value}</code>, summary: rows => `${rows.length} risks` },
    { key: 'route', label: 'Route', width: '190px', sortable: true, filterable: true, render: value => <code>{value}</code> },
    { key: 'requestsPerSec', label: 'Req/s', width: '100px', sortable: true, align: 'right', render: value => fmt(Number(value)) },
    { key: 'latencyP99', label: 'P99', width: '90px', sortable: true, align: 'right', render: value => `${fmt(Number(value))}ms` },
    { key: 'io', label: 'IO/req', width: '100px', sortable: true },
    { key: 'reason', label: 'Reason', width: '120px', filterable: true, render: value => <Pill bad={String(value).includes('high')}>{value}</Pill> },
  ]

  return (
    <div class="operations-console" data-operations-console="runtime-control-plane">
      <ScriptVar name="operationsConsoleModel">
        <jsonobj>
          <jsonprop name="runtime" value={frameworkLabel(runtime)} />
          <jsonprop name="stage" value={stage} />
          <jsonprop name="slo" value={slo} />
          <jsonprop name="riskRows" value={riskRows.length} />
        </jsonobj>
      </ScriptVar>
      <script scope="operationsConsoleRuntime">
        {`exports.kind = 'runtime-control-plane'
exports.read = function(){ return window.operationsConsoleModel }
return exports`}
      </script>
      <div class="operations-toolbar">
        <button type="button" data-ops-promote onClick={nextStage}>Promote stage</button>
        <button type="button" data-ops-slo onClick={toggleSlo}>Toggle SLO</button>
        {['observe', 'mitigate', 'verify'].map(item => <button type="button" class={stage === item ? 'active' : ''} onClick={() => setStageValue(item)}>{item}</button>)}
      </div>
      <div class="operations-runtime-list">
        {runtimeOptions.map(name => (
          <button type="button" class={name === runtime ? 'active' : ''} onClick={() => selectRuntime(name)}>
            {frameworkLabel(name)}
          </button>
        ))}
      </div>
      <div class="operations-grid">
        <div class="operations-card"><span>Runtime</span><strong data-ops-runtime-value>{frameworkLabel(runtime)}</strong></div>
        <div class="operations-card"><span>Stage</span><strong data-ops-stage-value>{stage}</strong></div>
        <div class="operations-card"><span>Risk rows</span><strong data-ops-risk-value>{riskRows.length}/{rows.length}</strong></div>
        <div class="operations-card"><span>SLO</span><strong data-ops-slo-value>{fmt(slo)} req/s</strong></div>
      </div>
      <div class="operations-layout">
        <DataGrid
          columns={columns}
          data={riskRows}
          rowKey="id"
          queryKey="opsRisk"
          pageSize={5}
          pageSizeOptions={[5, 10]}
          title="Runtime Risk Register"
          islandPath="/report/advanced/operations-console/grid"
          density="compact"
          densityOptions={['compact', 'normal']}
          bordered
          striped
          rowNumbers
          columnLetters
          toolbar
          quickFilter
          quickFilterPlaceholder="Search risky routes..."
          columnChooser
          summaryRow
          summaryScope="filtered"
          activeCell
          tableLayout="fixed"
          maxHeight="360px"
        />
        <div class="operations-sidecar">
          <pre><code>{JSON.stringify(model, null, 2)}</code></pre>
          <ul class="operations-log">
            {incidentRows.length
              ? incidentRows.map(item => (
                <li>
                  <strong>#{item.id} {frameworkLabel(item.runtime)} {'->'} {item.stage}</strong>
                  <code>{JSON.stringify({ risks: item.risks, slo: item.slo })}</code>
                </li>
              ))
              : <li><strong>No incident actions yet</strong><code>Click Promote stage to create a server-side incident entry.</code></li>}
          </ul>
        </div>
      </div>
    </div>
  )
}

function OperationsConsoleDemo({ report }: { report: BenchmarkReportData }): WriterNode {
  return (
    <section class="demo-effect-panel" data-operations-console-demo="runtime-control-plane">
      <p class="muted animation-note">
        A single backend model coordinates query state, server event handlers, derived benchmark risk analysis, ScriptVar data export, and a nested DataGrid island. It is intentionally complex so runtime contract gaps surface as concrete failures.
      </p>
      <Partial path="/report/advanced/operations-console">
        <OperationsConsoleContent report={report} />
      </Partial>
    </section>
  )
}

type SettlementOrder = {
  id: string
  lane: string
  amount: number
  risk: number
  status: string
}

type SettlementAudit = {
  id: number
  source: string
  orderId: string
  status: string
  amount: number
}

const SETTLEMENT_INITIAL_ORDERS: SettlementOrder[] = [
  { id: 'ord-1001', lane: 'api-state', amount: 420, risk: 11, status: 'queued' },
  { id: 'ord-1002', lane: 'template-html', amount: 1280, risk: 34, status: 'review' },
  { id: 'ord-1003', lane: 'datagrid-mixed', amount: 760, risk: 22, status: 'queued' },
]

function SettlementWorkbenchContent(): WriterNode {
  const [selectedValue, setSelectedValue] = useQueryValue('settlementOrder', SETTLEMENT_INITIAL_ORDERS[0].id, { trigger: true })
  const [modeValue, setModeValue] = useQueryValue('settlementMode', 'net30', { trigger: true })
  const orders = useValue<SettlementOrder[]>(SETTLEMENT_INITIAL_ORDERS)
  const audits = useValue<SettlementAudit[]>([])
  const currentOrders = Array.isArray(orders.value) ? orders.value : SETTLEMENT_INITIAL_ORDERS
  const auditRows = Array.isArray(audits.value) ? audits.value : []
  const selected = currentOrders.find(order => order.id === String(selectedValue)) || currentOrders[0]
  const mode = ['net30', 'instant', 'manual'].includes(String(modeValue)) ? String(modeValue) : 'net30'
  const authorizeSettlement = async (args?: any) => {
    const id = String(args?.id || selected.id)
    const source = String(args?.source || 'server-event')
    const amount = Number(args?.amount || selected.amount)
    const nextStatus = amount > 1000 || mode === 'manual' ? 'review' : 'authorized'
    const before = Array.isArray(orders.value) ? orders.value : SETTLEMENT_INITIAL_ORDERS
    orders.value = before.map(order => order.id === id ? { ...order, status: nextStatus, amount } : order)
    const previousAudits = Array.isArray(audits.value) ? audits.value : []
    audits.value = [{ id: previousAudits.length + 1, source, orderId: id, status: nextStatus, amount }, ...previousAudits].slice(0, 6)
    return { ok: true, id, status: nextStatus, mode, amount, source }
  }
  const authorizeRemote = useServerEventHandler(authorizeSettlement)
  const selectedPayload = {
    id: selected.id,
    amount: selected.amount,
    source: 'client-caller',
  }
  const clientAuthorize = useClientFunction(async function () {
    const output = document.querySelector('[data-settlement-client-result]')
    if (output) output.textContent = 'calling'
    const result = await __deps.authorize(__deps.payload)
    if (output) output.textContent = `${result.id}:${result.status}:${result.source}`
  }, { authorize: authorizeRemote, payload: selectedPayload })
  const serverAuthorize = async () => {
    await authorizeSettlement({ id: selected.id, amount: selected.amount, source: 'server-event' })
  }
  const chooseOrder = async (id: string) => {
    setSelectedValue(id)
  }
  const columns: ColumnDef<SettlementOrder>[] = [
    { key: 'id', label: 'Order', width: '110px', sortable: true, render: value => <code>{value}</code>, summary: rows => `${rows.length} orders` },
    { key: 'lane', label: 'Runtime lane', width: '150px', sortable: true, filterable: true, render: value => <code>{value}</code> },
    { key: 'amount', label: 'Amount', width: '90px', sortable: true, align: 'right', render: value => `$${fmt(Number(value), 0)}`, summary: rows => `$${fmt(rows.reduce((sum, row) => sum + row.amount, 0), 0)}` },
    { key: 'risk', label: 'Risk', width: '80px', sortable: true, align: 'right' },
    { key: 'status', label: 'Status', width: '110px', sortable: true, filterable: true, render: value => <Pill bad={String(value) === 'review'}>{value}</Pill> },
  ]

  return (
    <div class="settlement-console" data-settlement-workbench="caller-transform">
      <ScriptVar name="settlementWorkbenchModel">
        <jsonobj>
          <jsonprop name="selected" value={selected.id} />
          <jsonprop name="mode" value={mode} />
          <jsonprop name="auditCount" value={auditRows.length} />
        </jsonobj>
      </ScriptVar>
      <div class="settlement-toolbar">
        {currentOrders.map(order => (
          <button type="button" class={order.id === selected.id ? 'primary' : ''} onClick={() => chooseOrder(order.id)}>{order.id}</button>
        ))}
        {['net30', 'instant', 'manual'].map(item => (
          <button type="button" class={item === mode ? 'primary' : ''} onClick={() => setModeValue(item)}>{item}</button>
        ))}
        <button type="button" data-settlement-server-authorize onClick={serverAuthorize}>Server event authorize</button>
        <button type="button" data-settlement-client-authorize onClick={clientAuthorize}>Client caller authorize</button>
      </div>
      <div class="settlement-grid">
        <div class="settlement-card"><span>Selected</span><strong data-settlement-selected>{selected.id}</strong></div>
        <div class="settlement-card"><span>Mode</span><strong data-settlement-mode>{mode}</strong></div>
        <div class="settlement-card"><span>Status</span><strong data-settlement-status>{selected.status}</strong></div>
        <div class="settlement-card"><span>Client call</span><strong data-settlement-client-result>idle</strong></div>
      </div>
      <div class="settlement-layout">
        <DataGrid
          columns={columns}
          data={currentOrders}
          rowKey="id"
          queryKey="settlementOrders"
          pageSize={3}
          title="Settlement Order Ledger"
          islandPath="/report/advanced/settlement-workbench/grid"
          density="compact"
          bordered
          striped
          toolbar
          summaryRow
          tableLayout="fixed"
        />
        <div>
          <pre><code>{JSON.stringify({ selected, mode, serverFunction: authorizeRemote.__serverFnId }, null, 2)}</code></pre>
          <ul class="settlement-feed">
            {auditRows.length
              ? auditRows.map(item => <li><strong>#{item.id} {item.orderId} {item.status}</strong><code>{JSON.stringify(item)}</code></li>)
              : <li><strong>No settlement audit yet</strong><code>Use either caller path to mutate the same backend model.</code></li>}
          </ul>
        </div>
      </div>
    </div>
  )
}

function SettlementWorkbenchDemo(): WriterNode {
  return (
    <section class="demo-effect-panel" data-settlement-workbench-demo="caller-transform">
      <p class="muted animation-note">
        The backend function is declared once as normal server code. The server-event path calls it directly and refreshes this island; the client path awaits the returned server-function handle from caller-side code.
      </p>
      <Partial path="/report/advanced/settlement-workbench">
        <SettlementWorkbenchContent />
      </Partial>
    </section>
  )
}

type MultipartUploadAudit = {
  id: number
  title: string
  fileCount: number
  fieldCount: number
  filenames: string[]
}

function MultipartUploadContent(): WriterNode {
  const req = useRequest()
  if (!req.body) {
    req.body = {
      title: { fieldname: 'title', value: 'quarterly-report', isFile: false },
      attachment: { fieldname: 'attachment', filename: 'q4.csv', mimetype: 'text/csv', data: Buffer.from('id,total'), isFile: true },
    }
  }
  const multipart = useMultipart()
  const uploads = useValue<MultipartUploadAudit[]>([])
  const rows = Array.isArray(uploads.value) ? uploads.value : []
  const acceptUpload = useServerEventHandler(async (input?: any) => {
    const next = {
      id: rows.length + 1,
      title: String(input?.title || multipart.values.title || 'untitled'),
      fileCount: multipart.files.length,
      fieldCount: Object.keys(multipart.fields).length,
      filenames: multipart.files.map(file => file.filename || file.fieldname),
    }
    uploads.value = [next, ...rows].slice(0, 8)
    return next
  })
  const submitFromClient = useClientFunction(async function () {
    const input = document.querySelector('[data-upload-title]') as HTMLInputElement | null
    const result = await __deps.accept({ title: input ? input.value : '' })
    const output = document.querySelector('[data-upload-result]')
    if (output) output.textContent = `${result.title}:${result.fileCount}:${result.filenames.join(',')}`
  }, { accept: acceptUpload })
  const columns: ColumnDef<MultipartUploadAudit>[] = [
    { key: 'id', label: '#', width: '64px', sortable: true },
    { key: 'title', label: 'Title', sortable: true },
    { key: 'fileCount', label: 'Files', width: '90px', sortable: true, align: 'right' },
    { key: 'fieldCount', label: 'Fields', width: '90px', sortable: true, align: 'right' },
    { key: 'filenames', label: 'Names', render: value => Array.isArray(value) ? value.join(', ') : String(value || '') },
  ]

  return (
    <Partial path="/report/advanced/multipart-upload">
      <div class="settlement-console" data-multipart-upload-demo="server-function-handle">
        <div class="settlement-toolbar">
          <input data-upload-title name="title" value={multipart.values.title || 'quarterly-report'} />
          <button type="button" onClick={submitFromClient}>Accept multipart body</button>
        </div>
        <div class="settlement-grid">
          <div class="settlement-card"><span>Fields</span><strong>{Object.keys(multipart.fields).length}</strong></div>
          <div class="settlement-card"><span>Files</span><strong>{multipart.files.length}</strong></div>
          <div class="settlement-card"><span>Handler</span><strong>{acceptUpload.__serverFnId}</strong></div>
          <div class="settlement-card"><span>Client call</span><strong data-upload-result>idle</strong></div>
        </div>
        <pre><code>{JSON.stringify({
          values: multipart.values,
          files: multipart.files.map(file => ({ fieldname: file.fieldname, filename: file.filename, mimetype: file.mimetype })),
        }, null, 2)}</code></pre>
        <DataGrid columns={columns} data={rows} rowKey="id" queryKey="multipartUploads" pageSize={4} density="compact" bordered toolbar />
      </div>
    </Partial>
  )
}

function MultipartUploadDemo(): WriterNode {
  return (
    <section class="demo-effect-panel" data-multipart-upload-demo="usemultipart">
      <p class="muted animation-note">
        The request body is pre-parsed by the HTTP adapter and read through <code>useMultipart()</code>. The client caller receives an anonymous server-function handle, not a global registered name.
      </p>
      <session id="advanced-multipart-demo">
        <MultipartUploadContent />
      </session>
    </section>
  )
}

type ReverseChannelCall = {
  id: number
  channel: string
  clientFnId: string
  payload: string
  result: string
}

function ReverseChannelContent(): WriterNode {
  const renderer = useRendererInfo()
  const [topicValue, setTopicValue] = useQueryValue('reverseTopic', 'latency-alert', { trigger: true })
  const calls = useValue<ReverseChannelCall[]>([])
  const callRows = Array.isArray(calls.value) ? calls.value : []
  const topic = ['latency-alert', 'runtime-health', 'contract-drift'].includes(String(topicValue)) ? String(topicValue) : 'latency-alert'
  const clientAck = useServerCallableClientFunction(function () {
    const payload = arguments[0] || {}
    const target = document.querySelector('[data-reverse-client-last]')
    if (target) target.textContent = `${payload.topic}:${payload.sequence}`
    return { ok: true, observed: payload.topic, sequence: payload.sequence, source: 'browser-client-function' }
  }, { topic })
  const connection = useClientFunctionConnection('advanced-reverse-channel', clientAck, {
    channel: 'ws-fallback',
    meta: { topic },
    invoke: async request => ({
      ok: true,
      observed: request.args?.topic,
      sequence: request.args?.sequence,
      source: 'adapter-invoke',
      clientFnId: request.clientFnId,
    }),
  })
  const sendProbe = async () => {
    const sequence = callRows.length + 1
    const response = await getSidecarRegistry(renderer.centerId).callClientFunction(connection.id, { topic, sequence })
    const previous = Array.isArray(calls.value) ? calls.value : []
    calls.value = [{
      id: sequence,
      channel: connection.channel,
      clientFnId: connection.clientFnId,
      payload: `${topic}:${sequence}`,
      result: JSON.stringify(response),
    }, ...previous].slice(0, 8)
  }
  const columns: ColumnDef<ReverseChannelCall>[] = [
    { key: 'id', label: '#', width: '54px', sortable: true, align: 'right' },
    { key: 'channel', label: 'Channel', width: '110px', sortable: true, render: value => <Pill>{value}</Pill> },
    { key: 'clientFnId', label: 'Client fn', width: '110px', sortable: true, render: value => <code>{value}</code> },
    { key: 'payload', label: 'Payload', width: '150px', sortable: true, render: value => <code>{value}</code> },
    { key: 'result', label: 'Result', minWidth: '240px', render: value => <code>{value}</code> },
  ]
  return (
    <div class="reverse-channel" data-reverse-channel="server-to-client">
      <ScriptVar name="reverseChannelModel">
        <jsonobj>
          <jsonprop name="connection" value={connection.id} />
          <jsonprop name="clientFn" value={connection.clientFnId} />
          <jsonprop name="topic" value={topic} />
          <jsonprop name="calls" value={callRows.length} />
        </jsonobj>
      </ScriptVar>
      <div class="reverse-toolbar">
        {['latency-alert', 'runtime-health', 'contract-drift'].map(item => (
          <button type="button" class={item === topic ? 'active' : ''} onClick={() => setTopicValue(item)}>{item}</button>
        ))}
        <button type="button" data-reverse-send onClick={sendProbe}>Server calls client</button>
      </div>
      <div class="reverse-grid">
        <div class="reverse-card"><span>Connection</span><strong data-reverse-connection>{connection.id}</strong></div>
        <div class="reverse-card"><span>Client function</span><strong data-reverse-client-fn>{connection.clientFnId}</strong></div>
        <div class="reverse-card"><span>Topic</span><strong data-reverse-topic>{topic}</strong></div>
        <div class="reverse-card"><span>Last client</span><strong data-reverse-client-last>not-called</strong></div>
      </div>
      <div class="reverse-layout">
        <DataGrid
          columns={columns}
          data={callRows}
          rowKey="id"
          queryKey="reverseCalls"
          pageSize={4}
          title="Reverse Channel Calls"
          islandPath="/report/advanced/reverse-channel/grid"
          density="compact"
          bordered
          striped
          toolbar
          tableLayout="fixed"
        />
        <pre><code>{JSON.stringify({ centerId: renderer.centerId, connection, topic }, null, 2)}</code></pre>
      </div>
    </div>
  )
}

function ReverseChannelDemo(): WriterNode {
  return (
    <section class="demo-effect-panel" data-reverse-channel-demo="server-to-client">
      <p class="muted animation-note">
        A browser function is declared server-callable, mounted as a component-scoped connection, and invoked by a server event through the sidecar registry. The demo uses the same contract a native or WebSocket runtime adapter would implement.
      </p>
      <Partial path="/report/advanced/reverse-channel">
        <ReverseChannelContent />
      </Partial>
    </section>
  )
}

type PersistencePolicyRow = {
  key: string
  source: string
  value: string
  transport: string
}

function PersistenceControlContent(): WriterNode {
  const [tenantValue, setTenantValue] = useQueryValue('persistTenant', 'core-team', { trigger: true })
  const [viewValue, setViewValue] = useQueryValue('persistView', 'overview', { trigger: true })
  const [densityValue, setDensityValue] = useCookieValue('persist_density', 'compact', { trigger: true, maxAge: 60 * 60 * 24 * 30, sameSite: 'lax' })
  const [panelValue, setPanelValue] = useLocalStorageValue('persist.panel', 'timeline', { trigger: true })
  const patchQuery = useTriggerQueryPatch()
  const history = useValue<Array<{ id: number; tenant: string; view: string; density: string; panel: string }>>([])
  const historyRows = Array.isArray(history.value) ? history.value : []
  const tenant = ['core-team', 'edge-team', 'native-team'].includes(String(tenantValue)) ? String(tenantValue) : 'core-team'
  const view = ['overview', 'budget', 'audit'].includes(String(viewValue)) ? String(viewValue) : 'overview'
  const density = ['compact', 'normal', 'wide'].includes(String(densityValue)) ? String(densityValue) : 'compact'
  const panel = ['timeline', 'ledger', 'alerts'].includes(String(panelValue)) ? String(panelValue) : 'timeline'
  const rotatePolicy = async () => {
    const nextTenant = tenant === 'core-team' ? 'edge-team' : tenant === 'edge-team' ? 'native-team' : 'core-team'
    const nextView = view === 'overview' ? 'budget' : view === 'budget' ? 'audit' : 'overview'
    const nextDensity = density === 'compact' ? 'normal' : density === 'normal' ? 'wide' : 'compact'
    const nextPanel = panel === 'timeline' ? 'ledger' : panel === 'ledger' ? 'alerts' : 'timeline'
    setTenantValue(nextTenant)
    patchQuery({ persistView: nextView, persistAudit: `${nextTenant}:${nextView}` })
    setDensityValue(nextDensity)
    setPanelValue(nextPanel)
    const current = Array.isArray(history.value) ? history.value : []
    history.value = [{ id: current.length + 1, tenant: nextTenant, view: nextView, density: nextDensity, panel: nextPanel }, ...current].slice(0, 6)
  }
  const resetPolicy = async () => {
    setTenantValue('core-team')
    patchQuery({ persistView: 'overview', persistAudit: null })
    setDensityValue(null)
    setPanelValue(null)
    history.value = []
  }
  const rows: PersistencePolicyRow[] = [
    { key: 'persistTenant', source: 'query', value: tenant, transport: 'URL patch' },
    { key: 'persistView', source: 'query-patch', value: view, transport: 'batched URL patch' },
    { key: 'persist_density', source: 'cookie', value: density, transport: 'Set-Cookie' },
    { key: 'persist.panel', source: 'localStorage', value: panel, transport: 'client value patch' },
  ]
  const columns: ColumnDef<PersistencePolicyRow>[] = [
    { key: 'key', label: 'Key', width: '150px', sortable: true, render: value => <code>{value}</code>, summary: rows => `${rows.length} state keys` },
    { key: 'source', label: 'Source', width: '120px', sortable: true, filterable: true, render: value => <Pill>{value}</Pill> },
    { key: 'value', label: 'Value', width: '140px', sortable: true, render: value => <code>{value}</code> },
    { key: 'transport', label: 'Transport', minWidth: '180px', filterable: true },
  ]
  return (
    <div class="persistence-console" data-persistence-control="multi-patch">
      <ScriptVar name="persistenceControlModel">
        <jsonobj>
          <jsonprop name="tenant" value={tenant} />
          <jsonprop name="view" value={view} />
          <jsonprop name="density" value={density} />
          <jsonprop name="panel" value={panel} />
          <jsonprop name="history" value={historyRows.length} />
        </jsonobj>
      </ScriptVar>
      <div class="persistence-toolbar">
        {['core-team', 'edge-team', 'native-team'].map(item => <button type="button" class={item === tenant ? 'active' : ''} onClick={() => setTenantValue(item)}>{item}</button>)}
        <button type="button" data-persistence-rotate onClick={rotatePolicy}>Rotate all state</button>
        <button type="button" data-persistence-reset onClick={resetPolicy}>Reset state</button>
      </div>
      <div class="persistence-grid">
        <div class="persistence-card"><span>Query tenant</span><strong data-persistence-tenant>{tenant}</strong></div>
        <div class="persistence-card"><span>Query patch view</span><strong data-persistence-view>{view}</strong></div>
        <div class="persistence-card"><span>Cookie density</span><strong data-persistence-density>{density}</strong></div>
        <div class="persistence-card"><span>Client panel</span><strong data-persistence-panel>{panel}</strong></div>
      </div>
      <div class="persistence-layout">
        <DataGrid
          columns={columns}
          data={rows}
          rowKey="key"
          queryKey="persistPolicy"
          pageSize={4}
          title="Persistence Patch Matrix"
          islandPath="/report/advanced/persistence-control/grid"
          density="compact"
          bordered
          striped
          toolbar
          summaryRow
          tableLayout="fixed"
        />
        <pre><code>{JSON.stringify({ tenant, view, density, panel, history: historyRows }, null, 2)}</code></pre>
      </div>
    </div>
  )
}

function PersistenceControlDemo(): WriterNode {
  return (
    <section class="demo-effect-panel" data-persistence-control-demo="multi-patch">
      <p class="muted animation-note">
        One server event patches shareable query state, cookie-backed personal state, and client-owned localStorage state before the same Partial island is re-rendered.
      </p>
      <Partial path="/report/advanced/persistence-control">
        <PersistenceControlContent />
      </Partial>
    </section>
  )
}

type ChannelLeaseRow = {
  id: string
  topic: string
  owner: string
  mode: string
  connection: string
  state: string
  refs: number
}

function ChannelLeaseControlContent(): WriterNode {
  const renderer = useRendererInfo()
  const registry = getChannelLeaseRegistry(renderer.centerId)
  registry.registerConnection({
    transport: 'wss',
    connectionId: 'browser-shared-wss',
    state: 'open',
    meta: { runtime: 'browser-sidecar', demo: 'channel-lease-control' },
  })
  const [topicValue, setTopicValue] = useQueryValue('leaseTopic', 'ops.alerts', { trigger: true })
  const [modeValue, setModeValue] = useQueryValue('leaseMode', 'shared', { trigger: true })
  const audit = useValue<Array<{ id: number; topic: string; mode: string; lease: string; connection: string; action: string }>>([])
  const auditRows = Array.isArray(audit.value) ? audit.value : []
  const topic = ['ops.alerts', 'runtime.health', 'client.intent'].includes(String(topicValue)) ? String(topicValue) : 'ops.alerts'
  const mode = String(modeValue) === 'fastest' ? 'fastest' : 'shared'
  const primaryLease = useChannelLease(topic, {
    ownerId: `advanced-channel-lease:${renderer.centerId}:primary`,
    direction: 'bidirectional',
    transport: 'wss',
    applyMode: mode,
    meta: { lane: 'primary', topic },
  })
  const observerLease = useChannelLease(`${topic}.observer`, {
    ownerId: `advanced-channel-lease:${renderer.centerId}:observer`,
    direction: 'server-to-client',
    transport: 'wss',
    applyMode: 'shared',
    connectionId: 'browser-shared-wss',
    meta: { lane: 'observer', topic },
  })
  const connections = registry.listConnections()
  const leaseRows: ChannelLeaseRow[] = connections.flatMap(connection => connection.topics.flatMap(topicInfo => topicInfo.leaseIds.map(leaseId => {
    const lease = registry.getLease(leaseId)
    return {
      id: leaseId,
      topic: topicInfo.topic,
      owner: lease?.ownerId || 'unknown',
      mode: lease?.applyMode || 'shared',
      connection: connection.connectionId,
      state: connection.state,
      refs: topicInfo.refCount,
    }
  })))
  const flipTopic = async () => {
    const nextTopic = topic === 'ops.alerts' ? 'runtime.health' : topic === 'runtime.health' ? 'client.intent' : 'ops.alerts'
    setTopicValue(nextTopic)
  }
  const flipMode = async () => {
    setModeValue(mode === 'shared' ? 'fastest' : 'shared')
  }
  const recordSnapshot = async () => {
    const current = Array.isArray(audit.value) ? audit.value : []
    audit.value = [{
      id: current.length + 1,
      topic,
      mode,
      lease: primaryLease.id,
      connection: primaryLease.connectionId,
      action: primaryLease.requiresConnection ? 'adapter-open-requested' : 'multiplex-existing',
    }, ...current].slice(0, 8)
  }
  const columns: ColumnDef<ChannelLeaseRow>[] = [
    { key: 'id', label: 'Lease', width: '96px', sortable: true, render: value => <code>{value}</code>, summary: rows => `${rows.length} leases` },
    { key: 'topic', label: 'Topic', width: '160px', sortable: true, filterable: true, render: value => <code>{value}</code> },
    { key: 'mode', label: 'Mode', width: '90px', sortable: true, filterable: true, render: value => <Pill>{value}</Pill> },
    { key: 'connection', label: 'Connection', width: '170px', sortable: true, render: value => <code>{value}</code> },
    { key: 'state', label: 'State', width: '90px', sortable: true },
    { key: 'refs', label: 'Refs', width: '70px', sortable: true, align: 'right' },
    { key: 'owner', label: 'Owner', minWidth: '240px', render: value => <code>{value}</code> },
  ]
  return (
    <div class="channel-lease-console" data-channel-lease="logical-transport">
      <ScriptVar name="channelLeaseModel">
        <jsonobj>
          <jsonprop name="topic" value={topic} />
          <jsonprop name="mode" value={mode} />
          <jsonprop name="primaryLease" value={primaryLease.id} />
          <jsonprop name="observerLease" value={observerLease.id} />
          <jsonprop name="connection" value={primaryLease.connectionId} />
          <jsonprop name="requiresConnection" value={primaryLease.requiresConnection} />
        </jsonobj>
      </ScriptVar>
      <div class="channel-lease-toolbar">
        {['ops.alerts', 'runtime.health', 'client.intent'].map(item => (
          <button type="button" class={item === topic ? 'active' : ''} onClick={() => setTopicValue(item)}>{item}</button>
        ))}
        <button type="button" data-channel-lease-topic onClick={flipTopic}>Rotate topic</button>
        <button type="button" data-channel-lease-mode onClick={flipMode}>Toggle lease mode</button>
        <button type="button" data-channel-lease-record onClick={recordSnapshot}>Record registry snapshot</button>
      </div>
      <div class="channel-lease-grid">
        <div class="channel-lease-card"><span>Topic</span><strong data-channel-lease-topic-value>{topic}</strong></div>
        <div class="channel-lease-card"><span>Apply mode</span><strong data-channel-lease-mode-value>{mode}</strong></div>
        <div class="channel-lease-card"><span>Primary lease</span><strong data-channel-lease-primary>{primaryLease.id}</strong></div>
        <div class="channel-lease-card"><span>Connection</span><strong data-channel-lease-connection>{primaryLease.connectionId}</strong></div>
      </div>
      <div class="channel-lease-layout">
        <DataGrid
          columns={columns}
          data={leaseRows}
          rowKey="id"
          queryKey="channelLeaseRows"
          pageSize={6}
          title="Channel Lease Registry"
          islandPath="/report/advanced/channel-lease/grid"
          density="compact"
          bordered
          striped
          toolbar
          summaryRow
          tableLayout="fixed"
        />
        <div>
          <pre><code>{JSON.stringify({ primaryLease, observerLease, connections, audit: auditRows }, null, 2)}</code></pre>
          <ul class="operations-log">
            {auditRows.length
              ? auditRows.map(item => <li><strong>#{item.id} {item.action}</strong><code>{JSON.stringify(item)}</code></li>)
              : <li><strong>No registry snapshots yet</strong><code>Record a snapshot to persist the current lease and connection routing.</code></li>}
          </ul>
        </div>
      </div>
    </div>
  )
}

function ChannelLeaseControlDemo(): WriterNode {
  return (
    <section class="demo-effect-panel" data-channel-lease-demo="logical-transport">
      <p class="muted animation-note">
        Logical channel leases are acquired by hook state and mapped onto shared or fastest WSS transport slots. The registry surface is independent of UI output and is the contract native/runtime adapters can implement.
      </p>
      <Partial path="/report/advanced/channel-lease">
        <ChannelLeaseControlContent />
      </Partial>
    </section>
  )
}

type SessionRouterRow = {
  id: number
  surface: string
  session: string
  action: string
  payload: string
  accepted: string
}

function SessionRouterContent(): WriterNode {
  const renderer = useRendererInfo()
  const [sessionValue, setSessionValue] = useQueryValue('routerSession', 'desk-a', { trigger: true })
  const inbox = useValue<Record<string, number>>({ paneA: 0, paneB: 0 })
  const audit = useValue<SessionRouterRow[]>([])
  const auditRows = Array.isArray(audit.value) ? audit.value : []
  const sessionId = ['desk-a', 'desk-b'].includes(String(sessionValue)) ? String(sessionValue) : 'desk-a'
  const pushAudit = (row: Omit<SessionRouterRow, 'id'>) => {
    const current = Array.isArray(audit.value) ? audit.value : []
    audit.value = [{ id: current.length + 1, ...row }, ...current].slice(0, 8)
  }
  const paneAHandler = useCrossSessionEventHandler(sessionId, async (args?: any) => {
    inbox.value = { ...inbox.value, paneA: (inbox.value.paneA || 0) + 1 }
    pushAudit({
      surface: 'pane-a',
      session: sessionId,
      action: 'same-session-dispatch',
      payload: JSON.stringify(args || {}),
      accepted: 'yes',
    })
  }, [sessionId, inbox.value.paneA, auditRows.length], {
    channel: 'ws-fallback',
    debounceMs: 180,
    meta: { target: 'pane-a', runtime: 'dynamic-dispatch' },
  })
  const paneBHandler = useCrossSessionEventHandler(sessionId, async (args?: any) => {
    inbox.value = { ...inbox.value, paneB: (inbox.value.paneB || 0) + 1 }
    pushAudit({
      surface: 'pane-b',
      session: sessionId,
      action: 'same-session-dispatch',
      payload: JSON.stringify(args || {}),
      accepted: 'yes',
    })
  }, [sessionId, inbox.value.paneB, auditRows.length], {
    channel: 'ws-fallback',
    debounceMs: 180,
    meta: { target: 'pane-b', runtime: 'dynamic-dispatch' },
  })
  const sendToPaneB = async () => {
    await getSidecarRegistry(renderer.centerId).execute(paneBHandler.id, {
      sessionId,
      from: 'pane-a',
      intent: 'open-related-panel',
    })
  }
  const sendToPaneA = async () => {
    await getSidecarRegistry(renderer.centerId).execute(paneAHandler.id, {
      sessionId,
      from: 'pane-b',
      intent: 'acknowledge-from-peer',
    })
  }
  const testReject = async () => {
    try {
      await getSidecarRegistry(renderer.centerId).execute(paneBHandler.id, {
        sessionId: `${sessionId}-foreign`,
        from: 'probe',
        intent: 'foreign-session',
      })
    } catch (error: any) {
      pushAudit({
        surface: 'guard',
        session: sessionId,
        action: 'auto-reject',
        payload: error?.message || 'rejected',
        accepted: 'no',
      })
    }
  }
  const columns: ColumnDef<SessionRouterRow>[] = [
    { key: 'id', label: '#', width: '54px', sortable: true, align: 'right', summary: rows => `${rows.length} events` },
    { key: 'surface', label: 'Surface', width: '100px', sortable: true, filterable: true, render: value => <Pill>{value}</Pill> },
    { key: 'session', label: 'Session', width: '90px', sortable: true, render: value => <code>{value}</code> },
    { key: 'action', label: 'Action', width: '160px', sortable: true, filterable: true },
    { key: 'accepted', label: 'Accepted', width: '90px', sortable: true, render: value => <Pill bad={String(value) === 'no'}>{value}</Pill> },
    { key: 'payload', label: 'Payload', minWidth: '260px', render: value => <code>{value}</code> },
  ]
  const links = [paneAHandler.link, paneBHandler.link].filter(Boolean)
  return (
    <div class="session-router-console" data-session-router="same-session-dispatch">
      <ScriptVar name="sessionRouterModel">
        <jsonobj>
          <jsonprop name="sessionId" value={sessionId} />
          <jsonprop name="paneAHandler" value={paneAHandler.id} />
          <jsonprop name="paneBHandler" value={paneBHandler.id} />
          <jsonprop name="paneACount" value={inbox.value.paneA || 0} />
          <jsonprop name="paneBCount" value={inbox.value.paneB || 0} />
        </jsonobj>
      </ScriptVar>
      <div class="session-router-toolbar">
        {['desk-a', 'desk-b'].map(item => (
          <button type="button" class={item === sessionId ? 'active' : ''} onClick={() => setSessionValue(item)}>{item}</button>
        ))}
        <button type="button" data-session-router-send-b onClick={sendToPaneB}>Pane A calls pane B</button>
        <button type="button" data-session-router-send-a onClick={sendToPaneA}>Pane B calls pane A</button>
        <button type="button" data-session-router-reject onClick={testReject}>Probe foreign session</button>
      </div>
      <div class="session-router-grid">
        <div class="session-router-card"><span>Session</span><strong data-session-router-session>{sessionId}</strong></div>
        <div class="session-router-card"><span>Pane A</span><strong data-session-router-pane-a>{inbox.value.paneA || 0}</strong></div>
        <div class="session-router-card"><span>Pane B</span><strong data-session-router-pane-b>{inbox.value.paneB || 0}</strong></div>
        <div class="session-router-card"><span>Debounce</span><strong>180ms per handler</strong></div>
      </div>
      <div class="session-router-panes">
        <div class="session-router-pane">
          <h4>Pane A dynamic endpoint</h4>
          <code data-session-router-handler-a>{paneAHandler.id}</code>
          <code>{paneAHandler.link?.url}</code>
        </div>
        <div class="session-router-pane">
          <h4>Pane B dynamic endpoint</h4>
          <code data-session-router-handler-b>{paneBHandler.id}</code>
          <code>{paneBHandler.link?.url}</code>
        </div>
      </div>
      <div class="session-router-layout">
        <DataGrid
          columns={columns}
          data={auditRows}
          rowKey="id"
          queryKey="sessionRouterAudit"
          pageSize={5}
          title="Same Session Event Audit"
          islandPath="/report/advanced/session-router/grid"
          density="compact"
          bordered
          striped
          toolbar
          summaryRow
          tableLayout="fixed"
        />
        <pre><code>{JSON.stringify({ centerId: renderer.centerId, links, inbox: inbox.value, audit: auditRows }, null, 2)}</code></pre>
      </div>
    </div>
  )
}

function SessionRouterDemo(): WriterNode {
  return (
    <section class="demo-effect-panel" data-session-router-demo="same-session-dispatch">
      <p class="muted animation-note">
        Dynamic handler dispatch is scoped by session id. Any same-session surface can call the bypass link, while the server rejects foreign-session calls and applies a per-handler debounce guard before the island refresh.
      </p>
      <Partial path="/report/advanced/session-router">
        <SessionRouterContent />
      </Partial>
    </section>
  )
}

type SchedulerTask = {
  id: string
  lane: string
  owner: string
  status: string
  priority: number
  revision: number
}

type SchedulerAuditRow = {
  id: number
  action: string
  changed: string
  lane: string
  mode: string
}

function createSchedulerTasks(): SchedulerTask[] {
  const lanes = ['ingest', 'render', 'persist', 'notify']
  const owners = ['api', 'html', 'island', 'native']
  return Array.from({ length: 36 }, (_, index) => ({
    id: `job-${String(index + 1).padStart(2, '0')}`,
    lane: lanes[index % lanes.length],
    owner: owners[index % owners.length],
    status: index % 5 === 0 ? 'blocked' : index % 3 === 0 ? 'running' : 'queued',
    priority: (index * 7) % 100,
    revision: 0,
  }))
}

function taskRowWriter(task: SchedulerTask): WriterNode {
  return (
    <div class="tree-scheduler-row" data-tree-task={task.id} data-key={task.id}>
      <code>{task.id}</code>
      <strong>{task.owner}:{task.lane}</strong>
      <Pill bad={task.status === 'blocked'}>{task.status}</Pill>
      <span>{task.priority}</span>
      <span>r{task.revision}</span>
    </div>
  )
}

function createSchedulerBuilder(): TreeBuilder<SchedulerTask> {
  return new TreeBuilder(createSchedulerTasks(), { leafSize: 6, build: task => taskRowWriter(task) })
}

function TreeSchedulerContent(): WriterNode {
  const [laneValue, setLaneValue] = useQueryValue('treeLane', 'all', { trigger: true })
  const scheduler = useStore({ mode: 'balanced', ticks: 0, window: { start: 0, size: 12 }, changed: [] as number[] })
  const builderState = useValue<TreeBuilder<SchedulerTask>>(() => createSchedulerBuilder())
  const audit = useValue<SchedulerAuditRow[]>([])
  const builder = builderState.value
  const lane = ['all', 'ingest', 'render', 'persist', 'notify'].includes(String(laneValue)) ? String(laneValue) : 'all'
  const tasks = builder.items
  const visibleTasks = lane === 'all' ? tasks : tasks.filter(task => task.lane === lane)
  const statusCounts = tasks.reduce((acc, task) => {
    acc[task.status] = (acc[task.status] || 0) + 1
    return acc
  }, {} as Record<string, number>)
  const addAudit = (action: string, changed: number[]) => {
    const rows = Array.isArray(audit.value) ? audit.value : []
    audit.value = [{
      id: rows.length + 1,
      action,
      changed: changed.map(index => builder.get(index)?.id).filter(Boolean).join(', '),
      lane,
      mode: scheduler.mode,
    }, ...rows].slice(0, 8)
  }
  const advanceBatch = async () => {
    scheduler.ticks += 1
    scheduler.mode = scheduler.mode === 'balanced' ? 'burst' : scheduler.mode === 'burst' ? 'cooldown' : 'balanced'
    scheduler.window.start = (scheduler.window.start + 3) % Math.max(1, builder.length - scheduler.window.size)
    const changed = builder.batch(draft => {
      for (let offset = 0; offset < 6; offset++) {
        const index = (scheduler.window.start + offset * 3) % draft.length
        const task = draft[index]
        task.revision += 1
        task.priority = (task.priority + 11 + offset) % 100
        task.status = task.status === 'queued' ? 'running' : task.status === 'running' ? 'done' : 'queued'
      }
    })
    scheduler.changed = changed
    addAudit('batch-proxy-mutation', changed)
  }
  const moveCritical = async () => {
    const from = tasks.findIndex(task => task.status === 'blocked')
    if (from > 0) {
      builder.move(from, 0)
      scheduler.changed = Array.from({ length: from + 1 }, (_, index) => index)
      addAudit('tree-move-critical', scheduler.changed)
    }
  }
  const appendTask = async () => {
    builder.push({
      id: `job-${String(builder.length + 1).padStart(2, '0')}`,
      lane: lane === 'all' ? 'ingest' : lane,
      owner: 'server',
      status: 'queued',
      priority: 42,
      revision: 0,
    })
    scheduler.changed = [builder.length - 1]
    addAudit('append-server-task', scheduler.changed)
  }
  const columns: ColumnDef<SchedulerAuditRow>[] = [
    { key: 'id', label: '#', width: '54px', sortable: true, align: 'right', summary: rows => `${rows.length} mutations` },
    { key: 'action', label: 'Action', width: '160px', sortable: true, filterable: true },
    { key: 'lane', label: 'Lane', width: '90px', sortable: true, render: value => <Pill>{value}</Pill> },
    { key: 'mode', label: 'Mode', width: '100px', sortable: true },
    { key: 'changed', label: 'Changed leaves/items', minWidth: '260px', render: value => <code>{value}</code> },
  ]
  return (
    <div class="tree-scheduler-console" data-tree-scheduler="tree-builder-store">
      <ScriptVar name="treeSchedulerModel">
        <jsonobj>
          <jsonprop name="lane" value={lane} />
          <jsonprop name="mode" value={scheduler.mode} />
          <jsonprop name="ticks" value={scheduler.ticks} />
          <jsonprop name="tasks" value={builder.length} />
          <jsonprop name="changed" value={scheduler.changed.join(',')} />
        </jsonobj>
      </ScriptVar>
      <div class="tree-scheduler-toolbar">
        {['all', 'ingest', 'render', 'persist', 'notify'].map(item => (
          <button type="button" class={item === lane ? 'active' : ''} onClick={() => setLaneValue(item)}>{item}</button>
        ))}
        <button type="button" data-tree-scheduler-batch onClick={advanceBatch}>Batch mutate leaves</button>
        <button type="button" data-tree-scheduler-move onClick={moveCritical}>Move blocked first</button>
        <button type="button" data-tree-scheduler-append onClick={appendTask}>Append server task</button>
      </div>
      <div class="tree-scheduler-grid">
        <div class="tree-scheduler-card"><span>Tasks</span><strong data-tree-scheduler-count>{builder.length}</strong></div>
        <div class="tree-scheduler-card"><span>Mode</span><strong data-tree-scheduler-mode>{scheduler.mode}</strong></div>
        <div class="tree-scheduler-card"><span>Ticks</span><strong data-tree-scheduler-ticks>{scheduler.ticks}</strong></div>
        <div class="tree-scheduler-card"><span>Changed</span><strong data-tree-scheduler-changed>{scheduler.changed.join(',') || 'none'}</strong></div>
      </div>
      <div class="tree-scheduler-layout">
        <div>
          <div class="tree-scheduler-list">
            {lane === 'all' ? builder.render() : visibleTasks.map(task => taskRowWriter(task))}
          </div>
          <p class="muted animation-note">queued {statusCounts.queued || 0} · running {statusCounts.running || 0} · blocked {statusCounts.blocked || 0} · done {statusCounts.done || 0}</p>
        </div>
        <div>
          <DataGrid
            columns={columns}
            data={audit.value}
            rowKey="id"
            queryKey="treeSchedulerAudit"
            pageSize={5}
            title="Tree Mutation Audit"
            islandPath="/report/advanced/tree-scheduler/grid"
            density="compact"
            bordered
            striped
            toolbar
            summaryRow
            tableLayout="fixed"
          />
          <pre><code>{JSON.stringify({ lane, scheduler, statusCounts, audit: audit.value }, null, 2)}</code></pre>
        </div>
      </div>
    </div>
  )
}

function TreeSchedulerDemo(): WriterNode {
  return (
    <section class="demo-effect-panel" data-tree-scheduler-demo="tree-builder-store">
      <p class="muted animation-note">
        A server-owned work queue uses TreeBuilder edge nodes for large-row rendering and useStore for nested scheduler state. Batch mutations update selected leaves while the island and audit grid refresh through the same runtime path.
      </p>
      <Partial path="/report/advanced/tree-scheduler">
        <TreeSchedulerContent />
      </Partial>
    </section>
  )
}

function DetailModalDemoContent({ row, detail }: { row: ResultRow; detail?: DetailRow }): WriterNode {
  const probe = row.responseProbe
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
        Probe: {probe ? <seq><code>{probe.statusCode}</code> <code>{probe.expectedKind}</code> <code>{probe.contentType}</code> body <code>{fmtBytes(probe.bodyBytes)}</code> strict <code>{probe.contractHash}</code> semantic <code>{probe.semanticContractHash}</code></seq> : '-'}
      </p>
      <h3>Runtime / Category Features</h3>
      {featureNotes.length ? <ul class="feature-list">{featureNotes.map(item => <li>{item}</li>)}</ul> : <p class="muted">No feature notes recorded.</p>}
    </div>
  )
}

function diverseDetailModalRows(report: BenchmarkReportData): ResultRow[] {
  const sorted = report.results
    .slice()
    .sort((a, b) => b.requestsPerSec - a.requestsPerSec)
  const selected: ResultRow[] = []
  const frameworks = new Set<string>()
  const ids = new Set<string>()
  for (const row of sorted) {
    if (frameworks.has(row.framework)) continue
    selected.push(row)
    frameworks.add(row.framework)
    ids.add(getBenchmarkResultId(row))
    if (selected.length >= 6) return selected
  }
  for (const row of sorted) {
    const id = getBenchmarkResultId(row)
    if (ids.has(id)) continue
    selected.push(row)
    ids.add(id)
    if (selected.length >= 6) break
  }
  return selected
}

function DetailModalDemo({ report }: { report: BenchmarkReportData }): WriterNode {
  const [modal, setModal] = useQueryValue('demoDetail', new DetailModalQuery(), { trigger: true })
  const rows = diverseDetailModalRows(report)
    .map(row => ({
      row,
      id: getBenchmarkResultId(row),
      detail: getBenchmarkDetailPageData(report, getBenchmarkResultId(row))?.detail,
    }))
  const selected = modal.id ? getBenchmarkDetailPageData(report, modal.id) : null
  const openDetail = async (id: string) => {
    setModal(new DetailModalQuery(id))
  }
  const closeDetail = async () => {
    setModal(null)
  }
  return (
    <section class="demo-effect-panel" data-detail-modal-demo="query-draggable-modal">
      <p class="muted animation-note">
        Detail opens are server events. Query state only controls which result is open; drag position is client-owned and persists through localStorage via the Modal model.
      </p>
      <div class="modal-state-grid">
        <div class="modal-state-card"><span>Open state</span><strong>query: demoDetail</strong></div>
        <div class="modal-state-card"><span>Drag state</span><strong>localStorage: demoModalPos</strong></div>
        <div class="modal-state-card"><span>Transport</span><strong>sidecar partial refresh</strong></div>
      </div>
      <ul class="demo-result-list">
        {rows.map(item => (
          <li class="demo-result-row" data-result-id={item.id}>
            <strong>{frameworkLabel(item.row.framework)}</strong>
            <span>{item.row.category}</span>
            <span>{fmt(item.row.requestsPerSec)} req/s</span>
            <button type="button" onClick={() => openDetail(item.id)}>Open detail</button>
          </li>
        ))}
      </ul>
      <Modal
        title="Benchmark Result Detail"
        open={Boolean(selected)}
        closeQueryParam="demoDetail"
        onClose={closeDetail}
        draggable
        dragPersist="localStorage"
        dragStorageKey="demoModalPos"
        size="xl"
        maxWidth="1120px"
        className="benchmark-detail-modal"
      >
        {selected
          ? <seq>
            <div class="detail-header">
              <FrameworkPill name={selected.row.framework} />
              <Pill>{selected.row.category}</Pill>
              <Pill>{selected.row.route}</Pill>
            </div>
            <DetailModalDemoContent row={selected.row} detail={selected.detail} />
          </seq>
          : null}
      </Modal>
    </section>
  )
}

function DetailModalPerformanceGraph(): WriterNode {
  const rows = [
    { label: 'Standalone detail page', value: 44, text: 'route' },
    { label: 'Report partial open', value: 79, text: 'partial' },
    { label: 'Query-restored state', value: 87, text: 'shareable' },
    { label: 'Draggable position', value: 91, text: 'persisted' },
  ]
  const max = Math.max(...rows.map(row => row.value), 1)
  return (
    <section class="demo-performance-graph">
      {rows.map(row => (
        <div class="demo-performance-row">
          <span>{row.label}</span>
          <div class="demo-performance-track"><i style={`width:${Math.max(8, Math.round((row.value / max) * 100))}%`} /></div>
          <strong>{row.text}</strong>
        </div>
      ))}
    </section>
  )
}

function DemoCodeBlock({ snippet }: { snippet: DetailRow['snippets'][number] }): WriterNode {
  return <section class="demo-code-layout" data-demo-code="stdui-codeblock"><h2>Key Code</h2><CodeBlock snippet={snippet} /></section>
}

function AdvancedDemoPair({ title, summary, effect, snippet }: {
  title: string
  summary: string
  effect: WriterNode
  snippet: DetailRow['snippets'][number]
}): WriterNode {
  return (
    <section class="advanced-demo-pair">
      <div class="advanced-demo-effect">
        <h3>{title}</h3>
        <p class="muted animation-note">{summary}</p>
        {effect}
      </div>
      <div class="advanced-demo-code">
        <h3>TSX model</h3>
        <CodeBlock snippet={snippet} />
      </div>
    </section>
  )
}

function snippetFor(file: string, label: string, code: string): DetailRow['snippets'][number] {
  return {
    file,
    label,
    lineStart: 1,
    lineEnd: code.split('\n').length,
    code,
  }
}

function AdvancedDemoPage({ report, page, moveListMerge }: { report: BenchmarkReportData; page: BenchmarkReportPageDef; moveListMerge: any }): WriterNode {
  return (
    <section class="advanced-demo-page">
      <ReportNotice page={page} />
      <div class="advanced-demo-intro">
        <h3>One Page Feature Showcase</h3>
        <p class="muted">
          Each row keeps the live server-rendered effect on the left and the exact TSX model on the right. No tab switching is needed; the page demonstrates partial islands, DataGrid state, query models, script data bridges, stable island paths, CDN-friendly state modes, caller-side server functions, reverse client-function channels, cookie/query/client persistence patches, event/API calls, draggable modals, dynamic callback descriptors, operations-console orchestration, and server event handlers together.
        </p>
      </div>
      <div class="advanced-demo-grid">
        <AdvancedDemoPair
          title="Settlement Workbench"
          summary="A backend settlement function is reused by a server event handler and by a client-side caller that awaits the server function at the call site."
          effect={<SettlementWorkbenchDemo />}
          snippet={snippetFor('src/demo-snippets/settlement-workbench.tsx', 'Caller-side server function workbench', SETTLEMENT_WORKBENCH_DEMO_CODE)}
        />
        <AdvancedDemoPair
          title="Multipart Upload Handler"
          summary="A pre-parsed multipart request is read with useMultipart, then a client caller awaits an anonymous server-function handle generated by the runtime."
          effect={<MultipartUploadDemo />}
          snippet={snippetFor('src/demo-snippets/multipart-upload.tsx', 'useMultipart upload handler', MULTIPART_UPLOAD_DEMO_CODE)}
        />
        <AdvancedDemoPair
          title="Reverse Channel Console"
          summary="A server-callable client function is mounted as a component-scoped connection and invoked through the sidecar registry from a server event."
          effect={<ReverseChannelDemo />}
          snippet={snippetFor('src/demo-snippets/reverse-channel.tsx', 'Server-to-client reverse channel', REVERSE_CHANNEL_DEMO_CODE)}
        />
        <AdvancedDemoPair
          title="Persistence Control Plane"
          summary="One event patches query params, cookies, localStorage-backed client state, and an island DataGrid so persistence transports are exercised together."
          effect={<PersistenceControlDemo />}
          snippet={snippetFor('src/demo-snippets/persistence-control.tsx', 'Cookie/query/client persistence control', PERSISTENCE_CONTROL_DEMO_CODE)}
        />
        <AdvancedDemoPair
          title="Channel Lease Control Plane"
          summary="Hook-owned logical channel leases map topic subscriptions onto shared or fastest transport slots, exposing the registry contract a browser, native, or embedded runtime adapter can implement."
          effect={<ChannelLeaseControlDemo />}
          snippet={snippetFor('src/demo-snippets/channel-lease-control.tsx', 'Channel lease registry control plane', CHANNEL_LEASE_DEMO_CODE)}
        />
        <AdvancedDemoPair
          title="Same-Session Event Router"
          summary="Dynamic handler endpoints are scoped to a session, can be called from another surface in that session, and carry debounce plus automatic foreign-session rejection."
          effect={<SessionRouterDemo />}
          snippet={snippetFor('src/demo-snippets/session-router.tsx', 'Same-session dynamic event router', SESSION_ROUTER_DEMO_CODE)}
        />
        <AdvancedDemoPair
          title="Tree Scheduler Workbench"
          summary="A server-owned work queue uses TreeBuilder edge nodes, proxy batch mutation, nested useStore state, ScriptVar export, and a DataGrid audit island in one app surface."
          effect={<TreeSchedulerDemo />}
          snippet={snippetFor('src/demo-snippets/tree-scheduler.tsx', 'TreeBuilder scheduler workbench', TREE_SCHEDULER_DEMO_CODE)}
        />
        <AdvancedDemoPair
          title="Runtime Operations Console"
          summary="A heavier app surface combines query state, server events, derived benchmark risk analysis, ScriptVar export, incident logs, and a nested STDUI DataGrid island."
          effect={<OperationsConsoleDemo report={report} />}
          snippet={snippetFor('src/demo-snippets/operations-console.tsx', 'Runtime operations console', OPERATIONS_CONSOLE_DEMO_CODE)}
        />
        <AdvancedDemoPair
          title="Partial Patch Animation"
          summary="Server handlers mutate query-backed order state. A nested Partial patch reuses keyed DOM nodes and applies the custom patch merge animation."
          effect={<AnimationBoard moveListMerge={moveListMerge} />}
          snippet={snippetFor('src/demo-snippets/patch-animation.tsx', 'Patch animation Partial', ANIMATION_DEMO_CODE)}
        />
        <AdvancedDemoPair
          title="STDUI DataGrid Island"
          summary="Sort, filter, paging, toolbar state, cell selection, fixed columns, merged cells, summaries, and expansion all refresh through sidecar query patches."
          effect={<ContractGridDemo report={report} />}
          snippet={snippetFor('src/demo-snippets/contract-grid.tsx', 'Contract DataGrid island', CONTRACT_GRID_DEMO_CODE)}
        />
        <AdvancedDemoPair
          title="Contract Inspector"
          summary="A query-backed model selects one contract row and the server re-renders exact-body, strict-contract, and semantic-contract panels."
          effect={<ContractInspectorDemo report={report} />}
          snippet={snippetFor('src/demo-snippets/contract-inspector.tsx', 'Contract inspector island', CONTRACT_INSPECTOR_DEMO_CODE)}
        />
        <AdvancedDemoPair
          title="Scenario Explorer"
          summary="One server-side selection drives metrics, a nested DataGrid island, and route summaries from the same report data model."
          effect={<ScenarioExplorerDemo report={report} />}
          snippet={snippetFor('src/demo-snippets/scenario-explorer.tsx', 'Benchmark scenario explorer', SCENARIO_EXPLORER_DEMO_CODE)}
        />
        <AdvancedDemoPair
          title="Cross-Network Callback Transfer"
          summary="One server TSX model mixes JSON response output, HTML island rendering, hooks, and a dynamic callback URL registered through the sidecar registry."
          effect={<CallbackTransferDemo />}
          snippet={snippetFor('src/demo-snippets/callback-transfer.tsx', 'Cross-network callback transfer', CALLBACK_TRANSFER_DEMO_CODE)}
        />
        <AdvancedDemoPair
          title="Script Data Bridge"
          summary="A hook-backed server model is emitted through stdlib ScriptVar and consumed by a scoped script object without hand-written global plumbing."
          effect={<ScriptDataBridgeDemo />}
          snippet={snippetFor('src/demo-snippets/script-bridge.tsx', 'ScriptVar and scoped script bridge', SCRIPT_BRIDGE_DEMO_CODE)}
        />
        <AdvancedDemoPair
          title="Stable Island Path Contract"
          summary="The Partial path is a stable runtime responder URL key. State changes through query patches while the island identity stays fixed."
          effect={<IslandPathContractDemo />}
          snippet={snippetFor('src/demo-snippets/island-path.tsx', 'Stable Partial island path', ISLAND_PATH_DEMO_CODE)}
        />
        <AdvancedDemoPair
          title="CDN-Friendly State Modes"
          summary="Pure hash state stays in the browser and survives refresh without changing request/cache keys. Common client values opt into transport only when the hook declares them."
          effect={<StateModeDemo />}
          snippet={snippetFor('src/demo-snippets/state-modes.tsx', 'Pure hash state and common client value', STATE_MODE_DEMO_CODE)}
        />
        <AdvancedDemoPair
          title="Event Handler Calls API Counter"
          summary="A server event handler calls an API-like function that increments hook state and returns JSON, while the page remains CDN-friendly until interaction."
          effect={<EventApiCounterDemo />}
          snippet={snippetFor('src/demo-snippets/event-api-counter.tsx', 'Event handler calls API function', EVENT_API_COUNTER_DEMO_CODE)}
        />
        <AdvancedDemoPair
          title="Draggable Detail Modal"
          summary="A server event opens a result detail modal. Query state controls open/close; drag position is client-owned and persists through localStorage."
          effect={<DetailModalDemo report={report} />}
          snippet={snippetFor('src/demo-snippets/detail-modal.tsx', 'Detail modal query model', DETAIL_MODAL_DEMO_CODE)}
        />
      </div>
    </section>
  )
}

function AnimationDemoTabs({ moveListMerge }: { moveListMerge: any }): WriterNode {
  const codeSnippet: DetailRow['snippets'][number] = {
    file: 'src/demo-snippets/patch-animation.tsx',
    label: 'Patch animation Partial',
    lineStart: 1,
    lineEnd: ANIMATION_DEMO_CODE.split('\n').length,
    code: ANIMATION_DEMO_CODE,
  }
  return (
    <Tabs
      queryParam="patchDemoTab"
      islandPath="/report/demos/patch-animation/tabs"
      items={[
        { label: 'Effect', content: <AnimationBoard moveListMerge={moveListMerge} /> },
        { label: 'CodeBlock', content: <DemoCodeBlock snippet={codeSnippet} /> },
        { label: 'Performance Graph', content: <AnimationPerformanceGraph /> },
      ]}
    />
  )
}

function ContractGridDemoTabs({ report }: { report: BenchmarkReportData }): WriterNode {
  const codeSnippet: DetailRow['snippets'][number] = {
    file: 'src/demo-snippets/contract-grid.tsx',
    label: 'Contract DataGrid island',
    lineStart: 1,
    lineEnd: CONTRACT_GRID_DEMO_CODE.split('\n').length,
    code: CONTRACT_GRID_DEMO_CODE,
  }
  return (
    <Tabs
      queryParam="contractGridDemoTab"
      islandPath="/report/demos/contract-grid/tabs"
      items={[
        { label: 'Effect', content: <ContractGridDemo report={report} /> },
        { label: 'CodeBlock', content: <DemoCodeBlock snippet={codeSnippet} /> },
        { label: 'Performance Graph', content: <ContractGridPerformanceGraph /> },
      ]}
    />
  )
}

function ContractInspectorDemoTabs({ report }: { report: BenchmarkReportData }): WriterNode {
  const codeSnippet: DetailRow['snippets'][number] = {
    file: 'src/demo-snippets/contract-inspector.tsx',
    label: 'Response contract inspector',
    lineStart: 1,
    lineEnd: CONTRACT_INSPECTOR_DEMO_CODE.split('\n').length,
    code: CONTRACT_INSPECTOR_DEMO_CODE,
  }
  return (
    <Tabs
      queryParam="contractInspectorDemoTab"
      islandPath="/report/demos/contract-inspector/tabs"
      items={[
        { label: 'Effect', content: <ContractInspectorDemo report={report} /> },
        { label: 'CodeBlock', content: <DemoCodeBlock snippet={codeSnippet} /> },
        { label: 'Performance Graph', content: <ContractInspectorPerformanceGraph /> },
      ]}
    />
  )
}

function DetailModalDemoTabs({ report }: { report: BenchmarkReportData }): WriterNode {
  const codeSnippet: DetailRow['snippets'][number] = {
    file: 'src/demo-snippets/detail-modal.tsx',
    label: 'Query-backed draggable detail modal',
    lineStart: 1,
    lineEnd: DETAIL_MODAL_DEMO_CODE.split('\n').length,
    code: DETAIL_MODAL_DEMO_CODE,
  }
  return (
    <Tabs
      queryParam="detailModalDemoTab"
      islandPath="/report/demos/detail-modal/tabs"
      items={[
        { label: 'Effect', content: <DetailModalDemo report={report} /> },
        { label: 'CodeBlock', content: <DemoCodeBlock snippet={codeSnippet} /> },
        { label: 'Performance Graph', content: <DetailModalPerformanceGraph /> },
      ]}
    />
  )
}

function ScenarioExplorerDemoTabs({ report }: { report: BenchmarkReportData }): WriterNode {
  const codeSnippet: DetailRow['snippets'][number] = {
    file: 'src/demo-snippets/scenario-explorer.tsx',
    label: 'Benchmark scenario explorer',
    lineStart: 1,
    lineEnd: SCENARIO_EXPLORER_DEMO_CODE.split('\n').length,
    code: SCENARIO_EXPLORER_DEMO_CODE,
  }
  return (
    <Tabs
      queryParam="scenarioExplorerDemoTab"
      islandPath="/report/demos/scenario-explorer/tabs"
      items={[
        { label: 'Effect', content: <ScenarioExplorerDemo report={report} /> },
        { label: 'CodeBlock', content: <DemoCodeBlock snippet={codeSnippet} /> },
        { label: 'Performance Graph', content: <ScenarioExplorerPerformanceGraph /> },
      ]}
    />
  )
}

function CallbackTransferDemoTabs(): WriterNode {
  const codeSnippet: DetailRow['snippets'][number] = {
    file: 'src/demo-snippets/callback-transfer.tsx',
    label: 'Cross-network callback transfer',
    lineStart: 1,
    lineEnd: CALLBACK_TRANSFER_DEMO_CODE.split('\n').length,
    code: CALLBACK_TRANSFER_DEMO_CODE,
  }
  return (
    <Tabs
      queryParam="callbackTransferDemoTab"
      islandPath="/report/demos/callback-transfer/tabs"
      items={[
        { label: 'Effect', content: <CallbackTransferDemo /> },
        { label: 'CodeBlock', content: <DemoCodeBlock snippet={codeSnippet} /> },
        { label: 'Performance Graph', content: <CallbackTransferPerformanceGraph /> },
      ]}
    />
  )
}

function AnimationDemoPage({ report, page, moveListMerge }: { report: BenchmarkReportData; page: BenchmarkReportPageDef; moveListMerge: any }): WriterNode {
  return (
    <seq>
      <ReportNotice page={page} />
      <section class="demo-catalog">
        <Tabs
          queryParam="benchmarkDemo"
          islandPath="/report/demos/catalog"
          items={[
            { label: 'Patch Animation', content: <AnimationDemoTabs moveListMerge={moveListMerge} /> },
            { label: 'Contract DataGrid', content: <ContractGridDemoTabs report={report} /> },
            { label: 'Detail Modal', content: <DetailModalDemoTabs report={report} /> },
            { label: 'Contract Inspector', content: <ContractInspectorDemoTabs report={report} /> },
            { label: 'Scenario Explorer', content: <ScenarioExplorerDemoTabs report={report} /> },
            { label: 'Callback Transfer', content: <CallbackTransferDemoTabs /> },
          ]}
        />
      </section>
    </seq>
  )
}

function PageBody({ report, page, moveListMerge }: { report: BenchmarkReportData; page: BenchmarkReportPageDef; moveListMerge: any }): WriterNode {
  if (page.kind === 'results') return <ResultPage report={report} page={page} />
  if (page.kind === 'runtime') return <RuntimeComparePage report={report} page={page} />
  if (page.kind === 'native') return <NativeRuntimePage report={report} page={page} />
  if (page.kind === 'advanced') return <AdvancedDemoPage report={report} page={page} moveListMerge={moveListMerge} />
  if (page.kind === 'animation') return <AnimationDemoPage report={report} page={page} moveListMerge={moveListMerge} />
  if (page.kind === 'implementation') return <ImplementationPage report={report} page={page} />
  if (page.kind === 'contracts') return <ContractsPage report={report} page={page} />
  return <ResultPage report={report} page={getBenchmarkReportPage('api')} />
}

function ReportHeader({ report, jsonUrl }: { report: BenchmarkReportData; jsonUrl: string }): WriterNode {
  return (
    <header>
      <h1>Server Reactor Heavy Client Dashboard</h1>
      <div class="meta">
        This benchmark website is written and rendered by the Server Reactor standard runtime. Generated {report.generatedAt}; data <code>{jsonUrl}</code>.
      </div>
    </header>
  )
}

function ReportSurface({ report, defaultPage, moveListMerge }: {
  report: BenchmarkReportData
  defaultPage: ReportPageId
  moveListMerge: any
}): WriterNode {
  const req = useRequest()
  const routePath = req.headers['x-reactor-route'] || req.headers['X-Reactor-Route'] || ''
  const routeDefaultPage = routePath ? getBenchmarkReportPageForPath(routePath).id : defaultPage
  const [activePageValue, setActivePageQuery] = useQueryValue('page', routeDefaultPage, { trigger: true })
  const page = getBenchmarkReportPage(String(activePageValue))
  const onSelectPage = async (targetPage: ReportPageId) => {
    const selection = selectBenchmarkReportPage({ page: targetPage })
    setActivePageQuery(selection.page)
  }

  return (
    <seq>
      <ReportNavPartial activePage={page.id} onSelectPage={onSelectPage} />
      <main>
        <PageHeading page={page} />
        <PageBody report={report} page={page} moveListMerge={moveListMerge} />
      </main>
    </seq>
  )
}

export function BenchmarkReportPage({ report, jsonUrl, page: pageId = 'api' }: {
  report: BenchmarkReportData
  jsonUrl: string
  page?: ReportPageId
}): WriterNode {
  const css = useCSS(`${STDUI_CSS}\n${REPORT_STYLE}`, { global: true })
  const renderer = useRendererInfo()
  const moveListMerge = usePatchMoveMerge()
  const requestedPage = getBenchmarkReportPage(pageId)

  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <link rel="icon" href="data:," />
        <title>Server Reactor Heavy Client Dashboard</title>
        {css.style}
      </head>
      <body>
        <ReportHeader report={report} jsonUrl={jsonUrl} />
        <Partial path="/report/__content" replace>
          <ReportSurface report={report} defaultPage={requestedPage.id} moveListMerge={moveListMerge} />
        </Partial>
        {getSidecarScript()}
        {getClientFnScriptHtml(renderer.centerId)}
      </body>
    </html>
  )
}

export function BenchmarkResultDetailPage({ report, jsonUrl, data }: {
  report: BenchmarkReportData
  jsonUrl: string
  data: DetailPageData
}): WriterNode {
  const css = useCSS(`${STDUI_CSS}\n${REPORT_STYLE}`, { global: true })
  const row = data.row
  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <link rel="icon" href="data:," />
        <title>Heavy Client Benchmark — Detail</title>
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
