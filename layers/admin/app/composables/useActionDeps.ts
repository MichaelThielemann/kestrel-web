import type { ActionDeps } from '../actions/types'
import { useAdminApi } from './useAdminApi'
import { useCapabilities } from './useCapabilities'
import { useFeatures } from './useFeatures'
import { useSchema } from './useSchema'
import { collectionTypeLabel } from '../utils/referrer-label'
import { useT } from './useT'
import { useToast } from './useToast'

export function useActionDeps(): ActionDeps {
  const { t, lang } = useT()
  const { schema } = useSchema()
  const collectionLabel = (name: string) =>
    collectionTypeLabel(
      schema.value?.collections.find((c) => c.name === name),
      name,
      lang.value,
    )
  return {
    api: useAdminApi(),
    t,
    toast: useToast(),
    capabilities: useCapabilities(),
    lang: () => lang.value,
    collectionLabel,
    hasFeature: useFeatures().has,
    keepsPreviousAddress: () => schema.value?.keepsPreviousAddress === true,
  }
}
