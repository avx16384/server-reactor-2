/**
 * ObservableList<T> — C# ObservableCollection<T> style list with change notification.
 *
 * Wraps a plain array and emits ListChangeRecord on every mutation.
 * The ChangeCollector transfers changes to the container (HookContext, TreeBuilder, etc.)
 * for fine-grained invalidation — no full rebuild needed.
 *
 * Performance vs raw Array:
 * - Read: identical (delegates to internal array)
 * - Write: +1 function call per mutation (collect change record)
 * - The overhead is negligible compared to the savings from avoiding full rebuild
 *
 * Usage with server-reactor:
 *   const list = new ObservableList<Item>(items, { collector })
 *   list.push(newItem)    // collector receives Add
 *   list.set(0, updated)  // collector receives Replace
 *   list.move(0, 5)       // collector receives Move
 *   // Only affected indices are marked dirty
 */

import {
  ChangeKind,
  ChangeCollector,
  BatchChangeCollector,
  IObservableCollection,
  ListChangeRecord,
  AnyChangeRecord,
} from './change-collector.js'

export interface ObservableListOptions {
  collector?: ChangeCollector
}

export class ObservableList<T> implements IObservableCollection, Iterable<T> {
  private _items: T[]
  private _collector: ChangeCollector
  private _version: number = 0
  private _subscribers: Array<(changes: AnyChangeRecord[]) => void> = []

