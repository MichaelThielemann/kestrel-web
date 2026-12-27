import type { Ref } from 'vue'
import type { CollectionTrashItem } from '#kestrel-admin/types/api'
import { findCollection } from '../utils/collections'
import { trashStatus } from '../utils/collection-trash'
import { publicStates } from '../utils/public-states'
import { useActionDeps } from '#kestrel-admin/composables/useActionDeps'
import { bulkOriginOf, useBulkStart, type BulkStart, type StartFailure } from '#kestrel-admin/composables/useBulkStart'
import { trashRowName } from '#kestrel-admin/composables/useRestoreRows'
import { useSchema } from '#kestrel-admin/composables/useSchema'

/** Restoring many rows of a collection's trash as a job of the server. */
export function useTrashRestoreJob(collection: Ref<string>): {
  /** Whether restoring these rows runs as a job. */
  asJob: (items: readonly CollectionTrashItem[]) => boolean
  /** Those that would be public again, which the server wants confirmed; a translation whose entry could not be read counts. */
  publicOnes: (items: readonly CollectionTrashItem[]) => Promise<CollectionTrashItem[]>
  /** Resolves with whether the job was created; `failure` then says why it was not. */
  start: (items: readonly CollectionTrashItem[], nameOf: (id: string) => string, confirmed: boolean) => Promise<boolean>
  failure: Ref<StartFailure | null>
} {
  const { schema } = useSchema()
  const deps = useActionDeps()
  const bulk = useBulkStart()
  const definition = () => findCollection(schema.value, collection.value)

  function jobFor(items: readonly CollectionTrashItem[]): BulkStart {
    const entries = items.map(({ id, kind, documentId }) =>
      kind === 'translation' ? { id, translationOf: documentId } : { id },
    )
    return { route: definition()?.bulk?.restore, entries, selection: { kind: 'entries', entries } }
  }

  async function publicOnes(items: readonly CollectionTrashItem[]): Promise<CollectionTrashItem[]> {
    const { workflow, routed } = definition() ?? {}
    if (workflow === undefined) return routed === true ? [...items] : []
    const wasLive = (item: CollectionTrashItem) => trashStatus(item, workflow) === workflow.live
    const following = items
      .filter((item) => item.kind === 'translation' && !wasLive(item))
      .map((item) => item.documentId)
    const live = await publicStates(deps, collection.value, following, workflow)
    return items.filter((item) => wasLive(item) || (item.kind === 'translation' && live.has(item.documentId)))
  }

  function start(
    items: readonly CollectionTrashItem[],
    nameOf: (id: string) => string,
    confirmed: boolean,
  ): Promise<boolean> {
    const names = new Map(items.map((item) => [item.id, trashRowName(item, nameOf(item.id))]))
    const documents = Object.fromEntries(items.map((item) => [item.id, item.documentId]))
    return bulk.start({
      ...jobFor(items),
      ...(confirmed ? { query: { confirmed: 'true' } } : {}),
      origin: { ...bulkOriginOf([...names.keys()], (id) => names.get(id)), documents },
    })
  }

  return { asJob: (items) => bulk.asJob(jobFor(items)), publicOnes, start, failure: bulk.failure }
}
