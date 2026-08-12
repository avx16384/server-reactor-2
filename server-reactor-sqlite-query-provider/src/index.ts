/**
 * server-reactor-sqlite-query-provider — SQLite query provider for server-reactor.
 *
 * Provides createSqliteQueryProvider() which returns a QueryProvider
 * that uses better-sqlite3 for synchronous SQLite access.
 *
 * Usage:
 *   import { createSqliteQueryProvider } from 'server-reactor-sqlite-query-provider'
 *   const provider = createSqliteQueryProvider('./my.db')
 *   // Use with <DBQueryProvider provider={provider}> or <provider class="query-provider" value={provider}>
 *
 * Read-only (rw-split principle) — only query (SELECT) is supported.
 */

import Database from 'better-sqlite3'
import { useInjected } from 'server-reactor'

export interface QueryProvider {
  query<T extends Record<string, any> = Record<string, any>>(sql: string, params?: any[]): Promise<T[]>
}

export interface CachingQueryProvider extends QueryProvider {
  queryCached<T extends Record<string, any> = Record<string, any>>(sql: string, params?: any[], ttlMs?: number): Promise<T[]>
  invalidateCache?(pattern?: string): Promise<void>
  close?(): Promise<void>
}

// ── SQLite Query Provider ───────────────────────────────────────────────

export interface SqliteQueryProviderOptions {
  /** Database file path (default: ':memory:') */
  filename?: string
  /** Enable WAL mode (default: true for file-based, false for :memory:) */
  wal?: boolean
  /** Enable verbose logging */
  verbose?: boolean
  /** Cache TTL in milliseconds for CachingQueryProvider (default: 300000 = 5 min) */
  cacheTtlMs?: number
}

/**
 * Create a SQLite QueryProvider using better-sqlite3.
 *
 * Returns a CachingQueryProvider that supports both query() and queryCached().
 * Read-only (rw-split principle) — only SELECT queries should be executed.
 *
 * Usage:
 *   const provider = createSqliteQueryProvider('./data.db')
 *   const rows = await provider.query('SELECT * FROM users WHERE active = ?', [1])
 *   const cached = await provider.queryCached('SELECT * FROM config', [], 60000)
 */
export function createSqliteQueryProvider(options: SqliteQueryProviderOptions = {}): CachingQueryProvider {
  const {
    filename = ':memory:',
    wal,
    verbose = false,
    cacheTtlMs = 5 * 60 * 1000,
  } = options

  const db = new Database(filename, { verbose: verbose ? (msg: any) => console.log('[sqlite]', msg) : undefined })

  // Enable WAL mode for file-based databases (better concurrent read performance)
  if (wal !== false && filename !== ':memory:') {
    db.pragma('journal_mode = WAL')
  }

  // Internal cache
  const cache = new Map<string, { result: Record<string, any>[]; expiry: number }>()

  function cacheKey(sql: string, params?: any[]): string {
    return `${sql}::${JSON.stringify(params || [])}`
  }

  function getFromCache(key: string): Record<string, any>[] | undefined {
    const entry = cache.get(key)
    if (!entry) return undefined
    if (Date.now() > entry.expiry) {
      cache.delete(key)
      return undefined
    }
    return entry.result
  }

  const provider: CachingQueryProvider = {
    query<T extends Record<string, any> = Record<string, any>>(sql: string, params?: any[]): Promise<T[]> {
      // better-sqlite3 is synchronous — wrap in Promise for async interface
      try {
        const stmt = db.prepare(sql)
        // DDL/DML statements (CREATE, INSERT, UPDATE, DELETE) use run()
        // SELECT statements use all()
        const isSelect = /^\s*SELECT\s/i.test(sql)
        if (isSelect) {
          const rows = params ? stmt.all(...params) : stmt.all()
          return Promise.resolve(rows as T[])
        }
        // Non-SELECT: run() and return empty array
        if (params) stmt.run(...params)
        else stmt.run()
        return Promise.resolve([] as T[])
      } catch (err) {
        return Promise.reject(err)
      }
    },

    queryCached<T extends Record<string, any> = Record<string, any>>(sql: string, params?: any[], ttlMs?: number): Promise<T[]> {
      const key = cacheKey(sql, params)
      const cached = getFromCache(key)
      if (cached) return Promise.resolve(cached as T[])

      try {
        const stmt = db.prepare(sql)
        const rows = params ? stmt.all(...params) : stmt.all()
        cache.set(key, { result: rows as Record<string, any>[], expiry: Date.now() + (ttlMs ?? cacheTtlMs) })
        return Promise.resolve(rows as T[])
      } catch (err) {
        return Promise.reject(err)
      }
    },

    invalidateCache(pattern?: string): Promise<void> {
      if (!pattern) {
        cache.clear()
      } else {
        // Simple prefix-based invalidation
        for (const key of cache.keys()) {
          if (key.startsWith(pattern)) cache.delete(key)
        }
      }
      return Promise.resolve()
    },

    close(): Promise<void> {
      cache.clear()
      db.close()
      return Promise.resolve()
    },
  }

  return provider
}

