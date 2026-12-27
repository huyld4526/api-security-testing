// Hides credentials and personal data in text a person is about to paste somewhere else.
// Works on raw HTTP, JSON (also JSON inside JSON), forms, query strings, cURL, HAR and XML.
// When in doubt it hides too much. Equal values get the same placeholder, so a reader can
// still tell the session of user A from the session of user B.
import { observations } from './report.ts'

const secretName = '(?:pass(?:word|wd|phrase|code)|pwd|secret|token(?!_type)|api[_-]?key|access[_-]?key|private[_-]?key|credential|session[_-]?id|signature' +
  '|(?<![A-Za-z0-9])(?:pass|otp|pin|cvv|cvc|sid|session|jwt|auth|csrf|xsrf|cookie|authorization)(?![A-Za-z0-9]))'
const personalName = '(?:(?:full|first|last)[_-]?name|phone|address|birth|national[_-]?id|citizen|cccd|cmnd|ssn|passport|(?<![A-Za-z0-9])dob(?![A-Za-z0-9]))'

// Either `name: value` / `name=value`, or the { "name": "x", "value": "y" } pairs of HAR files and HTML forms.
const assignment = (name: string) => new RegExp(
  `(?<pair>\\bname\\\\*["']?\\s*[:=]\\s*\\\\*["'][^"'\\\\\\r\\n]{0,60}?(?<field>${name})[^"'\\\\\\r\\n]{0,60}\\\\*["']\\s*,?\\s*\\\\*["']?value\\\\*["']?\\s*[:=]\\s*)` +
  `|(?<key>${name})[\\w-]{0,40}(?<quoted>\\\\*["'])?[ \\t]*(?<sign>:|=(?!=))[ \\t]*`, 'gi')
const secretAssignment = assignment(secretName)
const personalAssignment = assignment(personalName)

const placeholder = /^\[[A-Z_]+_\d+\]$/
// Outcome codes are evidence: "object-level authorization: DENIED" is not a header.
const harmless = new Set<string>(['', 'null', 'true', 'false', 'undefined', ...observations])

function kindOf(name: string) {
  if (/cookie/i.test(name)) return 'COOKIE'
  if (/key/i.test(name)) return 'API_KEY'
  if (/^p(ass|wd)/i.test(name)) return 'PASSWORD'
  if (/token|jwt|session|sid|auth/i.test(name)) return 'TOKEN'
  return 'SECRET'
}

function endOfQuoted(text: string, from: number, quote: string, escapes: number) {
  for (let at = text.indexOf(quote, from); at !== -1; at = text.indexOf(quote, at + 1)) {
    let slashes = 0
    while (at - slashes > from && text[at - slashes - 1] === '\\') slashes++
    if (escapes ? slashes === escapes : slashes % 2 === 0) return at - escapes
  }
  return text.length
}

function endOfBlock(text: string, from: number) {
  let depth = 0
  for (let at = from; at < text.length; at++) {
    if (text[at] === '[' || text[at] === '{') depth++
    else if ((text[at] === ']' || text[at] === '}') && --depth === 0) return at + 1
  }
  return text.length
}

function firstOf(text: string, from: number, stops: RegExp) {
  const found = text.slice(from).search(stops)
  return found === -1 ? text.length : from + found
}

