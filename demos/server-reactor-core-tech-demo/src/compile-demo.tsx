/**
 * Optional Farm compile-time demo.
 *
 * This file is not needed by the runtime server. It verifies both compile-time
 * paths used by the demo:
 * - `farm-plugin-tricks` evaluates pure `compileTime()` calls.
 * - `farm-plugin-server-reactor` rewrites stable reactor JSX tags to direct
 *   writer factory calls.
 */

import { compileTime } from 'virtual:farm-plugin-tricks/runtime'

export const COMPILED_DEMO_NAME = compileTime(() => 'server-reactor-core-tech-demo')
export const COMPILED_ROUTE_COUNT = compileTime(() => 4)

export function CompiledJsonApi() {
  return (
    <ensure-response code={202} type="application/json">
      <jsonobj>
        <jsonprop name="demo" value={COMPILED_DEMO_NAME} />
        <jsonprop name="routes" value={COMPILED_ROUTE_COUNT} />
        <jsonprop name="features">
          <jsonarr>
            <jsonitem value="jsonobj" />
            <jsonitem value="ensure-response" />
            <jsonitem value="direct-writer-factories" />
          </jsonarr>
        </jsonprop>
      </jsonobj>
    </ensure-response>
  )
}

export function CompiledHtmlBlock() {
  return (
    <section className="compiled-demo">
      <h1>{COMPILED_DEMO_NAME}</h1>
      <p>Farm rewrites safe HTML writer tags too.</p>
    </section>
  )
}
