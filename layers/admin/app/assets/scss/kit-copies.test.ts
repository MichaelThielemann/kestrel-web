import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { compile, compileString } from 'sass'
import { boundaryCast } from '#kestrel/cast'
import { parse } from 'vue/compiler-sfc'
import { describe, expect, it } from 'vitest'

const APP = fileURLToPath(new URL('../../', import.meta.url))
const ELEMENT = 1
const TEXT = 2
const INTERPOLATION = 5
const ATTRIBUTE = 6
const DIRECTIVE = 7

interface Node {
  type: number
  tag?: string
  name?: string
  value?: { content: string }
  content?: string | object
  arg?: { content?: string }
  exp?: { content?: string }
  props?: Node[]
  children?: Node[]
}

interface Source {
  name: string
  source: string
}

interface Rule {
  file: string
  selectors: string[]
  declarations: Map<string, string>
}

const kit = (name: string): boolean => name.startsWith('components/ui/') || name.startsWith('assets/scss/')

const sources: Source[] = readdirSync(APP, { recursive: true, encoding: 'utf8' })
  .map((name) => name.replaceAll('\\', '/'))
  .filter((name) => name.endsWith('.vue'))
  .map((name) => ({ name, source: readFileSync(join(APP, name), 'utf8') }))

const outsideKit = sources.filter((source) => !kit(source.name))

const scripts: Source[] = readdirSync(APP, { recursive: true, encoding: 'utf8' })
  .map((name) => name.replaceAll('\\', '/'))
  .filter((name) => name.endsWith('.ts') && !/\.(test|d)\.ts$/.test(name) && !kit(name))
  .map((name) => ({ name, source: readFileSync(join(APP, name), 'utf8') }))

function elements(source: string): Node[] {
  const found: Node[] = []
  const visit = (node: Node): void => {
    if (node.type === ELEMENT) found.push(node)
    for (const child of node.children ?? []) visit(child)
  }
  const ast = parse(source).descriptor.template?.ast
  if (ast) visit(boundaryCast<Node>(ast, 'json'))
  return found
}

const descendants = (node: Node): Node[] =>
  (node.children ?? []).flatMap((child) => [...(child.type === ELEMENT ? [child] : []), ...descendants(child)])

const TEXT_TAGS = ['span', 'strong', 'em', 'p']

function isWords(node: Node): boolean {
  if (node.type === INTERPOLATION) return true
  if (node.type === ELEMENT) return TEXT_TAGS.includes(node.tag ?? '') && (node.children ?? []).some(isWords)
  return node.type === TEXT && typeof node.content === 'string' && node.content.trim() !== ''
}

function spinnerWithWords(source: string): boolean {
  return elements(source).some((element) => {
    if (element.tag === 'KestrelUiButton') return false
    const children = element.children ?? []
    return children.some((child) => child.tag === 'KestrelUiSpinner') && children.some(isWords)
  })
}

function attribute(element: Node, name: string): string {
  return (element.props ?? [])
    .flatMap((prop) => {
      if (prop.type === ATTRIBUTE && prop.name === name) return [prop.value?.content ?? '']
      if (prop.type === DIRECTIVE && prop.arg?.content === name) return [prop.exp?.content ?? '']
      return []
    })
    .join(' ')
}

const expression = (node: Node): string =>
  typeof node.content === 'object' ? String(Reflect.get(node.content, 'content') ?? '') : ''

function words(element: Node): string {
  return (element.children ?? [])
    .filter((child) => child.type === INTERPOLATION)
    .map(expression)
    .join(' ')
}

function dismissesByHand(source: string): boolean {
  return elements(source).some(
    (element) =>
      element.tag === 'KestrelUiButton' &&
      attribute(element, 'icon') === 'x' &&
      /dismiss/i.test(attribute(element, 'aria-label')),
  )
}

function cancelsByHand(source: string): boolean {
  return elements(source)
    .filter(
      (element) =>
        element.tag === 'template' &&
        (element.props ?? []).some(
          (prop) => prop.type === DIRECTIVE && prop.name === 'slot' && prop.arg?.content === 'footer',
        ),
    )
    .some((footer) => {
      const within = (node: Node): boolean =>
        (node.tag === 'KestrelUiButton' &&
          /common\.cancel|cancelLabel|stopLabel|mediaReplace\.stop/.test(words(node))) ||
        (node.children ?? []).some(within)
      return within(footer)
    })
}

const isRaw = (element: Node): boolean =>
  !/^(Kestrel|Ui)[A-Z]|^(NuxtLink|template|slot|component)$/.test(element.tag ?? '')

function classNames(element: Node): string[] {
  return (element.props ?? []).flatMap((prop) => {
    if (prop.type === ATTRIBUTE && prop.name === 'class')
      return (prop.value?.content ?? '').split(/\s+/).filter(Boolean)
    return prop.type === DIRECTIVE && prop.arg?.content === 'class' ? writtenOut(prop.exp?.content ?? '') : []
  })
}

