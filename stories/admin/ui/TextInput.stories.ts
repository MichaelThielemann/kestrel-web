import type { Meta, StoryObj } from '@storybook/vue3-vite'
import { ref } from 'vue'
import TextInput from '#kestrel-admin/components/ui/TextInput.vue'
import Field from '#kestrel-admin/components/ui/Field.vue'
import { forced, forcedOn, labelStyle, matrixStyle } from '../../support/states'

const meta = {
  title: 'Admin/UI/TextInput',
  component: TextInput,
  args: { type: 'text', placeholder: 'Seitentitel eingeben', disabled: false, reveal: false, slim: false },
  argTypes: {
    type: { control: 'select', options: ['text', 'password', 'email', 'url', 'search', 'tel'] },
  },
  render: (args) => ({
    components: { TextInput },
    setup: () => ({ args, value: ref('Über uns') }),
    template:
      '<div style="max-width: 24rem"><TextInput v-bind="args" v-model="value" aria-label="Seitentitel" /></div>',
  }),
} satisfies Meta<typeof TextInput>

export default meta
type Story = StoryObj<typeof meta>

export const Normal: Story = {}
export const Empty: Story = {
  render: (args) => ({
    components: { TextInput },
    setup: () => ({ args, value: ref('') }),
    template:
      '<div style="max-width: 24rem"><TextInput v-bind="args" v-model="value" aria-label="Seitentitel" /></div>',
  }),
}
export const Hover: Story = { parameters: forced('hover') }
export const Pressed: Story = { parameters: forced('active') }
export const Focus: Story = { parameters: forced('focusVisible') }
export const Disabled: Story = { args: { disabled: true } }
export const ReadOnly: Story = {
  render: (args) => ({
    components: { TextInput },
    setup: () => ({ args, value: ref('Pressemitteilung 2026'), empty: ref('') }),
    template: `
      <div style="max-width: 24rem; display: grid; gap: 0.75rem">
        <TextInput v-bind="args" v-model="value" readonly aria-label="Seitentitel" />
        <TextInput v-bind="args" v-model="empty" readonly aria-label="Untertitel" />
      </div>`,
  }),
}
export const WithError: Story = {
  render: (args) => ({
    components: { TextInput, Field },
    setup: () => ({ args, value: ref('') }),
    template: `
      <div style="max-width: 24rem">
        <Field v-slot="f" label="Seitentitel" error="Bitte geben Sie einen Titel ein.">
          <TextInput v-bind="{ ...args, ...f }" v-model="value" />
        </Field>
      </div>`,
  }),
}
export const WithIcon: Story = { args: { type: 'search', icon: 'search', placeholder: 'Seiten durchsuchen' } }
export const Password: Story = { args: { type: 'password', placeholder: 'Passwort' } }
export const Slim: Story = { args: { slim: true } }
export const LongText: Story = {
  render: (args) => ({
    components: { TextInput },
    setup: () => ({
      args,
      value: ref(
        'Pressemitteilung 2026: Neue Veröffentlichungsabläufe, Weiterleitungen und Medienverwaltung im Überblick',
      ),
    }),
    template:
      '<div style="max-width: 20rem"><TextInput v-bind="args" v-model="value" aria-label="Seitentitel" /></div>',
  }),
}

const STATES = ['normal', 'hover', 'pressed', 'focus', 'readonly', 'error', 'warning', 'disabled'] as const

export const Matrix: Story = {
  parameters: forcedOn({
    hover: ['#ti-hover'],
    active: ['#ti-pressed'],
    focusVisible: ['#ti-focus'],
  }),
  render: () => ({
    components: { TextInput },
    setup: () => ({ states: STATES, matrixStyle, labelStyle }),
    template: `
      <div :style="matrixStyle" style="max-width: 36rem">
        <template v-for="state in states" :key="state">
          <span :style="labelStyle">{{ state }}</span>
          <TextInput
            :id="'ti-' + state"
            model-value="Über uns"
            :aria-label="'Seitentitel ' + state"
            :aria-invalid="state === 'error' ? 'true' : undefined"
            :class="{ 'is-warning': state === 'warning' }"
            :readonly="state === 'readonly'"
            :disabled="state === 'disabled'"
          />
        </template>
      </div>`,
  }),
}
