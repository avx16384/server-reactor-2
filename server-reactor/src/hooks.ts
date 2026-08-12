/**
 * Hooks for server-reactor components.
 *
 * Like React hooks but for server-side event-driven rendering.
 * useEvent / useRequest are the primary entry points for event data.
 */

import type { AnyServerEvent, RequestEvent, WsRequestEvent, ChannelOpenEvent, ChannelMessageEvent, ChannelCloseEvent, ChannelInfo, HookContext, Writer, WriterNode, TransportType, SimpleRequest, ResponseInfo } from './types.js'
import { RenderMode } from './types.js'
import type { ProviderInfo } from './jsx-runtime.js'
import { DynamicWriter, IslandWriter, providerWriter, seq } from './jsx-runtime.js'
import type { BypassLinkInfo, ISidecarHandlerPolicy, ResponderEntry, ServerFunctionHandle } from './sidecar.js'
import { setClientAuthorContextProvider } from './sidecar.js'
import { getChannelLeaseRegistry, type ChannelLease, type ChannelLeaseApplyMode, type ChannelLeaseDirection, type ChannelLeaseRegistry } from './channel-lease.js'
import { deleteSubSession, getSessionContext, hasSessionContext, listSessionChildren } from './session-registry.js'

// ── Current Execution Context ─────────────────────────────────────────

let currentContext: HookContext | null = null

setClientAuthorContextProvider(() => currentContext)

/** Set the current hook context (called by ReactorCenter before component execution) */
export function setCurrentContext(ctx: HookContext | null): void {
  currentContext = ctx
  if (ctx) ctx.hookIndex = 0
}

/** Get the current hook context */
export function getCurrentContext(): HookContext | null {
  return currentContext
}

function restoreCurrentContext(ctx: HookContext | null): void {
  currentContext = ctx
}

/** Advance the hook index and return the current slot */
function nextSlot(): { index: number; context: HookContext } {
  if (!currentContext) throw new Error('Hooks can only be called inside a reactor component')
  const ctx = currentContext
  const index = ctx.hookIndex
  ctx.hookIndex++
  while (ctx.stateSlots.length <= index) ctx.stateSlots.push(undefined)
  return { index, context: ctx }
}

// ── Session Context Hooks ─────────────────────────────────────────────

export type SessionPath = string | SessionNode

export interface SessionNode {
  readonly id: string
  readonly parentId?: string
  readonly exists: boolean
  run<T>(fn: () => T): T
}

export interface SessionTree {
  current(): SessionNode
  get(path?: string): SessionNode
  parent(path?: string): SessionNode | null
  children(path?: string): SessionNode[]
  exists(path?: string): boolean
  run<T>(path: string | undefined, fn: () => T): T
  delete(path: string): boolean
}

function requireCurrentSessionContext(): HookContext {
  if (!currentContext) throw new Error('Session APIs can only be used inside a reactor component')
  if (!currentContext.sessionId) throw new Error('Current hook context does not have a session id')
  return currentContext
}

function resolveSessionId(pathOrSession?: SessionPath, base: HookContext = requireCurrentSessionContext()): string {
  if (!pathOrSession || pathOrSession === '.') return base.sessionId!
  if (typeof pathOrSession !== 'string') return pathOrSession.id
  const path = pathOrSession.trim()
  if (!path || path === '.') return base.sessionId!
  if (path === '..') {
    if (!base.parentSessionId) throw new Error('Session path ".." has no parent session')
    return base.parentSessionId
  }
  if (path.startsWith('../')) {
    let cursor: HookContext | undefined = base
    let rest = path
    while (rest.startsWith('../')) {
      if (!cursor?.parentSessionId) throw new Error(`Session path "${path}" has no parent session`)
      cursor = getSessionContext(cursor.parentSessionId)
      rest = rest.slice(3)
    }
    if (!rest || rest === '.') {
      if (!cursor?.sessionId) throw new Error(`Session path "${path}" could not be resolved`)
      return cursor.sessionId
    }
    return rest
  }
  if (path.startsWith('/')) {
    const segments = path.split('/').filter(Boolean)
    if (segments.length === 0) return base.sessionId!
    if (segments[0] === 'parent') {
      if (!base.parentSessionId) throw new Error(`Session path "${path}" has no parent session`)
      return segments[1] ?? base.parentSessionId
    }
    return segments[segments.length - 1]
  }
  return path
}

function makeSessionNode(sessionId: string): SessionNode {
  const ctx = getSessionContext(sessionId)
  return {
    id: sessionId,
    parentId: ctx?.parentSessionId,
    exists: !!ctx,
    run<T>(fn: () => T): T {
      return runOnSession(sessionId, fn)
    },
  }
}

export function runOnSession<T>(fn: () => T): T
export function runOnSession<T>(sessionOrPath: SessionPath | undefined, fn: () => T): T
export function runOnSession<T>(sessionOrPath: SessionPath | (() => T) | undefined, fn?: () => T): T {
  const base = requireCurrentSessionContext()
  const callback = typeof sessionOrPath === 'function' ? sessionOrPath as () => T : fn
  if (!callback) throw new Error('runOnSession() requires a callback')
  const sessionId = typeof sessionOrPath === 'function' ? base.sessionId! : resolveSessionId(sessionOrPath, base)
  const target = getSessionContext(sessionId)
  if (!target) throw new Error(`Session "${sessionId}" does not exist`)

  const savedContext = currentContext
  const savedTargetIndex = target.hookIndex
  restoreCurrentContext(target)
  try {
    return callback()
  } finally {
    target.hookIndex = savedTargetIndex
    restoreCurrentContext(savedContext)
  }
}

export function useSession(path?: string): SessionNode {
  const { context } = nextSlot()
  return makeSessionNode(resolveSessionId(path, context))
}

export function useSessionTree(): SessionTree {
  const { context } = nextSlot()
  return {
    current() {
      return makeSessionNode(context.sessionId!)
    },
    get(path?: string) {
      return makeSessionNode(resolveSessionId(path, context))
    },
    parent(path?: string) {
      const node = makeSessionNode(resolveSessionId(path, context))
      return node.parentId ? makeSessionNode(node.parentId) : null
    },
    children(path?: string) {
      return listSessionChildren(resolveSessionId(path, context)).map(makeSessionNode)
    },
    exists(path?: string) {
      return hasSessionContext(resolveSessionId(path, context))
    },
    run<T>(path: string | undefined, fn: () => T): T {
      return runOnSession(resolveSessionId(path, context), fn)
    },
    delete(path: string): boolean {
      const sessionId = resolveSessionId(path, context)
      if (sessionId === context.sessionId) return false
      if (!hasSessionContext(sessionId)) return false
      deleteSubSession(sessionId)
      return true
    },
  }
}

// ── Event Hooks ─────────────────────────────────────────────────────────

/**
 * Access the current event being processed.
 * Returns null if no event is being dispatched.
 */
export function useEvent<T extends AnyServerEvent = AnyServerEvent>(): T | null {
  const { context } = nextSlot()
  return (context.event as T) ?? null
}

/**
 * Access the current HTTP request event.
 * Throws if the current event is not an HTTP request.
 */
export function useRequest(): RequestEvent['data'] {
  const { context } = nextSlot()
  if (!context.event || (context.event.type !== 'request:http' && context.event.type !== 'request:ws')) {
    throw new Error('useRequest() can only be used inside a request:http or request:ws event handler')
  }
  return (context.event as RequestEvent | WsRequestEvent).data
}

/**
 * Access mutable response metadata for the current request.
 *
 * This does not create a separate return protocol. Components still return
 * normal WriterNode output; the HTTP adapter reads this metadata after the
 * writer runtime finishes.
 */
export function useResponse(): ResponseInfo {
  const { context } = nextSlot()
  if (!context.response) context.response = { headers: {} }
  if (!context.response.headers) context.response.headers = {}
  return context.response
}

// ── Transport Hooks ──────────────────────────────────────────────────

/**
 * Detect the transport layer that carried the current request.
 *
 * Returns:
 * - 'http' — standard HTTP request/response
 * - 'ws'   — WebSocket frame emulating HTTP
 * - undefined — not a request event
 *
 * Use this to branch logic based on transport, e.g. skip cookie handling on WS.
 *
 * ```tsx
 * const transport = useTransport()
 * if (transport === 'ws') {
 *   // WS-specific logic — no cookies, no HTTP headers
 * } else {
 *   // Full HTTP logic
 * }
 * ```
 */
export function useTransport(): TransportType | undefined {
  const { context } = nextSlot()
  return context.transport
}

/**
 * Transport-agnostic request — works identically on HTTP and WS.
 *
 * Returns a SimpleRequest with only the fields that are meaningful
 * on all transports: method, path, query, params, body.
 * No headers, no cookies — those are HTTP-specific.
 *
 * Components using useSimpleRequest() can run on any transport
 * without changes.
 *
 * ```tsx
 * const req = useSimpleRequest()
 * // Works on both HTTP and WS
 * const user = USERS.find(u => u.id === Number(req.params.id))
 * ```
 */
export function useSimpleRequest(): SimpleRequest {
  const { context } = nextSlot()
  if (!context.event || (context.event.type !== 'request:http' && context.event.type !== 'request:ws')) {
    throw new Error('useSimpleRequest() can only be used inside a request:http or request:ws event handler')
  }
  const data = (context.event as RequestEvent | WsRequestEvent).data
  return {
    method: data.method,
    path: data.path,
    query: data.query,
    params: data.params,
    body: data.body,
  }
}

// ── Channel Hooks (generic) ────────────────────────────────────────────

/**
 * Access the current channel info.
 * Works in channel:open, channel:message, channel:close, and custom channel events
 * (tcp:open, tcp:message, udp:message, quic:close, etc.).
 * Returns { channelType, connectionId, meta? }.
 */
