/**
 * server-reactor-stdlib/src/http-adapter.ts
 *
 * HTTP server abstraction layer — decouples reactor from any specific HTTP framework.
 *
 * Usage:
 *   import { createHttpServer } from 'server-reactor-stdlib/http-adapter'
 *   const { server, listen } = createHttpServer(center)
 *   listen(3000)
 *
 * Or with Fastify:
 *   import { createFastifyHandler } from 'server-reactor-stdlib/http-adapter'
 *   fastify.all('/*', createFastifyHandler(center))
 *
 * Or with Express:
 *   import { createExpressHandler } from 'server-reactor-stdlib/http-adapter'
 *   app.all('/*', createExpressHandler(center))
 */

import http from 'node:http'
import type {
  ReactorCenter,
  RequestUnpack,
  RequestEvent,
  WriterNode,
  WriterContext,
} from 'server-reactor'
import { executeWriterAsync, getSidecarRegistry } from 'server-reactor'

// ─── Types ──────────────────────────────────────────────────────────────

type ResponseHeaders = Record<string, string | string[]>

/** Options for the built-in Node HTTP server adapter. */
export interface HttpServerOptions {
  /** Port to listen on (default: 3000) */
  port?: number
  /** Host to bind to (default: '0.0.0.0') */
  host?: string
  /** Maximum body size in bytes for POST (default: 1MB) */
  maxBodySize?: number
  /** Custom error handler */
  onError?: (err: any, req: http.IncomingMessage, res: http.ServerResponse) => void
  /** Custom 404 handler */
  onNotFound?: (req: http.IncomingMessage, res: http.ServerResponse) => void
  /** Custom response headers */
  defaultHeaders?: Record<string, string>
}

/** Result of createHttpServer — the raw server + convenience methods. */
export interface HttpServerResult {
  /** The raw Node http.Server */
  server: http.Server
  /** Start listening. Returns the actual port (useful when port=0). */
  listen: (port?: number, host?: string) => Promise<number>
  /** Shut down the server + reactor center */
  close: () => Promise<void>
}

/** Generic adapter context — what any HTTP framework must provide per request. */
export interface HttpRequestContext {
  method: string
  url: string
  path: string
  query: Record<string, string>
  headers: Record<string, string>
  params: Record<string, string>
  body?: any
  /** Send response — the adapter calls this to write back to the client */
  respond: (status: number, headers: ResponseHeaders, body: string) => void | Promise<void>
}

// ─── Core: request → dispatch → response ───────────────────────────────

function setHeader(headers: ResponseHeaders, name: string, value: string): void {
  const existing = Object.keys(headers).find((key) => key.toLowerCase() === name.toLowerCase())
  headers[existing ?? name] = value
}

function getHeader(headers: Record<string, string>, name: string): string | undefined {
  const key = Object.keys(headers).find((candidate) => candidate.toLowerCase() === name.toLowerCase())
  return key ? headers[key] : undefined
}

function withSetCookie(headers: ResponseHeaders, cookies: string[] | undefined): ResponseHeaders {
  if (!cookies || cookies.length === 0) return headers
  const existingKey = Object.keys(headers).find((key) => key.toLowerCase() === 'set-cookie')
  const existing = existingKey ? headers[existingKey] : undefined
  const merged = Array.isArray(existing)
    ? [...existing, ...cookies]
    : existing
      ? [existing, ...cookies]
      : cookies
  if (existingKey) headers[existingKey] = merged
  else headers['Set-Cookie'] = merged
  return headers
}

function applyCookiePatchToRequest(headers: Record<string, string>, cookies: string[] | undefined): void {
  if (!cookies || cookies.length === 0) return
  const existingKey = Object.keys(headers).find((key) => key.toLowerCase() === 'cookie')
  const jar: Record<string, string> = {}
  const existing = existingKey ? headers[existingKey] : ''
  for (const part of existing.split(';')) {
    const index = part.indexOf('=')
    if (index <= 0) continue
    const key = part.slice(0, index).trim()
    if (key) jar[key] = part.slice(index + 1).trim()
  }
  for (const cookie of cookies) {
    const first = cookie.split(';', 1)[0] || ''
    const index = first.indexOf('=')
    if (index <= 0) continue
    const key = decodeURIComponent(first.slice(0, index).trim())
    const value = first.slice(index + 1).trim()
    if (cookie.toLowerCase().includes('max-age=0')) delete jar[key]
    else jar[key] = value
  }
  const next = Object.entries(jar).map(([key, value]) => `${key}=${value}`).join('; ')
  if (next) headers[existingKey ?? 'cookie'] = next
  else if (existingKey) delete headers[existingKey]
}

