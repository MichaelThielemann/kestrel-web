/** Attribute on `<html>` that names how a page is delivered; only the renderer writes it, into the exported HTML. */
export const DELIVERY_ATTRIBUTE = 'data-kestrel-delivery'

/** Value of {@link DELIVERY_ATTRIBUTE} on a page exported for a static host. */
export const STATIC_DELIVERY = 'static'

/** Attribute on `<html>` that names the build that rendered the page, on every public page, live or exported. */
export const BUILD_ATTRIBUTE = 'data-kestrel-build'

/** Response header a public page carries when its server render left parts of the page out (a block that threw, a block type without a component, data that failed to load, or a text that is not read); its value is the number of such parts. */
export const RENDER_PROBLEMS_HEADER = 'x-kestrel-render-problems'

/**
 * The codes of a request for the data of a collection the site does not have: nothing answers the route of the data
 * files, no data files of the collection are written, or the site has no such language. No data source is down, so
 * rendering the page again does not help.
 */
export const MISSING_DATA_CODES = ['ERR_DATA_ROUTE', 'ERR_DATA_COLLECTION', 'ERR_DATA_LOCALE'] as const

/** One of {@link MISSING_DATA_CODES}. */
export type MissingDataCode = (typeof MISSING_DATA_CODES)[number]

/** A block type, a request or a text the server render left out of a page, or the page itself when its render failed outside the blocks. */
export interface RenderProblem {
  /** `error`: the block threw; `unknown`: the block type has no component; `request`: data failed to load; `page`: the render ended outside the blocks; `text`: a text in HTML is over a limit of what the server reads, and only the text is left out. */
  kind: 'error' | 'unknown' | 'request' | 'page' | 'text'
  /** What failed of a `page`: the layout, or another component outside the blocks, while the components rendered; or the head. Absent for any other part, such as a render hook. */
  part?: 'layout' | 'head'
  /** The block type, or what the request asked for, such as `media "m1"`; empty for `page`, and for a `text` outside the blocks. */
  type: string
  /** The block's id in the stored document. */
  id?: string
  /** Where the block sits among the blocks of its list, from 1; a block in a slot follows its parent and the slot, as in `2.left.1`. */
  position?: string
  /** The JSON Pointer to a `text`, in the props of its block, or in the document for one outside the blocks. Absent for one that comes from elsewhere, such as the data of a collection. */
  field?: string
  /** What is known of the error without its message: a system code (`ECONNREFUSED`), `HTTP` with a status, or the name of the error class; for a `text` the `details.reason` a write with it is refused with, such as `markup-too-deep`. Anything of another form is left out of the reason. */
  code?: string
  /** `source`: a data source did not answer or refused to; absent for an error of the code itself. A failed `request` is always one. */
  cause?: 'source'
}

/** A text named by a reason from {@link renderProblemsReason}: its {@link RenderProblem.field} and the {@link RenderProblem.code} it is not read for. */
export type FailedText = Pick<RenderProblem, 'field' | 'code'>

/** A block named by a reason from {@link renderProblemsReason}; `source` for one whose data source did not answer, `text` for one of whose texts is left out, with what {@link FailedText} says of it. */
export type FailedBlock = Pick<RenderProblem, 'type' | 'id' | 'position'> &
  FailedText & { kind: 'error' | 'source' | 'unknown' | 'text' }

/** A failed request named by a reason from {@link renderProblemsReason}: what it asked for, such as `media`, which one, and the {@link RenderProblem.code}. */
export interface FailedRequest {
  subject: string
  name?: string
  code?: string
}

/** What a stored reason says about the parts a page was refused for. */
export interface RenderFailure {
  /** The blocks the reason names. */
  blocks: FailedBlock[]
  /** Why the page failed outside its blocks: a data source that did not answer, or an error in the {@link RenderProblem.part} it names, `page` where it names none. */
  outside?: 'layout' | 'head' | 'page' | 'source'
  /** The texts outside the blocks the reason names; absent where it names none. */
  texts?: FailedText[]
  /** The failed requests the reason names. */
  requests: FailedRequest[]
  /** How many parts the reason does not name. */
  others: number
}

const NAMED_PROBLEMS = 10
const CODE = /^(?:HTTP [1-5]\d\d|[A-Za-z_$][\w$]{0,63})$/
const TEXT_REASON = /^[a-z]+(?:-[a-z]+)*$/
const IN_LOG = '; the server log has the message'
const COUNTED_REASON =
  /^renderer\/nuxt: .* rendered without (\d+) (?:part\(s\) of the page|block\(s\) that threw or have no component in app\/blocks\/)[ ;]/
const BLOCK_LINE =
  /^(?:\S+: )?Block ("(?:[^"\\]|\\.)*")(?: \(position ([^,()]+)(?:, id ([^()]+))?\))? (failed to render|could not read its data source|has no component|has a text)/
const PAGE_LINE =
  /^(?:\S+: )?Page (?:(layout|head) )?(failed to render|could not read a data source)(?: outside its blocks)?/
const TEXT_LINE =
  /^(?:\S+: )?(?:Page|Block "(?:[^"\\]|\\.)*"(?: \([^()]*\))?) has a text(?: at ("(?:[^"\\]|\\.)*"))?(?: outside its blocks)? that is not read(?:: ([a-z-]+))?(?:;|$)/
