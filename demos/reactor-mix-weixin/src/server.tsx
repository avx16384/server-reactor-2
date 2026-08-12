/**
 * reactor-mix-weixin — website + WeChat Mini Program API server.
 *
 * Architecture: reactor-mix mode
 *   - API routes: registerSync(..., { mode: 'direct' }) full writer runtime, no patch/cache
 *   - HTML routes: registerSync + JSX components (sync fast path, cacheable)
 *
 * WeChat API endpoints follow the official WeChat Mini Program backend spec:
 *   - /wx/login          — jscode2session (code → openid + session_key)
 *   - /wx/user/info      — get user info (encrypted data decrypt)
 *   - /wx/access-token   — get / cache access_token
 *   - /wx/template/send  — send template message
 *   - /wx/subscribe/send — send subscribe message
 *   - /wx/qrcode         — generate mini program QR code
 *   - /wx/check-session  — check session_key validity
 *
 * Run: node --experimental-strip-types --no-warnings src/server.tsx
 */

import http from 'node:http'
import crypto from 'node:crypto'
import {
  createReactorCenter, useRequest, useState, useMemo,
  executeWriter, ensureResponseWriter, streamWriter,
  type WriterContext, type WriterNode, type RequestUnpack,
} from 'server-reactor'
import { Json, HtmlPage } from 'server-reactor-stdlib'

// ── WeChat Config ────────────────────────────────────────────────────────

const WX_APPID = process.env.WX_APPID || 'wx_demo_appid'
const WX_SECRET = process.env.WX_SECRET || 'wx_demo_secret'

// In-memory stores (replace with Redis/DB in production)
const sessionStore = new Map<string, { openid: string; sessionKey: string; expiresAt: number }>()
const tokenCache = { token: '', expiresAt: 0 }

// ── WeChat API Helpers ────────────────────────────────────────────────────

/** Mock jscode2session — in production, call https://api.weixin.qq.com/sns/jscode2session */
function jscode2session(code: string): { openid: string; session_key: string; unionid?: string } {
  // In production: fetch(`https://api.weixin.qq.com/sns/jscode2session?appid=${WX_APPID}&secret=${WX_SECRET}&js_code=${code}&grant_type=authorization_code`)
  const openid = `o${crypto.createHash('md5').update(code).digest('hex').slice(0, 16)}`
  const session_key = crypto.randomBytes(16).toString('base64')
  return { openid, session_key }
}

/** Mock getAccessToken — in production, call https://api.weixin.qq.com/cgi-bin/token */
function getAccessToken(): string {
  if (tokenCache.token && Date.now() < tokenCache.expiresAt) return tokenCache.token
  // In production: fetch(`https://api.weixin.qq.com/cgi-bin/token?grant_type=client_credential&appid=${WX_APPID}&secret=${WX_SECRET}`)
  tokenCache.token = `${WX_APPID}_${crypto.randomBytes(12).toString('hex')}`
  tokenCache.expiresAt = Date.now() + 7200 * 1000
  return tokenCache.token
}

/** Decrypt WeChat encrypted data (AES-128-CBC, PKCS7) */
function decryptWxData(sessionKey: string, encryptedData: string, iv: string): any {
  try {
    const key = Buffer.from(sessionKey, 'base64')
    const ivBuf = Buffer.from(iv, 'base64')
    const decipher = crypto.createDecipheriv('aes-128-cbc', key, ivBuf)
    decipher.setAutoPadding(false)
    let decoded = decipher.update(Buffer.from(encryptedData, 'base64'))
    decoded = Buffer.concat([decoded, decipher.final()])
    // PKCS7 unpad
    const pad = decoded[decoded.length - 1]
    decoded = decoded.slice(0, decoded.length - pad)
    return JSON.parse(decoded.toString('utf8'))
  } catch {
    return null
  }
}

/** Generate a 3rd session key (skey) for client-side storage */
function generateSkey(): string {
  return crypto.randomBytes(24).toString('base64url')
}

// ── Direct API Handler (WeChat + General APIs) ───────────────────────────

