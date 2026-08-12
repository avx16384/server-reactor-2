/**
 * Server Event Handlers — transform onClick/onChange/etc. on HTML elements
 * into auto-generated URLs + inline JS that call back to the server.
 *
 * Architecture:
 * - Component writes: <button onClick={() => setValue(x)}>Click</button>
 * - renderAttrs transforms onClick into: onclick="__rc('h_abc123', null)"
 * - The handler 'h_abc123' is registered in the SidecarRegistry
 * - Client-side JS (injected once per page) calls the sidecar transport.
 *   Default is WS request frames for lightweight/high-frequency interaction,
 *   with HTTP POST fallback when no WS bridge is mounted.
 * - Server receives request, looks up handler, runs the callback
 * - The callback mutates state (useValue, TreeBuilder, etc.)
 * - Server re-renders and returns the updated HTML fragment
 *
 * "Sidecar" pattern:
 * - Dense auto-gen URLs: /__rc/h_0, /__rc/h_1, /__rc/h_2, ...
 * - Dense little functions: each handler is a small closure
 * - Dense calling: inline JS is minimal — just fetch() + swap
 * - Real interaction: server runs the callback, state changes, UI updates
 *
 * Usage:
 * ```tsx
 * import { useAction, SidecarRegistry } from 'server-reactor'
 *
 * // In component:
 * const increment = useAction(() => count.value++)
 * return <button onClick={increment}>Count: {count.value}</button>
 *
 * // On server (express/fastify):
 * const sidecar = new SidecarRegistry()
 * app.post('/__rc/:handlerId', sidecar.expressHandler())
 * ```
 */

import type { RequestEvent, AnyServerEvent, HookContext, WriterNode } from './types.js'
import { escapeHtml } from './types.js'
import { executeWriterAsync } from './jsx-runtime.js'

let _clientAuthorContextProvider: (() => HookContext | null) | null = null

export function setClientAuthorContextProvider(provider: (() => HookContext | null) | null): void {
  _clientAuthorContextProvider = provider
}

let _sidecarRuntimeJS: string = ''
export function setSidecarRuntimeJS(js: string): void {
  _sidecarRuntimeJS = js
}

// ── SidecarRegistry ─────────────────────────────────────────────────────

/**
 * Registry that maps auto-gen handler IDs → server-side callback functions.
 *
 * Each handler is a small closure that:
 * 1. Runs on the server when the client calls the auto-gen URL
 * 2. Mutates state (useValue, TreeBuilder, etc.)
 * 3. Returns the result of re-dispatching the component
 *
 * The registry is per-center — each ReactorCenter has its own sidecar.
 */
export class SidecarRegistry {
  private _handlers = new Map<string, SidecarHandler>()
  private _responders = new Map<string, ResponderEntry>()
  private _pathToId = new Map<string, string>()
  private _counter = 0
  private _responderCounter = 0
  private _clientFnCounter = 0
  private _clientFns = new Map<string, ClientFnEntry>()
  private _clientFnConnectionCounter = 0
  private _clientFnConnections = new Map<string, ClientFunctionConnection>()
  private _clientValueSources = new Map<string, string>()
  private _serverFnCounter = 0
  private _serverFns = new Map<string, ServerFnEntry>()
  private _serverFnNameToId = new Map<string, string>()
  private _autoResponderCounter = 0
  private _centerId: string
  private _ttlTimer: ReturnType<typeof setInterval> | null = null
  private _queryPatch: Record<string, string | null> = {}
  private _cookiePatch: string[] = []
  private _clientValueKeys = new Map<string, ClientValueKey>()
  private _clientValuePatch: Record<string, Record<string, string | null>> = {}
  /** Component function → most recently registered responder path. */
  private _componentPaths = new WeakMap<Function, string>()

  constructor(centerId: string) {
    this._centerId = centerId
  }

  /** Register a handler, return its auto-gen ID */
  register(fn: (args: any) => void | Promise<void>, partialUrl?: string, opts: ISidecarHandlerPolicy = {}): string {
    const id = `h_${this._counter++}`
    this._handlers.set(id, {
      fn,
      centerId: this._centerId,
      partialUrl,
      channel: opts.channel ?? 'ws-fallback',
      scope: opts.scope,
      sessionId: opts.sessionId,
      debounceMs: opts.debounceMs,
      meta: opts.meta,
      rejectCount: 0,
    })
    return id
  }

  /** Update an existing handler's function (keeps same ID) */
  update(id: string, fn: (args: any) => void | Promise<void>, partialUrl?: string, opts: ISidecarHandlerPolicy = {}): void {
    const existing = this._handlers.get(id)
    if (existing) {
      existing.fn = fn
      existing.partialUrl = partialUrl
      existing.channel = opts.channel ?? existing.channel ?? 'ws-fallback'
      existing.scope = opts.scope ?? existing.scope
      existing.sessionId = opts.sessionId ?? existing.sessionId
      existing.debounceMs = opts.debounceMs ?? existing.debounceMs
      existing.meta = opts.meta ?? existing.meta
    }
  }

  /** Get a handler by ID */
  get(id: string): SidecarHandler | undefined {
    return this._handlers.get(id)
  }

  /** Check if a handler exists */
  has(id: string): boolean {
    return this._handlers.has(id)
  }

  /** Execute a handler by ID */
  async execute(id: string, args?: any): Promise<void> {
    const handler = this._handlers.get(id)
    if (!handler) throw new Error(`[sidecar] Unknown handler: ${id}`)
    const now = Date.now()
    if (handler.debounceMs && handler.lastInvokeAt && now - handler.lastInvokeAt < handler.debounceMs) {
      handler.rejectCount = (handler.rejectCount || 0) + 1
      throw new Error(`[sidecar] Handler ${id} rejected by debounce window`)
    }
    if (handler.sessionId && args && typeof args === 'object' && args.sessionId !== undefined && args.sessionId !== handler.sessionId) {
      handler.rejectCount = (handler.rejectCount || 0) + 1
      throw new Error(`[sidecar] Handler ${id} rejected foreign session ${String(args.sessionId)}`)
    }
    handler.lastInvokeAt = now
    await handler.fn(args)
  }

  /** Queue query updates produced by query-trigger setters. */
  queueQueryPatch(patch: Record<string, string | number | null | undefined>): void {
    for (const [key, value] of Object.entries(patch)) {
      if (!key) continue
      this._queryPatch[key] = value === null || value === undefined ? null : String(value)
    }
  }

  /** Consume and clear queued query updates after a sidecar handler runs. */
  consumeQueryPatch(): Record<string, string | null> | undefined {
    const keys = Object.keys(this._queryPatch)
    if (keys.length === 0) return undefined
    const patch = this._queryPatch
    this._queryPatch = {}
    return patch
  }

  /** Queue Set-Cookie headers produced by cookie-trigger setters. */
  queueCookiePatch(cookie: string | string[]): void {
    if (Array.isArray(cookie)) this._cookiePatch.push(...cookie.filter(Boolean))
    else if (cookie) this._cookiePatch.push(cookie)
  }

  /** Consume and clear queued Set-Cookie headers after a sidecar handler runs. */
  consumeCookiePatch(): string[] | undefined {
    if (this._cookiePatch.length === 0) return undefined
    const patch = this._cookiePatch
    this._cookiePatch = []
    return patch
  }

  /** Register a browser-owned value so the runtime knows which keys to push. */
  registerClientValue(key: ClientValueKey): void {
    this._clientValueKeys.set(`${key.source}:${key.storageKey}`, key)
  }

  /** Register a browser-owned value source driver. */
  registerClientValueSource(source: ClientValueSourceName, driverScript: string): void {
    if (!source || !driverScript) return
    this._clientValueSources.set(source, driverScript)
  }

  /** Queue browser storage updates produced by useClientValue setters. */
  queueClientValuePatch(source: ClientValueSourceName, storageKey: string, value: string | null): void {
    if (!this._clientValuePatch[source]) this._clientValuePatch[source] = {}
    this._clientValuePatch[source][storageKey] = value
  }

