import type {
  StorageEntry,
  PeerEvent,
  PeerInfo,
} from './types.js'
import type { PeerMesh } from './mesh.js'

// ── PeerHookContext ───────────────────────────────────────────────────────
//
// Scoped to a PeerMesh instance. No module-level state.

export class PeerHookContext {
  private mesh: PeerMesh
  private hookState = new Map<string, { value: unknown; version: number; listeners: Set<(value: unknown) => void> }>()
  private unsubFns: (() => void)[] = []

  constructor(mesh: PeerMesh) {
    this.mesh = mesh

    // Watch all state changes from the mesh
    const unsub = mesh.watchState('state/', (entry) => {
      const slot = this.hookState.get(entry.key)
      if (slot) {
        if (entry.version > slot.version) {
          slot.value = entry.value
          slot.version = entry.version
          for (const listener of slot.listeners) {
            listener(entry.value)
          }
        }
      }
    })
    this.unsubFns.push(unsub)
  }

  destroy(): void {
    for (const fn of this.unsubFns) fn()
    this.unsubFns = []
    this.hookState.clear()
  }

  // ── Shared State Hook ──────────────────────────────────────────────────

  useShareState<T>(key: string, initialValue: T): [T, (value: T | ((prev: T) => T)) => void] {
    const stateKey = `state/${key}`

    if (!this.hookState.has(stateKey)) {
      this.hookState.set(stateKey, {
        value: initialValue,
        version: 0,
        listeners: new Set(),
      })
    }

    const slot = this.hookState.get(stateKey)!

    const getValue = (): T => slot.value as T

    const setValue = (valueOrUpdater: T | ((prev: T) => T)): void => {
      const newValue = typeof valueOrUpdater === 'function'
        ? (valueOrUpdater as (prev: T) => T)(slot.value as T)
        : valueOrUpdater

      slot.value = newValue
      slot.version++

      // Propagate to mesh
      this.mesh.setState(stateKey, newValue).catch(() => {})

      // Notify local listeners
      for (const listener of slot.listeners) {
        listener(newValue)
      }
    }

    return [getValue(), setValue]
  }

  // ── Shared Counter Hook ────────────────────────────────────────────────

  useShareCounter(key: string, initial = 0): {
    value: number
    inc(delta?: number): void
    dec(delta?: number): void
  } {
    const [count, setCount] = this.useShareState<number>(`counter/${key}`, initial)

    return {
      get value() { return count },
      inc(delta = 1) { setCount(c => c + delta) },
      dec(delta = 1) { setCount(c => c - delta) },
    }
  }

  // ── Mutex Hook ──────────────────────────────────────────────────────────

  useMutex(endpoint: string, opts?: {
    ttl?: number
    wait?: boolean
    steal?: boolean
  }): {
    locked: boolean
    acquire: () => Promise<boolean>
    release: () => void
    renew: () => void
    holder: string | null
  } {
    let _locked = false
    const ttlMs = opts?.ttl ?? 30000

    return {
      get locked() { return _locked },
      acquire: async () => {
        const acquired = await this.mesh.acquireLock(endpoint, ttlMs)
        _locked = acquired
        return acquired
      },
      release: () => {
        if (_locked) {
          this.mesh.releaseLock(endpoint)
          _locked = false
        }
      },
      renew: () => {
        if (_locked) {
          this.mesh.acquireLock(endpoint, ttlMs)
        }
      },
      get holder() {
        return null
      },
    }
  }

  // ── Query Hook ──────────────────────────────────────────────────────────

  useQuery<T = unknown>(eql: string, opts?: { limit?: number }): {
    data: T[]
    loading: boolean
    refresh: () => Promise<void>
  } {
    let data: T[] = []
    let loading = false

    const refresh = async () => {
      loading = true
      try {
        const entries = await this.mesh.query(eql, opts?.limit)
        data = entries.map(e => e.value as T)
      } finally {
        loading = false
      }
    }

    refresh().catch(() => {})

    return {
      get data() { return data },
      get loading() { return loading },
      refresh,
    }
  }

  // ── Subscribe Hook ──────────────────────────────────────────────────────

  useSubscribe<T = unknown>(eql: string): {
    data: T | null
    events: T[]
  } {
    const events: T[] = []
    let latest: T | null = null

    const { unsubscribe } = this.mesh.subscribe(eql, (event: PeerEvent) => {
      latest = event.data as T
      events.push(latest)
    })

    this.unsubFns.push(unsubscribe)

    return {
      get data() { return latest },
      get events() { return events },
    }
  }

  // ── Peer Info Hooks ─────────────────────────────────────────────────────

  useEndpointOwner(endpoint: string): string | null {
    return this.mesh.findEndpointOwner(endpoint)
  }

  usePeers(): PeerInfo[] {
    return this.mesh.getPeers()
  }

  isLocal(endpoint: string): boolean {
    return this.mesh.isLocal(endpoint)
  }
}
