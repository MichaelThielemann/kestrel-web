import { runAction } from '#kestrel-core/app/utils/actions'
import { previewDeleteItems, type DeletePrecheck, type PreviewMediaDeleteInput } from '../actions/mediaPrecheck'
import { askingAs } from '../utils/asking-as'
import { toastUnexpected } from '../actions/steps/notify'
import type { ActionDeps } from '../actions/types'
import { useFeatures } from '#kestrel-admin/composables/useFeatures'
import { useSchema } from '#kestrel-admin/composables/useSchema'

/** Whether pages use the files a removal is about to take, looked up when its dialog opens. `tracksUse` is false where the site has nothing to look it up with. */
export function useMediaPrecheck(actionDeps: () => ActionDeps) {
  const { has: hasFeature } = useFeatures()
  const { schema } = useSchema()

  const tracksUse = () =>
    hasFeature('references') ||
    schema.value?.capabilities.mediaReferrersMany !== undefined ||
    schema.value?.capabilities.mediaReferrers !== undefined

  async function precheck(
    chosen: Pick<PreviewMediaDeleteInput, 'fileIds' | 'folderPaths' | 'listFolders'>,
    background?: boolean,
  ): Promise<DeletePrecheck> {
    const own = actionDeps()
    const deps = { ...own, api: askingAs(own.api, background) }
    const caps = schema.value?.capabilities
    const tracked = tracksUse()
    const r = await runAction(previewDeleteItems, {
      ...chosen,
      deps,
      many: caps?.mediaReferrersMany,
      one: caps?.mediaReferrers,
      tracked,
    })
    toastUnexpected(deps, r)
    return r.ok && r.result
      ? r.result
      : {
          references: new Map(),
          uses: new Map(),
          refused: new Set(),
          undecided: new Set(),
          folderFiles: [],
          read: false,
          folders: null,
          checked: false,
          unchecked: 0,
          tracked,
          failure: null,
          pause: null,
        }
  }

  return { tracksUse, precheck }
}
