import { setResponseHeader } from 'h3'
import { renderProblems, setRenderProblemsHeader } from '../utils/render-problems'

export default defineNuxtPlugin({
  name: 'kestrel:render-problems',
  setup(nuxtApp) {
    nuxtApp.hooks.hook('app:rendered', () => {
      const event = nuxtApp.ssrContext?.event
      if (event === undefined) return
      setRenderProblemsHeader(renderProblems(nuxtApp), (name, value) => setResponseHeader(event, name, value))
    })
  },
})
