import type { Meta, StoryObj } from '@storybook/vue3-vite'
import { ref } from 'vue'
import NumberInput from '#kestrel-admin/components/ui/NumberInput.vue'
import Field from '#kestrel-admin/components/ui/Field.vue'
import { forced, forcedOn, labelStyle, matrixStyle } from '../../support/states'

const meta = {
  title: 'Admin/UI/NumberInput',
  component: NumberInput,
  args: { min: 0, max: 100, step: 1, placeholder: '0', disabled: false, slim: false },
  render: (args) => ({
    components: { NumberInput },
    setup: () => ({ args, value: ref<number | null>(12) }),
    template:
      '<div style="max-width: 12rem"><NumberInput v-bind="args" v-model="value" aria-label="Einträge pro Seite" /></div>',
  }),
} satisfies Meta<typeof NumberInput>

export default meta
type Story = StoryObj<typeof meta>

export const Normal: Story = {}
export const Empty: Story = {
  render: (args) => ({
    components: { NumberInput },
    setup: () => ({ args, value: ref<number | null>(null) }),
    template:
      '<div style="max-width: 12rem"><NumberInput v-bind="args" v-model="value" aria-label="Einträge pro Seite" /></div>',
  }),
}
export const Hover: Story = { parameters: forced('hover') }
export const Pressed: Story = { parameters: forced('active') }
export const Focus: Story = { parameters: forced('focusVisible') }
export const Disabled: Story = { args: { disabled: true } }
export const ReadOnly: Story = {
  render: (args) => ({
    components: { NumberInput },
    setup: () => ({ args, value: ref<number | null>(30) }),
    template:
      '<div style="max-width: 12rem"><NumberInput v-bind="args" v-model="value" readonly aria-label="Einträge pro Seite" /></div>',
  }),
}
export const WithError: Story = {
  render: (args) => ({
    components: { NumberInput, Field },
    setup: () => ({ args, value: ref<number | null>(500) }),
    template: `
      <div style="max-width: 16rem">
        <Field v-slot="f" label="Einträge pro Seite" error="Der Wert muss zwischen 0 und 100 liegen.">
          <NumberInput v-bind="{ ...args, ...f }" v-model="value" />
        </Field>
      </div>`,
  }),
}
export const WithSuffix: Story = {
  args: { suffix: 'MB', max: 50 },
  render: (args) => ({
    components: { NumberInput },
    setup: () => ({ args, value: ref<number | null>(8) }),
    template:
      '<div style="max-width: 12rem"><NumberInput v-bind="args" v-model="value" aria-label="Maximale Dateigröße" /></div>',
  }),
}
export const WithSuffixDisabled: Story = { args: { suffix: 'Tage', disabled: true } }
export const Slim: Story = { args: { slim: true } }

const STATES = ['normal', 'hover', 'pressed', 'focus', 'readonly', 'error', 'warning', 'disabled'] as const

export const Matrix: Story = {
  parameters: forcedOn({
    hover: ['#num-hover'],
    active: ['#num-pressed'],
    focusVisible: ['#num-focus'],
  }),
  render: () => ({
    components: { NumberInput },
    setup: () => ({ states: STATES, matrixStyle, labelStyle }),
    template: `
      <div :style="matrixStyle" style="max-width: 24rem">
        <template v-for="state in states" :key="state">
          <span :style="labelStyle">{{ state }}</span>
          <div style="display: flex; gap: 0.75rem">
            <NumberInput
              :id="'num-' + state"
              :model-value="12"
              :aria-label="'Anzahl ' + state"
              :aria-invalid="state === 'error' ? 'true' : undefined"
            :class="{ 'is-warning': state === 'warning' }"
              :readonly="state === 'readonly'"
              :disabled="state === 'disabled'"
            />
            <NumberInput
              :model-value="8"
              suffix="MB"
              :aria-label="'Größe ' + state"
              :aria-invalid="state === 'error' ? 'true' : undefined"
            :class="{ 'is-warning': state === 'warning' }"
              :readonly="state === 'readonly'"
              :disabled="state === 'disabled'"
            />
          </div>
        </template>
      </div>`,
  }),
}

const stepped = (value: number | null, extra = ''): Story => ({
  args: { stepper: true },
  render: (args) => ({
    components: { NumberInput },
    setup: () => ({ args, value: ref<number | null>(value) }),
    template: `<div style="max-width: 18rem"><NumberInput v-bind="args" v-model="value" ${extra} aria-label="Offset" /></div>`,
  }),
})

export const Stepper: Story = stepped(24)
export const StepperEmpty: Story = stepped(null)
export const StepperAtMinimum: Story = stepped(0)
export const StepperAtMaximum: Story = stepped(100)
export const StepperWithSuffix: Story = { ...stepped(24), args: { stepper: true, suffix: 'px' } }
export const StepperDisabled: Story = { ...stepped(24), args: { stepper: true, disabled: true } }
export const StepperFocus: Story = {
  ...stepped(24),
  parameters: forcedOn({ focusVisible: ['.ui-number-steps button:nth-of-type(2)'] }),
}
export const StepperAtMaximumFocus: Story = {
  ...stepped(100),
  parameters: forcedOn({ focusVisible: ['.ui-number-steps button:nth-of-type(2)'] }),
}
