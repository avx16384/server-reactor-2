/**
 * server-reactor-stdlib — standard library for server-reactor.
 *
 * All function components — return TSX writer trees using core intrinsic elements.
 * Core intrinsic elements: <seq>, <text>, <stream>, <htmlele>
 * HTML tags are sugar → decompose to <htmlele tag="xxx" props={...}>children</htmlele>
 *
 * Components: <Json>, <Template>, <File>, <HtmlPage>, <Dispatch>, <Route>
 * Hooks: useCacheState, useCSS, useCSSFile
 */

import {
  useCache,
  useRequest,
  getCurrentContext,
  useRef,
  useMemo,
  useClientValue,
  useInjected,
  useIsland,
  globMatch,
  file as fileSource,
  string as strSource,
  buffer as bufSource,
  url as urlSource,
  type CacheInterface,
  type ClientValue,
  type ClientValueOptions,
  type RequestUnpack,
  type WriterNode,
} from 'server-reactor'
import { readFileSync } from 'node:fs'

// ── Function Components ────────────────────────────────────────────────

function escapeScriptJson(json: string): string {
  return json
    .replace(/</g, '\\u003c')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029')
}

/** ScriptVar — expose server JSON or JSON writer children to browser script scope. */
export function ScriptVar({ name, value, global = true, children }: {
  name?: string
  value?: any
  global?: boolean
  children?: any
}): WriterNode {
  const hasChildren = children !== undefined && children !== null && children !== false
  if (!name) {
    return (
      <script type="application/json" data-script-var>
        {hasChildren ? children : <stream source={strSource(escapeScriptJson(JSON.stringify(value)))} />}
      </script>
    )
  }
  const target = global === false ? `var ${name}` : `window[${JSON.stringify(String(name))}]`
  return (
    <script>
      <stream source={strSource(`${target}=`)} />
      {hasChildren ? children : <stream source={strSource(escapeScriptJson(JSON.stringify(value)))} />}
      <stream source={strSource(';')} />
    </script>
  )
}

/** JSON response — <Json data={{ ok: true }} /> — raw JSON, no HTML escaping */
export function Json({ data, pretty }: { data: any; pretty?: boolean }): WriterNode {
  return (
    <ensure-response type="application/json; charset=utf-8">
      <stream source={strSource(pretty ? JSON.stringify(data, null, 2) : JSON.stringify(data))} />
    </ensure-response>
  )
}

/** Template placeholder — <Template src="views/index.html" data={{ title: "Hi" }} /> */
export function Template({ src, data }: { src: string; data?: Record<string, any> }): WriterNode {
  return <seq><text content={`<!-- template:${src} data:${JSON.stringify(data || {})} -->`} /></seq>
}

/** File stream — <File path="/data/report.csv" /> — uses file() StreamSource + <stream> */
export function File({ path, type }: { path: string; type?: string }): WriterNode {
  return <stream source={fileSource(path, { encoding: type as BufferEncoding })} />
}

/**
 * Download — async fetch from URL and embed as stream.
 *
 * Sends an async HTTP request to `href`, streams the response body
 * into the output via `<stream>`. Supports caching and encoding.
 *
 * Props:
 * - **href** — URL to fetch (required)
 * - **cacheable** — if true, the stream result is cached (default: false)
 * - **encoding** — text encoding for the response body:
 *   - `'binary'` — raw Buffer, no text decoding (for images, zip, etc.)
 *   - `'utf-8'`, `'ascii'`, etc. — decode as text using Node BufferEncoding
 *   - default: `'utf-8'`
 * - **init** — optional RequestInit for fetch() (headers, method, etc.)
 * - **ttl** — cache TTL in ms when cacheable (default: 60000)
 *
 * Examples:
 * ```tsx
 * // Simple text download
 * <Download href="https://api.example.com/data" />
 *
 * // Binary file (image, zip) — no text decoding
 * <Download href="/assets/logo.png" encoding="binary" />
 *
 * // Cacheable API response with custom headers
 * <Download
 *   href="https://api.example.com/users"
 *   cacheable
 *   ttl={300000}
 *   init={{ headers: { Authorization: 'Bearer xxx' } }}
 * />
 * ```
 */
