/** The parts of a request a run that an event starts for one entry of a job does not have. */
export const REQUEST_BOUND_READS: ReadonlySet<string> = new Set(['token', 'headers', 'ip'])

/**
 * Base step names (without a factory argument or query string) of the shipped modules this preset configures whose
 * description reads a part of the request in {@link REQUEST_BOUND_READS}, with the path each reads. `boot.test.ts`
 * boots the playground preset with every feature and asserts this list matches the booted manifest exactly.
 */
export const REQUEST_BOUND_STEPS: ReadonlyMap<string, string> = new Map<string, string>([
  ['authn.changePassword', 'token?'],
  ['authn.confirmPassword', 'token'],
  ['authn.endOtherSessions', 'token'],
  ['authn.endSession', 'token'],
  ['authn.listSessions', 'token'],
  ['authn.loadSession', 'token'],
  ['authn.logout', 'token'],
  ['authn.requireRecentAuth', 'token'],
  ['mfa.check', 'token'],
  ['ratelimit.check', 'ip?'],
])

/**
 * Base step names of those modules that put a route parameter in place for the steps behind them, with the parameters each
 * writes: a step behind one may read them although the route has none of that name. `boot.test.ts` keeps this list complete too.
 */
export const PARAM_WRITING_STEPS: ReadonlyMap<string, readonly string[]> = new Map([
  ['content.loadTrash', ['params.entry', 'params.id']],
])

/** The description a derivation reads of a step spec: what it reads of the request and which route parameters it writes, `undefined` for a step that does neither. */
export function describeRequestBound(spec: string): { summary: string; reads: string[]; writes: string[] } | undefined {
  const name = spec.split(/[:?]/, 1)[0] ?? spec
  const read = REQUEST_BOUND_STEPS.get(name)
  const writes = PARAM_WRITING_STEPS.get(name)
  return read === undefined && writes === undefined
    ? undefined
    : { summary: '', reads: read === undefined ? [] : [read], writes: [...(writes ?? [])] }
}
