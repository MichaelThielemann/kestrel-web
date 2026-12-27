import { ref } from 'vue'
import type { Meta, StoryObj } from '@storybook/vue3-vite'
import Combobox from '#kestrel-admin/components/ui/Combobox.vue'
import Field from '#kestrel-admin/components/ui/Field.vue'
import type { FieldOption } from '#kestrel-admin/utils/field-component'
import { forced } from '../../support/states'

const PAGES: [FieldOption, FieldOption, ...FieldOption[]] = [
  { value: 'about', label: 'Über uns', hint: 'Seite' },
  { value: 'press', label: 'Pressemitteilung 2026', hint: 'Artikel' },
  { value: 'contact', label: 'Kontakt', hint: 'Seite' },
  { value: 'privacy', label: 'Datenschutzerklärung', hint: 'Seite' },
  { value: 'jobs', label: 'Karriere' },
]

const MANY = Array.from({ length: 12 }, (_, i) => ({ value: `page-${i + 1}`, label: `Seite ${i + 1}` }))

const LONG: FieldOption[] = [
  { value: 'l1', label: 'Pressemitteilung zur Eröffnung des neuen Standorts', hint: 'Entwurf' },
  { value: 'l2', label: 'Kontakt' },
  { value: 'l3', label: 'Datenschutzerklärung und Hinweise zur Verarbeitung personenbezogener Daten', hint: 'Seite' },
  { value: 'l4', label: 'Karriere' },
  { value: 'l5', label: 'Über uns und unsere Geschichte seit der Gründung' },
  { value: 'l6', label: 'Impressum' },
]

const meta = {
  title: 'Admin/UI/Combobox',
  component: Combobox,
  args: {
    options: PAGES,
    selected: [PAGES[0]],
    multiple: false,
    loading: false,
    loadFailed: false,
    disabled: false,
    invalid: false,
    required: false,
    placeholder: 'Seite suchen',
    inputId: 'combo-input',
  },
  render: (args) => ({
    components: { Combobox },
    setup() {
      const value = ref<string | string[] | null>(args.multiple ? ['about', 'press'] : 'about')
      const term = ref('')
      const matches = (label: string) => label.toLowerCase().includes(term.value.trim().toLowerCase())
      return { args, value, matches, term }
    },
    template:
      '<div style="max-width: 24rem"><label for="combo-input" style="display: block">Verknüpfte Seite</label><Combobox v-bind="args" :options="args.options.filter((o) => matches(o.label))" v-model="value" @search="term = $event" /></div>',
  }),
} satisfies Meta<typeof Combobox>

export default meta
type Story = StoryObj<typeof meta>