function saysSomething(element: Node): boolean {
  return (element.children ?? []).some(
    (child) =>
      child.type === INTERPOLATION ||
      child.tag === 'KestrelUiMessageLines' ||
      (child.type === TEXT && typeof child.content === 'string' && child.content.trim() !== ''),
  )
}

function emptyLineByHand(source: string): boolean {
  return elements(source).some(
    (element) =>
      isRaw(element) && saysSomething(element) && classNames(element).some((name) => /__(empty|none)$/.test(name)),
  )
}

const TONE_ICON =
  /noticeIcon|^'?(triangle-alert|circle-check|circle-x|info)\b|'(triangle-alert|circle-check|circle-x|info)'/

function named(element: Node): string {
  const [first] = classNames(element)
  return first ? `.${first}` : (element.tag ?? '')
}

function noteLinesByHand(source: string): string[] {
  return elements(source)
    .filter(
      (element) =>
        isRaw(element) &&
        ['p', 'div', 'span'].includes(element.tag ?? '') &&
        (element.children ?? []).some(
          (child) => isWords(child) || /^KestrelUi(Message|Failure)Lines$/.test(child.tag ?? ''),
        ) &&
        (element.children ?? []).some(
          (child) => /^(Kestrel)?UiIcon$/.test(child.tag ?? '') && TONE_ICON.test(attribute(child, 'name')),
        ),
    )
    .map(named)
}

