/**
 * End-to-end integration tests for TCP channel adapter using real sockets.
 */

import { describe, it, expect, afterAll, beforeAll } from 'vitest'
import net from 'node:net'
import {
  useState, useChannelMessage, textWriter, createChannelSession,
} from 'server-reactor'
import { createTcpChannelPort, LengthPrefixFramer } from '../src/index.js'

// ── TCP Integration ──────────────────────────────────────────────────

describe('TCP integration (real sockets)', () => {
  let server: net.Server
  let serverPort: number

  beforeAll(async () => {
    server = net.createServer((socket) => {
      const connId = `tcp_${Date.now()}`

      function TcpEchoComp() {
        const [count, setCount] = useState(0)
        const msg = useChannelMessage()
        if (!msg) return textWriter('connected')
        const next = count + 1
        setCount(next)
        return textWriter(`echo #${next}: ${msg.message}`)
      }

      const port = createTcpChannelPort(socket)
      const session = createChannelSession(TcpEchoComp, port, {
        channelType: 'tcp',
        connectionId: connId,
        meta: { remoteAddress: socket.remoteAddress, remotePort: socket.remotePort },
      })

      port.onMessage((msg) => session.message(msg))
      port.onClose(() => session.close('tcp socket closed'))
      session.open()
    })

    await new Promise<void>((resolve) => {
      server.listen(0, () => {
        serverPort = (server.address() as net.AddressInfo).port
        resolve()
      })
    })
  })

  afterAll(() => {
    server.close()
  })

  function sendFramed(socket: net.Socket, data: string): void {
    const buf = Buffer.from(data)
    const header = Buffer.alloc(4)
    header.writeUInt32BE(buf.length, 0)
    socket.write(Buffer.concat([header, buf]))
  }

  function recvFramed(socket: net.Socket): Promise<string> {
    return new Promise((resolve, reject) => {
      const framer = new LengthPrefixFramer(() => {})
      let resolved = false

      function onReadable() {
        const chunk = socket.read()
        if (!chunk) return
        const msgs = framer.feed(chunk)
        for (const msg of msgs) {
          if (!resolved) {
            resolved = true
            socket.removeListener('readable', onReadable)
            resolve(msg.toString())
          }
        }
      }
      socket.on('readable', onReadable)

      // Timeout
      setTimeout(() => {
        if (!resolved) {
          resolved = true
          socket.removeListener('readable', onReadable)
          reject(new Error('recvFramed timeout'))
        }
      }, 3000)
    })
  }

  it('TCP echo with length-prefix framing', async () => {
    const client = net.createConnection({ port: serverPort })
    await new Promise<void>((resolve) => { client.on('connect', resolve) })
    client.setNoDelay(true)

    // Read the "connected" message
    const connected = await recvFramed(client)
    expect(connected).toBe('connected')

    // Send a framed message
    sendFramed(client, 'hello')
    const r1 = await recvFramed(client)
    expect(r1).toBe('echo #1: hello')

    sendFramed(client, 'world')
    const r2 = await recvFramed(client)
    expect(r2).toBe('echo #2: world')

    client.destroy()
  })

  it('TCP handles fragmented reads', async () => {
    const client = net.createConnection({ port: serverPort })
    await new Promise<void>((resolve) => { client.on('connect', resolve) })

    // Read connected
    const connected = await recvFramed(client)
    expect(connected).toBe('connected')

    // Send header and body separately (simulating fragmentation)
    const payload = Buffer.from('fragmented')
    const header = Buffer.alloc(4)
    header.writeUInt32BE(payload.length, 0)
    client.write(header)
    await new Promise<void>((r) => setTimeout(r, 50)) // force fragmentation
    client.write(payload)

    const r1 = await recvFramed(client)
    expect(r1).toBe('echo #1: fragmented')

    client.destroy()
  })

  it('TCP handles multiple frames in one read', async () => {
    const client = net.createConnection({ port: serverPort })
    await new Promise<void>((resolve) => { client.on('connect', resolve) })

    // Read connected
    const connected = await recvFramed(client)
    expect(connected).toBe('connected')

    // Send two frames concatenated
    const msg1 = Buffer.from('first')
    const hdr1 = Buffer.alloc(4)
    hdr1.writeUInt32BE(msg1.length, 0)

    const msg2 = Buffer.from('second')
    const hdr2 = Buffer.alloc(4)
    hdr2.writeUInt32BE(msg2.length, 0)

    client.write(Buffer.concat([hdr1, msg1, hdr2, msg2]))

    const r1 = await recvFramed(client)
    expect(r1).toBe('echo #1: first')

    const r2 = await recvFramed(client)
    expect(r2).toBe('echo #2: second')

    client.destroy()
  })
})
