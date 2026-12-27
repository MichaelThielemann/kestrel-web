import {
  RENDER_PROBLEMS_HEADER,
  type RenderProblem as ReportedProblem,
} from '@michaelthielemann/kestrel-renderer-nuxt/static-marker'
import { toApiError } from '#kestrel-core/app/utils/api-error'
import { originOf } from '#kestrel-core/app/utils/error-origin'
import { errorCode, isSourceError } from '#kestrel-core/app/utils/source-error'

/**
 * Something the server render left out of the page: a block that threw while rendering (`error`), a block whose type
 * has no component in `app/blocks/` (`unknown`), or data a request failed to load, such as a media item or the site
 * settings (`request`), or a part of the page outside its blocks (`page`), or a text in HTML over a limit of what the
 * server reads (`text`). `type` is the block type, or the subject of the failed request; `message` is for the server log
 * alone.
 */
export interface RenderProblem extends ReportedProblem {
  path: string
  message?: string
}

/** The block a problem is about: its type, its id in the stored document and its place among the visible blocks. */
export type BlockPlace = Pick<ReportedProblem, 'type' | 'id' | 'position'>

const problemsByApp = new WeakMap<object, RenderProblem[]>()
const reportersByApp = new WeakMap<object, (problem: ReportedProblem) => void>()

/** The problems recorded for one server render, keyed by its Nuxt app instance; empty when none was recorded. */
export function renderProblems(app: object): RenderProblem[] {
  let problems = problemsByApp.get(app)
  if (problems === undefined) {
    problems = []
    problemsByApp.set(app, problems)
  }
  return problems
}

/** Hands every problem the server render of `app` records from here on to `report` as well. */
export function forwardRenderProblems(app: object, report: (problem: ReportedProblem) => void): void {
  reportersByApp.set(app, report)
}

/** The place of the block at `index` of a list; `within` is the parent's place and slot for a list in a slot. */
export function blockPosition(index: number, within?: string): string {
  return within === undefined ? String(index + 1) : `${within}.${index + 1}`
}

const placeOf = ({ position, id }: Partial<BlockPlace>): string =>
  position === undefined ? '' : ` (position ${position}${id === undefined ? '' : `, id ${id}`})`

/** The server log line for a problem, naming the block type, its place and the page path. */
export function renderProblemLine(problem: RenderProblem): string {
  const type = JSON.stringify(problem.type)
  const place = placeOf(problem)
  if (problem.kind === 'request')
    return `kestrel: ${problem.type} on ${problem.path} could not be loaded, the page renders without it: ${problem.message ?? ''}`
  if (problem.kind === 'page') return `kestrel: ${problem.message ?? ''}`
  if (problem.kind === 'text') {
    const text = problem.field === undefined ? 'a text' : `the text at ${JSON.stringify(problem.field)}`
    return `kestrel: ${text} ${problem.type === '' ? 'outside the blocks' : `of block ${type}${place}`} on ${problem.path} ${problem.message ?? ''}`
  }
  if (problem.kind === 'unknown')
    return `kestrel: block type ${type}${place} on ${problem.path} has no component in app/blocks/, the page leaves the block out`
  return `kestrel: block ${type}${place} on ${problem.path} failed to render, the page leaves the block out: ${problem.message ?? ''}`
}

