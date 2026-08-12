import net from 'net'
import { EventEmitter } from 'events'
import {
  FrameType,
  type PeerMeshConfig,
  type PeerInfo,
  type RoutingEntry,
  type StorageEntry,
  type Frame,
  type SepmModeValue,
  type PeerEvent,
} from './types.js'
import {
  encodeFrame,
  decodeFrame,
  FrameReader,
  wrapFrameForWire,
  makeJoinFrame,
  makeWelcomeFrame,
  makeLeaveFrame,
  makePingFrame,
  makePongFrame,
  makeDispatchFrame,
  makeStateSyncFrame,
  makeStateGetFrame,
  makeStateRespFrame,
  makeLockReqFrame,
  makeLockAckFrame,
  makeLockNackFrame,
  makeLockReleaseFrame,
  makeQueryFrame,
  makeQueryRespFrame,
  makeSubscribeFrame,
  makeUnsubscribeFrame,
} from './frame.js'
import { ConsistentHashRing } from './ring.js'
import { DhtStorageProvider, MemoryLocalStore } from './storage.js'
import { parseEql, matchEql, extractScope } from './eql.js'

// ── Peer Connection ──────────────────────────────────────────────────────

interface PeerConnection {
  socket: net.Socket
  reader: FrameReader
  peerId?: string
  lastSeen: number
}

// ── Subscription ──────────────────────────────────────────────────────────

interface EqlSubscription {
  subId: string
  eqlPattern: ReturnType<typeof parseEql>
  callback: (event: PeerEvent) => void
}

// ── Lock State ────────────────────────────────────────────────────────────

interface LockState {
  holder: string
  acquiredAt: number
  ttlMs: number
  version: number
  queue: string[]
}

// ── PeerMesh ──────────────────────────────────────────────────────────────

export class PeerMesh extends EventEmitter {
  readonly peerId: string
  readonly config: PeerMeshConfig

  private ring: ConsistentHashRing
  private storage: DhtStorageProvider
  private localStore: MemoryLocalStore

  private connections = new Map<string, PeerConnection>()
  private routingTable: RoutingEntry[] = []
  private peerInfoMap = new Map<string, PeerInfo>()
  private subscriptions = new Map<string, EqlSubscription>()
  private locks = new Map<string, LockState>()

  private server: net.Server | null = null
  private heartbeatInterval: ReturnType<typeof setInterval> | null = null
  private lamportClock = 0
  private running = false

  constructor(config: PeerMeshConfig) {
    super()
    this.peerId = config.peerId
    this.config = config

    const rf = config.storage.dht?.replicationFactor ?? 3
    const vNodes = config.storage.dht?.virtualNodes ?? 150

    this.ring = new ConsistentHashRing(vNodes)
    this.ring.addNode(this.peerId)

    // Add self to peer info so WELCOME includes us
    this.peerInfoMap.set(this.peerId, {
      peerId: this.peerId,
      address: config.listen,
      alive: true,
      lastSeen: Date.now(),
      ownedEndpoints: [],
    })

    this.localStore = new MemoryLocalStore()
    this.storage = new DhtStorageProvider({
      selfId: this.peerId,
      replicationFactor: rf,
      localStore: this.localStore,
      responsibleFn: (key) => this.ring.responsibleNodes(key, rf),
      sendFrameFn: (peerId, frame) => this.sendToPeer(peerId, frame),
    })
  }

  // ── Lifecycle ───────────────────────────────────────────────────────────

  async start(): Promise<void> {
    if (this.running) return
    this.running = true

    // Start TCP server
    await this.startServer()

    // Start storage
    await this.storage.start()

    // Connect to seeds
    for (const seed of this.config.seeds) {
      this.connectToPeer(seed)
    }

    // Start heartbeat
    this.heartbeatInterval = setInterval(() => this.heartbeatLoop(), 5000)

    this.emit('started', { peerId: this.peerId })
  }

