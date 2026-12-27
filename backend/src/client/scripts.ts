import { readFileSync } from 'node:fs'
import { Worker } from 'node:worker_threads'
import type { ApiRequest, SendResult } from '../../../shared/client/model.ts'
import type { ScriptInput, ScriptOutput } from '../../../shared/client/run.ts'

const runtime = readFileSync(new URL('../../../shared/client/pm-runtime.js', import.meta.url), 'utf8')
// Runs in a separate context without Node's own functions. This keeps honest scripts tidy; it is
// not a wall against hostile ones, so only run collections you trust, like with any such tool.
const shell = `
const { parentPort, workerData } = require('node:worker_threads'); const vm = require('node:vm');
const waiting = new Map(); let last = 0;
const context = vm.createContext({ structuredClone, URL, URLSearchParams, TextEncoder, TextDecoder, atob, btoa, setTimeout, crypto: globalThis.crypto });
vm.runInContext(workerData.runtime, context);
parentPort.on('message', ({ id, answer }) => { waiting.get(id)?.(answer); waiting.delete(id); });
const send = (request, variables) => new Promise(done => { const id = ++last; waiting.set(id, done); parentPort.postMessage({ id, request: JSON.parse(JSON.stringify(request)), variables: { ...variables } }); });
context.runPm(workerData.input, { send }).then(output => parentPort.postMessage({ output: JSON.parse(JSON.stringify(output)) }));
`
export function runScript(input: ScriptInput, send: (request: ApiRequest, variables: Record<string, string>) => Promise<SendResult>, timeout = 30_000): Promise<ScriptOutput> {
  return new Promise(resolve => {
    const worker = new Worker(shell, { eval: true, env: {}, workerData: { runtime, input } })
    const failed = (error: string) => finish({ tests: [], logs: [], error, scopes: input.scopes, request: input.request })
    const timer = setTimeout(() => failed('The script took too long and was stopped.'), timeout)
    function finish(output: ScriptOutput) { clearTimeout(timer); void worker.terminate(); resolve(output) }
    worker.on('message', (message: { id: number; request: ApiRequest; variables: Record<string, string> } | { output: ScriptOutput }) => {
      if ('output' in message) return finish(message.output)
      void send(message.request, message.variables).then(answer => worker.postMessage({ id: message.id, answer }))
    })
    worker.on('error', error => failed(error instanceof Error ? error.message : 'The script failed.'))
  })
}
