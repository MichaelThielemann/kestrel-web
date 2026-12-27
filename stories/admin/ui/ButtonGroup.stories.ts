import { ref } from 'vue'
import type { Meta, StoryObj } from '@storybook/vue3-vite'
import ButtonGroup from '#kestrel-admin/components/ui/ButtonGroup.vue'
import { forced, forcedOn, labelStyle, matrixStyle } from '../../support/states'

const VIEWS = [
  { label: 'Liste', value: 'list', icon: 'list' },
  { label: 'Raster', value: 'grid', icon: 'layout-grid' },
  { label: 'Tabelle', value: 'table', icon: 'table' },
] satisfies { label: string; value: string; icon: 'list' | 'layout-grid' | 'table' }[]

const meta = {
  title: 'Admin/UI/ButtonGroup',
  component: ButtonGroup,
  args: { options: VIEWS, multiple: false, disabled: false },
  render: (args) => ({
    components: { ButtonGroup },
    setup() {
      const value = ref<string | string[] | null>(args.multiple ? ['list'] : 'list')
      return { args, value }
    },
    template: '<ButtonGroup v-bind="args" v-model="value" aria-label="Ansicht" />',
  }),
} satisfies Meta<typeof ButtonGroup>

export default meta
type Story = StoryObj<typeof meta>

export const Normal: Story = {}
export const Hover: Story = { parameters: forced('hover') }
export const Pressed: Story = { parameters: forced('active') }
export const Focus: Story = { parameters: forcedOn({ focusVisible: ['.ui-btngroup__item:first-of-type'] }) }
export const Disabled: Story = { args: { disabled: true } }
export const Multiple: Story = {
  args: {
    multiple: true,
    options: [
      { label: 'Entwurf', value: 'draft' },
      { label: 'Veröffentlicht', value: 'published' },
      { label: 'Archiviert', value: 'archived' },
    ],
  },
  render: (args) => ({
    components: { ButtonGroup },
    setup() {
      const value = ref<string | string[] | null>(['draft', 'published'])
      return { args, value }
    },
    template: '<ButtonGroup v-bind="args" v-model="value" aria-label="Status" />',
  }),
}
export const Checkmark: Story = { args: { checkmark: true } }
export const MultipleDisabled: Story = {
  args: {
    multiple: true,
    disabled: true,
    options: [
      { label: 'Entwurf', value: 'draft' },
      { label: 'Veröffentlicht', value: 'published' },
    ],
  },
  render: (args) => ({
    components: { ButtonGroup },
    setup: () => ({ args, value: ref<string[]>(['draft']) }),
    template: '<ButtonGroup v-bind="args" v-model="value" aria-label="Status" />',
  }),
}
export const NothingSelected: Story = {
  render: (args) => ({
    components: { ButtonGroup },
    setup() {
      const value = ref<string | null>(null)
      return { args, value }
    },
    template: '<ButtonGroup v-bind="args" v-model="value" aria-label="Ansicht" />',
  }),
}

export const Matrix: Story = {
  parameters: forcedOn({
    hover: ['#group-hover button'],
    active: ['#group-pressed button'],
    focusVisible: ['#group-focus button:first-of-type'],
  }),
  render: (args) => ({
    components: { ButtonGroup },
    setup: () => ({ args, states: ['normal', 'hover', 'pressed', 'focus', 'disabled'], matrixStyle, labelStyle }),
    template: `
      <div :style="matrixStyle">
        <template v-for="state in states" :key="state">
          <span :style="labelStyle">{{ state }}</span>
          <ButtonGroup :id="'group-' + state" v-bind="args" model-value="grid" :disabled="state === 'disabled'" :aria-label="'Ansicht ' + state" />
        </template>
      </div>`,
  }),
}