  async stop(): Promise<void> {
    if (!this.running) return
    this.running = false

    // Send LEAVE to all peers
    const leaveFrame = makeLeaveFrame(this.peerId)
    for (const [peerId] of this.connections) {
      try { await this.sendToPeer(peerId, leaveFrame) } catch {}
    }

    // Stop heartbeat
    if (this.heartbeatInterval) {
      clearInterval(this.heartbeatInterval)
      this.heartbeatInterval = null
    }

    // Close server
    if (this.server) {
      await new Promise<void>(resolve => this.server!.close(() => resolve()))
      this.server = null
    }

    // Close all connections
    for (const conn of this.connections.values()) {
      conn.socket.destroy()
    }
    this.connections.clear()

    // Stop storage
    await this.storage.stop()

    this.emit('stopped', { peerId: this.peerId })
  }

  // ── TCP Server ──────────────────────────────────────────────────────────

  private startServer(): Promise<void> {
    return new Promise((resolve, reject) => {
      this.server = net.createServer((socket) => {
        this.handleIncomingConnection(socket)
      })

      const [host, port] = this.config.listen.split(':')
      this.server.listen(Number(port) || 7890, host || '0.0.0.0', () => {
        resolve()
      })

      this.server.on('error', reject)
    })
  }

  private handleIncomingConnection(socket: net.Socket): void {
    const conn: PeerConnection = {
      socket,
      reader: new FrameReader(),
      peerId: undefined,
      lastSeen: Date.now(),
    }

    socket.on('data', (data: Buffer) => {
      conn.reader.feed(data)
      let frame
      while ((frame = conn.reader.read()) !== null) {
        this.handleFrame(frame, conn)
      }
    })

    socket.on('close', () => {
      if (conn.peerId) {
        this.connections.delete(conn.peerId)
        this.emit('peer:disconnect', { peerId: conn.peerId })
      }
    })

    socket.on('error', () => {
      if (conn.peerId) {
        this.connections.delete(conn.peerId)
      }
    })
  }

  // ── Outgoing Connection ─────────────────────────────────────────────────

  private connectToPeer(address: string): void {
    const [host, port] = address.split(':')
    const socket = net.connect(Number(port) || 7890, host, () => {
      const conn: PeerConnection = {
        socket,
        reader: new FrameReader(),
        peerId: undefined,
        lastSeen: Date.now(),
      }

      // Send JOIN
      const joinFrame = makeJoinFrame({
        peerId: this.peerId,
        address: this.config.listen,
        ownedEndpoints: this.getOwnedEndpoints(),
        virtualNodePositions: [],
      })
      this.sendRaw(socket, joinFrame)

      // Temporarily store by address until we get WELCOME
      this.connections.set(`_pending:${address}`, conn)

      socket.on('data', (data: Buffer) => {
        conn.reader.feed(data)
        let frame
        while ((frame = conn.reader.read()) !== null) {
          this.handleFrame(frame, conn)
        }
      })

      socket.on('close', () => {
        if (conn.peerId) {
          this.connections.delete(conn.peerId)
          this.emit('peer:disconnect', { peerId: conn.peerId })
        } else {
          this.connections.delete(`_pending:${address}`)
        }
      })

      socket.on('error', () => {
        if (conn.peerId) {
          this.connections.delete(conn.peerId)
        } else {
          this.connections.delete(`_pending:${address}`)
        }
      })
    })

    socket.on('error', () => {
      // Retry after delay
      if (this.running) {
        setTimeout(() => this.connectToPeer(address), 5000)
      }
    })
  }

  // ── Frame Handling ──────────────────────────────────────────────────────

