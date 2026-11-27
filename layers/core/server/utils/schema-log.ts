import { httpLogLine, type HttpLogEntry, type Logger } from "@michaelthielemann/kestrel";

/** The pipeline `GET /admin/schema` runs. */
export const SCHEMA_PIPELINE = "adminSchemaModel";

/** The `http` log line of a `GET /admin/schema` request, which the layer answers outside the API adapter that writes the line for every other route. */
export function schemaLogLine(entry: Omit<HttpLogEntry, "pipeline">): Record<string, unknown> {
  return httpLogLine({ ...entry, pipeline: SCHEMA_PIPELINE });
}

/** Writes the `http` line of a `GET /admin/schema` request to `logger`. */
export function logSchemaRequest(logger: Pick<Logger, "info">, entry: Omit<HttpLogEntry, "pipeline">): void {
  logger.info("http", schemaLogLine(entry));
}
