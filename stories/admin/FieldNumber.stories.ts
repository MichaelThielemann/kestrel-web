import type { Meta, StoryObj } from '@storybook/vue3-vite'
import { ref } from 'vue'
import { boundaryCast } from '#kestrel/cast'
import type { FieldDef } from '#kestrel-admin/types/kestrel'
import FieldNumber from '#kestrel-admin/components/field/Number.vue'

const meta = {
  title: 'Admin/Fields/Number',
  component: FieldNumber,
} satisfies Meta<typeof FieldNumber>

export default meta
type Story = StoryObj<typeof meta>

function story(
  options: Record<string, unknown>,
  value: number | null,
  extra: { error?: string; disabled?: boolean; hint?: string } = {},
): Story {
  return {
    args: {
      field: boundaryCast<FieldDef>({ type: 'number', label: 'Offset', options }, 'json'),
      name: 'Offset',
      locale: 'de',
      ...extra,
    },
    render: (args) => ({
      components: { FieldNumber },
      setup: () => ({ args, model: ref<number | null>(value) }),
      template: '<div style="width: 288px"><FieldNumber v-bind="args" v-model="model" /></div>',
    }),
  }
}

export const WithRange: Story = story({ min: 0, max: 10 }, 4)
export const WithRangeAndUnit: Story = story({ min: 0, max: 64, unit: 'px' }, 24)
export const WithMinimumOnly: Story = story({ min: 1 }, 1)
export const WithRangeEmpty: Story = story({ min: 0, max: 10 }, null)
export const WithRangeError: Story = story({ min: 0, max: 10 }, 12, {
  error: 'Der Wert muss zwischen 0 und 10 liegen.',
})
export const WithRangeDisabled: Story = story({ min: 0, max: 10 }, 4, { disabled: true })
export const WithRangeHint: Story = story({ min: 0, max: 10 }, 4, { hint: 'Abstand zwischen zwei Spalten.' })
export const WithoutRange: Story = story({}, 4)
