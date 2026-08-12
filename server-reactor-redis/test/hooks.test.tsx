import { describe, expect, it } from 'vitest'
import {
  createReactorCenter,
  executeWriterAsync,
  providerWriter,
  textWriter,
  jsx,
} from 'server-reactor'

import { useRedis, type RedisClient } from '../src/index.js'

function makeEvent() {
  return {
    type: 'request:http' as const,
    timestamp: Date.now(),
    source: 'test',
    data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
  }
}

describe('useRedis', () => {
  it('reads the injected Redis client without requiring a network connection', async () => {
    const client = {
      async ping() { return 'PONG' },
    } as RedisClient

    let injected: RedisClient | null = null
    function Child() {
      injected = useRedis()
      return textWriter('redis-client')
    }

    const center = createReactorCenter('redis-useRedis-hook')
    center.register(['request:http'], () => providerWriter(
      { id: 'redis', class: 'redis-client', value: client },
      jsx(Child, {}, null),
    ))

    const [writer] = await center.dispatch(makeEvent())
    const html = await executeWriterAsync(writer, {})
    expect(html.html).toBe('redis-client')
    expect(injected).toBe(client)
  })
})