export function useChannel(): ChannelInfo {
  const { context } = nextSlot()
  if (!context.event) {
    throw new Error('useChannel() can only be used inside a channel event handler')
  }
  const event = context.event
  // Standard channel events
  if (event.type === 'channel:open') {
    return (event as ChannelOpenEvent).data
  }
  if (event.type === 'channel:message') {
    const data = (event as ChannelMessageEvent).data
    return { channelType: data.channelType, connectionId: data.connectionId }
  }
  if (event.type === 'channel:close') {
    const data = (event as ChannelCloseEvent).data
    return { channelType: data.channelType, connectionId: data.connectionId }
  }
  // Custom channel events (tcp:open, udp:message, quic:close, etc.)
  // These have data with channelType + connectionId fields
  const data = (event as any).data
  if (data && typeof data === 'object' && 'channelType' in data && 'connectionId' in data) {
    return { channelType: data.channelType, connectionId: data.connectionId, meta: data.meta }
  }
  throw new Error('useChannel() can only be used inside channel event handlers (channel:open, channel:message, channel:close, or custom channel events)')
}

/**
 * Access the current channel message.
 * Works in channel:message events. Returns null for other event types.
 * Returns { message, channelType, connectionId } or null.
 */
export function useChannelMessage(): { message: string | Buffer; channelType: string; connectionId: string } | null {
  const { context } = nextSlot()
  if (!context.event || context.event.type !== 'channel:message') {
    return null
  }
  const data = (context.event as ChannelMessageEvent).data
  return { message: data.message, channelType: data.channelType, connectionId: data.connectionId }
}

// ── State Hooks ────────────────────────────────────────────────────────

/**
 * Reactive state (like React useState).
 * State persists across renders of the same reactor instance.
 */
export function useState<T>(initial: T | (() => T)): [T, (value: T | ((prev: T) => T)) => void] {
  const { index, context } = nextSlot()

  // Initialize if needed
  if (context.stateSlots[index] === undefined) {
    context.stateSlots[index] = typeof initial === 'function' ? (initial as () => T)() : initial
  }

  const value = context.stateSlots[index] as T

  // Setter — queues a re-render
  const setter = (newValue: T | ((prev: T) => T)) => {
    const resolved = typeof newValue === 'function'
      ? (newValue as (prev: T) => T)(context.stateSlots[index] as T)
      : newValue
    context.stateSlots[index] = resolved
  }

  return [value, setter]
}

/**
 * Reducer state (React-compatible useReducer shape).
 */
export function useReducer<R extends (state: any, action: any) => any, I>(
  reducer: R,
  initialArg: I,
  init?: (arg: I) => Parameters<R>[0],
): [Parameters<R>[0], (action: Parameters<R>[1]) => void] {
  const [state, setState] = useState<Parameters<R>[0]>(() => init ? init(initialArg) : initialArg as Parameters<R>[0])
  const dispatch = useCallback((action: Parameters<R>[1]) => {
    setState(prev => reducer(prev, action))
  }, [reducer])
  return [state, dispatch]
}

export interface ReactorContext<T> {
  readonly $$typeof: symbol
  readonly id: string
  readonly defaultValue: T
  Provider: (props: { value: T; children?: WriterNode | WriterNode[] }) => Writer
}

const contextSymbol = Symbol.for('server-reactor.context')
let contextIdCounter = 0

/**
 * Create a React-shaped context backed by server-reactor providers.
 */
export function createContext<T>(defaultValue: T): ReactorContext<T> {
  const id = `react-context:${++contextIdCounter}`
  const context: ReactorContext<T> = {
    $$typeof: contextSymbol,
    id,
    defaultValue,
    Provider(props) {
      const children = normalizeContextChildren(props.children)
      return providerWriter({ id, class: 'react-context', value: props.value }, children)
    },
  }
  return context
}

function normalizeContextChildren(children: WriterNode | WriterNode[] | undefined): Writer {
  if (Array.isArray(children)) {
    return seq(children.filter(child => child && typeof child === 'object' && 'write' in child) as Writer[])
  }
  if (children && typeof children === 'object' && 'write' in children) {
    return children as Writer
  }
  return seq([])
}

/**
 * Consume a React-shaped context. Falls back to the context default value.
 */
export function useContext<T>(contextObject: ReactorContext<T>): T {
  const { context } = nextSlot()
  const providers = context.providers || []
  for (let i = providers.length - 1; i >= 0; i--) {
    const provider = providers[i]
    if (provider.id === contextObject.id && provider.class === 'react-context') {
      return provider.value as T
    }
  }
  return contextObject.defaultValue
}

/**
 * A ref that persists across renders (like React useRef).
 */
export function useRef<T>(initial: T): { current: T } {
  const { index, context } = nextSlot()
  const key = `ref_${index}`
  if (!context.refs.has(key)) {
    context.refs.set(key, { current: initial })
  }
  return context.refs.get(key)!
}

/**
 * Mutable state hook — allows in-place mutation without copying.
 * Returns [state, mutate, markDirty].
 *
 * Unlike useState which requires immutable updates (new Map, new Array),
 * useMutableState lets you mutate the state object directly and then
 * call markDirty() to trigger a cache invalidation.
 *
 * This is dramatically faster for large Maps/objects because it avoids
 * the O(n) copy overhead of `new Map(oldMap)`.
 *
 * Usage:
 *   const [games, mutate, markDirty] = useMutableState(new Map<string, Game>())
 *   // Mutate in-place — no copy needed!
 *   games.set(id, newGame)
 *   markDirty()  // tell reactor state changed
 *
 * The state value is always the same object reference — mutate freely.
 */
export function useMutableState<T>(initial: T | (() => T)): [T, T, () => void] {
  const { index, context } = nextSlot()

  // Initialize if needed
  if (context.stateSlots[index] === undefined) {
    context.stateSlots[index] = typeof initial === 'function' ? (initial as () => T)() : initial
  }

  const value = context.stateSlots[index] as T

  // markDirty — signals that state was mutated and cache should be invalidated
  const markDirty = () => {
    context.dirty = true
  }

  // Return same reference twice for API compatibility [read, write, markDirty]
  return [value, value, markDirty]
}

/**
 * Reactive value box — `obj.value = xxx` auto-marks the instance dirty.
 *
 * Returns a reactive wrapper object with a `.value` property.
 * Writing to `.value` automatically triggers cache invalidation —
 * no need to call markDirty() manually.
 *
 * This is the most ergonomic API for mutable state:
 *   const count = useValue(0)
 *   count.value++           // auto dirty
 *   const games = useValue(new Map<string, Game>())
 *   games.value.set(id, g)  // auto dirty
 *
 * For direct primitive updates, useValue is cleaner than useMutableState:
 *   const count = useValue(0)
 *   count.value = 5         // one line, auto-dirty
 *
 *   // vs useMutableState:
 *   const [count, _, mark] = useMutableState(0)
 *   count = 5; mark()       // two steps
 */
export function useValue<T>(initial: T | (() => T)): { value: T } {
  const { index, context } = nextSlot()

  // Initialize if needed
  if (context.stateSlots[index] === undefined) {
    context.stateSlots[index] = typeof initial === 'function' ? (initial as () => T)() : initial
  }

  // Create or reuse the reactive box (stored in memos for persistence)
  const key = `valbox_${index}`
  let box = context.memos.get(key)?.value as { value: T } | undefined
  if (!box) {
    const ctx = context
    box = {
      get value() { return ctx.stateSlots[index] as T },
      set value(newVal: T) {
        ctx.stateSlots[index] = newVal
        ctx.dirty = true
      },
    }
    context.memos.set(key, { value: box, deps: [] })
  }

  return box
}

export interface UseSessionValueOptions {
  /**
   * leaf: only use the current session context.
   * tree: find the nearest named value from leaf to root, creating in leaf when absent.
   */
  scope?: 'leaf' | 'tree'
}

interface SessionValueOwner<T> {
  context: HookContext
  entry: { value: T }
}

function getInitialValue<T>(initial: T | (() => T)): T {
  return typeof initial === 'function' ? (initial as () => T)() : initial
}

function ensureSessionValueMap(context: HookContext): Map<string, { value: any }> {
  if (!context.sessionValues) context.sessionValues = new Map()
  return context.sessionValues
}

function findSessionValueOwner<T>(context: HookContext, name: string): SessionValueOwner<T> | null {
  let cursor: HookContext | undefined = context
  const seen = new Set<string>()
  while (cursor) {
    const values = ensureSessionValueMap(cursor)
    const entry = values.get(name)
    if (entry) return { context: cursor, entry: entry as { value: T } }
    const parentId = cursor.parentSessionId
    if (!parentId || seen.has(parentId)) break
    seen.add(parentId)
    cursor = getSessionContext(parentId)
  }
  return null
}

/**
 * Named session value with explicit leaf-only or tree-aware lookup.
 *
 * leaf mode stores the value in the current session context only.
 * tree mode walks from the current leaf session toward the root session and
 * binds to the nearest existing owner; if no owner exists, it creates in leaf.
 */
export function useSessionValue<T>(
  name: string,
  initial: T | (() => T),
  options: UseSessionValueOptions = {},
): { value: T } {
  const { index, context } = nextSlot()
  const scope = options.scope ?? 'leaf'
  const boxKey = `sessionval_${index}_${scope}_${name}`

  const leafValues = ensureSessionValueMap(context)
  let owner = scope === 'tree' ? findSessionValueOwner<T>(context, name) : null
  if (!owner) {
    let entry = leafValues.get(name) as { value: T } | undefined
    if (!entry) {
      entry = { value: getInitialValue(initial) }
      leafValues.set(name, entry)
    }
    owner = { context, entry }
  }

  const prev = context.memos.get(boxKey)?.value as { owner: SessionValueOwner<T>; box: { value: T } } | undefined
  if (prev && prev.owner.entry === owner.entry) return prev.box

  const currentOwner = owner
  const box = {
    get value() { return currentOwner.entry.value },
    set value(newVal: T) {
      currentOwner.entry.value = newVal
      currentOwner.context.dirty = true
    },
  }
  context.memos.set(boxKey, { value: { owner: currentOwner, box }, deps: [name, scope] })
  return box
}

