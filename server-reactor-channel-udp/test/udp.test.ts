/**
 * Tests for server-reactor-channel-udp
 * - UdpDatagramFramer: single datagram, split/merge, out-of-order, stale GC
 * - createUdpChannelPort: adapter lifecycle
 */

import { describe, it, expect, vi, beforeEach } from 'vitest'
import { UdpDatagramFramer, createUdpChannelPort, useUdpSocket, useUdpData } from '../src/index.js'
import { EventEmitter } from 'node:events'

// ── UdpDatagramFramer ────────────────────────────────────────────────

describe('UdpDatagramFramer', () => {
  it('sends small messages as single datagram', () => {
    const framer = new UdpDatagramFramer()
    const dgs = framer.split('hello')
    expect(dgs.length).toBe(1)
    expect(dgs[0][0]).toBe(0x01) // FLAG_SINGLE
  })

  it('merges single datagram into message', () => {
    const framer = new UdpDatagramFramer()
    const dgs = framer.split('hello')
    const msgs = framer.merge(dgs[0])
    expect(msgs.length).toBe(1)
    expect(msgs[0].toString()).toBe('hello')
  })

  it('splits large messages across multiple datagrams', () => {
    const framer = new UdpDatagramFramer({ mtu: 50 })
    const payload = 'x'.repeat(200) // 200 bytes > 50 MTU
    const dgs = framer.split(payload)
    expect(dgs.length).toBeGreaterThan(1)
    // First datagram has FLAG_FIRST
    expect(dgs[0][0]).toBe(0x02)
    // Rest have FLAG_CONT
    for (let i = 1; i < dgs.length; i++) {
      expect(dgs[i][0]).toBe(0x03)
    }
  })

  it('merges split datagrams back into original message', () => {
    const framer = new UdpDatagramFramer({ mtu: 50 })
    const payload = 'y'.repeat(200)
    const dgs = framer.split(payload)

    const reader = new UdpDatagramFramer({ mtu: 50 })
    // Feed datagrams one by one
    let msgs: Buffer[] = []
    for (const dg of dgs) {
      const m = reader.merge(dg)
      msgs.push(...m)
    }
    expect(msgs.length).toBe(1)
    expect(msgs[0].toString()).toBe(payload)
  })

  it('handles out-of-order datagrams', () => {
    const framer = new UdpDatagramFramer({ mtu: 50 })
    const payload = 'z'.repeat(200)
    const dgs = framer.split(payload)

    const reader = new UdpDatagramFramer({ mtu: 50 })
    // Feed in reverse order
    const reversed = [...dgs].reverse()
    let msgs: Buffer[] = []
    for (const dg of reversed) {
      const m = reader.merge(dg)
      msgs.push(...m)
    }
    expect(msgs.length).toBe(1)
    expect(msgs[0].toString()).toBe(payload)
  })

  it('discards stale pending sequences', () => {
    const framer = new UdpDatagramFramer({ mtu: 50, sequenceTimeout: 100 })
    const payload = 'w'.repeat(200)
    const dgs = framer.split(payload)

    const reader = new UdpDatagramFramer({ mtu: 50, sequenceTimeout: 100 })
    // Feed only first datagram (incomplete)
    reader.merge(dgs[0])

    // Force GC by making createdAt old
    for (const [, seq] of reader['pending']) {
      seq.createdAt = Date.now() - 200 // older than timeout
    }
    reader.gc()
    expect(reader['pending'].size).toBe(0)
  })

  it('handles Buffer payloads', () => {
    const framer = new UdpDatagramFramer()
    const buf = Buffer.from([0xde, 0xad, 0xbe, 0xef])
    const dgs = framer.split(buf)
    const msgs = framer.merge(dgs[0])
    expect(msgs[0]).toEqual(buf)
  })

  it('ignores too-small datagrams', () => {
    const framer = new UdpDatagramFramer()
    const msgs = framer.merge(Buffer.from([0x01, 0x02]))
    expect(msgs.length).toBe(0)
  })

  it('reset clears all state', () => {
    const framer = new UdpDatagramFramer({ mtu: 50 })
    const payload = 'a'.repeat(200)
    const dgs = framer.split(payload)
    framer.merge(dgs[0]) // partial
    framer.reset()
    expect(framer['pending'].size).toBe(0)
  })
})

// ── Mock UDP Socket ──────────────────────────────────────────────────

class MockUdpSocket extends EventEmitter {
  send = vi.fn()
  close = vi.fn()
  simulateMessage(data: Buffer) { this.emit('message', data) }
  simulateClose() { this.emit('close') }
  simulateError(err: Error) { this.emit('error', err) }
}

// ── createUdpChannelPort ──────────────────────────────────────────────

describe('createUdpChannelPort', () => {
  it('sends framed datagrams via socket.send', () => {
    const socket = new MockUdpSocket()
    const port = createUdpChannelPort(socket as any, 5000, '127.0.0.1')

    port.send('hello')
    expect(socket.send).toHaveBeenCalledTimes(1)
    // socket.send(buffer, port, address)
    const [buf, portArg, addrArg] = socket.send.mock.calls[0]
    expect(portArg).toBe(5000)
    expect(addrArg).toBe('127.0.0.1')
  })

  it('receives and reassembles messages from socket', () => {
    const socket = new MockUdpSocket()
    const port = createUdpChannelPort(socket as any, 5000, '127.0.0.1')
    const received: string[] = []
    port.onMessage((msg) => received.push(msg.toString()))

    // Create a single-datagram message
    const framer = new UdpDatagramFramer()
    const dgs = framer.split('test')
    socket.simulateMessage(dgs[0])
    expect(received).toEqual(['test'])
  })

  it('calls onClose when socket closes', () => {
    const socket = new MockUdpSocket()
    const port = createUdpChannelPort(socket as any, 5000, '127.0.0.1')
    let closed = false
    port.onClose(() => { closed = true })
    socket.simulateClose()
    expect(closed).toBe(true)
  })

  it('closes socket on port.close()', () => {
    const socket = new MockUdpSocket()
    const port = createUdpChannelPort(socket as any, 5000, '127.0.0.1')
    port.close()
    expect(socket.close).toHaveBeenCalled()
  })
})
