import { pipelineSteps } from '@michaelthielemann/kestrel/definePipeline'
import type { Finding, Rule } from '@michaelthielemann/kestrel-upgrade/plugin'
import {
  EXPECT_FRAMING,
  EXPECT_TEXTS,
  FRAMING_WRITE,
  guardedWriteTarget,
  MEDIA_WRITE,
  requiresPrecondition,
  servedPipelines,
  unguardedWrites,
} from '../pipelines/precondition'
import { docsAnchor, presetOptionsCast } from './ruleHelpers'

const RULE = 'preset/write-precondition'

/**
 * The pipelines of a project whose content writes refuse a request without `expectedUpdatedAt`, as one information
 * finding: the admin sends it, an API client of the project's own has to send the `updatedAt` it read. A pipeline
 * served over HTTP that writes content without requiring it, which the preset reports for its overrides but cannot
 * know for the project's own pipelines, is one warning: there the last write silently wins. A collection in
 * `lastWriteWins` is left out. The pipelines that change the texts of a media item are two findings of their own, by
 * whether `media.expectTexts` stands before `media.update`, and so are those that store the focus and crops of an
 * image, by `images.expectFraming` before `images.setFraming`. Never changed
 * automatically, which collections may go without it is the project's choice (`lastWriteWins`).
 */
export const writePreconditionRule: Rule = {
  id: RULE,
  since: '4.0.0',
  check(ctx) {
    const { pipelines, config } = ctx.project.input
    const lastWriteWins = new Set<string>(presetOptionsCast(ctx)?.lastWriteWins ?? [])
    const served = servedPipelines(config.triggers)
    const writesOf = (steps: (typeof pipelines)[number]['steps']) =>
      pipelineSteps(steps).filter((step) => guardedWriteTarget(step) !== undefined)
    const guarded = pipelines
      .filter((pipeline) => writesOf(pipeline.steps).some(requiresPrecondition))
      .map((pipeline) => pipeline.name)
      .sort()
    const open = pipelines
      .filter(
        (pipeline) =>
          served.has(pipeline.name) &&
          writesOf(pipeline.steps).some(
            (step) => !requiresPrecondition(step) && !lastWriteWins.has(guardedWriteTarget(step) ?? ''),
          ),
      )
      .map((pipeline) => pipeline.name)
      .sort()
    const findings: Finding[] = []
    if (guarded.length > 0) {
      findings.push({
        id: RULE,
        rule: RULE,
        severity: 'info',
        tier: 'source',
        where: { file: ctx.project.configFile },
        message: `${guarded.join(', ')} refuse a write without expectedUpdatedAt (400 VALIDATION); the admin sends it`,
        suggestion:
          'a script or service of your own that writes content sends the updatedAt of the document as it read it, 0 for a single document never stored; list a collection in lastWriteWins of definePreset() only where the last write may silently win',
        fix: { kind: 'none' },
        docs: docsAnchor('preset-write-precondition'),
      })
    }
    if (open.length > 0) {
      findings.push({
        id: `${RULE}:open`,
        rule: RULE,
        severity: 'warning',
        tier: 'source',
        where: { file: ctx.project.configFile },
        message: `${open.join(', ')} write content over HTTP without requiring expectedUpdatedAt, so a save silently replaces what another editor saved meanwhile`,
        suggestion:
          'write the content step with requirePrecondition() from #kestrel/pipelines, unless the last write may win there',
        fix: { kind: 'none' },
        docs: docsAnchor('preset-write-precondition'),
      })
    }
    const mediaGuarded = pipelines
      .filter((pipeline) => pipelineSteps(pipeline.steps).includes(EXPECT_TEXTS))
      .map((pipeline) => pipeline.name)
      .sort()
    const mediaOpen = pipelines
      .filter(
        (pipeline) => served.has(pipeline.name) && unguardedWrites(pipeline.steps, lastWriteWins).includes(MEDIA_WRITE),
      )
      .map((pipeline) => pipeline.name)
      .sort()
    if (mediaGuarded.length > 0) {
      findings.push({
        id: `${RULE}:media`,
        rule: RULE,
        severity: 'info',
        tier: 'source',
        where: { file: ctx.project.configFile },
        message: `${mediaGuarded.join(', ')} ${mediaGuarded.length === 1 ? 'refuses' : 'refuse'} a change of the alt text, title or description of a file without expectedUpdatedAt (400 VALIDATION); the admin sends it`,
        suggestion:
          'a script or service of your own that writes these texts sends the updatedAt of the file as it read it; renaming and moving need nothing; list "media" in lastWriteWins of definePreset() only where the last write may silently win',
        fix: { kind: 'none' },
        docs: docsAnchor('preset-write-precondition'),
      })
    }
    if (mediaOpen.length > 0) {
      findings.push({
        id: `${RULE}:media-open`,
        rule: RULE,
        severity: 'warning',
        tier: 'source',
        where: { file: ctx.project.configFile },
        message: `${mediaOpen.join(', ')} ${mediaOpen.length === 1 ? 'writes' : 'write'} the alt text, title or description of a file over HTTP without requiring expectedUpdatedAt, so a save silently replaces what another editor saved meanwhile`,
        suggestion: `put "${EXPECT_TEXTS}" before "${MEDIA_WRITE}", unless the last write may win there`,
        fix: { kind: 'none' },
        docs: docsAnchor('preset-write-precondition'),
      })
    }
    const framingGuarded = pipelines
      .filter((pipeline) => pipelineSteps(pipeline.steps).includes(EXPECT_FRAMING))
      .map((pipeline) => pipeline.name)
      .sort()
    const framingOpen = pipelines
      .filter(
        (pipeline) =>
          served.has(pipeline.name) && unguardedWrites(pipeline.steps, lastWriteWins).includes(FRAMING_WRITE),
      )
      .map((pipeline) => pipeline.name)
      .sort()
    if (framingGuarded.length > 0) {
      findings.push({
        id: `${RULE}:framing`,
        rule: RULE,
        severity: 'info',
        tier: 'source',
        where: { file: ctx.project.configFile },
        message: `${framingGuarded.join(', ')} ${framingGuarded.length === 1 ? 'refuses' : 'refuse'} a focus or crop without expectedUpdatedAt (400 VALIDATION); the admin sends it`,
        suggestion:
          'a script or service of your own that sets a focus or crop sends the framing.updatedAt of the file as it read it, 0 where nothing is stored; list "media" in lastWriteWins of definePreset() only where the last write may silently win',
        fix: { kind: 'none' },
        docs: docsAnchor('preset-write-precondition'),
      })
    }
    if (framingOpen.length > 0) {
      findings.push({
        id: `${RULE}:framing-open`,
        rule: RULE,
        severity: 'warning',
        tier: 'source',
        where: { file: ctx.project.configFile },
        message: `${framingOpen.join(', ')} ${framingOpen.length === 1 ? 'stores' : 'store'} the focus and crops of an image over HTTP without requiring expectedUpdatedAt, so a save silently replaces what another editor saved meanwhile`,
        suggestion: `put "${EXPECT_FRAMING}" before "${FRAMING_WRITE}", unless the last write may win there`,
        fix: { kind: 'none' },
        docs: docsAnchor('preset-write-precondition'),
      })
    }
    return findings
  },
}