export interface ivalueagent<T> {
  get(): T
  set(value: T): void
}

export function ofvalue<T>(initial: T): ivalueagent<T> {
  let current = initial
  return {
    get() {
      return current
    },
    set(value: T) {
      current = value
    },
  }
}

export function ofprop<T extends Record<PropertyKey, any>, K extends keyof T>(target: T, key: K): ivalueagent<T[K]> {
  return {
    get() {
      return target[key]
    },
    set(value: T[K]) {
      target[key] = value
    },
  }
}

export interface TriggerValueBox<T> {
  value: T
}

export type TriggerAccessor<T> = ivalueagent<T>
export type TriggerSource<T> = ivalueagent<T> | TriggerValueBox<T>
export type TriggerSetter<T> = (value: T | ((prev: T) => T)) => void
type TriggerSlotSetter<T, Next = T> = (value: Next | ((prev: T) => Next)) => void

export interface UseTriggerOptions<T, Next = T> {
  beforeget?: () => void
  afterget?: (value: T) => void
  beforeset?: (value: Next, prev: T) => void
  afterset?: (value: T, prev: T) => void
}

function isValueAgent<T>(source: TriggerSource<T>): source is ivalueagent<T> {
  return typeof (source as ivalueagent<T>).get === 'function'
    && typeof (source as ivalueagent<T>).set === 'function'
}

function packTriggerValue<T, Next = T>(
  context: HookContext,
  index: number,
  value: T,
  write: (value: Next, prev: T) => T | void,
  options: UseTriggerOptions<T, Next> = {},
): [T, TriggerSlotSetter<T, Next>] {
  context.stateSlots[index] = value
  const setter: TriggerSlotSetter<T, Next> = (next) => {
    const prev = context.stateSlots[index] as T
    const resolved = typeof next === 'function' ? (next as (prev: T) => Next)(prev) : next
    options.beforeset?.(resolved, prev)
    const stored = write(resolved, prev)
    const nextState = stored === undefined ? resolved as unknown as T : stored
    context.stateSlots[index] = nextState
    context.dirty = true
    options.afterset?.(nextState, prev)
  }
  return [value, setter]
}

function packTriggerAgent<T>(
  context: HookContext,
  index: number,
  agent: ivalueagent<T>,
  options: UseTriggerOptions<T> = {},
): [T, TriggerSetter<T>] {
  options.beforeget?.()
  const value = agent.get()
  options.afterget?.(value)
  return packTriggerValue(context, index, value, (next) => agent.set(next), options)
}

/**
 * Generic trigger adapter. Use ivalueagent { get, set } for custom storage or
 * { value } for a simple value box; setter writes through and marks dirty.
 */
export function useTrigger<T>(source: ivalueagent<T>, options?: UseTriggerOptions<T>): [T, TriggerSetter<T>]
export function useTrigger<T>(source: TriggerValueBox<T>, options?: UseTriggerOptions<T>): [T, TriggerSetter<T>]
export function useTrigger<T>(source: TriggerSource<T>, options: UseTriggerOptions<T> = {}): [T, TriggerSetter<T>] {
  const { index, context } = nextSlot()

  if (isValueAgent(source)) {
    return packTriggerAgent(context, index, source, options)
  }

  options.beforeget?.()
  const value = source.value
  options.afterget?.(value)
  return packTriggerValue(context, index, value, (value) => {
    source.value = value
  }, options)
}

/** Return a precise refresh function for the current reactor/island context. */
export function useRefresher(): () => void {
  const { context } = nextSlot()
  return () => {
    context.dirty = true
  }
}

export interface itostring {
  toString(): string
}

export interface ifromstring<T = unknown> {
  fromString(value: string): T
}

export type QueryObjectValue<T = unknown> = itostring & ifromstring<T>
export type QueryValue = string | number | QueryObjectValue<any>
export type QueryPatchValue = string | number | null | undefined
export type QueryPatch = Record<string, QueryPatchValue>
export type CookieValue = string | number | QueryObjectValue<any>
export type ClientValue = QueryValue
export type ClientValueSource = string
export type QueryObjectPrimitive = string | number | boolean
export type QueryObjectRecord = Record<string, QueryObjectPrimitive>
export type QueryObjectPatchValue = QueryObjectPrimitive | null | undefined

export interface TriggerValueOptions {
  trigger?: boolean
}

export interface TriggerCookieValueOptions extends CookieValueOptions {
  trigger?: boolean
}

export interface ClientValueOptions {
  source?: ClientValueSource
  storageKey?: string
  meta?: Record<string, unknown>
  driver?: string
  header?: string
  trigger?: boolean
  client_only?: boolean
}

export interface UseChannelLeaseOptions {
  ownerId?: string
  direction?: ChannelLeaseDirection
  transport?: string
  applyMode?: ChannelLeaseApplyMode
  connectionId?: string
  meta?: Record<string, unknown>
  registry?: ChannelLeaseRegistry
}

export interface ParameterizedEventHandlerOptions {
  argAttr?: string
  argExpr?: string
}

export interface CrossSessionEventHandlerOptions extends ISidecarHandlerPolicy {
  baseUrl?: string
}

export type CrossSessionEventHandler = ((args?: any) => void | Promise<void>) & {
  id: string
  sessionId: string
  link?: BypassLinkInfo
}

export interface CookieValueOptions {
  path?: string
  domain?: string
  maxAge?: number
  expires?: Date
  httpOnly?: boolean
  secure?: boolean
  sameSite?: 'Strict' | 'Lax' | 'None' | 'strict' | 'lax' | 'none'
}

function isQueryObjectValue<T>(value: unknown): value is QueryObjectValue<T> {
  return !!value
    && typeof value === 'object'
    && typeof (value as itostring).toString === 'function'
    && typeof (value as ifromstring<T>).fromString === 'function'
}

function queryInitial<T extends QueryValue>(raw: string | undefined, initial: T): T {
  if (raw === undefined) return initial
  if (typeof initial === 'number') {
    const value = Number(raw)
    return (Number.isFinite(value) ? value : initial) as T
  }
  if (isQueryObjectValue<T>(initial)) {
    return initial.fromString(raw) as T
  }
  return raw as T
}

function queryValueToString<T extends QueryValue>(value: T): string {
  if (isQueryObjectValue(value)) return value.toString()
  return String(value)
}

function parseClientValuesHeader(header: unknown): Record<string, Record<string, string>> {
  if (typeof header !== 'string' || header.length === 0) return {}
  try {
    const parsed = JSON.parse(header)
    if (!parsed || typeof parsed !== 'object') return {}
    return parsed as Record<string, Record<string, string>>
  } catch {
    return {}
  }
}

function clientValueStorageKey(name: string, opts: ClientValueOptions = {}): string {
  return opts.storageKey ?? name
}

function clientValueAutoName(context: HookContext, index: number): string {
  const memoKey = `client_state_auto_name_${index}`
  const existing = context.memos.get(memoKey)?.value
  if (typeof existing === 'string') return existing
  const generated = `__client_state_${Math.random().toString(36).slice(2, 10)}_${index}`
  context.memos.set(memoKey, { value: generated, deps: [] })
  return generated
}

function registerClientValueRef(context: HookContext, slot: number, ref: ClientStateObject<ClientValue>): void {
  if (!context.clientValueRefs) context.clientValueRefs = []
  const existing = context.clientValueRefs.find(entry => entry.slot === slot)
  if (existing) existing.ref = ref
  else context.clientValueRefs.push({ slot, ref })
}

function queryObjectInitial<T extends QueryObjectPrimitive>(raw: string | undefined, initial: T): T {
  if (raw === undefined) return initial
  if (typeof initial === 'number') {
    const value = Number(raw)
    return (Number.isFinite(value) ? value : initial) as T
  }
  if (typeof initial === 'boolean') return (raw === '1' || raw === 'true') as T
  return raw as T
}

function queryObjectValueToString(value: QueryObjectPrimitive): string {
  if (typeof value === 'boolean') return value ? 'true' : 'false'
  return String(value)
}

function parseCookieHeader(header: string | undefined): Record<string, string> {
  const cookies: Record<string, string> = {}
  if (!header) return cookies
  for (const part of header.split(';')) {
    const index = part.indexOf('=')
    if (index <= 0) continue
    const key = part.slice(0, index).trim()
    if (!key) continue
    const value = part.slice(index + 1).trim()
    try {
      cookies[key] = decodeURIComponent(value)
    } catch {
      cookies[key] = value
    }
  }
  return cookies
}

function cookieInitial<T extends CookieValue>(raw: string | undefined, initial: T): T {
  return queryInitial(raw, initial as QueryValue) as T
}

function cookieValueToString<T extends CookieValue>(value: T): string {
  return queryValueToString(value as QueryValue)
}

function serializeCookie(name: string, value: string | null, opts: CookieValueOptions = {}): string {
  const parts = [`${encodeURIComponent(name)}=${value === null ? '' : encodeURIComponent(value)}`]
  parts.push(`Path=${opts.path ?? '/'}`)
  if (value === null) parts.push('Max-Age=0')
  else if (opts.maxAge !== undefined) parts.push(`Max-Age=${Math.trunc(opts.maxAge)}`)
  if (opts.expires) parts.push(`Expires=${opts.expires.toUTCString()}`)
  if (opts.domain) parts.push(`Domain=${opts.domain}`)
  if (opts.httpOnly) parts.push('HttpOnly')
  if (opts.secure) parts.push('Secure')
  if (opts.sameSite) {
    const sameSite = `${opts.sameSite.charAt(0).toUpperCase()}${opts.sameSite.slice(1).toLowerCase()}`
    parts.push(`SameSite=${sameSite}`)
  }
  return parts.join('; ')
}