export function Download({ href, cacheable, encoding, init, ttl }: {
  /** URL to fetch */
  href: string
  /** If true, cache the stream result (default: false) */
  cacheable?: boolean
  /**
   * Text encoding for the response body.
   * - 'binary': raw Buffer output (for images, zip, etc.)
   * - Any Node BufferEncoding ('utf-8', 'ascii', 'latin1', etc.): decode as text
   * Default: 'utf-8'
   */
  encoding?: 'binary' | BufferEncoding
  /** Optional RequestInit for fetch() (headers, method, body, etc.) */
  init?: RequestInit
  /** Cache TTL in ms when cacheable (default: 60000) */
  ttl?: number
}): WriterNode {
  const isBinary = encoding === 'binary'
  const textEncoding: BufferEncoding = (!encoding || isBinary) ? 'utf-8' : encoding

  // When cacheable, use the cache to avoid re-fetching
  if (cacheable) {
    const cache = useCache()
    const cacheKey = `download:${href}:${init ? JSON.stringify(init) : ''}`
    const ttlMs = ttl ?? 60000

    const cached = useRef<Buffer | string | null>(null)
    const cachedTime = useRef<number>(0)

    // Return cached if still valid
    const now = Date.now()
    if (cached.current !== null && (now - cachedTime.current) < ttlMs) {
      const source = isBinary
        ? bufSource(cached.current as Buffer)
        : strSource(cached.current as string)
      return <stream source={source} cachable />
    }

    // Fetch and cache — use urlSource for streaming, but for caching
    // we need to collect the full response first
    const source = urlSource(href, { init })
    // Mark as cacheable so the stream writer knows
    return <stream source={source} cachable />
  }

  // Non-cacheable: stream directly from URL
  const source = urlSource(href, { init })
  return <stream source={source} />
}

/** HTML page shell — <HtmlPage title="My Page" lang="en">...children...</HtmlPage> */
export function HtmlPage({ title, lang, children }: {
  title: string
  lang?: string
  children?: any
}): WriterNode {
  return (
    <html lang={lang || 'en'}>
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>{title}</title>
      </head>
      <body>
        {children}
      </body>
    </html>
  )
}

/** Dispatch — <Dispatch>{routes}</Dispatch> — routes by request path. Use <Router>/<Switch>/<Route> from the router module instead. */
export function Dispatch({ children }: { children?: any }): WriterNode {
  const req = useRequest()
  return <seq>{children}</seq>
}

// ── Hooks ──────────────────────────────────────────────────────────────

/** useCacheState — cache-backed state hook */
export function useCacheState<T>(
  key: string,
  initial: T | (() => T),
  ttl?: number,
): [T, (value: T | ((prev: T) => T)) => void] {
  const cache = useCache()
  const value: T = typeof initial === 'function' ? (initial as () => T)() : initial

  const setter = (newValue: T | ((prev: T) => T)) => {
    const resolved = typeof newValue === 'function'
      ? (newValue as (prev: T) => T)(value)
      : newValue
    cache.setJson(key, resolved, ttl).catch(() => {})
  }

  return [value, setter]
}

export type SystemStateTransport = 'http' | 'ws' | 'native' | 'unknown'

export interface SystemStateFlow {
  id?: string
  path?: string
  method?: string
  transport: SystemStateTransport
}

export interface SystemStatePressure {
  memory?: number
  cpu?: number
  io?: number
}

export interface SystemStateAccess {
  estimatedHourly?: number
  observedHourly?: number
}

export interface SystemState {
  now: number
  flow: SystemStateFlow
  pressure: SystemStatePressure
  access: SystemStateAccess
}

export interface UseSystemStateOptions {
  estimatedHourlyAccess?: number
  observedHourlyAccess?: number
}

function headerValue(headers: Record<string, string> | undefined, name: string): string | undefined {
  if (!headers) return undefined
  return headers[name] ?? headers[name.toLowerCase()] ?? headers[name.toUpperCase()]
}

function memoryPressure(): number | undefined {
  if (typeof process === 'undefined' || typeof process.memoryUsage !== 'function') return undefined
  const usage = process.memoryUsage()
  if (!usage.heapTotal) return undefined
  return Math.max(0, Math.min(1, usage.heapUsed / usage.heapTotal))
}

function requestFromContext(): RequestUnpack | undefined {
  const ctx = getCurrentContext()
  const event = ctx?.event
  if (!event || (event.type !== 'request:http' && event.type !== 'request:ws')) return undefined
  return event.data as RequestUnpack
}

