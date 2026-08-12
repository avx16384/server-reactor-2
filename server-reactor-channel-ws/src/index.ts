/**
 * WebSocket channel adapter for server-reactor.
 *
 * WS is already message-based (no framing needed), so the ChannelPort
 * adapter is straightforward — each WS message = one channel message.
 *
 * This package provides:
 * - WS-specific event types: ws:open, ws:message, ws:close
 * - WS-specific hooks: useConnection(), useWsMessage()
 * - createRealtimeSession: per-connection WS session with useState
 * - createWsEndpoint / useWsEndpoint: independently mountable WS endpoint
 * - createWsChannelPort: adapt any WS socket to ChannelPort
 *
 * Usage:
 *   import { createWsChannelPort, createRealtimeSession, useConnection, useWsMessage } from 'server-reactor-channel-ws'
 *
 *   // Option A: Use createRealtimeSession (simple API)
 *   const session = createRealtimeSession(component, { send: ws.send.bind(ws) })
 *   session.open(connId, path, headers)
 *   session.message(connId, data, false)
 *
 *   // Option B: Use createWsChannelPort + createChannelSession (generic API)
 *   const port = createWsChannelPort(wsSocket)
 *   const session = createChannelSession(component, port, { channelType: 'ws', connectionId, ... })
 */

import {
  createReactorCenter,
  createChannelSession,
  useChannel,
  useEvent,
  type ChannelPort,
  type ChannelInfo,
  type ChannelSession,
  type ReactorComponent,
  type AnyServerEvent,
  type Writer,
  type RequestUnpack,
  executeWriterAsync,
  getSidecarRegistry,
} from 'server-reactor'
import type { WsRequestEvent } from 'server-reactor'
import { encode as msgpackEncode, decode as msgpackDecode } from '@msgpack/msgpack'

// ── WS Event Types ────────────────────────────────────────────────────

export interface WsOpenEvent {
  type: 'ws:open'
  timestamp: number
  source: string
  data: { connectionId: string; path: string; headers: Record<string, string> }
}

export interface WsMessageEvent {
  type: 'ws:message'
  timestamp: number
  source: string
  data: {
    connectionId: string
    message: string | Buffer
    isBinary: boolean
    path?: string
    headers?: Record<string, string>
  }
}

export interface WsCloseEvent {
  type: 'ws:close'
  timestamp: number
  source: string
  data: {
    connectionId: string
    code: number
    reason: string
    path?: string
    headers?: Record<string, string>
  }
}

// ── WS ChannelPort Adapter ────────────────────────────────────────────

/**
 * Minimal interface for a WebSocket.
 * Any WS library can implement this to integrate.
 */
export interface WsSocket {
  send(data: string | Buffer): void
  close(): void
  on(event: 'message', handler: (data: string | Buffer) => void): this
  on(event: 'close', handler: () => void): this
  on(event: 'error', handler: (err: Error) => void): this
}

/**
 * Adapt a WebSocket into a ChannelPort.
 * No framing needed — WS is already message-based.
 */
export function createWsChannelPort(socket: WsSocket): ChannelPort {
  const messageHandlers: ((message: string | Buffer) => void)[] = []
  const closeHandlers: (() => void)[] = []
  const errorHandlers: ((error: Error) => void)[] = []

  socket.on('message', (data) => {
    for (const h of messageHandlers) h(data)
  })

  socket.on('close', () => {
    for (const h of closeHandlers) h()
  })

  socket.on('error', (err) => {
    for (const h of errorHandlers) h(err)
  })

  return {
    send(message) { socket.send(message) },
    close() { socket.close() },
    onMessage(handler) { messageHandlers.push(handler) },
    onClose(handler) { closeHandlers.push(handler) },
    onError(handler) { errorHandlers.push(handler) },
  }
}

// ── WS-specific Info & Hooks ──────────────────────────────────────────

/** Extended ChannelInfo for WS connections */
export interface WsChannelInfo extends ChannelInfo {
  channelType: 'ws'
  meta: {
    path?: string
    headers?: Record<string, string>
  }
}

/**
 * Access WS-specific connection info.
 * Works in ws:open, ws:message, ws:close events.
 */
export function useConnection(): { connectionId: string; path?: string; headers?: Record<string, string> } {
  const event = useEvent()
  if (!event) throw new Error('useConnection() can only be used inside a WS event handler')
  if (event.type === 'ws:open') {
    return (event as unknown as WsOpenEvent).data
  }
  if (event.type === 'ws:message') {
    const data = (event as unknown as WsMessageEvent).data
    return { connectionId: data.connectionId, path: data.path, headers: data.headers }
  }
  if (event.type === 'ws:close') {
    const data = (event as unknown as WsCloseEvent).data
    return { connectionId: data.connectionId, path: data.path, headers: data.headers }
  }
  throw new Error('useConnection() can only be used inside WS event handlers (ws:open, ws:message, ws:close)')
}

/**
 * Access the current WS message data.
 * Returns null for non-message events.
 */
export function useWsMessage(): { message: string | Buffer; isBinary: boolean; connectionId: string } | null {
  const event = useEvent()
  if (!event || event.type !== 'ws:message') return null
  const data = (event as unknown as WsMessageEvent).data
  return { message: data.message, isBinary: data.isBinary, connectionId: data.connectionId }
}

// ── Realtime Session (WS-specific) ───────────────────────────────────

let instanceCounter = 0

/**
 * A realtime session wraps a single WS connection with its own ReactorCenter.
 * Per-connection useState, WS-specific event types.
 *
 * Usage:
 *   const session = createRealtimeSession(wsComponent, { send: ws.send.bind(ws) })
 *   session.open(connectionId, path, headers)
 *   session.message(connectionId, data, isBinary)
 *   session.close(connectionId, code, reason)
 */
export interface RealtimeSession {
  /** Call when WS connection opens */
  open(connectionId: string, path: string, headers: Record<string, string>): Promise<string>
  /** Call when a WS message arrives */
  message(connectionId: string, message: string | Buffer, isBinary: boolean): Promise<string>
  /** Call when WS connection closes */
  close(connectionId: string, code: number, reason: string): Promise<string>
  /** Shut down the session */
  shutdown(): void
}

export interface RealtimeSessionOptions {
  /** Function to send output back to the WS client */
  send?: (output: string) => void
}

