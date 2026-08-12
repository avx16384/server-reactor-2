/**
 * Custom JSX runtime for server-reactor.
 *
 * 4 internal writer classes:
 *   <seq>      → SeqWriter (sequential execution)
 *   <text>     → TextWriter (escaped text content)
 *   <stream>   → StreamWriter (Node.js standard stream interface)
 *   <htmlele>  → HtmlEleWriter (HTML element with tag/props/children)
 *
 * Function components are wrapped by jsx() as DynamicWriter placeholders.
 * They execute during render so provider/session/request context is available.
 *
 * HTML tags decompose to <htmlele tag="div" props={...}>children</htmlele>
 * Dispatch, Route, Json, Template, File — all stdlib function components.
 */

import type {
  AnyServerEvent, HookContext, TransportType,
  Writer, WriterImpl, WriterNode, WriterContext, ReactorComponent, TemplateFn, ResponseInfo,
} from './types.js'
import {
  isSelfClosing, escapeHtml, renderAttrs, RenderMode,
} from './types.js'
import {
  sym, isSelfClosingSym,
  SYM_SEQ, SYM_TEXTWRITER, SYM_STREAMWRITER, SYM_HTMLELE,
  SYM_SESSION, SYM_PROVIDER, SYM_AUTOWIRE, SYM_STATIC, SYM_CUSTOM, SYM_EDGE, SYM_DYNAMIC, SYM_ISLAND,
  SYM_JSONOBJ, SYM_JSONPROP, SYM_JSONARR, SYM_JSONITEM, SYM_ENSURE_RESPONSE,
} from './sym.js'
import { getCurrentContext, setCurrentContext, flushEffects } from './hooks.js'
import { getSubSessionContext } from './session-registry.js'
import { extractEventHandlers, type SidecarRegistry } from './sidecar.js'

// ── Writer Classes ─────────────────────────────────────────────────────

// ── Shared Impl Singletons ───────────────────────────────────────────────
// Each writer kind has ONE shared impl that knows HOW to render.
// Placeholder nodes reference these via their `impl` field.


/** Shared empty slots array — avoids allocation for fully static template fns */
const _EMPTY_SLOTS: string[] = []

function ensureResponse(ctx: WriterContext): ResponseInfo {
  if (!ctx.response) ctx.response = { headers: {} }
  if (!ctx.response.headers) ctx.response.headers = {}
  return ctx.response
}

function applyResponseInfo(ctx: WriterContext, info: ResponseInfo): void {
  const res = ensureResponse(ctx)
  if (info.status !== undefined) res.status = info.status
  if (info.contentType !== undefined) res.contentType = info.contentType
  if (info.headers) {
    for (const [key, value] of Object.entries(info.headers)) {
      res.headers![key] = value
    }
  }
}

const seqImpl: WriterImpl = {
  kind: 'seq',
  write(node: WriterNode, ctx: WriterContext): string {
    const s = node as SeqWriter
    // L3: fully static — return pre-rendered string directly (zero overhead)
    if (s._staticHtml !== undefined) return s._staticHtml
    // L2: if template function exists, use it
    if (s._templateFn) {
      if (!s._dynamicSlots || s._dynamicSlots.length === 0) {
        // Fully static template — cache the result for L3
        const html = s._templateFn(_EMPTY_SLOTS)
        s._staticHtml = html
        return html
      }
      const slots: string[] = []
      for (const idx of s._dynamicSlots) {
        slots[idx] = s.children[idx].write(ctx)
      }
      return s._templateFn(slots)
    }
    // Fallback: no template function — build string directly
    const children = s.children
    if (children.length === 0) return ''
    if (children.length === 1) return children[0].write(ctx)
    let html = children[0].write(ctx)
    for (let i = 1; i < children.length; i++) html += children[i].write(ctx)
    return html
  },
  execute(node: WriterNode, ctx: WriterContext): { html: string; json?: any } {
    return { html: seqImpl.write(node, ctx) }
  },
}

const textImpl: WriterImpl = {
  kind: 'textwriter',
  write(node: WriterNode, _ctx: WriterContext): string {
    return escapeHtml((node as TextWriter).content)
  },
  execute(node: WriterNode, ctx: WriterContext): { html: string; json?: any } {
    return { html: textImpl.write(node, ctx) }
  },
}

const streamImpl: WriterImpl = {
  kind: 'streamwriter',
  write(node: WriterNode, _ctx: WriterContext): string {
    const sw = node as StreamWriter
    if (typeof sw.source === 'string') return sw.source
    if (Buffer.isBuffer(sw.source)) return sw.source.toString('utf-8')
    // Sync streams can be consumed in write() directly
    if (!sw._async) return sw.writeSync()
    // Async streams return empty — must go through resolveWriterAsync
    return ''
  },
  execute(node: WriterNode, ctx: WriterContext): { html: string; json?: any } {
    return { html: streamImpl.write(node, ctx) }
  },
}

// ── Writer Placeholder Classes ─────────────────────────────────────────
// These are lightweight data holders. Rendering is done by impl singletons.

/** SeqWriter — sequential writer. Executes children in order. */
export class SeqWriter implements Writer {
  readonly kind = 'seq' as const
  get _kindSym() { return SYM_SEQ }
  key?: string | number
  impl: WriterImpl = seqImpl
  /** L1: Whether this node changed vs previous dispatch */
  _dirty: boolean = true
  /** L2: Renderer-generated template function */
  _templateFn: TemplateFn | null = null
  /** Which children indices are dynamic (not merged into template) */
  _dynamicSlots: number[] | null = null
  /** Whether this subtree is fully cacheable */
  _cacheable: boolean | null = null
  /** L3: Pre-rendered string for fully static subtrees — zero overhead */
  _staticHtml: string | undefined = undefined
  constructor(public children: Writer[]) {
    this.children = children.filter(Boolean) as Writer[]
  }
  write(ctx: WriterContext): string { return this.impl.write(this, ctx) }
  execute(ctx: WriterContext): { html: string; json?: any } { return this.impl.execute(this, ctx) }
}

/** TextWriter — writes text content (HTML-escaped). */
export class TextWriter implements Writer {
  readonly kind = 'textwriter' as const
  get _kindSym() { return SYM_TEXTWRITER }
  key?: string | number
  impl: WriterImpl = textImpl
  _dirty: boolean = true
  _templateFn: TemplateFn | null = null
  constructor(public content: string) {}
  write(ctx: WriterContext): string { return this.impl.write(this, ctx) }
  execute(ctx: WriterContext): { html: string; json?: any } { return this.impl.execute(this, ctx) }
}

const staticImpl: WriterImpl = {
  kind: 'static',
  write(node: WriterNode, _ctx: WriterContext): string {
    return (node as StaticWriter).html
  },
  execute(node: WriterNode, ctx: WriterContext): { html: string; json?: any } {
    return { html: staticImpl.write(node, ctx) }
  },
}

/**
 * StaticWriter — a pre-rendered opaque string block.
 * The renderer NEVER traverses or reconciles this subtree.
 * It's always cacheable, never dirty after first render.
 * Treated as a binary blob — maximum cache efficiency.
 */
export class StaticWriter implements Writer {
  readonly kind = 'static' as const
  get _kindSym() { return SYM_STATIC }
  key?: string | number
  impl: WriterImpl = staticImpl
  _dirty: boolean = false
  _templateFn: TemplateFn | null = null
  /** The pre-rendered HTML string — set once, never recomputed */
  public html: string
  constructor(html: string) { this.html = html }
  write(_ctx: WriterContext): string { return this.html }
  execute(_ctx: WriterContext): { html: string; json?: any } { return { html: this.html } }
}

export type CustomSlotWrite = (value: any, ctx: WriterContext) => string | Promise<string>

export type CustomWrite = (
  children: any[],
  ctx: WriterContext,
  write: CustomSlotWrite,
) => string | WriterNode | Promise<string | WriterNode>

export function writeCustomSlot(value: any, ctx: WriterContext): string {
  if (value === null || value === undefined || value === false) return ''
  if (Array.isArray(value)) return value.map(item => writeCustomSlot(item, ctx)).join('')
  if (typeof value === 'string' || typeof value === 'number') return escapeHtml(String(value))
  if (typeof value === 'object' && typeof value.write === 'function') return (value as Writer).write(ctx)
  return ''
}

export async function writeCustomSlotAsync(value: any, ctx: WriterContext): Promise<string> {
  if (value === null || value === undefined || value === false) return ''
  if (Array.isArray(value)) {
    const parts: string[] = []
    for (const item of value) parts.push(await writeCustomSlotAsync(item, ctx))
    return parts.join('')
  }
  if (typeof value === 'string' || typeof value === 'number') return escapeHtml(String(value))
  if (typeof value === 'object' && typeof value.write === 'function') {
    const result = await resolveWriterAsync(value as WriterNode, ctx)
    return result.json !== undefined ? JSON.stringify(result.json) : result.html
  }
  return ''
}

export function writeCustomSlotMaybe(value: any, ctx: WriterContext): string | Promise<string> {
  return customSlotNeedsAsync(value) ? writeCustomSlotAsync(value, ctx) : writeCustomSlot(value, ctx)
}

function customSlotNeedsAsync(value: any): boolean {
  if (value === null || value === undefined || value === false) return false
  if (Array.isArray(value)) return value.some(customSlotNeedsAsync)
  return !!(value && typeof value === 'object' && typeof value.write === 'function' && _hasStream(value as WriterNode))
}

function rawScriptText(children: Writer[]): string {
  return children.map((child) => {
    if ((child as any)._kindSym === SYM_TEXTWRITER) return (child as TextWriter).content
    if ((child as any)._kindSym === SYM_STATIC) return (child as StaticWriter).html
    return ''
  }).join('')
}

function scopedScriptSource(scope: string, source: string): string {
  const scopeKey = JSON.stringify(scope)
  return `window[${scopeKey}]=(function(){var exports={};var module={exports:exports};var result=(function(exports,module){${source}\n}).call(exports,exports,module);return result===undefined?module.exports:result;})();`
}

function normalizeCustomWriteResult(value: string | WriterNode, ctx: WriterContext): string {
  return typeof value === 'string' ? value : writeCustomSlot(value, ctx)
}

async function normalizeCustomWriteResultAsync(value: string | WriterNode, ctx: WriterContext): Promise<string> {
  return typeof value === 'string' ? value : writeCustomSlotAsync(value, ctx)
}

const customImpl: WriterImpl = {
  kind: 'custom',
  write(node: WriterNode, ctx: WriterContext): string {
    const custom = node as CustomWriter
    const value = custom.writeFn(custom.children, ctx, writeCustomSlot)
    if (value instanceof Promise) return ''
    return normalizeCustomWriteResult(value, ctx)
  },
  execute(node: WriterNode, ctx: WriterContext): { html: string; json?: any } {
    return { html: customImpl.write(node, ctx) }
  },
}

/**
 * CustomWriter — user supplied writer behavior.
 * <custom write={(children, ctx, write) => ...}>{children}</custom>
 */
export class CustomWriter implements Writer {
  readonly kind = 'custom' as const
  get _kindSym() { return SYM_CUSTOM }
  key?: string | number
  impl: WriterImpl = customImpl
  _dirty: boolean = true
  _templateFn: TemplateFn | null = null
  /** Captured sidecar registry from creation-time HookContext (for deferred child writers) */
  _sidecar: SidecarRegistry | undefined
  /** Captured partialUrl from creation-time HookContext */
  _partialUrl: string | undefined
  /** Captured center id from creation-time HookContext */
  _centerId: string | undefined
  /** Captured render mode from creation-time HookContext */
  _renderMode: RenderMode | undefined
  /** Captured direct-mode flag from creation-time HookContext */
  _isDirect: boolean | undefined
  /** Captured HookContext from creation time, so deferred custom writers keep request/hooks alive */
  _context: HookContext | undefined
  /** Event snapshot from creation time; the owning context clears event after dispatch */
  _event: AnyServerEvent | null | undefined
  /** Transport snapshot from creation time */
  _transport: TransportType | undefined
  constructor(
    public writeFn: CustomWrite,
    public children: any[] = [],
    public _async: boolean = true,
  ) {
    const ctx = getCurrentContext()
    if (ctx) {
      this._context = ctx
      this._event = ctx.event
      this._transport = ctx.transport
      this._sidecar = ctx.sidecar
      this._partialUrl = ctx.partialUrl
      this._centerId = ctx.centerId
      this._renderMode = ctx.renderMode
      this._isDirect = ctx.isDirect
    }
  }
  write(ctx: WriterContext): string { return this.impl.write(this, ctx) }
  execute(ctx: WriterContext): { html: string; json?: any } { return this.impl.execute(this, ctx) }
  async executeAsync(ctx: WriterContext): Promise<{ html: string; json?: any }> {
    const value = await this.writeFn(this.children, ctx, writeCustomSlotMaybe)
    return { html: await normalizeCustomWriteResultAsync(value, ctx) }
  }
}

const edgeImpl: WriterImpl = {
  kind: 'edge',
  write(node: WriterNode, ctx: WriterContext): string {
    const edge = node as EdgeWriter
    // Independent reconciliation: reconcile child against our own prev tree
    if (edge._prevChild) {
      reconcileWriter(edge.child, edge._prevChild)
    }
    // Build merged cache for child if dirty
    if (!edge._cacheBuilt || edge.child._dirty !== false) {
      buildMergedCache(edge.child, ctx)
      edge._cacheBuilt = true
    }
    // Rebuild dirty cache
    if (edge.child._dirty) {
      rebuildDirtyCache(edge.child, ctx)
    }
    const html = edge.child.write(ctx)
    // Save child as prev for next reconciliation
    edge._prevChild = edge.child
    edge._dirty = false
    return html
  },
  execute(node: WriterNode, ctx: WriterContext): { html: string; json?: any } {
    return { html: edgeImpl.write(node, ctx) }
  },
}

/**
 * EdgeWriter — an independent reconciliation and caching boundary.
 *
 * <edge key="unique-key">subtree</edge>
 *
 * The renderer treats the edge as a single opaque node from the parent's
 * perspective — the parent never traverses or reconciles inside it.
 * The edge maintains its own previous tree and performs independent
 * L1 reconciliation + L2 template caching on its child subtree.
 *
 * The `key` is critical: same key = reuse internal cache across dispatches;
 * different key = destroy the old edge and rebuild from scratch.
 *
 * Use sparingly — edges are expensive to create. Best for:
 * - Large subtrees that change independently from the parent
 * - Subtrees rendered by different components that need isolated caching
 * - Boundaries where you want to limit reconciliation scope
 */