/** Helper: create JSON WriterNode with response metadata */
function jsonResult(data: any, status?: number): WriterNode {
  return ensureResponseWriter(
    { status, contentType: 'application/json' },
    [streamWriter(JSON.stringify(data))],
  )
}

function handleApiDirect(ctx: RequestUnpack): WriterNode | null {
  const { path, method, query, body } = ctx

  // ── WeChat Mini Program APIs ──────────────────────────────────────────

  if (path === '/wx/login' && method === 'POST') {
    const code = body?.code
    if (!code) return jsonResult({ errcode: 40029, errmsg: 'invalid code' })
    const { openid, session_key } = jscode2session(code)
    const skey = generateSkey()
    sessionStore.set(skey, { openid, sessionKey: session_key, expiresAt: Date.now() + 86400 * 1000 })
    return jsonResult({ errcode: 0, errmsg: 'ok', data: { skey, openid } })
  }

  if (path === '/wx/user/info' && method === 'POST') {
    const skey = body?.skey || query?.skey
    const session = sessionStore.get(skey)
    if (!session || Date.now() > session.expiresAt) {
      return jsonResult({ errcode: 40001, errmsg: 'session expired' })
    }
    if (body?.encryptedData && body?.iv) {
      const userInfo = decryptWxData(session.sessionKey, body.encryptedData, body.iv)
      if (!userInfo) return jsonResult({ errcode: 40004, errmsg: 'decrypt failed' })
      return jsonResult({ errcode: 0, errmsg: 'ok', data: userInfo })
    }
    return jsonResult({ errcode: 0, errmsg: 'ok', data: { openid: session.openid } })
  }

  if (path === '/wx/check-session' && method === 'POST') {
    const skey = body?.skey || query?.skey
    const session = sessionStore.get(skey)
    if (!session || Date.now() > session.expiresAt) {
      return jsonResult({ errcode: 40001, errmsg: 'session expired' })
    }
    return jsonResult({ errcode: 0, errmsg: 'ok' })
  }

  if (path === '/wx/access-token') {
    const token = getAccessToken()
    return jsonResult({ errcode: 0, errmsg: 'ok', access_token: token })
  }

  if (path === '/wx/template/send' && method === 'POST') {
    const skey = body?.skey || query?.skey
    const session = sessionStore.get(skey)
    if (!session || Date.now() > session.expiresAt) {
      return jsonResult({ errcode: 40001, errmsg: 'session expired' })
    }
    // In production: call https://api.weixin.qq.com/cgi-bin/message/wxopen/template/send
    const msgid = Date.now()
    return jsonResult({ errcode: 0, errmsg: 'ok', msgid })
  }

  if (path === '/wx/subscribe/send' && method === 'POST') {
    const skey = body?.skey || query?.skey
    const session = sessionStore.get(skey)
    if (!session || Date.now() > session.expiresAt) {
      return jsonResult({ errcode: 40001, errmsg: 'session expired' })
    }
    // In production: call https://api.weixin.qq.com/cgi-bin/message/subscribe/send
    return jsonResult({ errcode: 0, errmsg: 'ok' })
  }

  if (path === '/wx/qrcode' && method === 'POST') {
    // In production: call https://api.weixin.qq.com/wxa/getwxacodeunlimit
    const scene = body?.scene || 'default'
    const page = body?.page || 'pages/index/index'
    return jsonResult({ errcode: 0, errmsg: 'ok', scene, page, note: 'In production, returns image buffer' })
  }

  // ── General APIs ──────────────────────────────────────────────────────

  if (path === '/api/ping') {
    return jsonResult({ pong: true, ts: Date.now() })
  }

  if (path === '/api/time') {
    return jsonResult({ time: new Date().toISOString() })
  }

  if (path === '/api/echo' && method === 'POST') {
    return jsonResult({ echo: body, ts: Date.now() })
  }

  // Not an API route — return null to let HTML renderer handle it
  if (!path.startsWith('/api/') && !path.startsWith('/wx/')) return null

  return jsonResult({ errcode: 404, errmsg: 'not found' }, 404)
}

// ── CSS ───────────────────────────────────────────────────────────────────