export function createRealtimeSession(
  component: ReactorComponent<any, any>,
  opts?: RealtimeSessionOptions,
): RealtimeSession {
  let center = createReactorCenter(`rt_ws_${++instanceCounter}`)
  center.register(['ws:open', 'ws:message', 'ws:close'], component)
  const connections = new Map<string, { path: string; headers: Record<string, string> }>()

  async function dispatchWs(event: AnyServerEvent): Promise<string> {
    const writers = await center.dispatch(event)
    const writer = writers[0] ?? null
    let output = ''
    if (writer && typeof writer === 'object' && 'write' in writer) {
      output = (writer as Writer).write({})
      if (opts?.send) opts.send(output)
    }
    return output
  }

  return {
    async open(connectionId, path, headers) {
      connections.set(connectionId, { path, headers })
      return dispatchWs({
        type: 'ws:open',
        timestamp: Date.now(),
        source: connectionId,
        data: { connectionId, path, headers },
      })
    },
    async message(connectionId, message, isBinary) {
      const meta = connections.get(connectionId)
      return dispatchWs({
        type: 'ws:message',
        timestamp: Date.now(),
        source: connectionId,
        data: { connectionId, message, isBinary, path: meta?.path, headers: meta?.headers },
      })
    },
    async close(connectionId, code, reason) {
      const meta = connections.get(connectionId)
      const output = await dispatchWs({
        type: 'ws:close',
        timestamp: Date.now(),
        source: connectionId,
        data: { connectionId, code, reason, path: meta?.path, headers: meta?.headers },
      })
      connections.delete(connectionId)
      center.shutdown()
      return output
    },
    shutdown() {
      connections.clear()
      center.shutdown()
    },
  }
}

// ── Independently Mountable WS Endpoint ──────────────────────────────

let endpointConnectionCounter = 0

export interface WsEndpointMountOptions {
  connectionId?: string
  headers?: Record<string, string>
}

export interface MountedWsEndpoint {
  readonly connectionId: string
  readonly path: string
  readonly session: RealtimeSession
  readonly opened: Promise<string>
  close(code?: number, reason?: string): Promise<string>
  shutdown(): void
}

export interface WsEndpoint {
  readonly path: string
  mount(socket: WsSocket, opts?: WsEndpointMountOptions): MountedWsEndpoint
}

/**
 * Create an independently mountable WS/WSS endpoint.
 *
 * The endpoint is transport-level: pass any accepted WebSocket-like socket to
 * mount(), and the component runs through the same reactive/reflex hook model
 * as HTTP/HTML surfaces.
 */
export function createWsEndpoint(
  path: string,
  component: ReactorComponent<any, any>,
): WsEndpoint {
  return {
    path,
    mount(socket, opts = {}) {
      const connectionId = opts.connectionId ?? `ws_${++endpointConnectionCounter}`
      const session = createRealtimeSession(component, {
        send(output) {
          socket.send(output)
        },
      })
      let closed = false

      const mounted: MountedWsEndpoint = {
        connectionId,
        path,
        session,
        opened: session.open(connectionId, path, opts.headers ?? {}),
        close(code = 1000, reason = 'closed') {
          if (closed) return Promise.resolve('')
          closed = true
          return session.close(connectionId, code, reason)
        },
        shutdown() {
          closed = true
          session.shutdown()
        },
      }

      socket.on('message', (data) => {
        void session.message(connectionId, data, Buffer.isBuffer(data))
      })
      socket.on('close', () => {
        void mounted.close(1000, 'ws socket closed')
      })
      socket.on('error', (err) => {
        void mounted.close(1011, err.message)
      })

      return mounted
    },
  }
}

/**
 * Naming alias for endpoint-style authoring. This is intentionally a factory:
 * it declares a WS endpoint surface, then mount() binds a concrete socket.
 */
export const useWsEndpoint = createWsEndpoint

// ── WS Channel Session (using generic ChannelSession) ────────────────

export interface WsSessionOptions {
  connectionId: string
  path?: string
  headers?: Record<string, string>
}

/**
 * Create a channel session over a WS socket using the generic ChannelSession.
 * Uses ws:open/ws:message/ws:close event types.
 */
export function createWsSession(
  component: ReactorComponent<any, any>,
  socket: WsSocket,
  opts: WsSessionOptions,
): ChannelSession {
  const port = createWsChannelPort(socket)

  const session = createChannelSession(component, port, {
    channelType: 'ws',
    connectionId: opts.connectionId,
    meta: {
      path: opts.path,
      headers: opts.headers,
    },
    eventTypes: {
      open: 'ws:open',
      message: 'ws:message',
      close: 'ws:close',
    },
  })

  // Auto-wire port events to session
  port.onMessage((msg) => session.message(msg))
  port.onClose(() => session.close('ws socket closed'))

  return session
}

// ── WS HTTP Emulation Bridge — Multi-Mode Protocol ──────────────────
//
// 4 transport modes: frame(binary|json) × payload(msgpack|json)
//
// Binary Request Frame (0x52):
//   [0] 0x52  [1] methodCode  [2] payloadCode(0x01=msgpack,0x02=json)
//   [3-4] pathLen  [5..] path  [..] requestIdLen  [..] requestId
//   [..] payloadLen(u32)  [..] payload bytes
//
// Binary Response Frame (0x53):
//   [0] 0x53  [1] payloadCode  [2-3] status(u16)
//   [4-5] requestIdLen  [6..] requestId
//   [..] payloadLen(u32)  [..] payload bytes
//
// JSON frames: { type, requestId, method, path, payloadEncoding, p(base64)|inline fields }
// Detection: byte[0] === 0x7B → JSON, else binary.

const METHOD_GET    = 1
const METHOD_POST   = 2
const METHOD_PUT    = 3
const METHOD_PATCH  = 4
const METHOD_DELETE = 5
const METHOD_OTHER  = 0xFF

const METHOD_MAP: Record<string, number> = {
  GET: METHOD_GET, POST: METHOD_POST, PUT: METHOD_PUT,
  PATCH: METHOD_PATCH, DELETE: METHOD_DELETE,
}
const METHOD_RMAP: Record<number, string> = {
  [METHOD_GET]: 'GET', [METHOD_POST]: 'POST', [METHOD_PUT]: 'PUT',
  [METHOD_PATCH]: 'PATCH', [METHOD_DELETE]: 'DELETE',
}

const FRAME_REQUEST    = 0x52
const FRAME_RESPONSE   = 0x53
const JSON_MARKER      = 0x7B
const PAYLOAD_MSGPACK   = 0x01
const PAYLOAD_JSON      = 0x02
const PAYLOAD_REACTOR_BIN = 0x03  // schema-driven positional binary

export type WsTransportMode = 'bin+msgpack' | 'bin+json' | 'json+msgpack' | 'json+json' | 'reactor-bin'

// ── JSON frame interfaces (legacy / convenience) ────────────────────

export interface WsHttpRequestFrame {
  type: 'request'
  /** Unique request ID — echoed in response for correlation */
  requestId: string
  method: string
  path: string
  query?: Record<string, string>
  headers?: Record<string, string>
  params?: Record<string, string>
  body?: any
}

export interface WsHttpResponseFrame {
  type: 'response'
  requestId: string
  status: number
  headers?: Record<string, string>
  body?: string
  /** Partial refresh — innerHTML swap */
  __partial?: string
  __html?: string
  /** Full swap — outerHTML swap */
  __swap?: { sel: string; html: string }
  /** Full page replacement */
  __full?: string
}

// ── Payload helpers ───────────────────────────────────────────────────

