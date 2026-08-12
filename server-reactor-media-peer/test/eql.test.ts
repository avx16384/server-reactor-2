import { describe, it, expect } from 'vitest'
import { parseEql, matchEql, extractScope } from '../src/eql.js'

describe('EQL parser', () => {
  it('parses a literal path', () => {
    const pattern = parseEql('task/cam-01')
    expect(pattern.segments).toEqual([
      { kind: 'literal', value: 'task' },
      { kind: 'literal', value: 'cam-01' },
    ])
    expect(pattern.qualifier).toBeUndefined()
    expect(pattern.condition).toBeUndefined()
  })

  it('parses a path with qualifier', () => {
    const pattern = parseEql('task/cam-01#state')
    expect(pattern.segments).toEqual([
      { kind: 'literal', value: 'task' },
      { kind: 'literal', value: 'cam-01' },
    ])
    expect(pattern.qualifier).toBe('state')
  })

  it('parses wildcard segments', () => {
    const pattern = parseEql('task/*#state')
    expect(pattern.segments).toEqual([
      { kind: 'literal', value: 'task' },
      { kind: 'wildcard' },
    ])
    expect(pattern.qualifier).toBe('state')
  })

  it('parses glob segments', () => {
    const pattern = parseEql('task/**')
    expect(pattern.segments).toEqual([
      { kind: 'literal', value: 'task' },
      { kind: 'glob' },
    ])
  })

  it('parses WHERE clause with single condition', () => {
    const pattern = parseEql('task/*#state WHERE state = "running"')
    expect(pattern.condition).toBeDefined()
    expect(pattern.condition!.op).toBe('and')
  })

  it('parses WHERE clause with AND', () => {
    const pattern = parseEql('task/*#state WHERE state = "running" AND format = "mp4"')
    expect(pattern.condition).toBeDefined()
  })
})

describe('EQL matcher', () => {
  it('matches exact path', () => {
    const pattern = parseEql('task/cam-01')
    expect(matchEql(pattern, 'task/cam-01')).toBe(true)
    expect(matchEql(pattern, 'task/cam-02')).toBe(false)
    expect(matchEql(pattern, 'source/cam-01')).toBe(false)
  })

  it('matches wildcard *', () => {
    const pattern = parseEql('task/*')
    expect(matchEql(pattern, 'task/cam-01')).toBe(true)
    expect(matchEql(pattern, 'task/cam-02')).toBe(true)
    expect(matchEql(pattern, 'task/a/b')).toBe(false) // * matches one segment only
  })

  it('matches glob **', () => {
    const pattern = parseEql('task/**')
    expect(matchEql(pattern, 'task/cam-01')).toBe(true)
    expect(matchEql(pattern, 'task/cam-01/state')).toBe(true)
    expect(matchEql(pattern, 'task/a/b/c')).toBe(true)
    expect(matchEql(pattern, 'source/cam-01')).toBe(false)
  })

  it('matches qualifier', () => {
    const pattern = parseEql('task/*#state')
    expect(matchEql(pattern, 'task/cam-01#state')).toBe(true)
    expect(matchEql(pattern, 'task/cam-01#error')).toBe(false)
    expect(matchEql(pattern, 'task/cam-01')).toBe(false)
  })

  it('matches WHERE clause', () => {
    const pattern = parseEql('task/*#state WHERE state = "running"')
    expect(matchEql(pattern, 'task/cam-01#state', { state: 'running' })).toBe(true)
    expect(matchEql(pattern, 'task/cam-01#state', { state: 'stopped' })).toBe(false)
  })

  it('matches WHERE with AND', () => {
    const pattern = parseEql('task/*#state WHERE state = "running" AND format = "mp4"')
    expect(matchEql(pattern, 'task/cam-01#state', { state: 'running', format: 'mp4' })).toBe(true)
    expect(matchEql(pattern, 'task/cam-01#state', { state: 'running', format: 'hls' })).toBe(false)
  })

  it('matches WHERE with OR', () => {
    const pattern = parseEql('task/*#state WHERE state = "running" OR state = "pending"')
    expect(matchEql(pattern, 'task/cam-01#state', { state: 'running' })).toBe(true)
    expect(matchEql(pattern, 'task/cam-01#state', { state: 'pending' })).toBe(true)
    expect(matchEql(pattern, 'task/cam-01#state', { state: 'stopped' })).toBe(false)
  })

  it('matches WHERE with numeric comparison', () => {
    const pattern = parseEql('task/*#stats WHERE count > 5')
    expect(matchEql(pattern, 'task/cam-01#stats', { count: 10 })).toBe(true)
    expect(matchEql(pattern, 'task/cam-01#stats', { count: 3 })).toBe(false)
  })

  it('matches WHERE with ~= (contains)', () => {
    const pattern = parseEql('task/* WHERE name ~ "cam"')
    expect(matchEql(pattern, 'task/cam-01', { name: 'camera-01' })).toBe(true)
    expect(matchEql(pattern, 'task/cam-01', { name: 'mic-01' })).toBe(false)
  })
})

describe('extractScope', () => {
  it('extracts scope from literal-only pattern', () => {
    const pattern = parseEql('task/cam-01')
    expect(extractScope(pattern)).toBe('task/cam-01')
  })

  it('extracts scope up to wildcard', () => {
    const pattern = parseEql('task/*#state')
    expect(extractScope(pattern)).toBe('task')
  })

  it('extracts scope up to glob', () => {
    const pattern = parseEql('source/rtsp/**')
    expect(extractScope(pattern)).toBe('source/rtsp')
  })

  it('returns empty for global wildcard', () => {
    const pattern = parseEql('**')
    expect(extractScope(pattern)).toBe('')
  })
})
