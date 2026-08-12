/**
 * ReactorCenter — manages reactor instances, dispatches events, coordinates rendering.
 *
 * Like a React root but for server events. Each center is a standalone
 * event-processing pipeline that routes events to matching reactors.
 *
 * Reactors return Writer trees (instruction sets). Top-level registered
 * components are called by dispatch; nested JSX function components are
 * DynamicWriter placeholders that execute during render.
 *
 * With the standard Writer interface, each node implements write(ctx)/execute(ctx).
 */

import type {
  AnyServerEvent, Writer, WriterNode,
  ReactorComponent, ReactorInstance, ReactorCenter, HookContext,
  RequestEvent, WsRequestEvent,
  ChannelPort, ChannelInfo,
  ReactorRegisterOptions,
} from './types.js'
import { getSidecarRegistry, type SidecarRegistry } from './sidecar.js'
import { RenderMode } from './types.js'
import { sym, EventSymSet, SYM_REQUEST_HTTP, SYM_REQUEST_WS, SYM_WILDCARD, SYM_STATIC, SYM_TEXTWRITER, SYM_STREAMWRITER, SYM_EDGE, SYM_SEQ, SYM_HTMLELE, SYM_SESSION, SYM_PROVIDER, SYM_AUTOWIRE, SYM_DYNAMIC, SYM_ISLAND } from './sym.js'
import { SeqWriter, HtmlEleWriter, SessionWriter, ProviderWriter, AutowireWriter, DynamicWriter, IslandWriter, type ProviderInfo, isCacheable, buildMergedCache, reconcileWriter, rebuildDirtyCache, invalidateCache } from './jsx-runtime.js'
import type { WriterContext } from './types.js'
import { setCurrentContext, flushEffects, getCurrentContext } from './hooks.js'
import { getSubSessionContext, registerSessionContext, deleteSubSession as _deleteSubSession } from './session-registry.js'
export { _deleteSubSession as deleteSubSession }

// Sub-session registry imported from session-registry.ts (shared with jsx-runtime)

let instanceCounter = 0

/**
 * Create a new ReactorCenter.
 */
