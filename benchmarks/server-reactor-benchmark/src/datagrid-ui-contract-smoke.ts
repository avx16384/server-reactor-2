import assert from 'node:assert/strict'
import net from 'node:net'

import { startReactor } from './servers/reactor.js'
import { startReactorCustom } from './servers/reactor-custom.js'
import { startNunjucks } from './servers/nunjucks.js'
import { startFastifyEJS } from './servers/fastify-ejs.js'
import { startFastifyMvc } from './servers/fastify-mvc.js'

type StartedServer = { server: any; app?: any; port: number }

const DATAGRID_UI_MUTATION_ROUTES = [
  '/html/datagrid/add-row',
  '/html/datagrid/remove-row',
  '/html/datagrid/change-cell?idx=3',
  '/html/datagrid/reorder-rows?idx=4',
  '/html/datagrid/reorder-cols?idx=2',
]

async function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = net.createServer()
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const address = server.address()
      const port = typeof address === 'object' && address ? address.port : 0
      server.close((err) => err ? reject(err) : resolve(port))
    })
  })
}

async function closeStarted(started: StartedServer) {
  if (started.app?.close) {
    await started.app.close()
    return
  }
  await new Promise<void>((resolve, reject) => {
    started.server.close((err: Error | undefined) => err ? reject(err) : resolve())
  })
}

async function assertDatagridMutationUi(
  name: string,
  start: (port: number) => Promise<StartedServer>,
) {
  const port = await freePort()
  const started = await start(port)
  const base = `http://127.0.0.1:${port}`
  try {
    for (const route of DATAGRID_UI_MUTATION_ROUTES) {
      const response = await fetch(`${base}${route}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      })
      assert.equal(response.status, 200, `${name} ${route} status`)
      assert.match(response.headers.get('content-type') || '', /text\/html/, `${name} ${route} content-type`)
      const html = await response.text()
      assert.match(html, /Employee DataGrid/, `${name} ${route} datagrid title`)
      assert.match(html, /HR Dashboard/, `${name} ${route} datagrid header`)
      assert.match(html, /<table/i, `${name} ${route} table`)
      assert.match(html, /Avg Score/, `${name} ${route} summary`)
      assert.doesNotMatch(html.trim(), /^\{/, `${name} ${route} must not return JSON`)
    }
  } finally {
    await closeStarted(started)
  }
}

await assertDatagridMutationUi('reactor-cached', startReactor)
await assertDatagridMutationUi('reactor-direct', startReactorCustom)
await assertDatagridMutationUi('nunjucks-template', startNunjucks)
await assertDatagridMutationUi('fastify-ejs-template', startFastifyEJS)
await assertDatagridMutationUi('fastify-controller-view', startFastifyMvc)

console.log('datagrid-ui-contract-smoke ok')
