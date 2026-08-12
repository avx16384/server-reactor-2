/**
 * server-reactor-stdlib/router — server-side routing components and hooks.
 *
 * Primary API:
 *   <Router>      — top-level, reads request path
 *   <Route>       — pattern matching with :param extraction
 *   <Switch>      — first-match-only via routes prop
 *   <Layout>      — nested route with outlet
 *   <Slot />      — renders child route inside layout
 *   <Redirect>    — HTTP redirect
 *   <NotFound>    — 404 fallback
 *   <Link>        — anchor tag
 *
 * Hooks: useParams, useLocation, useSearchParams, useRouteMatch, useNavigate
 *
 * React Router compat: BrowserRouter→Router, Routes→Switch, Navigate→Redirect, Outlet→Slot
 */

import {
  useRequest, useRef, useMemo, useValue, useInjected, globMatch, type WriterNode,
} from 'server-reactor'

// ── Route Pattern Matching ────────────────────────────────────────────

export interface RouteMatch {
  pattern: string
  isExact: boolean
  params: Record<string, string>
  remaining: string
}

/** Match a path against a route pattern with :param extraction. */
export function matchRoute(path: string, pattern: string): RouteMatch | null {
  const normPath = path === '/' ? '/' : path.replace(/\/+$/, '')
  const normPat = pattern === '/' ? '/' : pattern.replace(/\/+$/, '')
  if (normPath === normPat) return { pattern, isExact: true, params: {}, remaining: '' }

  const pathParts = normPath.split('/').filter(Boolean)
  const patParts = normPat.split('/').filter(Boolean)
  const params: Record<string, string> = {}
  let pp = 0

  for (let i = 0; i < patParts.length; i++) {
    const seg = patParts[i]
    if (seg === '>' || seg === '**') {
      return { pattern, isExact: true, params, remaining: '/' + pathParts.slice(pp).join('/') }
    }
    if (seg === '*') {
      if (pp >= pathParts.length) return null
      pp++; continue
    }
    if (seg.startsWith(':')) {
      if (pp >= pathParts.length) return null
      params[seg.slice(1)] = decodeURIComponent(pathParts[pp])
      pp++; continue
    }
    if (pp >= pathParts.length || pathParts[pp] !== seg) return null
    pp++
  }

  const isExact = pp === pathParts.length
  return { pattern, isExact, params, remaining: isExact ? '' : '/' + pathParts.slice(pp).join('/') }
}

/** Match a path against multiple patterns, return first match. */
export function matchRoutes(path: string, patterns: string[], exactOnly = false): RouteMatch | null {
  for (const p of patterns) {
    const m = matchRoute(path, p)
    if (m && (m.isExact || !exactOnly)) return m
  }
  return null
}

// ── Module-level Router State ─────────────────────────────────────────
// Like setCurrentContext, we use a module-level store so hooks can read
// params immediately without waiting for provider resolution.

const ROUTER_PROVIDER_CLASS = 'router-state'
let _routerState: RouterState | null = null

interface RouterState {
  location: RouterLocation
  params: Record<string, string>
  match: RouteMatchInfo | null
  basePath: string
}

function _setRouterState(s: RouterState | null): void {
  _routerState = s
}

function _getRouterState(): RouterState | null {
  return _routerState
}

function _useRouterState(): RouterState | null {
  const current = _getRouterState()
  if (current) return current
  const injected = useInjected({ class: ROUTER_PROVIDER_CLASS }) as RouterState | RouterState[] | undefined
  if (Array.isArray(injected)) return injected[injected.length - 1] ?? null
  return injected ?? null
}

// ── Router Context Types ──────────────────────────────────────────────

export interface RouterLocation {
  path: string
  query: Record<string, string>
  search: string
  url: string
  params: Record<string, string>
  method: string
}

export interface RouteMatchInfo {
  pattern: string
  isExact: boolean
  params: Record<string, string>
  remaining: string
  location: RouterLocation
}

// ── Router Hooks ──────────────────────────────────────────────────────

/** Access the current router location. */
export function useLocation(): RouterLocation {
  const state = _useRouterState()
  if (state) return state.location
  const req = useRequest()
  const qs = new URLSearchParams(req.query as any).toString()
  return {
    path: req.path, query: req.query as Record<string, string>,
    search: qs ? `?${qs}` : '', url: req.path + (qs ? `?${qs}` : ''),
    params: {}, method: req.method,
  }
}

/** Access extracted route params. E.g. /users/:id → { id: "123" } */
export function useParams(): Record<string, string> {
  const state = _useRouterState()
  return state ? { ...state.params } : {}
}

