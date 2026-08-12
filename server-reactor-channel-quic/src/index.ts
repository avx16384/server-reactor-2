/**
 * QUIC channel adapter for server-reactor.
 *
 * QUIC provides stream-level message boundaries natively,
 * so no framing protocol is needed. Each QUIC stream is
 * directly mapped to a ChannelPort.
 *
 * This package provides the adapter interface. Actual QUIC
 * implementations (e.g. @nice/quic, quinn) should use
 * createQuicChannelPort() to wrap their stream objects.
 *
 * Usage:
 *   import { createQuicChannelPort, createQuicSession } from 'server-reactor-channel-quic'
 *   const port = createQuicChannelPort(quicStream)
 *   const session = createChannelSession(component, port, { channelType: 'quic', ... })
 */

import {
  createChannelSession,
  useChannel,
  useChannelMessage,
  useEvent,
  type ChannelPort,
  type ChannelInfo,
  type ChannelSession,
} from 'server-reactor'

// ── QUIC Stream Interface ─────────────────────────────────────────────

/**
 * Minimal interface for a QUIC bidirectional stream.
 * Any QUIC library can implement this to integrate with the adapter.
 */
export interface QuicStream {
  /** Send data on the stream */
  write(data: Buffer): void
  /** Close the stream */
  end(): void
  /** Register data handler */
  on(event: 'data', handler: (data: Buffer) => void): this
  /** Register end handler */
  on(event: 'end', handler: () => void): this
  /** Register error handler */
  on(event: 'error', handler: (err: Error) => void): this
}

// ── QUIC ChannelPort Adapter ──────────────────────────────────────────

/**
 * Adapt a QUIC stream into a ChannelPort.
 * No framing needed — QUIC streams have built-in message boundaries.
 * Each 'data' event on the stream is treated as one complete message.
 */
export function createQuicChannelPort(stream: QuicStream): ChannelPort {
  const messageHandlers: ((message: string | Buffer) => void)[] = []
  const closeHandlers: (() => void)[] = []
  const errorHandlers: ((error: Error) => void)[] = []

  stream.on('data', (data: Buffer) => {
    for (const h of messageHandlers) h(data)
  })

  stream.on('end', () => {
    for (const h of closeHandlers) h()
  })

  stream.on('error', (err) => {
    for (const h of errorHandlers) h(err)
  })

  return {
    send(message) {
      const data = typeof message === 'string' ? Buffer.from(message) : message
      stream.write(data)
    },
    close() { stream.end() },
    onMessage(handler) { messageHandlers.push(handler) },
    onClose(handler) { closeHandlers.push(handler) },
    onError(handler) { errorHandlers.push(handler) },
  }
}

// ── QUIC-specific Info & Hooks ─────────────────────────────────────────

/** Extended ChannelInfo for QUIC connections */
export interface QuicChannelInfo extends ChannelInfo {
  channelType: 'quic'
  meta: {
    remoteAddress: string
    remotePort: number
    streamId: number
    version?: string
    alpnProtocol?: string
  }
}

/**
 * Access QUIC-specific connection info.
 * Works in quic:open, quic:message, quic:close events.
 */
export function useQuicSocket(): QuicChannelInfo {
  return useChannel() as QuicChannelInfo
}

/**
 * Access the current QUIC message data.
 * Returns null for non-message events.
 */
export function useQuicData(): { data: string | Buffer; channelType: 'quic'; connectionId: string } | null {
  const event = useEvent()
  if (!event || event.type !== 'quic:message') return null
  const data = event.data as { message: string | Buffer; channelType: string; connectionId: string }
  return { data: data.message, channelType: 'quic', connectionId: data.connectionId }
}

// ── QUIC Channel Session Factory ───────────────────────────────────────

export interface QuicSessionOptions {
  connectionId: string
  remoteAddress: string
  remotePort: number
  streamId: number
  version?: string
  alpnProtocol?: string
}

/**
 * Create a channel session over a QUIC stream.
 * No framing — QUIC streams are message-based.
 */
export function createQuicSession(
  component: (props: any) => any,
  stream: QuicStream,
  opts: QuicSessionOptions,
): ChannelSession {
  const port = createQuicChannelPort(stream)

  const session = createChannelSession(component, port, {
    channelType: 'quic',
    connectionId: opts.connectionId,
    meta: {
      remoteAddress: opts.remoteAddress,
      remotePort: opts.remotePort,
      streamId: opts.streamId,
      version: opts.version,
      alpnProtocol: opts.alpnProtocol,
    },
    eventTypes: {
      open: 'quic:open',
      message: 'quic:message',
      close: 'quic:close',
    },
  })

  // Auto-wire port events
  port.onMessage((msg) => session.message(msg))
  port.onClose(() => session.close('quic stream closed'))

  return session
}