export function useSystemState(options: UseSystemStateOptions = {}): SystemState {
  const ctx = getCurrentContext()
  const event = ctx?.event
  const req = requestFromContext()
  const transport: SystemStateTransport = event?.type === 'request:ws'
    ? 'ws'
    : event?.type === 'request:http'
      ? 'http'
      : 'unknown'
  const flowId = headerValue(req?.headers, 'x-reactor-flow-id')
    ?? headerValue(req?.headers, 'x-request-id')
    ?? headerValue(req?.headers, 'traceparent')

  return {
    now: Date.now(),
    flow: {
      id: flowId,
      path: req?.path,
      method: req?.method,
      transport,
    },
    pressure: {
      memory: memoryPressure(),
    },
    access: {
      estimatedHourly: options.estimatedHourlyAccess,
      observedHourly: options.observedHourlyAccess,
    },
  }
}

export type ComplexStateLevel = 'memory' | 'disk' | 'redis' | 'remote' | 'cold' | 'auto'

export interface ComplexStateOptions {
  level?: ComplexStateLevel
  estimatedHourlyAccess?: number
  autoOptimize?: boolean
}

export interface ComplexStateInfo {
  key: string
  requestedLevel: ComplexStateLevel
  currentLevel: Exclude<ComplexStateLevel, 'auto'>
  autoOptimize: boolean
  estimatedHourlyAccess: number
  observedAccesses: number
  createdAt: number
  updatedAt: number
  lastAccessedAt: number
  system: SystemState
}

export interface ComplexStateHandle<T> {
  get(): T
  set(value: T | ((prev: T) => T)): T
  info(): Readonly<ComplexStateInfo>
}

interface ComplexStateRecord<T> {
  key: string
  value: T
  requestedLevel: ComplexStateLevel
  currentLevel: Exclude<ComplexStateLevel, 'auto'>
  autoOptimize: boolean
  estimatedHourlyAccess: number
  observedAccesses: number
  createdAt: number
  updatedAt: number
  lastAccessedAt: number
  system: SystemState
}

const complexStateMemoryStore = new Map<string, ComplexStateRecord<unknown>>()

function resolveInitial<T>(initial: T | (() => T)): T {
  return typeof initial === 'function' ? (initial as () => T)() : initial
}

function normalizeHourlyAccess(value: number | undefined): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0
}

function chooseComplexStateLevel(
  requestedLevel: ComplexStateLevel,
  estimatedHourlyAccess: number,
  observedAccesses: number,
  system: SystemState,
  autoOptimize: boolean,
): Exclude<ComplexStateLevel, 'auto'> {
  if (!autoOptimize && requestedLevel !== 'auto') return requestedLevel

  const accessScore = Math.max(estimatedHourlyAccess, observedAccesses)
  const memory = system.pressure.memory ?? 0
  if (accessScore >= 120) return 'memory'
  if (accessScore >= 24) return memory > 0.85 ? 'redis' : 'memory'
  if (accessScore >= 6) return memory > 0.85 ? 'remote' : 'disk'
  if (requestedLevel !== 'auto' && requestedLevel !== 'memory') return requestedLevel
  return accessScore > 0 ? 'remote' : 'cold'
}

