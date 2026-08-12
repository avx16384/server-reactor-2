/**
 * server-reactor core types — Writer Tree architecture.
 *
 * Components return **writer trees**, not content.
 * A writer tree is an instruction set for how to produce a response.
 *
 * Writer is a **standard interface** — every node implements `write(ctx)`.
 * The executor calls `writer.write(ctx)` and polymorphism handles the rest.
 * No switch-on-kind — new writer types just implement the interface.
 *
 * Core writer classes (in jsx-runtime.ts):
 * - SeqWriter: sequential execution of children (pre/mid/post AOP)
 * - TextWriter: write text content (HTML-escaped)
 * - StreamWriter: write via StreamSource (AsyncIterable, no escaping)
 * - HtmlEleWriter: write an HTML element with tag/attrs/children
 *
 * StreamSource = AsyncIterable<Buffer | string> — standard JS async iteration.
 * Factory functions: file(), url(), buffer(), string(), nodeStream(), observable()
 */

// ── Stream Source Interface ─────────────────────────────────────────────

/**
 * Standard chunk stream source interface.
 * <stream source={...} /> accepts any AsyncIterable<Buffer | string>.
 *
 * Uses AsyncIterator — the standard JS async iteration interface.
 * No Node.js dependency. Just `for await (const chunk of source) { ... }`.
 *
 * Factory functions: file(), url(), buffer(), string(), nodeStream(), observable()
 */

// ── Stream Source Interfaces ───────────────────────────────────────────
//
// IStreamSource — base interface with `async` flag for auto-detection
// ISyncStreamSource — synchronous Iterable (can be consumed in write() without await)
// IAsyncStreamSource — asynchronous AsyncIterable (requires resolveWriterAsync)

/** Base stream source interface — carries the `async` flag for auto-detection */
export interface IStreamSource {
  /** If true, this stream requires async iteration (AsyncIterable).
   *  If false or undefined, the stream is sync (Iterable) and can be
   *  consumed directly in write() without going through resolveWriterAsync. */
  async?: boolean
  /** Whether this stream's content is cacheable */
  cachable?: boolean
}

/** Synchronous stream source — Iterable<Buffer | string>.
 *  Can be consumed in the sync write() path without await. */
export interface ISyncStreamSource extends IStreamSource {
  async: false
  [Symbol.iterator](): Iterator<Buffer | string>
}

/** Asynchronous stream source — AsyncIterable<Buffer | string>.
 *  Requires resolveWriterAsync to consume. */
export interface IAsyncStreamSource extends IStreamSource {
  async: true
  [Symbol.asyncIterator](): AsyncIterator<Buffer | string>
}

/** Union type — either sync or async stream source */
export type StreamSource = ISyncStreamSource | IAsyncStreamSource | AsyncIterable<Buffer | string>

/** Type guard: is this a sync stream source? */
export function isSyncStreamSource(src: any): src is ISyncStreamSource {
  return src && typeof src === 'object' && src.async === false && typeof src[Symbol.iterator] === 'function'
}

/** Type guard: is this an async stream source? */
export function isAsyncStreamSource(src: any): src is IAsyncStreamSource {
  if (src && typeof src === 'object' && src.async === true) return true
  // Legacy AsyncIterable without async flag — treat as async
  if (src && typeof src[Symbol.asyncIterator] === 'function') return true
  return false
}

/** Create a sync StreamSource from a Buffer. */
export function buffer(buf: Buffer): ISyncStreamSource {
  return {
    async: false,
    [Symbol.iterator]() {
      let done = false
      return { next() { if (done) return { value: undefined, done: true } as any; done = true; return { value: buf, done: false } } }
    },
  }
}

/** Create a sync StreamSource from a string. */
export function string(content: string): ISyncStreamSource {
  return {
    async: false,
    [Symbol.iterator]() {
      let done = false
      return { next() { if (done) return { value: undefined, done: true } as any; done = true; return { value: content, done: false } } }
    },
  }
}

