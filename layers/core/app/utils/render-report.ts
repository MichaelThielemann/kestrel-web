import type { RenderProblem } from '@michaelthielemann/kestrel-renderer-nuxt/static-marker'

/** The document a server render showed: its collection and id, and the language of the page. */
export interface RenderedDocument {
  collection: string
  id: string
  locale?: string
}

/** Takes one part a server render left out of its page, with the document the page shows once that is known. */
export type RenderReporter = (problem: RenderProblem, document?: RenderedDocument) => void

const REPORTER = 'onProblem'

/** The `localFetch` context that hands `report` to the page render it starts; it stays in the process and no response carries it. */
export function renderReportContext(report: RenderReporter): Record<string, unknown> {
  return { [REPORTER]: report }
}

/** The reporter {@link renderReportContext} attached to a request, `undefined` for a visitor's request. */
export function renderReporterOf(request: object): RenderReporter | undefined {
  const context: unknown = Reflect.get(request, '__unenv__')
  const report: unknown = typeof context === 'object' && context !== null ? Reflect.get(context, REPORTER) : undefined
  return typeof report === 'function'
    ? (...reported) => {
        Reflect.apply(report, undefined, reported)
      }
    : undefined
}

const PAGE_RENDER = 'kestrelPageRender'

/** Notes in a request's context that it renders a page, so an error it ends in is one of the page, as opposed to an error of an API route. */
export function markPageRender(context: Record<string, unknown>): void {
  context[PAGE_RENDER] = true
}

/** Whether {@link markPageRender} noted that the request renders a page. */
export function isPageRender(context: Record<string, unknown>): boolean {
  return context[PAGE_RENDER] === true
}

const COMPONENT_RENDER = 'kestrelComponentRender'

/** Notes in a request's context whether the components of its page, the layout among them, are rendering. */
export function markComponentRender(context: Record<string, unknown>, running: boolean): void {
  context[COMPONENT_RENDER] = running
}

/** Whether the error a request ended in was thrown while its components rendered, as {@link markComponentRender} noted. */
export function isComponentRender(context: Record<string, unknown>): boolean {
  return context[COMPONENT_RENDER] === true
}
