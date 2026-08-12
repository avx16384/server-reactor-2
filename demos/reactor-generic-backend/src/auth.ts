/**
 * Auth module — sync JWT sign/verify (API-compatible with Rust generic-backend).
 */

import crypto from 'node:crypto'
import { verifyPassword } from './db.js'

const JWT_SECRET = process.env.JWT_SECRET || 'generic-backend-secret-change-in-prod'

export interface Claims {
  sub: string        // user id
  tenant_id: string  // tenant id
  role: string       // super_admin | admin | user
  exp: number        // unix timestamp
}

function b64url(buf: Buffer): string {
  return buf.toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_')
}

function b64urlDecode(s: string): Buffer {
  let padded = s.replace(/-/g, '+').replace(/_/g, '/')
  while (padded.length % 4) padded += '='
  return Buffer.from(padded, 'base64')
}

export function signJWT(payload: Omit<Claims, 'exp'> & { exp?: number }): string {
  const now = Math.floor(Date.now() / 1000)
  const claims: Claims = { ...payload, exp: payload.exp || now + 86400 * 7 }
  const header = b64url(Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })))
  const body = b64url(Buffer.from(JSON.stringify(claims)))
  const sig = crypto.createHmac('sha256', JWT_SECRET).update(`${header}.${body}`).digest()
  return `${header}.${body}.${b64url(sig)}`
}

export function verifyJWT(token: string): Claims | null {
  const parts = token.split('.')
  if (parts.length !== 3) return null
  const [header, body, sig] = parts
  const expected = b64url(crypto.createHmac('sha256', JWT_SECRET).update(`${header}.${body}`).digest())
  if (sig !== expected) return null
  try {
    const claims: Claims = JSON.parse(b64urlDecode(body).toString())
    if (claims.exp && claims.exp < Math.floor(Date.now() / 1000)) return null
    return claims
  } catch {
    return null
  }
}

export function extractClaimsFromHeaders(headers: Record<string, string | string[] | undefined>): Claims | null {
  const auth = headers['authorization'] || headers['Authorization']
  if (!auth || typeof auth !== 'string') return null
  const match = auth.match(/^Bearer\s+(.+)$/i)
  if (!match) return null
  return verifyJWT(match[1])
}

export interface UserInfo {
  id: string
  tenant_id: string
  username: string
  display_name: string | null
  email: string | null
  role: string
  parent_id: string | null
}
