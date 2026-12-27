/// <reference types="vite/client" />
import type { Collection, Cookie, Environment, HistoryEntry, Item, NewCollection, NewItem, OAuth, SendResult, Variable, ApiRequest, Shared } from '../../../shared/client/model.ts';
import type { ScriptInput, ScriptOutput, Tools } from '../../../shared/client/run.ts';
import runtime from '../../../shared/client/pm-runtime.js?raw';
import { request, send } from './api';

const path = (...parts: string[]) => `/client/${parts.map(encodeURIComponent).join('/')}`;
export type CollectionInfo = { id: string; name: string; revision: number; requests: number };
export const fetchCollections = (signal?: AbortSignal) => request<CollectionInfo[]>(path('collections'), { signal });
export type RequestInfo = { id: string; collection_id: string; name: string; method: string; url: string; path: string };
export const fetchRequests = (signal?: AbortSignal) => request<RequestInfo[]>(path('requests'), { signal });
export const fetchCollection = (id: string, signal?: AbortSignal) => request<Collection>(path('collections', id), { signal });
export const addCollection = (collection: NewCollection) => send<Collection>(path('collections'), collection);
export const changeCollection = (id: string, change: { name: string; definition: Shared; variables: Variable[]; revision: number }) => send<Collection>(path('collections', id), change, 'PUT');
export const removeCollection = (id: string) => send(path('collections', id), {}, 'DELETE');
export const addItem = (collection: string, parent_id: string | null, item: NewItem) => send<{ id: string }>(path('collections', collection, 'items'), { parent_id, item });
export const changeItem = (id: string, change: { name: string; definition: ApiRequest | Shared; revision: number }) => send<Item>(path('items', id), change, 'PUT');
export const moveItem = (id: string, parent_id: string | null, before_id: string | null) => send(path('items', id, 'move'), { parent_id, before_id });
export const removeItem = (id: string) => send(path('items', id), {}, 'DELETE');
export const fetchEnvironments = (signal?: AbortSignal) => request<Environment[]>(path('environments'), { signal });
export const saveEnvironment = (id: string | null, environment: { name: string; variables: Variable[]; secrets: Record<string, string>; revision?: number }) =>
  send<Environment>(id ? path('environments', id) : path('environments'), environment, id ? 'PUT' : 'POST');
export const removeEnvironment = (id: string) => send(path('environments', id), {}, 'DELETE');
export const fetchHistory = (signal?: AbortSignal) => request<HistoryEntry[]>(path('history'), { signal });
export const clearHistory = () => send(path('history'), {}, 'DELETE');
export const startOAuth = (auth: OAuth, variables: Record<string, string>, environment_id: string | null) =>
  send<{ url: string } | { problem: string }>(path('oauth', 'start'), { auth, variables, environment_id });

// The way to the API under test always leads through the Portal's server.
export function clientTools(environment_id: string | null, remember: boolean, signal: AbortSignal): Tools {
  const pass = (wanted: ApiRequest, variables: Record<string, string>, cookies: Cookie[], name: string, keep: boolean) =>
    request<SendResult>(path('send'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal,
      body: JSON.stringify({ request: { ...wanted, before: '', after: '', docs: '', checks: [], captures: [] }, variables, environment_id, cookies, remember: keep, name: name.slice(0, 200) }) });
  return {
    send: (wanted, variables, cookies, name) => pass(wanted, variables, cookies, name, remember),
    script: input => runScript(input, (wanted, variables) => pass(wanted, variables, [], '', false), signal),
  };
}

// Scripts run in a worker inside a frame of its own: no access to the Portal's page, cookies
// or network. pm.sendRequest asks this page, which sends it like any other request.
const shell = `<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' blob:; worker-src blob:"><script>
const code = ${JSON.stringify(`${runtime}
const waiting = new Map(); let last = 0; const post = self.postMessage.bind(self);
const send = (request, variables) => new Promise(done => { const id = ++last; waiting.set(id, done); post({ id, request: JSON.parse(JSON.stringify(request)), variables }); });
self.onmessage = ({ data }) => { if (data.input) runPm(data.input, { send }).then(output => post({ output: JSON.parse(JSON.stringify(output)) })); else { waiting.get(data.id)?.(data.answer); waiting.delete(data.id); } };`).replaceAll('<', '\\u003c')};
const address = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
const worker = new Worker(address);
worker.onmessage = event => parent.postMessage(event.data, '*');
worker.onerror = event => { event.preventDefault(); parent.postMessage({ failed: event.message || 'The script failed.' }, '*'); };
onmessage = event => { if (event.source === parent) worker.postMessage(event.data); };
parent.postMessage({ ready: true }, '*');
</script>`;

type Message = { ready: true } | { failed: string } | { output: ScriptOutput } | { id: number; request: ApiRequest; variables: Record<string, string> };
function runScript(input: ScriptInput, ask: (wanted: ApiRequest, variables: Record<string, string>) => Promise<SendResult>, signal: AbortSignal): Promise<ScriptOutput> {
  return new Promise(resolve => {
    const frame = document.createElement('iframe');
    frame.setAttribute('sandbox', 'allow-scripts');
    frame.hidden = true;
    frame.srcdoc = shell;
    const finish = (output: ScriptOutput) => { clearTimeout(timer); window.removeEventListener('message', listen); signal.removeEventListener('abort', stop); frame.remove(); resolve(output); };
    const failed = (error: string) => finish({ tests: [], logs: [], error, scopes: input.scopes, request: input.request });
    const stop = () => failed('The request was stopped.');
    const timer = setTimeout(() => failed('The script took too long and was stopped.'), 30_000);
    const reply = (message: unknown) => frame.contentWindow?.postMessage(message, '*');
    function listen(event: MessageEvent<Message>) {
      if (event.source !== frame.contentWindow) return;
      const message = event.data;
      if ('ready' in message) reply({ input });
      else if ('failed' in message) failed(message.failed);
      else if ('output' in message) finish(message.output);
      else void ask(message.request, message.variables).catch((): SendResult => ({ problem: 'The request was stopped.' })).then(answer => reply({ id: message.id, answer }));
    }
    window.addEventListener('message', listen);
    signal.addEventListener('abort', stop);
    document.body.append(frame);
  });
}
