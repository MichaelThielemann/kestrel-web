import { readFileSync, writeFileSync } from 'node:fs'

const STATUSES = [301, 302, 307, 308]
const LONGEST = 4000
const BASE = 'http://localhost'

function stop(message) {
  console.error(`redirects-to-nginx-map: ${message}`)
  process.exit(1)
}

const quoted = (text) => `"${text.replace(/[\\"]/g, '\\$&')}"`
const source = ({ pattern }) => quoted(`~${pattern}`)
const encoded = (target) => {
  const url = new URL(target, BASE)
  return target.startsWith('/') ? `${url.pathname}${url.search}${url.hash}` : url.href
}
const target = (rule) =>
  quoted(
    encoded(rule.target).replace(/\$(\d+)|\$/g, (_, n) => {
      if (n === undefined) return '${redirect_dollar}'
      return Number(n) >= 1 && Number(n) <= 9 ? `$${Number(n)}` : ''
    }),
  )

function textProblem(text, written) {
  if ([...text].some((character) => character < ' ' || character === '\x7f')) return 'contains a control character'
  if (text.includes('\\')) return 'contains a backslash'
  return Buffer.byteLength(written) > LONGEST ? `is longer than nginx reads, ${LONGEST} bytes with its escapes` : null
}

function problem(rule) {
  if (typeof rule?.from !== 'string' || typeof rule.pattern !== 'string' || typeof rule.target !== 'string')
    return 'it lacks its source or its target'
  if (!STATUSES.includes(rule.status)) return `its status is none of ${STATUSES.join(', ')}`
  const ofSource = textProblem(rule.from, source(rule))
  if (ofSource !== null) return `its source ${ofSource}`
  if (!URL.canParse(rule.target, BASE)) return 'its target is no valid address'
  const ofTarget = textProblem(rule.target, target(rule))
  return ofTarget === null ? null : `its target ${ofTarget}`
}

const [, , list, out] = process.argv
if (list === undefined || out === undefined)
  stop('a file name is missing. Usage: node redirects-to-nginx-map.mjs <redirects.json> <out.conf>')

const redirects = JSON.parse(readFileSync(list, 'utf8'))
if (!Array.isArray(redirects)) stop(`${list} holds no list of redirects. Fix: name the redirects.json of the export.`)

const rules = redirects.filter((rule) => {
  const found = problem(rule)
  if (found !== null)
    console.error(
      `redirects-to-nginx-map: left out the redirect from ${JSON.stringify(rule?.from)}: ${found}. Fix: correct it under System → Redirects and run the script again.`,
    )
  return found === null
})

const map = (name, valueOf) =>
  `map $uri $${name} {\n  default "";\n${rules.map((rule) => `  ${source(rule)} ${valueOf(rule)};\n`).join('')}}\n`

writeFileSync(
  out,
  'geo $redirect_dollar {\n  default "$";\n}\n' +
    map('redirect_status', ({ status }) => status) +
    map('redirect_target', target) +
    map('redirect_cache_control', ({ maxAge }) =>
      quoted(typeof maxAge === 'number' ? `private, max-age=${maxAge}` : ''),
    ),
)
