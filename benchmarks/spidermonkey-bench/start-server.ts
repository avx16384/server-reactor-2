/**
 * Wrapper to start a server-reactor-benchmark server as a standalone process.
 * Usage: npx tsx start-server.ts <server-name>
 * The PORT env var controls the listen port.
 */

import { startExpress } from '../../server-reactor-benchmark/src/servers/express.js'
import { startFastify } from '../../server-reactor-benchmark/src/servers/fastify.js'
import { startReactor } from '../../server-reactor-benchmark/src/servers/reactor.js'
import { startReactorCustom } from '../../server-reactor-benchmark/src/servers/reactor-custom.js'
import { startNunjucks } from '../../server-reactor-benchmark/src/servers/nunjucks.js'
import { startFastifyEJS } from '../../server-reactor-benchmark/src/servers/fastify-ejs.js'
import { startFastifyMvc } from '../../server-reactor-benchmark/src/servers/fastify-mvc.js'

const serverMap: Record<string, () => Promise<any>> = {
  'express':      startExpress,
  'fastify':      startFastify,
  'reactor-standard': startReactor,
  'reactor-mix':      startReactorCustom,
  'nunjucks':     startNunjucks,
  'fastify-ejs':  startFastifyEJS,
  'fastify-mvc':  startFastifyMvc,
}

const name = process.argv[2]
if (!name || !serverMap[name]) {
  console.error(`Unknown server: ${name}`)
  console.error('Available:', Object.keys(serverMap).join(', '))
  process.exit(1)
}

serverMap[name]().catch(e => {
  console.error(`Failed to start ${name}:`, e)
  process.exit(1)
})
