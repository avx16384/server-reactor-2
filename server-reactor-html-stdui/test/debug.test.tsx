import { describe, it, expect } from 'vitest'
import { createReactorCenter, executeWriterAsync, useAction } from 'server-reactor'

async function dispatchAndRender(center: any, event: any): Promise<string> {
  const writers = await center.dispatch(event)
  const writer = writers[0] ?? null
  if (!writer) return ''
  const req = event.type === 'request:http' || event.type === 'request:ws' ? event.data : undefined
  const result = await executeWriterAsync(writer, req)
  return result.html
}

// DataGrid-like pattern: top-level registered component uses useAction
function GridPage() {
  const handleDelete = useAction(() => {})
  return <div><button onClick={() => handleDelete({key:1})}>Delete</button></div>
}

describe('debug', () => {
  it('top-level registered component with useAction', async () => {
    const center = createReactorCenter('test-toplevel')
    center.register(['request:http'], GridPage)
    const html = await dispatchAndRender(center, {
      type: 'request:http', timestamp: Date.now(), source: 'test',
      data: { method: 'GET', path: '/', query: {}, headers: {}, params: {} },
    })
    console.log('TOPLEVEL HTML:', html)
    expect(html).toContain('onclick')
  })

  it('child component with useAction', async () => {
    const center = createReactorCenter('test-child')
    function Inner() {
      const handleClick = useAction(() => {})
      return <button onClick={handleClick}>Click</button>
    }
    function Page() {
      return <div><Inner /></div>
    }
    center.register(['request:http'], Page)
    const html = await dispatchAndRender(center, {
      type: 'request:http', timestamp: Date.now(), source: 'test',
      data: { method: 'GET', path: '/', query: {}, headers: {}, params: {} },
    })
    console.log('CHILD HTML:', html)
    expect(html).toContain('onclick')
  })
})
