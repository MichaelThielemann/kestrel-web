import { createBodyBudget } from '@michaelthielemann/kestrel'
import { textOf } from '../../text-of'

/** The request body limits the layer hands to the HTTP handler; a member that is absent keeps Kestrel's default. */
export interface BodyLimits {
  maxJsonBodyBytes?: number
  maxBufferedBodyBytes?: number
  jsonBodyReadTimeoutMs?: number
}

const MAX_BUFFERED_BODY_BYTES = 'NUXT_KESTREL_LIMITS_MAX_BUFFERED_BODY_BYTES'

function wholeNumber(name: string, variable: string, value: unknown): number | undefined {
  const text = textOf(value ?? '').trim()
  const parsed = text === '' ? 0 : Number(text)
  if (!Number.isSafeInteger(parsed) || parsed < 0)
    throw new Error(`limits: ${name} (${variable}) must be a whole number, 0 or more, got ${JSON.stringify(value)}`)
  return parsed === 0 ? undefined : parsed
}

/**
 * The limits of `runtimeConfig.kestrel.limits`: `0` or an empty value leaves Kestrel's default in place (1 MiB for a
 * body, 30 s to read it, room for 8 uploads and 4 JSON bodies of the largest size at the same time); anything but a
 * whole number stops the start.
 */
export function bodyLimits(
  limits: { maxJsonBodyBytes?: unknown; maxBufferedBodyBytes?: unknown; jsonBodyReadTimeoutMs?: unknown } | undefined,
): BodyLimits {
  const maxJsonBodyBytes = wholeNumber(
    'maxJsonBodyBytes',
    'NUXT_KESTREL_LIMITS_MAX_JSON_BODY_BYTES',
    limits?.maxJsonBodyBytes,
  )
  const maxBufferedBodyBytes = wholeNumber(
    'maxBufferedBodyBytes',
    MAX_BUFFERED_BODY_BYTES,
    limits?.maxBufferedBodyBytes,
  )
  const jsonBodyReadTimeoutMs = wholeNumber(
    'jsonBodyReadTimeoutMs',
    'NUXT_KESTREL_LIMITS_JSON_BODY_READ_TIMEOUT_MS',
    limits?.jsonBodyReadTimeoutMs,
  )
  return {
    ...(maxJsonBodyBytes === undefined ? {} : { maxJsonBodyBytes }),
    ...(maxBufferedBodyBytes === undefined ? {} : { maxBufferedBodyBytes }),
    ...(jsonBodyReadTimeoutMs === undefined ? {} : { jsonBodyReadTimeoutMs }),
  }
}

/** Throws when `maxBufferedBodyBytes` has no room for one body of `maxBodyBytes` beside the part kept for requests without a file; the message names the variable and the smallest valid value. */
export function assertBufferedBodyRoom(limits: BodyLimits, maxBodyBytes: number | undefined): void {
  if (limits.maxBufferedBodyBytes === undefined) return
  createBodyBudget({
    ...limits,
    maxBodyBytes,
    setting: `limits: maxBufferedBodyBytes (${MAX_BUFFERED_BODY_BYTES}) has no room for one upload beside the requests without a file`,
  })
}
