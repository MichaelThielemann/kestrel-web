import { RENDER_PROBLEMS_HEADER } from '@michaelthielemann/kestrel-renderer-nuxt/static-marker'

/** A block the server render left out of the page: one that threw while rendering, or one whose type has no component in `app/blocks/`. */
export interface RenderProblem {
  kind: 'error' | 'unknown'
  type: string
  path: string
  message?: string
}

const problemsByApp = new WeakMap<object, RenderProblem[]>()

/** The problems recorded for one server render, keyed by its Nuxt app instance; empty when none was recorded. */
export function renderProblems(app: object): RenderProblem[] {
  let problems = problemsByApp.get(app)
  if (problems === undefined) {
    problems = []
    problemsByApp.set(app, problems)
  }
  return problems
}

/** The server log line for a problem, naming the block type and the page path. */
export function renderProblemLine(problem: RenderProblem): string {
  const type = JSON.stringify(problem.type)
  if (problem.kind === 'unknown') return `kestrel: block type ${type} on ${problem.path} has no component in app/blocks/, the page leaves the block out`
  return `kestrel: block ${type} on ${problem.path} failed to render, the page leaves the block out: ${problem.message ?? ''}`
}

/** Records a problem for the server render of `app` and writes its log line. */
export function reportRenderProblem(app: object, problem: RenderProblem, cause?: unknown, log: (...args: unknown[]) => void = console.error): void {
  renderProblems(app).push(problem)
  if (cause === undefined) log(renderProblemLine(problem))
  else log(renderProblemLine(problem), cause)
}

/** Records a block that threw while rendering on `path`. */
export function reportBlockError(app: object, type: string, path: string, error: unknown, log?: (...args: unknown[]) => void): void {
  reportRenderProblem(app, { kind: 'error', type, path, message: error instanceof Error ? error.message : String(error) }, error, log)
}

/** Records every node among `nodes` whose type has no entry in `components`; the nodes of their slots are not visited, since the page renders none of them. */
export function reportUnknownBlocks(app: object, nodes: readonly { type: string }[], components: Readonly<Record<string, unknown>>, path: string, log?: (...args: unknown[]) => void): void {
  for (const node of nodes) {
    if (!Object.hasOwn(components, node.type)) reportRenderProblem(app, { kind: 'unknown', type: node.type, path }, undefined, log)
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
