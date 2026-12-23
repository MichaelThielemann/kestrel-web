import { isAdminPath } from '#kestrel-core/admin-path'
import { focusMain } from '../utils/focus-main'

export default defineNuxtPlugin({
  name: 'kestrel:route-focus',
  setup(nuxtApp) {
    if (useRuntimeConfig().public.kestrelRouteFocus === false) return
    const router = useRouter()
    let previousPath = router.currentRoute.value.path

    let abandoned: Promise<void> | undefined

    nuxtApp.hook('app:error', () => {
      abandoned = nuxtApp['~transitionPromise']
    })

    const move = (): void => {
      const { path, hash } = router.currentRoute.value
      if (!isAdminPath(path, '/') && !document.getElementById(hash.slice(1))) focusMain()
    }

    nuxtApp.hook('page:finish', () => {
      const { path } = router.currentRoute.value
      const changed = path !== previousPath
      previousPath = path
      if (!changed) return
      const transition = nuxtApp['~transitionPromise']
      if (transition && transition !== abandoned) void transition.then(move)
      else move()
    })
  },
})
