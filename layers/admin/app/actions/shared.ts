import { defineAction, type ActionDefinition } from '#kestrel-core/app/utils/actions'
import type { Capability } from '#kestrel-admin/types/kestrel'
import { buildDeleteReport, type BatchDeleteReport } from '../utils/collection-ops'
import { referencesPrecheck } from './steps/api'
import { guardSelection } from './steps/guard'
import { referrersOf } from '../utils/references'
import { namedLead, type ItemNames } from './steps/notify'
import type { EachItemResult, WithDeps } from './types'

export interface PreviewDeleteInput extends WithDeps {
  collection: string
  ids: readonly string[]
  capability: Capability | undefined
  many?: Capability | undefined
}

export function previewDeleteAction(name: string): ActionDefinition<PreviewDeleteInput, BatchDeleteReport> {
  return defineAction<PreviewDeleteInput, BatchDeleteReport>({
    name,
    steps: [
      guardSelection<PreviewDeleteInput, BatchDeleteReport>((ctx) => ctx.input.ids),
      referencesPrecheck<PreviewDeleteInput, BatchDeleteReport>('references.precheck', {
        capability: (ctx) => ctx.input.capability,
        many: (ctx) => ctx.input.many,
        ids: (ctx) => ctx.input.ids,
        onError: 'stop',
        onDone: (ctx, report) => {
          const built = buildDeleteReport([...ctx.input.ids], report.byId, report.checked, ctx.input.collection, report.verifiable, report.refusals)
          ctx.result = report.sessionExpired === true ? { ...built, sessionExpired: true } : built
        },
      }),
    ],
  })
}

/** The lead of a failed delete, which names the record by its title. */
export const deleteLead = (input: { names?: ItemNames }) => namedLead('editor.deleteFailed', 'editor.deleteFailedUnnamed', input.names)

/** Whether the server refused to delete the record because other records refer to it; the refused view reports that. */
export const isReferenced = (item: EachItemResult<unknown>): boolean => item.code === 'CONFLICT' && referrersOf(item.details).length > 0
