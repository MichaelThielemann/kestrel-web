import type { RenderProblem } from "@michaelthielemann/kestrel-renderer-nuxt/static-marker";

/** The document a server render showed: its collection and id, and the language of the page. */
export interface RenderedDocument {
  collection: string;
  id: string;
  locale?: string;
}

/** Takes one part a server render left out of its page, with the document the page shows once that is known. */
export type RenderReporter = (problem: RenderProblem, document?: RenderedDocument) => void;

const REPORTER = "onProblem";

/** The `localFetch` context that hands `report` to the page render it starts; it stays in the process and no response carries it. */
export function renderReportContext(report: RenderReporter): Record<string, unknown> {
  return { [REPORTER]: report };
}

/** The reporter {@link renderReportContext} attached to a request, `undefined` for a visitor's request. */
export function renderReporterOf(request: object): RenderReporter | undefined {
  const context: unknown = Reflect.get(request, "__unenv__");
  const report: unknown = typeof context === "object" && context !== null ? Reflect.get(context, REPORTER) : undefined;
  return typeof report === "function" ? (...reported) => { Reflect.apply(report, undefined, reported); } : undefined;
}

const PAGE_ERROR = "kestrelPageError";

/** Notes in a request's context that the render of its page ended in an error, as opposed to an error of an API route. */
export function markPageError(context: Record<string, unknown>): void {
  context[PAGE_ERROR] = true;
}

/** Whether {@link markPageError} noted an error of the page render. */
export function isPageError(context: Record<string, unknown>): boolean {
  return context[PAGE_ERROR] === true;
}
