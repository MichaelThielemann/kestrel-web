<script setup lang="ts">
const props = defineProps({
  hideFilter: booleanField({ label: { en: 'Hide the filter by kind of result', de: 'Filter nach Art der Ergebnisse ausblenden' } }),
})
defineBlock({
  label: { en: 'Search', de: 'Suche' },
  description: { en: 'Search field with a list of hits. Finds published pages and entries of this website.', de: 'Suchfeld mit Trefferliste. Findet veröffentlichte Seiten und Einträge dieser Website.' },
  icon: 'search',
})

const ANNOUNCE_AFTER_MS = 500
const QUERY_SHOWN_CHARACTERS = 60

const locale = useSiteLocale()
const texts = useSiteTexts(locale)
const choice = useState<string | null>('site-search-collection', () => null)
const { query, status, total, totalOfAll, hits, collections, collection, searched, partial, incomplete, tooShort, showMore, submit, warm, retry } = useSiteSearch(props.hideFilter ? {} : { collection: choice })

const fieldId = `site-search-${useId()}`
const input = useTemplateRef<HTMLInputElement>('input')
const list = useTemplateRef<HTMLOListElement>('list')
const serverField = import.meta.client ? document.getElementById(fieldId) : null
const typedEarly = serverField && serverField instanceof HTMLInputElement ? serverField.value : ''

interface Line {
  key: 'searchHint' | 'searchLoading' | 'searchEmpty' | 'searchEmptyCollection' | 'searchResults' | 'searchResultsOne' | 'searchPartial' | 'searchIncomplete' | 'searchUnavailable'
  text: string
}

function shortened(term: string): string {
  const characters = Array.from(term.trim())
  if (characters.length <= QUERY_SHOWN_CHARACTERS) return characters.join('')
  return `${characters.slice(0, QUERY_SHOWN_CHARACTERS - 1).join('').trimEnd()}…`
}

const hinted = ref(false)
let hintTimer: ReturnType<typeof setTimeout> | undefined

const chosen = computed(() => collections.value.find(({ name }) => name === collection.value))
const filter = computed(() => {
  const found = collections.value.filter(({ name, count }) => count > 0 || name === collection.value)
  if (props.hideFilter || totalOfAll.value === 0 || (found.length < 2 && collection.value === null)) return []
  const all = { name: '', label: texts.text('searchAll'), count: totalOfAll.value, lang: texts.lang('searchAll') }
  return [all, ...found.map((option) => ({ ...option, lang: undefined }))]
})
const picked = computed({
  get: () => collection.value ?? '',
  set: (name) => { collection.value = name || null },
})

const lines = computed<Line[]>(() => {
  const line = (key: Line['key']): Line => ({ key, text: fillSiteText(texts.text(key), { query: shortened(searched.value), count: String(total.value), collection: chosen.value?.label ?? '' }) })
  if (tooShort.value) return hinted.value ? [line('searchHint')] : []
  if (status.value === 'loading') return [line('searchLoading')]
  if (status.value === 'unavailable') return [line('searchUnavailable')]
  if (status.value !== 'ready') return []
  const missing = incomplete.value ? [line('searchIncomplete')] : []
  if (total.value === 0) return [line(chosen.value && totalOfAll.value > 0 ? 'searchEmptyCollection' : 'searchEmpty'), ...missing]
  const count = line(total.value === 1 ? 'searchResultsOne' : 'searchResults')
  return partial.value ? [count, line('searchPartial'), ...missing] : [count, ...missing]
})

const sharedTitles = computed(() => {
  const titles = hits.value.map((hit) => hit.title.map((segment) => segment.text).join(''))
  return new Set(hits.value.filter((_, index) => titles.indexOf(titles[index]!) !== titles.lastIndexOf(titles[index]!)).map((hit) => hit.key))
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
    if (query.value === '') collection.value = null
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

    <button v-if="status === 'ready' && incomplete" type="button" class="block-search__button" :lang="texts.lang('searchRetry')" @click="tryAgain">{{ texts.text('searchRetry') }}</button>

    <div v-if="status === 'error'" class="block-search__error" role="alert">
      <p :lang="texts.lang('searchError')">{{ texts.text('searchError') }}</p>
      <button type="button" class="block-search__button" :lang="texts.lang('searchRetry')" @click="tryAgain">{{ texts.text('searchRetry') }}</button>
    </div>

    <fieldset v-if="filter.length" class="block-search__filter">
      <legend :lang="texts.lang('searchFilter')">{{ texts.text('searchFilter') }}</legend>
      <label v-for="option in filter" :key="option.name" class="block-search__option">
        <input v-model="picked" type="radio" :name="`${fieldId}-filter`" :value="option.name">
        <span :lang="option.lang">{{ option.label }} ({{ option.count }})</span>
      </label>
    </fieldset>

    <ol v-if="hits.length" ref="list" role="list" class="block-search__hits">
      <li v-for="hit in hits" :key="hit.key">
        <NuxtLink :to="hit.url" :prefetch="false" class="block-search__link">
          <template v-for="(segment, index) in hit.title" :key="index"><mark v-if="segment.match">{{ segment.text }}</mark><template v-else>{{ segment.text }}</template></template>
          <template v-if="!hit.title.length">{{ hit.url }}</template>
        </NuxtLink>
        <p v-if="hit.collection && collections.length > 1" class="block-search__collection">{{ hit.collection.label }}</p>
        <p v-if="sharedTitles.has(hit.key)" class="block-search__path">{{ hit.url.split('#')[0] }}</p>
        <p v-if="hit.excerpt.length" class="block-search__excerpt">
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
  &__filter {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    min-width: 0;
    margin: 0;
    padding: 0;
    border: 0;

    legend {
      margin-bottom: var(--space-2);
      padding: 0;
      font-weight: var(--weight-bold);
    }
  }
  &__option {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    box-sizing: border-box;
    min-width: 0;
    max-width: 100%;
    min-height: 2.75rem;
    padding: var(--space-2) var(--space-3);
    border: 1px solid var(--color-text-muted);
    border-radius: var(--radius-md);
    cursor: pointer;

    &:has(:checked) {
      border-color: var(--color-accent);
      background: color-mix(in srgb, var(--color-accent) 12%, transparent);
    }
    &:has(:focus-visible) {
      outline: 2px solid var(--color-primary);
      outline-offset: 2px;
    }
    input {
      appearance: none;
      flex: none;
      box-sizing: border-box;
      width: 1.125rem;
      height: 1.125rem;
      margin: 0;
      border: 1px solid currentColor;
      border-radius: 50%;
      outline: none;
      color: inherit;
      cursor: inherit;

      &:checked {
        border: 0.3125rem solid var(--color-accent);
      }
      @media (forced-colors: active) {
        appearance: auto;
      }
    }
    span {
      min-width: 0;
      hyphens: auto;
    }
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
  &__collection,
  &__path {
    font-size: var(--text-sm);
    hyphens: auto;
  }
  &__excerpt {
    max-width: 70ch;
    hyphens: auto;
    hyphenate-limit-chars: 10;
  }
  &__collection,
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
  &__form input:focus-visible,
  &__button:focus-visible,
  &__link:focus-visible {
    outline: 2px solid var(--color-primary);
    outline-offset: 2px;
  }
}
</style>
