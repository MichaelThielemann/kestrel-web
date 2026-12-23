import type { ComputedRef, Ref } from 'vue'
import type { AdminCollection } from '#kestrel-admin/types/kestrel'
import { BLOCK_ALIASES_FIELD } from '../utils/block-fields'
import type { EditorExpose } from '../utils/editor-expose'
import { resolveLocalized } from '#kestrel-admin/utils/localized'
import { useActionDeps } from './useActionDeps'
import { useT } from './useT'

/** What the record page needs of the version history: whether to offer it, who may label and restore, the field names the drawer lists, and the reload after a restore. */
export function useRecordHistory(opts: { collection: string, id: string, def: ComputedRef<AdminCollection | null>, editor: () => EditorExpose | null }) {
  const { capabilities } = useActionDeps()
  const { t, lang } = useT()
  const historyOpen: Ref<boolean> = ref(false)
  const showHistory = computed(() => opts.id !== 'new' && capabilities.hasVerb(opts.collection, 'revisions'))
  const canLabel = computed(() => capabilities.hasVerb(opts.collection, 'labelRevision'))
  const canRestore = computed(() => capabilities.hasVerb(opts.collection, 'restoreRevision'))
  const fieldLabels = computed(() =>
    Object.fromEntries(
      Object.entries(opts.def.value?.fields ?? {}).flatMap(([name, field]) => {
        const label = resolveLocalized(field.label, lang.value) ?? (name === BLOCK_ALIASES_FIELD ? t('revisions.blockAliases') : undefined)
        return label === undefined ? [] : [[name, label]]
      }),
    ),
  )
  async function onRestored() {
    await opts.editor()?.followReload()
  }
  return { historyOpen, showHistory, canLabel, canRestore, fieldLabels, onRestored }
}
