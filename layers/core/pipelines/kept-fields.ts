import { isAtomicGroup, pipelineSteps } from '@michaelthielemann/kestrel/definePipeline'
import type { PresetStep } from '../module-registry'
import type { PresetEntry } from './compose'
import type { FieldCutShape } from './field-grants'

const KEEP_STEP = 'authz.keepFields:'
const CUT_STEP = 'authz.fields:'
const PERMISSION_STEP = 'authz.require:'

const HANDLES_ENTRY: ReadonlySet<string> = new Set([
  'content.create',
  'content.createWithId',
  'content.listTrash',
  'content.loadTrash',
  'content.planImport',
  'content.removeTranslation',
  'content.set',
  'content.update',
  'revisions.applyCopy',
  'revisions.dropCopy',
  'revisions.label',
  'revisions.list',
  'revisions.read',
  'revisions.readCopy',
  'revisions.restore',
  'revisions.saveCopy',
  'site.previewPath',
  'site.readTree',
  'workflow.apply',
  'workflow.history',
  'workflow.schedule',
  'workflow.status',
  'workflow.unschedule',
])

const HANDLES_ITEM: Readonly<Record<string, string>> = {
  'authn.createUser': 'users',
  'authn.importUser': 'users',
  'authn.planImport': 'users',
  'authn.updateUser': 'users',
  'images.importFraming': 'media',
  'images.setFraming': 'media',
  'media.importTexts': 'media',
  'media.planImport': 'media',
  'media.replace': 'media',
  'media.update': 'media',
  'media.upload': 'media',
  'media.uploadWithId': 'media',
}

const ANSWERS: Readonly<Record<string, FieldCutShape | 'other'>> = {
  'authn.createUser': 'item',
  'authn.getUser': 'item',
  'authn.listUsers': 'array',
  'authn.updateUser': 'item',
  'content.create': 'item',
  'content.createWithId': 'item',
  'content.get': 'item',
  'content.list': 'list',
  'content.removeTranslation': 'item',
  'content.set': 'item',
  'content.update': 'item',
  'delivery.readStatus': 'other',
  'media.listTrash': 'list',
  'media.replace': 'item',
  'media.update': 'item',
  'media.upload': 'item',
  'revisions.listCopies': 'list',
  'workflow.apply': 'item',
}

const ITEMS_ANSWERED: Readonly<Record<string, string>> = {
  'authn.getUser': 'users',
  'authn.listUsers': 'users',
  'media.listTrash': 'media',
}

function nameOf(step: string): string {
  return step.split(/[:?]/, 1)[0] ?? step
}

function targetOf(step: string): string | undefined {
  return /^[^:?]+:([^?]+)/.exec(step)?.[1]
}

function own<T>(record: Readonly<Record<string, T>>, key: string): T | undefined {
  return Object.hasOwn(record, key) ? record[key] : undefined
}

function handled(step: string): string | undefined {
  const name = nameOf(step)
  return HANDLES_ENTRY.has(name) ? targetOf(step) : own(HANDLES_ITEM, name)
}

function closingCut(steps: readonly string[]): PresetStep | undefined {
  const answering = steps.findLast((step) => own(ANSWERS, nameOf(step)) !== undefined)
  if (answering === undefined) return undefined
  const name = nameOf(answering)
  const shape = own(ANSWERS, name)
  const resource = own(HANDLES_ITEM, name) ?? own(ITEMS_ANSWERED, name) ?? targetOf(answering)
  return shape === undefined || shape === 'other' || resource === undefined
    ? undefined
    : `authz.fields:${resource}?shape=${shape}`
}

/**
 * `entries` with the two steps that make a role's field grant (`fields` of `authz-roles`) hold for what the pipeline
 * does: `authz.keepFields:<resource>` right behind the permission check, in front of every step that changes an entry
 * or shows it in a form of its own, and `authz.fields:<resource>?shape=…` at the end of a pipeline that answers entries,
 * media items or accounts. The resource is the collection's name, `media` or `users`. A pipeline without a permission
 * check, which only events and schedules start, is returned unchanged, and a step it already runs is not added again.
 */
export function withFieldGrantsKept(entries: readonly PresetEntry[]): PresetEntry[] {
  const handling = entries.findIndex((entry) => pipelineSteps([entry]).some((step) => handled(step) !== undefined))
  const gate = entries
    .slice(0, handling === -1 ? undefined : handling)
    .findLastIndex((entry) => !isAtomicGroup(entry) && entry.startsWith(PERMISSION_STEP))
  if (gate === -1) return [...entries]
  const steps = pipelineSteps(entries)
  const keep = [...new Set(steps.flatMap((step) => handled(step) ?? []))]
    .map((resource) => `${KEEP_STEP}${resource}`)
    .filter((step) => !steps.includes(step))
  const cut = steps.some((step) => step.startsWith(CUT_STEP)) ? undefined : closingCut(steps)
  return [...entries.slice(0, gate + 1), ...keep, ...entries.slice(gate + 1), ...(cut === undefined ? [] : [cut])]
}
