import type { UntranslatedPagesPolicy } from '#kestrel-core/app/types/site-model'

/** The `untranslatedPages` export of `shared/model`, `"notFound"` when the project leaves it out. */
export function untranslatedPagesOf(model: object): UntranslatedPagesPolicy {
  const value = 'untranslatedPages' in model ? model.untranslatedPages : undefined
  return value === 'redirect' ? 'redirect' : 'notFound'
}

/** The `previewBanner` export of `shared/model`, `true` when the project leaves it out. */
export function previewBannerOf(model: object): boolean {
  const value = 'previewBanner' in model ? model.previewBanner : undefined
  return value !== false
}
