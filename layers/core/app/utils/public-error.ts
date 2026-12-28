import { STATUS_CODES } from 'node:http'
import { originOf, withOrigin } from './error-origin'

const REQUEST_ID = /^[\w-]{1,64}$/

/** What a page tells a visitor's browser about an error: the status with its standard text and, for a support request, the id of the failed request. */
export interface PublicError {
  statusCode: number
  statusMessage: string
  message: string
  data?: { requestId: string }
}

function field(value: unknown, key: string): unknown {
  return typeof value === 'object' && value !== null ? Reflect.get(value, key) : undefined
}

/** Reduces an error to its {@link PublicError}: a message, `data` or a status text of another server can carry addresses and keys. */
export function publicError(error: unknown): PublicError {
  const status = Number(field(error, 'statusCode') ?? field(error, 'status'))
  const statusCode = status >= 400 && status <= 599 ? status : 500
  const text = STATUS_CODES[statusCode] ?? 'Error'
  const requestId = field(field(error, 'data'), 'requestId')
  return {
    statusCode,
    statusMessage: text,
    message: text,
    ...(typeof requestId === 'string' && REQUEST_ID.test(requestId) ? { data: { requestId } } : {}),
  }
}

function reduce(error: unknown, create: (reduced: PublicError) => Error): Error {
  const reduced = create(publicError(error))
  Object.defineProperty(reduced, 'stack', { value: `${reduced.name}: ${reduced.message}` })
  return withOrigin(reduced, error)
}

/**
 * The store `errors` that reduces every error written to it to its {@link publicError}, built with `create`, so that a
 * component that prints one shows neither an address nor a key. `log` gets the whole error. A server build of Nuxt
 * writes a plain 500 in place of an error without a status, such as a failed connection; `takeMasked` answers the error
 * the one being written stands for, and `undefined` when Nuxt replaced none.
 */
export function reducedErrors<T extends Record<string, Error | undefined>>(
  errors: T,
  create: (reduced: PublicError) => Error,
  log: (error: unknown) => void,
  takeMasked: () => unknown = () => undefined,
): T {
  return new Proxy(errors, {
    set(target, key, value: unknown) {
      if (!value || originOf(value) !== value) return Reflect.set(target, key, value)
      const whole = takeMasked() ?? value
      log(whole)
      return Reflect.set(target, key, reduce(whole, create))
    },
  })
}
