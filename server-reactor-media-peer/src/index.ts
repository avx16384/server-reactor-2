// ── server-reactor-media-peer ────────────────────────────────────────────────────
//
// SMP peer protocol for server-reactor-media
// DHT storage, EQL, SEPM, distributed mutex, endpoint routing

// Types
export type {
  FrameTypeValue,
  SepmModeValue,
  PeerInfo,
  Frame,
  JoinPayload,
  WelcomePayload,
  RoutingEntry,
  StorageEntry,
  LockEntry,
  EqlSegment,
  EqlPattern,
  EqlCondition,
  EqlExpr,
  SepmModeName,
  PeerEvent,
  StorageProvider,
  PeerMeshConfig,
} from './types.js'
export { FrameType, SepmMode } from './types.js'

// Frame protocol
export {
  encodeFrame,
  decodeFrame,
  FrameReader,
  wrapFrameForWire,
  makePingFrame,
  makePongFrame,
  makeJoinFrame,
  makeWelcomeFrame,
  makeLeaveFrame,
  makeDispatchFrame,
  makeStateSyncFrame,
  makeStateGetFrame,
  makeStateRespFrame,
  makeQueryFrame,
  makeQueryRespFrame,
  makeSubscribeFrame,
  makeUnsubscribeFrame,
  makeLockReqFrame,
  makeLockAckFrame,
  makeLockNackFrame,
  makeLockReleaseFrame,
} from './frame.js'
export type { DecodedFrame } from './frame.js'

// Consistent hash ring
export { ConsistentHashRing } from './ring.js'

// EQL
export { parseEql, matchEql, extractScope } from './eql.js'

// Storage
export { MemoryLocalStore, DhtStorageProvider } from './storage.js'
export { RedisStorageProvider } from './redis-storage.js'

// Mesh
export { PeerMesh, createPeerMesh } from './mesh.js'

// Hooks
export { PeerHookContext } from './hooks.js'