  private handleFrame(frame: import('./frame.js').DecodedFrame, conn: PeerConnection): void {
    conn.lastSeen = Date.now()

    switch (frame.type) {
      case FrameType.JOIN:
        this.handleJoin(frame, conn)
        break
      case FrameType.WELCOME:
        this.handleWelcome(frame, conn)
        break
      case FrameType.PING:
        this.sendToPeer(conn.peerId ?? frame.endpoint, makePongFrame(frame.endpoint))
        break
      case FrameType.PONG:
        // Just update lastSeen (already done above)
        break
      case FrameType.LEAVE:
        this.handleLeave(frame, conn)
        break
      case FrameType.DISPATCH:
        this.handleDispatch(frame)
        break
      case FrameType.STATE_SYNC:
        this.handleStateSync(frame)
        break
      case FrameType.STATE_GET:
        this.handleStateGet(frame, conn)
        break
      case FrameType.STATE_RESP:
        this.handleStateResp(frame)
        break
      case FrameType.LOCK_REQ:
        this.handleLockReq(frame, conn)
        break
      case FrameType.LOCK_RELEASE:
        this.handleLockRelease(frame)
        break
      case FrameType.QUERY:
        this.handleQuery(frame, conn)
        break
      case FrameType.SUBSCRIBE:
        this.handleSubscribe(frame, conn)
        break
      case FrameType.UNSUBSCRIBE:
        this.handleUnsubscribe(frame)
        break
      default:
        this.emit('frame:unknown', { type: frame.type, endpoint: frame.endpoint })
    }
  }

  private handleJoin(frame: import('./frame.js').DecodedFrame, conn: PeerConnection): void {
    const payload = JSON.parse(new TextDecoder().decode(frame.payload)) as {
      peerId: string
      address: string
      ownedEndpoints: string[]
      virtualNodePositions: number[]
    }

    conn.peerId = payload.peerId
    this.connections.set(payload.peerId, conn)
    // Remove pending entry
    this.connections.delete(`_pending:${payload.address}`)

    // Add to ring
    this.ring.addNode(payload.peerId)

    // Update peer info
    this.peerInfoMap.set(payload.peerId, {
      peerId: payload.peerId,
      address: payload.address,
      alive: true,
      lastSeen: Date.now(),
      ownedEndpoints: payload.ownedEndpoints,
    })

    // Update routing table
    for (const prefix of payload.ownedEndpoints) {
      this.routingTable.push({ prefix, peerId: payload.peerId })
    }

    // Send WELCOME
    const welcomeFrame = makeWelcomeFrame({
      peerId: this.peerId,
      address: this.config.listen,
      routingTable: this.routingTable,
      peers: [...this.peerInfoMap.values()],
    })
    this.sendToPeer(payload.peerId, welcomeFrame)

    this.emit('peer:join', { peerId: payload.peerId, address: payload.address })
  }

  private handleWelcome(frame: import('./frame.js').DecodedFrame, conn: PeerConnection): void {
    const payload = JSON.parse(new TextDecoder().decode(frame.payload)) as {
      peerId: string
      address: string
      routingTable: RoutingEntry[]
      peers: PeerInfo[]
    }

    conn.peerId = payload.peerId
    this.connections.set(payload.peerId, conn)

    // Add to ring
    this.ring.addNode(payload.peerId)

    // Merge routing table
    for (const entry of payload.routingTable) {
      if (!this.routingTable.some(r => r.prefix === entry.prefix && r.peerId === entry.peerId)) {
        this.routingTable.push(entry)
      }
    }

    // Merge peer info
    for (const peer of payload.peers) {
      this.peerInfoMap.set(peer.peerId, peer)
      if (peer.alive) this.ring.addNode(peer.peerId)
    }

    this.emit('peer:welcome', { peerId: payload.peerId })
  }

  private handleLeave(frame: import('./frame.js').DecodedFrame, conn: PeerConnection): void {
    const peerId = frame.endpoint
    this.ring.removeNode(peerId)
    this.connections.delete(peerId)
    this.peerInfoMap.delete(peerId)
    this.routingTable = this.routingTable.filter(r => r.peerId !== peerId)
    conn.socket.destroy()
    this.emit('peer:leave', { peerId })
  }

  private handleDispatch(frame: import('./frame.js').DecodedFrame): void {
    const data = JSON.parse(new TextDecoder().decode(frame.payload))

    const event: PeerEvent = {
      type: `dispatch:${frame.endpoint}`,
      endpoint: frame.endpoint,
      data,
      origin: frame.endpoint, // will be enriched with actual origin
      timestamp: Date.now(),
    }

    // Check subscriptions
    for (const sub of this.subscriptions.values()) {
      if (matchEql(sub.eqlPattern, frame.endpoint, data)) {
        sub.callback(event)
      }
    }

    this.emit('dispatch', event)
  }