/** Access URL search params. Setter is noop on server. */
export function useSearchParams(): [URLSearchParams, (p: URLSearchParams) => void] {
  const loc = useLocation()
  return [new URLSearchParams(loc.search), () => {}]
}

/** Access the current route match info. */
export function useRouteMatch(): RouteMatchInfo | null {
  const state = _useRouterState()
  return state?.match ?? null
}

/** Navigate hook — noop on server (no client-side navigation). */
export function useNavigate(): (to: string, opts?: { replace?: boolean }) => void {
  return () => {}
}

// ── Helper: build location from request ───────────────────────────────

function _buildLocation(req: any, extraParams?: Record<string, string>): RouterLocation {
  const qs = new URLSearchParams(req.query as any).toString()
  return {
    path: req.path, query: req.query as Record<string, string>,
    search: qs ? `?${qs}` : '', url: req.path + (qs ? `?${qs}` : ''),
    params: extraParams || {}, method: req.method,
  }
}

// ── Router Component ──────────────────────────────────────────────────

/**
 * <Router> — top-level router. Reads the request path, sets module-level
 * router state so all descendant hooks work correctly.
 */
export function Router({ children }: { children?: any }): WriterNode {
  const req = useRequest()
  const location = _buildLocation(req)
  const routerState = { location, params: {}, match: null, basePath: '' }
  const saved = _getRouterState()
  _setRouterState(routerState)
  try {
    return (
      <provider class={ROUTER_PROVIDER_CLASS} value={routerState}>
        <seq>{children}</seq>
      </provider>
    )
  } finally {
    _setRouterState(saved)
  }
}

// ── Route Component ───────────────────────────────────────────────────

export interface RouteProps {
  /** Route pattern: "/users/:id", "/api/*", "/docs/>" */
  path: string
  /** Component to render on match */
  component?: (props: any) => WriterNode
  /** Inline children or render function (rendered on match) */
  children?: any
  /** Only match exact paths (no remaining) */
  exact?: boolean
  /** Register as island — component is also independently addressable via its own URL */
  island?: boolean
}

function renderRouteContent(children: any, props: any): any {
  if (typeof children === 'function') return children(props)
  if (Array.isArray(children) && children.length === 1 && typeof children[0] === 'function') {
    return children[0](props)
  }
  if (Array.isArray(children) && children.length === 1) return children[0]
  if (Array.isArray(children)) return <seq>{children}</seq>
  return children
}

/**
 * <Route path="/users/:id" component={UserPage} />
 * <Route path="/about">{<AboutPage />}</Route>
 * <Route path="/users/:id">{({ id }) => <UserPage id={id} />}</Route>
 *
 * Matches the request path against the pattern, extracts params,
 * and renders the component/children if matched.
 */
export function Route({ path, component, children, exact, island }: RouteProps): WriterNode {
  const state = _useRouterState()
  const loc = state?.location ?? useLocation()
  const parentParams = state?.params ?? {}
  const basePath = state?.basePath ?? ''

  const fullPath = basePath + (path.startsWith('/') ? path : '/' + path)
  const m = matchRoute(loc.path, fullPath)

  if (!m) return null
  if (exact && !m.isExact) return null

  const mergedParams = { ...parentParams, ...m.params }
  const newLocation = { ...loc, params: mergedParams }
  const matchInfo: RouteMatchInfo = {
    pattern: m.pattern, isExact: m.isExact, params: mergedParams,
    remaining: m.remaining, location: newLocation,
  }

  const saved = _getRouterState()
  const routeState = {
    location: newLocation, params: mergedParams,
    match: matchInfo, basePath: fullPath,
  }
  _setRouterState(routeState)
  try {
    const routeProps = { ...mergedParams, match: matchInfo, location: newLocation }
    let content = component
      ? component(routeProps)
      : renderRouteContent(children, routeProps)

    // If island=true, register the route content as an independently addressable responder
    if (island && content) {
      content = <island path={fullPath}>{content}</island>
    }

    return (
      <provider class={ROUTER_PROVIDER_CLASS} value={routeState}>
        {content}
      </provider>
    )
  } finally {
    _setRouterState(saved)
  }
}

// ── Switch Component ──────────────────────────────────────────────────

/** Route definition for <Switch routes={[...]}> */
export interface RouteDefinition {
  /** Route pattern */
  path: string
  /** Component to render on match — receives params as props */
  component: (props: any) => WriterNode
  /** Only match exact paths */
  exact?: boolean
  /** Register as island — component is also independently addressable via its own URL */
  island?: boolean
}

/**
 * <Switch routes={[
 *   { path: '/users/:id', component: UserPage },
 *   { path: '/about', component: AboutPage },
 * ]} />
 *
 * Renders the FIRST matching route. Uses routes prop (array) instead of
 * JSX children so we can match before evaluating components.
 */
