import { setResponseHeader } from 'h3'
import { renderReporterOf } from '#kestrel-core/app/utils/render-report'
import { forwardRenderProblems, renderProblems, setRenderProblemsHeader } from '../utils/render-problems'

export default defineNuxtPlugin({
  name: 'kestrel:render-problems',
  setup(nuxtApp) {
    const event = nuxtApp.ssrContext?.event
    if (event === undefined) return
    const report = renderReporterOf(event.node.req)
    if (report !== undefined) forwardRenderProblems(nuxtApp, report)
    nuxtApp.hooks.hook('app:rendered', () => {
      setRenderProblemsHeader(renderProblems(nuxtApp), (name, value) => setResponseHeader(event, name, value))
    })
  },
})
