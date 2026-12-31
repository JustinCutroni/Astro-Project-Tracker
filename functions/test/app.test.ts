import { createHash, randomBytes } from 'node:crypto'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createApp, type Request } from '../src/app'
import { sign, signingKey } from '../src/oauth'
import { memoryStore } from './memoryStore'

// The whole connector over real HTTP, as Claude uses it: register, sign in
// with the passphrase, swap the code for tokens, then call tools.

const PASSPHRASE = 'correct horse battery staple'
const SECRET = 'x'.repeat(40)
const CALLBACK = 'https://claude.ai/api/mcp/auth_callback'

let server: Server
let origin: string
const store = memoryStore({
  projects: [{ id: 'p1', target: 'M31', status: 'planning', createdAt: '2026-01-01', updatedAt: '2026-01-01' } as { id: string }],
})

beforeAll(async () => {
  const handle = createApp({ passphrase: PASSPHRASE, signingSecret: SECRET, store, today: () => '2026-12-08', failedAttemptDelayMs: 0 })
  // Cloud Functions parses bodies before the handler runs; do the same here.
  server = createServer(async (req, res) => {
    const chunks: Buffer[] = []
    for await (const chunk of req) chunks.push(chunk as Buffer)
    const raw = Buffer.concat(chunks).toString('utf8')
    const type = req.headers['content-type'] ?? ''
    const r = req as Request
    if (raw && type.includes('json')) r.body = JSON.parse(raw)
    else if (raw && type.includes('urlencoded')) r.body = Object.fromEntries(new URLSearchParams(raw))
    await handle(r, res)
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
})

afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())))

// Test-only: the JSON answers this server gives are flat string maps.
const json = (res: Response) => res.json() as Promise<Record<string, string>>

const form = (data: Record<string, string>) => ({
  method: 'POST',
  headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
  body: new URLSearchParams(data).toString(),
})

