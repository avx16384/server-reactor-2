import { describe, it, expect } from 'vitest'
import {
  ChangeKind,
  BatchChangeCollector,
  ObservableList,
  ObservableDictionary,
  ObservableSet,
} from '../src/index.js'

// ── BatchChangeCollector ────────────────────────────────────────────────

describe('BatchChangeCollector', () => {
  it('collects and flushes changes', () => {
    const collector = new BatchChangeCollector()
    collector.collect({ kind: ChangeKind.Add, index: 0, newValue: 1 })
    collector.collect({ kind: ChangeKind.Add, index: 1, newValue: 2 })
    expect(collector.hasChanges).toBe(true)

    const changes = collector.flush()
    expect(changes).toHaveLength(2)
    expect(changes[0].kind).toBe(ChangeKind.Add)
    expect(collector.hasChanges).toBe(false)
  })

  it('resets unflushed changes', () => {
    const collector = new BatchChangeCollector()
    collector.collect({ kind: ChangeKind.Add, index: 0 })
    collector.reset()
    expect(collector.hasChanges).toBe(false)
    expect(collector.flush()).toHaveLength(0)
  })

  it('notifies subscribers on flush', () => {
    const collector = new BatchChangeCollector()
    const received: any[] = []
    collector.subscribe((changes) => received.push(...changes))

    collector.collect({ kind: ChangeKind.Add, index: 0, newValue: 'a' })
    collector.flush()
    expect(received).toHaveLength(1)
  })
})

// ── ObservableList ──────────────────────────────────────────────────────

describe('ObservableList', () => {
  it('reads like a normal array', () => {
    const list = new ObservableList([1, 2, 3])
    expect(list.length).toBe(3)
    expect(list.get(0)).toBe(1)
    expect(list.get(2)).toBe(3)
    expect(list.items).toEqual([1, 2, 3])
  })

  it('supports iteration', () => {
    const list = new ObservableList([1, 2, 3])
    expect([...list]).toEqual([1, 2, 3])
    expect(list.map(x => x * 2)).toEqual([2, 4, 6])
  })

  it('emits Add on push', () => {
    const collector = new BatchChangeCollector()
    const list = new ObservableList([1], { collector })
    list.push(2)

    const changes = collector.flush()
    expect(changes).toHaveLength(1)
    expect(changes[0].kind).toBe(ChangeKind.Add)
    expect((changes[0] as any).index).toBe(1)
    expect((changes[0] as any).newValue).toBe(2)
  })

  it('emits Remove on pop', () => {
    const collector = new BatchChangeCollector()
    const list = new ObservableList([1, 2], { collector })
    const popped = list.pop()
    expect(popped).toBe(2)

    const changes = collector.flush()
    expect(changes).toHaveLength(1)
    expect(changes[0].kind).toBe(ChangeKind.Remove)
  })

  it('emits Replace on set', () => {
    const collector = new BatchChangeCollector()
    const list = new ObservableList([1, 2, 3], { collector })
    list.set(1, 99)

    const changes = collector.flush()
    expect(changes).toHaveLength(1)
    expect(changes[0].kind).toBe(ChangeKind.Replace)
    expect((changes[0] as any).oldValue).toBe(2)
    expect((changes[0] as any).newValue).toBe(99)
  })

  it('emits Move on move', () => {
    const collector = new BatchChangeCollector()
    const list = new ObservableList([1, 2, 3], { collector })
    list.move(0, 2)

    const changes = collector.flush()
    expect(changes).toHaveLength(1)
    expect(changes[0].kind).toBe(ChangeKind.Move)
  })

  it('emits ValueChange on mutate', () => {
    const collector = new BatchChangeCollector()
    const list = new ObservableList([{ x: 1 }], { collector })
    list.get(0).x = 2
    list.mutate(0)

    const changes = collector.flush()
    expect(changes).toHaveLength(1)
    expect(changes[0].kind).toBe(ChangeKind.ValueChange)
  })

  it('emits Reset on reset', () => {
    const collector = new BatchChangeCollector()
    const list = new ObservableList([1, 2], { collector })
    list.reset([10, 20, 30])

    const changes = collector.flush()
    expect(changes).toHaveLength(1)
    expect(changes[0].kind).toBe(ChangeKind.Reset)
    expect(list.length).toBe(3)
  })

  it('increments version on every mutation', () => {
    const list = new ObservableList([1])
    const v0 = list.version
    list.push(2)
    expect(list.version).toBeGreaterThan(v0)
  })

  it('swap emits two Move changes', () => {
    const collector = new BatchChangeCollector()
    const list = new ObservableList([1, 2, 3], { collector })
    list.swap(0, 2)

    const changes = collector.flush()
    expect(changes).toHaveLength(2)
    expect(changes.every(c => c.kind === ChangeKind.Move)).toBe(true)
    expect(list.get(0)).toBe(3)
    expect(list.get(2)).toBe(1)
  })

  it('splice emits Remove and Add', () => {
    const collector = new BatchChangeCollector()
    const list = new ObservableList([1, 2, 3, 4], { collector })
    list.splice(1, 2, 10, 20)

    const changes = collector.flush()
    // 2 Removes + 2 Adds
    expect(changes).toHaveLength(4)
    expect(list.items).toEqual([1, 10, 20, 4])
  })
})

// ── ObservableDictionary ─────────────────────────────────────────────────

