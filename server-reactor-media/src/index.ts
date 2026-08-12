import type {
  PipelineGraph,
  PipelineNode,
  NodeData,
  NodeKind,
  NodeHandler,
  NodeErrorHandler,
} from 'server-reactor-media-native'

// ── Context ────────────────────────────────────────────────────────────

export type { NodeData, NodeKind, NodeHandler, NodeErrorHandler }

export interface MediaContext {
  graph: PipelineGraph
  nodes: Map<string, PipelineNode>
  sources: Map<string, PipelineNode>
}

// ── Provider ────────────────────────────────────────────────────────────

let _ctx: MediaContext | null = null

export function provideMedia(graph: PipelineGraph): MediaContext {
  const ctx: MediaContext = {
    graph,
    nodes: new Map(),
    sources: new Map(),
  }
  _ctx = ctx
  return ctx
}

export function disposeMedia(): void {
  if (_ctx) {
    for (const id of _ctx.nodes.keys()) {
      _ctx.graph.removeNode(id)
    }
    _ctx.nodes.clear()
    _ctx.sources.clear()
    _ctx = null
  }
}

export function getMediaContext(): MediaContext {
  if (!_ctx) throw new Error('No MediaContext — call provideMedia() first')
  return _ctx
}

// ── useSource ───────────────────────────────────────────────────────────
//
// Get or create a source node by key. Reuses existing source if same key.
// This is the entry point for data flowing into the pipeline.

export function useSource(key: string, onError?: NodeErrorHandler): PipelineNode {
  const ctx = getMediaContext()
  const existing = ctx.sources.get(key)
  if (existing) return existing

  const node = ctx.graph.createNode(key, 'source', undefined, onError)
  if (!node) throw new Error(`Failed to create source node: ${key}`)
  ctx.sources.set(key, node)
  ctx.nodes.set(key, node)
  return node
}

// ── useNode ────────────────────────────────────────────────────────────
//
// Get or create a node by id. If the node already exists, returns it.
// If not, creates it with the given kind and handler.

export function useNode(
  id: string,
  kind: NodeKind,
  handler?: NodeHandler,
  onError?: NodeErrorHandler,
): PipelineNode {
  const ctx = getMediaContext()
  const existing = ctx.nodes.get(id)
  if (existing) return existing

  const node = ctx.graph.createNode(id, kind, handler, onError)
  if (!node) throw new Error(`Failed to create node: ${id}`)
  ctx.nodes.set(id, node)
  return node
}

// ── useTransform ────────────────────────────────────────────────────────
//
// Shortcut for useNode(id, 'transform', handler)

export function useTransform(
  id: string,
  handler: NodeHandler,
  onError?: NodeErrorHandler,
): PipelineNode {
  return useNode(id, 'transform', handler, onError)
}

// ── useSink ─────────────────────────────────────────────────────────────
//
// Shortcut for useNode(id, 'sink', handler)

export function useSink(
  id: string,
  handler: NodeHandler,
  onError?: NodeErrorHandler,
): PipelineNode {
  return useNode(id, 'sink', handler, onError)
}

// ── wire ─────────────────────────────────────────────────────────────────
//
// Connect two nodes. Accepts PipelineNode objects or string ids.
// Returns true if wired successfully.

export function wire(from: PipelineNode | string, to: PipelineNode | string): boolean {
  const ctx = getMediaContext()
  const fromId = typeof from === 'string' ? from : from.id()
  const toId = typeof to === 'string' ? to : to.id()
  return ctx.graph.wire(fromId, toId)
}

// ── unwire ───────────────────────────────────────────────────────────────

export function unwire(from: PipelineNode | string, to: PipelineNode | string): boolean {
  const ctx = getMediaContext()
  const fromId = typeof from === 'string' ? from : from.id()
  const toId = typeof to === 'string' ? to : to.id()
  return ctx.graph.unwire(fromId, toId)
}

// ── query helpers ────────────────────────────────────────────────────────

export function queryReceivers(node: PipelineNode | string): string[] {
  if (typeof node === 'string') {
    const ctx = getMediaContext()
    const n = ctx.nodes.get(node)
    if (!n) return []
    return n.queryReceivers()
  }
  return node.queryReceivers()
}

export function querySources(node: PipelineNode | string): string[] {
  if (typeof node === 'string') {
    const ctx = getMediaContext()
    const n = ctx.nodes.get(node)
    if (!n) return []
    return n.querySources()
  }
  return node.querySources()
}

export function allWires(): Array<{ from: string; to: string }> {
  return getMediaContext().graph.allWires()
}

export function allNodeIds(): string[] {
  return getMediaContext().graph.allNodeIds()
}

export function findSources(): string[] {
  return getMediaContext().graph.findByKind('source')
}

export function findTransforms(): string[] {
  return getMediaContext().graph.findByKind('transform')
}

export function findSinks(): string[] {
  return getMediaContext().graph.findByKind('sink')
}

// ── emit / push ──────────────────────────────────────────────────────────

export function emit(source: PipelineNode | string, data: NodeData): void {
  if (typeof source === 'string') {
    getMediaContext().graph.emit(source, data)
  } else {
    source.emit(data)
  }
}

export function push(target: PipelineNode | string, data: NodeData): void {
  if (typeof target === 'string') {
    getMediaContext().graph.push(target, data)
  } else {
    target.push(data)
  }
}