// Where the value that starts at `from` begins and ends, without its quotes.
function valueRange(text: string, from: number, name: { start: number; quoted: boolean; sign: string }): [number, number] {
  if (name.quoted) while (/\s/.test(text[from] ?? '')) from++
  const open = /^(\\*)(["'])/.exec(text.slice(from, from + 16))
  if (open) return [from + open[0].length, endOfQuoted(text, from + open[0].length, open[2], open[1].length)]
  if (text[from] === '[' || text[from] === '{') return [from, endOfBlock(text, from)]
  if (name.quoted) return [from, firstOf(text, from, /[,}\]\r\n]/)]
  let before = name.start - 1
  while (/[\w.-]/.test(text[before] ?? '')) before--
  const wrap = text[before]
  const wrapped = wrap === '"' || wrap === "'"
  if (name.sign === '=') return [from, firstOf(text, from, wrapped ? new RegExp(`[&\\r\\n${wrap}]`) : /[\s&;"'<>\\]/)]
  return [from, firstOf(text, from, wrapped ? new RegExp(`[\\r\\n${wrap}]`) : /[\r\n]/)]
}

export function redact(input: string): { text: string; hidden: number } {
  const known = new Map<string, string>()
  const totals = new Map<string, number>()
  function hide(kind: string, value: string) {
    if (harmless.has(value.trim()) || placeholder.test(value)) return value
    let label = known.get(value)
    if (!label) {
      const number = (totals.get(kind) ?? 0) + 1
      totals.set(kind, number)
      known.set(value, label = `[${kind}_${number}]`)
    }
    return label
  }

  function hideAssigned(text: string, pattern: RegExp, personal: boolean) {
    let output = ''
    let done = 0
    pattern.lastIndex = 0
    for (let match = pattern.exec(text); match; match = pattern.exec(text)) {
      const { pair, field, key, quoted, sign } = match.groups!
      const name = pair ? field : key
      const [from, to] = valueRange(text, pattern.lastIndex, { start: match.index, quoted: Boolean(pair || quoted), sign })
      const value = text.slice(from, to)
      const scheme = /^authorization$/i.test(name) ? /^[A-Za-z][\w-]*[ \t]+(?=\S)/.exec(value)?.[0] ?? '' : ''
      output += text.slice(done, from) + scheme + hide(personal ? 'PII' : kindOf(name), value.slice(scheme.length))
      done = to
      pattern.lastIndex = Math.max(to, pattern.lastIndex)
    }
    return output + text.slice(done)
  }

  // Recognisable values first, so one token looks the same in a header, a body and a URL.
  let text = input
    .replace(/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g, value => hide('PRIVATE_KEY', value))
    .replace(/eyJ[\w-]{10,}(?:\.[\w-]*)*/g, value => hide('JWT', value))
    .replace(/\b(?:sk|pk|rk)[-_][\w-]{16,}|\b(?:AKIA|ASIA)[A-Z0-9]{16}\b|\bgh[pousr]_\w{20,}|\bgithub_pat_\w{20,}|\bglpat-[\w-]{16,}|\bxox[a-z]-[\w-]{10,}|\bAIza[\w-]{30,}/g, value => hide('API_KEY', value))
    .replace(/(\/\/[^\s/:@"']+:)([^\s/@"']+)(?=@)/g, (_, lead: string, value: string) => lead + hide('PASSWORD', value))
    .replace(/(\s(?:-u|--user)[ =]+["']?[^\s:"']+:)([^\s"']+)/g, (_, lead: string, value: string) => lead + hide('PASSWORD', value))
    .replace(/(\s(?:-b|--cookie)[ =]+)(["']?)([^\r\n]*?)(?=\2(?:\s|$))/g, (_, lead: string, quote: string, value: string) => lead + quote + hide('COOKIE', value))
    .replace(/(?<![\w.+-])[\w.+-]{1,64}(?:@|%40)[\w-]{1,63}(?:\.[\w-]{1,63})+/g, value => hide('EMAIL', value))
    .replace(/(?<![\w.-])[3-6]\d(?:[ -]?\d){12,17}(?![\w-])/g, value => isCard(value) ? hide('CARD', value) : value)
    .replace(/(?<![\w.+-])(?:(?:\+?84|0)(?:[ .-]?\d){9}|\+\d{1,3}(?:[ .-]?\d){7,12})(?![\w-])/g, value => hide('PHONE', value))
  text = hideAssigned(text, secretAssignment, false)
  text = hideAssigned(text, personalAssignment, true)
  text = text
    .replace(new RegExp(`(<[\\w:-]*(${secretName})[\\w:-]*(?:\\s[^<>]*)?>)([^<]+)`, 'gi'), (_, tag: string, name: string, value: string) => tag + hide(kindOf(name), value))
    .replace(new RegExp(`(\\bname="[^"\\r\\n]*?(${secretName})[^"\\r\\n]*"[^\\r\\n]*\\r?\\n(?:[^\\r\\n]+\\r?\\n)*\\r?\\n)([^\\r\\n]+)`, 'gi'), (_, lead: string, name: string, value: string) => lead + hide(kindOf(name), value))
    .replace(/\b(bearer[ \t]+)((?=[\w.~+/=-]*[\d._])[\w.~+/=-]{8,}|[\w.~+/=-]{16,})/gi, (_, lead: string, value: string) => lead + hide('TOKEN', value))
    // Anything else that looks random. Identifiers such as UUIDs stay readable.
    .replace(/(?<![\w+=-])(?=[A-Za-z_+=-]*\d)(?=[\d_+=-]*[A-Za-z])[\w+=-]{32,}/g, value =>
      /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(value) ? value : hide('TOKEN', value))

  let hidden = 0
  for (const label of known.values()) if (text.includes(label)) hidden++
  return { text, hidden }
}

function isCard(value: string) {
  let sum = 0
  const digits = value.replace(/\D/g, '')
  for (let index = 0; index < digits.length; index++) {
    const digit = Number(digits[digits.length - 1 - index])
    sum += index % 2 ? (digit * 2 > 9 ? digit * 2 - 9 : digit * 2) : digit
  }
  return sum % 10 === 0
}
