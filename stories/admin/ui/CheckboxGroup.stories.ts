import { ref } from 'vue'
import type { Meta, StoryObj } from '@storybook/vue3-vite'
import CheckboxGroup from '#kestrel-admin/components/ui/CheckboxGroup.vue'
import { forced } from '../../support/states'

const ROLES = [
  { label: 'Redaktion', value: 'editor' },
  { label: 'Veröffentlichung', value: 'publisher' },
  { label: 'Medienverwaltung', value: 'media' },
  { label: 'Weiterleitungen', value: 'redirects', badge: 'Neu' },
]

const meta = {
  title: 'Admin/UI/CheckboxGroup',
  component: CheckboxGroup,
  args: { options: ROLES, disabled: false },
  render: (args) => ({
    components: { CheckboxGroup },
    setup() {
      const value = ref<string[]>(['editor'])
      return { args, value }
    },
    template: '<CheckboxGroup v-bind="args" v-model="value" />',
  }),
} satisfies Meta<typeof CheckboxGroup>

export default meta
type Story = StoryObj<typeof meta>

export const Normal: Story = {}
export const Hover: Story = { parameters: forced('hover') }
export const Pressed: Story = { parameters: forced('active') }
export const Focus: Story = { parameters: forced('focusVisible') }
export const NothingSelected: Story = {
  render: (args) => ({
    components: { CheckboxGroup },
    setup() {
      const value = ref<string[]>([])
      return { args, value }
    },
    template: '<CheckboxGroup v-bind="args" v-model="value" />',
  }),
}
export const AllSelected: Story = {
  render: (args) => ({
    components: { CheckboxGroup },
    setup() {
      const value = ref<string[]>(ROLES.map((r) => r.value))
      return { args, value }
    },
    template: '<CheckboxGroup v-bind="args" v-model="value" />',
  }),
}
export const Disabled: Story = { args: { disabled: true } }
export const LongText: Story = {
  args: {
    options: [
      {
        label:
          'Alle Seiten im Bereich Presse und Öffentlichkeitsarbeit inklusive aller Unterseiten und verknüpfter Medien',
        value: 'a',
      },
      { label: 'Kurz', value: 'b' },
    ],
  },
  render: (args) => ({
    components: { CheckboxGroup },
    setup() {
      const value = ref<string[]>(['a'])
      return { args, value }
    },
    template: '<div style="max-width: 20rem"><CheckboxGroup v-bind="args" v-model="value" /></div>',
  }),
}
export const ManyItems: Story = {
  args: { options: Array.from({ length: 14 }, (_, i) => ({ label: `Bereich ${i + 1}`, value: `area-${i + 1}` })) },
}
