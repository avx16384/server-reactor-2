import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { PipelineGraph } from 'server-reactor-media-native'
import {
  provideMedia,
  disposeMedia,
  getMediaContext,
  useSource,
  useNode,
  useTransform,
  useSink,
  wire,
  unwire,
  queryReceivers,
  querySources,
  allWires,
  findSources,
  findTransforms,
  findSinks,
  emit,
} from '../src/index'

describe('server-reactor-media', () => {
  beforeEach(() => {
    const graph = new PipelineGraph()
    provideMedia(graph)
  })

  afterEach(() => {
    disposeMedia()
  })

  it('provideMedia creates context', () => {
    const ctx = getMediaContext()
    expect(ctx.graph).toBeDefined()
    expect(ctx.nodes).toBeInstanceOf(Map)
    expect(ctx.sources).toBeInstanceOf(Map)
  })

  it('useSource creates and reuses source by key', () => {
    const s1 = useSource('camera1')
    const s2 = useSource('camera1')
    expect(s1.id()).toBe('camera1')
    expect(s2).toBe(s1)  // same object
  })

  it('useSource creates different sources for different keys', () => {
    const s1 = useSource('camera1')
    const s2 = useSource('camera2')
    expect(s1.id()).toBe('camera1')
    expect(s2.id()).toBe('camera2')
  })

  it('useNode creates and reuses nodes', () => {
    const n1 = useNode('mux', 'transform', (d) => d)
    const n2 = useNode('mux', 'transform', (d) => d)
    expect(n1.id()).toBe('mux')
    expect(n2).toBe(n1)
  })

  it('useTransform is shorthand for useNode transform', () => {
    const t = useTransform('hls_mux', (d) => d)
    expect(t.kind()).toBe('transform')
  })

  it('useSink is shorthand for useNode sink', () => {
    const s = useSink('recorder', (d) => null)
    expect(s.kind()).toBe('sink')
  })

  it('wire connects nodes', () => {
    const src = useSource('cam')
    const sink = useSink('rec', () => null)
    expect(wire(src, sink)).toBe(true)
    expect(queryReceivers('cam')).toContain('rec')
    expect(querySources('rec')).toContain('cam')
  })

  it('wire with string ids', () => {
    useSource('cam')
    useSink('rec', () => null)
    expect(wire('cam', 'rec')).toBe(true)
  })

  it('unwire disconnects nodes', () => {
    useSource('cam')
    useSink('rec', () => null)
    wire('cam', 'rec')
    expect(unwire('cam', 'rec')).toBe(true)
    expect(queryReceivers('cam')).not.toContain('rec')
  })

  it('allWires returns all connections', () => {
    useSource('cam')
    useTransform('mux', (d) => d)
    useSink('rec', () => null)
    wire('cam', 'mux')
    wire('mux', 'rec')
    const w = allWires()
    expect(w).toHaveLength(2)
    expect(w).toContainEqual({ from: 'cam', to: 'mux' })
    expect(w).toContainEqual({ from: 'mux', to: 'rec' })
  })

  it('findSources/Transforms/Sinks', () => {
    useSource('cam')
    useTransform('mux', (d) => d)
    useSink('rec', () => null)
    expect(findSources()).toContain('cam')
    expect(findTransforms()).toContain('mux')
    expect(findSinks()).toContain('rec')
  })

  it('disposeMedia cleans up', () => {
    useSource('cam')
    disposeMedia()
    expect(() => getMediaContext()).toThrow()
  })

  it('pipeline chain: source → transform → sink', () => {
    const results: string[] = []
    const src = useSource('cam')
    const mux = useTransform('mux', (d) => ({
      type: 'segment',
      payload: `segment:${d.payload}`,
    }))
    const rec = useSink('rec', (d) => {
      results.push(d.payload as string)
      return null
    })
    wire(src, mux)
    wire(mux, rec)
    emit('cam', { type: 'media', payload: 'frame1' })
    expect(results).toContain('segment:frame1')
  })
})