function buildRequestPayload(frame: WsHttpRequestFrame, methodCode: number): Record<string, any> {
  const payload: Record<string, any> = {}
  if (frame.query && Object.keys(frame.query).length) payload.query = frame.query
  if (frame.headers && Object.keys(frame.headers).length) payload.headers = frame.headers
  if (frame.params && Object.keys(frame.params).length) payload.params = frame.params
  if (frame.body !== undefined) payload.body = frame.body
  if (methodCode === METHOD_OTHER) payload.methodStr = frame.method
  return payload
}

function buildResponsePayload(frame: WsHttpResponseFrame): Record<string, any> {
  const payload: Record<string, any> = {}
  if (frame.headers && Object.keys(frame.headers).length) payload.headers = frame.headers
  if (frame.body !== undefined) payload.body = frame.body
  if (frame.__partial !== undefined) payload.__partial = frame.__partial
  if (frame.__html !== undefined) payload.__html = frame.__html
  if (frame.__swap !== undefined) payload.__swap = frame.__swap
  if (frame.__full !== undefined) payload.__full = frame.__full
  return payload
}

function encodePayload(payload: Record<string, any>, mode: 'msgpack' | 'json'): Buffer {
  if (mode === 'msgpack') {
    const u8 = msgpackEncode(payload) as Uint8Array
    return Buffer.from(u8.buffer, u8.byteOffset, u8.byteLength)
  }
  return Buffer.from(JSON.stringify(payload), 'utf-8')
}

function decodePayload(buf: Buffer, mode: 'msgpack' | 'json'): Record<string, any> {
  if (buf.length === 0) return {}
  if (mode === 'msgpack') return msgpackDecode(buf) as Record<string, any>
  return JSON.parse(buf.toString('utf-8'))
}

// ── ReactorBin Codec ──────────────────────────────────────────────────
//
// Schema-driven positional binary codec. No field names on wire.
// Schema defined as JS objects, shared with Rust at connection setup.
//
// Schema format:
//   { prim: 'u32' | 'string' | 'bool' | ... }
//   { type: 'struct', fields: [{ name, type: schema }, ...] }
//   { type: 'map', key: schema, val: schema }
//   { type: 'array', item: schema }
//   { type: 'enum', variants: [{ name, data: schema | null }, ...] }
//   { type: 'ref', name: string }

export interface BinSchema {
  prim?: string
  type?: 'struct' | 'map' | 'array' | 'enum' | 'ref'
  fields?: { name: string; type: BinSchema }[]
  key?: BinSchema
  val?: BinSchema
  item?: BinSchema
  variants?: { name: string; data: BinSchema | null }[]
  name?: string  // for ref
}

/** Registry of named schemas + route bindings */
export class BinSchemaRegistry {
  private schemas = new Map<string, BinSchema>()
  private routeSchemas = new Map<string, { input?: string; output?: string }>()

  registerSchema(name: string, schema: BinSchema) {
    this.schemas.set(name, schema)
  }

  registerRoute(pattern: string, inputSchema?: string, outputSchema?: string) {
    this.routeSchemas.set(pattern, { input: inputSchema, output: outputSchema })
  }

  get(name: string): BinSchema | undefined { return this.schemas.get(name) }

  resolve(schema: BinSchema): BinSchema {
    if (schema.type === 'ref' && schema.name) {
      return this.schemas.get(schema.name) ?? schema
    }
    return schema
  }

  getRouteSchemas(pattern: string) { return this.routeSchemas.get(pattern) }
}

// Varint encode/decode (LE continuation bit, matches Rust)
function encodeVarint(val: number): Buffer {
  const bytes: number[] = []
  let v = val >>> 0  // unsigned 32-bit
  do {
    let b = v & 0x7F
    v >>>= 7
    if (v > 0) b |= 0x80
    bytes.push(b)
  } while (v > 0)
  return Buffer.from(bytes)
}

function decodeVarint(buf: Buffer, off: number): { val: number; consumed: number } | null {
  let val = 0, shift = 0, i = off
  while (i < buf.length) {
    const b = buf[i++]
    val |= (b & 0x7F) << shift
    shift += 7
    if ((b & 0x80) === 0) return { val, consumed: i - off }
    if (shift >= 32) return null  // overflow
  }
  return null
}

// Schema-aware encode
export function binEncode(value: any, schema: BinSchema, reg: BinSchemaRegistry): Buffer {
  const resolved = reg.resolve(schema)

  if (resolved.prim) {
    return binEncodePrim(value, resolved.prim)
  }

  if (resolved.type === 'struct' && resolved.fields) {
    const parts: Buffer[] = []
    for (const field of resolved.fields) {
      const fv = value?.[field.name]
      parts.push(binEncode(fv, field.type, reg) as unknown as Buffer)
    }
    return Buffer.concat(parts)
  }

  if (resolved.type === 'map' && resolved.key && resolved.val) {
    const entries = value ? Object.entries(value) : []
    const parts: Buffer[] = [encodeVarint(entries.length) as unknown as Buffer]
    for (const [k, v] of entries) {
      parts.push(binEncode(k, resolved.key, reg) as unknown as Buffer)
      parts.push(binEncode(v, resolved.val, reg) as unknown as Buffer)
    }
    return Buffer.concat(parts)
  }

  if (resolved.type === 'array' && resolved.item) {
    const arr = Array.isArray(value) ? value : []
    const parts: Buffer[] = [encodeVarint(arr.length) as unknown as Buffer]
    for (const item of arr) {
      parts.push(binEncode(item, resolved.item, reg) as unknown as Buffer)
    }
    return Buffer.concat(parts)
  }

  if (resolved.type === 'enum' && resolved.variants) {
    const tag = value?._tag ?? 0
    const variant = resolved.variants[tag]
    const parts: Buffer[] = [Buffer.from([tag])]
    if (variant?.data && value?._data !== undefined) {
      parts.push(binEncode(value._data, variant.data, reg) as unknown as Buffer)
    }
    return Buffer.concat(parts)
  }

  return Buffer.alloc(0)
}

function binEncodePrim(value: any, prim: string): Buffer {
  switch (prim) {
    case 'bool': return Buffer.from([value ? 1 : 0])
    case 'u8': return Buffer.from([value ?? 0])
    case 'u16': { const b = Buffer.alloc(2); b.writeUInt16BE(value ?? 0); return b }
    case 'u32': { const b = Buffer.alloc(4); b.writeUInt32BE(value ?? 0); return b }
    case 'u64': { const b = Buffer.alloc(8); b.writeBigUInt64BE(BigInt(value ?? 0)); return b }
    case 'i8': return Buffer.from([value ?? 0])
    case 'i16': { const b = Buffer.alloc(2); b.writeInt16BE(value ?? 0); return b }
    case 'i32': { const b = Buffer.alloc(4); b.writeInt32BE(value ?? 0); return b }
    case 'i64': { const b = Buffer.alloc(8); b.writeBigInt64BE(BigInt(value ?? 0)); return b }
    case 'f32': { const b = Buffer.alloc(4); b.writeFloatBE(value ?? 0); return b }
    case 'f64': { const b = Buffer.alloc(8); b.writeDoubleBE(value ?? 0); return b }
    case 'string': case 'str': {
      const s = String(value ?? '')
      const sb = Buffer.from(s, 'utf-8')
      return Buffer.concat([encodeVarint(sb.length), sb])
    }
    case 'bytes': {
      const b = Buffer.isBuffer(value) ? value : Buffer.from(value ?? [])
      return Buffer.concat([encodeVarint(b.length), b])
    }
    default: return Buffer.alloc(0)
  }
}