export function createReactorCenter(id?: string): ReactorCenter {
  const centerId = id || `center_${++instanceCounter}`
  const instances = new Map<string, ReactorInstance>()

  const center: ReactorCenter = {
    id: centerId,

    register(eventTypes: string[], component: ReactorComponent<any, any>, opts?: ReactorRegisterOptions): ReactorInstance {
      const instanceId = `${centerId}_reactor_${++instanceCounter}`
      const renderMode = _resolveRenderMode(opts)
      const context: HookContext = {
        event: null,
        stateSlots: [],
        hookIndex: 0,
        effects: [],
        cleanups: [],
        memos: new Map(),
        refs: new Map(),
        providers: [],
        dirty: false,
        renderMode,
        isDirect: renderMode === RenderMode.Direct,
        centerId,
        sessionId: instanceId,
        componentSource: component.toString(),
        sessionValues: new Map(),
        sidecar: (opts as any)?.sidecar ?? getSidecarRegistry(centerId),
      }
      registerSessionContext(instanceId, context)

      const instance: ReactorInstance = {
        id: instanceId,
        component,
        context,
        writer: null,
        eventTypes,
        active: true,
        sync: opts?.sync ?? false,
        renderMode,
        _eventSymSet: new EventSymSet(eventTypes),
      }

      instances.set(instanceId, instance)
      return instance
    },

    registerSync(eventTypes: string[], component: ReactorComponent<any, any>, opts?: Omit<ReactorRegisterOptions, 'sync'>): ReactorInstance {
      return center.register(eventTypes, component, { ...opts, sync: true })
    },

    registerDirect(eventTypes: string[], component: ReactorComponent<any, any>, opts?: Omit<ReactorRegisterOptions, 'renderMode' | 'mode'>): ReactorInstance {
      // Compatibility alias; prefer register/registerSync with { mode: 'direct' } in new code.
      return center.register(eventTypes, component, { ...opts, renderMode: RenderMode.Direct, mode: RenderMode.Direct })
    },

    registerInterceptor(eventTypes: string[], interceptor: (event: AnyServerEvent) => WriterNode | Promise<WriterNode> | null): ReactorInstance {
      const instanceId = `${centerId}_interceptor_${++instanceCounter}`
      const context: HookContext = {
        event: null,
        stateSlots: [],
        hookIndex: 0,
        effects: [],
        cleanups: [],
        memos: new Map(),
        refs: new Map(),
        providers: [],
        dirty: false,
        renderMode: RenderMode.Direct,
        isDirect: true,
        centerId,
        sessionId: instanceId,
        componentSource: 'interceptor',
        sessionValues: new Map(),
        sidecar: getSidecarRegistry(centerId),
      }
      registerSessionContext(instanceId, context)

      const instance: ReactorInstance = {
        id: instanceId,
        component: (() => null) as any,
        context,
        writer: null,
        eventTypes,
        active: true,
        sync: false,
        renderMode: RenderMode.Direct,
        _eventSymSet: new EventSymSet(eventTypes),
        interceptor,
      }

      instances.set(instanceId, instance)
      return instance
    },

    unregister(instance: ReactorInstance): void {
      instance.active = false
      for (const cleanup of instance.context.cleanups) {
        if (cleanup) cleanup()
      }
      instances.delete(instance.id)
    },

    dispatch(event: AnyServerEvent): WriterNode[] | Promise<WriterNode[]> {
      const results: WriterNode[] = []
      let hasAsync = false
      const pendingPromises: Promise<void>[] = []
      const eventSym = sym(event.type)

      for (const instance of instances.values()) {
        if (!instance.active) continue
        // O(1) u32 symbol comparison instead of O(n) string scan
        const symSet = instance._eventSymSet!
        if (!symSet.has(eventSym) && !symSet.hasWildcard()) continue

        // Interceptor fast path: if instance has an interceptor, call it instead of the component.
        // Interceptor returns WriterNode (handled), Promise<WriterNode> (async), or null (fall through to next).
        if (instance.interceptor) {
          instance.context.event = event
          instance.context.response = { headers: {} }
          instance.context.clientValueRefs = []
          setCurrentContext(instance.context)
          try {
            const intercepted = instance.interceptor(event)
            if (intercepted instanceof Promise) {
              hasAsync = true
              pendingPromises.push(intercepted.then((writer) => {
                if (writer) _finishDispatch(instance, writer, results)
              }))
            } else if (intercepted) {
              _finishDispatch(instance, intercepted, results)
            }
            // null = fall through to next instance
          } catch (err) {
            console.error(`[server-reactor] Error in interceptor ${instance.id}:`, err)
            results.push(null)
          } finally {
            instance.context.event = null
            instance.context.response = undefined
            setCurrentContext(null)
          }
          continue
        }

        // Set up hook context
        instance.context.event = event
        instance.context.response = { headers: {} }
        instance.context.clientValueRefs = []
        instance.context.componentSource = instance.component.toString()
        // Set transport type based on event
        const isHttpReq = eventSym === SYM_REQUEST_HTTP
        const isWsReq = eventSym === SYM_REQUEST_WS
        instance.context.transport = isWsReq ? 'ws' : isHttpReq ? 'http' : undefined
        setCurrentContext(instance.context)

        let instanceAsync = false
        try {
          // Build props for the top-level component.
          // For request:http and request:ws events, pass the request unpack object as props
          // so the component can receive it directly (design: "从属性里面去接收")
          // Optimization: use a lazy proxy instead of spreading to avoid object allocation
          let props: Record<string, any> = {}
          if (isHttpReq || isWsReq) {
            const req = (event as RequestEvent | WsRequestEvent).data
            props = _requestProps(req)
          }

          // Execute the reactor component — returns a basic node tree (sync or async)
          const maybePromise = instance.component(props)
          if (maybePromise instanceof Promise) {
            hasAsync = true
            instanceAsync = true
            pendingPromises.push(maybePromise.then(async (writer) => {
              flushEffects(instance.context)
              _finishDispatch(instance, writer, results)
            }))
            continue
          }

          // Sync path — no Promise overhead, tree is already fully resolved
          flushEffects(instance.context)
          _finishDispatch(instance, maybePromise, results)
        } catch (err) {
          console.error(`[server-reactor] Error in reactor ${instance.id}:`, err)
          results.push(null)
        } finally {
          // Sync path: clear context for this instance immediately
          // Async path: context cleared after async completion
          if (!instanceAsync) {
            instance.context.event = null
            instance.context.response = undefined
            setCurrentContext(null)
          }
        }
      }

      if (!hasAsync) return results
      return Promise.all(pendingPromises).then(() => {
        // Clear contexts for all instances after async completion
        for (const inst of instances.values()) {
          inst.context.event = null
          inst.context.response = undefined
        }
        setCurrentContext(null)
        return results
      })
    },

    dispatchSync(event: AnyServerEvent): WriterNode[] {
      const results: WriterNode[] = []
      const eventSym = sym(event.type)

      for (const instance of instances.values()) {
        if (!instance.active) continue
        const symSet = instance._eventSymSet!
        if (!symSet.has(eventSym) && !symSet.hasWildcard()) continue

        instance.context.event = event
        instance.context.response = { headers: {} }
        instance.context.clientValueRefs = []
        instance.context.componentSource = instance.component.toString()
        instance.context.transport = eventSym === SYM_REQUEST_WS ? 'ws' : eventSym === SYM_REQUEST_HTTP ? 'http' : undefined
        setCurrentContext(instance.context)

        try {
          const isWsReqD = eventSym === SYM_REQUEST_WS
          const props = (eventSym === SYM_REQUEST_HTTP || isWsReqD)
            ? _requestProps((event as RequestEvent | WsRequestEvent).data)
            : {}

          const writer = instance.component(props)
          // Sync path: writer must not be a Promise
          if (writer && (writer as any).kind === undefined && typeof (writer as any).then === 'function') {
            throw new Error(`dispatchSync: instance ${instance.id} returned async result — use dispatch() instead`)
          }

          flushEffects(instance.context)
          _finishDispatch(instance, writer as WriterNode, results)
        } catch (err) {
          console.error(`[server-reactor] Error in reactor ${instance.id}:`, err)
          results.push(null)
        } finally {
          instance.context.event = null
          instance.context.response = undefined
          setCurrentContext(null)
        }
      }
      return results
    },

    getInstance(id: string): ReactorInstance | undefined {
      return instances.get(id)
    },

    shutdown(): void {
      for (const instance of instances.values()) {
        instance.active = false
        for (const cleanup of instance.context.cleanups) {
          if (cleanup) cleanup()
        }
      }
      instances.clear()
    },
  }

  return center
}