/** Create an async StreamSource from a file path. */
export function file(path: string, opts?: { encoding?: BufferEncoding; chunkSize?: number }): IAsyncStreamSource {
  const encoding = opts?.encoding
  const chunkSize = opts?.chunkSize
  return {
    async: true,
    [Symbol.asyncIterator]() {
      const fs = require('fs') as typeof import('fs')
      const stream = fs.createReadStream(path, { encoding, highWaterMark: chunkSize })
      return (stream as any)[Symbol.asyncIterator]()
    },
  }
}

/** Create an async StreamSource from a URL. Streams response chunks. */
export function url(href: string, opts?: { init?: RequestInit }): IAsyncStreamSource {
  const init = opts?.init
  return {
    async: true,
    async *[Symbol.asyncIterator]() {
      const res = await fetch(href, init)
      if (!res.ok || !res.body) return
      const reader = (res.body as any).getReader()
      for (;;) {
        const { done, value } = await reader.read()
        if (done) return
        yield Buffer.from(value)
      }
    },
  }
}

/** Adapt a Node.js Readable stream into an async StreamSource. */
export function nodeStream(readable: import('stream').Readable): IAsyncStreamSource {
  return {
    async: true,
    [Symbol.asyncIterator]() {
      return (readable as any)[Symbol.asyncIterator]()
    },
  }
}

/** Adapt an RxJS Observable<Buffer> into an async StreamSource. */
export function observable(obs: { subscribe: (observer: { next: (v: any) => void; error: (e: any) => void; complete: () => void }) => { unsubscribe: () => void } }): IAsyncStreamSource {
  return {
    async: true,
    async *[Symbol.asyncIterator]() {
      const chunks: (Buffer | string)[] = []
      let error: any = null
      let done = false
      let resolve: (() => void) | null = null

      const sub = obs.subscribe({
        next: (v: any) => {
          chunks.push(Buffer.isBuffer(v) ? v : Buffer.from(v))
          if (resolve) { resolve(); resolve = null }
        },
        error: (e: any) => {
          error = e
          if (resolve) { resolve(); resolve = null }
        },
        complete: () => {
          done = true
          if (resolve) { resolve(); resolve = null }
        },
      })

      try {
        while (!done && !error) {
          if (chunks.length === 0) {
            await new Promise<void>((r) => { resolve = r })
          }
          while (chunks.length > 0) yield chunks.shift()!
        }
        if (error) throw error
      } finally {
        sub.unsubscribe()
      }
    },
  }
}

// ── Dynamic Component Source ───────────────────────────────────────────
//
// ComponentSource describes how to lazily load a component module.
// The component JS is NOT loaded at JSX construction time — it's loaded
// only when the renderer calls the writer (lazy evaluation).
// If you don't use <dynamic>, there's zero overhead.

/** Component source — describes how to lazily load a component module.
 *  The load() method is called only when the renderer needs the component,
 *  not when the JSX tree is built. This means unused dynamic components
 *  never trigger a require() call. */
export interface ComponentSource {
  /** Unique identifier for this source (used for caching) */
  id: string
  /** Load the component function — called lazily at render time.
   *  Returns the default export or the module itself if it's a function. */
  load(): ReactorComponent<any, any> | Promise<ReactorComponent<any, any>>
}

/** Create a ComponentSource from a file path (lazy require).
 *  The file is NOT loaded until the renderer calls load(). */
export function fromFile(filePath: string): ComponentSource {
  let cached: ReactorComponent<any, any> | undefined
  return {
    id: `file:${filePath}`,
    load(): ReactorComponent<any, any> {
      if (cached) return cached
      const mod = require(filePath)
      cached = mod.default || mod
      return cached!
    },
  }
}

/** Create a ComponentSource from a Node module name (lazy require).
 *  The module is NOT loaded until the renderer calls load(). */
export function fromModule(moduleName: string): ComponentSource {
  let cached: ReactorComponent<any, any> | undefined
  return {
    id: `module:${moduleName}`,
    load(): ReactorComponent<any, any> {
      if (cached) return cached
      const mod = require(moduleName)
      cached = mod.default || mod
      return cached!
    },
  }
}

