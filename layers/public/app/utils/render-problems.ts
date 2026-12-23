import { RENDER_PROBLEMS_HEADER, type RenderProblem as ReportedProblem } from '@michaelthielemann/kestrel-renderer-nuxt/static-marker'

/**
 * Something the server render left out of the page: a block that threw while rendering (`error`), a block whose type
 * has no component in `app/blocks/` (`unknown`), or data a request failed to load, such as a media item or the site
 * settings (`request`). `type` is the block type, or the subject of the failed request; `page` stands for a render that
 * failed outside the blocks.
 */
export interface RenderProblem extends ReportedProblem {
  path: string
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

/** The server log line for a problem, naming the block type, its place and the page path. */
export function renderProblemLine(problem: RenderProblem): string {
  const type = JSON.stringify(problem.type)
  const place = problem.position === undefined ? '' : ` (position ${problem.position}${problem.id === undefined ? '' : `, id ${problem.id}`})`
  if (problem.kind === 'page') return `kestrel: ${problem.path} failed to render outside its blocks: ${problem.message ?? ''}`
  if (problem.kind === 'request') return `kestrel: ${problem.type} on ${problem.path} could not be loaded, the page renders without it: ${problem.message ?? ''}`
  if (problem.kind === 'unknown') return `kestrel: block type ${type}${place} on ${problem.path} has no component in app/blocks/, the page leaves the block out`
  return `kestrel: block ${type}${place} on ${problem.path} failed to render, the page leaves the block out: ${problem.message ?? ''}`
}

/** Records a problem for the server render of `app` and writes its log line. */
export function reportRenderProblem(app: object, problem: RenderProblem, cause?: unknown, log: (...args: unknown[]) => void = console.error): void {
  renderProblems(app).push(problem)
  const { path: _path, ...reported } = problem
  reportersByApp.get(app)?.(reported)
  if (cause === undefined) log(renderProblemLine(problem))
  else log(renderProblemLine(problem), cause)
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/** Records a block that threw while rendering on `path`. */
export function reportBlockError(app: object, block: BlockPlace, path: string, error: unknown, log?: (...args: unknown[]) => void): void {
  reportRenderProblem(app, { ...block, kind: 'error', path, message: messageOf(error) }, error, log)
}

/** Records that the render of `path` failed outside its blocks, in the layout or a component of the page itself; once per render, since Nuxt announces such an error more than once. The server logs its stack with the failed request. */
export function reportPageError(app: object, path: string, error: unknown, log?: (...args: unknown[]) => void): void {
  if (renderProblems(app).some((problem) => problem.kind === 'page')) return
  reportRenderProblem(app, { kind: 'page', type: '', path, message: messageOf(error) }, undefined, log)
}

/** Records data a request failed to load while the server rendered `path`; `subject` names it, for example `media "m1"`. A subject already recorded for the render is not recorded again, since a failed read runs again for every component that asks for it. */
export function reportRequestProblem(app: object, subject: string, path: string, message: string, cause?: unknown, log?: (...args: unknown[]) => void): void {
  if (renderProblems(app).some((problem) => problem.kind === 'request' && problem.type === subject && problem.path === path)) return
  reportRenderProblem(app, { kind: 'request', type: subject, path, message }, cause, log)
}

/** Records every node among `nodes` whose type has no entry in `components`; the nodes of their slots are not visited, since the page renders none of them. `within` is the place of a list in a slot. */
export function reportUnknownBlocks(app: object, nodes: readonly { type: string, id?: string }[], components: Readonly<Record<string, unknown>>, path: string, within?: string, log?: (...args: unknown[]) => void): void {
  for (const [index, node] of nodes.entries()) {
    if (Object.hasOwn(components, node.type)) continue
    reportRenderProblem(app, { kind: 'unknown', type: node.type, ...(node.id === undefined ? {} : { id: node.id }), position: blockPosition(index, within), path }, undefined, log)
  }
}

/** The value of the render problems header: the number of problems, or `undefined` when there is none. */
export function renderProblemsHeaderValue(problems: readonly RenderProblem[]): string | undefined {
  return problems.length > 0 ? String(problems.length) : undefined
}

/** Sets the render problems header through `setHeader` when the render recorded at least one problem. */
export function setRenderProblemsHeader(problems: readonly RenderProblem[], setHeader: (name: string, value: string) => void): void {
  const value = renderProblemsHeaderValue(problems)
  if (value !== undefined) setHeader(RENDER_PROBLEMS_HEADER, value)
}
