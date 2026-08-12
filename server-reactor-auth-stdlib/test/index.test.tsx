/**
 * server-reactor-auth-stdlib tests
 */

import { describe, it, expect, vi } from 'vitest'
import {
  JWTSessionSplitter,
  RequireAuth,
  verifyToken,
  signToken,
  decodeToken,
  useAuthUser,
  type JWTConfig,
} from '../src/index.js'
import {
  createReactorCenter,
  executeWriterAsync,
  useState,
  useRequest,
  deleteSubSession,
  type WriterNode,
} from 'server-reactor'
import { SignJWT, jwtVerify } from 'jose'

const SECRET = new TextEncoder().encode('test-secret-key-for-auth-stdlib-testing')
const config: JWTConfig = { secret: SECRET, algorithm: 'HS256' }

async function makeToken(sub: string, extra?: Record<string, any>): Promise<string> {
  return signToken({ sub, ...extra }, config, '1h')
}

function makeRequest(overrides?: Record<string, any>) {
  return {
    method: 'GET',
    url: '/',
    path: '/',
    query: {},
    headers: { ...overrides },
    params: {},
  }
}

// ── JWT Utilities ──────────────────────────────────────────────────────

describe('JWT utilities', () => {
  it('signToken creates a valid JWT', async () => {
    const token = await makeToken('user1')
    expect(token).toBeTruthy()
    expect(typeof token).toBe('string')
    expect(token.split('.').length).toBe(3)
  })

  it('verifyToken returns payload for valid token', async () => {
    const token = await makeToken('user1')
    const payload = await verifyToken(token, config)
    expect(payload).toBeTruthy()
    expect(payload!.sub).toBe('user1')
  })

  it('verifyToken returns null for invalid token', async () => {
    const payload = await verifyToken('invalid.token.here', config)
    expect(payload).toBeNull()
  })

  it('verifyToken returns null for wrong secret', async () => {
    const token = await makeToken('user1')
    const wrongConfig: JWTConfig = { secret: new TextEncoder().encode('wrong-secret'), algorithm: 'HS256' }
    const payload = await verifyToken(token, wrongConfig)
    expect(payload).toBeNull()
  })

  it('decodeToken returns payload without verification', async () => {
    const token = await makeToken('user1', { role: 'admin' })
    const decoded = decodeToken(token)
    expect(decoded).toBeTruthy()
    expect(decoded!.payload.sub).toBe('user1')
    expect(decoded!.payload.role).toBe('admin')
  })

  it('decodeToken returns null for malformed token', () => {
    const decoded = decodeToken('not-a-jwt')
    expect(decoded).toBeNull()
  })

  it('signToken with issuer and audience', async () => {
    const configWithMeta: JWTConfig = {
      secret: SECRET,
      algorithm: 'HS256',
      issuer: 'my-app',
      audience: 'my-api',
    }
    const token = await signToken({ sub: 'user1' }, configWithMeta, '1h')
    const payload = await verifyToken(token, configWithMeta)
    expect(payload!.iss).toBe('my-app')
    expect(payload!.aud).toBe('my-api')
  })
})

// ── JWTSessionSplitter ─────────────────────────────────────────────────