  private handleStateSync(frame: import('./frame.js').DecodedFrame): void {
    const entry = JSON.parse(new TextDecoder().decode(frame.payload)) as StorageEntry
    this.storage.handleStateSync(frame.endpoint, entry)
    this.emit('state:sync', { key: frame.endpoint, entry })
  }

  private handleStateGet(frame: import('./frame.js').DecodedFrame, conn: PeerConnection): void {
    const entry = this.localStore.get(frame.endpoint)
    const respFrame = makeStateRespFrame(frame.endpoint, entry)
    this.sendToPeer(conn.peerId ?? '', respFrame)
  }

  private handleStateResp(frame: import('./frame.js').DecodedFrame): void {
    const entry = JSON.parse(new TextDecoder().decode(frame.payload)) as StorageEntry | null
    if (entry) {
      this.storage.handleStateResp(frame.endpoint, entry)
    }
    this.emit('state:resp', { key: frame.endpoint, entry })
  }

  private handleLockReq(frame: import('./frame.js').DecodedFrame, conn: PeerConnection): void {
    const { peerId, ttlMs, steal } = JSON.parse(new TextDecoder().decode(frame.payload)) as {
      peerId: string
      ttlMs: number
      steal: boolean
    }
    const endpoint = frame.endpoint
    const existing = this.locks.get(endpoint)

    if (!existing || (steal && this.isPeerDead(existing.holder)) || (existing && Date.now() > existing.acquiredAt + existing.ttlMs)) {
      // Grant lock
      this.locks.set(endpoint, {
        holder: peerId,
        acquiredAt: Date.now(),
        ttlMs,
        version: ++this.lamportClock,
        queue: [],
      })
      const ackFrame = makeLockAckFrame(endpoint, peerId)
      this.sendToPeer(conn.peerId ?? peerId, ackFrame)
      this.emit('lock:granted', { endpoint, holder: peerId })
    } else {
      // Deny — lock held by another
      const expiresAt = existing.acquiredAt + existing.ttlMs
      const nackFrame = makeLockNackFrame(endpoint, existing.holder, expiresAt)
      this.sendToPeer(conn.peerId ?? peerId, nackFrame)
      this.emit('lock:denied', { endpoint, holder: existing.holder })
    }
  }

  private handleLockRelease(frame: import('./frame.js').DecodedFrame): void {
    const { peerId } = JSON.parse(new TextDecoder().decode(frame.payload)) as { peerId: string }
    const endpoint = frame.endpoint
    const lock = this.locks.get(endpoint)

    if (lock && lock.holder === peerId) {
      this.locks.delete(endpoint)
      this.emit('lock:released', { endpoint, holder: peerId })
    }
  }

  private handleQuery(frame: import('./frame.js').DecodedFrame, conn: PeerConnection): void {
    const eql = frame.eql ?? '*'
    const { limit = 100 } = JSON.parse(new TextDecoder().decode(frame.payload)) as { limit?: number; offset?: number }
    const pattern = parseEql(eql)

    // Scan local store
    const scope = extractScope(pattern) || ''
    const entries = this.localStore.scan(scope, limit)
    const matching = entries.filter(e => matchEql(pattern, e.key, e.value as Record<string, unknown>))

    const respFrame = makeQueryRespFrame(eql, matching)
    this.sendToPeer(conn.peerId ?? '', respFrame)
  }

  private handleSubscribe(frame: import('./frame.js').DecodedFrame, conn: PeerConnection): void {
    const subId = frame.endpoint
    const eql = frame.eql ?? '*'

    this.subscriptions.set(subId, {
      subId,
      eqlPattern: parseEql(eql),
      callback: (event) => {
        // Forward matching events to subscriber
        const dispatchFrame = makeDispatchFrame(event.endpoint, event.data)
        this.sendToPeer(conn.peerId ?? '', dispatchFrame)
      },
    })
  }

