/**
 * Runtime JS content tests for server-reactor-light-client.
 *
 * The browser runtime (`SIDECAR_RUNTIME_JS`) was moved here from the core
 * `server-reactor` package so the core remains browser-agnostic. These
 * tests verify the runtime string still contains every primitive the
 * framework relies on (partial refresh, WS transport, query patch, etc.).
 *
 * Moved from server-reactor-stdlib/test/island.test.tsx when the framework
 * was split into three layers (core / light-client / heavy-client).
 */

import { describe, it, expect } from 'vitest'
import { SidecarRegistry, executeWriterAsync } from 'server-reactor'
import { SIDECAR_RUNTIME_JS, getSidecarScript } from '../src/index.js'

describe('SIDECAR_RUNTIME_JS content', () => {
  it('SidecarRegistry.getRuntimeJS returns the light-client runtime after setSidecarRuntimeJS', () => {
    // Importing server-reactor-light-client (done above) calls
    // setSidecarRuntimeJS(SIDECAR_RUNTIME_JS) as a side effect. Verify the
    // registry sees the injected runtime.
    const registry = new SidecarRegistry('runtime-test')
    const js = registry.getRuntimeJS()
    expect(js).toBe(SIDECAR_RUNTIME_JS)
  })

  it('runtime JS includes partial refresh support', () => {
    const registry = new SidecarRegistry('runtime-content-test')
    const js = registry.getRuntimeJS()
    expect(js).toContain('__partial')
    expect(js).toContain('data-partial')
    expect(js).toContain('__html')
    expect(js).toContain('__full')
    expect(js).toContain('X-Reactor-Partial')
    expect(js).toContain('X-Reactor-Route')
    expect(js).toContain('WebSocket')
    expect(js).toContain('__rc_call')
    expect(js).toContain('__mode')
    expect(js).toContain('__merge')
    expect(js).toContain('__replace')
    expect(js).toContain('history.pushState')
    expect(js).toContain('popstate')
    expect(js).toContain('cloneNode(false)')
    expect(js).toContain('__rc_state')
    expect(js).toContain('partials:{}')
    expect(js).toContain('function __rc_changed')
    expect(js).toContain('function __rc_pick')
    expect(js).toContain('__rc_state.partials[k]=d.__partial')
    expect(js).toContain('__rc_node(__rc_state.lastPartial)?__rc_state.lastPartial:null')
    expect(js).not.toContain('__rc_last_partial')
  })

  it('runtime JS includes __rc.patch for query-param partial refresh', () => {
    const js = SIDECAR_RUNTIME_JS
    expect(js).toContain('__rc.patch=function')
    expect(js).toContain('history.pushState')
    expect(js).toContain('X-Reactor-Partial')
  })

  it('runtime JS includes client value binding helpers', () => {
    const js = SIDECAR_RUNTIME_JS
    expect(js).toContain('__rc_client_value_keys')
    expect(js).toContain('__rc_register_client_value_source')
    expect(js).toContain('__rc_apply_client_value_ref_node')
    expect(js).toContain('reactor:client-value-change')
  })

  it('runtime JS includes client-only filter and ref binding helpers', () => {
    // Moved from server-reactor/test/index.test.tsx — these assertions verify
    // browser runtime content that belongs to the light-client layer.
    const js = SIDECAR_RUNTIME_JS
    expect(js).toContain('if(k.clientOnly)continue')
    expect(js).toContain('__rc_client_value_ref')
    expect(js).toContain('__rc_bind_client_refs_when_ready')
  })
})

describe('getSidecarScript output', () => {
  it('sidecar runtime defaults to ws-fallback and only alerts for forced transports', async () => {
    // Moved from server-reactor/test/index.test.tsx — getSidecarScript() is
    // provided by the light-client layer (it injects SIDECAR_RUNTIME_JS into
    // a <script> tag).
    const script = await executeWriterAsync(getSidecarScript())
    const html = script.html

    expect(html).toContain("c=c||window.__REACTOR_SIDECAR_TRANSPORT||'ws-fallback'")
    expect(html).toContain("if(c==='http')return __rc_http(path,a,h,q)")
    expect(html).toContain("if(c==='ws')return __rc_ws_call(path,a,h)")
    expect(html).toContain("catch(function(){return __rc_http(path,a,h,q)})")
    expect(html).toContain("if(c==='ws'||c==='http')alert('server-reactor sidecar '+c+' error: '+(e&&e.message||e))")
    expect(html).toContain("if(!('WebSocket'in window))return Promise.reject(new Error('ws unavailable'))")
  })
})
