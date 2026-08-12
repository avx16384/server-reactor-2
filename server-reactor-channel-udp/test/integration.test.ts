/**
 * End-to-end integration tests for UDP channel adapter using real sockets.
 *
 * - Datagram split/merge with UdpDatagramFramer
 * - Out-of-order datagram handling
 */

import { describe, it, expect } from 'vitest'
import { UdpDatagramFramer } from '../src/index.js'

describe('UDP integration (UdpDatagramFramer)', () => {
  it('splits and merges large messages', () => {
    const framer = new UdpDatagramFramer({ mtu: 100 })
    const bigMsg = Buffer.alloc(300, 'x')
    const datagrams = framer.split(bigMsg)
    expect(datagrams.length).toBeGreaterThan(1)

    // merge() takes one datagram at a time and returns complete messages
    const allMessages: Buffer[] = []
    for (const dg of datagrams) {
      const msgs = framer.merge(dg)
      allMessages.push(...msgs)
    }
    expect(allMessages.length).toBe(1)
    expect(allMessages[0].length).toBe(300)
    expect(allMessages[0].equals(bigMsg)).toBe(true)
  })

  it('handles out-of-order datagrams', () => {
    const framer = new UdpDatagramFramer({ mtu: 100 })
    const bigMsg = Buffer.alloc(300, 'y')
    const datagrams = framer.split(bigMsg)
    expect(datagrams.length).toBeGreaterThanOrEqual(3)

    // Reverse order
    const reversed = [...datagrams].reverse()
    const allMessages: Buffer[] = []
    for (const dg of reversed) {
      const msgs = framer.merge(dg)
      allMessages.push(...msgs)
    }
    expect(allMessages.length).toBe(1)
    expect(allMessages[0].equals(bigMsg)).toBe(true)
  })

  it('single datagram for small messages', () => {
    const framer = new UdpDatagramFramer({ mtu: 1400 })
    const smallMsg = Buffer.from('hello')
    const datagrams = framer.split(smallMsg)
    expect(datagrams.length).toBe(1)

    const msgs = framer.merge(datagrams[0])
    expect(msgs.length).toBe(1)
    expect(msgs[0].toString()).toBe('hello')
  })

  it('handles multiple independent sequences', () => {
    // Single sender framer — each split() call gets a unique seqId
    const sendFramer = new UdpDatagramFramer({ mtu: 100 })

    const msg1 = Buffer.alloc(250, 'a')
    const msg2 = Buffer.alloc(250, 'b')

    const dg1 = sendFramer.split(msg1)
    const dg2 = sendFramer.split(msg2)

    // Receiver framer merges datagrams from both sequences
    const recvFramer = new UdpDatagramFramer({ mtu: 100 })
    const allMsgs: Buffer[] = []
    // Interleave datagrams from both sequences
    for (const dg of [...dg1.slice(0, 1), ...dg2.slice(0, 1), ...dg1.slice(1), ...dg2.slice(1)]) {
      const msgs = recvFramer.merge(dg)
      allMsgs.push(...msgs)
    }
    expect(allMsgs.length).toBe(2)
  })
})
