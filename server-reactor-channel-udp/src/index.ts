/**
 * UDP channel adapter for server-reactor.
 *
 * UDP provides datagrams (message-based) but with MTU limits (~1400 bytes).
 * This module provides:
 *
 * 1. Simple mode: each datagram = one message (for small messages)
 * 2. Sequenced mode: split large messages across datagrams with
 *    sequence headers, reassemble on the other side
 *
 * Sequenced datagram wire format:
 *   [1 byte: flags][2 bytes: uint16 BE sequenceId][2 bytes: uint16 BE partIndex][2 bytes: uint16 BE totalParts][N bytes: payload]
 *
 * Flags:
 *   0x01 = single datagram (no split)
 *   0x02 = first part of split
 *   0x03 = continuation part
 *
 * Usage:
 *   import { createUdpChannelPort, UdpDatagramFramer } from 'server-reactor-channel-udp'
 *   const port = createUdpChannelPort(socket, remotePort, remoteAddress)
 *   const session = createChannelSession(component, port, { channelType: 'udp', ... })
 */

import { type Socket as UdpSocket } from 'node:dgram'
import {
  createChannelSession,
  useChannel,
  useChannelMessage,
  useEvent,
  type ChannelPort,
  type ChannelInfo,
  type ChannelSession,
} from 'server-reactor'

// ── Datagram Framer (split/merge) ──────────────────────────────────────

const FLAG_SINGLE = 0x01
const FLAG_FIRST = 0x02
const FLAG_CONT = 0x03
const HEADER_SIZE = 9 // 1 flag + 2 seqId + 2 partIndex + 2 totalParts + 2 payloadLen

/** Default max payload per datagram (safe for internet MTU) */
const DEFAULT_MTU = 1400

export interface DatagramFramerOptions {
  /** Max payload bytes per datagram (default 1400) */
  mtu?: number
  /** Max pending sequence age in ms before discard (default 5000) */
  sequenceTimeout?: number
}

interface PendingSequence {
  totalParts: number
  received: Map<number, Buffer>
  createdAt: number
}

/**
 * Splits large messages into sequenced datagrams and reassembles them.
 *
 * Send: if message fits in one datagram → FLAG_SINGLE, otherwise split → FLAG_FIRST + FLAG_CONT
 * Receive: accumulate parts by sequenceId, emit complete message when all parts received
 */
export class UdpDatagramFramer {
  private nextSeqId = 0
  private pending = new Map<number, PendingSequence>()
  private mtu: number
  private sequenceTimeout: number

  constructor(opts?: DatagramFramerOptions) {
    this.mtu = opts?.mtu ?? DEFAULT_MTU
    this.sequenceTimeout = opts?.sequenceTimeout ?? 5000
  }

  /** Split a message into one or more framed datagrams */
  split(message: string | Buffer): Buffer[] {
    const payload = typeof message === 'string' ? Buffer.from(message) : message
    const maxPayload = this.mtu - HEADER_SIZE

    if (payload.length <= maxPayload) {
      // Single datagram
      const header = Buffer.allocUnsafe(HEADER_SIZE)
      header[0] = FLAG_SINGLE
      header.writeUInt16BE(0, 1) // seqId (unused for single)
      header.writeUInt16BE(0, 3) // partIndex
      header.writeUInt16BE(1, 5) // totalParts
      header.writeUInt16BE(payload.length, 7)
      return [Buffer.concat([header, payload])]
    }

    // Split into multiple datagrams
    const seqId = this.nextSeqId++
    const totalParts = Math.ceil(payload.length / maxPayload)
    const datagrams: Buffer[] = []

    for (let i = 0; i < totalParts; i++) {
      const start = i * maxPayload
      const end = Math.min(start + maxPayload, payload.length)
      const part = payload.subarray(start, end)

      const header = Buffer.allocUnsafe(HEADER_SIZE)
      header[0] = i === 0 ? FLAG_FIRST : FLAG_CONT
      header.writeUInt16BE(seqId, 1)
      header.writeUInt16BE(i, 3)
      header.writeUInt16BE(totalParts, 5)
      header.writeUInt16BE(part.length, 7)

      datagrams.push(Buffer.concat([header, part]))
    }

    return datagrams
  }

  /** Feed a received datagram; returns complete messages (if any) */
  merge(datagram: Buffer): Buffer[] {
    if (datagram.length < HEADER_SIZE) return []

    const flag = datagram[0]
    const seqId = datagram.readUInt16BE(1)
    const partIndex = datagram.readUInt16BE(3)
    const totalParts = datagram.readUInt16BE(5)
    const payloadLen = datagram.readUInt16BE(7)
    const payload = datagram.subarray(HEADER_SIZE, HEADER_SIZE + payloadLen)

    // Single datagram — immediate message
    if (flag === FLAG_SINGLE) {
      return [Buffer.from(payload)]
    }

    // Multi-part: accumulate
    if (!this.pending.has(seqId)) {
      this.pending.set(seqId, {
        totalParts,
        received: new Map(),
        createdAt: Date.now(),
      })
    }

    const seq = this.pending.get(seqId)!
    seq.received.set(partIndex, Buffer.from(payload))

    // Check if complete
    if (seq.received.size === seq.totalParts) {
      this.pending.delete(seqId)
      const parts: Buffer[] = []
      for (let i = 0; i < seq.totalParts; i++) {
        const part = seq.received.get(i)
        if (!part) return [] // shouldn't happen
        parts.push(part)
      }
      return [Buffer.concat(parts)]
    }

    return []
  }

