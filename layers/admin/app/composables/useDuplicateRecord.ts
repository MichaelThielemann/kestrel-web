import { computed, ref } from 'vue'
import { findCollection } from '#kestrel-admin/utils/collections'
import { duplicateRecord } from '../actions/editor'
import { toastUnexpected } from '../actions/steps/notify'
import { randomId } from '../utils/random-id'
import { runAction } from '#kestrel-core/app/utils/actions'
import fieldTypes from '#kestrel/field-types'
import { useActionDeps } from '#kestrel-admin/composables/useActionDeps'
import { useBlocks } from '#kestrel-admin/composables/useBlocks'
import { useConfirmQuestion } from '#kestrel-admin/composables/useConfirmQuestion'
import { useContentLocales } from '#kestrel-admin/composables/useContentLocales'
import { confirmBeforeWrite } from '#kestrel-admin/composables/useUnsavedGuard'
import { useSchema } from '#kestrel-admin/composables/useSchema'
import { useT } from '#kestrel-admin/composables/useT'

export interface UseDuplicateRecordOptions {
  /** The language of the records shown; the copy is made and opened in it. */
  locale: () => string | undefined
  /** Whether the open editor holds edits that opening the copy leaves behind. */
  dirty?: () => boolean
  /** Lets the editor's unsaved-changes guard pass once the copy opens. */
  bypassGuard?: () => void
  /** Runs after the record turned out to be gone, so a list can drop its row. */
  onGone?: () => void | Promise<void>
}

/** Duplicates a record of `collection` as a draft in one language and opens the copy in the editor. */
export function useDuplicateRecord(collection: () => string, options: UseDuplicateRecordOptions) {
  const deps = useActionDeps()
  const { schema } = useSchema()
  const { blocks } = useBlocks()
  const { primary } = useContentLocales()
  const { t } = useT()
  const ask = useConfirmQuestion()

  const duplicating = ref(false)
  const duplicatingId = ref<string>()
  const def = computed(() => findCollection(schema.value, collection()))
  const canDuplicate = computed(
    () =>
      def.value?.mode === 'multi' &&
      deps.capabilities.hasVerb(collection(), 'create') &&
      deps.capabilities.hasVerb(collection(), 'readAny'),
  )

  async function duplicate(id: string): Promise<boolean> {
    const current = def.value
    if (!current || duplicating.value) return false
    const release = await confirmBeforeWrite(ask)
    if (!release) return false
    let gone = false
    const locale = options.locale() || primary.value
    const result = await runAction(duplicateRecord, {
      deps,
      collection: current.name,
      id,
      locale,
      translatable: current.translatable,
      partial: current.partial === true,
      fields: current.fields,
      workflow: current.workflow,
      blocksEnabled: current.blocks.enabled,
      blocks: blocks.value,
      fieldTypes,
      titleSuffix: t('duplicate.suffix'),
      genId: randomId,
      confirm: async (question) => !options.dirty?.() || ask(question),
      ops: {
        setBusy: (on) => {
          duplicating.value = on
          duplicatingId.value = on ? id : undefined
        },
        busy: () => duplicating.value,
      },
      onGone: () => {
        gone = true
      },
      navigate: async (destination) => {
        if (destination.kind === 'path') await navigateTo(destination.to)
      },
      bypassGuard: () => options.bypassGuard?.(),
      to: (copyId) => `/admin/${current.name}/${copyId}${current.translatable ? `?locale=${locale}` : ''}`,
    })
    release()
    toastUnexpected(deps, result)
    if (gone) await options.onGone?.()
    return result.ok
  }

  return { duplicating, duplicatingId, canDuplicate, duplicate }
}
