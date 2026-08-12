/**
 * server-reactor-redis — Redis adapter for server-reactor.
 *
 * Provides:
 *   - RedisCache: CacheInterface implementation backed by Redis
 *   - RedisCollection: typed Redis data structure access (list, set, sorted-set, hash)
 *   - useRedisCollection(): hook to access a Redis collection inside a reactor
 *   - createRedisClient(): convenience factory for ioredis client
 *
 * Single-machine focus. Uses ioredis as the Redis driver.
 */

import Redis from 'ioredis'
import { type CacheInterface, useInjected } from 'server-reactor'

// ── Redis Client Factory ──────────────────────────────────────────────

export interface RedisClientOptions {
  /** Redis URL (default: redis://127.0.0.1:6379) */
  url?: string
  /** Key prefix for namespacing (default: '') */
  prefix?: string
  /** Default TTL in seconds for cache entries (default: 0 = no TTL) */
  defaultTtl?: number
}

/**
 * Minimal Redis client interface.
 * Matches ioredis API surface used by this package.
 * Users can provide their own ioredis instance or compatible client.
 */
export interface RedisClient {
  get(key: string): Promise<string | null>
  set(key: string, value: string, ...args: any[]): Promise<string | null>
  del(key: string | string[]): Promise<number>
  exists(key: string | string[]): Promise<number>
  expire(key: string, seconds: number): Promise<number>
  ttl(key: string): Promise<number>

  // List
  lpush(key: string, ...values: string[]): Promise<number>
  rpush(key: string, ...values: string[]): Promise<number>
  lpop(key: string): Promise<string | null>
  rpop(key: string): Promise<string | null>
  lrange(key: string, start: number, stop: number): Promise<string[]>
  llen(key: string): Promise<number>
  lrem(key: string, count: number, value: string): Promise<number>
  ltrim(key: string, start: number, stop: number): Promise<string>

  // Set
  sadd(key: string, ...members: string[]): Promise<number>
  srem(key: string, ...members: string[]): Promise<number>
  smembers(key: string): Promise<string[]>
  sismember(key: string, member: string): Promise<number>
  scard(key: string): Promise<number>

  // Sorted Set
  zadd(key: string, ...args: any[]): Promise<number>
  zrem(key: string, ...members: string[]): Promise<number>
  zrange(key: string, start: number, stop: number, ...args: any[]): Promise<string[]>
  zrangebyscore(key: string, min: number | string, max: number | string, ...args: any[]): Promise<string[]>
  zremrangebyscore(key: string, min: number | string, max: number | string): Promise<number>
  zcard(key: string): Promise<number>
  zscore(key: string, member: string): Promise<string | null>
  zrank(key: string, member: string): Promise<number | null>
  zrevrange(key: string, start: number, stop: number, ...args: any[]): Promise<string[]>

  // Hash
  hget(key: string, field: string): Promise<string | null>
  hset(key: string, ...args: any[]): Promise<number>
  hdel(key: string, ...fields: string[]): Promise<number>
  hgetall(key: string): Promise<Record<string, string>>
  hexists(key: string, field: string): Promise<number>
  hkeys(key: string): Promise<string[]>
  hvals(key: string): Promise<string[]>
  hlen(key: string): Promise<number>
  hmget(key: string, ...fields: string[]): Promise<(string | null)[]>

  // Pub/Sub
  publish(channel: string, message: string): Promise<number>
  subscribe(channel: string, callback: (message: string) => void): Promise<void>
  unsubscribe(channel: string): Promise<void>

  // General
  ping(): Promise<string>
  quit(): Promise<string>
  keys(pattern: string): Promise<string[]>
  scan(cursor: number, ...args: any[]): Promise<[cursor: number, keys: string[]]>
  incr(key: string): Promise<number>
  decr(key: string): Promise<number>
  incrby(key: string, increment: number): Promise<number>
  mget(...keys: string[]): Promise<(string | null)[]>
  mset(...keyvalues: string[]): Promise<string>
  type(key: string): Promise<string>
}

// ── RedisCache — CacheInterface adapter ───────────────────────────────

/**
 * Redis-backed CacheInterface implementation for server-reactor.
 *
 * Usage:
 *   import Redis from 'ioredis'
 *   const redis = new Redis()
 *   const cache = new RedisCache(redis, { prefix: 'app:', defaultTtl: 300 })
 *   setCacheProvider(cache)
 *
 * Or with createRedisClient helper:
 *   const { client, cache } = createRedisClient({ prefix: 'app:' })
 *   setCacheProvider(cache)
 */
