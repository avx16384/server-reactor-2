/**
 * server-reactor-db-stdlib — Database query abstractions for server-reactor.
 *
 * Provides:
 *   - QueryProvider interface (what a query provider must implement)
 *   - useDBQuery hook (query using the injected provider, with optional cache)
 *   - DBQueryProvider component (wraps children with a <provider> tag)
 *   - DBQueryConsumer component (uses <autowire> to inject provider)
 *
 * No actual DB driver is included — use a provider package like
 * server-reactor-sqlite-query-provider.
 */

import {
  useInjected,
  type WriterNode,
} from 'server-reactor'

// ── QueryProvider Interface ─────────────────────────────────────────────

/**
 * Interface for a read-only query provider.
 * Follows the rw-split principle: only query (SELECT) is supported.
 * Write operations (INSERT/UPDATE/DELETE) are handled outside this abstraction.
 */
export interface QueryProvider {
  /** Execute a SQL query and return rows */
  query<T extends Record<string, any> = Record<string, any>>(sql: string, params?: any[]): Promise<T[]>
  /** Optional: close the connection */
  close?: () => Promise<void>
}

/**
 * Extended query provider with caching support.
 * If the provider implements this, useDBQuery with cache:true will use it.
 */
export interface CachingQueryProvider extends QueryProvider {
  /** Query with cache — returns cached result if available */
  queryCached<T extends Record<string, any> = Record<string, any>>(sql: string, params?: any[], ttlMs?: number): Promise<T[]>
  /** Invalidate cache entries matching a pattern */
  invalidateCache?(pattern?: string): Promise<void>
}

// ── Internal cache for useDBQuery ──────────────────────────────────────

const queryCache = new Map<string, { result: any[]; expiry: number }>()

function cacheKey(sql: string, params?: any[]): string {
  return `${sql}::${JSON.stringify(params || [])}`
}

function getFromCache(key: string): any[] | undefined {
  const entry = queryCache.get(key)
  if (!entry) return undefined
  if (Date.now() > entry.expiry) {
    queryCache.delete(key)
    return undefined
  }
  return entry.result
}

function setCache(key: string, result: any[], ttlMs: number): void {
  queryCache.set(key, { result, expiry: Date.now() + ttlMs })
}

/** Default cache TTL in milliseconds (5 minutes) */
const DEFAULT_CACHE_TTL = 5 * 60 * 1000

// ── useDBQuery Hook ─────────────────────────────────────────────────────

export interface UseDBQueryOptions {
  /** Enable caching (default: false). Uses internal in-memory cache or CachingQueryProvider. */
  cache?: boolean
  /** Cache TTL in milliseconds (default: 300000 = 5 min) */
  cacheTtlMs?: number
  /** Provider id to look up (default: looks up by class 'query-provider') */
  providerId?: string
}

type QueryRow = Record<string, any>

/**
 * Execute a SQL query using the injected QueryProvider.
 *
 * Usage:
 *   const rows = await useDBQuery('SELECT * FROM users WHERE id = ?', [1])
 *   const cached = await useDBQuery('SELECT * FROM config', [], { cache: true })
 *
 * The provider must be injected via <DBQueryProvider> or <provider class="query-provider">.
 * Read-only (rw-split principle) — no INSERT/UPDATE/DELETE support.
 */
export async function useDBQuery(
  sql: string,
  params?: any[],
  options: UseDBQueryOptions = {},
): Promise<QueryRow[]> {
  const { cache = false, cacheTtlMs = DEFAULT_CACHE_TTL, providerId } = options

  // Look up the query provider
  const provider = useInjected(
    providerId
      ? { id: providerId, class: 'query-provider' }
      : { class: 'query-provider' }
  ) as QueryProvider | undefined

  if (!provider) {
    throw new Error('useDBQuery: no QueryProvider found. Wrap your component with <DBQueryProvider> or <provider class="query-provider">.')
  }

  // Check cache if enabled
  if (cache) {
    const key = cacheKey(sql, params)

    // If provider supports caching, delegate to it
    if ('queryCached' in provider && typeof (provider as CachingQueryProvider).queryCached === 'function') {
      return (provider as CachingQueryProvider).queryCached(sql, params, cacheTtlMs)
    }

    // Fall back to internal cache
    const cached = getFromCache(key)
    if (cached) return cached as QueryRow[]

    const result = await provider.query(sql, params)
    setCache(key, result, cacheTtlMs)
    return result
  }

  return provider.query(sql, params)
}

/**
 * Alias for the standard query hook. This keeps demos and app code close to
 * the backend mental model: `useQuery(sql, params, options)`.
 */
export const useQuery = useDBQuery

// ── DBQueryProvider Component ───────────────────────────────────────────

export interface DBQueryProviderProps {
  /** The QueryProvider instance to inject */
  provider: QueryProvider
  /** Optional id for this provider (default: 'default-db') */
  id?: string
  /** Child components that can consume the provider */
  children?: any
}

/**
 * Provide a QueryProvider to the subtree.
 *
 * Usage:
 *   <DBQueryProvider provider={sqliteProvider}>
 *     <UserList />
 *   </DBQueryProvider>
 *
 * Child components can use useDBQuery() or <DBQueryConsumer>.
 */
export function DBQueryProvider(props: DBQueryProviderProps): WriterNode {
  return (
    <provider id={props.id || 'default-db'} class="query-provider" value={props.provider}>
      {props.children}
    </provider>
  )
}

// ── DBQueryConsumer Component ──────────────────────────────────────────

export interface DBQueryConsumerProps {
  /** Optional provider id to target */
  providerId?: string
  /** Render function receiving the QueryProvider */
  children: (provider: QueryProvider) => WriterNode
}

/**
 * Consume a QueryProvider via autowire.
 *
 * Usage:
 *   <DBQueryConsumer>
 *     {(db) => <UserList db={db} />}
 *   </DBQueryConsumer>
 */
export function DBQueryConsumer(props: DBQueryConsumerProps): WriterNode {
  const filter: Record<string, string> = { class: 'query-provider' }
  if (props.providerId) filter.id = props.providerId
  return (
    <autowire {...filter}>
      {(injected: any) => props.children(injected.value as QueryProvider)}
    </autowire>
  )
}

// ── DBQuery Component (async render-prop) ───────────────────────────────

export interface DBQueryProps {
  /** SQL query string */
  sql: string
  /** Query parameters */
  params?: any[]
  /** Enable caching */
  cache?: boolean
  /** Cache TTL in ms */
  cacheTtlMs?: number
  /** Provider id to target */
  providerId?: string
  /** Render function: (rows, error?) => WriterNode */
  children: (rows: QueryRow[], error?: Error) => WriterNode
}

/**
 * Execute a SQL query and render the result via a render-prop function.
 * This is an async component — it awaits the query before rendering.
 *
 * Usage:
 *   <DBQuery sql="SELECT * FROM users" cache>
 *     {(rows, err) => err
 *       ? <span class="error">{err.message}</span>
 *       : <ul>{rows.map(r => <li>{r.name}</li>)}</ul>
 *     }
 *   </DBQuery>
 */
export async function DBQuery(props: DBQueryProps): Promise<WriterNode> {
  try {
    const rows = await useDBQuery(props.sql, props.params, {
      cache: props.cache,
      cacheTtlMs: props.cacheTtlMs,
      providerId: props.providerId,
    })
    return props.children(rows)
  } catch (err) {
    return props.children([], err as Error)
  }
}
