/**
 * Tests for server-reactor-stdlib/router
 */

import { describe, it, expect } from 'vitest'
import { createReactorCenter, executeWriterAsync, customWriter } from 'server-reactor'
import {
  Router, Route, Switch, Layout, Slot, Redirect, NotFound, Link,
  useParams, useLocation, useRouteMatch, useSearchParams,
  matchRoute, matchRoutes, buildQuery,
  BrowserRouter, Routes, Navigate, Outlet,
} from '../src/router.js'

function makeReq(path: string, query: Record<string, string> = {}) {
  return {
    type: 'request:http' as const, timestamp: Date.now(), source: 's',
    data: { method: 'GET', url: path, path, query, headers: {}, params: {} },
  }
}

// ── matchRoute ────────────────────────────────────────────────────────

describe('matchRoute', () => {
  it('exact match', () => {
    const m = matchRoute('/about', '/about')
    expect(m).toBeTruthy()
    expect(m!.isExact).toBe(true)
    expect(m!.params).toEqual({})
  })

  it('param extraction', () => {
    const m = matchRoute('/users/123', '/users/:id')
    expect(m).toBeTruthy()
    expect(m!.isExact).toBe(true)
    expect(m!.params).toEqual({ id: '123' })
  })

  it('multiple params', () => {
    const m = matchRoute('/users/5/posts/10', '/users/:uid/posts/:pid')
    expect(m).toBeTruthy()
    expect(m!.params).toEqual({ uid: '5', pid: '10' })
  })

  it('wildcard *', () => {
    const m = matchRoute('/files/readme', '/files/*')
    expect(m).toBeTruthy()
    expect(m!.isExact).toBe(true)
  })

  it('subtree glob >', () => {
    const m = matchRoute('/api/a/b/c', '/api/>')
    expect(m).toBeTruthy()
    expect(m!.isExact).toBe(true)
    expect(m!.remaining).toBe('/a/b/c')
  })

  it('no match', () => {
    expect(matchRoute('/about', '/home')).toBeNull()
    expect(matchRoute('/users', '/users/:id')).toBeNull()
  })

  it('partial match with remaining', () => {
    const m = matchRoute('/dashboard/users', '/dashboard')
    expect(m).toBeTruthy()
    expect(m!.isExact).toBe(false)
    expect(m!.remaining).toBe('/users')
  })

  it('root path', () => {
    const m = matchRoute('/', '/')
    expect(m).toBeTruthy()
    expect(m!.isExact).toBe(true)
  })

  it('URL-decoded params', () => {
    const m = matchRoute('/files/hello%20world', '/files/:name')
    expect(m).toBeTruthy()
    expect(m!.params.name).toBe('hello world')
  })
})

// ── matchRoutes ───────────────────────────────────────────────────────

describe('matchRoutes', () => {
  it('returns first match', () => {
    const m = matchRoutes('/users/5', ['/about', '/users/:id', '/users/:name'])
    expect(m!.params).toEqual({ id: '5' })
  })

  it('exactOnly skips partials', () => {
    expect(matchRoutes('/dashboard/x', ['/dashboard'], true)).toBeNull()
    expect(matchRoutes('/dashboard', ['/dashboard'], true)).toBeTruthy()
  })

  it('no match returns null', () => {
    expect(matchRoutes('/xyz', ['/a', '/b'])).toBeNull()
  })
})

// ── Route component ───────────────────────────────────────────────────

