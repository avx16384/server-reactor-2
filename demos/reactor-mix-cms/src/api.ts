/**
 * Direct API handler — full writer runtime without patch/cache.
 * Uses db.ts directly and returns normal WriterNode JSON responses.
 */

import { ensureResponseWriter, streamWriter, type RequestUnpack, type WriterNode } from 'server-reactor'
import { createBlogDB, hashPassword, type BlogDB } from './db.js'
import crypto from 'node:crypto'

export { hashPassword }
export const db: BlogDB = createBlogDB()

// ── Sync JWT (avoids jose async — keeps handleApi synchronous) ────────────
const JWT_SECRET = 'cms-secret-change-in-prod'

function b64url(buf: Buffer): string {
  return buf.toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_')
}

export function syncSignJWT(payload: Record<string, any>, expiresIn?: string): string {
  const header = b64url(Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })))
  const now = Math.floor(Date.now() / 1000)
  const p: Record<string, any> = { ...payload, iat: now }
  if (expiresIn) {
    const m = expiresIn.match(/^(\d+)([smhd])$/)
    if (m) {
      const n = parseInt(m[1])
      const u: Record<string, number> = { s: 1, m: 60, h: 3600, d: 86400 }
      p.exp = now + n * (u[m[2]] || 1)
    }
  }
  const body = b64url(Buffer.from(JSON.stringify(p)))
  const sig = crypto.createHmac('sha256', JWT_SECRET).update(`${header}.${body}`).digest()
  return `${header}.${body}.${b64url(sig)}`
}

function jsonResult(data: any, status?: number): WriterNode {
  return ensureResponseWriter(
    { status, contentType: 'application/json' },
    [streamWriter(JSON.stringify(data))],
  )
}

export function handleApi(ctx: RequestUnpack): WriterNode | null {
  const { path, method, query } = ctx
  // Published stdlib JSON.stringify's the body — parse it back
  const body = typeof ctx.body === 'string' ? JSON.parse(ctx.body) : ctx.body

  // ── Auth ──────────────────────────────────────────────────────────
  if (path === '/api/login' && method === 'POST') {
    const { username, password } = body || {}
    const user = db.getUserByUsername(username)
    if (!user || user.password !== hashPassword(password))
      return jsonResult({ error: 'Invalid credentials' }, 401)
    const token = syncSignJWT({ sub: user.id, role: user.role, username: user.username }, '7d')
    return jsonResult({ ok: true, token })
  }

  // ── Stats ─────────────────────────────────────────────────────────
  if (path === '/api/stats' && method === 'GET')
    return jsonResult(db.getStats())
  if (path === '/api/ping')
    return jsonResult({ pong: true, ts: Date.now() })

  // ── Articles CRUD ─────────────────────────────────────────────────
  if (path === '/api/articles' && method === 'GET') {
    const page = parseInt(query?.page as string) || 1
    const pageSize = parseInt(query?.pageSize as string) || 20
    const result = db.listArticles({
      status: query?.status as string || undefined,
      categoryId: query?.categoryId as string || undefined,
      search: query?.search as string || undefined,
      page, pageSize,
    })
    return jsonResult(result)
  }
  if (path === '/api/articles' && method === 'POST') {
    const { title, content, excerpt, categoryId, tags, status } = body || {}
    if (!title) return jsonResult({ error: 'title required' }, 400)
    const article = db.createArticle({
      title, content: content || '', excerpt: excerpt || '',
      categoryId, authorId: 'admin', status: status || 'draft',
      tags: tags || [],
    })
    return jsonResult({ ok: true, id: article.id })
  }
  if (path.startsWith('/api/articles/') && method === 'GET') {
    const id = path.split('/').pop()!
    const article = db.getArticleById(id)
    if (!article) return jsonResult({ error: 'not found' }, 404)
    const tags = db.getArticleTags(id)
    return jsonResult({ ...article, tags })
  }
  if (path.startsWith('/api/articles/') && method === 'PUT') {
    const id = path.split('/').pop()!
    const updates = body ? { ...body } : {}
    if (updates.tags) { db.setArticleTags(id, updates.tags); delete updates.tags }
    db.updateArticle(id, updates)
    return jsonResult({ ok: true })
  }
  if (path.startsWith('/api/articles/') && method === 'DELETE') {
    const id = path.split('/').pop()!
    db.deleteArticle(id)
    return jsonResult({ ok: true })
  }

  // ── Categories CRUD ────────────────────────────────────────────────
  if (path === '/api/categories' && method === 'GET')
    return jsonResult(db.listCategories())
  if (path === '/api/categories' && method === 'POST') {
    const { name, sortOrder } = body || {}
    if (!name) return jsonResult({ error: 'name required' }, 400)
    const cat = db.createCategory({ name, sortOrder })
    return jsonResult({ ok: true, id: cat.id })
  }
  if (path.startsWith('/api/categories/') && method === 'PUT') {
    const id = path.split('/').pop()!
    db.updateCategory(id, body || {})
    return jsonResult({ ok: true })
  }
  if (path.startsWith('/api/categories/') && method === 'DELETE') {
    const id = path.split('/').pop()!
    db.deleteCategory(id)
    return jsonResult({ ok: true })
  }

  // ── Tags CRUD ─────────────────────────────────────────────────────
  if (path === '/api/tags' && method === 'GET')
    return jsonResult(db.listTags())
  if (path === '/api/tags' && method === 'POST') {
    const { name } = body || {}
    if (!name) return jsonResult({ error: 'name required' }, 400)
    const tag = db.createTag({ name })
    return jsonResult({ ok: true, id: tag.id })
  }
  if (path.startsWith('/api/tags/') && method === 'DELETE') {
    const id = path.split('/').pop()!
    db.deleteTag(id)
    return jsonResult({ ok: true })
  }
  if (path.startsWith('/api/tags/') && method === 'GET') {
    const id = path.split('/').pop()!
    const tag = db.listTags().find(t => t.id === id)
    if (!tag) return jsonResult({ error: 'not found' }, 404)
    return jsonResult(tag)
  }

  // ── WeChat Mini Program API ──────────────────────────────────────
  if (path === '/wx/articles' && method === 'GET') {
    const page = parseInt(query?.page as string) || 1
    const pageSize = parseInt(query?.pageSize as string) || 10
    const result = db.listArticles({ status: 'published', page, pageSize })
    return jsonResult({
      total: result.total,
      data: result.rows.map(a => ({
        id: a.id, title: a.title, excerpt: a.excerpt,
        category_id: a.category_id, created_at: a.created_at,
      })),
    })
  }
  if (path.startsWith('/wx/articles/') && method === 'GET') {
    const id = path.split('/').pop()!
    const article = db.getArticleById(id)
    if (!article || article.status !== 'published')
      return jsonResult({ errcode: 404, errmsg: 'not found' }, 404)
    return jsonResult(article)
  }
  if (path === '/wx/categories' && method === 'GET')
    return jsonResult(db.listCategories())
  if (path === '/wx/tags' && method === 'GET')
    return jsonResult(db.listTags())

  if (!path.startsWith('/api/') && !path.startsWith('/wx/')) return null
  return jsonResult({ error: 'not found' }, 404)
}
