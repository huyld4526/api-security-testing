// Where test ideas come from. To add a provider, write one function that returns a
// Provider and list it in configuredProviders(); nothing else depends on the vendor.
export type LlmRequest = { system: string; user: string; schema: object }
export type Provider = {
  id: string
  // External providers receive the prompt outside this machine: administrators only, confirmed each time.
  external: boolean
  model: string
  // Explains what is missing, or null when the provider can be used.
  problem: () => Promise<string | null>
  complete: (request: LlmRequest, signal: AbortSignal) => Promise<string>
}
// Carries a message that is safe to store and show in the Portal.
export class LlmError extends Error {}

const maxAnswer = 256 * 1024

async function post(url: URL, body: object, signal: AbortSignal, headers: Record<string, string> = {}) {
  let response: Response
  try {
    // A redirect could carry the prompt or the key to another host.
    response = await fetch(url, { method: 'POST', signal, redirect: 'error', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) })
  } catch {
    throw new LlmError(signal.aborted ? 'The model took too long to answer.' : 'Could not reach the model service.')
  }
  if (!response.ok) {
    await response.body?.cancel()
    throw new LlmError(`The model service answered HTTP ${response.status}.`)
  }
  try {
    const text = await response.text()
    if (text.length > maxAnswer) throw new Error()
    return JSON.parse(text)
  } catch {
    throw new LlmError(signal.aborted ? 'The model took too long to answer.' : 'The model service sent an unreadable answer.')
  }
}
function content(value: unknown) {
  if (typeof value !== 'string' || !value) throw new LlmError('The model returned no answer.')
  return value
}

function ollama(address: string, model: string): Provider {
  const base = URL.parse(address)
  // Ollama can also forward to its own cloud, which would break the promise of a local provider.
  const misconfigured = !base || base.protocol !== 'http:' || !['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname)
    ? 'LLM_LOCAL_URL must be an http address on this machine.'
    : /[:-]cloud$/i.test(model) ? 'LLM_LOCAL_MODEL names an Ollama cloud model. Choose one that runs on this machine.' : null
  return {
    id: 'local', external: false, model,
    async problem() {
      if (misconfigured) return misconfigured
      try {
        const response = await fetch(new URL('/api/tags', base!), { signal: AbortSignal.timeout(3000), redirect: 'error' })
        const { models } = await response.json() as { models: { name: string; remote_host?: string }[] }
        const found = models.find(item => item.name === model || item.name === `${model}:latest`)
        if (found?.remote_host) return 'The configured model runs on a remote host. Choose one that runs on this machine.'
        return found ? null : `The model is not installed. Run: ollama pull ${model}`
      } catch { return 'Ollama is not running on this machine.' }
    },
    async complete({ system, user, schema }, signal) {
      if (misconfigured) throw new LlmError(misconfigured)
      const answer = await post(new URL('/api/chat', base!), { model, stream: false, think: false, format: schema,
        options: { temperature: 0, num_ctx: 8192, num_predict: 2048 },
        messages: [{ role: 'system', content: system }, { role: 'user', content: user }] }, signal)
      return content(answer?.message?.content)
    },
  }
}

// The chat completions format shared by most hosted services and by servers such as vLLM.
function openAiCompatible(address: string, model: string, key: string): Provider {
  const base = URL.parse(address.endsWith('/') ? address : `${address}/`)
  if (!base || base.protocol !== 'https:' || base.username || base.search) throw new Error('LLM_CLOUD_URL must be an https address, for example https://host/v1')
  return {
    id: 'cloud', external: true, model,
    problem: async () => null,
    async complete({ system, user, schema }, signal) {
      const answer = await post(new URL('chat/completions', base), { model,
        response_format: { type: 'json_schema', json_schema: { name: 'proposals', strict: true, schema } },
        messages: [{ role: 'system', content: system }, { role: 'user', content: user }] }, signal, { Authorization: `Bearer ${key}` })
      return content(answer?.choices?.[0]?.message?.content)
    },
  }
}

export function configuredProviders(env: NodeJS.ProcessEnv = process.env): Provider[] {
  const { LLM_CLOUD_URL: url, LLM_CLOUD_MODEL: model, LLM_CLOUD_API_KEY: key } = env
  if ((url || model || key) && !(url && model && key)) throw new Error('Set LLM_CLOUD_URL, LLM_CLOUD_MODEL and LLM_CLOUD_API_KEY together, or none of them.')
  return [
    ollama(env.LLM_LOCAL_URL || 'http://127.0.0.1:11434', env.LLM_LOCAL_MODEL || 'qwen3:4b'),
    ...(url && model && key ? [openAiCompatible(url, model, key)] : []),
  ]
}
