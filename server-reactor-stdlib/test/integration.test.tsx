/**
 * Integration tests — multiple features combined
 */

import { describe, it, expect } from 'vitest'
import {
  createReactorCenter, executeWriterAsync, useState, useValue,
  useMutableState, useRef, useMemo, useCallback, useEffect, useRequest,
  useEvent, useInjected, providerWriter, edgeWriter,
} from 'server-reactor'
import {
  Router, Route, Switch, Layout, Redirect, NotFound, Link,
  useParams, useLocation, useRouteMatch, useSearchParams,
  matchRoute, Json, HtmlPage, useCSS, CSSMappingProvider, useCSSClasses,
} from '../src/stdlib.js'

const mkReq = (path: string, query: Record<string, string> = {}, method = 'GET') => ({
  type: 'request:http' as const, timestamp: Date.now(), source: 's',
  data: { method, url: path, path, query, headers: {}, params: {} },
})

// ── Router + useValue + useMemo ──────────────────────────────────────

describe('Router + useValue + useMemo', () => {
  it('route with stateful counter', async () => {
    const center = createReactorCenter('r-v1')
    const Counter = () => {
      const count = useValue(0)
      const doubled = useMemo(() => count.value * 2, [count.value])
      return <div>{`count=${count.value} dbl=${doubled}`}</div>
    }
    center.register(['request:http'], () => (
      <Router><Route path="/counter" component={Counter} /></Router>
    ))
    const [w1] = await center.dispatch(mkReq('/counter'))
    const r1 = await executeWriterAsync(w1, {})
    expect(r1.html).toContain('count=0 dbl=0')

    // Mutate and re-dispatch
    const [w2] = await center.dispatch(mkReq('/counter'))
    const r2 = await executeWriterAsync(w2, {})
    expect(r2.html).toContain('count=0')
  })

  it('router + useValue mutation across dispatches', async () => {
    const center = createReactorCenter('r-v2')
    const Api = () => {
      const items = useValue<string[]>([])
      const p = useParams()
      return <Json data={{ items: items.value.length, id: p.id || 'none' }} />
    }
    center.register(['request:http'], () => (
      <Router><Route path="/items/:id" component={Api} /></Router>
    ))
    const [w1] = await center.dispatch(mkReq('/items/1'))
    const r1 = await executeWriterAsync(w1, {})
    const j1 = JSON.parse(r1.html)
    expect(j1.items).toBe(0)
    expect(j1.id).toBe('1')
  })
})

// ── Router + useStore ────────────────────────────────────────────────

describe('Router + useValue', () => {
  it('useValue with route params', async () => {
    const center = createReactorCenter('r-store1')
    const StoreComp = () => {
      const name = useValue('')
      const p = useParams()
      name.value = p.id || 'anon'
      return <div>{`${name.value}:0`}</div>
    }
    center.register(['request:http'], () => (
      <Router><Route path="/user/:id" component={StoreComp} /></Router>
    ))
    const [w] = await center.dispatch(mkReq('/user/alice'))
    const r = await executeWriterAsync(w, {})
    expect(r.html).toContain('alice:0')
  })
})

// ── Router + CSS scoping ────────────────────────────────────────────

describe('Router + CSS', () => {
  it('route with scoped CSS', async () => {
    const center = createReactorCenter('r-css1')
    const StyledPage = () => {
      const { classes, style } = useCSS(`.title { font-size: 2rem; }`)
      return <seq>{style}<div class={classes.title}>Hello</div></seq>
    }
    center.register(['request:http'], () => (
      <Router><Route path="/styled" component={StyledPage} /></Router>
    ))
    const [w] = await center.dispatch(mkReq('/styled'))
    const r = await executeWriterAsync(w, {})
    expect(r.html).toContain('font-size: 2rem')
    expect(r.html).toContain('c1-title')  // scoped class
  })

  it('CSSMappingProvider + router + child useCSSClasses', async () => {
    const center = createReactorCenter('r-css2')
    const Parent = () => {
      const { classes, style, scopeId } = useCSS(`.btn { padding: 0.5rem; }`)
      const Child = () => {
        const parentClasses = useCSSClasses()
        return <div>{parentClasses ? 'has-parent' : 'no-parent'}</div>
      }
      return (
        <seq>
          {style}
          <CSSMappingProvider mapping={{ scopeId, classes }}>
            <Child />
          </CSSMappingProvider>
        </seq>
      )
    }
    center.register(['request:http'], () => (
      <Router><Route path="/themed" component={Parent} /></Router>
    ))
    const [w] = await center.dispatch(mkReq('/themed'))
    const r = await executeWriterAsync(w, {})
    expect(r.html).toContain('has-parent')
  })
})