// Schema-aware decode
export function binDecode(buf: Buffer, off: number, schema: BinSchema, reg: BinSchemaRegistry): { value: any; consumed: number } | null {
  const resolved = reg.resolve(schema)

  if (resolved.prim) {
    return binDecodePrim(buf, off, resolved.prim)
  }

  if (resolved.type === 'struct' && resolved.fields) {
    const obj: Record<string, any> = {}
    let pos = off
    for (const field of resolved.fields) {
      const r = binDecode(buf, pos, field.type, reg)
      if (!r) return null
      obj[field.name] = r.value
      pos += r.consumed
    }
    return { value: obj, consumed: pos - off }
  }

  if (resolved.type === 'map' && resolved.key && resolved.val) {
    const vr = decodeVarint(buf, off)
    if (!vr) return null
    const count = vr.val
    let pos = off + vr.consumed
    const obj: Record<string, any> = {}
    for (let i = 0; i < count; i++) {
      const kr = binDecode(buf, pos, resolved.key, reg)
      if (!kr) return null
      pos += kr.consumed
      const vlr = binDecode(buf, pos, resolved.val, reg)
      if (!vlr) return null
      pos += vlr.consumed
      obj[kr.value] = vlr.value
    }
    return { value: obj, consumed: pos - off }
  }

  if (resolved.type === 'array' && resolved.item) {
    const vr = decodeVarint(buf, off)
    if (!vr) return null
    const count = vr.val
    let pos = off + vr.consumed
    const arr: any[] = []
    for (let i = 0; i < count; i++) {
      const r = binDecode(buf, pos, resolved.item, reg)
      if (!r) return null
      arr.push(r.value)
      pos += r.consumed
    }
    return { value: arr, consumed: pos - off }
  }

  if (resolved.type === 'enum' && resolved.variants) {
    if (off >= buf.length) return null
    const tag = buf[off]
    const variant = resolved.variants[tag]
    let pos = off + 1
    let data: any = undefined
    if (variant?.data) {
      const r = binDecode(buf, pos, variant.data, reg)
      if (!r) return null
      data = r.value
      pos += r.consumed
    }
    return { value: { _tag: tag, _data: data, _name: variant?.name }, consumed: pos - off }
  }

  return null
}

function binDecodePrim(buf: Buffer, off: number, prim: string): { value: any; consumed: number } | null {
  switch (prim) {
    case 'bool': return off < buf.length ? { value: buf[off] !== 0, consumed: 1 } : null
    case 'u8': return off < buf.length ? { value: buf[off], consumed: 1 } : null
    case 'u16': return off + 2 <= buf.length ? { value: buf.readUInt16BE(off), consumed: 2 } : null
    case 'u32': return off + 4 <= buf.length ? { value: buf.readUInt32BE(off), consumed: 4 } : null
    case 'u64': return off + 8 <= buf.length ? { value: Number(buf.readBigUInt64BE(off)), consumed: 8 } : null
    case 'i8': return off < buf.length ? { value: buf.readInt8(off), consumed: 1 } : null
    case 'i16': return off + 2 <= buf.length ? { value: buf.readInt16BE(off), consumed: 2 } : null
    case 'i32': return off + 4 <= buf.length ? { value: buf.readInt32BE(off), consumed: 4 } : null
    case 'i64': return off + 8 <= buf.length ? { value: Number(buf.readBigInt64BE(off)), consumed: 8 } : null
    case 'f32': return off + 4 <= buf.length ? { value: buf.readFloatBE(off), consumed: 4 } : null
    case 'f64': return off + 8 <= buf.length ? { value: buf.readDoubleBE(off), consumed: 8 } : null
    case 'string': case 'str': {
      const vr = decodeVarint(buf, off)
      if (!vr) return null
      const start = off + vr.consumed
      if (start + vr.val > buf.length) return null
      return { value: buf.toString('utf-8', start, start + vr.val), consumed: vr.consumed + vr.val }
    }
    case 'bytes': {
      const vr = decodeVarint(buf, off)
      if (!vr) return null
      const start = off + vr.consumed
      if (start + vr.val > buf.length) return null
      return { value: buf.subarray(start, start + vr.val), consumed: vr.consumed + vr.val }
    }
    default: return null
  }
}

// ── Binary Frame Encoder ────────────────────────────────────────────

export function encodeRequestFrame(frame: WsHttpRequestFrame, mode: WsTransportMode = 'bin+msgpack'): Buffer {
  const methodCode = METHOD_MAP[frame.method] ?? METHOD_OTHER
  const pathBuf = Buffer.from(frame.path, 'utf-8')
  const reqIdBuf = Buffer.from(frame.requestId, 'utf-8')
  const payloadMode = mode === 'bin+msgpack' ? 'msgpack' : 'json'
  const payloadCode = payloadMode === 'msgpack' ? PAYLOAD_MSGPACK : PAYLOAD_JSON

  const payload = buildRequestPayload(frame, methodCode)
  const payloadBuf = encodePayload(payload, payloadMode)

  const totalLen = 1 + 1 + 1 + 2 + pathBuf.length + 2 + reqIdBuf.length + 4 + payloadBuf.length
  const buf = Buffer.allocUnsafe(totalLen)
  let off = 0

  buf[off++] = FRAME_REQUEST
  buf[off++] = methodCode
  buf[off++] = payloadCode
  buf.writeUInt16BE(pathBuf.length, off); off += 2
  pathBuf.copy(buf, off); off += pathBuf.length
  buf.writeUInt16BE(reqIdBuf.length, off); off += 2
  reqIdBuf.copy(buf, off); off += reqIdBuf.length
  buf.writeUInt32BE(payloadBuf.length, off); off += 4
  payloadBuf.copy(buf, off)

  return buf
}

