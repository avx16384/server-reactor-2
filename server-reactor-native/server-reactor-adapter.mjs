import { createRequire } from 'node:module'
import { buildRequestEvent, handleRequest } from 'server-reactor-stdlib/http-adapter'

const require = createRequire(import.meta.url)

function loadNativeServer() {
  try {
    try {
      return require('../../../rust/crates/reactor-native-handler/reactor-native-handler.linux-x64-gnu.node').NativeServer
    } catch {}
    return require('../../../rust/crates/reactor-native-handler/index.js').NativeServer
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    throw new Error(`server-reactor-native-handler is not available: ${message}`)
  }
}

function parseBody(raw, contentType = '') {
  if (raw === undefined || raw === null || raw === '') return undefined
  if (contentType.includes('application/json')) {
    try { return JSON.parse(raw) } catch { return raw }
  }
  if (contentType.includes('application/x-www-form-urlencoded')) {
    const values = {}
    for (const [key, value] of new URLSearchParams(raw)) values[key] = value
    return values
  }
  try { return JSON.parse(raw) } catch { return raw }
}

function flattenHeaders(headers) {
  const flat = {}
  for (const [key, value] of Object.entries(headers || {})) {
    if (Array.isArray(value)) flat[key] = value.join(', ')
    else if (value !== undefined && value !== null) flat[key] = String(value)
  }
  return flat
}

function requestUrl(ctx) {
  const qs = new URLSearchParams(ctx.query || {}).toString()
  return qs ? `${ctx.path}?${qs}` : ctx.path
}

/**
 * Create a Rust HTTP server backed by a normal Server Reactor center.
 *
 * Correctness intentionally stays with the current server-reactor runtime:
 * hooks, sidecar handlers, Partial responders, ScriptVar, CSS mapping, and
 * client/server functions all use the same pipeline as the Node adapter. The
 * native side owns HTTP I/O and route dispatch for this compatibility layer.
 */
export function createReactorNativeHttpServer(center, options = {}) {
  const NativeServer = options.NativeServer || loadNativeServer()
  const server = new NativeServer()
  const routePatterns = options.routes || ['/', '/__rc/:handlerId', '/__island/:responderId']
  const defaultHeaders = options.defaultHeaders || {}

  const handler = async (ctx) => {
    try {
      let response = null
      const headers = flattenHeaders(ctx.headers)
      const body = parseBody(ctx.body, headers['content-type'] || headers['Content-Type'] || '')
      const event = buildRequestEvent(ctx.method, requestUrl(ctx), body, headers)
      event.data.params = ctx.params || {}

      const handled = await handleRequest(center, event, event.data, (status, hdrs, bodyText) => {
        const flatHeaders = flattenHeaders({ ...defaultHeaders, ...hdrs })
        const contentTypeKey = Object.keys(flatHeaders).find(key => key.toLowerCase() === 'content-type')
        const contentType = contentTypeKey ? flatHeaders[contentTypeKey] : undefined
        if (contentTypeKey) delete flatHeaders[contentTypeKey]
        response = {
          status,
          headers: flatHeaders,
          body: bodyText,
          contentType: contentType || 'text/html',
        }
      }, {
        defaultHeaders,
        onNotFound: () => {
          response = {
            status: 404,
            headers: {},
            body: 'Not Found',
            contentType: 'text/plain',
          }
        },
      })

      if (!handled && !response) {
        return { status: 404, headers: {}, body: 'Not Found', contentType: 'text/plain' }
      }
      return response || { status: 204, headers: {}, body: '', contentType: 'text/plain' }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      return {
        status: 500,
        headers: {},
        body: message,
        contentType: 'text/plain',
      }
    }
  }

  for (const route of routePatterns) {
    if (typeof server.registerAsync === 'function' && typeof server.respond === 'function') {
      server.registerAsync(route, (ctx) => {
        handler(ctx).then(
          (response) => server.respond(ctx.requestId, response || { status: 204, headers: {}, body: '', contentType: 'text/plain' }),
          (error) => server.respond(ctx.requestId, {
            status: 500,
            headers: {},
            body: error instanceof Error ? error.message : String(error),
            contentType: 'text/plain',
          }),
        )
      })
    } else {
      server.register(route, handler)
    }
  }

  return {
    server,
    listen(port) {
      server.listen(port)
      return port
    },
    close() {
      server.stop()
    },
  }
}
