import { Router, type Response } from 'express'
import type { Pool } from 'pg'
import { z } from 'zod'
import { addItemSchema, authSchema, collectionChangeSchema, environmentSchema, itemChangeSchema, itemMoveSchema, newCollectionSchema, sendSchema, type OAuth, type SendResult } from '../../../shared/client/model.ts'
import { buildWire, type Lookup } from '../../../shared/client/wire.ts'
import { SecretError } from '../access/vault.ts'
import { currentUser, requireRole } from '../auth/session.ts'
import { AddressError, resolveTarget } from '../targets/address.ts'
import { exchange, problemOf, type Resolve } from './exchange.ts'
import { OAuthTokens } from './oauth.ts'
import { addCollection, addItem, changeCollection, changeItem, clearHistory, listCollections, listEnvironments, listHistory, listRequests, moveItem, noteServer, readCollection, remember, removeCollection, removeEnvironment, removeItem, saveEnvironment, secretsOf } from './store.ts'

const oauthSchema = z.strictObject({ auth: authSchema, variables: z.record(z.string().max(200), z.string().max(200_000)), environment_id: z.guid().nullable() })
// The same rule as for tests: this machine, private networks, and what the operator lists.
const policy: Resolve = url => resolveTarget(url.origin)

export function clientRoutes(pool: Pool) {
  const router = Router()
  const tokens = new OAuthTokens()
  const analyst = requireRole('ANALYST')
  const id = (value: unknown) => z.guid().safeParse(value).data ?? null
  const missing = (res: Response) => res.status(404).json({ error: 'Not found.' })
  const invalid = (res: Response, error?: z.ZodError) => res.status(400).json({ error: `Check the input: ${error?.issues[0]?.path.join('.') || 'format'}.` })
  const conflict = (res: Response) => res.status(409).json({ error: 'Someone else changed this in the meantime. Reload it before saving.' })

  router.get('/collections', async (_req, res) => { res.json(await listCollections(pool)) })
  router.get('/requests', async (_req, res) => { res.json(await listRequests(pool)) })
  router.get('/collections/:id', async (req, res) => {
    const found = id(req.params.id)
    const collection = found && await readCollection(pool, found)
    return collection ? res.json(collection) : missing(res)
  })
  router.post('/collections', analyst, async (req, res) => {
    const input = newCollectionSchema.safeParse(req.body)
    if (!input.success) return invalid(res, input.error)
    return res.status(201).json(await readCollection(pool, await addCollection(pool, currentUser(res).id, input.data)))
  })
  router.put('/collections/:id', analyst, async (req, res) => {
    const found = id(req.params.id)
    const input = collectionChangeSchema.safeParse(req.body)
    if (!found || !input.success) return invalid(res, input.error)
    if (!await changeCollection(pool, found, input.data)) return await readCollection(pool, found) ? conflict(res) : missing(res)
    return res.json(await readCollection(pool, found))
  })
  router.delete('/collections/:id', analyst, async (req, res) => {
    const found = id(req.params.id)
    return found && await removeCollection(pool, currentUser(res).id, found) ? res.json({ ok: true }) : missing(res)
  })
  router.post('/collections/:id/items', analyst, async (req, res) => {
    const found = id(req.params.id)
    const input = addItemSchema.safeParse(req.body)
    if (!found || !input.success) return invalid(res, input.error)
    const added = await addItem(pool, found, input.data.parent_id, input.data.item)
    return added ? res.status(201).json({ id: added }) : missing(res)
  })
  router.put('/items/:id', analyst, async (req, res) => {
    const found = id(req.params.id)
    const input = itemChangeSchema.safeParse(req.body)
    if (!found || !input.success) return invalid(res, input.error)
    const saved = await changeItem(pool, currentUser(res).id, found, input.data)
    return saved === 'missing' ? missing(res) : saved === 'conflict' ? conflict(res) : saved === 'invalid' ? invalid(res) : res.json(saved)
  })
  router.post('/items/:id/move', analyst, async (req, res) => {
    const found = id(req.params.id)
    const input = itemMoveSchema.safeParse(req.body)
    if (!found || !input.success) return invalid(res, input.error)
    const outcome = await moveItem(pool, found, input.data.parent_id, input.data.before_id)
    return outcome === 'missing' ? missing(res) : outcome === 'invalid' ? invalid(res) : res.json({ ok: true })
  })
  router.delete('/items/:id', analyst, async (req, res) => {
    const found = id(req.params.id)
    return found && await removeItem(pool, found) ? res.json({ ok: true }) : missing(res)
  })

  router.get('/environments', async (_req, res) => { res.json(await listEnvironments(pool, currentUser(res).id)) })
  async function save(res: Response, environment: string | null, body: unknown) {
    const input = environmentSchema.safeParse(body)
    if (!input.success) return invalid(res, input.error)
    try {
      const saved = await saveEnvironment(pool, currentUser(res).id, environment, input.data)
      if (saved === 'missing') return missing(res)
      if (saved === 'conflict') return conflict(res)
      return res.status(environment ? 200 : 201).json((await listEnvironments(pool, currentUser(res).id)).find(item => item.id === saved))
    } catch (error) {
      if (error instanceof SecretError) return res.status(422).json({ error: error.message })
      throw error
    }
  }
  router.post('/environments', analyst, (req, res) => save(res, null, req.body))
  router.put('/environments/:id', analyst, async (req, res) => { const found = id(req.params.id); return found ? save(res, found, req.body) : missing(res) })
  router.delete('/environments/:id', analyst, async (req, res) => {
    const found = id(req.params.id)
    return found && await removeEnvironment(pool, currentUser(res).id, found) ? res.json({ ok: true }) : missing(res)
  })

  // What can go wrong with someone else's API is an answer, not a failure of the Portal.
  async function attempt<T extends object>(work: () => Promise<T>): Promise<T | { problem: string }> {
    try { return await work() } catch (error) {
      const problem = error instanceof SecretError || error instanceof AddressError ? error.message : problemOf(error)
      if (problem === null) throw error
      return { problem }
    }
  }
  async function values(user: string, environment: string | null, variables: Record<string, string>) {
    const secrets = await secretsOf(pool, user, environment)
    // Values set during a session win over the stored secret of the same name.
    const lookup: Lookup = name => Object.hasOwn(variables, name) ? variables[name] : secrets.get(name)
    return { secrets: [...secrets.values()], lookup }
  }
  router.post('/send', analyst, async (req, res) => {
    const input = sendSchema.safeParse(req.body)
    if (!input.success) return invalid(res, input.error)
    const { request, variables, environment_id, cookies, name } = input.data
    const user = currentUser(res).id
    const gone = new AbortController()
    res.on('close', () => gone.abort())
    const result = await attempt<SendResult & object>(async () => {
      const { secrets, lookup } = await values(user, environment_id, variables)
      const first = buildWire(request, request.auth, lookup)
      if (first.missing.length) return { problem: `These variables have no value: ${first.missing.join(', ')}.`, missing: first.missing }
      let token: string | undefined
      if (request.auth.type === 'oauth2') token = await tokens.token(user, tokens.resolve(request.auth, lookup), policy, gone.signal)
      const wire = token ? buildWire(request, request.auth, lookup, token) : first
      const origin = URL.parse(wire.url)?.origin
      const answer = await exchange(wire, { redirects: request.redirects, cookies, resolve: policy, secrets: [...secrets, ...token ? [token] : []], signal: gone.signal })
      if (origin) await noteServer(pool, user, origin)
      return answer
    })
    if (gone.signal.aborted) return
    if (input.data.remember) await remember(pool, user, { name, request, status: 'response' in result ? result.response.status : null, time: 'response' in result ? result.response.time : null, problem: 'problem' in result ? result.problem.slice(0, 500) : null })
    res.json(result)
  })

  router.post('/oauth/start', analyst, async (req, res) => {
    const input = oauthSchema.safeParse(req.body)
    const origin = req.get('Origin')
    if (!input.success || input.data.auth.type !== 'oauth2' || !origin) return invalid(res, input.error)
    const { auth, variables, environment_id } = input.data
    const user = currentUser(res).id
    return res.json(await attempt(async () => {
      const { lookup } = await values(user, environment_id, variables)
      const ready = tokens.resolve(auth as OAuth, lookup)
      tokens.forget(user, ready)
      return { url: tokens.start(user, ready, `${origin}/oauth-callback.html`) }
    }))
  })
  router.post('/oauth/finish', analyst, async (req, res) => {
    const input = z.strictObject({ state: z.string().max(200), code: z.string().min(1).max(8000) }).safeParse(req.body)
    if (!input.success) return invalid(res, input.error)
    return res.json(await attempt(async () => {
      await tokens.finish(currentUser(res).id, input.data.state, input.data.code, policy, AbortSignal.timeout(30_000))
      return { ok: true }
    }))
  })

  router.get('/history', async (_req, res) => { res.json(await listHistory(pool, currentUser(res).id)) })
  router.delete('/history', async (_req, res) => { await clearHistory(pool, currentUser(res).id); res.json({ ok: true }) })
  return router
}