/** Create a ComponentSource from an already-loaded component function.
 *  No lazy loading — the component is already in memory.
 *  Useful for dynamic dispatch patterns where the component is resolved
 *  at JSX build time but you still want the <dynamic> interface. */
export function fromComponent(comp: ReactorComponent<any, any>, id?: string): ComponentSource {
  return {
    id: id || `comp:${(comp as any).displayName || comp.name || 'anonymous'}`,
    load() { return comp },
  }
}

// ── Request Unpack Object ──────────────────────────────────────────────

/** The request object passed to top-level reactor components. */
export interface RequestUnpack {
  method: string
  url: string
  path: string
  query: Record<string, string>
  headers: Record<string, string>
  params: Record<string, string>
  body?: any
}

// ── Transport Type ────────────────────────────────────────────────────

/**
 * Transport layer that carried the current request.
 *
 * - 'http' — standard HTTP request/response cycle
 * - 'ws'   — WebSocket frame emulating HTTP request/response
 *
 * Components can use useTransport() to branch logic, or use the
 * SimpleRequest/SimpleResponse shim for transport-agnostic code.
 */
export type TransportType = 'http' | 'ws'

// ── Simple Request/Response Shim ─────────────────────────────────────

/**
 * Transport-agnostic request interface.
 * Works identically over HTTP or WS — no transport-specific details.
 *
 * Use this when you don't need HTTP-specific features (cookies, etc.).
 * Components using SimpleRequest can run on any transport without changes.
 */
export interface SimpleRequest {
  method: string
  path: string
  query: Record<string, string>
  params: Record<string, string>
  body?: any
}

/**
 * Transport-agnostic response interface.
 * The renderer handles transport-specific serialization.
 *
 * On HTTP: writes to the HTTP response.
 * On WS:  sends as a JSON frame back on the WebSocket.
 */
export interface SimpleResponse {
  /** HTTP-like status code (200, 404, etc.) — informational on WS */
  status?: number
  /** Response headers — only meaningful on HTTP, silently ignored on WS */
  headers?: Record<string, string>
  /** Response body — works on all transports */
  body?: any
}

// ── Server Events ──────────────────────────────────────────────────────

export interface ServerEvent {
  type: string
  timestamp: number
  source: string
  data: any
}

export interface ConnectionEvent extends ServerEvent {
  type: 'connection:open' | 'connection:close'
  data: { connectionId: string; remoteAddress?: string }
}

export interface PacketEvent extends ServerEvent {
  type: 'packet:data' | 'packet:end'
  data: { connectionId: string; chunk: Buffer; encoding?: string }
}

export interface RequestEvent extends ServerEvent {
  type: 'request:http'
  data: RequestUnpack
}

/** WS-emulated HTTP request — same shape as RequestEvent but over WebSocket */
export interface WsRequestEvent extends ServerEvent {
  type: 'request:ws'
  data: RequestUnpack
}

// ── Channel Abstraction ────────────────────────────────────────────────

/**
 * ChannelPort — generic bidirectional message port interface.
 * Abstracts any transport (WebSocket, TCP, QUIC, etc.) into a
 * common send/receive/close contract.
 *
 * Each channel type (ws, tcp, quic) provides a ChannelPort adapter
 * and channel-specific hooks. The core createChannelSession works
 * with any ChannelPort implementation.
 */
export interface ChannelPort {
  /** Send a message through the channel */
  send(message: string | Buffer): void
  /** Close the channel */
  close(): void
  /** Register message handler */
  onMessage(handler: (message: string | Buffer) => void): void
  /** Register close handler */
  onClose(handler: () => void): void
  /** Optional: register error handler */
  onError?(handler: (error: Error) => void): void
}

/**
 * ChannelInfo — metadata about the channel connection.
 * Each channel type extends this with its own fields.
 */