const DASH_STRING = /(['"`])—\1/

function showsDash(element: Node): boolean {
  const children = element.children ?? []
  const spoken = children.filter((child) => child.type === TEXT || child.type === INTERPOLATION)
  return (
    (spoken.length === 1 && spoken[0]?.type === TEXT && String(spoken[0].content).trim() === '—') ||
    children.some((child) => child.type === INTERPOLATION && DASH_STRING.test(expression(child))) ||
    (element.props ?? []).some(
      (prop) =>
        (prop.type === ATTRIBUTE && prop.value?.content === '—') ||
        (prop.type === DIRECTIVE && DASH_STRING.test(prop.exp?.content ?? '')),
    )
  )
}

function codeDashes(code: string): string[] {
  let declared = 'script'
  return code.split('\n').flatMap((line) => {
    declared = /^(?:export\s+)?(?:async\s+)?(?:function|const|let)\s+(\w+)/.exec(line)?.[1] ?? declared
    return DASH_STRING.test(line.replace(/\/\/.*$/, '')) ? [declared] : []
  })
}

function scriptDashes(source: string): string[] {
  const { script, scriptSetup } = parse(source).descriptor
  return codeDashes([script?.content ?? '', scriptSetup?.content ?? ''].join('\n'))
}

function dashesByHand(source: string): string[] {
  return [...elements(source).filter(showsDash).map(named), ...scriptDashes(source)]
}

function buttonsOutsideActions(source: string): string[] {
  return elements(source)
    .filter((element) => element.tag === 'KestrelUiAlert')
    .flatMap((alert) => {
      const within = descendants(alert)
      const inActions = new Set(
        within
          .filter(
            (element) =>
              element.tag === 'template' &&
              (element.props ?? []).some(
                (prop) => prop.type === DIRECTIVE && prop.name === 'slot' && prop.arg?.content === 'actions',
              ),
          )
          .flatMap(descendants),
      )
      return within.filter((element) => element.tag === 'KestrelUiButton' && !inActions.has(element)).map(named)
    })
}

function selectionCountByHand(source: string): boolean {
  return elements(source).some((element) => isRaw(element) && /['`]selection\.count/.test(words(element)))
}

const PLACEMENT =
  /^(margin(-.*)?|position|inset(-.*)?|top|right|bottom|left|z-index|align-self|justify-self|vertical-align|flex(-grow|-shrink|-basis)?|order|grid-(area|column|row)|max-(inline-size|width)|min-(inline-size|width)|overflow-wrap|pointer-events)$/
const BLOCK_PLACEMENT = /^(padding(-.*)?|justify-content|text-align|min-(block-size|height)|background)$/
const PLACED: Record<string, RegExp[]> = {
  KestrelUiBadge: [PLACEMENT],
  KestrelUiStatusDot: [PLACEMENT],
  KestrelUiLoadingText: [PLACEMENT, BLOCK_PLACEMENT],
  KestrelUiEmptyText: [PLACEMENT, BLOCK_PLACEMENT],
  KestrelUiNoteLine: [PLACEMENT, /^padding(-.*)?$/],
  KestrelUiSelectionCount: [PLACEMENT, /^(padding(-.*)?|white-space)$/],
}

interface Placed {
  name: string
  allowed: RegExp[]
}

function writtenOut(expression: string): string[] {
  return [...expression.matchAll(/'([\w-]+)'|(?:^|[{,])\s*([a-zA-Z][\w-]*)\s*(?=:)/g)]
    .map((match) => match[1] ?? match[2] ?? '')
    .filter(Boolean)
}

function placedClasses(source: string): Placed[] {
  return elements(source).flatMap((element) => {
    const allowed = PLACED[element.tag ?? '']
    return allowed ? classNames(element).map((name) => ({ name, allowed })) : []
  })
}

function rulesOf(file: string, css: string): Rule[] {
  return [...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((rule) => ({
    file,
    selectors: (rule[1] ?? '').split(/,(?![^()]*\))/).map((selector) => selector.trim()),
    declarations: new Map(
      (rule[2] ?? '')
        .split(';')
        .map((line) => line.split(/:(.*)/s).map((part) => part.trim()))
        .filter((part) => part[0] && part[1])
        .map((part) => [part[0]!, part[1]!]),
    ),
  }))
}

function styleRules(source: Source): Rule[] {
  return [...source.source.matchAll(/<style([^>]*)>([\s\S]*?)<\/style>/g)].flatMap((block) => {
    const body = (block[2] ?? '').replace(/@import\s+['"][^'"]*['"];?/g, '')
    const css = /lang="scss"/.test(block[1] ?? '')
      ? compileString(body, { url: pathToFileURL(join(APP, source.name)) }).css
      : body
    return rulesOf(source.name, css)
  })
}

const globalRules = rulesOf('assets/scss', compile(fileURLToPath(new URL('./main.scss', import.meta.url))).css)
const outsideRules = [
  ...outsideKit.flatMap(styleRules),
  ...globalRules.filter((rule) => !rule.selectors.some((selector) => selector.includes('.ui-'))),
]

const value = (rule: Rule, ...properties: string[]): string =>
  properties.map((property) => rule.declarations.get(property) ?? '').find(Boolean) ?? ''

const INSET = /^(var\(--k-space-(4|6|8)\)|[468]px)$/
const BADGE_PADDING = /^(0(px)?|[12]px|var\(--k-space-2\)) (var\(--k-space-(4|6|8)\)|[468]px)$/

function drawsBadge(rule: Rule): boolean {
  return (
    /--k-radius-(sm|md|full)/.test(value(rule, 'border-radius')) &&
    (INSET.test(value(rule, 'padding-inline')) || BADGE_PADDING.test(value(rule, 'padding'))) &&
    /--k-text-(xs|sm)/.test(value(rule, 'font-size'))
  )
}

function drawsDot(rule: Rule): boolean {
  const size = /^(6px|8px|var\(--k-space-(6|8)\))$/
  return (
    /--k-radius-full|50%/.test(value(rule, 'border-radius')) &&
    size.test(value(rule, 'inline-size', 'width')) &&
    size.test(value(rule, 'block-size', 'height'))
  )
}

function subjectHas(selector: string, name: string): boolean {
  const plain = selector.replace(/:deep\(([^)]*)\)/g, '$1').replace(/:where\(([^)]*)\)$/, '$1')
  const subject = plain.split(/\s*[\s>+~]\s*/).at(-1) ?? ''
  return new RegExp(`\\.${name}(?![\\w-])`).test(subject)
}

function restyles(rules: Rule[], classes: Placed[]): string[] {
  return classes.flatMap(({ name, allowed }) =>
    rules
      .filter((rule) => rule.selectors.some((selector) => subjectHas(selector, name)))
      .flatMap((rule) =>
        [...rule.declarations.keys()]
          .filter((property) => !property.startsWith('--') && !allowed.some((pattern) => pattern.test(property)))
          .map((property) => `.${name} { ${property} }`),
      ),
  )
}

interface Found {
  file: string
  name: string
}

interface Exception extends Found {
  reason: string
}

const BADGE_EXCEPTIONS: Exception[] = [
  {
    file: 'components/MediaVariantChip.vue',
    name: '.media-variant-chip',
    reason: 'laid over a picture on the inverse ground, which no badge tone has',
  },
  {
    file: 'components/MediaUploadTile.vue',
    name: '.media-upload-tile__processing',
    reason: 'a caption across the foot of a picture on the overlay ground, which no badge tone has',
  },
  {
    file: 'components/InsightsGraphPanel.vue',
    name: '.insights-graph-panel__chip',
    reason: 'an event name set as tinted code, without the mark every toned badge carries',
  },
]

const DOT_EXCEPTIONS: Exception[] = []

const PLACE_EXCEPTIONS: Exception[] = []

const DASH_EXCEPTIONS: Exception[] = [
  {
    file: 'components/field/Choice.vue',
    name: 'singleOptions',
    reason: 'the label of the choice that picks nothing, an option of a control',
  },
  {
    file: 'components/field/DateZone.vue',
    name: 'shown',
    reason: 'the value of a read-only control, as the inputs of the kit show it',
  },
  {
    file: 'components/SystemEvents.vue',
    name: 'relative',
    reason: 'the figure of a stat tile, set in the size of the tile',
  },
  { file: 'components/SystemImages.vue', name: 'relative', reason: 'a time inside a sentence' },
  {
    file: 'components/SystemReplication.vue',
    name: 'relative',
    reason: 'the figure of a stat tile and a time inside a sentence',
  },
  { file: 'components/SystemReplication.vue', name: 'absoluteWithZone', reason: 'a time inside a sentence' },
  {
    file: 'components/SystemReplication.vue',
    name: 'KestrelUiStat',
    reason: 'the figure of a stat tile, set in the size of the tile',
  },
]

const NOTE_EXCEPTIONS: Exception[] = [
  {
    file: 'components/CollectionListTable.vue',
    name: '.list-table__scheduled',
    reason: 'the planned step under a status, muted, with a clock until it is missed',
  },
  {
    file: 'components/InsightsBootWarnings.vue',
    name: '.insights-warnings__summary-label',
    reason: 'the heading of a disclosure, not a line of its body',
  },
  {
    file: 'components/InsightsGraphNode.vue',
    name: '.insights-graph-node__missing',
    reason: 'a count on a node of the graph, its words for screen readers only',
  },
  {
    file: 'components/field/RepeaterRowToggle.vue',
    name: '.ui-repeater__marker',
    reason: 'the mark inside the toggle of a row, part of the button',
  },
]

const BUTTON_EXCEPTIONS: Exception[] = [
  {
    file: 'components/SystemEventsBlocked.vue',
    name: 'KestrelUiButton',
    reason: 'one button per listed run, it acts on that entry and not on the box',
  },
]

const withButton: Found[] = outsideKit.flatMap((source) =>
  buttonsOutsideActions(source.source).map((name) => ({ file: source.name, name })),
)

const withNoteLine: Found[] = outsideKit.flatMap((source) =>
  noteLinesByHand(source.source).map((name) => ({ file: source.name, name })),
)

const withDash: Found[] = [
  ...outsideKit.flatMap((source) => dashesByHand(source.source).map((name) => ({ file: source.name, name }))),
  ...scripts.flatMap((source) => codeDashes(source.source).map((name) => ({ file: source.name, name }))),
]

function subjectOf(selector: string): string {
  const subject =
    selector
      .replace(/:(deep|where)\(([^)]*)\)$/, '$2')
      .split(/\s*[\s>+~]\s*/)
      .at(-1) ?? ''
  return subject.match(/(\.[\w-]+)+/)?.[0] ?? subject
}

function drawn(draws: (rule: Rule) => boolean): Found[] {
  return outsideRules
    .filter(draws)
    .flatMap((rule) => rule.selectors.map((selector) => ({ file: rule.file, name: subjectOf(selector) })))
}

const same = (one: Found, other: Found): boolean => one.file === other.file && one.name === other.name

function offenders(found: Found[], exceptions: Exception[]): string[] {
  return [
    ...new Set(
      found.filter((copy) => !exceptions.some((entry) => same(entry, copy))).map(({ file, name }) => `${file} ${name}`),
    ),
  ].sort()
}

const withBadge = drawn(drawsBadge)
const withDot = drawn(drawsDot)

function restyled(): Found[] {
  const all = [...outsideKit.flatMap(styleRules), ...globalRules]
  return outsideKit.flatMap((source) =>
    restyles(all, placedClasses(source.source)).map((rule) => ({ file: source.name, name: rule })),
  )
}

const ONE_LINE_FAILURES: Readonly<Record<string, string>> = {
  'actions/steps/duplicate.ts': 'the error of the action result, which no view shows',
}

const SERVER_TEXT: Readonly<Record<string, string>> = {
  'utils/api-failure.ts': 'builds the text of a failed request for every reader',
  'actions/media.ts': 'an upload refused for a reason the admin does not know, set apart for who manages the system',
  'actions/steps/form.ts': 'the errors of named fields',
}

const readsServerText = (code: string): boolean =>
  /\bserverDetail\(|\{\s*text:\s*[\w.]+,\s*server:\s*true\s*\}/.test(code)

const quotesAnswer = (code: string): boolean =>
  /\bt\([^()]*\{[^{}]*\b(?:e|err|error|failure|item)\.message\b/.test(code)

const showsRawMessage = (code: string): boolean =>
  /\bapiErrorMessage\b|\bsetError(?:\?\.)?\(\s*(?:\w+\.)*(?:e|err|error|failure|item|problem|entry|field)\.message\b|\$\{\s*(?:\w+\.)*(?:e|err|error|failure|item|problem|entry|field)\.message\s*\}/.test(
    code,
  )

const putsDisclosureInline = (code: string): boolean =>
  /<(p|span)\b(?:[^>"]|"[^"]*")*(?<!\/)>(?:(?!<\/\1\s*>)[\s\S])*?<KestrelUiMessageLines\b/.test(code) ||
  [
    ...code.matchAll(
      /<KestrelUiNoteLine\b((?:[^>"]|"[^"]*")*)>(?:(?!<\/KestrelUiNoteLine\s*>)[\s\S])*?<KestrelUiMessageLines\b/g,
    ),
  ].some(([, attributes = '']) => !/\bas="div"/.test(attributes))

const wordsInOneLine = (code: string): boolean => /\bfailureText\(|\bidApart:\s*false\b/.test(code)

const PASSES_MESSAGES_ON: Readonly<Record<string, string>> = {
  'actions/steps/api.ts': 'hands the failed answer on to whoever words it',
  'utils/row-errors.ts':
    'lists the places of server messages, which only an administrator reads, apart from the sentence',
  'utils/unworded-entries.ts':
    'lists server messages by their field, which only an administrator reads, apart from the sentence',
}

const BARE_LEADS: Readonly<Record<string, string>> = {
  'actions/mediaReplace.ts': 'its lead is the cause itself: the file is gone',
  'utils/login-errors.ts':
    'before sign-in a stranger is told no cause, which could tell whether an account exists: only too many attempts, a server not reached and the error id',
  'composables/useAuth.ts':
    'the session check of the sign-in page: before sign-in a stranger is told no cause, only a server not reached and the error id',
}

const bareFailureBox = (code: string): boolean =>
  [...code.matchAll(/<KestrelUiAlert\b(?:[^>"]|"[^"]*")*>([\s\S]*?)<\/KestrelUiAlert\s*>/g)].some(([, body = '']) =>
    /^\{\{\s*t\(\s*'[\w.]*(?:fail|loadError|unreachable)[\w.]*'(?:,\s*\{[^{}]*\})?,?\s*\)\s*\}\}$/i.test(
      body.replace(/<template #actions>[\s\S]*?<\/template>|<\/?p\b[^>]*>/g, '').trim(),
    ),
  )

const TRANSLATED = String.raw`[\w.]*\bt\(`
const CHOSEN = String.raw`[^,()?]+\?\s*${TRANSLATED}'[\w.]*'\)\s*:\s*${TRANSLATED}`
const LEAD = String.raw`(?:${TRANSLATED}|${CHOSEN})`

const leadAlone = (code: string): boolean =>
  [...code.matchAll(new RegExp(String.raw`\bfailureDisplay\(\s*[\w.]*\bt,\s*(?:${LEAD}|(\w+)\s*,)`, 'g'))].some(
    (call) => {
      const name = call[1]
      if (name === undefined) return true
      const declared = [
        ...code.slice(0, call.index).matchAll(new RegExp(String.raw`\bconst ${name}(?:: [\w<>]+)? = `, 'g')),
      ].at(-1)
      return declared !== undefined && new RegExp(`^${LEAD}`).test(code.slice(declared.index + declared[0].length))
    },
  )

describe('copies of kit parts in the admin', () => {
  it('names the cause of a failure after its lead, as apiErrorDisplay words it', () => {
    expect(
      [...sources, ...scripts]
        .filter((source) => leadAlone(source.source))
        .map((source) => source.name)
        .sort(),
    ).toEqual(Object.keys(BARE_LEADS).sort())
    expect(leadAlone("failureDisplay(deps.t, deps.t('a'), err)")).toBe(true)
    expect(leadAlone("failureDisplay(t, answeredMessage(t, err, t('a')), err)")).toBe(false)
    expect(leadAlone("const lead = t('a')\nfailureDisplay(t, lead, err)")).toBe(true)
    expect(leadAlone("const lead = gone ? t('a') : t('b')\nfailureDisplay(t, lead, err)")).toBe(true)
    expect(leadAlone("failureDisplay(t, gone ? t('a') : t('b'), err)")).toBe(true)
    expect(leadAlone("const lead = t('a')\nfailureDisplay(t, answeredMessage(t, err, lead), err)")).toBe(false)
    expect(leadAlone("const said = t('a')\nconst said = wordOf(err)\nfailureDisplay(t, said, err)")).toBe(false)
  })

  it('shows no failed load as a sentence without its error', () => {
    expect(
      [...sources, ...scripts].filter((source) => bareFailureBox(source.source)).map((source) => source.name),
    ).toEqual([])
    expect(
      bareFailureBox(
        '<KestrelUiAlert v-if="failed" variant="warning">\n  {{ t(\'x.loadFailed\') }}\n  <template #actions><b /></template>\n</KestrelUiAlert>',
      ),
    ).toBe(true)
    expect(
      bareFailureBox('<KestrelUiAlert v-if="failed"><KestrelUiMessageLines :text="failed" /></KestrelUiAlert>'),
    ).toBe(false)
    expect(
      bareFailureBox('<KestrelUiAlert v-if="failed"><p class="a">{{ t(\'x.loadFailed\') }}</p></KestrelUiAlert>'),
    ).toBe(true)
    expect(
      bareFailureBox('<KestrelUiAlert v-if="failed">{{ t(\'x.loadError\', { n: count }) }}</KestrelUiAlert>'),
    ).toBe(true)
  })

  it('words a failure as one string only where the place takes nothing else, so every box sets cause, fix and error id apart', () => {
    const found = [...sources, ...scripts]
      .filter((source) => wordsInOneLine(source.source))
      .map((source) => source.name)
    expect(found.sort()).toEqual(Object.keys(ONE_LINE_FAILURES).sort())
  })

  it('takes the text of the server only where it is worded for the reader, so no view or action shows it on its own', () => {
    const found = [...sources, ...scripts]
      .filter((source) => readsServerText(source.source))
      .map((source) => source.name)
    expect(found.sort()).toEqual(Object.keys(SERVER_TEXT).sort())
    expect(
      [...sources, ...scripts].filter((source) => quotesAnswer(source.source)).map((source) => source.name),
    ).toEqual([])
    expect(quotesAnswer("t('x.failed', { reason: err.message })")).toBe(true)
    expect(readsServerText('{ text: detail, server: true }')).toBe(true)
    expect(readsServerText('{ lines: [], server: true }')).toBe(false)
  })

  it('hands no unworded message of a request to the reader', () => {
    const found = [...sources, ...scripts].filter(
      (source) => !Object.hasOwn(PASSES_MESSAGES_ON, source.name) && showsRawMessage(source.source),
    )
    expect(found.map((source) => source.name)).toEqual([])
    for (const code of [
      'apiErrorMessage(e)',
      'ops.setError?.(err.message)',
      'ctx.input.ops.setError(failure.message)',
      '`${lead} ${e.message}`',
      'setError(problem.message)',
      '`${entry.message}`',
      'setError(item.field.message)',
    ])
      expect(showsRawMessage(code)).toBe(true)
    expect(showsRawMessage('ctx.fail(err.message)')).toBe(false)
  })

  it('puts no failure text, which may hold a disclosure, inside an element for inline content', () => {
    expect(sources.filter((source) => putsDisclosureInline(source.source)).map((source) => source.name)).toEqual([])
    expect(putsDisclosureInline('<p class="a"><KestrelUiMessageLines :text="x" /></p>')).toBe(true)
    expect(putsDisclosureInline('<p>a</p><div><KestrelUiMessageLines :text="x" /></div>')).toBe(false)
    expect(
      putsDisclosureInline('<KestrelUiNoteLine tone="error"><KestrelUiMessageLines :text="x" /></KestrelUiNoteLine>'),
    ).toBe(true)
    expect(
      putsDisclosureInline('<KestrelUiNoteLine as="div"><KestrelUiMessageLines :text="x" /></KestrelUiNoteLine>'),
    ).toBe(false)
  })

  it('writes a spinner beside its words as the loading text', () => {
    expect(outsideKit.filter((source) => spinnerWithWords(source.source)).map((source) => source.name)).toEqual([])
  })

  it('draws no badge by hand', () => {
    expect(offenders(withBadge, BADGE_EXCEPTIONS)).toEqual([])
  })

  it('draws no status dot by hand', () => {
    expect(offenders(withDot, DOT_EXCEPTIONS)).toEqual([])
  })

  it('closes a notice with the one dismiss button', () => {
    expect(outsideKit.filter((source) => dismissesByHand(source.source)).map((source) => source.name)).toEqual([])
  })

  it('cancels a dialog with the one cancel button of its footer', () => {
    expect(outsideKit.filter((source) => cancelsByHand(source.source)).map((source) => source.name)).toEqual([])
  })

  it('writes a muted line that says there is nothing as the empty text', () => {
    expect(outsideKit.filter((source) => emptyLineByHand(source.source)).map((source) => source.name)).toEqual([])
  })

  it('writes no dash for a missing value by hand', () => {
    expect(offenders(withDash, DASH_EXCEPTIONS)).toEqual([])
  })

  it('writes a line with the icon of its tone as the note line', () => {
    expect(offenders(withNoteLine, NOTE_EXCEPTIONS)).toEqual([])
  })

  it('places every button of an alert box through its actions slot', () => {
    expect(offenders(withButton, BUTTON_EXCEPTIONS)).toEqual([])
  })

  it('writes how many are selected as the selection count', () => {
    expect(outsideKit.filter((source) => selectionCountByHand(source.source)).map((source) => source.name)).toEqual([])
  })

  it('only places a badge, dot, loading text, empty text or note line from outside, by a class written out in class or :class', () => {
    const excepted = (copy: Found): boolean =>
      PLACE_EXCEPTIONS.some((entry) => entry.file === copy.file && copy.name.startsWith(`${entry.name} {`))
    expect([
      ...new Set(
        restyled()
          .filter((copy) => !excepted(copy))
          .map(({ file, name }) => `${file} ${name}`),
      ),
    ]).toEqual([])
  })

  it('keeps an exception only where the copy is still there, with its reason', () => {
    for (const [entries, found] of [
      [BADGE_EXCEPTIONS, withBadge],
      [DOT_EXCEPTIONS, withDot],
      [DASH_EXCEPTIONS, withDash],
      [NOTE_EXCEPTIONS, withNoteLine],
      [BUTTON_EXCEPTIONS, withButton],
    ] as const) {
      for (const entry of entries) {
        expect(entry.reason.length, entry.name).toBeGreaterThan(20)
        expect(
          found.some((copy) => same(entry, copy)),
          entry.name,
        ).toBe(true)
      }
    }
    const placed = restyled()
    for (const entry of PLACE_EXCEPTIONS) {
      expect(entry.reason.length, entry.name).toBeGreaterThan(20)
      expect(
        placed.some((copy) => copy.file === entry.file && copy.name.startsWith(`${entry.name} {`)),
        entry.name,
      ).toBe(true)
    }
  })

  it('recognises each kind of copy and lets the primitive be placed', () => {
    expect(spinnerWithWords('<template><p><KestrelUiSpinner />{{ a }}</p></template>')).toBe(true)
    expect(
      spinnerWithWords('<template><KestrelUiButton><KestrelUiSpinner />{{ a }}</KestrelUiButton></template>'),
    ).toBe(false)
    expect(spinnerWithWords('<template><span><KestrelUiSpinner /></span></template>')).toBe(false)
    const [badge] = rulesOf(
      'a',
      '.a { border-radius: var(--k-radius-sm); padding: 0 var(--k-space-4); font-size: var(--k-text-sm) }',
    )
    const [dot] = rulesOf('a', '.a { border-radius: var(--k-radius-full); width: 6px; height: 6px }')
    expect(drawsBadge(badge!)).toBe(true)
    expect(drawsDot(dot!)).toBe(true)
    expect(spinnerWithWords('<template><p><KestrelUiSpinner /><span>{{ a }}</span></p></template>')).toBe(true)
    expect(spinnerWithWords('<template><p><KestrelUiSpinner /><KestrelUiIcon name="x" /></p></template>')).toBe(false)
    for (const css of [
      'border-radius: var(--k-radius-sm); padding: 2px var(--k-space-6)',
      'border-radius: var(--k-radius-sm); padding-inline: 6px',
      'border-radius: var(--k-radius-md); padding-inline: var(--k-space-6)',
    ]) {
      expect(drawsBadge(rulesOf('a', `.a { ${css}; font-size: var(--k-text-sm) }`)[0]!), css).toBe(true)
    }
    expect(
      placedClasses('<template><KestrelUiBadge :class="{ one: a, \'two-b\': b }">x</KestrelUiBadge></template>').map(
        ({ name }) => name,
      ),
    ).toEqual(['one', 'two-b'])
    expect(
      placedClasses("<template><KestrelUiStatusDot :class=\"a ? 'one' : 'two'\" /></template>").map(({ name }) => name),
    ).toEqual(['one', 'two'])
    expect(subjectOf('.x > .y__z:hover')).toBe('.y__z')
    const badgeClass = placedClasses('<template><KestrelUiBadge class="y">x</KestrelUiBadge></template>')
    expect(restyles(rulesOf('a', '.x .y { margin: 0; position: absolute }'), badgeClass)).toEqual([])
    expect(restyles(rulesOf('a', '.x .y { line-height: 1 } .y .z { color: red }'), badgeClass)).toEqual([
      '.y { line-height }',
    ])
    expect(restyles(rulesOf('a', '.x :deep(.y) { min-block-size: 1rem }'), badgeClass)).toEqual([
      '.y { min-block-size }',
    ])
    const blockClass = placedClasses('<template><KestrelUiLoadingText class="y">x</KestrelUiLoadingText></template>')
    expect(restyles(rulesOf('a', '.y { padding: 1rem; min-block-size: 1rem; color: red }'), blockClass)).toEqual([
      '.y { color }',
    ])
  })

  it('recognises a dismiss or cancel button drawn by hand', () => {
    expect(
      dismissesByHand('<template><KestrelUiButton icon="x" :aria-label="t(\'toast.dismiss\')" /></template>'),
    ).toBe(true)
    expect(
      dismissesByHand('<template><KestrelUiButton icon="x" :aria-label="t(\'common.remove\')" /></template>'),
    ).toBe(false)
    expect(
      cancelsByHand(
        "<template><A><template #footer><div><KestrelUiButton>{{ t('common.cancel') }}</KestrelUiButton></div></template></A></template>",
      ),
    ).toBe(true)
    expect(cancelsByHand('<template><A><template #footer><KestrelUiDialogCancel /></template></A></template>')).toBe(
      false,
    )
    expect(
      cancelsByHand("<template><form><KestrelUiButton>{{ t('common.cancel') }}</KestrelUiButton></form></template>"),
    ).toBe(false)
  })

  it('recognises an empty line, a note line and a selection count drawn by hand', () => {
    expect(emptyLineByHand('<template><p class="a__empty">{{ t(\'x\') }}</p></template>')).toBe(true)
    expect(emptyLineByHand('<template><td class="a__none">none</td></template>')).toBe(true)
    expect(emptyLineByHand('<template><div class="a__empty"><KestrelUiEmptyState /></div></template>')).toBe(false)
    expect(
      emptyLineByHand('<template><KestrelUiEmptyText class="a__empty">{{ a }}</KestrelUiEmptyText></template>'),
    ).toBe(false)
    expect(
      noteLinesByHand('<template><p class="a__note b"><KestrelUiIcon name="triangle-alert" />{{ a }}</p></template>'),
    ).toEqual(['.a__note'])
    expect(
      noteLinesByHand(
        '<template><p><KestrelUiIcon :name="noticeIcon[tone]" /><KestrelUiMessageLines :text="a" /></p></template>',
      ),
    ).toEqual(['p'])
    expect(
      noteLinesByHand(
        "<template><p><KestrelUiIcon :name=\"missed ? 'triangle-alert' : 'clock'\" />{{ a }}</p></template>",
      ),
    ).toEqual(['p'])
    expect(
      noteLinesByHand(
        '<template><div class="a__gaps"><KestrelUiIcon name="triangle-alert" /><KestrelUiFailureLines :cause="a" /></div></template>',
      ),
    ).toEqual(['.a__gaps'])
    expect(noteLinesByHand('<template><p><KestrelUiIcon name="folder" />{{ a }}</p></template>')).toEqual([])
    expect(noteLinesByHand('<template><p><KestrelUiIcon name="info" /></p></template>')).toEqual([])
    expect(selectionCountByHand("<template><span>{{ countMessage(t, 'selection.count', n) }}</span></template>")).toBe(
      true,
    )
    expect(
      selectionCountByHand(
        "<template><KestrelUiSelectionCount>{{ countMessage(t, 'selection.count', n) }}</KestrelUiSelectionCount></template>",
      ),
    ).toBe(false)
  })

  it('finds a button placed by hand in an alert box, and none in its actions or outside', () => {
    expect(
      buttonsOutsideActions(
        '<template><KestrelUiAlert><div class="a__row"><KestrelUiButton class="a__go" /></div></KestrelUiAlert></template>',
      ),
    ).toEqual(['.a__go'])
    expect(
      buttonsOutsideActions(
        '<template><KestrelUiAlert><KestrelUiButton /><template #actions><KestrelUiButton class="b" /></template></KestrelUiAlert></template>',
      ),
    ).toEqual(['KestrelUiButton'])
    expect(
      buttonsOutsideActions(
        '<template><KestrelUiButton /><KestrelUiAlert><template #actions><span><KestrelUiButton /></span></template></KestrelUiAlert></template>',
      ),
    ).toEqual([])
  })

  it('takes the sentence form of a failure from a caller that asks for it', () => {
    expect(wordsInOneLine('failureDisplay(t, lead, trace, { idApart: false })')).toBe(true)
    expect(wordsInOneLine('failureDisplay(t, lead, trace)')).toBe(false)
  })

  it('reads a dash in a script file by the name that declares it', () => {
    expect(
      codeDashes("export function at(n: number | null): string {\n  return n === null ? '—' : String(n)\n}"),
    ).toEqual(['at'])
  })

  it('takes only a text or string that is exactly the dash for a missing value', () => {
    expect(dashesByHand('<template><td class="a__size">—</td></template>')).toEqual(['.a__size'])
    expect(dashesByHand('<template><td><A v-if="x" /><template v-else>—</template></td></template>')).toEqual([
      'template',
    ])
    expect(dashesByHand('<template><dd>{{ a ?? \'—\' }}</dd><A value="—" /></template>')).toEqual(['dd', 'A'])
    expect(
      dashesByHand('<script setup lang="ts">\nfunction at(n: number | null) {\n  return n ?? \'—\'\n}\n</script>'),
    ).toEqual(['at'])
    expect(
      dashesByHand(
        '<script setup lang="ts">\nconst label = `${a} — ${b}`\n</script><template><p :aria-label="`${a} — ${b}`">{{ a }} — {{ b }}</p><span>one — two</span></template>',
      ),
    ).toEqual([])
  })

  it('scans the whole app', () => {
    expect(outsideKit.length).toBeGreaterThan(100)
    expect(outsideRules.length).toBeGreaterThan(500)
  })
})
