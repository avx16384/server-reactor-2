/**
 * ObservableSet<T> — observable Set replacement with element-level change notification.
 */

import {
  ChangeKind,
  ChangeCollector,
  BatchChangeCollector,
  IObservableCollection,
  SetChangeRecord,
  AnyChangeRecord,
} from './change-collector.js'

export interface ObservableSetOptions {
  collector?: ChangeCollector
}

export class ObservableSet<T> implements IObservableCollection, Iterable<T> {
  private _set: Set<T>
  private _collector: ChangeCollector
  private _version: number = 0
  private _subscribers: Array<(changes: AnyChangeRecord[]) => void> = []

  constructor(values?: Iterable<T>, opts?: ObservableSetOptions) {
    this._set = new Set(values)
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

  // ── Read operations ────────────────────────────────────────────────

  get size(): number { return this._set.size }

  has(value: T): boolean {
    return this._set.has(value)
  }

  keys(): IterableIterator<T> {
    return this._set.keys()
  }

  values(): IterableIterator<T> {
    return this._set.values()
  }

  entries(): IterableIterator<[T, T]> {
    return this._set.entries()
  }

  forEach(fn: (value: T, value2: T, set: Set<T>) => void): void {
    this._set.forEach(fn)
  }

  [Symbol.iterator](): IterableIterator<T> {
    return this._set[Symbol.iterator]()
  }

  // ── Write operations ──────────────────────────────────────────────

  /** Add element — emits Add if element was new */
  add(value: T): this {
    if (this._set.has(value)) return this
    this._set.add(value)
    this._emit({
      kind: ChangeKind.Add,
      element: value,
    })
    return this
  }

  /** Delete element — emits Remove if element existed */
  delete(value: T): boolean {
    if (!this._set.has(value)) return false
    const result = this._set.delete(value)
    if (result) {
      this._emit({
        kind: ChangeKind.Remove,
        element: value,
      })
    }
    return result
  }

  /** Clear all elements — emits Reset */
  clear(): void {
    this._set.clear()
    this._emit({
      kind: ChangeKind.Reset,
      element: undefined as any,
    })
  }

  // ── Internal ───────────────────────────────────────────────────────

  private _emit(change: SetChangeRecord<T>): void {
    this._version++
    change.source = this
    this._collector.collect(change)
  }

  flush(): AnyChangeRecord[] {
    const changes = this._collector.flush()
    if (changes.length > 0) {
      for (const sub of this._subscribers) {
        sub(changes)
      }
    }
    return changes
  }
}
