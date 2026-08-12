/**
 * reactor-mix-cms — Entry point.
 *
 * Architecture (correct paradigm — no bypass):
 *   - API routes:  register(..., { mode: 'direct' }) full writer runtime without patch/cache
 *   - Admin pages: registerSync + useAction/onClick + Partial
 *   - Public pages: registerSync + Router/Switch
 *   - Auth:        JWTSessionSplitter + RequireAuth
 *   - Server:      createHttpServer (handles /__rc/ + /__island/ automatically)
 *   - CSS:         useCSS (scoped)
 *   - Mutations:   useAction + onClick (NOT form POST!)
 *
 * Run: npm run dev
 */

import {
  createReactorCenter,
  useRequest,
  useServerFunction,
  type WriterNode,
} from 'server-reactor'
import { getSidecarScript, getClientFnScriptHtml } from 'server-reactor-light-client'
import { useClientFunction } from 'server-reactor-mix-html-streaming'
import { Router, Switch, NotFound, useParams } from 'server-reactor-stdlib/router'
import { useCSS } from 'server-reactor-stdlib'
import { createHttpServer } from 'server-reactor-stdlib/http-adapter'
import { RequireAuth, type JWTConfig } from 'server-reactor-auth-stdlib'
import { handleApi, db, hashPassword, syncSignJWT } from './api.js'
import { AdminLayout, AdminDashboard, ArticleTable, ArticleEditor, CategoryManager, TagManager } from './admin.js'
import { PublicLayout, HomePage, ArticlePage, CategoryPage, TagPage } from './public.js'

// ── Login fallback page (shown when RequireAuth blocks) ───────────────

function LoginPage(): WriterNode {
  const { classes: cls, style } = useCSS(`.login-wrap{display:flex;align-items:center;justify-content:center;min-height:100vh;background:#f5f7fa}
.login-card{background:#fff;padding:2rem;border-radius:12px;box-shadow:0 2px 12px rgba(0,0,0,.08);width:360px}
.login-card h2{margin:0 0 1.5rem;font-size:1.25rem;color:#333}
.login-card input{width:100%;padding:.5rem .75rem;border:1px solid #ddd;border-radius:6px;font-size:.9rem;margin-bottom:1rem;box-sizing:border-box}
.login-card button{width:100%;padding:.6rem;background:#667eea;color:#fff;border:none;border-radius:6px;font-size:.9rem;cursor:pointer}
.login-card button:hover{background:#5a6fd6}
.login-error{color:#dc3545;font-size:.85rem;margin-bottom:.75rem;display:none}`)

  // Server function for login
  const login = useServerFunction(async (data: any) => {
    const { username, password } = data || {}
    const user = db.getUserByUsername(username)
    if (!user || user.password !== hashPassword(password))
      return { error: 'Invalid credentials' }
    const token = syncSignJWT({ sub: user.id, role: user.role, username: user.username }, '7d')
    return { ok: true, token }
  })

  // Client function: gather credentials and call server
  const handleLogin = useClientFunction(async () => {
    const u = (document.getElementById('login-user') as HTMLInputElement).value
    const p = (document.getElementById('login-pass') as HTMLInputElement).value
    const e = document.getElementById('login-error')!
    const b = document.getElementById('login-btn')! as HTMLButtonElement
    b.disabled = true; b.textContent = 'Logging in...'; e.style.display = 'none'
    try {
      const result = await __deps.login({ username: u, password: p })
      if (result.ok && result.token) {
        document.cookie = 'token=' + result.token + ';path=/'
        location.reload()
      } else {
        e.textContent = result.error || 'Login failed'
        e.style.display = 'block'
        b.disabled = false; b.textContent = 'Login'
      }
    } catch (err) {
      e.textContent = 'Network error'
      e.style.display = 'block'
      b.disabled = false; b.textContent = 'Login'
    }
  }, { login })

  return <div class={cls['login-wrap']}><div class={cls['login-card']}>
    {style}
    <h2>CMS Admin Login</h2>
    <div id="login-error" class={cls['login-error']}></div>
    <input id="login-user" placeholder="Username" />
    <input id="login-pass" type="password" placeholder="Password" />
    <button id="login-btn" onClick={handleLogin}>Login</button>
    {getSidecarScript()}{getClientFnScriptHtml('cms-server')}
  </div></div>
}

