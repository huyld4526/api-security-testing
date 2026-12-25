import { methods, endpointTemplate } from '../../../shared/report.ts'
import type { ApiOperation } from '../../../shared/openapi.ts'

// Carries a message that names what to fix in the file.
export class SpecError extends Error {}

type Json = Record<string, unknown>
const isObject = (value: unknown): value is Json => typeof value === 'object' && value !== null && !Array.isArray(value)
const list = (value: unknown) => Array.isArray(value) ? value : []
const label = (value: unknown, limit: number) => typeof value === 'string' ? value.replace(/[\x00-\x1f\x7f]/g, ' ').trim().slice(0, limit) : ''
const maxOperations = 1000
const maxFields = 100

// Keeps names and types only. Descriptions, examples and defaults may hold real data,
// and nothing in the file is ever fetched: servers and external references are ignored.
export function readOpenApi(document: unknown): ApiOperation[] {
  if (!isObject(document)) throw new SpecError('The file is not an OpenAPI document.')
  if (document.swagger !== undefined) throw new SpecError('Swagger 2.0 is not supported. Convert the file to OpenAPI 3 first.')
  if (typeof document.openapi !== 'string' || !/^3\.\d/.test(document.openapi) || !isObject(document.paths)) {
    throw new SpecError('The file is not an OpenAPI 3 document with paths.')
  }

  function resolve(value: unknown): Json {
    for (let depth = 0; isObject(value) && depth < 16; depth++) {
      if (typeof value.$ref !== 'string') return value
      if (!value.$ref.startsWith('#/')) return {}
      value = value.$ref.slice(2).split('/').map(part => part.replaceAll('~1', '/').replaceAll('~0', '~'))
        .reduce<unknown>((node, key) => isObject(node) && Object.hasOwn(node, key) ? node[key] : undefined, document)
    }
    return {}
  }
  function typeOf(value: unknown) {
    const schema = resolve(value)
    const options = [schema, ...list(schema.anyOf), ...list(schema.oneOf), ...list(schema.allOf)].map(resolve)
    const names = options.flatMap(item => item.type).filter(name => typeof name === 'string' && name !== 'null')
    return label(names[0], 20) || 'any'
  }
  function fields(value: unknown, depth = 0): ApiOperation['body'] {
    const schema = resolve(value)
    if (depth > 8) return []
    const required = new Set(list(schema.required))
    const own = isObject(schema.properties) ? Object.entries(schema.properties).map(([name, item]) =>
      ({ name: label(name, 64), type: typeOf(item), required: required.has(name) })) : []
    const merged = [...own, ...list(schema.allOf).flatMap(item => fields(item, depth + 1))]
    return [...new Map(merged.map(item => [item.name, item])).values()].slice(0, maxFields)
  }

  const [server] = list(document.servers).filter(isObject)
  const address = label(server?.url, 500).replace(/\{([^}]+)\}/g, (_, name: string) =>
    label(resolve(resolve(server.variables)[name]).default, 100))
  const base = (URL.parse(address || '/', 'http://unit.invalid')?.pathname ?? '/').replace(/\/+$/, '')

  const operations = new Map<string, ApiOperation>()
  for (const [template, entry] of Object.entries(document.paths)) {
    if (!template.startsWith('/')) continue
    const item = resolve(entry)
    const path = base + template.replace(/\{([^{}/]+)\}/g, (_, name: string) => `{${name.replace(/\W/g, '_').replace(/^(?=\d)/, '_')}}`)
    for (const method of methods) {
      if (!Object.hasOwn(item, method.toLowerCase())) continue
      const operation = resolve(item[method.toLowerCase()])
      if (!endpointTemplate.safeParse(path).success) throw new SpecError(`Unsupported path: ${label(path, 120)}`)
      const key = `${method} ${path.replace(/\{[^}]+\}/g, '{}')}`
      if (operations.has(key)) throw new SpecError(`The file lists ${method} ${label(path, 120)} more than once.`)
      if (operations.size >= maxOperations) throw new SpecError(`The file has more than ${maxOperations} operations.`)

      // An operation overrides the parameters of its path by name and location.
      const parameters = new Map([...list(item.parameters), ...list(operation.parameters)].map(resolve)
        .filter(parameter => typeof parameter.name === 'string').map(parameter => [`${parameter.in} ${parameter.name}`, parameter]))
      const isCredential = (parameter: Json) => parameter.in === 'header' && String(parameter.name).toLowerCase() === 'authorization'
      const security = operation.security ?? document.security
      const content = resolve(resolve(operation.requestBody).content)
      const media = Object.keys(content).find(name => /json/i.test(name)) ?? Object.keys(content)[0]
      operations.set(key, {
        method, path, operation_id: label(operation.operationId, 120) || null,
        // An empty requirement means the operation also works without signing in.
        auth: (list(security).length > 0 && list(security).every(option => isObject(option) && Object.keys(option).length > 0)) ||
          [...parameters.values()].some(isCredential),
        parameters: [...parameters.values()].filter(parameter => !isCredential(parameter)).slice(0, maxFields).map(parameter =>
          ({ name: label(parameter.name, 64), in: label(parameter.in, 10), type: typeOf(parameter.schema), required: parameter.required === true })),
        body: media ? fields(resolve(content[media]).schema) : [],
      })
    }
  }
  if (!operations.size) throw new SpecError('The file does not describe any operation.')
  return [...operations.values()]
}
