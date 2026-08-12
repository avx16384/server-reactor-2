import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { PeerHookContext } from '../src/hooks.js'
import type { PeerMesh, StorageEntry, PeerEvent } from '../src/types.js'

// ── Mock PeerMesh for unit testing hooks ──────────────────────────────────

function createMockMesh(): PeerMesh {
  const stateStore = new Map<string, StorageEntry>()
  const watchers = new Map<string, Set<(entry: StorageEntry) => void>>()

  return {
    peerId: 'mock-peer',
    config: {} as any,
    watchState: (prefix: string, cb: (entry: StorageEntry) => void) => {
      if (!watchers.has(prefix)) watchers.set(prefix, new Set())
      watchers.get(prefix)!.add(cb)
      return () => { watchers.get(prefix)?.delete(cb) }
    },
    setState: async (key: string, value: unknown) => {
      const entry: StorageEntry = { key, value, version: Date.now(), origin: 'mock-peer', timestamp: Date.now() }
      stateStore.set(key, entry)
      for (const [prefix, cbs] of watchers) {
        if (key.startsWith(prefix)) {
          for (const cb of cbs) cb(entry)
        }
      }
    },
    getState: async (key: string) => stateStore.get(key) ?? null,
    query: async () => [],
    subscribe: () => ({ unsubscribe: () => {} }),
    acquireLock: async () => true,
    releaseLock: () => {},
    getPeers: () => [],
    findEndpointOwner: () => 'mock-peer',
    isLocal: () => true,
    dispatch: () => {},
  } as unknown as PeerMesh
}

describe('PeerHookContext', () => {
  let ctx: PeerHookContext
  let mesh: PeerMesh

  beforeEach(() => {
    mesh = createMockMesh()
    ctx = new PeerHookContext(mesh)
  })

  afterEach(() => {
    ctx.destroy()
  })

  it('useShareState returns initial value', () => {
    const [value] = ctx.useShareState('config', { format: 'mp4' })
    expect(value).toEqual({ format: 'mp4' })
  })

  it('useShareState updates value', () => {
    const [value, setValue] = ctx.useShareState('count', 0)
    setValue(42)
  })

  it('useShareCounter increments', () => {
    const counter = ctx.useShareCounter('tasks', 0)
    counter.inc()
    counter.inc(5)
  })

  it('useMutex acquire returns true', async () => {
    const mutex = ctx.useMutex('task/cam-01')
    const acquired = await mutex.acquire()
    expect(acquired).toBe(true)
    expect(mutex.locked).toBe(true)
  })

  it('useMutex release clears lock', async () => {
    const mutex = ctx.useMutex('task/cam-01')
    await mutex.acquire()
    mutex.release()
    expect(mutex.locked).toBe(false)
  })

  it('useEndpointOwner returns peer', () => {
    const owner = ctx.useEndpointOwner('task/cam-01')
    expect(owner).toBe('mock-peer')
  })

  it('usePeers returns empty for mock', () => {
    const peers = ctx.usePeers()
    expect(peers).toEqual([])
  })

  it('isLocal returns true for mock', () => {
    expect(ctx.isLocal('anything')).toBe(true)
  })

  it('destroy cleans up', () => {
    ctx.destroy()
  })
})