export class EdgeWriter implements Writer {
  readonly kind = 'edge' as const
  get _kindSym() { return SYM_EDGE }
  key?: string | number
  impl: WriterImpl = edgeImpl
  _dirty: boolean = true
  _templateFn: TemplateFn | null = null
  /** Whether the child's merged cache has been built */
  _cacheBuilt: boolean = false
  /** Previous child tree for independent reconciliation */
  _prevChild: Writer | null = null
  constructor(
    public child: Writer,
    edgeKey: string | number,
  ) {
    this.key = edgeKey
  }
  write(ctx: WriterContext): string { return this.impl.write(this, ctx) }
  execute(ctx: WriterContext): { html: string; json?: any } { return this.impl.execute(this, ctx) }
}

/**
 * static(() => writerNode) — pure static cache block.
 * Renders the thunk ONCE, caches the result as an opaque string.
 * The renderer treats it as a binary blob — no subtree traversal, no reconciliation.
 * Perfect for <style>, headers, footers, navigation, or any subtree that never changes.
 *
 * Usage:
 *   $static(() => <style>{`body { ... }`}</style>)
 *   $static('nav', () => <nav><a href="/">Home</a></nav>)
 */
let _staticFnCache = new WeakMap<Function, StaticWriter>()
const _staticKeyCache = new Map<string, StaticWriter>()

export function $static(thunk: () => WriterNode): StaticWriter
export function $static(key: string, thunk: () => WriterNode): StaticWriter
export function $static(keyOrThunk: string | (() => WriterNode), thunk?: () => WriterNode): StaticWriter {
  if (typeof keyOrThunk === 'string') {
    const key = keyOrThunk
    const fn = thunk!
    let cached = _staticKeyCache.get(key)
    if (cached) return cached
    cached = _renderStatic(fn)
    _staticKeyCache.set(key, cached)
    return cached
  }
  // No key — use WeakMap by function reference
  const fn = keyOrThunk
  let cached = _staticFnCache.get(fn)
  if (cached) return cached
  cached = _renderStatic(fn)
  _staticFnCache.set(fn, cached)
  return cached
}

function _renderStatic(fn: () => WriterNode): StaticWriter {
  const node = fn()
  if (node === null || node === false || node === undefined) return new StaticWriter('')
  const ctx: WriterContext = {}
  return new StaticWriter((node as Writer).write(ctx))
}

/** Static cache store — access from anywhere to store/retrieve binary blocks */
export const staticCache = {
  /** Get a cached static block by key, or render and cache it */
  get(key: string, thunk: () => WriterNode): StaticWriter {
    let cached = _staticKeyCache.get(key)
    if (cached) return cached
    cached = _renderStatic(thunk)
    _staticKeyCache.set(key, cached)
    return cached
  },
  /** Pre-set a static block (e.g. loaded from Redis, LRU, file, etc.) */
  set(key: string, html: string | StaticWriter): void {
    _staticKeyCache.set(key, typeof html === 'string' ? new StaticWriter(html) : html)
  },
  /** Check if a key exists */
  has(key: string): boolean { return _staticKeyCache.has(key) },
  /** Delete a cached block */
  delete(key: string): boolean { return _staticKeyCache.delete(key) },
  /** Clear all keyed cache entries */
  clear(): void { _staticKeyCache.clear() },
  /** Get raw HTML string for a key (for serialization to Redis, etc.) */
  getHtml(key: string): string | undefined {
    const s = _staticKeyCache.get(key)
    return s?.html
  },
  /** Number of cached entries */
  get size(): number { return _staticKeyCache.size },
}

/** StreamWriter — writes via StreamSource interface. No escaping.
 *  Sync streams (ISyncStreamSource) are consumed in write() directly.
 *  Async streams (IAsyncStreamSource) require resolveWriterAsync.
 */
export class StreamWriter implements Writer {
  readonly kind = 'streamwriter' as const
  get _kindSym() { return SYM_STREAMWRITER }
  key?: string | number
  impl: WriterImpl = streamImpl
  /** Whether this stream is cacheable.
   *  Priority: node's `cachable` prop > source object's `cachable` flag > false
   */
  _cacheable: boolean = false
  _dirty: boolean = true
  _templateFn: TemplateFn | null = null
  /** Whether this stream requires async resolution.
   *  Set by: <stream async> prop > source.async flag > auto-detect from source type
   */
  _async: boolean = false
  /** Source: string, Buffer, or StreamSource */
  public source: string | Buffer | import('./types.js').StreamSource
  constructor(source?: string | Buffer | import('./types.js').StreamSource, cachable?: boolean, async_?: boolean) {
    this.source = source ?? ''
    if (cachable !== undefined) {
      this._cacheable = !!cachable
    } else if (typeof source === 'object' && source !== null && !Buffer.isBuffer(source) && (source as any).cachable === true) {
      this._cacheable = true
    }
    // Determine async: explicit prop > source.async flag > auto-detect
    if (async_ !== undefined) {
      this._async = !!async_
    } else if (typeof source === 'object' && source !== null && !Buffer.isBuffer(source)) {
      if ((source as any).async === true) {
        this._async = true
      } else if ((source as any).async === false) {
        this._async = false
      } else if (typeof (source as any)[Symbol.asyncIterator] === 'function') {
        this._async = true // Legacy AsyncIterable without async flag
      }
    }
  }
  write(ctx: WriterContext): string { return this.impl.write(this, ctx) }
  execute(ctx: WriterContext): { html: string; json?: any } { return this.impl.execute(this, ctx) }
  /** Write sync stream content — only works for ISyncStreamSource */
  writeSync(): string {
    if (typeof this.source === 'string') return this.source
    if (Buffer.isBuffer(this.source)) return this.source.toString('utf-8')
    if (!this._async && typeof this.source === 'object' && this.source !== null) {
      const chunks: string[] = []
      const syncSrc = this.source as import('./types.js').ISyncStreamSource
      for (const chunk of syncSrc) {
        chunks.push(typeof chunk === 'string' ? chunk : chunk.toString('utf-8'))
      }
      return chunks.join('')
    }
    return '' // async streams can't be consumed synchronously
  }
  async writeAll(ctx: WriterContext): Promise<string> {
    if (typeof this.source === 'string') return this.source
    if (Buffer.isBuffer(this.source)) return this.source.toString('utf-8')
    if (!this._async) return this.writeSync()
    const chunks: string[] = []
    for await (const chunk of this.source as AsyncIterable<Buffer | string>) {
      chunks.push(typeof chunk === 'string' ? chunk : chunk.toString('utf-8'))
    }
    return chunks.join('')
  }
  async executeAsync(ctx: WriterContext): Promise<{ html: string; json?: any }> {
    const html = await this.writeAll(ctx)
    return { html }
  }
}

const htmlEleImpl: WriterImpl = {
  kind: 'htmlele',
  write(node: WriterNode, ctx: WriterContext): string {
    const el = node as HtmlEleWriter
    // L3: fully static — return pre-rendered string directly (zero overhead)
    if (el._staticHtml !== undefined) return el._staticHtml
    // L2: if template function exists, use it
    if (el._templateFn) {
      if (!el._dynamicSlots || el._dynamicSlots.length === 0) {
        // Fully static template — cache the result for L3
        const html = el._templateFn(_EMPTY_SLOTS)
        el._staticHtml = html
        return html
      }
      const slots: string[] = []
      for (const idx of el._dynamicSlots) {
        slots[idx] = el.children[idx].write(ctx)
      }
      return el._templateFn(slots)
    }
    const parts: string[] = []
    htmlEleImpl.writeHtmlTo!(node, ctx, parts)
    return parts.join('')
  },
  execute(node: WriterNode, ctx: WriterContext): { html: string; json?: any } {
    return { html: htmlEleImpl.write(node, ctx) }
  },
  writeHtmlTo(node: WriterNode, ctx: WriterContext, parts: string[]): void {
    const el = node as HtmlEleWriter
    const stack: Array<[HtmlEleWriter, 0 | 1 | 2, number]> = [[el, 0, 0]]
    while (stack.length > 0) {
      const top = stack[stack.length - 1]
      const [cur, phase, _ci] = top
      if (phase === 0) {
        refreshElementEventAttrs(cur, ctx)
        // Opening tag phase — check L2 template cache first
        if (cur._templateFn) {
          if (!cur._dynamicSlots || cur._dynamicSlots.length === 0) {
            parts.push(cur._templateFn(_EMPTY_SLOTS))
          } else {
            const slots: string[] = []
            for (const idx of cur._dynamicSlots) {
              slots[idx] = cur.children[idx].write(ctx)
            }
            parts.push(cur._templateFn(slots))
          }
          stack.pop()
          continue
        }
        const attrStr = cur._attrsFingerprint ?? renderAttrs(cur.attrs)
        const dhtml = cur.attrs?.dangerouslySetInnerHTML
        if (dhtml && dhtml.__html) {
          parts.push(`<${cur.tag}${attrStr}>`, dhtml.__html, `</${cur.tag}>`)
          stack.pop()
          continue
        }
        if (isSelfClosing(cur.tag)) {
          parts.push(`<${cur.tag}${attrStr} />`)
          stack.pop()
          continue
        }
        parts.push(`<${cur.tag}${attrStr}>`)
        // Use children directly — already filtered by HtmlEleWriter constructor
        if (cur.children.length === 0) {
          stack[stack.length - 1] = [cur, 2, 0]
        } else {
          stack[stack.length - 1] = [cur, 1, 0]
        }
      } else if (phase === 1) {
        const ci = _ci
        if (ci >= cur.children.length) {
          stack[stack.length - 1] = [cur, 2, ci]
          continue
        }
        const child = cur.children[ci]
        stack[stack.length - 1] = [cur, 1, ci + 1]
        const cks = (child as any)._kindSym
        if (cks === SYM_HTMLELE) {
          stack.push([child as HtmlEleWriter, 0, 0])
        } else if (cks === SYM_TEXTWRITER) {
          parts.push(escapeHtml((child as TextWriter).content))
        } else if (cks === SYM_STATIC) {
          parts.push((child as StaticWriter).html)
        } else if (cks === SYM_EDGE) {
          parts.push((child as EdgeWriter).write(ctx))
        } else if (cks === SYM_STREAMWRITER) {
          const sw = child as StreamWriter
          if (typeof sw.source === 'string') parts.push(sw.source)
          else if (Buffer.isBuffer(sw.source)) parts.push(sw.source.toString('utf-8'))
          else if (!sw._async) parts.push(sw.writeSync())
          else parts.push('') // async streams resolved in resolveWriterAsync
        } else if (cks === SYM_DYNAMIC) {
          // Dynamic components are resolved lazily — in sync write(), execute them
          const dw = child as DynamicWriter
          const result = dynamicImpl.execute(dw, ctx)
          parts.push(result.html)
        } else {
          parts.push((child as Writer).write(ctx))
        }
      } else {
        parts.push(`</${cur.tag}>`)
        stack.pop()
      }
    }
  },
}

/** HtmlEleWriter — HTML element with tag, props, children. */
export class HtmlEleWriter implements Writer {
  readonly kind = 'htmlele' as const
  get _kindSym() { return SYM_HTMLELE }
  key?: string | number
  impl: WriterImpl = htmlEleImpl
  _dirty: boolean = true
  _templateFn: TemplateFn | null = null
  /** Which children indices are dynamic (not merged into template) */
  _dynamicSlots: number[] | null = null
  _cacheable: boolean | null = null
  _attrsFingerprint: string | null = null
  /** L3: Pre-rendered string for fully static subtrees — zero overhead */
  _staticHtml: string | undefined = undefined
  /** Original attrs before on* handlers are lowered to __rc calls. */
  _sourceAttrs: Record<string, any> | null = null
  /** partialUrl used for the current lowered event attrs. */
  _eventPartialUrl: string | undefined = undefined
  constructor(
    public tag: string,
    public attrs: Record<string, any>,
    public children: Writer[],
  ) {
    this.children = children.filter(Boolean) as Writer[]
    // Pre-compute attrs fingerprint to avoid renderAttrs during reconciliation
    // Only compute for non-empty attrs (empty attrs → '' fingerprint)
    if (attrs && Object.keys(attrs).length > 0) {
      this._attrsFingerprint = null // lazy — computed on first need
    } else {
      this._attrsFingerprint = ''
    }
  }
  write(ctx: WriterContext): string { return this.impl.write(this, ctx) }
  execute(ctx: WriterContext): { html: string; json?: any } { return this.impl.execute(this, ctx) }
  /** Backward compat: flatten nested elements into parts array. */
  writeHtmlTo(ctx: WriterContext, parts: string[]): void {
    htmlEleImpl.writeHtmlTo!(this, ctx, parts)
  }
}

const sessionImpl: WriterImpl = {
  kind: 'session',
  write(node: WriterNode, ctx: WriterContext): string {
    const sess = node as SessionWriter
    const parentCtx = getCurrentContext()
    const subCtx = getSubSessionContext(sess.effectiveSessionId, parentCtx?.event ?? null, parentCtx?.sessionId)
    subCtx.providers = [...(parentCtx?.providers || [])]
    subCtx.sidecar = parentCtx?.sidecar ?? ctx.sidecar
    subCtx.centerId = parentCtx?.centerId ?? ctx.centerId
    subCtx.sessionId = sess.effectiveSessionId
    subCtx.renderMode = parentCtx?.renderMode ?? ctx.renderMode
    subCtx.isDirect = parentCtx?.isDirect ?? ctx.isDirect
    subCtx.transport = parentCtx?.transport
    subCtx.partialUrl = parentCtx?.partialUrl ?? ctx.partialUrl
    subCtx.response = parentCtx?.response ?? ensureResponse(ctx)
    const savedContext = getCurrentContext()
    setCurrentContext(subCtx)
    try {
      const html = sess.child.write(ctx)
      flushEffects(subCtx)
      return html
    } finally {
      setCurrentContext(savedContext)
    }
  },
  execute(node: WriterNode, ctx: WriterContext): { html: string; json?: any } {
    const sess = node as SessionWriter
    const parentCtx = getCurrentContext()
    const subCtx = getSubSessionContext(sess.effectiveSessionId, parentCtx?.event ?? null, parentCtx?.sessionId)
    subCtx.providers = [...(parentCtx?.providers || [])]
    subCtx.sidecar = parentCtx?.sidecar ?? ctx.sidecar
    subCtx.centerId = parentCtx?.centerId ?? ctx.centerId
    subCtx.sessionId = sess.effectiveSessionId
    subCtx.renderMode = parentCtx?.renderMode ?? ctx.renderMode
    subCtx.isDirect = parentCtx?.isDirect ?? ctx.isDirect
    subCtx.transport = parentCtx?.transport
    subCtx.partialUrl = parentCtx?.partialUrl ?? ctx.partialUrl
    subCtx.response = parentCtx?.response ?? ensureResponse(ctx)
    const savedContext = getCurrentContext()
    setCurrentContext(subCtx)
    try {
      const result = sess.child.execute(ctx)
      flushEffects(subCtx)
      return result
    } finally {
      setCurrentContext(savedContext)
    }
  },
}

