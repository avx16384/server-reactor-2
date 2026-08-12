/**
 * reactor-generic-backend — server-reactor entry point.
 * Pure API mode via register(..., { mode: 'direct' }), Vue 3 SPA frontend.
 * API-compatible with Rust/Axum generic-backend.
 */

import 'dotenv/config'
import Fastify from 'fastify'
import {
  createReactorCenter,
  executeWriterAsync,
  type RequestUnpack,
  type WriterContext,
} from 'server-reactor'
import { initDB, handleApi } from './api.js'

const PORT = parseInt(process.env.PORT || '3100')

async function main() {
  // Init PostgreSQL
  await initDB()
  console.log('[generic-backend] PostgreSQL connected, schema ready')

  // Create reactor center
  const center = createReactorCenter('generic-backend')

  // Register all API routes in direct mode (full runtime, no patch/cache)
  center.register(['request:http'], handleApi, { mode: 'direct' })

  // Create Fastify server
  const app = Fastify({ logger: false })

  // Parse JSON bodies
  app.addContentTypeParser('application/json', { parseAs: 'string' }, (req, body, done) => {
    try { done(null, JSON.parse(body as string)) } catch (e: any) { done(e) }
  })

  function makeRequestUnpack(req: any): RequestUnpack {
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`)
    const query: Record<string, string> = {}
    url.searchParams.forEach((v: string, k: string) => { query[k] = v })
    return {
      method: req.method,
      url: req.url,
      path: url.pathname,
      query,
      headers: req.headers as Record<string, string>,
      params: {},
      body: req.body,
    }
  }

  // Catch-all: dispatch to reactor center
  app.all('*', async (req, reply) => {
    const requestUnpack = makeRequestUnpack(req)

    const writers = await center.dispatch({
      type: 'request:http',
      timestamp: Date.now(),
      source: `conn_${Date.now()}`,
      data: requestUnpack,
    })

    const writer = writers.find(Boolean) ?? null
    if (!writer) {
      return reply.code(404).type('application/json').send(JSON.stringify({ success: false, message: 'Not found' }))
    }

    // Standard writer path
    const writerCtx: WriterContext = {
      request: requestUnpack,
      response: { ...((writer as any)?._response || {}), headers: { ...((writer as any)?._response?.headers || {}) } },
    }
    const result = await executeWriterAsync(writer, writerCtx)
    const status = writerCtx.response?.status || 200
    const headers = writerCtx.response?.headers || {}
    for (const [k, v] of Object.entries(headers)) {
      if (k.toLowerCase() !== 'content-type') reply.header(k, v)
    }
    if (writerCtx.response?.contentType) reply.type(writerCtx.response.contentType)
    if (result.json !== undefined) {
      if (!writerCtx.response?.contentType) reply.type('application/json')
      return reply.code(status).send(result.json)
    }
    const html = result.html
    if (html.startsWith('{') || html.startsWith('[')) {
      if (!writerCtx.response?.contentType) reply.type('application/json')
      return reply.code(status).send(html)
    }
    if (!writerCtx.response?.contentType) reply.type('text/html; charset=utf-8')
    return reply.code(status).send(`<!DOCTYPE html>${html}`)
  })

  await app.listen({ port: PORT, host: '0.0.0.0' })
  console.log(`[generic-backend] Server running on http://localhost:${PORT}`)
  console.log(`[generic-backend] API: http://localhost:${PORT}/api/`)
}

main().catch(e => {
  console.error('[generic-backend] Failed to start:', e)
  process.exit(1)
})
