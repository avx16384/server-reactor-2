import { FrameType, type Frame, type FrameTypeValue, type SepmModeValue } from './types.js'

// ── Frame Protocol — Binary Encode/Decode ────────────────────────────────
//
// Wire format:
//   [Version:1B][FrameType:1B][Flags:1B][EndpointLen:2B][BodyLen:4B][Endpoint][Body]
//
// Flags bit layout:
//   bit 0: has SEPM mode (DISPATCH frames)
//   bit 1: has EQL string (QUERY/SUBSCRIBE/REPLAY frames)
//   bit 2: handoff flag (STATE_SYNC frames)

const PROTOCOL_VERSION = 0x01
const HEADER_SIZE = 1 + 1 + 1 + 2 + 4 // 9 bytes

const FLAG_HAS_SEPM = 0x01
const FLAG_HAS_EQL = 0x02
const FLAG_HANDOFF = 0x04

// ── Encode ────────────────────────────────────────────────────────────────

export function encodeFrame(frame: Frame): Buffer {
  const endpointBuf = Buffer.from(frame.endpoint, 'utf8')
  const bodyParts: Buffer[] = []

  let flags = 0

  // SEPM mode for DISPATCH
  if (frame.sepmMode != null && frame.sepmMode !== 0) {
    flags |= FLAG_HAS_SEPM
    bodyParts.push(Buffer.from([frame.sepmMode]))
  }

  // EQL string for QUERY/SUBSCRIBE/REPLAY
  if (frame.eql) {
    flags |= FLAG_HAS_EQL
    const eqlBuf = Buffer.from(frame.eql, 'utf8')
    const eqlLenBuf = Buffer.allocUnsafe(2)
    eqlLenBuf.writeUInt16BE(eqlBuf.length, 0)
    bodyParts.push(eqlLenBuf, eqlBuf)
  }

  // Handoff flag for STATE_SYNC
  if (frame.meta?.handoff === true) {
    flags |= FLAG_HANDOFF
  }

  // Payload
  if (frame.payload.length > 0) {
    bodyParts.push(Buffer.from(frame.payload))
  }

  const body = bodyParts.length > 0 ? Buffer.concat(bodyParts) : Buffer.alloc(0)

  const header = Buffer.allocUnsafe(HEADER_SIZE)
  let offset = 0
  header[offset++] = PROTOCOL_VERSION
  header[offset++] = frame.type
  header[offset++] = flags
  header.writeUInt16BE(endpointBuf.length, offset)
  offset += 2
  header.writeUInt32BE(body.length, offset)

  return Buffer.concat([header, endpointBuf, body])
}

// ── Decode ────────────────────────────────────────────────────────────────

export interface DecodedFrame {
  type: FrameTypeValue
  endpoint: string
  payload: Uint8Array
  sepmMode?: SepmModeValue
  eql?: string
  handoff?: boolean
}

export function decodeFrame(buf: Buffer): DecodedFrame {
  if (buf.length < HEADER_SIZE) {
    throw new Error(`Frame too short: ${buf.length} bytes (min ${HEADER_SIZE})`)
  }

  let offset = 0
  const version = buf[offset++]
  if (version !== PROTOCOL_VERSION) {
    throw new Error(`Unsupported protocol version: ${version}`)
  }

  const type = buf[offset++] as FrameTypeValue
  const flags = buf[offset++]
  const endpointLen = buf.readUInt16BE(offset)
  offset += 2
  const bodyLen = buf.readUInt32BE(offset)
  offset += HEADER_SIZE - 0 // offset is now at start of endpoint

  if (buf.length < HEADER_SIZE + endpointLen + bodyLen) {
    throw new Error(`Frame truncated: expected ${HEADER_SIZE + endpointLen + bodyLen}, got ${buf.length}`)
  }

  const endpoint = buf.subarray(HEADER_SIZE, HEADER_SIZE + endpointLen).toString('utf8')
  const bodyStart = HEADER_SIZE + endpointLen
  const body = buf.subarray(bodyStart, bodyStart + bodyLen)

  let bodyOffset = 0
  let sepmMode: SepmModeValue | undefined
  let eql: string | undefined
  let handoff = false

  // Decode flags
  if (flags & FLAG_HAS_SEPM) {
    sepmMode = body[bodyOffset++] as SepmModeValue
  }

  if (flags & FLAG_HAS_EQL) {
    const eqlLen = body.readUInt16BE(bodyOffset)
    bodyOffset += 2
    eql = body.subarray(bodyOffset, bodyOffset + eqlLen).toString('utf8')
    bodyOffset += eqlLen
  }

  if (flags & FLAG_HANDOFF) {
    handoff = true
  }

  const payload = body.subarray(bodyOffset)

  return { type, endpoint, payload: new Uint8Array(payload), sepmMode, eql, handoff }
}

// ── Frame Builder Helpers ─────────────────────────────────────────────────

export function makePingFrame(endpoint: string): Frame {
  return { type: FrameType.PING, endpoint, payload: new Uint8Array(0) }
}

export function makePongFrame(endpoint: string): Frame {
  return { type: FrameType.PONG, endpoint, payload: new Uint8Array(0) }
}

