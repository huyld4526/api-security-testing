// Checks the issues in docs/roadmap/issues and sends them to a tracker.
// Usage: node scripts/publish-issues.mjs                      check only, changes nothing
//        node scripts/publish-issues.mjs --csv issues.csv     file for Jira's CSV import
//        node scripts/publish-issues.mjs --github owner/repo  create on GitHub; needs GITHUB_TOKEN
// Issues marked "private: true" describe open weaknesses and are never sent to GitHub.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'

const root = new URL('../docs/roadmap/', import.meta.url)
const folders = ['issues/', 'issues/private/'].map(path => new URL(path, root)).filter(url => existsSync(url))
const issues = folders.flatMap(folder => readdirSync(folder).filter(name => name.endsWith('.md')).map(name => {
  const text = readFileSync(new URL(name, folder), 'utf8').replaceAll('\r\n', '\n')
  const [, head, body] = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(text) ?? fail(`${name}: no front matter`)
  const field = Object.fromEntries(head.split('\n').map(line => [line.slice(0, line.indexOf(':')), line.slice(line.indexOf(':') + 1).trim()]))
  const list = value => value.slice(1, -1).split(',').map(item => item.trim()).filter(Boolean)
  return { ...field, name, body: body.trim(), labels: list(field.labels), depends: list(field.depends), private: field.private === 'true' }
}))

function fail(message) { console.error(message); process.exit(1) }

const byId = new Map(issues.map(issue => [issue.id, issue]))
if (byId.size !== issues.length) fail('Two issues share an ID.')
const ordered = []
const state = new Map()
function visit(issue, path) {
  if (state.get(issue) === 'done') return
  if (state.get(issue) === 'open') fail(`Circular dependency: ${[...path, issue.id].join(' > ')}`)
  state.set(issue, 'open')
  for (const id of issue.depends) visit(byId.get(id) ?? fail(`${issue.id} depends on ${id}, which does not exist.`), [...path, issue.id])
  state.set(issue, 'done')
  ordered.push(issue)
}
const plan = readFileSync(new URL('README.md', root), 'utf8')
for (const issue of issues) {
  for (const key of ['id', 'title', 'milestone', 'priority', 'size']) if (!issue[key]) fail(`${issue.name}: missing ${key}`)
  for (const heading of ['Bối cảnh', 'Việc cần làm', 'Tiêu chí nghiệm thu', 'Cách kiểm thử']) if (!issue.body.includes(`## ${heading}`)) fail(`${issue.id}: missing "${heading}"`)
  if (!plan.includes(`${issue.id} |`)) fail(`${issue.id} is not listed in docs/roadmap/README.md.`)
  // A release needs everything it depends on, so a P0 issue must not wait for a P1 one.
  for (const id of issue.depends) if (issue.priority === 'P0' && byId.get(id)?.priority !== 'P0') fail(`${issue.id} is P0 but waits for ${id}.`)
  visit(issue, [])
}
console.log(`${issues.length} issues, ${issues.filter(issue => issue.priority === 'P0').length} P0, ${issues.filter(issue => issue.private).length} private.`)

const [mode, target] = process.argv.slice(2)
if (mode === '--csv') {
  const cell = value => `"${value.replaceAll('"', '""')}"`
  const rows = ordered.map(issue => [issue.id, 'Story', `[${issue.id}] ${issue.title}`, issue.milestone, issue.priority === 'P0' ? 'High' : 'Medium',
    issue.labels.join(' '), `${issue.body}\n\nPhụ thuộc: ${issue.depends.join(', ') || 'không'}. Cỡ: ${issue.size}.`].map(cell).join(','))
  // The byte order mark keeps Vietnamese readable in Excel.
  writeFileSync(target ?? fail('Name the CSV file.'), `\ufeff${['Issue ID,Issue Type,Summary,Milestone,Priority,Labels,Description', ...rows].join('\r\n')}\r\n`)
  console.log(`Wrote ${target}. It includes the private issues; do not publish it.`)
} else if (mode === '--github') await publish(target ?? fail('Name the repository as owner/repo.'))
else if (mode) fail(`Unknown option ${mode}.`)

async function publish(repo) {
  const token = process.env.GITHUB_TOKEN ?? fail('Set GITHUB_TOKEN to a token that may write issues.')
  async function api(method, path, body) {
    const response = await fetch(`https://api.github.com/repos/${repo}${path}`, { method, body: body && JSON.stringify(body),
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json' } })
    if (!response.ok) fail(`${method} ${path}: HTTP ${response.status} ${await response.text()}`)
    return response.json()
  }
  async function all(path) {
    const items = []
    for (let page = 1; ; page++) {
      const batch = await api('GET', `${path}${path.includes('?') ? '&' : '?'}per_page=100&page=${page}`)
      items.push(...batch)
      if (batch.length < 100) return items
    }
  }
  const labels = new Set((await all('/labels')).map(label => label.name))
  for (const name of new Set(ordered.flatMap(issue => [...issue.labels, issue.priority, `size/${issue.size}`]))) if (!labels.has(name)) await api('POST', '/labels', { name })
  const milestones = new Map((await all('/milestones?state=all')).map(item => [item.title, item.number]))
  for (const title of [...new Set(ordered.map(issue => issue.milestone))].sort()) if (!milestones.has(title)) milestones.set(title, (await api('POST', '/milestones', { title })).number)
  // Running it again only adds what is missing.
  const numbers = new Map((await all('/issues?state=all')).flatMap(item => {
    const id = /^\[(N52-\d+)\]/.exec(item.title)?.[1]
    return id ? [[id, item.number]] : []
  }))
  for (const issue of ordered) {
    if (issue.private) { console.log(`skip   ${issue.id} (private)`); continue }
    if (numbers.has(issue.id)) { console.log(`exists ${issue.id} #${numbers.get(issue.id)}`); continue }
    const depends = issue.depends.map(id => numbers.has(id) ? `#${numbers.get(id)}` : id).join(', ')
    const created = await api('POST', '/issues', { title: `[${issue.id}] ${issue.title}`, body: depends ? `${issue.body}\n\n**Phụ thuộc:** ${depends}` : issue.body,
      labels: [...issue.labels, issue.priority, `size/${issue.size}`], milestone: milestones.get(issue.milestone) })
    numbers.set(issue.id, created.number)
    console.log(`added  ${issue.id} #${created.number}`)
    // GitHub limits how fast content may be created.
    await new Promise(resolve => setTimeout(resolve, 1200))
  }
}