/** SessionWriter — isolate state for a sub-component by session ID.
 *
 *  - `sessionId` (from `id` prop): the session that owns/defines this context.
 *  - `ref` (from `ref` prop): reference an existing session by ID, sharing its hook state.
 *    If both are set, `ref` takes precedence for context lookup.
 */
export class SessionWriter implements Writer {
  readonly kind = 'session' as const
  get _kindSym() { return SYM_SESSION }
  key?: string | number
  impl: WriterImpl = sessionImpl
  _dirty: boolean = true
  _templateFn: TemplateFn | null = null
  constructor(
    public sessionId: string,
    public child: Writer,
    public ref?: string,
  ) {}
  /** Effective session ID used for context lookup: ref overrides id. */
  get effectiveSessionId(): string { return this.ref || this.sessionId }
  write(ctx: WriterContext): string { return this.impl.write(this, ctx) }
  execute(ctx: WriterContext): { html: string; json?: any } { return this.impl.execute(this, ctx) }
}

function refreshElementEventAttrs(ele: HtmlEleWriter, ctx: WriterContext): void {
  if (!ele._sourceAttrs || !ctx.sidecar) return
  if (ele._eventPartialUrl === ctx.partialUrl) return
  const result = extractEventHandlers(ele._sourceAttrs, ctx.sidecar, ctx.partialUrl, getCurrentContext() || undefined)
  if (result.handlerIds.length > 0) {
    ele.attrs = result.attrs
    ele._attrsFingerprint = null
    ele._eventPartialUrl = ctx.partialUrl
  }
}

/** ProviderInfo — a provided value with metadata for lookup. */
export interface ProviderInfo {
  /** Unique identifier for this provider */
  id?: string
  /** Class/category for this provider (like React context displayName) */
  class?: string
  /** The provided value */
  value: any
}

const providerImpl: WriterImpl = {
  kind: 'provider',
  write(node: WriterNode, ctx: WriterContext): string {
    const prov = node as ProviderWriter
    const parentCtx = getCurrentContext()
    const childCtx = parentCtx || {
      event: null, hookIndex: 0, stateSlots: [], effects: [], cleanups: [],
      memos: new Map(), refs: new Map(), providers: [] as ProviderInfo[], dirty: false,
    } as import('./types.js').HookContext
    childCtx.providers = [...(childCtx.providers || []), prov.info]
    const savedContext = getCurrentContext()
    setCurrentContext(childCtx)
    try {
      return prov.child.write(ctx)
    } finally {
      childCtx.providers = childCtx.providers.slice(0, -1)
      if (parentCtx) setCurrentContext(savedContext)
    }
  },
  execute(node: WriterNode, ctx: WriterContext): { html: string; json?: any } {
    const prov = node as ProviderWriter
    const parentCtx = getCurrentContext()
    const childCtx = parentCtx || {
      event: null, hookIndex: 0, stateSlots: [], effects: [], cleanups: [],
      memos: new Map(), refs: new Map(), providers: [] as ProviderInfo[], dirty: false,
    } as import('./types.js').HookContext
    childCtx.providers = [...(childCtx.providers || []), prov.info]
    const savedContext = getCurrentContext()
    setCurrentContext(childCtx)
    try {
      return prov.child.execute(ctx)
    } finally {
      childCtx.providers = childCtx.providers.slice(0, -1)
      if (parentCtx) setCurrentContext(savedContext)
    }
  },
}

/** ProviderWriter — provides a value to the subtree (like React Context.Provider). */
export class ProviderWriter implements Writer {
  readonly kind = 'provider' as const
  get _kindSym() { return SYM_PROVIDER }
  key?: string | number
  impl: WriterImpl = providerImpl
  _dirty: boolean = true
  _templateFn: TemplateFn | null = null
  constructor(
    public info: ProviderInfo,
    public child: Writer,
  ) {}
  write(ctx: WriterContext): string { return this.impl.write(this, ctx) }
  execute(ctx: WriterContext): { html: string; json?: any } { return this.impl.execute(this, ctx) }
}

const autowireImpl: WriterImpl = {
  kind: 'autowire',
  write(node: WriterNode, ctx: WriterContext): string {
    const aw = node as AutowireWriter
    const hookCtx = getCurrentContext()
    const providers = hookCtx?.providers || []
    const matches = providers.filter(info => {
      if (typeof aw.filter === 'function') return aw.filter(info)
      const f = aw.filter as { id?: string; class?: string }
      if (f.id && info.id !== f.id) return false
      if (f.class && info.class !== f.class) return false
      return true
    })
    const injectedProps: Record<string, any> = {}
    if (matches.length === 1) {
      injectedProps.value = matches[0].value
      injectedProps.provider = matches[0]
    } else if (matches.length > 1) {
      injectedProps.values = matches.map(m => m.value)
      injectedProps.providers = matches
    }
    const result = aw.child(injectedProps)
    if (result === null || result === undefined || result === false) return ''
    return (result as Writer).write(ctx)
  },
  execute(node: WriterNode, ctx: WriterContext): { html: string; json?: any } {
    const aw = node as AutowireWriter
    const hookCtx = getCurrentContext()
    const providers = hookCtx?.providers || []
    const matches = providers.filter(info => {
      if (typeof aw.filter === 'function') return aw.filter(info)
      const f = aw.filter as { id?: string; class?: string }
      if (f.id && info.id !== f.id) return false
      if (f.class && info.class !== f.class) return false
      return true
    })
    const injectedProps: Record<string, any> = {}
    if (matches.length === 1) {
      injectedProps.value = matches[0].value
      injectedProps.provider = matches[0]
    } else if (matches.length > 1) {
      injectedProps.values = matches.map(m => m.value)
      injectedProps.providers = matches
    }
    const result = aw.child(injectedProps)
    if (result === null || result === undefined || result === false) return { html: '' }
    return (result as Writer).execute(ctx)
  },
}

/** AutowireWriter — injects matching providers as arguments to a function child. */
export class AutowireWriter implements Writer {
  readonly kind = 'autowire' as const
  get _kindSym() { return SYM_AUTOWIRE }
  key?: string | number
  impl: WriterImpl = autowireImpl
  _dirty: boolean = true
  constructor(
    public filter: { id?: string; class?: string } | ((info: ProviderInfo) => boolean),
    public child: ReactorComponent<any, any>,
  ) {}
  write(ctx: WriterContext): string { return this.impl.write(this, ctx) }
  execute(ctx: WriterContext): { html: string; json?: any } { return this.impl.execute(this, ctx) }
}

// ── DynamicWriter — lazy component loading at render time ──────────────
//
// <dynamic source={fromFile('./my-comp.js')} props={...} />
//
// The component JS is NOT loaded when the JSX tree is built.
// It's loaded only when the renderer calls write()/execute().
// If this writer is never reached during rendering, no require() happens.

export interface DynamicWriterOptions {
  /** Enable an internal tree reconcile/cache boundary for the component output. */
  treeCache?: boolean
}

function isExecutableWriterNode(node: WriterNode): node is Writer {
  return node !== null
    && node !== undefined
    && node !== false
    && typeof node === 'object'
    && typeof (node as any).execute === 'function'
}

function shouldUseDynamicTreeCache(dw: DynamicWriter, ctx: WriterContext): boolean {
  return dw._treeCache
    && dw._context?.isDirect !== true
    && ctx.isDirect !== true
    && ctx.renderMode !== RenderMode.Direct
}

function prepareDynamicChildCache(dw: DynamicWriter, writer: Writer, ctx: WriterContext): void {
  const prev = dw._prevChild
  const writerKind = (writer as any)._kindSym
  const prevKind = prev ? (prev as any)._kindSym : undefined

  if (prev && writerKind === prevKind) {
    reconcileWriter(writer, prev)
    if (writer._dirty) rebuildDirtyCache(writer, ctx)
  } else {
    buildMergedCache(writer, ctx)
  }

  dw._prevChild = writer
  dw._cacheBuilt = true
}

function executeDynamicChildSync(dw: DynamicWriter, child: WriterNode, ctx: WriterContext): { html: string; json?: any } {
  if (!shouldUseDynamicTreeCache(dw, ctx) || !isExecutableWriterNode(child)) {
    return executeWriter(child, ctx)
  }

  prepareDynamicChildCache(dw, child, ctx)
  return child.execute(ctx)
}

async function executeDynamicChildAsync(dw: DynamicWriter, child: WriterNode, ctx: WriterContext): Promise<{ html: string; json?: any }> {
  if (!shouldUseDynamicTreeCache(dw, ctx) || !isExecutableWriterNode(child)) {
    return resolveWriterAsync(child, ctx)
  }

  prepareDynamicChildCache(dw, child, ctx)
  return _hasStream(child) ? resolveWriterAsync(child, ctx) : child.execute(ctx)
}

const dynamicImpl: WriterImpl = {
  kind: 'dynamic',
  write(node: WriterNode, ctx: WriterContext): string {
    const result = dynamicImpl.execute(node, ctx)
    if (result.json !== undefined) return JSON.stringify(result.json)
    return result.html
  },
  execute(node: WriterNode, ctx: WriterContext): { html: string; json?: any } {
    const dw = node as DynamicWriter
    let comp = dw._loadedComp
    if (!comp) {
      const loaded = dw.source.load()
      if (loaded instanceof Promise) {
        // Return empty — must go through executeAsync
        return { html: '' }
      }
      comp = loaded
      dw._loadedComp = comp
    }
    // Execute the loaded component with props
    const savedContext = getCurrentContext()
    let activatedContext: HookContext | null = null
    let prevEvent: AnyServerEvent | null | undefined
    let prevTransport: TransportType | undefined
    let prevResponse: ResponseInfo | undefined
    let prevComponentSource: string | undefined
    if (!savedContext || (!savedContext.event && (dw._event || ctx.request))) {
      const tempContext: HookContext = savedContext ?? dw._context ?? {
        event: null,
        hookIndex: 0,
        stateSlots: [],
        effects: [],
        cleanups: [],
        memos: new Map(),
        refs: new Map(),
        providers: [],
        dirty: false,
        // Use captured sidecar from creation-time HookContext, or fall back to WriterContext
        sidecar: dw._sidecar ?? ctx.sidecar,
        partialUrl: dw._partialUrl ?? ctx.partialUrl,
        centerId: dw._centerId ?? ctx.centerId,
        renderMode: dw._renderMode ?? ctx.renderMode,
        isDirect: dw._isDirect ?? ctx.isDirect,
      }
      prevEvent = tempContext.event
      prevTransport = tempContext.transport
      prevResponse = tempContext.response
      tempContext.event = dw._event
        ?? (ctx.request ? { type: 'request:http', timestamp: Date.now(), source: 'dynamic', data: ctx.request } : null)
      tempContext.transport = dw._transport ?? (tempContext.event?.type === 'request:http' ? 'http' : tempContext.event?.type === 'request:ws' ? 'ws' : undefined)
      tempContext.sidecar = tempContext.sidecar ?? dw._sidecar ?? ctx.sidecar
      tempContext.partialUrl = tempContext.partialUrl ?? dw._partialUrl ?? ctx.partialUrl
      tempContext.centerId = tempContext.centerId ?? dw._centerId ?? ctx.centerId
      tempContext.renderMode = tempContext.renderMode ?? dw._renderMode ?? ctx.renderMode
      tempContext.isDirect = tempContext.isDirect ?? dw._isDirect ?? ctx.isDirect
      tempContext.response = ensureResponse(ctx)
      activatedContext = tempContext
      if (!savedContext) setCurrentContext(tempContext)
    }
    try {
      const activeContext = getCurrentContext()
      if (activeContext) {
        prevComponentSource = activeContext.componentSource
        activeContext.componentSource = comp.toString()
      }
      const maybePromise = comp(dw.props)
      if (!(maybePromise instanceof Promise)) {
        return executeDynamicChildSync(dw, maybePromise, ctx)
      }
      return { html: '' } // async — must use executeAsync
    } finally {
      if (activatedContext) {
        flushEffects(activatedContext)
      }
      if (activatedContext) {
        activatedContext.event = prevEvent ?? null
        activatedContext.transport = prevTransport
        activatedContext.response = prevResponse
      }
      const activeContext = getCurrentContext()
      if (activeContext) activeContext.componentSource = prevComponentSource
      if (!savedContext) setCurrentContext(savedContext)
    }
  },
}