async function register(redirectUris: string[] = [CALLBACK]) {
  return fetch(`${origin}/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ redirect_uris: redirectUris, client_name: 'Claude' }),
  })
}

async function signIn(passphrase = PASSPHRASE) {
  const { client_id } = await json(await register())
  const verifier = randomBytes(32).toString('base64url')
  const params = {
    response_type: 'code',
    client_id,
    redirect_uri: CALLBACK,
    code_challenge: createHash('sha256').update(verifier).digest('base64url'),
    code_challenge_method: 'S256',
    state: 'xyz',
  }
  const page = await fetch(`${origin}/authorize?${new URLSearchParams(params)}`)
  const answer = await fetch(`${origin}/authorize`, { ...form({ ...params, passphrase }), redirect: 'manual' })
  return { client_id, verifier, page, answer }
}

async function tokens() {
  const { client_id, verifier, answer } = await signIn()
  const code = new URL(answer.headers.get('location')!).searchParams.get('code')!
  const res = await fetch(
    `${origin}/token`,
    form({ grant_type: 'authorization_code', code, redirect_uri: CALLBACK, client_id, code_verifier: verifier }),
  )
  return { client_id, verifier, code, res, body: await json(res) }
}

describe('discovery', () => {
  it('answers an unsigned MCP call with 401 pointing at its metadata', async () => {
    const res = await fetch(`${origin}/mcp`, { method: 'POST' })
    expect(res.status).toBe(401)
    expect(res.headers.get('www-authenticate')).toBe(
      `Bearer resource_metadata="${origin}/.well-known/oauth-protected-resource/mcp"`,
    )
  })

  it('publishes resource and authorization server metadata', async () => {
    const resource = await json(await fetch(`${origin}/.well-known/oauth-protected-resource/mcp`))
    expect(resource).toMatchObject({ resource: `${origin}/mcp`, authorization_servers: [origin] })
    const as = await json(await fetch(`${origin}/.well-known/oauth-authorization-server`))
    expect(as).toMatchObject({ issuer: origin, code_challenge_methods_supported: ['S256'], registration_endpoint: `${origin}/register` })
  })
})

describe('sign-in', () => {
  it("registers only Claude's own callback addresses", async () => {
    expect((await register()).status).toBe(201)
    expect((await register(['http://localhost:33418/callback'])).status).toBe(201)
    expect((await register(['https://evil.example/callback'])).status).toBe(400)
    expect((await register([])).status).toBe(400)
  })

  it('shows the passphrase page, escaping what it was sent', async () => {
    const { page } = await signIn()
    expect(page.status).toBe(200)
    const html = await page.text()
    expect(html).toContain('claude.ai')
    expect(html).toContain('name="state" value="xyz"')
  })

  it('turns away a wrong passphrase', async () => {
    const { answer } = await signIn('wrong passphrase!!')
    expect(answer.status).toBe(401)
    expect(await answer.text()).toContain('That passphrase isn&#39;t right')
  })

  it('refuses an authorize request with a forged client or another return address', async () => {
    const forged = sign({ typ: 'client', redirectUris: ['https://evil.example/cb'] }, signingKey(SECRET, 'some other phrase'))
    const res = await fetch(`${origin}/authorize?${new URLSearchParams({ client_id: forged, redirect_uri: 'https://evil.example/cb', response_type: 'code' })}`)
    expect(res.status).toBe(400)
    const { client_id } = await json(await register())
    const other = await fetch(`${origin}/authorize?${new URLSearchParams({ client_id, redirect_uri: 'https://claude.com/api/mcp/auth_callback', response_type: 'code' })}`)
    expect(other.status).toBe(400)
  })

  it('swaps the code for tokens only with the right PKCE verifier', async () => {
    const { client_id, answer } = await signIn()
    const location = new URL(answer.headers.get('location')!)
    expect(location.origin + location.pathname).toBe(CALLBACK)
    expect(location.searchParams.get('state')).toBe('xyz')
    const code = location.searchParams.get('code')!
    const bad = await fetch(
      `${origin}/token`,
      form({ grant_type: 'authorization_code', code, redirect_uri: CALLBACK, client_id, code_verifier: 'a'.repeat(43) }),
    )
    expect(bad.status).toBe(400)
    expect((await json(bad)).error).toBe('invalid_grant')
  })

  it('issues tokens and refreshes them', async () => {
    const { client_id, res, body } = await tokens()
    expect(res.status).toBe(200)
    expect(body).toMatchObject({ token_type: 'Bearer', expires_in: 3600 })
    const refreshed = await fetch(`${origin}/token`, form({ grant_type: 'refresh_token', refresh_token: body.refresh_token, client_id }))
    expect(refreshed.status).toBe(200)
    expect((await json(refreshed)).access_token).toBeTruthy()
    const misused = await fetch(`${origin}/token`, form({ grant_type: 'refresh_token', refresh_token: body.access_token }))
    expect(misused.status).toBe(400)
  })

  it("won't accept a refresh token as an access token", async () => {
    const { body } = await tokens()
    const res = await fetch(`${origin}/mcp`, { method: 'POST', headers: { Authorization: `Bearer ${body.refresh_token}` } })
    expect(res.status).toBe(401)
  })
})

describe('tools over MCP', () => {
  async function connect() {
    const { body } = await tokens()
    const client = new Client({ name: 'test', version: '1' })
    await client.connect(
      new StreamableHTTPClientTransport(new URL(`${origin}/mcp`), {
        requestInit: { headers: { Authorization: `Bearer ${body.access_token}` } },
      }),
    )
    return client
  }

  it('lists the tools, with no delete tools', async () => {
    const client = await connect()
    const { tools } = await client.listTools()
    expect(tools.map((t) => t.name).sort()).toEqual([
      'add_frames',
      'add_session',
      'create_project',
      'get_evening',
      'get_project',
      'list_gear',
      'list_projects',
      'set_evening_order',
      'update_frames',
      'update_project',
      'update_session',
    ])
    await client.close()
  })

  it('reads and changes data, and returns problems as readable tool errors', async () => {
    const client = await connect()
    const list = await client.callTool({ name: 'list_projects', arguments: {} })
    expect(JSON.parse((list.content as { text: string }[])[0].text)[0]).toMatchObject({ id: 'p1', name: 'M31', capturedHours: 0 })

    const added = await client.callTool({ name: 'add_session', arguments: { projectId: 'p1', date: '2026-12-08' } })
    expect(added.isError).toBeFalsy()

    const evening = await client.callTool({ name: 'get_evening', arguments: { date: '2026-12-08' } })
    expect(JSON.parse((evening.content as { text: string }[])[0].text)).toMatchObject({ sessions: [{ project: 'M31' }], frameBatches: [] })

    const bad = await client.callTool({ name: 'add_session', arguments: { projectId: 'p1', date: 'tonight' } })
    expect(bad.isError).toBe(true)
    expect((bad.content as { text: string }[])[0].text).toContain('YYYY-MM-DD')

    const invalid = await client.callTool({ name: 'update_project', arguments: { projectId: 'p1', status: 'done' } })
    expect(invalid.isError).toBe(true)
    await client.close()
  })
})
