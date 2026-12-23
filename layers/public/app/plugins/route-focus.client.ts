import { isAdminPath } from '#kestrel-core/admin-path'
import { focusMain } from '../utils/focus-main'

export default defineNuxtPlugin({
  name: 'kestrel:route-focus',
  setup(nuxtApp) {
    const focus = useRuntimeConfig().public.kestrelRouteFocus !== false
    const router = useRouter()
    let previousPath = router.currentRoute.value.path

    nuxtApp.hook('page:finish', () => {
      const { path, hash, meta } = router.currentRoute.value
      const changed = path !== previousPath
      previousPath = path
      if (!changed || isAdminPath(path, '/') || document.getElementById(hash.slice(1))) return
      if (hash !== '' && meta.scrollToTop !== false) window.scrollTo({ top: 0, left: 0, behavior: 'instant' })
      if (focus) focusMain()
    })
  },
})
