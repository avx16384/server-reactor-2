/**
 * ObservableDictionary<K,V> — observable Map replacement with key-level change notification.
 *
 * Unlike raw Map where useMutableState + markDirty() marks EVERYTHING dirty,
 * ObservableDictionary tells the container exactly which keys changed.
 * This enables fine-grained invalidation — only components that depend on
 * the changed keys need to re-render.
 *
 * Performance vs raw Map:
 * - Read (get/has): identical — delegates to internal Map
 * - Write (set/delete): +1 function call per mutation
 * - Iteration: identical — delegates to internal Map
 * - The overhead is negligible; the savings from avoiding full rebuild are massive
 *
 * Usage:
 *   const dict = new ObservableDictionary<string, Game>()
 *   dict.set('game1', game1)     // collector receives KeyAdded
 *   dict.set('game1', updated)   // collector receives KeyValueChange
 *   dict.delete('game1')         // collector receives KeyRemoved
 *   // Only the 'game1' key is marked dirty — other keys stay cached
 */

import {
  ChangeKind,
  ChangeCollector,
  BatchChangeCollector,
  IObservableCollection,
  DictChangeRecord,
  AnyChangeRecord,
} from './change-collector.js'

export interface ObservableDictionaryOptions {
  collector?: ChangeCollector
}

export class ObservableDictionary<K, V> implements IObservableCollection, Iterable<[K, V]> {
  private _map: Map<K, V>
  private _collector: ChangeCollector
  private _version: number = 0
  private _subscribers: Array<(changes: AnyChangeRecord[]) => void> = []

  constructor(entries?: Iterable<[K, V]>, opts?: ObservableDictionaryOptions) {
    this._map = new Map(entries)
    this._collector = opts?.collector ?? new BatchChangeCollector()
  }

  // ── IObservableCollection ──────────────────────────────────────────

  get collector(): ChangeCollector { return this._collector }
  get version(): number { return this._version }

  onChange(callback: (changes: AnyChangeRecord[]) => void): () => void {
    this._subscribers.push(callback)
    return () => {
      const idx = this._subscribers.indexOf(callback)
      if (idx >= 0) this._subscribers.splice(idx, 1)
    }
  }

  // ── Read operations (no change notification) ──────────────────────

  get size(): number { return this._map.size }

  get(key: K): V | undefined {
    return this._map.get(key)
  }

  has(key: K): boolean {
    return this._map.has(key)
  }

  /** Get value or throw if missing — like C# Dictionary indexer */
  getValue(key: K): V {
    const val = this._map.get(key)
    if (val === undefined && !this._map.has(key)) {
      throw new RangeError(`ObservableDictionary: key not found`)
    }
    return val!
  }

  /** Get value or default — like C# Dictionary.TryGetValue */
  getOrDefault(key: K, defaultValue: V): V {
    return this._map.has(key) ? this._map.get(key)! : defaultValue
  }

  keys(): IterableIterator<K> {
    return this._map.keys()
  }

  values(): IterableIterator<V> {
    return this._map.values()
  }

  entries(): IterableIterator<[K, V]> {
    return this._map.entries()
  }

  forEach(fn: (value: V, key: K, map: Map<K, V>) => void): void {
    this._map.forEach(fn)
  }

  [Symbol.iterator](): IterableIterator<[K, V]> {
    return this._map[Symbol.iterator]()
  }

  // ── Write operations (emit change records) ─────────────────────────

  /** Set key-value pair — emits KeyAdded or KeyValueChange */
  set(key: K, value: V): void {
    const existed = this._map.has(key)
    const oldValue = existed ? this._map.get(key) : undefined
    this._map.set(key, value)

    if (existed) {
      this._emit({
        kind: ChangeKind.KeyValueChange,
        key,
        oldValue,
        newValue: value,
      })
    } else {
      this._emit({
        kind: ChangeKind.KeyAdded,
        key,
        newValue: value,
      })
    }
  }

  /** Delete key — emits KeyRemoved */
  delete(key: K): boolean {
    if (!this._map.has(key)) return false
    const oldValue = this._map.get(key)
    const result = this._map.delete(key)
    if (result) {
      this._emit({
        kind: ChangeKind.KeyRemoved,
        key,
        oldValue,
      })
    }
    return result
  }

  /** In-place mutation — marks key as changed without replacing the value */
  mutate(key: K): void {
    if (!this._map.has(key)) return
    this._emit({
      kind: ChangeKind.KeyValueChange,
      key,
    })
  }

  /** Clear all entries — emits Reset */
  clear(): void {
    this._map.clear()
    this._emit({
      kind: ChangeKind.Reset,
      key: undefined as any,
    })
  }

  /** Replace all entries — emits Reset */
  reset(entries: Iterable<[K, V]>): void {
    this._map = new Map(entries)
    this._emit({
      kind: ChangeKind.Reset,
      key: undefined as any,
    })
  }

  /** Update value in-place — like C# Dictionary indexer with callback */
  update(key: K, updater: (value: V) => V): void {
    if (!this._map.has(key)) return
    const oldValue = this._map.get(key)!
    const newValue = updater(oldValue)
    this._map.set(key, newValue)
    this._emit({
      kind: ChangeKind.KeyValueChange,
      key,
      oldValue,
      newValue,
    })
  }

  /** Compute if absent — like C# Dictionary.GetOrAdd */
  getOrAdd(key: K, factory: () => V): V {
    if (this._map.has(key)) return this._map.get(key)!
    const value = factory()
    this.set(key, value)
    return value
  }

  /** Set multiple entries at once — emits Reset */
  setRange(entries: Iterable<[K, V]>): void {
    for (const [key, value] of entries) {
      this._map.set(key, value)
    }
    this._emit({
      kind: ChangeKind.Reset,
      key: undefined as any,
    })
  }

  /** Delete multiple keys at once — emits KeyRemoved per key */
  deleteRange(keys: Iterable<K>): void {
    for (const key of keys) {
      this.delete(key)
    }
  }

  // ── Batch ──────────────────────────────────────────────────────────

  /**
   * Batch update — collect all changes, then flush once.
   * The callback receives a mutable reference to the internal Map.
   * After the callback, a Reset change is emitted.
   */
  batch(fn: (map: Map<K, V>) => void): void {
    fn(this._map)
    this._emit({
      kind: ChangeKind.Reset,
      key: undefined as any,
    })
  }

  // ── Internal ───────────────────────────────────────────────────────

  private _emit(change: DictChangeRecord<K, V>): void {
    this._version++
    change.source = this
    this._collector.collect(change)
  }

  /** Flush the collector and return changes */
  flush(): AnyChangeRecord[] {
    const changes = this._collector.flush()
    if (changes.length > 0) {
      for (const sub of this._subscribers) {
        sub(changes)
      }
    }
    return changes
  }

  // ── Conversion ─────────────────────────────────────────────────────

  /** Convert to plain Map */
  toMap(): Map<K, V> {
    return new Map(this._map)
  }

  /** Convert to plain object (string keys only) */
  toObject(): Record<string, V> {
    const obj: Record<string, V> = {}
    for (const [key, value] of this._map) {
      obj[String(key)] = value
    }
    return obj
  }
}