function appendSetCookieHeader(response: ResponseInfo, cookie: string): void {
  if (!response.headers) response.headers = {}
  const existing = response.headers['Set-Cookie'] ?? response.headers['set-cookie']
  if (Array.isArray(existing)) response.headers['Set-Cookie'] = [...existing, cookie]
  else if (existing) response.headers['Set-Cookie'] = [existing, cookie]
  else response.headers['Set-Cookie'] = cookie
  delete response.headers['set-cookie']
}

type TriggerValueSetter<T> = (value: T | null | ((prev: T) => T | null)) => void
type QueryObjectTarget<T extends QueryObjectRecord> = { [K in keyof T]: T[K] }

export interface ClientStateObject<T extends ClientValue> {
  readonly __clientValueRef: true
  readonly source: ClientValueSource
  readonly key: string
  readonly storageKey: string
  readonly clientOnly: boolean
  readonly initial: T
  readonly value: T
  set(value: T | null | ((prev: T) => T | null)): void
  setValue(value: T | null | ((prev: T) => T | null)): void
  toJSON(): Record<string, unknown>
}

function useQueryValueInternal<T extends QueryValue>(
  nameOrInitial: string | T,
  maybeInitial: T | undefined,
  trigger: boolean,
): T | [T, TriggerValueSetter<T>] {
  const { index, context } = nextSlot()
  if (!context.event || (context.event.type !== 'request:http' && context.event.type !== 'request:ws')) {
    throw new Error('useQueryValue() can only be used inside a request:http or request:ws event handler')
  }
  const hasExplicitName = maybeInitial !== undefined
  const name = hasExplicitName ? String(nameOrInitial) : `__rq${index}`
  const initial = (hasExplicitName ? maybeInitial : nameOrInitial) as T
  const data = (context.event as RequestEvent | WsRequestEvent).data
  const key = `query_state_${index}_${name}`
  const raw = data.query?.[name]
  const queryValue = queryInitial(raw, initial)

  if (!trigger) return queryValue

  context.memos.set(key, { value: raw, deps: [] })

  return packTriggerValue<T, T | null>(context, index, queryValue, (resolved) => {
    const nextValue = resolved === null ? initial : resolved
    const patchValue = resolved === null ? null : queryValueToString(resolved)
    context.memos.set(key, { value: patchValue, deps: [] })
    context.queryPatch = { ...(context.queryPatch || {}), [name]: patchValue }
    context.sidecar?.queueQueryPatch({ [name]: patchValue })
    return nextValue
  }) as [T, TriggerValueSetter<T>]
}

/** Read a typed value from the current request query. Use { trigger: true } for a query-patching setter. */
export function useQueryValue<T extends QueryValue>(name: string, initial: T): T
export function useQueryValue<T extends QueryValue>(name: string, initial: T, options: TriggerValueOptions & { trigger: true }): [T, TriggerValueSetter<T>]
export function useQueryValue<T extends QueryValue>(name: string, initial: T, options?: TriggerValueOptions): T | [T, TriggerValueSetter<T>] {
  return useQueryValueInternal(name, initial, !!options?.trigger)
}

/**
 * Query-related state. The value initializes from request query and writes
 * behave like useState/useValue while also patching the browser query string.
 * Objects can participate by implementing itostring + ifromstring.
 */
export function useTriggerQueryValue<T extends QueryValue>(initial: T): [T, (value: T | null | ((prev: T) => T | null)) => void]
export function useTriggerQueryValue<T extends QueryValue>(name: string, initial: T): [T, (value: T | null | ((prev: T) => T | null)) => void]
export function useTriggerQueryValue<T extends QueryValue>(
  nameOrInitial: string | T,
  maybeInitial?: T,
): [T, (value: T | null | ((prev: T) => T | null)) => void] {
  return useQueryValueInternal(nameOrInitial, maybeInitial, true) as [T, TriggerValueSetter<T>]
}

function buildQueryObject<T extends QueryObjectRecord>(
  query: Record<string, string | undefined> | undefined,
  prefix: string,
  initial: T,
): QueryObjectTarget<T> {
  const target = {} as QueryObjectTarget<T>
  for (const key of Object.keys(initial) as Array<keyof T>) {
    target[key] = queryObjectInitial(query?.[`${prefix}${String(key)}`], initial[key]) as T[typeof key]
  }
  return target
}

/** Read a typed object from query keys with a shared prefix. Use { trigger: true } for a reactive query-patching object. */
export function useQueryObject<T extends QueryObjectRecord>(prefix: string, initial: T): QueryObjectTarget<T>
export function useQueryObject<T extends QueryObjectRecord>(prefix: string, initial: T, options: TriggerValueOptions & { trigger: true }): QueryObjectTarget<T>
export function useQueryObject<T extends QueryObjectRecord>(prefix: string, initial: T, options?: TriggerValueOptions): QueryObjectTarget<T> {
  const { index, context } = nextSlot()
  if (!context.event || (context.event.type !== 'request:http' && context.event.type !== 'request:ws')) {
    throw new Error('useQueryObject() can only be used inside a request:http or request:ws event handler')
  }
  const data = (context.event as RequestEvent | WsRequestEvent).data
  const target = buildQueryObject(data.query, prefix, initial)

  if (!options?.trigger) return target

  context.stateSlots[index] = target
  const proxyKey = `query_object_${index}_${prefix}`
  let proxy = context.memos.get(proxyKey)?.value as QueryObjectTarget<T> | undefined

  if (!proxy) {
    const ctx = context
    const slot = index
    const baseInitial = initial
    const queryPrefix = prefix
    proxy = new Proxy(target, {
      get(_obj, prop: string | symbol) {
        return Reflect.get(ctx.stateSlots[slot] as object, prop)
      },
      set(_obj, prop: string | symbol, value: QueryObjectPatchValue) {
        if (typeof prop !== 'string') return false
        const current = ctx.stateSlots[slot] as QueryObjectTarget<T>
        if (!(prop in baseInitial)) return false
        const queryName = `${queryPrefix}${prop}`
        const patchValue = value === null || value === undefined ? null : queryObjectValueToString(value)
        ;(current as Record<string, QueryObjectPrimitive>)[prop] = value === null || value === undefined
          ? baseInitial[prop]
          : queryObjectInitial(queryObjectValueToString(value), baseInitial[prop])
        ctx.dirty = true
        ctx.queryPatch = { ...(ctx.queryPatch || {}), [queryName]: patchValue }
        ctx.sidecar?.queueQueryPatch({ [queryName]: patchValue })
        return true
      },
    }) as QueryObjectTarget<T>
    context.memos.set(proxyKey, { value: proxy, deps: [] })
  }

  return proxy
}

/** Queue one or more browser query-string updates from a server event. */
export function useTriggerQueryPatch(): (patch: QueryPatch) => void {
  const { context } = nextSlot()
  if (!context.event || (context.event.type !== 'request:http' && context.event.type !== 'request:ws')) {
    throw new Error('useTriggerQueryPatch() can only be used inside a request:http or request:ws event handler')
  }
  return (patch: QueryPatch) => {
    const normalized: Record<string, string | null> = {}
    for (const [key, value] of Object.entries(patch || {})) {
      if (!key) continue
      normalized[key] = value === null || value === undefined || value === '' ? null : String(value)
    }
    if (Object.keys(normalized).length === 0) return
    context.dirty = true
    context.queryPatch = { ...(context.queryPatch || {}), ...normalized }
    context.sidecar?.queueQueryPatch(normalized)
  }
}

/**
 * Read a value that originated in the browser and was explicitly pushed with
 * the request metadata/header. This does not pretend the server can directly
 * access localStorage/sessionStorage/IndexedDB during an ordinary HTTP render.
 */
function useClientValueInternal<T extends ClientValue>(
  name: string | undefined,
  initial: T,
  options: ClientValueOptions = {},
  trigger: boolean,
): T | [T, TriggerValueSetter<T>, ClientStateObject<T>] {
  const { index, context } = nextSlot()
  if (!context.event || (context.event.type !== 'request:http' && context.event.type !== 'request:ws')) {
    throw new Error('useClientValue() can only be used inside a request:http or request:ws event handler')
  }
  const source = options.source ?? 'client'
  const headerName = (options.header ?? 'x-reactor-client-values').toLowerCase()
  const data = (context.event as RequestEvent | WsRequestEvent).data
  const headers = data.headers || {}
  const rawHeader = Object.entries(headers).find(([key]) => key.toLowerCase() === headerName)?.[1]
  const pushed = parseClientValuesHeader(rawHeader)
  const finalName = name ?? clientValueAutoName(context, index)
  const storageKey = clientValueStorageKey(finalName, options)
  if (options.driver) context.sidecar?.registerClientValueSource(source, options.driver)
  const clientOnly = options.client_only === true
  context.sidecar?.registerClientValue({ source, key: finalName, storageKey, meta: options.meta, clientOnly, initial: queryValueToString(initial) })
  const value = clientOnly ? initial : queryInitial(pushed[source]?.[storageKey], initial)

  if (!trigger) return value

  const [current, set] = packTriggerValue<T, T | null>(context, index, value, (resolved) => {
    const nextValue = resolved === null ? initial : resolved
    const patchValue = resolved === null ? null : queryValueToString(resolved)
    context.sidecar?.queueClientValuePatch(source, storageKey, patchValue)
    context.dirty = true
    return nextValue
  }) as [T, TriggerValueSetter<T>]
  const ref: ClientStateObject<T> = {
    __clientValueRef: true,
    source,
    key: finalName,
    storageKey,
    clientOnly,
    initial,
    get value() {
      return context.stateSlots[index] as T
    },
    set,
    setValue: set,
    toJSON() {
      return {
        __clientValueRef: true,
        source,
        key: finalName,
        storageKey,
        clientOnly,
        initial: queryValueToString(initial),
      }
    },
  }
  registerClientValueRef(context, index, ref as unknown as ClientStateObject<ClientValue>)
  return [current, set, ref]
}

