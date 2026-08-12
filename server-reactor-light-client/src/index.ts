/**
 * server-reactor-light-client — browser runtime layer for server-reactor.
 *
 * The core `server-reactor` package provides mechanisms only (no browser
 * assumptions). This package provides the browser runtime layer:
 * `SIDECAR_RUNTIME_JS`, `getSidecarScript()`, `getClientFnScriptHtml()`,
 * `getClientRuntimeScripts()`, and the runtime-capability configuration
 * helpers. These helpers generate the inline `<script>` blocks that wire
 * `__rc()` sidecar calls, client/server function proxies, and client-value
 * bindings into a server-rendered HTML page.
 */

import {
  $static,
  HtmlEleWriter,
  CustomWriter,
  SeqWriter,
  setSidecarRuntimeJS,
  tryGetSidecarRegistry,
  type SidecarRegistry,
} from 'server-reactor'
import { SIDECAR_RUNTIME_JS } from './runtime.js'

setSidecarRuntimeJS(SIDECAR_RUNTIME_JS)

export { SIDECAR_RUNTIME_JS }

// ── Runtime capabilities ─────────────────────────────────────────────────

export interface ReactorClientRuntimeCapabilities {
  plugin?: boolean
  clientFunctions?: boolean
  serverFunctions?: boolean
  clientValues?: boolean
  sidecar?: boolean
  dynamicClientContext?: boolean
}

const globalRuntimeCapabilities: ReactorClientRuntimeCapabilities = {
  plugin: false,
}

export function configureReactorClientRuntime(capabilities: ReactorClientRuntimeCapabilities): void {
  Object.assign(globalRuntimeCapabilities, capabilities)
}

export function getReactorClientRuntimeCapabilities(): ReactorClientRuntimeCapabilities {
  return { ...globalRuntimeCapabilities }
}

// ── SidecarScript ─────────────────────────────────────────────────────────

/**
 * Static script component that injects the __rc() runtime into the page.
 * Must be included in any page that uses server event handlers.
 *
 * Lazy-initialized to avoid circular dependency with jsx-runtime.
 *
 * Usage:
 * ```tsx
 * <html>
 *   <head>{SidecarScript}</head>
 *   <body>
 *     <button onclick="__rc('h_0')">Click me</button>
 *   </body>
 * </html>
 * ```
 */
let _sidecarScript: any = null
export function getSidecarScript(): any {
  if (!_sidecarScript) {
    // Lazy import to avoid circular dependency
    const runtimeJs = SIDECAR_RUNTIME_JS
    _sidecarScript = $static('sidecar-runtime', () => {
      return new HtmlEleWriter('script', { dangerouslySetInnerHTML: { __html: runtimeJs } }, [])
    })
  }
  return _sidecarScript
}
/** @deprecated Use getSidecarScript() instead */
export const SidecarScript = new Proxy({}, { get: () => getSidecarScript() })

// ── ClientFunctionScript ──────────────────────────────────────────────────

/**
 * Generate the <script> block for all registered client functions.
 *
 * Call this after rendering to get the JS that defines all cf_N() functions.
 * Include it in the page alongside (or combined with) the SidecarScript.
 *
 * Usage:
 * ```tsx
 * const clientScript = getClientFnScriptHtml(centerId)
 * <html>
 *   <head>
 *     {SidecarScript}
 *     {clientScript}
 *   </head>
 * </html>
 * ```
 */
export function getClientFnScriptHtml(centerId: string): any {
  const registry: SidecarRegistry | undefined = tryGetSidecarRegistry(centerId)
  if (!registry) return null
  // Defer script generation to writer-tree execution time. Client functions
  // are registered inside island/Partial boundaries that render lazily; if we
  // build the script eagerly during JSX evaluation, functions registered by
  // deferred island content (cf_1, cf_2, …) are missing from the output.
  //
  // The writeFn MUST be synchronous: pages resolve through the sync fast path
  // (executeWriterAsync uses writer.execute() when no stream nodes exist), and
  // an async writeFn is silently dropped there (`customImpl.write` returns ''
  // for Promises), which leaves cf_N() undefined in the browser. Registration
  // is eager (extractEventHandlers registers during JSX evaluation, before the
  // tree writes), so reading the registry synchronously here is safe.
  return new CustomWriter(() => {
    const parts: string[] = []
    // Server function proxy (must come first — defines __serverCall + __server)
    if (registry.serverFnSize > 0) {
      const sfScript = registry.getServerFnScript()
      if (sfScript) parts.push(sfScript)
    }
    // Client function definitions
    if (registry.clientFnSize > 0) {
      const cfScript = registry.getClientFnScript()
      if (cfScript) parts.push(cfScript)
    }
    const clientValueScript = registry.getClientValueScript()
    if (clientValueScript) parts.push(clientValueScript)
    if (parts.length === 0) return ''
    return new HtmlEleWriter('script', { dangerouslySetInnerHTML: { __html: parts.join('') } }, [])
  })
}

export interface ClientRuntimeScriptOptions {
  sidecar?: boolean | 'auto'
  clientFunctions?: boolean | 'auto'
  plugin?: boolean
}

/**
 * Framework-owned client support injection. Pages/components declare behavior;
 * this helper emits only the runtime fragments required by the registered
 * sidecar capabilities. Missing plugin metadata means no-plugin mode.
 */
export function getClientRuntimeScripts(centerId: string, options: ClientRuntimeScriptOptions = {}): any {
  const registry: SidecarRegistry | undefined = tryGetSidecarRegistry(centerId)
  if (!registry) return null
  const caps = getReactorClientRuntimeCapabilities()
  const plugin = options.plugin ?? caps.plugin === true
  const sidecar = options.sidecar ?? 'auto'
  const clientFunctions = options.clientFunctions ?? 'auto'
  const needsSidecar = sidecar === true || (sidecar === 'auto' && (
    registry.size > 0
    || registry.serverFnSize > 0
    || registry.hasClientValues
  ))
  const needsClientFunctions = clientFunctions === true || (clientFunctions === 'auto' && (
    registry.clientFnSize > 0
    || registry.serverFnSize > 0
    || registry.hasClientValues
  ))
  const nodes: any[] = []
  if (needsSidecar) nodes.push(getSidecarScript())
  if (needsClientFunctions) {
    const clientScript = getClientFnScriptHtml(centerId)
    if (clientScript) nodes.push(clientScript)
  }
  const metadata = `window.__SERVER_REACTOR_RUNTIME=${JSON.stringify({
    plugin,
    dynamicClientContext: !plugin && registry.clientFnSize > 0,
    clientFunctions: registry.clientFnSize > 0,
    serverFunctions: registry.serverFnSize > 0,
    clientValues: registry.hasClientValues,
    sidecar: needsSidecar,
  })};`
  nodes.push(new HtmlEleWriter('script', { dangerouslySetInnerHTML: { __html: metadata } }, []))
  if (nodes.length === 0) return null
  return nodes.length === 1 ? nodes[0] : new SeqWriter(nodes)
}
