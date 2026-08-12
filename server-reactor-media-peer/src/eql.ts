// ── EQL — Event Query Language ─────────────────────────────────────────────
//
// Pattern = segment ("/" segment)* ["#" qualifier]
// segment = literal | "*" | "**"
// Optional WHERE clause: key op value (AND/OR)

import type { EqlPattern, EqlSegment, EqlCondition, EqlExpr } from './types.js'

export function parseEql(eql: string): EqlPattern {
  let [pathPart, wherePart] = splitWhere(eql.trim())

  // Parse path + qualifier
  const hashIdx = pathPart.indexOf('#')
  const pathStr = hashIdx >= 0 ? pathPart.slice(0, hashIdx) : pathPart
  const qualifier = hashIdx >= 0 ? pathPart.slice(hashIdx + 1) : undefined

  const segments: EqlSegment[] = pathStr
    .split('/')
    .filter(s => s.length > 0)
    .map(s => {
      if (s === '**') return { kind: 'glob' as const }
      if (s === '*') return { kind: 'wildcard' as const }
      return { kind: 'literal' as const, value: s }
    })

  const condition = wherePart ? parseCondition(wherePart) : undefined

  return { segments, qualifier, condition }
}

function splitWhere(input: string): [string, string | undefined] {
  const idx = input.indexOf(' WHERE ')
  if (idx === -1) return [input, undefined]
  return [input.slice(0, idx), input.slice(idx + 7)]
}

function parseCondition(input: string): EqlCondition {
  const tokens = tokenizeCondition(input)

  // Single expression → wrap as both sides of a trivial AND
  if (tokens.length === 1) {
    const expr = parseSingleExpr(tokens[0])
    return { op: 'and', left: expr, right: expr }
  }

  return parseOr(tokens, 0).result
}

function tokenizeCondition(input: string): string[] {
  const result: string[] = []
  let current = ''
  let i = 0
  while (i < input.length) {
    if (input.slice(i, i + 4) === ' AND') {
      if (current.trim()) result.push(current.trim())
      result.push('AND')
      i += 4
      current = ''
    } else if (input.slice(i, i + 3) === ' OR') {
      if (current.trim()) result.push(current.trim())
      result.push('OR')
      i += 3
      current = ''
    } else {
      current += input[i]
      i++
    }
  }
  if (current.trim()) result.push(current.trim())
  return result
}

function parseOr(tokens: string[], offset: number): { result: EqlCondition; nextOffset: number } {
  let { result: left, nextOffset } = parseAnd(tokens, offset)

  while (nextOffset < tokens.length && tokens[nextOffset] === 'OR') {
    const { result: right, nextOffset: nextOff } = parseAnd(tokens, nextOffset + 1)
    left = { op: 'or', left, right }
    nextOffset = nextOff
  }

  return { result: left, nextOffset }
}

function parseAnd(tokens: string[], offset: number): { result: EqlCondition; nextOffset: number } {
  if (offset >= tokens.length) throw new Error('Unexpected end of condition')

  const expr = parseSingleExpr(tokens[offset])
  let left: EqlCondition = { op: 'and', left: expr, right: expr }
  let nextOffset = offset + 1

  while (nextOffset < tokens.length && tokens[nextOffset] === 'AND') {
    const rightExpr = parseSingleExpr(tokens[nextOffset + 1])
    left = { op: 'and', left, right: rightExpr }
    nextOffset += 2
  }

  return { result: left, nextOffset }
}

function parseSingleExpr(token: string): EqlExpr {
  const ops = ['!=', '>=', '<=', '~', '=', '>', '<']
  for (const op of ops) {
    const idx = token.indexOf(op)
    if (idx !== -1) {
      const key = token.slice(0, idx).trim()
      let rawValue = token.slice(idx + op.length).trim()
      let value: string | number | boolean = rawValue
      if (rawValue.startsWith('"') && rawValue.endsWith('"')) {
        value = rawValue.slice(1, -1)
      } else if (rawValue === 'true') {
        value = true
      } else if (rawValue === 'false') {
        value = false
      } else {
        const num = Number(rawValue)
        if (!isNaN(num)) value = num
      }
      return { key, op: op as EqlExpr['op'], value }
    }
  }
  throw new Error(`Cannot parse EQL expression: "${token}"`)
}