function mergeQueryString(target: Record<string, string>, queryString?: string): void {
  if (!queryString) return
  const search = queryString.startsWith('?') ? queryString.slice(1) : queryString
  for (const [key, value] of new URLSearchParams(search)) {
    target[key] = value
  }
}

async function renderResponderFragment(
  registry: ReturnType<typeof getSidecarRegistry>,
  responderId: string,
  requestData: RequestEvent['data'],
) {
  const entry = registry.getResponder(responderId)
  if (!entry) return null
  const writerNode = registry.renderResponder(responderId)
  return executeWriterAsync(writerNode, {
    request: requestData,
    sidecar: registry,
    partialUrl: entry.path,
  })
}

/**
 * Parse a raw URL into path + query.
 */
export function parseUrl(url: string): { path: string; query: Record<string, string> } {
  const qIdx = url.indexOf('?')
  if (qIdx === -1) return { path: url, query: {} }
  const path = url.slice(0, qIdx)
  const queryStr = url.slice(qIdx + 1)
  const query: Record<string, string> = {}
  if (queryStr) {
    for (const pair of queryStr.split('&')) {
      const eqIdx = pair.indexOf('=')
      if (eqIdx === -1) {
        query[decodeURIComponent(pair)] = ''
      } else {
        query[decodeURIComponent(pair.slice(0, eqIdx))] = decodeURIComponent(pair.slice(eqIdx + 1))
      }
    }
  }
  return { path, query }
}

/**
 * Extract path params from a path pattern.
 * Simple extraction: numeric segments at the end of paths like /users/123 → { id: '123' }
 * For more advanced routing, use the reactor's own dispatch routing.
 */
export function extractParams(path: string): Record<string, string> {
  const params: Record<string, string> = {}
  const match = path.match(/\/(\d+)(?:\/)?$/)
  if (match) params.id = match[1]
  return params
}

/**
 * Build a RequestEvent from raw HTTP data.
 */
export function buildRequestEvent(
  method: string,
  url: string,
  body?: any,
  headers?: Record<string, string>,
): RequestEvent {
  const { path, query } = parseUrl(url)
  const params = extractParams(path)
  return {
    type: 'request:http',
    timestamp: Date.now(),
    source: 'http',
    data: {
      method,
      url,
      path,
      query,
      headers: headers ?? {},
      params,
      body,
    },
  }
}

/**
 * Handle a single request through the reactor pipeline.
 * This is the shared core — all adapters delegate to this.
 *
 * Returns true if a reactor handled the request, false if no match.
 */
