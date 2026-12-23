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
      if (!changed || isAdminPath(path, '/')) return
      const move = (): void => {
        if (!document.getElementById(hash.slice(1))) focusMain()
      }
      const transition = nuxtApp['~transitionPromise']
      if (transition) void transition.then(move)
      else move()
    })
  },
})