export const Normal: Story = {}
const openList = ({ canvasElement }: { canvasElement: HTMLElement }) => {
  canvasElement.querySelector<HTMLElement>('.ui-combobox__trigger')?.click()
}
export const Open: Story = { play: openList }
export const OpenSearched: Story = {
  play: async ({ canvasElement }) => {
    openList({ canvasElement })
    await new Promise((resolve) => setTimeout(resolve, 200))
    const input = document.querySelector<HTMLInputElement>('.ui-combobox__search-input')
    if (input) {
      input.value = 'ta'
      input.dispatchEvent(new Event('input', { bubbles: true }))
    }
  },
}
export const OpenNoResults: Story = {
  args: { options: [] },
  play: openList,
}
export const OpenGroups: Story = {
  args: {
    options: [
      { value: 'about', label: 'Über uns', group: 'Seiten' },
      { value: 'contact', label: 'Kontakt', group: 'Seiten' },
      { value: 'press', label: 'Pressemitteilung 2026', group: 'Artikel', hint: 'Entwurf' },
      { value: 'jobs', label: 'Karriere' },
    ],
  },
  play: openList,
}
export const OpenLoading: Story = { args: { loading: true }, play: openList }
export const OpenLoadFailed: Story = { args: { loadFailed: true, options: [] }, play: openList }
export const OpenLongLabels: Story = {
  args: {
    options: [
      {
        value: 'long',
        label: 'Pressemitteilung zur Eröffnung des neuen Standorts mit allen Terminen und Ansprechpartnern',
        hint: 'Entwurf',
      },
      { value: 'about', label: 'Über uns', hint: 'Seite' },
    ],
    selected: [
      {
        value: 'long',
        label: 'Pressemitteilung zur Eröffnung des neuen Standorts mit allen Terminen und Ansprechpartnern',
        hint: 'Entwurf',
      },
    ],
  },
  render: (args) => ({
    components: { Combobox },
    setup() {
      const value = ref<string | null>('long')
      return { args, value }
    },
    template:
      '<div style="max-width: 24rem"><label for="combo-input" style="display: block">Verknüpfte Seite</label><Combobox v-bind="args" v-model="value" /></div>',
  }),
  play: openList,
}
export const DisabledMultiple: Story = { args: { disabled: true, multiple: true, selected: [PAGES[0], PAGES[1]] } }
export const MultipleLongChips: Story = {
  args: {
    multiple: true,
    options: LONG,
    selected: LONG,
  },
  render: (args) => ({
    components: { Combobox },
    setup() {
      const value = ref<string[]>(LONG.map((s) => s.value))
      return { args, value }
    },
    template:
      '<div style="max-width: 24rem"><label for="combo-input" style="display: block">Verknüpfte Seiten</label><Combobox v-bind="args" v-model="value" /></div>',
  }),
}
export const Hover: Story = { parameters: forced('hover') }
export const Focus: Story = { parameters: forced('focusVisible') }
export const Empty: Story = {
  args: { selected: [] },
  render: (args) => ({
    components: { Combobox },
    setup() {
      const value = ref<string | null>(null)
      return { args, value }
    },
    template:
      '<div style="max-width: 24rem"><label for="combo-input" style="display: block">Verknüpfte Seite</label><Combobox v-bind="args" v-model="value" /></div>',
  }),
}
export const Multiple: Story = { args: { multiple: true, selected: [PAGES[0], PAGES[1]] } }
export const MultipleOpen: Story = { args: { multiple: true, selected: [PAGES[0], PAGES[1]] }, play: openList }
export const MultipleEmpty: Story = {
  args: { multiple: true, selected: [] },
  render: (args) => ({
    components: { Combobox },
    setup() {
      const value = ref<string[]>([])
      return { args, value }
    },
    template:
      '<div style="max-width: 24rem"><label for="combo-input" style="display: block">Verknüpfte Seiten</label><Combobox v-bind="args" v-model="value" /></div>',
  }),
}
export const ManyItems: Story = {
  args: {
    multiple: true,
    options: MANY,
    selected: MANY,
  },
  render: (args) => ({
    components: { Combobox },
    setup() {
      const value = ref<string[]>(MANY.map((s) => s.value))
      return { args, value }
    },
    template:
      '<div style="max-width: 24rem"><label for="combo-input" style="display: block">Verknüpfte Seiten</label><Combobox v-bind="args" v-model="value" /></div>',
  }),
}
export const LongText: Story = {
  args: {
    selected: [
      {
        value: 'long',
        label: 'Pressemitteilung zur Eröffnung des neuen Standorts mit allen Terminen und Ansprechpartnern',
      },
    ],
  },
  render: (args) => ({
    components: { Combobox },
    setup() {
      const value = ref<string | null>('long')
      return { args, value }
    },
    template:
      '<div style="max-width: 18rem"><label for="combo-input" style="display: block">Verknüpfte Seite</label><Combobox v-bind="args" v-model="value" /></div>',
  }),
}
export const Loading: Story = { args: { loading: true } }
export const LoadFailed: Story = { args: { loadFailed: true } }
export const Disabled: Story = { args: { disabled: true } }
export const Invalid: Story = {
  render: (args) => ({
    components: { Combobox, Field },
    setup() {
      const value = ref<string | null>(null)
      return { args: { ...args, selected: [], inputId: undefined }, value }
    },
    template: `
      <div style="max-width: 24rem">
        <Field v-slot="f" label="Verknüpfte Seite" error="Bitte wählen Sie eine Seite.">
          <Combobox v-bind="args" :input-id="f.id" :invalid="true" :describedby="f['aria-describedby']" v-model="value" />
        </Field>
      </div>`,
  }),
}
export const Warning: Story = {
  render: (args) => ({
    components: { Combobox, Field },
    setup() {
      const value = ref<string | null>(null)
      return { args: { ...args, selected: [], inputId: undefined }, value }
    },
    template: `
      <div style="max-width: 24rem">
        <Field v-slot="f" label="Verknüpfte Seite" warning="Die Seite ist noch ein Entwurf.">
          <Combobox v-bind="args" :input-id="f.id" :warning="f.class === 'is-warning'" :describedby="f['aria-describedby']" v-model="value" />
        </Field>
      </div>`,
  }),
}
