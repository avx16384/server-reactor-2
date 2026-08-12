/**
 * server-reactor/src/sym.ts
 *
 * String interning — convert string comparisons to u32 pointer comparisons.
 *
 * Like the eventbus SymPool: every unique string gets a u32 symbol ID.
 * Two strings with the same content get the same ID → comparison is u32 === u32.
 *
 * Hot paths that benefit:
 * - event.type matching in dispatch (was Array.includes with string scan)
 * - writer.kind checks (was string === string)
 * - tag name checks (was linear scan through self-closing list)
 * - attribute key checks in renderAttrs
 */

// ─── Global Symbol Pool ─────────────────────────────────────────────────

const _pool: string[] = ['']  // index 0 = empty string (never used)
const _map: Map<string, number> = new Map()
let _nextId = 1

/**
 * Intern a string → returns a stable u32 symbol ID.
 * Same string always returns same ID. O(1) lookup via Map.
 */
export function sym(s: string): number {
  let id = _map.get(s)
  if (id !== undefined) return id
  id = _nextId++
  _pool[id] = s
  _map.set(s, id)
  return id
}

/**
 * Resolve a symbol ID back to its string. O(1) array lookup.
 */
export function symStr(id: number): string {
  return _pool[id]
}

// ─── Pre-interned constants ─────────────────────────────────────────────

// Event types
export const SYM_REQUEST_HTTP = sym('request:http')
export const SYM_REQUEST_WS = sym('request:ws')
export const SYM_WILDCARD = sym('*')

// Writer kinds — used in hot-path kind checks
export const SYM_SEQ = sym('seq')
export const SYM_TEXTWRITER = sym('textwriter')
export const SYM_STREAMWRITER = sym('streamwriter')
export const SYM_HTMLELE = sym('htmlele')
export const SYM_SESSION = sym('session')
export const SYM_PROVIDER = sym('provider')
export const SYM_AUTOWIRE = sym('autowire')
export const SYM_STATIC = sym('static')
export const SYM_CUSTOM = sym('custom')
export const SYM_EDGE = sym('edge')
export const SYM_DYNAMIC = sym('dynamic')
export const SYM_ISLAND = sym('island')
export const SYM_JSONOBJ = sym('jsonobj')
export const SYM_JSONPROP = sym('jsonprop')
export const SYM_JSONARR = sym('jsonarr')
export const SYM_JSONITEM = sym('jsonitem')
export const SYM_ENSURE_RESPONSE = sym('ensure-response')

// HTML tag names — used in isSelfClosing and writeHtmlTo
export const SYM_TAG_AREA = sym('area')
export const SYM_TAG_BASE = sym('base')
export const SYM_TAG_BR = sym('br')
export const SYM_TAG_COL = sym('col')
export const SYM_TAG_EMBED = sym('embed')
export const SYM_TAG_HR = sym('hr')
export const SYM_TAG_IMG = sym('img')
export const SYM_TAG_INPUT = sym('input')
export const SYM_TAG_LINK = sym('link')
export const SYM_TAG_META = sym('meta')
export const SYM_TAG_PARAM = sym('param')
export const SYM_TAG_SOURCE = sym('source')
export const SYM_TAG_TRACK = sym('track')
export const SYM_TAG_WBR = sym('wbr')

// ─── Self-closing tag lookup ────────────────────────────────────────────

// Sorted array of self-closing tag symbol IDs for binary search
const _SELF_CLOSING: number[] = [
  SYM_TAG_AREA, SYM_TAG_BASE, SYM_TAG_BR, SYM_TAG_COL,
  SYM_TAG_EMBED, SYM_TAG_HR, SYM_TAG_IMG, SYM_TAG_INPUT,
  SYM_TAG_LINK, SYM_TAG_META, SYM_TAG_PARAM, SYM_TAG_SOURCE,
  SYM_TAG_TRACK, SYM_TAG_WBR,
].sort((a, b) => a - b)

/**
 * Check if a tag symbol is self-closing using binary search.
 * O(log n) instead of O(n) linear scan.
 */
export function isSelfClosingSym(tagSym: number): boolean {
  let lo = 0, hi = _SELF_CLOSING.length - 1
  while (lo <= hi) {
    const mid = (lo + hi) >>> 1
    const v = _SELF_CLOSING[mid]
    if (v === tagSym) return true
    if (v < tagSym) lo = mid + 1
    else hi = mid - 1
  }
  return false
}

// ─── Event type set ─────────────────────────────────────────────────────

/**
 * Pre-interned event type set for fast matching.
 * Replaces `instance.eventTypes.includes(event.type)` (O(n) string scan)
 * with `instance._eventSymSet.has(eventSym)` (O(1) Set lookup).
 */
export class EventSymSet {
  private readonly _set: Set<number>
  private readonly _hasWildcard: boolean

  constructor(eventTypes: string[]) {
    const syms = eventTypes.map(t => sym(t))
    this._set = new Set(syms)
    this._hasWildcard = this._set.has(SYM_WILDCARD)
  }

  /** O(1) check: does this set contain the given event type symbol? */
  has(eventSym: number): boolean {
    return this._set.has(eventSym)
  }

  /** Does this set include the wildcard '*'? */
  hasWildcard(): boolean {
    return this._hasWildcard
  }
}
