<script setup lang="ts">
import { defaultLocale, prefixPrimary } from '~~/shared/model'
import { localePath } from '#kestrel-core/app/utils/locale-path'
import type { SiteTextKey } from '#kestrel-core/app/utils/site-i18n'
import { focusMain } from './utils/focus-main'
import {
  errorDiagnostic,
  errorHeadingKey,
  errorReference,
  isServerFailure,
  type SiteErrorLike,
} from './utils/error-page'
import { splitSitePath } from './composables/useSite'
import { useSiteBodyClass } from './composables/useSiteBodyClass'
import { useSiteTexts } from './composables/useSiteTexts'

const props = defineProps<{ error: SiteErrorLike }>()

const route = useRoute()
const nuxtApp = useNuxtApp()
const hydrating = nuxtApp.isHydrating
const readFailedPath = (): string =>
  import.meta.client && !nuxtApp.isHydrating ? window.location.pathname : route.path
const failedPath = ref(readFailedPath())
watch(
  () => props.error,
  () => {
    failedPath.value = readFailedPath()
  },
)
const isAdmin = computed(() => failedPath.value === '/admin' || failedPath.value.startsWith('/admin/'))
const locale = computed(() => splitSitePath(failedPath.value).locale)

const pageLocale = computed(() => (isAdmin.value ? defaultLocale : locale.value))
const texts = useSiteTexts(pageLocale)
const headingKey = computed(() => errorHeadingKey(props.error.statusCode))
const heading = computed(() => texts.resolve(headingKey.value))
const documentLang = computed(() => heading.value.lang)
const elementLang = (key: SiteTextKey): string | undefined => {
  const lang = texts.resolve(key).lang
  return lang === documentLang.value ? undefined : lang
}
const serverFailure = computed(() => isServerFailure(props.error.statusCode))
const reference = computed(() => (serverFailure.value ? errorReference(props.error) : null))
const diagnostic = computed(() => errorDiagnostic(props.error, import.meta.dev))
const homePath = computed(() =>
  isAdmin.value ? '/admin' : localePath('/', locale.value, defaultLocale, prefixPrimary),
)

useHead(() => ({ htmlAttrs: { lang: documentLang.value }, title: heading.value.text }))
useSiteBodyClass(() => !isAdmin.value)

onMounted(() => {
  if (!hydrating && !isAdmin.value) focusMain()
})

function reload(): void {
  reloadNuxtApp({ persistState: false })
}

function goHome(): void {
  void clearError({ redirect: homePath.value })
}
</script>

<template>
  <div class="site site-error">
    <main id="site-main" class="site__main site-error__main" tabindex="-1">
      <h1>{{ heading.text }}</h1>
      <p v-if="diagnostic" class="site-error__diagnostic">{{ diagnostic }}</p>
      <p v-if="serverFailure" class="site-error__hint" :lang="elementLang('retryHint')">
        {{ texts.text('retryHint') }}
      </p>
      <div class="site-error__actions">
        <a class="site-error__link" :href="homePath" :lang="elementLang('home')" @click.prevent="goHome">{{
          texts.text('home')
        }}</a>
        <button
          v-if="serverFailure"
          type="button"
          class="site-error__link site-error__link--secondary"
          :lang="elementLang('reload')"
          @click="reload"
        >
          {{ texts.text('reload') }}
        </button>
      </div>
      <p v-if="reference" class="site-error__reference" :lang="elementLang('reference')">
        {{ texts.text('reference') }}: <code>{{ reference }}</code>
      </p>
    </main>
  </div>
</template>

<style scoped lang="scss">
.site-error__main {
  display: grid;
  place-items: center;
  align-content: center;
  gap: var(--space-4);
  min-height: 100vh;
  padding: var(--space-6);
  text-align: center;
}
.site-error__diagnostic {
  margin: 0;
  color: var(--color-text-muted);
}
.site-error__hint {
  margin: 0;
}
.site-error__actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: var(--space-3);
}
.site-error__reference {
  margin: 0;
  font-size: var(--text-sm);
  color: var(--color-text-muted);
}
.site-error__link {
  border: 1px solid transparent;
  font: inherit;
  cursor: pointer;
  padding: var(--space-2) var(--space-4);
  border-radius: var(--radius-md);
  background: var(--color-accent);
  color: var(--color-on-accent);
  text-decoration: none;
}
.site-error__link--secondary {
  border-color: var(--site-muted);
  background: transparent;
  color: var(--site-fg);
}
.site-error__link:hover {
  text-decoration: underline;
}
.site-error__link:focus-visible {
  outline: 2px solid var(--color-primary);
  outline-offset: 2px;
}
</style>
