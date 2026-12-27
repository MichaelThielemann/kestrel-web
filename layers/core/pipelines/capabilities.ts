import type { WorkflowUi } from '../collections-ui/workflow'
import { SETTINGS_PIPELINES } from './base'
import { collectionPipelines, isGenericCollection } from './collections'
import type { CollectionModel, CollectionPipeline } from './collections'
import { routedPipelineNames, typeStatusPipeline } from './delivery-names'
import { REDIRECTS_PIPELINES } from './features/redirects'
import { PATH_PIPELINES, parentFieldOf } from './paths'
import { revisionPipelineNames } from './features/revisions'
import { presencePipelineNames } from './features/presence'
import { workingCopyPipelineNames } from './features/workingCopies'
import { trashPipelineNames } from './features/trash'

export const MULTI_VERBS = [
  'list',
  'listAll',
  'read',
  'readAny',
  'create',
  'update',
  'delete',
  'deleteTranslation',
  'translationState',
  'translationStates',
  'markTranslationCurrent',
  'revisions',
  'revision',
  'labelRevision',
  'restoreRevision',
  'publishStatus',
  'referrers',
  'referrersMany',
  'previewPath',
  'tree',
  'publishAll',
  'rerender',
  'presence',
  'leavePresence',
  'peekPresence',
  'typeStatus',
  'workingCopy',
  'saveWorkingCopy',
  'applyWorkingCopy',
  'discardWorkingCopy',
  'listWorkingCopies',
  'trash',
  'restoreFromTrash',
  'restoreTranslationFromTrash',
  'purgeTrash',
  'emptyTrash',
] as const

export const SINGLE_VERBS = [
  'get',
  'getAny',
  'set',
  'translationState',
  'markTranslationCurrent',
  'presence',
  'leavePresence',
  'peekPresence',
  'typeStatus',
] as const

export type MultiVerb = (typeof MULTI_VERBS)[number]
export type SingleVerb = (typeof SINGLE_VERBS)[number]
export type CollectionVerb = MultiVerb | SingleVerb

const ALL_VERBS: readonly CollectionVerb[] = [...MULTI_VERBS, ...SINGLE_VERBS]

/**
 * Whether `site-default` owns this collection's public paths: `pages`, and every multi collection declaring
 * `mount: true`. The preset composes the path index, the public resolve route and delivery for exactly these,
 * independent of the caller's access.
 */
export function isRoutedCollection(name: string, model: Pick<CollectionModel, 'kind' | 'mount'>): boolean {
  return name === 'pages' || (model.kind === 'multi' && model.mount === true)
}

/** The field that holds the public address of a routed collection. */
export const ADDRESS_FIELD = 'slug'

function namesOf(
  pipelines: Partial<Record<CollectionVerb, CollectionPipeline>>,
): Partial<Record<CollectionVerb, string>> {
  const result: Partial<Record<CollectionVerb, string>> = {}
  for (const verb of ALL_VERBS) {
    const pipeline = pipelines[verb]
    if (pipeline !== undefined) result[verb] = pipeline.name
  }
  return result
}

/**
 * The pipeline behind each verb of one collection, as the preset's composers name it; whether it is booted is the manifest's business.
 * The working-copy verbs are named only with `workingCopies`, because the preset composes those pipelines for the collections listed in the revisions module only.
 */
export function collectionVerbs(
  name: string,
  model: CollectionModel,
  ui?: WorkflowUi,
  customFields?: Record<string, string>,
  workingCopies = false,
): Partial<Record<CollectionVerb, string>> {
  const presence = presencePipelineNames(name)
  const presenceVerbs = {
    presence: presence.touch,
    leavePresence: presence.leave,
    peekPresence: presence.peek,
    typeStatus: typeStatusPipeline(name),
  }
  if (name === 'settings') return { ...SETTINGS_PIPELINES, ...presenceVerbs }
  if (name === 'redirects') return { ...REDIRECTS_PIPELINES, ...presenceVerbs }
  if (!isGenericCollection(name)) return {}

  const verbs = { ...namesOf(collectionPipelines(name, model, ui, customFields)), ...presenceVerbs }
  if (model.kind === 'multi') {
    const revisionNames = revisionPipelineNames(name)
    verbs.revisions = revisionNames.revisions
    verbs.revision = revisionNames.revision
    verbs.labelRevision = revisionNames.labelRevision
    verbs.restoreRevision = revisionNames.restoreRevision
    if (workingCopies) {
      const copyNames = workingCopyPipelineNames(name)
      verbs.workingCopy = copyNames.read
      verbs.saveWorkingCopy = copyNames.save
      verbs.applyWorkingCopy = copyNames.apply
      verbs.discardWorkingCopy = copyNames.discard
      verbs.listWorkingCopies = copyNames.list
    }
    const trashNames = trashPipelineNames(name)
    verbs.trash = trashNames.list
    verbs.restoreFromTrash = trashNames.restore
    verbs.restoreTranslationFromTrash = trashNames.restoreTranslation
    verbs.purgeTrash = trashNames.purge
    verbs.emptyTrash = trashNames.empty
    const routed = routedPipelineNames(name)
    verbs.referrers = routed.referrers
    verbs.referrersMany = routed.referrersMany
  }
  if (isRoutedCollection(name, model)) {
    const routed = routedPipelineNames(name)
    verbs.publishStatus = routed.publishStatus
    verbs.previewPath = routed.preview
    if (name !== 'pages') verbs.publishAll = routed.publishAll
    verbs.rerender = routed.rerender
    if (parentFieldOf(name, model) !== undefined) verbs.tree = PATH_PIPELINES.tree
  }
  return verbs
}