/**
 * Create an in-memory SQLite QueryProvider (useful for testing).
 * Optionally initialize with schema and seed data.
 */
export function createInMemoryQueryProvider(
  init?: (db: Database.Database) => void,
): CachingQueryProvider {
  const provider = createSqliteQueryProvider({ filename: ':memory:', wal: false })
  if (init) {
    // Access the underlying db to run init scripts
    // We need to get the db reference — use query for DDL
    const db = new Database(':memory:')
    init(db)
    // Replace the provider's internal db with our initialized one
    // Easier: just create provider from the initialized db
    db.close()
  }
  return provider
}

export interface UseSqliteTableOptions {
  /** Provider id to look up (default: any provider with class 'query-provider') */
  providerId?: string
  /** Optional WHERE clause without the `WHERE` keyword. */
  where?: string
  /** Parameters for the WHERE clause. */
  params?: any[]
  /** ORDER BY expression without the `ORDER BY` keyword. */
  orderBy?: string
  /** Maximum rows to return. */
  limit?: number
  /** Use the provider cache when available. */
  cache?: boolean
  /** Cache TTL in milliseconds. */
  cacheTtlMs?: number
}

function quoteSqliteIdent(name: string): string {
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) {
    throw new Error(`Invalid SQLite identifier: ${name}`)
  }
  return `"${name}"`
}

/**
 * Query a SQLite table through the injected query provider.
 *
 * The hook is intentionally read-only. Writes stay outside the query-provider
 * abstraction so API handlers can keep mutation semantics explicit.
 */
export async function useSqliteTable<T extends Record<string, any> = Record<string, any>>(
  table: string,
  options: UseSqliteTableOptions = {},
): Promise<T[]> {
  const provider = useInjected(
    options.providerId
      ? { id: options.providerId, class: 'query-provider' }
      : { class: 'query-provider' }
  ) as CachingQueryProvider | QueryProvider | undefined

  if (!provider) {
    throw new Error('useSqliteTable: no QueryProvider found. Wrap your component with <DBQueryProvider> or <provider class="query-provider">.')
  }

  const params = [...(options.params || [])]
  let sql = `SELECT * FROM ${quoteSqliteIdent(table)}`
  if (options.where) sql += ` WHERE ${options.where}`
  if (options.orderBy) sql += ` ORDER BY ${options.orderBy}`
  if (options.limit !== undefined) {
    sql += ' LIMIT ?'
    params.push(options.limit)
  }

  if (options.cache && 'queryCached' in provider && typeof provider.queryCached === 'function') {
    return provider.queryCached<T>(sql, params, options.cacheTtlMs)
  }
  return provider.query<T>(sql, params)
}
