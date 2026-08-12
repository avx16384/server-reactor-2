/**
 * @jsxImportSource server-reactor
 */
import assert from 'node:assert/strict'
import { createServer } from 'node:net'
import {
  createReactorCenter,
  useClientState,
  useQueryValue,
  useServerEventHandler,
  useValue,
  type WriterNode,
} from 'server-reactor'
import { getClientFnScriptHtml, getSidecarScript } from 'server-reactor-light-client'
import { useClientFunction } from 'server-reactor-mix-html-streaming'
import {
  Fragment,
  jsx,
  jsxs,
} from 'server-reactor/jsx-runtime'
import {
  CSSMappingProvider,
  HtmlPage,
  Json,
  Partial,
  ScriptVar,
  useCSS,
  useCSSClasses,
} from 'server-reactor-stdlib'
import { createReactorNativeHttpServer } from '../server-reactor-adapter.mjs'

declare const __server: any

const React = {
  Fragment,
  createElement(type: any, props: any, ...children: any[]) {
    return (children.length > 1 ? jsxs : jsx)(type, { ...(props || {}), children: children.length <= 1 ? children[0] : children })
  },
}

async function freePort(): Promise<number> {
  return await new Promise((resolve, reject) => {
    const server = createServer()
    server.on('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const address = server.address()
      const port = typeof address === 'object' && address ? address.port : 0
      server.close(() => resolve(port))
    })
  })
}

async function waitForServer(url: string): Promise<void> {
  const deadline = Date.now() + 10_000
  let lastError: unknown
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url)
      if (res.ok) return
    } catch (error) {
      lastError = error
    }
    await new Promise(resolve => setTimeout(resolve, 120))
  }
  throw lastError || new Error(`Timed out waiting for ${url}`)
}

function OrderTabs({ tab, setTab }: { tab: string; setTab: (value: string) => void }): WriterNode {
  return <nav>
    <button onClick={() => setTab('summary')}>summary</button>
    <button onClick={() => setTab('events')}>events</button>
  </nav>
}

function OrderActions({ onAuthorize }: { onAuthorize: any }): WriterNode {
  return <button onClick={onAuthorize}>authorize payment</button>
}

function OrderPanel({ tab, order }: { tab: string; order: { id: string; status: string; received: number; events: string[] } }): WriterNode {
  return tab === 'events'
    ? <pre>{JSON.stringify(order.events, null, 2)}</pre>
    : <section>
        <h3>{order.id}</h3>
        <p>status: {order.status}</p>
        <p>received: {order.received}</p>
      </section>
}

function OrderCssMappingProbe(): WriterNode {
  const parentClasses = useCSSClasses()
  const note = useCSS(`.mapping-note { color: #0f766e; font-size: .85rem; }`, { scoped: true })
  return <p class={note.classes['mapping-note']}>
    {note.style}
    css mapping provider: {parentClasses?.['order-status'] || 'missing'}
  </p>
}

function OrderJsonContract({ order, authorize, mode }: { order: any; authorize: string; mode: string }): WriterNode {
  return <section>
    <h3>JSON contract</h3>
    <pre>{JSON.stringify({ ok: true, mode, order, serverFunction: authorize }, null, 2)}</pre>
  </section>
}

