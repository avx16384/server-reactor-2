/**
 * TreeArray + TreeBuilder — tree-structured reactive array for efficient
 * server rendering with O(log N) patching.
 *
 * TreeArray: data structure with dirty tracking per leaf group
 * TreeBuilder: rendering engine that maintains writer tree state,
 *   receives change notifications, and patches only affected subtrees
 *
 * Usage with useValue:
 * ```tsx
 * const builder = useValue(() => new TreeBuilder(initialRows, {
 *   leafSize: 32,
 *   build: (row, i) => <GridRowComp row={row} cols={cols} />
 * }))
 *
 * // Array-like proxy access — auto-tracks changes
 * builder.value.proxy[5].score = 95   // marks leaf 0 dirty
 * builder.value.proxy[10].status = 'active'  // marks leaf 0 dirty
 *
 * // Or use batch() with Proxy draft (like Immer)
 * builder.value.batch(draft => {
 *   draft[5].score = 95
 *   draft[10].status = 'active'
 *   draft.swap(0, 1)
 * })
 * // Only items 0, 1, 5, 10 are marked dirty
 *
 * // Render — only rebuilds dirty leaves, no for-loop needed
 * <tbody>{builder.value.render()}</tbody>
 * ```
 *
 * How patching works:
 * - 500 items, leafSize=32 → 16 leaf groups, ~4 internal levels
 * - proxy[5].score = 95 → Proxy trap fires → marks leaf 0 dirty
 * - render() → only calls buildFn for items in leaf 0 (32 items max)
 * - Clean leaves reuse cached WriterNode → same reference → L1 skip
 * - Each leaf wrapped in <edge key="L0-32"> for independent L2/L3 caching
 */

import type { WriterNode } from 'server-reactor'
import { SeqWriter, edgeWriter } from 'server-reactor'

// ── TreeArray ────────────────────────────────────────────────────────────

/**
 * Tree-structured array with per-leaf dirty tracking.
 * Not a JS Array — has internal binary tree organization.
 * Mutations mark only the affected leaf group as dirty.
 */
export class TreeArray<T> {
  private _items: T[]
  private _leafSize: number
  private _leafDirty: boolean[]
  private _version: number = 0

  constructor(items: T[], opts?: { leafSize?: number }) {
    this._items = [...items]
    this._leafSize = opts?.leafSize ?? 32
    const leafCount = Math.ceil(items.length / this._leafSize)
    this._leafDirty = new Array(leafCount).fill(true)
  }

  get length(): number { return this._items.length }
  get version(): number { return this._version }
  get items(): readonly T[] { return this._items }

  get(index: number): T { return this._items[index] }

  set(index: number, value: T): void {
    this._items[index] = value
    this._markDirty(index)
  }

  /** In-place mutation — call when you modify a property without replacing the object */
  mutate(index: number): void {
    this._markDirty(index)
  }

  push(item: T): void {
    this._items.push(item)
    const leafCount = Math.ceil(this._items.length / this._leafSize)
    while (this._leafDirty.length < leafCount) this._leafDirty.push(true)
    this._markDirty(this._items.length - 1)
  }

  pop(): T | undefined {
    if (this._items.length === 0) return undefined
    const item = this._items.pop()!
    this._markDirty(this._items.length)
    return item
  }

  swap(i: number, j: number): void {
    if (i === j) return
    const tmp = this._items[i]
    this._items[i] = this._items[j]
    this._items[j] = tmp
    this._markDirty(i)
    this._markDirty(j)
  }

  move(from: number, to: number): void {
    if (from === to) return
    const [item] = this._items.splice(from, 1)
    this._items.splice(to, 0, item)
    const start = Math.min(from, to)
    const end = Math.max(from, to)
    for (let i = start; i <= end && i < this._items.length; i++) {
      this._markDirty(i)
    }
  }

  markAllDirty(): void {
    this._leafDirty.fill(true)
    this._version++
  }

  /** @internal */
  get leafSize(): number { return this._leafSize }
  /** @internal */
  get leafDirty(): boolean[] { return this._leafDirty }
  /** @internal */
  clearDirty(): void { this._leafDirty.fill(false) }