export class DynamicWriter implements Writer {
  readonly kind = 'dynamic' as const
  get _kindSym() { return SYM_DYNAMIC }
  key?: string | number
  impl: WriterImpl = dynamicImpl
  _dirty: boolean = true
  _templateFn: TemplateFn | null = null
  /** Cached loaded component — avoids repeated require() */
  _loadedComp: ReactorComponent<any, any> | null = null
  /** If true, the component's returned writer tree gets its own reconcile/cache pass. */
  _treeCache: boolean = true
  /** Whether the internal child cache has been built at least once. */
  _cacheBuilt: boolean = false
  /** Previous rendered child tree for the internal tree-cache boundary. */
  _prevChild: Writer | null = null
  /** Captured sidecar registry from creation-time HookContext (for child components) */
  _sidecar: import('./sidecar.js').SidecarRegistry | undefined
  /** Captured partialUrl from creation-time HookContext */
  _partialUrl: string | undefined
  /** Captured center id from creation-time HookContext */
  _centerId: string | undefined
  /** Captured render mode from creation-time HookContext */
  _renderMode: RenderMode | undefined
  /** Captured direct-mode flag from creation-time HookContext */
  _isDirect: boolean | undefined
  /** Captured HookContext from creation time, so deferred components render in the owning reactor instance */
  _context: HookContext | undefined
  /** Event snapshot from creation time; the owning context clears event after dispatch */
  _event: AnyServerEvent | null | undefined
  /** Transport snapshot from creation time */
  _transport: TransportType | undefined
  constructor(
    public source: import('./types.js').ComponentSource,
    public props: Record<string, any>,
    options: DynamicWriterOptions = {},
  ) {
    // Capture the current HookContext at creation time so deferred function
    // components still run inside the owning reactor instance when rendered
    // after dispatch has already cleared the global current context.
    const ctx = getCurrentContext()
    this._treeCache = ctx?.isDirect === true ? false : options.treeCache ?? true
    if (ctx) {
      this._context = ctx
      this._event = ctx.event
      this._transport = ctx.transport
      this._sidecar = ctx.sidecar
      this._partialUrl = ctx.partialUrl
      this._centerId = ctx.centerId
      this._renderMode = ctx.renderMode
      this._isDirect = ctx.isDirect
    }
  }
  write(ctx: WriterContext): string { return this.impl.write(this, ctx) }
  execute(ctx: WriterContext): { html: string; json?: any } { return this.impl.execute(this, ctx) }
  /** Async execute — loads component lazily and resolves the writer tree */
  async executeAsync(ctx: WriterContext): Promise<{ html: string; json?: any }> {
    // Lazy load — cache the result
    let comp = this._loadedComp
    if (!comp) {
      const loaded = this.source.load()
      comp = loaded instanceof Promise ? await loaded : loaded
      this._loadedComp = comp
    }
    const savedContext = getCurrentContext()
    let activatedContext: HookContext | null = null
    let prevEvent: AnyServerEvent | null | undefined
    let prevTransport: TransportType | undefined
    let prevResponse: ResponseInfo | undefined
    let prevComponentSource: string | undefined
    if (!savedContext || (!savedContext.event && (this._event || ctx.request))) {
      const tempContext: HookContext = savedContext ?? this._context ?? {
        event: null,
        hookIndex: 0,
        stateSlots: [],
        effects: [],
        cleanups: [],
        memos: new Map(),
        refs: new Map(),
        providers: [],
        dirty: false,
        // Use captured sidecar from creation-time HookContext, or fall back to WriterContext
        sidecar: this._sidecar ?? ctx.sidecar,
        partialUrl: this._partialUrl ?? ctx.partialUrl,
        centerId: this._centerId ?? ctx.centerId,
        renderMode: this._renderMode ?? ctx.renderMode,
        isDirect: this._isDirect ?? ctx.isDirect,
      }
      prevEvent = tempContext.event
      prevTransport = tempContext.transport
      prevResponse = tempContext.response
      tempContext.event = this._event
        ?? (ctx.request ? { type: 'request:http', timestamp: Date.now(), source: 'dynamic', data: ctx.request } : null)
      tempContext.transport = this._transport ?? (tempContext.event?.type === 'request:http' ? 'http' : tempContext.event?.type === 'request:ws' ? 'ws' : undefined)
      tempContext.sidecar = tempContext.sidecar ?? this._sidecar ?? ctx.sidecar
      tempContext.partialUrl = tempContext.partialUrl ?? this._partialUrl ?? ctx.partialUrl
      tempContext.centerId = tempContext.centerId ?? this._centerId ?? ctx.centerId
      tempContext.renderMode = tempContext.renderMode ?? this._renderMode ?? ctx.renderMode
      tempContext.isDirect = tempContext.isDirect ?? this._isDirect ?? ctx.isDirect
      tempContext.response = ensureResponse(ctx)
      activatedContext = tempContext
      if (!savedContext) setCurrentContext(tempContext)
    }
    try {
      const activeContext = getCurrentContext()
      if (activeContext) {
        prevComponentSource = activeContext.componentSource
        activeContext.componentSource = comp.toString()
      }
      const maybePromise = comp(this.props)
      const writer = maybePromise instanceof Promise ? await maybePromise : maybePromise
      return await executeDynamicChildAsync(this, writer, ctx)
    } finally {
      if (activatedContext) {
        flushEffects(activatedContext)
      }
      if (activatedContext) {
        activatedContext.event = prevEvent ?? null
        activatedContext.transport = prevTransport
        activatedContext.response = prevResponse
      }
      const activeContext = getCurrentContext()
      if (activeContext) activeContext.componentSource = prevComponentSource
      if (!savedContext) setCurrentContext(savedContext)
    }
  }
}

function activateDynamicWriterContext(dw: DynamicWriter, ctx: WriterContext): (() => void) | null {
  const savedContext = getCurrentContext()
  if (savedContext) return null

  const tempContext: HookContext = dw._context ?? {
    event: null,
    hookIndex: 0,
    stateSlots: [],
    effects: [],
    cleanups: [],
    memos: new Map(),
    refs: new Map(),
    providers: [],
    dirty: false,
    sidecar: dw._sidecar ?? ctx.sidecar,
    partialUrl: dw._partialUrl ?? ctx.partialUrl,
    centerId: dw._centerId ?? ctx.centerId,
    renderMode: dw._renderMode ?? ctx.renderMode,
    isDirect: dw._isDirect ?? ctx.isDirect,
  }
  const prevEvent = tempContext.event
  const prevTransport = tempContext.transport
  const prevResponse = tempContext.response
  tempContext.event = dw._event
    ?? (ctx.request ? { type: 'request:http', timestamp: Date.now(), source: 'dynamic', data: ctx.request } : null)
  tempContext.transport = dw._transport ?? (tempContext.event?.type === 'request:http' ? 'http' : tempContext.event?.type === 'request:ws' ? 'ws' : undefined)
  tempContext.sidecar = tempContext.sidecar ?? dw._sidecar ?? ctx.sidecar
  tempContext.partialUrl = tempContext.partialUrl ?? dw._partialUrl ?? ctx.partialUrl
  tempContext.centerId = tempContext.centerId ?? dw._centerId ?? ctx.centerId
  tempContext.renderMode = tempContext.renderMode ?? dw._renderMode ?? ctx.renderMode
  tempContext.isDirect = tempContext.isDirect ?? dw._isDirect ?? ctx.isDirect
  tempContext.response = ensureResponse(ctx)
  setCurrentContext(tempContext)
  return () => {
    tempContext.event = prevEvent ?? null
    tempContext.transport = prevTransport
    tempContext.response = prevResponse
    setCurrentContext(savedContext)
  }
}

function resolveDynamicWriterSync(dw: DynamicWriter, ctx: WriterContext): WriterNode {
  let loaded = dw._loadedComp
  if (!loaded) {
    const maybeLoaded = dw.source.load()
    if (maybeLoaded instanceof Promise) return null
    loaded = maybeLoaded
    dw._loadedComp = loaded
  }
  const restore = activateDynamicWriterContext(dw, ctx)
  try {
    const result = loaded(dw.props)
    return result instanceof Promise ? null : result
  } finally {
    restore?.()
  }
}

async function resolveDynamicWriterAsync(dw: DynamicWriter, ctx: WriterContext): Promise<WriterNode> {
  let comp = dw._loadedComp
  if (!comp) {
    const loaded = dw.source.load()
    comp = loaded instanceof Promise ? await loaded : loaded
    dw._loadedComp = comp
  }
  const restore = activateDynamicWriterContext(dw, ctx)
  try {
    return await comp(dw.props)
  } finally {
    restore?.()
  }
}

function resolveJsonCarrierSync(child: Writer, ctx: WriterContext): WriterNode {
  if ((child as any)._kindSym === SYM_DYNAMIC) {
    return resolveDynamicWriterSync(child as DynamicWriter, ctx)
  }
  return child
}

async function resolveJsonCarrierAsync(child: Writer, ctx: WriterContext): Promise<WriterNode> {
  if ((child as any)._kindSym === SYM_DYNAMIC) {
    return resolveDynamicWriterAsync(child as DynamicWriter, ctx)
  }
  return child
}

async function writeJsonValueAsync(writer: Writer, ctx: WriterContext): Promise<string> {
  const result = await resolveWriterAsync(writer, ctx)
  return result.json !== undefined ? JSON.stringify(result.json) : result.html
}

async function writeJsonObjectAsync(node: JsonObjectWriter, ctx: WriterContext): Promise<string> {
  const parts: string[] = []
  for (const rawChild of node.children) {
    const child = await resolveJsonCarrierAsync(rawChild, ctx)
    if ((child as any)?._kindSym === SYM_JSONPROP) {
      const prop = child as PropWriter
      const val = prop.valueWriter
        ? await writeJsonValueAsync(prop.valueWriter, ctx)
        : JSON.stringify(prop.value)
      parts.push(`"${prop.name}":${val}`)
    }
  }
  return `{${parts.join(',')}}`
}

async function writeJsonArrayAsync(node: JsonArrayWriter, ctx: WriterContext): Promise<string> {
  const parts: string[] = []
  for (const rawChild of node.children) {
    const child = await resolveJsonCarrierAsync(rawChild, ctx)
    if ((child as any)?._kindSym === SYM_JSONITEM) {
      const item = child as JsonItemWriter
      const val = item.valueWriter
        ? await writeJsonValueAsync(item.valueWriter, ctx)
        : JSON.stringify(item.value)
      parts.push(val)
    }
  }
  return `[${parts.join(',')}]`
}


// ── IslandWriter ────────────────────────────────────────────────────────

/**
 * IslandWriter — internal tag for island partial refresh with optional shadow DOM.
 *
 * <island path="/chart" shadow>children</island>
 *
 * Renders as:
 * - Normal mode: <div data-island="/chart">children</div>
 * - Shadow mode: <div data-island="/chart"><template shadowrootmode="open">children</template></div>
 *
 * Registers a responder in the SidecarRegistry for independent URL access.
 * The render function re-evaluates children (like a component but without
 * a separate hook context — it shares the parent context).
 */
let islandAutoPathCounter = 0

export class IslandWriter implements Writer {
  readonly kind = 'island' as const
  get _kindSym() { return SYM_ISLAND }
  key?: string | number
  impl: WriterImpl = islandImpl
  _dirty: boolean = true
  _templateFn: TemplateFn | null = null
  /** The responder entry (set during resolution) */
  _entry: import('./sidecar.js').ResponderEntry | null = null
  /** Captured HookContext and slot offset for independent responder renders. */
  _context: HookContext | undefined
  _hookStartIndex: number = 0
  /** The island URL path */
  _path: string
  _autoPath: boolean
  constructor(
    public children: Writer[],
    path: string | undefined,
    public shadow: boolean = false,
    public ttl: number = 0,
    public partial: boolean = false,
    public refreshMode: 'replace' | 'patch' = 'replace',
    public onmerge?: any,
    public onreplace?: any,
  ) {
    this.children = children.filter(Boolean) as Writer[]
    this._autoPath = !path
    this._path = path ? (path.startsWith('/') ? path : '/' + path) : `/__partial/local/${islandAutoPathCounter++}`
  }
  write(ctx: WriterContext): string { return this.impl.write(this, ctx) }
  execute(ctx: WriterContext): { html: string; json?: any } { return this.impl.execute(this, ctx) }
}

function renderIslandResponder(island: IslandWriter): WriterNode {
  return new CustomWriter(async (children, ctx, write) => {
    const savedContext = getCurrentContext()
    const savedHookIndex = savedContext?.hookIndex
    const hookCtx = island._context
    const prevHookIndex = hookCtx?.hookIndex
    const prevPartialUrl = hookCtx?.partialUrl
    const prevEvent = hookCtx?.event
    const prevTransport = hookCtx?.transport
    const prevResponse = hookCtx?.response
    if (hookCtx) {
      const event = requestEventFromContext(ctx)
      if (event) {
        hookCtx.event = event
        hookCtx.transport = event.type === 'request:http' ? 'http' : event.type === 'request:ws' ? 'ws' : hookCtx.transport
        hookCtx.response = ensureResponse(ctx)
      }
      hookCtx.partialUrl = island._entry?.path ?? island._path
      setCurrentContext(hookCtx)
      hookCtx.hookIndex = island._hookStartIndex
    }
    try {
      const parts: string[] = []
      for (const child of children) parts.push(await write(child, ctx))
      return parts.join('')
    } finally {
      if (hookCtx) {
        hookCtx.hookIndex = prevHookIndex ?? hookCtx.hookIndex
        hookCtx.partialUrl = prevPartialUrl
        hookCtx.event = prevEvent ?? null
        hookCtx.transport = prevTransport
        hookCtx.response = prevResponse
      }
      setCurrentContext(savedContext)
      if (savedContext && savedHookIndex !== undefined) savedContext.hookIndex = savedHookIndex
    }
  }, island.children)
}

/**
 * Extract the component function from an island's children for getPathForComponent.
 *
 * Scans children for DynamicWriter instances. For function-component sources
 * (id starts with "fn_"), calling load() is safe — it just returns the function.
 * If the component has already been loaded (_loadedComp), use that directly.
 */
function _extractComponentFromIsland(island: IslandWriter): Function | undefined {
  for (const child of island.children) {
    if (child instanceof DynamicWriter) {
      const dw = child as DynamicWriter
      if (dw._loadedComp) return dw._loadedComp as Function
      const src = dw.source
      if (src && typeof src.id === 'string' && src.id.startsWith('fn_')) {
        try {
          const loaded = src.load()
          if (typeof loaded === 'function') return loaded as Function
        } catch { /* ignore load errors */ }
      }
    }
  }
  return undefined
}

const islandImpl: WriterImpl = {
  kind: 'island',
  write(node: WriterNode, ctx: WriterContext): string {
    const result = islandImpl.execute(node, ctx)
    return result.html
  },
  execute(node: WriterNode, ctx: WriterContext): { html: string; json?: any } {
    const island = node as IslandWriter
    const parts: string[] = []
    const hookCtx = getCurrentContext()
    const sidecar = hookCtx?.sidecar ?? ctx.sidecar
    let mergeId: string | undefined
    let replaceId: string | undefined
    if (sidecar) {
      mergeId = island.onmerge && typeof island.onmerge === 'object' && (island.onmerge as any).__clientFn === true
        ? ((island.onmerge as any).__clientId ?? sidecar.registerClientFn((island.onmerge as any).fnBody, (island.onmerge as any).depsJson, (island.onmerge as any).isAsync, { serverCallable: (island.onmerge as any).__serverCallable === true }))
        : undefined
      if (mergeId && !(island.onmerge as any).__clientId) (island.onmerge as any).__clientId = mergeId
      replaceId = island.onreplace && typeof island.onreplace === 'object' && (island.onreplace as any).__clientFn === true
        ? ((island.onreplace as any).__clientId ?? sidecar.registerClientFn((island.onreplace as any).fnBody, (island.onreplace as any).depsJson, (island.onreplace as any).isAsync, { serverCallable: (island.onreplace as any).__serverCallable === true }))
        : undefined
      if (replaceId && !(island.onreplace as any).__clientId) (island.onreplace as any).__clientId = replaceId
    }
    if (hookCtx) {
      island._context = hookCtx
      island._hookStartIndex = hookCtx.hookIndex
    }
    if (island._autoPath && sidecar && !island._entry && island._path.startsWith('/__partial/local/')) {
      island._path = sidecar.createAutoResponderPath(hookCtx?.centerId)
    }
    if (sidecar && !island._entry) {
      const render = () => renderIslandResponder(island)
      // Extract the component function from children for getPathForComponent lookup
      const component = _extractComponentFromIsland(island)
      const existing = sidecar.getResponderByPath(island._path)
      if (existing) {
        existing.render = render
        existing.ttl = island.ttl
        existing.parentId = hookCtx?.centerId ?? existing.parentId
        island._entry = existing
        if (component && !existing.component) {
          existing.component = component
          sidecar.registerComponentPath(component, island._path)
        }
      } else {
        island._entry = sidecar.registerResponder(island._path, {
          render,
          ttl: island.ttl,
          parentId: hookCtx?.centerId ?? '',
          mode: island.refreshMode,
          mergeId,
          replaceId,
          component,
        })
      }
    }
    if (island._entry) {
      island._entry.render = () => renderIslandResponder(island)
      island._entry.ttl = island.ttl
      island._entry.parentId = hookCtx?.centerId ?? island._entry.parentId
      island._entry.mode = island.refreshMode
      island._entry.mergeId = mergeId ?? island._entry.mergeId
      island._entry.replaceId = replaceId ?? island._entry.replaceId
      // After children render, _loadedComp may now be available — register if not yet set
      if (!island._entry.component) {
        const comp = _extractComponentFromIsland(island)
        if (comp) {
          island._entry.component = comp
          sidecar?.registerComponentPath(comp, island._entry.path)
        }
      }
    }
    if (sidecar && island._entry) {
      sidecar.heartbeat(island._entry.id)
    }

    // Render children
    const islandUrl = island._entry?.path ?? island._path
    const prevPartialUrl = hookCtx?.partialUrl
    if (hookCtx) hookCtx.partialUrl = islandUrl
    const childCtx = { ...ctx, sidecar, partialUrl: islandUrl }
    let childHtml = ''
    try {
      childHtml = island.children.map(c => c.write(childCtx)).join('')
    } finally {
      if (hookCtx) hookCtx.partialUrl = prevPartialUrl
    }

    const attr = island.partial ? 'data-partial' : 'data-island'

    if (island.shadow) {
      // Declarative Shadow DOM
      parts.push(`<div ${attr}="${islandUrl}"><template shadowrootmode="open">${childHtml}</template></div>`)
    } else {
      parts.push(`<div ${attr}="${islandUrl}">${childHtml}</div>`)
    }

    return { html: parts.join('') }
  },
}