describe('ObservableDictionary', () => {
  it('reads like a normal Map', () => {
    const dict = new ObservableDictionary<string, number>([['a', 1], ['b', 2]])
    expect(dict.size).toBe(2)
    expect(dict.get('a')).toBe(1)
    expect(dict.has('c')).toBe(false)
  })

  it('emits KeyAdded on new key', () => {
    const collector = new BatchChangeCollector()
    const dict = new ObservableDictionary<string, number>(undefined, { collector })
    dict.set('a', 1)

    const changes = collector.flush()
    expect(changes).toHaveLength(1)
    expect(changes[0].kind).toBe(ChangeKind.KeyAdded)
    expect((changes[0] as any).key).toBe('a')
    expect((changes[0] as any).newValue).toBe(1)
  })

  it('emits KeyValueChange on existing key', () => {
    const collector = new BatchChangeCollector()
    const dict = new ObservableDictionary<string, number>([['a', 1]], { collector })
    dict.set('a', 2)

    const changes = collector.flush()
    expect(changes).toHaveLength(1)
    expect(changes[0].kind).toBe(ChangeKind.KeyValueChange)
    expect((changes[0] as any).oldValue).toBe(1)
    expect((changes[0] as any).newValue).toBe(2)
  })

  it('emits KeyRemoved on delete', () => {
    const collector = new BatchChangeCollector()
    const dict = new ObservableDictionary<string, number>([['a', 1]], { collector })
    dict.delete('a')

    const changes = collector.flush()
    expect(changes).toHaveLength(1)
    expect(changes[0].kind).toBe(ChangeKind.KeyRemoved)
  })

  it('emits Reset on clear', () => {
    const collector = new BatchChangeCollector()
    const dict = new ObservableDictionary<string, number>([['a', 1], ['b', 2]], { collector })
    dict.clear()

    const changes = collector.flush()
    expect(changes).toHaveLength(1)
    expect(changes[0].kind).toBe(ChangeKind.Reset)
    expect(dict.size).toBe(0)
  })

  it('update modifies value in-place', () => {
    const collector = new BatchChangeCollector()
    const dict = new ObservableDictionary<string, number>([['a', 1]], { collector })
    dict.update('a', v => v + 10)

    expect(dict.get('a')).toBe(11)
    const changes = collector.flush()
    expect(changes[0].kind).toBe(ChangeKind.KeyValueChange)
  })

  it('getOrAdd creates if missing', () => {
    const dict = new ObservableDictionary<string, number>()
    const val = dict.getOrAdd('a', () => 42)
    expect(val).toBe(42)
    expect(dict.get('a')).toBe(42)

    // Second call returns existing
    const val2 = dict.getOrAdd('a', () => 99)
    expect(val2).toBe(42)
  })

  it('toMap creates a plain Map copy', () => {
    const dict = new ObservableDictionary<string, number>([['a', 1]])
    const map = dict.toMap()
    expect(map).toBeInstanceOf(Map)
    expect(map.get('a')).toBe(1)
    // Mutating the copy doesn't affect the original
    map.set('b', 2)
    expect(dict.has('b')).toBe(false)
  })

  it('delete returns false for missing key', () => {
    const dict = new ObservableDictionary<string, number>()
    expect(dict.delete('missing')).toBe(false)
  })
})

// ── ObservableSet ────────────────────────────────────────────────────────

describe('ObservableSet', () => {
  it('reads like a normal Set', () => {
    const set = new ObservableSet([1, 2, 3])
    expect(set.size).toBe(3)
    expect(set.has(2)).toBe(true)
    expect(set.has(4)).toBe(false)
  })

  it('emits Add on new element', () => {
    const collector = new BatchChangeCollector()
    const set = new ObservableSet(undefined, { collector })
    set.add(1)

    const changes = collector.flush()
    expect(changes).toHaveLength(1)
    expect(changes[0].kind).toBe(ChangeKind.Add)
  })

  it('does NOT emit on duplicate add', () => {
    const collector = new BatchChangeCollector()
    const set = new ObservableSet([1], { collector })
    set.add(1) // duplicate

    const changes = collector.flush()
    expect(changes).toHaveLength(0)
  })

  it('emits Remove on delete', () => {
    const collector = new BatchChangeCollector()
    const set = new ObservableSet([1, 2], { collector })
    set.delete(1)

    const changes = collector.flush()
    expect(changes).toHaveLength(1)
    expect(changes[0].kind).toBe(ChangeKind.Remove)
  })

  it('emits Reset on clear', () => {
    const collector = new BatchChangeCollector()
    const set = new ObservableSet([1, 2], { collector })
    set.clear()

    const changes = collector.flush()
    expect(changes).toHaveLength(1)
    expect(changes[0].kind).toBe(ChangeKind.Reset)
  })
})

// ── Integration: shared collector ───────────────────────────────────────

describe('Shared collector across collections', () => {
  it('multiple collections can share one collector', () => {
    const collector = new BatchChangeCollector()
    const list = new ObservableList([1], { collector })
    const dict = new ObservableDictionary<string, number>(undefined, { collector })

    list.push(2)
    dict.set('a', 1)

    const changes = collector.flush()
    expect(changes).toHaveLength(2)
    expect(changes[0].kind).toBe(ChangeKind.Add)       // list
    expect(changes[1].kind).toBe(ChangeKind.KeyAdded)   // dict
  })
})