export interface ChannelInfo {
  /** Channel type identifier (e.g. 'ws', 'tcp', 'quic') */
  channelType: string
  /** Unique connection identifier */
  connectionId: string
  /** Channel-type-specific metadata */
  meta?: Record<string, any>
}

/** Channel open event */
export interface ChannelOpenEvent extends ServerEvent {
  type: 'channel:open'
  data: ChannelInfo
}

/** Channel message event */
export interface ChannelMessageEvent extends ServerEvent {
  type: 'channel:message'
  data: { connectionId: string; message: string | Buffer; channelType: string }
}

/** Channel close event */
export interface ChannelCloseEvent extends ServerEvent {
  type: 'channel:close'
  data: { connectionId: string; channelType: string; reason?: string }
}

export type AnyServerEvent = ConnectionEvent | PacketEvent | RequestEvent | WsRequestEvent | ChannelOpenEvent | ChannelMessageEvent | ChannelCloseEvent | ServerEvent

// ── Writer Context ─────────────────────────────────────────────────────

/** HTTP-style response metadata carried by hooks/writers during execution. */
export interface ResponseInfo {
  status?: number
  headers?: Record<string, string | string[]>
  contentType?: string
}

/** Context passed through the writer tree during execution. */
export interface WriterContext {
  request?: RequestUnpack
  /** Render mode propagated from the registered root writer. */
  renderMode?: RenderMode
  /** True when the registered root writer is executing in direct mode. */
  isDirect?: boolean
  /** ReactorCenter id propagated through writer execution. */
  centerId?: string
  /** Mutable response metadata. useResponse() and <ensure-response> update this bag. */
  response?: ResponseInfo
  /** Sidecar registry — propagated from the root HookContext so child DynamicWriter components can register handlers */
  sidecar?: import('./sidecar.js').SidecarRegistry
  /** Partial URL — propagated from the root HookContext for partial refresh */
  partialUrl?: string
}

// ── Standard Writer Interface ─────────────────────────────────────────

/**
 * WriterImpl — the rendering behavior for a writer node.
 *
 * Each node in the writer tree has an `impl` field referencing a WriterImpl.
 * The impl knows HOW to render. The node itself is just a lightweight placeholder
 * holding data (tag, attrs, children, etc.).
 *
 * The renderer calls `impl.write(node, ctx)` to produce output.
 * Template functions are generated by the renderer from impl + node data.
 */
export interface WriterImpl {
  /** Discriminant for type narrowing. */
  readonly kind: string
  /** Produce string output. `node` is the placeholder holding data for this impl. */
  write(node: WriterNode, ctx: WriterContext): string
  /** Produce structured output — json is set for JsonWriter roots or dispatch-routed JSON. */
  execute(node: WriterNode, ctx: WriterContext): { html: string; json?: any }
  /** Optional: flatten nested elements into parts array (for HtmlEleWriter impl). */
  writeHtmlTo?(node: WriterNode, ctx: WriterContext, parts: string[]): void
}

/**
 * Template function — generated by the renderer for cacheable subtrees.
 * Receives a Map of slot values and returns the rendered HTML string.
 * For fully static subtrees, the map is empty and it returns a constant.
 */
export type TemplateFn = (slots: string[]) => string

/**
 * Writer — lightweight placeholder node in the writer tree.
 *
 * Nodes hold data only (no rendering behavior).
 * The `impl` field references a WriterImpl that knows how to render this node.
 * The renderer calls `node.impl.write(node, ctx)` when needed.
 *
 * Cache fields (_dirty, _templateFn) are managed by the renderer.
 */
export interface Writer {
  /** Discriminant for type narrowing. */
  readonly kind: string
  /** Optional key for reconciliation. */
  key?: string | number
  /** Reference to the real writer implementation (the behavior). */
  impl: WriterImpl
  /** L1 cache: whether this node changed vs previous dispatch. */
  _dirty?: boolean
  /** If true, this subtree is an API response (JSON). Renderer skips reconciliation + cache building. */
  _isApi?: boolean
  /** L2 cache: renderer-generated template function for this subtree. */
  _templateFn?: TemplateFn | null
  /** Backward compat: produce string output. Delegates to impl.write(this, ctx). */
  write(ctx: WriterContext): string
  /** Backward compat: produce structured output. Delegates to impl.execute(this, ctx). */
  execute(ctx: WriterContext): { html: string; json?: any }
}

