/**
 * Change notification types for observable collections.
 *
 * Inspired by C# ObservableCollection + INotifyCollectionChanged,
 * but adapted for server-reactor's fine-grained reactivity:
 *
 * - ChangeCollector: receives change records, transfers them to a container
 * - Container (HookContext, TreeBuilder, etc.) decides what to invalidate
 * - No full rebuild — only affected items/keys/indices are marked dirty
 *
 * Flow:
 *   ObservableCollection.mutate() → ChangeCollector.collect(change) → Container.notify(changes)
 */

// ── Change Types ────────────────────────────────────────────────────────

export enum ChangeKind {
  /** Item added at index/key */
  Add = 'add',
  /** Item removed from index/key */
  Remove = 'remove',
  /** Item replaced at index/key */
  Replace = 'replace',
  /** Item moved from one index to another */
  Move = 'move',
  /** Item value changed at index/key (in-place mutation) */
  ValueChange = 'valueChange',
  /** Bulk reset — all items changed */
  Reset = 'reset',
  /** Key added to dictionary */
  KeyAdded = 'keyAdded',
  /** Key removed from dictionary */
  KeyRemoved = 'keyRemoved',
  /** Value at key changed */
  KeyValueChange = 'keyValueChange',
}

/** Base change record */
export interface ChangeRecord {
  kind: ChangeKind
  /** Which collection emitted this change */
  source?: IObservableCollection
}

/** List change record — tracks index-based changes */
export interface ListChangeRecord<T = any> extends ChangeRecord {
  kind: ChangeKind.Add | ChangeKind.Remove | ChangeKind.Replace | ChangeKind.Move | ChangeKind.ValueChange | ChangeKind.Reset
  /** Index affected */
  index: number
  /** Old value (for Replace/Remove) */
  oldValue?: T
  /** New value (for Add/Replace/ValueChange) */
  newValue?: T
  /** For Move: the old index */
  oldIndex?: number
  /** For Move: the new index */
  newIndex?: number
  /** For Reset: all old items */
  oldItems?: T[]
  /** For Reset: all new items */
  newItems?: T[]
}

/** Dictionary change record — tracks key-based changes */
export interface DictChangeRecord<K = any, V = any> extends ChangeRecord {
  kind: ChangeKind.KeyAdded | ChangeKind.KeyRemoved | ChangeKind.KeyValueChange | ChangeKind.Reset
  /** Key affected */
  key: K
  /** Old value (for KeyValueChange/KeyRemoved) */
  oldValue?: V
  /** New value (for KeyValueChange/KeyAdded) */
  newValue?: V
}

/** Set change record — tracks element add/remove */
export interface SetChangeRecord<T = any> extends ChangeRecord {
  kind: ChangeKind.Add | ChangeKind.Remove | ChangeKind.Reset
  /** Element affected */
  element: T
}

/** Union of all change record types */
export type AnyChangeRecord = ListChangeRecord | DictChangeRecord | SetChangeRecord

// ── ChangeCollector Interface ───────────────────────────────────────────

/**
 * ChangeCollector — receives change records from observable collections.
 *
 * The collector is the bridge between the collection and the container.
 * It accumulates changes during a batch, then transfers them to the
 * container for processing.
 *
 * C# analogy: INotifyCollectionChanged handler
 * React analogy: setState's batching mechanism
 *
 * Usage:
 *   const collector = new BatchChangeCollector()
 *   const list = new ObservableList([1, 2, 3], { collector })
 *   list.push(4)        // collector receives Add(3, 4)
 *   list.set(0, 99)     // collector receives Replace(0, 1, 99)
 *   collector.flush()   // transfers all changes to container
 */
export interface ChangeCollector {
  /** Collect a change record from an observable collection */
  collect(change: AnyChangeRecord): void
  /** Flush accumulated changes to the container */
  flush(): AnyChangeRecord[]
  /** Reset the collector — discard unflushed changes */
  reset(): void
  /** Check if there are pending changes */
  readonly hasChanges: boolean
}

// ── IObservableCollection ───────────────────────────────────────────────

/**
 * Base interface for all observable collections.
 *
 * Any collection that emits change records implements this.
 * The container (HookContext, TreeBuilder, etc.) can subscribe
 * to changes via the collector.
 */
export interface IObservableCollection {
  /** The change collector for this collection */
  readonly collector: ChangeCollector
  /** Subscribe to changes with a callback */
  onChange(callback: (changes: AnyChangeRecord[]) => void): () => void
  /** Version counter — incremented on every change */
  readonly version: number
}

// ── BatchChangeCollector ─────────────────────────────────────────────────

/**
 * Default ChangeCollector implementation — batches changes and flushes on demand.
 *
 * This is the standard collector for server-reactor integration:
 * - During a dispatch, mutations accumulate changes
 * - After dispatch, flush() transfers changes to HookContext
 * - HookContext uses changes for fine-grained invalidation
 */
export class BatchChangeCollector implements ChangeCollector {
  private _changes: AnyChangeRecord[] = []
  private _subscribers: Array<(changes: AnyChangeRecord[]) => void> = []

  collect(change: AnyChangeRecord): void {
    this._changes.push(change)
  }

  flush(): AnyChangeRecord[] {
    const changes = this._changes
    this._changes = []
    if (changes.length > 0) {
      for (const sub of this._subscribers) {
        sub(changes)
      }
    }
    return changes
  }

  reset(): void {
    this._changes = []
  }

  get hasChanges(): boolean {
    return this._changes.length > 0
  }

  /** Subscribe to flush events — called with the flushed changes */
  subscribe(callback: (changes: AnyChangeRecord[]) => void): () => void {
    this._subscribers.push(callback)
    return () => {
      const idx = this._subscribers.indexOf(callback)
      if (idx >= 0) this._subscribers.splice(idx, 1)
    }
  }
}

// ── DirectChangeCollector ───────────────────────────────────────────────

/**
 * Direct collector — immediately notifies on every change.
 * No batching. Use for real-time scenarios where every mutation
 * must be processed immediately.
 */
export class DirectChangeCollector implements ChangeCollector {
  private _subscribers: Array<(change: AnyChangeRecord) => void> = []
  private _pendingCount = 0

  collect(change: AnyChangeRecord): void {
    this._pendingCount++
    for (const sub of this._subscribers) {
      sub(change)
    }
  }

  flush(): AnyChangeRecord[] {
    this._pendingCount = 0
    return []
  }

  reset(): void {
    this._pendingCount = 0
  }

  get hasChanges(): boolean {
    return this._pendingCount > 0
  }

  /** Subscribe to individual change events */
  subscribe(callback: (change: AnyChangeRecord) => void): () => void {
    this._subscribers.push(callback)
    return () => {
      const idx = this._subscribers.indexOf(callback)
      if (idx >= 0) this._subscribers.splice(idx, 1)
    }
  }
}
