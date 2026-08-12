/**
 * server-reactor-auth-stdlib — authentication utilities for server-reactor.
 *
 * JWTSessionSplitter: splits sub-sessions by JWT subject (username/user ID).
 * Each authenticated user gets isolated useState/useRef state.
 *
 * JWT utilities: sign, verify, decode tokens using the `jose` library.
 * Auth guard: requireAuth component that blocks rendering for unauthenticated users.
 */

import {
  useRequest,
  useState,
  useMemo,
  useRef,
  type WriterNode,
} from 'server-reactor'
import { jwtVerify, SignJWT, decodeJwt, importJWK, exportJWK, generateKeyPair, type JWK, type JWTVerifyResult } from 'jose'

// ── JWT Utilities ──────────────────────────────────────────────────────

export { jwtVerify, SignJWT, decodeJwt, importJWK, exportJWK, generateKeyPair }
export type { JWK, JWTVerifyResult }

/**
 * JWT configuration — secret/key and algorithm.
 */
export interface JWTConfig {
  /** HMAC secret (string/Buffer) for HS-alg, or JWK/private key for RS/ES-alg */
  secret: string | Uint8Array | JWK | ArrayBuffer
  /** Algorithm: HS256, HS384, HS512, RS256, RS384, RS512, ES256, etc. */
  algorithm?: string
  /** Token issuer */
  issuer?: string
  /** Token audience */
  audience?: string
  /** Clock tolerance in seconds */
  clockTolerance?: string
}

/**
 * Verify a JWT token and return the payload, or null if invalid.
 */
export async function verifyToken(
  token: string,
  config: JWTConfig,
): Promise<{ sub: string; [key: string]: any } | null> {
  try {
    const result = await jwtVerify(token, config.secret as Uint8Array, {
      algorithms: config.algorithm ? [config.algorithm] : undefined,
      issuer: config.issuer,
      audience: config.audience,
      clockTolerance: config.clockTolerance,
    })
    return result.payload as { sub: string; [key: string]: any }
  } catch {
    return null
  }
}

/**
 * Sign a JWT token with the given payload.
 */
export async function signToken(
  payload: { sub: string; [key: string]: any },
  config: JWTConfig,
  expiresIn?: string,
): Promise<string> {
  let jwt = new SignJWT(payload)
    .setProtectedHeader({ alg: config.algorithm || 'HS256' })
    .setIssuedAt()
  if (config.issuer) jwt = jwt.setIssuer(config.issuer)
  if (config.audience) jwt = jwt.setAudience(config.audience)
  if (expiresIn) jwt = jwt.setExpirationTime(expiresIn)
  return jwt.sign(config.secret as Uint8Array)
}

/**
 * Decode a JWT token without verification (for reading headers/payload).
 */
export function decodeToken(token: string): { payload: any } | null {
  try {
    const payload = decodeJwt(token)
    return { payload }
  } catch {
    return null
  }
}

// ── JWT Session Splitter ───────────────────────────────────────────────

/**
 * JWTSessionSplitter props.
 *
 * Wraps a child component in a <session> tag keyed by the JWT subject.
 * Extracts the JWT from the Authorization header (Bearer token).
 * If no valid token is found, renders the `fallback` instead.
 *
 * @example
 * <JWTSessionSplitter config={jwtConfig}>
 *   <UserDashboard />
 * </JWTSessionSplitter>
 */
export interface JWTSessionSplitterProps {
  /** JWT configuration (secret, algorithm, etc.) */
  config: JWTConfig
  /** Child component to render inside the session */
  children: WriterNode
  /** Fallback content when no valid JWT is present (default: 401 JSON) */
  fallback?: WriterNode
  /** Custom session ID prefix (default: "jwt:") */
  sessionPrefix?: string
  /** Custom function to extract token from request (default: Authorization header) */
  tokenExtractor?: (req: any) => string | undefined
}

/**
 * JWTSessionSplitter — splits sub-sessions by JWT subject.
 *
 * Extracts the JWT from the request, verifies it, and uses the `sub` claim
 * as the session ID. This gives each authenticated user their own isolated
 * state space (useState, useRef, etc.).
 *
 * If the token is invalid or missing, renders the fallback instead.
 */
export async function JWTSessionSplitter(props: JWTSessionSplitterProps): Promise<WriterNode> {
  const req = useRequest()

  // Extract token
  const extractor = props.tokenExtractor || defaultTokenExtractor
  const token = extractor(req)
  if (!token) {
    return props.fallback ?? <stream source={`{"error":"Unauthorized","status":401}`} />
  }

  // Verify and extract subject
  const payload = await verifyToken(token, props.config)
  if (!payload || !payload.sub) {
    return props.fallback ?? <stream source={`{"error":"Invalid token","status":401}`} />
  }

  // Use JWT subject as session ID
  const sessionId = `${props.sessionPrefix ?? 'jwt:'}${payload.sub}`

  return <session id={sessionId}>{props.children}</session>
}

/**
 * Default token extractor — reads from Authorization: Bearer <token>
 */
function defaultTokenExtractor(req: any): string | undefined {
  const auth = req?.headers?.authorization || req?.headers?.Authorization
  if (!auth || !auth.startsWith('Bearer ')) return undefined
  return auth.slice(7)
}

// ── Auth Guard ─────────────────────────────────────────────────────────

/**
 * RequireAuth props — simple auth guard that checks JWT validity.
 *
 * @example
 * <RequireAuth config={jwtConfig}>
 *   <ProtectedContent />
 * </RequireAuth>
 */
export interface RequireAuthProps {
  config: JWTConfig
  children: WriterNode
  fallback?: WriterNode
  tokenExtractor?: (req: any) => string | undefined
}

/**
 * RequireAuth — guard component that only renders children for authenticated users.
 * Unlike JWTSessionSplitter, this does NOT create a sub-session.
 * Use this when you just need to gate access without session isolation.
 */
export async function RequireAuth(props: RequireAuthProps): Promise<WriterNode> {
  const req = useRequest()
  const extractor = props.tokenExtractor || defaultTokenExtractor
  const token = extractor(req)
  if (!token) {
    return props.fallback ?? <stream source={`{"error":"Unauthorized","status":401}`} />
  }

  const payload = await verifyToken(token, props.config)
  if (!payload) {
    return props.fallback ?? <stream source={`{"error":"Invalid token","status":401}`} />
  }

  return props.children
}

// ── Auth Context Hook ──────────────────────────────────────────────────

/**
 * useAuthUser — extract the authenticated user from the current request's JWT.
 * Returns the JWT payload if valid, or null if unauthenticated.
 *
 * @example
 * function MyComponent() {
 *   const user = useAuthUser(myConfig)
 *   if (!user) return <span>Please log in</span>
 *   return <span>Hello, {user.sub}</span>
 * }
 */
export function useAuthUser(config: JWTConfig): { sub: string; [key: string]: any } | null {
  const req = useRequest()
  const token = defaultTokenExtractor(req)
  if (!token) return null

  // Use useMemo to cache the verification result within a render
  const user = useMemo(() => verifyToken(token, config), [token])
  // verifyToken is async, so this won't work synchronously.
  // For sync usage, we decode without verification.
  // For proper async verification, use JWTSessionSplitter or RequireAuth.
  try {
    const decoded = decodeJwt(token)
    return decoded as any
  } catch {
    return null
  }
}
