import type { IncomingMessage, ServerResponse } from 'node:http'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import { authorizePage, errorPage } from './authorizePage'
import {
  ACCESS_TOKEN_SECONDS,
  CODE_SECONDS,
  REFRESH_TOKEN_SECONDS,
  authorizationServerMetadata,
  clientFingerprint,
  isAllowedRedirect,
  passphraseMatches,
  pkceMatches,
  protectedResourceMetadata,
  redirectMatches,
  sign,
  signingKey,
  verify,
} from './oauth'
import type { Store } from './store'
import { trackerServer } from './tools'

// Routes every request the connector gets: OAuth discovery and sign-in, then
// the MCP endpoint itself at /mcp. Requests arrive with their body already
// parsed (Cloud Functions does that), as JSON or form fields.

export interface AppConfig {
  passphrase: string
  signingSecret: string
  store: Store
  today: () => string
  failedAttemptDelayMs?: number
}

export type Request = IncomingMessage & { body?: unknown }

const MIN_PASSPHRASE = 12
const MIN_SIGNING_SECRET = 32

function send(res: ServerResponse, status: number, body: unknown, headers: Record<string, string> = {}) {
  const isHtml = typeof body === 'string'
  res.writeHead(status, {
    'Content-Type': isHtml ? 'text/html; charset=utf-8' : 'application/json',
    'Cache-Control': 'no-store',
    ...(isHtml ? { 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'" } : {}),
    ...headers,
  })
  res.end(isHtml ? body : JSON.stringify(body))
}

function oauthError(res: ServerResponse, error: string, description: string, status = 400) {
  send(res, status, { error, error_description: description })
}

// The address this server is being reached at, e.g. https://mcp-abc-uc.a.run.app.
// Its routes must sit at the root of that address, which is why setup uses
// the function's own run.app URL rather than the cloudfunctions.net one.
function originOf(req: Request): string {
  const host = String(req.headers['x-forwarded-host'] ?? req.headers.host ?? 'localhost').split(',')[0].trim()
  const proto = String(req.headers['x-forwarded-proto'] ?? (host.startsWith('localhost') || host.startsWith('127.0.0.1') ? 'http' : 'https'))
    .split(',')[0]
    .trim()
  return `${proto}://${host}`
}

function fields(body: unknown): Record<string, string> {
  if (typeof body !== 'object' || body === null) return {}
  return Object.fromEntries(
    Object.entries(body).filter((entry): entry is [string, string] => typeof entry[1] === 'string'),
  )
}

const nowSeconds = () => Math.floor(Date.now() / 1000)

export function createApp(config: AppConfig) {
  if (config.passphrase.length < MIN_PASSPHRASE) {
    throw new Error(`MCP_PASSPHRASE must be at least ${MIN_PASSPHRASE} characters.`)
  }
  if (config.signingSecret.length < MIN_SIGNING_SECRET) {
    throw new Error(`MCP_SIGNING_SECRET must be at least ${MIN_SIGNING_SECRET} characters.`)
  }
  const key = signingKey(config.signingSecret, config.passphrase)
  const delay = config.failedAttemptDelayMs ?? 1500

  function issueTokens(origin: string, client: string) {
    const now = nowSeconds()
    return {
      access_token: sign({ typ: 'access', aud: `${origin}/mcp`, exp: now + ACCESS_TOKEN_SECONDS }, key),
      token_type: 'Bearer',
      expires_in: ACCESS_TOKEN_SECONDS,
      refresh_token: sign({ typ: 'refresh', client, aud: `${origin}/mcp`, exp: now + REFRESH_TOKEN_SECONDS }, key),
    }
  }

  // The authorize request's client and redirect, if they check out.
  function checkAuthorize(params: Record<string, string>): string | undefined {
    const client = verify(params.client_id, 'client', key, nowSeconds())
    if (!client) return 'This connection request is out of date. Remove the connector in Claude and add it again.'
    if (!params.redirect_uri || !redirectMatches(params.redirect_uri, client.redirectUris)) {
      return "The return address doesn't match the one Claude registered."
    }
    if (params.response_type !== 'code') return 'Unsupported response type.'
    if (params.code_challenge_method !== 'S256' || !/^[A-Za-z0-9_-]{43}$/.test(params.code_challenge ?? '')) {
      return 'The request is missing its PKCE challenge.'
    }
    return undefined
  }

  const AUTH_PARAMS = ['response_type', 'client_id', 'redirect_uri', 'code_challenge', 'code_challenge_method', 'state', 'scope', 'resource']
  const pick = (all: Record<string, string>) =>
    Object.fromEntries(AUTH_PARAMS.filter((p) => all[p] !== undefined).map((p) => [p, all[p]]))

  async function authorize(req: Request, res: ServerResponse, origin: string) {
    const isPost = req.method === 'POST'
    const all = isPost ? fields(req.body) : Object.fromEntries(new URL(req.url ?? '/', origin).searchParams)
    const params = pick(all)
    const problem = checkAuthorize(params)
    if (problem) return send(res, 400, errorPage(problem))
    const redirectHost = new URL(params.redirect_uri).host

    if (!isPost) return send(res, 200, authorizePage({ params, redirectHost }))

    if (!passphraseMatches(all.passphrase, config.passphrase)) {
      // Slows down anyone guessing.
      await new Promise((r) => setTimeout(r, delay))
      return send(res, 401, authorizePage({ params, redirectHost, error: "That passphrase isn't right." }))
    }

    const code = sign(
      {
        typ: 'code',
        client: clientFingerprint(params.client_id),
        redirectUri: params.redirect_uri,
        challenge: params.code_challenge,
        exp: nowSeconds() + CODE_SECONDS,
      },
      key,
    )
    const target = new URL(params.redirect_uri)
    target.searchParams.set('code', code)
    if (params.state) target.searchParams.set('state', params.state)
    res.writeHead(302, { Location: target.toString(), 'Cache-Control': 'no-store' })
    res.end()
  }

  function register(req: Request, res: ServerResponse) {
    const body = (typeof req.body === 'object' && req.body !== null ? req.body : {}) as { redirect_uris?: unknown }
    const uris = body.redirect_uris
    if (!Array.isArray(uris) || uris.length === 0 || uris.length > 10 || !uris.every(isAllowedRedirect)) {
      return oauthError(res, 'invalid_redirect_uri', "Only Claude's own callback addresses can connect.")
    }
    const clientId = sign({ typ: 'client', redirectUris: uris }, key)
    send(res, 201, {
      client_id: clientId,
      client_id_issued_at: nowSeconds(),
      redirect_uris: uris,
      token_endpoint_auth_method: 'none',
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
    })
  }

  function token(req: Request, res: ServerResponse, origin: string) {
    const body = fields(req.body)
    const now = nowSeconds()
    if (body.grant_type === 'authorization_code') {
      const code = verify(body.code, 'code', key, now)
      if (
        !code ||
        !body.client_id ||
        code.client !== clientFingerprint(body.client_id) ||
        code.redirectUri !== body.redirect_uri ||
        !pkceMatches(body.code_verifier, code.challenge)
      ) {
        return oauthError(res, 'invalid_grant', 'The code is invalid or expired.')
      }
      return send(res, 200, issueTokens(origin, code.client))
    }
    if (body.grant_type === 'refresh_token') {
      const refresh = verify(body.refresh_token, 'refresh', key, now)
      if (!refresh || refresh.aud !== `${origin}/mcp` || (body.client_id && refresh.client !== clientFingerprint(body.client_id))) {
        return oauthError(res, 'invalid_grant', 'The refresh token is invalid or expired.')
      }
      return send(res, 200, issueTokens(origin, refresh.client))
    }
    return oauthError(res, 'unsupported_grant_type', 'Use authorization_code or refresh_token.')
  }

  async function mcp(req: Request, res: ServerResponse, origin: string) {
    const header = String(req.headers.authorization ?? '')
    const bearer = header.startsWith('Bearer ') ? header.slice(7).trim() : undefined
    const access = verify(bearer, 'access', key, nowSeconds())
    if (!access || access.aud !== `${origin}/mcp`) {
      return send(res, 401, { error: 'invalid_token' }, {
        'WWW-Authenticate': `Bearer resource_metadata="${origin}/.well-known/oauth-protected-resource/mcp"`,
      })
    }
    if (req.method !== 'POST') return send(res, 405, { error: 'Use POST.' }, { Allow: 'POST' })

    // Stateless: a fresh server for every request, so nothing is shared
    // between calls or kept between function instances.
    const server = trackerServer(config.store, config.today)
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true })
    res.on('close', () => {
      void transport.close()
      void server.close()
    })
    await server.connect(transport)
    await transport.handleRequest(req, res, req.body)
  }

  return async function handle(req: Request, res: ServerResponse): Promise<void> {
    const origin = originOf(req)
    const path = new URL(req.url ?? '/', 'http://x').pathname
    try {
      if (req.method === 'GET' && path.startsWith('/.well-known/oauth-protected-resource')) {
        return send(res, 200, protectedResourceMetadata(origin))
      }
      if (
        req.method === 'GET' &&
        (path.startsWith('/.well-known/oauth-authorization-server') || path.startsWith('/.well-known/openid-configuration'))
      ) {
        return send(res, 200, authorizationServerMetadata(origin))
      }
      if (path === '/register' && req.method === 'POST') return register(req, res)
      if (path === '/authorize' && (req.method === 'GET' || req.method === 'POST')) return await authorize(req, res, origin)
      if (path === '/token' && req.method === 'POST') return token(req, res, origin)
      if (path === '/mcp') return await mcp(req, res, origin)
      return send(res, 404, { error: 'Not found' })
    } catch (err) {
      console.error('Request failed:', err)
      if (!res.headersSent) send(res, 500, { error: 'Something went wrong on the server.' })
    }
  }
}