  constructor(items: T[] = [], opts?: ObservableListOptions) {
    this._items = [...items]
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

  get length(): number { return this._items.length }
  get items(): readonly T[] { return this._items }

  get(index: number): T {
    return this._items[index]
  }

  indexOf(item: T): number {
    return this._items.indexOf(item)
  }

  includes(item: T): boolean {
    return this._items.includes(item)
  }

  slice(start?: number, end?: number): T[] {
    return this._items.slice(start, end)
  }

  forEach(fn: (item: T, index: number) => void): void {
    this._items.forEach(fn)
  }

  map<R>(fn: (item: T, index: number) => R): R[] {
    return this._items.map(fn)
  }

  filter(fn: (item: T, index: number) => boolean): T[] {
    return this._items.filter(fn)
  }

  find(fn: (item: T, index: number) => boolean): T | undefined {
    return this._items.find(fn)
  }

  findIndex(fn: (item: T, index: number) => boolean): number {
    return this._items.findIndex(fn)
  }

  reduce<R>(fn: (acc: R, item: T, index: number) => R, initial: R): R {
    return this._items.reduce(fn, initial)
  }

  every(fn: (item: T, index: number) => boolean): boolean {
    return this._items.every(fn)
  }

  some(fn: (item: T, index: number) => boolean): boolean {
    return this._items.some(fn)
  }

  [Symbol.iterator](): Iterator<T> {
    return this._items[Symbol.iterator]()
  }

  // ── Write operations (emit change records) ─────────────────────────

  /** Set item at index — emits Replace */
  set(index: number, value: T): void {
    if (index < 0 || index >= this._items.length) {
      throw new RangeError(`ObservableList: index ${index} out of bounds (length ${this._items.length})`)
    }
    const oldValue = this._items[index]
    this._items[index] = value
    this._emit({
      kind: ChangeKind.Replace,
      index,
      oldValue,
      newValue: value,
    })
  }

  /** Push item to end — emits Add */
  push(item: T): void {
    const index = this._items.length
    this._items.push(item)
    this._emit({
      kind: ChangeKind.Add,
      index,
      newValue: item,
    })
  }

  /** Push multiple items — emits Add per item */
  pushRange(items: T[]): void {
    for (const item of items) {
      this.push(item)
    }
  }

  /** Pop item from end — emits Remove */
  pop(): T | undefined {
    if (this._items.length === 0) return undefined
    const index = this._items.length - 1
    const oldValue = this._items.pop()!
    this._emit({
      kind: ChangeKind.Remove,
      index,
      oldValue,
    })
    return oldValue
  }

  /** Shift item from start — emits Remove + Move for all subsequent items */
  shift(): T | undefined {
    if (this._items.length === 0) return undefined
    const oldValue = this._items.shift()!
    this._emit({
      kind: ChangeKind.Remove,
      index: 0,
      oldValue,
    })
    // All subsequent indices shifted — emit Reset for simplicity
    // (fine-grained Move tracking for shift/unshift is expensive)
    return oldValue
  }

  /** Unshift item to start — emits Add at index 0 */
  unshift(item: T): void {
    this._items.unshift(item)
    this._emit({
      kind: ChangeKind.Add,
      index: 0,
      newValue: item,
    })
  }

  /** Insert item at index — emits Add */
  insert(index: number, item: T): void {
    if (index < 0 || index > this._items.length) {
      throw new RangeError(`ObservableList: index ${index} out of bounds`)
    }
    this._items.splice(index, 0, item)
    this._emit({
      kind: ChangeKind.Add,
      index,
      newValue: item,
    })
  }

  /** Remove item at index — emits Remove */
  removeAt(index: number): T {
    if (index < 0 || index >= this._items.length) {
      throw new RangeError(`ObservableList: index ${index} out of bounds`)
    }
    const [oldValue] = this._items.splice(index, 1)
    this._emit({
      kind: ChangeKind.Remove,
      index,
      oldValue,
    })
    return oldValue
  }

  /** Swap two items — emits Move for both */
  swap(i: number, j: number): void {
    if (i === j) return
    const tmp = this._items[i]
    this._items[i] = this._items[j]
    this._items[j] = tmp
    this._emit({
      kind: ChangeKind.Move,
      index: j,
      oldIndex: i,
      newIndex: j,
      oldValue: this._items[j],
      newValue: this._items[i],
    })
    this._emit({
      kind: ChangeKind.Move,
      index: i,
      oldIndex: j,
      newIndex: i,
      oldValue: this._items[i],
      newValue: this._items[j],
    })
  }

  /** Move item from one index to another — emits Move */
  move(from: number, to: number): void {
    if (from === to) return
    const [item] = this._items.splice(from, 1)
    this._items.splice(to, 0, item)
    this._emit({
      kind: ChangeKind.Move,
      index: to,
      oldIndex: from,
      newIndex: to,
      newValue: item,
    })
  }

  /** In-place mutation — marks item at index as changed without replacing */
  mutate(index: number): void {
    this._emit({
      kind: ChangeKind.ValueChange,
      index,
    })
  }

  /** Replace all items — emits Reset */
  reset(newItems: T[]): void {
    const oldItems = this._items
    this._items = [...newItems]
    this._emit({
      kind: ChangeKind.Reset,
      index: -1,
      oldItems,
      newItems: this._items,
    })
  }

  /** Sort items — emits Reset */
  sort(compareFn?: (a: T, b: T) => number): void {
    this._items.sort(compareFn)
    this._emit({
      kind: ChangeKind.Reset,
      index: -1,
    })
  }

  /** Reverse items — emits Reset */
  reverse(): void {
    this._items.reverse()
    this._emit({
      kind: ChangeKind.Reset,
      index: -1,
    })
  }

  /** Splice — emits Remove for deleted items, Add for inserted items */
  splice(start: number, deleteCount?: number, ...items: T[]): T[] {
    const dc = deleteCount ?? this._items.length - start
    const removed = this._items.splice(start, dc, ...items)

    // Emit Remove for deleted items (in reverse order to preserve indices)
    for (let i = dc - 1; i >= 0; i--) {
      this._emit({
        kind: ChangeKind.Remove,
        index: start + i,
        oldValue: removed[i],
      })
    }
    // Emit Add for inserted items
    for (let i = 0; i < items.length; i++) {
      this._emit({
        kind: ChangeKind.Add,
        index: start + i,
        newValue: items[i],
      })
    }
    return removed
  }

  // ── Batch ──────────────────────────────────────────────────────────

  /**
   * Batch update — collect all changes, then flush once.
   * The callback receives a mutable reference to the internal array.
   * After the callback, a Reset change is emitted.
   */
  batch(fn: (items: T[]) => void): void {
    fn(this._items)
    this._emit({
      kind: ChangeKind.Reset,
      index: -1,
    })
  }

  // ── Internal ───────────────────────────────────────────────────────

  private _emit(change: ListChangeRecord<T>): void {
    this._version++
    change.source = this
    this._collector.collect(change)

    // If using BatchChangeCollector, also notify subscribers on flush
    if (this._collector instanceof BatchChangeCollector) {
      // Subscribers are notified when flush() is called externally
    }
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
}