describe('Route component', () => {
  it('renders on match', async () => {
    const center = createReactorCenter('route-test1')
    center.register(['request:http'], () => (
      <Router><Route path="/hello" component={() => <div>matched</div>} /></Router>
    ))
    const [w] = await center.dispatch(makeReq('/hello'))
    const r = await executeWriterAsync(w, {})
    expect(r.html).toContain('matched')
  })

  it('returns null on no match', async () => {
    const center = createReactorCenter('route-test2')
    center.register(['request:http'], () => (
      <Router><Route path="/hello" component={() => <div>matched</div>} /></Router>
    ))
    const [w] = await center.dispatch(makeReq('/other'))
    const r = await executeWriterAsync(w, {})
    expect(r.html).toBe('')
  })

  it('extracts params via useParams hook', async () => {
    const center = createReactorCenter('route-test3')
    const UserPage = () => {
      const p = useParams()
      return <div>{`user-${p.id}`}</div>
    }
    center.register(['request:http'], () => (
      <Router><Route path="/users/:id" component={UserPage} /></Router>
    ))
    const [w] = await center.dispatch(makeReq('/users/42'))
    const r = await executeWriterAsync(w, {})
    expect(r.html).toContain('user-42')
  })

  it('direct mode keeps nearest router state through deferred route providers', async () => {
    const center = createReactorCenter('route-direct-deferred-provider')
    center.registerSync(['request:http'], () => (
      <Router>
        <Route path="/grid" exact>
          {() => (
            <Router>
              <Route path="/grid" exact>
                {({ location }: any) => customWriter(
                  (children, ctx, write) => `<section>${write(children[0], ctx)}</section>`,
                  [location.path],
                  false,
                )}
              </Route>
            </Router>
          )}
        </Route>
      </Router>
    ), { mode: 'direct' })

    const event = makeReq('/grid', { page: '2' })
    const [w] = center.dispatchSync(event)
    const r = await executeWriterAsync(w, { request: event.data, response: { headers: {} } })

    expect(r.html).toBe('<section>/grid</section>')
  })

  it('passes params as component props', async () => {
    const center = createReactorCenter('route-test4')
    const UserPage = ({ id }: { id: string }) => <div>{`uid-${id}`}</div>
    center.register(['request:http'], () => (
      <Router><Route path="/users/:id" component={UserPage} /></Router>
    ))
    const [w] = await center.dispatch(makeReq('/users/99'))
    const r = await executeWriterAsync(w, {})
    expect(r.html).toContain('uid-99')
  })

  it('supports render-function children with route props', async () => {
    const center = createReactorCenter('route-test-render-child')
    center.register(['request:http'], () => (
      <Router>
        <Route path="/org/:org/users/:id">
          {({ org, id }: { org: string; id: string }) => <div>{`${org}-${id}`}</div>}
        </Route>
      </Router>
    ))
    const [w] = await center.dispatch(makeReq('/org/core/users/42'))
    const r = await executeWriterAsync(w, {})
    expect(r.html).toContain('core-42')
  })

  it('supports direct single and multiple child nodes', async () => {
    const center = createReactorCenter('route-test-direct-children')
    center.register(['request:http'], () => (
      <Router>
        <Route path="/multi">
          <span>first</span>
          <span>second</span>
        </Route>
      </Router>
    ))
    const [w] = await center.dispatch(makeReq('/multi'))
    const r = await executeWriterAsync(w, {})
    expect(r.html).toContain('first')
    expect(r.html).toContain('second')
  })

  it('exact prop rejects partial matches', async () => {
    const center = createReactorCenter('route-test5')
    center.register(['request:http'], () => (
      <Router><Route path="/a" exact component={() => <div>A</div>} /></Router>
    ))
    const [w] = await center.dispatch(makeReq('/a/b'))
    const r = await executeWriterAsync(w, {})
    expect(r.html).toBe('')
  })

  it('matches partial without exact', async () => {
    const center = createReactorCenter('route-test6')
    center.register(['request:http'], () => (
      <Router><Route path="/a" component={() => <div>A</div>} /></Router>
    ))
    const [w] = await center.dispatch(makeReq('/a/b'))
    const r = await executeWriterAsync(w, {})
    expect(r.html).toContain('A')
  })
})

// ── Switch component ─────────────────────────────────────────────────

describe('Switch component', () => {
  it('renders first matching route', async () => {
    const center = createReactorCenter('switch-test1')
    center.register(['request:http'], () => (
      <Router>
        <Switch routes={[
          { path: '/a', component: () => <div>A</div> },
          { path: '/b', component: () => <div>B</div> },
        ]} />
      </Router>
    ))
    const [w] = await center.dispatch(makeReq('/b'))
    const r = await executeWriterAsync(w, {})
    expect(r.html).toContain('B')
    expect(r.html).not.toContain('A')
  })

  it('returns null when nothing matches', async () => {
    const center = createReactorCenter('switch-test2')
    center.register(['request:http'], () => (
      <Router>
        <Switch routes={[
          { path: '/a', component: () => <div>A</div> },
        ]} />
      </Router>
    ))
    const [w] = await center.dispatch(makeReq('/z'))
    const r = await executeWriterAsync(w, {})
    expect(r.html).toBe('')
  })

  it('renders fallback when no route matches', async () => {
    const center = createReactorCenter('switch-test3')
    center.register(['request:http'], () => (
      <Router>
        <Switch
          routes={[{ path: '/a', component: () => <div>A</div> }]}
          fallback={() => <div>not found</div>}
        />
      </Router>
    ))
    const [w] = await center.dispatch(makeReq('/z'))
    const r = await executeWriterAsync(w, {})
    expect(r.html).toContain('not found')
  })

  it('passes params to matched component', async () => {
    const center = createReactorCenter('switch-test4')
    center.register(['request:http'], () => (
      <Router>
        <Switch routes={[
          { path: '/items/:id', component: ({ id }: any) => <div>{`item-${id}`}</div> },
        ]} />
      </Router>
    ))
    const [w] = await center.dispatch(makeReq('/items/7'))
    const r = await executeWriterAsync(w, {})
    expect(r.html).toContain('item-7')
  })
})

