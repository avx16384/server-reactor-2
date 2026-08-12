/**
 * Standalone WS bridge server for Rust benchmark testing.
 * Usage: npx tsx src/standalone-serve.tsx
 */

import http from 'http'
import { createReactorCenter, useRequest, executeWriterAsync, type WriterNode } from 'server-reactor'
import { Json } from 'server-reactor-stdlib'
import { attachWsHttpBridge } from 'server-reactor-channel-ws'

function PingComponent(): WriterNode {
  return <Json data={{ pong: true }} />
}

function RouterComponent(): WriterNode {
  const req = useRequest()
  if (req.path === '/api/ping') return PingComponent()
  return <Json data={{ error: 'not found' }} />
}

class WsSocketAdapter {
  private handlers: { message: ((data: any) => void)[]; close: (() => void)[]; error: ((err: Error) => void)[] } = { message: [], close: [], error: [] }
  constructor(private ws: any) {
    ws.on('message', (data: any) => this.handlers.message.forEach(h => h(data)))
    ws.on('close', () => this.handlers.close.forEach(h => h()))
    ws.on('error', (err: Error) => this.handlers.error.forEach(h => h(err)))
  }
  send(data: string | Buffer) { this.ws.send(data) }
  close() { this.ws.close() }
  on(event: 'message' | 'close' | 'error', handler: any) {
    if (event === 'message') this.handlers.message.push(handler)
    else if (event === 'close') this.handlers.close.push(handler)
    else this.handlers.error.push(handler)
    return this
  }
}

const HTTP_PORT = 3090
const WS_PORT = 3091

const center = createReactorCenter('bench-server')
center.register(['request:http', 'request:ws'], RouterComponent)

// HTTP server
const httpServer = http.createServer(async (req, res) => {
  const url = req.url || '/'
  const [path, queryStr] = url.split('?')
  const query: Record<string, string> = {}
  if (queryStr) for (const pair of queryStr.split('&')) { const [k, v] = pair.split('='); query[k] = v || '' }
  const event = {
    type: 'request:http' as const, timestamp: Date.now(), source: 'bench',
    data: { method: 'GET', url, path, query, params: {}, headers: { 'content-type': 'application/json' }, body: undefined },
  }
  try {
    const writers = await center.dispatch(event)
    const writer = writers[0]
    if (!writer) { res.writeHead(404); res.end(); return }
    const result = await executeWriterAsync(writer, event.data)
    if (result.json !== undefined) {
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify(result.json))
    } else {
      res.writeHead(200, { 'Content-Type': 'text/html' })
      res.end(result.html)
    }
  } catch (err) { res.writeHead(500); res.end(String(err)) }
})

// WS server
const wsHttpServer = http.createServer()

async function start() {
  const wsModule = await import('ws')
  const WsServer = wsModule.WebSocketServer || wsModule.default?.WebSocketServer || wsModule.Server
  const wss = new WsServer({ server: wsHttpServer })
  wss.on('connection', (ws: any) => attachWsHttpBridge(center, new WsSocketAdapter(ws)))

  httpServer.listen(HTTP_PORT, () => {
    console.log(`HTTP: http://localhost:${HTTP_PORT}`)
  })
  wsHttpServer.listen(WS_PORT, () => {
    console.log(`WS:   ws://localhost:${WS_PORT}`)
    console.log('Ready for benchmark. Press Ctrl+C to stop.')
  })
}

start().catch(console.error)