export class RedisCache implements CacheInterface {
  private client: RedisClient
  private prefix: string
  private defaultTtl: number

  constructor(client: RedisClient, options: RedisClientOptions = {}) {
    this.client = client
    this.prefix = options.prefix || ''
    this.defaultTtl = options.defaultTtl || 0
  }

  private prefixKey(key: string): string {
    return `${this.prefix}${key}`
  }

  async get(key: string): Promise<string | undefined> {
    const val = await this.client.get(this.prefixKey(key))
    return val ?? undefined
  }

  async set(key: string, value: string, ttl?: number): Promise<void> {
    const effectiveTtl = ttl ?? this.defaultTtl
    const pk = this.prefixKey(key)
    if (effectiveTtl > 0) {
      await this.client.set(pk, value, 'EX', effectiveTtl)
    } else {
      await this.client.set(pk, value)
    }
  }

  async del(key: string): Promise<void> {
    await this.client.del(this.prefixKey(key))
  }

  async has(key: string): Promise<boolean> {
    const exists = await this.client.exists(this.prefixKey(key))
    return exists === 1
  }

  async getJson<T>(key: string): Promise<T | undefined> {
    const val = await this.get(key)
    if (val === undefined) return undefined
    try {
      return JSON.parse(val) as T
    } catch {
      return undefined
    }
  }

  async setJson<T>(key: string, value: T, ttl?: number): Promise<void> {
    await this.set(key, JSON.stringify(value), ttl)
  }
}

// ── RedisCollection — typed Redis data structures ─────────────────────

export type CollectionType = 'list' | 'set' | 'sorted-set' | 'hash'

export interface RedisList {
  push(value: string, ...values: string[]): Promise<number>
  unshift(value: string, ...values: string[]): Promise<number>
  pop(): Promise<string | null>
  shift(): Promise<string | null>
  range(start?: number, stop?: number): Promise<string[]>
  length(): Promise<number>
  remove(count: number, value: string): Promise<number>
  trim(start: number, stop: number): Promise<string>
  setAt(index: number, value: string): Promise<string>
  getByIndex(index: number): Promise<string | null>
}

export interface RedisSet {
  add(...members: string[]): Promise<number>
  remove(...members: string[]): Promise<number>
  members(): Promise<string[]>
  has(member: string): Promise<boolean>
  size(): Promise<number>
  /** Move member from this set to another */
  move(destination: string, member: string): Promise<boolean>
}

export interface RedisSortedSet {
  add(score: number, member: string, ...scoreMembers: [number, string][]): Promise<number>
  remove(...members: string[]): Promise<number>
  range(start?: number, stop?: number): Promise<string[]>
  rangeByScore(min: number | string, max: number | string): Promise<string[]>
  revrange(start?: number, stop?: number): Promise<string[]>
  removeByScore(min: number | string, max: number | string): Promise<number>
  card(): Promise<number>
  score(member: string): Promise<number | null>
  rank(member: string): Promise<number | null>
  revrank(member: string): Promise<number | null>
  rangeWithScores(start?: number, stop?: number): Promise<{ member: string; score: number }[]>
}

export interface RedisHash {
  get(field: string): Promise<string | null>
  set(field: string, value: string, ...fieldValues: [string, string][]): Promise<number>
  delete(...fields: string[]): Promise<number>
  getAll(): Promise<Record<string, string>>
  has(field: string): Promise<boolean>
  keys(): Promise<string[]>
  values(): Promise<string[]>
  length(): Promise<number>
  mget(...fields: string[]): Promise<(string | null)[]>
  incrBy(field: string, increment: number): Promise<number>
}

export type RedisCollection = RedisList | RedisSet | RedisSortedSet | RedisHash

function prefixKey(client: RedisClient, prefix: string, key: string): string {
  return `${prefix}${key}`
}

/**
 * Create a typed Redis collection wrapper.
 *
 * Usage:
 *   const list = createRedisCollection(client, 'my-list', 'list')
 *   await list.push('a', 'b', 'c')
 *   const items = await list.range(0, -1)
 *
 *   const hash = createRedisCollection(client, 'user:1', 'hash')
 *   await hash.set('name', 'Alice', ['age', '30'])
 *   const data = await hash.getAll()
 */
