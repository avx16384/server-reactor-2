/**
 * zc-reactor-bridge — Bridges SAB zero-copy dispatch to ReactorCore rendering.
 *
 * Connects the SpiderMonkey ZC batch dispatch (__batchDispatch / readRequest / writeResponse)
 * to the ReactorCore component model. Routes are registered as component functions
 * that use hooks and return JSX writer trees.
 *
 * This module:
 * 1. Provides registerRoute() to register component functions per path
 * 2. Provides dispatchReactor() that sets up hook context, calls the component,
 *    executes the writer tree, and writes the response
 * 3. Overrides __batchDispatch for MaxIO batch mode
 */

declare const globalThis: any
declare function readRequest(): any
declare function writeResponse(response: { status: number; contentType: string; body: string; headers?: any }): void
declare function getReqBuf(): ArrayBuffer
declare function __hostReadReqAt(offset: number): any
declare function __hostWriteRespAt(offset: number, resp: any): number
declare function __hostSetRespLen(len: number): void
declare function __hostRegisterRoute(path: string, name: string): void

const RC = globalThis.ReactorCore?.default ?? globalThis.ReactorCore
if (!RC) throw new Error('reactor-core must be loaded before zc-reactor-bridge')

const { setCurrentContext, flushEffects, executeToString, executeWriterAsync } = RC

const hostReadRequest = globalThis.readRequest ?? globalThis.__hostReadReq
const hostWriteResponse = globalThis.writeResponse ?? globalThis.__hostWriteResp
const hostGetReqBuf = globalThis.getReqBuf ?? globalThis.__hostGetReqBuf
const hostGetRespBuf = globalThis.getRespBuf ?? globalThis.__hostGetRespBuf

if (!hostReadRequest) throw new Error('SpiderMonkey host readRequest bridge is missing')
if (!hostWriteResponse) throw new Error('SpiderMonkey host writeResponse bridge is missing')
if (!hostGetReqBuf) throw new Error('SpiderMonkey host getReqBuf bridge is missing')
if (!hostGetRespBuf) throw new Error('SpiderMonkey host getRespBuf bridge is missing')

globalThis.readRequest = hostReadRequest
globalThis.writeResponse = hostWriteResponse
globalThis.getReqBuf = hostGetReqBuf
globalThis.getRespBuf = hostGetRespBuf

// ── Route Registry ──────────────────────────────────────────────────────

interface RouteEntry {
  path: string
  component: (props: any) => any
  isHtml: boolean
}

const routes: RouteEntry[] = []

function registerRoute(path: string, component: (props: any) => any, isHtml = false) {
  routes.push({ path, component, isHtml })
  __hostRegisterRoute(path, component.name || 'anon')
}

function registerHtmlRoute(path: string, component: (props: any) => any) {
  registerRoute(path, component, true)
}

// ── Dispatch: Component → Response ────────────────────────────────────────

function writeOutput(output: any, isHtml: boolean) {
  let contentType = isHtml ? 'text/html; charset=utf-8' : 'application/json'
  let body: string
  if (typeof output === 'object' && output.json !== undefined) {
    body = JSON.stringify(output.json)
    contentType = 'application/json'
  } else {
    body = String(output)
  }
  hostWriteResponse({ status: 200, contentType, body, headers: {} })
}

function dispatchComponent(component: (props: any) => any, isHtml: boolean, request = hostReadRequest()) {
  const ctx = {
    event: { type: 'request:http', timestamp: Date.now(), source: 'zc', data: request },
    hookIndex: 0,
    stateSlots: [],
    effects: [],
    cleanups: [],
    memos: new Map(),
    refs: new Map(),
    providers: [],
    dirty: false,
  }
  setCurrentContext(ctx)
  try {
    const writer = component({ request })
    const output = writer && typeof writer === 'object' && writer.json !== undefined ? writer : executeToString(writer)
    flushEffects(ctx)
    writeOutput(output, isHtml)
  } finally {
    setCurrentContext(null)
  }
}

async function dispatchComponentAsync(component: (props: any) => any, isHtml: boolean, request = hostReadRequest()) {
  const ctx = {
    event: { type: 'request:http', timestamp: Date.now(), source: 'zc', data: request },
    hookIndex: 0,
    stateSlots: [],
    effects: [],
    cleanups: [],
    memos: new Map(),
    refs: new Map(),
    providers: [],
    dirty: false,
  }
  setCurrentContext(ctx)
  try {
    const writer = await component({ request })
    const output = writer && typeof writer === 'object' && writer.json !== undefined ? writer : executeToString(writer)
    flushEffects(ctx)
    writeOutput(output, isHtml)
  } finally {
    setCurrentContext(null)
  }
}

