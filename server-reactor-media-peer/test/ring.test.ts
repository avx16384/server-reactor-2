import { describe, it, expect } from 'vitest'
import { ConsistentHashRing } from '../src/ring.js'

describe('ConsistentHashRing', () => {
  it('adds and removes nodes', () => {
    const ring = new ConsistentHashRing(10)
    ring.addNode('peer-0')
    ring.addNode('peer-1')
    ring.addNode('peer-2')

    expect(ring.nodeIds()).toEqual(['peer-0', 'peer-1', 'peer-2'])
    expect(ring.hasNode('peer-0')).toBe(true)

    ring.removeNode('peer-1')
    expect(ring.hasNode('peer-1')).toBe(false)
    expect(ring.nodeIds()).toEqual(['peer-0', 'peer-2'])
  })

  it('assigns keys to responsible nodes', () => {
    const ring = new ConsistentHashRing(150)
    ring.addNode('peer-0')
    ring.addNode('peer-1')
    ring.addNode('peer-2')

    const nodes = ring.responsibleNodes('state/config', 3)
    expect(nodes.length).toBe(3)
    expect(new Set(nodes).size).toBe(3)
  })

  it('returns fewer nodes if ring is smaller than RF', () => {
    const ring = new ConsistentHashRing(10)
    ring.addNode('peer-0')

    const nodes = ring.responsibleNodes('state/config', 3)
    expect(nodes).toEqual(['peer-0'])
  })

  it('distributes keys approximately evenly', () => {
    const ring = new ConsistentHashRing(150)
    ring.addNode('peer-0')
    ring.addNode('peer-1')
    ring.addNode('peer-2')

    const counts = new Map<string, number>()
    for (let i = 0; i < 300; i++) {
      const key = `state/key-${i}`
      const primary = ring.responsibleNodes(key, 1)[0]
      counts.set(primary, (counts.get(primary) ?? 0) + 1)
    }

    for (const count of counts.values()) {
      expect(count).toBeGreaterThan(70)
      expect(count).toBeLessThan(130)
    }
  })

  it('skips removed nodes when finding responsible nodes', () => {
    const ring = new ConsistentHashRing(150)
    ring.addNode('peer-0')
    ring.addNode('peer-1')
    ring.addNode('peer-2')

    ring.removeNode('peer-1')

    const nodes = ring.responsibleNodes('state/config', 3)
    expect(nodes).not.toContain('peer-1')
    expect(nodes.length).toBe(2)
  })

  it('same key always maps to same nodes', () => {
    const ring = new ConsistentHashRing(150)
    ring.addNode('peer-0')
    ring.addNode('peer-1')
    ring.addNode('peer-2')

    const first = ring.responsibleNodes('state/config', 3)
    const second = ring.responsibleNodes('state/config', 3)
    expect(first).toEqual(second)
  })
})
