import { describe, it, expect } from 'vitest'
import { FrameType } from '../src/types.js'
import {
  encodeFrame,
  decodeFrame,
  FrameReader,
  wrapFrameForWire,
  makePingFrame,
  makePongFrame,
  makeJoinFrame,
  makeWelcomeFrame,
  makeLeaveFrame,
  makeDispatchFrame,
  makeStateSyncFrame,
  makeStateGetFrame,
  makeStateRespFrame,
  makeQueryFrame,
  makeLockReqFrame,
  makeLockAckFrame,
  makeLockNackFrame,
  makeLockReleaseFrame,
  makeSubscribeFrame,
  makeUnsubscribeFrame,
} from '../src/frame.js'

describe('frame protocol', () => {
  it('encodes and decodes a PING frame', () => {
    const frame = makePingFrame('peer-0')
    const encoded = encodeFrame(frame)
    const decoded = decodeFrame(encoded)

    expect(decoded.type).toBe(FrameType.PING)
    expect(decoded.endpoint).toBe('peer-0')
    expect(decoded.payload.length).toBe(0)
  })

  it('encodes and decodes a DISPATCH frame with SEPM mode', () => {
    const frame = makeDispatchFrame('task/cam-01#start', { action: 'record' }, 0x01)
    const encoded = encodeFrame(frame)
    const decoded = decodeFrame(encoded)

    expect(decoded.type).toBe(FrameType.DISPATCH)
    expect(decoded.endpoint).toBe('task/cam-01#start')
    expect(decoded.sepmMode).toBe(0x01)
    const data = JSON.parse(new TextDecoder().decode(decoded.payload))
    expect(data.action).toBe('record')
  })

  it('encodes and decodes a STATE_SYNC frame with handoff', () => {
    const frame = makeStateSyncFrame('state/config', { value: 'mp4', version: 3, origin: 'peer-0', timestamp: 1234 }, true)
    const encoded = encodeFrame(frame)
    const decoded = decodeFrame(encoded)

    expect(decoded.type).toBe(FrameType.STATE_SYNC)
    expect(decoded.endpoint).toBe('state/config')
    expect(decoded.handoff).toBe(true)
    const data = JSON.parse(new TextDecoder().decode(decoded.payload))
    expect(data.value).toBe('mp4')
  })

  it('encodes and decodes a QUERY frame with EQL', () => {
    const frame = makeQueryFrame('task/*#state WHERE state = "running"', 50, 0)
    const encoded = encodeFrame(frame)
    const decoded = decodeFrame(encoded)

    expect(decoded.type).toBe(FrameType.QUERY)
    expect(decoded.eql).toBe('task/*#state WHERE state = "running"')
  })

  it('encodes and decodes a LOCK_REQ frame', () => {
    const frame = makeLockReqFrame('task/cam-01', 'peer-0', 30000, false)
    const encoded = encodeFrame(frame)
    const decoded = decodeFrame(encoded)

    expect(decoded.type).toBe(FrameType.LOCK_REQ)
    expect(decoded.endpoint).toBe('task/cam-01')
    const data = JSON.parse(new TextDecoder().decode(decoded.payload))
    expect(data.peerId).toBe('peer-0')
    expect(data.ttlMs).toBe(30000)
  })

  it('FrameReader reads length-prefixed frames from stream', () => {
    const frame1 = makePingFrame('peer-0')
    const frame2 = makePongFrame('peer-0')

    const wire1 = wrapFrameForWire(frame1)
    const wire2 = wrapFrameForWire(frame2)

    // Feed both at once
    const reader = new FrameReader()
    reader.feed(Buffer.concat([wire1, wire2]))

    const decoded1 = reader.read()
    expect(decoded1).not.toBeNull()
    expect(decoded1!.type).toBe(FrameType.PING)
    expect(decoded1!.endpoint).toBe('peer-0')

    const decoded2 = reader.read()
    expect(decoded2).not.toBeNull()
    expect(decoded2!.type).toBe(FrameType.PONG)

    const decoded3 = reader.read()
    expect(decoded3).toBeNull()
  })

  it('FrameReader handles partial frames', () => {
    const frame = makePingFrame('peer-0')
    const wire = wrapFrameForWire(frame)

    const reader = new FrameReader()
    // Feed first half
    reader.feed(wire.subarray(0, 6))
    expect(reader.read()).toBeNull()

    // Feed second half
    reader.feed(wire.subarray(6))
    const decoded = reader.read()
    expect(decoded).not.toBeNull()
    expect(decoded!.endpoint).toBe('peer-0')
  })

  it('round-trips all frame types', () => {
    const frames = [
      makeJoinFrame({ peerId: 'p0', address: '0.0.0.0:7890', ownedEndpoints: ['task/*'], virtualNodePositions: [] }),
      makeWelcomeFrame({ peerId: 'p1', address: '0.0.0.0:7891', routingTable: [{ prefix: 'task/*', peerId: 'p1' }], peers: [] }),
      makeLeaveFrame('p0'),
      makeStateGetFrame('state/config'),
      makeStateRespFrame('state/config', { value: 'mp4', version: 1, origin: 'p0', timestamp: 1 }),
      makeLockAckFrame('task/cam-01', 'p0'),
      makeLockNackFrame('task/cam-01', 'p1', Date.now() + 30000),
      makeLockReleaseFrame('task/cam-01', 'p0'),
      makeSubscribeFrame('sub-1', 'task/*'),
      makeUnsubscribeFrame('sub-1'),
    ]

    for (const frame of frames) {
      const encoded = encodeFrame(frame)
      const decoded = decodeFrame(encoded)
      expect(decoded.type).toBe(frame.type)
      expect(decoded.endpoint).toBe(frame.endpoint)
    }
  })
})
