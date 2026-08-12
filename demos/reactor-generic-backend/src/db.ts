/**
 * PostgreSQL data layer for reactor-generic-backend.
 * Uses pg driver + farm-plugin-orm @db interfaces + makeCreateSql.
 * API-compatible with the Rust/Axum generic-backend.
 */

import pg from 'pg'
import { v4 as uuid } from 'uuid'
import bcryptjs from 'bcryptjs'

const { Pool } = pg

// ── Row Types (@db decorator for farm-plugin-orm compile-time SQL) ────────

/** @db */
export interface TenantRow {
  id: string; name: string; display_name: string | null; is_active: boolean
  created_at: string; updated_at: string
}

/** @db */
export interface UserRow {
  id: string; tenant_id: string; username: string; password_hash: string
  display_name: string | null; email: string | null; role: string
  parent_id: string | null; is_active: boolean
  created_at: string; updated_at: string
}

/** @db */
export interface UserGroupRow {
  id: string; tenant_id: string; name: string; description: string | null
  created_at: string; updated_at: string
}

/** @db */
export interface UserGroupMemberRow {
  id: string; group_id: string; user_id: string; joined_at: string
}

/** @db */
export interface ResourceRow {
  id: string; tenant_id: string; resource_type: string; resource_key: string
  display_name: string | null; description: string | null; created_at: string
}

/** @db */
export interface GroupResourceRow {
  id: string; group_id: string; resource_id: string; assigned_at: string
}

/** @db(primaryKey='id') */
export interface KvStoreRow {
  id: string; tenant_id: string; namespace: string; key: string
  value: any; created_at: string; updated_at: string
}

// ── Helpers ──────────────────────────────────────────────────────────────

export function genId(): string { return uuid() }
export function now(): string { return new Date().toISOString().slice(0, 19).replace('T', ' ') }
export function hashPassword(password: string): string { return bcryptjs.hashSync(password, 10) }
export function verifyPassword(password: string, hash: string): boolean { return bcryptjs.compareSync(password, hash) }

// ── Database ─────────────────────────────────────────────────────────────

export interface GenericDB {
  pool: pg.Pool
  close: () => Promise<void>

  // Auth
  getUserByUsername(username: string): Promise<UserRow | undefined>
  getUserById(id: string): Promise<UserRow | undefined>

  // Tenants
  createTenant(data: { name: string; display_name?: string }): Promise<TenantRow>

  // Users
  listUsers(tenantId: string, opts: { page: number; pageSize: number }): Promise<{ items: UserRow[]; total: number }>
  createUser(tenantId: string, data: { username: string; password: string; display_name?: string; email?: string; role: string; parent_id?: string }): Promise<UserRow>
  updateUser(tenantId: string, id: string, data: Partial<{ display_name: string; email: string; role: string; parent_id: string; is_active: boolean }>): Promise<boolean>
  deleteUser(tenantId: string, id: string): Promise<boolean>
  getSubordinates(tenantId: string, parentId: string): Promise<UserRow[]>

  // Groups
  listGroups(tenantId: string, opts: { page: number; pageSize: number }): Promise<{ items: UserGroupRow[]; total: number }>
  createGroup(tenantId: string, data: { name: string; description?: string }): Promise<UserGroupRow>
  updateGroup(tenantId: string, id: string, data: Partial<{ name: string; description: string }>): Promise<boolean>
  deleteGroup(tenantId: string, id: string): Promise<boolean>
  addMember(groupId: string, userId: string): Promise<boolean>
  removeMember(groupId: string, userId: string): Promise<boolean>
  listMembers(groupId: string): Promise<UserGroupMemberRow[]>

  // Resources
  listResources(tenantId: string, opts: { page: number; pageSize: number }): Promise<{ items: ResourceRow[]; total: number }>
  createResource(tenantId: string, data: { resource_type: string; resource_key: string; display_name?: string; description?: string }): Promise<ResourceRow>
  deleteResource(tenantId: string, id: string): Promise<boolean>
  assignResourceToGroup(groupId: string, resourceId: string): Promise<boolean>
  removeResourceFromGroup(groupId: string, resourceId: string): Promise<boolean>
  listGroupResources(groupId: string): Promise<ResourceRow[]>

  // KV
  kvSet(tenantId: string, data: { namespace?: string; key: string; value: any }): Promise<KvStoreRow>
  kvGet(tenantId: string, data: { namespace?: string; key: string }): Promise<KvStoreRow | undefined>
  kvList(tenantId: string, data: { namespace?: string; prefix?: string; page: number; pageSize: number }): Promise<{ items: KvStoreRow[]; total: number }>
  kvDelete(tenantId: string, data: { namespace?: string; key: string }): Promise<boolean>
}

