import type { HostWarningInput } from "@michaelthielemann/kestrel";

const collected = new Map<string, HostWarningInput>();

/**
 * Keeps a warning for the boot, which logs it and shows it under Insights; the same warning is kept once. It is
 * shown to the admin, so it names no server path, account or key value.
 */
export function collectHostWarning(warning: HostWarningInput): void {
  collected.set(JSON.stringify([warning.check, warning.pipeline, warning.message]), warning);
}

/** What the preset and the config helpers have kept so far, in the order they said it. */
export function collectedHostWarnings(): HostWarningInput[] {
  return [...collected.values()];
}

/** Drops what was kept, before another project is loaded into the same process. */
export function clearHostWarnings(): void {
  collected.clear();
}