  private handleUnsubscribe(frame: import('./frame.js').DecodedFrame): void {
    this.subscriptions.delete(frame.endpoint)
  }

  // ── Public API ──────────────────────────────────────────────────────────

  /** Dispatch an event to the mesh */
  dispatch(event: { type: string; data: unknown; sepmMode?: SepmModeValue }): void {
    const endpoint = event.type
    const frame = makeDispatchFrame(endpoint, event.data, event.sepmMode)

    // Check if endpoint is local or remote
    const owner = this.findEndpointOwner(endpoint)

    if (owner === this.peerId || owner === null) {
      // Local dispatch
      this.handleDispatch({ type: FrameType.DISPATCH, endpoint, payload: new TextEncoder().encode(JSON.stringify(event.data)), eql: undefined, sepmMode: event.sepmMode })
    } else {
      // Remote dispatch
      this.sendToPeer(owner, frame)
    }
  }

  /** Query the mesh (pull model) */
  async query(eql: string, limit = 100): Promise<StorageEntry[]> {
    const pattern = parseEql(eql)
    const scope = extractScope(pattern) || ''

    // Query local store first
    const local = this.localStore.scan(scope, limit)
    const matching = local.filter(e => matchEql(pattern, e.key, e.value as Record<string, unknown>))

    // Also query remote peers
    const remotePromises = [...this.connections.keys()]
      .filter(k => !k.startsWith('_pending:'))
      .map(async peerId => {
        try {
          const queryFrame = makeQueryFrame(eql, limit)
          await this.sendToPeer(peerId, queryFrame)
          return [] as StorageEntry[] // Results come async via QUERY_RESP
        } catch {
          return [] as StorageEntry[]
        }
      })

    await Promise.allSettled(remotePromises)
    return matching
  }

  /** Subscribe to events matching EQL */
  subscribe(eql: string, callback: (event: PeerEvent) => void): { unsubscribe: () => void } {
    const subId = `${this.peerId}:sub:${Date.now()}:${Math.random().toString(36).slice(2)}`
    const pattern = parseEql(eql)

    this.subscriptions.set(subId, { subId, eqlPattern: pattern, callback })

    // Also register with remote peers
    const subFrame = makeSubscribeFrame(subId, eql)
    for (const [peerId] of this.connections) {
      if (!peerId.startsWith('_pending:')) {
        this.sendToPeer(peerId, subFrame).catch(() => {})
      }
    }

    return {
      unsubscribe: () => {
        this.subscriptions.delete(subId)
        const unsubFrame = makeUnsubscribeFrame(subId)
        for (const [peerId] of this.connections) {
          if (!peerId.startsWith('_pending:')) {
            this.sendToPeer(peerId, unsubFrame).catch(() => {})
          }
        }
      },
    }
  }

  /** Acquire a distributed mutex lock */
  async acquireLock(endpoint: string, ttlMs = 30000): Promise<boolean> {
    // Check local lock state first
    const existing = this.locks.get(endpoint)
    if (existing && existing.holder === this.peerId && Date.now() < existing.acquiredAt + existing.ttlMs) {
      // We already hold the lock — renew
      existing.acquiredAt = Date.now()
      existing.ttlMs = ttlMs
      return true
    }

    // Try to acquire via the responsible peer(s)
    const lockReqFrame = makeLockReqFrame(endpoint, this.peerId, ttlMs)
    const targets = this.ring.responsibleNodes(`lock/${endpoint}`, this.config.storage.dht?.replicationFactor ?? 3)

    for (const target of targets) {
      try {
        await this.sendToPeer(target, lockReqFrame)
      } catch { continue }
    }

    // Wait for ACK/NACK (simplified — in production use Promise with timeout)
    return new Promise((resolve) => {
      const timeout = setTimeout(() => resolve(false), 5000)

      const onGranted = (info: { endpoint: string; holder: string }) => {
        if (info.endpoint === endpoint && info.holder === this.peerId) {
          clearTimeout(timeout)
          this.off('lock:granted', onGranted)
          resolve(true)
        }
      }

      const onDenied = (info: { endpoint: string }) => {
        if (info.endpoint === endpoint) {
          clearTimeout(timeout)
          this.off('lock:denied', onDenied)
          resolve(false)
        }
      }

      this.on('lock:granted', onGranted)
      this.on('lock:denied', onDenied)
    })
  }