export function decodeRequestFrame(buf: Buffer): WsHttpRequestFrame | null {
  try {
    if (buf[0] !== FRAME_REQUEST) return null
    let off = 1

    const methodCode = buf[off++]
    const method = METHOD_RMAP[methodCode]

    const payloadCode = buf[off++]
    const payloadMode: 'msgpack' | 'json' = payloadCode === PAYLOAD_MSGPACK ? 'msgpack' : 'json'

    const pathLen = buf.readUInt16BE(off); off += 2
    const path = buf.toString('utf-8', off, off + pathLen); off += pathLen

    const reqIdLen = buf.readUInt16BE(off); off += 2
    const requestId = buf.toString('utf-8', off, off + reqIdLen); off += reqIdLen

    const payloadLen = buf.readUInt32BE(off); off += 4
    const payload = decodePayload(buf.subarray(off, off + payloadLen), payloadMode)

    return {
      type: 'request',
      requestId,
      method: method ?? (payload.methodStr as string) ?? 'GET',
      path,
      query: payload.query ?? {},
      headers: payload.headers ?? {},
      params: payload.params ?? {},
      body: payload.body,
    }
  } catch {
    return null
  }
}

// ── ReactorBin Frame Codec ───────────────────────────────────────────
// Uses varint lengths instead of fixed-width fields.
// Body is schema-encoded (positional, no field names).

export function decodeRequestFrameReactorBin(buf: Buffer): WsHttpRequestFrame | null {
  try {
    if (buf[0] !== FRAME_REQUEST) return null
    let off = 1

    const methodCode = buf[off++]
    const method = METHOD_RMAP[methodCode]

    const payloadCode = buf[off++]
    if (payloadCode !== PAYLOAD_REACTOR_BIN) return null

    // varint pathLen + path
    const pathLenR = decodeVarint(buf, off); if (!pathLenR) return null
    off += pathLenR.consumed
    const path = buf.toString('utf-8', off, off + pathLenR.val); off += pathLenR.val

    // varint reqIdLen + reqId
    const reqIdLenR = decodeVarint(buf, off); if (!reqIdLenR) return null
    off += reqIdLenR.consumed
    const requestId = buf.toString('utf-8', off, off + reqIdLenR.val); off += reqIdLenR.val

    // varint queryN + [varint kLen][k][varint vLen][v]*
    const query: Record<string, string> = {}
    const queryNR = decodeVarint(buf, off); if (!queryNR) return null
    off += queryNR.consumed
    for (let i = 0; i < queryNR.val; i++) {
      const kLenR = decodeVarint(buf, off); if (!kLenR) return null
      off += kLenR.consumed
      const k = buf.toString('utf-8', off, off + kLenR.val); off += kLenR.val
      const vLenR = decodeVarint(buf, off); if (!vLenR) return null
      off += vLenR.consumed
      const v = buf.toString('utf-8', off, off + vLenR.val); off += vLenR.val
      query[k] = v
    }

    // varint bodyLen + body (raw bytes — schema decode happens at handler level)
    const bodyLenR = decodeVarint(buf, off); if (!bodyLenR) return null
    off += bodyLenR.consumed
    const body = bodyLenR.val > 0 ? buf.toString('utf-8', off, off + bodyLenR.val) : undefined
    off += bodyLenR.val

    return {
      type: 'request',
      requestId,
      method: method ?? 'GET',
      path,
      query,
      headers: {},
      params: {},
      body,
    }
  } catch {
    return null
  }
}

export function encodeResponseFrameReactorBin(frame: WsHttpResponseFrame): Buffer {
  const reqIdBuf = Buffer.from(frame.requestId, 'utf-8')
  const bodyBuf = frame.body ? Buffer.from(frame.body, 'utf-8') : Buffer.alloc(0)

  const parts: Buffer[] = [
    Buffer.from([FRAME_RESPONSE, PAYLOAD_REACTOR_BIN]),
    (() => { const b = Buffer.alloc(2); b.writeUInt16BE(frame.status ?? 200); return b })(),
    encodeVarint(reqIdBuf.length), reqIdBuf,
    encodeVarint(bodyBuf.length), bodyBuf,
  ]

  return Buffer.concat(parts)
}

export function encodeRequestFrameReactorBin(frame: WsHttpRequestFrame): Buffer {
  const pathBuf = Buffer.from(frame.path, 'utf-8')
  const reqIdBuf = Buffer.from(frame.requestId, 'utf-8')
  const methodCode = METHOD_MAP[frame.method] ?? METHOD_OTHER

  const query = frame.query ?? {}
  const queryEntries = Object.entries(query)

  const bodyBuf = frame.body !== undefined
    ? (typeof frame.body === 'string' ? Buffer.from(frame.body, 'utf-8') : Buffer.from(JSON.stringify(frame.body), 'utf-8'))
    : Buffer.alloc(0)

  const parts: Buffer[] = [
    Buffer.from([FRAME_REQUEST, methodCode, PAYLOAD_REACTOR_BIN]),
    encodeVarint(pathBuf.length), pathBuf,
    encodeVarint(reqIdBuf.length), reqIdBuf,
    encodeVarint(queryEntries.length),
  ]

  for (const [k, v] of queryEntries) {
    const kb = Buffer.from(k, 'utf-8')
    const vb = Buffer.from(v, 'utf-8')
    parts.push(encodeVarint(kb.length), kb, encodeVarint(vb.length), vb)
  }

  parts.push(encodeVarint(bodyBuf.length), bodyBuf)

  return Buffer.concat(parts)
}

export function encodeResponseFrame(frame: WsHttpResponseFrame, mode: WsTransportMode = 'bin+msgpack'): Buffer {
  const reqIdBuf = Buffer.from(frame.requestId, 'utf-8')
  const payloadMode = mode === 'bin+msgpack' ? 'msgpack' : 'json'
  const payloadCode = payloadMode === 'msgpack' ? PAYLOAD_MSGPACK : PAYLOAD_JSON

  const payload = buildResponsePayload(frame)
  const payloadBuf = encodePayload(payload, payloadMode)

  const totalLen = 1 + 1 + 2 + 2 + reqIdBuf.length + 4 + payloadBuf.length
  const buf = Buffer.allocUnsafe(totalLen)
  let off = 0

  buf[off++] = FRAME_RESPONSE
  buf[off++] = payloadCode
  buf.writeUInt16BE(frame.status, off); off += 2
  buf.writeUInt16BE(reqIdBuf.length, off); off += 2
  reqIdBuf.copy(buf, off); off += reqIdBuf.length
  buf.writeUInt32BE(payloadBuf.length, off); off += 4
  payloadBuf.copy(buf, off)

  return buf
}

export function decodeResponseFrame(buf: Buffer): WsHttpResponseFrame | null {
  try {
    if (buf[0] !== FRAME_RESPONSE) return null
    let off = 1

    const payloadCode = buf[off++]
    const payloadMode: 'msgpack' | 'json' = payloadCode === PAYLOAD_MSGPACK ? 'msgpack' : 'json'

    const status = buf.readUInt16BE(off); off += 2

    const reqIdLen = buf.readUInt16BE(off); off += 2
    const requestId = buf.toString('utf-8', off, off + reqIdLen); off += reqIdLen

    const payloadLen = buf.readUInt32BE(off); off += 4
    const payload = decodePayload(buf.subarray(off, off + payloadLen), payloadMode)

    const frame: WsHttpResponseFrame = { type: 'response', requestId, status }
    if (payload.headers) frame.headers = payload.headers
    if (payload.body !== undefined) frame.body = payload.body
    if (payload.__partial !== undefined) frame.__partial = payload.__partial
    if (payload.__html !== undefined) frame.__html = payload.__html
    if (payload.__swap !== undefined) frame.__swap = payload.__swap
    if (payload.__full !== undefined) frame.__full = payload.__full

    return frame
  } catch {
    return null
  }
}