export function useClientValue<T extends ClientValue>(initial: T, options: Omit<ClientValueOptions, 'trigger'> & { client_only: true }): ClientStateObject<T>
export function useClientValue<T extends ClientValue>(name: string, initial: T, options?: ClientValueOptions): T
export function useClientValue<T extends ClientValue>(name: string, initial: T, options: ClientValueOptions & { trigger: true }): [T, TriggerValueSetter<T>]
export function useClientValue<T extends ClientValue>(
  nameOrInitial: string | T,
  initialOrOptions?: T | (Omit<ClientValueOptions, 'trigger'> & { client_only: true }),
  maybeOptions: ClientValueOptions = {},
): T | [T, TriggerValueSetter<T>] | ClientStateObject<T> {
  const anonymous = !!initialOrOptions
    && typeof initialOrOptions === 'object'
    && !isQueryObjectValue(initialOrOptions)
    && (initialOrOptions as ClientValueOptions).client_only === true
  if (anonymous) {
    const [, , ref] = useClientValueInternal(undefined, nameOrInitial as T, { ...(initialOrOptions as Omit<ClientValueOptions, 'trigger'>), trigger: true }, true) as [T, TriggerValueSetter<T>, ClientStateObject<T>]
    return ref
  }
  return useClientValueInternal(String(nameOrInitial), initialOrOptions as T, maybeOptions, !!maybeOptions.trigger) as T | [T, TriggerValueSetter<T>]
}

/**
 * Browser-owned state.
 *
 * Named form:
 *   useClientState(name, initial, options) -> [value, setValue]
 * is the stateful wrapper over useClientValue(name, ...). Use it when the
 * value is part of the named browser value bridge.
 *
 * Anonymous client-only form:
 *   useClientState(initial, { client_only: true }) -> { value, set, setValue }
 * is local browser/island state. The runtime generates the internal key, so
 * app code does not invent transport-looking names for local state.
 */
export function useClientState<T extends ClientValue>(
  initial: T,
  options: Omit<ClientValueOptions, 'trigger'> & { client_only: true },
): ClientStateObject<T>
export function useClientState<T extends ClientValue>(
  name: string,
  initial: T,
  options?: Omit<ClientValueOptions, 'trigger'>,
): [T, TriggerValueSetter<T>]
export function useClientState<T extends ClientValue>(
  nameOrInitial: string | T,
  initialOrOptions?: T | (Omit<ClientValueOptions, 'trigger'> & { client_only: true }),
  maybeOptions: Omit<ClientValueOptions, 'trigger'> = {},
): [T, TriggerValueSetter<T>] | ClientStateObject<T> {
  const anonymous = !!initialOrOptions
    && typeof initialOrOptions === 'object'
    && !isQueryObjectValue(initialOrOptions)
    && (initialOrOptions as ClientValueOptions).client_only === true
  if (anonymous) {
    return useClientValue(nameOrInitial as T, initialOrOptions as Omit<ClientValueOptions, 'trigger'> & { client_only: true })
  }
  const [value, set] = useClientValueInternal(String(nameOrInitial), initialOrOptions as T, { ...maybeOptions, trigger: true }, true) as unknown as [T, TriggerValueSetter<T>]
  return [value, set]
}

function useCookieValueInternal<T extends CookieValue>(
  name: string,
  initial: T,
  opts: TriggerCookieValueOptions | undefined,
  trigger: boolean,
): T | [T, TriggerValueSetter<T>] {
  const { index, context } = nextSlot()
  if (!context.event || (context.event.type !== 'request:http' && context.event.type !== 'request:ws')) {
    throw new Error('useCookieValue() can only be used inside a request:http or request:ws event handler')
  }
  const data = (context.event as RequestEvent | WsRequestEvent).data
  const headers = data.headers || {}
  const rawHeader = headers.cookie ?? headers.Cookie
  const cookies = parseCookieHeader(rawHeader)
  const raw = cookies[name]
  const cookieValue = cookieInitial(raw, initial)

  if (!trigger) return cookieValue

  const cookieOpts: CookieValueOptions = opts || {}
  return packTriggerValue<T, T | null>(context, index, cookieValue, (resolved) => {
    const nextValue = resolved === null ? initial : resolved
    const patchValue = resolved === null ? null : cookieValueToString(resolved)
    const setCookie = serializeCookie(name, patchValue, cookieOpts)
    context.cookiePatch = { ...(context.cookiePatch || {}), [name]: patchValue }
    if (!context.response) context.response = { headers: {} }
    appendSetCookieHeader(context.response, setCookie)
    context.sidecar?.queueCookiePatch(setCookie)
    return nextValue
  }) as [T, TriggerValueSetter<T>]
}

/** Read a typed value from the current HTTP Cookie header. Use { trigger: true } for a cookie-patching setter. */
export function useCookieValue<T extends CookieValue>(name: string, initial: T): T
export function useCookieValue<T extends CookieValue>(name: string, initial: T, options: TriggerCookieValueOptions & { trigger: true }): [T, TriggerValueSetter<T>]
export function useCookieValue<T extends CookieValue>(name: string, initial: T, options?: TriggerCookieValueOptions): T | [T, TriggerValueSetter<T>] {
  return useCookieValueInternal(name, initial, options, !!options?.trigger)
}

/**
 * Cookie-related state. Reads from Cookie and writes Set-Cookie through the
 * server response/sidecar channel. Query state remains the shareable default;
 * cookie state is for local/personal UI state.
 */
export function useTriggerCookieValue<T extends CookieValue>(
  name: string,
  initial: T,
  opts: CookieValueOptions = {},
): [T, (value: T | null | ((prev: T) => T | null)) => void] {
  return useCookieValueInternal(name, initial, { ...opts, trigger: true }, true) as [T, TriggerValueSetter<T>]
}

/**
 * Reactive store — Proxy-based object that auto-marks dirty on any mutation.
 *
 * Unlike `useState` (immutable) or `useMutableState` (manual markDirty),
 * `useStore` wraps an object in a Proxy that intercepts ALL property writes
 * and automatically marks the reactor instance dirty.
 *
 * This is ideal for managing many state fields in one object:
 *
 *   const store = useStore({
 *     count: 0,
 *     name: 'hello',
 *     items: [] as Item[],
 *     selected: null as string | null,
 *   })
 *
 *   // Any property write auto-marks dirty — no manual markDirty() needed
 *   store.count++                    // auto dirty
 *   store.name = 'world'            // auto dirty
 *   store.items.push(newItem)       // auto dirty (array method trap)
 *   store.selected = 'abc'          // auto dirty
 *
 * Nested objects are also proxied recursively:
 *   const store = useStore({ grid: { rows: 500, cols: 10 } })
 *   store.grid.rows = 1000          // auto dirty (nested proxy trap)
 *
 * For Map/Set, use `useValue` or `useMutableState` — Proxy doesn't trap
 * Map.set() / Set.add() because they're method calls, not property writes.
 */
export function useStore<T extends Record<string, any>>(initial: T | (() => T)): T {
  const { index, context } = nextSlot()

  // Initialize if needed
  if (context.stateSlots[index] === undefined) {
    context.stateSlots[index] = typeof initial === 'function' ? (initial as () => T)() : initial
  }

  // Create or reuse the reactive proxy (stored in memos for persistence)
  const key = `store_${index}`
  let proxy = context.memos.get(key)?.value as T | undefined
  if (!proxy) {
    const ctx = context
    proxy = _createReactiveProxy(context.stateSlots[index], ctx) as T
    context.memos.set(key, { value: proxy, deps: [] })
  }

  return proxy
}

/** Create a deep reactive Proxy that marks the context dirty on any property set */
function _createReactiveProxy<T extends Record<string, any>>(target: T, ctx: import('./types.js').HookContext): T {
  const handler: ProxyHandler<T> = {
    get(obj: any, prop: string | symbol, receiver: any) {
      const val = Reflect.get(obj, prop, receiver)
      // Recursively proxy nested plain objects
      if (val !== null && typeof val === 'object' && !Array.isArray(val) && !_isSpecialObject(val)) {
        return _createReactiveProxy(val, ctx)
      }
      // Proxy arrays to trap mutation methods
      if (Array.isArray(val)) {
        return _createReactiveArrayProxy(val, ctx)
      }
      return val
    },
    set(obj: any, prop: string | symbol, value: any, receiver: any) {
      const result = Reflect.set(obj, prop, value, receiver)
      if (result) ctx.dirty = true
      return result
    },
    deleteProperty(obj: any, prop: string | symbol) {
      const result = Reflect.deleteProperty(obj, prop)
      if (result) ctx.dirty = true
      return result
    },
  }
  return new Proxy(target, handler)
}

