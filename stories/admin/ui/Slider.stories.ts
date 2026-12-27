import type { Meta, StoryObj } from '@storybook/vue3-vite'
import Slider from '#kestrel-admin/components/ui/Slider.vue'
import { forced, forcedOn, labelStyle, matrixStyle } from '../../support/states'

const meta = {
  title: 'Admin/UI/Slider',
  component: Slider,
  args: {
    label: 'Bildqualität',
    min: 0,
    max: 100,
    step: 1,
    showValue: true,
    hideLabel: false,
    disabled: false,
    modelValue: 80,
  },
  render: (args) => ({
    components: { Slider },
    setup: () => ({ args }),
    template:
      '<div style="max-width: 20rem"><Slider v-bind="args" @update:model-value="(v) => (args.modelValue = v)" /></div>',
  }),
} satisfies Meta<typeof Slider>

export default meta
type Story = StoryObj<typeof meta>

export const Normal: Story = {}
export const Hover: Story = { parameters: forced('hover') }
export const Pressed: Story = { parameters: forced('active') }
export const Focus: Story = { parameters: forced('focusVisible') }
export const Disabled: Story = { args: { disabled: true } }
export const HiddenLabel: Story = { args: { hideLabel: true } }
export const WithValueText: Story = {
  args: {
    label: 'Ausschnitt-Zoom',
    min: 100,
    max: 300,
    step: 10,
    modelValue: 150,
    valueText: '150 %',
    showValue: true,
  },
}
export const AtMinimum: Story = { args: { modelValue: 0 } }
export const AtMaximum: Story = { args: { modelValue: 100 } }

export const Matrix: Story = {
  parameters: forcedOn({
    hover: ['#slider-hover input'],
    active: ['#slider-pressed input'],
    focusVisible: ['#slider-focus input'],
  }),
  render: () => ({
    components: { Slider },
    setup: () => ({ states: ['normal', 'hover', 'pressed', 'focus', 'disabled'], matrixStyle, labelStyle }),
    template: `
      <div :style="matrixStyle" style="max-width: 32rem">
        <template v-for="state in states" :key="state">
          <span :style="labelStyle">{{ state }}</span>
            <div :id="'slider-' + state"><Slider :label="'Bildqualität ' + state" show-value :model-value="60" :disabled="state === 'disabled'" /></div>
        </template>
      </div>`,
  }),
}
