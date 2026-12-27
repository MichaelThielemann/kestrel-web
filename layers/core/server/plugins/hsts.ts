import config from '~~/kestrel.config'
import { secureCookies } from '../../pipelines/ratelimit-buckets'
import { textOf } from '../../text-of'

/** The `max-age` the layer sends when `hstsMaxAge` is unset and the session cookie is marked `Secure`: one year. */
export const DEFAULT_HSTS_MAX_AGE = 31536000

/**
 * The `Strict-Transport-Security` value for `runtimeConfig.kestrel.hstsMaxAge`, or `undefined` for `0`, which sends no
 * header. An unset or empty value takes {@link DEFAULT_HSTS_MAX_AGE} where `secure` holds and sends nothing otherwise.
 */
export function hstsHeader(maxAge: unknown, secure = false): string | undefined {
  const text = textOf(maxAge ?? '').trim()
  const seconds = text === '' ? (secure ? DEFAULT_HSTS_MAX_AGE : 0) : Number(text)
  if (!Number.isSafeInteger(seconds) || seconds < 0)
    throw new Error(
      `hsts: hstsMaxAge (NUXT_KESTREL_HSTS_MAX_AGE) must be a whole number of seconds, 0 or more, got ${JSON.stringify(maxAge)}`,
    )
  return seconds === 0 ? undefined : `max-age=${seconds}`
}

export default defineNitroPlugin((nitro) => {
  const header = hstsHeader(useRuntimeConfig().kestrel.hstsMaxAge, !import.meta.dev && secureCookies(config.modules))
  if (header === undefined) return
  nitro.hooks.hook('request', (event) => {
    setResponseHeader(event, 'strict-transport-security', header)
  })
})
