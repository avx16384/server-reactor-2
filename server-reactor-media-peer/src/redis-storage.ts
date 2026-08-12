import type { StorageEntry, StorageProvider } from './types.js'

// ── Redis Storage Provider ────────────────────────────────────────────────
//
// Drop-in replacement for DhtStorageProvider.
// Uses Redis as the backing store with pub/sub for watch.
//
// Requires 'ioredis' or 'redis' package installed.

interface RedisClient {
  get(key: string): Promise<string | null>
  set(key: string, value: string, ...args: unknown[]): Promise<unknown>
  del(key: string): Promise<number>
  keys(pattern: string): Promise<string[]>
  mget(keys: string[]): Promise<(string | null)[]>
  eval(script: string, numKeys: number, ...args: unknown[]): Promise<unknown>
  publish(channel: string, message: string): Promise<number>
  psubscribe(pattern: string): Promise<unknown>
  punsubscribe(pattern: string): Promise<unknown>
  on(event: string, handler: (...args: unknown[]) => void): unknown
  off(event: string, handler: (...args: unknown[]) => void): unknown
  quit(): Promise<unknown>
}

export class RedisStorageProvider implements StorageProvider {
  private redis: RedisClient
  private subscriber: RedisClient
  private keyPrefix: string
  private watchers = new Map<string, Set<(entry: StorageEntry) => void>>()
  private running = false

  constructor(opts: { redis: RedisClient; subscriber: RedisClient; keyPrefix?: string }) {
    this.redis = opts.redis
    this.subscriber = opts.subscriber
    this.keyPrefix = opts.keyPrefix ?? 'smp:'
  }

  async start(): Promise<void> {
    this.running = true
  }

  async stop(): Promise<void> {
    this.running = false
    // Clean up subscriber
    for (const [prefix] of this.watchers) {
      try { await this.subscriber.punsubscribe(`${this.keyPrefix}watch:${prefix}*`) } catch {}
    }
  }

  async get(key: string): Promise<StorageEntry | null> {
    const json = await this.redis.get(`${this.keyPrefix}${key}`)
    if (!json) return null
    try {
      return JSON.parse(json)
    } catch {
      return null
    }
  }

  async set(key: string, entry: StorageEntry): Promise<void> {
    const json = JSON.stringify(entry)
    const redisKey = `${this.keyPrefix}${key}`
    await this.redis.set(redisKey, json)
    await this.redis.publish(`${this.keyPrefix}watch:${key}`, json)
  }

  async delete(key: string): Promise<void> {
    await this.redis.del(`${this.keyPrefix}${key}`)
  }

  async scan(prefix: string, opts?: { limit?: number }): Promise<StorageEntry[]> {
    const keys = await this.redis.keys(`${this.keyPrefix}${prefix}*`)
    const limit = opts?.limit ?? keys.length
    if (keys.length === 0) return []

    const results = await this.redis.mget(keys.slice(0, limit))
    return results
      .filter((r): r is string => r !== null)
      .map(r => {
        try { return JSON.parse(r) as StorageEntry } catch { return null }
      })
      .filter((r): r is StorageEntry => r !== null)
  }

  watch(prefix: string, callback: (entry: StorageEntry) => void): () => void {
    if (!this.watchers.has(prefix)) {
      this.watchers.set(prefix, new Set())
    }
    this.watchers.get(prefix)!.add(callback)

    // Subscribe to Redis pub/sub for this prefix
    const pattern = `${this.keyPrefix}watch:${prefix}*`
    const handler = (channel: string, message: string) => {
      try {
        const entry = JSON.parse(message) as StorageEntry
        callback(entry)
      } catch {}
    }

    this.subscriber.psubscribe(pattern).catch(() => {})
    this.subscriber.on('pmessage', handler as (...args: unknown[]) => void)

    return () => {
      this.watchers.get(prefix)?.delete(callback)
      this.subscriber.off('pmessage', handler as (...args: unknown[]) => void)
      if (this.watchers.get(prefix)?.size === 0) {
        this.watchers.delete(prefix)
        this.subscriber.punsubscribe(pattern).catch(() => {})
      }
    }
  }

  async merge(key: string, entry: StorageEntry): Promise<void> {
    // Lua script for atomic CRDT compare-and-swap
    const script = `
      local current = redis.call('GET', KEYS[1])
      if current then
        local c = cjson.decode(current)
        if c.version > tonumber(ARGV[1]) then
          return 0
        end
        if c.version == tonumber(ARGV[1]) and c.origin < ARGV[2] then
          return 0
        end
      end
      redis.call('SET', KEYS[1], ARGV[3])
      redis.call('PUBLISH', KEYS[2], ARGV[3])
      return 1
    `
    const json = JSON.stringify(entry)
    await this.redis.eval(
      script,
      2,
      `${this.keyPrefix}${key}`,
      `${this.keyPrefix}watch:${key}`,
      entry.version.toString(),
      entry.origin,
      json,
    )
  }
}