/** Create a reactive Proxy for arrays that traps mutation methods */
function _createReactiveArrayProxy<T extends any[]>(target: T, ctx: import('./types.js').HookContext): T {
  const MUTATING_METHODS = new Set(['push', 'pop', 'shift', 'unshift', 'splice', 'sort', 'reverse', 'fill', 'copyWithin'])
  const handler: ProxyHandler<T> = {
    get(obj: any, prop: string | symbol, receiver: any) {
      const val = Reflect.get(obj, prop, receiver)
      // Trap mutation methods
      if (typeof prop === 'string' && MUTATING_METHODS.has(prop) && typeof val === 'function') {
        return function (...args: any[]) {
          const result = val.apply(obj, args)
          ctx.dirty = true
          return result
        }
      }
      // Proxy nested objects in array items
      if (val !== null && typeof val === 'object' && !Array.isArray(val) && !_isSpecialObject(val)) {
        return _createReactiveProxy(val, ctx)
      }
      if (Array.isArray(val)) {
        return _createReactiveArrayProxy(val, ctx)
      }
      return val
    },
    set(obj: any, prop: string | symbol, value: any, receiver: any) {
      const result = Reflect.set(obj, prop, value, receiver)
      if (result) ctx.dirty = true
      return result
    },
  }
  return new Proxy(target, handler)
}

/** Check if an object is a special type that should NOT be proxied (Map, Set, Date, Buffer, etc.) */
function _isSpecialObject(val: any): boolean {
  return val instanceof Map || val instanceof Set || val instanceof Date ||
    val instanceof RegExp || val instanceof Error || ArrayBuffer.isView(val)
}

// ── Effect Hooks ───────────────────────────────────────────────────────

/**
 * Run a side effect after rendering (like React useEffect).
 * The cleanup function runs before the next effect or on unmount.
 */
export function useEffect(effect: () => void | (() => void), _deps?: any[]): void {
  const { index, context } = nextSlot()

  // Run cleanup from previous effect
  if (context.cleanups[index]) {
    context.cleanups[index]!()
    context.cleanups[index] = null
  }

  // Queue the effect
  context.effects[index] = effect
}

/**
 * Server-side layout/insertion effects are flushed with normal effects.
 * The names exist so shared React/server-reactor hook code can be reused.
 */
export const useLayoutEffect = useEffect
export const useInsertionEffect = useEffect

/**
 * Expose imperative handles on refs during server render.
 */
export function useImperativeHandle<T, R extends T>(
  ref: { current: T | null } | ((value: T | null) => void) | null | undefined,
  create: () => R,
  deps: any[] = [],
): void {
  const value = useMemo(create, deps)
  useEffect(() => {
    if (!ref) return
    if (typeof ref === 'function') {
      ref(value)
      return () => ref(null)
    }
    ref.current = value
    return () => {
      ref.current = null
    }
  }, [ref, value])
}

/**
 * Run effects after all reactors have rendered.
 * Called by the ReactorCenter after a dispatch cycle.
 */
export function flushEffects(context: HookContext): void {
  for (let i = 0; i < context.effects.length; i++) {
    const effect = context.effects[i]
    if (effect) {
      const cleanup = effect()
      if (cleanup) context.cleanups[i] = cleanup
      context.effects[i] = null as any
    }
  }
}

// ── Channel Lease Hooks ────────────────────────────────────────────────

/**
 * Lease a logical channel topic for the lifetime of the current component
 * context. The hook only tracks logical leases; transport adapters decide when
 * to open a WSS/TCP connection from the registry snapshots.
 */
export function useChannelLease(topic: string, options: UseChannelLeaseOptions = {}): ChannelLease {
  const { index, context } = nextSlot()
  const registry = options.registry ?? getChannelLeaseRegistry(context.centerId ?? 'default')
  const ownerId = options.ownerId ?? `${context.partialUrl ?? context.centerId ?? 'reactor'}:${index}`
  const direction = options.direction ?? 'bidirectional'
  const deps = [
    topic,
    ownerId,
    direction,
    options.transport ?? 'wss',
    options.applyMode ?? 'shared',
    options.connectionId ?? '',
    JSON.stringify(options.meta ?? {}),
  ]
  const key = `channel_lease_${index}`
  const prev = context.memos.get(key) as { value: { lease: ChannelLease; registry: ChannelLeaseRegistry }; deps: any[] } | undefined

  if (prev && depsEqual(prev.deps, deps) && prev.value.registry === registry) {
    return prev.value.lease
  }

  if (prev) prev.value.registry.release(prev.value.lease.id)

  const lease = registry.acquire({
    topic,
    ownerId,
    direction,
    transport: options.transport,
    applyMode: options.applyMode,
    connectionId: options.connectionId,
    meta: options.meta,
  })
  context.memos.set(key, { value: { lease, registry }, deps })
  context.cleanups[index] = () => {
    registry.release(lease.id)
    context.cleanups[index] = null
  }
  return lease
}

export function useBidirectionalChannelLease(topic: string, options: Omit<UseChannelLeaseOptions, 'direction'> = {}): ChannelLease {
  return useChannelLease(topic, { ...options, direction: 'bidirectional' })
}

// ── Memo Hooks ─────────────────────────────────────────────────────────

/**
 * Memoize a computed value (like React useMemo).
 */
export function useMemo<T>(factory: () => T, deps: any[]): T {
  const { index, context } = nextSlot()
  const key = `memo_${index}`

  const prev = context.memos.get(key) as { value: T; deps: any[] } | undefined
  if (prev && depsEqual(prev.deps, deps)) {
    return prev.value
  }

  const value = factory()
  context.memos.set(key, { value, deps })
  return value
}

/**
 * Memoize a callback (like React useCallback).
 */
export function useCallback<T extends (...args: any[]) => any>(callback: T, deps: any[]): T {
  return useMemo(() => callback, deps)
}

/**
 * Stable id for a hook slot within the current reactor session.
 */
export function useId(): string {
  const { index, context } = nextSlot()
  return `sr-${context.centerId || 'default'}-${context.sessionId || 'root'}-${index}`
}

/**
 * Server rendering is synchronous, so deferred and transition hooks resolve immediately.
 */
export function useDeferredValue<T>(value: T): T {
  nextSlot()
  return value
}

export function useTransition(): [boolean, (callback: () => void) => void] {
  nextSlot()
  return [false, callback => callback()]
}

export function useDebugValue(_value: unknown, _format?: (value: unknown) => unknown): void {
  nextSlot()
}

/**
 * Read an external store snapshot during server render.
 */
export function useSyncExternalStore<T>(
  _subscribe: (onStoreChange: () => void) => () => void,
  getSnapshot: () => T,
  getServerSnapshot: () => T = getSnapshot,
): T {
  nextSlot()
  return getServerSnapshot()
}

// ── One-Time Initialization Hook ────────────────────────────────────────

/**
 * `useOnce(factory)` — run a callback only once per component session.
 *
 * On the first render, calls `factory()` and caches the result.
 * On subsequent re-renders, returns the cached value without re-calling factory.
 * If factory returns a cleanup function, it runs on unmount.
 *
 * Primary use case: registering dynamic event handlers that should only
 * be set up once, not re-registered on every re-render.
 *
 * ```tsx
 * const handlerId = useOnce(() => {
 *   return ctx.sidecar.register('/my-handler', (args) => { ... })
 * })
 * ```
 */
export function useOnce<T>(factory: () => T): T {
  const { index, context } = nextSlot()
  const key = `once_${index}`

  const prev = context.memos.get(key) as { value: T } | undefined
  if (prev) {
    return prev.value
  }

  const value = factory()
  context.memos.set(key, { value, deps: [] })

  // If the value is a cleanup function, register it
  if (typeof value === 'function') {
    const cleanup = value as () => void
    context.cleanups.push(cleanup)
  }

  return value
}

// ── useEventHandler — Stable Sidecar Handler ──────────────────────────────

/**
 * `useEventHandler(fn, deps)` — register a sidecar handler with a **stable ID**.
 *
 * Unlike inline lambdas `onClick={() => ...}` which register a NEW handler
 * on every render (pool bloat), `useEventHandler` reuses the same handler ID
 * across re-renders when deps are unchanged. The handler function is updated
 * in-place so it always captures the latest closure values.
 *
 * Returns a wrapper function with `__sidecarId` property. The JSX runtime
 * detects this and reuses the existing ID instead of registering a new one.
 *
 * ```tsx
 * // BAD: new handler registered every render
 * <button onClick={() => setCount(c => c + 1)}>+1</button>
 *
 * // GOOD: stable handler ID, function updated in-place
 * const handleClick = useEventHandler(() => setCount(c => c + 1), [count])
 * <button onClick={handleClick}>+1</button>
 *
 * // Also works with no deps (handler never changes)
 * const doReset = useEventHandler(() => data.value = init, [])
 * <button onClick={doReset}>Reset</button>
 * ```
 */
export function useEventHandler(
  fn: (args?: any) => void | Promise<void>,
  deps: any[] = [],
  options: ISidecarHandlerPolicy = {},
): (args?: any) => void | Promise<void> {
  const { index, context } = nextSlot()
  const key = `handler_${index}`

  if (!context.sidecar) {
    // No sidecar — just return the function as-is
    return fn
  }

  const prev = context.memos.get(key) as { value: string; deps: any[] } | undefined

  if (prev && depsEqual(prev.deps, deps)) {
    // Same deps → update the handler function in-place, reuse the ID
    context.sidecar.update(prev.value, fn, context.partialUrl, options)
    const wrapper = Object.assign(
      function _sidecarHandler(args?: any) { return fn(args) },
      { __sidecarId: prev.value, __sidecarChannel: options.channel }
    )
    return wrapper
  }

  // New or deps changed → register a new handler
  const handlerId = context.sidecar.register(fn, context.partialUrl, options)
  context.memos.set(key, { value: handlerId, deps })

  // Cleanup old handler if deps changed
  if (prev) {
    // Old handler will be garbage collected when no longer referenced
  }

  const wrapper = Object.assign(
    function _sidecarHandler(args?: any) { return fn(args) },
    { __sidecarId: handlerId, __sidecarChannel: options.channel }
  )
  return wrapper
}