// ── useLocation ───────────────────────────────────────────────────────

describe('useLocation', () => {
  it('returns path and query', async () => {
    const center = createReactorCenter('loc-test')
    const LocComp = () => {
      const loc = useLocation()
      return <div>{`${loc.path}|${loc.search}`}</div>
    }
    center.register(['request:http'], () => (
      <Router><Route path="/**" component={LocComp} /></Router>
    ))
    const [w] = await center.dispatch(makeReq('/foo', { page: '1' }))
    const r = await executeWriterAsync(w, {})
    expect(r.html).toContain('/foo|')
    expect(r.html).toContain('page=1')
  })

  it('returns method', async () => {
    const center = createReactorCenter('loc-method')
    const MethodComp = () => {
      const loc = useLocation()
      return <div>{loc.method}</div>
    }
    center.register(['request:http'], () => (
      <Router><Route path="/**" component={MethodComp} /></Router>
    ))
    const [w] = await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: { method: 'POST', url: '/x', path: '/x', query: {}, headers: {}, params: {} },
    })
    const r = await executeWriterAsync(w, {})
    expect(r.html).toContain('POST')
  })
})

// ── useRouteMatch ─────────────────────────────────────────────────────

describe('useRouteMatch', () => {
  it('returns match info inside route', async () => {
    const center = createReactorCenter('match-test')
    const MatchComp = () => {
      const m = useRouteMatch()
      return <div>{m ? `${m.pattern}|exact:${m.isExact}` : 'no-match'}</div>
    }
    center.register(['request:http'], () => (
      <Router><Route path="/test" component={MatchComp} /></Router>
    ))
    const [w] = await center.dispatch(makeReq('/test'))
    const r = await executeWriterAsync(w, {})
    expect(r.html).toContain('/test|exact:true')
  })
})

// ── useSearchParams ──────────────────────────────────────────────────

describe('useSearchParams', () => {
  it('returns URLSearchParams', async () => {
    const center = createReactorCenter('sp-test')
    const SPComp = () => {
      const [sp] = useSearchParams()
      return <div>{`q=${sp.get('q')}`}</div>
    }
    center.register(['request:http'], () => (
      <Router><Route path="/**" component={SPComp} /></Router>
    ))
    const [w] = await center.dispatch(makeReq('/search', { q: 'hello' }))
    const r = await executeWriterAsync(w, {})
    expect(r.html).toContain('q=hello')
  })
})

// ── Redirect ─────────────────────────────────────────────────────────

describe('Redirect', () => {
  it('renders meta refresh', async () => {
    const center = createReactorCenter('redirect-test')
    center.register(['request:http'], () => <Redirect to="/login" />)
    const [w] = await center.dispatch(makeReq('/'))
    const r = await executeWriterAsync(w, {})
    expect(r.html).toContain('0;url=/login')
  })

  it('supports custom status code', async () => {
    const center = createReactorCenter('redirect-test2')
    center.register(['request:http'], () => <Redirect to="/new" status={301} />)
    const [w] = await center.dispatch(makeReq('/'))
    const r = await executeWriterAsync(w, {})
    expect(r.html).toContain('redirect:301 /new')
  })
})

// ── NotFound ─────────────────────────────────────────────────────────

