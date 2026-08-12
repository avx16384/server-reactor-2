/**
 * Tests for server-reactor-redis — real ioredis against local Garnet server.
 *
 * Requires Garnet (or Redis) running on 127.0.0.1:6379.
 * Keys are prefixed with 'test:' to avoid collisions.
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest'
import Redis from 'ioredis'
import {
  RedisCache,
  createRedisCollection,
  createRedisClient,
  type RedisClient,
} from '../src/index.js'

const TEST_PREFIX = 'test:unit:'
const REDIS_URL = 'redis://127.0.0.1:6379'

let redis: Redis

beforeAll(async () => {
  redis = new Redis(REDIS_URL)
  await redis.ping()
})

afterAll(async () => {
  // Clean up test keys
  const keys = await redis.keys(`${TEST_PREFIX}*`)
  if (keys.length > 0) await redis.del(...keys)
  await redis.quit()
})

beforeEach(async () => {
  // Clean up before each test
  const keys = await redis.keys(`${TEST_PREFIX}*`)
  if (keys.length > 0) await redis.del(...keys)
})

// ── RedisCache Tests ──────────────────────────────────────────────────

describe('RedisCache', () => {
  it('get/set basic string', async () => {
    const cache = new RedisCache(redis, { prefix: TEST_PREFIX })
    await cache.set('foo', 'bar')
    expect(await cache.get('foo')).toBe('bar')
  })

  it('get returns undefined for missing key', async () => {
    const cache = new RedisCache(redis, { prefix: TEST_PREFIX })
    expect(await cache.get('nonexistent')).toBeUndefined()
  })

  it('del removes key', async () => {
    const cache = new RedisCache(redis, { prefix: TEST_PREFIX })
    await cache.set('foo', 'bar')
    await cache.del('foo')
    expect(await cache.get('foo')).toBeUndefined()
  })

  it('has checks existence', async () => {
    const cache = new RedisCache(redis, { prefix: TEST_PREFIX })
    await cache.set('foo', 'bar')
    expect(await cache.has('foo')).toBe(true)
    expect(await cache.has('nope')).toBe(false)
  })

  it('getJson/setJson round-trip', async () => {
    const cache = new RedisCache(redis, { prefix: TEST_PREFIX })
    await cache.setJson('obj', { a: 1, b: 'two' })
    const result = await cache.getJson<{ a: number; b: string }>('obj')
    expect(result).toEqual({ a: 1, b: 'two' })
  })

  it('getJson returns undefined for missing key', async () => {
    const cache = new RedisCache(redis, { prefix: TEST_PREFIX })
    expect(await cache.getJson('nope')).toBeUndefined()
  })

  it('getJson returns undefined for invalid JSON', async () => {
    const cache = new RedisCache(redis, { prefix: TEST_PREFIX })
    await redis.set(`${TEST_PREFIX}bad`, 'not-json{{{')
    expect(await cache.getJson('bad')).toBeUndefined()
  })

  it('applies prefix to all keys', async () => {
    const cache = new RedisCache(redis, { prefix: TEST_PREFIX })
    await cache.set('mykey', 'val')
    const raw = await redis.get(`${TEST_PREFIX}mykey`)
    expect(raw).toBe('val')
  })

  it('set with TTL', async () => {
    const cache = new RedisCache(redis, { prefix: TEST_PREFIX })
    await cache.set('ttl-key', 'val', 60)
    const ttl = await redis.ttl(`${TEST_PREFIX}ttl-key`)
    expect(ttl).toBeGreaterThan(0)
    expect(ttl).toBeLessThanOrEqual(60)
  })
})

// ── RedisCollection: List ─────────────────────────────────────────────

describe('RedisCollection: list', () => {
  it('push/pop/shift/unshift', async () => {
    const list = createRedisCollection(redis as unknown as RedisClient, `${TEST_PREFIX}mylist`, 'list')
    await list.push('a', 'b', 'c')
    expect(await list.length()).toBe(3)
    expect(await list.pop()).toBe('c')
    await list.unshift('z')
    expect(await list.shift()).toBe('z')
    expect(await list.length()).toBe(2)
  })

  it('range', async () => {
    const list = createRedisCollection(redis as unknown as RedisClient, `${TEST_PREFIX}mylist`, 'list')
    await list.push('a', 'b', 'c', 'd')
    expect(await list.range(0, -1)).toEqual(['a', 'b', 'c', 'd'])
    expect(await list.range(1, 2)).toEqual(['b', 'c'])
  })

  it('remove and trim', async () => {
    const list = createRedisCollection(redis as unknown as RedisClient, `${TEST_PREFIX}mylist`, 'list')
    await list.push('a', 'b', 'a', 'c')
    await list.remove(1, 'a')
    expect(await list.range(0, -1)).toEqual(['b', 'a', 'c'])
    await list.trim(0, 1)
    expect(await list.range(0, -1)).toEqual(['b', 'a'])
  })
})

// ── RedisCollection: Set ──────────────────────────────────────────────

describe('RedisCollection: set', () => {
  it('add/remove/members/has/size', async () => {
    const set = createRedisCollection(redis as unknown as RedisClient, `${TEST_PREFIX}myset`, 'set')
    await set.add('a', 'b', 'c')
    expect(await set.size()).toBe(3)
    expect(await set.has('b')).toBe(true)
    expect(await set.has('z')).toBe(false)
    await set.remove('b')
    expect(await set.size()).toBe(2)
    const members = await set.members()
    expect(members.sort()).toEqual(['a', 'c'])
  })

  it('move member between sets', async () => {
    const set1 = createRedisCollection(redis as unknown as RedisClient, `${TEST_PREFIX}s1`, 'set')
    const set2 = createRedisCollection(redis as unknown as RedisClient, `${TEST_PREFIX}s2`, 'set')
    await set1.add('x', 'y')
    await set2.add('z')
    const moved = await set1.move(`${TEST_PREFIX}s2`, 'x')
    expect(moved).toBe(true)
    expect(await set1.has('x')).toBe(false)
    expect(await set2.has('x')).toBe(true)
  })
})

// ── RedisCollection: Sorted Set ───────────────────────────────────────

describe('RedisCollection: sorted-set', () => {
  it('add/range/rank/score/card', async () => {
    const zset = createRedisCollection(redis as unknown as RedisClient, `${TEST_PREFIX}leaderboard`, 'sorted-set')
    await zset.add(100, 'alice')
    await zset.add(200, 'bob')
    await zset.add(150, 'carol')
    expect(await zset.card()).toBe(3)
    expect(await zset.range(0, -1)).toEqual(['alice', 'carol', 'bob'])
    expect(await zset.rank('carol')).toBe(1)
    expect(await zset.score('bob')).toBe(200)
  })

  it('rangeByScore and removeByScore', async () => {
    const zset = createRedisCollection(redis as unknown as RedisClient, `${TEST_PREFIX}scores`, 'sorted-set')
    await zset.add(10, 'a')
    await zset.add(20, 'b')
    await zset.add(30, 'c')
    await zset.add(40, 'd')
    expect(await zset.rangeByScore(20, 30)).toEqual(['b', 'c'])
    await zset.removeByScore(20, 100)
    expect(await zset.range(0, -1)).toEqual(['a'])
  })

  it('revrange', async () => {
    const zset = createRedisCollection(redis as unknown as RedisClient, `${TEST_PREFIX}scores`, 'sorted-set')
    await zset.add(1, 'low')
    await zset.add(10, 'high')
    expect(await zset.revrange(0, -1)).toEqual(['high', 'low'])
  })
})

// ── RedisCollection: Hash ─────────────────────────────────────────────

describe('RedisCollection: hash', () => {
  it('set/get/getAll/has/keys/values/length', async () => {
    const hash = createRedisCollection(redis as unknown as RedisClient, `${TEST_PREFIX}user:1`, 'hash')
    await hash.set('name', 'Alice')
    await hash.set('age', '30')
    expect(await hash.get('name')).toBe('Alice')
    expect(await hash.has('name')).toBe(true)
    expect(await hash.has('missing')).toBe(false)
    expect(await hash.length()).toBe(2)
    const all = await hash.getAll()
    expect(all).toEqual({ name: 'Alice', age: '30' })
    const keys = await hash.keys()
    expect(keys.sort()).toEqual(['age', 'name'])
  })

  it('delete and mget', async () => {
    const hash = createRedisCollection(redis as unknown as RedisClient, `${TEST_PREFIX}user:1`, 'hash')
    await hash.set('a', '1')
    await hash.set('b', '2')
    await hash.set('c', '3')
    const vals = await hash.mget('a', 'c')
    expect(vals).toEqual(['1', '3'])
    await hash.delete('b')
    expect(await hash.has('b')).toBe(false)
  })

  it('incrBy', async () => {
    const hash = createRedisCollection(redis as unknown as RedisClient, `${TEST_PREFIX}counters`, 'hash')
    await hash.set('views', '10')
    const result = await hash.incrBy('views', 5)
    expect(result).toBe(15)
    expect(await hash.get('views')).toBe('15')
  })
})

// ── createRedisClient convenience ─────────────────────────────────────

describe('createRedisClient', () => {
  it('creates client and cache, connects and disconnects', async () => {
    const { client, cache, connect, disconnect } = createRedisClient({
      url: REDIS_URL,
      prefix: TEST_PREFIX,
    })
    await connect()
    await cache.set('hello', 'world')
    expect(await cache.get('hello')).toBe('world')
    await disconnect()
  })
})
