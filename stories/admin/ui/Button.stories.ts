import type { Meta, StoryObj } from '@storybook/vue3-vite'
import Button from '#kestrel-admin/components/ui/Button.vue'
import { forced, forcedOn, labelStyle, matrixStyle } from '../../support/states'

const meta = {
  title: 'Admin/UI/Button',
  component: Button,
  args: { variant: 'primary', size: 'md', disabled: false, loading: false },
  argTypes: {
    variant: {
      control: 'select',
      options: [
        'primary',
        'secondary',
        'ghost',
        'quiet',
        'danger',
        'danger-primary',
        'danger-ghost',
        'icon',
        'icon-danger',
        'bare',
      ],
    },
    size: { control: 'inline-radio', options: ['xs', 'sm', 'md', 'lg'] },
  },
  render: (args) => ({
    components: { Button },
    setup: () => ({ args }),
    template: '<Button v-bind="args">Speichern</Button>',
  }),
} satisfies Meta<typeof Button>

export default meta
type Story = StoryObj<typeof meta>

export const Normal: Story = {}
export const Hover: Story = { parameters: forced('hover') }
export const Pressed: Story = { parameters: forced('active') }
export const Focus: Story = { parameters: forced('focusVisible') }
export const Loading: Story = { args: { loading: true } }
export const Disabled: Story = { args: { disabled: true } }
export const Quiet: Story = {
  args: { variant: 'quiet', size: 'sm' },
  render: (args) => ({
    components: { Button },
    setup: () => ({ args }),
    template: '<Button v-bind="args">1280 px</Button>',
  }),
}
export const WithIcon: Story = { args: { icon: 'plus' } }
export const LongLabel: Story = {
  args: { wrap: true },
  render: (args) => ({
    components: { Button },
    setup: () => ({ args }),
    template:
      '<div style="max-width: 16rem"><Button v-bind="args">Alle ausgewählten Seiten in den Papierkorb verschieben und Weiterleitungen anlegen</Button></div>',
  }),
}
export const AsLink: Story = { args: { to: '/admin/pages', variant: 'secondary' } }
export const IconOnly: Story = {
  args: { variant: 'icon', icon: 'trash' },
  render: (args) => ({
    components: { Button },
    setup: () => ({ args }),
    template: '<Button v-bind="args" aria-label="Löschen" />',
  }),
}
export const IconDanger: Story = { ...IconOnly, args: { variant: 'icon-danger', icon: 'trash' } }

const VARIANTS = ['primary', 'secondary', 'ghost', 'danger', 'danger-primary', 'danger-ghost'] as const
const STATES = ['normal', 'hover', 'pressed', 'focus', 'loading', 'disabled'] as const

export const Matrix: Story = {
  parameters: forcedOn({
    hover: VARIANTS.map((v) => `#btn-${v}-hover`),
    active: VARIANTS.map((v) => `#btn-${v}-pressed`),
    focusVisible: VARIANTS.map((v) => `#btn-${v}-focus`),
  }),
  render: () => ({
    components: { Button },
    setup: () => ({ variants: VARIANTS, states: STATES, matrixStyle, labelStyle }),
    template: `
      <div :style="matrixStyle">
        <template v-for="variant in variants" :key="variant">
          <span :style="labelStyle">{{ variant }}</span>
          <div style="display: flex; flex-wrap: wrap; gap: 0.75rem">
            <Button
              v-for="state in states"
              :id="'btn-' + variant + '-' + state"
              :key="state"
              :variant="variant"
              :loading="state === 'loading'"
              :disabled="state === 'disabled'"
            >{{ state }}</Button>
          </div>
        </template>
      </div>`,
  }),
}

const ICON_SIZES = ['xs', 'sm', 'md', 'lg'] as const
const ICON_STATES = ['normal', 'hover', 'pressed', 'focus', 'toggled', 'toggled-hover', 'disabled', 'loading'] as const

export const IconButtonMatrix: Story = {
  parameters: forcedOn({
    hover: ICON_SIZES.flatMap((size) => [`#icon-${size}-hover`, `#icon-${size}-toggled-hover`]),
    active: ICON_SIZES.map((size) => `#icon-${size}-pressed`),
    focusVisible: ICON_SIZES.map((size) => `#icon-${size}-focus`),
  }),
  render: () => ({
    components: { Button },
    setup: () => ({ sizes: ICON_SIZES, states: ICON_STATES, matrixStyle, labelStyle }),
    template: `
      <div :style="matrixStyle">
        <template v-for="size in sizes" :key="size">
          <span :style="labelStyle">icon / {{ size }}</span>
          <div style="display: flex; flex-wrap: wrap; gap: 0.75rem">
            <Button
              v-for="state in states"
              :id="'icon-' + size + '-' + state"
              :key="state"
              variant="icon"
              :size="size"
              icon="eye"
              :aria-label="state"
              :aria-pressed="state.startsWith('toggled') ? true : undefined"
              :loading="state === 'loading'"
              :disabled="state === 'disabled'"
            />
          </div>
        </template>
      </div>`,
  }),
}

export const SmallButtons: Story = {
  args: { size: 'sm' },
  render: (args) => ({
    components: { Button },
    setup: () => ({ args, variants: VARIANTS }),
    template: `<div style="display: flex; flex-wrap: wrap; gap: 0.75rem; align-items: center"><Button v-for="variant in variants" :key="variant" v-bind="args" :variant="variant" icon="plus">{{ variant }}</Button><Button v-bind="args" variant="ghost" icon="x" aria-label="Schließen" /></div>`,
  }),
}

export const Sizes: Story = {
  render: (args) => ({
    components: { Button },
    setup: () => ({ args }),
    template: `<div style="display: flex; gap: 0.75rem; align-items: center"><Button v-bind="args" size="sm">Klein</Button><Button v-bind="args" size="md">Standard</Button><Button v-bind="args" size="lg">Groß</Button></div>`,
  }),
}