// ── JSON Builder Writers ────────────────────────────────────────────────
// TSX-declarative structured data construction.
// <jsonobj> collects <prop>/<jsonprop> children → {"key":"val",...}
// <jsonarr> collects <jsonitem> children → ["val",...]

/** PropWriter — data carrier for a JSON object property. Produces no output on its own. */
export class PropWriter implements Writer {
  readonly kind = 'jsonprop' as const
  get _kindSym() { return SYM_JSONPROP }
  key?: string | number
  impl: WriterImpl = propImpl
  _dirty: boolean = true
  _templateFn: TemplateFn | null = null
  constructor(
    public name: string,
    public value: any,
    public valueWriter: Writer | null = null,
  ) {}
  write(ctx: WriterContext): string { return this.impl.write(this, ctx) }
  execute(ctx: WriterContext): { html: string; json?: any } { return this.impl.execute(this, ctx) }
}

const propImpl: WriterImpl = {
  kind: 'jsonprop',
  write(_node: WriterNode, _ctx: WriterContext): string { return '' },
  execute(node: WriterNode, ctx: WriterContext): { html: string; json?: any } {
    return { html: propImpl.write(node, ctx) }
  },
}

/** JsonItemWriter — data carrier for a JSON array item. Produces no output on its own. */
export class JsonItemWriter implements Writer {
  readonly kind = 'jsonitem' as const
  get _kindSym() { return SYM_JSONITEM }
  key?: string | number
  impl: WriterImpl = jsonItemImpl
  _dirty: boolean = true
  _templateFn: TemplateFn | null = null
  constructor(
    public value: any,
    public valueWriter: Writer | null = null,
  ) {}
  write(ctx: WriterContext): string { return this.impl.write(this, ctx) }
  execute(ctx: WriterContext): { html: string; json?: any } { return this.impl.execute(this, ctx) }
}

const jsonItemImpl: WriterImpl = {
  kind: 'jsonitem',
  write(_node: WriterNode, _ctx: WriterContext): string { return '' },
  execute(node: WriterNode, ctx: WriterContext): { html: string; json?: any } {
    return { html: jsonItemImpl.write(node, ctx) }
  },
}

/** JsonObjectWriter — collects PropWriter children and produces a JSON object string. */
export class JsonObjectWriter implements Writer {
  readonly kind = 'jsonobj' as const
  get _kindSym() { return SYM_JSONOBJ }
  key?: string | number
  impl: WriterImpl = jsonObjImpl
  _dirty: boolean = true
  _templateFn: TemplateFn | null = null
  constructor(public children: Writer[]) {
    this.children = children.filter(Boolean) as Writer[]
  }
  write(ctx: WriterContext): string { return this.impl.write(this, ctx) }
  execute(ctx: WriterContext): { html: string; json?: any } { return this.impl.execute(this, ctx) }
}

const jsonObjImpl: WriterImpl = {
  kind: 'jsonobj',
  write(node: WriterNode, ctx: WriterContext): string {
    const obj = node as JsonObjectWriter
    const parts: string[] = []
    for (const rawChild of obj.children) {
      const child = resolveJsonCarrierSync(rawChild, ctx)
      if ((child as any)?._kindSym === SYM_JSONPROP) {
        const prop = child as PropWriter
        const val = prop.valueWriter
          ? prop.valueWriter.write(ctx)
          : JSON.stringify(prop.value)
        parts.push(`"${prop.name}":${val}`)
      }
    }
    return `{${parts.join(',')}}`
  },
  execute(node: WriterNode, ctx: WriterContext): { html: string; json?: any } {
    return { html: jsonObjImpl.write(node, ctx) }
  },
}

/** JsonArrayWriter — collects JsonItemWriter children and produces a JSON array string. */
export class JsonArrayWriter implements Writer {
  readonly kind = 'jsonarr' as const
  get _kindSym() { return SYM_JSONARR }
  key?: string | number
  impl: WriterImpl = jsonArrImpl
  _dirty: boolean = true
  _templateFn: TemplateFn | null = null
  constructor(public children: Writer[]) {
    this.children = children.filter(Boolean) as Writer[]
  }
  write(ctx: WriterContext): string { return this.impl.write(this, ctx) }
  execute(ctx: WriterContext): { html: string; json?: any } { return this.impl.execute(this, ctx) }
}

const jsonArrImpl: WriterImpl = {
  kind: 'jsonarr',
  write(node: WriterNode, ctx: WriterContext): string {
    const arr = node as JsonArrayWriter
    const parts: string[] = []
    for (const rawChild of arr.children) {
      const child = resolveJsonCarrierSync(rawChild, ctx)
      if ((child as any)?._kindSym === SYM_JSONITEM) {
        const item = child as JsonItemWriter
        const val = item.valueWriter
          ? item.valueWriter.write(ctx)
          : JSON.stringify(item.value)
        parts.push(val)
      }
    }
    return `[${parts.join(',')}]`
  },
  execute(node: WriterNode, ctx: WriterContext): { html: string; json?: any } {
    return { html: jsonArrImpl.write(node, ctx) }
  },
}

/** EnsureResponseWriter — updates response metadata while writing its children. */
export class EnsureResponseWriter implements Writer {
  readonly kind = 'ensure-response' as const
  get _kindSym() { return SYM_ENSURE_RESPONSE }
  key?: string | number
  impl: WriterImpl = ensureResponseImpl
  _dirty: boolean = true
  _templateFn: TemplateFn | null = null
  _cacheable: boolean = false
  constructor(
    public response: ResponseInfo,
    public children: Writer[],
  ) {
    this.children = children.filter(Boolean) as Writer[]
  }
  write(ctx: WriterContext): string { return this.impl.write(this, ctx) }
  execute(ctx: WriterContext): { html: string; json?: any } { return this.impl.execute(this, ctx) }
}

const ensureResponseImpl: WriterImpl = {
  kind: 'ensure-response',
  write(node: WriterNode, ctx: WriterContext): string {
    const er = node as EnsureResponseWriter
    const html = er.children.map(child => child.write(ctx)).join('')
    // Apply after children so nested wrappers resolve with the outermost response info last.
    applyResponseInfo(ctx, er.response)
    return html
  },
  execute(node: WriterNode, ctx: WriterContext): { html: string; json?: any } {
    return { html: ensureResponseImpl.write(node, ctx) }
  },
}

// ── Two-Level Cache System ────────────────────────────────────────────
//
// L1 (Tree Reconciliation):
//   - Compare old resolved tree vs new resolved tree node-by-node
//   - Cacheable nodes: if tag+key+attrs match → not dirty, inherit L2 cache
//   - Non-cacheable nodes (non-cachable Stream): always dirty
//   - _dirty flag propagates up: parent is dirty if any child is dirty
//
// L2 (Template Function Cache):
//   - Renderer generates template functions dynamically: (slots: Map) => string
//   - Fully static subtrees → template fn returns constant string
//   - Mixed static/dynamic → template fn interpolates slot values
//   - Only dirty subtrees rebuild their template function
//   - Template functions are compiled string templates — fast as pure concat
//

/**
 * Check if a single writer node is cacheable.
 * Cacheable means: if tag+key+attrs are same, output is same → can reuse cache.
 * Non-cacheable means: always re-render to get latest content.
 *
 * - TextWriter: always cacheable (pure static text)
 * - StreamWriter: cacheable if _cacheable flag is set (via <stream cachable> or source.cachable)
 * - HtmlEleWriter: cacheable if all descendants are cacheable
 * - SeqWriter: cacheable if all children are cacheable
 */
export function isCacheable(writer: Writer): boolean {
  const ks = (writer as any)._kindSym

  if (ks === SYM_TEXTWRITER) return true
  if (ks === SYM_STATIC) return true
  if (ks === SYM_CUSTOM) return false
  if (ks === SYM_EDGE) return !_hasResponseEffect((writer as EdgeWriter).child)
  if (ks === SYM_STREAMWRITER) return (writer as StreamWriter)._cacheable
  if (ks === SYM_DYNAMIC) return false // parent cannot cache the whole dynamic output
  if (ks === SYM_HTMLELE) {
    const el = writer as HtmlEleWriter
    if (el._cacheable !== null) return el._cacheable
    for (const child of el.children) {
      if (!isCacheable(child)) { el._cacheable = false; return false }
    }
    el._cacheable = true
    return true
  }
  if (ks === SYM_SEQ) {
    const s = writer as SeqWriter
    if (s._cacheable !== null) return s._cacheable
    for (const child of s.children) {
      if (!isCacheable(child)) { s._cacheable = false; return false }
    }
    s._cacheable = true
    return true
  }
  if (ks === SYM_SESSION) return isCacheable((writer as SessionWriter).child)
  if (ks === SYM_PROVIDER) return isCacheable((writer as ProviderWriter).child)
  if (ks === SYM_ISLAND) {
    const island = writer as IslandWriter
    for (const child of island.children) {
      if (!isCacheable(child)) return false
    }
    return true
  }
  if (ks === SYM_ENSURE_RESPONSE) return false
  return false
}

/**
 * Build L2 merged string cache for a resolved writer tree.
 *
 * For HtmlEleWriter: if fully cacheable, merge entire subtree to one string.
 * For SeqWriter: merge consecutive static children into template string,
 *   leaving slot markers (\x00SLOTi\x00) for dynamic children.
 * For StreamWriter: if cacheable, cache rendered content.
 */
export function buildMergedCache(writer: WriterNode, ctx: WriterContext): void {
  if (writer === null || writer === undefined || writer === false) return
  _buildMerged(writer as Writer, ctx)
}

/** Build seq template string + dynamic slot indices — shared by buildMergedCache and rebuildDirtyCache */
function _buildSeqTemplate(s: SeqWriter, ctx: WriterContext): [string, number[]] {
  const parts: string[] = []
  const dynamicSlots: number[] = []
  for (let i = 0; i < s.children.length; i++) {
    if (isCacheable(s.children[i])) parts.push(s.children[i].write(ctx))
    else { parts.push(`\x00SLOT${i}\x00`); dynamicSlots.push(i) }
  }
  return [parts.join(''), dynamicSlots]
}

/** Generate a compiled template fn that interpolates slot values — no indexOf at render time */
function _makeSlotTemplateFn(template: string, slots: number[]): TemplateFn {
  const parts: string[] = []
  const slotIndices: number[] = []
  let last = 0
  for (const idx of slots) {
    const m = `\x00SLOT${idx}\x00`, p = template.indexOf(m, last)
    if (p === -1) break
    parts.push(template.slice(last, p))
    slotIndices.push(idx)
    last = p + m.length
  }
  parts.push(template.slice(last))
  // Array-based slot lookup: slots[idx] instead of Map.get(key)
  // Use array + join for O(n) instead of += for O(n²) with many slots
  if (slotIndices.length === 0) {
    const p0 = parts[0]
    return () => p0
  }
  if (slotIndices.length === 1) {
    const p0 = parts[0], p1 = parts[1], si0 = slotIndices[0]
    return (slotArr: string[]) => p0 + (slotArr[si0] ?? '') + p1
  }
  return (slotArr: string[]) => {
    const r: string[] = [parts[0]]
    for (let i = 0; i < slotIndices.length; i++) {
      r.push(slotArr[slotIndices[i]] ?? '', parts[i + 1])
    }
    return r.join('')
  }
}

/** Check if a writer is inherently cacheable without recursion (leaf nodes or already-computed). */
function _hasResponseEffect(writer: WriterNode): boolean {
  if (writer === null || writer === undefined || writer === false) return false
  const ks = (writer as any)._kindSym
  if (ks === SYM_ENSURE_RESPONSE) return true
  if (ks === SYM_CUSTOM) return customChildrenHaveResponseEffect((writer as CustomWriter).children)
  if (ks === SYM_HTMLELE) return (writer as HtmlEleWriter).children.some(_hasResponseEffect)
  if (ks === SYM_SEQ) return (writer as SeqWriter).children.some(_hasResponseEffect)
  if (ks === SYM_SESSION) return _hasResponseEffect((writer as SessionWriter).child)
  if (ks === SYM_PROVIDER) return _hasResponseEffect((writer as ProviderWriter).child)
  if (ks === SYM_EDGE) return _hasResponseEffect((writer as EdgeWriter).child)
  if (ks === SYM_ISLAND) return (writer as IslandWriter).children.some(_hasResponseEffect)
  return false
}

function customChildrenHaveResponseEffect(children: any[]): boolean {
  for (const child of children) {
    if (Array.isArray(child)) {
      if (customChildrenHaveResponseEffect(child)) return true
    } else if (child && typeof child === 'object' && typeof child.write === 'function') {
      if (_hasResponseEffect(child as WriterNode)) return true
    }
  }
  return false
}

