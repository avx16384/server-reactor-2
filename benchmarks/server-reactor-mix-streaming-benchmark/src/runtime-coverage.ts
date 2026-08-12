export type RuntimeCoverageResultRow = {
  framework: string
  category: string
  route: string
  requestsPerSec: number
  errors?: number
  timeouts?: number
  non2xx?: number
}

export type ExactRouteRuntimeRow = {
  category: string
  route: string
  rows: RuntimeCoverageResultRow[]
  byRuntime: Map<string, RuntimeCoverageResultRow>
  frameworks: Set<string>
  duplicateFrameworks: string[]
  best: RuntimeCoverageResultRow | null
}

export const SAME_ROUTE_RUNTIME_COLUMNS = [
  'fastify',
  'fastify-ejs',
  'fastify-mvc',
  'nunjucks',
  'reactor-noplugin',
  'reactor-withplugin',
  'reactor-custom-noplugin',
  'reactor-custom-withplugin',
  'spidermonkey',
]

export function strictRuntimeExpected(framework: string, category: string, route: string): boolean {
  const isApiComparable = category === 'api-micro'
    || category === 'api'
    || category === 'api-state'
    || category === 'api-complex-endpoint'
    || category === 'mixed'
  const isTemplateComparable = category.startsWith('template-')
    || category === 'datagrid-mutation'
    || category === 'datagrid-mixed'
  if (framework === 'fastify') {
    return isApiComparable
  }
  if (framework === 'fastify-ejs' || framework === 'fastify-mvc' || framework === 'nunjucks') {
    return isTemplateComparable
  }
  if (framework === 'reactor-custom-noplugin' || framework === 'reactor-custom-withplugin') {
    return category !== 'reactor-feature'
      || route === 'core-feature-html-template'
      || route === 'core-feature-jsonobj'
      || route === 'core-feature-multipart'
      || route === 'core-feature-download'
  }
  if (framework === 'spidermonkey') {
    return category !== 'reactor-feature'
  }
  return true
}

export function exactRouteRuntimeRows(reportOrRows: { results?: RuntimeCoverageResultRow[] } | RuntimeCoverageResultRow[]): ExactRouteRuntimeRow[] {
  const results = Array.isArray(reportOrRows) ? reportOrRows : reportOrRows.results || []
  const groups = new Map<string, RuntimeCoverageResultRow[]>()
  for (const row of results) {
    const key = `${row.category}::${row.route}`
    const list = groups.get(key) || []
    list.push(row)
    groups.set(key, list)
  }
  return [...groups.entries()]
    .map(([key, rows]) => {
      const [category, route] = key.split('::')
      const sortedRows = rows.slice().sort((a, b) => b.requestsPerSec - a.requestsPerSec)
      const frameworkCounts = new Map<string, number>()
      for (const row of rows) {
        frameworkCounts.set(row.framework, (frameworkCounts.get(row.framework) || 0) + 1)
      }
      return {
        category,
        route,
        rows,
        byRuntime: new Map(rows.map(row => [row.framework, row])),
        frameworks: new Set(rows.map(row => row.framework)),
        duplicateFrameworks: [...frameworkCounts.entries()].filter(([, count]) => count > 1).map(([framework]) => framework),
        best: sortedRows[0] || null,
      }
    })
    .sort((a, b) => a.category.localeCompare(b.category) || a.route.localeCompare(b.route))
}

export function sameRouteRuntimeCoverage(reportOrRows: { results?: RuntimeCoverageResultRow[] } | RuntimeCoverageResultRow[]) {
  const rows = exactRouteRuntimeRows(reportOrRows)
  return SAME_ROUTE_RUNTIME_COLUMNS.map(framework => {
    const expectedRows = rows.filter(row => strictRuntimeExpected(framework, row.category, row.route))
    const missingRoutes = expectedRows
      .filter(row => !row.frameworks.has(framework))
      .map(row => `${row.category}/${row.route}`)
    const measured = expectedRows.length - missingRoutes.length
    const expected = expectedRows.length
    return {
      framework,
      expected,
      measured,
      missing: missingRoutes.length,
      missingRoutes,
      coverage: expected > 0 ? measured / expected : 1,
    }
  })
}

export function unhealthyRuntimeRows(reportOrRows: { results?: RuntimeCoverageResultRow[] } | RuntimeCoverageResultRow[]) {
  const rows = Array.isArray(reportOrRows) ? reportOrRows : reportOrRows.results || []
  return rows
    .filter(row => (row.errors || 0) !== 0 || (row.timeouts || 0) !== 0 || (row.non2xx || 0) !== 0)
    .map(row => ({
      framework: row.framework,
      category: row.category,
      route: row.route,
      errors: row.errors || 0,
      timeouts: row.timeouts || 0,
      non2xx: row.non2xx || 0,
    }))
}
