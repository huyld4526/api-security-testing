import { createHash, randomBytes } from 'node:crypto'
import { blankRequest, type OAuth } from '../../../shared/client/model.ts'
import { buildWire, fill, RequestProblem, type Lookup } from '../../../shared/client/wire.ts'
import { exchange, type Resolve } from './exchange.ts'

type Token = { access: string; refresh: string | null; expires: number }
type Pending = { owner: string; auth: OAuth; verifier: string; redirect: string; created: number }

// Tokens stay in the memory of this process: they are never stored and never shown.
export class OAuthTokens {
  private readonly tokens = new Map<string, Token>()
  private readonly pending = new Map<string, Pending>()

  resolve(auth: OAuth, lookup: Lookup): OAuth {
    const missing = new Set<string>()
    const ready = Object.fromEntries(Object.entries(auth).map(([key, value]) => [key, fill(value, lookup, missing)])) as OAuth
    if (missing.size) throw new RequestProblem(`These variables have no value: ${[...missing].join(', ')}.`)
    return ready
  }
  private key(owner: string, auth: OAuth) { return createHash('sha256').update(JSON.stringify([owner, Object.entries(auth).sort()])).digest('hex') }
  has(owner: string, auth: OAuth) { const token = this.tokens.get(this.key(owner, auth)); return Boolean(token && (token.expires > Date.now() || token.refresh)) }
  forget(owner: string, auth: OAuth) { this.tokens.delete(this.key(owner, auth)) }

  private async ask(auth: OAuth, fields: Record<string, string>, resolve: Resolve, signal: AbortSignal): Promise<Token> {
    if (!auth.token_url) throw new RequestProblem('Enter the token address of the OAuth 2.0 server.')
    // A public client has no secret and names itself in the body.
    const inHeader = auth.client_auth === 'header' && Boolean(auth.client_secret)
    const form = { ...fields, ...auth.scope && fields.grant_type !== 'authorization_code' && { scope: auth.scope }, ...!inHeader && { client_id: auth.client_id, ...auth.client_secret && { client_secret: auth.client_secret } } }
    const wire = buildWire({ ...blankRequest(), method: 'POST', url: auth.token_url, headers: [{ key: 'Accept', value: 'application/json', enabled: true }],
      body: { type: 'form', fields: Object.entries(form).map(([key, value]) => ({ key, value, enabled: true })) } },
    inHeader ? { type: 'basic', username: encodeURIComponent(auth.client_id), password: encodeURIComponent(auth.client_secret) } : { type: 'none' }, () => undefined)
    const { response } = await exchange(wire, { redirects: false, cookies: [], resolve, signal, timeout: 30_000 })
    let answer: Record<string, unknown> = {}
    try { answer = JSON.parse(response.body) as Record<string, unknown> } catch { /* reported below */ }
    if (typeof answer?.access_token !== 'string') {
      const reason = typeof answer?.error === 'string' ? answer.error.replace(/[^\w .-]/g, '').slice(0, 80) : ''
      throw new RequestProblem(`The OAuth 2.0 server did not give a token (HTTP ${response.status}${reason && `, ${reason}`}).`)
    }
    const life = Number(answer.expires_in)
    return { access: answer.access_token, refresh: typeof answer.refresh_token === 'string' ? answer.refresh_token : null,
      // Renewed a little early, so a token does not end on its way.
      expires: Date.now() + (Number.isFinite(life) && life > 0 ? Math.max(life - 30, life / 2) : 3600) * 1000 }
  }

  async token(owner: string, auth: OAuth, resolve: Resolve, signal: AbortSignal): Promise<string> {
    const key = this.key(owner, auth)
    const known = this.tokens.get(key)
    if (known && known.expires > Date.now()) return known.access
    let token: Token | null = null
    if (known?.refresh) {
      token = await this.ask(auth, { grant_type: 'refresh_token', refresh_token: known.refresh }, resolve, signal).catch(() => null)
      if (token) token.refresh ??= known.refresh
    }
    if (!token) {
      if (auth.grant === 'authorization_code') { this.tokens.delete(key); throw new RequestProblem('Sign in to the OAuth 2.0 server first.') }
      token = await this.ask(auth, auth.grant === 'password' ? { grant_type: 'password', username: auth.username, password: auth.password } : { grant_type: 'client_credentials' }, resolve, signal)
    }
    this.keep(key, token)
    return token.access
  }
  private keep(key: string, token: Token) {
    if (this.tokens.size > 5000) this.tokens.delete(this.tokens.keys().next().value!)
    this.tokens.set(key, token)
  }

  start(owner: string, auth: OAuth, redirect: string) {
    const address = URL.parse(auth.authorize_url)
    if (!address || !['http:', 'https:'].includes(address.protocol)) throw new RequestProblem('Enter the sign-in address of the OAuth 2.0 server.')
    for (const [state, item] of this.pending) if (Date.now() - item.created > 600_000) this.pending.delete(state)
    const state = randomBytes(24).toString('base64url')
    const verifier = randomBytes(48).toString('base64url')
    this.pending.set(state, { owner, auth, verifier, redirect, created: Date.now() })
    for (const [name, value] of Object.entries({ response_type: 'code', client_id: auth.client_id, redirect_uri: redirect, state, ...auth.scope && { scope: auth.scope },
      code_challenge: createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256' })) address.searchParams.set(name, value)
    return address.href
  }
  async finish(owner: string, state: string, code: string, resolve: Resolve, signal: AbortSignal) {
    const waiting = this.pending.get(state)
    this.pending.delete(state)
    if (!waiting || waiting.owner !== owner || Date.now() - waiting.created > 600_000) throw new RequestProblem('This sign-in is no longer valid. Start it again.')
    const token = await this.ask(waiting.auth, { grant_type: 'authorization_code', code, redirect_uri: waiting.redirect, code_verifier: waiting.verifier }, resolve, signal)
    this.keep(this.key(owner, waiting.auth), token)
  }
}