describe('NotFound', () => {
  it('renders 404 message', async () => {
    const center = createReactorCenter('notfound-test')
    center.register(['request:http'], () => <NotFound />)
    const [w] = await center.dispatch(makeReq('/'))
    const r = await executeWriterAsync(w, {})
    expect(r.html).toContain('404')
  })

  it('renders custom children', async () => {
    const center = createReactorCenter('notfound-test2')
    center.register(['request:http'], () => <NotFound><div>custom 404</div></NotFound>)
    const [w] = await center.dispatch(makeReq('/'))
    const r = await executeWriterAsync(w, {})
    expect(r.html).toContain('custom 404')
  })
})

// ── Link ─────────────────────────────────────────────────────────────

describe('Link', () => {
  it('renders anchor tag', async () => {
    const center = createReactorCenter('link-test')
    center.register(['request:http'], () => <Link to="/about">About</Link>)
    const [w] = await center.dispatch(makeReq('/'))
    const r = await executeWriterAsync(w, {})
    expect(r.html).toContain('href="/about"')
    expect(r.html).toContain('About')
  })

  it('passes class prop', async () => {
    const center = createReactorCenter('link-test2')
    center.register(['request:http'], () => <Link to="/x" class="nav">X</Link>)
    const [w] = await center.dispatch(makeReq('/'))
    const r = await executeWriterAsync(w, {})
    expect(r.html).toContain('class="nav"')
  })
})

// ── Layout ───────────────────────────────────────────────────────────

describe('Layout', () => {
  it('renders layout with matched child slot', async () => {
    const center = createReactorCenter('layout-test1')
    const DashLayout = ({ slot }: any) => <div class="dash">{slot}</div>
    const Users = () => <span>users</span>
    const Settings = () => <span>settings</span>

    center.register(['request:http'], () => (
      <Router>
        <Layout path="/dashboard" component={DashLayout} routes={[
          { path: '/users', component: Users },
          { path: '/settings', component: Settings },
        ]} />
      </Router>
    ))
    const [w] = await center.dispatch(makeReq('/dashboard/users'))
    const r = await executeWriterAsync(w, {})
    expect(r.html).toContain('dash')
    expect(r.html).toContain('users')
  })

  it('returns null when layout path does not match', async () => {
    const center = createReactorCenter('layout-test2')
    const DashLayout = ({ slot }: any) => <div>{slot}</div>
    center.register(['request:http'], () => (
      <Router>
        <Layout path="/dashboard" component={DashLayout} routes={[]} />
      </Router>
    ))
    const [w] = await center.dispatch(makeReq('/other'))
    const r = await executeWriterAsync(w, {})
    expect(r.html).toBe('')
  })
})

// ── Compat aliases ───────────────────────────────────────────────────

describe('React Router compat aliases', () => {
  it('BrowserRouter = Router', () => expect(BrowserRouter).toBe(Router))
  it('Routes = Switch', () => expect(Routes).toBe(Switch))
  it('Navigate = Redirect', () => expect(Navigate).toBe(Redirect))
  it('Outlet = Slot', () => expect(Outlet).toBe(Slot))
  it('Slot exists', () => expect(Slot).toBeTruthy())
})

// ── buildQuery ──────────────────────────────────────────────────────

describe('buildQuery', () => {
  it('merges new param into empty current', () => {
    expect(buildQuery({}, { page: 2 })).toBe('?page=2')
  })

  it('preserves existing params', () => {
    const qs = buildQuery({ status: 'published', search: 'hello' }, { page: 2 })
    expect(qs).toContain('page=2')
    expect(qs).toContain('search=hello')
    expect(qs).toContain('status=published')
  })

  it('overrides existing param', () => {
    expect(buildQuery({ page: '1' }, { page: 3 })).toBe('?page=3')
  })

  it('removes param with undefined value', () => {
    expect(buildQuery({ status: 'published', page: '1' }, { status: undefined })).toBe('?page=1')
  })

  it('returns empty string when no params', () => {
    expect(buildQuery({}, {})).toBe('')
  })

  it('handles number values', () => {
    expect(buildQuery({}, { page: 5 })).toBe('?page=5')
  })

  it('removes param with empty string value', () => {
    expect(buildQuery({ search: 'hello' }, { search: '' })).toBe('')
  })

  it('handles array values from query string', () => {
    const qs = buildQuery({ tag: ['a', 'b'] }, { page: 1 })
    expect(qs).toContain('tag=a')
    expect(qs).toContain('page=1')
  })
})
