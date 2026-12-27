import type { Meta, StoryObj } from '@storybook/vue3-vite'
import { provide, ref } from 'vue'
import FieldChoice from '#kestrel-admin/components/field/Choice.vue'
import UiField from '#kestrel-admin/components/ui/Field.vue'
import UiTextInput from '#kestrel-admin/components/ui/TextInput.vue'
import { viewOnlyKey } from '#kestrel-admin/composables/useViewOnly'
import type { FieldDef } from '#kestrel-admin/types/kestrel'

const field: FieldDef = {
  type: 'choice',
  required: false,
  options: {
    multiple: true,
    choices: [
      { value: 'press', label: 'Presse' },
      { value: 'launch', label: 'Pressemitteilung zur Einführung der neuen Veröffentlichungsabläufe' },
      { value: 'events', label: 'Veranstaltungen' },
    ],
  },
}

const single: FieldDef = { ...field, options: { ...field.options, multiple: false } }

const at =
  (width: number, one = false) =>
  () => ({
    components: { FieldChoice, UiField, UiTextInput },
    setup() {
      provide(viewOnlyKey, ref(true))
      return {
        field: one ? single : field,
        value: ref<string | string[]>(one ? 'events' : ['press', 'launch', 'events']),
      }
    },
    template: `<div style="max-width: ${width}px; padding: 16px; display: flex; flex-direction: column; gap: 16px; background: var(--k-bg-surface)">
    <UiField id="view-only-title" label="Titel"><UiTextInput id="view-only-title" model-value="Über uns" readonly /></UiField>
    <FieldChoice :field="field" name="Themen" locale="de" v-model="value" />
  </div>`,
  })

const meta = {
  title: 'Admin/ViewOnly/Choice',
  render: at(560),
} satisfies Meta

export default meta
type Story = StoryObj<typeof meta>

export const SeveralValues: Story = {}
export const SeveralValuesNarrow: Story = { render: at(320) }
export const OneValue: Story = { render: at(560, true) }
