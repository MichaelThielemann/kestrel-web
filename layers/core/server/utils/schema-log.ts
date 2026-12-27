import { httpLogLine, type HttpLogEntry, type Logger } from '@michaelthielemann/kestrel'

/** The pipeline `GET /admin/schema` runs. */
export const SCHEMA_PIPELINE = 'adminSchemaModel'

/** The `http` log line of a `GET /admin/schema` request, which the layer answers outside the API adapter that writes the line for every other route. */
export function schemaLogLine(entry: Omit<HttpLogEntry, 'pipeline'>): Record<string, unknown> {
  return httpLogLine({ ...entry, pipeline: SCHEMA_PIPELINE })
}

/** Writes the `http` line of a `GET /admin/schema` request to `logger`. */
export function logSchemaRequest(logger: Pick<Logger, 'info'>, entry: Omit<HttpLogEntry, 'pipeline'>): void {
  logger.info('http', schemaLogLine(entry))
}

/** What a `GET /admin/schema` request came to, as `logSchemaOutcome` logs it. */
export interface SchemaOutcome {
  status: number
  runId?: string
  reason?: string
}

function failureOf(error: unknown): { status: number; reason: string } {
  const status: unknown = typeof error === 'object' && error !== null ? Reflect.get(error, 'statusCode') : undefined
  const message: unknown = typeof error === 'object' && error !== null ? Reflect.get(error, 'message') : undefined
  return {
    status: typeof status === 'number' ? status : 500,
    reason: typeof message === 'string' ? message : String(error),
  }
}

/**
 * Runs `work`, which records its status, run id and reason on the outcome it is handed, and writes the `http` line
 * once afterwards. An error `work` throws is logged with its own `statusCode`, or 500, and thrown on.
 */
export async function logSchemaOutcome<T>(
  logger: Pick<Logger, 'info'>,
  request: Omit<HttpLogEntry, 'pipeline' | 'status' | 'runId' | 'reason'>,
  work: (outcome: SchemaOutcome) => Promise<T>,
): Promise<T> {
  const outcome: SchemaOutcome = { status: 200 }
  try {
    return await work(outcome)
  } catch (error) {
    Object.assign(outcome, failureOf(error))
    throw error
  } finally {
    logSchemaRequest(logger, { ...request, status: outcome.status, runId: outcome.runId, reason: outcome.reason })
  }
}