/** A writer tree (or null/false for no output). */
export type WriterNode = Writer | null | false

// ── Glob Matching ──────────────────────────────────────────────────────

/**
 * Match a path against a glob pattern.
 * Supports:
 *   *  matches a single path segment
 *   >  matches all remaining segments (prefix glob)
 *   ** matches everything
 *
 * Examples:
 *   globMatch("/api/time", "/api/*")     → true
 *   globMatch("/api/a/b", "/api/>")      → true
 *   globMatch("/about", "/about")        → true
 *   globMatch("/api/time", "/about")      → false
 */
export function globMatch(path: string, pattern: string): boolean {
  if (pattern === '**' || pattern === undefined || pattern === '') return true
  if (pattern === path) return true

  const pathParts = path.split('/').filter(Boolean)
  const patParts = pattern.split('/').filter(Boolean)

  let pi = 0
  let pp = 0

  while (pi < patParts.length && pp < pathParts.length) {
    const seg = patParts[pi]
    if (seg === '>') return true
    if (seg === '**') return true
    if (seg === '*') {
      pi++
      pp++
      continue
    }
    if (seg !== pathParts[pp]) return false
    pi++
    pp++
  }

  return pi === patParts.length && pp === pathParts.length
}

// ── HTML Helpers (shared between writer implementations) ───────────────

const SELF_CLOSING_TAGS = new Set([
  'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input',
  'link', 'meta', 'param', 'source', 'track', 'wbr',
])

export function isSelfClosing(tag: string): boolean {
  return SELF_CLOSING_TAGS.has(tag)
}

