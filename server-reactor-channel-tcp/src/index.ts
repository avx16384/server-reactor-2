/**
 * TCP channel adapter for server-reactor.
 *
 * TCP is a raw byte stream with no message boundaries.
 * This module packs it into a message-based ChannelPort using
 * a length-prefix framing protocol:
 *
 *   [4 bytes: uint32 BE length][N bytes: payload]
 *
 * Usage:
 *   import { createTcpChannelPort, createTcpServer } from 'server-reactor-channel-tcp'
 *   const port = createTcpChannelPort(socket)
 *   const session = createChannelSession(component, port, { channelType: 'tcp', connectionId, ... })
 */

import { createServer as netCreateServer, type Socket } from 'node:net'
import {
  createChannelSession,
  useChannel,
  useChannelMessage,
  useEvent,
  useState,
  type ChannelPort,
  type ChannelInfo,
  type ChannelSession,
  type ChannelSessionOptions,
} from 'server-reactor'

// ── Length-Prefix Framer ──────────────────────────────────────────────

/**
 * Packs a raw duplex stream (TCP) into message-based send/receive.
 *
 * Wire format: [4 bytes uint32 BE length][N bytes payload]
 *
 * The framer handles:
 * - Outbound: wraps each message with length prefix before writing
 * - Inbound: buffers raw bytes, extracts complete frames, emits messages
 * - Fragmented reads: accumulates partial frames until complete
 * - Multiple frames in one read: extracts all complete frames
 */
export class LengthPrefixFramer {
  private buffer = Buffer.alloc(0)

  constructor(
    private writeRaw: (data: Buffer) => void,
  ) {}

  /** Frame and send a message */
  send(message: string | Buffer): void {
    const payload = typeof message === 'string' ? Buffer.from(message) : message
    const header = Buffer.allocUnsafe(4)
    header.writeUInt32BE(payload.length, 0)
    this.writeRaw(Buffer.concat([header, payload]))
  }

  /** Feed raw bytes from the stream; returns complete messages extracted */
  feed(raw: Buffer): Buffer[] {
    this.buffer = Buffer.concat([this.buffer, raw])
    const messages: Buffer[] = []

    while (this.buffer.length >= 4) {
      const frameLen = this.buffer.readUInt32BE(0)
      if (frameLen > 16 * 1024 * 1024) {
        // Sanity: reject frames > 16MB
        this.buffer = Buffer.alloc(0)
        throw new Error(`Frame too large: ${frameLen} bytes`)
      }
      if (this.buffer.length < 4 + frameLen) break // incomplete frame

      const payload = this.buffer.subarray(4, 4 + frameLen)
      messages.push(Buffer.from(payload)) // copy out
      this.buffer = this.buffer.subarray(4 + frameLen)
    }

    return messages
  }

  /** Reset internal buffer */
  reset(): void {
    this.buffer = Buffer.alloc(0)
  }
}

// ── TCP ChannelPort Adapter ────────────────────────────────────────────

export interface TcpChannelPortOptions {
  /** Max frame size in bytes (default 16MB) */
  maxFrameSize?: number
}

/**
 * Adapt a Node.js net.Socket into a ChannelPort with length-prefix framing.
 *
 * The raw TCP stream is transparently packed/unpacked into discrete messages.
 */
export function createTcpChannelPort(
  socket: Socket,
  opts?: TcpChannelPortOptions,
): ChannelPort {
  const framer = new LengthPrefixFramer((data) => socket.write(data))
  const messageHandlers: ((message: string | Buffer) => void)[] = []
  const closeHandlers: (() => void)[] = []
  const errorHandlers: ((error: Error) => void)[] = []

  socket.on('data', (raw: Buffer) => {
    try {
      const messages = framer.feed(raw)
      for (const msg of messages) {
        for (const h of messageHandlers) h(msg)
      }
    } catch (err) {
      for (const h of errorHandlers) h(err as Error)
    }
  })

  socket.on('close', () => {
    for (const h of closeHandlers) h()
  })

  socket.on('error', (err) => {
    for (const h of errorHandlers) h(err)
  })

  return {
    send(message) { framer.send(message) },
    close() { socket.end() },
    onMessage(handler) { messageHandlers.push(handler) },
    onClose(handler) { closeHandlers.push(handler) },
    onError(handler) { errorHandlers.push(handler) },
  }
}

// ── TCP-specific Info & Hooks ──────────────────────────────────────────

/** Extended ChannelInfo for TCP connections */
export interface TcpChannelInfo extends ChannelInfo {
  channelType: 'tcp'
  meta: {
    remoteAddress: string
    remotePort: number
    localPort?: number
  }
}

/**
 * Access TCP-specific connection info.
 * Works in tcp:open, tcp:message, tcp:close events.
 */
export function useTcpSocket(): TcpChannelInfo {
  return useChannel() as TcpChannelInfo
}

/**
 * Access the current TCP message data.
 * Returns null for non-message events.
 */
export function useTcpData(): { data: string | Buffer; channelType: 'tcp'; connectionId: string } | null {
  const event = useEvent()
  if (!event || event.type !== 'tcp:message') return null
  const data = event.data as { message: string | Buffer; channelType: string; connectionId: string }
  return { data: data.message, channelType: 'tcp', connectionId: data.connectionId }
}

// ── TCP Channel Session Factory ────────────────────────────────────────

/** Options for creating a TCP channel session */
export interface TcpSessionOptions {
  connectionId: string
  remoteAddress: string
  remotePort: number
  localPort?: number
}

/**
 * Create a channel session over a TCP socket with length-prefix framing.
 *
 * const session = createTcpSession(component, socket, { connectionId, remoteAddress, remotePort })
 * session.open()
 * // socket data → framed messages → session.message() → component render → port.send()
 */
export function createTcpSession(
  component: (props: any) => any,
  socket: Socket,
  opts: TcpSessionOptions,
): ChannelSession {
  const port = createTcpChannelPort(socket)

  // Wire port events to session
  const session = createChannelSession(component, port, {
    channelType: 'tcp',
    connectionId: opts.connectionId,
    meta: {
      remoteAddress: opts.remoteAddress,
      remotePort: opts.remotePort,
      localPort: opts.localPort,
    },
    eventTypes: {
      open: 'tcp:open',
      message: 'tcp:message',
      close: 'tcp:close',
    },
  })

  // Auto-wire port events
  port.onMessage((msg) => session.message(msg))
  port.onClose(() => session.close('tcp socket closed'))

  return session
}

// ── TCP Server Helper ──────────────────────────────────────────────────

/**
 * Create a TCP server that creates a channel session for each connection.
 *
 * const server = createTcpServer(component, 4000)
 * // Each connection gets its own session with per-connection state
 * server.close() // shutdown
 */
export function createTcpServer(
  component: (props: any) => any,
  port: number,
  host?: string,
): { close: () => void } {
  let connCounter = 0

  const server = netCreateServer((socket) => {
    const connId = `tcp_${++connCounter}`
    const remoteAddress = socket.remoteAddress ?? 'unknown'
    const remotePort = socket.remotePort ?? 0
    const localPort = port

    const session = createTcpSession(component, socket, {
      connectionId: connId,
      remoteAddress,
      remotePort,
      localPort,
    })

    session.open()
  })

  server.listen(port, host)

  return { close: () => server.close() }
}