export async function createGenericDB(databaseUrl?: string): Promise<GenericDB> {
  const connStr = databaseUrl || process.env.DATABASE_URL || 'postgresql://generic_admin:generic123@127.0.0.1:5432/generic_backend'
  const pool = new pg.Pool({ connectionString: connStr })

  // ── Schema (raw SQL DDL — mirrors @db interfaces above) ──────────────
  const client = await pool.connect()
  try {
    await client.query('BEGIN')

    await client.query(`
      CREATE TABLE IF NOT EXISTS tenants (
        id UUID PRIMARY KEY,
        name VARCHAR(255) UNIQUE NOT NULL,
        display_name VARCHAR(255),
        is_active BOOLEAN DEFAULT true NOT NULL,
        created_at TIMESTAMP DEFAULT now() NOT NULL,
        updated_at TIMESTAMP DEFAULT now() NOT NULL
      );
      CREATE TABLE IF NOT EXISTS users (
        id UUID PRIMARY KEY,
        tenant_id UUID NOT NULL REFERENCES tenants(id),
        username VARCHAR(255) UNIQUE NOT NULL,
        password_hash TEXT NOT NULL,
        display_name VARCHAR(255),
        email VARCHAR(255),
        role VARCHAR(20) DEFAULT 'user' NOT NULL,
        parent_id UUID REFERENCES users(id),
        is_active BOOLEAN DEFAULT true NOT NULL,
        created_at TIMESTAMP DEFAULT now() NOT NULL,
        updated_at TIMESTAMP DEFAULT now() NOT NULL
      );
      CREATE TABLE IF NOT EXISTS user_groups (
        id UUID PRIMARY KEY,
        tenant_id UUID NOT NULL REFERENCES tenants(id),
        name VARCHAR(255) NOT NULL,
        description TEXT,
        created_at TIMESTAMP DEFAULT now() NOT NULL,
        updated_at TIMESTAMP DEFAULT now() NOT NULL
      );
      CREATE TABLE IF NOT EXISTS user_group_members (
        id UUID PRIMARY KEY,
        group_id UUID NOT NULL REFERENCES user_groups(id),
        user_id UUID NOT NULL REFERENCES users(id),
        joined_at TIMESTAMP DEFAULT now() NOT NULL,
        UNIQUE(group_id, user_id)
      );
      CREATE TABLE IF NOT EXISTS resources (
        id UUID PRIMARY KEY,
        tenant_id UUID NOT NULL REFERENCES tenants(id),
        resource_type VARCHAR(50) NOT NULL,
        resource_key VARCHAR(255) NOT NULL,
        display_name VARCHAR(255),
        description TEXT,
        created_at TIMESTAMP DEFAULT now() NOT NULL
      );
      CREATE TABLE IF NOT EXISTS group_resources (
        id UUID PRIMARY KEY,
        group_id UUID NOT NULL REFERENCES user_groups(id),
        resource_id UUID NOT NULL REFERENCES resources(id),
        assigned_at TIMESTAMP DEFAULT now() NOT NULL,
        UNIQUE(group_id, resource_id)
      );
      CREATE TABLE IF NOT EXISTS kv_store (
        id UUID PRIMARY KEY,
        tenant_id UUID NOT NULL REFERENCES tenants(id),
        namespace VARCHAR(255) DEFAULT 'default' NOT NULL,
        key TEXT NOT NULL,
        value JSONB NOT NULL,
        created_at TIMESTAMP DEFAULT now() NOT NULL,
        updated_at TIMESTAMP DEFAULT now() NOT NULL,
        UNIQUE(tenant_id, namespace, key)
      );
      CREATE INDEX IF NOT EXISTS idx_users_tenant ON users(tenant_id);
      CREATE INDEX IF NOT EXISTS idx_users_parent ON users(parent_id);
      CREATE INDEX IF NOT EXISTS idx_groups_tenant ON user_groups(tenant_id);
      CREATE INDEX IF NOT EXISTS idx_members_group ON user_group_members(group_id);
      CREATE INDEX IF NOT EXISTS idx_members_user ON user_group_members(user_id);
      CREATE INDEX IF NOT EXISTS idx_resources_tenant ON resources(tenant_id);
      CREATE INDEX IF NOT EXISTS idx_gr_group ON group_resources(group_id);
      CREATE INDEX IF NOT EXISTS idx_kv_tenant_ns ON kv_store(tenant_id, namespace);
      CREATE INDEX IF NOT EXISTS idx_kv_tenant_key ON kv_store(tenant_id, key);
    `)

    await client.query('COMMIT')
  } catch (e) {
    await client.query('ROLLBACK')
    throw e
  } finally {
    client.release()
  }

  // ── Query helpers ─────────────────────────────────────────────────────

  async function query(sql: string, params?: any[]) {
    return pool.query(sql, params)
  }

  // ── Auth ──────────────────────────────────────────────────────────────

  async function getUserByUsername(username: string): Promise<UserRow | undefined> {
    const { rows } = await query('SELECT * FROM users WHERE username = $1 AND is_active = true', [username])
    return rows[0] as UserRow | undefined
  }

  async function getUserById(id: string): Promise<UserRow | undefined> {
    const { rows } = await query('SELECT * FROM users WHERE id = $1', [id])
    return rows[0] as UserRow | undefined
  }

  // ── Tenants ────────────────────────────────────────────────────────────

  async function createTenant(data: { name: string; display_name?: string }): Promise<TenantRow> {
    const id = genId()
    const t = now()
    await query(
      'INSERT INTO tenants (id, name, display_name, is_active, created_at, updated_at) VALUES ($1,$2,$3,true,$4,$5)',
      [id, data.name, data.display_name || null, t, t]
    )
    return { id, name: data.name, display_name: data.display_name || null, is_active: true, created_at: t, updated_at: t }
  }

  // ── Users ──────────────────────────────────────────────────────────────

  async function listUsers(tenantId: string, opts: { page: number; pageSize: number }) {
    const offset = (opts.page - 1) * opts.pageSize
    const { rows: countRows } = await query('SELECT COUNT(*) as c FROM users WHERE tenant_id = $1', [tenantId])
    const total = parseInt(countRows[0].c)
    const { rows } = await query(
      'SELECT * FROM users WHERE tenant_id = $1 ORDER BY created_at ASC LIMIT $2 OFFSET $3',
      [tenantId, opts.pageSize, offset]
    )
    return { items: rows as UserRow[], total }
  }

  async function createUser(tenantId: string, data: { username: string; password: string; display_name?: string; email?: string; role: string; parent_id?: string }): Promise<UserRow> {
    const id = genId()
    const t = now()
    const ph = hashPassword(data.password)
    await query(
      'INSERT INTO users (id, tenant_id, username, password_hash, display_name, email, role, parent_id, is_active, created_at, updated_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,true,$9,$10)',
      [id, tenantId, data.username, ph, data.display_name || null, data.email || null, data.role, data.parent_id || null, t, t]
    )
    return { id, tenant_id: tenantId, username: data.username, password_hash: ph, display_name: data.display_name || null, email: data.email || null, role: data.role, parent_id: data.parent_id || null, is_active: true, created_at: t, updated_at: t }
  }

  async function updateUser(tenantId: string, id: string, data: Partial<{ display_name: string; email: string; role: string; parent_id: string; is_active: boolean }>): Promise<boolean> {
    const sets: string[] = ['updated_at = $1']
    const vals: any[] = [now()]
    let n = 2
    if (data.display_name !== undefined) { sets.push(`display_name = $${n++}`); vals.push(data.display_name) }
    if (data.email !== undefined) { sets.push(`email = $${n++}`); vals.push(data.email) }
    if (data.role !== undefined) { sets.push(`role = $${n++}`); vals.push(data.role) }
    if (data.parent_id !== undefined) { sets.push(`parent_id = $${n++}`); vals.push(data.parent_id) }
    if (data.is_active !== undefined) { sets.push(`is_active = $${n++}`); vals.push(data.is_active) }
    vals.push(tenantId, id)
    const { rowCount } = await query(`UPDATE users SET ${sets.join(', ')} WHERE tenant_id = $${n++} AND id = $${n++}`, vals)
    return rowCount !== null && rowCount > 0
  }

  async function deleteUser(tenantId: string, id: string): Promise<boolean> {
    const { rowCount } = await query('DELETE FROM users WHERE tenant_id = $1 AND id = $2', [tenantId, id])
    return rowCount !== null && rowCount > 0
  }

  async function getSubordinates(tenantId: string, parentId: string): Promise<UserRow[]> {
    const { rows } = await query('SELECT * FROM users WHERE tenant_id = $1 AND parent_id = $2', [tenantId, parentId])
    return rows as UserRow[]
  }

  // ── Groups ─────────────────────────────────────────────────────────────

  async function listGroups(tenantId: string, opts: { page: number; pageSize: number }) {
    const offset = (opts.page - 1) * opts.pageSize
    const { rows: countRows } = await query('SELECT COUNT(*) as c FROM user_groups WHERE tenant_id = $1', [tenantId])
    const total = parseInt(countRows[0].c)
    const { rows } = await query(
      'SELECT * FROM user_groups WHERE tenant_id = $1 ORDER BY created_at ASC LIMIT $2 OFFSET $3',
      [tenantId, opts.pageSize, offset]
    )
    return { items: rows as UserGroupRow[], total }
  }

  async function createGroup(tenantId: string, data: { name: string; description?: string }): Promise<UserGroupRow> {
    const id = genId()
    const t = now()
    await query(
      'INSERT INTO user_groups (id, tenant_id, name, description, created_at, updated_at) VALUES ($1,$2,$3,$4,$5,$6)',
      [id, tenantId, data.name, data.description || null, t, t]
    )
    return { id, tenant_id: tenantId, name: data.name, description: data.description || null, created_at: t, updated_at: t }
  }

  async function updateGroup(tenantId: string, id: string, data: Partial<{ name: string; description: string }>): Promise<boolean> {
    const sets: string[] = ['updated_at = $1']
    const vals: any[] = [now()]
    let n = 2
    if (data.name !== undefined) { sets.push(`name = $${n++}`); vals.push(data.name) }
    if (data.description !== undefined) { sets.push(`description = $${n++}`); vals.push(data.description) }
    vals.push(tenantId, id)
    const { rowCount } = await query(`UPDATE user_groups SET ${sets.join(', ')} WHERE tenant_id = $${n++} AND id = $${n++}`, vals)
    return rowCount !== null && rowCount > 0
  }

  async function deleteGroup(tenantId: string, id: string): Promise<boolean> {
    const { rowCount } = await query('DELETE FROM user_groups WHERE tenant_id = $1 AND id = $2', [tenantId, id])
    return rowCount !== null && rowCount > 0
  }

  async function addMember(groupId: string, userId: string): Promise<boolean> {
    const id = genId()
    const t = now()
    const { rowCount } = await query(
      'INSERT INTO user_group_members (id, group_id, user_id, joined_at) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING',
      [id, groupId, userId, t]
    )
    return rowCount !== null && rowCount > 0
  }

  async function removeMember(groupId: string, userId: string): Promise<boolean> {
    const { rowCount } = await query(
      'DELETE FROM user_group_members WHERE group_id = $1 AND user_id = $2',
      [groupId, userId]
    )
    return rowCount !== null && rowCount > 0
  }

  async function listMembers(groupId: string): Promise<UserGroupMemberRow[]> {
    const { rows } = await query('SELECT * FROM user_group_members WHERE group_id = $1', [groupId])
    return rows as UserGroupMemberRow[]
  }

  // ── Resources ──────────────────────────────────────────────────────────

  async function listResources(tenantId: string, opts: { page: number; pageSize: number }) {
    const offset = (opts.page - 1) * opts.pageSize
    const { rows: countRows } = await query('SELECT COUNT(*) as c FROM resources WHERE tenant_id = $1', [tenantId])
    const total = parseInt(countRows[0].c)
    const { rows } = await query(
      'SELECT * FROM resources WHERE tenant_id = $1 ORDER BY created_at ASC LIMIT $2 OFFSET $3',
      [tenantId, opts.pageSize, offset]
    )
    return { items: rows as ResourceRow[], total }
  }

  async function createResource(tenantId: string, data: { resource_type: string; resource_key: string; display_name?: string; description?: string }): Promise<ResourceRow> {
    const id = genId()
    const t = now()
    await query(
      'INSERT INTO resources (id, tenant_id, resource_type, resource_key, display_name, description, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7)',
      [id, tenantId, data.resource_type, data.resource_key, data.display_name || null, data.description || null, t]
    )
    return { id, tenant_id: tenantId, resource_type: data.resource_type, resource_key: data.resource_key, display_name: data.display_name || null, description: data.description || null, created_at: t }
  }

  async function deleteResource(tenantId: string, id: string): Promise<boolean> {
    const { rowCount } = await query('DELETE FROM resources WHERE tenant_id = $1 AND id = $2', [tenantId, id])
    return rowCount !== null && rowCount > 0
  }

  async function assignResourceToGroup(groupId: string, resourceId: string): Promise<boolean> {
    const id = genId()
    const t = now()
    const { rowCount } = await query(
      'INSERT INTO group_resources (id, group_id, resource_id, assigned_at) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING',
      [id, groupId, resourceId, t]
    )
    return rowCount !== null && rowCount > 0
  }

  async function removeResourceFromGroup(groupId: string, resourceId: string): Promise<boolean> {
    const { rowCount } = await query(
      'DELETE FROM group_resources WHERE group_id = $1 AND resource_id = $2',
      [groupId, resourceId]
    )
    return rowCount !== null && rowCount > 0
  }

  async function listGroupResources(groupId: string): Promise<ResourceRow[]> {
    const { rows } = await query(
      'SELECT r.* FROM resources r INNER JOIN group_resources gr ON r.id = gr.resource_id WHERE gr.group_id = $1',
      [groupId]
    )
    return rows as ResourceRow[]
  }

  // ── KV ─────────────────────────────────────────────────────────────────

  async function kvSet(tenantId: string, data: { namespace?: string; key: string; value: any }): Promise<KvStoreRow> {
    const ns = data.namespace || 'default'
    const t = now()
    // Upsert: try update first, insert if no rows affected
    const { rowCount } = await query(
      'UPDATE kv_store SET value = $1, updated_at = $2 WHERE tenant_id = $3 AND namespace = $4 AND key = $5',
      [JSON.stringify(data.value), t, tenantId, ns, data.key]
    )
    if (rowCount && rowCount > 0) {
      const { rows } = await query(
        'SELECT * FROM kv_store WHERE tenant_id = $1 AND namespace = $2 AND key = $3',
        [tenantId, ns, data.key]
      )
      return rows[0] as KvStoreRow
    }
    const id = genId()
    await query(
      'INSERT INTO kv_store (id, tenant_id, namespace, key, value, created_at, updated_at) VALUES ($1,$2,$3,$4,$5,$6,$7)',
      [id, tenantId, ns, data.key, JSON.stringify(data.value), t, t]
    )
    return { id, tenant_id: tenantId, namespace: ns, key: data.key, value: data.value, created_at: t, updated_at: t }
  }

  async function kvGet(tenantId: string, data: { namespace?: string; key: string }): Promise<KvStoreRow | undefined> {
    const ns = data.namespace || 'default'
    const { rows } = await query(
      'SELECT * FROM kv_store WHERE tenant_id = $1 AND namespace = $2 AND key = $3',
      [tenantId, ns, data.key]
    )
    return rows[0] as KvStoreRow | undefined
  }

  async function kvList(tenantId: string, data: { namespace?: string; prefix?: string; page: number; pageSize: number }) {
    const conditions = ['tenant_id = $1']
    const vals: any[] = [tenantId]
    let n = 2
    if (data.namespace) { conditions.push(`namespace = $${n++}`); vals.push(data.namespace) }
    if (data.prefix) { conditions.push(`key LIKE $${n++}`); vals.push(data.prefix + '%') }

    const where = 'WHERE ' + conditions.join(' AND ')
    const { rows: countRows } = await query(`SELECT COUNT(*) as c FROM kv_store ${where}`, vals)
    const total = parseInt(countRows[0].c)

    const offset = (data.page - 1) * data.pageSize
    const { rows } = await query(
      `SELECT * FROM kv_store ${where} ORDER BY key ASC LIMIT $${n++} OFFSET $${n++}`,
      [...vals, data.pageSize, offset]
    )
    return { items: rows as KvStoreRow[], total }
  }

  async function kvDelete(tenantId: string, data: { namespace?: string; key: string }): Promise<boolean> {
    const ns = data.namespace || 'default'
    const { rowCount } = await query(
      'DELETE FROM kv_store WHERE tenant_id = $1 AND namespace = $2 AND key = $3',
      [tenantId, ns, data.key]
    )
    return rowCount !== null && rowCount > 0
  }

  return {
    pool,
    close: () => pool.end(),
    getUserByUsername,
    getUserById,
    createTenant,
    listUsers,
    createUser,
    updateUser,
    deleteUser,
    getSubordinates,
    listGroups,
    createGroup,
    updateGroup,
    deleteGroup,
    addMember,
    removeMember,
    listMembers,
    listResources,
    createResource,
    deleteResource,
    assignResourceToGroup,
    removeResourceFromGroup,
    listGroupResources,
    kvSet,
    kvGet,
    kvList,
    kvDelete,
  }
}
