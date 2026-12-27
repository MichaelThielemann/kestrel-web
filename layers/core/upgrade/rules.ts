import type { Finding, Rule } from '@michaelthielemann/kestrel-upgrade/plugin'
import type { PipelineDefinition, PipelineEntry } from '@michaelthielemann/kestrel/definePipeline'
import { checkPreset, isGuardStep, isWriteCompanion } from '../pipelines/checkPreset'
import type { PresetOptions } from '../pipelines/checkPreset'
import { accessDefaultsRule } from './accessDefaultsRule'
import { adminThemeTokensRule } from './adminThemeTokensRule'
import { rawHtmlRule } from './rawHtmlRule'
import { blockConditionsRule } from './blockConditionsRule'
import { builtinFieldTypeNameRule } from './builtinFieldTypeNameRule'
import { cronTimeZoneRule } from './cronTimeZoneRule'
import { datetimeTimePrecisionRule } from './datetimeTimePrecisionRule'
import { siteTimeZoneRule } from './siteTimeZoneRule'
import { fieldRegistryRule } from './fieldRegistryRule'
import { mediaTextOriginGrantRule } from './mediaTextOriginGrantRule'
import { migrateOnRestoreRule } from './migrateOnRestoreRule'
import { migrationsWiringRule } from './migrationsWiringRule'
import { rendererFetchTimeoutRule } from './rendererFetchTimeoutRule'
import { statusFilterFailureRule } from './statusFilterFailureRule'
import { translationDeletePermissionRule } from './translationDeletePermissionRule'
import { writePreconditionRule } from './writePreconditionRule'
import { authnStorageMigrationsRule } from './authnStorageMigrationsRule'
import { deliveryDependenciesRule } from './deliveryDependenciesRule'
import { layerProjectData } from './load'
import { auditRetentionRule, restoreChecksumRule } from './presetStorageRules'
import { ownBodySchemaRule } from './ownBodySchemaRule'
import { publicDataRule } from './publicDataRule'
import { robotsPolicyRule } from './robotsPolicyRule'
import { nuxtFloorRule, workspaceEntriesRule } from './workspaceEntriesRule'
import { workspaceReviewRule } from './workspaceReviewRule'
import { docsAnchor, presetOptionsCast } from './ruleHelpers'

/** Every `checkPreset()` problem, one manual finding each. */
export const presetProblemsRule: Rule = {
  id: 'preset/problem',
  check(ctx) {
    const data = layerProjectData(ctx.project)
    if (data === undefined) return []
    return data.presetProblems.map((problem, i): Finding => ({
      id: `${problem.code}:${problem.pipeline ?? i}`,
      rule: problem.code,
      severity: 'error',
      tier: 'source',
      where: problem.pipeline === undefined ? {} : { pipeline: problem.pipeline },
      message: problem.message,
      suggestion: problem.hint ?? 'resolve the override or configuration that causes this, then run check again',
      fix: { kind: 'manual' },
      docs: docsAnchor('preset-problem'),
    }))
  },
}

const RELATION_SETTINGS_UNUSED = 'preset/relation-settings-unused'

/** The `relation` settings of a `fieldOverrides` entry that the preset's composition warns have no effect. */
export const relationSettingsRule: Rule = {
  id: RELATION_SETTINGS_UNUSED,
  check(ctx) {
    const warnings = layerProjectData(ctx.project)?.presetWarnings ?? []
    return warnings
      .filter((warning) => warning.code === RELATION_SETTINGS_UNUSED)
      .map((warning, index): Finding => ({
        id: `${RELATION_SETTINGS_UNUSED}:${index}`,
        rule: RELATION_SETTINGS_UNUSED,
        severity: 'warning',
        tier: 'source',
        where: {},
        message: warning.message,
        suggestion: warning.hint ?? 'remove relation from the override',
        fix: { kind: 'manual' },
        docs: docsAnchor('preset-relation-settings-unused'),
      }))
  },
}

function isFieldStep(step: string): boolean {
  return step.startsWith('authz.fields:')
}

function flatSteps(def: PipelineDefinition | undefined): string[] {
  return (def?.steps ?? []).filter((s: PipelineEntry): s is string => typeof s === 'string')
}

function defaultPipelineOf(cast: PresetOptions, name: string): PipelineDefinition | undefined {
  const { preset } = checkPreset({ ...cast, overrides: {} })
  return preset.pipelines.find((p) => p.name === name)
}

/**
 * An override lacks a step the preset's default of that pipeline runs — information only, never changed
 * automatically. Path steps are reported here: neither the preset's composition check nor the boot checks
 * see a read that answers without `_paths`. Guard steps and write companions are left out, because the
 * composition check reports those; so is a field step when the override ends with no field step at all,
 * which boot refuses. An override that ends with the field step of another resource is reported.
 */
export const overrideDriftRule: Rule = {
  id: 'preset/override-drift',
  check(ctx) {
    const cast = presetOptionsCast(ctx)
    if (cast === undefined) return []
    const overrideNames = Object.keys(cast.overrides ?? {})
    if (overrideNames.length === 0) return []
    const findings: Finding[] = []
    for (const name of overrideNames) {
      const defaultSteps = flatSteps(defaultPipelineOf(cast, name))
      const overriddenSteps = new Set(flatSteps(ctx.project.input.pipelines.find((p) => p.name === name)))
      const hasFieldStep = [...overriddenSteps].some(isFieldStep)
      const missing = defaultSteps.filter(
        (s) => !overriddenSteps.has(s) && !(isFieldStep(s) && !hasFieldStep) && !isGuardStep(s) && !isWriteCompanion(s),
      )
      if (missing.length === 0) continue
      findings.push({
        id: `preset/override-drift:${name}`,
        rule: 'preset/override-drift',
        severity: 'info',
        tier: 'source',
        where: { pipeline: name },
        message: `override for "${name}" lacks ${missing.map((s) => `"${s}"`).join(', ')}, which the preset's default runs`,
        suggestion: 'review whether the override should include it too; never changed automatically',
        fix: { kind: 'none' },
        docs: docsAnchor('preset-override-drift'),
      })
    }
    return findings
  },
}

/**
 * The layer's rules for `kestrel upgrade`. A rule carries the layer version in which the change it guards
 * against arrived, so a run that names the layer version the project comes from (`--from-host`) leaves out
 * the rules that version has already passed. `preset/problem`, `preset/override-drift`, `preset/data-public-beyond-grants` and `preset/relation-settings-unused` carry none: they
 * compare the project with the composition of the installed layer, whatever version the project comes from.
 */
export const layerRules: readonly Rule[] = [
  presetProblemsRule,
  relationSettingsRule,
  overrideDriftRule,
  deliveryDependenciesRule,
  workspaceEntriesRule,
  nuxtFloorRule,
  workspaceReviewRule,
  robotsPolicyRule,
  rawHtmlRule,
  blockConditionsRule,
  fieldRegistryRule,
  adminThemeTokensRule,
  migrationsWiringRule,
  migrateOnRestoreRule,
  rendererFetchTimeoutRule,
  statusFilterFailureRule,
  accessDefaultsRule,
  restoreChecksumRule,
  auditRetentionRule,
  authnStorageMigrationsRule,
  translationDeletePermissionRule,
  writePreconditionRule,
  builtinFieldTypeNameRule,
  datetimeTimePrecisionRule,
  siteTimeZoneRule,
  mediaTextOriginGrantRule,
  cronTimeZoneRule,
  publicDataRule,
  ownBodySchemaRule,
]
