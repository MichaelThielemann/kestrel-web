import { effectiveModuleConfig } from "@michaelthielemann/kestrel";

/** The authn module whose config switches the idle limit on. */
export const IDLE_SESSION_MODULE = "@michaelthielemann/kestrel-authn-multi";

/** The authn-multi config key whose number composes the `sessionTimes` pipeline; `presetModuleConfig()` writes it from `session.idleTimeoutSeconds`. */
export const IDLE_TIMEOUT_KEY = "idleTimeoutSeconds";

/** The pipeline that answers the caller's session times, which the admin follows to warn before the idle limit ends the session. */
export const SESSION_TIMES_PIPELINE = "sessionTimes";

/** Whether `modules` configure authn-multi with a number for `idleTimeoutSeconds`, which is what composes `sessionTimes`. */
export function idleSessionEnabled(modules: readonly { use: string; config?: unknown }[] | undefined): boolean {
  const entry = modules?.find((candidate) => candidate.use === IDLE_SESSION_MODULE);
  const config = entry === undefined ? undefined : effectiveModuleConfig(entry);
  if (typeof config !== "object" || config === null || !(IDLE_TIMEOUT_KEY in config)) return false;
  return typeof Reflect.get(config, IDLE_TIMEOUT_KEY) === "number";
}
