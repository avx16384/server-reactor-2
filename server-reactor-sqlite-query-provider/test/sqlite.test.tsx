/**
 * server-reactor-sqlite-query-provider tests
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import {
  createReactorCenter, executeWriterAsync, useInjected,
} from 'server-reactor'
import { DBQueryProvider, DBQueryConsumer, type QueryProvider } from 'server-reactor-db-stdlib'
import { createSqliteQueryProvider, useSqliteTable } from '../src/index.js'

// ── Helper ──────────────────────────────────────────────────────────────

async function dispatchAndRender(center: any, event: any): Promise<string> {
  const writers = await center.dispatch(event)
  const w = writers[0] ?? null
  if (!w) return ''
  const result = await executeWriterAsync(w, {})
  return result.html
}

// ── Tests ───────────────────────────────────────────────────────────────

describe('createSqliteQueryProvider', () => {
  it('creates an in-memory provider', () => {
    const provider = createSqliteQueryProvider({ filename: ':memory:' })
    expect(provider).toBeDefined()
    expect(typeof provider.query).toBe('function')
    expect(typeof provider.queryCached).toBe('function')
    expect(typeof provider.close).toBe('function')
  })

  it('executes queries', async () => {
    const provider = createSqliteQueryProvider({ filename: ':memory:' })

    // Create table and insert data
    await provider.query('CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT)')
    await provider.query('INSERT INTO users (id, name) VALUES (1, ?)', ['Alice'])
    await provider.query('INSERT INTO users (id, name) VALUES (2, ?)', ['Bob'])

    const rows = await provider.query('SELECT * FROM users ORDER BY id')
    expect(rows).toEqual([
      { id: 1, name: 'Alice' },
      { id: 2, name: 'Bob' },
    ])

    await provider.close?.()
  })

  it('queryCached returns cached results on second call', async () => {
    const provider = createSqliteQueryProvider({ filename: ':memory:' })

    await provider.query('CREATE TABLE config (key TEXT PRIMARY KEY, value TEXT)')
    await provider.query('INSERT INTO config VALUES (?, ?)', ['theme', 'dark'])

    // First call — populates cache
    const r1 = await provider.queryCached('SELECT * FROM config')
    expect(r1).toEqual([{ key: 'theme', value: 'dark' }])

    // Modify data directly (bypassing cache)
    await provider.query('UPDATE config SET value = ? WHERE key = ?', ['light', 'theme'])

    // Second call — should return cached result (still 'dark')
    const r2 = await provider.queryCached('SELECT * FROM config')
    expect(r2).toEqual([{ key: 'theme', value: 'dark' }])

    // Non-cached query should see the update
    const r3 = await provider.query('SELECT * FROM config')
    expect(r3).toEqual([{ key: 'theme', value: 'light' }])

    await provider.close?.()
  })

  it('invalidateCache clears cached results', async () => {
    const provider = createSqliteQueryProvider({ filename: ':memory:' })

    await provider.query('CREATE TABLE items (id INTEGER PRIMARY KEY, name TEXT)')
    await provider.query('INSERT INTO items VALUES (1, ?)', ['Item1'])

    await provider.queryCached('SELECT * FROM items')

    await provider.invalidateCache?.()

    // After invalidation, queryCached should re-fetch
    await provider.query('UPDATE items SET name = ? WHERE id = 1', ['Updated'])
    const r = await provider.queryCached('SELECT * FROM items')
    expect(r).toEqual([{ id: 1, name: 'Updated' }])

    await provider.close?.()
  })

  it('works with DBQueryProvider in a reactor', async () => {
    const provider = createSqliteQueryProvider({ filename: ':memory:' })
    await provider.query('CREATE TABLE test (val TEXT)')
    await provider.query("INSERT INTO test VALUES ('hello')")

    function Child() {
      const db = useInjected({ class: 'query-provider' }) as QueryProvider | undefined
      return <span>{db ? 'has-sqlite' : 'no-sqlite'}</span>
    }

    function Page() {
      return (
        <DBQueryProvider provider={provider}>
          <Child />
        </DBQueryProvider>
      )
    }

    const center = createReactorCenter('test-sqlite-reactor')
    center.register(['request:http'], Page)
    const html = await dispatchAndRender(center, {
      type: 'request:http', timestamp: Date.now(), source: 'test',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })
    expect(html).toContain('has-sqlite')

    await provider.close?.()
  })

  it('works with DBQueryConsumer', async () => {
    const provider = createSqliteQueryProvider({ filename: ':memory:' })
    await provider.query('CREATE TABLE nums (n INTEGER)')
    await provider.query('INSERT INTO nums VALUES (42)')

    function Page() {
      return (
        <DBQueryProvider provider={provider}>
          <DBQueryConsumer>
            {(db: QueryProvider) => <span>consumer-ok</span>}
          </DBQueryConsumer>
        </DBQueryProvider>
      )
    }

    const center = createReactorCenter('test-sqlite-consumer')
    center.register(['request:http'], Page)
    const html = await dispatchAndRender(center, {
      type: 'request:http', timestamp: Date.now(), source: 'test',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })
    expect(html).toContain('consumer-ok')

    await provider.close?.()
  })

  it('useSqliteTable reads an injected table with ordering and limit', async () => {
    const provider = createSqliteQueryProvider({ filename: ':memory:' })
    await provider.query('CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT, active INTEGER)')
    await provider.query('INSERT INTO users VALUES (1, ?, 1)', ['Ada'])
    await provider.query('INSERT INTO users VALUES (2, ?, 0)', ['Ben'])
    await provider.query('INSERT INTO users VALUES (3, ?, 1)', ['Cat'])

    let rows: any[] = []
    async function UserRows() {
      rows = await useSqliteTable('users', {
        where: 'active = ?',
        params: [1],
        orderBy: 'id DESC',
        limit: 1,
        cache: true,
      })
      return <span>{rows[0]?.name}</span>
    }

    function Page() {
      return (
        <DBQueryProvider provider={provider}>
          <UserRows />
        </DBQueryProvider>
      )
    }

    const center = createReactorCenter('test-sqlite-table-hook')
    center.register(['request:http'], Page)
    const html = await dispatchAndRender(center, {
      type: 'request:http', timestamp: Date.now(), source: 'test',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })
    expect(html).toContain('Cat')
    expect(rows).toEqual([{ id: 3, name: 'Cat', active: 1 }])

    await provider.close?.()
  })

  it('useSqliteTable rejects unsafe table identifiers', async () => {
    const provider = createSqliteQueryProvider({ filename: ':memory:' })

    async function UnsafeRows() {
      await useSqliteTable('users;DROP TABLE users')
      return <span>unsafe</span>
    }

    function Page() {
      return (
        <DBQueryProvider provider={provider}>
          <UnsafeRows />
        </DBQueryProvider>
      )
    }

    const center = createReactorCenter('test-sqlite-table-unsafe')
    center.register(['request:http'], Page)
    await expect(dispatchAndRender(center, {
      type: 'request:http', timestamp: Date.now(), source: 'test',
      data: { method: 'GET', url: '/', path: '/', query: {}, headers: {}, params: {} },
    })).rejects.toThrow('Invalid SQLite identifier')

    await provider.close?.()
  })
})
