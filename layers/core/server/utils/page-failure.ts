import { createError, type H3Event } from 'h3'
import { originOf } from '../../app/utils/error-origin'
import { publicError } from '../../app/utils/public-error'
import { isComponentRender, isPageRender, markPageRender, renderReporterOf } from '../../app/utils/render-report'
import { errorCode, isSourceError } from '../../app/utils/source-error'

/** The hooks {@link markPageRenders} watches; every hook is called with its event as the last argument. */
export interface PageRenderHooks {
  beforeEach: (run: (call: { name: string; args: unknown[] }) => void) => unknown
}

function isRenderCall(value: unknown): value is { event: H3Event } {
  return (
    typeof value === 'object' &&
    value !== null &&
    'event' in value &&
    typeof value.event === 'object' &&
    value.event !== null &&
    'context' in value.event
  )
}

/**
 * Marks every request that renders a page ({@link markPageRender}) ahead of the first `render:before` hook, so that an
 * error thrown in one is an error of the page, whichever plugin registered its hook first.
 */
export function markPageRenders(hooks: PageRenderHooks): void {
  hooks.beforeEach(({ name, args }) => {
    const call = args.at(-1)
    if (name === 'render:before' && isRenderCall(call)) markPageRender(call.event.context)
  })
}

/** Whether an error Nitro captured ended the answer. One Nuxt reports for a failed read (`async-data`) does not: the page renders with it. */
export const endsAnswer = (tags?: unknown): boolean => !(Array.isArray(tags) && tags.includes('async-data'))

/**
 * Follows up an error a page render ended in. The target that asked for the page learns why, the server log gets the
 * whole error, and the answer keeps the status with its standard text only, since the message can carry internal
 * addresses. An answer below 500, such as the 404 of a page that is gone, is neither reported nor logged; the errors of
 * other routes stay as they are.
 */
export function reportPageFailure(
  thrown: Error,
  event: H3Event,
  log: (line: string, error: unknown) => void = console.error,
): void {
  const report = renderReporterOf(event.node.req)
  const error = createError(thrown)
  const ofPage = isPageRender(event.context)
  if (error.statusCode >= 500 && (report !== undefined || (ofPage && !error.unhandled))) {
    const code = errorCode(error)
    const thrownOn = originOf(error)
    const origin = thrownOn instanceof Error ? thrownOn : error
    report?.({
      kind: 'page',
      ...(isComponentRender(event.context) ? { part: 'layout' } : {}),
      type: '',
      ...(code === undefined ? {} : { code }),
      ...(isSourceError(error) ? { cause: 'source' } : {}),
    })
    log(
      `kestrel: ${event.path.split('?', 1)[0] ?? ''} failed to render outside its blocks: ${origin.message || `answered ${error.statusCode}`}`,
      origin.cause instanceof Error ? origin.cause : origin,
    )
  }
  if (!ofPage) return
  const { message, statusMessage, data } = publicError(error)
  error.statusMessage = statusMessage
  error.data = data
  if (!error.unhandled) error.message = message
}
