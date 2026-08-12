/**
 * useObservable — server-reactor hook for observable collections.
 *
 * Integrates observable collections with the reactor's HookContext:
 * - Auto-marks context dirty when collection changes
 * - Provides fine-grained change info for TreeBuilder and other consumers
 * - Supports ObservableList, ObservableDictionary, ObservableSet
 *
 * Usage:
 *   const games = useObservable(() => new ObservableDictionary<string, Game>())
 *   games.set('id1', newGame)  // auto-marks dirty, emits KeyValueChange
 *   // Only the 'id1' key is invalidated — no full rebuild
 *
 *   const rows = useObservable(() => new ObservableList<Row>(initialRows))
 *   rows.push(newRow)          // auto-marks dirty, emits Add
 *   // Only the new row needs rendering
 */

import type { IObservableCollection, AnyChangeRecord, ChangeCollector } from './change-collector.js'
import { BatchChangeCollector } from './change-collector.js'
import { getCurrentContext } from 'server-reactor'

// Lazy import server-reactor types — optional peer dependency
type HookContext = import('./hook-context-types.js').HookContext

/**
 * useObservable — create an observable collection that auto-marks the reactor dirty.
 *
 * This is the primary integration point between server-reactor-observable
 * and server-reactor. It:
 * 1. Creates the collection with a collector wired to HookContext
 * 2. Auto-marks context.dirty = true on any mutation
 * 3. Stores pending changes in context for fine-grained invalidation
 *
 * If server-reactor is not available (no peer dependency), the collection
 * still works — changes are collected but not wired to any context.
 */
export function useObservable<T extends IObservableCollection>(
  factory: (collector: ChangeCollector) => T,
): T {
  // Try to get the current hook context from server-reactor
  const ctx = _tryGetContext()
  const collector = ctx ? new HookContextCollector(ctx) : new BatchChangeCollector()
  const collection = factory(collector)

  // If we have a context, store the collection for change inspection
  if (ctx) {
    const key = `observable_${ctx.hookIndex - 1}`
    ctx.memos.set(key, { value: collection, deps: [] })
  }

  return collection
}

/**
 * HookContextCollector — ChangeCollector that wires into server-reactor's HookContext.
 *
 * On every collect():
 * - Sets context.dirty = true (triggers cache invalidation)
 * - Stores the change record in context.__pendingChanges for fine-grained access
 *
 * On flush():
 * - Returns all pending changes
 * - Clears the pending list
 */
class HookContextCollector implements ChangeCollector {
  private _ctx: HookContext
  private _changes: AnyChangeRecord[] = []

  constructor(ctx: HookContext) {
    this._ctx = ctx
  }

  collect(change: AnyChangeRecord): void {
    this._changes.push(change)
    // Auto-mark the context dirty — triggers cache invalidation
    this._ctx.dirty = true
    // Store pending changes for fine-grained access
    ;(this._ctx as any).__pendingChanges = this._changes
  }

  flush(): AnyChangeRecord[] {
    const changes = this._changes
    this._changes = []
    delete (this._ctx as any).__pendingChanges
    return changes
  }

  reset(): void {
    this._changes = []
    delete (this._ctx as any).__pendingChanges
  }

  get hasChanges(): boolean {
    return this._changes.length > 0
  }
}

/**
 * Get pending changes from the current hook context.
 * Returns empty array if no changes or no context.
 */
export function getPendingChanges(): AnyChangeRecord[] {
  const ctx = _tryGetContext()
  if (!ctx) return []
  return (ctx as any).__pendingChanges ?? []
}

/**
 * Get changed keys from pending changes (for ObservableDictionary).
 * Returns a Set of keys that were added, changed, or removed.
 */
export function getChangedKeys<K = any>(): Set<K> {
  const changes = getPendingChanges()
  const keys = new Set<K>()
  for (const change of changes) {
    if ('key' in change && change.key !== undefined) {
      keys.add(change.key as K)
    }
  }
  return keys
}

/**
 * Get changed indices from pending changes (for ObservableList).
 * Returns a Set of indices that were added, replaced, or mutated.
 */
export function getChangedIndices(): Set<number> {
  const changes = getPendingChanges()
  const indices = new Set<number>()
  for (const change of changes) {
    if ('index' in change && typeof change.index === 'number' && change.index >= 0) {
      indices.add(change.index)
    }
  }
  return indices
}

// ── Internal ────────────────────────────────────────────────────────────

/**
 * Try to get the current HookContext from server-reactor.
 * Returns null if server-reactor is not available or no context is active.
 */
function _tryGetContext(): HookContext | null {
  try {
    return getCurrentContext() as HookContext | null
  } catch {
    // Optional peer dependency integration only.
  }
  return null
}