  /** Consume and clear browser storage updates after a sidecar handler runs. */
  consumeClientValuePatch(): Record<string, Record<string, string | null>> | undefined {
    const sources = Object.keys(this._clientValuePatch)
    if (sources.length === 0) return undefined
    const patch = this._clientValuePatch
    this._clientValuePatch = {}
    return patch
  }

  /** Generate runtime key registration for client-owned value sources. */
  getClientValueScript(): string {
    if (this._clientValueKeys.size === 0 && this._clientValueSources.size === 0) return ''
    const parts: string[] = []
    for (const [source, driver] of this._clientValueSources) {
      parts.push(`__rc_register_client_value_source(${JSON.stringify(source)},${driver});`)
    }
    if (this._clientValueKeys.size > 0) {
      parts.push(`window.__rc_client_value_keys=${JSON.stringify(Array.from(this._clientValueKeys.values()))};if(window.__rc_prime_client_values)__rc_prime_client_values();`)
    }
    return parts.join('')
  }

  /** Generate client-side scripts needed after a partial/island refresh. */
  getRefreshScript(): string {
    return [this.getServerFnScript(), this.getClientFnScript(), this.getClientValueScript()].filter(Boolean).join('')
  }

  /** Generate the client-side runtime JS (injected once per page) */
  getRuntimeJS(): string {
    return _sidecarRuntimeJS
  }

  /** Total registered handlers */
  get size(): number { return this._handlers.size }

  /** Whether any client-owned value source/key has been registered. */
  get hasClientValues(): boolean {
    return this._clientValueKeys.size > 0 || this._clientValueSources.size > 0
  }

  /** Return primitive link metadata for a server event handler. */
  getHandlerLink(id: string, opts: BypassLinkOptions = {}): BypassLinkInfo | undefined {
    const handler = this._handlers.get(id)
    if (!handler) return undefined
    return {
      id,
      url: buildBypassUrl(`/__rc/${id}`, opts.baseUrl),
      method: 'POST',
      direction: 'client-to-server',
      channel: opts.channel ?? handler.channel ?? 'ws-fallback',
      meta: {
        kind: 'handler',
        centerId: handler.centerId,
        partialUrl: handler.partialUrl,
        scope: handler.scope,
        sessionId: handler.sessionId,
        debounceMs: handler.debounceMs,
        rejectCount: handler.rejectCount || 0,
        ...(handler.meta || {}),
      },
    }
  }

  /** List primitive link metadata for all server event handlers. */
  listHandlerLinks(opts: BypassLinkOptions = {}): BypassLinkInfo[] {
    return Array.from(this._handlers.keys(), id => this.getHandlerLink(id, opts)!).filter(Boolean)
  }

  /**
   * Return primitive bypass metadata for any registered sidecar endpoint.
   * This is the non-HTML entry point custom clients can use instead of
   * reading generated event attributes.
   */
  getBypassLink(id: string, opts: BypassLinkOptions = {}): BypassLinkInfo | undefined {
    const handlerLink = this.getHandlerLink(id, opts)
    if (handlerLink) return handlerLink

    const serverFn = this._serverFns.get(id)
    if (serverFn) {
      return {
        id,
        url: buildBypassUrl(`/__rc/${id}`, opts.baseUrl),
        method: 'POST',
        direction: 'client-to-server',
        channel: opts.channel ?? 'ws-fallback',
        meta: { kind: 'server-function', centerId: this._centerId, name: serverFn.name, sessionId: serverFn.sessionId },
      }
    }

    const responder = this._responders.get(id)
    if (responder) {
      return {
        id,
        url: buildBypassUrl(responder.path, opts.baseUrl),
        method: 'GET',
        direction: 'client-to-server',
        channel: opts.channel ?? 'ws-fallback',
        meta: {
          kind: 'responder',
          centerId: responder.centerId,
          responderId: responder.id,
          mode: responder.mode,
          parentId: responder.parentId,
        },
      }
    }

    return undefined
  }

  /** List all primitive bypass endpoints known to this registry. */
  listBypassLinks(opts: BypassLinkOptions = {}): BypassLinkInfo[] {
    const links: BypassLinkInfo[] = []
    for (const id of this._handlers.keys()) links.push(this.getBypassLink(id, opts)!)
    for (const id of this._serverFns.keys()) links.push(this.getBypassLink(id, opts)!)
    for (const id of this._responders.keys()) links.push(this.getBypassLink(id, opts)!)
    return links
  }

  // ── Client Function Registry ───────────────────────────────────────────

  /** Register a client-side function. Returns its ID (cf_0, cf_1, ...). */
  registerClientFn(fnBody: string, depsJson: string, isAsync = false, opts: ClientFunctionRegisterOptions = {}): string {
    const id = `cf_${this._clientFnCounter++}`
    this._clientFns.set(id, { fnBody, depsJson, isAsync, serverCallable: opts.serverCallable ?? false })
    return id
  }

  /** Get a client function by ID */
  getClientFn(id: string): ClientFnEntry | undefined {
    return this._clientFns.get(id)
  }

  /** Update an existing client function's body (keeps same ID) */
  updateClientFn(id: string, fnBody: string, depsJson: string, isAsync = false, opts: ClientFunctionRegisterOptions = {}): void {
    const entry = this._clientFns.get(id)
    if (entry) {
      entry.fnBody = fnBody
      entry.depsJson = depsJson
      entry.isAsync = isAsync
      if (opts.serverCallable !== undefined) entry.serverCallable = opts.serverCallable
    }
  }

  /** Total registered client functions */
  get clientFnSize(): number { return this._clientFns.size }

  /** Whether a client function was explicitly declared server-callable. */
  isClientFnServerCallable(id: string): boolean {
    return this._clientFns.get(id)?.serverCallable === true
  }

  /**
   * Mount a browser-owned client function connection for one component.
   *
   * A client function definition (`cf_N`) is static script. A connection is the
   * live, component-scoped channel that says the browser currently has that
   * function mounted and can receive a server-to-client invocation.
   */
  mountClientFunction(opts: ClientFunctionMountOptions): ClientFunctionConnection {
    const clientFn = this._clientFns.get(opts.clientFnId)
    if (!clientFn) {
      throw new Error(`[sidecar] Unknown client function: ${opts.clientFnId}`)
    }
    if (!clientFn.serverCallable) {
      throw new Error(`[sidecar] Client function is not declared server-callable: ${opts.clientFnId}`)
    }
    const id = `cfc_${this._clientFnConnectionCounter++}`
    const connection: ClientFunctionConnection = {
      id,
      centerId: this._centerId,
      componentId: opts.componentId,
      clientFnId: opts.clientFnId,
      channel: opts.channel ?? 'ws-fallback',
      connected: true,
      invoke: opts.invoke,
      meta: opts.meta,
    }
    this._clientFnConnections.set(id, connection)
    return connection
  }

  /** Disconnect a mounted client function connection. */
  unmountClientFunction(connectionId: string): boolean {
    const connection = this._clientFnConnections.get(connectionId)
    if (!connection) return false
    connection.connected = false
    this._clientFnConnections.delete(connectionId)
    return true
  }

  /** Get a mounted client function connection by ID. */
  getClientFunctionConnection(connectionId: string): ClientFunctionConnection | undefined {
    return this._clientFnConnections.get(connectionId)
  }

  /** List live client function connections, optionally scoped to a component. */
  listClientFunctionConnections(componentId?: string): ClientFunctionConnection[] {
    const connections = Array.from(this._clientFnConnections.values())
    return componentId ? connections.filter(connection => connection.componentId === componentId) : connections
  }

  /** Total mounted client function connections. */
  get clientFunctionConnectionSize(): number { return this._clientFnConnections.size }