function isCacheableLeaf(w: Writer): boolean {
  const ks = (w as any)._kindSym
  if (ks === SYM_TEXTWRITER || ks === SYM_STATIC) return true
  if (ks === SYM_CUSTOM) return false
  if (ks === SYM_EDGE) return !_hasResponseEffect((w as EdgeWriter).child)
  if (ks === SYM_DYNAMIC) return false
  if (ks === SYM_STREAMWRITER) return (w as StreamWriter)._cacheable
  if (ks === SYM_HTMLELE || ks === SYM_SEQ) return (w as any)._cacheable === true
  if (ks === SYM_SESSION) return isCacheableLeaf((w as SessionWriter).child)
  if (ks === SYM_PROVIDER) return isCacheableLeaf((w as ProviderWriter).child)
  return false
}

function _buildMerged(node: Writer, ctx: WriterContext): void {
  const ks = (node as any)._kindSym

  if (ks === SYM_HTMLELE) {
    const el = node as HtmlEleWriter
    // Build children first — sets their _cacheable flags
    let allCacheable = true
    for (const child of el.children) {
      _buildMerged(child, ctx)
      if (allCacheable && !(child as any)._cacheable && !isCacheableLeaf(child)) allCacheable = false
    }
    if (el._sourceAttrs) allCacheable = false
    // Set _cacheable based on children (avoids redundant isCacheable() traversal)
    el._cacheable = allCacheable
    // If fully cacheable, merge entire subtree to one string
    if (allCacheable && el._templateFn === null) {
      const html = el.write(ctx)
      el._templateFn = () => html
    }
    // Compute attrs fingerprint for L1 reconciliation
    if (el._attrsFingerprint === null) {
      el._attrsFingerprint = renderAttrs(el.attrs)
    }
  } else if (ks === SYM_SEQ) {
    const s = node as SeqWriter
    // Build children first — sets their _cacheable flags
    let allCacheable = true
    for (const child of s.children) {
      _buildMerged(child, ctx)
      if (allCacheable && !(child as any)._cacheable && !isCacheableLeaf(child)) allCacheable = false
    }
    s._cacheable = allCacheable
    if (s._templateFn === null) {
      const [template, dynamicSlots] = _buildSeqTemplate(s, ctx)
      s._dynamicSlots = dynamicSlots
      s._templateFn = dynamicSlots.length === 0
        ? () => template
        : _makeSlotTemplateFn(template, dynamicSlots)
    }
  } else if (ks === SYM_STREAMWRITER) {
    const sw = node as StreamWriter
    if (sw._cacheable && sw._templateFn === null) {
      if (typeof sw.source === 'string') { const s = sw.source; sw._templateFn = () => s }
      else if (Buffer.isBuffer(sw.source)) { const s = sw.source.toString('utf-8'); sw._templateFn = () => s }
    }
  } else if (ks === SYM_STATIC) {
    const sw = node as StaticWriter
    if (sw._templateFn === null) { const h = sw.html; sw._templateFn = () => h }
  } else if (ks === SYM_CUSTOM) {
    // CustomWriter owns its own render function and is not L2-merged by the generic cache.
  } else if (ks === SYM_EDGE) {
    // Edge is opaque from parent — cache its rendered output as a constant
    const edge = node as EdgeWriter
    if (_hasResponseEffect(edge.child)) {
      _buildMerged(edge.child, ctx)
      edge._templateFn = null
      return
    }
    if (edge._templateFn === null) {
      const html = edge.write(ctx)
      edge._templateFn = () => html
    }
  } else if (ks === SYM_DYNAMIC) {
    // DynamicWriter owns its child tree cache at execution time.
  } else if (ks === SYM_SESSION) {
    _buildMerged((node as SessionWriter).child, ctx)
  } else if (ks === SYM_PROVIDER) {
    _buildMerged((node as ProviderWriter).child, ctx)
  } else if (ks === SYM_ISLAND) {
    const island = node as IslandWriter
    for (const child of island.children) _buildMerged(child, ctx)
  } else if (ks === SYM_ENSURE_RESPONSE) {
    const er = node as EnsureResponseWriter
    for (const child of er.children) _buildMerged(child, ctx)
  }
}

/**
 * L1 Reconciliation: compare old resolved tree vs new resolved tree,
 * mark _dirty flags, and transfer L2 cache from old to new where unchanged.
 *
 * Cacheable nodes: if tag+key+attrs fingerprint match → not dirty, inherit L2.
 * Non-cacheable nodes: always dirty.
 * Dirty propagates up: parent dirty if any child dirty.
 */
export function reconcileWriter(newTree: Writer, oldTree: Writer | null): Writer {
  if (!oldTree) return newTree
  _reconcile(newTree, oldTree)
  return newTree
}

function _reconcile(n: Writer, o: Writer): boolean {
  // Same reference → unchanged (memo'd components return same object)
  if (n === o) { n._dirty = false; return false }

  const nks = (n as any)._kindSym
  const oks = (o as any)._kindSym

  // Different kind → always dirty (u32 comparison)
  if (nks !== oks) { n._dirty = true; return true }

  // TextWriter — compare content
  if (nks === SYM_TEXTWRITER) {
    const nt = n as TextWriter
    const ot = o as TextWriter
    if (nt.content === ot.content) {
      n._dirty = false
      return false
    }
    n._dirty = true
    return true
  }

  // StaticWriter — same reference = not dirty (opaque binary block)
  if (nks === SYM_STATIC) {
    if (n === o) {
      n._dirty = false
      ;(n as StaticWriter)._templateFn = (o as StaticWriter)._templateFn
      return false
    }
    // Different StaticWriter objects — compare html string
    if ((n as StaticWriter).html === (o as StaticWriter).html) {
      n._dirty = false
      ;(n as StaticWriter)._templateFn = (o as StaticWriter)._templateFn
      return false
    }
    n._dirty = true
    return true
  }

  if (nks === SYM_CUSTOM) {
    const nc = n as CustomWriter
    const oc = o as CustomWriter
    nc._dirty = nc.writeFn !== oc.writeFn || nc.children !== oc.children
    return nc._dirty
  }

  // EdgeWriter — compare by key
  if (nks === SYM_EDGE) {
    const ne = n as EdgeWriter
    const oe = o as EdgeWriter
    if (ne.key === oe.key) {
      ne._prevChild = oe._prevChild
      ne._cacheBuilt = oe._cacheBuilt
      ne._dirty = false
      ne._templateFn = oe._templateFn
      return false
    }
    n._dirty = true
    return true
  }

  // DynamicWriter — source.id controls load/cache transfer; component still reruns.
  if (nks === SYM_DYNAMIC) {
    const nd = n as DynamicWriter
    const od = o as DynamicWriter
    if (nd.source.id === od.source.id) {
      nd._loadedComp = od._loadedComp // reuse cached require() result
      if (nd._treeCache && od._treeCache) {
        nd._prevChild = od._prevChild
        nd._cacheBuilt = od._cacheBuilt
      }
      nd._dirty = true // always re-execute (props may differ)
      return true
    }
    n._dirty = true
    return true
  }

  // StreamWriter — non-cacheable streams always dirty
  if (nks === SYM_STREAMWRITER) {
    const ns = n as StreamWriter
    const os = o as StreamWriter
    if (ns._cacheable) {
      if (ns.source === os.source) {
        ns._dirty = false
        ns._templateFn = os._templateFn
        return false
      }
    }
    ns._dirty = true
    return true
  }


  // HtmlEleWriter — compare tag + key + attrs fingerprint
  if (nks === SYM_HTMLELE) {
    const ne = n as HtmlEleWriter
    const oe = o as HtmlEleWriter
    // Compute fingerprint for new node
    const newFp = ne._attrsFingerprint ?? renderAttrs(ne.attrs)
    const oldFp = oe._attrsFingerprint ?? renderAttrs(oe.attrs)

    if (ne.tag !== oe.tag || ne.key !== oe.key || newFp !== oldFp || ne.children.length !== oe.children.length) {
      ne._dirty = true
      return true
    }

    // Same tag/key/attrs/child-count → reconcile children
    let anyChildDirty = false
    for (let i = 0; i < ne.children.length; i++) {
      if (_reconcile(ne.children[i], oe.children[i])) anyChildDirty = true
    }

    if (anyChildDirty) {
      ne._dirty = true
      // If cacheable but dirty, need to rebuild L2 later
    } else {
      ne._dirty = false
      // Unchanged: inherit L2+L3 cache from old
      ne._templateFn = oe._templateFn
      ne._staticHtml = oe._staticHtml
      ne._attrsFingerprint = newFp
    }
    return anyChildDirty
  }

  // SeqWriter — reconcile children
  if (nks === SYM_SEQ) {
    const ns = n as SeqWriter
    const os = o as SeqWriter
    if (ns.children.length !== os.children.length) {
      ns._dirty = true
      return true
    }
    let anyChildDirty = false
    for (let i = 0; i < ns.children.length; i++) {
      if (_reconcile(ns.children[i], os.children[i])) anyChildDirty = true
    }
    if (anyChildDirty) {
      ns._dirty = true
    } else {
      ns._dirty = false
      // Unchanged: inherit L2+L3 cache
      ns._templateFn = os._templateFn
      ns._dynamicSlots = os._dynamicSlots
      ns._staticHtml = os._staticHtml
    }
    return anyChildDirty
  }

  // SessionWriter — reconcile child
  if (nks === SYM_SESSION) {
    const dirty = _reconcile((n as SessionWriter).child, (o as SessionWriter).child)
    n._dirty = dirty
    return dirty
  }

  // ProviderWriter — reconcile child
  if (nks === SYM_PROVIDER) {
    const dirty = _reconcile((n as ProviderWriter).child, (o as ProviderWriter).child)
    n._dirty = dirty
    return dirty
  }

  // IslandWriter — reconcile children + transfer entry
  if (nks === SYM_ISLAND) {
    const ni = n as IslandWriter
    const oi = o as IslandWriter
    // Transfer responder entry from old to new
    ni._entry = oi._entry
    ni._context = oi._context
    ni._hookStartIndex = oi._hookStartIndex
    if (ni.children.length !== oi.children.length) {
      ni._dirty = true
      return true
    }
    let anyChildDirty = false
    for (let i = 0; i < ni.children.length; i++) {
      if (_reconcile(ni.children[i], oi.children[i])) anyChildDirty = true
    }
    ni._dirty = anyChildDirty
    return anyChildDirty
  }

  // EnsureResponseWriter — always executes so response metadata is applied.
  if (nks === SYM_ENSURE_RESPONSE) {
    const ne = n as EnsureResponseWriter
    const oe = o as EnsureResponseWriter
    if (ne.children.length === oe.children.length) {
      for (let i = 0; i < ne.children.length; i++) {
        _reconcile(ne.children[i], oe.children[i])
      }
    }
    ne._dirty = true
    ne._templateFn = null
    return true
  }

  // Default: dirty
  n._dirty = true
  return true
}

/**
 * Rebuild L2 merged cache for dirty subtrees only.
 * Called after reconciliation. Only nodes marked _dirty rebuild their cache.
 */
export function rebuildDirtyCache(writer: WriterNode, ctx: WriterContext): void {
  if (writer === null || writer === undefined || writer === false) return
  _rebuildDirty(writer as Writer, ctx)
}

function _rebuildDirty(node: Writer, ctx: WriterContext): void {
  const ks = (node as any)._kindSym

  if (ks === SYM_HTMLELE) {
    const el = node as HtmlEleWriter
    if (!el._dirty && el._templateFn !== null) return
    for (const child of el.children) _rebuildDirty(child, ctx)
    if (isCacheable(el)) {
      const html = el._staticHtml !== undefined ? el._staticHtml
        : el._templateFn ? el._templateFn(_EMPTY_SLOTS)
        : el.write(ctx)
      el._templateFn = () => html
      el._staticHtml = html
    } else {
      el._templateFn = null
      el._staticHtml = undefined
    }
    if (el._dirty) el._attrsFingerprint = renderAttrs(el.attrs)
  } else if (ks === SYM_SEQ) {
    const s = node as SeqWriter
    if (!s._dirty && s._templateFn !== null) return
    for (const child of s.children) _rebuildDirty(child, ctx)
    const [template, dynamicSlots] = _buildSeqTemplate(s, ctx)
    s._dynamicSlots = dynamicSlots
    if (dynamicSlots.length === 0) {
      s._templateFn = () => template
      s._staticHtml = template
    } else {
      s._templateFn = _makeSlotTemplateFn(template, dynamicSlots)
      s._staticHtml = undefined
    }
  } else if (ks === SYM_STREAMWRITER) {
    const sw = node as StreamWriter
    if (!sw._dirty && sw._templateFn !== null) return
    if (sw._cacheable) {
      if (typeof sw.source === 'string') { const s = sw.source; sw._templateFn = () => s }
      else if (Buffer.isBuffer(sw.source)) { const s = sw.source.toString('utf-8'); sw._templateFn = () => s }
    }
  } else if (ks === SYM_STATIC) {
    // StaticWriter is never dirty — skip
  } else if (ks === SYM_CUSTOM) {
    ;(node as CustomWriter)._templateFn = null
  } else if (ks === SYM_EDGE) {
    const edge = node as EdgeWriter
    if (!edge._dirty && edge._templateFn !== null) return
    if (_hasResponseEffect(edge.child)) {
      _rebuildDirty(edge.child, ctx)
      edge._templateFn = null
      return
    }
    const html = edge.write(ctx)
    edge._templateFn = () => html
  } else if (ks === SYM_DYNAMIC) {
    // DynamicWriter is always dirty from its parent; child tree cache is internal.
  } else if (ks === SYM_SESSION) {
    _rebuildDirty((node as SessionWriter).child, ctx)
  } else if (ks === SYM_PROVIDER) {
    _rebuildDirty((node as ProviderWriter).child, ctx)
  } else if (ks === SYM_ISLAND) {
    const island = node as IslandWriter
    if (!island._dirty && island._templateFn !== null) return
    for (const child of island.children) _rebuildDirty(child, ctx)
  } else if (ks === SYM_ENSURE_RESPONSE) {
    const er = node as EnsureResponseWriter
    for (const child of er.children) _rebuildDirty(child, ctx)
    er._templateFn = null
  }
}

/**
 * Invalidate all cache for a writer subtree.
 */
export function invalidateCache(writer: WriterNode): void {
  if (writer === null || writer === undefined || writer === false) return
  if (typeof writer !== 'object') return

  const w = writer as any
  const ks = w._kindSym
  if (ks === SYM_HTMLELE) {
    w._templateFn = null
    w._cacheable = null
    w._attrsFingerprint = null
    w._staticHtml = undefined
  } else if (ks === SYM_SEQ) {
    w._templateFn = null
    w._cacheable = null
    w._dynamicSlots = null
    w._staticHtml = undefined
  } else if (ks === SYM_EDGE) {
    w._templateFn = null
    w._cacheBuilt = false
    w._prevChild = null
  } else if (ks === SYM_DYNAMIC) {
    w._cacheBuilt = false
    w._prevChild = null
  } else if (ks === SYM_CUSTOM) {
    w._templateFn = null
  } else if (ks === SYM_ISLAND) {
    w._templateFn = null
  }
}