function dispatchReactor(request: any, isHtml: boolean) {
  const route = routes.find(r => r.path === request.path || matchPath(r.path, request.path, request))
  if (!route) {
    hostWriteResponse({ status: 404, contentType: 'application/json', body: JSON.stringify({ error: 'Not found' }), headers: {} })
    return
  }
  dispatchComponent(route.component, isHtml, request)
}

function matchPath(pattern: string, path: string, request: any): boolean {
  if (pattern === path) return true
  const patParts = pattern.split('/').filter(Boolean)
  const pathParts = path.split('/').filter(Boolean)
  if (patParts.length !== pathParts.length) return false
  const params: Record<string, string> = {}
  for (let i = 0; i < patParts.length; i++) {
    if (patParts[i].startsWith(':')) {
      params[patParts[i].slice(1)] = pathParts[i]
    } else if (patParts[i] !== pathParts[i]) {
      return false
    }
  }
  request.params = params
  return true
}

// ── Batch Dispatch Override ──────────────────────────────────────────────

let _batchReqDv: DataView | null = null
let _batchReqView8: Uint8Array | null = null
let _batchRespDv: DataView | null = null

function reactorBatchDispatch() {
  const reqBuf = hostGetReqBuf()
  const respBuf = hostGetRespBuf()

  if (!_batchReqDv || _batchReqDv!.buffer !== reqBuf) {
    _batchReqDv = new DataView(reqBuf)
    _batchReqView8 = new Uint8Array(reqBuf)
  }
  if (!_batchRespDv || _batchRespDv!.buffer !== respBuf) {
    _batchRespDv = new DataView(respBuf)
  }

  const reqDv = _batchReqDv!
  const respDv = _batchRespDv!

  const count = reqDv.getUint32(0, true)
  const totalBytes = reqDv.getUint32(4, true)

  // Phase 1: Extract entry metadata
  const entryMeta: Array<{ fnName: string; reqDataOff: number }> = []
  let reqP = 8
  for (let i = 0; i < count; i++) {
    if (reqP + 4 > 8 + totalBytes) break
    const entryLen = reqDv.getUint32(reqP, true)
    const entryStart = reqP + 4
    const fnLen = reqDv.getUint8(entryStart)
    let fnName = ''
    const fnOff = entryStart + 1
    for (let j = 0; j < fnLen; j++) fnName += String.fromCharCode(_batchReqView8![fnOff + j])
    const reqDataOff = fnOff + fnLen
    entryMeta.push({ fnName, reqDataOff })
    reqP = entryStart + entryLen
  }

  // Phase 2: Process each entry through ReactorCore
  let rp = 8
  let processed = 0

  for (let i = 0; i < entryMeta.length; i++) {
    const meta = entryMeta[i]
    const reqObj = __hostReadReqAt(meta.reqDataOff)

    const ctx = {
      event: { type: 'request:http', timestamp: Date.now(), source: 'zc-batch', data: reqObj },
      hookIndex: 0,
      stateSlots: [],
      effects: [],
      cleanups: [],
      memos: new Map(),
      refs: new Map(),
      providers: [],
      dirty: false,
    }
    setCurrentContext(ctx)

    try {
      const route = routes.find(r => r.path === reqObj.path || matchPath(r.path, reqObj.path, reqObj))
      if (route) {
        const writer = route.component({ request: reqObj })
        const output = writer && typeof writer === 'object' && writer.json !== undefined ? writer : executeToString(writer)
        flushEffects(ctx)

        let contentType = route.isHtml ? 'text/html; charset=utf-8' : 'application/json'
        let body: string
        if (typeof output === 'object' && output.json !== undefined) {
          body = JSON.stringify(output.json)
          contentType = 'application/json'
        } else {
          body = String(output)
        }

        const currentRp = rp + 4
        const written = __hostWriteRespAt(currentRp, {
          status: 200,
          contentType,
          body,
          headers: {},
        })
        respDv.setUint32(rp, written, true)
        rp += 4 + written
        processed++
      }
    } finally {
      setCurrentContext(null)
    }
  }

  respDv.setUint32(0, processed, true)
  respDv.setUint32(4, rp - 8, true)
  __hostSetRespLen(rp)
}

// ── Exports ──────────────────────────────────────────────────────────────

const bridge = {
  registerRoute,
  registerHtmlRoute,
  dispatchComponent,
  dispatchComponentAsync,
  dispatchReactor,
  reactorBatchDispatch,
  routes,
}

globalThis.ZcReactorBridge = bridge

console.log('zc-reactor-bridge loaded — ReactorCore + SAB zero-copy dispatch')

export {
  registerRoute,
  registerHtmlRoute,
  dispatchComponent,
  dispatchComponentAsync,
  dispatchReactor,
  reactorBatchDispatch,
  routes,
}

export default bridge