const CSS = `
*{margin:0;padding:0;box-sizing:border-box}
body{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI','PingFang SC','Hiragino Sans GB','Microsoft YaHei',sans-serif;color:#1a1a2e;background:#f8f9fa;line-height:1.6}
.nav{background:linear-gradient(135deg,#07c160 0%,#1a1a2e 100%);padding:1rem 2rem}
.nav ul{display:flex;gap:1.5rem;list-style:none;flex-wrap:wrap}
.nav a{color:#e0ffe0;text-decoration:none;font-weight:500}
.nav a:hover{color:#fff}
.container{max-width:900px;margin:2rem auto;padding:0 1rem}
h1{font-size:2rem;margin-bottom:1rem;color:#1a1a2e}
h2{font-size:1.4rem;margin:1.5rem 0 .5rem;color:#07c160}
p{margin-bottom:.75rem}
ul,ol{margin:.5rem 0 1rem 1.5rem}
.card{background:#fff;border-radius:8px;padding:1.5rem;margin:1rem 0;box-shadow:0 2px 8px rgba(0,0,0,.08)}
.muted{color:#666;font-size:.9rem}
pre{background:#1a1a2e;color:#e0e0ff;padding:1rem;border-radius:6px;overflow-x:auto;font-size:.85rem;line-height:1.5}
.tag{display:inline-block;background:#07c16022;color:#07c160;padding:2px 8px;border-radius:4px;font-size:.8rem;font-family:monospace}
.wx-badge{display:inline-block;background:#07c160;color:#fff;padding:2px 8px;border-radius:4px;font-size:.75rem;font-weight:600}
.api-table{width:100%;border-collapse:collapse;margin:1rem 0}
.api-table th{background:#07c160;color:#fff;padding:.5rem .75rem;text-align:left}
.api-table td{padding:.5rem .75rem;border-bottom:1px solid #eee}
.api-table tr:hover{background:#f0fff0}
footer{text-align:center;padding:2rem;color:#888;font-size:.85rem;margin-top:3rem;border-top:1px solid #eee}
a{color:#07c160}
`

// ── Layout Component ──────────────────────────────────────────────────────

function Nav() {
  return (
    <nav className="nav">
      <ul>
        <li><a href="/">Home</a></li>
        <li><a href="/docs/weixin">WeChat API</a></li>
        <li><a href="/docs/arch">Architecture</a></li>
        <li><a href="/api/ping">API: Ping</a></li>
        <li><a href="/api/time">API: Time</a></li>
        <li><span className="wx-badge">WeChat</span> <a href="/wx/access-token">Access Token</a></li>
      </ul>
    </nav>
  )
}

function Footer() {
  return (
    <footer>
      <p>Powered by server-reactor (reactor-mix mode) · 2026</p>
      <p className="muted">registerSync direct mode for API · registerSync cached HTML · WeChat backend</p>
    </footer>
  )
}

function Layout({ title, children }: { title: string; children: any }): WriterNode {
  return (
    <html lang="zh-CN">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>{title}</title>
        <style dangerouslySetInnerHTML={{ __html: CSS }} />
      </head>
      <body>
        <Nav />
        <main className="container">
          {children}
        </main>
        <Footer />
      </body>
    </html>
  )
}

// ── HTML Page Components ──────────────────────────────────────────────────