/** Records a problem for the server render of `app` and writes its log line. */
export function reportRenderProblem(
  app: object,
  problem: RenderProblem,
  cause?: unknown,
  log: (...args: unknown[]) => void = console.error,
): void {
  renderProblems(app).push(problem)
  const { path: _path, message: _message, ...reported } = problem
  reportersByApp.get(app)?.(reported)
  if (cause === undefined) log(renderProblemLine(problem))
  else log(renderProblemLine(problem), cause)
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function codeOf(error: unknown): { code?: string } {
  const code = errorCode(error)
  return code === undefined ? {} : { code }
}

/** Records a block that threw while rendering on `path`. */
export function reportBlockError(
  app: object,
  block: BlockPlace,
  path: string,
  thrown: unknown,
  log?: (...args: unknown[]) => void,
): void {
  const error = originOf(thrown)
  reportRenderProblem(
    app,
    {
      ...block,
      kind: 'error',
      path,
      message: messageOf(error),
      ...codeOf(error),
      ...(isSourceError(error) ? { cause: 'source' } : {}),
    },
    error,
    log,
  )
}

/** Records a hook of the head, such as `tags:resolve`, that failed while the server rendered `path`. */
export function reportHeadError(
  app: object,
  hook: string,
  path: string,
  thrown: unknown,
  log?: (...args: unknown[]) => void,
): void {
  const error = originOf(thrown)
  reportRenderProblem(
    app,
    {
      kind: 'page',
      part: 'head',
      type: '',
      path,
      message: `the hook ${JSON.stringify(hook)} of the head on ${path} failed: ${messageOf(error)}`,
      ...codeOf(error),
      ...(isSourceError(error) ? { cause: 'source' } : {}),
    },
    error,
    log,
  )
}

/** Tells `failed` of every hook called through `hooks` that throws or rejects. The head calls its hooks without looking at their outcome, so an error in one would reach nobody. */
export function watchHeadHooks<Args extends [string, ...unknown[]]>(
  hooks: { callHook: (...args: Args) => unknown },
  failed: (name: string, error: unknown) => void,
): void {
  const call = hooks.callHook
  hooks.callHook = (...args) => {
    const outcome = call.apply(hooks, args)
    if (outcome instanceof Promise) outcome.catch((error: unknown) => failed(args[0], error))
    return outcome
  }
}

/** What a failed read says about itself: the server's message, or the status of an answer without one. */
export function requestFailure(error: unknown): string {
  const { message, status } = toApiError(error)
  return message || `answered ${status}`
}

/** Records data a request failed to load while the server rendered `path`; `subject` names it, for example `media "m1"`. A subject already recorded for the render is not recorded again, since a failed read runs again for every component that asks for it. */
export function reportRequestProblem(
  app: object,
  subject: string,
  path: string,
  message: string,
  cause?: unknown,
  log?: (...args: unknown[]) => void,
): void {
  if (
    renderProblems(app).some(
      (problem) => problem.kind === 'request' && problem.type === subject && problem.path === path,
    )
  )
    return
  reportRenderProblem(app, { kind: 'request', type: subject, path, message, ...codeOf(cause) }, cause, log)
}

/** Where a text that is left out stands: its block, none for one outside the blocks, and the JSON Pointer to it in the props of the block or in the document. */
export interface TextPlace {
  block?: BlockPlace | undefined
  field?: string
}

/** Why a text is not read: the `details.reason` a write with it is refused with, that as the end of a sentence about the text, and what helps. */
export interface TextRefusal {
  reason: string
  message: string
  fix: string
}

/** Records a text in HTML the server render of `path` leaves out, because reading it could keep the server busy. */
export function reportTextProblem(
  app: object,
  { block, field }: TextPlace,
  path: string,
  { reason, message, fix }: TextRefusal,
  log?: (...args: unknown[]) => void,
): void {
  reportRenderProblem(
    app,
    {
      kind: 'text',
      type: '',
      ...block,
      ...(field === undefined ? {} : { field }),
      code: reason,
      path,
      message: `${message}, so the page leaves it out (${reason}; fix: ${fix}; \`kestrel upgrade data\` lists every stored text like it as data/deep-html)`,
    },
    undefined,
    log,
  )
}

const LARGE_LIST = 100
const largeLists = new WeakMap<object, Set<string>>()

/**
 * Warns once per server render and collection when a list without a limit puts more than 100 entries into the page at
 * `path`. The page is complete, so the warning does not count toward the header.
 */
export function reportLargeList(
  app: object,
  collection: string,
  count: number,
  path: string,
  log: (...args: unknown[]) => void = console.warn,
): void {
  const reported = largeLists.get(app) ?? new Set<string>()
  largeLists.set(app, reported)
  if (count <= LARGE_LIST || reported.has(collection)) return
  reported.add(collection)
  log(
    `kestrel: the HTML of ${path} carries all ${count} entries of "${collection}", which makes the page slow to load, because useCollectionData("${collection}") has no limit there (fix: set a limit, such as limit: 20, and offer the rest with showMore())`,
  )
}

/** Records every node among `nodes` whose type has no entry in `components`; the nodes of their slots are not visited, since the page renders none of them. `within` is the place of a list in a slot. */
export function reportUnknownBlocks(
  app: object,
  nodes: readonly { type: string; id?: string }[],
  components: Readonly<Record<string, unknown>>,
  path: string,
  within?: string,
  log?: (...args: unknown[]) => void,
): void {
  for (const [index, node] of nodes.entries()) {
    if (Object.hasOwn(components, node.type)) continue
    reportRenderProblem(
      app,
      {
        kind: 'unknown',
        type: node.type,
        ...(node.id === undefined ? {} : { id: node.id }),
        position: blockPosition(index, within),
        path,
      },
      undefined,
      log,
    )
  }
}

/** The value of the render problems header: the number of problems, or `undefined` when there is none. */
export function renderProblemsHeaderValue(problems: readonly RenderProblem[]): string | undefined {
  return problems.length > 0 ? String(problems.length) : undefined
}

/** Sets the render problems header through `setHeader` when the render recorded at least one problem. */
export function setRenderProblemsHeader(
  problems: readonly RenderProblem[],
  setHeader: (name: string, value: string) => void,
): void {
  const value = renderProblemsHeaderValue(problems)
  if (value !== undefined) setHeader(RENDER_PROBLEMS_HEADER, value)
}
