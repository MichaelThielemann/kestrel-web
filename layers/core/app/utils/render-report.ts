import type { RenderProblem } from "@michaelthielemann/kestrel-renderer-nuxt/static-marker";

/** Takes one part a server render left out of its page. */
export type RenderReporter = (problem: RenderProblem) => void;

const REPORTER = "kestrelRenderReporter";

/** The `localFetch` context that hands `report` to the page render it starts; it stays in the process and no response carries it. */
export function renderReportContext(report: RenderReporter): Record<string, unknown> {
  return { [REPORTER]: report };
}

/** The reporter {@link renderReportContext} attached to a request, `undefined` for a visitor's request. */
export function renderReporterOf(request: object): RenderReporter | undefined {
  const context: unknown = Reflect.get(request, "__unenv__");
  const report: unknown = typeof context === "object" && context !== null ? Reflect.get(context, REPORTER) : undefined;
  return typeof report === "function" ? (problem) => { Reflect.apply(report, undefined, [problem]); } : undefined;
}