function HomePage(): WriterNode {
  const [visits, setVisits] = useState(0)
  setVisits(visits + 1)

  return (
    <Layout title="Reactor-Mix WeChat Server">
      <h1>Reactor-Mix WeChat Server</h1>
      <p>A single server that serves <strong>website HTML</strong> and <strong>WeChat Mini Program APIs</strong> using reactor-mix mode.</p>

      <div className="card">
        <h2>Architecture: reactor-mix</h2>
        <table className="api-table">
          <thead>
            <tr><th>Route Type</th><th>Registration</th><th>Overhead</th><th>Use For</th></tr>
          </thead>
          <tbody>
            <tr>
              <td><span className="tag">/wx/*</span> <span className="tag">/api/*</span></td>
              <td><span className="tag">registerSync + mode: direct</span></td>
              <td>No patch/cache</td>
              <td>WeChat API, JSON API</td>
            </tr>
            <tr>
              <td><span className="tag">/*</span> (other)</td>
              <td><span className="tag">registerSync</span></td>
              <td>Writer tree + cache</td>
              <td>HTML pages</td>
            </tr>
          </tbody>
        </table>
      </div>

      <div className="card">
        <h2>WeChat Mini Program APIs</h2>
        <table className="api-table">
          <thead>
            <tr><th>Endpoint</th><th>Method</th><th>Description</th></tr>
          </thead>
          <tbody>
            <tr><td><span className="tag">/wx/login</span></td><td>POST</td><td>jscode2session → skey + openid</td></tr>
            <tr><td><span className="tag">/wx/user/info</span></td><td>POST</td><td>Get/decrypt user info</td></tr>
            <tr><td><span className="tag">/wx/check-session</span></td><td>POST</td><td>Verify session_key validity</td></tr>
            <tr><td><span className="tag">/wx/access-token</span></td><td>GET</td><td>Get cached access_token</td></tr>
            <tr><td><span className="tag">/wx/template/send</span></td><td>POST</td><td>Send template message</td></tr>
            <tr><td><span className="tag">/wx/subscribe/send</span></td><td>POST</td><td>Send subscribe message</td></tr>
            <tr><td><span className="tag">/wx/qrcode</span></td><td>POST</td><td>Generate mini program QR code</td></tr>
          </tbody>
        </table>
      </div>

      <div className="card">
        <h2>General APIs</h2>
        <table className="api-table">
          <thead>
            <tr><th>Endpoint</th><th>Method</th><th>Description</th></tr>
          </thead>
          <tbody>
            <tr><td><span className="tag">/api/ping</span></td><td>GET</td><td>Health check</td></tr>
            <tr><td><span className="tag">/api/time</span></td><td>GET</td><td>Current time</td></tr>
            <tr><td><span className="tag">/api/echo</span></td><td>POST</td><td>Echo request body</td></tr>
          </tbody>
        </table>
      </div>

      <p className="muted">Page visited {visits} time(s)</p>
    </Layout>
  )
}

function WeixinDocsPage(): WriterNode {
  return (
    <Layout title="WeChat Mini Program API Docs">
      <h1>WeChat Mini Program API</h1>
      <p>Complete backend implementation for WeChat Mini Program. All endpoints use <span className="tag">registerSync(..., mode: direct)</span> — full writer runtime without patch/cache.</p>

      <div className="card">
        <h2>1. Login Flow (jscode2session)</h2>
        <pre>{`// Mini Program client
wx.login({
  success: (res) => {
    // Send res.code to your server
    wx.request({
      url: 'https://your-server.com/wx/login',
      method: 'POST',
      data: { code: res.code },
      success: (r) => {
        // r.data.data.skey — store this locally
        // r.data.data.openid — user identifier
      }
    })
  }
})

// Server (this project) — registerSync(..., { mode: 'direct' }) handler
// 1. Receives code, calls WeChat jscode2session API
// 2. Generates skey (3rd session), stores openid + session_key
// 3. Returns skey to client (never expose session_key to client!)`}</pre>
      </div>

      <div className="card">
        <h2>2. Get User Info (Encrypted Data)</h2>
        <pre>{`// Mini Program client
wx.getUserProfile({
  desc: '用于完善会员资料',
  success: (res) => {
    wx.request({
      url: 'https://your-server.com/wx/user/info',
      method: 'POST',
      data: {
        skey: storedSkey,
        encryptedData: res.encryptedData,
        iv: res.iv
      }
    })
  }
})

// Server — AES-128-CBC decrypt with session_key
// Returns: { nickName, avatarUrl, gender, city, province, country }`}</pre>
      </div>

      <div className="card">
        <h2>3. Template Messages</h2>
        <pre>{`// Server sends template message
POST /wx/template/send
{
  "skey": "user_skey",
  "touser": "openid",
  "template_id": "template_id",
  "form_id": "form_id_from_wx_component",
  "data": {
    "keyword1": { "value": "Order Confirmed" },
    "keyword2": { "value": "2026-05-02" }
  }
}`}</pre>
      </div>

      <div className="card">
        <h2>4. Subscribe Messages</h2>
        <pre>{`// Server sends subscribe message (no form_id needed)
POST /wx/subscribe/send
{
  "skey": "user_skey",
  "touser": "openid",
  "template_id": "subscribe_template_id",
  "page": "pages/index/index",
  "data": {
    "thing1": { "value": "New message" },
    "time2": { "value": "2026-05-02 17:00" }
  }
}`}</pre>
      </div>

      <div className="card">
        <h2>5. Mini Program QR Code</h2>
        <pre>{`// Generate QR code for sharing
POST /wx/qrcode
{
  "scene": "id=123",
  "page": "pages/detail/index",
  "width": 430
}

// Response: image buffer (in production)
// Currently returns scene + page for demo`}</pre>
      </div>

      <div className="card">
        <h2>6. Session Management</h2>
        <pre>{`// Check if session is still valid
POST /wx/check-session
{ "skey": "user_skey" }

// Response:
{ "errcode": 0, "errmsg": "ok" }         // valid
{ "errcode": 40001, "errmsg": "session expired" }  // expired`}</pre>
      </div>
    </Layout>
  )
}

function ArchDocsPage(): WriterNode {
  return (
    <Layout title="Architecture — reactor-mix mode">
      <h1>Architecture</h1>
      <p>How reactor-mix mode delivers maximum performance for mixed HTML + API workloads.</p>

      <div className="card">
        <h2>Direct mode vs cached registerSync</h2>
        <table className="api-table">
          <thead>
            <tr><th>Feature</th><th>registerSync + mode: direct</th><th>registerSync cached</th></tr>
          </thead>
          <tbody>
            <tr><td>Writer runtime</td><td>Yes (fresh per request)</td><td>Yes (cached/reconciled)</td></tr>
            <tr><td>Hooks</td><td>Available</td><td>useState, useMemo, etc.</td></tr>
            <tr><td>Cache/Reconciliation</td><td>Skipped</td><td>Full cache system</td></tr>
            <tr><td>Output</td><td>WriterNode → JSON/stream</td><td>WriterNode → HTML/JSON</td></tr>
            <tr><td>Overhead</td><td>No patch/cache cost</td><td>Writer tree build + cache</td></tr>
            <tr><td>Best for</td><td>API, WeChat backend</td><td>HTML pages, SSR</td></tr>
          </tbody>
        </table>
      </div>

      <div className="card">
        <h2>Request Flow</h2>
        <pre>{`HTTP Request
  │
  ├─ /wx/* or /api/*
  │   └─ registerSync(..., { mode: 'direct' }) component
  │       └─ WriterNode → JSON response
  │           └─ Full runtime, no patch/cache
  │
  └─ /* (other paths)
      └─ registerSync component (JSX)
          └─ WriterNode → HTML response
              └─ Full cache + reconciliation system`}</pre>
      </div>

      <div className="card">
        <h2>WeChat Mini Program Integration</h2>
        <pre>{`┌─────────────────┐     ┌──────────────────────┐
│  WeChat Mini    │     │  reactor-mix server   │
│  Program Client │────▶│                       │
│                 │     │  /wx/login  ──▶ Direct │
│  wx.login()     │────▶│  /wx/user   ──▶ Direct │
│  wx.request()   │────▶│  /wx/tmpl   ──▶ Direct │
│                 │     │  /           ──▶ JSX    │
│  WebView Pages  │────▶│  /docs/*    ──▶ JSX    │
└─────────────────┘     └──────────────────────┘
                              │
                              ▼
                        ┌──────────┐
                        │  WeChat  │
                        │  API     │
                        │  Server  │
                        └──────────┘`}</pre>
      </div>

      <div className="card">
        <h2>Production Checklist</h2>
        <ul>
          <li>Replace in-memory session store with Redis</li>
          <li>Replace mock jscode2session with real WeChat API call</li>
          <li>Add rate limiting on /wx/login</li>
          <li>Add request signing verification for WeChat callbacks</li>
          <li>Use HTTPS (required by WeChat)</li>
          <li>Add access_token cache with distributed lock</li>
          <li>Store QR code images in CDN/OSS</li>
        </ul>
      </div>
    </Layout>
  )
}

// ── HTML Router Component ─────────────────────────────────────────────────

function HtmlRouter(): WriterNode {
  const req = useRequest()
  const path = req.path as string

  // API routes handled by direct-mode registration — skip here
  if (path.startsWith('/api/') || path.startsWith('/wx/')) {
    return <Json data={{ error: 'Not found' }} />
  }

  if (path === '/') return HomePage()
  if (path === '/docs/weixin') return WeixinDocsPage()
  if (path === '/docs/arch') return ArchDocsPage()

  return <Json data={{ error: 'Not found', path }} />
}

// ── Server Setup ──────────────────────────────────────────────────────────

const PORT = Number(process.env.PORT) || 3100
const center = createReactorCenter('weixin-server')

// API routes — full writer runtime, direct mode skips patch/cache
center.registerSync(['request:http'], handleApiDirect, { mode: 'direct' })

// HTML routes — registerSync (sync fast path + cache)
center.registerSync(['request:http'], HtmlRouter)

const server = http.createServer((req, res) => {
  const method = req.method || 'GET'
  const url = req.url || '/'

  // Read body for POST/PUT/PATCH
  let bodyData: any = undefined
  if (method === 'POST' || method === 'PUT' || method === 'PATCH') {
    const chunks: Buffer[] = []
    req.on('data', (chunk: Buffer) => chunks.push(chunk))
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString()
      try { bodyData = JSON.parse(raw) } catch { bodyData = raw }
      handleRequest(method, url, bodyData)
    })
  } else {
    handleRequest(method, url, undefined)
  }

  function handleRequest(method: string, url: string, body: any) {
    const [path, queryStr] = url.split('?')
    const query: Record<string, string> = {}
    if (queryStr) {
      for (const pair of queryStr.split('&')) {
        const [k, v] = pair.split('=')
        if (k) query[decodeURIComponent(k)] = decodeURIComponent(v || '')
      }
    }

    const event = {
      type: 'request:http' as const,
      timestamp: Date.now(),
      source: `conn_${Date.now()}`,
      data: { method, url, path, query, headers: req.headers as any, params: {}, body: bodyData },
    }

    try {
      // dispatchSync — all routes are sync (direct-mode registerSync + cached registerSync)
      const writers = center.dispatchSync(event)
      const writer = writers[0]

      if (!writer) {
        res.writeHead(404, { 'Content-Type': 'text/plain' })
        res.end('Not found')
        return
      }

      const writerCtx: WriterContext = {
        request: event.data,
        response: { ...((writer as any)._response || {}), headers: { ...((writer as any)._response?.headers || {}) } },
      }
      const result = executeWriter(writer, writerCtx)
      const html = result.json !== undefined ? JSON.stringify(result.json) : result.html
      const isApi = path.startsWith('/api/') || path.startsWith('/wx/')
      res.writeHead(writerCtx.response?.status || 200, {
        ...(writerCtx.response?.headers || {}),
        'Content-Type': writerCtx.response?.contentType || (isApi ? 'application/json' : 'text/html; charset=utf-8'),
      })
      res.end(isApi ? html : `<!DOCTYPE html>${html}`)
    } catch (err: any) {
      res.writeHead(500, { 'Content-Type': 'text/plain' })
      res.end(err.message || 'Internal error')
    }
  }
})

server.listen(PORT, () => {
  console.log(`\n  reactor-mix-weixin running at http://localhost:${PORT}/\n`)
  console.log(`  Website:  http://localhost:${PORT}/`)
  console.log(`  WeChat:   http://localhost:${PORT}/docs/weixin`)
  console.log(`  Arch:     http://localhost:${PORT}/docs/arch`)
  console.log(`  API:      http://localhost:${PORT}/api/ping`)
  console.log(`  WX Login: POST http://localhost:${PORT}/wx/login  { "code": "test" }`)
  console.log(`\n  Mode: registerSync(..., { mode: 'direct' }) API + registerSync HTML\n`)
})
