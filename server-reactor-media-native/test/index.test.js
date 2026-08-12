const assert = require('node:assert/strict')
const test = require('node:test')

const native = require('../index.js')

test('exports native constructors', () => {
  assert.equal(typeof native.MediaEngine, 'function')
  assert.equal(typeof native.PipelineGraph, 'function')
  assert.equal(typeof native.PipelineNode, 'function')
})

test('PipelineGraph creates, wires, and emits through nodes', () => {
  const graph = new native.PipelineGraph()
  const seen = []

  const source = graph.createNode('camera', 'source')
  const transform = graph.createNode('mux', 'transform', data => ({
    type: 'segment',
    payload: `segment:${data.payload}`,
    sequence: data.sequence,
  }))
  const sink = graph.createNode('recorder', 'sink', data => {
    seen.push(data)
    return null
  })

  assert.equal(source.id(), 'camera')
  assert.equal(transform.kind(), 'transform')
  assert.equal(sink.kind(), 'sink')
  assert.equal(graph.wire('camera', 'mux'), true)
  assert.equal(graph.wire('mux', 'recorder'), true)
  assert.deepEqual(graph.receiversOf('camera'), ['mux'])
  assert.deepEqual(graph.sourcesOf('recorder'), ['mux'])
  assert.deepEqual(graph.findByKind('source'), ['camera'])

  graph.emit('camera', { type: 'frame', payload: 'frame1', sequence: 7 })
  assert.equal(seen.length, 1)
  assert.equal(seen[0].type, 'segment')
  assert.equal(seen[0].payload, 'segment:frame1')
  assert.equal(seen[0].sequence, 7)

  assert.equal(graph.unwire('camera', 'mux'), true)
  assert.deepEqual(graph.receiversOf('camera'), [])
})
