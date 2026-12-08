import { createHash, createHmac, timingSafeEqual } from 'node:crypto'

// The connector's sign-in, as pure functions. claude.ai connects to a custom
// connector with OAuth: it registers itself as a client, sends you to an
// "authorize" page, and swaps the code it gets back for tokens. This server is
// its own tiny authorization server whose only question is a passphrase that
// only the owner knows.
//
// Nothing is stored: client ids, codes and tokens are all signed with a key
// derived from the signing secret *and* the passphrase, so changing either one
// invalidates every client and token at once.

export const ACCESS_TOKEN_SECONDS = 60 * 60 // 1 hour
export const REFRESH_TOKEN_SECONDS = 90 * 24 * 60 * 60 // 90 days
export const CODE_SECONDS = 5 * 60

// claude.ai, Claude Desktop and mobile all come back through these; Claude
// Code uses a loopback address on a random port.
const HOSTED_REDIRECTS = ['https://claude.ai/api/mcp/auth_callback', 'https://claude.com/api/mcp/auth_callback']

export type TokenKind = 'client' | 'code' | 'access' | 'refresh'

export interface ClientClaims {
  typ: 'client'
  redirectUris: string[]
}

export interface CodeClaims {
  typ: 'code'
  client: string // fingerprint of the client id
  redirectUri: string
  challenge: string // PKCE S256 code challenge
  exp: number
}

export interface AccessClaims {
  typ: 'access'
  aud: string // the MCP endpoint URL the token is for
  exp: number
}

export interface RefreshClaims {
  typ: 'refresh'
  client: string
  aud: string
  exp: number
}

type Claims = ClientClaims | CodeClaims | AccessClaims | RefreshClaims

export function signingKey(signingSecret: string, passphrase: string): Buffer {
  return createHmac('sha256', signingSecret).update(`astro-mcp-v1:${passphrase}`).digest()
}

function base64url(data: Buffer | string): string {
  return Buffer.from(data).toString('base64url')
}

export function sign(claims: Claims, key: Buffer): string {
  const body = base64url(JSON.stringify(claims))
  const mac = base64url(createHmac('sha256', key).update(body).digest())
  return `${body}.${mac}`
}

// The token's claims if it is genuine, of the expected kind and not expired;
// otherwise undefined. Never throws on garbage input.
export function verify<K extends TokenKind>(
  token: unknown,
  kind: K,
  key: Buffer,
  nowSeconds: number,
): Extract<Claims, { typ: K }> | undefined {
  if (typeof token !== 'string' || token.length > 4096) return undefined
  const [body, mac, extra] = token.split('.')
  if (!body || !mac || extra !== undefined) return undefined
  const expected = createHmac('sha256', key).update(body).digest()
  const given = Buffer.from(mac, 'base64url')
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return undefined
  let claims: unknown
  try {
    claims = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'))
  } catch {
    return undefined
  }
  if (typeof claims !== 'object' || claims === null || (claims as Claims).typ !== kind) return undefined
  const exp = (claims as { exp?: unknown }).exp
  if (exp !== undefined && (typeof exp !== 'number' || exp <= nowSeconds)) return undefined
  return claims as Extract<Claims, { typ: K }>
}

// Short stand-in for a (long) client id inside codes and refresh tokens.
export function clientFingerprint(clientId: string): string {
  return createHash('sha256').update(clientId).digest('base64url').slice(0, 22)
}

export function passphraseMatches(given: unknown, passphrase: string): boolean {
  if (typeof given !== 'string') return false
  // Compare hashes so the comparison takes the same time whatever the lengths.
  const a = createHash('sha256').update(given).digest()
  const b = createHash('sha256').update(passphrase).digest()
  return timingSafeEqual(a, b)
}

// PKCE: the code verifier Claude sends at the token step must hash to the
// challenge it sent at the authorize step.
export function pkceMatches(verifier: unknown, challenge: string): boolean {
  if (typeof verifier !== 'string' || verifier.length < 43 || verifier.length > 128) return false
  const hashed = createHash('sha256').update(verifier).digest('base64url')
  return hashed.length === challenge.length && timingSafeEqual(Buffer.from(hashed), Buffer.from(challenge))
}

function isLoopback(url: URL): boolean {
  return url.protocol === 'http:' && (url.hostname === 'localhost' || url.hostname === '127.0.0.1')
}

// Only Claude's own callback addresses may receive a code, so a stranger who
// registers a client can't have codes sent to their own site.
export function isAllowedRedirect(uri: unknown): uri is string {
  if (typeof uri !== 'string') return false
  if (HOSTED_REDIRECTS.includes(uri)) return true
  try {
    return isLoopback(new URL(uri))
  } catch {
    return false
  }
}

// Whether a redirect URI in an authorize request matches one the client
// registered. Loopback addresses match on any port (RFC 8252), since Claude
// Code picks a new port each time.
export function redirectMatches(requested: string, registered: string[]): boolean {
  if (registered.includes(requested)) return true
  let req: URL
  try {
    req = new URL(requested)
  } catch {
    return false
  }
  if (!isLoopback(req)) return false
  return registered.some((r) => {
    try {
      const reg = new URL(r)
      return isLoopback(reg) && reg.hostname === req.hostname && reg.pathname === req.pathname
    } catch {
      return false
    }
  })
}

// --- Discovery documents ---

export function protectedResourceMetadata(origin: string) {
  return {
    resource: `${origin}/mcp`,
    authorization_servers: [origin],
    bearer_methods_supported: ['header'],
    resource_name: 'Astro Project Tracker',
  }
}

export function authorizationServerMetadata(origin: string) {
  return {
    issuer: origin,
    authorization_endpoint: `${origin}/authorize`,
    token_endpoint: `${origin}/token`,
    registration_endpoint: `${origin}/register`,
    response_types_supported: ['code'],
    grant_types_supported: ['authorization_code', 'refresh_token'],
    code_challenge_methods_supported: ['S256'],
    token_endpoint_auth_methods_supported: ['none'],
  }
}