export function makeJoinFrame(payload: { peerId: string; address: string; ownedEndpoints: string[]; virtualNodePositions: number[] }): Frame {
  const json = JSON.stringify(payload)
  return { type: FrameType.JOIN, endpoint: payload.peerId, payload: new TextEncoder().encode(json) }
}

export function makeWelcomeFrame(payload: { peerId: string; address: string; routingTable: { prefix: string; peerId: string }[]; peers: { peerId: string; address: string; alive: boolean; lastSeen: number; ownedEndpoints: string[] }[] }): Frame {
  const json = JSON.stringify(payload)
  return { type: FrameType.WELCOME, endpoint: payload.peerId, payload: new TextEncoder().encode(json) }
}

export function makeLeaveFrame(peerId: string): Frame {
  return { type: FrameType.LEAVE, endpoint: peerId, payload: new Uint8Array(0) }
}

export function makeDispatchFrame(endpoint: string, data: unknown, sepmMode?: SepmModeValue): Frame {
  const json = JSON.stringify(data)
  return { type: FrameType.DISPATCH, endpoint, payload: new TextEncoder().encode(json), sepmMode }
}

export function makeStateSyncFrame(key: string, entry: { value: unknown; version: number; origin: string; timestamp: number; ttlMs?: number }, handoff = false): Frame {
  const json = JSON.stringify(entry)
  return { type: FrameType.STATE_SYNC, endpoint: key, payload: new TextEncoder().encode(json), meta: handoff ? { handoff: true } : undefined }
}

export function makeStateGetFrame(key: string): Frame {
  return { type: FrameType.STATE_GET, endpoint: key, payload: new Uint8Array(0) }
}

export function makeStateRespFrame(key: string, entry: { value: unknown; version: number; origin: string; timestamp: number; ttlMs?: number } | null): Frame {
  const json = JSON.stringify(entry)
  return { type: FrameType.STATE_RESP, endpoint: key, payload: new TextEncoder().encode(json) }
}

export function makeQueryFrame(eql: string, limit = 100, offset = 0): Frame {
  const payload = JSON.stringify({ limit, offset })
  return { type: FrameType.QUERY, endpoint: '*', eql, payload: new TextEncoder().encode(payload) }
}

export function makeQueryRespFrame(eql: string, events: unknown[]): Frame {
  const json = JSON.stringify(events)
  return { type: FrameType.QUERY_RESP, endpoint: '*', eql, payload: new TextEncoder().encode(json) }
}

export function makeSubscribeFrame(subId: string, eql: string): Frame {
  return { type: FrameType.SUBSCRIBE, endpoint: subId, eql, payload: new Uint8Array(0) }
}

export function makeUnsubscribeFrame(subId: string): Frame {
  return { type: FrameType.UNSUBSCRIBE, endpoint: subId, payload: new Uint8Array(0) }
}

export function makeLockReqFrame(endpoint: string, peerId: string, ttlMs: number, steal = false): Frame {
  const json = JSON.stringify({ peerId, ttlMs, steal })
  return { type: FrameType.LOCK_REQ, endpoint, payload: new TextEncoder().encode(json) }
}

export function makeLockAckFrame(endpoint: string, holder: string): Frame {
  const json = JSON.stringify({ holder })
  return { type: FrameType.LOCK_ACK, endpoint, payload: new TextEncoder().encode(json) }
}

export function makeLockNackFrame(endpoint: string, holder: string, expiresAt: number): Frame {
  const json = JSON.stringify({ holder, expiresAt })
  return { type: FrameType.LOCK_NACK, endpoint, payload: new TextEncoder().encode(json) }
}

export function makeLockReleaseFrame(endpoint: string, peerId: string): Frame {
  const json = JSON.stringify({ peerId })
  return { type: FrameType.LOCK_RELEASE, endpoint, payload: new TextEncoder().encode(json) }
}

// ── Frame Stream Reader ───────────────────────────────────────────────────
//
// Reads length-prefixed frames from a stream.
// Frame on wire: [TotalLen:4B][Frame bytes]
// TotalLen = HEADER_SIZE + endpointLen + bodyLen

export class FrameReader {
  private buffer = Buffer.alloc(0)

  /** Feed raw bytes into the reader */
  feed(data: Buffer): void {
    this.buffer = Buffer.concat([this.buffer, data])
  }

  /** Try to read one complete frame. Returns null if incomplete. */
  read(): DecodedFrame | null {
    if (this.buffer.length < 4) return null

    const totalLen = this.buffer.readUInt32BE(0)
    if (this.buffer.length < 4 + totalLen) return null

    const frameBuf = this.buffer.subarray(4, 4 + totalLen)
    this.buffer = this.buffer.subarray(4 + totalLen)

    return decodeFrame(Buffer.from(frameBuf))
  }
}

/** Wrap a frame for wire transmission: [TotalLen:4B][frame bytes] */
export function wrapFrameForWire(frame: Frame): Buffer {
  const encoded = encodeFrame(frame)
  const lenBuf = Buffer.allocUnsafe(4)
  lenBuf.writeUInt32BE(encoded.length, 0)
  return Buffer.concat([lenBuf, encoded])
}
