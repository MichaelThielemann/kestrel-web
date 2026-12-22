/** The parts of a request an import, check or export run does not have: it is started by an event. */
export const REQUEST_BOUND_READS: ReadonlySet<string> = new Set(["token", "headers", "ip"]);

/**
 * Base step names (without a factory argument or query string) of the shipped modules this preset configures whose
 * description reads a part of the request in {@link REQUEST_BOUND_READS}, with the path each reads. `boot.test.ts`
 * boots the playground preset with every feature and asserts this list matches the booted manifest exactly.
 */
export const REQUEST_BOUND_STEPS: ReadonlyMap<string, string> = new Map<string, string>([
  ["authn.changePassword", "token?"],
  ["authn.confirmPassword", "token"],
  ["authn.endOtherSessions", "token"],
  ["authn.endSession", "token"],
  ["authn.listSessions", "token"],
  ["authn.loadSession", "token"],
  ["authn.logout", "token"],
  ["authn.requireRecentAuth", "token"],
  ["mfa.check", "token"],
  ["ratelimit.check", "ip?"],
]);
