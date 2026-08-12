/**
 * server-reactor-mix-html-streaming — Blazor-like heavy client features
 * extracted from core server-reactor.
 *
 * Contains:
 * - useClientFunction / useServerCallableClientFunction (browser-side JS serialization)
 * - useClientFunctionConnection (server-to-client reverse call channel lease)
 * - TreeArray + TreeBuilder (O(log N) reactive patching)
 *
 * Core provides ClientFunction, the sidecar registry, and getCurrentContext
 * for extension packages to implement custom hooks.
 */

// Browser-side function hooks
export {
  useClientFunction,
  useServerCallableClientFunction,
  useClientFunctionConnection,
  type UseClientFunctionConnectionOptions,
} from './hooks.js'

// TreeArray — tree-structured reactive array for O(log N) patching
export { TreeArray, TreeBuilder, TreeBuilderOptions, TreeBuilderProxy, BatchDraft } from './treearray.js'

// DirectRenderer — writer-tree bypass for high-performance direct rendering
export { registerDirect, DirectWriter, type DirectContext, type DirectResult, type DirectRenderer } from './direct.js'
