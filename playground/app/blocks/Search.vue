<script setup lang="ts">
defineBlock({ label: { en: 'Search', de: 'Suche' }, icon: 'search' })

const ANNOUNCE_AFTER_MS = 500

const locale = useSiteLocale()
const texts = useSiteTexts(locale)
const { query, status, total, hits, showMore, warm, retry } = useSiteSearch()

const fieldId = useId()
const input = useTemplateRef<HTMLInputElement>('input')
const list = useTemplateRef<HTMLOListElement>('list')

interface Message {
  key: 'searchLoading' | 'searchEmpty' | 'searchResults' | 'searchResultsOne' | 'searchUnavailable'
  text: string
}

function current(): Message | null {
  const filled = (key: Message['key']): Message => ({ key, text: fillSiteText(texts.text(key), { query: query.value.trim(), count: String(total.value) }) })
  if (status.value === 'loading') return filled('searchLoading')
  if (status.value === 'unavailable') return filled('searchUnavailable')
  if (status.value !== 'ready') return null
  if (total.value === 0) return filled('searchEmpty')
  return filled(total.value === 1 ? 'searchResultsOne' : 'searchResults')
}

const message = shallowRef<Message | null>(null)
let timer: ReturnType<typeof setTimeout> | undefined

onMounted(() => {
  watch([query, status, total, locale], () => {
    clearTimeout(timer)
    if (status.value === 'idle' || status.value === 'error') message.value = null
    else timer = setTimeout(() => { message.value = current() }, ANNOUNCE_AFTER_MS)
  }, { immediate: true })
})
onUnmounted(() => clearTimeout(timer))

function tryAgain(): void {
  input.value?.focus()
  retry()
}

async function more(): Promise<void> {
  const first = hits.value.length
  showMore()
  await nextTick()
  list.value?.querySelectorAll('a')[first]?.focus()
}
</script>

<template>
  <section class="block-search">
    <form role="search" class="block-search__form" @submit.prevent>
      <label :for="fieldId" :lang="texts.lang('searchLabel')">{{ texts.text('searchLabel') }}</label>
      <input :id="fieldId" ref="input" v-model="query" type="search" autocomplete="off" enterkeyhint="search" @focus="warm">
    </form>

    <noscript :lang="texts.lang('searchNoScript')">{{ texts.text('searchNoScript') }}</noscript>

    <p class="block-search__status" role="status" :lang="message ? texts.lang(message.key) : undefined">{{ message?.text }}</p>

    <div v-if="status === 'error'" class="block-search__error" role="alert">
      <p :lang="texts.lang('searchError')">{{ texts.text('searchError') }}</p>
      <button type="button" class="block-search__button" :lang="texts.lang('searchRetry')" @click="tryAgain">{{ texts.text('searchRetry') }}</button>
    </div>

    <ol v-if="hits.length" ref="list" class="block-search__hits">
      <li v-for="hit in hits" :key="hit.url">
        <NuxtLink :to="hit.url" :prefetch="false" class="block-search__link">
          <template v-for="(segment, index) in hit.title" :key="index"><mark v-if="segment.match">{{ segment.text }}</mark><template v-else>{{ segment.text }}</template></template>
          <template v-if="!hit.title.length">{{ hit.url }}</template>
        </NuxtLink>
        <p class="block-search__excerpt">
          <template v-for="(segment, index) in hit.excerpt" :key="index"><mark v-if="segment.match">{{ segment.text }}</mark><template v-else>{{ segment.text }}</template></template>
        </p>
      </li>
    </ol>

    <button v-if="hits.length < total" type="button" class="block-search__button" :lang="texts.lang('searchMore')" @click="more">{{ texts.text('searchMore') }}</button>
  </section>
</template>

<style lang="scss">
.block-search {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--space-4);
  padding: var(--space-4) var(--space-6);
  color-scheme: light dark;
  overflow-wrap: anywhere;

  p {
    margin: 0;
  }
  &__form {
    display: grid;
    gap: var(--space-2);
    margin: 0;

    label {
      font-weight: var(--weight-bold);
    }
    input {
      box-sizing: border-box;
      width: 100%;
      min-height: 2.75rem;
      padding: var(--space-2) var(--space-3);
      border: 1px solid var(--color-text-muted);
      border-radius: var(--radius-md);
      background: transparent;
      color: inherit;
      font: inherit;
    }
  }
  &__status:empty {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
  }
  &__error {
    display: grid;
    justify-items: start;
    gap: var(--space-3);
    color: var(--color-danger);
  }
  &__button {
    justify-self: start;
    min-height: 2.5rem;
    padding: var(--space-2) var(--space-4);
    border: 1px solid var(--color-accent);
    border-radius: var(--radius-md);
    background: transparent;
    color: var(--color-accent);
    font: inherit;
    cursor: pointer;
  }
  &__hits {
    display: grid;
    gap: var(--space-4);
    margin: 0;
    padding: 0;
    list-style: none;
  }
  &__link {
    display: inline-block;
    min-height: 1.5rem;
    color: inherit;
    font-size: 1.125rem;
    text-decoration: underline;
    text-underline-offset: 0.2em;
  }
  &__excerpt {
    max-width: 70ch;
    color: var(--color-text-muted);
  }
  mark {
    background: color-mix(in srgb, var(--color-accent) 22%, transparent);
    color: var(--site-fg, inherit);
    font-weight: var(--weight-bold);
  }
  input:focus-visible,
  &__button:focus-visible,
  &__link:focus-visible {
    outline: 2px solid var(--color-primary);
    outline-offset: 2px;
  }
}
</style>