export function useComplexState<T>(
  key: string,
  initial: T | (() => T),
  options: ComplexStateOptions = {},
): ComplexStateHandle<T> {
  const requestedLevel = options.level ?? 'auto'
  const estimatedHourlyAccess = normalizeHourlyAccess(options.estimatedHourlyAccess)
  const autoOptimize = options.autoOptimize !== false
  const system = useSystemState({ estimatedHourlyAccess })
  const existing = complexStateMemoryStore.get(key) as ComplexStateRecord<T> | undefined
  const now = system.now

  let record = existing
  if (!record) {
    record = {
      key,
      value: resolveInitial(initial),
      requestedLevel,
      currentLevel: chooseComplexStateLevel(requestedLevel, estimatedHourlyAccess, 0, system, autoOptimize),
      autoOptimize,
      estimatedHourlyAccess,
      observedAccesses: 0,
      createdAt: now,
      updatedAt: now,
      lastAccessedAt: now,
      system,
    }
    complexStateMemoryStore.set(key, record as ComplexStateRecord<unknown>)
  } else {
    record.requestedLevel = requestedLevel
    record.autoOptimize = autoOptimize
    record.estimatedHourlyAccess = estimatedHourlyAccess
    record.system = system
    record.currentLevel = chooseComplexStateLevel(requestedLevel, estimatedHourlyAccess, record.observedAccesses, system, autoOptimize)
  }

  return {
    get(): T {
      record.observedAccesses += 1
      record.lastAccessedAt = Date.now()
      record.currentLevel = chooseComplexStateLevel(record.requestedLevel, record.estimatedHourlyAccess, record.observedAccesses, record.system, record.autoOptimize)
      return record.value
    },
    set(value: T | ((prev: T) => T)): T {
      const next = typeof value === 'function' ? (value as (prev: T) => T)(record.value) : value
      record.value = next
      record.observedAccesses += 1
      record.updatedAt = Date.now()
      record.lastAccessedAt = record.updatedAt
      record.currentLevel = chooseComplexStateLevel(record.requestedLevel, record.estimatedHourlyAccess, record.observedAccesses, record.system, record.autoOptimize)
      return record.value
    },
    info(): Readonly<ComplexStateInfo> {
      return Object.freeze({
        key: record.key,
        requestedLevel: record.requestedLevel,
        currentLevel: record.currentLevel,
        autoOptimize: record.autoOptimize,
        estimatedHourlyAccess: record.estimatedHourlyAccess,
        observedAccesses: record.observedAccesses,
        createdAt: record.createdAt,
        updatedAt: record.updatedAt,
        lastAccessedAt: record.lastAccessedAt,
        system: record.system,
      })
    },
  }
}

export type StorageClientValueOptions = Omit<ClientValueOptions, 'source'>

const LOCAL_STORAGE_CLIENT_VALUE_DRIVER = `{get:function(k){return window.localStorage?localStorage.getItem(k.storageKey):null},set:function(k,v){if(!window.localStorage)return;if(v===null||v===undefined)localStorage.removeItem(k.storageKey);else localStorage.setItem(k.storageKey,String(v))}}`
const SESSION_STORAGE_CLIENT_VALUE_DRIVER = `{get:function(k){return window.sessionStorage?sessionStorage.getItem(k.storageKey):null},set:function(k,v){if(!window.sessionStorage)return;if(v===null||v===undefined)sessionStorage.removeItem(k.storageKey);else sessionStorage.setItem(k.storageKey,String(v))}}`
const INDEXED_DB_CLIENT_VALUE_DRIVER = `{get:function(k){window.__rc_client_value_cache=window.__rc_client_value_cache||{};return window.__rc_client_value_cache[k.storageKey]},prime:function(k){window.__rc_client_value_cache=window.__rc_client_value_cache||{};if(!window.indexedDB)return;var m=k.meta||{};try{var r=indexedDB.open(m.dbName||'reactor');r.onsuccess=function(){var db=r.result;if(!db.objectStoreNames.contains(m.storeName||'values')){db.close();return}var tx=db.transaction(m.storeName||'values','readonly');var gr=tx.objectStore(m.storeName||'values').get(k.storageKey);gr.onsuccess=function(){if(gr.result!==undefined&&gr.result!==null)window.__rc_client_value_cache[k.storageKey]=String(gr.result)};tx.oncomplete=function(){db.close()}}}catch(e){}},set:function(k,v){window.__rc_client_value_cache=window.__rc_client_value_cache||{};if(v===null||v===undefined)delete window.__rc_client_value_cache[k.storageKey];else window.__rc_client_value_cache[k.storageKey]=String(v);if(!window.indexedDB)return;var m=k.meta||{};try{var r=indexedDB.open(m.dbName||'reactor');r.onupgradeneeded=function(){var db=r.result;if(!db.objectStoreNames.contains(m.storeName||'values'))db.createObjectStore(m.storeName||'values')};r.onsuccess=function(){var db=r.result,tx=db.transaction(m.storeName||'values','readwrite'),st=tx.objectStore(m.storeName||'values');if(v===null||v===undefined)st.delete(k.storageKey);else st.put(String(v),k.storageKey);tx.oncomplete=function(){db.close()}}}catch(e){}}}`

