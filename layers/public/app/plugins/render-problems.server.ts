import { setResponseHeader } from 'h3'
import type { PublicPageDocument } from '#kestrel-core/app/types/api'
import { markComponentRender, renderReporterOf, type RenderedDocument } from '#kestrel-core/app/utils/render-report'
import { collectionOf } from '../composables/useCollectionView'
import { useSiteLocaleLinks, useSitePage, type SiteLocaleLink } from '../composables/useSite'
import {
  forwardRenderProblems,
  renderProblems,
  reportHeadError,
  setRenderProblemsHeader,
  watchHeadHooks,
} from '../utils/render-problems'

function documentOf(page: PublicPageDocument | null, links: readonly SiteLocaleLink[]): RenderedDocument | undefined {
  if (page === null) return undefined
  const locale = links.find((link) => link.current)?.locale
  return { collection: collectionOf(page) ?? 'pages', id: page.id, ...(locale === undefined ? {} : { locale }) }
}

export default defineNuxtPlugin({
  name: 'kestrel:render-problems',
  setup(nuxtApp) {
    const event = nuxtApp.ssrContext?.event
    if (event === undefined) return
    const report = renderReporterOf(event.node.req)
    if (report !== undefined) {
      const page = useSitePage()
      const links = useSiteLocaleLinks()
      forwardRenderProblems(nuxtApp, (problem) => report(problem, documentOf(page.value, links.value)))
    }
    const setHeader = () =>
      setRenderProblemsHeader(renderProblems(nuxtApp), (name, value) => {
        if (!event.node.res.headersSent) setResponseHeader(event, name, value)
      })
    nuxtApp.hooks.hook('vue:setup', () => markComponentRender(event.context, !nuxtApp.payload.error))
    nuxtApp.hooks.hook('app:rendered', () => {
      if (!nuxtApp.payload.error) markComponentRender(event.context, false)
      setHeader()
    })
    const headHooks = nuxtApp.ssrContext?.head.hooks
    if (headHooks !== undefined)
      watchHeadHooks(headHooks, (name, error) => {
        reportHeadError(nuxtApp, name, event.path.split('?', 1)[0] ?? '', error)
        setHeader()
      })
  },
})
