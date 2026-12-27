const ORIGIN = Symbol.for('kestrel.error-origin')

/** Notes on `reduced` the whole error it stands for; no text form and no property list of `reduced` shows it. */
export function withOrigin(reduced: Error, origin: unknown): Error {
  return Object.defineProperty(reduced, ORIGIN, { value: origin })
}

/** The whole error behind one {@link withOrigin} noted it on, for the server log and the stored reason; any other error is its own origin. */
export function originOf(error: unknown): unknown {
  return typeof error === 'object' && error !== null && Object.hasOwn(error, ORIGIN)
    ? Reflect.get(error, ORIGIN)
    : error
}