describe('JWTSessionSplitter', () => {
  it('renders child inside session with valid JWT', async () => {
    const token = await makeToken('alice')
    function Dashboard() {
      const [count] = useState(0)
      return <span>{count}</span>
    }
    function App() {
      return <JWTSessionSplitter config={config}><Dashboard /></JWTSessionSplitter>
    }
    const center = createReactorCenter('jwt-session')
    center.register(['request:http'], App)
    const [w] = await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: makeRequest({ authorization: `Bearer ${token}` }),
    })
    const result = await executeWriterAsync(w, {})
    expect(result.html).toBe('<span>0</span>')
    // Cleanup
    deleteSubSession('jwt:alice')
  })

  it('renders fallback when no Authorization header', async () => {
    function App() {
      return <JWTSessionSplitter config={config}><span>secret</span></JWTSessionSplitter>
    }
    const center = createReactorCenter('jwt-no-auth')
    center.register(['request:http'], App)
    const [w] = await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: makeRequest(),
    })
    const result = await executeWriterAsync(w, {})
    expect(result.html).toContain('Unauthorized')
  })

  it('renders fallback when token is invalid', async () => {
    function App() {
      return <JWTSessionSplitter config={config}><span>secret</span></JWTSessionSplitter>
    }
    const center = createReactorCenter('jwt-invalid')
    center.register(['request:http'], App)
    const [w] = await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: makeRequest({ authorization: 'Bearer invalid.token.here' }),
    })
    const result = await executeWriterAsync(w, {})
    expect(result.html).toContain('Invalid token')
  })

  it('different JWT subjects get isolated state', async () => {
    const tokenA = await makeToken('alice')
    const tokenB = await makeToken('bob')

    function Counter() {
      const [count, setCount] = useState(0)
      setCount(count + 1)
      return <span>{count}</span>
    }
    function App() {
      return <JWTSessionSplitter config={config}><Counter /></JWTSessionSplitter>
    }
    const center = createReactorCenter('jwt-isolate')
    center.register(['request:http'], App)

    // Alice first dispatch
    const [w1] = await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: makeRequest({ authorization: `Bearer ${tokenA}` }),
    })
    const r1 = await executeWriterAsync(w1, {})
    expect(r1.html).toBe('<span>0</span>')

    // Alice second dispatch
    const [w2] = await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: makeRequest({ authorization: `Bearer ${tokenA}` }),
    })
    const r2 = await executeWriterAsync(w2, {})
    expect(r2.html).toBe('<span>1</span>')

    // Bob first dispatch — independent state
    const [w3] = await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: makeRequest({ authorization: `Bearer ${tokenB}` }),
    })
    const r3 = await executeWriterAsync(w3, {})
    expect(r3.html).toBe('<span>0</span>')

    // Cleanup
    deleteSubSession('jwt:alice')
    deleteSubSession('jwt:bob')
  })

  it('custom sessionPrefix', async () => {
    const token = await makeToken('user1')
    function App() {
      return <JWTSessionSplitter config={config} sessionPrefix="user:"><span>ok</span></JWTSessionSplitter>
    }
    const center = createReactorCenter('jwt-prefix')
    center.register(['request:http'], App)
    const [w] = await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: makeRequest({ authorization: `Bearer ${token}` }),
    })
    const result = await executeWriterAsync(w, {})
    expect(result.html).toBe('<span>ok</span>')
    // Cleanup
    deleteSubSession('user:user1')
  })

  it('custom fallback', async () => {
    function App() {
      return <JWTSessionSplitter config={config} fallback={<span>please login</span>}><span>secret</span></JWTSessionSplitter>
    }
    const center = createReactorCenter('jwt-fallback')
    center.register(['request:http'], App)
    const [w] = await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: makeRequest(),
    })
    const result = await executeWriterAsync(w, {})
    expect(result.html).toBe('<span>please login</span>')
  })

  it('custom tokenExtractor', async () => {
    const token = await makeToken('user1')
    function App() {
      return <JWTSessionSplitter
        config={config}
        tokenExtractor={(req: any) => req?.headers?.['x-token']}
      ><span>ok</span></JWTSessionSplitter>
    }
    const center = createReactorCenter('jwt-extractor')
    center.register(['request:http'], App)
    const [w] = await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: makeRequest({ 'x-token': token }),
    })
    const result = await executeWriterAsync(w, {})
    expect(result.html).toBe('<span>ok</span>')
    deleteSubSession('jwt:user1')
  })
})

// ── RequireAuth ────────────────────────────────────────────────────────

describe('RequireAuth', () => {
  it('renders children with valid token', async () => {
    const token = await makeToken('user1')
    function App() {
      return <RequireAuth config={config}><span>protected</span></RequireAuth>
    }
    const center = createReactorCenter('require-auth')
    center.register(['request:http'], App)
    const [w] = await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: makeRequest({ authorization: `Bearer ${token}` }),
    })
    const result = await executeWriterAsync(w, {})
    expect(result.html).toBe('<span>protected</span>')
  })

  it('renders fallback without token', async () => {
    function App() {
      return <RequireAuth config={config} fallback={<span>denied</span>}><span>protected</span></RequireAuth>
    }
    const center = createReactorCenter('require-auth-no')
    center.register(['request:http'], App)
    const [w] = await center.dispatch({
      type: 'request:http', timestamp: Date.now(), source: 's',
      data: makeRequest(),
    })
    const result = await executeWriterAsync(w, {})
    expect(result.html).toBe('<span>denied</span>')
  })
})