export function Switch({ routes, fallback }: {
  routes: RouteDefinition[]
  /** Fallback component when no route matches */
  fallback?: (props: any) => WriterNode
}): WriterNode {
  const state = _useRouterState()
  const loc = state?.location ?? useLocation()
  const parentParams = state?.params ?? {}
  const basePath = state?.basePath ?? ''

  for (const route of routes) {
    const fullPath = basePath + (route.path.startsWith('/') ? route.path : '/' + route.path)
    const m = matchRoute(loc.path, fullPath)
    if (!m) continue
    if (route.exact && !m.isExact) continue

    const mergedParams = { ...parentParams, ...m.params }
    const newLocation = { ...loc, params: mergedParams }
    const matchInfo: RouteMatchInfo = {
      pattern: m.pattern, isExact: m.isExact, params: mergedParams,
      remaining: m.remaining, location: newLocation,
    }

    const saved = _getRouterState()
    const routeState = {
      location: newLocation, params: mergedParams,
      match: matchInfo, basePath: fullPath,
    }
    _setRouterState(routeState)
    try {
      let content = route.component({ ...mergedParams, match: matchInfo, location: newLocation })

      // If island=true, register the route content as an independently addressable responder
      if (route.island && content) {
        content = <island path={fullPath}>{content}</island>
      }

      return (
        <provider class={ROUTER_PROVIDER_CLASS} value={routeState}>
          {content}
        </provider>
      )
    } finally {
      _setRouterState(saved)
    }
  }

  if (fallback) {
    const saved = _getRouterState()
    const fallbackState = { location: loc, params: parentParams, match: null, basePath }
    _setRouterState(fallbackState)
    try {
      return (
        <provider class={ROUTER_PROVIDER_CLASS} value={fallbackState}>
          {fallback({ location: loc })}
        </provider>
      )
    } finally {
      _setRouterState(saved)
    }
  }
  return null
}

// ── Layout + Slot (Nested Routes) ─────────────────────────────────────

export interface LayoutProps {
  /** Route pattern for this layout */
  path: string
  /** Layout component — receives params + slot (child route content) */
  component?: (props: any & { slot: WriterNode }) => WriterNode
  /** Child route definitions */
  routes?: RouteDefinition[]
  /** Children (alternative to routes prop) */
  children?: any
  /** Wrap slot content in a Partial boundary for partial refresh */
  partial?: boolean
}

/**
 * <Layout path="/dashboard" component={DashboardLayout}
 *   routes={[
 *     { path: '/dashboard/users', component: Users },
 *     { path: '/dashboard/settings', component: Settings },
 *   ]}
 * />
 *
 * The layout component renders shared chrome (nav, sidebar) and
 * receives a `slot` prop for the matched child route content.
 */
export function Layout({ path, component, routes, children, partial }: LayoutProps): WriterNode {
  const state = _useRouterState()
  const loc = state?.location ?? useLocation()
  const parentParams = state?.params ?? {}
  const parentBase = state?.basePath ?? ''

  const fullPath = parentBase + (path.startsWith('/') ? path : '/' + path)
  const m = matchRoute(loc.path, fullPath)
  if (!m) return null

  const mergedParams = { ...parentParams, ...m.params }
  const newLocation = { ...loc, params: mergedParams }
  const matchInfo: RouteMatchInfo = {
    pattern: m.pattern, isExact: m.isExact, params: mergedParams,
    remaining: m.remaining, location: newLocation,
  }

  // Find matching child route for the slot
  let slot = _matchChildRoute(loc.path, routes || [], mergedParams, fullPath, newLocation)

  // If partial=true, wrap slot content in a Partial boundary
  if (partial && slot) {
    slot = <island path={fullPath + '/__slot'} partial>{slot}</island>
  }

  const saved = _getRouterState()
  const layoutState = {
    location: newLocation, params: mergedParams,
    match: matchInfo, basePath: fullPath,
  }
  _setRouterState(layoutState)
  try {
    const content = component
      ? component({ ...mergedParams, match: matchInfo, location: newLocation, slot })
      : slot
    if (component) {
      return (
        <provider class={ROUTER_PROVIDER_CLASS} value={layoutState}>
          {content}
        </provider>
      )
    }
    return (
      <provider class={ROUTER_PROVIDER_CLASS} value={layoutState}>
        {content}
      </provider>
    )
  } finally {
    _setRouterState(saved)
  }
}

