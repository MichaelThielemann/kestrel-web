import { publicError, reducedErrors } from '#kestrel-core/app/utils/public-error'
import { markPageRender } from '#kestrel-core/app/utils/render-report'

export default defineNuxtPlugin({
  name: 'kestrel:public-errors',
  enforce: 'pre',
  setup({ ssrContext, payload, hooks }) {
    if (import.meta.dev || ssrContext === undefined) return
    const { event } = ssrContext
    markPageRender(event.context)
    if (ssrContext.error && payload.error) payload.error = createError(publicError(payload.error))
    payload._errors = reducedErrors(payload._errors, createError, (error) => {
      if (publicError(error).statusCode >= 500)
        console.error(`kestrel: ${event.path.split('?', 1)[0] ?? ''} could not read data:`, error)
    })
    hooks.hook('app:rendered', () => {
      Object.assign(payload._errors, payload._errors)
    })
  },
})