export async function handleRequest(
  center: ReactorCenter,
  event: RequestEvent,
  requestData: RequestUnpack,
  respond: (status: number, headers: ResponseHeaders, body: string) => void | Promise<void>,
  opts?: { onNotFound?: () => void | Promise<void>; defaultHeaders?: Record<string, string> },
): Promise<boolean> {
  const path = requestData.path

  // ── Sidecar callback: POST /__rc/:handlerId ──────────────────────────
  if (path.startsWith('/__rc/')) {
    const registry = getSidecarRegistry(center.id)
    const handlerId = path.slice('/__rc/'.length)
    requestData.query = { ...(requestData.query || {}) }
    mergeQueryString(requestData.query, getHeader(requestData.headers, 'X-Reactor-Query'))
    if (handlerId.startsWith('sfn_')) {
      const serverFns = registry as typeof registry & {
        getServerFn?: (id: string) => unknown
        executeServerFn?: (id: string, args?: any) => Promise<any>
      }
      const entry = serverFns.getServerFn?.(handlerId)
      if (!entry) {
        await respond(404, { 'Content-Type': 'application/json' }, JSON.stringify({ __error: 'Unknown server function' }))
        return true
      }
      try {
        const result = await serverFns.executeServerFn!(handlerId, requestData.body)
        const cookiePatch = registry.consumeCookiePatch?.()
        const clientPatch = registry.consumeClientValuePatch?.()
        await respond(200, withSetCookie({ 'Content-Type': 'application/json' }, cookiePatch), JSON.stringify({ __result: result ?? null, __client: clientPatch }))
      } catch (err: any) {
        await respond(500, { 'Content-Type': 'application/json' }, JSON.stringify({ __error: err.message || 'Internal error' }))
      }
      return true
    }
    if (!registry.has(handlerId)) {
      await respond(404, { 'Content-Type': 'application/json' }, JSON.stringify({ error: 'Unknown handler' }))
      return true
    }
    try {
      const args = requestData.body
      await registry.execute(handlerId, args)
      const queryPatch = registry.consumeQueryPatch?.()
      const cookiePatch = registry.consumeCookiePatch?.()
      const clientPatch = registry.consumeClientValuePatch?.()
      applyCookiePatchToRequest(requestData.headers, cookiePatch)
      if (queryPatch) {
        requestData.query = { ...(requestData.query || {}) }
        for (const [key, value] of Object.entries(queryPatch)) {
          if (value === null) delete requestData.query[key]
          else requestData.query[key] = value
        }
        const qs = new URLSearchParams(requestData.query).toString()
        requestData.url = qs ? `${requestData.path}?${qs}` : requestData.path
      }

      // Check if the handler has an associated partial URL
      const handler = registry.get(handlerId)
      const requestPartialPath = requestData.headers['x-reactor-partial'] || requestData.headers['X-Reactor-Partial']
      const partialPath = handler?.partialUrl || requestPartialPath
      if (partialPath) {
        // Partial refresh: re-render the island and return { __partial, __html }
        const responderId = partialPath.startsWith('/__island/') ? partialPath.slice('/__island/'.length) : null
        const entry = responderId ? registry.getResponder(responderId) : registry.getResponderByPath(partialPath)
        if (entry) {
          const writerNode = registry.renderResponder(entry.id)
          const qs = new URLSearchParams(requestData.query || {}).toString()
          const result = await executeWriterAsync(writerNode, {
            request: {
              ...requestData,
              method: 'GET',
              path: partialPath,
              url: qs ? `${partialPath}?${qs}` : partialPath,
            },
            sidecar: registry,
            partialUrl: partialPath,
          })
          const renderCookiePatch = registry.consumeCookiePatch?.()
          await respond(200, withSetCookie({ 'Content-Type': 'application/json' }, [
            ...(cookiePatch || []),
            ...(renderCookiePatch || []),
          ]), JSON.stringify({
            __partial: partialPath,
            __html: result.html,
            __query: queryPatch,
            __client: clientPatch,
            __mode: entry.mode ?? 'replace',
            __merge: entry.mergeId,
            __replace: entry.replaceId,
            __script: registry.getClientFnScript?.() || undefined,
          }))
          return true
        }
      }
      await respond(200, withSetCookie({ 'Content-Type': 'application/json' }, cookiePatch), JSON.stringify({ ok: true, __query: queryPatch, __client: clientPatch }))
    } catch (err: any) {
      await respond(500, { 'Content-Type': 'application/json' }, JSON.stringify({ error: err.message || 'Internal error' }))
    }
    return true
  }

  // ── Island Responder: GET /__island/:responderId ──────────────────────
  if (path.startsWith('/__island/')) {
    const registry = getSidecarRegistry(center.id)
    const responderId = path.slice('/__island/'.length)
    const entry = registry.getResponder(responderId)
    if (!entry) {
      await respond(404, { 'Content-Type': 'text/html' }, 'Not found')
      return true
    }
    try {
      const result = await renderResponderFragment(registry, responderId, requestData)
      if (!result) {
        await respond(404, { 'Content-Type': 'text/html' }, 'Not found')
        return true
      }
      await respond(200, { 'Content-Type': 'text/html' }, result.html)
    } catch (err: any) {
      await respond(500, { 'Content-Type': 'text/html' }, err.message || 'Internal error')
    }
    return true
  }

  // ── Island/Partial Responder Path: GET /registered-path ──────────────
  if (requestData.method === 'GET' || requestData.method === 'HEAD') {
    const registry = getSidecarRegistry(center.id)
    const entry = registry.getResponderByPath(path)
    if (entry) {
      try {
        const result = await renderResponderFragment(registry, entry.id, requestData)
        if (!result) {
          await respond(404, { 'Content-Type': 'text/html' }, 'Not found')
          return true
        }
        await respond(200, { 'Content-Type': 'text/html' }, requestData.method === 'HEAD' ? '' : result.html)
      } catch (err: any) {
        await respond(500, { 'Content-Type': 'text/html' }, err.message || 'Internal error')
      }
      return true
    }
  }

  // ── Normal reactor dispatch ──────────────────────────────────────────
  const dispatchResult = center.dispatch(event)
  const writers = dispatchResult instanceof Promise ? await dispatchResult : dispatchResult
  const writer = writers.find(Boolean)

  if (!writer) {
    if (opts?.onNotFound) {
      await opts.onNotFound()
    }
    return false
  }

  const responseInfo: NonNullable<WriterContext['response']> = {
    ...((writer as any)._response || {}),
    headers: { ...((writer as any)._response?.headers || {}) },
  }
  const writerCtx: WriterContext = { request: requestData, response: responseInfo }
  const baseHeaders = { ...opts?.defaultHeaders }
  const execResult = executeWriterAsync(writer, writerCtx)
  const result = execResult instanceof Promise ? await execResult : execResult

  const headers = { ...baseHeaders, ...(writerCtx.response?.headers || {}) }
  const status = writerCtx.response?.status ?? 200

  if (result.json !== undefined) {
    setHeader(headers, 'Content-Type', writerCtx.response?.contentType ?? 'application/json')
    await respond(status, headers, JSON.stringify(result.json))
  } else {
    const isApi = requestData.path.startsWith('/api/')
    setHeader(headers, 'Content-Type', writerCtx.response?.contentType ?? (isApi ? 'application/json' : 'text/html'))
    await respond(status, headers, result.html)
  }
  return true
}