// ── Writer Constructors ─────────────────────────────────────────────────

export function seq(children: Writer[]): SeqWriter { return new SeqWriter(children) }
export function textWriter(content: string): TextWriter { return new TextWriter(content) }
export function streamWriter(source?: string | Buffer | import('./types.js').StreamSource, cachable?: boolean, async_?: boolean): StreamWriter { return new StreamWriter(source, cachable, async_) }
export function customWriter(writeFn: CustomWrite, children: any[] = [], async_ = true): CustomWriter { return new CustomWriter(writeFn, children, async_) }
export function htmlEle(tag: string, attrs: Record<string, any>, children: Writer[]): HtmlEleWriter { return new HtmlEleWriter(tag, attrs, children) }
export function sessionWriter(sessionId: string, child: Writer): SessionWriter { return new SessionWriter(sessionId, child) }
export function providerWriter(info: ProviderInfo, child: Writer): ProviderWriter { return new ProviderWriter(info, child) }
export function autowireWriter(filter: { id?: string; class?: string } | ((info: ProviderInfo) => boolean), child: ReactorComponent<any, any>): AutowireWriter { return new AutowireWriter(filter, child) }
export function edgeWriter(child: Writer, key: string | number): EdgeWriter { return new EdgeWriter(child, key) }
export function islandWriter(children: Writer[], path: string, shadow?: boolean, ttl?: number, partial?: boolean, refreshMode?: 'replace' | 'patch', onmerge?: any, onreplace?: any): IslandWriter {
  return new IslandWriter(children, path, shadow, ttl, partial, refreshMode ?? 'patch', onmerge, onreplace)
}
export function jsonObjWriter(children: Writer[]): JsonObjectWriter { return new JsonObjectWriter(children) }
export function jsonPropWriter(name: string, value: any, valueWriter?: Writer | null): PropWriter { return new PropWriter(name, value, valueWriter ?? null) }
export function jsonArrWriter(children: Writer[]): JsonArrayWriter { return new JsonArrayWriter(children) }
export function jsonItemWriter(value: any, valueWriter?: Writer | null): JsonItemWriter { return new JsonItemWriter(value, valueWriter ?? null) }
export function ensureResponseWriter(response: ResponseInfo, children: Writer[] = []): EnsureResponseWriter { return new EnsureResponseWriter(response, children) }

// ── Execute Helpers ────────────────────────────────────────────────────

function applyWriterRenderMode(ctx: WriterContext, writer: WriterNode): void {
  if (writer === null || writer === undefined || writer === false || typeof writer !== 'object') return
  const source = writer as any
  if (ctx.renderMode === undefined && source._renderMode !== undefined) ctx.renderMode = source._renderMode
  if (ctx.isDirect === undefined && source._isDirect !== undefined) ctx.isDirect = source._isDirect
}

export function executeToString(writer: WriterNode, request?: import('./types.js').RequestUnpack): string {
  if (writer === null || writer === undefined || writer === false) return ''
  const ctx: WriterContext = { request, response: { ...((writer as any)._response || {}), headers: { ...((writer as any)._response?.headers || {}) } } }
  applyWriterRenderMode(ctx, writer)
  return writer.write(ctx)
}

interface CapturedRenderContext {
  context: HookContext
  event: AnyServerEvent | null | undefined
  transport: TransportType | undefined
}

function findCapturedRenderContext(writer: WriterNode): CapturedRenderContext | null {
  if (writer === null || writer === undefined || writer === false || typeof writer !== 'object') return null
  const ks = (writer as any)._kindSym
  if (ks === SYM_DYNAMIC) {
    const dw = writer as DynamicWriter
    if (dw._context) {
      return { context: dw._context, event: dw._event, transport: dw._transport }
    }
    return null
  }
  if (ks === SYM_HTMLELE) {
    for (const child of (writer as HtmlEleWriter).children) {
      const found = findCapturedRenderContext(child)
      if (found) return found
    }
  } else if (ks === SYM_SEQ) {
    for (const child of (writer as SeqWriter).children) {
      const found = findCapturedRenderContext(child)
      if (found) return found
    }
  } else if (ks === SYM_SESSION) {
    return findCapturedRenderContext((writer as SessionWriter).child)
  } else if (ks === SYM_CUSTOM) {
    const custom = writer as CustomWriter
    if (custom._context) {
      return { context: custom._context, event: custom._event, transport: custom._transport }
    }
    for (const child of custom.children) {
      const found = findCapturedCustomChildContext(child)
      if (found) return found
    }
  } else if (ks === SYM_PROVIDER) {
    return findCapturedRenderContext((writer as ProviderWriter).child)
  } else if (ks === SYM_EDGE) {
    return findCapturedRenderContext((writer as EdgeWriter).child)
  } else if (ks === SYM_ISLAND) {
    for (const child of (writer as IslandWriter).children) {
      const found = findCapturedRenderContext(child)
      if (found) return found
    }
  }
  return null
}

function findCapturedCustomChildContext(child: any): CapturedRenderContext | null {
  if (Array.isArray(child)) {
    for (const item of child) {
      const found = findCapturedCustomChildContext(item)
      if (found) return found
    }
    return null
  }
  if (child && typeof child === 'object' && typeof child.write === 'function') {
    return findCapturedRenderContext(child as WriterNode)
  }
  return null
}

function customChildrenHaveStream(children: any[]): boolean {
  for (const child of children) {
    if (Array.isArray(child)) {
      if (customChildrenHaveStream(child)) return true
    } else if (child && typeof child === 'object' && typeof child.write === 'function') {
      if (_hasStream(child as WriterNode)) return true
    }
  }
  return false
}

function requestEventFromContext(ctx: WriterContext): AnyServerEvent | null {
  return ctx.request
    ? { type: 'request:http', timestamp: Date.now(), source: 'writer', data: ctx.request }
    : null
}

function toWriterContext(requestOrCtx?: import('./types.js').RequestUnpack | WriterContext): WriterContext {
  if (!requestOrCtx) return {}
  const value = requestOrCtx as any
  if (typeof value === 'object' && ('method' in value || 'url' in value || 'path' in value)) {
    return { request: requestOrCtx as import('./types.js').RequestUnpack }
  }
  return requestOrCtx as WriterContext
}

function activateCapturedRenderContext(captured: CapturedRenderContext, ctx: WriterContext): () => void {
  const prevContext = getCurrentContext()
  const prevEvent = captured.context.event
  const prevTransport = captured.context.transport
  const prevResponse = captured.context.response
  const prevPartialUrl = captured.context.partialUrl
  captured.context.event = requestEventFromContext(ctx) ?? captured.event ?? null
  captured.context.transport = captured.transport
    ?? (captured.context.event?.type === 'request:http' ? 'http' : captured.context.event?.type === 'request:ws' ? 'ws' : undefined)
  if (!captured.context.sidecar && ctx.sidecar) captured.context.sidecar = ctx.sidecar
  if (ctx.partialUrl) captured.context.partialUrl = ctx.partialUrl
  if (!captured.context.centerId && ctx.centerId) captured.context.centerId = ctx.centerId
  if (!captured.context.renderMode && ctx.renderMode) captured.context.renderMode = ctx.renderMode
  if (captured.context.isDirect === undefined && ctx.isDirect !== undefined) captured.context.isDirect = ctx.isDirect
  captured.context.response = ensureResponse(ctx)
  setCurrentContext(captured.context)
  return () => {
    captured.context.event = prevEvent
    captured.context.transport = prevTransport
    captured.context.response = prevResponse
    captured.context.partialUrl = prevPartialUrl
    setCurrentContext(prevContext)
  }
}

export function executeWriter(writer: WriterNode, requestOrCtx?: import('./types.js').RequestUnpack | WriterContext): { html: string; json?: any } {
  if (writer === null || writer === undefined || writer === false) {
    return { html: '' }
  }
  const ctx: WriterContext = toWriterContext(requestOrCtx)
  applyWriterRenderMode(ctx, writer)
  if (!ctx.response) {
    ctx.response = { ...((writer as any)._response || {}), headers: { ...((writer as any)._response?.headers || {}) } }
  }
  const captured = getCurrentContext() ? null : findCapturedRenderContext(writer)
  const restore = captured ? activateCapturedRenderContext(captured, ctx) : null
  try {
    return writer.execute(ctx)
  } finally {
    restore?.()
  }
}

/** WeakMap cache for _hasStream results — avoids mutating writer objects */
const _hasStreamCache = new WeakMap<object, boolean>()

/** Fast check: does the writer tree contain any async StreamSource nodes?
 *  Sync streams (ISyncStreamSource) are consumed in write() — no async needed. */
function _hasStream(writer: WriterNode): boolean {
  if (writer === null || writer === undefined || writer === false) return false
  const ks = (writer as any)._kindSym
  if (ks === SYM_STREAMWRITER) return (writer as StreamWriter)._async
  if (ks === SYM_HTMLELE) {
    const el = writer as HtmlEleWriter
    for (const child of el.children) { if (_hasStream(child)) return true }
    return false
  }
  if (ks === SYM_SEQ) {
    const s = writer as SeqWriter
    for (const child of s.children) { if (_hasStream(child)) return true }
    return false
  }
  if (ks === SYM_JSONOBJ) {
    const obj = writer as JsonObjectWriter
    for (const child of obj.children) { if (_hasStream(child)) return true }
    return false
  }
  if (ks === SYM_JSONARR) {
    const arr = writer as JsonArrayWriter
    for (const child of arr.children) { if (_hasStream(child)) return true }
    return false
  }
  if (ks === SYM_JSONPROP) {
    const prop = writer as PropWriter
    return prop.valueWriter ? _hasStream(prop.valueWriter) : false
  }
  if (ks === SYM_JSONITEM) {
    const item = writer as JsonItemWriter
    return item.valueWriter ? _hasStream(item.valueWriter) : false
  }
  if (ks === SYM_SESSION) return _hasStream((writer as SessionWriter).child)
  if (ks === SYM_PROVIDER) return _hasStream((writer as ProviderWriter).child)
  if (ks === SYM_EDGE) return _hasStream((writer as EdgeWriter).child)
  if (ks === SYM_DYNAMIC) return true // dynamic components may contain async streams
  if (ks === SYM_CUSTOM) {
    const custom = writer as CustomWriter
    return custom._async || customChildrenHaveStream(custom.children)
  }
  if (ks === SYM_ISLAND) {
    const island = writer as IslandWriter
    for (const child of island.children) { if (_hasStream(child)) return true }
    return false
  }
  if (ks === SYM_ENSURE_RESPONSE) {
    const er = writer as EnsureResponseWriter
    for (const child of er.children) { if (_hasStream(child)) return true }
    return false
  }
  return false
}

/** Executor — sync when no streams, async when streams present. */
export function executeWriterAsync(writer: WriterNode, requestOrCtx?: import('./types.js').RequestUnpack | WriterContext): { html: string; json?: any } | Promise<{ html: string; json?: any }> {
  if (writer === null || writer === undefined || writer === false) {
    return { html: '' }
  }
  const ctx: WriterContext = toWriterContext(requestOrCtx)
  applyWriterRenderMode(ctx, writer)
  if (!ctx.response) {
    ctx.response = { ...((writer as any)._response || {}), headers: { ...((writer as any)._response?.headers || {}) } }
  }
  const captured = getCurrentContext() ? null : findCapturedRenderContext(writer)
  const restore = captured ? activateCapturedRenderContext(captured, ctx) : null

  // Propagate sidecar + partialUrl from the current HookContext into the WriterContext
  // so child DynamicWriter components can access the sidecar registry for event handler extraction
  const hookCtx = getCurrentContext()
  if (hookCtx?.sidecar && !ctx.sidecar) {
    ctx.sidecar = hookCtx.sidecar
    ctx.partialUrl = hookCtx.partialUrl
  }
  if (hookCtx?.centerId && !ctx.centerId) ctx.centerId = hookCtx.centerId

  // Fast path: if no stream writers, use cached execute() directly (L2/L3 cache)
  // Use WeakMap to avoid mutating writer objects (which may be non-extensible after bundling)
  try {
    if (!_hasStreamCache.has(writer)) {
      _hasStreamCache.set(writer, _hasStream(writer))
    }
    if (!_hasStreamCache.get(writer) && typeof (writer as any).execute === 'function') {
      return (writer as Writer).execute(ctx)
    }
    // Slow path: async resolution for StreamSource nodes (or writer without execute)
    const result = resolveWriterAsync(writer, ctx)
    return result.finally(() => {
      if (hookCtx) flushEffects(hookCtx)
      restore?.()
    })
  } finally {
    if (!_hasStreamCache.get(writer) && typeof (writer as any).execute === 'function') {
      if (hookCtx) flushEffects(hookCtx)
      restore?.()
    }
  }
}

