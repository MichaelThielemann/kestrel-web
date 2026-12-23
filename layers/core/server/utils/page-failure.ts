import { createError, type H3Event } from "h3";
import { publicError } from "../../app/utils/public-error";
import { isPageError, renderReporterOf } from "../../app/utils/render-report";
import { errorCode, isSourceError } from "../../app/utils/source-error";

/**
 * Follows up an error a page render ended in. The target that asked for the page learns why, the server log gets the
 * whole error, and the answer keeps the status with its standard text only, since the message can carry internal
 * addresses. An answer below 500, such as the 404 of a page that is gone, is neither reported nor logged; the errors of
 * other routes stay as they are.
 */
export function reportPageFailure(thrown: Error, event: H3Event, log: (line: string, error: unknown) => void = console.error): void {
  const report = renderReporterOf(event.node.req);
  const error = createError(thrown);
  const ofPage = isPageError(event.context);
  if (error.statusCode >= 500 && (report !== undefined || (ofPage && !error.unhandled))) {
    const code = errorCode(error);
    report?.({ kind: "page", type: "", ...(code === undefined ? {} : { code }), ...(isSourceError(error) ? { cause: "source" } : {}) });
    log(`kestrel: ${event.path.split("?", 1)[0] ?? ""} failed to render outside its blocks: ${error.message || `answered ${error.statusCode}`}`, error.cause instanceof Error ? error.cause : error);
  }
  if (!ofPage) return;
  const { message, statusMessage, data } = publicError(error);
  error.statusMessage = statusMessage;
  error.data = data;
  if (!error.unhandled) error.message = message;
}