// ─── Node http built-in adapter ─────────────────────────────────────────

/**
 * Read the body from a Node IncomingMessage.
 */
function readBody(req: http.IncomingMessage, maxSize: number): Promise<string | undefined> {
  return new Promise((resolve, reject) => {
    if (req.method !== 'POST' && req.method !== 'PUT' && req.method !== 'PATCH') {
      resolve(undefined)
      return
    }
    const chunks: Buffer[] = []
    let size = 0
    req.on('data', (chunk: Buffer) => {
      size += chunk.length
      if (size > maxSize) {
        reject(new Error('Body too large'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      if (chunks.length === 0) { resolve(undefined); return }
      const raw = Buffer.concat(chunks).toString()
      resolve(raw)
    })
    req.on('error', reject)
  })
}

/**
 * Parse body string into JS value (JSON or raw string).
 */
function parseBody(raw: string | undefined, contentType?: string): any {
  if (raw === undefined) return undefined
  try { return JSON.parse(raw) } catch {
    // Try form-encoded
    if (raw.includes('=')) {
      const body: Record<string, string> = {}
      for (const pair of raw.split('&')) {
        const eqIdx = pair.indexOf('=')
        if (eqIdx === -1) continue
        const k = decodeURIComponent(pair.slice(0, eqIdx))
        const v = decodeURIComponent(pair.slice(eqIdx + 1).replace(/\+/g, ' '))
        body[k] = v
      }
      return body
    }
    return raw
  }
}

/**
 * Create a pure Node http.Server backed by the reactor center.
 * Zero external dependencies — the fastest possible adapter.
 */
export function createHttpServer(
  center: ReactorCenter,
  options: HttpServerOptions = {},
): HttpServerResult {
  const maxBodySize = options.maxBodySize ?? 1024 * 1024 // 1MB
  const defaultHeaders = options.defaultHeaders ?? {}

  const server = http.createServer(async (req, res) => {
    const method = req.method || 'GET'
    const url = req.url || '/'

    try {
      const rawBody = await readBody(req, maxBodySize)
      const body = parseBody(rawBody, req.headers['content-type'])

      // Build headers from request
      const headers: Record<string, string> = {}
      for (const [k, v] of Object.entries(req.headers)) {
        if (typeof v === 'string') headers[k] = v
        else if (Array.isArray(v)) headers[k] = v.join(', ')
      }

      const event = buildRequestEvent(method, url, body, headers)
      const requestData = event.data

      const handled = await handleRequest(center, event, requestData, (status, hdrs, body) => {
        res.writeHead(status, hdrs)
        res.end(body)
      }, {
        onNotFound: () => {
          if (options.onNotFound) {
            options.onNotFound(req, res)
          } else {
            res.writeHead(404, { 'Content-Type': 'text/plain' })
            res.end('Not found')
          }
        },
        defaultHeaders,
      })

      if (!handled && !res.headersSent) {
        res.writeHead(404, { 'Content-Type': 'text/plain' })
        res.end('Not found')
      }
    } catch (err: any) {
      if (options.onError) {
        options.onError(err, req, res)
      } else {
        res.writeHead(500, { 'Content-Type': 'text/plain' })
        res.end(err.message || 'Internal error')
      }
    }
  })

  return {
    server,
    listen: (port?: number, host?: string) => new Promise<number>((resolve) => {
      const p = port ?? options.port ?? 3000
      const h = host ?? options.host ?? '0.0.0.0'
      server.listen(p, h, () => {
        const actualPort = (server.address() as any)?.port ?? p
        console.log(`[reactor] listening on ${h}:${actualPort}`)
        resolve(actualPort)
      })
    }),
    close: () => new Promise<void>((resolve, reject) => {
      center.shutdown()
      server.close((err) => err ? reject(err) : resolve())
    }),
  }
}

// ─── Fastify adapter ────────────────────────────────────────────────────

/**
 * Create a Fastify route handler that delegates to the reactor center.
 *
 * Usage:
 *   import Fastify from 'fastify'
 *   const app = Fastify()
 *   app.all('/*', createFastifyHandler(center))
 */
export function createFastifyHandler(center: ReactorCenter) {
  return async (request: any, reply: any) => {
    const method = request.method
    const url = request.url
    const body = request.body
    const headers: Record<string, string> = {}
    for (const [k, v] of Object.entries(request.headers)) {
      if (typeof v === 'string') headers[k] = v
      else if (Array.isArray(v)) headers[k] = v.join(', ')
    }

    const event = buildRequestEvent(method, url, body, headers)
    const requestData = event.data

    const handled = await handleRequest(center, event, requestData, (status, hdrs, bodyStr) => {
      reply.code(status)
      for (const [k, v] of Object.entries(hdrs)) reply.header(k, v)
      reply.send(bodyStr)
    }, {
      onNotFound: () => { reply.code(404).send('Not found') },
    })

    if (!handled && !reply.sent) {
      reply.code(404).send('Not found')
    }
  }
}

// ─── Express adapter ────────────────────────────────────────────────────

/**
 * Create an Express middleware handler that delegates to the reactor center.
 *
 * Usage:
 *   import express from 'express'
 *   const app = express()
 *   app.all('*', createExpressHandler(center))
 */
export function createExpressHandler(center: ReactorCenter) {
  return async (req: any, res: any, next: any) => {
    const method = req.method
    const url = req.url
    const body = req.body
    const headers: Record<string, string> = {}
    for (const [k, v] of Object.entries(req.headers)) {
      if (typeof v === 'string') headers[k] = v
      else if (Array.isArray(v)) headers[k] = v.join(', ')
    }

    const event = buildRequestEvent(method, url, body, headers)
    const requestData = event.data

    try {
      const handled = await handleRequest(center, event, requestData, (status, hdrs, bodyStr) => {
        res.writeHead(status, hdrs)
        res.end(bodyStr)
      }, {
        onNotFound: () => { res.writeHead(404, { 'Content-Type': 'text/plain' }).end('Not found') },
      })

      if (!handled && !res.headersSent) {
        res.writeHead(404, { 'Content-Type': 'text/plain' }).end('Not found')
      }
    } catch (err) {
      next(err)
    }
  }
}
