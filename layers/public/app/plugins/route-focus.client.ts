import { isAdminPath } from '#kestrel-core/admin-path'
import { focusMain } from '../utils/focus-main'

export default defineNuxtPlugin({
  name: 'kestrel:route-focus',
  setup(nuxtApp) {
    if (useRuntimeConfig().public.kestrelRouteFocus === false) return
    const router = useRouter()
    let previousPath = router.currentRoute.value.path

    nuxtApp.hook('page:finish', () => {
      const { path, hash } = router.currentRoute.value
      const changed = path !== previousPath
      previousPath = path
      if (!changed || hash !== '' || isAdminPath(path, '/')) return
      focusMain()
    })
  },
})