  /**
   * Server-to-client call through a mounted component connection.
   *
   * Runtime adapters provide `invoke` to bridge the request to the browser
   * channel. Tests and custom runtimes can use the same interface without
   * scraping generated HTML.
   */
  async callClientFunction(connectionId: string, args?: any, thisArg?: any): Promise<any> {
    const connection = this._clientFnConnections.get(connectionId)
    if (!connection || !connection.connected) {
      throw new Error(`[sidecar] Client function connection is not mounted: ${connectionId}`)
    }
    if (!connection.invoke) {
      throw new Error(`[sidecar] Client function connection has no invoker: ${connectionId}`)
    }
    return connection.invoke({
      callId: `cfc_call_${Date.now()}_${Math.random().toString(36).slice(2)}`,
      centerId: this._centerId,
      connectionId,
      componentId: connection.componentId,
      clientFnId: connection.clientFnId,
      channel: connection.channel,
      args,
      thisArg,
    })
  }

  /** Call the first live client function connection mounted by a component. */
  async callClientFunctionByComponent(componentId: string, args?: any, thisArg?: any): Promise<any> {
    const connection = this.listClientFunctionConnections(componentId)[0]
    if (!connection) throw new Error(`[sidecar] No mounted client function connection for component: ${componentId}`)
    return this.callClientFunction(connection.id, args, thisArg)
  }

  /** Generate the <script> block for all registered client functions */
  getClientFnScript(): string {
    if (this._clientFns.size === 0) return ''
    const parts: string[] = []
    const reviveDeps = '(function revive(v){if(!v||typeof v!=="object")return v;if(v.__serverFnId)return function(a){return __serverCall(v.__serverFnId,a,v.__serverFnSessionId)};if(v.__clientValueRef&&typeof __rc_client_value_ref==="function")return __rc_client_value_ref(v);if(Array.isArray(v)){for(var i=0;i<v.length;i++)v[i]=revive(v[i]);return v}for(var k in v)v[k]=revive(v[k]);return v})'
    for (const [id, entry] of this._clientFns) {
      if (entry.depsJson !== '{}') {
        parts.push(`var ${id}_deps=${reviveDeps}(${entry.depsJson});`)
      }
      // Rewrite __deps references in the function body to use the named deps var
      const body = entry.depsJson !== '{}'
        ? entry.fnBody.replace(/__deps\./g, `${id}_deps.`)
        : entry.fnBody
      parts.push(`${entry.isAsync ? 'async ' : ''}function ${id}(){var event=window.event,node=arguments[0],__name=function(fn){return fn};${body}}`)
    }
    return parts.join('')
  }

  // ── Server Function Registry ──────────────────────────────────────────

  /** Register a server function callable from client code. Returns its ID (sfn_0, sfn_1, ...). */
  registerServerFn(name: string | undefined, fn: (args: any) => any | Promise<any>, existingId?: string, opts: { sessionId?: string } = {}): ServerFunctionHandle {
    if (existingId) {
      const entry = this._serverFns.get(existingId)
      if (entry) {
        entry.fn = fn
        entry.sessionId = opts.sessionId ?? entry.sessionId
        if (name) {
          this._serverFnNameToId.delete(entry.name)
          entry.name = name
          this._serverFnNameToId.set(name, existingId)
        }
        return createServerFunctionHandle(entry.id, entry.name, entry.sessionId)
      }
    }

    const finalName = name || `sf_${Math.random().toString(36).slice(2, 8)}`
    const registeredId = name ? this._serverFnNameToId.get(name) : undefined
    if (name && registeredId) {
      const entry = this._serverFns.get(registeredId)
      if (entry) {
        entry.fn = fn
        entry.sessionId = opts.sessionId ?? entry.sessionId
        return createServerFunctionHandle(registeredId, entry.name, entry.sessionId)
      }
    }
    const id = `sfn_${this._serverFnCounter++}`
    this._serverFns.set(id, { fn, id, name: finalName, sessionId: opts.sessionId })
    this._serverFnNameToId.set(finalName, id)
    return createServerFunctionHandle(id, finalName, opts.sessionId)
  }

  /** Get a server function by ID */
  getServerFn(id: string): ServerFnEntry | undefined {
    return this._serverFns.get(id)
  }

  /** Get a server function by its registered name */
  getServerFnByName(name: string): ServerFnEntry | undefined {
    const id = this._serverFnNameToId.get(name)
    return id ? this._serverFns.get(id) : undefined
  }

  /** Execute a server function by ID — returns the function's return value */
  async executeServerFn(id: string, args?: any, opts: { sessionId?: string } = {}): Promise<any> {
    const entry = this._serverFns.get(id)
    if (!entry) throw new Error(`[sidecar] Unknown server function: ${id}`)
    if (entry.sessionId && opts.sessionId && entry.sessionId !== opts.sessionId) {
      throw new Error(`[sidecar] Server function ${id} rejected foreign session ${String(opts.sessionId)}`)
    }
    return entry.fn(args)
  }

  /** Execute a server function by its registered name — returns the function's return value */
  async executeServerFnByName(name: string, args?: any): Promise<any> {
    const entry = this.getServerFnByName(name)
    if (!entry) throw new Error(`[sidecar] Unknown server function: ${name}`)
    return entry.fn(args)
  }

  /** Total registered server functions */
  get serverFnSize(): number { return this._serverFns.size }

  /** Generate the client-side __server proxy JS for all registered server functions */
  getServerFnScript(): string {
    if (this._serverFns.size === 0) return ''
    // __serverCall(id, args) → WS-first sidecar call to /__rc/sfn_N, returns Promise<result>
    const parts: string[] = [
      'function __serverCall(id,a,s){var h={\'Content-Type\':\'application/json\',\'X-Reactor-Route\':location.pathname},q=location.search?location.search.slice(1):\'\',cv=typeof __rc_client_values===\'function\'?__rc_client_values():\'\',p=typeof __rc_scope===\'function\'?__rc_scope():\'\';if(p)h[\'X-Reactor-Partial\']=p;if(s)h[\'X-Reactor-Session\']=s;if(q)h[\'X-Reactor-Query\']=q;if(cv)h[\'X-Reactor-Client-Values\']=cv;var c=typeof __rc_call===\'function\'?__rc_call:function(path,args,headers,query){return fetch(path+(query?(path.indexOf(\'?\')===-1?\'?\':\'&\')+query:\'\'),{method:\'POST\',headers:headers,body:JSON.stringify(args||null)}).then(function(r){return r.json()})};return c(\'/__rc/\'+id,a,h,q).then(function(d){if(d.__error)throw new Error(d.__error);if(typeof __rc_apply===\'function\')__rc_apply(d);return d.__result}).catch(function(e){console.error(\'__serverCall error:\',e)})}',
    ]
    // Build __server proxy object with named methods
    const methods: string[] = []
    for (const [id, entry] of this._serverFns) {
      methods.push(`"${entry.name}":function(a){return __serverCall('${id}',a,${JSON.stringify(entry.sessionId || '')})}`)
    }
    parts.push(`var __server={${methods.join(',')}};`)
    return parts.join(';')
  }

  // ── Responder Registry (Islands + Partials) ────────────────────────────

  /** Generate a unique internal responder path for islands/partials without a public path. */
  createAutoResponderPath(parentId = this._centerId): string {
    return `/__partial/${encodeURIComponent(parentId || this._centerId)}/${this._autoResponderCounter++}`
  }

  /** Register a responder — returns the entry with id and path */
  registerResponder(path: string, opts: {
    render: () => WriterNode
    ttl?: number
    parentId?: string
    mode?: 'replace' | 'patch'
    mergeId?: string
    replaceId?: string
    component?: Function
  }): ResponderEntry {
    const id = `i_${this._responderCounter++}`
    const fullPath = path.startsWith('/') ? path : '/' + path
    const entry: ResponderEntry = {
      id,
      path: fullPath,
      render: opts.render,
      centerId: this._centerId,
      ttl: opts.ttl ?? 0,
      lastAccess: Date.now(),
      parentId: opts.parentId ?? '',
      mode: opts.mode ?? 'replace',
      mergeId: opts.mergeId,
      replaceId: opts.replaceId,
      component: opts.component,
    }
    this._responders.set(id, entry)
    this._pathToId.set(fullPath, id)
    // Auto-populate component→path mapping
    if (opts.component) {
      this._componentPaths.set(opts.component, fullPath)
    }

    // Start TTL sweeper if not running
    if (!this._ttlTimer && this._responders.size > 0) {
      this._ttlTimer = setInterval(() => this._sweep(), 60_000)
      if (this._ttlTimer) this._ttlTimer.unref?.()  // don't prevent process exit
    }

    return entry
  }

