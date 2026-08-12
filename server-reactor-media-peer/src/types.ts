// ── Peer Protocol Types ──────────────────────────────────────────────────

/** Frame type codes — all communication uses these */
export const FrameType = {
  // Core
  DISPATCH: 0x01,
  STATE_SYNC: 0x02,
  STATE_GET: 0x03,
  STATE_RESP: 0x04,
  RELAY: 0x05,
  PING: 0x06,
  PONG: 0x07,
  JOIN: 0x08,
  WELCOME: 0x09,
  LEAVE: 0x0a,
  // Pull model
  QUERY: 0x10,
  QUERY_RESP: 0x11,
  SUBSCRIBE: 0x12,
  UNSUBSCRIBE: 0x13,
  REPLAY: 0x14,
  REPLAY_RESP: 0x15,
  // Mutex
  LOCK_REQ: 0x20,
  LOCK_ACK: 0x21,
  LOCK_NACK: 0x22,
  LOCK_RELEASE: 0x23,
  LOCK_WAIT: 0x24,
} as const

export type FrameTypeValue = (typeof FrameType)[keyof typeof FrameType]

/** SEPM processing modes */
export const SepmMode = {
  NONE: 0x00,
  ANY: 0x01,
  ALL: 0x02,
  QUORUM: 0x03,
  OWNER: 0x04,
} as const

export type SepmModeValue = (typeof SepmMode)[keyof typeof SepmMode]

// ── Peer Identity ────────────────────────────────────────────────────────

export interface PeerInfo {
  peerId: string
  address: string
  alive: boolean
  lastSeen: number
  /** Endpoint prefixes this peer owns */
  ownedEndpoints: string[]
}

// ── Frame Payloads ────────────────────────────────────────────────────────

export interface Frame {
  type: FrameTypeValue
  endpoint: string
  payload: Uint8Array
  /** SEPM mode (only for DISPATCH frames) */
  sepmMode?: SepmModeValue
  /** EQL pattern (for QUERY/SUBSCRIBE/REPLAY) */
  eql?: string
  /** Additional frame-type-specific fields */
  meta?: Record<string, unknown>
}

export interface JoinPayload {
  peerId: string
  address: string
  ownedEndpoints: string[]
  virtualNodePositions: number[]
}

export interface WelcomePayload {
  peerId: string
  address: string
  routingTable: RoutingEntry[]
  peers: PeerInfo[]
}

export interface RoutingEntry {
  prefix: string
  peerId: string
}

// ── Shared State ──────────────────────────────────────────────────────────

export interface StorageEntry {
  key: string
  value: unknown
  version: number
  origin: string
  timestamp: number
  ttlMs?: number
}

// ── Lock ──────────────────────────────────────────────────────────────────

export interface LockEntry {
  endpoint: string
  holder: string
  acquiredAt: number
  ttlMs: number
  version: number
  queue: string[]
}

// ── EQL ───────────────────────────────────────────────────────────────────

export type EqlSegment =
  | { kind: 'literal'; value: string }
  | { kind: 'wildcard' }
  | { kind: 'glob' }

export interface EqlPattern {
  segments: EqlSegment[]
  qualifier?: string
  condition?: EqlCondition
}

export type EqlCondition = {
  op: 'and' | 'or'
  left: EqlExpr | EqlCondition
  right: EqlExpr | EqlCondition
}

export interface EqlExpr {
  key: string
  op: '=' | '!=' | '~' | '>' | '<' | '>=' | '<='
  value: string | number | boolean
}

// ── SEPM ──────────────────────────────────────────────────────────────────

export type SepmModeName = 'none' | 'any' | 'all' | 'quorum' | 'owner'

// ── Peer Event ────────────────────────────────────────────────────────────

export interface PeerEvent {
  type: string
  endpoint: string
  data: unknown
  origin: string
  timestamp: number
  sepmMode?: SepmModeName
}

// ── Storage Provider ──────────────────────────────────────────────────────

export interface StorageProvider {
  get(key: string): Promise<StorageEntry | null>
  set(key: string, value: StorageEntry): Promise<void>
  delete(key: string): Promise<void>
  scan(prefix: string, opts?: { limit?: number }): Promise<StorageEntry[]>
  watch(prefix: string, callback: (entry: StorageEntry) => void): () => void
  merge(key: string, entry: StorageEntry): Promise<void>
  start(): Promise<void>
  stop(): Promise<void>
}

// ── Config ────────────────────────────────────────────────────────────────

export interface PeerMeshConfig {
  peerId: string
  listen: string
  seeds: string[]
  storage: {
    backend: 'dht' | 'redis' | 'custom'
    dht?: {
      replicationFactor: number
      virtualNodes: number
      antiEntropyInterval: number
      localStore: 'memory' | 'lmdb' | 'sqlite'
      lmdbPath?: string
    }
    redis?: {
      url: string
      keyPrefix?: string
    }
    customProvider?: StorageProvider
  }
}