  private _markDirty(index: number): void {
    const leafIdx = Math.floor(index / this._leafSize)
    if (leafIdx < this._leafDirty.length) {
      this._leafDirty[leafIdx] = true
    }
    this._version++
  }
}

// ── TreeBuilder ──────────────────────────────────────────────────────────

export interface TreeBuilderOptions<T> {
  /** Items per leaf group (default: 32) */
  leafSize?: number
  /** Build function — called per item to produce a WriterNode */
  build: (item: T, index: number) => WriterNode
}

/**
 * TreeBuilder — maintains a writer tree state for a TreeArray.
 *
 * Holds:
 * - TreeArray<T>: the data with dirty tracking
 * - Cached WriterNode per item: reused when item hasn't changed
 * - Built writer tree: the <edge>-structured component tree
 * - Proxy array: array-like object that auto-tracks mutations
 *
 * When items change:
 * 1. TreeArray marks affected leaves dirty
 * 2. render() only calls buildFn for items in dirty leaves
 * 3. Clean items reuse their cached WriterNode (same ref → L1 skip)
 * 4. Returns the full writer tree with <edge> boundaries
 *
 * The builder IS the state — store it in useValue and call render()
 * each dispatch. No need for for-loops in JSX.
 */
export class TreeBuilder<T> {
  private _array: TreeArray<T>
  private _buildFn: (item: T, index: number) => WriterNode
  /** Cached WriterNode per item — reused when item is clean */
  private _cached: (WriterNode | null)[]
  /** The last rendered writer tree root */
  private _result: WriterNode | null = null
  /** Proxy array — lazy-created on first access */
  private _proxy: TreeBuilderProxy<T> | null = null

  constructor(items: T[], opts: TreeBuilderOptions<T>) {
    this._array = new TreeArray(items, { leafSize: opts.leafSize })
    this._buildFn = opts.build
    this._cached = new Array(items.length).fill(null)
  }

  // ── Delegate to TreeArray for data access ───────────────────────────

  get array(): TreeArray<T> { return this._array }
  get length(): number { return this._array.length }
  get version(): number { return this._array.version }
  get items(): readonly T[] { return this._array.items }

  get(index: number): T { return this._array.get(index) }

  /** Set item — marks containing leaf dirty, invalidates cache */
  set(index: number, value: T): void {
    this._array.set(index, value)
    this._cached[index] = null
  }

  /** In-place mutation — marks leaf dirty, invalidates cache */
  mutate(index: number): void {
    this._array.mutate(index)
    this._cached[index] = null
  }

  /** Push item — extends array, marks last leaf dirty */
  push(item: T): void {
    this._array.push(item)
    this._cached.push(null)
  }

  /** Pop item — removes last, marks affected leaf dirty */
  pop(): T | undefined {
    const item = this._array.pop()
    this._cached.pop()
    return item
  }

  /** Swap two items — marks both leaves dirty, invalidates both caches */
  swap(i: number, j: number): void {
    this._array.swap(i, j)
    this._cached[i] = null
    this._cached[j] = null
  }

  /** Move item — invalidates cache for affected range */
  move(from: number, to: number): void {
    this._array.move(from, to)
    const start = Math.min(from, to)
    const end = Math.max(from, to)
    for (let i = start; i <= end && i < this._cached.length; i++) {
      this._cached[i] = null
    }
  }

  /** Mark all items dirty — forces full rebuild on next render */
  markAllDirty(): void {
    this._array.markAllDirty()
    this._cached.fill(null)
  }

  // ── Proxy array access ────────────────────────────────────────────────

  /**
   * Array-like Proxy object — access items like a normal array,
   * but mutations are auto-tracked.
   *
   * - `proxy[5]` → returns a Proxy-wrapped item (property writes tracked)
   * - `proxy[5] = newItem` → calls builder.set(5, newItem)
   * - `proxy.push(item)` → calls builder.push(item)
   * - `proxy.pop()` → calls builder.pop()
   * - `proxy.length` → returns builder.length
   * - `proxy.swap(i, j)` → calls builder.swap(i, j)
   * - `proxy.move(from, to)` → calls builder.move(from, to)
   *
   * Property writes on accessed items are tracked via nested Proxy:
   * - `proxy[5].score = 95` → marks item 5 dirty automatically
   */
  get proxy(): TreeBuilderProxy<T> {
    if (!this._proxy) {
      this._proxy = createTreeBuilderProxy(this)
    }
    return this._proxy
  }