// ── Match ─────────────────────────────────────────────────────────────────

export function matchEql(pattern: EqlPattern, endpoint: string, data?: Record<string, unknown>): boolean {
  if (!matchPath(pattern.segments, endpoint)) return false
  if (pattern.qualifier) {
    const hashIdx = endpoint.indexOf('#')
    const eventQualifier = hashIdx >= 0 ? endpoint.slice(hashIdx + 1) : ''
    if (eventQualifier !== pattern.qualifier) return false
  }
  if (pattern.condition && data) {
    if (!evalCondition(pattern.condition, data)) return false
  }
  return true
}

function matchPath(segments: EqlSegment[], endpoint: string): boolean {
  // Strip qualifier for path matching
  const hashIdx = endpoint.indexOf('#')
  const path = hashIdx >= 0 ? endpoint.slice(0, hashIdx) : endpoint
  const parts = path.split('/').filter(s => s.length > 0)

  return matchSegments(segments, 0, parts, 0)
}

function matchSegments(segments: EqlSegment[], si: number, parts: string[], pi: number): boolean {
  // Both exhausted → match
  if (si === segments.length && pi === parts.length) return true
  // Segments exhausted but parts remain → no match
  if (si === segments.length) return false

  const seg = segments[si]

  if (seg.kind === 'glob') {
    // ** matches zero or more segments
    // Try matching 0, 1, 2, ... parts
    for (let consume = 0; consume <= parts.length - pi; consume++) {
      if (matchSegments(segments, si + 1, parts, pi + consume)) return true
    }
    return false
  }

  // Parts exhausted but segments remain → no match
  if (pi === parts.length) return false

  if (seg.kind === 'wildcard') {
    // * matches exactly one segment
    return matchSegments(segments, si + 1, parts, pi + 1)
  }

  // literal
  if (seg.value === parts[pi]) {
    return matchSegments(segments, si + 1, parts, pi + 1)
  }

  return false
}

// ── Condition Evaluation ───────────────────────────────────────────────────

function evalCondition(cond: EqlCondition, data: Record<string, unknown>): boolean {
  const left = isExpr(cond.left) ? evalExpr(cond.left, data) : evalCondition(cond.left, data)
  const right = isExpr(cond.right) ? evalExpr(cond.right, data) : evalCondition(cond.right, data)

  if (cond.op === 'and') return left && right
  if (cond.op === 'or') return left || right
  return false
}

function evalExpr(expr: EqlExpr, data: Record<string, unknown>): boolean {
  const actual = data[expr.key]
  if (actual === undefined) return false

  switch (expr.op) {
    case '=': return actual == expr.value
    case '!=': return actual != expr.value
    case '>': return Number(actual) > Number(expr.value)
    case '<': return Number(actual) < Number(expr.value)
    case '>=': return Number(actual) >= Number(expr.value)
    case '<=': return Number(actual) <= Number(expr.value)
    case '~': return String(actual).includes(String(expr.value))
    default: return false
  }
}

function isExpr(node: EqlExpr | EqlCondition): node is EqlExpr {
  return node != null && 'key' in node && 'op' in node && typeof node.op === 'string' && node.op.length <= 2
}

// ── Scope extraction (for predicate pushdown) ─────────────────────────────

/** Extract the scope prefix from an EQL pattern (everything before wildcards) */
export function extractScope(pattern: EqlPattern): string {
  const parts: string[] = []
  for (const seg of pattern.segments) {
    if (seg.kind === 'wildcard' || seg.kind === 'glob') break
    parts.push(seg.value)
  }
  return parts.join('/')
}