/** Match a child route and return its rendered content */
function _matchChildRoute(
  requestPath: string, routes: RouteDefinition[],
  parentParams: Record<string, string>, basePath: string, location: RouterLocation,
): WriterNode {
  for (const route of routes) {
    const childPath = basePath + (route.path.startsWith('/') ? route.path : '/' + route.path)
    const m = matchRoute(requestPath, childPath)
    if (!m) continue
    if (route.exact && !m.isExact) continue

    const mergedParams = { ...parentParams, ...m.params }
    const newLocation = { ...location, params: mergedParams }
    const matchInfo: RouteMatchInfo = {
      pattern: m.pattern, isExact: m.isExact, params: mergedParams,
      remaining: m.remaining, location: newLocation,
    }

    const saved = _getRouterState()
    const childState = {
      location: newLocation, params: mergedParams,
      match: matchInfo, basePath: childPath,
    }
    _setRouterState(childState)
    try {
      return (
        <provider class={ROUTER_PROVIDER_CLASS} value={childState}>
          <seq>{route.component({ ...mergedParams, match: matchInfo, location: newLocation })}</seq>
        </provider>
      )
    } finally {
      _setRouterState(saved)
    }
  }
  return null
}

/**
 * <Slot /> — placeholder for the matched child route inside a Layout.
 * The Layout component already passes `slot` as a prop, so just use
 * the `slot` prop in your layout component function.
 */
export function Slot(_props?: any): WriterNode {
  // Slot is a semantic marker — Layout passes slot as a prop
  return null
}

// ── Redirect Component ────────────────────────────────────────────────

export interface RedirectProps {
  /** Target URL or path */
  to: string
  /** HTTP status code (default: 302) */
  status?: number
}

/** <Redirect to="/login" /> — HTTP redirect via meta refresh */
export function Redirect({ to, status }: RedirectProps): WriterNode {
  const code = status ?? 302
  return (
    <seq>
      <text content={`<!-- redirect:${code} ${to} -->`} />
      <htmlele tag="html" props={{}}>
        <htmlele tag="head" props={{}}>
          <htmlele tag="meta" props={{ "http-equiv": "refresh", content: `0;url=${to}` }} />
        </htmlele>
      </htmlele>
    </seq>
  )
}

// ── NotFound Component ────────────────────────────────────────────────

/** <NotFound /> — 404 fallback. Customize by passing children. */
export function NotFound({ children }: { children?: any }): WriterNode {
  if (children) return <seq>{children}</seq>
  return (
    <htmlele tag="div" props={{ style: 'padding:2rem;text-align:center' }}>
      <htmlele tag="h1" props={{}}>404 — Not Found</htmlele>
    </htmlele>
  )
}

// ── Link Component ────────────────────────────────────────────────────

export interface LinkProps {
  /** Target URL */
  to: string
  /** CSS class */
  class?: string
  /** Children (link text) */
  children?: any
  /** Additional HTML attributes */
  [key: string]: any
}

/** <Link to="/about">About</Link> — server-rendered anchor tag */
export function Link({ to, class: cls, children, ...rest }: LinkProps): WriterNode {
  const props: Record<string, any> = { href: to, ...rest }
  if (cls) props.class = cls
  return <a {...props}>{children}</a>
}

// ── Query Builder ──────────────────────────────────────────────────────

/**
 * Build a query string that merges new params into the current query.
 *
 * Preserves all existing query params and overrides only the ones specified.
 * Returns a full query string with leading `?`, or empty string if no params.
 *
 * ```tsx
 * const req = useRequest()
 * // Current URL: /admin/articles?status=published&search=hello
 * <a href={buildQuery(req.query, { page: 2 })}>Next</a>
 * // → /admin/articles?status=published&search=hello&page=2
 * ```
 */
export function buildQuery(
  current: Record<string, string | string[] | undefined>,
  updates: Record<string, string | number | undefined>,
): string {
  const merged: Record<string, string> = {}
  // Preserve existing params
  for (const [k, v] of Object.entries(current)) {
    if (v !== undefined && v !== '') merged[k] = Array.isArray(v) ? v[0] : v
  }
  // Apply updates (remove keys with undefined value)
  for (const [k, v] of Object.entries(updates)) {
    if (v === undefined || v === '') {
      delete merged[k]
    } else {
      merged[k] = String(v)
    }
  }
  const qs = new URLSearchParams(merged).toString()
  return qs ? `?${qs}` : ''
}

// ── React Router Compat Aliases ───────────────────────────────────────

/** BrowserRouter → Router (compat) */
export const BrowserRouter = Router

/** Routes → Switch (compat — React Router v6 naming) */
export const Routes = Switch

/** Navigate → Redirect (compat — React Router v6 naming) */
export const Navigate = Redirect

/** Outlet → Slot (compat — React Router v6 naming) */
export const Outlet = Slot
