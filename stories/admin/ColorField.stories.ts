import type { Meta, StoryObj } from '@storybook/vue3-vite'
import { ref } from 'vue'
import { boundaryCast } from '#kestrel/cast'
import type { FieldDef } from '#kestrel-admin/types/kestrel'
import ColorField from '../../playground/app/components/ColorField.vue'

const meta = {
  title: 'Admin/Fields/Colour example',
  component: ColorField,
} satisfies Meta<typeof ColorField>

export default meta
type Story = StoryObj<typeof meta>

function story(value: string | null, extra: { error?: string; disabled?: boolean } = {}): Story {
  return {
    args: {
      field: boundaryCast<FieldDef>({ type: 'color', label: 'Accent' }, 'json'),
      name: 'Accent',
      locale: 'de',
      ...extra,
    },
    render: (args) => ({
      components: { ColorField },
      setup: () => ({ args, model: ref<string | null>(value) }),
      template: '<div style="width: 288px"><ColorField v-bind="args" v-model="model" /></div>',
    }),
  }
}

export const Empty: Story = story(null)
export const Chosen: Story = story('#2266cc')
export const Invalid: Story = story('blau', { error: 'Muss dem Muster #rrggbb entsprechen.' })
export const Disabled: Story = story(null, { disabled: true })
