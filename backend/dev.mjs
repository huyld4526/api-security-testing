import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'

// Node reads NODE_EXTRA_CA_CERTS at startup, so the API must inherit the loaded env.
const child = spawn(process.execPath, [fileURLToPath(new URL('./src/server.ts', import.meta.url))], { stdio: 'inherit' })
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => { child.kill(signal) })
}
child.once('exit', (code) => { process.exitCode = code ?? 1 })
child.once('error', (error) => { console.error(error.message); process.exitCode = 1 })
