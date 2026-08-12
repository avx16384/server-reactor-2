import { describe, expect, it } from 'vitest'
import { executeWriter, type WriterContext } from 'server-reactor'
import {
  HmLocal,
  HmObject,
  Hypermedia,
  hypermediaResponse,
  parseHypermedia,
} from './index'

describe('server-reactor-hypermedia', () => {
  it('emits hypermedia JSON with the hypermedia content type', () => {
    const object = HmObject({
      props: {
        id: HmLocal({ data: 'ord_1' }),
      },
    })
    const ctx: WriterContext = {}
    const result = executeWriter(<Hypermedia object={object} />, ctx)

    expect(parseHypermedia(result.html)).toEqual(object)
    expect(ctx.response?.contentType).toBe('application/hypermedia+json; charset=utf-8')
  })

  it('supports pretty JSON output through hypermediaResponse', () => {
    const object = HmObject({
      props: {
        ok: HmLocal({ data: true }),
      },
    })
    const ctx: WriterContext = {}
    const result = executeWriter(hypermediaResponse(object, true), ctx)

    expect(result.html).toContain('\n  "type": "object"')
    expect(parseHypermedia(result.html)).toEqual(object)
    expect(ctx.response?.contentType).toBe('application/hypermedia+json; charset=utf-8')
  })

  it('rejects invalid hypermedia objects before writing', () => {
    const invalid = {
      type: 'object',
      data: null,
      children: {
        nested: { type: 'remote', source: {} },
      },
    } as never

    expect(() => executeWriter(<Hypermedia object={invalid} />, {})).toThrow(/Expected hypermedia object/)
  })
})