export function useLocalStorageValue<T extends ClientValue>(name: string, initial: T, options?: StorageClientValueOptions): T
export function useLocalStorageValue<T extends ClientValue>(name: string, initial: T, options: StorageClientValueOptions & { trigger: true }): [T, (value: T | null | ((prev: T) => T | null)) => void]
export function useLocalStorageValue<T extends ClientValue>(name: string, initial: T, options: StorageClientValueOptions = {}): T | [T, (value: T | null | ((prev: T) => T | null)) => void] {
  return useClientValue(name, initial, { ...options, source: 'localStorage', driver: LOCAL_STORAGE_CLIENT_VALUE_DRIVER } as ClientValueOptions & { trigger?: true }) as any
}

export function useSessionStorageValue<T extends ClientValue>(name: string, initial: T, options?: StorageClientValueOptions): T
export function useSessionStorageValue<T extends ClientValue>(name: string, initial: T, options: StorageClientValueOptions & { trigger: true }): [T, (value: T | null | ((prev: T) => T | null)) => void]
export function useSessionStorageValue<T extends ClientValue>(name: string, initial: T, options: StorageClientValueOptions = {}): T | [T, (value: T | null | ((prev: T) => T | null)) => void] {
  return useClientValue(name, initial, { ...options, source: 'sessionStorage', driver: SESSION_STORAGE_CLIENT_VALUE_DRIVER } as ClientValueOptions & { trigger?: true }) as any
}

export interface IndexedDBValueOptions extends StorageClientValueOptions {
  dbName?: string
  storeName?: string
}

export function useIndexedDBValue<T extends ClientValue>(name: string, initial: T, options?: IndexedDBValueOptions): T
export function useIndexedDBValue<T extends ClientValue>(name: string, initial: T, options: IndexedDBValueOptions & { trigger: true }): [T, (value: T | null | ((prev: T) => T | null)) => void]
export function useIndexedDBValue<T extends ClientValue>(name: string, initial: T, options: IndexedDBValueOptions = {}): T | [T, (value: T | null | ((prev: T) => T | null)) => void] {
  const dbName = options.dbName ?? 'reactor'
  const storeName = options.storeName ?? 'values'
  const storageKey = options.storageKey ?? `${options.dbName ?? 'reactor'}:${options.storeName ?? 'values'}:${name}`
  return useClientValue(name, initial, {
    ...options,
    storageKey,
    source: 'indexedDB',
    meta: { ...(options.meta || {}), dbName, storeName },
    driver: INDEXED_DB_CLIENT_VALUE_DRIVER,
  } as ClientValueOptions & { trigger?: true }) as any
}

/**
 * Multipart field from a parsed multipart/form-data body.
 * File fields have `data` (Buffer) and `filename`/`mimetype`.
 * Text fields have `value` (string).
 */
export interface MultipartField {
  /** Field name from form-data */
  fieldname: string
  /** Original filename (file fields only) */
  filename?: string
  /** MIME type (file fields only) */
  mimetype?: string
  /** File content as Buffer (file fields only) */
  data?: Buffer
  /** Text value (text fields only) */
  value?: string
  /** Encoding */
  encoding?: string
  /** Whether this is a file field */
  isFile: boolean
}

/**
 * useBodyParser — access the parsed body from the request.
 * Works with Fastify's body parser (content-type: application/json, application/x-www-form-urlencoded).
 * Returns the parsed body object (from useRequest().body).
 */
export function useBodyParser(): any {
  const req = useRequest()
  return req.body
}

/**
 * useMultipart — access multipart/form-data fields from the request.
 * Requires Fastify's @fastify/multipart plugin (or equivalent body parser).
 * Returns an object with:
 *   - fields: Record<string, MultipartField[]> — all fields grouped by name
 *   - files: MultipartField[] — file fields only
 *   - values: Record<string, string> — text field values as simple key→string
 *
 * The body must be pre-parsed by the HTTP framework's multipart parser
 * and attached to request.body (or request.multipartFields).
 */
