import type { Meta, StoryObj } from '@storybook/vue3-vite'
import { ref } from 'vue'
import Textarea from '#kestrel-admin/components/ui/Textarea.vue'
import Field from '#kestrel-admin/components/ui/Field.vue'
import { forced, forcedOn, labelStyle, matrixStyle } from '../../support/states'

const meta = {
  title: 'Admin/UI/Textarea',
  component: Textarea,
  args: { rows: 4, placeholder: 'Kurzbeschreibung der Seite', disabled: false },
  render: (args) => ({
    components: { Textarea },
    setup: () => ({ args, value: ref('Wir informieren über aktuelle Neuigkeiten und Veranstaltungen.') }),
    template:
      '<div style="max-width: 28rem"><Textarea v-bind="args" v-model="value" aria-label="Beschreibung" /></div>',
  }),
} satisfies Meta<typeof Textarea>

export default meta
type Story = StoryObj<typeof meta>

export const Normal: Story = {}
export const Empty: Story = {
  render: (args) => ({
    components: { Textarea },
    setup: () => ({ args, value: ref('') }),
    template:
      '<div style="max-width: 28rem"><Textarea v-bind="args" v-model="value" aria-label="Beschreibung" /></div>',
  }),
}
export const Hover: Story = { parameters: forced('hover') }
export const Pressed: Story = { parameters: forced('active') }
export const Focus: Story = { parameters: forced('focusVisible') }
export const Disabled: Story = { args: { disabled: true } }
export const ReadOnly: Story = {
  render: (args) => ({
    components: { Textarea },
    setup: () => ({ args, value: ref('Nur lesbar: Diese Beschreibung kann nicht bearbeitet werden.') }),
    template:
      '<div style="max-width: 28rem"><Textarea v-bind="args" v-model="value" readonly aria-label="Beschreibung" /></div>',
  }),
}
export const WithError: Story = {
  render: (args) => ({
    components: { Textarea, Field },
    setup: () => ({ args, value: ref('') }),
    template: `
      <div style="max-width: 28rem">
        <Field v-slot="f" label="Beschreibung" error="Die Beschreibung darf nicht leer sein.">
          <Textarea v-bind="{ ...args, ...f }" v-model="value" />
        </Field>
      </div>`,
  }),
}
export const LongText: Story = {
  args: { rows: 3 },
  render: (args) => ({
    components: { Textarea },
    setup: () => ({
      args,
      value: ref(
        Array.from(
          { length: 12 },
          (_, i) => `Absatz ${i + 1}: Die Pressemitteilung 2026 beschreibt die neuen Funktionen der Medienverwaltung.`,
        ).join('\n'),
      ),
    }),
    template:
      '<div style="max-width: 28rem"><Textarea v-bind="args" v-model="value" aria-label="Beschreibung" /></div>',
  }),
}

const STATES = ['normal', 'hover', 'pressed', 'focus', 'readonly', 'error', 'warning', 'disabled'] as const

export const Matrix: Story = {
  parameters: forcedOn({
    hover: ['#ta-hover'],
    active: ['#ta-pressed'],
    focusVisible: ['#ta-focus'],
  }),
  render: () => ({
    components: { Textarea },
    setup: () => ({ states: STATES, matrixStyle, labelStyle }),
    template: `
      <div :style="matrixStyle" style="max-width: 36rem">
        <template v-for="state in states" :key="state">
          <span :style="labelStyle">{{ state }}</span>
          <Textarea
            :id="'ta-' + state"
            :rows="2"
            model-value="Kurzbeschreibung der Seite"
            :aria-label="'Beschreibung ' + state"
            :aria-invalid="state === 'error' ? 'true' : undefined"
            :class="{ 'is-warning': state === 'warning' }"
            :readonly="state === 'readonly'"
            :disabled="state === 'disabled'"
          />
        </template>
      </div>`,
  }),
}
