import { setResponseHeader } from 'h3'
import { apiErrorStatus } from '#kestrel-core/app/utils/api-error'
import { renderReporterOf } from '#kestrel-core/app/utils/render-report'
import { forwardRenderProblems, renderProblems, reportPageError, setRenderProblemsHeader } from '../utils/render-problems'

export default defineNuxtPlugin({
  name: 'kestrel:render-problems',
  setup(nuxtApp) {
    const event = nuxtApp.ssrContext?.event
    if (event === undefined) return
    const report = renderReporterOf(event.node.req)
    if (report !== undefined) {
      forwardRenderProblems(nuxtApp, report)
      const onPageError = (error: unknown): void => {
        const status = apiErrorStatus(error)
        if (status === 0 || status === 500) reportPageError(nuxtApp, event.path, error)
      }
      nuxtApp.hooks.hook('vue:error', onPageError)
      nuxtApp.hooks.hook('app:error', onPageError)
    }
    nuxtApp.hooks.hook('app:rendered', () => {
      setRenderProblemsHeader(renderProblems(nuxtApp), (name, value) => setResponseHeader(event, name, value))
    })
  },
})