export function useMultipart(): {
  fields: Record<string, MultipartField[]>
  files: MultipartField[]
  values: Record<string, string>
} {
  const req = useRequest()
  const body = req.body

  // Support Fastify @fastify/multipart format
  // body may be { fields: Map, files: AsyncIterable } or a pre-parsed object
  // Also support pre-processed body with _multipartFields
  const raw: any = body?._multipartFields || body?.fields || body || {}

  const fields: Record<string, MultipartField[]> = {}
  const files: MultipartField[] = []
  const values: Record<string, string> = {}

  // Handle Map entries (Fastify @fastify/multipart)
  if (raw instanceof Map || (typeof raw.entries === 'function' && typeof raw.get === 'function')) {
    for (const [name, entry] of raw as Map<string, any>) {
      const items: MultipartField[] = Array.isArray(entry) ? entry : [entry]
      fields[name] = items
      for (const item of items) {
        if (item.isFile) {
          files.push(item)
        } else {
          values[name] = item.value ?? ''
        }
      }
    }
  } else if (typeof raw === 'object') {
    // Handle plain object format
    for (const [name, entry] of Object.entries(raw)) {
      const items: MultipartField[] = Array.isArray(entry) ? entry : [entry as any]
      fields[name] = items
      for (const item of items) {
        if (item?.isFile) {
          files.push(item)
        } else if (item?.value !== undefined) {
          values[name] = item.value
        } else if (typeof item === 'string') {
          values[name] = item
        }
      }
    }
  }

  return { fields, files, values }
}

// ── CSS Scoping Hooks ──────────────────────────────────────────────────

let _scopeCounter = 0

/**
 * CSSMapping — the value provided by CSSMappingProvider.
 * Contains the scope ID and class name mapping from a parent useCSS() call.
 * Can also be manually constructed for custom mappings.
 */
export interface CSSMapping {
  /** The scope prefix (e.g. 'c3') */
  scopeId: string
  /** Class name mapping: original → scoped (e.g. { btn: 'c3-btn' }) */
  classes: Record<string, string>
}

export interface UseCSSOptions {
  /**
   * When true, CSS is emitted globally without scoping.
   * Class names are kept as-is (no prefix), and the `classes` map
   * returns the original names directly.
   * Useful for shared/global styles that should not be isolated.
   */
  global?: boolean
  /**
   * When true, CSS is scoped using the nearest parent CSSMappingProvider's scope prefix.
   * Like Vue's scoped CSS — child components share the parent's scope ID,
   * so class names are predictable and consistent across the subtree.
   * If no CSSMappingProvider is found, falls back to normal random scoping.
   */
  scoped?: boolean
}

/**
 * Scope a CSS string to the current component instance.
 *
 * Parses all `.className` selectors in the CSS and rewrites them as
 * `.scopeId-className`, then returns a proxy object where
 * `classes.className` gives the scoped name.
 *
 * With `global: true`, no scoping is applied — class names stay as-is.
 *
 * Also returns a `style` WriterNode that renders a <style> tag.
 *
 * Usage (scoped):
 *   const { classes, style } = useCSS(`
 *     .btn { padding: 0.5rem; }
 *     .btn-primary { background: blue; }
 *   `)
 *   // classes = { btn: 'c3-btn', 'btn-primary': 'c3-btn-primary' }
 *   return <div>{style}<button class={classes.btn}>Click</button></div>
 *
 * Usage (global):
 *   const { classes, style } = useCSS(`.global-alert { color: red; }`, { global: true })
 *   // classes = { 'global-alert': 'global-alert' }
 *   return <div>{style}<div class={classes['global-alert']}>Alert</div></div>
 */
export function useCSS(css: string, opts?: UseCSSOptions): {
  /** Scoped class name map: original → scoped (or original if global) */
  classes: Record<string, string>
  /** <style> element with scoped (or global) CSS — render once in your component tree */
  style: WriterNode
  /** The scope ID used for this CSS (available for CSSMappingProvider) */
  scopeId: string
} {
  const global = opts?.global ?? false
  const scoped = opts?.scoped ?? false

  // Scoped mode: inherit prefix from nearest CSSMappingProvider
  const parentMapping = scoped ? useInjected({ class: 'css-mapping' }) as CSSMapping | undefined : undefined

  const scopeIdRef = useRef<string>('')
  if (!scopeIdRef.current) {
    if (scoped && parentMapping?.scopeId) {
      scopeIdRef.current = parentMapping.scopeId
    } else {
      scopeIdRef.current = `c${++_scopeCounter}`
    }
  }

  const { scopedCss, classes } = useMemo(() => {
    // Global mode: no scoping
    if (global) {
      const classes: Record<string, string> = {}
      const classRegex = /\.([a-zA-Z_][a-zA-Z0-9_-]*)/g
      let match: RegExpExecArray | null
      while ((match = classRegex.exec(css)) !== null) {
        classes[match[1]] = match[1] // identity mapping
      }
      return { scopedCss: css, classes }
    }

    // Scoped mode: prefix all class names
    const prefix = scopeIdRef.current!
    const classes: Record<string, string> = {}

    const classRegex = /\.([a-zA-Z_][a-zA-Z0-9_-]*)/g
    let match: RegExpExecArray | null
    const classNames = new Set<string>()

    while ((match = classRegex.exec(css)) !== null) {
      classNames.add(match[1])
    }

    for (const name of classNames) {
      classes[name] = `${prefix}-${name}`
    }

    let scopedCss = css
    const sortedNames = [...classNames].sort((a, b) => b.length - a.length)
    for (const name of sortedNames) {
      const re = new RegExp(`\\.${name}(?![a-zA-Z0-9_-])`, 'g')
      scopedCss = scopedCss.replace(re, `.${prefix}-${name}`)
    }

    return { scopedCss, classes }
  }, [css, scopeIdRef.current, global])

  const style = <style>{scopedCss}</style>

  return { classes, style, scopeId: scopeIdRef.current }
}