export function createRedisCollection(
  client: RedisClient,
  key: string,
  type: CollectionType,
  options: { prefix?: string } = {},
): RedisCollection {
  const pk = () => prefixKey(client, options.prefix || '', key)

  switch (type) {
    case 'list':
      return {
        async push(value: string, ...values: string[]) {
          return client.rpush(pk(), value, ...values)
        },
        async unshift(value: string, ...values: string[]) {
          return client.lpush(pk(), value, ...values)
        },
        async pop() {
          return client.rpop(pk())
        },
        async shift() {
          return client.lpop(pk())
        },
        async range(start = 0, stop = -1) {
          return client.lrange(pk(), start, stop)
        },
        async length() {
          return client.llen(pk())
        },
        async remove(count: number, value: string) {
          return client.lrem(pk(), count, value)
        },
        async trim(start: number, stop: number) {
          return client.ltrim(pk(), start, stop)
        },
        async setAt(index: number, value: string) {
          return client.set(pk(), value) as unknown as string
        },
        async getByIndex(index: number) {
          const items = await client.lrange(pk(), index, index)
          return items.length > 0 ? items[0] : null
        },
      } satisfies RedisList

    case 'set':
      return {
        async add(...members: string[]) {
          return client.sadd(pk(), ...members)
        },
        async remove(...members: string[]) {
          return client.srem(pk(), ...members)
        },
        async members() {
          return client.smembers(pk())
        },
        async has(member: string) {
          const result = await client.sismember(pk(), member)
          return result === 1
        },
        async size() {
          return client.scard(pk())
        },
        async move(destination: string, member: string) {
          // smove not in our minimal interface; use add+remove
          const destPk = prefixKey(client, options.prefix || '', destination)
          const hasIt = await client.sismember(pk(), member)
          if (!hasIt) return false
          await client.sadd(destPk, member)
          await client.srem(pk(), member)
          return true
        },
      } satisfies RedisSet

    case 'sorted-set':
      return {
        async add(score: number, member: string, ...scoreMembers: [number, string][]) {
          const args: (string | number)[] = [score, member]
          for (const [s, m] of scoreMembers) {
            args.push(s, m)
          }
          return client.zadd(pk(), ...args)
        },
        async remove(...members: string[]) {
          return client.zrem(pk(), ...members)
        },
        async range(start = 0, stop = -1) {
          return client.zrange(pk(), start, stop)
        },
        async rangeByScore(min: number | string, max: number | string) {
          return client.zrangebyscore(pk(), min, max)
        },
        async revrange(start = 0, stop = -1) {
          return client.zrevrange(pk(), start, stop)
        },
        async removeByScore(min: number | string, max: number | string) {
          return client.zremrangebyscore(pk(), min, max)
        },
        async card() {
          return client.zcard(pk())
        },
        async score(member: string) {
          const s = await client.zscore(pk(), member)
          return s !== null ? parseFloat(s) : null
        },
        async rank(member: string) {
          return client.zrank(pk(), member)
        },
        async revrank(member: string) {
          // zrevrank not in minimal interface; approximate via card - rank - 1
          const r = await client.zrank(pk(), member)
          if (r === null) return null
          const c = await client.zcard(pk())
          return c - r - 1
        },
        async rangeWithScores(start = 0, stop = -1) {
          const members = await client.zrange(pk(), start, stop, 'WITHSCORES') as unknown as string[]
          const result: { member: string; score: number }[] = []
          for (let i = 0; i < members.length; i += 2) {
            result.push({ member: members[i], score: parseFloat(members[i + 1]) })
          }
          return result
        },
      } satisfies RedisSortedSet

    case 'hash':
      return {
        async get(field: string) {
          return client.hget(pk(), field)
        },
        async set(field: string, value: string, ...fieldValues: [string, string][]) {
          const args: string[] = [field, value]
          for (const [f, v] of fieldValues) {
            args.push(f, v)
          }
          return client.hset(pk(), ...args)
        },
        async delete(...fields: string[]) {
          return client.hdel(pk(), ...fields)
        },
        async getAll() {
          return client.hgetall(pk())
        },
        async has(field: string) {
          const result = await client.hexists(pk(), field)
          return result === 1
        },
        async keys() {
          return client.hkeys(pk())
        },
        async values() {
          return client.hvals(pk())
        },
        async length() {
          return client.hlen(pk())
        },
        async mget(...fields: string[]) {
          return client.hmget(pk(), ...fields)
        },
        async incrBy(field: string, increment: number) {
          // hincrby not in minimal interface; simulate with get+set
          const current = await client.hget(pk(), field)
          const newVal = (parseInt(current || '0', 10) + increment).toString()
          await client.hset(pk(), field, newVal)
          return parseInt(newVal, 10)
        },
      } satisfies RedisHash
  }
}