// ── JSON Frame Encoder ───────────────────────────────────────────────

export function encodeRequestFrameJson(frame: WsHttpRequestFrame, mode: WsTransportMode = 'json+json'): string {
  const methodCode = METHOD_MAP[frame.method] ?? METHOD_OTHER
  if (mode === 'json+json') {
    const obj: Record<string, any> = { type: 'request', requestId: frame.requestId, method: frame.method, path: frame.path }
    if (frame.query && Object.keys(frame.query).length) obj.query = frame.query
    if (frame.headers && Object.keys(frame.headers).length) obj.headers = frame.headers
    if (frame.params && Object.keys(frame.params).length) obj.params = frame.params
    if (frame.body !== undefined) obj.body = frame.body
    return JSON.stringify(obj)
  }
  const payload = buildRequestPayload(frame, methodCode)
  const payloadBuf = encodePayload(payload, 'msgpack')
  return JSON.stringify({ type: 'request', requestId: frame.requestId, method: frame.method, path: frame.path, payloadEncoding: 'msgpack', p: payloadBuf.toString('base64') })
}

export function encodeResponseFrameJson(frame: WsHttpResponseFrame, mode: WsTransportMode = 'json+json'): string {
  if (mode === 'json+json') {
    const obj: Record<string, any> = { type: 'response', requestId: frame.requestId, status: frame.status }
    if (frame.headers && Object.keys(frame.headers).length) obj.headers = frame.headers
    if (frame.body !== undefined) obj.body = frame.body
    if (frame.__partial !== undefined) obj.__partial = frame.__partial
    if (frame.__html !== undefined) obj.__html = frame.__html
    if (frame.__swap !== undefined) obj.__swap = frame.__swap
    if (frame.__full !== undefined) obj.__full = frame.__full
    return JSON.stringify(obj)
  }
  const payload = buildResponsePayload(frame)
  const payloadBuf = encodePayload(payload, 'msgpack')
  return JSON.stringify({ type: 'response', requestId: frame.requestId, status: frame.status, payloadEncoding: 'msgpack', p: payloadBuf.toString('base64') })
}

export function decodeRequestFrameJson(str: string): WsHttpRequestFrame | null {
  try {
    const obj = JSON.parse(str)
    if (obj.type !== 'request') return null
    if (obj.payloadEncoding === 'msgpack' && obj.p) {
      const payloadBuf = Buffer.from(obj.p, 'base64')
      const payload = decodePayload(payloadBuf, 'msgpack')
      return { type: 'request', requestId: obj.requestId, method: obj.method ?? (payload.methodStr as string) ?? 'GET', path: obj.path, query: payload.query ?? {}, headers: payload.headers ?? {}, params: payload.params ?? {}, body: payload.body }
    }
    return { type: 'request', requestId: obj.requestId, method: obj.method ?? 'GET', path: obj.path, query: obj.query ?? {}, headers: obj.headers ?? {}, params: obj.params ?? {}, body: obj.body }
  } catch { return null }
}

export function decodeResponseFrameJson(str: string): WsHttpResponseFrame | null {
  try {
    const obj = JSON.parse(str)
    if (obj.type !== 'response') return null
    if (obj.payloadEncoding === 'msgpack' && obj.p) {
      const payloadBuf = Buffer.from(obj.p, 'base64')
      const payload = decodePayload(payloadBuf, 'msgpack')
      const frame: WsHttpResponseFrame = { type: 'response', requestId: obj.requestId, status: obj.status }
      if (payload.headers) frame.headers = payload.headers
      if (payload.body !== undefined) frame.body = payload.body
      if (payload.__partial !== undefined) frame.__partial = payload.__partial
      if (payload.__html !== undefined) frame.__html = payload.__html
      if (payload.__swap !== undefined) frame.__swap = payload.__swap
      if (payload.__full !== undefined) frame.__full = payload.__full
      return frame
    }
    const frame: WsHttpResponseFrame = { type: 'response', requestId: obj.requestId, status: obj.status }
    if (obj.headers) frame.headers = obj.headers
    if (obj.body !== undefined) frame.body = obj.body
    if (obj.__partial !== undefined) frame.__partial = obj.__partial
    if (obj.__html !== undefined) frame.__html = obj.__html
    if (obj.__swap !== undefined) frame.__swap = obj.__swap
    if (obj.__full !== undefined) frame.__full = obj.__full
    return frame
  } catch { return null }
}

// ── Bridge ───────────────────────────────────────────────────────────

/**
 * WS HTTP emulation bridge — 4 transport modes.
 *
 * Frame mode: binary (0x52/0x53 header) | json ('{' envelope)
 * Payload mode: msgpack (compact binary) | json (UTF-8 string)
 *
 * The response mirrors the request's frame+payload mode.
 * Binary frames detected by byte[0] !== 0x7B ('{').
 */
export interface WsHttpBridge {
  /** Handle an incoming WS message. Returns true if it was a request frame. */
  handleMessage(data: string | Buffer): Promise<boolean>
  /** Close the bridge */
  close(): void
}

export interface WsHttpBridgeOptions {
  /**
   * Mount dynamically registered endpoints on the WS request channel.
   *
   * When enabled, request frames whose path is `/__rc/:id` or
   * `/__island/:id` are handled by the SidecarRegistry directly, mirroring
   * the built-in HTTP adapter. Disable this only when those paths should be
   * dispatched as ordinary `request:ws` routes.
   *
   * Default: true.
   */
  dynamicEndpoints?: boolean
}

