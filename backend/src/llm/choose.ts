import type { Provider } from './providers.ts'

// The same rule everywhere a model is called: external services are for administrators,
// confirmed each time, and a provider that is down is reported instead of replaced.
export async function chooseProvider(providers: Provider[], id: string, admin: boolean, confirmed: boolean | undefined):
  Promise<Provider | { status: number; error: string }> {
  const provider = providers.find(item => item.id === id)
  if (!provider) return { status: 400, error: 'Choose a configured provider.' }
  if (provider.external && !admin) return { status: 403, error: 'Only an administrator can send API details to an external provider.' }
  if (provider.external && !confirmed) return { status: 400, error: 'Confirm that API details may leave this machine.' }
  const problem = await provider.problem()
  return problem ? { status: 503, error: problem } : provider
}
