<script setup lang="ts">
defineBlock({
  label: { en: 'Search', de: 'Suche' },
  description: { en: 'Search field with a list of hits. Finds published pages of this website.', de: 'Suchfeld mit Trefferliste. Findet veröffentlichte Seiten dieser Website.' },
  icon: 'search',
})

const ANNOUNCE_AFTER_MS = 500
const QUERY_SHOWN_CHARACTERS = 60

const locale = useSiteLocale()
const texts = useSiteTexts(locale)
const { query, status, total, hits, searched, partial, tooShort, showMore, submit, warm, retry } = useSiteSearch()

const fieldId = `site-search-${useId()}`
const input = useTemplateRef<HTMLInputElement>('input')
const list = useTemplateRef<HTMLOListElement>('list')
const serverField = import.meta.client ? document.getElementById(fieldId) : null
const typedEarly = serverField && serverField instanceof HTMLInputElement ? serverField.value : ''

interface Line {
  key: 'searchHint' | 'searchLoading' | 'searchEmpty' | 'searchResults' | 'searchResultsOne' | 'searchPartial' | 'searchUnavailable'
  text: string
}

function shortened(term: string): string {
  const characters = Array.from(term.trim())
  if (characters.length <= QUERY_SHOWN_CHARACTERS) return characters.join('')
  return `${characters.slice(0, QUERY_SHOWN_CHARACTERS - 1).join('').trimEnd()}…`
}

const hinted = ref(false)
let hintTimer: ReturnType<typeof setTimeout> | undefined

const lines = computed<Line[]>(() => {
  const line = (key: Line['key']): Line => ({ key, text: fillSiteText(texts.text(key), { query: shortened(searched.value), count: String(total.value) }) })
  if (tooShort.value) return hinted.value ? [line('searchHint')] : []
  if (status.value === 'loading') return [line('searchLoading')]
  if (status.value === 'unavailable') return [line('searchUnavailable')]
  if (status.value !== 'ready') return []
  if (total.value === 0) return [line('searchEmpty')]
  const count = line(total.value === 1 ? 'searchResultsOne' : 'searchResults')
  return partial.value ? [count, line('searchPartial')] : [count]
})

const sharedTitles = computed(() => {
  const titles = hits.value.map((hit) => hit.title.map((segment) => segment.text).join(''))
  return new Set(hits.value.filter((_, index) => titles.indexOf(titles[index]!) !== titles.lastIndexOf(titles[index]!)).map((hit) => hit.url))
})

const announced = shallowRef<Line[]>([])
let timer: ReturnType<typeof setTimeout> | undefined
let stop: (() => void) | undefined
let stopHint: (() => void) | undefined

onMounted(() => {
  if (typedEarly) query.value = typedEarly
  stopHint = watch(query, () => {
    clearTimeout(hintTimer)
    hinted.value = false
    if (tooShort.value) hintTimer = setTimeout(() => { hinted.value = true }, ANNOUNCE_AFTER_MS)
  }, { immediate: true })
  stop = watch(() => JSON.stringify([query.value, lines.value]), () => {
    clearTimeout(timer)
    if (lines.value.length === 0 || lines.value[0]?.key === 'searchHint') announced.value = lines.value
    else timer = setTimeout(() => { announced.value = lines.value }, ANNOUNCE_AFTER_MS)
  }, { immediate: true })
})
onUnmounted(() => {
  stop?.()
  stopHint?.()
  clearTimeout(timer)
  clearTimeout(hintTimer)
})

function typed(event: Event): void {
  if (event.target instanceof HTMLInputElement) query.value = event.target.value
}

function searchNow(): void {
  if (tooShort.value) {
    clearTimeout(hintTimer)
    hinted.value = true
  }
  submit()
  if (window.matchMedia('(pointer: coarse)').matches) input.value?.blur()
}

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
    <form role="search" class="block-search__form" @submit.prevent="searchNow">
      <label :for="fieldId" :lang="texts.lang('searchLabel')">{{ texts.text('searchLabel') }}</label>
      <input :id="fieldId" ref="input" :value="query" type="search" autocomplete="off" enterkeyhint="search" @input="typed" @focus="warm">
    </form>

    <noscript :lang="texts.lang('searchNoScript')">{{ texts.text('searchNoScript') }}</noscript>

    <p class="block-search__announce" role="status">
      <template v-for="(line, index) in announced" :key="line.key">{{ index ? ' ' : '' }}<span :lang="texts.lang(line.key)">{{ line.text }}</span></template>
    </p>
    <p v-if="lines.length" class="block-search__count" aria-hidden="true">
      <template v-for="(line, index) in lines" :key="line.key">{{ index ? ' ' : '' }}<span :lang="texts.lang(line.key)">{{ line.text }}</span></template>
    </p>

    <div v-if="status === 'error'" class="block-search__error" role="alert">
      <p :lang="texts.lang('searchError')">{{ texts.text('searchError') }}</p>
      <button type="button" class="block-search__button" :lang="texts.lang('searchRetry')" @click="tryAgain">{{ texts.text('searchRetry') }}</button>
    </div>

    <ol v-if="hits.length" ref="list" role="list" class="block-search__hits">
      <li v-for="hit in hits" :key="hit.url">
        <NuxtLink :to="hit.url" :prefetch="false" class="block-search__link">
          <template v-for="(segment, index) in hit.title" :key="index"><mark v-if="segment.match">{{ segment.text }}</mark><template v-else>{{ segment.text }}</template></template>
          <template v-if="!hit.title.length">{{ hit.url }}</template>
        </NuxtLink>
        <p v-if="sharedTitles.has(hit.url)" class="block-search__path">{{ hit.url }}</p>
        <p class="block-search__excerpt">
          <template v-for="(segment, index) in hit.excerpt" :key="index"><mark v-if="segment.match">{{ segment.text }}</mark><span v-else>{{ segment.text }}</span></template>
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
  position: relative;
  overflow-wrap: break-word;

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
    input::-webkit-search-cancel-button {
      appearance: none;
      width: 1.5rem;
      height: 1.5rem;
      cursor: pointer;
      background:
        linear-gradient(45deg, transparent calc(50% - 1px), currentColor 0 calc(50% + 1px), transparent 0) center / 50% 50% no-repeat,
        linear-gradient(-45deg, transparent calc(50% - 1px), currentColor 0 calc(50% + 1px), transparent 0) center / 50% 50% no-repeat;

      @media (forced-colors: active) {
        forced-color-adjust: none;
        color: FieldText;
      }
    }
  }
  &__count span {
    display: block;
  }
  &__announce {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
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
    grid-template-columns: minmax(0, 1fr);
    gap: var(--space-4);
    margin: 0;
    padding: 0;
    list-style: none;
  }
  &__link {
    display: inline-block;
    max-width: 100%;
    min-height: 1.5rem;
    color: inherit;
    font-size: 1.125rem;
    text-decoration: underline;
    text-underline-offset: 0.2em;
    hyphens: auto;
  }
  &__path {
    font-size: var(--text-sm);
  }
  &__excerpt {
    max-width: 70ch;
    hyphens: auto;
    hyphenate-limit-chars: 10;
  }
  &__path,
  &__excerpt span {
    color: var(--color-text-muted);
  }
  mark {
    background: color-mix(in srgb, var(--color-accent) 22%, transparent);
    color: inherit;
    font-weight: var(--weight-bold);

    @media (forced-colors: active) {
      background: Mark;
      color: MarkText;
    }
  }
  input:focus-visible,
  &__button:focus-visible,
  &__link:focus-visible {
    outline: 2px solid var(--color-primary);
    outline-offset: 2px;
  }
}
</style>
