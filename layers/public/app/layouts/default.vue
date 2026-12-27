<script setup lang="ts">
import type { NavigationItem } from '#kestrel-core/app/types/site-model'
import { defaultLocale, prefixPrimary, locales } from '~~/shared/model'
import { localePath } from '#kestrel-core/app/utils/locale-path'
import { linkHrefOf } from '../composables/useLinkHref'
import { useSiteBodyClass } from '../composables/useSiteBodyClass'
import { useSiteLocale, useSiteLocaleLinks, useSiteSettings } from '../composables/useSite'
import { useSiteTexts } from '../composables/useSiteTexts'

useSiteBodyClass()

const route = useRoute()
const locale = useSiteLocale()
const { data: settings } = await useSiteSettings(locale)
const pageLinks = useSiteLocaleLinks()

const texts = useSiteTexts(locale)
const foreign = (origin: string | undefined): string | undefined => (origin === locale.value ? undefined : origin)
const labelled = (key: 'navigationLabel' | 'languageLabel', id: string): Record<string, string> =>
  texts.lang(key) === undefined ? { 'aria-label': texts.text(key) } : { 'aria-labelledby': id }
const mainLinks = useRuntimeConfig().public.kestrelMainLinks === true
const homePath = computed(() => localePath('/', locale.value, defaultLocale, prefixPrimary))

const localeLinks = computed(() =>
  pageLinks.value.length > 0
    ? pageLinks.value
    : locales.map((l) => ({
        locale: l,
        path: localePath('/', l, defaultLocale, prefixPrimary),
        current: l === locale.value,
      })),
)

const navHref = (item: NavigationItem): string | null => linkHrefOf(item.link)

const currentOf = (item: NavigationItem): 'page' | 'true' | undefined => {
  if (navHref(item) === route.path) return 'page'
  return item.children?.some((child) => navHref(child) === route.path) ? 'true' : undefined
}

const localeName = (code: string): string => {
  try {
    return new Intl.DisplayNames([code], { type: 'language' }).of(code) ?? code.toUpperCase()
  } catch {
    return code.toUpperCase()
  }
}
</script>

<template>
  <div class="site">
    <a class="site__skip" href="#site-main" :lang="texts.lang('skipLink')">{{ texts.text('skipLink') }}</a>

    <header class="site__header">
      <p class="site__title">
        <NuxtLink :to="homePath" :lang="foreign(settings.titleLocale)">{{ settings.title || 'Kestrel' }}</NuxtLink>
      </p>

      <nav v-if="settings.navigation.length" class="site__nav" v-bind="labelled('navigationLabel', 'site-nav-label')">
        <span
          v-if="texts.lang('navigationLabel')"
          id="site-nav-label"
          class="site__label"
          :lang="texts.lang('navigationLabel')"
          >{{ texts.text('navigationLabel') }}</span
        >
        <ul class="site__nav-list" :lang="foreign(settings.navigationLocale)">
          <li
            v-for="(item, itemIndex) in settings.navigation"
            :key="`${item.label}-${itemIndex}`"
            class="site__nav-item"
          >
            <NuxtLink
              v-if="navHref(item)"
              :to="navHref(item)!"
              :target="item.target === '_blank' ? '_blank' : undefined"
              :rel="item.target === '_blank' ? 'noopener noreferrer' : undefined"
              :aria-current="currentOf(item)"
            >
              {{ item.label }}
            </NuxtLink>
            <span v-else>{{ item.label }}</span>

            <ul v-if="item.children?.length" class="site__nav-sublist">
              <li v-for="(child, childIndex) in item.children" :key="`${child.label}-${childIndex}`">
                <NuxtLink
                  v-if="navHref(child)"
                  :to="navHref(child)!"
                  :target="child.target === '_blank' ? '_blank' : undefined"
                  :rel="child.target === '_blank' ? 'noopener noreferrer' : undefined"
                  :aria-current="currentOf(child)"
                >
                  {{ child.label }}
                </NuxtLink>
                <span v-else>{{ child.label }}</span>
              </li>
            </ul>
          </li>
        </ul>
      </nav>

      <nav v-if="localeLinks.length > 1" class="site__locales" v-bind="labelled('languageLabel', 'site-locales-label')">
        <span
          v-if="texts.lang('languageLabel')"
          id="site-locales-label"
          class="site__label"
          :lang="texts.lang('languageLabel')"
          >{{ texts.text('languageLabel') }}</span
        >
        <template v-for="link in localeLinks" :key="link.locale">
          <span v-if="link.current" :lang="link.locale" aria-current="true">{{ localeName(link.locale) }}</span>
          <NuxtLink v-else :to="link.path" :lang="link.locale" :hreflang="link.locale">{{
            localeName(link.locale)
          }}</NuxtLink>
        </template>
      </nav>
    </header>

    <main id="site-main" class="site__main" :class="{ 'site__main--links': mainLinks }" tabindex="-1">
      <slot />
    </main>

    <footer class="site__footer">
      <p :lang="foreign(settings.titleLocale)">{{ settings.title }}</p>
    </footer>
  </div>
</template>