/** Recursively resolve a writer tree, awaiting StreamSource nodes. */
async function resolveWriterAsync(writer: WriterNode, ctx: WriterContext): Promise<{ html: string; json?: any }> {
  if (writer === null || writer === undefined || writer === false) return { html: '' }

  const ks = (writer as any)._kindSym

  if (ks === SYM_STREAMWRITER) {
    return (writer as StreamWriter).executeAsync(ctx)
  }
  if (ks === SYM_TEXTWRITER) {
    return (writer as TextWriter).execute(ctx)
  }
  if (ks === SYM_STATIC) {
    return { html: (writer as StaticWriter).html }
  }
  if (ks === SYM_CUSTOM) {
    return (writer as CustomWriter).executeAsync(ctx)
  }
  if (ks === SYM_EDGE) {
    return (writer as EdgeWriter).execute(ctx)
  }
  if (ks === SYM_HTMLELE) {
    const ele = writer as HtmlEleWriter
    refreshElementEventAttrs(ele, ctx)
    const childResults = []
    for (const child of ele.children) {
      childResults.push(await resolveWriterAsync(child, ctx))
    }
    const parts: string[] = []
    const attrStr = renderAttrs(ele.attrs)
    const dhtml = ele.attrs?.dangerouslySetInnerHTML
    if (dhtml && dhtml.__html) {
      parts.push(`<${ele.tag}${attrStr}>`, dhtml.__html, `</${ele.tag}>`)
    } else if (isSelfClosing(ele.tag)) {
      parts.push(`<${ele.tag}${attrStr} />`)
    } else {
      parts.push(`<${ele.tag}${attrStr}>`)
      for (const cr of childResults) parts.push(cr.html)
      parts.push(`</${ele.tag}>`)
    }
    return { html: parts.join('') }
  }
  if (ks === SYM_SEQ) {
    const seqNode = writer as SeqWriter
    const childResults = []
    for (const child of seqNode.children) {
      childResults.push(await resolveWriterAsync(child, ctx))
    }
    return { html: childResults.map(r => r.html).join('') }
  }
  if (ks === SYM_JSONOBJ) {
    return { html: await writeJsonObjectAsync(writer as JsonObjectWriter, ctx) }
  }
  if (ks === SYM_JSONARR) {
    return { html: await writeJsonArrayAsync(writer as JsonArrayWriter, ctx) }
  }
  if (ks === SYM_JSONPROP || ks === SYM_JSONITEM) {
    return { html: '' }
  }
  if (ks === SYM_SESSION) {
    const sess = writer as SessionWriter
    const parentCtx = getCurrentContext()
    const subCtx = getSubSessionContext(sess.effectiveSessionId, parentCtx?.event ?? null, parentCtx?.sessionId)
    subCtx.providers = [...(parentCtx?.providers || [])]
    subCtx.sidecar = parentCtx?.sidecar ?? ctx.sidecar
    subCtx.centerId = parentCtx?.centerId ?? ctx.centerId
    subCtx.sessionId = sess.effectiveSessionId
    subCtx.renderMode = parentCtx?.renderMode ?? ctx.renderMode
    subCtx.isDirect = parentCtx?.isDirect ?? ctx.isDirect
    subCtx.transport = parentCtx?.transport
    subCtx.partialUrl = parentCtx?.partialUrl ?? ctx.partialUrl
    subCtx.response = parentCtx?.response ?? ensureResponse(ctx)
    const savedContext = getCurrentContext()
    setCurrentContext(subCtx)
    try {
      const result = await resolveWriterAsync(sess.child, ctx)
      flushEffects(subCtx)
      return result
    } finally {
      setCurrentContext(savedContext)
    }
  }
  if (ks === SYM_PROVIDER) {
    const prov = writer as ProviderWriter
    const parentCtx = getCurrentContext()
    const childCtx = parentCtx || {
      event: null, hookIndex: 0, stateSlots: [], effects: [], cleanups: [],
      memos: new Map(), refs: new Map(), providers: [] as ProviderInfo[], dirty: false,
    } as import('./types.js').HookContext
    childCtx.providers = [...(childCtx.providers || []), prov.info]
    const savedContext = getCurrentContext()
    setCurrentContext(childCtx)
    try {
      const result = await resolveWriterAsync(prov.child, ctx)
      return result
    } finally {
      childCtx.providers = childCtx.providers.slice(0, -1)
      if (parentCtx) setCurrentContext(savedContext)
    }
  }
  if (ks === SYM_DYNAMIC) {
    return (writer as DynamicWriter).executeAsync(ctx)
  }
  if (ks === SYM_ISLAND) {
    return (writer as IslandWriter).execute(ctx)
  }
  if (ks === SYM_ENSURE_RESPONSE) {
    const er = writer as EnsureResponseWriter
    const childResults = []
    for (const child of er.children) {
      childResults.push(await resolveWriterAsync(child, ctx))
    }
    applyResponseInfo(ctx, er.response)
    return { html: childResults.map(r => r.html).join('') }
  }
  if (ks === SYM_AUTOWIRE) {
    const aw = writer as AutowireWriter
    const hookCtx = getCurrentContext()
    const providers = hookCtx?.providers || []
    const matches = providers.filter(info => {
      if (typeof aw.filter === 'function') return aw.filter(info)
      const f = aw.filter as { id?: string; class?: string }
      if (f.id && info.id !== f.id) return false
      if (f.class && info.class !== f.class) return false
      return true
    })
    const injectedProps: Record<string, any> = {}
    if (matches.length === 1) {
      injectedProps.value = matches[0].value
      injectedProps.provider = matches[0]
    } else if (matches.length > 1) {
      injectedProps.values = matches.map(m => m.value)
      injectedProps.providers = matches
    }
    const result = aw.child(injectedProps)
    const resolvedResult = result instanceof Promise ? await result : result
    if (resolvedResult === null || resolvedResult === undefined || resolvedResult === false) return { html: '' }
    return resolveWriterAsync(resolvedResult as WriterNode, ctx)
  }
  // Fallback for custom writers or resolved nodes
  if (typeof writer === 'object' && writer !== null) {
    if (typeof (writer as any).execute === 'function') return (writer as any).execute(ctx)
    if (typeof (writer as any).write === 'function') return { html: (writer as any).write(ctx) }
    return { html: String(writer) }
  }
  return { html: String(writer) }
}

// ── JSX Runtime ────────────────────────────────────────────────────────

export function jsx(
  type: string | ReactorComponent<any, any>,
  props: Record<string, any> | null,
  key?: string | number,
): Writer {
  const { children, ...rest } = props || {}

  if (children !== undefined && children !== null) {
    rest.children = children
  }

  const childNodes = flattenChildren(children)

  if (typeof type === 'function') {
    // Defer function component execution to render time via DynamicWriter.
    // This ensures provider/session context is available when the component
    // runs (useInjected, useState inside <session>, etc.).
    // The component function is the "source" — load() returns it directly.
    const fn = type as ReactorComponent<any, any>
    const d = new DynamicWriter(
      { id: `fn_${(fn as any).name || 'anon'}`, load: () => fn },
      rest,
    )
    d.key = key
    return d
  }

  const tag = String(type)

  switch (tag) {
    case 'seq': {
      const s = new SeqWriter(childNodes)
      s.key = key
      return s
    }
    case 'text': {
      const content = rest.content || (childNodes.length === 1 && childNodes[0] instanceof TextWriter ? childNodes[0].content : '')
      const t = new TextWriter(content)
      t.key = key
      return t
    }
    case 'stream': {
      const s = new StreamWriter(rest.source, rest.cachable, rest.async)
      s.key = key
      return s
    }
    case 'custom': {
      const writeFn = rest.write
      const c = new CustomWriter(
        typeof writeFn === 'function' ? writeFn : () => '',
        childNodes,
        rest.async !== undefined ? !!rest.async : true,
      )
      c.key = key
      return c
    }
    case 'dynamic': {
      // <dynamic source={ComponentSource} props={...} />
      // Lazy component loader — source.load() is called at render time, not at JSX build time
      const {
        source,
        props: dynamicProps,
        treeCache,
        cache,
        cacheable,
        cachable,
        ...inlineProps
      } = rest
      const treeCacheOpt = treeCache ?? cache ?? cacheable ?? cachable
      const d = new DynamicWriter(
        source,
        dynamicProps ?? inlineProps,
        { treeCache: treeCacheOpt === undefined ? undefined : !!treeCacheOpt },
      )
      d.key = key
      return d
    }
    case 'htmlele': {
      const h = new HtmlEleWriter(rest.tag || 'div', rest.props || rest, childNodes)
      h.key = key
      return h
    }
    case 'session': {
      // <session id="xxx" ref="yyy"> accepts exactly one child
      // `id` defines the session identity; `ref` references another session's context.
      const child = childNodes.length === 1 ? childNodes[0] : new SeqWriter(childNodes)
      const s = new SessionWriter(rest.id || '', child, rest.ref as string | undefined)
      s.key = key
      return s
    }
    case 'provider': {
      // <provider id="xxx" class="yyy" value={...}>child</provider>
      const child = childNodes.length === 1 ? childNodes[0] : new SeqWriter(childNodes)
      const info: ProviderInfo = { id: rest.id, class: rest.class, value: rest.value }
      const p = new ProviderWriter(info, child)
      p.key = key
      return p
    }
    case 'autowire': {
      // <autowire id="xxx" class="yyy">{(injected) => ...}</autowire>
      // child is a function component that receives injected values
      const filterObj: { id?: string; class?: string } = {}
      if (rest.id) filterObj.id = rest.id
      if (rest.class) filterObj.class = rest.class
      const filterFn = rest.filter as ((info: ProviderInfo) => boolean) | undefined
      const filter = filterFn || (Object.keys(filterObj).length > 0 ? filterObj : {})
      const childFn = rest.children as ReactorComponent<any, any>
      const a = new AutowireWriter(filter, childFn)
      a.key = key
      return a
    }
    case 'edge': {
      // <edge key="xxx">subtree</edge>
      // Creates an independent reconciliation + caching boundary
      const child = childNodes.length === 1 ? childNodes[0] : new SeqWriter(childNodes)
      const edgeKey = rest.key ?? key ?? ''
      const e = new EdgeWriter(child, edgeKey)
      return e
    }
    case 'island': {
      // <island path="/chart" shadow ttl={300000} partial patch>children</island>
      // Internal tag: registers responder + renders with optional shadow DOM
      const refreshMode = rest.replace ? 'replace' : 'patch'
      const i = new IslandWriter(childNodes, rest.path, !!rest.shadow, rest.ttl ?? 0, !!rest.partial, refreshMode, rest.onmerge, rest.onreplace)
      i.key = key
      return i
    }
    case 'jsonobj': {
      // <jsonobj> collects <jsonprop> children → {"key":"val",...}
      const o = new JsonObjectWriter(childNodes)
      o.key = key
      return o
    }
    case 'prop':
    case 'jsonprop': {
      // <prop>/<jsonprop name="key" value={val}>childWriter</...>
      // If value is provided, use it directly; otherwise use child writer
      const valueWriter = (rest.value === undefined && childNodes.length === 1) ? childNodes[0] : null
      const p = new PropWriter(rest.name || '', rest.value, valueWriter)
      p.key = key
      return p
    }
    case 'jsonarr': {
      // <jsonarr> collects <jsonitem> children → ["val",...]
      const a = new JsonArrayWriter(childNodes)
      a.key = key
      return a
    }
    case 'jsonitem': {
      // <jsonitem value={val}>childWriter</jsonitem>
      const valueWriter = (rest.value === undefined && childNodes.length === 1) ? childNodes[0] : null
      const it = new JsonItemWriter(rest.value, valueWriter)
      it.key = key
      return it
    }
    case 'ensure-response': {
      const headers = { ...(rest.headers || {}) }
      const status = rest.status ?? rest.code
      const contentType = rest.contentType ?? rest.type
      const response: ResponseInfo = {}
      if (status !== undefined) response.status = Number(status)
      if (contentType !== undefined) response.contentType = String(contentType)
      if (Object.keys(headers).length > 0) response.headers = headers
      const er = new EnsureResponseWriter(response, childNodes)
      er.key = key
      return er
    }
    default: {
      if (tag === 'script' && rest.scope) {
        const { scope, dangerouslySetInnerHTML, ...scriptAttrs } = rest
        const source = dangerouslySetInnerHTML?.__html ?? rawScriptText(childNodes)
        const h = new HtmlEleWriter('script', {
          ...scriptAttrs,
          dangerouslySetInnerHTML: { __html: scopedScriptSource(String(scope), source) },
        }, [])
        h.key = key
        return h
      }
      // HTML tags decompose to <htmlele tag="xxx" props={...}>children</htmlele>
      // Extract on* function props → sidecar auto-gen URL + inline JS
      let attrs = rest
      let sourceAttrs: Record<string, any> | null = null
      let eventPartialUrl: string | undefined
      const hasEventAttrs = Object.keys(rest).some(k => k.charCodeAt(0) === 111 && k.charCodeAt(1) === 110)
      if (hasEventAttrs) sourceAttrs = { ...rest }
      const ctx = getCurrentContext()
      if (ctx?.sidecar) {
        const result = extractEventHandlers(rest, ctx.sidecar, ctx.partialUrl, ctx)
        if (result.handlerIds.length > 0) {
          attrs = result.attrs
          eventPartialUrl = ctx.partialUrl
        }
      } else if (hasEventAttrs) {
        // No sidecar but has on* props — handle ClientFunction objects
        for (const key in rest) {
          if (!Object.prototype.hasOwnProperty.call(rest, key)) continue
          const value = rest[key]
          if (key.charCodeAt(0) === 111 && key.charCodeAt(1) === 110) {
            if (value && typeof value === 'object' && (value as any).__clientFn === true) {
              delete attrs[key]
            }
          }
        }
      }
      if (attrs?.ref !== undefined) {
        const { ref, ...withoutRef } = attrs
        attrs = withoutRef
        if (ref && typeof ref === 'object' && (ref as any).__clientFn === true && ctx?.sidecar) {
          if (typeof (ref as any).withInferredDeps === 'function') {
            ;(ref as any).withInferredDeps(ctx.clientValueRefs?.map(entry => entry.ref) || [], ctx.componentSource)
          }
          const existingClientId = (ref as any).__clientId as string | undefined
          const clientId = existingClientId ?? ctx.sidecar.registerClientFn((ref as any).browserBody, (ref as any).depsJson, (ref as any).isAsync, { serverCallable: (ref as any).__serverCallable === true })
          if (!existingClientId) (ref as any).__clientId = clientId
          attrs['data-rc-ref'] = clientId
        } else if (ref && typeof ref === 'object' && (ref as any).__clientValueRef === true) {
          attrs['data-rc-value-ref'] = JSON.stringify(typeof ref.toJSON === 'function' ? ref.toJSON() : ref)
        }
      }
      const h = new HtmlEleWriter(tag, attrs, childNodes)
      h._sourceAttrs = sourceAttrs
      h._eventPartialUrl = eventPartialUrl
      h.key = key
      return h
    }
  }
}

export function jsxFrag(
  _props: Record<string, any> | null,
  ...children: any[]
): Writer {
  return new SeqWriter(flattenChildren(children))
}

function flattenChildren(children: any): Writer[] {
  if (children === undefined || children === null || children === false) return []
  const nodes: Writer[] = []

  if (Array.isArray(children)) {
    for (const child of children) {
      if (child === null || child === undefined || child === false) continue
      if (typeof child === 'string' || typeof child === 'number') {
        nodes.push(new TextWriter(String(child)))
      } else if (child?._kindSym === SYM_SEQ) {
        // Inline SeqWriter children — no wrapper
        nodes.push(...flattenChildren(child.children))
      } else if (typeof child === 'object' && 'write' in child) {
        nodes.push(child as Writer)
      } else if (Array.isArray(child)) {
        nodes.push(...flattenChildren(child))
      }
    }
  } else if (typeof children === 'string' || typeof children === 'number') {
    nodes.push(new TextWriter(String(children)))
  } else if ((children as any)?._kindSym === SYM_SEQ) {
    nodes.push(...flattenChildren(children.children))
  } else if (typeof children === 'object' && 'write' in children) {
    nodes.push(children as Writer)
  }

  return nodes
}

// Aliases
export const Fragment = Symbol('Fragment')
export const jsxs = jsx
export const jsxDEV = jsx

// Re-export JSX namespace for TypeScript type resolution.
export type { JSX } from './jsx-runtime-types.js'