function CoreMixedRuntime(): WriterNode {
  const css = useCSS(`
    .order-shell { display: grid; gap: .75rem; }
    .order-status { border: 1px solid #d8dee9; border-radius: 6px; padding: .75rem; background: #fff; }
    .order-status strong { color: #2563eb; }
  `)
  const order = useValue(() => ({
    id: 'ord_42',
    status: 'waiting',
    received: 0,
    events: [] as string[],
  }))
  const [density, setDensity] = useClientState('orderDensity', 'normal')
  const [surface, setSurface] = useQueryValue('orderSurface', 'mixed', { trigger: true })
  const [tab, setTab] = useQueryValue('orderTab', 'summary', { trigger: true })
  const authorize = useServerEventHandler(async ({ amount }) => {
    order.value = {
      ...order.value,
      status: 'authorized',
      received: order.value.received + Number(amount || 0),
      events: [`authorized ${amount}`, ...order.value.events],
    }
    return { ok: true, order: order.value }
  })
  const authorizeFromBrowser = useClientFunction(async () => {
    const result = await __deps.authorize({ amount: 199 })
    console.log(result.order)
  }, { authorize })

  return <HtmlPage title="Order Console">
    {getSidecarScript()}
    <Partial path="/orders/console">
      <CSSMappingProvider mapping={{ scopeId: css.scopeId, classes: css.classes }} id="order">
        <div class={css.classes['order-shell']}>
          {css.style}
          <ScriptVar name="orderBoot" value={{ order: order.value, tab, surface, authorize }} />
          <button onClick={() => setSurface('api')}>API</button>
          <button onClick={() => setSurface('html')}>HTML</button>
          <button onClick={() => setSurface('mixed')}>Mixed</button>
          <button onClick={() => setDensity(density === 'normal' ? 'compact' : 'normal')}>Density</button>
          <p>client state density: {density}</p>
          {(surface === 'api' || surface === 'mixed') && (
            <OrderJsonContract order={{ ...order.value, density }} authorize={authorize} mode={String(surface)} />
          )}
          {(surface === 'html' || surface === 'mixed') && (
            <section class={css.classes['order-status']}>
              <OrderTabs tab={String(tab)} setTab={setTab} />
              <OrderActions onAuthorize={authorizeFromBrowser} />
              <OrderPanel tab={String(tab)} order={order.value} />
              <p>scoped css class: <strong>{css.classes['order-status']}</strong></p>
              <OrderCssMappingProbe />
            </section>
          )}
        </div>
      </CSSMappingProvider>
    </Partial>
    {getClientFnScriptHtml('native-core-mixed')}
  </HtmlPage>
}

async function main() {
  const center = createReactorCenter('native-core-mixed')
  center.register(['request:http'], CoreMixedRuntime)

  const port = await freePort()
  const runtime = createReactorNativeHttpServer(center, {
    routes: ['/', '/__rc/:handlerId', '/__island/:responderId', '/orders/console'],
  })
  runtime.listen(port)

  const url = `http://127.0.0.1:${port}/`
  try {
    await waitForServer(url)
    const page = await fetch(url)
    assert.equal(page.status, 200)
    const html = await page.text()
    assert.match(html, /Order Console/)
    assert.match(html, /orderBoot/)
    assert.match(html, /data-partial="\/orders\/console"/)
    assert.match(html, /JSON contract/)
    assert.match(html, /scoped css class:/)
    assert.match(html, /css mapping provider:/)
    assert.match(html, /client state density: normal/)
    assert.match(html, /window.__rc_client_value_keys/)
    assert.match(html, /orderDensity/)
    assert.match(html, /function __rc/)
    assert.doesNotMatch(html, /authorizePayment/)

    const fnId = html.match(/"__serverFnId":"([^"]+)"/)?.[1]
    assert.ok(fnId, 'missing anonymous server function id')
    const result = await fetch(`${url}__rc/${fnId}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ amount: 199 }),
    })
    assert.equal(result.status, 200)
    const json = await result.json() as any
    assert.equal(json.__result.ok, true)
    assert.equal(json.__result.order.status, 'authorized')
    assert.equal(json.__result.order.received, 199)

    const partial = await fetch(`${url}orders/console`)
    assert.equal(partial.status, 200)
    const partialHtml = await partial.text()
    assert.match(partialHtml, /orderBoot/)
    assert.match(partialHtml, /JSON contract/)
    assert.match(partialHtml, /scoped css class:/)
    assert.match(partialHtml, /css mapping provider:/)
    assert.match(partialHtml, /client state density: normal/)
    assert.equal(/<html/i.test(partialHtml), false)

    const eventsPartial = await fetch(`${url}orders/console?orderSurface=html&orderTab=events`)
    assert.equal(eventsPartial.status, 200)
    const eventsHtml = await eventsPartial.text()
    assert.match(eventsHtml, /orderBoot/)
    assert.match(eventsHtml, /css mapping provider:/)
    assert.match(eventsHtml, /client state density: normal/)
    assert.match(eventsHtml, /\[\]/)
    assert.equal(/<html/i.test(eventsHtml), false)

    console.log(`server-reactor-native-core-mixed-smoke ok ${url}`)
  } finally {
    runtime.close()
  }
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
}).finally(() => {
  process.exit(process.exitCode || 0)
})