/**
 * Register a stable dynamic handler explicitly scoped to a session.
 *
 * This is the primitive for same-session dispatch: another surface can call
 * the bypass link with the same session id, while the sidecar enforces session
 * matching and optional debounce before executing the hook closure.
 */
export function useCrossSessionEventHandler(
  sessionId: string,
  fn: (args?: any) => void | Promise<void>,
  deps: any[] = [],
  options: CrossSessionEventHandlerOptions = {},
): CrossSessionEventHandler {
  const { index, context } = nextSlot()
  const key = `cross_session_handler_${index}`
  const normalizedSessionId = String(sessionId || 'default')

  if (!context.sidecar) {
    return Object.assign(
      function _crossSessionHandler(args?: any) { return fn(args) },
      { id: '', sessionId: normalizedSessionId, link: undefined }
    )
  }

  const handlerOptions: ISidecarHandlerPolicy = {
    channel: options.channel,
    scope: options.scope ?? 'session',
    sessionId: normalizedSessionId,
    debounceMs: options.debounceMs,
    meta: options.meta,
  }
  const handlerDeps = [
    normalizedSessionId,
    options.channel ?? 'ws-fallback',
    options.scope ?? 'session',
    options.debounceMs ?? 0,
    JSON.stringify(options.meta ?? {}),
    ...deps,
  ]
  const prev = context.memos.get(key) as { value: string; deps: any[] } | undefined

  let handlerId: string
  if (prev && depsEqual(prev.deps, handlerDeps)) {
    handlerId = prev.value
    context.sidecar.update(handlerId, fn, context.partialUrl, handlerOptions)
  } else {
    handlerId = context.sidecar.register(fn, context.partialUrl, handlerOptions)
    context.memos.set(key, { value: handlerId, deps: handlerDeps })
  }

  const link = context.sidecar.getBypassLink(handlerId, { baseUrl: options.baseUrl, channel: options.channel })
  return Object.assign(
    function _crossSessionHandler(args?: any) { return fn(args) },
    {
      id: handlerId,
      sessionId: normalizedSessionId,
      link,
      __sidecarId: handlerId,
      __sidecarChannel: options.channel,
    }
  )
}

/**
 * Register one stable sidecar handler for many DOM nodes. The generated event
 * call reads JSON args from a data attribute on the clicked element, so repeated
 * elements can pass different args without allocating one handler URL each.
 */
export function useParameterizedEventHandler(
  fn: (args?: any) => void | Promise<void>,
  deps: any[] = [],
  options: ParameterizedEventHandlerOptions = {},
): (args?: any) => void | Promise<void> {
  const handler = useEventHandler(fn, deps)
  return Object.assign(handler, {
    __sidecarArgAttr: options.argExpr ? undefined : options.argAttr ?? 'data-sidecar-args',
    __sidecarArgExpr: options.argExpr,
  })
}

// ── Utility Hooks ──────────────────────────────────────────────────────

/**
 * Conditionally render children (like React's conditional rendering).
 */
export function useConditional(condition: boolean, writer: Writer, fallback?: Writer): WriterNode {
  return condition ? writer : (fallback ?? null)
}

// ── Memo Component (like React.memo) ──────────────────────────────────

/**
 * Memoize a component — skip re-render if props are shallow-equal.
 * Like React.memo(), returns a new component that checks props before calling the original.
 *
 * Usage:
 *   const MemoRow = memo(UserRow)
 *   // or with custom comparison:
 *   const MemoRow = memo(UserRow, (prev, next) => prev.id === next.id)
 *
 * On subsequent dispatches, if props are equal, the memo'd component returns
 * the cached writer tree from the previous render — skipping component execution
 * entirely (no hooks run, no reconciliation needed for that subtree).
 */
export function memo<P extends Record<string, any>>(
  component: (props: P) => WriterNode | Promise<WriterNode>,
  areEqual?: (prevProps: P, nextProps: P) => boolean,
): (props: P) => WriterNode {
  let cachedProps: P | null = null
  let cachedResult: WriterNode = null

  const memoComponent = (props: P): WriterNode => {
    if (cachedProps !== null) {
      const equal = areEqual
        ? areEqual(cachedProps, props)
        : shallowEqual(cachedProps, props)
      if (equal) {
        return cachedResult
      }
    }
    // Props changed or first render — call original component
    const result = component(props)
    // Handle async components — memo only works for sync results
    // (async components should use useMemo inside instead)
    if (result instanceof Promise) {
      // For async, we can't cache synchronously — return as-is
      // The async resolution will happen in resolveNode
      return result as unknown as WriterNode
    }
    cachedProps = props
    cachedResult = result
    return result
  }

  return memoComponent
}

/** Shallow-equal comparison for props objects */
function shallowEqual(a: Record<string, any>, b: Record<string, any>): boolean {
  const keysA = Object.keys(a)
  const keysB = Object.keys(b)
  if (keysA.length !== keysB.length) return false
  for (const key of keysA) {
    if (a[key] !== b[key]) return false
    if (!Object.prototype.hasOwnProperty.call(b, key)) return false
  }
  return true
}

// ── Cache Hook ────────────────────────────────────────────────────────

/**
 * Distributed cache standard interface.
 * Configured via center options, accessed via useCache() in any reactor.
 */
export interface CacheInterface {
  /** Get a value by key. Returns undefined if not found. */
  get(key: string): Promise<string | undefined>
  /** Set a value with optional TTL in seconds. */
  set(key: string, value: string, ttl?: number): Promise<void>
  /** Delete a key. */
  del(key: string): Promise<void>
  /** Check if a key exists. */
  has(key: string): Promise<boolean>
  /** Get a JSON-parsed value. */
  getJson<T = any>(key: string): Promise<T | undefined>
  /** Set a JSON-serializable value. */
  setJson<T>(key: string, value: T, ttl?: number): Promise<void>
}

/** No-op cache for when no cache provider is configured */
class NullCache implements CacheInterface {
  async get(_key: string) { return undefined }
  async set(_key: string, _value: string, _ttl?: number) {}
  async del(_key: string) {}
  async has(_key: string) { return false }
  async getJson<T>(_key: string) { return undefined }
  async setJson<T>(_key: string, _value: T, _ttl?: number) {}
}

/** Global cache provider — set by center configuration */
let cacheProvider: CacheInterface = new NullCache()

/** Configure the cache provider (called by center) */
export function setCacheProvider(cache: CacheInterface): void {
  cacheProvider = cache
}

/** Get the current cache provider */
export function getCacheProvider(): CacheInterface {
  return cacheProvider
}

/**
 * Access the distributed cache inside a reactor component.
 * Returns a CacheInterface object — get/set/del/has/getJson/setJson.
 *
 * The cache is configured at the center level:
 *   center.configure({ cache: myRedisAdapter })
 *
 * If no cache is configured, returns a no-op cache (all gets return undefined).
 */
export function useCache(): CacheInterface {
  // Consume a hook slot so cache usage is consistent with other hooks
  nextSlot()
  return cacheProvider
}

// ── Helpers ────────────────────────────────────────────────────────────

function depsEqual(a: any[], b: any[]): boolean {
  if (a.length !== b.length) return false
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false
  }
  return true
}

// ── Provider Injection Hook ────────────────────────────────────────────

export interface UseInjectedOptions {
  /** Find provider by id */
  id?: string
  /** Find provider by class */
  class?: string
  /** Custom filter function (slower — iterates all providers) */
  filter?: (info: ProviderInfo) => boolean
}

/**
 * Consume a provider from the ancestor tree.
 * Searches the provider stack (closest-last) for matching providers.
 *
 * Usage:
 *   const db = useInjected({ class: 'query-provider' })
 *   const cache = useInjected({ id: 'my-cache' })
 *   const custom = useInjected({ filter: info => info.class === 'cache' && info.id.startsWith('redis') })
 */
export function useInjected(options: UseInjectedOptions = {}): any {
  const { context } = nextSlot()
  const providers = context.providers || []

  const matches = providers.filter(info => {
    if (options.filter) return options.filter(info)
    if (options.id && info.id !== options.id) return false
    if (options.class && info.class !== options.class) return false
    return true
  })

  if (matches.length === 0) return undefined
  if (matches.length === 1) return matches[0].value
  return matches.map(m => m.value)
}

// ── Renderer Info ──────────────────────────────────────────────────────

/** Info about the current renderer, for runtime branching when truly needed */
export interface RendererInfo {
  /** Render mode: 'cached' (reconciliation + cache) or 'direct' (skip cache) */
  mode: RenderMode
  /** If true, direct mode is active: every request reruns component + writer, no patch/cache reuse. */
  isDirect: boolean
  /** Current ReactorCenter id, used to access per-center sidecar/client function assets. */
  centerId: string
}

/**
 * Get info about the current renderer.
 *
 * Use this when a component needs different behavior depending on the
 * renderer mode — e.g. returning a lightweight response in direct mode
 * vs a shared/live HTML page in cached tree mode.
 *
 * **Prefer writing components that work identically on all renderers.**
 * Only use `useRendererInfo` when there's a genuine architectural reason
 * to branch. Direct mode still supports normal writer tree features and hooks;
 * it just reruns the full component + writer path for every request instead
 * of reusing the previous tree, patch result, or cache.
 *
 * @example
 * ```tsx
 * const info = useRendererInfo()
 * if (info.isDirect) {
 *   // Direct writer path — return simple JSON
 *   return <Json data={{ ok: true }} />
 * }
 * // Cached tree path — full HTML page
 * return <HtmlPage>...</HtmlPage>
 * ```
 */
export function useRendererInfo(): RendererInfo {
  const { context } = nextSlot()
  return {
    mode: context.renderMode ?? RenderMode.Cached,
    isDirect: context.isDirect ?? false,
    centerId: context.centerId ?? '',
  }
}

// ── Server Action Hook ───────────────────────────────────────────────────