  /** Unregister a responder by ID */
  unregisterResponder(id: string): boolean {
    const entry = this._responders.get(id)
    if (!entry) return false
    this._responders.delete(id)
    this._pathToId.delete(entry.path)
    // Clean up component→path mapping if it points to this responder
    if (entry.component) {
      const currentPath = this._componentPaths.get(entry.component)
      if (currentPath === entry.path) this._componentPaths.delete(entry.component)
    }
    if (this._responders.size === 0 && this._ttlTimer) {
      clearInterval(this._ttlTimer)
      this._ttlTimer = null
    }
    return true
  }

  /** Get a responder by ID */
  getResponder(id: string): ResponderEntry | undefined {
    return this._responders.get(id)
  }

  /** Get a responder by path */
  getResponderByPath(path: string): ResponderEntry | undefined {
    const id = this._pathToId.get(path.startsWith('/') ? path : '/' + path)
    if (id === undefined) return undefined
    return this._responders.get(id)
  }

  /**
   * Register a component→path mapping.
   *
   * Called automatically by IslandWriter when a responder is registered for
   * an island wrapping a function component. Can also be called explicitly
   * for custom path-to-component associations.
   *
   * If the component already has a path, the new path replaces it (last wins).
   */
  registerComponentPath(component: Function, path: string): void {
    const fullPath = path.startsWith('/') ? path : '/' + path
    this._componentPaths.set(component, fullPath)
  }

  /**
   * Get the registered responder path for a component function.
   *
   * Returns the path string if the component has been registered (either
   * automatically via <Island> or explicitly via registerComponentPath),
   * or null if the component is not registered.
   */
  getPathForComponent(component: Function): string | null {
    return this._componentPaths.get(component) ?? null
  }

  /** Heartbeat — update lastAccess to reset TTL */
  heartbeat(id: string): void {
    const entry = this._responders.get(id)
    if (entry) entry.lastAccess = Date.now()
  }

  /** Render a responder — returns WriterNode, updates heartbeat */
  renderResponder(id: string): WriterNode {
    const entry = this._responders.get(id)
    if (!entry) return null
    entry.lastAccess = Date.now()
    return entry.render()
  }

  /** Total registered responders */
  get responderSize(): number { return this._responders.size }

  /** Sweep expired responders (called by TTL timer) */
  private _sweep(): void {
    const now = Date.now()
    for (const [id, entry] of this._responders) {
      if (entry.ttl > 0 && now - entry.lastAccess > entry.ttl) {
        this._responders.delete(id)
        this._pathToId.delete(entry.path)
      }
    }
    if (this._responders.size === 0 && this._ttlTimer) {
      clearInterval(this._ttlTimer)
      this._ttlTimer = null
    }
  }
}

export interface SidecarHandler {
  fn: (args: any) => void | Promise<void>
  centerId: string
  /** Dynamic sidecar transport: HTTP, WS, or WS with HTTP fallback. */
  channel?: SidecarChannel
  /** Handler visibility/scope. Session-scoped handlers can be called by any same-session surface. */
  scope?: SidecarHandlerScope
  /** Optional session id used by same-session bypass clients and reject checks. */
  sessionId?: string
  /** Minimum milliseconds between accepted calls for this handler. */
  debounceMs?: number
  /** Last accepted invocation timestamp. */
  lastInvokeAt?: number
  /** Number of calls rejected by debounce/session checks. */
  rejectCount?: number
  /** Extra runtime metadata exposed through bypass links. */
  meta?: Record<string, unknown>
  /** If set, this handler belongs to a partial-refresh island.
   *  After executing, the server re-renders the island and returns
   *  { __partial, __html, __mode } so the client applies the fragment
   *  with replace, patch, or a custom merge/replace function. */
  partialUrl?: string
}

export interface ISidecarTransportPolicy {
  /** Transport channel advertised to custom clients. Defaults to ws-fallback. */
  channel?: SidecarChannel
}

export type SidecarHandlerScope = 'component' | 'session' | 'cross-session'

export interface ISidecarHandlerPolicy extends ISidecarTransportPolicy {
  /** Handler visibility/scope. */
  scope?: SidecarHandlerScope
  /** Session id used for same-session dynamic dispatch. */
  sessionId?: string
  /** Minimum milliseconds between accepted calls. */
  debounceMs?: number
  /** Extra bypass-link metadata for non-HTML clients. */
  meta?: Record<string, unknown>
}

export interface BypassLinkOptions extends ISidecarTransportPolicy {
  /** Optional origin/base URL used by non-HTML clients that need absolute links. */
  baseUrl?: string
}

export interface BypassLinkInfo {
  id: string
  url: string
  method: 'POST' | 'GET'
  direction: 'client-to-server' | 'server-to-client' | 'bidirectional'
  channel?: SidecarChannel
  meta?: Record<string, unknown>
}

export type ClientValueSourceName = string
export type SidecarChannel = 'http' | 'ws' | 'ws-fallback'

export interface ClientValueKey {
  source: ClientValueSourceName
  key: string
  storageKey: string
  meta?: Record<string, unknown>
  clientOnly?: boolean
  initial?: string
}

export interface ClientFunctionCallRequest {
  callId: string
  centerId: string
  connectionId: string
  componentId: string
  clientFnId: string
  channel: SidecarChannel
  args?: any
  thisArg?: any
}

export interface ClientFunctionConnection {
  id: string
  centerId: string
  componentId: string
  clientFnId: string
  channel: SidecarChannel
  connected: boolean
  invoke?: (request: ClientFunctionCallRequest) => any | Promise<any>
  meta?: Record<string, unknown>
}

export interface ClientFunctionMountOptions extends ISidecarTransportPolicy {
  componentId: string
  clientFnId: string
  invoke?: (request: ClientFunctionCallRequest) => any | Promise<any>
  meta?: Record<string, unknown>
}

export interface ClientFunctionRegisterOptions {
  serverCallable?: boolean
}

export interface ServerFunctionHandle<TArgs = any, TResult = any> {
  (args?: TArgs): Promise<TResult>
  readonly __serverFn: true
  readonly __serverFnId: string
  readonly __serverFnName: string
  readonly __serverFnSessionId?: string
  toString(): string
}

