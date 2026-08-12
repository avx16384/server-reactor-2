// Diagnostic: render /ui-showcase through the center and inspect the sidecar registry.
import { createReactorCenter, getSidecarRegistry, setSidecarRuntimeJS } from 'server-reactor'
import { executeWriterAsync } from 'server-reactor/jsx-runtime'
import { UiShowcasePage } from './ui-showcase.js'

setSidecarRuntimeJS('')

const centerId = 'diag-showcase-center'
const center = createReactorCenter(centerId)
center.register(['request:http'], () => <UiShowcasePage />)

const registry = getSidecarRegistry(centerId)
console.log('clientFnSize before render:', registry.clientFnSize)

const writers = await center.dispatch({ type: 'request:http', data: { path: '/ui-showcase', method: 'GET', headers: {}, query: {} } } as any)
const writer = writers.find(Boolean)
const result = await executeWriterAsync(writer as any, { request: { path: '/ui-showcase', method: 'GET' } } as any)
const html = result.html

console.log('html length:', html.length)
console.log('clientFnSize after render:', registry.clientFnSize)
console.log('has function cf_ in html:', html.includes('function cf_'))
console.log('has onclick cf_ attr:', html.includes('onclick="cf_'))
console.log('--- tail 800 ---')
console.log(html.slice(-800))