  /** Release a distributed mutex lock */
  releaseLock(endpoint: string): void {
    const lock = this.locks.get(endpoint)
    if (lock && lock.holder === this.peerId) {
      this.locks.delete(endpoint)
      const releaseFrame = makeLockReleaseFrame(endpoint, this.peerId)
      const targets = this.ring.responsibleNodes(`lock/${endpoint}`, this.config.storage.dht?.replicationFactor ?? 3)
      for (const target of targets) {
        this.sendToPeer(target, releaseFrame).catch(() => {})
      }
      this.emit('lock:released', { endpoint, holder: this.peerId })
    }
  }

  /** Get shared state */
  async getState(key: string): Promise<StorageEntry | null> {
    return this.storage.get(key)
  }

  /** Set shared state */
  async setState(key: string, value: unknown): Promise<void> {
    this.lamportClock++
    const entry: StorageEntry = {
      key,
      value,
      version: this.lamportClock,
      origin: this.peerId,
      timestamp: Date.now(),
    }
    await this.storage.set(key, entry)
  }

  /** Watch shared state changes */
  watchState(prefix: string, callback: (entry: StorageEntry) => void): () => void {
    return this.storage.watch(prefix, callback)
  }

  /** List alive peers */
  getPeers(): PeerInfo[] {
    return [...this.peerInfoMap.values()].filter(p => p.alive)
  }

  /** Find which peer owns an endpoint */
  findEndpointOwner(endpoint: string): string | null {
    // Check routing table for matching prefix
    for (const entry of this.routingTable) {
      if (endpoint.startsWith(entry.prefix)) {
        return entry.peerId
      }
    }
    // Fall back to DHT
    const peers = this.ring.responsibleNodes(endpoint, 1)
    return peers[0] ?? null
  }

  /** Check if an endpoint is local */
  isLocal(endpoint: string): boolean {
    return this.findEndpointOwner(endpoint) === this.peerId
  }

  // ── Internal ───────────────────────────────────────────────────────────

  private getOwnedEndpoints(): string[] {
    // By default, we own endpoints that hash to us
    return [`peer:${this.peerId}`]
  }

  private async sendToPeer(peerId: string, frame: Frame): Promise<void> {
    const conn = this.connections.get(peerId)
    if (!conn) throw new Error(`No connection to peer: ${peerId}`)
    this.sendRaw(conn.socket, frame)
  }

  private sendRaw(socket: net.Socket, frame: Frame): void {
    const wireData = wrapFrameForWire(frame)
    socket.write(wireData)
  }

  private heartbeatLoop(): void {
    if (!this.running) return
    const now = Date.now()

    for (const [peerId, conn] of this.connections) {
      if (peerId.startsWith('_pending:')) continue

      // Check if peer is dead (3 missed heartbeats = 15s)
      if (now - conn.lastSeen > 15000) {
        this.ring.removeNode(peerId)
        this.connections.delete(peerId)
        this.peerInfoMap.delete(peerId)
        this.routingTable = this.routingTable.filter(r => r.peerId !== peerId)
        conn.socket.destroy()
        this.emit('peer:dead', { peerId })
        continue
      }

      // Send PING
      try {
        this.sendToPeer(peerId, makePingFrame(peerId))
      } catch {
        // Connection broken
      }
    }
  }

  private isPeerDead(peerId: string): boolean {
    const info = this.peerInfoMap.get(peerId)
    if (!info) return true
    const conn = this.connections.get(peerId)
    if (!conn) return true
    return Date.now() - conn.lastSeen > 15000
  }
}

// ── Factory ───────────────────────────────────────────────────────────────

export function createPeerMesh(config: PeerMeshConfig): PeerMesh {
  return new PeerMesh(config)
}
