import { ROLELESS_PIPELINES } from './checkPreset'
import { BULK_JOB_ROUTES } from './bulk'
import { INBOX_ROUTES } from './features/inbox'
import type { Feature } from './checkPreset'
import type { PipelineChanges } from './field-grants'

/** The `authz-roles` lists that name the preset's pipelines it lets through on purpose. */
export interface PresetAuthzPipelines {
  /** The write pipelines a caller without an identity reaches: the sign-in steps. */
  publicWrites: string[]
  /** The pipelines every signed-in account may run without an `authz.require` step. */
  permissionlessPipelines: string[]
  /** The entries of `publicWrites` that run no `ratelimit.check` up front, because something in front of the server limits them. */
  unlimitedPublicWrites: string[]
}

const PUBLIC_WRITES: readonly (readonly [string, Feature | undefined])[] = [
  ['login', undefined],
  ['setupSecondFactor', 'mfa'],
]

const OWN_ACCOUNT_PIPELINES = [
  'changePassword',
  'confirmPassword',
  'listOwnSessions',
  'endOwnSession',
  'endOtherSessions',
]

const FEATURE_PIPELINES: readonly (readonly [Feature, readonly string[]])[] = [
  ['inbox', INBOX_ROUTES],
  ['bulk', BULK_JOB_ROUTES],
]

/**
 * The `publicWrites`, `permissionlessPipelines` and `unlimitedPublicWrites` of `authz-roles` for the preset's
 * pipelines once `features` and `changes` (the `exclude`, `overrides` and `unlimitedLogin` given to `definePreset()`)
 * apply. `publicWrites` holds `login` and, with `mfa`, `setupSecondFactor`; `permissionlessPipelines` holds `me` and
 * `logout` (the module's default, which the list replaces), `changePassword`, `confirmPassword` and the three own-session pipelines;
 * `unlimitedPublicWrites` holds the entries of `publicWrites` with `unlimitedLogin`, and none without. An excluded
 * pipeline is left out. A hand-written `authz-roles` entry takes the lists from here and appends the project's own
 * pipelines.
 */
export function presetAuthzPipelines(
  features: readonly Feature[],
  changes: PipelineChanges = {},
): PresetAuthzPipelines {
  const excluded = new Set(changes.exclude ?? [])
  const kept = (name: string) => !excluded.has(name)
  const publicWrites = PUBLIC_WRITES.filter(
    ([name, feature]) => kept(name) && (feature === undefined || features.includes(feature)),
  ).map(([name]) => name)
  return {
    publicWrites,
    permissionlessPipelines: [
      ...ROLELESS_PIPELINES,
      ...OWN_ACCOUNT_PIPELINES,
      ...FEATURE_PIPELINES.flatMap(([feature, names]) => (features.includes(feature) ? names : [])),
    ].filter(kept),
    unlimitedPublicWrites: changes.unlimitedLogin === true ? [...publicWrites] : [],
  }
}
