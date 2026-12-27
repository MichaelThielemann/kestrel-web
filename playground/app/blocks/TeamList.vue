<script setup lang="ts">
defineProps({
  heading: textField({ required: true, label: { en: 'Heading', de: 'Überschrift' } }),
})
defineBlock({
  label: { en: 'Team', de: 'Team' },
  description: {
    en: 'All published team members, with a filter and a search.',
    de: 'Alle veröffentlichten Teammitglieder, mit Filter und Suche.',
  },
  icon: 'users',
  imageSizes: [{ name: 'portrait', width: 320, height: 320, fit: 'cover' }],
})

const TEXTS = {
  de: {
    search: 'Name, Aufgabe oder Text',
    department: 'Abteilung',
    all: 'Alle Abteilungen',
    one: '1 Person',
    many: 'Personen',
    none: 'Keine Person passt zu dieser Auswahl.',
    empty: 'Hier ist noch niemand eingetragen.',
    loading: 'Wird geladen …',
    error: 'Die Liste konnte nicht geladen werden.',
    partial: 'Die Liste konnte nicht vollständig geladen werden.',
    retry: 'Erneut versuchen',
    more: 'Weitere anzeigen',
    noScript: 'Ohne JavaScript zeigt die Liste nur die ersten Einträge.',
  },
  en: {
    search: 'Name, role or text',
    department: 'Department',
    all: 'All departments',
    one: '1 person',
    many: 'people',
    none: 'Nobody matches this choice.',
    empty: 'Nobody is listed here yet.',
    loading: 'Loading …',
    error: 'The list could not be loaded.',
    partial: 'The list could not be loaded completely.',
    retry: 'Try again',
    more: 'Show more',
    noScript: 'Without JavaScript the list shows only the first entries.',
  },
}

const locale = useSiteLocale()
const texts = computed(() => (locale.value === 'en' ? TEXTS.en : TEXTS.de))
const id = useId()
const input = useTemplateRef<HTMLInputElement>('input')
const list = useTemplateRef<HTMLUListElement>('list')

const department = ref('')
const { items: departments } = useCollectionData('departments')
const { items, total, status, query, marked, markedHtml, anchorOf, refresh, showMore } = useCollectionData('team', {
  filter: (member) => !department.value || member.department?.id === department.value,
  clearFilter: () => {
    department.value = ''
  },
  search: ['name', 'role', 'bio'],
  limit: 6,
  anchor: 'team-{id}',
})

const choosing = computed(() => department.value !== '' || query.value.trim() !== '')
const nobody = computed(() => status.value === 'ready' && total.value === 0 && !choosing.value)
const failed = computed(() => status.value === 'error' || status.value === 'unavailable')
const message = computed(() => {
  if (status.value === 'loading') return texts.value.loading
  if (failed.value) return ''
  if (total.value === 0) return choosing.value ? texts.value.none : texts.value.empty
  return total.value === 1 ? texts.value.one : `${total.value} ${texts.value.many}`
})

function typed(event: Event): void {
  if (event.target instanceof HTMLInputElement) query.value = event.target.value
}

async function more(): Promise<void> {
  if (status.value === 'loading') return
  const first = items.value.length
  if (first === 0) input.value?.focus()
  const focused = document.activeElement
  await (failed.value ? refresh() : showMore())
  await nextTick()
  if (first === 0 || (document.activeElement !== focused && document.activeElement !== document.body)) return
  const next = list.value?.children[first] ?? (failed.value ? null : input.value)
  if (next instanceof HTMLElement) next.focus()
}
</script>

<template>
  <section class="block-team">
    <h2 :id="`${id}-heading`" class="block-team__heading">{{ heading }}</h2>

    <form v-if="!nobody" class="block-team__form" role="search" :aria-labelledby="`${id}-heading`" @submit.prevent>
      <SiteField :input-id="`${id}-query`" :label="texts.search">
        <input :id="`${id}-query`" ref="input" :value="query" type="search" autocomplete="off" @input="typed" />
      </SiteField>
      <SiteField v-if="departments.length > 1" :input-id="`${id}-department`" :label="texts.department">
        <select :id="`${id}-department`" v-model="department">
          <option value="">{{ texts.all }}</option>
          <option v-for="entry in departments" :key="entry.id" :value="entry.id" :lang="entry._lang?.name">
            {{ entry.name }}
          </option>
        </select>
      </SiteField>
    </form>

    <p class="block-team__count" role="status" data-kestrel-search="off">{{ message }}</p>

    <ul v-if="items.length" ref="list" role="list" class="block-team__list">
      <li v-for="member in items" :id="anchorOf(member)" :key="member.id" tabindex="-1" class="block-team__member">
        <KestrelImage
          v-if="member.photo"
          :media="member.photo"
          size="portrait"
          sizes="10rem"
          class="block-team__photo"
        />
        <div class="block-team__text">
          <h3>
            <template v-for="(part, index) in marked(member, 'name')" :key="index"
              ><mark v-if="part.match">{{ part.text }}</mark
              ><template v-else>{{ part.text }}</template></template
            >
          </h3>
          <p v-if="member.role || member.department" class="block-team__role">
            <span v-if="member.role" :lang="member._lang?.role"
              ><template v-for="(part, index) in marked(member, 'role')" :key="index"
                ><mark v-if="part.match">{{ part.text }}</mark
                ><template v-else>{{ part.text }}</template></template
              ></span
            >
            <template v-if="member.role && member.department"> · </template>
            <span v-if="member.department" :lang="member.department._lang?.name">{{ member.department.name }}</span>
          </p>
          <KestrelRichtext v-if="member.bio" :lang="member._lang?.bio" :html="markedHtml(member, 'bio')" />
        </div>
      </li>
    </ul>

    <p v-if="failed" class="block-team__error" role="alert">{{ items.length ? texts.partial : texts.error }}</p>
    <SiteButton
      v-if="failed || items.length < total"
      class="block-team__more"
      :busy="status === 'loading'"
      @click="more"
    >
      {{ status === 'loading' ? texts.loading : failed ? texts.retry : texts.more }}
    </SiteButton>
    <noscript v-if="items.length < total">{{ texts.noScript }}</noscript>
  </section>
</template>

<style lang="scss">
.block-team {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--space-4);
  padding: var(--space-4) var(--space-6);
  overflow-wrap: break-word;

  &__heading,
  h3,
  p {
    margin: 0;
  }
  &__form {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 16rem), 1fr));
    gap: var(--space-4);
    margin: 0;
  }
  &__count:empty {
    position: absolute;
  }
  &__count,
  &__role {
    color: var(--color-text-muted);
  }
  &__error {
    color: var(--color-danger);
  }
  &__list {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 22rem), 1fr));
    gap: var(--space-6) var(--space-4);
    margin: 0;
    padding: 0;
    list-style: none;
    hyphens: auto;
  }
  &__member {
    display: flex;
    align-items: flex-start;
    gap: var(--space-4);
    scroll-margin-top: var(--space-6);
  }
  &__photo {
    flex: none;
    width: 6rem;
    height: 6rem;
    border-radius: var(--radius-lg);
    object-fit: cover;
  }
  &__text {
    display: grid;
    flex: 1;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--space-2);
    min-width: 0;
  }
  mark {
    background: color-mix(in srgb, var(--color-accent) 22%, transparent);
    color: inherit;

    @media (forced-colors: active) {
      background: Mark;
      color: MarkText;
    }
  }
  &__member:focus {
    outline: 2px solid var(--color-primary);
    outline-offset: var(--space-2);
  }
  @media (scripting: none) {
    &__form,
    &__more {
      display: none;
    }
  }
}
</style>
