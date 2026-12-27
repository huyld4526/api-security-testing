// Runs one Postman-style script. Plain JavaScript on purpose: the text of this file is
// loaded into an isolated worker, in the browser and on the command line.
// runPm(input, host) resolves to { tests, logs, error, scopes, request, next }.
globalThis.runPm = async function runPm(input, host) {
  const { event, response, info } = input;
  const scopes = structuredClone(input.scopes);
  const request = structuredClone(input.request);
  const tests = [], logs = [], waiting = new Set();
  let next, failure = null;

  const text = value => typeof value === 'string' ? value : value === undefined ? 'undefined' : JSON.stringify(value, (_, item) => typeof item === 'bigint' ? String(item) : item) ?? String(value);
  const short = value => text(value).slice(0, 300);
  const log = level => (...values) => { if (logs.length < 500) logs.push((level === 'log' ? '' : level + ': ') + values.map(value => value instanceof Error ? value.message : text(value)).join(' ').slice(0, 5000)); };
  const console = { log: log('log'), info: log('log'), debug: log('log'), warn: log('warn'), error: log('error') };
  const track = promise => { waiting.add(promise); promise.finally(() => waiting.delete(promise)).catch(() => {}); return promise; };

  function same(a, b) {
    if (Object.is(a, b)) return true;
    if (typeof a !== 'object' || typeof b !== 'object' || !a || !b || Array.isArray(a) !== Array.isArray(b)) return false;
    const keys = Object.keys(a);
    return keys.length === Object.keys(b).length && keys.every(key => Object.hasOwn(b, key) && same(a[key], b[key]));
  }
  const kind = value => value === null ? 'null' : Array.isArray(value) ? 'array' : value instanceof RegExp ? 'regexp' : value instanceof Date ? 'date' : typeof value;
  const sizeOf = value => typeof value === 'string' || Array.isArray(value) ? value.length : value && typeof value === 'object' ? Object.keys(value).length : value;
  class AssertionError extends Error { constructor(message) { super(message); this.name = 'AssertionError'; } }

  // The part of Chai's "expect" that API tests use.
  function expect(value, note) {
    const flags = { not: false, deep: false, length: false, any: false, include: false };
    const verify = (passed, message) => {
      if (Boolean(passed) === flags.not) throw new AssertionError((note ? note + ': ' : '') + 'expected ' + short(value) + (flags.not ? ' not' : '') + ' to ' + message);
      return chain;
    };
    const equal = (wanted, deep) => verify(deep || flags.deep ? same(value, wanted) : value === wanted, 'equal ' + short(wanted));
    const compare = (test, word) => wanted => verify(test(flags.length ? sizeOf(value) : Number(value), Number(wanted)), word + ' ' + short(wanted));
    const include = wanted => verify(typeof value === 'string' ? value.includes(wanted)
      : Array.isArray(value) ? value.some(item => same(item, wanted))
      : value && typeof value === 'object' && Object.entries(wanted).every(([key, item]) => same(value[key], item)), 'include ' + short(wanted));
    const typed = name => verify(kind(value) === String(name).toLowerCase(), 'be a ' + name);
    const keys = (...names) => {
      const wanted = names.flat(), own = Object.keys(value ?? {});
      return verify(flags.any ? wanted.some(key => own.includes(key)) : wanted.every(key => own.includes(key)) && (flags.include || own.length === wanted.length), 'have keys ' + short(wanted));
    };
    const property = (name, ...wanted) => {
      const parts = flags.nested ? String(name).match(/[^.[\]]+/g) ?? [] : [name];
      let found = value, exists = true;
      for (const part of parts) { exists = found !== null && found !== undefined && Object(found)[part] !== undefined; found = exists ? found[part] : undefined; }
      verify(exists && (!wanted.length || (flags.deep ? same(found, wanted[0]) : found === wanted[0])), 'have property ' + short(name) + (wanted.length ? ' of ' + short(wanted[0]) + ', got ' + short(found) : ''));
      return flags.not ? chain : expect(found, note);
    };
    const length = wanted => verify(sizeOf(value) === wanted, 'have length ' + wanted + ', got ' + sizeOf(value));
    const methods = {
      equal, equals: equal, eq: equal, eql: wanted => equal(wanted, true), eqls: wanted => equal(wanted, true),
      above: compare((a, b) => a > b, 'be above'), least: compare((a, b) => a >= b, 'be at least'), below: compare((a, b) => a < b, 'be below'), most: compare((a, b) => a <= b, 'be at most'),
      within: (low, high) => verify((flags.length ? sizeOf(value) : value) >= low && (flags.length ? sizeOf(value) : value) <= high, 'be within ' + low + '..' + high),
      closeTo: (wanted, delta) => verify(Math.abs(value - wanted) <= delta, 'be close to ' + wanted),
      match: pattern => verify(pattern.test(value), 'match ' + pattern), string: wanted => verify(String(value).includes(wanted), 'contain ' + short(wanted)),
      property, keys, key: keys, lengthOf: length, oneOf: list => verify(list.some(item => flags.deep ? same(item, value) : item === value), 'be one of ' + short(list)),
      members: list => verify(Array.isArray(value) && list.every(item => value.some(other => same(item, other))) && (flags.include || value.length === list.length), 'have members ' + short(list)),
      satisfy: test => verify(test(value), 'satisfy the condition'), instanceof: type => verify(value instanceof type, 'be an instance of ' + type.name),
      throw: wanted => { let error; try { value(); } catch (caught) { error = caught; } return verify(error && (!wanted || (wanted instanceof RegExp ? wanted.test(error.message) : typeof wanted !== 'string' || error.message.includes(wanted))), 'throw'); },
    };
    Object.assign(methods, { gt: methods.above, greaterThan: methods.above, gte: methods.least, lt: methods.below, lessThan: methods.below, lte: methods.most, approximately: methods.closeTo, instanceOf: methods.instanceof, throws: methods.throw });
    const facts = { ok: () => value, true: () => value === true, false: () => value === false, null: () => value === null, undefined: () => value === undefined,
      NaN: () => Number.isNaN(value), exist: () => value !== null && value !== undefined, empty: () => sizeOf(value) === 0 };
    const words = ['to', 'be', 'been', 'is', 'that', 'which', 'and', 'has', 'have', 'with', 'at', 'of', 'same', 'but', 'does', 'all', 'own'];
    const chain = new Proxy(function () {}, {
      get(_, name) {
        if (words.includes(name)) return chain;
        if (['not', 'deep', 'any', 'nested'].includes(name)) { flags[name] = true; return chain; }
        if (name in facts) return verify(facts[name](), 'be ' + name);
        if (name === 'a' || name === 'an') return callable(typed);
        if (['include', 'includes', 'contain', 'contains'].includes(name)) { flags.include = true; return callable(include); }
        if (name === 'length') { flags.length = true; return callable(length); }
        if (name in methods) return methods[name];
        if (typeof name === 'symbol' || name === 'then') return undefined;
        throw new Error('expect(...).' + name + ' is not supported here.');
      },
    });
    // "include" and "length" are both words and functions.
    const callable = run => new Proxy(run, { get: (target, name) => name in target && typeof name === 'symbol' ? target[name] : chain[name], apply: (target, self, args) => target(...args) });
    return chain;
  }
  expect.fail = message => { throw new AssertionError(message ?? 'expect.fail()'); };

  const lookup = name => ({ ...scopes.globals, ...scopes.collection, ...scopes.environment, ...scopes.data, ...scopes.local })[name];
  const replaceIn = value => String(value).replace(/\{\{\s*([^{}]+?)\s*\}\}/g, (whole, name) => lookup(name) ?? whole);
  const store = value => typeof value === 'string' ? value : value === undefined || value === null ? '' : text(value);
  const area = (name, read = key => scopes[name][key]) => ({
    get: read, has: key => read(key) !== undefined, set: (key, value) => { scopes[name][key] = store(value); }, unset: key => { delete scopes[name][key]; },
    clear: () => { scopes[name] = {}; }, toObject: () => ({ ...scopes[name] }), replaceIn, name: info.environmentName,
  });

  const headerList = list => ({
    get: name => list().find(item => item.enabled !== false && item.key.toLowerCase() === String(name).toLowerCase())?.value,
    has: name => list().some(item => item.enabled !== false && item.key.toLowerCase() === String(name).toLowerCase()),
    add: item => { list().push(typeof item === 'string' ? { key: item.split(':')[0], value: item.slice(item.indexOf(':') + 1).trim(), enabled: true } : { key: item.key, value: store(item.value), enabled: !item.disabled }); },
    upsert(item) { this.remove(item.key); this.add(item); },
    remove: name => { const all = list(); for (let at = all.length - 1; at >= 0; at--) if (all[at].key.toLowerCase() === String(name).toLowerCase()) all.splice(at, 1); },
    each: run => list().forEach(run), all: () => list(), toObject: () => Object.fromEntries(list().map(item => [item.key, item.value])),
  });
  const wrapResponse = answer => {
    const list = answer.headers.map(([key, value]) => ({ key, value }));
    const headers = headerList(() => list);
    const json = () => JSON.parse(answer.body);
    const wrapped = { code: answer.status, status: answer.reason, responseTime: answer.time, responseSize: answer.size, headers, json, text: () => answer.body,
      cookies: { get: name => list.filter(item => item.key.toLowerCase() === 'set-cookie').map(item => item.value.split(';')[0]).find(item => item.startsWith(name + '='))?.slice(name.length + 1) } };
    // pm.response.to.have.status(200), pm.response.to.be.ok, pm.response.to.not.have.header("X")
    const build = negate => {
      const verify = (passed, message) => { if (Boolean(passed) === negate) throw new AssertionError('expected response ' + (negate ? 'not ' : '') + 'to ' + message); };
      const range = (low, high, word) => verify(answer.status >= low && answer.status <= high, 'be ' + word + ', got ' + answer.status);
      const be = {};
      const add = (name, run) => Object.defineProperty(be, name, { get: run });
      add('ok', () => range(200, 299, 'successful')); add('success', () => range(200, 299, 'successful')); add('info', () => range(100, 199, 'informational'));
      add('redirection', () => range(300, 399, 'a redirect')); add('clientError', () => range(400, 499, 'a client error')); add('serverError', () => range(500, 599, 'a server error')); add('error', () => range(400, 599, 'an error'));
      for (const [name, code] of [['accepted', 202], ['badRequest', 400], ['unauthorized', 401], ['forbidden', 403], ['notFound', 404], ['rateLimited', 429]]) add(name, () => range(code, code, name));
      add('json', () => { let valid = true; try { json(); } catch { valid = false; } verify(valid, 'be JSON'); });
      add('withBody', () => verify(answer.body, 'have a body'));
      return { be, have: {
        status: wanted => verify(typeof wanted === 'number' ? answer.status === wanted : answer.reason === wanted, 'have status ' + wanted + ', got ' + answer.status),
        header: (name, wanted) => verify(headers.has(name) && (wanted === undefined || headers.get(name) === wanted), 'have header ' + name + (wanted === undefined ? '' : ': ' + wanted)),
        body: wanted => verify(wanted === undefined ? answer.body : wanted instanceof RegExp ? wanted.test(answer.body) : answer.body === wanted, 'have the body ' + short(wanted)),
        jsonBody: (path, wanted) => {
          let value; try { value = json(); } catch { return verify(false, 'have a JSON body'); }
          if (typeof path === 'object' && path) return verify(same(value, path), 'have the JSON body ' + short(path));
          for (const part of String(path ?? '').match(/[^.[\]]+/g) ?? []) value = value?.[part];
          verify(value !== undefined && (wanted === undefined || same(value, wanted)), 'have JSON ' + path);
        },
      } };
    };
    wrapped.to = { ...build(false), not: build(true) };
    return wrapped;
  };

  const body = {
    get mode() { return { json: 'raw', text: 'raw', form: 'urlencoded', multipart: 'formdata', graphql: 'graphql', none: undefined }[request.body.type]; },
    get raw() { return request.body.text; }, set raw(value) { if (request.body.type === 'json' || request.body.type === 'text') request.body.text = store(value); else request.body = { type: 'json', text: store(value) }; },
    update(value) { this.raw = typeof value === 'object' && value && 'raw' in value ? value.raw : value; }, toString: () => request.body.text ?? '',
  };
  const pm = {
    info: { eventName: event, requestName: info.requestName, requestId: info.requestId, iteration: info.iteration, iterationCount: info.iterationCount },
    environment: area('environment'), collectionVariables: area('collection'), globals: area('globals'), iterationData: area('data'),
    variables: area('local', lookup), expect, response: response ? wrapResponse(response) : undefined,
    request: {
      get method() { return request.method; }, set method(value) { request.method = String(value).toUpperCase(); },
      get url() { return { toString: () => request.url, getHost: () => { try { return new URL(replaceIn(request.url)).hostname; } catch { return ''; } }, getPath: () => { try { return new URL(replaceIn(request.url)).pathname; } catch { return ''; } }, query: headerList(() => request.params) }; },
      set url(value) { request.url = String(value); },
      headers: headerList(() => request.headers), body,
      addHeader(item) { this.headers.add(item); }, removeHeader(name) { this.headers.remove(name); }, addQueryParams(items) { for (const item of [items].flat()) request.params.push(typeof item === 'string' ? { key: item.split('=')[0], value: item.split('=').slice(1).join('='), enabled: true } : { key: item.key, value: store(item.value), enabled: true }); },
    },
    test(name, run) {
      const entry = { name: String(name).slice(0, 500), passed: true, detail: '' };
      tests.push(entry);
      const failed = error => { entry.passed = false; entry.detail = String(error?.message ?? error).slice(0, 1000); };
      try {
        // A function that takes an argument reports through it, like in Mocha.
        if (run.length) track(new Promise(done => run(error => { if (error) failed(error); done(); })).catch(failed));
        else { const answer = run(); if (answer && typeof answer.then === 'function') track(Promise.resolve(answer).catch(failed)); }
      } catch (error) { failed(error); }
      return pm;
    },
    sendRequest(options, done) {
      const given = typeof options === 'string' ? { url: options } : options;
      const header = given.header ?? given.headers ?? [];
      const pairs = Array.isArray(header) ? header.map(item => ({ key: item.key, value: store(item.value), enabled: true })) : Object.entries(header).map(([key, value]) => ({ key, value: store(value), enabled: true }));
      const part = items => (items ?? []).map(item => ({ key: item.key, value: store(item.value), enabled: !item.disabled }));
      const mode = given.body?.mode ?? (typeof given.body === 'string' ? 'raw' : undefined);
      const work = track(host.send({ method: (given.method ?? 'GET').toUpperCase(), url: String(given.url?.raw ?? given.url), params: [], headers: pairs, auth: { type: 'none' }, checks: [], captures: [], before: '', after: '', docs: '', redirects: true,
        body: mode === 'raw' ? { type: 'text', text: typeof given.body === 'string' ? given.body : store(given.body.raw), media: given.body?.options?.raw?.language === 'json' || /^\s*[[{]/.test(given.body?.raw ?? given.body) ? 'application/json' : 'text/plain' }
          : mode === 'urlencoded' ? { type: 'form', fields: part(given.body.urlencoded) } : mode === 'formdata' ? { type: 'multipart', fields: part(given.body.formdata) } : { type: 'none' } }, { ...scopes.globals, ...scopes.collection, ...scopes.environment, ...scopes.data, ...scopes.local })
        .then(answer => { if (answer.problem) throw new Error(answer.problem); return wrapResponse(answer.response); }));
      if (!done) return work;
      track(work.then(answer => done(null, answer), error => done(error)).catch(error => { failure ??= error; }));
    },
    execution: { setNextRequest: name => { next = name ?? null; }, skipRequest: () => { throw new Error('pm.execution.skipRequest is not supported here.'); } },
    visualizer: { set() {} },
  };
  const postman = { setNextRequest: name => { next = name ?? null; }, setEnvironmentVariable: pm.environment.set, getEnvironmentVariable: pm.environment.get, clearEnvironmentVariable: pm.environment.unset,
    setGlobalVariable: pm.globals.set, getGlobalVariable: pm.globals.get, clearGlobalVariable: pm.globals.unset, getResponseHeader: name => pm.response?.headers.get(name) };
  // The oldest style: tests["name"] = condition
  const legacy = {};
  const later = globalThis.setTimeout;
  const setTimeout = (run, delay = 0, ...args) => { track(new Promise(done => later(() => { try { run(...args); } catch (error) { failure ??= error; } done(); }, Math.min(delay, 10_000)))); return 0; };
  const require = name => {
    if (name === 'chai') return { expect };
    throw new Error('The library "' + name + '" is not available in scripts here.');
  };

  try {
    const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
    const names = { pm, console, postman, tests: legacy, require, setTimeout, expect: undefined, responseBody: response?.body, responseCode: response && { code: response.status, name: response.reason }, responseTime: response?.time,
      environment: scopes.environment, globals: scopes.globals, data: scopes.data, host: undefined, input: undefined };
    delete names.expect;
    await new AsyncFunction(...Object.keys(names), input.script)(...Object.values(names));
  } catch (error) { failure ??= error; }
  // Callbacks may start further work.
  while (waiting.size) await Promise.allSettled([...waiting]);
  for (const [name, passed] of Object.entries(legacy)) tests.push({ name, passed: Boolean(passed), detail: '' });
  return { tests, logs, error: failure ? String(failure.message ?? failure).slice(0, 1000) : null, scopes, request, ...next !== undefined && { next } };
};
