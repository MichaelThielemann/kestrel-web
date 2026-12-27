export default defineNuxtPlugin({
  name: 'kestrel:unknown-anchor',
  setup(nuxtApp) {
    const router = useRouter()
    nuxtApp.hooks.hookOnce('app:suspense:resolve', () => {
      const scroll = router.options.scrollBehavior
      if (!scroll) return
      router.options.scrollBehavior = async (to, from, savedPosition) => {
        const position = await scroll.call(router.options, to, from, savedPosition)
        const missing =
          to.hash !== '' &&
          to.path !== from.path &&
          typeof position === 'object' &&
          position !== null &&
          'el' in position &&
          position.el === to.hash &&
          !document.getElementById(to.hash.slice(1))
        return missing ? { top: 0, left: 0 } : position
      }
    })
  },
})