function buildBypassUrl(path: string, baseUrl?: string): string {
  if (!baseUrl) return path
  return new URL(path, baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`).toString()
}

/** A server function entry — callable from client-side code via async remote call */
interface ServerFnEntry {
  /** The server-side function */
  fn: (args: any) => any | Promise<any>
  /** The registered ID (sfn_0, sfn_1, ...) */
  id: string
  /** Internal short name exposed only to generated client code. */
  name: string
  /** Unique session tree id that owns this dynamic handler. */
  sessionId?: string
}

/** A client function entry — serialized JS that runs in the browser */
interface ClientFnEntry {
  /** Function body (inside function cf_N() { ... }) */
  fnBody: string
  /** Serialized deps as JSON string (e.g. '{"url":"/api/data"}') */
  depsJson: string
  /** Whether the generated browser function must preserve async semantics. */
  isAsync: boolean
  /** Whether this browser function may be invoked through a reverse channel. */
  serverCallable: boolean
}

// ── ClientFunction — Browser-side function marker ─────────────────────────

/**
 * Marker object for a function that should run in the browser.
 *
 * When used as an event handler prop (onClick, onChange, etc.),
 * the JSX runtime generates `onclick="cf_0()"` instead of `onclick="__rc('h_0')"`.
 *
 * The function body is extracted via fn.toString() and the captured
 * deps object is serialized as JSON. Both are emitted as a <script> block.
 *
 * Inside the function body, use `__deps.xxx` to reference captured values.
 * These are rewritten to `cf_N_deps.xxx` in the generated script.
 *
 * **Never use this for sensitive operations** — the function body and deps
 * are visible in the HTML source. Use `useAction` / `__rc()` for server-side logic.
 */
export class ClientFunction {
  /** The original function — used for fn.toString() extraction */
  private _fn: (...args: any[]) => any
  /** Captured values to inject into the browser function */
  private _deps: Record<string, any>
  /** Auto-generated ID after registration (cf_0, cf_1, ...) */
  __clientId?: string
  /** Marker for duck-typing detection in extractEventHandlers */
  readonly __clientFn = true
  /** Explicit opt-in for server-to-client reverse calls. */
  readonly __serverCallable: boolean

  constructor(fn: (...args: any[]) => any, deps: Record<string, any> = {}, opts: ClientFunctionRegisterOptions = {}) {
    this._fn = fn
    this._deps = deps
    this.__serverCallable = opts.serverCallable ?? false
  }

  withInferredDeps(refs: any[], componentSource = ''): this {
    if (Object.keys(this._deps).length > 0) return this
    this._deps = ClientFunction.inferDepsFromClientValueRefs(this._fn, refs, componentSource)
    return this
  }

  /**
   * No-plugin authoring support for client value refs:
   *
   *   const filter = useClientState('all', { client_only: true })
   *   const ready = client(() => filter.setValue('ready'))
   *
   * The browser cannot see the server-side lexical binding named `filter`.
   * When no explicit deps are supplied, infer simple client-value ref bindings
   * from the current component's registered refs and lower them to the same
   * internal dep machinery used by plugin output.
   */
  static inferDepsFromClientValueRefs(fn: (...args: any[]) => any, refs: any[], componentSource = ''): Record<string, any> {
    const fnSrc = fn.toString()
    const deps: Record<string, any> = {}
    const names = clientValueRefBindingNames(componentSource)
    const usedNames = clientValueRefUsageNames(fnSrc)
    for (let i = 0; i < refs.length; i++) {
      const ref = refs[i]
      if (!ref || ref.__clientValueRef !== true || typeof ref.key !== 'string') continue
      const name = names[i] || clientValueRefBindingName(componentSource, ref) || usedNames[i]
      if (!name || Object.prototype.hasOwnProperty.call(deps, name)) continue
      if (!new RegExp(`\\b${escapeRegExp(name)}\\b`).test(fnSrc)) continue
      deps[name] = ref
    }
    return deps
  }

  /** Extract the function body from fn.toString() */
  get fnBody(): string {
    const src = this._fn.toString()
    // Extract body from: function xxx() { BODY } or () => { BODY } or () => EXPR
    let body = src
    // Arrow function with expression body: () => expr → () => { return expr }
    const arrowMatch = src.match(/^\s*\([^)]*\)\s*=>\s*[^{]/)
    if (arrowMatch) {
      // () => something → { return something }
      const idx = src.indexOf('=>')
      body = '{return ' + src.slice(idx + 2).trim() + '}'
    } else {
      // Extract body between first { and last }
      const firstBrace = src.indexOf('{')
      const lastBrace = src.lastIndexOf('}')
      if (firstBrace !== -1 && lastBrace !== -1) {
        body = src.slice(firstBrace, lastBrace + 1)
      }
    }
    return body
  }

  /** Function body lowered for generated browser execution. */
  get browserBody(): string {
    let body = this.fnBody
    for (const name of Object.keys(this._deps)) {
      const value = this._deps[name]
      if (!value || value.__clientValueRef !== true) continue
      body = rewriteIdentifier(body, name, `__deps.${name}`)
    }
    return body
  }

  /** Serialize deps as JSON */
  get depsJson(): string {
    return JSON.stringify(this._deps, (_key, value) => {
      if (value && typeof value === 'function' && (value as any).__serverFn === true) {
        return { __serverFnId: (value as any).__serverFnId, __serverFnSessionId: (value as any).__serverFnSessionId }
      }
      return value
    })
  }

  /** Whether the original browser-side function was declared async. */
  get isAsync(): boolean {
    return /^\s*async\b/.test(this._fn.toString())
  }

  /** Call the original function (server-side fallback) */
  call(args?: any): any {
    return this._fn(args)
  }
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function clientValueRefBindingName(src: string, ref: any): string | null {
  const key = escapeRegExp(String(ref.key))
  const storageKey = escapeRegExp(String(ref.storageKey))
  const patterns = [
    new RegExp(`const\\s+([A-Za-z_$][\\w$]*)\\s*=\\s*useClient(?:State|Value)\\s*<[^>]*>\\s*\\(\\s*['"]${key}['"]`),
    new RegExp(`const\\s+([A-Za-z_$][\\w$]*)\\s*=\\s*useClient(?:State|Value)\\s*\\(\\s*['"]${key}['"]`),
    new RegExp(`const\\s+([A-Za-z_$][\\w$]*)\\s*=\\s*useClient(?:State|Value)\\s*<[^>]*>\\s*\\(\\s*['"]${storageKey}['"]`),
    new RegExp(`const\\s+([A-Za-z_$][\\w$]*)\\s*=\\s*useClient(?:State|Value)\\s*\\(\\s*['"]${storageKey}['"]`),
  ]
  for (const pattern of patterns) {
    const match = src.match(pattern)
    if (match?.[1]) return match[1]
  }
  return null
}

function clientValueRefBindingNames(src: string): string[] {
  const names: string[] = []
  const pattern = /\bconst\s+([A-Za-z_$][\w$]*)\s*=\s*useClient(?:State|Value)\s*(?:<[^>]*>)?\s*\(/g
  let match: RegExpExecArray | null
  while ((match = pattern.exec(src))) {
    if (match[1]) names.push(match[1])
  }
  return names
}

function clientValueRefUsageNames(src: string): string[] {
  const names: string[] = []
  const seen = new Set<string>()
  const pattern = /\b([A-Za-z_$][\w$]*)\s*\.\s*(?:value|set|setValue)\b/g
  let match: RegExpExecArray | null
  while ((match = pattern.exec(src))) {
    const name = match[1]
    if (!name || seen.has(name)) continue
    seen.add(name)
    names.push(name)
  }
  return names
}

function rewriteIdentifier(source: string, name: string, replacement: string): string {
  let out = ''
  let i = 0
  let quote = ''
  let templateDepth = 0
  const isIdentStart = (char: string) => /[A-Za-z_$]/.test(char)
  const isIdent = (char: string) => /[A-Za-z0-9_$]/.test(char)
  while (i < source.length) {
    const char = source[i]
    const next = source[i + 1]
    if (quote) {
      out += char
      if (char === '\\') {
        if (i + 1 < source.length) out += source[++i]
      } else if (char === quote) {
        quote = ''
      } else if (quote === '`' && char === '$' && next === '{') {
        templateDepth++
        out += next
        i++
        quote = ''
      }
      i++
      continue
    }
    if (templateDepth > 0 && char === '}') {
      templateDepth--
      out += char
      if (templateDepth === 0) quote = '`'
      i++
      continue
    }
    if (char === '"' || char === "'" || char === '`') {
      quote = char
      out += char
      i++
      continue
    }
    if (char === '/' && next === '/') {
      const end = source.indexOf('\n', i + 2)
      if (end === -1) return out + source.slice(i)
      out += source.slice(i, end)
      i = end
      continue
    }
    if (char === '/' && next === '*') {
      const end = source.indexOf('*/', i + 2)
      if (end === -1) return out + source.slice(i)
      out += source.slice(i, end + 2)
      i = end + 2
      continue
    }
    if (isIdentStart(char)) {
      let end = i + 1
      while (end < source.length && isIdent(source[end])) end++
      const ident = source.slice(i, end)
      const prev = source[i - 1]
      if (ident === name && prev !== '.') out += replacement
      else out += ident
      i = end
      continue
    }
    out += char
    i++
  }
  return out
}

/**
 * Create a client-side function that runs in the browser.
 *
 * Usage:
 * ```tsx
 * // Simple: just browser JS
 * <button onClick={client(() => alert('Hello!'))}>Click</button>
 *
 * // With deps: captured values injected into the browser function
 * <button onClick={client(() => fetch(__deps.url), { url: '/api/data' })}>
 *   Fetch Data
 * </button>
 *
 * // Upload file
 * <form onSubmit={client(() => {
 *   const file = document.querySelector('input[type=file]').files[0]
 *   const fd = new FormData(); fd.append('file', file)
 *   fetch(__deps.uploadUrl, { method: 'POST', body: fd })
 * }, { uploadUrl: '/api/upload' })}>
 *   <input type="file" />
 * </form>
 * ```
 */
export function client(
  fn: (...args: any[]) => any,
  deps?: Record<string, any>,
): ClientFunction {
  const cf = new ClientFunction(fn, deps)
  if (!deps || Object.keys(deps).length === 0) {
    const ctx = _clientAuthorContextProvider?.()
    if (ctx) cf.withInferredDeps(ctx.clientValueRefs?.map(entry => entry.ref) || [], ctx.componentSource)
  }
  return cf
}

/**
 * Marker for plugin-assisted server callable authoring.
 *
 * Without the plugin this is only a declarative marker; components should use
 * useServerFunction/useServerEventHandler at render time when they need an
 * actual session-scoped callable handle.
 */
export function server<TArgs = any, TResult = any>(
  fn: (args: TArgs) => TResult | Promise<TResult>,
): (args: TArgs) => TResult | Promise<TResult> {
  Object.defineProperty(fn, '__serverAuthorFn', { value: true })
  return fn
}

/**
 * Create a browser function that explicitly opts into server-to-client reverse
 * calls. It still needs a mounted connection before the server can invoke it.
 */
export function serverCallableClient(
  fn: (...args: any[]) => any,
  deps?: Record<string, any>,
): ClientFunction {
  return new ClientFunction(fn, deps, { serverCallable: true })
}

function createServerFunctionHandle<TArgs = any, TResult = any>(
  id: string,
  name: string,
  sessionId?: string,
): ServerFunctionHandle<TArgs, TResult> {
  const call = (async (args?: TArgs) => {
    const g: any = globalThis as any
    if (typeof g.__serverCall === 'function') return g.__serverCall(id, args, sessionId)
    throw new Error(`[sidecar] Server function ${id} can only be called through generated client runtime`)
  }) as ServerFunctionHandle<TArgs, TResult>
  Object.defineProperties(call, {
    __serverFn: { value: true },
    __serverFnId: { value: id },
    __serverFnName: { value: name },
    __serverFnSessionId: { value: sessionId },
  })
  call.toString = () => `__serverCall(${JSON.stringify(id)}, arguments[0], ${JSON.stringify(sessionId || '')})`
  return call
}

/** A responder entry — an independently addressable render target */
export interface ResponderEntry {
  /** Auto-generated ID (i_0, i_1, ...) */
  id: string
  /** URL path for this responder */
  path: string
  /** Render function — returns a WriterNode fragment */
  render: () => WriterNode
  /** Center ID this responder belongs to */
  centerId: string
  /** TTL in ms (0 = no timeout) */
  ttl: number
  /** Last access timestamp — used for TTL expiry */
  lastAccess: number
  /** Parent instance ID — for shared HookContext */
  parentId: string
  /** Client refresh strategy. */
  mode?: 'replace' | 'patch'
  /** ClientFunction id for custom patch merge. */
  mergeId?: string
  /** ClientFunction id for custom replace. */
  replaceId?: string
  /** Component function associated with this responder (for getPathForComponent). */
  component?: Function
}

// ── Global sidecar registry map ──────────────────────────────────────────

const _sidecarRegistries = new Map<string, SidecarRegistry>()

/** Get or create a SidecarRegistry for a center */
export function getSidecarRegistry(centerId: string): SidecarRegistry {
  let registry = _sidecarRegistries.get(centerId)
  if (!registry) {
    registry = new SidecarRegistry(centerId)
    _sidecarRegistries.set(centerId, registry)
  }
  return registry
}

/** Non-throwing variant — returns undefined if no registry exists */
export function tryGetSidecarRegistry(centerId: string): SidecarRegistry | undefined {
  return _sidecarRegistries.get(centerId)
}

/**
 * Get the registered responder path for a component function.
 *
 * Generic entry point — searches the specified center's registry (or all
 * registries if no centerId is given). Returns the path string if the
 * component has been registered as an island/partial responder, or null
 * if the component is not registered.
 *
 * Usage:
 *   const path = getPathForComponent(MyComponent)        // search all centers
 *   const path = getPathForComponent(MyComponent, 'myCenter') // specific center
 *
 * The path is auto-populated when <Island> wraps a function component.
 * You can also register explicitly via:
 *   getSidecarRegistry('myCenter').registerComponentPath(MyComponent, '/my-path')
 */
export function getPathForComponent(component: Function, centerId?: string): string | null {
  if (centerId) {
    const registry = _sidecarRegistries.get(centerId)
    return registry ? registry.getPathForComponent(component) : null
  }
  // Search all registries — return first match
  for (const registry of _sidecarRegistries.values()) {
    const path = registry.getPathForComponent(component)
    if (path) return path
  }
  return null
}

// ── Event handler attribute transformation ───────────────────────────────

/** DOM event names that we support as server-side handlers */
const SERVER_EVENT_NAMES = [
  'onClick', 'onDblClick', 'onChange', 'onInput', 'onSubmit',
  'onFocus', 'onBlur', 'onKeyDown', 'onKeyUp', 'onKeyPress',
  'onMouseDown', 'onMouseUp', 'onMouseOver', 'onMouseOut',
  'onTouchStart', 'onTouchEnd', 'onScroll',
  'onDragStart', 'onDragEnd', 'onDragOver', 'onDragLeave', 'onDrop',
  'onPaste',
] as const

const EVENT_TO_DOM: Record<string, string> = {
  onClick: 'onclick',
  onDblClick: 'ondblclick',
  onChange: 'onchange',
  onInput: 'oninput',
  onSubmit: 'onsubmit',
  onFocus: 'onfocus',
  onBlur: 'onblur',
  onKeyDown: 'onkeydown',
  onKeyUp: 'onkeyup',
  onKeyPress: 'onkeypress',
  onMouseDown: 'onmousedown',
  onMouseUp: 'onmouseup',
  onMouseOver: 'onmouseover',
  onMouseOut: 'onmouseout',
  onTouchStart: 'ontouchstart',
  onTouchEnd: 'ontouchend',
  onScroll: 'onscroll',
  onDragStart: 'ondragstart',
  onDragEnd: 'ondragend',
  onDragOver: 'ondragover',
  onDragLeave: 'ondragleave',
  onDrop: 'ondrop',
  onPaste: 'onpaste',
}

/**
 * Reverse lookup: lowercase DOM event attribute (onclick/oninput/ondragstart)
 * → canonical camelCase key (onClick/onInput/onDragStart). Lets authors write
 * either authoring style; both are normalized to one code path below.
 */
const DOM_TO_CAMEL: Record<string, string> = {}
for (const [camel, dom] of Object.entries(EVENT_TO_DOM)) {
  DOM_TO_CAMEL[dom] = camel
}

/**
 * Extract event handlers from attrs, register them in the sidecar,
 * and return the transformed attrs with inline JS onclick handlers.
 *
 * Called by renderAttrs before it skips on* props.
 */
export function extractEventHandlers(
  attrs: Record<string, any>,
  registry: SidecarRegistry,
  partialUrl?: string,
  hookContext?: HookContext,
): { attrs: Record<string, any>; handlerIds: string[] } {
  const handlerIds: string[] = []
  const newAttrs: Record<string, any> = {}

  for (const key in attrs) {
    if (!Object.prototype.hasOwnProperty.call(attrs, key)) continue
    const value = attrs[key]

    // Check if this is an event handler prop (on*)
    if (key.charCodeAt(0) === 111 && key.charCodeAt(1) === 110) {
      // Normalize lowercase DOM-style names (onclick/oninput/ondragstart) to
      // their canonical camelCase key so one code path handles both styles.
      const canonicalKey = EVENT_TO_DOM[key] ? key : (DOM_TO_CAMEL[key] || key)
      const domEvent = EVENT_TO_DOM[canonicalKey]
      if (domEvent) {
        // ClientFunction → runs in browser, generates onclick="cf_0()"
        if (value && typeof value === 'object' && (value as any).__clientFn === true) {
          if (hookContext && typeof (value as any).withInferredDeps === 'function') {
            ;(value as any).withInferredDeps(hookContext.clientValueRefs?.map(entry => entry.ref) || [], hookContext.componentSource)
          }
          const existingClientId = (value as any).__clientId as string | undefined
          const clientId = existingClientId ?? registry.registerClientFn(value.browserBody, value.depsJson, value.isAsync, { serverCallable: (value as any).__serverCallable === true })
          if (!existingClientId) (value as any).__clientId = clientId
          handlerIds.push(clientId)
          newAttrs[domEvent] = `${clientId}()`
        }
        // Regular function → server-side callback, generates onclick="__rc('h_0')"
        else if (typeof value === 'function') {
          // Check if this function already has a stable sidecar ID (from useEventHandler)
          const existingId = (value as any).__sidecarId as string | undefined
          const channel = (value as any).__sidecarChannel as SidecarChannel | undefined
          const handlerId = existingId ?? registry.register(value, partialUrl, { channel })
          if (existingId) registry.update(existingId, value, partialUrl, { channel })
          handlerIds.push(handlerId)
          // Generate inline JS: __rc('h_0', event_data) or __rc('h_0', event_data, partialUrl)
          const sidecarArgAttr = (value as any).__sidecarArgAttr as string | undefined
          const sidecarArgExprOverride = (value as any).__sidecarArgExpr as string | undefined
          const needsValue = !!sidecarArgAttr || !!sidecarArgExprOverride || canonicalKey === 'onChange' || canonicalKey === 'onInput' || canonicalKey === 'onSubmit'
          const valueExpr = `((this&&this.type==='checkbox')?this.checked:this.value)`
          const submitExpr = `(function(f){var o={};new FormData(f).forEach(function(v,k){if(o[k]!==undefined)o[k]=Array.isArray(o[k])?o[k].concat([v]):[o[k],v];else o[k]=v});return o})(this)`
          const sidecarArgExpr = sidecarArgExprOverride || (sidecarArgAttr
            ? `(function(e){try{return JSON.parse(e.getAttribute('${sidecarArgAttr}')||'null')}catch(_){return null}})(this)`
            : undefined)
          const argExpr = sidecarArgExpr || (canonicalKey === 'onSubmit' ? submitExpr : valueExpr)
          const prefix = canonicalKey === 'onSubmit' ? `event&&event.preventDefault();` : ''
          const channelArg = channel ? `,'${channel}'` : ''
          if (partialUrl) {
            newAttrs[domEvent] = needsValue
              ? `${prefix}__rc('${handlerId}',${argExpr},'${partialUrl}'${channelArg})`
              : `${prefix}__rc('${handlerId}',null,'${partialUrl}'${channelArg})`
          } else {
            newAttrs[domEvent] = needsValue
              ? `${prefix}__rc('${handlerId}',${argExpr}${channel ? `,null,'${channel}'` : ''})`
              : channel ? `${prefix}__rc('${handlerId}',null,null,'${channel}')` : `${prefix}__rc('${handlerId}')`
          }
        }
      }
    } else {
      newAttrs[key] = value
    }
  }

  return { attrs: newAttrs, handlerIds }
}

// ── Server-side handler helpers ──────────────────────────────────────────

function mergeHeaderQuery(target: Record<string, any>, headerValue: unknown): Record<string, any> {
  if (typeof headerValue !== 'string' || headerValue.length === 0) return target
  const search = headerValue.startsWith('?') ? headerValue.slice(1) : headerValue
  for (const [key, value] of new URLSearchParams(search)) {
    target[key] = value
  }
  return target
}

function readHeader(headers: Record<string, any> | undefined, name: string): string | undefined {
  if (!headers) return undefined
  const direct = headers[name]
  if (typeof direct === 'string') return direct
  const key = Object.keys(headers).find(item => item.toLowerCase() === name.toLowerCase())
  const value = key ? headers[key] : undefined
  return typeof value === 'string' ? value : undefined
}

function applyExpressCookies(res: any, cookies: string[] | undefined): void {
  if (!cookies || cookies.length === 0) return
  const existing = typeof res.getHeader === 'function' ? res.getHeader('Set-Cookie') : undefined
  const merged = Array.isArray(existing)
    ? [...existing, ...cookies]
    : existing
      ? [String(existing), ...cookies]
      : cookies
  res.setHeader('Set-Cookie', merged)
}

function applyFastifyCookies(reply: any, cookies: string[] | undefined): void {
  if (!cookies || cookies.length === 0) return
  const existing = typeof reply.getHeader === 'function' ? reply.getHeader('Set-Cookie') : undefined
  const merged = Array.isArray(existing)
    ? [...existing, ...cookies]
    : existing
      ? [String(existing), ...cookies]
      : cookies
  reply.header('Set-Cookie', merged)
}

function applyCookiePatchToHeaders(headers: Record<string, any>, cookies: string[] | undefined): void {
  if (!cookies || cookies.length === 0) return
  const existingKey = Object.keys(headers).find((key) => key.toLowerCase() === 'cookie')
  const jar: Record<string, string> = {}
  const existing = existingKey ? String(headers[existingKey] || '') : ''
  for (const part of existing.split(';')) {
    const index = part.indexOf('=')
    if (index <= 0) continue
    const key = part.slice(0, index).trim()
    if (key) jar[key] = part.slice(index + 1).trim()
  }
  for (const cookie of cookies) {
    const first = cookie.split(';', 1)[0] || ''
    const index = first.indexOf('=')
    if (index <= 0) continue
    const key = decodeURIComponent(first.slice(0, index).trim())
    const value = first.slice(index + 1).trim()
    if (cookie.toLowerCase().includes('max-age=0')) delete jar[key]
    else jar[key] = value
  }
  const next = Object.entries(jar).map(([key, value]) => `${key}=${value}`).join('; ')
  if (next) headers[existingKey ?? 'cookie'] = next
  else if (existingKey) delete headers[existingKey]
}

function getRequestPartialPath(headers: Record<string, any> | undefined): string | undefined {
  return typeof headers?.['x-reactor-partial'] === 'string'
    ? headers['x-reactor-partial']
    : undefined
}

function applyClientPatchToHeaders(
  headers: Record<string, any>,
  clientPatch: Record<string, Record<string, string | null>> | undefined,
): void {
  if (!clientPatch) return
  const existingKey = Object.keys(headers).find((key) => key.toLowerCase() === 'x-reactor-client-values')
  let pushed: Record<string, Record<string, string>> = {}
  const raw = existingKey ? headers[existingKey] : undefined
  if (typeof raw === 'string' && raw.length > 0) {
    try {
      const parsed = JSON.parse(raw)
      if (parsed && typeof parsed === 'object') pushed = parsed
    } catch {}
  }
  for (const [source, values] of Object.entries(clientPatch)) {
    if (!pushed[source]) pushed[source] = {}
    for (const [key, value] of Object.entries(values || {})) {
      if (value === null || value === undefined) delete pushed[source][key]
      else pushed[source][key] = String(value)
    }
    if (Object.keys(pushed[source]).length === 0) delete pushed[source]
  }
  if (Object.keys(pushed).length === 0) {
    if (existingKey) delete headers[existingKey]
  } else {
    headers[existingKey ?? 'x-reactor-client-values'] = JSON.stringify(pushed)
  }
}

async function renderPartialPayload(
  registry: SidecarRegistry,
  partialPath: string | undefined,
  query: Record<string, any> | undefined,
  headers: Record<string, any> | undefined,
  queryPatch: Record<string, string | null> | undefined,
  clientPatch: Record<string, Record<string, string | null>> | undefined,
): Promise<Record<string, any> | null> {
  if (!partialPath) return null
  const responderId = partialPath.startsWith('/__island/') ? partialPath.slice('/__island/'.length) : null
  const entry = responderId ? registry.getResponder(responderId) : registry.getResponderByPath(partialPath)
  if (!entry) return null
  const writerNode = registry.renderResponder(entry.id)
  const renderQuery = { ...(query || {}) } as Record<string, string>
  const qs = new URLSearchParams(renderQuery).toString()
  const renderHeaders = { ...(headers || {}) }
  applyClientPatchToHeaders(renderHeaders, clientPatch)
  const result = await executeWriterAsync(writerNode, {
    request: { method: 'GET', url: qs ? `${partialPath}?${qs}` : partialPath, path: partialPath, query: renderQuery, headers: renderHeaders, params: {} },
    sidecar: registry,
    partialUrl: partialPath,
  })
  return {
    __partial: partialPath,
    __html: result.html,
    __query: queryPatch,
    __client: clientPatch,
    __mode: entry.mode ?? 'replace',
    __merge: entry.mergeId,
    __replace: entry.replaceId,
    __script: registry.getRefreshScript() || undefined,
  }
}

function applyQueryPatchToRequest(query: Record<string, any> | undefined, queryPatch: Record<string, string | null> | undefined): void {
  if (!queryPatch || !query || typeof query !== 'object') return
  for (const [key, value] of Object.entries(queryPatch)) {
    if (value === null) delete query[key]
    else query[key] = value
  }
}

/**
 * Create an Express middleware that handles /__rc/:handlerId requests.
 *
 * Usage:
 * ```ts
 * const sidecar = getSidecarRegistry('myCenter')
 * app.post('/__rc/:handlerId', sidecar.expressHandler())
 * ```
 */
export function createExpressHandler(registry: SidecarRegistry) {
  return async (req: any, res: any) => {
    const handlerId = req.params.handlerId
    // Check if this is a server function call (sfn_N prefix)
    if (handlerId.startsWith('sfn_')) {
      const entry = registry.getServerFn(handlerId)
      if (!entry) {
        res.status(404).json({ __error: 'Unknown server function' })
        return
      }
      try {
        req.query = mergeHeaderQuery({ ...(req.query || {}) }, req.headers?.['x-reactor-query'])
        const result = await registry.executeServerFn(handlerId, req.body, { sessionId: readHeader(req.headers, 'x-reactor-session') })
        const queryPatch = registry.consumeQueryPatch()
        const cookiePatch = registry.consumeCookiePatch()
        const clientPatch = registry.consumeClientValuePatch()
        applyExpressCookies(res, cookiePatch)
        if (!req.headers) req.headers = {}
        applyCookiePatchToHeaders(req.headers, cookiePatch)
        applyQueryPatchToRequest(req.query, queryPatch)
        const partialPayload = await renderPartialPayload(registry, getRequestPartialPath(req.headers), req.query, req.headers, queryPatch, clientPatch)
        if (partialPayload) {
          applyExpressCookies(res, registry.consumeCookiePatch())
          res.json({ __result: result ?? null, ...partialPayload })
          return
        }
        res.json({ __result: result ?? null, __query: queryPatch, __client: clientPatch })
      } catch (err: any) {
        res.status(500).json({ __error: err.message || 'Internal error' })
      }
      return
    }
    // Regular sidecar handler
    if (!registry.has(handlerId)) {
      res.status(404).json({ error: 'Unknown handler' })
      return
    }
    try {
      req.query = mergeHeaderQuery({ ...(req.query || {}) }, req.headers?.['x-reactor-query'])
      const args = req.body
      await registry.execute(handlerId, args)
      const queryPatch = registry.consumeQueryPatch()
      const cookiePatch = registry.consumeCookiePatch()
      const clientPatch = registry.consumeClientValuePatch()
      applyExpressCookies(res, cookiePatch)
      if (!req.headers) req.headers = {}
      applyCookiePatchToHeaders(req.headers, cookiePatch)
      applyQueryPatchToRequest(req.query, queryPatch)
      // Check for partial refresh
      const handler = registry.get(handlerId)
      const requestPartialPath = getRequestPartialPath(req.headers)
      const partialPath = handler?.partialUrl || requestPartialPath
      const partialPayload = await renderPartialPayload(registry, partialPath, req.query, req.headers, queryPatch, clientPatch)
      if (partialPayload) {
        applyExpressCookies(res, registry.consumeCookiePatch())
        res.json(partialPayload)
        return
      }
      res.json({ ok: true, __query: queryPatch, __client: clientPatch })
    } catch (err: any) {
      res.status(500).json({ error: err.message || 'Internal error' })
    }
  }
}

/**
 * Create a Fastify route handler for /__rc/:handlerId.
 *
 * Usage:
 * ```ts
 * const sidecar = getSidecarRegistry('myCenter')
 * fastify.post('/__rc/:handlerId', createFastifyHandler(sidecar))
 * ```
 */
export function createFastifyHandler(registry: SidecarRegistry) {
  return async (req: any, reply: any) => {
    const handlerId = (req.params as any).handlerId
    // Check if this is a server function call (sfn_N prefix)
    if (handlerId.startsWith('sfn_')) {
      const entry = registry.getServerFn(handlerId)
      if (!entry) {
        reply.code(404).send({ __error: 'Unknown server function' })
        return
      }
      try {
        req.query = mergeHeaderQuery({ ...((req.query as any) || {}) }, req.headers?.['x-reactor-query'])
        const result = await registry.executeServerFn(handlerId, req.body, { sessionId: readHeader(req.headers, 'x-reactor-session') })
        const queryPatch = registry.consumeQueryPatch()
        const cookiePatch = registry.consumeCookiePatch()
        const clientPatch = registry.consumeClientValuePatch()
        applyFastifyCookies(reply, cookiePatch)
        if (!req.headers) req.headers = {}
        applyCookiePatchToHeaders(req.headers, cookiePatch)
        applyQueryPatchToRequest(req.query as any, queryPatch)
        const partialPayload = await renderPartialPayload(registry, getRequestPartialPath(req.headers), req.query as any, req.headers, queryPatch, clientPatch)
        if (partialPayload) {
          applyFastifyCookies(reply, registry.consumeCookiePatch())
          reply.send({ __result: result ?? null, ...partialPayload })
          return
        }
        reply.send({ __result: result ?? null, __query: queryPatch, __client: clientPatch })
      } catch (err: any) {
        reply.code(500).send({ __error: err.message || 'Internal error' })
      }
      return
    }
    // Regular sidecar handler
    if (!registry.has(handlerId)) {
      reply.code(404).send({ error: 'Unknown handler' })
      return
    }
    try {
      req.query = mergeHeaderQuery({ ...((req.query as any) || {}) }, req.headers?.['x-reactor-query'])
      const args = req.body
      await registry.execute(handlerId, args)
      const queryPatch = registry.consumeQueryPatch()
      const cookiePatch = registry.consumeCookiePatch()
      const clientPatch = registry.consumeClientValuePatch()
      applyFastifyCookies(reply, cookiePatch)
      if (!req.headers) req.headers = {}
      applyCookiePatchToHeaders(req.headers, cookiePatch)
      applyQueryPatchToRequest(req.query as any, queryPatch)
      // Check for partial refresh
      const handler = registry.get(handlerId)
      const requestPartialPath = getRequestPartialPath(req.headers)
      const partialPath = handler?.partialUrl || requestPartialPath
      const partialPayload = await renderPartialPayload(registry, partialPath, req.query as any, req.headers, queryPatch, clientPatch)
      if (partialPayload) {
        applyFastifyCookies(reply, registry.consumeCookiePatch())
        reply.send(partialPayload)
        return
      }
      reply.send({ ok: true, __query: queryPatch, __client: clientPatch })
    } catch (err: any) {
      reply.code(500).send({ error: err.message || 'Internal error' })
    }
  }
}
