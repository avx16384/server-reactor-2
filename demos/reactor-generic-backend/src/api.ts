/**
 * API handlers — direct mode full writer runtime without patch/cache.
 * API-compatible with Rust generic-backend — Vue frontend zero changes.
 */

import { ensureResponseWriter, streamWriter, type RequestUnpack, type WriterNode } from 'server-reactor'
import { createGenericDB, verifyPassword, hashPassword, genId, now, type GenericDB, type UserRow } from './db.js'
import { signJWT, verifyJWT, extractClaimsFromHeaders, type Claims, type UserInfo } from './auth.js'

export let db: GenericDB

export async function initDB() {
  db = await createGenericDB()
}

// ── Helpers ──────────────────────────────────────────────────────────────

function json(data: any, status = 200): WriterNode {
  return ensureResponseWriter(
    { status, contentType: 'application/json' },
    [streamWriter(JSON.stringify(data))],
  )
}

function ok(data: any) { return json({ success: true, data }) }
function err(msg: string, status = 400) { return json({ success: false, message: msg }, status) }
function unauthorized() { return json({ success: false, message: 'Unauthorized' }, 401) }
function forbidden() { return json({ success: false, message: 'Forbidden' }, 403) }
function notFound() { return json({ success: false, message: 'Not found' }, 404) }

function getClaims(ctx: RequestUnpack): Claims | null {
  return extractClaimsFromHeaders(ctx.headers as Record<string, string | string[] | undefined>)
}

function requireAuth(ctx: RequestUnpack): Claims | WriterNode {
  const claims = getClaims(ctx)
  if (!claims) return unauthorized()
  return claims
}

function requireRole(claims: Claims, ...roles: string[]): WriterNode | null {
  if (!roles.includes(claims.role)) return forbidden()
  return null
}

function isClaims(value: Claims | WriterNode): value is Claims {
  return !!value && typeof value === 'object' && 'sub' in value
}

function userToInfo(u: UserRow): UserInfo {
  return {
    id: u.id,
    tenant_id: u.tenant_id,
    username: u.username,
    display_name: u.display_name,
    email: u.email,
    role: u.role,
    parent_id: u.parent_id,
  }
}

// ── API Router ──────────────────────────────────────────────────────────

export function handleApi(ctx: RequestUnpack): WriterNode | Promise<WriterNode> | null {
  const { path, method, query } = ctx
  const body = typeof ctx.body === 'string' ? JSON.parse(ctx.body) : ctx.body

  // ── Auth (public) ────────────────────────────────────────────────────
  if (path === '/api/auth/register' && method === 'POST') return register(body)
  if (path === '/api/auth/login' && method === 'POST') return login(body)
  if (path === '/api/auth/me' && method === 'GET') return me(ctx)

  // Everything below requires auth
  const claims = requireAuth(ctx)
  if (!isClaims(claims)) return claims
  const c = claims

  // ── Users ─────────────────────────────────────────────────────────────
  if (path === '/api/users' && method === 'GET') return listUsers(c, query)
  if (path === '/api/users' && method === 'POST') return createUser(c, body)
  if (path.startsWith('/api/users/') && method === 'PUT') return updateUser(c, path, body)
  if (path.startsWith('/api/users/') && method === 'DELETE') return deleteUser(c, path)
  if (path.match(/^\/api\/users\/[^/]+\/subordinates$/) && method === 'GET') return getSubordinates(c, path)

  // ── Groups ────────────────────────────────────────────────────────────
  if (path === '/api/groups' && method === 'GET') return listGroups(c, query)
  if (path === '/api/groups' && method === 'POST') return createGroup(c, body)
  if (path.match(/^\/api\/groups\/[^/]+$/) && method === 'PUT') return updateGroup(c, path, body)
  if (path.match(/^\/api\/groups\/[^/]+$/) && method === 'DELETE') return deleteGroup(c, path)
  if (path.match(/^\/api\/groups\/[^/]+\/members$/) && method === 'GET') return listMembers(c, path)
  if (path.match(/^\/api\/groups\/[^/]+\/members$/) && method === 'POST') return addMember(c, path, body)
  if (path.match(/^\/api\/groups\/[^/]+\/members\/[^/]+$/) && method === 'DELETE') return removeMember(c, path)

  // ── Resources ─────────────────────────────────────────────────────────
  if (path === '/api/resources' && method === 'GET') return listResources(c, query)
  if (path === '/api/resources' && method === 'POST') return createResource(c, body)
  if (path.match(/^\/api\/resources\/[^/]+$/) && method === 'DELETE') return deleteResource(c, path)
  if (path.match(/^\/api\/groups\/[^/]+\/resources$/) && method === 'GET') return listGroupResources(c, path)
  if (path.match(/^\/api\/groups\/[^/]+\/resources$/) && method === 'POST') return assignResourceToGroup(c, path, body)
  if (path.match(/^\/api\/groups\/[^/]+\/resources\/[^/]+$/) && method === 'DELETE') return removeResourceFromGroup(c, path)

  // ── KV ────────────────────────────────────────────────────────────────
  if (path === '/api/kv' && method === 'PUT') return kvSet(c, body)
  if (path === '/api/kv' && method === 'GET') return kvGet(c, query)
  if (path === '/api/kv/list' && method === 'GET') return kvList(c, query)
  if (path === '/api/kv' && method === 'DELETE') return kvDelete(c, query)

  if (!path.startsWith('/api/')) return null
  return notFound()
}

