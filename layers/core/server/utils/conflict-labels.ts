import type { Kestrel } from '@michaelthielemann/kestrel'
import { routedPipeline } from '@michaelthielemann/kestrel-h3'
import { getRequestHeaders, getResponseStatus, type EventHandler, type H3Event } from 'h3'
import { collectionNames } from '../../pipelines/collections'

const CONFLICT_STATUS = 409
const PREVIEW_STEP = 'site.previewPath'
const JOB_STEP = 'bulk.job'
const ACCESS_PIPELINE = 'adminSchemaModel'

interface Conflict {
  path: string
  locale: string
  type: string
  label: string
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function conflictsOf(body: unknown): Conflict[] {
  const details = isRecord(body) ? body.details : undefined
  const conflicts = isRecord(details) && Array.isArray(details.conflicts) ? details.conflicts : []
  return conflicts.filter(
    (entry): entry is Conflict =>
      isRecord(entry) &&
      typeof entry.path === 'string' &&
      typeof entry.locale === 'string' &&
      typeof entry.type === 'string' &&
      typeof entry.label === 'string',
  )
}

/**
 * The pipeline whose access decides whether a caller may see the title of a document of `type`: the
 * collection's admin read (`<type>.manage`), which also returns drafts, since the holder of a path is often a
 * draft that the public read (`<type>.read`, anonymous callers included) would never show.
 */
export function readPipelineOf(type: string): string {
  return `readAny${collectionNames(type).singular}`
}

/**
 * A path conflict's answer without the title of each document holding a path whose collection the caller
 * cannot read: the conflict's `label` is emptied. The backend's messages name no title. `undefined` when the
 * answer names no such document.
 */
export function withoutHiddenLabels(body: unknown, readable: (type: string) => boolean): unknown {
  if (!isRecord(body)) return undefined
  const hidden = conflictsOf(body).filter((conflict) => conflict.label !== '' && !readable(conflict.type))
  if (hidden.length === 0) return undefined
  const details = isRecord(body.details) ? body.details : {}
  const conflicts = Array.isArray(details.conflicts)
    ? details.conflicts.map((entry: unknown) =>
        isRecord(entry) && hidden.some((conflict) => conflict.type === entry.type && conflict.path === entry.path)
          ? { ...entry, label: '' }
          : entry,
      )
    : details.conflicts
  return { ...body, details: { ...details, conflicts } }
}

function namedDocument(value: unknown): value is { type: string; label: string } {
  return isRecord(value) && typeof value.type === 'string' && typeof value.label === 'string'
}

/** A path preview without the title of each document it names whose collection the caller cannot read; `undefined` when it names none. */
export function withoutHiddenPreviewLabels(body: unknown, readable: (type: string) => boolean): unknown {
  if (!isRecord(body)) return undefined
  const hide = (value: unknown): unknown =>
    namedDocument(value) && value.label !== '' && !readable(value.type) ? { ...value, label: '' } : value
  const next = {
    ...body,
    conflict: hide(body.conflict),
    exposesParentSlug: hide(body.exposesParentSlug),
    ...(Array.isArray(body.shadows) ? { shadows: body.shadows.map(hide) } : {}),
  }
  return JSON.stringify(next) === JSON.stringify(body) ? undefined : next
}

/**
 * A job on many entries without the title of each document that holds a path one of its failed entries wanted and whose
 * collection the caller cannot read; `undefined` when its failures name none.
 */
export function withoutHiddenJobLabels(body: unknown, readable: (type: string) => boolean): unknown {
  const failures = isRecord(body) ? body.failures : undefined
  if (!isRecord(body) || !isRecord(failures) || !Array.isArray(failures.items)) return undefined
  const before: unknown[] = failures.items
  const items = before.map((item) => withoutHiddenLabels(item, readable) ?? item)
  return items.some((item, index) => item !== before[index]) ? { ...body, failures: { ...failures, items } } : undefined
}

async function readableTypes(kestrel: Kestrel, event: H3Event): Promise<(type: string) => boolean> {
  const headers: Record<string, string> = {}
  for (const [key, value] of Object.entries(getRequestHeaders(event)))
    if (typeof value === 'string') headers[key.toLowerCase()] = value
  const run = await kestrel.run(ACCESS_PIPELINE, { trigger: { kind: 'http', name: 'conflict labels' }, headers })
  const result: unknown = run.result
  const access = isRecord(result) && isRecord(result.pipelineAccess) ? result.pipelineAccess : {}
  return (type) => access[readPipelineOf(type)] === 'granted'
}

type Redaction = (body: unknown, readable: (type: string) => boolean) => unknown

const REDACTED_STEPS: Readonly<Record<string, Redaction>> = {
  [PREVIEW_STEP]: withoutHiddenPreviewLabels,
  [JOB_STEP]: withoutHiddenJobLabels,
}

function answerRedactions(kestrel: Pick<Kestrel, 'pipelines'>): Map<string, Redaction> {
  const redactions = new Map<string, Redaction>()
  for (const [name, pipeline] of kestrel.pipelines) {
    for (const step of pipeline.steps) {
      const redaction = REDACTED_STEPS[step.name.split(':', 1)[0] ?? '']
      if (redaction !== undefined) redactions.set(name, redaction)
    }
  }
  return redactions
}

/**
 * Wraps the API handler so a path conflict, a path preview or the results of a job on many entries never name a document
 * whose collection the caller cannot manage at that moment. A preview and a job are recognized by the steps of the pipeline
 * the request was routed to, not by its path.
 */
export function redactingConflictLabels(kestrel: Kestrel, inner: EventHandler): EventHandler {
  const redactions = answerRedactions(kestrel)
  return async (event) => {
    const answer: unknown = await inner(event)
    const status = getResponseStatus(event)
    const redact =
      status === CONFLICT_STATUS
        ? withoutHiddenLabels
        : status === 200
          ? redactions.get(routedPipeline(event) ?? '')
          : undefined
    if (redact === undefined || typeof answer !== 'string' || !answer.includes('"label"')) return answer
    let body: unknown
    try {
      body = JSON.parse(answer)
    } catch {
      return answer
    }
    if (redact(body, () => false) === undefined) return answer
    const redacted = redact(body, await readableTypes(kestrel, event))
    return redacted === undefined ? answer : JSON.stringify(redacted)
  }
}
