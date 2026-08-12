import type { StorageEntry, StorageProvider } from './types.js'
import { MemoryLocalStore as MemoryLocalStoreBase } from 'eventbus-ts'

// Re-export MemoryLocalStore from eventbus-ts
export { MemoryLocalStoreBase as MemoryLocalStore }

// ── DHT Storage Provider ──────────────────────────────────────────────────
//
// Uses consistent hashing to distribute keys across peers.
// All data movement goes through the eventbus (STATE_SYNC/STATE_GET frames).

export class DhtStorageProvider implements StorageProvider {
  private localStore: MemoryLocalStoreBase
  private responsibleFn: (key: string) => string[]
  private sendFrameFn: (peerId: string, frame: import('./types.js').Frame) => Promise<void>
  private selfId: string
  private replicationFactor: number
  private watchers = new Map<string, Set<(entry: StorageEntry) => void>>()
  private running = false

  constructor(opts: {
    selfId: string
    replicationFactor: number
    localStore?: MemoryLocalStoreBase
    responsibleFn: (key: string) => string[]
    sendFrameFn: (peerId: string, frame: import('./types.js').Frame) => Promise<void>
  }) {
    this.selfId = opts.selfId
    this.replicationFactor = opts.replicationFactor
    this.localStore = opts.localStore ?? new MemoryLocalStoreBase()
    this.responsibleFn = opts.responsibleFn
    this.sendFrameFn = opts.sendFrameFn
  }

  async start(): Promise<void> { this.running = true }
  async stop(): Promise<void> { this.running = false }

  async get(key: string): Promise<StorageEntry | null> {
    // Check local first (we might be a replica)
    const local = this.localStore.get(key)
    if (local) return local

    // Ask responsible peers
    const targets = this.responsibleFn(key)
    for (const peerId of targets) {
      if (peerId === this.selfId) continue
      try {
        const { makeStateGetFrame } = await import('./frame.js')
        await this.sendFrameFn(peerId, makeStateGetFrame(key))
        // Response comes async via handleStateResp — return local cache for now
        return this.localStore.get(key)
      } catch {
        continue
      }
    }
    return null
  }

  async set(key: string, entry: StorageEntry): Promise<void> {
    // Store locally
    this.localStore.set(key, entry)

    // Replicate to other responsible peers
    const targets = this.responsibleFn(key).filter(p => p !== this.selfId)
    const { makeStateSyncFrame } = await import('./frame.js')

    const acks = await Promise.allSettled(
      targets.map(p => this.sendFrameFn(p, makeStateSyncFrame(key, entry)))
    )

    const ackCount = acks.filter(a => a.status === 'fulfilled').length
    const needed = Math.floor(this.replicationFactor / 2)
    if (ackCount < needed && targets.length > 0) {
      // Quorum not reached but we proceed optimistically
      // Anti-entropy will catch up later
    }

    // Notify watchers
    this.notifyWatchers(key, entry)
  }

  async delete(key: string): Promise<void> {
    this.localStore.delete(key)
  }

  async scan(prefix: string, opts?: { limit?: number }): Promise<StorageEntry[]> {
    return this.localStore.scan(prefix, opts?.limit)
  }

  watch(prefix: string, callback: (entry: StorageEntry) => void): () => void {
    if (!this.watchers.has(prefix)) {
      this.watchers.set(prefix, new Set())
    }
    this.watchers.get(prefix)!.add(callback)
    return () => {
      this.watchers.get(prefix)?.delete(callback)
    }
  }

  async merge(key: string, entry: StorageEntry): Promise<void> {
    const local = this.localStore.get(key)
    if (!local || entry.version > local.version ||
        (entry.version === local.version && entry.origin < local.origin)) {
      this.localStore.set(key, entry)
      this.notifyWatchers(key, entry)
    }
  }

  /** Handle incoming STATE_SYNC — apply CRDT merge */
  handleStateSync(key: string, entry: StorageEntry): void {
    const local = this.localStore.get(key)
    if (!local || entry.version > local.version ||
        (entry.version === local.version && entry.origin < local.origin)) {
      this.localStore.set(key, entry)
      this.notifyWatchers(key, entry)
    }
  }

  /** Handle incoming STATE_RESP — store locally */
  handleStateResp(key: string, entry: StorageEntry | null): void {
    if (entry) {
      this.localStore.set(key, entry)
    }
  }

  private notifyWatchers(key: string, entry: StorageEntry): void {
    for (const [prefix, callbacks] of this.watchers) {
      if (key.startsWith(prefix)) {
        for (const cb of callbacks) cb(entry)
      }
    }
  }
}