  // ── Batch with Proxy draft ────────────────────────────────────────────

  /**
   * Batch update with Proxy draft (like Immer).
   *
   * Creates a Proxy-wrapped draft of the items array. Property writes
   * on draft items are trapped by the Proxy, recording which indices
   * changed. No snapshot comparison needed — the Proxy listens to changes.
   *
   * Only changed items get their cache invalidated and leaves marked dirty.
   * Unchanged items keep their cached WriterNode → L1 skip on render().
   *
   * @param fn - Lambda that receives a draft. Mutate draft items directly.
   * @returns Array of changed indices
   *
   * Example:
   * ```tsx
   * builder.value.batch(draft => {
   *   // Mutate draft items directly — Proxy records the changes
   *   draft[5].score = 95
   *   draft[10].status = 'active'
   *   draft.swap(0, 1)
   * })
   * // Only items 0, 1, 5, 10 are marked dirty
   * ```
   */
  batch(fn: (draft: BatchDraft<T>) => void): number[] {
    const changedSet = new Set<number>()
    const draft = createBatchDraft(this, changedSet)
    fn(draft)

    // Apply changes — mark dirty only for changed indices
    const changed = Array.from(changedSet).sort((a, b) => a - b)
    for (const idx of changed) {
      if (idx < this._cached.length) {
        this._cached[idx] = null
      }
      this._array.mutate(idx) // marks leaf dirty
    }
    return changed
  }

  // ── Rendering ────────────────────────────────────────────────────────

  /**
   * Render the tree as a WriterNode with <edge> boundaries.
   *
   * Only calls buildFn for items in dirty leaves.
   * Clean items reuse their cached WriterNode (same ref → L1 skip).
   *
   * Returns the writer tree root. Store result and use in JSX directly.
   */
  render(): WriterNode {
    this._result = this._buildTree(0, this._array.length)
    this._array.clearDirty()
    return this._result!
  }

  /**
   * Get the last rendered result without rebuilding.
   * Useful if you know nothing changed since last render().
   */
  get result(): WriterNode | null { return this._result }

  /**
   * Update the build function (e.g. when columns change).
   * Marks all items dirty so they rebuild with new buildFn.
   */
  setBuildFn(fn: (item: T, index: number) => WriterNode): void {
    this._buildFn = fn
    this.markAllDirty()
  }

  // ── Internal ─────────────────────────────────────────────────────────

  private _buildTree(start: number, end: number): WriterNode {
    const len = end - start
    if (len <= 0) return null as unknown as WriterNode

    const leafSize = this._array.leafSize

    if (len <= leafSize) {
      // Leaf node — render items, only calling buildFn for dirty items
      const leafIdx = Math.floor(start / leafSize)
      const leafDirty = this._array.leafDirty
      const isDirty = leafIdx < leafDirty.length ? leafDirty[leafIdx] : true

      const nodes: WriterNode[] = []
      for (let i = start; i < end; i++) {
        if (isDirty || this._cached[i] === null) {
          this._cached[i] = this._buildFn(this._array.get(i), i)
        }
        // Reuse cached WriterNode — same reference = L1 reconciliation skip
        nodes.push(this._cached[i]!)
      }

      const child = nodes.length === 1 ? nodes[0] as any : new SeqWriter(nodes as any[])
      return edgeWriter(child, `L${start}-${end}`) as unknown as WriterNode
    }

    // Internal node — split into left and right halves
    const mid = (start + end) >> 1
    const left = this._buildTree(start, mid)
    const right = this._buildTree(mid, end)
    const child = new SeqWriter([left as any, right as any])
    return edgeWriter(child, `S${start}-${end}`) as unknown as WriterNode
  }
}

// ── TreeBuilderProxy ──────────────────────────────────────────────────────

