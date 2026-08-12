export type ChannelLeaseDirection = 'client-to-server' | 'server-to-client' | 'bidirectional'
export type ChannelLeaseApplyMode = 'shared' | 'fastest'

export interface ChannelConnectionInfo {
  transport: string
  connectionId: string
  state: 'open' | 'requested'
  meta?: Record<string, unknown>
}

export interface ChannelLeaseRequest {
  /** Logical topic/subscription carried by the physical connection. */
  topic: string
  /** Owner of the lease, usually a component/island/custom runtime scope. */
  ownerId: string
  /** Required call direction for this logical channel. */
  direction: ChannelLeaseDirection
  /** Preferred transport. Defaults to wss for browser reverse calls. */
  transport?: string
  /** Logical channel application mode. shared multiplexes; fastest requests a dedicated connection. */
  applyMode?: ChannelLeaseApplyMode
  /** Reuse this physical connection when supplied and registered. */
  connectionId?: string
  /** Transport-specific metadata copied onto newly requested connections. */
  meta?: Record<string, unknown>
}

export interface ChannelLease {
  id: string
  topic: string
  ownerId: string
  direction: ChannelLeaseDirection
  transport: string
  applyMode: ChannelLeaseApplyMode
  connectionId: string
  /** True when the registry had to create a requested physical connection slot. */
  requiresConnection: boolean
}

export interface ChannelTopicInfo {
  topic: string
  refCount: number
  leaseIds: string[]
}

export interface ChannelConnectionSnapshot extends ChannelConnectionInfo {
  topics: ChannelTopicInfo[]
}

interface ConnectionRecord extends ChannelConnectionInfo {
  topics: Map<string, Set<string>>
}

/**
 * Tracks logical channel leases over physical transports.
 *
 * The registry does not open sockets. It models the rule that logical channels
 * are topic leases carried by a physical connection, normally WSS in browsers.
 * Adapters can observe `requiresConnection` or requested connection snapshots
 * and open the actual transport.
 */
export class ChannelLeaseRegistry {
  private _connectionSeq = 0
  private _leaseSeq = 0
  private _connections = new Map<string, ConnectionRecord>()
  private _leases = new Map<string, ChannelLease>()

  registerConnection(info: Omit<ChannelConnectionInfo, 'state'> & { state?: 'open' | 'requested' }): ChannelConnectionInfo {
    const existing = this._connections.get(info.connectionId)
    if (existing) {
      existing.transport = info.transport
      existing.state = info.state ?? 'open'
      existing.meta = info.meta
      return this.snapshotConnection(existing)
    }
    const record: ConnectionRecord = {
      transport: info.transport,
      connectionId: info.connectionId,
      state: info.state ?? 'open',
      meta: info.meta,
      topics: new Map(),
    }
    this._connections.set(record.connectionId, record)
    return this.snapshotConnection(record)
  }

  unregisterConnection(connectionId: string): boolean {
    const record = this._connections.get(connectionId)
    if (!record) return false
    for (const leaseIds of record.topics.values()) {
      for (const leaseId of leaseIds) this._leases.delete(leaseId)
    }
    return this._connections.delete(connectionId)
  }

  acquire(request: ChannelLeaseRequest): ChannelLease {
    if (!request.topic) throw new Error('[channel-lease] topic is required')
    if (!request.ownerId) throw new Error('[channel-lease] ownerId is required')

    const transport = request.transport ?? 'wss'
    const applyMode = request.applyMode ?? 'shared'
    let connection = request.connectionId ? this._connections.get(request.connectionId) : undefined
    if (!connection && applyMode === 'shared') connection = this.findOpenConnection(transport)

    let requiresConnection = false
    if (!connection) {
      requiresConnection = true
      const connectionId = request.connectionId ?? `${transport}_${++this._connectionSeq}`
      connection = {
        transport,
        connectionId,
        state: 'requested',
        meta: request.meta,
        topics: new Map(),
      }
      this._connections.set(connectionId, connection)
    }

    const id = `lease_${++this._leaseSeq}`
    const lease: ChannelLease = {
      id,
      topic: request.topic,
      ownerId: request.ownerId,
      direction: request.direction,
      transport: connection.transport,
      applyMode,
      connectionId: connection.connectionId,
      requiresConnection,
    }
    this._leases.set(id, lease)

    let topicLeases = connection.topics.get(request.topic)
    if (!topicLeases) {
      topicLeases = new Set()
      connection.topics.set(request.topic, topicLeases)
    }
    topicLeases.add(id)

    return { ...lease }
  }

  release(leaseId: string): boolean {
    const lease = this._leases.get(leaseId)
    if (!lease) return false
    this._leases.delete(leaseId)
    const connection = this._connections.get(lease.connectionId)
    const topicLeases = connection?.topics.get(lease.topic)
    topicLeases?.delete(leaseId)
    if (topicLeases && topicLeases.size === 0) connection?.topics.delete(lease.topic)
    return true
  }

  getLease(leaseId: string): ChannelLease | undefined {
    const lease = this._leases.get(leaseId)
    return lease ? { ...lease } : undefined
  }

  listLeases(): ChannelLease[] {
    return Array.from(this._leases.values(), lease => ({ ...lease }))
  }

  getConnection(connectionId: string): ChannelConnectionSnapshot | undefined {
    const record = this._connections.get(connectionId)
    return record ? this.snapshotConnection(record) : undefined
  }

  listConnections(): ChannelConnectionSnapshot[] {
    return Array.from(this._connections.values(), record => this.snapshotConnection(record))
  }

  private findOpenConnection(transport: string): ConnectionRecord | undefined {
    for (const record of this._connections.values()) {
      if (record.transport === transport && record.state === 'open') return record
    }
    return undefined
  }

  private snapshotConnection(record: ConnectionRecord): ChannelConnectionSnapshot {
    return {
      transport: record.transport,
      connectionId: record.connectionId,
      state: record.state,
      meta: record.meta,
      topics: Array.from(record.topics.entries(), ([topic, leaseIds]) => ({
        topic,
        refCount: leaseIds.size,
        leaseIds: Array.from(leaseIds),
      })),
    }
  }
}

const _channelLeaseRegistries = new Map<string, ChannelLeaseRegistry>()

export function getChannelLeaseRegistry(centerId = 'default'): ChannelLeaseRegistry {
  let registry = _channelLeaseRegistries.get(centerId)
  if (!registry) {
    registry = new ChannelLeaseRegistry()
    _channelLeaseRegistries.set(centerId, registry)
  }
  return registry
}

export function deleteChannelLeaseRegistry(centerId: string): void {
  _channelLeaseRegistries.delete(centerId)
}
