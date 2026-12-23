import { publicError } from '#kestrel-core/app/utils/public-error'
import { markPageError } from '#kestrel-core/app/utils/render-report'

export default defineNuxtPlugin({
  name: 'kestrel:public-errors',
  enforce: 'pre',
  setup(nuxtApp) {
    const { ssrContext, payload } = nuxtApp
    if (import.meta.dev || ssrContext === undefined) return
    const isErrorPage = Boolean(ssrContext.error)
    if (isErrorPage && payload.error) payload.error = createError(publicError(payload.error))
    nuxtApp.hooks.hook('app:error', () => { markPageError(ssrContext.event.context) })
    nuxtApp.hooks.hook('app:rendered', () => {
      if (payload.error && !isErrorPage) markPageError(ssrContext.event.context)
      for (const [key, error] of Object.entries(payload._errors)) if (error) payload._errors[key] = createError(publicError(error))
    })
  },
})