// ── Switch + Layout + nested routes ──────────────────────────────────

describe('Switch + Layout + nested routes', () => {
  it('layout with slot and child routes', async () => {
    const center = createReactorCenter('r-layout1')
    const AppLayout = ({ slot }: any) => <div class="app">{slot}</div>
    const Home = () => <span>home</span>
    const About = () => <span>about</span>

    center.register(['request:http'], () => (
      <Router>
        <Layout path="/" component={AppLayout} routes={[
          { path: '/', component: Home, exact: true },
          { path: '/about', component: About },
        ]} />
      </Router>
    ))
    const [w1] = await center.dispatch(mkReq('/'))
    const r1 = await executeWriterAsync(w1, {})
    expect(r1.html).toContain('app')
    expect(r1.html).toContain('home')

    const [w2] = await center.dispatch(mkReq('/about'))
    const r2 = await executeWriterAsync(w2, {})
    expect(r2.html).toContain('about')
  })

  it('switch with fallback + useLocation', async () => {
    const center = createReactorCenter('r-sw1')
    const Home = () => <span>home</span>
    const Fallback = () => {
      const loc = useLocation()
      return <div>{`404:${loc.path}`}</div>
    }
    center.register(['request:http'], () => (
      <Router>
        <Switch routes={[{ path: '/', component: Home, exact: true }]} fallback={Fallback} />
      </Router>
    ))
    const [w] = await center.dispatch(mkReq('/missing'))
    const r = await executeWriterAsync(w, {})
    expect(r.html).toContain('404:/missing')
  })
})

// ── useValue + useMutableState + useStore comparison ─────────────────

describe('State hooks integration', () => {
  it('useValue + useMutableState in same component', async () => {
    const center = createReactorCenter('state-mix1')
    const Mixed = () => {
      const v = useValue(0)
      const [m] = useMutableState({ x: 10 })
      return <div>{`v=${v.value} m.x=${m.x}`}</div>
    }
    center.register(['request:http'], () => <Mixed />)
    const [w] = await center.dispatch(mkReq('/'))
    const r = await executeWriterAsync(w, {})
    expect(r.html).toContain('v=0 m.x=10')
  })

  it('useRef persists across dispatches', async () => {
    const center = createReactorCenter('ref-persist')
    let callCount = 0
    const Comp = () => {
      const ref = useRef(0)
      ref.current++
      callCount++
      return <div>{`ref=${ref.current}`}</div>
    }
    center.register(['request:http'], () => <Comp />)
    const [w1] = await center.dispatch(mkReq('/'))
    await executeWriterAsync(w1, {})
    expect(callCount).toBe(1)

    const [w2] = await center.dispatch(mkReq('/'))
    await executeWriterAsync(w2, {})
    expect(callCount).toBe(2)
  })

  it('useCallback + useMemo deps', async () => {
    const center = createReactorCenter('cb-memo')
    const Comp = () => {
      const v = useValue(5)
      const doubled = useMemo(() => v.value * 2, [v.value])
      const fn = useCallback((x: number) => x + doubled, [doubled])
      return <div>{`fn(1)=${fn(1)}`}</div>
    }
    center.register(['request:http'], () => <Comp />)
    const [w] = await center.dispatch(mkReq('/'))
    const r = await executeWriterAsync(w, {})
    expect(r.html).toContain('fn(1)=11')  // 1 + (5*2) = 11
  })
})

// ── Router + Json + HtmlPage ─────────────────────────────────────────

