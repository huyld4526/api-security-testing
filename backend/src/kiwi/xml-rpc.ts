import { SaxesParser } from 'saxes';
import type { Config } from './config.ts';
import { requireKiwi } from './validate.ts';

type Arg = string | number | boolean | Arg[] | { [name: string]: Arg };
export type Value = string | number | boolean | null | Value[] | { [name: string]: Value };
export type RecordValue = { [name: string]: Value };
type Xml = { name: string; text: string; children: Xml[] };
type Method = 'Auth.login' | 'Auth.logout' | 'TestRun.filter' | 'TestRun.create' |
  'TestCase.filter' | 'TestExecution.filter' | 'TestExecutionStatus.filter' |
  'TestCase.create' | 'TestPlan.add_case' | 'TestPlan.filter' | 'Category.filter' | 'Priority.filter' | 'TestCaseStatus.filter' |
  'system.multicall';
type BatchMethod = 'TestRun.add_case' | 'TestExecution.update';

function escapeXml(text: string): string {
  return text.replace(/[&<>]/g, char => char === '&' ? '&amp;' : char === '<' ? '&lt;' : '&gt;');
}

function encode(value: Arg): string {
  let xml: string;
  if (typeof value === 'string') xml = `<string>${escapeXml(value)}</string>`;
  else if (typeof value === 'number') xml = `<int>${value}</int>`;
  else if (typeof value === 'boolean') xml = `<boolean>${Number(value)}</boolean>`;
  else if (Array.isArray(value)) xml = `<array><data>${value.map(encode).join('')}</data></array>`;
  else xml = `<struct>${Object.entries(value).map(([name, arg]) =>
    `<member><name>${escapeXml(name)}</name>${encode(arg)}</member>`).join('')}</struct>`;
  return `<value>${xml}</value>`;
}

function children(node: Xml, name: string): Xml[] {
  requireKiwi(node.text.trim() === '' && node.children.every(child => child.name === name));
  return node.children;
}

function single(node: Xml, name: string): Xml {
  const nodes = children(node, name);
  requireKiwi(nodes.length === 1);
  return nodes[0];
}

function text(node: Xml): string {
  requireKiwi(node.children.length === 0);
  return node.text;
}

function decode(node: Xml): Value {
  if (node.children.length === 0) return node.text;
  requireKiwi(node.children.length === 1 && node.text.trim() === '');
  const typed = node.children[0];
  switch (typed.name) {
    case 'struct': {
      const fields: RecordValue = Object.create(null);
      for (const member of children(typed, 'member')) {
        const [name, value] = member.children;
        requireKiwi(member.text.trim() === '' && member.children.length === 2 && name.name === 'name' && value.name === 'value');
        const key = text(name);
        requireKiwi(!Object.hasOwn(fields, key));
        fields[key] = decode(value);
      }
      return fields;
    }
    case 'array':
      return children(single(typed, 'data'), 'value').map(decode);
    case 'string':
    case 'dateTime.iso8601':
    case 'base64':
      return text(typed);
    case 'int':
    case 'i4':
    case 'i8': {
      const value = text(typed).trim();
      requireKiwi(/^[+-]?\d+$/.test(value) && Number.isSafeInteger(Number(value)));
      return Number(value);
    }
    case 'double': {
      const value = text(typed).trim();
      requireKiwi(value && Number.isFinite(Number(value)));
      return Number(value);
    }
    case 'boolean': {
      const value = text(typed).trim();
      requireKiwi(value === '0' || value === '1');
      return value === '1';
    }
    case 'nil':
      requireKiwi(text(typed).trim() === '');
      return null;
    default:
      throw new Error('Invalid Kiwi response');
  }
}

async function parseResponse(response: Response): Promise<Value> {
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error('Invalid Kiwi response');
  }
  requireKiwi(response.body);
  const root: Xml = { name: '', text: '', children: [] };
  const stack = [root];
  const parser = new SaxesParser();
  parser.on('doctype', () => { throw new Error('Invalid Kiwi response'); });
  parser.on('error', () => { throw new Error('Invalid Kiwi response'); });
  parser.on('opentag', tag => {
    requireKiwi(stack.length < 32 && Object.keys(tag.attributes).length === 0);
    const node = { name: tag.name, text: '', children: [] };
    stack[stack.length - 1].children.push(node);
    stack.push(node);
  });
  parser.on('closetag', () => { stack.pop(); });
  parser.on('text', chunk => { stack[stack.length - 1].text += chunk; });
  parser.on('cdata', chunk => { stack[stack.length - 1].text += chunk; });
  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let bytes = 0;
  let done = false;
  try {
    while (true) {
      const part = await reader.read();
      if (part.done) { done = true; break; }
      bytes += part.value.byteLength;
      requireKiwi(bytes <= 4 * 1024 * 1024);
      parser.write(decoder.decode(part.value, { stream: true }));
    }
    parser.write(decoder.decode()).close();
  } finally {
    if (!done) await reader.cancel();
    reader.releaseLock();
  }
  return decode(single(single(single(single(root, 'methodResponse'), 'params'), 'param'), 'value'));
}

export class KiwiRpc {
  private url: URL;
  private signal = AbortSignal.timeout(90_000);
  private session: string | undefined;

  constructor(base: URL) {
    this.url = new URL('xml-rpc/', base);
  }

  async call(method: Method, ...args: Arg[]): Promise<Value> {
    const headers: Record<string, string> = { 'Content-Type': 'text/xml; charset=utf-8' };
    if (this.session) headers.Cookie = `sessionid=${this.session}`;
    const signal = AbortSignal.any([this.signal, AbortSignal.timeout(method === 'Auth.logout' ? 2_000 : 15_000)]);
    const response = await fetch(this.url, {
      method: 'POST', headers, signal, redirect: 'error',
      body: `<?xml version="1.0"?><methodCall><methodName>${method}</methodName><params>${args.map(arg =>
        `<param>${encode(arg)}</param>`).join('')}</params></methodCall>`,
    });
    return parseResponse(response);
  }

  async batch(method: BatchMethod, calls: Arg[][]): Promise<Value[]> {
    const values: Value[] = [];
    for (let i = 0; i < calls.length; i += 50) {
      const requests = calls.slice(i, i + 50).map(params => ({ methodName: method, params }));
      const response = await this.call('system.multicall', requests);
      requireKiwi(Array.isArray(response) && response.length === requests.length);
      for (const result of response) {
        requireKiwi(Array.isArray(result) && result.length === 1);
        values.push(result[0]);
      }
    }
    return values;
  }

  async login(c: Config) {
    const session = await this.call('Auth.login', c.username, c.password);
    requireKiwi(typeof session === 'string' && /^[A-Za-z0-9_-]{1,256}$/.test(session));
    this.session = session;
  }

  async logout() {
    if (!this.session) return;
    // A failure to close an already-used remote session does not invalidate the sync.
    await this.call('Auth.logout').catch(() => {});
  }
}

export function record(value: Value): RecordValue {
  requireKiwi(value !== null && typeof value === 'object' && !Array.isArray(value));
  return value;
}

export function rows(value: Value): RecordValue[] {
  requireKiwi(Array.isArray(value));
  return value.map(record);
}