/**
 * Create a server-side action handler that auto-generates a URL + inline JS.
 *
 * The handler function runs on the server when the client triggers the event.
 * Returns a function reference that can be passed to onClick/onChange/etc.
 *
 * Requires a SidecarRegistry on the HookContext (set via center.register with sidecar).
 *
 * Example:
 * ```tsx
 * const increment = useAction(() => count.value++)
 * return <button onClick={increment}>Count: {count.value}</button>
 * // Renders: <button onclick="__rc('h_0')">Count: 5</button>
 * // Client click → POST /__rc/h_0 → server runs () => count.value++
 * ```
 */
export function useAction(fn: (args?: any) => void | Promise<void>): (args?: any) => void | Promise<void> {
  const { context } = nextSlot()
  if (!context.sidecar) {
    // No sidecar — return the function as-is (won't be rendered as inline JS)
    return fn
  }
  // Register in sidecar and return a wrapper that the JSX runtime can detect
  const handlerId = context.sidecar.register(fn, context.partialUrl)
  const wrapper = Object.assign(
    function _sidecarAction(args?: any) { return fn(args) },
    { __sidecarId: handlerId }
  )
  return wrapper
}

// ── useIsland — Dynamic Responder Hook ─────────────────────────────────

/**
 * Register a component as an independently addressable responder (island).
 *
 * The island can be:
 * - Embedded in the parent page (normal rendering)
 * - Accessed via its own URL (returns just the fragment)
 * - Used as a partial refresh target (client swaps only this region)
 *
 * The responder shares the parent component's HookContext, so all
 * useValue/useState state is shared — no duplication or sync issues.
 *
 * TTL with heartbeat: responders auto-expire if not accessed within
 * the TTL period. Every render of the parent component resets the timer.
 *
 * @param path - URL path for this island (e.g. "/dashboard/chart")
 * @param opts - { render: () => WriterNode, ttl?: number (ms, 0 = no timeout) }
 * @returns The island's URL path
 *
 * ```tsx
 * function DashboardPage() {
 *   const grid = useValue(() => new GridState())
 *   const chartUrl = useIsland('/dashboard/chart', {
 *     render: () => <Chart data={grid.value.getSummary()} />,
 *     ttl: 300_000,  // 5 min
 *   })
 *   return (
 *     <HtmlPage>
 *       <div data-island={chartUrl}>
 *         <Chart data={grid.value.getSummary()} />
 *       </div>
 *     </HtmlPage>
 *   )
 * }
 * ```
 */
export function useIsland(path: string, opts: {
  render: () => WriterNode
  ttl?: number
}): string {
  const { context } = nextSlot()

  if (!context.sidecar) {
    // No sidecar — just return the path, no dynamic registration
    return path
  }

  // Use the path as the memo key (not slot index) because child components
  // share the parent's HookContext and hookIndex resets between resolutions.
  const fullPath = path.startsWith('/') ? path : '/' + path
  const key = `island_${fullPath}`

  // Check if we already registered this island
  let entry: ResponderEntry | undefined = context.memos.get(key)?.value as ResponderEntry | undefined

  if (!entry) {
    // First call — register the responder
    entry = context.sidecar.registerResponder(path, {
      render: opts.render,
      ttl: opts.ttl ?? 0,
      parentId: context.centerId ?? '',
    })
    context.memos.set(key, { value: entry, deps: [] })

    // Cleanup on unmount
    context.cleanups.push(() => {
      if (entry) context.sidecar?.unregisterResponder(entry.id)
    })
  }

  // Heartbeat: reset TTL on every render
  context.sidecar.heartbeat(entry.id)

  // Set partialUrl on context so useAction handlers inside this component
  // generate __rc('h_N', args, partialUrl) for partial refresh instead of full reload
  context.partialUrl = entry.path

  return entry.path
}

// ── island() HOC ──────────────────────────────────────────────────────

/**
 * `island(ComponentFn)` — wraps a component as an island.
 *
 * The returned component renders its content inside an `<island>` boundary.
 * All sidecar handlers (onClick, etc.) inside the island automatically
 * trigger partial refresh — only the island's content is re-rendered,
 * not the entire page.
 *
 * Props:
 * - path: URL path for the island (required)
 * - shadow: wrap in Declarative Shadow DOM (optional)
 * - ttl: auto-destroy timeout in ms (optional)
 * - ...rest: passed through to the original component
 *
 * ```tsx
 * const ChartIsland = island(() => {
 *   const data = useValue(() => loadData())
 *   return <div onClick={() => data.value.refresh()}>
 *     <Chart data={data.value} />
 *   </div>
 * })
 *
 * // Usage — auto partial refresh on click
 * <ChartIsland path="/chart" />
 * ```
 */
// ── useServerFunction — Remote-callable Server Function Hook ─────────────

/**
 * Register a server-side function that can be called from client-side code.
 *
 * The function is registered in the SidecarRegistry as a session-scoped
 * dynamic handler with a generated short id. Pass the returned handle to
 * `useClientFunction` deps and call it from the client with `await`.
 *
 * ⚠️ Remote calls are ALWAYS async — the client must `await` the result.
 * For server-to-client calls, mount a component-scoped browser function with
 * `useClientFunctionConnection` and call it through the sidecar registry.
 *
 * Usage:
 * ```tsx
 * function MyPage() {
 *   const saveData = useServerFunction(async (data) => {
 *     await db.save(data)
 *     return { ok: true }
 *   })
 *
 *   const handleClick = useClientFunction(async () => {
 *     const result = await __deps.saveData({ name: 'test' })
 *     alert(result.ok)
 *   }, { saveData })
 *
 *   return <button onClick={handleClick}>Save</button>
 * }
 * ```
 */
export function useServerFunction<TArgs = any, TResult = any>(
  fn: (args: TArgs) => TResult | Promise<TResult>,
): ServerFunctionHandle<TArgs, TResult>
export function useServerFunction<TArgs = any, TResult = any>(
  name: string,
  fn: (args: TArgs) => TResult | Promise<TResult>,
): ServerFunctionHandle<TArgs, TResult>
export function useServerFunction<TArgs = any, TResult = any>(
  nameOrFn: string | ((args: TArgs) => TResult | Promise<TResult>),
  maybeFn?: (args: TArgs) => TResult | Promise<TResult>,
): ServerFunctionHandle<TArgs, TResult> {
  const { index, context } = nextSlot()
  const key = `serverfn_${index}`
  const explicitName = typeof nameOrFn === 'string' ? nameOrFn : undefined
  const fn = (typeof nameOrFn === 'function' ? nameOrFn : maybeFn) as (args: TArgs) => TResult | Promise<TResult>
  if (typeof fn !== 'function') throw new Error('useServerFunction() requires a function')

  // Check if we already have a registration for this slot
  const prev = context.memos.get(key) as { value: ServerFunctionHandle<TArgs, TResult>; name?: string; deps: any[] } | undefined

  if (prev && prev.name === explicitName) {
    if (context.sidecar) {
      const next = context.sidecar.registerServerFn(explicitName, fn, prev.value.__serverFnId, { sessionId: context.sessionId })
      context.memos.set(key, { value: next, name: explicitName, deps: [explicitName, next.__serverFnId] } as any)
      return next
    }
    return prev.value
  }

  let handle: ServerFunctionHandle<TArgs, TResult>
  if (context.sidecar) {
    handle = context.sidecar.registerServerFn(explicitName, fn, undefined, { sessionId: context.sessionId })
  } else {
    const fallbackId = explicitName || `sf_${Math.random().toString(36).slice(2, 8)}`
    handle = Object.assign(
      async () => { throw new Error('useServerFunction() requires a sidecar registry to be callable from the client') },
      { __serverFn: true as const, __serverFnId: fallbackId, __serverFnName: fallbackId, __serverFnSessionId: context.sessionId }
    ) as ServerFunctionHandle<TArgs, TResult>
  }

  context.memos.set(key, { value: handle, name: explicitName, deps: [explicitName, handle.__serverFnId] } as any)
  return handle
}

/**
 * Register a session-scoped server event handler and return the callable handle.
 *
 * This is the preferred name for dynamic server callbacks that are passed to
 * client functions through deps. It intentionally does not accept a global
 * string name; the runtime allocates a short handler id in the current session.
 */
export function useServerEventHandler<TArgs = any, TResult = any>(
  fn: (args: TArgs) => TResult | Promise<TResult>,
): ServerFunctionHandle<TArgs, TResult> {
  return useServerFunction(fn)
}

export interface IslandCurrent {
  /** Return a refresh function scoped to the current island/reactor context. */
  reload(): () => void
}

export interface IslandFactory {
  <P extends Record<string, any>>(
    comp: (props: P) => WriterNode,
  ): (props: P & { path: string; shadow?: boolean; ttl?: number }) => WriterNode
  current: IslandCurrent
}

function createIslandComponent<P extends Record<string, any>>(
  comp: (props: P) => WriterNode,
): (props: P & { path: string; shadow?: boolean; ttl?: number }) => WriterNode {
  const islandComp = (props: P & { path: string; shadow?: boolean; ttl?: number }): WriterNode => {
    const { path, shadow, ttl, ...compProps } = props
    const sourceId = `island:${(comp as any).displayName || (comp as any).name || 'Anonymous'}`
    const content = new DynamicWriter({ id: sourceId, load: () => comp as any }, compProps as Record<string, any>)
    return new IslandWriter([content] as any[], path, shadow, ttl)
  }
  // Preserve display name for debugging
  ;(islandComp as any).displayName = `Island(${(comp as any).displayName || (comp as any).name || 'Anonymous'})`
  return islandComp
}

export const island: IslandFactory = Object.assign(createIslandComponent, {
  current: {
    reload: () => useRefresher(),
  },
})