// ── Cookie token extractor (login sets cookie, not Authorization header) ──

function cookieTokenExtractor(req: any): string | undefined {
  const cookie = req?.headers?.cookie || ''
  const m = cookie.match(/(?:^|;\s*)token=([^;]*)/)
  return m ? m[1] : undefined
}

// ── HTML Router ─────────────────────────────────────────────────────────

async function HtmlRouter(): Promise<WriterNode> {
  const req = useRequest()
  const path = req.path || '/'

  // API/WX routes are handled by direct-mode registration — emit empty node here
  if (path.startsWith('/api/') || path.startsWith('/wx/')) return <div style="display:none" />

  // Admin routes (protected by RequireAuth)
  if (path.startsWith('/admin')) {
    return RequireAuth({
      config: JWT_CONFIG,
      tokenExtractor: cookieTokenExtractor,
      children: <Router><AdminLayout children={
        <Switch routes={[
          { path: '/admin', component: AdminDashboard, exact: true },
          { path: '/admin/articles/new', component: ArticleEditor, exact: true },
          { path: '/admin/articles/:id/edit', component: ArticleEditorFromPath },
          { path: '/admin/articles', component: ArticleTable, exact: true },
          { path: '/admin/categories', component: CategoryManager, exact: true },
          { path: '/admin/tags', component: TagManager, exact: true },
          { path: '/admin', component: AdminDashboard },
        ]} fallback={NotFound} />
      } /></Router>,
      fallback: <LoginPage />,
    })
  }

  // Public routes
  return <Router><PublicLayout children={
    <Switch routes={[
      { path: '/', component: () => HomePage(), exact: true },
      { path: '/article/:id', component: ArticlePageFromPath },
      { path: '/category/:slug', component: CategoryPageFromPath },
      { path: '/tag/:slug', component: TagPageFromPath },
    ]} fallback={NotFound} />
  } /></Router>
}

// Route param extractors — use useParams() from router, not req.params
function ArticlePageFromPath(): WriterNode {
  const params = useParams()
  return ArticlePage({ id: params?.id || '' })
}
function CategoryPageFromPath(): WriterNode {
  const params = useParams()
  return CategoryPage({ slug: params?.slug || '' })
}
function TagPageFromPath(): WriterNode {
  const params = useParams()
  return TagPage({ slug: params?.slug || '' })
}
function ArticleEditorFromPath(): WriterNode {
  const params = useParams()
  return ArticleEditor({ articleId: params?.id })
}

// ── Server Setup ────────────────────────────────────────────────────────

const PORT = Number(process.env.PORT) || 3200
const center = createReactorCenter('cms-server')

const JWT_CONFIG: JWTConfig = { secret: new TextEncoder().encode('cms-secret-change-in-prod'), algorithm: 'HS256' }

// API routes — full writer runtime, direct mode skips patch/cache
center.register(['request:http'], handleApi, { mode: 'direct' })

// HTML routes — registerSync (writer tree + cache)
// RequireAuth guard is inside HtmlRouter for admin routes
center.register(['request:http'], HtmlRouter)

// createHttpServer handles /__rc/ (sidecar) + /__island/ routes automatically
const { listen } = createHttpServer(center)
listen(PORT).then((port) => {
  console.log(`\n  reactor-mix-cms running at http://localhost:${port}/\n`)
  console.log(`  Public:    http://localhost:${port}/`)
  console.log(`  Admin:     http://localhost:${port}/admin`)
  console.log(`  Articles:  http://localhost:${port}/admin/articles`)
  console.log(`  API:       http://localhost:${port}/api/ping`)
  console.log(`  WX API:    GET  http://localhost:${port}/wx/articles`)
  console.log(`  WX Tags:   GET  http://localhost:${port}/wx/tags`)
  console.log(`\n  Mode: register(..., { mode: 'direct' }) API + registerSync HTML + createHttpServer\n`)
})