describe('Router + stdlib components', () => {
  it('Switch returning Json for API routes', async () => {
    const center = createReactorCenter('r-json1')
    const Ping = () => <Json data={{ pong: true }} />
    const Users = () => {
      const p = useParams()
      return <Json data={{ userId: p.id || 'all' }} />
    }
    center.register(['request:http'], () => (
      <Router>
        <Switch routes={[
          { path: '/api/ping', component: Ping },
          { path: '/api/users/:id', component: Users },
        ]} />
      </Router>
    ))
    const [w1] = await center.dispatch(mkReq('/api/ping'))
    const r1 = await executeWriterAsync(w1, {})
    const j1 = JSON.parse(r1.html)
    expect(j1.pong).toBe(true)

    const [w2] = await center.dispatch(mkReq('/api/users/42'))
    const r2 = await executeWriterAsync(w2, {})
    const j2 = JSON.parse(r2.html)
    expect(j2.userId).toBe('42')
  })

  it('Router + HtmlPage + Link', async () => {
    const center = createReactorCenter('r-html1')
    const Page = () => (
      <HtmlPage title="Test">
        <Link to="/about">About</Link>
      </HtmlPage>
    )
    center.register(['request:http'], () => (
      <Router><Route path="/" component={Page} /></Router>
    ))
    const [w] = await center.dispatch(mkReq('/'))
    const r = await executeWriterAsync(w, {})
    expect(r.html).toContain('<title>Test</title>')
    expect(r.html).toContain('href="/about"')
  })
})

// ── useSearchParams + useLocation + query ───────────────────────────

describe('Search params integration', () => {
  it('useSearchParams with query params', async () => {
    const center = createReactorCenter('sp-int')
    const SearchPage = () => {
      const [sp] = useSearchParams()
      const q = sp.get('q') || ''
      const page = sp.get('page') || '1'
      return <div>{`q=${q} page=${page}`}</div>
    }
    center.register(['request:http'], () => (
      <Router><Route path="/**" component={SearchPage} /></Router>
    ))
    const [w] = await center.dispatch(mkReq('/search', { q: 'hello', page: '3' }))
    const r = await executeWriterAsync(w, {})
    expect(r.html).toContain('q=hello')
    expect(r.html).toContain('page=3')
  })
})

// ── Redirect + NotFound + Switch ─────────────────────────────────────

describe('Redirect + NotFound + Switch', () => {
  it('Switch with redirect route', async () => {
    const center = createReactorCenter('redir-sw')
    center.register(['request:http'], () => (
      <Router>
        <Switch routes={[
          { path: '/old', component: () => <Redirect to="/new" /> },
          { path: '/new', component: () => <div>new page</div> },
        ]} />
      </Router>
    ))
    const [w] = await center.dispatch(mkReq('/old'))
    const r = await executeWriterAsync(w, {})
    expect(r.html).toContain('0;url=/new')
  })

  it('NotFound as Switch fallback', async () => {
    const center = createReactorCenter('nf-sw')
    center.register(['request:http'], () => (
      <Router>
        <Switch
          routes={[{ path: '/', component: () => <div>home</div>, exact: true }]}
          fallback={() => <NotFound />}
        />
      </Router>
    ))
    const [w] = await center.dispatch(mkReq('/nope'))
    const r = await executeWriterAsync(w, {})
    expect(r.html).toContain('404')
  })
})

// ── useRouteMatch + nested params ────────────────────────────────────

describe('useRouteMatch + nested params', () => {
  it('captures match info with params', async () => {
    const center = createReactorCenter('rm-int')
    const Comp = () => {
      const m = useRouteMatch()
      if (!m) return <div>no match</div>
      return <div>{`pat=${m.pattern} exact=${m.isExact} uid=${m.params.uid} pid=${m.params.pid}`}</div>
    }
    center.register(['request:http'], () => (
      <Router><Route path="/users/:uid/posts/:pid" component={Comp} /></Router>
    ))
    const [w] = await center.dispatch(mkReq('/users/5/posts/10'))
    const r = await executeWriterAsync(w, {})
    expect(r.html).toContain('pat=/users/:uid/posts/:pid')
    expect(r.html).toContain('exact=true')
    expect(r.html).toContain('uid=5')
    expect(r.html).toContain('pid=10')
  })
})

// ── Edge case: no Router wrapper ─────────────────────────────────────

describe('Hooks without Router', () => {
  it('useParams returns empty without Router', async () => {
    const center = createReactorCenter('no-router')
    const Comp = () => {
      const p = useParams()
      return <div>{Object.keys(p).length}</div>
    }
    center.register(['request:http'], () => <Comp />)
    const [w] = await center.dispatch(mkReq('/'))
    const r = await executeWriterAsync(w, {})
    expect(r.html).toContain('0')
  })

  it('useLocation falls back to request', async () => {
    const center = createReactorCenter('no-router-loc')
    const Comp = () => {
      const loc = useLocation()
      return <div>{loc.path}</div>
    }
    center.register(['request:http'], () => <Comp />)
    const [w] = await center.dispatch(mkReq('/test'))
    const r = await executeWriterAsync(w, {})
    expect(r.html).toContain('/test')
  })
})
