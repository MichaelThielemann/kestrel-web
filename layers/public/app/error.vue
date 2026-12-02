<script setup lang="ts">
import { defaultLocale, prefixPrimary } from '~~/shared/model'
import { localePath } from '#kestrel-core/app/utils/locale-path'
import { errorDiagnostic, errorHeadingKey, errorReference, isServerFailure, type SiteErrorLike } from './utils/error-page'

const props = defineProps<{ error: SiteErrorLike }>()

const route = useRoute()
const isAdmin = computed(() => route.path === '/admin' || route.path.startsWith('/admin/'))
const locale = computed(() => splitSitePath(route.path).locale)

interface ErrorCopy { notFound: string; forbidden: string; unavailable: string; error: string; home: string; retryHint: string; reload: string; reference: string }

const COPY: Record<string, ErrorCopy> = {
  de: {
    notFound: 'Seite nicht gefunden',
    forbidden: 'Zugriff nicht erlaubt',
    unavailable: 'Website vorübergehend nicht erreichbar',
    error: 'Es ist ein Fehler aufgetreten',
    home: 'Zur Startseite',
    retryHint: 'Bitte versuchen Sie es später erneut.',
    reload: 'Seite neu laden',
    reference: 'Support-Referenz',
  },
  en: {
    notFound: 'Page not found',
    forbidden: 'Access denied',
    unavailable: 'Site temporarily unavailable',
    error: 'Something went wrong',
    home: 'Back to homepage',
    retryHint: 'Please try again later.',
    reload: 'Reload page',
    reference: 'Support reference',
  },
}
const copyLocale = computed(() => {
  const candidates = isAdmin.value ? [defaultLocale, 'en'] : [locale.value, defaultLocale, 'en']
  return candidates.find((candidate) => candidate in COPY) ?? 'en'
})
const copy = computed(() => COPY[copyLocale.value]!)
const heading = computed(() => copy.value[errorHeadingKey(props.error.statusCode)])
const serverFailure = computed(() => isServerFailure(props.error.statusCode))
const reference = computed(() => (serverFailure.value ? errorReference(props.error) : null))
const diagnostic = computed(() => errorDiagnostic(props.error, import.meta.dev))
const homePath = computed(() => (isAdmin.value ? '/admin' : localePath('/', locale.value, defaultLocale, prefixPrimary)))

useHead(() => ({ htmlAttrs: { lang: copyLocale.value }, title: heading.value }))
useSiteBodyClass(() => !isAdmin.value)

function reload(): void {
  reloadNuxtApp({ persistState: false })
}

function goHome(): void {
  void clearError({ redirect: homePath.value })
}
</script>

<template>
  <div class="site site-error">
    <main id="site-main" class="site__main site-error__main">
      <h1>{{ heading }}</h1>
      <p v-if="diagnostic" class="site-error__diagnostic">{{ diagnostic }}</p>
      <p v-if="serverFailure" class="site-error__hint">{{ copy.retryHint }}</p>
      <div class="site-error__actions">
        <a class="site-error__link" :href="homePath" @click.prevent="goHome">{{ copy.home }}</a>
        <button v-if="serverFailure" type="button" class="site-error__link site-error__link--secondary" @click="reload">{{ copy.reload }}</button>
      </div>
      <p v-if="reference" class="site-error__reference">{{ copy.reference }}: <code>{{ reference }}</code></p>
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