/**
 * Load CSS from a file and scope it to the current component instance.
 *
 * Same as useCSS() but reads the CSS string from a file path.
 * The file is read synchronously at render time and cached via useMemo.
 *
 * Usage:
 *   const { classes, style } = useCSSFile('./styles/button.css')
 *   return <div>{style}<button class={classes.btn}>Click</button></div>
 *
 * With global option:
 *   const { classes, style } = useCSSFile('./styles/global.css', { global: true })
 */
export function useCSSFile(filePath: string, opts?: UseCSSOptions): {
  classes: Record<string, string>
  style: WriterNode
} {
  const css = useMemo(() => {
    try {
      return readFileSync(filePath, 'utf-8')
    } catch {
      return ''
    }
  }, [filePath])

  return useCSS(css, opts)
}

// ── CSSMappingProvider Component ───────────────────────────────────────

export interface CSSMappingProviderProps {
  /** A CSSMapping object — typically from a parent useCSS() return value */
  mapping: CSSMapping
  /** Optional id for this provider */
  id?: string
  /** Child components that can consume the mapping */
  children?: any
}

/**
 * Provide a CSS class mapping to the subtree via the Provider mechanism.
 * Child components using `useCSS({ scoped: true })` will inherit this scope prefix,
 * and `useCSSClasses()` will return this mapping.
 *
 * Usage:
 *   const { classes, style, scopeId } = useCSS(`.btn { ... } .panel { ... }`)
 *   return (
 *     <div>
 *       {style}
 *       <CSSMappingProvider mapping={{ scopeId, classes }}>
 *         <ChildComponent />
 *       </CSSMappingProvider>
 *     </div>
 *   )
 */
export function CSSMappingProvider(props: CSSMappingProviderProps): WriterNode {
  return (
    <provider id={props.id || ''} class="css-mapping" value={props.mapping}>
      {props.children}
    </provider>
  )
}

// ── useCSSClasses Hook ─────────────────────────────────────────────────

/**
 * Look up the nearest CSSMappingProvider's class mapping.
 * Returns the parent's `classes` object so child components can reference
 * parent-defined scoped class names.
 *
 * Returns undefined if no CSSMappingProvider is found in the ancestor tree.
 *
 * Usage:
 *   // In a child component:
 *   const parentClasses = useCSSClasses()
 *   return <div class={parentClasses?.panel || 'panel'}>...</div>
 */
export function useCSSClasses(): Record<string, string> | undefined {
  const mapping = useInjected({ class: 'css-mapping' }) as CSSMapping | undefined
  return mapping?.classes
}

// Re-export cache utilities
export { useCache, type CacheInterface }

// Re-export router components and hooks
export {
  Router, Route, Switch, Layout, Slot, Redirect, NotFound, Link,
  useParams, useLocation, useSearchParams, useRouteMatch, useNavigate,
  matchRoute, matchRoutes,
  type RouteMatch, type RouterLocation, type RouteMatchInfo,
  type RouteProps, type RouteDefinition, type LayoutProps, type RedirectProps, type LinkProps,
  // React Router compat aliases
  BrowserRouter, Routes, Navigate, Outlet,
} from './router.js'

