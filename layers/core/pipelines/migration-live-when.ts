import { resolveWorkflow } from '../collections-ui/workflow'
import type { WorkflowUi } from '../collections-ui/workflow'
import type { CollectionModel } from './collections'

export type MigrationLiveWhen = Record<string, true | { field: string; equals: string }>

/**
 * The `liveWhen` of `migrations-default` for a content model: per collection the state field and its live value, the one
 * of a configured workflow first, and `true` for a collection whose entries are live as soon as they are stored.
 */
export function migrationLiveWhen(
  types: Readonly<Record<string, CollectionModel>>,
  collectionsUi: Readonly<Record<string, WorkflowUi>> | undefined,
  workflowLive: Readonly<Record<string, { field: string; live: string }>>,
): MigrationLiveWhen {
  return Object.fromEntries(
    Object.entries(types).map(([name, model]) => {
      const state = workflowLive[name] ?? resolveWorkflow(name, model, collectionsUi?.[name])
      return [
        name,
        state !== undefined && state.field in model.fields ? { field: state.field, equals: state.live } : true,
      ]
    }),
  )
}
