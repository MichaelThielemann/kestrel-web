import { ref } from 'vue'
import type { Meta, StoryObj } from '@storybook/vue3-vite'
import Select from '#kestrel-admin/components/ui/Select.vue'
import Field from '#kestrel-admin/components/ui/Field.vue'
import { forced, forcedOn, labelStyle, matrixStyle } from '../../support/states'

const STATUS = [
  { label: 'Entwurf', value: 'draft' },
  { label: 'In Prüfung', value: 'review' },
  { label: 'Veröffentlicht', value: 'published' },
  { label: 'Archiviert', value: 'archived' },
]

const openList = ({ canvasElement }: { canvasElement: HTMLElement }) => {
  canvasElement
    .querySelector<HTMLElement>('.ui-select__field')
    ?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }))
}

const meta = {
  title: 'Admin/UI/Select',
  component: Select,
  args: { options: STATUS, placeholder: 'Status wählen', disabled: false, slim: false },
  render: (args) => ({
    components: { Select },
    setup() {
      const value = ref<string | null>(null)
      return { args, value }
    },
    template: '<Select v-bind="args" v-model="value" aria-label="Status" />',
  }),
} satisfies Meta<typeof Select>

export default meta
type Story = StoryObj<typeof meta>

export const Normal: Story = {}
export const Hover: Story = { parameters: forced('hover') }
export const Pressed: Story = { parameters: forced('active') }
export const Focus: Story = { parameters: forced('focusVisible') }
export const Selected: Story = {
  render: (args) => ({
    components: { Select },
    setup() {
      const value = ref<string | null>('published')
      return { args, value }
    },
    template: '<Select v-bind="args" v-model="value" aria-label="Status" />',
  }),
}
export const Open: Story = {
  render: (args) => ({
    components: { Select },
    setup() {
      const value = ref<string | null>('published')
      return { args, value }
    },
    template: '<Select v-bind="args" v-model="value" aria-label="Status" />',
  }),
  play: openList,
}
export const Disabled: Story = { args: { disabled: true } }
export const Slim: Story = { args: { slim: true } }
export const Invalid: Story = {
  render: (args) => ({
    components: { Select, Field },
    setup() {
      const value = ref<string | null>(null)
      return { args, value }
    },
    template: `
      <Field v-slot="f" label="Status" error="Bitte wählen Sie einen Status.">
        <Select v-bind="{ ...args, ...f }" v-model="value" />
      </Field>`,
  }),
}
export const Warning: Story = {
  render: (args) => ({
    components: { Select, Field },
    setup() {
      const value = ref<string | null>('draft')
      return { args, value }
    },
    template: `
      <Field v-slot="f" label="Status" warning="Der Status steht noch auf Entwurf.">
        <Select v-bind="{ ...args, ...f }" v-model="value" />
      </Field>`,
  }),
}
export const ReadOnly: Story = {
  render: (args) => ({
    components: { Select },
    setup() {
      const value = ref<string | null>('review')
      return { args, value }
    },
    template: '<Select v-bind="args" v-model="value" aria-label="Status" aria-readonly="true" />',
  }),
}
export const LongText: Story = {
  args: {
    options: [
      { label: 'Veröffentlicht nach Freigabe durch die Chefredaktion und die Rechtsabteilung', value: 'long' },
      { label: 'Entwurf', value: 'draft' },
    ],
  },
  render: (args) => ({
    components: { Select },
    setup() {
      const value = ref<string | null>('long')
      return { args, value }
    },
    template: '<div style="max-width: 16rem"><Select v-bind="args" v-model="value" aria-label="Status" /></div>',
  }),
}
export const ManyItems: Story = {
  args: {
    options: Array.from({ length: 40 }, (_, i) => ({ label: `Kategorie ${i + 1}`, value: `cat-${i + 1}` })),
    placeholder: 'Kategorie wählen',
  },
}

export const ManyItemsOpen: Story = {
  args: {
    options: Array.from({ length: 40 }, (_, i) => ({ label: `Kategorie ${i + 1}`, value: `cat-${i + 1}` })),
    placeholder: 'Kategorie wählen',
  },
  play: openList,
}

export const LongTextOpen: Story = {
  ...LongText,
  render: (args) => ({
    components: { Select },
    setup() {
      const value = ref<string | null>('long')
      return { args, value }
    },
    template: '<Select v-bind="args" v-model="value" aria-label="Status" />',
  }),
  play: openList,
}

const pressKey =
  (key: string) =>
  ({ canvasElement }: { canvasElement: HTMLElement }) => {
    openList({ canvasElement })
    setTimeout(() => {
      document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))
    }, 300)
  }

export const ManyItemsScrolled: Story = {
  args: {
    options: Array.from({ length: 40 }, (_, i) => ({ label: `Kategorie ${i + 1}`, value: `cat-${i + 1}` })),
    placeholder: 'Kategorie wählen',
  },
  play: pressKey('End'),
}

export const NearBottomOpen: Story = {
  render: (args) => ({
    components: { Select },
    setup() {
      const value = ref<string | null>('published')
      return { args, value }
    },
    template:
      '<div style="position: fixed; inset-inline: 1rem; inset-block-end: 1rem"><Select v-bind="args" v-model="value" aria-label="Status" /></div>',
  }),
  play: openList,
}

export const Matrix: Story = {
  parameters: forcedOn({ hover: ['#sel-hover'], active: ['#sel-pressed'], focusVisible: ['#sel-focus'] }),
  render: (args) => ({
    components: { Select },
    setup: () => ({ args, states: ['normal', 'hover', 'pressed', 'focus', 'disabled'], matrixStyle, labelStyle }),
    template: `
      <div :style="matrixStyle">
        <template v-for="state in states" :key="state">
          <span :style="labelStyle">{{ state }}</span>
          <Select :id="'sel-' + state" v-bind="args" model-value="draft" :disabled="state === 'disabled'" :aria-label="'Status ' + state" />
        </template>
      </div>`,
  }),
}