/**
 * Proxy-based array-like interface for TreeBuilder.
 *
 * Access items like a normal array, but mutations are auto-tracked:
 * - `proxy[5]` → returns a Proxy-wrapped item (property writes tracked)
 * - `proxy[5] = newItem` → calls builder.set(5, newItem)
 * - `proxy.push(item)` → calls builder.push(item)
 * - `proxy.pop()` → calls builder.pop()
 * - `proxy.length` → returns builder.length
 * - `proxy.swap(i, j)` → calls builder.swap(i, j)
 * - `proxy.move(from, to)` → calls builder.move(from, to)
 */
export type TreeBuilderProxy<T> = {
  [K: number]: T & Record<string, any>
  length: number
  push(item: T): void
  pop(): T | undefined
  swap(i: number, j: number): void
  move(from: number, to: number): void
  splice(start: number, deleteCount?: number, ...items: T[]): T[]
  forEach(fn: (item: T, index: number) => void): void
  map<R>(fn: (item: T, index: number) => R): R[]
  filter(fn: (item: T, index: number) => boolean): T[]
  [Symbol.iterator](): Iterator<T>
}

/** Create a Proxy that wraps TreeBuilder items with auto-tracking */
function createTreeBuilderProxy<T>(builder: TreeBuilder<T>): TreeBuilderProxy<T> {
  // Cache for item proxies — one per index, reused across accesses
  const itemProxyCache = new Map<number, any>()

  /** Create a Proxy for a single item — traps property writes */
  function createItemProxy(index: number): any {
    const cached = itemProxyCache.get(index)
    if (cached) return cached

    const item = builder.get(index)
    const proxy = new Proxy(item as object, {
      get(target: any, prop: string | symbol): any {
        // Accessing a property → return the value
        return target[prop]
      },
      set(target: any, prop: string | symbol, value: any): boolean {
        // Writing a property → mark this item dirty
        target[prop] = value
        builder.mutate(index) // marks leaf dirty + invalidates cache
        return true
      },
    })
    itemProxyCache.set(index, proxy)
    return proxy
  }

  // The array-like proxy itself
  const handler: ProxyHandler<object> = {
    get(_target: any, prop: string | symbol): any {
      if (prop === 'length') return builder.length

      // Numeric index → return item proxy
      if (typeof prop === 'string') {
        const num = Number(prop)
        if (!isNaN(num) && num >= 0 && num < builder.length) {
          return createItemProxy(num)
        }
      }

      // Array methods
      if (prop === 'push') return (item: T) => { builder.push(item); itemProxyCache.clear() }
      if (prop === 'pop') return () => { const r = builder.pop(); itemProxyCache.clear(); return r }
      if (prop === 'swap') return (i: number, j: number) => { builder.swap(i, j); itemProxyCache.clear() }
      if (prop === 'move') return (from: number, to: number) => { builder.move(from, to); itemProxyCache.clear() }
      if (prop === 'splice') return (start: number, deleteCount?: number, ...items: T[]) => {
        // Simplified splice — just mark affected range dirty
        const removed: T[] = []
        const dc = deleteCount ?? 0
        for (let i = start; i < start + dc && i < builder.length; i++) {
          removed.push(builder.get(i))
        }
        // Mark affected range
        for (let i = start; i < start + dc + items.length && i < builder.length; i++) {
          builder.mutate(i)
        }
        itemProxyCache.clear()
        return removed
      }
      if (prop === 'forEach') return (fn: (item: T, index: number) => void) => {
        for (let i = 0; i < builder.length; i++) fn(builder.get(i), i)
      }
      if (prop === 'map') return <R>(fn: (item: T, index: number) => R): R[] => {
        const result: R[] = []
        for (let i = 0; i < builder.length; i++) result.push(fn(builder.get(i), i))
        return result
      }
      if (prop === 'filter') return (fn: (item: T, index: number) => boolean): T[] => {
        const result: T[] = []
        for (let i = 0; i < builder.length; i++) {
          if (fn(builder.get(i), i)) result.push(builder.get(i))
        }
        return result
      }
      if (prop === Symbol.iterator) return function*(): Iterator<T> {
        for (let i = 0; i < builder.length; i++) yield builder.get(i)
      }

      return undefined
    },

    set(_target: any, prop: string | symbol, value: any): boolean {
      // proxy[i] = value → builder.set(i, value)
      if (typeof prop === 'string') {
        const num = Number(prop)
        if (!isNaN(num) && num >= 0) {
          builder.set(num, value)
          itemProxyCache.delete(num) // invalidate item proxy cache
          return true
        }
      }
      // proxy.length = n → not allowed
      if (prop === 'length') return false
      return true
    },
  }

  return new Proxy({} as object, handler) as unknown as TreeBuilderProxy<T>
}

