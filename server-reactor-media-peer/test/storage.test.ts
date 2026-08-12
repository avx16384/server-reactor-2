import { describe, it, expect, beforeEach } from 'vitest'
import { MemoryLocalStore, DhtStorageProvider } from '../src/storage.js'
import type { StorageEntry } from '../src/types.js'

describe('MemoryLocalStore', () => {
  let store: MemoryLocalStore

  beforeEach(() => {
    store = new MemoryLocalStore()
  })

  it('stores and retrieves entries', () => {
    const entry: StorageEntry = { key: 'state/config', value: { format: 'mp4' }, version: 1, origin: 'peer-0', timestamp: Date.now() }
    store.set('state/config', entry)
    expect(store.get('state/config')).toEqual(entry)
    expect(store.get('state/other')).toBeNull()
  })

  it('deletes entries', () => {
    const entry: StorageEntry = { key: 'state/config', value: 'mp4', version: 1, origin: 'peer-0', timestamp: Date.now() }
    store.set('state/config', entry)
    store.delete('state/config')
    expect(store.get('state/config')).toBeNull()
  })

  it('scans by prefix', () => {
    for (let i = 0; i < 5; i++) {
      store.set(`state/key-${i}`, { key: `state/key-${i}`, value: i, version: 1, origin: 'p0', timestamp: Date.now() })
    }
    store.set('other/key', { key: 'other/key', value: 'x', version: 1, origin: 'p0', timestamp: Date.now() })

    const results = store.scan('state/')
    expect(results).toHaveLength(5)
  })

  it('scan respects limit', () => {
    for (let i = 0; i < 10; i++) {
      store.set(`state/key-${i}`, { key: `state/key-${i}`, value: i, version: 1, origin: 'p0', timestamp: Date.now() })
    }
    const results = store.scan('state/', 3)
    expect(results.length).toBe(3)
  })

  it('counts entries', () => {
    expect(store.count()).toBe(0)
    store.set('a', { key: 'a', value: 1, version: 1, origin: 'p0', timestamp: 1 })
    store.set('b', { key: 'b', value: 2, version: 1, origin: 'p0', timestamp: 1 })
    expect(store.count()).toBe(2)
  })
})

describe('DhtStorageProvider', () => {
  let storage: DhtStorageProvider
  const sentFrames: Array<{ peerId: string; frame: any }> = []

  beforeEach(() => {
    sentFrames.length = 0
    storage = new DhtStorageProvider({
      selfId: 'peer-0',
      replicationFactor: 3,
      responsibleFn: (key) => ['peer-0', 'peer-1', 'peer-2'],
      sendFrameFn: async (peerId, frame) => {
        sentFrames.push({ peerId, frame })
      },
    })
  })

  it('stores and retrieves entries locally', async () => {
    await storage.start()
    const entry: StorageEntry = { key: 'state/config', value: { format: 'mp4' }, version: 1, origin: 'peer-0', timestamp: Date.now() }
    await storage.set('state/config', entry)
    const result = await storage.get('state/config')
    expect(result).not.toBeNull()
    expect(result!.value).toEqual({ format: 'mp4' })
    await storage.stop()
  })

  it('sends STATE_SYNC to other responsible peers on set', async () => {
    await storage.start()
    const entry: StorageEntry = { key: 'state/config', value: 'mp4', version: 1, origin: 'peer-0', timestamp: Date.now() }
    await storage.set('state/config', entry)

    // Should have sent STATE_SYNC to peer-1 and peer-2
    expect(sentFrames.length).toBe(2)
    expect(sentFrames.map(f => f.peerId)).toEqual(['peer-1', 'peer-2'])
    await storage.stop()
  })

  it('applies CRDT merge on incoming STATE_SYNC', async () => {
    await storage.start()
    // Local has version 1
    await storage.set('state/config', { key: 'state/config', value: 'old', version: 1, origin: 'peer-0', timestamp: Date.now() })

    // Incoming has version 2 — should overwrite
    storage.handleStateSync('state/config', { key: 'state/config', value: 'new', version: 2, origin: 'peer-1', timestamp: Date.now() })

    const result = await storage.get('state/config')
    expect(result!.value).toBe('new')
    expect(result!.version).toBe(2)
    await storage.stop()
  })

  it('ignores stale STATE_SYNC', async () => {
    await storage.start()
    await storage.set('state/config', { key: 'state/config', value: 'new', version: 5, origin: 'peer-1', timestamp: Date.now() })

    // Incoming has version 3 — should be ignored
    storage.handleStateSync('state/config', { key: 'state/config', value: 'old', version: 3, origin: 'peer-0', timestamp: Date.now() })

    const result = await storage.get('state/config')
    expect(result!.value).toBe('new')
    expect(result!.version).toBe(5)
    await storage.stop()
  })

  it('watches for changes', async () => {
    await storage.start()
    const changes: StorageEntry[] = []
    const unsub = storage.watch('state/', (entry) => changes.push(entry))

    await storage.set('state/config', { key: 'state/config', value: 'mp4', version: 1, origin: 'peer-0', timestamp: Date.now() })
    expect(changes).toHaveLength(1)
    expect(changes[0].value).toBe('mp4')

    unsub()
    await storage.stop()
  })

  it('scans by prefix', async () => {
    await storage.start()
    await storage.set('state/a', { key: 'state/a', value: 1, version: 1, origin: 'p0', timestamp: 1 })
    await storage.set('state/b', { key: 'state/b', value: 2, version: 1, origin: 'p0', timestamp: 1 })
    await storage.set('other/c', { key: 'other/c', value: 3, version: 1, origin: 'p0', timestamp: 1 })

    const results = await storage.scan('state/')
    expect(results).toHaveLength(2)
    await storage.stop()
  })
})