/**
 * Create a zero-allocation props object for request:http events.
 * Instead of spreading { ...req, request: req } (which allocates a new object + copies all fields),
 * this returns a lightweight wrapper that delegates field access via prototype chain.
 * The req object is set as the prototype, so props.path, props.method etc. resolve
 * via JS property lookup without copying. Only `request` is added as an own property.
 */
function _requestProps(req: import('./types.js').RequestUnpack): Record<string, any> {
  const props: Record<string, any> = Object.create(req as Record<string, any>)
  props.request = req
  return props
}

function _resolveRenderMode(opts?: ReactorRegisterOptions): RenderMode {
  const mode = opts?.mode ?? opts?.renderMode ?? RenderMode.Cached
  return mode === RenderMode.Direct ? RenderMode.Direct : RenderMode.Cached
}

/**
 * Finish dispatch for a single instance: cache building + store result.
 * Extracted to avoid code duplication between sync and async paths.
 */
function _finishDispatch(instance: ReactorInstance, resolved: WriterNode, results: WriterNode[]): void {
  _attachResponse(resolved, instance.context.response)
  _attachRenderMode(resolved, instance.renderMode ?? RenderMode.Cached)
  if (resolved === null || resolved === undefined || resolved === false) {
    instance.writer = null
    results.push(null)
    return
  }

  // Direct mode: every request already reran the registered component and
  // built a fresh WriterNode. Do not reuse the previous tree, reconcile it,
  // or build template cache; the executor will run the writer directly.
  if (instance.renderMode === RenderMode.Direct) {
    instance.writer = null
    results.push(resolved as WriterNode)
    return
  }

  // API fast path: if root writer is marked _isApi, skip reconciliation + cache building.
  // API responses are stateless JSON — no reuse across dispatches.
  if (resolved && typeof resolved === 'object' && (resolved as any)._isApi === true) {
    instance.writer = null
    results.push(resolved)
    return
  }

  const ctx: WriterContext = {}
  instance.context.dirty = false

  if (instance.writer !== null) {
    const resolvedWriter = resolved as Writer
    const oldWriter = instance.writer as Writer
    const rootKs = (resolvedWriter as any)._kindSym
    const oldRootKs = (oldWriter as any)._kindSym
    if (rootKs === oldRootKs) {
      // Always reconcile — even when useValue set dirty, the component
      // re-ran and produced a new tree. Reconciliation detects which
      // subtrees actually changed and only rebuilds those.
      reconcileWriter(resolvedWriter, oldWriter)
      if (resolvedWriter._dirty) {
        rebuildDirtyCache(resolvedWriter, ctx)
      }
    } else {
      buildMergedCache(resolvedWriter, ctx)
    }
  } else {
    buildMergedCache(resolved, ctx)
  }
  instance.writer = resolved
  results.push(resolved)
}

