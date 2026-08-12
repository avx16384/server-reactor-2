import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const outFile = resolve('dist-farm/index.js')
const code = readFileSync(outFile, 'utf8')

const required = [
  'COMPILED_DEMO_NAME',
  'COMPILED_ROUTE_COUNT',
  'CompiledJsonApi',
  'CompiledHtmlBlock',
  'server-reactor-core-tech-demo',
  'customWriter',
  'Promise.all',
  'jsonObjWriter',
  'jsonPropWriter',
  'jsonArrWriter',
  'jsonItemWriter',
  'ensureResponseWriter',
]

for (const token of required) {
  if (!code.includes(token)) {
    throw new Error(`Farm build output is missing ${token}`)
  }
}

const forbidden = [
  'compileTime(()',
  'virtual:farm-plugin-tricks/runtime',
  '<jsonobj',
  'jsx("jsonobj"',
  'jsxDEV("jsonobj"',
  'jsx("ensure-response"',
  'jsxDEV("ensure-response"',
  'jsx("section"',
  'jsxDEV("section"',
]

for (const token of forbidden) {
  if (code.includes(token)) {
    throw new Error(`Farm build output still contains ${token}`)
  }
}

console.log('[server-reactor-core-tech-demo] Farm compile-time output verified.')
