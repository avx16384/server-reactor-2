/**
 * Minimal WS bridge server for Rust benchmark testing.
 * Starts HTTP + WS servers on specified ports, keeps running until killed.
 */

import { createReactorCenter, useRequest, type WriterNode } from 'server-reactor'
import { Json } from 'server-reactor-stdlib'
import { attachWsHttpBridge } from 'server-reactor-channel-ws'
import http from 'http'
import { WebSocketServer } from 'ws'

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

const HTTP_PORT = parseInt(process.env.HTTP_PORT || '3070')
const WS_PORT = parseInt(process.env.WS_PORT || '3080')

const center = createReactorCenter('bench-server')
center.register(['request:http', 'request:ws'], RouterComponent)

// HTTP server
const httpServer = http.createServer(async (req, res) => {
  const url = req.url || '/'
  const [path, queryStr] = url.split('?')
  const query: Record<string, string> = {}
  if (queryStr) for (const pair of queryStr.split('&')) { const [k, v] = pair.split('='); query[k] = v || '' }
  const event = {
    type: 'request:http', timestamp: Date.now(), source: 'bench',
    data: { method: 'GET', url, path, query, params: {}, headers: { 'content-type': 'application/json' }, body: undefined },
  }
  try {
    const { executeWriterAsync } = await import('server-reactor')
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
const wsServer = http.createServer()
const wss = new WebSocketServer({ server: wsServer })
wss.on('connection', (ws: any) => attachWsHttpBridge(center, new WsSocketAdapter(ws)))

httpServer.listen(HTTP_PORT, () => {
  console.log(`HTTP: http://localhost:${HTTP_PORT}`)
})
wsServer.listen(WS_PORT, () => {
  console.log(`WS:   ws://localhost:${WS_PORT}`)
  console.log('Ready for benchmark. Press Ctrl+C to stop.')
})