function _attachResponse(writer: WriterNode, response: HookContext['response']): void {
  if (!writer || typeof writer !== 'object' || !response) return
  ;(writer as any)._response = {
    ...response,
    headers: { ...(response.headers || {}) },
  }
}

function _attachRenderMode(writer: WriterNode, renderMode: RenderMode): void {
  if (!writer || typeof writer !== 'object') return
  ;(writer as any)._renderMode = renderMode
  ;(writer as any)._isDirect = renderMode === RenderMode.Direct
}

// ── Channel Session (generic) ──────────────────────────────────────────

/**
 * A channel session wraps a ChannelPort with its own ReactorCenter.
 * The root component is called on every channel:message event.
 * The component's writer tree output is serialized and sent back via the port.
 * State (useState) persists across messages within the same session.
 *
 * This is the generic abstraction — WS, TCP, QUIC sessions are all
 * built on top of createChannelSession with their own ChannelPort adapters
 * and channel-specific hooks/props.
 *
 * Usage:
 *   const session = createChannelSession(component, port, { channelType: 'ws', connectionId: 'c1' })
 *   session.open()
 *   // port.onMessage → session.message(msg)
 *   // port.onClose → session.close()
 */
export interface ChannelSession {
  /** Open the session — dispatches channel:open event */
  open(): Promise<string>
  /** Handle an incoming message — dispatches channel:message, returns component output */
  message(message: string | Buffer): Promise<string>
  /** Close the session — dispatches channel:close, shuts down center */
  close(reason?: string): Promise<string>
  /** Force shutdown without close event */
  shutdown(): void
}

export interface ChannelSessionOptions {
  /** Channel type identifier (e.g. 'ws', 'tcp', 'quic') */
  channelType: string
  /** Connection ID */
  connectionId: string
  /** Channel-type-specific metadata */
  meta?: Record<string, any>
  /** Optional override for event types (default: channel:open/message/close) */
  eventTypes?: {
    open?: string
    message?: string
    close?: string
  }
  /** Optional callback to intercept output before sending to port */
  onOutput?: (output: string) => string
}

export function createChannelSession(
  component: ReactorComponent<any, any>,
  port: ChannelPort,
  opts: ChannelSessionOptions,
): ChannelSession {
  const center = createReactorCenter(`ch_${opts.channelType}_${++instanceCounter}`)
  const evtTypes = opts.eventTypes ?? {}
  const openType = evtTypes.open ?? 'channel:open'
  const messageType = evtTypes.message ?? 'channel:message'
  const closeType = evtTypes.close ?? 'channel:close'

  center.register([openType, messageType, closeType], component)

  async function dispatchAndGetOutput(event: AnyServerEvent): Promise<string> {
    const writers = await center.dispatch(event)
    const writer = writers[0] ?? null
    let output = ''
    if (writer && typeof writer === 'object' && 'write' in writer) {
      output = (writer as Writer).write({})
      const finalOutput = opts.onOutput ? opts.onOutput(output) : output
      port.send(finalOutput)
    }
    return output
  }

  const channelInfo: ChannelInfo = {
    channelType: opts.channelType,
    connectionId: opts.connectionId,
    meta: opts.meta,
  }

  return {
    async open() {
      return dispatchAndGetOutput({
        type: openType,
        timestamp: Date.now(),
        source: opts.connectionId,
        data: channelInfo,
      })
    },
    async message(message) {
      return dispatchAndGetOutput({
        type: messageType,
        timestamp: Date.now(),
        source: opts.connectionId,
        data: { connectionId: opts.connectionId, message, channelType: opts.channelType },
      })
    },
    async close(reason) {
      const output = await dispatchAndGetOutput({
        type: closeType,
        timestamp: Date.now(),
        source: opts.connectionId,
        data: { connectionId: opts.connectionId, channelType: opts.channelType, reason },
      })
      center.shutdown()
      return output
    },
    shutdown() {
      center.shutdown()
    },
  }
}