// ── useRedisCollection Hook ────────────────────────────────────────────

export interface UseRedisCollectionOptions {
  /** Collection key name */
  key: string
  /** Collection type: list | set | sorted-set | hash */
  type: CollectionType
  /** Optional key prefix */
  prefix?: string
  /** Provider id to look up (default: 'redis') */
  providerId?: string
}

/**
 * Access a Redis collection inside a reactor component.
 *
 * Usage:
 *   const list = useRedisCollection({ key: 'tasks', type: 'list' })
 *   await list.push('task-1', 'task-2')
 *   const items = await list.range(0, -1)
 *
 *   const hash = useRedisCollection({ key: 'user:1', type: 'hash' })
 *   await hash.set('name', 'Alice')
 *   const data = await hash.getAll()
 *
 * The Redis client must be injected via <RedisProvider> or <provider id="redis" class="redis-client">.
 */
export function useRedisCollection(options: UseRedisCollectionOptions): RedisCollection {
  const { key, type, prefix, providerId } = options

  const client = useInjected(
    providerId
      ? { id: providerId, class: 'redis-client' }
      : { class: 'redis-client' }
  ) as RedisClient | undefined

  if (!client) {
    throw new Error(
      'useRedisCollection: no Redis client found. Wrap your component with <RedisProvider> or <provider id="redis" class="redis-client">.',
    )
  }

  return createRedisCollection(client, key, type, { prefix })
}

export interface UseRedisOptions {
  /** Provider id to look up (default: any provider with class 'redis-client') */
  providerId?: string
}

/**
 * Access the injected Redis client inside a reactor component.
 *
 * This is the low-level hook. Use `useRedisCollection()` when the component
 * wants a typed list/set/sorted-set/hash wrapper.
 */
export function useRedis(options: UseRedisOptions = {}): RedisClient {
  const client = useInjected(
    options.providerId
      ? { id: options.providerId, class: 'redis-client' }
      : { class: 'redis-client' }
  ) as RedisClient | undefined

  if (!client) {
    throw new Error(
      'useRedis: no Redis client found. Wrap your component with <RedisProvider> or <provider id="redis" class="redis-client">.',
    )
  }

  return client
}

// ── RedisProvider Component ────────────────────────────────────────────

export interface RedisProviderProps {
  /** The Redis client instance to inject */
  client: RedisClient
  /** Optional provider id (default: 'redis') */
  id?: string
  /** Child components that can consume the provider */
  children?: any
}

/**
 * Provide a Redis client to the subtree.
 *
 * Usage:
 *   <RedisProvider client={ioredisClient}>
 *     <TaskList />
 *   </RedisProvider>
 *
 * Child components can use useRedisCollection() or useCache() (if RedisCache is set).
 */
export function RedisProvider(props: RedisProviderProps): any {
  // Return a provider element — this is a plain object since we don't
  // import JSX runtime from server-reactor here (avoid circular deps).
  // Users can also use <provider id="redis" class="redis-client" value={client}> directly.
  return {
    type: 'provider',
    props: {
      id: props.id || 'redis',
      class: 'redis-client',
      value: props.client,
      children: props.children,
    },
  }
}

// ── createRedisClient convenience ─────────────────────────────────────

export interface CreateRedisClientResult {
  /** The ioredis (or compatible) client instance */
  client: RedisClient
  /** RedisCache adapter implementing CacheInterface */
  cache: RedisCache
  /** Connect and verify the client */
  connect(): Promise<void>
  /** Disconnect the client */
  disconnect(): Promise<void>
}

/**
 * Create a Redis client + cache adapter from options.
 *
 * This is a convenience function. You can also create your own ioredis client
 * and pass it to RedisCache directly.
 *
 * Usage:
 *   const { client, cache, connect, disconnect } = createRedisClient({ url: 'redis://localhost:6379', prefix: 'app:' })
 *   await connect()
 *   setCacheProvider(cache)
 */
export function createRedisClient(options: RedisClientOptions = {}): CreateRedisClientResult {
  const client = new Redis(options.url || 'redis://127.0.0.1:6379')
  const cache = new RedisCache(client as unknown as RedisClient, options)
  return {
    client: client as unknown as RedisClient,
    cache,
    async connect() {
      await client.ping()
    },
    async disconnect() {
      await client.quit()
    },
  }
}
