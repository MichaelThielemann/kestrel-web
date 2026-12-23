import { createError, type H3Event } from "h3";
import { renderReporterOf } from "../../app/utils/render-report";
import { isSourceError } from "../../app/utils/source-error";

/**
 * Tells the target that asked for a page why its render ended without one, and writes the whole message to the server
 * log. Nothing happens for a visitor's request and for an answer below 500, such as the 404 of a page that is gone.
 */
export function reportPageFailure(thrown: Error, event: H3Event, log: (line: string) => void = console.error): void {
  const report = renderReporterOf(event.node.req);
  const error = createError(thrown);
  if (report === undefined || error.statusCode < 500) return;
  const message = error.message || `answered ${error.statusCode}`;
  report({ kind: "page", type: "", message, ...(isSourceError(error) ? { cause: "source" } : {}) });
  log(`kestrel: ${event.path} failed to render outside its blocks: ${message}`);
}