// ── Auth Handlers ────────────────────────────────────────────────────────

async function register(body: any): Promise<WriterNode> {
  const { tenant_name, tenant_display_name, username, password, display_name, email } = body || {}
  if (!tenant_name || !username || !password) return err('tenant_name, username, password required')

  const tenant = await db.createTenant({ name: tenant_name, display_name: tenant_display_name })
  const user = await db.createUser(tenant.id, {
    username,
    password,
    display_name,
    email,
    role: 'super_admin',
  })

  const token = signJWT({ sub: user.id, tenant_id: tenant.id, role: 'super_admin' })
  return ok({ token, user: userToInfo(user) })
}

async function login(body: any): Promise<WriterNode> {
  const { username, password } = body || {}
  if (!username || !password) return err('username and password required')

  const user = await db.getUserByUsername(username)
  if (!user || !verifyPassword(password, user.password_hash)) return err('Invalid credentials', 401)

  const token = signJWT({ sub: user.id, tenant_id: user.tenant_id, role: user.role })
  return ok({ token, user: userToInfo(user) })
}

async function me(ctx: RequestUnpack): Promise<WriterNode> {
  const claims = requireAuth(ctx)
  if (!isClaims(claims)) return claims
  const c = claims

  const user = await db.getUserById(c.sub)
  if (!user) return notFound()
  return ok(userToInfo(user))
}

// ── User Handlers ────────────────────────────────────────────────────────

async function listUsers(c: Claims, query: any) {
  const page = parseInt(query?.page) || 1
  const pageSize = parseInt(query?.page_size) || 20
  const { items, total } = await db.listUsers(c.tenant_id, { page, pageSize })
  return ok({ items: items.map(userToInfo), total, page, page_size: pageSize })
}

async function createUser(c: Claims, body: any) {
  const { username, password, display_name, email, role, parent_id } = body || {}
  if (!username || !password) return err('username and password required')

  let userRole = 'user'
  if (role === 'super_admin' || role === 'admin') {
    if (c.role !== 'super_admin') return forbidden()
    userRole = role
  }

  const user = await db.createUser(c.tenant_id, {
    username, password, display_name, email, role: userRole, parent_id,
  })
  return ok(userToInfo(user))
}

async function updateUser(c: Claims, path: string, body: any) {
  const id = path.split('/').pop()!
  const { display_name, email, role, parent_id, is_active } = body || {}

  if (role && c.role !== 'super_admin') return forbidden()

  const updated = await db.updateUser(c.tenant_id, id, { display_name, email, role, parent_id, is_active })
  if (!updated) return notFound()
  return ok('updated')
}

async function deleteUser(c: Claims, path: string) {
  const id = path.split('/').pop()!
  const deleted = await db.deleteUser(c.tenant_id, id)
  if (!deleted) return notFound()
  return ok('deleted')
}

async function getSubordinates(c: Claims, path: string) {
  const parts = path.split('/')
  const userId = parts[3] // /api/users/:id/subordinates
  const subs = await db.getSubordinates(c.tenant_id, userId)
  return ok(subs.map(userToInfo))
}

// ── Group Handlers ───────────────────────────────────────────────────────

async function listGroups(c: Claims, query: any) {
  const page = parseInt(query?.page) || 1
  const pageSize = parseInt(query?.page_size) || 20
  const { items, total } = await db.listGroups(c.tenant_id, { page, pageSize })
  return ok({ items, total, page, page_size: pageSize })
}

async function createGroup(c: Claims, body: any) {
  const { name, description } = body || {}
  if (!name) return err('name required')
  const group = await db.createGroup(c.tenant_id, { name, description })
  return ok(group)
}

