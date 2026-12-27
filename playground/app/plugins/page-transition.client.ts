/** `localStorage['playground:page-transition']` fades from page to page, the old one leaving first. */
export default defineNuxtPlugin(() => {
  if (window.localStorage.getItem('playground:page-transition') !== '1') return
  useRouter().beforeEach((to) => {
    to.meta.pageTransition = { name: 'playground-fade', mode: 'out-in' }
  })
  useHead({
    style: [
      {
        innerHTML:
          '.playground-fade-enter-active,.playground-fade-leave-active{transition:opacity .3s}.playground-fade-enter-from,.playground-fade-leave-to{opacity:0}',
      },
    ],
  })
})
