import { createServer } from 'node:http'
import { createReactorCenter, useRequest } from 'server-reactor'
import { buildRequestEvent, handleRequest } from 'server-reactor-stdlib/http-adapter'
import { Switch, useParams } from 'server-reactor-stdlib/router'
import {
  HmLazy,
  HmLocal,
  HmObject,
  HmRemote,
  Hypermedia,
  type HypermediaObject,
} from 'server-reactor-hypermedia'

const center = createReactorCenter('hypermedia-demo')

const orders = [
  { id: 'ord_1', status: 'waiting', total: 199 },
  { id: 'ord_2', status: 'paid', total: 299 },
]

function orderDetail(id: string): HypermediaObject {
  const order = orders.find(item => item.id === id) || orders[0]
  return HmObject({
    data: {
      resource: 'order.detail',
      id: order.id,
    },
    props: {
      status: HmLocal({ data: order.status }),
      total: HmLocal({ data: order.total }),
      audit: HmLazy({
        source: {
          url: `/hypermedia/orders/${order.id}/audit`,
          params: { limit: 10 },
        },
      }),
      receipt: HmRemote({
        source: {
          method: 'GET',
          url: `/hypermedia/orders/${order.id}/receipt`,
          serializer: 'json',
        },
      }),
    },
  })
}

function HypermediaIndex() {
  return <Hypermedia pretty object={HmObject({
    data: {
      resource: 'demo.index',
      description: 'Hypermedia is leaf(type/data/source) plus mid object(type/data/children).',
    },
    props: {
      summary: HmLocal({ data: { orders: orders.length } }),
      direct: HmRemote({ source: { url: '/hypermedia/orders/ord_1' } }),
      nested: HmRemote({ source: { url: '/hypermedia/orders' } }),
    },
  })} />
}

function OrderResource() {
  const params = useParams()
  const id = String(params.id || 'ord_1')
  return <Hypermedia pretty object={orderDetail(id)} />
}

function OrderListResource() {
  const listChildren: Record<string, HypermediaObject> = {}
  for (const order of orders) listChildren[order.id] = orderDetail(order.id)
  return <Hypermedia pretty object={HmObject({
    data: {
      resource: 'order.list',
      count: orders.length,
    },
    props: {
      items: HmObject({ props: listChildren }),
      next: HmLazy({
        source: {
          url: '/hypermedia/orders',
          params: { page: 2 },
        },
      }),
    },
  })} />
}

function AuditResource() {
  const params = useParams()
  const id = String(params.id || 'ord_1')
  return <Hypermedia pretty object={HmObject({
    data: {
      resource: 'order.audit',
      orderId: id,
    },
    props: {
      events: HmObject({ props: {
        '0': HmObject({ data: { at: '2026-05-25T04:52:00+08:00', event: 'created' } }),
        '1': HmObject({ data: { at: '2026-05-25T04:52:28+08:00', event: 'lazy audit loaded' } }),
      } }),
    },
  })} />
}

function ReceiptResource() {
  const params = useParams()
  const id = String(params.id || 'ord_1')
  return <Hypermedia pretty object={HmLocal({ data: { orderId: id, format: 'json-receipt' } })} />
}

function HypermediaRoutes() {
  const req = useRequest()
  if (req.method !== 'GET') {
    return <Hypermedia pretty object={HmObject({
      data: {
        resource: 'error.method',
      },
      props: {
        ok: HmLocal({ data: false }),
        method: HmLocal({ data: req.method }),
        message: HmLocal({ data: 'Only GET is supported by this demo.' }),
      },
    })} />
  }
  return <Switch routes={[
    { path: '/hypermedia/orders/:id/audit', component: AuditResource },
    { path: '/hypermedia/orders/:id/receipt', component: ReceiptResource },
    { path: '/hypermedia/orders/:id', component: OrderResource },
    { path: '/hypermedia/orders', component: OrderListResource },
    { path: '/hypermedia', component: HypermediaIndex },
    { path: '/', component: HypermediaIndex },
  ]} />
}

center.register(['request:http'], HypermediaRoutes)

function readBody(req: InstanceType<typeof createServer> extends never ? never : any): Promise<unknown> {
  return new Promise(resolve => {
    const chunks: Buffer[] = []
    req.on('data', (chunk: Buffer) => chunks.push(chunk))
    req.on('end', () => {
      const text = Buffer.concat(chunks).toString('utf8')
      if (!text) {
        resolve(undefined)
        return
      }
      try {
        resolve(JSON.parse(text))
      } catch {
        resolve(text)
      }
    })
  })
}

const server = createServer(async (req, res) => {
  const url = req.url || '/'
  if (req.method === 'GET' && /^\/hypermedia\/orders\/[^/]+\/receipt(?:\?|$)/.test(url)) {
    const id = decodeURIComponent(url.split('/')[3]?.split('?')[0] || 'ord_1')
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' })
    res.end(JSON.stringify({ orderId: id, format: 'json-receipt' }))
    return
  }
  const method = req.method || 'GET'
  const headers: Record<string, string> = {}
  for (const [key, value] of Object.entries(req.headers)) {
    if (typeof value === 'string') headers[key] = value
    else if (Array.isArray(value)) headers[key] = value.join(', ')
  }
  const body = await readBody(req)
  const event = buildRequestEvent(method, url, body, headers)
  await handleRequest(center, event, event.data, (status, responseHeaders, responseBody) => {
    res.writeHead(status, responseHeaders)
    res.end(responseBody)
  }, {
    onNotFound: () => {
      res.writeHead(404, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ ok: false, error: 'not found' }))
    },
  })
})

const port = Number(process.env.PORT || 4517)
server.listen(port, '127.0.0.1', () => {
  console.log(`hypermedia demo listening on http://127.0.0.1:${port}`)
})