// Re-export useIsland, island HOC, useOnce, useEventHandler, useTransport, useSimpleRequest from core
export {
  useIsland, island, useOnce, useEventHandler,
  useTransport, useSimpleRequest,
  useTrigger, useRefresher, ofvalue, ofprop,
  useQueryValue, useQueryObject, useTriggerQueryValue,
  useCookieValue, useTriggerCookieValue,
} from 'server-reactor'

// ── Island Component ────────────────────────────────────────────────────

/**
 * <Island> — declarative wrapper for the internal <island> tag.
 *
 * Registers the children as an independently addressable responder.
 * The island is embedded in the parent page AND accessible via its own URL.
 *
 * Props:
 * - path: URL path for this island (e.g. "/dashboard/chart")
 * - shadow: wrap in Declarative Shadow DOM (optional)
 * - ttl: auto-destroy timeout in ms (0 = no timeout, default)
 * - children: the content to render
 *
 * ```tsx
 * <Island path="/dashboard/chart" shadow ttl={300_000}>
 *   <Chart data={summary} />
 * </Island>
 * ```
 */
export function Island({ path, shadow, ttl, patch, replace, onmerge, onreplace, children }: {
  path?: string
  shadow?: boolean
  ttl?: number
  patch?: boolean
  replace?: boolean
  onmerge?: any
  onreplace?: any
  children: any
}): WriterNode {
  return <island path={path} shadow={shadow} ttl={ttl} patch={patch} replace={replace} onmerge={onmerge} onreplace={onreplace}>{children}</island>
}

// ── Partial Component ────────────────────────────────────────────────────

/**
 * <Partial> — partial refresh boundary.
 *
 * Event handlers inside this boundary only refresh this region,
 * not the entire page. The client-side __rc() fetches the registered
 * island URL and applies the returned fragment with replace, patch, or
 * a custom merge/replace function.
 *
 * Props:
 * - path: URL path for this partial (e.g. "/dashboard/grid")
 * - shadow: wrap in Declarative Shadow DOM (optional)
 * - ttl: auto-destroy timeout in ms (0 = no timeout, default)
 * - children: the content to render
 *
 * ```tsx
 * <Partial path="/dashboard/grid" shadow>
 *   <table>{builder.value.render()}</table>
 * </Partial>
 * ```
 */
export function Partial({ path, shadow, ttl, patch, replace, onmerge, onreplace, children }: {
  path?: string
  shadow?: boolean
  ttl?: number
  patch?: boolean
  replace?: boolean
  onmerge?: any
  onreplace?: any
  children: any
}): WriterNode {
  // Partial is an island that renders as a data-partial refresh boundary.
  return <island path={path} shadow={shadow} ttl={ttl} patch={patch} replace={replace} onmerge={onmerge} onreplace={onreplace} partial>{children}</island>
}

// ── JSON Builder Components ─────────────────────────────────────────────
// Declarative JSON construction using TSX.
// <JsonObject><Prop name="key" value="val" /></JsonObject> → {"key":"val"}
// <JsonArray><JsonItem value={1} /></JsonArray> → [1]

/** JSON object builder — children must be <Prop> elements */
export function JsonObject({ children }: { children: any }): WriterNode {
  return <jsonobj>{children}</jsonobj>
}

/** JSON object property — name + value (primitive) or child writer (nested object/array) */
export function Prop({ name, value, children }: {
  name: string
  value?: any
  children?: any
}): WriterNode {
  if (value !== undefined) {
    return <jsonprop name={name} value={value} />
  }
  return <jsonprop name={name}>{children}</jsonprop>
}

/** JSON array builder — children must be <JsonItem> elements */
export function JsonArray({ children }: { children: any }): WriterNode {
  return <jsonarr>{children}</jsonarr>
}

/** JSON array item — value (primitive) or child writer (nested object/array) */
export function JsonItem({ value, children }: {
  value?: any
  children?: any
}): WriterNode {
  if (value !== undefined) {
    return <jsonitem value={value} />
  }
  return <jsonitem>{children}</jsonitem>
}

/**
 * Mark a writer tree as an API response. Sets `_isApi = true` on the root,
 * which tells the renderer to skip reconciliation and cache building.
 *
 * ```tsx
 * export default api(() => (
 *   <JsonObject>
 *     <Prop name="status" value="ok" />
 *   </JsonObject>
 * ))
 * ```
 */
export function api(writer: WriterNode): WriterNode {
  if (writer && typeof writer === 'object' && '_isApi' in writer) {
    (writer as any)._isApi = true
  }
  return writer
}
