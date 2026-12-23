<script setup lang="ts">
defineProps({
  heading: textField({ required: true, label: { en: 'Heading', de: 'Überschrift' } }),
})
defineBlock({
  label: { en: 'Team', de: 'Team' },
  description: { en: 'All published team members, with a filter and a search.', de: 'Alle veröffentlichten Teammitglieder, mit Filter und Suche.' },
  icon: 'users',
  imageSizes: [{ name: 'portrait', width: 320, height: 320, fit: 'cover' }],
})

const TEXTS = {
  de: { search: 'Name, Aufgabe oder Text', department: 'Abteilung', all: 'Alle Abteilungen', one: '1 Person', many: 'Personen', none: 'Keine Person passt zu dieser Auswahl.', empty: 'Hier ist noch niemand eingetragen.', loading: 'Wird geladen …', error: 'Die Liste konnte nicht vollständig geladen werden.', unavailable: 'Die Liste ist gerade nicht verfügbar.', retry: 'Erneut laden', more: 'Weitere anzeigen' },
  en: { search: 'Name, role or text', department: 'Department', all: 'All departments', one: '1 person', many: 'people', none: 'Nobody matches this choice.', empty: 'Nobody is listed here yet.', loading: 'Loading …', error: 'The list could not be loaded completely.', unavailable: 'The list is not available right now.', retry: 'Load again', more: 'Show more' },
}

const locale = useSiteLocale()
const texts = computed(() => (locale.value === 'en' ? TEXTS.en : TEXTS.de))
const id = useId()

const department = ref('')
const { items: departments } = useCollectionData('departments')
const { items, total, status, query, marked, refresh, reveal, showMore } = useCollectionData('team', {
  filter: (member) => !department.value || member.department?.id === department.value,
  search: ['name', 'role', 'bio'],
  limit: 6,
})

const chosen = computed(() => department.value !== '' || query.value.trim() !== '')
const message = computed(() => {
  if (status.value === 'loading') return texts.value.loading
  if (status.value === 'unavailable') return texts.value.unavailable
  if (status.value === 'error') return ''
  if (total.value === 0) return chosen.value ? texts.value.none : texts.value.empty
  return total.value === 1 ? texts.value.one : `${total.value} ${texts.value.many}`
})

function typed(event: Event): void {
  if (event.target instanceof HTMLInputElement) query.value = event.target.value
}

async function follow(hash: string): Promise<void> {
  const member = /^#team-(.+)$/.exec(hash)?.[1]
  if (member === undefined) return
  let found = await reveal(member)
  if (!found && chosen.value) {
    department.value = ''
    query.value = ''
    await nextTick()
    found = await reveal(member)
  }
  if (!found) return
  await nextTick()
  const entry = document.getElementById(`team-${member}`)
  entry?.scrollIntoView()
  entry?.focus({ preventScroll: true })
}

const router = useRouter()
let stop: (() => void) | undefined
onMounted(() => { stop = watch(() => router.currentRoute.value.hash, (hash) => void follow(hash), { immediate: true }) })
onUnmounted(() => stop?.())
</script>

<template>
  <section class="block-team">
    <h2 class="block-team__heading">{{ heading }}</h2>

    <form class="block-team__form" role="search" @submit.prevent>
      <div class="block-team__field">
        <label :for="`${id}-query`">{{ texts.search }}</label>
        <input :id="`${id}-query`" :value="query" type="search" autocomplete="off" @input="typed">
      </div>
      <div v-if="departments.length > 1" class="block-team__field">
        <label :for="`${id}-department`">{{ texts.department }}</label>
        <select :id="`${id}-department`" v-model="department">
          <option value="">{{ texts.all }}</option>
          <option v-for="entry in departments" :key="entry.id" :value="entry.id">{{ entry.name }}</option>
        </select>
      </div>
    </form>

    <p class="block-team__count" role="status">{{ message }}</p>
    <div v-if="status === 'error'" class="block-team__error" role="alert">
      <p>{{ texts.error }}</p>
      <button type="button" class="block-team__button" @click="refresh">{{ texts.retry }}</button>
    </div>

    <ul v-if="items.length" role="list" class="block-team__list">
      <li v-for="member in items" :id="`team-${member.id}`" :key="member.id" tabindex="-1" class="block-team__member">
        <KestrelImage v-if="member.photo" :media="member.photo" size="portrait" sizes="10rem" class="block-team__photo" />
        <div class="block-team__text">
          <h3>
            <template v-for="(part, index) in marked(member, 'name')" :key="index"><mark v-if="part.match">{{ part.text }}</mark><template v-else>{{ part.text }}</template></template>
          </h3>
          <p v-if="member.role || member.department" class="block-team__role">
            <template v-for="(part, index) in marked(member, 'role')" :key="index"><mark v-if="part.match">{{ part.text }}</mark><template v-else>{{ part.text }}</template></template>
            <template v-if="member.role && member.department"> · </template>{{ member.department?.name }}
          </p>
          <KestrelRichtext v-if="member.bio" :html="member.bio" />
        </div>
      </li>
    </ul>

    <button v-if="items.length < total" type="button" class="block-team__button" @click="showMore">{{ texts.more }}</button>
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
  &__field {
    display: grid;
    align-content: start;
    gap: var(--space-2);

    label {
      font-weight: var(--weight-bold);
    }
    input,
    select {
      box-sizing: border-box;
      width: 100%;
      min-height: 2.75rem;
      padding: var(--space-2) var(--space-3);
      border: 1px solid var(--color-text-muted);
      border-radius: var(--radius-md);
      background: var(--site-bg, transparent);
      color: inherit;
      font: inherit;
    }
    select {
      appearance: none;
      padding-right: var(--space-8);
      background-image:
        linear-gradient(45deg, transparent 50%, currentColor 0),
        linear-gradient(-45deg, transparent 50%, currentColor 0);
      background-position: right 1.0625rem center, right 0.75rem center;
      background-size: 0.3125rem 0.3125rem;
      background-repeat: no-repeat;

      @media (forced-colors: active) {
        appearance: auto;
        padding-right: var(--space-3);
        background-image: none;
      }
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
  &__count:empty {
    position: absolute;
  }
  &__count,
  &__role {
    color: var(--color-text-muted);
  }
  &__error {
    display: grid;
    justify-items: start;
    gap: var(--space-3);
    color: var(--color-danger);
  }
  &__button {
    justify-self: start;
    min-height: 2.75rem;
    padding: var(--space-2) var(--space-4);
    border: 1px solid var(--color-accent);
    border-radius: var(--radius-md);
    background: transparent;
    color: var(--color-accent);
    font: inherit;
    cursor: pointer;
  }
  &__list {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 22rem), 1fr));
    gap: var(--space-6);
    margin: 0;
    padding: 0;
    list-style: none;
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
  input:focus-visible,
  select:focus-visible,
  &__button:focus-visible,
  &__member:focus {
    outline: 2px solid var(--color-primary);
    outline-offset: 2px;
  }
  &__member:focus {
    outline-offset: var(--space-2);
  }
}
</style>
