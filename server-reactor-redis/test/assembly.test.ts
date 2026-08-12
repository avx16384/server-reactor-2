/**
 * Assembly test: server-reactor-redis + server-reactor integration.
 *
 * Tests useRedisCollection hook inside reactor components,
 * RedisCache as CacheInterface via setCacheProvider,
 * and RedisProvider injection with useInjected.
 *
 * Requires Garnet (or Redis) running on 127.0.0.1:6379.
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest'
import Redis from 'ioredis'
import {
  createReactorCenter,
  executeWriterAsync,
  setCacheProvider,
  useCache,
  useInjected,
  textWriter,
  providerWriter,
  jsx,
  type CacheInterface,
} from 'server-reactor'
import {
  RedisCache,
  createRedisClient,
  createRedisCollection,
  useRedisCollection,
  type RedisClient,
} from '../src/index.js'

const REDIS_URL = 'redis://127.0.0.1:6379'
const TEST_PREFIX = 'asm:'

function makeEvent() {
  return {
    type: 'request:http' as const,
    timestamp: Date.now(),
    source: 'test',
    data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
  }
}

let redis: Redis

beforeAll(async () => {
  redis = new Redis(REDIS_URL)
  await redis.ping()
})

afterAll(async () => {
  const keys = await redis.keys(`${TEST_PREFIX}*`)
  if (keys.length > 0) await redis.del(...keys)
  await redis.quit()
})

beforeEach(async () => {
  const keys = await redis.keys(`${TEST_PREFIX}*`)
  if (keys.length > 0) await redis.del(...keys)
  setCacheProvider({
    async get() { return undefined },
    async set() {},
    async del() {},
    async has() { return false },
    async getJson() { return undefined },
    async setJson() {},
  })
})

// ── RedisCache as CacheInterface ──────────────────────────────────────

describe('Assembly: RedisCache via setCacheProvider + useCache', () => {
  it('useCache reads/writes through RedisCache', async () => {
    const cache = new RedisCache(redis as unknown as RedisClient, { prefix: TEST_PREFIX })
    setCacheProvider(cache)

    let cacheResult: CacheInterface | null = null
    const center = createReactorCenter('asm-cache')
    center.register(['request:http'], () => {
      cacheResult = useCache()
      return textWriter('ok')
    })

    const [w] = await center.dispatch(makeEvent())
    await executeWriterAsync(w, {})

    await cacheResult!.set('greeting', 'hello from garnet')
    expect(await cacheResult!.get('greeting')).toBe('hello from garnet')

    const raw = await redis.get(`${TEST_PREFIX}greeting`)
    expect(raw).toBe('hello from garnet')
  })

  it('useCache getJson/setJson works through RedisCache', async () => {
    const cache = new RedisCache(redis as unknown as RedisClient, { prefix: TEST_PREFIX })
    setCacheProvider(cache)

    let cacheResult: CacheInterface | null = null
    const center = createReactorCenter('asm-cache-json')
    center.register(['request:http'], () => {
      cacheResult = useCache()
      return textWriter('ok')
    })

    const [w] = await center.dispatch(makeEvent())
    await executeWriterAsync(w, {})

    await cacheResult!.setJson('config', { theme: 'dark', lang: 'zh' })
    const result = await cacheResult!.getJson<{ theme: string; lang: string }>('config')
    expect(result).toEqual({ theme: 'dark', lang: 'zh' })
  })
})

// ── RedisProvider + useInjected ───────────────────────────────────────

describe('Assembly: RedisProvider + useInjected', () => {
  it('useInjected finds Redis client from provider', async () => {
    const client = redis as unknown as RedisClient

    let injectedClient: any = null
    function Child() {
      injectedClient = useInjected({ class: 'redis-client' })
      return textWriter('child')
    }

    const center = createReactorCenter('asm-provider')
    center.register(['request:http'], function Page() {
      return providerWriter(
        { id: 'redis', class: 'redis-client', value: client },
        jsx(Child, {}, null),
      )
    })

    const [w] = await center.dispatch(makeEvent())
    await executeWriterAsync(w, {})
    expect(injectedClient).toBe(client)
  })
})

// ── useRedisCollection in reactor component ───────────────────────────

describe('Assembly: useRedisCollection in reactor', () => {
  it('list collection works inside reactor', async () => {
    const client = redis as unknown as RedisClient

    let listResult: any = null
    function TaskList() {
      const list = useRedisCollection({ key: `${TEST_PREFIX}tasks`, type: 'list', prefix: '' })
      listResult = list
      return textWriter('task-list')
    }

    const center = createReactorCenter('asm-list')
    center.register(['request:http'], function Page() {
      return providerWriter(
        { id: 'redis', class: 'redis-client', value: client },
        jsx(TaskList, {}, null),
      )
    })

    const [w] = await center.dispatch(makeEvent())
    await executeWriterAsync(w, {})

    await listResult.push('task-a', 'task-b', 'task-c')
    expect(await listResult.length()).toBe(3)
    expect(await listResult.range(0, -1)).toEqual(['task-a', 'task-b', 'task-c'])
    expect(await listResult.pop()).toBe('task-c')
    expect(await listResult.length()).toBe(2)
  })

  it('hash collection works inside reactor', async () => {
    const client = redis as unknown as RedisClient

    let hashResult: any = null
    function UserProfile() {
      const hash = useRedisCollection({ key: `${TEST_PREFIX}user:42`, type: 'hash', prefix: '' })
      hashResult = hash
      return textWriter('user-profile')
    }

    const center = createReactorCenter('asm-hash')
    center.register(['request:http'], function Page() {
      return providerWriter(
        { id: 'redis', class: 'redis-client', value: client },
        jsx(UserProfile, {}, null),
      )
    })

    const [w] = await center.dispatch(makeEvent())
    await executeWriterAsync(w, {})

    await hashResult.set('name', 'Alice')
    await hashResult.set('age', '30')
    expect(await hashResult.get('name')).toBe('Alice')
    const all = await hashResult.getAll()
    expect(all).toEqual({ name: 'Alice', age: '30' })
  })

  it('sorted-set collection works inside reactor', async () => {
    const client = redis as unknown as RedisClient

    let zsetResult: any = null
    function Leaderboard() {
      const zset = useRedisCollection({ key: `${TEST_PREFIX}lb`, type: 'sorted-set', prefix: '' })
      zsetResult = zset
      return textWriter('leaderboard')
    }

    const center = createReactorCenter('asm-zset')
    center.register(['request:http'], function Page() {
      return providerWriter(
        { id: 'redis', class: 'redis-client', value: client },
        jsx(Leaderboard, {}, null),
      )
    })

    const [w] = await center.dispatch(makeEvent())
    await executeWriterAsync(w, {})

    await zsetResult.add(100, 'alice')
    await zsetResult.add(200, 'bob')
    await zsetResult.add(150, 'carol')
    expect(await zsetResult.card()).toBe(3)
    expect(await zsetResult.range(0, -1)).toEqual(['alice', 'carol', 'bob'])
    expect(await zsetResult.score('bob')).toBe(200)
  })

  it('set collection works inside reactor', async () => {
    const client = redis as unknown as RedisClient

    let setResult: any = null
    function TagSet() {
      const set = useRedisCollection({ key: `${TEST_PREFIX}tags`, type: 'set', prefix: '' })
      setResult = set
      return textWriter('tag-set')
    }

    const center = createReactorCenter('asm-set')
    center.register(['request:http'], function Page() {
      return providerWriter(
        { id: 'redis', class: 'redis-client', value: client },
        jsx(TagSet, {}, null),
      )
    })

    const [w] = await center.dispatch(makeEvent())
    await executeWriterAsync(w, {})

    await setResult.add('rust', 'cpp', 'typescript')
    expect(await setResult.size()).toBe(3)
    expect(await setResult.has('rust')).toBe(true)
    await setResult.remove('cpp')
    expect(await setResult.size()).toBe(2)
  })
})

// ── Full round-trip ──────────────────────────────────────────────────

describe('Assembly: full round-trip', () => {
  it('createRedisClient → setCacheProvider + useRedisCollection', async () => {
    const { client, cache } = createRedisClient({ url: REDIS_URL, prefix: TEST_PREFIX })
    setCacheProvider(cache)

    let cacheRef: CacheInterface | null = null
    let listRef: any = null

    function FullComponent() {
      cacheRef = useCache()
      listRef = useRedisCollection({ key: `${TEST_PREFIX}events`, type: 'list', prefix: '' })
      return textWriter('full')
    }

    const center = createReactorCenter('asm-full')
    center.register(['request:http'], function Page() {
      return providerWriter(
        { id: 'redis', class: 'redis-client', value: client },
        jsx(FullComponent, {}, null),
      )
    })

    const [w] = await center.dispatch(makeEvent())
    await executeWriterAsync(w, {})

    // Use cache
    await cacheRef!.set('status', 'running')
    expect(await cacheRef!.get('status')).toBe('running')

    // Use collection (no prefix on collection — key is bare 'events')
    await listRef.push('start', 'process', 'end')
    expect(await listRef.range(0, -1)).toEqual(['start', 'process', 'end'])

    // Verify cache and collection in Garnet directly
    expect(await redis.get(`${TEST_PREFIX}status`)).toBe('running')
    expect(await redis.lrange(`${TEST_PREFIX}events`, 0, -1)).toEqual(['start', 'process', 'end'])

    await client.quit()
  })
})