async function updateGroup(c: Claims, path: string, body: any) {
  const id = path.split('/').pop()!
  const { name, description } = body || {}
  const updated = await db.updateGroup(c.tenant_id, id, { name, description })
  if (!updated) return notFound()
  return ok('updated')
}

async function deleteGroup(c: Claims, path: string) {
  const id = path.split('/').pop()!
  const deleted = await db.deleteGroup(c.tenant_id, id)
  if (!deleted) return notFound()
  return ok('deleted')
}

async function listMembers(c: Claims, path: string) {
  const parts = path.split('/')
  const groupId = parts[3]
  const members = await db.listMembers(groupId)
  return ok(members)
}

async function addMember(c: Claims, path: string, body: any) {
  const parts = path.split('/')
  const groupId = parts[3]
  const { user_id } = body || {}
  if (!user_id) return err('user_id required')
  const added = await db.addMember(groupId, user_id)
  if (!added) return err('Failed to add member', 409)
  return ok('member added')
}

async function removeMember(c: Claims, path: string) {
  const parts = path.split('/')
  const groupId = parts[3]
  const userId = parts[5]
  const removed = await db.removeMember(groupId, userId)
  if (!removed) return notFound()
  return ok('member removed')
}

// ── Resource Handlers ─────────────────────────────────────────────────────

async function listResources(c: Claims, query: any) {
  const page = parseInt(query?.page) || 1
  const pageSize = parseInt(query?.page_size) || 20
  const { items, total } = await db.listResources(c.tenant_id, { page, pageSize })
  return ok({ items, total, page, page_size: pageSize })
}

async function createResource(c: Claims, body: any) {
  const { resource_type, resource_key, display_name, description } = body || {}
  if (!resource_type || !resource_key) return err('resource_type and resource_key required')
  const resource = await db.createResource(c.tenant_id, { resource_type, resource_key, display_name, description })
  return ok(resource)
}

async function deleteResource(c: Claims, path: string) {
  const id = path.split('/').pop()!
  const deleted = await db.deleteResource(c.tenant_id, id)
  if (!deleted) return notFound()
  return ok('deleted')
}

async function listGroupResources(c: Claims, path: string) {
  const parts = path.split('/')
  const groupId = parts[3]
  const resources = await db.listGroupResources(groupId)
  return ok(resources)
}

async function assignResourceToGroup(c: Claims, path: string, body: any) {
  const parts = path.split('/')
  const groupId = parts[3]
  const { resource_id } = body || {}
  if (!resource_id) return err('resource_id required')
  const assigned = await db.assignResourceToGroup(groupId, resource_id)
  if (!assigned) return err('Failed to assign resource', 409)
  return ok('resource assigned')
}

async function removeResourceFromGroup(c: Claims, path: string) {
  const parts = path.split('/')
  const groupId = parts[3]
  const resourceId = parts[5]
  const removed = await db.removeResourceFromGroup(groupId, resourceId)
  if (!removed) return notFound()
  return ok('resource removed from group')
}

// ── KV Handlers ───────────────────────────────────────────────────────────

async function kvSet(c: Claims, body: any) {
  const { namespace, key, value } = body || {}
  if (!key || value === undefined) return err('key and value required')
  const entry = await db.kvSet(c.tenant_id, { namespace, key, value })
  return ok({ namespace: entry.namespace, key: entry.key, value: entry.value, updated_at: entry.updated_at })
}

async function kvGet(c: Claims, query: any) {
  const { namespace, key } = query || {}
  if (!key) return err('key required')
  const entry = await db.kvGet(c.tenant_id, { namespace, key })
  if (!entry) return notFound()
  return ok({ namespace: entry.namespace, key: entry.key, value: entry.value, updated_at: entry.updated_at })
}

async function kvList(c: Claims, query: any) {
  const { namespace, prefix, page: p, page_size: ps } = query || {}
  const page = parseInt(p) || 1
  const pageSize = parseInt(ps) || 20
  const { items, total } = await db.kvList(c.tenant_id, { namespace, prefix, page, pageSize })
  return ok({
    items: items.map(i => ({ namespace: i.namespace, key: i.key, value: i.value, updated_at: i.updated_at })),
    total, page, page_size: pageSize,
  })
}

async function kvDelete(c: Claims, query: any) {
  const { namespace, key } = query || {}
  if (!key) return err('key required')
  const deleted = await db.kvDelete(c.tenant_id, { namespace, key })
  if (!deleted) return notFound()
  return ok('deleted')
}
