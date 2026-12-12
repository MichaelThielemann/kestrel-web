import { ROLELESS_PIPELINES } from "./checkPreset";
import type { Feature } from "./checkPreset";
import type { PipelineChanges } from "./field-grants";

/** The `authz-roles` lists that name the preset's pipelines it lets through on purpose. */
export interface PresetAuthzPipelines {
  /** The write pipelines a caller without an identity reaches: the sign-in steps. */
  publicWrites: string[];
  /** The pipelines every signed-in account may run without an `authz.require` step. */
  permissionlessPipelines: string[];
}

const PUBLIC_WRITES: readonly (readonly [string, Feature | undefined])[] = [
  ["login", undefined],
  ["setupSecondFactor", "mfa"],
];

const OWN_ACCOUNT_PIPELINES = ["changePassword", "confirmPassword"];

/**
 * The `publicWrites` and `permissionlessPipelines` of `authz-roles` for the preset's pipelines once `features` and
 * `changes` (the `exclude` and `overrides` given to `definePreset()`) apply. `publicWrites` holds `login` and, with
 * `mfa`, `setupSecondFactor`; `permissionlessPipelines` holds `me` and `logout` (the module's default, which the
 * list replaces), `changePassword` and `confirmPassword`. An excluded pipeline is left out. A hand-written
 * `authz-roles` entry takes both lists from here and appends the project's own pipelines.
 */
export function presetAuthzPipelines(features: readonly Feature[], changes: PipelineChanges = {}): PresetAuthzPipelines {
  const excluded = new Set(changes.exclude ?? []);
  const kept = (name: string) => !excluded.has(name);
  return {
    publicWrites: PUBLIC_WRITES.filter(([name, feature]) => kept(name) && (feature === undefined || features.includes(feature))).map(([name]) => name),
    permissionlessPipelines: [...ROLELESS_PIPELINES, ...OWN_ACCOUNT_PIPELINES].filter(kept),
  };
}