const REQUEST_LINE = /^(?:\S+: )?Request for ([^":]+?)(?: "([^"]*)")? failed(?:: ([^;]+))?/
const MORE_LINE = /^(\d+) more(?:;|$)/

function placed(problem: RenderProblem): string {
  const place =
    problem.position === undefined
      ? ''
      : ` (position ${problem.position}${problem.id === undefined ? '' : `, id ${problem.id}`})`
  return `Block ${JSON.stringify(problem.type)}${place}`
}

function leftOutText(problem: RenderProblem): string {
  const field = problem.field === undefined ? '' : ` at ${JSON.stringify(problem.field)}`
  const reason = problem.code !== undefined && TEXT_REASON.test(problem.code) ? `: ${problem.code}` : ''
  return problem.type === ''
    ? `Page has a text${field} outside its blocks that is not read${reason}`
    : `${placed(problem)} has a text${field} that is not read${reason}`
}

function problemText(problem: RenderProblem): string {
  if (problem.kind === 'text') return leftOutText(problem)
  const code = problem.code !== undefined && CODE.test(problem.code) ? `: ${problem.code}` : ''
  const source = problem.cause === 'source'
  if (problem.kind === 'page') {
    const failed = source ? 'could not read a data source' : 'failed to render'
    return problem.part === undefined
      ? `Page ${failed} outside its blocks${code}`
      : `Page ${problem.part} ${failed}${code}`
  }
  if (problem.kind === 'request') return `Request for ${problem.type} failed${code}`
  const block = placed(problem)
  if (problem.kind === 'unknown') return `${block} has no component in app/blocks/`
  return `${block} ${source ? 'could not read its data source' : 'failed to render'}${code}`
}

/** The reason the renderer gives for a page it refuses because its render left parts out: one line for each of the first ten problems, with what failed and its {@link RenderProblem.code}, never an error message. */
export function renderProblemsReason(path: string, problems: readonly RenderProblem[]): string {
  const lines = problems.slice(0, NAMED_PROBLEMS).map(problemText)
  if (problems.length > NAMED_PROBLEMS) lines.push(`${problems.length - NAMED_PROBLEMS} more`)
  return `${path}: ${lines.join('\n')}${problems.some(({ kind }) => kind !== 'unknown' && kind !== 'text') ? IN_LOG : ''}`
}

/** The reason for a page whose response carries {@link RENDER_PROBLEMS_HEADER} while the target reported no problem. */
export function countedProblemsReason(path: string, count: string): string {
  return `renderer/nuxt: ${path} rendered without ${count} part(s) of the page (blocks that threw or have no component in app/blocks/, or data that failed to load); the server log names them`
}

const KINDS: Readonly<Record<string, FailedBlock['kind']>> = {
  'has no component': 'unknown',
  'could not read its data source': 'source',
  'has a text': 'text',
}

function outsideOf(line: string): RenderFailure['outside'] {
  const [, part, failed] = PAGE_LINE.exec(line) ?? []
  if (failed === undefined) return undefined
  if (failed !== 'failed to render') return 'source'
  return part === 'layout' || part === 'head' ? part : 'page'
}

function textOf(line: string): FailedText | undefined {
  const [found, field, code] = TEXT_LINE.exec(line) ?? []
  if (found === undefined) return undefined
  return {
    ...(field === undefined ? {} : { field: String(JSON.parse(field)) }),
    ...(code === undefined ? {} : { code }),
  }
}

function blockOf(line: string): FailedBlock | undefined {
  const [, type, position, id, verb] = BLOCK_LINE.exec(line) ?? []
  if (type === undefined || verb === undefined) return undefined
  const parsed: unknown = JSON.parse(type)
  return {
    kind: KINDS[verb] ?? 'error',
    type: String(parsed),
    ...(position === undefined ? {} : { position }),
    ...(id === undefined ? {} : { id }),
    ...textOf(line),
  }
}

function requestOf(line: string): FailedRequest | undefined {
  const [, subject, name, code] = REQUEST_LINE.exec(line) ?? []
  if (subject === undefined) return undefined
  return { subject, ...(name === undefined ? {} : { name }), ...(code === undefined ? {} : { code }) }
}

/** What a reason from {@link renderProblemsReason} or {@link countedProblemsReason} names, `undefined` for any other reason. */
export function renderFailureOf(reason: string | null | undefined): RenderFailure | undefined {
  if (reason === null || reason === undefined) return undefined
  const count = COUNTED_REASON.exec(reason)?.[1]
  const failure: RenderFailure = { blocks: [], requests: [], others: Number(count ?? 0) }
  for (const line of count === undefined ? reason.split('\n') : []) {
    const block = blockOf(line)
    const outside = outsideOf(line)
    const request = requestOf(line)
    const text = textOf(line)
    if (block !== undefined) failure.blocks.push(block)
    else if (outside !== undefined) failure.outside = outside
    else if (text !== undefined) failure.texts = [...(failure.texts ?? []), text]
    else if (request === undefined) failure.others += Number(MORE_LINE.exec(line)?.[1] ?? 0)
    else failure.requests.push(request)
  }
  return failure.blocks.length > 0 ||
    failure.outside !== undefined ||
    failure.texts !== undefined ||
    failure.requests.length > 0 ||
    failure.others > 0
    ? failure
    : undefined
}