const _ESCAPE_RE = /[&<>"']/g
const _ESCAPE_MAP: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
}
const _DANGEROUS = /[&<>"']/

export function escapeHtml(str: string): string {
  // Fast path: most strings have no special characters
  if (!_DANGEROUS.test(str)) return str
  return str.replace(_ESCAPE_RE, ch => _ESCAPE_MAP[ch])
}

export function camelToKebab(str: string): string {
  return str.replace(/([a-z])([A-Z])/g, '$1-$2').toLowerCase()
}

export function renderAttrs(attrs: Record<string, any>): string {
  if (!attrs) return ''
  let result = ''
  for (const key in attrs) {
    if (!Object.prototype.hasOwnProperty.call(attrs, key)) continue
    const value = attrs[key]
    if (value === null || value === undefined || value === false) continue
    if (key === 'children' || key === 'key' || key === 'dangerouslySetInnerHTML') continue
    // Skip on* function values (React-style event handlers)
    // But allow on* string values (inline JS from sidecar event handlers)
    if (key.charCodeAt(0) === 111 && key.charCodeAt(1) === 110) {
      if (typeof value === 'function') continue
      // Skip ClientFunction objects (handled by extractEventHandlers)
      if (value && typeof value === 'object' && (value as any).__clientFn === true) continue
      // String value = inline JS (e.g. onclick="__rc('h_0')" or onclick="cf_0()")
      // Fall through to render as attribute
    }

    const attrName = key === 'className' ? 'class' : key === 'charSet' ? 'charset' : key === 'htmlFor' ? 'for' : key

    if (value === true) {
      result += ` ${attrName}`
    } else if (attrName === 'style' && typeof value === 'object') {
      const styleStr = Object.entries(value)
        .map(([k, v]) => `${camelToKebab(k)}: ${v}`)
        .join('; ')
      result += ` style="${escapeHtml(styleStr)}"`
    } else if (typeof value === 'object') {
      result += ` ${attrName}="${escapeHtml(JSON.stringify(value))}"`
    } else {
      result += ` ${attrName}="${escapeHtml(String(value))}"`
    }
  }

  return result
}

// ── Reactor Component ──────────────────────────────────────────────────

/**
 * A reactor component function.
 * Receives props (request unpack object or parent-passed props),
 * returns a Writer tree.
 */
export type ReactorComponent<P = any, R = any> = (props: P) => WriterNode | Promise<WriterNode>

// ── Hook Context ───────────────────────────────────────────────────────

export interface HookContext {
  event: AnyServerEvent | null
  hookIndex: number
  stateSlots: any[]
  effects: Array<(() => void | (() => void)) | null>
  cleanups: Array<(() => void) | null>
  memos: Map<string, { value: any; deps: any[] }>
  refs: Map<string, { current: any }>
  /** Provider stack — list of ProviderInfo from <provider> ancestors, closest last */
  providers: import('./jsx-runtime.js').ProviderInfo[]
  /** Set by useMutableState.markDirty() — signals cache invalidation without copy */
  dirty: boolean
  /** Render mode of the current instance — cached tree mode or direct mode. */
  renderMode?: RenderMode
  /** If true, this component writes its WriterNode directly without patch/cache. */
  isDirect?: boolean
  /** Sidecar registry for server event handlers (onClick → auto-gen URL + inline JS) */
  sidecar?: import('./sidecar.js').SidecarRegistry
  /** Center ID — identifies which ReactorCenter this context belongs to */
  centerId?: string
  /** Unique session tree id that owns dynamic handlers registered in this context. */
  sessionId?: string
  /** Parent session id for session-aware tree lookup. */
  parentSessionId?: string
  /** Named values owned by this session context. */
  sessionValues?: Map<string, { value: any }>
  /** Transport that carried the current request — 'http' or 'ws' */
  transport?: TransportType
  /** Partial refresh URL — set when rendering inside a <Partial>/<island> boundary.
   *  When set, useAction handlers generate __rc('h_N', args, partialUrl) so the
   *  client-side __rc() fetches the island URL and applies the fragment instead
   *  of doing a full reload. */
  partialUrl?: string
  /** Mutable response metadata for the current request. */
  response?: ResponseInfo
  /** Query params changed by query-trigger hooks during a server event. */
  queryPatch?: Record<string, string | null>
  /** Cookies changed by cookie-trigger hooks during a server event. */
  cookiePatch?: Record<string, string | null>
  /** Client value refs created during this render, ordered by hook slot. Used by no-plugin client() closure lowering. */
  clientValueRefs?: Array<{ slot: number; ref: any }>
  /** Source text for the component currently executing in this context. Used only by no-plugin client() lowering. */
  componentSource?: string
}

// ── Reactor Instance ───────────────────────────────────────────────────

export interface ReactorInstance {
  id: string
  component: ReactorComponent<any, any>
  context: HookContext
  writer: WriterNode
  eventTypes: string[]
  active: boolean
  /** If true, component is guaranteed sync (no IO, no async). Enables fast-path dispatch. */
  sync?: boolean
  /** Render mode — cached reuses prior writer tree/cache; direct reruns component and writer for every request. */
  renderMode?: RenderMode
  /** Interned event type set — O(1) u32 symbol matching instead of O(n) string scan. */
  _eventSymSet?: import('./sym.js').EventSymSet
  /** Interceptor function — if set, called instead of component during dispatch. Returns WriterNode or null (fall through). */
  interceptor?: (event: AnyServerEvent) => WriterNode | Promise<WriterNode> | null
}

/** Render mode for reactor instances. */
export enum RenderMode {
  /** Writer tree + reconciliation + L2/L3 cache. Best for deep trees, high-frequency endpoints, and live/shared UI. */
  Cached = 'cached',
  /** Full JSX/hooks runtime. Every request reruns the component and writer; no prior tree/cache is reused. */
  Direct = 'direct',
}

// ── Reactor Center ─────────────────────────────────────────────────────

export interface ReactorCenter {
  id: string
  register(eventTypes: string[], component: ReactorComponent<any, any>, opts?: ReactorRegisterOptions): ReactorInstance
  /** Register a sync-only component (no IO, no async). Enables dispatchSync fast path. */
  registerSync(eventTypes: string[], component: ReactorComponent<any, any>, opts?: Omit<ReactorRegisterOptions, 'sync'>): ReactorInstance
  /** Compatibility alias for register(..., { mode: 'direct' }): rerun component + writer every request, no patch/cache reuse. */
  registerDirect(eventTypes: string[], component: ReactorComponent<any, any>, opts?: Omit<ReactorRegisterOptions, 'renderMode' | 'mode'>): ReactorInstance
  /**
   * Generic extension point: register an interceptor that runs before normal component dispatch.
   * If the interceptor returns a WriterNode (or Promise<WriterNode>), that result is used directly
   * and the normal component is skipped. Returning null lets the normal dispatch proceed.
   * Used by extension packages (e.g. server-reactor-mix-html-streaming's registerDirect).
   */
  registerInterceptor(eventTypes: string[], interceptor: (event: AnyServerEvent) => WriterNode | Promise<WriterNode> | null): ReactorInstance
  unregister(instance: ReactorInstance): void
  dispatch(event: AnyServerEvent): WriterNode[] | Promise<WriterNode[]>
  /** Sync-only dispatch — throws if any matching instance is async. Zero Promise overhead. */
  dispatchSync(event: AnyServerEvent): WriterNode[]
  getInstance(id: string): ReactorInstance | undefined
  shutdown(): void
}

/** Options for reactor registration. */
export interface ReactorRegisterOptions {
  /** If true, component is guaranteed sync (no IO, no async). */
  sync?: boolean
  /** Render mode — cached tree mode by default, or direct mode. */
  renderMode?: RenderMode
  /** Alias for renderMode for call sites that prefer plain option names. */
  mode?: RenderMode | 'cached' | 'direct'
}

// ── Renderer Cache Interfaces ──────────────────────────────────────────

/**
 * Sync renderer cache — used by the two-level cache system for L2 merged strings.
 * Default implementation: in-memory Map.
 * Can be replaced with LRU, etc.
 */
export interface RendererCache {
  /** Get a cached value by key. Returns undefined if not found. */
  get(key: string): string | undefined
  /** Set a cached value. */
  set(key: string, value: string): void
  /** Delete a cached value. */
  del(key: string): void
  /** Check if a key exists. */
  has(key: string): boolean
  /** Clear all cached values. */
  clear(): void
}

/**
 * Async renderer cache — for distributed caching (Redis, etc.).
 * Default implementation: in-memory Map (same as sync, but with async API).
 * Can be replaced with Redis, Memcached, etc.
 */
export interface AsyncRendererCache {
  /** Get a cached value by key. Returns undefined if not found. */
  get(key: string): Promise<string | undefined>
  /** Set a cached value with optional TTL in seconds. */
  set(key: string, value: string, ttl?: number): Promise<void>
  /** Delete a cached value. */
  del(key: string): Promise<void>
  /** Check if a key exists. */
  has(key: string): Promise<boolean>
  /** Clear all cached values. */
  clear(): Promise<void>
}

/** Default in-memory sync renderer cache */
export class InMemoryRendererCache implements RendererCache {
  private _map = new Map<string, string>()
  get(key: string) { return this._map.get(key) }
  set(key: string, value: string) { this._map.set(key, value) }
  del(key: string) { this._map.delete(key) }
  has(key: string) { return this._map.has(key) }
  clear() { this._map.clear() }
}

/** Default in-memory async renderer cache */
export class InMemoryAsyncRendererCache implements AsyncRendererCache {
  private _map = new Map<string, string>()
  async get(key: string) { return this._map.get(key) }
  async set(key: string, value: string, _ttl?: number) { this._map.set(key, value) }
  async del(key: string) { this._map.delete(key) }
  async has(key: string) { return this._map.has(key) }
  async clear() { this._map.clear() }
}
