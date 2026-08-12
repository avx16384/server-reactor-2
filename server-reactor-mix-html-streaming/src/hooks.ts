/**
 * server-reactor-mix-html-streaming — browser-side function hooks.
 *
 * Extracted from core server-reactor. These hooks serialize function bodies
 * to JavaScript that runs directly in the browser (heavy client mode), and
 * lease server-to-client channels for reverse calls.
 *
 * Core provides ClientFunction, the sidecar registry, and the HookContext
 * type. This package provides the hook-layer ergonomics on top of them.
 */

import type { HookContext } from 'server-reactor'
import {
  getCurrentContext,
  ClientFunction,
  type ClientFunctionCallRequest,
  type ClientFunctionConnection,
  type ISidecarTransportPolicy,
} from 'server-reactor'

/** Shallow dependency-array equality (mirrors core's internal depsEqual). */
function depsEqual(a: any[], b: any[]): boolean {
  if (a.length !== b.length) return false
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false
  }
  return true
}

/** Advance the hook slot index and return the current context + slot.
 *  Mirrors core's internal nextSlot(), using only the public getCurrentContext(). */
function nextSlot(): { index: number; context: HookContext } {
  const context = getCurrentContext()
  if (!context) throw new Error('Hooks can only be called inside a reactor component')
  const index = context.hookIndex
  context.hookIndex++
  while (context.stateSlots.length <= index) context.stateSlots.push(undefined)
  return { index, context }
}

/**
 * Create a client-side function that runs in the browser.
 *
 * Unlike `useAction` / `__rc()` which round-trips to the server,
 * `useClientFunction` serializes the function body to JavaScript
 * that runs directly in the browser. No server callback needed.
 *
 * The function body is extracted via `fn.toString()` and emitted
 * as a `<script>` block. Use `__deps.xxx` to reference captured
 * server-side values — they're serialized as JSON and injected
 * into the generated script.
 *
 * When no explicit deps are supplied, the hook automatically infers
 * simple client-value-ref bindings from the current component's
 * registered refs via `ClientFunction.inferDepsFromClientValueRefs`.
 *
 * **Security warning**: The function body and deps are visible in
 * the HTML source. Never put secrets, API keys, or auth tokens here.
 * Use `useAction` for server-side logic.
 *
 * @param fn - Function whose body runs in the browser. Use `__deps.xxx` for deps.
 * @param deps - Object of values to inject. Serialized as JSON.
 * @returns A `ClientFunction` marker that the JSX runtime detects.
 */
export function useClientFunction(
  fn: (...args: any[]) => any,
  deps: Record<string, any> = {},
): ClientFunction {
  const { index, context } = nextSlot()
  const key = `clientfn_${index}`
  const resolvedDeps = Object.keys(deps).length === 0
    ? ClientFunction.inferDepsFromClientValueRefs(fn, context.clientValueRefs?.map(entry => entry.ref) || [], context.componentSource)
    : deps

  // Check if we already have a ClientFunction for this slot
  const prev = context.memos.get(key) as { value: ClientFunction; deps: any[] } | undefined

  if (prev && depsEqual(prev.deps, Object.values(resolvedDeps))) {
    // Same deps → update the function body in-place, reuse the ID
    if (context.sidecar && prev.value.__clientId) {
      const next = new ClientFunction(fn, resolvedDeps, { serverCallable: prev.value.__serverCallable })
      context.sidecar.updateClientFn(prev.value.__clientId, next.browserBody, next.depsJson, next.isAsync, { serverCallable: prev.value.__serverCallable })
    }
    return prev.value
  }

  // New or deps changed → create a new ClientFunction
  const cf = new ClientFunction(fn, resolvedDeps)

  // Register in sidecar if available
  if (context.sidecar) {
    const clientId = context.sidecar.registerClientFn(cf.browserBody, cf.depsJson, cf.isAsync, { serverCallable: cf.__serverCallable })
    cf.__clientId = clientId
  }

  context.memos.set(key, { value: cf, deps: Object.values(resolvedDeps) })
  return cf
}

/**
 * Create a client function that explicitly allows server-to-client reverse
 * calls after it is mounted through `useClientFunctionConnection`.
 */
export function useServerCallableClientFunction(
  fn: (...args: any[]) => any,
  deps: Record<string, any> = {},
): ClientFunction {
  const { index, context } = nextSlot()
  const key = `server_callable_clientfn_${index}`
  const prev = context.memos.get(key) as { value: ClientFunction; deps: any[] } | undefined

  if (prev && depsEqual(prev.deps, Object.values(deps))) {
    if (context.sidecar && prev.value.__clientId) {
      const next = new ClientFunction(fn, deps, { serverCallable: true })
      context.sidecar.updateClientFn(prev.value.__clientId, next.browserBody, next.depsJson, next.isAsync, { serverCallable: true })
    }
    return prev.value
  }

  const cf = new ClientFunction(fn, deps, { serverCallable: true })
  if (context.sidecar) {
    cf.__clientId = context.sidecar.registerClientFn(cf.browserBody, cf.depsJson, cf.isAsync, { serverCallable: true })
  }
  context.memos.set(key, { value: cf, deps: Object.values(deps) })
  return cf
}

export interface UseClientFunctionConnectionOptions extends ISidecarTransportPolicy {
  invoke?: (request: ClientFunctionCallRequest) => any | Promise<any>
  meta?: Record<string, unknown>
}

/**
 * Mount a component-scoped client function connection.
 *
 * `useClientFunction` defines the browser function. This hook leases the live
 * server-to-client channel for the current component lifetime, so server code
 * can call it while the component is mounted and gets a hard error after
 * unmount cleanup releases the connection.
 */
export function useClientFunctionConnection(
  componentId: string,
  clientFunction: ClientFunction,
  options: UseClientFunctionConnectionOptions = {},
): ClientFunctionConnection {
  const { index, context } = nextSlot()
  const key = `clientfn_connection_${index}`
  const registry = context.sidecar
  if (!registry) throw new Error('useClientFunctionConnection requires a sidecar registry')
  if (!clientFunction.__serverCallable) {
    throw new Error('useClientFunctionConnection requires a server-callable client function')
  }

  if (!clientFunction.__clientId) {
    clientFunction.__clientId = registry.registerClientFn(clientFunction.browserBody, clientFunction.depsJson, clientFunction.isAsync, { serverCallable: true })
  }

  const deps = [
    componentId,
    clientFunction.__clientId,
    options.channel ?? 'ws-fallback',
    JSON.stringify(options.meta ?? {}),
  ]
  const prev = context.memos.get(key) as { value: ClientFunctionConnection; deps: any[] } | undefined

  if (prev && depsEqual(prev.deps, deps)) {
    prev.value.invoke = options.invoke
    prev.value.meta = options.meta
    return prev.value
  }

  if (prev) registry.unmountClientFunction(prev.value.id)

  const connection = registry.mountClientFunction({
    componentId,
    clientFnId: clientFunction.__clientId,
    channel: options.channel,
    invoke: options.invoke,
    meta: options.meta,
  })
  context.memos.set(key, { value: connection, deps })
  context.cleanups[index] = () => {
    registry.unmountClientFunction(connection.id)
    context.cleanups[index] = null
  }
  return connection
}