  /** Discard stale pending sequences */
  gc(): void {
    const now = Date.now()
    for (const [seqId, seq] of this.pending) {
      if (now - seq.createdAt > this.sequenceTimeout) {
        this.pending.delete(seqId)
      }
    }
  }

  /** Reset all state */
  reset(): void {
    this.pending.clear()
    this.nextSeqId = 0
  }
}

// ── UDP ChannelPort Adapter ────────────────────────────────────────────

export interface UdpChannelPortOptions {
  /** Max payload per datagram (default 1400) */
  mtu?: number
  /** Sequence timeout in ms (default 5000) */
  sequenceTimeout?: number
}

/**
 * Adapt a Node.js dgram.Socket into a ChannelPort with datagram framing.
 *
 * For sending: splits large messages into sequenced datagrams
 * For receiving: reassembles split datagrams back into complete messages
 */
export function createUdpChannelPort(
  socket: UdpSocket,
  remotePort: number,
  remoteAddress: string,
  opts?: UdpChannelPortOptions,
): ChannelPort {
  const framer = new UdpDatagramFramer(opts)
  const messageHandlers: ((message: string | Buffer) => void)[] = []
  const closeHandlers: (() => void)[] = []
  const errorHandlers: ((error: Error) => void)[] = []

  // Periodic GC for stale sequences
  const gcInterval = setInterval(() => framer.gc(), 1000)

  socket.on('message', (raw: Buffer) => {
    try {
      const messages = framer.merge(raw)
      for (const msg of messages) {
        for (const h of messageHandlers) h(msg)
      }
    } catch (err) {
      for (const h of errorHandlers) h(err as Error)
    }
  })

  socket.on('close', () => {
    clearInterval(gcInterval)
    for (const h of closeHandlers) h()
  })

  socket.on('error', (err) => {
    for (const h of errorHandlers) h(err)
  })

  return {
    send(message) {
      const datagrams = framer.split(message)
      for (const dg of datagrams) {
        socket.send(dg, remotePort, remoteAddress)
      }
    },
    close() {
      clearInterval(gcInterval)
      socket.close()
    },
    onMessage(handler) { messageHandlers.push(handler) },
    onClose(handler) { closeHandlers.push(handler) },
    onError(handler) { errorHandlers.push(handler) },
  }
}

// ── UDP-specific Info & Hooks ──────────────────────────────────────────

/** Extended ChannelInfo for UDP connections */
export interface UdpChannelInfo extends ChannelInfo {
  channelType: 'udp'
  meta: {
    remoteAddress: string
    remotePort: number
  }
}

/**
 * Access UDP-specific connection info.
 * Works in udp:open, udp:message, udp:close events.
 */
export function useUdpSocket(): UdpChannelInfo {
  return useChannel() as UdpChannelInfo
}

/**
 * Access the current UDP message data.
 * Returns null for non-message events.
 */
export function useUdpData(): { data: string | Buffer; channelType: 'udp'; connectionId: string } | null {
  const event = useEvent()
  if (!event || event.type !== 'udp:message') return null
  const data = event.data as { message: string | Buffer; channelType: string; connectionId: string }
  return { data: data.message, channelType: 'udp', connectionId: data.connectionId }
}

// ── UDP Channel Session Factory ────────────────────────────────────────

export interface UdpSessionOptions {
  connectionId: string
  remoteAddress: string
  remotePort: number
  mtu?: number
}

/**
 * Create a channel session over a UDP socket with datagram framing.
 */
export function createUdpSession(
  component: (props: any) => any,
  socket: UdpSocket,
  opts: UdpSessionOptions,
): ChannelSession {
  const port = createUdpChannelPort(socket, opts.remotePort, opts.remoteAddress, {
    mtu: opts.mtu,
  })

  const session = createChannelSession(component, port, {
    channelType: 'udp',
    connectionId: opts.connectionId,
    meta: {
      remoteAddress: opts.remoteAddress,
      remotePort: opts.remotePort,
    },
    eventTypes: {
      open: 'udp:open',
      message: 'udp:message',
      close: 'udp:close',
    },
  })

  // Auto-wire port events
  port.onMessage((msg) => session.message(msg))
  port.onClose(() => session.close('udp socket closed'))

  return session
}