export function createWsHttpBridge(
  center: ReturnType<typeof createReactorCenter>,
  socket: WsSocket,
  opts: WsHttpBridgeOptions = {},
): WsHttpBridge {
  let closed = false
  const mountDynamicEndpoints = opts.dynamicEndpoints !== false

  async function handleMessage(data: string | Buffer): Promise<boolean> {
    if (closed) return false

    const buf = typeof data === 'string' ? Buffer.from(data, 'utf-8') : Buffer.isBuffer(data) ? data : Buffer.from(data as unknown as ArrayBuffer)

    // Detect frame mode: binary vs json
    const isBinary = buf.length > 0 && buf[0] !== JSON_MARKER

    let frame: WsHttpRequestFrame | null = null
    let responseMode: WsTransportMode = 'json+json'

    if (isBinary) {
      const payloadCode = buf.length > 2 ? buf[2] : PAYLOAD_MSGPACK
      if (payloadCode === PAYLOAD_REACTOR_BIN) {
        // ReactorBin frame: [0x52][method][0x03][varint pathLen][path][varint reqIdLen][reqId]
        //   [varint queryN][varint kLen][k][varint vLen][v]* [varint bodyLen][body]
        responseMode = 'reactor-bin'
        frame = decodeRequestFrameReactorBin(buf)
      } else {
        responseMode = payloadCode === PAYLOAD_MSGPACK ? 'bin+msgpack' : 'bin+json'
        frame = decodeRequestFrame(buf)
      }
      if (!frame) return false
    } else {
      // JSON frame — single parse, extract mode + frame in one pass
      const str = buf.toString('utf-8')
      let obj: any
      try {
        obj = JSON.parse(str)
      } catch {
        return false
      }
      if (obj.type !== 'request') return false
      responseMode = obj.payloadEncoding === 'msgpack' ? 'json+msgpack' : 'json+json'

      // Build frame directly from parsed obj — avoid decodeRequestFrameJson's second parse
      if (obj.payloadEncoding === 'msgpack' && obj.p) {
        try {
          const payloadBuf = Buffer.from(obj.p, 'base64')
          const payload = decodePayload(payloadBuf, 'msgpack')
          frame = {
            type: 'request',
            requestId: obj.requestId,
            method: obj.method ?? (payload.methodStr as string) ?? 'GET',
            path: obj.path,
            query: payload.query ?? {},
            headers: payload.headers ?? {},
            params: payload.params ?? {},
            body: payload.body,
          }
        } catch {
          return false
        }
      } else {
        frame = {
          type: 'request',
          requestId: obj.requestId,
          method: obj.method ?? 'GET',
          path: obj.path,
          query: obj.query ?? {},
          headers: obj.headers ?? {},
          params: obj.params ?? {},
          body: obj.body,
        }
      }
    }

    if (!frame) return false

    // Build request data — avoid URLSearchParams for empty queries
    const query = frame.query || {}
    const hasQuery = frame.query && Object.keys(query).length > 0
    let url: string
    if (hasQuery) {
      const parts: string[] = []
      for (const k in query) {
        if (Object.prototype.hasOwnProperty.call(query, k)) {
          parts.push(encodeURIComponent(k) + '=' + encodeURIComponent(query[k]))
        }
      }
      url = frame.path + '?' + parts.join('&')
    } else {
      url = frame.path
    }

    const requestData: RequestUnpack = {
      method: frame.method || 'GET',
      url,
      path: frame.path,
      query,
      headers: frame.headers || {},
      params: frame.params || {},
      body: frame.body,
    }

    const sendResponse = (response: WsHttpResponseFrame) => {
      if (responseMode === 'reactor-bin') {
        socket.send(encodeResponseFrameReactorBin(response))
      } else if (responseMode === 'bin+msgpack' || responseMode === 'bin+json') {
        socket.send(encodeResponseFrame(response, responseMode))
      } else {
        socket.send(encodeResponseFrameJson(response, responseMode))
      }
    }

    const mergeHeaderQuery = () => {
      const headerQuery = requestData.headers?.['x-reactor-query'] || requestData.headers?.['X-Reactor-Query']
      if (typeof headerQuery !== 'string' || !headerQuery) return
      const search = headerQuery.startsWith('?') ? headerQuery.slice(1) : headerQuery
      requestData.query = { ...(requestData.query || {}) }
      for (const [key, value] of new URLSearchParams(search)) requestData.query[key] = value
    }

    const applyQueryPatch = (queryPatch: Record<string, string | null> | undefined) => {
      if (!queryPatch) return
      requestData.query = { ...(requestData.query || {}) }
      for (const [key, value] of Object.entries(queryPatch)) {
        if (value === null) delete requestData.query[key]
        else requestData.query[key] = value
      }
    }

    const applyCookiePatch = (cookiePatch: string[] | undefined) => {
      if (!cookiePatch || cookiePatch.length === 0) return
      requestData.headers = { ...(requestData.headers || {}) }
      const existingKey = Object.keys(requestData.headers).find(key => key.toLowerCase() === 'cookie')
      const jar: Record<string, string> = {}
      const existing = existingKey ? String(requestData.headers[existingKey] || '') : ''
      for (const part of existing.split(';')) {
        const index = part.indexOf('=')
        if (index <= 0) continue
        const key = part.slice(0, index).trim()
        if (key) jar[key] = part.slice(index + 1).trim()
      }
      for (const cookie of cookiePatch) {
        const first = cookie.split(';', 1)[0] || ''
        const index = first.indexOf('=')
        if (index <= 0) continue
        const key = decodeURIComponent(first.slice(0, index).trim())
        const value = first.slice(index + 1).trim()
        if (cookie.toLowerCase().includes('max-age=0')) delete jar[key]
        else jar[key] = value
      }
      const next = Object.entries(jar).map(([key, value]) => `${key}=${value}`).join('; ')
      if (next) requestData.headers[existingKey ?? 'cookie'] = next
      else if (existingKey) delete requestData.headers[existingKey]
    }

    const applyClientPatch = (clientPatch: Record<string, Record<string, string | null>> | undefined) => {
      if (!clientPatch) return
      requestData.headers = { ...(requestData.headers || {}) }
      const existingKey = Object.keys(requestData.headers).find(key => key.toLowerCase() === 'x-reactor-client-values')
      let pushed: Record<string, Record<string, string>> = {}
      const raw = existingKey ? requestData.headers[existingKey] : undefined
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
        if (existingKey) delete requestData.headers[existingKey]
      } else {
        requestData.headers[existingKey ?? 'x-reactor-client-values'] = JSON.stringify(pushed)
      }
    }

    const renderDynamicPartial = async (
      registry: ReturnType<typeof getSidecarRegistry>,
      partialPath: string | undefined,
      queryPatch?: Record<string, string | null>,
      clientPatch?: Record<string, Record<string, string | null>>,
      cookiePatch?: string[],
    ): Promise<Record<string, any> | null> => {
      if (!partialPath) return null
      const responderId = partialPath.startsWith('/__island/') ? partialPath.slice('/__island/'.length) : null
      const entry = responderId ? registry.getResponder(responderId) : registry.getResponderByPath(partialPath)
      if (!entry) return null
      const writerNode = registry.renderResponder(entry.id)
      const qs = new URLSearchParams(requestData.query || {}).toString()
      const result = await executeWriterAsync(writerNode, {
        request: {
          ...requestData,
          method: 'GET',
          path: partialPath,
          url: qs ? `${partialPath}?${qs}` : partialPath,
        },
        sidecar: registry,
        partialUrl: partialPath,
      })
      const renderCookiePatch = registry.consumeCookiePatch?.()
      return {
        __partial: partialPath,
        __html: result.html,
        __query: queryPatch,
        __client: clientPatch,
        __cookies: [...(cookiePatch || []), ...(renderCookiePatch || [])],
        __mode: entry.mode ?? 'replace',
        __merge: entry.mergeId,
        __replace: entry.replaceId,
        __script: registry.getRefreshScript?.() || undefined,
      }
    }

    if (mountDynamicEndpoints && requestData.path.startsWith('/__rc/')) {
      const registry = getSidecarRegistry(center.id)
      const handlerId = requestData.path.slice('/__rc/'.length)
      mergeHeaderQuery()
      if (handlerId.startsWith('sfn_')) {
        const serverFns = registry as typeof registry & {
          getServerFn?: (id: string) => unknown
          executeServerFn?: (id: string, args?: any) => Promise<any>
        }
        const entry = serverFns.getServerFn?.(handlerId)
        if (!entry) {
          sendResponse({ type: 'response', requestId: frame.requestId, status: 404, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ __error: 'Unknown server function' }) })
          return true
        }
        try {
          const result = await serverFns.executeServerFn!(handlerId, requestData.body)
          const queryPatch = registry.consumeQueryPatch?.()
          const cookiePatch = registry.consumeCookiePatch?.()
          const clientPatch = registry.consumeClientValuePatch?.()
          applyQueryPatch(queryPatch)
          applyCookiePatch(cookiePatch)
          applyClientPatch(clientPatch)
          const partialPath = requestData.headers?.['x-reactor-partial'] || requestData.headers?.['X-Reactor-Partial']
          const partialPayload = await renderDynamicPartial(registry, partialPath, queryPatch, clientPatch, cookiePatch)
          sendResponse({
            type: 'response',
            requestId: frame.requestId,
            status: 200,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ __result: result ?? null, __query: queryPatch, __client: clientPatch, __cookies: cookiePatch, ...(partialPayload || {}) }),
          })
        } catch (err) {
          sendResponse({ type: 'response', requestId: frame.requestId, status: 500, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ __error: err instanceof Error ? err.message : 'Internal error' }) })
        }
        return true
      }

      if (!registry.has(handlerId)) {
        sendResponse({ type: 'response', requestId: frame.requestId, status: 404, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ error: 'Unknown handler' }) })
        return true
      }
      try {
        await registry.execute(handlerId, requestData.body)
        const queryPatch = registry.consumeQueryPatch?.()
        const cookiePatch = registry.consumeCookiePatch?.()
        const clientPatch = registry.consumeClientValuePatch?.()
        applyQueryPatch(queryPatch)
        applyCookiePatch(cookiePatch)
        applyClientPatch(clientPatch)
        const handler = registry.get(handlerId)
        const requestPartialPath = requestData.headers?.['x-reactor-partial'] || requestData.headers?.['X-Reactor-Partial']
        const partialPath = handler?.partialUrl || requestPartialPath
        const partialPayload = await renderDynamicPartial(registry, partialPath, queryPatch, clientPatch, cookiePatch)
        if (partialPayload) {
            sendResponse({
              type: 'response',
              requestId: frame.requestId,
              status: 200,
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(partialPayload),
              __partial: partialPayload.__partial,
              __html: partialPayload.__html,
            })
            return true
        }
        sendResponse({
          type: 'response',
          requestId: frame.requestId,
          status: 200,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ok: true, __query: queryPatch, __client: clientPatch, __cookies: cookiePatch }),
        })
      } catch (err) {
        sendResponse({ type: 'response', requestId: frame.requestId, status: 500, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ error: err instanceof Error ? err.message : 'Internal error' }) })
      }
      return true
    }

    if (mountDynamicEndpoints && requestData.path.startsWith('/__island/')) {
      const registry = getSidecarRegistry(center.id)
      const responderId = requestData.path.slice('/__island/'.length)
      const entry = registry.getResponder(responderId)
      if (!entry) {
        sendResponse({ type: 'response', requestId: frame.requestId, status: 404, headers: { 'Content-Type': 'text/html' }, body: 'Not found' })
        return true
      }
      try {
        const writerNode = registry.renderResponder(responderId)
        const execResult = executeWriterAsync(writerNode, requestData)
        const result = execResult instanceof Promise ? await execResult : execResult
        sendResponse({ type: 'response', requestId: frame.requestId, status: 200, headers: { 'Content-Type': 'text/html' }, body: result.html })
      } catch (err) {
        sendResponse({ type: 'response', requestId: frame.requestId, status: 500, headers: { 'Content-Type': 'text/html' }, body: err instanceof Error ? err.message : 'Internal error' })
      }
      return true
    }

    const event: WsRequestEvent = {
      type: 'request:ws',
      timestamp: Date.now(),
      source: 'ws-bridge',
      data: requestData,
    }

    try {
      // Try sync dispatch first — avoids Promise overhead for sync handlers
      let writers: any[]
      try {
        writers = center.dispatchSync(event)
      } catch {
        // dispatchSync throws if any handler is async — fall back to async dispatch
        writers = await center.dispatch(event)
      }

      const writer = writers[0]
      if (!writer) {
        sendResponse({ type: 'response', requestId: frame.requestId, status: 404, body: 'Not found' })
        return true
      }

      // Execute writer tree — try sync path first
      const isJson = frame.path.startsWith('/api/')
      let html: string
      let json: any

      const result = executeWriterAsync(writer, requestData)
      if (result instanceof Promise) {
        const r = await result
        html = r.html
        json = r.json
      } else {
        html = result.html
        json = result.json
      }

      const response: WsHttpResponseFrame = {
        type: 'response',
        requestId: frame.requestId,
        status: 200,
        headers: { 'Content-Type': isJson ? 'application/json' : 'text/html' },
      }

      if (json !== undefined) {
        response.body = JSON.stringify(json)
      } else {
        response.body = html
      }

      // Check for partial/swap/full markers in the HTML output
      if (html && html.includes('data-partial="')) {
        const match = html.match(/data-partial="([^"]+)"/)
        if (match) {
          response.__partial = match[1]
          response.__html = html
        }
      } else if (html && html.includes('data-island="')) {
        const match = html.match(/data-island="([^"]+)"/)
        if (match) {
          response.__swap = { sel: `[data-island="${match[1]}"]`, html }
        }
      }

      sendResponse(response)
    } catch (err) {
      sendResponse({
        type: 'response',
        requestId: frame.requestId,
        status: 500,
        body: `Internal Server Error: ${err instanceof Error ? err.message : String(err)}`,
      })
    }

    return true
  }

  return {
    handleMessage,
    close() { closed = true },
  }
}

/**
 * Attach a WS HTTP bridge to a WsSocket — auto-wires message handling.
 *
 * Incoming WS messages that are request frames get dispatched as `request:ws`.
 * Other messages are ignored (available for session/realtime handlers).
 *
 * Returns the bridge for manual control.
 */
export function attachWsHttpBridge(
  center: ReturnType<typeof createReactorCenter>,
  socket: WsSocket,
  opts?: WsHttpBridgeOptions,
): WsHttpBridge {
  const bridge = createWsHttpBridge(center, socket, opts)
  socket.on('message', (data) => {
    bridge.handleMessage(data).catch((err) => {
      console.error('[ws-http-bridge] Error handling message:', err)
    })
  })
  return bridge
}
