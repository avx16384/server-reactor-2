/**
 * server-reactor-mix-html-streaming — DirectRenderer fast path.
 *
 * Extracted from core server-reactor. The DirectRenderer bypasses the writer
 * tree / hook pipeline for plain function renderers that return a raw response.
 *
 * Core provides the generic `center.registerInterceptor()` extension point;
 * this package builds the DirectRenderer + DirectWriter node on top of it.
 */

import type {
  Writer, WriterNode, WriterContext,
  AnyServerEvent, ReactorInstance, ReactorCenter,
  RequestEvent, WsRequestEvent,
} from 'server-reactor'
import { sym, RenderMode } from 'server-reactor'

// ── DirectRenderer types ────────────────────────────────────────────────

/** Context passed to a DirectRenderer — lightweight, no hooks or writer tree. */
export interface DirectContext {
  method: string
  path: string
  query: Record<string, string>
  headers: Record<string, string>
  params: Record<string, string>
  body?: any
}

/** Result from a DirectRenderer — plain response, no writer tree overhead. */
export interface DirectResult {
  status?: number
  headers?: Record<string, string>
  body: string
  json?: any
  contentType?: string
}

/** A plain function renderer — no writer tree, no hooks, no JSX. Maximum performance.
 *  Return null to signal "not handled" — the dispatch loop will skip this instance,
 *  allowing standard renderers to handle the event instead. */
export type DirectRenderer = (ctx: DirectContext) => DirectResult | null | Promise<DirectResult | null>

// ── DirectWriter ────────────────────────────────────────────────────────

/** Symbol for DirectWriter kind identification (uses core's global sym interning). */
const SYM_DIRECT = sym('direct')

/**
 * DirectWriter — wraps a DirectResult as a WriterNode.
 * Used by registerDirect() to fit direct renderers into the WriterNode[] pipeline.
 * Zero overhead: just stores the result; write()/execute() return the body directly.
 */
export class DirectWriter implements Writer {
  readonly kind = 'direct' as const
  get _kindSym() { return SYM_DIRECT }
  key?: string | number
  _dirty: boolean = true
  _templateFn: null = null
  impl = directWriterImpl
  constructor(public result: DirectResult) {}
  write(_ctx: WriterContext): string { return this.result.body }
  execute(_ctx: WriterContext): { html: string; json?: any } { return { html: this.result.body } }
}

const directWriterImpl = {
  kind: 'direct',
  write(node: WriterNode, _ctx: WriterContext): string { return (node as DirectWriter).result.body },
  execute(node: WriterNode, _ctx: WriterContext): { html: string; json?: any } {
    return { html: (node as DirectWriter).result.body }
  },
}

// ── registerDirect ──────────────────────────────────────────────────────

/**
 * Register a DirectRenderer on a ReactorCenter.
 *
 * Builds on top of core's `registerInterceptor()`: the interceptor extracts a
 * DirectContext from the event, calls the renderer, and wraps non-null results
 * in a DirectWriter node. Return null from the renderer to defer to standard
 * component dispatch.
 *
 * The instance's context is marked `isDirect = true` / `renderMode = Direct`
 * for introspection (e.g. useRendererInfo), matching the legacy core behavior.
 */
export function registerDirect(
  center: ReactorCenter,
  eventTypes: string[],
  renderer: DirectRenderer,
): ReactorInstance {
  const inst = center.registerInterceptor(eventTypes, (event: AnyServerEvent): WriterNode | Promise<WriterNode> | null => {
    let req: any
    if (event.type === 'request:http' || event.type === 'request:ws') {
      req = (event as RequestEvent | WsRequestEvent).data
    }
    const ctx: DirectContext = {
      method: req?.method ?? '',
      path: req?.path ?? '',
      query: req?.query ?? {},
      headers: req?.headers ?? {},
      params: req?.params ?? {},
      body: req?.body,
    }
    const result = renderer(ctx)
    if (result instanceof Promise) {
      return result.then(r => (r != null ? new DirectWriter(r) : null))
    }
    return result != null ? new DirectWriter(result) : null
  })
  inst.context.isDirect = true
  inst.context.renderMode = RenderMode.Direct
  return inst
}
