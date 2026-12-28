import { originOf } from './error-origin'

const NETWORK_CODE =
  /^(?:E(?:CONN(?:REFUSED|RESET|ABORTED)|HOSTUNREACH|HOSTDOWN|NETUNREACH|NETDOWN|TIMEDOUT|PIPE|NOTFOUND|AI_[A-Z]+)|UND_ERR_[A-Z_]+|ERR_(?:TLS|SSL)_[A-Z_]+|CERT_[A-Z_]+)$/
const NETWORK_ERRORS: ReadonlySet<unknown> = new Set(['FetchError', 'TimeoutError'])
const DEPTH = 5

function statusField(error: object): unknown {
  return [Reflect.get(error, 'status'), Reflect.get(error, 'statusCode')].find((value) => typeof value === 'number')
}

function isSource(error: object): boolean {
  const code: unknown = Reflect.get(error, 'code')
  if (typeof code === 'string' && NETWORK_CODE.test(code)) return true
  if (NETWORK_ERRORS.has(Reflect.get(error, 'name')) || Reflect.get(error, 'reached') === false) return true
  const status = statusField(error)
  return typeof status === 'number' && status >= 500 && Reflect.get(error, 'unhandled') !== true
}

/**
 * Whether a render failed because a data source did not answer or refused to: a network error, a failed fetch or an
 * answer with a status from 500, also as the cause of another error. An error of the code itself is none.
 */
export function isSourceError(thrown: unknown, depth = 0): boolean {
  const error = originOf(thrown)
  if (typeof error !== 'object' || error === null || depth > DEPTH) return false
  if (isSource(error)) return true
  const inner: unknown[] = error instanceof AggregateError ? error.errors : []
  return [Reflect.get(error, 'cause'), ...inner].some((next) => isSourceError(next, depth + 1))
}

const SYSTEM_CODE = /^(?:E[A-Z][A-Z0-9_]{1,40}|(?:UND_ERR|ERR|CERT)_[A-Z0-9_]{1,40})$/
const CLASS_NAME = /^[A-Za-z_$][\w$]{0,63}$/

function chainOf(thrown: unknown, depth = 0): object[] {
  const error = originOf(thrown)
  if (typeof error !== 'object' || error === null || depth > DEPTH) return []
  const inner: unknown[] = error instanceof AggregateError ? error.errors : []
  return [error, ...[Reflect.get(error, 'cause'), ...inner].flatMap((next) => chainOf(next, depth + 1))]
}

function statusOf(error: unknown): number | undefined {
  if (typeof error !== 'object' || error === null) return undefined
  const status = statusField(error)
  return typeof status === 'number' && Number.isInteger(status) && status >= 400 && status <= 599 ? status : undefined
}

const wrapsError = (error: object): boolean => {
  const cause: unknown = Reflect.get(error, 'cause')
  return statusOf(error) === 500 && cause instanceof Error && statusOf(cause) === undefined
}

/**
 * What can be told of an error without its message, which may carry addresses and keys: a system code such as
 * `ECONNREFUSED`, else the status of an answer as `HTTP 503`, else the name of the error class. `undefined` when none
 * of them has the form of one.
 */
export function errorCode(error: unknown): string | undefined {
  const chain = chainOf(error)
  for (const entry of chain) {
    const code: unknown = Reflect.get(entry, 'code')
    if (typeof code === 'string' && SYSTEM_CODE.test(code)) return code
  }
  const origin = chain.find((entry) => !wrapsError(entry))
  const status = statusOf(origin)
  if (status !== undefined) return `HTTP ${status}`
  const name: unknown = origin instanceof Error ? origin.name : undefined
  return typeof name === 'string' && CLASS_NAME.test(name) ? name : undefined
}