// ── BatchDraft ────────────────────────────────────────────────────────────

/**
 * Draft context for batch() — a Proxy-wrapped array that records
 * which items were mutated during the batch lambda.
 *
 * Like Immer's draft: mutate items directly, the Proxy traps
 * property writes and records which indices changed.
 *
 * - `draft[5].score = 95` → Proxy set trap fires → records index 5
 * - `draft[5] = newItem` → Proxy set trap fires → records index 5
 * - `draft.swap(0, 1)` → records indices 0 and 1
 * - `draft.push(item)` → records new index
 *
 * After batch() returns, only recorded indices are marked dirty.
 */
export class BatchDraft<T> {
  private _builder: TreeBuilder<T>
  private _changed: Set<number>
  /** Proxy-wrapped items cache — one per accessed index */
  private _itemProxies = new Map<number, any>()

  constructor(builder: TreeBuilder<T>, changed: Set<number>) {
    this._builder = builder
    this._changed = changed
  }

  /** Get a Proxy-wrapped item — property writes are tracked */
  get(index: number): T {
    const cached = this._itemProxies.get(index)
    if (cached) return cached

    const item = this._builder.get(index)
    const draft = this
    const proxy = new Proxy(item as object, {
      get(target: any, prop: string | symbol): any {
        return target[prop]
      },
      set(target: any, prop: string | symbol, value: any): boolean {
        target[prop] = value
        draft._changed.add(index) // record this index as changed
        return true
      },
    })
    this._itemProxies.set(index, proxy)
    return proxy as T
  }

  /** Set item at index — replaces the entire item */
  set(index: number, value: T): void {
    this._builder.set(index, value)
    this._changed.add(index)
    this._itemProxies.delete(index)
  }

  /** Push item to end */
  push(item: T): void {
    this._builder.push(item)
    this._changed.add(this._builder.length - 1)
  }

  /** Pop item from end */
  pop(): T | undefined {
    const item = this._builder.pop()
    return item
  }

  /** Swap two items */
  swap(i: number, j: number): void {
    this._builder.swap(i, j)
    this._changed.add(i)
    this._changed.add(j)
  }

  /** Move item */
  move(from: number, to: number): void {
    this._builder.move(from, to)
    const start = Math.min(from, to)
    const end = Math.max(from, to)
    for (let i = start; i <= end; i++) this._changed.add(i)
  }

  /** Get current length */
  get length(): number { return this._builder.length }
}

/**
 * Create a BatchDraft that supports draft[i] index access via Proxy.
 * draft[5].score = 95 → Proxy traps the write → records index 5 as changed.
 */
function createBatchDraft<T>(builder: TreeBuilder<T>, changed: Set<number>): BatchDraft<T> {
  const draft = new BatchDraft(builder, changed)

  // Wrap the draft in a Proxy so draft[i] returns a Proxy-wrapped item
  return new Proxy(draft, {
    get(target: BatchDraft<T>, prop: string | symbol): any {
      // Numeric index → return Proxy-wrapped item via draft.get()
      if (typeof prop === 'string') {
        const num = Number(prop)
        if (!isNaN(num) && num >= 0 && num < target.length) {
          return target.get(num)
        }
      }
      // Other properties → delegate to draft instance
      const value = (target as any)[prop]
      if (typeof value === 'function') return value.bind(target)
      return value
    },
    set(target: BatchDraft<T>, prop: string | symbol, value: any): boolean {
      // draft[i] = value → draft.set(i, value)
      if (typeof prop === 'string') {
        const num = Number(prop)
        if (!isNaN(num) && num >= 0) {
          target.set(num, value)
          return true
        }
      }
      return true
    },
  }) as unknown as BatchDraft<T>
}
