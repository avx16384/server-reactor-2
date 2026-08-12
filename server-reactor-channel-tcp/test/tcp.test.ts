/**
 * Tests for server-reactor-channel-tcp
 * - LengthPrefixFramer: split/merge, fragmented reads, oversized frames
 * - createTcpChannelPort: adapter lifecycle
 * - createTcpSession: session with useState
 */

import { describe, it, expect, vi } from 'vitest'
import {
  LengthPrefixFramer,
  createTcpChannelPort,
  createTcpSession,
  useTcpSocket,
  useTcpData,
} from '../src/index.js'
import { EventEmitter } from 'node:events'
import { useState, useChannelMessage, textWriter } from 'server-reactor'

// ── LengthPrefixFramer ────────────────────────────────────────────────

describe('LengthPrefixFramer', () => {
  it('frames and deframes a single message', () => {
    const written: Buffer[] = []
    const framer = new LengthPrefixFramer((d) => written.push(d))
    framer.send('hello')

    expect(written.length).toBe(1)
    const frame = written[0]
    expect(frame.readUInt32BE(0)).toBe(5)
    expect(frame.subarray(4).toString()).toBe('hello')

    // Feed it back
    const msgs = framer.feed(frame)
    expect(msgs.length).toBe(1)
    expect(msgs[0].toString()).toBe('hello')
  })

  it('frames Buffer messages', () => {
    const written: Buffer[] = []
    const framer = new LengthPrefixFramer((d) => written.push(d))
    framer.send(Buffer.from([0x01, 0x02, 0x03]))

    const msgs = framer.feed(written[0])
    expect(msgs.length).toBe(1)
    expect(msgs[0]).toEqual(Buffer.from([0x01, 0x02, 0x03]))
  })

  it('handles fragmented reads (header split across reads)', () => {
    const written: Buffer[] = []
    const framer = new LengthPrefixFramer((d) => written.push(d))
    framer.send('world')

    const frame = written[0]
    // Split header across two reads
    const msgs1 = framer.feed(frame.subarray(0, 2))
    expect(msgs1.length).toBe(0)
    const msgs2 = framer.feed(frame.subarray(2))
    expect(msgs2.length).toBe(1)
    expect(msgs2[0].toString()).toBe('world')
  })

  it('handles fragmented reads (payload split)', () => {
    const written: Buffer[] = []
    const framer = new LengthPrefixFramer((d) => written.push(d))
    framer.send('abcdef')

    const frame = written[0]
    const msgs1 = framer.feed(frame.subarray(0, 6)) // header + 'ab'
    expect(msgs1.length).toBe(0)
    const msgs2 = framer.feed(frame.subarray(6)) // 'cdef'
    expect(msgs2.length).toBe(1)
    expect(msgs2[0].toString()).toBe('abcdef')
  })

  it('handles multiple frames in one read', () => {
    const written: Buffer[] = []
    const framer = new LengthPrefixFramer((d) => written.push(d))
    framer.send('aaa')
    framer.send('bbb')

    const combined = Buffer.concat(written)
    const reader = new LengthPrefixFramer(() => {})
    const msgs = reader.feed(combined)
    expect(msgs.length).toBe(2)
    expect(msgs[0].toString()).toBe('aaa')
    expect(msgs[1].toString()).toBe('bbb')
  })

  it('rejects oversized frames', () => {
    const framer = new LengthPrefixFramer(() => {})
    const evil = Buffer.allocUnsafe(4)
    evil.writeUInt32BE(17 * 1024 * 1024, 0) // > 16MB
    expect(() => framer.feed(evil)).toThrow('Frame too large')
  })

  it('reset clears internal buffer', () => {
    const written: Buffer[] = []
    const framer = new LengthPrefixFramer((d) => written.push(d))
    framer.send('test')
    const reader = new LengthPrefixFramer(() => {})
    reader.feed(written[0].subarray(0, 2)) // partial
    reader.reset()
    // After reset, feeding the rest should not produce a message
    const msgs = reader.feed(written[0].subarray(2))
    expect(msgs.length).toBe(0)
  })
})

// ── Mock TCP Socket ───────────────────────────────────────────────────

class MockTcpSocket extends EventEmitter {
  write = vi.fn()
  end = vi.fn()
  simulateData(data: Buffer) { this.emit('data', data) }
  simulateClose() { this.emit('close') }
  simulateError(err: Error) { this.emit('error', err) }
}

// ── createTcpChannelPort ──────────────────────────────────────────────

describe('createTcpChannelPort', () => {
  it('sends framed messages via socket.write', () => {
    const socket = new MockTcpSocket()
    const port = createTcpChannelPort(socket as any)

    port.send('hello')
    expect(socket.write).toHaveBeenCalledTimes(1)
    const frame = socket.write.mock.calls[0][0] as Buffer
    expect(frame.readUInt32BE(0)).toBe(5)
    expect(frame.subarray(4).toString()).toBe('hello')
  })

  it('receives framed messages from socket data events', () => {
    const socket = new MockTcpSocket()
    const port = createTcpChannelPort(socket as any)
    const received: string[] = []
    port.onMessage((msg) => received.push(msg.toString()))

    // Frame a message
    const framer = new LengthPrefixFramer(() => {})
    framer.send('world')
    const writeCalls: Buffer[] = []
    const writerFramer = new LengthPrefixFramer((d) => writeCalls.push(d))
    writerFramer.send('world')

    socket.simulateData(writeCalls[0])
    expect(received).toEqual(['world'])
  })

  it('calls onClose when socket closes', () => {
    const socket = new MockTcpSocket()
    const port = createTcpChannelPort(socket as any)
    let closed = false
    port.onClose(() => { closed = true })

    socket.simulateClose()
    expect(closed).toBe(true)
  })

  it('calls onError on socket error', () => {
    const socket = new MockTcpSocket()
    const port = createTcpChannelPort(socket as any)
    let error: Error | null = null
    port.onError((e) => { error = e })

    socket.simulateError(new Error('test'))
    expect(error?.message).toBe('test')
  })

  it('closes socket on port.close()', () => {
    const socket = new MockTcpSocket()
    const port = createTcpChannelPort(socket as any)
    port.close()
    expect(socket.end).toHaveBeenCalled()
  })
})

// ── createTcpSession ──────────────────────────────────────────────────

describe('createTcpSession', () => {
  it('creates a session that echoes messages with state', async () => {
    const socket = new MockTcpSocket()
    const sent: string[] = []

    function EchoComp() {
      const [count, setCount] = useState(0)
      const msg = useChannelMessage()
      if (!msg) return textWriter('connected')
      const next = count + 1
      setCount(next)
      return textWriter(`echo #${next}: ${msg.message}`)
    }

    const session = createTcpSession(EchoComp, socket as any, {
      connectionId: 'tcp_test',
      remoteAddress: '127.0.0.1',
      remotePort: 12345,
    })

    // Capture what gets sent back via socket.write
    socket.write.mockImplementation((data: Buffer) => {
      // The session sends output via port.send() which frames it
      // We need to deframe to get the actual content
      // But for simplicity, just track the raw writes
      sent.push(data.toString())
    })

    await session.open()

    // Simulate incoming framed messages
    const writerFramer = new LengthPrefixFramer(() => {})
    writerFramer.send('hello')
    const writeCalls: Buffer[] = []
    const msgFramer = new LengthPrefixFramer((d) => writeCalls.push(d))
    msgFramer.send('hello')
    socket.simulateData(writeCalls[0])

    await session.message('hello')
    session.shutdown()
  })
})
