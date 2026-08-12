import assert from 'node:assert/strict'

import { exactRouteRuntimeRows, sameRouteRuntimeCoverage, strictRuntimeExpected, unhealthyRuntimeRows, type RuntimeCoverageResultRow } from './runtime-coverage.js'

const row = (framework: string, category: string, route: string, requestsPerSec = 1): RuntimeCoverageResultRow => ({
  framework,
  category,
  route,
  requestsPerSec,
})

const rows = [
  row('reactor-noplugin', 'api', 'users-list', 100),
  row('fastify', 'api', 'users-list', 90),
  row('spidermonkey', 'api', 'users-list', 80),
  row('reactor-custom-noplugin', 'api', 'users-list', 70),
  row('reactor-noplugin', 'template-html', 'html-user-list', 100),
  row('fastify-ejs', 'template-html', 'html-user-list', 90),
  row('spidermonkey', 'template-html', 'html-user-list', 80),
  row('reactor-custom-noplugin', 'template-html', 'html-user-list', 70),
  row('reactor-noplugin', 'reactor-feature', 'core-feature-jsonobj', 100),
  row('reactor-custom-noplugin', 'reactor-feature', 'core-feature-jsonobj', 70),
  row('reactor-noplugin', 'reactor-feature', 'core-feature-hooks', 100),
]

assert.equal(strictRuntimeExpected('fastify', 'api', 'users-list'), true)
assert.equal(strictRuntimeExpected('fastify', 'template-html', 'html-user-list'), false)
assert.equal(strictRuntimeExpected('fastify-ejs', 'template-html', 'html-user-list'), true)
assert.equal(strictRuntimeExpected('fastify-ejs', 'api', 'users-list'), false)
assert.equal(strictRuntimeExpected('spidermonkey', 'template-html', 'html-user-list'), true)
assert.equal(strictRuntimeExpected('spidermonkey', 'reactor-feature', 'core-feature-jsonobj'), false)
assert.equal(strictRuntimeExpected('reactor-custom-noplugin', 'reactor-feature', 'core-feature-jsonobj'), true)
assert.equal(strictRuntimeExpected('reactor-custom-noplugin', 'reactor-feature', 'core-feature-hooks'), false)

const exactRows = exactRouteRuntimeRows(rows)
assert.deepEqual(exactRows.map(item => `${item.category}/${item.route}`), [
  'api/users-list',
  'reactor-feature/core-feature-hooks',
  'reactor-feature/core-feature-jsonobj',
  'template-html/html-user-list',
])
assert.equal(exactRows[0]?.best?.framework, 'reactor-noplugin')
assert.equal(exactRows.find(item => item.route === 'html-user-list')?.byRuntime.get('spidermonkey')?.requestsPerSec, 80)
assert.deepEqual(exactRows.flatMap(item => item.duplicateFrameworks), [])

const duplicateRows = exactRouteRuntimeRows([
  row('reactor-noplugin', 'api', 'users-list', 100),
  row('reactor-noplugin', 'api', 'users-list', 90),
  row('fastify', 'api', 'users-list', 80),
])
assert.deepEqual(duplicateRows[0]?.duplicateFrameworks, ['reactor-noplugin'])
assert.deepEqual(unhealthyRuntimeRows(rows), [])
assert.deepEqual(unhealthyRuntimeRows([
  { ...row('reactor-noplugin', 'api', 'users-list'), errors: 1 },
  { ...row('fastify', 'api', 'users-list'), timeouts: 2 },
  { ...row('spidermonkey', 'api', 'users-list'), non2xx: 3 },
]), [
  { framework: 'reactor-noplugin', category: 'api', route: 'users-list', errors: 1, timeouts: 0, non2xx: 0 },
  { framework: 'fastify', category: 'api', route: 'users-list', errors: 0, timeouts: 2, non2xx: 0 },
  { framework: 'spidermonkey', category: 'api', route: 'users-list', errors: 0, timeouts: 0, non2xx: 3 },
])

const coverage = sameRouteRuntimeCoverage(rows)
const byFramework = new Map(coverage.map(item => [item.framework, item]))

assert.deepEqual(byFramework.get('fastify'), {
  framework: 'fastify',
  expected: 1,
  measured: 1,
  missing: 0,
  missingRoutes: [],
  coverage: 1,
})
assert.deepEqual(byFramework.get('fastify-ejs'), {
  framework: 'fastify-ejs',
  expected: 1,
  measured: 1,
  missing: 0,
  missingRoutes: [],
  coverage: 1,
})
assert.deepEqual(byFramework.get('reactor-withplugin'), {
  framework: 'reactor-withplugin',
  expected: 4,
  measured: 0,
  missing: 4,
  missingRoutes: [
    'api/users-list',
    'reactor-feature/core-feature-hooks',
    'reactor-feature/core-feature-jsonobj',
    'template-html/html-user-list',
  ],
  coverage: 0,
})
assert.deepEqual(byFramework.get('reactor-custom-noplugin'), {
  framework: 'reactor-custom-noplugin',
  expected: 3,
  measured: 3,
  missing: 0,
  missingRoutes: [],
  coverage: 1,
})
assert.deepEqual(byFramework.get('spidermonkey'), {
  framework: 'spidermonkey',
  expected: 2,
  measured: 2,
  missing: 0,
  missingRoutes: [],
  coverage: 1,
})

console.log('runtime-coverage-smoke ok')
